import {createHash,timingSafeEqual} from 'node:crypto';
import {project} from './records.mjs';
import {createNeonReader,cacheEntry} from './neon-read-cache.mjs';
import {assertArchivedReport,reportHash,MODES} from './scan-core.mjs';
import {validateRecognitionSummary} from './recognition-summary.mjs';
import {validateRefinement} from './recognition-refinement.mjs';
import {validateOrdinaryReference} from './ordinary-reference-summary.mjs';
import {validateDexFilterEvidence} from './dex-filter-summary.mjs';
import {validateDexScanReplay} from './dex-scan-replay-summary.mjs';
import {validateDexNavigation} from './dex-navigation-summary.mjs';
const fail=(m,status=409)=>{throw Object.assign(new Error(m),{status})};
const check=(ok,m,status)=>{if(!ok)fail(m,status)};
const tokenHash=t=>createHash('sha256').update(t).digest('hex');
const validToken=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(x);
const hostOk=x=>['PC1','PC2'].includes(x);
const sameToken=(l,t)=>validToken(t)&&typeof l?.tokenHash==='string'&&/^[a-f0-9]{64}$/.test(l.tokenHash)&&timingSafeEqual(Buffer.from(tokenHash(t),'hex'),Buffer.from(l.tokenHash,'hex'));
const LEASE_MS=5*60*1000;
export function scanTransition(data,events,body,now=new Date().toISOString()){
 const s=project(data,events);
 check(body&&typeof body==='object'&&Number.isFinite(Date.parse(now)),'Invalid scan request',400);
 const manager=structuredClone(data.scanManager??{schema:'scan-manager-v1',lease:null,offlineValidation:null});
 check(manager.schema==='scan-manager-v1','Unknown scan manager schema');
 const l=manager.lease,active=l&&Date.parse(l.expiresAt)>Date.parse(now);
 // Offline reports may refer to old revisions, but must never change a live scan or inventory.
 if(body.kind==='publishArchived'){
  const r=assertArchivedReport(body.report);
  check(r.revision<=s.revision,'Archive references a future revision');
  check(data.snapshots.some(x=>r.baseKey===(x.at||x.date)+':'+createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,16)),'Archive baseline not found');
  const hash=reportHash(r),old=manager.offlineValidation;
  if(old?.report?.id===r.id){check(old.hash===hash,'Report ID conflicts');return {data,manager,changed:false};}
  if(old?.report?.finishedAt)check(Date.parse(r.finishedAt)>=Date.parse(old.report.finishedAt),'Older validation cannot replace newer validation');
  manager.offlineValidation={report:structuredClone(r),hash,publishedAt:now};
 }else if(body.kind==='publishRecognition'){
  const archive=manager.offlineValidation?.report;
  check(archive?.id===body.archiveId,'Recognition archive changed');
  const summary=validateRecognitionSummary(body.summary,archive);
  const hash=reportHash(summary),old=manager.recognition;
  if(old?.archiveId===archive.id&&old.hash===hash)return {data,manager,changed:false};
  if(old?.archiveId===archive.id)check(Date.parse(summary.createdAt)>=Date.parse(old.summary.createdAt),'Older benchmark cannot replace newer benchmark');
  manager.recognition={archiveId:archive.id,summary,hash,publishedAt:now};
 }else if(body.kind==='publishRefinement'){
  const archive=manager.offlineValidation?.report,prior=manager.recognition;
  check(archive?.id===body.archiveId&&prior?.archiveId===archive.id,'Recognition baseline changed');
  const summary=validateRefinement(body.summary,prior.summary);
  const hash=reportHash(summary),old=manager.recognitionRefinement;
  if(old?.archiveId===archive.id&&old.hash===hash)return {data,manager,changed:false};
  if(old?.archiveId===archive.id)check(Date.parse(summary.createdAt)>=Date.parse(old.summary.createdAt),'Older refinement cannot replace newer evaluation');
  manager.recognitionRefinement={archiveId:archive.id,baselineHash:prior.hash,summary,hash,publishedAt:now};
 }else if(body.kind==='publishOrdinaryReference'){
  const archive=manager.offlineValidation?.report,prior=manager.recognitionRefinement;
  check(archive?.id===body.archiveId&&prior?.archiveId===archive.id&&prior.baselineHash===manager.recognition?.hash,'Recognition refinement baseline changed');
  const summary=validateOrdinaryReference(body.summary,prior.summary),hash=reportHash(summary),old=manager.ordinaryReference;
  if(old?.archiveId===archive.id&&old.hash===hash)return {data,manager,changed:false};
  if(old?.archiveId===archive.id)check(Date.parse(summary.createdAt)>=Date.parse(old.summary.createdAt),'Older reference cannot replace newer evaluation');
  manager.ordinaryReference={archiveId:archive.id,baselineHash:prior.hash,summary,hash,publishedAt:now};
 }else if(body.kind==='publishDexFilterEvidence'){
  const archive=manager.offlineValidation?.report,prior=manager.ordinaryReference;
  check(archive?.id===body.archiveId&&prior?.archiveId===archive.id&&prior.baselineHash===manager.recognitionRefinement?.hash&&manager.recognitionRefinement?.baselineHash===manager.recognition?.hash,'Ordinary reference baseline changed');
  const summary=validateDexFilterEvidence(body.summary,prior.summary),hash=reportHash(summary),old=manager.dexFilterEvidence;
  if(old?.archiveId===archive.id&&old.hash===hash&&old.baselineHash===prior.hash)return {data,manager,changed:false};
  if(old?.archiveId===archive.id)check(Date.parse(summary.createdAt)>=Date.parse(old.summary.createdAt),'Older detail screen report cannot replace newer evaluation');
  manager.dexFilterEvidence={archiveId:archive.id,baselineHash:prior.hash,summary,hash,publishedAt:now};
 }else if(body.kind==='publishDexScanReplay'){
  const archive=manager.offlineValidation?.report,prior=manager.dexFilterEvidence;
  check(archive?.id===body.archiveId&&prior?.archiveId===archive.id&&prior.baselineHash===manager.ordinaryReference?.hash,'Detail evidence baseline changed');
  const summary=validateDexScanReplay(body.summary,prior.summary),hash=reportHash(summary),old=manager.dexScanReplay;
  if(old?.archiveId===archive.id&&old.hash===hash&&old.baselineHash===prior.hash)return {data,manager,changed:false};
  if(old?.archiveId===archive.id)check(Date.parse(summary.createdAt)>=Date.parse(old.summary.createdAt),'Older replay cannot replace newer evidence');
  manager.dexScanReplay={archiveId:archive.id,baselineHash:prior.hash,summary,hash,publishedAt:now};
 }else if(body.kind==='publishDexNavigation'){
  const archive=manager.offlineValidation?.report,prior=manager.dexScanReplay,refinement=manager.recognitionRefinement;
  check(archive?.id===body.archiveId&&prior?.archiveId===archive.id&&prior.baselineHash===manager.dexFilterEvidence?.hash&&refinement?.archiveId===archive.id&&refinement.baselineHash===manager.recognition?.hash,'Navigation baseline changed');
  const summary=validateDexNavigation(body.summary,prior.summary,refinement.summary),hash=reportHash(summary),old=manager.dexNavigation;
  if(old?.archiveId===archive.id&&old.hash===hash&&old.baselineHash===prior.hash&&old.overlapHash===refinement.hash)return {data,manager,changed:false};
  if(old?.archiveId===archive.id)check(Date.parse(summary.createdAt)>=Date.parse(old.summary.createdAt),'Older navigation report cannot replace newer evaluation');
  manager.dexNavigation={archiveId:archive.id,baselineHash:prior.hash,overlapHash:refinement.hash,summary,hash,publishedAt:now};
 }else if(body.kind==='claim'){
  check(validId(body.jobId)&&hostOk(body.host)&&MODES.includes(body.mode)&&validToken(body.token),'Invalid lease request',400);
  check(body.consent===true,'POCO connection requires explicit session approval',403);
  check(body.baseKey===s.baseKey&&body.revision===s.revision,'Inventory changed; refresh the baseline');
  if(active){
   check(l.jobId===body.jobId&&l.host===body.host&&sameToken(l,body.token),'Another computer owns the active scan lease');
  }
  // The capability is never stored in plaintext or sent to the dashboard.
  manager.lease={jobId:body.jobId,host:body.host,mode:body.mode,baseKey:body.baseKey,revision:body.revision,tokenHash:tokenHash(body.token),claimedAt:active?l.claimedAt:now,expiresAt:new Date(Date.parse(now)+LEASE_MS).toISOString(),status:'claimed'};
 }else if(body.kind==='heartbeat'||body.kind==='release'){
  check(active&&l.jobId===body.jobId&&l.host===body.host&&sameToken(l,body.token),'Lease not active or owned by this runner');
  if(body.kind==='release')manager.lease=null;
  else{
   check(l.baseKey===s.baseKey&&l.revision===s.revision,'Inventory changed; stop scanning and review');
   manager.lease={...l,expiresAt:new Date(Date.parse(now)+LEASE_MS).toISOString(),status:'claimed'};
  }
 }else fail('Unsupported scan operation',400);
 return {data:{...data,scanManager:manager},manager,changed:true};
}
// Both heartbeats of a page capture share the pool. Keep the cache scoped to
// that pool; a new scan process starts cold and always verifies its row again.
const readers=new WeakMap();
export async function mutateScan(pool,body,{apply=false}={}){
 let reader=readers.get(pool);
 if(!reader){reader=createNeonReader({notFoundMessage:'Cloud state not found',invalidLedgerMessage:'Invalid ledger',invalidLedgerStatus:409});readers.set(pool,reader)}
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const {data:d,ledger:ops,revision,snapshot,operations}=await reader.read(c,true);
  const result=scanTransition(d,ops.events,body);
  let persisted=snapshot;
  if(apply&&result.changed){
   const text=JSON.stringify(result.data);
   const r=await c.query('UPDATE public.pikmin_dashboard_state SET snapshots_text=$1,updated_at=now() WHERE singleton=true AND revision=$2',[text,revision]);
   check(r.rowCount===1,'Concurrent inventory change');
   persisted=cacheEntry(text);
  }
  await c.query(apply?'COMMIT':'ROLLBACK');
  if(apply)reader.remember(persisted,operations);
  const lease=result.manager.lease;
  return {mode:apply?'applied':'dry-run',changed:result.changed,lease:lease?Object.fromEntries(Object.entries(lease).filter(([k])=>k!=='tokenHash')):null,offlineReportId:result.manager.offlineValidation?.report?.id??null};
 }catch(e){try{await c.query('ROLLBACK')}catch{}throw e;}finally{c.release();}
}
