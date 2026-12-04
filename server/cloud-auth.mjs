import {createRemoteJWKSet,jwtVerify} from 'jose';

export function createOwnerVerifier({jwks,issuer,audience,ownerId}={}){
  if(!jwks||!issuer||!audience||!ownerId)return async()=>{throw Object.assign(new Error('登入驗證尚未設定。'),{status:503})};
  return async(header)=>{
    const m=/^Bearer ([^\s]+)$/.exec(typeof header==='string'?header:'');
    if(!m||m[1].length>8192)throw Object.assign(new Error('請先登入。'),{status:401});
    let payload;
    try{({payload}=await jwtVerify(m[1],jwks,{issuer,audience,algorithms:['EdDSA'],requiredClaims:['sub','exp','iat']}))}
    catch{throw Object.assign(new Error('登入憑證無效或已過期。'),{status:401})}
    // A valid token from a different account is not permission to access this personal dashboard.
    if(payload.sub!==ownerId)throw Object.assign(new Error('此帳號沒有存取權限。'),{status:403});
    return payload.sub;
  };
}
export function verifierFromEnv(env=process.env){
  const {NEON_AUTH_JWKS_URL,NEON_AUTH_ISSUER,NEON_AUTH_AUDIENCE,PIKMIN_OWNER_ID}=env;
  if(!NEON_AUTH_JWKS_URL||!NEON_AUTH_ISSUER||!NEON_AUTH_AUDIENCE||!PIKMIN_OWNER_ID)return createOwnerVerifier();
  const url=new URL(NEON_AUTH_JWKS_URL);
  if(url.protocol!=='https:')throw new Error('Auth JWKS must use HTTPS');
  return createOwnerVerifier({jwks:createRemoteJWKSet(url),issuer:NEON_AUTH_ISSUER,audience:NEON_AUTH_AUDIENCE,ownerId:PIKMIN_OWNER_ID});
}
