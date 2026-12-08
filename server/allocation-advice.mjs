// Phase 04.11: read-only allocation and review priorities, never game actions.
import {createHash} from 'node:crypto';
import {project} from './records.mjs';
import {comparisonBaseline,reconcileInventory,IDS,COLORS} from './inventory-reconciliation.mjs';
import {CATALOG} from '../src/decor-catalog.mjs';

const int=n=>Number.isSafeInteger(n)&&n>=0;
const sum=a=>a.reduce((s,n)=>s+n,0);
const pos=n=>Math.max(0,n);
const assert=(ok,msg)=>{if(!ok)throw new Error(msg)};
const hash=x=>createHash('sha256').update(x).digest('hex');
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const key=v=>[v.category,v.series,v.species].join('|');
const byKey=new Map(CATALOG.map(v=>[key(v),v]));
const categories=new Set(CATALOG.map(v=>v.category));
// Must match the already-approved dashboard allocation-model.ts policy.
export const COMBAT_TARGETS=Object.freeze([40,40,40,20,40,15,40,15]);
export const ORDINARY_TARGETS=Object.freeze({
 transition:Object.freeze([30,30,30,20,30,15,30,15]),
 longTerm:Object.freeze([35,35,35,20,35,15,35,15])
});
const EVENT_TARGET=40,RESERVE=10;
const HEARTS=new Set(['red','gold','gray','partial_red','partial_gold','mixed_gold_red']);
const mapColors=fn=>Object.fromEntries(COLORS.map((c,i)=>[c,fn(i,c)]));
const interval=(min,max)=>({min,max,exact:min===max});
const gap=(target,r)=>interval(pos(target-r.max),pos(target-r.min));
const surplus=(target,r)=>interval(pos(r.min-target),pos(r.max-target));
const addRanges=rs=>interval(sum(rs.map(x=>x.min)),sum(rs.map(x=>x.max)));
const exact=n=>interval(n,n);

export function allocationPolicy(data,phase='transition'){
 assert(Object.hasOwn(ORDINARY_TARGETS,phase),'Unknown allocation phase');
 assert(Array.isArray(data.targets)&&data.targets.length===8&&data.targets.every((n,i)=>n===COMBAT_TARGETS[i])
   &&data.eventTarget===EVENT_TARGET&&data.reserve===RESERVE,'Allocation policy differs from approved targets; review configuration');
 const ordinary=ORDINARY_TARGETS[phase].slice(),combat=COMBAT_TARGETS.slice(),former=combat.map((n,i)=>n-ordinary[i]);
 return {phase,capacity:data.capacity,ordinaryByColor:ordinary,formerByColor:former,permanentByColor:combat,
  ordinary:sum(ordinary),former:sum(former),permanent:sum(combat),current:EVENT_TARGET,reserve:RESERVE,
  required:sum(combat)+EVENT_TARGET+RESERVE,capacityShortfall:pos(sum(combat)+EVENT_TARGET+RESERVE-data.capacity)};
}

