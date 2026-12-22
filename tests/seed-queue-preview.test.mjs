import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project,transact} from '../server/records.mjs';
import {newQueue,appendActions,prepareCommit,eventIdFor} from '../src/mutation-queue.mjs';
import {previewSeedQueue} from '../src/seed-queue-preview.mjs';
const state=project(demo,[]),account='main',id='seed-preview-regression-01';
const collect={account,kind:'collect',seedType:'normal',color:0,seedDetail:{category:'restaurant',series:'chefHat',knownColor:0}};
const plant={account,kind:'plant',seedType:'normal',color:0,seedId:eventIdFor(id,0)};
const hatch={account,kind:'hatch',seedType:'normal',color:0,source:'planted',seedId:plant.seedId,currentEvent:false,decorResult:{status:'unadorned'}};
const draft=actions=>appendActions(newQueue(account,'seed',id,state),actions);
test('local projection matches committed seed quantities and identities without mutating server state',()=>{
 const snapshot=JSON.stringify(state);
 const q=draft([collect,plant,hatch]);
 const preview=previewSeedQueue(state,q,'2026-12-22T10:00:00Z');
 const result=transact(demo,[],prepareCommit(q,state).submission,'2026-12-22T10:00:00Z').state;
 assert.deepEqual(preview.account.seedling,result.current.accounts.main.seedling);
 assert.equal(preview.account.total,result.current.accounts.main.total);
 assert.deepEqual(preview.items,result.seedDetails.main);
 assert.equal(JSON.stringify(state),snapshot);
});
test('new draft seed is available for planting, then for hatching before committing',()=>{
 const q=draft([collect]);
 assert.equal(previewSeedQueue(state,q).items.find(x=>x.id===id).stage,'stored');
 const p=appendActions(q,[plant]);assert.equal(previewSeedQueue(state,p).items.find(x=>x.id===id).stage,'planted');
 assert.equal(previewSeedQueue(state,appendActions(p,[hatch])).items.find(x=>x.id===id).stage,'hatched');
});
test('draft refuses duplicate plant, wrong seed ID, stale revision and frozen submission',()=>{
 assert.throws(()=>previewSeedQueue(state,draft([collect,plant,plant])));
 assert.throws(()=>previewSeedQueue(state,draft([collect,{...plant,seedId:'wrong'}])));
 assert.throws(()=>previewSeedQueue({...state,revision:1},draft([collect])));
 assert.throws(()=>previewSeedQueue(state,prepareCommit(draft([collect]),state)));
});
