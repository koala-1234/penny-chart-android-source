// 2.8.69: the version comes from the installed APK (BuildConfig), so the screen never shows an old number.
export const VERSION=(()=>{try{const v=globalThis.PennyNative?.appVersion?.();if(v)return String(v);}catch{}return '2.9.0';})();
export const INTERVALS=[['5m','5분',300],['15m','15분',900],['1h','1시간',3600],['4h','4시간',14400],['1d','일',86400],['1w','주',604800],['1M','월',2592000]];
export const SEC={...Object.fromEntries(INTERVALS.map(([k,,v])=>[k,v])),'1m':60,'5m':300};
export function normalizeBars(input,{allowNonPositive=false}={}){
 if(!Array.isArray(input)||input.length>50000)throw Error('캔들은 최대 50,000개까지 지원합니다');
 const map=new Map();for(const b of input){const v=Object.fromEntries(['time','open','high','low','close','volume'].map(k=>[k,Number(b[k]??(k==='volume'?0:NaN))]));
  if(!Object.values(v).every(Number.isFinite)||v.time<0||(!allowNonPositive&&(v.open<=0||v.close<=0||v.low<=0))||v.high<Math.max(v.open,v.close)||v.low>Math.min(v.open,v.close)||v.volume<0)throw Error('가격·시간·거래량이 올바르지 않은 캔들이 있습니다');
  v.time=Math.floor(v.time);map.set(v.time,v);
 }return [...map.values()].sort((a,b)=>a.time-b.time);
}
export function parseCsv(text){
 const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);if(lines.length<3)throw Error('CSV에 헤더와 최소 2개 캔들이 필요합니다');
 const header=lines.shift().toLowerCase().split(',').map(s=>s.trim().replace(/^"|"$/g,''));
 const aliases={time:['time','timestamp','date','datetime','시간','일자'],open:['open','시가'],high:['high','고가'],low:['low','저가'],close:['close','종가'],volume:['volume','거래량']};
 const ix=Object.fromEntries(Object.entries(aliases).map(([k,n])=>[k,header.findIndex(h=>n.includes(h))]));
 if(['time','open','high','low','close'].some(k=>ix[k]<0))throw Error('CSV 헤더: time,open,high,low,close,volume');
 const bars=lines.filter(s=>s.trim()).map((line,i)=>{const cols=line.split(',').map(s=>s.trim().replace(/^"|"$/g,''));let t=cols[ix.time];
  if(/^\d{8}$/.test(t))t=Date.parse(t.slice(0,4)+'-'+t.slice(4,6)+'-'+t.slice(6,8)+'T00:00:00Z')/1000;
  else if(/^\d+(\.\d+)?$/.test(t)){t=Number(t);if(t>1e11)t/=1000;}
  else {if(/^\d{4}-\d{2}-\d{2}$/.test(t))t+='T00:00:00Z';if(!/(Z|[+-]\d{2}:?\d{2})$/i.test(t))throw Error(`${i+2}행: 날짜에 시간대(Z 또는 +09:00)를 지정해주세요`);t=Date.parse(t)/1000;}
  return {time:t,...Object.fromEntries(['open','high','low','close','volume'].map(k=>[k,ix[k]<0?0:(cols[ix[k]]===''?NaN:Number(cols[ix[k]]))]))};
 });return normalizeBars(bars);
}
export function aggregate(bars,interval){
 const out=[];for(const b of bars){const d=new Date(b.time*1000);const t=interval==='1M'?Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)/1000:Math.floor((b.time+(interval==='1w'?259200:0))/SEC[interval])*SEC[interval]-(interval==='1w'?259200:0);
  const p=out.at(-1);if(p?.time===t){p.high=Math.max(p.high,b.high);p.low=Math.min(p.low,b.low);p.close=b.close;p.volume+=b.volume;}else out.push({...b,time:t});
 }return out;
}
export function demoBars(interval='1h',count=400){let seed=73891,p=95000;const rnd=()=>((seed=(seed*16807)%2147483647)-1)/2147483646;const end=Math.floor(Date.now()/1000/SEC[interval])*SEC[interval];const a=[];for(let i=0;i<count;i++){const open=p;p=Math.max(100,p*(1+(rnd()-.47)*.02));const hi=Math.max(open,p)*(1+rnd()*.007),lo=Math.min(open,p)*(1-rnd()*.007);a.push({time:end-(count-1-i)*SEC[interval],open,close:p,high:hi,low:lo,volume:20+rnd()*80});}return a;}
export function ema(values,period){let prev=null;return values.map((v,i)=>{if(i<period-1)return null;if(i===period-1)prev=values.slice(0,period).reduce((a,b)=>a+b,0)/period;else prev+=(v-prev)*2/(period+1);return prev;});}
export function rsi(values,period=14){let gain=0,loss=0;return values.map((v,i)=>{if(!i)return null;const dif=v-values[i-1];if(i<=period){gain+=Math.max(0,dif)/period;loss+=Math.max(0,-dif)/period;}else {gain=(gain*(period-1)+Math.max(0,dif))/period;loss=(loss*(period-1)+Math.max(0,-dif))/period;}return i<period?null:loss===0?(gain===0?50:100):100-100/(1+gain/loss);});}
export function scoreBars(bars,weights=[35,30,20,15]){
 if(bars.length<60)return null;const c=bars.map(b=>b.close),e20=ema(c,20).at(-1),e50=ema(c,50).at(-1),r=rsi(c).at(-1),last=bars.at(-1),avg=bars.slice(-21,-1).reduce((a,b)=>a+b.volume,0)/20;
 const trend=(last.close>e20?50:0)+(e20>e50?50:0),momentum=Math.max(0,100-Math.abs(r-60)*2),volume=avg>0?Math.min(100,last.volume/avg*50):0;
 const stretch=(last.close/e20-1)*100,risk=Math.max(0,100-Math.abs(stretch)*10);const parts=[trend,momentum,volume,risk];const total=weights.reduce((a,b)=>a+b,0);
 const score=total?Math.round(parts.reduce((a,v,i)=>a+v*weights[i],0)/total):0;
 const state=r>75||stretch>6?'과열':last.close>e20&&e20>e50?(stretch<2?'눌림 후보':'상승 추세'):last.close<e50?'추세 약화':'혼조';
 return {score,grade:score>=85?'S':score>=70?'A':score>=55?'B':score>=40?'C':'D',state,parts,rsi:r};
}
export function backtest(bars,{fast=9,slow=21,fee=.05,slippage=.05,initial=1000000}={}){
 if(!Number.isInteger(fast)||!Number.isInteger(slow)||fast<2||slow<=fast||slow>500||bars.length<slow+3)throw Error('느린 기간 > 빠른 기간 ≥ 2, 충분한 캔들이 필요합니다');
 if(![fee,slippage,initial].every(Number.isFinite)||fee<0||slippage<0||fee>5||slippage>5||initial<=0)throw Error('비용 및 초기 자금을 확인해주세요');
 const prices=bars.map(b=>b.close),f=ema(prices,fast),s=ema(prices,slow);let cash=initial,qty=0,entry=null,peak=initial,mdd=0;const trades=[],equity=[];
 for(let i=slow+1;i<bars.length;i++){
  // Only the previous closed bar's signal is known at this open. No same-close fills.
  const enter=f[i-1]>s[i-1]&&f[i-2]<=s[i-2],exit=f[i-1]<s[i-1]&&f[i-2]>=s[i-2];
  if(!qty&&enter){const price=bars[i].open*(1+slippage/100);qty=cash/(price*(1+fee/100));entry={time:bars[i].time,price,cost:cash};cash=0;}
  else if(qty&&exit){const price=bars[i].open*(1-slippage/100);cash=qty*price*(1-fee/100);trades.push({...entry,exitTime:bars[i].time,exitPrice:price,pnl:cash-entry.cost,return:(cash/entry.cost-1)*100});qty=0;entry=null;}
  const value=cash+qty*bars[i].close;peak=Math.max(peak,value);mdd=Math.max(mdd,(peak-value)/peak*100);equity.push({time:bars[i].time,value});
 }
 const value=cash+qty*bars.at(-1).close,wins=trades.filter(t=>t.pnl>0).length;return {equity,trades,value,return:(value/initial-1)*100,mdd,winRate:trades.length?wins/trades.length*100:0,openPosition:qty>0,initial};
}
export function newPortfolio(currency='KRW'){return {currency,initial:currency==='KRW'?10000000:10000,cash:currency==='KRW'?10000000:10000,positions:{},trades:[]};}
export function paperTrade(portfolio,{symbol,side,quantity,price,time=Date.now(),note=''}){
 if(!['buy','sell'].includes(side)||!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(price)||price<=0)throw Error('수량과 가격을 확인해주세요');
 const p=structuredClone(portfolio),position=p.positions[symbol]||{qty:0,average:0},fee=price*quantity*.0005;
 if(side==='buy'){const cost=price*quantity+fee;if(cost>p.cash+1e-8)throw Error('가상 잔액이 부족합니다');position.average=(position.qty*position.average+cost)/(position.qty+quantity);position.qty+=quantity;p.cash-=cost;}
 else {if(quantity>position.qty+1e-12)throw Error('보유 수량이 부족합니다');p.cash+=price*quantity-fee;position.qty=Math.max(0,position.qty-quantity);}
 p.positions[symbol]=position;p.trades.unshift({symbol,side,quantity,price,fee,time,note:String(note).slice(0,500)});p.trades=p.trades.slice(0,1000);return p;
}
export function checkAlert(alert,previous,current){if(!alert.enabled||!Number.isFinite(previous)||!Number.isFinite(current))return false;if(alert.cross)return previous<alert.price&&current>=alert.price||previous>alert.price&&current<=alert.price;/* a PC alert that rings from either side */return alert.direction==='above'?previous<alert.price&&current>=alert.price:previous>alert.price&&current<=alert.price;}
export function validateBackup(v){
 if(v?.format!=='penny-android'||v.schema!==1||!v.state)throw Error('Penny Android 백업 형식이 아닙니다');
 const s=v.state;if(s.interval==='1m')s.interval='15m';if(!['upbit','binance','csv','demo','pc'].includes(s.provider)||!SEC[s.interval]||typeof s.symbol!=='string'||s.symbol.length>80)throw Error('잘못된 차트 설정');
 if(!Array.isArray(s.watch)||s.watch.length>500||s.watch.some(w=>typeof w.symbol!=='string'||w.symbol.length>80||typeof w.name!=='string'||w.name.length>100||!['upbit','binance','csv','demo','pc'].includes(w.provider)||w.tags!==undefined&&(!Array.isArray(w.tags)||w.tags.length>20||w.tags.some(t=>typeof t!=='string'||t.length>40))))throw Error('잘못된 관심목록');
 if(!Array.isArray(s.weights)||s.weights.length!==4||s.weights.some(w=>!Number.isInteger(w)||w<0||w>100)||s.weights.reduce((a,b)=>a+b,0)!==100)throw Error('가중치 합계는 100이어야 합니다');
 if(!Array.isArray(s.alerts)||s.alerts.length>500||s.alerts.some(a=>!Number.isFinite(a.price)||a.price<=0||typeof a.symbol!=='string'||!['above','below'].includes(a.direction)||!['upbit','binance','pc'].includes(a.provider)))throw Error('잘못된 알림');
 if(s.type&&!['candlestick','line','area','hollow-candle','bar','heikin-ashi'].includes(s.type))throw Error('잘못된 차트 종류');
 if(!['dark','light','system'].includes(s.theme)||![5,15,30].includes(Number(s.poll))||!['global','korea'].includes(s.color))throw Error('잘못된 표시 설정');
 if(typeof s.name!=='string'||s.name.length>100)throw Error('잘못된 종목 이름');
 if(!Array.isArray(s.indicatorSettings)||s.indicatorSettings.length>8||s.indicatorSettings.some(x=>!x||!/^[-a-z0-9_]{1,80}$/.test(x.id)||!x.settings||typeof x.settings!=='object'))throw Error('잘못된 지표 설정');
 // The app drops templates and drawings from its state on start, so its own backups do not have them.
 if(s.templates!==undefined&&(!Array.isArray(s.templates)||s.templates.length>20||s.templates.some(t=>typeof t.name!=='string'||t.name.length>40||!Array.isArray(t.indicators)||t.indicators.length>8||!['candlestick','line','area','hollow-candle','bar','heikin-ashi'].includes(t.type))))throw Error('잘못된 템플릿');
 if(s.drawings!==undefined&&(!s.drawings||typeof s.drawings!=='object'||Array.isArray(s.drawings))||!s.portfolios||typeof s.portfolios!=='object'||Array.isArray(s.portfolios)||!Array.isArray(s.history)||s.history.length>200)throw Error('잘못된 모바일 자료');
 for(const p of Object.values(s.portfolios)){if(!p||!Number.isFinite(p.cash)||p.cash<0||!Number.isFinite(p.initial)||p.initial<=0||!p.positions||!Array.isArray(p.trades)||p.trades.length>1000)throw Error('잘못된 가상 계좌');for(const pos of Object.values(p.positions))if(!Number.isFinite(pos.qty)||pos.qty<0||!Number.isFinite(pos.average)||pos.average<0)throw Error('잘못된 보유 수량');}
 for(const a of [...s.alerts,...s.history])if(typeof a.id!=='string'||a.id.length>80||typeof a.symbol!=='string'||a.symbol.length>80||a.name!==undefined&&(typeof a.name!=='string'||a.name.length>100))throw Error('잘못된 알림 기록');
 if(JSON.stringify(s).length>12*1024*1024||/"(?:__proto__|constructor|prototype)"\s*:/.test(JSON.stringify(s)))throw Error('잘못된 백업 자료');
 const imports={};for(const [key,value] of Object.entries(v.imports||{})){if(!/^[A-Za-z0-9가-힣 ._-]{1,60}$/.test(key))throw Error('잘못된 CSV 종목 이름');imports[key]=normalizeBars(value);}
 return {state:s,imports};
}
