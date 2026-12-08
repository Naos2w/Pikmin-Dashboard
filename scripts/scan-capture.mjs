import {spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync,mkdirSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
import {mutateScan} from '../server/scan-coordination.mjs';
import {recordPage,ACCOUNT_IDS} from '../server/scan-core.mjs';
const packages={main:'com.nianticlabs.pikmin',c1:'com.pikmin.c1',c2:'com.pikmin.c2'};
const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
const read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const atomic=(path,x)=>{const tmp=path+'.'+randomUUID()+'.tmp';try{writeFileSync(tmp,JSON.stringify(x,null,2),{flag:'wx'});renameSync(tmp,path);}finally{if(existsSync(tmp))unlinkSync(tmp)}};
export function foregroundMatches(output,expected){
 const line=String(output).split(/\r?\n/).find(x=>x.includes('mCurrentFocus='));
 if(!line)return false;
 return line.includes(' '+expected+'/');
}
export function validScreenshot(buffer){return Buffer.isBuffer(buffer)&&buffer.length>100&&buffer.length<=25*1024*1024&&buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&buffer.toString('ascii',12,16)==='IHDR'&&buffer.readUInt32BE(16)>100&&buffer.readUInt32BE(20)>100;}
export async function capturePage(request,{pool,run=spawnSync}={}){
 const {host,jobId,token,account,endpoint,adb,jobFolder,consent}=request??{};
 check(consent===true,'Explicit user approval for this session is required.');
 check(['PC1','PC2'].includes(host)&&ACCOUNT_IDS.includes(account)&&typeof endpoint==='string'&&/^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(endpoint)&&typeof adb==='string'&&typeof jobFolder==='string','Invalid capture request');
 check(pool,'A central cloud lease is required before accessing POCO.');
 const folder=resolve(jobFolder),manifest=join(folder,'manifest.json'),job=read(manifest);
 check(job.source==='live'&&job.id===jobId,'Not an approved live job');
 const a=job.accounts[account];check(a.pages.length<a.expectedPages,'This account capture is already complete');
 const lock=join(folder,'.scan.lock');const fd=openSync(lock,'wx');
 try{
  const before=read(manifest);check(JSON.stringify(before)===JSON.stringify(job),'Checkpoint changed; retry');
  const lease=await mutateScan(pool,{kind:'heartbeat',host,jobId,token},{apply:true});
  check(lease.lease?.baseKey===job.baseline.baseKey&&lease.lease?.revision===job.baseline.revision&&lease.lease?.mode===job.mode,'Lease baseline does not match checkpoint');
  function command(args,max=1024*1024){const r=run(adb,['-s',endpoint,...args],{timeout:10000,maxBuffer:max,windowsHide:true});check(r.status===0,'ADB read failed; no automatic reconnect or input performed.');return r.stdout}
  check(String(command(['get-state'])).trim()==='device','Device not available; reconnect manually after approval.');
  const expected=packages[account];check(foregroundMatches(command(['shell','dumpsys','window']),expected),'Expected account is not foreground; no device input will be sent.');
  const buffer=command(['exec-out','screencap','-p'],26*1024*1024);check(validScreenshot(buffer),'Invalid screenshot');
  check(foregroundMatches(command(['shell','dumpsys','window']),expected),'Account changed during capture; discarded screenshot');
  await mutateScan(pool,{kind:'heartbeat',host,jobId,token},{apply:true});
  const index=a.pages.length,sha256=createHash('sha256').update(buffer).digest('hex');
  const dest=join(folder,'evidence',account);mkdirSync(dest,{recursive:true});const out=join(dest,String(index).padStart(2,'0')+'.png');
  if(existsSync(out))check(createHash('sha256').update(readFileSync(out)).digest('hex')===sha256,'Uncommitted image differs; keep the evidence and review before resuming');
  else{const tmp=out+'.'+randomUUID()+'.tmp';try{writeFileSync(tmp,buffer,{flag:'wx'});renameSync(tmp,out);}finally{if(existsSync(tmp))unlinkSync(tmp);}}
  recordPage(job,account,{index,sha256,bytes:buffer.length});atomic(manifest,job);
  return {jobId,account,index,captured:a.pages.length,expected:a.expectedPages,source:'live',deviceMutations:0};
 }finally{closeSync(fd);unlinkSync(lock)}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const file=process.argv[2];
 if(!file||!process.env.PIKMIN_AUDIT_DATABASE_URL){console.error('Missing private capture request or cloud lease configuration. No phone connection attempted.');process.exit(1)}
 const pool=new pg.Pool({connectionString:process.env.PIKMIN_AUDIT_DATABASE_URL,max:1,connectionTimeoutMillis:10000});
 try{console.log(JSON.stringify(await capturePage(read(file),{pool})));}catch(e){console.error(e.status?e.message:'Capture stopped; verify approval, lease, foreground and local evidence.');process.exitCode=1;}finally{await pool.end();}
}
