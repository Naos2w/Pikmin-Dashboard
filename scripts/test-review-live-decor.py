"""Synthetic regression for the live decor evidence pipeline."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from PIL import Image,ImageDraw
spec=importlib.util.spec_from_file_location('review',Path(__file__).with_name('review-live-decor.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)

def cell(col,candidate,species='blue'):
    return {'locator':(0,col),'speciesFromNativeFilter':species,
            'wornEvidence':{'candidate':candidate}}

class Rules(unittest.TestCase):
    def test_hat_and_bare_and_ambiguous(self):
        im=Image.new('RGB',(640,1386),'white');draw=ImageDraw.Draw(im)
        x,y=r.d.CENTERS[2],1000
        draw.rectangle((x-18,y-120,x+18,y-86),fill=(150,150,150))
        self.assertEqual(r.headwear(im,x,y)['candidate'],'visible_hat_candidate')
        self.assertEqual(r.headwear(im,r.d.CENTERS[0],y)['candidate'],'no_hat_visual_hint')
        draw.rectangle((x-4,y-120,x+4,y-111),fill=(150,150,150))
        # Weak mask by itself must not qualify as a worn positive.
        im2=Image.new('RGB',(640,1386),'white')
        ImageDraw.Draw(im2).rectangle((x-5,y-120,x+5,y-111),fill=(150,150,150))
        self.assertIsNone(r.headwear(im2,x,y)['candidate'])
    def test_loading_missing_scope_and_clipped_are_not_worn(self):
        im=Image.new('RGB',(640,1386),'white')
        for screen,row,c in [
            ({'state':'owned_header_only','category':'restaurant'},{'nameY':1000},{'col':3,'modelVisibility':'color_present'}),
            ({'state':'owned_list_visible','category':'restaurant'},{'nameY':1000},{'col':3,'modelVisibility':'loading_or_unclear'}),
            ({'state':'owned_list_visible','category':'restaurant'},{'nameY':1245},{'col':3,'modelVisibility':'color_present'}),
            ({'state':'owned_list_visible','category':'sweet'},{'nameY':1000},{'col':3,'modelVisibility':'color_present'})]:
            q=r.worn(im,screen,row,c)
            self.assertIsNone(q['candidate']);self.assertFalse(q['wornVerified'])
    def test_same_color_body_similarity_cannot_bypass_worn_gate(self):
        z=Image.new('RGB',(86,53),'white')
        ImageDraw.Draw(z).rectangle((20,4,59,44),fill=(70,120,200))
        f=r.v.feature(z);self.assertIsNotNone(f)
        cells=[cell(1,'no_hat_visual_hint'),cell(2,'visible_hat_candidate'),
               cell(3,'visible_hat_candidate'),cell(4,None)]
        features={c['locator']:f for c in cells}
        pairs=r.pair_candidates(cells,features,'restaurant','blue')
        self.assertEqual([p['locators'] for p in pairs],[[[0,2],[0,3]]])
        self.assertFalse(pairs[0]['exactVariantVerified'])
        self.assertFalse(pairs[0]['distinctIndividualsVerified'])
        self.assertFalse(pairs[0]['releaseEligible'])
        self.assertEqual(r.pair_candidates(cells,features,'restaurant',None),[])
        self.assertEqual(r.pair_candidates(cells,features,'cafe','blue'),[])
        cells[2]['speciesFromNativeFilter']='red'
        self.assertEqual(r.pair_candidates(cells,features,'restaurant','blue'),[])
    def test_cup_broad_body_is_positive_only(self):
        im=Image.new('RGB',(640,1386),'white');x,y=r.d.CENTERS[2],1000
        ImageDraw.Draw(im).rectangle((x-28,y-65,x+28,y-35),fill=(80,80,100))
        self.assertEqual(r.cup_body(im,x,y)['candidate'],'broad_body_candidate')
        self.assertIsNone(r.cup_body(im,r.d.CENTERS[0],y)['candidate'])
        self.assertEqual(r.pair_candidates([cell(1,'broad_body_candidate'),cell(2,'broad_body_candidate')],{},'cafe','blue'),[])

class Evidence(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.job='local-00000000-0000-4000-8000-000000000001'
        self.folder=self.root/self.job;self.folder.mkdir()
        Image.new('RGB',(1280,2772),'white').save(self.folder/'00.png')
        raw=(self.folder/'00.png').read_bytes()
        self.manifest={'schema':'local-viewport-evidence-v1','source':'local_readonly_diagnostic',
            'id':self.job,'account':'main','packageName':r.PACKAGES['main'],'host':'PC1',
            'coordination':'single_host_local_lock','screenType':'unreviewed',
            'centralLeaseVerified':False,'crossHostExclusivityVerified':False,
            'completeInventory':False,'automaticInventory':False,'identityVerified':False,
            'inventoryApplied':0,'deviceInputCommands':0,'releaseEligibleCount':0,
            'evidence':{'file':'00.png','width':1280,'height':2772,'bytes':len(raw),'sha256':r.digest(raw)}}
        self.write()
    def write(self):
        (self.folder/'manifest.json').write_text(json.dumps(self.manifest),encoding='utf8')
    def test_capture_hash_and_authority(self):
        s,im=r.load_capture(self.root,self.job)
        self.assertEqual(im.size,(640,1386));self.assertEqual(s['imageSha256'],self.manifest['evidence']['sha256'])
        self.manifest['completeInventory']=True;self.write()
        with self.assertRaisesRegex(ValueError,'authority'):r.load_capture(self.root,self.job)
        self.manifest['completeInventory']=False;self.write()
        p=self.folder/'00.png';b=p.read_bytes();p.write_bytes(b[:-1]+bytes([b[-1]^1]))
        with self.assertRaisesRegex(ValueError,'changed'):r.load_capture(self.root,self.job)
    def test_changed_anchor_rejected(self):
        x={'jobId':self.job,'sha256':'0'*64,'y':500}
        with self.assertRaisesRegex(ValueError,'Anchor screenshot changed'):
            r.load_anchors(self.root,{'schema':'live-decor-anchor-config-v1','manualVisualReview':True,
                                   'ownedDivider':x,'titles':{'chefHat':x}})

if __name__=='__main__':unittest.main()
