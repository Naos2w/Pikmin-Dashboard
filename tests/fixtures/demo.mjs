// Synthetic test data. Never commit real player inventory or operation logs.
const z=()=>Array(8).fill(0);
const account=(counts,plantedGold=0)=>({total:counts.reduce((a,b)=>a+b,0),counts,
 currentEventMinimum:z(),seedling:{stored:z(),planted:z(),gold:1,large:0,plantedGold},
 releaseCandidates:[{color:0,name:'Demo candidate',series:'Demo',hearts:'1',decorGroup:'ordinary',seriesKey:'ordinary'}]});
const snap={date:'2025-01-01',at:'2025-01-01T10:00:00+08:00',level:'inventory',note:'Synthetic fixture',
 accounts:{main:account([30,30,30,20,30,15,30,15],1),c1:account([29,30,30,20,30,15,30,15]),c2:account([40,45,45,35,40,30,40,25])}};
export const demo={schemaVersion:1,capacity:300,seedCapacity:30,targets:[40,40,40,20,40,15,40,15],eventTarget:40,reserve:10,lastAttempt:{at:snap.at,status:'complete',detail:'Synthetic fixture'},snapshots:[snap]};
