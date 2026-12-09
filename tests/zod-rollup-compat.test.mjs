import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeZodComment,zodCommentCompatibility} from '../scripts/zod-rollup-compat.mjs';

const cases=[
 ['regexes.js',' * esbuild will not drop a `@__PURE__` call whose own argument interpolates a variable, but it'],
 ['util.js','// Wrapped in a `@__PURE__` IIFE: esbuild never tree-shakes a top-level initializer that contains a member access on `Number`, so the bare object literal survived into every bundle.']
];

test('normalizes only the two known Zod documentation comments and preserves real PURE annotations',()=>{
 for(const [file,comment] of cases){
  const source=comment+'\nconst x=/*@__PURE__*/ compute();\n';
  const expected=comment.replace('@__PURE__','PURE hint')+'\nconst x=/*@__PURE__*/ compute();\n';
  for(const root of ['/fixture','C:\\fixture']){
   const path=(root+'/node_modules/zod/v4/core/'+file);
   assert.equal(normalizeZodComment(source,path),expected);
   assert.equal(expected.length,source.length);
   assert.equal(normalizeZodComment(expected,path),expected);
  }
  assert.equal(normalizeZodComment(source,'/fixture/src/'+file),source);
  assert.equal(normalizeZodComment(source,'/fixture/node_modules/other/v4/core/'+file),source);
  assert.equal(normalizeZodComment(source,'/fixture/node_modules/zod/v4/core/unrelated.js'),source);
 }
});

test('compatibility transform is build-only and does not transform unrelated comments or real annotations',()=>{
 const plugin=zodCommentCompatibility();
 assert.equal(plugin.apply,'build');
 assert.equal(plugin.enforce,'pre');
 const source='// Another explanation of @__PURE__\nconst value=/*@__PURE__*/ f();';
 assert.equal(plugin.transform(source,'/fixture/node_modules/zod/v4/core/regexes.js'),null);
});
