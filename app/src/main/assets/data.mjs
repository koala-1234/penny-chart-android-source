import {companyBasis} from './company-basis.mjs';
import {supportedInterval,isYieldSymbol} from './market-presentation.mjs';
import {normalizeBars,INTERVALS,demoBars,aggregate} from './core.mjs';
import {downloadSleep} from './download-delay.mjs';
let sequence=0;const pending=new Map();
globalThis.__nativeResult=(id,value,error)=>{const p=pending.get(id);if(!p)return;pending.delete(id);clearTimeout(p.timer);error?p.reject(Error(error)):p.resolve(value);};
export function request(url){if(globalThis.PennyNative)return new Promise((resolve,reject)=>{const id='r'+(++sequence),timer=setTimeout(()=>{pending.delete(id);reject(Error('시세 서버 연결 시간이 초과되었습니다'));},30000);pending.set(id,{resolve,reject,timer});PennyNative.request(id,url);});return fetch(url,{signal:AbortSignal.timeout(18000)}).then(r=>{if(!r.ok)throw Error('시세 서버 응답 '+r.status);return r.json();});}
const names={BTC:'비트코인',ETH:'이더리움',XRP:'리플',SOL:'솔라나',DOGE:'도지코인',ADA:'에이다',AVAX:'아발란체',LINK:'체인링크',DOT:'폴카닷',BNB:'BNB'};
export const SEED=Object.entries(names).flatMap(([code,name])=>[{symbol:'KRW-'+code,name,provider:'upbit',tags:[]},{symbol:code+'USDT',name,provider:'binance',tags:[]}]).filter(x=>x.symbol!=='KRW-BNB');
export async function markets(){const u=await request('https://api.upbit.com/v1/market/all?is_details=false');return u.filter(m=>m.market.startsWith('KRW-')).map(m=>({symbol:m.market,name:m.korean_name,provider:'upbit',tags:[]}));}
function noteBlocked(e){const m=String(e&&e.message||e);if(/토스 API 키가 거절/.test(m))globalThis.__keyBlocked?.(m);}
// Earnings saved on this phone by the last PC sync (financial-data-v1 / fmp-data-v1). Local read only; null when there is none.
// Earnings for the phone's own judgement. Never asks the PC: the phone fetches SEC EDGAR itself (US stocks, with the
// SEC contact e-mail that came with the PC sync) and falls back to the earnings file the last sync left on the phone.
function nativeAsk(fn,symbol,ms){if(!globalThis.PennyNative?.[fn])return Promise.resolve(null);return new Promise(resolve=>{const id='fl'+(++sequence),timer=setTimeout(()=>{pending.delete(id);resolve(null);},ms);pending.set(id,{resolve,reject:()=>resolve(null),timer});PennyNative[fn](id,String(symbol||''));});}
export async function localFinancial(symbol){
 const basis=companyBasis(symbol);if(basis.kind==='basket')return {values:null,basis};const ticker=String(basis.symbol||'').toUpperCase(),us=/^[A-Z][A-Z0-9.]{0,9}(-[A-Z])?$/.test(ticker);
 if(us){const raw=await nativeAsk('secCompany',ticker,90000);if(raw?.facts){try{const {buildFinancials}=await import('./judge/sec-financials.mjs');const out=buildFinancials(raw.facts,raw.submissions||{},{asOf:new Date().toISOString()});if(out.qEnd)return {...out,basis,symbol:ticker,cik:raw.cik,fetchedAt:raw.fetchedAt,stale:!!raw.stale,error:raw.error||null};}catch{}}}
 const out=await nativeAsk('financialLocal',ticker,15000);return out?{...out,basis}:null;
}
// 2.8.47: every native stock call leaves a user-timing measure ('pc:call:<method>:<symbol or count>'), read over the debug port to find slow start-up calls
export function stockCall(method,args={}){const t0=performance.now(),tag='pc:call:'+method+':'+(args.symbol||(Array.isArray(args.symbols)?args.symbols.length:'')||'');const done=()=>{try{performance.measure(tag,{start:t0,end:performance.now()});}catch{}};return stockCallRaw(method,args).then(r=>{done();return r;},e=>{done();noteBlocked(e);throw e;});}
function stockCallRaw(method,args={}){if(!globalThis.PennyNative?.stockCall)return Promise.reject(Error('Android 앱에서 사용할 수 있습니다'));return new Promise((resolve,reject)=>{const id='st'+(++sequence),timer=setTimeout(()=>{pending.delete(id);reject(Error('시세 조회 시간이 초과되었습니다'));},60000);pending.set(id,{resolve,reject,timer});PennyNative.stockCall(id,method,JSON.stringify(args));});}
export function pennyDefault(symbol){try{const m=JSON.parse(localStorage.getItem('penny.quoteMix.v1')||'{}'),v=/^\d[0-9A-Z]{5}$|^KOSPI$|^KOSDAQ$/.test(symbol)?m.kr:m.us;return ['free','naver','yahoo'].includes(v);}catch{return true;}}
// The member account (AccountSync.java). Errors are codes, not sentences: account-text.mjs has the words.
export function accountCall(method,args={}){if(!globalThis.PennyNative?.account)return Promise.reject(Error('server'));return new Promise((resolve,reject)=>{const id='ac'+(++sequence),timer=setTimeout(()=>{pending.delete(id);reject(Error('network'));},90000);pending.set(id,{resolve,reject,timer});PennyNative.account(id,method,JSON.stringify(args));});}
let comboActive=false;
const stockMeta=new Map();
export const sourceFor=symbol=>stockMeta.get(symbol)||{source:'휴대폰',delay:0};
export let stockSource='휴대폰';
export let stockDelay=0;   // minutes the last stock candles were late (0 = live)
const fromStock=(r,interval)=>{const bars=normalizeBars(r.bars,{allowNonPositive:r.unit==='%' });return r.base==='raw'||r.base===interval?bars:aggregate(bars,interval);};
export function pcRead(method,args={}){if(!globalThis.PennyNative?.pcRead)return Promise.reject(Error('PC QR 연결이 필요합니다'));return new Promise((resolve,reject)=>{const id='pc'+(++sequence),timer=setTimeout(()=>{pending.delete(id);reject(Error(method==='orderCommit'?'PC 주문 확인 시간이 초과되었습니다. 재전송 전에 PC 주문 내역을 확인해주세요':'PC 조회 시간이 초과되었습니다'));},method==='orderCommit'?190000:70000);pending.set(id,{resolve,reject,timer});PennyNative.pcRead(id,method,JSON.stringify(args));});}
export let pcMock=false;
export const currency=(p,symbol="")=>isYieldSymbol(symbol,p)?'%':p==='upbit'?'KRW':p==='binance'?'USDT':p==='pc'&&/^\d{6}$/.test(symbol)?'KRW':p==='demo'||p==='pc'?'USD':'CSV';
// PC alerts and syncs carry the desktop's data source (toss, alpaca, ...); the phone only knows these five.
const PHONE_PROVIDERS=['upbit','binance','pc','demo','csv'];
export function phoneProvider(symbol,provider){if(PHONE_PROVIDERS.includes(provider))return provider;const s=String(symbol||'').toUpperCase();return /^KRW-/.test(s)?'upbit':/USDT$/.test(s)?'binance':'pc';}
export function label(provider){return ({upbit:'Upbit',binance:'Binance',demo:'샘플',csv:'CSV',pc:'주식'})[provider]||provider;}
export async function loadCandles({symbol,provider,interval},imports={},older=false,opts={}){
 if(!supportedInterval({symbol,provider},interval))throw Error('이 금리는 일·주·월봉만 지원합니다');
 if(provider==='pc'){
  const r=await stockCall('bars',{symbol,interval,count:opts.count||0,since:opts.since||0,bulk:opts.bulk===true});pcMock=false;if(!opts.bulk){stockSource=(r.via==='pc'?'PC·':'')+(({alpaca:'Alpaca',yahoo:'야후',toss:'토스'})[r.source]||r.source);stockDelay=Number(r.delay)||0;stockMeta.set(symbol,{source:stockSource,delay:stockDelay,live:r.live===true,error:r.sourceError||""});}   // 2.8.63: a background (bulk) read does not relabel the open chart's source; 'PC·토스' = the paired PC's saved Toss candles over Wi-Fi
  let out=fromStock(r,interval);
  // 2.8.63: the PC's saved copy can stop part-way through today (its disk copy of 005930 ended at 16:00 while NXT trading went on
  // to 192,000; the PC's day bar said 194,700). The phone reads from the PC's last bar on with its own sources and that tail replaces it.
  if(r.via==='pc'&&out.length){const from=out.at(-1).time;try{const t=await stockCall('bars',{symbol,interval,count:opts.count||0,since:from,bulk:opts.bulk===true,noPc:true});const tail=fromStock(t,interval).filter(b=>b.time>=from);if(tail.length)out=out.filter(b=>b.time<from).concat(tail);}catch{/* keep the PC copy */}}
  return out;
 }
 if(provider==='demo')return demoBars(interval);
 if(provider==='csv'){if(!imports[symbol])throw Error('가져온 CSV가 없습니다');return aggregate(imports[symbol],interval);}
 if(provider==='binance'){
  const want=Math.min(3000,Math.max(1,opts.count||600));let all=[],end=0;
  for(let page=0;page<Math.ceil(want/1000);page++){
   const raw=await request(`https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${Math.min(1000,want-all.length)}${end?'&endTime='+end:''}`);
   if(!raw.length)break;all.push(...raw.map(b=>({time:b[0]/1000,open:b[1],high:b[2],low:b[3],close:b[4],volume:b[5]})));
   const next=Number(raw[0][0])-1;if(end&&next>=end)break;end=next;
   if(raw.length<1000||opts.since&&end/1000<=opts.since)break;
   await downloadSleep(200);
  }
  return normalizeBars(all).slice(-want);
 }
 const path=interval==='1d'?'days':interval==='1w'?'weeks':interval==='1M'?'months':'minutes/'+({ '1m':1,'5m':5,'15m':15,'1h':60,'4h':240 })[interval];
 const want=Math.min(3000,Math.max(1,opts.count||(older?600:200)));
 let all=[],to='';for(let i=0;i<Math.ceil(want/200);i++){
  const raw=await request(`https://api.upbit.com/v1/candles/${path}?market=${encodeURIComponent(symbol)}&count=${Math.min(200,want-all.length)}${to?'&to='+encodeURIComponent(to):''}`);
  if(!raw.length)break;all.push(...raw.map(b=>({time:Date.parse(b.candle_date_time_utc+'Z')/1000,open:b.opening_price,high:b.high_price,low:b.low_price,close:b.trade_price,volume:b.candle_acc_trade_volume})));
  const next=raw.at(-1).candle_date_time_utc+'Z';if(next===to)break;to=next;
  if(raw.length<200||opts.since&&Date.parse(to)/1000<=opts.since)break;
  await downloadSleep(250);
 }
 const bars=normalizeBars(all);return bars;
}
export async function quotes(items){const out={},errors=[];try{const stocks=items.filter(w=>w.provider==='pc').map(w=>w.symbol);if(stocks.length){let r=null;const list=[...new Set(stocks)];if(globalThis.PennyNative?.stockCall){try{r=await batchStockQuotes(list);pcMock=false;}catch(e){throw e;}}if(!r)throw Error('휴대폰 시세 연결을 확인해주세요');comboActive=!!r.comboActive;if(comboActive){globalThis.__comboRecovered?.();}else if(r.comboFallback){globalThis.__comboFallback?.(r.comboFallback);}const rows=Array.isArray(r.data)?r.data:r.data?.prices||[];rows.forEach(b=>{const price=Number(b.lastPrice??b.price),prev=Number(b.previousClose);if(Number.isFinite(price))out['pc:'+b.symbol]={price,change:prev>0?(price/prev-1)*100:NaN,time:Date.now(),currency:b.currency,source:b.source,mock:r.mock,extendedPrice:Number(b.extendedPrice)>0?Number(b.extendedPrice):undefined};});}}catch(e){errors.push(e);}
try {const upbit=items.filter(w=>w.provider==='upbit').map(w=>w.symbol);if(upbit.length){const r=await request('https://api.upbit.com/v1/ticker?markets='+encodeURIComponent([...new Set(upbit)].slice(0,100).join(',')));r.forEach(b=>out['upbit:'+b.market]={price:b.trade_price,change:b.signed_change_rate*100,time:b.timestamp,volume:b.acc_trade_price_24h});}
  }catch(e){errors.push(e);}try {const binance=[...new Set(items.filter(w=>w.provider==='binance').map(w=>w.symbol))].slice(0,30);if(binance.length){const r=await request('https://data-api.binance.vision/api/v3/ticker/24hr?symbols='+encodeURIComponent(JSON.stringify(binance)));r.forEach(b=>out['binance:'+b.symbol]={price:Number(b.lastPrice),change:Number(b.priceChangePercent),time:b.closeTime,volume:Number(b.quoteVolume)});}
 }catch(e){errors.push(e);}if(!Object.keys(out).length&&errors.length)throw errors[0];return out;
}

async function batchStockQuotes(symbols){
 const data=[];let comboActive=false,comboFallback='',last;
 for(let i=0;i<symbols.length;i+=50){try{const r=await stockCall('quotes',{symbols:symbols.slice(i,i+50)});data.push(...(Array.isArray(r.data)?r.data:[]));if(r.timing)(globalThis.__qt??=[]).push(r.timing);comboActive ||= !!r.comboActive;comboFallback ||= r.comboFallback||'';}catch(e){last=e;}}
 if(!data.length&&last)throw last;
 return {data,comboActive,comboFallback};
}
