import React from 'react';
import {transitionOrdinary,elementIndices} from './management-summary.mjs';
import type {DailyPlan} from './daily-checklist-model';
import {COLOR_LABELS,type AccountId} from './manual';
import {SPECIES_LABEL} from './ordinary-audit-model';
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
   return <div key={id} className={'management-kpi '+(id===account?'is-current':'')}><span>{names[id]}</span><strong>{total??'—'}<small> / {capacity}</small></strong><div className="v3-account-progress"><i style={{width:(total!==undefined?Math.min(100,100*total/capacity):0)+'%'}}/></div><small>剩 {total!==undefined?Math.max(0,capacity-total):a?.freeSlots??'—'} 格 · 花苗剩 {a?.available?a.seedFree:'—'}</small><small>元素 {live?elementIndices.filter(c=>live[c]>=(s?.elementMinimum??40)).length:s?.elementReady??'—'}/5 · {s?unknown?'有待核對':deficit?deficit+' 色不足':'常駐達標':'待核對'}</small></div>
  })}</div>
  <div className="v3-config-header"><h4>{names[account]}・常駐種類差額</h4><span>現有 / 目標</span></div>
  <div className="v3-color-grid">{COLOR_LABELS.map((label,c)=>{
   const bounds=m?.transition?.bounds[c],n=m?.ordinary[c]??(bounds&&bounds.min===bounds.max?bounds.min:null),total=currentCounts?.[c]??null,target=transitionOrdinary[c],delta=n===null?null:n-target,element=elementIndices.includes(c),elementTarget=m?.elementMinimum??40;
   return <article className="v3-color-card" key={label}><div className="v3-color-label"><SpeciesIcon speciesIndex={c}/><strong>{label}</strong><span className={'v3-delta '+(delta===null?'unknown':delta<0?'lack':delta>0?'surplus':'equal')}>{delta===null?'待核對':delta<0?'−'+(-delta):delta>0?'+'+delta:'達標'}</span></div><div className="v3-color-value"><strong>{n??(bounds?bounds.min+'–'+bounds.max:'—')}</strong><small> / {target}</small><span>{delta===null?(bounds&&bounds.max<target?'至少缺 '+(target-bounds.max)+' 隻':bounds&&bounds.min>target?'至少多 '+(bounds.min-target)+' 隻':'分類待核對'):delta<0?'少 '+(-delta)+' 隻':delta>0?'多 '+delta+' 隻':'符合'}</span></div><small className="v3-color-total">總數 {total??'—'}{element?' · 元素目標 '+elementTarget:''}{element&&total!==null&&total<elementTarget?'（缺 '+(elementTarget-total)+'）':''}</small></article>;
  })}</div>
  <p className="management-legend">總數獨立於飾品核對；常駐顯示已確認數量或證據支持的範圍，不以歷史估算認定放生。</p>
 </section>;
}
export function TransitionReleaseReference({plan,account}:{plan:DailyPlan;account:AccountId}){
 const m=plan.accounts[account].management,rows=m?.transition?.history??[],candidates=rows.filter(r=>r.reviewMax>0);
 if(!rows.length)return null;
 const row=(r:typeof rows[number])=><div key={r.id} className="strategy-row"><SpeciesIcon species={r.species}/><div><strong>{SPECIES_LABEL[r.species]} · {r.label}</strong><small>{r.confirmed>0?'有證據至少 '+r.confirmed+' 隻；':'尚無現況證據；'}歷史推估 {r.reference} 隻 · {r.collected?'圖鑑已登錄':'圖鑑尚待核實'}</small><small>{r.reviewMax>0?'查核上限 '+r.reviewMax+' 隻，須保留同款最強者':'保留或暫不整理'}</small></div><span className="strategy-status conditional">{r.confirmed>=2?'有重複證據':'歷史參考'}</span></div>;
 return <section className="strategy-section" aria-label="舊活動過渡期核對"><h4>舊活動優先核對 <span>{candidates.length} 組</span></h4><p className="strategy-note">先確認當期加成、同色同款、非最愛及心數；每色需保留最低戰力。此清單不能勾選為已放生，核對後才用自訂放生登記，數量上限不可跨組相加。</p>{candidates.slice(0,6).map(row)}{candidates.length>6&&<details className="daily-completed"><summary>其他 {candidates.length-6} 組待核對</summary>{candidates.slice(6).map(row)}</details>}<details className="daily-completed"><summary>其餘歷史活動參考（{rows.length-candidates.length} 組）</summary>{rows.filter(r=>r.reviewMax===0).map(row)}</details></section>;
}
export function ActivityOverview({plan,account}:{plan:DailyPlan;account:AccountId}){
 const a=plan.accounts[account].management;
 return <section className="panel management-activity" aria-label="活動整理">
  <div className="management-heading"><div><h3>當期活動戰力</h3></div>{a&&a.activeSeries.length>0&&<span className="management-activity-count">{a.activeEventUncertain?'至少 ':''}{a.activeEventCount} / {a.eventTarget}</span>}</div>
  {a?.activeSeries.length?<div className="management-series">{a.activeSeries.map(s=><div key={s.id}><span>{s.label}</span><strong>{s.uncertain?'≥ ':''}{s.count} 隻</strong>{s.unconfirmed&&s.catalogTotal!==undefined&&<small>圖鑑已確認 {s.catalogTotal-s.unconfirmed.length}/{s.catalogTotal} 款 · 尚未確認 {s.unconfirmed.length} 款</small>}<small>至 {s.end.slice(5).replace('-','/')} 23:59</small></div>)}</div>:<p className="footnote">尚未核實當期活動公告，不自動放生前一期活動款。</p>}
  {a?.transition?.activeGroups.length? <div className="management-series">{a.transition.activeGroups.map(g=><div key={g.id}><span>{SPECIES_LABEL[g.species]} · {g.label}</span><strong>至少 {g.confirmed} 隻</strong><small>優先培養，遊戲內確認心數；滿金心暫不追加花蜜</small></div>)}</div>:null}<p className="management-legend">當期活動全留，新款優先取得、孵化及培養；舊活動先依重複證據核對。</p>
 </section>;
}

