import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {createNeonStore} from '../server/neon-store.mjs';
import {project,transact} from '../server/records.mjs';
import {newQueue,appendActions,prepareCommit,eventIdFor} from '../src/mutation-queue.mjs';

const account='main',requestId='grouped-seed-test-001';
const collect={account,kind:'collect',seedType:'normal',color:0,seedDetail:{category:'restaurant',series:'chefHat',knownColor:0}};
const plant={account,kind:'plant',seedType:'normal',color:0,seedId:eventIdFor(requestId,0)};
const hatch={account,kind:'hatch',seedType:'normal',color:0,source:'planted',currentEvent:false,seedId:plant.seedId,decorResult:{status:'unadorned'}};
const make=(actions,group='seed',id=requestId)=>prepareCommit(appendActions(newQueue(account,group,id,project(demo,[])),actions),project(demo,[]));
test('collect, plant and hatch share one revision-checked batch and retain identity',()=>{
 const q=make([collect,plant,hatch]),before=project(demo,[]);
 const out=transact(demo,[],q.submission);
 assert.equal(out.events.length,3);
 assert.deepEqual(out.events.map(e=>e.kind),['collect','plant','hatch']);
 assert.equal(out.state.seedDetails.main.find(e=>e.id===requestId).stage,'hatched');
 assert.equal(out.state.current.accounts.main.total,before.current.accounts.main.total+1);
 assert.deepEqual(out.state.current.accounts.c1,before.current.accounts.c1);
 assert.equal(out.events.every(e=>e.batchId===requestId&&e.batchGroup==='seed'),true);
 const replay=transact(demo,out.events,q.submission);
 assert.equal(replay.events.length,3);
 assert.throws(()=>transact(demo,out.events,{...q.submission,action:{...q.submission.action,actions:[collect]}}),e=>e.status===409);
 const undo=transact(demo,out.events,{requestId:'grouped-undo-test-001',baseKey:out.state.baseKey,revision:out.state.revision,action:{account,kind:'undoBatch',confirmed:true,targetId:out.events.at(-1).id}});
 assert.equal(undo.state.current.accounts.main.total,before.current.accounts.main.total);
 assert.deepEqual(undo.state.seedDetails.main,before.seedDetails.main);
});
test('bad later operation fails without mutating the original ledger',()=>{
 const events=[],q=make([collect,plant,{...hatch,seedId:'not-a-real-seed'}]);
 assert.throws(()=>transact(demo,events,q.submission),e=>e.status===409);
 assert.deepEqual(events,[]);
});
test('client and server reject cross-function and cross-account batches',()=>{
 const release={account,kind:'release',candidate:0,marked:true};
 assert.throws(()=>make([collect,release]),/功能群組/);
 assert.throws(()=>make([collect,{...collect,account:'c1'}]),/帳號/);
 const q=make([collect]);
 assert.throws(()=>transact(demo,[],{...q.submission,action:{...q.submission.action,actions:[collect,release]}}),/功能群組/);
});
test('queue cannot append after submission and retry keeps the original payload',()=>{
 const q=make([collect]);
 assert.throws(()=>appendActions(q,[collect]),/先核對/);
 assert.equal(prepareCommit(q,{baseKey:'other',revision:5}),q);
 assert.throws(()=>appendActions(newQueue(account,'seed',requestId,project(demo,[])),Array(31).fill(collect)),/30/);
});
test('grouped collection accepts mixed normal and gold seedlings',()=>{
 const q=make([collect,{account,kind:'collect',seedType:'gold',seedDetail:{category:'event',series:'Example event'}}]);
 const s=transact(demo,[],q.submission);
 assert.equal(s.events.length,2);
 assert.deepEqual(s.events.map(e=>e.seedType),['normal','gold']);
});

test('a draft cannot silently adopt a newer inventory revision',()=>{
 const state=project(demo,[]),draft=appendActions(newQueue(account,'seed',requestId,state),[collect]);
 assert.throws(()=>prepareCommit(draft,{baseKey:state.baseKey,revision:state.revision+1}),/版本已更新/);
 assert.throws(()=>prepareCommit(draft,{baseKey:'new snapshot',revision:state.revision}),/版本已更新/);
 assert.equal(draft.submission,null);
});

test('inventory group batches historical candidate and custom release without crossing accounts',()=>{
 const before=project(demo,[]),q=make([{account,kind:'release',candidate:0,marked:true},{account,kind:'inventoryRelease',color:1,quantity:1,confirmed:true,releaseDetail:{kind:'unknown'}}],'inventory','grouped-inventory-001');
 const out=transact(demo,[],q.submission);
 assert.equal(out.state.current.accounts.main.total,before.current.accounts.main.total-2);
 assert.deepEqual(out.state.current.accounts.c1,before.current.accounts.c1);
 assert.equal(out.events.length,2);
});
test('decor group batches acquired decoration and manual catalog registration',()=>{
 const seed=transact(demo,[],make([collect,plant,hatch]).submission);
 const actions=[{account,kind:'seedDecorated',seedId:requestId,category:'restaurant',series:'chefHat',confirmed:true},{account,kind:'decorBatch',keys:['restaurant|chefHat|yellow']}];
 const q=prepareCommit(appendActions(newQueue(account,'decor','grouped-decor-test-001',seed.state),actions),seed.state);
 const out=transact(demo,seed.events,q.submission);
 assert.ok(out.state.decorCollection.main.includes('restaurant|chefHat|red'));
 assert.ok(out.state.decorCollection.main.includes('restaurant|chefHat|yellow'));
 assert.equal(out.state.current.accounts.main.total,seed.state.current.accounts.main.total);
 assert.equal(out.events.length,5);
});

test('one grouped commit issues exactly one locked read and one update; failed batch never writes',async()=>{
 let row={snapshots_text:JSON.stringify(demo),operations_text:JSON.stringify({version:1,events:[]}),revision:0},log=[];
 const client={async query(sql,args){
   log.push(sql);
   if(sql.startsWith('SELECT'))return {rows:[{...row}]};
   if(sql.startsWith('UPDATE')){row={...row,operations_text:args[0],revision:args[1]};return {rowCount:1}}
   return {};
 },release(){}};
 const store=createNeonStore({connect:async()=>client});
 const q=make([collect,plant,hatch]);
 await assert.rejects(store.action({...q.submission,action:{...q.submission.action,actions:[collect,plant,{...hatch,seedId:'missing'}]}}));
 assert.equal(log.filter(s=>s.startsWith('UPDATE')).length,0);
 assert.equal(log.at(-1),'ROLLBACK');
 log=[];
 await store.action(q.submission);
 assert.equal(row.revision,3);
 assert.equal(log.filter(s=>s.startsWith('SELECT')).length,1);
 assert.equal(log.filter(s=>s.startsWith('UPDATE')).length,1);
 assert.equal(log.at(-1),'COMMIT');
 log=[];
 await store.action(q.submission);
 assert.equal(log.filter(s=>s.startsWith('UPDATE')).length,0);
});
