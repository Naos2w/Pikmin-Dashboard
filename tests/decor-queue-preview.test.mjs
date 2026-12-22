import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project,transact} from '../server/records.mjs';
import {collectionProjection} from '../server/decor-collection.mjs';
import {createNeonStore} from '../server/neon-store.mjs';
import {newQueue,appendActions,prepareCommit} from '../src/mutation-queue.mjs';
import {previewDecorQueue} from '../src/decor-queue-preview.mjs';
import {previewSeedQueue} from '../src/seed-queue-preview.mjs';
const now='2026-12-22T10:00:00Z',account='main',initial=project(demo,[],now);
const seedId='decor-seed-test-001';
const q=(state,group,id,actions)=>appendActions(newQueue(account,group,id,state),actions);
const seedActions=[{account,kind:'collect',seedType:'normal',color:0,seedDetail:{category:'restaurant',series:'chefHat',knownColor:0}},{account,kind:'plant',seedType:'normal',color:0,seedId},{account,kind:'hatch',seedType:'normal',color:0,source:'planted',seedId,currentEvent:false,decorResult:{status:'unadorned'}}];
const seed=transact(demo,[],prepareCommit(q(initial,'seed',seedId,seedActions),initial).submission,now);
const acquire={account,kind:'seedDecorated',seedId,category:'restaurant',series:'chefHat',confirmed:true};
const manual={account,kind:'decorBatch',keys:['restaurant|chefHat|yellow']};
test('decor queue previews same collection and seed provenance as one committed transaction; whole batch undo',()=>{
 const draft=q(seed.state,'decor','decor-queue-test-001',[acquire,manual]),preview=previewDecorQueue(seed.state,draft,now),body=prepareCommit(draft,seed.state).submission;
 const out=transact(demo,seed.events,body,now);
 assert.deepEqual(preview.owned,out.state.decorCollection.main);
 assert.deepEqual(preview.items,out.state.seedDetails.main);
 assert.equal(preview.newKeys.length,2);
 assert.deepEqual(out.state.current.accounts,seed.state.current.accounts);
 assert.deepEqual(out.state.decorCollection.c1,[]);
 assert.equal(transact(demo,out.events,body,now).events.length,out.events.length);
 const u=transact(demo,out.events,{requestId:'decor-undo-test-001',revision:out.state.revision,baseKey:out.state.baseKey,action:{account,kind:'undoBatch',confirmed:true,targetId:out.state.latestUndo.main}},now);
 assert.deepEqual(u.state.decorCollection,seed.state.decorCollection);
 assert.deepEqual(u.state.seedDetails,seed.state.seedDetails);
});
test('decor queue refuses repeated acquisition, invalid catalog keys, stale revisions, and rolled back later failures',()=>{
 const draft=actions=>q(seed.state,'decor','decor-queue-test-002',actions);
 for(const actions of [[manual,manual],[acquire,acquire],[{...manual,keys:['not-real']}],[{...acquire,category:'cinema'}]])assert.throws(()=>previewDecorQueue(seed.state,draft(actions),now));
 assert.throws(()=>previewDecorQueue({...seed.state,revision:99},draft([manual]),now));
 const snapshot=JSON.stringify(seed.events);
 assert.throws(()=>transact(demo,seed.events,prepareCommit(draft([manual,{...acquire,category:'cinema'}]),seed.state).submission,now));
 assert.equal(JSON.stringify(seed.events),snapshot);
});
test('confirmed ordinary hatch unlocks decor in seed batch, never extra inventory',()=>{
 const actions=[...seedActions.slice(0,2),{...seedActions[2],decorResult:{status:'decorated',category:'restaurant',series:'chefHat'}}];
 const draft=q(initial,'seed',seedId,actions),preview=previewSeedQueue(initial,draft,now);
 const out=transact(demo,[],prepareCommit(draft,initial).submission,now);
 assert.deepEqual(preview.newKeys,out.state.decorCollection.main);
 assert.deepEqual(out.state.decorCollection.main,['restaurant|chefHat|red']);
 assert.equal(out.state.current.accounts.main.total,initial.current.accounts.main.total+1);
});
test('confirmed activity hatch unlocks exact known event variant without a census, release preserves history and undo removes evidence',()=>{
 const id='event-seed-test-001',actions=[{account,kind:'collect',seedType:'gold',seedDetail:{category:'event',series:'手搖鈴'}},{account,kind:'plant',seedType:'gold',seedId:id},{account,kind:'hatch',seedType:'gold',color:0,source:'planted',seedId:id,currentEvent:true,eventSeries:'handbell'}];
 const draft=q(initial,'seed',id,actions),preview=previewSeedQueue(initial,draft,now);
 const out=transact(demo,[],prepareCommit(draft,initial).submission,now);
 assert.deepEqual(preview.newKeys,out.state.decorCollection.main);
 assert.deepEqual(initial.decorCollection.main,[]);
 assert.ok(initial.decorCatalog.some(v=>v.category==='holiday'&&v.series==='handbell'&&v.species==='red'));
 assert.deepEqual(out.state.decorCollection.main,['holiday|handbell|red']);
 assert.deepEqual(out.state.decorCollection.c1,[]);
 assert.deepEqual(collectionProjection(demo,[...out.events,{kind:'inventoryRelease',account,color:0,quantity:1}]).main,['holiday|handbell|red']);
 assert.deepEqual(collectionProjection(demo,[...out.events,{kind:'undo',targetId:out.events.at(-1).id}]).main,[]);
 assert.deepEqual(collectionProjection(demo,[{kind:'hatch',account,color:7,eventSeries:'ballOrnament'},{kind:'hatch',account,color:0,currentEvent:true}]).main,[]);
});
test('separate groups require explicit revision review after another commit and retain both results',()=>{
 const seedDraft=q(initial,'seed',seedId,seedActions),decorDraft=q(initial,'decor','decor-cross-group-001',[manual]);
 const saved=transact(demo,[],prepareCommit(decorDraft,initial).submission,now);
 assert.throws(()=>previewSeedQueue(saved.state,seedDraft,now));
 assert.throws(()=>prepareCommit(seedDraft,saved.state));
 const reviewed={...seedDraft,revision:saved.state.revision};previewSeedQueue(saved.state,reviewed,now);
 const result=transact(demo,saved.events,prepareCommit(reviewed,saved.state).submission,now);
 assert.deepEqual(result.state.decorCollection.main,['restaurant|chefHat|yellow']);
 assert.equal(result.state.current.accounts.main.total,initial.current.accounts.main.total+1);
});
test('mock Neon commits one UPDATE per decor batch and whole undo; identical retries write nothing',async()=>{
 let row={snapshots_text:JSON.stringify(demo),operations_text:JSON.stringify({version:1,events:seed.events}),revision:seed.events.length},log=[];
 const client={async query(sql,args){
  log.push(sql);
  if(sql.startsWith('SELECT'))return {rows:[{...row}]};
  if(sql.startsWith('UPDATE')){row={...row,operations_text:args[0],revision:args[1]};return {rowCount:1}}
  return {};
 },release(){}};
 const store=createNeonStore({connect:async()=>client});
 const body=prepareCommit(q(seed.state,'decor','decor-mock-sql-001',[acquire,manual]),seed.state).submission;
 const invalid={...body,action:{...body.action,actions:[manual,{...acquire,category:'cinema'}]}};
 await assert.rejects(store.action(invalid));assert.equal(log.filter(s=>s.startsWith('UPDATE')).length,0);assert.equal(log.at(-1),'ROLLBACK');
 log=[];const after=await store.action(body);
 assert.equal(log.filter(s=>s.startsWith('SELECT')).length,1);assert.equal(log.filter(s=>s.startsWith('UPDATE')).length,1);assert.equal(log.at(-1),'COMMIT');
 log=[];await store.action(body);assert.equal(log.filter(s=>s.startsWith('UPDATE')).length,0);
 const undo={requestId:'decor-mock-undo-001',baseKey:after.baseKey,revision:after.revision,action:{account,kind:'undoBatch',confirmed:true,targetId:after.latestUndo.main}};
 log=[];const result=await store.action(undo);assert.equal(log.filter(s=>s.startsWith('UPDATE')).length,1);assert.equal(log.at(-1),'COMMIT');
 assert.deepEqual(result.decorCollection,seed.state.decorCollection);
 log=[];await store.action(undo);assert.equal(log.filter(s=>s.startsWith('UPDATE')).length,0);
 await assert.rejects(store.action({...undo,action:{...undo.action,targetId:'different'}}),e=>e.status===409);
});
