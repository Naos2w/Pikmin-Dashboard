import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project} from '../server/records.mjs';
import {validateDexFilterEvidence} from '../server/dex-filter-summary.mjs';
import {scanTransition} from '../server/scan-coordination.mjs';
const time='2026-12-08T10:42:11Z';
const metric=(labeled,predicted,correct)=>({labeled,predicted,correct});
function fixture(){
 const d=structuredClone(demo),archive={id:'scan-example-001'};
 const prior={schema:'ordinary-reference-summary-v1',source:'archived',automaticInventory:false,createdAt:time};
 const safety={historicalUnlockIsNotOwnership:true,loadingIsNotDecorated:true,singleColorIsNotExactVariant:true,rareStatusUnverified:true,liveNavigationValidated:false};
 const s={schema:'dex-filter-evidence-summary-v1',source:'archived_detail_screens',automaticInventory:false,createdAt:time,evidenceDigest:'a'.repeat(64),counts:{screens:8,calibrationScreens:2,validationScreens:6,singleColorScreens:4,exactVariantAssigned:0,noListOrHeaderOnly:2},evaluation:{category:metric(5,5,5),state:metric(6,6,6),selected:metric(3,2,2),listed:metric(4,4,4)},groups:{restaurantColors:{screens:2,visibleCards:3,colorPresent:3,loadingOrUnclear:0,selected:metric(2,1,1),listed:metric(2,2,2)},sweetColors:{screens:2,visibleCards:2,colorPresent:0,loadingOrUnclear:2,selected:metric(2,2,2),listed:metric(2,2,2)}},safety,scope:'screen_layout_and_visible_name_cards_only'};
 d.scanManager={schema:'scan-manager-v1',lease:null,offlineValidation:{report:archive},recognition:{archiveId:archive.id,hash:'base-hash'},recognitionRefinement:{archiveId:archive.id,baselineHash:'base-hash',hash:'refinement-hash'},ordinaryReference:{archiveId:archive.id,baselineHash:'refinement-hash',hash:'ordinary-hash',summary:prior}};
 return {d,prior,s,archive};
}
test('detail screen evidence excludes inferred exact variants, inventory and live navigation',()=>{
 const {s,prior}=fixture();
 assert.deepEqual(validateDexFilterEvidence(s,prior),s);
 for(const mutate of [x=>x.automaticInventory=true,x=>x.counts.exactVariantAssigned=1,x=>x.safety.loadingIsNotDecorated=false,x=>x.safety.historicalUnlockIsNotOwnership=false,x=>x.safety.liveNavigationValidated=true,x=>x.groups.sweetColors.colorPresent=2,x=>x.evaluation.selected.correct=3,x=>x.counts.validationScreens=8]){
 const bad=structuredClone(s);mutate(bad);assert.throws(()=>validateDexFilterEvidence(bad,prior));}
});
test('detail evidence publication preserves ledger and previous report, strips unapproved data',()=>{
 const {d,s,archive}=fixture(),before=project(d,[]);
 const req={kind:'publishDexFilterEvidence',archiveId:archive.id,summary:{...s,rawImage:'private'}};
 const n=scanTransition(d,[],req,time),after=project(n.data,[]);
 assert.deepEqual(after.current,before.current);
 assert.deepEqual(n.data.snapshots,d.snapshots);
 assert.deepEqual(n.manager.ordinaryReference,d.scanManager.ordinaryReference);
 assert.equal(n.manager.dexFilterEvidence.summary.rawImage,undefined);
 assert.equal(scanTransition(n.data,[],req,time).changed,false);
 assert.throws(()=>scanTransition(d,[],{...req,archiveId:'another-archive'},time));
 const mismatched=structuredClone(d);mismatched.scanManager.ordinaryReference.baselineHash='wrong';
 assert.throws(()=>scanTransition(mismatched,[],req,time));
});
