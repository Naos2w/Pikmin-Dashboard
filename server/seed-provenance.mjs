import {isCatalogCategory,isCatalogVariant,CATALOG} from '../src/decor-catalog.mjs';
const ids=['main','c1','c2'];
const types=['normal','gold','large'];
const colorValid=c=>Number.isInteger(c)&&c>=0&&c<8;
const fail=(m,status=409)=>{throw Object.assign(new Error(m),{status})};
const assert=(v,m,status)=>{if(!v)fail(m,status)};
const clean=(x,max=120)=>typeof x==='string'?x.trim().slice(0,max):'';
export const blankSeedDetails=()=>Object.fromEntries(ids.map(id=>[id,[]]));
const stageValid=s=>s==='stored'||s==='planted';
const species=['red','yellow','blue','purple','white','winged','rock','ice'];
// Import only complete, source-bound smart snapshots into the derived ledger baseline.
// These are snapshot-scoped record IDs, never permanent in-game IDs.
export function smartSeedBaseline(snapshot,account,seedCapacity){
 const a=snapshot.accounts[account],smart=snapshot.smartManagement;
 if(smart?.schema!=='smart-inventory-v1'||(!smart.accounts?.[account]&&a.seedling))return null;
 const s=smart.accounts?.[account];
 assert(s&&Array.isArray(s.seedlings)&&Number.isInteger(s.stored)&&Number.isInteger(s.planted)&&s.stored>=0&&s.planted>=0&&s.stored<=seedCapacity&&s.seedlings.length===s.stored+s.planted&&Number.isFinite(Date.parse(s.observedAt)),'智慧花苗基準不完整。',409);
 const buckets={stored:Array(8).fill(0),planted:Array(8).fill(0),gold:0,large:0,plantedGold:0,plantedLarge:0},items=[],seen=new Set();
 for(const x of s.seedlings){
  assert(typeof x.id==='string'&&/^[sg][1-9][0-9]*$/.test(x.id)&&!seen.has(x.id)&&typeof x.planted==='boolean'&&typeof x.ready==='boolean'&&(!x.ready||x.planted)&&x.id.startsWith(x.planted?'g':'s'),'智慧花苗身分或狀態不符。',409);
  seen.add(x.id);
  const stage=x.planted?'planted':'stored',special=x.species==='gold'||x.species==='large',color=species.indexOf(x.species),type=special?x.species:'normal';
  assert(special?x.category==='event'&&typeof x.series==='string'&&x.series.trim():color>=0&&isCatalogCategory(x.category),'智慧花苗來源或顏色無效。',409);
  if(special)buckets[x.planted?(type==='gold'?'plantedGold':'plantedLarge'):type]++;else buckets[stage][color]++;
  const checked=detail({category:x.category,series:special?x.series:null,note:'歷史盤點 #'+x.id,knownColor:special?null:color},type,special?null:color);
  items.push({id:'baseline-'+x.id,seedType:type,color:special?null:color,stage,detail:checked,recordedAt:s.observedAt});
 }
 assert(items.filter(x=>x.stage==='stored').length===s.stored&&items.filter(x=>x.stage==='planted').length===s.planted,'智慧花苗分組數量不符。',409);
 if(a.seedling){
  const f=a.seedling;
  assert(['stored','planted'].every(k=>Array.isArray(f[k])&&f[k].length===8&&f[k].every((n,i)=>n===buckets[k][i]))&&['gold','large','plantedGold','plantedLarge'].every(k=>(f[k]??0)===buckets[k]),'花苗數量與智慧盤點不一致。',409);
 }
 return {buckets,items};
}
export function seedBucketCount(a,type,color,stage){
 const f=a.seedling;if(!f)return 0;
 if(type==='normal')return f[stage]?.[color]??0;
 return f[type==='gold'?(stage==='planted'?'plantedGold':'gold'):(stage==='planted'?'plantedLarge':'large')]??0;
}
const matches=(p,type,color,stage)=>p.seedType===type&&p.stage===stage&&(type!=='normal'||p.color===color);
function detail(x,type,color){
 assert(x&&typeof x==='object'&&!Array.isArray(x),'花苗來源格式錯誤。',400);
 const category=x.category,series=clean(x.series,80),note=clean(x.note);
 assert(isCatalogCategory(category)||category==='event'||category==='other','花苗來源分類無效。',400);
 const knownColor=type==='normal'?color:x.knownColor??null;
 assert(knownColor===null||colorValid(knownColor),'花苗顏色不正確。',400);
 if(isCatalogCategory(category)){
  if(series){
   assert(isCatalogVariant(category,series,knownColor),'飾品款式與花苗分類或顏色不相符。',400);
   assert(!CATALOG.some(v=>v.category===category&&v.series===series&&v.kind==='rare'),'稀有升級不是普通花苗來源，請記錄原始分類。',400);
  }
 }else if(category==='event')assert(series.length>0,'請輸入活動飾品系列。',400);
 else assert(note||series,'請輸入可辨識的來源說明。',400);
 return {category,series:series||null,note,knownColor};
}
function result(x,color){
 if(x===undefined)return undefined; // Legacy form / old operations keep existing conservative semantics.
 assert(x&&typeof x==='object'&&['unknown','unadorned','decorated'].includes(x.status),'孵化結果格式無效。',400);
 if(x.status!=='decorated')return {status:x.status};
 assert(colorValid(color)&&isCatalogVariant(x.category,x.series,color),'實際飾品與圖鑑顏色不相符。',400);
 assert(CATALOG.some(v=>v.category===x.category&&v.series===x.series&&v.kind!=='rare'),'稀有升級須另行核對，不在一般孵化登記內。',400);
 return {status:'decorated',category:x.category,series:x.series};
}
export function normalizeInventoryReconcile(x,d,now,state){
 assert(x.confirmed===true&&x.completeCensus===true,'必須確認完整實物盤點。',400);
 const observed=Date.parse(x.observedAt);
 assert(Number.isFinite(observed)&&observed<=Date.parse(now)&&observed>=Date.parse(state.current.at||state.current.date),'盤點時間無效。',409);
 assert(!state.history.some(e=>e.account===x.account&&!e.undone&&!e.archived&&Date.parse(e.at)>observed),'盤點後已有操作，請重新核對。',409);
 assert(Array.isArray(x.counts)&&x.counts.length===8&&x.counts.every(n=>Number.isSafeInteger(n)&&n>=0)&&x.counts.reduce((a,b)=>a+b,0)<=d.capacity,'盤點庫存數量無效。',400);
 assert(typeof x.evidence==='string'&&x.evidence.trim()&&x.evidence.length<=240,'需要盤點佐證。',400);
 assert(Array.isArray(x.seeds)&&x.seeds.length<=d.seedCapacity+20,'盤點花苗數量無效。',400);
 const buckets={stored:Array(8).fill(0),planted:Array(8).fill(0),gold:0,large:0,plantedGold:0,plantedLarge:0};
 const seeds=x.seeds.map(s=>{
  assert(s&&types.includes(s.seedType)&&stageValid(s.stage)&&typeof s.ready==='boolean'&&(!s.ready||s.stage==='planted')&&(s.seedType!=='normal'||colorValid(s.color)),'盤點花苗格式錯誤。',400);
  const color=s.seedType==='normal'?s.color:null;
  const checked=detail(s.detail,s.seedType,color);
  if(s.seedType==='normal')buckets[s.stage][color]++;else buckets[s.stage==='stored'?s.seedType:s.seedType==='gold'?'plantedGold':'plantedLarge']++;
  return {seedType:s.seedType,color,stage:s.stage,ready:s.ready,detail:checked};
 });
 assert(seeds.filter(s=>s.stage==='stored').length<=d.seedCapacity,'花苗盤點超過容量。',400);
 return {account:x.account,kind:'inventoryReconcile',observedAt:new Date(observed).toISOString(),evidence:x.evidence.trim(),counts:[...x.counts],buckets,seeds,summary:'實物盤點校正（個體待核對）'};
}
export function normalizeSeedAction(x,op,state){
 if(x.kind==='seedIdentify'){
  assert(types.includes(x.seedType)&&stageValid(x.stage)&&(x.seedType!=='normal'||colorValid(x.color)),'請選擇現有花苗的類型、顏色及狀態。',400);
  return {account:x.account,kind:'seedIdentify',seedType:x.seedType,color:x.seedType==='normal'?x.color:undefined,stage:x.stage,seedDetail:detail(x.seedDetail,x.seedType,x.color),summary:'辨識花苗來源'};
 }
 if(x.kind==='seedDecorated'){
  const item=state.seedDetails?.[x.account]?.find(p=>p.id===x.seedId);
  assert(item&&item.stage==='hatched'&&item.result?.status==='unadorned'&&!item.currentEvent&&!item.identityUncertain,'此個體沒有可連動的未佩戴孵化紀錄。');
  assert(x.confirmed===true,'請先確認遊戲已實際取得飾品。',400);
  const actual=result({status:'decorated',category:x.category,series:x.series},item.hatchedColor);
  assert(item.detail.category==='other'||item.detail.category===actual.category,'與原花苗來源分類不符，請先核對。');
  return {account:x.account,kind:'seedDecorated',seedId:item.id,hatchRecordId:item.hatchRecordId,color:item.hatchedColor,decorResult:actual,summary:'取得飾品 · '+actual.category+' / '+actual.series};
 }
 if(!['collect','plant','hatch'].includes(x.kind))return op;
 if(x.kind==='collect'&&x.seedDetail!==undefined)op.seedDetail=detail(x.seedDetail,x.seedType,x.color);
 if(x.kind!=='collect'&&x.seedId!==undefined){assert(typeof x.seedId==='string'&&x.seedId.length<=100,'花苗識別碼無效。',400);op.seedId=x.seedId;}
 if(x.kind==='hatch'){
  const actual=result(x.decorResult,x.color);
  assert(!x.currentEvent||!actual||actual.status==='unknown','當期活動孵化不得當作普通飾品。',400);
  if(actual)op.decorResult=actual;
 }
 if(op.seedDetail)op.summary+=' · '+(op.seedDetail.series??op.seedDetail.category);
 return op;
}
// Applied during replay BEFORE the legacy quantity update. Tagged records are a subset of the original bucket,
// never extra seedlings. Any old client consuming an untracked seed must leave tracked seeds accounted for.
export function applySeedDetails(a,items,op){
 if(op.kind==='inventoryReconcile'){
  for(const p of items){
   if(stageValid(p.stage)){p.priorStage=p.stage;p.stage='reconciled';p.reconciledAt=op.at;}
   else if(p.stage==='hatched'&&p.result?.status!=='decorated')p.identityUncertain=true;
  }
  for(const [i,s] of op.seeds.entries())items.push({...structuredClone(s),id:op.id+'-s'+(i+1),recordedAt:op.observedAt});
  return;
 }
 if(op.kind==='seedIdentify'||(op.kind==='collect'&&op.seedDetail)){
  const stage=op.kind==='collect'?'stored':op.stage;
  assert(types.includes(op.seedType)&&stageValid(stage),'花苗紀錄格式錯誤。');
  if(op.kind==='seedIdentify'){
   const tracked=items.filter(p=>matches(p,op.seedType,op.color,stage)).length;
   assert(seedBucketCount(a,op.seedType,op.color,stage)>tracked,'沒有尚未辨識的對應花苗。');
  }
  assert(!items.some(x=>x.id===op.id),'花苗已登記。');
  const checked=detail(op.seedDetail,op.seedType,op.color);
  items.push({id:op.id,seedType:op.seedType,color:op.seedType==='normal'?op.color:null,stage,detail:checked,recordedAt:op.at});
  return;
 }
 if(op.kind==='seedDecorated'){
  const item=items.find(p=>p.id===op.seedId);
  assert(item&&item.stage==='hatched'&&item.result?.status==='unadorned'&&!item.currentEvent&&!item.identityUncertain&&item.hatchedColor===op.color,'孵化紀錄已變更。');
  item.result=result(op.decorResult,op.color);item.decoratedAt=op.at;return;
 }
 if(op.kind==='inventoryRelease'){
  // A quantity-only release cannot identify which linked hatch was removed.
  // Preserve its history but never let an ambiguous individual be recorded as a new decor.
  if(!op.releaseDetail?.candidateId&&['unknown','unadorned'].includes(op.releaseDetail?.kind))
   for(const p of items)if(p.stage==='hatched'&&p.hatchedColor===op.color&&!p.currentEvent&&p.result?.status!=='decorated')p.identityUncertain=true;
  return;
 }
 if(op.kind!=='plant'&&op.kind!=='hatch')return;
 const stage=op.kind==='plant'?'stored':op.source;
 const tagged=items.filter(p=>matches(p,op.seedType,op.color,stage));
 const bucket=seedBucketCount(a,op.seedType,op.color,stage);
 if(op.seedId){
  const p=tagged.find(x=>x.id===op.seedId);assert(p,'指定花苗不在此帳號、類型或狀態。');
  if(op.kind==='plant'){p.stage='planted';p.plantedAt=op.at;}
  else{
   assert(p.detail.knownColor===null||p.detail.knownColor===op.color,'孵化顏色與已確認的花苗顏色不符。');
   if(op.decorResult?.status==='decorated'&&isCatalogCategory(p.detail.category))assert(p.detail.category===op.decorResult.category,'孵化飾品與已知來源不符。');
   if(op.currentEvent)assert(!isCatalogCategory(p.detail.category),'普通來源花苗不能登記為當期活動。');
   if(op.decorResult?.status==='decorated')assert(p.detail.category!=='event','活動來源不能登記為普通飾品。');
   p.stage='hatched';p.hatchRecordId=op.id;p.hatchedAt=op.at;p.hatchedColor=op.color;p.currentEvent=op.currentEvent;if(op.eventSeries)p.eventSeries=op.eventSeries;p.result=op.decorResult??{status:'unknown'};
  }
 }else if(tagged.length>0)assert(bucket>tagged.length,'此區花苗均已辨識，請選擇指定花苗，避免重複扣減。');
}
export function validateSeedDetails(a,items){
 for(const type of types)for(const stage of ['stored','planted'])for(const color of type==='normal'?[0,1,2,3,4,5,6,7]:[null]){
  assert(items.filter(p=>matches(p,type,color,stage)).length<=seedBucketCount(a,type,color,stage),'已辨識花苗超過現有庫存。');
 }
}
