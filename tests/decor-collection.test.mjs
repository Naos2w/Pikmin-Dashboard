import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {CATALOG} from '../src/decor-catalog.mjs';
import {collectionProjection,decorKey} from '../server/decor-collection.mjs';
import {project,transact} from '../server/records.mjs';
import {demo} from './fixtures/demo.mjs';
import {collectionAssessment,buildAcquisitionPlan} from '../src/smart-management.mjs';
test('historical unlock suppresses collection acquisition without inventing holdings',()=>{
 const history=CATALOG.filter(x=>x.kind!=='rare'&&x.category==='cinema'&&x.species==='red').map(decorKey);
 assert.ok(history.length);
 const families=[];
 assert.equal(collectionAssessment(families,'cinema','red',history).status,'alreadyHeld');
 const account={stored:0,seedlings:[],roster:[]};
 const plan=buildAcquisitionPlan(account,families,{history});
 assert.equal(plan.rows.find(x=>x.id==='cinema|red').action,'complete');
 assert.deepEqual(families,[]);
 assert.equal(buildAcquisitionPlan(account,families).rows.find(x=>x.id==='cinema|red').action,'acquire');
});
test('observed event variants are shared as catalog options, not account ownership',()=>{
 const d=structuredClone(demo), event={category:'event',series:'testEvent',species:'red',count:1};
 d.snapshots.at(-1).fullCensus={accounts:{main:{eventVariants:[event]}}};
 const k=decorKey(event),s=project(d,[]);
 assert.ok(s.decorCollection.main.includes(k));
 assert.ok(!s.decorCollection.c1.includes(k));
 const r=act(d,[],{account:'c1',kind:'decorBatch',keys:[k]});
 assert.ok(r.state.decorCollection.c1.includes(k));
 assert.deepEqual(r.state.current,s.current);
 const next=structuredClone(d.snapshots.at(-1));next.at='2027-01-01T00:00:00Z';next.fullCensus.accounts.main.eventVariants=[];d.snapshots.push(next);
 assert.ok(project(d,r.events).decorCollection.c1.includes(k));
 assert.ok(project(d,r.events).decorCollection.main.includes(k));
 const u=act(d,r.events,{account:'c1',kind:'undo',targetId:r.events[0].id});
 assert.ok(!u.state.decorCollection.c1.includes(k));
 assert.ok(u.state.decorCollection.main.includes(k));
 assert.deepEqual(u.state.current,project(d,r.events).current);
});
const v=CATALOG.find(v=>v.kind==='ordinary'), k=decorKey(v);
const act=(d,events,action)=>{const s=project(d,events);return transact(d,events,{baseKey:s.baseKey,revision:s.revision,requestId:randomUUID(),action})};
test('batch is account scoped, deduplicated, metadata only and undoable',()=>{
 const d=structuredClone(demo), before=project(d,[]);
 const r=act(d,[],{account:'main',kind:'decorBatch',keys:[k,k]});
 assert.deepEqual(r.state.decorCollection.main,[k]);
 assert.deepEqual(r.state.decorCollection.c1,[]);
 assert.deepEqual(r.state.current,before.current);
 assert.equal(act(d,r.events,{account:'main',kind:'decorBatch',keys:[k]}).events.length,1);
 assert.throws(()=>act(d,r.events,{account:'c1',kind:'undo',targetId:r.events[0].id}));
 assert.throws(()=>act(d,r.events,{account:'main',kind:'decorBatch',keys:['invalid']}));
 const u=act(d,r.events,{account:'main',kind:'undo',targetId:r.events[0].id});
 assert.deepEqual(u.state.decorCollection.main,[]);
});
test('historical verified holdings survive release and later empty census; ambiguous rows do not unlock',()=>{
 const d={snapshots:[{fullCensus:{accounts:{main:{families:[{...v,ordinary:1}]},c1:{families:[{...v,ordinary:0,familyOnly:1}]}}}},{fullCensus:{accounts:{main:{families:[]}}}}]};
 assert.deepEqual(collectionProjection(d,[{kind:'release',account:'main',id:'r'}]),{main:[k],c1:[],c2:[]});
});
test('confirmed seed decoration uses nested result and undo removes only its evidence',()=>{
 const e={kind:'seedDecorated',id:'s',account:'c2',color:['red','yellow','blue','purple','white','winged','rock','ice'].indexOf(v.species),decorResult:{status:'decorated',category:v.category,series:v.series}};
 assert.deepEqual(collectionProjection({snapshots:[]},[e]).c2,[k]);
 assert.deepEqual(collectionProjection({snapshots:[]},[e,{kind:'undo',targetId:'s'}]).c2,[]);
});
