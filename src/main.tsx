import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import './manual.css';
import './theme.css';
import {ThemeProvider,ThemeControl} from './theme';
import {SpeciesIcon} from './visual-icons';
import {readAudit} from './ordinary-audit-model';
import {FullCensusOverview,FullCensusInventory,DecorCollectionGrid,type FullCensus} from './full-census';
import {DecorBatch} from './decor-batch';
import {SmartInventory} from './smart-inventory';
import {TodayWorkspace,CapacitySummary,WorkspaceIcon,QuickRecordActions,type CollectionMode} from './workspace-v2';
import {projectSmartAccount,type SmartManagement,type SmartProjection} from './smart-management.mjs';
import {AuditOverview,ReleaseManagement} from './ordinary-audit';
import {CatalogNeeds,DecorWorkspace,SeedInventory} from './catalog';
import {ScanManager} from './scan-manager';
import {DecorOverview} from './allocation';
import {classify,ordinaryTargets,projectDecor,type DecorAccount,type DecorCandidate} from './allocation-model';
import { ManualForm, RecordHistory, recordTime, type RecordAction, type RecordPrefill, type SyncState } from './manual';
import {BatchSeedWorkflow} from './batch-seeds';
import {appendActions,newQueue,prepareCommit,mutationGroupFor,mergeDraftQueues,type MutationQueue,type GroupSubmission,type StoredQueue,type UndoQueue} from './mutation-queue.mjs';
import {readQueues,replaceQueue,replaceQueues} from './mutation-queue-store.mjs';
import {previewSeedQueue} from './seed-queue-preview.mjs';
import {previewInventoryQueue} from './inventory-queue-preview.mjs';
import {previewDecorQueue} from './decor-queue-preview.mjs';
import {previewGlobalQueue,actionGroup} from './global-queue-preview.mjs';
import {reviewGlobalQueue} from './queue-recovery.mjs';
import {QueueRecoveryPanel,downloadQueueBackup,recoveryBackupKey} from './queue-recovery-panel';

import {CloudGate,apiFetch,cloudBuild} from './cloud-auth';

