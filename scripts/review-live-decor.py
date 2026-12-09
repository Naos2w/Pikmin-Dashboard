"""Read-only live screenshot decor evidence reviewer.

Takes a hash-bound local capture and manually reviewed anchor templates.
Recognizes native dex category/filter/list, adds experimental worn cues,
and proposes same-viewport pairs only in a verified single-color scope.
No device control, complete census, exact rarity, release, or cloud writes.
"""
import argparse
import hashlib
import importlib.util
from io import BytesIO
from itertools import combinations
import json
from pathlib import Path
import re
from PIL import Image

ROOT=Path(__file__).resolve().parent.parent/'records'/'local-readonly-capture'
PACKAGES={'main':'com.nianticlabs.pikmin','c1':'com.pikmin.c1','c2':'com.pikmin.c2'}
TITLES={'chefHat','cup','macaron','donut','lure','sticker','coin'}
POLICY='live-decor-evidence-v1-experimental'

def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

d=module('dex','dex-filter-evidence.py')
v=module('variant','strict-variant-reference.py')

def require(ok,message):
    if not ok:raise ValueError(message)

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def load_capture(root,job):
    root=Path(root)
    require(isinstance(job,str) and re.fullmatch(r'local-[a-f0-9-]{36}',job),'Invalid capture ID')
    folder=root/job
    require(folder.is_dir() and not folder.is_symlink() and folder.resolve().parent==root.resolve(),'Unsafe capture folder')
    mpath=folder/'manifest.json';path=folder/'00.png'
    for f in (mpath,path):
        require(f.is_file() and not f.is_symlink() and f.resolve().parent==folder.resolve(),'Missing or unsafe capture file')
    manifest_raw=mpath.read_bytes();m=json.loads(manifest_raw)
    require(m.get('schema')=='local-viewport-evidence-v1' and m.get('source')=='local_readonly_diagnostic'
            and m.get('id')==job and m.get('account') in PACKAGES
            and m.get('packageName')==PACKAGES[m['account']]
            and m.get('host') in ('PC1','PC2') and m.get('coordination')=='single_host_local_lock'
            and m.get('screenType')=='unreviewed','Invalid capture manifest')
    require(all(m.get(k) is False for k in ('centralLeaseVerified','crossHostExclusivityVerified','completeInventory','automaticInventory','identityVerified'))
            and all(type(m.get(k)) is int and m[k]==0 for k in ('inventoryApplied','deviceInputCommands','releaseEligibleCount')),'Unsupported capture authority')
    e=m.get('evidence',{})
    require(e.get('file')=='00.png' and (e.get('width'),e.get('height'))==(1280,2772)
            and type(e.get('bytes')) is int and 100<e['bytes']<=25*1024*1024
            and path.stat().st_size==e['bytes'],'Invalid screenshot metadata')
    raw=path.read_bytes();sha=digest(raw)
    require(len(raw)==e['bytes'] and sha==e.get('sha256'),'Screenshot evidence changed')
    with Image.open(BytesIO(raw)) as im:
        require(im.format=='PNG' and im.size==(1280,2772),'Invalid PNG')
        im.verify()
    with Image.open(BytesIO(raw)) as im:
        return {'jobId':job,'account':m['account'],'host':m['host'],'imageSha256':sha,
                'manifestSha256':digest(manifest_raw)},d.half(im)

def load_anchors(root,cfg):
    require(cfg.get('schema')=='live-decor-anchor-config-v1' and cfg.get('manualVisualReview') is True,'Explicit reviewed anchors required')
    require(isinstance(cfg.get('titles'),dict) and 1<=len(cfg['titles'])<=len(TITLES)
            and set(cfg['titles'])<=TITLES,'Unsupported title anchors')
    sources=[]
    def build(item,width,height,kind):
        require(type(item.get('y')) is int and 155<=item['y']<=1300,'Invalid anchor location')
        source,im=load_capture(root,item.get('jobId'))
        require(source['imageSha256']==item.get('sha256'),'Anchor screenshot changed')
        sources.append({**source,'centerYHalfPx':item['y'],'kind':kind})
        return d.template(im,item['y'],width,height,kind)
    anchors={'ownedDivider':build(cfg['ownedDivider'],144,34,'dark'),
             'titles':{k:build(item,132,32,'olive') for k,item in cfg['titles'].items()}}
    return anchors,sources

def longest_run(widths,limit):
    return max(map(len,''.join('1' if w>=limit else '0' for w in widths).split('0')))

def headwear(im,x,y):
    # Frozen thresholds from main restaurant calibration, independently
    # replayed on C1/C2. A bare appearance is only a negative hint.
    z=im.crop((x-25,y-125,x+25,y-74))
    widths=[];gray=gold=0
    for yy in range(z.height):
        w=0
        for xx in range(z.width):
            r,g,b=z.getpixel((xx,yy))
            neutral=55<=min(r,g,b) and max(r,g,b)<240 and max(r,g,b)-min(r,g,b)<=42
            metal=105<=r<=240 and g>=70 and r-g>=9 and g-b>=15 and r-b>=35 and g/r>=.64
            gray+=neutral;gold+=metal;w+=bool(neutral or metal)
        widths.append(w)
    wide=sum(w>=14 for w in widths);longest=longest_run(widths,14)
    candidate='visible_hat_candidate' if gray+gold>=300 and wide>=12 and longest>=10 else ('no_hat_visual_hint' if gray+gold<50 and wide==0 else None)
    return {'policy':'restaurant_head_region_v1','candidate':candidate,
            'grayPixels':gray,'goldPixels':gold,'wideRows':wide,'consecutiveWideRows':longest}

