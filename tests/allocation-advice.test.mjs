import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {allocationPolicy,buildAllocationAdvice} from '../server/allocation-advice.mjs';
import {comparisonBaseline,IDS} from '../server/inventory-reconciliation.mjs';
import {project,transact} from '../server/records.mjs';
import {demo} from './fixtures/demo.mjs';

const z=()=>Array(8).fill(0);
const sum=a=>a.reduce((n,x)=>n+x,0);
const sha=b=>createHash('sha256').update(b).digest('hex');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jv1sAAAAASUVORK5CYII=','base64');
const image=(id,file)=>Buffer.concat([png,Buffer.from(id+'/'+file)]);
const field=(id,k,value)=>({reviewed:true,coverage:'complete',evidence:[{file:k+'.png',sha256:sha(image(id,k+'.png'))}],...value});
function exactAccount(a,ordinary,former,current){
 a.decorCounts={ordinary,former,current};
 a.counts=ordinary.map((n,i)=>n+former[i]+current[i]);a.total=sum(a.counts);
 a.currentEventMinimum=current.slice();
}
function censusAccount(a,variants){
 const ordinaryDecorated=sum(variants.map(v=>v.count)),distinctHeld=variants.length;
 const duplicates=ordinaryDecorated-distinctHeld,nonfavoriteCandidates=sum(variants.map(v=>v.nonfavoriteExtra));
 return {rosterTotal:a.total,ordinaryDecorated,distinctHeld,duplicates,nonfavoriteCandidates,
  favoriteOrProtectedDuplicates:duplicates-nonfavoriteCandidates,otherOrUnadorned:a.total-ordinaryDecorated,variants};
}
function fixture(){
 const d=structuredClone(demo),s=d.snapshots[0];
 exactAccount(s.accounts.main,[43,40,40,20,40,15,40,15],z(),[5,0,41,0,0,0,0,0]);
 exactAccount(s.accounts.c1,[29,40,40,20,40,15,40,15],z(),[0,50,0,0,0,0,0,0]);
 exactAccount(s.accounts.c2,s.accounts.c2.counts.slice(),z(),z());
 const f=s.accounts.c1.seedling;f.stored[0]=3;f.planted[0]=2;f.stored[2]=1;
 let n=0;
 const variants=[],groups=[],archived=[];
 function group(category,series,species,count,hearts){
  const v={category,series,species,count,extra:count-1,nonfavoriteExtra:hearts.length,protectedOrFavorite:count-hearts.length};
  variants.push(v);
  if(!hearts.length)return;
  const person=(favorite,visibleFriendship,enabled=true)=>{
   n++;return {name:'Synthetic '+n,discovered:'2025-01-01',steps:n,favorite,visibleFriendship,addToSquadEnabled:enabled,evidence:'synthetic-'+n+'.png'};
  };
  const keeper=person(true,'4 red');
  const candidates=hearts.map(h=>person(false,h));
  groups.push({account:'main',species,variant:series,keeper,candidates});
  for(const c of candidates)archived.push({category,series,species,stageOneShortlist:true});
 }
 group('restaurant','chefHat','red',4,['1 red','4 red','2 red']);
 group('cafe','cup','red',4,['1 red','3 red','1 gold']);
 group('restaurant','chefHatRare','red',2,['1 red']);
 group('roadside','coin','red',1,[]);
 group('restaurant','chefHat','blue',2,['1 red']);
 const accounts=Object.fromEntries(IDS.map(id=>[id,censusAccount(s.accounts[id],id==='main'?variants:[])]));
 const fields={rosterTotal:'rosterTotal',ordinaryDecorated:'ordinaryDecorated',distinctHeldSum:'distinctHeld',duplicates:'duplicates',
  nonfavoriteCandidates:'nonfavoriteCandidates',protectedDuplicates:'favoriteOrProtectedDuplicates',otherOrUnadorned:'otherOrUnadorned'};
 const totals=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,sum(Object.values(accounts).map(a=>a[v]))]));
 d.lastAttempt={at:'2025-01-01T11:00:00+08:00',status:'partial',ordinaryVariantCensus:{schema:'ordinary-decor-census-v1',
  observedThrough:'2025-01-01T11:00:00+08:00',accounts,totals},
  ordinaryReleaseReview:{cloudBaseRevision:0,accounts:Object.fromEntries(IDS.map(id=>[id,{candidates:id==='main'?archived:[],stageOneCount:id==='main'?archived.length:0}])),
   priorityLiveVerification:{observedThrough:'2025-01-01T11:00:00+08:00',groups}}};
 return d;
}
function act(d,e,action){
 const s=project(d,e);
 return transact(d,e,{requestId:randomUUID(),baseKey:s.baseKey,revision:s.revision,action},'2025-01-01T12:00:00+08:00').events;
}
function tagSeeds(d){
 let e=[];
 for(const stage of ['stored','planted'])for(let i=0;i<2;i++)e=act(d,e,{account:'c1',kind:'seedIdentify',
  seedType:'normal',color:0,stage,seedDetail:{category:'restaurant',series:'chefHat'}});
 e=act(d,e,{account:'c1',kind:'seedIdentify',seedType:'gold',stage:'stored',seedDetail:{category:'event',series:'Past event clue'}});
 return e;
}
function manual(d,e=[]){
 const b=comparisonBaseline(d,e);
 return {schema:'reviewed-inventory-counts-v1',source:'manual_archive_count',baseKey:b.baseKey,revision:b.revision,
  baselineSha256:b.baselineSha256,observedAt:'2025-01-02T10:00:00+08:00',
  accounts:Object.fromEntries(IDS.map(id=>{
   const a=b.accounts[id].ledger;
   const seeds=(k,v)=>field(id,k,{normal:v.slice(0,8),gold:v[8],large:v[9]});
   return [id,{roster:field(id,'roster',{total:a.total,counts:a.counts.slice()}),
    storedSeeds:seeds('storedSeeds',a.storedSeeds),plantedSeeds:seeds('plantedSeeds',a.plantedSeeds),
    decor:a.decor?field(id,'decor',structuredClone(a.decor)):null,
    variants:a.variants?.rows?field(id,'variants',{rows:structuredClone(a.variants.rows)}):null}];
  }))};
}
const reviewed=(d,e=[],opts={})=>buildAllocationAdvice(d,e,{manual:manual(d,e),readArchive:image,...opts});

