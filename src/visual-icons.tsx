import React from 'react';
import {artworkReference} from './artwork-reference';
import {SPECIES,SPECIES_COLOR,SPECIES_LABEL,categoryLabel,seriesLabel} from './ordinary-audit-model';
import './visual-icons.css';
// Original abstract UI glyphs. No copyrighted game-art files are included.
const paths:Record<string,string>={
 sprout:'M12 22v-9M12 14C6 14 3 10 3 5c6 0 9 3 9 9Zm0-1C12 7 16 3 21 3c0 6-3 10-9 10Z',
 restaurant:'M6 3v7m4-7v7M3 3v5a4 4 0 0 0 8 0V3M7 12v9M19 3c-3 3-4 7-4 11h4m0-11v18',
 chefHat:'M6 16v-4a4 4 0 1 1 3-7 5 5 0 0 1 6 0 4 4 0 1 1 3 7v4M6 16h12v4H6z',
 cafe:'M4 8h13v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Zm13 1h2a3 3 0 0 1 0 6h-2M8 2v3m5-3v3M3 22h16',
 sweet:'M4 12a8 8 0 0 1 16 0v3a8 8 0 0 1-16 0zM4 12h16m-15 3h14',
 donut:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 6a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z',
 cinema:'M3 7h18v14H3zM3 7l3-4h15l-3 4M8 3 5 7m9-4-3 4m9-4-3 4M9 11l6 3-6 3z',
 pharmacy:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
 toothbrush:'M4 18 15 7m-3-2 4-3 5 5-4 4m-2-7 5 5m-7-3 5 5',
 zoo:'M8 15c-1-3 2-6 4-6s5 3 4 6c0 3 4 3 3 5-1 2-5 0-7 0s-6 2-7 0c-1-2 3-2 3-5ZM5 9a2 3 0 1 0 0-6 2 3 0 1 0 0 6Zm7-3a2 3 0 1 0 0-6 2 3 0 1 0 0 6Zm7 3a2 3 0 1 0 0-6 2 3 0 1 0 0 6Z',
 forest:'M12 2 5 11h4l-6 8h18l-6-8h4L12 2Zm0 17v3',
 stagBeetle:'M9 6 6 2M15 6l3-4M12 6c4 0 6 4 6 8s-2 7-6 7-6-3-6-7 2-8 6-8Zm0 0v15M6 10 3 7m3 7H2m5 4-4 3m15-11 3-3m-3 7h4m-5 4 4 3',
 acorn:'M12 3V1m0 2c6 0 9 3 9 6H3c0-3 3-6 9-6ZM5 9c0 6 3 10 7 12 4-2 7-6 7-12',
 water:'M12 3c4 5 7 9 7 13a7 7 0 0 1-14 0c0-4 3-8 7-13Zm-4 13c0 2 1 3 3 4',
 lure:'M4 3 20 18M5 3v9c0 3 2 5 4 5s4-2 4-4m3 5v2a2 2 0 1 0 4 0v-3m-2 4 3-3',
 post:'M3 5h18v14H3zM3 5l9 8 9-8',
 art:'M3 3h18v18H3zM6 17l5-6 3 3 4-5M16 7h.1',
 airport:'M12 2v20M4 16l8-6 8 6m-15-3L3 7l9 3 9-3-2 6M9 20l3-2 3 2',
 station:'M5 3h14v14H5zM5 11h14M9 17l-4 5m10-5 4 5M9 14h.1m6 0h.1',
 ticket:'M3 5h18v4a3 3 0 0 0 0 6v4H3v-4a3 3 0 0 0 0-6zM14 5v3m0 3v2m0 3v3',
 beach:'M3 18h18M12 18V7M4 9a8 8 0 0 1 16 0Z',
 burger:'M4 10a8 8 0 0 1 16 0H4Zm-1 4h18M4 18h16v2H4zM9 6h.1m5 1h.1',
 convenience:'M3 9h18v12H3zM2 9l3-6h14l3 6M8 21v-7h5v7M16 13h3v3h-3',
 bottleCap:'M6 5h12l3 7-3 7H6l-3-7 3-7Zm2 3 1 8m3-8v8m4-8-1 8',
 snack:'M6 3h12l2 4-2 14H6L4 7zM4 7h16M7 17l10-8',
 supermarket:'M3 9h18l-3 11H6zM8 9l4-6 4 6m-7 4v4m6-4v4',
 banana:'M4 4c5 9 11 12 17 8-1 6-6 10-11 8C4 17 2 10 4 4Z',
 mushroom:'M12 3c5 0 9 5 9 10H3c0-5 4-10 9-10Zm-3 10v8h6v-8M7 8h.1m9 1h.1',
 bakery:'M4 19C1 15 6 8 11 5c4-3 7-3 9 0s-3 10-8 13c-4 3-7 3-8 1Zm5-9 4 3m1-7 4 3',
 pastry:'M4 20 7 8l5-4 5 4 3 12H4Zm3-12h10m-9 6h8',
 hair:'M5 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm3-6 13 12M8 16 21 4',
 clothing:'M8 3 3 6l3 5 3-2v12h6V9l3 2 3-5-5-3c-1 4-7 4-8 0Z',
 park:'M12 22v-9M12 14C6 13 3 10 5 7c2-3 5 0 7 4-1-5 0-8 3-8s4 4 1 8c4-3 8-2 7 1-1 4-6 4-11 2Z',
 fourLeaf:'M12 12C4 13 2 9 5 5s7-2 7 7Zm0 0c-1-8 3-10 7-7s2 7-7 7Zm0 0c8-1 10 3 7 7s-7 2-7-7Zm0 0c1 8-3 10-7 7s-2-7 7-7Zm0 4v6',
 library:'M3 4h7a3 3 0 0 1 2 3v14a4 4 0 0 0-3-2H3Zm18 0h-7a3 3 0 0 0-2 3v14a4 4 0 0 1 3-2h6Z',
 roadside:'M8 21 10 3m6 18L14 3M12 7v3m0 4v3',
 sticker:'M4 3h16v11l-7 7H4zM13 21v-7h7M8 8h8m-8 4h3',
 coin:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 3v12m3-9h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9',
 sushi:'M5 5h14l3 6v7H2v-7zM2 11h20M8 5l-1 6m9-6 1 6M8 15h8',
 mountain:'m2 21 8-16 5 9 3-5 4 12H2Z',
 stadium:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0-3 6 3 5 3-5-3-6M3 12l6-3m6 0 6 3m-9 2v7',
 rain:'M3 13a9 9 0 0 1 18 0H3Zm9 0v6a2 2 0 0 0 4 0m-4-15V2',
 snow:'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3',
 themePark:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 0v20M2 12h20M5 5l14 14M5 19 19 5',
 bus:'M3 5h18v13H3zM3 8h18M8 8v6m8-6v6M3 14h18M7 18v3m10-3v3',
 italian:'M3 4c8-4 16 3 18 8L3 22zM7 7l10 5M8 12h.1m4 2h.1',
 ramen:'M2 12h20c-1 6-5 9-10 9S3 18 2 12Zm3-3 9-7m-3 7 9-7',
 bridge:'M2 18h20M3 17c0-12 18-12 18 0M5 11v7m7-13v13m7-7v7',
 hotel:'M3 20V4h2v9h15v-3h2v10M5 17h17M7 8h6v5H7z',
 cosmetics:'M8 21v-8h8v8H8Zm1-8V8h6v5M9 8V4l6-2v6',
 shrine:'M3 5h18M1 8h22M5 8v14m14-14v14M4 13h16',
 battery:'M4 5h16v15H4zM9 2h6v3M12 8l-3 5h5l-2 4',
 curry:'M2 12h20c-1 6-5 9-10 9S3 18 2 12ZM7 5c0 3 3 2 3 5m3-7c0 3 3 2 3 5',
 tools:'M14 3a6 6 0 0 0-7 8L2 17l5 5 6-6a6 6 0 0 0 8-7l-5 4-4-4z',
 university:'M2 9 12 3l10 6-10 5L2 9Zm4 3v6c4 3 8 3 12 0v-6',
 taco:'M3 19a9 9 0 0 1 18 0H3Zm2-5 2-3 3 2 3-3 3 3 2-2 2 3',
 laundry:'M4 3h16v18H4zM4 7h16M12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
 korean:'M3 10h18v11H3zM5 10V7h14v3M8 7c-2-3 3-5 4-2 1-3 6-1 4 2M7 15h10',
 stationery:'m4 20 2-7L17 2l5 5-11 11-7 2Zm3-7 5 5M15 4l5 5',
 salad:'M3 12h18c0 6-4 9-9 9s-9-3-9-9Zm9 0C5 11 5 5 5 3c7 0 7 5 7 9Zm0 0c0-6 4-9 8-9 0 6-3 8-8 9',
 seed:'M12 21c-5 0-8-3-8-7s4-7 8-12c4 5 8 8 8 12s-3 7-8 7Zm0 0V10',
 event:'M3 9h18v12H3zM2 5h20v4H2zM12 5v16M12 5C5 5 5 0 9 1l3 4Zm0 0c7 0 7-5 3-4l-3 4Z'
};
const aliases:Record<string,string>={chefHatRare:'chefHat',cup:'cafe',cupRare:'cafe',macaron:'sweet',popcorn:'cinema',toothbrushRare:'toothbrush',stagBeetleRare:'stagBeetle',acornRare:'acorn',lureRare:'lure',stamp:'post',frame:'art',airplane:'airport',train:'station',ticketRare:'ticket',luggageTag:'ticket',shell:'beach',bananaRare:'banana',frenchBread:'bakery',frenchBreadRare:'bakery',scissors:'hair',scissorsRare:'hair',hairTie:'clothing',threeLeaf:'park',threeLeafRare:'park',fourLeafRare:'fourLeaf',book:'library',greenSticker:'sticker',blueSticker:'sticker',yellowSticker:'sticker',coinRare:'coin',ballKeychain:'stadium',ballKeychainRare:'stadium',leafHat1:'rain',leafHat2:'rain',leafHat3:'rain',ferrisWheel:'themePark',pirateShip:'themePark',pizza:'italian',pasta:'ramen',makeup:'cosmetics',amenity:'hotel',bowl:'curry',crest:'university',kimchi:'korean',laundryItem:'laundry'};
export function DecorIcon({category,series,small=false}:{category:string;series?:string|null;small?:boolean}){
 const shape=series?(aliases[series]??series):category;
 const path=paths[shape]??paths[category]??paths.sprout;
 const sticker=series==='greenSticker'?'green':series==='blueSticker'?'blue':series==='yellowSticker'?'yellow':undefined;
 const rare=series?.endsWith('Rare');
 return <span className={'decor-icon'+(small?' is-small':'')+(rare?' is-rare':'')} data-sticker={sticker} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>{rare&&<span className="decor-rare-dot"/>}</span>;
}
export function SpeciesIcon({speciesIndex,species}:{speciesIndex?:number;species?:string}){
 const s=SPECIES.find(x=>x===species)??SPECIES[speciesIndex??0]??'red',color=SPECIES_COLOR[s];
 const shape=s==='rock'?'M12 5 21 10 19 20 7 21 3 13z':s==='ice'?'M12 4 20 9 20 18 12 22 4 18 4 9z':'M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z';
 return <svg className="species-icon dot" aria-hidden="true" viewBox="0 0 24 24"><path d={shape} fill={color} stroke="var(--species-outline)" strokeWidth="1"/><path d="M12 8V4m0 1C12 1 16 0 19 1c-1 4-4 5-7 4Z" fill="var(--icon-fg)" stroke="var(--icon-fg)" strokeWidth="1" strokeLinecap="round"/>{s==='winged'&&<path d="M5 11C1 8 0 12 2 15m17-4c4-3 5 1 3 4" fill="none" stroke="var(--icon-fg)" strokeWidth="1.3"/>}</svg>;
}
export function ArtworkLink({category,series,species}:{category:string;series:string;species:string}){
 const {url,exact}=artworkReference(category,series,species);
 return <a className="artwork-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={(exact?'查看 Wiki 原圖：':'查看 Wiki 圖鑑：')+categoryLabel(category)+' '+seriesLabel(series)+' '+(SPECIES_LABEL[species as keyof typeof SPECIES_LABEL]??species)} title={exact?'Pikipedia 原圖（另開頁面）':'Pikipedia 圖鑑（款式尚無精確連結）'}><span>{exact?'原圖':'參考'}</span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M6 3h7v7m0-7L5 11M4 5H2v9h9v-2" strokeLinecap="round" strokeLinejoin="round"/></svg></a>;
}
