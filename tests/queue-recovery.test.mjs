import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project,transact} from '../server/records.mjs';
import {newQueue,appendActions,prepareCommit,eventIdFor} from '../src/mutation-queue.mjs';
import {reviewGlobalQueue} from '../src/queue-recovery.mjs';
const a='main',old='desktop-draft-001',fresh='desktop-recovery-001';
const collect={account:a,kind:'collect',seedType:'normal',color:0,seedDetail:{category:'restaurant',series:'chefHat',knownColor:0}};
const make=(s,actions,id=old)=>appendActions(newQueue('main','all',id,s),actions);
const phone=base=>transact(demo,[],prepareCommit(make(base,[{...collect,account:'c1'}],'phone-draft-001'),base).submission);
test('phone writes first: review preserves desktop operations and rebinds dependent seed IDs without sending',()=>{
 const initial=project(demo,[]),q=make(initial,[collect,{account:a,kind:'plant',seedType:'normal',color:0,seedId:old}]),original=structuredClone(q);
 const mobile=phone(initial),r=reviewGlobalQueue(mobile.state,q,[],fresh);
 assert.equal(r.canApply,true);assert.equal(r.queue.revision,mobile.state.revision);assert.equal(r.queue.actions[1].seedId,fresh);assert.deepEqual(q,original);
 const committed=transact(demo,mobile.events,prepareCommit(r.queue,mobile.state).submission);
 assert.equal(committed.events.length,3);assert.deepEqual(committed.state.current.accounts.c1,mobile.state.current.accounts.c1);
});
test('expired recommendation remains an explicit conflict; later independent operations survive only after confirmation',()=>{
 const initial=project(demo,[]),q=make(initial,[{account:a,kind:'completeRecommendation',planDate:'2025-01-01',recommendationId:'yesterday',confirmed:true},collect,{account:a,kind:'plant',seedType:'normal',color:0,seedId:eventIdFor(old,1)}]),mobile=phone(initial);
 const blocked=reviewGlobalQueue(mobile.state,q,[],fresh,'2026-12-30T00:00:00Z');
 assert.equal(blocked.canApply,false);assert.deepEqual(blocked.rows.map(r=>r.status),['conflict','valid','valid']);
 const kept=reviewGlobalQueue(mobile.state,q,[0],fresh,'2026-12-30T00:00:00Z');
 assert.equal(kept.canApply,true);assert.deepEqual(kept.rows.map(r=>r.status),['excluded','valid','valid']);assert.equal(kept.queue.actions[1].seedId,fresh);assert.equal(q.actions.length,3);
});
test('excluding an acquisition does not silently bind a dependent plant to another entry',()=>{
 const s=project(demo,[]),q=make(s,[collect,{account:a,kind:'plant',seedType:'normal',color:0,seedId:old},{...collect,account:'c1'}]);
 const r=reviewGlobalQueue(s,q,[0],fresh);
 assert.equal(r.canApply,false);assert.deepEqual(r.rows.map(r=>r.status),['excluded','conflict','valid']);assert.match(r.rows[1].message,/依賴/);
 assert.equal(reviewGlobalQueue(s,q,[0,1,2],fresh).canApply,false);
});
test('frozen submissions cannot be rewritten, and snapshot-bound release candidates need explicit review',()=>{
 const s=project(demo,[]),q=make(s,[collect]);
 assert.throws(()=>reviewGlobalQueue(s,prepareCommit(q,s),[],fresh),/原始請求/);
 const candidate=make(s,[{account:a,kind:'release',candidate:0,marked:true},collect]);
 const r=reviewGlobalQueue({...s,baseKey:'new-snapshot'},candidate,[],fresh);
 assert.equal(r.canApply,false);assert.match(r.rows[0].message,/盤點基準/);assert.equal(r.rows[1].status,'valid');
});
test('exact historical acquisition can be explicitly converted without losing linked plant; duplicate history stays blocked',()=>{
 const s=project(demo,[]),rec={account:a,kind:'completeRecommendation',planDate:'2025-01-01',recommendationId:'acquire:restaurant|red',confirmed:true};
 const q=make(s,[rec,{account:a,kind:'plant',seedType:'normal',color:0,seedId:old}]);
 const r=reviewGlobalQueue(s,q,[],fresh,'2026-12-30T00:00:00Z');
 assert.equal(r.canApply,false);assert.equal(r.rows[0].suggestion.kind,'collect');
 const converted=reviewGlobalQueue(s,q,[],fresh,'2026-12-30T00:00:00Z',[0]);
 assert.equal(converted.canApply,true);assert.equal(converted.queue.actions[1].seedId,fresh);assert.equal(q.actions[0].kind,'completeRecommendation');
 const duplicate={...s,history:[{account:a,recommendation:{id:rec.recommendationId,date:rec.planDate}}]};
 assert.equal(reviewGlobalQueue(duplicate,q,[],fresh,'2026-12-30T00:00:00Z',[0]).canApply,false);
});
test('historical group release conversion uses exact encoded identity and is blocked after snapshot change',()=>{
 const s=project(demo,[]),rec={account:a,kind:'completeRecommendation',planDate:'2025-01-01',recommendationId:'release-group:ordinary:restaurant|chefHat|yellow:1',confirmed:true};
 const q=make(s,[rec]);
 const r=reviewGlobalQueue(s,q,[],fresh,'2026-12-30T00:00:00Z',[0]);
 assert.equal(r.canApply,true);assert.deepEqual(r.queue.actions[0].releaseDetail,{kind:'ordinary',category:'restaurant',series:'chefHat'});
 assert.equal(reviewGlobalQueue({...s,baseKey:'new-snapshot'},q,[],fresh,'2026-12-30T00:00:00Z',[0]).canApply,false);
});

test('expired verified event group never silently downgrades release guard; independent queued changes stay intact',()=>{
 const s=project(demo,[]),rec={account:a,kind:'completeRecommendation',planDate:'2025-01-01',recommendationId:'release-group:verified-event:event|party2025|yellow:1',confirmed:true};
 const q=make(s,[rec,collect]),original=structuredClone(q);
 const blocked=reviewGlobalQueue(s,q,[],fresh,'2026-12-30T00:00:00Z');
 assert.deepEqual(blocked.rows.map(r=>r.status),['conflict','valid']);
 assert.equal(blocked.rows[0].suggestion,undefined);
 assert.equal(reviewGlobalQueue(s,q,[],fresh,'2026-12-30T00:00:00Z',[0]).canApply,false);
 const kept=reviewGlobalQueue(s,q,[0],fresh,'2026-12-30T00:00:00Z');
 assert.equal(kept.canApply,true);assert.deepEqual(kept.queue.actions,[collect]);assert.deepEqual(q,original);
});
