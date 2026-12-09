"""Synthetic regression for short-list tail and reciprocal name-strip checks."""
import importlib.util
from pathlib import Path
import unittest
from PIL import Image,ImageDraw

spec=importlib.util.spec_from_file_location('cross',Path(__file__).with_name('reconcile-decor-short-tail.py'))
c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
t=c.t

def rail_frame(start=417,at_bottom=True):
    im=Image.new('RGB',(640,1386),'white');d=ImageDraw.Draw(im)
    d.rectangle((627,176,629,1385),fill=(225,226,247))
    d.rectangle((627,start,629,1385 if at_bottom else 1280),fill=(193,197,239))
    d.rectangle((627,1030,629,1081),fill=(210,210,210))
    return im

def glyph(offset):
    im=Image.new('1',(188,44),0)
    ImageDraw.Draw(im).rectangle((20+offset,8,39+offset,31),fill=255)
    return im

class Tests(unittest.TestCase):
    def test_bottom_rail_with_bounded_overlay(self):
        v=t.rail(rail_frame())
        self.assertEqual(v['firstThumbY'],417)
        self.assertEqual(v['lastThumbY'],1385)
        self.assertEqual(v['unknownPixels'],52)

    def test_top_or_partial_or_unrecognized_rail_rejected(self):
        for im in [rail_frame(176),rail_frame(at_bottom=False),Image.new('RGB',(640,1386),'white')]:
            with self.assertRaises(ValueError):t.rail(im)

    def test_long_rail_obscuration_stops(self):
        im=rail_frame();ImageDraw.Draw(im).rectangle((627,780,629,885),fill='white')
        with self.assertRaises(ValueError):t.rail(im)

    def test_probe_requires_same_rail_position(self):
        a={'dividerY':910,'rail':{'firstThumbY':417},'cards':{}}
        b={'dividerY':910,'rail':{'firstThumbY':424},'cards':{}}
        with self.assertRaises(ValueError):t.compare(a,b)

    def test_swipe_receipt_is_exact(self):
        valid='Request: 123456789abc\nresult request=123456789abc command=swipe ok=true\n'
        self.assertEqual(t.swipe_receipt(valid),'123456789abc')
        for bad in [valid.replace('swipe','tap'),valid.replace('true','false'),valid+valid]:
            with self.assertRaises(ValueError):t.swipe_receipt(bad)

    def test_reciprocal_name_match_and_reordering(self):
        a,b=glyph(0),glyph(90)
        q=c.match_scores([a,b],[[b],[a]])
        self.assertEqual([x['targetIndex'] for x in q],[1,0])
        self.assertTrue(all(x['score']==1 for x in q))

    def test_duplicate_or_uncertain_matches_rejected(self):
        a,b=glyph(0),glyph(90)
        for queries,targets in [([a,b],[[a]]),([a,a],[[a],[a]]),([a,b],[[a],[glyph(40)]])]:
            with self.assertRaises(ValueError):c.match_scores(queries,targets)

if __name__=='__main__':unittest.main()
