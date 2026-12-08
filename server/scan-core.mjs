import {createHash} from 'node:crypto';
export const ACCOUNT_IDS=['main','c1','c2'];
export const MODES=['quick','incremental','full'];
const int=n=>Number.isSafeInteger(n)&&n>=0;
const sum=a=>a.reduce((s,n)=>s+n,0);
const assert=(ok,message,status=400)=>{if(!ok)throw Object.assign(new Error(message),{status});};
const validDate=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const variantKey=v=>[v.category,v.series,v.species].join('|');
const species=['red','yellow','blue','purple','white','winged','rock','ice'];
const eight=a=>Array.isArray(a)&&a.length===8&&a.every(int);
const seedCount=a=>a?{stored:sum(a.stored)+a.gold+a.large,planted:sum(a.planted)+(a.plantedGold??0)+(a.plantedLarge??0)}:null;
export function scanBaseline(state){
 assert(typeof state?.baseKey==='string'&&int(state.revision)&&state.current?.accounts,'Invalid baseline');
 const census=state.ordinaryRelease?.stale===false?state.ordinaryRelease.projectedCensus:null;
 return {baseKey:state.baseKey,revision:state.revision,snapshotAt:state.current.at||state.current.date,
  accounts:Object.fromEntries(ACCOUNT_IDS.map(id=>{const a=state.current.accounts[id];assert(a&&eight(a.counts)&&sum(a.counts)===a.total,'Invalid baseline account');
   return [id,{total:a.total,counts:a.counts.slice(),seeds:seedCount(a.seedling),variants:census?.accounts[id]?.variants.filter(v=>v.count>0).map(v=>({category:v.category,series:v.series,species:v.species,count:v.count}))??null}]}))};
}
export function createScan({id,mode,source,baseline,createdAt,expectedPages}){
 assert(validId(id)&&MODES.includes(mode)&&['archived','live'].includes(source)&&validDate(createdAt),'Invalid scan metadata');
 assert(typeof baseline?.baseKey==='string'&&int(baseline.revision)&&validDate(baseline.snapshotAt)&&ACCOUNT_IDS.every(a=>baseline.accounts[a]&&int(baseline.accounts[a].total)),'Invalid scan baseline');
 assert(ACCOUNT_IDS.every(a=>int(expectedPages?.[a])&&expectedPages[a]<=1000),'Invalid expected page count');
 return {schema:'inventory-scan-v1',id,mode,source,baseline,createdAt,accounts:Object.fromEntries(ACCOUNT_IDS.map(a=>[a,{expectedPages:expectedPages[a],pages:[]}]))};
}
export function recordPage(job,account,page){
 assert(job.schema==='inventory-scan-v1'&&ACCOUNT_IDS.includes(account),'Invalid job/account');
 assert(int(page.index)&&digest(page.sha256)&&int(page.bytes)&&page.bytes>0&&page.bytes<=25*1024*1024,'Invalid evidence metadata');
 assert(page.index<job.accounts[account].expectedPages,'Page exceeds manifest');
 const a=job.accounts[account],old=a.pages.find(p=>p.index===page.index);
 if(old){assert(old.sha256===page.sha256&&old.bytes===page.bytes,'Evidence changed at an existing checkpoint',409);return job;}
 assert(page.index===a.pages.length,'Non-contiguous capture; resume at first missing page',409);
 a.pages.push({index:page.index,sha256:page.sha256,bytes:page.bytes});
 return job;
}
export function verifyReviewedCensus(c){
 assert(c?.schema==='ordinary-decor-census-v1'&&validDate(c.observedThrough),'Invalid reviewed census');
 for(const id of ACCOUNT_IDS){
  const a=c.accounts?.[id];assert(a&&int(a.rosterTotal)&&int(a.ordinaryDecorated)&&int(a.distinctHeld)&&int(a.duplicates)&&Array.isArray(a.variants),'Invalid reviewed account');
  const seen=new Set();
  for(const v of a.variants){const k=variantKey(v);assert(typeof v.category==='string'&&typeof v.series==='string'&&species.includes(v.species)&&int(v.count)&&!seen.has(k),'Duplicate/invalid variant');seen.add(k);}
  assert(sum(a.variants.map(v=>v.count))===a.ordinaryDecorated&&a.ordinaryDecorated<=a.rosterTotal&&a.variants.filter(v=>v.count>0).length===a.distinctHeld&&a.ordinaryDecorated-a.distinctHeld===a.duplicates,'Census quantities do not reconcile');
 }
 return c;
}
export function verifyDiagnostics(job,d){
 assert(d?.schema==='roster-image-diagnostics-v1','Invalid diagnostics');
 const result={};
 const statuses=['first','exact_duplicate','likely_same_view','likely_overlap','review'];
 for(const id of ACCOUNT_IDS){
  const a=job.accounts[id],diag=d.accounts?.[id];assert(diag?.pages?.length===a.pages.length&&a.pages.length===a.expectedPages,'Incomplete evidence coverage');
  const counts=Object.fromEntries(statuses.map(s=>[s,0]));
  for(let i=0;i<a.pages.length;i++){
   const p=diag.pages[i];assert(p.page===a.pages[i].index&&p.sha256===a.pages[i].sha256&&statuses.includes(p.comparison?.status),'Diagnostic evidence mismatch');
   if(p.comparison.status==='exact_duplicate')assert(p.comparison.matchesPage<i&&a.pages[p.comparison.matchesPage]?.sha256===p.sha256,'Invalid duplicate reference');
   counts[p.comparison.status]++;
  }
  result[id]=counts;
 }
 return result;
}
export function variantDifference(before,after){
 if(!Array.isArray(before)||!Array.isArray(after))return null;
 const old=new Map(before.filter(v=>v.count>0).map(v=>[variantKey(v),v.count]));
 const next=new Map(after.filter(v=>v.count>0).map(v=>[variantKey(v),v.count]));
 const keys=new Set([...old.keys(),...next.keys()]);
 return [...keys].sort().flatMap(key=>{const a=old.get(key)??0,b=next.get(key)??0;return a===b?[]:[{key,before:a,after:b,delta:b-a}];});
}
export function buildArchivedReport(job,census,diagnostics,finishedAt){
 assert(job.source==='archived'&&validDate(finishedAt),'Offline report must be archived');
 verifyReviewedCensus(census);const diag=verifyDiagnostics(job,diagnostics);
 const accounts={};
 for(const id of ACCOUNT_IDS){
  const a=census.accounts[id],b=job.baseline.accounts[id],v=variantDifference(b.variants,a.variants);
  accounts[id]={expectedPages:job.accounts[id].expectedPages,capturedPages:job.accounts[id].pages.length,diagnostics:diag[id],reviewedRoster:a.rosterTotal,baselineRoster:b.total,rosterDelta:a.rosterTotal-b.total,reviewedOrdinary:a.ordinaryDecorated,reviewedUnique:a.distinctHeld,variantDifferenceCount:v?.length??null,variantDifferences:v,coverage:{roster:'manual_archive',ordinary:'manual_archive',colors:'not_rescanned',seeds:'not_rescanned',identity:'not_automatically_recognized'}};
 }
 const report={schema:'inventory-scan-report-v1',id:job.id,mode:job.mode,source:'archived',status:'offline_validated',createdAt:job.createdAt,finishedAt,observedAt:census.observedThrough,baseKey:job.baseline.baseKey,revision:job.baseline.revision,accounts,inventoryApplied:false,automaticRecognition:false};
 report.totals={pages:sum(ACCOUNT_IDS.map(id=>accounts[id].capturedPages)),reviewedRoster:sum(ACCOUNT_IDS.map(id=>accounts[id].reviewedRoster)),reviewedOrdinary:sum(ACCOUNT_IDS.map(id=>accounts[id].reviewedOrdinary)),rosterDelta:sum(ACCOUNT_IDS.map(id=>accounts[id].rosterDelta)),reviewPairs:sum(ACCOUNT_IDS.map(id=>accounts[id].diagnostics.review)),exactDuplicates:sum(ACCOUNT_IDS.map(id=>accounts[id].diagnostics.exact_duplicate)),likelySameViews:sum(ACCOUNT_IDS.map(id=>accounts[id].diagnostics.likely_same_view)),likelyOverlaps:sum(ACCOUNT_IDS.map(id=>accounts[id].diagnostics.likely_overlap))};
 return report;
}
export function assertArchivedReport(report){
 assert(report?.schema==='inventory-scan-report-v1'&&validId(report.id)&&report.source==='archived'&&report.status==='offline_validated'&&MODES.includes(report.mode)&&report.inventoryApplied===false&&report.automaticRecognition===false&&validDate(report.observedAt)&&validDate(report.createdAt)&&validDate(report.finishedAt)&&typeof report.baseKey==='string'&&int(report.revision),'Invalid archived report');
 for(const id of ACCOUNT_IDS){
  const a=report.accounts?.[id];
  assert(a&&int(a.expectedPages)&&a.capturedPages===a.expectedPages&&a.capturedPages<=1000&&int(a.reviewedRoster)&&int(a.baselineRoster)&&a.rosterDelta===a.reviewedRoster-a.baselineRoster&&int(a.reviewedOrdinary)&&a.reviewedOrdinary<=a.reviewedRoster&&a.coverage?.identity==='not_automatically_recognized','Invalid archived account');
  const keys=['first','exact_duplicate','likely_same_view','likely_overlap','review'];
  assert(keys.every(k=>int(a.diagnostics?.[k]))&&sum(keys.map(k=>a.diagnostics[k]))===a.capturedPages,'Invalid image counters');
 }
 const t=report.totals;
 for(const [k,v] of Object.entries({pages:sum(ACCOUNT_IDS.map(id=>report.accounts[id].capturedPages)),reviewedRoster:sum(ACCOUNT_IDS.map(id=>report.accounts[id].reviewedRoster)),reviewedOrdinary:sum(ACCOUNT_IDS.map(id=>report.accounts[id].reviewedOrdinary)),rosterDelta:sum(ACCOUNT_IDS.map(id=>report.accounts[id].rosterDelta)),reviewPairs:sum(ACCOUNT_IDS.map(id=>report.accounts[id].diagnostics.review)),exactDuplicates:sum(ACCOUNT_IDS.map(id=>report.accounts[id].diagnostics.exact_duplicate)),likelySameViews:sum(ACCOUNT_IDS.map(id=>report.accounts[id].diagnostics.likely_same_view)),likelyOverlaps:sum(ACCOUNT_IDS.map(id=>report.accounts[id].diagnostics.likely_overlap))}))assert(t?.[k]===v,'Invalid report totals');
 assert(Buffer.byteLength(JSON.stringify(report))<=150000,'Report too large');
 return report;
}
export const reportHash=r=>createHash('sha256').update(JSON.stringify(r)).digest('hex');

