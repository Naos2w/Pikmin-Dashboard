import React,{createContext,useContext,useEffect,useState} from 'react';
export type ThemePreference='system'|'light'|'dark';
const KEY='pikmin-dashboard.theme';
const valid=(x:unknown):x is ThemePreference=>x==='system'||x==='light'||x==='dark';
export function resolveTheme(preference:ThemePreference,systemDark:boolean){return preference==='system'?(systemDark?'dark':'light'):preference;}
function loadPreference():ThemePreference{try{const x=localStorage.getItem(KEY);return valid(x)?x:'system'}catch{return 'system'}}
const Context=createContext<{preference:ThemePreference;setPreference:(value:ThemePreference)=>void;effective:'light'|'dark'}>({preference:'system',setPreference:()=>{},effective:'light'});
export function ThemeProvider({children}:{children:React.ReactNode}){
 const [preference,setPref]=useState<ThemePreference>(loadPreference);
 const [systemDark,setSystemDark]=useState(()=>window.matchMedia('(prefers-color-scheme: dark)').matches);
 const effective=resolveTheme(preference,systemDark);
 useEffect(()=>{const media=window.matchMedia('(prefers-color-scheme: dark)');const listener=()=>setSystemDark(media.matches);media.addEventListener('change',listener);const storage=(e:StorageEvent)=>{if(e.key===KEY||e.key===null)setPref(loadPreference())};window.addEventListener('storage',storage);return()=>{media.removeEventListener('change',listener);window.removeEventListener('storage',storage)}},[]);
 useEffect(()=>{document.documentElement.dataset.theme=effective;document.documentElement.style.colorScheme=effective;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',effective==='dark'?'#151d19':'#f3f6f1')},[effective]);
 function setPreference(value:ThemePreference){if(!valid(value))return;setPref(value);try{localStorage.setItem(KEY,value)}catch{}}
 return <Context.Provider value={{preference,setPreference,effective}}>{children}</Context.Provider>;
}
export function ThemeControl(){const {preference,setPreference,effective}=useContext(Context);return <label className="theme-control" title="網站外觀"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{effective==='dark'?<path d="M20 14a8.5 8.5 0 0 1-10-10 8.5 8.5 0 1 0 10 10Z"/>:<><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>}</svg><span className="theme-label">外觀</span><select aria-label="網站外觀" value={preference} onChange={e=>setPreference(e.target.value as ThemePreference)}><option value="system">跟隨系統</option><option value="light">淺色</option><option value="dark">深色</option></select></label>}
