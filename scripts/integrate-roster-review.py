"""Phase 04.9: evidence-bound integration of private offline review reports.

No game input, live device, database, unique-inventory count, or release eligibility.
A row is a screenshot observation, not a persistent Pikmin identity.
"""
import argparse
import hashlib
import importlib.util
import json
import math
from pathlib import Path
from datetime import datetime, timezone

def load_module(name, filename):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(filename))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

variant=load_module('variant','strict-variant-reference.py')
status=load_module('status','review-strict-status-evidence.py')
ACCOUNTS=('main','c1','c2')
COLORS=set(status.s.SEED_COLORS)
HEARTS={'red','gold','gray','partial_red','partial_gold','mixed_gold_red'}

def require(ok,message):
    if not ok:raise ValueError(message)

def digest(raw):return hashlib.sha256(raw).hexdigest()
def canonical(value):return json.dumps(value,sort_keys=True,separators=(',',':')).encode()
def read(path):
    raw=path.read_bytes()
    return json.loads(raw.decode('utf-8-sig')),digest(raw)

def cell_key(x):
    a,n,y,c=(x.get(k) for k in ('account','page','heartY','col'))
    require(a in ACCOUNTS and type(n) is int and type(y) is int and 0<y<2772
        and type(c) is int and 1<=c<=5,'invalid roster locator')
    return a,n,y,c

def seed_key(x):
    a,n=x.get('account'),x.get('page');box=x.get('box')
    require(a in ACCOUNTS and type(n) is int and status.box_valid(box),'invalid seed locator')
    return a,n,tuple(box)

def archive_hash(root,a,folder,p,seen):
    name=p.get('file')
    require(isinstance(name,str) and Path(name).name==name and name.endswith('.png'),'invalid archive filename')
    sha=digest((root/(a+'-'+folder)/name).read_bytes())
    require(sha==p.get('sha256') and sha not in seen,'changed or repeated archive screenshot')
    seen.add(sha)
    return sha

def roster_index(root,base,seen):
    require(base.get('schema')=='roster-feature-review-v1' and base.get('automaticInventory') is False
        and set(base['accounts'])==set(ACCOUNTS),'invalid roster baseline')
    pages={};cells={};rows={};pairs=set();page_rows={}
    for a in ACCOUNTS:
        previous=None
        for p in base['accounts'][a]['pages']:
            n=p.get('page')
            require(type(n) is int and (a,n) not in pages and (previous is None or n>previous),'invalid page order')
            pages[a,n]=archive_hash(root,a,'decor-roster',p,seen)
            if previous is not None:pairs.add((a,previous,n))
            previous=n
            last=0;row_keys=[]
            for row in p['rows']:
                y=row['heartY']
                require(type(y) is int and last<y<2772,'invalid row order')
                last=y;row_keys.append(y);visible=0
                for cell in row['cells']:
                    k=cell_key({'account':a,'page':n,'heartY':y,'col':cell['col']})
                    require(k not in cells and type(cell.get('clipped')) is bool,'duplicate or invalid roster cell')
                    cells[k]=cell
                    visible+=not cell['clipped']
                rows[a,n,y]=visible
            page_rows[a,n]=row_keys
    return pages,cells,rows,pairs,page_rows

def annotation_scope(plan,train_name,bench_name,pages,cells,train_cells):
    excluded_pages=set();bench=set()
    for q in plan[train_name]:
        key=(q.get('account'),q.get('page'))
        require(key[0]=='main' and key in pages and pages[key]==q.get('sourceSha256'),'calibration archive mismatch')
        if train_cells:require(cell_key(q) in cells,'calibration cell missing')
        excluded_pages.add(key)
    for q in plan[bench_name]:
        key=cell_key(q)
        require(key[0] in ('c1','c2') and key in cells and key not in bench
            and pages[key[:2]]==q.get('sourceSha256'),'benchmark archive mismatch')
        bench.add(key)
    return excluded_pages,bench

def exact_queue(entries,keyfn,expected,label):
    found={}
    for x in entries:
        k=keyfn(x['locator'])
        require(k in expected and k not in found,'unexpected or duplicate '+label+' locator')
        found[k]=x
    require(set(found)==expected,'missing '+label+' observations')
    return found

