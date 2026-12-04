export const COLOR_NAMES=['紅色','黃色','藍色','紫色','白色','羽翅','岩石','冰凍'] as const;
export const COLOR_SWATCHES=['#d74e49','#e4bb39','#4387cc','#9361bd','#d8dfe6','#df83b2','#69717d','#56bdcf'];
export type DecorPhase='transition'|'longTerm';
export type DecorCounts={ordinary:number[];former:number[];current:number[];unadorned?:number[]};
export type HeartTotal={visibleGold:number;fullRedClear:number;belowFullRedClear:number;uncertain:number;fullGoldClear:number};
export type DecorAccount={total:number;counts?:number[];currentEventMinimum?:number[];decorCounts?:DecorCounts;decorSeries?:Record<string,number[]>;heartsTotals?:Record<'ordinary'|'former'|'current',HeartTotal>};
export type DecorCandidate={color:number;decorGroup?:'ordinary'|'former';seriesKey?:string};
export function projectDecor<T extends DecorAccount & {releaseCandidates?:DecorCandidate[]}>(a:T,marks:number[]):T {
 if(!marks.length||!a.decorCounts)return a;
 const out=structuredClone(a);
 for(const i of marks){
   const r=out.releaseCandidates?.[i];
   if(!r?.decorGroup||!r.seriesKey){delete out.decorCounts;delete out.decorSeries;delete out.heartsTotals;return out;}
   out.decorCounts![r.decorGroup][r.color]--;
   if(out.decorSeries?.[r.seriesKey])out.decorSeries[r.seriesKey][r.color]--;
   else delete out.decorSeries;
 }
 delete out.heartsTotals;
 return out;
}
export const total=(a:number[])=>a.reduce((x,y)=>x+y,0);
export const ordinaryTargets:Record<DecorPhase,number[]>={transition:[30,30,30,20,30,15,30,15],longTerm:[35,35,35,20,35,15,35,15]};
export const combatTargets=[40,40,40,20,40,15,40,15];
export const phaseLabels={transition:'過渡期',longTerm:'長期目標'};
export function policy(phase:DecorPhase,capacity=300){
 const ordinary=total(ordinaryTargets[phase]),combat=total(combatTargets),current=40,reserve=10;
 return {ordinary,former:combat-ordinary,current,reserve,activity:combat-ordinary+current,required:combat+current+reserve,over:Math.max(0,combat+current+reserve-capacity)};
}
const eight=(a:unknown):a is number[]=>Array.isArray(a)&&a.length===8&&a.every(x=>Number.isInteger(x)&&x>=0);
export function classify(a:DecorAccount,allowVerified=true){
 const valid=eight(a.counts)&&total(a.counts)===a.total;
 const counts=valid?a.counts!:null;
 const c=a.decorCounts;
 const minimaValid=!!counts&&eight(a.currentEventMinimum)&&a.currentEventMinimum.every((v,i)=>v<=counts[i]);
 const minimum=minimaValid?a.currentEventMinimum!:null;
 const exact=!!(allowVerified&&counts&&c&&eight(c.ordinary)&&eight(c.former)&&eight(c.current)&&
   (!c.unadorned||(eight(c.unadorned)&&c.unadorned.every((v,i)=>v<=c.ordinary[i])))&&
   counts.every((v,i)=>v===c.ordinary[i]+c.former[i]+c.current[i]&&(!minimum||c.current[i]>=minimum[i])));
 const current=exact?c!.current:minimum;
 return {counts,exact,ordinary:exact?c!.ordinary:null,former:exact?c!.former:null,current,
   unadorned:exact&&c!.unadorned?c!.unadorned:null,
   unknown:exact?0:a.total-(current?total(current):0),
   unclassified:counts?counts.map((v,i)=>exact?0:v-(current?.[i]??0)):null};
}
