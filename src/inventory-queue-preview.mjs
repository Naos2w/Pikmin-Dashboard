import {resolveRecommendation} from './resolve-recommendation.mjs';
const check=(v,m)=>{if(!v)throw new Error(m)};
export function previewInventoryQueue(state,q){
 check(q.group==='inventory'&&q.baseKey===state.baseKey&&q.revision===state.revision,'資料版本已更新，請核對待同步操作。');
 check(!q.submission,'已送出的佇列需先確認提交結果。');
 const account=structuredClone(state.current.accounts[q.account]),marks=[...state.marks[q.account]];
 const seen=new Set(),recommendations=new Set(),ordinaryIds=new Set(),rows=[];
 let quantity=0;
 for(const raw of q.actions){
  check(raw.account===q.account,'不可混合帳號。');
  let x=raw;
  if(raw.kind==='completeRecommendation'){
   check(!recommendations.has(raw.recommendationId),'此推薦已在待同步清單。');
   recommendations.add(raw.recommendationId);
   x=resolveRecommendation(raw,state).action;
  }
  let color,n,delta,label;
  if(x.kind==='release'){
   check(!state.data.lastAttempt?.ordinaryVariantCensus,'新版逐款盤點已存在，舊候選僅供查閱。');
   const c=account.releaseCandidates?.[x.candidate];
   check(c&&typeof x.marked==='boolean'&&marks.includes(x.candidate)!==x.marked&&!seen.has('legacy:'+x.candidate),'候選已登記或已在待同步清單。');
   seen.add('legacy:'+x.candidate);color=c.color;n=1;delta=x.marked?-1:1;label=c.name;
   if(x.marked)marks.push(x.candidate);else marks.splice(marks.indexOf(x.candidate),1);
  }else if(x.kind==='ordinaryRelease'){
   const audit=state.ordinaryRelease,c=audit?.candidates?.find(v=>v.id===x.candidateId&&v.account===q.account);
   check(x.confirmed===true&&audit?.auditId===x.auditId&&!audit.stale&&c?.canRecord&&!ordinaryIds.has(c.id),'盤點候選不存在、已加入或不可登記。');
   ordinaryIds.add(c.id);color=c.color;n=1;delta=-1;label=c.name;
  }else{
   check(x.kind==='inventoryRelease'&&x.confirmed===true&&['unknown','ordinary','unadorned','event'].includes(x.releaseDetail?.kind),'必須確認已在遊戲放生。');
   color=x.color;n=x.quantity;delta=-n;label=x.releaseDetail.series??x.releaseDetail.kind;
   if(x.releaseDetail.candidateId){check(n===1&&!seen.has(x.releaseDetail.candidateId),'候選已在待同步清單。');seen.add(x.releaseDetail.candidateId);}
  }
  check(Number.isInteger(color)&&color>=0&&color<8&&Number.isInteger(n)&&n>0,'放生種類或數量不符。');
  quantity+=n;check(quantity<=30,'每批最多 30 隻放生個體。');
  account.counts[color]+=delta;account.total+=delta;
  check(account.counts[color]>=0&&account.total>=0&&account.total<=state.data.capacity,'放生數量或庫存容量不符。');
  rows.push({color,quantity:n,delta,label,kind:raw.kind});
 }
 return {account,marks,quantity,rows,ordinaryIds:[...ordinaryIds],recommendations:[...recommendations]};
}
