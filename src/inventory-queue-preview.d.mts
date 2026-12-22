import type {SyncState} from './manual';
import type {MutationQueue} from './mutation-queue.mjs';
export function previewInventoryQueue<D,S,A>(state:SyncState<D,S>,q:MutationQueue):{account:A;marks:number[];quantity:number;rows:{color:number;quantity:number;delta:number;label:string;kind:string}[];ordinaryIds:string[];recommendations:string[]};
