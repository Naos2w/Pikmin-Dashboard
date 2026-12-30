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
 if(!legacy){
  for(const s of knownActivitySeries())for(const color of s.colors){const v={category:s.category,series:s.id,species:species[color],name:s.label,kind:'event'};variants.set(decorKey(v),v); }
  // Seven slots independently visible in the game's historical collection (2026-12-30).
  // Retired series is not a current activity or a proof of ownership.
  for(const color of species.slice(0,7)){const v={category:'anniversary',series:'thirdAnniversaryCupcake',species:color,name:'三週年紀念杯子蛋糕',kind:'event'};variants.set(decorKey(v),v);}
 }
 for(const s of data.snapshots)for(const id of ids)for(const v of s.fullCensus?.accounts?.[id]?.eventVariants??[]){
  if(v.count>0&&species.includes(v.species)&&typeof v.category==='string'&&typeof v.series==='string'&&!variants.has(decorKey(v)))variants.set(decorKey(v),{category:v.category,series:v.series,species:v.species,name:v.series,kind:'event'});
 }
 return [...variants.values()];
}
export function collectionProjection(data,events,{legacy=false}={}){
 const catalog=new Set(collectionCatalog(data,{legacy}).map(decorKey));
 const sets=Object.fromEntries(ids.map(id=>[id,new Set()]));
 const snapshotEvidence=Object.fromEntries(ids.map(id=>[id,new Map()]));
 const add=(id,k)=>{if(sets[id]&&catalog.has(k))sets[id].add(k)};
 const addSnapshot=(id,k,s)=>{add(id,k);const at=Date.parse(s.at??s.date);if(Number.isFinite(at))snapshotEvidence[id].set(k,Math.max(at,snapshotEvidence[id].get(k)??-Infinity));};
 for(const s of data.snapshots)for(const id of ids){
  for(const v of s.fullCensus?.accounts?.[id]?.families??[])if(v.ordinary>0)addSnapshot(id,decorKey(v),s);
  for(const v of s.fullCensus?.accounts?.[id]?.eventVariants??[])if(v.count>0)addSnapshot(id,decorKey(v),s);
 }
 const undone=new Set(events.filter(e=>e.kind==='undo').map(e=>e.targetId));
 for(const e of events){
  if(undone.has(e.id))continue;
  const keys=legacy?(e.kind==='decorBatch'?e.keys:['hatch','seedDecorated'].includes(e.kind)&&e.decorResult?.status==='decorated'?[decorKey({...e.decorResult,species:species[e.color]})]:[]):decorUnlockKeys(e);
  for(const k of keys)add(e.account,k);
  // An audited correction supersedes older erroneous evidence, never a newer verified census.
  if(e.kind==='decorBatch'&&Array.isArray(e.corrections)&&sets[e.account])for(const c of e.corrections){
   if((snapshotEvidence[e.account].get(c.key)??-Infinity)<=Date.parse(e.at))sets[e.account].delete(c.key);
  }
 }
 return Object.fromEntries(ids.map(id=>[id,[...sets[id]].sort()]));
}
export function normalizeDecorBatch(x,state){
 const catalog=new Set([...CATALOG,...(state.decorCatalog??[])].map(decorKey));
 const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
 const corrections=x.corrections??[];
 if(!Array.isArray(x.keys)||!Array.isArray(corrections)||!x.keys.length&&!corrections.length||x.keys.length+corrections.length>200||x.keys.some(k=>!catalog.has(k)))fail('飾品選擇無效。');
 const held=new Set(state.decorCollection[x.account]);
 const keys=[...new Set(x.keys)].filter(k=>!held.has(k));
 if(corrections.length){
  if(x.confirmedCorrection!==true||corrections.some(c=>!c||!catalog.has(c.key)||x.keys.includes(c.key)||typeof c.evidence!=='string'||!c.evidence.trim()||c.evidence.length>240)||new Set(corrections.map(c=>c.key)).size!==corrections.length)fail('歷史訂正須明確確認及提供盤點證據。');
  if(corrections.some(c=>!held.has(c.key)))fail('訂正的歷史飾品已變更，請重新核對。',409);
 }
 return {account:x.account,kind:'decorBatch',keys,...(corrections.length?{corrections:corrections.map(c=>({key:c.key,evidence:c.evidence.trim()}))}:{}),summary:'批次補登飾品 · '+keys.length+' 款'+(corrections.length?'；歷史訂正 · '+corrections.length+' 款':'')};
}