function colorRanges(a,i,reviewed){
 // Use a manual review only as corroboration; never silently replace the
 // ledger with mismatching observations. A missing classification stays unknown.
 const n=a.counts[i],minimum=a.eventMinimum?.[i]??null;
 const d=a.decor;
 const ranges=d?{ordinary:exact(d.ordinary[i]),former:exact(d.former[i]),current:exact(d.current[i]),
  permanent:exact(d.ordinary[i]+d.former[i])}:{
  ordinary:interval(0,n-(minimum??0)),former:interval(0,n-(minimum??0)),
  current:interval(minimum??0,n),permanent:interval(0,n-(minimum??0))};
 return {total:n,eventMinimum:minimum,source:d?'projected_group_counts':'bounded_unknown_classification',
  corroborated:reviewed,ranges};
}
function metricsFor(a,p,reviewed){
 const colors=mapColors((i,c)=>{
  const r=colorRanges(a,i,reviewed);
  const targets={ordinary:p.ordinaryByColor[i],former:p.formerByColor[i],permanent:p.permanentByColor[i]};
  return {...r,targets,deficits:Object.fromEntries(Object.keys(targets).map(k=>[k,gap(targets[k],r.ranges[k])])),
   surpluses:Object.fromEntries(Object.keys(targets).map(k=>[k,surplus(targets[k],r.ranges[k])]))};
 });
 const entries=Object.values(colors);
 const totals=Object.fromEntries(['ordinary','former','current','permanent'].map(k=>[k,addRanges(entries.map(x=>x.ranges[k]))]));
 return {colors,totals,deficits:{ordinary:gap(p.ordinary,totals.ordinary),former:gap(p.former,totals.former),
  permanent:gap(p.permanent,totals.permanent),current:gap(p.current,totals.current)},
  colorDeficitSums:{ordinary:addRanges(entries.map(x=>x.deficits.ordinary)),permanent:addRanges(entries.map(x=>x.deficits.permanent))}};
}
function quantityGate(review,id){
 if(!review)return {state:'ledger_only',observedAt:null,reviewedFields:0,quantityMismatch:false,fullMatch:false};
 const a=review.accounts[id];
 const fullMatch=a.summary.reviewedFields===5&&!a.summary.hasDifferences
  &&a.summary.unavailableBaselineChecks===0&&Array.isArray(a.variants.exactSeriesDifferences);
 return {state:a.summary.hasDifferences?'review_discrepancy':fullMatch?'reviewed_quantities_match':'review_incomplete',
  observedAt:review.observedAt,reviewedFields:a.summary.reviewedFields,quantityMismatch:a.summary.hasDifferences,fullMatch};
}
function sameIdentity(a,b){
 return a?.name===b.name&&a.discovered===b.discovered&&a.steps===b.steps&&a.evidence===b.evidence;
}
function lowHeartLabel(p){
 // Conservative choice for the new planner: protect full red, any gold,
 // ambiguous or missing friendship; only explicit one-to-three red is a clue.
 const v=p?.visibleFriendship;
 return typeof v==='string'&&/^[123] red$/i.test(v.trim());
}
function duplicateReview(data,state,id,ledger,metrics,p,gate,needSlots){
 const audit=state.ordinaryRelease;
 const result={status:'needs_review',knownSeries:ledger.variants?.rows?ledger.variants.rows.length:null,
  extraCopiesOfNamedSeries:ledger.variants?.extraCopies??null,priorAuditCandidates:0,
  protectedRareSeries:null,protectedUniqueSeries:null,groups:[],shortlist:[],
  plannedReviewSlots:0,releaseAuthorized:false,reasons:[]};
 if(!ledger.variants?.rows||!audit||audit.stale){
  result.reasons.push('exact_named_variant_baseline_unavailable');return result;
 }
 const rows=ledger.variants.rows;
 result.protectedRareSeries=rows.filter(v=>byKey.get(key(v))?.kind==='rare').length;
 result.protectedUniqueSeries=rows.filter(v=>v.count===1).length;
 const census=audit.projectedCensus.accounts[id];
 const prior=audit.candidates.filter(x=>x.account===id&&!x.recorded);
 result.priorAuditCandidates=prior.length;
 if(!gate.fullMatch)result.reasons.push('independent_quantity_review_not_matched');
 if(!ledger.decor)result.reasons.push('exact_decor_groups_unavailable');
 if(p.capacityShortfall)result.reasons.push('approved_policy_exceeds_capacity');
 if(!needSlots)result.reasons.push('no_reserve_shortfall');
 const afterVerification=gate.observedAt!==null&&Number.isFinite(Date.parse(audit.verifiedThrough))
  &&Date.parse(gate.observedAt)>=Date.parse(audit.verifiedThrough);
 if(gate.fullMatch&&!afterVerification)result.reasons.push('quantity_review_predates_individual_audit');
 const allowed=gate.fullMatch&&afterVerification&&!!ledger.decor&&!p.capacityShortfall&&needSlots>0;
 const live=data.lastAttempt?.ordinaryReleaseReview?.priorityLiveVerification?.groups??[];
 const limits=Object.fromEntries(COLORS.map(c=>[c,Math.min(metrics.colors[c].surpluses.ordinary.min,metrics.colors[c].surpluses.permanent.min)]));
 let remaining=needSlots;
 for(const v of rows.slice().sort((a,b)=>key(a).localeCompare(key(b)))){
  if(v.count<=1)continue;
  const kind=byKey.get(key(v))?.kind;
  const raw=census.variants.find(x=>key(x)===key(v));
  const reason=kind!=='ordinary'?'rare_or_special_series_protected':
   !int(raw?.protectedOrFavorite)?'protection_count_unknown':'';
  const room=reason?0:Math.min(v.count-Math.max(1,raw.protectedOrFavorite),raw.nonfavoriteExtra??0);
  const candidates=prior.filter(c=>key(c)===key(v)&&c.canRecord&&c.eligible);
  const g=live.find(g=>g.account===id&&g.variant===v.series&&g.species===v.species);
  const low=candidates.filter(c=>{
   const original=g?.candidates?.find(x=>sameIdentity(x,c));
   return original?.favorite===false&&original.addToSquadEnabled===true&&lowHeartLabel(original);
  }).sort((a,b)=>a.id.localeCompare(b.id));
  const limit=allowed?Math.max(0,Math.min(room,limits[v.species],remaining,low.length)):0;
  result.groups.push({category:v.category,series:v.series,species:v.species,count:v.count,
   protectedOrFavorite:raw?.protectedOrFavorite??null,extraCopies:v.count-1,
   previouslyAuditedCandidates:candidates.length,lowFriendshipReviewCandidates:low.length,
   suggestedReviewCount:limit,reason:reason||(!allowed?'review_gate_not_met':limit?'prior_audit_only':'no_safe_surplus_or_low_heart_candidate')});
  for(const c of low.slice(0,limit))result.shortlist.push({priorAuditCandidateId:c.id,account:id,
   category:c.category,series:c.series,species:c.species,friendship:'previously_observed_1_to_3_red',
   reason:'recheck_original_individual_and_keeper_in_game',releaseAuthorized:false,manualReviewRequired:true});
  remaining-=limit;limits[v.species]-=limit;
 }
 result.plannedReviewSlots=result.shortlist.length;
 result.status=result.shortlist.length?'prior_audit_shortlist_for_manual_review':result.reasons.length?'needs_review':'no_supported_candidate';
 return result;
}

