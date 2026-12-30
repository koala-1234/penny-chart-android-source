// 2.8.45 watchlist sync for exactly one PC and one phone. The phone is the reference (authority).
// - The PC never compares clocks with the phone. It diffs its list against the last list the phone sent
//   (baseline) and sends only the changed items, each with its own increasing number (seq).
// - The phone applies those changes in the order it receives them and stamps each item with its own clock
//   (stamps for live items, tombstones for deleted ones), so a fast or slow PC clock cannot decide anything.
// - The phone answers with its whole list plus "ack" = the highest PC seq it applied. The PC drops acked changes
//   and copies the phone's list for every item it has no unacked change for. Applying that answer creates no new
//   change on the PC, so nothing echoes back and forth. Replayed or late PC messages are ignored by seq.
// The same file is copied to the PC as watch-sync.cjs (only the export syntax differs).
export const SYNC_PROVIDERS=['pc','upbit','binance'];
export const watchKey=i=>i.provider+':'+i.symbol;
export function syncable(i){return !!i&&SYNC_PROVIDERS.includes(i.provider)&&typeof i.symbol==='string'&&/^[0-9A-Za-z.\-]{1,20}$/.test(i.symbol);}
export function cleanItem(i){
 const tags=Array.isArray(i.tags)?[...new Set(i.tags.filter(t=>typeof t==='string'&&t).map(t=>t.slice(0,40)))].slice(0,20):[];
 return {symbol:String(i.symbol),name:String(i.name||i.symbol).slice(0,100),provider:i.provider,tags,...(typeof i.color==='string'&&/^[a-z]{2,10}$/.test(i.color)?{color:i.color}:{})};
}
// what counts as "the same item" for sync: membership and name. Tags and colours stay each device's own.
export const sameItem=(a,b)=>!a&&!b||!!a&&!!b&&a.symbol===b.symbol&&a.provider===b.provider&&String(a.name||a.symbol)===String(b.name||b.symbol);
const TOMB_MAX=500,TOMB_MS=180*864e5;
const mapOf=list=>new Map((list||[]).filter(syncable).map(i=>[watchKey(i),i]));

// ---------- phone ----------
export function newPhoneSync(){return {v:2,clock:0,stamps:{},tomb:{},seen:{},pc:''};}
export function phoneSync(s){const o=s&&typeof s==='object'&&s.v===2?s:newPhoneSync();for(const k of ['stamps','tomb','seen'])if(!o[k]||typeof o[k]!=='object')o[k]={};o.clock=Number(o.clock)||0;o.pc=String(o.pc||'');return o;}
/** Phone clock: never goes backwards even when the system time does. */
export function tick(s,now=Date.now()){s.clock=Math.max(Number(now)||0,(Number(s.clock)||0)+1);return s.clock;}
function prune(s,now=Date.now()){
 const t=Object.entries(s.tomb).filter(([,at])=>Number(at)>=s.clock-TOMB_MS&&Number(at)>=Number(now)-TOMB_MS).sort((a,b)=>b[1]-a[1]).slice(0,TOMB_MAX);s.tomb=Object.fromEntries(t);
}
/** A local edit on the phone (add / rename / delete). */
export function recordLocal(s,before,after,now=Date.now()){
 const b=mapOf(before),a=mapOf(after);let n=0;
 for(const [k,item] of a)if(!sameItem(b.get(k),item)){s.stamps[k]=tick(s,now);delete s.tomb[k];n++;}
 for(const k of b.keys())if(!a.has(k)){s.tomb[k]=tick(s,now);delete s.stamps[k];n++;}
 prune(s,now);return n;
}
/** Changes from the PC, in receipt order. Returns the new list; `watch` is not modified. */
export function applyOps(s,watch,msg,now=Date.now()){
 if(!msg||msg.v!==2||typeof msg.pc!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(msg.pc)||!Array.isArray(msg.ops)||msg.ops.length>1000)throw Error('동기화 변경 형식 오류');
 const pc=msg.pc,seen=Number(s.seen[pc])||0;let ack=seen,changed=0;const list=watch.slice();
 const ops=msg.ops.filter(o=>o&&Number.isSafeInteger(o.seq)&&o.seq>seen&&typeof o.k==='string').sort((x,y)=>x.seq-y.seq);
 for(const o of ops){
  ack=Math.max(ack,o.seq);const idx=list.findIndex(w=>watchKey(w)===o.k);
  if(o.item){const item=cleanItem(o.item);if(!syncable(item)||watchKey(item)!==o.k)continue;
   if(idx<0){if(list.length>=500)continue;list.push(item);}
   else if(!sameItem(list[idx],item))list[idx]={...list[idx],name:item.name};
   else continue;
   s.stamps[o.k]=tick(s,now);delete s.tomb[o.k];changed++;}
  else if(idx>=0&&syncable(list[idx])){list.splice(idx,1);s.tomb[o.k]=tick(s,now);delete s.stamps[o.k];changed++;}
 }
 s.seen[pc]=ack;s.pc=pc;prune(s,now);
 return {watch:list,changed,ack};
}
/** First pairing: the phone takes the PC's list as is, and every change the PC had queued counts as seen. */
export function adoptPc(s,msg){if(msg&&typeof msg.pc==='string'&&msg.pc){s.pc=msg.pc;s.seen[msg.pc]=Math.max(Number(s.seen[msg.pc])||0,...(msg.ops||[]).map(o=>Number(o.seq)||0));}}
/** What the phone sends back: its whole syncable list and how far it has read the PC's changes. */
export function authority(s,watch,phone){return {kind:'watch',v:2,from:'phone',phone:String(phone||''),pc:s.pc,ack:Number(s.seen[s.pc])||0,rev:s.clock,items:(watch||[]).filter(syncable).map(cleanItem)};}

