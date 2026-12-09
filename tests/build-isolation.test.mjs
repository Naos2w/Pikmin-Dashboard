import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {build} from 'vite';

const root=fileURLToPath(new URL('../',import.meta.url));
const source=readFileSync(new URL('../src/local-auth.tsx',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {apiFetch,cloudBuild,CloudGate}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('local adapter preserves fetch arguments and cannot masquerade as cloud gate',async t=>{
 assert.equal(cloudBuild,false);
 const result=new Response('{}'),init={method:'POST',body:'{}',headers:{'X-Pikmin-Action':'1'}};
 const mock=t.mock.method(globalThis,'fetch',async(path,options)=>{
  assert.equal(path,'./api/action');assert.equal(options,init);return result;
 });
 assert.equal(await apiFetch('./api/action',init),result);assert.equal(mock.mock.callCount(),1);
 assert.throws(()=>CloudGate({children:null}),/cannot run in the local build/);
});

test('in-memory production build graphs keep cloud authentication isolated and chunks under 500 kB',async()=>{
 for(const cloud of [false,true]){
  // No copies of private public files and no write to served dist.
  const warnings=[];
  const result=await build({root,configFile:fileURLToPath(new URL(cloud?'../vite.cloud.config.ts':'../vite.config.ts',import.meta.url)),
   publicDir:false,logLevel:'silent',build:{write:false,reportCompressedSize:false,emptyOutDir:false,
    rollupOptions:{onwarn(warning){warnings.push(warning)}}}});
  assert.ok(!warnings.some(w=>w.message.includes('contains an annotation that Rollup cannot interpret')),warnings.map(w=>w.message).join('\n'));
  const chunks=(Array.isArray(result)?result:[result]).flatMap(x=>x.output??[]).filter(x=>x.type==='chunk');
  assert.ok(chunks.length);
  const modules=chunks.flatMap(c=>Object.keys(c.modules)).map(s=>s.replaceAll('\\','/'));
  assert.equal(modules.some(x=>x.endsWith('/src/cloud-auth.tsx')),cloud);
  assert.equal(modules.some(x=>x.endsWith('/src/local-auth.tsx')),!cloud);
  assert.equal(modules.some(x=>x.includes('/node_modules/@neon/auth/')),cloud);
  assert.ok(chunks.every(c=>Buffer.byteLength(c.code)<500000));
  if(cloud)assert.ok(chunks.some(c=>c.name==='react-vendor'));
 }
});
