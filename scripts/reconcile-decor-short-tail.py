"""Reconcile bounded filtered views against a verified unfiltered short tail.

Read-only replay of existing private evidence. A name-strip match is a
same-session screen correspondence, not persistent identity or verified decor.
"""
import argparse
import importlib.util
from io import BytesIO
import json
from pathlib import Path
import re
from PIL import Image,ImageChops

spec=importlib.util.spec_from_file_location('tail',Path(__file__).with_name('live-decor-tail-evidence.py'))
t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
r=t.r
ROOT=t.ROOT

def require(ok,msg):
    if not ok:raise ValueError(msg)

def json_file(path):
    require(path.is_file() and not path.is_symlink(),'Missing or unsafe report')
    raw=path.read_bytes()
    return json.loads(raw),r.digest(raw)

def frame(root,source,anchors,account,category,scope):
    actual,half=r.load_capture(root,source['jobId'])
    require(actual==source and actual['account']==account,'Capture source changed')
    raw=(root/source['jobId']/'00.png').read_bytes()
    require(r.digest(raw)==actual['imageSha256'],'Full-resolution source changed')
    with Image.open(BytesIO(raw)) as im:full=im.convert('L')
    return full,t.signature(half,anchors,category,scope)

def crop(im,loc,card,dx=0,dy=0):
    x=2*r.d.CENTERS[loc[1]-1]+dx;y=2*card['nameY']+dy
    return im.crop((x-94,y-22,x+94,y+22)).point(lambda v:255 if v<200 else 0).convert('1')

def iou(a,b):
    n=ImageChops.logical_or(a,b).histogram()[255]
    return ImageChops.logical_and(a,b).histogram()[255]/n if n>=160 else 0.

def match_scores(queries,targets):
    """Unique reciprocal best with fixed absolute and rival-margin gates."""
    require(0<len(queries)==len(targets)<=25,'Unequal or unsupported card counts')
    matrix=[[max(iou(q,m) for m in options) for options in targets] for q in queries]
    result=[]
    for i,row in enumerate(matrix):
        j=max(range(len(row)),key=lambda j:row[j])
        score=row[j]
        rival=max((v for k,v in enumerate(row) if k!=j),default=0.)
        reverse=max((matrix[k][j] for k in range(len(matrix)) if k!=i),default=0.)
        require(score>=.80 and score-rival>=.15 and score-reverse>=.15,'Unresolved or nonunique name-strip correspondence')
        result.append({'queryIndex':i,'targetIndex':j,'score':round(score,4),
                       'forwardMargin':round(score-rival,4),'reverseMargin':round(score-reverse,4)})
    require(len({x['targetIndex'] for x in result})==len(targets),'Non-bijective correspondence')
    return result

