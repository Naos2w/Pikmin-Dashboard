// Connector-friendly daily strategy preparation. Never connects to Neon.
// The original, complete source hash and cached plan provide an independent
// equivalence proof before a compact projection may produce a write.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {project} from '../server/records.mjs';
import {withActivityCatalogVersion} from '../src/activity-series.mjs';
import {summarizePlan,DECOR_PROJECTION_VERSION} from '../server/daily-snapshot.mjs';
const accounts=['main','c1','c2'];
const maxBytes=700000;
const assert=(ok,reason)=>{if(!ok)throw Error(reason)};
const validHash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const validKey=x=>typeof x==='string'&&/^.+:[0-9a-f]{16}$/.test(x);
const timestamp=x=>{assert(typeof x==='string'&&Number.isFinite(Date.parse(x)),'Invalid compact timestamp');return Date.parse(x)};
const order=(a,b)=>Buffer.byteLength(a)-Buffer.byteLength(b)||Buffer.compare(Buffer.from(a),Buffer.from(b));
// PostgreSQL jsonb orders keys by UTF-8 byte length, then byte value.
// Compare semantic full-plan content, not incidental object insertion order.
export function canonical(v){
 if(v===null||typeof v!=='object')return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(x=>canonical(x??null)).join(',')+']';
 return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort(order).map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
export const planHash=plan=>createHash('sha256').update(canonical(plan)).digest('hex');
function decode(p){
 assert(p.root?.schemaVersion===1&&p.latest&&p.smart?.schema==='smart-inventory-v1'&&p.census?.schema==='full-decor-dashboard-v1','Incomplete compact baseline');
 const latestAt=timestamp(p.latest.at??p.latest.date),previousAt=p.previous_at==null?null:timestamp(p.previous_at);
 assert(previousAt===null||previousAt<=latestAt,'Snapshot order invalid');
 const groups=new Map(),keymap=new WeakMap();
 const historical=at=>{
  const date=new Date(timestamp(at)).toISOString();
  if(!groups.has(date))groups.set(date,{at:date,fullCensus:{accounts:Object.fromEntries(accounts.map(id=>[id,{families:[],eventVariants:[]}]))}});
  return groups.get(date);
 };
 assert(p.history===null||Array.isArray(p.history),'Missing history');
 for(const h of p.history??[]){
  assert(Array.isArray(h)&&h.length===6,'Invalid history row');
  const [id,kind,category,series,species,at]=h;
  assert(accounts.includes(id)&&['families','eventVariants'].includes(kind)&&[category,series,species].every(x=>typeof x==='string')&&previousAt!==null&&timestamp(at)<=previousAt,'Invalid historic decor');
  historical(at).fullCensus.accounts[id][kind].push({category,series,species,[kind==='families'?'ordinary':'count']:1});
 }
 if(previousAt!==null){assert(validKey(p.prevKey),'Missing previous base identity');keymap.set(historical(p.previous_at),p.prevKey)}
 assert(!p.latest.carryForward||previousAt!==null,'Missing carry-forward baseline');
 const old=[...groups.values()].sort((a,b)=>timestamp(a.at)-timestamp(b.at));
 const latest={...p.latest,fullCensus:p.census,smartManagement:{schema:p.smart.schema,accounts:{}}};
 keymap.set(latest,p.baseKey);
 for(const id of accounts){
  const v=p.smart.accounts?.[id];
  assert(v?.data&&Array.isArray(v.keys)&&new Set(v.keys).size===v.keys.length&&v.keys.every(k=>typeof k==='string')&&Array.isArray(v.rows)&&v.rows.length&&p.census.accounts?.[id],'Invalid packed roster');
  latest.smartManagement.accounts[id]={...v.data,roster:v.rows.map(r=>{
   assert(Array.isArray(r)&&r.length===2,'Invalid packed row');
   const [mask,values]=r;
   assert(typeof mask==='string'&&/^[01]+$/.test(mask)&&mask.length===v.keys.length&&Array.isArray(values)&&values.length===mask.length,'Invalid packed mask');
   return Object.fromEntries(v.keys.flatMap((k,i)=>mask[i]==='1'?[[k,values[i]]]:[]));
  })};
 }
 const keyFor=s=>{assert(keymap.has(s),'Unverified snapshot identity');return keymap.get(s)};
 return {data:{...p.root,snapshots:[...old,latest]},keyFor};
}
export function prepareCompact(row,now=new Date().toISOString()){
 const revision=Number(row?.revision),p=row?.payload,c=p?.cache;
 assert(Number.isSafeInteger(revision)&&revision>=0&&/^\d+$/.test(String(row?.row_version)),'Invalid compact row version');
 assert(Number.isSafeInteger(Number(row?.bytes))&&Number(row.bytes)>0&&Number(row.bytes)<=maxBytes&&p,'Compact payload missing or too large');
 assert(p.ledgerVersion===1&&Array.isArray(p.events)&&p.events.length===revision,'Invalid compact ledger');
 assert(c?.schema==='daily-strategy-snapshot-v1'&&validHash(p.sourceHash)&&p.sourceHash===c.sourceHash&&validKey(p.baseKey)&&p.baseKey===c.baseKey&&Number(c.planRevision)===revision&&validHash(p.planHash),'Source/cache proof missing or stale; do not write');
 assert(timestamp(now)>=timestamp(c.generatedAt),'Clock predates verified cache');
 assert(Array.isArray(c.history)&&c.history.length>0,'Missing cache history');
 const {data,keyFor}=decode(p);
 // A prior v1 snapshot may predate the approved gold-group tier. Prove it
 // using either exact current semantics or exact previous semantics, never invent the hash.
 const matchesCache=plan=>plan&&plan.date===c.date&&accounts.every(id=>plan.accounts[id]?.available)&&planHash(plan)===p.planHash;
 assert(c.decorProjectionVersion==null||[2,3,4,5].includes(c.decorProjectionVersion)||c.decorProjectionVersion===DECOR_PROJECTION_VERSION,'Unknown decor projection version');
 const legacyDecor=c.decorProjectionVersion==null;
 const proof=withActivityCatalogVersion(c.decorProjectionVersion,()=>{
  const old=project(data,p.events,c.generatedAt,null,keyFor,{legacyDecor}).dailyPlan;
  return matchesCache(old)||matchesCache(project(data,p.events,c.generatedAt,null,keyFor,{goldReviewEnabled:false,legacyDecor}).dailyPlan);
 });
 assert(proof,'Compact full-plan equivalence failed; do not write');
 const plan=project(data,p.events,now,null,keyFor).dailyPlan;
 assert(plan&&plan.baseKey===p.baseKey&&plan.revision===revision&&accounts.every(id=>plan.accounts[id]?.available),'Compact current strategy unavailable');
 const summary=summarizePlan(plan);
 if(planHash(plan)===p.planHash&&c.decorProjectionVersion===DECOR_PROJECTION_VERSION)return {status:'unchanged',date:plan.date,revision,generatedAt:c.generatedAt,summary,bytes:Number(row.bytes)};
 const generatedAt=new Date(now).toISOString(),entry={date:plan.date,generatedAt,revision,accounts:summary};
 const history=[...c.history.filter(x=>x.date!==entry.date),entry].sort((a,b)=>a.date.localeCompare(b.date)).slice(-14);
 const snapshot={schema:c.schema,decorProjectionVersion:DECOR_PROJECTION_VERSION,sourceHash:p.sourceHash,generatedAt,plan,history};
 const json=JSON.stringify(snapshot);
 let tag='$pikmin_compact$';while(json.includes(tag))tag=tag.slice(0,-1)+'x$';
 // Replace only the daily strategy value. json_each/json_object_agg (not
 // jsonb) preserve the original events' JSON key order and all metadata.
 // xmin and revision make the proof and write one optimistic CAS.
 const sql="UPDATE public.pikmin_dashboard_state SET operations_text=(SELECT json_object_agg(k,CASE WHEN k='dailyStrategySnapshot' THEN "+tag+json+tag+"::json ELSE v END)::text FROM json_each(operations_text::json) AS ledger(k,v)) WHERE singleton=true AND revision="+revision+" AND xmin::text='"+row.row_version+"' RETURNING revision";
 return {status:'ready',date:plan.date,revision,generatedAt,summary,bytes:Number(row.bytes),sql};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 const row=JSON.parse(readFileSync(0,'utf8'));
 console.log(JSON.stringify(prepareCompact(row,process.argv[2]??new Date().toISOString())));
}

