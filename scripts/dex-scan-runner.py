"""Dex scan task state machine. Archive adapter only; no device or network operations."""
import argparse, hashlib, importlib.util, json, os
from datetime import datetime, timezone
from pathlib import Path
from PIL import Image

spec=importlib.util.spec_from_file_location('dex',Path(__file__).with_name('dex-filter-evidence.py'))
dex=importlib.util.module_from_spec(spec);spec.loader.exec_module(dex)
ACCOUNTS=('main','c1','c2')
CATEGORIES=('restaurant','sweet','cafe','water')
SPECIES=dex.COLORS
MAX_ATTEMPTS=3
REASONS=('wrong_category','list_not_visible','wrong_color','color_not_verified','empty_unverified','model_unclear','duplicate_frame','archive_exhausted')
def require(ok,msg):
    if not ok:raise ValueError(msg)
def digest(b):return hashlib.sha256(b).hexdigest()
def canonical(x):return json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode('utf-8')
def task_key(a,c,s):return f'{a}:{c}:{s}'
def create_tasks():
    return [{'id':task_key(a,c,s),'account':a,'category':c,'species':s,'status':'pending','attempts':[],'nextAction':'open_category'} for a in ACCOUNTS for c in CATEGORIES for s in SPECIES]

def classify(task,screen,seen):
    # Called only for a frame associated with this account by the adapter.
    # No model, selector, or screenshot implies current exact decor ownership.
    if seen:return 'duplicate_frame','capture_new_frame'
    if screen.get('category')!=task['category']:return 'wrong_category','open_category'
    if screen.get('state')!='owned_list_visible':return 'list_not_visible','show_owned_list'
    f=screen.get('filter') or {}
    if f.get('state')!='single_visible':return 'color_not_verified','reveal_and_select_color'
    if f.get('selected')!=task['species']:return 'wrong_color','select_color'
    if not screen.get('listedVisible'):return 'empty_unverified','verify_empty_or_scroll'
    cells=[c for r in screen.get('rows',[]) for c in r.get('visibleCards',[])]
    if len(cells)!=screen['listedVisible'] or any(c.get('modelVisibility')!='color_present' for c in cells):
        return 'model_unclear','wait_and_recapture'
    return 'review_ready','review_adornment_and_completeness'

def step(task,screen,frame,sha,seen):
    require(task['status']=='pending','Only pending task can accept a frame')
    require(len(task['attempts'])<MAX_ATTEMPTS,'Retry limit reached')
    outcome,action=classify(task,screen,seen)
    a={'frame':frame,'sha256':sha,'result':outcome,'category':screen.get('category'),
       'selected':(screen.get('filter') or {}).get('selected'),'visibleCards':screen.get('listedVisible')}
    task['attempts'].append(a)
    task['nextAction']=action
    if outcome=='review_ready':
        task['status']='review_ready'
        task['visibleCards']=screen['listedVisible']
    elif len(task['attempts'])>=MAX_ATTEMPTS:
        task['status']='needs_review'
        task['nextAction']='manual_review'
    return outcome

def finish_unavailable(task):
    if task['status']!='pending':return
    task['status']='needs_review' if task['attempts'] else 'not_captured'
    task['nextAction']='manual_review' if task['attempts'] else 'capture_required'
    task['blocker']='archive_exhausted'

def save(path,value):
    tmp=path.with_name(path.name+'.tmp')
    with tmp.open('w',encoding='utf-8',newline='\n') as f:
        json.dump(value,f,ensure_ascii=False,indent=2);f.flush();os.fsync(f.fileno())
    os.replace(tmp,path)

def read_config(root,path,anchor_path):
    cfg=json.loads(path.read_text(encoding='utf-8'))
    require(cfg.get('schema')=='dex-scan-replay-v1','Invalid replay plan')
    a=json.loads(anchor_path.read_text(encoding='utf-8'))
    require(a.get('schema')=='dex-filter-annotations-v1','Invalid anchor manifest')
    names={}
    def read(name):
        require(isinstance(name,str) and Path(name).name==name and name.endswith('.png'),'Only local PNG basenames')
        p=root/name;require(p.is_file(),'Archive frame missing')
        raw=p.read_bytes();names[name]=digest(raw)
        with Image.open(p) as im:return dex.half(im)
    div=a['anchors']['ownedDivider']
    anchors={'ownedDivider':dex.template(read(div['file']),div['y'],144,34),'titles':{}}
    for title,x in a['anchors']['titles'].items():
        anchors['titles'][title]=dex.template(read(x['file']),x['y'],132,32,'olive')
    valid_ids={t['id'] for t in create_tasks()}
    frames=cfg['frames'];require(isinstance(frames,dict) and set(frames)<=valid_ids,'Unknown task in replay')
    for task_id,seq in frames.items():
        require(isinstance(seq,list) and len(seq)<=MAX_ATTEMPTS,'Invalid bounded frame sequence')
        account=task_id.split(':')[0]
        for item in seq:
            require(isinstance(item,dict) and item.get('account')==account,'Frame account mismatch')
            read(item['file'])
    binding=digest(canonical({'plan':cfg,'anchors':a['anchors'],'imageHashes':names,'policyVersion':1}))
    return frames,anchors,names,binding

