import {normalizeSeedAction,applySeedDetails,validateSeedDetails} from '../server/seed-provenance.mjs';
import {eventIdFor} from './mutation-queue.mjs';
import {decorUnlockKeys} from '../server/decor-collection.mjs';
import {activitySeries,activitySeriesForLabel,activeActivitySeries} from './activity-series.mjs';
const species=['red','yellow','blue','purple','white','winged','rock','ice'];
const check=(v,m)=>{if(!v)throw new Error(m)};
const total=a=>a.reduce((n,x)=>n+x,0);
export function seedRecommendation(state,action){
 const plan=state.dailyPlan;
 const row=plan?.accounts?.[action.account]?.acquire?.find(r=>r.id===action.recommendationId&&r.status==='pending');
 if(!row||plan.date!==action.planDate||!action.confirmed)return null;
 return {account:action.account,kind:'collect',seedType:'normal',color:species.indexOf(row.target.species),seedDetail:{category:row.target.category}};
}
export function previewSeedQueue(state,q,now=new Date().toISOString()){
 check(q.group==='seed'&&q.baseKey===state.baseKey&&q.revision===state.revision,'資料版本已更新，請核對或提交前重新整理。');
 check(!q.submission,'已送出的佇列需先確認提交結果。');
 const account=structuredClone(state.current.accounts[q.account]),items=structuredClone(state.seedDetails?.[q.account]??[]);
 check(account.seedling,'沒有完整的花苗盤點。');
 const f=account.seedling, seen=new Set(),owned=new Set(state.decorCollection?.[q.account]??[]),newKeys=new Set();
 const adjust=(type,color,stage,delta)=>{
  const field=type==='gold'?(stage==='stored'?'gold':'plantedGold'):(stage==='stored'?'large':'plantedLarge');
  if(type==='normal'){check(Number.isInteger(color)&&color>=0&&color<8&&Number.isInteger(f[stage][color]+delta)&&f[stage][color]+delta>=0,'花苗種類或數量不符。');f[stage][color]+=delta;}
  else {check(['gold','large'].includes(type)&&(f[field]??0)+delta>=0,'花苗種類或數量不符。');f[field]=(f[field]??0)+delta;}
 };
 for(const [index,raw] of q.actions.entries()){
  check(raw.account===q.account,'不可混合帳號。');
  let x=raw;
  if(x.kind==='completeRecommendation'){
   check(!seen.has(x.recommendationId),'此推薦已在待同步清單。');seen.add(x.recommendationId);
   x=seedRecommendation(state,x);check(x,'取得推薦已變更，請重新核對。');
  }
  check(['collect','plant','hatch','seedIdentify'].includes(x.kind),'非花苗操作。');
  check(['normal','gold','large'].includes(x.seedType),'花苗種類無效。');
  if(x.seedType==='normal'||x.kind==='hatch')check(Number.isInteger(x.color)&&x.color>=0&&x.color<8,'花苗顏色無效。');
  if(x.kind==='plant'||x.kind==='hatch')check(typeof x.seedId==='string','請先辨識花苗，再加入種植或孵化。');
  if(x.kind==='hatch'){
   check(['stored','planted'].includes(x.source)&&typeof x.currentEvent==='boolean','孵化來源無效。');
   if(x.eventSeries!==undefined){const series=activitySeries(x.eventSeries),item=items.find(p=>p.id===x.seedId),known=activitySeriesForLabel(item?.detail?.series);check(series&&series.colors.includes(x.color)&&item?.detail.category==='event'&&(!known||known.id===series.id),'活動飾品或顏色不符。');x={...x,currentEvent:activeActivitySeries(now).some(v=>v.id===series.id)};}
  }
  const op=normalizeSeedAction(x,{...x,summary:''},{seedDetails:{[q.account]:items}});
  Object.assign(op,{id:eventIdFor(q.requestId,index),at:now});
  applySeedDetails(account,items,op);
  for(const k of decorUnlockKeys(op))if(!owned.has(k))newKeys.add(k);
  if(x.kind==='collect')adjust(x.seedType,x.color,'stored',1);
  if(x.kind==='plant'){adjust(x.seedType,x.color,'stored',-1);adjust(x.seedType,x.color,'planted',1);}
  if(x.kind==='hatch'){adjust(x.seedType,x.color,x.source,-1);account.counts[x.color]++;account.total++;if(x.currentEvent){account.currentEventMinimum??=Array(8).fill(0);account.currentEventMinimum[x.color]++;}}
  check(total(f.stored)+f.gold+f.large<=state.data.seedCapacity,'花苗容量不足。');
  check(account.total<=state.data.capacity,'皮克敏容量不足。');
  validateSeedDetails(account,items);
 }
 return {account,items,newKeys:[...newKeys],stored:total(f.stored)+f.gold+f.large,planted:total(f.planted)+(f.plantedGold??0)+(f.plantedLarge??0)};
}
