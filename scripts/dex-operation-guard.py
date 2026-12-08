"""Phase 04.6: offline-only, fail-closed navigation dispatch and durable intent journal.

The transport is a concrete scripted simulator. It cannot reach ADB, a phone, a
network, or the inventory ledger. The existing navigation policy owns evidence
acceptance; this module owns dispatch barriers and interrupted-action recovery.
"""
import importlib.util
import hashlib
import json
import os
from pathlib import Path
from copy import deepcopy
from uuid import uuid4

def sibling(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

nav = sibling('navigation', 'dex-navigation.py')
PACKAGES = {'main': 'com.nianticlabs.pikmin', 'c1': 'com.pikmin.c1', 'c2': 'com.pikmin.c2'}
INPUT_ACTIONS = frozenset({'open_category', 'show_owned_list', 'select_color',
    'reveal_and_select_color', 'scroll_one_row', 'retry_smaller_scroll'})
READ_ACTIONS = frozenset({'inspect', 'capture_new_frame', 'wait_and_recapture',
    'verify_empty_or_scroll'})
SCHEMA = 'dex-operation-safety-v1'

class GuardError(ValueError):
    pass

def require(condition, reason):
    if not condition:
        raise GuardError(reason)

class SimulatedTransport:
    """Scripted observations and abstract action log; no real input implementation."""
    def __init__(self, frames):
        self.frames = list(deepcopy(frames))
        self.actions = []
        self.reads = 0
    def capture(self):
        self.reads += 1
        require(bool(self.frames), 'simulated_frame_missing')
        return self.frames.pop(0)
    def perform(self, kind):
        require(kind in INPUT_ACTIONS, 'unsupported_simulated_action')
        self.actions.append(kind)

def atomic(path, data):
    tmp = path.with_name(path.name + '.tmp')
    with tmp.open('w', encoding='utf-8', newline='\n') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)

def initialize(path, *, session_id, host, account, category, species):
    path = Path(path)
    require(isinstance(session_id, str) and bool(session_id.strip()), 'session_id_required')
    require(host in ('PC1', 'PC2') and account in PACKAGES, 'invalid_session_scope')
    # Exclusive creation: an interrupted or completed journal must never be replaced.
    initial = {
        'schema': SCHEMA, 'mode': 'offline_simulation', 'sessionId': session_id,
        'journalId': uuid4().hex, 'host': host, 'account': account,
        'status': 'active', 'pending': None,
        'lastFrame': None, 'navigation': nav.init(f'{account}:{category}:{species}',
            account, category, species), 'history': [], 'inventoryApplied': False,
        'liveDeviceValidated': False,
    }
    with path.open('x', encoding='utf-8', newline='\n') as f:
        json.dump(initial, f, ensure_ascii=False, indent=2)
        f.flush()
        os.fsync(f.fileno())
    return initial

def load(path):
    with Path(path).open(encoding='utf-8') as f:
        s = json.load(f)
    require(s.get('schema') == SCHEMA and s.get('mode') == 'offline_simulation'
        and s.get('host') in ('PC1', 'PC2') and s.get('account') in PACKAGES
        and isinstance(s.get('sessionId'), str) and bool(s['sessionId'].strip())
        and isinstance(s.get('journalId'), str) and len(s['journalId']) == 32
        and all(c in '0123456789abcdef' for c in s['journalId'])
        and s.get('navigation', {}).get('account') == s['account']
        and s.get('inventoryApplied') is False and s.get('liveDeviceValidated') is False,
        'invalid_offline_journal')
    return s

def stop(path, s, reason):
    s['status'] = 'stopped'
    s['blocker'] = reason
    atomic(path, s)
    return s

def stop_flag(path):
    return path.with_name(path.name + '.stop').exists()

def observe(transport, account):
    f = transport.capture()
    require(isinstance(f, dict) and f.get('account') == account
        and f.get('package') == PACKAGES[account], 'foreground_account_mismatch')
    require(nav.sha_valid(f.get('sha256')) and isinstance(f.get('screen'), dict),
        'invalid_observation')
    return f

def session_intent(s):
    """Bind a navigation intent to the immutable host/session, not merely its task."""
    value = {'sessionId': s['sessionId'], 'journalId': s['journalId'], 'host': s['host'],
        'navigation': nav.intent(s['navigation'])}
    value['id'] = hashlib.sha256(json.dumps(value, sort_keys=True,
        separators=(',', ':')).encode()).hexdigest()
    return value

def dispatch(path, requested, transport):
    """One offline action. No automatic retry of a potentially dispatched action."""
    path = Path(path)
    require(type(transport) is SimulatedTransport, 'offline_transport_only')
    lock = path.with_name(path.name + '.lock')
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError:
        raise GuardError('journal_locked_verify_owner_before_recovery')
    try:
        os.write(fd, str(os.getpid()).encode())
        s = load(path)
        if s['status'] != 'active':
            return s
        if s['pending'] is not None:
            return stop(path, s, 'interrupted_action_requires_review')
        if stop_flag(path):
            return stop(path, s, 'emergency_stop')
        expected = session_intent(s)
        require(requested == expected, 'stale_or_foreign_intent')
        navigation = expected['navigation']
        kind = navigation['kind']
        require(kind in INPUT_ACTIONS | READ_ACTIONS, 'unsupported_action')
        try:
            before = observe(transport, s['account'])
            # Input must act on the exact last reviewed frame; an unexpected change
            # is not permission to click an inferred target.
            if kind in INPUT_ACTIONS:
                require(s['lastFrame'] == before['sha256'], 'pre_action_frame_changed')
                reason, suggested = nav.screen_gate(s['navigation'], before['screen'])
                if kind in ('open_category', 'show_owned_list', 'select_color', 'reveal_and_select_color'):
                    require(suggested == kind, 'pre_action_screen_mismatch')
                else:
                    require(reason is None, 'pre_scroll_screen_mismatch')
            if stop_flag(path):
                return stop(path, s, 'emergency_stop')
            s['pending'] = {'intentId': expected['id'], 'kind': kind,
                'account': s['account'], 'beforeSha256': before['sha256']}
            atomic(path, s)  # persist BEFORE any simulated input; crash => stop, never replay
            if stop_flag(path):
                return stop(path, s, 'emergency_stop')
            if kind in INPUT_ACTIONS:
                transport.perform(kind)
            if stop_flag(path):
                return stop(path, s, 'emergency_stop')
            after = before if kind == 'inspect' else observe(transport, s['account'])
            if stop_flag(path):
                return stop(path, s, 'emergency_stop')
            reply = {'intentId': navigation['id'], 'account': s['account'],
                'sha256': after['sha256'], 'screen': after['screen']}
            if 'pair' in after:
                reply['pair'] = after['pair']
            result = nav.consume(s['navigation'], reply)
            s['navigation'] = result
            s['lastFrame'] = after['sha256']
            s['history'].append({'intentId': expected['id'], 'kind': kind,
                'simulatedInput': kind in INPUT_ACTIONS,
                'beforeSha256': before['sha256'], 'afterSha256': after['sha256'],
                'result': result['log'][-1]['result']})
            s['pending'] = None
            if result['status'] != 'active':
                s['status'] = 'stopped'
                s['blocker'] = result.get('blocker', 'manual_review')
            atomic(path, s)
            return s
        except ValueError as exc:
            # If pending exists, preserve it. Never retry an uncertain action.
            return stop(path, s, str(exc) if isinstance(exc, GuardError) else 'navigation_evidence_rejected')
    finally:
        os.close(fd)
        lock.unlink()
