import React from 'react';
import {transitionOrdinary,elementIndices} from './management-summary.mjs';
import type {DailyPlan} from './daily-checklist-model';
import {COLOR_LABELS,type AccountId} from './manual';
import {SpeciesIcon} from './visual-icons';
import './management-overview.css';

const ids=['main','c1','c2'] as const;
const names={main:'主帳號',c1:'C1',c2:'C2'};
export type InventoryTotals=Record<AccountId,{counts?:number[];total:number}>;
export function ManagementOverview({plan,account,capacity,inventory}:{plan?:DailyPlan|null;account:AccountId;capacity:number;inventory?:InventoryTotals}){
 const countsFor=(id:AccountId)=>{
  const v=inventory?.[id],counts=v?.counts;
  return counts?.length===8&&counts.every(n=>Number.isInteger(n)&&n>=0)&&counts.reduce((n,x)=>n+x,0)===v?.total?counts:null;
 };
 const summaryFor=(id:AccountId)=>{const m=plan?.accounts[id].management,c=countsFor(id);return m&&(!c||c.every((n,i)=>n===m.counts[i]))?m:null;};
 const m=summaryFor(account),currentCounts=countsFor(account)??m?.counts;
 return <section className="panel management-overview" aria-label="種類配置">
  <div className="management-heading"><div><h3>三帳號配置</h3><p>比對常駐目標與元素戰力。</p></div></div>
  <div className="management-kpis">{ids.map(id=>{
   const a=plan?.accounts[id],s=summaryFor(id),live=countsFor(id),total=live?inventory?.[id].total:s?.total??inventory?.[id].total,deficit=s?.ordinary.filter((n,i)=>n!==null&&n<transitionOrdinary[i]).length,unknown=s?.ordinary.filter(n=>n===null).length;
   return <div key={id} className={'management-kpi '+(id===account?'is-current':'')}><span>{names[id]}</span><strong>{total??'—'}<small> / {capacity}</small></strong><div className="v3-account-progress"><i style={{width:(total!==undefined?Math.min(100,100*total/capacity):0)+'%'}}/></div><small>剩 {total!==undefined?Math.max(0,capacity-total):a?.freeSlots??'—'} 格 · 花苗剩 {a?.available?a.seedFree:'—'}</small><small>元素 {live?elementIndices.filter(c=>live[c]>=(s?.elementMinimum??40)).length:s?.elementReady??'—'}/5 · {s?unknown?'常駐待核對':deficit?deficit+' 色不足':'常駐達標':'常駐待核對'}</small></div>
  })}</div>
  <details className="management-config"><summary><strong>{names[account]}・常駐種類差額</strong><span>展開八色配置</span></summary><div className="v3-config-header"><span>目前常駐 / 目標</span><span>差額</span></div>
  <div className="v3-color-grid">{COLOR_LABELS.map((label,c)=>{
   const bounds=m?.transition?.bounds[c],n=m?.ordinary[c]??(bounds&&bounds.min===bounds.max?bounds.min:null),total=currentCounts?.[c]??null,target=transitionOrdinary[c],delta=n===null?null:n-target,element=elementIndices.includes(c),elementTarget=m?.elementMinimum??40;
   return <article className="v3-color-card" key={label}><div className="v3-color-label"><SpeciesIcon speciesIndex={c}/><strong>{label}</strong><span className={'v3-delta '+(delta===null?'unknown':delta<0?'lack':delta>0?'surplus':'equal')}>{delta===null?(bounds&&bounds.max<target?'−'+(target-bounds.max)+' 以上':bounds&&bounds.min>target?'+'+(bounds.min-target)+' 以上':'—'):delta<0?'−'+(-delta):delta>0?'+'+delta:'達標'}</span></div><div className="v3-color-value"><strong>{total??'—'}</strong><small> 隻總庫存</small></div><div className="v3-color-ordinary"><strong>常駐 {n??(bounds?bounds.min+'–'+bounds.max:'—')} / {target}</strong><span>{delta===null?(bounds&&bounds.max<target?'至少缺 '+(target-bounds.max)+' 隻':bounds&&bounds.min>target?'至少多 '+(bounds.min-target)+' 隻':'分類數量未確認'):delta<0?'少 '+(-delta)+' 隻':delta>0?'多 '+delta+' 隻':'符合'}</span></div>{element&&<small className="v3-color-total">元素目標 {elementTarget}{total!==null&&total<elementTarget?'（缺 '+(elementTarget-total)+'）':''}</small>}</article>;
  })}</div>
  <p className="management-legend">總數獨立於飾品核對；常駐顯示已確認數量或證據支持的範圍，不以歷史估算認定放生。</p></details>
 </section>;
}
export function ActivityOverview({plan,account}:{plan:DailyPlan;account:AccountId}){
 const a=plan.accounts[account].management;
 return <section className="panel management-activity" aria-label="活動整理">
  <div className="management-heading"><div><h3>當期活動戰力</h3></div>{a&&a.activeSeries.length>0&&<span className="management-activity-count">{a.activeEventUncertain?'至少 ':''}{a.activeEventCount} / {a.eventTarget}</span>}</div>
  {a?.activeSeries.length?<div className="management-series">{a.activeSeries.map(s=><div key={s.id}><span>{s.label}</span><strong>{s.uncertain?'≥ ':''}{s.count} 隻</strong><small>至 {s.end.slice(5).replace('-','/')} 23:59</small></div>)}</div>:<p className="footnote">尚未核實當期活動公告，不自動放生前一期活動款。</p>}
  <p className="management-legend">當期活動全留，優先補足戰力；過期款依放生推薦整理。</p>
 </section>;
}