def cup_body(im,x,y):
    # Exploratory positive-only cue, calibrated on the C2 coffee-cup
    # viewport. A large bare rock body can also trigger this cue. It is
    # intentionally not sufficient evidence to offer duplicate pairs.
    widths=[]
    for yy in range(y-70,y-23):
        widths.append(sum(min(im.getpixel((xx,yy)))<220 for xx in range(x-45,x+46)))
    wide=sum(w>=40 for w in widths);run=longest_run(widths,40)
    return {'policy':'cafe_broad_body_v1_exploratory',
            'candidate':'broad_body_candidate' if wide>=12 and run>=8 and max(widths)>=48 else None,
            'maxWidth':max(widths),'wideRows':wide,'consecutiveWideRows':run}

def worn(im,screen,row,card):
    col=card.get('col');y=row.get('nameY')
    result={'policy':POLICY,'candidate':None,'wornVerified':False,'exactVariantVerified':False}
    if (im.size!=(640,1386) or screen.get('state')!='owned_list_visible' or
        card.get('modelVisibility')!='color_present' or type(col) is not int or not 1<=col<=5 or
        type(y) is not int or y-180<145 or y+13>1250):
        return {**result,'reason':'clipped_or_unclear_model'}
    if screen.get('category')=='restaurant':
        return {**result,**headwear(im,d.CENTERS[col-1],y)}
    if screen.get('category')=='cafe':
        return {**result,**cup_body(im,d.CENTERS[col-1],y)}
    return {**result,'reason':'no_calibrated_worn_rule'}

def pair_candidates(cells,features,category,selected):
    # No transitive grouping, no cross-page identity claim. Species comes
    # from a verified single filter. Negative and abstaining worn cues must
    # never enter comparisons, regardless of model distance.
    if category!='restaurant' or selected not in d.COLORS:return []
    eligible=[c for c in cells if c['wornEvidence']['candidate']=='visible_hat_candidate'
              and c['speciesFromNativeFilter']==selected and c['locator'] in features]
    pairs=[]
    for a,b in combinations(eligible,2):
        x,y=features[a['locator']],features[b['locator']]
        shape=v.o.distance(x['shape'],y['shape'])
        appearance=v.appearance_distance(x,y)
        if shape<=.18 and appearance<=.20:
            pairs.append({'locators':[list(a['locator']),list(b['locator'])],
                          'species':selected,'category':category,
                          'shapeDistance':round(shape,4),'appearanceDistance':round(appearance,4),
                          'status':'possible_same_design_review_only','exactVariantVerified':False,
                          'distinctIndividualsVerified':False,'releaseEligible':False})
    return pairs

def inspect(im,anchors):
    screen=d.inspect_screen(im,anchors)
    filt=screen.get('filter') or {}
    selected=filt.get('selected') if filt.get('state')=='single_visible' else None
    cells=[];features={}
    for row in screen.get('rows',[]):
        for card in row['visibleCards']:
            loc=(row['row'],card['col'])
            evidence=worn(im,screen,row,card)
            cells.append({'locator':loc,'nameYHalfPx':row['nameY'],'speciesFromNativeFilter':selected,
                          'modelVisibility':card['modelVisibility'],'wornEvidence':evidence,
                          'exactVariant':None,'rareStatus':'unverified','identityVerified':False,
                          'releaseEligible':False})
            if evidence['candidate']=='visible_hat_candidate' and selected:
                crop=v.o.body_pixels(im,card['col'],2*(row['nameY']+29))
                f=v.feature(crop)
                if f is not None:features[loc]=f
    pairs=pair_candidates(cells,features,screen.get('category'),selected)
    return {'screen':screen,'cells':cells,'pairCandidates':pairs,
            'visibleHatCandidates':sum(c['wornEvidence']['candidate']=='visible_hat_candidate' for c in cells),
            'noHatHints':sum(c['wornEvidence']['candidate']=='no_hat_visual_hint' for c in cells),
            'broadBodyCandidates':sum(c['wornEvidence']['candidate']=='broad_body_candidate' for c in cells),
            'wornAbstentions':sum(c['wornEvidence']['candidate'] is None for c in cells)}

def review(root,job,config_path):
    root=Path(root);config_path=Path(config_path)
    cfgraw=config_path.read_bytes();cfg=json.loads(cfgraw)
    anchors,sources=load_anchors(root,cfg)
    source,im=load_capture(root,job)
    observed=inspect(im,anchors)
    report={'schema':POLICY,'source':'local_readonly_diagnostic','capture':source,
            'anchors':sources,'anchorConfigSha256':digest(cfgraw),**observed,
            'fullCategoryCensusComplete':False,'exactVariantInventoryVerified':False,
            'inventoryDeduplicated':False,'manualReviewRequired':True,
            'automaticInventory':False,'inventoryApplied':0,'releaseEligibleCount':0}
    target=root/job/'decor-evidence-v1.json'
    with target.open('x',encoding='utf-8') as f:json.dump(report,f,ensure_ascii=False,indent=2)
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('job')
    p.add_argument('--anchors',required=True,type=Path)
    a=p.parse_args()
    r=review(ROOT,a.job,a.anchors)
    print(json.dumps({'job':a.job,'account':r['capture']['account'],
        'category':r['screen'].get('category'),'state':r['screen']['state'],
        'filter':(r['screen'].get('filter') or {}).get('selected'),
        'visibleCards':r['screen'].get('listedVisible'),
        **{k:r[k] for k in ('visibleHatCandidates','noHatHints','broadBodyCandidates','wornAbstentions','inventoryApplied')},
        'pairCandidates':len(r['pairCandidates'])}))
