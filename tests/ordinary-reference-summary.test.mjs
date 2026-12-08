import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project} from '../server/records.mjs';
import {validateOrdinaryReference} from '../server/ordinary-reference-summary.mjs';
import {scanTransition} from '../server/scan-coordination.mjs';
const time='2026-12-08T10:00:00Z',digest='a'.repeat(64);
function fixture(){
 const d=structuredClone(demo);
 const prior={schema:'recognition-refinement-v1',source:'archived',automaticInventory:false,evidenceDigest:digest,createdAt:time,counts:{pages:6,observations:30}};
 const metric={labeled:5,predicted:4,correct:3,accuracyOnPredicted:.75,coverage:.8};
 const s={schema:'ordinary-reference-summary-v1',source:'archived',automaticInventory:false,createdAt:time,evidenceDigest:digest,counts:{pages:6,observations:30,ordinaryFamilyHints:9,reviewFamilyHints:6,withheldFamilyHints:3,whiteEyeHints:3,grayOnlyCandidates:1,templateCount:6,categoryTemplateCount:8,heartTemplateCount:3},evaluation:{family:{labeled:15,predicted:12,correct:9,accuracyOnPredicted:.75,coverage:.8},familyByCategory:Object.fromEntries(['bakery','convenience','forest'].map(k=>[k,{samples:5,result:metric}])),species:{previous:metric,expanded:metric},hearts:{previous:metric,expanded:metric},speciesRegression:{previous:metric,expanded:metric}},withheldCategories:['forest'],familyHintCounts:{bakery:3,convenience:3,forest:3},scope:'ordinary_family_only_rare_unverified',calibrationAccounts:['main'],evaluationAccounts:['c1','c2']};
 const archive={id:'scan-example-001'};
 d.scanManager={schema:'scan-manager-v1',lease:null,offlineValidation:{report:archive},recognition:{archiveId:archive.id,hash:'base-hash'},recognitionRefinement:{archiveId:archive.id,baselineHash:'base-hash',summary:prior,hash:'prior-hash'}};
 return {d,prior,s,archive};
}
test('ordinary reference report validates same evidence, abstention metrics and withheld categories',()=>{
 const {s,prior}=fixture();assert.deepEqual(validateOrdinaryReference(s,prior),s);
 for(const mutate of [x=>x.evidenceDigest='b'.repeat(64),x=>x.automaticInventory=true,x=>x.withheldCategories=[],x=>x.counts.reviewFamilyHints=9,x=>x.familyHintCounts.forest=0,x=>x.evaluation.family.correct=15,x=>x.evaluation.species.expanded={...x.evaluation.species.expanded,labeled:6,coverage:.6667}]){
 const bad=structuredClone(s);mutate(bad);assert.throws(()=>validateOrdinaryReference(bad,prior));}
});
test('ordinary reference publication is whitelist-only and preserves previous reports and inventory',()=>{
 const {d,s,archive}=fixture(),before=project(d,[]);
 const req={kind:'publishOrdinaryReference',archiveId:archive.id,summary:{...s,privateCrops:'not uploaded'}};
 const n=scanTransition(d,[],req,time),after=project(n.data,[]);
 assert.deepEqual(after.current,before.current);assert.deepEqual(n.data.snapshots,d.snapshots);
 assert.deepEqual(n.manager.recognitionRefinement,d.scanManager.recognitionRefinement);
 assert.equal(n.manager.ordinaryReference.summary.privateCrops,undefined);
 assert.equal(scanTransition(n.data,[],req,time).changed,false);
 assert.throws(()=>scanTransition(d,[],{...req,archiveId:'wrong'},time));
});
