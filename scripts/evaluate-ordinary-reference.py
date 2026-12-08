"""Evaluate v4 on saved screenshots and manually annotated independent accounts."""
import argparse, importlib.util, json, hashlib, csv
from pathlib import Path
from datetime import datetime,timezone
from PIL import Image
def load(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
o=load('ordinary','ordinary-reference.py')
old=load('benchmark','recognition-benchmark.py')
m=old.m
def metric(items,key):
    n=len(items);pred=sum(x[key] is not None for x in items);correct=sum(x[key]==x['expected'] for x in items)
    return {'labeled':n,'predicted':pred,'correct':correct,'accuracyOnPredicted':round(correct/pred,4) if pred else None,'coverage':round(pred/n,4) if n else None}
def run(root,prior,base_labels,annotations,out):
    data=json.loads(prior.read_text(encoding='utf-8'))
    labels=json.loads(annotations.read_text(encoding='utf-8'))
    old_labels=json.loads(base_labels.read_text(encoding='utf-8'))
    if data['schema']!='roster-feature-review-v1' or data['automaticInventory'] is not False or labels['schema']!='ordinary-reference-labels-v1':raise ValueError('Invalid evidence')
    if any(q['account']!='main' for q in labels['training']) or any(q['account'] not in ('c1','c2') for key in ('benchmark','hearts','species') for q in labels[key]):raise ValueError('Calibration/evaluation accounts must be separate')
    pages={(a,p['page']):p for a,d in data['accounts'].items() for p in d['pages']}
    cache={}
    def img(a,p):
        key=(a,p)
        if key not in cache:
            source=root/(a+'-decor-roster')/pages[key]['file']
            if hashlib.sha256(source.read_bytes()).hexdigest()!=pages[key]['sha256']:raise ValueError('Evidence changed')
            with Image.open(source) as z:cache[key]=z.convert('RGB').resize((640,1386),Image.Resampling.BOX)
        return cache[key]
    def lookup(q):
        p=pages[(q['account'],q['page'])]
        row=min(p['rows'],key=lambda x:abs(x['heartY']-q['heartY']),default=None)
        if row is None or abs(row['heartY']-q['heartY'])>12:return None,None
        return row,next((c for c in row['cells'] if c['col']==q['col']),None)
    category_templates=[]
    for q in old_labels['calibration']+labels['training']:
        row,c=lookup(q)
        if not c:continue
        z=old.mask_icon(img(q['account'],q['page']),q['col'],row['heartY'])
        if z:category_templates.append((q['category'],z))
    templates=[]
    for q in labels['training']:
        row,c=lookup(q)
        if c is None:continue
        feat=o.features(o.body_pixels(img(q['account'],q['page']),q['col'],row['heartY']))
        if feat:templates.append({**q,'feature':feat})
    # Heart silhouette templates from existing red-heart calibration; only filled solid red shapes.
    heart_templates=[]
    for p in data['accounts']['main']['pages'][:3]:
        im=img('main',p['page'])
        for row in p['rows']:
            for c in row['cells']:
                hs=c['hearts']
                if len(hs)==4 and all(h=='red' for h in hs):
                    x=m.CENTERS[c['col']-1]-(len(hs)-1)/2*21.2
                    t=o.colored_heart_mask(im,x,row['heartY']/2)
                    if 80<=t.histogram()[255]<=200:heart_templates.append(t)
    heart_templates=heart_templates[:24]
    def category(im,y,col,prior_category):
        if prior_category not in (None,'convenience','forest','bakery'):return prior_category
        masks=[old.mask_icon(im,col,y,dy) for dy in (-3,0,3)]
        scores={}
        for label,t in category_templates:scores[label]=max(scores.get(label,0),max(old.iou(t,z) for z in masks))
        ranked=sorted(scores.items(),key=lambda x:x[1],reverse=True)
        if len(ranked)>=2 and ranked[0][1]>=.74 and ranked[0][1]-ranked[1][1]>=.12:return ranked[0][0]
        return prior_category
    cells={}
    count=0;ordinary=0;white=0;gray=0
    for a,d in data['accounts'].items():
        for p in d['pages']:
            im=img(a,p['page'])
            for row in p['rows']:
                y=row['heartY']
                for c in row['cells']:
                    col=c['col'];count+=1
                    sp=(c.get('species') or {}).get('label')
                    v=o.white_eye_hint(im,col,y)
                    if v:white+=1
                    c['whiteEyeHint']=v
                    c['expandedSpeciesHint']=v['label'] if v else sp
                    cat=category(im,y,col,c.get('refinedCategory'))
                    c['expandedCategoryHint']=cat
                    # Family distinction only; rare status remains unverified.
                    c['ordinaryFamilyHint']=o.accessory_hint(cat,o.features(o.body_pixels(im,col,y)),templates,c['expandedSpeciesHint'])
                    if c['ordinaryFamilyHint']:ordinary+=1
                    cells[(a,p['page'],y,col)]=c
                # Recovery of a missed gray heart is an independent candidate, not a newly confirmed cell.
                row['grayOnlyCandidates']=[]
                existing={c['col'] for c in row['cells']}
                if len(existing)>=3 and y//2+38<=1250:
                    for col in range(1,6):
                        if col in existing:continue
                        h=o.gray_only_heart(im,col,y,heart_templates)
                        if h:
                            row['grayOnlyCandidates'].append({'col':col,**h})
                            gray+=1
    def evaluate(key,expected,old_fn,new_fn):
        items=[]
        for q in labels[key]:
            row,c=lookup(q);items.append({'locator':{k:q[k] for k in ('account','page','heartY','col')},'expected':q[expected],'previous':old_fn(row,c,q),'expanded':new_fn(row,c,q)})
        return items
    family=evaluate('benchmark','series',lambda row,c,q:None,lambda row,c,q:(c.get('ordinaryFamilyHint') or {}).get('label') if c and c.get('expandedCategoryHint')==q['category'] else None)
    # A predicted family of a wrong category counts as an error (not an abstention).
    for item,q in zip(family,labels['benchmark']):
        row,c=lookup(q)
        if c and c.get('ordinaryFamilyHint'):item['expanded']=c['ordinaryFamilyHint']['label']
    species=evaluate('species','species',lambda row,c,q:(c.get('species') or {}).get('label') if c else None,lambda row,c,q:c.get('expandedSpeciesHint') if c else None)
    hearts=evaluate('hearts','heartCount',lambda row,c,q:len(c['hearts']) if c else None,lambda row,c,q:len(c['hearts']) if c else (1 if row and any(g['col']==q['col'] for g in row['grayOnlyCandidates']) else None))
    # Re-run the frozen first-round species benchmark as a separate regression check.
    regression=[]
    for q in data.get('benchmark',{}).get('samples',[]):
        expected=q.get('expected',{}).get('species')
        if expected is None:continue
        row,c=lookup(q['locator'])
        regression.append({'expected':expected,'previous':q.get('predicted',{}).get('species'),'expanded':c.get('expandedSpeciesHint') if c else None})
    per_category={}
    for category_id in sorted({q['category'] for q in labels['benchmark']}):
        selected=[x for x,q in zip(family,labels['benchmark']) if q['category']==category_id]
        per_category[category_id]={'samples':len(selected),'result':metric(selected,'expanded')}
    # Explicitly withhold weak experimental categories from the primary review queue.
    # This is a post-evaluation safety decision, NOT a fresh holdout accuracy claim.
    withheld={'forest'}
    family_counts={}
    for a,d in data['accounts'].items():
        for p in d['pages']:
            for row in p['rows']:
                for c in row['cells']:
                    h=c.get('ordinaryFamilyHint')
                    if h:
                        cat=c['expandedCategoryHint']
                        family_counts[cat]=family_counts.get(cat,0)+1
                        h['reviewTier']='experimental_withheld' if cat in withheld else 'review_only'
    counts={'pages':len(pages),'observations':count,'ordinaryFamilyHints':ordinary,'reviewFamilyHints':sum(n for k,n in family_counts.items() if k not in withheld),'withheldFamilyHints':sum(n for k,n in family_counts.items() if k in withheld),'whiteEyeHints':white,'grayOnlyCandidates':gray,'templateCount':len(templates),'categoryTemplateCount':len(category_templates),'heartTemplateCount':len(heart_templates)}
    report={'schema':'ordinary-reference-summary-v1','source':'archived','automaticInventory':False,'createdAt':datetime.now(timezone.utc).isoformat(),'evidenceDigest':hashlib.sha256(json.dumps([(a,p['page'],p['sha256']) for a in ('main','c1','c2') for p in data['accounts'][a]['pages']],separators=(',',':')).encode()).hexdigest(),'counts':counts,'evaluation':{'family':metric(family,'expanded'),'familyByCategory':per_category,'species':{'previous':metric(species,'previous'),'expanded':metric(species,'expanded')},'hearts':{'previous':metric(hearts,'previous'),'expanded':metric(hearts,'expanded')},'speciesRegression':{'previous':metric(regression,'previous'),'expanded':metric(regression,'expanded')}},'withheldCategories':['forest'],'familyHintCounts':family_counts,'scope':'ordinary_family_only_rare_unverified','calibrationAccounts':['main'],'evaluationAccounts':['c1','c2']}
    out.mkdir(parents=True,exist_ok=True)
    def save(path,x):
        temp=path.with_suffix('.tmp');temp.write_text(json.dumps(x,ensure_ascii=False,indent=2),encoding='utf-8');temp.replace(path)
    save(out/'ordinary-summary.json',report)
    data['ordinaryReference']=report;data['ordinaryReferenceSamples']={'family':family,'species':species,'hearts':hearts,'speciesRegression':regression}
    save(out/'ordinary-reference-full.json',data)
    with (out/'ordinary-reference-review.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['account','page','heartY','column','sha256','category_hint','family_hint','review_tier','rare_status','species_hint','verified_family','verified_species'])
        for a,d in data['accounts'].items():
            for p in d['pages']:
                for row in p['rows']:
                    for c in row['cells']:
                        if c.get('ordinaryFamilyHint') or c.get('whiteEyeHint'):
                            h=c.get('ordinaryFamilyHint') or {}
                            w.writerow([a,p['page'],row['heartY'],c['col'],p['sha256'],c.get('expandedCategoryHint'),h.get('label'),h.get('reviewTier'),'unverified',c.get('expandedSpeciesHint'),'',''])
    print(json.dumps(report),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for k in ('source','prior','base_labels','annotations','output'):p.add_argument(k,type=Path)
    a=p.parse_args();run(a.source,a.prior,a.base_labels,a.annotations,a.output)
