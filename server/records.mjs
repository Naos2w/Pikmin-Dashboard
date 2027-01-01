import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import {mutationGroups,eventIdFor,MAX_GROUP_ACTIONS,MAX_GLOBAL_ACTIONS,mutationGroupFor} from '../src/mutation-queue.mjs';
import {resolveRecommendation} from '../src/resolve-recommendation.mjs';
import {scopedGoldReviews} from '../src/roster-review.mjs';
import {normalizeRosterReview,normalizeGoldRosterReview} from './roster-review.mjs';
import {collectionProjection,collectionCatalog,normalizeDecorBatch} from './decor-collection.mjs';
import {ordinaryReleaseState,normalizeOrdinaryRelease} from './ordinary-release.mjs';
import {projectSmartAccount,candidateBlock} from '../src/smart-management.mjs';
import {dailyWindow,dailyAnchor,buildDailyPlan} from './daily-plan.mjs';
import {eventGroupCount,collectionReleasePolicy,reviewedEventOptions} from './release-policy.mjs';
import {activitySeries,activitySeriesForLabel,activeActivitySeries} from '../src/activity-series.mjs';
import {blankSeedDetails,normalizeSeedAction,applySeedDetails,validateSeedDetails,smartSeedBaseline,normalizeInventoryReconcile} from './seed-provenance.mjs';
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const accountIds = ['main','c1','c2'];
const colors = ['紅色','黃色','藍色','紫色','白色','羽翅','岩石','冰凍'];
const sum = a => a.reduce((x,y)=>x+y,0);
const fail = (message,status=400) => { throw Object.assign(new Error(message),{status}); };
const assert = (ok,message,status) => {if(!ok) fail(message,status)};
const integer = n => Number.isInteger(n)&&n>=0;
const eight = a => Array.isArray(a)&&a.length===8&&a.every(integer);
const readJson = p => JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const baseKey = s => (s.at||s.date)+':'+createHash('sha256').update(JSON.stringify(s)).digest('hex').slice(0,16);
const seedTypes = ['normal','gold','large'];
const species=['red','yellow','blue','purple','white','winged','rock','ice'];
const releaseKinds=['unknown','ordinary','unadorned','event'];
const seedName = (type,color) => type==='normal'?colors[color]:type==='gold'?'金色':'大花苗';
const unknownField = (type,planted) => type==='gold'?(planted?'plantedGold':'gold'):(planted?'plantedLarge':'large');
function validateAccount(a,d){
  assert(eight(a.counts)&&integer(a.total)&&a.total===sum(a.counts)&&a.total<=d.capacity,'庫存資料不一致，請先重新盤點。',409);
  if(a.currentEventMinimum) assert(eight(a.currentEventMinimum)&&a.currentEventMinimum.every((v,i)=>v<=a.counts[i]),'活動數量與庫存不一致。',409);
  if(a.seedling){const f=a.seedling; assert(eight(f.stored)&&eight(f.planted)&&[f.gold,f.large,f.plantedGold??0,f.plantedLarge??0].every(integer)&&sum(f.stored)+f.gold+f.large<=d.seedCapacity,'花苗資料不一致或超過容量。',409);}
}
function seedChange(a,type,color,planted,delta){
  const f=a.seedling; assert(f,'沒有完整的花苗盤點，請先重新盤點。',409);
  if(type==='normal'){
    const arr=planted?f.planted:f.stored;
    assert(integer(arr[color]+delta),'該種類沒有足夠花苗。',409);
    arr[color]+=delta;
  }else{
    const field=unknownField(type,planted);
    assert(integer((f[field]??0)+delta),'沒有足夠的'+seedName(type,color)+'花苗。',409);
    f[field]=(f[field]??0)+delta;
  }
}
function normalizeAction(x,a,marks){
  assert(x&&typeof x==='object'&&accountIds.includes(x.account),'帳號無效。');
  const out={account:x.account,kind:x.kind};
  const colorValid=c=>Number.isInteger(c)&&c>=0&&c<8;
  if(x.kind==='release'){
    assert(Number.isInteger(x.candidate)&&x.candidate>=0&&x.candidate<(a.releaseCandidates?.length??0)&&typeof x.marked==='boolean','放生候選無效。');
    return {...out,candidate:x.candidate,marked:x.marked,summary:(x.marked?'放生':'取消放生標記')+' · '+colors[a.releaseCandidates[x.candidate].color]+' · '+a.releaseCandidates[x.candidate].name};
  }
  if(x.kind==='undo'){
    assert(typeof x.targetId==='string','復原對象無效。');return {...out,targetId:x.targetId,summary:'復原最近一筆操作'};
  }
  assert(['collect','plant','hatch'].includes(x.kind),'不支援的操作。');
  assert(seedTypes.includes(x.seedType),'花苗種類無效。');
  if(x.seedType==='normal'||x.kind==='hatch') assert(colorValid(x.color),'請選擇皮克敏種類。');
  if(x.kind==='hatch') assert(['stored','planted'].includes(x.source)&&typeof x.currentEvent==='boolean','孵化來源無效。');
  const name=seedName(x.seedType,x.color);
  return {...out,seedType:x.seedType,color:x.seedType==='normal'||x.kind==='hatch'?x.color:undefined,
    ...(x.kind==='hatch'?{source:x.source,currentEvent:x.currentEvent}:{}),
    summary:x.kind==='collect'?'取得 · '+name+'花苗':x.kind==='plant'?'種植 · '+name+'花苗':'孵化 · '+colors[x.color]+(x.currentEvent?'（當期活動）':'')+' · '+name+'花苗'};
}
function normalizeInventoryRelease(x,state,review,goldReview,reviewedEventGroup){
  const a=state.current.accounts[x.account];
  assert(x.confirmed===true,'請確認已在遊戲完成放生。',400);
  assert(Number.isInteger(x.color)&&x.color>=0&&x.color<8&&Number.isInteger(x.quantity)&&x.quantity>0&&x.quantity<=a.counts[x.color],'放生種類或數量不符目前庫存。',409);
  const requested=x.releaseDetail;
  assert(requested&&releaseKinds.includes(requested.kind),'請確認放生飾品狀態。',400);
  let detail={kind:requested.kind};
  const base=state.current.smartManagement?.accounts?.[x.account],families=state.current.fullCensus?.accounts?.[x.account]?.families;
  const projection=base&&families?projectSmartAccount(base,families,state.seedDetails[x.account],state.smartChanges[x.account],a):null;
  if(reviewedEventGroup){
    const date=state.dailyPlan?.date,policy=collectionReleasePolicy(state.data,date),sp=species[x.color];
    const verified=policy&&reviewedEventOptions({changes:state.smartChanges[x.account],counts:a.counts,policy,date});
    const g=verified?.groups.find(v=>v.id===reviewedEventGroup.id&&v.species===sp&&v.category===requested.category&&v.series===requested.series);
    assert(g&&requested.kind==='event'&&x.quantity===1&&g.max>=1&&verified.budgets[sp]>=1,'活動重複款數量或最低配置已變動，請重新核對。',409);
    detail={kind:'event',category:g.category,series:g.series};
  }else if(goldReview){
    // Gold groups have no verified individual IDs. Re-check the exact living
    // ordinary group and colour budget against the intermediate batch state.
    const policy=collectionReleasePolicy(state.data,state.dailyPlan?.date),sp=species[x.color];
    if(goldReview.scopedReviewId){
      const proof=scopedGoldReviews(state.smartChanges[x.account]).find(g=>g.reviewId===goldReview.scopedReviewId&&g.color===x.color&&g.category===requested.category&&g.series===requested.series);
      const minimum=Math.max(policy?.minimums?.[x.color]??Infinity,['red','yellow','blue','white','rock'].includes(sp)?policy?.elementMinimum??Infinity:0);
      assert(proof&&requested.kind==='ordinary'&&x.quantity===1&&a.counts[x.color]-1>=minimum,'Verified pair changed or color minimum reached.',409);
      return {account:x.account,kind:'inventoryRelease',color:x.color,quantity:1,releaseDetail:{kind:'ordinary',category:proof.category,series:proof.series},summary:'已放生 · '+colors[x.color]+' · '+proof.series};
    }
    assert(policy&&policy.minimums&&projection&&!projection.collectionStale&&requested.kind==='ordinary'&&goldReview.species===sp&&goldReview.category===requested.category&&goldReview.series===requested.series&&x.quantity<=goldReview.quantity&&!projection.account.uncertainSpecies?.includes(sp)&&!projection.account.unresolvedGroups?.includes(requested.category+'|'+sp),'金心重複款已變動，請重新核對。',409);
    const f=projection.families.find(v=>v.species===sp&&v.category===requested.category&&v.series===requested.series);
    const members=projection.account.roster.filter(r=>r.classification==='ordinary'&&r.species===sp&&r.category===requested.category&&r.series===requested.series&&!r.reason?.includes('可能已放生'));
    const gold=members.filter(r=>r.goldProgress===true&&r.heartSlots===4);
    const limit=Math.min(gold.length-1,gold.filter(r=>r.favorite!==true).length);
    const minimum=Math.max(policy.minimums[x.color],['red','yellow','blue','white','rock'].includes(sp)?policy.elementMinimum:0);
    assert(f&&members.length===f.ordinary&&members.every(r=>Number.isInteger(r.ordinal))&&f.ordinary>x.quantity&&limit>=x.quantity&&a.counts[x.color]-x.quantity>=minimum,'必須保留至少一隻同款金心、最愛及各色最低配置。',409);
    detail={kind:'ordinary',category:goldReview.category,series:goldReview.series};
  }else if(review){
    // This branch is reachable only from a server-resolved current strategy
    // recommendation, never from a client-supplied arbitrary candidate ID.
    const r=projection?.account.roster.find(v=>v.id===review.releaseDetail.candidateId);
    const cls={ordinary:'ordinary',event:'event',unadorned:'bare'}[requested.kind];
    assert(projection&&!projection.collectionStale&&x.quantity===1&&r&&r.species===species[x.color]&&r.category===requested.category&&(r.series??null)===(requested.series??null)&&r.classification===cls&&r.favorite!==true&&r.goldProgress===false&&!r.reason?.includes('可能已放生')&&!projection.account.uncertainSpecies?.includes(r.species),'覆核個體已變動或不符保留規則，請重新整理。',409);
    if(requested.kind==='ordinary'){
      const f=projection.families.find(v=>v.species===r.species&&v.category===r.category&&v.series===r.series);
      assert(f&&f.ordinary>1,'同款普通飾品已不足兩隻，必須保留。',409);
    }else if(requested.kind==='event'){
      const n=eventGroupCount(state.current.fullCensus.accounts[x.account],state.smartChanges[x.account],x.color,r.category,r.series);
      assert(n!==null&&n>1,'活動同款不足或需要重新核對。',409);
    }else{
      assert(requested.kind==='unadorned'&&r.assessment?.status==='alreadyHeld','此個體可能補足未取得的飾品，請保留。',409);
    }
    detail={kind:requested.kind,candidateId:r.id,category:r.category,series:r.series??null};
  }else if(requested.candidateId!==undefined){
    assert(projection&&!projection.collectionStale&&x.quantity===1,'歷史候選已失效，請改用實際顏色登記。',409);
    const c=projection.account.candidates.find(v=>v.id===requested.candidateId);
    assert(c&&!candidateBlock(projection.account,c)&&c.species===species[x.color]&&requested.kind===(c.basis==='bare_covered'?'unadorned':'event'),'候選不符或已登記，請重新核對。',409);
    detail={kind:requested.kind,candidateId:c.id,category:c.category,series:c.series};
  }else if(requested.kind==='ordinary'){
    assert(projection&&!projection.collectionStale&&!projection.account.uncertainSpecies?.includes(species[x.color]),'此顏色收藏需重新核對，請先以顏色登記。',409);
    const f=projection.families.find(v=>v.species===species[x.color]&&v.category===requested.category&&v.series===requested.series);
    assert(f&&f.ordinary>=x.quantity,'已確認普通飾品數量不足，請核對實際款式。',409);
    detail={kind:'ordinary',category:f.category,series:f.series};
  }else if(requested.kind==='event'&&(requested.category!==undefined||requested.series!==undefined)){
    const n=eventGroupCount(state.current.fullCensus?.accounts?.[x.account],state.smartChanges[x.account],x.color,requested.category,requested.series);
    assert(projection&&!projection.collectionStale&&!projection.account.uncertainSpecies?.includes(species[x.color])&&n!==null&&n>x.quantity,'活動同款剩餘數量不足或未核對，請保留至少一隻。',409);
    detail={kind:'event',category:requested.category,series:requested.series};
  }
  return {account:x.account,kind:'inventoryRelease',color:x.color,quantity:x.quantity,releaseDetail:detail,summary:'已放生 · '+colors[x.color]+' '+x.quantity+' 隻'+(review?' · '+review.label+' · #'+review.ordinal:detail.candidateId?' · #'+detail.candidateId.slice(1):(detail.kind==='ordinary'||detail.kind==='event'&&detail.series)?' · '+detail.category+' / '+detail.series:detail.kind==='unadorned'?' · 未穿戴':detail.kind==='event'?' · 活動飾品':' · 款式待核對')};
}
function apply(a,marks,op,d){
  validateAccount(a,d);
  switch(op.kind){
    case 'release': {
      const c=a.releaseCandidates?.[op.candidate];
      assert(c,'候選個體不存在，請重新整理。',409);
      if(marks.includes(op.candidate)===op.marked)return false;
      const diff=op.marked?-1:1;
      a.counts[c.color]+=diff;a.total+=diff;
      if(op.marked)marks.push(op.candidate);else marks.splice(marks.indexOf(op.candidate),1);
      delete a.eventEstimate;break;
    }
    case 'inventoryReconcile': {
      a.counts=[...op.counts];a.total=sum(a.counts);a.seedling=structuredClone(op.buckets);
      marks.length=0;
      delete a.currentEventMinimum;delete a.decorCounts;delete a.decorSeries;delete a.heartsTotals;delete a.eventEstimate;
      break;
    }
    case 'inventoryRelease': {
      assert(Number.isInteger(op.color)&&op.color>=0&&op.color<8&&Number.isInteger(op.quantity)&&op.quantity>0&&op.quantity<=a.counts[op.color]&&releaseKinds.includes(op.releaseDetail?.kind),'放生紀錄不符合庫存。',409);
      a.counts[op.color]-=op.quantity;a.total-=op.quantity;
      // For an unknown or activity release we can only lower the event minimum;
      // it is a conservative lower bound, not an exact current-event count.
      if(a.currentEventMinimum&&['unknown','event'].includes(op.releaseDetail.kind))a.currentEventMinimum[op.color]=Math.max(0,a.currentEventMinimum[op.color]-op.quantity);
      delete a.decorCounts;delete a.decorSeries;delete a.heartsTotals;delete a.eventEstimate;break;
    }
    case 'ordinaryRelease': {
      assert(Number.isInteger(op.color)&&op.color>=0&&op.color<8&&typeof op.auditId==='string'&&typeof op.candidateId==='string','普通飾品放生紀錄格式不符。',500);
      assert(a.counts[op.color]>0&&a.total>0,'普通飾品放生紀錄超過庫存。',409);
      a.counts[op.color]--;a.total--;
      // The old snapshot's decor breakdown no longer describes this independently audited variant.
      delete a.decorCounts;delete a.decorSeries;delete a.heartsTotals;delete a.eventEstimate;break;
    }
    case 'goldRosterReview':
    case 'rosterReview':
    case 'decorBatch':
    case 'seedIdentify':
    case 'seedDecorated': break; // Metadata-only: never creates or consumes additional seedlings.
    case 'collect': seedChange(a,op.seedType,op.color,false,1);break;
    case 'plant': seedChange(a,op.seedType,op.color,false,-1);seedChange(a,op.seedType,op.color,true,1);break;
    case 'hatch':
      assert(a.total<d.capacity,'皮克敏庫存已滿，請先記錄放生。',409);
      seedChange(a,op.seedType,op.color,op.source==='planted',-1);
      a.counts[op.color]++;a.total++;
      if(op.currentEvent){a.currentEventMinimum??=Array(8).fill(0);a.currentEventMinimum[op.color]++;}
      delete a.eventEstimate;break;
    default:fail('紀錄格式錯誤。',500);
  }
  validateAccount(a,d);
  return true;
}
// Reuse the original ledger IDs after a newer verified census. Only complete,
// source-bound seed chains recorded strictly after that census may cross baselines.
// Older records and the original revision remain immutable.
function carriedEvents(d,base,events,keyFor=baseKey){
  const c=base.carryForward;
  if(c===undefined)return [];
  const prev=d.snapshots.at(-2);
  assert(prev&&c&&c.fromBaseKey===keyFor(prev)&&Array.isArray(c.eventIds)&&new Set(c.eventIds).size===c.eventIds.length,'跨盤點紀錄來源不一致。',409);
  const before=events.filter(e=>e.baseKey===c.fromBaseKey);
  const undone=new Set(before.filter(e=>e.kind==='undo').map(e=>e.targetId));
  const later=before.filter(e=>e.kind!=='decorBatch'&&e.kind!=='undo'&&!undone.has(e.id)&&Date.parse(e.at)>Date.parse(base.at||base.date));
  assert(later.length===c.eventIds.length&&later.every((e,i)=>e.id===c.eventIds[i]),'盤點後紀錄有差異，必須重新核對。',409);
  const chains=new Map();
  for(const e of later){
    const observed=base.smartManagement?.accounts?.[e.account]?.observedAt;
    assert(accountIds.includes(e.account)&&Number.isFinite(Date.parse(observed))&&Date.parse(e.at)>Date.parse(observed)&&['collect','plant','hatch'].includes(e.kind),'跨盤點操作須晚於皮克敏與花苗盤點。',409);
    if(e.kind==='collect'){
      assert(e.seedDetail&&e.seedType==='gold'&&e.seedDetail.category==='event','跨盤點花苗來源未確認。',409);
      chains.set(e.id,{account:e.account,stage:'stored'});
    }else{
      const p=chains.get(e.seedId);
      assert(p&&p.account===e.account&&e.seedType==='gold'&&((e.kind==='plant'&&p.stage==='stored')||(e.kind==='hatch'&&p.stage==='planted'&&e.source==='planted'&&e.currentEvent===true)),'跨盤點花苗鏈不完整。',409);
      p.stage=e.kind==='plant'?'planted':'hatched';
    }
  }
  assert([...chains.values()].every(x=>x.stage==='hatched'),'跨盤點花苗仍有未確認操作。',409);
  return later;
}
function projectCore(d,events,before=Infinity,keyFor=baseKey,legacyDecor=false){
  assert(d.schemaVersion===1&&Array.isArray(d.snapshots)&&d.snapshots.length,'盤點資料格式不符。',500);
  const base=d.snapshots.at(-1), key=keyFor(base), current=structuredClone(base);
  const marks={main:[],c1:[],c2:[]};
  const seedDetails=blankSeedDetails();
  for(const id of accountIds){const imported=smartSeedBaseline(base,id,d.seedCapacity);if(imported){current.accounts[id].seedling=imported.buckets;seedDetails[id]=imported.items;validateAccount(current.accounts[id],d);validateSeedDetails(current.accounts[id],seedDetails[id]);}}
  const carry=carriedEvents(d,base,events,keyFor),carryIds=new Set(carry.map(e=>e.id));
  const relevant=events.filter(e=>(e.baseKey===key||carryIds.has(e.id))&&(before===Infinity||Date.parse(e.at)<before));
  const undone=new Set(events.filter(e=>e.kind==='undo'&&(before===Infinity||Date.parse(e.at)<before)).map(e=>e.targetId));
  const active=relevant.filter(e=>e.kind!=='undo'&&!undone.has(e.id));
  for(const e of active){assert(accountIds.includes(e.account),'操作紀錄帳號不符。',500);const a=current.accounts[e.account];applySeedDetails(a,seedDetails[e.account],e);apply(a,marks[e.account],e,d);validateSeedDetails(a,seedDetails[e.account]);}
  const publicData=d.scanManager?.lease?{...d,scanManager:{...d.scanManager,lease:Object.fromEntries(Object.entries(d.scanManager.lease).filter(([k])=>k!=='tokenHash'))}}:d;
  const visibleEvents=events.filter(e=>before===Infinity||Date.parse(e.at)<before);
  const visibleData={...d,snapshots:d.snapshots.filter(s=>before===Infinity||Date.parse(s.at||s.date)<=before)};
  const allUndone=new Set(visibleEvents.filter(e=>e.kind==='undo').map(e=>e.targetId));
  const latestDecorUndo=Object.fromEntries(accountIds.map(id=>[id,visibleEvents.findLast(e=>e.account===id&&e.kind==='decorBatch'&&!allUndone.has(e.id))?.id??null]));
  return {latestDecorUndo,decorCatalog:collectionCatalog(visibleData,{legacy:legacyDecor}).filter(v=>v.kind==='event'),decorCollection:collectionProjection(visibleData,visibleEvents,{legacy:legacyDecor}),baseKey:key,revision:events.length,data:publicData,current,marks,seedDetails,smartChanges:Object.fromEntries(accountIds.map(id=>[id,active.filter(e=>e.account===id).map(e=>({id:e.id,kind:e.kind,color:e.color,seedId:e.seedId,decorResult:e.decorResult,currentEvent:e.currentEvent,hatchRecordId:e.hatchRecordId,eventSeries:e.eventSeries,quantity:e.quantity,releaseDetail:e.releaseDetail,observedAt:e.observedAt,censusId:e.censusId,groups:e.groups}))])),activeIds:active.map(e=>e.id),ordinaryRelease:before===Infinity?ordinaryReleaseState(d,events,current,key):null,
    latestUndo:Object.fromEntries(accountIds.map(id=>[id,active.findLast(e=>e.account===id)?.id??null])),
    history:events.slice(-300).reverse().map(e=>({...e,archived:e.baseKey!==key&&!carryIds.has(e.id),undone:undone.has(e.id)}))};
}
export function project(d,events,now=new Date().toISOString(),cachedPlan=null,keyFor=baseKey,{goldReviewEnabled=true,legacyDecor=false}={}){
  const state=projectCore(d,events,Infinity,keyFor,legacyDecor);
  const base=d.snapshots.at(-1);
  if(base.smartManagement?.schema!=='smart-inventory-v1'||base.fullCensus?.schema!=='full-decor-dashboard-v1')return state;
  const window=dailyWindow(now),anchor=dailyAnchor(base,window,now);
  // Only the server-side store supplies a source-verified cached plan.
  if(cachedPlan?.schema==='daily-plan-v1'&&cachedPlan.baseKey===state.baseKey&&cachedPlan.revision===state.revision&&cachedPlan.date===window.date&&cachedPlan.anchorAt===new Date(anchor).toISOString()&&accountIds.every(id=>cachedPlan.accounts?.[id]))return {...state,dailyPlan:cachedPlan};
  const atCutoff=projectCore(d,events,anchor,keyFor,legacyDecor);
  return {...state,dailyPlan:buildDailyPlan({data:d,atCutoff,current:state,events,window,anchor,now,goldReviewEnabled})};
}

