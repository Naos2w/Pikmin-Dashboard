"""Phase 04.8: conservative, offline-only visual status candidates.

The roster layout is inherited from recognize-roster.py. Seedling layout is NOT
assumed: a reviewer must locate complete card crops on a verified archive page.
No detector can verify hidden friendship points, ownership, or authorize release.
"""
import importlib.util
from pathlib import Path
from PIL import Image, ImageChops

spec=importlib.util.spec_from_file_location('roster',Path(__file__).with_name('recognize-roster.py'))
r=importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)
POLICY='strict-status-evidence-v1'
SEED_COLORS=('red','yellow','blue','purple','white','winged','rock','ice')
SEED_CLASSES=tuple('normal:'+x for x in SEED_COLORS)+('gold','large','not_seed')

def unknown(reason):
    return {'status':'needs_review','reason':reason,'candidate':None,'verified':False}

def candidate(value,**evidence):
    return {'status':'visual_candidate_for_review','reason':None,'candidate':value,
        'verified':False,**evidence}

def require(ok,message):
    if not ok:raise ValueError(message)

def valid_sha(x):
    return isinstance(x,str) and len(x)==64 and all(c in '0123456789abcdef' for c in x)

def mask(image,predicate):
    out=Image.new('1',image.size)
    out.putdata([255 if predicate(p) else 0 for p in image.convert('RGB').getdata()])
    return out

def iou(a,b):
    if a.size!=b.size:return 0.
    union=ImageChops.logical_or(a,b).histogram()[255]
    return ImageChops.logical_and(a,b).histogram()[255]/union if union else 0.

def valid_silhouette(m,lo,hi):
    area=m.histogram()[255]
    box=m.getbbox()
    return bool(box and lo<=area<=hi and box[0]>0 and box[1]>0
        and box[2]<m.width and box[3]<m.height)

def heart_mask(crop):
    return mask(crop,lambda p:r.pixel_kind(p) is not None)

def heart_template(crop):
    if crop.size!=(22,22):return None
    m=heart_mask(crop)
    return m if valid_silhouette(m,60,220) else None

def slot(im,x,y,templates):
    x,y=round(x),round(y)
    # Check independent global shift in the group, not each slot separately.
    z=im.crop((x-11,y-11,x+11,y+11)).convert('RGB')
    pixels=[r.pixel_kind(px) for px in z.getdata()]
    # The same classified pixels drive both the silhouette and fill counts.
    m=Image.new('1',z.size);m.putdata([255 if k is not None else 0 for k in pixels])
    if not valid_silhouette(m,60,220):return None
    shape=max((iou(m,t) for t in templates),default=0.)
    if shape<.78:return None
    kinds={k:pixels.count(k) for k in ('red','gold','gray')}
    n=sum(kinds.values())
    share={k:v/n for k,v in kinds.items()}
    if share['gray']>=.94:label='gray'
    elif share['red']>=.94:label='red'
    elif share['gold']>=.94:label='gold'
    elif share['red']>=.08 and share['gold']>=.08 and share['gray']<=.06:label='mixed_gold_red'
    elif share['gray']>=.08 and share['red']>=.08 and share['gold']<=.06:label='partial_red'
    elif share['gray']>=.08 and share['gold']>=.08 and share['red']<=.06:label='partial_gold'
    else:return None
    return {'label':label,'shape':round(shape,4),'colorShares':{k:round(v,4) for k,v in share.items()}}