def summary(state):
    tasks=state['tasks']
    status={s:sum(t['status']==s for t in tasks) for s in ('pending','review_ready','needs_review','not_captured')}
    reasons={r:sum(a['result']==r for t in tasks for a in t['attempts']) for r in REASONS if r!='archive_exhausted'}
    reasons['archive_exhausted']=sum(t.get('blocker')=='archive_exhausted' for t in tasks)
    groups={a:{c:{s:sum(t['account']==a and t['category']==c and t['status']==s for t in tasks) for s in status} for c in CATEGORIES} for a in ACCOUNTS}
    return {'schema':'dex-scan-replay-summary-v1','source':'archived_simulation','automaticInventory':False,'liveNavigationValidated':False,
       'createdAt':state['createdAt'],'evidenceDigest':state['binding'],'scope':'four_category_eight_species_review_queue',
       'counts':{'plannedTasks':len(tasks),**status,'frameAttempts':sum(len(t['attempts']) for t in tasks),'visibleCardsForReview':sum(t.get('visibleCards',0) for t in tasks),'exactVariantAssigned':0,'inventoryApplied':0},
       'reasons':reasons,'accounts':groups,'retryLimit':MAX_ATTEMPTS}

def run(root,plan,anchors_path,job,limit=None):
    require(limit is None or limit>=1,'Invalid interruption limit')
    job.mkdir(parents=True,exist_ok=True)
    lock=job/'.dex-scan.lock'
    try:fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY)
    except FileExistsError:raise ValueError('Another runner owns this checkpoint; verify owner before manual recovery')
    try:
        os.write(fd,canonical({'pid':os.getpid(),'createdAt':datetime.now(timezone.utc).isoformat()}))
        frames,anchors,hashes,binding=read_config(root,plan,anchors_path)
        checkpoint=job/'checkpoint.json'
        if checkpoint.exists():
            state=json.loads(checkpoint.read_text(encoding='utf-8'))
            require(state.get('schema')=='dex-scan-checkpoint-v1' and state.get('binding')==binding,'Checkpoint evidence or plan changed')
        else:
            state={'schema':'dex-scan-checkpoint-v1','binding':binding,'createdAt':datetime.now(timezone.utc).isoformat(),'tasks':create_tasks()}
            save(checkpoint,state)
        require([t['id'] for t in state['tasks']]==[t['id'] for t in create_tasks()],'Checkpoint task plan invalid')
        seen=set()
        for t in state['tasks']:
            seq=frames.get(t['id'],[])
            require(len(t['attempts'])<=len(seq) and len(t['attempts'])<=MAX_ATTEMPTS,'Checkpoint attempts invalid')
            for i,a in enumerate(t['attempts']):
                require(a['frame']==seq[i]['file'] and a['sha256']==hashes[a['frame']],'Checkpoint evidence changed')
                seen.add((t['account'],a['sha256']))
        count=0;cache={}
        for t in state['tasks']:
            if t['status']!='pending':continue
            seq=frames.get(t['id'],[])
            for item in seq[len(t['attempts']):]:
                name=item['file'];sha=hashes[name];key=(t['account'],sha)
                if name not in cache:
                    raw=(root/name).read_bytes();require(digest(raw)==sha,'Frame changed during replay')
                    with Image.open(root/name) as im:cache[name]=dex.inspect_screen(dex.half(im),anchors)
                outcome=step(t,cache[name],name,sha,key in seen)
                seen.add(key);save(checkpoint,state);count+=1
                print(t['id'],outcome,t['nextAction'],flush=True)
                if limit is not None and count>=limit:
                    return summary(state)
                if t['status']!='pending':break
            finish_unavailable(t);save(checkpoint,state)
        result=summary(state)
        save(job/'summary.json',result)
        return result
    finally:
        os.close(fd);lock.unlink()

if __name__=='__main__':
    p=argparse.ArgumentParser()
    for k in ('source','plan','anchors','job'):p.add_argument(k,type=Path)
    p.add_argument('--stop-after',type=int)
    a=p.parse_args()
    print(json.dumps(run(a.source,a.plan,a.anchors,a.job,a.stop_after),ensure_ascii=False),flush=True)
