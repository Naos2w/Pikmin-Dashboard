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

test('review release selection is live-only, combines with safe selections, and uses explicit confirmation (source contract)',()=>{
 const workspace=readFileSync(new URL('../src/workspace-v2.tsx',import.meta.url),'utf8');
 const panels=readFileSync(new URL('../src/daily-strategy.tsx',import.meta.url),'utf8');
 const inventory=readFileSync(new URL('../src/smart-inventory.tsx',import.meta.url),'utf8');
 const card=workspace.slice(workspace.indexOf('<TaskCard icon="release"'),workspace.indexOf('<TaskCard icon="acquire"'));
 assert.match(card,/<ReleaseReviewList s=\{\{\.\.\.strategy,review:strategy\.review\.filter\(r=>!queuedInventoryRecommendations\.includes\(r\.id\)\),goldReview:goldRows\}\} selection=/);
 assert.match(workspace,/!queuedInventoryRecommendations\.includes\(r\.id\)/);
 assert.match(card,/count=\{countPending\(p.release\)\+reviewTotal\+goldReviewTotal\}/);
 assert.match(card,/!showRows\(p.release\).length&&!reviewTotal/);
 assert.match(workspace,/queuedRelease=\[\.\.\.selectedRows\(p.release\),\.\.\.queuedReview,\.\.\.queuedGold\]/);
 assert.match(workspace,/reviewConfirmed:true as const/);assert.match(workspace,/goldReviewConfirmed:true as const,goldReviewQuantity:row.goldQuantity/);assert.match(workspace,/selectedQuantity\(queuedRelease\)>30/);
 assert.match(card,/submitBar\(queuedRelease,'加入放生清單','隻'\)/);
 const review=panels.slice(panels.indexOf('export function ReleaseReviewList'),panels.indexOf('export function DailyStrategyPanel'));
 assert.match(review,/第一順位/);
 assert.match(review,/第二順位/);assert.match(review,/第三順位/);assert.match(review,/<GoldReviewRow key=\{r.id\} r=\{r\} selection=\{selection\}/);assert.match(panels,/實際放生數量/);
 assert.match(panels,/selectable=!!selection&&r.tier!=='protected'/);
 assert.match(panels,/已實際放生並核對/);
 assert.match(review,/protectedReview.map\(r=><ReviewRow key=\{r.id\} r=\{r\}\/>\)/);
 assert.doesNotMatch(panels.slice(panels.indexOf('export function DailyStrategyPanel')),/<ReviewRow/);
 assert.match(inventory,/mode==='release'&&!stale&&dailyStrategy&&<ReleaseReviewList/);
});

