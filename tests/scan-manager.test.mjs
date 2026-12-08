import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project} from '../server/records.mjs';
import {ACCOUNT_IDS,scanBaseline,createScan,recordPage,buildArchivedReport,assertArchivedReport,planScan} from '../server/scan-core.mjs';
import {scanTransition,mutateScan} from '../server/scan-coordination.mjs';
import {capturePage,foregroundMatches,validScreenshot} from '../scripts/scan-capture.mjs';
const time='2026-12-08T09:00:00Z',tok='a'.repeat(64),other='b'.repeat(64);
const fixture=()=>{const d=structuredClone(demo),s=project(d,[]),baseline=scanBaseline(s);return {d,s,baseline}};
function setup(){
 const {d,s,baseline}=fixture(),job=createScan({id:'job-example-01',mode:'full',source:'archived',baseline,createdAt:time,expectedPages:{main:2,c1:2,c2:2}});
 const census={schema:'ordinary-decor-census-v1',observedThrough:time,accounts:{}};
 const diag={schema:'roster-image-diagnostics-v1',accounts:{}};
 for(const id of ACCOUNT_IDS){
  const n=baseline.accounts[id].total;
  census.accounts[id]={rosterTotal:n,ordinaryDecorated:1,distinctHeld:1,duplicates:0,variants:[{category:'roadside',series:'coin',species:'red',count:1}]};
  const digest='1'.repeat(64);recordPage(job,id,{index:0,bytes:200,sha256:digest});recordPage(job,id,{index:1,bytes:200,sha256:digest});
  diag.accounts[id]={pages:[{page:0,sha256:digest,comparison:{status:'first'}},{page:1,sha256:digest,comparison:{status:'exact_duplicate',matchesPage:0}}]};
 }
 return {d,s,baseline,job,census,diag};
}
test('archived checkpoints are contiguous, replayable and reject evidence replacement',()=>{
 const {baseline}=fixture(),j=createScan({id:'job-checkpoint-1',mode:'full',source:'archived',baseline,createdAt:time,expectedPages:{main:3,c1:1,c2:1}});
 const p={index:0,bytes:123,sha256:'a'.repeat(64)};recordPage(j,'main',p);recordPage(j,'main',p);
 assert.equal(j.accounts.main.pages.length,1);
 assert.throws(()=>recordPage(j,'main',{...p,sha256:'b'.repeat(64)}));
 assert.throws(()=>recordPage(j,'main',{...p,index:2}));
 const copy=JSON.parse(JSON.stringify(j));recordPage(copy,'main',{...p,index:1});assert.equal(copy.accounts.main.pages.length,2);
});
test('archive report validates evidence counts and never implies automatic recognition or inventory changes',()=>{
 const {job,census,diag}=setup(),r=buildArchivedReport(job,census,diag,time);
 assert.equal(r.totals.pages,6);assert.equal(r.totals.exactDuplicates,3);assert.equal(r.totals.rosterDelta,0);
 assert.equal(r.inventoryApplied,false);assert.equal(r.automaticRecognition,false);assertArchivedReport(r);
 const x=structuredClone(diag);x.accounts.main.pages[1].sha256='2'.repeat(64);assert.throws(()=>buildArchivedReport(job,census,x,time));
 const y=structuredClone(census);y.accounts.main.ordinaryDecorated=2;assert.throws(()=>buildArchivedReport(job,y,diag,time));
});
test('offline publication preserves snapshots and events, is idempotent and rejects conflicting IDs',()=>{
 const {d,job,census,diag}=setup(),r=buildArchivedReport(job,census,diag,time);
 const n=scanTransition(d,[],{kind:'publishArchived',report:r},time);
 assert.deepEqual(n.data.snapshots,d.snapshots);assert.deepEqual(n.data.lastAttempt,d.lastAttempt);assert.equal(project(n.data,[]).revision,0);
 assert.equal(scanTransition(n.data,[],{kind:'publishArchived',report:r},time).changed,false);
 assert.throws(()=>scanTransition(n.data,[],{kind:'publishArchived',report:{...r,finishedAt:'2026-12-08T09:01:00Z'}},time));
 assert.throws(()=>scanTransition(d,[],{kind:'publishArchived',report:{...r,baseKey:r.baseKey.slice(0,-1)+'x'}},time));
});
test('central lease enforces approval, host ownership, expiry and revision',()=>{
 const {d,s}=fixture(),claim={kind:'claim',host:'PC1',jobId:'live-example-01',token:tok,consent:true,mode:'full',baseKey:s.baseKey,revision:s.revision};
 assert.throws(()=>scanTransition(d,[],{...claim,consent:false},time),e=>e.status===403);
 const n=scanTransition(d,[],claim,time);
 assert.equal(n.manager.lease.host,'PC1');assert.notEqual(n.manager.lease.tokenHash,tok);
 assert.equal(project(n.data,[]).data.scanManager.lease.tokenHash,undefined);
 assert.throws(()=>scanTransition(n.data,[],{...claim,host:'PC2',token:other},time));
 assert.throws(()=>scanTransition(n.data,[],{kind:'heartbeat',host:'PC2',jobId:claim.jobId,token:other},time));
 const h=scanTransition(n.data,[],{kind:'heartbeat',host:'PC1',jobId:claim.jobId,token:tok},'2026-12-08T09:01:00Z');
 assert.ok(h.manager.lease.expiresAt>n.manager.lease.expiresAt);
 const m=scanTransition(h.data,[],{...claim,host:'PC2',token:other},'2026-12-08T09:07:00Z');assert.equal(m.manager.lease.host,'PC2');
 const q=scanTransition(m.data,[],{kind:'release',host:'PC2',jobId:claim.jobId,token:other},'2026-12-08T09:07:01Z');assert.equal(q.manager.lease,null);
 assert.throws(()=>scanTransition(d,[],{...claim,revision:1},time));
});
test('cloud dry-run rolls back and only report metadata is written on explicit apply',async()=>{
 const {d,job,census,diag}=setup(),report=buildArchivedReport(job,census,diag,time);
 const statements=[],row={snapshots_text:JSON.stringify(d),operations_text:JSON.stringify({version:1,events:[]}),revision:0};
 let persisted;
 const pool={connect:async()=>({query:async(sql,args)=>{statements.push(sql);if(sql.startsWith('SELECT'))return {rows:[row]};if(sql.startsWith('UPDATE')){persisted=JSON.parse(args[0]);return {rowCount:1}}return {}},release(){}})};
 await mutateScan(pool,{kind:'publishArchived',report});assert.equal(persisted,undefined);assert.equal(statements.at(-1),'ROLLBACK');
 await mutateScan(pool,{kind:'publishArchived',report},{apply:true});assert.equal(statements.at(-1),'COMMIT');assert.deepEqual(persisted.snapshots,d.snapshots);assert.equal(persisted.scanManager.offlineValidation.report.id,report.id);
});
test('planner separates quick, incremental and full; unknown changes require review',()=>{
 const {baseline}=fixture(),current=structuredClone(baseline);current.accounts.main.counts[0]++;current.accounts.main.total++;
 const events=[{account:'main',kind:'hatch',currentEvent:false}];
 assert.equal(planScan('quick',baseline,current,events).accounts.main.scanScope,'summary');
 const p=planScan('incremental',baseline,current,events);assert.equal(p.accounts.main.requiredReview,true);assert.equal(p.accounts.main.ledgerDelta,1);assert.deepEqual(p.accounts.main.changedColors,['red']);
 assert.equal(planScan('full',baseline,current,events).accounts.main.scanScope,'all_roster');
});
test('capture fails closed without consent/lease, rejects incorrect foreground and malformed image',async()=>{
 let calls=0;const run=()=>{calls++;throw Error('must not call ADB')};
 await assert.rejects(capturePage({consent:false},{run}),/approval/);
 await assert.rejects(capturePage({consent:true,host:'PC1',account:'main',endpoint:'192.168.0.10:12345',adb:'adb',jobFolder:'x'},{run}),/lease/);
 assert.equal(calls,0);
 assert.equal(foregroundMatches('mCurrentFocus=Window{123 u0 com.nianticlabs.pikmin/activity}','com.nianticlabs.pikmin'),true);
 assert.equal(foregroundMatches('mCurrentFocus=Window{123 u0 com.mi.android.globallauncher/activity}','com.nianticlabs.pikmin'),false);
 assert.equal(validScreenshot(Buffer.from('not a png')),false);
});
