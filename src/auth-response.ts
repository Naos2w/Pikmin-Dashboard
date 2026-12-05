// A denied mutation is not necessarily an invalid login. Only an actual
// authentication rejection may unmount the private dashboard.
const messages:Record<string,string>={
 AUTH_REQUIRED:'未收到登入憑證。',
 AUTH_EXPIRED:'登入憑證確實已過期。',
 AUTH_ISSUER:'登入服務簽發者不符。',
 AUTH_AUDIENCE:'登入憑證 Audience 不符。',
 AUTH_CLAIM:'登入憑證的必要欄位或時間不符。',
 AUTH_SIGNATURE:'登入憑證簽章或格式不符。',
 AUTH_OWNER:'此帳號沒有皮克敏管理權限。'
};
export function loginFailureMessage(status:number,code:unknown,method='GET'):string|null{
 if(status!==401&&status!==403)return null;
 const known=typeof code==='string'&&Object.hasOwn(messages,code);
 // Old deployments and upstream 403s may not return a structured code.
 // A write-only 403 without an auth code must not discard a valid session.
 if(status===403&&method.toUpperCase()!=='GET'&&!known)return null;
 const resolved=known?code as string:'AUTH_REJECTED';
 return (messages[resolved]??'伺服器拒絕登入驗證。')+'（'+resolved+'）可先重新檢查現有登入。';
}
