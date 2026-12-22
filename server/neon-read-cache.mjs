import {createHash} from 'node:crypto';

const table='public.pikmin_dashboard_state';
// Only these two large text fields are cached. Always read the authoritative
// row and revision (locked for an action), even when both fields are unchanged.
// Digests cover the exact stored bytes; revision alone cannot detect a census,
// scan lease or daily strategy update. PostgreSQL evaluates both CASEs on the
// same row version, so a cache hit cannot mix data from different revisions.
const unchanged=(column,param)=>`CASE WHEN ${param}::text IS NOT NULL AND encode(sha256(convert_to(${column},'UTF8')),'hex')=${param} THEN NULL ELSE ${column} END AS ${column}`;
const readSql='SELECT '+unchanged('snapshots_text','$1')+', '+unchanged('operations_text','$2')+', revision FROM '+table+' WHERE singleton=true';
const maxCacheBytes=32*1024*1024;
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
export const cacheEntry=text=>({text,hash:digest(text)});
const field=(value,hint)=>{
  if(value===null){
    if(!hint)throw new Error('Cloud cache miss without source text');
    return hint;
  }
  if(typeof value!=='string')throw new Error('Invalid cloud source text');
  return cacheEntry(value);
};
export function createNeonReader({notFoundMessage='雲端尚未匯入盤點資料。',invalidLedgerMessage='Invalid cloud state',invalidLedgerStatus}={}){
  let cache={snapshot:null,ledger:null};
  function remember(snapshot,ledger){
    // Bounded per-store memory, no persistent cache, no browser exposure.
    const snapshotBytes=Buffer.byteLength(snapshot.text),ledgerBytes=Buffer.byteLength(ledger.text);
    cache={snapshot:snapshotBytes<=maxCacheBytes?snapshot:null,ledger:ledgerBytes+(snapshotBytes<=maxCacheBytes?snapshotBytes:0)<=maxCacheBytes?ledger:null};
  }
  async function read(client,locked=false){
    // Capture the exact cache entries sent as query parameters. Concurrent
    // requests can replace cache while awaiting SQL; never read the new cache
    // to resolve a NULL for the old request.
    const hint=cache;
    const {rows}=await client.query(readSql+(locked?' FOR UPDATE':''),[hint.snapshot?.hash??null,hint.ledger?.hash??null]);
    const row=rows[0];
    if(rows.length!==1)throw Object.assign(new Error(notFoundMessage),{status:503});
    const snapshot=field(row.snapshots_text,hint.snapshot),operations=field(row.operations_text,hint.ledger);
    const data=JSON.parse(snapshot.text),ledger=JSON.parse(operations.text);
    if(ledger.version!==1||!Array.isArray(ledger.events)||Number(row.revision)!==ledger.events.length)throw Object.assign(new Error(invalidLedgerMessage),{status:invalidLedgerStatus});
    remember(snapshot,operations);
    return {data,ledger,snapshot,operations,revision:row.revision};
  }
  return {read,remember};
}
