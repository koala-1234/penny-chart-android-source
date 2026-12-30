import {SECTORS,loadRotationData} from './sector-rotation-model.mjs';
import {rotationView} from './rotation-view.mjs';
import {ICONS,QUADRANTS,tint} from './sector-table-style.mjs';
import {bilingualQuadrant} from './rotation-labels.mjs';
export function tableView(result,days=12){
 if(![6,12].includes(days))throw Error('6일 또는 12일을 선택하세요');
 const view=rotationView(result,{period:'daily',tail:days,range:252});
 const rows=view.rows.map((row,i)=>({...row,icon:ICONS[i],point:row.trail.at(-1),color:'#a0a0a0'}));
 for(const [state,color]of Object.entries(QUADRANTS)){
  const group=rows.filter(r=>!r.stale&&r.point?.quadrant===state);
  group.forEach((row,i)=>row.color=tint(color,i,group.length));
 }
 const order=['주도','둔화','소외','개선'];
 rows.sort((a,b)=>{const rank=r=>r.stale||!r.point?4:order.indexOf(r.point.quadrant);return rank(a)-rank(b)||a.symbol.localeCompare(b.symbol);});
 return {...view,rows};
}
export function initSectorTable({host,request}){
 const section=document.createElement('section');section.id='campusTab';section.className='sector-table-panel';
 section.innerHTML='<div class="sector-table-heading"><div><span class="campus-eyebrow">SECTOR ROTATION · SPY</span><h2>미국 섹터 흐름</h2></div><button class="rotation-refresh" type="button">저장 자료 재분석</button></div><div class="sector-days" role="group" aria-label="섹터 비교 기간"><button type="button" data-days="6" aria-pressed="false">6일</button><button type="button" data-days="12" aria-pressed="true">12일</button></div><p class="rotation-status" role="status"></p><div class="rotation-table-wrap"><table aria-label="미국 섹터 흐름"><thead><tr><th scope="col">섹터</th><th scope="col">분면</th><th scope="col">수정종가</th><th scope="col" class="sector-change-heading">12일 등락</th><th scope="col">상대강도</th><th scope="col">모멘텀</th></tr></thead><tbody></tbody></table></div>';
 host.append(section);const q=s=>section.querySelector(s);let result=null,days=12,busy=false,loaded=false,generation=0,progress='';
 try{const value=Number(localStorage.getItem('penny.sector.days'));if([6,12].includes(value))days=value;}catch{}
 function draw(){
  const view=tableView(result,days);section.dataset.asOf=view.asOf||'';section.dataset.days=String(days);
  for(const button of section.querySelectorAll('[data-days]'))button.setAttribute('aria-pressed',String(Number(button.dataset.days)===days));
  q('.sector-change-heading').textContent=days+'일 등락';q('tbody').replaceChildren();
  const fmt=n=>Number.isFinite(n)?n.toFixed(2):'—';
  for(const row of view.rows){
   const tr=document.createElement('tr');tr.dataset.symbol=row.symbol;tr.dataset.state=!row.point?'missing':row.stale?'stale':row.point.quadrant;tr.style.setProperty('--sector',row.color);tr.style.setProperty('--sector-wash',row.color+'14');
   const name=document.createElement('th');name.scope='row';name.className='sector-name';
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','-12 -12 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('sector-icon');
   const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',row.icon);svg.append(path);
   const label=document.createElement('span'),title=document.createElement('strong'),symbol=document.createElement('small');title.textContent=row.name;symbol.textContent=row.symbol;label.append(title,symbol);name.append(svg,label);tr.append(name);
   const values=[!row.point?'자료 부족':row.stale?'기준일 불일치':bilingualQuadrant(row.point.quadrant),fmt(row.close),Number.isFinite(row.change)?(row.change>=0?'+':'')+row.change.toFixed(2)+'%':'—',fmt(row.point?.x),fmt(row.point?.y)];
   values.forEach((value,i)=>{const td=document.createElement('td');td.textContent=value;if(i===0)td.className='sector-state';if(i===2){td.className='sector-change';td.dataset.sign=row.change>0?'up':row.change<0?'down':'flat';}tr.append(td);});
   q('tbody').append(tr);
  }
  const failed=Object.values(result?.status||{}).filter(s=>s.error).length,ready=view.rows.filter(r=>r.point&&!r.stale).length;
  q('.rotation-status').textContent=busy?progress:(view.asOf||'기준일 없음')+' · '+days+'거래일 비교 · '+ready+'/11 섹터 · 완료 일봉'+(failed?' · 최신 조회 실패 '+failed:'');q('.rotation-refresh').disabled=busy;
 }
 async function refresh(){
  if(busy)return;const job=++generation;busy=true;progress='저장된 일봉 확인 중…';draw();
  try{
   const before=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const guarded=(method,args)=>{if(job!==generation)throw Error('조회 중지');return request(method,args);};
   const next=await loadRotationData(guarded,'휴대폰 공용 저장 자료',{before,count:500,refresh:false,onProgress:text=>{if(job===generation){progress=text+' 확인 중…';q('.rotation-status').textContent=progress;}},onData:data=>{if(job===generation){result=data;draw();}}});
   if(job===generation){result=next;loaded=true;}
  }catch(error){if(job===generation)progress=error.message;}
  finally{if(job===generation){busy=false;draw();}}
 }
 for(const button of section.querySelectorAll('[data-days]'))button.onclick=()=>{days=Number(button.dataset.days);try{localStorage.setItem('penny.sector.days',String(days));}catch{}draw();};
 q('.rotation-refresh').onclick=()=>void refresh();draw();
 return {activate:()=>{if(!loaded&&!busy)void refresh();},refresh,pause:()=>{if(busy){generation++;busy=false;loaded=false;draw();}}};
}
