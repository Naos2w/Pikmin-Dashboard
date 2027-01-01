import React,{useState,useRef,useMemo} from 'react';
import type {SyncState,SingleRecordAction} from './manual';
import type {MutationQueue} from './mutation-queue.mjs';
import {reviewGlobalQueue} from './queue-recovery.mjs';
import {CATALOG,CATEGORIES} from './decor-catalog.mjs';
import {activitySeries} from './activity-series.mjs';

const labels:Record<string,string>={collect:'取得',plant:'種植',hatch:'孵化',seedIdentify:'來源辨識',completeRecommendation:'推薦操作',release:'放生',ordinaryRelease:'放生',inventoryRelease:'放生',decorBatch:'補登飾品',seedDecorated:'培養完成'};
const colors=['紅色','黃色','藍色','紫色','白色','羽翅','岩石','冰凍'];
const types:Record<string,string>={normal:'普通',gold:'金色',large:'大型'};
const stages:Record<string,string>={stored:'未種植',planted:'已種植',hatched:'已孵化',reconciled:'已盤點替代'};
const accounts=[{id:'main',name:'主帳號'},{id:'c1',name:'C1'},{id:'c2',name:'C2'}];
function decorName(category?:string|null,series?:string|null){
 const cat=CATEGORIES.find(x=>x.id===category)?.name;
 const name=CATALOG.find(x=>x.category===category&&x.series===series)?.name;
 return [cat||(!series&&category!=='event'?category:''),name||series].filter(Boolean).join('・');
}
function describe(a:SingleRecordAction,state:SyncState<any,any>){
 const parts=[labels[a.kind]??a.kind];
 if('seedType' in a)parts.push(types[a.seedType]??a.seedType);
 if('color' in a&&a.color!==undefined)parts.push(colors[a.color]??String(a.color));
 if('quantity' in a)parts.push('× '+a.quantity);
 if('seedDetail' in a&&a.seedDetail)parts.push(decorName(a.seedDetail.category,a.seedDetail.series));
 if('eventSeries' in a&&a.eventSeries)parts.push(activitySeries(a.eventSeries)?.label??a.eventSeries);
 if('seedId' in a&&a.seedId&&!('eventSeries' in a)){
  const item=state.seedDetails?.[a.account]?.find(x=>x.id===a.seedId);
  if(item?.detail)parts.push(decorName(item.detail.category,item.detail.series));
 }
 if('recommendationId' in a){
  const match=/^(?:gold-group:|release-group:(?:ordinary|event|verified-event):)([^|]+)\|([^|]+)\|([^|:]+)/.exec(a.recommendationId);
  if(match){
   const col=['red','yellow','blue','purple','white','winged','rock','ice'].indexOf(match[3]);
   parts[0]='推薦放生';parts.push(colors[col]??match[3],decorName(match[1],match[2]));
   if('goldReviewQuantity' in a&&a.goldReviewQuantity)parts.push('× '+a.goldReviewQuantity);
  }else if(a.recommendationId.startsWith('past:'))parts[0]='過往活動皮克敏放生';
 }
 if('keys' in a)parts.push(a.keys.length+' 款');
 if('releaseDetail' in a&&a.releaseDetail)parts.push(decorName(a.releaseDetail.category,a.releaseDetail.series));
 return parts.filter(Boolean).join(' · ');
}
function reason(a:SingleRecordAction,message?:string){
 if(message?.includes('昨日推薦已過期'))return '原推薦已到期，不能當作今日推薦送出。請核對在遊戲實際完成的項目及另一裝置的紀錄。';
 if(message?.includes('指定花苗不在'))return '這株花苗的目前狀態與原本操作不符，可能已在另一台裝置處理。';
 if(message?.includes('雲端已有'))return '雲端已有相同日期及推薦的紀錄，可能重複登記。';
 return message||'';
}
function cloudComparison(a:SingleRecordAction,state:SyncState<any,any>){
 if(!('seedId' in a)||!a.seedId||!['plant','hatch'].includes(a.kind))return null;
 const item=state.seedDetails?.[a.account]?.find(x=>x.id===a.seedId);
 const needed=a.kind==='plant'?'未種植':('source' in a?stages[a.source]:undefined);
 return <div className="recovery-comparison"><div><span>電腦操作需要</span><b>{needed||'指定花苗'}</b></div><div><span>雲端目前</span><b>{item?((stages[item.stage]??item.stage)+' · '+(types[item.seedType]??item.seedType)):'找不到原花苗'}</b></div></div>;
}
export function downloadQueueBackup(data:unknown){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='pikmin-queue-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export const recoveryBackupKey='pikmin-queue-recovery-backup-v1';
export function QueueRecoveryPanel({state,source,busy,online,onApply}:{state:SyncState<any,any>;source:MutationQueue;busy:boolean;online:boolean;onApply:(source:MutationQueue,excluded:number[],requestId:string,converted:number[])=>void}){
 const [decisions,setDecisions]=useState<Record<number,'convert'|'skip'>>({}),[confirmed,setConfirmed]=useState(false);
 const id=useRef(crypto.randomUUID());
 const excluded=Object.keys(decisions).filter(i=>decisions[Number(i)]==='skip').map(Number);
 const converted=Object.keys(decisions).filter(i=>decisions[Number(i)]==='convert').map(Number);
 const original=useMemo(()=>reviewGlobalQueue(state,source,[],id.current),[state,source]);
 const result=Object.keys(decisions).length?reviewGlobalQueue(state,source,excluded,id.current,new Date().toISOString(),converted):original;
 const conflicts=result.rows.filter(r=>r.status==='conflict').length;
 const attention=result.rows.filter(r=>r.status!=='valid'||r.converted||original.rows[r.index]?.status==='conflict');
 const resolved=attention.filter(r=>r.status!=='conflict').length;
 const normal=result.rows.filter(r=>r.status==='valid'&&!attention.some(x=>x.index===r.index));
 function decide(index:number,choice:'convert'|'skip'|null){
  setDecisions(prev=>{const next={...prev};if(choice)next[index]=choice;else delete next[index];return next});setConfirmed(false);
 }
 return <div className="queue-recovery" role="group" aria-label="跨裝置同步核對">
  <div className="recovery-heading"><div><h3>{conflicts?'處理同步衝突':'同步核對完成'}</h3><p>{conflicts?'只需要處理下方有問題的異動；其他資料會自動保留。':'所有衝突已有處理結果，可保留原始備份並完成核對。'}</p></div><button className="recovery-text-button" disabled={busy} onClick={()=>downloadQueueBackup(source)}>匯出原始清單</button></div>
  <div className="recovery-stats" aria-label="核對摘要"><div className="recovery-stat ready"><strong>{result.queue.actions.length}</strong><span>準備同步</span></div><div className={'recovery-stat '+(conflicts?'warning':'ready')}><strong>{conflicts}</strong><span>待處理衝突</span></div><div className="recovery-stat"><strong>{excluded.length}</strong><span>本次略過</span></div></div>
  <p className="recovery-progress" role="status">{conflicts?('還有 '+conflicts+' 筆需要選擇處理方式'):('已處理 '+resolved+' 筆異動')}{resolved>0&&conflicts>0?' · 已處理 '+resolved+' 筆':''}</p>
  {accounts.map(account=>{
   const rows=attention.filter(r=>source.actions[r.index].account===account.id);
   if(!rows.length)return null;
   return <section className="recovery-account" key={account.id}><h4>{account.name}<span>{rows.filter(r=>r.status==='conflict').length} 筆待處理</span></h4><div className="recovery-cards">{rows.map(r=>{
    const a=source.actions[r.index],before=original.rows[r.index],suggestion=r.suggestion||before?.suggestion;
    const done=r.status!=='conflict';
    return <article key={r.index} className={'recovery-card '+(done?'is-resolved':'')} aria-label={describe(a,state)}>
     <div className="recovery-card-title"><strong>{suggestion?describe(suggestion,state):describe(a,state)}</strong><span className={'recovery-chip '+(done?'done':'pending')}>{r.status==='excluded'?'已略過':r.status==='valid'?'已保留':'待處理'}</span></div>
     {!done&&<><p className="recovery-reason">{reason(a,r.message)}</p>{r.message?.includes('指定花苗')&&cloudComparison(a,state)}<p className="recovery-hint">{suggestion?'若確定已在遊戲完成且手機尚未登記，選擇保留並轉為一般操作。':'若手機已登記，請略過本次同步。如確定遊戲已完成但尚未登記，先記下原始款式，略過後以實際操作重新登記；原始紀錄保留在備份。'}</p></>}
     {done?<div className="recovery-card-actions"><span>{r.status==='excluded'?'不加入這次同步（保留備份）':'納入這次同步'}</span>{decisions[r.index]&&<button className="recovery-text-button" disabled={busy} onClick={()=>decide(r.index,null)}>取消處理</button>}</div>:<div className="recovery-card-actions">{suggestion&&!converted.includes(r.index)&&<button className="primary-action" disabled={busy} onClick={()=>decide(r.index,'convert')}>保留為實際操作</button>}<button className="refresh" disabled={busy} onClick={()=>decide(r.index,'skip')}>略過本次同步</button>{converted.includes(r.index)&&<button className="recovery-text-button" disabled={busy} onClick={()=>decide(r.index,null)}>取消轉換</button>}</div>}
     <details className="recovery-technical"><summary>原始操作資訊</summary><p>{'planDate' in a?a.planDate:''} {'recommendationId' in a?a.recommendationId:'seedId' in a?a.seedId:describe(a,state)}</p></details>
    </article>;
   })}</div></section>;
  })}
  {normal.length>0&&<details className="recovery-normal"><summary>查看其他 {normal.length} 筆可同步資料</summary><p className="footnote">若發現手機已登記，也可在這裡略過該筆。</p><ul>{normal.map(r=><li key={r.index}><span>{accounts.find(x=>x.id===source.actions[r.index].account)?.name} · {describe(source.actions[r.index],state)}</span><button className="recovery-text-button" disabled={busy} onClick={()=>decide(r.index,'skip')}>略過</button></li>)}</ul></details>}
  <div className="recovery-footer">
   {!conflicts&&result.queue.actions.length>0&&<label className="queue-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>我已確認保留的異動沒有在手機重複登記。</label>}
   <button className="primary-action recovery-finish" disabled={busy||!online||!confirmed||!result.canApply} onClick={()=>onApply(source,excluded,id.current,converted)}>{conflicts?'尚有 '+conflicts+' 筆待處理':result.queue.actions.length?'完成核對（'+result.queue.actions.length+' 筆）':'沒有可同步資料'}</button>
   <p className="footnote">完成核對只更新本機清單並保留原始備份，不會寫入雲端。之後按「同步全部」一次送出。</p>
  </div>
 </div>;
}
