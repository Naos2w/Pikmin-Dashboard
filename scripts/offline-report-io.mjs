// Shared file-only adapter for reconciliation and allocation review.
// Reports and screenshot inputs stay separate from the live record service.
import {readFileSync,writeFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,join,relative,isAbsolute} from 'node:path';

const ACCOUNTS=new Set(['main','c1','c2']);
const PNG_NAME=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}\.png$/;
export const readJson=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));

export function createArchiveReader(directory){
 const root=realpathSync(directory);
 return (account,file)=>{
  if(!ACCOUNTS.has(account)||typeof file!=='string'||!PNG_NAME.test(file))throw Error('Invalid account or evidence filename');
  const expected=resolve(root,account,file),p=realpathSync(join(root,account,file)),rel=relative(root,p);
  if(p!==expected||rel.startsWith('..')||isAbsolute(rel))throw Error('Evidence path must stay inside its account folder without aliases');
  const st=statSync(p);
  if(!st.isFile()||st.size>25*1024*1024)throw Error('Invalid evidence file');
  return readFileSync(p);
 };
}
export function writeNewReport(path,report){
 // No overwrite of another report, original snapshot, operation ledger or inputs.
 writeFileSync(resolve(path),JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flag:'wx'});
}
