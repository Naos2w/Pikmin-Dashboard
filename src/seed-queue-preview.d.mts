import type {MutationQueue} from './mutation-queue.mjs';
import type {SingleRecordAction,SeedItem,SyncState,ManualSeedling} from './manual';
export function seedRecommendation<D,S>(state:SyncState<D,S>,action:SingleRecordAction):SingleRecordAction|null;
export function previewSeedQueue<D,S,A extends {total:number;counts?:number[];seedling?:ManualSeedling}>(state:SyncState<D,S>,queue:MutationQueue,now?:string):{account:A;items:SeedItem[];newKeys:string[];stored:number;planted:number};
