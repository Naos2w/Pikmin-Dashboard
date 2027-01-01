import {scopedGoldReviews} from '../src/roster-review.mjs';
import {CATALOG,CATEGORIES} from '../src/decor-catalog.mjs';
import {collectionAssessment,difficulty,seedRank} from '../src/smart-management.mjs';
import {activeActivitySeries,activitySeriesForLabel,activityCatalogVersion} from '../src/activity-series.mjs';
import {eventGroupCount,pastAllowed} from './release-policy.mjs';
const colors=['red','yellow','blue','purple','white','winged','rock','ice'];
const rank=['S','A','B','C'];
const element=new Set(['red','yellow','blue','white','rock']);
const categoryNames=new Map(CATEGORIES.map(c=>[c.id,c.name]));
const variants=new Map(CATALOG.filter(v=>v.kind!=='rare').map(v=>[key(v),v]));
function key(v){return [v.category,v.series,v.species].join('|')}
const source=v=>v.category+'|'+v.species;
const amount=rows=>rows.reduce((n,r)=>n+r.quantity,0);
const value=v=>Number.isFinite(v)?v:99;
const name=v=>categoryNames.get(v.category)??v.category;
const highValue=v=>['allMissing','potential'].includes(v.status);
const priority=v=>rank.indexOf(v.difficulty);

