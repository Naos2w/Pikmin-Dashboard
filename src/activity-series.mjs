// Official 2026 December holiday event, local Taiwan dates.
// Expired events remain recognizable in old seed records, but are not offered
// as the current activity once their date range ends.
const DECEMBER_2026=[
 {id:'handbell',label:'手搖鈴',category:'holiday',colors:[0,1,2,3,4,5,6,7],start:'2026-12-01',end:'2026-12-31'},
 {id:'ornament2025',label:'2025裝飾',category:'holiday',colors:[0,1,2,3,4,5,6,7],start:'2026-12-01',end:'2026-12-31'},
 {id:'ballOrnament',label:'裝飾球',category:'holiday',colors:[0,1,2,3,4,5,6],start:'2026-12-01',end:'2026-12-31'}
];
export const knownActivitySeries=()=>DECEMBER_2026.map(s=>({...s,colors:[...s.colors]}));
export const activitySeries=id=>DECEMBER_2026.find(s=>s.id===id)??null;
export function activitySeriesForLabel(label){
 if(typeof label!=='string')return null;
 const key=label.replace(/\s+/g,'');
 return DECEMBER_2026.find(s=>s.label===key||s.id===key)??null;
}
export function activeActivitySeries(now=new Date()){
 const t=new Date(now).getTime();
 if(!Number.isFinite(t))return [];
 const date=new Date(t+8*3600000).toISOString().slice(0,10);
 return DECEMBER_2026.filter(s=>date>=s.start&&date<=s.end);
}
