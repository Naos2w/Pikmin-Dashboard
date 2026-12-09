"""Private archive runner for Phase 04.8 status evidence; never writes inventory."""
import argparse
import hashlib
import importlib.util
import io
import json
from datetime import datetime,timezone
from pathlib import Path
from PIL import Image

spec=importlib.util.spec_from_file_location('status',Path(__file__).with_name('strict-status-evidence.py'))
s=importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)
require=s.require
ACCOUNTS=('main','c1','c2')

def box_valid(box):
    return isinstance(box,list) and len(box)==4 and all(type(x) is int for x in box) and (
        0<=box[0]<box[2]<=640 and 0<=box[1]<box[3]<=1386)

def intersect(a,b):
    return min(a[2],b[2])>max(a[0],b[0]) and min(a[3],b[3])>max(a[1],b[1])

def read_page(root,account,folder,p,seen):
    name=p['file']
    require(isinstance(name,str) and Path(name).name==name and name.endswith('.png'),'invalid archive filename')
    raw=(root/(account+'-'+folder)/name).read_bytes()
    sha=hashlib.sha256(raw).hexdigest()
    require(sha==p['sha256'] and sha not in seen,'changed or duplicate archive screenshot')
    seen.add(sha)
    with Image.open(io.BytesIO(raw)) as im:
        require(im.size in ((640,1386),(1280,2772)),'unsupported archive resolution')
        return im.convert('RGB').resize((640,1386),Image.Resampling.BOX)

def metrics(samples):
    predicted=[x for x in samples if x['prediction'] is not None]
    correct=sum(x['prediction']==x['expected'] for x in predicted)
    return {'labeled':len(samples),'predicted':len(predicted),'correct':correct,
        'accuracyOnPredicted':correct/len(predicted) if predicted else None,
        'coverage':len(predicted)/len(samples) if samples else None}

