import importlib.util,unittest
from pathlib import Path
from PIL import Image,ImageDraw
spec=importlib.util.spec_from_file_location('ordinary',Path(__file__).with_name('ordinary-reference.py'))
o=importlib.util.module_from_spec(spec);spec.loader.exec_module(o)
class Tests(unittest.TestCase):
    def test_family_rejects_missing_reference_class(self):
        z=Image.new('RGB',(86,53),'white');ImageDraw.Draw(z).rectangle((25,10,60,42),fill=(122,52,30))
        f=o.features(z)
        self.assertIsNone(o.accessory_hint('forest',f,[{'category':'forest','series':'acorn','species':'rock','feature':f}]))
        self.assertIsNone(o.accessory_hint('unknown',f,[]))
    def test_family_requires_distinct_evidence(self):
        a=Image.new('RGB',(86,53),'white');ImageDraw.Draw(a).rectangle((12,18,72,43),fill=(122,52,30))
        b=Image.new('RGB',(86,53),'white');ImageDraw.Draw(b).rectangle((35,2,51,47),fill=(30,60,185))
        x,y=o.features(a),o.features(b)
        result=o.accessory_hint('convenience',x,[{'category':'convenience','series':'snack','species':'red','feature':x},{'category':'convenience','series':'bottleCap','species':'blue','feature':y}])
        self.assertEqual(result['label'],'snack');self.assertEqual(result['rareStatus'],'unverified')
        self.assertIsNone(o.accessory_hint('convenience',x,[{'category':'convenience','series':'snack','species':'red','feature':x},{'category':'convenience','series':'bottleCap','species':'red','feature':x}]))
    def test_white_eye_requires_gray_body(self):
        im=Image.new('RGB',(640,1386),'white');d=ImageDraw.Draw(im);x=320;y=900
        d.ellipse((x-7,y-99,x-2,y-94),fill=(230,85,86));d.ellipse((x+3,y-99,x+8,y-94),fill=(230,85,86))
        self.assertIsNone(o.white_eye_hint(im,3,1800))
        d.rectangle((x-4,y-89,x+4,y-77),fill=(170,171,174))
        self.assertEqual(o.white_eye_hint(im,3,1800)['label'],'white')
    def test_gray_heart_requires_template(self):
        im=Image.new('RGB',(640,1386),'white')
        self.assertIsNone(o.gray_only_heart(im,3,1800,[]))
if __name__=='__main__':unittest.main()
