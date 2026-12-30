// 2.8.63 화면 고점·저점 (from PC 3.3.31–3.3.36 renderer/range-extremes.mjs, Toss style): the highest high and the lowest low among the bars
// on screen get a label "24,200원 (-4.75%, 26.11.30)": the price, how far the live price has moved from it, and when (the chart's zone,
// Asia/Seoul; daily and longer bars show the date only). The high's label sits above the wick tip with ↓ under it, the low's below with ↑
// over it, centred on the bar, plain coloured text. No room above (below): beside the tip. In the way of the indicator legend (top-left):
// moved sideways, with a thin line from the arrow. Zooming or scrolling finds them again. 설정 › 차트 › 화면 고점·저점 turns it off.
// Left out from the PC: the short-wick display option and the options level labels (the phone has neither). Kept clear of the
// price-scale button (선형 / 로그) instead, in place of the PC's options level labels.
const HIGH='#ef5350',LOW='#4c8dff';
function lowerBound(bars,t){let a=0,b=bars.length;while(a<b){const m=(a+b)>>1;if(bars[m].time<t)a=m+1;else b=m;}return a;}
// highest high and lowest low among bars with time in [t0, t1]; the earliest wins a tie
export function extremes(bars,t0,t1){
 let hi=-1,lo=-1;
 for(let i=lowerBound(bars,t0);i<bars.length&&bars[i].time<=t1;i++){const b=bars[i];
  if(Number.isFinite(b.high)&&(hi<0||b.high>bars[hi].high))hi=i;if(Number.isFinite(b.low)&&(lo<0||b.low<bars[lo].low))lo=i;}
 return hi<0||lo<0?null:{hi,lo};
}
// Korean stocks in whole won with commas, others with 2 decimals (4 under 1, 6 under 0.01)
export function priceText(price,korea=false){
 if(!Number.isFinite(price))return '';if(korea)return Math.round(price).toLocaleString('en-US');
 const a=Math.abs(price);return price.toFixed(a<0.01?6:a<1?4:2);
}
export function pctText(live,price){if(!(live>0)||!(price>0))return '';const p=(live/price-1)*100;return (p>0?'+':p<0?'-':'')+Math.abs(p).toFixed(2)+'%';}
const fmtCache=new Map();
export function timeText(sec,intraday,zone='Asia/Seoul'){
 const key=zone+'|'+intraday;let f=fmtCache.get(key);
 if(!f){f=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'2-digit',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});fmtCache.set(key,f);}
 const p=Object.fromEntries(f.formatToParts(new Date(sec*1000)).map(x=>[x.type,x.value]));
 return intraday?`${p.month}.${p.day} ${p.hour}:${p.minute}`:`${p.year}.${p.month}.${p.day}`;
}
export function labelText(price,live,sec,korea,intraday){return `${priceText(price,korea)}${korea?'원':''} (${pctText(live,price)}, ${timeText(sec,intraday)})`;}
class RangeExtremes{
 constructor(){this.s=null;this.host=null;this.shown=null;}
 attached(h){this.host=h;}detached(){this.host=null;}zOrder(){return 'top';}autoscaleInfo(){return null;}
 set(s){
  const sig=s?[s.bars.length,s.bars[0]?.time,s.bars.at(-1)?.time,s.bars.at(-1)?.high,s.bars.at(-1)?.low,s.bars.at(-1)?.close,s.intraday,s.legend?.w,s.legend?.h,s.bg,s.korea,JSON.stringify(s.avoid||[])].join('|'):'';
  if(sig===this.sig)return;this.sig=sig;this.s=s;this.host?.requestUpdate?.();
 }
 // a failure here must never take the price pane down with it
 draw(ctx,t){try{this.paint(ctx,t);}catch(e){this.shown=null;if(!this.warned){this.warned=true;console.warn('range extremes',e?.message);}}}
 paint(ctx,t){
  this.shown=null;const s=this.s,ts=t.timeScale,dl=t.dataLayer;if(!s||!ts||!dl||!s.bars.length)return;const n=dl.length;if(!(n>0))return;
  const r=ts.visibleRange(),i0=Math.max(0,Math.ceil(r.from)),i1=Math.min(n-1,Math.floor(r.to));if(i1<i0)return;
  const t0=dl.indexToTime(i0),t1=dl.indexToTime(i1);if(!Number.isFinite(t0)||!Number.isFinite(t1))return;
  const ex=extremes(s.bars,t0,t1);if(!ex)return;
  const live=s.bars.at(-1).close,d=t.dpr||1,W=t.plotWidth,H=t.plotHeight,L=s.legend,A=s.avoid||[];
  ctx.save();ctx.font=`500 ${11*d}px system-ui, sans-serif`;ctx.textAlign='left';
  const mark=(bar,price,up,color)=>{
   const x=ts.indexToX(dl.timeToIndexFloat(bar.time)),tip=t.priceScale.priceToY(price);
   if(!Number.isFinite(x)||!Number.isFinite(tip)||x<0||x>W||tip<0||tip>H)return null;
   const text=labelText(price,live,bar.time,s.korea,s.intraday);
   const w=ctx.measureText(text).width/d,LH=15,AH=12,GAP=2,box=(lx,cy)=>({x:lx-2,y:cy-LH/2,w:w+4,h:LH});
   const clampX=lx=>Math.max(4,Math.min(W-w-4,lx));
   const side=up?tip-GAP-AH-LH<2:tip+GAP+AH+LH>H-2;
   const ay=up?tip-GAP-AH/2:tip+GAP+AH/2,cy=side?Math.max(LH/2,Math.min(H-LH/2,tip)):up?tip-GAP-AH-LH/2:tip+GAP+AH+LH/2;
   let lx=side?(x+10+w<=W-4?x+10:x-10-w):clampX(x-w/2);
   // the indicator legend or the price-scale button in the way: move the label sideways past it, right first
   for(let k=0;k<3;k++){const rr=box(lx,cy),hit=[L&&{x:0,y:0,w:L.w,h:L.h},...A].find(b=>b&&rr.x<b.x+b.w&&rr.x+rr.w>b.x&&rr.y<b.y+b.h&&rr.y+rr.h>b.y);if(!hit)break;
    const right=hit.x+hit.w+4,left=hit.x-w-6;lx=right+w<=W-4?right:left>=4?left:lx;if(lx!==right&&lx!==left)break;}
   const rb=box(lx,cy);
   if(!side&&(rb.x>x||rb.x+rb.w<x)){const ex2=rb.x>x?rb.x:rb.x+rb.w,ey=up?ay-AH/2:ay+AH/2;ctx.strokeStyle=color;ctx.globalAlpha=0.6;ctx.lineWidth=d;ctx.beginPath();ctx.moveTo(x*d,ey*d);ctx.lineTo(ex2*d,cy*d);ctx.stroke();ctx.globalAlpha=1;}
   ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=3*d;ctx.strokeStyle=s.bg;ctx.fillStyle=color;
   if(!side){ctx.textAlign='center';ctx.font=`600 ${12*d}px system-ui, sans-serif`;ctx.strokeText(up?'↓':'↑',x*d,ay*d);ctx.fillText(up?'↓':'↑',x*d,ay*d);ctx.font=`500 ${11*d}px system-ui, sans-serif`;ctx.textAlign='left';}
   ctx.strokeText(text,lx*d,cy*d);ctx.fillText(text,lx*d,cy*d);
   return {price,text,x,tip,side,label:rb};
  };
  const hiBar=s.bars[ex.hi],loBar=s.bars[ex.lo];
  this.shown={high:mark(hiBar,hiBar.high,true,HIGH),low:mark(loBar,loBar.low,false,LOW),legend:L,W,H};
  ctx.restore();
 }
}
// where the engine painted the legend in the price pane's top-left (css px); without that geometry, a rough guess
function legendBox(chart){
 try{let w=0,h=0;const add=b=>{const bw=b?.w??b?.width,bh=b?.h??b?.height;if(bw>0&&bh>0){w=Math.max(w,b.x+bw);h=Math.max(h,b.y+bh);}};
  for(const e of chart._legends||[])if(e.paneIndex===0&&!e.legend?._suppressed)add(e.legend?._box);
  add(chart._legendStack?._indicatorLegendToggle?._bounds);
  if(w>0)return {w:w+4,h:h+4};
  const ind=(chart.indicators?.()||[]).filter(st=>!st.paneIndex).length;if(!ind)return null;
  const rows=chart._indicatorLegendCollapsed?1:2+ind;return {w:240,h:6+rows*24};
 }catch{return null;}
}
// the outline behind the text, in the chart's background colour, so candles under it do not cut through the text
function backdrop(chart){
 let bg;try{const th=chart.theme?.();bg=th?.background??th?.backgroundColor;}catch{/* default */}
 const m=/^#([0-9a-f]{6})$/i.exec(String(bg||''));if(!m)return 'rgba(16,16,16,0.72)';
 const n=parseInt(m[1],16);return `rgba(${n>>16},${(n>>8)&255},${n&255},0.72)`;
}
// get() -> {chart, bars, korea, intraday, on}
export function initRangeExtremes(get){
 let prim=null,owner=null,order='';
 const tick=()=>{
  if(document.hidden)return;let g;try{g=get();}catch{return;}
  const chart=g?.chart;if(!chart?.addPrimitive)return;
  if(owner!==chart){prim=null;owner=chart;order='';}
  const bars=g.on?g.bars||[]:[];
  if(!bars.length){prim?.set(null);return;}
  if(!prim){prim=new RangeExtremes();chart.addPrimitive(prim);}
  // the legend rows are 'top' primitives too and paint in the order they were added: re-add after an indicator change to paint last
  let o='';try{o=(chart._legends||[]).length+'|'+(chart.indicators?.()||[]).length;}catch{/* keep */}
  if(o&&order!==o){if(order){try{chart.removePrimitive(prim);chart.addPrimitive(prim);}catch{/* stays */}}order=o;}
  prim.set({bars,avoid:g.avoid||[],korea:!!g.korea,intraday:!!g.intraday,legend:legendBox(chart),bg:backdrop(chart)});
 };
 setInterval(tick,1000);tick();
 window.rangeExtremes={tick,diag:()=>prim?.shown||null};
 return tick;
}
