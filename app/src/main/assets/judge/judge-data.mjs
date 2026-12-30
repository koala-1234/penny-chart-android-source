import {companyBasis} from '../company-basis.mjs';
import {normalizeBars} from '../core.mjs';
import {isYieldSymbol} from '../market-presentation.mjs';
import {PACKS} from '../packs.mjs';
import {SNAPSHOT_PREFIX} from '../compass/market-snapshot.mjs';
import {evaluate} from './technical-engine.mjs';
import {sepaVerdict} from './sepa-engine.mjs';
import {judge,indexMarket,LENSES} from './judge-engine.mjs';
import {weeklyStageOf} from './weekly-stage-view.mjs';

const MACRO=/^(?:KOSPI|KOSDAQ|SPX|SP500|NDX|DJI|DXY|VIX|US\d+Y|JP\d+Y|KR\d+Y|GOLD|OIL|WTI|BRENT|USD.?KRW|USD.?JPY|EUR.?USD)$|^\^|[=]/i;
// PC 3.2.1: coins are judged too, against Bitcoin on the same exchange (no SEPA, no company data; Bitcoin's trend is the market)
export const isCrypto=symbol=>/USDT$|^KRW-/.test(String(symbol||''));
const coinProvider=symbol=>/^KRW-/.test(symbol)?'upbit':'binance';
const barKey=(symbol,coin)=>(coin?coinProvider(symbol):'pc')+':'+symbol+':1d';
export const eligible=item=>!!item&&(isCrypto(item.symbol)?/^(?:KRW-[A-Z0-9]{2,15}|[A-Z0-9]{2,15}USDT)$/.test(item.symbol):item.provider==='pc'&&!isYieldSymbol(item.symbol)&&!MACRO.test(item.symbol||'')&&/^(?:[0-9][0-9A-Z]{5}|[A-Z][A-Z0-9.-]{0,19})$/.test(item.symbol||''));
export const lensOf=value=>LENSES.includes(value)?value:'balanced';
const KOSDAQ=new Set(PACKS.kosdaq||[]);
export const benchmarkOf=item=>/^KRW-/.test(item.symbol)?'KRW-BTC':isCrypto(item.symbol)?'BTCUSDT':/^\d/.test(item.symbol)?(item.exchange==='KOSDAQ'||KOSDAQ.has(item.symbol)?'KOSDAQ':'KOSPI'):'SPY';
export const dayOf=(time,kr=false)=>new Intl.DateTimeFormat('en-CA',{timeZone:kr?'Asia/Seoul':'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time*1000));
export function dailyBars(...lists){
 const valid=lists.flat().filter(b=>b&&['time','open','high','low','close'].every(k=>Number.isFinite(b[k]))&&b.close>0&&b.low>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close));
 return normalizeBars(valid).slice(-750);
}
// Relative returns use matching sessions; a missing date never shifts either series by a day.
export function relativeStrength(stock,index,kr=false){
 const map=new Map(index.map(b=>[dayOf(b.time,kr),b.close]));
 const pairs=stock.map(b=>({stock:b.close,index:map.get(dayOf(b.time,kr))})).filter(b=>b.index>0),last=pairs.at(-1),out={};
 for(const n of [63,252]){const start=pairs.at(-1-n);if(start&&last)out['rsVsBenchmark'+n]=((last.stock/start.stock)-(last.index/start.index))*100;}
 return out;
}
// PC 3.2.1 closed the KOSPI/KOSDAQ market compass: a Korean stock's market part reads its index (KOSPI/KOSDAQ daily) only
export function marketFor(storage,symbol,index,indexSymbol){
 const kr=/^\d/.test(symbol),ids=kr?[]:['sp500','nasdaq100','dow30','sp400','sp600','market-etf'];let best=null;
 for(const id of ids){try{const c=JSON.parse(storage.getItem(SNAPSHOT_PREFIX+id)||'null'),r=c?.result;if(c?.version===1&&r?.ready&&r.asOf&&r.universe?.id===id&&(!best||c.savedAt>best.savedAt))best={savedAt:c.savedAt,name:r.universe?.name||id,result:r};}catch{}}
 const ix=indexMarket(index),indexDate=index.length?dayOf(index.at(-1).time,kr):null;
 // Prefer a newer index over an older breadth reading; the engine still lowers confidence if that index is stale.
 if(ix&&(!best||indexDate>best.result.asOf))return {...(best||{}),index:ix,indexName:indexSymbol,indexAsOf:indexDate};
 return best;
}
export function migrateLegacy(storage){
 const key='penny.legacySetupBackup.v1';
 if(storage.getItem(key))return;
 try{storage.setItem(key,JSON.stringify({version:'2.8.21',savedAt:Date.now(),config:storage.getItem('desk.setupConfig.v1')}));}catch{}
}

// Dependency injection keeps loading/race handling testable without a WebView or native bridge.
export function createJudgment({current,getBarsFor,fetchDaily,saveDaily,financial,storage,onChange=()=>{}}){
 let seq=0,result=null,context=null,pending=false,timer=0,runningKey='',doneKey='',doneAt=0;
 const companies=new Map(),downloads=new Map();
 const download=symbol=>{if(!downloads.has(symbol))downloads.set(symbol,Promise.resolve().then(()=>fetchDaily(symbol,isCrypto(symbol)?coinProvider(symbol):'pc')).finally(()=>downloads.delete(symbol)));return downloads.get(symbol);};
 const keyOf=i=>i.provider+':'+i.symbol+':'+i.interval;
 const notify=()=>onChange({result,context,pending});
 async function compute({refresh=false,load=false}={}){
  clearTimeout(timer);
  const token=++seq,item={...current()},key=keyOf(item),live=()=>token===seq&&keyOf(current())===key;
  runningKey=key;
  result=null;context=null;pending=true;notify();
  if(!eligible(item)){pending=false;result={ok:false,reason:'주식·ETF·코인만 판정합니다. 지수·금리 등 매크로는 사고팔 대상이 아니라 제외합니다.'};notify();return result;}
  try{
   const coin=isCrypto(item.symbol);
   let saved=await getBarsFor(barKey(item.symbol,coin)),daily=dailyBars(saved||[],item.interval==='1d'?item.bars||[]:[]);
   let loadError='';
   if(refresh||(load&&daily.length<60)||downloads.has(item.symbol)){try{const fresh=await download(item.symbol);daily=dailyBars(daily,fresh||[]);if(daily.length)await saveDaily?.(item.symbol,daily,coin?coinProvider(item.symbol):'pc');if(!live())return null;}catch(e){loadError=String(e.message||e);}}
   if(!live())return null;
   // pre-market: the plan is built from the pre-market price (a one-bar daily candle of today), not from yesterday's close
   const premarket=item.session==='pre'&&item.livePrice>0&&daily.length&&dayOf(daily.at(-1).time,false)<item.sessionDay;
   if(premarket)daily=[...daily,{time:item.liveTime,open:item.livePrice,high:item.livePrice,low:item.livePrice,close:item.livePrice,volume:0}];
   if(daily.length<60){result={ok:false,reason:'일봉이 60개 이상 필요합니다 (현재 '+daily.length+'개).'+(loadError?' '+loadError:' 판정 새로고침으로 일봉을 받아주세요.')};pending=false;notify();return result;}
   const basis=companyBasis(item.symbol,item.provider==='pc'?undefined:item.provider),company=companies.get(item.symbol),kr=/^\d/.test(item.symbol),indexSymbol=benchmarkOf(item);
   let index=indexSymbol===item.symbol?daily:dailyBars(await getBarsFor(barKey(indexSymbol,coin))||[]);
   if(coin&&index.length<64&&indexSymbol!==item.symbol)refresh=true;
   if(refresh&&indexSymbol!==item.symbol){try{index=dailyBars(index,await download(indexSymbol)||[]);if(live()&&index.length)await saveDaily?.(indexSymbol,index,coin?coinProvider(indexSymbol):'pc');}catch{}}
   if(!live())return null;
   const lensNow=lensOf(storage.getItem('penny.judge.lens.v1')),tech=evaluate(daily.slice(-400)),weekly=lensNow==='stage'?weeklyStageOf(daily,indexSymbol===item.symbol?null:index):null,rs={...relativeStrength(daily,index,kr),...Object.fromEntries(Object.entries(company?.rs||{}).filter(([,v])=>Number.isFinite(v)))};
   const lens=lensOf(storage.getItem('penny.judge.lens.v1'));
   if(coin){
    // every style judges a coin; the engine says what it cannot measure (earnings, SEPA) and reads the stage from price
    const ix=indexMarket(index),market=ix?{index:ix,indexName:'비트코인',indexAsOf:dayOf(index.at(-1).time,kr)}:null;
    result=judge({bars:daily,tech,sepa:null,rs:indexSymbol===item.symbol?null:relativeStrength(daily,index,kr),market,lens,symbol:item.symbol,weekly});
    context={symbol:item.symbol,name:item.name||item.symbol,daily,weekly,indexSymbol,indexDate:index.length?dayOf(index.at(-1).time,kr):null,asOf:dayOf(daily.at(-1).time,kr),loadError,companyCached:false,marketMissing:!market,financialLoading:false};
    pending=false;doneKey=key;doneAt=Date.now();notify();return result;
   }
   const market=marketFor(storage,item.symbol,index,indexSymbol);
   const sepa=sepaVerdict({tech,company:company?.values,rs,market:null});
   result=judge({bars:daily,tech,sepa,rs,market,lens,symbol:item.symbol,weekly});
   if(result.ok){const earn=result.items.find(x=>x.key==='earnings');if(earn?.score==null)earn.text='이 종목은 실적 자료를 받지 못해 기술적 분석만으로 판정했습니다.';}
   context={symbol:item.symbol,name:item.name||item.symbol,daily,weekly,premarket,indexSymbol,indexDate:index.length?dayOf(index.at(-1).time,kr):null,asOf:dayOf(daily.at(-1).time,kr),loadError,companyCached:!!company?.cached,marketMissing:!market,financialBasis:basis,financialLoading:!!financial&&!company};pending=false;doneKey=key;doneAt=Date.now();notify();
   // Fetch company data once per symbol per minute; late answers may populate the cache but never paint a different symbol.
   if(financial&&(!company||Date.now()-company.at>60000)){
    companies.set(item.symbol,{...company,at:Date.now()});
    Promise.resolve().then(()=>financial(item.symbol)).then(f=>{
     const data=f?.data?.values?f.data:f;
     companies.set(item.symbol,{values:data?.values||null,rs:basis.kind==='single'?null:f?.rs||data?.rs||null,cached:!!data?.phoneCache||!!data?.stale,at:Date.now()});
     if(live())void compute();
    }).catch(()=>{if(live()&&context){context.financialLoading=false;notify();}});
   }
   return result;
  }catch(e){if(!live())return null;result={ok:false,reason:'판정 자료를 읽지 못했습니다: '+String(e.message||e)};pending=false;notify();return result;}
 }
 // A chart redraw (each quote poll) does not change the daily judgement: keep the answer for a minute, as PC does,
 // so the button colour does not blink back to neutral on every tick.
 function schedule(){const key=keyOf(current());if(pending&&runningKey===key)return;if(!pending&&result&&doneKey===key&&Date.now()-doneAt<60000)return;clearTimeout(timer);++seq;runningKey=key;result=null;context=null;pending=true;notify();timer=setTimeout(()=>void compute(),400);}
 return {compute,schedule,invalidate(){doneKey='';},get result(){return result;},get context(){return context;},get pending(){return pending;}};
}
