"""Regression: cache optimizations cannot change the frozen synthetic outputs."""
import hashlib
import importlib.util
import json
import unittest
from pathlib import Path
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('benchmark',Path(__file__).with_name('benchmark-heart-evidence.py'))
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)

class HeartPerformanceTests(unittest.TestCase):
    def test_output_matches_preoptimization_fixture_and_reuses_crops(self):
        cases=b.workload();templates=[b.f.heart_ref()]
        with patch.object(b.s,'slot',wraps=b.s.slot) as counted:
            results=[b.s.hearts(im,col,y,templates,cell_visible=True) for im,col,y in cases]
        digest=hashlib.sha256(json.dumps(results,sort_keys=True).encode()).hexdigest()
        self.assertEqual(digest,'9ca7c3a8abc7c0c5a87888b58ec627a1e7a955889868781d413bb66b4c20a695')
        # Previous implementation performed 5880 calls. Count work, not elapsed
        # time: the latter depends on the host and concurrent processes.
        self.assertLess(counted.call_count,4000)

    def test_cache_does_not_cross_screenshots(self):
        t=[b.f.heart_ref()]
        a=b.f.roster(('red',),badge='none');c=b.f.roster(('gray',),badge='none')
        with patch.object(b.s,'slot',wraps=b.s.slot) as counted:
            first=b.s.hearts(a,3,1800,t,cell_visible=True)
            n=counted.call_count
            second=b.s.hearts(c,3,1800,t,cell_visible=True)
            self.assertGreater(counted.call_count,n)
        self.assertEqual(first['candidate']['slots'],['red'])
        self.assertEqual(second['candidate']['slots'],['gray'])

if __name__=='__main__':unittest.main()