const COLORS = [
  { label: '紅色', color: '#d74e49', text: '紅' },
  { label: '黃色', color: '#e4bb39', text: '黃' },
  { label: '藍色', color: '#4387cc', text: '藍' },
  { label: '紫色', color: '#9361bd', text: '紫' },
  { label: '白色', color: '#d8dfe6', text: '白' },
  { label: '羽翅', color: '#df83b2', text: '翅' },
  { label: '岩石', color: '#69717d', text: '岩' },
  { label: '冰凍', color: '#56bdcf', text: '冰' },
];
const ACCOUNTS = [{id:'main',name:'主帳號'},{id:'c1',name:'C1'},{id:'c2',name:'C2'}] as const;
type ID = typeof ACCOUNTS[number]['id'];
type Page='overview'|'decor'|'smart'|'collection'|'plan'|'release'|'history'|'scan';
type Seedling = { stored: number[]; planted: number[]; gold: number; large: number; plantedGold?:number; plantedLarge?:number };
type Candidate = DecorCandidate & {name:string;series:string;hearts:string};
type Account = DecorAccount & {seedling?:Seedling;eventEstimate?:number[];releaseCandidates?:Candidate[]};
type Snapshot = {date:string;at?:string;level:string;note:string;accounts:Record<ID,Account>;fullCensus?:FullCensus;smartManagement?:SmartManagement};
type Data = {schemaVersion:number;capacity:number;seedCapacity:number;targets:number[];eventTarget:number;reserve:number;lastAttempt:{at:string;status:string;detail:string;ordinaryVariantCensus?:unknown;ordinaryReleaseReview?:unknown;roadsideAudit?:unknown};snapshots:Snapshot[];scanManager?:unknown};
const sum = (n:number[]) => n.reduce((a,b)=>a+b,0);
const formatTime = (s:string) => s.slice(0,10).replaceAll('-','/')+(s.length>10?' '+s.slice(11,16):'');
const deficit = (target:number,count:number) => Math.max(0,target-count);
const validCounts = (a:Account) => !!a.counts && a.counts.length===8 && a.counts.every(x=>Number.isInteger(x)&&x>=0) && sum(a.counts)===a.total;
const validSeeds = (s:Seedling) => s.stored.length===8&&s.planted.length===8&&[...s.stored,...s.planted,s.gold,s.large].every(x=>Number.isInteger(x)&&x>=0);
const EVENTS = ['一般款（含無飾品）','9 月中秋、香腸','10 月萬聖節','11 月週年紀念','五週年零食','其他特殊飾品'];
function Dot({i}:{i:number}){return <span className="color-name"><SpeciesIcon speciesIndex={i}/>{COLORS[i].label}</span>}
function Section({title,desc,children}:{title:string;desc?:string;children:React.ReactNode}){return <section className="panel"><div className="section-heading"><h2>{title}</h2>{desc&&<p>{desc}</p>}</div>{children}</section>}
function App(){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[tab,setTab]=useState<Page>('smart'),[account,setAccount]=useState<ID>('main'),[date,setDate]=useState('latest');
 const [sync,setSync]=useState<SyncState<Data,Snapshot>|null>(null),[online,setOnline]=useState(false),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(''),[syncError,setSyncError]=useState('');
 const syncRef=useRef<SyncState<Data,Snapshot>|null>(null), busyRef=useRef(false),seq=useRef(0);
 const [pendingAction,setPendingAction]=useState<RecordAction|null>(null);
 const [storedQueues,setQueues]=useState<StoredQueue[]>([]),[queueReady,setQueueReady]=useState(false);
 const [recoveryRequested,setRecoveryRequested]=useState(false);
 const queues=storedQueues.filter((q):q is MutationQueue=>q.group!=='undo');
 const undoQueue=storedQueues.find((q):q is UndoQueue=>q.group==='undo');
 const queuesRef=useRef<StoredQueue[]>([]);
 async function refreshQueues(){
   try{
    let list=await readQueues();
    if(list.some(q=>q.group!=='all'&&q.group!=='undo')){
     // Do not discard legacy drafts or change frozen requests. An incompatible
     // draft is still available in the old group panel for review/clear/retry.
     let merged:MutationQueue|null=null;
     try{merged=mergeDraftQueues(list,crypto.randomUUID());}catch{}
     if(merged&&list[0]!==merged)list=await replaceQueues(list,[merged]);
    }
    queuesRef.current=list;setQueues(list);setQueueReady(true);
   }catch(e){setQueueReady(false);setFeedbackKind('error');setFeedback('無法開啟本地待同步清單：'+String(e));}
  }
  useEffect(()=>{void refreshQueues()},[]);
  async function saveQueue(previous:StoredQueue|null,next:StoredQueue|null){
   const list=queuesRef.current.filter(q=>q.account!==(previous??next)?.account||q.group!==(previous??next)?.group);
   if(next)list.push(next);
   if((previous??next)?.group==='all')await replaceQueues(queuesRef.current,list);else await replaceQueue(previous,next);
   queuesRef.current=list;setQueues(list);
  }
 function queueError(e:unknown){setFeedbackKind('error');setFeedback(String(e));}
 async function commitSeedQueue(q:MutationQueue){
  if(busyRef.current||!online||!syncRef.current||date!=='latest')return;
  if(queuesRef.current.some(other=>other.submission&&other.requestId!==q.requestId)){queueError('請先核對其他尚未確認的提交。');return;}
   if(q.group==='all'&&!q.submission&&queuesRef.current.some(other=>other.group!=='all')){queueError('請先核對舊版清單。');return;}
  busyRef.current=true;setBusy(true);setFeedback('');++seq.current;
  let sent=false,refreshOnConflict=false;
  try{
   const state=syncRef.current;
   if(!q.submission){if(q.actions.some(a=>a.kind==='completeRecommendation')&&planExpired)throw new Error('每日推薦已更新，請重新整理。');if(q.group==='all')previewGlobalQueue(state,q);else if(q.group==='inventory')previewInventoryQueue(state,q);else if(q.group==='decor')previewDecorQueue(state,q);else previewSeedQueue(state,q);}
   const prepared=prepareCommit(q,state);
   if(prepared!==q)await saveQueue(q,prepared);
   sent=true;
   const res=await apiFetch('./api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Pikmin-Action':'1'},body:JSON.stringify(prepared.submission satisfies GroupSubmission|null)});
   const payload=await res.json();
   if(!res.ok){
    // A definitive validation/conflict response is a rolled-back transaction.
    // Network/5xx failures remain frozen, preserving the exact retry payload.
    if([400,409].includes(res.status)&&typeof payload.error==='string'){
     await saveQueue(prepared,{...prepared,submission:null});sent=false;
      if(q.group==='all'){setRecoveryRequested(true);refreshOnConflict=res.status===409;}
    }
    throw new Error(payload.error||'HTTP '+res.status);
   }
   accept(payload);
   await saveQueue(prepared,null);
   setFeedbackKind('success');setFeedback('已一次同步 '+q.actions.length+' 筆'+(q.group==='all'?'':q.group==='inventory'?'庫存':q.group==='decor'?'飾品':'花苗')+'操作。');
  }catch(e){queueError(sent?'提交結果尚未確認；已保留原始請求，可安全重新核對：'+String(e):e);await refreshQueues();}
  finally{busyRef.current=false;setBusy(false);if(refreshOnConflict)void load(true);}
 }
 async function discardSeedQueue(q:MutationQueue){
  if(busyRef.current||q.submission||!window.confirm('確定清除未提交的 '+q.actions.length+' 筆網站登記？這不會改變遊戲或雲端資料。'))return;
  busyRef.current=true;setBusy(true);
  try{await saveQueue(q,null);if(q.group==='all')setRecoveryRequested(false);setFeedbackKind('success');setFeedback('已清除本地待同步清單。');}
  catch(e){queueError(e);await refreshQueues();}
  finally{busyRef.current=false;setBusy(false);}
 }
 async function reviewSeedQueue(q:MutationQueue){
  const state=syncRef.current;if(!state||!online||busyRef.current||q.submission||q.baseKey!==state.baseKey)return;
  if(!window.confirm('確認已核對新庫存與待同步操作，使用最新版本重新驗證？'))return;
  busyRef.current=true;setBusy(true);
  try{const next={...q,revision:state.revision};if(q.group==='all')previewGlobalQueue(state,next);else if(q.group==='inventory')previewInventoryQueue(state,next);else if(q.group==='decor')previewDecorQueue(state,next);else previewSeedQueue(state,next);await saveQueue(q,next);await refreshQueues();setFeedbackKind('success');setFeedback('已核對最新版本，尚未送出。');}
  catch(e){queueError(e);await refreshQueues();}
  finally{busyRef.current=false;setBusy(false);}
 }
 async function applyGlobalRecovery(q:MutationQueue,excluded:number[],requestId:string,converted:number[]){
   const state=syncRef.current;if(!state||!online||busyRef.current||q.submission)return;
   busyRef.current=true;setBusy(true);
   try{
    const result=reviewGlobalQueue(state,q,excluded,requestId,new Date().toISOString(),converted);
    if(!result.canApply)throw new Error('仍有待核對的衝突，原始清單未變更。');
    const archive=JSON.parse(localStorage.getItem(recoveryBackupKey)??'[]');
    if(!Array.isArray(archive))throw new Error('本機核對備份格式不符，請先匯出原始清單。');
    archive.push({at:new Date().toISOString(),source:q,excluded,converted,reviewedRevision:state.revision});
    localStorage.setItem(recoveryBackupKey,JSON.stringify(archive));
    await saveQueue(q,result.queue);setRecoveryRequested(false);
    setFeedbackKind('success');setFeedback('已保留原始備份並核對 '+result.queue.actions.length+' 筆，尚未送出。');
   }catch(e){queueError(e);await refreshQueues();}
   finally{busyRef.current=false;setBusy(false);}
 }
 async function undoDraftInventory(q:MutationQueue){
  if(busyRef.current||q.submission||!q.actions.length)return;
  busyRef.current=true;setBusy(true);
  try{await saveQueue(q,q.actions.length===1?null:{...q,actions:q.actions.slice(0,-1)});setFeedbackKind('success');setFeedback('已移除最後一筆未提交的登記。');}
  catch(e){queueError(e);await refreshQueues();}finally{busyRef.current=false;setBusy(false);}
 }
 const [planExpired,setPlanExpired]=useState(false);
 const [feedbackKind,setFeedbackKind]=useState<'success'|'error'>('success');
 const settingsRef=useRef<HTMLDetailsElement>(null);
 const [collectionEntry,setCollectionEntry]=useState<{mode:CollectionMode;filter:string;serial:number}>({mode:'roster',filter:'grow',serial:0});
 const [recordEntry,setRecordEntry]=useState<{prefill?:RecordPrefill;serial:number}>({serial:0});
 function navigate(next:Page){setTab(next);setFeedback('');if(settingsRef.current)settingsRef.current.open=false;window.scrollTo({top:0,behavior:'instant'});}
 function openCollection(mode:CollectionMode='roster',filter='all'){setCollectionEntry(x=>({mode,filter,serial:x.serial+1}));navigate('collection');}
 function openRecord(prefill?:RecordPrefill){setRecordEntry(x=>({prefill,serial:x.serial+1}));navigate(prefill?.kind==='inventoryRelease'?'smart':'plan');}
 function accept(s:SyncState<Data,Snapshot>){if(s.data.schemaVersion!==1||!s.current||!s.marks)throw new Error('同步資料格式不符');syncRef.current=s;setSync(s);setData(s.data);setOnline(true);setSyncError('');setError('');}
 async function submit(action:RecordAction){
  const state=syncRef.current;
  if(busyRef.current||!state||date!=='latest'||!queueReady)return false;
  if(queuesRef.current.some(q=>q.group==='undo')){queueError('請先核對尚未確認的復原。');return false;}
   const actions=action.kind==='batch'?action.actions:action.kind==='undoBatch'?[]:[action];
   const supported=actions.length>0&&actions.every(a=>mutationGroupFor(a.kind)!==null||a.kind==='completeRecommendation');
   if(supported){
    if(queuesRef.current.some(q=>q.group!=='all'||q.submission)){queueError('請先核對舊版或尚未確認的待同步清單。');return false;}
    if(actions.some(a=>a.kind==='completeRecommendation')&&planExpired){queueError('每日推薦已更新，請先重新整理。');return false;}
    busyRef.current=true;setBusy(true);++seq.current;
    try{
     const previous=queuesRef.current.find((q):q is MutationQueue=>q.group==='all')??null;
     const draft=previous??newQueue('main','all',crypto.randomUUID(),state);
     const next=appendActions(draft,actions);
     previewGlobalQueue(state,next);
     prepareCommit(next,state); // Validate limits; do not freeze until user commits.
    await saveQueue(previous,next);
    if(action.kind!=='batch')setRecordEntry(v=>({serial:v.serial+1}));
    setFeedbackKind('success');setFeedback('已加入本地待同步清單，尚未寫入雲端。');return true;
   }catch(e){queueError(e);await refreshQueues();return false;}
   finally{busyRef.current=false;setBusy(false);}
  }
  if(queuesRef.current.some(q=>q.actions.length)){queueError('請先提交或清除待同步清單，避免其他寫入造成資料版本衝突。');return false;}
  if(action.kind!=='undo'&&action.kind!=='undoBatch'){queueError('未支援的功能群組。');return false;}
  if(!online)return false;
  const requestId=crypto.randomUUID(),submission={requestId,baseKey:state.baseKey,revision:state.revision,action};
  const q:UndoQueue={...submission,version:1,group:'undo',account:action.account,actions:[action],submission};
  return sendUndo(q,true);
 }
 async function sendUndo(q:UndoQueue,isNew=false){
  if(busyRef.current||!online||!syncRef.current||date!=='latest')return false;
  busyRef.current=true;setBusy(true);setPendingAction(q.submission.action);setFeedback('');++seq.current;
  let sent=false;
  try{
   if(isNew)await saveQueue(null,q);
   sent=true;
   const res=await apiFetch('./api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Pikmin-Action':'1'},body:JSON.stringify(q.submission)});
   const payload=await res.json();
   if(!res.ok){
    if([400,409].includes(res.status)&&typeof payload.error==='string'){await saveQueue(q,null);sent=false;}
    throw new Error(payload.error||'HTTP '+res.status);
   }
   accept(payload);await saveQueue(q,null);
   setFeedbackKind('success');setFeedback(q.submission.action.kind==='undoBatch'?'已復原整批網站紀錄。':'已復原網站紀錄，庫存及建議已重新計算。');return true;
  }catch(e){queueError(sent?'復原結果尚未確認；已保留原始請求，可安全重新核對：'+String(e):e);await refreshQueues();return false;}
  finally{busyRef.current=false;setBusy(false);setPendingAction(null);}
 }
 async function load(resetDate=false){
  if(busyRef.current)return;const ticket=++seq.current;
  try{const r=await apiFetch('./api/state',{cache:'no-store',signal:AbortSignal.timeout(cloudBuild?20000:5000)});if(!r.ok)throw new Error('HTTP '+r.status);const s=await r.json();if(ticket!==seq.current||busyRef.current)return;accept(s);if(resetDate)setDate('latest');return;}
  catch{if(ticket!==seq.current||busyRef.current)return;setOnline(false);setSyncError('紀錄服務暫時離線；目前只能查看上次資料，不能儲存標記。');}
  if(cloudBuild){if(!syncRef.current)setError('雲端登入尚未完成，或資料服務暫時離線。');return;}
  if(syncRef.current)return;
  try{const r=await fetch('./data/snapshots.json',{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);const d:Data=await r.json();if(d.schemaVersion!==1||!Array.isArray(d.snapshots)||!d.snapshots.length||d.targets.length!==8)throw new Error('資料格式不符');if(ticket===seq.current){setData(d);setError('');if(resetDate)setDate('latest');}}
  catch(e){if(ticket===seq.current)setError(String(e));}
 }
 // Open or explicitly refresh once. Successful actions already return authoritative
 // state; no cloud polling or redundant GET after a write.
 useEffect(()=>{void load();if(cloudBuild)return;const timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},5000);return()=>clearInterval(timer)},[]);
 useEffect(()=>{const due=Date.parse(sync?.dailyPlan?.nextRefreshAt??'');if(!Number.isFinite(due)){setPlanExpired(false);return;}const expire=()=>setPlanExpired(Date.now()>=due);expire();const timer=setTimeout(expire,Math.max(0,due-Date.now()));return()=>clearTimeout(timer)},[sync?.dailyPlan?.nextRefreshAt]);
 if(!data)return <main className="shell"><header><div className="brand"><span className="sprout">✳</span><div><h1>Pikmin Dashboard</h1><p>私人皮克敏管理</p></div></div><ThemeControl/></header><div className="panel">{error?'無法載入紀錄：'+error:'正在讀取紀錄…'} {storedQueues.length>0&&<p>已保留 {storedQueues.reduce((n,q)=>n+q.actions.length,0)} 筆待同步操作；重新連線後即可查看。</p>} {error&&<button onClick={()=>void load(true)}>重新整理</button>}</div></main>;
 const latest=data.snapshots.at(-1)!;const base=date==='latest'?latest:(data.snapshots.find(s=>(s.at||s.date)===date)||latest);const old=date!=='latest';
 const live=!old&&sync?sync.current:base;const snap=!old&&sync?{...live,accounts:Object.fromEntries(ACCOUNTS.map(x=>[x.id,projectDecor(live.accounts[x.id],sync.marks[x.id])])) as Record<ID,Account>}:live;const a=snap.accounts[account];const decor=classify(a);const prev=data.snapshots[data.snapshots.indexOf(base)-1];
 const census=base.fullCensus?.schema==='full-decor-dashboard-v1'?base.fullCensus:null;
 const originalSmart=census&&base.smartManagement?.schema==='smart-inventory-v1'?base.smartManagement:null;
 const projections=Object.fromEntries(ACCOUNTS.map(({id})=>[id,!old&&sync&&originalSmart&&census&&sync.seedDetails?.[id]&&sync.smartChanges?.[id]?projectSmartAccount(originalSmart.accounts[id],census.accounts[id].families,sync.seedDetails[id],sync.smartChanges[id],live.accounts[id],sync.decorCollection?.[id]):null])) as Record<ID,SmartProjection|null>;
 const projection=projections[account];
 const smart=originalSmart?{...originalSmart,accounts:Object.fromEntries(ACCOUNTS.map(({id})=>[id,projections[id]?.account??originalSmart.accounts[id]])) as SmartManagement['accounts']}:null;
 const smartCensus=census?{...census,accounts:Object.fromEntries(ACCOUNTS.map(({id})=>[id,{...census.accounts[id],families:projections[id]?.families??census.accounts[id].families}])) as FullCensus['accounts']}:null;
 const smartStale=old||!online||!projection||(projection.collectionStale&&!projection.partialReview);
 const smartKey=account+'|'+date+'|'+(!old&&sync?.smartChanges?.[account]?sync.smartChanges[account].map(x=>x.id).join(','):'baseline');
 const audit=!census&&!old?readAudit(data.lastAttempt,sync?.revision??null,latest.at||latest.date,sync?.ordinaryRelease):null;
 const editable=!old&&online&&!!sync&&!busy&&!planExpired;const liveMarked=!old&&sync?sync.marks[account]:[];const candidateCount=a.releaseCandidates?.length??0;
 const lastUndo=!old&&sync?sync.latestUndo[account]:null;
 const latestOperation=lastUndo?sync?.history.find(e=>e.account===account&&e.id===lastUndo&&!e.archived&&!e.undone):undefined;
 const undo=()=>{if(lastUndo)void submit({account,kind:'undo',targetId:lastUndo});};
 const undoLatest=()=>{if(lastUndo){if(latestOperation?.batchId&&(latestOperation.batchSize??1)>1)void submit({account,kind:'undoBatch',confirmed:true,targetId:lastUndo});else undo();}};
 const releaseUndo=lastUndo&&sync?.history.some(e=>e.id===lastUndo&&e.kind==='ordinaryRelease'&&!e.undone&&!e.archived)?lastUndo:null;
 const accountSwitch=<div className="account-switch" aria-label="選擇帳號">{ACCOUNTS.map(x=><button className={account===x.id?'active':''} key={x.id} aria-pressed={account===x.id} disabled={busy} onClick={()=>{setAccount(x.id);setFeedback('');setRecordEntry(v=>({serial:v.serial+1}))}}>{x.name}</button>)}</div>;
 const detail=validCounts(a), seedlings=a.seedling&&validSeeds(a.seedling)?a.seedling:undefined;
 const seedItems=!old?(sync?.seedDetails?.[account]??[]):[];
  const globalQueue=queues.find(q=>q.group==='all');
  const legacyQueues=queues.filter(q=>q.group!=='all');
  let globalPreview:ReturnType<typeof previewGlobalQueue<Data,Snapshot>>|null=null,globalError='';
  if(!old&&sync&&globalQueue&&!globalQueue.submission){try{globalPreview=previewGlobalQueue(sync,globalQueue)}catch(e){globalError=String(e)}}
  const groupView=(group:'seed'|'inventory'|'decor')=>legacyQueues.find(q=>q.account===account&&q.group===group)??(globalQueue&&sync?{...globalQueue,account,group,actions:globalQueue.actions.filter(x=>x.account===account&&actionGroup(sync,x)===group)}:undefined);
  const inventoryQueue=groupView('inventory'),decorQueue=groupView('decor'),seedQueue=groupView('seed');
  if(!globalError&&globalQueue&&!globalQueue.submission&&planExpired&&globalQueue.actions.some(a=>a.kind==='completeRecommendation'))globalError='每日推薦已過期，請核對舊操作。';
  const mutationEditable=!old&&!!sync&&!busy&&queueReady&&!undoQueue&&!globalQueue?.submission&&!globalError&&!recoveryRequested&&!legacyQueues.length;
  let inventoryPreview:ReturnType<typeof previewInventoryQueue<Data,Snapshot,Account>>|null=null,inventoryError='';
  if(!old&&sync&&inventoryQueue&&!globalQueue&&!inventoryQueue.submission){try{inventoryPreview=previewInventoryQueue<Data,Snapshot,Account>(sync,inventoryQueue)}catch(e){inventoryError=String(e)}}
  if(globalPreview)inventoryPreview={account:globalPreview.current.accounts[account],marks:globalPreview.marks[account],quantity:0,rows:[],ordinaryIds:[],recommendations:[]};
  const inventoryEdit=mutationEditable;
  const marked=inventoryPreview?.marks??liveMarked;
  let decorPreview:ReturnType<typeof previewDecorQueue<Data,Snapshot>>|null=null,decorError='';
  if(!old&&sync&&decorQueue&&!globalQueue&&!decorQueue.submission){try{decorPreview=previewDecorQueue(sync,decorQueue)}catch(e){decorError=String(e)}}
  if(globalPreview&&sync){const owned=globalPreview.decorCollection[account]??[];decorPreview={owned,newKeys:owned.filter(k=>!sync.decorCollection?.[account]?.includes(k)),items:globalPreview.seedDetails[account]??[],rows:[]};}
  const decorEdit=mutationEditable;
  const queuedDecorSeedIds=decorQueue?.actions.flatMap(x=>x.kind==='seedDecorated'?[x.seedId]:[])??[];
  let seedPreview:ReturnType<typeof previewSeedQueue<Data,Snapshot,Account>>|null=null,previewError='';
  if(!old&&sync&&seedQueue&&!globalQueue&&!seedQueue.submission){try{seedPreview=previewSeedQueue<Data,Snapshot,Account>(sync,seedQueue)}catch(e){previewError=String(e)}}
  if(globalPreview){const draft=globalPreview.current.accounts[account],f=draft.seedling;if(f)seedPreview={account:draft,items:globalPreview.seedDetails[account]??[],newKeys:decorPreview?.newKeys??[],stored:sum(f.stored)+f.gold+f.large,planted:sum(f.planted)+(f.plantedGold??0)+(f.plantedLarge??0)}}
  const seedEdit=mutationEditable;
  const draftItems=globalPreview?.seedDetails[account]??seedPreview?.items??seedItems,draftAccount=globalPreview?.current.accounts[account]??seedPreview?.account??a;
 const needs=detail&&!census?data.targets.map((t,i)=>Math.max(deficit(t,a.counts![i]-(a.currentEventMinimum?.[i]??0)),decor.ordinary?deficit(ordinaryTargets.transition[i],decor.ordinary[i]):0)):null;
 const missing=needs&&seedlings?needs.map((n,i)=>Math.max(0,n-seedlings.stored[i]-seedlings.planted[i])):null;
 const primaryView=tab==='smart'?'today':tab==='plan'?'seed':tab==='decor'?'collection':tab==='history'?'record':null;
 const nav=(label:string)=><nav aria-label={label} className="v2-nav">{([{id:'today',label:'帳號管理',page:'smart'},{id:'seed',label:'種植管理',page:'plan'},{id:'collection',label:'飾品圖鑑',page:'decor'},{id:'record',label:'歷史紀錄',page:'history'}] as const).map(x=><button key={x.id} className={primaryView===x.id?'active':''} aria-pressed={primaryView===x.id} onClick={()=>x.page==='plan'?openRecord():navigate(x.page)}><WorkspaceIcon name={x.id}/><span>{x.label}</span></button>)}</nav>;
 const seedStored=seedlings?sum(seedlings.stored)+seedlings.gold+seedlings.large:smart?smart.accounts[account].stored:null;
 const seedPlanted=seedlings?sum(seedlings.planted)+(seedlings.plantedGold??0)+(seedlings.plantedLarge??0):smart?smart.accounts[account].planted:undefined;
 return <main className={'shell v2-shell'+(!old&&globalQueue?' has-sync-dock':'')}>
 <header className="v2-top"><div className="brand"><span className="v2-brand-mark"><WorkspaceIcon name="grow"/></span><div><h1>Pikmin</h1><p>收藏與培養助手 · 3.0</p></div></div><details className="v2-settings" ref={settingsRef}><summary aria-label="進階設定"><WorkspaceIcon name="settings"/><span>進階設定</span></summary><div className="v2-settings-panel">
 <strong>進階工具</strong><ThemeControl/><button className="refresh" onClick={()=>{try{const data=localStorage.getItem(recoveryBackupKey);if(data)downloadQueueBackup(JSON.parse(data));else queueError('尚無跨裝置核對備份。')}catch(e){queueError(e)}}}>匯出跨裝置核對備份</button><button className="refresh" onClick={()=>{void load(true);if(settingsRef.current)settingsRef.current.open=false}}>↻ 更新資料</button>
 <label className="select-label">盤點日期 <select value={date} onChange={e=>{setDate(e.target.value);setFeedback('');setRecordEntry(v=>({serial:v.serial+1}));if(settingsRef.current)settingsRef.current.open=false}}><option value="latest">{formatTime(latest.at||latest.date)}（目前狀態）</option>{[...data.snapshots].reverse().map(s=><option key={s.at||s.date} value={s.at||s.date}>{formatTime(s.at||s.date)}（原始快照）</option>)}</select></label>
 <button className="refresh" onClick={()=>openCollection('batch')}>進階替換試算 →</button><button className="refresh" onClick={()=>navigate('overview')}>歷史庫存總覽 →</button><button className="refresh" onClick={()=>navigate('release')}>歷史個體核對 →</button><button className="refresh" onClick={()=>navigate('scan')}>盤點管理（診斷工具） →</button>
 <p className="footnote">最近完整盤點：{formatTime(latest.at||latest.date)}<br/>{formatTime(data.lastAttempt.at)} · {data.lastAttempt.detail}</p></div></details></header>
 <div className="v2-workspace"><aside className="v2-sidebar"><p className="v2-side-label">管理</p>{nav('桌面主要功能')}<p className="v2-side-note">簡單管理收藏。<br/>所有紀錄以遊戲實際結果為準。</p></aside>
 <div className="v2-main"><div className="v2-accountbar">{accountSwitch}<span className={'v2-sync '+(busy?'syncing':!online||(!old&&(queues.length>0||undoQueue||planExpired))?'offline':'')} role="status"><i/>{old?'歷史快照':busy?'正在同步…':undoQueue||queues.some(q=>q.submission)?'提交結果待確認':queues.length?('待同步 '+queues.reduce((n,q)=>n+q.actions.length,0)+' 筆'+(!online?' · 離線':globalError||recoveryRequested?' · 需核對':'')):online?(planExpired?'策略已到期':'雲端已同步'):'紀錄服務離線'}</span><button type="button" className="refresh" disabled={busy} onClick={()=>void load(true)}>↻ 更新資料</button></div>
 {(tab!=='smart'||old||!online||!sync?.dailyPlan?.accounts[account]?.management)&&<CapacitySummary total={a.total} capacity={data.capacity} stored={seedStored} seedCapacity={data.seedCapacity} planted={seedPlanted} ready={smart?.accounts[account].ready}/>}
 {!old&&planExpired&&<div className="notice">每日策略已切換，請按「更新資料」取得最新推薦後再登記。</div>}
 {!old&&sync?.strategySnapshot&&tab==='smart'&&!planExpired&&<p className="footnote">{sync.strategySnapshot.source==='saved'?'每日策略快照':'依最新資料即時計算'} · {new Date(sync.strategySnapshot.generatedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}</p>}
 {error&&<div className="notice">更新失敗：{error}。目前保留上次讀取的資料。</div>}
 {!online&&<p className="notice">{sync?'紀錄服務離線；仍可加入花苗、庫存及飾品待同步清單，恢復後再提交。':syncError||'紀錄服務暫時離線，僅可查看資料。'}</p>}
 {!old&&undoQueue&&<section className="panel seed-queue-panel" aria-label="復原結果待確認"><div className="section-heading"><h2>復原結果待確認</h2><p>{ACCOUNTS.find(a=>a.id===undoQueue.account)?.name} · 保留原始復原請求，請先核對以免重複操作。</p></div><button className="primary-action" disabled={busy||!online} onClick={()=>void sendUndo(undoQueue)}>重新核對復原結果</button></section>}
  {!old&&globalQueue&&<section id="global-queue" tabIndex={-1} className="panel seed-queue-panel global-queue-panel" aria-label="全站待同步清單">
   <div className="section-heading"><h2>待同步 · {globalQueue.actions.length} 筆</h2><p>{globalQueue.submission?'已送出，尚待確認結果；重送將使用相同請求。':'所有帳號與功能共用一次提交，尚未寫入雲端。'}</p></div>
   <div className="seed-queue-counts">{ACCOUNTS.map(a=>{const count=globalQueue.actions.filter(x=>x.account===a.id).length;return count>0?<span key={a.id}>{a.name} <b>{count}</b></span>:null})}</div>
   {(!sync||globalQueue.submission||!(globalError||recoveryRequested))&&<div className="seed-queue-actions"><button className="primary-action" disabled={busy||!online||(!globalQueue.submission&&(!globalPreview||!!globalError||recoveryRequested||legacyQueues.length>0))} onClick={()=>void commitSeedQueue(globalQueue)}>{globalQueue.submission?'重新核對提交結果':'同步全部（'+globalQueue.actions.length+' 筆）'}</button>{!globalQueue.submission&&<><button className="refresh" disabled={busy} onClick={()=>void undoDraftInventory(globalQueue)}>撤銷最後一筆</button><button className="refresh" disabled={busy} onClick={()=>void discardSeedQueue(globalQueue)}>清除待同步</button>{!globalError&&<button className="refresh" disabled={busy||!online} onClick={()=>setRecoveryRequested(v=>!v)}>{recoveryRequested?'取消核對':'核對待同步資料'}</button>}</>}</div>}
   {recoveryRequested&&!globalError&&sync&&!globalQueue.submission&&<button className="recovery-text-button" disabled={busy} onClick={()=>setRecoveryRequested(false)}>取消核對</button>}
   {globalError&&(!sync||globalQueue.submission)&&<p className="notice">{globalError}</p>}
    {(globalError||recoveryRequested)&&sync&&!globalQueue.submission&&<QueueRecoveryPanel key={globalQueue.requestId+'|'+globalQueue.actions.length+'|'+sync.baseKey+'|'+sync.revision} source={globalQueue} state={sync} busy={busy} online={online} onApply={(q,excluded,id,converted)=>{if(syncRef.current?.revision!==sync.revision||syncRef.current?.baseKey!==sync.baseKey){queueError('雲端版本再次更新，請重新核對。');return;}void applyGlobalRecovery(q,excluded,id,converted)}}/>}
   {(!sync||globalQueue.submission||!(globalError||recoveryRequested))&&<details><summary>檢視全部操作順序</summary><ol>{globalQueue.actions.map((x,i)=><li key={i}>{ACCOUNTS.find(a=>a.id===x.account)?.name} · {({collect:'取得',plant:'種植',hatch:'孵化',seedIdentify:'來源辨識',completeRecommendation:'推薦操作',release:'放生',ordinaryRelease:'放生',inventoryRelease:'放生',decorBatch:'補登飾品',seedDecorated:'培養完成'} as Record<string,string>)[x.kind]??x.kind}{'quantity' in x?' × '+x.quantity:'color' in x&&x.color!==undefined?' · '+COLORS[x.color]?.label:''}{'keys' in x?' · '+x.keys.length+' 款':''}</li>)}</ol></details>}
   {globalPreview&&<p className="footnote">目前帳號預覽：庫存 {a.total} → {draftAccount.total} 隻{seedPreview?' · 未種植 '+seedPreview.stored+' 株 · 已種植 '+seedPreview.planted+' 株':''}</p>}
  </section>}
  {!old&&legacyQueues.length>0&&<p className="notice">有舊版清單尚待核對，請確認後再繼續。舊資料不會自動刪除。</p>}
  {!old&&globalQueue&&legacyQueues.map(q=><section key={q.requestId} className="panel seed-queue-panel" aria-label="舊版待同步清單"><div className="section-heading"><h2>舊版清單 · {ACCOUNTS.find(a=>a.id===q.account)?.name} · {q.actions.length} 筆</h2><p>請核對原始清單，避免與新清單重複。</p></div><details><summary>檢視操作</summary><ol>{q.actions.map((x,i)=><li key={i}>{x.kind}</li>)}</ol></details><div className="seed-queue-actions"><button className="primary-action" disabled={busy||!online} onClick={()=>void commitSeedQueue(q)}>{q.submission?'重新核對提交結果':'提交舊版清單'}</button>{!q.submission&&<><button className="refresh" disabled={busy} onClick={()=>void discardSeedQueue(q)}>清除舊版清單</button>{sync&&q.baseKey===sync.baseKey&&<button className="refresh" disabled={busy||!online} onClick={()=>void reviewSeedQueue(q)}>核對最新版本</button>}</>}</div></section>)}
  {!old&&!globalQueue&&seedQueue&&<section className="panel seed-queue-panel" aria-label="花苗待同步清單">
  <div className="section-heading"><h2>花苗待同步 · {seedQueue.actions.length} 筆</h2><p>{seedQueue.submission?'已送出，尚待確認結果；重送將使用相同請求。':'已保存在此裝置；以下操作尚未寫入雲端。'}</p></div>
  <div className="seed-queue-counts">{(['collect','plant','hatch','seedIdentify','completeRecommendation'] as const).map(kind=>{const count=seedQueue.actions.filter(x=>x.kind===kind).length;return count>0?<span key={kind}>{{collect:'取得',plant:'種植',hatch:'孵化',seedIdentify:'來源辨識',completeRecommendation:'推薦取得'}[kind]} <b>{count}</b></span>:null})}</div>
  {seedPreview&&<p className="footnote">預覽：未種植 {seedPreview.stored} 株 · 已種植 {seedPreview.planted} 株 · 皮克敏 {draftAccount.total} 隻 · 解鎖飾品 {seedPreview.newKeys.length} 款</p>}
  {previewError&&<p className="notice">{previewError}</p>}
  <details><summary>檢視操作順序</summary><ol>{seedQueue.actions.map((x,i)=><li key={i}>{({collect:'取得',plant:'種植',hatch:'孵化',seedIdentify:'來源辨識',completeRecommendation:'推薦取得'} as Record<string,string>)[x.kind]??x.kind}{'seedType' in x?' · '+({normal:'普通',gold:'金色',large:'大型'}[x.seedType]):''}{'color' in x&&x.color!==undefined?' · '+COLORS[x.color]?.label:''}{'seedDetail' in x&&x.seedDetail?' · '+(x.seedDetail.series||x.seedDetail.category):''}</li>)}</ol></details>
  <div className="seed-queue-actions"><button className="primary-action" disabled={busy||!online||(!seedQueue.submission&&!seedPreview)} onClick={()=>void commitSeedQueue(seedQueue)}>{seedQueue.submission?'重新核對提交結果':'同步全部（'+seedQueue.actions.length+' 筆）'}</button>{!seedQueue.submission&&<><button className="refresh" disabled={busy} onClick={()=>void discardSeedQueue(seedQueue)}>清除待同步</button>{previewError&&sync&&seedQueue.baseKey===sync.baseKey&&<button className="refresh" disabled={busy||!online} onClick={()=>void reviewSeedQueue(seedQueue)}>核對最新版本</button>}</>}</div>
 </section>}
 {!old&&!globalQueue&&inventoryQueue&&<section className="panel seed-queue-panel" aria-label="庫存待同步清單">
   <div className="section-heading"><h2>庫存待同步 · {inventoryQueue.actions.length} 筆</h2><p>{inventoryQueue.submission?'已送出，尚待確認結果；重送將使用相同請求。':'已保存在此裝置，尚未寫入雲端。'}</p></div>
   {inventoryPreview&&<p className="footnote">預覽：{inventoryPreview.quantity} 隻操作 · 庫存 {a.total} → {inventoryPreview.account.total} 隻。款式及保留規則於提交時再核對。</p>}
   {inventoryError&&<p className="notice">{inventoryError}</p>}
   <details><summary>檢視操作順序</summary><ol>{inventoryQueue.actions.map((x,i)=><li key={i}>{inventoryPreview?.rows[i]?`${inventoryPreview.rows[i].label} · ${COLORS[inventoryPreview.rows[i].color]?.label} × ${inventoryPreview.rows[i].quantity}`:x.kind==='completeRecommendation'?x.recommendationId:x.kind}</li>)}</ol></details>
   <div className="seed-queue-actions"><button className="primary-action" disabled={busy||!online||(!inventoryQueue.submission&&!inventoryPreview)} onClick={()=>void commitSeedQueue(inventoryQueue)}>{inventoryQueue.submission?'重新核對提交結果':'同步全部（'+inventoryQueue.actions.length+' 筆）'}</button>{!inventoryQueue.submission&&<><button className="refresh" disabled={busy} onClick={()=>void undoDraftInventory(inventoryQueue)}>撤銷最後一筆</button><button className="refresh" disabled={busy} onClick={()=>void discardSeedQueue(inventoryQueue)}>清除待同步</button>{inventoryError&&sync&&inventoryQueue.baseKey===sync.baseKey&&<button className="refresh" disabled={busy||!online} onClick={()=>void reviewSeedQueue(inventoryQueue)}>核對最新版本</button>}</>}</div>
  </section>}
  {!old&&!globalQueue&&decorQueue&&<section className="panel seed-queue-panel" aria-label="飾品待同步清單">
   <div className="section-heading"><h2>飾品待同步 · {decorQueue.actions.length} 筆</h2><p>{decorQueue.submission?'已送出，尚待確認結果；重送將使用相同請求。':'已保存在此裝置，尚未寫入雲端。'}</p></div>
   {decorPreview&&<p className="footnote">預覽：新增 {decorPreview.newKeys.length} 款歷史收藏、{queuedDecorSeedIds.length} 隻培養完成登記；不增加皮克敏庫存。</p>}
   {decorError&&<p className="notice">{decorError}</p>}
   <details><summary>檢視操作順序</summary><ol>{decorQueue.actions.map((x,i)=><li key={i}>{decorPreview?.rows[i]?.label??(x.kind==='decorBatch'?'批次補登 '+x.keys.length+' 款':'培養完成')}</li>)}</ol></details>
   <div className="seed-queue-actions"><button className="primary-action" disabled={busy||!online||(!decorQueue.submission&&!decorPreview)} onClick={()=>void commitSeedQueue(decorQueue)}>{decorQueue.submission?'重新核對提交結果':'同步全部（'+decorQueue.actions.length+' 筆）'}</button>{!decorQueue.submission&&<><button className="refresh" disabled={busy} onClick={()=>void undoDraftInventory(decorQueue)}>撤銷最後一筆</button><button className="refresh" disabled={busy} onClick={()=>void discardSeedQueue(decorQueue)}>清除待同步</button>{decorError&&sync&&decorQueue.baseKey===sync.baseKey&&<button className="refresh" disabled={busy||!online} onClick={()=>void reviewSeedQueue(decorQueue)}>核對最新版本</button>}</>}</div>
  </section>}
  {feedback&&<div className={feedbackKind==='success'?'v2-feedback is-success':'notice'} role={feedbackKind==='success'?'status':'alert'}><span>{feedbackKind==='success'&&<WorkspaceIcon name="check"/>}{feedback}</span><button className="v2-dismiss" aria-label="關閉提示" onClick={()=>setFeedback('')}><WorkspaceIcon name="close"/></button></div>}
 {old&&<div className="notice">目前查看原始盤點快照，僅供查閱。 <button className="audit-link" onClick={()=>{setDate('latest');setFeedback('')}}>回到目前狀態</button></div>}
 {tab==='plan'&&<div className="v2-page-title"><div><h2>種植管理</h2><p>取得、種植、孵化，依遊戲實際進度同步。</p></div></div>}
 {primaryView===null&&<div className="v2-page-title"><div><h2>進階工具</h2><p>歷史盤點與資料核對。</p></div><button className="refresh" onClick={()=>navigate('smart')}>返回帳號管理</button></div>}
 {tab==='overview'&&<>
 {smart&&<section className="panel audit-panel"><div className="audit-heading"><div><h2>智慧庫存整理</h2><p>依新花苗的收藏價值安排替換，保護滿心及唯一款。</p></div></div><div className="audit-metrics">{[['花苗總數',Object.values(smart.accounts).reduce((n,v)=>n+v.stored+v.planted,0)],['優先培養',Object.values(smart.accounts).reduce((n,v)=>n+v.roster.filter(x=>x.decision==='grow').length,0)],['歷史優先整理',Object.values(smart.accounts).reduce((n,v)=>n+v.candidates.filter(x=>x.tier==='primary').length,0)],['歷史備選',Object.values(smart.accounts).reduce((n,v)=>n+v.candidates.filter(x=>x.tier==='reserve').length,0)]].map(([label,n])=><div key={label} className="audit-metric"><span>{label}</span><strong>{n}</strong></div>)}</div><button className="refresh" onClick={()=>setTab('smart')}>開啟智慧整理 →</button><p className="footnote">花苗盤點 {smart.seedCaptureDate}；友好度為 {smart.rosterCaptureDate} 截圖，試算不會操作遊戲。</p></section>}
 {census&&<FullCensusOverview census={census} onDecor={id=>{setAccount(id);setTab('decor')}} onRelease={id=>{setAccount(id);setTab('release')}}/>}
 {audit&&<AuditOverview view={audit} capacity={data.capacity} projectedTotals={Object.fromEntries(ACCOUNTS.map(x=>[x.id,snap.accounts[x.id].total])) as Record<ID,number>} onDecor={id=>{setAccount(id);setTab('decor')}} onRelease={id=>{setAccount(id);setTab('release')}}/>}
 {audit&&<p className="footnote view-note">以下為舊完整快照與後續手動紀錄的推算；逐款盤點與已登記放生數字以上方區塊為準。</p>}
  <div className="account-grid">{ACCOUNTS.map(x=>{const k=snap.accounts[x.id],delta=prev?k.total-prev.accounts[x.id].total:null;return <article className="account" key={x.id}><div className="account-top"><span>{x.name}</span><span className="small">{delta!==null?(delta>0?'＋':'')+delta+' 隻':'—'}</span></div><div className="big">{k.total}<span> / {data.capacity}</span></div><div className="track"><i style={{width:Math.min(100,k.total/data.capacity*100)+'%'}}/></div><div className="account-foot"><span>剩餘 {data.capacity-k.total} 格</span><span>{k.seedling?sum(k.seedling.stored)+k.seedling.gold+k.seedling.large+'/'+data.seedCapacity+' 花苗'+(old||!online?'（歷史）':'（已登記）'):smart?smart.accounts[x.id].stored+'/'+data.seedCapacity+' 花苗（歷史）':'花苗未盤點'}</span></div><div className="account-links"><button className="detail-link" onClick={()=>{setAccount(x.id);setTab(smart?'smart':'plan')}}>培養管理 →</button><button className="detail-link release-link" onClick={()=>{setAccount(x.id);setTab('release')}}>{census?'查看重複候選':audit?'查看新版放生候選':`待放生 ${(k.releaseCandidates?.length??0)-(!old?(sync?.marks[x.id].length??0):0)} 隻`} →</button></div></article>})}</div>
  {!census&&<DecorOverview accounts={snap.accounts} capacity={data.capacity} allowVerified={true}/>}
  <Section title="八色庫存比較" desc="以下為所有已孵化個體（含活動款），不是已完成的常駐滿金心數量。"><div className="table-wrap"><table><thead><tr><th>種類</th><th>常駐目標</th>{ACCOUNTS.map(x=><th key={x.id}>{x.name}</th>)}</tr></thead><tbody>{COLORS.map((c,i)=><tr key={c.label}><td><Dot i={i}/></td><td>{data.targets[i]}</td>{ACCOUNTS.map(x=>{const k=snap.accounts[x.id];const n=validCounts(k)?k.counts![i]:null;const d=n===null?null:n-data.targets[i];return <td key={x.id}><span className="number">{n??'—'}</span>{d!==null&&<span className={'diff '+(d<0?'negative':d>0?'surplus':'neutral')}>{d>0?'+'+d:d===0?'達標':d}</span>}</td>})}</tr>)}</tbody><tfoot><tr><td>總計</td><td>{sum(data.targets)}</td>{ACCOUNTS.map(x=><td key={x.id}>{snap.accounts[x.id].total}</td>)}</tr></tfoot></table></div><p className="footnote">{snap.note}</p></Section>

 </>}
 {tab==='smart'&&(smart&&smartCensus?<TodayWorkspace a={smart.accounts[account]} projection={projection} stale={smartStale} editable={editable} total={a.total} capacity={data.capacity} items={seedItems} plan={!old&&online?sync?.dailyPlan:null} inventory={snap.accounts} account={account} latestOperation={latestOperation} lastUndo={lastUndo} pendingAction={pendingAction} queuedSeedRecommendations={seedQueue?.actions.flatMap(x=>x.kind==='completeRecommendation'?[x.recommendationId]:[])??[]} queuedInventoryRecommendations={inventoryQueue?.actions.flatMap(x=>x.kind==='completeRecommendation'?[x.recommendationId]:[])??[]} onComplete={submit} onUndo={targetId=>{if(targetId===lastUndo)undoLatest()}} onCollection={()=>navigate('decor')} onRecord={openRecord} customRelease={<details className="v3-custom-release" open={recordEntry.prefill?.kind==='inventoryRelease'}><summary>＋ 客製化放生</summary><p className="strategy-note">只登記已在遊戲完成的放生，不會替你操作遊戲。</p><ManualForm releaseOnly key={'release|'+account+'|'+date+'|'+recordEntry.serial} prefill={recordEntry.prefill?.kind==='inventoryRelease'?recordEntry.prefill:{kind:'inventoryRelease'}} account={account} counts={inventoryPreview?.account.counts??a.counts} releaseFamilies={projection&&!projection.collectionStale?projection.families:[]} uncertainSpecies={projection?.account.uncertainSpecies} items={seedItems} seeds={seedlings} total={inventoryPreview?.account.total??a.total} capacity={data.capacity} seedCapacity={data.seedCapacity} disabled={!inventoryEdit} onRecord={action=>void submit(action)}/></details>}/>:<section className="panel"><h2>今天要做什麼</h2><p className="footnote">此快照尚無智慧整理資料。可查看原有收藏或切換至最新盤點。</p><div className="v2-subnav"><button onClick={()=>navigate('decor')}>查看收藏</button><button onClick={()=>setDate('latest')}>回到目前狀態</button></div></section>)}
 {tab==='collection'&&(smart&&smartCensus?<SmartInventory key={smartKey+'|'+collectionEntry.serial} data={smart} census={smartCensus} account={account} capacity={data.capacity} seedCapacity={data.seedCapacity} currentTotal={a.total} stale={smartStale} projection={projection} initialMode={collectionEntry.mode} initialFilter={collectionEntry.filter} collectionOnly onOpenRecord={editable?openRecord:undefined} recordItems={seedItems} preferredSpecies={sync?.dailyPlan?.accounts[account]?.management?.preferred} dailyStrategy={!old&&online&&!smartStale?sync?.dailyPlan?.accounts[account]?.strategy:undefined}/>:<section className="panel"><p>此快照沒有智慧清單，請查看原始圖鑑。</p><button className="refresh" onClick={()=>navigate('decor')}>飾品圖鑑 →</button></section>)}
 {tab==='decor'&&<>{!old&&sync?.decorCollection&&<DecorBatch key={account} account={account} owned={sync.decorCollection[account]} queued={[...new Set([...(decorPreview?.newKeys??[]),...(seedPreview?.newKeys??[])])]} eventCatalog={sync.decorCatalog} holdings={!projection?.rosterChanged?smartCensus?.accounts[account].families:undefined} editable={decorEdit} onRecord={submit} onUndo={editable&&latestOperation&&['decorBatch','seedDecorated'].includes(latestOperation.kind)?undoLatest:undefined}/>} {smartCensus?<DecorCollectionGrid key={account+'|'+date} census={smartCensus} account={account} historical={old} owned={!old?sync?.decorCollection?.[account]:undefined} eventCatalog={!old?sync?.decorCatalog:undefined} unreliable={!old&&(!projection||projection.collectionStale)} uncertainSpecies={projection?.account.uncertainSpecies} unresolvedGroups={projection?.account.unresolvedGroups} changes={!old?sync?.smartChanges?.[account]:[]} items={seedItems}/>:<DecorWorkspace key={account+'|'+date} view={audit} account={account}/>}</>}
 {tab==='plan'&&<>
  {smart&&<p className="footnote view-note">可同步取得、種植及拔起，也可登記有來源紀錄的個體取得飾品。</p>}
  <Section title="同步遊戲操作" desc="在遊戲完成操作後加入待同步清單，所有異動共用全站待同步清單。">
  <BatchSeedWorkflow key={account+'|'+date+'|'+recordEntry.serial} account={account} items={draftItems} stored={seedPreview?.stored??seedStored??0} planted={seedPreview?.planted??seedPlanted??0} seedCapacity={data.seedCapacity} free={Math.max(0,data.capacity-draftAccount.total)} editable={seedEdit} prefill={recordEntry.prefill} onSubmit={submit}/>
  <details className="v2-record-extra" open={recordEntry.prefill?.kind==='seedIdentify'}><summary>進階花苗登記</summary><ManualForm hideRelease key={account+'|'+date+'|'+recordEntry.serial} prefill={recordEntry.prefill} account={account} counts={a.counts} releaseFamilies={projection&&!projection.collectionStale?projection.families:[]} uncertainSpecies={projection?.account.uncertainSpecies} items={draftItems} seeds={draftAccount.seedling??seedlings} total={draftAccount.total} capacity={data.capacity} seedCapacity={data.seedCapacity} disabled={!seedEdit} onRecord={action=>void submit(action)}/></details>
  <div className="undo-row"><button className="refresh" disabled={!editable||!lastUndo} onClick={undo}>復原此帳號最近一筆</button>{latestOperation?.batchId&&(latestOperation.batchSize??1)>1&&<button className="refresh" disabled={!editable} onClick={undoLatest}>復原此帳號最近一批</button>}</div></Section>
  <Section title="本帳號最近操作"><RecordHistory entries={(sync?.history??[]).filter(e=>e.account===account).slice(0,8)}/><button className="refresh" onClick={()=>navigate('history')}>查看完整紀錄 →</button></Section>
  <details className="v2-record-extra" open={draftItems.some(x=>x.stage==='hatched'&&x.result?.status==='unadorned'&&!x.identityUncertain)}><summary>花苗履歷與培養完成紀錄</summary><SeedInventory key={account+'|'+date} view={audit} account={account} seeds={draftAccount.seedling??seedlings} items={draftItems} queuedIds={queuedDecorSeedIds} editable={decorEdit} onRecord={action=>void submit(action)}/></details>
  <details className="v2-record-extra"><summary>進階培養缺額與歷史統計</summary>
  {census?<FullCensusInventory key={account+'|'+date} census={census} account={account} initialMode="missing"/>:<CatalogNeeds view={audit} account={account} onOpen={()=>navigate('decor')}/>}
  <div className="plan-grid"><div className="metric"><span>現有庫存</span><strong>{a.total}<small>/{data.capacity}</small></strong></div><div className="metric"><span>尚須孵化（最低）</span><strong>{needs?sum(needs):'—'}<small> 隻</small></strong></div><div className="metric"><span>需再取得（最低）</span><strong>{missing?sum(missing):'—'}<small> 株</small></strong></div></div>
  <Section title="花苗與培養缺額" desc={decor.exact?"一般款過渡期缺額與常駐同色缺額取較大值，不重複計算。已取得＝未種植；未知顏色花苗不扣入缺額。":"常駐基本數量缺額下限；一般款分類待核對。已取得＝未種植；未知顏色花苗不扣入缺額。"}>
  {!needs||!seedlings?<p className="notice">這一天沒有完整花苗與種類資料，不能計算缺額。</p>:<><div className="table-wrap"><table className="seed-table"><thead><tr><th>種類</th><th>尚須</th><th>已取得</th><th>已種植</th><th>扣掉已種植</th><th>需再取得</th></tr></thead><tbody>{COLORS.map((c,i)=><tr key={c.label}><td><Dot i={i}/></td><td>{needs[i]}</td><td>{seedlings.stored[i]}</td><td>{seedlings.planted[i]}</td><td>{Math.max(0,needs[i]-seedlings.planted[i])}</td><td className={missing![i]>0?'negative':''}>{missing![i]}</td></tr>)}</tbody><tfoot><tr><td>合計</td><td>{sum(needs)}</td><td>{sum(seedlings.stored)}</td><td>{sum(seedlings.planted)}</td><td>{sum(needs.map((v,i)=>Math.max(0,v-seedlings.planted[i])))}</td><td>{sum(missing!)}</td></tr></tfoot></table></div><div className="seed-extra"><span>金色花苗（未種） <b>{seedlings.gold}</b></span>{seedlings.plantedGold!==undefined&&<span>金色已種 <b>{seedlings.plantedGold}</b></span>}<span>大花苗（未種） <b>{seedlings.large}</b></span>{seedlings.plantedLarge!==undefined&&<span>大花苗已種 <b>{seedlings.plantedLarge}</b></span>}<span>未種植容量 <b>{sum(seedlings.stored)+seedlings.gold+seedlings.large}/{data.seedCapacity}</b></span></div><p className="footnote">{decor.exact?'已依一般款過渡目標與常駐同色目標計算，不等於精確飾品缺款。':a.currentEventMinimum?'最低缺額已扣除可辨識的當期活動款，完整活動分類仍待核實；實際常駐缺額可能增加。':'最低缺額以全色總數估算；當期活動若獨立保留，實際常駐缺額可能增加。'}已種植的超額花苗孵化仍須預留空間。</p></>}
  </Section>
  {!census&&<Section title="活動飾品" desc="先保留當期活動與高愛心舊活動；依款式、友好度與預留空間逐步整理。">{a.eventEstimate&&sum(a.eventEstimate)===a.total?<><div className="table-wrap"><table><thead><tr><th>系列</th><th>外觀估算數量</th></tr></thead><tbody>{EVENTS.map((n,i)=><tr key={n}><td>{n}</td><td>{a.eventEstimate![i]}</td></tr>)}</tbody></table></div><p className="footnote">此為歷史截圖外觀估算，非逐隻確認的活動或愛心統計。12 月當期活動的精確數量尚未核實。</p></>:<p>{a.currentEventMinimum?'已辨識當期活動款至少 '+sum(a.currentEventMinimum)+' 隻（非完整分類）。':'此快照未記錄活動分類。'}</p>}</Section>}
  </details>

 </>}
 {tab==='release'&&<>
  {smart&&smartCensus&&<SmartInventory key={smartKey+'|release'} data={smart} census={smartCensus} account={account} capacity={data.capacity} seedCapacity={data.seedCapacity} currentTotal={a.total} stale={smartStale} projection={projection} initialMode="release" collectionOnly onOpenRecord={editable?openRecord:undefined} recordItems={seedItems} dailyStrategy={!old&&online&&!smartStale?sync?.dailyPlan?.accounts[account]?.strategy:undefined}/>}
  {census?<FullCensusInventory key={account+'|'+date} census={census} account={account} initialMode="duplicates" release/>:<>
  {audit&&<ReleaseManagement key={account} view={audit} account={account} capacity={data.capacity} reserve={data.reserve} editable={inventoryEdit} queuedIds={inventoryQueue?.actions.flatMap(x=>x.kind==='ordinaryRelease'?[x.candidateId]:[])??[]} onRecord={(auditId,candidateId)=>void submit({account,kind:'ordinaryRelease',auditId,candidateId,confirmed:true})} undoId={releaseUndo} onUndo={undoLatest}/>}
  {audit&&<p className="footnote view-note">以下為舊快照的放生紀錄，只供核對；不使用舊索引標記新版候選。</p>}
  <div className="plan-grid"><div className="metric"><span>候選數量</span><strong>{candidateCount}<small> 隻</small></strong></div><div className="metric"><span>已同步放生</span><strong>{liveMarked.length}<small> 隻</small></strong></div><div className="metric"><span>剩餘容量</span><strong>{data.capacity-a.total}<small> 格</small></strong></div></div>
  <Section title="放生候選" desc="核對名稱、友好度與收藏星號；請先在遊戲實際放生，再勾選完成。取消勾選只會修正網站紀錄。">
   <p className="notice">{base.accounts[account].decorCounts?"依本次分類盤點，先騰出10格，其餘等補種時再放生。五週年零食與本月加成先保留；候選須核對金心及收藏星號。":"此名單依前次配置產生，尚待按一般常駐／舊活動／當期活動的新目標重新核對。"}不要為了達到配額而放生仍需保留或具有收藏價值的個體。</p>
   <div className="track"><i style={{width:(candidateCount?liveMarked.length/candidateCount*100:0)+'%'}}/></div>
   {candidateCount>0?<div className="candidate-list">{a.releaseCandidates!.map((r,i)=><label className={'candidate record-candidate '+(marked.includes(i)?'is-done':'')} key={i}><input type="checkbox" aria-label={'已放生 '+r.name} checked={marked.includes(i)} disabled={!inventoryEdit||!!audit||inventoryQueue?.actions.some(x=>x.kind==='release'&&x.candidate===i)} onChange={e=>void submit({account,kind:'release',candidate:i,marked:e.target.checked})}/><Dot i={r.color}/><div><strong>{r.name}</strong><p>{r.series} · {r.hearts}</p></div><span className="record-label">{inventoryQueue?.actions.some(x=>x.kind==='release'&&x.candidate===i)?'待同步':liveMarked.includes(i)?'已放生':'待確認'}</span></label>)}</div>:<p>此快照無放生候選紀錄。</p>}
   <div className="undo-row"><button className="refresh" disabled={!editable||!lastUndo} onClick={undoLatest}>復原此帳號最近一批</button></div><p className="footnote">勾選後加入庫存待同步清單，提交才更新庫存；只修改手動紀錄，不直接操作遊戲。</p>
  </Section>
  </>}
 </>}
 {tab==='scan'&&<ScanManager manager={data.scanManager} revision={sync?.revision??null} lastSnapshotAt={latest.at||latest.date}/>}
 {tab==='history'&&<>
  <Section title="手動操作紀錄" desc="每筆操作保留時間、帳號與內容。新盤點以遊戲實際庫存為準，舊快照的手動紀錄保留，但不重複計算。"><RecordHistory entries={(sync?.history??[]).filter(e=>e.account===account)}/>{!online&&<p className="footnote">同步服務離線，紀錄可能不完整。</p>}</Section>
  <Section title="庫存趨勢" desc="每次盤點保留獨立快照；未完成的盤點不覆蓋前次紀錄。"><div className="table-wrap"><table><thead><tr><th>日期</th>{ACCOUNTS.map(x=><th key={x.id}>{x.name}</th>)}<th>總計</th></tr></thead><tbody>{[...data.snapshots].reverse().map(s=><tr key={s.at||s.date}><td><button className="date-link" onClick={()=>{setDate(s.at||s.date);setTab('overview')}}>{formatTime(s.at||s.date)}</button></td>{ACCOUNTS.map(x=><td key={x.id}>{s.accounts[x.id].total}</td>)}<td>{sum(ACCOUNTS.map(x=>s.accounts[x.id].total))}</td></tr>)}</tbody></table></div></Section>
  <Section title="快照詳細資料" desc={formatTime(snap.at||snap.date)}><p>{snap.note}</p><div className="history-accounts">{ACCOUNTS.map(x=><div key={x.id}><strong>{x.name}</strong><span>{snap.accounts[x.id].counts?(validCounts(snap.accounts[x.id])?'八色合計一致':'八色數量不一致'):'僅總數'}</span></div>)}</div></Section>
 </>}
 <details className="v2-provenance"><summary>資料基準與安全規則</summary><p>最近完整盤點 {formatTime(latest.at||latest.date)}；花苗 {smart?.accounts[account].observedAt?.slice(0,16).replace('T',' ')??'待盤點'}。目前狀態為盤點加手動紀錄，不是即時遊戲辨識。</p><p>保護唯一款、難取得飾品、滿心與未核實個體；不以最愛標記判定去留。盤點序號不是永久遊戲 ID；所有整理建議皆須在遊戲重新核對。</p>{projection&&<p>本帳號有效操作 {projection.changeCount} 筆；確認新增普通飾品 {projection.confirmedAdditions} 隻；孵化結果未確認 {projection.unresolvedHatches} 隻；來源未辨識花苗 {projection.unknownSeeds} 株。</p>}</details>
 <footer>{cloudBuild?'私人雲端網站 · Neon 歷史快照與手動紀錄':'私人 Tailscale 網站 · JSON 歷史快照與手動紀錄'} · 不控制遊戲。</footer></div></div>
 {!old&&globalQueue&&<div className="v2-sync-dock" aria-label="待同步快捷操作"><button type="button" className="sync-dock-details" onClick={()=>{const panel=document.getElementById('global-queue');panel?.focus({preventScroll:true});panel?.scrollIntoView({block:'start'});}}><strong>待同步 {globalQueue.actions.length} 筆</strong><small>{globalQueue.submission?'結果待確認':globalError||recoveryRequested?'需核對衝突':!online?'離線 · 已保存在本機':'查看全部異動'}</small></button>{globalError||recoveryRequested?<button className="primary-action" onClick={()=>{const panel=document.getElementById('global-queue');panel?.focus({preventScroll:true});panel?.scrollIntoView({block:'start'});}}>處理衝突</button>:<button className="primary-action" disabled={busy||!online||(!globalQueue.submission&&(!globalPreview||legacyQueues.length>0))} onClick={()=>void commitSeedQueue(globalQueue)}>{globalQueue.submission?'核對結果':'一次送出'}</button>}</div>}
 <div className="v2-mobile-nav">{nav('手機主要功能')}</div>
 </main>
}
createRoot(document.getElementById('root')!).render(<ThemeProvider>{cloudBuild?<CloudGate><App/></CloudGate>:<App/>}</ThemeProvider>);


