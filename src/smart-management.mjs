import {rosterReview} from './roster-review.mjs';
import {CATALOG,CATEGORIES} from './decor-catalog.mjs';
export const ACCOUNTS=['main','c1','c2'];
const hard=new Set(['themePark','taco','zoo','battery','airport','art','stadium','rain','snow','shrine']);
const medium=new Set(['cinema','laundry','stationery','tools','korean','curry','hotel','library','cosmetics','university','mountain','beach']);
const easy=new Set(['roadside','park','water']);
export function difficulty(category){return hard.has(category)?'S':medium.has(category)?'A':easy.has(category)?'C':'B';}
const key=v=>[v.category,v.series,v.species].join('|');
const categoryNames=new Map(CATEGORIES.map(v=>[v.id,v.name]));
const targets=CATALOG.filter(v=>v.kind!=='rare');
const variantMap=new Map(targets.map(v=>[key(v),v]));
export function collectionAssessment(families,category,species,history=[]){
 const historical=new Set(history);
 const held=new Map(families.map(v=>[key(v),v]));
 const rows=targets.filter(v=>v.category===category&&v.species===species).map(v=>({series:v.series,name:v.name,ordinary:historical.has(key(v))?1:held.get(key(v))?.ordinary??0,count:historical.has(key(v))?1:held.get(key(v))?.count??0}));
 const missing=rows.filter(v=>!v.count).map(v=>v.name), uncertain=rows.filter(v=>v.count&&!v.ordinary).map(v=>v.name), owned=rows.filter(v=>v.ordinary>0).map(v=>v.name);
 return {missing,uncertain,held:owned,status:!rows.length?'unknown':missing.length===rows.length?'allMissing':missing.length?'potential':uncertain.length?'uncertain':'alreadyHeld'};
}
export function seedRank(row){
 if(row.ready)return -100;
 if(row.status==='eventUnknown')return 90;
 const score={allMissing:0,potential:1,uncertain:3,alreadyHeld:6,unknown:7}[row.status]??9;
 return (['S','A','B','C'].indexOf(row.difficulty)+1)*5+score*3+(score>=3?100:0);
}
export function capacityPlan(free,hatches,buffer,selected){
 for(const x of [free,hatches,buffer,selected])if(!Number.isInteger(x)||x<0)throw Error('Invalid capacity input');
 const needed=Math.max(0,hatches+buffer-free);
 return {needed,selected,shortfall:Math.max(0,needed-selected),freeAfter:free+selected-hatches,canHatch:Math.min(hatches,Math.max(0,free+selected-buffer))};
}

