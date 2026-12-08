import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project} from '../server/records.mjs';
import {validateDexScanReplay} from '../server/dex-scan-replay-summary.mjs';
import {scanTransition} from '../server/scan-coordination.mjs';
const time='2026-12-08T10:50:00Z';
function fixture(){
 const d=structuredClone(demo),archive={id:'scan-example-001'},prior={schema:'dex-filter-evidence-summary-v1',source:'archived_detail_screens',automaticInventory:false,createdAt:time};
 const accounts=Object.fromEntries(['main','c1','c2'].map(a=>[a,Object.fromEntries(['restaurant','sweet','cafe','water'].map(k=>[k,{pending:0,review_ready:0,needs_review:0,not_captured:8}]))]));
 accounts.main.restaurant={pending:0,review_ready:1,needs_review:1,not_captured:6};
 const s={schema:'dex-scan-replay-summary-v1',source:'archived_simulation',automaticInventory:false,liveNavigationValidated:false,createdAt:time,evidenceDigest:'a'.repeat(64),scope:'four_category_eight_species_review_queue',counts:{plannedTasks:96,pending:0,review_ready:1,needs_review:1,not_captured:94,frameAttempts:3,visibleCardsForReview:2,exactVariantAssigned:0,inventoryApplied:0},reasons:{wrong_category:1,list_not_visible:0,wrong_color:0,color_not_verified:0,empty_unverified:0,model_unclear:1,duplicate_frame:0,archive_exhausted:95},accounts,retryLimit:3};
 d.scanManager={schema:'scan-manager-v1',lease:null,offlineValidation:{report:archive},ordinaryReference:{hash:'prior-ordinary'},dexFilterEvidence:{archiveId:archive.id,baselineHash:'prior-ordinary',summary:prior,hash:'detail-hash'}};
 return {d,prior,s,archive};
}
test('replay validates all task totals and fails closed on inventory or live completion claims',()=>{
 const {s,prior}=fixture();assert.deepEqual(validateDexScanReplay(s,prior),s);
 for(const mutate of [x=>x.automaticInventory=true,x=>x.liveNavigationValidated=true,x=>x.counts.inventoryApplied=1,x=>x.counts.exactVariantAssigned=1,x=>x.counts.not_captured=0,x=>x.reasons.model_unclear=0,x=>x.accounts.main.restaurant.review_ready=2,x=>x.counts.pending=1]){
  const bad=structuredClone(s);mutate(bad);assert.throws(()=>validateDexScanReplay(bad,prior));
 }
});
test('replay publication is idempotent, preserves prior diagnostic evidence and inventory',()=>{
 const {d,s,archive}=fixture(),before=project(d,[]);
 const req={kind:'publishDexScanReplay',archiveId:archive.id,summary:{...s,privateFrame:'not-published'}};
 const n=scanTransition(d,[],req,time),after=project(n.data,[]);
 assert.deepEqual(after.current,before.current);assert.deepEqual(n.data.snapshots,d.snapshots);
 assert.deepEqual(n.manager.dexFilterEvidence,d.scanManager.dexFilterEvidence);
 assert.equal(n.manager.dexScanReplay.summary.privateFrame,undefined);
 assert.equal(scanTransition(n.data,[],req,time).changed,false);
 assert.throws(()=>scanTransition(d,[],{...req,archiveId:'wrong'},time));
});