def hearts(im,col,y,templates,*,cell_visible):
    """y is full-resolution heart row coordinate, not a friendship score."""
    if im.size!=(640,1386) or type(col) is not int or not 1<=col<=5 or type(y) is not int:
        return unknown('unsupported_roster_geometry')
    if not cell_visible or not 364<=y/2<=1210:return unknown('clipped_or_unverified_cell')
    if not templates:return unknown('missing_heart_reference')
    c=r.CENTERS[col-1];y=round(y/2)
    hypotheses={}
    # Cache only inside this observation: coordinates may be identical on a
    # different screenshot but the pixel evidence never carries over.
    slot_cache={};band_cache={}
    def observe_slot(x,yy):
        k=(x,yy)
        if k not in slot_cache:slot_cache[k]=slot(im,x,yy,templates)
        return slot_cache[k]
    def chromatic_columns(yy):
        if yy not in band_cache:
            band_cache[yy]=[(xx,sum(r.pixel_kind(im.getpixel((xx,py))) in ('red','gold')
                for py in range(yy-10,yy+11))) for xx in range(c-50,c+51)]
        return band_cache[yy]
    for n in range(1,5):
        for dx in (-2,-1,0,1,2):
            for dy in (-2,0,2):
                centers=[round(c+dx+(j-(n-1)/2)*21.2) for j in range(n)]
                # Use the calibrated single-slot shapes, then require all visible
                # chromatic heart pixels in this band to be explained by the group.
                slots=[observe_slot(x,y+dy) for x in centers]
                if any(s is None for s in slots):continue
                labels=tuple(s['label'] for s in slots)
                # Empty hearts at the end are allowed, but not between filled slots.
                if 'gray' in labels and any(v!='gray' for v in labels[labels.index('gray'):]):continue
                unexplained=sum(count for xx,count in chromatic_columns(y+dy)
                    if not any(abs(xx-x)<=10 for x in centers))
                if unexplained>=24:continue
                # A second gray silhouette can also invalidate an apparently
                # complete group; pale UI pixels alone cannot.
                extra_gray=False
                for xx in range(c-44,c+45,2):
                    if any(abs(xx-x)<18 for x in centers):continue
                    extra=observe_slot(xx,y+dy)
                    if extra and extra['label']=='gray':
                        extra_gray=True;break
                if extra_gray:continue
                score=sum(s['shape'] for s in slots)/n
                key=(n,labels)
                if key not in hypotheses or score>hypotheses[key][0]:
                    hypotheses[key]=(score,slots)
    if not hypotheses:return unknown('heart_shape_or_fill_unverified')
    ranked=sorted(hypotheses.items(),key=lambda z:z[1][0],reverse=True)
    (n,labels),(score,slots)=ranked[0]
    if len(ranked)>1 and score-ranked[1][1][0]<.09:
        return unknown('ambiguous_heart_count_or_fill')
    return candidate({'visibleSlots':n,'slots':list(labels),
        'fullRed':labels.count('red'),'fullGold':labels.count('gold'),
        'emptyGray':labels.count('gray'),'partialOrMixed':sum(v not in ('red','gold','gray') for v in labels),
        'friendshipPoints':None},shapeScore=round(score,4),slotEvidence=slots)

def gray_recovery(im,col,y,templates,*,other_visible_cells):
    """Review a previously missed gray-only cell, never create an inventory item."""
    if im.size!=(640,1386) or type(col) is not int or not 1<=col<=5 or type(y) is not int:
        return unknown('unsupported_roster_geometry')
    if other_visible_cells<3 or not 528<=y/2<=1210:
        return unknown('gray_cell_row_not_established')
    h=hearts(im,col,y,templates,cell_visible=True)
    if not h['candidate'] or h['candidate']['slots']!=['gray']:
        return unknown('gray_heart_not_established')
    yy=round(y/2);xx=r.CENTERS[col-1]
    text=r.text_masks(im,yy,col-1)
    # Require both visible text bands plus a separate nonblank body crop.
    # These are presence cues, not OCR, verified ownership, or identity.
    if not text or any(m.histogram()[255]<55 for m in text):
        return unknown('gray_cell_text_not_established')
    body=im.crop((xx-22,yy-120,xx+22,yy-72)).convert('RGB')
    if sum(min(px)<210 for px in body.getdata())<150:
        return unknown('gray_cell_body_not_established')
    return {**h,'recoveryOnly':True,'independentPresenceCues':['name_band','location_band','body_pixels']}

def gold_mask(crop):
    return mask(crop,lambda p:208<=p[0]<=246 and 146<=p[1]<=210 and 50<=p[2]<=125
        and p[0]-p[1]>=22 and p[1]-p[2]>=46)

def star_template(crop):
    if crop.size!=(24,24):return None
    m=gold_mask(crop)
    return m if valid_silhouette(m,35,220) else None

