import {project,transact} from './records.mjs';
import {readSnapshot,saveSnapshot} from './daily-snapshot.mjs';

const table='public.pikmin_dashboard_state';
const conflict=message=>Object.assign(new Error(message),{status:409});
function unpack(row){
  if(!row)throw Object.assign(new Error('雲端尚未匯入盤點資料。'),{status:503});
  const data=JSON.parse(row.snapshots_text);
  const ledger=JSON.parse(row.operations_text);
  if(ledger.version!==1||!Array.isArray(ledger.events)||Number(row.revision)!==ledger.events.length)throw new Error('Invalid cloud state');
  return {data,ledger};
}
export function createNeonStore(pool){
  const readSql='SELECT snapshots_text, operations_text, revision FROM '+table+' WHERE singleton=true';
  return {
    async state(){
      const {rows}=await pool.query(readSql);
      const {data,ledger}=unpack(rows[0]),now=new Date().toISOString();
      const saved=readSnapshot(data,ledger,now);
      const state=project(data,ledger.events,now,saved?.plan);
      return {...state,...(state.dailyPlan?{strategySnapshot:{source:saved&&state.dailyPlan===saved.plan?'saved':'computed',generatedAt:saved&&state.dailyPlan===saved.plan?saved.generatedAt:now}}:{})};
    },
    async action(body){
      const client=await pool.connect();
      try{
        await client.query('BEGIN');
        // Read/lock the latest revision before replaying; concurrent writers cannot silently overwrite it.
        const {rows}=await client.query(readSql+' FOR UPDATE');
        const {data,ledger}=unpack(rows[0]),now=new Date().toISOString();
        // Never trust a stored recommendation to authorize an action. Replay
        // the current inventory and validate each candidate in the batch.
        const next=transact(data,ledger.events,body,now);
        let saved;
        if(next.events!==ledger.events){
          const updated=saveSnapshot(data,{...ledger,events:next.events},next.state.dailyPlan,now);
          saved=updated.dailyStrategySnapshot;
          const r=await client.query('UPDATE '+table+' SET operations_text=$1, revision=$2, updated_at=now() WHERE singleton=true AND revision=$3',
            [JSON.stringify(updated),next.events.length,ledger.events.length]);
          if(r.rowCount!==1)throw conflict('資料已被更新，請重新整理。');
        }
        await client.query('COMMIT');
        return {...next.state,...(next.state.dailyPlan?{strategySnapshot:{source:saved?'saved':'computed',generatedAt:saved?.generatedAt??now}}:{})};
      }catch(e){try{await client.query('ROLLBACK')}catch{}throw e}
      finally{client.release()}
    }
  }
}

