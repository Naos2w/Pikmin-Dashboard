"""Bounded bottom probe for short, anchored decor lists.

A visible divider plus contiguous visible name rows and a calibrated bottom
rail are necessary but not sufficient. A supervised upward swipe must leave
the same list and rail unchanged. No claim about persistent identity, exact
variant, other pages, or complete account inventory.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import time
from collections import Counter
from statistics import median

spec=importlib.util.spec_from_file_location('step',Path(__file__).with_name('live-decor-detail-step.py'))
s=importlib.util.module_from_spec(spec);spec.loader.exec_module(s)
r=s.r
ROOT=s.ROOT
POLICY='live-decor-short-tail-v1'

def require(ok,msg):
    if not ok:raise ValueError(msg)

def rail(im):
    require(im.size==(640,1386),'Unsupported rail geometry')
    values=[]
    px=im.load()
    for y in range(176,1386):
        rgb=tuple(median(px[x,y][k] for x in (627,628,629)) for k in range(3))
        distance,kind=min((r.d.rgb_distance(rgb,v),k) for k,v in [('track',(225,226,247)),('thumb',(193,197,239))])
        values.append(kind if distance<=9 else 'unknown')
    counts=Counter(values)
    known=[(y,k) for y,k in enumerate(values,176) if k!='unknown']
    unknown_runs=[len(v) for v in ''.join('1' if k=='unknown' else '0' for k in values).split('0')]
    require(counts['unknown']<=65 and max(unknown_runs)<=60
            and values[0]=='track' and counts['track']>=30
            and counts['thumb']>=80,'Unrecognized or non-bottom rail')
    first=next(y for y,k in known if k=='thumb')
    require(all(k=='thumb' for y,k in known if y>=first)
            and all(k=='thumb' for k in values[-24:]),'Rail thumb does not reach bottom')
    return {'firstThumbY':first,'lastThumbY':1385,'trackPixels':counts['track'],
            'thumbPixels':counts['thumb'],'unknownPixels':counts['unknown'],
            'calibratedBottomCandidate':True}

def signature(im,anchors,category,scope):
    obs=r.inspect(im,anchors);screen=obs['screen']
    s.f.verify_after(screen,category,scope)
    divider=screen['divider']['y']
    cards={}
    rows=screen['rows']
    require(bool(rows),'Owned list has no visible rows')
    require(1232<=rows[-1]['nameY']<=1239,'Tail row not aligned to calibrated viewport bottom')
    for i,row in enumerate(rows):
        require(row['row']==i,'Noncontiguous row geometry')
        visible={c['col']:c for c in row['visibleCards']}
        require(bool(visible) and sorted(visible)==list(range(1,len(visible)+1)),'Unclear or noncontiguous tail row')
        if i!=len(rows)-1:require(len(visible)==5,'Short interior row')
        y=row['nameY']
        for col,x in enumerate(r.d.CENTERS,1):
            z=r.d.ink(im,(x-47,y-11,x+47,y+11))
            n=z.histogram()[255]
            if col in visible:
                require(n>=85 and visible[col]['modelVisibility']=='color_present','Unclear card')
                cards[(i,col)]={'name':z,'nameY':y,'cell':visible[col]}
            else:
                require(n<15,'Possible unrecognized name strip')
                body=im.crop((x-30,y-145,x+30,y-35))
                colored=sum(max(v)-min(v)>=30 and min(v)<220 and max(v)>=90 for v in body.getdata())
                require(colored<40,'Possible unrecognized model in empty slot')
    return {'dividerY':divider,'rail':rail(im),'cards':cards,'screen':screen}

def compare(a,b):
    require(abs(a['dividerY']-b['dividerY'])<=2
            and abs(a['rail']['firstThumbY']-b['rail']['firstThumbY'])<=2,
            'Scroll or layout changed during bottom probe')
    return s.compare_lists(a['cards'],b['cards'])

def swipe_receipt(output):
    reqs=re.findall(r'^Request: ([a-f0-9]{12})\s*$',output,re.M)
    require(len(reqs)==1,'Missing or ambiguous swipe receipt')
    req=reqs[0]
    require(re.findall(r'result request='+req+r' command=swipe ok=(true|false)\b',output)==['true'],
            'Swipe not verified; do not repeat')
    return req

def run(args):
    require(args.consent is True and s.f.endpoint_ok(args.endpoint),'Explicit consent and private endpoint required')
    require(args.adb.is_absolute() and args.adb.name.lower()=='adb.exe' and args.adb.is_file(),'Invalid ADB path')
    require(args.bridge.is_absolute() and args.bridge.name.lower()=='bridge.ps1' and args.bridge.is_file(),'Invalid Bridge path')
    raw=args.anchors.read_bytes();anchors,_=r.load_anchors(ROOT,json.loads(raw))
    lock=ROOT/'.decor-tail.lock';fd=os.open(lock,os.O_WRONLY|os.O_CREAT|os.O_EXCL);os.close(fd)
    try:
        def cmd(items,timeout=30):
            return subprocess.run([str(v) for v in items],cwd=s.PROJECT,capture_output=True,
                                  text=True,encoding='utf8',errors='replace',timeout=timeout)
        def capture():
            c=cmd(['node','scripts/capture-local-viewport.mjs','--host',args.host,'--account',args.account,
                   '--endpoint',args.endpoint,'--adb',args.adb,'--consent'])
            require(c.returncode==0,'Capture failed; no further input')
            job=json.loads(c.stdout.strip().splitlines()[-1])['jobId']
            source,im=r.load_capture(ROOT,job)
            require(source['account']==args.account and source['host']==args.host,'Capture scope changed')
            return source,im
        before,im=capture()
        v=signature(im,anchors,args.category,args.scope)
        # Only within the recognized owned list, away from filter and controls.
        y0=1180;y1=max(v['dividerY']+145,1010)
        require(150<=2*(y0-y1)<=420,'Unsafe list swipe bounds')
        point={'x':640,'fromY':2*y0,'toY':2*y1,'duration':1400}
        folder=ROOT/before['jobId']
        base={'schema':POLICY,'account':args.account,'category':args.category,
              'scope':args.scope,'before':before,'beforeRail':v['rail'],
              'anchorConfigSha256':r.digest(raw),'visibleCards':len(v['cards']),
              'gesture':point,'completeInventory':False,'inventoryApplied':0}
        def save(name,obj):
            with (folder/name).open('x',encoding='utf8') as f:json.dump(obj,f,ensure_ascii=False,indent=2)
        save('tail-probe-pending.json',{**base,'status':'pending'})
        focus=cmd([args.adb,'-s',args.endpoint,'shell','dumpsys','window'],12)
        lines=[l for l in focus.stdout.splitlines() if 'mCurrentFocus=' in l]
        require(focus.returncode==0 and len(lines)==1 and ' '+r.PACKAGES[args.account]+'/' in lines[0],'Wrong foreground; no swipe')
        bridge=cmd(['pwsh','-NoProfile','-File',args.bridge,'-Action','swipe','-Serial',args.endpoint,
                    '-X',point['x'],'-FromY',point['fromY'],'-ToY',point['toY'],'-Duration',point['duration']],20)
        require(bridge.returncode==0,'Bridge failed; no retry')
        receipt=swipe_receipt(bridge.stdout)
        time.sleep(1.1)
        after,im2=capture()
        observed={**base,'status':'gesture_observed','after':after,'gestureReceipt':receipt}
        save('tail-probe-observed.json',observed)
        w=signature(im2,anchors,args.category,args.scope)
        scores=compare(v,w)
        out={**observed,'status':'verified_short_tail_candidate','afterRail':w['rail'],
             'returnedNameStripScores':scores,'noProgressAfterSwipe':True,
             'anchoredVisibleCoverageCandidate':True,'exactVariantVerified':False,
             'persistentIdentityVerified':False,'fullCategoryCensusComplete':False}
        save('tail-probe-result.json',out)
        return {'status':out['status'],'before':before['jobId'],'after':after['jobId'],
                'scope':args.scope,'visibleCards':out['visibleCards'],'gestureReceipt':receipt,
                'minReturnScore':min(scores.values()),'inventoryApplied':0}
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
    p.add_argument('--category',choices=s.f.CATEGORIES,required=True)
    p.add_argument('--scope',choices=(*r.d.COLORS,'all'),required=True)
    p.add_argument('--consent',action='store_true')
    try:print(json.dumps(run(p.parse_args()),ensure_ascii=False))
    except (ValueError,KeyError,OSError,subprocess.SubprocessError) as exc:p.exit(1,'Tail probe stopped: '+str(exc)+'\n')
