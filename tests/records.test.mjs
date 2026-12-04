import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {project,transact,createRecordServer} from '../server/records.mjs';
import {demo as data} from './fixtures/demo.mjs';
function act(events,action,d=data){
 const s=project(d,events);
 return transact(d,events,{baseKey:s.baseKey,revision:s.revision,requestId:randomUUID(),action});
}
test('release checkbox adjusts exact color, total, marks; duplicate and cancellation safe',()=>{
 const before=project(data,[]);
 const s=act([],{account:'main',kind:'release',candidate:0,marked:true});
 assert.equal(s.state.current.accounts.main.total,before.current.accounts.main.total-1);
 assert.equal(s.state.current.accounts.main.counts[0],before.current.accounts.main.counts[0]-1);
 assert.deepEqual(s.state.marks.main,[0]);
 assert.deepEqual(s.state.current.accounts.c1,before.current.accounts.c1);
 const noOp=act(s.events,{account:'main',kind:'release',candidate:0,marked:true});
 assert.equal(noOp.events.length,1);
 const off=act(noOp.events,{account:'main',kind:'release',candidate:0,marked:false});
 assert.equal(off.state.current.accounts.main.total,before.current.accounts.main.total);
 assert.deepEqual(off.state.marks.main,[]);
 assert.equal(data.snapshots.at(-1).accounts.main.total,before.current.accounts.main.total);
});
test('normal collect, plant, hatch and undo retain consistent totals and seed counts',()=>{
 const before=project(data,[]).current.accounts.main;
 let s=act([],{account:'main',kind:'collect',seedType:'normal',color:2});
 s=act(s.events,{account:'main',kind:'plant',seedType:'normal',color:2});
 assert.equal(s.state.current.accounts.main.seedling.stored[2],before.seedling.stored[2]);
 assert.equal(s.state.current.accounts.main.seedling.planted[2],before.seedling.planted[2]+1);
 s=act(s.events,{account:'main',kind:'hatch',seedType:'normal',color:2,source:'planted',currentEvent:false});
 assert.equal(s.state.current.accounts.main.counts[2],before.counts[2]+1);
 assert.equal(s.state.current.accounts.main.total,before.total+1);
 assert.equal(s.state.current.accounts.main.seedling.planted[2],before.seedling.planted[2]);
 const u=act(s.events,{account:'main',kind:'undo',targetId:s.state.latestUndo.main});
 assert.equal(u.state.current.accounts.main.total,before.total);
 assert.equal(u.state.current.accounts.main.seedling.planted[2],before.seedling.planted[2]+1);
 assert.equal(u.state.history.filter(x=>x.undone).length,1);
});
test('golden hatch records actual color and current activity; prevents full inventory and underflow',()=>{
 const before=project(data,[]).current.accounts.main;
 const s=act([],{account:'main',kind:'hatch',seedType:'gold',color:5,source:'planted',currentEvent:true});
 assert.equal(s.state.current.accounts.main.seedling.plantedGold,before.seedling.plantedGold-1);
 assert.equal(s.state.current.accounts.main.currentEventMinimum[5],before.currentEventMinimum[5]+1);
 assert.equal(s.state.current.accounts.main.counts[5],before.counts[5]+1);
 assert.throws(()=>act([],{account:'c2',kind:'hatch',seedType:'gold',color:2,source:'stored',currentEvent:true}),/庫存已滿/);
 assert.throws(()=>act([],{account:'c1',kind:'plant',seedType:'normal',color:2}),/足夠花苗/);
});
test('new audit archives old marks; stale revision cannot silently overwrite',()=>{
 const before=project(data,[]);
 const action={requestId:randomUUID(),baseKey:before.baseKey,revision:before.revision,action:{account:'main',kind:'release',candidate:0,marked:true}};
 const s=transact(data,[],action);
 assert.equal(transact(data,s.events,action).events.length,1);
 assert.throws(()=>transact(data,s.events,{...action,requestId:randomUUID()}),/資料已被/);
 const next=structuredClone(data);const base=structuredClone(next.snapshots.at(-1));base.at='2026-12-05T00:00:00+08:00';base.date='2026-12-05';next.snapshots.push(base);
 const n=project(next,s.events);
 assert.deepEqual(n.marks.main,[]);
 assert.equal(n.current.accounts.main.total,base.accounts.main.total);
 assert.equal(n.history[0].archived,true);
});
test('HTTP shared clients, persistence, and write protections use isolated temporary files',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pikmin-record-test-'));
 const snapshotPath=join(dir,'base.json'),ledgerPath=join(dir,'ledger.json');
 writeFileSync(snapshotPath,JSON.stringify(data));
 const start=async()=>{const server=createRecordServer({snapshotPath,ledgerPath,origins:['https://test.invalid']});await new Promise(r=>server.listen(0,'127.0.0.1',r));return [server,'http://127.0.0.1:'+server.address().port]};
 const close=server=>new Promise(r=>server.close(r));
 let server;
 try{
  let url;[server,url]=await start();
  const first=await (await fetch(url+'/api/state')).json();
  const body=JSON.stringify({requestId:randomUUID(),baseKey:first.baseKey,revision:first.revision,action:{account:'main',kind:'release',candidate:0,marked:true}});
  const post=(origin)=>fetch(url+'/api/action',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Pikmin-Action':'1'},body});
  assert.equal((await post('https://foreign.invalid')).status,403);
  const res=await post('https://test.invalid');assert.equal(res.status,200);
  const second=await(await fetch(url+'/api/state')).json();
  assert.deepEqual(second.marks.main,[0]);
  assert.equal(second.current.accounts.main.total,first.current.accounts.main.total-1);
  assert.equal(JSON.parse(readFileSync(ledgerPath,'utf8')).events.length,1);
  await close(server);server=null;
  [server,url]=await start();
  const restarted=await(await fetch(url+'/state')).json();
  assert.equal(restarted.revision,1);assert.deepEqual(restarted.marks.main,[0]);
 }finally{if(server)await close(server);rmSync(dir,{recursive:true,force:true});}
});
