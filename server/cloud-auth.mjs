import {createRemoteJWKSet,jwtVerify} from 'jose';

const fail=(message,status,authCode)=>Object.assign(new Error(message),{status,authCode});
export function mapJwtFailure(error){
  if(error?.code==='ERR_JWT_EXPIRED')return fail('登入憑證確實已過期，請重新驗證。',401,'AUTH_EXPIRED');
  if(error?.code==='ERR_JWT_CLAIM_VALIDATION_FAILED'){
    if(error.claim==='iss')return fail('登入服務的簽發者與伺服器設定不一致。',401,'AUTH_ISSUER');
    if(error.claim==='aud')return fail('登入憑證的 Audience 與伺服器設定不一致。',401,'AUTH_AUDIENCE');
    return fail('登入憑證的必要欄位或有效時間不符。',401,'AUTH_CLAIM');
  }
  if(['ERR_JWKS_TIMEOUT','ERR_JWKS_INVALID','ERR_JWKS_MULTIPLE_MATCHING_KEYS'].includes(error?.code)||error instanceof TypeError)return fail('暫時無法取得登入驗證金鑰，請稍後重試。',503,'AUTH_KEYS');
  return fail('登入憑證的簽章或格式無法驗證。',401,'AUTH_SIGNATURE');
}

// Managed Better Auth documents an origin-only issuer; Neon also issues tokens
// with the exact branch auth base path. Both must be pinned to the same JWKS
// endpoint. No arbitrary host, path, algorithm, audience or owner is trusted.
export function managedIssuerOptions(issuer,jwksUrl){
  const key=new URL(jwksUrl), configured=new URL(issuer);
  const suffix='/.well-known/jwks.json';
  if(key.protocol!=='https:'||configured.protocol!=='https:'||key.username||key.password||key.search||key.hash||configured.username||configured.password||configured.search||configured.hash||configured.origin!==key.origin||!key.pathname.endsWith(suffix))throw Error('Invalid managed Auth configuration');
  const base=key.origin+key.pathname.slice(0,-suffix.length);
  if(issuer!==base&&issuer!==key.origin)throw Error('Issuer must identify the configured Auth endpoint');
  return [...new Set([base,key.origin])];
}
export function createOwnerVerifier({jwks,issuer,audience,ownerId}={}){
  if(!jwks||!issuer||!audience||!ownerId)return async()=>{throw fail('登入驗證尚未設定。',503,'AUTH_CONFIG')};
  return async(header)=>{
    const m=/^Bearer ([^\s]+)$/.exec(typeof header==='string'?header:'');
    if(!m||m[1].length>8192)throw fail('請先登入。',401,'AUTH_REQUIRED');
    let payload;
    try{({payload}=await jwtVerify(m[1],jwks,{issuer,audience,algorithms:['EdDSA'],requiredClaims:['sub','exp','iat']}))}
    catch(e){throw mapJwtFailure(e)}
    if(payload.sub!==ownerId||payload.role==='anonymous')throw fail('此帳號沒有存取權限。',403,'AUTH_OWNER');
    return payload.sub;
  };
}
export function verifierFromEnv(env=process.env){
  const {NEON_AUTH_JWKS_URL,NEON_AUTH_ISSUER,NEON_AUTH_AUDIENCE,PIKMIN_OWNER_ID}=env;
  if(!NEON_AUTH_JWKS_URL||!NEON_AUTH_ISSUER||!NEON_AUTH_AUDIENCE||!PIKMIN_OWNER_ID)return createOwnerVerifier();
  try{
    const issuer=managedIssuerOptions(NEON_AUTH_ISSUER,NEON_AUTH_JWKS_URL);
    const url=new URL(NEON_AUTH_JWKS_URL);
    return createOwnerVerifier({jwks:createRemoteJWKSet(url),issuer,audience:NEON_AUTH_AUDIENCE,ownerId:PIKMIN_OWNER_ID});
  }catch{return async()=>{throw fail('登入服務的伺服器設定不正確。',503,'AUTH_CONFIG')}}
}
