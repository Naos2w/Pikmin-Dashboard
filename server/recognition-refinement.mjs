// Aggregate offline refinement diagnostics only; no inventory state or identity decisions.
const int=n=>Number.isSafeInteger(n)&&n>=0;
const check=(ok,message)=>{if(!ok)throw Object.assign(new Error(message),{status:400})};
const countKeys=['pages','observations','roadsideCategoryHints','localStickerHints','previousVariantHints','refinedVariantHints','adjacentPairs','previousOverlapSuggested','refinedOverlapSuggested'];
const gateKeys=['no_progress','retry_smaller_scroll','review_partial_overlap','review_contiguous_overlap'];
export function validateRefinement(s,prior){
 check(s?.schema==='recognition-refinement-v1'&&s.source==='archived'&&s.automaticInventory===false&&s.inventoryDeduplicated===false,'Invalid offline refinement');
 check(prior?.schema==='recognition-summary-v1'&&prior.source==='archived'&&prior.automaticInventory===false&&typeof s.evidenceDigest==='string'&&/^[a-f0-9]{64}$/.test(s.evidenceDigest)&&s.evidenceDigest===prior.evidenceDigest,'Refinement requires the same archived evidence');
 check(typeof s.createdAt==='string'&&Number.isFinite(Date.parse(s.createdAt))&&Date.parse(s.createdAt)>=Date.parse(prior.createdAt),'Invalid refinement date');
 const c=s.counts;
 check(c&&countKeys.every(k=>int(c[k]))&&c.pages===prior.counts.pages&&c.observations===prior.counts.cellObservations&&c.adjacentPairs===prior.counts.adjacentPairs&&c.previousVariantHints===prior.counts.variantHints&&c.previousOverlapSuggested===prior.counts.overlapSuggested,'Refinement baseline mismatch');
 check(c.roadsideCategoryHints<=c.observations&&c.refinedVariantHints<=c.roadsideCategoryHints&&c.localStickerHints<=c.refinedVariantHints&&c.refinedOverlapSuggested<=c.adjacentPairs,'Invalid refinement totals');
 const h=s.holdout;
 check(h&&int(h.sampleCount)&&h.sampleCount>0&&h.sampleCount<=c.observations&&h.scope==='ordinary_roadside_different_pages'&&JSON.stringify(h.accounts)==='["c1","c2"]','Invalid evaluation scope');
 const metric=m=>{check(m&&int(m.labeled)&&int(m.predicted)&&int(m.correct)&&m.labeled===h.sampleCount&&m.correct<=m.predicted&&m.predicted<=m.labeled,'Invalid evaluation counts');const round=x=>Math.round(x*10000)/10000;check(m.accuracyOnPredicted===(m.predicted?round(m.correct/m.predicted):null)&&m.coverage===round(m.predicted/m.labeled),'Invalid evaluation rates');return {labeled:m.labeled,predicted:m.predicted,correct:m.correct,accuracyOnPredicted:m.accuracyOnPredicted,coverage:m.coverage}};
 const g=s.captureGate;
 check(g&&gateKeys.every(k=>int(g[k]))&&gateKeys.reduce((n,k)=>n+g[k],0)===c.adjacentPairs&&g.no_progress+g.review_partial_overlap+g.review_contiguous_overlap===c.refinedOverlapSuggested&&g.recommendedScrollHalfPx===267&&g.requiredSharedRows===2,'Invalid capture gate');
 return {schema:s.schema,source:s.source,automaticInventory:false,inventoryDeduplicated:false,createdAt:s.createdAt,evidenceDigest:s.evidenceDigest,counts:Object.fromEntries(countKeys.map(k=>[k,c[k]])),holdout:{sampleCount:h.sampleCount,previous:metric(h.previous),refined:metric(h.refined),accounts:['c1','c2'],scope:h.scope},captureGate:Object.fromEntries([...gateKeys,'recommendedScrollHalfPx','requiredSharedRows'].map(k=>[k,g[k]]))};
}
