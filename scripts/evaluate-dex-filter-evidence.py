"""Replay explicitly annotated archive detail screens; no game access or inventory updates."""
import argparse,importlib.util,json,hashlib
from datetime import datetime,timezone
from pathlib import Path
from PIL import Image

spec=importlib.util.spec_from_file_location('dex',Path(__file__).with_name('dex-filter-evidence.py'))
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
def run(root,manifest,out):
    cfg=json.loads(manifest.read_text(encoding='utf-8'))
    if cfg.get('schema')!='dex-filter-annotations-v1':raise ValueError('Invalid annotation schema')
    evidence={}
    def load(name):
        if Path(name).name!=name or not name.endswith('.png'):raise ValueError('Only local PNG filename is allowed')
        p=root/name
        if name not in evidence:evidence[name]=hashlib.sha256(p.read_bytes()).hexdigest()
        with Image.open(p) as im:return d.half(im)
    a=cfg['anchors'];div=a['ownedDivider']
    anchors={'ownedDivider':d.template(load(div['file']),div['y'],144,34),'titles':{}}
    for name,x in a['titles'].items():anchors['titles'][name]=d.template(load(x['file']),x['y'],132,32,'olive')
    calibration={div['file'],*(x['file'] for x in a['titles'].values())}
    rows=[]
    for q in cfg['screens']:
        s=d.inspect_screen(load(q['file']),anchors)
        cells=[c for row in s['rows'] for c in row['visibleCards']]
        models={'color_present':sum(c['modelVisibility']=='color_present' for c in cells),'loading_or_unclear':sum(c['modelVisibility']=='loading_or_unclear' for c in cells)}
        selected=(s.get('filter') or {}).get('selected')
        expected=q['expected']
        row={'file':q['file'],'sha256':evidence[q['file']],'account':q['account'],'group':q['group'],'calibration':q['file'] in calibration,'expected':expected,'detected':{'category':s['category'],'state':s['state'],'selected':selected,'listedVisible':s['listedVisible'],'models':models,'exactVariant':s['exactVariant']},'screen':s}
        rows.append(row)
        print(q['file'],row['detected'],flush=True)
    def score(items,key):
        labeled=[x for x in items if key in x['expected']]
        predicted=[x for x in labeled if x['detected'][key] is not None]
        return {'labeled':len(labeled),'predicted':len(predicted),'correct':sum(x['detected'][key]==x['expected'][key] for x in predicted)}
    validation=[x for x in rows if not x['calibration']]
    single=[x for x in rows if x['group'] in ('restaurantColors','sweetColors')]
    groups={}
    for k in ('restaurantColors','sweetColors'):
        group=[x for x in single if x['group']==k]
        groups[k]={'screens':len(group),'visibleCards':sum(x['detected']['listedVisible'] or 0 for x in group),'colorPresent':sum(x['detected']['models']['color_present'] for x in group),'loadingOrUnclear':sum(x['detected']['models']['loading_or_unclear'] for x in group),'selected':score(group,'selected'),'listed':score(group,'listedVisible')}
    # Visible card counts across distinct single-color screens are not a new live roster.
    # Any adornment/favorite/rare state stays a manual review observation.
    summary={'schema':'dex-filter-evidence-summary-v1','source':'archived_detail_screens','automaticInventory':False,'createdAt':datetime.now(timezone.utc).isoformat(),'evidenceDigest':hashlib.sha256(json.dumps(sorted(evidence.items()),separators=(',',':')).encode()).hexdigest(),'counts':{'screens':len(rows),'calibrationScreens':sum(x['calibration'] for x in rows),'validationScreens':len(validation),'singleColorScreens':len(single),'exactVariantAssigned':sum(x['detected']['exactVariant'] is not None for x in rows),'noListOrHeaderOnly':sum(x['detected']['state']!='owned_list_visible' for x in rows)},'evaluation':{'category':score(validation,'category'),'state':score(validation,'state'),'selected':score([x for x in validation if x in single],'selected'),'listed':score(validation,'listedVisible')},'groups':groups,'safety':{'historicalUnlockIsNotOwnership':True,'loadingIsNotDecorated':True,'singleColorIsNotExactVariant':True,'rareStatusUnverified':True,'liveNavigationValidated':False},'scope':'screen_layout_and_visible_name_cards_only'}
    out.mkdir(parents=True,exist_ok=True)
    def save(p,v):
        tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(v,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(p)
    save(out/'dex-filter-full.json',{'summary':summary,'screens':rows})
    save(out/'dex-filter-summary.json',summary)
    print(json.dumps(summary),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for k in ('source','manifest','output'):p.add_argument(k,type=Path)
    a=p.parse_args();run(a.source,a.manifest,a.output)
