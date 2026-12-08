import importlib.util,unittest
from pathlib import Path
from PIL import Image,ImageDraw
spec=importlib.util.spec_from_file_location('dex',Path(__file__).with_name('dex-filter-evidence.py'))
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)

class Tests(unittest.TestCase):
    def test_blank_or_offscreen_chips_never_claim_color(self):
        im=Image.new('RGB',(640,1386),'white')
        self.assertIsNone(d.inspect_filter(im,900)['selected'])
        self.assertEqual(d.inspect_filter(im,1250)['state'],'not_visible')
        draw=ImageDraw.Draw(im)
        for i,rgb in enumerate(d.FADED[:7]):
            x=round(278+53.3*i);draw.ellipse((x-13,986,x+13,1012),fill=rgb)
        self.assertEqual(d.inspect_filter(im,900)['state'],'selected_offscreen_or_unknown')
        self.assertIsNone(d.inspect_filter(im,900)['selected'])
    def test_single_visible_requires_shadow_and_faded_chips(self):
        im=Image.new('RGB',(640,1386),'white');draw=ImageDraw.Draw(im)
        for i,rgb in enumerate(d.FADED[:7]):
            x=round(278+53.3*i);draw.ellipse((x-13,986,x+13,1012),fill=rgb)
        x=round(278+53.3);draw.ellipse((x-13,986,x+13,1012),fill=d.ACTIVE[1])
        self.assertIsNone(d.inspect_filter(im,900)['selected'])
        draw.rectangle((x-5,1017,x+5,1025),fill=(205,205,205))
        self.assertEqual(d.inspect_filter(im,900)['selected'],'yellow')
        draw.ellipse((265,986,291,1012),fill=d.ACTIVE[0])
        self.assertIsNone(d.inspect_filter(im,900)['selected'])
    def test_ownership_and_variant_guard(self):
        s={'state':'owned_list_visible','category':'sweet','filter':{'state':'single_visible'}}
        self.assertEqual(d.evidence_decision(s,'loading_or_unclear'),'listed_model_unverified')
        self.assertEqual(d.evidence_decision(s,'visible_reviewed'),'category_species_review_only')
        s['state']='owned_header_only'
        self.assertEqual(d.evidence_decision(s,'visible_reviewed'),'historical_or_unverified')
        self.assertEqual(d.inspect_list(Image.new('RGB',(640,1386),'white'),1220),[])
    def test_unsupported_layout(self):
        with self.assertRaises(ValueError):d.half(Image.new('RGB',(800,1000),'white'))
if __name__=='__main__':unittest.main()
