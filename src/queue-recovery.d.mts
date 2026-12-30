import type {SyncState,SingleRecordAction} from './manual';
import type {MutationQueue} from './mutation-queue.mjs';
export type RecoveryRow={index:number;status:'valid'|'conflict'|'excluded';message?:string;suggestion?:SingleRecordAction;converted?:boolean};
export function reviewGlobalQueue(state:SyncState<any,any>,source:MutationQueue,excluded:number[],requestId:string,now?:string,converted?:number[]):{queue:MutationQueue;rows:RecoveryRow[];canApply:boolean};
