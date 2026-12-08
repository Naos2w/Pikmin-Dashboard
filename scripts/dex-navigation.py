"""Evidence-driven navigation policy, executable only against replay/simulated adapters.
Intents deliberately contain no coordinates or device commands. Not a live adapter.
"""
import hashlib,json
from copy import deepcopy

ACTIONS={'inspect','open_category','show_owned_list','select_color','reveal_and_select_color',
         'wait_and_recapture','capture_new_frame','verify_empty_or_scroll','scroll_one_row',
         'retry_smaller_scroll','manual_review'}
RECOVERABLE={'wrong_category','list_not_visible','wrong_color','color_not_verified','empty_unverified','model_unclear','duplicate_frame'}
MAX_FAILURES=3
MAX_PAGES=40
def require(ok,message):
    if not ok:raise ValueError(message)
def sha_valid(x):return isinstance(x,str) and len(x)==64 and all(c in '0123456789abcdef' for c in x)
def init(task_id,account,category,species):
    require(task_id==f'{account}:{category}:{species}' and account in ('main','c1','c2'),'Invalid task scope')
    return {'task':task_id,'account':account,'category':category,'species':species,'status':'active','nextAction':'inspect',
            'seq':0,'failures':0,'pages':[],'seen':[],'log':[],'coverage':'unverified','inventoryApplied':False}
def intent(state):
    require(state['status']=='active' and state['nextAction'] in ACTIONS,'No outstanding navigation action')
    require(state['nextAction']!='manual_review','Manual review is not an executable action')
    value={'task':state['task'],'account':state['account'],'category':state['category'],'species':state['species'],
           'seq':state['seq'],'kind':state['nextAction'],'previousAccepted':state['pages'][-1] if state['pages'] else None}
    value['id']=hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    return value
def stop(state,reason):
    state['status']='manual_review';state['nextAction']='manual_review';state['blocker']=reason
def fail(state,reason,action):
    state['failures']+=1
    if state['failures']>=MAX_FAILURES:stop(state,reason)
    else:state['nextAction']=action

def screen_gate(state,screen):
    if screen.get('category')!=state['category']:return 'wrong_category','open_category'
    if screen.get('state')!='owned_list_visible':return 'list_not_visible','show_owned_list'
    f=screen.get('filter') or {}
    if f.get('state')!='single_visible':return 'color_not_verified','reveal_and_select_color'
    if f.get('selected')!=state['species']:return 'wrong_color','select_color'
    if not screen.get('listedVisible'):return 'empty_unverified','verify_empty_or_scroll'
    cells=[c for row in screen.get('rows',[]) for c in row.get('visibleCards',[])]
    if len(cells)!=screen['listedVisible'] or any(c.get('modelVisibility')!='color_present' for c in cells):
        return 'model_unclear','wait_and_recapture'
    return None,None

def overlap_gate(link):
    # Independent row evidence must be one-to-one, ordered, positively displaced,
    # and at least two rows with four matching name/location pairs each.
    if not isinstance(link,dict) or link.get('status')!='review_overlap':return 'retry_smaller_scroll'
    off=link.get('offsetHalfPx');rows=link.get('rows')
    if not isinstance(off,(float,int)) or isinstance(off,bool) or not isinstance(rows,list) or not rows:return 'retry_smaller_scroll'
    if abs(off)<=5:return 'no_progress'
    if not 5<off<=300:return 'retry_smaller_scroll'
    if not all(isinstance(x,dict) and isinstance(x.get('i'),int) and isinstance(x.get('j'),int) and isinstance(x.get('offset'),(int,float)) and abs(x['offset']-off)<=5 for x in rows):return 'retry_smaller_scroll'
    ordered=sorted(rows,key=lambda x:x['i'])
    if any(a['i']>=b['i'] or a['j']>=b['j'] for a,b in zip(ordered,ordered[1:])):return 'retry_smaller_scroll'
    strong=[x for x in ordered if isinstance(x.get('matchingCells'),int) and 4<=x['matchingCells']<=5 and isinstance(x.get('score'),(int,float)) and .85<=x['score']<=1]
    return 'review_contiguous_overlap' if len(strong)>=2 else 'review_partial_overlap'

def consume(state,reply):
    # A stale/foreign response must not mutate the checkpoint at all.
    expected=intent(state)
    require(reply.get('intentId')==expected['id'],'Stale or unrelated response')
    require(reply.get('account')==state['account'],'Account changed; stop and inspect foreground')
    frame=reply.get('sha256');require(sha_valid(frame),'Invalid screenshot hash')
    screen=reply.get('screen');require(isinstance(screen,dict),'Missing observed screen')
    out=deepcopy(state);out['seq']+=1
    prev=out['pages'][-1] if out['pages'] else None
    if frame in out['seen']:
        result='duplicate_frame';fail(out,result,'capture_new_frame' if prev is None else 'retry_smaller_scroll')
    else:
        reason,action=screen_gate(out,screen)
        if reason:
            result=reason;fail(out,result,action)
        elif prev is None:
            result='first_page_for_review';out['pages'].append(frame);out['failures']=0;out['nextAction']='scroll_one_row'
        else:
            # No cross-account/category or unbound pair can extend a page chain.
            pair=reply.get('pair')
            if not isinstance(pair,dict) or pair.get('previousSha256')!=prev or pair.get('currentSha256')!=frame or pair.get('task')!=out['task']:
                result='overlap_not_bound';fail(out,result,'retry_smaller_scroll')
            else:
                result=overlap_gate(pair.get('link'))
                if result=='review_contiguous_overlap':
                    out['pages'].append(frame);out['failures']=0;out['nextAction']='scroll_one_row'
                else:fail(out,result,'retry_smaller_scroll')
        out['seen'].append(frame)
    if len(out['pages'])>=MAX_PAGES:stop(out,'page_limit')
    out['log'].append({'seq':expected['seq'],'intent':expected['kind'],'result':result,'sha256':frame})
    return out
def finish_archive(state):
    if state['status']=='active':
        out=deepcopy(state);stop(out,'archive_exhausted');return out
    return deepcopy(state)
