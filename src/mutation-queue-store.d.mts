import type {StoredQueue} from './mutation-queue.mjs';
export function readQueues():Promise<StoredQueue[]>;
export function replaceQueue(expected:StoredQueue|null,next:StoredQueue|null):Promise<StoredQueue|null>;
export function replaceQueues(expected:StoredQueue[],next:StoredQueue[]):Promise<StoredQueue[]>;
