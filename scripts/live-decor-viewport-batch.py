"""Supervised bounded scan of recognized cards in one viewport per color.

No fixed card count, no scroll, no assumption that visible means complete.
Reuse verified color and detail steps. Bind each card tap to the same
color-specific list signature, replay the immutable source evidence, and
keep separate partial results on error. Never auto-resume device input.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4
import subprocess

spec=importlib.util.spec_from_file_location('detail_step',Path(__file__).with_name('live-decor-detail-step.py'))
s=importlib.util.module_from_spec(spec);spec.loader.exec_module(s)
r=s.r
ROOT=s.ROOT

def require(ok,msg):
    if not ok:raise ValueError(msg)

def write_new(path,obj):
    with path.open('x',encoding='utf8') as out:json.dump(obj,out,ensure_ascii=False,indent=2)

def planned_cards(cards,max_cards):
    require(0<len(cards)<=max_cards,'Visible card count exceeds batch bound or is empty')
    locs=sorted(cards)
    # Do not quietly skip a hole in a row or a clipped/unclear card.
    rows=sorted(set(row for row,col in locs))
    require(rows==list(range(len(rows))),'Noncontiguous visible rows')
    for row in rows:
        cols=[col for rr,col in locs if rr==row]
        require(cols==list(range(1,len(cols)+1)),'Noncontiguous visible columns')
        if row!=rows[-1]:require(len(cols)==5,'Short interior row')
    for loc in locs:s.card_point(cards,loc)
    return locs

def replay(root,step,anchor_cards,anchors,bank,account,host,category,species,loc):
    folder=root/step['before']
    raw=(folder/'detail-step-result.json').read_bytes()
    q=json.loads(raw)
    require(q.get('status')=='verified_detail_roundtrip' and q.get('category')==category
            and q.get('species')==species and q.get('locator')==list(loc)
            and q.get('inventoryApplied')==0 and q.get('wornVerified') is False
            and q.get('exactVariantVerified') is False and q.get('identityVerified') is False
            and q.get('completeInventory') is False,'Unexpected detail result')
    images=[]
    for k in ('before','detail','after'):
        source,im=r.load_capture(root,q[k]['jobId'])
        require(source==q[k] and source['account']==account and source['host']==host
                and source['jobId']==step[k],'Detail source changed')
        images.append(im)
    before=s.list_signature(images[0],anchors,category,species)
    after=s.list_signature(images[2],anchors,category,species)
    s.compare_lists(anchor_cards,before)
    s.compare_lists(anchor_cards,after)
    scores=s.compare_lists(before,after)
    require(scores==q['returnedNameStripScores'],'Return scores changed')
    label=s.verify_detail(images[1],bank,anchors,category)
    require(label==q['label'] and q['assignedFamily']==label['assignedFamily'],'Detail label changed')
    visual=before[loc]['cell']
    require(json.loads(json.dumps(visual))==q['listVisualEvidence'],'List visual evidence changed')
    return {'locator':list(loc),'assignedFamily':label['assignedFamily'],
            'possibleCatalogSeries':label['possibleCatalogSeries'],
            'wornHint':visual['wornEvidence']['candidate'],
            'wornVerified':False,'exactVariantVerified':False,'identityVerified':False,
            'before':q['before'],'detail':q['detail'],'after':q['after'],
            'receipts':[q['openReceipt'],q['returnReceipt']],
            'minReturnScore':min(scores.values()),'reportSha256':r.digest(raw)}

def grouped_hints(records,pairs):
    byloc={tuple(x['locator']):x for x in records}
    candidates=[]
    for p in pairs:
        a,b=map(tuple,p['locators'])
        if a not in byloc or b not in byloc:continue
        x,y=byloc[a],byloc[b]
        if x['assignedFamily']==y['assignedFamily'] and x['wornHint']==y['wornHint']=='visible_hat_candidate':
            candidates.append({**p,'assignedFamily':x['assignedFamily'],
                'bothDetailLabelsAgree':True,'exactVariantVerified':False,
                'distinctIndividualsVerified':False,'releaseEligible':False})
    return candidates

def run(args):
    require(args.consent is True and s.f.endpoint_ok(args.endpoint),'Explicit consent and private endpoint required')
    require(1<=args.max_cards<=40 and 1<=len(args.colors)<=8
            and len(set(args.colors))==len(args.colors),'Invalid batch bounds or duplicate color')
    anchors_raw=args.anchors.read_bytes();bank_raw=args.bank.read_bytes()
    anchors,_=r.load_anchors(ROOT,json.loads(anchors_raw))
    bank=s.d.load_bank(ROOT,json.loads(bank_raw))
    lock=ROOT/'.decor-viewport-batch.lock'
    fd=os.open(lock,os.O_WRONLY|os.O_CREAT|os.O_EXCL)
    os.close(fd)
    folder=ROOT/('decor-batch-'+str(uuid4()))
    results=[];current=None;seen_receipts=set();seen_frames=set()
    pending={'schema':'live-decor-viewport-batch-v1','host':args.host,'account':args.account,
             'category':args.category,'requestedColors':args.colors,'maxCardsPerColor':args.max_cards,
             'anchorConfigSha256':r.digest(anchors_raw),'labelBankSha256':r.digest(bank_raw),
             'coverageScope':'one_visible_viewport_per_color','status':'pending','inventoryApplied':0}
    def report(status,reason=None):
        return {**pending,'status':status,'reason':reason,'colors':results,'inProgress':current,
                'completedColors':len(results),'reviewedVisibleCards':sum(len(x['cards']) for x in results),
                'fullCategoryCensusComplete':False,'endOfListVerified':False,'crossPageDeduplicated':False,
                'exactVariantInventoryVerified':False,'identityVerified':False,'automaticInventory':False,
                'releaseEligibleCount':0,'inventoryApplied':0}
    def check_configs():
        require(r.digest(args.anchors.read_bytes())==pending['anchorConfigSha256']
                and r.digest(args.bank.read_bytes())==pending['labelBankSha256'],'Reference configuration changed')
    def receipt(req):
        require(isinstance(req,str) and req not in seen_receipts,'Reused Bridge receipt')
        seen_receipts.add(req)
    try:
        folder.mkdir()
        write_new(folder/'pending.json',pending)
        for color in args.colors:
            check_configs()
            current={'species':color,'status':'filter_pending','cards':[]}
            write_new(folder/(color+'-pending.json'),current)
            sel=s.f.run(SimpleNamespace(**{**vars(args),'select':color}))
            require(sel.get('status') in ('already_selected','verified_filter_change'),'Filter not verified')
            if sel['status']=='already_selected':
                selected=sel['capture']
            else:
                receipt(sel['gestureRequest'])
                selected=r.load_capture(ROOT,sel['after'])[0]
            source,im=r.load_capture(ROOT,selected['jobId'])
            require(source==selected and source['account']==args.account and source['host']==args.host,'Filter source scope changed')
            cards=s.list_signature(im,anchors,args.category,color)
            locs=planned_cards(cards,args.max_cards)
            visible=r.inspect(im,anchors)
            current.update(status='cards_pending',anchor=source,
                plannedLocators=[list(v) for v in locs],detectedVisibleCards=len(locs),
                filterReceipt=sel.get('gestureRequest'))
            write_new(folder/(color+'-plan.json'),current)
            for loc in locs:
                check_configs()
                # Every invocation re-recognizes the original viewport BEFORE a tap.
                step=s.run(SimpleNamespace(**{**vars(args),'species':color,'row':loc[0],'col':loc[1]}),
                           expected_before=cards)
                item=replay(ROOT,step,cards,anchors,bank,args.account,args.host,args.category,color,loc)
                for req in item['receipts']:receipt(req)
                for k in ('before','detail','after'):
                    j=item[k]['jobId'];require(j not in seen_frames,'Reused capture job');seen_frames.add(j)
                current['cards'].append(item)
                write_new(folder/(color+'-%d-%d.json'%loc),item)
                print(json.dumps({'color':color,'locator':item['locator'],'family':item['assignedFamily'],
                    'wornHint':item['wornHint'],'returnScore':item['minReturnScore']},ensure_ascii=False),flush=True)
            current.update(status='visible_viewport_reviewed',pairCandidates=grouped_hints(current['cards'],visible['pairCandidates']),
                           completeInventory=False,endOfListVerified=False)
            write_new(folder/(color+'-result.json'),current)
            results.append(current)
            current=None
        out=report('requested_visible_viewports_reviewed')
        write_new(folder/'result.json',out)
        return {'batch':folder.name,'status':out['status'],'colors':len(results),
                'reviewedVisibleCards':out['reviewedVisibleCards'],
                'pairCandidates':sum(len(x['pairCandidates']) for x in results),
                'fullCategoryCensusComplete':False,'inventoryApplied':0}
    except (ValueError,KeyError,OSError,subprocess.SubprocessError) as exc:
        if folder.is_dir():
            write_new(folder/'blocked.json',report('blocked',str(exc)))
        raise ValueError('Batch '+folder.name+' stopped; no automatic retry: '+str(exc)) from exc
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
    p.add_argument('--category',choices=s.d.FAMILIES,required=True)
    p.add_argument('--colors',nargs='+',choices=r.d.COLORS,required=True)
    p.add_argument('--max-cards',type=int,default=15)
    p.add_argument('--consent',action='store_true')
    try:print(json.dumps(run(p.parse_args()),ensure_ascii=False),flush=True)
    except (ValueError,KeyError,OSError,subprocess.SubprocessError) as exc:p.exit(1,'Batch stopped: '+str(exc)+'\n')
