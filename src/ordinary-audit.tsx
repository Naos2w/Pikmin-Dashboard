import React,{useMemo,useState} from 'react';
import {ACCOUNT_IDS,ACCOUNT_LABEL,SPECIES,SPECIES_LABEL,SPECIES_COLOR,ROAD_VARIANTS,categoryLabel,seriesLabel,key,missingVariants,liveRows,friendshipLabel,type AuditView,type AuditAccountId,type Species,type LiveIndividual} from './ordinary-audit-model';
import './ordinary-audit.css';
import {DecorIcon,SpeciesIcon,ArtworkLink} from './visual-icons';
const fmt=(s:string)=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(s));
function SpeciesDot({species}:{species:Species}){return <span className="audit-species"><SpeciesIcon species={species}/>{SPECIES_LABEL[species]}</span>}
function Metric({label,n,sub}:{label:string;n:number|string;sub?:string}){return <div className="audit-metric"><span>{label}</span><strong>{n}</strong>{sub&&<small>{sub}</small>}</div>}
export function AuditSource({view}:{view:AuditView}){
 return <div className="audit-source"><span>實測飾品盤點</span><strong>{fmt(view.census.observedThrough)}</strong><span>{view.stale?'需重新核對':'已同步盤點'}</span>{view.stale&&<p>{view.staleReason}</p>}<p>{view.ledger&&(view.ledger.recorded||view.ledger.eventHatches||view.ledger.ordinaryHatches||view.ledger.decorAcquisitions)?`以手機實測為基準，已套用 ${view.ledger.recorded} 筆放生、${view.ledger.eventHatches} 筆當期活動孵化、${view.ledger.ordinaryHatches??0} 筆普通孵化及 ${view.ledger.decorAcquisitions??0} 筆後續飾品取得登記；不代表即時遊戲狀態。`:'這是手機盤點時的實際持有量；不代表此刻即時遊戲狀態。'}</p></div>;
}
export function AuditOverview({view,capacity,onDecor,onRelease,projectedTotals}:{view:AuditView;capacity:number;onDecor:(id:AuditAccountId)=>void;onRelease:(id:AuditAccountId)=>void;projectedTotals?:Record<AuditAccountId,number>}){
 const t=view.census.totals;
 return <section className="panel audit-panel">
  <div className="audit-heading"><div><h2>飾品收藏總覽</h2><p>普通飾品：同色、同款保留一隻；最愛與唯一款獨立保護。</p></div><span className="audit-muted">最近一次逐款盤點</span></div>
  <AuditSource view={view}/>
  <div className="audit-metrics"><Metric label={view.ledger&&(view.ledger.recorded||view.ledger.eventHatches||view.ledger.ordinaryHatches||view.ledger.decorAcquisitions)?"盤點＋後續登記":"實際盤點庫存"} n={t.rosterTotal} sub={view.ledger&&(view.ledger.recorded||view.ledger.eventHatches||view.ledger.ordinaryHatches||view.ledger.decorAcquisitions)?"原始實測 "+view.observedCensus.totals.rosterTotal+" 隻":undefined}/><Metric label="普通飾品" n={t.ordinaryDecorated}/><Metric label="各帳號不同款式合計" n={t.distinctHeldSum}/><Metric label="重複個體" n={t.duplicates}/></div>
  <div className="audit-account-grid">{ACCOUNT_IDS.map(id=>{const a=view.census.accounts[id];const actual=a.rosterTotal;return <article className="audit-account" key={id}>
   <div className="audit-account-head"><strong>{ACCOUNT_LABEL[id]}</strong><span>剩餘 {capacity-actual} 格</span></div>
   <div className="audit-big">{actual}<small> / {capacity}</small></div>
   <div className="audit-meter" role="img" aria-label={'普通飾品 '+a.ordinaryDecorated+' 隻，其他或未佩戴 '+a.otherOrUnadorned+' 隻，剩餘 '+(capacity-actual)+' 格'}><i style={{width:100*a.distinctHeld/capacity+'%'}}/><i className="duplicate" style={{width:100*a.duplicates/capacity+'%'}}/><i className="other" style={{width:100*a.otherOrUnadorned/capacity+'%'}}/></div>
   <dl><div><dt>實際持有不同款式</dt><dd>{a.distinctHeld}</dd></div><div><dt>重複</dt><dd>{a.duplicates}</dd></div><div><dt>非最愛候選</dt><dd>{a.nonfavoriteCandidates}</dd></div>{view.dex[id]!==undefined&&<div><dt>圖鑑歷史解鎖</dt><dd>{view.dex[id]}</dd></div>}</dl>
   {projectedTotals&&projectedTotals[id]!==actual&&<p className="audit-muted">手動紀錄推算：{projectedTotals[id]} 隻（另計）</p>}
   <div className="audit-actions"><button onClick={()=>onDecor(id)}>查看款式 →</button><button onClick={()=>onRelease(id)}>查看候選 →</button></div>
  </article>})}</div>
  <div className="audit-legend"><span><i/>各款保留 1 隻</span><span><i className="duplicate"/>重複個體</span><span><i className="other"/>其他或未佩戴</span></div>
 </section>
}
export function MissingDecorPanel({view,account,compact=false,onOpen}:{view:AuditView;account:AuditAccountId;compact?:boolean;onOpen?:()=>void}){
 const missing=missingVariants(view,account);const verified=missing.filter(x=>x.scope==='verified');const clues=missing.filter(x=>x.scope==='clue');
 return <section className="panel audit-panel">
  <div className="audit-heading"><div><h2>{compact?'缺款花苗需求':'收藏缺款與收集線索'}</h2><p>按飾品款式收集，與下方八色數量目標獨立。已有花苗不代表已取得指定款式。</p></div>{onOpen&&<button className="audit-link" onClick={onOpen}>查看全部 →</button>}</div>
  <div className="audit-metrics two"><Metric label="已核實路邊缺款" n={verified.length} sub="32 款完整範圍"/><Metric label="其他帳號已見款式線索" n={clues.length} sub="非完整圖鑑缺款"/></div>
  <div className="audit-mini-list">{verified.length?verified.map(v=><span key={key(v)}><SpeciesDot species={v.species}/>{seriesLabel(v.series)}</span>):<p>此帳號的路邊 32 款均已持有。</p>}</div>
  {compact?<p className="footnote">未盤點花苗的精確飾品來源，本區不扣抵已取得或已種植花苗。詳細款式及其他收集線索在飾品管理頁查詢。</p>:<><div className="audit-subheading"><h3>其他收集線索</h3><p>其他帳號曾實際持有、此帳號當次未見的已命名款式。造型或分類待核對的資料不當成確定缺款。</p></div><div className="table-wrap"><table className="audit-table"><thead><tr><th>分類</th><th>款式</th><th>種類</th><th>狀態</th></tr></thead><tbody>{clues.map(v=><tr key={key(v)}><td>{categoryLabel(v.category)}</td><td><span className="audit-decor-name"><DecorIcon category={v.category} series={v.series}/><span>{seriesLabel(v.series)}</span><ArtworkLink category={v.category} series={v.series} species={v.species}/></span></td><td><SpeciesDot species={v.species}/></td><td>待核對收集需求</td></tr>)}</tbody></table></div>{clues.length===0&&<p className="footnote">沒有其他已觀察的收集線索。</p>}</>}
 </section>
}
type Filter='all'|'duplicate'|'candidate'|'missing';
export function DecorManagement({view,account}:{view:AuditView;account:AuditAccountId}){
 const [filter,setFilter]=useState<Filter>('all'),[query,setQuery]=useState(''),[category,setCategory]=useState('all'),[color,setColor]=useState('all');
 const a=view.census.accounts[account];const missing=missingVariants(view,account);
 const choices=useMemo(()=>Array.from(new Set([...a.variants.map(v=>v.category),...missing.map(v=>v.category)])).sort((x,y)=>categoryLabel(x).localeCompare(categoryLabel(y),'zh-Hant')),[a,view,account]);
 const rows=a.variants.filter(v=>v.count>0).map(v=>({...v,scope:null as null|'verified'|'clue'}));
 const full=filter==='missing'?missing.map(v=>({...v,count:0,extra:0,nonfavoriteExtra:0,protectedOrFavorite:null})):rows.filter(v=>filter==='all'||(filter==='duplicate'?v.extra>0:v.nonfavoriteExtra>0));
 const display=full.filter(v=>(category==='all'||v.category===category)&&(color==='all'||v.species===color)&&(!query.trim()||[categoryLabel(v.category),seriesLabel(v.series),SPECIES_LABEL[v.species],v.category,v.series].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))).sort((x,y)=>categoryLabel(x.category).localeCompare(categoryLabel(y.category),'zh-Hant')||seriesLabel(x.series).localeCompare(seriesLabel(y.series),'zh-Hant')||SPECIES.indexOf(x.species)-SPECIES.indexOf(y.species));
 return <>
  <section className="panel audit-panel">
   <div className="audit-heading"><div><h2>{ACCOUNT_LABEL[account]}・普通飾品</h2><p>每色每款保留一隻；不按貼紙文字拆分。三葉草／四葉幸運草、不同造型分開統計。</p></div></div>
   <AuditSource view={view}/>
   <div className="audit-metrics"><Metric label="普通飾品" n={a.ordinaryDecorated}/><Metric label="不同持有款式" n={a.distinctHeld}/><Metric label="重複" n={a.duplicates}/><Metric label="非最愛候選" n={a.nonfavoriteCandidates}/></div>
   <div className="audit-subheading"><h3>路邊收藏矩陣</h3><p>每色四款，共 32 款；格內顯示實際持有數。0 代表當次未持有，重複數不等於可直接放生。</p></div>
   <div className="table-wrap"><table className="audit-road-table"><thead><tr><th>種類</th>{ROAD_VARIANTS.map(v=><th key={v}><DecorIcon category="roadside" series={v} small/>{seriesLabel(v)}</th>)}<th>重複</th></tr></thead><tbody>{SPECIES.map(s=>{const values=ROAD_VARIANTS.map(v=>a.variants.find(x=>x.category==='roadside'&&x.series===v&&x.species===s)?.count??0);return <tr key={s}><td><SpeciesDot species={s}/></td>{values.map((n,i)=><td key={i} className={n===0?'audit-missing-cell':n>1?'audit-extra-cell':''}>{n}</td>)}<td>{values.reduce((t,n)=>t+Math.max(0,n-1),0)}</td></tr>})}</tbody></table></div>
  </section>
  <section className="panel audit-panel">
   <div className="audit-heading"><div><h2>逐款飾品清單</h2><p>依實際持有款式顯示。部分單一造型名稱尚待核對。</p></div></div>
   <div className="audit-filterbar"><div className="audit-segments" role="group" aria-label="清單類型">{([['all','全部持有'],['duplicate','重複'],['candidate','非最愛候選'],['missing','缺款／線索']] as const).map(([id,label])=><button key={id} type="button" aria-pressed={filter===id} className={filter===id?'selected':''} onClick={()=>setFilter(id)}>{label}</button>)}</div><div className="audit-search"><label><span>搜尋</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="飾品、顏色或地點分類"/></label><label><span>分類</span><select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">所有分類</option>{choices.map(c=><option key={c} value={c}>{categoryLabel(c)}</option>)}</select></label><label><span>種類</span><select value={color} onChange={e=>setColor(e.target.value)}><option value="all">全部顏色</option>{SPECIES.map(s=><option key={s} value={s}>{SPECIES_LABEL[s]}</option>)}</select></label></div></div>
   <p className="audit-result-count">顯示 {display.length} 款{filter==='missing'?'（僅已核實缺款及跨帳號收集線索）':''}</p>
   <div className="table-wrap"><table className="audit-table"><thead><tr><th>分類</th><th>款式</th><th>種類</th><th>持有</th><th>重複</th><th>非最愛候選</th><th>狀態</th></tr></thead><tbody>{display.map(v=><tr key={key(v)}><td>{categoryLabel(v.category)}</td><td><span className="audit-decor-name"><DecorIcon category={v.category} series={v.series}/><span>{seriesLabel(v.series)}</span><ArtworkLink category={v.category} series={v.series} species={v.species}/></span></td><td><SpeciesDot species={v.species}/></td><td className="audit-number">{v.count}</td><td className={v.extra?'audit-extra-cell':''}>{v.extra}</td><td>{v.nonfavoriteExtra}</td><td>{v.scope==='verified'?'缺款':v.scope==='clue'?'收集線索':v.extra>0?(v.extra-v.nonfavoriteExtra>0?'部分需保護':'待個體確認'):'唯一保留'}</td></tr>)}</tbody></table></div>
   {!display.length&&<p className="audit-empty">沒有符合條件的款式。可清除搜尋或變更篩選。</p>}
   <p className="footnote">最愛／待確認重複共 {a.favoriteOrProtectedDuplicates} 隻，不會自動取消最愛或移除。缺款不包含未核實的全圖鑑。</p>
  </section>
 </>
}
function Individual({person,label}:{person:LiveIndividual;label:string}){
 return <div className="audit-individual"><span className="audit-muted">{label}</span><strong>{person.name}</strong><span>{friendshipLabel(person.visibleFriendship)} · {person.favorite?'已標最愛':'未標最愛'}</span><span>發現日 {person.discovered} · {person.steps.toLocaleString('zh-TW')} 步</span><span>{person.addToSquadEnabled?'核對時可按加進隊伍':'核對時加入隊伍按鈕灰色'}</span></div>;
}
export function ReleaseManagement({view,account,capacity,reserve,editable,onRecord,onUndo,undoId,queuedIds=[]}:{view:AuditView;account:AuditAccountId;capacity:number;reserve:number;editable:boolean;onRecord:(auditId:string,candidateId:string)=>void;onUndo:()=>void;undoId:string|null;queuedIds?:string[]}){
 const [mode,setMode]=useState<'all'|'priority'|'hold'|'pending'|'recorded'>('all');
 const [confirm,setConfirm]=useState<string|null>(null);
 const a=view.census.accounts[account],review=view.review,live=liveRows(review,account),pending=review?.accounts[account]?.candidates.filter(c=>!c.stageOneShortlist||!live.length)??[];
 const getRecord=(x:typeof live[number])=>view.ledger?.candidates.find(c=>c.account===account&&c.species===x.species&&c.series===x.series&&c.evidence===x.candidate.evidence&&c.name===x.candidate.name&&c.discovered===x.candidate.discovered&&c.steps===x.candidate.steps);
 const done=live.filter(x=>getRecord(x)?.recorded).length;
 const ready=(x:typeof live[number])=>!getRecord(x)?.recorded&&!queuedIds.includes(getRecord(x)?.id??'')&&(view.ledger?getRecord(x)?.canRecord===true:x.priority&&!view.stale);
 const p=live.filter(ready).length,hold=live.length-done-p;
 const need=Math.max(0,a.rosterTotal-(capacity-reserve));
 return <section className="panel audit-panel">
  <div className="audit-heading"><div><h2>{ACCOUNT_LABEL[account]}・新版放生候選</h2><p>同款已存在保留者，優先非最愛、友好度較低的個體。只提供核對名單，不操作遊戲。</p></div></div>
  <AuditSource view={view}/>
  <div className="audit-metrics"><Metric label="重複普通飾品" n={a.duplicates}/><Metric label="非最愛候選" n={a.nonfavoriteCandidates}/><Metric label="首批已核對" n={live.length}/><Metric label="已登記／暫緩" n={done+" / "+hold}/></div>
  <div className="audit-capacity"><div><span className="audit-muted">目前帳面剩餘</span><strong>{capacity-a.rosterTotal} 格</strong></div><div><span className="audit-muted">達到預留 {reserve} 格需整理</span><strong>{need} 隻</strong></div><div><span className="audit-muted">首批優先候選</span><strong>{p} 隻</strong></div></div>
  <p className="audit-info">請先在遊戲確認名稱、發現日、最愛及同款保留者，完成實際放生後才登記。登記只更新網站，不控制手機。唯一款、最愛、暫緩及未核對個體禁止登記。</p>
  {(!view.ledger||view.stale)&&<p className="notice">目前未能核對新版放生紀錄或盤點已過期，暫停登記；保留已完成紀錄。</p>}
  <div className="undo-row"><button className="refresh" disabled={!editable||!undoId} onClick={onUndo}>復原最近一批新版放生登記</button></div>
  {review?.priorityLiveVerification&&<p className="audit-muted">個體詳情核對：{fmt(review.priorityLiveVerification.observedThrough)}</p>}
  <div className="audit-segments" role="group" aria-label="候選篩選">{([['all','全部'],['priority','優先'],['hold','暫緩'],['pending','待個體確認'],['recorded','已登記']] as const).map(([id,label])=><button key={id} aria-pressed={mode===id} className={mode===id?'selected':''} onClick={()=>setMode(id)}>{label}</button>)}</div>
  {mode!=='pending'&&live.filter(x=>mode==='all'||(mode==='recorded'?getRecord(x)?.recorded:mode==='priority'?ready(x):!getRecord(x)?.recorded&&!ready(x))).map(x=>{
   const record=getRecord(x),id=record?.id??x.candidate.name+'|'+x.candidate.discovered+'|'+x.candidate.steps;
   const recorded=record?.recorded===true,allowed=!!view.ledger&&!view.stale&&record?.canRecord===true&&editable&&!queuedIds.includes(id);
   return <details className="audit-candidate" key={id}><summary><SpeciesDot species={x.species}/><div><span className="seed-icon-title"><DecorIcon category={record?.category??"other"} series={x.series} small/><strong>{seriesLabel(x.series)} · {x.candidate.name}</strong></span><span>{friendshipLabel(x.candidate.visibleFriendship)} · 未標最愛</span></div><span className={recorded||ready(x)?'audit-ready':'audit-hold'}>{recorded?'已登記':queuedIds.includes(id)?'待同步':ready(x)?'可登記候選':'暫緩'}</span></summary><div className="audit-individual-grid"><Individual person={x.candidate} label="候選個體"/><Individual person={x.keeper} label="同款保留者"/></div>
    <div className="audit-record-actions">{recorded?<span>已從帳面庫存與同款數量扣除；可復原最近一筆登記。</span>:confirm===id?<><p>確認已在遊戲實際放生「{x.candidate.name}」？此操作會扣除網站庫存 1 隻。</p><button className="refresh" onClick={()=>setConfirm(null)}>取消</button><button className="primary-action" disabled={!allowed} onClick={()=>{if(!allowed||!record||!view.ledger)return;setConfirm(null);onRecord(view.ledger.auditId,record.id);}}>加入放生清單</button></>:<><span>{record?.blockReason||'請確認遊戲狀態後再登記。'}</span><button className="primary-action" disabled={!allowed} onClick={()=>setConfirm(id)}>登記已放生</button></>}</div>
   </details>
  })}
  {(mode==='all'||mode==='pending')&&<><div className="audit-subheading"><h3>尚待逐隻確認 · {pending.length} 隻</h3><p>依保存截圖辨識，非即時可放生清單。名稱可能截斷。</p></div>{pending.map(x=><div className="audit-candidate pending" key={x.id}><SpeciesDot species={x.species}/><div><span className="seed-icon-title"><DecorIcon category={x.category} series={x.series} small/><strong>{categoryLabel(x.category)}・{seriesLabel(x.series)}</strong></span><span>{x.displayName} · {x.location}</span></div><span className="audit-muted">待確認</span></div>)}</>}
  {!review&&<p className="audit-empty">尚無與這次逐款盤點相符的個體候選紀錄。</p>}
  <p className="footnote">本頁不追蹤蘑菇工作力。最愛、唯一款及稀有變體仍保護；八色數量、活動與剩餘容量由庫存及培養管理頁分開管理。</p>
 </section>
}
