"""Supervised recognition-driven detail inspection, then return to same list.

One card per invocation. No arbitrary taps, account switching, scrolling,
inventory changes, release decisions, or automatic retry. Unknown detail
evidence stops before the return tap. A return is accepted only after the
same category, color, card layout and name-strip masks are recognized.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import time

def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

d=module('detail','live-decor-detail-labels.py')
f=module('filter_step','live-decor-filter-step.py')
r=d.r
ROOT=r.ROOT
PROJECT=Path(__file__).resolve().parent.parent

def require(ok,msg):
    if not ok:raise ValueError(msg)

def list_signature(im,anchors,category,species):
    obs=r.inspect(im,anchors)
    s=obs['screen'];fl=s.get('filter') or {}
    require(s.get('category')==category and s.get('state')=='owned_list_visible'
            and fl.get('state')=='single_visible' and fl.get('selected')==species,
            'Expected single-color owned list not recognized')
    cards={}
    for c in obs['cells']:
        loc=tuple(c['locator']);y=c['nameYHalfPx'];x=r.d.CENTERS[loc[1]-1]
        require(y+13<=1250 and y-180>=145,'Clipped card')
        z=r.d.ink(im,(x-47,y-11,x+47,y+11))
        require(z.histogram()[255]>=85,'Unclear name strip')
        cards[loc]={'name':z,'nameY':y,'cell':c}
    require(cards,'No visible card')
    return cards

def card_point(cards,locator):
    require(locator in cards,'Requested card not visible')
    c=cards[locator];y=c['nameY'];col=locator[1]
    require(c['cell']['modelVisibility']=='color_present','Card model unclear')
    x=r.d.CENTERS[col-1]
    # Central lower model region, not star, hearts or nearby controls.
    require(45<=x<=590 and 230<=y-62<=1210,'Unsafe model point')
    return (2*x,2*(y-62))

def compare_lists(a,b):
    require(set(a)==set(b),'Returned list card layout changed')
    scores={}
    for loc in a:
        require(abs(a[loc]['nameY']-b[loc]['nameY'])<=2,'Returned list row moved')
        score=d.scores(a[loc]['name'],b[loc]['name'])
        require(score>=.80,'Returned list name strip changed')
        scores[str(loc)]=round(score,4)
    return scores

def arrow(im):
    return r.d.ink(im,(45,1278,78,1317))

def verify_detail(im,bank,anchors,category):
    label=d.recognize(im,bank)
    require(label['status']=='assigned_family_candidate' and label['category']==category,
            'Detail label missing or wrong category; stop without further input')
    require(r.d.inspect_screen(im,anchors)['state']=='no_owned_list_anchor',
            'Detail/list evidence conflict')
    return label

def run(args, *, expected_before=None):
    require(args.consent is True and f.endpoint_ok(args.endpoint),'Explicit consent and private endpoint required')
    require(args.adb.is_absolute() and args.adb.name.lower()=='adb.exe' and args.adb.is_file(),'Invalid ADB path')
    require(args.bridge.is_absolute() and args.bridge.name.lower()=='bridge.ps1' and args.bridge.is_file(),'Invalid Bridge path')
    cfgraw=args.anchors.read_bytes();anchors,anchor_sources=r.load_anchors(ROOT,json.loads(cfgraw))
    bankraw=args.bank.read_bytes();bank=d.load_bank(ROOT,json.loads(bankraw))
    # Fixed back control is bound to a reviewed individual-detail reference.
    back_source,back_image=r.load_capture(ROOT,args.back_reference)
    require(back_source['imageSha256']==args.back_sha256,'Back reference changed')
    require(d.recognize(back_image,bank)['status']=='assigned_family_candidate','Back reference is not a known detail screen')
    back_mask=arrow(back_image)
    require(50<=back_mask.histogram()[255]<=250,'Invalid back reference')
    lock=ROOT/'.detail-step.lock'
    fd=os.open(lock,os.O_WRONLY|os.O_CREAT|os.O_EXCL)
    os.close(fd)
    try:
        def cmd(items,timeout=30):
            return subprocess.run([str(v) for v in items],cwd=PROJECT,capture_output=True,
                        text=True,encoding='utf-8',errors='replace',timeout=timeout)
        def capture():
            c=cmd(['node','scripts/capture-local-viewport.mjs','--host',args.host,'--account',args.account,
                   '--endpoint',args.endpoint,'--adb',args.adb,'--consent'])
            require(c.returncode==0,'Capture failed; no further input')
            job=json.loads(c.stdout.strip().splitlines()[-1])['jobId']
            src,im=r.load_capture(ROOT,job)
            require(src['account']==args.account and src['host']==args.host,'Capture scope changed')
            return src,im
        def tap(point):
            focus=cmd([args.adb,'-s',args.endpoint,'shell','dumpsys','window'],12)
            lines=[line for line in focus.stdout.splitlines() if 'mCurrentFocus=' in line]
            require(focus.returncode==0 and len(lines)==1 and ' '+r.PACKAGES[args.account]+'/' in lines[0],
                    'Unexpected foreground; no input')
            res=cmd(['pwsh','-NoProfile','-File',args.bridge,'-Action','tap','-Serial',args.endpoint,
                    '-X',str(point[0]),'-Y',str(point[1])],20)
            require(res.returncode==0,'Bridge failed; no retry')
            return f.receipt(res.stdout)
        before,im=capture()
        cards=list_signature(im,anchors,args.category,args.species)
        if expected_before is not None:
            compare_lists(expected_before,cards)
        loc=(args.row,args.col);point=card_point(cards,loc)
        folder=ROOT/before['jobId']
        pending={'schema':'live-decor-detail-step-v1','status':'pending','before':before,
                'category':args.category,'species':args.species,'locator':list(loc),
                'point':list(point),'anchorConfigSha256':r.digest(cfgraw),'labelBankSha256':r.digest(bankraw),
                'backReference':back_source,
                'listVisualEvidence':cards[loc]['cell'],
                'inventoryApplied':0}
        def save(name,obj):
            with (folder/name).open('x',encoding='utf8') as out:json.dump(obj,out,ensure_ascii=False,indent=2)
        save('detail-step-pending.json',pending)
        open_receipt=tap(point)
        time.sleep(.9)
        detail,im2=capture()
        require(detail['imageSha256']!=before['imageSha256'],'Detail capture unchanged')
        label=verify_detail(im2,bank,anchors,args.category)
        bs=d.scores(arrow(im2),back_mask)
        require(bs>=.85,'Back control not verified; stop')
        evidence={**pending,'status':'detail_observed','detail':detail,'openReceipt':open_receipt,
                  'label':label,'backControlScore':round(bs,4)}
        save('detail-step-observed.json',evidence)
        return_receipt=tap((121,2595))
        time.sleep(.9)
        after,im3=capture()
        returned=list_signature(im3,anchors,args.category,args.species)
        same=compare_lists(cards,returned)
        final={**evidence,'status':'verified_detail_roundtrip','after':after,'returnReceipt':return_receipt,
               'returnedNameStripScores':same,'assignedFamily':label['assignedFamily'],
               'wornVerified':False,'exactVariantVerified':False,'identityVerified':False,
               'inventoryDeduplicated':False,'completeInventory':False,'inventoryApplied':0}
        save('detail-step-result.json',final)
        return {'status':final['status'],'account':args.account,'category':args.category,'species':args.species,
                'locator':list(loc),'assignedFamily':label['assignedFamily'],'possibleCatalogSeries':label['possibleCatalogSeries'],
                'before':before['jobId'],'detail':detail['jobId'],'after':after['jobId'],
                'openReceipt':open_receipt,'returnReceipt':return_receipt,'minReturnScore':min(same.values()),
                'wornVerified':False,'inventoryApplied':0}
    finally:
        lock.unlink()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--host',choices=('PC1','PC2'),required=True)
    p.add_argument('--account',choices=r.PACKAGES,required=True)
    p.add_argument('--endpoint',required=True)
    p.add_argument('--adb',type=Path,required=True)
    p.add_argument('--bridge',type=Path,required=True)
    p.add_argument('--anchors',type=Path,required=True)
    p.add_argument('--bank',type=Path,required=True)
    p.add_argument('--back-reference',required=True)
    p.add_argument('--back-sha256',required=True)
    p.add_argument('--category',choices=d.FAMILIES,required=True)
    p.add_argument('--species',choices=r.d.COLORS,required=True)
    p.add_argument('--row',type=int,required=True)
    p.add_argument('--col',type=int,choices=range(1,6),required=True)
    p.add_argument('--consent',action='store_true')
    try:print(json.dumps(run(p.parse_args()),ensure_ascii=False))
    except (ValueError,KeyError,OSError,subprocess.SubprocessError) as exc:
        p.exit(1,'Detail step stopped: '+str(exc)+'\n')
