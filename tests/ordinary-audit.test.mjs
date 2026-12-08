import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/ordinary-audit-model.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {parseCensus,readAudit,missingVariants,liveRows,friendshipLabel}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const row=(category,series,species,count,nonfavoriteExtra=0,protectedOrFavorite=null)=>({category,series,species,count,extra:Math.max(0,count-1),nonfavoriteExtra,protectedOrFavorite});
const account=variants=>{
 const ordinaryDecorated=variants.reduce((n,v)=>n+v.count,0);
 const distinctHeld=variants.filter(v=>v.count>0).length,duplicates=ordinaryDecorated-distinctHeld,nonfavoriteCandidates=variants.reduce((n,v)=>n+v.nonfavoriteExtra,0);
 return {rosterTotal:ordinaryDecorated+1,ordinaryDecorated,distinctHeld,duplicates,nonfavoriteCandidates,favoriteOrProtectedDuplicates:duplicates-nonfavoriteCandidates,otherOrUnadorned:1,variants};
};
function fixture(){
 const accounts={
  main:account([row('roadside','greenSticker','red',2,1,1),row('roadside','blueSticker','red',1),row('park','threeLeaf','yellow',2,0,2),row('park','fourLeaf','yellow',1),row('sweet','macaron','rock',1)]),
  c1:account([row('roadside','greenSticker','red',1),row('restaurant','chefHat','blue',1),row('italian','observedDesign','ice',1)]),
  c2:account([row('roadside','coin','red',1),row('park','fourLeaf','red',1)])
 };
 const t={rosterTotal:0,ordinaryDecorated:0,distinctHeldSum:0,duplicates:0,nonfavoriteCandidates:0,protectedDuplicates:0,otherOrUnadorned:0};
 for(const a of Object.values(accounts)){t.rosterTotal+=a.rosterTotal;t.ordinaryDecorated+=a.ordinaryDecorated;t.distinctHeldSum+=a.distinctHeld;t.duplicates+=a.duplicates;t.nonfavoriteCandidates+=a.nonfavoriteCandidates;t.protectedDuplicates+=a.favoriteOrProtectedDuplicates;t.otherOrUnadorned+=a.otherOrUnadorned;}
 const individual=(name,favorite,enabled)=>({name,discovered:'2026-12-01',steps:5,favorite,visibleFriendship:'4 red',addToSquadEnabled:enabled});
 return {ordinaryVariantCensus:{schema:'ordinary-decor-census-v1',observedFrom:'2026-12-08T11:00:00+08:00',observedThrough:'2026-12-08T12:00:00+08:00',accounts,totals:t},ordinaryReleaseReview:{cloudBaseRevision:'4',accounts:{main:{candidates:[{id:'demo-1',category:'roadside',series:'greenSticker',species:'red',displayName:'測試',location:'測試地點',stageOneShortlist:true}],stageOneCount:1},c1:{candidates:[],stageOneCount:0},c2:{candidates:[],stageOneCount:0}},priorityLiveVerification:{observedThrough:'2026-12-08T13:00:00+08:00',groups:[{account:'main',species:'red',variant:'greenSticker',keeper:individual('保留',true,true),candidates:[individual('候選',false,true)]}],accountSummary:{main:{reviewed:1,priority:1,deferred:0},c1:{reviewed:0,priority:0,deferred:0},c2:{reviewed:0,priority:0,deferred:0}}}},roadsideAudit:{accounts:{main:{dexTotal:100}}}};
}
test('ordinary census reconciles exact variants, rare clovers, duplicates and account totals',()=>{
 const f=fixture(),v=readAudit(f,4,'2026-12-06T00:00:00+08:00');
 assert.ok(v);assert.equal(v.stale,false);assert.equal(v.census.accounts.main.duplicates,2);assert.equal(v.dex.main,100);
 const m=missingVariants(v,'main');assert.equal(m.filter(x=>x.scope==='verified').length,30);
 assert.ok(m.some(x=>x.category==='roadside'&&x.series==='coin'&&x.species==='red'));
 assert.ok(m.some(x=>x.category==='park'&&x.series==='fourLeaf'&&x.species==='red'&&x.scope==='clue'));
 assert.ok(!m.some(x=>x.category==='italian'));
 assert.ok(!m.some(x=>x.category==='park'&&x.series==='threeLeaf'&&x.species==='yellow'));
 assert.equal(liveRows(v.review,'main').length,1);assert.equal(liveRows(v.review,'main')[0].priority,true);
 assert.equal(friendshipLabel('4 red with initial gold progress'),'4 紅心・初期金心');
});
test('bad counts and duplicate variant keys are rejected, not silently treated as missing',()=>{
 const f=fixture();f.ordinaryVariantCensus.accounts.main.variants[0].count++;
 assert.equal(parseCensus(f.ordinaryVariantCensus),null);
 const g=fixture();g.ordinaryVariantCensus.accounts.main.variants.push(structuredClone(g.ordinaryVariantCensus.accounts.main.variants[0]));
 assert.equal(parseCensus(g.ordinaryVariantCensus),null);
});
test('changed ledger revision marks archived audit stale, newer snapshot supersedes it',()=>{
 const f=fixture();assert.equal(readAudit(f,5,'2026-12-06T00:00:00+08:00').stale,true);
 assert.equal(readAudit(f,null,'2026-12-06T00:00:00+08:00').stale,true);
 assert.equal(readAudit(f,4,'2026-12-09T00:00:00+08:00'),null);
});
test('inconsistent live candidate status is not shown as verified',()=>{
 const f=fixture();f.ordinaryReleaseReview.priorityLiveVerification.groups[0].keeper.addToSquadEnabled=false;
 const v=readAudit(f,4,'2026-12-06T00:00:00+08:00');assert.equal(v.review,null);assert.equal(v.stale,true);
});