function transactInternal(d,events,body,now,stateInput,acquisitionState){
  const state=stateInput??project(d,events,now);
  assert(body&&typeof body==='object'&&typeof body.requestId==='string'&&/^[a-zA-Z0-9-]{12,100}$/.test(body.requestId),'請求識別碼無效。');
  const existing=events.find(e=>e.id===body.requestId);
  if(existing){
    if(body.action?.group!==undefined||existing.batchSignature)assert(existing.batchSignature===createHash('sha256').update(JSON.stringify(body.action)).digest('hex'),'批次識別碼已用於不同操作。',409);
    if(existing.undoSignature)assert(existing.undoSignature===createHash('sha256').update(JSON.stringify(body.action)).digest('hex'),'復原識別碼已用於不同操作。',409);
    return {events,state};
  }
  assert(body.baseKey===state.baseKey&&body.revision===state.revision,'資料已被其他裝置或新盤點更新，請確認最新數量再操作。',409);
  const requested=body.action;assert(requested&&accountIds.includes(requested.account),'帳號無效。');
  if(requested.kind==='batch'||requested.kind==='undoBatch')return transactBatch(d,events,body,now,state);
  const resolved=requested.kind==='completeRecommendation'?resolveRecommendation(requested,acquisitionState??state):{action:requested};
  let x=resolved.action;
  if(x.kind==='hatch'&&x.eventSeries!==undefined){
    const series=activitySeries(x.eventSeries),item=state.seedDetails[x.account]?.find(p=>p.id===x.seedId);
    assert(series&&series.colors.includes(x.color)&&item?.detail.category==='event','活動飾品或顏色不符，請確認實際孵化結果。',400);
    const known=activitySeriesForLabel(item.detail.series);
    assert(!known||known.id===series.id,'實際活動系列與已確認的花苗來源不符。',409);
    x={...x,currentEvent:activeActivitySeries(now).some(v=>v.id===series.id)};
  }
  const a=state.current.accounts[x.account];validateAccount(a,d);
  if(x.kind==='release'&&(d.lastAttempt?.ordinaryVariantCensus||state.smartChanges[x.account].some(e=>e.kind==='inventoryReconcile')))fail('新版逐款盤點已存在，舊候選索引僅供查閱。',409);
  const op=x.kind==='goldRosterReview'?normalizeGoldRosterReview(x,state,now):x.kind==='rosterReview'?normalizeRosterReview(x,state):x.kind==='inventoryReconcile'?normalizeInventoryReconcile(x,d,now,state):x.kind==='decorBatch'?normalizeDecorBatch(x,state):x.kind==='inventoryRelease'?normalizeInventoryRelease(x,state,resolved.review,resolved.goldReview,resolved.reviewedEventGroup):x.kind==='ordinaryRelease'?normalizeOrdinaryRelease(x,state):normalizeSeedAction(x,['seedIdentify','seedDecorated'].includes(x.kind)?null:normalizeAction(x,a,state.marks[x.account]),state);
  if(op.kind==='decorBatch'&&!op.keys.length&&!op.corrections?.length)return {events,state};
  if(op.kind==='undo'){
    assert(state.latestUndo[op.account]===op.targetId||state.latestDecorUndo[op.account]===op.targetId,'只能復原該帳號最近一筆未復原操作。',409);
  }else if(op.kind==='release'&&state.marks[op.account].includes(op.candidate)===op.marked){
    return {events,state};
  }
  if(x.kind==='hatch'&&x.eventSeries!==undefined)op.eventSeries=x.eventSeries;
  const recommendation=requested.kind==='completeRecommendation'?{date:requested.planDate,id:requested.recommendationId,...(resolved.review?{review:true,label:resolved.review.label,ordinal:resolved.review.ordinal}:resolved.goldReview?{goldReview:true,label:resolved.goldReview.label}:{})}:undefined;
  const next=[...events,{...op,id:body.requestId,baseKey:state.baseKey,at:now,...(recommendation?{recommendation}:{}),...(op.kind==='undo'?{undoSignature:createHash('sha256').update(JSON.stringify(requested)).digest('hex')}:{})}];
  const projected=project(d,next,now); // Validate replay and all capacity/underflow constraints before committing.
  return {events:next,state:projected};
}
// One revision-checked transaction, including all intermediate validation.
// No persistent writes until the entire batch succeeds. Individual events
// retain their own IDs, so existing inventory replay and undo still work.
function transactBatch(d,events,body,now,state){
  const x=body.action;
  assert(x.confirmed===true,'請確認整批已在遊戲完成。',400);
  assert(body.requestId.length<=80,'批次識別碼過長。',400);
  let actions;
  if(x.kind==='undoBatch'){
    const last=events.find(e=>e.id===x.targetId);
    assert(last&&last.account===x.account&&last.batchId&&state.latestUndo[x.account]===last.id,'只能復原該帳號最近一批操作。',409);
    const active=new Set(state.activeIds);
    actions=events.filter(e=>e.account===x.account&&e.batchId===last.batchId&&active.has(e.id)).reverse().map(e=>({account:x.account,kind:'undo',targetId:e.id}));
  }else{
    assert(Array.isArray(x.actions)&&x.actions.length>0&&x.actions.length<=(x.group==='all'?MAX_GLOBAL_ACTIONS:MAX_GROUP_ACTIONS),'批次操作數量超過上限。',400);
    actions=x.actions;
      const reviews=actions.filter(a=>['rosterReview','goldRosterReview'].includes(a?.kind));
      if(reviews.length)assert(reviews.length===actions.length&&new Set(reviews.map(a=>a.account)).size===reviews.length,'Roster evidence must be committed separately',409);
    const censuses=actions.filter(a=>a?.kind==='inventoryReconcile');
    if(censuses.length)assert(new Set(censuses.map(a=>a.account)).size===censuses.length&&actions.every(a=>a?.kind==='inventoryReconcile'||a?.kind==='decorBatch'),'完整實物盤點不得與尚未核對的遊戲操作混合。',409);
    const legacyAllowed=new Set(['collect','plant','hatch','completeRecommendation','inventoryRelease']);
    assert(actions.every(a=>a&&accountIds.includes(a.account)&&(x.group==='all'||a.account===x.account)),'批次帳號無效。',400);
    const recommendations=actions.filter(a=>a.kind==='completeRecommendation');
    assert(new Set(recommendations.map(a=>a.account+':'+a.recommendationId)).size===recommendations.length,'批次不能重複勾選同一建議。',400);
    if(x.group!==undefined){
      // Resolve recommendations against the viewed revision, then validate each
      // operation again in sequence against authoritative live inventory.
      assert(x.group==='all'&&x.account==='main'||Object.hasOwn(mutationGroups,x.group),'操作群組無效。',400);
      const initial=actions.map(a=>a.kind==='completeRecommendation'?resolveRecommendation(a,state).action:a);
      assert(initial.every(a=>x.group==='all'?mutationGroupFor(a.kind)!==null:mutationGroups[x.group].includes(a.kind)),'不可混合不同功能群組。',400);
       if(x.group==='all')for(const account of accountIds)assert(initial.filter(a=>a.account===account&&mutationGroupFor(a.kind)==='inventory').reduce((n,a)=>n+(a.kind==='inventoryRelease'?a.quantity:1),0)<=30,'每帳號每批最多同步 30 隻放生個體。',400);
      if(x.group==='inventory')assert(initial.reduce((n,a)=>n+(a.kind==='inventoryRelease'?a.quantity:1),0)<=30,'每批最多同步 30 隻放生個體。',400);
      for(const kind of ['plant','hatch']){
        const members=actions.filter(a=>a.kind===kind);
        assert(members.every(a=>typeof a.seedId==='string')&&new Set(members.map(a=>a.account+':'+a.seedId)).size===members.length,'請選擇不同的已辨識花苗。',400);
      }
    }else{
      // Keep existing clients compatible until their queues are migrated.
      assert(actions.every(a=>legacyAllowed.has(a.kind)&&a.kind===actions[0].kind),'批次必須是同帳號、同類操作。',400);
      if(recommendations.length){
        const initial=recommendations.map(a=>resolveRecommendation(a,state).action);
        assert(initial.every(a=>a.kind===initial[0].kind),'批次不可混合放生與取得。',400);
        if(initial[0].kind==='inventoryRelease')assert(initial.reduce((n,a)=>n+a.quantity,0)<=30,'每批最多同步 30 隻放生個體。',400);
      }
      if(['plant','hatch'].includes(actions[0].kind))assert(actions.every(a=>typeof a.seedId==='string')&&new Set(actions.map(a=>a.seedId)).size===actions.length,'請選擇不同的已辨識花苗。',400);
    }
  }
  assert(actions.length>0&&actions.length<=MAX_GLOBAL_ACTIONS,'批次無有效操作。',409);
  const ids=actions.map((_,i)=>eventIdFor(body.requestId,i));
  assert(!events.some(e=>ids.includes(e.id)),'批次識別碼已使用。',409);
  // Selected acquisition rows are different source/color opportunities.
  // Validate them against the original revision once; the server still
  // checks actual seed capacity for every intermediate collect.
  const acquisitionState=x.kind==='batch'&&(x.group==='seed'||actions.every(a=>a.kind==='completeRecommendation'&&state.dailyPlan?.accounts[x.account]?.acquire.some(r=>r.id===a.recommendationId&&r.status==='pending')))?state:undefined;
  let next=events,live=state;
  for(let i=0;i<actions.length;i++){
    // Pin selected gold groups to the original recommendation (ordering can
    // change after a release); normalizeInventoryRelease re-checks LIVE counts.
    const rec=actions[i],viewed=state.dailyPlan?.accounts[rec.account];
     const goldState=x.kind==='batch'&&rec.kind==='completeRecommendation'&&(viewed?.strategy?.goldReview?.some(r=>r.id===rec.recommendationId)||viewed?.release?.some(r=>r.id===rec.recommendationId&&r.status==='pending'&&r.group?.reviewed)||x.group==='all'&&viewed?.acquire?.some(r=>r.id===rec.recommendationId&&r.status==='pending'))?state:undefined;
    const out=transactInternal(d,next,{requestId:ids[i],baseKey:live.baseKey,revision:live.revision,action:actions[i]},now,live,acquisitionState??goldState);
    assert(out.events.length===next.length+1,'批次操作未完整登記。',409);
    next=out.events;live=out.state;
    if(x.kind==='batch')Object.assign(next.at(-1),{batchId:body.requestId,batchSize:actions.length,batchIndex:i+1,...(x.group!==undefined?{batchGroup:x.group,...(i===0?{batchSignature:createHash('sha256').update(JSON.stringify(x)).digest('hex')}:{})}:{})});
    else {next.at(-1).undoBatchId=body.requestId;if(i===0)next.at(-1).undoSignature=createHash('sha256').update(JSON.stringify(x)).digest('hex');}
  }
  return {events:next,state:project(d,next,now)};
}
export function transact(d,events,body,now=new Date().toISOString()){
  return transactInternal(d,events,body,now);
}
function defaultOrigins(){
  const path=resolve(root,'records/local-origins.json');
  if(existsSync(path)){
    const list=readJson(path);
    if(!Array.isArray(list)||!list.every(v=>typeof v==='string'&&new URL(v).origin===v))throw new Error('Invalid local origins configuration');
    return list;
  }
  return ['http://127.0.0.1:8788','http://127.0.0.1:8789'];
}
export function createRecordServer({snapshotPath=resolve(root,'public/data/snapshots.json'),ledgerPath=resolve(root,'records/operations.json'),origins=defaultOrigins()}={}){
  const read=()=>{const d=readJson(snapshotPath);const l=existsSync(ledgerPath)?readJson(ledgerPath):{version:1,events:[]};assert(l.version===1&&Array.isArray(l.events),'手動紀錄格式錯誤。',500);return {d,events:l.events}};
  function save(events){
    mkdirSync(dirname(ledgerPath),{recursive:true});
    const temp=ledgerPath+'.'+randomUUID()+'.tmp';
    try{writeFileSync(temp,JSON.stringify({version:1,events},null,2)+'\n',{encoding:'utf8',flag:'wx'});renameSync(temp,ledgerPath);}finally{if(existsSync(temp))unlinkSync(temp);}
  }
  const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
  return createServer(async(req,res)=>{
    try{
      const path=new URL(req.url,'http://localhost').pathname.replace(/^\/api(?=\/|$)/,'');
      if(req.method==='GET'&&path==='/state'){const {d,events}=read();return send(res,200,project(d,events));}
      if(req.method==='POST'&&path==='/action'){
        assert(origins.includes(req.headers.origin)&&req.headers['x-pikmin-action']==='1','不允許跨網站操作。',403);
        assert((req.headers['content-type']??'').startsWith('application/json'),'請求格式錯誤。',415);
        let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;assert(size<=16384,'請求過大。',413);chunks.push(chunk);}
        let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('JSON 格式錯誤。');}
        // Synchronous read, projection and atomic replacement serialize commits in this single process.
        const {d,events}=read(), next=transact(d,events,body);
        if(next.events!==events)save(next.events);
        return send(res,200,next.state);
      }
      send(res,404,{error:'找不到 API。'});
    }catch(e){if(!e.status)console.error(e);if(!res.headersSent)send(res,e.status||500,{error:e.status?e.message:'紀錄服務發生錯誤，未確認儲存結果。請重新整理。'});}
  });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PIKMIN_RECORD_PORT??8788);
  createRecordServer().listen(port,'127.0.0.1',()=>console.log('Pikmin record service listening on 127.0.0.1:'+port));
}


