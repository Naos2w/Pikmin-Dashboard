import React,{useState} from 'react';
import {CATALOG,CATEGORIES,CATALOG_DATE,CATALOG_SOURCES,CATALOG_UNCERTAINTY} from './decor-catalog.mjs';
import {ACCOUNT_LABEL,SPECIES,SPECIES_LABEL,SPECIES_COLOR,categoryLabel,seriesLabel,type AuditAccountId,type AuditView,type Species} from './ordinary-audit-model';
import {catalogRows,collectionSummary,seedPriorities} from './catalog-model';
import {seedTitle,seedTypeLabel,seedCategoryLabel,seedSeriesLabel,recordTime,type SeedItem,type ManualSeedling,type RecordAction} from './manual';
import {DecorManagement} from './ordinary-audit';
import './catalog.css';
import {DecorIcon,SpeciesIcon,ArtworkLink} from './visual-icons';
const statusLabel={held:'已辨識持有',missing:'盤點未見',uncertain:'款式待核對',unknown:'尚無庫存盤點'} as const;
const kindLabel={ordinary:'普通',rare:'稀有升級',weather:'天氣限定',regional:'地區限定'} as const;
const statusClass={held:'catalog-held',missing:'catalog-missing',uncertain:'catalog-uncertain',unknown:'catalog-uncertain'} as const;
const count=(a:number[])=>a.reduce((n,x)=>n+x,0);
function Color({species}:{species:Species}){return <span className="audit-species"><SpeciesIcon species={species}/>{SPECIES_LABEL[species]}</span>}
export function CatalogNeeds({view,account,onOpen}:{view:AuditView|null;account:AuditAccountId;onOpen:()=>void}){
 const s=collectionSummary(view,account);
 return <section className="panel audit-panel"><div className="audit-heading"><div><h2>圖鑑與收集需求</h2><p>普通款、稀有升級、天氣及地區限定分開；不與八色目標混算。</p></div><button className="audit-link" onClick={onOpen}>查看圖鑑 →</button></div><div className="audit-metrics">
  <div className="audit-metric"><span>參考目錄</span><strong>{s.total}</strong></div>
  <div className="audit-metric"><span>已辨識持有</span><strong>{view?s.held:'—'}</strong></div>
  <div className="audit-metric"><span>盤點未見</span><strong>{view?s.missing:'—'}</strong></div>
  <div className="audit-metric"><span>需核對</span><strong>{s.uncertain}</strong></div>
 </div><p className="footnote">缺款是相對於最近實際持有量，不代表歷史未解鎖。稀有升級不當成普通花苗需求。{view?.stale?' 盤點已過期，先重新核對再收集。':''}</p></section>
}
export function DecorWorkspace({view,account,initial='catalog'}:{view:AuditView|null;account:AuditAccountId;initial?:'catalog'|'inventory'}){
 const [tab,setTab]=useState<'catalog'|'inventory'>(initial);
 return <><div className="audit-segments" role="group" aria-label="飾品檢視"><button type="button" className={tab==='catalog'?'selected':''} aria-pressed={tab==='catalog'} onClick={()=>setTab('catalog')}>完整參考圖鑑</button><button type="button" className={tab==='inventory'?'selected':''} aria-pressed={tab==='inventory'} onClick={()=>setTab('inventory')}>實際持有與重複款</button></div>
 {tab==='catalog'?<CatalogCollection view={view} account={account}/>:view?<DecorManagement key={account} view={view} account={account}/>:<section className="panel"><h2>尚無有效逐款盤點</h2><p className="footnote">請切換最新狀態或完成手機盤點後同步。圖鑑目錄仍可查詢。</p></section>}</>;
}
export function CatalogCollection({view,account}:{view:AuditView|null;account:AuditAccountId}){
 const [query,setQuery]=useState(''),[category,setCategory]=useState('all'),[color,setColor]=useState('all'),[status,setStatus]=useState('all'),[kind,setKind]=useState('all'),[page,setPage]=useState(1);
 const {rows,unresolved}=catalogRows(view,account),s=collectionSummary(view,account);
 const filtered=rows.filter(v=>(category==='all'||v.category===category)&&(color==='all'||v.species===color)&&(status==='all'||v.status===status||(status==='uncertain'&&v.status==='unknown'))&&(kind==='all'||v.kind===kind)&&(!query.trim()||[v.categoryName,v.name,SPECIES_LABEL[v.species],v.category,v.series].join(' ').toLowerCase().includes(query.trim().toLowerCase())));
 const pageSize=60,max=Math.max(1,Math.ceil(filtered.length/pageSize)),current=Math.min(page,max);
 function change<T>(set:(x:T)=>void,value:T){set(value);setPage(1)}
 return <section className="panel audit-panel">
  <div className="audit-heading"><div><h2>{ACCOUNT_LABEL[account]}・飾品參考圖鑑</h2><p>{CATEGORIES.length} 個來源分類・{CATALOG.length} 款顏色與造型組合・資料查核 {CATALOG_DATE}</p></div></div>
  <div className="audit-info">此為外部遊戲目錄，不是官方 API 或手機圖鑑完整讀取。{CATALOG_UNCERTAINTY} 稀有造型及過去未辨識款式保留待核對；活動限定不列入普通缺款。圖示為本站原創簡化圖形；「原圖」另開 Pikipedia 原始圖稿頁面，「參考」則連到總圖鑑。</div>
  <div className="audit-metrics"><div className="audit-metric"><span>目錄款式</span><strong>{s.total}</strong></div><div className="audit-metric"><span>已辨識持有</span><strong>{view?s.held:'—'}</strong></div><div className="audit-metric"><span>盤點未見</span><strong>{view?s.missing:'—'}</strong></div><div className="audit-metric"><span>待核對</span><strong>{s.uncertain}</strong></div></div>
  {view&&<p className="footnote">原始盤點 {view.census.observedThrough.slice(0,16).replace('T',' ')}；{view.stale?'庫存有變動，結果僅供回查。':'含已核實的手動紀錄。'} 未對應目錄的歷史個體 {s.unresolved} 隻，另列待辨識。</p>}
  <div className="catalog-filters">
   <label>搜尋<input value={query} onChange={e=>change(setQuery,e.target.value)} placeholder="分類、款式、顏色"/></label>
   <label>來源分類<select value={category} onChange={e=>change(setCategory,e.target.value)}><option value="all">全部來源</option>{CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label>顏色<select value={color} onChange={e=>change(setColor,e.target.value)}><option value="all">全部顏色</option>{SPECIES.map(c=><option key={c} value={c}>{SPECIES_LABEL[c]}</option>)}</select></label>
   <label>收藏狀態<select value={status} onChange={e=>change(setStatus,e.target.value)}><option value="all">全部</option><option value="held">已辨識持有</option><option value="missing">盤點未見</option><option value="uncertain">待核對</option></select></label>
   <label>款式性質<select value={kind} onChange={e=>change(setKind,e.target.value)}><option value="all">全部款式</option>{Object.entries(kindLabel).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
  </div>
  <p className="audit-result-count">共 {filtered.length} 款・第 {current} / {max} 頁</p>
  <div className="table-wrap"><table className="catalog-table"><thead><tr><th>分類</th><th>款式</th><th>種類</th><th>性質</th><th>持有</th><th>狀態</th></tr></thead><tbody>{filtered.slice((current-1)*pageSize,current*pageSize).map(v=><tr key={v.category+'|'+v.series+'|'+v.species}><td>{v.categoryName}</td><td><span className="catalog-name"><DecorIcon category={v.category} series={v.series}/><span>{v.name}</span><ArtworkLink category={v.category} series={v.series} species={v.species}/></span></td><td><Color species={v.species}/></td><td>{kindLabel[v.kind]}</td><td>{v.count??'—'}</td><td className={statusClass[v.status]}>{statusLabel[v.status]}</td></tr>)}</tbody></table></div>
  {!filtered.length&&<p className="audit-empty">沒有符合條件的款式。</p>}
  <div className="catalog-pagination"><button className="refresh" disabled={current===1} onClick={()=>setPage(current-1)}>上一頁</button><span>{current} / {max}</span><button className="refresh" disabled={current===max} onClick={()=>setPage(current+1)}>下一頁</button></div>
  {unresolved.length>0&&<details className="catalog-unresolved"><summary>舊盤點待確認造型・{unresolved.length} 組</summary><p className="footnote">這些個體保留在原始庫存，不強行對應圖鑑或視為不存在。</p><div className="table-wrap"><table><thead><tr><th>來源</th><th>原始款式</th><th>種類</th><th>數量</th></tr></thead><tbody>{unresolved.map(v=><tr key={v.category+'|'+v.series+'|'+v.species}><td>{categoryLabel(v.category)}</td><td><span className="catalog-name"><DecorIcon category={v.category} series={v.series}/><span>{seriesLabel(v.series)}</span><ArtworkLink category={v.category} series={v.series} species={v.species}/></span></td><td><Color species={v.species}/></td><td>{v.count}</td></tr>)}</tbody></table></div></details>}
  <div className="catalog-sources"><span>參考資料：</span>{CATALOG_SOURCES.map(s=><a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.name}</a>)}</div>
 </section>
}
function AcquiredDecor({item,account,editable,onRecord}:{item:SeedItem;account:AuditAccountId;editable:boolean;onRecord:(a:RecordAction)=>void}){
 const [category,setCategory]=useState(item.detail.category==='other'?'':item.detail.category),[series,setSeries]=useState(''),[confirmed,setConfirmed]=useState(false);
 const choices=CATALOG.filter(v=>v.category===category&&v.species===SPECIES[item.hatchedColor??-1]&&v.kind!=='rare');
 return <div className="catalog-acquire"><div className="catalog-filters two"><label>實際飾品來源<select value={category} disabled={item.detail.category!=='other'} onChange={e=>{setCategory(e.target.value);setSeries('')}}><option value="">選擇來源</option>{CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>實際佩戴款式<select value={series} onChange={e=>setSeries(e.target.value)}><option value="">選擇已確認款式</option>{choices.map(v=><option key={v.series} value={v.series}>{v.name}</option>)}</select></label></div><label className="record-toggle"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>已在遊戲確認佩戴此飾品</label><button className="primary-action" disabled={!editable||!confirmed||!choices.some(x=>x.series===series)} onClick={()=>{setConfirmed(false);onRecord({account,kind:'seedDecorated',seedId:item.id,category,series,confirmed:true})}}>加入飾品待同步</button></div>
}
export function SeedInventory({view,account,seeds,items,queuedIds=[],editable,onRecord}:{view:AuditView|null;account:AuditAccountId;seeds?:ManualSeedling;items:SeedItem[];queuedIds?:string[];editable:boolean;onRecord:(a:RecordAction)=>void}){
 const {rows}=catalogRows(view,account),priorities=seedPriorities(items,rows);
 const stored=seeds?count(seeds.stored)+seeds.gold+seeds.large:null,planted=seeds?count(seeds.planted)+(seeds.plantedGold??0)+(seeds.plantedLarge??0):null;
 const identifiedStored=items.filter(x=>x.stage==='stored').length,identifiedPlanted=items.filter(x=>x.stage==='planted').length;
 const hatched=items.filter(x=>x.stage==='hatched');
 const [filter,setFilter]=useState<'all'|'stored'|'planted'|'hatched'>('all');
 const sorted=[...priorities].sort((a,b)=>{const p:Record<string,number>={matching:0,potential:1,review:2,held:3,unclassified:4};return p[a.status]-p[b.status]||a.item.recordedAt.localeCompare(b.item.recordedAt)});
 const label:Record<string,string>={matching:'對應未見款式',potential:'可能補款',review:'待核對',held:'已見款式',unclassified:'未分類／活動'};
 return <section className="panel audit-panel">
  <div className="audit-heading"><div><h2>花苗來源與培養佇列</h2><p>已取得、已種植、已孵化分開；與原有花苗總庫存連動。</p></div></div>
  <div className="audit-metrics"><div className="audit-metric"><span>未種植</span><strong>{stored??'—'}</strong><small>已辨識 {identifiedStored}</small></div><div className="audit-metric"><span>已種植</span><strong>{planted??'—'}</strong><small>已辨識 {identifiedPlanted}</small></div><div className="audit-metric"><span>來源未辨識</span><strong>{stored===null||planted===null?'—':stored+planted-identifiedStored-identifiedPlanted}</strong></div><div className="audit-metric"><span>可能補款花苗</span><strong>{view?priorities.filter(v=>v.missing.length>0).length:'—'}</strong></div></div>
  <p className="audit-info">既有庫存不會被自動猜測來源。請在上方「辨識現有花苗來源」補登；花苗可能隨機孵化，不會先扣除缺款。重新完整盤點後，舊辨識紀錄保留在歷史，需重新確認尚存花苗的身分。</p>
  <div className="audit-segments" role="group" aria-label="花苗狀態">{([['all','全部'],['stored','未種植'],['planted','已種植'],['hatched','已孵化']] as const).map(([id,name])=><button type="button" key={id} aria-pressed={filter===id} className={filter===id?'selected':''} onClick={()=>setFilter(id)}>{name}</button>)}</div>
  {(filter!=='hatched')&&sorted.filter(x=>filter==='all'||x.item.stage===filter).map(({item,options,missing,status})=><div className="seed-card" key={item.id}><div><span className="seed-icon-title"><DecorIcon category={item.detail.category} series={item.detail.series}/><strong>{seedTitle(item)}</strong></span><p>{seedTypeLabel(item.seedType)} · {item.stage==='stored'?'未種植':'已種植'} · {recordTime(item.recordedAt)}</p></div><div className="seed-priority"><strong>{label[status]}</strong>{options.length>0&&<p>可能款式 {options.length}・其中未見 {missing.length}</p>}</div></div>)}
  {(filter==='all'||filter==='hatched')&&hatched.map(item=><details className="seed-card seed-hatched" key={item.id}><summary><div><span className="seed-icon-title"><DecorIcon category={item.detail.category} series={item.detail.series}/><strong>{seedTitle(item)}</strong></span><p>已孵化 · {item.hatchedColor!==undefined?SPECIES_LABEL[SPECIES[item.hatchedColor]]:'顏色未定'} · {item.hatchedAt?recordTime(item.hatchedAt):''}</p></div><span>{queuedIds.includes(item.id)?'飾品待同步':item.identityUncertain?'個體身分待核對':item.currentEvent?'當期活動':item.result?.status==='decorated'?seedSeriesLabel(item.result.category,item.result.series):item.result?.status==='unadorned'?'待取得飾品':'結果待核對'}</span></summary>{!queuedIds.includes(item.id)&&item.result?.status==='unadorned'&&!item.currentEvent&&!item.identityUncertain&&item.detail.category!=='event'&&<AcquiredDecor item={item} account={account} editable={editable} onRecord={onRecord}/>}</details>)}
  {items.filter(x=>filter==='all'||x.stage===filter).length===0&&<p className="audit-empty">目前沒有此狀態的已辨識花苗。既有未辨識花苗仍在總庫存。</p>}
 </section>
}
