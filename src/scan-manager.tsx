import React from 'react';
import './scan-manager.css';
const IDS=['main','c1','c2'] as const;
const labels={main:'主帳號',c1:'C1',c2:'C2'} as const;
const fmt=(s:string)=>Number.isFinite(Date.parse(s))?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(s)):'—';
const num=(n:unknown):n is number=>Number.isSafeInteger(n)&&Number(n)>=0;
type AccountScan={expectedPages:number;capturedPages:number;reviewedRoster:number;baselineRoster:number;rosterDelta:number;reviewedOrdinary:number;variantDifferenceCount:number|null;diagnostics:{review:number;likely_same_view:number;likely_overlap:number;exact_duplicate:number;first:number}};
type Report={id:string;source:'archived';status:'offline_validated';mode:string;observedAt:string;finishedAt:string;revision:number;inventoryApplied:false;automaticRecognition:false;accounts:Record<typeof IDS[number],AccountScan>;totals:{pages:number;reviewedRoster:number;reviewedOrdinary:number;rosterDelta:number;reviewPairs:number;likelySameViews:number;likelyOverlaps:number;exactDuplicates:number}};
function reportOf(x:unknown):Report|null{
 const r=(x as any)?.offlineValidation?.report;
 if(!r||r.schema!=='inventory-scan-report-v1'||r.source!=='archived'||r.status!=='offline_validated'||r.inventoryApplied!==false||r.automaticRecognition!==false||!num(r.revision)||!r.totals||!['pages','reviewedRoster','reviewedOrdinary','reviewPairs','likelySameViews','likelyOverlaps','exactDuplicates'].every(k=>num(r.totals[k])))return null;
 if(!IDS.every(id=>{const a=r.accounts?.[id];return a&&num(a.expectedPages)&&num(a.capturedPages)&&a.expectedPages===a.capturedPages&&num(a.reviewedRoster)&&num(a.baselineRoster)&&num(a.reviewedOrdinary)&&num(a.diagnostics?.review)&&Number.isInteger(a.rosterDelta)}))return null;
 return r as Report;
}
type Metric={labeled:number;predicted:number;correct:number;accuracyOnPredicted:number|null;coverage:number|null};
function RecognitionReview({manager,archiveId}:{manager:unknown;archiveId:string|undefined}){
 const wrapper=(manager as any)?.recognition,s=wrapper?.summary;
 if(!archiveId||wrapper?.archiveId!==archiveId||s?.schema!=='recognition-summary-v1'||s.automaticInventory!==false||s.scope!=='visual_suggestions_only')return null;
 const c=s.counts;
 const metrics=[['located','個體定位'],['heartCount','可見愛心數'],['goldVisible','可見金心'],['favorite','最愛正向辨識'],['species','種類'],['category','飾品來源'],['roadsideVariant','路邊四款參考匹配']] as const;
 const valid=(m:Metric)=>m&&num(m.labeled)&&num(m.predicted)&&num(m.correct)&&m.correct<=m.predicted&&m.predicted<=m.labeled;
 if(!c||!['pages','cellObservations','clipped','speciesHints','categoryHints','variantHints','favoritePositiveHints','adjacentPairs','overlapSuggested'].every(k=>num(c[k]))||!metrics.every(([k])=>valid(s.benchmark?.[k])))return null;
 const pct=(n:number,d:number)=>d?((100*n/d).toFixed(1)+'%'):'—';
 return <section className="panel audit-panel scan-panel">
 <div className="audit-heading"><div><h2>離線影像辨識與複核</h2><p>歷史截圖 · {fmt(s.createdAt)} · 僅供複核，不會套用庫存</p></div></div>
 <div className="audit-metrics">{[{n:'切割出的畫面',v:c.cellObservations},{n:'種類提示',v:c.speciesHints},{n:'來源分類提示',v:c.categoryHints},{n:'精確款式參考提示',v:c.variantHints}].map(x=><div className="audit-metric" key={x.n}><span>{x.n}</span><strong>{x.v}</strong></div>)}</div>
 <div className="scan-diagnostics"><span>截圖 <b>{c.pages}</b> 張</span><span>遮擋／裁切 <b>{c.clipped}</b></span><span>最愛正向提示 <b>{c.favoritePositiveHints}</b></span><span>跨頁重疊線索 <b>{c.overlapSuggested}/{c.adjacentPairs}</b></span></div>
 <p className="audit-info">畫面數包含同一個體跨頁出現，不是庫存數。所有精確款式、唯一個體身分及未確認的最愛標記仍需人工核對。</p>
 <div className="audit-subheading"><h3>獨立帳號抽樣測試</h3><p>主帳號校準、C1/C2 評估。每列同時顯示有作答的正確率與樣本涵蓋率；未作答不是正確。</p></div>
 <div className="table-wrap"><table className="scan-table"><thead><tr><th>項目</th><th>正確／作答</th><th>正確率</th><th>作答／標註</th><th>涵蓋率</th></tr></thead><tbody>{metrics.map(([k,name])=>{const m=s.benchmark[k] as Metric;return <tr key={k}><td>{name}</td><td>{m.correct}/{m.predicted}</td><td>{pct(m.correct,m.predicted)}</td><td>{m.predicted}/{m.labeled}</td><td>{pct(m.predicted,m.labeled)}</td></tr>})}</tbody></table></div>
 <p className="footnote">樣本不是全庫存代表性抽樣；愛心數以可見愛心為準，低友好度與灰心仍需補測。路邊參考匹配尚不足以區分全部普通及稀有造型。</p>
 </section>;
}

