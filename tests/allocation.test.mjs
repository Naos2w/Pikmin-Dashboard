import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const source=readFileSync(new URL('../src/allocation-model.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {policy,ordinaryTargets,combatTargets,classify,total}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

test('approved allocation phases use 300 slots and retain the 250 permanent combat target',()=>{
 assert.deepEqual(policy('transition'),{ordinary:200,former:50,current:40,reserve:10,activity:90,required:300,over:0});
 assert.deepEqual(policy('longTerm'),{ordinary:225,former:25,current:40,reserve:10,activity:65,required:300,over:0});
 assert.equal(total(combatTargets),250);
 assert.equal(total(ordinaryTargets.longTerm),225);
 assert.equal(total(ordinaryTargets.transition),200);
});
test('unverified inventory shows a lower bound and never infers ordinary or former counts',()=>{
 const a={total:200,counts:[30,30,30,20,30,15,30,15],currentEventMinimum:[0,0,2,0,0,1,0,0]};
 const q=classify(a);
 assert.equal(q.exact,false);assert.equal(q.ordinary,null);assert.equal(q.former,null);
 assert.equal(total(q.current),3);assert.equal(q.unknown,197);
 assert.equal(total(q.unclassified)+total(q.current),a.total);
 const none=classify({total:12});assert.equal(none.current,null);assert.equal(none.unknown,12);
});
test('complete decor data must reconcile each color, including activity lower bounds',()=>{
 const a={total:7,counts:[7,0,0,0,0,0,0,0],currentEventMinimum:[2,0,0,0,0,0,0,0],decorCounts:{ordinary:[3,0,0,0,0,0,0,0],former:[2,0,0,0,0,0,0,0],current:[2,0,0,0,0,0,0,0]}};
 assert.equal(classify(a).exact,true);
 assert.equal(classify(a).unknown,0);
 assert.equal(classify(a,false).exact,false);
 a.decorCounts.ordinary[0]=4;assert.equal(classify(a).ordinary,null);
 a.decorCounts.ordinary[0]=4;a.decorCounts.current[0]=1;
 assert.equal(classify(a).exact,false);
});
