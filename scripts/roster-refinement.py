"""Local sticker evidence and page-shift diagnostics; never a game inventory."""
import math
from collections import Counter
from PIL import ImageChops

# Calibrated on visible main-account sticker patches. Colors are approximate
# screenshot-rendering ranges, not a complete game catalog.
PALETTES={
    'greenSticker':[(177,223,145),(189,232,161),(224,250,203)],
    'blueSticker':[(158,220,236),(150,212,230),(191,246,251)],
    'yellowSticker':[(217,180,118),(248,233,180),(245,222,165),(220,185,122)],
}
def sticker_color(rgb):
    r,g,b=rgb
    if min(rgb)<65 or max(rgb)<165 or max(rgb)-min(rgb)<25:return None
    if g-r>=17 and g-b>=23:kind='greenSticker'
    elif g-r>=23 and b-g>=5 and b-g<=57:kind='blueSticker'
    elif r-g>=4 and g-b>=24 and r-g<=68:kind='yellowSticker'
    else:return None
    if min(sum((v-w)**2 for v,w in zip(rgb,p)) for p in PALETTES[kind])>45**2:return None
    return kind
def dark(rgb):
    return max(rgb)<151 and sum(rgb)<330

def glyph_centers(crop):
    w,h=crop.size;px=crop.load();mask={y*w+x for y in range(h) for x in range(w) if dark(px[x,y])}
    out=[]
    while mask:
        z=mask.pop();stack=[z];pts=[]
        while stack:
            z=stack.pop();y,x=divmod(z,w);pts.append((x,y))
            for xx,yy in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                q=yy*w+xx
                if 0<=xx<w and 0<=yy<h and q in mask:mask.remove(q);stack.append(q)
        if not 2<=len(pts)<=52:continue
        xs,ys=zip(*pts)
        if max(xs)-min(xs)>9 or max(ys)-min(ys)>9:continue
        out.append((round(sum(xs)/len(xs)),round(sum(ys)/len(ys)),len(pts)))
    return out

def detect_sticker(crop):
    w,h=crop.size;px=crop.load()
    mapped=[[sticker_color(px[x,y]) for x in range(w)] for y in range(h)]
    results=[]
    for cx,cy,ink in glyph_centers(crop):
        if cx<6 or cy<6 or cx>=w-6 or cy>=h-6:continue
        for radius in (4,5,6,7,8):
            if cx-radius<0 or cy-radius<0 or cx+radius>=w or cy+radius>=h:continue
            ring=[];outer=[];sectors=[[] for _ in range(4)]
            for dy in range(-radius-2,radius+3):
                for dx in range(-radius-2,radius+3):
                    d2=dx*dx+dy*dy
                    if not (0<=cx+dx<w and 0<=cy+dy<h):continue
                    k=mapped[cy+dy][cx+dx]
                    if (max(2,radius-2))**2<=d2<=radius**2:
                        ring.append(k);sectors[(0 if dx>=0 else 1)+(0 if dy>=0 else 2)].append(k)
                    elif (radius+1)**2<=d2<=(radius+2)**2:outer.append(k)
            if len(ring)<25:continue
            counts=Counter(k for k in ring if k)
            if not counts:continue
            label,n=counts.most_common(1)[0];fraction=n/len(ring)
            quadrants=sum(1 for q in sectors if q and q.count(label)/len(q)>=.36)
            contrast=fraction-(outer.count(label)/len(outer) if outer else 0)
            if fraction<.53 or quadrants<3 or contrast<.12:continue
            score=fraction+.23*contrast+.025*quadrants
            results.append((score,label,cx,cy,radius,fraction,contrast,ink))
    if not results:return None
    results.sort(reverse=True);best=results[0]
    rival=next((r for r in results[1:] if r[1]!=best[1]),None)
    if rival and best[0]-rival[0]<.08:return None
    score,label,x,y,radius,fraction,contrast,ink=best
    return {'label':label,'score':round(score,3),'center':[x,y],'radius':radius,'ringFraction':round(fraction,3),'edgeContrast':round(contrast,3),'darkInk':ink,'status':'local_sticker_suggestion_only'}

def textstrip(im,y,col,dy=0,dx=0):
    centers=(89,204,320,436,551);x=centers[col]+dx;y=y+dy
    if y-39<326 or y+39>1250:return None
    # Exclude control-overlay edge, crop actual name and location, retain independent evidence.
    return [im.crop((x-47,y+a,x+47,y+b)).convert('L').point(lambda v:255 if v<165 else 0).convert('1') for a,b in ((-39,-16),(17,39))]
