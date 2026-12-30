// Paints what a script indicator emits besides plain lines (see renderer/script-runner.html):
// boxes, line segments, markers, labels, bar colours, background bands, fills between plots and per-bar coloured lines.
// One canvas per chart is laid over the price pane; it follows pan / zoom through the chart's own time/price coordinates.
import {scriptObjectStore} from './script-js.mjs';
import {selectDrawables,selectPaneDrawables,fillShapes,gradShapes,lineRuns,areaShapes,isAreaStyle,barTint,boxTextFits} from './script-geometry.mjs';
const SIZES={tiny:4,small:5,normal:7,large:10,huge:14};   // tiny shapes (3 px radius) were too small to see next to the candles
const DASH={solid:[],dashed:[6,4],dotted:[2,3]};
const rgba=(hex,a)=>{const n=parseInt((hex||'#888888').slice(1),16);return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+(a===undefined?1:a)+')';};
// Labels (up / down bubbles) keep the plain TradingView pointer right at their bar: they stay put when the chart is moved, and may overlap.
// The callout layout (bubbles pushed off the candles with long tails, re-placed while panning) is off unless localStorage 'penny.calloutLabels' = '1'.
const CALLOUT_LAYOUT=(()=>{try{return localStorage.getItem('penny.calloutLabels')==='1';}catch{return false;}})();
const canvases=new WeakMap(),paneCanvases=new WeakMap();
document.addEventListener('penny:canvas-restored',e=>{const st=canvases.get(e.detail);if(st)st.sig='';for(const layer of paneCanvases.get(e.detail)?.values()||[])layer.sig='';});
const cells=()=>window.grid?.cells?.()||[];
const widgetOf=c=>{const w=c?.widget;return w&&!w.isDestroyed?w:null;};
const paneOf=w=>[...(w.root.querySelector('.oac-chart')?.children||[])].find(e=>{const r=e.getBoundingClientRect();return r.width>100&&r.height>100;})||null;
const barsOf=w=>w.series.getData().map(b=>({time:b.time,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume}));
// indicators of a chart that emit objects
// objects (boxes, lines, labels, markers, tables ...) are painted over the price pane: only for on-chart scripts, or pane scripts that ask for force_overlay
const asksOverlay=m=>!!(m.forceOverlay||(m.plots||[]).some(p=>p.forceOverlay));
export const objectStudies=w=>{try{return w.chart.indicators().filter(i=>{const s=scriptObjectStore(i.indicatorId);return s&&s.meta.usesObjects&&(s.meta.placement==='onchart'||asksOverlay(s.meta))&&i.visible();});}catch{return [];}};
// pane scripts (overlay = false) that draw boxes / lines / labels / tables: those are painted over the script's OWN pane, on that pane's price scale
export const paneStudies=w=>{try{return w.chart.indicators().filter(i=>{const s=scriptObjectStore(i.indicatorId);return s&&s.meta.usesObjects&&s.meta.placement==='pane'&&i.visible()&&Number.isInteger(i.paneIndex);});}catch{return [];}};
// the vertical gradient of a gradient fill (top_color at y0 down to bottom_color at y1); a flat colour when both ends are on one pixel row
const gradStyle=(ctx,gr)=>{if(Math.abs(gr.y1-gr.y0)<0.5)return gr.c0;const q=ctx.createLinearGradient(0,gr.y0,0,gr.y1);q.addColorStop(0,gr.c0);q.addColorStop(1,gr.c1);return q;};
// fills between plots and background bands are painted BELOW the candles: an engine primitive with zOrder 'bottom' (like the watermark layer)
class UnderLayer{
 constructor(){this.ops=[];this.host=null;}
 zOrder(){return 'bottom';}attached(h){this.host=h;}detached(){this.host=null;}autoscaleInfo(){return null;}hitTest(){return null;}
 set(ops){this.ops=ops;this.host?.requestUpdate?.();}
 draw(ctx,t){
  if(!this.ops.length)return;const dpr=t.dpr,W=t.plotWidth*dpr,H=t.plotHeight*dpr;if(!(W>0&&H>0))return;
  ctx.save();ctx.beginPath();ctx.rect(0,0,W,H);ctx.clip();ctx.scale(dpr,dpr);
  for(const o of this.ops){ctx.fillStyle=o.g?gradStyle(ctx,o.g):o.c;if(o.r){ctx.fillRect(o.r[0],o.r[1],o.r[2],o.r[3]);continue;}ctx.beginPath();o.p.forEach((q,k)=>k?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.closePath();ctx.fill();}
  ctx.restore();
 }
}
const unders=new WeakMap();
// the same fill / band an UnderLayer paints, painted at once on a pane's own canvas (pane scripts have no layer below their series)
function paintOp(g,o){g.fillStyle=o.g?gradStyle(g,o.g):o.c;if(o.r){g.fillRect(o.r[0],o.r[1],o.r[2],o.r[3]);return;}g.beginPath();o.p.forEach((q,k)=>k?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.closePath();g.fill();}
function underOf(w){
 let u=unders.get(w.chart);if(u)return u;
 const host=w.chart.tradeHost?.();if(!host)return null;
 u=new UnderLayer();host.addPrimitive(u);unders.set(w.chart,u);return u;
}
function layerOf(w){
 let st=canvases.get(w);if(st?.canvas.isConnected)return st;
 const stage=w.root.querySelector('.oac-stage');if(!stage)return null;
 const canvas=document.createElement('canvas');canvas.className='penny-obj-layer';stage.append(canvas);
 st={canvas,sig:''};canvases.set(w,st);return st;
}
const clearCanvas=st=>{const cv=st.canvas;cv.getContext('2d').clearRect(0,0,cv.width,cv.height);st.sig='';st.hits=[];};

function drawMarker(g,x,y,m){
 const r=SIZES[m.size]||5;g.fillStyle=g.strokeStyle=rgba(m.color,m.alpha);g.lineWidth=1.6;
 switch(m.shape){
  case 'circle':g.beginPath();g.arc(x,y,r*.7,0,Math.PI*2);g.fill();break;
  case 'square':g.fillRect(x-r*.7,y-r*.7,r*1.4,r*1.4);break;
  case 'diamond':g.beginPath();g.moveTo(x,y-r);g.lineTo(x+r,y);g.lineTo(x,y+r);g.lineTo(x-r,y);g.closePath();g.fill();break;
  case 'triangleup':g.beginPath();g.moveTo(x,y-r);g.lineTo(x+r,y+r*.8);g.lineTo(x-r,y+r*.8);g.closePath();g.fill();break;
  case 'triangledown':g.beginPath();g.moveTo(x,y+r);g.lineTo(x+r,y-r*.8);g.lineTo(x-r,y-r*.8);g.closePath();g.fill();break;
  case 'arrowup':g.beginPath();g.moveTo(x,y-r);g.lineTo(x+r*.9,y);g.lineTo(x+r*.35,y);g.lineTo(x+r*.35,y+r);g.lineTo(x-r*.35,y+r);g.lineTo(x-r*.35,y);g.lineTo(x-r*.9,y);g.closePath();g.fill();break;
  case 'arrowdown':g.beginPath();g.moveTo(x,y+r);g.lineTo(x+r*.9,y);g.lineTo(x+r*.35,y);g.lineTo(x+r*.35,y-r);g.lineTo(x-r*.35,y-r);g.lineTo(x-r*.35,y);g.lineTo(x-r*.9,y);g.closePath();g.fill();break;
  case 'cross':g.beginPath();g.moveTo(x-r,y);g.lineTo(x+r,y);g.moveTo(x,y-r);g.lineTo(x,y+r);g.stroke();break;
  case 'xcross':g.beginPath();g.moveTo(x-r,y-r);g.lineTo(x+r,y+r);g.moveTo(x+r,y-r);g.lineTo(x-r,y+r);g.stroke();break;
  case 'flag':g.beginPath();g.moveTo(x,y+r);g.lineTo(x,y-r);g.stroke();g.beginPath();g.moveTo(x,y-r);g.lineTo(x+r*1.4,y-r*.4);g.lineTo(x,y+r*.2);g.closePath();g.fill();break;
  case 'labelup':case 'labeldown':{const t=m.text||'',w=Math.max(r*2,t.length*6+8);g.beginPath();g.roundRect(x-w/2,y-r-2,w,r*2+4,3);g.fill();g.fillStyle=rgba(m.textColor||'#ffffff',1);g.font='11px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(t,x,y);return;}
  case 'char':g.font=Math.round(r*2.6+4)+'px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(m.char||'●',x,y);break;
 }
 if(m.text&&m.shape!=='labelup'&&m.shape!=='labeldown'){g.fillStyle=rgba(m.textColor||m.color,1);g.font='10px sans-serif';g.textAlign='center';g.textBaseline=m.position==='below'?'top':'bottom';g.fillText(m.text,x,m.position==='below'?y+r+2:y-r-2);}
}
const LABEL_SHAPES=new Set(['circle','square','diamond','cross','xcross','triangleup','triangledown','arrowup','arrowdown','flag']);
// label_up / label_down on the price chart: the bubble is lifted clear of the candles and of the bubbles placed before it,
// and joined to its point (the wick tip) by a long, slightly slanted tail. hit(x0, y0, x1, y1, tail) tells whether a rect is taken.
// candidates are tried shortest first (a sideways shift costs more than height, so the tail stays only slightly slanted);
// tails = the tails already drawn [x1, y1, x2, y2]: a new tail does not cross them and a new bubble does not cover them
const CALLOUT_DX=[12,-12,24,-24,0,40,-40,60,-60,85,-85,115,-115,150,-150,190,-190];
const CALLOUT_TRIES=[];for(let gap=20;gap<=600;gap+=6)for(const dx of CALLOUT_DX)CALLOUT_TRIES.push([gap,dx,gap+Math.abs(dx)*1.6]);
CALLOUT_TRIES.sort((a,b)=>a[2]-b[2]);
const segX=(a,b,c,d)=>{const o=(p,q,r)=>Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));return o(a,b,c)*o(a,b,d)<0&&o(c,d,a)*o(c,d,b)<0;};
const segRect=(a,b,r)=>{const ns=Math.max(8,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/3));for(let k=0;k<=ns;k++){const f=k/ns,px=a[0]+(b[0]-a[0])*f,py=a[1]+(b[1]-a[1])*f;if(px>r[0]&&px<r[2]&&py>r[1]&&py<r[3])return true;}return false;};
// first within a short reach keeping clear of the other tails; then (crowded spot) a tail may cross another one rather than run across the chart;
// then (a point in a pocket of lower lows / higher highs) the tail may run over candles; last, the bubble may cover another label's point.
// hit(mode) gives the obstacle test of a pass: 0 = all, 1 = tails pass over candles, 2 = as 1 and the reserved points are ignored
// the result keeps the pass (mode) and the offset (gap, dx) it was found with, so the next frame can try the same spot first
const CALLOUT_PASSES=[[0,true,130],[0,false,600],[1,false,600],[2,false,600]];
function calloutBox(x,y,bw,bh,dir,W,H,hit,tails){
 for(const [mode,useTails,reach] of CALLOUT_PASSES){const c=calloutTry(x,y,bw,bh,dir,W,H,hit(mode),useTails?tails:[],reach);if(c){c.mode=mode;return c;}}
 return null;
}
function calloutTry(x,y,bw,bh,dir,W,H,hit,tails,reach){
 for(const [gap,dx] of CALLOUT_TRIES){if(gap>reach)continue;const c=calloutAt(x,y,bw,bh,dir,W,H,hit,tails,gap,dx);if(c)return c;}
 return null;
}
function calloutAt(x,y,bw,bh,dir,W,H,hit,tails,gap,dx){
 const cx=Math.min(W-bw/2-2,Math.max(bw/2+2,x+dx)),bx=cx-bw/2,by=dir<0?y-gap-bh:y+gap;
 if(by<2||by+bh>H-2)return null;
 const R=[bx-2,by-2,bx+bw+2,by+bh+2];if(hit(R[0],R[1],R[2],R[3],false))return null;
 const tx=cx+(x-cx)*.35,ty=dir<0?by+bh:by;   // the tail leaves the bubble between its centre and the point
 const ns=Math.max(10,Math.ceil(Math.hypot(x-tx,y-ty)/3));   // every ~3 px, up to 2 px short of the point
 for(let k=1;k<ns;k++){const f=k/ns,px=tx+(x-tx)*f,py=ty+(y-ty)*f;if(Math.hypot(x-px,y-py)<2)break;if(hit(px-.5,py-.5,px+.5,py+.5,true))return null;}
 for(const t of tails)if(segX([tx,ty],[x,y],[t[0],t[1]],[t[2],t[3]])||segRect([t[0],t[1]],[t[2],t[3]],R))return null;
 return {bx,by,tx,ty,gap,dx};
}
// when the old spot is taken: the free spot closest to it (a small step instead of a jump), or null
function calloutNear(x,y,bw,bh,dir,W,H,hit,tails,m){
 const near=CALLOUT_TRIES.filter(([gap,dx])=>Math.abs(gap-m.gap)<=48&&Math.abs(dx-m.dx)<=60).sort((a,b)=>Math.abs(a[0]-m.gap)+Math.abs(a[1]-m.dx)*1.6-Math.abs(b[0]-m.gap)-Math.abs(b[1]-m.dx)*1.6);
 for(const [gap,dx] of near){const c=calloutAt(x,y,bw,bh,dir,W,H,hit,tails,gap,dx);if(c)return c;}
 return null;
}
const calloutCost=c=>c.gap+Math.abs(c.dx)*1.6;
// the bubble size of a label (same metrics as drawLabel)
function labelSize(g,l){
 const pad=4,fs={tiny:9,small:11,normal:13,large:16,huge:20}[l.size]||11;g.font=fs+'px sans-serif';
 const lines=String(l.text).split(String.fromCharCode(10)),lh=fs+2;
 return [Math.max(0,...lines.map(s=>g.measureText(s).width))+pad*2,lines.length*lh+pad*2-2];
}
// returns the label's bounding rect [x0, y0, x1, y1] on the canvas (hit area of its tooltip)
// place(bw, bh, dir): optional callout layout for the up / down box styles (null = the plain TradingView pointer)
function drawLabel(g,x,y,l,W,place){
 const pad=4,fs={tiny:9,small:11,normal:13,large:16,huge:20}[l.size]||11;g.font=fs+'px sans-serif';
 const lines=String(l.text).split(String.fromCharCode(10)),lh=fs+2,tw=Math.max(0,...lines.map(s=>g.measureText(s).width)),bw=tw+pad*2,bh=lines.length*lh+pad*2-2,st=l.style||'down';
 const text=(cx,cy,outline)=>{g.textAlign='center';g.textBaseline='middle';lines.forEach((ln,k)=>{const ty=cy-lh*(lines.length-1)/2+k*lh;if(outline){g.lineWidth=3;g.strokeStyle='rgba(0,0,0,.85)';g.strokeText(ln,cx,ty);}g.fillStyle=rgba(l.textColor,1);g.fillText(ln,cx,ty);});};
 if(st==='none'||st==='text_outline'){text(x,y,st==='text_outline');return [x-bw/2,y-bh/2,x+bw/2,y+bh/2];}
 if(LABEL_SHAPES.has(st)){drawMarker(g,x,y,{shape:st,color:l.color||l.textColor,alpha:l.alpha,size:l.size==='tiny'?'tiny':l.size==='large'?'large':l.size==='huge'?'huge':'small'});if(l.text){g.fillStyle=rgba(l.textColor,1);text(x,y-fs-6,false);}const r=Math.max(SIZES[l.size]||5,6);return l.text?[Math.min(x-r,x-bw/2),y-fs-6-bh/2,Math.max(x+r,x+bw/2),y+r]:[x-r,y-r,x+r,y+r];}
 // box position and pointer side (the label_left style has its pointer on the LEFT, so the box sits to the right of the point)
 let bx=x-bw/2,by=y-bh-7,ptr='down';
 if(st==='up'){by=y+7;ptr='up';}
 else if(st==='left'){bx=x+7;by=y-bh/2;ptr='left';}
 else if(st==='right'){bx=x-bw-7;by=y-bh/2;ptr='right';}
 else if(st==='center'){by=y-bh/2;ptr=null;}
 else if(st==='lower_left'){bx=x;by=y-bh;ptr='lower_left';}
 else if(st==='lower_right'){bx=x-bw;by=y-bh;ptr='lower_right';}
 else if(st==='upper_left'){bx=x;by=y;ptr='upper_left';}
 else if(st==='upper_right'){bx=x-bw;by=y;ptr='upper_right';}
 const co=(st==='down'||st==='up')&&place?place(bw,bh,st==='down'?-1:1):null;
 if(co){
  bx=co.bx;by=co.by;const dir=st==='down'?-1:1,ty=co.ty-dir,hw=Math.max(2,Math.min(5,bw/2-4)),len=Math.hypot(x-co.tx,y-ty)||1;
  // a curved, tapering tail: both edges bow the same way (control points pushed sideways off the straight line)
  const bend=Math.min(6,len*.12)*(x>=co.tx?1:-1),mx=(co.tx+x)/2+(-(y-ty)/len)*bend,my=(ty+y)/2+((x-co.tx)/len)*bend;
  if(l.color&&l.alpha>0){
   g.fillStyle=rgba(l.color,l.alpha);g.beginPath();g.roundRect(bx,by,bw,bh,3);
   // same winding as the box, so the semi-transparent union is filled once
   const a=dir<0?co.tx+hw:co.tx-hw,b=dir<0?co.tx-hw:co.tx+hw;g.moveTo(a,ty);g.quadraticCurveTo(mx+(a-co.tx)*.4,my,x,y);g.quadraticCurveTo(mx+(b-co.tx)*.4,my,b,ty);g.closePath();g.fill();
  }else{g.strokeStyle=rgba(l.textColor,.6);g.lineWidth=1;g.beginPath();g.moveTo(co.tx,ty);g.quadraticCurveTo(mx,my,x,y);g.stroke();}
  text(bx+bw/2,by+bh/2,false);
  return [bx,by,bx+bw,by+bh];
 }
 if(l.color&&l.alpha>0){
  g.fillStyle=rgba(l.color,l.alpha);g.beginPath();g.roundRect(bx,by,bw,bh,3);g.fill();
  g.beginPath();
  if(ptr==='down'){g.moveTo(x-4,by+bh);g.lineTo(x+4,by+bh);g.lineTo(x,y);}
  else if(ptr==='up'){g.moveTo(x-4,by);g.lineTo(x+4,by);g.lineTo(x,y);}
  else if(ptr==='left'){g.moveTo(bx,y-4);g.lineTo(bx,y+4);g.lineTo(x,y);}
  else if(ptr==='right'){g.moveTo(bx+bw,y-4);g.lineTo(bx+bw,y+4);g.lineTo(x,y);}
  else if(ptr==='lower_left'){g.moveTo(bx,by+bh-5);g.lineTo(bx+5,by+bh);g.lineTo(x,y);}
  else if(ptr==='lower_right'){g.moveTo(bx+bw,by+bh-5);g.lineTo(bx+bw-5,by+bh);g.lineTo(x,y);}
  else if(ptr==='upper_left'){g.moveTo(bx,by+5);g.lineTo(bx+5,by);g.lineTo(x,y);}
  else if(ptr==='upper_right'){g.moveTo(bx+bw,by+5);g.lineTo(bx+bw-5,by);g.lineTo(x,y);}
  g.closePath();g.fill();
 }
 text(bx+bw/2,by+bh/2,false);
 return [Math.min(bx,x),Math.min(by,y),Math.max(bx+bw,x),Math.max(by+bh,y)];
}

