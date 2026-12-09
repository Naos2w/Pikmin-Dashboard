"""Experimental local sticker color evidence from a reviewed detail viewport.

A native roadside/sticker label is necessary but not sufficient: a bare
Pikmin can still have it. Locate a bounded, coherent colored patch containing
dark lettering; no inference from body color or name. Palette fitted to
three main-account detail samples, not an independent accuracy benchmark.
Results remain review candidates, never verified inventory or rare status.
"""
import argparse
from collections import deque
import importlib.util
import json
from pathlib import Path

spec=importlib.util.spec_from_file_location('detail',Path(__file__).with_name('live-decor-detail-labels.py'))
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
ROOT=d.ROOT
POLICY='roadside-sticker-detail-v1-experimental'
# Half-resolution central model only. Exclude leaf, category badge, labels,
# favorite/star, buttons, and other UI controls. Unsupported poses abstain.
BOX=(230,330,376,530)
PALETTES={'greenSticker':(223,250,202),'blueSticker':(154,215,232),
          'yellowSticker':(214,176,114)}

def components(points):
    remaining=set(points)
    while remaining:
        start=remaining.pop();q=deque([start]);out=[start]
        while q:
            x,y=q.popleft()
            for v in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                if v in remaining:
                    remaining.remove(v);out.append(v);q.append(v)
        yield out

def bbox(points):
    xs,ys=zip(*points)
    return min(xs),min(ys),max(xs)+1,max(ys)+1

def candidate_patches(im):
    px=im.load();x0,y0,x1,y1=BOX
    matches=[]
    for series,rgb in PALETTES.items():
        coords=[(x,y) for y in range(y0,y1) for x in range(x0,x1)
                if sum((a-b)**2 for a,b in zip(px[x,y],rgb))<=24**2]
        for points in components(coords):
            n=len(points)
            if not 90<=n<=1600:continue
            l,t,r,b=bbox(points);w,h=r-l,b-t
            if not (12<=w<=48 and 12<=h<=48 and .45<=w/h<=2.2
                    and n/(w*h)>=.42 and l>x0 and t>y0 and r<x1 and b<y1):
                continue
            # A central dark glyph must be bounded by the colored patch.
            ink=[(x,y) for y in range(t+2,b-2) for x in range(l+2,r-2)
                 if max(px[x,y])<=68]
            for glyph in components(ink):
                if not 9<=len(glyph)<=220:continue
                gl,gt,gr,gb=bbox(glyph)
                if not (3<=gr-gl<=21 and 3<=gb-gt<=22
                        and gl-l>=3 and r-gr>=3 and gt-t>=3 and b-gb>=3):
                    continue
                # Color must surround the glyph in all four directions.
                color=set(points);gx=(gl+gr)//2;gy=(gt+gb)//2
                sides=[sum((x,y) in color for x in range(l,gl) for y in range(gt,gb)),
                       sum((x,y) in color for x in range(gr,r) for y in range(gt,gb)),
                       sum((x,y) in color for x in range(gl,gr) for y in range(t,gt)),
                       sum((x,y) in color for x in range(gl,gr) for y in range(gb,b))]
                if min(sides)<7:continue
                matches.append({'series':series,'patchBox':[l,t,r,b],
                                'colorPixels':n,'darkGlyphPixels':len(glyph),
                                'surroundPixels':sides})
                break
    return matches

def recognize(im,label):
    result={'policy':POLICY,'candidate':None,'wornVerified':False,'exactVariantVerified':False,
            'rareStatus':'unverified','releaseEligible':False,'inventoryApplied':0}
    if im.size!=(640,1386) or im.mode!='RGB':
        return {**result,'reason':'unsupported_layout'}
    if (label.get('status')!='assigned_family_candidate' or label.get('category')!='roadside'
            or label.get('assignedFamily')!='sticker'):
        return {**result,'reason':'native_sticker_family_required'}
    patches=candidate_patches(im)
    if len(patches)!=1:
        return {**result,'reason':'ambiguous_or_missing_lettered_patch','patches':patches}
    q=patches[0]
    if q['series'] not in label.get('possibleCatalogSeries',[]):
        return {**result,'reason':'candidate_conflicts_with_native_family'}
    return {**result,'candidate':q['series'],'reason':None,'patch':q,
            'status':'visual_sticker_color_candidate_for_review'}

def review(root,job,bank_path):
    raw=Path(bank_path).read_bytes();bank=d.load_bank(root,json.loads(raw))
    source,im=d.r.load_capture(root,job);label=d.recognize(im,bank)
    return {'capture':source,'labelBankSha256':d.r.digest(raw),'nativeLabel':label,
            'stickerColorEvidence':recognize(im,label),'automaticInventory':False,
            'inventoryApplied':0}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('job');p.add_argument('--bank',type=Path,required=True)
    a=p.parse_args();print(json.dumps(review(ROOT,a.job,a.bank),ensure_ascii=False))
