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
