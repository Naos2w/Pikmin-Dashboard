import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createNeonStore} from '../server/neon-store.mjs';
import {mutateScan} from '../server/scan-coordination.mjs';
import {uploadAudit} from '../server/audit-upload.mjs';
import {project} from '../server/records.mjs';
import {demo} from './fixtures/demo.mjs';

const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const source=(data=demo,ledger={version:1,events:[]})=>({snapshots_text:JSON.stringify(data),operations_text:JSON.stringify(ledger),revision:ledger.events.length});
function fixture(data=demo){
 let row=source(data),before,pendingRead,failCommit=false;
 const calls=[];
 const client={async query(sql,args){
   const entry={sql,args};calls.push(entry);
   if(sql==='BEGIN'){before={...row};return {}}
   if(sql==='ROLLBACK'){if(before)row=before;before=null;return {}}
   if(sql==='COMMIT'){if(failCommit)throw Error('simulated commit failure');before=null;return {}}
   if(sql.startsWith('SELECT')){
     assert.match(sql,/CASE WHEN \$1::text IS NOT NULL AND encode\(sha256\(convert_to\(snapshots_text,'UTF8'\)\),'hex'\)=\$1 THEN NULL ELSE snapshots_text END AS snapshots_text/);
     assert.match(sql,/CASE WHEN \$2::text IS NOT NULL AND encode\(sha256\(convert_to\(operations_text,'UTF8'\)\),'hex'\)=\$2 THEN NULL ELSE operations_text END AS operations_text/);
     const result={...row,snapshots_text:args[0]===hash(row.snapshots_text)?null:row.snapshots_text,operations_text:args[1]===hash(row.operations_text)?null:row.operations_text};
     entry.result=result;
     entry.bytes=Buffer.byteLength(result.snapshots_text??'')+Buffer.byteLength(result.operations_text??'');
     const wait=pendingRead;pendingRead=null;
     if(wait)await wait;
     return {rows:[result]}
   }
   if(sql.startsWith('UPDATE')){
     if(sql.includes('SET snapshots_text=$1')){
       assert.match(sql,/WHERE singleton=true AND revision=\$2$/);
       assert.equal(args[1],row.revision);row={...row,snapshots_text:args[0]};return {rowCount:1}
     }
     assert.equal(sql.includes('WHERE singleton=true AND revision=$3'),true);
     assert.equal(args[2],row.revision);
     row={...row,operations_text:args[0],revision:args[1]};
     return {rowCount:1};
   }
   throw Error(sql);
 },release(){}};
 const pool={query:client.query,connect:async()=>client};
 return {pool,calls,readCalls:()=>calls.filter(c=>c.sql.startsWith('SELECT')),getRow:()=>row,setRow:x=>{row=x},delayNextRead:p=>{pendingRead=p},setCommitFailure:x=>{failCommit=x}};
}
const request=s=>({requestId:randomUUID(),baseKey:s.baseKey,revision:s.revision,action:{account:'main',kind:'release',candidate:0,marked:true}});
test('cold read returns full bytes, warm refresh sends no snapshot or ledger bytes and preserves state',async()=>{
 const db=fixture(),store=createNeonStore(db.pool);
 const initial=await store.state(),again=await store.state();
 assert.deepEqual(again,initial);
 assert.deepEqual(db.readCalls()[0].args,[null,null]);
 assert.equal(db.readCalls()[0].bytes,Buffer.byteLength(db.getRow().snapshots_text)+Buffer.byteLength(db.getRow().operations_text));
 assert.equal(db.readCalls()[1].bytes,0);
 assert.deepEqual(db.readCalls()[1].args,[hash(db.getRow().snapshots_text),hash(db.getRow().operations_text)]);
 assert.equal(db.calls.filter(c=>c.sql.startsWith('UPDATE')).length,0);
 // No global cache between store instances, cold starts and different pools.
 await createNeonStore(db.pool).state();assert.ok(db.readCalls().at(-1).bytes>0);
});
test('snapshot and ledger independently invalidate at the same revision (unicode and whitespace included)',async()=>{
 const db=fixture(),store=createNeonStore(db.pool),initial=await store.state();
 const d=structuredClone(demo);d.lastAttempt.detail='新的盤點備註 🌱';
 db.setRow({...db.getRow(),snapshots_text:JSON.stringify(d,null,2)});
 const s=await store.state();
 assert.equal(s.revision,initial.revision);assert.equal(s.baseKey,initial.baseKey);
 assert.equal(s.data.lastAttempt.detail,d.lastAttempt.detail);
 assert.equal(db.readCalls().at(-1).result.operations_text,null);
 assert.equal(db.readCalls().at(-1).result.snapshots_text,db.getRow().snapshots_text);
 db.setRow({...db.getRow(),operations_text:JSON.stringify({version:1,events:[],dailyStrategySnapshot:null})});
 await store.state();
 assert.equal(db.readCalls().at(-1).result.snapshots_text,null);
 assert.equal(db.readCalls().at(-1).result.operations_text,db.getRow().operations_text);
 await store.state();assert.equal(db.readCalls().at(-1).bytes,0);
});
test('locked action reuses validated bytes, updates cache after commit, never skips revision check or replays a duplicate',async()=>{
 const db=fixture(),store=createNeonStore(db.pool),before=await store.state(),body=request(before);
 const first=await store.action(body);
 assert.equal(first.revision,1);assert.equal(first.current.accounts.main.total,before.current.accounts.main.total-1);
 assert.equal(db.readCalls().at(-1).bytes,0);assert.match(db.readCalls().at(-1).sql,/FOR UPDATE$/);
 assert.equal(db.calls.filter(c=>c.sql.startsWith('UPDATE')).length,1);
 assert.equal((await store.state()).revision,1);assert.equal(db.readCalls().at(-1).bytes,0);
 assert.equal((await store.action(body)).revision,1);
 assert.equal(db.calls.filter(c=>c.sql.startsWith('UPDATE')).length,1);
 await assert.rejects(store.action({...body,requestId:randomUUID()}),e=>e.status===409);
 assert.equal(db.calls.at(-1).sql,'ROLLBACK');
});
test('external writer invalidates only changed ledger; stale action rolls back without writing',async()=>{
 const db=fixture(),a=createNeonStore(db.pool),b=createNeonStore(db.pool);
 const old=await a.state();await b.action(request(old));
 const fresh=await a.state();assert.equal(fresh.revision,1);
 assert.equal(db.readCalls().at(-1).result.snapshots_text,null);
 assert.notEqual(db.readCalls().at(-1).result.operations_text,null);
 await assert.rejects(a.action(request(old)),e=>e.status===409);
 assert.equal(db.calls.filter(c=>c.sql.startsWith('UPDATE')).length,1);
});
test('failed COMMIT cannot publish new ledger to cache; retry checks the actual locked row',async()=>{
 const db=fixture(),store=createNeonStore(db.pool),before=await store.state(),body=request(before);
 db.setCommitFailure(true);await assert.rejects(store.action(body),/simulated commit failure/);
 db.setCommitFailure(false);
 assert.equal((await store.state()).revision,0);
 assert.equal(db.readCalls().at(-1).bytes,0);
 assert.equal((await store.action(body)).revision,1);
 assert.equal((await store.state()).revision,1);
});
test('in-flight read resolves NULL from its own immutable hints, not another request cache',async()=>{
 const db=fixture(),store=createNeonStore(db.pool),before=await store.state();
 let resume;db.delayNextRead(new Promise(r=>{resume=r}));
 const older=store.state(); // SQL has already captured the old row, but has not returned it.
 const d=structuredClone(demo);d.lastAttempt.detail='new baseline metadata';
 db.setRow(source(d));const newer=await store.state();assert.equal(newer.data.lastAttempt.detail,'new baseline metadata');
 resume();assert.deepEqual(await older,before);
 assert.equal((await store.state()).data.lastAttempt.detail,'new baseline metadata');
});
test('unexpected NULL cache miss or mismatched revision fails closed',async()=>{
 const store=createNeonStore({query:async()=>({rows:[{snapshots_text:null,operations_text:null,revision:0}]})});
 await assert.rejects(store.state(),/Cloud cache miss/);
 const db=fixture();db.setRow({...db.getRow(),revision:99});
 await assert.rejects(createNeonStore(db.pool).state(),/Invalid cloud state/);
});
test('two scan heartbeats in one new pool: first cold, second cache hit; locks and lease ownership remain enforced',async()=>{
 const db=fixture(),s=project(demo,[]),common={host:'PC1',jobId:'cache-scan-job-001',token:'a'.repeat(64)};
 await mutateScan(db.pool,{...common,kind:'claim',consent:true,mode:'full',baseKey:s.baseKey,revision:s.revision},{apply:true});
 const capturePool={...db.pool}; // simulate a separate capture process
 const first=await mutateScan(capturePool,{...common,kind:'heartbeat'},{apply:true});
 assert.ok(db.readCalls().at(-1).bytes>0);assert.equal(first.lease.tokenHash,undefined);
 const second=await mutateScan(capturePool,{...common,kind:'heartbeat'},{apply:true});
 assert.equal(db.readCalls().at(-1).bytes,0);assert.match(db.readCalls().at(-1).sql,/FOR UPDATE$/);
 assert.equal(second.lease.baseKey,s.baseKey);
 const writes=db.calls.filter(c=>c.sql.startsWith('UPDATE')).length;
 await assert.rejects(mutateScan(capturePool,{...common,host:'PC2',kind:'heartbeat'},{apply:true}),e=>e.status===409);
 assert.equal(db.calls.filter(c=>c.sql.startsWith('UPDATE')).length,writes);
 assert.deepEqual(JSON.parse(db.getRow().snapshots_text).snapshots,demo.snapshots);
 assert.deepEqual(JSON.parse(db.getRow().operations_text).events,[]);
});
test('audit dry-run then apply in one pool reuses bytes but remains revision checked',async()=>{
 const db=fixture(),before=project(demo,[]);
 const snapshot={...structuredClone(demo.snapshots[0]),date:'2025-01-02',at:'2025-01-02T10:00:00+08:00'};
 const body={baseKey:before.baseKey,revision:before.revision,snapshot};
 const initial=db.getRow().snapshots_text;
 await uploadAudit(db.pool,body);
 assert.equal(db.calls.at(-1).sql,'ROLLBACK');assert.equal(db.getRow().snapshots_text,initial);
 const result=await uploadAudit(db.pool,body,{apply:true});
 assert.equal(db.readCalls().at(-1).bytes,0);assert.match(db.readCalls().at(-1).sql,/FOR UPDATE$/);
 assert.equal(result.current.at,snapshot.at);assert.equal(JSON.parse(db.getRow().snapshots_text).snapshots.length,2);
 await assert.rejects(uploadAudit(db.pool,body,{apply:true}),e=>e.status===409);
 assert.equal(db.calls.filter(c=>c.sql.startsWith('UPDATE')).length,1);
});
