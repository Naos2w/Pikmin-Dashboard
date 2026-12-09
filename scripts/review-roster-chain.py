"""Resumable, single-account supervised roster coverage review.

No device access, credentials, publishing, inventory changes or identity claims.
Replays hash-bound evidence and strict full-resolution overlap on every resume.
Ordinals are temporary screen-row positions, NOT unique Pikmin IDs.
"""
import argparse
import hashlib
import importlib.util
from io import BytesIO
import json
from datetime import datetime
from pathlib import Path
import re
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'records' / 'local-readonly-capture'
SCHEMA = 'local-roster-chain-v1'
JOB = re.compile(r'local-[a-f0-9-]{36}')
NAME = re.compile(r'[a-z0-9][a-z0-9-]{7,100}')
SHA = re.compile(r'[a-f0-9]{64}')
REQUEST = re.compile(r'[a-f0-9]{12}')
PACKAGES = {'main':'com.nianticlabs.pikmin','c1':'com.pikmin.c1','c2':'com.pikmin.c2'}
spec = importlib.util.spec_from_file_location(
    'fullres', Path(__file__).with_name('fullres-roster-overlap.py'))
overlap = importlib.util.module_from_spec(spec)
spec.loader.exec_module(overlap)

def require(ok, message):
    if not ok:
        raise ValueError(message)

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def local_file(path, parent):
    require(path.is_file() and not path.is_symlink() and
            path.resolve().parent == parent.resolve(), 'Unsafe or missing evidence file')
    return path.read_bytes()

def date(value):
    require(isinstance(value, str), 'Invalid capture timestamp')
    parsed = datetime.fromisoformat(value.replace('Z','+00:00'))
    require(parsed.tzinfo is not None, 'Timestamp must include timezone')
    return parsed

def load_page(root, job):
    require(isinstance(job, str) and JOB.fullmatch(job), 'Invalid capture job ID')
    folder = root / job
    require(folder.is_dir() and not folder.is_symlink() and
            folder.resolve().parent == root.resolve(), 'Invalid capture folder')
    mraw = local_file(folder/'manifest.json', folder)
    rraw = local_file(folder/'review.json', folder)
    m, r = json.loads(mraw), json.loads(rraw)
    require(m.get('schema') == 'local-viewport-evidence-v1'
            and m.get('id') == job and m.get('source') == 'local_readonly_diagnostic'
            and m.get('host') in ('PC1','PC2')
            and m.get('account') in PACKAGES
            and m.get('packageName') == PACKAGES[m['account']]
            and m.get('coordination') == 'single_host_local_lock'
            and m.get('screenType') == 'unreviewed', 'Invalid capture manifest')
    require(r.get('schema') == 'local-viewport-review-v1'
            and r.get('source') == 'local_readonly_diagnostic'
            and r.get('sourceJobId') == job
            and r.get('host') == m['host'] and r.get('account') == m['account']
            and r.get('screenType') == 'roster'
            and r.get('screenTypeSource') == 'manual_visual_review'
            and r.get('recognitionAttempted') is True
            and r.get('manualReviewRequired') is True, 'A reviewed roster is required')
    for obj in (m,r):
        require(all(obj.get(k) is False for k in (
            'centralLeaseVerified','crossHostExclusivityVerified','completeInventory',
            'automaticInventory','identityVerified')), 'Evidence claims unsupported authority')
        require(all(type(obj.get(k)) is int and obj[k] == 0 for k in (
            'inventoryApplied','deviceInputCommands','releaseEligibleCount')), 'Non-read-only evidence')
    e = m.get('evidence', {})
    require(e.get('file') == '00.png' and e.get('width') == 1280
            and e.get('height') == 2772 and isinstance(e.get('sha256'), str)
            and SHA.fullmatch(e['sha256']) and r.get('sourceSha256') == e['sha256'],
            'Invalid screenshot metadata')
    path = folder/'00.png'
    require(type(e.get('bytes')) is int and 100 < e['bytes'] <= 25*1024*1024
            and path.is_file() and path.stat().st_size == e['bytes'], 'Invalid screenshot size')
    raw = local_file(path, folder)
    require(len(raw) == e['bytes'] and digest(raw) == e['sha256'], 'Screenshot hash changed')
    with Image.open(BytesIO(raw)) as im:
        require(im.format == 'PNG' and im.size == (1280,2772), 'Invalid PNG')
        im.verify()
    with Image.open(BytesIO(raw)) as im:
        image = im.convert('RGB')
    rows = r.get('rows')
    indexed = overlap.s.index_rows(rows)
    require(r.get('rawCandidateRows') == len(rows)
            and r.get('rawCandidateCells') == sum(len(x[1]) for x in indexed),
            'Review counters disagree')
    captured = m.get('capturedAt')
    date(captured)
    return {'entry':{'jobId':job,'manifestSha256':digest(mraw),
                     'reviewSha256':digest(rraw),'imageSha256':e['sha256'],
                     'capturedAt':captured,'host':m['host'],'account':m['account']},
            'rows':rows,'image':image}

