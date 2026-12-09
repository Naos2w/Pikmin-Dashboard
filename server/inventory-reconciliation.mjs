import {createHash} from 'node:crypto';
import {project} from './records.mjs';
import {CATALOG} from '../src/decor-catalog.mjs';

// Read-only comparison. Review candidates and overlap links are never inventory.
export const IDS=['main','c1','c2'];
export const COLORS=['red','yellow','blue','purple','white','winged','rock','ice'];
const FIELDS=['roster','storedSeeds','plantedSeeds','decor','variants'];
const GROUPS=['ordinary','former','current'];
const int=n=>Number.isSafeInteger(n)&&n>=0;
const eight=a=>Array.isArray(a)&&a.length===8&&a.every(int);
const sum=a=>a.reduce((s,n)=>s+n,0);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&Number.isFinite(Date.parse(x));
const hash=x=>createHash('sha256').update(x).digest('hex');
const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const assert=(ok,msg)=>{if(!ok)throw new Error(msg)};
const variantKey=v=>[v.category,v.series,v.species].join('|');
const catalog=new Set(CATALOG.map(variantKey));
const exactKeys=(x,keys)=>obj(x)&&Object.keys(x).sort().join('|')===[...keys].sort().join('|');
const vec=(keys,values)=>Object.fromEntries(keys.map((k,i)=>[k,values[i]]));
const delta=(a,b)=>a===null||b===null?null:b-a;

function validateLedger(events){
 const seen=new Map(),undone=new Set();
 for(const e of events){
  assert(obj(e)&&typeof e.id==='string'&&e.id.length>0&&!seen.has(e.id)
    &&IDS.includes(e.account)&&typeof e.baseKey==='string'&&date(e.at)
    &&['release','ordinaryRelease','collect','plant','hatch','seedIdentify','seedDecorated','undo'].includes(e.kind),'Invalid or duplicate ledger event');
  if(e.kind==='undo'){
   const t=seen.get(e.targetId);
   assert(t&&t.kind!=='undo'&&t.account===e.account&&t.baseKey===e.baseKey&&!undone.has(t.id),'Invalid cross-account, repeated or missing undo');
   undone.add(t.id);
  }
  seen.set(e.id,e);
 }
}
function checkRoster(a,capacity){
 assert(obj(a)&&eight(a.counts)&&int(a.total)&&sum(a.counts)===a.total&&a.total<=capacity,'Invalid roster or capacity');
 if(a.currentEventMinimum!==undefined)
  assert(eight(a.currentEventMinimum)&&a.currentEventMinimum.every((n,i)=>n<=a.counts[i]),'Invalid event minimum');
}
function checkSeeds(f,seedCapacity){
 if(f===undefined||f===null)return;
 assert(eight(f.stored)&&eight(f.planted)&&[f.gold,f.large,f.plantedGold??0,f.plantedLarge??0].every(int)
   &&sum(f.stored)+f.gold+f.large<=seedCapacity,'Invalid seed inventory or capacity');
}
function seedBuckets(a,stage){
 const f=a.seedling;if(!f)return null;
 return [...f[stage],...(stage==='stored'?[f.gold,f.large]:[f.plantedGold??0,f.plantedLarge??0])];
}
function exactDecor(a){
 const d=a.decorCounts;
 return d&&GROUPS.every(k=>eight(d[k]))&&a.counts.every((n,i)=>n===sum(GROUPS.map(k=>d[k][i]))
   &&d.current[i]>=(a.currentEventMinimum?.[i]??0))?Object.fromEntries(GROUPS.map(k=>[k,d[k].slice()])):null;
}
function projectedDecor(base,current,marks,active){
 const groups=exactDecor(base);
 if(!groups)return {groups:null,reason:'baseline_group_counts_unavailable'};
 // Only known category transitions are applied. Old snapshot decor fields in
 // project().current are not themselves evidence of a fresh breakdown.
 for(const index of marks){
  const c=base.releaseCandidates?.[index];
  if(!c||!['ordinary','former'].includes(c.decorGroup))return {groups:null,reason:'release_group_unknown'};
  groups[c.decorGroup][c.color]--;
 }
 for(const e of active){
  if(e.kind==='ordinaryRelease')groups.ordinary[e.color]--;
  if(e.kind==='hatch'){
   if(e.currentEvent===true)groups.current[e.color]++;
   else if(e.currentEvent===false&&e.decorResult?.status==='decorated'
       &&catalog.has([e.decorResult.category,e.decorResult.series,COLORS[e.color]].join('|')))groups.ordinary[e.color]++;
   else return {groups:null,reason:'hatch_group_unknown'};
  }
 }
 if(!GROUPS.every(k=>eight(groups[k]))||!current.counts.every((n,i)=>n===sum(GROUPS.map(k=>groups[k][i]))
    &&groups.current[i]>=(current.currentEventMinimum?.[i]??0)))return {groups:null,reason:'projected_groups_do_not_reconcile'};
 return {groups,reason:null};
}
function variantRows(rows,roster,strict){
 assert(Array.isArray(rows),'Invalid variant rows');
 const seen=new Set(),byColor=Array(8).fill(0);
 let named=true;
 for(const v of rows){
  assert(obj(v)&&typeof v.category==='string'&&v.category.length&&typeof v.series==='string'&&v.series.length
    &&COLORS.includes(v.species)&&int(v.count)&&!seen.has(variantKey(v)),'Invalid or duplicate variant');
  seen.add(variantKey(v));byColor[COLORS.indexOf(v.species)]+=v.count;
  if(v.count&&!catalog.has(variantKey(v)))named=false;
 }
 assert(byColor.every((n,i)=>n<=roster[i]),'Variants exceed roster color counts');
 if(strict)assert(named,'Complete exact variant review requires catalog-named series');
 const positive=rows.filter(v=>v.count>0);
 return {total:sum(byColor),byColor,distinctHeld:named?positive.length:null,
  extraCopies:named?sum(positive.map(v=>v.count-1)):null,
  rows:named?positive.map(v=>({category:v.category,series:v.series,species:v.species,count:v.count})):null};
}