def label(x):return x.get('label') if isinstance(x,dict) else None
def consensus(values):
    vals=sorted({v for v in values if isinstance(v,str) and v})
    return {'candidate':vals[0] if len(vals)==1 else None,'alternatives':vals,
        'status':'conflict' if len(vals)>1 else 'candidate' if vals else 'unknown','verified':False}

def status_value(x,kind):
    require(x.get('verified') is False and 'candidate' in x,'invalid or verified status claim')
    val=x['candidate']
    if val is None:
        require(x.get('status')=='needs_review','invalid abstention')
        return None
    require(x.get('status')=='visual_candidate_for_review','invalid candidate state')
    if kind=='favorite':
        require(val is True,'nonfavorite cannot be inferred')
        return True
    require(isinstance(val,dict) and val.get('friendshipPoints') is None,'hidden friendship claim')
    slots=val.get('slots')
    require(isinstance(slots,list) and 1<=len(slots)<=4 and all(v in HEARTS for v in slots)
        and val.get('visibleSlots')==len(slots)
        and val.get('fullRed')==slots.count('red') and val.get('fullGold')==slots.count('gold')
        and val.get('emptyGray')==slots.count('gray')
        and val.get('partialOrMixed')==sum(v not in ('red','gold','gray') for v in slots),
        'invalid heart slots')
    return slots

def variant_value(entry,cell,catalog):
    require(entry.get('scopeVerified') is False,'verified scope claim')
    expected=(cell.get('expandedCategoryHint') or cell.get('refinedCategory') or label(cell.get('categoryHint')),
        cell.get('expandedSpeciesHint') or label(cell.get('species')))
    require((entry.get('categoryHint'),entry.get('speciesHint'))==expected,'variant scope does not match baseline')
    d=entry['decision'];require(d.get('exactVariantVerified') is False and 'candidate' in d,'invalid or verified variant claim')
    v=d['candidate']
    if v is None:
        require(d.get('status')=='needs_review','invalid variant abstention')
        return None
    require(isinstance(v,dict) and (v.get('category'),v.get('species'))==expected
        and (v.get('category'),v.get('species'),v.get('series')) in catalog
        and catalog[(v.get('category'),v.get('species'),v.get('series'))]==v.get('kind')
        and d.get('status')=='exact_variant_candidate_for_review'
        and d.get('rareStatus')==('rare_candidate' if v['kind']=='rare' else 'nonrare_candidate'),
        'variant candidate contradicts catalog or scope')
    return {k:v[k] for k in ('category','species','series','kind')}

def seed_value(entry,stage):
    d=entry['decision']
    require(d.get('verified') is False and 'candidate' in d,'invalid or verified seed claim')
    v=d['candidate']
    if v is None:
        require(d.get('status')=='needs_review','invalid seed abstention')
        return None
    require(d.get('status')=='visual_candidate_for_review' and isinstance(v,dict)
        and v.get('stage')==stage and v.get('sourceCategory') is None
        and d.get('stageSource')=='manually_reviewed_archive_page','invalid seed stage or source claim')
    t,c=v.get('seedType'),v.get('color')
    require((t=='normal' and c in COLORS) or (t in ('gold','large') and c is None),'invalid seed type/color')
    return {'seedType':t,'color':c,'stage':stage,'sourceCategory':None}

