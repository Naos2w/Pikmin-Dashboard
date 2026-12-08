import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './fixtures/demo.mjs';
import {project,transact} from '../server/records.mjs';
const ids=['main','c1','c2'];
const variant=(series,count,nonfavoriteExtra,protectedOrFavorite)=>({category:'roadside',series,species:'red',count,extra:count-1,nonfavoriteExtra,protectedOrFavorite});
function censusAccount(rosterTotal,variants){
 const ordinaryDecorated=variants.reduce((n,v)=>n+v.count,0),distinctHeld=variants.length,duplicates=ordinaryDecorated-distinctHeld,nonfavoriteCandidates=variants.reduce((n,v)=>n+v.nonfavoriteExtra,0);
 return {rosterTotal,ordinaryDecorated,distinctHeld,duplicates,nonfavoriteCandidates,favoriteOrProtectedDuplicates:duplicates-nonfavoriteCandidates,otherOrUnadorned:rosterTotal-ordinaryDecorated,variants};
}
function fixture(){
 const d=structuredClone(demo),a=d.snapshots[0].accounts.main;
 a.counts[0]=42;a.total=a.counts.reduce((n,x)=>n+x,0);
 const accounts=Object.fromEntries(ids.map(id=>[id,censusAccount(d.snapshots[0].accounts[id].total,id==='main'?[variant('greenSticker',3,2,1),variant('coin',2,1,1)]:[])]));
 const t={rosterTotal:0,ordinaryDecorated:0,distinctHeldSum:0,duplicates:0,nonfavoriteCandidates:0,protectedDuplicates:0,otherOrUnadorned:0};
 for(const v of Object.values(accounts)){t.rosterTotal+=v.rosterTotal;t.ordinaryDecorated+=v.ordinaryDecorated;t.distinctHeldSum+=v.distinctHeld;t.duplicates+=v.duplicates;t.nonfavoriteCandidates+=v.nonfavoriteCandidates;t.protectedDuplicates+=v.favoriteOrProtectedDuplicates;t.otherOrUnadorned+=v.otherOrUnadorned;}
 const p=(n,favorite,enabled)=>({name:'Synthetic '+n,discovered:'2026-12-01',steps:n,favorite,visibleFriendship:'4 red',addToSquadEnabled:enabled,evidence:'synthetic-'+n+'.png'});
 const archived=(series,id)=>({id,category:'roadside',series,species:'red',stageOneShortlist:true});
 d.lastAttempt={at:'2026-12-08T13:00:00+08:00',status:'partial',detail:'Synthetic ordinary audit',ordinaryVariantCensus:{schema:'ordinary-decor-census-v1',observedFrom:'2026-12-08T10:00:00+08:00',observedThrough:'2026-12-08T12:00:00+08:00',accounts,totals:t},ordinaryReleaseReview:{cloudBaseRevision:0,accounts:{main:{candidates:[archived('greenSticker','one'),archived('greenSticker','two'),archived('coin','three')],stageOneCount:3},c1:{candidates:[],stageOneCount:0},c2:{candidates:[],stageOneCount:0}},priorityLiveVerification:{observedThrough:'2026-12-08T13:00:00+08:00',groups:[{account:'main',species:'red',variant:'greenSticker',keeper:p(1,true,true),candidates:[p(2,false,true),p(3,false,false)]},{account:'main',species:'red',variant:'coin',keeper:p(4,true,true),candidates:[p(5,false,true)]}],accountSummary:{main:{reviewed:3,priority:2,deferred:1},c1:{reviewed:0,priority:0,deferred:0},c2:{reviewed:0,priority:0,deferred:0}}}}};
 return d;
}
const req=(s,id,action)=>({requestId:'test-request-'+id,baseKey:s.baseKey,revision:s.revision,action});
const release=(s,c,extra={})=>({account:c.account,kind:'ordinaryRelease',auditId:s.ordinaryRelease.auditId,candidateId:c.id,confirmed:true,...extra});
test('exact release records a stable candidate id, decrements variant and total once, and preserves raw audit',()=>{
 const d=fixture(),s=project(d,[]),c=s.ordinaryRelease.candidates.find(x=>x.canRecord);
 assert.equal(s.ordinaryRelease.candidates.filter(x=>x.canRecord).length,2);
 const r=req(s,'release-1',release(s,c)),n=transact(d,[],r);
 const v=n.state.ordinaryRelease,raw=d.lastAttempt.ordinaryVariantCensus;
 assert.equal(n.state.current.accounts.main.total,s.current.accounts.main.total-1);
 assert.equal(n.state.current.accounts.main.counts[0],41);
 assert.equal(v.projectedCensus.totals.ordinaryDecorated,raw.totals.ordinaryDecorated-1);
 assert.equal(v.projectedCensus.totals.duplicates,raw.totals.duplicates-1);
 assert.equal(v.projectedCensus.totals.nonfavoriteCandidates,raw.totals.nonfavoriteCandidates-1);
 assert.equal(v.projectedCensus.totals.distinctHeldSum,raw.totals.distinctHeldSum);
 assert.equal(raw.accounts.main.variants[0].count,3);
 assert.equal(v.candidates.find(x=>x.id===c.id).recorded,true);
 assert.equal(transact(d,n.events,r).events.length,1);
 assert.throws(()=>transact(d,n.events,req(n.state,'duplicate',release(n.state,c))),e=>e.status===409);
 assert.throws(()=>transact(d,n.events,req(s,'old-rev',release(s,c))),e=>e.status===409);
 const u=transact(d,n.events,req(n.state,'undo-1',{account:'main',kind:'undo',targetId:r.requestId}));
 assert.deepEqual(u.state.ordinaryRelease.projectedCensus.totals,raw.totals);
 assert.equal(u.state.current.accounts.main.total,s.current.accounts.main.total);
 assert.equal(u.state.ordinaryRelease.candidates.find(x=>x.id===c.id).canRecord,true);
});
test('blocks unconfirmed, deferred, wrong account, invalid ID, legacy index and color target underflow',()=>{
 const d=fixture(),s=project(d,[]),[c,held,other]=s.ordinaryRelease.candidates;
 for(const [i,a] of [release(s,c,{confirmed:false}),release(s,held),release(s,c,{account:'c1'}),release(s,c,{candidateId:'fake'}),release(s,c,{auditId:'wrong'}),{account:'main',kind:'release',candidate:0,marked:true}].entries())assert.throws(()=>transact(d,[],req(s,'blocked-'+i,a)));
 const n=transact(d,[],req(s,'first',release(s,c))),m=transact(d,n.events,req(n.state,'second',release(n.state,other)));
 assert.equal(m.state.current.accounts.main.counts[0],40);
 assert.equal(m.state.ordinaryRelease.candidates.filter(x=>x.canRecord).length,0);
 const x=fixture();x.snapshots[0].accounts.main.counts[0]=40;x.snapshots[0].accounts.main.total-=2;x.lastAttempt.ordinaryVariantCensus.accounts.main.rosterTotal-=2;x.lastAttempt.ordinaryVariantCensus.accounts.main.otherOrUnadorned-=2;x.lastAttempt.ordinaryVariantCensus.totals.rosterTotal-=2;x.lastAttempt.ordinaryVariantCensus.totals.otherOrUnadorned-=2;
 assert.equal(project(x,[]).ordinaryRelease.candidates.filter(x=>x.canRecord).length,0);
});
test('current-event hatch is independent; unknown ordinary hatch blocks new exact releases, and undo restores freshness',()=>{
 const d=fixture(),s=project(d,[]);
 const h=transact(d,[],req(s,'event',{account:'main',kind:'hatch',seedType:'gold',source:'planted',color:1,currentEvent:true}));
 assert.equal(h.state.ordinaryRelease.stale,false);assert.equal(h.state.ordinaryRelease.eventHatches,1);
 assert.equal(h.state.ordinaryRelease.projectedCensus.totals.rosterTotal,s.ordinaryRelease.projectedCensus.totals.rosterTotal+1);
 assert.equal(h.state.ordinaryRelease.projectedCensus.totals.ordinaryDecorated,s.ordinaryRelease.projectedCensus.totals.ordinaryDecorated);
 const a=transact(d,h.events,req(h.state,'unknown',{account:'main',kind:'hatch',seedType:'gold',source:'stored',color:1,currentEvent:false}));
 assert.equal(a.state.ordinaryRelease.stale,true);assert.equal(a.state.ordinaryRelease.candidates.filter(x=>x.canRecord).length,0);
 const u=transact(d,a.events,req(a.state,'unknown-undo',{account:'main',kind:'undo',targetId:'test-request-unknown'}));
 // Unknown operation has been undone; current data is reconciled and can be used.
 assert.equal(u.state.ordinaryRelease.stale,false);
 const p=transact(d,u.events,req(u.state,'collect',{account:'c1',kind:'collect',seedType:'normal',color:1}));
 assert.equal(p.state.ordinaryRelease.stale,false);
});
test('favorite/keeper collision and mismatched archive groups cannot create recordable candidates',()=>{
 for(const mutate of [d=>d.lastAttempt.ordinaryReleaseReview.priorityLiveVerification.groups[0].candidates[0].favorite=true,d=>{const g=d.lastAttempt.ordinaryReleaseReview.priorityLiveVerification.groups[0];g.candidates[0]={...g.keeper,favorite:false,evidence:'different.png'}},d=>d.lastAttempt.ordinaryReleaseReview.accounts.main.candidates[0].series='coin']){
  const d=fixture();mutate(d);const s=project(d,[]);assert.equal(s.ordinaryRelease,null);assert.throws(()=>transact(d,[],req(s,'legacy',{account:'main',kind:'release',candidate:0,marked:true})));
 }
});
test('new full snapshot archives new release events without subtracting twice',()=>{
 const d=fixture(),s=project(d,[]),c=s.ordinaryRelease.candidates[0],n=transact(d,[],req(s,'released',release(s,c)));
 const next=structuredClone(d);const snap=structuredClone(n.state.current);snap.at='2026-12-09T00:00:00+08:00';snap.date='2026-12-09';next.snapshots.push(snap);next.lastAttempt={at:snap.at,status:'complete',detail:'New audit'};
 const state=project(next,n.events);assert.equal(state.ordinaryRelease,null);assert.equal(state.current.accounts.main.total,n.state.current.accounts.main.total);assert.equal(state.history[0].archived,true);
});

