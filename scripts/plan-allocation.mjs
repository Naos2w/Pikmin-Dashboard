import {readFileSync} from 'node:fs';
import {buildAllocationAdvice} from '../server/allocation-advice.mjs';
import {readJson,createArchiveReader,writeNewReport} from './offline-report-io.mjs';
const args=process.argv.slice(2);
if(![3,5,6].includes(args.length))throw Error('Usage: node scripts/plan-allocation.mjs PRIVATE_STATE.json transition|longTerm NEW_REPORT.json [PRIVATE_MANUAL.json EVIDENCE_ROOT [UNIFIED_REVIEW.json]]');
const [stateFile,phase,out,manualFile,evidenceRoot,contextFile]=args;
const state=readJson(stateFile),opts={phase};
if(manualFile){
 opts.manual=readJson(manualFile);
 opts.readArchive=createArchiveReader(evidenceRoot);
 if(contextFile)opts.context=readFileSync(contextFile);
}
const report=buildAllocationAdvice(state.data,state.events,opts);
writeNewReport(out,report);
console.log(JSON.stringify({schema:report.schema,phase,accounts:Object.fromEntries(Object.entries(report.accounts).map(([id,a])=>[id,{
 quantityReview:a.quantityReview.state,blocked:a.blockers.length,manualReleaseReviews:a.duplicateReview.plannedReviewSlots,
 hatchReviews:a.seedPriorities.suggestedHatchReviewCount}])),inventoryApplied:0,automaticActions:false}));