function seedPriorities(a,metrics,gate,budget,details,policyShortfall){
 const eventSpace=Math.min(budget,metrics.deficits.current.max);
 const ordinaryBudget=Math.min(pos(budget-eventSpace),metrics.deficits.permanent.min);
 const base={source:'projected_ledger',stageVerifiedLive:false,availableBudget:ordinaryBudget,
  unreservedHeadroom:budget,headroomProtectedForEvent:eventSpace,
  suggestedHatchReviewCount:0,ranked:[],unclassifiedSpecial:[],eventSourceReview:[],currentEventDeficit:metrics.deficits.current,trackedDetails:0,
  reasons:[],automaticAction:false};
 if(!a.storedSeeds||!a.plantedSeeds){base.reasons.push('seed_baseline_unavailable');return base;}
 const tracked=details.filter(x=>x.stage==='stored'||x.stage==='planted');
 base.trackedDetails=tracked.length;
 // The ledger's tagged seed details are a subset of the buckets, never extra
 // seedlings. A normal color does not establish an ordinary/current event source.
 const options=[];
 for(const stage of ['planted','stored']){
  const bucket=stage==='planted'?a.plantedSeeds:a.storedSeeds;
  for(const [i,color] of COLORS.entries()){
   const count=bucket[i];if(!count)continue;
   const known=tracked.filter(x=>x.stage===stage&&x.seedType==='normal'&&x.color===i);
   assert(known.length<=count,'Tracked normal seeds exceed bucket');
   const ordinary=known.filter(x=>categories.has(x.detail?.category)).length;
   const event=known.filter(x=>x.detail?.category==='event').length;
   const other=known.length-ordinary-event;
   const g=metrics.colors[color].deficits;
   // Rank proven capacity gaps before possible gaps; then already planted.
   const priority=[g.permanent.min>0?3:g.ordinary.min>0?2:g.permanent.max>0||g.ordinary.max>0?1:0,
    g.permanent.min,g.ordinary.min,g.permanent.max,g.ordinary.max];
   const named=known.filter(x=>categories.has(x.detail?.category)&&typeof x.detail.series==='string');
   const missing=a.variants?.rows?named.filter(x=>byKey.has([x.detail.category,x.detail.series,color].join('|'))
    &&!a.variants.rows.some(v=>key(v)===[x.detail.category,x.detail.series,color].join('|'))).length:null;
   options.push({stage,seedType:'normal',color,count,knownOrdinarySource:ordinary,knownEventSource:event,
    sourceUnknownOrOther:count-ordinary-event,trackedOther:other,missingNamedSeriesClues:missing,priority,
    permanentDeficit:g.permanent,ordinaryDeficit:g.ordinary,suggestedReviewCount:0,
    sourceMustBeConfirmed:true,outcomeGuaranteed:false});
  }
  for(const [i,type] of [[8,'gold'],[9,'large']]){
   const event=tracked.filter(x=>x.stage===stage&&x.seedType===type&&x.detail?.category==='event').length;
   if(bucket[i]>0)base.unclassifiedSpecial.push({stage,seedType:type,count:bucket[i],color:null,knownEventSource:event,
    reason:'confirm_seed_source_and_hatched_color_before_allocation',automaticAction:false});
  }
 }
 options.sort((x,y)=>{
  for(let i=0;i<x.priority.length;i++)if(x.priority[i]!==y.priority[i])return y.priority[i]-x.priority[i];
  return Number(y.stage==='planted')-Number(x.stage==='planted')||COLORS.indexOf(x.color)-COLORS.indexOf(y.color);
 });
 // Never budget speculative releases, unconfirmed sources, unknown event
 // generation, or possible (rather than guaranteed) gaps into hatch actions.
 let room=ordinaryBudget;
 const gaps=Object.fromEntries(COLORS.map(c=>[c,Math.max(metrics.colors[c].deficits.permanent.min,metrics.colors[c].deficits.ordinary.min)]));
 for(const o of options){
  const n=gate.fullMatch&&!policyShortfall?Math.min(room,gaps[o.color],o.knownOrdinarySource):0;
  o.suggestedReviewCount=n;room-=n;gaps[o.color]-=n;
  if(n>0)o.reason='review_known_ordinary_source_for_guaranteed_color_gap';
  else if(!o.priority[0])o.reason='no_color_gap_established';
  else if(!gate.fullMatch)o.reason='reconcile_inventory_and_seed_counts_first';
  else if(!room)o.reason='reserve_event_or_permanent_target_protected';
  else o.reason='confirm_seed_source_or_gap';
 }
 base.ranked=options;
 // Event tags establish event provenance, not that an event is the current one.
 base.eventSourceReview=[...options,...base.unclassifiedSpecial].filter(x=>x.knownEventSource>0)
  .sort((x,y)=>Number(y.stage==='planted')-Number(x.stage==='planted'))
  .map(x=>({stage:x.stage,seedType:x.seedType,color:x.color,count:x.knownEventSource,
   currentEventVerified:false,reason:metrics.deficits.current.max>0?'confirm_current_event_before_prioritizing':'current_event_gap_not_established',
   budgetedCount:0}));
 base.suggestedHatchReviewCount=ordinaryBudget-room;
 if(!gate.fullMatch)base.reasons.push('independent_quantity_review_not_matched');
 if(!ordinaryBudget)base.reasons.push('reserve_event_or_permanent_target_limit');
 if(policyShortfall)base.reasons.push('approved_policy_exceeds_capacity');
 return base;
}

