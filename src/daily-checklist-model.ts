import type {Candidate,AcquisitionRow} from './smart-management.mjs';
import type {ManagementAccount} from './management-summary.mjs';

type DailyStatus='pending'|'done'|'verify'|'deferred';
type DailyRow={id:string;status:DailyStatus;reason:string;completedAt?:string;eventId?:string};
export type DailyRelease=DailyRow&({kind:'release';candidate:Candidate}|{kind:'releaseGroup';group:{id:string;kind:'ordinary'|'event';category:string;series:string;species:Candidate['species'];label:string;held:number;max:number;reviewed?:boolean};slot:number;slots:number});
export type DailyAcquire=DailyRow&{kind:'acquire';target:AcquisitionRow};
export type StrategyReview={id:string;species:Candidate['species'];category:string;label:string;held:number;ordinal?:number;hearts?:number;heartSlots?:number;favorite?:'nonFavorite'|'unknown';observedAt?:string;section?:string;row?:number;col?:number;keeperOrdinals?:number[];tier:'check'|'conditional'|'protected';reason:string;quantity:number};
export type StrategyGrowth={id:string;species:Candidate['species'];category:string;label:string;difficulty:string;missing:string[];origin:string;ordinal?:number};
export type StrategyEventGrowth={id:string;species:Candidate['species'];category:string;label:string;ordinal?:number;stage:'red'|'new'|'gold'|'verify';hearts:number|null;origin:string;observedAt?:string};
export type StrategySeed={id:string;species:Candidate['species']|'gold'|'large';category:string;label:string;series:string|null;difficulty:string;missing:string[];planted:boolean;ready:boolean;action:'hatch'|'event'|'pastEvent'|'eventReview'|'plant'};
export type GoldGroupReview={id:string;species:Candidate['species'];category:string;series:string;label:string;difficulty:string;held:number;goldKnown:number;quantity:number;heldAfter:number;reason:string;scopedReviewId?:string;observedAt?:string};
export type DailyStrategy={goldReviewCount?:number;goldReview?:GoldGroupReview[];free:number;reserve:number;planted:number;nowNeed:number;afterHatchNeed:number;safePending:number;reviewCount:number;conditionalCount:number;protectedCount?:number;shortfall:number;review:StrategyReview[];protectedReview?:StrategyReview[];eventGrowth?:StrategyEventGrowth[];ordinaryTraining?:StrategyEventGrowth[];growth:StrategyGrowth[];seeds:StrategySeed[]};
export type ReviewDone={id:string;species:Candidate['species'];category:string;label:string;ordinal?:number;quantity?:number;goldReview?:true;eventId:string;completedAt:string};
export type DailyAccountPlan={available:boolean;release:DailyRelease[];acquire:DailyAcquire[];releaseNeeded:number;releaseShortfall:number;seedFree:number;freeSlots?:number;management?:ManagementAccount|null;strategy?:DailyStrategy;reviewDone?:ReviewDone[];reason?:string};
export type DailyPlan={schema:'daily-plan-v1';date:string;cutoffAt:string;anchorAt:string;nextRefreshAt:string;baseKey:string;revision:number;policy?:{mode:'element-event-collection';freeTarget:number;elementMinimum:number};accounts:Record<'main'|'c1'|'c2',DailyAccountPlan>};

