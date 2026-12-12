import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {CATALOG,CATEGORIES} from '../src/decor-catalog.mjs';
import {buildFullDecorPlan,summarizeReviewedRoster,summarizeOrdinaryFocusedRoster} from '../scripts/full-decor-census.mjs';

const files=new Map([['start.png',Buffer.from('synthetic start fixture')],['end.png',Buffer.from('synthetic end fixture')]]);
const read=file=>files.get(file);
const digest=b=>createHash('sha256').update(b).digest('hex');
const evidence=[...files].map(([file,b],i)=>({file,id:'frame'+i,account:'main',sha256:digest(b)}));
const slot=(ordinal,state,category,series,species='blue')=>({
  ordinal,state,category,series,species,reviewed:true,reason:'synthetic review',
  evidenceId:'frame0',locator:'r1c'+ordinal
});
const fixture=()=>({schema:'full-decor-roster-review-v1',account:'main',sessionId:'test-session',
  observedAt:'2026-12-10T01:00:00Z',headerStart:3,headerEnd:null,startEvidenceId:'frame0',
  endEvidenceId:null,manualTopReviewed:true,manualEndReviewed:false,manualContinuityReviewed:false,
  evidence:structuredClone(evidence),slots:[slot(1,'catalog_exact','roadside','blueSticker')]});
const complete=x=>({...x,headerEnd:x.headerStart,endEvidenceId:'frame1',
  manualEndReviewed:true,manualContinuityReviewed:true});

test('plan includes every catalog category and exact catalog scope, and event discovery',()=>{
  const p=buildFullDecorPlan();
  assert.equal(p.accounts.length,3);
  assert.equal(p.totals.catalogCategories,CATEGORIES.length);
  assert.equal(p.totals.catalogVariants,CATALOG.length);
  for(const a of p.accounts){
    assert.equal(a.categoryCoverage.length,CATEGORIES.length);
    const keys=a.categoryCoverage.flatMap(c=>c.scopes.flatMap(s=>s.series.map(v=>[c.category,v.id,s.species].join('|'))));
    assert.equal(new Set(keys).size,CATALOG.length);
    assert.deepEqual(new Set(keys),new Set(CATALOG.map(v=>[v.category,v.series,v.species].join('|'))));
    assert.ok(a.additionalScopes.some(s=>s.scope==='event'));
    assert.ok(a.additionalScopes.some(s=>s.scope==='unadorned'));
  }
});

test('partial roster records observed holdings but never infers absence',()=>{
  const r=summarizeReviewedRoster(fixture(),read);
  assert.equal(r.reviewedSlots,1);
  assert.equal(r.unreviewedSlots,2);
  assert.equal(r.coverageComplete,false);
  assert.equal(r.censusComplete,false);
  assert.ok(r.catalogVariants.every(v=>v.finalCount===null));
  assert.equal(r.catalogVariants.find(v=>v.category==='roadside'&&v.series==='blueSticker'&&v.species==='blue').status,'observed_held');
  assert.ok(r.catalogVariants.some(v=>v.status==='not_verified'));
});

test('reconciled roster includes events, bare individuals, and catalog counts',()=>{
  const x=fixture();
  x.slots.push(slot(2,'event_exact','holiday','winterExample'),slot(3,'unadorned_reviewed',null,null));
  const r=summarizeReviewedRoster(complete(x),read);
  assert.equal(r.coverageComplete,true);
  assert.equal(r.censusComplete,true);
  assert.equal(r.exactEventVariants[0].count,1);
  assert.equal(r.stateCounts.unadorned_reviewed,1);
  assert.ok(r.catalogVariants.some(v=>v.status==='not_currently_held'));
  assert.equal(r.inventoryApplied,0);
  assert.equal(r.releaseEligibleCount,0);
});

test('unresolved ordinary variant blocks absence claims even with a full roster',()=>{
  const x=fixture();
  x.slots.push(slot(2,'catalog_worn_unresolved','roadside',null),slot(3,'event_worn_unresolved','holiday',null));
  const r=summarizeReviewedRoster(complete(x),read);
  assert.equal(r.coverageComplete,true);
  assert.equal(r.censusComplete,false);
  assert.equal(r.catalogAbsenceSupported,false);
  assert.equal(r.categoryReviewQueue.length,2);
  assert.ok(r.catalogVariants.every(v=>v.finalCount===null));
});

test('count drift and missing positions block full coverage',()=>{
  const x=fixture();
  x.slots.push(slot(3,'unadorned_reviewed',null,null));
  assert.equal(summarizeReviewedRoster(complete(x),read).coverageComplete,false);
  x.slots.push(slot(2,'unadorned_reviewed',null,null));
  assert.equal(summarizeReviewedRoster({...complete(x),headerEnd:4},read).coverageComplete,false);
});