function RefinementReview({manager,archiveId}:{manager:unknown;archiveId:string|undefined}){
 const m=manager as any,wrapper=m?.recognitionRefinement,s=wrapper?.summary;
 if(!archiveId||wrapper?.archiveId!==archiveId||wrapper?.baselineHash!==m?.recognition?.hash||s?.schema!=='recognition-refinement-v1'||s.automaticInventory!==false||s.inventoryDeduplicated!==false)return null;
 const c=s.counts,g=s.captureGate,h=s.holdout;
 if(!c||!g||!h||!num(h.sampleCount)||!['previousVariantHints','refinedVariantHints','localStickerHints','adjacentPairs'].every(k=>num(c[k]))||!['no_progress','retry_smaller_scroll','review_partial_overlap','review_contiguous_overlap'].every(k=>num(g[k])))return null;
 const metric=(x:Metric)=>x&&num(x.labeled)&&num(x.predicted)&&num(x.correct)&&x.correct<=x.predicted&&x.predicted<=x.labeled;
 if(!metric(h.previous)||!metric(h.refined))return null;
 const pct=(n:number,d:number)=>d?(100*n/d).toFixed(1)+'%':'—';
 return <section className="panel audit-panel scan-panel">
  <div className="audit-heading"><div><h2>精確款式與跨頁強化</h2><p>歷史影像 · {fmt(s.createdAt)} · 仍需人工複核</p></div></div>
  <div className="audit-metrics">{[{n:'舊款式提示',v:c.previousVariantHints},{n:'新款式提示',v:c.refinedVariantHints},{n:'局部貼紙提示',v:c.localStickerHints},{n:'新增抽查樣本',v:h.sampleCount}].map(x=><div className="audit-metric" key={x.n}><span>{x.n}</span><strong>{x.v}</strong></div>)}</div>
  <div className="audit-subheading"><h3>相同新增樣本的比較</h3><p>C1/C2 不同於上一輪評估的普通路邊款式；不是全圖鑑準確率。</p></div>
  <div className="table-wrap"><table className="scan-table"><thead><tr><th>版本</th><th>正確／作答</th><th>正確率</th><th>涵蓋率</th></tr></thead><tbody>{([['舊版',h.previous],['局部辨識新版',h.refined]] as [string,Metric][]).map(([name,v])=><tr key={name}><td>{name}</td><td>{v.correct}/{v.predicted}</td><td>{pct(v.correct,v.predicted)}</td><td>{pct(v.predicted,v.labeled)}</td></tr>)}</tbody></table></div>
  <div className="audit-subheading"><h3>跨頁取樣驗收</h3><p>不將同畫面重複擷取當成新個體。捲動後須取得足夠的共同列，再由人工確認。</p></div>
  <div className="audit-metrics">{[{n:'未移動畫面',v:g.no_progress},{n:'需縮小位移重查',v:g.retry_smaller_scroll},{n:'部分重疊待查',v:g.review_partial_overlap},{n:'足夠共同列待查',v:g.review_contiguous_overlap}].map(x=><div className="audit-metric" key={x.n}><span>{x.n}</span><strong>{x.v}</strong></div>)}</div>
  <p className="audit-info">規劃每次畫面位移約一列，要求至少兩列具有強文字區域對齊證據；實際手機滑動距離尚未驗證。金幣與黃色貼紙仍可能混淆。這些提示不會直接增減庫存或合併個體。</p>
 </section>;
}