// Pine tables: laid out by column width / row height (auto from the text) and pinned to a corner / edge of the price pane
const TSIZE={tiny:9,small:11,normal:13,large:16,huge:20};
const TPAD=5,TMARGIN=8;
function drawTable(g,t,W,H){
 const cols=t.columns,rows=t.rows,cells=t.cells.filter(c=>c.col<cols&&c.row<rows);
 const cw=new Array(cols).fill(0),rh=new Array(rows).fill(0);
 for(const c of cells){
  const fs=TSIZE[c.size]||13;g.font=fs+'px sans-serif';
  const tw=c.text?Math.max(...String(c.text).split(String.fromCharCode(10)).map(x=>g.measureText(x).width)):0,lines=c.text?String(c.text).split(String.fromCharCode(10)).length:1;
  const w=c.width>0?W*c.width/100:tw+TPAD*2,h=c.height>0?H*c.height/100:lines*(fs+3)+TPAD*2;
  if(c.colspan===1)cw[c.col]=Math.max(cw[c.col],w);
  if(c.rowspan===1)rh[c.row]=Math.max(rh[c.row],h);
 }
 for(const c of cells){ // merged cells: stretch the last column / row when the sum is too small
  if(c.colspan>1){const have=cw.slice(c.col,c.col+c.colspan).reduce((a,b)=>a+b,0),fs=TSIZE[c.size]||13;g.font=fs+'px sans-serif';const need=(c.text?g.measureText(c.text).width:0)+TPAD*2;if(need>have)cw[Math.min(cols-1,c.col+c.colspan-1)]+=need-have;}
 }
 // columns / rows that no cell covers take no space (TradingView collapses them): table.new(..., 100, 100) with six filled cells is a small box, not a 100x100 grid
 const colUsed=new Array(cols).fill(false),rowUsed=new Array(rows).fill(false);
 for(const c of cells){for(let i=c.col;i<Math.min(cols,c.col+c.colspan);i++)colUsed[i]=true;for(let i=c.row;i<Math.min(rows,c.row+c.rowspan);i++)rowUsed[i]=true;}
 for(let i=0;i<cols;i++)if(!cw[i])cw[i]=colUsed[i]?TPAD*2:0;
 for(let i=0;i<rows;i++)if(!rh[i])rh[i]=rowUsed[i]?(TSIZE.normal+3)+TPAD*2:0;
 const tw=cw.reduce((a,b)=>a+b,0),th=rh.reduce((a,b)=>a+b,0);
 const pos=t.position||'top_right';
 const x0=/left/.test(pos)?TMARGIN:/right/.test(pos)?W-tw-TMARGIN-60:(W-tw)/2;
 const y0=/top/.test(pos)?TMARGIN+34:/bottom/.test(pos)?H-th-TMARGIN-28:(H-th)/2;
 const xs=[x0],ys=[y0];for(let i=0;i<cols;i++)xs.push(xs[i]+cw[i]);for(let i=0;i<rows;i++)ys.push(ys[i]+rh[i]);
 if(t.bgColor&&t.bgAlpha>0){g.fillStyle=rgba(t.bgColor,t.bgAlpha);g.fillRect(x0,y0,tw,th);}
 for(const c of cells){
  const x=xs[c.col],y=ys[c.row],w=xs[Math.min(cols,c.col+c.colspan)]-x,h=ys[Math.min(rows,c.row+c.rowspan)]-y;
  if(c.bgColor&&c.bgAlpha>0){g.fillStyle=rgba(c.bgColor,c.bgAlpha);g.fillRect(x,y,w,h);}
  if(t.borderColor&&t.borderWidth>0){g.strokeStyle=rgba(t.borderColor,t.borderAlpha);g.lineWidth=t.borderWidth;g.strokeRect(x+.5,y+.5,w,h);}
  if(c.text){
   const fs=TSIZE[c.size]||13;g.font=fs+'px sans-serif';g.fillStyle=rgba(c.textColor||'#d1d4dc',1);g.textBaseline='middle';
   const lines=String(c.text).split(String.fromCharCode(10)),lh=fs+3,top=c.valign==='top'?y+TPAD+lh/2:c.valign==='bottom'?y+h-TPAD-lh*(lines.length-.5):y+h/2-lh*(lines.length-1)/2;
   lines.forEach((ln,k)=>{g.textAlign=c.halign==='left'?'left':c.halign==='right'?'right':'center';g.fillText(ln,c.halign==='left'?x+TPAD:c.halign==='right'?x+w-TPAD:x+w/2,top+k*lh);});
  }
 }
 if(t.frameColor&&t.frameWidth>0){g.strokeStyle=rgba(t.frameColor,t.frameAlpha);g.lineWidth=t.frameWidth;g.strokeRect(x0+.5,y0+.5,tw,th);}
}

