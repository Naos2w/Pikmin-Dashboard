"""Offline v3 refinement, evaluated on separately annotated archived screenshots."""
import argparse, importlib.util, json, hashlib, csv
from pathlib import Path
from datetime import datetime,timezone
from PIL import Image,ImageDraw
def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
r=module('refine','roster-refinement.py')
old=module('old','recognition-benchmark.py')
m=old.m
def run(root,prior,annotations,holdout,out):
    data=json.loads(prior.read_text(encoding='utf-8'))
    labels=json.loads(annotations.read_text(encoding='utf-8'))
    hold=json.loads(holdout.read_text(encoding='utf-8'))
    assert data['schema']=='roster-feature-review-v1' and data['automaticInventory'] is False
    assert hold['schema']=='refinement-holdout-v1' and all(q['account'] in ('c1','c2') for q in hold['rows'])
    oldkeys={(q['account'],q['page']) for q in labels['variantBenchmark']}
    assert not any((q['account'],q['page']) in oldkeys for q in hold['rows']),'Holdout must use different pages'
    assert all(q['account']=='main' for q in labels['calibration'])
    pages={(a,p['page']):p for a,d in data['accounts'].items() for p in d['pages']}
    cache={}
    def img(a,p):
        key=(a,p)
        if key not in cache:
            source=root/(a+'-decor-roster')/pages[key]['file']
            if hashlib.sha256(source.read_bytes()).hexdigest()!=pages[key]['sha256']:raise ValueError('Evidence changed: '+str(key))
            with Image.open(source) as im:cache[key]=im.convert('RGB').resize((m.WIDTH,m.HEIGHT),Image.Resampling.BOX)
        return cache[key]
    templates=[]
    for q in labels['calibration']:
        p=pages[(q['account'],q['page'])];c=old.nearest(p,q['heartY'],q['col'])
        if not c:continue
        row=min(p['rows'],key=lambda x:abs(x['heartY']-q['heartY']))
        mask=old.mask_icon(img(q['account'],q['page']),q['col'],row['heartY'])
        if mask:templates.append((q['category'],mask))
    def category(a,p,row,c):
        if c.get('categoryHint'):return c['categoryHint']['label']
        # Only suggest a category when the icon itself is visible; body clipping need not
        # prevent reading a separate, fully visible icon.
        masks=[old.mask_icon(img(a,p['page']),c['col'],row['heartY'],dy) for dy in (-3,0,3)]
        if not any(masks):return None
        scores={}
        for label,t in templates:scores[label]=max(scores.get(label,0),max(old.iou(t,z) for z in masks))
        ranked=sorted(scores.items(),key=lambda x:x[1],reverse=True)
        if len(ranked)<2:return None
        label,score=ranked[0]
        return label if score>=.78 and score-ranked[1][1]>=.16 else None
    observations=0;roadside=0;local=0;variant=0;old_count=0;new_links=0;old_links=0
    for a,d in data['accounts'].items():
        for p in d['pages']:
            im=img(a,p['page'])
            for row in p['rows']:
                y=row['heartY']//2
                for c in row['cells']:
                    observations+=1
                    prior_hint=c.get('variantHint');old_count+=prior_hint is not None
                    c['refinedCategory']=category(a,p,row,c)
                    if c['refinedCategory']!='roadside':continue
                    roadside+=1;x=m.CENTERS[c['col']-1]
                    # The sticker-bearing body is a smaller region than the full cell. Skip
                    # clipped bodies and the extreme right overlay zone if obscured.
                    if y-138<326 or y-60>1250:continue
                    crop=im.crop((x-36,y-138,x+36,y-60))
                    h=r.detect_sticker(crop)
                    if h:
                        local+=1;c['localStickerHint']=h
                        c['refinedVariantHint']=h
                    elif prior_hint and prior_hint.get('label')=='coin' and prior_hint.get('distance',1)<=.15 and prior_hint.get('margin',0)>=.05:
                        # No inference from absence of sticker; only independent strong coin reference.
                        c['refinedVariantHint']={**prior_hint,'status':'coin_reference_suggestion_only'}
                    if c.get('refinedVariantHint'):variant+=1
        previous=None
        d['refinedAdjacentReview']=[]
        for p in d['pages']:
            if previous is not None:
                link=r.align_pages(img(a,previous['page']),img(a,p['page']),previous['rows'],p['rows'])
                link.update({'previousPage':previous['page'],'currentPage':p['page'],'captureGate':r.capture_gate(link)})
                d['refinedAdjacentReview'].append(link)
            previous=p
        old_links+=sum(x['status']=='review_overlap' for x in d['adjacentReview'])
        new_links+=sum(x['status']=='review_overlap' for x in d['refinedAdjacentReview'])
        print(a,'overlap previous/refined',sum(x['status']=='review_overlap' for x in d['adjacentReview']),sum(x['status']=='review_overlap' for x in d['refinedAdjacentReview']),flush=True)
    samples=[]
    for q in hold['rows']:
        p=pages[(q['account'],q['page'])];c=old.nearest(p,q['heartY'],q['col'])
        samples.append({'locator':{k:q[k] for k in ('account','page','heartY','col')},'expected':q['variant'],'previous':(c.get('variantHint') or {}).get('label') if c else None,'refined':(c.get('refinedVariantHint') or {}).get('label') if c else None})
    def metric(field):
        labeled=len(samples);pred=sum(x[field] is not None for x in samples);correct=sum(x[field]==x['expected'] for x in samples)
        return {'labeled':labeled,'predicted':pred,'correct':correct,'accuracyOnPredicted':round(correct/pred,4) if pred else None,'coverage':round(pred/labeled,4) if labeled else None}
    out.mkdir(parents=True,exist_ok=True)
    report={'schema':'recognition-refinement-v1','source':'archived','automaticInventory':False,'createdAt':datetime.now(timezone.utc).isoformat(),'evidenceDigest':hashlib.sha256(json.dumps([(a,p['page'],p['sha256']) for a in ('main','c1','c2') for p in data['accounts'][a]['pages']],separators=(',',':')).encode()).hexdigest(),'counts':{'pages':len(pages),'observations':observations,'roadsideCategoryHints':roadside,'localStickerHints':local,'previousVariantHints':old_count,'refinedVariantHints':variant,'adjacentPairs':sum(len(a['refinedAdjacentReview']) for a in data['accounts'].values()),'previousOverlapSuggested':old_links,'refinedOverlapSuggested':new_links},'holdout':{'sampleCount':len(samples),'previous':metric('previous'),'refined':metric('refined'),'accounts':['c1','c2'],'scope':'ordinary_roadside_different_pages'},'inventoryDeduplicated':False}
    gates=[x['captureGate'] for a in data['accounts'].values() for x in a['refinedAdjacentReview']]
    report['captureGate']={k:gates.count(k) for k in ('no_progress','retry_smaller_scroll','review_partial_overlap','review_contiguous_overlap')}
    report['captureGate']['recommendedScrollHalfPx']=267
    report['captureGate']['requiredSharedRows']=2
    # This report contains aggregate diagnostics, not unique individuals.
    data['refinement']=report;data['refinementSamples']=samples
    def save(path,x):
        tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(x,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(path)
    save(out/'refinement-full.json',data);save(out/'refinement-summary.json',report)
    # Retain both alternative predictions and link review evidence; never overwrite v2.
    with (out/'roadside-review.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['account','page','heartY','column','sha256','previous','refined','verified_variant'])
        for a,d in data['accounts'].items():
            for p in d['pages']:
                for row in p['rows']:
                    for c in row['cells']:
                        if c.get('refinedCategory')=='roadside':
                            w.writerow([a,p['page'],row['heartY'],c['col'],p['sha256'],(c.get('variantHint') or {}).get('label',''),(c.get('refinedVariantHint') or {}).get('label',''),''])
    links=[]
    for a,d in data['accounts'].items():
        for link in d['refinedAdjacentReview']:
            for row in link['rows']:links.append((a,link,row))
    for start in range(0,len(links),12):
        subset=links[start:start+12];sheet=Image.new('RGB',(1200,100*len(subset)), 'white');draw=ImageDraw.Draw(sheet)
        for i,(a,link,row) in enumerate(subset):
            y=i*100;draw.text((4,y+2),f"{a} p{link['previousPage']:02} -> p{link['currentPage']:02} / {row['matchingCells']} cells / {row['score']}",fill='black')
            for j,(page,yy) in enumerate([(link['previousPage'],row['previousHeartY']//2),(link['currentPage'],row['currentHeartY']//2)]):
                z=img(a,page).crop((35,yy-40,607,yy+40));sheet.paste(z,(j*600+5,y+18))
        sheet.save(out/f'overlap-review-{start//12+1:02}.jpg',quality=93)
    print(json.dumps(report),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for key in ('source','prior','annotations','holdout','output'):p.add_argument(key,type=Path)
    a=p.parse_args();run(a.source,a.prior,a.annotations,a.holdout,a.output)
