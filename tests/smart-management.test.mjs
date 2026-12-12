import test from 'node:test';
import assert from 'node:assert/strict';
import {capacityPlan,collectionAssessment,difficulty,seedRank,candidateBlock,buildReplacementBatch,buildAcquisitionPlan} from '../src/smart-management.mjs';
test('capacity follows seedlings, per-account free slots and desired reserve',()=>{
 assert.deepEqual(capacityPlan(2,5,2,1),{needed:5,selected:1,shortfall:4,freeAfter:-2,canHatch:1});
 assert.deepEqual(capacityPlan(3,3,2,2),{needed:2,selected:2,shortfall:0,freeAfter:2,canHatch:3});
 assert.deepEqual(capacityPlan(2,5,2,5),{needed:5,selected:5,shortfall:0,freeAfter:2,canHatch:5});
 assert.deepEqual(capacityPlan(2,0,2,0),{needed:0,selected:0,shortfall:0,freeAfter:2,canHatch:0});
 for(const invalid of [-1,0.5,NaN])assert.throws(()=>capacityPlan(invalid,1,2,1));
});
test('single-variant collection assessment never equates basic family with confirmed ordinary',()=>{
 const v={category:'ramen',series:'ramen',species:'winged',ordinary:0,rare:0,familyOnly:1,count:1};
 assert.equal(collectionAssessment([],'ramen','winged').status,'allMissing');
 assert.equal(collectionAssessment([v],'ramen','winged').status,'uncertain');
 assert.equal(collectionAssessment([{...v,ordinary:1,familyOnly:0}],'ramen','winged').status,'alreadyHeld');
 assert.equal(collectionAssessment([{...v,species:'blue',ordinary:1}],'ramen','winged').status,'allMissing');
});
test('multi-variant pot with one held variant remains potential; no invented odds',()=>{
 const rows=[{category:'roadside',series:'greenSticker',species:'yellow',ordinary:1,count:1,rare:0,familyOnly:0}];
 const a=collectionAssessment(rows,'roadside','yellow');assert.equal(a.status,'potential');assert.equal(a.missing.length,3);assert.equal(a.held.length,1);
 assert.equal(collectionAssessment(rows,'unsupported','yellow').status,'unknown');
});
test('rarity-specific upgrade targets are not added to normal collection goals',()=>{
 const a=collectionAssessment([],'restaurant','red');assert.equal(a.missing.length,1);assert.equal(a.status,'allMissing');
});
test('hard-to-get categories and ready pots outrank common or already-held pots',()=>{
 assert.equal(difficulty('themePark'),'S');assert.equal(difficulty('taco'),'S');assert.equal(difficulty('zoo'),'S');assert.equal(difficulty('battery'),'S');assert.equal(difficulty('roadside'),'C');
 const rank=(status,difficulty,ready=false)=>seedRank({status,difficulty,ready});
 assert.ok(rank('eventUnknown','B',true)<rank('allMissing','S'));
 assert.ok(rank('allMissing','S')<rank('allMissing','C'));
 assert.ok(rank('potential','S')<rank('alreadyHeld','S'));
 assert.ok(rank('potential','C')<rank('eventUnknown','B'));
});
const seed=(id,category,species,opts={})=>({id,category,species,ordinal:Number(id.slice(1)),status:'allMissing',difficulty:'S',ready:false,missing:['new'],...opts});
const candidate=(ordinal,opts={})=>({id:'p'+ordinal,ordinal,category:'ramen',species:'red',series:'ramen',basis:'bare_covered',tier:'primary',hearts:2,location:'verified historical location',difficulty:'B',keeperOrdinals:[90],...opts});
const keeper={id:'p90',ordinal:90,category:'ramen',species:'red',series:'ramen',decision:'keep'};
const grow={id:'p91',ordinal:91,category:'battery',species:'yellow',difficulty:'S',decision:'grow',assessment:{status:'allMissing'}};
const account=(seedlings,candidates,roster=[keeper,grow])=>({seedlings,candidates,roster,plannedIds:seedlings.map(s=>s.id)});
test('replacement consumes free spaces first; never releases beyond selected hatch need',()=>{
 const a=account([seed('s1','airport','purple'),seed('s2','zoo','blue')],[candidate(1),candidate(2),candidate(3)]);
 const b=buildReplacementBatch(a,3,2,a.plannedIds,['p1','p2','p3']);
 assert.deepEqual(b.steps.map(x=>x.candidates.map(c=>c.id)),[[],['p1']]);
 assert.equal(b.projectedFree,2);assert.equal(b.releaseCount,1);assert.equal(b.unused.length,2);
 assert.deepEqual(b.grow.map(x=>x.id),['p91']);
});
test('existing grow and duplicate seed groups are deferred, with no release for them',()=>{
 const a=account([seed('s1','battery','yellow'),seed('s2','airport','purple'),seed('s3','airport','purple'),seed('s4','park','red',{status:'alreadyHeld',difficulty:'C'})],[candidate(1),candidate(2),candidate(3)]);
 const b=buildReplacementBatch(a,2,2,a.plannedIds,['p1','p2','p3']);
 assert.deepEqual(b.steps.map(x=>x.seed.id),['s2']);assert.equal(b.releaseCount,1);
 assert.deepEqual(new Set(b.deferred.map(x=>x.seed.id)),new Set(['s1','s3','s4']));
});
test('blocked identity, full hearts and missing keeper never count toward capacity',()=>{
 const a=account([seed('s1','airport','red'),seed('s2','airport','blue')],[candidate(1,{location:'畫面座標截斷'}),candidate(2,{hearts:4}),candidate(3,{keeperOrdinals:[100]}),candidate(4)]);
 assert.equal(candidateBlock(a,a.candidates[3]),null);
 const b=buildReplacementBatch(a,2,2,a.plannedIds,a.candidates.map(c=>c.id));
 assert.equal(b.blocked.length,3);assert.equal(b.releaseCount,1);assert.equal(b.deferred.length,1);assert.equal(b.projectedFree,2);
});
test('a reserve must be explicitly selected; gold ready first; virtual pot never consumes a candidate',()=>{
 const a=account([seed('s1','airport','red'),seed('g1','event','gold',{ready:true,status:'eventUnknown'})],[candidate(1),candidate(2,{tier:'reserve'})]);
 const b=buildReplacementBatch(a,2,2,['s1','g1','virtual1'],['p1']);
 assert.equal(b.steps[0].seed.id,'g1');assert.equal(b.releaseCount,1);assert.deepEqual(b.ignoredHatches,['virtual1']);assert.equal(b.deferred[0].seed.id,'s1');
 const c=buildReplacementBatch(a,2,2,['s1','g1'],['p1','p2']);assert.equal(c.releaseCount,2);assert.equal(c.steps[1].candidates[0].tier,'reserve');
});
test('if free space starts below buffer, require enough candidates for the whole step',()=>{
 const a=account([seed('s1','airport','red')],[candidate(1),candidate(2)]);
 const b=buildReplacementBatch(a,0,2,a.plannedIds,['p1','p2']);
 assert.equal(b.steps.length,0);assert.equal(b.releaseCount,0);assert.equal(b.unused.length,2);
});
const acquisitionAccount=(seeds=[],roster=[],stored=28)=>({...account(seeds,[],roster),stored});
const get=(plan,category,species)=>plan.rows.find(r=>r.category===category&&r.species===species);
test('acquisition prioritizes existing resources without claiming they guarantee all variants',()=>{
 const a=acquisitionAccount([seed('s1','airport','purple')],[grow]);
 const p=buildAcquisitionPlan(a,[]);
 assert.equal(get(p,'airport','purple').action,'seedFirst');
 assert.equal(get(p,'battery','yellow').action,'growFirst');
 assert.equal(get(p,'airport','purple').missing.length,2);
 assert.equal(p.shortlist.length,2);
 assert.ok(p.shortlist.every(x=>x.action==='acquire'&&x.difficulty==='S'&&!x.conditions));
 assert.equal(new Set(p.rows.map(x=>x.id)).size,p.rows.length);
 assert.equal(get(p,'battery','red'),undefined);
 assert.equal(get(p,'themePark','ice'),undefined);
});
test('collection complete and family uncertainty are distinct, and random multi-variant pots stay potential',()=>{
 const f=(category,series,species,ordinary,count)=>({category,series,species,ordinary,count,rare:0,familyOnly:count-ordinary});
 const p=buildAcquisitionPlan(acquisitionAccount(),[f('restaurant','chefHat','red',1,1),f('restaurant','chefHat','blue',0,1),f('airport','airplane','purple',1,1)]);
 assert.equal(get(p,'restaurant','red').action,'complete');
 assert.equal(get(p,'restaurant','blue').action,'verify');
 assert.equal(get(p,'airport','purple').action,'acquire');
 assert.equal(get(p,'airport','purple').status,'potential');
 assert.deepEqual(get(p,'airport','purple').missing,['行李吊牌']);
});
test('stale snapshots and unresolved provenance block new acquisition, pending sources only block their group',()=>{
 const a=acquisitionAccount();
 assert.equal(buildAcquisitionPlan(a,[],{stale:true}).eligible,0);
 assert.equal(buildAcquisitionPlan(a,[],{unknownSeeds:1}).eligible,0);
 assert.equal(buildAcquisitionPlan(a,[],{unresolvedHatches:1}).eligible,0);
 const p=buildAcquisitionPlan(a,[],{pendingGroups:['zoo|red']});
 assert.equal(get(p,'zoo','red').action,'growFirst');
 assert.equal(get(p,'zoo','yellow').action,'acquire');
});
test('seed capacity, unknown color and special-region/weather rules are explicit',()=>{
 const a=acquisitionAccount([seed('s1','airport','gold',{knownSpecies:'blue'}),seed('s2','zoo','large')],[],30);
 const p=buildAcquisitionPlan(a,[]);
 assert.equal(p.free,0);assert.equal(p.shortlist.length,0);
 assert.equal(get(p,'airport','blue').action,'seedFirst');
 assert.equal(get(p,'zoo','blue').action,'verify');
 assert.ok(p.conditional.some(x=>x.category==='rain'));
 assert.ok(p.conditional.some(x=>x.category==='shrine'));
 const q=buildAcquisitionPlan({...a,stored:29},[],{seedCapacity:30});
 assert.equal(q.shortlist.length,1);
 assert.equal(q.shortlist[0].conditions,null);
});
