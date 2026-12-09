"""Synthetic pixel fixtures: not measurements of Pikmin Bloom recognition accuracy."""
import hashlib
import importlib.util
import json
import math
import tempfile
import unittest
from pathlib import Path
from PIL import Image,ImageDraw

def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
s=module('status','strict-status-evidence.py')
cli=module('runner','review-strict-status-evidence.py')
COLORS={'red':(236,104,104),'gold':(246,197,97),'gray':(221,221,221)}
GOLD=(238,180,85)
def heart(im,x,y,kind):
    z=Image.new('RGB',(22,22),'white');d=ImageDraw.Draw(z)
    color=COLORS.get(kind,COLORS['red'])
    d.ellipse((3,4,12,12),fill=color);d.ellipse((10,4,19,12),fill=color)
    d.polygon([(3,9),(19,9),(11,18)],fill=color)
    if kind in ('partial_red','partial_gold','mixed_gold_red'):
        for yy in range(22):
            for xx in range(22):
                if z.getpixel((xx,yy))!= (255,255,255):
                    if kind=='partial_gold':z.putpixel((xx,yy),COLORS['gold' if xx<11 else 'gray'])
                    elif kind=='partial_red' and xx>=11:z.putpixel((xx,yy),COLORS['gray'])
                    elif kind=='mixed_gold_red' and xx>=11:z.putpixel((xx,yy),COLORS['gold'])
    im.paste(z,(x-11,y-11))
def star(im,x,y,kind):
    d=ImageDraw.Draw(im)
    if kind=='star':
        points=[(round(x+math.cos(-math.pi/2+i*math.pi/5)*(9 if i%2==0 else 4)),
            round(y+math.sin(-math.pi/2+i*math.pi/5)*(9 if i%2==0 else 4))) for i in range(10)]
        d.polygon(points,fill=GOLD)
    elif kind=='circle':d.ellipse((x-7,y-7,x+7,y+7),fill=GOLD)
    elif kind=='square':d.rectangle((x-5,y-5,x+5,y+5),fill=GOLD)
def heart_ref():
    im=Image.new('RGB',(22,22),'white');heart(im,11,11,'red')
    return s.heart_template(im)
def star_ref(kind):
    im=Image.new('RGB',(24,24),'white');star(im,12,12,kind);return s.star_template(im)
def sha(n):return hashlib.sha256(str(n).encode()).hexdigest()
def roster(kinds=('red','gold'),badge='star',col=3,y=900):
    im=Image.new('RGB',(640,1386),'white')
    c=s.r.CENTERS[col-1]
    for j,k in enumerate(kinds):heart(im,round(c+(j-(len(kinds)-1)/2)*21.2),y,k)
    star(im,c+35,y-63,badge)
    return im
PALETTE={'red':(220,45,45),'yellow':(237,205,32),'blue':(45,75,220),'purple':(142,55,183),
    'white':(210,210,210),'winged':(236,105,173),'rock':(65,65,65),'ice':(45,205,225)}
def seed_crop(label,dx=0):
    z=Image.new('RGB',(64,64),'white');d=ImageDraw.Draw(z)
    if label.startswith('normal:'):
        c=PALETTE[label.split(':')[1]]
        d.ellipse((16+dx,26,47+dx,50),fill=(100,100,100) if label=='normal:white' else c)
        if label=='normal:white':d.ellipse((19+dx,29,44+dx,47),fill=c)
        d.rectangle((28+dx,14,35+dx,34),fill=(60,135,40))
    elif label=='gold':
        d.polygon([(32+dx,9),(53+dx,31),(43+dx,53),(21+dx,53),(11+dx,31)],fill=(225,170,35))
    elif label=='large':
        d.rectangle((9+dx,23,54+dx,52),fill=(100,65,37))
        d.ellipse((19+dx,10,44+dx,35),fill=(50,130,50))
    else:d.rectangle((17+dx,11,46+dx,52),fill=(35,35,35))
    return z
def references(stage='stored'):
    return [{'account':'main','stage':stage,'reviewed':True,'label':k,
        'sourceSha256':sha(f'{stage}:{k}:{dx}'),'feature':s.seed_feature(seed_crop(k,dx))}
        for k in s.SEED_CLASSES for dx in (-1,1)]
