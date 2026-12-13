import React,{useState} from 'react';
import {CATEGORIES} from './decor-catalog.mjs';
import {SPECIES_LABEL,type Species} from './ordinary-audit-model';
import {DecorIcon,SpeciesIcon} from './visual-icons';
import {buildReplacementBatch,candidateBlock,type SmartAccount,type SmartProjection,type Seed,type Candidate} from './smart-management.mjs';
import type {SeedItem,RecordPrefill,AccountId,RecordAction,RecordEntry,SingleRecordAction} from './manual';
import type {DailyPlan,DailyRelease,DailyAcquire} from './daily-checklist-model';
import './workspace-v2.css';

export type CollectionMode='batch'|'acquire'|'seed'|'roster'|'release'|'missing';
const labels=new Map(CATEGORIES.map(x=>[x.id,x.name]));
const category=(x:string)=>labels.get(x)??'活動限定';
const speciesName=(x:string)=>x==='gold'?'金色':x==='large'?'大花苗':SPECIES_LABEL[x as Species]??'顏色待核對';
const paths={today:'M12 3v18M3 12h18M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16',collection:'M3 5h18v15H3zM3 10h18M9 10v10',record:'M5 4h14v17H5zM9 2v4m6-4v4M8 11h8m-8 5h8',settings:'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',grow:'M12 21V10M12 13C7 13 3 9 3 5c6 0 9 3 9 8Zm0-2c0-5 4-8 9-8 0 5-4 8-9 8Z',seed:'M12 21c-5 0-8-5-5-10l5-7 5 7c3 5 0 10-5 10Zm0-13v7',release:'M5 12h14m-5-5 5 5-5 5M8 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3',acquire:'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16m0 4v8m-4-4h8',arrow:'m9 6 6 6-6 6',undo:'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12',check:'m5 12 4 4 10-10',close:'m6 6 12 12M18 6 6 18',clock:'M12 7v5l3 2m9-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0',info:'M12 11v5m0-9h.01m10 5a10 10 0 1 1-20 0 10 10 0 0 1 20 0'} as const;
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
type ChecklistItem=DailyRelease|DailyAcquire;
const countDone=(rows:ChecklistItem[])=>rows.filter(r=>r.status==='done').length;
const countPending=(rows:ChecklistItem[])=>rows.filter(r=>r.status==='pending').length;
function SyncSpinner(){return <span className="v2-spinner" aria-hidden="true"/>}
function UndoButton({disabled,onClick,label='復原',title}:{disabled:boolean;onClick:()=>void;label?:string;title:string}){
 return <button type="button" className="daily-undo" disabled={disabled} onClick={onClick} aria-label={title} title="只修正網站紀錄，不會還原遊戲操作"><WorkspaceIcon name="undo"/><span>{label}</span></button>;
}
function LatestOperation({entry,editable,pending,onUndo}:{entry:RecordEntry;editable:boolean;pending:boolean;onUndo:(id:string)=>void}){
 return <div className="daily-latest"><span className="daily-latest-icon"><WorkspaceIcon name="check"/></span><div><small>本帳號最近一筆可復原紀錄 · {dailyTime(entry.at)}</small><strong>{entry.summary}</strong></div>{pending?<span className="daily-inline-status" role="status"><SyncSpinner/>復原中</span>:<UndoButton disabled={!editable} label={(entry.batchSize??1)>1?'復原整批':'復原'} title={(entry.batchSize??1)>1?'復原最近一批：只修正網站紀錄':'復原最近一筆：只修正網站紀錄'} onClick={()=>onUndo(entry.id)}/>}</div>;
}
function ChecklistRow({row,editable,pending,lastUndo,selected,undoBatch,onCheck,onUndo}:{row:ChecklistItem;editable:boolean;pending:'check'|'undo'|null;lastUndo?:string|null;selected:boolean;undoBatch:boolean;onCheck:()=>void;onUndo:(id:string)=>void}){
 const c=row.kind==='release'?row.candidate:row.kind==='releaseGroup'?row.group:row.target,release=row.kind!=='acquire',done=row.status==='done',canUndo=done&&!!row.eventId&&row.eventId===lastUndo;
 const colorName=speciesName(c.species),name=row.kind==='release'?row.candidate.label.replace(new RegExp('^'+colorName+'[・·\\s]*'),''):row.kind==='releaseGroup'?row.group.label:row.target.label;
 const title=colorName+' · '+name+(row.kind==='releaseGroup'&&row.slots>1?'（'+row.slot+'/'+row.slots+'）':'');
 const sub=row.kind==='release'?'#'+row.candidate.ordinal+' · '+row.candidate.location+' · 盤點約 '+row.candidate.hearts+' 紅心 · 保留 '+row.candidate.keeperOrdinals.map(n=>'#'+n).join('、'):row.kind==='releaseGroup'?'重複組 · 盤點／紀錄 '+row.group.held+' 隻 · 先核對同款、低心及保留者':row.target.missing.join('、');
 const state=done?'已同步'+(row.completedAt?' · '+dailyTime(row.completedAt):''):selected?'已選取 · 尚未同步':row.status==='verify'?'待核對':row.status==='deferred'?'暫停':release?'確認未滿心、實際放生後勾選':'取得普通花苗後勾選';
 const statusIcon=done?'check':row.status==='verify'?'info':row.status==='deferred'?'clock':null;
 return <div className={'daily-check-row '+(pending?'is-syncing':done?'is-done':selected?'is-selected':row.status==='pending'?'is-pending':'is-paused')} aria-busy={!!pending}>
  <label className="daily-check-hit"><input type="checkbox" checked={done||selected} disabled={!editable||row.status!=='pending'||!!pending} onChange={onCheck} aria-label={(release?'已在遊戲放生 ':'已在遊戲取得 ')+title}/><span className="daily-check-box" aria-hidden="true">{pending?<SyncSpinner/>:done||selected?<WorkspaceIcon name="check"/>:null}</span></label>
  <span className="daily-check-icon"><SpeciesIcon species={c.species}/><DecorIcon category={c.category} small/></span>
  <div className="daily-check-copy"><strong>{title}</strong><small>{sub||'款式待核對'}</small><span className={'daily-check-status '+(done?'complete':selected?'queued':row.status==='pending'?'waiting':'paused')} role={pending?'status':undefined}>{pending?<><SyncSpinner/>{pending==='undo'?'復原中…':'同步中…'}</>:<>{statusIcon&&<WorkspaceIcon name={statusIcon}/>}<span>{state}{!done&&row.status!=='pending'?' · '+row.reason:''}</span></>}</span></div>
  {canUndo?<UndoButton disabled={!editable||!!pending} label={undoBatch?'復原整批':'復原'} title={(undoBatch?'復原整批 ':'復原 ')+title+'：只修正網站紀錄'} onClick={()=>onUndo(row.eventId!)}/>:row.kind==='acquire'&&row.target.difficulty==='S'&&row.status==='pending'?<span className="v2-badge daily-rare">難取得</span>:null}
 </div>;
}
function DailyChecklist({plan,account,editable,lastUndo,latestOperation,pendingAction,onComplete,onUndo,onCollection,onRecord}:{plan:DailyPlan;account:AccountId;editable:boolean;lastUndo?:string|null;latestOperation?:RecordEntry;pendingAction:RecordAction|null;onComplete:(a:RecordAction)=>Promise<boolean>;onUndo:(id:string)=>void;onCollection:(mode:CollectionMode,filter?:string)=>void;onRecord:(prefill?:RecordPrefill)=>void}){
 const p=plan.accounts[account];
 const [selected,setSelected]=useState<string[]>([]);
 const all:ChecklistItem[]=[...p.release,...p.acquire],done=countDone(all),pending=countPending(all),paused=all.length-done-pending;
 const action=pendingAction?.account===account?pendingAction:null;
 const latestInList=!!lastUndo&&all.some(r=>r.status==='done'&&r.eventId===lastUndo);
 const selectedRows=(rows:ChecklistItem[])=>rows.filter(r=>r.status==='pending'&&selected.includes(r.id));
 const queuedRelease=selectedRows(p.release),queuedAcquire=selectedRows(p.acquire);
 const toggle=(row:ChecklistItem)=>setSelected(v=>v.includes(row.id)?v.filter(id=>id!==row.id):[...v,row.id]);
 async function complete(rows:ChecklistItem[]){
  const actions:SingleRecordAction[]=rows.map(row=>({account,kind:'completeRecommendation',planDate:plan.date,recommendationId:row.id,confirmed:true}));
  if(actions.length&&editable&&await onComplete({account,kind:'batch',confirmed:true,actions})){setSelected(v=>v.filter(id=>!rows.some(r=>r.id===id)))}
 }
 const pendingFor=(row:ChecklistItem):'check'|'undo'|null=>action?.kind==='completeRecommendation'&&action.recommendationId===row.id&&action.planDate===plan.date?'check':action?.kind==='batch'&&action.actions.some(a=>a.kind==='completeRecommendation'&&a.recommendationId===row.id&&a.planDate===plan.date)?'check':(action?.kind==='undo'||action?.kind==='undoBatch')&&action.targetId===row.eventId?'undo':null;
 const render=(row:ChecklistItem)=><ChecklistRow key={row.id} row={row} editable={editable} selected={row.status==='pending'&&selected.includes(row.id)} pending={pendingFor(row)} lastUndo={lastUndo} undoBatch={(latestOperation?.batchSize??1)>1} onCheck={()=>toggle(row)} onUndo={onUndo}/>;
 const submitBar=(rows:ChecklistItem[],label:string,unit:string)=><div className="batch-select-bar"><div><strong>已選取 {rows.length} {unit}</strong><small>確認已在遊戲完成，再一次同步</small></div><button className="primary-action" disabled={!editable||!rows.length} onClick={()=>void complete(rows)}>{label} {rows.length} {unit}</button></div>;
 return <section className="daily-checklist" aria-label="每日建議清單">
  <div className="daily-check-heading"><div><h3>{plan.date.slice(5).replace('-','/')} 建議清單</h3><p>遊戲完成後多選、一次同步 · 每晚 23:00 換日</p></div><span className="daily-check-progress"><strong>{done}</strong><span> / {all.length} 完成</span></span></div>
  {p.available&&<div className="daily-progress-panel"><div className="daily-progress-track" role="progressbar" aria-label="今日完成進度" aria-valuemin={0} aria-valuemax={Math.max(1,all.length)} aria-valuenow={done}><i style={{width:all.length?done/all.length*100+'%':'0%'}}/></div><div className="daily-progress-meta"><span>{pending} 項待完成{paused>0?' · '+paused+' 項暫停':''}</span><span>{all.length>0&&pending===0&&paused===0?'本日清單已完成':'依雲端紀錄更新'}</span></div></div>}
  {latestOperation&&!latestInList&&<LatestOperation entry={latestOperation} editable={editable} pending={(action?.kind==='undo'||action?.kind==='undoBatch')&&action.targetId===latestOperation.id} onUndo={onUndo}/>}
  {!p.available?<p className="notice">收藏基準待核對，暫不產生建議。仍可手動同步已完成的操作。</p>:<div className="v2-action-grid daily-check-grid">
   <TaskCard icon="release" title="推薦放生" count={countPending(p.release)} unit="隻" desc={plan.policy?'先保留當期活動、唯一款及滿心個體。重複組須在遊戲確認同款（貼紙須核對字樣）、未滿四紅心且無金心，再放生並逐隻勾選。':'確認同一個體、低心數與同款保留者，放生後才勾選。'} more="其他整理候選" onMore={()=>onCollection('release')}>
    {plan.policy&&<p className="daily-check-note"><WorkspaceIcon name="info"/><span>緊急整理：目前空格 {p.freeSlots??0} / 目標 {plan.policy.freeTarget}。紅、黃、藍、白、岩石各保留至少 {plan.policy.elementMinimum} 隻（數量已不足則不再推薦）。</span></p>}
    {p.release.map(render)}
    {!!p.release.length&&submitBar(queuedRelease,'同步放生','隻')}
    {!p.release.length&&<Empty>{p.releaseNeeded?'沒有可安全核對的候選，先延後孵化。':'目前不需整理。'}</Empty>}
    {p.releaseShortfall>0&&<p className="daily-check-note"><WorkspaceIcon name="info"/><span>仍缺 {p.releaseShortfall} 格空間，暫無足夠安全候選，先延後孵化。</span></p>}
    <button className="audit-link daily-manual-link" disabled={!editable} onClick={()=>onRecord({kind:'inventoryRelease'})}>＋ 登記其他放生</button>
   </TaskCard>
   <TaskCard icon="acquire" title="優先取得" count={countPending(p.acquire)} unit="株" desc={'花苗剩 '+p.seedFree+' 格；遇到這些來源時再取得。'} more="完整取得策略" onMore={()=>onCollection('acquire','acquire')}>
    {p.acquire.map(render)}
    {!!p.acquire.length&&submitBar(queuedAcquire,'同步取得','株')}
    {!p.acquire.length&&<Empty>暫無新花苗建議；先處理現有花苗或核對資料。</Empty>}
    <button className="audit-link daily-manual-link" disabled={!editable} onClick={()=>onRecord({kind:'collect'})}>＋ 登記其他花苗</button>
   </TaskCard>
  </div>}
  <div className="daily-check-help"><WorkspaceIcon name="info"/><p>勾選只是待同步，不會立即扣庫存。同步後可復原最近一筆／整批網站紀錄；遊戲內操作無法復原。</p></div>
 </section>;
}
export function TodayWorkspace({a,projection,stale,editable,total,capacity,items,plan,account,latestOperation,lastUndo,pendingAction,onComplete,onUndo,onCollection,onRecord}:{a:SmartAccount;projection:SmartProjection|null;stale:boolean;editable:boolean;total:number;capacity:number;items:SeedItem[];plan?:DailyPlan|null;account:AccountId;latestOperation?:RecordEntry;lastUndo?:string|null;pendingAction:RecordAction|null;onComplete:(action:RecordAction)=>Promise<boolean>;onUndo:(id:string)=>void;onCollection:(mode:CollectionMode,filter?:string)=>void;onRecord:(prefill?:RecordPrefill)=>void}){
 const rosterStale=stale||!!projection?.rosterChanged;
 const selected=rosterStale?[]:a.candidates.filter(x=>x.tier==='primary'&&!candidateBlock(a,x)).map(x=>x.id);
 const batch=buildReplacementBatch(a,Math.max(0,capacity-total),a.desiredBuffer,a.plannedIds,selected);
 const findSeed=(s:Seed)=>items.find(i=>(i.id===s.id||i.id==='baseline-'+s.id)&&i.stage===(s.planted?'planted':'stored'));
 const recordSeed=(s:Seed)=>{const item=findSeed(s);if(!item)return;onRecord({kind:s.planted?'hatch':'plant',seedType:item.seedType,color:item.color??item.detail.knownColor??undefined,seedId:item.id,source:s.planted?'planted':'stored'})};
 return <><div className="v2-page-title"><div><h2>今天要做什麼</h2><p>先完成每日建議，再管理花苗與培養。</p></div><button className="v2-primary" disabled={!editable} onClick={()=>onRecord()}>＋ 其他操作</button></div>
 {!!a.uncertainSpecies?.length&&<p className="notice">已登記放生，但 {a.uncertainSpecies.map(speciesName).join('、')} 飾品身分待核對；其他顏色繼續分析。</p>}
 {stale?<section className="panel v2-stale"><h3>目前資料需要重新核對</h3><p>先查看歷史清單或更新盤點，不使用過期資料推薦放生或新花苗。</p><button className="refresh" onClick={()=>onCollection('roster')}>查看收藏清單 →</button></section>:<>
 {plan?<DailyChecklist key={account+'|'+plan.date} plan={plan} account={account} editable={editable} lastUndo={lastUndo} latestOperation={latestOperation} pendingAction={pendingAction} onComplete={onComplete} onUndo={onUndo} onCollection={onCollection} onRecord={onRecord}/>:<p className="notice">每日建議尚未取得，請更新資料；仍可使用快速同步。</p>}
 <section className="daily-quick-section" aria-label="其他遊戲操作"><div className="daily-quick-heading"><h3>其他遊戲操作</h3><span>沒有在清單中的項目</span></div><QuickRecordActions editable={editable} onRecord={onRecord}/></section>
 <div className="v2-page-title daily-secondary-title"><div><h2>培養與種植</h2><p>依即時庫存及已登記的收藏結果調整。</p></div></div>
 <div className="v2-action-grid">
 <TaskCard icon="grow" title="優先培養" count={batch.grow.length} unit="隻" desc="先讓已有個體取得飾品，不增加庫存。" more="查看培養清單" onMore={()=>onCollection('roster','grow')} warning={rosterStale?'個體身分仍須重新核對。':undefined}>{batch.grow.length?batch.grow.slice(0,3).map(x=><Item key={x.id} species={x.species} category={x.category} title={category(x.category)} sub={(x.assessment?.missing.join('、')||'飾品待確認')+' · #'+x.ordinal}/>):<Empty>沒有已辨識的待培養個體。</Empty>}{batch.grow.length>3&&<p className="v2-rest">另有 {batch.grow.length-3} 隻，查看完整清單</p>}</TaskCard>
 <TaskCard icon="seed" title="種植／孵化" count={batch.steps.length} unit="株" desc={'依空間與收藏價值安排；保留 '+a.desiredBuffer+' 格個體空間。'} more="查看本批花苗" onMore={()=>onCollection('batch')}>{batch.steps.length?batch.steps.map(({seed:s,candidates})=><Item key={s.id} species={s.species} category={s.category} title={s.label} sub={(s.missing.length?s.missing.join('、'):s.series??'實際款式待核對')+(s.ordinal===null?'':' · #'+s.ordinal)+(candidates.length?' · 孵化前需核對 '+candidates.length+' 隻候選':'')} badge={s.ready?'成熟待拔':s.planted?'種植中':'待種植'} onRecord={editable&&findSeed(s)?()=>recordSeed(s):undefined} recordLabel={s.planted?'登記拔起':'登記種植'}/>):<Empty>暫無符合條件的批次，先培養已有個體。</Empty>}</TaskCard>
 </div></>}
 </>
}
const SPECIES_ORDER=['red','yellow','blue','purple','white','winged','rock','ice'];
