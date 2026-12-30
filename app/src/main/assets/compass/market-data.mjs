import {marketBars} from './market-regime.mjs';
// 판정은 SPY·QQQ만 쓰고, IWM(러셀 2000 ETF)은 표시용이다. 셋 다 로컬 저장 일봉을 먼저 읽는다.
const INDEX_SYMBOLS=['SPY','QQQ','IWM'];
// The normal provider IPC persists these candles in the existing history store.
export async function loadMarketData(request,{provider='free',universe={},before,force=false,cacheOnly=false,active=()=>true,onData=()=>{},onProgress=()=>{}}={}){
 const symbols=[...new Set(universe.symbols||[])],all=[...new Set([...INDEX_SYMBOLS,...symbols])],set={indices:{},stocks:{},symbols,before,universe,vix:null,localHistory:{}},errors=[];
 const req=symbol=>({provider,symbol,interval:'1d',limit:360,count:200,adjusted:true,background:true,...(set.indices.SPY?.length?{referenceDates:set.indices.SPY.slice(-300).map(p=>p.date)}:{})});
 const put=(symbol,rows)=>{set.stocks[symbol]=marketBars(rows,{before});if(INDEX_SYMBOLS.includes(symbol))set.indices[symbol]=set.stocks[symbol];};
 let lastPublished=0,checked=0,updated=0,failed=0,consecutive=0,blocked=false;
 const progress=(phase,symbol='')=>onProgress({phase,symbol,checked,total:all.length,updated,failed,blocked,local:Object.values(set.localHistory).filter(Boolean).reduce((a,p)=>({daily:a.daily+(p.daily||0),aggregated:a.aggregated+(p.aggregated||0),closeOnly:a.closeOnly+(p.closeOnly||0)}),{daily:0,aggregated:0,closeOnly:0})});
 const readLocal=async symbol=>{try{const cached=await request('getCompassHistory',req(symbol));put(symbol,cached.candles||[]);set.localHistory[symbol]=cached.local||null;}catch(e){put(symbol,[]);errors.push({symbol,phase:'cache',error:e.message});}checked++;};
 for(const symbol of INDEX_SYMBOLS){if(!active())break;await readLocal(symbol);}if(active())onData(set);progress('cache');lastPublished=Date.now();
 const rest=all.filter(s=>!INDEX_SYMBOLS.includes(s));for(let i=0;i<rest.length&&active();i+=8){await Promise.all(rest.slice(i,i+8).map(readLocal));if(active()&&(checked<=10||checked===all.length||Date.now()-lastPublished>=120)){onData(set);lastPublished=Date.now();}progress('cache');}
 if(!active())return {data:set,errors,cancelled:true};onData(set);
 if(cacheOnly){
  try{const v=(await request('widgetQuotes',['VIX'])).find(q=>q.id==='VIX');if(v&&Number.isFinite(v.price)){const ms=typeof v.timestamp==='number'?(v.timestamp<2e10?v.timestamp*1000:v.timestamp):Date.parse(v.timestamp);set.vix={value:v.price,date:Number.isFinite(ms)?new Date(ms).toISOString().slice(0,10):null,source:v.source,stale:!!v.stale};}}catch{}
  if(active())onData(set);progress('complete');return {data:set,errors,blocked:false,cancelled:!active(),cacheOnly:true};
 }
 const requiredDates=()=>{const dates=(set.indices.SPY||[]).slice(-300).map(p=>p.date);return dates;};
 const holes=symbol=>{const required=requiredDates(),map=new Map((set.stocks[symbol]||[]).map(p=>[p.date,p])),highDates=new Set(required.slice(-262));return required.filter(d=>{const p=map.get(d);return !p||(highDates.has(d)&&(p.high===null||p.low===null));});};
 const fetchSymbol=async symbol=>{let rows=set.stocks[symbol]||[],cursor,previous;try{for(let page=0;page<3&&active();page++){const gaps=holes(symbol);const latest=rows.at(-1)?.date,reference=set.indices.SPY?.at(-1)?.date;const gap=gaps.at(-1);if(!force&&gap&&reference&&latest===reference&&page===0)cursor=gap+'T23:59:59.999Z';const response=await request(provider==='toss'?'getCandles':'getBrokerCandles',{...req(symbol),...(cursor?{before:cursor}:{})});if(!active())return;if(response.historyReset)rows=[];rows=marketBars([...rows,...(response.candles||[])],{before});put(symbol,rows);const next=response.nextBefore;if((rows.length>=300&&!holes(symbol).length)||!next||next===cursor||next===previous)break;previous=cursor;cursor=next;}if(!rows.length)throw Error('수신한 일봉이 없습니다.');put(symbol,rows);updated++;consecutive=0;}catch(e){if(!active())return;failed++;consecutive++;errors.push({symbol,phase:'update',error:e.message});if(consecutive>=3)blocked=true;}progress('update',symbol);};
 // Local first: do not refresh a complete, current benchmark just because the window opened.
 const previousSession=()=>{const d=new Date((before||new Date().toISOString().slice(0,10))+'T12:00:00Z');do{d.setUTCDate(d.getUTCDate()-1);}while([0,6].includes(d.getUTCDay()));return d.toISOString().slice(0,10);};
 for(const symbol of INDEX_SYMBOLS){if(!active()||blocked)break;const rows=set.stocks[symbol]||[];if(force||rows.length<300||rows.at(-1)?.date<previousSession()||rows.slice(-262).some(p=>p.high===null||p.low===null))await fetchSymbol(symbol);}if(active())onData(set);
 const needs=symbol=>force||requiredDates().length<252||holes(symbol).length>0;
 const pending=symbols.filter(s=>!INDEX_SYMBOLS.includes(s)&&needs(s));let completed=0;
 for(let i=0;i<pending.length&&active()&&!blocked;i+=2){await Promise.all(pending.slice(i,i+2).map(fetchSymbol));completed+=2;if(active()&&(completed%10===0||i+2>=pending.length))onData(set);}
 if(active()){try{const quotes=await request('widgetQuotes',['VIX']),v=quotes.find?.(q=>q.id==='VIX');if(v&&Number.isFinite(v.price)){const ms=typeof v.timestamp==='number'?(v.timestamp<2e10?v.timestamp*1000:v.timestamp):Date.parse(v.timestamp);set.vix={value:v.price,date:Number.isFinite(ms)?new Date(ms).toISOString().slice(0,10):null,source:v.source,stale:!!v.stale};}}catch{}if(active())onData(set);}
 progress(blocked?'blocked':'complete');return {data:set,errors,blocked,cancelled:!active()};
}
