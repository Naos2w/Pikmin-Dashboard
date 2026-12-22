// Offline A/B: same current app code and synthetic row for both arms.
// A returns full text for every read (previous DB transport); B honors the
// conditional SELECT cache hints. No connections, credentials or real data.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createNeonStore} from '../server/neon-store.mjs';
import {newQueue,appendActions,prepareCommit} from '../src/mutation-queue.mjs';
import {demo} from '../tests/fixtures/demo.mjs';

const sha=text=>createHash('sha256').update(text).digest('hex');
const bytes=text=>Buffer.byteLength(text??'');
const data=structuredClone(demo),ledger={version:1,events:[],syntheticPadding:''};
data.syntheticPadding='x'.repeat(7511202-bytes(JSON.stringify({...data,syntheticPadding:''})));
ledger.syntheticPadding='y'.repeat(234390-bytes(JSON.stringify(ledger)));
function mock(conditional){
 let row={snapshots_text:JSON.stringify(data),operations_text:JSON.stringify(ledger),revision:0};
 const reads=[],counts={SELECT:0,UPDATE:0,BEGIN:0,COMMIT:0};
 const query=async(sql,args)=>{
  const kind=sql.split(' ')[0];counts[kind]++;
  if(kind==='SELECT'){
   const result={...row};
   if(conditional&&args[0]===sha(row.snapshots_text))result.snapshots_text=null;
   if(conditional&&args[1]===sha(row.operations_text))result.operations_text=null;
   reads.push(bytes(result.snapshots_text)+bytes(result.operations_text));return {rows:[result]};
  }
  if(kind==='UPDATE'){assert.equal(args[2],row.revision);row={...row,operations_text:args[0],revision:args[1]};return {rowCount:1}}
  return {};
 };
 return {store:createNeonStore({query,connect:async()=>({query,release(){}})}),counts,reads,
  externalSnapshotChange(){row={...row,snapshots_text:JSON.stringify({...data,lastAttempt:{...data.lastAttempt,detail:'updated metadata'}})}}};
}
async function run(conditional){
 const m=mock(conditional);let state;
 for(let i=0;i<10;i++)state=await m.store.state();
 const q=prepareCommit(appendActions(newQueue('main','seed','egress-benchmark-001',state),[{account:'main',kind:'collect',seedType:'normal',color:0,seedDetail:{category:'restaurant',series:'chefHat',knownColor:0}}]),state);
 await m.store.action(q.submission);state=await m.store.state();
 const result={counts:{...m.counts},readBytes:m.reads.reduce((a,b)=>a+b,0),perRead:[...m.reads]};
 m.externalSnapshotChange();const refreshed=await m.store.state();
 return {result,afterExternalSnapshotUpdate:m.reads.at(-1),revision:state.revision,accounts:state.current.accounts,refreshedDetail:refreshed.data.lastAttempt.detail};
}
const a=await run(false),b=await run(true);
assert.equal(a.revision,b.revision);assert.deepEqual(a.accounts,b.accounts);assert.equal(a.refreshedDetail,b.refreshedDetail);
assert.equal(b.result.perRead.slice(1).every(n=>n===0),true);
console.log(JSON.stringify({A:a.result,B:b.result,afterExternalSnapshotUpdate:{A:a.afterExternalSnapshotUpdate,B:b.afterExternalSnapshotUpdate},equalResults:true,reductionPercent:+(100*(1-b.result.readBytes/a.result.readBytes)).toFixed(2)},null,2));
