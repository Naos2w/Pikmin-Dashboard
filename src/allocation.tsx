import React,{useState} from 'react';
import {COLOR_NAMES,COLOR_SWATCHES,ordinaryTargets,combatTargets,phaseLabels,policy,classify,total,type DecorPhase,type DecorAccount} from './allocation-model';
import './allocation.css';
import {SpeciesIcon} from './visual-icons';

type ID='main'|'c1'|'c2';
const ACC=[{id:'main',name:'主帳號'},{id:'c1',name:'C1'},{id:'c2',name:'C2'}] as const;
const groupNames={ordinary:'一般常駐',former:'舊活動及限定',current:'當期活動',unknown:'尚未分類',reserve:'剩餘空間'};
type Group=keyof typeof groupNames;
type Segment={kind:Group;n:number;caption?:string};
function Stack({segments,capacity,label}:{segments:Segment[];capacity:number;label:string}){
 const width=Math.max(1,capacity,total(segments.map(x=>x.n)));
 return <div className="decor-stack" role="img" aria-label={label+'：'+segments.filter(s=>s.n>0).map(s=>groupNames[s.kind]+' '+(s.caption??s.n)).join('，')}>{segments.filter(s=>s.n>0).map(s=><div className={'decor-segment '+s.kind} style={{width:100*s.n/width+'%'}} key={s.kind} title={groupNames[s.kind]+' '+(s.caption??s.n)}>{s.n/width>=0.09&&<span>{s.caption??s.n}</span>}</div>)}</div>;
}
function Legend({unknown=false}:{unknown?:boolean}){return <div className="decor-legend">{(['ordinary','former','current',...(unknown?['unknown']:[]),'reserve'] as Group[]).map(k=><span key={k}><i className={'decor-key '+k}/>{groupNames[k]}</span>)}</div>}
function Color({i}:{i:number}){return <span className="color-name"><SpeciesIcon speciesIndex={i}/>{COLOR_NAMES[i]}</span>}
function value(n:number|null,exact=true){return n===null?'待盤點':exact?String(n):n>0?'≥ '+n:'待盤點'}
export function DecorOverview({accounts,capacity,allowVerified=true}:{accounts:Record<ID,DecorAccount>;capacity:number;allowVerified?:boolean}){
 const [phase,setPhase]=useState<DecorPhase>('transition');
 const [account,setAccount]=useState<ID>('main');
 const p=policy(phase,capacity);
 const a=accounts[account],c=classify(a,allowVerified);
 return <section className="panel decor-panel">
  <div className="decor-heading"><div><h2>既有八色配置目標</h2><p>一般常駐、過期活動、當期活動分開管理</p></div><div className="decor-switch" aria-label="配置階段">{(['transition','longTerm'] as DecorPhase[]).map(k=><button key={k} aria-pressed={phase===k} className={phase===k?'active':''} onClick={()=>setPhase(k)}>{phaseLabels[k]}</button>)}</div></div>
  <div className="decor-targets">{([['ordinary',p.ordinary],['former',p.former],['current',p.current],['reserve',p.reserve]] as [Group,number][]).map(([k,n])=><div className="decor-target" key={k}><span><i className={'decor-key '+k}/>{k==='reserve'?'預留容量':groupNames[k]}</span><strong>{n}<small>{k==='reserve'?' 格':' 隻'}</small></strong></div>)}</div>
  <Stack capacity={capacity} label={phaseLabels[phase]+'目標配置'} segments={[{kind:'ordinary',n:p.ordinary},{kind:'former',n:p.former},{kind:'current',n:p.current},{kind:'reserve',n:p.reserve}]}/>
  <div className="decor-summary"><span>活動總量目標 <b>{p.activity} 隻</b></span><span>常駐數量（一般＋舊活動）<b>250 隻</b></span></div>
  {p.over>0&&<p className="notice">此配置超過帳號容量 {p.over} 格。</p>}
  <div className="decor-divider"/>
  <h3>三帳號目前配置</h3>
  <p className="decor-desc">含最近盤點後已儲存的手動操作；未核實的飾品不視為零，也不推估成一般款。</p>
  <div className="decor-account-list">{ACC.map(x=>{
    const item=accounts[x.id],q=classify(item,allowVerified),free=Math.max(0,capacity-item.total);
    const g=q.ordinary?total(q.ordinary):null,o=q.former?total(q.former):null,k=q.current?total(q.current):null;
    const seg:Segment[]=[{kind:'ordinary',n:g??0},{kind:'former',n:o??0},{kind:'current',n:k??0,caption:!q.exact&&k?'≥'+k:undefined},{kind:'unknown',n:q.unknown},{kind:'reserve',n:free}];
    return <div className="decor-account-row" key={x.id}><div className="decor-account-header"><button className={'decor-account-button '+(account===x.id?'selected':'')} onClick={()=>setAccount(x.id)} aria-pressed={account===x.id}>{x.name}</button><span>{item.total}/{capacity} · 剩餘 {free} 格</span></div>
     <Stack label={x.name+'目前分類'} capacity={capacity} segments={seg}/>
     <div className="decor-account-values"><span>一般 <b>{value(g)}</b></span><span>舊活動 <b>{value(o)}</b></span><span>當期 <b>{value(k,q.exact)}</b></span>{!q.exact&&<span>待分類 <b>{q.unknown}</b></span>}</div>
    </div>})}</div>
  <Legend unknown={ACC.some(x=>!classify(accounts[x.id],allowVerified).exact)}/>
  <div className="decor-divider"/>
  <div className="decor-heading small-heading"><div><h3>八色飾品分布・{ACC.find(x=>x.id===account)!.name}</h3><p>一般款目標依所選階段變更，常駐合計目標不變。</p></div><div className="decor-switch" aria-label="飾品分布帳號">{ACC.map(x=><button key={x.id} aria-pressed={account===x.id} className={account===x.id?'active':''} onClick={()=>setAccount(x.id)}>{x.name}</button>)}</div></div>
  <div className="table-wrap"><table className="decor-table"><thead><tr><th>種類</th><th>一般目標</th><th>一般款<br/>含無飾品</th><th>舊活動及限定</th><th>當期活動</th><th>總數</th><th>一般缺額</th></tr></thead><tbody>{COLOR_NAMES.map((name,i)=>{
    const ordinary=c.ordinary?.[i]??null,former=c.former?.[i]??null,current=c.current?.[i]??null,count=c.counts?.[i]??null,goal=ordinaryTargets[phase][i],gap=ordinary===null?null:Math.max(0,goal-ordinary);
    return <tr key={name}><td><Color i={i}/></td><td>{goal}</td><td>{value(ordinary)}</td><td>{value(former)}</td><td>{value(current,c.exact)}</td><td>{count??'—'}</td><td className={gap!==null&&gap>0?'negative':''}>{gap===null?'待盤點':gap}</td></tr>})}</tbody><tfoot><tr><td>合計</td><td>{p.ordinary}</td><td>{value(c.ordinary?total(c.ordinary):null)}</td><td>{value(c.former?total(c.former):null)}</td><td>{value(c.current?total(c.current):null,c.exact)}</td><td>{a.total}</td><td>{c.ordinary?total(c.ordinary.map((n,i)=>Math.max(0,ordinaryTargets[phase][i]-n))):'待盤點'}</td></tr></tfoot></table></div>
  {c.counts&&<div className="decor-color-chart" aria-label="各種類庫存與常駐目標">{COLOR_NAMES.map((name,i)=>{
    const count=c.counts![i],g=c.ordinary?.[i]??0,o=c.former?.[i]??0,k=c.current?.[i]??0,u=c.unclassified?.[i]??0;
    const max=Math.max(...c.counts!,...combatTargets,1);
    return <div className="decor-color-row" key={name}><Color i={i}/><div className="decor-color-bar"><Stack label={name} capacity={max} segments={[{kind:'ordinary',n:g},{kind:'former',n:o},{kind:'current',n:k},{kind:'unknown',n:u}]}/><span className="decor-goal-tick" style={{left:100*combatTargets[i]/max+'%'}} title={'常駐合計目標 '+combatTargets[i]}/></div><b>{count}</b><span className="decor-color-goal">目標 {combatTargets[i]}</span></div>})}</div>}
  {c.exact&&a.decorSeries&&<><div className="decor-divider"/><h3>飾品系列分色</h3><p className="decor-desc">歷史快照中的活動系列分類；以該次盤點時間為準。</p><div className="table-wrap"><table><thead><tr><th>系列</th>{COLOR_NAMES.map(n=><th key={n}>{n}</th>)}<th>合計</th></tr></thead><tbody>{Object.entries(a.decorSeries).map(([k,v])=><tr key={k}><td>{({ordinary:'一般款（含無飾品）',otherLimited:'其他限定',halloween:'萬聖節',moonSausage:'中秋月餅、香腸',anniv3:'三週年杯子蛋糕',anniv4:'四週年禮盒',anniv5:'五週年玩具珠寶',snack:'五週年零食',handbell:'手搖鈴',ornament2025:'2025 裝飾',ornamentBall:'裝飾球'} as Record<string,string>)[k]??k}</td>{v.map((n,i)=><td key={i}>{n}</td>)}<td><b>{total(v)}</b></td></tr>)}</tbody></table></div></>}
  {c.exact&&a.heartsTotals&&<><div className="decor-divider"/><h3>愛心盤點（截圖辨識）</h3><div className="table-wrap"><table><thead><tr><th>分類</th><th>可辨識金心</th><th>滿紅心</th><th>未滿紅心</th><th>待核對</th></tr></thead><tbody>{(['ordinary','former','current'] as const).map(k=>{const h=a.heartsTotals![k];return <tr key={k}><td>{groupNames[k]}</td><td>{h.visibleGold+h.fullGoldClear}</td><td>{h.fullRedClear}</td><td>{h.belowFullRedClear}</td><td>{h.uncertain}</td></tr>})}</tbody></table></div><p className="footnote">金心欄為保守辨識數，不代表滿四金心；模糊個體須個別確認。放生後愛心細項須重新盤點。</p></>}
  <p className="footnote">{c.exact?'分類為已核實的飾品分色盤點；一般款友好度與是否已取得飾品仍需另行核對。':'目前只掌握總數與部分當期活動款，灰色代表尚未分類的個體，≥ 是已辨識下限；不能據此判斷一般款真正缺額。'} 長期數量目標供配置參考，不以硬性配額強制淘汰高愛心舊活動款。</p>
 </section>
}
