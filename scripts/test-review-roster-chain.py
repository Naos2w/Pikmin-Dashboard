"""Coverage-chain regression. Fake overlap results test state transitions only;
one real pixel-based integration tests the evidence and resume path."""
import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from PIL import Image

def load(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    return mod

m=load('chain','review-roster-chain.py')
fixture=load('fullres_tests','test-fullres-roster-overlap.py')

def rows(ys=(1100,1634,2168),clip=()):
    return [{'heartY':y,'cells':[{'col':c,'clipped':i in clip}
                                for c in range(1,6)]} for i,y in enumerate(ys)]
def fake(index, *, count=30, account='c2', host='PC1', frame_rows=None, image_sha=None):
    job='local-00000000-0000-4000-8000-%012d'%index
    entry={'jobId':job,'manifestSha256':'a'*64,'reviewSha256':'b'*64,
           'imageSha256':image_sha or hashlib.sha256(str(index).encode()).hexdigest(),
           'capturedAt':f'2026-12-09T01:00:{index:02d}Z','host':host,'account':account}
    return {'entry':entry,'rows':rows() if frame_rows is None else frame_rows,'image':None}, {
        **entry,'displayedTotal':count,'gestureRequest':None if index==1 else '%012x'%index}
def good(coords=((1,0),(2,1))):
    return {'status':'review_contiguous_overlap','rows':[
        {'i':i,'j':j,'matchingCells':4} for i,j in coords],
        'inventoryDeduplicated':False,'persistentIdentityVerified':False}

class StateTests(unittest.TestCase):
    def run_chain(self,*pairs,reviewer=lambda *a:good(),top=True):
        pages={p['entry']['jobId']:p for p,e in pairs}
        return m.rebuild(Path('.'),[e for p,e in pairs],top,
                         loader=lambda _,k:pages[k],reviewer=reviewer)
    def test_repeated_rows_do_not_inflate_screen_slot_coverage(self):
        r=self.run_chain(fake(1),fake(2),fake(3))
        self.assertEqual((r['acceptedViewports'],r['observedFullRows'],
                         r['candidateRowPositions'],r['repeatedRowObservations'],
                         r['candidateScreenSlots']),(3,9,5,4,25))
        self.assertEqual([x['rowOrdinal'] for x in r['frames'][-1]['fullRows']],[2,3,4])
        self.assertFalse(r['completeInventory']);self.assertIsNone(r['uniqueInventoryCount'])
        self.assertFalse(r['inventoryDeduplicated'])
    def test_all_rows_repeat_without_new_row(self):
        r=self.run_chain(fake(1),fake(2),reviewer=lambda *a:good(((0,0),(1,1),(2,2))))
        self.assertEqual((r['candidateScreenSlots'],r['repeatedRowObservations']),(15,3))
    def test_unresolved_pair_stops_without_accepting_page(self):
        r=self.run_chain(fake(1),fake(2),reviewer=lambda *a:{'status':'unresolved','rows':[]})
        self.assertEqual(r['status'],'blocked')
        self.assertEqual(r['acceptedViewports'],1)
        self.assertEqual(r['candidateScreenSlots'],15)
        self.assertEqual(r['lastAcceptedJobId'],r['entries'][0]['jobId'])
    def test_duplicate_frame_and_changed_header_are_rejected(self):
        a=fake(1)
        for b,reason in [(fake(2,image_sha=a[1]['imageSha256']),'duplicate_evidence'),
                         (fake(2,count=31),'displayed_total_changed')]:
            r=self.run_chain(a,b)
            self.assertEqual(r['decisions'][-1]['status'],reason)
            self.assertEqual(r['acceptedViewports'],1)
    def test_clipped_edges_and_interior_missing_row(self):
        b=fake(2,frame_rows=rows((760,1294,1828,2362),clip=(0,)))
        r=self.run_chain(fake(1),b,reviewer=lambda *a:good(((0,1),(1,2),(2,3))))
        self.assertEqual(r['acceptedViewports'],2);self.assertEqual(r['candidateScreenSlots'],15)
        bad=rows((760,1294,1828,2362),clip=(1,))
        r=self.run_chain(fake(1),fake(2,frame_rows=bad))
        self.assertEqual(r['decisions'][-1]['status'],'incomplete_visible_row_block')
    def test_invalid_mapping_and_count_overflow(self):
        r=self.run_chain(fake(1),fake(2),reviewer=lambda *a:good(((0,0),(2,1))))
        self.assertEqual(r['decisions'][-1]['status'],'invalid_overlap_mapping')
        r=self.run_chain(fake(1,count=16),fake(2,count=16))
        self.assertEqual(r['decisions'][-1]['status'],'candidate_slots_exceed_displayed_total')
    def test_cross_account_host_and_reused_receipt(self):
        for b in [fake(2,account='main'),fake(2,host='PC2')]:
            with self.assertRaisesRegex(ValueError,'Cross-account'):
                self.run_chain(fake(1),b)
        a,b,c=fake(1),fake(2),fake(3)
        c[1]['gestureRequest']=b[1]['gestureRequest']
        with self.assertRaisesRegex(ValueError,'reused'):
            self.run_chain(a,b,c)
    def test_no_progress_does_not_prove_bottom(self):
        r=self.run_chain(fake(1),fake(2),reviewer=lambda *a:{'status':'no_progress'})
        self.assertFalse(r['endOfListVerified']);self.assertFalse(r['completeInventory'])
        self.assertEqual(r['status'],'blocked')

class FileTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
    def make(self,index,identities,account='c2'):
        im,rs=fixture.page(identities)
        job=fake(index)[1]['jobId'];folder=self.root/job;folder.mkdir()
        im.save(folder/'00.png');raw=(folder/'00.png').read_bytes();sha=m.digest(raw)
        flags={'centralLeaseVerified':False,'crossHostExclusivityVerified':False,
               'completeInventory':False,'automaticInventory':False,'identityVerified':False,
               'inventoryApplied':0,'deviceInputCommands':0,'releaseEligibleCount':0}
        manifest={'schema':'local-viewport-evidence-v1','source':'local_readonly_diagnostic',
                  'id':job,'host':'PC1','account':account,'packageName':m.PACKAGES[account],
                  'coordination':'single_host_local_lock','screenType':'unreviewed',
                  'capturedAt':f'2026-12-09T01:00:{index:02d}Z',
                  'evidence':{'file':'00.png','width':1280,'height':2772,
                              'bytes':len(raw),'sha256':sha},**flags}
        review={'schema':'local-viewport-review-v1','source':'local_readonly_diagnostic',
                'sourceJobId':job,'host':'PC1','account':account,'sourceSha256':sha,
                'screenType':'roster','screenTypeSource':'manual_visual_review',
                'recognitionAttempted':True,'manualReviewRequired':True,
                'rawCandidateRows':len(rs),'rawCandidateCells':sum(len(r['cells']) for r in rs),
                'rows':rs,**flags}
        for name,obj in [('manifest.json',manifest),('review.json',review)]:
            (folder/name).write_text(json.dumps(obj),encoding='utf8')
        return job
    def test_real_pixels_resume_immutable_checkpoint_and_tampering(self):
        a=self.make(1,[1,2,3]);b=self.make(2,[2,3,4]);c=self.make(3,[3,4,5])
        first=m.execute(self.root,'checkpoint-01',start=a,total=30,top_reviewed=True)
        path=self.root/'chain-checkpoints'/'checkpoint-01.json'
        raw=path.read_bytes()
        second=m.execute(self.root,'checkpoint-02',resume='checkpoint-01',
                         next_job=b,total=30,gesture='0123456789ab')
        self.assertEqual(second['candidateScreenSlots'],20)
        self.assertEqual(second['acceptedViewports'],2)
        self.assertEqual(raw,path.read_bytes())
        with self.assertRaisesRegex(ValueError,'exists'):
            m.execute(self.root,'checkpoint-02',start=a,total=30)
        (self.root/a/'review.json').write_bytes((self.root/a/'review.json').read_bytes()+b' ')
        with self.assertRaisesRegex(ValueError,'evidence changed'):
            m.execute(self.root,'checkpoint-03',resume='checkpoint-02',
                      next_job=c,total=30,gesture='0123456789ac')
    def test_blocked_checkpoint_is_terminal_and_accepted_prefix_remains_usable(self):
        a=self.make(1,[1,2,3]);b=self.make(2,[7,8,9]);c=self.make(3,[2,3,4])
        first=m.execute(self.root,'checkpoint-01',start=a,total=30)
        blocked=m.execute(self.root,'checkpoint-02-blocked',resume='checkpoint-01',
                          next_job=b,total=30,gesture='0123456789ab')
        self.assertEqual(blocked['status'],'blocked')
        self.assertEqual(blocked['lastAcceptedJobId'],a)
        self.assertEqual(blocked['candidateScreenSlots'],first['candidateScreenSlots'])
        path=self.root/'chain-checkpoints'/'checkpoint-02-blocked.json'
        raw=path.read_bytes()
        with self.assertRaisesRegex(ValueError,'Checkpoint blocked'):
            m.execute(self.root,'checkpoint-03',resume='checkpoint-02-blocked',
                      next_job=c,total=30,gesture='0123456789ac')
        resumed=m.execute(self.root,'checkpoint-03',resume='checkpoint-01',
                          next_job=c,total=30,gesture='0123456789ac')
        self.assertEqual(resumed['candidateScreenSlots'],20)
        self.assertEqual(resumed['acceptedViewports'],2)
        self.assertEqual(path.read_bytes(),raw)

    def test_image_tamper_rejected(self):
        a=self.make(1,[1,2,3]);p=self.root/a/'00.png';raw=p.read_bytes()
        p.write_bytes(raw[:-1]+bytes([raw[-1]^1]))
        with self.assertRaisesRegex(ValueError,'hash changed'):
            m.execute(self.root,'checkpoint-01',start=a,total=30)

if __name__=='__main__':unittest.main()
