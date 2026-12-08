import importlib.util, unittest
from pathlib import Path
from PIL import Image,ImageDraw
spec=importlib.util.spec_from_file_location('refine',Path(__file__).with_name('roster-refinement.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Tests(unittest.TestCase):
    def test_sticker_palette_and_dark_glyph(self):
        for label,color in [('greenSticker',(177,223,145)),('blueSticker',(158,220,236)),('yellowSticker',(217,180,118))]:
            im=Image.new('RGB',(72,78),'white');d=ImageDraw.Draw(im)
            d.ellipse((25,28,39,42),fill=color)
            d.line((31,32,31,37,35,37),fill=(40,50,45),width=2)
            result=m.detect_sticker(im)
            self.assertIsNotNone(result);self.assertEqual(result['label'],label)
    def test_blank_abstain(self):
        self.assertIsNone(m.detect_sticker(Image.new('RGB',(72,78),'white')))
    def test_page_gate(self):
        strong={'matchingCells':5,'score':.96}
        self.assertEqual(m.capture_gate({'status':'unresolved'}),'retry_smaller_scroll')
        self.assertEqual(m.capture_gate({'status':'review_overlap','offsetHalfPx':0,'rows':[strong,strong]}),'no_progress')
        self.assertEqual(m.capture_gate({'status':'review_overlap','offsetHalfPx':267,'rows':[strong]}),'review_partial_overlap')
        self.assertEqual(m.capture_gate({'status':'review_overlap','offsetHalfPx':267,'rows':[strong,strong]}),'review_contiguous_overlap')
if __name__=='__main__':unittest.main()
