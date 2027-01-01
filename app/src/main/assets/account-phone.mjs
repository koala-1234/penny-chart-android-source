// Account sync on the phone: how the phone's own lists and the account's maps (account-sync-model.mjs) become one another.
// Pure functions. The phone shows less than a PC (one group per symbol, no hidden drawings, fewer alert conditions), so the account's
// entries are never rebuilt from the phone's rows. `entries` is the map last put on this phone and `links` says which row shows which
// entry and how that row looked then ({key:{id,sig}}): only what the user changed on a row is carried back to its entry, a row that is
// gone removes its entry, and an entry the phone cannot show stays as it is.
import {canon,drawingKey,drawingValue} from './account-sync-model.mjs';
import {COLORS,NAMES,colorOf} from './bookmark-groups.mjs';
import {kindOf,pointsOf} from './draw-alerts.mjs';
import {SEC} from './core.mjs';

const LIVE=new Set(['upbit','binance','pc']),SYMBOL=/^[0-9A-Z.\-=^]{1,20}$/i,KR=/^\d[0-9A-Z]{5}$/;
const live=w=>!!w&&LIVE.has(w.provider)&&SYMBOL.test(w.symbol||'');
const cut=(v,n)=>String(v??'').slice(0,n);
const SECRET=/(secret|token|password|passwd|apikey|api_key|clientid|client_id|credential)/i;
export const hasSecretKeys=(v,depth=0)=>depth<=12&&!!v&&typeof v==='object'&&(Array.isArray(v)?v.some(x=>hasSecretKeys(x,depth+1)):Object.keys(v).some(k=>SECRET.test(k)||hasSecretKeys(v[k],depth+1)));

// rows: Map id -> {sig, make(entry)->{key,value}, find(entries)->key|undefined}
function overlay(entries,links,rows,far,moved={}){
 const e={...entries},linked=new Set();
 for(const [k,l] of Object.entries(links||{})){
  if(!Object.hasOwn(e,k))continue;const row=rows.get(l.id);
  if(!row){delete e[k];continue;}
  linked.add(l.id);if(row.sig===l.sig)continue;
  const {key,value}=row.make(e[k],k);delete e[k];e[key]=value;moved[k]=key;
 }
 for(const [id,row] of rows){
  if(linked.has(id)||row.find(e))continue;
  const k=row.find(far||{});if(k){if(row.differs?.(far[k])){const n=row.make(far[k],k);e[n.key]=n.value;}else if(row.differs)e[k]=far[k];continue;} // the account has it already
  const n=row.make();e[n.key]=n.value;
 }
 return e;
}

