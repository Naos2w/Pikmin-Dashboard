// Workaround for colinhacks/zod#6619. Only normalize the exact explanatory
// comments that Rollup mistakes for optimization annotations. Real PURE hints,
// executable code, dependency versions and every other warning stay intact.
const comments={
 'regexes.js':' * esbuild will not drop a `@__PURE__` call whose own argument interpolates a variable, but it',
 'util.js':'// Wrapped in a `@__PURE__` IIFE: esbuild never tree-shakes a top-level initializer that contains a member access on `Number`, so the bare object literal survived into every bundle.'
};

export function normalizeZodComment(code,id){
 const path=id.replaceAll('\\','/');
 for(const [file,comment] of Object.entries(comments)){
  if(!path.endsWith('/node_modules/zod/v4/core/'+file))continue;
  // Preserve line/column positions: PURE hint is also nine characters.
  return code.replace(comment,comment.replace('@__PURE__','PURE hint'));
 }
 return code;
}

export function zodCommentCompatibility(){
 return {
  name:'pikmin-zod-comment-compat',
  apply:'build',
  enforce:'pre',
  transform(code,id){
   const normalized=normalizeZodComment(code,id);
   return normalized===code?null:{code:normalized,map:null};
  }
 };
}