export function comparisonBaseline(data,events){
 assert(data?.schemaVersion===1&&int(data.capacity)&&data.capacity>0&&int(data.seedCapacity)&&data.seedCapacity>0
   &&Array.isArray(data.snapshots)&&data.snapshots.length&&Array.isArray(events),'Invalid inventory state');
 validateLedger(events);
 const state=project(data,events),base=data.snapshots.at(-1),at=base.at;
 assert(date(at)&&exactKeys(base.accounts,IDS)&&exactKeys(state.current.accounts,IDS),'Invalid latest snapshot');
 const activeIds=new Set(state.activeIds),active=events.filter(e=>activeIds.has(e.id));
 const latest=Math.max(Date.parse(at),...events.filter(e=>e.baseKey===state.baseKey).map(e=>Date.parse(e.at)));
 const accounts={};
 for(const id of IDS){
  const b=base.accounts[id],c=state.current.accounts[id],ops=active.filter(e=>e.account===id);
  checkRoster(b,data.capacity);checkRoster(c,data.capacity);
  checkSeeds(b.seedling,data.seedCapacity);checkSeeds(c.seedling,data.seedCapacity);
  const decor=projectedDecor(b,c,state.marks[id],ops);
  const lowerBoundSafe=state.marks[id].every(i=>['ordinary','former'].includes(b.releaseCandidates?.[i]?.decorGroup));
  const census=state.ordinaryRelease?.stale===false?state.ordinaryRelease.projectedCensus.accounts[id]:null;
  let variants=null,variantReason=state.ordinaryRelease?.stale?'stale_variant_census':'variant_census_unavailable';
  if(census){
   try{
    const v=variantRows(census.variants,c.counts,false);
    if(v.total===census.ordinaryDecorated&&census.rosterTotal===c.total
       &&(!decor.groups||v.byColor.every((n,i)=>n<=decor.groups.ordinary[i]))){
     variants=v;variantReason=v.rows?null:'unresolved_catalog_series';
    }else variantReason='variant_counts_do_not_reconcile';
   }catch{variantReason='invalid_variant_census'}
  }
  accounts[id]={snapshot:{total:b.total,counts:b.counts.slice(),storedSeeds:seedBuckets(b,'stored'),plantedSeeds:seedBuckets(b,'planted'),decor:exactDecor(b)},
   ledger:{total:c.total,counts:c.counts.slice(),storedSeeds:seedBuckets(c,'stored'),plantedSeeds:seedBuckets(c,'planted'),
    decor:decor.groups,eventMinimum:lowerBoundSafe&&c.currentEventMinimum?c.currentEventMinimum.slice():null,
    variants,decorReason:decor.reason,variantReason,
    variantObservedThrough:variants?state.ordinaryRelease.observedThrough:null},
   activeOperations:Object.fromEntries(['release','ordinaryRelease','collect','plant','hatch','seedIdentify','seedDecorated'].map(k=>[k,ops.filter(e=>e.kind===k).length])),
   trackedSeedDetails:state.seedDetails[id].filter(x=>x.stage==='stored'||x.stage==='planted').length};
 }
 // Bind inventory-relevant projection and complete ledger history (including undo).
 // Do not hash or expose unrelated scan-manager lease data.
 const binding={baseKey:state.baseKey,revision:state.revision,snapshotAt:at,latestRelevantAt:new Date(latest).toISOString(),
   capacity:data.capacity,seedCapacity:data.seedCapacity};
 const baselineSha256=hash(JSON.stringify({binding,accounts,events}));
 return {...binding,baselineSha256,accounts};
}

