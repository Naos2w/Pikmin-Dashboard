import {rosterReview} from './roster-review.mjs';
import {activitySeries,activitySeriesForLabel,activeActivitySeries,activityCatalogVersion} from './activity-series.mjs';
export const speciesOrder=['red','yellow','blue','purple','white','winged','rock','ice'];
// The original transition targets are reference targets for NON-event individuals.
export const transitionOrdinary=[30,30,30,20,30,15,30,15];
export const elementIndices=[0,1,2,4,6];
const key=v=>[v.category,v.series,v.species].join('|');
const validColor=n=>Number.isInteger(n)&&n>=0&&n<8;
const nonnegative=n=>Number.isInteger(n)&&n>=0;
const sum=a=>a.reduce((n,v)=>n+v,0);

// A partial visual reconciliation proves totals, not every decor identity.
// Keep older group sizes as reference only; independently verified minima
// survive later *known* operations, and never become automatic release rows.
const historicalLabels={fifthAnniversaryToyJewelry:'五週年玩具飾品',fifthAnniversarySnack:'五週年零食',fourthAnniversaryFlowerBox:'四週年紀念花盒',thirdAnniversaryCupcake:'三週年杯子蛋糕',halloweenLight:'萬聖節燈飾',halloweenStainedGlass:'萬聖節彩繪玻璃',halloweenTreat:'萬聖節糖果',mooncake:'月餅',wurst:'香腸',photoButtonBadge:'照片鈕扣徽章',pacifier:'奶嘴',superMarioKeychain:'超級瑪利歐鑰匙圈'};
function transitionEvidence({census,counts,items,changes,now,ordinary,elementMinimum,minimums,active,collectionKeys}){
 const reference=new Map(),verified=new Map(),ordinaryMin=Array(8).fill(0);
 const linked=new Map(items.map(i=>[i.id,i]));
 const currentIds=new Set(active.map(s=>s.id)),history=new Set(collectionKeys??[]);
 const group=(category,series,color)=>({category,series,species:speciesOrder[color]});
 const valid=g=>g.category&&g.series&&speciesOrder.includes(g.species);
 const bump=(map,g,n)=>{if(!valid(g))return;const k=key(g),old=map.get(k);map.set(k,{...g,count:Math.max(0,(old?.count??0)+n)});};
 const set=(map,g,n)=>{if(valid(g)&&nonnegative(n))map.set(key(g),{...g,count:n});};
 const clearColor=c=>{for(const [k,v] of verified)if(c===null||v.species===speciesOrder[c])verified.delete(k);if(c===null)ordinaryMin.fill(0);else ordinaryMin[c]=0;};
 for(const v of census?.eventVariants??[])if(valid(v)&&nonnegative(v.count)){set(reference,v,v.count);set(verified,v,v.count);}
 let reconcileId=null,reviewSeen=false;
 for(const e of changes){
  if(e.kind==='inventoryReconcile'){reconcileId=e.id;reviewSeen=false;clearColor(null);continue;}
  if(e.kind==='rosterReview'&&reconcileId&&e.censusId===reconcileId&&!reviewSeen){
   reviewSeen=true;
   for(const g of e.groups??[]){
    if(!validColor(g.color)||!nonnegative(g.count))continue;
    if(g.kind==='event'){const v=group(g.category,g.series,g.color);set(reference,v,g.count);set(verified,v,g.count);}
    else if(g.kind==='roadsideAggregate')ordinaryMin[g.color]=Math.max(ordinaryMin[g.color],g.count);
   }
   continue;
  }
  if(e.kind==='release'){clearColor(null);continue;}
  if(!validColor(e.color))continue;
  const c=e.color,d=e.releaseDetail;
  if(e.kind==='hatch'){
   const detail=linked.get(e.seedId)?.detail;
   const known=activitySeries(e.eventSeries)??activitySeriesForLabel(detail?.series);
   if(known?.colors.includes(c)&&(e.currentEvent||e.eventSeries||detail?.category==='event')){
    const v=group(known.category,known.id,c);bump(reference,v,1);bump(verified,v,1);
   }else if(!e.currentEvent&&!e.eventSeries&&(detail?.category&& !['event','other'].includes(detail.category)||['decorated','unadorned'].includes(e.decorResult?.status)))ordinaryMin[c]++;
  }else if(e.kind==='inventoryRelease'){
   if(d?.kind==='event'&&d.category&&d.series){const v=group(d.category,d.series,c);bump(reference,v,-e.quantity);bump(verified,v,-e.quantity);}
   else if(d?.kind==='event'){for(const [k,v] of verified)if(v.species===speciesOrder[c])verified.delete(k);}
   else if(['ordinary','unadorned'].includes(d?.kind))ordinaryMin[c]=Math.max(0,ordinaryMin[c]-e.quantity);
   else clearColor(c);
  }else if(e.kind==='ordinaryRelease')ordinaryMin[c]=Math.max(0,ordinaryMin[c]-1);
 }
 for(let c=0;c<8;c++){const n=[...verified.values()].filter(v=>v.species===speciesOrder[c]).reduce((n,v)=>n+v.count,0);if(n+ordinaryMin[c]>counts[c])clearColor(c);}
 const bounds=counts.map((total,c)=>{
  const eventMin=[...verified.values()].filter(v=>v.species===speciesOrder[c]).reduce((n,v)=>n+v.count,0);
  const lo=ordinaryMin[c],hi=total-eventMin;
  if(ordinary[c]!==null)return {min:ordinary[c],max:ordinary[c]};
  return lo<=hi&&lo>=0&&hi<=total?{min:lo,max:hi}:{min:0,max:total};
 });
 // A group's historical quantity is not current inventory. Show both the
 // prior reference and any independently supported lower bound, never count
 // either as an automatically identified safe individual.
 const rows=[...new Set([...reference.keys(),...verified.keys()])].map(k=>{
  const v=reference.get(k)??verified.get(k),color=speciesOrder.indexOf(v.species),confirmed=verified.get(k)?.count??0;
  const n=reference.get(k)?.count??0,activeNow=currentIds.has(v.series);
  const minimum=Math.max(minimums?.[color]??0,elementIndices.includes(color)?elementMinimum:0,transitionOrdinary[color]);
  const label=activitySeries(v.series)?.label??historicalLabels[v.series]??v.series;
  const known=activitySeries(v.series);
  const date=new Date(new Date(now).getTime()+8*3600000).toISOString().slice(0,10);
  const expired=!!known&&known.end<date;
  const max=activeNow?0:Math.max(0,Math.min(Math.max(n,confirmed)-1,counts[color]-minimum));
  return {id:k,category:v.category,series:v.series,species:v.species,label,reference:n,confirmed,active:activeNow,expired,reviewMax:max,collected:history.has(k)};
 }).filter(r=>r.reference>0||r.confirmed>0);
 const historyRows=rows.filter(r=>!r.active).sort((a,b)=>Number(b.confirmed>=2)-Number(a.confirmed>=2)||Number(b.expired)-Number(a.expired)||b.reviewMax-a.reviewMax||b.confirmed-a.confirmed||b.reference-a.reference||a.id.localeCompare(b.id));
 const activeRows=rows.filter(r=>r.active&&r.confirmed>0);
 return {bounds,history:historyRows,activeGroups:activeRows};
}