export function buildDailyStrategy({projection,counts,targets,capacity,reserve,release,items=[],census,changes=[],policy,now=new Date(),goldReviewEnabled=false}){
 const a=projection.account,free=Math.max(0,capacity-counts.reduce((n,x)=>n+x,0)),planted=a.planted;
 const nowNeed=Math.max(0,reserve-free),afterHatchNeed=Math.max(0,reserve+planted-free);
 const limits=Object.fromEntries(colors.map((c,i)=>[c,Math.max(0,counts[i]-Math.max(targets[i],element.has(c)?policy?.elementMinimum??40:0))]));
 const physicalLimits={...limits};
 const guarded=new Set(a.uncertainSpecies??[]),unknown=new Set(a.unresolvedGroups??[]);
 for(const c of guarded)limits[c]=0;
 const pending=release.filter(r=>r.status==='pending'),pendingIds=new Set(),pendingGroups=new Map();
 for(const r of pending){
  const c=r.kind==='releaseGroup'?r.group:r.candidate;
  limits[c.species]=Math.max(0,limits[c.species]-1);
  physicalLimits[c.species]=Math.max(0,physicalLimits[c.species]-1);
  if(r.kind==='releaseGroup')pendingGroups.set(key(c),(pendingGroups.get(key(c))??0)+1);
  else pendingIds.add(c.id);
 }
 let remaining=Math.max(0,afterHatchNeed-pending.length);
 const review=[],protectedReview=[];
 const activeSeries=activeActivitySeries(now),active=new Set(activeSeries.map(s=>s.id));
 const currentRecord=r=>r.favorite!==true&&r.goldProgress===false&&Number.isFinite(r.hearts)&&r.hearts>=0&&r.hearts<=4&&Number.isInteger(r.heartSlots)&&r.heartSlots>0&&r.heartSlots<=4&&!guarded.has(r.species)&&!unknown.has(source(r))&&!pendingIds.has(r.id)&&!r.reason?.includes('可能已放生');
 const low=r=>currentRecord(r)&&r.heartSlots<4&&r.hearts<4;
 const four=r=>currentRecord(r)&&r.heartSlots===4;
 const evidence=r=>({ordinal:r.ordinal,hearts:r.hearts,heartSlots:r.heartSlots,favorite:r.favorite===false?'nonFavorite':'unknown',observedAt:a.observedAt,section:r.evidence?.section,row:r.evidence?.row,col:r.evidence?.col});
 const compare=(x,y)=>value(x.hearts)-value(y.hearts)||priority(y)-priority(x)||x.ordinal-y.ordinal;
 const keeperOrder=(x,y)=>Number(y.goldProgress===true)-Number(x.goldProgress===true)||Number(y.favorite===true)-Number(x.favorite===true)||(y.heartSlots??0)-(x.heartSlots??0)||(y.hearts??0)-(x.hearts??0)||x.ordinal-y.ordinal;
 const add=(list,r,meta,budget,counted,tier=counted?'check':'protected')=>{
  if((budget[r.species]??0)<=0||(counted&&remaining<=0))return false;
  list.push({id:meta.prefix+':'+r.id,species:r.species,category:r.category,label:meta.label,held:meta.held,quantity:1,tier,releaseDetail:{candidateId:r.id,kind:meta.prefix==='bare'?'unadorned':meta.prefix==='past'?'event':'ordinary',category:r.category,series:r.series??null},...evidence(r),keeperOrdinals:meta.keeperOrdinals??[],reason:meta.reason});
  budget[r.species]--;if(counted){physicalLimits[r.species]--;remaining--;}return true;
 };
 // A four-slot reading can include a partial fourth red heart. The user
 // permits exact duplicates with no gold for second-tier review. A completed
 // release may only be recorded after explicit in-game verification.
 // A visual row is never proof of current identity/favourite.
 const bare=a.roster.filter(r=>r.classification==='bare'&&r.assessment?.status==='alreadyHeld'&&difficulty(r.category)!=='S'&&currentRecord(r)).sort(compare);
 const bareMeta=r=>({prefix:'bare',label:name(r)+'（無飾品）',held:1,keeperOrdinals:[],reason:'盤點來源同色普通款已齊；現場確認圖鑑、非最愛、心數及同一個體。若圖鑑有疑義先保留。'});
 const pool=[];
 for(const f of projection.families){
  const v=variants.get(key(f));
  if(!v||v.kind==='weather'||v.kind==='regional'||difficulty(f.category)==='S'||!Number.isInteger(f.ordinary)||f.ordinary<2||guarded.has(f.species)||unknown.has(source(f)))continue;
  const members=a.roster.filter(r=>r.classification==='ordinary'&&key(r)===key(f)&&!r.reason?.includes('可能已放生')&&!pendingIds.has(r.id)).sort(keeperOrder);
  // If some members have been anonymously released or cannot be linked to the
  // observed exact variant, stop rather than nominate an invented keeper.
  if(members.length!==f.ordinary||pendingGroups.has(key(f)))continue;
  const keeper=members[0];
  if(!keeper||!Number.isInteger(keeper.ordinal))continue;
  for(const r of members.slice(1).filter(currentRecord)){pool.push({r,v,f,keeper,past:false,easy:['roadside','park','water','restaurant'].includes(f.category)});}
 }
 // Only the historically authorized expired series qualify, and their
 // projected group counts must match the exact roster. Unbound changes stop review.
 for(const v of census?.eventVariants??[]){
  if(!pastAllowed(v,policy)||active.has(v.series)||guarded.has(v.species)||unknown.has(source(v))||pendingGroups.has(key(v)))continue;
  const n=eventGroupCount(census,changes,colors.indexOf(v.species),v.category,v.series);
  if(!Number.isInteger(n)||n<2)continue;
  const members=a.roster.filter(r=>r.classification==='event'&&key(r)===key(v)&&!r.reason?.includes('可能已放生')&&!pendingIds.has(r.id)).sort(keeperOrder);
  if(members.length!==n||!Number.isInteger(members[0]?.ordinal))continue;
  for(const r of members.slice(1).filter(currentRecord))pool.push({r,v:{name:r.display??v.series},f:{ordinary:n},keeper:members[0],past:true,easy:false});
 }
 pool.sort((x,y)=>Number(y.past)-Number(x.past)||Number(y.easy)-Number(x.easy)||compare(x.r,y.r));
 const groupMeta=g=>({prefix:g.past?'past':'ordinary',label:g.v.name,held:g.f.ordinary,keeperOrdinals:[g.keeper.ordinal],reason:(g.past?'已過期且同色同活動飾品重複；':'已辨識同色同普通款；')+'確認實際非最愛、無金心，並保留指定同款個體。'});
 for(const g of pool.filter(g=>low(g.r)))add(review,g.r,groupMeta(g),limits,true);
 for(const r of bare.filter(low))add(review,r,bareMeta(r),limits,true);
 // Second-tier candidates require explicit live verification before recording.
 // Never count them as automatically safe; no promotion of four-slot bare individuals.
 for(const g of pool.filter(g=>four(g.r)))add(review,g.r,{...groupMeta(g),reason:'第二順位：四心槽、盤點未見金心；須現場確認實際心數。'+groupMeta(g).reason},limits,true,'conditional');
 // Third priority is an exact ordinary gold-progress GROUP, never a guessed individual.
 // Unknown gold-heart counts/favourite state must be verified in-game; this is not a completion row.
 const goldReview=[];
 if(goldReviewEnabled&&remaining>0){
  const rankGold={C:0,B:1,A:2},easy=new Set(['roadside','park','water','restaurant']);
  const initialLimits={...limits},priorGroups=new Set(review.filter(r=>r.releaseDetail?.kind==='ordinary').map(r=>key({...r,series:r.releaseDetail.series})));
  const groups=[];
  for(const f of projection.families){
   const v=variants.get(key(f)),d=difficulty(f.category);
   if(!v||v.kind!=='ordinary'||!Object.hasOwn(rankGold,d)||!Number.isInteger(f.ordinary)||f.ordinary<2||guarded.has(f.species)||unknown.has(source(f))||pendingGroups.has(key(f))||priorGroups.has(key(f))||limits[f.species]<=0)continue;
   const members=a.roster.filter(r=>r.classification==='ordinary'&&key(r)===key(f)&&!r.reason?.includes('可能已放生')&&!pendingIds.has(r.id));
   if(members.length!==f.ordinary||members.some(r=>!Number.isInteger(r.ordinal)))continue;
   const gold=members.filter(r=>r.goldProgress===true&&r.heartSlots===4);
   const max=Math.min(gold.length-1,gold.filter(r=>r.favorite!==true).length);
   if(max<1)continue;
   groups.push({f,v,d,max,gold:gold.length});
  }
  groups.sort((x,y)=>Number(element.has(x.f.species))-Number(element.has(y.f.species))||rankGold[x.d]-rankGold[y.d]||Number(!easy.has(x.f.category))-Number(!easy.has(y.f.category))||initialLimits[y.f.species]-initialLimits[x.f.species]||y.max-x.max||x.v.name.localeCompare(y.v.name,'zh-Hant')||x.f.species.localeCompare(y.f.species));
  // Independently verified pairs can bypass only the stale individual guard.
  // No historical count, candidate ID or unrelated group is rehabilitated.
  if(projection.partialReview){
   const scopedLimits=physicalLimits;
   for(const g of scopedGoldReviews(changes)){
    const species=colors[g.color],v=variants.get(key({...g,species}));
    const groupKey=key({...g,species});
    if(remaining<=0||scopedLimits[species]<=0||pendingGroups.has(groupKey)||priorGroups.has(groupKey)||!v||v.kind!=='ordinary'||!['A','B','C'].includes(difficulty(g.category)))continue;
    goldReview.push({id:'verified-gold-group:'+g.reviewId+':'+key({...g,species}),scopedReviewId:g.reviewId,species,category:g.category,series:g.series,label:v.name,difficulty:difficulty(g.category),held:2,goldKnown:2,quantity:1,heldAfter:1,observedAt:g.observedAt,reason:g.candidate.description});
    scopedLimits[species]--;limits[species]=Math.max(0,limits[species]-1);priorGroups.add(groupKey);remaining--;
   }
  }
  for(const {f,v,d,max,gold} of groups){
   if(priorGroups.has(key(f)))continue;
   const quantity=Math.min(max,limits[f.species],physicalLimits[f.species],remaining);
   if(quantity<=0)continue;
   goldReview.push({id:'gold-group:'+key(f),species:f.species,category:f.category,series:f.series,label:v.name,difficulty:d,held:f.ordinary,goldKnown:gold,quantity,heldAfter:f.ordinary-quantity,reason:'第三順位：同色同普通飾品已重複，兩隻以上已開始金心；遊戲內確認非最愛、保留實際金心最高的同款個體，完成後用自訂放生登記。'});
   limits[f.species]-=quantity;physicalLimits[f.species]-=quantity;remaining-=quantity;
  }
 }
 // Remaining candidates beyond the capacity target are intentionally omitted.


 const grow=a.roster.filter(r=>r.decision==='grow'&&r.assessment&&highValue(r.assessment)&&!guarded.has(r.species)&&!unknown.has(source(r))).map(r=>({id:r.id,species:r.species,category:r.category,label:name(r),difficulty:r.difficulty,missing:r.assessment.missing,status:r.assessment.status,ordinal:r.ordinal,origin:'盤點個體'}));
 // Newly hatched, confirmed unadorned individuals are not in the immutable
 // baseline roster. Derive them from the seed ledger, not from guesswork.
 for(const i of items){
  if(i.stage!=='hatched'||i.currentEvent||i.identityUncertain||i.result?.status!=='unadorned'||!Number.isInteger(i.hatchedColor))continue;
  const species=colors[i.hatchedColor],category=i.detail?.category;
  if(!species||!categoryNames.has(category)||guarded.has(species)||unknown.has(category+'|'+species))continue;
  const assessment=collectionAssessment(projection.families,category,species);
  if(highValue(assessment))grow.push({id:'hatch:'+i.id,species,category,label:categoryNames.get(category),difficulty:difficulty(category),missing:assessment.missing,status:assessment.status,origin:'已同步孵化'});
 }
 grow.sort((x,y)=>priority(x)-priority(y)||Number(y.status==='allMissing')-Number(x.status==='allMissing')||(x.ordinal??9999)-(y.ordinal??9999)||x.id.localeCompare(y.id));
 const growGroups=new Set(),growth=grow.filter(r=>{const k=source(r);if(growGroups.has(k))return false;growGroups.add(k);return true;});
 const seedGroups=new Set([...growGroups,...(projection.pendingGroups??[])]);

 const knownEventSeed=s=>activitySeriesForLabel(s.series);
 const missingEvent=s=>{
  const series=knownEventSeed(s);
  if(!series||!Array.isArray(a.history))return [];
  const knownColor=s.knownSpecies??s.species;
  return series.colors.map(c=>colors[c]).filter(species=>(!colors.includes(knownColor)||species===knownColor)&&!a.history.includes(key({category:series.category,series:series.id,species})));
 };
 const pastEventSeed=s=>activityCatalogVersion()>=5&&s.category==='event'&&!active.has(knownEventSeed(s)?.id)&&knownEventSeed(s)&&knownEventSeed(s).end<new Date(new Date(now).getTime()+8*3600000).toISOString().slice(0,10)&&missingEvent(s).length>0;
 const seedEventRank=s=>activityCatalogVersion()<5?(s.category==='event'?(active.has(knownEventSeed(s)?.id)?0:2):1):s.category==='event'?(active.has(knownEventSeed(s)?.id)?0:pastEventSeed(s)?1:3):2;
 const collectionPriority=s=>{
  if(activityCatalogVersion()<5||seedEventRank(s)!==0||!Array.isArray(a.history))return 0;
  const knownColor=s.knownSpecies??s.species,missing=missingEvent(s);
  return colors.includes(knownColor)?(missing.length?0:2):missing.length?1:2;
 };
 const seeds=[...a.seedlings].sort((x,y)=>(x.planted?0:1)-(y.planted?0:1)||seedEventRank(x)-seedEventRank(y)||collectionPriority(x)-collectionPriority(y)||seedRank(x)-seedRank(y)||x.id.localeCompare(y.id)).filter(s=>{
  if(s.planted||s.category==='event')return true;
  if(!highValue(s)||s.category==='themePark'||!projection.partialReview&&guarded.has(s.species)||unknown.has(source(s))||seedGroups.has(source(s)))return false;
  seedGroups.add(source(s));return true;
 }).map(s=>({id:s.id,species:s.species,category:s.category,label:s.label,series:s.series,difficulty:s.difficulty,missing:s.missing,planted:s.planted,ready:s.ready,action:s.planted?'hatch':s.category==='event'?(seedEventRank(s)===0?'event':pastEventSeed(s)?'pastEvent':'eventReview'):'plant'}));
 // Active-event training is separate from ordinary gap-filling. Existing gold
 // progress has unknown completeness, so it is reviewed rather than called weak.
 const eventGrowth=[];
 for(const r of a.roster){
  if(r.classification!=='event'||!active.has(r.series)||guarded.has(r.species)||r.reason?.includes('可能已放生'))continue;
  const series=activeSeries.find(s=>s.id===r.series);
  if(!series||r.category!==series.category)continue;
  const stage=r.goldProgress===false&&Number.isFinite(r.hearts)?(r.hearts<4?'red':'gold'):'verify';
  eventGrowth.push({id:'event:'+r.id,species:r.species,category:r.category,label:series.label,ordinal:r.ordinal,stage,hearts:Number.isFinite(r.hearts)?r.hearts:null,origin:'盤點個體',observedAt:a.observedAt});
 }
 for(const i of items){
  const currentRules=activityCatalogVersion()>=5;
  if(i.stage!=='hatched'||i.identityUncertain||!(i.currentEvent||currentRules&&i.eventSeries)||!Number.isInteger(i.hatchedColor)||!colors[i.hatchedColor])continue;
  const series=activeSeries.find(s=>s.id===i.eventSeries);
  const hatchIndex=currentRules?changes.findIndex(e=>e.kind==='hatch'&&(e.id===i.hatchRecordId||e.seedId===i.id)&&e.eventSeries===i.eventSeries):-1;
  if(guarded.has(colors[i.hatchedColor])&&hatchIndex<0)continue;
  const subsequent=hatchIndex>=0?changes.slice(hatchIndex+1):changes;
  if(!series||!series.colors.includes(i.hatchedColor)||subsequent.some(e=>currentRules&&['inventoryReconcile','release'].includes(e.kind)||e.kind==='inventoryRelease'&&e.color===i.hatchedColor&&(e.releaseDetail?.kind==='unknown'||e.releaseDetail?.kind==='event'&&(!e.releaseDetail.series||e.releaseDetail.series===series.id))))continue;
  eventGrowth.push({id:'event-hatch:'+i.id,species:colors[i.hatchedColor],category:series.category,label:series.label,stage:'new',hearts:null,origin:'已同步孵化；確認當前心數'});
 }
 const stages={red:0,new:1,gold:2,verify:3};
 eventGrowth.sort((x,y)=>stages[x.stage]-stages[y.stage]||(y.hearts??-1)-(x.hearts??-1)||(x.ordinal??9999)-(y.ordinal??9999)||x.id.localeCompare(y.id));
 // In the transition, nourish only exact ordinary keepers; never invest
 // nectar in a duplicate being reviewed for release, or rare/unknown decor.
 const ordinaryTraining=[];
 const reviewIds=new Set(review.map(r=>r.ordinal));
 for(const f of projection.families){
  const v=variants.get(key(f));
  if(!v||!Number.isInteger(f.ordinary)||f.ordinary<1||guarded.has(f.species)||unknown.has(source(f))||pendingGroups.has(key(f)))continue;
  const members=a.roster.filter(r=>r.classification==='ordinary'&&key(r)===key(f)&&!r.reason?.includes('可能已放生')&&!pendingIds.has(r.id)).sort(keeperOrder);
  if(members.length!==f.ordinary)continue;
  const r=members[0];
  if(!r||reviewIds.has(r.ordinal)||!Number.isInteger(r.ordinal)||r.goldProgress!==false||!Number.isFinite(r.hearts)||r.hearts<0||r.hearts>4)continue;
  ordinaryTraining.push({id:'keeper:'+r.id,species:r.species,category:r.category,label:v.name,ordinal:r.ordinal,stage:r.hearts<4?'red':'gold',hearts:r.hearts,origin:'普通款保留者',observedAt:a.observedAt});
 }
 ordinaryTraining.sort((x,y)=>Number(element.has(y.species))-Number(element.has(x.species))||stages[x.stage]-stages[y.stage]||y.hearts-x.hearts||x.ordinal-y.ordinal);
 return {free,reserve,planted,nowNeed,afterHatchNeed,safePending:pending.length,reviewCount:amount(review.filter(r=>r.tier==='check')),conditionalCount:amount(review.filter(r=>r.tier==='conditional')),protectedCount:amount(protectedReview),...(goldReviewEnabled?{goldReviewCount:amount(goldReview),goldReview}:{}),shortfall:remaining,review,protectedReview,eventGrowth,ordinaryTraining,growth,seeds};
}

