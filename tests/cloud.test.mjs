import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {generateKeyPair,SignJWT} from 'jose';
import {createOwnerVerifier,verifierFromEnv,managedIssuerOptions} from '../server/cloud-auth.mjs';
import {createNeonStore} from '../server/neon-store.mjs';
import {handler} from '../server/cloud-handler.mjs';
import {project} from '../server/records.mjs';
import {demo} from './fixtures/demo.mjs';

test('cloud authorization fails closed and verifies signature, issuer, audience, owner and expiry',async()=>{
 const {publicKey,privateKey}=await generateKeyPair('EdDSA');
 const verify=createOwnerVerifier({jwks:publicKey,issuer:'https://auth.example.test',audience:'pikmin',ownerId:'owner'});
 const token=async(sub,exp='2m',audience='pikmin')=>new SignJWT({}).setProtectedHeader({alg:'EdDSA'}).setSubject(sub).setIssuer('https://auth.example.test').setAudience(audience).setIssuedAt().setExpirationTime(exp).sign(privateKey);
 await assert.rejects(verifierFromEnv({})(''),e=>e.status===503);
 await assert.rejects(verify(''),e=>e.status===401);
 assert.equal(await verify('Bearer '+await token('owner')),'owner');
 await assert.rejects(verify('Bearer '+await token('other')),e=>e.status===403);
 await assert.rejects(verify('Bearer '+await token('owner','-1s')),e=>e.status===401);
 await assert.rejects(verify('Bearer '+await token('owner','2m','other')),e=>e.status===401);
});
test('cloud API does not access the database before auth',async()=>{
 let read=0;let output;
 const res={setHeader(){},end(v){output=JSON.parse(v)}};
 await handler('state',{authorize:async()=>{throw Object.assign(new Error('Unauthorized'),{status:401})},store:()=>{read++;throw new Error('unexpected access')}})({method:'GET',headers:{}},res);
 assert.equal(res.statusCode,401);assert.equal(read,0);assert.equal(output.error,'Unauthorized');
});
test('cloud store locks the row, preserves baseKey and idempotency and rolls back stale writes',async()=>{
 let row={snapshots_text:JSON.stringify(demo),operations_text:JSON.stringify({version:1,events:[]}),revision:0};
 let log=[];let before;
 const client={async query(sql,args){log.push(sql);if(sql==='BEGIN'){before={...row};return {}}if(sql==='ROLLBACK'){row=before;return {}}if(sql==='COMMIT')return {};
 if(sql.startsWith('SELECT'))return {rows:[{...row}]};
 if(sql.startsWith('UPDATE')){if(row.revision!==args[2])return {rowCount:0};row={...row,operations_text:args[0],revision:args[1]};return {rowCount:1};}
 throw new Error(sql)},release(){}};
 const store=createNeonStore({query:client.query,connect:async()=>client});
 const initial=await store.state();assert.equal(initial.baseKey,project(demo,[]).baseKey);
 const request={requestId:randomUUID(),baseKey:initial.baseKey,revision:initial.revision,action:{account:'main',kind:'release',candidate:0,marked:true}};
 const first=await store.action(request);assert.equal(first.current.accounts.main.total,initial.current.accounts.main.total-1);assert.equal(row.revision,1);
 assert.ok(log.some(v=>v.endsWith('FOR UPDATE')));
 assert.equal((await store.action(request)).revision,1);
 await assert.rejects(store.action({...request,requestId:randomUUID()}),e=>e.status===409);
 assert.equal(row.revision,1);assert.equal(log.at(-1),'ROLLBACK');
});

test('managed Auth verifies only the exact issuer and origin tied to its JWKS',async()=>{
 const host='https://auth.example.test',base=host+'/dashboard/auth',keys=base+'/.well-known/jwks.json';
 const issuers=managedIssuerOptions(base,keys);
 assert.deepEqual(issuers,[base,host]);
 assert.deepEqual(managedIssuerOptions(host,keys),issuers);
 for(const bad of [host+'/another/auth','https://different.example.test',base+'/'])assert.throws(()=>managedIssuerOptions(bad,keys));
 const {privateKey,publicKey}=await generateKeyPair('EdDSA');
 const {privateKey:foreignKey}=await generateKeyPair('EdDSA');
 const verify=createOwnerVerifier({jwks:publicKey,issuer:issuers,audience:host,ownerId:'owner'});
 const token=(iss,aud=host,sub='owner',key=privateKey,extra={})=>new SignJWT(extra).setProtectedHeader({alg:'EdDSA'}).setIssuer(iss).setAudience(aud).setSubject(sub).setIssuedAt().setExpirationTime('5m').sign(key);
 for(const iss of issuers)assert.equal(await verify('Bearer '+await token(iss)),'owner');
 await assert.rejects(verify('Bearer '+await token(host+'/another/auth')),e=>e.status===401&&e.authCode==='AUTH_ISSUER');
 await assert.rejects(verify('Bearer '+await token(base,'wrong-audience')),e=>e.status===401&&e.authCode==='AUTH_AUDIENCE');
 await assert.rejects(verify('Bearer '+await token(base,host,'different')),e=>e.status===403&&e.authCode==='AUTH_OWNER');
 await assert.rejects(verify('Bearer '+await token(base,host,'owner',privateKey,{role:'anonymous'})),e=>e.status===403&&e.authCode==='AUTH_OWNER');
 await assert.rejects(verify('Bearer '+await token(base,host,'owner',foreignKey)),e=>e.status===401&&e.authCode==='AUTH_SIGNATURE');
});
test('API returns safe verification codes, never token or claim content',async()=>{
 let output,read=0;const res={setHeader(){},end(v){output=JSON.parse(v)}};
 await handler('state',{authorize:async()=>{throw Object.assign(new Error('Issuer mismatch'),{status:401,authCode:'AUTH_ISSUER',payload:{secret:'never-return'}})},store:()=>{read++;throw Error('unexpected')}})({method:'GET',headers:{}},res);
 assert.deepEqual(output,{error:'Issuer mismatch',code:'AUTH_ISSUER'});assert.equal(read,0);
});
