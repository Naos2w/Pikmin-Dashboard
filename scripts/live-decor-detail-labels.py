"""Read native detail labels with hash-bound reviewed visual templates.

The green label denotes the assigned decor family even on a bare Pikmin.
This is NOT evidence that it wears the decor, nor a rare/ordinary identity.
No OCR, phone input, inventory promotion or private names in output.
"""
import argparse
import importlib.util
import json
from pathlib import Path
from PIL import Image, ImageChops

spec=importlib.util.spec_from_file_location('review',Path(__file__).with_name('review-live-decor.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
ROOT=r.ROOT
POLICY='native-detail-label-evidence-v2'
FAMILIES={'sweet':{'macaron':('macaron',),'donut':('donut',)},
          'restaurant':{'chefHat':('chefHat','chefHatRare')},
          'cafe':{'cup':('cup','cupRare')},
          # Do not infer sticker color or ordinary/rare coin from a shared label.
          # Roadside anchors must be collected and visually reviewed in-game.
          'roadside':{'sticker':('greenSticker','blueSticker','yellowSticker'),
                      'coin':('coin','coinRare')}}
def require(ok,msg):
    if not ok:raise ValueError(msg)

def red(rgb):
    a,b,c=rgb
    return a>=155 and 45<=b<=195 and 45<=c<=195 and a-b>=45 and a-c>=40 and abs(b-c)<=38
def olive(rgb):
    a,b,c=rgb
    return 70<=a<=205 and 85<=b<=220 and b-c>=35 and a-c>=28 and abs(a-b)<=45
def mask(im,box,predicate):
    z=im.crop(box);out=Image.new('1',z.size)
    out.putdata([255 if predicate(p) else 0 for p in z.getdata()])
    return out
def scores(a,b):
    union=ImageChops.logical_or(a,b).histogram()[255]
    return ImageChops.logical_and(a,b).histogram()[255]/union if union else 0.0
def pin_mask(im,y):
    # A wrapped detail field can move the pin relative to the text baseline.
    # Preserve horizontal position and shape; normalize only vertical placement
    # within a bounded region and reject clipped or implausibly sized masks.
    pin=mask(im,(88,y-35,143,y+88),red)
    b=pin.getbbox()
    out=Image.new('1',(55,80))
    if b is None or b[1]==0 or b[3]==pin.height or not 56<=b[3]-b[1]<=78 or not 43<=b[2]-b[0]<=55:
        return out
    out.paste(pin.crop((0,b[1],55,b[3])),(0,0))
    return out

def extract(im,y):
    return (mask(im,(163,y-16,245,y+16),red),
            mask(im,(218,y-16,430,y+16),olive),
            pin_mask(im,y))
def has_evidence(parts):
    return all(z.histogram()[255]>=limit for z,limit in zip(parts,(180,180,1200)))
def unknown(reason):
    return {'policy':POLICY,'status':'needs_review','reason':reason,
            'category':None,'assignedFamily':None,'possibleCatalogSeries':[],
            'wearState':None,'wornVerified':False,'exactVariant':None,
            'exactVariantVerified':False,'inventoryApplied':0,'releaseEligible':False}

def load_bank(root,config):
    require(config.get('schema')=='native-detail-label-bank-v1' and config.get('manualVisualReview') is True,
            'Reviewed label bank required')
    entries=config.get('references')
    require(isinstance(entries,list) and 1<=len(entries)<=50,'Invalid reference count')
    bank=[];seen=set()
    for e in entries:
        category=e.get('category');family=e.get('family');y=e.get('y')
        require(category in FAMILIES and family in FAMILIES[category],'Unsupported label family')
        require(type(y) is int and 900<=y<=1250,'Unsafe label location')
        source,im=r.load_capture(root,e.get('jobId'))
        require(source['imageSha256']==e.get('sha256'),'Reference evidence changed')
        require(source['imageSha256'] not in seen,'Duplicate reference frame')
        seen.add(source['imageSha256'])
        parts=extract(im,y);require(has_evidence(parts),'Reference label or pin is not visible')
        bank.append({'category':category,'family':family,'source':source,'parts':parts})
    return bank

def scan_centers(im):
    # Only scan the fixed detail-information label band, not model sprites,
    # personal names, list cards, or green collection headings.
    px=im.load();runs=[]
    for y in range(900,1251):
        n=sum(red(px[x,y]) for x in range(164,245))
        if n<6:continue
        if runs and y<=runs[-1][-1]+2:runs[-1].append(y)
        else:runs.append([y])
    return sorted({(run[0]+run[-1])//2+d for run in runs
                   if 8<=len(run)<=32 for d in range(-2,3)
                   if 900<=(run[0]+run[-1])//2+d<=1250})

def recognize(im,bank):
    if im.size!=(640,1386) or im.mode!='RGB':
        return unknown('unsupported_layout')
    matches=[]
    for y in scan_centers(im):
        q=extract(im,y)
        if not has_evidence(q):continue
        for ref in bank:
            values=tuple(scores(a,b) for a,b in zip(q,ref['parts']))
            if values[0]>=.78 and values[1]>=.78 and values[2]>=.72:
                matches.append((sum(values)/3,min(values),y,ref,values))
    if not matches:return unknown('native_label_not_verified')
    matches.sort(key=lambda x:(x[0],x[1]),reverse=True)
    best=matches[0];_,_,y,ref,values=best
    family=(ref['category'],ref['family'])
    # Do not select one of multiple plausible labels or separated card bands.
    if any((q[3]['category'],q[3]['family'])!=family or abs(q[2]-y)>10 for q in matches[1:]):
        return unknown('ambiguous_native_label')
    return {**unknown(None),'status':'assigned_family_candidate','category':family[0],
            'assignedFamily':family[1],'possibleCatalogSeries':list(FAMILIES[family[0]][family[1]]),
            'labelCenterYHalfPx':y,'scores':dict(zip(('category','family','pin'),[round(x,4) for x in values])),
            'referenceSha256':ref['source']['imageSha256']}

def review(root,job,bank_path):
    raw=Path(bank_path).read_bytes()
    bank=load_bank(root,json.loads(raw))
    source,im=r.load_capture(root,job)
    result=recognize(im,bank)
    report={'schema':POLICY,'capture':source,'bankSha256':r.digest(raw),
            'referenceSources':[x['source'] for x in bank],
            'sameFrameReference':any(x['source']['imageSha256']==source['imageSha256'] for x in bank),
            'recognition':result,'automaticInventory':False,'fullCategoryCensusComplete':False,'inventoryApplied':0}
    target=Path(root)/job/'native-detail-label-review-v2.json'
    with target.open('x',encoding='utf8') as f:json.dump(report,f,ensure_ascii=False,indent=2)
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('job');p.add_argument('--bank',type=Path,required=True)
    a=p.parse_args();q=review(ROOT,a.job,a.bank)
    print(json.dumps({'job':a.job,'account':q['capture']['account'],'sameFrameReference':q['sameFrameReference'],**q['recognition']}))