function paneLayer(w,id){
 let m=paneCanvases.get(w);if(!m){m=new Map();paneCanvases.set(w,m);}
 let st=m.get(id);if(st?.canvas.isConnected)return st;
 const stage=w.root.querySelector('.oac-stage');if(!stage)return null;
 const canvas=document.createElement('canvas');canvas.className='penny-obj-layer';stage.append(canvas);
 st={canvas,sig:'',token:'penny-obj:'+id,scale:null};m.set(id,st);return st;
}
function dropPaneLayer(w,id){const m=paneCanvases.get(w),st=m&&m.get(id);if(!st)return;try{st.scale&&st.scale.clearOwnedFixedRange(st.token);}catch{}st.canvas.remove();m.delete(id);}
// the price range a pane script's objects need (its own plots included), so they are inside the pane's scale
function objectRange(o,plots){
 let lo=Infinity,hi=-Infinity;const add=v=>{if(typeof v==='number'&&Number.isFinite(v)){if(v<lo)lo=v;if(v>hi)hi=v;}};
 for(const b of o.boxes||[])if(!b.fo){add(b.top);add(b.bottom);}
 for(const l of o.lines||[])if(!l.fo){add(l.y1);add(l.y2);}
 for(const l of o.labels||[])if(!l.fo&&(l.yloc==='price'||l.yloc===undefined))add(l.y);
 for(const cs of o.candles||[])if(!cs.fo)for(const k of ['high','low'])for(const v of cs[k]||[])add(v);
 if(!(hi>=lo))return null;
 for(const p of plots||[])if(!p.forceOverlay)for(const v of p.values||[])add(v);
 const pad=(hi-lo||Math.abs(hi)||1)*.08;return {min:lo-pad,max:hi+pad};
}

