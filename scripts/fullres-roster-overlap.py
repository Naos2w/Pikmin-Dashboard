"""Experimental full-resolution, adjacent roster overlap review.

Maintains strict two-row, four-unique-cell and reciprocal-rival thresholds.
Uses exact source-resolution text masks, not OCR. A passing result is only
a review candidate and cannot establish identity or deduplicated inventory.
"""
import importlib.util
from pathlib import Path
from PIL import ImageChops

spec=importlib.util.spec_from_file_location('strict',Path(__file__).with_name('strict-roster-overlap.py'))
s=importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)
POLICY='fullres-roster-overlap-v1-experimental'
CENTERS=(178,408,640,872,1102)
# Fixed experimental masks: 225 preserves pale antialiasing, 165 is a
# second dark-ink channel. The thresholds were selected on a calibration pair,
# not an independent benchmark; neither replaces the existing strict reviewer.
EDGE_THRESHOLD=225
CORE_THRESHOLD=165

def result(status, rows=None, offset=None):
    return {'policy':POLICY,'status':status,'rows':rows or [],
            'offsetHalfPx':offset,'inventoryDeduplicated':False,
            'persistentIdentityVerified':False}

def review(im_a,im_b,rows_a,rows_b):
    if im_a.size!=(1280,2772) or im_b.size!=(1280,2772):
        return result('unsupported_layout')
    a,b=s.index_rows(rows_a),s.index_rows(rows_b)
    if not a or not b:
        return result('missing_row_evidence')
    # Only edge rows explicitly marked clipped may be excluded from the
    # mapping. Keep every detected row, including those edges, as rivals.
    def visible_block(rows):
        ids=[i for i,(_,cells) in enumerate(rows)
             if sum(c.get('clipped') is False for c in cells.values())>=4]
        if not ids or ids!=list(range(ids[0],ids[-1]+1)):
            return None
        for i,(_,cells) in enumerate(rows):
            if i not in ids and (not cells or any(c.get('clipped') is not True for c in cells.values())):
                return None
        return ids
    ia,ib=visible_block(a),visible_block(b)
    if ia is None or ib is None:
        return result('unverified_visible_boundary')
    imgs=(im_a.convert('L'),im_b.convert('L'))
    cache={}
    def masks(page,row,col,dy=0,dx=0,threshold=EDGE_THRESHOLD):
        k=(page,row,col,dy,dx,threshold)
        if k not in cache:
            y=(a,b)[page][row][0]+dy
            x=CENTERS[col-1]+dx
            cache[k]=None if y-78<652 or y+78>2500 else [
                imgs[page].crop((x-94,y+l,x+94,y+h)).point(
                    lambda v:255 if v<threshold else 0).convert('1')
                for l,h in ((-78,-32),(34,78))]
        return cache[k]
    def score(i,j,col,dy=0,dx=0,threshold=EDGE_THRESHOLD):
        first,second=masks(0,i,col,threshold=threshold),masks(1,j,col,dy,dx,threshold)
        if first is None or second is None:
            return None
        values=[]
        for x,y in zip(first,second):
            union=ImageChops.logical_or(x,y).histogram()[255]
            if union<160 or union>x.width*x.height*.48:
                return None
            values.append(ImageChops.logical_and(x,y).histogram()[255]/union)
        return values
    def best(i,j,col,threshold=EDGE_THRESHOLD):
        k=('best',i,j,col,threshold)
        if k not in cache:
            values=[v for dy in range(-4,5) for dx in (-1,0,1)
                    if (v:=score(i,j,col,dy,dx,threshold)) is not None]
            cache[k]=max(values,key=lambda v:(min(v),sum(v))) if values else None
        return cache[k]
    if all(x[0]==y[0] for x,y in zip(a,b)) and len(a)==len(b):
        # Same row coordinates alone cannot show no progress; text must agree.
        if sum(s.strong_scores(best(i,i,c)) for i in range(len(a)) for c in range(1,6))>=max(4,4*len(a)):
            return result('no_progress')
    accepted=[]
    for n in range(2,min(len(ia),len(ib))+1):
        coords=list(zip(ia[-n:],ib[:n]))
        offsets=[(a[i][0]-b[j][0])/2 for i,j in coords]
        offset=sum(offsets)/n
        if not 5<offset<=300 or any(abs(v-offset)>9 for v in offsets):
            continue
        if any(not 254<=(a[ni][0]-a[i][0])/2<=280 or
               not 254<=(b[nj][0]-b[j][0])/2<=280
               for (i,j),(ni,nj) in zip(coords,coords[1:])):
            continue
        evidence=[]
        for i,j in coords:
            ca,cb=a[i][1],b[j][1]
            common=set(ca)&set(cb)
            if any(s.conflicting(ca[c],cb[c]) for c in common):
                break
            # Every supporting column on a row must agree on a common
            # registration, rather than selecting independent lucky shifts.
            candidates=[]
            for dy in range(-4,5):
                for dx in (-1,0,1):
                    cols=[]
                    for c in sorted(common):
                        if ca[c].get('clipped') is not False or cb[c].get('clipped') is not False:
                            continue
                        v=score(i,j,c,dy,dx)
                        if not s.strong_scores(v):
                            continue
                        core=score(i,j,c,dy,dx,CORE_THRESHOLD)
                        if core is None or min(core)<.70 or sum(core)/2<.80:
                            continue
                        # A plausible competing cell in either mask remains
                        # a rival. Pale text alone cannot grant uniqueness.
                        rival=False
                        for threshold,target in ((EDGE_THRESHOLD,v),(CORE_THRESHOLD,core)):
                            choices=[best(i,k,c,threshold) for k in range(len(b)) if k!=j]
                            choices += [best(k,j,c,threshold) for k in range(len(a)) if k!=i]
                            if any(w and min(w)>=.70 and sum(w)/2>=sum(target)/2-.12 for w in choices):
                                rival=True;break
                        if rival:
                            continue
                        cols.append({'col':c,'name':round(v[0],4),'location':round(v[1],4),
                                     'coreName':round(core[0],4),'coreLocation':round(core[1],4)})
                    if len(cols)>=4:
                        quality=sum(c['name']+c['location'] for c in cols)/(2*len(cols))
                        candidates.append((len(cols),quality,-abs(dy),-abs(dx),dy,dx,cols))
            if not candidates:
                break
            count,quality,_,_,dy,dx,cols=max(candidates,key=lambda c:c[:4])
            evidence.append({'i':i,'j':j,'previousHeartY':a[i][0],'currentHeartY':b[j][0],
                'matchingCells':count,'score':round(quality,4),'registrationFullPx':[dx,dy],
                'cellEvidence':cols})
        if len(evidence)==n:
            accepted.append((offset,evidence))
    if len(accepted)!=1:
        return result('ambiguous' if accepted else 'unresolved')
    offset,evidence=accepted[0]
    # Each row registration must agree with one common scroll displacement.
    shifts=[r['previousHeartY']-r['currentHeartY']-r['registrationFullPx'][1] for r in evidence]
    if max(shifts)-min(shifts)>6:
        return result('registration_conflict')
    return result('review_contiguous_overlap',evidence,round(offset,2))
