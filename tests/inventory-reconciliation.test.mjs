import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {comparisonBaseline,reconcileInventory,IDS,COLORS} from '../server/inventory-reconciliation.mjs';
import {project,transact} from '../server/records.mjs';
import {demo} from './fixtures/demo.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const z=()=>Array(8).fill(0);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jv1sAAAAASUVORK5CYII=','base64');
// Synthetic PNG headers with distinct trailing fixture bytes. No real screenshot.
const image=(id,file)=>Buffer.concat([png,Buffer.from(id+'/'+file)]);
const evidence=(id,k)=>[{file:k+'.png',sha256:sha(image(id,k+'.png'))}];
const field=(id,k,value)=>({reviewed:true,coverage:'complete',evidence:evidence(id,k),...value});
const readArchive=image;
function data(){
 const d=structuredClone(demo);
 for(const a of Object.values(d.snapshots[0].accounts)){
  a.decorCounts={ordinary:a.counts.slice(),former:z(),current:z()};
 }
 return d;
}
function act(d,events,action,at='2025-01-01T12:00:00+08:00'){
 const s=project(d,events);
 return transact(d,events,{requestId:randomUUID(),baseKey:s.baseKey,revision:s.revision,action},at);
}
function manual(d,events=[]){
 const b=comparisonBaseline(d,events);
 return {schema:'reviewed-inventory-counts-v1',source:'manual_archive_count',baseKey:b.baseKey,revision:b.revision,
  baselineSha256:b.baselineSha256,observedAt:'2025-01-02T10:00:00+08:00',
  accounts:Object.fromEntries(IDS.map(id=>{
   const a=b.accounts[id].ledger;
   const seeds=(k,v)=>field(id,k,{normal:v.slice(0,8),gold:v[8],large:v[9]});
   return [id,{roster:field(id,'roster',{total:a.total,counts:a.counts.slice()}),
    storedSeeds:seeds('storedSeeds',a.storedSeeds),plantedSeeds:seeds('plantedSeeds',a.plantedSeeds),
    ...(a.decor?{decor:field(id,'decor',structuredClone(a.decor))}:{}),
    variants:null}];
  }))};
}
const run=(d,e,m,options={})=>reconcileInventory(d,e,m,{readArchive,...options});

test('matching reviewed roster and seeds have zero unexplained delta, unknown variants remain unknown',()=>{
 const d=data(),m=manual(d),before=JSON.stringify({d,m});
 const r=run(d,[],m);
 assert.equal(r.hasDifferences,false);assert.equal(r.coverage.reviewedFields,12);
 assert.equal(r.coverage.allFieldsReviewed,false);
 assert.equal(r.comparisonStatus,'incomplete_review');
 assert.equal(r.accounts.main.roster.total.status,'matches_ledger');
 assert.equal(r.accounts.main.variants.ordinaryDecorated.status,'not_reviewed');
 assert.equal(r.accounts.main.variants.exactSeriesDifferences,null);
 assert.equal(r.identityVerified,false);assert.equal(r.inventoryApplied,0);
 assert.equal(JSON.stringify({d,m}),before);
});

test('same total but different color composition is a discrepancy',()=>{
 const d=data(),m=manual(d),a=m.accounts.main;
 a.roster.counts[0]--;a.roster.counts[1]++;
 a.decor.ordinary[0]--;a.decor.ordinary[1]++;
 const r=run(d,[],m);
 assert.equal(r.accounts.main.roster.total.unexplainedDelta,0);
 assert.equal(r.accounts.main.roster.colors.red.unexplainedDelta,-1);
 assert.equal(r.accounts.main.roster.colors.yellow.unexplainedDelta,1);
 assert.equal(r.hasDifferences,true);
});

test('recorded release, collect, plant, hatch and undo reconcile without double subtraction',()=>{
 const d=data();let t=act(d,[],{account:'main',kind:'release',candidate:0,marked:true});
 t=act(d,t.events,{account:'main',kind:'collect',seedType:'normal',color:2});
 t=act(d,t.events,{account:'main',kind:'plant',seedType:'normal',color:2});
 t=act(d,t.events,{account:'main',kind:'hatch',seedType:'normal',color:2,source:'planted',currentEvent:true});
 const m=manual(d,t.events),r=run(d,t.events,m).accounts.main;
 assert.equal(r.roster.total.recordedDelta,0);
 assert.equal(r.roster.colors.red.recordedDelta,-1);
 assert.equal(r.roster.colors.blue.recordedDelta,1);
 assert.equal(r.decor.ordinary.red.recordedDelta,-1);
 assert.equal(r.decor.current.blue.recordedDelta,1);
 assert.equal(r.eventMinimum.blue.status,'at_or_above_recorded_minimum');
 assert.equal(r.summary.hasDifferences,false);
 t=act(d,t.events,{account:'main',kind:'undo',targetId:t.events.at(-1).id});
 const u=run(d,t.events,manual(d,t.events)).accounts.main;
 assert.equal(u.roster.total.recordedDelta,-1);
 assert.equal(u.seeds.planted.blue.recordedDelta,1);
 assert.equal(u.activeOperations.hatch,0);
});

