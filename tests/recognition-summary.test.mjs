import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project} from '../server/records.mjs';
import {validateRecognitionSummary} from '../server/recognition-summary.mjs';
import {scanTransition} from '../server/scan-coordination.mjs';
const time='2026-12-08T09:00:00Z';
function fixture(){
 const d=structuredClone(demo);
 const accounts=Object.fromEntries(['main','c1','c2'].map(id=>[id,{pages:2,observations:10,clipped:2,speciesHints:4,categoryHints:3,variantHints:1}]));
 const report={id:'example-scan-001',schema:'inventory-scan-report-v1',source:'archived',inventoryApplied:false,totals:{pages:6},accounts:Object.fromEntries(Object.keys(accounts).map(id=>[id,{capturedPages:2}]))};
 const metric={labeled:5,predicted:4,correct:3,accuracyOnPredicted:.75,coverage:.8};
 const s={schema:'recognition-summary-v1',source:'archived',automaticInventory:false,scope:'visual_suggestions_only',createdAt:time,evidenceDigest:'a'.repeat(64),counts:{pages:6,cellObservations:30,clipped:6,speciesHints:12,categoryHints:9,variantHints:3,favoritePositiveHints:14,adjacentPairs:3,overlapSuggested:1},accounts,benchmark:Object.fromEntries(['located','heartCount','goldVisible','favorite','species','category','roadsideVariant'].map(k=>[k,{...metric}])),sampleCount:5,variantSampleCount:5,calibrationTemplates:4,variantTemplates:3,calibrationAccounts:['main'],evaluationAccounts:['c1','c2']};
 d.scanManager={schema:'scan-manager-v1',lease:null,offlineValidation:{report}};
 return {d,report,s};
}
test('recognition metrics distinguish coverage and correctness; reject malformed summaries',()=>{
 const {s,report}=fixture();
 assert.equal(validateRecognitionSummary(s,report).benchmark.species.accuracyOnPredicted,.75);
 for(const mutate of [
 x=>x.automaticInventory=true,x=>x.counts.cellObservations=31,x=>x.benchmark.species.correct=5,x=>x.benchmark.category.coverage=1,
 x=>x.evaluationAccounts=['main'],x=>x.accounts.c1.pages=3,x=>x.counts.overlapSuggested=4
 ]){const bad=structuredClone(s);mutate(bad);assert.throws(()=>validateRecognitionSummary(bad,report));}
});
test('recognition publishing is metadata only, archive bound, whitelist-based and idempotent',()=>{
 const {d,report,s}=fixture(),prior=project(d,[]);
 const request={kind:'publishRecognition',archiveId:report.id,summary:{...s,rawScreenshot:'not published',privatePath:'not published'}};
 const n=scanTransition(d,[],request,time),next=project(n.data,[]);
 assert.deepEqual(next.current,prior.current);assert.equal(next.baseKey,prior.baseKey);assert.equal(next.revision,prior.revision);
 assert.equal(n.manager.recognition.summary.privatePath,undefined);
 assert.equal(n.manager.recognition.summary.rawScreenshot,undefined);
 assert.equal(scanTransition(n.data,[],request,time).changed,false);
 assert.throws(()=>scanTransition(d,[],{...request,archiveId:'other-archive'},time));
});