// ---------- PC ----------
export function newPcSync(id){return {v:2,id,seq:0,phone:'',baseline:{},pending:{}};}
/** The PC saved its list: queue every item that differs from the phone's last list (one entry per item, newest wins). */
export function pcLocalChanged(s,items){
 const cur=mapOf(items);let changed=false;
 for(const k of new Set([...Object.keys(s.baseline),...Object.keys(s.pending),...cur.keys()])){
  const want=cur.has(k)?cleanItem(cur.get(k)):null,base=s.baseline[k]||null,p=s.pending[k];
  if(p?sameItem(p.item,want):sameItem(base,want))continue;
  s.pending[k]={seq:++s.seq,item:want};changed=true;
 }
 return changed;
}
export function pcOutbox(s){return {kind:'watch',v:2,from:'pc',pc:s.id,ops:Object.entries(s.pending).map(([k,p])=>({seq:p.seq,k,item:p.item})).sort((a,b)=>a.seq-b.seq)};}
/** The phone's list arrived. Returns what to change in the PC list: {add:[item], remove:[key], rename:[item]}. */
export function pcApplyAuthority(s,items,msg){
 if(!msg||msg.v!==2||!Array.isArray(msg.items)||msg.items.length>1000||typeof msg.phone!=='string'||!msg.phone)throw Error('watch authority format');
 if(s.phone&&s.phone!==msg.phone){s.baseline={};s.pending={};}   // another phone: start over (union first, nothing deleted)
 s.phone=msg.phone;
 pcLocalChanged(s,items);   // edits not yet queued stay the PC's until the phone has seen them
 const ack=msg.pc===s.id?Number(msg.ack)||0:0;
 for(const [k,p] of Object.entries(s.pending))if(p.seq<=ack)delete s.pending[k];
 const next={};for(const i of msg.items){if(!i||typeof i.symbol!=='string')continue;const c=cleanItem(i);if(syncable(c))next[watchKey(c)]=c;}
 const cur=mapOf(items),add=[],remove=[],rename=[];
 for(const k of new Set([...Object.keys(next),...cur.keys()])){
  if(s.pending[k])continue;const want=next[k]||null,have=cur.get(k)||null;
  if(sameItem(want,have))continue;if(!want)remove.push(k);else if(!have)add.push(want);else rename.push(want);
 }
 s.baseline=next;
 return {add,remove,rename};
}
