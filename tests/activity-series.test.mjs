import {test} from 'node:test';
import assert from 'node:assert/strict';
import {knownActivitySeries,activitySeries,activitySeriesForLabel,activeActivitySeries,withActivityCatalogVersion} from '../src/activity-series.mjs';
import {collectionCatalog,collectionProjection} from '../server/decor-collection.mjs';
import {summarizeAccount} from '../src/management-summary.mjs';
test('Taiwan date boundary preserves December history and January 8+8+7 catalog',()=>{
 assert.deepEqual(activeActivitySeries('2026-12-31T15:59:59Z').map(s=>s.id),['handbell','ornament2025','ballOrnament']);
 const active=activeActivitySeries('2026-12-31T16:00:00Z');
 assert.deepEqual(active.map(s=>[s.id,s.colors.length]),[['wagashi',8],['osechi',8],['partyPopper2025',7]]);
 assert.equal(activeActivitySeries('2027-01-31T16:00:00Z').length,0);
 assert.equal(activitySeries('handbell').label,'手搖鈴');
 assert.equal(activitySeriesForLabel('2025 派對拉炮').id,'partyPopper2025');
 assert.equal(activitySeries('partyPopper2025').colors.includes(7),false);
 assert.equal(knownActivitySeries().length,6);
 assert.equal(withActivityCatalogVersion(4,()=>activeActivitySeries('2027-01-01T00:00:00+08:00')).length,0);
 assert.equal(knownActivitySeries().length,6);
});
test('adding slots cannot add ownership; only exact account hatch evidence unlocks',()=>{
 const d={snapshots:[]};
 const event=collectionCatalog(d).filter(v=>v.category==='newYear');
 assert.equal(event.length,23);
 assert.deepEqual(collectionProjection(d,[]),{main:[],c1:[],c2:[]});
 const events=[{id:'a',account:'c1',kind:'hatch',color:7,eventSeries:'wagashi'},{id:'b',account:'main',kind:'hatch',color:7,eventSeries:'partyPopper2025'}];
 assert.deepEqual(collectionProjection(d,events),{main:[],c1:['newYear|wagashi|ice'],c2:[]});
});
test('January existing and newly hatched evidence is counted only in correct series',()=>{
 const r=summarizeAccount({now:'2027-01-01T08:00:00+08:00',counts:[40,40,40,40,40,40,40,40],census:{eventVariants:[{category:'newYear',series:'osechi',species:'red',count:2},{category:'holiday',series:'handbell',species:'blue',count:4}]},changes:[{kind:'hatch',color:7,eventSeries:'wagashi'}]});
 assert.deepEqual(r.activeSeries.map(s=>[s.id,s.count]),[['wagashi',1],['osechi',2],['partyPopper2025',0]]);
 assert.equal(r.activeEventCount,3);
});

test('collection gaps use confirmed unlocks (not roster totals or other accounts)',()=>{
 const r=summarizeAccount({now:'2027-01-01T08:00:00+08:00',counts:Array(8).fill(40),census:{eventVariants:[]},collectionKeys:['newYear|osechi|red']});
 assert.equal(r.activeSeries[1].catalogTotal,8);
 assert.equal(r.activeSeries[1].unconfirmed.length,7);
 assert.ok(!r.activeSeries[1].unconfirmed.includes('red'));
 assert.equal(r.activeSeries[0].unconfirmed.length,8);
});

test('ledger unlocks stay visible even when current roster is unverified',async()=>{
 const {applyCollectionOwnership,collectionCards}=await import('../src/decor-catalog.mjs');
 const raw=collectionCards([],{unreliable:true});
 const rows=applyCollectionOwnership(raw,['restaurant|chefHat|red']);
 const chef=rows.find(c=>c.id==='restaurant').series.find(s=>s.id==='chefHat');
 assert.deepEqual(chef.slots.find(s=>s.species==='red'),{species:'red',state:'held',count:null});
 assert.equal(chef.slots.find(s=>s.species==='blue').state,'missing');
 assert.equal(raw.find(c=>c.id==='restaurant').series.find(s=>s.id==='chefHat').slots[0].state,'unknown');
 const g=[{id:'holiday|handbell',series:[{id:'handbell',slots:[{species:'red',state:'unknown',count:null}]}]}];
 assert.equal(applyCollectionOwnership(g,['holiday|handbell|red'],{event:true})[0].series[0].slots[0].state,'held');
});
