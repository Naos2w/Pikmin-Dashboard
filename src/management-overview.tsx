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
  <div className="management-heading"><div><h3>1. 三帳號種類配置</h3><p>總數含活動；常駐含尚未佩戴飾品的普通個體。</p></div></div>
  <div className="management-kpis">{ids.map(id=>{
   const a=plan.accounts[id],s=a.management;
   return <div key={id} className={'management-kpi '+(id===account?'is-current':'')}><span>{names[id]}</span><strong>{s?.total??'—'}<small> / {capacity}</small></strong><small>剩 {a.freeSlots??'—'} 格 · 元素 {s?.elementReady??'—'}/5</small><small>花苗空間 {a.seedFree??'—'} 格</small></div>
  })}</div>
  <div className="management-table-wrap"><table className="management-table"><thead><tr><th>種類</th><th>常駐目標</th>{ids.map(id=><th key={id} className={id===account?'active-col':''}>{names[id]}</th>)}</tr></thead><tbody>
   {COLOR_LABELS.map((label,c)=><tr key={label}><th scope="row"><span className="management-color"><SpeciesIcon speciesIndex={c}/><span>{label}{elementIndices.includes(c)&&<small>元素40</small>}</span></span></th><td className="management-target">{transitionOrdinary[c]}</td>{ids.map(id=>{
    const s=plan.accounts[id].management,n=s?.ordinary[c]??null,total=s?.counts[c]??null,gap=s?.gaps[c]??null,elementGap=elementIndices.includes(c)&&total!==null&&total<(s?.elementMinimum??40);
    return <td key={id} className={id===account?'active-col':''}><strong className={gap!==null&&gap>0?'management-gap':''}>{n??'—'}</strong><small> / {total??'—'}</small>{elementGap?<em>元素不足</em>:gap!==null&&gap>0?<em>差 {gap}</em>:null}</td>;
   })}</tr>)}
  </tbody></table></div>
  <p className="management-legend">表格：<strong>常駐數 / 總數</strong>。元素 40 為總戰力參考；紫、羽翅、冰凍的常駐目標是過渡期參考，不是放生上限。</p>
  {m&&<div className="management-gap-line"><strong>{names[account]}下一步：</strong>{m.gaps.some(n=>n===null)?'部分種類需核對，暫不推算缺口。':m.gaps.some(n=>(n??0)>0)?m.gaps.flatMap((n,c)=>n?[COLOR_LABELS[c]+'差 '+n+'（已有 '+m.pots[c]+' 株花苗）']:[]).join('、'):'常駐過渡目標已達成，優先補收藏。'}</div>}
 </section>;
}
export function ActivityOverview({plan,account}:{plan:DailyPlan;account:AccountId}){
 const a=plan.accounts[account].management;
 return <section className="panel management-activity" aria-label="活動整理">
  <div className="management-heading"><div><h3>4. 活動結束怎麼整理</h3><p>當期保留戰力，過期後依同款同色整理。</p></div>{a&&a.activeSeries.length>0&&<span className="management-activity-count">{a.activeEventUncertain?'至少 ':''}{a.activeEventCount} / {a.eventTarget}</span>}</div>
  {a?.activeSeries.length?<div className="management-series">{a.activeSeries.map(s=><div key={s.id}><span>{s.label}</span><strong>{s.uncertain?'≥ ':''}{s.count} 隻</strong><small>至 {s.end.slice(5).replace('-','/')} 23:59</small></div>)}</div>:<p className="footnote">尚未核實當期活動公告，不自動放生前一期活動款。</p>}
  <div className="management-rule"><strong>活動中</strong><span>當期加成個體全留，優先補至 40 隻戰力。</span><strong>活動結束後</strong><span>先確認新一期加成；每系列每顏色至少保留一隻，重複低心數才列入放生。滿心、唯一款及元素戰力仍保留。</span></div>
  <p className="management-legend">符合條件的舊活動重複組會進入「推薦放生」。下一期加成尚未確認時，先暫緩，不因日期一到就放生。</p>
 </section>;
}