export function planScan(mode,baseline,current,events=[]){
 assert(MODES.includes(mode)&&baseline?.accounts&&current?.accounts&&Array.isArray(events),'Invalid scan plan');
 const accounts={};
 for(const id of ACCOUNT_IDS){
  const before=baseline.accounts[id],after=current.accounts[id];
  assert(before&&after&&eight(before.counts)&&eight(after.counts),'Invalid account summary');
  const changedColors=species.filter((_,i)=>before.counts[i]!==after.counts[i]);
  const changes=variantDifference(before.variants,after.variants);
  const active=events.filter(e=>e.account===id&&['collect','plant','hatch','release','ordinaryRelease','seedIdentify','seedDecorated','undo'].includes(e.kind));
  const targetCategories=Array.from(new Set([...(changes??[]).map(v=>v.key.split('|')[0]),...active.map(e=>e.decorResult?.category??e.category??e.seedDetail?.category).filter(x=>typeof x==='string')])).sort();
  const unknown=active.some(e=>['hatch','release','undo'].includes(e.kind)&&!(e.kind==='hatch'&&e.currentEvent===true));
  accounts[id]={ledgerDelta:after.total-before.total,changedColors,targetCategories,summaryChecks:['total','eightColors','seedlings','planted','dex'],
   scanScope:mode==='quick'?'summary':mode==='full'?'all_roster':unknown||changes===null?'expand_if_unresolved':'targeted',
   requiredReview:mode!=='quick'&&unknown};
 }
 return {mode,source:'ledger_plan_not_live_observation',accounts,notes:['Inventory equality alone cannot prove individual identity or absence of changes.','Recheck mismatches and unknown identities against game screenshots before approving a new snapshot.']};
}