function OrdinaryReferenceReview({manager,archiveId}:{manager:unknown;archiveId:string|undefined}){
 const m=manager as any,w=m?.ordinaryReference,s=w?.summary;
 if(!archiveId||w?.archiveId!==archiveId||w?.baselineHash!==m?.recognitionRefinement?.hash||m?.recognitionRefinement?.baselineHash!==m?.recognition?.hash||s?.schema!=='ordinary-reference-summary-v1'||s.automaticInventory!==false)return null;
 const c=s.counts,e=s.evaluation;
 if(!c||!e||!['ordinaryFamilyHints','reviewFamilyHints','withheldFamilyHints','whiteEyeHints','grayOnlyCandidates','templateCount'].every(k=>num(c[k])))return null;
 const valid=(v:Metric)=>v&&num(v.labeled)&&num(v.predicted)&&num(v.correct)&&v.correct<=v.predicted&&v.predicted<=v.labeled;
 const categories=[['convenience','便利商店・瓶蓋／零食'],['bakery','麵包店・麵包／糕點'],['forest','森林・鍬形蟲／橡實']] as const;
 const comparisons=[['species','白色等種類抽查'],['hearts','低心數及灰心抽查'],['speciesRegression','舊種類樣本回歸']] as const;
 if(!categories.every(([k])=>valid(e.familyByCategory?.[k]?.result))||!comparisons.every(([k])=>valid(e[k]?.previous)&&valid(e[k]?.expanded)))return null;
 const pct=(n:number,d:number)=>d?(100*n/d).toFixed(1)+'%':'—';
 return <section className="panel audit-panel scan-panel">
 <div className="audit-heading"><div><h2>普通飾品與友好度強化</h2><p>歷史截圖 · {fmt(s.createdAt)} · 造型系列提示，不判定稀有版本</p></div></div>
 <div className="audit-metrics">{[{n:'普通造型參考',v:c.templateCount},{n:'可供複核提示',v:c.reviewFamilyHints},{n:'森林暫緩提示',v:c.withheldFamilyHints},{n:'白色特徵提示',v:c.whiteEyeHints}].map(x=><div className="audit-metric" key={x.n}><span>{x.n}</span><strong>{x.v}</strong></div>)}</div>
 <div className="table-wrap"><table className="scan-table"><thead><tr><th>分類／造型</th><th>正確／作答</th><th>正確率</th><th>涵蓋率</th><th>用途</th></tr></thead><tbody>{categories.map(([k,name])=>{const v=e.familyByCategory[k].result as Metric;return <tr key={k}><td>{name}</td><td>{v.correct}/{v.predicted}</td><td>{pct(v.correct,v.predicted)}</td><td>{pct(v.predicted,v.labeled)}</td><td>{k==='forest'?'實驗・暫緩':'人工複核'}</td></tr>})}</tbody></table></div>
 <div className="audit-subheading"><h3>種類與可見愛心回歸檢查</h3><p>正確數／標註數，同一批樣本比較。</p></div>
 <div className="table-wrap"><table className="scan-table"><thead><tr><th>項目</th><th>舊版</th><th>新版</th><th>新版作答涵蓋率</th></tr></thead><tbody>{comparisons.map(([k,name])=>{const a=e[k].previous as Metric,b=e[k].expanded as Metric;return <tr key={k}><td>{name}</td><td>{a.correct}/{a.labeled}</td><td>{b.correct}/{b.labeled}</td><td>{pct(b.predicted,b.labeled)}</td></tr>})}</tbody></table></div>
 <p className="audit-info">另找到 {c.grayOnlyCandidates} 個灰心畫面候選（包含重複截圖）。所有提示仍需人工核對；森林誤判偏高，排除於主要造型複核提示，不把一般造型直接視為已確認稀有狀態。</p>
 </section>;
}

