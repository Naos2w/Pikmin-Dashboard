"""Synthetic end-to-end and invalid-input tests for the unified review."""
import copy
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageDraw

def load(name,filename):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(filename))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

u=load('unified','integrate-roster-review.py')
v=load('variant_fixtures','test-strict-roster-evidence.py')
s=load('status_fixtures','test-strict-status-evidence.py')

def write(path,obj):
    path.write_text(json.dumps(obj,ensure_ascii=False),encoding='utf-8')
    return path

class IntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory()
        cls.root=Path(cls.tmp.name)
        cls.base={'schema':'roster-feature-review-v1','automaticInventory':False,'accounts':{a:{'pages':[]} for a in u.ACCOUNTS}}
        cls.vplan={'schema':'strict-variant-labels-v1','training':[],'benchmark':[]}
        cls.splan={'schema':'status-evidence-labels-v1','rosterTraining':[],'rosterBenchmark':[],'seedPages':[]}
        def save(a,folder,n,im):
            d=cls.root/(a+'-'+folder);d.mkdir(exist_ok=True);p=d/f'{n:02}.png';im.save(p)
            return {'page':n,'file':p.name,'sha256':u.digest(p.read_bytes())}
        def roster(a,n,ids,delta,gray=False):
            im,rows=v.page(ids)
            for row in rows:
                y=row['heartY']//2
                for cell in row['cells']:
                    col=cell['col'];x=v.CENTERS[col-1]
                    cell.update(categoryHint={'label':'restaurant'},expandedSpeciesHint='red',hearts=['red','red'])
                    kind='rare' if a=='main' and col==2 else 'ordinary'
                    im.paste(v.crop(kind,delta),(x-43,y-111))
                    for dx in (-11,11):s.heart(im,x+dx,y,'red')
                    if col==3:
                        s.star(im,x+35,y-63,'star')
                if gray:
                    x=v.CENTERS[4]
                    ImageDraw.Draw(im).rectangle((x-32,y-12,x+32,y+12),fill='white')
                    s.heart(im,x,y,'gray')
                    row['cells']=row['cells'][:4]
            if a=='main':
                s.heart(im,40,200,'red')
                s.star(im,140,200,'star');s.star(im,240,200,'circle')
            p=save(a,'decor-roster',n,im)
            cls.base['accounts'][a]['pages'].append({**p,'rows':rows})
            return p,rows
        for n,d in [(1,-1),(2,1)]:
            p,rows=roster('main',n,[100+n],d)
            for col,series in [(1,'chefHat'),(2,'chefHatRare')]:
                cls.vplan['training'].append({'account':'main','page':n,'heartY':rows[0]['heartY'],'col':col,
                    'sourceSha256':p['sha256'],'wornVerified':True,'category':'restaurant','species':'red','series':series})
            if n==1:
                for kind,box in [('heart',[29,189,51,211]),('star',[128,188,152,212]),('distractor',[228,188,252,212])]:
                    cls.splan['rosterTraining'].append({'account':'main','page':n,'sourceSha256':p['sha256'],
                        'reviewed':True,'kind':kind,'box':box})
        p,rows=roster('c1',1,[1,2,3],0)
        cls.vplan['benchmark'].append({'account':'c1','page':1,'heartY':rows[0]['heartY'],'col':1,'sourceSha256':p['sha256'],
            'wornVerified':True,'category':'restaurant','species':'red','series':'chefHat'})
        p,rows=roster('c1',2,[2,3,4],0)
        cls.splan['rosterBenchmark'].append({'account':'c1','page':2,'heartY':rows[0]['heartY'],'col':3,'sourceSha256':p['sha256'],
            'reviewed':True,'expected':{'hearts':['red','red'],'favorite':True}})
        roster('c2',1,[50],0,gray=True)
        for n,dx in [(1,-1),(2,1)]:
            im=Image.new('RGB',(640,1386),'white');cards=[]
            for i,k in enumerate(s.s.SEED_CLASSES):
                x=20+(i%5)*100;y=100+(i//5)*100
                im.paste(s.seed_crop(k,dx),(x,y))
                cards.append({'box':[x,y,x+64,y+64],'role':'training','label':k,'labelReviewed':True,'locationReviewed':True})
            cls.splan['seedPages'].append({**save('main','seedlings',n,im),'account':'main','stage':'stored','stageReviewed':True,'cards':cards})
        im=Image.new('RGB',(640,1386),'white')
        im.paste(s.seed_crop('gold'),(20,100));im.paste(s.seed_crop('large'),(120,100))
        cls.splan['seedPages'].append({**save('c2','seedlings',1,im),'account':'c2','stage':'stored','stageReviewed':True,'cards':[
            {'box':[20,100,84,164],'role':'benchmark','label':'gold','labelReviewed':True,'locationReviewed':True},
            {'box':[120,100,184,164],'role':'review','locationReviewed':True}]})
        cls.prior=write(cls.root/'prior.json',cls.base)
        cls.vlabels=write(cls.root/'variant-labels.json',cls.vplan)
        cls.slabels=write(cls.root/'status-labels.json',cls.splan)
        v.cli.run(cls.root,cls.prior,cls.vlabels,cls.root/'variant')
        s.cli.run(cls.root,cls.prior,cls.slabels,cls.root/'status')
        cls.vreport=cls.root/'variant'/'strict-roster-evidence.json'
        cls.sreport=cls.root/'status'/'strict-status-evidence.json'
        cls.inputs=[cls.prior,cls.vlabels,cls.slabels,cls.vreport,cls.sreport]
        cls.values=[u.read(p)[0] for p in cls.inputs]
        cls.hashes=dict(zip(('baseline','variantAnnotations','statusAnnotations','variantReport','statusReport'),[u.read(p)[1] for p in cls.inputs]))
    @classmethod
    def tearDownClass(cls):cls.tmp.cleanup()
    def evaluate(self,fn=None):
        data=copy.deepcopy(self.values);hashes=dict(self.hashes)
        if fn:fn(data,hashes)
        return u.integrate(self.root,*data,hashes)
    def test_real_preceding_reports_join_and_preserve_inputs(self):
        before=[p.read_bytes() for p in self.inputs]
        report=u.run(self.root,*self.inputs,self.root/'joined')
        self.assertEqual(report['counts']['baselineObservations'],44)
        self.assertEqual(report['counts']['excludedCalibrationOrBenchmarkCells'],12)
        self.assertEqual(report['counts']['rosterReviewObservations'],32)
        self.assertEqual(report['counts']['possibleOverlapLinks'],9,report['counts'])
        self.assertEqual(report['counts']['grayRecoveryCandidates'],1,report['counts'])
        self.assertEqual(report['counts']['seedReviewObservations'],1)
        self.assertEqual(report['seedReview'][0]['candidate']['seedType'],'large')
        self.assertIsNone(report['uniqueInventoryCount'])
        self.assertEqual(report['releaseEligibleCount'],0)
        self.assertTrue(all(x['manualReviewRequired'] and not x['releaseEligible'] for x in report['rosterReview']))
        self.assertTrue(all(len(x['locator']['sourceSha256'])==64 for x in report['rosterReview']))
        self.assertTrue(any(x['variantCandidate'] for x in report['rosterReview']))
        self.assertTrue(any(x['heartSlotsCandidate']==['red','red'] for x in report['rosterReview']))
        self.assertTrue(any(x['favoriteCandidate'] is True for x in report['rosterReview']))
        self.assertEqual([p.read_bytes() for p in self.inputs],before)
        with self.assertRaises(FileExistsError):u.run(self.root,*self.inputs,self.root/'joined')
    def test_stale_report_and_annotation_hashes(self):
        for i,key in [(3,'priorSha256'),(4,'annotationSha256'),(4,'archiveSha256'),(3,'catalogSha256')]:
            with self.subTest(i=i,key=key),self.assertRaises(ValueError):
                self.evaluate(lambda d,h:d[i]['evidence'].__setitem__(key,'0'*64))
    def test_missing_or_duplicate_or_foreign_locator(self):
        for operation in ('remove','duplicate','foreign'):
            def change(d,h):
                q=d[3]['reviewQueue']
                if operation=='remove':q.pop()
                elif operation=='duplicate':q.append(copy.deepcopy(q[0]))
                else:q[0]['locator']['account']='c9'
            with self.subTest(operation=operation),self.assertRaises(ValueError):self.evaluate(change)
    def test_training_and_benchmark_cannot_be_added(self):
        def change(d,h):
            entry=d[3]['reviewQueue'][0]
            entry['locator']={'account':'main','page':1,'heartY':1100,'col':1}
        with self.assertRaisesRegex(ValueError,'variant locator'):self.evaluate(change)
    def test_species_conflict_and_status_disagreement_not_promoted(self):
        def change(d,h):
            cell=d[0]['accounts']['c1']['pages'][0]['rows'][1]['cells'][0]
            cell['species']['label']='blue' # expanded hint is red; preserve both
            q=next(x for x in d[4]['rosterReviewQueue'] if u.cell_key(x['locator'])==('c1',1,1634,1))
            c=q['hearts']['candidate']
            c.update(slots=['gold','red'],fullRed=1,fullGold=1)
        result=self.evaluate(change)
        entry=next(x for x in result['rosterReview'] if u.cell_key(x['locator'])==('c1',1,1634,1))
        self.assertIn('species_conflict',entry['issues']);self.assertIn('visible_heart_conflict',entry['issues'])
        self.assertIsNone(entry['variantCandidate']);self.assertIsNone(entry['heartSlotsCandidate'])
        self.assertEqual(entry['species']['alternatives'],['blue','red'])
        self.assertEqual(result['counts']['conflictingOverlapLinks'],1)
        self.assertEqual(result['counts']['rosterReviewObservations'],32)
    def test_favorite_absence_and_hidden_points_rejected(self):
        def change(d,h):d[4]['rosterReviewQueue'][0]['favorite'].update(candidate=False,status='visual_candidate_for_review')
        with self.assertRaisesRegex(ValueError,'nonfavorite'):self.evaluate(change)
        def change_points(d,h):
            q=next(x for x in d[4]['rosterReviewQueue'] if x['hearts']['candidate'] is not None)
            q['hearts']['candidate']['friendshipPoints']=99
        with self.assertRaisesRegex(ValueError,'hidden friendship'):self.evaluate(change_points)
    def test_seed_wrong_stage_and_gold_color_rejected(self):
        for field,value in [('stage','planted'),('color','red'),('sourceCategory','restaurant')]:
            with self.subTest(field=field),self.assertRaises(ValueError):
                self.evaluate(lambda d,h:d[4]['seedReviewQueue'][0]['decision']['candidate'].__setitem__(field,value))
    def test_overlap_sha_and_cell_binding(self):
        def bad_sha(d,h):
            link=next(x for x in d[3]['links'] if x['status']=='review_contiguous_overlap')
            link['currentSha256']='f'*64
        with self.assertRaisesRegex(ValueError,'overlap page binding'):self.evaluate(bad_sha)
        def duplicate(d,h):
            link=next(x for x in d[3]['links'] if x['status']=='review_contiguous_overlap')
            ev=link['rows'][0]['cellEvidence'];ev[1]=copy.deepcopy(ev[0])
        with self.assertRaisesRegex(ValueError,'overlap cell evidence'):self.evaluate(duplicate)
    def test_gray_candidate_cannot_duplicate_existing_cell(self):
        def change(d,h):
            d[4]['grayRecoveryQueue'][0]['locator']['col']=1
        with self.assertRaisesRegex(ValueError,'gray recovery locator'):self.evaluate(change)
    def test_archive_bytes_changed(self):
        path=self.root/'c1-decor-roster'/'01.png';raw=path.read_bytes()
        try:
            path.write_bytes(raw+b'changed')
            with self.assertRaisesRegex(ValueError,'changed or repeated archive'):self.evaluate()
        finally:path.write_bytes(raw)
    def test_unsafe_inventory_claim_rejected(self):
        with self.assertRaisesRegex(ValueError,'unsafe'):
            self.evaluate(lambda d,h:d[3].__setitem__('inventoryDeduplicated',True))

if __name__=='__main__':unittest.main()