test('confirmed ordinary hatch and later gift update exact variant without adding duplicate release permission',()=>{
 const d=fixture(),s=project(d,[]),raw=s.ordinaryRelease.projectedCensus.totals;
 const n=transact(d,[],req(s,'tag-gold',{account:'main',kind:'seedIdentify',seedType:'gold',stage:'stored',seedDetail:{category:'roadside',series:'greenSticker',knownColor:0}}));
 assert.equal(n.state.ordinaryRelease.stale,false);
 const h=transact(d,n.events,req(n.state,'new-unadorned',{account:'main',kind:'hatch',seedType:'gold',color:0,source:'stored',currentEvent:false,seedId:n.events[0].id,decorResult:{status:'unadorned'}}));
 assert.equal(h.state.ordinaryRelease.stale,false);
 assert.equal(h.state.ordinaryRelease.projectedCensus.totals.rosterTotal,raw.rosterTotal+1);
 assert.equal(h.state.ordinaryRelease.projectedCensus.totals.ordinaryDecorated,raw.ordinaryDecorated);
 const g=transact(d,h.events,req(h.state,'new-decor',{account:'main',kind:'seedDecorated',seedId:n.events[0].id,category:'roadside',series:'greenSticker',confirmed:true}));
 const totals=g.state.ordinaryRelease.projectedCensus.totals;
 assert.equal(g.state.ordinaryRelease.stale,false);
 assert.equal(totals.rosterTotal,raw.rosterTotal+1);
 assert.equal(totals.ordinaryDecorated,raw.ordinaryDecorated+1);
 assert.equal(totals.distinctHeldSum,raw.distinctHeldSum);
 assert.equal(totals.duplicates,raw.duplicates+1);
 assert.equal(totals.nonfavoriteCandidates,raw.nonfavoriteCandidates);
 assert.equal(totals.protectedDuplicates,raw.protectedDuplicates+1);
 const u=transact(d,g.events,req(g.state,'new-decor-undo',{account:'main',kind:'undo',targetId:g.events.at(-1).id}));
 assert.deepEqual(u.state.ordinaryRelease.projectedCensus.totals,h.state.ordinaryRelease.projectedCensus.totals);
});
