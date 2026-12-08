"""Read-only visual diagnostics for the archived 1280x2772 five-column roster.
No OCR, game input, inventory writes, or persistent player identity inference.
"""
import argparse, json, hashlib, math, statistics
from collections import Counter,defaultdict
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops, ImageStat

WIDTH,HEIGHT=640,1386
CENTERS=[89,204,320,436,551]
ROW_PITCH=266.6
YMIN,YMAX=326,1250
# Color thresholds are calibrated for the archived rendering, not a game API.
def pixel_kind(rgb):
    r,g,b=rgb
    if r>=205 and 65<=g<=148 and 60<=b<=150 and r-g>=75 and abs(g-b)<=26:return 'red'
    if r>=231 and 163<=g<=236 and 65<=b<=139 and g-b>=60:return 'gold'
    if 209<=r<=239 and max(rgb)-min(rgb)<=13:return 'gray'
    return None

def components(im):
    # Heart candidates only: exclude grayscale (which is common in text/UI).
    p=im.load();mask=bytearray(WIDTH*HEIGHT)
    for y in range(YMIN,YMAX):
        for x in range(38,610):
            k=pixel_kind(p[x,y])
            if k in ('red','gold'):mask[y*WIDTH+x]=1
    result=[]
    for y in range(YMIN,YMAX):
        for x in range(38,610):
            pos=y*WIDTH+x
            if not mask[pos]:continue
            mask[pos]=0;stack=[pos];n=0;lx=hx=x;ly=hy=y
            while stack:
                z=stack.pop();yy,xx=divmod(z,WIDTH);n+=1
                lx=min(lx,xx);hx=max(hx,xx);ly=min(ly,yy);hy=max(hy,yy)
                for q in (z-1,z+1,z-WIDTH,z+WIDTH):
                    if mask[q]:mask[q]=0;stack.append(q)
            w=hx-lx+1;h=hy-ly+1
            if 4<=w<=18 and 9<=h<=17 and 38<=n<=210:
                # Expected heart x slots depend on the visible number of hearts.
                mid=(lx+hx)/2
                options=[(abs(mid-(c+(j-(count-1)/2)*21.2)),i,count,j) for i,c in enumerate(CENTERS) for count in range(1,5) for j in range(count)]
                dx,i,count,j=min(options)
                if dx<=5:
                    result.append({'x':mid,'y':(ly+hy)/2,'box':[lx,ly,hx+1,hy+1],'area':n,'col':i})
    return result

def measure_heart(im,x,y):
    # A 16x15px slot; colors are only evidence of visible fill, not hidden points.
    crop=im.crop((round(x)-9,round(y)-9,round(x)+9,round(y)+9))
    kinds=Counter(pixel_kind(p) for p in crop.getdata())
    red,gold,gray=[kinds[k] for k in ('red','gold','gray')]
    ink=red+gold+gray
    if ink<49:return None
    # Saturated pixels must form a plausible heart silhouette rather than one thin line.
    if red+gold<17 and gray<55:return None
    if ink>250:return None
    if red>=28 and gold>=24:label='mixed_gold_red'
    elif gold>=45 and red<25:label='gold' if gray<32 else 'partial_gold'
    elif red>=43:label='red' if gray<32 else 'partial_red'
    elif gray>=60:label='gray' if red+gold<15 else 'partial_red'
    else:return None
    return {'label':label,'redPixels':red,'goldPixels':gold,'grayPixels':gray}

def detect_hearts(im,col,y):
    c=CENTERS[col]
    options=[]
    for count in range(1,5):
        for dx in (-2,-1,0,1,2):
            hs=[measure_heart(im,c+dx+(j-(count-1)/2)*21.2,y) for j in range(count)]
            if any(h is None for h in hs):continue
            # All-grey is too easily confused with text; require visible friendship fill.
            if not any(h['redPixels']+h['goldPixels']>=40 for h in hs):continue
            if any(h['label']=='gray' for h in hs[:-1]):continue
            # Reject extra saturated heart positions outside the proposed group.
            ink=sum(h['redPixels']+h['goldPixels'] for h in hs)
            options.append((ink,count,-abs(dx),hs))
    if not options:return None
    _,_,_,hs=max(options,key=lambda x:x[:3])
    return hs

