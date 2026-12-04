import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {demo} from './fixtures/demo.mjs';
import {project} from '../server/records.mjs';
const sum=a=>a.reduce((x,y)=>x+y,0);
function check(data){
 assert.equal(sum(data.targets)+data.eventTarget+data.reserve,data.capacity);
 for(const s of data.snapshots)for(const a of Object.values(s.accounts)){
  assert.ok(Number.isInteger(a.total)&&a.total>=0&&a.total<=data.capacity);
  if(a.counts){assert.equal(a.counts.length,8);assert.equal(sum(a.counts),a.total);}
  if(a.eventEstimate)assert.equal(sum(a.eventEstimate),a.total);
  if(a.seedling){const f=a.seedling;assert.equal(f.stored.length,8);assert.equal(f.planted.length,8);assert.ok(sum(f.stored)+f.gold+f.large<=data.seedCapacity);}
  if(a.decorCounts){for(let i=0;i<8;i++)assert.equal(a.decorCounts.ordinary[i]+a.decorCounts.former[i]+a.decorCounts.current[i],a.counts[i]);}
 }
}
test('synthetic capacity and snapshots reconcile',()=>check(demo));
const local=new URL('../public/data/snapshots.json',import.meta.url);
test('private local data and ledger replay, when present',{skip:!existsSync(local)},()=>{
 const d=JSON.parse(readFileSync(local,'utf8'));check(d);
 const f=new URL('../records/operations.json',import.meta.url);
 const e=existsSync(f)?JSON.parse(readFileSync(f,'utf8')).events:[];
 const s=project(d,e);assert.equal(s.revision,e.length);
 for(const a of Object.values(s.current.accounts))assert.equal(sum(a.counts),a.total);
});
