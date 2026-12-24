// Disposable local demo: never reads private data or connects to Neon.
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {createRecordServer} from '../server/records.mjs';
import {demo} from './fixtures/demo.mjs';
const port=Number(process.env.QUEUE_DEMO_PORT||8796),origin='http://127.0.0.1:'+port;
const dir=mkdtempSync(join(tmpdir(),'pikmin-queue-demo-')),snapshotPath=join(dir,'snapshots.json'),ledgerPath=join(dir,'operations.json');
const fixture=structuredClone(demo);
fixture.snapshots[0].accounts.main.releaseCandidates.push({color:1,name:'Demo candidate B',series:'Demo',hearts:'1',decorGroup:'ordinary',seriesKey:'ordinary'});
writeFileSync(snapshotPath,JSON.stringify(fixture));
const server=createRecordServer({snapshotPath,ledgerPath,origins:[origin]});
const action=server.listeners('request')[0];
server.removeListener('request',action);
const root=resolve('dist');
server.on('request',(req,res)=>{
 const path=new URL(req.url,origin).pathname;
 if(path.startsWith('/api/'))return action(req,res);
 const file=resolve(root,'.'+(path==='/'?'/index.html':path));
 if(!file.startsWith(root+String.fromCharCode(92))&&!file.startsWith(root+'/')){res.writeHead(403);return res.end();}
 try{const body=readFileSync(file);res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'})[extname(file)]??'application/octet-stream');res.end(body)}
 catch{res.writeHead(404);res.end();}
});
server.listen(port,'127.0.0.1',()=>console.log('Synthetic demo: '+origin));
process.on('exit',()=>rmSync(dir,{recursive:true,force:true}));
