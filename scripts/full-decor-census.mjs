/**
 * Roster-first full-decor census planning and supervised aggregation.
 * Local/offline only. The catalog is a coverage registry, NOT a list of
 * current holdings. No device input, release, publication or inventory writes.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CATALOG, CATEGORIES, CATALOG_DATE, CATALOG_UNCERTAINTY } from '../src/decor-catalog.mjs';
import { ACCOUNT_IDS } from '../server/scan-core.mjs';

const SPECIES=['red','yellow','blue','purple','white','winged','rock','ice'];
const key=v=>[v.category,v.series,v.species].join('|');
const catalog=new Map(CATALOG.map(v=>[key(v),v]));
const categories=new Set(CATEGORIES.map(c=>c.id));
const sha256=b=>createHash('sha256').update(b).digest('hex');
const isSha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validInt=x=>Number.isSafeInteger(x)&&x>=0;
const check=(ok,message)=>{if(!ok)throw new Error(message)};
const states=['catalog_exact','catalog_worn_unresolved','event_exact','event_worn_unresolved',
  'uncatalogued_exact','unadorned_reviewed','needs_review'];

export function buildFullDecorPlan({excludeRareTargets=false}={}) {
  const targetCatalog=excludeRareTargets?CATALOG.filter(v=>v.kind!=='rare'):CATALOG;
  const groups=CATEGORIES.map(c=>{
    const rows=targetCatalog.filter(v=>v.category===c.id);
    const scopes=SPECIES.flatMap(species=>{
      const variants=rows.filter(v=>v.species===species);
      return variants.length?[{species,series:variants.map(v=>({id:v.series,kind:v.kind}))}]:[];
    });
    return {category:c.id,name:c.name,variantCount:rows.length,
      seriesCount:new Set(rows.map(v=>v.series)).size,scopes};
  });
  const ordered=[...groups].sort((a,b)=>
    (a.category==='roadside')-(b.category==='roadside')||a.seriesCount-b.seriesCount);
  return {
    schema:'full-decor-census-plan-v1',catalogDate:CATALOG_DATE,catalogUncertainty:CATALOG_UNCERTAINTY,
    rareTargetPolicy:excludeRareTargets?'excluded_as_collection_targets':'included',
    strategy:'roster_first_review_ambiguous_only',
    accounts:ACCOUNT_IDS.map(account=>({
      account,
      roster:{status:'pending',scope:'all_held_including_squad_event_and_unadorned',
        required:['review_top_and_header','review_contiguous_positions','review_bottom_and_header','reconcile_total']},
      categoryCoverage:ordered.map(g=>({...g,status:'not_reviewed',
        action:g.seriesCount===1?'classify_visible_worn_then_review_exceptions':'classify_visible_worn_then_resolve_series'})),
      additionalScopes:[
        {scope:'event',status:'not_reviewed',action:'discover_native_event_series_from_roster'},
        {scope:'uncatalogued',status:'not_reviewed',action:'preserve_unknown_native_categories'},
        {scope:'unadorned',status:'not_reviewed',action:'verify_not_worn_separately'},
        ...(excludeRareTargets?[{scope:'observed_rare',status:'not_reviewed',action:'retain_in_roster_and_record_base_family_without_rare_hunt'}]:[])
      ]
    })),
    totals:{accounts:ACCOUNT_IDS.length,catalogCategories:groups.length,catalogVariants:targetCatalog.length,
      excludedRareTargets:CATALOG.length-targetCatalog.length,
      categoryAccountScopes:groups.length*ACCOUNT_IDS.length,
      optionalColorChecks:groups.reduce((n,g)=>n+g.scopes.length,0)*ACCOUNT_IDS.length,
      singletonCategories:groups.filter(g=>g.seriesCount===1).length},
    inventoryApplied:0,releaseEligibleCount:0
  };
}

/**
 * A reviewer assigns temporary ordinal slots only after checking roster
 * continuity; these are not game IDs. A screenshot can support many cards,
 * but one card locator must not support two slots. A partial observation
 * never establishes absence or an exact total for a variant.
 */
