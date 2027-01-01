import React,{useState} from 'react';
import {ManagementOverview,ActivityOverview,TransitionReleaseReference,type InventoryTotals} from './management-overview';
import {DailyStrategyPanel,ReleaseReviewList,PlantRecommendation} from './daily-strategy';
import {groupSpecies} from './roster-review.mjs';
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
function TaskCard({icon,title,count,unit,desc,children,more,onMore,warning}:{icon:'grow'|'seed'|'release'|'acquire';title:string;count:number|string;unit:string;desc:string;children:React.ReactNode;more?:string;onMore?:()=>void;warning?:string}){
 return <section className="panel v2-task"><div className="v2-task-head"><span className="v2-task-icon"><WorkspaceIcon name={icon}/></span><h3>{title}</h3><strong>{count}<small> {unit}</small></strong></div><p className="v2-description">{desc}</p>{warning&&<p className="v2-warning">{warning}</p>}<div className="v2-task-list">{children}</div>{more&&onMore&&<button className="v2-more" onClick={onMore}>{more}<WorkspaceIcon name="arrow"/></button>}</section>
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
function DailyChecklist({plan,account,editable,lastUndo,latestOperation,pendingAction,onComplete,onUndo,onCollection,onRecord,customRelease,queuedSeedRecommendations=[],queuedInventoryRecommendations=[]}:{plan:DailyPlan;account:AccountId;editable:boolean;lastUndo?:string|null;latestOperation?:RecordEntry;pendingAction:RecordAction|null;onComplete:(a:RecordAction)=>Promise<boolean>;onUndo:(id:string)=>void;onCollection:(mode:CollectionMode,filter?:string)=>void;onRecord:(prefill?:RecordPrefill)=>void;customRelease?:React.ReactNode;queuedSeedRecommendations?:string[];queuedInventoryRecommendations?:string[]}){
 const p=plan.accounts[account],strategy=p.strategy;
 const reviewTotal=(strategy?.reviewCount??0)+(strategy?.conditionalCount??0),goldReviewTotal=strategy?.goldReviewCount??0;
 const [selected,setSelected]=useState<string[]>([]);
 const [goldQuantities,setGoldQuantities]=useState<Record<string,number>>({});
 const goldQuantity=(id:string,max:number)=>Math.max(1,Math.min(max,goldQuantities[id]??max));
 const all:ChecklistItem[]=[...p.release,...p.acquire],done=countDone(all),pending=countPending(all)+reviewTotal+goldReviewTotal,paused=all.length-countDone(all)-countPending(all);
 const action=pendingAction?.account===account?pendingAction:null;
 const showRows=(rows:ChecklistItem[])=>rows.filter(r=>r.status==='pending'&&!queuedSeedRecommendations.includes(r.id)&&!queuedInventoryRecommendations.includes(r.id));
 const archivedRows=(rows:ChecklistItem[])=>rows.filter(r=>r.status!=='pending');
 const selectedRows=(rows:ChecklistItem[])=>rows.filter(r=>r.status==='pending'&&!queuedSeedRecommendations.includes(r.id)&&!queuedInventoryRecommendations.includes(r.id)&&selected.includes(r.id));
 const reviewRows=(strategy?.review??[]).filter(r=>(r.tier==='check'||r.tier==='conditional')&&!queuedInventoryRecommendations.includes(r.id));
 const queuedReview=reviewRows.filter(r=>selected.includes(r.id)).map(r=>({id:r.id,review:true as const}));
 const goldRows=(strategy?.goldReview??[]).filter(r=>!queuedInventoryRecommendations.includes(r.id));
 const queuedGold=goldRows.filter(r=>selected.includes(r.id)).map(r=>({id:r.id,goldQuantity:goldQuantity(r.id,r.quantity)}));
 const queuedRelease=[...selectedRows(p.release),...queuedReview,...queuedGold],queuedAcquire=selectedRows(p.acquire);
 const toggleId=(id:string)=>setSelected(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]);
 const toggle=(row:ChecklistItem)=>toggleId(row.id);
 type SelectedItem={id:string;review?:true;goldQuantity?:number};
 const selectedQuantity=(rows:SelectedItem[])=>rows.reduce((n,r)=>n+(r.goldQuantity??1),0);
 async function complete(rows:SelectedItem[]){
  const actions:SingleRecordAction[]=rows.map(row=>({account,kind:'completeRecommendation',planDate:plan.date,recommendationId:row.id,confirmed:true,...(row.review?{reviewConfirmed:true as const}:row.goldQuantity?{goldReviewConfirmed:true as const,goldReviewQuantity:row.goldQuantity}:{})}));
  if(actions.length&&selectedQuantity(rows)<=30&&editable&&await onComplete({account,kind:'batch',confirmed:true,actions})){setSelected(v=>v.filter(id=>!rows.some(r=>r.id===id)));setGoldQuantities(v=>Object.fromEntries(Object.entries(v).filter(([id])=>!rows.some(r=>r.id===id))))}
 }
 const pendingFor=(row:ChecklistItem):'check'|'undo'|null=>action?.kind==='completeRecommendation'&&action.recommendationId===row.id&&action.planDate===plan.date?'check':action?.kind==='batch'&&action.actions.some(a=>a.kind==='completeRecommendation'&&a.recommendationId===row.id&&a.planDate===plan.date)?'check':(action?.kind==='undo'||action?.kind==='undoBatch')&&action.targetId===row.eventId?'undo':null;
 const render=(row:ChecklistItem)=><ChecklistRow key={row.id} row={row} editable={editable} selected={row.status==='pending'&&selected.includes(row.id)} pending={pendingFor(row)} lastUndo={lastUndo} undoBatch={(latestOperation?.batchSize??1)>1} onCheck={()=>toggle(row)} onUndo={onUndo}/>;
 const archived=(rows:ChecklistItem[])=>{const list=archivedRows(rows);return list.length?<details className="daily-completed"><summary>已同步 {countDone(list)} 項{list.length>countDone(list)?' · 暫停 '+(list.length-countDone(list))+' 項':''}</summary>{list.map(render)}</details>:null;};
 const reviewPending=(id:string)=>action?.kind==='batch'&&action.actions.some(a=>a.kind==='completeRecommendation'&&a.recommendationId===id&&a.planDate===plan.date);
 const submitBar=(rows:SelectedItem[],label:string,unit:string)=><div className="batch-select-bar"><div><strong>已選取 {selectedQuantity(rows)} {unit}</strong><small>{'確認已在遊戲完成，先加入本地清單'}</small></div><button className="primary-action" disabled={!editable||!rows.length||selectedQuantity(rows)>30} onClick={()=>void complete(rows)}>{label} {selectedQuantity(rows)} {unit}</button></div>;
 return <section className="daily-checklist" aria-label="每日建議清單">
  <div className="daily-check-heading"><div><h3>{plan.date.slice(5).replace('-','/')} 行動清單</h3><p>完成遊戲操作後多選，加入待同步清單。</p></div><span className="daily-check-progress"><strong>{pending}</strong><span> 項可登記</span></span></div>
  {latestOperation&&<LatestOperation entry={latestOperation} editable={editable} pending={(action?.kind==='undo'||action?.kind==='undoBatch')&&action.targetId===latestOperation.id} onUndo={onUndo}/>}
  {!p.available?<><p className="notice">收藏基準待核對，暫不產生建議。仍可手動同步已完成的操作。</p>{customRelease}</>:<div className="v2-action-grid daily-check-grid">
   <TaskCard icon="release" title="推薦放生" count={countPending(p.release)+reviewTotal+goldReviewTotal} unit="隻候選" desc="先核對保留者、友好度及非當期加成，再實際放生；完成後才同步。">
    {plan.policy&&<p className="daily-check-note"><WorkspaceIcon name="info"/><span>目前空格 {p.freeSlots??0} / 目標 {plan.policy.freeTarget}{strategy?' · 孵化後需整理 '+strategy.afterHatchNeed+' 隻':''}。</span></p>}
    {!!showRows(p.release).length&&<h4 className="release-review-heading">可勾選同步 · {countPending(p.release)} 隻</h4>}
    {showRows(p.release).map(render)}
    {strategy&&<ReleaseReviewList s={{...strategy,review:strategy.review.filter(r=>!queuedInventoryRecommendations.includes(r.id)),goldReview:goldRows}} selection={{selected:id=>selected.includes(id),pending:reviewPending,editable,onToggle:toggleId,goldQuantity,onGoldQuantity:(id,n)=>{setGoldQuantities(v=>({...v,[id]:n}));setSelected(v=>v.filter(x=>x!==id))}}}/>}
    {!!(showRows(p.release).length+reviewRows.length+goldRows.length)&&<><div className="release-batch-caption"><strong>批次放生</strong>{queuedRelease.length>0&&<button type="button" className="audit-link" disabled={!editable} onClick={()=>setSelected(v=>v.filter(id=>!queuedRelease.some(r=>r.id===id)))}>清除選取</button>}</div>{submitBar(queuedRelease,'加入放生清單','隻')}{selectedQuantity(queuedRelease)>30&&<p className="v2-warning">每批最多 30 隻。</p>}</>}
    {!!p.reviewDone?.length&&<details className="daily-completed"><summary>今日已同步覆核放生 {p.reviewDone.reduce((n,r)=>n+(r.quantity??1),0)} 隻</summary>{p.reviewDone.map(r=><div className="strategy-row" key={r.eventId}><SpeciesIcon species={r.species}/><div><strong>{speciesName(r.species)} · {r.label}{r.goldReview?' × '+r.quantity:' · #'+r.ordinal}</strong><small>已同步 · {dailyTime(r.completedAt)}</small></div><span className="strategy-status">完成</span></div>)}</details>}
    {!showRows(p.release).length&&!reviewTotal&&!goldReviewTotal&&<Empty>{(strategy?.afterHatchNeed??p.releaseNeeded)?'目前沒有符合保留規則的候選。':'已達空間目標，暫不放生。'}</Empty>}
    {queuedInventoryRecommendations.length>0&&<p className="notice">{queuedInventoryRecommendations.length} 項推薦放生已加入庫存待同步清單。</p>}{archived(p.release)}
    {!strategy&&p.releaseShortfall>0&&<p className="daily-check-note"><WorkspaceIcon name="info"/><span>仍缺 {p.releaseShortfall} 格空間，暫無足夠安全候選，先延後孵化。</span></p>}
    <TransitionReleaseReference plan={plan} account={account}/>
    {customRelease}
   </TaskCard>
   {strategy&&<TaskCard icon="seed" title="推薦種植" count={strategy.seeds.filter(r=>!r.planted&&r.action!=='eventReview').length} unit="株" desc="當期活動、舊活動缺款、常駐補缺依序安排。" more="開啟種植管理" onMore={()=>onRecord({kind:'plant'})}><PlantRecommendation s={strategy}/></TaskCard>}
   <TaskCard icon="acquire" title="推薦取得" count={countPending(p.acquire)} unit="株" desc={'花苗剩 '+p.seedFree+' 格；當期活動金苗優先，普通苗先補常駐缺口。'} more="開啟花苗取得" onMore={()=>onRecord({kind:'collect'})}>
    {p.management&&p.management.activeSeries.length>0&&<p className="management-acquire-hint">當期活動 {p.management.activeEventUncertain?'至少 ':''}{p.management.activeEventCount}/{p.management.eventTarget} 隻；{p.management.activeSeries.some(x=>x.unconfirmed?.length)?'優先補齊尚未確認圖鑑的活動系列（'+p.management.activeSeries.filter(x=>x.unconfirmed?.length).map(x=>x.label+' '+x.unconfirmed!.length+' 款').join('、')+'）。':p.management.activeEventCount<p.management.eventTarget?'優先取得當期活動金苗（'+p.management.activeSeries.map(x=>x.label).join('、')+'）。':'活動戰力已達目標，優先補普通收藏。'}</p>}
    {p.management&&<p className="management-acquire-hint">{p.management.preferred.length?'優先色：'+p.management.preferred.map(speciesName).join('、'):'現有花苗可先補足已知缺口，優先補收藏。'} 主題樂園暫停主動取得。</p>}
    {showRows(p.acquire).map(render)}
    {!!showRows(p.acquire).length&&submitBar(queuedAcquire,'加入取得清單','株')}
    {queuedSeedRecommendations.length>0&&<p className="notice">{queuedSeedRecommendations.length} 項推薦取得已加入花苗待同步清單。</p>}{!showRows(p.acquire).length&&!queuedSeedRecommendations.length&&<Empty>先使用現有花苗。</Empty>}
    {archived(p.acquire)}
    <button className="audit-link daily-manual-link" disabled={!editable} onClick={()=>onRecord({kind:'collect'})}>＋ 登記其他花苗</button>
   </TaskCard>
  </div>}
  <div className="daily-check-help"><WorkspaceIcon name="info"/><p>推薦取得及放生先加入各自待同步清單，再一次提交。復原只修正網頁紀錄。</p></div>
 </section>;
}
export function TodayWorkspace({a,projection,stale,editable,total,capacity,items,plan,inventory,account,latestOperation,lastUndo,pendingAction,onComplete,onUndo,onCollection,onRecord,customRelease,queuedSeedRecommendations=[],queuedInventoryRecommendations=[]}:{a:SmartAccount;projection:SmartProjection|null;stale:boolean;editable:boolean;total:number;capacity:number;items:SeedItem[];plan?:DailyPlan|null;inventory?:InventoryTotals;account:AccountId;latestOperation?:RecordEntry;lastUndo?:string|null;pendingAction:RecordAction|null;onComplete:(action:RecordAction)=>Promise<boolean>;onUndo:(id:string)=>void;onCollection:(mode:CollectionMode,filter?:string)=>void;onRecord:(prefill?:RecordPrefill)=>void;customRelease?:React.ReactNode;queuedSeedRecommendations?:string[];queuedInventoryRecommendations?:string[]}){
 return <><div className="v2-page-title"><div><h2>帳號管理</h2></div><button className="v2-primary" disabled={!editable} onClick={()=>onRecord()}>種植管理</button></div>
 {projection?.partialReview&&<section className="panel" aria-label="局部核對狀態"><h3>部分個體待核對</h3><p>庫存、圖鑑與花盆已同步，可依圖鑑規劃種植及取得。未核對的舊候選不列入放生推薦；實機確認的同款重複候選會單獨顯示。取得前請確認遊戲內沒有同來源待培養個體。</p><ul>{projection.partialReview.groups.map(g=><li key={[g.category,g.series,g.color].join('|')}>{speciesName(groupSpecies(g.color)??'')} · {({ornament2025:'2025 裝飾球',handbell:'手鐘',fifthAnniversaryToyJewelry:'五週年玩具飾品',roadsideSticker:'路邊貼紙（未核實細款）'} as Record<string,string>)[g.series]??g.series}：{g.expected} → {g.count} 隻</li>)}</ul>{projection.partialReview.invalidated>0&&<p>{projection.partialReview.invalidated} 組在盤點後有異動，待重新核對。</p>}</section>}
 {!projection?.partialReview&&!!a.uncertainSpecies?.length&&<p className="notice">{a.uncertainSpecies.map(speciesName).join('、')} 飾品待核對；其他顏色繼續分析。</p>}
 <ManagementOverview plan={plan} account={account} capacity={capacity} inventory={inventory}/>
 {stale?<section className="panel v2-stale"><h3>資料需要核對</h3><p>庫存仍可查看；暫停未核實的推薦。</p><button className="refresh" onClick={()=>onCollection('roster')}>查看飾品圖鑑</button>{customRelease}</section>:plan?<DailyChecklist key={account+'|'+plan.date+'|'+plan.baseKey+'|'+plan.revision} plan={plan} account={account} editable={editable} lastUndo={lastUndo} latestOperation={latestOperation} pendingAction={pendingAction} onComplete={onComplete} onUndo={onUndo} onCollection={onCollection} onRecord={onRecord} customRelease={customRelease} queuedSeedRecommendations={queuedSeedRecommendations} queuedInventoryRecommendations={queuedInventoryRecommendations}/>:<p className="notice">每日建議尚未取得，請更新資料。</p>}
 {!stale&&plan?.accounts[account].strategy&&<DailyStrategyPanel plan={plan} account={account} s={plan.accounts[account].strategy!}/>}
 {plan&&<ActivityOverview plan={plan} account={account}/>}

 </>;
}
const SPECIES_ORDER=['red','yellow','blue','purple','white','winged','rock','ice'];

