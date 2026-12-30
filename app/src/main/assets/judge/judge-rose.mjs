// PC judge-panel.mjs roseBox geometry: angular width = weight, radial length = score.
// The mobile view keeps labels outside the ring and exposes the same data in a touch legend.
// 2.8.54 (as PC 3.2.95): on the short side the ring shows SHORT scores (= 100 - long), so the names read the bearish way, the slices are in a red family
// and every direction number carries its side: + long, - short (0 has no sign). The entry score is not a direction and has no sign.
export const ROSE_COLORS={market:'#3987e5',trend:'#d95926',momentum:'#199e70',rs:'#c98500',earnings:'#d55181',volume:'#008300'};
export const ROSE_SHORT_COLORS={market:'#e5484d',trend:'#f07a3a',momentum:'#c2255c',rs:'#d99a1e',earnings:'#a855c8',volume:'#9e2b2b'};
export const ROSE_SHORT_NAMES={market:'시장 약세 (나침반)',trend:'하락 추세',momentum:'하락 탄력',rs:'상대 약세',earnings:'실적 약세',volume:'거래량 (매도)'};
export const ROSE_GEOMETRY={width:432,height:392,cx:216,cy:188,inner:36,outer:128};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export const roseScore=value=>finite(value)?Math.max(0,Math.min(100,value)):null;
export const roseRadius=value=>{const g=ROSE_GEOMETRY;return g.inner+(g.outer-g.inner)*(roseScore(value)??0)/100;};
/** a direction number with its side: '+39' (long), '-61' (short), '0'; null for no data */
export const signedScore=(value,side)=>{const s=roseScore(value);if(s==null)return null;const n=Math.round(s);return n===0?'0':(side==='short'?'-':'+')+n;};
/** the slice text: 'name: -98점 (롱 2점) · 비중 25%' on the short side (the long score is shown too), 'name: +2점 · 비중 25%' on the long side */
export const roseTip=(it,side)=>{
 const body=it.score==null?'자료 없음':signedScore(it.score,side)+'점'+(side==='short'&&it.longScore!=null?' (롱 '+Math.round(it.longScore)+'점)':'');
 return it.name+': '+body+' · 비중 '+it.weight+'%';
};
const f=n=>n.toFixed(2),point=(r,a)=>[ROSE_GEOMETRY.cx+r*Math.sin(a),ROSE_GEOMETRY.cy-r*Math.cos(a)];
export function roseSegments(result,side=result.side){
 const list=result.items.filter(it=>it.group==='direction'&&finite(it.weight)&&it.weight>0),total=list.reduce((sum,it)=>sum+it.weight,0),short=side==='short';let angle=0;
 return list.map(it=>{const span=it.weight/total*Math.PI*2,start=angle;angle+=span;
  return {...it,name:short?ROSE_SHORT_NAMES[it.key]||it.name:it.name,score:roseScore(it[side]),longScore:roseScore(it.long),start,end:start+Math.min(span,Math.PI*2-1e-4),span,color:(short?ROSE_SHORT_COLORS:ROSE_COLORS)[it.key]||'#8a8a8a'};});
}
function sector(start,end,inner,outer){
 const big=end-start>Math.PI?1:0,[x0,y0]=point(outer,start),[x1,y1]=point(outer,end),[x2,y2]=point(inner,end),[x3,y3]=point(inner,start);
 return `M${f(x0)} ${f(y0)}A${f(outer)} ${f(outer)} 0 ${big} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${inner} ${inner} 0 ${big} 0 ${f(x3)} ${f(y3)}Z`;
}
export function roseChart(result,side=result.side){
 const g=ROSE_GEOMETRY,items=roseSegments(result,side),off=result.items.filter(it=>it.group==='direction'&&!it.weight),score=roseScore(result.direction[side]),sideName=side==='short'?'숏 기준':'롱 기준',total=signedScore(score,side);
 let grid='',slices='',labels='',ticks='';const tags=[];
 for(const n of [25,50,75,100]){grid+=`<circle cx="${g.cx}" cy="${g.cy}" r="${roseRadius(n)}" class="${n===100?'edge':''}"/>`;if(n%50===0)ticks+=`<text x="${g.cx+3}" y="${f(g.cy-roseRadius(n)+9)}">${n}</text>`;}
 for(const it of items){
  const mid=(it.start+it.end)/2,[ix,iy]=point(g.inner,it.start),[ox,oy]=point(g.outer,it.start),[x,y]=point(g.outer+17,mid),anchor=Math.abs(Math.sin(mid))<.22?'middle':Math.sin(mid)>0?'start':'end';
  grid+=`<line x1="${f(ix)}" y1="${f(iy)}" x2="${f(ox)}" y2="${f(oy)}"/>`;
  slices+=`<g data-rose-sector="${esc(it.key)}" data-weight="${it.weight}" data-score="${it.score??''}" data-start="${it.start}" data-span="${it.span}"><title>${esc(roseTip(it,side))}</title><path d="${sector(it.start,it.end,g.inner,g.outer)}" class="rose-track"/>`;
  if(it.score==null)slices+=`<path d="${sector(it.start,it.end,g.inner,g.outer)}" fill="none" stroke="${it.color}" class="rose-missing"/>`;
  else if(it.score>0)slices+=`<path d="${sector(it.start,it.end,g.inner,roseRadius(it.score))}" fill="${it.color}" class="rose-fill"/>`;
  slices+='</g>';
  tags.push({it,anchor,right:Math.sin(mid)>=0,x:anchor==='start'?Math.min(338,x):anchor==='end'?Math.max(94,x):x,y:Math.max(25,Math.min(355,y)),dy:Math.cos(mid)>.8?-9:Math.cos(mid)<-.8?5:-4});
 }
 for(const right of [false,true]){const list=tags.filter(t=>t.right===right).sort((a,b)=>a.y-b.y);for(let k=1;k<list.length;k++)list[k].y=Math.max(list[k].y,list[k-1].y+29);if(list.at(-1)?.y>359){const shift=list.at(-1).y-359;for(const tag of list)tag.y-=shift;}}
 for(const t of tags){const {it}=t,value=it.score==null?'자료 없음':signedScore(it.score,side)+'점';labels+=`<g class="rose-label" data-rose-label="${esc(it.key)}"><title>${esc(roseTip(it,side))}</title><text x="${f(t.x)}" y="${f(t.y+t.dy)}" text-anchor="${t.anchor}" class="rose-name" fill="#dde3ee"><tspan fill="${it.color}">▪ </tspan>${esc(it.name)}</text><text x="${f(t.x)}" y="${f(t.y+t.dy+14)}" text-anchor="${t.anchor}" class="rose-value"><tspan>${value}</tspan> · ${it.weight}%</text></g>`;}
 const title='방향 점수 '+(total==null?'자료 없음':total+'점')+' · '+sideName;
 const svg=`<svg class="jd-rose-svg" viewBox="0 0 ${g.width} ${g.height}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>${slices}<g class="rose-grid">${grid}<circle cx="${g.cx}" cy="${g.cy}" r="${g.inner}"/></g><g class="rose-ticks">${ticks}</g>${labels}<g class="rose-center"><circle cx="${g.cx}" cy="${g.cy}" r="${g.inner-1}"/><text x="${g.cx}" y="${g.cy+4}" class="rose-total">${total==null?'—':total}</text><text x="${g.cx}" y="${g.cy+20}" class="rose-side">${sideName}</text></g></svg>`;
 const entry=result.items.filter(it=>it.group==='entry');
 return '<section class="jd-rose-chart"><div class="jd-rose-heading"><h3>방향 점수</h3><span>어느 쪽을 볼지</span></div>'+svg+
  '<p class="jd-rose-hint">조각 폭 = 비중 · 길이 = 점수<br>안쪽 0 → 바깥 100 · 원 하나 = 25점</p>'+
  (off.length?'<p class="jd-rose-off">이 관점에서 제외: '+off.map(it=>esc(it.name)).join(' · ')+'</p>':'')+
  '<details class="jd-rose-legend"><summary>항목별 점수 · 비중 보기</summary>'+items.map(it=>'<div title="'+esc(roseTip(it,side))+'"><i style="background:'+it.color+'"></i><span>'+esc(it.name)+'</span><b>'+(it.score==null?'자료 없음':signedScore(it.score,side)+'점')+(side==='short'&&it.score!=null&&it.longScore!=null?'<em> (롱 '+Math.round(it.longScore)+'점)</em>':'')+'</b><small>'+it.weight+'%</small></div>').join('')+'</details></section>'+
  '<section class="jd-rose-entry"><div class="jd-rose-heading"><h3>진입 적합도 <strong>'+((roseScore(result.entry[side])??'—'))+'점</strong></h3><span>언제 들어갈지</span></div>'+entry.map(it=>{const s=roseScore(it[side]);return '<div class="jd-rose-entry-row'+(!it.weight?' off':'')+'"><span>'+esc(it.name)+'</span><i><b style="width:'+(s??0)+'%"></b></i><strong>'+(s==null?'—':Math.round(s))+'</strong><small>'+it.weight+'%</small></div>';}).join('')+'</section>';
}
