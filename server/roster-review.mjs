import {CATALOG} from '../src/decor-catalog.mjs';
import {difficulty} from '../src/smart-management.mjs';
import {activitySeries} from '../src/activity-series.mjs';
import {groupSpecies} from '../src/roster-review.mjs';
const assert=(ok,message,status=409)=>{if(!ok)throw Object.assign(new Error(message),{status});};
export function normalizeRosterReview(x,state){
 const changes=state.smartChanges[x.account],census=changes.findLast(e=>e.kind==='inventoryReconcile');
 assert(x.confirmed===true&&census&&x.censusId===census.id,'A current verified inventory census is required');
 assert(!changes.some(e=>e.kind==='rosterReview'&&e.censusId===census.id),'Roster review already recorded');
 assert(!changes.slice(changes.indexOf(census)+1).some(e=>!['decorBatch','collect','plant','seedIdentify'].includes(e.kind)),'Roster changed after visual census');
 assert(Array.isArray(x.groups)&&x.groups.length>0&&x.groups.length<=24,'Invalid group review',400);
 const keys=new Set(),counts=state.current.accounts[x.account].counts,baseline=state.current.fullCensus?.accounts?.[x.account];
 const groups=x.groups.map(g=>{
  const sp=groupSpecies(g?.color),id=[g?.kind,g?.category,g?.series,g?.color].join('|');
  assert(sp&&!keys.has(id)&&Number.isInteger(g.count)&&g.count>=0&&g.count<=counts[g.color]&&Number.isInteger(g.expected)&&g.expected>=0&&g.expected!==g.count,'Invalid group count',400);
  assert(Array.isArray(g.evidence)&&g.evidence.length>0&&g.evidence.length<=10&&g.evidence.every(v=>typeof v==='string'&&/^local-[a-f0-9-]{36}$/.test(v)),'Missing visual evidence references',400);
  const series=activitySeries(g.series);
  assert(g.kind==='event'&&(baseline?.eventVariants?.some(v=>v.species===sp&&v.category===g.category&&v.series===g.series)||series?.category===g.category&&series.colors.includes(g.color))||g.kind==='roadsideAggregate'&&g.category==='roadside'&&g.series==='roadsideSticker','Unrecognized reviewed group',400);
  keys.add(id);return {kind:g.kind,color:g.color,category:g.category,series:g.series,count:g.count,expected:g.expected,evidence:[...new Set(g.evidence)]};
 });
 for(let c=0;c<8;c++)assert(groups.filter(g=>g.color===c).reduce((n,g)=>n+g.count,0)<=counts[c],'Reviewed groups exceed live inventory');
 return {account:x.account,kind:'rosterReview',censusId:census.id,observedAt:census.observedAt,groups,summary:'實機飾品組別核對（不變更個體或庫存）'};
}

export function normalizeGoldRosterReview(x,state,now){
 const changes=state.smartChanges[x.account],census=changes.findLast(e=>e.kind==='inventoryReconcile');
 assert(x.confirmed===true&&census&&x.censusId===census.id,'A current verified inventory census is required');
 assert(Array.isArray(x.groups)&&x.groups.length>0&&x.groups.length<=24,'Invalid exact candidate review',400);
 const counts=state.current.accounts[x.account].counts,keys=new Set();
 const groups=x.groups.map(g=>{
  const species=groupSpecies(g?.color),key=[g?.color,g?.category,g?.series].join('|');
  assert(species&&!keys.has(key)&&counts[g.color]>=2&&CATALOG.some(v=>v.kind==='ordinary'&&v.species===species&&v.category===g.category&&v.series===g.series)&&['A','B','C'].includes(difficulty(g.category)),'Invalid exact ordinary group',400);
  assert(g.candidate?.favorite===false&&g.keeper?.favorite===true&&g.candidate.goldStage===1&&Number.isInteger(g.keeper.goldStage)&&g.keeper.goldStage>g.candidate.goldStage&&g.keeper.goldStage<=4,'Protected or ambiguous gold pair',400);
  assert(typeof g.candidate.description==='string'&&g.candidate.description.length>0&&g.candidate.description.length<=160,'Candidate description is required',400);
  assert(Array.isArray(g.evidence)&&new Set(g.evidence).size>=2&&g.evidence.length<=8&&g.evidence.every(v=>typeof v==='string'&&/^local-[a-f0-9-]{36}$/.test(v)),'Missing visual pair and detail evidence',400);
  keys.add(key);
  return {color:g.color,category:g.category,series:g.series,candidate:{favorite:false,goldStage:1,description:g.candidate.description},keeper:{favorite:true,goldStage:g.keeper.goldStage},evidence:[...new Set(g.evidence)]};
 });
 for(let c=0;c<8;c++)assert(groups.filter(g=>g.color===c).length*2<=counts[c],'Reviewed pairs exceed live count');
 return {account:x.account,kind:'goldRosterReview',censusId:census.id,observedAt:now,groups,summary:'實機確認普通重複款候選（不變更庫存）'};
}
