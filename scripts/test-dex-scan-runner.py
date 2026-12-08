import importlib.util,unittest,tempfile,json
from pathlib import Path
from PIL import Image
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('runner',Path(__file__).with_name('dex-scan-runner.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
def screen(**changes):
    return {'category':'restaurant','state':'owned_list_visible','filter':{'state':'single_visible','selected':'red'},'listedVisible':1,'rows':[{'visibleCards':[{'modelVisibility':'color_present'}]}],**changes}
class Tests(unittest.TestCase):
    def test_plan(self):
        tasks=r.create_tasks()
        self.assertEqual(len(tasks),96);self.assertEqual(len({t['id'] for t in tasks}),96)
        self.assertEqual(sum(t['account']=='c2' for t in tasks),32)
    def test_fail_closed(self):
        t=r.create_tasks()[0]
        for s,reason in [(screen(category='cafe'),'wrong_category'),(screen(state='owned_header_only'),'list_not_visible'),(screen(filter={'state':'single_visible','selected':'blue'}),'wrong_color'),(screen(filter={'state':'unknown'}),'color_not_verified'),(screen(listedVisible=0),'empty_unverified'),(screen(rows=[{'visibleCards':[{'modelVisibility':'loading_or_unclear'}]}]),'model_unclear')]:
            self.assertEqual(r.classify(t,s,False)[0],reason)
        self.assertEqual(r.classify(t,screen(),True)[0],'duplicate_frame')
    def test_retry_bound_and_no_false_completion(self):
        t=r.create_tasks()[0]
        for i in range(3):r.step(t,screen(category='cafe'),str(i),'a'*64,False)
        self.assertEqual(t['status'],'needs_review')
        with self.assertRaises(ValueError):r.step(t,screen(),'x','a'*64,False)
        p=r.create_tasks()[1];r.finish_unavailable(p);self.assertEqual(p['status'],'not_captured')
    def test_resume_hash_and_idempotency(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);job=root/'job';f=root/'a.png';Image.new('RGB',(640,1386),'white').save(f)
            frames={'main:restaurant:red':[{'account':'main','file':'a.png'}]}
            hashes={'a.png':r.digest(f.read_bytes())}
            with patch.object(r,'read_config',return_value=(frames,{},hashes,'binding')),patch.object(r.dex,'inspect_screen',return_value=screen()):
                a=r.run(root,root/'plan',root/'anchors',job,1)
                self.assertEqual(a['counts']['pending'],95)
                b=r.run(root,root/'plan',root/'anchors',job);c=r.run(root,root/'plan',root/'anchors',job)
                self.assertEqual(b,c);self.assertEqual(b['counts']['review_ready'],1)
                self.assertEqual(b['counts']['not_captured'],95);self.assertEqual(b['counts']['frameAttempts'],1)
                self.assertEqual(b['counts']['inventoryApplied'],0)
            with patch.object(r,'read_config',return_value=(frames,{},hashes,'changed')):
                with self.assertRaises(ValueError):r.run(root,root/'plan',root/'anchors',job)
if __name__=='__main__':unittest.main()
