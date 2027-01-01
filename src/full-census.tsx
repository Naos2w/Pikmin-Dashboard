import React,{useState} from 'react';
import {CATALOG,CATEGORIES,collectionCards,applyCollectionOwnership} from './decor-catalog.mjs';
import {SPECIES,SPECIES_LABEL,ACCOUNT_LABEL,type Species,type AuditAccountId} from './ordinary-audit-model';
import {SpeciesIcon,DecorIcon,ArtworkLink} from './visual-icons';
import './ordinary-audit.css';
import {rosterReview} from './roster-review.mjs';
import {activitySeries,activeActivitySeries} from './activity-series.mjs';
import type {SmartChange,SeedItem} from './manual';

export type FamilyRow={category:string;series:string;species:Species;ordinary:number;rare:number;familyOnly:number;count:number};
export type EventRow={category:string;series:string;species:Species;count:number};
export type FullCensusAccount={total:number;ordinary:number;events:number;unadorned:number;familyOnly:number;observedAt:string;families:FamilyRow[];eventVariants:EventRow[];unresolved?:number;unresolvedGroups?:string[]};
export type FullCensus={schema:'full-decor-dashboard-v1';scope?:string;captureDate:string;reviewedThrough:string;total:number;targetVariants:number;excludedRareTargets:number;accounts:Record<AuditAccountId,FullCensusAccount>};
const ids=['main','c1','c2'] as const;
const key=(v:{category:string;series:string;species:string})=>[v.category,v.series,v.species].join('|');
const cat=new Map(CATEGORIES.map(c=>[c.id,c.name]));
const variantMap=new Map(CATALOG.filter(v=>v.kind!=='rare').map(v=>[key(v),v]));
const eventNames:Record<string,string>={ornament2025:'2025 裝飾',thirdAnniversaryCupcake:'三週年杯子蛋糕',fourthAnniversaryFlowerBox:'四週年紀念花盒',fifthAnniversaryToyJewelry:'五週年玩具飾品',fifthAnniversarySnack:'五週年零食',handbell:'手搖鈴',ballOrnament:'裝飾球',halloweenTreat:'萬聖節糖果',halloweenLight:'萬聖節燈飾',halloweenStainedGlass:'萬聖節彩繪玻璃',photoButtonBadge:'照片鈕扣徽章',mooncake:'月餅',wurst:'香腸',pacifier:'奶嘴',superMarioKeychain:'超級瑪利歐鑰匙圈'};
const name=(v:EventRow)=>variantMap.get(key(v))?.name??activitySeries(v.series)?.label??eventNames[v.series]??v.series;
const categoryName=(v:EventRow)=>cat.get(v.category)??'活動限定';
const format=(s:string)=>s.slice(0,16).replace('T',' ').replaceAll('-','/');
const sum=(a:number[])=>a.reduce((n,x)=>n+x,0);
const metrics=(a:FullCensusAccount)=>({ordinaryGroups:a.families.filter(v=>v.count>1).length,eventGroups:a.eventVariants.filter(v=>v.count>1).length,confirmed:a.families.filter(v=>v.ordinary>0).length,familyUncertain:a.families.filter(v=>v.ordinary===0&&v.familyOnly>0).length});
function Metric({label,n}:{label:string;n:number|string}){return <div className="audit-metric"><span>{label}</span><strong>{n}</strong></div>}
function Source({census}:{census:FullCensus}){return <div className="audit-source"><strong>實機盤點快照・{census.captureDate}</strong><span>複核至 {format(census.reviewedThrough)}</span><p>{census.scope==='live-visual-review'?'本次 POCO 實機全頁視覺盤點；未能確認的系列保留待核對，不當成缺款。':'原生詳細頁與人工視覺交叉確認；未重新掃描今日庫存。'}普通／稀有度未細分者只算基本系列。</p></div>}
export function FullCensusOverview({census,onDecor,onRelease}:{census:FullCensus;onDecor:(id:AuditAccountId)=>void;onRelease:(id:AuditAccountId)=>void}){
 const all=ids.map(id=>census.accounts[id]);
 return <section className="panel audit-panel"><div className="audit-heading"><div><h2>完整飾品盤點</h2><p>三帳號 · {census.scope==='live-visual-review'?'庫存已盤點，部分系列待複核':'一般收集範圍已核對完畢'}</p></div><span className="audit-ready">{census.total} 隻已核對</span></div><Source census={census}/>
 <div className="audit-metrics"><Metric label="已盤點" n={census.total}/><Metric label="常駐飾品" n={sum(all.map(a=>a.ordinary))}/><Metric label="活動飾品" n={sum(all.map(a=>a.events))}/><Metric label="未穿戴" n={sum(all.map(a=>a.unadorned))}/></div>
 <div className="audit-account-grid">{ids.map(id=>{const a=census.accounts[id],m=metrics(a);return <article className="audit-account" key={id}><div className="audit-account-head"><strong>{ACCOUNT_LABEL[id]}</strong><span>{format(a.observedAt)}</span></div><div className="audit-big">{a.total}<small> 隻</small></div><div className="audit-meter" aria-label="常駐、活動、未穿戴比例"><i style={{width:a.ordinary/a.total*100+'%'}}/><i className="duplicate" style={{width:a.events/a.total*100+'%'}}/><i className="other" style={{width:a.unadorned/a.total*100+'%'}}/></div><dl><div><dt>常駐 / 活動 / 未穿戴</dt><dd>{a.ordinary} / {a.events} / {a.unadorned}</dd></div>{!!a.unresolved&&<div><dt>系列待核對個體</dt><dd>{a.unresolved}</dd></div>}<div><dt>已觀察基本系列款式</dt><dd>{a.families.length} / {census.targetVariants}</dd></div><div><dt>重複候選組（常駐 / 活動）</dt><dd>{m.ordinaryGroups} / {m.eventGroups}</dd></div></dl><div className="audit-actions"><button onClick={()=>onDecor(id)}>逐款清單 →</button><button onClick={()=>onRelease(id)}>重複候選 →</button></div></article>})}</div>
 <div className="audit-legend"><span><i/>常駐</span><span><i className="duplicate"/>活動</span><span><i className="other"/>未穿戴</span></div>
 <p className="footnote">現有目錄 {census.targetVariants} 個非稀有收集目標，排除 {census.excludedRareTargets} 個稀有款。目錄款式數大於單帳容量，不能視為必須同時持有的數量。</p></section>
}
type Mode='held'|'missing'|'duplicates'|'events'|'all';
export function FullCensusInventory({census,account,initialMode='held',release=false}:{census:FullCensus;account:AuditAccountId;initialMode?:Mode;release?:boolean}){
 const a=census.accounts[account],m=metrics(a);
 const [mode,setMode]=useState<Mode>(initialMode),[query,setQuery]=useState(''),[color,setColor]=useState('all'),[category,setCategory]=useState('all');
 const held=new Map(a.families.map(v=>[key(v),v]));
 const ordinary=Array.from(variantMap.values(),v=>held.get(key(v))??{category:v.category,series:v.series,species:v.species,ordinary:0,rare:0,familyOnly:0,count:0});
 const unresolved=(v:FamilyRow|EventRow)=>!!a.unresolvedGroups?.includes(v.category+'|'+v.species);
 const duplicates=a.families.filter(v=>v.count>1);
 const eventDuplicates=a.eventVariants.filter(v=>v.count>1);
 const allRows:(FamilyRow|EventRow)[]=(mode==='events'?(release?eventDuplicates:a.eventVariants):mode==='duplicates'?duplicates:mode==='missing'?ordinary.filter(v=>v.count===0&&!unresolved(v)):mode==='all'?ordinary:a.families);
 const cats=[...new Set(allRows.map(v=>v.category))];
 const q=query.trim().toLowerCase();
 const rows=allRows.filter(v=>(color==='all'||v.species===color)&&(category==='all'||v.category===category)&&(!q||[name(v),categoryName(v),SPECIES_LABEL[v.species],v.category,v.series].join(' ').toLowerCase().includes(q)));
 return <section className="panel audit-panel"><div className="audit-heading"><div><h2>{ACCOUNT_LABEL[account]}・{release?'重複飾品候選':'逐款飾品盤點'}</h2><p>{release?'只列重複款式與數量，不提供個體放生核准。':'基本系列持有與確認普通款分開顯示。'}</p></div></div><Source census={census}/>
 <div className="audit-metrics"><Metric label={release?'常駐重複組':'已觀察常駐款式'} n={release?m.ordinaryGroups:a.families.length}/><Metric label={release?'活動重複組':'已確認普通款式'} n={release?m.eventGroups:m.confirmed}/><Metric label={release?'已核准放生':'尚未觀察款式'} n={release?0:ordinary.filter(v=>v.count===0&&!unresolved(v)).length}/><Metric label="稀有度未細分" n={a.familyOnly}/></div>
 {release?<p className="notice">相同基本系列不一定是相同精確普通／稀有款；放生前必須核對個體、友好度、活動加成與保留者。最愛不作整理排序依據；滿紅心與金心過渡保留。此表不核准放生。</p>:<p className="footnote">「未觀察」只代表當次持有庫存未見該系列，不等於遊戲圖鑑未解鎖。另有 {m.familyUncertain} 個已持有基本系列尚無確認普通款。{a.unresolved?` ${a.unresolved} 隻系列待核對，相關來源與顏色不列入未觀察。`:''}</p>}
 <div className="audit-segments" role="group" aria-label="飾品清單類型">{(release?[['duplicates','常駐重複'],['events','活動重複']]:[['held','已持有'],['missing','未觀察'],['duplicates','重複'],['events','活動款'],['all','全部非稀有目錄']]).map(([id,label])=><button key={id} className={mode===id?'selected':''} aria-pressed={mode===id} onClick={()=>{setMode(id as Mode);setCategory('all')}}>{label}</button>)}</div>
 <div className="audit-search"><label><span>搜尋</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="分類、款式或顏色"/></label><label><span>分類</span><select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">全部分類</option>{cats.map(c=><option key={c} value={c}>{cat.get(c)??c}</option>)}</select></label><label><span>種類</span><select value={color} onChange={e=>setColor(e.target.value)}><option value="all">全部顏色</option>{SPECIES.map(s=><option key={s} value={s}>{SPECIES_LABEL[s]}</option>)}</select></label></div>
 <p className="audit-result-count">顯示 {rows.length} 款</p>
 <div className="table-wrap"><table className="audit-table"><thead><tr><th>分類</th><th>款式</th><th>種類</th><th>持有</th>{mode!=='events'&&<><th>已確認普通</th><th>已確認稀有</th><th>稀有度未細分</th></>}<th>同系列多出</th><th>狀態</th></tr></thead><tbody>{rows.map(v=><tr key={key(v)}><td>{categoryName(v)}</td><td><span className="audit-decor-name"><DecorIcon category={mode==='events'?'event':v.category} series={v.series}/><span>{name(v)}</span>{mode!=='events'&&<ArtworkLink category={v.category} series={v.series} species={v.species}/>}</span></td><td><span className="audit-species"><SpeciesIcon species={v.species}/>{SPECIES_LABEL[v.species]}</span></td><td className="audit-number">{v.count}</td>{'ordinary' in v&&<><td>{v.ordinary}</td><td>{v.rare}</td><td>{v.familyOnly}</td></>}<td>{Math.max(0,v.count-1)}</td><td>{v.count===0?(unresolved(v)?'待核對':'未觀察'):release?'待個體複核':'familyOnly' in v&&v.familyOnly>0?'含未細分':v.count>1?'重複候選':'已持有'}</td></tr>)}</tbody></table></div>
 {!rows.length&&<p className="audit-empty">沒有符合條件的款式。</p>}
 <p className="footnote">本頁排除稀有收集目標，但不忽略已存在的個體。活動只依已觀察的系列顯示；照片徽章等不同個體不推定可互換。</p></section>
}

