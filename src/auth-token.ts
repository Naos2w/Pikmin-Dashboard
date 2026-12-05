// Neon Auth v0.8.2 injects the signed JWT into getSession().data.session.token.
// Calling token() directly can return the cached session response instead of
// { token }. Accept only compact signed JWTs; the server still verifies all claims.
export type AuthResult<T>={data:T|null;error:unknown};
export type AuthSession={user:{id:string};session:{token?:unknown}};
type TokenClient={
  getSession():Promise<AuthResult<AuthSession>>;
  token(options:{fetchOptions:{headers:Record<string,string>}}):Promise<AuthResult<{token?:unknown}>>;
};
const isJwt=(value:unknown):value is string=>typeof value==='string'&&value.length<=8192&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
export async function getApiToken(client:TokenClient,forceFresh=false):Promise<string|null>{
  const session=await client.getSession();
  if(session.error||!session.data?.user||!session.data.session)return null;
  if(!forceFresh&&isJwt(session.data.session.token))return session.data.session.token;
  // The installed Neon SDK recognizes X-Force-Fetch and bypasses its internal
  // session response cache for this request. It strips the header before fetch.
  const result=await client.token({fetchOptions:{headers:{'X-Force-Fetch':'1'}}});
  return !result.error&&isJwt(result.data?.token)?result.data.token:null;
}
