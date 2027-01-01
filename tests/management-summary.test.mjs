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