function readEvidence(field,id,kind,readArchive,owners){
 assert(obj(field)&&field.reviewed===true&&field.coverage==='complete'&&Array.isArray(field.evidence)&&field.evidence.length>0,'Independent complete manual count required: '+kind);
 const used=new Set();
 for(const e of field.evidence){
  assert(obj(e)&&typeof e.file==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}\.png$/.test(e.file)
   &&digest(e.sha256)&&!used.has(e.sha256),'Invalid or repeated count evidence');
  const raw=readArchive(id,e.file);
  assert(Buffer.isBuffer(raw)&&raw.length>=33&&raw.length<=25*1024*1024
    &&raw.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    &&raw.toString('ascii',12,16)==='IHDR'&&raw.readUInt32BE(16)>0&&raw.readUInt32BE(20)>0
    &&hash(raw)===e.sha256,'Count screenshot changed or invalid');
  const previous=owners.get(e.sha256);
  assert(!previous||previous===id,'Count screenshot reused across accounts');
  owners.set(e.sha256,id);used.add(e.sha256);
 }
 return [...used].sort();
}
function compareNumber(snapshot,ledger,observed){
 return {snapshot,ledger,observed,recordedDelta:delta(snapshot,ledger),observedDelta:delta(snapshot,observed),
   unexplainedDelta:delta(ledger,observed),status:observed===null?'not_reviewed':ledger===null?'baseline_unavailable':observed===ledger?'matches_ledger':'difference'};
}
function compareVector(keys,b,l,o){
 return vec(keys,keys.map((_,i)=>compareNumber(b?.[i]??null,l?.[i]??null,o?.[i]??null)));
}
function compareVariants(before,after){
 if(!before||!after)return null;
 const b=new Map(before.map(v=>[variantKey(v),v.count])),a=new Map(after.map(v=>[variantKey(v),v.count]));
 return [...new Set([...b.keys(),...a.keys()])].sort().flatMap(key=>{
  const old=b.get(key)??0,next=a.get(key)??0;
  return old===next?[]:[{key,ledger:old,observed:next,delta:next-old}];
 });
}
function reviewContext(manual,context){
 if(manual.reviewContextSha256===undefined||manual.reviewContextSha256===null){
  assert(!context,'Unbound unified review context');return null;
 }
 assert(digest(manual.reviewContextSha256)&&context&&Buffer.isBuffer(context)
   &&hash(context)===manual.reviewContextSha256,'Unified review hash mismatch');
 const r=JSON.parse(context.toString('utf8').replace(/^\uFEFF/,''));
 assert(r.schema==='unified-pikmin-review-v1'&&r.source==='archived_review_only'&&r.automaticInventory===false
   &&r.inventoryApplied===0&&r.inventoryDeduplicated===false&&r.uniqueInventoryCount===null
   &&r.releaseEligibleCount===0&&r.liveDeviceValidated===false,'Unsafe unified review context');
 return {sha256:manual.reviewContextSha256,usage:'reference_only_never_counted'};
}

