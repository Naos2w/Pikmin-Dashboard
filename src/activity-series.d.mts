export type ActivitySeries={id:string;label:string;category:string;colors:number[];start:string;end:string};
export function activitySeries(id:string):ActivitySeries|null;
export function activitySeriesForLabel(label:string|null|undefined):ActivitySeries|null;
export function activeActivitySeries(now?:Date|string):ActivitySeries[];
