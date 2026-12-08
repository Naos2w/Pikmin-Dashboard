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
 </>
}
