import {createHash} from 'node:crypto';
import {dailyWindow,dailyAnchor} from './daily-plan.mjs';
import {ACTIVITY_CATALOG_VERSION} from '../src/activity-series.mjs';

// Increment the snapshot schema when planning rules change incompatibly.
const schema='daily-strategy-snapshot-v1';
export const DECOR_PROJECTION_VERSION=ACTIVITY_CATALOG_VERSION;
const accounts=['main','c1','c2'];
const hash=(data,events)=>createHash('sha256').update(JSON.stringify(data)).update('\0').update(JSON.stringify(events)).digest('hex');
export function readSnapshot(data,ledger,now=new Date()){
 const saved=ledger.dailyStrategySnapshot,base=data.snapshots?.at(-1),window=dailyWindow(now),p=saved?.plan;
 const baseKey=base?(base.at||base.date)+':'+createHash('sha256').update(JSON.stringify(base)).digest('hex').slice(0,16):null;
 if(!base||saved?.schema!==schema||saved.decorProjectionVersion!==DECOR_PROJECTION_VERSION||!p||p.schema!=='daily-plan-v1'||p.baseKey!==baseKey||p.date!==window.date||p.revision!==ledger.events.length||p.anchorAt!==new Date(dailyAnchor(base,window,now)).toISOString()||!accounts.every(id=>p.accounts?.[id])||saved.sourceHash!==hash(data,ledger.events))return null;
 return saved;
}
export function summarizePlan(plan){
 return Object.fromEntries(accounts.map(id=>{
  const p=plan.accounts[id];
  if(!p?.available)return [id,{available:false,reason:p?.reason??'盤點基準待核對'}];
  const count=(rows,status)=>rows.filter(r=>r.status===status).length;
  return [id,{available:true,freeSlots:p.freeSlots??null,releaseNeeded:p.releaseNeeded,releaseShortfall:p.releaseShortfall,releasePending:count(p.release,'pending'),releaseDone:count(p.release,'done')+(p.reviewDone??[]).reduce((n,r)=>n+(r.quantity??1),0),review:p.strategy?.reviewCount??0,conditional:p.strategy?.conditionalCount??0,...(p.strategy?.goldReviewCount!=null?{goldReview:p.strategy.goldReviewCount}:{}),acquire:count(p.acquire,'pending'),training:(p.strategy?.eventGrowth?.length??0)+(p.strategy?.ordinaryTraining?.length??0),plant:p.strategy?.seeds?.filter(r=>r.action==='plant').length??0}];
 }));
}
export function saveSnapshot(data,ledger,plan,now=new Date()){
 if(!plan)return ledger; // No invented recommendations on an incomplete baseline.
 const window=dailyWindow(now);
 if(plan.schema!=='daily-plan-v1'||plan.date!==window.date||plan.revision!==ledger.events.length||!accounts.every(id=>plan.accounts?.[id]))throw Error('Daily strategy source mismatch');
 const prior=ledger.dailyStrategySnapshot;
 const sourceHash=hash(data,ledger.events);
 if(readSnapshot(data,ledger,now))return ledger;
 const generatedAt=new Date(now).toISOString();
 const entry={date:plan.date,generatedAt,revision:plan.revision,accounts:summarizePlan(plan)};
 // Keep one complete current plan, plus small daily summaries (not full
 // roster duplicates). Update today's entry in place and bound history.
 const history=[...(Array.isArray(prior?.history)?prior.history.filter(x=>x.date!==entry.date):[]),entry].sort((a,b)=>a.date.localeCompare(b.date)).slice(-14);
 return {...ledger,dailyStrategySnapshot:{schema,decorProjectionVersion:DECOR_PROJECTION_VERSION,sourceHash,generatedAt,plan,history}};
}

