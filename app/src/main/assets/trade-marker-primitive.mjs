const seconds=t=>typeof t==='number'?(t>1e12?t/1000:t):Date.parse(t)/1000;
// This primitive is painted in the candle's own frame. No DOM positions, mouse
// coordinates, CSS transitions or polling participate in its placement.
export class TradeMarkerPrimitive {
 constructor({groups,prefix,style=()=> 'price-arrows'}){this.groups=groups;this.prefix=prefix;this.style=style;this.host=null;this.positions=[];}
 attached(host){this.host=host;}
 detached(){this.host=null;this.positions=[];}
 zOrder(){return 'top';}
 autoscaleInfo(){return null;}
 refresh(){this.positions=[];this.host?.requestUpdate();}
 layout(context){const out=[];for(const g of this.groups(context)){
  const index=context.dataLayer.timeToIndex(seconds(g.time));if(index==null)continue;
  const x=context.timeScale.indexToX(index),buy=g.side==='BUY',style=this.style();
  const bar=g.bar;
  const anchor=style==='arrows'&&bar?(buy?bar.low:bar.high):g.price;
  const y=context.priceScale.priceToY(anchor)+(style==='arrows'?(buy?8:-8):0);
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>context.plotWidth||y<0||y>context.plotHeight)continue;
  const width=style==='letters'?30:8,height=style==='letters'?24:13,top=style==='letters'?y-height/2:buy?y:y-height,left=x-width/2;
  // The small arrow's tip is the exact execution point. Its shaft stays on the
  // same candle; no label, box, count or viewport-edge pinning is drawn.
  out.push({id:this.prefix+g.key,ids:g.records.map(r=>r.id),time:g.time,price:g.price,side:g.side,x,y,left,top,width,height,buy,style});
 }return out;}
 draw(ctx,context){const dpr=context.dpr||1;ctx.save();
  ctx.beginPath();ctx.rect(0,0,context.plotWidth*dpr,context.plotHeight*dpr);ctx.clip();
  const positions=this.layout(context);this.positions=positions;
  for(const p of positions){const color=p.style==='letters'?(p.buy?'#2f8cff':'#ff9800'):(p.buy?'#ff7583':'#65a5ff'),x=p.x*dpr,y=p.y*dpr,direction=p.buy?1:-1;
   if(p.style==='letters'){
    const label=p.buy?'B':'S';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`800 ${18*dpr}px system-ui, sans-serif`;ctx.lineJoin='round';
    const reach=Math.max(13*dpr,ctx.measureText(label).width/2+5*dpr);
    const line=(w,c)=>{ctx.strokeStyle=c;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x-reach,y);ctx.lineTo(x+reach,y);ctx.stroke();};
    line(4*dpr,'rgba(0,0,0,.65)');ctx.strokeStyle='rgba(0,0,0,.75)';ctx.lineWidth=3.5*dpr;ctx.strokeText(label,x,y);ctx.fillStyle=color;ctx.fillText(label,x,y);line(2*dpr,color);continue;
   }
   ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-3.5*dpr,y+direction*6*dpr);ctx.lineTo(x+3.5*dpr,y+direction*6*dpr);ctx.closePath();ctx.fill();
   ctx.strokeStyle=color;ctx.lineWidth=1.5*dpr;ctx.beginPath();ctx.moveTo(x,y+direction*6*dpr);ctx.lineTo(x,y+direction*13*dpr);ctx.stroke();
  }ctx.restore();
 }
 hitTest(x,y,context){if(x<0||y<0||x>context.plotWidth||y>context.plotHeight)return null;for(const p of this.layout(context).reverse()){
  const arrow=x>=p.left-2&&x<=p.left+p.width+2&&y>=p.top-2&&y<=p.top+p.height+2;
  const anchor=Math.hypot(x-p.x,y-p.y)<=6;
  if(arrow||anchor)return {externalId:p.id,zOrder:'top',distance:0,cursor:'pointer'};
 }return null;}
 recordIds(id){if(typeof id!=='string'||!id.startsWith(this.prefix))return null;return this.positions.find(p=>p.id===id)?.ids||null;}
}
