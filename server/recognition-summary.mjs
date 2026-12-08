// Recognition summaries are diagnostics, never inventory or permission to release.
const int=n=>Number.isSafeInteger(n)&&n>=0;
const check=(v,m)=>{if(!v)throw Object.assign(new Error(m),{status:400})};
const ids=['main','c1','c2'];
const measures=['located','heartCount','goldVisible','favorite','species','category','roadsideVariant'];
const accountKeys=['pages','observations','clipped','speciesHints','categoryHints','variantHints'];
const countKeys=['pages','cellObservations','clipped','speciesHints','favoritePositiveHints','categoryHints','variantHints','adjacentPairs','overlapSuggested'];
export function validateRecognitionSummary(s,archive){
 check(s?.schema==='recognition-summary-v1'&&s.source==='archived'&&s.automaticInventory===false&&s.scope==='visual_suggestions_only','Invalid recognition summary');
 check(typeof s.createdAt==='string'&&Number.isFinite(Date.parse(s.createdAt))&&typeof s.evidenceDigest==='string'&&/^[a-f0-9]{64}$/.test(s.evidenceDigest),'Invalid evidence metadata');
 check(archive?.schema==='inventory-scan-report-v1'&&archive.source==='archived'&&archive.inventoryApplied===false,'Archived baseline required');
 check(countKeys.every(k=>int(s.counts?.[k]))&&s.counts.pages===archive.totals.pages&&s.counts.pages<=3000,'Invalid screenshot counts');
 const n=s.counts.cellObservations;
 check(n<=s.counts.pages*40&&['clipped','speciesHints','favoritePositiveHints','categoryHints','variantHints'].every(k=>s.counts[k]<=n)&&s.counts.variantHints<=s.counts.categoryHints&&s.counts.variantHints<=s.counts.speciesHints&&s.counts.overlapSuggested<=s.counts.adjacentPairs,'Invalid observation totals');
 for(const id of ids){const a=s.accounts?.[id];check(accountKeys.every(k=>int(a?.[k]))&&a.pages===archive.accounts[id].capturedPages&&a.observations<=a.pages*40&&accountKeys.slice(2).every(k=>a[k]<=a.observations),'Invalid account diagnostics');}
 for(const k of accountKeys){const total=ids.reduce((n,id)=>n+s.accounts[id][k],0);check(total===s.counts[k==='observations'?'cellObservations':k],'Account totals mismatch');}
 check(s.counts.adjacentPairs===ids.reduce((n,id)=>n+Math.max(0,s.accounts[id].pages-1),0),'Invalid adjacent pair count');
 check(int(s.sampleCount)&&int(s.variantSampleCount)&&int(s.calibrationTemplates)&&int(s.variantTemplates)&&s.sampleCount>0&&s.variantSampleCount>0&&s.sampleCount<=n&&s.variantSampleCount<=n&&s.calibrationTemplates<=n&&s.variantTemplates<=n,'Invalid sample counts');
 check(JSON.stringify(s.calibrationAccounts)==='["main"]'&&JSON.stringify(s.evaluationAccounts)==='["c1","c2"]','Independent account benchmark required');
 for(const key of measures){
  const m=s.benchmark?.[key],limit=key==='roadsideVariant'?s.variantSampleCount:s.sampleCount;
  check(m&&int(m.labeled)&&int(m.predicted)&&int(m.correct)&&m.labeled<=limit&&m.predicted<=m.labeled&&m.correct<=m.predicted,'Invalid benchmark counts');
  const round=x=>Math.round(x*10000)/10000;
  check(m.accuracyOnPredicted===(m.predicted?round(m.correct/m.predicted):null)&&m.coverage===(m.labeled?round(m.predicted/m.labeled):null),'Invalid benchmark rate');
 }
 // Whitelist aggregates. Never publish raw screenshots, name/location labels, or arbitrary local paths.
 return {schema:s.schema,source:s.source,automaticInventory:false,scope:s.scope,createdAt:s.createdAt,evidenceDigest:s.evidenceDigest,counts:Object.fromEntries(countKeys.map(k=>[k,s.counts[k]])),accounts:Object.fromEntries(ids.map(id=>[id,Object.fromEntries(accountKeys.map(k=>[k,s.accounts[id][k]]))])),benchmark:Object.fromEntries(measures.map(k=>[k,Object.fromEntries(['labeled','predicted','correct','accuracyOnPredicted','coverage'].map(f=>[f,s.benchmark[k][f]]))])),sampleCount:s.sampleCount,variantSampleCount:s.variantSampleCount,calibrationTemplates:s.calibrationTemplates,variantTemplates:s.variantTemplates,calibrationAccounts:['main'],evaluationAccounts:['c1','c2']};
}
