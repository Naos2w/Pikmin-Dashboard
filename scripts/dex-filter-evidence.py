"""Read-only detection of a game's archived dex detail/list screens.
No OCR, no phone control; selected color is evidence of category/species, never exact variant.
"""
from PIL import Image, ImageChops, ImageStat
from statistics import median
from math import sqrt

W,H=640,1386
CENTERS=(89,204,320,436,551)
COLORS=('red','yellow','blue','purple','white','winged','rock','ice')
# Calibrated UI swatch colors, including faded states. Ice may be clipped.
ACTIVE=[(235,98,93),(249,218,74),(77,133,204),(203,72,206),(225,235,248),(244,179,250),(103,103,103),(80,199,209)]
FADED=[(243,175,173),(252,236,143),(163,194,229),(227,161,230),(240,246,252),(249,217,253),(181,180,181),(173,215,219)]

def half(im):
    if im.size not in ((1280,2772),(640,1386)):raise ValueError('Unsupported archive resolution')
    return im.convert('RGB').resize((W,H),Image.Resampling.BOX)

def ink(im,box,kind='dark'):
    z=im.crop(box)
    q=Image.new('1',z.size)
    if kind=='olive':
        q.putdata([255 if 70<=r<=205 and 85<=g<=220 and g-b>=35 and r-b>=28 and abs(r-g)<=45 else 0 for r,g,b in z.getdata()])
    else:q.putdata([255 if max(rgb)<145 else 0 for rgb in z.getdata()])
    return q

def iou(a,b):
    if a.size!=b.size:return 0
    union=ImageChops.logical_or(a,b).histogram()[255]
    return ImageChops.logical_and(a,b).histogram()[255]/union if union else 0

