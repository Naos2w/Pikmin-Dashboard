// Local Tailscale mode deliberately has no managed cloud-auth dependency.
// Vite's local-only alias selects this adapter; cloud builds use cloud-auth.tsx.
import type {ReactNode} from 'react';
export const cloudBuild=false;
export function apiFetch(path:string,init:RequestInit={}):Promise<Response>{
 return fetch(path,init);
}
export function CloudGate(_props:{children:ReactNode}):never{
 throw new Error('Cloud authentication cannot run in the local build.');
}
