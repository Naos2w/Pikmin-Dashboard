export type CatalogKind='ordinary'|'rare'|'weather'|'regional';
export type CatalogSpecies='red'|'yellow'|'blue'|'purple'|'white'|'winged'|'rock'|'ice';
export type CatalogVariant={category:string;categoryName:string;series:string;name:string;species:CatalogSpecies;kind:CatalogKind};
export const CATALOG_DATE:string;
export const CATALOG_SOURCES:{name:string;url:string}[];
export const CATALOG:CatalogVariant[];
export const CATEGORIES:{id:string;name:string}[];
export const CATALOG_UNCERTAINTY:string;
export function speciesIndex(s:string):number;
export function isCatalogCategory(s:unknown):boolean;
export function isCatalogVariant(category:string,series:string,color?:number|null):boolean;

export type CollectionCardSlot={species:CatalogSpecies;state:'held'|'missing'|'unknown';count:number|null};
export type CollectionCard={id:string;name:string;series:{id:string;name:string;slots:CollectionCardSlot[]}[]};
export function collectionCards(families:import('./full-census').FamilyRow[],options?:{uncertainSpecies?:string[];unresolvedGroups?:string[];unreliable?:boolean}):CollectionCard[];

export function applyCollectionOwnership<T extends {id:string;series:{id:string;slots:{species:string;state:'held'|'missing'|'unknown';count:number|null}[]}[]}>(groups:T[],owned?:string[],options?:{event?:boolean}):T[];
