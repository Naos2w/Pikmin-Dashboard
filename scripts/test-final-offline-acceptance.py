"""Phase 04.12 cross-language acceptance. All data and PNGs are synthetic.

The earlier guarded dex replay is separately covered by its own archive suite.
Here the Phase 04.7/04.8 PNG classifiers produce real Phase 04.9 output; the
actual Node CLI consumes it only as context alongside independent count inputs.
No phone, DB, HTTP, cloud publishing or production data is involved.
"""
import copy
import importlib.util
import json
import subprocess
import unittest
from pathlib import Path
from PIL import Image,ImageDraw

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
spec=importlib.util.spec_from_file_location('fixture',HERE/'test-integrate-roster-review.py')
f=importlib.util.module_from_spec(spec);spec.loader.exec_module(f)

def write(path,value):
    path.write_text(json.dumps(value,ensure_ascii=False),encoding='utf-8')
    return path

def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def sha(path):
    return f.u.digest(path.read_bytes())

def node(script,*args,ok=True):
    result=subprocess.run(['node',str(HERE/script),*map(str,args)],cwd=ROOT,
        capture_output=True,encoding='utf-8',timeout=20)
    if ok and result.returncode:
        raise AssertionError(result.stderr)
    if not ok:
        if not result.returncode:raise AssertionError('Invalid input unexpectedly accepted')
        return result.stderr
    return json.loads(result.stdout)

class FinalOfflineAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture=f.IntegrationTests
        cls.fixture.setUpClass()
        cls.addClassCleanup(cls.fixture.tearDownClass)
        cls.root=cls.fixture.root
        cls.join=cls.root/'final-joined'
        cls.unified=f.u.run(cls.root,*cls.fixture.inputs,cls.join)
        cls.context=cls.join/'unified-review.json'
        # Independent synthetic count fixtures, not counts of recognition rows.
        # Main: two disjoint 5-cell pages. C1: four unique 5-cell rows.
        # C2: five cells (one gray-only omitted by first-pass detection).
        cls.observed={'main':10,'c1':20,'c2':5}
        cls.seed_counts={'main':0,'c1':0,'c2':2}
        # C1 begins one red lower. A recorded gold-seed hatch reconciles the gap.
        accounts={}
        for a,n in cls.observed.items():
            count=n-int(a=='c1')
            accounts[a]={'total':count,'counts':[count]+[0]*7,
                'currentEventMinimum':[0]*8,
                'seedling':{'stored':[0]*8,'planted':[0]*8,
                    'gold':int(a=='c1')+int(a=='c2'),'large':int(a=='c2'),
                    'plantedGold':0,'plantedLarge':0},'releaseCandidates':[]}
        d={'schemaVersion':1,'capacity':300,'seedCapacity':30,'targets':[40,40,40,20,40,15,40,15],
            'eventTarget':40,'reserve':10,
            'snapshots':[{'date':'2025-01-01','at':'2025-01-01T10:00:00+08:00',
                'level':'inventory','note':'Synthetic acceptance only','accounts':accounts}]}
        cls.state=write(cls.root/'synthetic-state.json',{'data':d,'events':[]})
        binding=node('reconcile-inventory.mjs','baseline',cls.state)
        # A synthetic recorded event uses the existing ledger format. It is
        # replayed by project(), not applied to the user's state or device.
        event={'id':'synthetic-acceptance-hatch','baseKey':binding['baseKey'],
            'at':'2025-01-01T12:00:00+08:00','account':'c1','kind':'hatch',
            'seedType':'gold','color':0,'source':'stored','currentEvent':False,
            'decorResult':{'status':'unadorned'},'summary':'Synthetic hatch'}
        write(cls.state,{'data':d,'events':[event]})
        b=node('reconcile-inventory.mjs','baseline',cls.state)
        cls.evidence=cls.root/'independent-count-evidence'
        counts={}
        for a,n in cls.observed.items():
            folder=cls.evidence/a;folder.mkdir(parents=True)
            def field(name,value):
                # These are clearly synthetic independent count cards, not
                # fabricated game screenshots or computer-read count claims.
                path=folder/(name+'.png')
                im=Image.new('RGB',(320,160),'white')
                ImageDraw.Draw(im).text((10,10),f'SYNTHETIC {a} {name}\n{json.dumps(value)}',fill='black')
                im.save(path)
                return {'reviewed':True,'coverage':'complete',
                    'evidence':[{'file':path.name,'sha256':sha(path)}],**value}
            counts[a]={'roster':field('roster',{'total':n,'counts':[n]+[0]*7}),
                'storedSeeds':field('stored',{'normal':[0]*8,'gold':int(a=='c2'),'large':int(a=='c2')}),
                'plantedSeeds':field('planted',{'normal':[0]*8,'gold':0,'large':0})}
        cls.manual=write(cls.root/'manual-counts.json',{
            'schema':'reviewed-inventory-counts-v1','source':'manual_archive_count',
            'baseKey':b['baseKey'],'revision':b['revision'],'baselineSha256':b['baselineSha256'],
            'observedAt':'2025-01-02T10:00:00+08:00',
            'reviewContextSha256':sha(cls.context),'accounts':counts})
        cls.input_paths=[*cls.fixture.inputs,cls.context,cls.state,cls.manual]

    def compare(self,name,manual=None,context=None,state=None,ok=True):
        out=self.root/(name+'.json')
        result=node('reconcile-inventory.mjs','compare',state or self.state,manual or self.manual,
            self.evidence,out,context or self.context,ok=ok)
        return read(out) if ok else (result,out)

    def advice(self,name,phase='transition',manual=None,context=None,state=None,ok=True):
        out=self.root/(name+'.json')
        result=node('plan-allocation.mjs',state or self.state,phase,out,manual or self.manual,
            self.evidence,context or self.context,ok=ok)
        return read(out) if ok else (result,out)

    def test_real_python_outputs_flow_into_node_clis_without_count_promotion(self):
        before={p:sha(p) for p in self.input_paths}
        self.assertEqual(self.unified['counts']['rosterReviewObservations'],32)
        self.assertEqual(self.unified['counts']['grayRecoveryCandidates'],1)
        self.assertEqual(self.unified['counts']['possibleOverlapLinks'],9)
        self.assertIsNone(self.unified['uniqueInventoryCount'])
        r=self.compare('final-compare')
        self.assertEqual(r['comparisonStatus'],'incomplete_review')
        self.assertEqual(r['coverage']['reviewedFields'],9)
        self.assertFalse(r['hasDifferences'])
        self.assertEqual(r['reviewContext']['sha256'],sha(self.context))
        for a,n in self.observed.items():
            q=r['accounts'][a]
            self.assertEqual(q['roster']['total']['observed'],n)
            self.assertEqual(q['roster']['total']['ledger'],n)
            self.assertEqual(q['roster']['total']['unexplainedDelta'],0)
            self.assertEqual(q['variants']['ordinaryDecorated']['observed'],None)
        self.assertEqual(r['accounts']['c1']['roster']['total']['recordedDelta'],1)
        self.assertEqual(r['accounts']['c1']['seeds']['stored']['gold']['recordedDelta'],-1)
        for phase in ('transition','longTerm'):
            advice=self.advice('final-advice-'+phase,phase=phase)
            self.assertEqual(advice['policy']['permanent'],250)
            self.assertEqual(advice['policy']['current'],40)
            self.assertEqual(advice['policy']['reserve'],10)
            self.assertEqual(advice['inventoryApplied'],0)
            self.assertFalse(advice['automaticActions'])
            self.assertFalse(advice['releaseAuthorized'])
            review_count=0
            for a,n in self.observed.items():
                q=advice['accounts'][a]
                self.assertEqual(q['inventory']['total'],n)
                self.assertEqual(q['inventory']['plannedReleases'],0)
                self.assertEqual(q['duplicateReview']['plannedReviewSlots'],0)
                self.assertEqual(q['seedPriorities']['suggestedHatchReviewCount'],0)
                self.assertFalse(q['quantityReview']['fullMatch'])
                rows=q['trainingReview']['observations'];review_count+=len(rows)
                self.assertTrue(all(x['locator']['account']==a and not x['identityVerified']
                    and x['manualReviewRequired'] for x in rows))
            self.assertGreater(review_count,0)
            self.assertLess(review_count,self.unified['counts']['rosterReviewObservations'])
        self.assertEqual({p:sha(p) for p in self.input_paths},before)

    def test_stale_ledger_and_tampered_context_stop_both_clis(self):
        state=read(self.state)
        state['events'][0]['summary']='Changed same-revision ledger'
        stale=write(self.root/'stale-state.json',state)
        ctx=self.root/'tampered-context.json';ctx.write_bytes(self.context.read_bytes()+b' ')
        for cli in (self.compare,self.advice):
            for name,kwargs,reason in [('stale',{'state':stale},'baseline'),
                    ('context',{'context':ctx},'hash mismatch')]:
                with self.subTest(cli=cli.__name__,reason=reason):
                    err,out=cli(cli.__name__+'-'+name,ok=False,**kwargs)
                    self.assertIn(reason,err)
                    self.assertFalse(out.exists())

    def test_changed_count_screenshot_blocks_and_no_existing_report_overwrite(self):
        path=self.evidence/'c1'/'roster.png';original=path.read_bytes()
        try:
            path.write_bytes(original+b'changed')
            for cli in (self.compare,self.advice):
                err,out=cli(cli.__name__+'-changed-image',ok=False)
                self.assertIn('changed or invalid',err);self.assertFalse(out.exists())
        finally:path.write_bytes(original)
        self.compare('acceptance-immutable')
        out=self.root/'acceptance-immutable.json';before=out.read_bytes()
        err,_=self.compare('acceptance-immutable',ok=False)
        self.assertIn('EEXIST',err);self.assertEqual(out.read_bytes(),before)

    def test_independent_discrepancy_remains_visible_and_does_not_change_advice_ledger(self):
        m=copy.deepcopy(read(self.manual))
        r=m['accounts']['c1']['roster'];r['total']=21;r['counts'][0]=21
        # Independent synthetic count changed, with a separate evidence card.
        path=self.evidence/'c1'/'roster-discrepancy.png'
        im=Image.new('RGB',(320,160),'white')
        ImageDraw.Draw(im).text((10,10),'SYNTHETIC discrepancy: 21 red',fill='black');im.save(path)
        r['evidence']=[{'file':path.name,'sha256':sha(path)}]
        manual=write(self.root/'discrepancy-manual.json',m)
        result=self.compare('acceptance-discrepancy',manual=manual)
        self.assertEqual(result['comparisonStatus'],'differences_detected')
        self.assertEqual(result['accounts']['c1']['roster']['total']['unexplainedDelta'],1)
        advice=self.advice('acceptance-discrepancy-advice',manual=manual)
        c1=advice['accounts']['c1']
        self.assertEqual(c1['quantityReview']['state'],'review_discrepancy')
        self.assertEqual(c1['inventory']['total'],20)
        self.assertEqual(c1['duplicateReview']['plannedReviewSlots'],0)
        self.assertEqual(c1['seedPriorities']['suggestedHatchReviewCount'],0)

if __name__=='__main__':unittest.main()