export function summarizeAccount({census,counts,items=[],changes=[],now=new Date(),elementMinimum=40,eventTarget=40,collectionKeys,minimums}){
 if(!Array.isArray(counts)||counts.length!==8||!counts.every(nonnegative))return null;
 const events=Array(8).fill(0),unknown=new Set(),seriesUnknown=new Set(),groups=new Map();
 const baseline=Array.isArray(census?.eventVariants)&&census.eventVariants.every(v=>speciesOrder.includes(v.species)&&typeof v.category==='string'&&typeof v.series==='string'&&nonnegative(v.count));
 const linked=new Map(items.map(i=>[i.id,i]));
 if(baseline)for(const v of census.eventVariants){
  const c=speciesOrder.indexOf(v.species);events[c]+=v.count;
  groups.set(key(v),{...v});
 }else for(let c=0;c<8;c++){unknown.add(c);seriesUnknown.add(c)}
 const add=(v,n)=>{
  const k=key(v),row=groups.get(k)??{...v,count:0};row.count+=n;groups.set(k,row);
  if(row.count<0){unknown.add(speciesOrder.indexOf(v.species));seriesUnknown.add(speciesOrder.indexOf(v.species));}
 };
 for(const e of changes){
  if(e.kind==='inventoryReconcile'){for(let c=0;c<8;c++){unknown.add(c);seriesUnknown.add(c)}continue;}
  if(e.kind==='release'){for(let c=0;c<8;c++){unknown.add(c);seriesUnknown.add(c)}continue;}
  if(!validColor(e.color))continue;
  const c=e.color,s=speciesOrder[c];
  if(e.kind==='hatch'){
   const i=linked.get(e.seedId),detail=i?.detail;
   if(e.currentEvent||e.eventSeries||detail?.category==='event'){
    events[c]++;
    const known=activitySeries(e.eventSeries)??activitySeriesForLabel(detail?.series);
    if(known&&known.colors.includes(c))add({category:known.category,series:known.id,species:s},1);
    else seriesUnknown.add(c);
   }else if(!detail||detail.category==='other'){
    if(!['decorated','unadorned'].includes(e.decorResult?.status))unknown.add(c);
   }
  }else if(e.kind==='inventoryRelease'){
   const d=e.releaseDetail;
   if(d?.kind==='event'){
    events[c]-=e.quantity;
    if(d.category&&d.series)add({category:d.category,series:d.series,species:s},-e.quantity);
    else seriesUnknown.add(c);
   }else if(d?.kind==='unknown'||!d){unknown.add(c);seriesUnknown.add(c);}
  }
 }
 const ordinary=counts.map((n,c)=>unknown.has(c)||events[c]<0||events[c]>n?null:n-events[c]);
 // A negative, unknown or ambiguous series/color cannot be reported as exact.
 for(let c=0;c<8;c++)if(ordinary[c]===null)seriesUnknown.add(c);
 const stored=items.filter(i=>i.stage==='stored'||i.stage==='planted');
 const pots=Array(8).fill(0);
 for(const i of stored){const c=i.color??i.detail?.knownColor;if(i.detail?.category&&i.detail.category!=='event'&&i.detail.category!=='other'&&validColor(c))pots[c]++;}
 const active=activeActivitySeries(now);
 const transition=activityCatalogVersion()>=5?transitionEvidence({census,counts,items,changes,now,ordinary,elementMinimum,minimums,active,collectionKeys}):null;
 if(transition)for(let c=0;c<8;c++){const b=transition.bounds[c];if(ordinary[c]===null&&b.min===b.max)ordinary[c]=b.min;}
 const gaps=ordinary.map((n,c)=>n===null?(transition&&transition.bounds[c].max<transitionOrdinary[c]?transitionOrdinary[c]-transition.bounds[c].max:null):Math.max(0,transitionOrdinary[c]-n));
 const remaining=gaps.map((n,c)=>n===null?null:Math.max(0,n-pots[c]));
 const preferred=speciesOrder.filter((_,c)=>remaining[c]>0).sort((a,b)=>Number(elementIndices.includes(speciesOrder.indexOf(b)))-Number(elementIndices.includes(speciesOrder.indexOf(a)))||remaining[speciesOrder.indexOf(b)]-remaining[speciesOrder.indexOf(a)]);
 const reviewed=rosterReview(changes)?.groups.filter(g=>g.kind==='event')??[];
 const series=active.map(s=>{
  const rows=[...groups.values()].filter(v=>v.category===s.category&&v.series===s.id);
  const n=rows.filter(v=>!seriesUnknown.has(speciesOrder.indexOf(v.species))).reduce((n,v)=>n+Math.max(0,v.count),0)+reviewed.filter(g=>g.category===s.category&&g.series===s.id&&seriesUnknown.has(g.color)).reduce((n,g)=>n+g.count,0);
  const unconfirmed=activityCatalogVersion()>=5&&Array.isArray(collectionKeys)?s.colors.map(c=>speciesOrder[c]).filter(species=>!collectionKeys.includes(key({...s,series:s.id,species}))):null;
  const verifiedCount=transition?transition.activeGroups.filter(g=>g.series===s.id&&g.category===s.category).reduce((n,g)=>n+g.confirmed,0):n;
  return {id:s.id,label:s.label,end:s.end,count:transition?Math.max(n,verifiedCount):n,uncertain:s.colors.some(c=>seriesUnknown.has(c)),...(unconfirmed?{catalogTotal:s.colors.length,unconfirmed}: {})};
 });
 const confirmedEvent=sum(series.map(s=>s.count));
 return {counts:[...counts],total:sum(counts),ordinary,gaps,pots,remaining,preferred,elementReady:elementIndices.filter(c=>counts[c]>=elementMinimum).length,elementMinimum,eventTarget,activeSeries:series,activeEventCount:confirmedEvent,activeEventUncertain:series.some(s=>s.uncertain),...(transition?{transition}:{})};
}

