// 2.8.45 (PC 3.2.87 port): 판정 block for 와인스타인 단계 점수 (주봉) (weekly-stage.mjs): score cells, stage, a weekly chart with stage colours,
// 10 / 30-week lines, Mansfield RS and the score line, the ten checks and the last eight weeks.
import {language} from './i18n.mjs';
import {weeklyStage,WEEKLY_ROWS} from './weekly-stage.mjs';

const TEXT={
 ko:{title:'와인스타인 단계 점수 · 주봉',rising:'상승',falling:'하락',flat:'변화 없음',stage:['','1단계 바닥','2단계 상승','3단계 천장','4단계 하락'],fresh:'새로 시작',weeks:n=>n+'주째',
  rows:{breakout:'26주 박스 돌파 (최근 4주, 유지 중)',aboveMa30:'종가가 30주선 위',ma30Rising:'30주선 상승 (4주 전보다 높음)',ma10Above30:'10주선이 30주선 위',aboveMa10:'종가가 10주선 위',mansfield:'Mansfield RS 0 이상 (지수보다 강함)',roc:'13주 수익률 플러스',rsi:'주봉 RSI 50 이상',volume:'오른 주 거래량 > 내린 주 거래량 (10주)',overhead:'2년 고점의 85% 이상 (위쪽 매물 적음)'},
  groups:{breakout:'돌파',aboveMa30:'이동평균',mansfield:'상대강도',roc:'모멘텀',volume:'거래량',overhead:'매물대'},
  week:'주',rs:'Mansfield RS',score:'점수',st:'단계',noData:'주봉이 30주 넘게 쌓여야 계산합니다.',noBench:'지수 자료가 없어 상대강도는 비워 둡니다.',
  note:'와인스타인 단계 이론을 페니 방식으로 계산한 점수입니다. 주 수와 기준값은 페니가 정한 것이라 다른 서비스의 점수와 다를 수 있습니다.',chartRs:'Mansfield RS',chartScore:'점수'},
 en:{title:'Weinstein stage score · weekly',rising:'Rising',falling:'Falling',flat:'Unchanged',stage:['','Stage 1 basing','Stage 2 advancing','Stage 3 topping','Stage 4 declining'],fresh:'new',weeks:n=>n+' wk',
  rows:{breakout:'Broke out of the 26-week range (last 4 weeks, holding)',aboveMa30:'Close above the 30-week line',ma30Rising:'30-week line rising (vs 4 weeks ago)',ma10Above30:'10-week line above the 30-week line',aboveMa10:'Close above the 10-week line',mansfield:'Mansfield RS above 0 (stronger than the index)',roc:'13-week return positive',rsi:'Weekly RSI above 50',volume:'Up-week volume > down-week volume (10 weeks)',overhead:'Within 15% of the 2-year high (little overhead supply)'},
  groups:{breakout:'Breakout',aboveMa30:'Moving averages',mansfield:'Relative strength',roc:'Momentum',volume:'Volume',overhead:'Overhead supply'},
  week:'Week',rs:'Mansfield RS',score:'Score',st:'Stage',noData:'Needs more than 30 weekly bars.',noBench:'No index data, so relative strength is left empty.',
  note:'Penny\'s own reading of Weinstein\'s stage analysis. The lengths and thresholds are Penny\'s, so the score can differ from other services.',chartRs:'Mansfield RS',chartScore:'Score'}
};
const T=()=>TEXT[language==='en'?'en':'ko'];
const CACHE=new WeakMap();
const STAGE_BG=['transparent','rgba(59,130,246,.16)','rgba(34,197,94,.15)','rgba(234,179,8,.16)','rgba(239,68,68,.15)'];
const STAGE_BAND=['transparent','rgba(59,130,246,.10)','rgba(34,197,94,.09)','rgba(234,179,8,.10)','rgba(239,68,68,.10)'];
const STAGE_FG=['#a1a1aa','#60a5fa','#4ade80','#facc15','#f87171'];
// 2.8.67: darker stage inks for the 일반(light) style
const STAGE_FG_LIGHT=['#6f6858','#2f6fc4','#1f8a4c','#9a6d0c','#c0424f'],stageFg=()=>document.body.classList.contains('light')?STAGE_FG_LIGHT:STAGE_FG;
const scoreColor=s=>s>=8?'#16a34a':s>=6?'#65a30d':s>=4?'#ca8a04':s>=2?'#ea580c':'#dc2626';