export function summarizeReviewedRoster(input,readEvidence) {
  check(input?.schema==='full-decor-roster-review-v1'&&ACCOUNT_IDS.includes(input.account),
    'Invalid review account/schema');
  check(typeof input.sessionId==='string'&&input.sessionId.length>0&&
    typeof input.observedAt==='string'&&Number.isFinite(Date.parse(input.observedAt)),'Invalid session/time');
  check(validInt(input.headerStart)&&input.headerStart<=1000,'Invalid start total');
  check(input.headerEnd===null||validInt(input.headerEnd),'Invalid end total');
  check(Array.isArray(input.evidence)&&Array.isArray(input.slots),'Missing evidence/slots');
  check(typeof readEvidence==='function','Evidence reader required');
  const frames=new Map(), hashes=new Set();
  for(const e of input.evidence) {
    check(typeof e.id==='string'&&e.id.length>0&&!frames.has(e.id)&&e.account===input.account&&
      typeof e.file==='string'&&basename(e.file)===e.file&&e.file.endsWith('.png')&&
      isSha(e.sha256)&&!hashes.has(e.sha256),'Duplicate or invalid frame');
    const raw=readEvidence(e.file);
    check(raw&&sha256(raw)===e.sha256,'Screenshot digest mismatch');
    frames.set(e.id,e);hashes.add(e.sha256);
  }
  check(frames.has(input.startEvidenceId),'Missing start header evidence');
  if(input.headerEnd!==null)check(frames.has(input.endEvidenceId),'Missing end header evidence');
  const ordinals=new Set(),locators=new Set(),rows=[],exact=new Map(),event=new Map(),other=new Map();
  const stateCounts=Object.fromEntries(states.map(s=>[s,0]));
  const tally=(map,k,v)=>{let a=map.get(k);if(!a){a={...v,count:0};map.set(k,a)}a.count++};
  for(const s of input.slots) {
    check(validInt(s.ordinal)&&s.ordinal>=1&&s.ordinal<=input.headerStart&&!ordinals.has(s.ordinal),
      'Duplicate/out-of-range ordinal');
    check(frames.has(s.evidenceId)&&typeof s.locator==='string'&&s.locator.length>0,
      'Missing card evidence');
    const loc=s.evidenceId+'|'+s.locator;
    check(!locators.has(loc),'Card locator reused');
    check(s.reviewed===true&&states.includes(s.state)&&
      (s.species===null||SPECIES.includes(s.species)),'Unreviewed/invalid observation');
    check(typeof s.reason==='string'&&s.reason.length>0,'Review reason required');
    if(s.state==='catalog_exact'){
      check(s.species&&catalog.has(key(s)),'Exact variant outside current catalog');
      tally(exact,key(s),catalog.get(key(s)));
    }else if(s.state==='catalog_worn_unresolved'){
      check(categories.has(s.category)&&s.series===null,'Unresolved catalog scope invalid');
    }else if(s.state==='event_exact'||s.state==='uncatalogued_exact'){
      check(s.species&&typeof s.category==='string'&&s.category&&typeof s.series==='string'&&s.series,
        'Exact noncatalog classification requires a reviewed native series');
      const k=key(s);check(!catalog.has(k),'Known catalog entry must not be counted twice');
      tally(s.state==='event_exact'?event:other,k,{category:s.category,series:s.series,species:s.species});
    }else {
      check(s.series===null,'Unresolved/bare observations must not claim a series');
    }
    if(s.state==='unadorned_reviewed')check(s.species!==null,'Unadorned species not reviewed');
    ordinals.add(s.ordinal);locators.add(loc);stateCounts[s.state]++;
    rows.push({...s});
  }
  rows.sort((a,b)=>a.ordinal-b.ordinal);
  const contiguous=rows.every((r,i)=>r.ordinal===i+1);
  const coverageComplete=input.manualTopReviewed===true&&input.manualEndReviewed===true&&
    input.manualContinuityReviewed===true&&input.headerEnd===input.headerStart&&
    input.endEvidenceId!==input.startEvidenceId&&contiguous&&rows.length===input.headerStart;
  const unresolved=stateCounts.catalog_worn_unresolved+stateCounts.event_worn_unresolved+stateCounts.needs_review;
  const censusComplete=coverageComplete&&unresolved===0;
  const catalogAbsenceSupported=coverageComplete&&stateCounts.catalog_worn_unresolved===0&&stateCounts.needs_review===0;
  const catalogVariants=CATALOG.map(v=>{
    const count=exact.get(key(v))?.count??0;
    return {...v,observedCount:count,finalCount:catalogAbsenceSupported?count:null,
      status:count>0?(catalogAbsenceSupported?'held':'observed_held'):(catalogAbsenceSupported?'not_currently_held':'not_verified')};
  });
  return {
    schema:'full-decor-roster-summary-v1',account:input.account,sessionId:input.sessionId,observedAt:input.observedAt,
    headerStart:input.headerStart,headerEnd:input.headerEnd,reviewedSlots:rows.length,
    unreviewedSlots:input.headerStart-rows.length,coverageComplete,censusComplete,catalogAbsenceSupported,
    stateCounts,unresolvedReviewedSlots:unresolved,
    exactCatalogHeld:exact.size,exactCatalogIndividuals:stateCounts.catalog_exact,
    catalogVariants,exactEventVariants:[...event.values()],exactUncataloguedVariants:[...other.values()],
    categoryReviewQueue:rows.filter(s=>['catalog_worn_unresolved','event_worn_unresolved','needs_review'].includes(s.state)),
    duplicateCandidates:[...exact.values(),...event.values(),...other.values()].filter(v=>v.count>1)
      .map(v=>({...v,extraObserved:v.count-1,releaseEligible:false})),
    inventoryApplied:0,releaseEligibleCount:0,persistentIdentityVerified:false,manualVisualReview:true,
    collectionUnlockStatus:'not_inferred_from_current_holdings'
  };
}

