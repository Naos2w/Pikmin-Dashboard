import hashlib
import importlib.util
import json
import random
import tempfile
import unittest
from pathlib import Path
from PIL import Image,ImageDraw

def module(name,file):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m

o=module('overlap','strict-roster-overlap.py')
v=module('variant','strict-variant-reference.py')
cli=module('review','review-strict-roster-evidence.py')
CENTERS=(89,204,320,436,551)
YS=(550,817,1084)

def page(ids, *, same_text=False):
    im=Image.new('RGB',(640,1386),'white');d=ImageDraw.Draw(im)
    rows=[]
    for n,identity in enumerate(ids):
        y=YS[n];cells=[]
        for col,x in enumerate(CENTERS,1):
            for band,dy in enumerate((-38,18)):
                rng=random.Random((0 if same_text else identity)*10000+col*17+band)
                for k in rng.sample(range(36),14):
                    xx=x-43+(k%12)*7;yy=y+dy+(k//12)*6
                    d.rectangle((xx,yy,xx+3,yy+4),fill=(40,40,40))
            cells.append({'col':col,'clipped':False,'hearts':['red','red'],
                'species':{'label':'red','share':.95}})
        rows.append({'heartY':y*2,'cells':cells})
    return im,rows

def proposal(rows=((1,0),(2,1)),offset=267):
    return {'status':'review_overlap','offsetHalfPx':offset,
        'rows':[{'i':i,'j':j,'matchingCells':5,'score':1.0} for i,j in rows]}

def crop(kind,delta=0):
    z=Image.new('RGB',(86,53),'white');d=ImageDraw.Draw(z)
    if kind=='ordinary':
        d.rectangle((8+delta,24,74+delta,43),fill=(120,46,26))
        d.rectangle((23+delta,17,60+delta,27),fill=(145,65,34))
    else:
        d.rectangle((33+delta,5,51+delta,46),fill=(26,55,190))
        d.rectangle((23+delta,9,61+delta,18),fill=(52,81,195))
    return z

def sha(n):return hashlib.sha256(str(n).encode()).hexdigest()
def reference(series,kind,delta,n):
    return {'category':'restaurant','species':'red','series':series,'account':'main',
        'wornVerified':True,'sourceSha256':sha(n),'feature':v.feature(crop(kind,delta))}
def references():
    return [reference('chefHat','ordinary',-1,1),reference('chefHat','ordinary',1,2),
        reference('chefHatRare','rare',-1,3),reference('chefHatRare','rare',1,4)]

class OverlapTests(unittest.TestCase):
    def setUp(self):
        self.a,self.ra=page([1,2,3]);self.b,self.rb=page([2,3,4])
    def test_real_pixels_and_proposal_generation(self):
        result=o.review(self.a,self.b,self.ra,self.rb)
        self.assertEqual(result['status'],'review_contiguous_overlap',result)
        self.assertEqual([(r['i'],r['j']) for r in result['rows']],[(1,0),(2,1)])
        self.assertEqual(sum(r['matchingCells'] for r in result['rows']),10)
        self.assertFalse(result['inventoryDeduplicated'])
        self.assertFalse(result['persistentIdentityVerified'])
    def test_repeated_text_not_unique_even_with_strong_proposal(self):
        a,ra=page([1,2,3],same_text=True);b,rb=page([2,3,4],same_text=True)
        self.assertEqual(o.review(a,b,ra,rb,proposal())['status'],'insufficient_unique_cells')
    def test_missing_rows_and_missed_rival_cell(self):
        self.assertEqual(o.review(self.a,self.b,[],self.rb)['status'],'missing_row_evidence')
        a,ra=page([1,2,3],same_text=True);b,rb=page([2,3,4],same_text=True)
        rb[2]['cells']=[]  # text remains even if heart detection missed the row's cells
        self.assertEqual(o.review(a,b,ra,rb,proposal())['status'],'insufficient_unique_cells')
    def test_visible_heart_or_species_conflicts(self):
        self.rb[0]['cells'][0]['hearts']=['gold','gold']
        self.assertEqual(o.review(self.a,self.b,self.ra,self.rb,proposal())['status'],'visible_attribute_conflict')
        self.rb[0]['cells'][0]['hearts']=['red','red']
        self.rb[0]['cells'][0]['species']['label']='blue'
        self.assertEqual(o.review(self.a,self.b,self.ra,self.rb,proposal())['status'],'visible_attribute_conflict')
    def test_bad_geometry_and_clipped_cells(self):
        self.assertEqual(o.review(self.a,self.b,self.ra,self.rb,proposal(offset=0))['status'],'no_progress')
        self.assertEqual(o.review(self.a,self.b,self.ra,self.rb,proposal(offset=500))['status'],'invalid_geometry')
        self.assertEqual(o.review(self.a,self.b,self.ra,self.rb,proposal(((1,0),(1,0),(2,1))))['status'],'nonconsecutive_rows')
        self.rb[0]['cells'][0]['clipped']=True;self.rb[0]['cells'][1]['clipped']=True
        self.assertEqual(o.review(self.a,self.b,self.ra,self.rb,proposal())['status'],'insufficient_unique_cells')
    def test_unrelated_pixels_cannot_use_high_proposal_score(self):
        b,rb=page([9,10,11])
        self.assertEqual(o.review(self.a,b,self.ra,rb,proposal())['status'],'insufficient_unique_cells')

class VariantTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):cls.catalog=v.catalog()
    def decide(self,kind,refs=None,query_sha=None):
        return v.decide('restaurant','red',crop(kind),references() if refs is None else refs,
            self.catalog,query_sha=query_sha or sha(9))
    def test_actual_catalog_includes_rare_rival(self):
        r=self.decide('ordinary',references()[:2])
        self.assertEqual(r['reason'],'incomplete_competing_references')
        self.assertEqual(r['missingSeries'],['chefHatRare'])
        self.assertIsNone(r['candidate'])
    def test_both_channels_match_ordinary_and_rare(self):
        for kind,label,status in [('ordinary','chefHat','nonrare_candidate'),('rare','chefHatRare','rare_candidate')]:
            r=self.decide(kind)
            self.assertEqual((r['candidate'] or {}).get('series'),label,r)
            self.assertEqual(r['rareStatus'],status)
            self.assertFalse(r['exactVariantVerified'])
    def test_unreviewed_reference_and_same_source_do_not_count(self):
        refs=references();refs[1]['wornVerified']=False
        self.assertEqual(self.decide('ordinary',refs)['reason'],'incomplete_competing_references')
        refs=references();refs[1]['sourceSha256']=refs[0]['sourceSha256']
        self.assertEqual(self.decide('ordinary',refs)['reason'],'incomplete_competing_references')
        self.assertEqual(self.decide('ordinary',query_sha=sha(1))['reason'],'incomplete_competing_references')
    def test_identical_crop_on_distinct_pages_does_not_inflate_support(self):
        refs=references();refs[1]['feature']=refs[0]['feature']
        self.assertEqual(self.decide('ordinary',refs)['reason'],'incomplete_competing_references')
    def test_contradictory_reference_labels_and_unknown_body(self):
        refs=references();refs[2]['feature']=refs[0]['feature']
        self.assertEqual(self.decide('ordinary',refs)['reason'],'conflicting_reference_labels')
        self.assertEqual(v.decide('restaurant','red',Image.new('RGB',(86,53),'white'),references(),
            self.catalog,query_sha=sha(9))['reason'],'clipped_or_unclear_body')
    def test_no_variant_from_category_only(self):
        r=v.decide('cinema','red',crop('ordinary'),references(),self.catalog,query_sha=sha(9))
        self.assertEqual(r['reason'],'no_competing_variant_reference')
        self.assertFalse(r['exactVariantVerified'])

