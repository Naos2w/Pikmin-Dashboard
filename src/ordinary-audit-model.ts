export const ACCOUNT_IDS=['main','c1','c2'] as const;
export type AuditAccountId=typeof ACCOUNT_IDS[number];
export const SPECIES=['red','yellow','blue','purple','white','winged','rock','ice'] as const;
export type Species=typeof SPECIES[number];
export const SPECIES_LABEL:Record<Species,string>={red:'紅色',yellow:'黃色',blue:'藍色',purple:'紫色',white:'白色',winged:'羽翅',rock:'岩石',ice:'冰凍'};
export const SPECIES_COLOR:Record<Species,string>={red:'#d74e49',yellow:'#e4bb39',blue:'#4387cc',purple:'#9361bd',white:'#d8dfe6',winged:'#df83b2',rock:'#69717d',ice:'#56bdcf'};
export const ACCOUNT_LABEL:Record<AuditAccountId,string>={main:'主帳號',c1:'C1',c2:'C2'};
export const ROAD_VARIANTS=['greenSticker','blueSticker','yellowSticker','coin'] as const;
const CATEGORIES:Record<string,string>={roadside:'路邊',park:'公園',restaurant:'餐廳',cafe:'咖啡廳',sweet:'甜點店',pharmacy:'藥局',zoo:'動物園',forest:'森林',water:'水邊',post:'郵局',station:'車站',airport:'機場',convenience:'便利商店',supermarket:'超市',bakery:'麵包店',hair:'美容院',clothing:'服飾店',library:'圖書館',sushi:'壽司店',rain:'雨天',bus:'公車站',italian:'義式餐廳',ramen:'拉麵店',bridge:'橋梁',hotel:'飯店',cosmetics:'化妝品店',curry:'咖哩店',taco:'塔可店',laundry:'洗衣店',salad:'沙拉店',stationery:'文具店',tools:'工具店',university:'大學',stadium:'體育館',burger:'漢堡店',battery:'電器行'};
const SERIES:Record<string,string>={greenSticker:'綠色貼紙',blueSticker:'藍色貼紙',yellowSticker:'黃色貼紙',coin:'金幣',threeLeaf:'三葉草',fourLeaf:'四葉幸運草',chefHat:'廚師帽',cup:'咖啡杯',macaron:'馬卡龍',donut:'甜甜圈',toothbrush:'牙刷',stagBeetle:'鍬形蟲',acorn:'橡實',lure:'擬餌',ticket:'車票',train:'列車',bottleCap:'瓶蓋',snack:'零食',banana:'香蕉',mushroom:'蘑菇',frenchBread:'法國麵包',pastry:'糕點',pasta:'義大利麵',observedDesign:'已辨識造型（名稱待確認）'};
export const categoryLabel=(x:string)=>CATEGORIES[x]??x;
export const seriesLabel=(x:string)=>SERIES[x]??x;
export type Variant={category:string;series:string;species:Species;count:number;extra:number;protectedOrFavorite:number|null;nonfavoriteExtra:number;evidenceType?:string};
export type AuditAccount={rosterTotal:number;ordinaryDecorated:number;distinctHeld:number;duplicates:number;nonfavoriteCandidates:number;favoriteOrProtectedDuplicates:number;otherOrUnadorned:number;variants:Variant[]};
export type Census={schema:string;observedFrom:string;observedThrough:string;accounts:Record<AuditAccountId,AuditAccount>;totals:{rosterTotal:number;ordinaryDecorated:number;distinctHeldSum:number;duplicates:number;nonfavoriteCandidates:number;protectedDuplicates:number;otherOrUnadorned:number}};
type ArchivedCandidate={id:string;category:string;series:string;species:Species;displayName:string;location:string;stageOneShortlist:boolean;friendshipReview?:string;position?:string};
export type LiveIndividual={name:string;discovered:string;steps:number;favorite:boolean;visibleFriendship:string;addToSquadEnabled:boolean;evidence?:string;decision?:string;released?:boolean};
export type LiveGroup={account:AuditAccountId;species:Species;variant:string;keeper:LiveIndividual;candidates:LiveIndividual[]};
export type ReleaseReview={cloudBaseRevision:string|number;accounts:Record<AuditAccountId,{candidates:ArchivedCandidate[];stageOneCount:number}>;priorityLiveVerification?:{observedThrough:string;groups:LiveGroup[];accountSummary:Record<AuditAccountId,{reviewed:number;priority:number;deferred:number}>}};
export type ReleaseLedgerCandidate={id:string;account:AuditAccountId;category:string;series:string;species:Species;color:number;name:string;discovered:string;steps:number;evidence:string;eligible:boolean;recorded:boolean;recordId:string|null;canRecord:boolean;blockReason:string};
export type ReleaseLedger={auditId:string;baseRevision:number;observedThrough:string;verifiedThrough:string;stale:boolean;staleReason:string;candidates:ReleaseLedgerCandidate[];projectedCensus:Census;eventHatches:number;ordinaryHatches?:number;decorAcquisitions?:number;recorded:number};
export type AuditView={census:Census;observedCensus:Census;review:ReleaseReview|null;dex:Partial<Record<AuditAccountId,number>>;stale:boolean;staleReason:string;ledger:ReleaseLedger|null};
const obj=(x:unknown):x is Record<string,any>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
const int=(x:unknown):x is number=>Number.isInteger(x)&&Number(x)>=0;
const date=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const species=(x:unknown):x is Species=>typeof x==='string'&&(SPECIES as readonly string[]).includes(x);
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
export const key=(v:Pick<Variant,'category'|'series'|'species'>)=>[v.category,v.series,v.species].join('|');
export function parseCensus(raw:unknown):Census|null{
 if(!obj(raw)||raw.schema!=='ordinary-decor-census-v1'||!date(raw.observedFrom)||!date(raw.observedThrough)||!obj(raw.accounts)||!obj(raw.totals))return null;
 if(Date.parse(raw.observedFrom)>Date.parse(raw.observedThrough))return null;
 const t=raw.totals;const keys=['rosterTotal','ordinaryDecorated','distinctHeldSum','duplicates','nonfavoriteCandidates','protectedDuplicates','otherOrUnadorned'] as const;
 if(!keys.every(k=>int(t[k])))return null;
 const seen:AuditAccount[]=[];
 for(const id of ACCOUNT_IDS){
  const a=raw.accounts[id];if(!obj(a)||!Array.isArray(a.variants))return null;
  if(!['rosterTotal','ordinaryDecorated','distinctHeld','duplicates','nonfavoriteCandidates','favoriteOrProtectedDuplicates','otherOrUnadorned'].every(k=>int(a[k])))return null;
  const unique=new Set<string>();
  for(const v of a.variants){
   if(!obj(v)||typeof v.category!=='string'||!v.category||typeof v.series!=='string'||!v.series||!species(v.species)||!int(v.count)||!int(v.extra)||!int(v.nonfavoriteExtra))return null;
   if(v.extra!==Math.max(0,v.count-1)||v.nonfavoriteExtra>v.extra||(v.protectedOrFavorite!==null&&(!int(v.protectedOrFavorite)||v.protectedOrFavorite>v.count)))return null;
   const k=key(v as Variant);if(unique.has(k))return null;unique.add(k);
  }
  const vs=a.variants as Variant[];
  if(sum(vs.map(v=>v.count))!==a.ordinaryDecorated||vs.filter(v=>v.count>0).length!==a.distinctHeld||sum(vs.map(v=>v.extra))!==a.duplicates||sum(vs.map(v=>v.nonfavoriteExtra))!==a.nonfavoriteCandidates||a.duplicates-a.nonfavoriteCandidates!==a.favoriteOrProtectedDuplicates||a.rosterTotal-a.ordinaryDecorated!==a.otherOrUnadorned)return null;
  seen.push(a as AuditAccount);
 }
 const map=[['rosterTotal','rosterTotal'],['ordinaryDecorated','ordinaryDecorated'],['distinctHeldSum','distinctHeld'],['duplicates','duplicates'],['nonfavoriteCandidates','nonfavoriteCandidates'],['protectedDuplicates','favoriteOrProtectedDuplicates'],['otherOrUnadorned','otherOrUnadorned']] as const;
 if(map.some(([tkey,akey])=>t[tkey]!==sum(seen.map(a=>a[akey]))))return null;
 return raw as Census;
}
function individual(x:unknown):x is LiveIndividual{
 return obj(x)&&typeof x.name==='string'&&typeof x.discovered==='string'&&int(x.steps)&&typeof x.favorite==='boolean'&&typeof x.visibleFriendship==='string'&&typeof x.addToSquadEnabled==='boolean';
}
export function parseReview(raw:unknown,census:Census):ReleaseReview|null{
 if(!obj(raw)||!obj(raw.accounts)||!int(Number(raw.cloudBaseRevision)))return null;
 for(const id of ACCOUNT_IDS){
  const a=raw.accounts[id];if(!obj(a)||!Array.isArray(a.candidates)||a.candidates.length!==census.accounts[id].nonfavoriteCandidates||!int(a.stageOneCount))return null;
  const ids=new Set<string>();
  for(const c of a.candidates){if(!obj(c)||typeof c.id!=='string'||ids.has(c.id)||typeof c.category!=='string'||typeof c.series!=='string'||!species(c.species)||typeof c.displayName!=='string'||typeof c.location!=='string'||typeof c.stageOneShortlist!=='boolean')return null;ids.add(c.id);}
  if(a.candidates.filter((c:ArchivedCandidate)=>c.stageOneShortlist).length!==a.stageOneCount)return null;
 }
 const live=raw.priorityLiveVerification;
 if(live!==undefined){
  if(!obj(live)||!date(live.observedThrough)||!Array.isArray(live.groups)||!obj(live.accountSummary))return null;
  for(const g of live.groups){if(!obj(g)||!ACCOUNT_IDS.includes(g.account)||!species(g.species)||typeof g.variant!=='string'||!individual(g.keeper)||!Array.isArray(g.candidates)||!g.candidates.every(individual))return null;}
  for(const id of ACCOUNT_IDS){
   const cs=(live.groups as LiveGroup[]).filter(g=>g.account===id).flatMap(g=>g.candidates.map(c=>({c,ready:c.addToSquadEnabled&&g.keeper.addToSquadEnabled})));
   const a=live.accountSummary[id];if(!obj(a)||cs.length!==raw.accounts[id].stageOneCount||a.reviewed!==cs.length||a.priority!==cs.filter(x=>x.ready).length||a.deferred!==cs.filter(x=>!x.ready).length)return null;
  }
 }
 return raw as ReleaseReview;
}
export function readAudit(attempt:unknown,revision:number|null,latestSnapshotAt:string,rawLedger?:unknown):AuditView|null{
 if(!obj(attempt))return null;
 const census=parseCensus(attempt.ordinaryVariantCensus);if(!census)return null;
 // A newer full inventory supersedes this supplementary audit.
 if(date(latestSnapshotAt)&&Date.parse(latestSnapshotAt)>Date.parse(census.observedThrough))return null;
 const review=parseReview(attempt.ordinaryReleaseReview,census);
 const dex:AuditView['dex']={};
 const accounts=attempt.roadsideAudit?.accounts;
 for(const id of ACCOUNT_IDS){const v=accounts?.[id]?.dexTotal;if(int(v))dex[id]=v;}
 let ledger:ReleaseLedger|null=null;
 if(review&&revision!==null&&obj(rawLedger)&&typeof rawLedger.auditId==='string'&&rawLedger.baseRevision===Number(review.cloudBaseRevision)&&rawLedger.observedThrough===census.observedThrough&&rawLedger.verifiedThrough===review.priorityLiveVerification?.observedThrough&&typeof rawLedger.stale==='boolean'&&typeof rawLedger.staleReason==='string'&&Array.isArray(rawLedger.candidates)&&int(rawLedger.recorded)&&int(rawLedger.eventHatches)&&int(rawLedger.ordinaryHatches??0)&&int(rawLedger.decorAcquisitions??0)){
  const projected=parseCensus(rawLedger.projectedCensus);
  const cs=rawLedger.candidates;
  const expected=Object.values(review.accounts).reduce((n,a)=>n+a.stageOneCount,0);
  const ids=new Set(cs.map(c=>c?.id));
  if(projected&&projected.observedThrough===census.observedThrough&&cs.length===expected&&ids.size===expected&&cs.every(c=>obj(c)&&typeof c.id==='string'&&ACCOUNT_IDS.includes(c.account)&&species(c.species)&&typeof c.evidence==='string'&&typeof c.canRecord==='boolean'&&typeof c.recorded==='boolean'&&typeof c.blockReason==='string'&&(!c.recorded||!c.canRecord))&&cs.filter(c=>c.recorded).length===rawLedger.recorded&&projected.totals.rosterTotal===census.totals.rosterTotal+rawLedger.eventHatches+(rawLedger.ordinaryHatches??0)-rawLedger.recorded)ledger=rawLedger as ReleaseLedger;
 }
 const stale=ledger?ledger.stale:revision===null||!review||Number(review.cloudBaseRevision)!==revision;
 return {census:ledger?.projectedCensus??census,observedCensus:census,review,dex,ledger,stale,staleReason:ledger?.staleReason??(stale?'盤點後有手動紀錄變更，或目前無法核對紀錄版本；以下仍為當次實測，不推算新的款式或個體狀態。':'')};
}
export type MissingVariant=Pick<Variant,'category'|'series'|'species'>&{scope:'verified'|'clue'};
export function missingVariants(view:AuditView,id:AuditAccountId):MissingVariant[]{
 const own=view.census.accounts[id].variants;
 const have=new Set(own.filter(v=>v.count>0).map(key));
 const candidates:MissingVariant[]=[];
 // Only explicitly enumerated and complete roadside catalog is used as guaranteed scope.
 for(const sp of SPECIES)for(const variant of ROAD_VARIANTS)candidates.push({category:'roadside',series:variant,species:sp,scope:'verified'});
 // Observations of exact named series from other accounts are collection clues, not a full catalog.
 for(const a of Object.values(view.census.accounts))for(const v of a.variants){
  if(v.category==='roadside'||v.count<=0||v.series==='observedDesign'||!SERIES[v.series])continue;
  candidates.push({category:v.category,series:v.series,species:v.species,scope:'clue'});
 }
 const used=new Set<string>();
 return candidates.filter(v=>{const k=key(v);if(have.has(k)||used.has(k))return false;used.add(k);return true;});
}
export function liveRows(review:ReleaseReview|null,id:AuditAccountId){
 return (review?.priorityLiveVerification?.groups??[]).filter(g=>g.account===id).flatMap(g=>g.candidates.map(c=>({species:g.species,series:g.variant,keeper:g.keeper,candidate:c,priority:c.addToSquadEnabled&&g.keeper.addToSquadEnabled})));
}
export function friendshipLabel(s:string){return s.replace('4 red with initial gold progress','4 紅心・初期金心').replace('1 gold, second partly gold, 2 red','1 金心・第 2 金心培養中').replace('1 gold and 3 red','1 金心＋3 紅心').replace('4 red','4 紅心');}
