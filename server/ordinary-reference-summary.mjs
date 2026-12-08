// Aggregate family/eye/gray-heart experiments. Never grant release or inventory permission.
const int=x=>Number.isSafeInteger(x)&&x>=0;
const check=(v,m)=>{if(!v)throw Object.assign(new Error(m),{status:400})};
const categories=['bakery','convenience','forest'];
const keys=['pages','observations','ordinaryFamilyHints','reviewFamilyHints','withheldFamilyHints','whiteEyeHints','grayOnlyCandidates','templateCount','categoryTemplateCount','heartTemplateCount'];
export function validateOrdinaryReference(s,prior){
 check(s?.schema==='ordinary-reference-summary-v1'&&s.source==='archived'&&s.automaticInventory===false&&s.scope==='ordinary_family_only_rare_unverified','Invalid reference report');
 check(prior?.schema==='recognition-refinement-v1'&&prior.source==='archived'&&prior.automaticInventory===false&&s.evidenceDigest===prior.evidenceDigest&&/^[a-f0-9]{64}$/.test(s.evidenceDigest),'Same archived evidence required');
 check(typeof s.createdAt==='string'&&Number.isFinite(Date.parse(s.createdAt))&&Date.parse(s.createdAt)>=Date.parse(prior.createdAt),'Invalid report date');
 check(JSON.stringify(s.calibrationAccounts)==='["main"]'&&JSON.stringify(s.evaluationAccounts)==='["c1","c2"]'&&JSON.stringify(s.withheldCategories)==='["forest"]','Invalid experiment scope');
 const c=s.counts;
 check(c&&keys.every(k=>int(c[k]))&&c.pages===prior.counts.pages&&c.observations===prior.counts.observations&&keys.slice(2).every(k=>c[k]<=c.observations),'Invalid reference counts');
 check(c.reviewFamilyHints+c.withheldFamilyHints===c.ordinaryFamilyHints,'Invalid review totals');
 const hc=s.familyHintCounts;
 check(categories.every(k=>int(hc?.[k]))&&categories.reduce((n,k)=>n+hc[k],0)===c.ordinaryFamilyHints&&hc.forest===c.withheldFamilyHints,'Invalid category counts');
 function metric(m){
  check(m&&int(m.labeled)&&int(m.predicted)&&int(m.correct)&&m.labeled>0&&m.labeled<=c.observations&&m.correct<=m.predicted&&m.predicted<=m.labeled,'Invalid benchmark counts');
  const round=x=>Math.round(x*10000)/10000;
  check(m.accuracyOnPredicted===(m.predicted?round(m.correct/m.predicted):null)&&m.coverage===round(m.predicted/m.labeled),'Invalid benchmark rates');
  return Object.fromEntries(['labeled','predicted','correct','accuracyOnPredicted','coverage'].map(k=>[k,m[k]]));
 }
 const e=s.evaluation;check(e&&e.familyByCategory,'Evaluation required');
 const family=metric(e.family);
 const familyByCategory=Object.fromEntries(categories.map(k=>{const x=e.familyByCategory[k];check(x&&int(x.samples),'Missing category evaluation');const result=metric(x.result);check(result.labeled===x.samples,'Invalid sample count');return [k,{samples:x.samples,result}]}));
 for(const k of ['labeled','predicted','correct'])check(categories.reduce((n,id)=>n+familyByCategory[id].result[k],0)===family[k],'Category totals mismatch');
 function paired(name){const p=metric(e[name]?.previous),n=metric(e[name]?.expanded);check(p.labeled===n.labeled,'Paired evaluation requires same samples');return {previous:p,expanded:n};}
 return {schema:s.schema,source:s.source,automaticInventory:false,createdAt:s.createdAt,evidenceDigest:s.evidenceDigest,counts:Object.fromEntries(keys.map(k=>[k,c[k]])),evaluation:{family,familyByCategory,species:paired('species'),hearts:paired('hearts'),speciesRegression:paired('speciesRegression')},withheldCategories:['forest'],familyHintCounts:Object.fromEntries(categories.map(k=>[k,hc[k]])),scope:s.scope,calibrationAccounts:['main'],evaluationAccounts:['c1','c2']};
}
