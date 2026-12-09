import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createArchiveReader,readJson,writeNewReport} from '../scripts/offline-report-io.mjs';

test('shared archive reader isolates accounts and rejects invalid names and directory aliases',()=>{
 const dir=mkdtempSync(join(tmpdir(),'pikmin-offline-io-'));
 try{
  mkdirSync(join(dir,'main'));mkdirSync(join(dir,'main','folder.png'));
  writeFileSync(join(dir,'main','count.png'),'fixture');
  const read=createArchiveReader(dir);
  assert.equal(read('main','count.png').toString(),'fixture');
  for(const [a,f] of [['unknown','count.png'],['main','../count.png'],['main','folder.png'],['main','count.txt']]){
   assert.throws(()=>read(a,f),/Invalid/);
  }
  // Windows directory junctions work without elevated symbolic-link privilege.
  symlinkSync(join(dir,'main'),join(dir,'c1'),process.platform==='win32'?'junction':'dir');
  assert.throws(()=>read('c1','count.png'),/without aliases/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('shared writer preserves existing files and parser accepts UTF-8 BOM',()=>{
 const dir=mkdtempSync(join(tmpdir(),'pikmin-offline-output-'));
 try{
  const original=join(dir,'state.json'),out=join(dir,'report.json');
  writeFileSync(original,'\uFEFF{"revision":1}');
  assert.deepEqual(readJson(original),{revision:1});
  writeNewReport(out,{inventoryApplied:0});
  assert.deepEqual(readJson(out),{inventoryApplied:0});
  for(const path of [original,out]){
   const before=readFileSync(path);
   assert.throws(()=>writeNewReport(path,{inventoryApplied:1}),e=>e.code==='EEXIST');
   assert.deepEqual(readFileSync(path),before);
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
});
