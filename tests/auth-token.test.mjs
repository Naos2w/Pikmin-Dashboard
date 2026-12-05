import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {createAuthClient} from '@neon/auth';
import {BetterAuthVanillaAdapter} from '@neon/auth/vanilla/adapters';
import {SignJWT,generateKeyPair} from 'jose';

const source=readFileSync(new URL('../src/auth-token.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {getApiToken}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const good={data:{user:{id:'fixture-user'},session:{token:'a.b.c'}},error:null};
test('reads the signed JWT from the cached managed session rather than token response',async()=>{
  assert.equal(await getApiToken({getSession:async()=>good,token:async()=>{throw new Error('unexpected redundant token call')}}),'a.b.c');
});
test('forces fresh token retrieval when the session has only an opaque session identifier',async()=>{
  const result=await getApiToken({
    getSession:async()=>({data:{user:{id:'fixture-user'},session:{token:'opaque-session-id'}},error:null}),
    token:async(opts)=>{assert.equal(opts.fetchOptions.headers['X-Force-Fetch'],'1');return {data:{token:'x.y.z'},error:null}}
  });
  assert.equal(result,'x.y.z');
});
test('rejects missing sessions and opaque or malformed tokens',async()=>{
  assert.equal(await getApiToken({getSession:async()=>({data:null,error:null}),token:async()=>{throw new Error('must not request anonymous token')}}),null);
  for(const token of ['opaque','a.b','a.b.c.d','a.b.','a.b.c\n']){
    assert.equal(await getApiToken({getSession:async()=>({data:{user:{id:'fixture-user'},session:{token:'opaque'}},error:null}),token:async()=>({data:{token},error:null})}),null);
  }
});
test('installed Neon SDK: cached token response regression with synthetic signed session',async()=>{
  const {privateKey}=await generateKeyPair('EdDSA');
  const jwt=await new SignJWT({}).setProtectedHeader({alg:'EdDSA'}).setSubject('fixture-user').setIssuer('https://auth.example.test').setAudience('fixture').setIssuedAt().setExpirationTime('10m').sign(privateKey);
  const calls=[];
  const original=globalThis.fetch;
  const now=new Date().toISOString();
  globalThis.fetch=async(input,init)=>{
    const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
    assert.equal(url.hostname,'auth.example.test');
    calls.push(url.pathname);
    if(url.pathname.endsWith('/get-session'))return Response.json({user:{id:'fixture-user',email:'fixture@example.test',emailVerified:true,name:'Fixture',createdAt:now,updatedAt:now},session:{id:'fixture-session',userId:'fixture-user',token:'opaque',expiresAt:new Date(Date.now()+3600000).toISOString(),createdAt:now,updatedAt:now}},{headers:{'set-auth-jwt':jwt}});
    if(url.pathname.endsWith('/token'))return Response.json({token:jwt});
    throw new Error('Unexpected endpoint '+url.pathname);
  };
  try{
    const client=createAuthClient('https://auth.example.test/auth',{adapter:BetterAuthVanillaAdapter()});
    const session=await client.getSession();
    assert.equal(session.data?.session?.token,jwt);
    const old=await client.token();
    assert.equal(old.data?.token,undefined,'old token() call receives the cached session rather than the token shape');
    assert.equal(await getApiToken(client),jwt);
    assert.deepEqual(calls,['/auth/get-session']);
  }finally{globalThis.fetch=original}
});

test('refresh bypasses cached JWT only when specifically requested',async()=>{
 let called=0;
 const client={getSession:async()=>good,token:async(opts)=>{called++;assert.equal(opts.fetchOptions.headers['X-Force-Fetch'],'1');return {data:{token:'x.y.z'},error:null}}};
 assert.equal(await getApiToken(client),'a.b.c');assert.equal(called,0);
 assert.equal(await getApiToken(client,true),'x.y.z');assert.equal(called,1);
});
