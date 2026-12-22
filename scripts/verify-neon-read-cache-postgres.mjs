// Optional local PostgreSQL integration check; no DATABASE_URL, no Neon.
// Install @electric-sql/pglite into a temporary directory (not this project)
// and pass that directory via PIKMIN_PGLITE_DIR. For reproducibility, use 0.6.1.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {createNeonStore} from '../server/neon-store.mjs';
import {mutateScan} from '../server/scan-coordination.mjs';
import {uploadAudit} from '../server/audit-upload.mjs';
import {demo} from '../tests/fixtures/demo.mjs';

if(!process.env.PIKMIN_PGLITE_DIR)throw Error('Set PIKMIN_PGLITE_DIR to the temporary PGlite install directory');
const req=createRequire(resolve(process.env.PIKMIN_PGLITE_DIR,'package.json'));
const {PGlite}=await import(pathToFileURL(req.resolve('@electric-sql/pglite')));
const db=new PGlite();
try{
 await db.exec(readFileSync(new URL('../server/neon-schema.sql',import.meta.url),'utf8'));
 await db.query('INSERT INTO public.pikmin_dashboard_state (snapshots_text,operations_text,revision) VALUES ($1,$2,0)',[JSON.stringify(demo),JSON.stringify({version:1,events:[]})]);
 const log=[],query=async(sql,args)=>{
  const r=await db.query(sql,args??[]);
  if(sql.startsWith('SELECT'))log.push({bytes:r.rows.reduce((n,x)=>n+Buffer.byteLength(x.snapshots_text??'')+Buffer.byteLength(x.operations_text??''),0),locked:sql.endsWith('FOR UPDATE')});
  return {rows:r.rows,rowCount:r.affectedRows??r.rows.length};
 };
 const client={query,release(){}},pool={query,connect:async()=>client},store=createNeonStore(pool);
 const before=await store.state();assert.ok(log.at(-1).bytes>0);
 assert.deepEqual(await store.state(),before);assert.equal(log.at(-1).bytes,0);
 const body={requestId:'postgres-offline-001',baseKey:before.baseKey,revision:before.revision,action:{account:'main',kind:'release',candidate:0,marked:true}};
 const after=await store.action(body);assert.equal(after.revision,1);assert.equal(log.at(-1).bytes,0);assert.equal(log.at(-1).locked,true);
 assert.equal((await store.action(body)).revision,1);await assert.rejects(store.action({...body,requestId:'postgres-stale-001'}),e=>e.status===409);
 const row=(await db.query('SELECT revision, operations_text FROM public.pikmin_dashboard_state')).rows[0];assert.equal(Number(row.revision),1);
 const data=structuredClone(demo);data.lastAttempt.detail='測試外部更新 🌱';
 await db.query('UPDATE public.pikmin_dashboard_state SET snapshots_text=$1 WHERE singleton=true',[JSON.stringify(data,null,2)]);
 const refreshed=await store.state();assert.equal(refreshed.data.lastAttempt.detail,data.lastAttempt.detail);assert.equal(refreshed.revision,1);assert.ok(log.at(-1).bytes>0);
 await store.state();assert.equal(log.at(-1).bytes,0);
 const common={host:'PC1',jobId:'pg-cache-job-001',token:'a'.repeat(64)};
 await mutateScan(pool,{...common,kind:'claim',consent:true,mode:'full',baseKey:refreshed.baseKey,revision:refreshed.revision},{apply:true});
 const capturePool={...pool};await mutateScan(capturePool,{...common,kind:'heartbeat'},{apply:true});assert.ok(log.at(-1).bytes>0);
 await mutateScan(capturePool,{...common,kind:'heartbeat'},{apply:true});assert.equal(log.at(-1).bytes,0);
 await mutateScan(capturePool,{...common,kind:'release'},{apply:true});assert.equal(log.at(-1).bytes,0);
 const current=await store.state(),snapshot={...structuredClone(demo.snapshots[0]),date:'2025-01-02',at:'2025-01-02T10:00:00+08:00'};
 const audit={baseKey:current.baseKey,revision:current.revision,snapshot};
 await uploadAudit(pool,audit);await uploadAudit(pool,audit,{apply:true});assert.equal(log.at(-1).bytes,0);assert.equal((await store.state()).current.at,snapshot.at);
 console.log(JSON.stringify({engine:(await db.query('SELECT version()')).rows[0].version,realSqlValidated:true,checks:['cold/warm','FOR UPDATE','idempotent/stale action','external same-revision snapshot','scan lease','audit dry-run/apply'],reads:log}));
}finally{await db.close()}
