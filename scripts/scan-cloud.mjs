import pg from 'pg';
import {readFileSync} from 'node:fs';
import {mutateScan} from '../server/scan-coordination.mjs';
const args=process.argv.slice(2);
if(!args[0]||!process.env.PIKMIN_AUDIT_DATABASE_URL){console.error('Provide a private request JSON path and PIKMIN_AUDIT_DATABASE_URL; credentials are not printed.');process.exit(1);}
const pool=new pg.Pool({connectionString:process.env.PIKMIN_AUDIT_DATABASE_URL,max:1,connectionTimeoutMillis:15000});
try{const body=JSON.parse(readFileSync(args[0],'utf8').replace(/^\uFEFF/,''));console.log(JSON.stringify(await mutateScan(pool,body,{apply:args.includes('--apply')})));}
catch(e){console.error(e.status?e.message:'Scan cloud operation failed; credentials are not printed.');process.exitCode=1;}finally{await pool.end();}
