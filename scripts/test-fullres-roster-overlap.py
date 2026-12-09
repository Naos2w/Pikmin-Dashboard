"""Synthetic full-resolution overlap regression; not a real accuracy benchmark."""
import copy
import importlib.util
import random
import unittest
from pathlib import Path
from PIL import Image, ImageDraw

spec=importlib.util.spec_from_file_location('overlap',Path(__file__).with_name('fullres-roster-overlap.py'))
o=importlib.util.module_from_spec(spec);spec.loader.exec_module(o)

def page(ids,ys=(1100,1634,2168),*,repeat=False,clipped=()):
    im=Image.new('RGB',(1280,2772),'white');d=ImageDraw.Draw(im);rows=[]
    for i,(identity,y) in enumerate(zip(ids,ys)):
        cells=[]
        for col,x in enumerate(o.CENTERS,1):
            for band,dy in enumerate((-76,36)):
                rng=random.Random((0 if repeat else identity)*10000+col*17+band)
                for k in rng.sample(range(36),14):
                    xx=x-86+(k%12)*14;yy=y+dy+(k//12)*12
                    d.rectangle((xx-1,yy-1,xx+8,yy+10),fill=(207,207,207))
                    d.rectangle((xx,yy,xx+7,yy+9),fill=(40,40,40))
            cells.append({'col':col,'clipped':i in clipped,'hearts':['red','red'],
                          'species':{'label':'red','share':.95}})
        rows.append({'heartY':y,'cells':cells})
    return im,rows

class Tests(unittest.TestCase):
    def setUp(self):
        self.a,self.ra=page([1,2,3])
        self.b,self.rb=page([2,3,4])
    def review(self):
        return o.review(self.a,self.b,self.ra,self.rb)
    def test_two_rows_same_displacement(self):
        q=self.review()
        self.assertEqual(q['status'],'review_contiguous_overlap',q)
        self.assertEqual([(r['i'],r['j']) for r in q['rows']],[(1,0),(2,1)])
        self.assertEqual(sum(r['matchingCells'] for r in q['rows']),10)
        self.assertFalse(q['inventoryDeduplicated'])
        self.assertFalse(q['persistentIdentityVerified'])
    def test_clipped_edge_only_and_no_interior_gap(self):
        self.a,self.ra=page([1,2,3],clipped=(0,))
        self.b,self.rb=page([1,2,3,4],ys=(760,1294,1828,2362),clipped=(0,))
        q=self.review()
        self.assertEqual(q['status'],'review_contiguous_overlap',q)
        self.assertEqual([(r['i'],r['j']) for r in q['rows']],[(1,1),(2,2)])
        self.rb[2]['cells'][0]['clipped']=True
        self.rb[2]['cells'][1]['clipped']=True
        self.assertEqual(self.review()['status'],'unverified_visible_boundary')
    def test_repeated_text_is_not_unique(self):
        self.a,self.ra=page([1,2,3],repeat=True)
        self.b,self.rb=page([2,3,4],repeat=True)
        self.assertNotEqual(self.review()['status'],'review_contiguous_overlap')
    def test_repeat_text_in_clipped_row_remains_rival(self):
        self.a,self.ra=page([2,2,3],clipped=(0,))
        self.assertNotEqual(self.review()['status'],'review_contiguous_overlap')
    def test_unrelated_pixels_rejected(self):
        self.b,self.rb=page([9,10,11])
        self.assertNotEqual(self.review()['status'],'review_contiguous_overlap')
    def test_wrong_direction_and_no_progress(self):
        self.assertEqual(o.review(self.b,self.a,self.rb,self.ra)['status'],'unresolved')
        self.assertEqual(o.review(self.a,self.a,self.ra,self.ra)['status'],'no_progress')
    def test_attributes_conflict(self):
        self.rb[0]['cells'][0]['hearts']=['gold','gold']
        self.assertNotEqual(self.review()['status'],'review_contiguous_overlap')
    def test_missing_evidence_and_large_displacement(self):
        self.rb[1]['cells']=[]
        self.assertEqual(self.review()['status'],'unverified_visible_boundary')
        self.b,self.rb=page([2,3,4],ys=(800,1334,1868))
        self.assertNotEqual(self.review()['status'],'review_contiguous_overlap')
    def test_one_row_is_insufficient(self):
        self.b,self.rb=page([3,4,5])
        self.assertNotEqual(self.review()['status'],'review_contiguous_overlap')

if __name__=='__main__':unittest.main()