// ---------- watchlist: "i|market|symbol|colour" ----------
// a new row is written exactly as the PC writes one, so a stock added on both sides is one item and not two
const marketOf=(w,isMacro)=>w.provider!=='pc'?{market:'CRYPTO'}:isMacro(w.symbol)?{market:'MACRO'}:{};
const labelOf=w=>[...(/^\d/.test(w.symbol)?w.name:w.symbol)].slice(0,4).join('');
const providerOf=i=>i?.market==='CRYPTO'?(/^KRW-/.test(i.symbol)?'upbit':/USDT$/.test(i.symbol)?'binance':''):'pc';
const rowOf=i=>{const w={symbol:i?.symbol,provider:providerOf(i),name:cut(i?.name||i?.symbol,100),color:COLORS[i?.color]?i.color:'none'};return live(w)?w:null;};
const itemKey=i=>'i|'+(i.market||'')+'|'+i.symbol+'|'+(i.color||'');
const watchId=w=>w.provider+':'+w.symbol,watchSig=w=>canon([w.name,colorOf(w)]);
const groupName=(c,v)=>!v||v===c||v===NAMES[c]?'':cut(v,30);
const isItem=k=>k.startsWith('i|');
const fullOrder=e=>[...new Set([...(e._order||[]).filter(k=>isItem(k)&&e[k]),...Object.keys(e).filter(isItem)])];
export function watchRead(entries,links,{watch=[],bookmarkGroups},{isMacro=()=>false,far}={}){
 const rows=new Map();
 for(const w of watch)if(live(w))rows.set(watchId(w),{sig:watchSig(w),
  make:old=>{const shown=old&&rowOf(old),item=old?{...old,name:shown.name===w.name?old.name:cut(w.name,60),color:shown.color===colorOf(w)?old.color:colorOf(w)}:{symbol:w.symbol,name:cut(w.name,60),label:labelOf(w),color:colorOf(w),...marketOf(w,isMacro)};return {key:itemKey(item),value:item};},
  find:m=>Object.keys(m).find(k=>{if(!isItem(k))return false;const r=rowOf(m[k]);return !!r&&watchId(r)===watchId(w);})});
 const moved={},e=overlay(entries,links?.rows,rows,far,moved),keys=Object.keys(e).filter(isItem);
 for(const c of Object.keys(COLORS)){const v=groupName(c,bookmarkGroups?.names?.[c]);if(v!==(links?.names?.[c]||''))e['n|'+c]=v||c;}
 const had=entries._order||[],set=new Set(keys);let order=[...new Set(had.map(k=>moved[k]||k))].filter(k=>set.has(k));order=[...order,...keys.filter(k=>!order.includes(k))];
 // an item the order does not name comes last anyway: only a real change of the order is one
 if(canon(order)!==canon(fullOrder(entries)))e._order=order;
 return e;
}
export function watchWrite(e,{watch=[],bookmarkGroups}){
 const old=new Map(watch.map(w=>[watchId(w),w])),own=watch.filter(w=>!live(w)),rows=new Map(),links={rows:{},names:{}};
 for(const k of fullOrder(e)){
  const r=rowOf(e[k]);if(!r)continue;const id=watchId(r);
  if(!rows.has(id)){if(rows.size+own.length>=500)continue;const o=old.get(id);rows.set(id,{...(o||{}),symbol:r.symbol,provider:r.provider,name:r.name,tags:o?.tags||[],color:r.color});}
  links.rows[k]={id,sig:watchSig(rows.get(id))};
 }
 const names={};for(const c of Object.keys(COLORS)){const v=groupName(c,e['n|'+c]);if(v){names[c]=v;links.names[c]=v;}}
 const groups={...(bookmarkGroups||{}),names,...(Array.isArray(e._groups)?{groupOrder:e._groups}:{}),...(Array.isArray(e._removed)?{removedGroups:e._removed}:{})};
 return {watch:[...rows.values(),...own],bookmarkGroups:groups,links};
}

