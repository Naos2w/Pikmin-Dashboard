"""Regression for recognition-driven detail navigation gates."""
import importlib.util
import unittest
from pathlib import Path
from PIL import Image,ImageDraw
spec=importlib.util.spec_from_file_location('s',Path(__file__).with_name('live-decor-detail-step.py'))
s=importlib.util.module_from_spec(spec);spec.loader.exec_module(s)

def cards(y=1235,model='color_present'):
    z=Image.new('1',(94,22))
    ImageDraw.Draw(z).rectangle((15,3,70,18),fill=255)
    return {(0,1):{'name':z,'nameY':y,'cell':{'modelVisibility':model}}}

class Tests(unittest.TestCase):
    def test_card_point_and_unknown_model(self):
        self.assertEqual(s.card_point(cards(),(0,1)),(178,2346))
        for values,loc in [(cards(),(0,2)),(cards(model='loading_or_unclear'),(0,1)),
                           (cards(y=1290),(0,1))]:
            with self.assertRaises(ValueError):s.card_point(values,loc)
    def test_return_requires_same_layout_and_name(self):
        self.assertEqual(s.compare_lists(cards(),cards()),{'(0, 1)':1.0})
        for q in [{},cards(y=1240),cards()]:
            if q and q[(0,1)]['nameY']==1235:
                q[(0,1)]['name']=Image.new('1',(94,22))
            with self.assertRaises(ValueError):s.compare_lists(cards(),q)
    def test_unknown_detail_stops(self):
        with self.assertRaisesRegex(ValueError,'Detail label missing'):
            s.verify_detail(Image.new('RGB',(640,1386),'white'),[],{},'sweet')
    def test_wrong_category_or_filter_stops_before_card_selection(self):
        # Empty anchors and image cannot authorize a model tap.
        im=Image.new('RGB',(640,1386),'white')
        anchor=Image.new('1',(144,34))
        with self.assertRaisesRegex(ValueError,'Expected single-color'):
            s.list_signature(im,{'ownedDivider':anchor,'titles':{}},'sweet','blue')

if __name__=='__main__':unittest.main()
