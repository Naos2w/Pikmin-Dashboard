import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dailyWindow} from '../server/daily-plan.mjs';
import {project,transact} from '../server/records.mjs';
import {demo} from './fixtures/demo.mjs';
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
