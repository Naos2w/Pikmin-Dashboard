import {readFileSync,writeFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {comparisonBaseline,reconcileInventory} from '../server/inventory-reconciliation.mjs';

const readJson=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const usage='Usage: node scripts/reconcile-inventory.mjs baseline PRIVATE_STATE.json | compare PRIVATE_STATE.json PRIVATE_MANUAL.json EVIDENCE_ROOT NEW_REPORT.json [UNIFIED_REVIEW.json]';
const [mode,...args]=process.argv.slice(2);
if((mode==='baseline'&&args.length!==1)||(mode==='compare'&&![4,5].includes(args.length))||!['baseline','compare'].includes(mode))throw new Error(usage);
const state=readJson(args[0]);
if(mode==='baseline'){
 const {accounts,...binding}=comparisonBaseline(state.data,state.events);
 console.log(JSON.stringify(binding,null,2));
}else{
 const manual=readJson(args[1]),root=realpathSync(args[2]),out=resolve(args[3]);
 const readArchive=(account,file)=>{
  const p=realpathSync(join(root,account,file));
  const expected=resolve(root,account,file);
  const rel=relative(root,p);
  if(p!==expected||rel.startsWith('..')||isAbsolute(rel))throw Error('Evidence path must stay in its account folder without aliases');
  const st=statSync(p);
  if(!st.isFile()||st.size>25*1024*1024)throw Error('Invalid evidence file');
  return readFileSync(p);
 };
 const report=reconcileInventory(state.data,state.events,manual,{readArchive,context:args[4]?readFileSync(args[4]):null});
 // Never overwrite inputs, another reconciliation, a snapshot or the ledger.
 writeFileSync(out,JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flag:'wx'});
 console.log(JSON.stringify({schema:report.schema,coverage:report.coverage,hasDifferences:report.hasDifferences,
  hasUnavailableBaselines:report.hasUnavailableBaselines,inventoryApplied:0}));
}
