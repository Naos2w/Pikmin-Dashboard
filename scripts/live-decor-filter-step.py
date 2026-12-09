"""One supervised, recognition-driven native dex color selection.

Requires an explicit account, endpoint, category, visible color and consent.
Uses the installed Bridge only for the verified color chip; no arbitrary taps,
scrolls, app switching, feeding, releases, or data writes. Never retries input.
"""
import argparse
import importlib.util
import ipaddress
import json
from pathlib import Path
import re
import subprocess
import time
from uuid import uuid4

spec=importlib.util.spec_from_file_location('review',Path(__file__).with_name('review-live-decor.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
ROOT=r.ROOT
PROJECT=Path(__file__).resolve().parent.parent
CATEGORIES=('restaurant','cafe','sweet','water','roadside')
def require(ok,msg):
    if not ok:raise ValueError(msg)
def endpoint_ok(endpoint):
    try:
        host,port=endpoint.rsplit(':',1)
        ip=ipaddress.IPv4Address(host)
        return (ip in ipaddress.IPv4Network('10.0.0.0/8') or
                ip in ipaddress.IPv4Network('172.16.0.0/12') or
                ip in ipaddress.IPv4Network('192.168.0.0/16') or
                ip in ipaddress.IPv4Network('100.64.0.0/10')) and bool(re.fullmatch(r'[1-9][0-9]{0,4}',port)) and int(port)<=65535
    except ValueError:return False

def all_visible(screen):
    fl=screen.get('filter') or {}
    items=fl.get('visible') or []
    return (fl.get('state')=='not_single_verified'
            and fl.get('selected') is None
            and [i['species'] for i in items]==list(r.d.COLORS)
            and all(i.get('mode')=='active' and i.get('shadow',0)>=245 for i in items))

def locate(screen,category,target):
    require(screen.get('category')==category and screen.get('state')=='owned_list_visible','Expected owned category is not visible')
    f=screen.get('filter') or {}
    require(f.get('state') in ('single_visible','not_single_verified'),'Color row not safely recognized')
    # If all visible chips are active the row is unfiltered, or if one
    # active is verified the UI is single-selected. Unknown mixed states stop.
    items=f.get('visible') or []
    require(len(items)>=3 and len({i['species'] for i in items})==len(items),'Missing or duplicate visible color chips')
    if f['state']=='not_single_verified':
        require(all(i['mode']=='active' for i in items),'Unverified mixed filter state')
    clear=target=='all'
    if clear:
        if all_visible(screen):return None
        require(f.get('state')=='single_visible'
                and [i['species'] for i in items]==list(r.d.COLORS)
                and f.get('selected') in r.d.COLORS,'Cannot verify all eight chips before clearing')
        target=f['selected']
    matches=[i for i in items if i['species']==target]
    require(len(matches)==1,'Requested color not fully visible')
    item=matches[0];x=item['x'];y=screen['divider']['y']+99
    interior=(target=='ice' and x==621 and item.get('centerX')==628
              and item.get('edgeEvidence')=='decor_sort_visible_left_interior'
              and [(i['species'],i['x']) for i in items]==[(sp,round(255+53.3*k)) for k,sp in enumerate(r.d.COLORS[:7])]+[('ice',621)])
    require(type(x) is int and type(y) is int and (250<=x<=610 or interior) and 220<=y<=1215,'Color chip outside safe screen area')
    if f.get('selected')==target and not clear:return None
    return (x*2,y*2)

def receipt(output):
    ids=re.findall(r'^Request: ([a-f0-9]{12})\s*$',output,re.M)
    require(len(ids)==1,'Missing or ambiguous Bridge receipt')
    req=ids[0]
    results=re.findall(r'result request='+req+r' command=tap ok=(true|false)\b',output)
    require(results==['true'],'Bridge rejected or uncertain; do not repeat tap')
    return req

def verify_after(screen,category,target):
    require(screen.get('category')==category and screen.get('state')=='owned_list_visible',
            'Requested category not independently verified; stop')
    if target=='all':
        require(all_visible(screen),'All eight active chips not independently verified; stop')
    else:
        require((screen.get('filter') or {}).get('state')=='single_visible'
                and screen['filter']['selected']==target,'Requested color not independently verified; stop')
    return True

def run(args):
    require(args.consent is True and endpoint_ok(args.endpoint),'Explicit local-device consent and private endpoint required')
    require(args.adb.is_absolute() and args.adb.name.lower()=='adb.exe' and args.adb.is_file(),'Invalid ADB path')
    require(args.bridge.is_absolute() and args.bridge.name.lower()=='bridge.ps1' and args.bridge.is_file(),'Invalid Bridge path')
    cfgraw=args.anchors.read_bytes();anchors,anchor_sources=r.load_anchors(ROOT,json.loads(cfgraw))
    # This command never changes package, reconnects, or sends ADB input.
    def cmd(items,timeout=30):
        return subprocess.run([str(v) for v in items],cwd=PROJECT,
                capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=timeout)
    def capture():
        c=cmd(['node','scripts/capture-local-viewport.mjs','--host',args.host,'--account',args.account,
               '--endpoint',args.endpoint,'--adb',args.adb,'--consent'])
        require(c.returncode==0,'Capture failed; no more input')
        job=json.loads(c.stdout.strip().splitlines()[-1])['jobId']
        source,im=r.load_capture(ROOT,job)
        require(source['account']==args.account and source['host']==args.host,'Capture scope mismatch')
        return source,r.inspect(im,anchors)
    before,observation=capture()
    point=locate(observation['screen'],args.category,args.select)
    if point is None:
        return {'status':'already_selected','capture':before,'gesture':None,'inventoryApplied':0}
    # Preserve a pending record before sending any input. A failed or
    # interrupted result is not success and cannot be retried blindly.
    folder=ROOT/before['jobId']
    pending=folder/'filter-step-pending.json'
    data={'schema':'live-decor-filter-step-v1','account':args.account,'category':args.category,
          'target':args.select,'before':before,'anchorConfigSha256':r.digest(cfgraw),
          'anchors':anchor_sources,'point':list(point),'status':'pending','inventoryApplied':0}
    with pending.open('x',encoding='utf8') as f:json.dump(data,f,indent=2)
    focus=cmd([args.adb,'-s',args.endpoint,'shell','dumpsys','window'],12)
    lines=[line for line in focus.stdout.splitlines() if 'mCurrentFocus=' in line]
    require(focus.returncode==0 and len(lines)==1 and ' '+r.PACKAGES[args.account]+'/' in lines[0],'Account foreground changed; no tap')
    bridge=cmd(['pwsh','-NoProfile','-File',args.bridge,'-Action','tap','-Serial',args.endpoint,
                '-X',str(point[0]),'-Y',str(point[1])],20)
    require(bridge.returncode==0,'Bridge failed; no retry')
    req=receipt(bridge.stdout)
    time.sleep(.8)
    after,result=capture()
    require(after['imageSha256']!=before['imageSha256'],'No change after gesture; stop')
    verify_after(result['screen'],args.category,args.select)
    final={**data,'status':'verified_filter_change','gestureRequest':req,'after':after,
           'review':result,'inventoryApplied':0,'completeInventory':False}
    with (folder/'filter-step-result.json').open('x',encoding='utf8') as f:json.dump(final,f,ensure_ascii=False,indent=2)
    return {'status':final['status'],'before':before['jobId'],'after':after['jobId'],
            'gestureRequest':req,'category':result['screen']['category'],
            'selected':result['screen']['filter']['selected'],
            'visibleCards':result['screen']['listedVisible'],
            'pairCandidates':len(result['pairCandidates']),'inventoryApplied':0}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--host',choices=('PC1','PC2'),required=True)
    p.add_argument('--account',choices=r.PACKAGES,required=True)
    p.add_argument('--endpoint',required=True)
    p.add_argument('--adb',type=Path,required=True)
    p.add_argument('--bridge',type=Path,required=True)
    p.add_argument('--anchors',type=Path,required=True)
    p.add_argument('--category',choices=CATEGORIES,required=True)
    p.add_argument('--select',choices=(*r.d.COLORS,'all'),required=True)
    p.add_argument('--consent',action='store_true')
    try:print(json.dumps(run(p.parse_args()),ensure_ascii=False))
    except (ValueError,KeyError,OSError,subprocess.SubprocessError) as exc:
        p.exit(1,'Filter step stopped: '+str(exc)+'\n')
