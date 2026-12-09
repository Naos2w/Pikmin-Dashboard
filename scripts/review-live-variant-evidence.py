"""Replay manually reviewed live detail roundtrips into a strict variant bank.

A native assigned-family label is not a worn or exact-variant label.
Only explicitly reviewed MAIN samples with matching native scope and visible
worn evidence may enter the visual bank. No device input, inventory writes,
automatic release, or claim that a reference ID proves individual identity.
"""
import argparse
import importlib.util
import json
from collections import defaultdict
from pathlib import Path
import re

spec=importlib.util.spec_from_file_location('detail_step',Path(__file__).with_name('live-decor-detail-step.py'))
s=importlib.util.module_from_spec(spec);spec.loader.exec_module(s)
r=s.r
v=r.v
ROOT=r.ROOT
POLICY='live-variant-evidence-v1'
CATEGORIES=('restaurant','cafe','sweet','roadside')

def require(ok,message):
    if not ok:raise ValueError(message)

def read(path):
    require(path.is_file() and not path.is_symlink(),'Missing or unsafe report')
    raw=path.read_bytes()
    return json.loads(raw),r.digest(raw)

def catalog_scope(rows,category,species):
    return {x['series']:x['kind'] for x in rows if x['category']==category and x['species']==species}

def model_crop(im,category,locator,card):
    x=r.d.CENTERS[locator[1]-1];y=card['nameY']
    # Chef hats lie above the legacy lower-body crop. Other categories
    # retain the existing diagnostic crop until independently calibrated.
    if category=='restaurant':
        if y-126<145 or y-73>1250:return None
        return im.crop((x-43,y-126,x+43,y-73)).convert('RGB')
    return v.o.body_pixels(im,locator[1],2*(y+29))

def load_roundtrip(root,item,anchors,bank,rows,anchor_sha,bank_sha):
    job=item.get('beforeJob')
    require(isinstance(job,str) and re.fullmatch(r'local-[a-f0-9-]{36}',job),'Invalid roundtrip job')
    q,sha=read(root/job/'detail-step-result.json')
    require(sha==item.get('reportSha256') and q.get('status')=='verified_detail_roundtrip'
            and q.get('before',{}).get('jobId')==job and q.get('inventoryApplied')==0
            and all(q.get(k) is False for k in ('wornVerified','exactVariantVerified','identityVerified','completeInventory'))
            and q.get('anchorConfigSha256')==anchor_sha and q.get('labelBankSha256')==bank_sha,
            'Roundtrip source or authority changed')
    category=q['category'];species=q['species'];account=q['before']['account']
    classes=catalog_scope(rows,category,species)
    require(category in CATEGORIES and bool(classes),'Unsupported catalog scope')
    images=[]
    for k in ('before','detail','after'):
        src,im=r.load_capture(root,q[k]['jobId'])
        require(src==q[k] and src['account']==account and src['host']==q['before']['host'],'Roundtrip capture changed')
        images.append(im)
    cards=s.list_signature(images[0],anchors,category,species)
    returned=s.list_signature(images[2],anchors,category,species)
    require(s.compare_lists(cards,returned)==q['returnedNameStripScores'],'Return evidence changed')
    label=s.verify_detail(images[1],bank,anchors,category)
    require(label==q['label'] and label['assignedFamily']==q['assignedFamily'],'Native family evidence changed')
    loc=tuple(q['locator']);require(loc in cards,'Missing visible card')
    allowed=[k for k in label['possibleCatalogSeries'] if k in classes]
    require(bool(allowed),'Assigned label not compatible with catalog')
    card=cards[loc]
    crop=model_crop(images[0],category,loc,card)
    return {'account':account,'category':category,'species':species,'locator':list(loc),
            'assignedFamily':label['assignedFamily'],'possibleCatalogSeries':allowed,
            'wornHint':card['cell']['wornEvidence']['candidate'],
            'sourceSha256':q['before']['imageSha256'],'detailSha256':q['detail']['imageSha256'],
            'beforeJob':job,'reportSha256':sha,'crop':crop,'feature':v.feature(crop)}

def reference(entry,sample,rows):
    require(entry.get('manualVisualReview') is True and entry.get('manualVisibleWorn') is True
            and entry.get('manualExactSeriesReviewed') is True,'Explicit worn and exact-series review required')
    require(sample['account']=='main','Only main-account references are admitted')
    key=entry.get('reviewedSampleKey')
    require(isinstance(key,str) and re.fullmatch(r'[a-z0-9][a-z0-9-]{7,100}',key),'Reviewed sample key required')
    series=entry.get('series')
    require(series in catalog_scope(rows,sample['category'],sample['species'])
            and series in sample['possibleCatalogSeries'],'Exact series conflicts with native family or catalog')
    require(sample['feature'] is not None,'Unusable reference image crop')
    return {'category':sample['category'],'species':sample['species'],'series':series,
            'account':'main','wornVerified':True,'sourceSha256':sample['sourceSha256'],
            'detailSha256':sample['detailSha256'],'reviewedSampleKey':key,'feature':sample['feature'],
            'beforeJob':sample['beforeJob'],'reportSha256':sample['reportSha256']}