// indicator(..., scale = scale.none): the drawings sit on their own scale that fits them into the pane (not on the price scale, so a 0..1 spider chart or a cone built from tick sizes is fully visible)
function noneRange(o){
 let lo=Infinity,hi=-Infinity;const add=v=>{if(typeof v==='number'&&Number.isFinite(v)){if(v<lo)lo=v;if(v>hi)hi=v;}};
 for(const b of o.boxes||[]){add(b.top);add(b.bottom);}
 for(const l of o.lines||[]){add(l.y1);add(l.y2);}
 for(const l of o.labels||[])if(l.yloc==='price'||l.yloc===undefined)add(l.y);
 for(const p of o.polys||[])for(const q of p.pts||p.points||[])add(q.y);
 return hi>lo?{lo,hi}:null;
}
function draw(w,st,studies,tgt){
 tgt=tgt||{};const onPane=!!tgt.ind,pane=onPane?tgt.pane:paneOf(w),stage=st.canvas.parentElement;if(!pane||!stage)return;
 const data=w.series.getData();if(data.length<2){clearCanvas(st);if(!onPane)unders.get(w.chart)?.set([]);return;}
 const bars=barsOf(w),n=bars.length,last=bars[n-1],chart=w.chart,pr=pane.getBoundingClientRect(),sr=stage.getBoundingClientRect(),dpr=window.devicePixelRatio||1,W=Math.round(pr.width),H=Math.round(pr.height);
 // result of each study (null while the sandbox is still computing)
 const parts=studies.map(s=>{const store=scriptObjectStore(s.indicatorId);const r=store.get(bars,s.settings());return r?{study:s,r,placement:store.meta.placement,scaleNone:!!store.meta.scaleNone&&store.meta.placement==='onchart'}:null;}).filter(Boolean);
 const vr=chart.getVisibleLogicalRange?.();
 let offY=0,pi;
 if(onPane){
  pi=tgt.ind.paneIndex;const p0=chart.panes?.()[0]?.element;offY=p0?pr.top-p0.getBoundingClientRect().top:0;
  // make the pane's scale cover the objects (a script with no plot has an empty 0..1 scale)
  const rg=parts[0]?objectRange(parts[0].r.objects||{},parts[0].r.plots):null,pn=chart.panes()[pi],sc=pn&&(pn._rightScale||pn.scaleOf?.('right'));
  if(rg&&sc&&typeof sc.setOwnedFixedRange==='function'){st.scale=sc;const cur=typeof sc.fixedRange==='function'?sc.fixedRange():sc.fixedRange;if(!cur||Math.abs(cur.min-rg.min)>1e-9||Math.abs(cur.max-rg.max)>1e-9)try{sc.setOwnedFixedRange(st.token,rg);}catch{}}
 }
 const toY=p=>chart.priceToCoordinate(p,pi);
 const sig=[W,H,Math.round(offY),Math.round(pr.left-sr.left),Math.round(pr.top-sr.top),vr?.from?.toFixed(3),vr?.to?.toFixed(3),toY(last.close)?.toFixed(1),toY(bars[Math.max(0,n-30)].high)?.toFixed(1),onPane?toY(0)?.toFixed(1)+','+toY(1)?.toFixed(1):'',n,last.time,last.close,parts.map(p=>p.study.id+':'+(p.r.objects?Object.values(p.r.objects).length:0)+':'+p.r.plots.length+':'+(p.r.ver||0)).join(',')].join('|');
 if(sig===st.sig)return;st.sig=sig;st.hits=[];
 const cv=st.canvas;Object.assign(cv.style,{left:(pr.left-sr.left)+'px',top:(pr.top-sr.top)+'px',width:W+'px',height:H+'px'});
 if(cv.width!==W*dpr||cv.height!==H*dpr){cv.width=W*dpr;cv.height=H*dpr;}
 const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
 const dt=n>1?bars[n-1].time-bars[n-2].time:60,timeOf=idx=>idx>=n?bars[n-1].time+(idx-n+1)*dt:idx<0?bars[0].time+idx*dt:bars[Math.floor(idx)].time+(idx-Math.floor(idx))*dt;
 const X=(v,xloc)=>v===null||v===undefined||Number.isNaN(v)?NaN:chart.timeToCoordinate(xloc==='time'?v:timeOf(v)),Y0=p=>p===null||p===undefined||Number.isNaN(p)?NaN:toY(p)-offY,finite=(...v)=>v.every(Number.isFinite);
 let Y=Y0;
 const from=Math.max(0,Math.floor(vr?.from??0)-2),to=Math.min(n,Math.ceil(vr?.to??n)+2);
 const under=[];
 // obstacles of the label callouts: the visible candles (wick to wick), the bubbles already placed in this frame
 // and a short reserved stretch next to every callout's point (so no bubble sits on a point another tail has to reach)
 const placed=[],tails=[],anchors=[];let cxs=null,cstep=1,chalf=2;
 const takenAt=(x0,y0,x1,y1,skip,mode)=>{
  const skipX=skip?skip[0]:null;
  for(const p of placed)if(x0<p[2]&&x1>p[0]&&y0<p[3]&&y1>p[1])return true;
  if(mode<2)for(const a of anchors)if(!(skip&&a[4]===skip[0]&&a[5]===skip[1])&&x0<a[2]&&x1>a[0]&&y0<a[3]&&y1>a[1])return true;
  if(!cxs){cxs=[];cstep=Math.abs(X(from+1)-X(from))||1;chalf=Math.max(1.5,cstep*.36)+1;for(let i=from;i<to;i++){const xi=X(i),yh=Y0(bars[i].high),yl=Y0(bars[i].low);cxs.push(finite(xi,yh,yl)?[xi,yh-1,yl+1]:null);}}
  const x00=cxs[0]?.[0];if(x00===undefined||(skip&&mode>0))return false;
  const k0=Math.max(0,Math.floor((x0-chalf-x00)/cstep)-1),k1=Math.min(cxs.length-1,Math.ceil((x1+chalf-x00)/cstep)+1);
  for(let k=k0;k<=k1;k++){const c=cxs[k];if(!c||(skipX!==null&&Math.abs(c[0]-skipX)<chalf))continue;if(x0<c[0]+chalf&&x1>c[0]-chalf&&y0<c[2]&&y1>c[1])return true;}   // (a tail may end on its own bar's wick)
  return false;
 };
 for(const {study,r,placement,scaleNone} of parts){
  {const nr=scaleNone?noneRange(r.objects||{}):null;if(nr){const pad=H*.06,span=H-2*pad;Y=p=>p===null||p===undefined||Number.isNaN(p)?NaN:pad+(1-(p-nr.lo)/(nr.hi-nr.lo))*span;}else Y=Y0;}
  const o=r.objects||{},pick=a=>(a||[]).filter(x=>onPane?!x.fo:placement==='pane'?x.fo:true),D=onPane?selectPaneDrawables(o,r.plots):selectDrawables(placement,o,r.plots);g.save();try{g.beginPath();g.rect(0,0,W,H);g.clip();
  // an on-chart script's bands and fills go below the candles (UnderLayer); a pane script's are painted first on its own pane canvas
  const sink=onPane?op=>paintOp(g,op):op=>under.push(op);
  // background bands
  if(D.bgcolor){const bw=Math.max(1,Math.abs(X(1)-X(0)));for(let i=from;i<to;i++){const c=D.bgcolor.colors[i];if(!c)continue;const x=X(i);if(!Number.isFinite(x))continue;sink({r:[x-bw/2,0,bw,H],c:rgba(c,D.bgcolor.alphas?D.bgcolor.alphas[i]:.2)});}}
  // fills between two plots (on the script's own scale: a pane script's fills are painted on its pane, an on-chart script's below the candles; force_overlay fills of a pane script go to the price chart)
  for(const f of D.fills){const a=r.plots[f.a],b=r.plots[f.b];if(!a||!b)continue;
   if(f.grad){for(const s of gradShapes(f,a,b,from,to,X,Y)){const q=s.q;sink({p:[[q[0],q[1]],[q[2],q[3]],[q[4],q[5]],[q[6],q[7]]],g:{y0:s.y0,y1:s.y1,c0:s.c0,c1:s.c1}});}continue;}
   for(const s of fillShapes(f,a,b,from,to,X,Y)){
    let p;
    if(s.kind==='quad'){const q=s.q;p=[[q[0],q[1]],[q[2],q[3]],[q[4],q[5]],[q[6],q[7]]];}   // one trapezoid per bar pair, painted in the colour of the right-hand bar
    else{p=s.pts.map(v=>[v.x,v.ya]);for(let k=s.pts.length-1;k>=0;k--)p.push([s.pts[k].x,s.pts[k].yb]);}
    sink({p,c:rgba(s.color,s.alpha)});}}
  // plot.style_area: the area between the line and the base value 0 (the outline is drawn with the other overlay plots below)
  for(const p of D.plots)if(isAreaStyle(p.style)){const by=Y(0);
   for(const s of areaShapes(p,from,to,X,Y,by)){const q=s.q;sink({p:[[q[0],q[1]],[q[2],q[3]],[q[4],q[5]],[q[6],q[7]]],c:p.colors?s.color:rgba(s.color,s.alpha)});}}
  // boxes
  for(const b of pick(o.boxes)){
   let x1=X(b.left,b.xloc),x2=X(b.right,b.xloc),y1=Y(b.top),y2=Y(b.bottom);
   if(b.vband){y1=0;y2=H;}   // linefill between two vertical lines that extend both ways: a band over the whole pane height
   // box.new(..., extend = extend.right / left / both): the box runs on to the edge of the pane (a zero-width box with extend.right is a band from its start to the right edge)
   if(finite(x1,x2)&&b.extend&&b.extend!=='none'){const lo=Math.min(x1,x2),hi=Math.max(x1,x2);x1=(b.extend==='left'||b.extend==='both')?0:lo;x2=(b.extend==='right'||b.extend==='both')?W:hi;}
   if(!finite(x1,x2,y1,y2)||Math.max(x1,x2)<-10||Math.min(x1,x2)>W+10)continue;
   const l=Math.min(x1,x2),t=Math.min(y1,y2),bw=Math.abs(x2-x1),bh=Math.abs(y2-y1);
   if(b.bgColor&&b.bgAlpha>0){g.fillStyle=rgba(b.bgColor,b.bgAlpha);g.fillRect(l,t,bw,bh);}
   if(b.borderColor&&b.borderWidth>0){g.strokeStyle=rgba(b.borderColor,b.borderAlpha);g.lineWidth=b.borderWidth;g.setLineDash(DASH[b.borderStyle]);g.strokeRect(l+.5,t+.5,bw,bh);g.setLineDash([]);}
   const fs0=({tiny:8,small:10,normal:12,large:15,huge:19,auto:11})[b.textSize]||11;
   if(b.text&&boxTextFits(bh,fs0,String(b.text).split(String.fromCharCode(10)).length)){   // text that does not fit into the box is not printed (a dense grid of thin boxes would otherwise be a wall of overlapping text)
    const fs=fs0,lines=String(b.text).split(String.fromCharCode(10)),lh=fs+2,hal=b.textHalign||'center',val=b.textValign||'center';
    g.fillStyle=rgba(b.textColor||b.borderColor||'#ffffff',1);g.font=fs+'px sans-serif';g.textAlign=hal;g.textBaseline='middle';
    const px=hal==='left'?l+4:hal==='right'?l+bw-4:l+bw/2,top=val==='top'?t+3+lh/2:val==='bottom'?t+bh-3-lh*(lines.length-.5):t+bh/2-lh*(lines.length-1)/2;
    lines.forEach((ln,k)=>g.fillText(ln,px,top+k*lh));
   }
  }
  // polylines (closed = filled polygon; a na line colour draws no outline)
  for(const pg of pick(o.polys)){
   const P=pg.pts.map(q=>[X(q.x,pg.xloc),Y(q.y)]).filter(q=>finite(q[0],q[1]));if(P.length<2)continue;
   g.beginPath();g.moveTo(P[0][0],P[0][1]);
   if(pg.curved&&P.length>2){for(let k=1;k<P.length-1;k++){const mx=(P[k][0]+P[k+1][0])/2,my=(P[k][1]+P[k+1][1])/2;g.quadraticCurveTo(P[k][0],P[k][1],mx,my);}g.lineTo(P[P.length-1][0],P[P.length-1][1]);}
   else for(let k=1;k<P.length;k++)g.lineTo(P[k][0],P[k][1]);
   if(pg.closed)g.closePath();
   if(pg.fillColor&&pg.fillAlpha>0){g.fillStyle=rgba(pg.fillColor,pg.fillAlpha);g.fill();}
   if(pg.lineColor&&pg.width>0){g.strokeStyle=rgba(pg.lineColor,pg.lineAlpha);g.lineWidth=pg.width;g.setLineDash(DASH[pg.style]);g.stroke();g.setLineDash([]);}
  }
  // line segments
  for(const ln of pick(o.lines)){
   let x1=X(ln.x1,ln.xloc),x2=X(ln.x2,ln.xloc),y1=Y(ln.y1),y2=Y(ln.y2);if(!finite(x1,x2,y1,y2))continue;
   if(ln.extend!=='none'&&x2!==x1){const k=(y2-y1)/(x2-x1);if(ln.extend==='right'||ln.extend==='both'){y2+=k*(W-x2);x2=W;}if(ln.extend==='left'||ln.extend==='both'){y1-=k*x1;x1=0;}}
   // a vertical line (x1 == x2) with extend runs to the top / bottom of the pane: 'both' both ways, 'right' beyond its second point, 'left' beyond its first
   else if(ln.extend&&ln.extend!=='none'&&x2===x1){const up=y2<=y1;if(ln.extend==='both'){y1=H;y2=0;}else if(ln.extend==='right'){y2=up?0:H;}else if(ln.extend==='left'){y1=up?H:0;}}
   g.strokeStyle=rgba(ln.color,ln.alpha);g.lineWidth=ln.width;g.setLineDash(DASH[ln.style]);g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();g.setLineDash([]);
  }
  // lines coloured bar by bar (a segment takes the colour of its right end)
  // (on-chart scripts: only the bar-coloured ones - the engine draws the rest; pane scripts: their force_overlay plots, which are not pane series)
  D.plots.forEach(p=>{
   for(const run of lineRuns(p,from,to,X,Y)){
    g.globalAlpha=p.alpha??1;
    if(run.dots){g.lineWidth=1.5;for(const d of run.dots){g.fillStyle=g.strokeStyle=d.color;if(p.style==='cross'){g.beginPath();g.moveTo(d.x-3,d.y);g.lineTo(d.x+3,d.y);g.moveTo(d.x,d.y-3);g.lineTo(d.x,d.y+3);g.stroke();}else{g.beginPath();g.arc(d.x,d.y,Math.max(1.5,p.width*.9),0,Math.PI*2);g.fill();}}continue;}
    g.lineWidth=p.width;g.lineJoin='round';g.strokeStyle=run.color;g.beginPath();run.pts.forEach((q,k)=>k?g.lineTo(q.x,q.y):g.moveTo(q.x,q.y));g.stroke();}
   g.globalAlpha=1;});
  // plotcandle / plotbar series
  for(const cs of D.candles){
   const step=Math.abs(X(1)-X(0)),bw=Math.max(1,step*.7);g.lineWidth=1;
   for(let i=from;i<to;i++){
    const op=cs.open[i],hi=cs.high[i],lo=cs.low[i],cl=cs.close[i];if(![op,hi,lo,cl].every(v=>v!==null&&v!==undefined))continue;
    const x=X(i),yo=Y(op),yh=Y(hi),yl=Y(lo),yc=Y(cl);if(!finite(x,yo,yh,yl,yc))continue;
    if(cs.alphas&&cs.alphas[i]===0)continue;
    const body=cs.colors&&cs.colors[i]||(cl>=op?'#26a69a':'#ef5350'),a=cs.alphas?cs.alphas[i]:1,wick=cs.wickColors&&cs.wickColors[i]||body,border=cs.borderColors&&cs.borderColors[i]||body;
    if(cs.kind==='bar'){g.strokeStyle=rgba(body,a);g.beginPath();g.moveTo(x,yh);g.lineTo(x,yl);g.moveTo(x-bw/2,yo);g.lineTo(x,yo);g.moveTo(x,yc);g.lineTo(x+bw/2,yc);g.stroke();continue;}
    g.strokeStyle=rgba(wick,wick===body?a:1);g.beginPath();g.moveTo(Math.round(x)+.5,yh);g.lineTo(Math.round(x)+.5,yl);g.stroke();   // (a wick of the body colour is as transparent as the body)
    g.fillStyle=rgba(body,a);g.fillRect(x-bw/2,Math.min(yo,yc),bw,Math.max(1,Math.abs(yc-yo)));
    if(!(cs.borderColors&&!cs.borderColors[i])){g.strokeStyle=rgba(border,1);g.strokeRect(x-bw/2+.5,Math.min(yo,yc)+.5,bw,Math.max(1,Math.abs(yc-yo)));}   // an na border colour = no border
   }
  }
  // bar colours: the candle is painted again in the chosen colour
  if(!onPane&&o.barcolor&&(typeof w.chartType!=='function'||/candle/i.test(String(w.chartType())))){
   for(let i=from;i<to;i++){const t=barTint(o,i);if(!t)continue;const c=rgba(t.color,t.alpha);const x=X(i),xn=X(i+1),yo=Y(bars[i].open),yc=Y(bars[i].close),yh=Y(bars[i].high),yl=Y(bars[i].low);if(!finite(x,xn,yo,yc,yh,yl))continue;
    const bw=Math.max(1,Math.abs(xn-x)*.7);g.fillStyle=g.strokeStyle=c;g.lineWidth=1;g.beginPath();g.moveTo(Math.round(x)+.5,yh);g.lineTo(Math.round(x)+.5,yl);g.stroke();g.fillRect(x-bw/2,Math.min(yo,yc),bw,Math.max(1,Math.abs(yc-yo)));}
  }
  // markers
  for(const m of D.markers){
   if(m.index===null||m.index<from-2||m.index>to+2)continue;const x=X(m.index);if(!Number.isFinite(x))continue;const bar=bars[Math.min(n-1,Math.max(0,Math.round(m.index)))],r=SIZES[m.size]||5;
   let y;if(m.position==='absolute')y=Y(m.price);else if(m.position==='top')y=r+8;else if(m.position==='bottom')y=H-r-8;
   else if(onPane)y=m.position==='below'?H-r-8:r+8;   // "above / below the bar" means the price bar, which a pane does not show: the pane's top / bottom edge
   else if(m.position==='below')y=Y(bar.low)+r+6;else y=Y(bar.high)-r-6;
   if(!Number.isFinite(y))continue;drawMarker(g,x,y,m);
  }
  // tables (drawn last, on top)
  if(onPane||placement!=='pane')for(const t of o.tables||[])drawTable(g,t,W,H);
  // labels
  // (up / down bubbles on the price chart are laid out as callouts: off the candles, off each other, with a long slanted tail to the point)
  const callout=CALLOUT_LAYOUT&&!onPane&&Y===Y0;
  const LS=[];
  for(const l of pick(o.labels)){const x=X(l.x,l.xloc);let y=Y(l.y);if(l.yloc==='abovebar'&&bars[Math.round(l.x)])y=Y(bars[Math.round(l.x)].high);if(l.yloc==='belowbar'&&bars[Math.round(l.x)])y=Y(bars[Math.round(l.x)].low);if(!finite(x,y)||x<-40||x>W+40)continue;
   LS.push([l,x,y]);const s=l.style||'down';if(callout&&(s==='down'||s==='up'))anchors.push(s==='down'?[x-5,y-16,x+5,y,x,y]:[x-5,y,x+5,y+16,x,y]);}
  // callouts keep the spot they had in the last frame while it is still clear (zoom / scroll move them with their point
  // instead of re-running the search): first every label whose old spot is still free, then the search for the others
  const memo=st.calloutMemo||(st.calloutMemo=new Map()),pos=new Map(),keyOf=l=>study.id+'|'+l.x+'|'+l.y+'|'+l.text;
  if(memo.size>4000)memo.clear();
  const hitFor=(x,y)=>mode=>(x0,y0,x1,y1,tail)=>takenAt(x0,y0,x1,y1,tail?[x,y]:null,mode);
  const keep=(l,x,y,bw,bh,c)=>{placed.push([c.bx,c.by,c.bx+bw,c.by+bh]);tails.push([c.tx,c.ty,x,y]);pos.set(l,c);memo.set(keyOf(l),{gap:c.gap,dx:c.dx,mode:c.mode});};
  const CO=callout?LS.filter(([l])=>l.style==='down'||l.style==='up'||!l.style).map(([l,x,y])=>{const [bw,bh]=labelSize(g,l);return [l,x,y,bw,bh,l.style==='up'?1:-1];}):[];
  const rest=[];
  for(const it of CO){const [l,x,y,bw,bh,dir]=it,m=memo.get(keyOf(l));
   let c=m?calloutAt(x,y,bw,bh,dir,W,H,hitFor(x,y)(m.mode),m.mode===0?tails:[],m.gap,m.dx):null;
   // an old spot with a tail past the strict reach gives way once a much shorter spot is free (after a zoom out a long tail shrinks back)
   if(c){c.mode=m.mode;const f=calloutBox(x,y,bw,bh,dir,W,H,hitFor(x,y),tails);if(f&&c.gap>130&&calloutCost(f)+60<calloutCost(c))c=f;keep(l,x,y,bw,bh,c);}else rest.push(it);}
  for(const [l,x,y,bw,bh,dir] of rest){const m=memo.get(keyOf(l));let c=null;
   if(m){c=calloutNear(x,y,bw,bh,dir,W,H,hitFor(x,y)(m.mode),m.mode===0?tails:[],m);if(c)c.mode=m.mode;}
   if(!c)c=calloutBox(x,y,bw,bh,dir,W,H,hitFor(x,y),tails);
   if(c)keep(l,x,y,bw,bh,c);}
  for(const [l,x,y] of LS){
   const place=callout?()=>pos.get(l)||null:null;
   const hb=drawLabel(g,x,y,l,W,place);if(l.tooltip&&hb)st.hits.push({b:hb,tip:l.tooltip});}
  }catch(error){window.__pennyObjErr=String(error?.stack||error).slice(0,600);}finally{g.restore();}
 }
 Y=Y0;
 if(!onPane){const u=underOf(w);if(u)u.set(under);}
}
// Notices of the chart's script indicators (data.notices of the worker reply: runtime.error() stops, notice(...) calls, run errors):
// one small text block at the top-left of the price pane. Pointer-transparent; checked twice a second only.
const noticeBoxes=new WeakMap();
const NOTICE_COLOR={info:'#9db4d8',warn:'#ffd23f',error:'#ff7b72'};
function noticeFrame(w){
 let nb=noticeBoxes.get(w);if(!nb){nb={el:null,at:0,sig:''};noticeBoxes.set(w,nb);}
 const now=Date.now();if(now-nb.at<500)return;nb.at=now;
 let list=[];
 try{
  const inds=w.chart.indicators().filter(i=>scriptObjectStore(i.indicatorId)&&i.visible());
  if(inds.length){const bars=barsOf(w);for(const i of inds){const s=scriptObjectStore(i.indicatorId),r=s.get(bars,i.settings());for(const n of r?.notices||[])list.push({name:s.meta.name,level:n.level,text:n.text});}}
 }catch{list=[];}
 const stage=w.root.querySelector('.oac-stage'),pane=paneOf(w);
 if(!list.length||!stage||!pane){if(nb.el){nb.el.remove();nb.el=null;nb.sig='';}return;}
 const pr=pane.getBoundingClientRect(),sr=stage.getBoundingClientRect(),rows=w.chart.indicators().filter(i=>i.paneIndex===0).length,noticeTop=Math.min(Math.max(8,pr.height-60),40+rows*24),sig=list.map(n=>n.name+n.level+n.text).join('|')+Math.round(pr.left-sr.left)+','+Math.round(pr.top-sr.top)+','+noticeTop;
 if(nb.el&&nb.el.isConnected&&nb.sig===sig)return;nb.sig=sig;
 if(!nb.el||!nb.el.isConnected){nb.el=document.createElement('div');nb.el.className='penny-script-notice';stage.append(nb.el);}
 Object.assign(nb.el.style,{position:'absolute',left:(pr.left-sr.left+10)+'px',top:(pr.top-sr.top+noticeTop)+'px',maxWidth:Math.max(160,pr.width*.6)+'px',pointerEvents:'none',zIndex:'5',font:'11px/1.4 sans-serif',padding:'4px 8px',borderRadius:'4px',background:'rgba(19,23,34,.78)',whiteSpace:'pre-wrap'});
 nb.el.textContent='';
 for(const n of list.slice(0,4)){const d=document.createElement('div');d.style.color=NOTICE_COLOR[n.level]||NOTICE_COLOR.info;d.textContent='['+n.name+'] '+n.text;nb.el.append(d);}
}
// label.new(..., tooltip = ...) / label.set_tooltip(): shown while the mouse is over the label (the object canvases are pointer-transparent, so the stage listens)
const tipHooked=new WeakSet();
function hookTips(w){
 const stage=w.root.querySelector('.oac-stage');if(!stage||tipHooked.has(stage))return;tipHooked.add(stage);
 let el=null;const hide=()=>{if(el)el.style.display='none';};
 stage.addEventListener('pointermove',e=>{
  const sr=stage.getBoundingClientRect(),mx=e.clientX-sr.left,my=e.clientY-sr.top;let tip=null;
  for(const st of [...(paneCanvases.get(w)?.values()||[]),canvases.get(w)]){
   if(!st?.hits?.length||!st.canvas.isConnected)continue;
   const cl=parseFloat(st.canvas.style.left)||0,ct=parseFloat(st.canvas.style.top)||0,x=mx-cl,y=my-ct;
   if(x<0||y<0||x>st.canvas.clientWidth||y>st.canvas.clientHeight)continue;
   for(let k=st.hits.length-1;k>=0;k--){const b=st.hits[k].b;if(x>=b[0]-2&&x<=b[2]+2&&y>=b[1]-2&&y<=b[3]+2){tip=st.hits[k].tip;break;}}   // the label drawn last is on top
   if(tip)break;
  }
  if(!tip){hide();return;}
  if(!el||!el.isConnected){el=document.createElement('div');el.className='penny-label-tip';Object.assign(el.style,{position:'absolute',pointerEvents:'none',zIndex:'7',font:'12px/1.4 sans-serif',color:'#d1d4dc',background:'rgba(19,23,34,.94)',border:'1px solid rgba(255,255,255,.14)',borderRadius:'4px',padding:'5px 8px',whiteSpace:'pre-wrap',maxWidth:'320px',boxShadow:'0 2px 8px rgba(0,0,0,.4)'});stage.append(el);}
  if(el.textContent!==tip)el.textContent=tip;el.style.display='block';
  const tw=el.offsetWidth,th=el.offsetHeight;
  el.style.left=Math.max(4,Math.min(mx+14,sr.width-tw-4))+'px';el.style.top=(my+16+th>sr.height?Math.max(4,my-th-10):my+16)+'px';
 },{passive:true});
 stage.addEventListener('pointerleave',hide);
}
export function frame(){
 for(const c of cells()){
  const w=widgetOf(c);if(!w)continue;
  try{hookTips(w);}catch{}
  try{noticeFrame(w);}catch{}
  const studies=objectStudies(w),st=canvases.get(w);
  if(!studies.length){if(st){st.canvas.remove();canvases.delete(w);}unders.get(w.chart)?.set([]);}
  else{const layer=layerOf(w);if(layer)try{draw(w,layer,studies);}catch(e){window.__pennyObjErr=String(e&&e.stack||e).slice(0,600);}}   // (kept for diagnosis: the painter never throws into the render loop)
  const ps=paneStudies(w),alive=new Set(ps.map(i=>i.id));
  for(const id of [...(paneCanvases.get(w)?.keys()||[])])if(!alive.has(id))dropPaneLayer(w,id);
  for(const ind of ps){
   const layer=paneLayer(w,ind.id),pn=w.chart.panes?.()[ind.paneIndex];if(!layer||!pn?.element)continue;
   try{draw(w,layer,[ind],{ind,pane:pn.element});}catch(e){window.__pennyObjErr=String(e&&e.stack||e).slice(0,600);}
  }
 }
}
