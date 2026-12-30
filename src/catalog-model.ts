import {CATALOG} from './decor-catalog.mjs';
import type {AuditView,AuditAccountId,Variant} from './ordinary-audit-model';
import type {SeedItem} from './manual';
export type CatalogStatus='held'|'missing'|'uncertain'|'unknown';
const key=(v:{category:string;series:string;species:string})=>[v.category,v.series,v.species].join('|');
const keys=new Set(CATALOG.map(key));
// The audit intentionally retains unidentified/unsupported shapes rather than assigning guessed names.
export function catalogRows(view:AuditView|null,account:AuditAccountId){
 const inventory=view?.census.accounts[account].variants.filter(v=>v.count>0)??[];
 const exact=new Map(inventory.filter(v=>keys.has(key(v))).map(v=>[key(v),v]));
 const unresolved=inventory.filter(v=>!keys.has(key(v)));
 const rows=CATALOG.map(v=>{
  const observed=exact.get(key(v));
  const ambiguous=unresolved.some(x=>x.category===v.category&&x.species===v.species);
  // Rare upgrades were not exhaustively verified during the original phone inventory.
  const rareUnverified=v.kind==='rare'&&!observed;
  const status:CatalogStatus=observed?'held':!view?'unknown':ambiguous||rareUnverified?'uncertain':'missing';
  return {...v,status,count:observed?.count??(status==='missing'?0:null)};
 });
 return {rows,unresolved};
}
export function seedProspects(item:SeedItem,rows:ReturnType<typeof catalogRows>['rows']){
 if((item.stage!=='stored'&&item.stage!=='planted')||item.detail.category==='event'||item.detail.category==='other')return [];
 const known=item.detail.knownColor;
 const colors=['red','yellow','blue','purple','white','winged','rock','ice'];
 return rows.filter(v=>v.kind!=='rare'&&v.category===item.detail.category&&(known==null||v.species===colors[known])&&(!item.detail.series||v.series===item.detail.series));
}
export function seedPriorities(items:SeedItem[],rows:ReturnType<typeof catalogRows>['rows']){
 return items.filter(x=>x.stage==='stored'||x.stage==='planted').map(item=>{
  const options=seedProspects(item,rows);
  const missing=options.filter(v=>v.status==='missing');
  const unknown=options.filter(v=>v.status==='uncertain'||v.status==='unknown');
  return {item,options,missing,unknown,status:missing.length>0?(options.length===1?'matching':'potential'):unknown.length>0?'review':options.length?'held':'unclassified'};
 });
}
export function collectionSummary(view:AuditView|null,id:AuditAccountId){
 const {rows,unresolved}=catalogRows(view,id);
 return {total:rows.length,held:rows.filter(x=>x.status==='held').length,missing:rows.filter(x=>x.status==='missing').length,uncertain:rows.filter(x=>x.status==='uncertain'||x.status==='unknown').length,unresolved:unresolved.reduce((n,v)=>n+v.count,0)};
}
