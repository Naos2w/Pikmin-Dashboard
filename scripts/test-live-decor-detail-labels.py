"""Synthetic regression for native detail label evidence; no device or inventory changes."""
import importlib.util
import unittest
from pathlib import Path
from PIL import Image, ImageDraw

spec=importlib.util.spec_from_file_location('detail',Path(__file__).with_name('live-decor-detail-labels.py'))
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)

RED=(205,90,85)
GREEN=(145,155,65)

def frame(family='macaron',y=1100,pin_offset=-10,with_pin=True,with_label=True):
    im=Image.new('RGB',(640,1386),'white')
    draw=ImageDraw.Draw(im)
    # Deliberately distinct synthetic glyph masks, not game screenshots.
    draw.rectangle((170,y-9,194,y+9),fill=RED)
    draw.rectangle((207,y-9,234,y+9),fill=RED)
    if with_label:
        x=258 if family=='macaron' else 315
        draw.rectangle((x,y-9,x+39,y+9),fill=GREEN)
    if with_pin:
        draw.ellipse((90,y+pin_offset,141,y+pin_offset+50),fill=RED)
        draw.polygon([(96,y+pin_offset+35),(135,y+pin_offset+35),(115,y+pin_offset+67)],fill=RED)
    return im

def ref(family,im,category='sweet',y=1100,sha='a'*64):
    return {'category':category,'family':family,'source':{'imageSha256':sha},'parts':d.extract(im,y)}

class DetailLabels(unittest.TestCase):
    def setUp(self):
        self.bank=[ref('macaron',frame()),ref('donut',frame('donut'),sha='b'*64)]

    def test_shifted_pin_preserves_family(self):
        q=d.recognize(frame('donut',y=1150,pin_offset=7),self.bank)
        self.assertEqual(q['assignedFamily'],'donut')
        self.assertGreaterEqual(q['scores']['pin'],.72)
        self.assertFalse(q['wornVerified'])
        self.assertIsNone(q['wearState'])
        self.assertIsNone(q['exactVariant'])
        self.assertFalse(q['releaseEligible'])
        self.assertEqual(q['inventoryApplied'],0)

    def test_missing_or_clipped_pin_rejected(self):
        for im in [frame(with_pin=False),frame(pin_offset=-44),frame(pin_offset=33)]:
            self.assertEqual(d.recognize(im,self.bank)['status'],'needs_review')

    def test_missing_label_and_blank_rejected(self):
        for im in [frame(with_label=False),Image.new('RGB',(640,1386),'white')]:
            self.assertIsNone(d.recognize(im,self.bank)['assignedFamily'])

    def test_ambiguous_templates_rejected(self):
        bank=self.bank+[ref('donut',frame(),sha='c'*64)]
        self.assertEqual(d.recognize(frame(),bank)['reason'],'ambiguous_native_label')

    def test_rare_and_regular_remain_candidates_only(self):
        q=d.recognize(frame(),[ref('chefHat',frame(),category='restaurant')])
        self.assertEqual(q['possibleCatalogSeries'],['chefHat','chefHatRare'])
        self.assertFalse(q['exactVariantVerified'])
        self.assertIsNone(q['exactVariant'])

    def test_wrong_size_rejected(self):
        self.assertEqual(d.recognize(Image.new('RGB',(1280,2772)),self.bank)['reason'],'unsupported_layout')

if __name__=='__main__':
    unittest.main()
