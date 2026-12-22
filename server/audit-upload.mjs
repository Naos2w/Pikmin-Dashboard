import {project} from './records.mjs';
import {createNeonReader,cacheEntry} from './neon-read-cache.mjs';
const assert=(ok,message,status=400)=>{if(!ok)throw Object.assign(new Error(message),{status})};
const eight=a=>Array.isArray(a)&&a.length===8&&a.every(n=>Number.isInteger(n)&&n>=0);
const sum=a=>a.reduce((x,y)=>x+y,0);
export function prepareAudit(data,events,body){
 const before=project(data,events);
 assert(body&&body.baseKey===before.baseKey&&body.revision===before.revision,'盤點期間資料已變更；請重新核對，不可覆蓋雲端紀錄。',409);
 const s=body.snapshot;
 assert(s&&s.level==='inventory'&&typeof s.at==='string'&&Number.isFinite(Date.parse(s.at))&&s.date===s.at.slice(0,10),'盤點日期或類型不正確。');
 assert(Date.parse(s.at)>Date.parse(data.snapshots.at(-1).at||data.snapshots.at(-1).date),'新盤點時間必須晚於上一份快照。',409);
 assert(typeof s.note==='string'&&s.note.length<=4000,'盤點備註不正確。');
 assert(s.accounts&&Object.keys(s.accounts).sort().join(',')==='c1,c2,main','必須包含三個帳號。');
 for(const [id,a] of Object.entries(s.accounts)){
  assert(eight(a.counts)&&sum(a.counts)===a.total&&a.total<=data.capacity,id+' 八色庫存不一致。');
  const m=a.currentEventMinimum;
  assert(!m||eight(m)&&m.every((v,i)=>v<=a.counts[i]),id+' 當期活動數量不一致。');
  const f=a.seedling;
  assert(f&&eight(f.stored)&&eight(f.planted)&&[f.gold,f.large,f.plantedGold??0,f.plantedLarge??0].every(n=>Number.isInteger(n)&&n>=0)&&sum(f.stored)+f.gold+f.large<=data.seedCapacity,id+' 花苗資料不一致。');
  const d=a.decorCounts;
  if(d)assert(['ordinary','former','current'].every(k=>eight(d[k]))&&a.counts.every((n,i)=>n===d.ordinary[i]+d.former[i]+d.current[i]),id+' 飾品分類不一致。');
  assert(Array.isArray(a.releaseCandidates)&&a.releaseCandidates.every(c=>Number.isInteger(c.color)&&c.color>=0&&c.color<8&&typeof c.name==='string'&&c.name.length>0&&typeof c.series==='string'&&typeof c.hearts==='string'),id+' 放生候選不正確。');
 }
 const next={...data,snapshots:[...data.snapshots,structuredClone(s)],lastAttempt:{at:s.at,status:'complete',detail:s.note}};
 return {data:next,state:project(next,events)};
}
const readers=new WeakMap();
export async function uploadAudit(pool,body,{apply=false}={}){
 let reader=readers.get(pool);
 if(!reader){reader=createNeonReader({notFoundMessage:'尚未匯入雲端資料。',invalidLedgerMessage:'雲端紀錄格式不符。',invalidLedgerStatus:409});readers.set(pool,reader)}
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const {data:d,ledger:l,operations}=await reader.read(c,true);
  const next=prepareAudit(d,l.events,body);
  if(apply){
   const text=JSON.stringify(next.data);
   const r=await c.query('UPDATE public.pikmin_dashboard_state SET snapshots_text=$1,updated_at=now() WHERE singleton=true AND revision=$2',[text,body.revision]);
   assert(r.rowCount===1,'雲端資料已變更。',409);
   await c.query('COMMIT');
   reader.remember(cacheEntry(text),operations);
  }else await c.query('ROLLBACK');
  return next.state;
 }catch(e){try{await c.query('ROLLBACK')}catch{}throw e}
 finally{c.release()}
}
