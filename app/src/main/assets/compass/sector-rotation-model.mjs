// Original transparent formula; this is not StockCharts' proprietary JdK calculation.
export const SECTORS=[['XLK','기술'],['XLF','금융'],['XLE','에너지'],['XLV','헬스케어'],['XLI','산업재'],['XLY','경기소비재'],['XLP','필수소비재'],['XLU','유틸리티'],['XLB','소재'],['XLRE','부동산'],['XLC','통신']];
export function dailyCloses(rows,{before}={}){
 const days=new Map();
 for(const row of rows||[]){
  const raw=row.timestamp??row.time??row.date,ms=typeof raw==='number'?(raw<2e10?raw*1000:raw):Date.parse(raw);
  const close=Number(row.closePrice??row.close);if(!Number.isFinite(ms)||!Number.isFinite(close)||close<=0)continue;
  const date=new Date(ms).toISOString().slice(0,10);if(before&&date>=before)continue;
  const previous=days.get(date);if(!previous||ms>=previous.ms)days.set(date,{date,close,ms});
 }
 return [...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function quadrant(x,y){return x>=100?(y>=100?'주도':'둔화'):(y>=100?'개선':'소외');}
// Ratio = 100 * (ETF/SPY) / SMA20(ETF/SPY).
// Momentum = 100 * Ratio / Ratio from five common trading sessions earlier.
export function rotationValues(sector,benchmark,{window=20,momentum=5,before}={}){
 if(!Number.isInteger(window)||window<2||!Number.isInteger(momentum)||momentum<1)throw Error('계산 기간을 확인하세요.');
 const spy=new Map(dailyCloses(benchmark,{before}).map(p=>[p.date,p.close]));
 const joined=dailyCloses(sector,{before}).filter(p=>spy.has(p.date)).map(p=>({date:p.date,etfClose:p.close,spyClose:spy.get(p.date),value:p.close/spy.get(p.date)}));
 const strength=[];let sum=0;
 for(let i=0;i<joined.length;i++){
  sum+=joined[i].value;if(i>=window)sum-=joined[i-window].value;
  if(i>=window-1)strength.push({...joined[i],mean:sum/window,x:100*joined[i].value/(sum/window)});
 }
 const trail=[];for(let i=momentum;i<strength.length;i++){const x=strength[i].x,y=100*x/strength[i-momentum].x;if(Number.isFinite(x)&&Number.isFinite(y))trail.push({...strength[i],previousStrength:strength[i-momentum].x,x,y,quadrant:quadrant(x,y)});}
 return trail;
}
export function rotationTrail(sector,benchmark,{tail=12,...options}={}){
 if(!Number.isInteger(tail)||tail<1||tail>60)throw Error('계산 기간을 확인하세요.');
 return rotationValues(sector,benchmark,options).slice(-tail).map(({date,x,y,quadrant})=>({date,x,y,quadrant}));
}
// Sequential requests reuse each provider's scheduler, persistent history store and pending-request cache.
export async function loadRotationData(call,provider,{onProgress=()=>{},onData=()=>{},before,refresh=true,count=200}={}){
 const data={},status={},symbols=['SPY',...SECTORS.map(([s])=>s)],req=symbol=>({provider,symbol,interval:'1d',limit:count,count,adjusted:true,background:true}),snapshot=()=>({data,status,provider,before});
 // Finish the local-cache pass first: a slow quote request must not hide other saved sectors.
 for(const symbol of symbols){onProgress(symbol+' 저장 자료');let rows=[],error='';try{rows=(await call(provider==='toss'?'getCachedHistory':'getBrokerHistory',req(symbol))).candles||[];}catch(e){error=e.message;}data[symbol]=dailyCloses(rows,{before});status[symbol]={cached:true,error,date:data[symbol].at(-1)?.date||null};}
 onData(snapshot());
 if(!refresh)return snapshot();
 for(const symbol of symbols){if(!refresh&&data[symbol].length>=40)continue;onProgress(symbol+' 최신 자료');try{const response=await call(provider==='toss'?'getCandles':'getBrokerCandles',req(symbol)),fresh=response.candles||[];data[symbol]=dailyCloses([...(response.historyReset?[]:data[symbol]),...fresh],{before});status[symbol]={cached:!fresh.length,error:'',date:data[symbol].at(-1)?.date||null};}catch(e){status[symbol]={...status[symbol],error:e.message};}onData(snapshot());}
 return snapshot();
}
