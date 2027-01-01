import {CATALOG} from '../src/decor-catalog.mjs';
import {activitySeries,activityCatalogVersion} from '../src/activity-series.mjs';
import {candidateBlock,collectionAssessment,difficulty} from '../src/smart-management.mjs';

// Per-account policy is stored in Neon, outside immutable census snapshots.
const colors=['red','yellow','blue','purple','white','winged','rock','ice'];
const element=new Set(['red','yellow','blue','white','rock']);
const winter=new Set(['handbell','ornament2025','ballOrnament']);
const pastEvents=new Map([['fifthAnniversaryToyJewelry','五週年玩具飾品'],['fifthAnniversarySnack','五週年零食'],['fourthAnniversaryFlowerBox','四週年花盒'],['thirdAnniversaryCupcake','三週年杯子蛋糕'],['halloweenLight','萬聖節燈飾'],['halloweenStainedGlass','萬聖節彩繪玻璃'],['halloweenTreat','萬聖節糖果']]);
const pastCategories=new Set(['anniversary','halloween']);
const catalog=new Map(CATALOG.filter(v=>v.kind!=='rare').map(v=>[[v.category,v.series,v.species].join('|'),v]));
const key=v=>[v.category,v.series,v.species].join('|');
export function collectionReleasePolicy(data,date){
 const p=data.managementPolicy;
 if(p?.mode!=='element-event-collection'||!Number.isInteger(p.freeTarget)||p.freeTarget<0||p.freeTarget>30||p.elementMinimum!==40)return null;
 return {freeTarget:p.freeTarget,elementMinimum:p.elementMinimum,minimums:Array.isArray(data.targets)&&data.targets.length===8&&data.targets.every(x=>Number.isInteger(x)&&x>=0)?data.targets:undefined,allowPastEvents:typeof p.eventReviewThrough==='string'&&date<='2026-12-31'&&date<=p.eventReviewThrough};
}
export function eventGroupCount(census,changes,color,category,series){
 const species=colors[color],v=census?.eventVariants?.find(v=>v.species===species&&v.category===category&&v.series===series);
 if(!v)return null;
 let n=v.count;
 for(const e of changes){
  if(e.kind==='release'||e.kind==='ordinaryRelease')return null;
  if(e.kind==='hatch'&&e.color===color&&e.eventSeries===series&&activitySeries(e.eventSeries)?.category===category){n++;continue;}
  if(e.kind!=='inventoryRelease'||e.color!==color)continue;
  const d=e.releaseDetail;
  if(d?.kind==='unknown'||(d?.kind==='event'&&(!d.category||!d.series)))return null;
  if(d?.kind==='event'&&d.category===category&&d.series===series)n-=e.quantity;
 }
 return n>=0?n:null;
}
export const pastAllowed=(v,p)=>p?.allowPastEvents&&pastCategories.has(v.category)&&pastEvents.has(v.series)&&!winter.has(v.series);
export function releaseOptions({projection,census,changes,counts,policy}){
 const a=projection.account,uncertain=new Set(a.uncertainSpecies??[]);
 const budgets=Object.fromEntries(colors.map((s,i)=>[s,Math.max(0,counts[i]-Math.max(policy.minimums?.[i]??0,element.has(s)?policy.elementMinimum:0))]));
 const eligible=a.candidates.filter(c=>c.tier==='primary'&&budgets[c.species]>0&&!uncertain.has(c.species)&&!candidateBlock(a,c)&&(
   c.basis==='bare_covered'?difficulty(c.category)!=='S'&&collectionAssessment(projection.families,c.category,c.species).status==='alreadyHeld':pastAllowed(c,policy)&&eventGroupCount(census,changes,colors.indexOf(c.species),c.category,c.series)>1
 ));
 // Keep historical candidate groups out of aggregate recommendations to avoid
 // identifying one physical individual through two different checklist rows.
 const reserved=new Set(a.candidates.filter(c=>c.basis!=='bare_covered').map(key));
 const groups=[];
 // Fresh visual censuses have individually checked friendship evidence.
 // Never fall back to quantity-only release proposals for these accounts.
 if(a.reviewedReleaseOnly)return {eligible,groups,budgets};
 for(const f of projection.families){
  const v=catalog.get(key(f));
  if(!v||v.kind==='weather'||v.kind==='regional'||difficulty(f.category)==='S'||uncertain.has(f.species)||budgets[f.species]<=0||f.ordinary<2)continue;
  groups.push({id:'ordinary:'+key(f),kind:'ordinary',category:f.category,series:f.series,species:f.species,label:v.name,held:f.ordinary,max:f.ordinary-1,rank:element.has(f.species)?3:['roadside','park','water'].includes(f.category)?0:1});
 }
 for(const v of census?.eventVariants??[]){
  if(!pastAllowed(v,policy)||uncertain.has(v.species)||budgets[v.species]<=0||reserved.has(key(v)))continue;
  const n=eventGroupCount(census,changes,colors.indexOf(v.species),v.category,v.series);
  if(n===null||n<2)continue;
  groups.push({id:'event:'+key(v),kind:'event',category:v.category,series:v.series,species:v.species,label:pastEvents.get(v.series),held:n,max:n-1,rank:element.has(v.species)?4:2});
 }
 const speciesRank=s=>['ice','winged','purple','red','yellow','blue','white','rock'].indexOf(s);
 groups.sort((x,y)=>x.rank-y.rank||speciesRank(x.species)-speciesRank(y.species)||y.max-x.max||x.id.localeCompare(y.id));
 return {eligible,groups,budgets};
}
export function allocateReleaseRows(options,limit){
 const rows=[],budget={...options.budgets};
 for(const c of options.eligible){
  if(rows.length>=limit)break;
  if(budget[c.species]<=0)continue;
  rows.push({id:'release:'+c.id,kind:'release',candidate:c,status:'pending',reason:'請在遊戲確認同一個體、低心數及保留者'});
  budget[c.species]--;
 }
 for(const g of options.groups){
  const n=Math.min(g.max,budget[g.species],limit-rows.length);
  for(let i=1;i<=n;i++)rows.push({id:'release-group:'+g.id+':'+i,kind:'releaseGroup',group:g,slot:i,slots:n,status:'pending',reason:'請確認同款、非當期加成、未滿四紅心且無金心；保留至少一隻'});
  budget[g.species]-=n;
  if(rows.length>=limit)break;
 }
 return rows;
}


