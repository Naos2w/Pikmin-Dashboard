import React, {useState} from 'react';
import {CATALOG,CATEGORIES} from './decor-catalog.mjs';
import {SPECIES,SPECIES_LABEL,categoryLabel,seriesLabel} from './ordinary-audit-model';

export type AccountId='main'|'c1'|'c2';
export type SeedType='normal'|'gold'|'large';
export type RecordPrefill={kind:'collect'|'plant'|'hatch'|'seedIdentify';seedType?:SeedType;color?:number;seedId?:string;source?:'stored'|'planted';category?:string};
export type SeedDetailInput={category:string;series?:string|null;note?:string;knownColor?:number|null};
export type DecorResult={status:'unknown'|'unadorned'}|{status:'decorated';category:string;series:string};
export type SeedItem={id:string;seedType:SeedType;color:number|null;stage:'stored'|'planted'|'hatched';detail:SeedDetailInput;recordedAt:string;hatchedColor?:number;hatchedAt?:string;currentEvent?:boolean;result?:DecorResult};
export type RecordAction=
 | {account:AccountId;kind:'release';candidate:number;marked:boolean}
 | {account:AccountId;kind:'ordinaryRelease';auditId:string;candidateId:string;confirmed:true}
 | {account:AccountId;kind:'collect';seedType:SeedType;color?:number;seedDetail?:SeedDetailInput}
 | {account:AccountId;kind:'plant';seedType:SeedType;color?:number;seedId?:string}
 | {account:AccountId;kind:'hatch';seedType:SeedType;color:number;source:'stored'|'planted';currentEvent:boolean;seedId?:string;decorResult?:DecorResult}
 | {account:AccountId;kind:'seedIdentify';seedType:SeedType;color?:number;stage:'stored'|'planted';seedDetail:SeedDetailInput}
 | {account:AccountId;kind:'seedDecorated';seedId:string;confirmed:true;category:string;series:string}
 | {account:AccountId;kind:'undo';targetId:string};