def text_scores(a,b):
    if not a or not b:return None
    vals=[]
    for x,y in zip(a,b):
        union=ImageChops.logical_or(x,y).histogram()[255]
        vals.append(ImageChops.logical_and(x,y).histogram()[255]/union if union>=40 else None)
    return vals

def align_pages(im_a,im_b,rows_a,rows_b):
    # Require one consistent signed scroll displacement, not unrelated best row matches.
    # Name/location evidence from at least three distinct cells; partial body is allowed.
    # Still never merge IDs: identical text can describe distinct individuals.
    candidates=[]
    cache={}
    def get(im,k,y,col,dy=0,dx=0):
        z=(k,y,col,dy,dx)
        if z not in cache:cache[z]=textstrip(im,y,col,dy,dx)
        return cache[z]
    for i,ra in enumerate(rows_a):
        a=ra['heartY']//2
        for j,rb in enumerate(rows_b):
            b=rb['heartY']//2
            if a-b<-8:continue
            # Candidate page displacement comes from detected rows; tolerate subpixel capture shifts.
            best=None
            for dy in (-4,-2,0,2,4):
                per=[]
                for c in range(5):
                    # Ignore fifth column in threshold calculations if navigation overlay intervenes.
                    first=get(im_a,0,a,c)
                    options=[text_scores(first,get(im_b,1,b,c,dy,dx)) for dx in (-1,0,1)]
                    options=[s for s in options if s and all(x is not None for x in s)]
                    if options:
                        q=max(options,key=lambda x:min(x));per.append((c+1,q))
                good=[(c,ss) for c,ss in per if min(ss)>=.67 and sum(ss)/2>=.76]
                if len(good)<3:continue
                # All comparable cells contribute to conflict detection; don't use three good out of five mismatches.
                conflict=sum(min(ss)<.38 for _,ss in per)
                if conflict>0:continue
                quality=sum(sum(ss)/2 for _,ss in good)/len(good)
                value=(len(good),quality,-abs(dy))
                if best is None or value>best[0]:best=(value,dy,good)
            if best:
                _,dy,good=best
                candidates.append({'i':i,'j':j,'previousHeartY':ra['heartY'],'currentHeartY':rb['heartY'],'offset':a-b-dy,'matchingCells':len(good),'score':round(best[0][1],4),'cellEvidence':[{'col':c,'name':round(s[0],3),'location':round(s[1],3)} for c,s in good]})
    clusters=[]
    for x in candidates:
        group=[z for z in candidates if abs(z['offset']-x['offset'])<=5]
        # Single unique mapping per row and order-consistent.
        if len(set(z['i'] for z in group))!=len(group) or len(set(z['j'] for z in group))!=len(group):continue
        group.sort(key=lambda z:z['i'])
        if any(x['j']>=y['j'] for x,y in zip(group,group[1:])):continue
        clusters.append((sum(z['matchingCells'] for z in group),len(group),sum(z['score'] for z in group)/len(group),group))
    clusters.sort(key=lambda x:x[:3],reverse=True)
    if not clusters:return {'status':'unresolved','rows':[],'inventoryDeduplicated':False}
    strength,n,quality,best=clusters[0]
    rival=next((z for z in clusters[1:] if abs(z[3][0]['offset']-best[0]['offset'])>6),None)
    if rival and strength<=rival[0]+2:return {'status':'ambiguous','rows':[],'inventoryDeduplicated':False}
    # Single row with only 3 supporting cells is review-only; demand four or very strong text.
    if n==1 and best[0]['matchingCells']<4 and quality<.87:return {'status':'unresolved','rows':[],'inventoryDeduplicated':False}
    return {'status':'review_overlap','rows':best,'offsetHalfPx':round(sum(z['offset'] for z in best)/n),'inventoryDeduplicated':False}

def capture_gate(link):
    """Review-only capture gate. Never grants permission to merge inventory IDs."""
    if link.get('status') != 'review_overlap':
        return 'retry_smaller_scroll'
    offset=link.get('offsetHalfPx')
    rows=link.get('rows',[])
    if not isinstance(offset,(int,float)) or not rows:
        return 'retry_smaller_scroll'
    if abs(offset)<=5:
        return 'no_progress'
    if offset<0:
        return 'retry_smaller_scroll'
    strong=[x for x in rows if x.get('matchingCells',0)>=4 and x.get('score',0)>=.85]
    if len(strong)<2:
        return 'review_partial_overlap'
    return 'review_contiguous_overlap'
