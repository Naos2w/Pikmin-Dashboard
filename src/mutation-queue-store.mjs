// One durable draft per account/group on this browser. Compare-and-swap in
// the same IndexedDB transaction prevents two tabs overwriting one another.
const DB_NAME='pikmin-mutation-queue-v1',STORE='groups';
const keyFor=q=>q.account+':'+q.group;
function openDatabase(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB_NAME,1);
    request.onupgradeneeded=()=>request.result.createObjectStore(STORE);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('本地佇列資料庫被其他分頁鎖定。'));
  });
}
async function transaction(mode,run){
  const db=await openDatabase();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);
      let result,error;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(error??tx.error??new Error('本地佇列儲存失敗。'));
      const fail=e=>{error=e;tx.abort()};
      try{run(store,value=>{result=value},fail)}catch(e){fail(e)}
    });
  }finally{db.close()}
}
export function readQueues(){
  return transaction('readonly',(store,done)=>{
    const request=store.getAll();
    request.onsuccess=()=>done(request.result);
  });
}
// expected=null means the draft must not already exist. A committed or
// uncertain queue is only removed after the caller receives confirmation.
export function replaceQueue(expected,next){
  if(!expected&&!next)throw new Error('缺少佇列。');
  const key=keyFor(expected??next);
  if(next&&keyFor(next)!==key)throw new Error('不可變更佇列分組。');
  return transaction('readwrite',(store,done,fail)=>{
    const request=store.get(key);
    request.onsuccess=()=>{
      if(JSON.stringify(request.result??null)!==JSON.stringify(expected??null)){
        fail(new Error('其他分頁已修改佇列，請重新讀取。'));return;
      }
      if(next)store.put(next,key);else store.delete(key);
      done(next);
    };
  });
}

 // Atomic migration: no old draft is removed if another tab has changed the store.
 export function replaceQueues(expected,next){
   return transaction('readwrite',(store,done,fail)=>{
     const req=store.getAll();
     req.onsuccess=()=>{
       if(JSON.stringify(req.result)!==JSON.stringify(expected)){fail(new Error('其他分頁已修改佇列，請重新讀取。'));return;}
       store.clear();for(const q of next)store.put(q,keyFor(q));done(next);
     };
   });
 }
