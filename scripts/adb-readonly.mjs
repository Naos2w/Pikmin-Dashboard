// Shared read-only Android capture primitives. No networking setup or input.
import {spawnSync} from 'node:child_process';

export const PACKAGES=Object.freeze({main:'com.nianticlabs.pikmin',c1:'com.pikmin.c1',c2:'com.pikmin.c2'});
const check=(ok,message)=>{if(!ok)throw new Error(message)};
export function foregroundMatches(output,expected){
 const lines=String(output).split(/\r?\n/).filter(x=>x.includes('mCurrentFocus='));
 // Fail closed if the window dump is ambiguous or the app is obscured.
 return lines.length===1&&lines[0].includes(' '+expected+'/');
}
export function validScreenshot(buffer){
 return Buffer.isBuffer(buffer)&&buffer.length>100&&buffer.length<=25*1024*1024
  &&buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
  &&buffer.toString('ascii',12,16)==='IHDR'&&buffer.readUInt32BE(16)>100&&buffer.readUInt32BE(20)>100;
}
export function readReadonlyFrame({adb,endpoint,account},{run=spawnSync,dimensions=null}={}){
 check(typeof adb==='string'&&adb.length>0&&typeof endpoint==='string'&&Object.hasOwn(PACKAGES,account),'Invalid capture target');
 const expected=PACKAGES[account];
 function command(args,max=1024*1024){
  const result=run(adb,['-s',endpoint,...args],{timeout:10000,maxBuffer:max,windowsHide:true,shell:false});
  check(result.status===0,'ADB read failed; no automatic reconnect or input performed.');
  return result.stdout;
 }
 check(String(command(['get-state'])).trim()==='device','Device not available; reconnect manually after approval.');
 check(foregroundMatches(command(['shell','dumpsys','window']),expected),'Expected account is not foreground; no device input will be sent.');
 const buffer=command(['exec-out','screencap','-p'],26*1024*1024);
 check(validScreenshot(buffer),'Invalid screenshot');
 if(dimensions){
  check(buffer.readUInt32BE(16)===dimensions[0]&&buffer.readUInt32BE(20)===dimensions[1],'Unsupported screenshot resolution');
  check(buffer.subarray(-12).equals(Buffer.from([0,0,0,0,73,69,78,68,174,66,96,130])),'Incomplete PNG screenshot');
 }
 check(foregroundMatches(command(['shell','dumpsys','window']),expected),'Account changed during capture; discarded screenshot');
 return {buffer,packageName:expected,width:buffer.readUInt32BE(16),height:buffer.readUInt32BE(20)};
}
