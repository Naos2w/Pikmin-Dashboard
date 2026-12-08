import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image, ImageDraw

spec = importlib.util.spec_from_file_location('operation', Path(__file__).with_name('replay-dex-operation.py'))
o = importlib.util.module_from_spec(spec)
spec.loader.exec_module(o)

def write(path, value):
    path.write_text(json.dumps(value), encoding='utf-8')

def image(path, selected):
    """Actual synthetic PNG exercising the existing pixel detector, not a mocked result."""
    im = Image.new('RGB', (640, 1386), 'white')
    d = ImageDraw.Draw(im)
    # Unique olive title and dark owned-list anchor.
    for x, w, h in [(261,8,12),(280,15,7),(310,11,15),(337,18,11),(366,9,14)]:
        d.rectangle((x, 230-h//2, x+w, 230+h//2), fill=(130,150,50))
    for x, w, h in [(255,14,12),(279,9,16),(301,17,6),(331,13,14),(359,20,10)]:
        d.rectangle((x, 400-h//2, x+w, 400+h//2), fill=(35,35,35))
    for i, sp in enumerate(o.r.dex.COLORS):
        x = round(278+53.3*i)
        if x+13 >= 640:
            break
        rgb = o.r.dex.ACTIVE[i] if sp == selected else o.r.dex.FADED[i]
        d.ellipse((x-11,488,x+11,510), fill=rgb)
        if sp == selected:
            d.rectangle((x-5,516,x+5,525), fill=(140,140,140))
    d.rectangle((65,600,112,655), fill=(225,70,75))
    d.rectangle((62,720,115,729), fill=(40,40,40))
    im.save(path)

class ReplayTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.job = self.root / 'guard'
        self.plan = self.root / 'plan.json'
        self.annotations = self.root / 'annotations.json'
        self.prior = self.root / 'baseline' / 'summary.json'
        image(self.root / 'yellow.png', 'yellow')
        image(self.root / 'red.png', 'red')
        write(self.plan, {'schema':'dex-scan-replay-v1', 'frames':{
            'main:restaurant:red': [{'account':'main','file':'yellow.png'}, {'account':'main','file':'red.png'}],
            'c1:restaurant:red': [{'account':'c1','file':'red.png'}],
            'c2:restaurant:ice': [{'account':'c2','file':'yellow.png'}]}})
        write(self.annotations, {'schema':'dex-filter-annotations-v1','anchors':{
            'ownedDivider':{'file':'red.png','y':400},
            'titles':{'chefHat':{'file':'red.png','y':230}}}})
        old = o.r.run(self.root, self.plan, self.annotations, self.prior.parent)
        self.assertEqual(old['counts']['review_ready'], 2)
        self.assertEqual(old['counts']['frameAttempts'], 4)
        self.assertEqual(old['counts']['needs_review'], 1)

    def run_job(self, **kw):
        return o.run(self.root, self.plan, self.annotations, self.prior, self.job, **kw)

    def test_actual_png_detector_and_end_to_end_resume(self):
        baseline = self.prior.read_bytes()
        first = self.run_job(stop_after=1)
        self.assertEqual(first['status'], 'checkpointed')
        self.assertEqual(first['counts']['observations'], 1)
        self.assertFalse((self.job/'summary.json').exists())
        journal = self.job / 'main-restaurant-red.journal.json'
        self.assertEqual(o.g.load(journal)['navigation']['nextAction'], 'select_color')
        full = self.run_job()
        self.assertEqual(full['status'], 'completed')
        self.assertTrue(full['baselineComparison']['matches'])
        self.assertEqual(full['counts']['reviewReady'], 2)
        self.assertEqual(full['counts']['notCaptured'], 93)
        self.assertEqual(full['counts']['needsReview'], 1)
        self.assertEqual(full['counts']['simulatedInputs'], 1)
        self.assertEqual(full['counts']['observations'], 4)
        self.assertEqual(full['counts']['deviceCommands'], 0)
        self.assertEqual(full['counts']['inventoryApplied'], 0)
        self.assertEqual(full['counts']['completeFilteredLists'], 0)
        saved = (self.job/'summary.json').read_bytes()
        self.assertEqual(self.run_job(), full)
        self.assertEqual((self.job/'summary.json').read_bytes(), saved)
        self.assertEqual(self.prior.read_bytes(), baseline)

    def test_interrupted_pending_never_replays(self):
        self.run_job(stop_after=1)
        journal = self.job / 'main-restaurant-red.journal.json'
        with patch.object(o.g.SimulatedTransport, 'perform', side_effect=RuntimeError('interrupted')):
            with self.assertRaises(RuntimeError):
                self.run_job()
        pending = journal.read_bytes()
        self.assertIsNotNone(o.g.load(journal)['pending'])
        with patch.object(o.g.SimulatedTransport, 'perform', side_effect=AssertionError('must not replay')):
            result = self.run_job()
        self.assertEqual(result['status'], 'blocked')
        self.assertEqual(result['tasks'][0]['reason'], 'interrupted_action_requires_review')
        self.assertEqual(journal.read_bytes(), pending)
        self.assertFalse((self.job/'summary.json').exists())

    def test_tampered_journal_is_rejected(self):
        self.run_job(stop_after=1)
        journal = self.job / 'main-restaurant-red.journal.json'
        value = o.g.load(journal)
        value['history'][0]['afterSha256'] = 'f'*64
        write(journal, value)
        with self.assertRaisesRegex(o.g.GuardError, 'journal_history_evidence_mismatch'):
            self.run_job()

    def test_changed_archive_and_host_cannot_resume(self):
        self.run_job(stop_after=1)
        with self.assertRaisesRegex(o.g.GuardError, 'operation_replay_evidence_changed'):
            self.run_job(host='PC2')
        image(self.root / 'yellow.png', 'blue')
        with self.assertRaisesRegex(o.g.GuardError, 'invalid_or_stale_replay_baseline'):
            self.run_job()

    def test_cross_task_same_account_reuse_is_not_counted(self):
        data = o.read(self.plan)
        data['frames']['main:restaurant:yellow'] = [{'account':'main','file':'red.png'}]
        write(self.plan, data)
        other = self.root / 'other-baseline'
        o.r.run(self.root, self.plan, self.annotations, other)
        with self.assertRaisesRegex(o.g.GuardError, 'cross_task_frame_reuse'):
            o.run(self.root, self.plan, self.annotations, other/'summary.json', self.job)
        self.assertFalse(self.job.exists())

    def test_baseline_count_mismatch_prevents_final_report(self):
        value = o.read(self.prior)
        value['counts']['needs_review'] += 1
        value['counts']['not_captured'] -= 1
        write(self.prior, value)
        with self.assertRaisesRegex(o.g.GuardError, 'guard_replay_differs_from_prior_review'):
            self.run_job()
        self.assertFalse((self.job/'summary.json').exists())

    def test_emergency_stop_prevents_next_task_dispatch(self):
        self.run_job(stop_after=1)
        journal = self.job / 'main-restaurant-red.journal.json'
        journal.with_name(journal.name + '.stop').touch()
        with patch.object(o.g.SimulatedTransport, 'perform', side_effect=AssertionError('must not dispatch')):
            result = self.run_job()
        self.assertEqual(result['status'], 'blocked')
        self.assertEqual(result['tasks'][0]['reason'], 'emergency_stop')
        self.assertFalse((self.job/'c1-restaurant-red.journal.json').exists())
        self.assertFalse((self.job/'summary.json').exists())

    def test_completed_report_tamper_does_not_rewrite(self):
        self.run_job()
        path = self.job/'summary.json'
        value = o.read(path)
        value['counts']['observations'] += 1
        write(path, value)
        before = path.read_bytes()
        with self.assertRaisesRegex(o.g.GuardError, 'completed_replay_summary_changed'):
            self.run_job()
        self.assertEqual(path.read_bytes(), before)

if __name__ == '__main__':
    unittest.main()