class IntegrationTests(unittest.TestCase):
    def test_archive_cli_pipeline_and_evidence_binding(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);accounts={a:{'pages':[]} for a in cli.ACCOUNTS}
            labels={'schema':'strict-variant-labels-v1','training':[],'benchmark':[]}
            for account,number,delta,group in [('main',1,-1,'training'),('main',2,1,'training'),('c1',1,0,'benchmark')]:
                folder=root/(account+'-decor-roster');folder.mkdir(exist_ok=True)
                im,rows=page([100+number])
                for col,kind,series in [(1,'ordinary','chefHat'),(2,'rare','chefHatRare')]:
                    x=CENTERS[col-1];y=YS[0]
                    im.paste(crop(kind,delta),(x-43,y-111))
                path=folder/f'{number:02}.png';im.save(path)
                digest=hashlib.sha256(path.read_bytes()).hexdigest()
                accounts[account]['pages'].append({'page':number,'file':path.name,'sha256':digest,'rows':rows})
                for col,series in [(1,'chefHat'),(2,'chefHatRare')]:
                    labels[group].append({'account':account,'page':number,'heartY':YS[0]*2,'col':col,
                        'sourceSha256':digest,'wornVerified':True,'category':'restaurant','species':'red','series':series})
            prior=root/'prior.json';ann=root/'annotations.json'
            prior.write_text(json.dumps({'schema':'roster-feature-review-v1','automaticInventory':False,'accounts':accounts}),encoding='utf-8')
            ann.write_text(json.dumps(labels),encoding='utf-8')
            report=cli.run(root,prior,ann,root/'out')
            self.assertEqual(report['counts']['variantCandidates'],2,report)
            self.assertEqual(report['counts']['correctCandidates'],2)
            self.assertEqual(report['exactVariantsConfirmed'],0)
            self.assertEqual(report['benchmarkScope'],'conditional_on_manually_labeled_category_and_species')
            self.assertEqual(report['counts']['unlabeledReviewCells'],3)
            self.assertEqual(report['counts']['unlabeledVariantCandidates'],0)
            self.assertTrue(all(not x['scopeVerified'] for x in report['reviewQueue']))
            self.assertEqual(report['evidence']['priorSha256'],hashlib.sha256(prior.read_bytes()).hexdigest())
            self.assertFalse(report['inventoryDeduplicated'])
            self.assertTrue((root/'out'/'strict-roster-evidence.json').is_file())
            with self.assertRaises(FileExistsError):cli.run(root,prior,ann,root/'out')
            labels['benchmark'][0]['sourceSha256']=sha(10)
            ann.write_text(json.dumps(labels),encoding='utf-8')
            with self.assertRaisesRegex(ValueError,'annotation evidence changed'):
                cli.run(root,prior,ann,root/'out2')

if __name__=='__main__':unittest.main()
