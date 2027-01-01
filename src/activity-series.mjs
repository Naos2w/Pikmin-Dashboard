// Versioned official activity catalog, local Taiwan dates.
// Append future periods without removing historical series or changing stable IDs.
// Expired events remain recognizable in old seed records, but are not offered
// as the current activity once their date range ends.
const DECEMBER_2026=[
 {id:'handbell',label:'手搖鈴',category:'holiday',colors:[0,1,2,3,4,5,6,7],start:'2026-12-01',end:'2026-12-31'},
 {id:'ornament2025',label:'2025裝飾',category:'holiday',colors:[0,1,2,3,4,5,6,7],start:'2026-12-01',end:'2026-12-31'},
 {id:'ballOrnament',label:'裝飾球',category:'holiday',colors:[0,1,2,3,4,5,6],start:'2026-12-01',end:'2026-12-31'}
];

// https://pikminbloom.com/zh_hant/news/jan27-wagashi
const JANUARY_2027=[
 {id:'wagashi',label:'日式點心',category:'newYear',colors:[0,1,2,3,4,5,6,7],start:'2027-01-01',end:'2027-01-31'},
 {id:'osechi',label:'日式年菜',category:'newYear',colors:[0,1,2,3,4,5,6,7],start:'2027-01-01',end:'2027-01-31'},
 {id:'partyPopper2025',label:'2025派對拉炮',category:'newYear',colors:[0,1,2,3,4,5,6],start:'2027-01-01',end:'2027-01-31'}
];
export const ACTIVITY_CATALOG_VERSION=5;
const periods=[{version:4,series:DECEMBER_2026},{version:5,series:JANUARY_2027}];
let proofVersion=ACTIVITY_CATALOG_VERSION;
export const activityCatalogVersion=()=>proofVersion;
// Only used by the offline synchronous compact proof, never across an await.
// Reconstruct the exact previous catalog before signing a new snapshot.
export function withActivityCatalogVersion(version,fn){
 const previous=proofVersion;
 proofVersion=version??4;
 try{return fn();}finally{proofVersion=previous;}
}
const registry=()=>periods.filter(p=>p.version<=Math.max(4,proofVersion)).flatMap(p=>p.series);
const copy=s=>({...s,colors:[...s.colors]});
export const knownActivitySeries=()=>[...new Map(registry().map(s=>[s.id,s])).values()].map(copy);
export const activitySeries=id=>knownActivitySeries().find(s=>s.id===id)??null;
export function activitySeriesForLabel(label){
 if(typeof label!=='string')return null;
 const key=label.replace(/\s+/g,'');
 return knownActivitySeries().find(s=>s.label===key||s.id===key)??null;
}
export function activeActivitySeries(now=new Date()){
 const t=new Date(now).getTime();
 if(!Number.isFinite(t))return [];
 const date=new Date(t+8*3600000).toISOString().slice(0,10);
 return [...new Map(registry().filter(s=>date>=s.start&&date<=s.end).map(s=>[s.id,s])).values()].map(copy);
}