/**
 * Ordinary-focused view: rare designs are not collection targets. A visually
 * reviewed base family is not proof that its individual is the ordinary
 * design. Keep exact observations, family-only counts and rare counts apart.
 */
export function summarizeOrdinaryFocusedRoster(input,readEvidence){
  const base=summarizeReviewedRoster(input,readEvidence);
  const targets=CATALOG.filter(v=>v.kind!=='rare');
  const byOrdinal=new Map(input.slots.map(s=>[s.ordinal,s]));
  const reviews=new Map();
  check(Array.isArray(input.baseFamilyReviews??[]),'Invalid base family reviews');
  for(const a of input.baseFamilyReviews??[]){
    const s=byOrdinal.get(a.ordinal);
    check(s&&s.state==='catalog_worn_unresolved'&&!reviews.has(a.ordinal)&&
      a.reviewed===true&&a.evidenceId===s.evidenceId&&a.locator===s.locator&&
      typeof a.reason==='string'&&a.reason.length>0,'Invalid family review binding');
    const v=catalog.get(key({...s,series:a.series}));
    check(v&&v.kind!=='rare','Unknown or rare family target');
    reviews.set(a.ordinal,{...a,category:s.category,species:s.species});
  }
  const counts=new Map(targets.map(v=>[key(v),{
    ...v,confirmedNonRareCount:0,confirmedRareCount:0,familyOnlyCount:0
  }]));
  const rareOutsideFamily=[];
  const queue=[];
  let exactRareIndividuals=0;
  for(const s of input.slots){
    if(s.state==='catalog_exact'){
      const v=catalog.get(key(s));
      if(v.kind==='rare'){
        exactRareIndividuals++;
        const target=counts.get(key({...v,series:v.series.replace(/Rare$/,'')}));
        if(target)target.confirmedRareCount++;
        else rareOutsideFamily.push({ordinal:s.ordinal,category:s.category,series:s.series,species:s.species});
      }else counts.get(key(s)).confirmedNonRareCount++;
    }else if(s.state==='catalog_worn_unresolved'){
      const a=reviews.get(s.ordinal);
      if(a)counts.get(key(a)).familyOnlyCount++;
      else queue.push({...s,reason:s.reason});
    }else if(s.state==='needs_review'||s.state==='event_worn_unresolved')queue.push(s);
  }
  // Incomplete roster or unknown worn/category state prevents absence claims.
  const familyCoverageComplete=base.coverageComplete&&
    !queue.some(s=>s.state==='catalog_worn_unresolved'||s.state==='needs_review');
  const families=[...counts.values()].map(v=>{
    const observed=v.confirmedNonRareCount+v.confirmedRareCount+v.familyOnlyCount;
    return {...v,observedFamilyCount:observed,finalFamilyCount:familyCoverageComplete?observed:null,
      finalNonRareCount:familyCoverageComplete&&v.familyOnlyCount===0?v.confirmedNonRareCount:null,
      status:observed?'observed_family':familyCoverageComplete?'not_currently_held':'not_verified'};
  });
  return {...base,schema:'ordinary-focused-decor-roster-summary-v1',
    rareTargetPolicy:'excluded_as_collection_targets',targetVariants:targets.length,
    excludedRareTargets:CATALOG.length-targets.length,familyCoverageComplete,
    ordinaryFocusedCensusComplete:familyCoverageComplete&&queue.length===0,
    familyOnlyIndividuals:reviews.size,exactRareIndividuals,rareOutsideFamily,
    classifiedFamilyIndividuals:families.reduce((n,v)=>n+v.observedFamilyCount,0),
    distinctObservedFamilies:families.filter(v=>v.observedFamilyCount>0).length,
    remainingReviewCount:queue.length,remainingReviewQueue:queue,
    baseFamilyReviews:[...reviews.values()],ordinaryTargetFamilies:families,
    familyDuplicateCandidates:families.filter(v=>v.observedFamilyCount>1).map(v=>({
      category:v.category,series:v.series,species:v.species,
      observedFamilyCount:v.observedFamilyCount,confirmedNonRareCount:v.confirmedNonRareCount,
      confirmedRareCount:v.confirmedRareCount,familyOnlyCount:v.familyOnlyCount,
      exactDuplicateUnverified:v.familyOnlyCount>0||v.confirmedRareCount>0,releaseEligible:false
    }))
  };
}

