import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dailyWindow} from '../server/daily-plan.mjs';
import {withActivityCatalogVersion} from '../src/activity-series.mjs';
import {buildDailyStrategy} from '../server/daily-strategy.mjs';
import {project,transact} from '../server/records.mjs';
import {demo} from './fixtures/demo.mjs';
import {readSnapshot,saveSnapshot} from '../server/daily-snapshot.mjs';
import {prepare,READ_SQL} from '../scripts/prepare-daily-snapshot.mjs';
import {prepareCompact,planHash} from '../scripts/prepare-compact-daily-snapshot.mjs';
import {createHash} from 'node:crypto';
import {createNeonStore} from '../server/neon-store.mjs';
const accountIds=['main','c1','c2'];
const t=(hhmm)=>'2026-12-12T'+hhmm+':00+08:00';
const row=(id,species='red',opts={})=>({id,ordinal:Number(id.slice(1)),species,category:'restaurant',series:null,label:'Fixture bare',location:'Fixture location',hearts:1,tier:'primary',basis:'bare_covered',keeperOrdinals:[9],difficulty:'B',...opts});
function fixture(){
 const d=structuredClone(demo),s=d.snapshots.at(-1);
 s.at='2026-12-11T13:00:00+08:00';s.date='2026-12-11';d.seedCapacity=4;d.capacity=300;
 s.smartManagement={schema:'smart-inventory-v1',rosterCaptureDate:'2026-12-11',seedCaptureDate:'2026-12-11',accounts:{}};
 s.fullCensus={schema:'full-decor-dashboard-v1',accounts:{}};
 for(const id of accountIds){
  const a=s.accounts[id];a.counts=[40,40,40,40,40,40,40,19];a.total=299;delete a.seedling;delete a.currentEventMinimum; a.releaseCandidates=[];
  const seeds=[{id:'s1',ordinal:1,species:'blue',category:'airport',label:'Airport',series:null,ready:false,planted:false,difficulty:'S',status:'allMissing',missing:['new'],held:[],uncertain:[]},{id:'s2',ordinal:2,species:'yellow',category:'zoo',label:'Zoo',series:null,ready:false,planted:false,difficulty:'S',status:'allMissing',missing:['new'],held:[],uncertain:[]}];
  const candidates=[row('p1'),row('p2','red',{tier:'reserve'}),row('p3','red',{hearts:4}),row('p4','red',{location:'未知'})];
  const roster=[...candidates.map(c=>({id:c.id,ordinal:c.ordinal,species:c.species,category:c.category,series:null,display:'未穿戴',decision:'release',reason:'fixture',difficulty:'B',hearts:c.hearts,assessment:{status:'alreadyHeld',missing:[],held:['chefHat'],uncertain:[]}})),{id:'p9',ordinal:9,species:'red',category:'restaurant',series:'chefHat',display:'chefHat',decision:'keep',reason:'fixture keeper',difficulty:'B',hearts:4,assessment:null}];
  s.smartManagement.accounts[id]={rosterTotal:a.total,observedAt:'2026-12-11T15:00:00+08:00',stored:2,planted:0,ready:0,seedlings:seeds,roster,candidates,missing:[],plannedIds:['s1','s2'],freeSlotsAtBaseline:1,desiredBuffer:2,releaseTarget:1};
  s.fullCensus.accounts[id]={families:[{category:'restaurant',series:'chefHat',species:'red',ordinary:1,rare:0,familyOnly:0,count:1}]};
 }
 return d;
}
const send=(d,events,id,action,now=t('10:00'))=>{const p=project(d,events,now);return transact(d,events,{requestId:'daily-fixture-'+id,baseKey:p.baseKey,revision:p.revision,action},now)};
const complete=(p,row,account='main')=>({account,kind:'completeRecommendation',planDate:p.date,recommendationId:row.id,confirmed:true});
const plan=(d,events,at=t('10:00'))=>project(d,events,at).dailyPlan;
test('daily snapshot preparation has one guarded update, keeps ledger intact, skips unchanged, and rolls date at 23:00',()=>{
 const d=fixture(),ledger={version:1,events:[],otherMetadata:'preserved'};
 const row={snapshots_text:JSON.stringify(d),operations_text:JSON.stringify(ledger),revision:0,row_version:'123'};
 assert.match(READ_SQL,/singleton=true/);
 const out=prepare(row,t('23:00'));
 assert.equal(out.status,'ready');assert.equal(out.date,'2026-12-13');assert.equal(Object.keys(out.summary).length,3);
 assert.match(out.sql,/WHERE singleton=true AND revision=0 AND xmin::text='123' RETURNING revision$/);
 const persisted=JSON.parse(out.sql.split('$pikmin_strategy$')[1]);
 assert.deepEqual(persisted.events,[]);assert.equal(persisted.otherMetadata,'preserved');
 const p=readSnapshot(d,persisted,t('23:01')).plan;
 assert.deepEqual(p,JSON.parse(JSON.stringify(plan(d,[],t('23:01')))));
 assert.equal(project(d,[],'2026-12-13T00:03:00+08:00',p).dailyPlan,p);
 assert.deepEqual(p,JSON.parse(JSON.stringify(plan(d,[],'2026-12-13T00:03:00+08:00'))));
 const nextRow={...row,operations_text:JSON.stringify(persisted)};
 const repeat=prepare(nextRow,'2026-12-13T00:10:00+08:00');assert.equal(repeat.status,'unchanged');assert.equal(repeat.sql,undefined);
 assert.equal(prepare(nextRow,'2026-12-13T23:00:00+08:00').status,'ready');
 assert.throws(()=>prepare({...row,revision:1},t('23:00')),/revision/);
 assert.throws(()=>prepare({...row,row_version:'bad'},t('23:00')),/Incomplete/);
 const changed=structuredClone(d);changed.capacity++;
 assert.equal(readSnapshot(changed,persisted,t('23:01')),null);
 assert.equal(prepare({...row,snapshots_text:JSON.stringify(demo)},t('23:01')).status,'unavailable');
});
function compactFixture(d,ledger){
 const s=d.snapshots.at(-1),prior=d.snapshots.at(-2),saved=ledger.dailyStrategySnapshot;
 const key=x=>x?(x.at||x.date)+':'+createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,16):null;
 const historical=[];
 for(const snap of d.snapshots.slice(0,-1))for(const id of accountIds)for(const kind of ['families','eventVariants'])
  for(const v of snap.fullCensus?.accounts?.[id]?.[kind]??[])if((kind==='families'?v.ordinary:v.count)>0)historical.push([id,kind,v.category,v.series,v.species,snap.at||snap.date]);
 const smart={schema:s.smartManagement.schema,accounts:{}};
 for(const id of accountIds){
  const a=s.smartManagement.accounts[id],{roster,...data}=a;
  const keys=[...new Set(roster.flatMap(x=>Object.keys(x)))];
  smart.accounts[id]={data,keys,rows:roster.map(x=>[keys.map(k=>Object.hasOwn(x,k)?'1':'0').join(''),keys.map(k=>x[k]??null)])};
 }
 const {snapshots,...root}=d,{smartManagement,fullCensus,...latest}=s;
 return {revision:ledger.events.length,row_version:'123',bytes:1000,payload:{root,latest,census:fullCensus,smart,history:historical,
  previous_at:prior?(prior.at||prior.date):null,prevKey:key(prior),baseKey:key(s),events:ledger.events,ledgerVersion:1,
  cache:{decorProjectionVersion:saved.decorProjectionVersion,schema:saved.schema,date:saved.plan.date,generatedAt:saved.generatedAt,baseKey:saved.plan.baseKey,planRevision:saved.plan.revision,sourceHash:saved.sourceHash,history:saved.history},
  sourceHash:saved.sourceHash,planHash:planHash(saved.plan)}};
}
test('compact connector proof matches the original full plan and only replaces strategy across the cutoff',()=>{
 const d=fixture(),now=t('10:00'),ledger=saveSnapshot(d,{version:1,events:[],extraMetadata:'preserve'},plan(d,[],now),now);
 const row=compactFixture(d,ledger);
 assert.equal(prepareCompact(row,now).status,'unchanged');
 const out=prepareCompact(row,t('23:00'));
 assert.equal(out.status,'ready');assert.equal(out.date,'2026-12-13');
 assert.match(out.sql,/json_object_agg\(k,CASE WHEN k='dailyStrategySnapshot'/);
 assert.doesNotMatch(out.sql,/SET snapshots_text|SET revision|updated_at/);
 assert.match(out.sql,/WHERE singleton=true AND revision=0 AND xmin::text='123' RETURNING revision$/);
 const saved=JSON.parse(out.sql.split('$pikmin_compact$')[1]);
 assert.equal(saved.sourceHash,ledger.dailyStrategySnapshot.sourceHash);
 assert.equal(saved.decorProjectionVersion,6);
 assert.deepEqual(saved.plan,JSON.parse(JSON.stringify(plan(d,[],t('23:00')))));
 assert.ok(readSnapshot(d,{...ledger,dailyStrategySnapshot:saved},t('23:01')));
 assert.throws(()=>prepareCompact({...row,payload:{...row.payload,cache:{...row.payload.cache,sourceHash:'0'.repeat(64)}}},now),/Source\/cache proof/);
 const corrupt=structuredClone(row);corrupt.payload.smart.accounts.main.rows[0][0]='bad';assert.throws(()=>prepareCompact(corrupt,now),/packed mask/);
 assert.throws(()=>prepareCompact({...row,bytes:700001},now),/too large/);
 assert.throws(()=>prepareCompact({...row,payload:{...row.payload,planHash:'0'.repeat(64)}},now),/equivalence failed/);
});

test('legacy decor cache is never served by the new projection but can be proven and migrated by compact sync',()=>{
 const d=fixture(),now=t('10:00');
 const events=[{id:'old-event-hatch-001',account:'main',kind:'hatch',color:0,eventSeries:'handbell',baseKey:'archived',at:'2026-12-01T10:00:00+08:00'}];
 const old=withActivityCatalogVersion(4,()=>project(d,events,now,null,undefined,{legacyDecor:true})),current=project(d,events,now);
 assert.ok(!old.decorCollection.main.includes('holiday|handbell|red'));
 assert.ok(current.decorCollection.main.includes('holiday|handbell|red'));
 const ledger=saveSnapshot(d,{version:1,events},old.dailyPlan,now);
 delete ledger.dailyStrategySnapshot.decorProjectionVersion;
 assert.equal(readSnapshot(d,ledger,now),null);
 const row=compactFixture(d,ledger);
 const out=prepareCompact(row,t('23:00'));
 assert.equal(out.status,'ready');
 const next=JSON.parse(out.sql.split('$pikmin_compact$')[1]);
 assert.equal(next.decorProjectionVersion,6);
 assert.deepEqual(next.plan,JSON.parse(JSON.stringify(project(d,events,t('23:00')).dailyPlan)));
 assert.ok(readSnapshot(d,{...ledger,dailyStrategySnapshot:next},t('23:01')));
 const bad=structuredClone(row);bad.payload.cache.decorProjectionVersion=99;
 assert.throws(()=>prepareCompact(bad,now),/Unknown decor projection version/);
});
test('cloud snapshot GET reuses cached plan; batch action writes updated strategy and ledger together with no extra write',async()=>{
 const d=fixture(),now=new Date().toISOString(),ledger={version:1,events:[]};
 const initial=saveSnapshot(d,ledger,project(d,[],now).dailyPlan,now);
 let row={snapshots_text:JSON.stringify(d),operations_text:JSON.stringify(initial),revision:0};
 const queries=[];const query=async(sql,args)=>{queries.push(sql);if(sql.startsWith('SELECT'))return {rows:[{...row}]};if(sql.startsWith('UPDATE')){assert.equal(args[2],row.revision);row={...row,operations_text:args[0],revision:args[1]};return {rowCount:1}}return {}};
 const store=createNeonStore({query,connect:async()=>({query,release(){}})});
 const s=await store.state();assert.equal(s.strategySnapshot.source,'saved');assert.equal(queries.length,1);
 const r=s.dailyPlan.accounts.main.acquire[0];assert.ok(r);
 await store.action({requestId:'snapshot-cloud-action',baseKey:s.baseKey,revision:s.revision,action:complete(s.dailyPlan,r)});
 assert.equal(queries.filter(q=>q.startsWith('UPDATE')).length,1);
 const updated=JSON.parse(row.operations_text);assert.equal(updated.events.length,1);assert.equal(updated.dailyStrategySnapshot.plan.revision,1);assert.equal(updated.dailyStrategySnapshot.history.length,1);
 assert.equal((await store.state()).strategySnapshot.source,'saved');
});
test('nightly window switches at 23:00 Taiwan, not midnight or UTC midnight',()=>{
 assert.equal(dailyWindow(t('22:59')).date,'2026-12-12');
 assert.equal(dailyWindow(t('23:00')).date,'2026-12-13');
 assert.equal(dailyWindow('2026-12-13T00:00:00+08:00').date,'2026-12-13');
 assert.equal(dailyWindow(t('23:00')).cutoffAt,'2026-12-12T15:00:00.000Z');
 assert.equal(dailyWindow(t('23:00')).nextRefreshAt,'2026-12-13T15:00:00.000Z');
});
test('cutoff checklist excludes full hearts, uncertain identity and unselected reserves; capacity bounds acquisitions',()=>{
 const d=fixture(),p=plan(d,[]);
 assert.equal(p.date,'2026-12-12');
 assert.deepEqual(p.accounts.main.release.map(x=>x.id),['release:p1']);
 assert.equal(p.accounts.main.releaseNeeded,3);
 assert.equal(p.accounts.main.releaseShortfall,2);
 assert.equal(p.accounts.main.acquire.length,2);
 assert.ok(p.accounts.main.acquire.every(x=>x.target.action==='acquire'&&x.target.difficulty==='S'));
});
test('checking two recommendations appends real operations, persists checks and prevents duplicate completion',()=>{
 const d=fixture(),p=plan(d,[]),release=p.accounts.main.release[0],acquire=p.accounts.main.acquire[0];
 const a=send(d,[],'release',complete(p,release),t('10:00'));
 assert.equal(a.events[0].kind,'inventoryRelease');assert.equal(a.state.current.accounts.main.total,298);
 assert.equal(a.state.dailyPlan.accounts.main.release[0].status,'done');
 assert.equal(a.state.dailyPlan.accounts.c1.release[0].status,'pending');
 assert.throws(()=>send(d,a.events,'duplicate',complete(p,release),t('10:01')),e=>e.status===409);
 const b=send(d,a.events,'acquire',complete(p,acquire),t('11:00'));
 assert.equal(b.events.at(-1).kind,'collect');assert.equal(b.events.at(-1).seedDetail.category,acquire.target.category);
 assert.equal(b.state.dailyPlan.accounts.main.acquire[0].status,'done');
 assert.equal(b.state.dailyPlan.accounts.main.seedFree,1);
 assert.deepEqual(plan(d,b.events,t('22:59')).accounts.main.acquire.map(x=>x.id),p.accounts.main.acquire.map(x=>x.id));
 const u=send(d,b.events,'undo',{account:'main',kind:'undo',targetId:b.events.at(-1).id},t('12:00'));
 assert.equal(u.state.dailyPlan.accounts.main.acquire[0].status,'pending');
 assert.equal(u.state.dailyPlan.accounts.main.seedFree,2);
});
test('manual matching collection completes a checklist row even after planting; following day uses actual ledger',()=>{
 const d=fixture(),p=plan(d,[]),target=p.accounts.main.acquire[0].target;
 const colors=['red','yellow','blue','purple','white','winged','rock','ice'];
 const color=colors.indexOf(target.species);
 const a=send(d,[],'manual',{account:'main',kind:'collect',seedType:'normal',color,seedDetail:{category:target.category}},t('09:00'));
 assert.equal(a.state.dailyPlan.accounts.main.acquire[0].status,'done');
 const b=send(d,a.events,'plant',{account:'main',kind:'plant',seedType:'normal',color,seedId:a.events[0].id},t('10:00'));
 assert.equal(b.state.dailyPlan.accounts.main.acquire[0].status,'done');
 const tomorrow=plan(d,b.events,t('23:00'));
 assert.equal(tomorrow.date,'2026-12-13');
 assert.ok(tomorrow.accounts.main.acquire.every(x=>x.id!=='acquire:'+target.id&&x.status==='pending'));
 assert.throws(()=>send(d,b.events,'yesterday',complete(p,p.accounts.main.acquire[1]),t('23:01')),e=>e.status===409);
});
test('unknown release pauses affected candidates and never completes an exact candidate by guessing',()=>{
 const d=fixture(),p=plan(d,[]);
 const a=send(d,[],'unknown-release',{account:'main',kind:'inventoryRelease',color:0,quantity:1,confirmed:true,releaseDetail:{kind:'unknown'}},t('10:00'));
 assert.equal(a.state.dailyPlan.accounts.main.release[0].status,'verify');
 assert.ok(a.state.dailyPlan.accounts.c1.release[0].status==='pending');
 assert.throws(()=>send(d,a.events,'no-guess',complete(p,p.accounts.main.release[0]),t('11:00')),e=>e.status===409);
});
test('no remaining seed space pauses not-yet-completed recommendations and confirmation is mandatory',()=>{
 const d=fixture(),p=plan(d,[]);
 assert.throws(()=>send(d,[],'not-confirmed',{...complete(p,p.accounts.main.acquire[0]),confirmed:false}),e=>e.status===400);
 const a=send(d,[],'extra-a',{account:'main',kind:'collect',seedType:'normal',color:7,seedDetail:{category:'roadside'}},t('10:00'));
 const b=send(d,a.events,'extra-b',{account:'main',kind:'collect',seedType:'normal',color:6,seedDetail:{category:'roadside'}},t('11:00'));
 assert.equal(b.state.dailyPlan.accounts.main.seedFree,0);
 assert.ok(b.state.dailyPlan.accounts.main.acquire.every(x=>x.status!=='pending'));
});

test('emergency policy fills ten free slots without reducing elemental teams below forty or consuming unique and seasonal decor',()=>{
 const d=fixture(),base=d.snapshots.at(-1),a=base.smartManagement.accounts.main,census=base.fullCensus.accounts.main;
 d.managementPolicy={mode:'element-event-collection',freeTarget:10,elementMinimum:40,eventReviewThrough:'2026-12-31'};
 census.families.push(
  {category:'roadside',series:'greenSticker',species:'ice',ordinary:4,rare:0,familyOnly:0,count:4},
  {category:'roadside',series:'blueSticker',species:'winged',ordinary:3,rare:0,familyOnly:0,count:3},
  {category:'roadside',series:'greenSticker',species:'red',ordinary:8,rare:0,familyOnly:0,count:8},
  {category:'airport',series:'luggageTag',species:'purple',ordinary:3,rare:0,familyOnly:0,count:3},
  {category:'roadside',series:'yellowSticker',species:'ice',ordinary:1,rare:0,familyOnly:3,count:4}
 );
 census.eventVariants=[
  {category:'holiday',series:'handbell',species:'purple',count:5},
  {category:'holiday',series:'ornament2025',species:'ice',count:5},
  {category:'anniversary',series:'fifthAnniversaryToyJewelry',species:'purple',count:5}
 ];
 const p=plan(d,[]),rows=p.accounts.main.release;
 assert.equal(p.policy.freeTarget,10);assert.equal(p.accounts.main.releaseNeeded,9);
 assert.equal(rows.length,9);
 assert.ok(rows.every(x=>x.kind==='releaseGroup'&&['ice','winged','purple'].includes(x.group.species)));
 assert.equal(rows.filter(x=>x.group.series==='greenSticker').length,3);
 assert.equal(rows.filter(x=>x.group.series==='blueSticker').length,2);
 assert.equal(rows.filter(x=>x.group.series==='fifthAnniversaryToyJewelry').length,4);
 assert.equal(rows.some(x=>x.group.category==='airport'||x.group.category==='holiday'||x.group.series==='yellowSticker'),false);
 let events=[],last;
 for(let i=0;i<rows.length;i++){
  const s=plan(d,events),row=s.accounts.main.release.find(x=>x.status==='pending');
  assert.ok(row);last=send(d,events,'emergency-'+i,complete(s,row));events=last.events;
 }
 assert.equal(last.state.current.accounts.main.total,290);
 assert.equal(last.state.dailyPlan.accounts.main.freeSlots,10);
 assert.equal(last.state.dailyPlan.accounts.main.release.every(x=>x.status==='done'),true);
 assert.equal(last.state.current.accounts.main.counts[0],40);
 assert.equal(last.state.current.accounts.c1.total,299);
 assert.throws(()=>send(d,events,'emergency-repeat',complete(p,rows[0])),e=>e.status===409);
 const undone=send(d,events,'emergency-undo',{account:'main',kind:'undo',targetId:events.at(-1).id});
 assert.equal(undone.state.current.accounts.main.total,291);
 assert.equal(undone.state.dailyPlan.accounts.main.release.filter(x=>x.status==='pending').length,1);
 assert.equal(plan(d,events,'2026-12-31T23:00:00+08:00').accounts.main.release.some(x=>x.kind==='releaseGroup'&&x.group.kind==='event'),false);
});
test('uncertain release pauses affected emergency groups and exact event release cannot exhaust the last keeper',()=>{
 const d=fixture(),c= d.snapshots.at(-1).fullCensus.accounts.main;
 d.managementPolicy={mode:'element-event-collection',freeTarget:10,elementMinimum:40,eventReviewThrough:'2026-12-31'};
 c.families.push({category:'roadside',series:'greenSticker',species:'ice',ordinary:3,rare:0,familyOnly:0,count:3});
 c.eventVariants=[{category:'anniversary',series:'fifthAnniversaryToyJewelry',species:'purple',count:2}];
 const first=plan(d,[]);assert.equal(first.accounts.main.release.length,3);
 const a=send(d,[],'emergency-unknown',{account:'main',kind:'inventoryRelease',color:7,quantity:1,confirmed:true,releaseDetail:{kind:'unknown'}});
 assert.equal(a.state.dailyPlan.accounts.main.release.filter(x=>x.kind==='releaseGroup'&&x.group.species==='ice'&&x.status==='verify').length,2);
 const p=a.state.dailyPlan.accounts.main.release.find(x=>x.kind==='releaseGroup'&&x.group.kind==='event');
 const b=send(d,a.events,'emergency-event',complete(a.state.dailyPlan,p));
 assert.equal(b.events.at(-1).releaseDetail.series,'fifthAnniversaryToyJewelry');
 assert.throws(()=>send(d,b.events,'emergency-last-event',{account:'main',kind:'inventoryRelease',color:3,quantity:1,confirmed:true,releaseDetail:{kind:'event',category:'anniversary',series:'fifthAnniversaryToyJewelry'}}),e=>e.status===409);
});

test('batch seed lifecycle is atomic, idempotent, and preserves each seed identity',()=>{
 const d=fixture(),now=t('10:00'),batch=actions=>({account:'main',kind:'batch',confirmed:true,actions});
 const actions=[{account:'main',kind:'collect',seedType:'gold',seedDetail:{category:'event',series:'手搖鈴'}},{account:'main',kind:'collect',seedType:'gold',seedDetail:{category:'event',series:'2025裝飾'}}];
 const initial=project(d,[],now),key=initial.baseKey,req={requestId:'batch-fixture-collect',baseKey:key,revision:0,action:batch(actions)};
 const got=transact(d,[],req,now);assert.equal(got.events.length,2);assert.equal(got.state.current.accounts.main.seedling.gold,2);
 assert.equal(got.events[0].batchSize,2);assert.equal(got.events[1].batchId,req.requestId);
 assert.equal(transact(d,got.events,req,now).state.revision,2);
 assert.throws(()=>send(d,got.events,'batch-full',batch(actions),now),e=>e.status===409);
 assert.equal(got.events.length,2);
 const ids=got.events.map(e=>e.id);
 assert.throws(()=>send(d,got.events,'batch-duplicate',batch([0,0].map(n=>({account:'main',kind:'plant',seedType:'gold',seedId:ids[n]}))),now),e=>e.status===400);
 assert.throws(()=>send(d,got.events,'batch-other-account',batch([{account:'main',kind:'plant',seedType:'gold',seedId:ids[0]},{account:'c1',kind:'plant',seedType:'gold',seedId:ids[1]}]),now),e=>e.status===400);
 const p=send(d,got.events,'batch-plant',batch(ids.map(seedId=>({account:'main',kind:'plant',seedType:'gold',seedId}))),now);
 assert.equal(p.state.current.accounts.main.seedling.gold,0);assert.equal(p.state.current.accounts.main.seedling.plantedGold,2);
 assert.equal(p.state.seedDetails.main.filter(i=>i.stage==='planted').length,2);
 assert.throws(()=>send(d,p.events,'batch-hatch-full',batch(ids.map((seedId,i)=>({account:'main',kind:'hatch',seedType:'gold',color:i,source:'planted',seedId,currentEvent:false,eventSeries:i?'ornament2025':'handbell'}))),now),e=>e.status===409);
 assert.equal(p.events.length,4);
 assert.equal(p.state.current.accounts.main.seedling.plantedGold,2);
 const released=send(d,p.events,'batch-room',{account:'main',kind:'inventoryRelease',confirmed:true,color:5,quantity:1,releaseDetail:{kind:'unknown'}},now);
 const h=send(d,released.events,'batch-hatch',batch(ids.map((seedId,i)=>({account:'main',kind:'hatch',seedType:'gold',color:i,source:'planted',seedId,currentEvent:false,eventSeries:i?'ornament2025':'handbell'}))),now);
 assert.equal(h.state.current.accounts.main.total,300);
 assert.equal(h.state.current.accounts.main.seedling.plantedGold,0);
 assert.deepEqual(h.state.seedDetails.main.filter(i=>i.stage==='hatched').map(i=>i.eventSeries),['handbell','ornament2025']);
 assert.ok(h.state.seedDetails.main.filter(i=>i.stage==='hatched').every(i=>i.currentEvent));
 const undo=send(d,h.events,'batch-undo-hatch',{account:'main',kind:'undoBatch',confirmed:true,targetId:h.events.at(-1).id},now);
 assert.equal(undo.state.current.accounts.main.total,298);assert.equal(undo.state.current.accounts.main.seedling.plantedGold,2);
 assert.equal(undo.state.current.accounts.c1.total,299);
});
test('batch recommendation release is atomic, validates every row, and supports whole batch undo',()=>{
 const d=fixture(),s=d.snapshots.at(-1);
 d.managementPolicy={mode:'element-event-collection',freeTarget:10,elementMinimum:40,eventReviewThrough:'2026-12-31'};
 s.fullCensus.accounts.main.families.push({category:'roadside',series:'greenSticker',species:'ice',ordinary:4,rare:0,familyOnly:0,count:4});
 const p=plan(d,[]),rows=p.accounts.main.release,actions=rows.map(row=>complete(p,row));
 assert.equal(rows.length,3);
 assert.throws(()=>send(d,[],'batch-invalid',{account:'main',kind:'batch',confirmed:true,actions:[actions[0],{...actions[1],recommendationId:'not-a-recommendation'}]}),e=>e.status===409);
 const a=send(d,[],'batch-release',{account:'main',kind:'batch',confirmed:true,actions});
 assert.equal(a.state.current.accounts.main.total,296);assert.equal(a.state.dailyPlan.accounts.main.release.filter(x=>x.status==='done').length,3);
 assert.equal(a.state.current.accounts.c1.total,299);
 const u=send(d,a.events,'batch-release-undo',{account:'main',kind:'undoBatch',confirmed:true,targetId:a.events.at(-1).id});
 assert.equal(u.state.current.accounts.main.total,299);assert.equal(u.state.dailyPlan.accounts.main.release.filter(x=>x.status==='pending').length,3);
});
test('theme park is paused for new acquisition and shortlist diversifies sources',()=>{
 const d=fixture(),s=d.snapshots.at(-1);d.seedCapacity=10;
 const p=plan(d,[]);
 assert.ok(p.accounts.main.acquire.length>1);
 assert.ok(p.accounts.main.acquire.every(x=>x.target.category!=='themePark'));
 assert.equal(new Set(p.accounts.main.acquire.slice(0,3).map(x=>x.target.category)).size,3);
});
test('current-event hatch rejects unsupported ice ball ornament and incorrect known series',()=>{
 const d=fixture(),now=t('10:00');
 const b=send(d,[],'ball-gold',{account:'main',kind:'collect',seedType:'gold',seedDetail:{category:'event',series:'裝飾球'}},now);
 const seedId=b.events.at(-1).id;
 const p=send(d,b.events,'ball-plant',{account:'main',kind:'plant',seedType:'gold',seedId},now);
 const hatch={account:'main',kind:'hatch',seedType:'gold',source:'planted',seedId,color:7,currentEvent:false,eventSeries:'ballOrnament'};
 assert.throws(()=>send(d,p.events,'ball-ice',hatch,now),e=>e.status===400);
 assert.throws(()=>send(d,p.events,'ball-wrong',{...hatch,color:0,eventSeries:'handbell'},now),e=>e.status===409);
 const h=send(d,p.events,'ball-good',{...hatch,color:0},now);
 assert.equal(h.events.at(-1).eventSeries,'ballOrnament');assert.equal(h.events.at(-1).currentEvent,true);
});

import {projectSmartAccount} from '../src/smart-management.mjs';
import {eventGroupCount} from '../server/release-policy.mjs';
function reviewFixture(){
 const d=fixture(),s=d.snapshots.at(-1),a=s.smartManagement.accounts.main,c=s.fullCensus.accounts.main;
 d.managementPolicy={mode:'element-event-collection',freeTarget:10,elementMinimum:40,eventReviewThrough:'2026-12-31'};
 a.reviewedReleaseOnly=true;
 const member=(id,species,category,series,classification,hearts,heartSlots,goldProgress=false,favorite=false)=>({id,ordinal:+id.slice(1),species,category,series,classification,hearts,heartSlots,goldProgress,favorite,display:series,decision:'hold',reason:'fixture verified',difficulty:'C',assessment:null});
 const bare=(id)=>({...member(id,'winged','restaurant',null,'bare',1,1),decision:'review',assessment:{status:'alreadyHeld',missing:[],held:['chefHat'],uncertain:[]}});
 a.roster.push(member('p10','ice','restaurant','chefHat','ordinary',4,4,true,true),member('p11','ice','restaurant','chefHat','ordinary',1,1),member('p12','ice','restaurant','chefHat','ordinary',3.99,4),
 member('p20','purple','anniversary','fourthAnniversaryFlowerBox','event',4,4,true),member('p21','purple','anniversary','fourthAnniversaryFlowerBox','event',3.98,4),
 member('p22','purple','holiday','handbell','event',1,1),member('p23','purple','holiday','handbell','event',2,2),
 member('p31','winged','restaurant','chefHat','ordinary',4,4,true),bare('p30'),bare('p32'));
 a.candidates.push(row('p32','winged',{keeperOrdinals:[31]}));
 c.families.push({category:'restaurant',series:'chefHat',species:'ice',ordinary:3,rare:0,familyOnly:0,count:3},{category:'restaurant',series:'chefHat',species:'winged',ordinary:1,rare:0,familyOnly:0,count:1});
 c.eventVariants=[{category:'anniversary',series:'fourthAnniversaryFlowerBox',species:'purple',count:2},{category:'holiday',series:'handbell',species:'purple',count:2}];
 return d;
}
const reviewAction=(p,r,account='main')=>({...complete(p,r,account),reviewConfirmed:true});
const batch=(actions)=>({account:'main',kind:'batch',confirmed:true,actions});
test('mixed safe and reviewed batch releases exact ordinary, expired event and bare identities, retains keepers, and restores the entire batch',()=>{
 const d=reviewFixture(),p=plan(d,[]),a=p.accounts.main;
 assert.deepEqual(a.release.filter(r=>r.status==='pending').map(r=>r.id),['release:p32']);
 assert.deepEqual(a.strategy.review.map(r=>r.id).sort(),['bare:p30','ordinary:p11','ordinary:p12','past:p21'].sort());
 const actions=[...a.release.filter(r=>r.status==='pending').map(r=>complete(p,r)),...a.strategy.review.map(r=>reviewAction(p,r))];
 const got=send(d,[],'review-mixed',batch(actions));
 assert.equal(got.state.current.accounts.main.total,294);
 assert.equal(got.state.current.accounts.c1.total,299);
 assert.equal(got.state.current.accounts.main.counts[7],17);
 assert.equal(got.state.current.accounts.main.counts[3],39);
 assert.equal(got.state.current.accounts.main.counts[5],38);
 assert.equal(got.state.dailyPlan.accounts.main.reviewDone.length,4);
 assert.equal(got.state.dailyPlan.accounts.main.strategy.review.length,0);
 assert.deepEqual(got.events.map(e=>e.releaseDetail.candidateId).sort(),['p11','p12','p21','p30','p32'].sort());
 assert.ok(got.events.every(e=>e.batchId===got.events[0].id&&e.batchSize===5));
 const base=d.snapshots.at(-1),census=base.fullCensus.accounts.main;
 const projected=projectSmartAccount(base.smartManagement.accounts.main,census.families,got.state.seedDetails.main,got.state.smartChanges.main,got.state.current.accounts.main);
 assert.equal(projected.families.find(f=>f.species==='ice'&&f.series==='chefHat').ordinary,1);
 assert.ok(projected.account.roster.some(r=>r.id==='p10'));
 assert.equal(eventGroupCount(census,got.state.smartChanges.main,3,'anniversary','fourthAnniversaryFlowerBox'),1);
 assert.equal(eventGroupCount(census,got.state.smartChanges.main,3,'holiday','handbell'),2);
 assert.throws(()=>send(d,got.events,'review-repeat',batch(actions)),e=>e.status===409);
 const retry=send(d,got.events,'review-mixed',batch(actions));
 assert.equal(retry.events.length,5);
 const undo=send(d,got.events,'review-undo',{account:'main',kind:'undoBatch',confirmed:true,targetId:got.events.at(-1).id});
 assert.equal(undo.state.current.accounts.main.total,299);
 assert.equal(undo.state.dailyPlan.accounts.main.reviewDone.length,0);
 assert.equal(undo.state.dailyPlan.accounts.main.strategy.review.length,4);
});
test('review batch requires explicit verification and rejects invalid, protected, duplicate, forged or stale selections atomically',()=>{
 const d=reviewFixture(),p=plan(d,[]),a=p.accounts.main,rows=a.strategy.review.map(r=>reviewAction(p,r));
 assert.throws(()=>send(d,[],'review-unconfirmed',batch([rows[0],{...rows[1],reviewConfirmed:false}])),e=>e.status===400);
 assert.throws(()=>send(d,[],'review-protected',batch([rows[0],{...rows[1],recommendationId:'ordinary:p10'}])),e=>e.status===409);
 assert.throws(()=>send(d,[],'review-current-event',batch([{...rows[0],recommendationId:'past:p22'}])),e=>e.status===409);
 assert.throws(()=>send(d,[],'review-duplicate',batch([rows[0],rows[0]])),e=>e.status===400);
 assert.throws(()=>send(d,[],'review-cross-account',batch([rows[0],{...rows[1],account:'c1'}])),e=>e.status===400);
 assert.throws(()=>send(d,[],'review-forged',{account:'main',kind:'inventoryRelease',color:7,quantity:1,confirmed:true,releaseDetail:{kind:'ordinary',candidateId:'p11',category:'restaurant',series:'chefHat'}}),e=>e.status===409);
 const events=[];
 assert.equal(events.length,0);
 const got=send(d,events,'review-one',batch([rows[0]]));
 assert.throws(()=>transact(d,got.events,{requestId:'review-stale-fixture',revision:0,baseKey:got.state.baseKey,action:batch(rows)},t('10:00')),e=>e.status===409);
 assert.equal(got.events.length,1);
});


test('compact connector migrates a proven previous plan without the approved gold review tier',()=>{
 const d=fixture(),now=t('10:00');d.managementPolicy={mode:'element-event-collection',freeTarget:10,elementMinimum:40,eventReviewThrough:'2026-12-31'};
 const legacy=project(d,[],now,null,undefined,{goldReviewEnabled:false}).dailyPlan;
 const ledger=saveSnapshot(d,{version:1,events:[]},legacy,now),row=compactFixture(d,ledger);
 const out=prepareCompact(row,now);
 assert.equal(out.status,'ready');assert.match(out.sql,/RETURNING revision$/);
 const saved=JSON.parse(out.sql.split('$pikmin_compact$')[1]);
 assert.deepEqual(saved.plan,JSON.parse(JSON.stringify(project(d,[],now).dailyPlan)));
});

function goldBatchFixture(){
 const d=reviewFixture(),s=d.snapshots.at(-1),a=s.smartManagement.accounts.main,c=s.fullCensus.accounts.main;
 const add=(sp,category,series,offset)=>{for(let i=0;i<3;i++)a.roster.push({id:'p'+(offset+i),ordinal:offset+i,species:sp,category,series,classification:'ordinary',goldProgress:true,heartSlots:4,decision:'hold',favorite:i===0?true:undefined});c.families.push({category,series,species:sp,ordinary:3,rare:0,familyOnly:0,count:3})};
 add('purple','roadside','coin',40);add('winged','park','threeLeaf',50);
 return d;
}
const goldAction=(p,g,n=g.quantity)=>({...complete(p,g),goldReviewConfirmed:true,goldReviewQuantity:n});
test('gold group review supports partial quantity, mixed review batch, true ledger quantities and atomic undo without invented identities',()=>{
 const d=goldBatchFixture(),p=plan(d,[]),a=p.accounts.main,g=a.strategy.goldReview;
 assert.equal(g.length,2);assert.equal(g[0].quantity,2);assert.equal(g[1].quantity,2);
 const actions=[...a.release.filter(r=>r.status==='pending').map(r=>complete(p,r)),...a.strategy.review.map(r=>reviewAction(p,r)),goldAction(p,g[0],1),goldAction(p,g[1],2)];
 const out=send(d,[],'gold-mixed',batch(actions));
 assert.equal(out.state.current.accounts.main.total,291);assert.equal(out.state.current.accounts.c1.total,299);
 const logged=out.events.filter(e=>e.recommendation?.goldReview===true);
 assert.deepEqual(logged.map(e=>e.quantity),[1,2]);assert.ok(logged.every(e=>e.releaseDetail.kind==='ordinary'&&!e.releaseDetail.candidateId));
 assert.equal(out.state.dailyPlan.accounts.main.reviewDone.filter(r=>r.goldReview).reduce((n,r)=>n+r.quantity,0),3);
 assert.ok(out.events.every(e=>e.batchId===out.events[0].id));
 const undone=send(d,out.events,'gold-mixed-undo',{account:'main',kind:'undoBatch',confirmed:true,targetId:out.events.at(-1).id});
 assert.equal(undone.state.current.accounts.main.total,299);assert.equal(undone.state.dailyPlan.accounts.main.strategy.goldReviewCount,4);
});
test('gold group review refuses missing verification, over-quantity, duplicate and unrecognized groups without altering inventory',()=>{
 const d=goldBatchFixture(),p=plan(d,[]),g=p.accounts.main.strategy.goldReview,action=goldAction(p,g[0]),events=[];
 assert.throws(()=>send(d,events,'gold-no-confirm',batch([{...action,goldReviewConfirmed:false}])),e=>e.status===400);
 assert.throws(()=>send(d,events,'gold-too-many',batch([action,{...goldAction(p,g[1]),goldReviewQuantity:3}])),e=>e.status===409);
 assert.throws(()=>send(d,events,'gold-duplicate',batch([action,action])),e=>e.status===400);
 assert.throws(()=>send(d,events,'gold-unknown',batch([{...action,recommendationId:'gold-group:fake'}])),e=>e.status===409);
 assert.equal(events.length,0);assert.equal(project(d,events,t('10:00')).current.accounts.main.total,299);
});

test('partial roster evidence preserves totals and permits only evidence-backed non-release recommendations',()=>{
 const d=fixture(),now=t('10:00'),a=d.snapshots.at(-1).accounts.main;
 const census=send(d,[],'partial-census',{account:'main',kind:'inventoryReconcile',confirmed:true,completeCensus:true,observedAt:now,evidence:'visual fixture',counts:a.counts,seeds:[{seedType:'normal',color:2,stage:'planted',ready:true,detail:{category:'airport'}},{seedType:'normal',color:1,stage:'stored',ready:false,detail:{category:'zoo'}}]},now);
 assert.equal(census.state.dailyPlan.accounts.main.available,false);
 const ev={kind:'event',category:'holiday',series:'handbell',color:0,count:2,expected:1,evidence:['local-12345678-1234-1234-1234-123456789012']};
 const action={account:'main',kind:'rosterReview',confirmed:true,censusId:census.events[0].id,groups:[ev]};
 assert.throws(()=>send(d,census.events,'partial-invalid',{...action,groups:[{...ev,count:999}]},now),/Invalid group count/);
 assert.throws(()=>send(d,census.events,'partial-wrong',{...action,censusId:'not-current'},now),/current verified/);
 const reviewed=send(d,census.events,'partial-review',action,now),p=reviewed.state.dailyPlan.accounts.main;
 assert.equal(p.available,true);assert.equal(p.release.filter(r=>r.status==='pending').length,0);
 assert.deepEqual(reviewed.state.current,census.state.current);assert.deepEqual(reviewed.state.seedDetails,census.state.seedDetails);assert.deepEqual(reviewed.state.decorCollection,census.state.decorCollection);
 assert.deepEqual(reviewed.events[0],census.events[0]);
 assert.throws(()=>send(d,reviewed.events,'partial-repeat',action,now),/already recorded/);
 const saved=saveSnapshot(d,{version:1,events:reviewed.events},reviewed.state.dailyPlan,now);
 assert.ok(readSnapshot(d,saved,now));const compact=prepareCompact(compactFixture(d,saved),t('23:00'));assert.equal(compact.status,'ready');
 const later=send(d,reviewed.events,'partial-release',{account:'main',kind:'inventoryRelease',confirmed:true,color:0,quantity:1,releaseDetail:{kind:'unknown'}},now);
 assert.equal(later.state.dailyPlan.accounts.main.available,true);
 assert.equal(later.state.dailyPlan.accounts.main.release.filter(r=>r.status==='pending').length,0);
});

test('scoped gold pairs authorize only the reviewed groups with atomic completion and conservative invalidation',()=>{
 const d=fixture(),now=t('10:00'),a=d.snapshots.at(-1).accounts.main;
 d.managementPolicy={mode:'element-event-collection',freeTarget:10,elementMinimum:40,eventReviewThrough:'2026-12-31'};
 d.targets=[40,40,40,20,40,15,40,15];
 const census=send(d,[],'gold-scope-census',{account:'main',kind:'inventoryReconcile',confirmed:true,completeCensus:true,observedAt:now,evidence:'visual fixture',counts:a.counts,seeds:[{seedType:'normal',color:2,stage:'planted',ready:true,detail:{category:'airport'}},{seedType:'normal',color:1,stage:'stored',ready:false,detail:{category:'zoo'}}]},now);
 const reviewed=send(d,census.events,'gold-scope-partial',{account:'main',kind:'rosterReview',confirmed:true,censusId:census.events[0].id,groups:[{kind:'event',category:'holiday',series:'handbell',color:0,count:2,expected:1,evidence:['local-12345678-1234-1234-1234-123456789012']}]},now);
 const pair=series=>({color:3,category:'roadside',series,candidate:{favorite:false,goldStage:1,description:'Visual fixture non-favorite candidate'},keeper:{favorite:true,goldStage:3},evidence:['local-12345678-1234-1234-1234-123456789012','local-22345678-1234-1234-1234-123456789012']});
 const action={account:'main',kind:'goldRosterReview',confirmed:true,censusId:census.events[0].id,groups:[pair('coin'),pair('greenSticker')]};
 assert.throws(()=>send(d,reviewed.events,'gold-scope-bad',{...action,groups:[{...pair('coin'),candidate:{favorite:true,goldStage:1,description:'Protected'}}]},now),/Protected or ambiguous/);
 const result=send(d,reviewed.events,'gold-scope-confirm',action,now);
 assert.deepEqual(result.state.current,reviewed.state.current);
 assert.deepEqual(result.state.decorCollection,reviewed.state.decorCollection);
 const p=result.state.dailyPlan,g=p.accounts.main.strategy.goldReview;
 assert.equal(g.length,2);assert.ok(g.every(r=>r.scopedReviewId&&r.quantity===1&&r.held===2));
 assert.equal(p.accounts.main.release.length,0);assert.equal(p.accounts.main.strategy.review.length,0);
 const saved=saveSnapshot(d,{version:1,events:result.events},p,now);
 assert.ok(readSnapshot(d,saved,now));assert.equal(prepareCompact(compactFixture(d,saved),t('23:00')).status,'ready');
 assert.throws(()=>send(d,result.events,'gold-scope-over',goldAction(p,g[0],2),now));
 const completed=send(d,result.events,'gold-scope-completed',{account:'main',kind:'batch',group:'all',confirmed:true,actions:g.map(r=>goldAction(p,r))},now);
 assert.equal(completed.state.current.accounts.main.total,a.total-2);assert.equal(completed.state.dailyPlan.accounts.main.strategy.goldReview.length,0);
 const unknown=send(d,result.events,'gold-scope-unknown',{account:'main',kind:'inventoryRelease',confirmed:true,color:3,quantity:1,releaseDetail:{kind:'unknown'}},now);
 assert.equal(unknown.state.dailyPlan.accounts.main.strategy.goldReview.length,0);
});
test('scoped gold review shares physical per-color budget and excludes duplicate pending or historical groups',()=>{
 const now=new Date(t('10:00')),counts=[40,40,42,40,40,40,40,19],targets=[40,40,40,20,40,15,40,15];
 const pair=series=>({color:2,category:'roadside',series,candidate:{favorite:false,goldStage:1,description:'fixture'},keeper:{favorite:true,goldStage:3}});
 const changes=[{id:'census',kind:'inventoryReconcile'},{id:'review',kind:'goldRosterReview',censusId:'census',observedAt:now.toISOString(),groups:[pair('coin'),pair('greenSticker')]}];
 const members=[{id:'p1',ordinal:1,species:'blue',category:'roadside',series:'coin',classification:'ordinary',heartSlots:4,goldProgress:true,favorite:true},{id:'p2',ordinal:2,species:'blue',category:'roadside',series:'coin',classification:'ordinary',heartSlots:4,goldProgress:true,favorite:false}];
 const projection={partialReview:true,account:{planted:0,roster:members,seedlings:[],uncertainSpecies:[],unresolvedGroups:[]},families:[{species:'blue',category:'roadside',series:'coin',ordinary:2}]};
 const base={projection,counts,targets,capacity:300,reserve:10,changes,policy:{elementMinimum:40},now,goldReviewEnabled:true,release:[]};
 const all=buildDailyStrategy(base);
 assert.equal(all.goldReviewCount,2);
 assert.equal(new Set(all.goldReview.map(r=>r.series)).size,2);
 const pending={status:'pending',kind:'releaseGroup',group:{species:'blue',category:'roadside',series:'coin'}};
 const constrained=buildDailyStrategy({...base,release:[pending]});
 assert.equal(constrained.goldReviewCount,1);
 assert.equal(constrained.goldReview[0].series,'greenSticker');
 const guarded=buildDailyStrategy({...base,counts:[40,40,41,40,40,40,40,19],release:[pending],projection:{...projection,account:{...projection.account,uncertainSpecies:['blue']}}});
 assert.equal(guarded.goldReviewCount,0);
});


test('January activity catalog migrates a v4 January cache using the genuine old plan proof',()=>{
 const d=fixture(),now='2026-12-31T23:00:00+08:00';
 const old=withActivityCatalogVersion(4,()=>project(d,[],now).dailyPlan);
 const ledger=saveSnapshot(d,{version:1,events:[]},old,now);
 ledger.dailyStrategySnapshot.decorProjectionVersion=4;
 const row=compactFixture(d,ledger),out=prepareCompact(row,now);
 assert.equal(out.status,'ready');
 const next=JSON.parse(out.sql.split('$pikmin_compact$')[1]);
 assert.equal(next.decorProjectionVersion,6);
 assert.equal(next.sourceHash,ledger.dailyStrategySnapshot.sourceHash);
 assert.deepEqual(next.plan,JSON.parse(JSON.stringify(project(d,[],now).dailyPlan)));
 assert.deepEqual(next.plan.accounts.main.management.activeSeries.map(s=>s.id),['wagashi','osechi','partyPopper2025']);
});

test('expired evidence-backed duplicate uses original release checklist, preserves keeper and supports atomic batch',()=>{
 const d=fixture(),now=t('10:00'),jan='2027-01-01T10:00:00+08:00',a=d.snapshots.at(-1).accounts.main;
 d.managementPolicy={mode:'element-event-collection',freeTarget:10,elementMinimum:40,eventReviewThrough:'2026-12-31'};
 d.targets=[40,40,40,20,40,15,40,15];
 const census=send(d,[],'winter-census',{account:'main',kind:'inventoryReconcile',confirmed:true,completeCensus:true,observedAt:now,evidence:'visual fixture',counts:a.counts,seeds:[{seedType:'normal',color:2,stage:'planted',ready:true,detail:{category:'airport'}},{seedType:'normal',color:1,stage:'stored',ready:false,detail:{category:'zoo'}}]},now);
 const reviewed=send(d,census.events,'winter-review',{account:'main',kind:'rosterReview',confirmed:true,censusId:census.events[0].id,groups:[{kind:'event',category:'holiday',series:'handbell',color:3,count:3,expected:1,evidence:['local-12345678-1234-1234-1234-123456789012']}]},now);
 assert.equal(reviewed.state.dailyPlan.accounts.main.release.length,0);
 const p=plan(d,reviewed.events,jan),rows=p.accounts.main.release.filter(r=>r.status==='pending');
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.group.reviewed&&r.group.series==='handbell'));
 const old=withActivityCatalogVersion(5,()=>plan(d,reviewed.events,jan));
 assert.equal(old.accounts.main.release.length,0);
 const out=send(d,reviewed.events,'winter-batch',{account:'main',kind:'batch',confirmed:true,actions:rows.map(r=>complete(p,r))},jan);
 assert.equal(out.state.current.accounts.main.counts[3],a.counts[3]-2);
 assert.equal(out.state.dailyPlan.accounts.main.release.filter(r=>r.status==='pending').length,0);
 assert.deepEqual(out.state.decorCollection,reviewed.state.decorCollection);
 const unknown=send(d,reviewed.events,'unknown-release',{account:'main',kind:'inventoryRelease',confirmed:true,color:3,quantity:1,releaseDetail:{kind:'unknown'}},jan);
 assert.ok(!unknown.state.dailyPlan.accounts.main.release.some(r=>r.status==='pending'&&r.group?.reviewed));
 assert.throws(()=>send(d,unknown.events,'stale-row',complete(p,rows[0]),jan),/建議|核對/);
});