// ---------- drawings: "EXCHANGE:SYMBOL|key"; the phone keeps them per "provider:SYMBOL" ----------
const exchangeOf=(provider,symbol,isMacro,listed)=>provider==='upbit'?'UPBIT':provider==='binance'?'BINANCE':isMacro(symbol)?'MACRO':KR.test(symbol)?listed(symbol)||'KRX':'US';
const splitChart=k=>{const [provider,...rest]=k.split(':');return {provider,symbol:rest.join(':')};};
const chartOf=inst=>{const at=inst.indexOf(':'),ex=inst.slice(0,at),symbol=inst.slice(at+1),provider=ex==='UPBIT'||/^KRW-/.test(symbol)?'upbit':ex==='BINANCE'||/USDT$/.test(symbol)?'binance':'pc';return live({provider,symbol})?provider+':'+symbol:'';};
const instOf=k=>k.slice(0,k.indexOf('|'));
// a PC names a Korean stock by its market (KOSPI, KOSDAQ; KRX on its very first chart) and shows a drawing only under the same name:
// the name the account already has for this symbol, the market first, else the one a PC would open it with
const instFor=(chart,maps,isMacro,listed,keyInst)=>{const {provider,symbol}=splitChart(chart),own=(exchangeOf(provider,symbol,isMacro,listed)+':'+symbol).toUpperCase();let any='';for(const m of maps)for(const k of Object.keys(m||{})){const i=keyInst(k);if(i===own)return own;if(i&&!any&&chartOf(i)===chart)any=i;}return any||own;};
const mayDraw=d=>!!d&&typeof d.tool==='string'&&d.tool!=='penny-image'&&!/^(penny-plan-|pc-import-)/.test(String(d.id))&&!d.paneIndex&&d.policy?.persistent!==false;
const bare=v=>{const {visible,locked,...rest}=v;return rest;}; // the phone hides layers and unlocks in its own way
const drawingRowId=(chart,key)=>chart+'|'+key;
export function drawingsRead(entries,links,phoneDrawings,{isMacro=()=>false,listed=()=>'',far}={}){
 const rows=new Map();
 for(const [chart,list] of Object.entries(phoneDrawings||{})){
  if(!live(splitChart(chart)))continue;
  for(const d of list||[]){
   if(!mayDraw(d))continue;const key=drawingKey(d),value=bare(drawingValue(d)),id=drawingRowId(chart,key),sig=canon(value);
   rows.set(id,{sig,differs:other=>canon(bare(other))!==sig,
    make:(old,k)=>({key:k||instFor(chart,[entries,far],isMacro,listed,instOf)+'|'+key,value:{...value,...(old&&'visible' in old?{visible:old.visible}:{}),...(old&&'locked' in old?{locked:old.locked}:{})}}),
    find:m=>Object.keys(m).find(k=>k.endsWith('|'+key)&&chartOf(instOf(k))===chart)});
  }
 }
 return overlay(entries,links,rows,far);
}
export function drawingsWrite(e,phoneDrawings,canDraw=()=>true){
 const out={},links={},old=new Map();
 for(const [chart,list] of Object.entries(phoneDrawings||{}))for(const d of list||[]){if(live(splitChart(chart))&&mayDraw(d))old.set(drawingRowId(chart,drawingKey(d)),d);else (out[chart]||=[]).push(d);}
 const done=new Map();
 for(const [k,v] of Object.entries(e)){
  const chart=chartOf(instOf(k)),key=k.slice(k.indexOf('|')+1);
  if(!chart||!v||v.visible===false||!mayDraw({...v,id:key})||!canDraw(v.tool))continue;
  const id=drawingRowId(chart,key),value=bare(v),o=old.get(id),at=Number(key.split('-')[0])||0;
  if(!done.has(id)){const d={...structuredClone(value),id:o?o.id:'s'+key,...(o?.createdAt||at?{createdAt:o?.createdAt||at}:{})};done.set(id,canon(bare(drawingValue(d))));(out[chart]||=[]).push(d);}
  links[k]={id,sig:done.get(id)};
 }
 return {phoneDrawings:out,links};
}

