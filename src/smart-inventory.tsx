import React,{useRef,useState} from 'react';
import {CATEGORIES} from './decor-catalog.mjs';
import {SPECIES,SPECIES_LABEL,ACCOUNT_LABEL,type AuditAccountId,type Species} from './ordinary-audit-model';
import {SpeciesIcon} from './visual-icons';
import type {FullCensus} from './full-census';
import type {RecordPrefill,SeedItem} from './manual';
import {candidatePrefill} from './workspace-v2';
import {ReleaseReviewList} from './daily-strategy';
import type {DailyStrategy} from './daily-checklist-model';
import {capacityPlan,collectionAssessment,difficulty,seedRank,candidateBlock,buildReplacementBatch,buildAcquisitionPlan,type AcquisitionAction,type SmartManagement,type Seed,type Decision,type Assessment,type SmartProjection} from './smart-management.mjs';
import './ordinary-audit.css';
import './smart-inventory.css';

const categories=new Map(CATEGORIES.map(v=>[v.id,v.name]));
const cat=(v:string)=>categories.get(v)??'活動限定';
const color=(v:Species|'gold'|'large')=>v==='gold'?'金色・顏色未知':v==='large'?'大花苗・顏色未知':SPECIES_LABEL[v];
const DECISION:Record<Decision,string>={keep:'唯一款保留',hold:'過渡期暫留',grow:'優先培養',review:'待確認',release:'優先整理',reserve:'延後備選'};
const STATUS:Record<Assessment['status'],string>={allMissing:'對應款皆未觀察',potential:'部分缺款',uncertain:'普通款待確認',alreadyHeld:'已有普通款',unknown:'來源待確認',eventUnknown:'活動款／顏色未確認'};
const ACQUISITION:Record<AcquisitionAction,string>={acquire:'建議取得',growFirst:'先培養／核對',seedFirst:'先處理花苗',verify:'待核對',complete:'已確認收集完整'};
const modes=[['daily','每日行動'],['batch','替換試算'],['acquire','取得策略'],['seed','花苗與種植'],['roster','個體去留'],['release','整理候選'],['missing','缺款清單']] as const;
const PAGE_SIZE=20;
type Mode=typeof modes[number][0];
const t=(v:string)=>v.slice(0,16).replace('T',' ');
function Metric({label,value,sub}:{label:string;value:number|string;sub?:string}){return <div className="audit-metric"><span>{label}</span><strong>{value}</strong>{sub&&<small>{sub}</small>}</div>}
function Species({value}:{value:Species|'gold'|'large'}){return <span className="audit-species">{value==='gold'||value==='large'?<i style={{background:value==='gold'?'#c8a148':'#9ca3af'}}/>:<SpeciesIcon species={value}/>} {color(value)}</span>}
function AssessmentText({row}:{row:Assessment}){return <div className="smart-details"><strong>{STATUS[row.status]}</strong>{!!row.missing.length&&<span>未觀察：{row.missing.join('、')}</span>}{!!row.uncertain.length&&<span>普通款未確認：{row.uncertain.join('、')}</span>}{!!row.held.length&&<span>已確認：{row.held.join('、')}</span>}</div>}
export function SmartInventory({data,census,account,capacity,currentTotal,stale,projection,seedCapacity=30,onOpenRecord,recordItems=[],preferredSpecies=[],dailyStrategy,initialMode='daily',initialFilter='all',collectionOnly=false}:{data:SmartManagement;census:FullCensus;account:AuditAccountId;capacity:number;currentTotal:number;stale:boolean;projection?:SmartProjection|null;seedCapacity?:number;onOpenRecord?:(prefill?:RecordPrefill)=>void;recordItems?:SeedItem[];preferredSpecies?:Species[];dailyStrategy?:DailyStrategy;initialMode?:Mode;initialFilter?:string;collectionOnly?:boolean}){
 const a=data.accounts[account],free=Math.max(0,capacity-currentTotal);
 const rosterStale=stale||!!projection?.rosterChanged;
 const primaryIds=rosterStale?[]:a.candidates.filter(x=>x.tier==='primary'&&!candidateBlock(a,x)).map(x=>x.id);
 const [mode,setMode]=useState<Mode>(initialMode),[query,setQuery]=useState(''),[kind,setKind]=useState('all'),[species,setSpecies]=useState('all'),[decision,setDecision]=useState(initialFilter),[limit,setLimit]=useState(PAGE_SIZE);
 const navRef=useRef<HTMLDivElement>(null);
 const listMode=mode!=='daily'&&mode!=='batch';
 const [buffer,setBuffer]=useState(a.desiredBuffer),[hatches,setHatches]=useState<string[]>(a.plannedIds),[releases,setReleases]=useState<string[]>(primaryIds);
 const [extraCategory,setExtraCategory]=useState('battery'),[extraSpecies,setExtraSpecies]=useState<Species>('red'),[extra,setExtra]=useState<Seed[]>([]),[serial,setSerial]=useState(1);
 const seedlings=[...a.seedlings,...extra].sort((x,y)=>seedRank(x)-seedRank(y)||(x.ordinal??999)-(y.ordinal??999));
 const eligibleIds=rosterStale?[]:releases.filter(id=>a.candidates.some(x=>x.id===id&&!candidateBlock(a,x)));
 const calc=capacityPlan(free,hatches.length,buffer,eligibleIds.length);
 const batch=buildReplacementBatch(a,free,buffer,hatches,eligibleIds);
 const acquisition=buildAcquisitionPlan(a,census.accounts[account].families,{seedCapacity,stale,pendingGroups:projection?.pendingGroups,unknownSeeds:projection?.unknownSeeds,unresolvedHatches:projection?.unboundHatches,preferredSpecies});
 const acquireRows=acquisition.rows.filter(x=>matchAcquisition(x));
 function matchAcquisition(x:typeof acquisition.rows[number]){return (kind==='all'||x.category===kind)&&(species==='all'||x.species===species)&&(decision==='all'||x.action===decision)&&(!query.trim()||[x.label,x.category,color(x.species),...x.missing,...x.uncertain,...x.held].join(' ').toLowerCase().includes(query.trim().toLowerCase()));}
 const seedName=(x:Seed)=>x.ready?'成熟待拔・'+color(x.species):color(x.species)+'・'+x.label+(x.ordinal===null?'（手動登記）':' #'+x.ordinal);
 const match=(x:{category:string;species:string},label:string)=> (kind==='all'||x.category===kind)&&(species==='all'||x.species===species)&&(!query.trim()||[cat(x.category),x.category,color(x.species as Species|'gold'|'large'),label].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 const choose=(ids:string[],id:string,checked:boolean)=>checked?[...new Set([...ids,id])]:ids.filter(x=>x!==id);
 const extraAssessment=collectionAssessment(census.accounts[account].families,extraCategory,extraSpecies);
 const canSelect=!stale;
 const findItem=(x:Seed)=>recordItems.find(i=>(i.id===x.id||i.id==='baseline-'+x.id)&&i.stage===(x.planted?'planted':'stored'));
 function recordSeed(x:Seed){const i=findItem(x);if(i&&onOpenRecord)onOpenRecord({kind:x.planted?'hatch':'plant',seedType:i.seedType,color:i.color??i.detail.knownColor??undefined,seedId:i.id,source:x.planted?'planted':'stored'})}
 const modeChange=(m:Mode,filter='all',jump=false)=>{setMode(m);setDecision(filter);setKind('all');setSpecies('all');setLimit(PAGE_SIZE);setQuery('');if(jump)navRef.current?.scrollIntoView({block:'start',behavior:'instant'})};
 const seedRows=seedlings.filter(x=>match(x,x.series??x.label)&&(decision==='all'||x.status===decision));
 const rosterRows=a.roster.filter(x=>match(x,x.display)&&(decision==='all'||x.decision===decision));
 const releaseRows=a.candidates.filter(x=>match(x,x.label+' '+x.location)&&(decision==='all'||x.tier===decision));
 const missingRows=a.missing.filter(x=>match(x,x.name)&&(decision==='all'||x.status===decision)).sort((x,y)=>['S','A','B','C'].indexOf(x.difficulty)-['S','A','B','C'].indexOf(y.difficulty)||x.name.localeCompare(y.name,'zh-Hant'));
 const counts=Object.fromEntries(Object.keys(DECISION).map(k=>[k,a.roster.filter(x=>x.decision===k).length]));
 const options=mode==='acquire'?ACQUISITION:mode==='seed'?STATUS:mode==='roster'?DECISION:mode==='release'?{primary:'優先候選',reserve:'備選'}:{notObserved:'尚未觀察',uncertain:'基本系列有、普通款未確認'};
 const shown=mode==='acquire'?acquireRows.length:mode==='seed'?seedRows.length:mode==='roster'?rosterRows.length:mode==='release'?releaseRows.length:missingRows.length;
 return <section className="panel audit-panel smart-panel">
  <div className="audit-heading"><div><h2>{ACCOUNT_LABEL[account]}・智慧庫存整理</h2><p>收藏優先 → 培養／孵化 → 按需求替換</p></div><span className="audit-ready">唯讀試算</span></div>
  <details className="smart-provenance">
    <summary>資料基準：飾品 {data.rosterCaptureDate} · 花苗 {t(a.observedAt)}</summary>
    <p>原始盤點序號不是遊戲永久 ID。未核實心數、最愛、金心及唯一款保留；歷史試算保護四紅心，今日同色同款無金心重複個體可列第二順位覆核。</p>
    {projection&&<p>有效手動紀錄 {projection.changeCount} 筆；確認新增普通飾品 {projection.confirmedAdditions} 隻；普通飾品結果未確認 {projection.unresolvedHatches} 隻；來源未辨識花苗 {projection.unknownSeeds} 株。不是即時遊戲辨識。</p>}
  </details>
  {!!a.uncertainSpecies?.length&&<p className="notice">{a.uncertainSpecies.map(x=>color(x)).join('、')}有只確認顏色的放生紀錄，暫不判定這些顏色的缺款；其他顏色仍可分析。</p>}
  {projection?.collectionStale&&<p className="notice">已有放生紀錄，原始收藏缺款及候選身分須重新盤點；花苗數量仍依有效操作同步。</p>}
  {stale&&<p className="notice">目前基準待核對，歷史資料僅供查閱，試算選擇已停用。</p>}
  {!stale&&rosterStale&&<p className="notice">個體庫存已有變動；花苗及確認款式已重算，歷史候選不再自動安排；已在遊戲完成的放生可登記。</p>}
  <div className="smart-inventory-line"><span>皮克敏 <b>{currentTotal}/{capacity}</b></span><span>未種花苗 <b>{a.stored}/{seedCapacity}</b></span><span>已種植 <b>{a.planted}</b>（成熟 {a.ready}）</span></div>
  <div ref={navRef} className="audit-segments smart-nav" role="group" aria-label={collectionOnly?'收藏分類':'智慧管理類型'}>{collectionOnly?<>{([{mode:'roster',filter:'grow',label:'待培養'},{mode:'seed',filter:'all',label:'花苗'},{mode:'acquire',filter:'acquire',label:'取得建議'},{mode:'release',filter:'all',label:'整理候選'},{mode:'missing',filter:'all',label:'缺款'},{mode:'acquire',filter:'complete',label:'已確認完整'},{mode:'roster',filter:'all',label:'全部個體'},{mode:'batch',filter:'all',label:'替換試算'}] as const).map(x=>{const active=mode===x.mode&&(x.mode==='acquire'?decision===x.filter:x.mode==='roster'?x.filter==='grow'?decision==='grow':decision!=='grow':true);return <button key={x.label} className={active?'selected':''} aria-pressed={active} onClick={()=>modeChange(x.mode,x.filter)}>{x.label}</button>})}</>:modes.map(([k,v])=><button key={k} className={mode===k?'selected':''} aria-pressed={mode===k} onClick={()=>modeChange(k)}>{v}</button>)}</div>
  {mode==='release'&&!stale&&dailyStrategy&&<ReleaseReviewList s={dailyStrategy} standalone/>}
  {mode==='daily'&&<section className="smart-daily" aria-label="每日行動清單">
    <div className="audit-heading"><div><h2>每日行動清單</h2><p>先處理現有資源，再補缺款。所有候選須在遊戲中確認。</p></div>{onOpenRecord&&<button className="refresh" onClick={()=>onOpenRecord()}>登記進度</button>}</div>
    {stale?<p className="notice">目前無法安排新行動，請先核對資料。仍可查看各歷史清單。</p>:<div className="smart-action-grid">
      <article className="smart-action-card"><div className="smart-action-head"><h3>1. 優先培養</h3><strong>{batch.grow.length}<small> 隻</small></strong></div>
        <p>不用新增庫存空間{rosterStale?'；既有個體身分仍待核對':''}。</p>
        <ul>{batch.grow.slice(0,4).map(x=><li key={x.id}><Species value={x.species}/> · {cat(x.category)} <span className="smart-small">#{x.ordinal} · {x.assessment?.missing.join('、')}</span></li>)}</ul>
        {!batch.grow.length&&<p>沒有已識別的培養對象。</p>}
        <button className="refresh" onClick={()=>modeChange('roster','grow',true)}>查看全部培養對象 →</button>
      </article>
      <article className="smart-action-card"><div className="smart-action-head"><h3>2. 孵化／種植</h3><strong>{batch.steps.length}<small> 株</small></strong></div>
        <p>維持 {buffer} 格個體空間，先處理成熟花苗。</p>
        <ul>{batch.steps.map(x=><li key={x.seed.id}>{seedName(x.seed)}<span className="smart-small">{x.seed.ready?'成熟待拔':x.seed.planted?'種植中':'尚未種植'} · {x.candidates.length?'先核對 '+x.candidates.length+' 隻整理候選':'已有空格'}</span></li>)}</ul>
        {!batch.steps.length&&<p>暫無符合空間條件的批次，先培養既有個體。</p>}
        <button className="refresh" onClick={()=>modeChange('batch','all',true)}>查看替換順序 →</button>
      </article>
      <article className="smart-action-card"><div className="smart-action-head"><h3>3. 整理核對</h3><strong>{rosterStale?'—':batch.releaseCount}<small> 隻</small></strong></div>
        <p>{rosterStale?'個體資料待重新核對。':'僅本批必要候選；非放生核准。'}</p>
        {!rosterStale&&<ul>{batch.steps.flatMap(x=>x.candidates).map(c=><li key={c.id}>#{c.ordinal} · {c.label}<span className="smart-small">{c.location} · 歷史約 {c.hearts} 紅心 · 保留 {c.keeperOrdinals.map(n=>'#'+n).join('、')}</span></li>)}</ul>}
        {!rosterStale&&!batch.releaseCount&&<p>本批不需要整理候選。</p>}
        <button className="refresh" onClick={()=>modeChange('release','all',true)}>核對候選詳情 →</button>
      </article>
      <article className="smart-action-card"><div className="smart-action-head"><h3>4. 取得新花苗</h3><strong>{acquisition.shortlist.length}<small> 株</small></strong></div>
        <p>剩 {acquisition.free} 格花苗空間；同色同來源先取一株。</p>
        <ul>{acquisition.shortlist.map(x=><li key={x.id}><Species value={x.species}/> · {x.label}<span className="smart-small">{x.difficulty} 級 · {x.missing.join('、')}</span></li>)}</ul>
        {!acquisition.shortlist.length&&<p>暫無可安排的新花苗。</p>}
        <button className="refresh" onClick={()=>modeChange('acquire','acquire',true)}>查看取得策略 →</button>
      </article>
    </div>}
  </section>}
  {mode==='batch'&&<>
  <div className="smart-simulation">
    <div className="audit-heading"><div><h2>花苗驅動容量試算</h2><p>先選要孵化的花苗，再選整理對象；預設是上次的建議批次，所有選擇僅在本頁試算。</p></div></div>
    <div className="smart-controls"><label>希望保留空格 <input aria-label="預留空格" type="number" min={0} max={30} value={buffer} disabled={!canSelect} onChange={e=>setBuffer(Math.min(30,Math.max(0,Math.floor(Number(e.target.value)||0))))}/></label><button className="refresh" disabled={!canSelect} onClick={()=>{setHatches(a.plannedIds);setReleases(primaryIds)}}>恢復建議批次</button><button className="refresh" disabled={!canSelect} onClick={()=>{setHatches(batch.steps.map(x=>x.seed.id));setReleases(batch.steps.flatMap(x=>x.candidates.map(c=>c.id)))}}>只選目前可容納的優先花苗</button><button className="refresh" disabled={!canSelect} onClick={()=>{setHatches([]);setReleases([])}}>清空選擇</button></div>
    <div className="audit-metrics"><Metric label="現有空格" value={free}/><Metric label="預計孵化 / 整理需求" value={hatches.length+' / '+calc.needed}/><Metric label="已選候選 / 尚缺" value={eligibleIds.length+' / '+calc.shortfall}/><Metric label="孵化後預計空格" value={calc.freeAfter<0?'不足 '+(-calc.freeAfter):calc.freeAfter} sub={'保留 '+buffer+' 格時可孵化 '+calc.canHatch+' 株'}/></div>
    {!stale&&calc.shortfall>0&&<p className="notice">要完成目前批次仍缺 {calc.shortfall} 格；先減少孵化數或選擇適合的備選，不會為湊數建議放生滿心或唯一款。</p>}
    <div className="smart-selected"><strong>已選花苗 {hatches.length} 株</strong><span>{seedlings.filter(x=>hatches.includes(x.id)).map(x=>x.ready?'成熟金色':color(x.species)+'・'+x.label).join('、')||'尚未選擇'}</span></div>
    <p className="footnote">試算假設每株拔取增加 1 隻、每個整理候選減少 1 隻；未驗證現時心數、活動加成、身分或操作結果。不得直接按序號放生。</p>
  </div>
  <section className="smart-simulation" aria-label="分批替換計畫">
    <div className="audit-heading"><div><h2>分批替換計畫</h2><p>先培養已孵化個體，再依空間逐株安排；同色同來源先觀察結果，不保證取得指定飾品。</p></div><span className="audit-ready">{stale?'歷史參考':rosterStale?'個體待核對':'待實機確認'}</span></div>
    <div className="audit-metrics"><Metric label="優先培養" value={batch.grow.length}/><Metric label="本批孵化" value={batch.steps.length}/><Metric label="需核對整理" value={batch.releaseCount}/><Metric label="本批後空格" value={batch.projectedFree}/></div>
    {stale&&<p className="notice">資料非最新或有未核對操作，本批僅供歷史參考，不可依此執行。</p>}
    <h3>1. 培養既有個體（不占新空間）</h3>
    <div className="smart-details">{batch.grow.map(x=><span key={x.id}>#{x.ordinal} · {color(x.species)} · {cat(x.category)} · {x.difficulty} {x.assessment?.missing.length?'｜可補：'+x.assessment.missing.join('、'):''}</span>)}{!batch.grow.length&&<span>目前沒有已識別的培養對象。</span>}</div>
    <h3>2. 分批孵化及整理核對</h3>
    {batch.steps.length?<div className="table-wrap"><table className="audit-table smart-table" role="table"><thead><tr><th>順序／花苗</th><th>先核對的整理候選</th><th>完成後空格</th></tr></thead><tbody>{batch.steps.map((step,i)=><tr key={step.seed.id}><td data-label="順序／花苗"><strong>{i+1}. {seedName(step.seed)}</strong><span className="smart-small">{step.seed.missing.length?'可能補：'+step.seed.missing.join('、'):'成熟活動花苗，款式待辨識'}</span></td><td data-label="先核對的整理候選">{step.candidates.length?step.candidates.map(c=><div key={c.id}><strong>#{c.ordinal} · {c.label}</strong><span className="smart-small">{c.location} · 歷史約 {c.hearts} 紅心；保留 {c.keeperOrdinals.map(n=>'#'+n).join('、')}</span>{c.basis!=='bare_covered'&&<span className="smart-small">活動加成仍須重新確認</span>}</div>):'已有空格，不必整理'}</td><td data-label="完成後空格">{step.freeAfter}</td></tr>)}</tbody></table></div>:<p className="footnote">目前無法在保留空格及已選候選的條件下安排孵化；可先培養現有個體。</p>}
    <h3>3. 延後與待確認</h3>
    <div className="smart-details">{batch.deferred.map(({seed,reason})=><span key={seed.id}>{seedName(seed)}：{reason}</span>)}{batch.blocked.map(({candidate,reason})=><span key={candidate.id}>#{candidate.ordinal} · {candidate.label}：{reason}</span>)}{batch.unused.map(c=><span key={c.id}>#{c.ordinal} · {c.label}：本批不需要整理</span>)}{!!batch.ignoredHatches.length&&<span>{batch.ignoredHatches.length} 株假設新增花苗僅納入容量試算，不列入實際替換計畫。</span>}{!batch.deferred.length&&!batch.blocked.length&&!batch.unused.length&&!batch.ignoredHatches.length&&<span>沒有額外延後項目。</span>}</div>
    <p className="footnote">每一步只是容量上的替換關係，並非同款直接交換。先核對遊戲個體身分、即時心數、活動加成與保留者；確認孵化結果後再更新庫存。這裡不核准或執行任何放生。</p>
  </section>
  </>}
  {(mode==='seed'||mode==='release')&&<div className="smart-selection-bar"><span>已選花苗 {hatches.length} 株 · 整理試算 {eligibleIds.length} 隻</span><button className="refresh" onClick={()=>modeChange('batch','all',true)}>查看替換試算 →</button></div>}
  {mode==='acquire'&&<div className="smart-new">
    <strong>花苗取得策略｜依本帳號收藏重算</strong>
    <div className="audit-metrics"><Metric label="可考慮取得" value={acquisition.eligible}/><Metric label="已有花苗" value={acquisition.counts.seedFirst}/><Metric label="已有待培養個體" value={acquisition.counts.growFirst}/><Metric label="已確認完整" value={acquisition.counts.complete}/></div>
    <p className="footnote">以來源與顏色為單位，非缺款數量；同一株不保證補齊多款。先處理已有花苗與待培養個體。主題樂園、墨西哥料理、動物園及電器行優先；路邊、公園、水邊列低優先。天氣及日本地區限定另外標示，不納入一般取得批次。每個目標先取得一株，按目前花苗剩餘空間安排。</p>
    {acquisition.conditional.length>0&&<details><summary>特殊條件取得目標（{acquisition.conditional.length} 組）</summary><div className="smart-details">{acquisition.conditional.map(x=><span key={x.id}>{x.label} · {color(x.species)}｜{x.conditions}</span>)}</div></details>}
  </div>}
  {mode==='seed'&&<div className="smart-new"><strong>新取得花苗｜假設試算</strong><div className="smart-controls"><label>來源<select value={extraCategory} onChange={e=>setExtraCategory(e.target.value)}>{CATEGORIES.map(v=><option value={v.id} key={v.id}>{v.name}</option>)}</select></label><label>種類<select value={extraSpecies} onChange={e=>setExtraSpecies(e.target.value as Species)}>{SPECIES.map(v=><option key={v} value={v}>{color(v)}</option>)}</select></label><button className="refresh" disabled={!canSelect} onClick={()=>{const id='virtual'+serial;setSerial(serial+1);setExtra([...extra,{id,ordinal:null,species:extraSpecies,category:extraCategory,label:cat(extraCategory),series:null,ready:false,planted:false,difficulty:difficulty(extraCategory),...extraAssessment}]);setHatches([...hatches,id])}}>加入假設孵化</button></div><AssessmentText row={extraAssessment}/><p className="footnote">不登記為實際取得。離開頁面後清除；多款式不預估機率。</p></div>}
  {mode==='roster'&&<div className="audit-mini-list">{Object.entries(DECISION).map(([k,v])=><span key={k}><b>{counts[k]}</b>{v}</span>)}</div>}
  {mode==='release'&&<><p className="notice">以下為歷史候選（共 {a.candidates.length} 筆），與上方今日推薦分開；不是放生核准。先確認同一個體及實際操作，再登記。已放生者會從候選移除。</p>{onOpenRecord&&<button className="refresh" onClick={()=>onOpenRecord({kind:'inventoryRelease'})}>手動同步已放生 →</button>}</>}
  {mode==='missing'&&<p className="footnote">未觀察＝原始持有快照與已確認手動紀錄皆未觀察該基本系列，不等於圖鑑未解鎖。稀有度未細分的普通款另列；按取得難度排序。</p>}
  {listMode&&<><div className="audit-search smart-filters"><label>搜尋<input value={query} onChange={e=>{setQuery(e.target.value);setLimit(PAGE_SIZE)}} placeholder="分類、顏色、款式"/></label><label>分類<select value={kind} onChange={e=>{setKind(e.target.value);setLimit(PAGE_SIZE)}}><option value="all">全部</option>{CATEGORIES.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}{['event','holiday','anniversary','halloween','mooncake','nintendo'].map(v=><option key={v} value={v}>{v}</option>)}</select></label><label>種類<select value={species} onChange={e=>{setSpecies(e.target.value);setLimit(PAGE_SIZE)}}><option value="all">全部</option>{[...SPECIES,'gold' as const,'large' as const].map(v=><option key={v} value={v}>{color(v)}</option>)}</select></label><label>判斷<select value={decision} onChange={e=>{setDecision(e.target.value);setLimit(PAGE_SIZE)}}><option value="all">全部</option>{Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
  <p className="audit-result-count">符合 {shown} 筆{shown>limit?'・顯示前 '+limit+' 筆':''}</p>
  {mode==='seed'&&<div className="table-wrap"><table className="audit-table smart-table" role="table"><thead><tr><th>試算</th><th>花苗</th><th>來源・難度</th><th>收藏判斷</th><th>狀態</th></tr></thead><tbody>{seedRows.slice(0,limit).map(x=><tr key={x.id}><td data-label="試算"><input type="checkbox" aria-label={'孵化 '+x.id} checked={hatches.includes(x.id)} disabled={!canSelect} onChange={e=>setHatches(choose(hatches,x.id,e.target.checked))}/></td><td data-label="花苗"><Species value={x.species}/><span className="smart-small">{x.id.startsWith('virtual')?'假設新增':x.planted?'已種植':x.ordinal===null?'手動登記':'花苗 #'+x.ordinal}</span></td><td data-label="來源・難度">{x.label} · {x.difficulty}</td><td data-label="收藏判斷"><AssessmentText row={x}/>{x.series&&<span className="smart-small">{x.series}</span>}</td><td data-label="狀態">{x.ready?'成熟可拔':x.planted?'種植中':x.id.startsWith('virtual')?'試算':'未種植'}{x.id.startsWith('virtual')&&<button className="audit-link" onClick={()=>{setExtra(extra.filter(v=>v.id!==x.id));setHatches(hatches.filter(v=>v!==x.id))}}>移除</button>}{onOpenRecord&&findItem(x)&&<button className="refresh" aria-label={(x.planted?'登記拔起 ':'登記種植 ')+x.id} onClick={()=>recordSeed(x)}>{x.planted?'登記拔起':'登記種植'}</button>}</td></tr>)}</tbody></table></div>}
  {mode==='roster'&&<div className="table-wrap"><table className="audit-table smart-table" role="table"><thead><tr><th>盤點序號</th><th>種類</th><th>來源・難度</th><th>款式</th><th>判斷</th><th>友好度</th></tr></thead><tbody>{rosterRows.slice(0,limit).map(x=><tr key={x.id}><td data-label="盤點序號">#{x.ordinal}</td><td data-label="種類"><Species value={x.species}/></td><td data-label="來源・難度">{cat(x.category)} · {x.difficulty}</td><td data-label="款式">{x.display}</td><td data-label="判斷"><strong>{DECISION[x.decision]}</strong><span className="smart-small">{x.reason}</span>{x.assessment&&!!x.assessment.missing.length&&<span className="smart-small">未觀察：{x.assessment.missing.join('、')}</span>}</td><td data-label="友好度">{x.hearts===null?'未核實':'約 '+x.hearts+' 紅心'}</td></tr>)}</tbody></table></div>}
  {mode==='release'&&<div className="table-wrap"><table className="audit-table smart-table" role="table"><thead><tr><th>試算</th><th>候選</th><th>來源／識別</th><th>歷史紅心</th><th>保留個體</th><th>判斷</th></tr></thead><tbody>{releaseRows.slice(0,limit).map(x=><tr key={x.id}><td data-label="試算"><input type="checkbox" aria-label={'整理 '+x.id} checked={releases.includes(x.id)} disabled={rosterStale||!!candidateBlock(a,x)} onChange={e=>setReleases(choose(releases,x.id,e.target.checked))}/></td><td data-label="候選"><Species value={x.species}/><span className="smart-small">{x.label}</span></td><td data-label="來源／識別">#{x.ordinal} · {x.location}<span className="smart-small">{cat(x.category)}</span></td><td data-label="歷史紅心">約 {x.hearts}</td><td data-label="保留個體">{x.keeperOrdinals.map(n=>'#'+n).join('、')}</td><td data-label="判斷">{candidateBlock(a,x)?'待核對':x.tier==='primary'?'優先':'備選'}<span className="smart-small">{candidateBlock(a,x)??(x.basis==='bare_covered'?'無補款價值':'同活動系列已有保留者')}</span>{onOpenRecord&&!stale&&!candidateBlock(a,x)&&<button className="refresh" aria-label={'登記已放生 #'+x.ordinal} onClick={()=>onOpenRecord(candidatePrefill(x))}>登記已放生</button>}</td></tr>)}</tbody></table></div>}
  {mode==='acquire'&&<div className="table-wrap"><table className="audit-table smart-table" role="table"><thead><tr><th>來源／種類</th><th>收藏狀況</th><th>現有資源</th><th>下一步</th></tr></thead><tbody>{acquireRows.slice(0,limit).map(x=><tr key={x.id}><td data-label="來源／種類"><strong>{x.label} · {x.difficulty}</strong><span className="smart-small"><Species value={x.species}/></span></td><td data-label="收藏狀況"><AssessmentText row={x}/></td><td data-label="現有資源">{x.seedIds.length} 株已辨識花苗<span className="smart-small">{x.growOrdinals.length} 隻待培養{x.pending?'，另有孵化結果待核對':''}</span></td><td data-label="下一步"><strong>{ACQUISITION[x.action]}</strong><span className="smart-small">{x.reason}</span>{x.conditions&&<span className="smart-small">{x.conditions}</span>}{acquisition.shortlist.some(s=>s.id===x.id)&&<span className="smart-small">本批優先</span>}</td></tr>)}</tbody></table></div>}
  {mode==='missing'&&<div className="table-wrap"><table className="audit-table smart-table" role="table"><thead><tr><th>分類</th><th>款式</th><th>種類</th><th>難度</th><th>判斷</th></tr></thead><tbody>{missingRows.slice(0,limit).map(x=><tr key={x.category+'|'+x.series+'|'+x.species}><td data-label="分類">{cat(x.category)}</td><td data-label="款式">{x.name}</td><td data-label="種類"><Species value={x.species}/></td><td data-label="難度">{x.difficulty}</td><td data-label="判斷">{x.status==='notObserved'?'未觀察':'普通款待確認'}</td></tr>)}</tbody></table></div>}
  {!shown&&<p className="audit-empty">沒有符合條件的項目。</p>}{shown>limit&&<button className="refresh" onClick={()=>setLimit(limit+PAGE_SIZE)}>顯示更多（剩 {shown-limit} 筆）</button>}</>}
 </section>
}
