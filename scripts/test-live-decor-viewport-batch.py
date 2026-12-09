"""Batch coverage and fail-closed grouping regression."""
import importlib.util
import unittest
from pathlib import Path
from PIL import Image,ImageDraw

spec=importlib.util.spec_from_file_location('batch',Path(__file__).with_name('live-decor-viewport-batch.py'))
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)

def cards(lengths=(3,)):
    z=Image.new('1',(94,22))
    ImageDraw.Draw(z).rectangle((12,2,72,18),fill=255)
    return {(row,col):{'name':z,'nameY':960+267*row,'cell':{'modelVisibility':'color_present'}}
            for row,n in enumerate(lengths) for col in range(1,n+1)}

class Tests(unittest.TestCase):
    def test_plan_sorted_complete_visible_rows(self):
        self.assertEqual(b.planned_cards(cards((5,2)),10),[(0,i) for i in range(1,6)]+[(1,1),(1,2)])
    def test_invalid_coverage_stops(self):
        for c in ({},cards((4,2)),{(1,1):cards()[(0,1)]}):
            with self.assertRaises(ValueError):b.planned_cards(c,10)
        c=cards();del c[(0,2)]
        with self.assertRaises(ValueError):b.planned_cards(c,10)
        with self.assertRaises(ValueError):b.planned_cards(cards(),2)
    def test_unclear_model_stops_before_any_tap(self):
        c=cards();c[(0,2)]['cell']['modelVisibility']='loading_or_unclear'
        with self.assertRaises(ValueError):b.planned_cards(c,10)
    def test_pair_requires_two_worn_candidates_and_matching_native_label(self):
        a={'locator':[0,1],'assignedFamily':'chefHat','wornHint':'no_hat_visual_hint'}
        x={'locator':[0,2],'assignedFamily':'chefHat','wornHint':'visible_hat_candidate'}
        y={'locator':[0,3],'assignedFamily':'chefHat','wornHint':'visible_hat_candidate'}
        pairs=[{'locators':[[0,i],[0,j]],'status':'possible_same_design_review_only'} for i,j in ((1,2),(1,3),(2,3))]
        q=b.grouped_hints([a,x,y],pairs)
        self.assertEqual(len(q),1)
        self.assertEqual(q[0]['locators'],[[0,2],[0,3]])
        self.assertFalse(q[0]['exactVariantVerified'])
        self.assertFalse(q[0]['releaseEligible'])
        y['assignedFamily']='other'
        self.assertEqual(b.grouped_hints([a,x,y],pairs),[])
    def test_batch_anchor_change_rejected(self):
        a=cards();c=cards()
        c[(0,1)]['name']=Image.new('1',(94,22))
        with self.assertRaises(ValueError):b.s.compare_lists(a,c)
if __name__=='__main__':unittest.main()
