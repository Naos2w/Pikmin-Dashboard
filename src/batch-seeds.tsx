import React,{useEffect,useState} from 'react';
import {CATEGORIES} from './decor-catalog.mjs';
import {activeActivitySeries,activitySeries,activitySeriesForLabel} from './activity-series.mjs';
import {COLOR_LABELS,seedCategoryLabel,seedTypeLabel,type AccountId,type SeedItem,type SeedType,type RecordAction,type SingleRecordAction,type RecordPrefill} from './manual';
import {SpeciesIcon,DecorIcon} from './visual-icons';
import './batch-seeds.css';

type Mode='collect'|'plant'|'hatch';
type Props={account:AccountId;items:SeedItem[];stored:number;planted:number;seedCapacity:number;free:number;editable:boolean;prefill?:RecordPrefill;onSubmit:(a:RecordAction)=>Promise<boolean>};
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
const int=(n:number,max:number)=>Math.min(max,Math.max(0,Math.floor(n)||0));
const label=(i:SeedItem)=>i.detail.category==='event'?i.detail.series||'活動系列待核對':seedCategoryLabel(i.detail.category);
function Quantity({label,value,max,onChange,disabled}:{label:string;value:number;max:number;onChange:(n:number)=>void;disabled:boolean}){
 return <div className="batch-quantity"><button type="button" disabled={disabled||value<=0} onClick={()=>onChange(value-1)} aria-label={'減少 '+label}>−</button><input type="number" min={0} max={Math.max(0,max)} aria-label={label+' 數量'} value={value} disabled={disabled} onChange={e=>onChange(int(Number(e.target.value),Math.max(0,max)))}/><button type="button" disabled={disabled||value>=max} aria-label={'增加 '+label} onClick={()=>onChange(value+1)}>＋</button></div>;
}
export function BatchSeedWorkflow({account,items,stored,planted,seedCapacity,free,editable,prefill,onSubmit}:Props){
 const [mode,setMode]=useState<Mode>(prefill?.kind==='plant'?'plant':prefill?.kind==='hatch'?'hatch':'collect');
 const [type,setType]=useState<SeedType>(prefill?.kind==='collect'&&prefill.seedType?prefill.seedType:'gold');
 const [quantities,setQuantities]=useState<Record<string,number>>({});
 const [other,setOther]=useState('');
 const [otherQty,setOtherQty]=useState(0);
 const [ordinaryCategory,setOrdinaryCategory]=useState(prefill?.category??'');
 const [ordinaryColor,setOrdinaryColor]=useState(prefill?.color??-1);
 const [ordinaryQty,setOrdinaryQty]=useState(1);
 const [selected,setSelected]=useState<string[]>(prefill?.seedId?[prefill.seedId]:[]);
 const [colors,setColors]=useState<Record<string,number>>({});
 const [series,setSeries]=useState<Record<string,string>>({});
 const [working,setWorking]=useState(false);
 const active=activeActivitySeries(),space=Math.max(0,seedCapacity-stored),isEvent=type!=='normal';
 const current=items.filter(i=>i.stage===(mode==='hatch'?'planted':'stored')).sort((a,b)=>Date.parse((mode==='hatch'?b.plantedAt:undefined)??b.recordedAt)-Date.parse((mode==='hatch'?a.plantedAt:undefined)??a.recordedAt));
 const chosen=current.filter(i=>selected.includes(i.id));
 const qty=isEvent?sum(active.map(s=>quantities[s.id]??0))+otherQty:ordinaryQty;
 const knownColor=(i:SeedItem)=>i.color??i.detail.knownColor??null;
 const chosenColor=(i:SeedItem)=>knownColor(i)??colors[i.id]??-1;
 const chosenSeries=(i:SeedItem)=>series[i.id]??activitySeriesForLabel(i.detail.series)?.id??'';
 const colorValid=(i:SeedItem)=>{const n=chosenColor(i),s=chosenSeries(i);return n>=0&&n<=7&&(!s||!!activitySeries(s)?.colors.includes(n))};
 const selectedCount=chosen.length;
 const blocked=!editable||working||(mode==='collect'?(qty<=0||qty>space||qty>30||(isEvent?otherQty>0&&!other.trim():!ordinaryCategory||ordinaryColor<0||ordinaryColor>7)):selectedCount===0||selectedCount>30||(mode==='hatch'&&(selectedCount>free||chosen.some(i=>!colorValid(i)))));
 function toggle(id:string){setSelected(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]);}
 function changeMode(m:Mode){setMode(m);setSelected([]);setColors({});setSeries({});}
 function setQty(id:string,n:number){setQuantities(q=>({...q,[id]:n}));}
 // New acquisitions can be selected for planting straight after the response.
 async function submit(){
  if(blocked)return;
  let actions:SingleRecordAction[]=[];
  if(mode==='collect'){
   if(isEvent){
    for(const s of active)for(let i=0;i<(quantities[s.id]??0);i++)actions.push({account,kind:'collect',seedType:type,seedDetail:{category:'event',series:s.label}});
    for(let i=0;i<otherQty;i++)actions.push({account,kind:'collect',seedType:type,seedDetail:{category:'event',series:other.trim()}});
   }else for(let i=0;i<ordinaryQty;i++)actions.push({account,kind:'collect',seedType:'normal',color:ordinaryColor,seedDetail:{category:ordinaryCategory}});
  }else if(mode==='plant'){
   actions=chosen.map(i=>({account,kind:'plant',seedType:i.seedType,...(i.seedType==='normal'?{color:i.color!}:{}),seedId:i.id}));
  }else{
   actions=chosen.map(i=>{
    const e=i.detail.category==='event'?chosenSeries(i):'',c=chosenColor(i);
    return {account,kind:'hatch',seedType:i.seedType,color:c,source:'planted',seedId:i.id,currentEvent:!!e&&active.some(s=>s.id===e),...(e?{eventSeries:e}:{}),...(i.detail.category==='event'?{}:{decorResult:{status:i.seedType==='normal'?'unadorned':'unknown'}})};
   });
  }
  if(!actions.length)return;
  setWorking(true);
  try{
   const ok=await onSubmit({account,kind:'batch',confirmed:true,actions});
   if(ok){setSelected([]);setColors({});setSeries({});if(mode==='collect'){setQuantities({});setOtherQty(0);setOther('');setOrdinaryQty(1);setMode('plant');}else if(mode==='plant')setMode('hatch');}
  }finally{setWorking(false)}
 }
 useEffect(()=>{setSelected(v=>v.filter(id=>items.some(i=>i.id===id&&i.stage===(mode==='hatch'?'planted':'stored'))))},[items,mode]);
 return <section className="batch-seeds" aria-label="批次花苗管理">
  <div className="batch-seeds-head"><div><h3>花苗管理</h3><p>一次登記多株，種植、孵化沿用同一株紀錄。</p></div><span className="batch-space">剩 {space} 格</span></div>
  <div className="batch-tabs" role="group" aria-label="花苗操作">
   <button type="button" aria-pressed={mode==='collect'} disabled={working} onClick={()=>changeMode('collect')}>＋ 取得</button>
   <button type="button" aria-pressed={mode==='plant'} disabled={working} onClick={()=>changeMode('plant')}>未種植 <b>{stored}</b></button>
   <button type="button" aria-pressed={mode==='hatch'} disabled={working} onClick={()=>changeMode('hatch')}>已種植 <b>{planted}</b></button>
  </div>
  {mode==='collect'?<>
   <div className="batch-type-tabs" role="group" aria-label="花苗種類">{(['gold','large','normal'] as const).map(t=><button key={t} type="button" aria-pressed={type===t} disabled={working} onClick={()=>{setType(t);setQuantities({});setOtherQty(0);setOrdinaryQty(1)}}>{seedTypeLabel(t)}{t==='large'?'':'花苗'}</button>)}</div>
   {isEvent?<div className="batch-acquire-list">
    <p className="footnote">{active.length?'當期活動 · 選擇實際取得的系列及數量，不必先選顏色。':'目前無已核實的當期活動系列，請輸入實際系列。'}</p>
    {active.map(s=><div className="batch-acquire-row" key={s.id}><span className="batch-series-icon"><DecorIcon category="event" series={s.id}/></span><div className="batch-seed-copy"><strong>{s.label}</strong><small>{s.colors.length} 種顏色</small></div><Quantity label={s.label} value={quantities[s.id]??0} max={Math.max(0,space-qty+(quantities[s.id]??0))} onChange={n=>setQty(s.id,n)} disabled={!editable||working}/></div>)}
    <div className="batch-acquire-row batch-other-row"><div className="batch-seed-copy"><label>其他活動系列<input aria-label="其他活動系列" value={other} maxLength={80} placeholder="輸入實際系列（如五週年）" onChange={e=>setOther(e.target.value)} disabled={!editable||working}/></label></div><Quantity label="其他活動" value={otherQty} max={Math.max(0,space-qty+otherQty)} onChange={setOtherQty} disabled={!editable||working}/></div>
   </div>:<div className="record-fields batch-normal-fields"><label>來源<select aria-label="普通花苗來源" value={ordinaryCategory} onChange={e=>setOrdinaryCategory(e.target.value)} disabled={!editable||working}><option value="">請選擇來源</option>{CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>顏色<select aria-label="普通花苗顏色" value={ordinaryColor} onChange={e=>setOrdinaryColor(Number(e.target.value))} disabled={!editable||working}><option value={-1}>請選擇顏色</option>{COLOR_LABELS.map((c,n)=><option key={n} value={n}>{c}</option>)}</select></label><Quantity label="普通花苗" value={ordinaryQty} max={space} onChange={setOrdinaryQty} disabled={!editable||working}/></div>}
  </>:<>
   <div className="batch-stage-head"><span>{mode==='plant'?'勾選已在遊戲種植的花苗':'勾選已在遊戲拔起的花苗，確認實際顏色。'} </span><button type="button" className="audit-link" disabled={!editable||working||!selectedCount} onClick={()=>setSelected([])}>清除選取</button></div>
   {mode==='hatch'&&<p className="footnote">剩 {free} 個皮克敏空格。普通花苗以未佩戴飾品登記；已佩戴的特殊結果請使用進階登記。</p>}
   {current.length?current.map(i=>{const checked=selected.includes(i.id),known=knownColor(i),actual=chosenSeries(i),allowed=actual?activitySeries(actual)?.colors??[]:COLOR_LABELS.map((_,n)=>n),knownSeries=activitySeriesForLabel(i.detail.series);return <div key={i.id} className={'batch-seed-row '+(checked?'is-selected':'')}><label className="batch-seed-choice"><input type="checkbox" checked={checked} disabled={!editable||working} aria-label={(mode==='plant'?'已種植 ':'已孵化 ')+label(i)+' '+i.id} onChange={()=>toggle(i.id)}/><span className="batch-series-icon">{known===null?<DecorIcon category={i.detail.category} series={actual}/>:<SpeciesIcon speciesIndex={known}/>}</span><span className="batch-seed-copy"><strong>{label(i)}</strong><small>{seedTypeLabel(i.seedType)} · {known===null?'顏色未定':COLOR_LABELS[known]} · {i.detail.note||i.id.slice(0,12)}</small></span></label>
   {mode==='hatch'&&checked&&<div className="batch-hatch-fields">{i.detail.category==='event'&&<label>實際活動系列<select aria-label={'孵化系列 '+i.id} value={actual} disabled={!editable||working||!!knownSeries} onChange={e=>setSeries(v=>({...v,[i.id]:e.target.value}))}><option value="">其他／尚未核對（不列當期加成）</option>{[...new Map([...active,...(knownSeries?[knownSeries]:[])].map(x=>[x.id,x])).values()].map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>}<label>孵化顏色<select aria-label={'孵化顏色 '+i.id} value={chosenColor(i)} disabled={!editable||working||known!==null} onChange={e=>setColors(v=>({...v,[i.id]:Number(e.target.value)}))}><option value={-1}>確認實際顏色</option>{COLOR_LABELS.map((c,n)=><option key={n} value={n} disabled={!allowed.includes(n)}>{c}</option>)}</select></label></div>}</div>}):<p className="v2-empty">目前沒有已辨識的{mode==='plant'?'未種植':'已種植'}花苗。</p>}
   {current.length<(mode==='plant'?stored:planted)&&<p className="footnote">另有 {(mode==='plant'?stored:planted)-current.length} 株未辨識來源；先以進階登記辨識，避免重複扣除。</p>}
  </>}
  <div className="batch-submit"><div><strong>{mode==='collect'?qty:selectedCount} 株</strong><small>{mode==='collect'?'已取得後同步':mode==='plant'?'已種植後同步':'已拔起後同步'}</small></div><button type="button" className="primary-action" disabled={blocked} onClick={()=>void submit()}>{working?'同步中…':mode==='collect'?'同步取得':mode==='plant'?'同步種植':'同步孵化'}</button></div>
 </section>;
}
