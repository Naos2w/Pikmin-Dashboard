// Archive task replay metadata only. No live device control or inventory mutation.
const accounts=['main','c1','c2'],categories=['restaurant','sweet','cafe','water'];
const statuses=['pending','review_ready','needs_review','not_captured'];
const reasons=['wrong_category','list_not_visible','wrong_color','color_not_verified','empty_unverified','model_unclear','duplicate_frame','archive_exhausted'];
const int=x=>Number.isSafeInteger(x)&&x>=0;
const check=(v,m)=>{if(!v)throw Object.assign(new Error(m),{status:400})};
export function validateDexScanReplay(s,prior){
 check(s?.schema==='dex-scan-replay-summary-v1'&&s.source==='archived_simulation'&&s.automaticInventory===false&&s.liveNavigationValidated===false&&s.scope==='four_category_eight_species_review_queue','Invalid replay scope');
 check(prior?.schema==='dex-filter-evidence-summary-v1'&&prior.source==='archived_detail_screens'&&prior.automaticInventory===false,'Detail screen baseline required');
 check(typeof s.evidenceDigest==='string'&&/^[a-f0-9]{64}$/.test(s.evidenceDigest)&&typeof s.createdAt==='string'&&Number.isFinite(Date.parse(s.createdAt))&&Date.parse(s.createdAt)>=Date.parse(prior.createdAt),'Invalid replay evidence');
 const c=s.counts,keys=['plannedTasks',...statuses,'frameAttempts','visibleCardsForReview','exactVariantAssigned','inventoryApplied'];
 check(c&&keys.every(k=>int(c[k]))&&c.plannedTasks===96&&statuses.reduce((n,k)=>n+c[k],0)===96&&c.pending===0&&c.exactVariantAssigned===0&&c.inventoryApplied===0&&c.frameAttempts>=c.review_ready+c.needs_review&&c.frameAttempts<=(c.review_ready+c.needs_review)*3&&c.visibleCardsForReview>=c.review_ready&&c.visibleCardsForReview<=c.review_ready*25&&s.retryLimit===3,'Invalid replay counts');
 const rs=s.reasons;check(reasons.every(k=>int(rs?.[k]))&&reasons.filter(k=>k!=='archive_exhausted').reduce((n,k)=>n+rs[k],0)+c.review_ready===c.frameAttempts&&rs.archive_exhausted>=c.not_captured&&rs.archive_exhausted<=c.not_captured+c.needs_review,'Invalid retry accounting');
 const matrix=Object.fromEntries(accounts.map(a=>[a,Object.fromEntries(categories.map(k=>{
  const v=s.accounts?.[a]?.[k];check(v&&statuses.every(x=>int(v[x]))&&statuses.reduce((n,x)=>n+v[x],0)===8,'Invalid task matrix');
  return [k,Object.fromEntries(statuses.map(x=>[x,v[x]]))];
 }))]));
 for(const k of statuses)check(accounts.reduce((n,a)=>n+categories.reduce((m,t)=>m+matrix[a][t][k],0),0)===c[k],'Task matrix totals mismatch');
 return {schema:s.schema,source:s.source,automaticInventory:false,liveNavigationValidated:false,createdAt:s.createdAt,evidenceDigest:s.evidenceDigest,scope:s.scope,counts:Object.fromEntries(keys.map(k=>[k,c[k]])),reasons:Object.fromEntries(reasons.map(k=>[k,rs[k]])),accounts:matrix,retryLimit:3};
}