test('duplicate ordinal, repeated locator, wrong account and modified evidence are rejected',()=>{
  const x=fixture();
  assert.throws(()=>summarizeReviewedRoster({...x,slots:[x.slots[0],x.slots[0]]},read),/ordinal/);
  assert.throws(()=>summarizeReviewedRoster({...x,slots:[x.slots[0],{...x.slots[0],ordinal:2}]},read),/locator/);
  assert.throws(()=>summarizeReviewedRoster({...x,evidence:[{...evidence[0],account:'c1'}]},read),/frame/);
  assert.throws(()=>summarizeReviewedRoster(x,()=>Buffer.from('tampered')),/digest/);
});

test('invalid catalog variant, unreviewed observation, and cross-catalog event duplication rejected',()=>{
  const x=fixture();
  assert.throws(()=>summarizeReviewedRoster({...x,slots:[slot(1,'catalog_exact','roadside','imaginary')]},read),/outside/);
  assert.throws(()=>summarizeReviewedRoster({...x,slots:[{...x.slots[0],reviewed:false}]},read),/Unreviewed/);
  assert.throws(()=>summarizeReviewedRoster({...x,slots:[slot(1,'event_exact','roadside','blueSticker')]},read),/twice/);
});

test('duplicates are observed counts, not release approvals',()=>{
  const x=fixture();
  x.slots.push(slot(2,'catalog_exact','roadside','blueSticker'));
  const r=summarizeReviewedRoster(x,read);
  assert.equal(r.duplicateCandidates.length,1);
  assert.equal(r.duplicateCandidates[0].extraObserved,1);
  assert.equal(r.duplicateCandidates[0].releaseEligible,false);
});

test('ordinary plan excludes all rare collection targets but preserves all accounts and categories',()=>{
  const plan=buildFullDecorPlan({excludeRareTargets:true});
  const targets=CATALOG.filter(v=>v.kind!=='rare');
  assert.equal(plan.totals.catalogVariants,targets.length);
  assert.equal(plan.totals.excludedRareTargets,CATALOG.length-targets.length);
  for(const a of plan.accounts){
    assert.equal(a.categoryCoverage.length,CATEGORIES.length);
    assert.deepEqual(new Set(a.categoryCoverage.flatMap(c=>c.scopes.flatMap(s=>s.series.map(v=>[c.category,v.id,s.species].join('|'))))),
      new Set(targets.map(v=>[v.category,v.series,v.species].join('|'))));
    assert.ok(a.additionalScopes.some(s=>s.scope==='observed_rare'));
  }
});

test('ordinary family review resolves rarity-only ambiguity without pretending ordinary exactness',()=>{
  const x=fixture();
  x.slots=[slot(1,'catalog_exact','restaurant','chefHat'),slot(2,'catalog_worn_unresolved','restaurant',null),slot(3,'catalog_exact','restaurant','chefHatRare')];
  x.baseFamilyReviews=[{ordinal:2,evidenceId:'frame0',locator:'r1c2',reviewed:true,series:'chefHat',reason:'Visible hat; rarity intentionally unreviewed'}];
  const r=summarizeOrdinaryFocusedRoster(complete(x),read);
  assert.equal(r.familyCoverageComplete,true);
  assert.equal(r.ordinaryFocusedCensusComplete,true);
  assert.equal(r.familyOnlyIndividuals,1);
  assert.equal(r.exactRareIndividuals,1);
  const v=r.ordinaryTargetFamilies.find(v=>v.category==='restaurant'&&v.series==='chefHat'&&v.species==='blue');
  assert.equal(v.observedFamilyCount,3);
  assert.equal(v.confirmedNonRareCount,1);
  assert.equal(v.confirmedRareCount,1);
  assert.equal(v.familyOnlyCount,1);
  assert.equal(v.finalNonRareCount,null);
  assert.equal(r.familyDuplicateCandidates[0].exactDuplicateUnverified,true);
  assert.equal(r.familyDuplicateCandidates[0].releaseEligible,false);
});

test('unbound or rare family annotations are rejected and partial family counts remain provisional',()=>{
  const x=fixture();
  x.slots.push(slot(2,'catalog_worn_unresolved','restaurant',null));
  const review={ordinal:2,evidenceId:'frame0',locator:'r1c2',reviewed:true,series:'chefHat',reason:'Visible hat'};
  x.baseFamilyReviews=[review];
  assert.ok(summarizeOrdinaryFocusedRoster(x,read).ordinaryTargetFamilies.every(v=>v.finalFamilyCount===null));
  assert.throws(()=>summarizeOrdinaryFocusedRoster({...x,baseFamilyReviews:[{...review,locator:'r2c1'}]},read),/binding/);
  assert.throws(()=>summarizeOrdinaryFocusedRoster({...x,baseFamilyReviews:[{...review,series:'chefHatRare'}]},read),/rare/);
  assert.throws(()=>summarizeOrdinaryFocusedRoster({...x,baseFamilyReviews:[review,review]},read),/binding/);
});
