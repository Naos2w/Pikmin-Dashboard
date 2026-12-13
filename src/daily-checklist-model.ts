import type {Candidate,AcquisitionRow} from './smart-management.mjs';
import type {ManagementAccount} from './management-summary.mjs';

type DailyStatus='pending'|'done'|'verify'|'deferred';
type DailyRow={id:string;status:DailyStatus;reason:string;completedAt?:string;eventId?:string};
export type DailyRelease=DailyRow&({kind:'release';candidate:Candidate}|{kind:'releaseGroup';group:{id:string;kind:'ordinary'|'event';category:string;series:string;species:Candidate['species'];label:string;held:number;max:number};slot:number;slots:number});
export type DailyAcquire=DailyRow&{kind:'acquire';target:AcquisitionRow};
export type DailyAccountPlan={available:boolean;release:DailyRelease[];acquire:DailyAcquire[];releaseNeeded:number;releaseShortfall:number;seedFree:number;freeSlots?:number;management?:ManagementAccount|null;reason?:string};
export type DailyPlan={schema:'daily-plan-v1';date:string;cutoffAt:string;anchorAt:string;nextRefreshAt:string;baseKey:string;revision:number;policy?:{mode:'element-event-collection';freeTarget:number;elementMinimum:number};accounts:Record<'main'|'c1'|'c2',DailyAccountPlan>};
