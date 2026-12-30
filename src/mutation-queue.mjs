// Shared protocol: UI queues and server validation agree on the same groups.
export const mutationGroups=Object.freeze({
  seed:Object.freeze(['collect','plant','hatch','seedIdentify']),
  inventory:Object.freeze(['release','ordinaryRelease','inventoryRelease','inventoryReconcile','rosterReview','goldRosterReview']),
  decor:Object.freeze(['decorBatch','seedDecorated'])
});
export const mutationGroupFor=kind=>Object.keys(mutationGroups).find(group=>mutationGroups[group].includes(kind))??null;
export const MAX_GROUP_ACTIONS=30;
export const MAX_GLOBAL_ACTIONS=90;
export const eventIdFor=(requestId,index)=>index===0?requestId:requestId+'-'+index;

// A queue is scoped to one game account and one operation group. Its stable
// request ID also identifies newly acquired seeds before the first commit.
export function newQueue(account,group,requestId,baseVersion){
  if(!['main','c1','c2'].includes(account)||!(Object.hasOwn(mutationGroups,group)||group==='all'&&account==='main')||typeof requestId!=='string'||!/^[a-zA-Z0-9-]{12,80}$/.test(requestId))throw new Error('Invalid queue identity');
  const {baseKey,revision}=baseVersion??{};
  if(typeof baseKey!=='string'||!Number.isSafeInteger(revision)||revision<0)throw new Error('缺少有效資料版本。');
  return {version:1,account,group,requestId,baseKey,revision,actions:[],submission:null};
}
export function appendActions(queue,actions){
  if(queue.submission)throw new Error('已提交的佇列必須先核對結果。');
  if(!Array.isArray(actions)||!actions.length||queue.actions.length+actions.length>(queue.group==='all'?MAX_GLOBAL_ACTIONS:MAX_GROUP_ACTIONS))throw new Error(`每批最多 ${queue.group==='all'?MAX_GLOBAL_ACTIONS:MAX_GROUP_ACTIONS} 筆操作。`);
  if(!actions.every(a=>a&&['main','c1','c2'].includes(a.account)&&(queue.group==='all'?(mutationGroupFor(a.kind)!==null||a.kind==='completeRecommendation'):a.account===queue.account&&(mutationGroupFor(a.kind)===queue.group||(a.kind==='completeRecommendation'&&queue.group!=='decor')))))throw new Error('不可混合帳號或功能群組。');
  return {...queue,actions:[...queue.actions,...structuredClone(actions)]};
}
export function prepareCommit(queue,{baseKey,revision}){
  if(queue.submission)return queue;
  if(!queue.actions.length||typeof baseKey!=='string'||!Number.isSafeInteger(revision)||revision<0)throw new Error('無法提交：缺少有效操作或資料版本。');
  if(baseKey!==queue.baseKey||revision!==queue.revision)throw new Error('資料版本已更新，請先核對待同步操作。');
  const submission={requestId:queue.requestId,baseKey,revision,action:{account:queue.account,kind:'batch',group:queue.group,confirmed:true,actions:structuredClone(queue.actions)}};
  // Existing HTTP API cap applies to UTF-8 bytes, not JavaScript string length.
  if(new TextEncoder().encode(JSON.stringify(submission)).length>16384)throw new Error('批次請求超過 16 KB。');
  return {...queue,submission};
}

 // Migrate only unfrozen drafts sharing the same viewed revision. Preserve
 // operation order within each old queue, and remap IDs for newly acquired seeds.
 export function mergeDraftQueues(queues,requestId){
   if(!queues.length||queues.some(q=>q.submission||q.group==='undo'))return null;
   const first=queues[0];
   if(queues.some(q=>q.baseKey!==first.baseKey||q.revision!==first.revision))return null;
   if(queues.length===1&&first.group==='all')return first;
   const ordered=[...queues].sort((a,b)=>({inventory:0,seed:1,decor:2,all:3}[a.group]-{inventory:0,seed:1,decor:2,all:3}[b.group]));
   const ids=new Map(),actions=[];
   for(const q of ordered)for(const [i,a] of q.actions.entries()){
     ids.set(eventIdFor(q.requestId,i),eventIdFor(requestId,actions.length));actions.push(a);
   }
   const next=appendActions(newQueue('main','all',requestId,first),actions.map(a=>a.seedId&&ids.has(a.seedId)?{...a,seedId:ids.get(a.seedId)}:a));
   prepareCommit(next,first);return next;
 }