def row_positions(im):
    comps=components(im)
    # Cluster component centers into horizontal bands; require at least two separate cells.
    bins=defaultdict(list)
    for x in comps:bins[round(x['y'])].append(x)
    candidates=[]
    for y in sorted(bins):
        near=[x for v in range(y-3,y+4) for x in bins[v]]
        cols={x['col'] for x in near}
        if len(cols)<2:continue
        center=round(statistics.median(x['y'] for x in near))
        if center<YMIN+8 or center>YMAX-8:continue
        hearts=[detect_hearts(im,i,center) for i in range(5)]
        valid=sum(h is not None for h in hearts)
        if valid<2:continue
        strength=sum(sum(x['redPixels']+x['goldPixels'] for x in h) for h in hearts if h)
        candidates.append((valid,strength,center,hearts))
    result=[]
    for valid,score,y,hearts in sorted(candidates,key=lambda r:(r[0],r[1]),reverse=True):
        if all(abs(y-x[0])>45 for x in result):result.append((y,hearts))
    # Grid pitch is a useful constraint. Do not synthesize rows without evidence.
    if len(result)>=2:
        def support(y):
            return sum(abs((x-y)-round((x-y)/ROW_PITCH)*ROW_PITCH)<=9 for x,_ in result)
        phase=max(result,key=lambda r:(support(r[0]),sum(h is not None for h in r[1])))[0]
        if support(phase)>=2:result=[r for r in result if abs((r[0]-phase)-round((r[0]-phase)/ROW_PITCH)*ROW_PITCH)<=9]
    return sorted(result)

def favorite(im,col,y):
    # Gold star badge is fixed relative to the friendship row; geometry is calibrated
    # using a visible star template and its pale circular background.
    cx=CENTERS[col]+35;cy=y-63
    if cy<338 or cy>1232:return 'unknown'
    pixels=im.crop((cx-10,cy-10,cx+10,cy+10))
    gold=sum(1 for r,g,b in pixels.getdata() if 208<=r<=246 and 146<=g<=210 and 50<=b<=125 and r-g>=22 and g-b>=46)
    # Positive-only until calibrated: absence can be obscured by moving controls/art.
    return 'star_candidate' if 45<=gold<=200 else 'unknown'

def species_hint(im,col,y):
    # Focus on the central exposed body, excluding the leaf/flower and right-side category badge.
    # Costumes may hide the body entirely. A dominant hue is not a confirmed species.
    c=CENTERS[col]
    if y-120<326 or y+35>1250:return None
    counts=Counter()
    for r,g,b in im.crop((c-22,y-120,c+22,y-72)).getdata():
        if max(r,g,b)<95:
            counts['rock']+=1
        elif r>=105 and r-g>=47 and r-b>=35 and g<140 and b<145:
            counts['red']+=1
        elif r>=155 and g>=125 and b<115 and abs(r-g)<80 and g-b>=50:
            counts['yellow']+=1
        elif b>=110 and b-r>=45 and b-g>=25 and r<145:
            counts['blue']+=1
        elif r>=75 and b>=105 and b-g>=35 and r-g>=25 and b-r>=4 and r<185:
            counts['purple']+=1
        elif r>=140 and b>=100 and r-g>=43 and r-b>=2 and b-g>=15:
            counts['winged']+=1
        elif g>=125 and b>=135 and min(g,b)-r>=36 and abs(g-b)<65:
            counts['ice']+=1
        # White body cannot be separated from the background by hue.
    ranked=counts.most_common()
    if not ranked:return None
    label,n=ranked[0];second=ranked[1][1] if len(ranked)>1 else 0
    total=sum(counts.values());share=n/total;area=n/(44*48)
    if n<160 or share<.70 or n-second<95 or area<.095:return None
    return {'label':label,'share':round(share,3),'area':round(area,3),'pixels':n,'runnerUp':second,'status':'visual_hint_not_confirmed'}

def bbox(col,y):
    return [max(0,CENTERS[col]-56),y-202,min(WIDTH,CENTERS[col]+56),y+38]

def recognize(im):
    if im.size!=(1280,2772):raise ValueError('unsupported layout resolution; manual review required')
    half=im.convert('RGB').resize((WIDTH,HEIGHT),Image.Resampling.BOX)
    rows=[]
    for y,hearts in row_positions(half):
        cells=[]
        for col,h in enumerate(hearts):
            box=bbox(col,y);clipped=box[1]<326 or box[3]>1250
            if not h:continue
            cells.append({'col':col+1,'box':[v*2 for v in box],'clipped':clipped,'hearts':[x['label'] for x in h],'heartEvidence':h,'favorite':favorite(half,col,y) if not clipped else 'unknown','species':species_hint(half,col,y) if not clipped else None,'decor':None})
        rows.append({'heartY':y*2,'cells':cells})
    return rows

def text_masks(im,y,col,dy=0):
    c=CENTERS[col];y=round(y)+dy
    # Name and location strips are used as anonymous visual fingerprints; no OCR.
    if y-39<326 or y+38>1250:return None
    a=im.crop((c-52,y-39,c+52,y-16)).convert('L')
    b=im.crop((c-52,y+17,c+52,y+39)).convert('L')
    return [z.point(lambda v:255 if v<150 else 0).convert('1') for z in (a,b)]