def full_block(rows):
    indexed = overlap.s.index_rows(rows)
    ids = [i for i,(_,cells) in enumerate(indexed)
           if set(cells) == set(range(1,6))
           and all(c.get('clipped') is False for c in cells.values())]
    if len(ids) < 2 or ids != list(range(ids[0],ids[-1]+1)):
        return None
    for i,(_,cells) in enumerate(indexed):
        # Never skip an interior or incompletely detected visible row. Wholly
        # clipped edges may remain for the overlap review's rival checks.
        if i not in ids and (not cells or any(c.get('clipped') is not True for c in cells.values())):
            return None
    if any(not 508 <= indexed[j][0]-indexed[i][0] <= 560
           for i,j in zip(ids,ids[1:])):
        return None
    return ids

def rebuild(root, entries, top_reviewed, *, loader=load_page, reviewer=overlap.review):
    require(type(top_reviewed) is bool and isinstance(entries,list) and 1<=len(entries)<=1000,
            'Invalid chain scope')
    require(all(isinstance(e,dict) for e in entries), 'Invalid chain entries')
    frames, decisions, positions = [], [], {}
    previous = None
    seen_jobs, seen_images, seen_requests = set(),set(),set()
    next_ordinal = 0
    first = entries[0]
    header = first.get('displayedTotal')
    require(type(header) is int and 0<=header<=100000, 'Invalid manually reviewed total')
    require(first.get('gestureRequest') is None, 'Initial frame cannot claim a forward gesture')
    status = 'awaiting_next_reviewed_page'
    for i,e in enumerate(entries):
        require(set(e) == {'jobId','manifestSha256','reviewSha256','imageSha256','capturedAt',
                           'host','account','displayedTotal','gestureRequest'}, 'Invalid entry fields')
        page=loader(root,e['jobId'])
        require(page['entry']=={k:v for k,v in e.items()
                                if k not in ('displayedTotal','gestureRequest')},
                'Checkpoint evidence changed')
        require(e['account']==first['account'] and e['host']==first['host'],
                'Cross-account or cross-host chain')
        require(type(e['displayedTotal']) is int and 0<=e['displayedTotal']<=100000,
                'Invalid manually reviewed total')
        if i:
            require(date(e['capturedAt'])>date(entries[i-1]['capturedAt']),
                    'Capture timestamps must strictly increase')
            req=e['gestureRequest']
            require(isinstance(req,str) and REQUEST.fullmatch(req)
                    and req not in seen_requests, 'Invalid or reused gesture receipt')
            seen_requests.add(req)
        block=full_block(page['rows'])
        reason=None
        decision=None
        linked=[]
        candidate_positions={}
        new_rows=0
        if e['jobId'] in seen_jobs or e['imageSha256'] in seen_images:
            reason='duplicate_evidence'
        elif e['displayedTotal']!=header:
            reason='displayed_total_changed'
        elif block is None:
            reason='incomplete_visible_row_block'
        elif i==0:
            candidate_positions={j:k for k,j in enumerate(block)}
            new_rows=len(block)
        else:
            decision=reviewer(previous['image'],page['image'],previous['rows'],page['rows'])
            if decision.get('status')!='review_contiguous_overlap':
                reason=decision.get('status','unresolved_overlap')
            else:
                pairs=decision.get('rows',[])
                old_ids=sorted(positions)
                coords=[(x.get('i'),x.get('j')) for x in pairs]
                n=len(coords)
                if not (2<=n<=min(len(old_ids),len(block))
                        and coords==list(zip(old_ids[-n:],block[:n]))
                        and all(type(x.get('matchingCells')) is int and 4<=x['matchingCells']<=5
                                for x in pairs)
                        and [positions[j] for j in old_ids[-n:]]==
                            list(range(next_ordinal-n,next_ordinal))):
                    reason='invalid_overlap_mapping'
                else:
                    for x in pairs:
                        ordinal=positions[x['i']]
                        candidate_positions[x['j']]=ordinal
                        linked.append({'previousRowIndex':x['i'],'currentRowIndex':x['j'],
                                       'rowOrdinal':ordinal,'supportingCellPairs':x['matchingCells']})
                    fresh=block[n:]
                    candidate_positions.update({j:next_ordinal+k for k,j in enumerate(fresh)})
                    new_rows=len(fresh)
        if reason is None and (next_ordinal+new_rows)*5>header:
            reason='candidate_slots_exceed_displayed_total'
        if reason is not None:
            require(i==len(entries)-1, 'Cannot continue a rejected chain')
            status='blocked'
            decisions.append({'jobId':e['jobId'],'status':reason,'overlap':decision,
                              'accepted':False})
            break
        frames.append({'jobId':e['jobId'],'imageSha256':e['imageSha256'],
                       'fullRows':[{'rowIndex':j,'heartY':page['rows'][j]['heartY'],
                                    'rowOrdinal':candidate_positions[j]} for j in block],
                       'newCandidateRows':new_rows,'linkedRows':linked})
        decisions.append({'jobId':e['jobId'],'status':'accepted_review_candidate',
                          'accepted':True,'overlap':decision})
        next_ordinal+=new_rows
        positions=candidate_positions
        previous=page
        seen_jobs.add(e['jobId']);seen_images.add(e['imageSha256'])
    observed=sum(len(f['fullRows']) for f in frames)
    return {'schema':SCHEMA,'status':status,'account':first['account'],'host':first['host'],
            'manualTopReviewed':top_reviewed,'manualDisplayedTotal':header,
            'sortScope':'operator_reviewed_unchanged_roster_order',
            'entries':entries,'frames':frames,'decisions':decisions,
            'acceptedViewports':len(frames),'attemptedViewports':len(entries),
            'observedFullRows':observed,'candidateRowPositions':next_ordinal,
            'repeatedRowObservations':observed-next_ordinal,
            'candidateScreenSlots':next_ordinal*5,
            'lastAcceptedJobId':frames[-1]['jobId'] if frames else None,
            'completeInventory':False,'uniqueInventoryCount':None,
            'inventoryDeduplicated':False,'persistentIdentityVerified':False,
            'centralLeaseVerified':False,'crossHostExclusivityVerified':False,
            'inventoryApplied':0,'releaseEligibleCount':0,
            'manualReviewRequired':True,'endOfListVerified':False}