class HeartTests(unittest.TestCase):
    def result(self,im,visible=True,templates=None):
        return s.hearts(im,3,1800,[heart_ref()] if templates is None else templates,cell_visible=visible)
    def test_visible_slots_and_gray(self):
        for slots in [('gray',),('red','gray'),('gold','red','gray'),('gold','gold','red','red')]:
            r=self.result(roster(slots));self.assertIsNotNone(r['candidate'],r)
            self.assertEqual(r['candidate']['slots'],list(slots))
            self.assertIsNone(r['candidate']['friendshipPoints']);self.assertFalse(r['verified'])
    def test_partial_and_mixed_not_full(self):
        for kind in ('partial_red','partial_gold','mixed_gold_red'):
            r=self.result(roster((kind,)));self.assertIsNotNone(r['candidate'],r)
            self.assertEqual(r['candidate']['slots'],[kind]);self.assertEqual(r['candidate']['partialOrMixed'],1)
            self.assertEqual(r['candidate']['fullRed']+r['candidate']['fullGold'],0)
    def test_shape_and_clipping_and_missing_templates(self):
        im=roster((),badge='none');ImageDraw.Draw(im).rectangle((313,894,327,906),fill=COLORS['red'])
        self.assertIsNone(self.result(im)['candidate'])
        self.assertIsNone(self.result(roster(),visible=False)['candidate'])
        self.assertIsNone(self.result(roster(),templates=[])['candidate'])
    def test_gray_between_filled_slots_and_extra_color_rejected(self):
        self.assertIsNone(self.result(roster(('red','gray','red')))['candidate'])
        im=roster(('red',));heart(im,365,900,'gold')
        self.assertIsNone(self.result(im)['candidate'])
        im=roster(('red',));heart(im,364,900,'gray')
        self.assertIsNone(self.result(im)['candidate'])
    def test_gray_recovery_requires_independent_presence(self):
        im=roster(('gray',),badge='none')
        self.assertIsNone(s.gray_recovery(im,3,1800,[heart_ref()],other_visible_cells=3)['candidate'])
        d=ImageDraw.Draw(im)
        d.rectangle((300,800,340,825),fill=(70,100,130))
        d.rectangle((300,865,340,875),fill=(30,30,30))
        d.rectangle((302,921,338,932),fill=(40,40,40))
        self.assertIsNone(s.gray_recovery(im,3,1800,[heart_ref()],other_visible_cells=2)['candidate'])
        result=s.gray_recovery(im,3,1800,[heart_ref()],other_visible_cells=3)
        self.assertIsNotNone(result['candidate'],result)
        self.assertTrue(result['recoveryOnly']);self.assertFalse(result['verified'])
class FavoriteTests(unittest.TestCase):
    def result(self,badge,visible=True,negative=None):
        return s.favorite(roster(badge=badge),3,1800,[star_ref('star')],
            [star_ref('circle'),star_ref('square')] if negative is None else negative,cell_visible=visible)
    def test_star_positive_only(self):
        r=self.result('star');self.assertIs(r['candidate'],True);self.assertFalse(r['verified'])
    def test_circle_square_and_absence_not_false(self):
        for kind in ('circle','square','none'):
            r=self.result(kind);self.assertIsNone(r['candidate'])
    def test_requires_reference_and_visibility(self):
        self.assertIsNone(self.result('star',negative=[])['candidate'])
        self.assertIsNone(self.result('star',visible=False)['candidate'])
        self.assertIsNone(self.result('star',negative=[star_ref('star')])['candidate'])
class SeedTests(unittest.TestCase):
    def result(self,label,refs=None,stage='stored'):
        return s.seed(seed_crop(label),references(stage) if refs is None else refs,query_sha=sha('query'),stage=stage)
    def test_all_ten_classes_and_stage(self):
        for label in s.SEED_CLASSES[:-1]:
            r=self.result(label)
            self.assertIsNotNone(r['candidate'],(label,r))
            expected={'seedType':label.split(':')[0],'color':label.split(':')[1] if ':' in label else None,'stage':'stored','sourceCategory':None}
            self.assertEqual(r['candidate'],expected);self.assertFalse(r['verified'])
        self.assertEqual(self.result('gold',stage='planted')['candidate']['stage'],'planted')
    def test_requires_competitors_and_rejects_nonseed(self):
        refs=references()
        self.assertIsNone(self.result('gold',refs[:-2])['candidate'])
        self.assertIsNone(self.result('not_seed')['candidate'])
        self.assertIsNone(self.result('normal:red',refs,stage='planted')['candidate'])
    def test_duplicate_ref_and_conflict(self):
        refs=references();refs[1]['feature']=refs[0]['feature']
        self.assertEqual(self.result('normal:red',refs)['reason'],'incomplete_seed_references')
        refs=references();refs[2]['feature']=refs[0]['feature']
        self.assertEqual(self.result('normal:red',refs)['reason'],'conflicting_seed_references')
    def test_clipped_and_unknown_stage(self):
        im=Image.new('RGB',(64,64),'white');ImageDraw.Draw(im).rectangle((0,0,40,48),fill=(90,40,40))
        self.assertIsNone(s.seed(im,references(),query_sha=sha('q'),stage='stored')['candidate'])
        self.assertIsNone(self.result('gold',stage=None)['candidate'])
