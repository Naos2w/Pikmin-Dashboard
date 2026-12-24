import {mutationGroupFor,eventIdFor} from './mutation-queue.mjs';
import {previewSeedQueue,seedRecommendation} from './seed-queue-preview.mjs';
import {previewInventoryQueue} from './inventory-queue-preview.mjs';
import {previewDecorQueue} from './decor-queue-preview.mjs';
const check=(v,m)=>{if(!v)throw new Error(m)};
export function actionGroup(state,a){
 return a.kind==='completeRecommendation'?(seedRecommendation(state,a)?'seed':'inventory'):mutationGroupFor(a.kind);
}
export function previewGlobalQueue(state,q,now=new Date().toISOString()){
 check(q.group==='all'&&!q.submission&&q.baseKey===state.baseKey&&q.revision===state.revision,'資料版本已更新，請核對待同步操作。');
 const current={...state.current,accounts:{...state.current.accounts}},marks={...state.marks},seedDetails={...state.seedDetails},decorCollection={...state.decorCollection};
 const live={...state,current,marks,seedDetails,decorCollection};
 const seen=new Set(),releaseCounts={},rows=[];
 for(const [index,a] of q.actions.entries()){
  const account=a.account,group=actionGroup(state,a);
  check(group&&current.accounts[account],'不支援的待同步操作。');
  const unique=a.kind==='completeRecommendation'?'recommendation:'+a.recommendationId:a.kind==='ordinaryRelease'?'ordinary:'+a.candidateId:a.kind==='release'?'legacy:'+a.candidate:a.kind==='inventoryRelease'&&a.releaseDetail?.candidateId?'candidate:'+a.releaseDetail.candidateId:null;
  if(unique){const id=account+':'+unique;check(!seen.has(id),'此操作已在待同步清單。');seen.add(id);}
  const part={...q,group,account,requestId:eventIdFor(q.requestId,index),actions:[a]};
  if(group==='seed'){
   const p=previewSeedQueue(live,part,now);
   current.accounts[account]=p.account;seedDetails[account]=p.items;
   decorCollection[account]=[...new Set([...(decorCollection[account]??[]),...p.newKeys])];
  }else if(group==='inventory'){
   const p=previewInventoryQueue(live,part);
   releaseCounts[account]=(releaseCounts[account]??0)+p.quantity;check(releaseCounts[account]<=30,'每帳號每批最多 30 隻放生個體。');
   current.accounts[account]=p.account;marks[account]=p.marks;
  }else{
   const p=previewDecorQueue(live,part,now);
   seedDetails[account]=p.items;decorCollection[account]=p.owned;
  }
  rows.push({account,group,kind:a.kind});
 }
 return {current,marks,seedDetails,decorCollection,rows};
}
