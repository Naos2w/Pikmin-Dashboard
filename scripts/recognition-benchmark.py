"""Private calibration / independently annotated benchmark for roster features."""
import argparse, csv, hashlib, importlib.util, json, statistics
from datetime import datetime, timezone
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

spec=importlib.util.spec_from_file_location('recognize',Path(__file__).with_name('recognize-roster.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def mask_icon(im,col,y,shift=0):
    c=m.CENTERS[col-1];y=round(y/2)+shift
    if y-153<326 or y-83>1250:return None
    crop=im.crop((c+14,y-153,c+64,y-83))
    # The game's category pictogram is a pale yellow/green shape to the right of the model.
    out=Image.new('1',crop.size)
    out.putdata([255 if r>=195 and g>=192 and b<=218 and abs(r-g)<70 and min(r,g)-b>=27 else 0 for r,g,b in crop.getdata()])
    if out.histogram()[255]<180:return None
    return out
def iou(a,b):
    if a is None or b is None:return 0
    union=ImageChops.logical_or(a,b).histogram()[255]
    return ImageChops.logical_and(a,b).histogram()[255]/union if union else 0
def body_reference(im,col,y,dx=0,dy=0):
    c=m.CENTERS[col-1]+dx;y=round(y/2)+dy
    if y-134<326 or y-63>1250:return None
    z=im.crop((c-36,y-134,c+36,y-63)).resize((36,36),Image.Resampling.BOX)
    # Reduce impact of the fixed pale category glyph/background, while preserving sticker and coin color.
    rgb=[]
    for r,g,b in z.getdata():
        if min(r,g,b)>235 or (r>=195 and g>=192 and b<=218 and abs(r-g)<70 and min(r,g)-b>=27):
            rgb.append((255,255,255))
        else:rgb.append((r,g,b))
    return rgb
def reference_distance(a,b):
    if a is None or b is None:return 1
    ink=0;err=0
    for x,y in zip(a,b):
        if min(x)>240 and min(y)>240:continue
        ink+=1;err+=sum(abs(u-v) for u,v in zip(x,y))/765
    return err/ink if ink>=100 else 1

def load_half(root,a,p):
    with Image.open(root/(a+'-decor-roster')/f'{p:02}.png') as im:
        return im.convert('RGB').resize((m.WIDTH,m.HEIGHT),Image.Resampling.BOX)
def nearest(page,y,col):
    if not page['rows']:return None
    r=min(page['rows'],key=lambda r:abs(r['heartY']-y))
    if abs(r['heartY']-y)>12:return None
    return next((c for c in r['cells'] if c['col']==col),None)
def metrics(rows,key):
    known=[r for r in rows if r['expected'].get(key) is not None]
    predicted=[r for r in known if r['predicted'].get(key) is not None]
    correct=sum(r['expected'][key]==r['predicted'][key] for r in predicted)
    return {'labeled':len(known),'predicted':len(predicted),'correct':correct,'accuracyOnPredicted':round(correct/len(predicted),4) if predicted else None,'coverage':round(len(predicted)/len(known),4) if known else None}

def run(root,features,annotations,output):
    data=json.loads(features.read_text(encoding='utf-8'));labels=json.loads(annotations.read_text(encoding='utf-8'))
    pages={(a,p['page']):p for a,d in data['accounts'].items() for p in d['pages']}
    if data.get('schema')!='roster-feature-review-v1' or data.get('automaticInventory') is not False or labels.get('schema')!='roster-review-annotations-v1':raise ValueError('Unsupported review schema')
    if any(q['account']!='main' for k in ('calibration','variantCalibration') for q in labels.get(k,[])):raise ValueError('Calibration must use only main account')
    if any(q['account'] not in ('c1','c2') for k in ('benchmark','variantBenchmark') for q in labels.get(k,[])):raise ValueError('Benchmark must use independent accounts')
    cache={}
    def img(a,p):
        if (a,p) not in cache:
            source=root/(a+'-decor-roster')/f'{p:02}.png'
            if hashlib.sha256(source.read_bytes()).hexdigest()!=pages[(a,p)]['sha256']:raise ValueError('Source evidence changed: '+a+'/'+str(p))
            cache[(a,p)]=load_half(root,a,p)
        return cache[(a,p)]
    templates=[]
    for q in labels['calibration']:
        c=nearest(pages[(q['account'],q['page'])],q['heartY'],q['col'])
        if c is None:continue
        r=min(pages[(q['account'],q['page'])]['rows'],key=lambda r:abs(r['heartY']-q['heartY']))
        z=mask_icon(img(q['account'],q['page']),q['col'],r['heartY'])
        if z is not None:templates.append((q['category'],z))
    variant_templates=[]
    for q in labels.get('variantCalibration',[]):
        p=pages[(q['account'],q['page'])];c=nearest(p,q['heartY'],q['col'])
        if c is None or c['clipped']:continue
        r=min(p['rows'],key=lambda r:abs(r['heartY']-q['heartY']))
        z=body_reference(img(q['account'],q['page']),q['col'],r['heartY'])
        if z is not None:variant_templates.append((q['species'],q['variant'],z))
    def category(a,p,r,c):
        if c['clipped']:return None
        scores={}
        masks=[mask_icon(img(a,p['page']),c['col'],r['heartY'],dy) for dy in (-3,0,3)]
        for label,t in templates:
            best=max(iou(t,z) for z in masks)
            scores[label]=max(best,scores.get(label,0))
        ranked=sorted(scores.items(),key=lambda x:x[1],reverse=True)
        if not ranked:return None
        label,score=ranked[0];runner=ranked[1][1] if len(ranked)>1 else 0
        return {'label':label,'similarity':round(score,3),'margin':round(score-runner,3),'status':'visual_hint_not_confirmed'} if score>=.73 and score-runner>=.13 else None
    def variant(a,p,r,c):
        if c['clipped'] or (c.get('categoryHint') or {}).get('label')!='roadside':return None
        sp=(c.get('species') or {}).get('label')
        candidates=[(v,z) for s,v,z in variant_templates if s==sp]
        classes={v for v,_ in candidates}
        if len(classes)<2:return None
        queries=[body_reference(img(a,p['page']),c['col'],r['heartY'],dx,dy) for dx,dy in ((0,0),(-3,0),(3,0),(0,-3),(0,3))]
        scores={}
        for v,z in candidates:
            e=min(reference_distance(q,z) for q in queries)
            scores[v]=min(scores.get(v,1),e)
        ranked=sorted(scores.items(),key=lambda x:x[1]);label,e=ranked[0];margin=ranked[1][1]-e
        if e>.23 or margin<.025:return None
        return {'label':label,'distance':round(e,3),'margin':round(margin,3),'referenceClasses':sorted(classes),'status':'roadside_reference_suggestion_only'}
    for a,d in data['accounts'].items():
        for p in d['pages']:
            for r in p['rows']:
                for c in r['cells']:
                    c['categoryHint']=category(a,p,r,c)
                    c['variantHint']=variant(a,p,r,c)
    samples=[]
    for q in labels['benchmark']:
        p=pages[(q['account'],q['page'])];c=nearest(p,q['heartY'],q['col'])
        predicted={'located':bool(c),'heartCount':len(c['hearts']) if c else None,'goldVisible':None,'favorite':None,'species':None,'category':None}
        if c:
            predicted['goldVisible']=any(h in ('gold','mixed_gold_red','partial_gold') for h in c['hearts'])
            predicted['favorite']=True if c['favorite']=='star_candidate' else None
            predicted['species']=(c['species'] or {}).get('label')
            predicted['category']=(c['categoryHint'] or {}).get('label')
        samples.append({'locator':{k:q[k] for k in ('account','page','heartY','col')},'expected':{k:v for k,v in q.items() if k not in ('account','page','heartY','col')},'predicted':predicted})
    variant_samples=[]
    for q in labels.get('variantBenchmark',[]):
        p=pages[(q['account'],q['page'])];c=nearest(p,q['heartY'],q['col'])
        variant_samples.append({'locator':{k:q[k] for k in ('account','page','heartY','col')},'expected':{'variant':q['variant']},'predicted':{'variant':(c.get('variantHint') or {}).get('label') if c else None}})
    cells=[c for a in data['accounts'].values() for p in a['pages'] for r in p['rows'] for c in r['cells']]
    links=[p for a in data['accounts'].values() for p in a['adjacentReview']]
    counts={'pages':len(pages),'cellObservations':len(cells),'clipped':sum(c['clipped'] for c in cells),'speciesHints':sum(c['species'] is not None for c in cells),'favoritePositiveHints':sum(c['favorite']=='star_candidate' for c in cells),'categoryHints':sum(c['categoryHint'] is not None for c in cells),'variantHints':sum(c['variantHint'] is not None for c in cells),'adjacentPairs':len(links),'overlapSuggested':sum(x['status']=='review_overlap' for x in links)}
    benchmark={k:metrics(samples,k) for k in ('located','heartCount','goldVisible','favorite','species','category')}
    benchmark['roadsideVariant']=metrics(variant_samples,'variant')
    data['variantBenchmark']={'samples':variant_samples,'templates':len(variant_templates),'scope':'ordinary roadside only; rare coin not validated'}
    data['benchmark']={'sampleCount':len(samples),'metrics':benchmark,'samples':samples,'calibrationTemplates':len(templates),'calibrationAccounts':['main'],'evaluationAccounts':['c1','c2'],'notes':'Manual visual labels from separate pages/accounts; labels are screenshot observations, not unique individuals. Not a representative accuracy estimate for all decorations.'}
    data['summary']=counts
    # All candidates remain review-only. Exact series is never inferred by category matching.
    for a in data['accounts'].values():
        for p in a['pages']:
            for r in p['rows']:
                for c in r['cells']:
                    c['reviewReasons']=['exact_variant_unverified','persistent_identity_unverified']+(['clipped'] if c['clipped'] else [])+(['species_unknown'] if c['species'] is None else [])+(['category_unknown'] if c['categoryHint'] is None else [])+(['favorite_not_confirmed'] if c['favorite']=='unknown' else [])
    output.mkdir(parents=True,exist_ok=True)
    f=output/'recognition-benchmark.json';tmp=f.with_suffix('.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(f)
    summary={'schema':'recognition-summary-v1','source':'archived','automaticInventory':False,'counts':counts,'benchmark':benchmark,'sampleCount':len(samples),'calibrationTemplates':len(templates),'variantTemplates':len(variant_templates),'variantSampleCount':len(variant_samples),'calibrationAccounts':['main'],'evaluationAccounts':['c1','c2']}
    summary['createdAt']=datetime.now(timezone.utc).isoformat()
    summary['evidenceDigest']=hashlib.sha256(json.dumps([(a,p['page'],p['sha256']) for a in ('main','c1','c2') for p in data['accounts'][a]['pages']],separators=(',',':')).encode()).hexdigest()
    summary['scope']='visual_suggestions_only'
    summary['accounts']={}
    queue=[]
    for account,a in data['accounts'].items():
        cc=[(p,r,c) for p in a['pages'] for r in p['rows'] for c in r['cells']]
        summary['accounts'][account]={'pages':len(a['pages']),'observations':len(cc),'clipped':sum(c['clipped'] for p,r,c in cc),'speciesHints':sum(c['species'] is not None for p,r,c in cc),'categoryHints':sum(c['categoryHint'] is not None for p,r,c in cc),'variantHints':sum(c['variantHint'] is not None for p,r,c in cc)}
        for p,r,c in cc:
            locator=f"{account}-p{p['page']:02}-y{r['heartY']}-c{c['col']}"
            queue.append({'locator':locator,'account':account,'page':p['page'],'sha256':p['sha256'],'box':','.join(map(str,c['box'])),'clipped':c['clipped'],'heart_hint':'|'.join(c['hearts']),'favorite_hint':c['favorite'],'species_hint':(c['species'] or {}).get('label',''),'category_hint':(c['categoryHint'] or {}).get('label',''),'variant_hint':(c['variantHint'] or {}).get('label',''),'review_reasons':'|'.join(c['reviewReasons']),'verified_species':'','verified_category':'','verified_variant':'','verified_favorite':'','verified_hearts':'','reviewer_note':''})
    # A reviewer may annotate this CSV; it is not an inventory ledger and never writes game data.
    queue.sort(key=lambda r:(not r['clipped'],bool(r['species_hint']),bool(r['category_hint']),r['locator']))
    q=output/'review-queue.csv';tmp=q.with_suffix('.tmp')
    with tmp.open('w',encoding='utf-8-sig',newline='') as handle:
        writer=csv.DictWriter(handle,fieldnames=list(queue[0]));writer.writeheader();writer.writerows(queue)
    tmp.replace(q)
    f=output/'summary.json';tmp=f.with_suffix('.tmp');tmp.write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(f)
    print(json.dumps(summary))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('features',type=Path);p.add_argument('annotations',type=Path);p.add_argument('output',type=Path);a=p.parse_args();run(a.source,a.features,a.annotations,a.output)
