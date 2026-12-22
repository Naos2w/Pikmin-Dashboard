import type {SyncState,SeedItem} from './manual';
import type {MutationQueue} from './mutation-queue.mjs';
export function previewDecorQueue<D,S>(state:SyncState<D,S>,q:MutationQueue,now?:string):{owned:string[];newKeys:string[];items:SeedItem[];rows:{label:string;keys:string[];seedId?:string}[]};
