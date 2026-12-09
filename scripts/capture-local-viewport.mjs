// Single-host, read-only diagnostics. Deliberately NOT a coordinated scan job.
// No cloud client, snapshot/ledger access, navigation, device input or publishing.
import {createHash,randomUUID} from 'node:crypto';
import {isIP} from 'node:net';
import {mkdirSync,realpathSync,lstatSync,openSync,closeSync,unlinkSync,writeFileSync} from 'node:fs';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PACKAGES,readReadonlyFrame} from './adb-readonly.mjs';

const DEFAULT_ROOT=fileURLToPath(new URL('../records/local-readonly-capture/',import.meta.url));
const check=(ok,message)=>{if(!ok)throw new Error(message)};
export function privateEndpoint(value){
 if(typeof value!=='string')return false;
 const m=value.match(/^([^:]+):([1-9][0-9]{0,4})$/);
 if(!m||isIP(m[1])!==4||Number(m[2])>65535)return false;
 const [a,b]=m[1].split('.').map(Number);
 return a===10||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===100&&b>=64&&b<=127);
}
export function captureLocalViewport(request,{root=DEFAULT_ROOT,run}={}){
 const {host,account,endpoint,adb,consent}=request??{};
 check(consent===true,'Explicit consent for this single-host capture is required.');
 check(['PC1','PC2'].includes(host)&&Object.hasOwn(PACKAGES,account)&&privateEndpoint(endpoint)
  &&typeof adb==='string'&&isAbsolute(adb),'Invalid host, account, private endpoint or ADB executable.');
 const base=resolve(root);
 mkdirSync(base,{recursive:true,mode:0o700});
 check(realpathSync(base)===base&&!lstatSync(base).isSymbolicLink(),'Private capture root must not use path aliases.');
 // This serializes jobs in THIS directory on THIS PC only. It is not a
 // cross-computer lease. The operator must select a single active host.
 const lock=join(base,'.capture.lock');
 const fd=openSync(lock,'wx',0o600);
 try{
  writeFileSync(fd,JSON.stringify({host,pid:process.pid,startedAt:new Date().toISOString()}));
  const {buffer,packageName,width,height}=readReadonlyFrame({adb,endpoint,account},{run,dimensions:[1280,2772]});
  const id='local-'+randomUUID(),folder=join(base,id);
  mkdirSync(folder,{mode:0o700});
  const evidence=join(folder,'00.png');
  writeFileSync(evidence,buffer,{flag:'wx',mode:0o600});
  const manifest={
   schema:'local-viewport-evidence-v1',source:'local_readonly_diagnostic',id,host,account,packageName,
   capturedAt:new Date().toISOString(),coordination:'single_host_local_lock',
   centralLeaseVerified:false,crossHostExclusivityVerified:false,
   evidence:{file:'00.png',bytes:buffer.length,sha256:createHash('sha256').update(buffer).digest('hex'),width,height},
   screenType:'unreviewed',completeInventory:false,automaticInventory:false,identityVerified:false,
   inventoryApplied:0,deviceInputCommands:0,releaseEligibleCount:0
  };
  // Write the manifest last; an interrupted write cannot become a completed job.
  writeFileSync(join(folder,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  return {manifest,folder};
 }finally{closeSync(fd);unlinkSync(lock);}
}
function parse(args){
 const result={};
 for(let i=0;i<args.length;i++){
  const key=args[i];
  if(key==='--consent'){check(!result.consent,'Duplicate consent');result.consent=true;continue;}
  check(['--host','--account','--endpoint','--adb'].includes(key)&&i+1<args.length&&!Object.hasOwn(result,key.slice(2)),'Invalid or duplicate argument.');
  result[key.slice(2)]=args[++i];
 }
 return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const r=captureLocalViewport(parse(process.argv.slice(2)));
  console.log(JSON.stringify({schema:r.manifest.schema,jobId:r.manifest.id,account:r.manifest.account,folder:r.folder,evidence:r.manifest.evidence,coordination:r.manifest.coordination,centralLeaseVerified:false,completeInventory:false,inventoryApplied:0,deviceInputCommands:0}));
 }catch(e){console.error('Local capture stopped: '+e.message);process.exitCode=1;}
}
