"""Synthetic geometry regression tests, separate from private archive benchmark."""
import importlib.util, unittest
from pathlib import Path
from PIL import Image, ImageDraw
spec=importlib.util.spec_from_file_location('recognizer',Path(__file__).with_name('recognize-roster.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

def heart(im,x,y,color):
    d=ImageDraw.Draw(im)
    # Draw a visible heart at known UI slot with separate lobes and point.
    d.ellipse((x-8,y-7,x+1,y+1),fill=color)
    d.ellipse((x-1,y-7,x+8,y+1),fill=color)
    d.polygon([(x-8,y-2),(x+8,y-2),(x,y+7)],fill=color)
class Tests(unittest.TestCase):
    def test_counts_and_gold(self):
        for count in (1,2,3,4):
            im=Image.new('RGB',(m.WIDTH,m.HEIGHT),'white')
            for j in range(count):
                heart(im,round(m.CENTERS[2]+(j-(count-1)/2)*21.2),900,(246,197,97) if j==0 else (236,104,104))
            found=m.detect_hearts(im,2,900)
            self.assertIsNotNone(found);self.assertEqual(len(found),count)
            self.assertEqual(found[0]['label'],'gold')
            self.assertTrue(all(h['label']=='red' for h in found[1:]))
    def test_blank_and_unknown(self):
        im=Image.new('RGB',(m.WIDTH,m.HEIGHT),'white')
        self.assertIsNone(m.detect_hearts(im,1,900))
        self.assertIsNone(m.species_hint(im,1,900))
        self.assertEqual(m.favorite(im,1,900),'unknown')
    def test_layout_guard(self):
        with self.assertRaises(ValueError):m.recognize(Image.new('RGB',(800,1000),'white'))
if __name__=='__main__':unittest.main()
