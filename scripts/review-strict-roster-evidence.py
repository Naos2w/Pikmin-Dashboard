"""Private archived roster evidence review; no game/device/cloud writes."""
import argparse
import hashlib
import importlib.util
import io
import json
from pathlib import Path
from datetime import datetime,timezone
from PIL import Image

def module(name,file):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m

overlap=module('overlap','strict-roster-overlap.py')
variant=module('variant','strict-variant-reference.py')
ACCOUNTS=('main','c1','c2')

def require(ok,msg):
    if not ok:raise ValueError(msg)

def run(root,prior,labels,out):
    prior_raw=prior.read_bytes()
    labels_raw=labels.read_bytes()
    data=json.loads(prior_raw.decode('utf-8-sig'))
    annotations=json.loads(labels_raw.decode('utf-8-sig'))
    require(data.get('schema')=='roster-feature-review-v1' and data.get('automaticInventory') is False,'invalid archive review baseline')
    require(annotations.get('schema')=='strict-variant-labels-v1','invalid annotation schema')
    require(set(data['accounts'])==set(ACCOUNTS),'invalid account scope')
    cat=variant.catalog()
    allowed={(v['category'],v['species'],v['series']) for v in cat}
    pages={}
    cache={}
    seen=set()
    for account in ACCOUNTS:
        for p in data['accounts'][account]['pages']:
            n=p['page'];name=p['file']
            require(type(n) is int and (account,n) not in pages,'duplicate page')
            require(isinstance(name,str) and Path(name).name==name and name.endswith('.png'),'invalid archive filename')
            raw=(root/(account+'-decor-roster')/name).read_bytes()
            sha=hashlib.sha256(raw).hexdigest()
            require(sha==p['sha256'] and sha not in seen,'changed or repeated archive frame')
            seen.add(sha)
            overlap.index_rows(p['rows'])
            pages[account,n]=p
            with Image.open(io.BytesIO(raw)) as im:
                require(im.size in ((640,1386),(1280,2772)),'unsupported archive layout')
                cache[account,n]=im.convert('RGB').resize((640,1386),Image.Resampling.BOX)
    def resolve(q,expected_accounts):
        a,n,y,c=(q.get(k) for k in ('account','page','heartY','col'))
        require(a in expected_accounts and (a,n) in pages and type(y) is int and type(c) is int and 1<=c<=5,'invalid annotation scope')
        p=pages[a,n]
        require(q.get('sourceSha256')==p['sha256'],'annotation evidence changed')
        row=next((r for r in p['rows'] if r['heartY']==y),None)
        require(row is not None,'annotation row missing')
        cell=next((v for v in row['cells'] if v['col']==c),None)
        require(cell is not None and cell.get('clipped') is False,'annotation cell missing or clipped')
        require((q.get('category'),q.get('species'),q.get('series')) in allowed and q.get('wornVerified') is True,'annotation must identify an observed worn catalog variant')
        return (a,n,y,c),p,variant.o.body_pixels(cache[a,n],c,y)
    refs=[];cal_shas=set();cal_features=set();used=set()
    for q in annotations['training']:
        k,p,crop=resolve(q,('main',))
        require(k not in used,'duplicate annotation')
        used.add(k);cal_shas.add(p['sha256'])
        f=variant.feature(crop)
        if f is not None:
            refs.append({**q,'feature':f})
            cal_features.add(json.dumps(f,sort_keys=True,separators=(',',':')))
    samples=[]
    for q in annotations['benchmark']:
        k,p,crop=resolve(q,('c1','c2'))
        require(k not in used and p['sha256'] not in cal_shas,'training and benchmark evidence overlap')
        used.add(k)
        f=variant.feature(crop)
        require(f is None or json.dumps(f,sort_keys=True,separators=(',',':')) not in cal_features,'training and benchmark crop evidence overlap')
        d=variant.decide(q['category'],q['species'],crop,refs,cat,query_sha=p['sha256'])
        samples.append({'locator':dict(zip(('account','page','heartY','col'),k)),
            'expectedSeries':q['series'],'decision':d})
    # Evaluate all adjacent pages in each account, never cross accounts.
    links=[]
    for a in ACCOUNTS:
        ordered=data['accounts'][a]['pages']
        require(all(x['page']<y['page'] for x,y in zip(ordered,ordered[1:])),'page order invalid')
        for x,y in zip(ordered,ordered[1:]):
            l=overlap.review(cache[a,x['page']],cache[a,y['page']],x['rows'],y['rows'])
            links.append({'account':a,'previousPage':x['page'],'currentPage':y['page'],
                'previousSha256':x['sha256'],'currentSha256':y['sha256'],**l})
    # The review queue uses visual scope hints rather than the benchmark's known
    # category/species labels. It never promotes a guess to verified ownership.
    queue=[]
    for (a,n),p in pages.items():
        for row in p['rows']:
            for cell in row['cells']:
                col=cell['col'];y=row['heartY']
                if (a,n,y,col) in used or p['sha256'] in cal_shas:
                    continue
                category=cell.get('expandedCategoryHint') or cell.get('refinedCategory') or (cell.get('categoryHint') or {}).get('label')
                species=cell.get('expandedSpeciesHint') or (cell.get('species') or {}).get('label')
                if cell.get('clipped') is not False:
                    d=variant.unknown('clipped_or_unclear_body')
                elif not category or not species:
                    d=variant.unknown('unverified_category_or_species')
                else:
                    crop=variant.o.body_pixels(cache[a,n],col,y)
                    d=variant.decide(category,species,crop,refs,cat,query_sha=p['sha256'])
                queue.append({'locator':{'account':a,'page':n,'heartY':y,'col':col},
                    'categoryHint':category,'speciesHint':species,'scopeVerified':False,'decision':d})
    predicted=[x for x in samples if x['decision']['candidate'] is not None]
    correct=sum(x['expectedSeries']==x['decision']['candidate']['series'] for x in predicted)
    report={'schema':'strict-roster-evidence-v1','source':'archived_review_only',
        'createdAt':datetime.now(timezone.utc).isoformat(),'automaticInventory':False,
        'evidence':{'priorSha256':hashlib.sha256(prior_raw).hexdigest(),
            'annotationSha256':hashlib.sha256(labels_raw).hexdigest(),
            'catalogSha256':hashlib.sha256(json.dumps(cat,sort_keys=True,separators=(',',':')).encode()).hexdigest()},
        'benchmarkScope':'conditional_on_manually_labeled_category_and_species',
        'inventoryDeduplicated':False,'exactVariantsConfirmed':0,'liveDeviceValidated':False,
        'counts':{'pages':len(pages),'adjacentPairs':len(links),
            'reviewableOverlapPairs':sum(x['status']=='review_contiguous_overlap' for x in links),
            'overlapCellCandidates':sum(r['matchingCells'] for x in links for r in x['rows']),
            'referenceCrops':len(refs),'benchmarkSamples':len(samples),
            'variantCandidates':len(predicted),'correctCandidates':correct,
            'abstentions':len(samples)-len(predicted),
            'accuracyOnPredicted':correct/len(predicted) if predicted else None,
            'coverage':len(predicted)/len(samples) if samples else None,
            'unlabeledReviewCells':len(queue),'unlabeledVariantCandidates':sum(x['decision']['candidate'] is not None for x in queue)},
        'links':links,'samples':samples,'reviewQueue':queue}
    out.mkdir(parents=True,exist_ok=True)
    target=out/'strict-roster-evidence.json'
    # Never overwrite the previous evaluation; use a new output folder.
    with target.open('x',encoding='utf-8',newline='\n') as f:json.dump(report,f,ensure_ascii=False,indent=2)
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser()
    for k in ('source','prior','annotations','output'):p.add_argument(k,type=Path)
    a=p.parse_args()
    print(json.dumps(run(a.source,a.prior,a.annotations,a.output)['counts'],ensure_ascii=False))