function DexFilterReview({manager,archiveId}:{manager:unknown;archiveId:string|undefined}){
 const m=manager as any,w=m?.dexFilterEvidence,s=w?.summary;
 if(!archiveId||w?.archiveId!==archiveId||w?.baselineHash!==m?.ordinaryReference?.hash||m?.ordinaryReference?.baselineHash!==m?.recognitionRefinement?.hash||s?.schema!=='dex-filter-evidence-summary-v1'||s.automaticInventory!==false)return null;
 const c=s.counts,e=s.evaluation,g=s.groups;
 if(!c||!e||!g||!['screens','calibrationScreens','validationScreens','singleColorScreens','noListOrHeaderOnly'].every(k=>num(c[k]))||c.exactVariantAssigned!==0)return null;
 const valid=(v:Metric)=>v&&num(v.labeled)&&num(v.predicted)&&num(v.correct)&&v.correct<=v.predicted&&v.predicted<=v.labeled;
 const metrics=[['category','來源分類'],['state','清單顯示狀態'],['selected','單色篩選'],['listed','可見個體名稱數']] as const;
 const groups=[['restaurantColors','餐廳'],['sweetColors','甜點店']] as const;
 if(!metrics.every(([k])=>valid(e[k]))||!groups.every(([k])=>g[k]&&['screens','visibleCards','colorPresent','loadingOrUnclear'].every(f=>num(g[k][f]))))return null;
 const pct=(n:number,d:number)=>d?(100*n/d).toFixed(1)+'%':'—';
 return <section className="panel audit-panel scan-panel">
 <div className="audit-heading"><div><h2>遊戲圖鑑分類與篩選證據</h2><p>獨立歷史詳細畫面 · {fmt(s.createdAt)} · 不會寫入持有庫存</p></div></div>
 <div className="audit-metrics">{[{n:'詳細截圖',v:c.screens},{n:'校準以外測試',v:c.validationScreens},{n:'單色篩選畫面',v:c.singleColorScreens},{n:'未顯示持有清單',v:c.noListOrHeaderOnly}].map(x=><div className="audit-metric" key={x.n}><span>{x.n}</span><strong>{x.v}</strong></div>)}</div>
 <div className="table-wrap"><table className="scan-table"><thead><tr><th>辨識項目</th><th>正確／作答</th><th>正確率</th><th>作答／標註</th><th>涵蓋率</th></tr></thead><tbody>{metrics.map(([k,name])=>{const v=e[k] as Metric;return <tr key={k}><td>{name}</td><td>{v.correct}/{v.predicted}</td><td>{pct(v.correct,v.predicted)}</td><td>{v.predicted}/{v.labeled}</td><td>{pct(v.predicted,v.labeled)}</td></tr>})}</tbody></table></div>
 <div className="audit-subheading"><h3>單色篩選畫面觀察</h3><p>包含校準畫面；可見名稱不等於已佩戴飾品，也不是新的庫存盤點。</p></div>
 <div className="table-wrap"><table className="scan-table"><thead><tr><th>分類</th><th>篩選畫面</th><th>可見名稱</th><th>有模型色彩提示</th><th>載入中／不明</th></tr></thead><tbody>{groups.map(([k,name])=>{const v=g[k];return <tr key={k}><td>{name}</td><td>{v.screens}</td><td>{v.visibleCards}</td><td>{v.colorPresent}</td><td>{v.loadingOrUnclear}</td></tr>})}</tbody></table></div>
 <p className="audit-info">歷史圖鑑解鎖、清單列出、已佩戴和精確款式分開核對。冰凍色選鈕若截斷則不猜測；未看到清單不代表持有數為零。此輪未自動指派任何精確款式，稀有狀態與實機導覽仍待驗證。</p>
 </section>;
}

