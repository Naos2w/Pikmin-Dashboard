import {buildAcquisitionPlan,buildReplacementBatch,candidateBlock,projectSmartAccount} from '../src/smart-management.mjs';
import {collectionReleasePolicy,releaseOptions,allocateReleaseRows,reviewedEventOptions} from './release-policy.mjs';
import {summarizeAccount} from '../src/management-summary.mjs';
import {activityCatalogVersion} from '../src/activity-series.mjs';
import {buildDailyStrategy} from './daily-strategy.mjs';

const accounts=['main','c1','c2'];
const species=['red','yellow','blue','purple','white','winged','rock','ice'];
const hours=3600000;
const priorities=['S','A','B','C'];

// Taiwan has no daylight-saving transition. The next day's list starts at
// 23:00 Asia/Taipei; reconstruct the cutoff from the append-only ledger.
// No client clock, localStorage, scheduler, or PC has to be running.
export function dailyWindow(now=new Date()){
 const ms=new Date(now).getTime();
 if(!Number.isFinite(ms))throw Error('Invalid daily plan clock');
 const date=new Date(ms+9*hours).toISOString().slice(0,10);
 const cutoff=Date.parse(date+'T00:00:00+08:00')-hours;
 return {date,cutoff,cutoffAt:new Date(cutoff).toISOString(),nextRefreshAt:new Date(cutoff+24*hours).toISOString()};
}
export function dailyAnchor(base,window,now){
 const observed=Object.values(base.smartManagement?.accounts??{}).map(a=>Date.parse(a.observedAt)).filter(Number.isFinite);
 const bounds=[window.cutoff,Date.parse(base.at||base.date),...observed].filter(Number.isFinite);
 return Math.min(new Date(now).getTime(),Math.max(...bounds));
}
const releaseOrder=(a,b)=>(a.tier==='primary'?0:1)-(b.tier==='primary'?0:1)||(a.basis==='bare_covered'?0:1)-(b.basis==='bare_covered'?0:1)||a.hearts-b.hearts||priorities.indexOf(b.difficulty)-priorities.indexOf(a.difficulty)||a.ordinal-b.ordinal;
function facts(base,state,id,capacity,seedCapacity,policy,now,eventTarget){
 const original=base.smartManagement?.accounts?.[id],families=base.fullCensus?.accounts?.[id]?.families;
 if(!original||!families||!state.seedDetails?.[id]||!state.smartChanges?.[id])return null;
 const p=projectSmartAccount(original,families,state.seedDetails[id],state.smartChanges[id],state.current.accounts[id],state.decorCollection?.[id]);
 if(!p||p.collectionStale&&!p.partialReview)return null;
 const a=p.account,total=state.current.accounts[id].total,free=Math.max(0,capacity-total);
 const eligible=a.candidates.filter(c=>c.tier==='primary'&&!candidateBlock(a,c)&&!a.uncertainSpecies?.includes(c.species)).sort(releaseOrder);
 // Count only genuinely useful, distinct hatch steps, not every spare pot.
 // The virtual capacity here is solely to determine demand, not to authorize
 // a hatch/release; today's suggested releases remain bounded by evidence.
 const wanted=buildReplacementBatch(a,capacity+a.seedlings.length,a.desiredBuffer,a.plannedIds,[]).steps.length;
 const required=policy?Math.max(0,policy.freeTarget-free):wanted?Math.max(0,a.desiredBuffer+wanted-free):0;
 const options=policy&&p.partialReview?reviewedEventOptions({changes:state.smartChanges[id],counts:state.current.accounts[id].counts,policy,date:new Date(now.getTime()+8*hours).toISOString().slice(0,10)}):policy?releaseOptions({projection:p,census:base.fullCensus.accounts[id],changes:state.smartChanges[id],counts:state.current.accounts[id].counts,policy}):null;
 const management=summarizeAccount({census:base.fullCensus.accounts[id],counts:state.current.accounts[id].counts,items:state.seedDetails[id],changes:state.smartChanges[id],now,elementMinimum:policy?.elementMinimum??40,eventTarget:eventTarget??40,collectionKeys:state.decorCollection?.[id],minimums:policy?.minimums});
 const acquisition=buildAcquisitionPlan(a,p.families,{seedCapacity,pendingGroups:p.pendingGroups,unknownSeeds:p.unknownSeeds,unresolvedHatches:p.unboundHatches,historyOnly:!!p.partialReview,preferredSpecies:management?.preferred??[],preferredLimits:Object.fromEntries((management?.preferred??[]).map(s=>[s,management.remaining[species.indexOf(s)]]))});
 return {p,a,total,free,eligible,required,wanted,acquisition,options,management};
}
const acquisitionKey=e=>{
 if(e.kind!=='collect'||!e.seedDetail)return null;
 const color=e.seedType==='normal'?e.color:e.seedDetail.knownColor;
 return species[color]?e.seedDetail.category+'|'+species[color]:null;
};
const releaseKey=e=>e.kind==='inventoryRelease'&&e.quantity===1?e.releaseDetail?.candidateId:null;
function finish(row,event){
 return {...row,status:'done',reason:'已同步',completedAt:event.at,eventId:event.id};
}
export function buildDailyPlan({data,atCutoff,current,events,window,anchor,now,goldReviewEnabled=true}){
 const base=data.snapshots.at(-1);
 if(base?.smartManagement?.schema!=='smart-inventory-v1'||base.fullCensus?.schema!=='full-decor-dashboard-v1')return null;
 // The 23:00 plan is for the next Taiwan calendar day. Keep policy/event
 // dates stable across midnight; the ledger anchor still uses real time.
 now=new Date(window.date+'T00:00:00+08:00');
 const active=new Set(current.activeIds),policy=collectionReleasePolicy(data,window.date);
 const result={schema:'daily-plan-v1',date:window.date,cutoffAt:window.cutoffAt,anchorAt:new Date(anchor).toISOString(),nextRefreshAt:window.nextRefreshAt,baseKey:current.baseKey,revision:current.revision,...(policy?{policy:{mode:'element-event-collection',freeTarget:policy.freeTarget,elementMinimum:policy.elementMinimum}}:{}),accounts:{}};
 for(const id of accounts){
  const live=facts(base,current,id,data.capacity,data.seedCapacity,policy,now,data.eventTarget),start=facts(base,atCutoff,id,data.capacity,data.seedCapacity,policy,now,data.eventTarget)??(live?.p.partialReview?live:null);
  const after=events.filter(e=>e.account===id&&active.has(e.id)&&Date.parse(e.at)>=anchor);
  if(!start||!live){
   const fallback=activityCatalogVersion()>=5?summarizeAccount({census:base.fullCensus.accounts[id],counts:current.current.accounts[id].counts,items:current.seedDetails?.[id],changes:current.smartChanges?.[id],now,elementMinimum:policy?.elementMinimum??40,eventTarget:data.eventTarget??40,collectionKeys:current.decorCollection?.[id],minimums:policy?.minimums}):null;
   result.accounts[id]={available:false,release:[],acquire:[],releaseNeeded:0,releaseShortfall:0,seedFree:0,reason:'收藏或盤點基準待核對',...(fallback?{management:fallback,freeSlots:Math.max(0,data.capacity-fallback.total)}:{})};
   continue;
  }
  const releaseDone=new Map(after.filter(e=>releaseKey(e)).map(e=>[releaseKey(e),e]));
  const groupDone=new Map(after.filter(e=>e.kind==='inventoryRelease'&&e.recommendation?.date===window.date&&e.recommendation.id.startsWith('release-group:')).map(e=>[e.recommendation.id,e]));
  const acquireDone=new Map(after.filter(e=>acquisitionKey(e)).map(e=>[acquisitionKey(e),e]));
  const liveRelease=new Map((live.options?.eligible??live.eligible).map(c=>[c.id,c]));
  const liveAcquisition=new Map(live.acquisition.rows.map(x=>[x.id,x]));
  const liveGroups=new Map((live.options?.groups??[]).map(g=>[g.id,g.max]));
  const budgets=live.options?{...live.options.budgets}:null;
  let remaining=live.required,seedSlots=live.acquisition.free;
  const baseRows=start.options?allocateReleaseRows(start.options,start.required):start.eligible.slice(0,start.required).map(c=>({id:'release:'+c.id,kind:'release',candidate:c,status:'pending',reason:'請在遊戲確認同一個體、低心數及保留者'}));
  const evaluateRelease=row=>{
   const group=row.kind==='releaseGroup',species=group?row.group.species:row.candidate.species;
   const done=group?groupDone.get(row.id):releaseDone.get(row.candidate.id);
   if(done)return finish(row,done);
   if(remaining<=0)return {...row,status:'deferred',reason:'目前已有足夠空間，不必再整理'};
   if(budgets&&budgets[species]<=0)return {...row,status:'deferred',reason:'保留元素蘑菇戰力隊伍'};
   if(group){
    const n=liveGroups.get(row.group.id)??0;
    if(n<=0)return {...row,status:'verify',reason:'重複數量或收藏身分已變動，請重新核對'};
    liveGroups.set(row.group.id,n-1);
   }else if(!liveRelease.has(row.candidate.id))return {...row,status:'verify',reason:'個體或保留者身分已有變動，請重新核對'};
   remaining--;
   if(budgets)budgets[species]--;
   return row;
  };
  const release=baseRows.map(evaluateRelease);
  // Preserve the cutoff's completed rows and add further safe candidates when
  // actual hatches use the freed slots. IDs remain tied to the cutoff pool.
  if(start.options){
   const baseIds=new Set(baseRows.map(r=>r.id));
   const pool=allocateReleaseRows(start.options,data.capacity);
   for(const row of pool){
    if(baseIds.has(row.id))continue;
    const completed=row.kind==='releaseGroup'?groupDone.has(row.id):releaseDone.has(row.candidate.id);
    if(!completed&&remaining<=0)continue;
    const next=evaluateRelease(row);
    if(next.status==='pending'||next.status==='done')release.push(next);
   }
  }
  // For the collection-first policy, use today's actual ordinary gaps after
  // every release/hatch. Retain completed recommendations by their stable
  // source+color key, not by yesterday's priority order.
  let acquisitionRows=start.acquisition.shortlist;
  if(policy&&live.management){
   const known=new Map([...start.acquisition.rows,...live.acquisition.rows].map(r=>[r.id,r]));
   const completed=[];
   for(const [k,e] of acquireDone){
    if(!known.has(k))continue;
    if(e.recommendation?.id==='acquire:'+k||start.acquisition.shortlist.some(r=>r.id===k))completed.push(known.get(k));
   }
   acquisitionRows=[...completed,...live.acquisition.shortlist.filter(r=>!acquireDone.has(r.id))];
  }
  const acquire=acquisitionRows.map(a=>{
   const row={id:'acquire:'+a.id,kind:'acquire',target:a,status:'pending',reason:live.p.partialReview?a.reason:'遇到時優先取得一株普通花苗'};
   const done=acquireDone.get(a.id);
   if(done)return finish(row,done);
   const next=liveAcquisition.get(a.id);
   if(!next||next.action!=='acquire')return {...row,status:next?.action==='verify'?'verify':'deferred',reason:next?.reason??'收藏已變動'};
   if(seedSlots<=0)return {...row,status:'deferred',reason:'花苗庫存已滿，先處理現有花苗'};
   seedSlots--;
   return row;
  });
  const strategy=policy&&Array.isArray(data.targets)&&data.targets.length===8&&data.targets.every(x=>Number.isInteger(x)&&x>=0)?buildDailyStrategy({projection:live.p,counts:current.current.accounts[id].counts,targets:data.targets,capacity:data.capacity,reserve:policy.freeTarget,release,items:current.seedDetails[id],census:base.fullCensus.accounts[id],changes:current.smartChanges[id],policy,now,goldReviewEnabled}):undefined;
  const reviewDone=after.filter(e=>e.kind==='inventoryRelease'&&e.recommendation?.date===window.date&&(e.recommendation.review===true||e.recommendation.goldReview===true)).map(e=>({id:e.recommendation.id,species:species[e.color],category:e.releaseDetail.category,label:e.recommendation.label,...(e.recommendation.goldReview===true?{quantity:e.quantity,goldReview:true}:{ordinal:e.recommendation.ordinal}),eventId:e.id,completedAt:e.at}));
  result.accounts[id]={available:true,release,acquire,strategy,reviewDone,releaseNeeded:live.required,releaseShortfall:policy?Math.max(0,remaining):Math.max(0,live.required-live.eligible.length),seedFree:live.acquisition.free,freeSlots:live.free,management:live.management};
 }
 return result;
}


