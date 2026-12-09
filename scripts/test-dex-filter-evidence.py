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
    def edge_frame(self,mode='faded',origin=255):
        im=Image.new('RGB',(640,1386),'white');draw=ImageDraw.Draw(im);y=1009
        for i,rgb in enumerate(d.FADED[:7]):
            x=round(origin+53.3*i);draw.ellipse((x-13,y-13,x+13,y+13),fill=rgb)
        if mode=='faded':
            x=round(origin+53.3*6);draw.ellipse((x-13,y-13,x+13,y+13),fill=d.ACTIVE[6])
            draw.rectangle((x-5,y+18,x+5,y+26),fill=(221,221,221))
        else:
            draw.rectangle((618,y+20,624,y+25),fill=(232,232,232))
        draw.ellipse((614,y-14,642,y+14),fill=(135,221,229) if mode=='active' else (188,234,238))
        draw.rectangle((627,175,629,1385),fill=(193,197,239))
        return im

    def test_eighth_chip_requires_visible_decor_sort_interior(self):
        for mode,target in [('faded','rock'),('active','ice')]:
            q=d.inspect_filter(self.edge_frame(mode),910)
            self.assertEqual(q['selected'],target,q)
            self.assertEqual(q['visible'][-1]['x'],621)
            self.assertEqual(q['visible'][-1]['edgeEvidence'],'decor_sort_visible_left_interior')
        for change in ('wrong_origin','obscured','no_rail','rectangle','missing_separator','missing_chip','no_shadow'):
            im=self.edge_frame('active',278 if change=='wrong_origin' else 255);draw=ImageDraw.Draw(im)
            if change=='obscured':draw.rectangle((619,1005,623,1013),fill=(160,160,160))
            if change=='no_rail':draw.rectangle((627,990,629,1035),fill=(255,255,255))
            if change=='rectangle':draw.rectangle((614,996,625,1022),fill=(135,221,229))
            if change=='missing_separator':draw.rectangle((610,1005,612,1013),fill=(135,221,229))
            if change=='missing_chip':draw.rectangle((614,990,626,1035),fill='white')
            if change=='no_shadow':draw.rectangle((618,1029,624,1034),fill='white')
            q=d.inspect_filter(im,910)
            self.assertNotIn('ice',[v['species'] for v in q['visible']],change)
            self.assertIsNone(q['selected'],change)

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
