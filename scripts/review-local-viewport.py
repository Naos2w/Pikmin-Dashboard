"""Review a single locally captured viewport, not a census or a cloud job.

Screen type is independently visually reviewed; even for a roster screen,
all returned cells remain visual candidates. No automatic identity, complete
inventory, release permission, device access, or inventory write.
"""
import argparse
import hashlib
import importlib.util
from io import BytesIO
import json
import re
import time
from pathlib import Path
from PIL import Image

PACKAGES = {
    'main': 'com.nianticlabs.pikmin',
    'c1': 'com.pikmin.c1',
    'c2': 'com.pikmin.c2',
}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def load_roster():
    spec = importlib.util.spec_from_file_location(
        'roster', Path(__file__).with_name('recognize-roster.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def review(folder, screen, recognize=None, *, species_body_experiment=False):
    folder = Path(folder)
    require(screen in ('roster', 'seedlings', 'dex', 'unknown'),
            'Explicit visual screen review required')
    manifest = json.loads((folder / 'manifest.json').read_text(encoding='utf-8-sig'))
    require(
        manifest.get('schema') == 'local-viewport-evidence-v1'
        and manifest.get('source') == 'local_readonly_diagnostic'
        and manifest.get('host') in ('PC1', 'PC2')
        and manifest.get('coordination') == 'single_host_local_lock'
        and manifest.get('account') in PACKAGES
        and manifest.get('packageName') == PACKAGES[manifest['account']]
        and manifest.get('screenType') == 'unreviewed'
        and all(manifest.get(k) is False for k in (
            'centralLeaseVerified', 'crossHostExclusivityVerified',
            'completeInventory', 'automaticInventory', 'identityVerified'))
        and all(type(manifest.get(k)) is int and manifest[k] == 0 for k in (
            'inventoryApplied', 'deviceInputCommands', 'releaseEligibleCount'))
        and re.fullmatch(r'local-[a-f0-9-]{36}', manifest.get('id', ''))
        and manifest['id'] == folder.name,
        'Invalid local diagnostic manifest')
    evidence = manifest.get('evidence', {})
    require(evidence.get('file') == '00.png', 'Unexpected evidence filename')
    path = folder / '00.png'
    require(path.is_file() and not path.is_symlink()
            and path.resolve().parent == folder.resolve(), 'Invalid evidence path')
    require(type(evidence.get('bytes')) is int
            and 100 < evidence['bytes'] <= 25 * 1024 * 1024
            and path.stat().st_size == evidence['bytes'],
            'Invalid evidence size')
    raw = path.read_bytes()
    require(len(raw) == evidence['bytes'] and
            hashlib.sha256(raw).hexdigest() == evidence.get('sha256'),
            'Screenshot evidence changed')
    with Image.open(BytesIO(raw)) as image:
        require(image.format == 'PNG' and image.size == (1280, 2772)
                and (evidence.get('width'), evidence.get('height')) == image.size,
                'Unsupported PNG evidence')
        image.verify()
    rows = []
    start = time.perf_counter()
    if screen == 'roster':
        if recognize is None:
            recognize = load_roster().recognize
        with Image.open(BytesIO(raw)) as image:
            rgb = image.convert('RGB')
            rows = recognize(rgb)
            if species_body_experiment:
                spec = importlib.util.spec_from_file_location(
                    'species_body', Path(__file__).with_name('species-body-evidence.py'))
                body = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(body)
                half = rgb.resize((640, 1386), Image.Resampling.BOX)
                for row in rows:
                    for cell in row['cells']:
                        cell['speciesBodyExperiment'] = body.body_species(
                            half, cell['col'], row['heartY'],
                            cell_visible=cell.get('clipped') is False)
    report = {
        'schema': 'local-viewport-review-v1',
        'source': 'local_readonly_diagnostic',
        'sourceJobId': manifest['id'],
        'sourceSha256': evidence['sha256'],
        'host': manifest['host'],
        'account': manifest['account'],
        'screenType': screen,
        'screenTypeSource': 'manual_visual_review',
        'recognitionAttempted': screen == 'roster',
        'rawCandidateRows': len(rows),
        'rawCandidateCells': sum(len(r['cells']) for r in rows),
        'rows': rows,
        'recognitionMs': round((time.perf_counter() - start) * 1000, 1),
        'centralLeaseVerified': False,
        'crossHostExclusivityVerified': False,
        'automaticInventory': False,
        'completeInventory': False,
        'uniqueInventoryCount': None,
        'identityVerified': False,
        'inventoryApplied': 0,
        'releaseEligibleCount': 0,
        'deviceInputCommands': 0,
        'manualReviewRequired': True,
    }
    with (folder / 'review.json').open('x', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    return report

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    parser.add_argument('--screen', required=True,
                        choices=('roster', 'seedlings', 'dex', 'unknown'))
    parser.add_argument('--species-body-experiment', action='store_true',
                        help='Add unverified experimental body-color candidates; leave legacy hints unchanged')
    args = parser.parse_args()
    result = review(args.folder, args.screen,
                    species_body_experiment=args.species_body_experiment)
    print(json.dumps({k: v for k, v in result.items() if k != 'rows'}))