// ---------- alerts: "c|EXCHANGE:SYMBOL|interval|condition|source" (breadth and Radar switches have other names and are left alone) ----------
const UP={crossingUp:'above',greaterThan:'above',crossingDown:'below',lessThan:'below',crossing:'cross'},TOUCH={crossingUp:'up',crossingDown:'down',crossing:'cross'};
const FROM_DIR={above:'crossingUp',below:'crossingDown',cross:'crossing'},FROM_TOUCH={up:'crossingUp',down:'crossingDown',cross:'crossing'};
const LEVELS={hline:['line'],line:['line'],box:['top','bottom'],channel:['upper','lower','middle']};
const isAlert=k=>k.startsWith('c|'),alertInst=k=>isAlert(k)?instOf(k.slice(2)):'';
const priceSig=(chart,price,dir)=>canon(['price',chart,price,dir]),drawSig=(chart,key,level,cond,interval)=>canon(['drawing',chart,key,level,cond,interval]);
// an account alert in the phone's words, or null when the phone has no such alert
function shownAlert(k,v,phoneDrawings,now){
 if(!isAlert(k)||!v?.source||v.expiresAt&&v.expiresAt*1000<=now)return null;
 const chart=chartOf(alertInst(k)),s=v.source;if(!chart)return null;const {provider,symbol}=splitChart(chart);
 if(s.kind==='price'){const dir=UP[v.condition];return dir&&s.price>0&&s.upperPrice===undefined?{type:'price',sig:priceSig(chart,s.price,dir),row:{symbol,provider,price:s.price,direction:dir==='below'?'below':'above',...(dir==='cross'?{cross:true}:{})}}:null;}
 if(s.kind!=='drawing'||!SEC[v.interval])return null;
 const d=(phoneDrawings?.[chart]||[]).find(d=>mayDraw(d)&&drawingKey(d)===s.drawingId),kind=d&&kindOf(d.tool),condition=TOUCH[v.condition];
 if(!kind||!condition||!LEVELS[kind]?.includes(s.level))return null;
 return {type:'draw',sig:drawSig(chart,s.drawingId,s.level,condition,v.interval),row:{symbol,provider,ref:String(d.id),tool:d.tool,kind,level:s.level,condition,interval:v.interval,points:pointsOf(d)}};
}
function alertRows(state){
 const rows=[];
 for(const a of state.alerts||[])if(live(a)&&a.price>0){const chart=watchId(a),dir=a.cross?'cross':a.direction;rows.push({id:'a:'+a.id,on:a.enabled,chart,sig:priceSig(chart,a.price,dir),name:a.name||a.symbol,source:()=>({kind:'price',price:a.price}),condition:old=>old&&UP[old]===dir?old:FROM_DIR[dir]});}
 for(const a of state.drawAlerts||[]){
  if(!live(a)||String(a.ref).startsWith('pc:')||!LEVELS[a.kind]?.includes(a.level)||!SEC[a.interval])continue;
  const chart=watchId(a),d=(state.phoneDrawings?.[chart]||[]).find(d=>String(d.id)===a.ref);if(!d||!mayDraw(d))continue;const key=drawingKey(d);
  rows.push({id:'d:'+a.id,on:a.enabled,chart,sig:drawSig(chart,key,a.level,a.condition,a.interval),name:a.name||a.symbol,interval:a.interval,source:()=>({kind:'drawing',drawingId:key,level:a.level}),condition:()=>FROM_TOUCH[a.condition]});
 }
 return rows;
}
export function alertsRead(entries,links,state,{isMacro=()=>false,listed=()=>'',far,now=Date.now()}={}){
 const linked=new Set(Object.values(links||{}).map(l=>l.id)),rows=new Map();
 for(const r of alertRows(state)){
  if(!r.on&&!linked.has(r.id))continue; // one that already rang is not handed on
  rows.set(r.id,{sig:r.sig,make:(old,k)=>{
    const source=r.source(),condition=r.condition(old?.condition),interval=r.interval||old?.interval||'1d',inst=k?alertInst(k):instFor(r.chart,[entries,far],isMacro,listed,alertInst);
    return {key:'c|'+inst+'|'+interval+'|'+condition+'|'+canon(source),value:{policy:'onTouch',repeat:'once',cooldownSeconds:0,title:cut(r.name,100),...(old||{}),source,condition,interval}};},
   find:m=>Object.keys(m).find(k=>shownAlert(k,m[k],state.phoneDrawings,now)?.sig===r.sig)});
 }
 return overlay(entries,links,rows,far);
}
export function alertsWrite(e,links,state,{newId=()=>crypto.randomUUID(),nameOf=s=>s,now=Date.now()}={}){
 const rows=alertRows(state),byId=new Map(rows.map(r=>[r.id,r])),was=new Set(Object.values(links||{}).map(l=>l.id)),bySig=new Map(),next={};
 for(const r of rows)if((r.on||was.has(r.id))&&!bySig.has(r.sig))bySig.set(r.sig,r.id);
 const price=[],draw=[];
 for(const [k,v] of Object.entries(e)){
  const s=shownAlert(k,v,state.phoneDrawings,now);if(!s)continue;let id=bySig.get(s.sig);
  if(!id){if((s.type==='price'?state.alerts.length+price.length:state.drawAlerts.length+draw.length)>=500)continue;const own=newId();id=(s.type==='price'?'a:':'d:')+own;bySig.set(s.sig,id);(s.type==='price'?price:draw).push({id:own,...s.row,name:nameOf(s.row.symbol),enabled:true,createdAt:now});}
  next[k]={id,sig:s.sig};
 }
 const kept=new Set(Object.values(next).map(l=>l.id)),stay=(prefix,a)=>{const id=prefix+a.id,r=byId.get(id);return kept.has(id)||!was.has(id)&&!(r&&r.on);};
 return {alerts:[...price,...state.alerts.filter(a=>stay('a:',a))],drawAlerts:[...draw,...state.drawAlerts.filter(a=>stay('d:',a))],links:next};
}

