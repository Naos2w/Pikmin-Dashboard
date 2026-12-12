import React from 'react';
import {CATEGORIES} from './decor-catalog.mjs';
import {SPECIES_LABEL,type Species} from './ordinary-audit-model';
import {DecorIcon,SpeciesIcon} from './visual-icons';
import {buildReplacementBatch,candidateBlock,type SmartAccount,type SmartProjection,type Seed,type Candidate} from './smart-management.mjs';
import type {SeedItem,RecordPrefill,AccountId,RecordAction} from './manual';
import type {DailyPlan,DailyRelease,DailyAcquire} from './daily-checklist-model';
import './workspace-v2.css';

export type CollectionMode='batch'|'acquire'|'seed'|'roster'|'release'|'missing';
const labels=new Map(CATEGORIES.map(x=>[x.id,x.name]));
const category=(x:string)=>labels.get(x)??'活動限定';
const speciesName=(x:string)=>x==='gold'?'金色':x==='large'?'大花苗':SPECIES_LABEL[x as Species]??'顏色待核對';
const paths={today:'M12 3v18M3 12h18M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16',collection:'M3 5h18v15H3zM3 10h18M9 10v10',record:'M5 4h14v17H5zM9 2v4m6-4v4M8 11h8m-8 5h8',settings:'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',grow:'M12 21V10M12 13C7 13 3 9 3 5c6 0 9 3 9 8Zm0-2c0-5 4-8 9-8 0 5-4 8-9 8Z',seed:'M12 21c-5 0-8-5-5-10l5-7 5 7c3 5 0 10-5 10Zm0-13v7',release:'M5 12h14m-5-5 5 5-5 5M8 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3',acquire:'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16m0 4v8m-4-4h8',arrow:'m9 6 6 6-6 6'} as const;
export function WorkspaceIcon({name}:{name:keyof typeof paths}){return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>}
export function CapacitySummary({total,capacity,stored,seedCapacity,planted,ready}:{total:number;capacity:number;stored:number|null;seedCapacity:number;planted?:number;ready?:number}){
 return <div className="v2-capacity" aria-label="本帳號庫存">{([{label:'皮克敏庫存',n:total,max:capacity},{label:'花苗庫存',n:stored,max:seedCapacity}]).map(({label,n,max},i)=><div className="v2-cap" key={label}><div className="v2-cap-label"><span>{label}</span><b>{n===null?'待盤點':'剩 '+Math.max(0,max-n)+' 格'}</b></div><div className="v2-cap-number">{n??'—'}<small> / {max}</small></div><div className="v2-track" role="progressbar" aria-label={label} aria-valuenow={n??undefined} aria-valuemin={0} aria-valuemax={max}><i style={{width:(n===null?0:Math.min(100,100*n/max))+'%'}}/></div>{i===1&&planted!==undefined&&<div className="v2-cap-sub">已種植 {planted} 株{ready!==undefined?' · 成熟 '+ready+' 株':''}</div>}</div>)}</div>
}
function TaskCard({icon,title,count,unit,desc,children,more,onMore,warning}:{icon:'grow'|'seed'|'release'|'acquire';title:string;count:number|string;unit:string;desc:string;children:React.ReactNode;more:string;onMore:()=>void;warning?:string}){
 return <section className="panel v2-task"><div className="v2-task-head"><span className="v2-task-icon"><WorkspaceIcon name={icon}/></span><h3>{title}</h3><strong>{count}<small> {unit}</small></strong></div><p className="v2-description">{desc}</p>{warning&&<p className="v2-warning">{warning}</p>}<div className="v2-task-list">{children}</div><button className="v2-more" onClick={onMore}>{more}<WorkspaceIcon name="arrow"/></button></section>
}
function Item({species,category:cat,title,sub,badge,onRecord,recordLabel}:{species:string;category:string;title:string;sub:string;badge?:string;onRecord?:()=>void;recordLabel?:string}){
 return <div className="v2-row"><div className="v2-row-icon">{species==='gold'||species==='large'?<DecorIcon category="seed"/>:<SpeciesIcon species={species}/>}<span className="v2-decor-mini"><DecorIcon category={cat} small/></span></div><div className="v2-row-text"><strong>{speciesName(species)} · {title}</strong><small>{sub}</small></div>{badge&&<span className="v2-badge">{badge}</span>}{onRecord&&<button className="v2-row-action" onClick={onRecord} aria-label={(recordLabel??'登記')+' '+speciesName(species)+' '+title}>{recordLabel??'登記'}</button>}</div>
}
export function candidatePrefill(c:Candidate):RecordPrefill{return {kind:'inventoryRelease',color:SPECIES_ORDER.indexOf(c.species),releaseDetail:{kind:c.basis==='bare_covered'?'unadorned':'event',candidateId:c.id,category:c.category,series:c.series},releaseLabel:'#'+c.ordinal+' · '+c.label+' · '+c.location};}
export function QuickRecordActions({editable,onRecord}:{editable:boolean;onRecord:(prefill?:RecordPrefill)=>void}){return <div className="v2-subnav v2-quick-record" role="group" aria-label="快速同步">{([{kind:'inventoryRelease',label:'已放生',icon:'release'},{kind:'collect',label:'已取得花苗',icon:'acquire'},{kind:'plant',label:'已種植',icon:'grow'},{kind:'hatch',label:'已孵化',icon:'seed'}] as const).map(x=><button key={x.kind} disabled={!editable} onClick={()=>onRecord({kind:x.kind})}><WorkspaceIcon name={x.icon}/>{x.label}</button>)}</div>}
function Empty({children}:{children:React.ReactNode}){return <p className="v2-empty">{children}</p>}
const dailyTime=(at:string)=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(at));
function ChecklistRow({row,editable,onCheck}:{row:DailyRelease|DailyAcquire;editable:boolean;onCheck:()=>void}){
 const c=row.kind==='release'?row.candidate:row.target,release=row.kind==='release',done=row.status==='done';
 const title=speciesName(c.species)+' · '+(release?row.candidate.label:row.target.label);
 const sub=release?'#'+row.candidate.ordinal+' · '+row.candidate.location+' · 盤點約 '+row.candidate.hearts+' 紅心 · 保留 '+row.candidate.keeperOrdinals.map(n=>'#'+n).join('、'):row.target.missing.join('、');
 const state=done?'已同步'+(row.completedAt?' · '+dailyTime(row.completedAt):''):row.status==='verify'?'待核對':row.status==='deferred'?'暫停':release?'已放生後勾選':'取得普通花苗後勾選';
 return <label className={'daily-check-row '+(done?'is-done':row.status==='pending'?'is-pending':'is-paused')}>
  <input type="checkbox" checked={done} disabled={!editable||row.status!=='pending'} onChange={e=>{if(e.target.checked)onCheck()}} aria-label={(release?'已在遊戲放生 ':'已在遊戲取得 ')+title}/>
  <span className="daily-check-icon"><SpeciesIcon species={c.species}/><DecorIcon category={c.category} small/></span>
  <span className="daily-check-copy"><strong>{title}</strong><small>{sub||'款式待核對'}</small><small className="daily-check-status">{state}{!done&&row.status!=='pending'?' · '+row.reason:''}</small></span>
  {!release&&row.target.difficulty==='S'&&!done&&<span className="v2-badge">難取得</span>}
 </label>;
}
function DailyChecklist({plan,account,editable,onComplete,onCollection,onRecord}:{plan:DailyPlan;account:AccountId;editable:boolean;onComplete:(a:RecordAction)=>void;onCollection:(mode:CollectionMode,filter?:string)=>void;onRecord:(prefill?:RecordPrefill)=>void}){
 const p=plan.accounts[account];
 const complete=(row:DailyRelease|DailyAcquire)=>onComplete({account,kind:'completeRecommendation',planDate:plan.date,recommendationId:row.id,confirmed:true});
 const done=(rows:(DailyRelease|DailyAcquire)[])=>rows.filter(r=>r.status==='done').length;
 const pending=(rows:(DailyRelease|DailyAcquire)[])=>rows.filter(r=>r.status==='pending').length;
 return <section className="daily-checklist" aria-label="每日建議清單">
  <div className="daily-check-heading"><div><h3>{plan.date.slice(5).replace('-','/')} 建議清單</h3><p>完成遊戲操作才勾選；每晚 23:00（台灣時間）換下一天清單。</p></div><span className="daily-check-progress">{done([...p.release,...p.acquire])} / {p.release.length+p.acquire.length} 已同步</span></div>
  {!p.available?<p className="notice">收藏基準待核對，暫不產生建議。仍可手動同步已完成的操作。</p>:<div className="v2-action-grid daily-check-grid">
   <TaskCard icon="release" title="推薦放生" count={pending(p.release)} unit="隻待核對" desc="只列容量有需求的低心數重複候選。先在遊戲確認本人、心數及同款保留者，放生後才勾選。" more="查看其他整理候選" onMore={()=>onCollection('release')}>
    {p.release.map(row=><ChecklistRow key={row.id} row={row} editable={editable} onCheck={()=>complete(row)}/>)}
    {!p.release.length&&<Empty>{p.releaseNeeded?'目前沒有可安全核對的優先候選，請勿為湊數放生。':'目前不需整理。'}</Empty>}
    {p.releaseShortfall>0&&<p className="daily-check-note">其餘空間需求尚未找到可核對的候選，先延後孵化。</p>}
    <button className="audit-link daily-manual-link" disabled={!editable} onClick={()=>onRecord({kind:'inventoryRelease'})}>其他已放生 →</button>
   </TaskCard>
   <TaskCard icon="acquire" title="優先取得" count={pending(p.acquire)} unit="株" desc={'剩 '+p.seedFree+' 格花苗空間。遇到這些來源時優先取得，不必特地前往。'} more="查看完整取得策略" onMore={()=>onCollection('acquire','acquire')}>
    {p.acquire.map(row=><ChecklistRow key={row.id} row={row} editable={editable} onCheck={()=>complete(row)}/>)}
    {!p.acquire.length&&<Empty>目前沒有可安排的新花苗；先處理現有花苗或核對資料。</Empty>}
    <button className="audit-link daily-manual-link" disabled={!editable} onClick={()=>onRecord({kind:'collect'})}>其他花苗／金色花苗 →</button>
   </TaskCard>
  </div>}
  <p className="footnote">勾選成功後會在本日保留完成狀態，並同步到所有裝置。誤登記可至紀錄復原最近一筆。</p>
 </section>;
}
export function TodayWorkspace({a,projection,stale,editable,total,capacity,items,plan,account,onComplete,onCollection,onRecord}:{a:SmartAccount;projection:SmartProjection|null;stale:boolean;editable:boolean;total:number;capacity:number;items:SeedItem[];plan?:DailyPlan|null;account:AccountId;onComplete:(action:RecordAction)=>void;onCollection:(mode:CollectionMode,filter?:string)=>void;onRecord:(prefill?:RecordPrefill)=>void}){
 const rosterStale=stale||!!projection?.rosterChanged;
 const selected=rosterStale?[]:a.candidates.filter(x=>x.tier==='primary'&&!candidateBlock(a,x)).map(x=>x.id);
 const batch=buildReplacementBatch(a,Math.max(0,capacity-total),a.desiredBuffer,a.plannedIds,selected);
 const findSeed=(s:Seed)=>items.find(i=>(i.id===s.id||i.id==='baseline-'+s.id)&&i.stage===(s.planted?'planted':'stored'));
 const recordSeed=(s:Seed)=>{const item=findSeed(s);if(!item)return;onRecord({kind:s.planted?'hatch':'plant',seedType:item.seedType,color:item.color??item.detail.knownColor??undefined,seedId:item.id,source:s.planted?'planted':'stored'})};
 return <><div className="v2-page-title"><div><h2>今天要做什麼</h2><p>直接勾選已完成的建議，其餘操作仍可快速同步。</p></div><button className="v2-primary" disabled={!editable} onClick={()=>onRecord()}>＋ 登記進度</button></div>
 <QuickRecordActions editable={editable} onRecord={onRecord}/>
 {!!a.uncertainSpecies?.length&&<p className="notice">已登記放生，但 {a.uncertainSpecies.map(speciesName).join('、')} 飾品身分待核對；其他顏色繼續分析。</p>}
 {stale?<section className="panel v2-stale"><h3>目前資料需要重新核對</h3><p>先查看歷史清單或更新盤點，不使用過期資料推薦放生或新花苗。</p><button className="refresh" onClick={()=>onCollection('roster')}>查看收藏清單 →</button></section>:<>
 {plan?<DailyChecklist plan={plan} account={account} editable={editable} onComplete={onComplete} onCollection={onCollection} onRecord={onRecord}/>:<p className="notice">每日建議尚未取得，請更新資料；仍可使用快速同步。</p>}
 <div className="v2-page-title daily-secondary-title"><div><h2>培養與種植</h2><p>依即時庫存及已登記的收藏結果調整。</p></div></div>
 <div className="v2-action-grid">
 <TaskCard icon="grow" title="優先培養" count={batch.grow.length} unit="隻" desc="先讓已有個體取得飾品，不增加庫存。" more="查看培養清單" onMore={()=>onCollection('roster','grow')} warning={rosterStale?'個體身分仍須重新核對。':undefined}>{batch.grow.length?batch.grow.slice(0,3).map(x=><Item key={x.id} species={x.species} category={x.category} title={category(x.category)} sub={(x.assessment?.missing.join('、')||'飾品待確認')+' · #'+x.ordinal}/>):<Empty>沒有已辨識的待培養個體。</Empty>}{batch.grow.length>3&&<p className="v2-rest">另有 {batch.grow.length-3} 隻，查看完整清單</p>}</TaskCard>
 <TaskCard icon="seed" title="種植／孵化" count={batch.steps.length} unit="株" desc={'依空間與收藏價值安排；保留 '+a.desiredBuffer+' 格個體空間。'} more="查看本批花苗" onMore={()=>onCollection('batch')}>{batch.steps.length?batch.steps.map(({seed:s,candidates})=><Item key={s.id} species={s.species} category={s.category} title={s.label} sub={(s.missing.length?s.missing.join('、'):s.series??'實際款式待核對')+(s.ordinal===null?'':' · #'+s.ordinal)+(candidates.length?' · 孵化前需核對 '+candidates.length+' 隻候選':'')} badge={s.ready?'成熟待拔':s.planted?'種植中':'待種植'} onRecord={editable&&findSeed(s)?()=>recordSeed(s):undefined} recordLabel={s.planted?'登記拔起':'登記種植'}/>):<Empty>暫無符合條件的批次，先培養已有個體。</Empty>}</TaskCard>
 </div></>}
 </>
}
const SPECIES_ORDER=['red','yellow','blue','purple','white','winged','rock','ice'];
