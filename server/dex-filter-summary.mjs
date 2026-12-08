// Independent archived detail-screen diagnostics, never inventory or exact-variant claims.
const int=n=>Number.isSafeInteger(n)&&n>=0;
const check=(ok,message)=>{if(!ok)throw Object.assign(new Error(message),{status:400})};
const countKeys=['screens','calibrationScreens','validationScreens','singleColorScreens','exactVariantAssigned','noListOrHeaderOnly'];
const groupKeys=['restaurantColors','sweetColors'];
export function validateDexFilterEvidence(s,prior){
 check(s?.schema==='dex-filter-evidence-summary-v1'&&s.source==='archived_detail_screens'&&s.automaticInventory===false&&s.scope==='screen_layout_and_visible_name_cards_only','Invalid detail-screen report');
 check(prior?.schema==='ordinary-reference-summary-v1'&&prior.source==='archived'&&prior.automaticInventory===false,'Prior archive recognition report required');
 // Detail screen evidence is a different corpus from general roster pages; never equate their hashes.
 check(typeof s.evidenceDigest==='string'&&/^[a-f0-9]{64}$/.test(s.evidenceDigest),'Invalid detail evidence digest');
 check(typeof s.createdAt==='string'&&Number.isFinite(Date.parse(s.createdAt))&&Date.parse(s.createdAt)>=Date.parse(prior.createdAt),'Invalid evaluation time');
 const c=s.counts;check(c&&countKeys.every(k=>int(c[k]))&&c.screens>0&&c.screens<=1000&&c.calibrationScreens>0&&c.validationScreens>0&&c.calibrationScreens+c.validationScreens===c.screens&&c.singleColorScreens<=c.screens&&c.noListOrHeaderOnly<=c.screens&&c.exactVariantAssigned===0,'Invalid screen counts');
 const metric=(m,limit)=>{check(m&&int(m.labeled)&&int(m.predicted)&&int(m.correct)&&m.labeled<=limit&&m.correct<=m.predicted&&m.predicted<=m.labeled,'Invalid evaluation counts');return {labeled:m.labeled,predicted:m.predicted,correct:m.correct}};
 const ev=Object.fromEntries(['category','state','selected','listed'].map(k=>[k,metric(s.evaluation?.[k],c.validationScreens)]));
 check(ev.state.labeled===c.validationScreens,'Every validation screen needs a state label');
 const groups=Object.fromEntries(groupKeys.map(k=>{
  const g=s.groups?.[k];check(g&&['screens','visibleCards','colorPresent','loadingOrUnclear'].every(n=>int(g[n]))&&g.screens>0&&g.screens<=c.singleColorScreens&&g.visibleCards<=g.screens*25&&g.colorPresent+g.loadingOrUnclear===g.visibleCards,'Invalid filtered group');
  const selected=metric(g.selected,g.screens),listed=metric(g.listed,g.screens);
  check(selected.labeled===g.screens&&listed.labeled===g.screens,'Missing filter labels');
  return [k,{screens:g.screens,visibleCards:g.visibleCards,colorPresent:g.colorPresent,loadingOrUnclear:g.loadingOrUnclear,selected,listed}];
 }));
 check(groupKeys.reduce((n,k)=>n+groups[k].screens,0)===c.singleColorScreens,'Single-color count mismatch');
 const safety={historicalUnlockIsNotOwnership:true,loadingIsNotDecorated:true,singleColorIsNotExactVariant:true,rareStatusUnverified:true,liveNavigationValidated:false};
 check(Object.keys(safety).every(k=>s.safety?.[k]===safety[k]),'Unsafe inference scope');
 return {schema:s.schema,source:s.source,automaticInventory:false,createdAt:s.createdAt,evidenceDigest:s.evidenceDigest,counts:Object.fromEntries(countKeys.map(k=>[k,c[k]])),evaluation:ev,groups,safety,scope:s.scope};
}