def integrate(root,baseline,variant_plan,status_plan,vr,sr,hashes):
    # Reports are generated by the preceding offline tools. Hashes bind their
    # inputs, not a digital signature proving their authenticity or accuracy.
    require(vr.get('schema')=='strict-roster-evidence-v1' and sr.get('schema')=='strict-status-evidence-v1'
        and all(x.get('source')=='archived_review_only' and x.get('automaticInventory') is False
            and x.get('liveDeviceValidated') is False for x in (vr,sr))
        and vr.get('inventoryDeduplicated') is False and vr.get('exactVariantsConfirmed')==0
        and sr.get('inventoryApplied')==0 and sr.get('friendshipPointsVerified') is False
        and sr.get('favoriteAbsenceVerified') is False and sr.get('seedGridAutomaticallyLocated') is False,
        'unsafe or unsupported evidence reports')
    require(variant_plan.get('schema')=='strict-variant-labels-v1'
        and status_plan.get('schema')=='status-evidence-labels-v1','unsupported annotations')
    require(vr['evidence'].get('priorSha256')==sr['evidence'].get('priorSha256')==hashes['baseline']
        and vr['evidence'].get('annotationSha256')==hashes['variantAnnotations']
        and sr['evidence'].get('annotationSha256')==hashes['statusAnnotations'],'report input hash mismatch')
    cat=variant.catalog()
    cat_hash=digest(canonical(cat))
    require(vr['evidence'].get('catalogSha256')==cat_hash,'catalog evidence changed')
    catalog={(v['category'],v['species'],v['series']):v['kind'] for v in cat}
    categories={v['category'] for v in cat}
    seen=set()
    pages,cells,rows,pairs,page_rows=roster_index(root,baseline,seen)
    vc,vb=annotation_scope(variant_plan,'training','benchmark',pages,cells,True)
    sc,sb=annotation_scope(status_plan,'rosterTraining','rosterBenchmark',pages,cells,False)
    vq=exact_queue(vr['reviewQueue'],cell_key,{k for k in cells if k[:2] not in vc and k not in vb},'variant')
    sq=exact_queue(sr['rosterReviewQueue'],cell_key,{k for k in cells if k[:2] not in sc and k not in sb},'status')
    # Validate even excluded report rows; don't accidentally treat benchmark or
    # calibration predictions as operational review candidates.
    vd={k:variant_value(x,cells[k],catalog) for k,x in vq.items()}
    sd={k:(status_value(x['hearts'],'hearts'),status_value(x['favorite'],'favorite')) for k,x in sq.items()}
    excluded=vc|sc;bench=vb|sb
    observations={};excluded_count=0
    for k,c in sorted(cells.items()):
        if k[:2] in excluded or k in bench:
            excluded_count+=1;continue
        species=consensus([label(c.get('species')),c.get('expandedSpeciesHint')])
        category=consensus([label(c.get('categoryHint')),c.get('refinedCategory'),c.get('expandedCategoryHint')])
        require(all(v in COLORS for v in species['alternatives']) and all(v in categories for v in category['alternatives']),
            'unknown roster visual scope')
        hearts,favorite=sd[k]
        old=c.get('hearts')
        old=old if isinstance(old,list) and 1<=len(old)<=4 and all(v in HEARTS for v in old) else None
        issues=[]
        if species['status']=='conflict':issues.append('species_conflict')
        if category['status']=='conflict':issues.append('category_conflict')
        if old is not None and hearts is not None and old!=hearts:issues.append('visible_heart_conflict')
        v=vd[k]
        if v and (v['category']!=category['candidate'] or v['species']!=species['candidate']):
            issues.append('variant_scope_conflict')
        if c['clipped']:issues.append('clipped_cell')
        if c['clipped']:
            for field in (species,category):
                field['candidate']=None
                if field['status']!='conflict':field['status']='unknown'
        v_final=v if not c['clipped'] and 'variant_scope_conflict' not in issues else None
        h_final=hearts if not c['clipped'] and 'visible_heart_conflict' not in issues else None
        f_final=True if not c['clipped'] and favorite is True else None
        for field,value in [('species',species['candidate']),('category',category['candidate']),
            ('variant',v_final),('hearts',h_final),('favorite',f_final)]:
            if value is None:issues.append(field+'_unresolved')
        loc=dict(zip(('account','page','heartY','col'),k));loc['sourceSha256']=pages[k[:2]]
        observations[k]={'locator':loc,'observationKind':'roster_cell','identityVerified':False,
            'species':species,'category':category,'variantCandidate':v_final,
            'heartSlotsCandidate':h_final,'favoriteCandidate':f_final,
            'possibleFavoriteProtection':favorite is True or c.get('favorite')=='star_candidate',
            'favoriteEvidence':{'strictPositive':favorite is True,'priorPositive':c.get('favorite')=='star_candidate'},
            'priorHeartSlots':old,'strictHeartSlots':hearts,'friendshipPoints':None,
            'issues':issues,'overlapLinks':[],'manualReviewRequired':True,'releaseEligible':False}
    gray=[];gray_seen=set()
    for x in sr['grayRecoveryQueue']:
        k=cell_key(x['locator'])
        require(k not in cells and k not in gray_seen and rows.get(k[:3],0)>=3 and k[:2] not in sc,
            'invalid gray recovery locator')
        gray_seen.add(k)
        require(status_value(x['decision'],'hearts')==['gray'] and x['decision'].get('recoveryOnly') is True,
            'invalid gray recovery evidence')
        if k[:2] in excluded:continue
        loc=dict(zip(('account','page','heartY','col'),k));loc['sourceSha256']=pages[k[:2]]
        gray.append({'locator':loc,'observationKind':'gray_recovery_candidate','identityVerified':False,
            'heartSlotsCandidate':['gray'],'manualReviewRequired':True,'releaseEligible':False,'inventoryApplied':0})
    # Keep links, not merged objects. A conflicting edge is retained for review
    # and must not be used as a proposed equivalent observation.
    links=[];seen_pairs=set()
    for link in vr['links']:
        a,p,n=(link.get(k) for k in ('account','previousPage','currentPage'));pair=(a,p,n)
        require(pair in pairs and pair not in seen_pairs
            and link.get('previousSha256')==pages[a,p] and link.get('currentSha256')==pages[a,n]
            and link.get('inventoryDeduplicated') is False and link.get('persistentIdentityVerified') is False,
            'invalid overlap page binding')
        seen_pairs.add(pair)
        if link.get('status')!='review_contiguous_overlap':
            require(not link.get('rows'),'unexpected rejected overlap rows');continue
        lr=link.get('rows',[]);off=link.get('offsetHalfPx')
        require(type(off) in (int,float) and math.isfinite(off) and 5<off<=300 and len(lr)>=2,'invalid overlap geometry')
        ra=page_rows[a,p];rb=page_rows[a,n];last=None;used=set()
        for row in lr:
            i,j=row.get('i'),row.get('j')
            require(type(i) is int and type(j) is int and 0<=i<len(ra) and 0<=j<len(rb)
                and row.get('previousHeartY')==ra[i] and row.get('currentHeartY')==rb[j]
                and abs((ra[i]-rb[j])/2-off)<=9 and (last is None or (i,j)==(last[0]+1,last[1]+1)),
                'invalid overlap row binding')
            if last is None:require(j==0,'overlap must begin at next-page prefix')
            else:require(254<=(ra[i]-ra[last[0]])/2<=280 and 254<=(rb[j]-rb[last[1]])/2<=280,'invalid overlap row pitch')
            last=(i,j);ev=row['cellEvidence']
            require(4<=len(ev)<=5 and row.get('matchingCells')==len(ev),'invalid overlap support')
            for e in ev:
                c=e.get('col');left=(a,p,ra[i],c);right=(a,n,rb[j],c)
                require(left in cells and right in cells and not cells[left]['clipped'] and not cells[right]['clipped']
                    and (left,right) not in used and all(type(e.get(k)) in (int,float) and .78<=e[k]<=1 for k in ('name','location'))
                    and (e['name']+e['location'])/2>=.88,'invalid overlap cell evidence')
                used.add((left,right))
                if left not in observations or right not in observations:continue
                x,y=observations[left],observations[right]
                conflicts=[field for field in ('variantCandidate','heartSlotsCandidate')
                    if x[field] is not None and y[field] is not None and x[field]!=y[field]]
                conflicts += [field for field in ('species','category') if x[field]['candidate'] is not None
                    and y[field]['candidate'] is not None and x[field]['candidate']!=y[field]['candidate']]
                if any(issue in ('species_conflict','category_conflict','visible_heart_conflict','variant_scope_conflict') for z in (x,y) for issue in z['issues']):conflicts.append('local_evidence_conflict')
                idx=len(links)
                links.append({'left':x['locator'],'right':y['locator'],'status':'conflicting_evidence' if conflicts else 'possible_overlap_only',
                    'conflicts':conflicts,'identityVerified':False,'nameSimilarity':e['name'],'locationSimilarity':e['location']})
                for z in (x,y):
                    z['overlapLinks'].append(idx)
                    if conflicts and 'overlap_conflict' not in z['issues']:z['issues'].append('overlap_conflict')
        require(last[0]==len(ra)-1,'overlap must end at previous-page suffix')
    require(seen_pairs==pairs,'missing adjacent-page evidence')
    seed_expected={}
    seed_pages=set()
    for p in status_plan['seedPages']:
        a,n=p.get('account'),p.get('page')
        require(a in ACCOUNTS and type(n) is int and (a,n) not in seed_pages
            and p.get('stageReviewed') is True and p.get('stage') in ('stored','planted'),'invalid seed page scope')
        seed_pages.add((a,n))
        sha=archive_hash(root,a,'seedlings',p,seen)
        boxes=[]
        require(not (any(c.get('role')=='training' for c in p['cards']) and any(c.get('role')!='training' for c in p['cards'])),
            'seed query overlaps calibration page')
        for card in p['cards']:
            box=card.get('box')
            require(status.box_valid(box) and not any(status.intersect(box,b) for b in boxes)
                and card.get('locationReviewed') is True and card.get('role') in ('training','benchmark','review'),
                'invalid or overlapping seed card')
            boxes.append(box)
            if card['role']=='review':
                require(card.get('label') is None,'unlabeled seed review expected')
                seed_expected[a,n,tuple(box)]=(sha,p['stage'])
    require(sr['evidence'].get('archiveSha256')==digest(json.dumps(sorted(seen)).encode()),'status archive hash mismatch')
    seeds=exact_queue(sr['seedReviewQueue'],seed_key,set(seed_expected),'seed')
    seed_review=[]
    for k,x in sorted(seeds.items()):
        sha,stage=seed_expected[k];value=seed_value(x,stage)
        loc={'account':k[0],'page':k[1],'box':list(k[2]),'sourceSha256':sha}
        seed_review.append({'locator':loc,'observationKind':'seed_card','candidate':value,
            'stage':stage,'stageSource':'manually_reviewed_archive_page','verified':False,'manualReviewRequired':True,
            'reason':x['decision'].get('reason') if value is None else None,'inventoryApplied':0})
    items=list(observations.values())
    return {'schema':'unified-pikmin-review-v1','source':'archived_review_only',
        'createdAt':datetime.now(timezone.utc).isoformat(),'evidence':{**hashes,'catalogSha256':cat_hash,
            'archiveSha256':sr['evidence']['archiveSha256']},
        'automaticInventory':False,'inventoryDeduplicated':False,'inventoryApplied':0,
        'liveDeviceValidated':False,'uniqueInventoryCount':None,'releaseEligibleCount':0,
        'counts':{'baselineObservations':len(cells),'excludedCalibrationOrBenchmarkCells':excluded_count,
            'rosterReviewObservations':len(items),'grayRecoveryCandidates':len(gray),
            'seedReviewObservations':len(seed_review),'possibleOverlapLinks':sum(x['status']=='possible_overlap_only' for x in links),
            'conflictingOverlapLinks':sum(x['status']=='conflicting_evidence' for x in links),
            'rosterWithConflicts':sum(any('conflict' in q for q in x['issues']) for x in items),
            'rosterWithUnresolvedFields':sum(any(q.endswith('_unresolved') for q in x['issues']) for x in items)},
        'rosterReview':items,'grayRecoveryReview':gray,'seedReview':seed_review,'overlapReview':links}

def run(root,prior,variant_labels,status_labels,variant_report,status_report,out):
    values={};hashes={}
    for name,path in [('baseline',prior),('variantAnnotations',variant_labels),('statusAnnotations',status_labels),
                      ('variantReport',variant_report),('statusReport',status_report)]:
        values[name],hashes[name]=read(path)
    report=integrate(root,values['baseline'],values['variantAnnotations'],values['statusAnnotations'],
        values['variantReport'],values['statusReport'],hashes)
    out.mkdir(parents=True,exist_ok=True)
    with (out/'unified-review.json').open('x',encoding='utf-8',newline='\n') as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser()
    for k in ('source','prior','variant_labels','status_labels','variant_report','status_report','output'):
        p.add_argument(k,type=Path)
    a=p.parse_args()
    print(json.dumps(run(a.source,a.prior,a.variant_labels,a.status_labels,a.variant_report,a.status_report,a.output)['counts'],ensure_ascii=False))
