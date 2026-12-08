"""Replay the Phase 04.6 safety guard against archived PNG detail screens only.

The existing dex plan and completed Phase 04.4 summary are the input contract.
Never read a device, connect to a network, publish, or write an inventory. The
simulated action log is not evidence of live navigation or complete lists.
"""
import argparse
import importlib.util
import io
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from PIL import Image

def sibling(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

r = sibling('runner', 'dex-scan-runner.py')
g = sibling('guard', 'dex-operation-guard.py')
SCHEMA = 'dex-operation-replay-v1'

def read(path):
    return json.loads(path.read_text(encoding='utf-8'))

def prepare(root, plan, annotations, prior):
    frames, anchors, hashes, binding = r.read_config(root, plan, annotations)
    old = read(prior)
    g.require(old.get('schema') == 'dex-scan-replay-summary-v1'
        and old.get('evidenceDigest') == binding
        and old.get('automaticInventory') is False
        and old.get('liveNavigationValidated') is False
        and old['counts']['pending'] == 0
        and old['counts']['plannedTasks'] == len(r.create_tasks()), 'invalid_or_stale_replay_baseline')
    g.require(old['counts']['inventoryApplied'] == 0
        and old['counts']['exactVariantAssigned'] == 0, 'unsafe_replay_baseline')
    owners = {}
    for task, seq in frames.items():
        for item in seq:
            key = (item['account'], hashes[item['file']])
            g.require(owners.setdefault(key, task) == task, 'cross_task_frame_reuse')
    signature = r.digest(r.canonical({'policy': SCHEMA, 'archive': binding, 'prior': old}))
    return frames, anchors, hashes, signature, old

def observe(root, item, hashes, anchors, cache):
    name = item['file']
    raw = (root / name).read_bytes()
    sha = r.digest(raw)
    g.require(sha == hashes[name], 'archived_frame_changed')
    if sha not in cache:
        with Image.open(io.BytesIO(raw)) as im:
            cache[sha] = r.dex.inspect_screen(r.dex.half(im), anchors)
    account = item['account']
    # Account/package are scoped archive fixture labels, not live identity checks.
    return {'account': account, 'package': g.PACKAGES[account], 'sha256': sha, 'screen': cache[sha]}

def verify_journal(s, task, observations, session_id, host):
    g.require(s['sessionId'] == session_id and s['host'] == host and s['account'] == task['account'],
        'journal_scope_changed')
    nav = g.nav.init(task['id'], task['account'], task['category'], task['species'])
    g.require(s['status'] in ('active', 'stopped'), 'invalid_journal_status')
    history = s['history']
    g.require(isinstance(history, list) and len(history) <= len(observations), 'journal_history_length')
    for i, event in enumerate(history):
        g.require(not nav['pages'] and nav['status'] == 'active', 'journal_extended_after_first_page_or_stop')
        current = observations[i]
        before = observations[i-1] if i else current
        cmd = g.session_intent({**s, 'navigation': nav})
        action = cmd['navigation']['kind']
        nav = g.nav.consume(nav, {'intentId': cmd['navigation']['id'], 'account': task['account'],
            'sha256': current['sha256'], 'screen': current['screen']})
        expected = {'intentId': cmd['id'], 'kind': action, 'simulatedInput': action in g.INPUT_ACTIONS,
            'beforeSha256': before['sha256'], 'afterSha256': current['sha256'],
            'result': nav['log'][-1]['result']}
        g.require(event == expected, 'journal_history_evidence_mismatch')
    g.require(s['navigation'] == nav, 'journal_navigation_evidence_mismatch')
    if nav['status'] != 'active':
        g.require(s['status'] == 'stopped' and s.get('blocker') == nav.get('blocker'),
            'journal_stop_state_mismatch')
    g.require(s['lastFrame'] == (observations[len(history)-1]['sha256'] if history else None),
        'journal_last_frame_mismatch')
    if s['pending'] is not None:
        g.require(nav['status'] == 'active' and not nav['pages'] and len(history) < len(observations),
            'unexpected_pending_action')
        cmd = g.session_intent({**s, 'navigation': nav})
        before = observations[len(history)-1] if history else observations[0]
        g.require(s['pending'] == {'intentId': cmd['id'], 'kind': cmd['navigation']['kind'],
            'account': task['account'], 'beforeSha256': before['sha256']}, 'pending_evidence_mismatch')
    return len(history)

def summary(manifest, task_results, old, status):
    counts = {'plannedTasks': len(r.create_tasks()), 'reviewReady': 0, 'needsReview': 0,
        'notCaptured': 0, 'pending': 0, 'blocked': 0, 'observations': 0, 'simulatedInputs': 0,
        'completeFilteredLists': 0, 'inventoryApplied': 0, 'deviceCommands': 0}
    labels = {'review_ready': 'reviewReady', 'needs_review': 'needsReview',
        'not_captured': 'notCaptured', 'pending': 'pending', 'blocked': 'blocked'}
    for t in task_results:
        counts[labels[t['status']]] += 1
        counts['observations'] += t['observations']
        counts['simulatedInputs'] += t['simulatedInputs']
    counts['pending'] += counts['plannedTasks'] - len(task_results)
    return {'schema': SCHEMA, 'source': 'archived_png_simulation', 'status': status,
        'createdAt': manifest['createdAt'], 'evidenceDigest': manifest['binding'],
        'automaticInventory': False, 'liveNavigationValidated': False,
        'counts': counts, 'baselineComparison': {
            'reviewReady': old['counts']['review_ready'], 'observations': old['counts']['frameAttempts'],
            'needsReview': old['counts']['needs_review'], 'notCaptured': old['counts']['not_captured'],
            'matches': status == 'completed' and counts['reviewReady'] == old['counts']['review_ready']
                and counts['observations'] == old['counts']['frameAttempts']
                and counts['needsReview'] == old['counts']['needs_review']
                and counts['notCaptured'] == old['counts']['not_captured']},
        'tasks': task_results}

def task_result(task, state, status, reason=None):
    history = state['history'] if state is not None else []
    return {'task': task['id'], 'status': status, 'reason': reason,
        'observations': len(history), 'simulatedInputs': sum(e['simulatedInput'] for e in history)}

def run(root, plan, annotations, prior, job, *, host='PC1', stop_after=None):
    g.require(host in ('PC1', 'PC2'), 'invalid_simulation_host')
    g.require(stop_after is None or stop_after >= 1, 'invalid_stop_after')
    frames, anchors, hashes, binding, old = prepare(root, plan, annotations, prior)
    job.mkdir(parents=True, exist_ok=True)
    lock = job / '.operation-replay.lock'
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError:
        raise g.GuardError('replay_locked_verify_owner_before_recovery')
    try:
        os.write(fd, str(os.getpid()).encode())
        manifest_path = job / 'operation-manifest.json'
        if manifest_path.exists():
            manifest = read(manifest_path)
            g.require(manifest.get('schema') == SCHEMA and manifest.get('binding') == binding
                and manifest.get('host') == host, 'operation_replay_evidence_changed')
        else:
            g.require(not any(p.name != lock.name for p in job.iterdir()), 'new_replay_requires_empty_job')
            manifest = {'schema': SCHEMA, 'binding': binding, 'host': host,
                'createdAt': datetime.now(timezone.utc).isoformat()}
            g.atomic(manifest_path, manifest)
        cache = {}
        results = []
        processed = 0
        final_path = job / 'summary.json'
        completed_before = final_path.exists()
        def result(status):
            return summary(manifest, results, old, status)
        for task in r.create_tasks():
            seq = frames.get(task['id'], [])
            if not seq:
                results.append(task_result(task, None, 'not_captured', 'archive_exhausted'))
                continue
            session_id = binding + ':' + task['id']
            path = job / (task['id'].replace(':', '-') + '.journal.json')
            observations = [observe(root, item, hashes, anchors, cache) for item in seq]
            if path.exists():
                state = g.load(path)
            else:
                g.require(not completed_before, 'completed_replay_journal_missing')
                state = g.initialize(path, session_id=session_id, host=host,
                    account=task['account'], category=task['category'], species=task['species'])
            i = verify_journal(state, task, observations, session_id, host)
            if state['pending'] is not None:
                results.append(task_result(task, state, 'blocked', 'interrupted_action_requires_review'))
                return result('blocked')
            if state['status'] == 'stopped' and state['navigation']['status'] == 'active':
                results.append(task_result(task, state, 'blocked', state.get('blocker', 'guard_stopped')))
                return result('blocked')
            while i < len(observations) and not state['navigation']['pages'] and state['status'] == 'active':
                g.require(not completed_before, 'completed_replay_journal_incomplete')
                current = observations[i]
                before = observations[i-1] if i else current
                intent = g.session_intent(state)
                transport = g.SimulatedTransport([current] if i == 0 else [before, current])
                state = g.dispatch(path, intent, transport)
                advanced = verify_journal(state, task, observations, session_id, host)
                if advanced == i:
                    results.append(task_result(task, state, 'blocked', state.get('blocker', 'no_progress')))
                    return result('blocked')
                g.require(advanced == i+1, 'unexpected_journal_progress')
                i = advanced
                processed += 1
                if stop_after is not None and processed >= stop_after:
                    partial_status = ('review_ready' if state['navigation']['pages'] else
                        'needs_review' if state['status'] == 'stopped' or i == len(observations) else 'pending')
                    reason = state.get('blocker', 'archive_exhausted' if partial_status == 'needs_review' else None)
                    results.append(task_result(task, state, partial_status, reason))
                    return result('checkpointed')
            ready = bool(state['navigation']['pages'])
            results.append(task_result(task, state, 'review_ready' if ready else 'needs_review',
                None if ready else state.get('blocker', 'archive_exhausted')))
        report = result('completed')
        g.require(report['baselineComparison']['matches'], 'guard_replay_differs_from_prior_review')
        if completed_before:
            g.require(read(final_path) == report, 'completed_replay_summary_changed')
        else:
            g.atomic(final_path, report)
        return report
    finally:
        os.close(fd)
        lock.unlink()

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ('source', 'plan', 'annotations', 'prior', 'job'):
        parser.add_argument(name, type=Path)
    parser.add_argument('--host', choices=('PC1','PC2'), default='PC1')
    parser.add_argument('--stop-after', type=int)
    args = parser.parse_args()
    report = run(args.source, args.plan, args.annotations, args.prior, args.job,
        host=args.host, stop_after=args.stop_after)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if report['status'] == 'blocked':
        raise SystemExit(2)
