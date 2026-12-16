import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildDailyStrategy} from '../server/daily-strategy.mjs';
const targets=[40,40,40,20,40,15,40,15];
const family=(species,category,series,ordinary)=>({species,category,series,ordinary,count:ordinary,rare:0,familyOnly:0});
const bare=(id,species,category,hearts,favorite=false)=>({id,ordinal:+id.slice(1),species,category,difficulty:'C',classification:'bare',heartSlots:3,goldProgress:false,hearts,favorite,decision:'review',assessment:{status:'alreadyHeld',missing:[],held:['known']}});
const member=(id,species,category,series,goldProgress=false,favorite=false)=>({id,ordinal:+id.slice(1),species,category,series,classification:'ordinary',goldProgress,favorite,hearts:4,heartSlots:4,assessment:null,decision:'hold'});
function make(overrides={}){
 const families=[family('blue','roadside','coin',3),family('white','roadside','coin',4),family('purple','roadside','coin',4),family('ice','park','threeLeaf',2),family('winged','roadside','coin',1)];
 const roster=[bare('p1','blue','park',2),bare('p2','blue','roadside',3,true),member('p3','blue','roadside','coin'),member('p4','blue','roadside','coin'),member('p5','blue','roadside','coin',true),member('p6','ice','park','threeLeaf'),member('p7','ice','park','threeLeaf'),...Array.from({length:4},(_,n)=>member('p'+(8+n),'purple','roadside','coin',true))];
 return {projection:{account:{roster,seedlings:[],planted:2},families,pendingGroups:[]},counts:[40,43,42,45,40,31,43,16],targets,capacity:300,reserve:10,release:[],items:[],...overrides};
}
test('four-heart duplicate slots without gold are second-tier advisory; gold remains protected',()=>{
 const input=make();input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 const s=buildDailyStrategy(input);
 assert.equal(s.nowNeed,7);assert.equal(s.afterHatchNeed,9);
 assert.equal(s.review.filter(r=>r.tier==='check').map(r=>r.id).join(','),'bare:p1');
 assert.equal(s.review[0].hearts,2);assert.equal(s.review[0].ordinal,1);
 assert.equal(s.review.filter(r=>r.tier==='conditional'&&r.species==='blue').length,1);
 assert.equal(s.review.filter(r=>r.tier==='conditional'&&r.species==='ice').length,1);
 assert.ok(s.review.filter(r=>r.tier==='conditional').every(r=>r.keeperOrdinals.length===1&&r.keeperOrdinals[0]!==r.ordinal&&r.heartSlots===4));
 assert.equal(s.conditionalCount,2);assert.ok(!s.review.some(r=>r.species==='purple'));
 assert.equal(s.reviewCount+s.conditionalCount+s.shortfall+s.safePending,s.afterHatchNeed);
});
test('safe pending consumes same species budget; excludes uncertain groups and favourite/unknown heart status',()=>{
 const input=make({release:[{status:'pending',kind:'release',candidate:{id:'p1',species:'blue'}}]});
 input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 input.projection.account.uncertainSpecies=['ice'];
 const s=buildDailyStrategy(input);
 assert.equal(s.safePending,1);assert.ok(!s.review.some(r=>r.id==='bare:p1'||r.species==='ice'));
 assert.equal(s.review.filter(r=>r.tier==='conditional'&&r.species==='blue').length,1);
 assert.ok(!s.review.some(r=>r.species==='ice'));
});
test('low heart ordinary duplicate names an observed distinct keeper and skips anonymous uncertainty',()=>{
 const input=make();input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 const r=input.projection.account.roster.find(r=>r.id==='p3');r.hearts=1.25;r.heartSlots=2;
 let s=buildDailyStrategy(input);const row=s.review.find(r=>r.id==='ordinary:p3');
 assert.equal(row.ordinal,3);assert.deepEqual(row.keeperOrdinals,[5]);assert.equal(row.hearts,1.25);
 input.projection.account.roster.find(r=>r.id==='p4').reason='此個體可能已放生，需重新核對身分';
 s=buildDailyStrategy(input);assert.ok(!s.review.some(r=>r.id==='ordinary:p3'));
});
test('uncertain/near full hearts and protected rare sources are never low-heart release rows',()=>{
 const input=make();input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 const r=input.projection.account.roster[0];r.heartSlots=4;r.hearts=3.99;
 input.projection.account.roster.push(bare('p22','blue','taco',1));
 const s=buildDailyStrategy(input);assert.equal(s.reviewCount,0);
 assert.ok(!s.review.some(r=>r.id==='bare:p1'));
});
test('new synchronized ordinary hatch is priority growth, uncertain identity and duplicate source seedlings are not promoted',()=>{
 const input=make();
 input.items=[{id:'h1',stage:'hatched',hatchedColor:2,result:{status:'unadorned'},detail:{category:'airport'}},{id:'h2',stage:'hatched',hatchedColor:2,result:{status:'unadorned'},detail:{category:'sweet'},identityUncertain:true}];
 input.projection.account.seedlings=[{id:'s1',species:'blue',category:'airport',label:'airport',status:'allMissing',missing:['new'],difficulty:'S',planted:false},{id:'s2',species:'gold',category:'event',label:'event',series:'event',status:'eventUnknown',missing:[],difficulty:'B',planted:true}];
 const s=buildDailyStrategy(input);
 assert.deepEqual(s.growth.map(x=>x.id),['hatch:h1']);assert.deepEqual(s.seeds.map(x=>x.id),['s2']);
});

