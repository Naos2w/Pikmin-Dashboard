"""Synthetic regression for the experimental sticker color evidence gates."""
import importlib.util
from pathlib import Path
import unittest
from PIL import Image,ImageDraw

spec=importlib.util.spec_from_file_location('sticker',Path(__file__).with_name('roadside-sticker-detail-evidence.py'))
s=importlib.util.module_from_spec(spec);spec.loader.exec_module(s)
LABEL={'status':'assigned_family_candidate','category':'roadside','assignedFamily':'sticker',
       'possibleCatalogSeries':list(s.PALETTES)}

def patch(im,series,x=315,y=410,letter=True):
    d=ImageDraw.Draw(im)
    d.ellipse((x-15,y-15,x+15,y+15),fill=s.PALETTES[series])
    if letter:
        d.rectangle((x-3,y-7,x,y+7),fill=(8,8,8))
        d.rectangle((x,y-7,x+6,y-5),fill=(8,8,8))
        d.rectangle((x+4,y-5,x+6,y),fill=(8,8,8))
        d.rectangle((x,y-1,x+5,y+1),fill=(8,8,8))

class Tests(unittest.TestCase):
    def test_three_lettered_patch_colors(self):
        for series in s.PALETTES:
            im=Image.new('RGB',(640,1386),'white');patch(im,series)
            q=s.recognize(im,LABEL)
            self.assertEqual(q['candidate'],series,q)
            self.assertFalse(q['wornVerified'])
            self.assertFalse(q['exactVariantVerified'])
            self.assertFalse(q['releaseEligible'])
    def test_no_patch_or_letter_is_unknown(self):
        for draw in (False,True):
            im=Image.new('RGB',(640,1386),'white')
            if draw:patch(im,'blueSticker',letter=False)
            self.assertIsNone(s.recognize(im,LABEL)['candidate'])
    def test_multiple_patches_are_ambiguous(self):
        im=Image.new('RGB',(640,1386),'white')
        patch(im,'greenSticker',270,385);patch(im,'blueSticker',335,470)
        self.assertIsNone(s.recognize(im,LABEL)['candidate'])
    def test_wrong_scope_and_family_rejected(self):
        im=Image.new('RGB',(640,1386),'white');patch(im,'yellowSticker')
        for label in ({**LABEL,'category':'restaurant'},{**LABEL,'assignedFamily':'coin'},
                      {**LABEL,'status':'needs_review'},{**LABEL,'possibleCatalogSeries':['blueSticker']}):
            self.assertIsNone(s.recognize(im,label)['candidate'])
    def test_off_model_and_clipped_patch_rejected(self):
        for x,y in ((410,410),(315,315),(230,390)):
            im=Image.new('RGB',(640,1386),'white');patch(im,'greenSticker',x,y)
            self.assertIsNone(s.recognize(im,LABEL)['candidate'])
if __name__=='__main__':unittest.main()
