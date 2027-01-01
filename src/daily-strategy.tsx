import React from 'react';
import type {DailyPlan,DailyStrategy,StrategyReview,GoldGroupReview} from './daily-checklist-model';
import {SPECIES_LABEL,type Species} from './ordinary-audit-model';
import {SpeciesIcon,DecorIcon} from './visual-icons';
import type {AccountId} from './manual';

const speciesLabel=(s:string)=>s==='gold'?'金色':s==='large'?'大花苗':SPECIES_LABEL[s as Species]??'待核對';
const dateTime=(s:string)=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(s));
function Icon({species,category}:{species:string;category:string}){return <span className="strategy-icon">{species==='gold'||species==='large'?<DecorIcon category="seed"/>:<SpeciesIcon species={species}/>}<DecorIcon category={category} small/></span>}
function ExpandList<T extends {id:string}>({rows,render,empty}:{rows:T[];render:(r:T)=>React.ReactNode;empty:string}){
 return rows.length?<>{rows.slice(0,5).map(render)}{rows.length>5&&<details className="daily-completed"><summary>查看其餘 {rows.length-5} 項</summary>{rows.slice(5).map(render)}</details>}</>:<p className="v2-empty">{empty}</p>
}
type ReviewSelection={selected:(id:string)=>boolean;pending:(id:string)=>boolean;editable:boolean;onToggle:(id:string)=>void;goldQuantity?:(id:string,max:number)=>number;onGoldQuantity?:(id:string,n:number)=>void};
function GoldReviewRow({r,selection}:{r:GoldGroupReview;selection?:ReviewSelection}){
 const selectable=!!selection?.goldQuantity&&!!selection?.onGoldQuantity,checked=selectable&&!!selection?.selected(r.id),pending=selectable&&!!selection?.pending(r.id),qty=selection?.goldQuantity?.(r.id,r.quantity)??r.quantity;
 return <div className={'strategy-row review-choice'+(checked?' is-selected':'')+(pending?' is-syncing':'')} key={r.id}>
  {selectable&&<label className="review-check"><input type="checkbox" checked={checked} disabled={!selection?.editable||pending} onChange={()=>selection?.onToggle(r.id)} aria-label={'已實際放生並核對 '+speciesLabel(r.species)+' '+r.label+' '+qty+' 隻金心重複款'}/></label>}
  <Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label} × {qty}</strong><small>{r.scopedReviewId?'實機確認至少':'目前'} {r.held} 隻 · 放生後{r.scopedReviewId?'至少':''}保留 {r.held-qty} 隻</small>
  {r.scopedReviewId&&<small>{r.reason}</small>}
  {selectable&&r.quantity>1&&<label className="strategy-note">實際放生數量 <select aria-label={speciesLabel(r.species)+' '+r.label+' 實際放生數量'} disabled={!selection?.editable||pending} value={qty} onChange={e=>selection?.onGoldQuantity?.(r.id,Number(e.target.value))}>{Array.from({length:r.quantity},(_,i)=><option key={i+1} value={i+1}>{i+1} 隻</option>)}</select></label>}
  <details className="release-row-evidence"><summary>核對依據</summary><small>{r.scopedReviewId?'實機核對：'+r.reason+'；'+(r.observedAt?dateTime(r.observedAt)+'。':''):'同款有 '+r.goldKnown+' 隻已進入金心。'}確認實際放生的個體非最愛，並保留同款金心最高者。這是群組數量，非個體識別。</small></details></div><span className="strategy-status conditional">{pending?'同步中':checked?'已選取':r.scopedReviewId?'實機已核對':'金心待核對'}</span></div>;
}
function ReviewRow({r,selection}:{r:StrategyReview;selection?:ReviewSelection}){
 const selectable=!!selection&&r.tier!=='protected',checked=selectable&&!!selection?.selected(r.id),pending=selectable&&!!selection?.pending(r.id);
 const position=r.section&&r.row&&r.col?` · ${r.section==='squad'?'小隊':r.section==='standby'?'待命區':'清單'} 第 ${r.row} 列 / ${r.col} 格` : '';
 return <div className={'strategy-row review-choice'+(checked?' is-selected':'')+(pending?' is-syncing':'')} key={r.id}>{selectable&&<label className="review-check"><input type="checkbox" checked={checked} disabled={!selection?.editable||pending} onChange={()=>selection?.onToggle(r.id)} aria-label={'已實際放生並核對 '+speciesLabel(r.species)+' '+r.label+' #'+r.ordinal}/></label>}<Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}{r.ordinal?' · #'+r.ordinal:' × '+r.quantity}</strong><small>{r.hearts!==undefined?`盤點約 ${r.hearts.toFixed(2)} 紅心 · ${r.heartSlots??'？'} 心槽 · `:''}{r.favorite==='nonFavorite'?'盤點非最愛':'最愛狀態待核對'}{position}</small>{!!r.keeperOrdinals?.length&&<small>同款保留者 {r.keeperOrdinals.map(n=>'#'+n).join('、')} · 盤點 {r.held} 隻</small>}<details className="release-row-evidence"><summary>核對依據</summary><small>{r.reason}</small></details></div><span className={'strategy-status '+(r.tier==='check'?'':'conditional')}>{pending?'同步中':checked?'已選取':r.tier==='protected'?'保留':r.tier==='conditional'?'第二順位':'待核對'}</span></div>
}
// Only the current actionable homepage supplies selection; historical /
// diagnostic lists remain read-only. Protected rows never have checkboxes.
export function ReleaseReviewList({s,standalone=false,selection}:{s:DailyStrategy;standalone?:boolean;selection?:ReviewSelection}){
 const low=s.review.filter(r=>r.tier==='check'),conditional=s.review.filter(r=>r.tier==='conditional'),goldGroups=s.goldReview??[];
 return <section className={'release-review-list'+(standalone?' is-standalone':'')} aria-label="放生覆核候選">
  {standalone&&<><h4>今日放生推薦</h4><div className="strategy-counts"><span>可勾選同步 {s.safePending} 隻（今日行動清單）</span><span>待覆核 {s.reviewCount+(s.conditionalCount??0)+(s.goldReviewCount??0)} 隻</span></div></>}
  {selection&&!!(low.length+conditional.length)&&<p className="review-check-guide">在遊戲核對非最愛、無金心與同款保留者，實際放生後勾選；下方一次同步。</p>}
  {!!low.length&&<div className="release-review-tier"><h4>第一順位・低心數覆核 <span>{s.reviewCount} 隻</span></h4>{low.map(r=><ReviewRow key={r.id} r={r} selection={selection}/>)}</div>}
  {!!conditional.length&&<div className="release-review-tier"><h4>第二順位・四心槽重複款 <span>{s.conditionalCount} 隻</span></h4><p className="strategy-note">僅限同色同飾品已重複、尚未開始金心的候選。</p>{conditional.map(r=><ReviewRow key={r.id} r={r} selection={selection}/>)}</div>}
  {!!goldGroups.length&&<div className="release-review-tier"><h4>第三順位・已有金心的普通重複款 <span>{s.goldReviewCount} 隻</span></h4><p className="strategy-note">已實機核對的候選會顯示辨識資訊，其餘僅為同款數量候選。確認非最愛、保留同款金心最高者；實際放生後勾選，再批次同步。</p>{goldGroups.map(r=><GoldReviewRow key={r.id} r={r} selection={selection}/>)}</div>}
  {standalone&&!low.length&&!conditional.length&&!goldGroups.length&&<p className="v2-empty">{s.afterHatchNeed?'目前無新增的個體覆核候選。':'目前不用額外整理。'}</p>}
  {!!s.protectedReview?.length&&<details className="daily-completed"><summary>已排除的四心槽重複個體（{s.protectedCount} 隻）</summary>{s.protectedReview.map(r=><ReviewRow key={r.id} r={r}/>)}</details>}
  {s.shortfall>0&&<p className="v2-warning">即使所有候選均覆核通過並放生，孵化後仍差 {s.shortfall} 格。勿強行放生。</p>}
  {!!(low.length+conditional.length)&&<p className="strategy-note">盤點編號及位置不是遊戲固定識別碼；{s.review[0]?.observedAt?'個體盤點 '+dateTime(s.review[0].observedAt)+'。':''}請確認同款保留者、非最愛及實際友好度。第一、二順位若圖鑑缺款或有金心請保留。{selection?'只有已核對同一個體且已在遊戲放生的項目才勾選；確認同款保留者仍在、非最愛、無金心。':'請回到帳號管理的推薦放生勾選已完成的操作。'}</p>}
 </section>;
}
export function PlantRecommendation({s}:{s:DailyStrategy}){
 const candidates=s.seeds.filter(r=>!r.planted&&r.action!=='eventReview');
 const planted=s.seeds.filter(r=>r.planted),verify=s.seeds.filter(r=>!r.planted&&r.action==='eventReview');
 return <div className="v3-plant-recommendation">
  <p className="daily-check-note">已種植 {s.planted} 株 · 成熟 {planted.filter(r=>r.ready).length} 株</p>
  {s.afterHatchNeed>0&&<p className="v2-warning">先依放生推薦騰出空間；以下是後續種植優先順序。</p>}
  <ExpandList rows={candidates} empty="目前沒有優先種植的花苗。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.series??r.label}</strong><small>{r.category==='event'?(r.action==='pastEvent'?'舊活動・先核對未收齊款式':'當期活動'):r.missing.length?'補缺：'+r.missing.join('、'):'來源待核對'}</small></div><span className="strategy-status">{r.action==='event'?'活動優先':r.action==='pastEvent'?'限時收藏補缺':r.difficulty+' 級'}</span></div>}/>
  {!!verify.length&&<details className="daily-completed"><summary>非當期／來源待確認（{verify.length} 株，暫緩種植）</summary>{verify.map(r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.series??r.label}</strong></div><span className="strategy-status conditional">待核對</span></div>)}</details>}
 </div>;
}
export function DailyStrategyPanel({plan,account,s}:{plan:DailyPlan;account:AccountId;s:DailyStrategy}){
 return <section className="panel daily-strategy" aria-label="推薦培養">
  <div className="management-heading"><div><h3>推薦培養</h3><p>先培養當期活動，再補普通飾品及常備戰力。</p></div><span className="strategy-fresh">{plan.date.slice(5).replace('-','/')}</span></div>
  <div className="strategy-columns">
   <article className="strategy-section"><h4>當期活動戰力培養 <span>{(s.eventGrowth??[]).filter(r=>r.stage!=='verify').length} 隻待培養</span></h4><ExpandList rows={(s.eventGrowth??[]).filter(r=>r.stage!=='verify')} empty="暫無已辨識的待培養活動個體。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}</strong><small>{r.origin}{r.ordinal?' #'+r.ordinal:''}{r.hearts!==null?' · 約 '+r.hearts.toFixed(2)+' 紅心':''}</small></div><span className="strategy-status">{r.stage==='red'?'先升紅心':r.stage==='new'?'新孵化':'進階金心'}</span></div>}/>
    {!!s.eventGrowth?.some(r=>r.stage==='verify')&&<details className="daily-completed"><summary>金心或心數待確認（{s.eventGrowth.filter(r=>r.stage==='verify').length} 隻）</summary>{s.eventGrowth.filter(r=>r.stage==='verify').map(r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}</strong><small>{r.origin}{r.ordinal?' #'+r.ordinal:''} · 確認是否已滿金心</small></div><span className="strategy-status conditional">待核對</span></div>)}</details>}
    <p className="strategy-note">當期活動優先；已滿金心不再投入花蜜。心數為盤點估算，請以遊戲現況為準。</p>
   </article>
   <article className="strategy-section"><h4>過渡期・普通飾品補缺 <span>{s.growth.length} 組</span></h4><ExpandList rows={s.growth} empty="目前沒有已核實可補缺件的個體。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}</strong><small>{r.origin}{r.ordinal?' #'+r.ordinal:''} · 缺 {r.missing.join('、')}</small></div><span className="strategy-status">{r.difficulty} 級</span></div>}/>
   </article>
   <article className="strategy-section"><h4>過渡期・普通常備戰力 <span>{s.ordinaryTraining?.length??0} 隻</span></h4><ExpandList rows={s.ordinaryTraining??[]} empty="暫無已辨識的普通款保留者需升心。" render={r=><div key={r.id} className="strategy-row"><Icon species={r.species} category={r.category}/><div><strong>{speciesLabel(r.species)} · {r.label}</strong><small>{r.origin}{r.ordinal?' #'+r.ordinal:''}{r.hearts!==null?' · 約 '+r.hearts.toFixed(2)+' 紅心':''}</small></div><span className="strategy-status">{r.stage==='red'?'升紅心':'進階金心'}</span></div>}/><p className="strategy-note">活動以外的花蜜投入普通款保留者，元素隊優先。已列放生候選的重複款不再培養。</p></article>

  </div>
 </section>
}

