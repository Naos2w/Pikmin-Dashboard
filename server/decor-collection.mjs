import {CATALOG} from '../src/decor-catalog.mjs';
import {activitySeries,knownActivitySeries} from '../src/activity-series.mjs';
const ids=['main','c1','c2'];
const species=['red','yellow','blue','purple','white','winged','rock','ice'];
export const decorKey=v=>[v.category,v.series,v.species].join('|');
export function decorUnlockKeys(e){
 if(e.kind==='decorBatch')return e.keys;
 if(e.kind==='hatch'&&e.eventSeries){const s=activitySeries(e.eventSeries);return s?.colors.includes(e.color)?[decorKey({category:s.category,series:s.id,species:species[e.color]})]:[];}
 if(['hatch','seedDecorated'].includes(e.kind)&&e.decorResult?.status==='decorated')return [decorKey({...e.decorResult,species:species[e.color]})];
 return [];
}
export function collectionCatalog(data,{legacy=false}={}){
 const variants=new Map(CATALOG.map(v=>[decorKey(v),v]));
 // Known activity variants are catalog options, not evidence of ownership.
 if(!legacy)for(const s of knownActivitySeries())for(const color of s.colors){const v={category:s.category,series:s.id,species:species[color],name:s.label,kind:'event'};variants.set(decorKey(v),v); }
 for(const s of data.snapshots)for(const id of ids)for(const v of s.fullCensus?.accounts?.[id]?.eventVariants??[]){
  if(v.count>0&&species.includes(v.species)&&typeof v.category==='string'&&typeof v.series==='string'&&!variants.has(decorKey(v)))variants.set(decorKey(v),{category:v.category,series:v.series,species:v.species,name:v.series,kind:'event'});
 }
 return [...variants.values()];
}
export function collectionProjection(data,events,{legacy=false}={}){
 const catalog=new Set(collectionCatalog(data,{legacy}).map(decorKey));
 const sets=Object.fromEntries(ids.map(id=>[id,new Set()]));
 const add=(id,k)=>{if(sets[id]&&catalog.has(k))sets[id].add(k)};
 for(const s of data.snapshots)for(const id of ids){
  for(const v of s.fullCensus?.accounts?.[id]?.families??[])if(v.ordinary>0)add(id,decorKey(v));
  for(const v of s.fullCensus?.accounts?.[id]?.eventVariants??[])if(v.count>0)add(id,decorKey(v));
 }
 const undone=new Set(events.filter(e=>e.kind==='undo').map(e=>e.targetId));
 for(const e of events){
  if(undone.has(e.id))continue;
  const keys=legacy?(e.kind==='decorBatch'?e.keys:['hatch','seedDecorated'].includes(e.kind)&&e.decorResult?.status==='decorated'?[decorKey({...e.decorResult,species:species[e.color]})]:[]):decorUnlockKeys(e);
  for(const k of keys)add(e.account,k);
 }
 return Object.fromEntries(ids.map(id=>[id,[...sets[id]].sort()]));
}
export function normalizeDecorBatch(x,state){
 const catalog=new Set([...CATALOG,...(state.decorCatalog??[])].map(decorKey));
 if(!Array.isArray(x.keys)||!x.keys.length||x.keys.length>200||x.keys.some(k=>!catalog.has(k)))throw Object.assign(new Error('飾品選擇無效。'),{status:400});
 const held=new Set(state.decorCollection[x.account]);
 const keys=[...new Set(x.keys)].filter(k=>!held.has(k));
 return {account:x.account,kind:'decorBatch',keys,summary:'批次補登飾品 · '+keys.length+' 款'};
}