def similarity(a,b):
    if not a or not b:return None
    result=[]
    for x,y in zip(a,b):
        union=ImageChops.logical_or(x,y).histogram()[255]
        if union<55:return None
        intersection=ImageChops.logical_and(x,y).histogram()[255]
        result.append(intersection/union)
    return sum(result)/2

def row_similarity(im_a,ra,im_b,rb):
    y1=ra['heartY']//2;y2=rb['heartY']//2
    cells_a={c['col'] for c in ra['cells']};cells_b={c['col'] for c in rb['cells']}
    common=cells_a&cells_b
    scores=[]
    for dx in (-2,-1,0,1,2):
        values=[similarity(text_masks(im_a,y1,c-1),text_masks(im_b,y2,c-1,dx)) for c in common]
        values=[v for v in values if v is not None]
        good=[v for v in values if v>=.70]
        if len(values)>=3 and len(good)>=3:
            scores.append((len(good),sum(values)/len(values),dx))
    if not scores:return None
    good,score,shift=max(scores)
    if score<.75:return None
    return {'matchingCells':good,'score':round(score,4),'alignmentShift':shift}

def page_links(previous,current,im_a,im_b):
    # Adjacent pages may share rows. Same name/location is not a persistent ID:
    # do not deduplicate the inventory based on these visual suggestions.
    rows_a,rows_b=previous['rows'],current['rows'];candidates=[]
    for i,a in enumerate(rows_a):
        for j,b in enumerate(rows_b):
            q=row_similarity(im_a,a,im_b,b)
            if q:candidates.append({'previousHeartY':a['heartY'],'currentHeartY':b['heartY'],**q,'i':i,'j':j})
    # Only one-to-one best row pairs; ambiguous ties remain review-only.
    ranked=sorted(candidates,key=lambda x:(x['matchingCells'],x['score']),reverse=True)
    selected=[];used_a=set();used_b=set()
    for c in ranked:
        if c['i'] in used_a or c['j'] in used_b:continue
        selected.append(c);used_a.add(c['i']);used_b.add(c['j'])
    selected.sort(key=lambda c:c['i'])
    monotone=all(a['j']<b['j'] for a,b in zip(selected,selected[1:]))
    return {'previousPage':previous['page'],'currentPage':current['page'],'status':'review_overlap' if selected and monotone else 'unresolved','rows':selected if monotone else [],'inventoryDeduplicated':False}

def make_sheets(root,output,report):
    sheet_dir=output/'review';sheet_dir.mkdir(exist_ok=True)
    for account,a in report['accounts'].items():
        cells=[(p,r,c) for p in a['pages'] for r in p['rows'] for c in r['cells'] if not c['clipped']]
        # Fixed 5-column review sheets. Every label maps to a unique screenshot locator.
        for start in range(0,len(cells),40):
            subset=cells[start:start+40]
            sheet=Image.new('RGB',(5*200,math.ceil(len(subset)/5)*300),'white');d=ImageDraw.Draw(sheet)
            cache={}
            for i,(p,r,c) in enumerate(subset):
                k=p['page']
                if k not in cache:
                    with Image.open(root/(account+'-decor-roster')/p['file']) as im:cache[k]=im.convert('RGB')
                im=cache[k];crop=im.crop(tuple(c['box']));crop.thumbnail((192,250))
                x=i%5*200;y=i//5*300
                sheet.paste(crop,(x+(200-crop.width)//2,y+25))
                d.text((x+4,y+3),f"{account} p{k:02} y{r['heartY']} c{c['col']}",fill='black')
                h=c.get('species');d.text((x+4,y+278),f"{h['label'] if h else '?'} / {len(c['hearts'])} hearts / {c['favorite'][:4]}",fill='black')
            sheet.save(sheet_dir/f'{account}-{start//40+1:02}.jpg',quality=90)

def run(root,output):
    output.mkdir(parents=True,exist_ok=True)
    report={'schema':'roster-feature-review-v1','source':'archived','automaticInventory':False,'accounts':{}}
    for a in ('main','c1','c2'):
        folder=root/(a+'-decor-roster');pages=[];links=[];previous=None
        for p in sorted(folder.glob('[0-9][0-9].png')):
            with Image.open(p) as im:
                rows=recognize(im);half=im.convert('RGB').resize((WIDTH,HEIGHT),Image.Resampling.BOX)
            page={'page':int(p.stem),'file':p.name,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'rows':rows}
            if previous is not None:links.append(page_links(pages[-1],page,previous,half))
            pages.append(page);previous=half
        report['accounts'][a]={'pages':pages,'adjacentReview':links}
        print(a, 'pages',len(pages),'rows',sum(len(x['rows']) for x in pages),'cells',sum(len(r['cells']) for x in pages for r in x['rows']),flush=True)
    path=output/'features.json';tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(path)
    make_sheets(root,output,report)
    return report
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('output',type=Path);a=p.parse_args();run(a.source,a.output)
