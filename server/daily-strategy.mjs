import {CATALOG,CATEGORIES} from '../src/decor-catalog.mjs';
import {collectionAssessment,difficulty,seedRank} from '../src/smart-management.mjs';
const colors=['red','yellow','blue','purple','white','winged','rock','ice'];
const rank=['S','A','B','C'];
const categoryNames=new Map(CATEGORIES.map(c=>[c.id,c.name]));
const variants=new Map(CATALOG.filter(v=>v.kind!=='rare').map(v=>[key(v),v]));
function key(v){return [v.category,v.series,v.species].join('|')}
const source=v=>v.category+'|'+v.species;
const amount=rows=>rows.reduce((n,r)=>n+r.quantity,0);
const value=v=>Number.isFinite(v)?v:99;
const name=v=>categoryNames.get(v.category)??v.category;
const highValue=v=>['allMissing','potential'].includes(v.status);
const priority=v=>rank.indexOf(v.difficulty);

export function buildDailyStrategy({projection,counts,targets,capacity,reserve,release,items=[]}){
 const a=projection.account,free=Math.max(0,capacity-counts.reduce((n,x)=>n+x,0)),planted=a.planted;
 const nowNeed=Math.max(0,reserve-free),afterHatchNeed=Math.max(0,reserve+planted-free);
 const limits=Object.fromEntries(colors.map((c,i)=>[c,Math.max(0,counts[i]-targets[i])]));
 const guarded=new Set(a.uncertainSpecies??[]),unknown=new Set(a.unresolvedGroups??[]);
 for(const c of guarded)limits[c]=0;
 const pending=release.filter(r=>r.status==='pending'),pendingIds=new Set(),pendingGroups=new Map();
 for(const r of pending){
  const c=r.kind==='releaseGroup'?r.group:r.candidate;
  limits[c.species]=Math.max(0,limits[c.species]-1);
  if(r.kind==='releaseGroup')pendingGroups.set(key(c),(pendingGroups.get(key(c))??0)+1);
  else pendingIds.add(c.id);
 }
 let remaining=Math.max(0,afterHatchNeed-pending.length);
 const review=[],add=(v,quantity)=>{
  const n=Math.min(quantity,limits[v.species]??0,remaining);
  if(n<=0)return;
  review.push({...v,quantity:n});
  limits[v.species]-=n;remaining-=n;
 };
 // This is an advisory list, never a completeRecommendation source. Unknown
 // favourite/heart state cannot be turned into an approved or clickable release.
 const bare=a.roster.filter(r=>r.assessment?.status==='alreadyHeld'&&r.goldProgress===false&&r.favorite!==true&&!guarded.has(r.species)&&!unknown.has(source(r))&&!pendingIds.has(r.id)&&!r.reason?.includes('可能已放生'))
  .sort((x,y)=>value(x.hearts)-value(y.hearts)||priority(y)-priority(x)||x.ordinal-y.ordinal);
 for(const r of bare)add({id:'bare:'+r.id,species:r.species,category:r.category,label:name(r)+'（無飾品）',held:1,ordinal:r.ordinal,tier:'check',reason:'此來源所有普通飾品已持有；先確認非最愛、無金心、同一個體'},1);
 const pool=[];
 for(const f of projection.families){
  const v=variants.get(key(f));
  if(!v||v.kind==='weather'||v.kind==='regional'||difficulty(f.category)==='S'||!Number.isInteger(f.ordinary)||f.ordinary<2||guarded.has(f.species)||unknown.has(source(f)))continue;
  const members=a.roster.filter(r=>!r.assessment&&key(r)===key(f)&&(r.classification===undefined||r.classification==='ordinary'));
  const knownFav=members.filter(r=>r.favorite===true).length;
  const max=Math.min(f.ordinary-1,Math.max(0,f.ordinary-knownFav))-(pendingGroups.get(key(f))??0);
  if(max<=0)continue;
  const noGold=members.filter(r=>r.favorite!==true&&r.goldProgress===false&&!pendingIds.has(r.id)&&!r.reason?.includes('可能已放生')).length;
  pool.push({f,v,max,noGold:Math.min(max,noGold),easy:['roadside','park','water','restaurant'].includes(f.category),surplus:limits[f.species]??0});
 }
 // Prefer known non-gold duplicates ahead of any group that would need a new
 // friendship review. Preserve one exact ordinary variant in each group.
 const ordered=pool.sort((x,y)=>Number(y.easy)-Number(x.easy)||y.noGold-x.noGold||y.surplus-x.surplus||y.max-x.max||key(x.f).localeCompare(key(y.f)));
 for(const g of ordered)add({id:'group:'+key(g.f)+':check',species:g.f.species,category:g.f.category,label:g.v.name,held:g.f.ordinary,tier:'check',reason:'重複普通款且盤點有無金心個體；確認非最愛並保留同款最高友好度'},g.noGold);
 // Only conditional fallback: never advise releasing a favourite, fully
 // bonded individual, or an active-event/unique/rare variant.
 for(const g of ordered.sort((x,y)=>Number(y.easy)-Number(x.easy)||y.surplus-x.surplus||y.max-x.max||key(x.f).localeCompare(key(y.f)))){
  const used=review.filter(r=>r.id==='group:'+key(g.f)+':check').reduce((n,r)=>n+r.quantity,0);
  add({id:'group:'+key(g.f)+':conditional',species:g.f.species,category:g.f.category,label:g.v.name,held:g.f.ordinary,tier:'conditional',reason:'無金心候選不足；僅作備選組。若只有最愛、滿心或金心個體，維持保護，不放生'},g.max-used);
 }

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
 const seeds=[...a.seedlings].sort((x,y)=>(x.planted?0:1)-(y.planted?0:1)||(x.category==='event'?0:1)-(y.category==='event'?0:1)||seedRank(x)-seedRank(y)||x.id.localeCompare(y.id)).filter(s=>{
  if(s.planted||s.category==='event')return true;
  if(!highValue(s)||s.category==='themePark'||guarded.has(s.species)||unknown.has(source(s))||seedGroups.has(source(s)))return false;
  seedGroups.add(source(s));return true;
 }).map(s=>({id:s.id,species:s.species,category:s.category,label:s.label,series:s.series,difficulty:s.difficulty,missing:s.missing,planted:s.planted,ready:s.ready,action:s.planted?'hatch':s.category==='event'?'event':'plant'}));
 return {free,reserve,planted,nowNeed,afterHatchNeed,safePending:pending.length,reviewCount:amount(review.filter(r=>r.tier==='check')),conditionalCount:amount(review.filter(r=>r.tier==='conditional')),shortfall:remaining,review,growth,seeds};
}
