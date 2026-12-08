import React, {useState} from 'react';

export type AccountId='main'|'c1'|'c2';
export type SeedType='normal'|'gold'|'large';
export type RecordAction=
 | {account:AccountId;kind:'release';candidate:number;marked:boolean}
 | {account:AccountId;kind:'ordinaryRelease';auditId:string;candidateId:string;confirmed:true}
 | {account:AccountId;kind:'collect'|'plant';seedType:SeedType;color?:number}
 | {account:AccountId;kind:'hatch';seedType:SeedType;color:number;source:'stored'|'planted';currentEvent:boolean}
 | {account:AccountId;kind:'undo';targetId:string};
export type RecordEntry={id:string;account:AccountId;kind:string;at:string;summary:string;archived:boolean;undone:boolean};
export type SyncState<D,S>={baseKey:string;revision:number;data:D;current:S;marks:Record<AccountId,number[]>;latestUndo:Record<AccountId,string|null>;history:RecordEntry[];activeIds:string[];ordinaryRelease?:unknown};
export type ManualSeedling={stored:number[];planted:number[];gold:number;large:number;plantedGold?:number;plantedLarge?:number};
export const COLOR_LABELS=['紅色','黃色','藍色','紫色','白色','羽翅','岩石','冰凍'];
const ACCOUNT_LABELS={main:'主帳號',c1:'C1',c2:'C2'};
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
export const recordTime=(s:string)=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(s));
export function ManualForm({account,seeds,total,capacity,seedCapacity,disabled,onRecord}:{account:AccountId;seeds?:ManualSeedling;total:number;capacity:number;seedCapacity:number;disabled:boolean;onRecord:(a:RecordAction)=>void}){
 const [kind,setKind]=useState<'collect'|'plant'|'hatch'>('hatch');
 const [seedType,setSeedType]=useState<SeedType>('normal');
 const [color,setColor]=useState(2);
 const [source,setSource]=useState<'stored'|'planted'>('planted');
 const [currentEvent,setCurrentEvent]=useState(false);
 const used=seeds?sum(seeds.stored)+seeds.gold+seeds.large:0;
 const isPlanted=kind==='hatch'&&source==='planted';
 const available=!seeds?0:kind==='collect'?seedCapacity-used:seedType==='normal'?(isPlanted?seeds.planted[color]:seeds.stored[color]):seedType==='gold'?(isPlanted?seeds.plantedGold??0:seeds.gold):(isPlanted?seeds.plantedLarge??0:seeds.large);
 const blocked=disabled||!seeds||available<=0||(kind==='hatch'&&total>=capacity);
 const label=kind==='collect'?'記錄已取得':kind==='plant'?'記錄已種植':'記錄已孵化';
 return <form className="record-form" onSubmit={e=>{e.preventDefault();if(blocked)return;onRecord(kind==='hatch'?{account,kind,seedType,color,source,currentEvent}:{account,kind,seedType,color});}}>
  <div className="record-fields">
   <label>操作<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="hatch">已孵化／拔起</option><option value="plant">已種植</option><option value="collect">已取得花苗</option></select></label>
   <label>花苗<select value={seedType} onChange={e=>setSeedType(e.target.value as SeedType)}><option value="normal">普通花苗</option><option value="gold">金色花苗</option><option value="large">大花苗</option></select></label>
   {(seedType==='normal'||kind==='hatch')&&<label>{kind==='hatch'?'孵化出的種類':'花苗種類'}<select value={color} onChange={e=>setColor(Number(e.target.value))}>{COLOR_LABELS.map((c,i)=><option key={i} value={i}>{c}</option>)}</select></label>}
   {kind==='hatch'&&<label>花苗來源<select value={source} onChange={e=>setSource(e.target.value as typeof source)}><option value="planted">已種植的花苗</option><option value="stored">已取得（未記錄種植）</option></select></label>}
  </div>
  {kind==='hatch'&&<label className="record-toggle"><input type="checkbox" checked={currentEvent} onChange={e=>setCurrentEvent(e.target.checked)}/>孵化出當期活動皮克敏</label>}
  <div className="record-actions"><span className="footnote">{kind==='collect'?'花苗剩餘空間':isPlanted?'該來源已種植':'該來源未種植'}：{seeds?available:'—'}{kind==='hatch'&&total>=capacity?'；皮克敏容量已滿，請先記錄放生。':''}</span><button className="primary-action" disabled={blocked}>{label} 1 株</button></div>
 </form>;
}
export function RecordHistory({entries}:{entries:RecordEntry[]}){
 return entries.length?<div className="record-history">{entries.map(e=><div className="record-row" key={e.id}><div><strong>{ACCOUNT_LABELS[e.account]} · {e.summary}</strong><p>{recordTime(e.at)}{e.archived?' · 舊快照紀錄（不再套用）':''}{e.undone?' · 已復原':''}</p></div></div>)}</div>:<p className="footnote">尚無手動操作紀錄。</p>;
}
