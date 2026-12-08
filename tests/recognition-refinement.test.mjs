import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project} from '../server/records.mjs';
import {validateRefinement} from '../server/recognition-refinement.mjs';
import {scanTransition} from '../server/scan-coordination.mjs';
const time='2026-12-08T10:00:00Z',digest='a'.repeat(64);
function fixture(){
 const d=structuredClone(demo);
 const prior={schema:'recognition-summary-v1',source:'archived',automaticInventory:false,evidenceDigest:digest,createdAt:time,counts:{pages:6,cellObservations:30,adjacentPairs:3,variantHints:4,overlapSuggested:2}};
 const metric={labeled:5,predicted:4,correct:3,accuracyOnPredicted:.75,coverage:.8};
 const s={schema:'recognition-refinement-v1',source:'archived',automaticInventory:false,inventoryDeduplicated:false,evidenceDigest:digest,createdAt:time,counts:{pages:6,observations:30,roadsideCategoryHints:12,localStickerHints:6,previousVariantHints:4,refinedVariantHints:8,adjacentPairs:3,previousOverlapSuggested:2,refinedOverlapSuggested:2},holdout:{sampleCount:5,previous:metric,refined:metric,accounts:['c1','c2'],scope:'ordinary_roadside_different_pages'},captureGate:{no_progress:1,retry_smaller_scroll:1,review_partial_overlap:1,review_contiguous_overlap:0,recommendedScrollHalfPx:267,requiredSharedRows:2}};
 const archive={id:'scan-example-001'};
 d.scanManager={schema:'scan-manager-v1',lease:null,offlineValidation:{report:archive},recognition:{archiveId:archive.id,summary:prior,hash:'prior-hash'}};
 return {d,prior,s,archive};
}
test('refinement must refer to the same evidence and preserve conservative coverage accounting',()=>{
 const {s,prior}=fixture();assert.deepEqual(validateRefinement(s,prior),s);
 for(const mutate of [x=>x.evidenceDigest='b'.repeat(64),x=>x.inventoryDeduplicated=true,x=>x.counts.previousVariantHints=5,x=>x.captureGate.review_contiguous_overlap=3,x=>x.holdout.refined.correct=5,x=>x.holdout.refined.coverage=1]){
 const bad=structuredClone(s);mutate(bad);assert.throws(()=>validateRefinement(bad,prior));}
});
test('refinement publication cannot alter inventory, replaces no prior evidence, and is idempotent',()=>{
 const {d,s,archive}=fixture(),before=project(d,[]);
 const q={kind:'publishRefinement',archiveId:archive.id,summary:{...s,raw:'private-data'}};
 const n=scanTransition(d,[],q,time),after=project(n.data,[]);
 assert.deepEqual(before.current,after.current);assert.deepEqual(n.data.snapshots,d.snapshots);assert.deepEqual(n.manager.recognition,d.scanManager.recognition);
 assert.equal(n.manager.recognitionRefinement.summary.raw,undefined);
 assert.equal(scanTransition(n.data,[],q,time).changed,false);
 assert.throws(()=>scanTransition(d,[],{...q,archiveId:'other'},time));
});
