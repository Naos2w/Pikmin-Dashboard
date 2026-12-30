import {eventIdFor,newQueue,appendActions,prepareCommit} from './mutation-queue.mjs';
import {previewGlobalQueue} from './global-queue-preview.mjs';

const species=['red','yellow','blue','purple','white','winged','rock','ice'];
// Decode only IDs whose existing protocol encodes exact operation details.
// An ordinal is meaningful only against the original snapshot.
export function historicalRecommendation(state,source,a){
 if(a.kind!=='completeRecommendation'||a.confirmed!==true)return null;
 const id=a.recommendationId;
 if((state.history??[]).some(e=>e.account===a.account&&!e.undone&&e.recommendation?.id===id&&e.recommendation?.date===a.planDate))return null;
 const acquisition=/^acquire:([^|:]+)\|([^|:]+)$/.exec(id);
 if(acquisition&&species.includes(acquisition[2]))return {account:a.account,kind:'collect',seedType:'normal',color:species.indexOf(acquisition[2]),seedDetail:{category:acquisition[1]}};
 if(source.baseKey!==state.baseKey)return null;
 const group=/^release-group:(ordinary|event):([^|:]+)\|([^|:]+)\|([^|:]+):\d+$/.exec(id);
 if(group&&species.includes(group[4]))return {account:a.account,kind:'inventoryRelease',color:species.indexOf(group[4]),quantity:1,confirmed:true,releaseDetail:{kind:group[1],category:group[2],series:group[3]}};
 const gold=/^gold-group:([^|:]+)\|([^|:]+)\|([^|:]+)$/.exec(id);
 if(gold&&species.includes(gold[3])&&a.goldReviewConfirmed===true&&Number.isInteger(a.goldReviewQuantity)&&a.goldReviewQuantity>0)return {account:a.account,kind:'inventoryRelease',color:species.indexOf(gold[3]),quantity:a.goldReviewQuantity,confirmed:true,releaseDetail:{kind:'ordinary',category:gold[1],series:gold[2]}};
 const candidate=/^release:(p\d+)$/.exec(id);
 if(candidate){
  const c=state.current.smartManagement?.accounts?.[a.account]?.candidates?.find(x=>x.id===candidate[1]);
  if(c&&species.includes(c.species)&&!(state.smartChanges?.[a.account]??[]).some(x=>x.releaseDetail?.candidateId===c.id))return {account:a.account,kind:'inventoryRelease',color:species.indexOf(c.species),quantity:1,confirmed:true,releaseDetail:{kind:c.basis==='bare_covered'?'unadorned':'event',candidateId:c.id}};
 }
 return null;
}

// Produce a review only. Never mutate the source draft, submit it, or silently
// discard a row. Explicitly excluded and converted rows are archived by the caller.
export function reviewGlobalQueue(state,source,excluded,requestId,now=new Date().toISOString(),converted=[]){
 const convert=new Set(converted);
 if(source.group!=='all'||source.submission)throw new Error('已送出的清單必須先核對原始請求，不能重新編排。');
 const skip=new Set(excluded),sourceIds=new Set(source.actions.map((_,i)=>eventIdFor(source.requestId,i)));
 const remapped=new Map(),rows=[];
 let queue=newQueue('main','all',requestId,state);
 for(const [index,original] of source.actions.entries()){
  if(skip.has(index)){rows.push({index,status:'excluded'});continue;}
  const suggestion=historicalRecommendation(state,source,original);
  try{
   let a=structuredClone(original);
   if(a.kind==='completeRecommendation'&&(state.history??[]).some(e=>e.account===a.account&&!e.undone&&e.recommendation?.id===a.recommendationId&&e.recommendation?.date===a.planDate))throw new Error('雲端已有同日同推薦的紀錄，請核對是否重複。');
   if(convert.has(index)){if(!suggestion)throw new Error('無法確認原始推薦的實際內容。');a=suggestion;}
   if(source.baseKey!==state.baseKey&&(a.kind==='release'||a.kind==='ordinaryRelease'||(a.kind==='inventoryRelease'&&a.releaseDetail?.candidateId)))throw new Error('盤點基準已改變，此候選需依遊戲實際結果重新登記。');
   if(a.kind==='completeRecommendation'&&(!state.dailyPlan||state.dailyPlan.date!==a.planDate||Date.parse(state.dailyPlan.nextRefreshAt)<=Date.parse(now)))throw new Error('昨日推薦已過期，請核對原始操作後手動重新登記，不能套用今日推薦。');
   if(a.seedId&&sourceIds.has(a.seedId)){
    if(!remapped.has(a.seedId))throw new Error('依賴前方尚未通過核對的花苗操作。');
    a.seedId=remapped.get(a.seedId);
   }
   const next=appendActions(queue,[a]);
   previewGlobalQueue(state,next,now);prepareCommit(next,state);
   remapped.set(eventIdFor(source.requestId,index),eventIdFor(requestId,queue.actions.length));
   queue=next;rows.push({index,status:'valid',...(convert.has(index)?{converted:true,suggestion}: {})});
  }catch(e){rows.push({index,status:'conflict',message:e instanceof Error?e.message:String(e),...(suggestion?{suggestion}: {})});}
 }
 return {queue,rows,canApply:queue.actions.length>0&&rows.every(r=>r.status!=='conflict')};
}
