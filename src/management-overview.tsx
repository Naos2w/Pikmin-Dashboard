import React from 'react';
import {transitionOrdinary,elementIndices} from './management-summary.mjs';
import type {DailyPlan} from './daily-checklist-model';
import {COLOR_LABELS,type AccountId} from './manual';
import {SpeciesIcon} from './visual-icons';
import './management-overview.css';

const ids=['main','c1','c2'] as const;
const names={main:'主帳號',c1:'C1',c2:'C2'};
export function ManagementOverview({plan,account,capacity}:{plan:DailyPlan;account:AccountId;capacity:number}){
 const current=plan.accounts[account],m=current.management;
 return <section className="panel management-overview" aria-label="種類配置">
  <div className="management-heading"><div><h3>三帳號配置</h3><p>比對常駐目標與元素戰力。</p></div></div>
  <div className="management-kpis">{ids.map(id=>{
   const a=plan.accounts[id],s=a.management,deficit=s?.ordinary.filter((n,i)=>n!==null&&n<transitionOrdinary[i]).length,unknown=s?.ordinary.filter(n=>n===null).length;
   return <div key={id} className={'management-kpi '+(id===account?'is-current':'')}><span>{names[id]}</span><strong>{s?.total??'—'}<small> / {capacity}</small></strong><div className="v3-account-progress"><i style={{width:(s?Math.min(100,100*s.total/capacity):0)+'%'}}/></div><small>剩 {a.freeSlots??'—'} 格 · 花苗剩 {a.seedFree??'—'}</small><small>元素 {s?.elementReady??'—'}/5 · {s?unknown?'有待核對':deficit?deficit+' 色不足':'常駐達標':'待核對'}</small></div>
  })}</div>
  <div className="v3-config-header"><h4>{names[account]}・常駐種類差額</h4><span>現有 / 目標</span></div>
  <div className="v3-color-grid">{COLOR_LABELS.map((label,c)=>{
   const n=m?.ordinary[c]??null,total=m?.counts[c]??null,target=transitionOrdinary[c],delta=n===null?null:n-target,element=elementIndices.includes(c),elementTarget=m?.elementMinimum??40;
   return <article className="v3-color-card" key={label}><div className="v3-color-label"><SpeciesIcon speciesIndex={c}/><strong>{label}</strong><span className={'v3-delta '+(delta===null?'unknown':delta<0?'lack':delta>0?'surplus':'equal')}>{delta===null?'待核對':delta<0?'−'+(-delta):delta>0?'+'+delta:'達標'}</span></div><div className="v3-color-value"><strong>{n??'—'}</strong><small> / {target}</small><span>{delta===null?'':delta<0?'少 '+(-delta)+' 隻':delta>0?'多 '+delta+' 隻':'符合'}</span></div><small className="v3-color-total">總數 {total??'—'}{element?' · 元素目標 '+elementTarget:''}{element&&total!==null&&total<elementTarget?'（缺 '+(elementTarget-total)+'）':''}</small></article>;
  })}</div>
  <p className="management-legend">常駐數不含活動，含未佩戴飾品。多出的個體不一定可放生；仍依收藏、心數與戰力保護規則。</p>
 </section>;
}
export function ActivityOverview({plan,account}:{plan:DailyPlan;account:AccountId}){
 const a=plan.accounts[account].management;
 return <section className="panel management-activity" aria-label="活動整理">
  <div className="management-heading"><div><h3>當期活動戰力</h3></div>{a&&a.activeSeries.length>0&&<span className="management-activity-count">{a.activeEventUncertain?'至少 ':''}{a.activeEventCount} / {a.eventTarget}</span>}</div>
  {a?.activeSeries.length?<div className="management-series">{a.activeSeries.map(s=><div key={s.id}><span>{s.label}</span><strong>{s.uncertain?'≥ ':''}{s.count} 隻</strong>{s.unconfirmed&&s.catalogTotal!==undefined&&<small>圖鑑已確認 {s.catalogTotal-s.unconfirmed.length}/{s.catalogTotal} 款 · 尚未確認 {s.unconfirmed.length} 款</small>}<small>至 {s.end.slice(5).replace('-','/')} 23:59</small></div>)}</div>:<p className="footnote">尚未核實當期活動公告，不自動放生前一期活動款。</p>}
  <p className="management-legend">當期活動全留，優先補足戰力；過期款依放生推薦整理。</p>
 </section>;
}

