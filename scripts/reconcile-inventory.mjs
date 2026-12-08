import {readFileSync} from 'node:fs';
import {comparisonBaseline,reconcileInventory} from '../server/inventory-reconciliation.mjs';
import {readJson,createArchiveReader,writeNewReport} from './offline-report-io.mjs';
const usage='Usage: node scripts/reconcile-inventory.mjs baseline PRIVATE_STATE.json | compare PRIVATE_STATE.json PRIVATE_MANUAL.json EVIDENCE_ROOT NEW_REPORT.json [UNIFIED_REVIEW.json]';
const [mode,...args]=process.argv.slice(2);
if((mode==='baseline'&&args.length!==1)||(mode==='compare'&&![4,5].includes(args.length))||!['baseline','compare'].includes(mode))throw new Error(usage);
const state=readJson(args[0]);
if(mode==='baseline'){
 const {accounts,...binding}=comparisonBaseline(state.data,state.events);
 console.log(JSON.stringify(binding,null,2));
}else{
 const manual=readJson(args[1]),readArchive=createArchiveReader(args[2]),out=args[3];
 const report=reconcileInventory(state.data,state.events,manual,{readArchive,context:args[4]?readFileSync(args[4]):null});
 writeNewReport(out,report);
 console.log(JSON.stringify({schema:report.schema,coverage:report.coverage,hasDifferences:report.hasDifferences,
  hasUnavailableBaselines:report.hasUnavailableBaselines,inventoryApplied:0}));
}