test('archived events do not alter a newer baseline snapshot',()=>{
 const d=data(),t=act(d,[],{account:'main',kind:'release',candidate:0,marked:true});
 const snap=structuredClone(t.state.current);
 snap.at='2025-01-01T18:00:00+08:00';snap.date='2025-01-01';
 delete snap.accounts.main.decorCounts;
 d.snapshots.push(snap);
 const r=run(d,t.events,manual(d,t.events)).accounts.main;
 assert.equal(r.roster.total.recordedDelta,0);
 assert.equal(r.activeOperations.release,0);
 assert.equal(r.roster.total.ledger,snap.accounts.main.total);
});

test('unknown hatch withholds exact decor baseline even if old snapshot still contains groups',()=>{
 const d=data(),t=act(d,[],{account:'main',kind:'hatch',seedType:'gold',source:'stored',color:1,currentEvent:false});
 const m=manual(d,t.events);
 const a=m.accounts.main;
 a.decor=field('main','decor',{ordinary:a.roster.counts.slice(),former:z(),current:z()});
 const r=run(d,t.events,m);
 assert.equal(r.accounts.main.decorLedgerReason,'hatch_group_unknown');
 assert.equal(r.accounts.main.decor.ordinary.yellow.status,'baseline_unavailable');
 assert.equal(r.hasUnavailableBaselines,true);
});

test('minimum is a lower bound, not exact activity inventory',()=>{
 const d=data(),t=act(d,[],{account:'main',kind:'hatch',seedType:'gold',source:'planted',color:5,currentEvent:true});
 const m=manual(d,t.events);
 m.accounts.main.decor.current[5]=2;m.accounts.main.decor.ordinary[5]--;
 let r=run(d,t.events,m).accounts.main;
 assert.equal(r.eventMinimum.winged.status,'at_or_above_recorded_minimum');
 m.accounts.main.decor.current[5]=0;m.accounts.main.decor.ordinary[5]+=2;
 r=run(d,t.events,m).accounts.main;
 assert.equal(r.eventMinimum.winged.status,'below_recorded_minimum');
 assert.equal(r.summary.hasDifferences,true);
});

test('stored/planted and normal/gold/large bucket differences remain separate',()=>{
 const d=data(),m=manual(d),a=m.accounts.main;
 a.storedSeeds.gold=0;a.storedSeeds.large=1;
 a.plantedSeeds.gold=0;a.plantedSeeds.normal[3]=1;
 const r=run(d,[],m).accounts.main;
 assert.equal(r.seeds.stored.gold.unexplainedDelta,-1);
 assert.equal(r.seeds.stored.large.unexplainedDelta,1);
 assert.equal(r.seeds.planted.gold.unexplainedDelta,-1);
 assert.equal(r.seeds.planted.purple.unexplainedDelta,1);
 assert.equal(r.seeds.ledgerStoredFree,r.seeds.observedStoredFree);
});

test('independently reviewed ordinary variants are never fabricated from missing ledger census',()=>{
 const d=data(),m=manual(d);
 m.accounts.main.variants=field('main','variants',{rows:[{category:'restaurant',series:'chefHat',species:'red',count:2}]});
 const r=run(d,[],m);
 assert.equal(r.accounts.main.variants.ordinaryDecorated.observed,2);
 assert.equal(r.accounts.main.variants.ordinaryDecorated.ledger,null);
 assert.equal(r.accounts.main.variants.exactSeriesDifferences,null);
 assert.equal(r.hasUnavailableBaselines,true);
});

