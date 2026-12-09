import copy
import importlib.util
import unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('step',Path(__file__).with_name('live-decor-filter-step.py'))
s=importlib.util.module_from_spec(spec);spec.loader.exec_module(s)

def screen():
    return {'category':'sweet','state':'owned_list_visible','divider':{'y':910},
            'filter':{'state':'single_visible','selected':'winged','visible':[
                {'species':'yellow','mode':'faded','x':278},
                {'species':'purple','mode':'faded','x':331},
                {'species':'winged','mode':'active','x':385},
                {'species':'rock','mode':'faded','x':438}]}}

class Tests(unittest.TestCase):
    def test_detected_geometry_and_already_selected(self):
        self.assertEqual(s.locate(screen(),'sweet','yellow'),(556,2018))
        self.assertIsNone(s.locate(screen(),'sweet','winged'))
    def test_invalid_scope_visibility_and_unsafe_geometry(self):
        with self.assertRaises(ValueError):s.locate(screen(),'restaurant','yellow')
        with self.assertRaises(ValueError):s.locate(screen(),'sweet','ice')
        for patch in ({'state':'owned_header_only'},{'divider':{'y':1222}},
                      {'filter':{'state':'selected_offscreen_or_unknown','visible':[]}}):
            q=screen();q.update(patch)
            with self.assertRaises(ValueError):s.locate(q,'sweet','yellow')
    def test_unverified_mixed_state_stops(self):
        q=screen();q['filter']['state']='not_single_verified'
        with self.assertRaises(ValueError):s.locate(q,'sweet','yellow')
    def test_receipt_must_match_this_request(self):
        good='Request: 123456789abc\nresult request=123456789abc command=tap ok=true\n'
        self.assertEqual(s.receipt(good),'123456789abc')
        for bad in (good.replace('ok=true','ok=false'),good.replace('command=tap','command=swipe'),
                    good.replace('result request=123456789abc','result request=000000000000'),good+good):
            with self.assertRaises(ValueError):s.receipt(bad)
    def test_postcondition_and_endpoint(self):
        self.assertTrue(s.verify_after(screen(),'sweet','winged'))
        with self.assertRaises(ValueError):s.verify_after(screen(),'sweet','yellow')
        for value in ('10.20.30.156:36313','192.168.1.1:5555','100.64.2.3:5000'):
            self.assertTrue(s.endpoint_ok(value))
        for value in ('8.8.8.8:5555','10.0.0.1:0','10.0.0.1:65536','localhost:5555','10.0.0.1:05'):
            self.assertFalse(s.endpoint_ok(value))
if __name__=='__main__':unittest.main()
