import {createNeonReader,cacheEntry} from './neon-read-cache.mjs';
import {project,transact} from './records.mjs';
import {readSnapshot,saveSnapshot} from './daily-snapshot.mjs';

const table='public.pikmin_dashboard_state';
const conflict=message=>Object.assign(new Error(message),{status:409});
export function createNeonStore(pool){
  const {read,remember}=createNeonReader();
  return {
    async state(){
      const {data,ledger}=await read(pool),now=new Date().toISOString();
      const saved=readSnapshot(data,ledger,now);
      const state=project(data,ledger.events,now,saved?.plan);
      return {...state,...(state.dailyPlan?{strategySnapshot:{source:saved&&state.dailyPlan===saved.plan?'saved':'computed',generatedAt:saved&&state.dailyPlan===saved.plan?saved.generatedAt:now}}:{})};
    },
    async action(body){
      const client=await pool.connect();
      try{
        await client.query('BEGIN');
        // Read/lock the latest revision even if the content matches the cache.
        const {data,ledger,snapshot,operations}=await read(client,true),now=new Date().toISOString();
        // Never trust a stored recommendation to authorize an action. Replay
        // the current inventory and validate each candidate in the batch.
        const next=transact(data,ledger.events,body,now);
        let saved,persisted=operations;
        if(next.events!==ledger.events){
          const updated=saveSnapshot(data,{...ledger,events:next.events},next.state.dailyPlan,now);
          saved=updated.dailyStrategySnapshot;
          const text=JSON.stringify(updated);
          const r=await client.query('UPDATE '+table+' SET operations_text=$1, revision=$2, updated_at=now() WHERE singleton=true AND revision=$3',
            [text,next.events.length,ledger.events.length]);
          if(r.rowCount!==1)throw conflict('資料已被更新，請重新整理。');
          persisted=cacheEntry(text);
        }
        await client.query('COMMIT');
        remember(snapshot,persisted);
        return {...next.state,...(next.state.dailyPlan?{strategySnapshot:{source:saved?'saved':'computed',generatedAt:saved?.generatedAt??now}}:{})};
      }catch(e){try{await client.query('ROLLBACK')}catch{}throw e}
      finally{client.release()}
    }
  }
}

