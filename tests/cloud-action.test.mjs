import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateKeyPair,SignJWT} from 'jose';
import ts from 'typescript';
import {deploymentOrigins,checkActionOrigin} from '../server/cloud-origin.mjs';
import {handler} from '../server/cloud-handler.mjs';
import {createOwnerVerifier} from '../server/cloud-auth.mjs';

const source=readFileSync(new URL('../src/auth-response.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {loginFailureMessage}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

const production='https://dashboard.example.test';
const env={VERCEL_ENV:'production',VERCEL_URL:'dashboard-unique.vercel.app',VERCEL_BRANCH_URL:'dashboard-git-main.vercel.app',VERCEL_PROJECT_PRODUCTION_URL:'dashboard.example.test'};
const headers={origin:production,'sec-fetch-site':'same-origin','x-pikmin-action':'1','content-type':'application/json'};

test('production domain is trusted separately from Vercel generated deployment and branch URLs',()=>{
 assert.deepEqual(deploymentOrigins(env),['https://dashboard-unique.vercel.app','https://dashboard-git-main.vercel.app',production]);
 assert.equal(checkActionOrigin(headers,deploymentOrigins(env)),null);
 assert.ok(!deploymentOrigins({...env,VERCEL_ENV:'preview'}).includes(production));
});
test('normalizes configured origin without accepting arbitrary hosts, paths, or credentials',()=>{
 const allowed=deploymentOrigins({PIKMIN_APP_ORIGIN:' '+production+'/ '});
 assert.deepEqual(allowed,[production]);
 for(const origin of ['https://foreign.example.test',production+'.evil.test','http://dashboard.example.test','null',undefined]){
  assert.equal(checkActionOrigin({...headers,origin,host:'dashboard.example.test','x-forwarded-host':'dashboard.example.test'},allowed).code,'ACTION_ORIGIN');
 }
 for(const PIKMIN_APP_ORIGIN of [production+'/path',production+'?x=1',production+'#x','https://user:pass@dashboard.example.test','http://dashboard.example.test']){
  assert.deepEqual(deploymentOrigins({PIKMIN_APP_ORIGIN}),[]);
 }
 assert.equal(checkActionOrigin({...headers,'sec-fetch-site':'cross-site'},allowed).code,'ACTION_ORIGIN');
 assert.equal(checkActionOrigin({...headers,'x-pikmin-action':undefined},allowed).code,'ACTION_HEADER');
});
test('action 403 does not invalidate a valid session; real auth failures still do',()=>{
 for(const code of ['ACTION_ORIGIN','ACTION_HEADER',undefined]){
  assert.equal(loginFailureMessage(403,code,'POST'),null);
 }
 assert.match(loginFailureMessage(403,'AUTH_OWNER','POST'),/AUTH_OWNER/);
 assert.match(loginFailureMessage(401,'AUTH_EXPIRED','POST'),/AUTH_EXPIRED/);
 assert.match(loginFailureMessage(403,undefined,'GET'),/AUTH_REJECTED/);
 assert.equal(loginFailureMessage(409,'CONFLICT','POST'),null);
 assert.equal(loginFailureMessage(200,undefined,'POST'),null);
});
test('owner can write from production alias; origin and authorization failures cannot reach store',async()=>{
 const {publicKey,privateKey}=await generateKeyPair('EdDSA');
 const issuer='https://auth.example.test/dashboard/auth',audience='https://auth.example.test';
 const authorize=createOwnerVerifier({jwks:publicKey,issuer,audience,ownerId:'owner'});
 const jwt=sub=>new SignJWT({}).setProtectedHeader({alg:'EdDSA'}).setSubject(sub).setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime('5m').sign(privateKey);
 const owner=await jwt('owner'),other=await jwt('different-user');
 let writes=0;
 const action={requestId:'fixture-request',baseKey:'fixture',revision:0,action:{kind:'collect',account:'main',seedType:'normal',color:2}};
 const invoke=async(extra={},token=owner)=>{
  let payload;
  const res={setHeader(){},end(body){payload=JSON.parse(body)}};
  await handler('action',{authorize,origin:()=>deploymentOrigins(env),store:()=>({action:async body=>{writes++;assert.deepEqual(body,action);return {revision:1}}})})({method:'POST',headers:{...headers,authorization:'Bearer '+token,...extra},body:action},res);
  return {status:res.statusCode,payload};
 };
 assert.deepEqual(await invoke(),{status:200,payload:{revision:1}});
 const denied=await invoke({origin:'https://foreign.example.test'});
 assert.equal(denied.status,403);assert.equal(denied.payload.code,'ACTION_ORIGIN');
 const noHeader=await invoke({'x-pikmin-action':undefined});
 assert.equal(noHeader.status,403);assert.equal(noHeader.payload.code,'ACTION_HEADER');
 const wrongOwner=await invoke({},other);
 assert.equal(wrongOwner.status,403);assert.equal(wrongOwner.payload.code,'AUTH_OWNER');
 assert.equal((await invoke({authorization:undefined})).status,401);
 assert.equal(writes,1);
});
