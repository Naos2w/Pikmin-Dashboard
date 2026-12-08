"""Replay navigation intents over existing archive frames and separately validate saved overlap evidence."""
import argparse,importlib.util,json,hashlib,os
from datetime import datetime,timezone
from pathlib import Path
from PIL import Image
def load(name,file):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file));m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
r=load('runner','dex-scan-runner.py')
n=load('navigation','dex-navigation.py')
def run(root,plan,anchors_path,prior,overlap_path,job,limit=None):
    n.require(limit is None or limit>=1,'Invalid interruption limit')
    frames,anchors,hashes,binding=r.read_config(root,plan,anchors_path)
    old=json.loads(prior.read_text(encoding='utf-8'))
    n.require(old.get('schema')=='dex-scan-replay-summary-v1' and old.get('evidenceDigest')==binding and old['counts']['pending']==0,'Prior replay does not match evidence')
    overlap=json.loads(overlap_path.read_text(encoding='utf-8'))
    n.require(overlap.get('schema')=='roster-feature-review-v1' and overlap.get('automaticInventory') is False,'Invalid archived overlap evidence')
    gates={k:0 for k in ('no_progress','retry_smaller_scroll','review_partial_overlap','review_contiguous_overlap')}
    pairs=0;all_pages=[]
    for account in r.ACCOUNTS:
        a=overlap['accounts'][account];pages=a['pages'];links=a['refinedAdjacentReview']
        n.require(len(links)==len(pages)-1,'Incomplete overlap evidence')
        for p in pages:
            name=p['file'];n.require(Path(name).name==name and name.endswith('.png'),'Invalid archive filename')
            raw=(root/(account+'-decor-roster')/name).read_bytes()
            n.require(r.digest(raw)==p['sha256'],'Archived roster evidence changed')
            all_pages.append([account,p['page'],p['sha256']])
        for i,l in enumerate(links):
            n.require(l.get('previousPage')==pages[i]['page'] and l.get('currentPage')==pages[i+1]['page'] and l.get('inventoryDeduplicated') is False,'Unbound archive pair')
            gate=n.overlap_gate(l)
            gates[gate]+=1;pairs+=1
    # Different corpus: roster overlap policy is evaluated separately, not used to
    # establish continuity of a filtered category or to count individuals.
    signature=r.digest(r.canonical({'replay':binding,'rosterPages':all_pages,'links':{a:overlap['accounts'][a]['refinedAdjacentReview'] for a in r.ACCOUNTS},'policy':1}))
    job.mkdir(parents=True,exist_ok=True);lock=job/'.navigation.lock'
    fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY)
    try:
        os.write(fd,r.canonical({'pid':os.getpid()}))
        p=job/'navigation-checkpoint.json'
        task_plan=[t for t in r.create_tasks() if frames.get(t['id'])]
        if p.exists():
            saved=json.loads(p.read_text(encoding='utf-8'));n.require(saved['binding']==signature,'Navigation evidence changed')
        else:
            saved={'schema':'dex-navigation-checkpoint-v1','binding':signature,'createdAt':datetime.now(timezone.utc).isoformat(),
                   'tasks':[n.init(t['id'],t['account'],t['category'],t['species']) for t in task_plan]}
            r.save(p,saved)
        n.require(saved.get('schema')=='dex-navigation-checkpoint-v1' and [t['task'] for t in saved['tasks']]==[t['id'] for t in task_plan],'Checkpoint mismatch')
        cache={};processed=0
        for i,t in enumerate(saved['tasks']):
            seq=frames[t['task']]
            n.require(t['seq']==len(t['log'])<=len(seq),'Invalid checkpoint progress')
            for j,e in enumerate(t['log']):
                n.require(e['sha256']==hashes[seq[j]['file']] and e['seq']==j,'Checkpoint evidence mismatch')
            if t['status']!='active':continue
            for item in seq[t['seq']:]:
                name=item['file'];sha=hashes[name]
                if name not in cache:
                    n.require(r.digest((root/name).read_bytes())==sha,'Evidence changed during replay')
                    with Image.open(root/name) as im:cache[name]=r.dex.inspect_screen(r.dex.half(im),anchors)
                cmd=n.intent(t)
                t=n.consume(t,{'intentId':cmd['id'],'account':item['account'],'sha256':sha,'screen':cache[name]})
                saved['tasks'][i]=t;r.save(p,saved);processed+=1
                print(t['task'],cmd['kind'],'->',t['log'][-1]['result'],flush=True)
                if limit is not None and processed>=limit:return {'status':'checkpointed','attempts':sum(t['seq'] for t in saved['tasks'])}
                if t['status']!='active' or t['pages']:break
            saved['tasks'][i]=n.finish_archive(t);r.save(p,saved)
        tasks=saved['tasks']
        count={'replayedTasks':len(tasks),'firstPagesForReview':sum(bool(t['pages']) for t in tasks),'blockedBeforePage':sum(not t['pages'] for t in tasks),
               'observations':sum(t['seq'] for t in tasks),'recoveryRequests':sum(e['result']!='first_page_for_review' for t in tasks for e in t['log']),
               'acceptedContinuationPages':sum(max(0,len(t['pages'])-1) for t in tasks),'completeFilteredLists':0,'inventoryApplied':0}
        n.require(count['firstPagesForReview']==old['counts']['review_ready'] and count['observations']==old['counts']['frameAttempts'],'Navigation replay differs from baseline')
        report={'schema':'dex-navigation-summary-v1','source':'archived_replay_and_separate_overlap_review','automaticInventory':False,'liveNavigationValidated':False,
                'createdAt':saved['createdAt'],'evidenceDigest':signature,'replayDigest':binding,'counts':count,'overlap':{'pairs':pairs,**gates},
                'policy':{'maxFailures':n.MAX_FAILURES,'maxPages':n.MAX_PAGES,'requiresBoundPair':True,'requiresTwoStrongRows':True,'unknownEndIsIncomplete':True,'deviceCommandsEnabled':False}}
        r.save(job/'summary.json',report);return report
    finally:os.close(fd);lock.unlink()
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for k in ('source','plan','anchors','prior','overlap','job'):p.add_argument(k,type=Path)
    p.add_argument('--stop-after',type=int);a=p.parse_args()
    print(json.dumps(run(a.source,a.plan,a.anchors,a.prior,a.overlap,a.job,a.stop_after),ensure_ascii=False),flush=True)