type CollectionSlot={species:string;state:'held'|'missing'|'unknown';count:number|null};
type CollectionGroup={id:string;name:string;series:{id:string;name:string;slots:CollectionSlot[]}[];partial?:boolean};
function eventCards(a:FullCensusAccount,changes:SmartChange[],items:SeedItem[],now:Date,unreliable:boolean,eventCatalog:{category:string;series:string;species:string;name:string}[]=[]):CollectionGroup[]{
 const groups=new Map<string,{category:string;id:string;name:string;counts:Map<string,number>;complete:boolean}>();
 const unknown=new Set<string>();
 const group=(category:string,series:string)=>{
  const k=category+'|'+series,known=activitySeries(series);
  if(!groups.has(k))groups.set(k,{category,id:series,name:known?.label??eventNames[series]??series,counts:new Map<string,number>((known?.colors??[]).map(c=>[SPECIES[c],0] as [string,number])),complete:!!known});
  return groups.get(k)!;
 };
 for(const v of a.eventVariants){const g=group(v.category,v.series);g.counts.set(v.species,v.count)}
 for(const v of activeActivitySeries(now))group(v.category,v.id);
 for(const v of eventCatalog){const g=group(v.category,v.series);if(!g.counts.has(v.species))g.counts.set(v.species,0);}
 const linked=new Map(items.map(i=>[i.id,i]));
 for(const e of changes){
  if(e.kind==='release'||e.kind==='ordinaryRelease'){SPECIES.forEach(s=>unknown.add(s));continue;}
  if(e.color==null||!SPECIES[e.color])continue;
  const species=SPECIES[e.color],d=e.releaseDetail;
  if(e.kind==='hatch'&&(e.currentEvent||e.eventSeries||linked.get(e.seedId??'')?.detail.category==='event')){
   const known=activitySeries(e.eventSeries??'');if(!known||!known.colors.includes(e.color)){unknown.add(species);continue;}
   const g=group(known.category,known.id);g.counts.set(species,(g.counts.get(species)??0)+1);
  }else if(e.kind==='inventoryRelease'){
   if(!d||d.kind==='unknown'||d.kind==='event'&&(!d.category||!d.series)){unknown.add(species);continue;}
   if(d.kind==='event'&&d.category&&d.series){const g=group(d.category,d.series);g.counts.set(species,(g.counts.get(species)??0)-(e.quantity??0));}
  }
 }
 const reviewed=rosterReview(changes)?.groups.filter(g=>g.kind==='event')??[];
 for(const v of reviewed)group(v.category,v.series).counts.set(SPECIES[v.color],v.count);
 return [...groups.values()].map(g=>({id:g.category+'|'+g.id,name:g.name,partial:!g.complete,series:[{id:g.id,name:g.name,slots:SPECIES.filter(s=>g.counts.has(s)).map(species=>{
  const n=g.counts.get(species)??0,state:CollectionSlot['state']=(unreliable||unknown.has(species))&&!reviewed.some(v=>v.category===g.category&&v.series===g.id&&SPECIES[v.color]===species)||n<0?'unknown':n>0?'held':'missing';
  return {species,state,count:state==='held'?n:null};
 })}]}));
}
export function DecorCollectionGrid({census,account,uncertainSpecies=[],unresolvedGroups=[],unreliable=false,historical=false,changes=[],items=[],owned,eventCatalog=[]}:{census:FullCensus;account:AuditAccountId;uncertainSpecies?:string[];unresolvedGroups?:string[];unreliable?:boolean;historical?:boolean;changes?:SmartChange[];items?:SeedItem[];owned?:string[];eventCatalog?:{category:string;series:string;species:string;name:string}[]}){
 const [mode,setMode]=useState<'ordinary'|'event'>('ordinary'),[query,setQuery]=useState(''),[filter,setFilter]=useState<'all'|'missing'|'unknown'>('all');
 const a=census.accounts[account];
 const raw:CollectionGroup[]=mode==='ordinary'?collectionCards(a.families,{uncertainSpecies,unresolvedGroups:[...(a.unresolvedGroups??[]),...unresolvedGroups],unreliable}):eventCards(a,changes,items,historical?new Date(census.reviewedThrough):new Date(),unreliable,eventCatalog);
 const all:CollectionGroup[]=applyCollectionOwnership(raw,owned,{event:mode==='event'});
 const allSlots=all.flatMap(c=>c.series.flatMap(s=>s.slots)),count=allSlots.filter(s=>s.state==='held').length,missing=allSlots.filter(s=>s.state==='missing').length,unknown=allSlots.filter(s=>s.state==='unknown').length;
 const q=query.trim().toLowerCase(),rows=all.map(c=>({...c,series:c.series.filter(s=>(!q||[c.name,s.name,...s.slots.map(v=>SPECIES_LABEL[v.species as Species])].join(' ').toLowerCase().includes(q))) })).filter(c=>c.series.length&&(filter==='all'||c.series.some(s=>s.slots.some(v=>v.state===filter))));
 const stateLabel={held:owned?'曾取得':'已持有',missing:owned?'尚未確認取得':'未觀察',unknown:owned?'收藏待核對':'持有待核對'};
 return <section className="panel collection-grid-panel" aria-label="飾品圖鑑">
  <div className="collection-grid-heading"><div><h2>{ACCOUNT_LABEL[account]}・飾品圖鑑</h2><p>{owned?'已同步的歷史圖鑑；個體數量另依庫存盤點。':historical?'歷史盤點，非遊戲曾解鎖圖鑑。':'持有庫存與已同步紀錄，非遊戲曾解鎖圖鑑。'}</p></div><strong>{count}<small> / {allSlots.length} 款</small></strong></div>
  <div className="collection-progress" aria-label={'已確認'+stateLabel.held+' '+count+' 款'}><i style={{width:(allSlots.length?100*count/allSlots.length:0)+'%'}}/></div>
  <div className="collection-status-legend"><span className="is-held">✓ {stateLabel.held} {count}</span><span className="is-missing">— {stateLabel.missing} {missing}</span><span className="is-unknown">? {stateLabel.unknown} {unknown}</span></div>
  <div className="collection-controls"><div className="v2-subnav" role="group" aria-label="飾品類型"><button className={mode==='ordinary'?'active':''} aria-pressed={mode==='ordinary'} onClick={()=>{setMode('ordinary');setQuery('');setFilter('all')}}>一般飾品</button><button className={mode==='event'?'active':''} aria-pressed={mode==='event'} onClick={()=>{setMode('event');setQuery('');setFilter('all')}}>活動飾品</button></div><label className="collection-search"><span>搜尋飾品</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="餐廳、便利商店、廚師帽…"/></label><div className="v2-subnav" role="group" aria-label="收藏狀態">{(['all','missing','unknown'] as const).map(x=><button key={x} className={filter===x?'active':''} aria-pressed={filter===x} onClick={()=>setFilter(x)}>{x==='all'?'全部':x==='missing'?'只看缺款分類':stateLabel.unknown}</button>)}</div></div>
  {mode==='event'&&<p className="strategy-note">當期活動依已知系列顏色顯示；舊活動只列已有盤點證據的款式，不推定其他顏色缺少。</p>}
  <div className="collection-category-grid">{rows.map(c=>{
   const slots=c.series.flatMap(s=>s.slots),held=slots.filter(s=>s.state==='held').length;
   return <article className="collection-category-card" key={c.id}><header><DecorIcon category={mode==='event'?'event':c.id}/><div><h3>{c.name}</h3><small>{c.partial?'已盤點款式':held===slots.length?'已齊全':slots.some(s=>s.state==='unknown')?'有待核對':'未齊全'}</small></div><b>{held}/{slots.length}</b></header>{c.series.map(s=><div className="collection-series" key={s.id}>{(c.series.length>1||c.name!==s.name)&&<h4>{s.name}</h4>}<div className="collection-slots">{s.slots.map(v=><div key={v.species} className={'collection-slot is-'+v.state} aria-label={s.name+' '+SPECIES_LABEL[v.species as Species]+' '+stateLabel[v.state]+(v.count?' '+v.count+' 隻':'')} title={SPECIES_LABEL[v.species as Species]+' '+stateLabel[v.state]}><SpeciesIcon species={v.species}/><span>{SPECIES_LABEL[v.species as Species]}</span><small>{v.state==='held'?'✓'+(v.count&&v.count>1?' '+v.count:''):v.state==='missing'?'—':'?'}</small></div>)}</div></div>)}</article>
  })}</div>
  {!rows.length&&<p className="v2-empty">沒有符合條件的飾品分類。</p>}
  <p className="strategy-note">{owned?'「未登錄」不代表遊戲尚未解鎖；已登錄圖鑑不因放生消失。':'不盤點稀有款；「未觀察」是現有證據尚未看到普通款，而非確定遊戲圖鑑未解鎖。'}</p>
 </section>;
}

