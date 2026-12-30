export type ReviewedGroup={kind:'event'|'roadsideAggregate';color:number;category:string;series:string;count:number;expected:number;evidence:string[]};
export type RosterReview={censusId:string;observedAt:string;groups:ReviewedGroup[];invalidated:number;individualsVerified:false};
export function rosterReview(changes:import('./manual').SmartChange[]):RosterReview|null;
export function groupSpecies(color:number):import('./ordinary-audit-model').Species|undefined;