def favorite(im,col,y,positive,negative,*,cell_visible):
    if im.size!=(640,1386) or type(col) is not int or not 1<=col<=5 or type(y) is not int:
        return unknown('unsupported_roster_geometry')
    if not cell_visible or not 350<=y/2-63<=1218:return unknown('clipped_or_unverified_badge')
    if not positive or not negative:return unknown('missing_star_or_distractor_reference')
    x=r.CENTERS[col-1]+35;y=round(y/2)-63
    best=None
    for dx in (-2,0,2):
        for dy in (-2,0,2):
            z=im.crop((x+dx-12,y+dy-12,x+dx+12,y+dy+12))
            m=star_template(z)
            if m is None:continue
            yes=max(iou(m,t) for t in positive)
            no=max(iou(m,t) for t in negative)
            if best is None or yes>best[0]:best=(yes,no)
    if best is None or best[0]<.82 or best[0]-best[1]<.15:
        # Absence or unclear gold pixels NEVER establish non-favorite.
        return unknown('favorite_not_positively_established')
    return candidate(True,shapeScore=round(best[0],4),distractorMargin=round(best[0]-best[1],4))

def seed_feature(crop):
    if crop is None or not 24<=crop.width<=400 or not 24<=crop.height<=400:
        return None
    if not .65<=crop.width/crop.height<=1.5:return None
    z=crop.convert('RGB').resize((32,32),Image.Resampling.BOX)
    # A crop includes the full visible card object, not a sliver of colored UI.
    pixels=list(z.getdata())
    fg=[min(p)<224 and not (max(p)-min(p)<15 and min(p)>195) for p in pixels]
    occupancy=sum(fg)/len(fg)
    if not .08<=occupancy<=.78:return None
    border=sum(fg[y*32+x] for y in range(32) for x in range(32) if x in (0,31) or y in (0,31))
    if border>5:return None
    return {'mask':tuple(fg),'pixels':tuple(p if f else (255,255,255) for p,f in zip(pixels,fg))}

def seed_distance(a,b):
    union=sum(x or y for x,y in zip(a['mask'],b['mask']))
    if union<60:return 1.,1.
    shape=1-sum(x and y for x,y in zip(a['mask'],b['mask']))/union
    color=sum(sum(abs(v-w) for v,w in zip(x,y))/765 for x,y,fa,fb in
        zip(a['pixels'],b['pixels'],a['mask'],b['mask']) if fa or fb)/union
    return shape,color

def seed(crop,refs,*,query_sha,stage):
    """Stage is an independently annotated archive page, never inferred by hue."""
    require(valid_sha(query_sha),'query source hash required')
    if stage not in ('stored','planted'):return unknown('unverified_seed_page_stage')
    q=seed_feature(crop)
    if q is None:return unknown('clipped_or_unclear_seed_crop')
    group={k:[] for k in SEED_CLASSES}
    seen={}
    for ref in refs:
        if ref.get('stage')!=stage or ref.get('account')!='main' or ref.get('reviewed') is not True:continue
        label=ref.get('label');sha=ref.get('sourceSha256');f=ref.get('feature')
        if label not in group or not valid_sha(sha) or sha==query_sha or f is None:continue
        key=f['mask'],f['pixels']
        if key in seen:
            if seen[key]!=label:return unknown('conflicting_seed_references')
            continue
        seen[key]=label;group[label].append((sha,f))
    support={k:len({sha for sha,_ in items}) for k,items in group.items()}
    missing=[k for k,v in support.items() if v<2]
    if missing:return {**unknown('incomplete_seed_references'),'missingClasses':missing}
    ranked=[]
    for label,items in group.items():
        by={}
        for sha,f in items:
            s,c=seed_distance(q,f);score=.45*s+.55*c
            if sha not in by or score<by[sha][0]:by[sha]=(score,s,c)
        nearest=sorted(by.values())
        score,s,c=nearest[1]
        # require two distinct sources agreeing in both channels.
        if sum(v[1]<=.30 and v[2]<=.21 for v in by.values())<2:score=max(score,.35)
        ranked.append((score,label))
    ranked.sort()
    score,label=ranked[0];margin=ranked[1][0]-score
    if label=='not_seed' or score>.20 or margin<.025:return unknown('ambiguous_or_nonseed_card')
    typ,color=label.split(':',1) if ':' in label else (label,None)
    return candidate({'seedType':typ,'color':color,'stage':stage,'sourceCategory':None},
        distance=round(score,4),margin=round(margin,4),stageSource='manually_reviewed_archive_page')
