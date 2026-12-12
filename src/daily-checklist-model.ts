import type {Candidate,AcquisitionRow} from './smart-management.mjs';

type DailyStatus='pending'|'done'|'verify'|'deferred';
type DailyRow={id:string;status:DailyStatus;reason:string;completedAt?:string;eventId?:string};
export type DailyRelease=DailyRow&{kind:'release';candidate:Candidate};
export type DailyAcquire=DailyRow&{kind:'acquire';target:AcquisitionRow};
export type DailyAccountPlan={available:boolean;release:DailyRelease[];acquire:DailyAcquire[];releaseNeeded:number;releaseShortfall:number;seedFree:number;reason?:string};
export type DailyPlan={schema:'daily-plan-v1';date:string;cutoffAt:string;anchorAt:string;nextRefreshAt:string;baseKey:string;revision:number;accounts:Record<'main'|'c1'|'c2',DailyAccountPlan>};