function DexScanReplayReview({manager,archiveId}:{manager:unknown;archiveId:string|undefined}){
 const m=manager as any,w=m?.dexScanReplay,s=w?.summary;
 if(!archiveId||w?.archiveId!==archiveId||w?.baselineHash!==m?.dexFilterEvidence?.hash||m?.dexFilterEvidence?.baselineHash!==m?.ordinaryReference?.hash||s?.schema!=='dex-scan-replay-summary-v1'||s.automaticInventory!==false||s.liveNavigationValidated!==false)return null;
 const c=s.counts,rs=s.reasons;
 const cats=[['restaurant','餐廳'],['sweet','甜點店'],['cafe','咖啡廳'],['water','水邊']] as const;
 const reasons=[['wrong_category','分類不符'],['list_not_visible','未顯示清單'],['wrong_color','顏色不符'],['color_not_verified','選色未確認'],['empty_unverified','空清單未確認'],['model_unclear','模型不明／載入中'],['duplicate_frame','重複影像']] as const;
 if(!c||!rs||!['plannedTasks','review_ready','needs_review','not_captured','frameAttempts','visibleCardsForReview'].every(k=>num(c[k]))||c.exactVariantAssigned!==0||c.inventoryApplied!==0||!reasons.every(([k])=>num(rs[k]))||!IDS.every(a=>cats.every(([k])=>['review_ready','needs_review','not_captured'].every(f=>num(s.accounts?.[a]?.[k]?.[f])))))return null;
 return <section className="panel audit-panel scan-panel">
  <div className="audit-heading"><div><h2>分類與顏色盤點執行器</h2><p>歷史重播 · {fmt(s.createdAt)} · 四分類／八色／三帳號</p></div></div>
  <div className="audit-metrics">{[{n:'規劃任務',v:c.plannedTasks},{n:'取得可複核畫面',v:c.review_ready},{n:'異常待確認',v:c.needs_review},{n:'尚缺截圖',v:c.not_captured}].map(x=><div className="audit-metric" key={x.n}><span>{x.n}</span><strong>{x.v}</strong></div>)}</div>
  <div className="table-wrap"><table className="scan-table"><thead><tr><th>帳號</th><th>分類</th><th>可複核</th><th>異常待查</th><th>缺截圖</th></tr></thead><tbody>{IDS.flatMap(a=>cats.map(([k,name])=>{const v=s.accounts[a][k];return <tr key={a+k}><td>{labels[a]}</td><td>{name}</td><td>{v.review_ready}</td><td>{v.needs_review}</td><td>{v.not_captured}</td></tr>}))}</tbody></table></div>
  <div className="audit-subheading"><h3>異常重拍決策</h3><p>共 {c.frameAttempts} 次歷史畫面嘗試；每個任務最多 {s.retryLimit} 次，缺證據即轉人工複核。</p></div>
  <div className="scan-diagnostics">{reasons.map(([k,name])=><span key={k}>{name} <b>{rs[k]}</b></span>)}</div>
  <p className="audit-info">此為離線流程重播，並非手機盤點結果。可複核的 {c.visibleCardsForReview} 個名稱畫面仍需確認是否佩戴、精確款式及完整列表；未支援其他分類，不會寫入庫存。尚未接入實機自動導覽／重拍。</p>
 </section>;
}

function DexNavigationReview({manager,archiveId}:{manager:unknown;archiveId:string|undefined}){
 const m=manager as any,w=m?.dexNavigation,s=w?.summary;
 if(!archiveId||w?.archiveId!==archiveId||w?.baselineHash!==m?.dexScanReplay?.hash||w?.overlapHash!==m?.recognitionRefinement?.hash||s?.schema!=='dex-navigation-summary-v1'||s.automaticInventory!==false||s.liveNavigationValidated!==false||s.policy?.deviceCommandsEnabled!==false)return null;
 const c=s.counts,o=s.overlap;
 if(!c||!o||!['replayedTasks','firstPagesForReview','blockedBeforePage','observations','recoveryRequests','acceptedContinuationPages','completeFilteredLists','inventoryApplied'].every(k=>num(c[k]))||!['pairs','no_progress','retry_smaller_scroll','review_partial_overlap','review_contiguous_overlap'].every(k=>num(o[k]))||c.inventoryApplied!==0)return null;
 return <section className="panel audit-panel scan-panel">
 <div className="audit-heading"><div><h2>導覽狀態機與跨頁驗收</h2><p>離線導覽重播 · {fmt(s.createdAt)} · 未啟用手機控制</p></div></div>
 <div className="audit-metrics">{[{n:'重播分類任務',v:c.replayedTasks},{n:'首張可複核畫面',v:c.firstPagesForReview},{n:'異常恢復請求',v:c.recoveryRequests},{n:'首張畫面前受阻',v:c.blockedBeforePage}].map(x=><div className="audit-metric" key={x.n}><span>{x.n}</span><strong>{x.v}</strong></div>)}</div>
 <div className="audit-subheading"><h3>獨立歷史跨頁檢查</h3><p>共 {o.pairs} 組相鄰畫面，與分類任務重播分開評估。</p></div>
 <div className="audit-metrics">{[{n:'未移動',v:o.no_progress},{n:'縮小滑動重查',v:o.retry_smaller_scroll},{n:'部分重疊待查',v:o.review_partial_overlap},{n:'具兩列強重疊',v:o.review_contiguous_overlap}].map(x=><div className="audit-metric" key={x.n}><span>{x.n}</span><strong>{x.v}</strong></div>)}</div>
 <p className="audit-info">每個任務連續 {s.policy.maxFailures} 次失敗即轉人工複核；跨頁須綁定同一任務及已接受畫面。真實歷史分類清單完整確認 {c.completeFilteredLists} 組、續頁驗收 {c.acceptedContinuationPages} 張、庫存套用 {c.inventoryApplied} 筆。尚未驗證實機滑動或全清單末端。</p>
 </section>;
}

