// A reviewed group count is not proof of a particular individual's identity.
const species=['red','yellow','blue','purple','white','winged','rock','ice'];
const inventoryKinds=new Set(['release','ordinaryRelease','inventoryRelease','hatch','seedDecorated']);
export function rosterReview(changes){
 const census=changes.findLast(e=>e.kind==='inventoryReconcile');
 if(!census)return null;
 const review=changes.findLast(e=>e.kind==='rosterReview'&&e.censusId===census.id);
 if(!review)return null;
 const later=changes.slice(changes.indexOf(review)+1);
 const groups=review.groups.filter(g=>!later.some(e=>inventoryKinds.has(e.kind)&&(e.kind==='release'||e.color===undefined||e.color===g.color)));
 return {censusId:census.id,observedAt:review.observedAt,groups,invalidated:review.groups.length-groups.length,individualsVerified:false};
}
export const groupSpecies=color=>species[color];

// Exact groups independently seen after the census. These are minimum living
// pairs, not complete group counts or native identities.
export function scopedGoldReviews(changes){
 const census=changes.findLast(e=>e.kind==='inventoryReconcile');
 if(!census)return [];
 const reviews=changes.filter(e=>e.kind==='goldRosterReview'&&e.censusId===census.id);
 const groups=new Map();
 for(const e of reviews)for(const g of e.groups){
  const key=[g.color,g.category,g.series].join('|');
  const later=changes.slice(changes.indexOf(e)+1);
  const invalid=later.some(x=>inventoryKinds.has(x.kind)&&(x.kind==='release'||x.color===undefined||x.color===g.color)&&!(x.kind==='inventoryRelease'&&x.releaseDetail?.kind==='ordinary'&&x.releaseDetail.category&&x.releaseDetail.series&&(x.releaseDetail.category!==g.category||x.releaseDetail.series!==g.series)));
  if(invalid)groups.delete(key);
  else groups.set(key,{...g,reviewId:e.id,observedAt:e.observedAt});
 }
 return [...groups.values()];
}
