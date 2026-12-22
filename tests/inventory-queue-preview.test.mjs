import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project,transact} from '../server/records.mjs';
import {newQueue,appendActions,prepareCommit} from '../src/mutation-queue.mjs';
import {previewInventoryQueue} from '../src/inventory-queue-preview.mjs';
const now='2026-12-22T10:00:00Z',state=project(demo,[],now),account='main';
const release={account,kind:'inventoryRelease',color:1,quantity:2,confirmed:true,releaseDetail:{kind:'unknown'}};
const candidate={account,kind:'release',candidate:0,marked:true};
const draft=(actions)=>appendActions(newQueue(account,'inventory','inventory-preview-test-01',state),actions);
test('mixed release modes preview and commit agree; single batch undo restores inventory',()=>{
 const snapshot=JSON.stringify(state),q=draft([candidate,release]),preview=previewInventoryQueue(state,q),body=prepareCommit(q,state).submission;
 const out=transact(demo,[],body,now);
 assert.equal(preview.quantity,3);
 assert.equal(preview.account.total,state.current.accounts.main.total-3);
 assert.deepEqual(preview.account.counts,out.state.current.accounts.main.counts);
 assert.deepEqual(preview.marks,out.state.marks.main);
 assert.equal(out.events.length,2);
 const retried=transact(demo,out.events,body,now);
 assert.equal(retried.events.length,2);
 const undone=transact(demo,out.events,{requestId:'inventory-undo-test-01',baseKey:out.state.baseKey,revision:out.state.revision,action:{account,kind:'undoBatch',confirmed:true,targetId:out.state.latestUndo.main}},now);
 assert.deepEqual(undone.state.current.accounts.main.counts,state.current.accounts.main.counts);
 assert.deepEqual(undone.state.marks.main,state.marks.main);
 assert.equal(JSON.stringify(state),snapshot);
});
test('inventory draft blocks duplicates, over-limit, stale revision and unconfirmed operation',()=>{
 assert.throws(()=>previewInventoryQueue(state,draft([candidate,candidate])));
 assert.throws(()=>previewInventoryQueue(state,draft([{...release,quantity:30},candidate])));
 assert.throws(()=>previewInventoryQueue(state,draft([{...release,confirmed:false}])));
 assert.throws(()=>previewInventoryQueue({...state,revision:1},draft([release])));
 assert.throws(()=>previewInventoryQueue(state,prepareCommit(draft([release]),state)));
});
test('commit rejects invalid second release atomically',()=>{
 const events=[],q=draft([release,{...release,color:0,releaseDetail:{kind:'ordinary',category:'restaurant',series:'chefHat'}}]);
 assert.throws(()=>transact(demo,events,prepareCommit(q,state).submission,now));
 assert.deepEqual(events,[]);
 assert.equal(project(demo,events,now).revision,0);
});
test('recommendation resolution supports ordinary group and gold quantity and does not permit duplicate IDs',()=>{
 const planState={...state,dailyPlan:{date:'2026-12-22',accounts:{main:{available:true,release:[{id:'r1',kind:'releaseGroup',status:'pending',group:{kind:'ordinary',species:'red',category:'restaurant',series:'chefHat'}}],acquire:[],strategy:{review:[],goldReview:[{id:'g1',species:'yellow',category:'restaurant',series:'chefHat',quantity:3}]}}}}};
 const r={account,kind:'completeRecommendation',planDate:'2026-12-22',recommendationId:'r1',confirmed:true},g={...r,recommendationId:'g1',goldReviewConfirmed:true,goldReviewQuantity:3};
 const preview=previewInventoryQueue(planState,draft([r,g]));
 assert.equal(preview.quantity,4);
 assert.throws(()=>previewInventoryQueue(planState,draft([r,r])));
 assert.throws(()=>previewInventoryQueue(planState,draft([{...g,goldReviewQuantity:4}])));
});
