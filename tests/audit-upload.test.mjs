import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {project,transact} from '../server/records.mjs';
import {prepareAudit} from '../server/audit-upload.mjs';
import {demo} from './fixtures/demo.mjs';
test('audit appends immutable snapshots and preserves operation history without double deduction',()=>{
 const s=project(demo,[]);
 const t=transact(demo,[],{requestId:randomUUID(),baseKey:s.baseKey,revision:s.revision,action:{account:'main',kind:'release',candidate:0,marked:true}});
 const snap=structuredClone(t.state.current);snap.at='2025-01-02T10:00:00+08:00';snap.date='2025-01-02';snap.note='New audited fixture';
 const body={baseKey:t.state.baseKey,revision:t.state.revision,snapshot:snap};
 const next=prepareAudit(demo,t.events,body);
 assert.equal(next.data.snapshots.length,2);assert.deepEqual(next.data.snapshots[0],demo.snapshots[0]);assert.equal(next.state.revision,1);assert.equal(next.state.activeIds.length,0);assert.equal(next.state.current.accounts.main.total,snap.accounts.main.total);assert.equal(next.state.history[0].archived,true);
 assert.throws(()=>prepareAudit(demo,t.events,{...body,revision:0}),e=>e.status===409);
 assert.throws(()=>prepareAudit(next.data,t.events,body),e=>e.status===409);
 snap.accounts.main.total++;assert.throws(()=>prepareAudit(demo,t.events,body),e=>e.status===400);
});
