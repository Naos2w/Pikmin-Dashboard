import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,writeFileSync,rmSync,existsSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {captureLocalViewport,privateEndpoint} from '../scripts/capture-local-viewport.mjs';
import {foregroundMatches} from '../scripts/adb-readonly.mjs';
import {capturePage} from '../scripts/scan-capture.mjs';

// Synthetic header/trailer for transport validation, not a decoded PNG image.
function frame(width=1280,height=2772){
 const b=Buffer.alloc(128);
 Buffer.from([137,80,78,71,13,10,26,10]).copy(b);
 b.writeUInt32BE(13,8);b.write('IHDR',12);b.writeUInt32BE(width,16);b.writeUInt32BE(height,20);
 Buffer.from([0,0,0,0,73,69,78,68,174,66,96,130]).copy(b,b.length-12);
 return b;
}
const focus=(pkg='com.nianticlabs.pikmin')=>'  mCurrentFocus=Window{123 u0 '+pkg+'/Activity}';
const request={host:'PC1',account:'main',endpoint:'10.20.30.156:35135',adb:process.execPath,consent:true};
function fixture(fn){
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pikmin-local-')));
 try{return fn(root);}finally{rmSync(root,{recursive:true,force:true});}
}
function transport({before=focus(),after=focus(),png=frame(),state='device',failAt=-1}={}){
 const calls=[];
 const values=[state,before,png,after];
 const run=(adb,args,options)=>{
  assert.equal(adb,request.adb);assert.equal(options.shell,false);
  assert.deepEqual(args.slice(0,2),['-s',request.endpoint]);
  const i=calls.length;calls.push(args.slice(2));return {status:i===failAt?1:0,stdout:values[i]};
 };
 return {run,calls};
}

test('private endpoints only and no malformed port',()=>{
 for(const x of ['10.0.0.1:1','172.16.0.2:65535','192.168.1.1:12345','100.127.0.1:5555'])assert.equal(privateEndpoint(x),true,x);
 for(const x of ['8.8.8.8:5555','10.0.0.1:0','10.0.0.1:65536','256.0.0.1:5','10.0.0.1:5555;foo','localhost:5555','100.128.0.1:5'])assert.equal(privateEndpoint(x),false,x);
});
test('local consent and target validation precede all ADB commands',()=>fixture(root=>{
 const run=()=>assert.fail('unexpected ADB');
 for(const bad of [{consent:false},{account:'other'},{host:'other'},{endpoint:'8.8.8.8:5555'},{adb:'adb'}])assert.throws(()=>captureLocalViewport({...request,...bad},{root,run}));
 assert.deepEqual(readdirSync(root),[]);
}));
test('local diagnostic captures exactly four readonly commands and saves hash-bound private evidence',()=>fixture(root=>{
 const t=transport(),a=captureLocalViewport(request,{root,run:t.run});
 assert.deepEqual(t.calls,[['get-state'],['shell','dumpsys','window'],['exec-out','screencap','-p'],['shell','dumpsys','window']]);
 const saved=JSON.parse(readFileSync(join(a.folder,'manifest.json'),'utf8'));
 assert.deepEqual(saved,a.manifest);
 assert.equal(saved.schema,'local-viewport-evidence-v1');
 assert.equal(saved.source,'local_readonly_diagnostic');
 for(const key of ['centralLeaseVerified','crossHostExclusivityVerified','completeInventory','identityVerified','automaticInventory'])assert.equal(saved[key],false);
 for(const key of ['inventoryApplied','deviceInputCommands','releaseEligibleCount'])assert.equal(saved[key],0);
 assert.equal(saved.evidence.sha256,createHash('sha256').update(readFileSync(join(a.folder,'00.png'))).digest('hex'));
 assert.equal(existsSync(join(root,'.capture.lock')),false);
 const b=captureLocalViewport(request,{root,run:transport().run});assert.notEqual(a.folder,b.folder);
 assert.equal(readdirSync(root).length,2);
}));
test('wrong foreground, disconnect, failed command, malformed or changed frame never publish a manifest',()=>fixture(root=>{
 for(const options of [{before:focus('com.pikmin.c1')},{after:focus('com.pikmin.c1')},{state:'offline'},{failAt:2},{png:frame(640,1386)},{png:Buffer.alloc(128)},{png:Buffer.concat([frame(),Buffer.from('trailing')])}]){
  const t=transport(options);
  assert.throws(()=>captureLocalViewport(request,{root,run:t.run}));
  assert.deepEqual(readdirSync(root),[]);
 }
 assert.equal(foregroundMatches(focus()+'\n'+focus('com.pikmin.c1'),'com.nianticlabs.pikmin'),false);
}));
test('existing local lock rejects new capture without deleting another job lock',()=>fixture(root=>{
 const lock=join(root,'.capture.lock');writeFileSync(lock,'owner');
 assert.throws(()=>captureLocalViewport(request,{root,run:()=>assert.fail('unexpected ADB')}),/EEXIST/);
 assert.equal(readFileSync(lock,'utf8'),'owner');
}));
test('coordinated capture still requires its existing central lease',async()=>{
 await assert.rejects(capturePage({...request,jobFolder:'fixture',jobId:'job-fixture',token:'fixture'},{run:()=>assert.fail('unexpected ADB')}),/lease/);
});
