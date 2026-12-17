// Offline preparation: consume a single read of the singleton row, calculate
// and validate the complete plan, then emit one guarded SQL statement. This
// script never connects to Neon or modifies inventory. The caller reviews the
// result before executing the SQL; on a concurrent change, stop (no retry).
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {project} from '../server/records.mjs';
import {readSnapshot,saveSnapshot,summarizePlan} from '../server/daily-snapshot.mjs';

export const READ_SQL='SELECT snapshots_text, operations_text, revision, xmin::text AS row_version FROM public.pikmin_dashboard_state WHERE singleton=true';
export function prepare(row,now=new Date().toISOString()){
 if(!row||typeof row.snapshots_text!=='string'||typeof row.operations_text!=='string'||!/^\d+$/.test(String(row.row_version)))throw Error('Incomplete source row');
 const data=JSON.parse(row.snapshots_text),ledger=JSON.parse(row.operations_text),revision=Number(row.revision);
 if(ledger.version!==1||!Array.isArray(ledger.events)||!Number.isSafeInteger(revision)||revision!==ledger.events.length)throw Error('Invalid source revision');
 const saved=readSnapshot(data,ledger,now);
 const state=project(data,ledger.events,now,saved?.plan);
 if(!state.dailyPlan)return {status:'unavailable',revision,reason:'盤點基準尚未完整，無推薦策略可同步'};
 const plan=state.dailyPlan,summary=summarizePlan(plan);
 if(Object.values(summary).some(account=>!account.available))return {status:'unavailable',date:plan.date,revision,summary,reason:'至少一個帳號的盤點基準未完整核對；未同步任何策略'};
 if(saved&&state.dailyPlan===saved.plan)return {status:'unchanged',date:plan.date,revision,generatedAt:saved.generatedAt,summary};
 const updated=saveSnapshot(data,ledger,plan,now),json=JSON.stringify(updated);
 // Dollar-quoted literal with a delimiter guaranteed not to occur in data.
 let tag='$pikmin_strategy$';while(json.includes(tag))tag=tag.slice(0,-1)+'x$';
 const sql=`UPDATE public.pikmin_dashboard_state SET operations_text=${tag}${json}${tag}, updated_at=now() WHERE singleton=true AND revision=${revision} AND xmin::text='${row.row_version}' RETURNING revision`;
 return {status:'ready',date:plan.date,revision,generatedAt:updated.dailyStrategySnapshot.generatedAt,summary,sql};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 const row=JSON.parse(readFileSync(0,'utf8'));
 console.log(JSON.stringify(prepare(row,process.argv[2]??new Date().toISOString())));
}