def entry_for(root,job,total,gesture):
    page=load_page(root,job)
    return {**page['entry'],'displayedTotal':total,'gestureRequest':gesture}

def checkpoint(root,name):
    require(isinstance(name,str) and NAME.fullmatch(name),'Invalid checkpoint name')
    folder=root/'chain-checkpoints'
    folder.mkdir(exist_ok=True)
    require(not folder.is_symlink() and folder.resolve().parent==root.resolve(),
            'Unsafe checkpoint folder')
    return folder/(name+'.json')

def execute(root, name, *, start=None, resume=None, next_job=None,
            total=None, gesture=None, top_reviewed=False):
    root=Path(root)
    require((start is None)!=(resume is None), 'Choose exactly one start or resume')
    out=checkpoint(root,name)
    require(not out.exists(),'Checkpoint already exists')
    if start is not None:
        require(next_job is None and gesture is None,'Invalid initial checkpoint')
        entries=[entry_for(root,start,total,None)]
    else:
        require(not top_reviewed and next_job is not None and isinstance(gesture,str)
                and REQUEST.fullmatch(gesture),'Resume requires one new reviewed frame and gesture receipt')
        old=checkpoint(root,resume)
        previous=json.loads(local_file(old,old.parent))
        require(previous.get('schema')==SCHEMA and previous.get('status')=='awaiting_next_reviewed_page',
                'Checkpoint blocked; return to last accepted checkpoint after visual recheck')
        top_reviewed=previous.get('manualTopReviewed')
        rebuilt=rebuild(root,previous.get('entries'),top_reviewed)
        require(rebuilt==previous,'Previous checkpoint or evidence changed')
        entries=[*previous['entries'],entry_for(root,next_job,total,gesture)]
    result=rebuild(root,entries,top_reviewed)
    with out.open('x',encoding='utf-8') as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--start')
    mode.add_argument('--resume')
    parser.add_argument('--next',dest='next_job')
    parser.add_argument('--gesture')
    parser.add_argument('--total',type=int,required=True)
    parser.add_argument('--checkpoint',required=True)
    parser.add_argument('--top-reviewed',action='store_true')
    args=parser.parse_args()
    try:
        r=execute(ROOT,args.checkpoint,start=args.start,resume=args.resume,
                  next_job=args.next_job,total=args.total,gesture=args.gesture,
                  top_reviewed=args.top_reviewed)
        print(json.dumps({k:v for k,v in r.items() if k not in ('entries','frames','decisions')},
                         ensure_ascii=False))
        if r['status']=='blocked':
            print(json.dumps({'blockedReason':r['decisions'][-1]['status']}))
            raise SystemExit(2)
    except (ValueError, OSError, KeyError, TypeError) as exc:
        parser.exit(1,'Chain review stopped: '+str(exc)+'\n')