// All recommendations are per-account, historical review candidates, never release approvals.
const collectionGroup=x=>x.category+'|'+x.species;
const priority=['S','A','B','C'];
export function candidateBlock(account,c){
 if(!Number.isFinite(c.hearts)||c.hearts<0||c.hearts>=4)return '友好度未確認為低心數';
 if(typeof c.location!=='string'||!c.location.trim()||/截斷|未知|未確認|不明/.test(c.location))return '歷史定位不完整，需重新辨識';
 const candidateOrdinals=new Set(account.candidates.map(x=>x.ordinal));
 if(!Array.isArray(c.keeperOrdinals)||!c.keeperOrdinals.some(n=>!candidateOrdinals.has(n)&&account.roster.some(x=>x.ordinal===n&&x.category===c.category&&x.species===c.species&&(c.basis==='bare_covered'||x.series===c.series))))return '未確認本帳號仍有同款保留者';
 return null;
}
export function buildReplacementBatch(account,free,buffer,hatchIds,releaseIds){
 if(!Number.isInteger(free)||free<0||!Number.isInteger(buffer)||buffer<0)throw Error('Invalid replacement capacity');
 const grow=account.roster.filter(x=>x.decision==='grow').sort((a,b)=>priority.indexOf(a.difficulty)-priority.indexOf(b.difficulty)||(a.assessment?.status==='allMissing'?0:1)-(b.assessment?.status==='allMissing'?0:1)||a.ordinal-b.ordinal);
 const growGroups=new Set([...grow.map(collectionGroup),...(account.pendingGroups??[])]);
 const wanted=new Set(hatchIds),selected=new Set(releaseIds);
 const plannedOrder=new Map(account.plannedIds.map((id,i)=>[id,i]));
 const eligible=account.candidates.filter(x=>selected.has(x.id)&&!candidateBlock(account,x)).sort((a,b)=>(a.tier==='primary'?0:1)-(b.tier==='primary'?0:1)||(a.basis==='bare_covered'?0:1)-(b.basis==='bare_covered'?0:1)||a.hearts-b.hearts||priority.indexOf(b.difficulty)-priority.indexOf(a.difficulty)||a.ordinal-b.ordinal);
 const blocked=account.candidates.flatMap(candidate=>{const reason=candidateBlock(account,candidate);return reason?[{candidate,reason}]:[]});
 const seeds=account.seedlings.filter(x=>wanted.has(x.id)).sort((a,b)=>seedRank(a)-seedRank(b)||(plannedOrder.get(a.id)??999)-(plannedOrder.get(b.id)??999)||(a.ordinal??0)-(b.ordinal??0));
 const seen=new Set(),steps=[],deferred=[];
 let available=free,cursor=0;
 for(const seed of seeds){
  const group=collectionGroup(seed);
  let reason=null;
  if(!seed.ready&&!['allMissing','potential'].includes(seed.status))reason='未確認可補收藏，先保留';
  else if(!seed.ready&&growGroups.has(group))reason='已有同來源同色可培養個體，先確認其飾品';
  else if(!seed.ready&&seen.has(group))reason='同來源同色已有本批花苗，先確認孵化結果';
  const need=Math.max(0,buffer+1-available);
  if(!reason&&cursor+need>eligible.length)reason='可核對的整理候選不足，延後孵化';
  if(reason){deferred.push({seed,reason});continue;}
  const candidates=eligible.slice(cursor,cursor+need);
  cursor+=need;available+=need-1;
  if(!seed.ready)seen.add(group);
  steps.push({seed,candidates,freeAfter:available});
 }
 return {grow,steps,deferred,blocked,unused:eligible.slice(cursor),projectedFree:available,releaseCount:cursor,ignoredHatches:[...wanted].filter(id=>!account.seedlings.some(x=>x.id===id))};
}


