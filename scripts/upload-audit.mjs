import pg from 'pg';
import {readFileSync} from 'node:fs';
import {createNeonStore} from '../server/neon-store.mjs';
import {uploadAudit} from '../server/audit-upload.mjs';

const args=process.argv.slice(2);
if(!process.env.PIKMIN_AUDIT_DATABASE_URL){
 console.error('Missing private PIKMIN_AUDIT_DATABASE_URL');process.exit(1);
}
const pool=new pg.Pool({connectionString:process.env.PIKMIN_AUDIT_DATABASE_URL,max:1,connectionTimeoutMillis:15000});
try{
 const state=args[0]==='--state'?await createNeonStore(pool).state():await uploadAudit(pool,JSON.parse(readFileSync(args[0],'utf8').replace(/^\uFEFF/,'')),{apply:args.includes('--apply')});
 console.log(JSON.stringify({mode:args[0]==='--state'?'state':args.includes('--apply')?'applied':'dry-run',baseKey:state.baseKey,revision:state.revision,at:state.current.at,totals:Object.fromEntries(Object.entries(state.current.accounts).map(([k,a])=>[k,a.total]))}));
}catch(e){console.error(e.status?e.message:'Cloud operation failed; no credentials are printed.');process.exitCode=1}
finally{await pool.end()}
