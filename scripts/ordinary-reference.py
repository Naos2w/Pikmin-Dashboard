"""Ordinary accessory family suggestions and low-heart/white-eye diagnostics.
All outputs are observations for human review, never inventory identities.
"""
from PIL import Image,ImageChops
from collections import Counter
import math

CENTERS=(89,204,320,436,551)
def pale_badge(r,g,b):
    return r>=195 and g>=192 and b<=218 and abs(r-g)<70 and min(r,g)-b>=27
def body_pixels(im,col,y):
    x=CENTERS[col-1];y=round(y/2)
    # Lower accessory-bearing region. A clipped leaf is okay; clipped body is not.
    if y-111<326 or y-58>1250:return None
    z=im.crop((x-43,y-111,x+43,y-58)).convert('RGB')
    return z
def features(z):
    if z is None:return None
    w,h=z.size;p=z.load();mask=[]
    hues=Counter();rows=[]
    for y in range(h):
        xs=[]
        for x in range(w):
            r,g,b=p[x,y];mx=max(r,g,b);mn=min(r,g,b)
            ink=mn<222 and not pale_badge(r,g,b) and not(x>w-14 and y>h-18)
            mask.append(255 if ink else 0)
            if not ink:continue
            xs.append(x)
            if mx<110:k='dark'
            elif mx-mn<30:k='gray'
            elif r-g>=18 and g-b>=15:k='brown'
            elif r-g>=35 and r-b>=30:k='red'
            elif b-r>=25 and b-g>=14:k='blue'
            elif g-r>=25 and b-r>=25:k='cyan'
            elif r>=145 and b>=100 and r-g>=30:k='pink'
            elif g-r>=15 and g-b>=15:k='green'
            elif r>=160 and g>=130 and b<145:k='yellow'
            else:k='other'
            hues[k]+=1
        rows.append(len(xs)/w)
    if sum(hues.values())<100:return None
    mm=Image.new('L',(w,h));mm.putdata(mask)
    small=list(mm.resize((16,12),Image.Resampling.BOX).getdata())
    n=sum(hues.values())
    hist=[hues[k]/n for k in ('dark','gray','brown','red','blue','cyan','pink','green','yellow','other')]
    widths=[sum(rows[i:i+8])/len(rows[i:i+8]) for i in range(0,h,8)]
    return {'mask':small,'hist':hist,'widths':widths,'ink':n/(w*h),'bottomWidth':sum(rows[h//2:])/len(rows[h//2:])}
def distance(a,b):
    shape=sum(abs(x-y) for x,y in zip(a['mask'],b['mask']))/(255*len(a['mask']))
    width=sum(abs(x-y) for x,y in zip(a['widths'],b['widths']))/len(a['widths'])
    color=sum(abs(x-y) for x,y in zip(a['hist'],b['hist']))/2
    return .50*shape+.30*width+.20*color
def accessory_hint(category,feat,templates,species=None):
    if feat is None:return None
    candidates=[t for t in templates if t['category']==category]
    if len({t['series'] for t in candidates})<2:return None
    by={}
    for t in candidates:
        # Known species is just a small tie-breaker, never a required assumption.
        d=distance(feat,t['feature'])+(.012 if species and species!=t['species'] else 0)
        by[t['series']]=min(d,by.get(t['series'],1))
    ranked=sorted(by.items(),key=lambda x:x[1])
    name,best=ranked[0];margin=ranked[1][1]-best
    if best>.25 or margin<.025:return None
    return {'label':name,'distance':round(best,4),'margin':round(margin,4),'status':'ordinary_family_suggestion_only','rareStatus':'unverified'}
def gray_heart_mask(im,x,y):
    crop=im.crop((round(x)-9,round(y)-9,round(x)+9,round(y)+9))
    mask=Image.new('1',crop.size);mask.putdata([255 if 209<=r<=239 and max(r,g,b)-min(r,g,b)<=13 else 0 for r,g,b in crop.getdata()])
    return mask
def colored_heart_mask(im,x,y):
    crop=im.crop((round(x)-9,round(y)-9,round(x)+9,round(y)+9))
    mask=Image.new('1',crop.size);mask.putdata([255 if (r>=205 and 65<=g<=148 and 60<=b<=150 and r-g>=75 and abs(g-b)<=26) or (r>=231 and 163<=g<=236 and 65<=b<=139 and g-b>=60) else 0 for r,g,b in crop.getdata()])
    return mask
def overlap(a,b):
    u=ImageChops.logical_or(a,b).histogram()[255]
    return ImageChops.logical_and(a,b).histogram()[255]/u if u else 0
def gray_only_heart(im,col,y,templates):
    # Only evaluate one empty-heart slot at an already established five-column row.
    # Absence of color alone cannot establish a Pikmin or a friendship level.
    x=CENTERS[col-1];y=round(y/2)
    best=0
    for dx in (-2,0,2):
        for dy in (-2,0,2):
            z=gray_heart_mask(im,x+dx,y+dy);n=z.histogram()[255]
            if not 75<=n<=205:continue
            best=max(best,max((overlap(t,z) for t in templates),default=0))
    return {'label':'gray','score':round(best,4),'status':'gray_slot_suggestion_only'} if best>=.75 else None

def blobs(mask,w,h):
    points=set(mask);out=[]
    while points:
        z=points.pop();todo=[z];pp=[]
        while todo:
            i=todo.pop();y,x=divmod(i,w);pp.append((x,y))
            for xx,yy in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                j=yy*w+xx
                if 0<=xx<w and 0<=yy<h and j in points:points.remove(j);todo.append(j)
        if 6<=len(pp)<=100:
            xs,ys=zip(*pp);out.append((sum(xs)/len(xs),sum(ys)/len(ys),len(pp),max(xs)-min(xs)+1,max(ys)-min(ys)+1))
    return out
def white_eye_hint(im,col,y):
    x=CENTERS[col-1];y=round(y/2)
    if y-108<326 or y-62>1250:return None
    z=im.crop((x-25,y-108,x+25,y-62));w,h=z.size;pix=list(z.getdata())
    red=[i for i,(r,g,b) in enumerate(pix) if r>=185 and 47<=g<=145 and 57<=b<=150 and r-g>=65 and abs(g-b)<45]
    for a in blobs(red,w,h):
        for b in blobs(red,w,h):
            ax,ay,na,aw,ah=a;bx,by,nb,bw,bh=b
            if not 6<=bx-ax<=18 or abs(ay-by)>3 or min(na,nb)/max(na,nb)<.50 or max(aw,ah,bw,bh)>11:continue
            cx=round((ax+bx)/2);cy=round((ay+by)/2)
            # Grey body below the distinct red eyes, no broad red body or costume.
            body=[pix[yy*w+xx] for yy in range(cy+5,min(h,cy+19)) for xx in range(max(0,cx-5),min(w,cx+6))]
            if len(body)<50:continue
            gray=sum(1 for rgb in body if 100<=min(rgb)<=222 and max(rgb)-min(rgb)<=37)
            if gray/len(body)<.29 or len(red)>na+nb+25:continue
            return {'label':'white','status':'paired_red_eye_gray_body_suggestion_only','grayFraction':round(gray/len(body),3)}
    return None
