import {getBars} from './barcache.mjs';
// Shared chart candles only. Opening or refreshing the compass never downloads candles.
async function sharedDaily(symbol){
 const names=symbol==='VIX'||symbol==='^VIX'?['VIX','^VIX']:[symbol];
 for(const name of names){const saved=await getBars('pc:'+name+':1d');if(saved?.bars?.length)return saved;}
 return null;
}
export async function compassRequest(method,args={}){
 if(['getCompassHistory','getBrokerHistory','getCachedHistory','getBrokerCandles','getCandles'].includes(method)){
  const cached=await sharedDaily(args.symbol);
  return {candles:cached?.bars||[],source:'휴대폰 공용 저장 자료',local:{daily:cached?.bars?.length||0,aggregated:0,closeOnly:0},cacheOnly:true};
 }
 if(method==='widgetQuotes'){
  const cached=await sharedDaily('VIX');
  const before=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const last=(cached?.bars||[]).filter(b=>new Date(b.time*1000).toISOString().slice(0,10)<before).at(-1);
  return last?[{id:'VIX',price:last.close,timestamp:last.time,source:'휴대폰 공용 저장 일봉',stale:false}]:[];
 }
 throw Error('휴대폰에서 지원하지 않는 나침반 요청');
}
