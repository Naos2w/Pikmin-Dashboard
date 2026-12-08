import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync,unlinkSync,copyFileSync,statSync,openSync,closeSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {hostname} from 'node:os';
import {project} from '../server/records.mjs';
import {ACCOUNT_IDS,scanBaseline,createScan,recordPage,buildArchivedReport,assertArchivedReport} from '../server/scan-core.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
function atomic(p,value){const tmp=p+'.'+randomUUID()+'.tmp';try{writeFileSync(tmp,JSON.stringify(value,null,2)+'\n',{flag:'wx'});renameSync(tmp,p);}finally{if(existsSync(tmp))unlinkSync(tmp);}}
function args(xs){const a={};for(let i=0;i<xs.length;i+=2){if(!xs[i].startsWith('--')||xs[i+1]===undefined||xs[i+1].startsWith('--'))throw Error('Expected --name value');if(a[xs[i].slice(2)]!==undefined)throw Error('Duplicate argument');a[xs[i].slice(2)]=xs[i+1];}return a;}
const a=args(process.argv.slice(2));for(const k of ['source','job','baseline','revision','census','diagnostics'])if(!a[k])throw Error('Missing --'+k);
const root=resolve(a.source),folder=resolve(a.job);
if(folder===root||!/^\d+$/.test(a.revision))throw Error('Invalid job folder/revision');
const baselineFile=read(resolve(a.baseline)),revision=Number(a.revision);
if(!Array.isArray(baselineFile.events)||revision>baselineFile.events.length)throw Error('Baseline revision not available');
const baseline=scanBaseline(project(baselineFile.data,baselineFile.events.slice(0,revision)));
const dirs=Object.fromEntries(ACCOUNT_IDS.map(id=>[id,join(root,id+'-decor-roster')]));
const sources=Object.fromEntries(ACCOUNT_IDS.map(id=>[id,readdirSync(dirs[id]).filter(n=>/^\d{2,4}\.png$/.test(n)).sort((a,b)=>Number(a.split('.')[0])-Number(b.split('.')[0]))]));
for(const id of ACCOUNT_IDS)if(!sources[id].length||sources[id].some((f,i)=>Number(f.split('.')[0])!==i))throw Error('Non-contiguous source pages for '+id);
mkdirSync(folder,{recursive:true});const lock=join(folder,'.scan.lock'),manifest=join(folder,'manifest.json'),reportPath=join(folder,'report.json');
let fd;try{fd=openSync(lock,'wx');writeFileSync(fd,JSON.stringify({host:hostname(),pid:process.pid,at:new Date().toISOString()}));}catch(e){if(fd!==undefined){closeSync(fd);unlinkSync(lock)}throw Error('Job already locked; inspect owner and confirm stopped before removing a stale lock.');}
try{
 const expectedPages=Object.fromEntries(ACCOUNT_IDS.map(id=>[id,sources[id].length]));
 let job=existsSync(manifest)?read(manifest):createScan({id:a.id??randomUUID(),mode:a.mode??'full',source:'archived',baseline,createdAt:new Date().toISOString(),expectedPages});
 if(job.source!=='archived'||job.mode!==(a.mode??'full')||JSON.stringify(job.baseline)!==JSON.stringify(baseline)||ACCOUNT_IDS.some(id=>job.accounts[id].expectedPages!==expectedPages[id]))throw Error('Manifest does not match source/baseline');
 const resumed=ACCOUNT_IDS.reduce((n,id)=>n+job.accounts[id].pages.length,0);let processed=0;
 atomic(manifest,job);
 for(const id of ACCOUNT_IDS){
  const dest=join(folder,'evidence',id);mkdirSync(dest,{recursive:true});
  for(const [index,name] of sources[id].entries()){
   const input=join(dirs[id],name),output=join(dest,name),sha256=hash(input),bytes=statSync(input).size;
   if(job.accounts[id].pages[index]){
    recordPage(job,id,{index,sha256,bytes});if(!existsSync(output)||hash(output)!==sha256)throw Error('Checkpoint evidence missing or changed; do not continue');continue;
   }
   if(existsSync(output)){if(hash(output)!==sha256)throw Error('Uncommitted evidence differs from source');}
   else{const temp=output+'.'+randomUUID()+'.tmp';try{copyFileSync(input,temp);if(hash(temp)!==sha256)throw Error('Copy checksum mismatch');renameSync(temp,output);}finally{if(existsSync(temp))unlinkSync(temp)}}
   recordPage(job,id,{index,sha256,bytes});atomic(manifest,job);processed++;
   if(a['stop-after']&&processed>=Number(a['stop-after'])){console.log(JSON.stringify({status:'checkpointed',id:job.id,resumed,processed}));process.exitCode=0;break;}
  }
  if(a['stop-after']&&processed>=Number(a['stop-after']))break;
 }
 if(ACCOUNT_IDS.every(id=>job.accounts[id].pages.length===expectedPages[id])){
  const census=read(resolve(a.census)),diagnostics=read(resolve(a.diagnostics));
  const report=assertArchivedReport(buildArchivedReport(job,census,diagnostics,new Date().toISOString()));
  // Completed jobs are immutable unless the reviewer explicitly starts a new run.
  if(existsSync(reportPath)){const prior=read(reportPath);if(JSON.stringify({...prior,finishedAt:report.finishedAt})!==JSON.stringify(report))throw Error('Existing report conflicts with checkpoint');console.log(JSON.stringify({status:'already_complete',id:job.id,resumed,totals:prior.totals}));}
  else{atomic(reportPath,report);console.log(JSON.stringify({status:'offline_validated',id:job.id,resumed,processed,totals:report.totals,variantChanges:Object.fromEntries(ACCOUNT_IDS.map(id=>[id,report.accounts[id].variantDifferenceCount]))}));}
 }
}finally{closeSync(fd);unlinkSync(lock);}