test('planner policy matches the existing dashboard exactly for both phases',async()=>{
 const source=readFileSync(new URL('../src/allocation-model.ts',import.meta.url),'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const ui=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 for(const phase of ['transition','longTerm']){
  const p=allocationPolicy(demo,phase),q=ui.policy(phase);
  assert.deepEqual(p.ordinaryByColor,ui.ordinaryTargets[phase]);assert.deepEqual(p.permanentByColor,ui.combatTargets);
  for(const k of ['ordinary','former','current','reserve','required'])assert.equal(p[k],q[k]);
  assert.equal(p.permanent,250);
 }
 assert.throws(()=>allocationPolicy(demo,'bad'),/Unknown/);
 const d=structuredClone(demo);d.targets[0]++;assert.throws(()=>allocationPolicy(d),/approved targets/);
});
test('unknown classification only yields bounds and blocks individual advice',()=>{
 const d=structuredClone(demo),a=d.snapshots[0].accounts.main;a.currentEventMinimum[0]=4;
 const r=buildAllocationAdvice(d,[]).accounts.main;
 assert.deepEqual(r.colors.red.ranges.permanent,{min:0,max:26,exact:false});
 assert.deepEqual(r.colors.red.deficits.permanent,{min:14,max:40,exact:false});
 assert.equal(r.deficits.current.min,0);assert.equal(r.deficits.current.max,36);
 assert.equal(r.duplicateReview.plannedReviewSlots,0);
 assert.equal(r.seedPriorities.suggestedHatchReviewCount,0);
 assert.equal(r.quantityReview.state,'ledger_only');
 assert.equal(r.inventory.plannedReleases,0);
});
test('same total cannot hide per-color or permanent/event gaps',()=>{
 const r=buildAllocationAdvice(fixture(),[]).accounts.c1;
 assert.equal(r.inventory.total,289);assert.equal(r.colors.red.total,29);
 assert.equal(r.colors.yellow.total,90);assert.equal(r.colors.yellow.ranges.permanent.min,40);
 assert.equal(r.colors.red.deficits.permanent.min,11);
 assert.equal(r.deficits.current.max,0);
 assert.equal(r.colorDeficitSums.permanent.min,11);
});
test('reserve review shortlist jointly caps color surplus across multiple series',()=>{
 const d=fixture(),r=reviewed(d),a=r.accounts.main;
 assert.equal(a.inventory.total,299);assert.equal(a.inventory.reserveShortfall,9);
 assert.equal(a.quantityReview.fullMatch,true);
 assert.equal(a.duplicateReview.plannedReviewSlots,3);
 assert.ok(a.duplicateReview.shortlist.every(x=>x.species==='red'&&x.series!=='chefHatRare'&&!x.releaseAuthorized));
 assert.equal(a.duplicateReview.groups.find(x=>x.series==='chefHatRare').suggestedReviewCount,0);
 assert.equal(a.duplicateReview.groups.find(x=>x.species==='blue').suggestedReviewCount,0);
 assert.equal(a.duplicateReview.protectedUniqueSeries,1);
 assert.equal(a.duplicateReview.protectedRareSeries,1);
 assert.equal(a.inventory.plannedReleases,0);assert.equal(r.inventoryApplied,0);
 const live=d.lastAttempt.ordinaryReleaseReview.priorityLiveVerification.groups;
 const low=project(d,[]).ordinaryRelease.candidates.filter(c=>live.some(g=>g.candidates.some(x=>x.evidence===c.evidence&&/^[123] red$/.test(x.visibleFriendship)))).map(c=>c.id);
 assert.ok(a.duplicateReview.shortlist.every(x=>low.includes(x.priorAuditCandidateId)));
});
test('shortlist requires full corroboration and no account discrepancy',()=>{
 const d=fixture();
 assert.equal(buildAllocationAdvice(d,[]).accounts.main.duplicateReview.plannedReviewSlots,0);
 const m=manual(d);m.accounts.main.variants=null;
 assert.equal(reviewed(d,[],{manual:m}).accounts.main.duplicateReview.plannedReviewSlots,0);
 const m2=manual(d);m2.accounts.main.storedSeeds.gold=0;
 const a=reviewed(d,[],{manual:m2}).accounts.main;
 assert.equal(a.quantityReview.quantityMismatch,true);assert.equal(a.duplicateReview.plannedReviewSlots,0);
});
test('quantity review older than the individual audit cannot nominate candidates',()=>{
 const d=fixture();d.lastAttempt.ordinaryReleaseReview.priorityLiveVerification.observedThrough='2025-01-03T10:00:00+08:00';
 const a=reviewed(d).accounts.main;
 assert.equal(a.quantityReview.fullMatch,true);
 assert.equal(a.duplicateReview.plannedReviewSlots,0);
 assert.ok(a.duplicateReview.reasons.includes('quantity_review_predates_individual_audit'));
});
test('long-term targets and no reserve shortfall cannot create release review slots',()=>{
 const d=fixture();
 assert.equal(reviewed(d,[],{phase:'longTerm'}).accounts.main.duplicateReview.plannedReviewSlots,3);
 // More space eliminates the need to nominate any release; existing audit remains valid.
 d.capacity=320;
 const a=reviewed(d).accounts.main;
 assert.equal(a.inventory.reserveShortfall,0);assert.equal(a.duplicateReview.plannedReviewSlots,0);
});
test('full-red, gold and unknown friendship are protected even when prior canRecord is true',()=>{
 const d=fixture();
 for(const g of d.lastAttempt.ordinaryReleaseReview.priorityLiveVerification.groups)
  for(const c of g.candidates)c.visibleFriendship='4 red with initial gold progress';
 const a=reviewed(d).accounts.main;
 assert.equal(a.duplicateReview.plannedReviewSlots,0);
 assert.ok(a.duplicateReview.priorAuditCandidates>0);
});
test('prior audit becomes stale after unknown hatch and no candidates are nominated',()=>{
 const d=fixture();const e=act(d,[],{account:'main',kind:'hatch',seedType:'gold',source:'stored',color:0,currentEvent:false});
 const a=reviewed(d,e).accounts.main;
 assert.equal(a.duplicateReview.plannedReviewSlots,0);
 assert.equal(a.duplicateReview.knownSeries,null);
});
test('seed planning honors global headroom, planted priority, known sources and no hypothetical releases',()=>{
 const d=fixture(),e=tagSeeds(d),r=reviewed(d,e),a=r.accounts.c1;
 assert.equal(a.inventory.unreservedFreeSlots,1);
 assert.equal(a.seedPriorities.suggestedHatchReviewCount,1);
 const planned=a.seedPriorities.ranked.filter(x=>x.suggestedReviewCount>0);
 assert.equal(planned.length,1);assert.equal(planned[0].stage,'planted');assert.equal(planned[0].color,'red');
 assert.equal(planned[0].suggestedReviewCount,1);assert.equal(planned[0].outcomeGuaranteed,false);
 assert.equal(a.seedPriorities.trackedDetails,5);
 assert.equal(sum(a.seedPriorities.ranked.filter(x=>x.color==='red').map(x=>x.count)),5);
 assert.equal(a.seedPriorities.eventSourceReview[0].currentEventVerified,false);
 assert.equal(a.seedPriorities.eventSourceReview[0].budgetedCount,0);
 assert.ok(a.seedPriorities.unclassifiedSpecial.every(x=>x.color===null));
 assert.equal(r.accounts.main.seedPriorities.suggestedHatchReviewCount,0);
});
test('normal seed reviews protect current event headroom and permanent total as well as reserve',()=>{
 const d=fixture(),a=d.snapshots[0].accounts.c1,old=a.total;
 exactAccount(a,[29,51,40,20,40,15,40,15],z(),[0,30,0,0,0,0,0,0]);
 const raw=d.lastAttempt.ordinaryVariantCensus;
 raw.accounts.c1.rosterTotal+=a.total-old;raw.accounts.c1.otherOrUnadorned+=a.total-old;
 raw.totals.rosterTotal+=a.total-old;raw.totals.otherOrUnadorned+=a.total-old;
 const p=reviewed(d,tagSeeds(d)).accounts.c1;
 assert.equal(p.quantityReview.fullMatch,true);
 assert.equal(p.inventory.unreservedFreeSlots,10);
 assert.equal(p.deficits.current.min,10);assert.equal(p.deficits.permanent.min,0);
 assert.equal(p.colors.red.deficits.permanent.min,11);
 assert.equal(p.seedPriorities.headroomProtectedForEvent,10);
 assert.equal(p.seedPriorities.availableBudget,0);assert.equal(p.seedPriorities.suggestedHatchReviewCount,0);
});
test('unknown seed source, missing review, and infeasible policy cannot budget hatch reviews',()=>{
 const d=fixture();
 assert.equal(reviewed(d).accounts.c1.seedPriorities.suggestedHatchReviewCount,0);
 const e=tagSeeds(d);
 assert.equal(buildAllocationAdvice(d,e).accounts.c1.seedPriorities.suggestedHatchReviewCount,0);
 // Capacity smaller than the approved policy, with all accounts still within capacity.
 const x=structuredClone(demo);x.capacity=299;x.snapshots[0].accounts.c2.counts[0]--;x.snapshots[0].accounts.c2.total--;
 const r=buildAllocationAdvice(x,[]);
 assert.equal(r.policy.capacityShortfall,1);
 assert.ok(IDS.every(id=>r.accounts[id].seedPriorities.suggestedHatchReviewCount===0));
});
test('no manual count or changed ledger cannot be used to approve review priorities',()=>{
 const d=fixture(),m=manual(d),e=tagSeeds(d);
 assert.throws(()=>buildAllocationAdvice(d,e,{manual:m,readArchive:image}),/Stale/);
 assert.throws(()=>buildAllocationAdvice(d,[],{context:Buffer.from('{}')}),/bound manual/);
});
function context(rows){
 return Buffer.from(JSON.stringify({schema:'unified-pikmin-review-v1',source:'archived_review_only',automaticInventory:false,inventoryApplied:0,
  inventoryDeduplicated:false,uniqueInventoryCount:null,releaseEligibleCount:0,liveDeviceValidated:false,rosterReview:rows}));
}
function observation(col,slots,extra={}){
 return {locator:{account:'c1',page:1,heartY:1800,col,sourceSha256:'a'.repeat(64)},identityVerified:false,releaseEligible:false,
  species:{status:'candidate',candidate:'red'},category:{status:'candidate',candidate:'restaurant'},
  heartSlotsCandidate:slots,issues:[],overlapLinks:[],...extra};
}
test('archived training queue excludes ambiguous, overlap and full-gold observations',()=>{
 const d=fixture(),m=manual(d),ctx=context([
  observation(1,['red','red','red','gray'],{possibleFavoriteProtection:true}),
  observation(2,['red','red','red','red']),observation(3,['gold','gold','gold','gold']),
  observation(4,['red'],{issues:['species_conflict']}),observation(5,['red'],{overlapLinks:[0]})]);
 m.reviewContextSha256=sha(ctx);
 const a=reviewed(d,[],{manual:m,context:ctx}).accounts.c1.trainingReview;
 assert.deepEqual(a.observations.map(x=>x.priority),['finish_red_friendship','review_for_gold_training']);
 assert.equal(a.observations[0].possibleFavorite,true);
 assert.ok(a.observations.every(x=>x.protectedFromRelease&&x.manualReviewRequired&&!x.identityVerified));
 assert.throws(()=>reviewed(d,[],{manual:m,context:Buffer.concat([ctx,Buffer.from(' ')])}),/hash mismatch/);
});
test('training evidence rejects duplicate locations and cross-account frame reuse',()=>{
 const d=fixture(),m=manual(d),o=observation(1,['red']);
 for(const rows of [[o,structuredClone(o)],[o,{...o,locator:{...o.locator,account:'main'}}]]){
  const ctx=context(rows);m.reviewContextSha256=sha(ctx);
  assert.throws(()=>reviewed(d,[],{manual:m,context:ctx}),/Duplicate|binding mismatch/);
 }
});
test('offline CLI report is immutable, does not modify state or authorize actions',()=>{
 const root=mkdtempSync(join(tmpdir(),'pikmin-allocation-'));
 try{
  const state=join(root,'state.json'),out=join(root,'out.json'),d=fixture();
  writeFileSync(state,JSON.stringify({data:d,events:[]}));const before=readFileSync(state);
  const script=fileURLToPath(new URL('../scripts/plan-allocation.mjs',import.meta.url));
  const call=()=>execFileSync(process.execPath,[script,state,'transition',out],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  assert.equal(JSON.parse(call()).inventoryApplied,0);
  const report=JSON.parse(readFileSync(out,'utf8'));assert.equal(report.automaticActions,false);
  assert.equal(report.releaseAuthorized,false);assert.deepEqual(readFileSync(state),before);
  const first=readFileSync(out);assert.throws(call);assert.deepEqual(readFileSync(out),first);
 }finally{rmSync(root,{recursive:true,force:true});}
});
