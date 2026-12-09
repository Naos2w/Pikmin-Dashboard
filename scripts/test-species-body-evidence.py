"""Synthetic geometry and abstention regression, not a real accuracy benchmark."""
import importlib.util
import unittest
from pathlib import Path
from PIL import Image, ImageDraw

spec = importlib.util.spec_from_file_location(
    'body', Path(__file__).with_name('species-body-evidence.py'))
s = importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)

class Tests(unittest.TestCase):
    def viewport(self, face=None, torso=None):
        im = Image.new('RGB', (640, 1386), 'white')
        d = ImageDraw.Draw(im)
        x, y = s.CENTERS[2], 900
        if face:
            d.rectangle((x-13, y-123, x+12, y-93), fill=face)
        if torso:
            d.rectangle((x-8, y-88, x+7, y-67), fill=torso)
        return im

    def classify(self, im, **kwargs):
        return s.body_species(im, 3, 1800, cell_visible=True, **kwargs)

    def test_supported_color_families(self):
        for label, rgb in [('blue',(64,105,195)), ('ice',(120,175,204)),
                           ('yellow',(226,195,65)), ('red',(214,80,72)),
                           ('purple',(145,68,181)), ('winged',(213,104,175))]:
            with self.subTest(label=label):
                q=self.classify(self.viewport(rgb, rgb))
                self.assertEqual(q['candidate'],label)
                self.assertEqual(q['status'],'visual_candidate_for_review')
                for field in ('speciesVerified','identityVerified','releaseEligible'):
                    self.assertFalse(q[field])

    def test_costume_color_in_one_region_abstains(self):
        for face, torso in [((214,80,72),None), (None,(64,105,195)),
                            ((226,195,65),(64,105,195))]:
            q=self.classify(self.viewport(face,torso))
            self.assertIsNone(q['candidate'])

    def test_mixed_ambiguous_palette_abstains(self):
        im=self.viewport((64,105,195),(64,105,195))
        d=ImageDraw.Draw(im)
        x,y=s.CENTERS[2],900
        d.rectangle((x,y-123,x+12,y-93),fill=(214,80,72))
        self.assertIsNone(self.classify(im)['candidate'])

    def test_white_rock_and_intermediate_blue_are_not_confirmed(self):
        for rgb in [(220,220,220),(75,75,75),(80,140,195),(255,255,255)]:
            self.assertIsNone(self.classify(self.viewport(rgb,rgb))['candidate'])

    def test_wrong_geometry_clipped_and_unreviewed_cell_abstain(self):
        im=self.viewport((64,105,195),(64,105,195))
        for args in [(3,1800,False),(0,1800,True),(3,700,True),(3,2600,True)]:
            col,y,visible=args
            self.assertIsNone(s.body_species(im,col,y,cell_visible=visible)['candidate'])
        self.assertIsNone(s.body_species(Image.new('RGB',(800,1000)),3,1800,cell_visible=True)['candidate'])

if __name__=='__main__':
    unittest.main()