const speciesOrder=['red','yellow','blue','purple','white','winged','rock','ice'];
const unknownAssessment={status:'unknown',missing:[],uncertain:[],held:[]};
// Project only explicit ledger facts. A seed's category never proves its eventual decor.
export function projectSmartAccount(account,families,items,changes,live,history=[]){
 const original=new Map(account.seedlings.map(s=>['baseline-'+s.id,s]));
 if(!Array.isArray(items)||!Array.isArray(changes)||!live?.seedling||!live.seedling.stored||!live.seedling.planted||!account.seedlings.every(s=>items.some(i=>i.id==='baseline-'+s.id)))return null;
 const reconciled=changes.some(e=>e.kind==='inventoryReconcile');
 const partialReview=rosterReview(changes);
  const releases=reconciled||changes.some(e=>e.kind==='release'||e.kind==='ordinaryRelease');
 const inventoryReleases=changes.filter(e=>e.kind==='inventoryRelease');
 const rosterChanged=releases||inventoryReleases.length>0||changes.some(e=>e.kind==='hatch')||live.total!==account.rosterTotal;
 const removed=new Set(inventoryReleases.map(e=>e.releaseDetail?.candidateId).filter(Boolean));
 const uncertainSpecies=new Set(reconciled?speciesOrder:inventoryReleases.filter(e=>e.releaseDetail?.kind==='unknown').map(e=>speciesOrder[e.color]));
 const anonymousSpecies=new Set(inventoryReleases.filter(e=>!e.releaseDetail?.candidateId).map(e=>speciesOrder[e.color]));
 const uncertainBare=new Set(inventoryReleases.filter(e=>!e.releaseDetail?.candidateId&&['unknown','unadorned'].includes(e.releaseDetail?.kind)).map(e=>speciesOrder[e.color]));
 const confirmed=new Map(),seen=new Set();
 for(const e of changes){
  if(e.kind!=='hatch'&&e.kind!=='seedDecorated')continue;
  const id=e.kind==='hatch'?e.id:e.hatchRecordId;
  if(!id||seen.has(id)||e.currentEvent||e.decorResult?.status!=='decorated')continue;
  const v={category:e.decorResult.category,series:e.decorResult.series,species:speciesOrder[e.color]};
  if(!variantMap.has(key(v)))continue;
  seen.add(id);confirmed.set(id,v);
 }
 const projected=new Map(families.map(v=>[key(v),{...v}]));
 if(!releases)for(const v of confirmed.values()){
  const k=key(v),f=projected.get(k)??{...v,count:0,ordinary:0,rare:0,familyOnly:0};
  f.ordinary++;f.count++;projected.set(k,f);
 }
 // Explicitly confirmed ordinary releases affect exactly one known family.
 // Unknown releases never guess the decor; only that color is marked uncertain.
 if(!releases)for(const e of inventoryReleases){
  if(e.releaseDetail?.kind!=='ordinary')continue;
  const k=key({...e.releaseDetail,species:speciesOrder[e.color]}),f=projected.get(k);
  if(!f||!Number.isInteger(e.quantity)||e.quantity<=0||f.ordinary<e.quantity)return null;
  f.ordinary-=e.quantity;f.count-=e.quantity;
 }
 const nextFamilies=[...projected.values()].filter(v=>v.count>0);
 const unresolvedGroups=new Set(account.unresolvedGroups??[]);
 const assessment=(category,species)=>partialReview?collectionAssessment([],category,species,history):releases||uncertainSpecies.has(species)||unresolvedGroups.has(category+'|'+species)?unknownAssessment:collectionAssessment(nextFamilies,category,species,history);
 const seedlings=items.filter(i=>i.stage==='stored'||i.stage==='planted').map(i=>{
  const old=original.get(i.id),species=i.seedType==='gold'?'gold':i.seedType==='large'&&i.detail.knownColor==null?'large':speciesOrder[i.seedType==='normal'?i.color:i.detail.knownColor];
  const category=i.detail.category,planted=i.stage==='planted',isEvent=category==='event',a=isEvent?{...unknownAssessment,status:'eventUnknown'}:assessment(category,species);
  return {...a,id:old?.id??i.id,ordinal:old?.ordinal??null,species,category,label:categoryNames.get(category)??(isEvent?'活動限定':'來源待核對'),series:i.detail.series??null,ready:(i.ready??!!old?.ready)&&planted,planted,difficulty:difficulty(category),seedType:i.seedType,knownSpecies:Number.isInteger(i.detail.knownColor)?speciesOrder[i.detail.knownColor]:null};
 }).sort((a,b)=>seedRank(a)-seedRank(b)||(a.ordinal??999)-(b.ordinal??999));
 const f=live.seedling,stored=f.stored.reduce((s,n)=>s+n,0)+f.gold+f.large,planted=f.planted.reduce((s,n)=>s+n,0)+(f.plantedGold??0)+(f.plantedLarge??0);
 const trackedStored=seedlings.filter(s=>!s.planted).length,trackedPlanted=seedlings.length-trackedStored;
 if(trackedStored>stored||trackedPlanted>planted||seedlings.some(s=>!s.species)||new Set(seedlings.map(s=>s.id)).size!==seedlings.length)return null;
 const missing=releases?account.missing:targets.flatMap(v=>{const f=projected.get(key(v));return uncertainSpecies.has(v.species)||unresolvedGroups.has(collectionGroup(v))?[]:!f?.ordinary&&!history.includes(key(v))?[{category:v.category,series:v.series,species:v.species,name:v.name,difficulty:difficulty(v.category),status:f?.count?'uncertain':'notObserved'}]:[];});
 const roster=reconciled?account.roster.map(r=>({...r,decision:'review',reason:'實物數量已更新，歷史個體身分待核對',assessment:r.assessment?unknownAssessment:null})):releases?account.roster:account.roster.filter(r=>!removed.has(r.id)).map(r=>{
  const affected=uncertainSpecies.has(r.species)||(r.assessment&&uncertainBare.has(r.species))||inventoryReleases.some(e=>!e.releaseDetail?.candidateId&&speciesOrder[e.color]===r.species&&((e.releaseDetail?.kind==='ordinary'&&r.category===e.releaseDetail.category&&r.series===e.releaseDetail.series&&!r.assessment)||(e.releaseDetail?.kind==='event'&&!r.assessment&&!variantMap.has(key(r)))));
  if(affected)return {...r,decision:'review',reason:'此個體可能已放生，需重新核對身分',assessment:r.assessment?assessment(r.category,r.species):null};
  if(!r.assessment)return r;
  const a=assessment(r.category,r.species);
  if(!['grow','review'].includes(r.decision))return {...r,assessment:a};
  const grow=['allMissing','potential'].includes(a.status);
  return {...r,assessment:a,decision:grow?'grow':'review',reason:grow?'可補足尚未觀察款式':'依已登記收藏重新評估，暫留'};
 });
 const plannedIds=changes.length||history.length?seedlings.filter(x=>x.ready||['allMissing','potential'].includes(x.status)).slice(0,account.plannedIds.length).map(x=>x.id):account.plannedIds;
 const unresolvedHatches=changes.filter(e=>e.kind==='hatch'&&!confirmed.has(e.id)&&!e.eventSeries).length;
 const pendingGroups=[...new Set([
  ...items.filter(i=>i.stage==='hatched'&&!i.currentEvent&&i.result?.status!=='decorated'&&Number.isInteger(i.hatchedColor)&&categoryNames.has(i.detail.category)).map(i=>collectionGroup({category:i.detail.category,species:speciesOrder[i.hatchedColor]})),
  ...account.roster.filter(r=>r.assessment&&!removed.has(r.id)&&uncertainBare.has(r.species)).map(collectionGroup)
 ])];
 const boundHatches=new Set(items.filter(i=>i.stage==='hatched'&&(i.detail.category==='event'||(categoryNames.has(i.detail.category)&&Number.isInteger(i.hatchedColor)))).map(i=>i.hatchRecordId));
 const unboundHatches=changes.filter(e=>e.kind==='hatch'&&!e.currentEvent&&!e.eventSeries&&!confirmed.has(e.id)&&!boundHatches.has(e.id)).length;
 const candidates=(reconciled?[]:account.candidates).filter(c=>!removed.has(c.id)&&!anonymousSpecies.has(c.species));
 return {account:{...account,history,stored,planted,ready:seedlings.filter(x=>x.ready).length,seedlings,roster,candidates,missing,plannedIds,uncertainSpecies:[...uncertainSpecies],pendingGroups},families:nextFamilies,rosterChanged,collectionStale:releases,partialReview,confirmedAdditions:confirmed.size,unresolvedHatches,unknownSeeds:stored+planted-seedlings.length,changeCount:changes.length,pendingGroups,unboundHatches,recordedReleases:inventoryReleases.reduce((n,e)=>n+e.quantity,0)};
}

