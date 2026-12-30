import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {project,transact} from '../server/records.mjs';
import {demo} from './fixtures/demo.mjs';
const now='2026-12-30T16:00:00+08:00';
const act=(events,action,requestId=randomUUID())=>{const s=project(demo,events,now);return transact(demo,events,{baseKey:s.baseKey,revision:s.revision,requestId,action},now)};
const make=account=>({account,kind:'inventoryReconcile',confirmed:true,completeCensus:true,observedAt:now,evidence:'fixture: full visual census',counts:[1,2,3,4,5,6,7,8],seeds:[{seedType:'normal',color:2,stage:'stored',ready:false,detail:{category:'other',note:'unknown bowl'}},{seedType:'gold',stage:'planted',ready:true,detail:{category:'event',series:'partial label'}}]});
test('observed absolute counts are independent of gameplay actions, preserve history and undo',()=>{
 const old=act([],{account:'main',kind:'collect',seedType:'normal',color:2,seedDetail:{category:'other',note:'fixture'}});
 const id=randomUUID(),next=act(old.events,make('main'),id),a=next.state.current.accounts.main;
 assert.equal(a.total,36);assert.deepEqual(a.counts,make('main').counts);
 assert.deepEqual(a.seedling.stored,[0,0,1,0,0,0,0,0]);assert.equal(a.seedling.plantedGold,1);
 assert.equal(next.state.seedDetails.main.find(x=>x.id===old.events[0].id).stage,'reconciled');
 assert.equal(next.state.seedDetails.main.find(x=>x.id===id+'-s2').ready,true);
 assert.deepEqual(next.events[0],old.events[0]);assert.deepEqual(next.state.current.accounts.c1,old.state.current.accounts.c1);
 assert.throws(()=>act(next.events,{account:'main',kind:'plant',seedType:'normal',color:2,seedId:old.events[0].id}),/指定花苗/);
 assert.throws(()=>act(next.events,{account:'main',kind:'release',candidate:0,marked:true}),/舊候選/);
 const undone=act(next.events,{account:'main',kind:'undo',targetId:id});assert.deepEqual(undone.state.current.accounts.main,old.state.current.accounts.main);assert.deepEqual(undone.state.seedDetails.main,old.state.seedDetails.main);
});
test('one multi-account batch is atomic, version checked and idempotent',()=>{
 const batch={kind:'batch',account:'main',group:'all',confirmed:true,actions:['main','c1','c2'].map(make)};
 const before=project(demo,[],now),id=randomUUID(),body={baseKey:before.baseKey,revision:0,requestId:id,action:batch},out=transact(demo,[],body,now);
 assert.equal(out.events.length,3);assert.equal(out.events[2].batchId,id);assert.equal(transact(demo,out.events,body,now).events.length,3);
 assert.throws(()=>transact(demo,out.events,{...body,requestId:randomUUID()},now),/資料已被/);
 const bad=structuredClone(batch);bad.actions[2].seeds[0].ready=true;
 assert.throws(()=>act([],bad),/花苗格式/);assert.equal(before.revision,0);
 assert.throws(()=>act([],{...batch,actions:[make('main'),make('main')]}),/不得與/);
 assert.throws(()=>act([],{...batch,actions:[make('main'),{account:'main',kind:'collect',seedType:'normal',color:0}]}),/不得與/);
});
test('incomplete, future and invalid observations fail closed',()=>{
 for(const patch of [{completeCensus:false},{confirmed:false},{observedAt:'2099-01-01'},{counts:[-1,0,0,0,0,0,0,0]},{evidence:''}])assert.throws(()=>act([],{...make('main'),...patch}));
});
