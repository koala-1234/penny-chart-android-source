// Trading session of a US stock (New York time) or a Korean stock (Seoul time): the chart's 정규장 / 프리장 / 애프터 labels.
const FMT={};
const parts=(sec,zone)=>{const f=(FMT[zone]??=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour12:false,weekday:'short',hour:'2-digit',minute:'2-digit'})).formatToParts(new Date(sec*1000)),g=t=>f.find(x=>x.type===t)?.value;return {wd:g('weekday'),min:(Number(g('hour'))%24)*60+Number(g('minute'))};};
export const isUsStock=(provider,symbol)=>provider==='pc'&&/^[A-Z][A-Z0-9.\-]{0,9}$/.test(String(symbol||''))&&!/^(VIX|GOLD|SILVER|COPPER|OIL|BRENT|NATGAS|DXY|USDKRW|USDJPY|USDTWD|NQ|RTY|YM|ES|XSP|NDX|TA35|KOSPI|KOSDAQ|BTC-USD|ETH-USD|SOL-USD|US\d+Y|GB30Y|JP\d+Y|KR\d+Y|\^.*)$/.test(symbol);
export const isKrStock=(provider,symbol)=>provider==='pc'&&/^\d[0-9A-Z]{5}$/.test(String(symbol||''));
/** 'pre' | 'regular' | 'post' | 'closed' for the stock's market at the unix time `sec`; null when the symbol has no sessions (crypto, macro, CSV). */
export function sessionAt(sec,provider,symbol){
 if(isUsStock(provider,symbol)){const {wd,min}=parts(sec,'America/New_York');if(wd==='Sat'||wd==='Sun')return 'closed';return min>=240&&min<570?'pre':min>=570&&min<960?'regular':min>=960&&min<1200?'post':'closed';}
 if(isKrStock(provider,symbol)){const {wd,min}=parts(sec,'Asia/Seoul');if(wd==='Sat'||wd==='Sun')return 'closed';return min>=480&&min<540?'pre':min>=540&&min<930?'regular':min>=930&&min<1200?'post':'closed';}
 return null;}
/** Minute of the day (0-1439) at the unix time `sec` in the US stock market's time zone (New York). */
export const nyMinute=sec=>parts(sec,'America/New_York').min;
/** {wd, min}: weekday ('Mon'...) and minute of the day in New York at the unix time `sec` (the minute base aggregation reads it once per hour). */
export const nyClock=sec=>parts(sec,'America/New_York');
export const SESSION_NAME={pre:'프리장',regular:'정규장',post:'애프터',closed:'장마감'};
export const dayInZone=(sec,provider,symbol)=>new Intl.DateTimeFormat('en-CA',{timeZone:isKrStock(provider,symbol)?'Asia/Seoul':'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(sec*1000));