// ---------- theme and options: the ones the phone has too. Everything else in the account's map stays as it came ----------
const flag=k=>({get:s=>s[k]===undefined?undefined:s[k]?'1':'0',set:(s,v)=>{s[k]=v!=='0';}});
const OPTIONS={style:{get:s=>s.theme==='light'?'light':'dark',set:(s,v)=>{s.theme=v==='light'?'light':'dark';},first:'dark'},
 'desktop.chart.tradeMarks.v1':flag('tradeMarks'),'desktop.chart.rangeExtremes.v1':flag('rangeExtremes'),'desktop.drawAlerts.button.v2':flag('drawAlertButton'),
 'desktop.chart.tradeMarks.style.v1':{get:s=>s.tradeMarkStyle,set:(s,v)=>{s.tradeMarkStyle=v==='arrows'?'arrows':'letters';}}};
const FIRST={'desktop.chart.tradeMarks.v1':'1','desktop.chart.rangeExtremes.v1':'1','desktop.chart.tradeMarks.style.v1':'letters','desktop.drawAlerts.button.v2':'0'}; // what a new phone starts with
const STORED=['penny.ui.startScreen.v1','desk.setupConfig.v1','desktop.compass.marketRules.v1','desktop.compass.smoothing.v1','penny.calloutLabels'];
const parsed=raw=>{if(raw===null||raw===undefined)return undefined;try{const v=JSON.parse(raw);return v&&typeof v==='object'?v:raw;}catch{return raw;}};
// what the phone holds now, without what nobody has touched yet (known: the keys both sides already agreed on)
function optionsHere(state,storage,known){
 const e={};
 for(const [k,o] of Object.entries(OPTIONS)){const v=o.get(state);if(v!==undefined&&(Object.hasOwn(known,k)||v!==(o.first??FIRST[k])))e[k]=v;}
 for(const k of STORED){const v=parsed(storage.getItem(k));if(v!==undefined&&!hasSecretKeys(v))e[k]=v;}
 return e;
}
// entries: the map last put on this phone; links: {key: how the phone showed it then}
export function optionsRead(entries,links,state,storage){
 const e={...entries},here=optionsHere(state,storage,e);
 for(const k of [...Object.keys(OPTIONS),...STORED]){
  if(Object.hasOwn(e,k)&&canon(here[k]??null)===(links||{})[k])continue; // untouched since
  if(here[k]===undefined)delete e[k];else e[k]=here[k];
 }
 return e;
}
export function optionsWrite(e,state,storage){
 const before=canon([Object.values(OPTIONS).map(o=>o.get(state)??null),STORED.map(k=>storage.getItem(k))]),links={};
 for(const [k,o] of Object.entries(OPTIONS))if(Object.hasOwn(e,k))o.set(state,e[k]);
 for(const k of STORED)if(Object.hasOwn(e,k)&&canon(parsed(storage.getItem(k))??null)!==canon(e[k]))storage.setItem(k,typeof e[k]==='string'?e[k]:JSON.stringify(e[k]));
 const here=optionsHere(state,storage,e);for(const k of [...Object.keys(OPTIONS),...STORED])if(Object.hasOwn(e,k))links[k]=canon(here[k]??null);
 return {links,changed:before!==canon([Object.values(OPTIONS).map(o=>o.get(state)??null),STORED.map(k=>storage.getItem(k))])};
}
