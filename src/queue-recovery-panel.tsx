import React,{useState,useRef} from 'react';
import type {SyncState,SingleRecordAction} from './manual';
import type {MutationQueue} from './mutation-queue.mjs';
import {reviewGlobalQueue} from './queue-recovery.mjs';

const labels:Record<string,string>={collect:'取得',plant:'種植',hatch:'孵化',seedIdentify:'來源辨識',completeRecommendation:'推薦操作',release:'放生',ordinaryRelease:'放生',inventoryRelease:'放生',decorBatch:'補登飾品',seedDecorated:'培養完成'};
const colors=['紅色','黃色','藍色','紫色','白色','羽翅','岩石','冰凍'];
function describe(a:SingleRecordAction){
 const parts=[a.account==='main'?'主帳號':a.account.toUpperCase(),labels[a.kind]??a.kind];
 if('seedType' in a)parts.push(({normal:'普通',gold:'金色',large:'大型'} as Record<string,string>)[a.seedType]??a.seedType);
 if('color' in a&&a.color!==undefined)parts.push(colors[a.color]??String(a.color));
 if('quantity' in a)parts.push('× '+a.quantity);
 if('seedDetail' in a&&a.seedDetail)parts.push(a.seedDetail.series||a.seedDetail.category);
 if('seedId' in a)parts.push('花苗 '+a.seedId);
 if('recommendationId' in a)parts.push(a.planDate+' · '+a.recommendationId);
 if('keys' in a)parts.push(a.keys.join('、'));
 if('releaseDetail' in a&&a.releaseDetail)parts.push(a.releaseDetail.series||a.releaseDetail.kind);
 return parts.join(' · ');
}
export function downloadQueueBackup(data:unknown){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='pikmin-queue-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export const recoveryBackupKey='pikmin-queue-recovery-backup-v1';
export function QueueRecoveryPanel({state,source,busy,online,onApply}:{state:SyncState<any,any>;source:MutationQueue;busy:boolean;online:boolean;onApply:(source:MutationQueue,excluded:number[],requestId:string,converted:number[])=>void}){
 const [excluded,setExcluded]=useState<number[]>([]),[confirmed,setConfirmed]=useState(false),[converted,setConverted]=useState<number[]>([]);
 const id=useRef(crypto.randomUUID());
 const result=reviewGlobalQueue(state,source,excluded,id.current,new Date().toISOString(),converted);
 const conflicts=result.rows.filter(r=>r.status==='conflict').length;
 return <div className="queue-recovery" role="group" aria-label="跨裝置同步核對">
  <h3>跨裝置同步核對</h3>
  <p className="footnote">桌面清單版本 {source.revision} → 雲端版本 {state.revision}{source.baseKey!==state.baseKey?'（盤點基準已變更）':''}。請對照手機已提交的紀錄與遊戲實際結果；通過驗證不代表未曾於其他裝置登記。</p>
  <p>{result.queue.actions.length} 筆可核對 · {conflicts} 筆衝突 · {excluded.length} 筆選擇排除</p>
  <ol className="queue-recovery-list">{result.rows.map(r=><li key={r.index}><strong>{describe(source.actions[r.index])}</strong><p className="footnote">{r.status==='valid'?(r.converted?'已選擇轉換為實際操作':'可依最新資料驗證'):r.status==='excluded'?'已選擇排除（尚未修改原始清單）':r.message}</p>{r.suggestion&&<label><input type="checkbox" checked={converted.includes(r.index)} disabled={busy||excluded.includes(r.index)} onChange={e=>{setConverted(prev=>e.target.checked?[...prev,r.index]:prev.filter(i=>i!==r.index));setConfirmed(false)}}/> 核對並轉為實際操作：{describe(r.suggestion)}</label>}<label><input type="checkbox" checked={excluded.includes(r.index)} disabled={busy} onChange={e=>{setExcluded(prev=>e.target.checked?[...prev,r.index]:prev.filter(i=>i!==r.index));setConfirmed(false)}}/> 此筆已登記或需另行手動核對，不加入此次同步</label></li>)}</ol>
  <label className="queue-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> 我已核對手機紀錄及實際操作，確認保留的異動沒有重複登記。</label>
  <div className="seed-queue-actions"><button className="refresh" onClick={()=>downloadQueueBackup(source)}>匯出原始清單</button><button className="primary-action" disabled={busy||!online||!confirmed||!result.canApply} onClick={()=>onApply(source,excluded,id.current,converted)}>套用核對結果（{result.queue.actions.length} 筆）</button></div>
  <p className="footnote">套用只更新本機 Queue，原始清單會另外保留備份；仍需按「同步全部」才會寫入雲端。</p>
 </div>;
}
