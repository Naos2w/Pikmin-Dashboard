import {test} from 'node:test';
import assert from 'node:assert/strict';
import {smartSeedBaseline} from '../server/seed-provenance.mjs';
import {releaseOptions} from '../server/release-policy.mjs';
import {buildAcquisitionPlan} from '../src/smart-management.mjs';
test('live census imports planted large event seed without conflating gold or normal seeds',()=>{
 const s={accounts:{main:{seedling:{stored:Array(8).fill(0),planted:Array(8).fill(0),gold:0,large:0,plantedGold:0,plantedLarge:1}}},smartManagement:{schema:'smart-inventory-v1',accounts:{main:{stored:0,planted:1,observedAt:'2026-12-14T01:00:00+08:00',seedlings:[{id:'g1',species:'large',category:'event',series:'手搖鈴',planted:true,ready:false}]}}}};
 const {buckets,items}=smartSeedBaseline(s,'main',30);
 assert.equal(buckets.plantedLarge,1);assert.equal(buckets.plantedGold,0);assert.equal(items[0].seedType,'large');assert.equal(items[0].color,null);
});
test('live census excludes quantity-only duplicate releases',()=>{
 const f={category:'roadside',series:'greenSticker',species:'ice',ordinary:4,rare:0,familyOnly:0,count:4};
 const x=releaseOptions({projection:{account:{candidates:[],reviewedReleaseOnly:true},families:[f]},census:{eventVariants:[{category:'anniversary',series:'fifthAnniversaryToyJewelry',species:'ice',count:4}]},changes:[],counts:[40,40,40,25,40,25,40,25],policy:{elementMinimum:40,allowPastEvents:true}});
 assert.deepEqual(x.groups,[]);assert.deepEqual(x.eligible,[]);
});
test('unknown visual series are verified instead of being recommended as missing',()=>{
 const p=buildAcquisitionPlan({stored:0,seedlings:[],roster:[],unresolvedGroups:['park|blue']},[]);
 const v=p.rows.find(r=>r.id==='park|blue');
 assert.equal(v.action,'verify');assert.equal(v.status,'unknown');assert.deepEqual(v.missing,[]);
 assert.ok(!p.shortlist.some(r=>r.id===v.id));
});
