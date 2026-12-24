import type {AccountId,SingleRecordAction,SeedItem,SyncState} from './manual';
import type {MutationQueue,MutationGroup} from './mutation-queue.mjs';
export function actionGroup(state:SyncState<any,any>,a:SingleRecordAction):Exclude<MutationGroup,'all'>|null;
export function previewGlobalQueue<D,S extends {accounts:Record<AccountId,any>}>(state:SyncState<D,S>,q:MutationQueue,now?:string):{current:S;marks:Record<AccountId,number[]>;seedDetails:Record<AccountId,SeedItem[]>;decorCollection:Record<AccountId,string[]>;rows:{account:AccountId;group:Exclude<MutationGroup,'all'>;kind:string}[]};