// A category/color is an acquisition opportunity, not a guaranteed exact decor.
// Only catalog-supported ordinary variants participate; rare upgrades and events are separate.
export function buildAcquisitionPlan(account,families,{seedCapacity=30,stale=false,pendingGroups=[],unknownSeeds=0,unresolvedHatches=0,preferredSpecies=[],preferredLimits={},history=account.history??[],historyOnly=false}={}){
 if(!Number.isInteger(seedCapacity)||seedCapacity<0||!Number.isInteger(account.stored)||account.stored<0)throw Error('Invalid seed capacity');
 const groups=new Map();
 for(const v of targets){const k=collectionGroup(v);if(!groups.has(k))groups.set(k,{category:v.category,species:v.species,kind:v.kind});}
 const byGroup=(xs)=>{const result=new Map();for(const x of xs){const k=collectionGroup(x);if(!result.has(k))result.set(k,[]);result.get(k).push(x);}return result;};
 const actualSeeds=account.seedlings.filter(x=>!x.id.startsWith('virtual'));
 const seeds=byGroup(actualSeeds.map(x=>({...x,species:x.knownSpecies??x.species}))),grow=byGroup(account.roster.filter(x=>x.decision==='grow'));
 const unknownColors=new Set(actualSeeds.filter(x=>!speciesOrder.includes(x.knownSpecies??x.species)&&categoryNames.has(x.category)).map(x=>x.category));
 const pending=new Set(pendingGroups),rows=[];
 for(const [k,g] of groups){
  const unresolved=account.unresolvedGroups?.includes(k);
  const a=unresolved?unknownAssessment:collectionAssessment(historyOnly?[]:families,g.category,g.species,history),pots=seeds.get(k)??[],individuals=grow.get(k)??[];
  const conditions=g.kind==='weather'?'依遊戲天氣條件取得':g.kind==='regional'?'日本地區限定，旅行時再安排':null;
  let action,reason;
  if(unresolved){action='verify';reason='本次盤點同來源同色系列待確認';}
  else if(stale||!historyOnly&&account.uncertainSpecies?.includes(g.species)){action='verify';reason='收藏基準需重新核對';}
  else if(a.status==='alreadyHeld'){action='complete';reason='此來源同色普通款已全數確認';}
  else if(individuals.length||pending.has(k)){action='growFirst';reason='已有待培養或孵化結果待核對的同來源同色個體';}
  else if(pots.length){action='seedFirst';reason='已有同來源同色花苗，先處理現有花苗再評估';}
  else if(unknownColors.has(g.category)){action='verify';reason='同來源已有顏色未辨識花苗，先核對顏色';}
  else if(!a.missing.length){action='verify';reason='基本系列有持有，但普通款尚未確認';}
  else if(unknownSeeds||unresolvedHatches){action='verify';reason='仍有未辨識花苗或孵化結果，先核對以免重複取得';}
  else if(g.category==='themePark'){action='verify';reason='主題樂園暫停主動取得，旅遊遇到再評估';}
  else{action='acquire';reason=historyOnly?'圖鑑尚未登錄；取得前核對遊戲內同來源待培養個體，避免重複':a.status==='allMissing'?'對應普通款皆未觀察':'可能補足缺款，款式隨機';}
  rows.push({...g,...a,id:k,label:categoryNames.get(g.category)??g.category,difficulty:difficulty(g.category),action,reason,conditions,seedIds:pots.map(x=>x.id),growOrdinals:individuals.map(x=>x.ordinal),pending:pending.has(k)});
 }
 const rank={acquire:0,growFirst:1,seedFirst:2,verify:3,complete:4};
 const band=x=>x.difficulty!=='C'&&preferredSpecies.includes(x.species)?preferredSpecies.indexOf(x.species):preferredSpecies.length;
 rows.sort((a,b)=>rank[a.action]-rank[b.action]||band(a)-band(b)||priority.indexOf(a.difficulty)-priority.indexOf(b.difficulty)||(a.conditions?1:0)-(b.conditions?1:0)||(['taco','zoo','battery'].includes(b.category)?1:0)-(['taco','zoo','battery'].includes(a.category)?1:0)||(a.status==='allMissing'?0:1)-(b.status==='allMissing'?0:1)||b.missing.length-a.missing.length||a.label.localeCompare(b.label,'zh-Hant')||speciesOrder.indexOf(a.species)-speciesOrder.indexOf(b.species));
 const free=Math.max(0,seedCapacity-account.stored),eligible=rows.filter(x=>x.action==='acquire'),local=eligible.filter(x=>!x.conditions);
 // Keep one candidate per category in each pass through a difficulty tier.
 // This offers multiple reachable sources rather than filling the entire list
 // with different colors from one rare location. Existing pots still take priority.
 const ordered=[];
 for(const tier of [...new Set(local.map(band))].sort((a,b)=>a-b))for(const level of priority){
  const pool=local.filter(x=>band(x)===tier&&x.difficulty===level);
  while(pool.length){const seen=new Set();for(let i=0;i<pool.length;){const row=pool[i];if(seen.has(row.category)){i++;continue;}seen.add(row.category);ordered.push(row);pool.splice(i,1);}}
 }
 const first=[],deferred=[],used={};
 for(const row of ordered){const max=preferredLimits[row.species];if(Number.isInteger(max)&&max>=0&&preferredSpecies.includes(row.species)&&row.difficulty!=='C'){if((used[row.species]??0)>=max){deferred.push(row);continue;}used[row.species]=(used[row.species]??0)+1;}first.push(row);}
 return {rows,free,eligible:eligible.length,shortlist:[...first,...deferred].slice(0,free),conditional:eligible.filter(x=>x.conditions),counts:Object.fromEntries(Object.keys(rank).map(k=>[k,rows.filter(x=>x.action===k).length]))};
}

