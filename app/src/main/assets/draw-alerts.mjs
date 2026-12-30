// Drawing alerts (PC 3.2.1 draw-alerts.mjs on the phone): a horizontal line, trend line, box or parallel channel
// raises an alarm when the live price touches it. Lines run on to the right, so a line drawn weeks ago still counts today.
// The alert keeps its own copy of the drawing's points: it is checked on every quote poll, also for symbols whose chart
// is not open, and survives the drawing being re-imported from PC under a new id.
import {SEC} from './core.mjs';

const KIND={'horizontal-line':'hline','horizontal-ray':'hline','trend-line':'line','ray':'line','extended-line':'line','trend-angle':'line',
 'rectangle':'box','price-range':'box','parallel-channel':'channel','bollinger':'bb'};
export const kindOf=tool=>KIND[tool]||null;
export const KIND_NAME={hline:'수평선',line:'추세선',box:'박스',channel:'평행 채널',bb:'볼린저 밴드'};
// The same presets as the PC bell menu. level 'out' = leaves the box / channel on either side.
export const PRESETS={
 hline:[['line','up','위로 돌파'],['line','down','아래로 이탈'],['line','cross','닿으면']],
 line:[['line','up','위로 돌파'],['line','down','아래로 이탈'],['line','cross','닿으면']],
 box:[['top','up','윗변 돌파'],['bottom','down','아랫변 이탈'],['out','cross','박스 밖으로']],
 channel:[['upper','up','윗선 돌파'],['lower','down','아랫선 이탈'],['middle','cross','가운데 닿으면'],['out','cross','채널 밖으로']],
 bb:[['upper','up','윗밴드 돌파'],['lower','down','아랫밴드 이탈'],['middle','cross','중심선 닿으면'],['out','cross','밴드 밖으로']]
};
export const presetLabel=a=>(PRESETS[a.kind]||[]).find(([l,c])=>l===a.level&&c===a.condition)?.[2]||'닿으면';

// x position of a time on the chart's bar axis: bars are evenly spaced whatever the clock says (weekends, nights),
// so a stock's trend line is straight in bars, not in hours. Past the last bar the axis runs on one interval per bar.
function xOf(time,bars,sec){
 if(!bars?.length)return time/sec;
 const last=bars.length-1;
 if(time>=bars[last].time)return last+(time-bars[last].time)/sec;
 if(time<=bars[0].time)return (time-bars[0].time)/sec;
 let lo=0,hi=last;while(hi-lo>1){const m=lo+hi>>1;if(bars[m].time<=time)lo=m;else hi=m;}
 return lo+(time-bars[lo].time)/((bars[hi].time-bars[lo].time)||sec);
}
const lineAt=(a,b,x,xa,xb)=>xa===xb?a.price:a.price+(b.price-a.price)*(x-xa)/(xb-xa);

// Prices of every level of the alert's drawing at `time`: {line} / {top,bottom} / {upper,lower,middle}
// 2.8.39: Bollinger Bands (the chart's own formula: SMA of closes ± stdDev × population deviation) over the alert's interval.
// The last bar is the one still forming, so the bands move with it like they do on the chart.
function bandsOf(alert,bars){
 const n=Math.max(2,Math.round(Number(alert.params?.length)||20)),k=Number(alert.params?.stdDev)||2;
 if(!bars||bars.length<n)return null;
 const c=bars.slice(-n).map(b=>Number(b.close));if(c.some(v=>!Number.isFinite(v)))return null;
 const m=c.reduce((s,v)=>s+v,0)/n,sd=Math.sqrt(c.reduce((s,v)=>s+(v-m)**2,0)/n);
 return {upper:m+k*sd,lower:m-k*sd,middle:m};
}
export function levelsAt(alert,time,bars){
 if(alert.kind==='bb')return bandsOf(alert,bars);
 const p=alert.points||[],sec=SEC[alert.interval]||86400;
 if(!p.length||p.some(q=>!Number.isFinite(q?.price)||!Number.isFinite(q?.time)))return null;
 if(alert.kind==='hline')return {line:p[0].price};
 if(alert.kind==='box'){if(p.length<2)return null;return {top:Math.max(p[0].price,p[1].price),bottom:Math.min(p[0].price,p[1].price)};}
 if(p.length<2)return null;
 const x=xOf(time,bars,sec),x0=xOf(p[0].time,bars,sec),x1=xOf(p[1].time,bars,sec),base=lineAt(p[0],p[1],x,x0,x1);
 if(alert.kind==='line')return {line:base};
 if(alert.kind==='channel'&&p.length>=3){
  // the engine places the second line through the third point's offset from the base line's midpoint
  const off=p[2].price-(p[0].price+p[1].price)/2,other=base+off;
  return {upper:Math.max(base,other),lower:Math.min(base,other),middle:base+off/2};
 }
 return null;
}
// The price the alert watches right now (for the chart line and the history); 'out' shows both edges.
export function watchedPrices(alert,time,bars){
 const L=levelsAt(alert,time,bars);if(!L)return [];
 if(alert.level==='out')return alert.kind==='box'?[L.top,L.bottom]:[L.upper,L.lower];
 return Number.isFinite(L[alert.level])?[L[alert.level]]:[];
}
// previous -> current price crossed the level: returns the crossed price, or null
export function touched(alert,previous,current,time,bars){
 if(!alert.enabled||!Number.isFinite(previous)||!Number.isFinite(current)||previous===current)return null;
 const L=levelsAt(alert,time,bars);if(!L)return null;
 const up=v=>previous<v&&current>=v,down=v=>previous>v&&current<=v;
 if(alert.level==='out'){const [hi,lo]=alert.kind==='box'?[L.top,L.bottom]:[L.upper,L.lower];return up(hi)?hi:down(lo)?lo:null;}
 const v=L[alert.level];if(!Number.isFinite(v))return null;
 return (alert.condition==='up'?up(v):alert.condition==='down'?down(v):up(v)||down(v))?v:null;
}
// The points the alert copies from a drawing (time in seconds, price)
export const pointsOf=drawing=>(drawing?.points||[]).map(p=>({time:Number(p.time),price:Number(p.price)}));