def template(im,center,width,height,kind='dark'):
    x=320;y=center
    z=ink(im,(x-width//2,y-height//2,x+width//2,y+height//2),kind)
    if z.histogram()[255]<30:raise ValueError('Empty anchor reference')
    return z

def find_center(im,t,kind='dark',lo=155,hi=1320):
    w,h=t.size;px=im.load()
    results=[]
    for y in range(max(lo,h//2),min(hi,H-h//2)):
        # cheap ink prefilter: a visible label must have many pixels near its center.
        xs=range(320-w//2,320+w//2,3)
        if kind=='dark':
            n=sum(1 for x in xs if max(px[x,y])<145)
        else:
            n=sum(1 for x in xs if px[x,y][1]-px[x,y][2]>=35 and px[x,y][0]-px[x,y][2]>=28)
        if n<3:continue
        z=ink(im,(320-w//2,y-h//2,320+w//2,y+h//2),kind)
        score=iou(t,z)
        if score>=.68:results.append((score,y))
    results.sort(reverse=True)
    if not results:return None
    score,y=results[0]
    rival=next((v for v in results[1:] if abs(v[1]-y)>h),None)
    if rival and score-rival[0]<.04:return None
    return {'y':y,'score':round(score,4)}

def rgb_distance(x,y):return sqrt(sum((a-b)**2 for a,b in zip(x,y)))
def swatch_rgb(im,x,y):
    p=im.load();return tuple(round(median([p[xx,yy][k] for yy in range(y-4,y+5) for xx in range(x-4,x+5)])) for k in range(3))

def clipped_ice_chip(im,y,items,origin):
    """Recognize the exposed interior of the eighth chip in decor-sort layout.

    The center is behind the scroll rail. Never infer its presence from the
    seven preceding chips alone. Use only the observed cyan interior to the
    LEFT of the rail; the returned x is a safe interior point, not the center.
    """
    if origin!=255 or not 220<=y<=1215 or len(items)!=7:
        return None
    if [(v['species'],v['x']) for v in items]!=[(sp,round(255+53.3*i)) for i,sp in enumerate(COLORS[:7])]:
        return None
    px=im.load()
    def cyan(p):
        a,b,c=p
        return b-a>=25 and c-a>=25 and b>=150 and abs(b-c)<=18
    def med(x0,y0,x1,y1):
        return tuple(round(median(px[x,yy][k] for x in range(x0,x1) for yy in range(y0,y1))) for k in range(3))
    # Require a white separator, a filled interior, and narrowing at the top
    # and bottom of the visible arc. Do not accept a cyan rectangle or rail.
    if min(med(610,y-4,613,y+5))<248:
        return None
    if sum(cyan(px[x,yy]) for x in range(619,624) for yy in range(y-4,y+5))<42:
        return None
    widths=[sum(cyan(px[x,y+dy]) for x in range(614,626)) for dy in (-13,-8,0,8,13)]
    if widths[2]<10 or widths[0]>=widths[2]-3 or widths[-1]>=widths[2]-3 or min(widths[1],widths[3])<4:
        return None
    rgb=med(619,y-4,624,y+5)
    ranked=sorted((rgb_distance(rgb,col),mode) for mode,col in [('active',(135,221,229)),('faded',(188,234,238))])
    distance,mode=ranked[0]
    if distance>18 or ranked[1][0]-distance<15:
        return None
    shadow=sum(med(618,y+20,625,y+26))/3
    # A selected chip casts a dark shadow. An unfiltered active chip can
    # have no shadow, but only if every preceding chip is also unfiltered.
    unfiltered=all(v['mode']=='active' and v['shadow']>=245 for v in items)
    if mode=='active' and not (210<=shadow<235 or (unfiltered and shadow>=245)):
        return None
    if mode=='faded' and shadow<245:
        return None
    # The visible rail must be separate from the tap point.
    rail=med(627,y-5,630,y+6)
    if not (rail[2]-rail[0]>=14 and rail[2]-rail[1]>=12):
        return None
    return {'species':'ice','mode':mode,'shadow':round(shadow,1),'x':621,
            'edgeEvidence':'decor_sort_visible_left_interior','centerX':628}

def inspect_filter(im,divider_y):
    # Chips start at x=278 for friendship sort, 255 for decor sort.
    # Both layouts share the same divider-to-filter displacement.
    y=divider_y+99
    if y>1320:return {'state':'not_visible','selected':None,'visible':[]}
    options=[]
    for origin in (278,255):
        items=[]
        for i in range(8):
            x=round(origin+53.3*i)
            if x+13>=W:break
            rgb=swatch_rgb(im,x,y)
            ranked=sorted((rgb_distance(rgb,col),sp,mode) for sp,a,f in zip(COLORS,ACTIVE,FADED) for mode,col in [('active',a),('faded',f)])
            d,sp,mode=ranked[0]
            # Distinguish filled chip from blank white and overlapping bottom controls.
            if d>28 or min(rgb)>250:continue
            if any(k['species']==sp for k in items):continue
            # selected chip's dark drop shadow is distinguishable from an enabled unfiltered chip.
            shadow=swatch_rgb(im,x,y+22)
            shadow_gray=sum(shadow)/3
            items.append({'species':sp,'mode':mode,'shadow':round(shadow_gray,1),'x':x})
        edge=clipped_ice_chip(im,y,items,origin)
        if edge is not None:items.append(edge)
        options.append(items)
    items=max(options,key=lambda s:len(s),default=[])
    if len(items)<3:return {'state':'unknown','selected':None,'visible':items}
    active=[i for i in items if i['mode']=='active']
    faded=[i for i in items if i['mode']=='faded']
    if len(active)==1 and len(faded)>=2 and active[0]['shadow']<235 and median(i['shadow'] for i in faded)-active[0]['shadow']>=15:
        return {'state':'single_visible','selected':active[0]['species'],'visible':items}
    if not active and len(faded)>=3:
        return {'state':'selected_offscreen_or_unknown','selected':None,'visible':items}
    return {'state':'not_single_verified','selected':None,'visible':items}

def inspect_list(im,divider_y):
    # Text occupancy in actual owned-list rows, never the upper dex illustration.
    # First name row ~325px below divider; subsequent rows pitch ~267px.
    rows=[]
    for n in range(5):
        y=round(divider_y+325+266.6*n)
        if y+13>1250:break # bottom back/select overlay starts around 1260.
        cells=[]
        for i,x in enumerate(CENTERS):
            z=ink(im,(x-47,y-11,x+47,y+11))
            count=z.histogram()[255]
            if count>=85:
                # Visible pixels from the central model only, exclude star and bottom controls.
                # A loading ring is not an adorned individual; colored pixels are just
                # a model-visibility hint, never proof of a decoration or exact rare state.
                top=max(140,y-145);bottom=y-26
                pixels=im.crop((x-35,top,x+35,bottom)).getdata()
                colored=sum(1 for rgb in pixels if max(rgb)-min(rgb)>=30 and min(rgb)<220 and max(rgb)>=90)
                cells.append({'col':i+1,'ink':count,'modelVisibility':'color_present' if colored>=90 else 'loading_or_unclear','colorPixels':colored})
        rows.append({'row':n,'nameY':y,'visibleCards':cells})
    return rows

def inspect_screen(im,anchors):
    divider=find_center(im,anchors['ownedDivider'])
    titles=[]
    for name,t in anchors['titles'].items():
        found=find_center(im,t,'olive')
        if found:titles.append({'title':name,**found})
    # A title must appear above "我的皮克敏" before associating it with the list.
    if divider:
        titles=[x for x in titles if x['y']<divider['y']-30]
    cats=set({'chefHat':'restaurant','macaron':'sweet','donut':'sweet','cup':'cafe','lure':'water','sticker':'roadside','coin':'roadside'}[x['title']] for x in titles)
    category=next(iter(cats)) if len(cats)==1 else None
    if not divider:return {'state':'no_owned_list_anchor','category':category,'titles':titles,'listedVisible':None,'filter':None,'rows':[],'exactVariant':None}
    filt=inspect_filter(im,divider['y'])
    rows=inspect_list(im,divider['y'])
    listed=sum(len(r['visibleCards']) for r in rows) if rows else None
    # Multi-series category lists and rare variants require per-individual evidence.
    return {'state':'owned_list_visible' if rows else 'owned_header_only','category':category,'titles':titles,'divider':divider,'listedVisible':listed,'filter':filt,'rows':rows,'exactVariant':None}

def evidence_decision(screen,model_state):
    # A source category and verified species do not prove the decor is worn.
    # A displayed dex silhouette cannot prove a current owned card exists.
    if screen['state']!='owned_list_visible' or not screen.get('category'):
        return 'historical_or_unverified'
    if model_state!='visible_reviewed':
        return 'listed_model_unverified'
    if screen['filter']['state']!='single_visible':
        return 'category_only'
    return 'category_species_review_only'
