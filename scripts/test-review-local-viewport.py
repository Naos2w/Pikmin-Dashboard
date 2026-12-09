"""Private diagnostic review must never promote local evidence to inventory."""
import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from PIL import Image

spec = importlib.util.spec_from_file_location(
    'review', Path(__file__).with_name('review-local-viewport.py'))
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)

class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.job = Path(self.temp.name) / 'local-12345678-1234-1234-1234-123456789abc'
        self.job.mkdir()
        Image.new('RGB', (1280, 2772), 'white').save(self.job / '00.png')
        b = (self.job / '00.png').read_bytes()
        self.manifest = {
            'schema': 'local-viewport-evidence-v1', 'source': 'local_readonly_diagnostic',
            'id': self.job.name, 'host': 'PC1', 'account': 'main',
            'packageName': 'com.nianticlabs.pikmin', 'screenType': 'unreviewed',
            'coordination': 'single_host_local_lock',
            'centralLeaseVerified': False, 'crossHostExclusivityVerified': False,
            'completeInventory': False, 'automaticInventory': False,
            'identityVerified': False, 'inventoryApplied': 0,
            'deviceInputCommands': 0, 'releaseEligibleCount': 0,
            'evidence': {'file': '00.png', 'width': 1280, 'height': 2772,
                         'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}
        }
        self.write_manifest()

    def write_manifest(self):
        (self.job / 'manifest.json').write_text(json.dumps(self.manifest), encoding='utf8')

    def test_local_roster_report_stays_unverified_and_immutable(self):
        def recognize(im):
            self.assertEqual(im.size, (1280, 2772))
            return [{'heartY': 1000, 'cells': [{'col': 1, 'hearts': ['red']}]}]
        r = v.review(self.job, 'roster', recognize)
        self.assertEqual(r['rawCandidateCells'], 1)
        self.assertEqual(r['sourceSha256'], self.manifest['evidence']['sha256'])
        self.assertIsNone(r['uniqueInventoryCount'])
        self.assertFalse(r['automaticInventory'])
        self.assertFalse(r['identityVerified'])
        self.assertFalse(r['centralLeaseVerified'])
        self.assertTrue(r['manualReviewRequired'])
        self.assertEqual(r['inventoryApplied'], 0)
        before = (self.job / 'review.json').read_bytes()
        with self.assertRaises(FileExistsError):
            v.review(self.job, 'roster', recognize)
        self.assertEqual(before, (self.job / 'review.json').read_bytes())

    def test_wrong_screen_does_not_run_roster_recognition(self):
        r = v.review(self.job, 'seedlings', lambda im: self.fail('wrong detector'))
        self.assertFalse(r['recognitionAttempted'])
        self.assertEqual(r['rawCandidateCells'], 0)
        self.assertFalse(r['completeInventory'])

    def test_opt_in_body_experiment_preserves_legacy_candidate(self):
        from PIL import ImageDraw
        im = Image.new('RGB', (1280, 2772), 'white')
        d = ImageDraw.Draw(im)
        x, y = 640, 1800
        # Full-resolution rectangles safely inside the face and torso bands.
        d.rectangle((x-26, y-246, x+25, y-187), fill=(64,105,195))
        d.rectangle((x-16, y-176, x+15, y-135), fill=(64,105,195))
        im.save(self.job / '00.png')
        b = (self.job / '00.png').read_bytes()
        self.manifest['evidence'].update(bytes=len(b), sha256=hashlib.sha256(b).hexdigest())
        self.write_manifest()
        old = {'label': 'blue', 'status': 'visual_hint_not_confirmed'}
        def recognize(im):
            return [{'heartY': 1800, 'cells': [{'col': 3, 'clipped': False,
                     'hearts': ['red'], 'species': old}]}]
        r = v.review(self.job, 'roster', recognize, species_body_experiment=True)
        cell = r['rows'][0]['cells'][0]
        self.assertEqual(cell['species'], old)
        self.assertEqual(cell['speciesBodyExperiment']['candidate'], 'blue')
        self.assertFalse(cell['speciesBodyExperiment']['speciesVerified'])
        self.assertFalse(r['automaticInventory'])

    def test_changed_png_rejected(self):
        path = self.job / '00.png'
        b = path.read_bytes()
        path.write_bytes(b[:-1] + bytes([b[-1] ^ 1]))
        with self.assertRaisesRegex(ValueError, 'evidence changed'):
            v.review(self.job, 'roster')
        self.assertFalse((self.job / 'review.json').exists())

    def test_manifest_cannot_claim_lease_or_identity_or_change_filename(self):
        for key in ('centralLeaseVerified', 'identityVerified', 'completeInventory'):
            with self.subTest(key=key):
                self.manifest[key] = True
                self.write_manifest()
                with self.assertRaisesRegex(ValueError, 'Invalid local diagnostic'):
                    v.review(self.job, 'roster')
                self.manifest[key] = False
        self.manifest['evidence']['file'] = '../other.png'
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, 'Unexpected evidence filename'):
            v.review(self.job, 'roster')
        self.assertFalse((self.job / 'review.json').exists())

if __name__ == '__main__':
    unittest.main()
