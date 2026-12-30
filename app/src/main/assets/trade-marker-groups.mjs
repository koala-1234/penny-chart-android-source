export function filterTrades(rows,{symbol='',accountId='',from='',to='',demo=false}={}){return rows.filter(r=>!r.superseded&&(demo||!r.demo)&&(!symbol||r.symbol.includes(symbol.toUpperCase()))&&(!accountId||r.accountId===accountId)&&(!from||r.tradeDate>=from)&&(!to||r.tradeDate<=to));}
const ms=t=>typeof t==='number'?(t>1e12?t:t*1000):Date.parse(t);
const barDay=t=>typeof t==='string'&&/^\d{4}-\d\d-\d\d/.test(t)?t.slice(0,10):new Date(ms(t)).toISOString().slice(0,10);
export function markerGroups(rows,bars,interval){
 if(!bars.length)return [];const daily=/^\d+(?:d|w|mo)$/.test(interval),step=/^(\d+)(s|m|h)$/.exec(interval),duration=step?Number(step[1])*({s:1000,m:60000,h:3600000}[step[2]]):86400000;
 const times=bars.map(b=>ms(b.time)),days=daily?bars.map(b=>barDay(b.time)):null,map=new Map();
 for(const r of rows){if(r.precision==='day'&&!daily)continue;const target=daily?r.tradeDate:ms(r.executedAt);if(target==null||typeof target==='number'&&!Number.isFinite(target))continue;const keys=daily?days:times;
  let lo=0,hi=keys.length;while(lo<hi){const m=(lo+hi)>>1;if(keys[m]<=target)lo=m+1;else hi=m;}const i=lo-1;if(i<0)continue;
  if(daily){const bound=i+1<days.length?days[i+1]:barDay(times[i]+(/w$/.test(interval)?7: /mo$/.test(interval)?32:1)*86400000);if(target>=bound)continue;if(/d$/.test(interval)&&target!==days[i])continue;}
  else if(target>=times[i]+duration)continue;
  const key=i+'|'+r.side+'|'+r.currency;let g=map.get(key);if(!g){g={key,time:bars[i].time,bar:bars[i],barIndex:i,side:r.side,currency:r.currency,quantity:0,amount:0,records:[]};map.set(key,g);}g.quantity+=r.quantity;g.amount+=r.quantity*r.price;g.records.push(r);
 }return [...map.values()].map(g=>({...g,price:g.amount/g.quantity}));
}
