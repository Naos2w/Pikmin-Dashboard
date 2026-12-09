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
    def test_clipped_ice_requires_evidence_and_all_preceding_chips(self):
        q=screen();q['filter']['selected']='rock'
        q['filter']['visible']=[{'species':sp,'mode':'active' if sp=='rock' else 'faded','x':round(255+53.3*i)} for i,sp in enumerate(s.r.d.COLORS[:7])]
        item={'species':'ice','mode':'faded','x':621,'centerX':628,'edgeEvidence':'decor_sort_visible_left_interior'}
        q['filter']['visible'].append(item)
        self.assertEqual(s.locate(q,'sweet','ice'),(1242,2018))
        for change in ('no_edge','missing_chip','wrong_point'):
            bad=copy.deepcopy(q)
            if change=='no_edge':bad['filter']['visible'][-1].pop('edgeEvidence')
            if change=='missing_chip':bad['filter']['visible'].pop(1)
            if change=='wrong_point':bad['filter']['visible'][-1]['x']=628
            with self.assertRaises(ValueError):s.locate(bad,'sweet','ice')

    def test_clear_requires_all_eight_and_selected_chip(self):
        q=screen();q['category']='roadside';q['filter']['selected']='ice'
        items=[{'species':sp,'mode':'faded','shadow':255,'x':round(255+53.3*i)} for i,sp in enumerate(s.r.d.COLORS[:7])]
        items.append({'species':'ice','mode':'active','shadow':232,'x':621,
                      'centerX':628,'edgeEvidence':'decor_sort_visible_left_interior'})
        q['filter']['visible']=items
        self.assertEqual(s.locate(q,'roadside','all'),(1242,2018))
        missing=copy.deepcopy(q);missing['filter']['visible'].pop()
        with self.assertRaises(ValueError):s.locate(missing,'roadside','all')
        q['filter'].update(state='not_single_verified',selected=None)
        for item in items:item.update(mode='active',shadow=255)
        self.assertTrue(s.all_visible(q))
        self.assertIsNone(s.locate(q,'roadside','all'))
        self.assertTrue(s.verify_after(q,'roadside','all'))
        items[-1]['shadow']=232
        with self.assertRaises(ValueError):s.verify_after(q,'roadside','all')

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