class IntegrationTests(unittest.TestCase):
    def test_archive_runner_roster_and_seed_queue(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);accounts={a:{'pages':[]} for a in cli.ACCOUNTS}
            plan={'schema':'status-evidence-labels-v1','rosterTraining':[],'rosterBenchmark':[],'seedPages':[]}
            def save(a,folder,n,im):
                d=root/(a+'-'+folder);d.mkdir(exist_ok=True);p=d/f'{n:02}.png';im.save(p)
                return {'page':n,'file':p.name,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
            main=roster(('red',),'star')
            star(main,140,500,'circle')
            p=save('main','decor-roster',1,main)
            accounts['main']['pages'].append({**p,'rows':[{'heartY':1800,'cells':[{'col':3,'clipped':False}]}]})
            for kind,box in [('heart',[309,889,331,911]),('star',[343,825,367,849]),('distractor',[128,488,152,512])]:
                plan['rosterTraining'].append({'account':'main','page':1,'sourceSha256':p['sha256'],'reviewed':True,'kind':kind,'box':box})
            p=save('c1','decor-roster',1,roster(('gold','gray'),'star'))
            accounts['c1']['pages'].append({**p,'rows':[{'heartY':1800,'cells':[{'col':3,'clipped':False},{'col':4,'clipped':True}]}]})
            plan['rosterBenchmark'].append({'account':'c1','page':1,'sourceSha256':p['sha256'],'reviewed':True,
                'heartY':1800,'col':3,'expected':{'hearts':['gold','gray'],'favorite':True}})
            for n,dx in [(1,-1),(2,1)]:
                im=Image.new('RGB',(640,1386),'white');cards=[]
                for i,label in enumerate(s.SEED_CLASSES):
                    x=20+(i%5)*100;y=100+(i//5)*100
                    im.paste(seed_crop(label,dx),(x,y))
                    cards.append({'box':[x,y,x+64,y+64],'role':'training','label':label,'labelReviewed':True,'locationReviewed':True})
                p=save('main','seedlings',n,im)
                plan['seedPages'].append({**p,'account':'main','stage':'stored','stageReviewed':True,'cards':cards})
            im=Image.new('RGB',(640,1386),'white');im.paste(seed_crop('gold'),(20,100));im.paste(seed_crop('large'),(120,100))
            p=save('c2','seedlings',1,im)
            plan['seedPages'].append({**p,'account':'c2','stage':'stored','stageReviewed':True,'cards':[
                {'box':[20,100,84,164],'role':'benchmark','label':'gold','labelReviewed':True,'locationReviewed':True},
                {'box':[120,100,184,164],'role':'review','locationReviewed':True}]})
            prior=root/'prior.json';ann=root/'labels.json'
            prior.write_text(json.dumps({'schema':'roster-feature-review-v1','automaticInventory':False,'accounts':accounts}),encoding='utf-8')
            ann.write_text(json.dumps(plan),encoding='utf-8')
            before=prior.read_bytes()
            report=cli.run(root,prior,ann,root/'out')
            self.assertEqual([report['metrics'][k]['correct'] for k in ('hearts','favorite','seed')],[1,1,1],report['metrics'])
            self.assertEqual(report['seedReviewQueue'][0]['decision']['candidate']['seedType'],'large')
            self.assertEqual(report['counts']['seedReferences'],22)
            self.assertEqual(report['inventoryApplied'],0)
            self.assertFalse(report['seedGridAutomaticallyLocated'])
            self.assertIsNone(report['rosterReviewQueue'][0]['hearts']['candidate'])
            self.assertEqual(prior.read_bytes(),before)
            with self.assertRaises(FileExistsError):cli.run(root,prior,ann,root/'out')
            plan['seedPages'][-1]['cards'][1]['box']=[30,110,94,174]
            ann.write_text(json.dumps(plan),encoding='utf-8')
            with self.assertRaisesRegex(ValueError,'overlapping seed card'):cli.run(root,prior,ann,root/'out2')
if __name__=='__main__':unittest.main()