function archiveTraining(context,id){
 if(!context)return {status:'no_bound_archived_review',observations:[],manualReviewRequired:true};
 // Phase 04.10 verifies context hash and non-inventory flags. No archive
 // locator becomes a persistent player ID or an instruction to touch the game.
 const source=JSON.parse(context.toString('utf8').replace(/^\uFEFF/,''));
 assert(Array.isArray(source.rosterReview),'Invalid unified review rows');
 const seen=new Set(),pages=new Map(),owners=new Map(),queue=[];
 for(const item of source.rosterReview){
  const l=item?.locator;
  assert(l&&IDS.includes(l.account)&&int(l.page)&&int(l.heartY)&&l.heartY>0&&l.heartY<2772
   &&int(l.col)&&l.col>=1&&l.col<=5&&digest(l.sourceSha256),'Invalid training observation locator');
  const page=JSON.stringify([l.account,l.page]),k=JSON.stringify([l.account,l.page,l.heartY,l.col]);
  assert(!seen.has(k)&&item.identityVerified===false&&item.releaseEligible===false,'Duplicate or promoted training observation');
  assert((!pages.has(page)||pages.get(page)===l.sourceSha256)&&(!owners.has(l.sourceSha256)||owners.get(l.sourceSha256)===page),'Training screenshot binding mismatch');
  seen.add(k);pages.set(page,l.sourceSha256);owners.set(l.sourceSha256,page);
  if(l.account!==id)continue;
  const h=item.heartSlotsCandidate;
  if(!Array.isArray(h)||h.length<1||h.length>4||h.some(x=>!HEARTS.has(x)))continue;
  if(!Array.isArray(item.issues)||item.issues.some(x=>typeof x!=='string'||x.includes('conflict')||x==='clipped_cell'))continue;
  if(!Array.isArray(item.overlapLinks)||item.overlapLinks.length)continue; // don't double-prioritize overlaps
  if(item.species?.status!=='candidate'||!COLORS.includes(item.species.candidate)
    ||item.category?.status!=='candidate'||!categories.has(item.category.candidate))continue;
  const fullRed=h.filter(x=>x==='red').length,fullGold=h.filter(x=>x==='gold').length;
  if(fullGold===4)continue;
  const priority=h.some(x=>x.includes('gold'))?'develop_gold_friendship':
    fullRed===4?'review_for_gold_training':fullRed>=2?'finish_red_friendship':'build_red_friendship';
  queue.push({locator:{account:l.account,page:l.page,heartY:l.heartY,col:l.col,sourceSha256:l.sourceSha256},
   speciesHint:item.species.candidate,visibleSlots:h.slice(),priority,possibleFavorite:item.possibleFavoriteProtection===true,
   protectedFromRelease:true,identityVerified:false,manualReviewRequired:true});
 }
 const order=['finish_red_friendship','review_for_gold_training','develop_gold_friendship','build_red_friendship'];
 queue.sort((a,b)=>order.indexOf(a.priority)-order.indexOf(b.priority)||a.locator.page-b.locator.page
  ||a.locator.heartY-b.locator.heartY||a.locator.col-b.locator.col);
 return {status:'archived_observations_only',observations:queue,manualReviewRequired:true};
}

