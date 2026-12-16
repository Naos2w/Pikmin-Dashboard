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
 return <div className="strategy-row" key={r.id}><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}{r.ordinal?' · #'+r.ordinal:' × '+r.quantity}</strong><small>{r.hearts!==undefined?`盤點約 ${r.hearts.toFixed(2)} 紅心 · ${r.heartSlots??'？'} 心槽 · `:''}{r.favorite==='nonFavorite'?'盤點非最愛':'最愛狀態待核對'}{position}</small>{!!r.keeperOrdinals?.length&&<small>同款保留者 {r.keeperOrdinals.map(n=>'#'+n).join('、')} · 盤點 {r.held} 隻</small>}<small>{r.reason}</small></div><span className={'strategy-status '+(r.tier==='check'?'':'conditional')}>{r.tier==='protected'?'保留':r.tier==='conditional'?'第二順位':'待核對'}</span></div>
}
// Shared recommendation list: the entries are evidence for review, not
// checklist action IDs. They must never be counted in a batch sync.
export function ReleaseReviewList({s,standalone=false}:{s:DailyStrategy;standalone?:boolean}){
 const low=s.review.filter(r=>r.tier==='check'),conditional=s.review.filter(r=>r.tier==='conditional');
 return <section className={'release-review-list'+(standalone?' is-standalone':'')} aria-label="放生覆核候選">
  {standalone&&<><h4>今日放生推薦</h4><div className="strategy-counts"><span>可勾選同步 {s.safePending} 隻（今日行動清單）</span><span>待覆核 {s.reviewCount+(s.conditionalCount??0)} 隻</span></div></>}
  {!!low.length&&<div className="release-review-tier"><h4>第一順位・低心數覆核 <span>{s.reviewCount} 隻</span></h4>{low.map(r=><ReviewRow key={r.id} r={r}/>)}</div>}
  {!!conditional.length&&<div className="release-review-tier"><h4>第二順位・四心槽重複款 <span>{s.conditionalCount} 隻</span></h4><p className="strategy-note">僅限同色同飾品已重複、尚未開始金心的候選。</p>{conditional.map(r=><ReviewRow key={r.id} r={r}/>)}</div>}
  {standalone&&!low.length&&!conditional.length&&<p className="v2-empty">{s.afterHatchNeed?'目前無新增的個體覆核候選。':'目前不用額外整理。'}</p>}
  {!!s.protectedReview?.length&&<details className="daily-completed"><summary>已排除的四心槽重複個體（{s.protectedCount} 隻）</summary>{s.protectedReview.map(r=><ReviewRow key={r.id} r={r}/>)}</details>}
  {s.shortfall>0&&<p className="v2-warning">即使所有候選均覆核通過並放生，孵化後仍差 {s.shortfall} 格。勿強行放生。</p>}
  {!!(low.length+conditional.length)&&<p className="strategy-note">盤點編號及位置不是遊戲固定識別碼；{s.review[0]?.observedAt?'個體盤點 '+dateTime(s.review[0].observedAt)+'。':''}請確認同款保留者、非最愛及實際友好度。若圖鑑缺款或有金心請保留。此區不能直接勾選同步；遊戲實際放生後再登記。</p>}
 </section>;
}
export function DailyStrategyPanel({plan,account,s}:{plan:DailyPlan;account:AccountId;s:DailyStrategy}){
 const names={main:'主帳號',c1:'C1',c2:'C2'} as const;
 return <section className="panel daily-strategy" aria-label="每日整理策略">
  <div className="management-heading"><div><h3>{plan.date.slice(5).replace('-','/')} 每日整理策略</h3><p>依最新同步庫存安排活動及普通飾品培養。放生候選統一在上方「推薦放生」。</p></div><span className="strategy-fresh">版本 {plan.revision} · {names[account]}</span></div>
  <div className="strategy-metrics"><div><span>目前剩餘</span><strong>{s.free}<small> 格</small></strong></div><div><span>立即須整理</span><strong>{s.nowNeed}<small> 隻</small></strong></div><div><span>孵化後維持 {s.reserve} 格</span><strong>{s.afterHatchNeed}<small> 隻</small></strong><small>含已種植 {s.planted} 株</small></div></div>
  <div className="strategy-summary">{s.nowNeed>0?<strong>先整理，再安排新花苗；已種植的活動苗優先。</strong>:<strong>已達目前容量目標；依孵化後需求規劃。</strong>}<p>下次換日 {dateTime(plan.nextRefreshAt)}（台灣時間）。每次同步亦會更新，不需等到換日。</p></div>
  <div className="strategy-columns">
   <article className="strategy-section"><h4>當期活動戰力培養 <span>{(s.eventGrowth??[]).filter(r=>r.stage!=='verify').length} 隻待培養</span></h4><ExpandList rows={(s.eventGrowth??[]).filter(r=>r.stage!=='verify')} empty="暫無已辨識的待培養活動個體。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}</strong><small>{r.origin}{r.ordinal?' #'+r.ordinal:''}{r.hearts!==null?' · 約 '+r.hearts.toFixed(2)+' 紅心':''}</small></div><span className="strategy-status">{r.stage==='red'?'先升紅心':r.stage==='new'?'新孵化':'進階金心'}</span></div>}/>
    {!!s.eventGrowth?.some(r=>r.stage==='verify')&&<details className="daily-completed"><summary>金心或心數待確認（{s.eventGrowth.filter(r=>r.stage==='verify').length} 隻）</summary>{s.eventGrowth.filter(r=>r.stage==='verify').map(r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}</strong><small>{r.origin}{r.ordinal?' #'+r.ordinal:''} · 確認是否已滿金心</small></div><span className="strategy-status conditional">待核對</span></div>)}</details>}
    <p className="strategy-note">當期活動優先；已滿金心不再投入花蜜。心數為盤點估算，請以遊戲現況為準。</p>
   </article>
   <article className="strategy-section"><h4>過渡期・普通飾品補缺 <span>{s.growth.length} 組</span></h4><ExpandList rows={s.growth} empty="目前沒有已核實可補缺件的個體。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}</strong><small>{r.origin}{r.ordinal?' #'+r.ordinal:''} · 缺 {r.missing.join('、')}</small></div><span className="strategy-status">{r.difficulty} 級</span></div>}/>
   </article>
   <article className="strategy-section"><h4>過渡期・普通常備戰力 <span>{s.ordinaryTraining?.length??0} 隻</span></h4><ExpandList rows={s.ordinaryTraining??[]} empty="暫無已辨識的普通款保留者需升心。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}</strong><small>{r.origin}{r.ordinal?' #'+r.ordinal:''}{r.hearts!==null?' · 約 '+r.hearts.toFixed(2)+' 紅心':''}</small></div><span className="strategy-status">{r.stage==='red'?'升紅心':'進階金心'}</span></div>}/><p className="strategy-note">活動以外的花蜜投入普通款保留者，元素隊優先。已列放生候選的重複款不再培養。</p></article>
   <article className="strategy-section"><h4>花苗優先順序 <span>{s.seeds.length} 株</span></h4><ExpandList rows={s.seeds} empty="暫無優先花苗。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.series??r.label}</strong><small>{r.category==='event'?(r.action==='eventReview'?'非當期或系列不明，先確認':'活動花苗'):r.missing.length?'缺 '+r.missing.join('、'):'來源待核對'}</small></div><span className="strategy-status">{r.planted?r.ready?'已成熟':'已種植':r.action==='event'?'當期優先':r.action==='eventReview'?'活動待核對':r.difficulty+' 級'}</span></div>}/><p className="strategy-note">普通苗同色同來源先種一株，若已有可培養個體則先培養。庫存滿時先暫緩孵化。</p>
   </article>
  </div>
 </section>
}
