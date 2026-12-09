"""Regression for the reviewed variant-bank intake and candidate gates."""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('v',Path(__file__).with_name('review-live-variant-evidence.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
ROWS=[{'category':'roadside','species':'blue','series':k,'kind':'rare' if k=='coinRare' else 'ordinary'}
      for k in ('greenSticker','blueSticker','yellowSticker','coin','coinRare')]
BASE={'account':'main','category':'roadside','species':'blue','sourceSha256':'a'*64,
      'detailSha256':'b'*64,'possibleCatalogSeries':['greenSticker','blueSticker','yellowSticker'],
      'feature':{'shape':[1]},'beforeJob':'local-11111111-1111-1111-1111-111111111111','reportSha256':'c'*64,
      'crop':None}
ENTRY={'manualVisualReview':True,'manualVisibleWorn':True,'manualExactSeriesReviewed':True,
       'reviewedSampleKey':'main-blue-001','series':'blueSticker'}
class Tests(unittest.TestCase):
    def test_requires_review_of_wear_and_exact_series(self):
        self.assertEqual(m.reference(ENTRY,BASE,ROWS)['series'],'blueSticker')
        for key in ('manualVisualReview','manualVisibleWorn','manualExactSeriesReviewed'):
            with self.assertRaises(ValueError):m.reference({**ENTRY,key:False},BASE,ROWS)
    def test_family_cannot_be_relabelled_as_rare_coin(self):
        with self.assertRaises(ValueError):m.reference({**ENTRY,'series':'coinRare'},BASE,ROWS)
    def test_holdout_not_admitted_to_reference_bank(self):
        with self.assertRaises(ValueError):m.reference(ENTRY,{**BASE,'account':'c2'},ROWS)
    def test_repeated_sample_or_crop_does_not_count_twice(self):
        a=m.reference(ENTRY,BASE,ROWS)
        for b in [a,{**a,'reviewedSampleKey':'main-blue-002','detailSha256':'d'*64}]:
            with self.assertRaises(ValueError):m.unique_refs([a,b])
    def test_coverage_keeps_all_competing_variants(self):
        q=m.coverage(ROWS,[m.reference(ENTRY,BASE,ROWS)],('roadside',))[0]
        self.assertEqual(q['support'],{'greenSticker':0,'blueSticker':1,'yellowSticker':0,'coin':0,'coinRare':0})
        self.assertEqual(len(q['missingSeries']),5)
        self.assertFalse(q['completeCompetingReferenceBank'])
    def test_no_native_label_only_worn_promotion(self):
        q=m.query_decision({'manualVisualReview':True,'manualVisibleWorn':False},{**BASE,'account':'c2'},[],ROWS)
        self.assertEqual(q['reason'],'wear_not_manually_confirmed')
        self.assertIsNone(q['candidate'])
    def test_main_not_counted_as_holdout(self):
        self.assertEqual(m.query_decision(ENTRY,BASE,[],ROWS)['reason'],'calibration_account_not_holdout')
    def test_conflicting_visual_candidate_rejected(self):
        with patch.object(m.v,'decide',return_value={'candidate':{'series':'coinRare'}}):
            q=m.query_decision(ENTRY,{**BASE,'account':'c2'},[],ROWS)
            self.assertEqual(q['reason'],'visual_variant_conflicts_with_native_family')
            self.assertIsNone(q['candidate'])
if __name__=='__main__':unittest.main()
