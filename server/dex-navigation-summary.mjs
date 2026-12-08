// Offline navigation diagnostics only; never authorize a device or mutate inventory.
const int=n=>Number.isSafeInteger(n)&&n>=0;
const check=(v,m)=>{if(!v)throw Object.assign(new Error(m),{status:400})};
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const keys=['replayedTasks','firstPagesForReview','blockedBeforePage','observations','recoveryRequests','acceptedContinuationPages','completeFilteredLists','inventoryApplied'];
const gates=['no_progress','retry_smaller_scroll','review_partial_overlap','review_contiguous_overlap'];
export function validateDexNavigation(s,prior,refinement){
 check(s?.schema==='dex-navigation-summary-v1'&&s.source==='archived_replay_and_separate_overlap_review'&&s.automaticInventory===false&&s.liveNavigationValidated===false,'Invalid navigation scope');
 check(prior?.schema==='dex-scan-replay-summary-v1'&&prior.source==='archived_simulation'&&prior.automaticInventory===false&&s.replayDigest===prior.evidenceDigest,'Replay baseline mismatch');
 check(refinement?.schema==='recognition-refinement-v1'&&refinement.inventoryDeduplicated===false,'Archived overlap review required');
 check(digest(s.evidenceDigest)&&digest(s.replayDigest)&&typeof s.createdAt==='string'&&Number.isFinite(Date.parse(s.createdAt))&&Date.parse(s.createdAt)>=Date.parse(prior.createdAt),'Invalid navigation evidence');
 const c=s.counts,p=prior.counts;check(c&&keys.every(k=>int(c[k]))&&c.replayedTasks===p.review_ready+p.needs_review&&c.firstPagesForReview===p.review_ready&&c.blockedBeforePage===p.needs_review&&c.observations===p.frameAttempts&&c.recoveryRequests+c.firstPagesForReview===c.observations&&c.acceptedContinuationPages===0&&c.completeFilteredLists===0&&c.inventoryApplied===0,'Invalid navigation counts');
 const o=s.overlap;check(o&&int(o.pairs)&&o.pairs===refinement.counts.adjacentPairs&&gates.every(k=>int(o[k]))&&gates.reduce((n,k)=>n+o[k],0)===o.pairs,'Invalid overlap counts');
 const policy={maxFailures:3,maxPages:40,requiresBoundPair:true,requiresTwoStrongRows:true,unknownEndIsIncomplete:true,deviceCommandsEnabled:false};
 check(Object.keys(policy).every(k=>s.policy?.[k]===policy[k]),'Unsafe navigation policy');
 return {schema:s.schema,source:s.source,automaticInventory:false,liveNavigationValidated:false,createdAt:s.createdAt,evidenceDigest:s.evidenceDigest,replayDigest:s.replayDigest,counts:Object.fromEntries(keys.map(k=>[k,c[k]])),overlap:Object.fromEntries(['pairs',...gates].map(k=>[k,o[k]])),policy};
}
