import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDailyStrategy} from '../server/daily-strategy.mjs';
const targets=[40,40,40,20,40,15,40,15];
const family=(species,category,series,ordinary)=>({species,category,series,ordinary,count:ordinary,rare:0,familyOnly:0});
const bare=(id,species,category,hearts,favorite=false)=>({id,ordinal:+id.slice(1),species,category,difficulty:'C',classification:'bare',heartSlots:3,goldProgress:false,hearts,favorite,decision:'review',assessment:{status:'alreadyHeld',missing:[],held:['known']}});
const member=(id,species,category,series,goldProgress=false,favorite=false)=>({id,ordinal:+id.slice(1),species,category,series,classification:'ordinary',goldProgress,favorite,hearts:4,assessment:null,decision:'hold'});
function make(overrides={}){
 const families=[family('blue','roadside','coin',3),family('white','roadside','coin',4),family('purple','roadside','coin',4),family('ice','park','threeLeaf',2),family('winged','roadside','coin',1)];
 const roster=[bare('p1','blue','park',2),bare('p2','blue','roadside',3,true),member('p3','blue','roadside','coin'),member('p4','blue','roadside','coin'),member('p5','blue','roadside','coin',true),member('p6','ice','park','threeLeaf'),member('p7','ice','park','threeLeaf'),...Array.from({length:4},(_,n)=>member('p'+(8+n),'purple','roadside','coin',true))];
 return {projection:{account:{roster,seedlings:[],planted:2},families,pendingGroups:[]},counts:[40,43,42,45,40,31,43,16],targets,capacity:300,reserve:10,release:[],items:[],...overrides};
}
test('reserve before and after hatching, bounded by each species, with conditional fallback only',()=>{
 const input=make();input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 const s=buildDailyStrategy(input);
 assert.equal(s.nowNeed,7);assert.equal(s.afterHatchNeed,9);
 assert.equal(s.review.filter(r=>r.species==='blue').reduce((n,x)=>n+x.quantity,0),2);
 assert.equal(s.review.filter(r=>r.species==='ice').reduce((n,x)=>n+x.quantity,0),1);
 assert.ok(s.review.every(r=>r.species!=='white'&&r.id!=='bare:p2'));
 assert.ok(s.review.every(r=>r.category!=='event'));
 assert.ok(s.review.filter(r=>r.species==='purple').every(r=>r.tier==='conditional'));
 assert.ok(s.review.filter(r=>r.species==='purple').reduce((n,x)=>n+x.quantity,0)<=3);
 assert.equal(s.reviewCount+s.conditionalCount+s.shortfall+s.safePending,s.afterHatchNeed);
});
test('safe pending consumes the same species budget; no additional bare duplicate or uncertain groups',()=>{
 const input=make({release:[{status:'pending',kind:'release',candidate:{id:'p1',species:'blue'}}]});
 input.capacity=input.counts.reduce((n,x)=>n+x,0)+3;
 input.projection.account.uncertainSpecies=['ice'];
 const s=buildDailyStrategy(input);
 assert.equal(s.safePending,1);assert.ok(!s.review.some(r=>r.id==='bare:p1'||r.species==='ice'));
 assert.equal(s.review.filter(r=>r.species==='blue').reduce((n,x)=>n+x.quantity,0),1);
});
test('new synchronized ordinary hatch is priority growth, uncertain identity and duplicate source seedlings are not promoted',()=>{
 const input=make();
 input.items=[{id:'h1',stage:'hatched',hatchedColor:2,result:{status:'unadorned'},detail:{category:'airport'}},{id:'h2',stage:'hatched',hatchedColor:2,result:{status:'unadorned'},detail:{category:'sweet'},identityUncertain:true}];
 input.projection.account.seedlings=[{id:'s1',species:'blue',category:'airport',label:'airport',status:'allMissing',missing:['new'],difficulty:'S',planted:false},{id:'s2',species:'gold',category:'event',label:'event',series:'event',status:'eventUnknown',missing:[],difficulty:'B',planted:true}];
 const s=buildDailyStrategy(input);
 assert.deepEqual(s.growth.map(x=>x.id),['hatch:h1']);assert.deepEqual(s.seeds.map(x=>x.id),['s2']);
});
