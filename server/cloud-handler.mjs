import pg from 'pg';
import {createNeonStore} from './neon-store.mjs';
import {verifierFromEnv} from './cloud-auth.mjs';

let pool;
function getStore(){
 if(!process.env.DATABASE_URL)throw Object.assign(new Error('雲端資料庫尚未設定。'),{status:503});
 pool??=new pg.Pool({connectionString:process.env.DATABASE_URL,max:2,idleTimeoutMillis:10000,connectionTimeoutMillis:10000,allowExitOnIdle:true});
 return createNeonStore(pool);
}
let verifier;
const verify=header=>(verifier??=verifierFromEnv())(header);
export function handler(kind,{authorize=verify,store=getStore,origin=()=>[process.env.PIKMIN_APP_ORIGIN,...[process.env.VERCEL_URL,process.env.VERCEL_BRANCH_URL].filter(Boolean).map(host=>'https://'+host)].filter(Boolean)}={}){
 return async(req,res)=>{
  const send=(status,value)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.end(JSON.stringify(value))};
  try{
   if(req.method!==(kind==='state'?'GET':'POST'))return send(405,{error:'不支援此方法。'});
   await authorize(req.headers.authorization); // Must succeed before even opening the database.
   if(kind==='state')return send(200,await store().state());
   if(![origin()].flat().filter(Boolean).includes(req.headers.origin)||req.headers['x-pikmin-action']!=='1')return send(403,{error:'來源不允許。'});
   if(!String(req.headers['content-type']??'').startsWith('application/json'))return send(415,{error:'請求格式錯誤。'});
   let body=req.body;
   if(body===undefined){let size=0;const chunks=[];for await(const c of req){const b=Buffer.from(c);size+=b.length;if(size>16384)return send(413,{error:'請求過大。'});chunks.push(b)}body=Buffer.concat(chunks).toString('utf8')}
   const raw=typeof body==='string'?body:JSON.stringify(body);
   if(!raw||Buffer.byteLength(raw)>16384)return send(413,{error:'請求過大或無效。'});
   try{body=JSON.parse(raw)}catch{return send(400,{error:'JSON 格式錯誤。'})}
   return send(200,await store().action(body));
  }catch(e){
   const status=Number.isInteger(e.status)&&e.status>=400&&e.status<=599?e.status:500;
   return send(status,{error:status===500?'雲端服務發生錯誤，請重新整理。':e.message,...(typeof e.authCode==='string'&&/^AUTH_[A-Z_]+$/.test(e.authCode)?{code:e.authCode}:{})});
  }
 };
}
