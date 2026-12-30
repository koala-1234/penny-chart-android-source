const YIELDS=/^(?:US|JP|KR)(?:5|10|30)Y$|^GB30Y$/;
export const isYieldSymbol=(symbol,provider='pc')=>provider==='pc'&&(YIELDS.test(symbol)||['^FVX','^TNX','^TYX'].includes(symbol));
export const supportedInterval=(item,interval)=>!isYieldSymbol(item.symbol,item.provider)||['1d','1w','1M'].includes(interval);
export const safeInterval=item=>supportedInterval(item,item.interval)?item.interval:'1d';
export function chartType(item,bars=[]){
 if(isYieldSymbol(item.symbol,item.provider))return 'line';
 if((item.type||'candlestick')==='candlestick'&&bars.length>1&&bars.every(b=>b.open===b.high&&b.high===b.low&&b.low===b.close))return 'line';
 return item.type||'candlestick';
}
export function connectionState({network='unknown',status='loading',provider,symbol,source='',delay=0,live=false,loadedAt=0,quote,failed=false,poll=15,now=Date.now()}){
 if(provider==='demo'||provider==='csv')return {cls:'off',text:provider==='demo'?'샘플':'저장 자료'};
 if(network==='none'||network==='offline')return {cls:'warn',text:'연결 끊김'};
 // 2.8.47: the saved candles are on screen and the fresh ones are being fetched — not a lost connection (status 'refresh' lasts until the fetch ends; a failure turns it into 'cache' / 'error')
 if(status==='refresh'&&!failed)return {cls:'busy',text:'갱신 중'};
 const age=Math.max(90000,poll*3000),stamp=Math.max(quote?.receivedAt||quote?.time||0,loadedAt),stale=!!stamp&&now-stamp>age;
 const freshQuote=!!(quote?.receivedAt&&now-quote.receivedAt<=age);
 if(failed||stale||(!freshQuote&&(status==='error'||status==='cache')))return {cls:'warn',text:'연결 끊김'};
 if((status==='loading'&&!freshQuote)||!stamp)return {cls:'busy',text:'연결 중'};
 // GB30Y: CNBC marks it real time, but it is read as 5-minute bars refreshed every 5 minutes (MacroData.cnbcBars)
 if(symbol==='GB30Y')return {cls:'delayed',text:'최대 10분 지연'};
 if(isYieldSymbol(symbol,provider))return {cls:'delayed',text:'일별 공표'};
 const feed=quote?.source||source;
 // 2.8.35: how late, per item (StockData.freeBars delay: Korean stocks 20, futures 10, MOVE 20 …); live = Yahoo said no delay (coins, FX, US stocks)
 if(delay>0)return {cls:'delayed',text:delay+'분 지연'};
 if(delay<0||(feed==='yahoo'||feed==='야후')&&!live)return {cls:'delayed',text:'지연 시세'};
 if(feed==='alpaca'||feed==='Alpaca')return {cls:'ok',text:'실시간 · IEX'};
 return {cls:'ok',text:'실시간'};
}
