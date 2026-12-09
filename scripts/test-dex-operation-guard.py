import importlib.util
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('guard', Path(__file__).with_name('dex-operation-guard.py'))
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)

def frame(ch, account='main', category='restaurant', selected='red', **kw):
    return {'account': account, 'package': g.PACKAGES[account], 'sha256': ch*64,
        'screen': {'category': category, 'state': 'owned_list_visible',
        'filter': {'state': 'single_visible', 'selected': selected}, 'listedVisible': 1,
        'rows': [{'visibleCards': [{'modelVisibility': 'color_present'}]}]}, **kw}

class SafetyTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / 'journal.json'
        self.state = g.initialize(self.path, session_id='fixture', host='PC1',
            account='main', category='restaurant', species='red')

    def step(self, *frames):
        t = g.SimulatedTransport(frames)
        self.state = g.dispatch(self.path, g.session_intent(self.state), t)
        return t

    def test_category_color_and_scroll(self):
        a = frame('a', category='cafe')
        b = frame('b', selected='yellow')
        c = frame('c')
        self.assertEqual(self.step(a).actions, [])
        self.assertEqual(self.step(a, b).actions, ['open_category'])
        self.assertEqual(self.step(b, c).actions, ['select_color'])
        pair = {'task': 'main:restaurant:red', 'previousSha256': 'c'*64,
            'currentSha256': 'd'*64, 'link': {'status': 'review_overlap',
            'offsetHalfPx': 267, 'rows': [
                {'i': 1, 'j': 0, 'offset': 267, 'matchingCells': 5, 'score': .94},
                {'i': 2, 'j': 1, 'offset': 267, 'matchingCells': 4, 'score': .92}]}}
        self.assertEqual(self.step(c, frame('d', pair=pair)).actions, ['scroll_one_row'])
        self.assertEqual(len(self.state['navigation']['pages']), 2)
        self.assertFalse(self.state['inventoryApplied'])
        self.assertFalse(self.state['liveDeviceValidated'])
        self.assertIsNone(self.state['pending'])

    def test_wrong_account_before_any_input(self):
        t = self.step(frame('a', account='c1'))
        self.assertEqual(t.actions, [])
        self.assertEqual(self.state['blocker'], 'foreground_account_mismatch')

    def test_wrong_package_even_with_expected_account(self):
        a = frame('a')
        a['package'] = g.PACKAGES['c2']
        self.step(a)
        self.assertEqual(self.state['blocker'], 'foreground_account_mismatch')

    def test_post_action_account_change_stops_and_keeps_pending(self):
        a = frame('a', category='cafe')
        self.step(a)
        t = self.step(a, frame('b', account='c2'))
        self.assertEqual(t.actions, ['open_category'])
        self.assertEqual(self.state['blocker'], 'foreground_account_mismatch')
        self.assertIsNotNone(self.state['pending'])
        retry = g.SimulatedTransport([a])
        g.dispatch(self.path, {}, retry)
        self.assertEqual(retry.reads, 0)

    def test_changed_preflight_frame_stops_without_click(self):
        self.step(frame('a', category='cafe'))
        t = self.step(frame('b', category='cafe'))
        self.assertEqual(t.actions, [])
        self.assertEqual(self.state['blocker'], 'pre_action_frame_changed')

    def test_stale_intent_does_not_read_or_mutate(self):
        old = g.session_intent(self.state)
        self.step(frame('a'))
        before = self.path.read_bytes()
        t = g.SimulatedTransport([])
        with self.assertRaisesRegex(g.GuardError, 'stale_or_foreign_intent'):
            g.dispatch(self.path, old, t)
        self.assertEqual(t.reads, 0)
        self.assertEqual(self.path.read_bytes(), before)

    def test_interrupted_action_is_not_redispatched(self):
        a = frame('a', category='cafe')
        self.step(a)
        intent = g.session_intent(self.state)
        t = g.SimulatedTransport([a, frame('b')])
        with patch.object(t, 'perform', side_effect=RuntimeError('simulated crash')):
            with self.assertRaises(RuntimeError):
                g.dispatch(self.path, intent, t)
        self.assertIsNotNone(g.load(self.path)['pending'])
        retry = g.SimulatedTransport([a, frame('b')])
        state = g.dispatch(self.path, intent, retry)
        self.assertEqual(state['blocker'], 'interrupted_action_requires_review')
        self.assertEqual(retry.actions, [])
        self.assertEqual(retry.reads, 0)

    def test_emergency_stop_before_capture(self):
        self.path.with_name(self.path.name + '.stop').touch()
        t = self.step(frame('a'))
        self.assertEqual(t.reads, 0)
        self.assertEqual(self.state['blocker'], 'emergency_stop')

    def test_emergency_stop_after_preflight_before_input(self):
        a = frame('a', category='cafe')
        self.step(a)
        t = g.SimulatedTransport([a, frame('b')])
        original = t.capture
        def capture():
            f = original()
            self.path.with_name(self.path.name + '.stop').touch()
            return f
        with patch.object(t, 'capture', side_effect=capture):
            state = g.dispatch(self.path, g.session_intent(self.state), t)
        self.assertEqual(t.actions, [])
        self.assertEqual(state['blocker'], 'emergency_stop')

    def test_emergency_stop_after_input_keeps_pending(self):
        a = frame('a', category='cafe')
        self.step(a)
        t = g.SimulatedTransport([a, frame('b')])
        original = t.perform
        def perform(kind):
            original(kind)
            self.path.with_name(self.path.name + '.stop').touch()
        with patch.object(t, 'perform', side_effect=perform):
            state = g.dispatch(self.path, g.session_intent(self.state), t)
        self.assertEqual(t.actions, ['open_category'])
        self.assertIsNotNone(state['pending'])
        self.assertEqual(state['blocker'], 'emergency_stop')
        self.assertEqual(t.reads, 1)

    def test_wait_and_recapture_and_duplicate_no_extra_page(self):
        a = frame('a')
        a['screen']['rows'][0]['visibleCards'][0]['modelVisibility'] = 'unknown'
        self.step(a)
        self.assertEqual(g.session_intent(self.state)['navigation']['kind'], 'wait_and_recapture')
        self.assertEqual(self.step(a, frame('b')).actions, [])
        self.assertEqual(self.step(frame('b'), frame('b')).actions, ['scroll_one_row'])
        self.assertEqual(len(self.state['navigation']['pages']), 1)
        self.assertEqual(self.state['history'][-1]['result'], 'duplicate_frame')

    def test_unverified_empty_list_only_recaptures(self):
        a = frame('a')
        a['screen']['listedVisible'] = 0
        a['screen']['rows'] = []
        self.step(a)
        self.assertEqual(g.session_intent(self.state)['navigation']['kind'], 'verify_empty_or_scroll')
        self.assertEqual(self.step(a, frame('b')).actions, [])
        self.assertEqual(len(self.state['navigation']['pages']), 1)

    def test_no_other_transport_or_journal_overwrite(self):
        with self.assertRaisesRegex(g.GuardError, 'offline_transport_only'):
            g.dispatch(self.path, g.session_intent(self.state), object())
        with self.assertRaises(FileExistsError):
            g.initialize(self.path, session_id='new', host='PC2',
                account='c1', category='restaurant', species='red')

    def test_same_navigation_cannot_replay_across_host_or_session(self):
        old = g.session_intent(self.state)
        for host, session_id in [('PC2', 'fixture'), ('PC1', 'other'), ('PC1', 'fixture')]:
            p = Path(self.temp.name) / (host + session_id + '.json')
            other = g.initialize(p, session_id=session_id, host=host,
                account='main', category='restaurant', species='red')
            self.assertEqual(g.session_intent(other)['navigation'], old['navigation'])
            before = p.read_bytes()
            transport = g.SimulatedTransport([frame('a')])
            with self.assertRaisesRegex(g.GuardError, 'stale_or_foreign_intent'):
                g.dispatch(p, old, transport)
            self.assertEqual(transport.reads, 0)
            self.assertEqual(p.read_bytes(), before)

    def test_pc2_scope_and_locked_journal(self):
        p = Path(self.temp.name) / 'pc2.json'
        s = g.initialize(p, session_id='pc2', host='PC2',
            account='c1', category='restaurant', species='red')
        lock = p.with_name(p.name + '.lock')
        lock.touch()
        t = g.SimulatedTransport([frame('a', account='c1')])
        with self.assertRaisesRegex(g.GuardError, 'journal_locked'):
            g.dispatch(p, g.session_intent(s), t)
        self.assertEqual(t.reads, 0)
        lock.unlink()
        s = g.dispatch(p, g.session_intent(s), t)
        self.assertEqual(s['host'], 'PC2')
        self.assertEqual(len(s['navigation']['pages']), 1)

if __name__ == '__main__':
    unittest.main()
