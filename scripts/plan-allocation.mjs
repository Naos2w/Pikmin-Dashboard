import {readFileSync,writeFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {buildAllocationAdvice} from '../server/allocation-advice.mjs';

const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const args=process.argv.slice(2);
if(![3,5,6].includes(args.length))throw Error('Usage: node scripts/plan-allocation.mjs PRIVATE_STATE.json transition|longTerm NEW_REPORT.json [PRIVATE_MANUAL.json EVIDENCE_ROOT [UNIFIED_REVIEW.json]]');
const [stateFile,phase,out,manualFile,evidenceRoot,contextFile]=args;
const state=json(stateFile),opts={phase};
if(manualFile){
 opts.manual=json(manualFile);
 const root=realpathSync(evidenceRoot);
 opts.readArchive=(account,file)=>{
  const expected=resolve(root,account,file),p=realpathSync(join(root,account,file)),rel=relative(root,p);
  if(p!==expected||rel.startsWith('..')||isAbsolute(rel))throw Error('Evidence path must stay inside its account folder without aliases');
  const st=statSync(p);
  if(!st.isFile()||st.size>25*1024*1024)throw Error('Invalid evidence file');
  return readFileSync(p);
 };
 if(contextFile)opts.context=readFileSync(contextFile);
}
const report=buildAllocationAdvice(state.data,state.events,opts);
writeFileSync(resolve(out),JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flag:'wx'});
console.log(JSON.stringify({schema:report.schema,phase,accounts:Object.fromEntries(Object.entries(report.accounts).map(([id,a])=>[id,{
 quantityReview:a.quantityReview.state,blocked:a.blockers.length,manualReleaseReviews:a.duplicateReview.plannedReviewSlots,
 hatchReviews:a.seedPriorities.suggestedHatchReviewCount}])),inventoryApplied:0,automaticActions:false}));