test('current activity seedlings outrank ordinary and expired/unknown activity pots',()=>{
 const input=make({now:'2026-12-16T03:00:00Z'});
 input.projection.account.seedlings=[{id:'s1',species:'gold',category:'event',series:'五週年…',planted:false},{id:'s2',species:'gold',category:'event',series:'手搖鈴',planted:false},{id:'s3',species:'blue',category:'airport',status:'allMissing',difficulty:'S',planted:false},{id:'s4',species:'gold',category:'event',series:'不明',planted:true}];
 const s=buildDailyStrategy(input);assert.deepEqual(s.seeds.map(s=>[s.id,s.action]),[['s4','hatch'],['s2','event'],['s3','plant'],['s1','eventReview']]);
});

test('expired exact duplicates are second-tier advisory only; active event growth and ordinary growth stay separate',()=>{
 const input=make({now:'2026-12-16T03:00:00Z',policy:{allowPastEvents:true}});
 input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 const event=(id,species,category,series,hearts,goldProgress=false,favorite=false)=>({...member(id,species,category,series,goldProgress,favorite),classification:'event',hearts,display:series});
 input.projection.account.roster.push(event('p31','purple','anniversary','fourthAnniversaryFlowerBox',4,true),event('p32','purple','anniversary','fourthAnniversaryFlowerBox',4),event('p33','purple','anniversary','fourthAnniversaryFlowerBox',4,false,true),event('p34','purple','holiday','handbell',3.1),event('p35','purple','holiday','handbell',4,true));
 input.census={eventVariants:[{species:'purple',category:'anniversary',series:'fourthAnniversaryFlowerBox',count:3},{species:'purple',category:'holiday',series:'handbell',count:2}]};
 input.items=[{id:'h1',stage:'hatched',hatchedColor:6,currentEvent:true,eventSeries:'ballOrnament'},{id:'h2',stage:'hatched',hatchedColor:2,result:{status:'unadorned'},detail:{category:'airport'}}];
 const s=buildDailyStrategy(input);
 assert.equal(s.review.find(r=>r.id==='past:p32')?.tier,'conditional');
 assert.ok(!s.review.some(r=>['past:p31','past:p33','past:p34','past:p35'].includes(r.id)));
 assert.equal(s.safePending,0);
 assert.deepEqual(s.eventGrowth.map(r=>[r.id,r.stage]),[['event:p34','red'],['event-hatch:h1','new'],['event:p35','verify']]);
 assert.deepEqual(s.growth.map(r=>r.id),['hatch:h2']);
 input.policy.allowPastEvents=false;
 assert.ok(!buildDailyStrategy(input).review.some(r=>r.id.startsWith('past:')));
 input.policy.allowPastEvents=true;
 input.changes=[{kind:'inventoryRelease',color:3,quantity:1,releaseDetail:{kind:'event',category:'anniversary',series:'fourthAnniversaryFlowerBox'}}];
 assert.ok(!buildDailyStrategy(input).review.some(r=>r.id.startsWith('past:')));
});

test('ordinary transition training only includes exact ordinary keepers, never duplicate candidates or unknown gold status',()=>{
 const input=make();input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 const s=buildDailyStrategy(input);
 assert.ok(s.ordinaryTraining.some(r=>r.id==='keeper:p6'));
 assert.ok(!s.ordinaryTraining.some(r=>r.id==='keeper:p7'||r.id==='keeper:p3'||r.id==='keeper:p5'));
 assert.ok(s.ordinaryTraining.every(r=>!s.review.some(q=>q.ordinal===r.ordinal)));
});

test('release recommendation placement and advisory-only sync boundary (source contract)',()=>{
 const workspace=readFileSync(new URL('../src/workspace-v2.tsx',import.meta.url),'utf8');
 const panels=readFileSync(new URL('../src/daily-strategy.tsx',import.meta.url),'utf8');
 const inventory=readFileSync(new URL('../src/smart-inventory.tsx',import.meta.url),'utf8');
 const card=workspace.slice(workspace.indexOf('<TaskCard icon="release"'),workspace.indexOf('<TaskCard icon="acquire"'));
 assert.match(card,/<ReleaseReviewList s=\{strategy\}\/>/);
 assert.match(card,/count=\{countPending\(p.release\)\+reviewTotal\}/);
 assert.match(card,/!showRows\(p.release\).length&&!reviewTotal/);
 assert.match(workspace,/queuedRelease=selectedRows\(p.release\)/);
 const review=panels.slice(panels.indexOf('export function ReleaseReviewList'),panels.indexOf('export function DailyStrategyPanel'));
 assert.match(review,/第一順位/);
 assert.match(review,/第二順位/);
 assert.doesNotMatch(review,/<input|<button|onChange=|onClick=/);
 assert.doesNotMatch(panels.slice(panels.indexOf('export function DailyStrategyPanel')),/<ReviewRow/);
 assert.match(inventory,/mode==='release'&&!stale&&dailyStrategy&&<ReleaseReviewList/);
});