def unique_refs(refs):
    keys=set();detail=set();crops=set()
    for ref in refs:
        key=ref['reviewedSampleKey'];sha=ref['detailSha256']
        f=json.dumps(ref['feature'],sort_keys=True,separators=(',',':'))
        require(key not in keys and sha not in detail and f not in crops,
                'Duplicate reviewed sample, detail frame or crop')
        keys.add(key);detail.add(sha);crops.add(f)
    return refs

def coverage(rows,refs,categories=CATEGORIES):
    report=[]
    for category in categories:
        for species in r.d.COLORS:
            classes=catalog_scope(rows,category,species)
            if not classes:continue
            counts={k:len({x['sourceSha256'] for x in refs if x['category']==category
                         and x['species']==species and x['series']==k}) for k in classes}
            report.append({'category':category,'species':species,'support':counts,
                           'missingSeries':[k for k,n in counts.items() if n<2],
                           'completeCompetingReferenceBank':len(classes)>=2 and all(n>=2 for n in counts.values())})
    return report

def query_decision(entry,sample,refs,rows):
    # This replay uses manual wear review solely as a labeled test input.
    # A family name or absent visual hint cannot become a positive wear label.
    if entry.get('manualVisualReview') is not True or entry.get('manualVisibleWorn') is not True:
        return v.unknown('wear_not_manually_confirmed')
    if sample['account']=='main':
        return v.unknown('calibration_account_not_holdout')
    result=v.decide(sample['category'],sample['species'],sample['crop'],refs,rows,
                    query_sha=sample['sourceSha256'])
    if result.get('candidate') and result['candidate']['series'] not in sample['possibleCatalogSeries']:
        return v.unknown('visual_variant_conflicts_with_native_family')
    return result

def run(root,annotations,anchors_path,bank_path,out_name):
    root=Path(root)
    cfg,config_sha=read(Path(annotations))
    require(cfg.get('schema')=='live-variant-review-annotations-v1','Invalid reviewed annotation schema')
    require(re.fullmatch(r'[a-z0-9][a-z0-9-]{5,100}',out_name or '') is not None,'Invalid report name')
    araw=Path(anchors_path).read_bytes();braw=Path(bank_path).read_bytes()
    anchors,_=r.load_anchors(root,json.loads(araw));bank=s.d.load_bank(root,json.loads(braw))
    rows=v.catalog();entries=cfg['references'];queries=cfg['queries']
    require(isinstance(entries,list) and isinstance(queries,list) and len(entries)<=500 and len(queries)<=500,
            'Invalid reference or query scope')
    def replay(entry):
        return load_roundtrip(root,entry,anchors,bank,rows,r.digest(araw),r.digest(braw))
    refs=unique_refs([reference(e,replay(e),rows) for e in entries])
    cases=[]
    for e in queries:
        sample=replay(e)
        q=query_decision(e,sample,refs,rows)
        cases.append({**{k:w for k,w in sample.items() if k not in ('crop','feature')},
                      'manualVisibleWorn':e.get('manualVisibleWorn'),
                      'exactVisualVariant':q,'wornVerified':False,'identityVerified':False,
                      'inventoryApplied':0,'releaseEligible':False})
    cov=coverage(rows,refs)
    out={'schema':POLICY,'annotationSha256':config_sha,'anchorConfigSha256':r.digest(araw),
         'labelBankSha256':r.digest(braw),'referenceCount':len(refs),
         'referenceSamples':[{k:w for k,w in x.items() if k!='feature'} for x in refs],
         'coverage':cov,'cases':cases,'completeReferenceScopes':sum(x['completeCompetingReferenceBank'] for x in cov),
         'exactCandidates':sum(x['exactVisualVariant']['candidate'] is not None for x in cases),
         'independentAccuracyBenchmark':False,'fullCategoryCensusComplete':False,
         'exactVariantInventoryVerified':False,'automaticInventory':False,'inventoryApplied':0,'releaseEligibleCount':0}
    with (root/(out_name+'.json')).open('x',encoding='utf8') as f:json.dump(out,f,ensure_ascii=False,indent=2)
    return out

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--annotations',type=Path,required=True)
    p.add_argument('--anchors',type=Path,required=True)
    p.add_argument('--bank',type=Path,required=True)
    p.add_argument('--output',required=True)
    a=p.parse_args()
    try:
        q=run(ROOT,a.annotations,a.anchors,a.bank,a.output)
        print(json.dumps({'referenceCount':q['referenceCount'],'cases':len(q['cases']),
            'completeReferenceScopes':q['completeReferenceScopes'],'exactCandidates':q['exactCandidates'],
            'coverageByCategory':{cat:{'seriesSpeciesClasses':sum(len(x['support']) for x in q['coverage'] if x['category']==cat),
                'referenceSamples':sum(x['category']==cat for x in q['referenceSamples']),
                'classesMeetingMinimum':sum(n>=2 for x in q['coverage'] if x['category']==cat for n in x['support'].values())} for cat in CATEGORIES},
            'reasons':[{'account':x['account'],'category':x['category'],'species':x['species'],
                        'reason':x['exactVisualVariant']['reason']} for x in q['cases']],
            'inventoryApplied':0},ensure_ascii=False))
    except (ValueError,KeyError,OSError,TypeError) as exc:p.exit(1,'Variant review stopped: '+str(exc)+'\n')