const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
const stageText=w=>w&&w.stage?w.stage+(w.sub||''):'-';
const dateText=t=>{const d=new Date(t*1000);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};

/** daily = the judged daily bars, bench = the index's daily bars (null when the symbol is its own index). */
export function weeklyStageOf(daily,bench){if(!daily?.length)return null;let r=CACHE.get(daily);if(r)return r;r=weeklyStage(daily,bench?.length?bench:null);CACHE.set(daily,r);return r;}
/** The block, from the weekly stage weeklyStageOf returned. */
export function weeklyStageBlock(r){
 const t=T(),box=el('section','ws-block');
 if(!r)return null;
 const head=el('div','ws-head');head.append(el('strong',null,t.title));box.append(head);
 const w=r.last;
 if(!w){box.append(el('p','ws-note',t.noData));return box;}
 const chg=el('span','ws-chg'+(r.change>0?' up':r.change<0?' down':''),(r.change>0?t.rising+' +':r.change<0?t.falling+' ':t.flat)+(r.change||''));head.append(chg);
 const cells=el('div','ws-cells');for(let i=0;i<=10;i++){const c=el('span',i===w.score?'on':'',String(i));if(i===w.score)c.style.background=scoreColor(i);cells.append(c);}box.append(cells);
 const st=el('div','ws-stage'),b=el('b',null,t.stage[w.stage]+(w.sub?' ('+t.fresh+')':''));b.style.color=stageFg()[w.stage];st.append(b,el('small',null,t.weeks(w.weeksIn)+' · '+w.score+'/10'));box.append(st);
 const canvas=el('canvas','ws-chart');box.append(canvas);
 const draw=()=>drawChart(canvas,r);requestAnimationFrame(draw);
 if(typeof ResizeObserver==='function'){let lastW=0;new ResizeObserver(()=>{if(canvas.clientWidth!==lastW){lastW=canvas.clientWidth;draw();}}).observe(canvas);}
 const ul=el('ul','ws-rows');
 for(const k of WEEKLY_ROWS){const v=w.rows[k],li=el('li',v===true?'ok':'');li.append(el('i',null,v===true?'✓':v===false?'✕':'–'),el('span',null,t.rows[k]));if(t.groups[k])li.append(el('em',null,t.groups[k]));ul.append(li);}
 box.append(ul);
 if(!r.hasBench)box.append(el('p','ws-note',t.noBench));
 const table=el('table','ws-table'),hr=el('tr');for(const h of [t.week,t.rs,t.score,t.st])hr.append(el('th',null,h));const thead=el('thead');thead.append(hr);const tb=el('tbody');
 for(const x of r.weeks.filter(q=>q.stage!=null).slice(-8).reverse()){
  const tr=el('tr'),rs=el('td',null,x.mrs==null?'-':x.mrs.toFixed(2)),sc=el('td',null,String(x.score)),sg=el('td',null,stageText(x));
  rs.style.color=x.mrs==null?'':x.mrs>=0?'#4ade80':'#f87171';sc.style.background=scoreColor(x.score)+'55';sg.style.background=STAGE_BG[x.stage];sg.style.color=stageFg()[x.stage];
  tr.append(el('td',null,dateText(x.time)),rs,sc,sg);tb.append(tr);
 }
 table.append(thead,tb);box.append(table,el('p','ws-note',t.note));
 return box;
}