export function reconcileInventory(data,events,manual,{readArchive,context=null}={}){
 const b=comparisonBaseline(data,events);
 assert(manual?.schema==='reviewed-inventory-counts-v1'&&manual.source==='manual_archive_count'
   &&manual.baseKey===b.baseKey&&manual.revision===b.revision&&manual.baselineSha256===b.baselineSha256,'Stale or invalid comparison baseline');
 assert(date(manual.observedAt)&&Date.parse(manual.observedAt)>Date.parse(b.snapshotAt)
   &&Date.parse(manual.observedAt)>=Date.parse(b.latestRelevantAt),'Review predates snapshot or relevant operations');
 assert(exactKeys(manual.accounts,IDS)&&typeof readArchive==='function','Three-account review and local evidence reader required');
 const review=reviewContext(manual,context),owners=new Map(),accounts={};
 for(const id of IDS){
  const m=manual.accounts[id],a=b.accounts[id],s=a.snapshot,l=a.ledger;
  assert(obj(m)&&Object.keys(m).every(k=>FIELDS.includes(k)),'Unknown review field');
  const evidence={},coverage={},obs={};
  for(const k of FIELDS){
   if(m[k]===null||m[k]===undefined){coverage[k]='not_reviewed';continue;}
   evidence[k]=readEvidence(m[k],id,k,readArchive,owners);
   coverage[k]='manual_complete';
   obs[k]=m[k];
  }
  if(obs.roster)checkRoster(obs.roster,b.capacity);
  for(const k of ['storedSeeds','plantedSeeds'])if(obs[k]){
   const x=obs[k];assert(eight(x.normal)&&int(x.gold)&&int(x.large),'Invalid reviewed seed buckets');
   if(k==='storedSeeds')assert(sum(x.normal)+x.gold+x.large<=b.seedCapacity,'Reviewed seeds exceed storage capacity');
  }
  if(obs.decor){
   assert(obs.roster&&GROUPS.every(k=>eight(obs.decor[k]))
      &&obs.roster.counts.every((n,i)=>n===sum(GROUPS.map(k=>obs.decor[k][i]))),'Reviewed decor must reconcile with all roster colors');
  }
  let observedVariants=null;
  if(obs.variants){
   assert(obs.roster,'Exact variants require reviewed roster');
   observedVariants=variantRows(obs.variants.rows,obs.roster.counts,true);
   if(obs.decor)assert(observedVariants.byColor.every((n,i)=>n<=obs.decor.ordinary[i]),'Reviewed variants exceed ordinary group');
  }
  const variantBaseline=l.variants&&date(l.variantObservedThrough)&&Date.parse(manual.observedAt)>=Date.parse(l.variantObservedThrough)?l.variants:null;
  const seedVec=x=>x?[...x.normal,x.gold,x.large]:null,seedKeys=[...COLORS,'gold','large'];
  const roster={total:compareNumber(s.total,l.total,obs.roster?.total??null),
   colors:compareVector(COLORS,s.counts,l.counts,obs.roster?.counts??null),
   capacity:b.capacity,ledgerFree:b.capacity-l.total,observedFree:obs.roster?b.capacity-obs.roster.total:null};
  const seeds={stored:compareVector(seedKeys,s.storedSeeds,l.storedSeeds,seedVec(obs.storedSeeds)),
   planted:compareVector(seedKeys,s.plantedSeeds,l.plantedSeeds,seedVec(obs.plantedSeeds)),
   storedCapacity:b.seedCapacity,ledgerStoredFree:l.storedSeeds?b.seedCapacity-sum(l.storedSeeds):null,
   observedStoredFree:obs.storedSeeds?b.seedCapacity-sum(seedVec(obs.storedSeeds)):null,
   trackedLedgerDetails:a.trackedSeedDetails};
  const decor=Object.fromEntries(GROUPS.map(k=>[k,compareVector(COLORS,s.decor?.[k]??null,l.decor?.[k]??null,obs.decor?.[k]??null)]));
  const eventMinimum=vec(COLORS,COLORS.map((_,i)=>{
   const minimum=l.eventMinimum?.[i]??null,observed=obs.decor?.current[i]??null;
   return {recordedMinimum:minimum,observed,status:minimum===null||observed===null?'not_comparable':observed<minimum?'below_recorded_minimum':'at_or_above_recorded_minimum'};
  }));
  const variants={ordinaryDecorated:compareNumber(null,variantBaseline?.total??null,observedVariants?.total??null),
   byColor:compareVector(COLORS,null,variantBaseline?.byColor??null,observedVariants?.byColor??null),
   distinctHeld:compareNumber(null,variantBaseline?.distinctHeld??null,observedVariants?.distinctHeld??null),
   extraCopiesOfNamedSeries:compareNumber(null,variantBaseline?.extraCopies??null,observedVariants?.extraCopies??null),
   exactSeriesDifferences:compareVariants(variantBaseline?.rows,observedVariants?.rows),
   ledgerReason:variantBaseline?l.variantReason:l.variants?'review_predates_variant_census':l.variantReason};
  const comparisons=[roster.total,...Object.values(roster.colors),...Object.values(seeds.stored),...Object.values(seeds.planted),
    ...Object.values(decor).flatMap(x=>Object.values(x)),variants.ordinaryDecorated,...Object.values(variants.byColor),
    variants.distinctHeld,variants.extraCopiesOfNamedSeries];
  const differences=comparisons.filter(x=>x.status==='difference').length;
  const unavailable=comparisons.filter(x=>x.status==='baseline_unavailable').length;
  const minimumConflicts=Object.values(eventMinimum).filter(x=>x.status==='below_recorded_minimum').length;
  accounts[id]={coverage,evidence,roster,seeds,decor,decorLedgerReason:l.decorReason,eventMinimum,variants,activeOperations:a.activeOperations,
   summary:{reviewedFields:FIELDS.filter(k=>coverage[k]==='manual_complete').length,differenceChecks:differences,
    unavailableBaselineChecks:unavailable,minimumConflicts,exactSeriesChanges:variants.exactSeriesDifferences?.length??null,
    hasDifferences:differences>0||minimumConflicts>0||(variants.exactSeriesDifferences?.length??0)>0}};
 }
 const all=Object.values(accounts),reviewedFields=sum(all.map(a=>a.summary.reviewedFields));
 const hasDifferences=all.some(a=>a.summary.hasDifferences);
 const hasUnavailableBaselines=all.some(a=>a.summary.unavailableBaselineChecks>0||a.coverage.variants==='manual_complete'&&a.variants.exactSeriesDifferences===null);
 const allFieldsReviewed=reviewedFields===IDS.length*FIELDS.length;
 const comparisonStatus=hasDifferences?'differences_detected':!reviewedFields?'not_reviewed':!allFieldsReviewed?'incomplete_review':hasUnavailableBaselines?'baseline_incomplete':'reviewed_quantities_match';
 return {schema:'inventory-reconciliation-v1',source:'manual_archive_count_vs_projected_ledger',
  baseKey:b.baseKey,revision:b.revision,baselineSha256:b.baselineSha256,snapshotAt:b.snapshotAt,
  latestRelevantAt:b.latestRelevantAt,observedAt:manual.observedAt,reviewContext:review,
  automaticInventory:false,inventoryApplied:0,identityVerified:false,releaseEligibleCount:0,
  coverage:{reviewedFields,expectedFields:IDS.length*FIELDS.length,allFieldsReviewed},
  comparisonStatus,hasDifferences,hasUnavailableBaselines,manualReviewRequired:true,
  accounts};
}
