import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import './manual.css';
import './theme.css';
import {ThemeProvider,ThemeControl} from './theme';
import {SpeciesIcon} from './visual-icons';
import {readAudit} from './ordinary-audit-model';
import {AuditOverview,ReleaseManagement} from './ordinary-audit';
import {CatalogNeeds,DecorWorkspace,SeedInventory} from './catalog';
import {ScanManager} from './scan-manager';
import {DecorOverview} from './allocation';
import {classify,ordinaryTargets,projectDecor,type DecorAccount,type DecorCandidate} from './allocation-model';
import { ManualForm, RecordHistory, recordTime, type RecordAction, type SyncState } from './manual';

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
type Seedling = { stored: number[]; planted: number[]; gold: number; large: number; plantedGold?:number; plantedLarge?:number };
type Candidate = DecorCandidate & {name:string;series:string;hearts:string};
type Account = DecorAccount & {seedling?:Seedling;eventEstimate?:number[];releaseCandidates?:Candidate[]};
type Snapshot = {date:string;at?:string;level:string;note:string;accounts:Record<ID,Account>};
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
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[tab,setTab]=useState<'overview'|'decor'|'plan'|'release'|'history'|'scan'>('overview'),[account,setAccount]=useState<ID>('main'),[date,setDate]=useState('latest');
 const [sync,setSync]=useState<SyncState<Data,Snapshot>|null>(null),[online,setOnline]=useState(false),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(''),[syncError,setSyncError]=useState('');
 const syncRef=useRef<SyncState<Data,Snapshot>|null>(null), busyRef=useRef(false),seq=useRef(0);
 function accept(s:SyncState<Data,Snapshot>){if(s.data.schemaVersion!==1||!s.current||!s.marks)throw new Error('同步資料格式不符');syncRef.current=s;setSync(s);setData(s.data);setOnline(true);setSyncError('');setError('');}
 async function submit(action:RecordAction){
  if(busyRef.current||!online||!syncRef.current||date!=='latest')return;
  busyRef.current=true;setBusy(true);setFeedback('');++seq.current;
  try{const state=syncRef.current;const res=await apiFetch('./api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Pikmin-Action':'1'},body:JSON.stringify({requestId:crypto.randomUUID(),baseKey:state.baseKey,revision:state.revision,action})});const payload=await res.json();if(!res.ok)throw new Error(payload.error||'HTTP '+res.status);accept(payload);setFeedback('已儲存並同步至所有裝置。');}
  catch(e){setFeedback('未能確認操作：'+String(e)+'。請核對最新紀錄，不要重複登記。');setOnline(false);}
  finally{busyRef.current=false;setBusy(false);void load();}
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
 useEffect(()=>{void load();const timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},cloudBuild?30000:5000);const visible=()=>{if(document.visibilityState==='visible')void load()};document.addEventListener('visibilitychange',visible);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visible)}},[]);
 if(!data)return <main className="shell"><header><div className="brand"><span className="sprout">✳</span><div><h1>Pikmin Dashboard</h1><p>私人皮克敏管理</p></div></div><ThemeControl/></header><div className="panel">{error?'無法載入紀錄：'+error:'正在讀取紀錄…'} {error&&<button onClick={()=>void load(true)}>重新整理</button>}</div></main>;
 const latest=data.snapshots.at(-1)!;const base=date==='latest'?latest:(data.snapshots.find(s=>(s.at||s.date)===date)||latest);const old=date!=='latest';
 const live=!old&&sync?sync.current:base;const snap=!old&&sync?{...live,accounts:Object.fromEntries(ACCOUNTS.map(x=>[x.id,projectDecor(live.accounts[x.id],sync.marks[x.id])])) as Record<ID,Account>}:live;const a=snap.accounts[account];const decor=classify(a);const prev=data.snapshots[data.snapshots.indexOf(base)-1];
 const audit=!old?readAudit(data.lastAttempt,sync?.revision??null,latest.at||latest.date,sync?.ordinaryRelease):null;
 const editable=!old&&online&&!!sync&&!busy;const marked=!old&&sync?sync.marks[account]:[];const candidateCount=a.releaseCandidates?.length??0;
 const lastUndo=!old&&sync?sync.latestUndo[account]:null;
 const undo=()=>{if(lastUndo)void submit({account,kind:'undo',targetId:lastUndo});};
 const releaseUndo=lastUndo&&sync?.history.some(e=>e.id===lastUndo&&e.kind==='ordinaryRelease'&&!e.undone&&!e.archived)?lastUndo:null;
 const accountSwitch=<div className="account-switch" aria-label="選擇帳號">{ACCOUNTS.map(x=><button className={account===x.id?'active':''} key={x.id} aria-pressed={account===x.id} onClick={()=>{setAccount(x.id);setFeedback('')}}>{x.name}</button>)}</div>;
 const detail=validCounts(a), seedlings=a.seedling&&validSeeds(a.seedling)?a.seedling:undefined;
 const seedItems=!old?(sync?.seedDetails?.[account]??[]):[];
 const needs=detail?data.targets.map((t,i)=>Math.max(deficit(t,a.counts![i]-(a.currentEventMinimum?.[i]??0)),decor.ordinary?deficit(ordinaryTargets.transition[i],decor.ordinary[i]):0)):null;
 const missing=needs&&seedlings?needs.map((n,i)=>Math.max(0,n-seedlings.stored[i]-seedlings.planted[i])):null;
 return <main className="shell">
 <header><div className="brand"><span className="sprout" aria-hidden="true">✳</span><div><h1>Pikmin Dashboard</h1><p>三個帳號 · 庫存、花苗與培養</p></div></div><div className="header-actions"><ThemeControl/><button className="refresh" onClick={()=>void load(true)}>↻ 更新資料</button></div></header>
 <div className="status"><span className="status-dot"/><div><strong>最近一次完整盤點 {formatTime(latest.at||latest.date)}</strong><p>{formatTime(data.lastAttempt.at)} · {data.lastAttempt.detail}</p></div></div>
 {error&&<div className="notice">更新失敗：{error}。目前保留上次讀取的資料。</div>}
 <div className={'record-sync '+(online?'is-online':'is-offline')} role="status"><span>{online?'● 手動紀錄已連線，跨裝置同步':'● '+(syncError||'正在連線…')}</span>{!old&&sync&&<span>盤點後有效操作 {sync.activeIds.length} 筆</span>}</div>
 {feedback&&<p className="notice" role="status">{feedback}</p>}
 <nav aria-label="管理頁面" className="tabs">{([['overview','庫存總覽'],['decor','飾品管理'],['plan','培養管理'],['release','放生管理'],['history','歷史紀錄'],['scan','盤點管理']] as const).map(([id,label])=><button key={id} className={tab===id?'active':''} aria-pressed={tab===id} onClick={()=>{setTab(id);setFeedback('')}}>{label}{id==='release'&&<span className="tab-count">{audit?audit.census.totals.nonfavoriteCandidates:ACCOUNTS.reduce((n,x)=>n+(snap.accounts[x.id].releaseCandidates?.length??0)-(!old?(sync?.marks[x.id].length??0):0),0)}</span>}</button>)}</nav>
 <div className="toolbar"><div><h2>{tab==='overview'?'三帳號總覽':tab==='decor'?'逐款飾品管理':tab==='plan'?'培養計畫':tab==='release'?'放生候選與紀錄':tab==='scan'?'盤點任務與差異核對':'歷史盤點紀錄'}</h2><p>逐款收藏 · 友好度 · 活動與容量</p></div><label className="select-label">盤點日期 <select value={date} onChange={e=>{setDate(e.target.value);setFeedback('')}}><option value="latest">{formatTime(latest.at||latest.date)}（目前狀態）</option>{[...data.snapshots].reverse().map(s=><option key={s.at||s.date} value={s.at||s.date}>{formatTime(s.at||s.date)}（原始快照）</option>)}</select></label></div>
 {old?<div className="notice">目前查看原始盤點快照，僅供查閱。</div>:<p className="footnote view-note">目前狀態＝最近盤點＋你已儲存的手動操作，尚未重新向遊戲核實。</p>}
 {tab==='overview'&&<>
 {audit&&<AuditOverview view={audit} capacity={data.capacity} projectedTotals={Object.fromEntries(ACCOUNTS.map(x=>[x.id,snap.accounts[x.id].total])) as Record<ID,number>} onDecor={id=>{setAccount(id);setTab('decor')}} onRelease={id=>{setAccount(id);setTab('release')}}/>}
 {audit&&<p className="footnote view-note">以下為舊完整快照與後續手動紀錄的推算；逐款盤點與已登記放生數字以上方區塊為準。</p>}
  <div className="account-grid">{ACCOUNTS.map(x=>{const k=snap.accounts[x.id],delta=prev?k.total-prev.accounts[x.id].total:null;return <article className="account" key={x.id}><div className="account-top"><span>{x.name}</span><span className="small">{delta!==null?(delta>0?'＋':'')+delta+' 隻':'—'}</span></div><div className="big">{k.total}<span> / {data.capacity}</span></div><div className="track"><i style={{width:Math.min(100,k.total/data.capacity*100)+'%'}}/></div><div className="account-foot"><span>剩餘 {data.capacity-k.total} 格</span><span>{k.seedling?sum(k.seedling.stored)+k.seedling.gold+k.seedling.large+'/'+data.seedCapacity+' 花苗':'花苗未盤點'}</span></div><div className="account-links"><button className="detail-link" onClick={()=>{setAccount(x.id);setTab('plan')}}>培養管理 →</button><button className="detail-link release-link" onClick={()=>{setAccount(x.id);setTab('release')}}>{audit?'查看新版放生候選':`待放生 ${(k.releaseCandidates?.length??0)-(!old?(sync?.marks[x.id].length??0):0)} 隻`} →</button></div></article>})}</div>
  <DecorOverview accounts={snap.accounts} capacity={data.capacity} allowVerified={true}/>
  <Section title="八色庫存比較" desc="以下為所有已孵化個體（含活動款），不是已完成的常駐滿金心數量。"><div className="table-wrap"><table><thead><tr><th>種類</th><th>常駐目標</th>{ACCOUNTS.map(x=><th key={x.id}>{x.name}</th>)}</tr></thead><tbody>{COLORS.map((c,i)=><tr key={c.label}><td><Dot i={i}/></td><td>{data.targets[i]}</td>{ACCOUNTS.map(x=>{const k=snap.accounts[x.id];const n=validCounts(k)?k.counts![i]:null;const d=n===null?null:n-data.targets[i];return <td key={x.id}><span className="number">{n??'—'}</span>{d!==null&&<span className={'diff '+(d<0?'negative':d>0?'surplus':'neutral')}>{d>0?'+'+d:d===0?'達標':d}</span>}</td>})}</tr>)}</tbody><tfoot><tr><td>總計</td><td>{sum(data.targets)}</td>{ACCOUNTS.map(x=><td key={x.id}>{snap.accounts[x.id].total}</td>)}</tr></tfoot></table></div><p className="footnote">{snap.note}</p></Section>

 </>}
 {tab==='decor'&&<>{accountSwitch}<DecorWorkspace key={account+'|'+date} view={audit} account={account}/></>}
 {tab==='plan'&&<>
  {accountSwitch}
  <CatalogNeeds view={audit} account={account} onOpen={()=>setTab('decor')}/>
  {audit&&<p className="footnote view-note">下方為原有八色與花苗手動紀錄，與精確款式收集需求分開。</p>}
  <div className="plan-grid"><div className="metric"><span>現有庫存</span><strong>{a.total}<small>/{data.capacity}</small></strong></div><div className="metric"><span>尚須孵化（最低）</span><strong>{needs?sum(needs):'—'}<small> 隻</small></strong></div><div className="metric"><span>需再取得（最低）</span><strong>{missing?sum(missing):'—'}<small> 株</small></strong></div></div>
  <Section title="記錄培養進度" desc="在遊戲完成取得、種植或拔起後，再登記一株。這裡只更新管理網站，不會操作遊戲。"><ManualForm key={account+'|'+date} account={account} items={seedItems} seeds={seedlings} total={a.total} capacity={data.capacity} seedCapacity={data.seedCapacity} disabled={!editable} onRecord={action=>void submit(action)}/><div className="undo-row"><button className="refresh" disabled={!editable||!lastUndo} onClick={undo}>復原此帳號最近一筆</button></div></Section>
  <SeedInventory key={account+'|'+date} view={audit} account={account} seeds={seedlings} items={seedItems} editable={editable} onRecord={action=>void submit(action)}/>
  <Section title="花苗與培養缺額" desc={decor.exact?"一般款過渡期缺額與常駐同色缺額取較大值，不重複計算。已取得＝未種植；未知顏色花苗不扣入缺額。":"常駐基本數量缺額下限；一般款分類待核對。已取得＝未種植；未知顏色花苗不扣入缺額。"}>
  {!needs||!seedlings?<p className="notice">這一天沒有完整花苗與種類資料，不能計算缺額。</p>:<><div className="table-wrap"><table className="seed-table"><thead><tr><th>種類</th><th>尚須</th><th>已取得</th><th>已種植</th><th>扣掉已種植</th><th>需再取得</th></tr></thead><tbody>{COLORS.map((c,i)=><tr key={c.label}><td><Dot i={i}/></td><td>{needs[i]}</td><td>{seedlings.stored[i]}</td><td>{seedlings.planted[i]}</td><td>{Math.max(0,needs[i]-seedlings.planted[i])}</td><td className={missing![i]>0?'negative':''}>{missing![i]}</td></tr>)}</tbody><tfoot><tr><td>合計</td><td>{sum(needs)}</td><td>{sum(seedlings.stored)}</td><td>{sum(seedlings.planted)}</td><td>{sum(needs.map((v,i)=>Math.max(0,v-seedlings.planted[i])))}</td><td>{sum(missing!)}</td></tr></tfoot></table></div><div className="seed-extra"><span>金色花苗（未種） <b>{seedlings.gold}</b></span>{seedlings.plantedGold!==undefined&&<span>金色已種 <b>{seedlings.plantedGold}</b></span>}<span>大花苗（未種） <b>{seedlings.large}</b></span>{seedlings.plantedLarge!==undefined&&<span>大花苗已種 <b>{seedlings.plantedLarge}</b></span>}<span>未種植容量 <b>{sum(seedlings.stored)+seedlings.gold+seedlings.large}/{data.seedCapacity}</b></span></div><p className="footnote">{decor.exact?'已依一般款過渡目標與常駐同色目標計算，不等於精確飾品缺款。':a.currentEventMinimum?'最低缺額已扣除可辨識的當期活動款，完整活動分類仍待核實；實際常駐缺額可能增加。':'最低缺額以全色總數估算；當期活動若獨立保留，實際常駐缺額可能增加。'}已種植的超額花苗孵化仍須預留空間。</p></>}
  </Section>
  <Section title="活動飾品" desc="先保留當期活動與高愛心舊活動；依款式、友好度與預留空間逐步整理。">{a.eventEstimate&&sum(a.eventEstimate)===a.total?<><div className="table-wrap"><table><thead><tr><th>系列</th><th>外觀估算數量</th></tr></thead><tbody>{EVENTS.map((n,i)=><tr key={n}><td>{n}</td><td>{a.eventEstimate![i]}</td></tr>)}</tbody></table></div><p className="footnote">此為歷史截圖外觀估算，非逐隻確認的活動或愛心統計。12 月當期活動的精確數量尚未核實。</p></>:<p>{a.currentEventMinimum?'已辨識當期活動款至少 '+sum(a.currentEventMinimum)+' 隻（非完整分類）。':'此快照未記錄活動分類。'}</p>}</Section>
  <div className="panel"><button className="detail-link" onClick={()=>setTab('release')}>查看放生管理（{audit?'非最愛候選 '+audit.census.accounts[account].nonfavoriteCandidates:'尚有 '+(candidateCount-marked.length)} 隻）→</button></div>
 </>}
 {tab==='release'&&<>
  {accountSwitch}
  {audit&&<ReleaseManagement key={account} view={audit} account={account} capacity={data.capacity} reserve={data.reserve} editable={editable} onRecord={(auditId,candidateId)=>void submit({account,kind:'ordinaryRelease',auditId,candidateId,confirmed:true})} undoId={releaseUndo} onUndo={undo}/>}
  {audit&&<p className="footnote view-note">以下為舊快照的放生紀錄，只供核對；不使用舊索引標記新版候選。</p>}
  <div className="plan-grid"><div className="metric"><span>候選數量</span><strong>{candidateCount}<small> 隻</small></strong></div><div className="metric"><span>已標記放生</span><strong>{marked.length}<small> 隻</small></strong></div><div className="metric"><span>剩餘容量</span><strong>{data.capacity-a.total}<small> 格</small></strong></div></div>
  <Section title="放生候選" desc="核對名稱、友好度與收藏星號；請先在遊戲實際放生，再勾選完成。取消勾選只會修正網站紀錄。">
   <p className="notice">{base.accounts[account].decorCounts?"依本次分類盤點，先騰出10格，其餘等補種時再放生。五週年零食與本月加成先保留；候選須核對金心及收藏星號。":"此名單依前次配置產生，尚待按一般常駐／舊活動／當期活動的新目標重新核對。"}不要為了達到配額而放生仍需保留或具有收藏價值的個體。</p>
   <div className="track"><i style={{width:(candidateCount?marked.length/candidateCount*100:0)+'%'}}/></div>
   {candidateCount>0?<div className="candidate-list">{a.releaseCandidates!.map((r,i)=><label className={'candidate record-candidate '+(marked.includes(i)?'is-done':'')} key={i}><input type="checkbox" aria-label={'已放生 '+r.name} checked={marked.includes(i)} disabled={!editable||!!audit} onChange={e=>void submit({account,kind:'release',candidate:i,marked:e.target.checked})}/><Dot i={r.color}/><div><strong>{r.name}</strong><p>{r.series} · {r.hearts}</p></div><span className="record-label">{marked.includes(i)?'已放生':'待確認'}</span></label>)}</div>:<p>此快照無放生候選紀錄。</p>}
   <div className="undo-row"><button className="refresh" disabled={!editable||!lastUndo} onClick={undo}>復原此帳號最近一筆</button></div><p className="footnote">勾選後同步扣除該種類數量與總庫存；只修改手動紀錄，不直接操作遊戲。</p>
  </Section>
 </>}
 {tab==='scan'&&<ScanManager manager={data.scanManager} revision={sync?.revision??null} lastSnapshotAt={latest.at||latest.date}/>}
 {tab==='history'&&<>
  <Section title="手動操作紀錄" desc="每筆操作保留時間、帳號與內容。新盤點以遊戲實際庫存為準，舊快照的手動紀錄保留，但不重複計算。"><RecordHistory entries={sync?.history??[]}/>{!online&&<p className="footnote">同步服務離線，紀錄可能不完整。</p>}</Section>
  <Section title="庫存趨勢" desc="每次盤點保留獨立快照；未完成的盤點不覆蓋前次紀錄。"><div className="table-wrap"><table><thead><tr><th>日期</th>{ACCOUNTS.map(x=><th key={x.id}>{x.name}</th>)}<th>總計</th></tr></thead><tbody>{[...data.snapshots].reverse().map(s=><tr key={s.at||s.date}><td><button className="date-link" onClick={()=>{setDate(s.at||s.date);setTab('overview')}}>{formatTime(s.at||s.date)}</button></td>{ACCOUNTS.map(x=><td key={x.id}>{s.accounts[x.id].total}</td>)}<td>{sum(ACCOUNTS.map(x=>s.accounts[x.id].total))}</td></tr>)}</tbody></table></div></Section>
  <Section title="快照詳細資料" desc={formatTime(snap.at||snap.date)}><p>{snap.note}</p><div className="history-accounts">{ACCOUNTS.map(x=><div key={x.id}><strong>{x.name}</strong><span>{snap.accounts[x.id].counts?(validCounts(snap.accounts[x.id])?'八色合計一致':'八色數量不一致'):'僅總數'}</span></div>)}</div></Section>
 </>}
 <footer>{cloudBuild?'私人雲端網站 · Neon 歷史快照與手動紀錄':'私人 Tailscale 網站 · JSON 歷史快照與手動紀錄'} · 不控制遊戲。</footer>
 </main>
}
createRoot(document.getElementById('root')!).render(<ThemeProvider>{cloudBuild?<CloudGate><App/></CloudGate>:<App/>}</ThemeProvider>);
