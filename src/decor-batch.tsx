import React,{useState} from 'react';
import {CATALOG,CATEGORIES} from './decor-catalog.mjs';
import {SPECIES_LABEL,ACCOUNT_LABEL,type AuditAccountId} from './ordinary-audit-model';
import {SpeciesIcon,DecorIcon} from './visual-icons';
import type {RecordAction} from './manual';
import type {FamilyRow} from './full-census';
import './decor-batch.css';
const key=(v:{category:string;series:string;species:string})=>[v.category,v.series,v.species].join('|');
export function DecorBatch({account,owned,eventCatalog=[],holdings,editable,onRecord,onUndo}:{account:AuditAccountId;owned:string[];eventCatalog?:NonNullable<import('./manual').SyncState<unknown,unknown>['decorCatalog']>;holdings?:FamilyRow[];editable:boolean;onRecord:(a:RecordAction)=>void;onUndo?:()=>void}){
 const [category,setCategory]=useState(CATEGORIES[0].id),[selected,setSelected]=useState<string[]>([]),[filter,setFilter]=useState('all'),[editing,setEditing]=useState(false);
 const known=new Set(owned),pending=selected.filter(k=>!known.has(k)),held=new Map(holdings?.map(v=>[key(v),v.ordinary])??[]);
 const all=[...CATALOG,...eventCatalog];
 const rows=all.filter(v=>(category==='event-history'?v.kind==='event':v.category===category&&v.kind!=='event')&&(filter==='all'||(filter==='owned')===known.has(key(v))));
 const groups=[...new Set(rows.map(v=>v.series))];
 return <section className="panel audit-panel decor-dex"><div className="audit-heading"><div><h2>{ACCOUNT_LABEL[account]}・歷史飾品圖鑑</h2><p>已確認取得 {known.size} / {all.length} 款已知目錄。放生不會清除紀錄。</p></div><button className="refresh" disabled={!editable} onClick={()=>{setEditing(!editing);setSelected([])}}>{editing?'取消編輯':'批次更新'}</button></div>
 <div className="catalog-filters two"><label>來源分類<select value={category} onChange={e=>setCategory(e.target.value)}>{CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}{eventCatalog.length>0&&<option value="event-history">活動限定（已知款式）</option>}</select></label><label>收藏狀態<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部</option><option value="owned">已取得</option><option value="missing">尚未確認取得</option></select></label></div>
 {groups.map(series=><div className="dex-family" key={series}><h3><DecorIcon category={category} series={series}/>{rows.find(v=>v.series===series)?.name}</h3><div className="dex-colors">{rows.filter(v=>v.series===series).map(v=>{const k=key(v),acquired=known.has(k),n=v.kind==='rare'||v.kind==='event'?undefined:holdings?(held.get(k)??0):undefined;return <label className={'dex-tile '+(acquired?'acquired':'')+(pending.includes(k)?' pending':'')} key={k}><div className="dex-art"><DecorIcon category={v.category} series={v.series}/><SpeciesIcon species={v.species}/></div><span>{SPECIES_LABEL[v.species]}</span><small className="dex-status">{acquired?'✓ 已取得':'○ 未確認'}</small><small>{n===undefined?'持有待核對':'持有 '+n}</small>{editing&&!acquired&&<input aria-label={'補登 '+v.name+' '+SPECIES_LABEL[v.species]} type="checkbox" checked={pending.includes(k)} disabled={!editable} onChange={e=>setSelected(old=>e.target.checked?[...old,k]:old.filter(x=>x!==k))}/>}</label>})}</div></div>)}
 {editing&&<div className="dex-actions"><p>待新增 {pending.length} 款（跨分類保留選取）</p><button className="refresh" onClick={()=>setSelected(old=>[...new Set([...old,...rows.map(key).filter(k=>!known.has(k))])])}>全選目前缺款</button> <button className="refresh" onClick={()=>setSelected([])}>清除</button> <button className="primary-action" disabled={!editable||!pending.length||pending.length>200} onClick={()=>onRecord({account,kind:'decorBatch',keys:pending})}>儲存 {pending.length} 款</button></div>}{onUndo&&<button className="refresh" disabled={!editable} onClick={onUndo}>復原最近批次</button>}</section>
}