function censusFixture(){
 const d=data();
 const accounts=Object.fromEntries(IDS.map(id=>{
  const total=d.snapshots[0].accounts[id].total;
  const variants=id==='main'?[{category:'restaurant',series:'chefHat',species:'red',count:2,extra:1,nonfavoriteExtra:0,protectedOrFavorite:2}]:[];
  const ordinaryDecorated=variants.length?2:0,distinctHeld=variants.length,duplicates=ordinaryDecorated-distinctHeld;
  return [id,{rosterTotal:total,ordinaryDecorated,distinctHeld,duplicates,nonfavoriteCandidates:0,
    favoriteOrProtectedDuplicates:duplicates,otherOrUnadorned:total-ordinaryDecorated,variants}];
 }));
 const total=Object.values(accounts).reduce((n,a)=>n+a.rosterTotal,0);
 d.lastAttempt={at:'2025-01-01T11:00:00+08:00',ordinaryVariantCensus:{schema:'ordinary-decor-census-v1',
  observedThrough:'2025-01-01T11:00:00+08:00',accounts,totals:{rosterTotal:total,ordinaryDecorated:2,distinctHeldSum:1,duplicates:1,nonfavoriteCandidates:0,protectedDuplicates:1,otherOrUnadorned:total-2}},
  ordinaryReleaseReview:{cloudBaseRevision:0,accounts:Object.fromEntries(IDS.map(a=>[a,{candidates:[],stageOneCount:0}])),
   priorityLiveVerification:{observedThrough:'2025-01-01T11:00:00+08:00',groups:[]}}};
 return d;
}
test('fresh ordinary census yields exact named variant deltas without identity claim',()=>{
 const d=censusFixture(),m=manual(d);
 for(const id of IDS)m.accounts[id].variants=field(id,'variants',{rows:id==='main'?[{category:'restaurant',series:'chefHatRare',species:'red',count:2}]:[]});
 const r=run(d,[],m),v=r.accounts.main.variants;
 assert.equal(v.ordinaryDecorated.unexplainedDelta,0);
 assert.equal(v.distinctHeld.observed,1);
 assert.equal(v.extraCopiesOfNamedSeries.observed,1);
 assert.equal(v.extraCopiesOfNamedSeries.unexplainedDelta,0);
 assert.deepEqual(v.exactSeriesDifferences,[
  {key:'restaurant|chefHatRare|red',ledger:0,observed:2,delta:2},
  {key:'restaurant|chefHat|red',ledger:2,observed:0,delta:-2}]);
 assert.equal(r.coverage.allFieldsReviewed,true);assert.equal(r.hasDifferences,true);
 assert.equal(r.comparisonStatus,'differences_detected');
 assert.equal(r.releaseEligibleCount,0);
});
test('stale or unresolved variant census cannot assert an exact series delta',()=>{
 const d=censusFixture(),m=manual(d);
 d.lastAttempt.ordinaryVariantCensus.accounts.main.variants[0].series='observedDesign';
 const n=manual(d);n.accounts.main.variants=field('main','variants',{rows:[{category:'restaurant',series:'chefHat',species:'red',count:2}]});
 const r=run(d,[],n).accounts.main.variants;
 assert.equal(r.ordinaryDecorated.ledger,2);
 assert.equal(r.exactSeriesDifferences,null);
 assert.equal(r.ledgerReason,'unresolved_catalog_series');
 assert.throws(()=>run(d,[],m),/Stale/);
 const fresh=censusFixture(),t=act(fresh,[],{account:'main',kind:'hatch',seedType:'gold',source:'stored',color:0,currentEvent:false});
 const partial=manual(fresh,t.events);partial.accounts.main.variants=field('main','variants',{rows:[]});
 assert.equal(run(fresh,t.events,partial).accounts.main.variants.ledgerReason,'stale_variant_census');
});
test('partial evidence never becomes zero inventory',()=>{
 const d=data(),m=manual(d);
 m.accounts.main.roster=null;m.accounts.main.decor=null;m.accounts.main.storedSeeds=null;
 const r=run(d,[],m);
 assert.equal(r.accounts.main.roster.total.observed,null);
 assert.equal(r.accounts.main.roster.colors.red.unexplainedDelta,null);
 assert.equal(r.accounts.main.seeds.stored.gold.status,'not_reviewed');
 assert.equal(r.coverage.allFieldsReviewed,false);
});
test('all named counts matching is not identity verification; empty or unavailable reviews cannot claim a match',()=>{
 const d=censusFixture(),m=manual(d);
 for(const id of IDS)m.accounts[id].variants=field(id,'variants',{rows:id==='main'?[{category:'restaurant',series:'chefHat',species:'red',count:2}]:[]});
 const r=run(d,[],m);
 assert.equal(r.comparisonStatus,'reviewed_quantities_match');
 assert.equal(r.manualReviewRequired,true);assert.equal(r.identityVerified,false);
 const d2=data(),m2=manual(d2);
 for(const id of IDS)m2.accounts[id].variants=field(id,'variants',{rows:[]});
 assert.equal(run(d2,[],m2).comparisonStatus,'baseline_incomplete');
 for(const id of IDS)m2.accounts[id]={};
 assert.equal(run(d2,[],m2).comparisonStatus,'not_reviewed');
});
test('rejects stale revision, different ledger with same revision and observations predating operations',()=>{
 const d=data(),m=manual(d);
 const a=act(d,[],{account:'main',kind:'collect',seedType:'normal',color:0});
 const b=act(d,[],{account:'main',kind:'collect',seedType:'normal',color:1});
 assert.throws(()=>run(d,a.events,m),/Stale/);
 assert.throws(()=>run(d,b.events,manual(d,a.events)),/Stale/);
 const late=manual(d,a.events);late.observedAt='2025-01-01T11:00:00+08:00';
 assert.throws(()=>run(d,a.events,late),/predates/);
 assert.throws(()=>comparisonBaseline(d,[...a.events,a.events[0]]),/duplicate ledger/);
 const bad={...a.events[0],kind:'undo',id:randomUUID(),account:'c1',targetId:a.events[0].id};
 assert.throws(()=>comparisonBaseline(d,[...a.events,bad]),/cross-account/);
});
test('validates capacity, eight colors, group sums and exact variant rows',()=>{
 for(const edit of [
  a=>a.roster.total++,
  a=>a.roster.counts.pop(),
  a=>a.storedSeeds.gold=31,
  a=>a.plantedSeeds.large=-1,
  a=>a.decor.ordinary[0]--,
  a=>a.variants=field('main','variants',{rows:[{category:'restaurant',series:'chefHat',species:'red',count:31}]}),
  a=>a.variants=field('main','variants',{rows:[{category:'restaurant',series:'observedDesign',species:'red',count:1}]}),
  a=>a.variants=field('main','variants',{rows:Array(2).fill({category:'restaurant',series:'chefHat',species:'red',count:1})}),
 ]){
  const d=data(),m=manual(d);edit(m.accounts.main);
  assert.throws(()=>run(d,[],m));
 }
});
test('rejects fake coverage, altered screenshots and cross-account evidence reuse',()=>{
 const d=data(),m=manual(d);
 m.accounts.main.roster.reviewed=false;assert.throws(()=>run(d,[],m),/Independent/);
 m.accounts.main.roster.reviewed=true;
 assert.throws(()=>run(d,[],m,{readArchive:(a,f)=>Buffer.from('wrong')}),/changed or invalid/);
 m.accounts.c1.roster.evidence=m.accounts.main.roster.evidence;
 assert.throws(()=>run(d,[],m,{readArchive:(a,f)=>a==='c1'&&f==='roster.png'?image('main',f):image(a,f)}),/across accounts/);
});
test('unified review is bound as context only, never treated as a census',()=>{
 const d=data(),m=manual(d);
 const context=Buffer.from(JSON.stringify({schema:'unified-pikmin-review-v1',source:'archived_review_only',
  automaticInventory:false,inventoryApplied:0,inventoryDeduplicated:false,uniqueInventoryCount:null,releaseEligibleCount:0,
  liveDeviceValidated:false,counts:{rosterReviewObservations:999999,grayRecoveryCandidates:999999}}));
 assert.throws(()=>run(d,[],m,{context}),/Unbound/);
 m.reviewContextSha256=sha(context);
 const r=run(d,[],m,{context});
 assert.equal(r.reviewContext.usage,'reference_only_never_counted');
 assert.equal(r.accounts.main.roster.total.observed,d.snapshots[0].accounts.main.total);
 assert.throws(()=>run(d,[],m,{context:Buffer.concat([context,Buffer.from(' ' )])}),/hash mismatch/);
 assert.throws(()=>run(d,[],JSON.parse(context.toString()),{context}),/baseline/);
});
test('CLI uses private files, validates screenshots and never overwrites existing output',()=>{
 const root=mkdtempSync(join(tmpdir(),'pikmin-reconcile-'));
 try{
  const d=data(),m=manual(d),state=join(root,'state.json'),manualFile=join(root,'manual.json'),out=join(root,'out.json');
  writeFileSync(state,JSON.stringify({data:d,events:[]}));writeFileSync(manualFile,JSON.stringify(m));
  for(const id of IDS){mkdirSync(join(root,id));for(const field of Object.values(m.accounts[id]).filter(Boolean))for(const e of field.evidence)writeFileSync(join(root,id,e.file),image(id,e.file));}
  const script=fileURLToPath(new URL('../scripts/reconcile-inventory.mjs',import.meta.url));
  const call=(...a)=>execFileSync(process.execPath,[script,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  assert.equal(JSON.parse(call('baseline',state)).baselineSha256,m.baselineSha256);
  assert.equal(JSON.parse(call('compare',state,manualFile,root,out)).inventoryApplied,0);
  const raw=readFileSync(out);
  assert.throws(()=>call('compare',state,manualFile,root,out));
  assert.deepEqual(readFileSync(out),raw);
 }finally{rmSync(root,{recursive:true,force:true});}
});