export function buildAllocationAdvice(data,events,{phase='transition',manual=null,readArchive,context=null}={}){
 const b=comparisonBaseline(data,events),state=project(data,events),p=allocationPolicy(data,phase);
 assert(!context||manual,'Unified review requires bound manual reconciliation');
 const reviewed=manual?reconcileInventory(data,events,manual,{readArchive,context}):null;
 const accounts={};
 for(const id of IDS){
  const a=b.accounts[id].ledger,gate=quantityGate(reviewed,id),m=metricsFor(a,p,gate.fullMatch);
  const free=b.capacity-a.total,budget=pos(free-p.reserve),reserveShortfall=pos(p.reserve-free);
  const blockers=[];
  if(p.capacityShortfall)blockers.push('capacity_below_approved_policy');
  if(!gate.fullMatch)blockers.push(gate.quantityMismatch?'resolve_review_discrepancy':'complete_independent_quantity_review');
  if(!a.decor)blockers.push('exact_decor_groups_unavailable');
  if(!a.variants?.rows)blockers.push('exact_named_variants_unavailable');
  if(reserveShortfall)blockers.push('reserve_shortfall');
  const priority=Object.entries(m.colors).filter(([,x])=>x.deficits.permanent.max||x.deficits.ordinary.max)
   .map(([color,x])=>({color,permanent:x.deficits.permanent,ordinary:x.deficits.ordinary}))
   .sort((x,y)=>y.permanent.min-x.permanent.min||y.ordinary.min-x.ordinary.min
     ||y.permanent.max-x.permanent.max||y.ordinary.max-x.ordinary.max||COLORS.indexOf(x.color)-COLORS.indexOf(y.color));
  accounts[id]={source:'projected_ledger_not_live',quantityReview:gate,
   inventory:{total:a.total,capacity:b.capacity,freeSlots:free,reserveTarget:p.reserve,reserveShortfall,
    unreservedFreeSlots:budget,plannedReleases:0},...m,
   priorityColors:priority,blockers,
   protection:{uniqueNamedSeries:true,rareAndSpecialSeries:true,allCurrentAndFormerEvents:true,
    favoriteOrUnknownFavorite:true,goldOrFullRedOrUnclearFriendship:true,
    unknownIdentity:true,automaticRelease:false},
   duplicateReview:duplicateReview(data,state,id,a,m,p,gate,reserveShortfall),
   seedPriorities:seedPriorities(a,m,gate,budget,state.seedDetails[id],p.capacityShortfall),
   trainingReview:archiveTraining(context,id)};
 }
 return {schema:'allocation-advice-v1',source:'offline_projected_ledger',baseKey:b.baseKey,
  revision:b.revision,baselineSha256:b.baselineSha256,snapshotAt:b.snapshotAt,
  policy:p,reconciliation:reviewed?{status:reviewed.comparisonStatus,observedAt:reviewed.observedAt,
   manualSha256:hash(JSON.stringify(manual)),contextSha256:reviewed.reviewContext?.sha256??null}:null,
  automaticInventory:false,inventoryApplied:0,identityVerified:false,automaticActions:false,
  releaseAuthorized:false,manualReviewRequired:true,accounts};
}
