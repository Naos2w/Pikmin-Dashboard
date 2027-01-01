import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeAccount,transitionOrdinary} from '../src/management-summary.mjs';
import {buildAcquisitionPlan} from '../src/smart-management.mjs';
const now='2026-12-14T10:00:00+08:00';
const counts=[40,41,40,26,40,28,40,20];
const census={eventVariants:[{category:'holiday',series:'handbell',species:'red',count:8},{category:'anniversary',series:'fifthAnniversaryToyJewelry',species:'purple',count:12}]};
test('management distinguishes event totals from ordinary transition targets and uses real seed facts',()=>{
 const m=summarizeAccount({census,counts,items:[{id:'seed1',stage:'stored',color:3,detail:{category:'airport',knownColor:3}},{id:'hatch1',stage:'hatched',detail:{category:'event',series:'手搖鈴'}}],changes:[{kind:'hatch',color:0,seedId:'hatch1',currentEvent:true},{kind:'inventoryRelease',color:3,quantity:1,releaseDetail:{kind:'event',category:'anniversary',series:'fifthAnniversaryToyJewelry'}}],now});
 assert.equal(m.elementReady,5);
 assert.equal(m.ordinary[0],31);assert.equal(m.ordinary[3],15);
 assert.equal(m.gaps[3],5);assert.equal(m.remaining[3],4);assert.deepEqual(m.preferred,['purple']);
 assert.equal(m.activeEventCount,9);assert.equal(m.activeEventUncertain,false);
 assert.equal(transitionOrdinary[6],30);
});
test('unknown release does not guess ordinary or current series, expiry respects actual local midnight',()=>{
 const m=summarizeAccount({census,counts,changes:[{kind:'inventoryRelease',color:0,quantity:1,releaseDetail:{kind:'unknown'}}],now});
 assert.equal(m.ordinary[0],null);assert.equal(m.gaps[0],null);assert.equal(m.activeEventUncertain,true);
 assert.equal(m.activeEventCount,0);
 assert.equal(summarizeAccount({census,counts,now:'2026-12-31T23:45:00+08:00'}).activeSeries.length,3);
 assert.deepEqual(summarizeAccount({census,counts,now:'2027-01-01T00:00:00+08:00'}).activeSeries.map(s=>s.id),['wagashi','osechi','partyPopper2025']);
 assert.equal(summarizeAccount({census,counts,now:'2027-02-01T00:00:00+08:00'}).activeSeries.length,0);
});
test('known transition shortages prioritize reachable useful missing decor, never theme park',()=>{
 const a={stored:28,seedlings:[],roster:[],uncertainSpecies:[]};
 const p=buildAcquisitionPlan(a,[],{preferredSpecies:['ice']});
 assert.equal(p.shortlist.length,2);assert.ok(p.shortlist.every(r=>r.species==='ice'&&r.category!=='themePark'&&r.difficulty!=='C'));
});


test('transition uses verified groups after reconciliation and does not restore stale identities',()=>{
 const data={now:'2027-01-01T10:00:00+08:00',counts:[44,42,45,26,40,33,40,23],minimums:[40,40,40,20,40,15,40,15],collectionKeys:['holiday|ornament2025|winged'],census:{eventVariants:[{category:'holiday',series:'ornament2025',species:'winged',count:5},{category:'halloween',series:'halloweenLight',species:'purple',count:4},{category:'newYear',series:'osechi',species:'red',count:3}]},changes:[{id:'r',kind:'inventoryReconcile'},{kind:'rosterReview',censusId:'r',groups:[{kind:'event',category:'holiday',series:'ornament2025',color:5,count:4,expected:5},{kind:'roadsideAggregate',color:2,count:5,expected:4}]},{kind:'hatch',color:5,decorResult:{status:'unadorned'}},{kind:'hatch',color:0,eventSeries:'wagashi',currentEvent:true}]};
 const m=summarizeAccount(data);
 assert.deepEqual(m.ordinary,Array(8).fill(null));
 assert.deepEqual(m.transition.bounds[5],{min:1,max:29});
 assert.equal(m.transition.bounds[2].min,5);
 assert.equal(m.transition.history.find(r=>r.series==='ornament2025').confirmed,4);
 assert.equal(m.transition.history.find(r=>r.series==='ornament2025').reviewMax,3);
 assert.equal(m.transition.history.find(r=>r.series==='halloweenLight').confirmed,0);
 assert.ok(!m.transition.history.some(r=>r.series==='osechi'));
 assert.equal(m.activeEventCount,1);
 assert.equal(m.transition.activeGroups[0].series,'wagashi');
 const after=summarizeAccount({...data,changes:[...data.changes,{kind:'inventoryRelease',color:5,quantity:1,releaseDetail:{kind:'unknown'}}]});
 assert.equal(after.transition.history.find(r=>r.series==='ornament2025').confirmed,0);
 assert.deepEqual(after.transition.bounds[5],{min:0,max:33});
});
test('no new activity or historical group may bypass per-color floors',()=>{
 const m=summarizeAccount({now:'2027-01-01T08:00:00+08:00',counts:[40,40,40,20,40,15,40,15],minimums:[40,40,40,20,40,15,40,15],census:{eventVariants:[{category:'holiday',series:'handbell',species:'red',count:8},{category:'newYear',series:'wagashi',species:'winged',count:4}]}});
 assert.equal(m.transition.history[0].reviewMax,0);
 assert.equal(m.transition.activeGroups[0].reviewMax,0);
 assert.deepEqual(m.transition.bounds[0],{min:32,max:32});
});