export type RecordEntry={id:string;account:AccountId;kind:string;at:string;summary:string;archived:boolean;undone:boolean};
export type SmartChange={id:string;kind:string;color?:number;seedId?:string;decorResult?:DecorResult;currentEvent?:boolean;hatchRecordId?:string};
export type SyncState<D,S>={baseKey:string;revision:number;data:D;current:S;marks:Record<AccountId,number[]>;latestUndo:Record<AccountId,string|null>;history:RecordEntry[];activeIds:string[];ordinaryRelease?:unknown;seedDetails?:Record<AccountId,SeedItem[]>;smartChanges?:Record<AccountId,SmartChange[]>};
export type ManualSeedling={stored:number[];planted:number[];gold:number;large:number;plantedGold?:number;plantedLarge?:number};
export const COLOR_LABELS=['紅色','黃色','藍色','紫色','白色','羽翅','岩石','冰凍'];
const ACCOUNT_LABELS={main:'主帳號',c1:'C1',c2:'C2'};
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
export const recordTime=(s:string)=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(s));
export const seedTypeLabel=(type:SeedType)=>({normal:'普通',gold:'金色',large:'大花苗'}[type]);
export const seedCategoryLabel=(category:string)=>category==='event'?'活動限定':category==='other'?'其他已知來源':CATEGORIES.find(c=>c.id===category)?.name??categoryLabel(category);
export const seedSeriesLabel=(category:string,series?:string|null)=>!series?'款式未定':CATALOG.find(c=>c.category===category&&c.series===series)?.name??seriesLabel(series);
export const seedColorLabel=(item:SeedItem)=>item.detail.knownColor==null?'顏色未定':COLOR_LABELS[item.detail.knownColor];
export function seedTitle(item:SeedItem){return [seedCategoryLabel(item.detail.category),seedSeriesLabel(item.detail.category,item.detail.series),seedColorLabel(item),item.detail.note].filter(Boolean).join('・')}
const bucket=(seeds:ManualSeedling|undefined,type:SeedType,color:number,stage:'stored'|'planted')=>!seeds?0:type==='normal'?seeds[stage][color]:type==='gold'?(stage==='planted'?seeds.plantedGold??0:seeds.gold):(stage==='planted'?seeds.plantedLarge??0:seeds.large);
const ordinaryChoices=(category:string,color:number|null)=>Array.from(new Map(CATALOG.filter(c=>c.category===category&&c.kind!=='rare'&&(color===null||c.species===SPECIES[color])).map(c=>[c.series,c])).values());
export function ManualForm({account,seeds,total,capacity,seedCapacity,disabled,onRecord,items=[],prefill}:{account:AccountId;seeds?:ManualSeedling;total:number;capacity:number;seedCapacity:number;disabled:boolean;onRecord:(a:RecordAction)=>void;items?:SeedItem[];prefill?:RecordPrefill}){
 const [kind,setKind]=useState<'collect'|'plant'|'hatch'|'seedIdentify'>(prefill?.kind??'hatch');
 const [seedType,setSeedType]=useState<SeedType>(prefill?.seedType??'normal');
 const [color,setColor]=useState(prefill?.color??2);
 const [source,setSource]=useState<'stored'|'planted'>(prefill?.source??'planted');
 const [seedId,setSeedId]=useState(prefill?.seedId??'');
 const [category,setCategory]=useState(prefill?.category??'');
 const [series,setSeries]=useState('');
 const [note,setNote]=useState('');
 const [known,setKnown]=useState(-1);
 const [currentEvent,setCurrentEvent]=useState(false);
 const [result,setResult]=useState<'unknown'|'unadorned'|'decorated'>('unknown');
 const [actualCategory,setActualCategory]=useState('');
 const [actualSeries,setActualSeries]=useState('');
 const [confirmed,setConfirmed]=useState(false);
 const [unknownHatchColor,setUnknownHatchColor]=useState(prefill?.kind==='hatch'&&prefill.seedType!=='normal'&&prefill.color===undefined);
 const identify=kind==='seedIdentify',collect=kind==='collect',hatch=kind==='hatch',plant=kind==='plant',detailMode=collect||identify;
 const stage=plant?'stored':source;
 const used=seeds?sum(seeds.stored)+seeds.gold+seeds.large:0;
 const inBucket=items.filter(p=>p.seedType===seedType&&p.stage===stage&&(seedType!=='normal'||p.color===color));
 const unknown=Math.max(0,bucket(seeds,seedType,color,stage)-inBucket.length);
 const selectable=inBucket.filter(p=>!hatch||p.detail.knownColor==null||p.detail.knownColor===color);
 const selected=selectable.find(p=>p.id===seedId);
 const available=!seeds?0:collect?seedCapacity-used:identify?unknown:selected?1:unknown;
 const choices=ordinaryChoices(category,seedType==='normal'?color:known<0?null:known);
 const actualChoices=ordinaryChoices(actualCategory,color);
 const detailValid=category!==''&&(category!=='event'||series.trim().length>0)&&(category!=='other'||note.trim().length>0||series.trim().length>0)&&(!series||category==='event'||category==='other'||choices.some(x=>x.series===series));
 const actualValid=!hatch||currentEvent||result!=='decorated'||actualChoices.some(x=>x.series===actualSeries);
 const sourceConflict=hatch&&!!selected&&((currentEvent&&CATEGORIES.some(c=>c.id===selected.detail.category))||(!currentEvent&&result==='decorated'&&((CATEGORIES.some(c=>c.id===selected.detail.category)&&selected.detail.category!==actualCategory)||selected.detail.category==='event')));
 const blocked=disabled||!confirmed||(hatch&&unknownHatchColor)||!seeds||available<=0||(hatch&&total>=capacity)||(identify&&!detailValid)||(collect&&!!category&&!detailValid)||!actualValid||sourceConflict;
 const detail:SeedDetailInput={category,series:series.trim()||null,note,knownColor:seedType==='normal'?color:known<0?null:known};
 const label=collect?'記錄已取得':plant?'記錄已種植':identify?'儲存來源辨識':'記錄已孵化';
 function resetSelection(){setSeedId('');setSeries('');setActualSeries('')}
 function submit(){
  if(blocked)return;
  if(identify)onRecord({account,kind,seedType,color,stage:source,seedDetail:detail});
  else if(collect)onRecord({account,kind,seedType,color,...(category?{seedDetail:detail}:{})});
  else if(plant)onRecord({account,kind,seedType,color,...(selected?{seedId:selected.id}:{})});
  else onRecord({account,kind:'hatch',seedType,color,source,currentEvent,...(selected?{seedId:selected.id}:{}),...(!currentEvent?{decorResult:result==='decorated'?{status:result,category:actualCategory,series:actualSeries}:{status:result}}:{})});
  setSeedId('');setConfirmed(false);
 }
 return <form className="record-form" onChange={e=>{if((e.target as HTMLElement).id!=='confirm-game-action')setConfirmed(false)}} onSubmit={e=>{e.preventDefault();submit();}}>
  <div className="record-fields">
   <label>操作<select value={kind} onChange={e=>{setKind(e.target.value as typeof kind);resetSelection()}}><option value="hatch">已孵化／拔起</option><option value="plant">已種植</option><option value="collect">已取得花苗</option><option value="seedIdentify">辨識現有花苗來源</option></select></label>
   <label>花苗<select value={seedType} onChange={e=>{setSeedType(e.target.value as SeedType);resetSelection()}}><option value="normal">普通花苗</option><option value="gold">金色花苗</option><option value="large">大花苗</option></select></label>
   {(seedType==='normal'||hatch)&&<label>{hatch?'孵化出的種類':'花苗種類'}<select value={hatch&&unknownHatchColor?-1:color} onChange={e=>{const n=Number(e.target.value);setUnknownHatchColor(n<0);if(n>=0)setColor(n);resetSelection()}}>{hatch&&unknownHatchColor&&<option value={-1}>請確認實際孵化顏色</option>}{COLOR_LABELS.map((c,i)=><option key={i} value={i}>{c}</option>)}</select></label>}
   {(hatch||identify)&&<label>花苗所在狀態<select value={source} onChange={e=>{setSource(e.target.value as typeof source);setSeedId('')}}><option value="planted">已種植</option><option value="stored">尚未種植</option></select></label>}
  </div>
  {detailMode&&<div className="seed-detail-fields">
   <p className="footnote">{identify?'辨識現有花苗只新增來源標籤，不增加任何庫存。':'可記錄來源分類；無法確定款式時保留未定。'}</p>
   <div className="record-fields">
    <label>來源分類<select value={category} onChange={e=>{setCategory(e.target.value);setSeries('')}}><option value="">未知／未辨識</option>{CATEGORIES.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}<option value="event">活動限定</option><option value="other">其他來源</option></select></label>
    {category&&seedType!=='normal'&&<label>已知顏色<select value={known} onChange={e=>{setKnown(Number(e.target.value));setSeries('')}}><option value={-1}>隨機／未知</option>{COLOR_LABELS.map((c,i)=><option key={i} value={i}>{c}</option>)}</select></label>}
    {category&&((category==='event'||category==='other')?<label>系列（遊戲顯示）<input maxLength={80} value={series} onChange={e=>setSeries(e.target.value)} placeholder="例如：手搖鈴"/></label>:<label>已確認款式（選填）<select value={series} onChange={e=>setSeries(e.target.value)}><option value="">未定／隨機款式</option>{choices.map(c=><option key={c.series} value={c.series}>{c.name}</option>)}</select></label>)}
    {category&&<label>來源備註（選填）<input value={note} maxLength={120} onChange={e=>setNote(e.target.value)} placeholder="例如：遊戲顯示的地點或系列"/></label>}
   </div>
  </div>}
  {(plant||hatch)&&inBucket.length>0&&<div className="seed-detail-fields"><label className="seed-detail-select">指定已辨識花苗<select value={selected?.id??''} onChange={e=>setSeedId(e.target.value)}><option value="">未辨識來源（{unknown} 株）</option>{selectable.map(p=><option key={p.id} value={p.id}>{seedTitle(p)} · {recordTime(p.recordedAt)}</option>)}</select></label><p className="footnote">同一株花苗會隨種植和孵化移動；不能同時當成未辨識花苗扣除。</p></div>}
  {hatch&&<><label className="record-toggle"><input type="checkbox" checked={currentEvent} onChange={e=>setCurrentEvent(e.target.checked)}/>孵化出當期活動皮克敏</label>{!currentEvent&&<div className="seed-detail-fields"><div className="record-fields"><label>實際孵化結果<select value={result} onChange={e=>setResult(e.target.value as typeof result)}><option value="unknown">尚未核對（不猜測飾品）</option><option value="unadorned">已確認尚未佩戴飾品</option><option value="decorated">已確認普通飾品</option></select></label>{result==='decorated'&&<><label>實際飾品分類<select value={actualCategory} onChange={e=>{setActualCategory(e.target.value);setActualSeries('')}}><option value="">選擇分類</option>{CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>實際佩戴款式<select value={actualSeries} onChange={e=>setActualSeries(e.target.value)}><option value="">選擇已確認款式</option>{actualChoices.map(c=><option key={c.series} value={c.series}>{c.name}</option>)}</select></label></>}</div><p className="footnote">只有已在遊戲確認的實際款式才增加收藏；花苗來源本身不代表已取得飾品。</p></div>}</>}
  {sourceConflict&&<p className="notice">實際結果與已辨識的來源衝突，請先核對。</p>}
  <label className="record-toggle"><input id="confirm-game-action" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>我已在遊戲完成這項操作，確認資料正確。</label>
  <div className="record-actions"><span className="footnote">{collect?'花苗剩餘空間':identify?'尚未辨識的對應花苗':'可登記的對應花苗'}：{seeds?available:'—'}{hatch&&total>=capacity?'；皮克敏容量已滿，請先記錄放生。':''}</span><button className="primary-action" disabled={blocked}>{label}{identify?'':' 1 株'}</button></div>
 </form>;
}
export function RecordHistory({entries}:{entries:RecordEntry[]}){
 return entries.length?<div className="record-history">{entries.map(e=><div className="record-row" key={e.id}><div><strong>{ACCOUNT_LABELS[e.account]} · {e.summary}</strong><p>{recordTime(e.at)}{e.archived?' · 舊快照紀錄（不再套用）':''}{e.undone?' · 已復原':''}</p></div></div>)}</div>:<p className="footnote">尚無手動操作紀錄。</p>;
}