function drawChart(canvas,r){
 const W=canvas.clientWidth,H=canvas.clientHeight;if(!W||!H)return;
 const dpr=window.devicePixelRatio||1;canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
 const g=canvas.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
 // 2.8.67: 일반(light) style ink for labels, score line and separators
 const lt=document.body.classList.contains('light'),ink=lt?'#6f6858':'#a1a1aa';
 const weeks=r.weeks.slice(-104),n=weeks.length;if(n<2)return;
 const padR=44,plotW=W-padR-4,x=i=>4+(i+0.5)*plotW/n,bw=Math.max(1,plotW/n*0.6);
 const top=[6,H*0.6],mid=[H*0.6+6,H*0.8],bot=[H*0.8+6,H-6];
 // stage backgrounds across all three panes
 for(let i=0;i<n;i++){const s=weeks[i].stage;if(!s)continue;g.fillStyle=STAGE_BAND[s];g.fillRect(4+i*plotW/n,0,plotW/n+0.5,H);}
 // price (log scale), candles, 10-week (dotted) and 30-week lines
 let lo=Infinity,hi=-Infinity;for(const w of weeks){lo=Math.min(lo,w.low);hi=Math.max(hi,w.high);}
 if(!(lo>0))lo=Math.max(1e-9,Math.min(...weeks.map(w=>w.close)));const L=v=>Math.log(Math.max(v,1e-9)),y=v=>top[1]-(L(v)-L(lo))/(L(hi)-L(lo)||1)*(top[1]-top[0]);
 for(let i=0;i<n;i++){const w=weeks[i],up=w.close>=w.open;g.strokeStyle=g.fillStyle=up?'#22c55e':'#ef4444';g.beginPath();g.moveTo(x(i),y(w.high));g.lineTo(x(i),y(w.low));g.stroke();const a=y(Math.max(w.open,w.close)),b=y(Math.min(w.open,w.close));g.fillRect(x(i)-bw/2,a,bw,Math.max(1,b-a));}
 const line=(key,color,dash,yy)=>{g.strokeStyle=color;g.setLineDash(dash);g.lineWidth=1.3;g.beginPath();let on=false;for(let i=0;i<n;i++){const v=weeks[i][key];if(v==null){on=false;continue;}on?g.lineTo(x(i),yy(v)):g.moveTo(x(i),yy(v));on=true;}g.stroke();g.setLineDash([]);g.lineWidth=1;};
 line('ma10',ink,[2,3],y);line('ma30','#60a5fa',[],y);
 g.fillStyle=ink;g.font='10px system-ui,sans-serif';g.textAlign='left';
 for(const v of [hi,Math.sqrt(hi*lo),lo])g.fillText(v>=1000?Math.round(v).toLocaleString():v.toPrecision(4),W-padR+4,y(v)+3);
 // Mansfield RS area around zero
 const rs=weeks.map(w=>w.mrs).filter(v=>v!=null);
 if(rs.length){const m=Math.max(1,...rs.map(Math.abs)),yr=v=>(mid[0]+mid[1])/2-v/m*(mid[1]-mid[0])/2,z=yr(0);
  g.strokeStyle=lt?'#cfc4ab':'#3f3f46';g.beginPath();g.moveTo(4,z);g.lineTo(4+plotW,z);g.stroke();
  for(let i=0;i<n;i++){const v=weeks[i].mrs;if(v==null)continue;g.fillStyle=v>=0?'rgba(74,222,128,.45)':'rgba(248,113,113,.45)';const yy=yr(v);g.fillRect(x(i)-plotW/n/2,Math.min(z,yy),plotW/n+0.5,Math.abs(yy-z));}
  g.fillStyle=ink;g.fillText(T().chartRs,8,mid[0]+9);const lv=weeks.at(-1).mrs;if(lv!=null)g.fillText(lv.toFixed(1),W-padR+4,yr(lv)+3);}
 // score line 0-10 with the 4 and 8 guides
 const ys=v=>bot[1]-v/10*(bot[1]-bot[0]);
 g.setLineDash([3,3]);for(const [v,c] of [[8,'#166534'],[4,'#7f1d1d']]){g.strokeStyle=c;g.beginPath();g.moveTo(4,ys(v));g.lineTo(4+plotW,ys(v));g.stroke();}g.setLineDash([]);
 line('score',lt?'#26231d':'#e4e4e7',[],ys);g.fillStyle=ink;g.fillText(T().chartScore,8,bot[0]+9);g.fillText(String(weeks.at(-1).score),W-padR+4,ys(weeks.at(-1).score)+3);
 g.strokeStyle=lt?'#e8dfcb':'#26262b';for(const yy of [mid[0]-3,bot[0]-3]){g.beginPath();g.moveTo(0,yy);g.lineTo(W,yy);g.stroke();}
}