if(import.meta.url===pathToFileURL(resolve(process.argv[1]??'')).href){
  const [mode,...args]=process.argv.slice(2);
  let report,out;
  if(['plan','plan-ordinary'].includes(mode)&&args.length===1){
    report=buildFullDecorPlan({excludeRareTargets:mode==='plan-ordinary'});out=args[0];
  }else if(['review','review-ordinary'].includes(mode)&&args.length===3){
    const [input,evidenceRoot,output]=args;
    const summarize=mode==='review-ordinary'?summarizeOrdinaryFocusedRoster:summarizeReviewedRoster;
    report=summarize(JSON.parse(readFileSync(input,'utf8').replace(/^\uFEFF/,'')),
      file=>readFileSync(resolve(evidenceRoot,file)));out=output;
  }else throw Error('Usage: node scripts/full-decor-census.mjs plan|plan-ordinary NEW_REPORT.json | review|review-ordinary REVIEW.json EVIDENCE_DIR NEW_REPORT.json');
  writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  const {schema,totals,account,reviewedSlots,unreviewedSlots,stateCounts,coverageComplete,censusComplete}=report;
  console.log(JSON.stringify({schema,totals,account,reviewedSlots,unreviewedSlots,stateCounts,coverageComplete,censusComplete,inventoryApplied:0}));
}