def run(root,batches,tail_job,anchors_path,out_name):
    root=Path(root)
    require(re.fullmatch(r'local-[a-f0-9-]{36}',tail_job or '') is not None,'Invalid tail job')
    require(re.fullmatch(r'[a-z0-9][a-z0-9-]{5,100}',out_name or '') is not None,'Invalid report name')
    cfg=Path(anchors_path).read_bytes();anchors,_=r.load_anchors(root,json.loads(cfg))
    tail,tailhash=json_file(root/tail_job/'tail-probe-result.json')
    require(tail.get('status')=='verified_short_tail_candidate' and tail.get('scope')=='all'
            and tail.get('noProgressAfterSwipe') is True and tail.get('fullCategoryCensusComplete') is False
            and tail.get('before',{}).get('jobId')==tail_job
            and tail.get('anchorConfigSha256')==r.digest(cfg) and tail.get('inventoryApplied')==0,'Verified all-color tail report required')
    account,cat=tail['account'],tail['category']
    full,whole=frame(root,tail['after'],anchors,account,cat,'all')
    _,before=frame(root,tail['before'],anchors,account,cat,'all')
    require(t.compare(before,whole)==tail['returnedNameStripScores']
            and len(whole['cards'])==tail['visibleCards'],'Tail evidence changed')
    query=[];refs=[];seen=set();summaries=[]
    for batch in batches:
        require(re.fullmatch(r'decor-batch-[a-f0-9-]{36}',batch or '') is not None,'Invalid batch ID')
        q,sha=json_file(root/batch/'result.json')
        require(q.get('status')=='requested_visible_viewports_reviewed' and q.get('account')==account
                and q.get('category')==cat and q.get('anchorConfigSha256')==r.digest(cfg)
                and q.get('inventoryApplied')==0 and q.get('fullCategoryCensusComplete') is False,
                'Incompatible viewport batch')
        summaries.append({'batch':batch,'sha256':sha})
        for color in q['colors']:
            sp=color['species'];require(sp in r.d.COLORS and sp not in seen,'Duplicate or invalid color')
            seen.add(sp)
            im,v=frame(root,color['anchor'],anchors,account,cat,sp)
            cards={tuple(c['locator']):c for c in color['cards']}
            require(len(cards)==len(color['cards']) and set(cards)==set(v['cards']),'Visible detail coverage mismatch')
            for loc,cell in sorted(v['cards'].items()):
                record=cards[loc]
                step,step_sha=json_file(root/record['before']['jobId']/'detail-step-result.json')
                require(step_sha==record['reportSha256'] and step.get('status')=='verified_detail_roundtrip'
                        and step.get('locator')==list(loc) and step.get('category')==cat and step.get('species')==sp
                        and step.get('assignedFamily')==record['assignedFamily']
                        and step.get('inventoryApplied')==0,'Detail report mismatch')
                for k in ('before','detail','after'):
                    src,_=r.load_capture(root,record[k]['jobId'])
                    require(src==record[k]==step[k] and src['account']==account,'Detail source changed')
                query.append(crop(im,loc,cell))
                refs.append({'species':sp,'locator':list(loc),'assignedFamily':record['assignedFamily'],
                             'wornHint':record['wornHint'],'anchor':color['anchor'],
                             'detailReportSha256':step_sha})
    require(seen==set(r.d.COLORS),'Missing color scope')
    locs=sorted(whole['cards'])
    targets=[[crop(full,loc,whole['cards'][loc],dx,dy)
              for dx in range(-4,5) for dy in range(-7,8)] for loc in locs]
    matches=match_scores(query,targets)
    out={'schema':'decor-short-tail-crosscheck-v1','account':account,'category':cat,
         'batches':summaries,'tailReportSha256':tailhash,'unfilteredSource':tail['after'],
         'colorsReviewed':len(seen),'filteredVisibleCards':len(query),'unfilteredVisibleCards':len(locs),
         'matches':[{**refs[m['queryIndex']],'unfilteredLocator':list(locs[m['targetIndex']]),
                     'nameStripScore':m['score'],'forwardMargin':m['forwardMargin'],'reverseMargin':m['reverseMargin']} for m in matches],
         'allEightFilteredStaticBottomCandidates':True,'unfilteredLiveTailProbePassed':True,
         'visibleCountsReconciled':True,'persistentIdentityVerified':False,
         'exactVariantInventoryVerified':False,'fullCategoryCensusComplete':False,
         'crossPageDeduplicated':False,'inventoryApplied':0,'releaseEligibleCount':0}
    path=root/(out_name+'.json')
    with path.open('x',encoding='utf8') as f:json.dump(out,f,ensure_ascii=False,indent=2)
    return out

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--batches',nargs='+',required=True)
    p.add_argument('--tail-job',required=True)
    p.add_argument('--anchors',type=Path,required=True)
    p.add_argument('--output',required=True)
    a=p.parse_args()
    try:
        q=run(ROOT,a.batches,a.tail_job,a.anchors,a.output)
        print(json.dumps({'colors':q['colorsReviewed'],'filtered':q['filteredVisibleCards'],
                          'unfiltered':q['unfilteredVisibleCards'],'uniqueScreenCorrespondences':len(q['matches']),
                          'minNameStripScore':min(x['nameStripScore'] for x in q['matches']),
                          'fullCategoryCensusComplete':False,'inventoryApplied':0}))
    except (ValueError,KeyError,OSError,TypeError) as exc:p.exit(1,'Reconciliation stopped: '+str(exc)+'\n')
