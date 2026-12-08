"""Offline roster page overlap diagnostics; does not identify or count Pikmin."""
import argparse, hashlib, json, re
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter, ImageStat

def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()

def features(im):
    # Match the scrolling content, not the fixed account header or footer.
    w,h=im.size
    crop=im.crop((round(w*.06),round(h*.25),round(w*.94),round(h*.91)))
    return crop.convert('L').resize((176,366),Image.Resampling.LANCZOS).filter(ImageFilter.FIND_EDGES)

def compare(a,b):
    # Compare overlapping rows at every plausible displacement, using edge texture
    # so white background cannot alone yield a reliable match.
    w,h=a.size
    scores=[]
    for dy in range(0,h-65):
        n=h-dy
        x=a.crop((3,dy+3,w-3,h-3))
        y=b.crop((3,3,w-3,n-3))
        denom=ImageStat.Stat(x).mean[0]+ImageStat.Stat(y).mean[0]
        if denom<5: continue
        error=ImageStat.Stat(ImageChops.difference(x,y)).mean[0]/denom
        # a short overlap is weaker than a similarly close long overlap
        score=error+.035*dy/h
        scores.append((score,dy,error,denom))
    if not scores: return {'status':'review','reason':'insufficient_texture'}
    scores.sort()
    best,dy,err,texture=scores[0]
    other=next((x for x in scores[1:] if abs(x[1]-dy)>5),None)
    margin=(other[0]-best) if other else 0
    # Conservative confidence: all non-confident pairs remain explicit review items.
    status='likely_same_view' if dy<=2 and err<.19 else 'likely_overlap' if err<.32 and margin>.018 and dy>2 else 'review'
    return {'status':status,'offsetPxApprox':round(dy/366*0.66*2772),'normalizedError':round(err,4),'alternativeMargin':round(margin,4),'texture':round(texture,2)}

def scan(folder):
    files=sorted((p for p in folder.iterdir() if p.is_file() and re.fullmatch(r'\d{2,4}\.png',p.name)),key=lambda p:int(p.stem))
    if not files: raise ValueError('no numbered PNG files')
    pages=[]; previous=None;seen={}
    for p in files:
        digest=sha(p)
        with Image.open(p) as im:
            im.load()
            if im.width<100 or im.height<100: raise ValueError('invalid screenshot '+p.name)
            f=features(im)
            item={'page':int(p.stem),'file':p.name,'sha256':digest,'width':im.width,'height':im.height}
        if digest in seen:
            item['comparison']={'status':'exact_duplicate','matchesPage':seen[digest]}
        elif previous is not None:
            item['comparison']=compare(previous,f)
        else:
            item['comparison']={'status':'first'}
        seen.setdefault(digest,item['page']);pages.append(item);previous=f
    counts={}
    for p in pages:
        k=p['comparison']['status'];counts[k]=counts.get(k,0)+1
    return {'pages':pages,'counts':counts,'note':'Screen overlap diagnostics only; not proof of individual identity or complete roster coverage.'}

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('root',type=Path);ap.add_argument('output',type=Path);a=ap.parse_args()
    out={'schema':'roster-image-diagnostics-v1','accounts':{x:scan(a.root/(x+'-decor-roster')) for x in ('main','c1','c2')}}
    a.output.parent.mkdir(parents=True,exist_ok=True)
    temp=a.output.with_suffix('.tmp');temp.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8');temp.replace(a.output)
    print(json.dumps({x:{'pages':len(v['pages']),'counts':v['counts']} for x,v in out['accounts'].items()}))
