"""Conservative second-pass review of adjacent archived roster pages.

Uses actual name/location masks, independent visible-cell evidence, reciprocal
uniqueness and consecutive row geometry. Even passing links are review candidates,
not persistent player IDs or a deduplicated inventory.
"""
import importlib.util
import math
from pathlib import Path

spec = importlib.util.spec_from_file_location('refinement', Path(__file__).with_name('roster-refinement.py'))
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)
POLICY = 'strict-roster-overlap-v2'

def result(reason, rows=None, offset=None):
    return {'policy': POLICY, 'status': reason, 'rows': rows or [],
        'offsetHalfPx': offset, 'inventoryDeduplicated': False,
        'persistentIdentityVerified': False}

def index_rows(rows):
    if not isinstance(rows, list):
        raise ValueError('invalid row evidence')
    indexed = []
    for row in rows:
        y = row['heartY']
        if type(y) is not int or not 0 < y < 2772:
            raise ValueError('invalid row position')
        cells = row.get('cells', [])
        cols = [c.get('col') for c in cells]
        if any(type(c) is not int or not 1 <= c <= 5 for c in cols) or len(set(cols)) != len(cols):
            raise ValueError('duplicate or invalid cell column')
        indexed.append((y, dict(zip(cols, cells))))
    if any(b[0] <= a[0] for a,b in zip(indexed,indexed[1:])):
        raise ValueError('rows not strictly ordered')
    return indexed

def strong_scores(scores):
    return scores is not None and len(scores) == 2 and all(
        isinstance(v,(float,int)) and not isinstance(v,bool) and math.isfinite(v)
        and .78 <= v <= 1 for v in scores) and sum(scores)/2 >= .88

def known_species(cell):
    hint = cell.get('species')
    if isinstance(hint,dict) and hint.get('share',0)>=.85:
        return hint.get('label')
    return None

def conflicting(a,b):
    # These are negative-only signals. Agreement cannot establish identity.
    sp1,sp2 = known_species(a),known_species(b)
    if sp1 and sp2 and sp1 != sp2:
        return True
    h1,h2 = a.get('hearts'),b.get('hearts')
    # Only compare unambiguous fully visible fill states.
    solid = {'red','gold','gray'}
    if h1 and h2 and set(h1)<=solid and set(h2)<=solid and h1 != h2:
        return True
    return False

def review(im_a, im_b, rows_a, rows_b, proposal=None):
    if im_a.size != (640,1386) or im_b.size != (640,1386):
        return result('unsupported_layout')
    a,b = index_rows(rows_a),index_rows(rows_b)
    if not a or not b:
        return result('missing_row_evidence')
    if proposal is None:
        proposal = r.align_pages(im_a,im_b,rows_a,rows_b)
    if not isinstance(proposal,dict) or proposal.get('status') != 'review_overlap':
        return result('unresolved')
    off = proposal.get('offsetHalfPx')
    if type(off) not in (int,float) or not math.isfinite(off):
        return result('invalid_geometry')
    if abs(off)<=5:
        return result('no_progress')
    if not 5<off<=300:
        return result('invalid_geometry')
    proposed = proposal.get('rows')
    if not isinstance(proposed,list) or len(proposed)<2:
        return result('insufficient_shared_rows',offset=off)
    coords = []
    for item in proposed:
        if not isinstance(item,dict):
            return result('invalid_geometry',offset=off)
        i,j = item.get('i'),item.get('j')
        if type(i) is not int or type(j) is not int or not 0<=i<len(a) or not 0<=j<len(b):
            return result('invalid_geometry',offset=off)
        if abs((a[i][0]-b[j][0])/2-off)>9:
            return result('invalid_geometry',offset=off)
        coords.append((i,j))
    coords.sort()
    # Forward scroll must overlap a suffix of previous rows and prefix of current.
    if coords[-1][0]!=len(a)-1 or coords[0][1]!=0:
        return result('overlap_boundary_unverified',offset=off)
    if any(ni!=i+1 or nj!=j+1 for (i,j),(ni,nj) in zip(coords,coords[1:])):
        return result('nonconsecutive_rows',offset=off)
    if any(not 254<= (a[ni][0]-a[i][0])/2 <=280 or
           not 254<= (b[nj][0]-b[j][0])/2 <=280
           for (i,j),(ni,nj) in zip(coords,coords[1:])):
        return result('row_pitch_unverified',offset=off)
    cache={}
    def masks(page, idx, col, dy=0, dx=0):
        k=(page,idx,col,dy,dx)
        if k not in cache:
            img,rows=(im_a,a) if page==0 else (im_b,b)
            cache[k]=r.textstrip(img,rows[idx][0]//2,col-1,dy,dx)
        return cache[k]
    def scores(i,j,col):
        k=('scores',i,j,col)
        if k not in cache:
            first=masks(0,i,col)
            values=[r.text_scores(first,masks(1,j,col,dy,dx))
                for dy in (-4,-2,0,2,4) for dx in (-1,0,1)]
            values=[s for s in values if s and all(v is not None for v in s)]
            cache[k]=max(values,key=lambda x:(min(x),sum(x))) if values else None
        return cache[k]
    accepted=[]
    for i,j in coords:
        ca,cb=a[i][1],b[j][1]
        common=set(ca)&set(cb)
        if any(conflicting(ca[c],cb[c]) for c in common):
            return result('visible_attribute_conflict',offset=off)
        unique=[]
        for col in sorted(common):
            if ca[col].get('clipped') is not False or cb[col].get('clipped') is not False:
                continue
            s=scores(i,j,col)
            if not strong_scores(s):
                continue
            # Compare every other detected row in the same column, even when its
            # heart cell was missed: visible text can still be a rival.
            rival=[scores(i,k,col) for k in range(len(b)) if k!=j]
            rival += [scores(k,j,col) for k in range(len(a)) if k!=i]
            if any(v and min(v)>=.70 and sum(v)/2>=sum(s)/2-.12 for v in rival):
                continue
            unique.append({'col':col,'name':round(s[0],4),'location':round(s[1],4)})
        if len(unique)<4:
            return result('insufficient_unique_cells',offset=off)
        accepted.append({'i':i,'j':j,'previousHeartY':a[i][0],'currentHeartY':b[j][0],
            'offset':(a[i][0]-b[j][0])/2,'matchingCells':len(unique),
            'score':round(sum(x['name']+x['location'] for x in unique)/(2*len(unique)),4),
            'cellEvidence':unique})
    return result('review_contiguous_overlap',accepted,off)