import {CATALOG,collectionCards} from '../src/decor-catalog.mjs';
test('collection cards show exact non-rare color slots and keep held, missing and uncertain separate',()=>{
 const restaurant=CATALOG.filter(v=>v.category==='restaurant'&&v.kind!=='rare');
 const families=restaurant.filter(v=>v.species!=='blue').map(v=>family(v.species,v.category,v.series,1));
 const cards=collectionCards(families);
 const slots=cards.find(c=>c.id==='restaurant').series[0].slots;
 assert.equal(slots.filter(s=>s.state==='held').length,7);
 assert.equal(slots.find(s=>s.species==='blue').state,'missing');
 const allSlots=cards.flatMap(c=>c.series.flatMap(s=>s.slots));
 assert.equal(allSlots.length,419);
 assert.equal(cards.find(c=>c.id==='battery').series.length,8);
 assert.ok(cards.find(c=>c.id==='battery').series.some(s=>s.id==='battery6'&&s.slots[0].state==='missing'));
 assert.equal(cards.length,43);
 assert.equal(cards.find(c=>c.id==='restaurant').series.length,1);
 assert.deepEqual(cards.find(c=>c.id==='rain').series.map(s=>s.slots.map(v=>v.species)),[['blue'],['blue'],['blue']]);
 assert.ok(cards.find(c=>c.id==='battery').series.every(s=>s.slots.length===1&&s.slots[0].species==='yellow'));
 assert.ok(!cards.find(c=>c.id==='water').series[0].slots.some(s=>s.species==='ice'));
});
test('collection cards never turn an unresolved identity or rare-only evidence into false ordinary ownership',()=>{
 const families=[family('red','restaurant','chefHat',2),{...family('blue','restaurant','chefHat',0),count:1,familyOnly:1},{...family('yellow','restaurant','chefHat',0),count:1,rare:1},family('white','restaurant','chefHat',1)];
 const get=(opts)=>Object.fromEntries(collectionCards(families,opts)[0].series[0].slots.map(v=>[v.species,[v.state,v.count]]));
 assert.deepEqual(get({}).red,['held',2]);
 assert.deepEqual(get({}).blue,['unknown',null]);
 assert.deepEqual(get({}).yellow,['missing',null]);
 assert.deepEqual(get({uncertainSpecies:['red']}).red,['unknown',null]);
 assert.deepEqual(get({unresolvedGroups:['restaurant|white']}).white,['unknown',null]);
 assert.ok(Object.values(get({unreliable:true})).every(v=>v[0]==='unknown'));
});
test('task-first homepage, new collection grid and custom release use existing sync paths (source contract)',()=>{
 const main=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
 const workspace=readFileSync(new URL('../src/workspace-v2.tsx',import.meta.url),'utf8');
 const manual=readFileSync(new URL('../src/manual.tsx',import.meta.url),'utf8');
 assert.match(main,/label:'帳號管理',page:'smart'.*label:'種植管理',page:'plan'.*label:'飾品圖鑑',page:'decor'.*label:'歷史紀錄',page:'history'/);
 assert.match(main,/<DecorCollectionGrid.*census=\{smartCensus\}/);
 assert.match(main,/客製化放生.*<ManualForm releaseOnly/);
 assert.match(main,/<ManualForm hideRelease/);
 assert.match(main,/<BatchSeedWorkflow/);
 assert.match(workspace,/<TaskCard icon="release" title="推薦放生"/);
 assert.match(workspace,/<TaskCard icon="seed" title="推薦種植"/);
 assert.match(workspace,/<TaskCard icon="acquire" title="推薦取得"/);
 assert.match(manual,/releaseOnly\?'inventoryRelease'/);
});

test('approved gold group tier uses remaining surplus and protects one gold member and favourites',()=>{
 const input=make();input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 for(const r of input.projection.account.roster.filter(r=>r.species==='purple')){delete r.hearts;delete r.favorite}
 input.projection.account.roster.find(r=>r.species==='purple').favorite=true;
 const old=buildDailyStrategy(input),s=buildDailyStrategy({...input,goldReviewEnabled:true});
 assert.deepEqual(s.review,old.review);assert.equal(old.goldReview,undefined);
 assert.equal(s.goldReviewCount,3);assert.equal(s.goldReview[0].heldAfter,1);assert.equal(s.goldReview[0].species,'purple');
 assert.ok(!('releaseDetail' in s.goldReview[0]));assert.equal(s.shortfall,old.shortfall-3);
 input.counts[3]=targets[3];input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 assert.equal(buildDailyStrategy({...input,goldReviewEnabled:true}).goldReviewCount,0);
});


test('current event pots with not-confirmed colors outrank confirmed colors',()=>{
 const input=make({now:'2027-01-01T10:00:00+08:00'});
 input.projection.account.history=['newYear|wagashi|red'];
 input.projection.account.seedlings=[{id:'a',species:'red',category:'event',series:'日式點心',planted:false},{id:'b',species:'blue',category:'event',series:'日式點心',planted:false},{id:'c',species:'gold',category:'event',series:'日式點心',planted:false},{id:'d',species:'gold',category:'event',series:'手搖鈴',planted:false}];
 assert.deepEqual(buildDailyStrategy(input).seeds.map(s=>[s.id,s.action]),[['b','event'],['c','event'],['a','event'],['d','pastEvent']]);
});

test('new recorded event hatch can be trained after reconciliation without rehabilitating old identities',()=>{
 const input=make({now:'2027-01-01T10:00:00+08:00'});
 input.projection.account.uncertainSpecies=['blue'];
 input.items=[{id:'seed',hatchRecordId:'fresh',stage:'hatched',currentEvent:true,eventSeries:'wagashi',hatchedColor:2}];
 input.changes=[{kind:'inventoryReconcile'},{id:'fresh',kind:'hatch',seedId:'seed',eventSeries:'wagashi',color:2}];
 assert.deepEqual(buildDailyStrategy(input).eventGrowth.map(r=>r.id),['event-hatch:seed']);
 input.changes.push({kind:'inventoryRelease',color:2,releaseDetail:{kind:'unknown'},quantity:1});
 assert.equal(buildDailyStrategy(input).eventGrowth.length,0);
});
