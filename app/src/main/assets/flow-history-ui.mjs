// Shared PC / Android flow history. Values remain shares, with investor and program venues kept separate.
// 2.8.60 (user, with PC 3.2.109): per-stock flow no longer pops up or notifies; it is listed in the 알림 tab (filter 수급), one card
// per stock and data day with the newest numbers. Only 특이 수급동향 (row.unusual, judged by the PC, see flow-signal.mjs) pops up.
import {flowAmounts,wonText} from './flow-signal.mjs';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?null:Number(v);
const number=v=>{const n=num(v);return n===null?'—':(n>0?'+':'')+n.toLocaleString('ko-KR');};
const sideClass=v=>{const n=num(v);return n===null||n===0?'':n>0?'fh-buy':'fh-sell';};
const when=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString('ko-KR',{hour12:false}):'';};
const clock=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false}):'';};
export function recordFromAlarm(body,event={}){
 if(body.interval!=='flow')return null;
 return {id:String(body.historyId||'relay-'+event.id),provider:body.provider||'toss',symbol:String(body.symbol||''),...(body.name?{name:String(body.name)}:{}),title:String(body.title||'수급 정보'),message:String(body.text||body.message||''),date:String(body.time||''),receivedAt:Number(event.ts)||Date.now(),flow:body.flow||null,...(body.unusual?{unusual:body.unusual}:{})};
}
// The same numbers for the same symbol are one piece of news: older PCs sent them again whenever an unrelated field moved.
const sameNews=r=>[r.provider||'toss',r.symbol,r.message].join('|');
export const isSameFlow=(a,b)=>!!a&&!!b&&(String(a.id)===String(b.id)||sameNews(a)===sameNews(b));
export function mergeFlowRecords(current,incoming,limit=1000){
 const rows=new Map();
 for(const r of [...current,...incoming]){if(!r||!r.id||!r.symbol)continue;const k=sameNews(r),prior=rows.get(k);
  if(!prior||(Number(r.receivedAt)||0)<(Number(prior.receivedAt)||0))rows.set(k,r);}   // keep the first arrival
 return [...rows.values()].sort((a,b)=>(Number(b.receivedAt)||0)-(Number(a.receivedAt)||0)).slice(0,limit);
}
let nameLookup=null;
export function setFlowNameLookup(fn){nameLookup=typeof fn==='function'?fn:null;}
const flowName=row=>{if(row?.name)return row.name;try{const n=nameLookup?.(row?.symbol);return n&&n!==row?.symbol?n:'';}catch{return '';}};
const source=row=>row?.unusual?'':String(row?.title||'').replace(/^수급 자료 도착\s*·?\s*/,'').trim();
const priceOf=row=>num(row?.flow?.price)??num(row?.unusual?.price);
const dataDate=row=>row?.flow?.investor?.date||row?.flow?.program?.date||row?.date||'';
const provisional=row=>!!(row?.flow?.investor?.provisional||row?.flow?.program?.provisional);
const sideTitle=u=>u?.side==='sell'?'외인·기관 쌍끌이 매도':'외인·기관 쌍끌이 매수';
const nameHtml=row=>{const n=flowName(row);return '<strong>'+esc(n||row.symbol)+'</strong>'+(n?'<span class="fh-code">'+esc(row.symbol)+'</span>':'');};
const stat=(label,shares,won)=>'<div class="fh-stat"><span>'+esc(label)+'</span><b class="'+sideClass(shares)+'">'+esc(number(shares))+'<small>주</small></b>'+(won===null||won===undefined?'':'<em class="'+sideClass(won)+'">≈ '+esc(wonText(won))+'</em>')+'</div>';
function flowCard(g){
 const r=g.r,f=r.flow||{},inv=f.investor||{},won=flowAmounts(f,priceOf(r))||{},hot=g.unusual?.unusual;
 const b=document.createElement('button');b.type='button';b.className='fh-row fh-flow'+(hot?' fh-hot':'');
 b.innerHTML='<div class="fh-top"><em>수급</em>'+nameHtml(r)+(hot?'<i class="fh-tag '+(hot.side==='sell'?'fh-sell':'fh-buy')+'">'+esc(sideTitle(hot))+'</i>':'')+'<time>'+esc(clock(g.t))+(g.n>1?' · '+g.n+'회 갱신':'')+'</time></div>'+
  (r.flow?'<div class="fh-stats">'+stat('외국인',inv.foreign,won.foreign)+stat('기관',inv.institution,won.institution)+stat('개인',inv.individual,won.individual)+stat('프로그램',f.program?.total,won.program)+'</div>':'<span class="fh-msg">'+esc(r.message)+'</span>')+
  '<div class="fh-foot">'+esc(dataDate(r))+' · '+(provisional(r)?'잠정':'확정')+(source(r)?' · '+esc(source(r)):'')+'</div>';
 b.onclick=()=>openFlowDetails(r,g.rows);return b;
}
// 2.8.58: one time-ordered list of everything that rang (price, drawing and PC alarms, and flow news) with a kind filter
export function renderAlarmTimeline(host,{flow=[],price=[],filter='all',limit=60,when:fmtWhen,onPrice}={}){
 if(!host)return;installStyle();host.replaceChildren();
 // PC flow notices also landed in the price history (name '수급 자료 도착 ·…', '상향 돌파'): they are flow rows, not price alarms.
 // 2.8.59: one row per symbol and data day (the newest), with the count. 2.8.60: every row of the group kept for the detail.
 const groups=new Map();for(const r of (filter==='price'?[]:flow)){const k=(r.symbol||'')+'|'+(dataDate(r)||String(new Date(Number(r.receivedAt)||0).toDateString()));const g=groups.get(k),t=Number(r.receivedAt)||0;if(!g)groups.set(k,{kind:'flow',t,r,n:1,rows:[r],unusual:r.unusual?r:null});else{g.n++;g.rows.push(r);if(r.unusual&&!g.unusual)g.unusual=r;if(t>g.t){g.t=t;g.r=r;}}}
 const items=[...(filter==='flow'?[]:price.filter(h=>!/^수급 자료 도착/.test(String(h.name||h.label||''))).map(h=>({kind:'price',t:Number(new Date(h.time))||0,h}))),...groups.values()].sort((a,b)=>b.t-a.t);
 if(!items.length){const p=document.createElement('div');p.className='empty';p.textContent=filter==='flow'?'PC에서 받은 수급 기록이 여기에 쌓입니다. 특이 수급동향만 팝업과 알림으로 알려 드립니다.':filter==='price'?'발동한 가격·그림 알림이 여기에 쌓입니다.':'울린 알림이 시간순으로 여기에 쌓입니다.';host.append(p);return;}
 let lastDay='';
 for(const it of items.slice(0,limit)){
  const d=new Date(it.t),dayKey=Number.isFinite(d.getTime())?d.toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'short'}):'';
  if(dayKey&&dayKey!==lastDay){lastDay=dayKey;const h=document.createElement('div');h.className='fh-day';h.textContent=dayKey;host.append(h);}
  if(it.kind==='flow'){host.append(flowCard(it));continue;}
  const b=document.createElement('button');b.type='button';b.className='fh-row fh-price';
  const time=Number.isFinite(d.getTime())?d.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false}):'';
  const h=it.h;b.innerHTML='<em>가격</em><strong>'+esc(h.name||h.symbol)+'</strong><time>'+esc(time)+'</time><span>'+esc(fmtWhen?fmtWhen(h):'')+'</span>';b.onclick=()=>onPrice?.(h);
  host.append(b);
 }
 if(items.length>limit){const more=document.createElement('button');more.type='button';more.className='textbtn fh-more';more.textContent='더 보기 · 전체 '+items.length+'건';more.onclick=()=>renderAlarmTimeline(host,{flow,price,filter,limit:limit+60,when:fmtWhen,onPrice});host.append(more);}
}
function details(row,same=[]){
 const f=row.flow||{},inv=f.investor,pro=f.program,won=flowAmounts(f,priceOf(row))||{},hasWon=priceOf(row)!==null,u=row.unusual||same.find(r=>r.unusual)?.unusual;
 const tr=(label,shares,amount)=>'<tr><th>'+esc(label)+'</th><td class="'+sideClass(shares)+'">'+esc(number(shares))+'</td>'+(hasWon?'<td class="'+sideClass(amount)+'">'+esc(amount===null||amount===undefined?'—':wonText(amount))+'</td>':'')+'</tr>';
 const head='<tr><th></th><th>순매수 (주)</th>'+(hasWon?'<th>추정 금액</th>':'')+'</tr>';
 let html='<div class="fh-name">'+nameHtml(row)+'</div><p class="fh-meta">'+esc([dataDate(row),provisional(row)?'잠정':'확정',source(row),'받은 시각 '+when(row.receivedAt)].filter(Boolean).join(' · '))+'</p>'+
  (u?'<p class="fh-banner '+(u.side==='sell'?'fh-sell':'fh-buy')+'">특이 수급동향 · '+esc(sideTitle(u))+' · 합계 '+esc(wonText(u.total))+'</p>':'');
 if(inv)html+='<h4>투자자별 순매수 <small>'+esc(f.venue?.investor||'KRX+NXT')+'</small></h4><table class="fh-table">'+head+tr('외국인',inv.foreign,won.foreign)+tr('기관',inv.institution,won.institution)+tr('개인',inv.individual,won.individual)+'</table>';
 if(pro)html+='<h4>프로그램 순매수 <small>'+esc(f.venue?.program||'KRX')+'</small></h4><table class="fh-table">'+head+tr('차익',pro.arbitrage,null)+tr('비차익',pro.nonArbitrage,null)+tr('합계',pro.total,won.program)+'</table>';
 if(!inv&&!pro&&row.message)html+='<p>'+esc(row.message)+'</p>';
 const steps=same.filter(r=>r.flow).sort((a,b)=>(Number(a.receivedAt)||0)-(Number(b.receivedAt)||0));
 if(steps.length>1)html+='<h4>받은 값 변화 <small>주</small></h4><div class="fh-scroll"><table class="fh-table fh-steps"><tr><th>받은 시각</th><th>외국인</th><th>기관</th><th>프로그램</th></tr>'+
  steps.slice(-40).reverse().map(r=>'<tr'+(r.unusual?' class="fh-hotrow"':'')+'><th>'+esc(clock(r.receivedAt))+'</th><td class="'+sideClass(r.flow.investor?.foreign)+'">'+esc(number(r.flow.investor?.foreign))+'</td><td class="'+sideClass(r.flow.investor?.institution)+'">'+esc(number(r.flow.investor?.institution))+'</td><td class="'+sideClass(r.flow.program?.total)+'">'+esc(number(r.flow.program?.total))+'</td></tr>').join('')+'</table></div>';
 return html+'<p class="fh-meta">수신 당시의 기록입니다. 잠정치는 이후 달라질 수 있습니다.'+(hasWon?' 금액은 주식 수 × 받은 시점의 PC 차트 가격으로 추정한 값입니다.':'')+'</p>';
}
export function openFlowDetails(row,same=[]){
 installStyle();const d=document.createElement('dialog');d.className='fh-dialog';const n=flowName(row);
 d.innerHTML='<div class="fh-heading"><h3>'+esc((n||row.symbol)+' 수급')+'</h3><button type="button" aria-label="닫기">×</button></div>'+details(row,same);
 d.querySelector('button').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();
}
export function renderFlowHistory(host,rows,limit=60){renderAlarmTimeline(host,{flow:rows,filter:'flow',limit});}
// 2.8.60: only 특이 수급동향 pops up (stays until closed, at most three; the oldest goes). Ordinary flow returns without a card.
export function showFlowPopup(row){
 const u=row?.unusual;if(!u)return false;installStyle();
 let host=document.querySelector('#flowPopups');if(!host){host=document.createElement('div');host.id='flowPopups';host.setAttribute('aria-live','polite');document.body.append(host);}
 const inv=row.flow?.investor||{},change=num(u.change),side=u.side==='sell'?'fu-sell':'fu-buy';
 const card=document.createElement('section');card.className='fu-card '+side;
 card.innerHTML='<div class="fu-head"><span class="fu-badge">특이 수급동향</span><strong>'+esc(sideTitle(u))+'</strong><time>'+esc(u.at||clock(row.receivedAt))+(inv.provisional?' · 잠정':'')+'</time><button class="fu-close" type="button" aria-label="수급 팝업 닫기">×</button></div>'+
  '<div class="fu-name">'+nameHtml(row)+(change===null?'':'<em class="'+(change>0?'fh-buy':change<0?'fh-sell':'')+'">'+esc((change>0?'+':'')+change.toFixed(2)+'%')+'</em>')+'</div>'+
  '<div class="fu-rows"><span>외국인</span><b class="'+sideClass(u.foreign)+'">'+esc(wonText(u.foreign))+'</b><span>기관</span><b class="'+sideClass(u.institution)+'">'+esc(wonText(u.institution))+'</b><span>합계</span><b class="fu-total '+sideClass(u.total)+'">'+esc(wonText(u.total))+'</b></div>'+
  '<p class="fu-note">주식 수 × 현재가로 추정한 잠정치입니다. 투자 판단의 참고용입니다.</p><div class="fu-actions"><button class="fu-detail" type="button">상세</button><button class="fu-all" type="button">알림 탭에서 보기</button></div>';
 const remove=()=>card.remove();card.querySelector('.fu-close').onclick=remove;card.querySelector('.fu-detail').onclick=()=>{openFlowDetails(row,[row]);remove();};card.querySelector('.fu-all').onclick=()=>{document.querySelector('[data-view="alerts"]')?.click();remove();};
 host.append(card);while(host.children.length>3)host.firstElementChild.remove();return true;
}
function installStyle(){
 if(document.querySelector('#flowHistoryStyle'))return;const s=document.createElement('style');s.id='flowHistoryStyle';
 s.textContent=`
 .fh-buy,:is(.fh-row,.fh-dialog,.fu-card) .fh-buy{color:#f0616d}.fh-sell,:is(.fh-row,.fh-dialog,.fu-card) .fh-sell{color:#5b9cf6}
 body.light .fh-buy,body.light :is(.fh-row,.fh-dialog,.fu-card) .fh-buy{color:#c4202e}body.light .fh-sell,body.light :is(.fh-row,.fh-dialog,.fu-card) .fh-sell{color:#1a5fc8}
 .fh-meta{color:var(--muted,#969da8);font-size:12px;line-height:1.55}.fh-code{font-size:11.5px;color:var(--muted,#969da8);font-variant-numeric:tabular-nums;font-weight:400}
 .fh-row{display:block;width:100%;box-sizing:border-box;text-align:left;padding:10px 12px;margin:4px 0;border:1px solid var(--line,#454950);border-radius:10px;background:var(--panel,#202329);color:inherit;cursor:pointer}
 .fh-day{margin:14px 2px 4px;font-size:12px;font-weight:600;color:var(--muted,#969da8)}
 .fh-row.fh-price{display:grid;grid-template-columns:auto 1fr auto;gap:4px 8px;align-items:center}
 .fh-row em{font-style:normal;font-size:11px;font-weight:600;padding:2px 7px;border-radius:999px;background:#2f6fc433;color:#8db8ff;flex:none}
 body.light .fh-row em{color:#1a5fc8}
 .fh-row.fh-price em{background:#e0a23a33;color:#f0c27a}body.light .fh-row.fh-price em{color:#8a5a00}
 .fh-row strong{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
 .fh-row time{font-size:12px;color:var(--muted,#969da8);font-variant-numeric:tabular-nums}
 .fh-row.fh-price span{grid-column:1/-1;font-size:12px;line-height:1.5;color:var(--muted,#c3c8d0)}
 .fh-row.fh-hot{border-color:#f0616d66;box-shadow:inset 3px 0 0 #f0616d}
 .fh-top{display:flex;align-items:center;gap:6px;min-width:0}.fh-top time{margin-left:auto;flex:none}
 .fh-tag{flex:none;font-style:normal;font-size:10.5px;font-weight:600;padding:1px 6px;border-radius:8px;background:#f0616d22}.fh-tag.fh-sell{background:#5b9cf622}
 .fh-stats{display:grid;grid-template-columns:1fr 1fr;gap:5px 14px;margin-top:8px}
 .fh-stat{display:grid;grid-template-columns:auto 1fr;align-items:baseline;column-gap:6px;min-width:0}
 .fh-stat>span{font-size:12px;color:var(--muted,#9aa0a8)}
 .fh-stat>b{justify-self:end;font-size:13.5px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
 .fh-stat>b small{font-size:10.5px;font-weight:400;color:var(--muted,#8f959e);margin-left:1px}
 .fh-stat>em{grid-column:2;justify-self:end;font-style:normal;font-size:11.5px;font-variant-numeric:tabular-nums;padding:0;background:none;opacity:.9}
 .fh-msg{display:block;margin-top:6px;font-size:12px;color:var(--muted,#c3c8d0)}
 .fh-foot{margin-top:7px;font-size:11px;color:var(--muted,#8a909a)}
 .fh-more{display:block;margin:8px auto}
 .fh-heading{display:flex;gap:12px;justify-content:space-between;align-items:center}.fh-heading h3{margin:0;font-size:16px}
 .fh-heading button{font-size:22px;min-width:40px;min-height:40px;background:transparent;border:0;color:inherit;cursor:pointer}
 .fh-dialog{box-sizing:border-box;width:min(460px,94vw);max-height:85vh;overflow:auto;background:var(--panel,#202329);color:var(--text,#f2f4f8);border:1px solid var(--line,#626872);border-radius:16px;padding:16px 18px}
 .fh-dialog::backdrop{background:#0008}
 .fh-name{display:flex;align-items:baseline;gap:8px;margin-top:6px}.fh-name strong{font-size:18px}
 .fh-dialog h4{margin:16px 0 6px;font-size:13px}.fh-dialog h4 small{font-weight:400;color:var(--muted,#8f959e);margin-left:4px}
 .fh-banner{margin:10px 0 0;padding:8px 10px;border-radius:8px;background:#f0616d1c;font-size:13px;font-weight:600}.fh-banner.fh-sell{background:#5b9cf61c}
 .fh-table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
 .fh-table th,.fh-table td{padding:7px 4px;border-bottom:1px solid var(--line,#ffffff15);text-align:right;white-space:nowrap}
 .fh-table th:first-child{text-align:left;font-weight:500}.fh-table tr:first-child th{font-size:11.5px;font-weight:500;color:var(--muted,#8f959e)}
 .fh-table td{font-weight:600}.fh-steps tr.fh-hotrow th:first-child{color:#f0616d}
 .fh-scroll{max-height:240px;overflow:auto}
 #flowPopups{position:fixed;left:12px;right:12px;bottom:84px;z-index:2147483000;max-width:520px;margin:0 auto;display:flex;flex-direction:column;gap:8px}
 .fu-card{box-sizing:border-box;padding:11px 13px 10px;background:var(--panel,#1d1e22);color:var(--text,#eceef1);border:1px solid var(--line,#3a3d44);border-left:4px solid #f0616d;border-radius:12px;box-shadow:0 10px 30px #0009;font-size:13px}
 .fu-card.fu-sell{border-left-color:#5b9cf6}
 .fu-head{display:flex;align-items:center;gap:7px;min-width:0}
 .fu-badge{flex:none;font-size:11px;font-weight:700;padding:2px 7px;border-radius:8px;background:#f0616d26;color:#ff8f98}
 .fu-card.fu-sell .fu-badge{background:#5b9cf626;color:#8db8ff}body.light .fu-badge{color:#c4202e}body.light .fu-card.fu-sell .fu-badge{color:#1a5fc8}
 .fu-head strong{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
 .fu-head time{margin-left:auto;flex:none;font-size:11px;color:var(--muted,#9aa0a8);font-variant-numeric:tabular-nums}
 .fu-close{flex:none;width:32px;height:32px;padding:0;border:0;background:transparent;color:var(--muted,#aeb3ba);font-size:20px;line-height:1;cursor:pointer}
 .fu-name{display:flex;align-items:baseline;gap:7px;margin:6px 0}.fu-name strong{font-size:17px}.fu-name em{font-style:normal;font-weight:600;font-variant-numeric:tabular-nums}
 .fu-rows{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;font-variant-numeric:tabular-nums}.fu-rows span{color:var(--muted,#9aa0a8)}
 .fu-rows b{justify-self:end;font-size:14px}.fu-rows .fu-total{font-size:15.5px}
 .fu-note{margin:7px 0 8px;font-size:11.5px;color:var(--muted,#858b93)}
 .fu-actions{display:flex;gap:6px}.fu-actions button{min-height:32px;padding:0 12px;border-radius:8px;font-size:12.5px;border:1px solid var(--line,#3a3f48);background:transparent;color:inherit;cursor:pointer}
 .fh-filter{display:flex;gap:6px;margin:6px 0 2px}.fh-filter button{flex:0 0 auto;padding:6px 14px;border-radius:999px;border:1px solid var(--line,#454950);background:transparent;color:inherit;font-size:13px}.fh-filter button[aria-pressed=true]{background:var(--text,#f2f4f8);color:var(--bg,#14171c);border-color:var(--text,#f2f4f8)}
 `;document.head.append(s);
}
