// Chart-data store of the phone (IndexedDB, so there is no 5 MB limit). Three storage levels decide how much history is kept,
// like the PC's chart-data management: 1 = least, 2 = middle, 3 = as much as the PC keeps (several GB).
// Every symbol/interval is one record {time, bars}; a small "sizes" store keeps the totals so the settings screen stays fast.
const DB='penny-bars',STORE='bars',SIZES='sizes';
export const LEVEL_KEEP={
 // 2.8.46: '1m' is the recent minute base of a US stock (minute-base.mjs, key 'pc:SYMBOL:1m'): ~5 trading days of 04:00-20:00 minutes
 // (960 a day) at levels 2 and 3, ~2 days at level 1. Nothing else saved a '1m' record before, so no existing record changes.
 1:{'1m':2000,'5m':300,'15m':300,'1h':400,'4h':300,'1d':800,'1w':300,'1M':120},
 2:{'1m':5200,'5m':2000,'15m':2000,'1h':2000,'4h':1500,'1d':1500,'1w':600,'1M':240},
 3:{'1m':5200,'5m':2500,'15m':3000,'1h':3000,'4h':2000,'1d':3000,'1w':1000,'1M':300}
};
// At most this many symbols keep a minute base (the least recently written go first), and a store that is over its limit drops them
// before any other record. 40 x 5200 minutes is about 20 MB.
const MAX_BASE_KEYS=40;
const isBase=key=>String(key).endsWith(':1m');
// Includes the independent adjusted daily series used by the market compass.
export const LEVEL_MAX_ENTRIES={1:1500,2:6000,3:60000};
let level=2;
export const setLevel=n=>{level=LEVEL_KEEP[n]?n:2;};
export const getLevel=()=>level;
export const keepFor=(iv,lv=level)=>(LEVEL_KEEP[lv]||LEVEL_KEEP[2])[iv]||600;
export const KEEP=new Proxy({},{get:(_,iv)=>keepFor(String(iv))}); // current level, kept for older imports
let opened=null,puts=0;
const open=()=>opened??=new Promise((resolve,reject)=>{
 const r=indexedDB.open(DB,2);
 r.onupgradeneeded=()=>{const db=r.result,tx=r.transaction;
  const store=db.objectStoreNames.contains(STORE)?tx.objectStore(STORE):db.createObjectStore(STORE);
  if(!store.indexNames.contains('time'))store.createIndex('time','time'); // oldest-first cleanup without loading the candles
  if(!db.objectStoreNames.contains(SIZES))db.createObjectStore(SIZES);};
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
// A hung storage read must not keep the chart on 'loading'. Opening a chart waits less (wait=1200): the fresh candles
// come from the exchange in under a second, so a busy store (2.8.30: several app screens writing at once) only costs that long.
// 2.8.46: a 1m / 5m / 15m candle always starts on its slot boundary. Candles saved with a last-trade time (an unfinished Yahoo candle,
// 13:22:29) are leftovers that sit beside the real candle of that slot — dropped when read and when written.
const SLOT={'1m':60,'5m':300,'15m':900};
// 2.8.65: a week / month holds one candle. Up to 2.8.64 Yahoo's extra last-trading-day row was saved as a candle of its own
// (BMNR 1w: 11-30 week 12.27, then a "12-01" candle 14.21 that stayed last), so of the candles in one week (Mon-Sun) / month the
// first (the real one, on the period start) is kept. The day is read at time+12h: midnight New York (05:00Z) and midnight Seoul
// (15:00Z the day before) both fall on their own date.
const periodOf=(t,iv)=>{const d=Math.floor((t+43200)/86400);if(iv==='1w')return d-((d+3)%7);const x=new Date(d*86400000);return x.getUTCFullYear()*12+x.getUTCMonth();};
const onePerPeriod=(bars,iv)=>{const seen=new Set();return bars.filter(b=>{const k=periodOf(b.time,iv);if(seen.has(k))return false;seen.add(k);return true;});};
const onSlots=(bars,iv)=>{if(!Array.isArray(bars))return bars;if(iv==='1w'||iv==='1M')return onePerPeriod(bars,iv);const s=SLOT[iv];return s?bars.filter(b=>b.time%s===0):bars;};
export async function getBars(key,wait=4000){const stuck=new Promise(r=>setTimeout(()=>r(null),wait));
 return Promise.race([stuck,(async()=>{try{const db=await open();return await new Promise(resolve=>{const q=db.transaction(STORE).objectStore(STORE).get(key);q.onsuccess=()=>{const v=q.result;resolve(v?{...v,bars:onSlots(v.bars,String(key).split(':').pop())}:null);};q.onerror=()=>resolve(null);});}catch{return null;}})()]);}
export async function putBars(key,bars,interval,{replace=false}={}){
 try{const db=await open();const keep=keepFor(interval);
  await new Promise((resolve,reject)=>{
   const tx=db.transaction([STORE,SIZES],'readwrite'),store=tx.objectStore(STORE),read=store.get(key);
   read.onsuccess=()=>{const merged=new Map((replace?[]:read.result?.bars||[]).map(b=>[b.time,b]));for(const b of bars)merged.set(b.time,b);const kept=onSlots([...merged.values()].sort((a,b)=>a.time-b.time),interval).slice(-keep);store.put({time:Date.now(),bars:kept},key);tx.objectStore(SIZES).put(kept.length,key);};
   tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error||Error('차트 저장 공간을 확인해주세요'));
  });
  if(isBase(key)&&(!seenBase.has(key)||++basePuts%50===0)){seenBase.add(key);await trimBase(db);}
  if(++puts%40===0)await prune(db);
 }catch(error){throw Error('차트 저장 실패 · '+(error?.message||error));}
}
const seenBase=new Set();let basePuts=0;
// keeps the MAX_BASE_KEYS most recently written minute bases (oldest-first over the time index: no candles are loaded)
function trimBase(db){return new Promise(resolve=>{
 const tx=db.transaction([STORE,SIZES],'readwrite'),store=tx.objectStore(STORE),sizes=tx.objectStore(SIZES),keys=[],c=store.index('time').openKeyCursor();
 c.onsuccess=()=>{const cur=c.result;if(cur){if(isBase(cur.primaryKey))keys.push(cur.primaryKey);cur.continue();return;}
  for(const k of keys.slice(0,Math.max(0,keys.length-MAX_BASE_KEYS))){store.delete(k);sizes.delete(k);seenBase.delete(k);}};
 tx.oncomplete=()=>resolve();tx.onerror=()=>resolve();});}
function prune(db){return new Promise(resolve=>{
 const max=LEVEL_MAX_ENTRIES[level]||2500,tx=db.transaction([STORE,SIZES],'readwrite'),store=tx.objectStore(STORE),sizes=tx.objectStore(SIZES);
 const cnt=store.count();
 cnt.onsuccess=()=>{let extra=cnt.result-max;if(extra<=0)return;
  // oldest first; minute bases (2.8.46) are dropped before anything else, the other records as before
  const c=store.index('time').openKeyCursor(),rest=[];
  c.onsuccess=()=>{const cur=c.result;
   if(cur&&extra>0){if(isBase(cur.primaryKey)){store.delete(cur.primaryKey);sizes.delete(cur.primaryKey);extra--;}else if(rest.length<extra)rest.push(cur.primaryKey);cur.continue();return;}
   for(const k of rest){if(extra<=0)break;store.delete(k);sizes.delete(k);extra--;}};};
 tx.oncomplete=()=>resolve();tx.onerror=()=>resolve();});}
export async function overview(){
 try{const db=await open();return await new Promise(resolve=>{const out={entries:0,bars:0,symbols:new Set()};
  const c=db.transaction(SIZES).objectStore(SIZES).openCursor();
  c.onsuccess=()=>{const cur=c.result;if(!cur){out.symbols=out.symbols.size;resolve(out);return;}out.entries++;out.bars+=Number(cur.value)||0;out.symbols.add(String(cur.key).split(':').slice(0,2).join(':'));cur.continue();};
  c.onerror=()=>resolve({entries:0,bars:0,symbols:0});});}catch{return {entries:0,bars:0,symbols:0};}
}
export async function cacheStats(){try{const db=await open();return await new Promise(resolve=>{const q=db.transaction(STORE).objectStore(STORE).count();q.onsuccess=()=>resolve(q.result);q.onerror=()=>resolve(0);});}catch{return 0;}}
export async function savedCounts(){
 const db=await open();return new Promise((resolve,reject)=>{
  const counts=new Map(),q=db.transaction(SIZES).objectStore(SIZES).openCursor();
  q.onsuccess=()=>{const c=q.result;if(!c){resolve(counts);return;}counts.set(String(c.key),Number(c.value)||0);c.continue();};
  q.onerror=()=>reject(q.error);
 });
}
export async function clearBars(){try{const db=await open();await new Promise(resolve=>{const tx=db.transaction([STORE,SIZES],'readwrite');tx.objectStore(STORE).clear();tx.objectStore(SIZES).clear();tx.oncomplete=()=>resolve();tx.onerror=()=>resolve();});}catch{}}

// keys of every saved record of one interval, with the number of bars (for the screener: scan what is already on the phone)
export async function listKeys(interval,minBars=0){
 try{const db=await open();return await new Promise(resolve=>{const out=[];const c=db.transaction(SIZES).objectStore(SIZES).openCursor();
  c.onsuccess=()=>{const cur=c.result;if(!cur){resolve(out);return;}const k=String(cur.key);if(k.endsWith(':'+interval)&&Number(cur.value)>=minBars)out.push(k);cur.continue();};
  c.onerror=()=>resolve(out);});}catch{return [];}
}
