import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('navigation',Path(__file__).with_name('dex-navigation.py'))
n=importlib.util.module_from_spec(spec);spec.loader.exec_module(n)
def state():return n.init('main:restaurant:red','main','restaurant','red')
def screen(**kw):
    return {'category':'restaurant','state':'owned_list_visible','filter':{'state':'single_visible','selected':'red'},'listedVisible':1,'rows':[{'visibleCards':[{'modelVisibility':'color_present'}]}],**kw}
def reply(s,frame,sc=None,**kw):
    return {'intentId':n.intent(s)['id'],'account':'main','sha256':frame*64,'screen':sc or screen(),**kw}
def pair(s,frame,rows=None,offset=267):
    return {'task':s['task'],'previousSha256':s['pages'][-1],'currentSha256':frame*64,
            'link':{'status':'review_overlap','offsetHalfPx':offset,'rows':rows if rows is not None else [{'i':1,'j':0,'offset':offset,'matchingCells':5,'score':.94},{'i':2,'j':1,'offset':offset,'matchingCells':4,'score':.91}]}}
class Tests(unittest.TestCase):
    def test_navigation_recovery(self):
        s=state();s=n.consume(s,reply(s,'a',screen(category='cafe')));self.assertEqual(n.intent(s)['kind'],'open_category')
        s=n.consume(s,reply(s,'b',screen(state='owned_header_only')));self.assertEqual(n.intent(s)['kind'],'show_owned_list')
        s=n.consume(s,reply(s,'c'));self.assertEqual(s['pages'],['c'*64]);self.assertEqual(s['failures'],0);self.assertEqual(n.intent(s)['kind'],'scroll_one_row')
    def test_foreign_stale_response(self):
        s=state();bad=reply(s,'a');bad['account']='c1'
        with self.assertRaises(ValueError):n.consume(s,bad)
        bad['account']='main';bad['intentId']='wrong'
        with self.assertRaises(ValueError):n.consume(s,bad)
        self.assertEqual(s['seq'],0)
    def test_contiguous_pages_require_bound_pairs(self):
        s=state();s=n.consume(s,reply(s,'a'));s=n.consume(s,reply(s,'b'))
        self.assertEqual(s['log'][-1]['result'],'overlap_not_bound');self.assertEqual(len(s['pages']),1)
        s=n.consume(s,reply(s,'c',pair=pair(s,'c')));self.assertEqual(len(s['pages']),2);self.assertEqual(s['failures'],0)
        self.assertEqual(n.finish_archive(s)['coverage'],'unverified')
    def test_duplicate_and_no_progress(self):
        s=state();s=n.consume(s,reply(s,'a'));s=n.consume(s,reply(s,'a'))
        self.assertEqual(s['log'][-1]['result'],'duplicate_frame')
        s=n.consume(s,reply(s,'b',pair=pair(s,'b',offset=0)));self.assertEqual(s['log'][-1]['result'],'no_progress')
        s=n.consume(s,reply(s,'c',pair=pair(s,'c',offset=500)));self.assertEqual(s['status'],'manual_review');self.assertEqual(len(s['pages']),1)
    def test_overlap_order_and_partial(self):
        s=state();s=n.consume(s,reply(s,'a'))
        row={'i':1,'j':0,'offset':267,'matchingCells':5,'score':.99}
        self.assertEqual(n.overlap_gate(pair(s,'b',[row])['link']),'review_partial_overlap')
        self.assertEqual(n.overlap_gate(pair(s,'b',[row,row])['link']),'retry_smaller_scroll')
        self.assertEqual(n.overlap_gate(pair(s,'b',[row,{**row,'i':2,'j':1,'offset':100}])['link']),'retry_smaller_scroll')
    def test_checkpoint_serialization(self):
        import json
        s=state();s=n.consume(s,reply(s,'a'));restored=json.loads(json.dumps(s))
        self.assertEqual(n.intent(s),n.intent(restored));self.assertEqual(n.consume(s,reply(s,'b',pair=pair(s,'b'))),n.consume(restored,reply(restored,'b',pair=pair(restored,'b'))))
if __name__=='__main__':unittest.main()
