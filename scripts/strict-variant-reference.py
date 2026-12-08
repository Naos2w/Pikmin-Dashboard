"""Catalog-complete visual variant candidates, never confirmed ownership.

A family hint or missing rare reference cannot be promoted to an exact ordinary
or rare variant. Use independent manually reviewed, visible-worn reference crops.
All scores are uncalibrated diagnostic distances, not probabilities.
"""
import importlib.util
import json
import subprocess
from pathlib import Path
from PIL import Image

spec = importlib.util.spec_from_file_location('ordinary', Path(__file__).with_name('ordinary-reference.py'))
o = importlib.util.module_from_spec(spec)
spec.loader.exec_module(o)
POLICY='strict-variant-reference-v1'

def catalog():
    url=(Path(__file__).resolve().parent.parent/'src'/'decor-catalog.mjs').as_uri()
    script='import {CATALOG} from '+json.dumps(url)+';console.log(JSON.stringify(CATALOG));'
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',script],encoding='utf-8',timeout=15))

def unknown(reason, **extra):
    return {'policy':POLICY,'status':'needs_review','reason':reason,'candidate':None,
        'rareStatus':'unverified','exactVariantVerified':False,**extra}

def feature(crop):
    if crop is None or crop.size!=(86,53):
        return None
    z=crop.convert('RGB')
    shape=o.features(z)
    if shape is None or shape['ink']<.10 or shape['ink']>.80:
        return None
    # An independently scored local RGB thumbnail retains spatial color detail,
    # rather than a global histogram alone. Background/pale category icon excluded.
    rgb=[]
    for r,g,b in z.resize((32,20),Image.Resampling.BOX).getdata():
        rgb.append((255,255,255) if min(r,g,b)>235 or o.pale_badge(r,g,b) else (r,g,b))
    return {'shape':shape,'appearance':rgb}

def appearance_distance(a,b):
    pairs=[(x,y) for x,y in zip(a['appearance'],b['appearance'])
        if min(x)<240 or min(y)<240]
    if len(pairs)<45:
        return 1.
    return sum(sum(abs(v-w) for v,w in zip(x,y))/765 for x,y in pairs)/len(pairs)

def valid_sha(s):
    return isinstance(s,str) and len(s)==64 and all(c in '0123456789abcdef' for c in s)

def decide(category,species,crop,refs,rows,*,query_sha):
    if not valid_sha(query_sha):
        raise ValueError('query source hash required')
    classes={x['series']:x['kind'] for x in rows if x['category']==category and x['species']==species}
    if not classes:
        return unknown('unknown_catalog_scope')
    if len(classes)<2:
        # No competing series to distinguish; do not equate category with worn decor.
        return unknown('no_competing_variant_reference')
    query=feature(crop)
    if query is None:
        return unknown('clipped_or_unclear_body')
    grouped={k:[] for k in classes}
    seen={}
    for ref in refs:
        if ref.get('category')!=category or ref.get('species')!=species:
            continue
        series=ref.get('series')
        if series not in grouped:
            return unknown('reference_not_in_catalog')
        if ref.get('account')!='main' or ref.get('wornVerified') is not True or ref.get('feature') is None:
            continue
        sha=ref.get('sourceSha256')
        if not valid_sha(sha) or sha==query_sha:
            continue
        # Same screenshot cannot inflate class support. A source may show
        # several distinct classes, but duplicate visual crops cannot be relabeled.
        f=ref['feature']
        key=json.dumps(f,sort_keys=True,separators=(',',':'))
        if key in seen:
            if seen[key]!=series:
                return unknown('conflicting_reference_labels')
            continue  # identical feature crops cannot inflate independent support
        seen[key]=series
        grouped[series].append(ref)
    support={k:len({x['sourceSha256'] for x in v}) for k,v in grouped.items()}
    missing=sorted(k for k,v in support.items() if v<2)
    if missing:
        return unknown('incomplete_competing_references',missingSeries=missing,referenceSupport=support)
    scores=[]
    joint_support={}
    for series,items in grouped.items():
        # Use second-best distance from distinct screenshots, not a single lucky
        # match. Both independent channels must agree on the same winning class.
        per_source={}
        for item in items:
            f=item['feature']
            pair=(o.distance(query['shape'],f['shape']),appearance_distance(query,f))
            old=per_source.get(item['sourceSha256'])
            if old is None or sum(pair)<sum(old):
                per_source[item['sourceSha256']]=pair
        ds=sorted(x[0] for x in per_source.values())[1]
        da=sorted(x[1] for x in per_source.values())[1]
        joint_support[series]=sum(1 for s,a in per_source.values() if s<=.18 and a<=.20)
        scores.append((series,ds,da))
    shape=sorted(scores,key=lambda x:x[1])
    appearance=sorted(scores,key=lambda x:x[2])
    if shape[0][0]!=appearance[0][0]:
        return unknown('feature_disagreement',referenceSupport=support)
    series,ds,da=shape[0]
    sm=shape[1][1]-ds
    am=appearance[1][2]-da
    if ds>.18 or da>.20 or sm<.035 or am<.04 or joint_support[series]<2:
        return unknown('ambiguous_or_distant_reference',referenceSupport=support)
    kind=classes[series]
    return {'policy':POLICY,'status':'exact_variant_candidate_for_review','reason':None,
        'candidate':{'category':category,'species':species,'series':series,'kind':kind},
        'rareStatus':'rare_candidate' if kind=='rare' else 'nonrare_candidate',
        'exactVariantVerified':False,'referenceSupport':support,
        'distances':{'shape':round(ds,4),'appearance':round(da,4),
            'shapeMargin':round(sm,4),'appearanceMargin':round(am,4)}}
