import {createHash} from 'node:crypto';
import {isCatalogVariant} from '../src/decor-catalog.mjs';
const accounts=['main','c1','c2'];
const species=['red','yellow','blue','purple','white','winged','rock','ice'];
const colorNames=['紅色','黃色','藍色','紫色','白色','羽翅','岩石','冰凍'];
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,32);
const isInt=n=>Number.isInteger(n)&&n>=0;
const sum=a=>a.reduce((n,x)=>n+x,0);
const key=v=>[v.category,v.series,v.species].join('|');
const fail=(message,status=409)=>{throw Object.assign(new Error(message),{status})};
const identity=p=>[p?.name,p?.discovered,p?.steps];
const person=p=>p&&typeof p.name==='string'&&p.name.length>0&&typeof p.discovered==='string'&&isInt(p.steps)&&typeof p.evidence==='string'&&p.evidence.length>0&&typeof p.favorite==='boolean'&&typeof p.addToSquadEnabled==='boolean';
function totals(census){
 const all=accounts.map(id=>census.accounts[id]);
 return {rosterTotal:sum(all.map(a=>a.rosterTotal)),ordinaryDecorated:sum(all.map(a=>a.ordinaryDecorated)),distinctHeldSum:sum(all.map(a=>a.distinctHeld)),duplicates:sum(all.map(a=>a.duplicates)),nonfavoriteCandidates:sum(all.map(a=>a.nonfavoriteCandidates)),protectedDuplicates:sum(all.map(a=>a.favoriteOrProtectedDuplicates)),otherOrUnadorned:sum(all.map(a=>a.otherOrUnadorned))};
}
function recalc(a){
 const categorySummary=Object.create(null);
 for(const v of a.variants){
  const c=categorySummary[v.category]??={count:0,unique:0,duplicates:0,nonfavoriteCandidates:0};
  c.count+=v.count;c.unique+=Number(v.count>0);c.duplicates+=v.extra;c.nonfavoriteCandidates+=v.nonfavoriteExtra;
 }
 a.ordinaryDecorated=sum(a.variants.map(v=>v.count));
 a.distinctHeld=a.variants.filter(v=>v.count>0).length;
 a.duplicates=sum(a.variants.map(v=>v.extra));
 a.nonfavoriteCandidates=sum(a.variants.map(v=>v.nonfavoriteExtra));
 a.favoriteOrProtectedDuplicates=a.duplicates-a.nonfavoriteCandidates;
 a.otherOrUnadorned=a.rosterTotal-a.ordinaryDecorated;
 a.categorySummary=categorySummary;
}
function valid(a){
 if(!a||!isInt(a.rosterTotal)||!Array.isArray(a.variants)||a.variants.some(v=>!v||typeof v!=='object')||new Set(a.variants.map(key)).size!==a.variants.length)return false;
 if(a.variants.some(v=>!species.includes(v.species)||typeof v.category!=='string'||typeof v.series!=='string'||!isInt(v.count)||v.extra!==Math.max(0,v.count-1)||!isInt(v.nonfavoriteExtra)||v.nonfavoriteExtra>v.extra||(v.protectedOrFavorite!==null&&(!isInt(v.protectedOrFavorite)||v.protectedOrFavorite>v.count))))return false;
 const clone=structuredClone(a);recalc(clone);
 return clone.otherOrUnadorned>=0&&['ordinaryDecorated','distinctHeld','duplicates','nonfavoriteCandidates','favoriteOrProtectedDuplicates','otherOrUnadorned'].every(k=>clone[k]===a[k]);
}
// Derive an immutable supplementary release ledger from the verified audit, not legacy array indices.
export function ordinaryReleaseState(d,events,current,baseKey){
 const census=d.lastAttempt?.ordinaryVariantCensus,review=d.lastAttempt?.ordinaryReleaseReview,live=review?.priorityLiveVerification;
 const rev=Number(review?.cloudBaseRevision);
 if(census?.schema!=='ordinary-decor-census-v1'||!Number.isFinite(Date.parse(census.observedThrough))||!Number.isFinite(Date.parse(live?.observedThrough))||!isInt(rev)||rev>events.length||!Array.isArray(live?.groups)||Date.parse(current.at||current.date)>Date.parse(census.observedThrough))return null;
 if(!accounts.every(id=>valid(census.accounts?.[id])&&Array.isArray(review.accounts?.[id]?.candidates)&&review.accounts[id].candidates.length===census.accounts[id].nonfavoriteCandidates))return null;
 if(Object.entries(totals(census)).some(([k,v])=>census.totals?.[k]!==v))return null;
 const auditId=hash([baseKey,census.observedThrough,live.observedThrough,rev]);
 const candidates=[],groups=new Set(),identities=new Set();
 for(const g of live.groups){
  if(!g||!accounts.includes(g.account)||!species.includes(g.species)||!person(g.keeper)||!Array.isArray(g.candidates)||g.candidates.length===0)return null;
  const a=census.accounts[g.account];
  const matched=a.variants.filter(v=>v.species===g.species&&v.series===g.variant&&v.nonfavoriteExtra>0);
  if(matched.length!==1)return null;
  const v=matched[0],groupKey=g.account+'|'+key(v);
  if(groups.has(groupKey)||!isInt(v.protectedOrFavorite)||g.candidates.length>v.nonfavoriteExtra||g.candidates.length>v.count-Math.max(1,v.protectedOrFavorite))return null;
  groups.add(groupKey);
  const archived=review.accounts[g.account].candidates.filter(c=>c&&c.stageOneShortlist&&key(c)===key(v));
  if(archived.length!==g.candidates.length)return null;
  for(const c of g.candidates){
   if(!person(c)||c.favorite||c.released||JSON.stringify(identity(c))===JSON.stringify(identity(g.keeper)))return null;
   const id=hash([auditId,g.account,key(v),identity(c),c.evidence]);
   const locator=JSON.stringify([g.account,identity(c)]);if(identities.has(locator))return null;identities.add(locator);
   candidates.push({id,account:g.account,category:v.category,series:v.series,species:v.species,color:species.indexOf(v.species),name:c.name,discovered:c.discovered,steps:c.steps,evidence:c.evidence,eligible:c.addToSquadEnabled&&g.keeper.addToSquadEnabled,recorded:false,recordId:null});
  }
 }
 if(accounts.some(id=>candidates.filter(c=>c.account===id).length!==review.accounts[id].stageOneCount))return null;
 const next=structuredClone(census),after=events.slice(rev),byEvent=new Map(events.map(e=>[e.id,e]));
 const undone=new Set(after.filter(e=>e.kind==='undo').map(e=>e.targetId));
 let stale=false,eventHatches=0,ordinaryHatches=0,decorAcquisitions=0;
 const knownHatches=new Set();
 function addDecor(a,e){
  const d=e.decorResult;
  if(!isInt(e.color)||e.color>=8||!isCatalogVariant(d?.category,d?.series,e.color))return false;
  const sp=species[e.color];
  // An old unresolved variant can overlap with a newly identified variant; do not invent distinct counts.
  if(a.variants.some(v=>v.category===d.category&&v.species===sp&&v.count>0&&v.series==='observedDesign'))return false;
  let v=a.variants.find(v=>v.category===d.category&&v.series===d.series&&v.species===sp);
  if(!v){v={category:d.category,series:d.series,species:sp,count:0,extra:0,nonfavoriteExtra:0,protectedOrFavorite:0,evidenceType:'manual-confirmed-result'};a.variants.push(v);}
  v.count++;v.extra=Math.max(0,v.count-1);
  // Newly observed individuals are not pre-authorized release candidates.
  if(isInt(v.protectedOrFavorite))v.protectedOrFavorite++;
  return true;
 }
 const afterIds=new Set(after.map(e=>e.id));
 for(const e of after){
  if(e.kind==='decorBatch'||e.kind==='undo'&&byEvent.get(e.targetId)?.kind==='decorBatch')continue;
  if(e.baseKey!==baseKey){stale=true;continue;}
  if(e.kind==='collect'||e.kind==='plant'||e.kind==='seedIdentify')continue;
  if(e.kind==='undo'){
   const target=byEvent.get(e.targetId);
   if(!target||(!afterIds.has(target.id)&&!['collect','plant','seedIdentify'].includes(target.kind)))stale=true;
   continue;
  }
  if(undone.has(e.id))continue;
  if(e.kind==='hatch'&&e.currentEvent===true&&accounts.includes(e.account)){next.accounts[e.account].rosterTotal++;eventHatches++;continue;}
  if(e.kind==='hatch'&&accounts.includes(e.account)&&['unadorned','decorated'].includes(e.decorResult?.status)){
   const a=next.accounts[e.account];a.rosterTotal++;ordinaryHatches++;
   if(e.decorResult.status==='unadorned')knownHatches.add(e.id);
   else if(!addDecor(a,e))stale=true;
   continue;
  }
  if(e.kind==='seedDecorated'&&accounts.includes(e.account)){
   const a=next.accounts[e.account];
   if(!knownHatches.has(e.hatchRecordId)||!addDecor(a,e)){stale=true;continue;}
   knownHatches.delete(e.hatchRecordId);decorAcquisitions++;continue;
  }
  if(e.kind!=='ordinaryRelease'||e.auditId!==auditId){stale=true;continue;}
  const c=candidates.find(c=>c.id===e.candidateId&&c.account===e.account);
  if(!c||!c.eligible||c.recorded||c.color!==e.color||c.category!==e.category||c.series!==e.series){stale=true;continue;}
  const a=next.accounts[c.account],v=a.variants.find(v=>key(v)===key(c));
  if(!v||v.count<=Math.max(1,v.protectedOrFavorite??0)||v.nonfavoriteExtra<1){stale=true;continue;}
  v.count--;v.extra--;v.nonfavoriteExtra--;a.rosterTotal--;
  c.recorded=true;c.recordId=e.id;
 }
 for(const id of accounts){recalc(next.accounts[id]);if(current.accounts[id]?.total!==next.accounts[id].rosterTotal)stale=true;}
 next.totals=totals(next);
 for(const c of candidates){
  const a=next.accounts[c.account],v=a.variants.find(v=>key(v)===key(c));
  const currentColor=current.accounts[c.account]?.counts?.[c.color];
  c.canRecord=!stale&&c.eligible&&!c.recorded&&v.count>Math.max(1,v.protectedOrFavorite??0)&&v.nonfavoriteExtra>0&&isInt(currentColor)&&isInt(d.targets?.[c.color])&&currentColor>d.targets[c.color];
  c.blockReason=c.recorded?'已登記':stale?'盤點後庫存有其他變動，請重新核對':!c.eligible?'個體或保留者狀態待確認':!c.canRecord?'保留唯一款、最愛及八色數量目標':'';
 }
 return {auditId,baseRevision:rev,observedThrough:census.observedThrough,verifiedThrough:live.observedThrough,stale,staleReason:stale?'逐款盤點後有未對應的庫存變動；保留已登記紀錄，暫停新增放生登記。':'',candidates,projectedCensus:next,eventHatches,ordinaryHatches,decorAcquisitions,recorded:candidates.filter(c=>c.recorded).length};
}
export function normalizeOrdinaryRelease(x,state){
 const v=state.ordinaryRelease;
 if(!v||v.stale||x.auditId!==v.auditId)fail('盤點已變更，請重新核對候選。');
 if(x.confirmed!==true)fail('必須確認已在遊戲實際放生。',400);
 const c=v.candidates.find(c=>c.id===x.candidateId&&c.account===x.account);
 if(!c)fail('候選識別碼不存在或帳號不符。',400);
 if(!c.canRecord)fail(c.blockReason||'此候選不可登記。');
 // Persist immutable identity/color for historical replay even after a subsequent audit replaces lastAttempt.
 return {account:c.account,kind:'ordinaryRelease',auditId:v.auditId,candidateId:c.id,color:c.color,category:c.category,series:c.series,name:c.name,summary:'放生 · '+colorNames[c.color]+' · '+c.name+'（普通飾品）'};
}
