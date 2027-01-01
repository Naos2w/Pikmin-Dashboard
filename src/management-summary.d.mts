import type {Species} from './ordinary-audit-model';
import type {SeedItem,SmartChange} from './manual';
import type {EventRow} from './full-census';
export type ManagementAccount={counts:number[];total:number;ordinary:(number|null)[];gaps:(number|null)[];pots:number[];remaining:(number|null)[];preferred:Species[];elementReady:number;elementMinimum:number;eventTarget:number;activeSeries:{id:string;label:string;end:string;count:number;uncertain:boolean;catalogTotal?:number;unconfirmed?:Species[]}[];activeEventCount:number;activeEventUncertain:boolean};
export const speciesOrder:Species[];
export const transitionOrdinary:number[];
export const elementIndices:number[];
export function summarizeAccount(input:{census?:{eventVariants?:EventRow[]};counts?:number[];items?:SeedItem[];changes?:SmartChange[];now?:Date|string;elementMinimum?:number;eventTarget?:number;collectionKeys?:string[]}):ManagementAccount|null;