// A verified group can prove a minimum living count without identifying
// individual bodies. Only known expired series, actual group evidence, and
// the current per-colour floor can authorize this existing checklist path.
export function reviewedEventOptions({changes,counts,policy,date}){
 const budgets=Object.fromEntries(colors.map((s,i)=>[s,Math.max(0,counts[i]-Math.max(policy.minimums?.[i]??0,element.has(s)?policy.elementMinimum:0))]));
 const groups=[];
 if(activityCatalogVersion()<6||!policy.minimums)return {eligible:[],groups,budgets:Object.fromEntries(colors.map(s=>[s,0]))};
 const census=changes.findLast(e=>e.kind==='inventoryReconcile');
 const review=census&&changes.findLast(e=>e.kind==='rosterReview'&&e.censusId===census.id);
 if(!review)return {eligible:[],groups,budgets};
 for(const g of review.groups??[]){
  const s=activitySeries(g.series),species=colors[g.color];
  if(g.kind!=='event'||!s||s.category!==g.category||!s.colors.includes(g.color)||s.end>=date||!species||budgets[species]<=0)continue;
  let n=g.count;
  for(const e of changes.slice(changes.indexOf(review)+1)){
   if(e.kind==='release'||e.kind==='ordinaryRelease'&&(e.color===undefined||e.color===g.color)){n=0;break;}
   if(e.color!==g.color||e.kind!=='inventoryRelease')continue;
   const d=e.releaseDetail;
   if(!d||d.kind==='unknown'||d.kind==='event'&&(!d.category||!d.series)){n=0;break;}
   if(d.kind==='event'&&d.category===g.category&&d.series===g.series)n-=e.quantity;
  }
  if(n<2||n>counts[g.color])continue;
  groups.push({id:'verified-event:'+g.category+'|'+g.series+'|'+species,kind:'event',category:g.category,series:g.series,species,label:s.label,held:n,max:n-1,rank:element.has(species)?4:2,reviewed:true});
 }
 groups.sort((a,b)=>a.rank-b.rank||b.max-a.max||a.id.localeCompare(b.id));
 return {eligible:[],groups,budgets};
}
