// Public reference data only. No account-specific data is bundled.
// Snapshot checked 2026-12-08 against Pikipedia's Decor gallery and official notices.
export const CATALOG_DATE='2026-12-08';
export const CATALOG_SOURCES=[
 {name:'Pikipedia・飾品圖鑑',url:'https://www.pikminwiki.com/Decor_Pikmin'},
 {name:'官方・稀有飾品說明',url:'https://niantic.helpshift.com/hc/en/23-pikmin-bloom/faq/4812-what-are-rare-decor-pikmin/'},
 {name:'官方・文具店',url:'https://pikminbloom.com/news/june26-stationerydecor'},
 {name:'官方・韓式料理',url:'https://pikminbloom.com/news/mar26-kimchidecor'},
 {name:'官方・主題樂園',url:'https://pikminbloom.com/en/news/0805'}
];
const groups=[
 ["restaurant","餐廳",[["chefHat","廚師帽","8"],["chefHatRare","稀有廚師帽","8","rare"]]],
 ["cafe","咖啡廳",[["cup","咖啡杯","8"],["cupRare","稀有咖啡杯","7","rare"]]],
 ["sweet","甜點店",[["macaron","馬卡龍","7"],["donut","甜甜圈","7"]]],
 ["cinema","電影院",[["popcorn","爆米花","7"]]],
 ["pharmacy","藥局",[["toothbrush","口腔清潔用品","8"],["toothbrushRare","稀有口腔清潔用品","8","rare"]]],
 ["zoo","動物園",[["dandelion","蒲公英","7"]]],
 ["forest","森林",[["stagBeetle","鍬形蟲","8"],["acorn","橡實","8"],["stagBeetleRare","稀有鍬形蟲","8","rare"],["acornRare","稀有橡實","8","rare"]]],
 ["water","水邊",[["lure","擬餌","7"],["lureRare","稀有擬餌","7","rare"]]],
 ["post","郵局",[["stamp","郵票","7"]]],
 ["art","美術館",[["frame","畫框","7"]]],
 ["airport","機場",[["airplane","玩具飛機","7"],["luggageTag","行李吊牌","8"]]],
 ["station","車站",[["train","紙模型電車","7"],["ticket","車票","8"],["ticketRare","稀有車票","8","rare"]]],
 ["beach","海灘",[["shell","貝殼","7"]]],
 ["burger","漢堡店",[["burger","速食造型","7"]]],
 ["convenience","便利商店",[["bottleCap","瓶蓋","7"],["snack","零食","7"]]],
 ["supermarket","超市",[["mushroom","蘑菇","7"],["banana","香蕉","7"],["bananaRare","稀有香蕉","7","rare"]]],
 ["bakery","麵包店",[["frenchBread","法國麵包","8"],["pastry","糕點","8"],["frenchBreadRare","稀有法國麵包","7","rare"]]],
 ["hair","美髮沙龍",[["scissors","剪刀／梳子","7"],["scissorsRare","稀有剪刀／梳子","7","rare"]]],
 ["clothing","服飾店",[["hairTie","髮圈","7"]]],
 ["park","公園",[["threeLeaf","三葉草","8"],["fourLeaf","四葉幸運草","8"],["threeLeafRare","稀有三葉草","8","rare"],["fourLeafRare","稀有四葉草","8","rare"]]],
 ["library","圖書館／書店",[["book","小書","7"]]],
 ["roadside","路邊",[["greenSticker","綠色貼紙","8"],["blueSticker","藍色貼紙","8"],["yellowSticker","黃色貼紙","8"],["coin","金幣","8"],["coinRare","稀有金幣","8","rare"]]],
 ["sushi","壽司店",[["sushi","壽司","7"]]],
 ["mountain","山頂",[["pin","山岳徽章","7"]]],
 ["stadium","體育場",[["ballKeychain","球形鑰匙圈","8"],["ballKeychainRare","稀有球形鑰匙圈","8","rare"]]],
 ["rain","雨天",[["leafHat1","葉傘 1","blue","weather"],["leafHat2","葉傘 2","blue","weather"],["leafHat3","葉傘 3","blue","weather"]]],
 ["snow","雪天",[["snow","雪","blue,white,ice","weather"]]],
 ["themePark","主題樂園",[["ferrisWheel","摩天輪門票","red,yellow,blue"],["pirateShip","海盜船門票","red,yellow,blue"]]],
 ["bus","公車站",[["bus","公車紙模型","7"]]],
 ["italian","義式餐廳",[["pizza","披薩","7"],["pasta","義大利麵","7"]]],
 ["ramen","拉麵店",[["ramen","拉麵鑰匙圈","7"]]],
 ["bridge","橋梁",[["pin","橋梁徽章","7"]]],
 ["hotel","飯店",[["amenity","飯店用品","7"]]],
 ["cosmetics","化妝品店",[["makeup","化妝品","7"]]],
 ["shrine","神社／寺廟（日本）",[["daikichi","大吉","7","regional"],["kichi","吉","7","regional"],["chukichi","中吉","7","regional"],["shokichi","小吉","7","regional"],["suekichi","末吉","7","regional"]]],
 ["battery","電器行",[["battery1","電池 1","yellow"],["battery2","電池 2","yellow"],["battery3","電池 3","yellow"],["battery4","電池 4","yellow"],["battery5","電池 5","yellow"],["battery6","電池 6","yellow"],["fairyLights1","燈串 1","yellow"],["fairyLights2","燈串 2","yellow"]]],
 ["curry","咖哩店",[["bowl","咖哩","7"]]],
 ["tools","工具店",[["tool","工具","7"]]],
 ["university","大學",[["crest","校徽","red,yellow,blue"]]],
 ["taco","墨西哥料理店",[["taco","塔可","7"]]],
 ["laundry","洗衣店",[["laundry","洗衣用品","7"]]],
 ["korean","韓式料理店",[["kimchi","泡菜","8"]]],
 ["stationery","文具店",[["stationery","文具","8"]]]
];
const species=['red','yellow','blue','purple','white','winged','rock','ice'];
export const CATALOG=groups.flatMap(([category,categoryName,variants])=>variants.flatMap(([series,name,mask,kind='ordinary'])=>(mask==='8'?species:mask==='7'?species.slice(0,7):mask.split(',')).map(species=>({category,categoryName,series,name,species,kind}))));
export const CATEGORIES=groups.map(([id,name])=>({id,name}));
export const CATALOG_UNCERTAINTY='外部目錄未逐款與手機核實；實際版本與新增款式仍以遊戲為準。活動限定、黃金車票不計入普通常駐目錄。';
export const speciesIndex=s=>species.indexOf(s);
export const isCatalogCategory=s=>CATEGORIES.some(x=>x.id===s);
export const isCatalogVariant=(category,series,color)=>CATALOG.some(v=>v.category===category&&v.series===series&&(color===null||color===undefined||v.species===species[color]));

