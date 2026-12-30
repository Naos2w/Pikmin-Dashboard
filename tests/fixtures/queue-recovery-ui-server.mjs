// Manual browser regression: node tests/fixtures/queue-recovery-ui-server.mjs
// Uses only the synthetic demo, never the production records service or Neon.
import {createServer} from 'vite';
import {demo} from './demo.mjs';
import {project,transact} from '../../server/records.mjs';
import {newQueue,appendActions,prepareCommit,eventIdFor} from '../../src/mutation-queue.mjs';

const initial=project(demo,[]);
const collect={account:'main',kind:'collect',seedType:'normal',color:0,seedDetail:{category:'restaurant',series:'chefHat',knownColor:0}};
const desktopId='desktop-fixture-001';
const source=appendActions(newQueue('main','all',desktopId,initial),[
 {account:'main',kind:'completeRecommendation',planDate:'2025-01-01',recommendationId:'release-group:ordinary:restaurant|chefHat|yellow:1',confirmed:true},
 collect,
 {account:'main',kind:'plant',seedType:'normal',color:0,seedId:eventIdFor(desktopId,1)},
 {account:'c1',kind:'plant',seedType:'gold',seedId:'missing-fixture-seed'},
 {account:'c2',kind:'completeRecommendation',planDate:'2025-01-01',recommendationId:'past:p132',confirmed:true},
 {...collect,account:'c2'}
]);
const phone=appendActions(newQueue('main','all','phone-fixture-001',initial),[{...collect,account:'c1'}]);
const state=transact(demo,[],prepareCommit(phone,initial).submission).state;
const server=await createServer({
 server:{host:'127.0.0.1',port:8793,strictPort:true},
 plugins:[{name:'recovery-test-fixture',configureServer(s){
  s.middlewares.use('/__queue_recovery_fixture',(_req,res)=>{
   res.setHeader('Content-Type','application/json');
   res.end(JSON.stringify({state,source}));
  });
 }}]
});
await server.listen();
console.log('Offline recovery fixture: http://127.0.0.1:8793/tests/fixtures/queue-recovery-ui.html');