export function ScanManager({manager,revision,lastSnapshotAt}:{manager:unknown;revision:number|null;lastSnapshotAt:string}){
 const r=reportOf(manager);const lease=(manager as any)?.lease;
 const active=lease&&['PC1','PC2'].includes(lease.host)&&Number.isFinite(Date.parse(lease.expiresAt))&&Date.parse(lease.expiresAt)>Date.now();
 return <>
 <section className="panel audit-panel scan-panel">
  <div className="audit-heading"><div><h2>盤點任務中心</h2><p>唯讀擷取、斷點續傳及差異核對；不操作放生、餵食、種植或參戰。</p></div></div>
  <div className="scan-status"><div><span className="audit-muted">目前執行器</span><strong>{active?lease.host+'・租約有效':'尚無實機盤點租約'}</strong><p>{active?'到期 '+fmt(lease.expiresAt)+'；不能據此判定手機正在連線。':'每次手機連線均需先取得同意。'}</p></div><div><span className="audit-muted">雲端紀錄版本</span><strong>{revision??'—'}</strong><p>最近完整快照 {fmt(lastSnapshotAt)}</p></div></div>
  <div className="scan-modes">{[{n:'快速盤點',s:'庫存、八色、花苗、圖鑑摘要'},{n:'增量盤點',s:'依紀錄差異規劃重查範圍'},{n:'完整盤點',s:'全部個體、款式及原始證據'}].map(x=><article key={x.n}><strong>{x.n}</strong><p>{x.s}</p><span>實機流程待驗證</span></article>)}</div>
  <p className="audit-info">此頁顯示任務與驗證狀態，尚不提供遠端啟動手機的按鈕。即使數量一致，也不能證明個體完全相同。</p>
 </section>
 <section className="panel audit-panel scan-panel">
  <div className="audit-heading"><div><h2>離線盤點驗證</h2><p>歷史截圖重播與已核對的盤點資料比對，不會取代即時庫存。</p></div></div>
  {!r?<p className="audit-empty">尚無已同步的離線驗證報告。</p>:<>
  <div className="audit-source"><span>歷史觀測 {fmt(r.observedAt)}</span><strong>離線重播完成 {fmt(r.finishedAt)}</strong><p>使用第 {r.revision} 筆紀錄的歷史基準；目前資料可能已變動。未自動辨識個體，未套用庫存。</p></div>
  <div className="audit-metrics">{[{n:'原始截圖',v:r.totals.pages},{n:'歷史核對個體',v:r.totals.reviewedRoster},{n:'帳面數量差異',v:r.totals.rosterDelta},{n:'影像待複核',v:r.totals.reviewPairs}].map(x=><div className="audit-metric" key={x.n}><span>{x.n}</span><strong>{x.v}</strong></div>)}</div>
  <div className="table-wrap"><table className="scan-table"><thead><tr><th>帳號</th><th>已保存截圖</th><th>歷史庫存</th><th>數量差異</th><th>普通款式差異</th><th>影像待複核</th></tr></thead><tbody>{IDS.map(id=>{const a=r.accounts[id];return <tr key={id}><td>{labels[id]}</td><td>{a.capturedPages}/{a.expectedPages}</td><td>{a.reviewedRoster}</td><td>{a.rosterDelta>0?'+':''}{a.rosterDelta}</td><td>{a.variantDifferenceCount??'未核對'}</td><td>{a.diagnostics.review}</td></tr>})}</tbody></table></div>
  <div className="scan-diagnostics"><span>疑似停留同一畫面 <b>{r.totals.likelySameViews}</b></span><span>可能重疊 <b>{r.totals.likelyOverlaps}</b></span><span>完全相同檔案 <b>{r.totals.exactDuplicates}</b></span></div>
  <p className="footnote">影像結果僅用於安排複核，不會自動刪除任何截圖或判定個體重複。個體身分、友好度及花苗需實機或人工證據確認。</p>
  </>}
 </section>
 <RecognitionReview manager={manager} archiveId={r?.id}/>
 <RefinementReview manager={manager} archiveId={r?.id}/>
 <OrdinaryReferenceReview manager={manager} archiveId={r?.id}/>
 <DexFilterReview manager={manager} archiveId={r?.id}/>
 <DexScanReplayReview manager={manager} archiveId={r?.id}/>
 <DexNavigationReview manager={manager} archiveId={r?.id}/>
 </>
}
