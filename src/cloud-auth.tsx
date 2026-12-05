import React,{useEffect,useState} from 'react';
import {createAuthClient} from '@neon/auth';
import {BetterAuthVanillaAdapter} from '@neon/auth/vanilla/adapters';
import './cloud-auth.css';
import {getApiToken,type AuthResult,type AuthSession} from './auth-token';

declare const __PIKMIN_CLOUD__: boolean | undefined;
export const cloudBuild=typeof __PIKMIN_CLOUD__!=='undefined'&&__PIKMIN_CLOUD__;
const publicConfig=(import.meta as ImportMeta & {env?:Record<string,string|undefined>}).env;
const authUrl=publicConfig?.VITE_NEON_AUTH_URL;
// The managed SDK registers JWT and email-OTP plugins at runtime. Its current
// transitive Better Auth declarations erase those plugin methods, so expose only
// the documented methods used here, rather than broadening types with `any`.
type DashboardAuthClient={
  getSession():Promise<AuthResult<AuthSession>>;
  token(options:{fetchOptions:{headers:Record<string,string>}}):Promise<AuthResult<{token?:unknown}>>;
  emailOtp:{sendVerificationOtp(input:{email:string;type:'sign-in'}):Promise<AuthResult<unknown>>};
  signIn:{emailOtp(input:{email:string;otp:string}):Promise<AuthResult<unknown>>};
  signOut():Promise<AuthResult<unknown>>;
};
const createClient=(url:string)=>createAuthClient(url,{adapter:BetterAuthVanillaAdapter()}) as unknown as DashboardAuthClient;
let authClient:DashboardAuthClient|undefined;
function client(){
  if(!authUrl)throw new Error('登入服務尚未設定。');
  const url=new URL(authUrl);
  if(url.protocol!=='https:')throw new Error('登入服務設定不正確。');
  return authClient??=createClient(authUrl);
}
const invalidEvent='pikmin-auth-invalid';
function invalidate(message:string){
  window.dispatchEvent(new CustomEvent(invalidEvent,{detail:message}));
}
export async function apiFetch(path:string,init:RequestInit={}):Promise<Response>{
  if(!cloudBuild)return fetch(path,init);
  const headers=new Headers(init.headers);
  const token=await getApiToken(client());
  if(!token){
    invalidate('登入狀態已失效，請重新登入。');
    throw new Error('請重新登入。');
  }
  headers.set('Authorization','Bearer '+token);
  let res=await fetch(path,{...init,headers,cache:'no-store'});
  // Retry only safe reads, once, with a fresh JWT. Never replay writes.
  if(res.status===401&&(!init.method||init.method.toUpperCase()==='GET')){
    const fresh=await getApiToken(client(),true).catch(()=>null);
    if(fresh&&fresh!==token){
      headers.set('Authorization','Bearer '+fresh);
      res=await fetch(path,{...init,headers,cache:'no-store'});
    }
  }
  if(res.status===401||res.status===403){
    const result=await res.clone().json().catch(()=>null);
    const messages:Record<string,string>={
      AUTH_REQUIRED:'未收到登入憑證。',
      AUTH_EXPIRED:'登入憑證確實已過期。',
      AUTH_ISSUER:'登入服務簽發者不符。',
      AUTH_AUDIENCE:'登入憑證 Audience 不符。',
      AUTH_CLAIM:'登入憑證的必要欄位或時間不符。',
      AUTH_SIGNATURE:'登入憑證簽章或格式不符。',
      AUTH_OWNER:'此帳號沒有皮克敏管理權限。'
    };
    const code=typeof result?.code==='string'&&Object.hasOwn(messages,result.code)?result.code:'AUTH_REJECTED';
    invalidate((messages[code]??'伺服器拒絕登入驗證。')+'（'+code+'）可先重新檢查現有登入。');
  }
  return res;
}
export function CloudGate({children}:{children:React.ReactNode}){
  const [phase,setPhase]=useState<'checking'|'login'|'ready'>('checking');
  const [email,setEmail]=useState('');
  const [code,setCode]=useState('');
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [cooldown,setCooldown]=useState(0);
  async function check(){
    try{
      const s=await client().getSession();
      if(!s.error&&s.data?.user&&s.data?.session&&await getApiToken(client())){
        setPhase('ready');
      }else{setPhase('login')}
    }catch{setPhase('login');setMessage('無法確認登入狀態，請重新登入。')}
  }
  useEffect(()=>{
    const onInvalid=(event:Event)=>{setMessage(String((event as CustomEvent).detail||'請重新登入。'));setPhase('login');setSent(false);setCode('');setCooldown(0)};
    window.addEventListener(invalidEvent,onInvalid);
    void check();
    return ()=>window.removeEventListener(invalidEvent,onInvalid);
  },[]);
  useEffect(()=>{
    if(!cooldown)return;
    const id=window.setTimeout(()=>setCooldown(n=>Math.max(0,n-1)),1000);
    return()=>window.clearTimeout(id);
  },[cooldown]);
  async function sendCode(){
    if(busy||cooldown||!email.trim())return;
    setBusy(true);setMessage('');
    try{
      const r=await client().emailOtp.sendVerificationOtp({email:email.trim(),type:'sign-in'});
      if(r.error)throw new Error('暫時無法寄送驗證碼，請稍後重新操作。');
      setSent(true);setCode('');setCooldown(60);setMessage('若此帳號可登入，驗證碼將寄到你的信箱。');
    }catch(e){setMessage(e instanceof Error?e.message:'無法寄送驗證碼。')}
    finally{setBusy(false)}
  }
  async function signIn(e:React.FormEvent){
    e.preventDefault();
    if(!sent){await sendCode();return}
    if(busy||!code.trim())return;
    setBusy(true);setMessage('');
    try{
      const r=await client().signIn.emailOtp({email:email.trim(),otp:code.trim()});
      if(r.error)throw new Error('驗證碼錯誤或已過期。');
      const s=await client().getSession();
      if(s.error||!s.data?.user||!s.data.session||!await getApiToken(client()))throw new Error('Email 已驗證，但登入憑證尚未取得，請重新整理後再試。');
      setCode('');setPhase('ready');
    }catch(e){setMessage(e instanceof Error?e.message:'登入失敗。')}
    finally{setBusy(false)}
  }
  async function signOut(){
    setPhase('login');setSent(false);setCode('');setMessage('');setBusy(true);
    try{const r=await client().signOut();if(r.error)throw new Error('伺服器尚未確認登出，請重試。')}
    catch(e){setMessage(e instanceof Error?e.message:'登出尚未確認。')}
    finally{setBusy(false)}
  }
  if(phase==='ready')return <><div className="cloud-session"><span>私人雲端模式</span><button className="refresh" onClick={()=>void signOut()}>登出</button></div>{children}</>;
  return <main className="auth-shell"><section className="panel auth-card">
    <div className="brand"><span className="sprout" aria-hidden="true">✳</span><div><h1>Pikmin Dashboard</h1><p>私人雲端皮克敏管理</p></div></div>
    <h2>{phase==='checking'?'正在確認登入狀態':'登入管理介面'}</h2>
    {phase==='checking'?<p role="status">正在驗證安全連線…</p>:!authUrl?<p className="auth-message" role="alert">登入服務尚未設定，私人資料不會載入。</p>:<form onSubmit={signIn}>
      <label htmlFor="auth-email">電子郵件</label><input id="auth-email" type="email" autoComplete="email" value={email} disabled={busy||sent} required onChange={e=>setEmail(e.target.value)} placeholder="輸入你的登入信箱"/>
      {sent&&<><label htmlFor="auth-code">電子郵件驗證碼</label><input id="auth-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))} required maxLength={10} disabled={busy}/></>}
      <button className="auth-primary" type="submit" disabled={busy||(!sent&&cooldown>0)}>{busy?'處理中…':sent?'驗證並登入':'寄送驗證碼'}</button>
      {sent&&<div className="auth-actions"><button type="button" className="refresh" disabled={busy||cooldown>0} onClick={()=>void sendCode()}>{cooldown>0?'重新寄送（'+cooldown+'秒）':'重新寄送'}</button><button type="button" className="detail-link" disabled={busy} onClick={()=>{setSent(false);setCode('');setCooldown(0);setMessage('')}}>更換信箱</button></div>}
    </form>}
    {message&&<p className="auth-message" role="status">{message}</p>}
    {phase==='login'&&authUrl&&message&&<button type="button" className="refresh" disabled={busy} onClick={()=>{setPhase('checking');setMessage('');void check()}}>重新檢查現有登入</button>}
    <p className="footnote">僅限已授權的擁有者登入。網站不會要求遊戲密碼，也不會自動操作遊戲。</p>
  </section></main>
}
