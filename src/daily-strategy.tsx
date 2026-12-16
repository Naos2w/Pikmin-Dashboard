import React from 'react';
import type {DailyPlan,DailyStrategy,StrategyReview} from './daily-checklist-model';
import {SPECIES_LABEL,type Species} from './ordinary-audit-model';
import {SpeciesIcon,DecorIcon} from './visual-icons';
import type {AccountId} from './manual';

const speciesLabel=(s:string)=>s==='gold'?'金色':s==='large'?'大花苗':SPECIES_LABEL[s as Species]??'待核對';
const dateTime=(s:string)=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(s));
function Icon({species,category}:{species:string;category:string}){return <span className="strategy-icon">{species==='gold'||species==='large'?<DecorIcon category="seed"/>:<SpeciesIcon species={species}/>}<DecorIcon category={category} small/></span>}
function ExpandList<T extends {id:string}>({rows,render,empty}:{rows:T[];render:(r:T)=>React.ReactNode;empty:string}){
 return rows.length?<>{rows.slice(0,5).map(render)}{rows.length>5&&<details className="daily-completed"><summary>查看其餘 {rows.length-5} 項</summary>{rows.slice(5).map(render)}</details>}</>:<p className="v2-empty">{empty}</p>
}
function ReviewRow({r}:{r:StrategyReview}){
 const position=r.section&&r.row&&r.col?` · ${r.section==='squad'?'小隊':r.section==='standby'?'待命區':'清單'} 第 ${r.row} 列 / ${r.col} 格` : '';
 return <div className="strategy-row" key={r.id}><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}{r.ordinal?' · #'+r.ordinal:' × '+r.quantity}</strong><small>{r.hearts!==undefined?`盤點約 ${r.hearts.toFixed(2)} 紅心 · ${r.heartSlots??'？'} 心槽 · `:''}{r.favorite==='nonFavorite'?'盤點非最愛':'最愛狀態待核對'}{position}</small>{!!r.keeperOrdinals?.length&&<small>同款保留者 {r.keeperOrdinals.map(n=>'#'+n).join('、')} · 盤點 {r.held} 隻</small>}<small>{r.reason}</small></div><span className={'strategy-status '+(r.tier==='check'?'':'conditional')}>{r.tier==='protected'?'保留':r.tier==='conditional'?'備選':'待核對'}</span></div>
}
export function DailyStrategyPanel({plan,account,s}:{plan:DailyPlan;account:AccountId;s:DailyStrategy}){
 const names={main:'主帳號',c1:'C1',c2:'C2'} as const;
 return <section className="panel daily-strategy" aria-label="每日整理策略">
  <div className="management-heading"><div><h3>{plan.date.slice(5).replace('-','/')} 每日整理策略</h3><p>依最新同步庫存、精確普通款及每色保留量重新計算。</p></div><span className="strategy-fresh">版本 {plan.revision} · {names[account]}</span></div>
  <div className="strategy-metrics"><div><span>目前剩餘</span><strong>{s.free}<small> 格</small></strong></div><div><span>立即須整理</span><strong>{s.nowNeed}<small> 隻</small></strong></div><div><span>孵化後維持 {s.reserve} 格</span><strong>{s.afterHatchNeed}<small> 隻</small></strong><small>含已種植 {s.planted} 株</small></div></div>
  <div className="strategy-summary">{s.nowNeed>0?<strong>先整理，再安排新花苗；已種植的活動苗優先。</strong>:<strong>已達目前容量目標；依孵化後需求規劃。</strong>}<p>下次換日 {dateTime(plan.nextRefreshAt)}（台灣時間）。每次同步亦會更新，不需等到換日。</p></div>
  <div className="strategy-columns">
   <article className="strategy-section"><h4>容量不足・個體放生覆核</h4><div className="strategy-counts"><span>可同步清單 {s.safePending}</span><span>低心數待覆核 {s.reviewCount}</span><span>四心槽保留 {s.protectedCount??0}</span></div>
    <ExpandList rows={s.review} empty={s.afterHatchNeed?'目前無符合低心數及收藏條件的新候選。':'目前不用額外整理。'} render={r=><ReviewRow key={r.id} r={r}/>}/>
    {s.shortfall>0&&<p className="v2-warning">低心數候選即使全部核對通過，孵化後仍差 {s.shortfall} 格。勿強行放生。</p>}
    {!!s.protectedReview?.length&&<details className="daily-completed"><summary>查看已排除的四心槽重複個體（{s.protectedCount} 隻）</summary>{s.protectedReview.map(r=><ReviewRow key={r.id} r={r}/>)}</details>}
    <p className="strategy-note">盤點編號與位置來自歷史快照，不等於遊戲固定識別碼；{s.review[0]?.observedAt?'個體盤點 '+dateTime(s.review[0].observedAt)+'。':''}須現場比對實際同款、友好度及非最愛。四心槽、金心、唯一款及當期活動保持保護；待覆核與保留均不可勾選同步。</p>
   </article>
   <article className="strategy-section"><h4>優先培養 <span>{s.growth.length} 組</span></h4><ExpandList rows={s.growth} empty="目前沒有已核實可補缺件的個體。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}</strong><small>{r.origin}{r.ordinal?' #'+r.ordinal:''} · 缺 {r.missing.join('、')}</small></div><span className="strategy-status">{r.difficulty} 級</span></div>}/>
   </article>
   <article className="strategy-section"><h4>花苗優先順序 <span>{s.seeds.length} 株</span></h4><ExpandList rows={s.seeds} empty="暫無優先花苗。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.series??r.label}</strong><small>{r.category==='event'?(r.action==='eventReview'?'非當期或系列不明，先確認':'活動花苗'):r.missing.length?'缺 '+r.missing.join('、'):'來源待核對'}</small></div><span className="strategy-status">{r.planted?r.ready?'已成熟':'已種植':r.action==='event'?'當期優先':r.action==='eventReview'?'活動待核對':r.difficulty+' 級'}</span></div>}/><p className="strategy-note">普通苗同色同來源先種一株，若已有可培養個體則先培養。庫存滿時先暫緩孵化。</p>
   </article>
  </div>
 </section>
}