// Collection view reads current held evidence, not the game's unlock history.
// A family-only match or uncertain source/color is never counted as owned.
export function collectionCards(families,{uncertainSpecies=[],unresolvedGroups=[],unreliable=false}={}){
 const byKey=new Map((families??[]).map(v=>[[v.category,v.series,v.species].join('|'),v]));
 const guarded=new Set(uncertainSpecies),unresolved=new Set(unresolvedGroups),cats=new Map();
 for(const v of CATALOG.filter(v=>v.kind!=='rare')){
  const f=byKey.get([v.category,v.series,v.species].join('|'));
  const state=unreliable||guarded.has(v.species)||unresolved.has(v.category+'|'+v.species)?'unknown':f?.ordinary>0?'held':f?.familyOnly>0?'unknown':'missing';
  if(!cats.has(v.category))cats.set(v.category,{id:v.category,name:v.categoryName,series:new Map()});
  const cat=cats.get(v.category);
  if(!cat.series.has(v.series))cat.series.set(v.series,{id:v.series,name:v.name,slots:[]});
  cat.series.get(v.series).slots.push({species:v.species,state,count:state==='held'?f.ordinary:null});
 }
 return [...cats.values()].map(c=>({...c,series:[...c.series.values()]}));
}


// Historical unlocks are independent of currently living roster evidence.
export function applyCollectionOwnership(groups,owned,{event=false}={}){
 if(!Array.isArray(owned))return groups;
 const keys=new Set(owned);
 return groups.map(c=>({...c,series:c.series.map(s=>({...s,slots:s.slots.map(v=>{
  const k=(event?c.id:[c.id,s.id].join('|'))+'|'+v.species;
  return {...v,state:keys.has(k)?'held':'missing',count:keys.has(k)&&v.state==='held'?v.count:null};
 })}))}));
}