def run(root,prior,labels,out):
    prior_raw=prior.read_bytes();label_raw=labels.read_bytes()
    old=json.loads(prior_raw.decode('utf-8-sig'));plan=json.loads(label_raw.decode('utf-8-sig'))
    require(old.get('schema')=='roster-feature-review-v1' and old.get('automaticInventory') is False,'invalid roster baseline')
    require(plan.get('schema')=='status-evidence-labels-v1','invalid status annotation manifest')
    require(set(old['accounts'])==set(ACCOUNTS),'invalid roster accounts')
    pages={};seen=set()
    for a in ACCOUNTS:
        for p in old['accounts'][a]['pages']:
            n=p['page'];require(type(n) is int and (a,n) not in pages,'duplicate roster page')
            im=read_page(root,a,'decor-roster',p,seen)
            cells={}
            for row in p['rows']:
                y=row['heartY'];require(type(y) is int and 0<y<2772,'invalid roster row')
                for c in row['cells']:
                    col=c['col'];require(type(col) is int and 1<=col<=5 and (y,col) not in cells,'invalid or duplicate roster cell')
                    cells[y,col]=c
            pages[a,n]=(p,im,cells)
    def roster_ref(q,accounts):
        a,n=q.get('account'),q.get('page')
        require(a in accounts and (a,n) in pages and q.get('reviewed') is True,'invalid or unreviewed roster annotation')
        p,im,cells=pages[a,n]
        require(p['sha256']==q.get('sourceSha256'),'roster annotation evidence changed')
        return p,im,cells
    templates={'heart':[],'star':[],'distractor':[]}
    calibration=set();ref_crops={};ref_boxes={}
    for q in plan['rosterTraining']:
        p,im,_=roster_ref(q,('main',))
        kind=q.get('kind');box=q.get('box')
        require(kind in templates and box_valid(box),'invalid roster reference crop')
        boxes=ref_boxes.setdefault(p['sha256'],[])
        require(not any(intersect(box,b) for b in boxes),'overlapping roster reference crop')
        boxes.append(box)
        m=(s.heart_template if kind=='heart' else s.star_template)(im.crop(tuple(box)))
        require(m is not None,'unusable roster reference silhouette')
        calibration.add(p['sha256'])
        key=m.size,m.tobytes()
        require(key not in ref_crops or ref_crops[key]==kind,'conflicting roster reference silhouettes')
        if key not in ref_crops:
            ref_crops[key]=kind;templates[kind].append(m)
    def observe(im,c,y,col):
        visible=c.get('clipped') is False
        return {'hearts':s.hearts(im,col,y,templates['heart'],cell_visible=visible),
            'favorite':s.favorite(im,col,y,templates['star'],templates['distractor'],cell_visible=visible)}
    scores={'hearts':[],'favorite':[],'seed':[]}
    tested=set()
    for q in plan['rosterBenchmark']:
        p,im,cells=roster_ref(q,('c1','c2'))
        y,col=q.get('heartY'),q.get('col')
        require(type(y) is int and type(col) is int and (y,col) in cells,'benchmark roster cell not located')
        key=(q['account'],q['page'],y,col)
        require(key not in tested and p['sha256'] not in calibration,'overlapping roster benchmark')
        tested.add(key)
        result=observe(im,cells[y,col],y,col)
        expected=q.get('expected',{})
        require(expected and set(expected)<={'hearts','favorite'},'invalid benchmark fields')
        for k,v in expected.items():
            require((k=='favorite' and type(v) is bool) or (k=='hearts' and isinstance(v,list) and 1<=len(v)<=4
                and all(x in ('red','gold','gray','partial_red','partial_gold','mixed_gold_red') for x in v)),'invalid expected visible status')
            observed=result[k]['candidate']
            if k=='hearts' and observed is not None:observed=observed['slots']
            scores[k].append({'locator':key,'expected':v,'prediction':observed})
    roster_queue=[]
    for (a,n),(p,im,cells) in pages.items():
        if p['sha256'] in calibration:continue
        for (y,col),c in cells.items():
            if (a,n,y,col) not in tested:
                roster_queue.append({'locator':{'account':a,'page':n,'heartY':y,'col':col},
                    **observe(im,c,y,col)})
    gray_queue=[]
    for (a,n),(p,im,cells) in pages.items():
        if p['sha256'] in calibration:continue
        for row in p['rows']:
            y=row['heartY']
            visible=sum(c.get('clipped') is False for c in row['cells'])
            for col in range(1,6):
                if (y,col) in cells or visible<3:continue
                result=s.gray_recovery(im,col,y,templates['heart'],other_visible_cells=visible)
                if result['candidate']:
                    gray_queue.append({'locator':{'account':a,'page':n,'heartY':y,'col':col},'decision':result})
    seed_refs=[];seed_queries=[];seed_training_hashes=set();seed_training_features=set();seed_pages=set()
    for p in plan['seedPages']:
        a,n=p.get('account'),p.get('page')
        require(a in ACCOUNTS and type(n) is int and (a,n) not in seed_pages,'invalid seed page')
        seed_pages.add((a,n))
        require(p.get('stageReviewed') is True and p.get('stage') in ('stored','planted'),'seed page stage must be independently reviewed')
        im=read_page(root,a,'seedlings',p,seen)
        boxes=[]
        for card in p['cards']:
            box=card.get('box');role=card.get('role')
            require(box_valid(box) and not any(intersect(box,b) for b in boxes),'invalid or overlapping seed card crop')
            boxes.append(box)
            require(role in ('training','benchmark','review') and card.get('locationReviewed') is True,'invalid or unreviewed seed card location')
            label=card.get('label')
            require((role=='review' and label is None) or (role!='review' and label in s.SEED_CLASSES and card.get('labelReviewed') is True),'invalid seed annotation label')
            z=im.crop(tuple(box));f=s.seed_feature(z)
            if role=='training':
                require(a=='main' and f is not None,'seed calibration requires main account and visible object')
                seed_training_hashes.add(p['sha256']);seed_training_features.add((f['mask'],f['pixels']))
                seed_refs.append({'account':a,'stage':p['stage'],'sourceSha256':p['sha256'],
                    'reviewed':True,'label':label,'feature':f})
            else:
                require(role!='benchmark' or a in ('c1','c2'),'seed benchmark requires separate account')
                seed_queries.append((a,n,p,card,z,f))
    seed_queue=[]
    for a,n,p,card,z,f in seed_queries:
        require(p['sha256'] not in seed_training_hashes,'seed query overlaps calibration page')
        if card['role']=='benchmark':
            require(f is None or (f['mask'],f['pixels']) not in seed_training_features,'seed benchmark crop overlaps calibration')
        result=s.seed(z,seed_refs,query_sha=p['sha256'],stage=p['stage'])
        observed=result['candidate']
        if card['role']=='benchmark':
            prediction=None if observed is None else ('normal:'+observed['color'] if observed['seedType']=='normal' else observed['seedType'])
            scores['seed'].append({'locator':{'account':a,'page':n,'box':card['box']},'expected':card['label'],'prediction':prediction})
        else:
            seed_queue.append({'locator':{'account':a,'page':n,'box':card['box']},'decision':result})
    report={'schema':s.POLICY,'source':'archived_review_only','createdAt':datetime.now(timezone.utc).isoformat(),
        'evidence':{'priorSha256':hashlib.sha256(prior_raw).hexdigest(),'annotationSha256':hashlib.sha256(label_raw).hexdigest(),
            'archiveSha256':hashlib.sha256(json.dumps(sorted(seen)).encode()).hexdigest()},
        'automaticInventory':False,'liveDeviceValidated':False,'inventoryApplied':0,
        'friendshipPointsVerified':False,'favoriteAbsenceVerified':False,'seedGridAutomaticallyLocated':False,
        'metrics':{k:metrics(v) for k,v in scores.items()},'benchmark':scores,
        'counts':{'rosterPages':len(pages),'seedPages':len(seed_pages),'rosterReviewCells':len(roster_queue),
            'seedReviewCards':len(seed_queue),'seedReferences':len(seed_refs),
            'grayRecoveryCandidates':len(gray_queue)},
        'rosterReviewQueue':roster_queue,'grayRecoveryQueue':gray_queue,'seedReviewQueue':seed_queue}
    out.mkdir(parents=True,exist_ok=True)
    with (out/'strict-status-evidence.json').open('x',encoding='utf-8',newline='\n') as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser()
    for k in ('source','prior','annotations','output'):p.add_argument(k,type=Path)
    a=p.parse_args()
    report=run(a.source,a.prior,a.annotations,a.output)
    print(json.dumps({'counts':report['counts'],'metrics':report['metrics']},ensure_ascii=False))
