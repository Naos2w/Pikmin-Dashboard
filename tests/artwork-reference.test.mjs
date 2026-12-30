import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {CATALOG} from '../src/decor-catalog.mjs';
const source=readFileSync(new URL('../src/artwork-reference.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {artworkReference,ARTWORK_GALLERY}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('artwork references only link to Pikipedia and preserve unknown variant fallback',()=>{
 const refs=CATALOG.map(v=>artworkReference(v.category,v.series,v.species));
 assert.equal(refs.length,526);
 assert.equal(artworkReference('battery','battery6','yellow').exact,false);
 assert.equal(refs.filter(x=>x.exact).length,484);
 assert.ok(refs.every(x=>new URL(x.url).origin==='https://www.pikminwiki.com'));
 assert.deepEqual(artworkReference('unknown','unknown','ice'),{url:ARTWORK_GALLERY,exact:false});
 assert.equal(artworkReference('restaurant','chefHat','red').url,'https://www.pikminwiki.com/File:PB_Lifelog_Red_Chef_Hat.png');
});
test('all roadside base and rare variants have exact references; three sticker colors stay distinct',()=>{
 for(const v of CATALOG.filter(x=>x.category==='roadside'))assert.equal(artworkReference(v.category,v.series,v.species).exact,true);
 const refs=['greenSticker','blueSticker','yellowSticker','coin','coinRare'].map(s=>artworkReference('roadside',s,'red').url);
 assert.equal(new Set(refs).size,5);
 assert.ok(refs[0].endsWith('_Sticker_1.png'));
 assert.ok(refs[1].endsWith('_Sticker_2.png'));
 assert.ok(refs[2].endsWith('_Sticker_3.png'));
});
