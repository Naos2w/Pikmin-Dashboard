import type {MutationQueue} from './mutation-queue.mjs';
export function readQueues():Promise<MutationQueue[]>;
export function replaceQueue(expected:MutationQueue|null,next:MutationQueue|null):Promise<MutationQueue|null>;