const require=(ok,msg)=>{if(!ok)throw Error(msg)};
export function buildSmartManagement(census,seeds,plan,reviews){
 require(census.schema==='full-decor-dashboard-v1'&&Number.isInteger(census.total)&&census.total>0,'Unexpected roster baseline');
 require(seeds.schema==='three-account-seed-census-20261211-v1'&&seeds.inventoryApplied===0,'Invalid seed census');
 require(plan.schema==='offline-seed-driven-replacement-plan-v1'&&plan.inventoryApplied===0&&plan.releaseApproved===0,'Invalid candidate plan');
 const accounts={};
 for(const account of ACCOUNTS){
  const a=census.accounts[account],s=seeds.accounts.find(v=>v.account===account),p=plan.accounts.find(v=>v.account===account),r=reviews[account];
  require(a&&s&&p&&r&&r.account===account&&r.slots.length===a.total,'Account baseline mismatch');
  const slots=new Map(r.slots.map(x=>[x.ordinal,x]));require(slots.size===a.total,'Duplicate roster ordinal');
  const base=new Map(r.baseFamilyReviews.map(x=>[x.ordinal,x.series]));
  const family=new Map(a.families.map(v=>[key(v),v])),events=new Map(a.eventVariants.map(v=>[key(v),v]));
  const candidateRows=[],selected=new Set();
  for(const [tier,list] of [['primary',p.primaryCandidates],['reserve',p.reserveCandidates]]){
   for(const q of list){
    const x=q.candidate,slot=slots.get(x.ordinal);
    require(slot&&!selected.has(x.ordinal)&&['species','category','state','series','evidenceId','locator'].every(k=>x[k]===slot[k]),'Candidate identity mismatch');
    require(q.observedRedHeartsApprox>=0&&q.observedRedHeartsApprox<4&&q.observedGoldProgress===false&&q.releaseApproved===false,'Candidate protection mismatch');
    require(q.keepComparators.length>0,'No keeper');
    for(const k of q.keepComparators){const z=slots.get(k.ordinal);require(z&&z.ordinal!==slot.ordinal&&z.species===slot.species&&z.category===slot.category&&z.series===k.series&&z.state===k.state,'Keeper mismatch');
     if(slot.state==='event_exact')require(z.state==='event_exact'&&z.series===slot.series,'Different event');
     else require(slot.state==='unadorned_reviewed'&&z.state==='catalog_exact'&&collectionAssessment(a.families,slot.category,slot.species).status==='alreadyHeld','Uncovered unadorned');
    }
    selected.add(x.ordinal);
    candidateRows.push({id:'p'+x.ordinal,ordinal:x.ordinal,species:x.species,category:x.category,series:x.series,label:q.label,location:q.observedLocation,hearts:q.observedRedHeartsApprox,tier,basis:q.basis,keeperOrdinals:q.keepComparators.map(k=>k.ordinal),difficulty:difficulty(x.category)});
   }
  }
  for(const q of candidateRows)require(q.keeperOrdinals.some(n=>!selected.has(n)),'No keeper after all candidate removals');
  const candidates=new Map(candidateRows.map(q=>[q.ordinal,q]));
  const roster=r.slots.map(x=>{
   const series=x.series??base.get(x.ordinal)??null, k=key({...x,series}), v=family.get(k), ev=events.get(k), c=candidates.get(x.ordinal);
   const bare=x.state==='unadorned_reviewed',assessment=bare?collectionAssessment(a.families,x.category,x.species):null;
   let decision='review',reason='心數尚未逐隻核實，暫留';
   if(c){decision=c.tier==='primary'?'release':'reserve';reason=c.basis==='bare_covered'?'已持有所有對應普通款':'同色同活動系列已有保留者';}
   else if(bare){if(assessment.status==='allMissing'||assessment.status==='potential'){decision='grow';reason='可補足尚未觀察款式';}else{decision='review';reason=assessment.status==='alreadyHeld'?'已有普通款，但未核實低心數':'普通款或來源需確認';}}
   else if((v?.count??ev?.count)===1){decision='keep';reason='同色同系列唯一持有';}
   else if(x.state==='catalog_worn_unresolved'){decision='hold';reason='基本系列已確認，普通／稀有度未細分';}
   else if(difficulty(x.category)==='S'||x.category==='holiday'){decision='hold';reason='難取得或冬季活動保留';}
   else if(x.state==='event_exact'){decision='hold';reason='活動重複仍需確認個體與加成';}
   else if(v&&v.count>1){decision='hold';reason='重複組未完成個體心數核實';}
   require(bare||v||ev,'Unclassified archived slot '+account+' '+x.ordinal);
   return {id:'p'+x.ordinal,ordinal:x.ordinal,species:x.species,category:x.category,series,display:bare?'未穿戴':variantMap.get(k)?.name??series??'未分類',decision,reason,difficulty:difficulty(x.category),hearts:c?.hearts??null,assessment};
  });
  const seedlings=[...s.stored.map(x=>({...x,id:'s'+x.ordinal,ready:false})),...s.planted.map((x,i)=>({...x,id:'g'+(i+1),ordinal:null}))].map(x=>{
   const isGold=x.type==='gold', assessment=isGold?{status:'eventUnknown',missing:[],uncertain:[],held:[]}:collectionAssessment(a.families,x.category,x.type);
   return {id:x.id,ordinal:x.ordinal,species:x.type,category:x.category,label:categoryNames.get(x.category)??'活動限定',series:isGold?x.series:null,ready:!!x.ready,planted:x.ordinal===null,difficulty:difficulty(x.category),...assessment};
  }).sort((a,b)=>seedRank(a)-seedRank(b)||(a.ordinal??0)-(b.ordinal??0));
  require(seedlings.length===s.storedCount+s.planted.length,'Seed counts mismatch');
  const plannedIds=p.plannedHatches.map(x=>x.ready?'g1':'s'+x.ordinal);
  require(new Set(plannedIds).size===plannedIds.length&&plannedIds.every(id=>seedlings.some(x=>x.id===id)),'Unknown seed plan');
  const missing=targets.flatMap(v=>{const f=family.get(key(v));return !f?.ordinary?[{category:v.category,series:v.series,species:v.species,name:v.name,difficulty:difficulty(v.category),status:f?.count?'uncertain':'notObserved'}]:[];});
  accounts[account]={rosterTotal:a.total,observedAt:s.observedAt,stored:s.storedCount,planted:s.planted.length,ready:seedlings.filter(x=>x.ready).length,seedlings,roster,candidates:candidateRows,missing,plannedIds,freeSlotsAtBaseline:p.freeSlotsAtBaseline,desiredBuffer:p.desiredBuffer,releaseTarget:p.releaseTarget};
 }
 require(Object.values(accounts).reduce((n,a)=>n+a.roster.length,0)===census.total,'Roster total mismatch');
 require(Object.values(accounts).reduce((n,a)=>n+a.seedlings.length,0)===seeds.stored+seeds.planted,'Seed total mismatch');
 return {schema:'smart-inventory-v1',rosterCaptureDate:plan.rosterCaptureDate,seedCaptureDate:plan.seedCaptureDate,accounts};
}
