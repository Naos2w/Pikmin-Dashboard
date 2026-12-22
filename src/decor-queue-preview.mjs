import {normalizeDecorBatch,decorKey} from '../server/decor-collection.mjs';
import {normalizeSeedAction,applySeedDetails} from '../server/seed-provenance.mjs';
import {eventIdFor} from './mutation-queue.mjs';
const colors=['red','yellow','blue','purple','white','winged','rock','ice'];
const check=(v,m)=>{if(!v)throw new Error(m)};
export function previewDecorQueue(state,q,now=new Date().toISOString()){
 check(q.group==='decor'&&q.baseKey===state.baseKey&&q.revision===state.revision,'資料版本已更新，請核對待同步操作。');
 check(!q.submission&&state.decorCollection?.[q.account],'已送出或缺少圖鑑基準。');
 const initial=new Set(state.decorCollection[q.account]),owned=new Set(initial),items=structuredClone(state.seedDetails?.[q.account]??[]),rows=[];
 const account=state.current.accounts[q.account];
 for(const [index,x] of q.actions.entries()){
  check(x.account===q.account,'不可混合帳號。');
  if(x.kind==='decorBatch'){
   const op=normalizeDecorBatch(x,{decorCatalog:state.decorCatalog,decorCollection:{[q.account]:[...owned]}});
   check(op.keys.length,'這筆飾品已取得；請移除重複登記。');
   op.keys.forEach(k=>owned.add(k));rows.push({label:op.summary,keys:op.keys});
  }else{
   check(x.kind==='seedDecorated','非圖鑑操作。');
   const op=normalizeSeedAction(x,null,{seedDetails:{[q.account]:items}});
   Object.assign(op,{id:eventIdFor(q.requestId,index),at:now});
   applySeedDetails(account,items,op);
   const key=decorKey({...op.decorResult,species:colors[op.color]});owned.add(key);
   rows.push({label:op.summary,keys:[key],seedId:x.seedId});
  }
 }
 return {owned:[...owned].sort(),newKeys:[...owned].filter(k=>!initial.has(k)),items,rows};
}
