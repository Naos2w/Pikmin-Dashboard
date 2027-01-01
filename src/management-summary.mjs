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
export function summarizeAccount({census,counts,items=[],changes=[],now=new Date(),elementMinimum=40,eventTarget=40,collectionKeys}){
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
 const gaps=ordinary.map((n,c)=>n===null?null:Math.max(0,transitionOrdinary[c]-n));
 const remaining=gaps.map((n,c)=>n===null?null:Math.max(0,n-pots[c]));
 const preferred=speciesOrder.filter((_,c)=>remaining[c]>0).sort((a,b)=>Number(elementIndices.includes(speciesOrder.indexOf(b)))-Number(elementIndices.includes(speciesOrder.indexOf(a)))||remaining[speciesOrder.indexOf(b)]-remaining[speciesOrder.indexOf(a)]);
 const reviewed=rosterReview(changes)?.groups.filter(g=>g.kind==='event')??[];
 const active=activeActivitySeries(now);
 const series=active.map(s=>{
  const rows=[...groups.values()].filter(v=>v.category===s.category&&v.series===s.id);
  const n=rows.filter(v=>!seriesUnknown.has(speciesOrder.indexOf(v.species))).reduce((n,v)=>n+Math.max(0,v.count),0)+reviewed.filter(g=>g.category===s.category&&g.series===s.id&&seriesUnknown.has(g.color)).reduce((n,g)=>n+g.count,0);
  const unconfirmed=activityCatalogVersion()>=5&&Array.isArray(collectionKeys)?s.colors.map(c=>speciesOrder[c]).filter(species=>!collectionKeys.includes(key({...s,series:s.id,species}))):null;
  return {id:s.id,label:s.label,end:s.end,count:n,uncertain:s.colors.some(c=>seriesUnknown.has(c)),...(unconfirmed?{catalogTotal:s.colors.length,unconfirmed}: {})};
 });
 const confirmedEvent=sum(series.map(s=>s.count));
 return {counts:[...counts],total:sum(counts),ordinary,gaps,pots,remaining,preferred,elementReady:elementIndices.filter(c=>counts[c]>=elementMinimum).length,elementMinimum,eventTarget,activeSeries:series,activeEventCount:confirmedEvent,activeEventUncertain:series.some(s=>s.uncertain)};
}

