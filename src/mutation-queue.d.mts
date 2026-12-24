import type {AccountId,SingleRecordAction,RecordAction} from './manual';
export type MutationGroup='seed'|'inventory'|'decor'|'all';
export type Version={baseKey:string;revision:number};
export type GroupSubmission=Version&{requestId:string;action:{account:AccountId;kind:'batch';group:MutationGroup;confirmed:true;actions:SingleRecordAction[]}};
export type MutationQueue=Version&{version:1;account:AccountId;group:MutationGroup;requestId:string;actions:SingleRecordAction[];submission:GroupSubmission|null};
export type UndoAction=Extract<RecordAction,{kind:'undo'|'undoBatch'}>;
export type UndoQueue=Version&{version:1;account:AccountId;group:'undo';requestId:string;actions:[UndoAction];submission:Version&{requestId:string;action:UndoAction}};
export type StoredQueue=MutationQueue|UndoQueue;
export const mutationGroups:Readonly<Record<Exclude<MutationGroup,'all'>,readonly string[]>>;
export const MAX_GROUP_ACTIONS:number;
export const MAX_GLOBAL_ACTIONS:number;
export function mutationGroupFor(kind:string):MutationGroup|null;
export function eventIdFor(requestId:string,index:number):string;
export function newQueue(account:AccountId,group:MutationGroup,requestId:string,version:Version):MutationQueue;
export function appendActions(queue:MutationQueue,actions:SingleRecordAction[]):MutationQueue;
export function prepareCommit(queue:MutationQueue,version:Version):MutationQueue;

export function mergeDraftQueues(queues:StoredQueue[],requestId:string):MutationQueue|null;
