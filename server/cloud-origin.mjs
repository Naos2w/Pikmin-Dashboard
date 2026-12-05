// Only server-configured origins are trusted. Never build the allowlist from
// the caller's Origin, Host, or forwarded headers.
function normalizeConfiguredOrigin(value){
 if(typeof value!=='string'||!value.trim())return null;
 try{
  const u=new URL(value.trim());
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)return null;
  return u.origin;
 }catch{return null}
}
export function deploymentOrigins(env=process.env){
 const hosts=[env.VERCEL_URL,env.VERCEL_BRANCH_URL];
 // VERCEL_URL is the generated deployment URL, not the production alias.
 // Include the platform's production domain only on the production target.
 if(env.VERCEL_ENV==='production'||env.VERCEL_TARGET_ENV==='production')hosts.push(env.VERCEL_PROJECT_PRODUCTION_URL);
 return [...new Set([env.PIKMIN_APP_ORIGIN,...hosts.filter(v=>typeof v==='string'&&v.trim()).map(v=>'https://'+v.trim())].map(normalizeConfiguredOrigin).filter(Boolean))];
}
export function checkActionOrigin(headers,allowed){
 const origin=headers.origin;
 if(typeof origin!=='string'||!Array.isArray(allowed)||!allowed.map(normalizeConfiguredOrigin).includes(origin)){
  return {error:'更新來源不符合網站設定，請確認使用正式網站。',code:'ACTION_ORIGIN'};
 }
 if(headers['sec-fetch-site']&&headers['sec-fetch-site']!=='same-origin'){
  return {error:'不允許跨網站更新。',code:'ACTION_ORIGIN'};
 }
 if(headers['x-pikmin-action']!=='1')return {error:'缺少更新請求的安全標記。',code:'ACTION_HEADER'};
 return null;
}
