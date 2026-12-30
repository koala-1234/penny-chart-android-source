import {createJudgment,migrateLegacy,lensOf} from './judge-data.mjs';
import {judgeText,LENSES,summaryOf,priceText} from './judge-engine.mjs';
import {roseChart,signedScore} from './judge-rose.mjs';
import {weeklyStageBlock} from './weekly-stage-view.mjs';
import {buildJudgmentAiPrompt} from './judge-ai.mjs';
import {AI_APPS} from '../ai-chat.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=v=>Number.isFinite(v)?Math.round(v):'—';
const refreshIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 8V3l-4 4M20 8a8 8 0 1 0 0 9"/></svg>';
export function installJudgment({$,current,getBarsFor,fetchDaily,saveDaily,financial,shareAnalysis,drawPlan=()=>{},getAiApp=()=>AI_APPS[0][0],setAiApp=()=>{},storage=localStorage}){
 migrateLegacy(storage);
 const trigger=$('#judgeOpen'),dialog=document.createElement('dialog');
 dialog.id='judgmentDialog';dialog.setAttribute('aria-labelledby','judgmentTitle');
 dialog.innerHTML=`<div class="jd-shell">
  <header class="jd-header"><div><span class="jd-eyebrow">PENNY JUDGE</span><h2 id="judgmentTitle">판정</h2></div><button id="judgeClose" type="button" aria-label="판정 닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
  <div class="jd-toolbar"><div class="jd-lenses" role="group" aria-label="판정 관점">${LENSES.map(k=>'<button type="button" data-judge-lens="'+k+'">'+esc(judgeText().lens[k])+'</button>').join('')}</div><p id="judgeLensHint"></p></div>
  <nav class="jd-tabs" aria-label="판정 보기"><button type="button" data-judge-tab="summary" aria-pressed="true">요약</button><button type="button" data-judge-tab="plans" aria-pressed="false">가격 계획</button><button type="button" data-judge-tab="evidence" aria-pressed="false">근거 · 자료</button></nav>
  <div id="judgeBody" tabindex="0"><div id="judgeEmpty" class="jd-empty" role="status">일봉 자료를 확인하고 있습니다.</div><section id="judgeSummary" data-judge-pane="summary" hidden></section><section id="judgePlans" data-judge-pane="plans" hidden></section><section id="judgeEvidence" data-judge-pane="evidence" hidden></section></div>
  <div class="jd-ai-bar"><button id="judgeAiOpen" type="button" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2Z"/></svg><span>AI에게 분석 보완</span><span aria-hidden="true">↗</span></button></div>
  <footer class="jd-footer"><div><span id="judgeDataDate">일봉 기준 분석</span><span id="judgeStatus" role="status" aria-live="polite"></span></div><button id="judgeApply" type="button" hidden>새 결과 보기</button><button id="judgeRefresh" type="button" aria-label="판정 자료 새로고침">${refreshIcon}<span>새로고침</span></button></footer>
 </div>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s),qa=s=>[...dialog.querySelectorAll(s)],body=q('#judgeBody');
 const aiDialog=document.createElement('dialog');aiDialog.id='judgmentAiDialog';aiDialog.setAttribute('aria-labelledby','judgeAiTitle');
 aiDialog.innerHTML='<div class="jd-ai-shell"><header><div><span class="jd-eyebrow">SECOND OPINION</span><h2 id="judgeAiTitle">AI에게 분석 보완</h2></div><button id="judgeAiClose" type="button" aria-label="AI 분석 보완 닫기">×</button></header><div class="jd-ai-content"><p id="judgeAiSubject"></p><p class="jd-ai-help">차트 이미지와 현재 판정·근거·가격 계획을 함께 전달합니다. 빠진 자료와 반대 근거를 AI에게 확인합니다.</p><div class="jd-ai-apps" role="group" aria-label="분석을 보완할 AI 앱">'+AI_APPS.map(([id,name],i)=>'<button type="button" data-judge-ai-app="'+esc(id)+'"><i aria-hidden="true">'+['G','G','C','P','↗'][i]+'</i><span>'+esc(name)+'</span><b aria-hidden="true">✓</b></button>').join('')+'</div><details><summary>보낼 분석 내용 미리보기</summary><pre id="judgeAiPreview"></pre></details><p class="jd-ai-help">선택한 AI 앱을 엽니다. 요청 문구가 입력되지 않으면 AI 입력창에 붙여넣으세요. 답변은 선택한 AI 앱에서 확인할 수 있습니다.</p><p id="judgeAiError" role="status"></p></div><footer><button id="judgeAiSend" type="button">차트 + 판정 보내기 ↗</button></footer></div>';
 document.body.append(aiDialog);
 const aq=s=>aiDialog.querySelector(s),appButtons=[...aiDialog.querySelectorAll('[data-judge-ai-app]')];
 let aiBundle=null,aiPackage=AI_APPS[0][0],sending=false;
 let selected=lensOf(storage.getItem('penny.judge.lens.v1')),activeTab='summary',snapshot=null,snapshotContext=null,busy=false,requestId=0,dirty=false;
 const positions={summary:0,plans:0,evidence:0};
 const controller=createJudgment({current,getBarsFor,fetchDaily,saveDaily,financial,storage,onChange:paint});
 // One-glance summary under the timeframes: the chosen master's verdict, confidence and the reason that decides it.
 // Fixed two-line height, text ellipsised: a long answer never moves the chart. Tap opens the full judgement.
 const brief=document.createElement('button');brief.type='button';brief.id='judgeBrief';brief.dataset.side='neutral';
 brief.innerHTML='<span class="jb-top"><b class="jb-lens"></b><strong class="jb-decision"></strong><span class="jb-conf"></span><em class="jb-flag" hidden></em></span><span class="jb-why"></span>';
 $('#intervals')?.after(brief);
 const lensName=()=>judgeText().lens[lensOf(storage.getItem('penny.judge.lens.v1'))];
 function paintBrief(r){
  const b=s=>brief.querySelector(s),name=lensName(),pending=controller.pending&&!r;
  b('.jb-lens').textContent=name;
  if(pending||!r){b('.jb-decision').textContent='계산 중';b('.jb-conf').textContent='';b('.jb-flag').hidden=true;b('.jb-why').textContent='일봉으로 '+name+' 기준 판정을 계산하고 있습니다.';brief.dataset.side='neutral';brief.dataset.state='pending';return;}
  if(!r.ok){b('.jb-decision').textContent='판정 없음';b('.jb-conf').textContent='';b('.jb-flag').hidden=true;b('.jb-why').textContent=r.reason||'';brief.dataset.side='neutral';brief.dataset.state='none';return;}
  const s=summaryOf(r),earn=r.items.find(x=>x.key==='earnings');
  b('.jb-decision').textContent=r.decisionText;b('.jb-conf').textContent='신뢰 '+r.confidence+'%';
  // the earnings part of this master's method could not be read: say so instead of hiding it in the details
  const noEarn=!!earn&&earn.weight>0&&earn.long==null;
  b('.jb-flag').hidden=!noEarn;b('.jb-flag').textContent='기술적 분석만';
  b('.jb-why').textContent=s.reasons[0]||s.todo||r.say||'';
  brief.dataset.side=r.ready&&(r.side==='long'||r.side==='short')?r.side:'neutral';brief.dataset.lean=!r.ready&&(r.side==='long'||r.side==='short')?r.side:'none';brief.dataset.state='ok';
 }
 const fingerprint=r=>r?.ok?JSON.stringify([r.lens,r.time,r.price,r.decision,r.confidence,r.items]):JSON.stringify(r);
 function paint(){
  const r=controller.result;
  // The label never changes (no result text on the button, so its size never moves): the state is the colour only.
  // side = the side whose entry is ready (filled dot, tint, glow); lean = the side the direction leans to while waiting (ring dot).
  const label=lensName()+' 판정';if(trigger.textContent!==label)trigger.textContent=label;paintBrief(r);
  const side=r?.ok&&r.ready&&(r.side==='long'||r.side==='short')?r.side:'neutral',lean=r?.ok&&!r.ready&&(r.side==='long'||r.side==='short')?r.side:'none';
  if(trigger.dataset.side!==side)trigger.dataset.side=side;if(trigger.dataset.lean!==lean)trigger.dataset.lean=lean;
  trigger.setAttribute('aria-label',label+' 열기');trigger.title=r?.ok?r.decisionText:'';
  paintPlan(r,false);
  // A background answer must never replace nodes under a finger or an open control.
  if(dialog.open&&!busy&&r&&snapshot&&fingerprint(r)!==fingerprint(snapshot))q('#judgeApply').hidden=false;
 }
 function controls(){
  for(const b of qa('[data-judge-lens]'))b.setAttribute('aria-pressed',String(b.dataset.judgeLens===selected));
  q('#judgeLensHint').textContent={balanced:'추세와 진입 조건을 함께 봅니다.',minervini:'상승 추세와 변동성 수축을 봅니다.',oneil:'실적과 시장 방향을 중점으로 봅니다.',qulla:'강한 상승 뒤 좁게 쉬는 흐름을 봅니다.',stage:'주봉 1~4단계와 10줄 체크리스트를 봅니다.'}[selected];
  q('#judgeRefresh').disabled=busy;q('#judgeRefresh').setAttribute('aria-busy',String(busy));body.setAttribute('aria-busy',String(busy));
  q('#judgeAiOpen').disabled=busy||!snapshot?.ok||typeof shareAnalysis!=='function';
  q('#judgeStatus').textContent=busy?(snapshot?'이전 결과 · 새 자료 확인 중':'일봉 자료 확인 중'):snapshot?.ok?'직접 새로고침할 때 반영됩니다.':'';
 }
 function tabs(next){
  positions[activeTab]=body.scrollTop;activeTab=next;
  for(const b of qa('[data-judge-tab]'))b.setAttribute('aria-pressed',String(b.dataset.judgeTab===next));
  for(const pane of qa('[data-judge-pane]'))pane.hidden=!snapshot?.ok||pane.dataset.judgePane!==next;
  body.scrollTop=positions[next]||0;
 }
 // Minervini buys only in stage 2: which of the four stages the chart is in (a coin: price only, SEPA itself cannot be measured)
 function stageCard(st){
  const steps=['바닥','상승','천장','하락'].map((t,i)=>'<span'+(i+1===st.n?' class="on"':'')+'><i>'+(i+1)+'</i>'+t+'</span>').join('');
  return '<section class="jd-stage" data-stage="'+st.n+'"><div class="jd-stage-hd"><small>'+esc(st.label)+'</small><b>'+esc(st.name)+'</b></div><div class="jd-stage-track">'+steps+'</div><p>'+esc(st.text)+'</p>'+
   [st.note,st.approx].filter(Boolean).map(n=>'<p class="jd-stage-note">'+esc(n)+'</p>').join('')+(st.coinNote?'<p class="jd-stage-note warn">'+esc(st.coinNote)+'</p>':'')+'</section>';
 }
 function render(r,c,{reset=false}={}){const basis=c?.financialBasis;let label=q('.jd-company-basis');if(!label){label=document.createElement('p');label.className='jd-company-basis';q('.jd-toolbar').after(label);}label.hidden=!basis||basis.kind==='company';label.textContent=basis?.kind==='single'?'레버리지 ETF · 본주 '+basis.symbol+' 실적 기준 (가격·추세는 '+basis.fund+')':basis?.kind==='basket'?'레버리지 ETF · 단일 본주 없음 · 기업 실적 대체 없음':'';
  const scroll=body.scrollTop,details=new Map(qa('[data-judge-detail]').map(el=>[el.dataset.judgeDetail,el.open]));
  snapshot=r;snapshotContext=c?{...c,chartInterval:current().interval}:null;q('#judgeApply').hidden=true;
  q('#judgeEmpty').hidden=!!r?.ok;
  if(!r?.ok){q('#judgeEmpty').textContent=r?.reason||'판정 자료를 준비하고 있습니다.';for(const pane of qa('[data-judge-pane]'))pane.hidden=true;return;}
  const J=judgeText(),s=summaryOf(r),pt=v=>priceText(v,r.kr),direction=r.stage?r.stageText:'방향 중립';
  q('#judgeDataDate').textContent=c.asOf+' · 일봉 '+r.bars+'개'+(c.premarket?' · 프리장 가격 기준':'');
  q('#judgeSummary').innerHTML=`
   <div class="jd-symbol"><strong>${esc(c.name)}</strong><span>${esc(c.symbol)}</span><small>일봉 기준</small></div>
   <section class="jd-hero" data-side="${r.ready?r.side:'neutral'}"><div class="jd-hero-top"><span>${r.ready?'진입 조건 충족':'현재 판단'}</span><span class="jd-direction">${esc(direction)}</span></div><h3>${esc(r.decisionText)}</h3><p>${esc(r.say)}</p></section>
   ${r.lens==='minervini'&&r.sepaStage?stageCard(r.sepaStage):''}${r.lens==='stage'?'<div id="judgeWeekly"></div>':''}
   <div class="jd-rose-toolbar"><div role="group" aria-label="그래프 기준"><button type="button" data-rose-side="long" aria-pressed="${r.side==='long'}">롱 기준</button><button type="button" data-rose-side="short" aria-pressed="${r.side==='short'}">숏 기준</button></div><span>신뢰도 <b>${r.confidence}%</b></span></div>
   <div id="judgeRoseChart">${roseChart(r,r.side)}</div>
   <section class="jd-next"><span class="jd-section-label">다음 확인 조건</span><p>${esc(s.todo)}</p></section>
   <section class="jd-reasons"><h3>판단의 핵심</h3>${s.reasons.map((reason,i)=>'<div><span>'+String(i+1).padStart(2,'0')+'</span><p>'+esc(reason)+'</p></div>').join('')}</section>
   ${r.gates.length?'<div class="jd-caution"><strong>지금 진입을 막는 이유</strong><p>'+esc(r.gates[0])+'</p></div>':''}`;
  {const slot=q('#judgeWeekly');if(slot)try{const ws=weeklyStageBlock(c.weekly);if(ws)slot.replaceWith(ws);}catch(err){slot.textContent='주봉 단계를 그리지 못했습니다: '+err.message;}}
  for(const b of qa('[data-rose-side]'))b.onclick=()=>{const scroll=body.scrollTop;const expanded=q('.jd-rose-legend')?.open;q('#judgeRoseChart').innerHTML=roseChart(r,b.dataset.roseSide);q('.jd-rose-legend').open=!!expanded;for(const option of qa('[data-rose-side]'))option.setAttribute('aria-pressed',String(option===b));body.scrollTop=scroll;};
  q('#judgePlans').innerHTML='<div class="jd-section-heading"><h3>가격으로 보는 계획</h3><p>'+(r.action==='enter'?'진입 조건을 충족한 방향과 가격을 함께 확인하세요.':'대기 중인 참고 계획입니다. 아래 가격이 진입 신호를 뜻하지는 않습니다.')+'</p></div>'+['long','short'].map(side=>{
   const p=r.plans[side],name=side==='long'?'상승 계획':r.kr?'하락 계획 · 보유 축소 참고':'하락 계획';
   return '<section class="jd-plan" data-side="'+side+'"><div class="jd-plan-title"><h3>'+name+'</h3><span>'+(p.waiting?'가격 도달 대기':'현재 가격 기준')+'</span></div><p>'+esc(p.how)+'</p><div class="jd-entry"><span>기준 진입가</span><strong>'+pt(p.entry)+'</strong></div><dl><dt>손절 기준</dt><dd>'+pt(p.stop)+'</dd><dt>1차 목표</dt><dd>'+pt(p.target)+'</dd>'+(p.target2?'<dt>2차 목표</dt><dd>'+pt(p.target2)+'</dd>':'')+'<dt>손익비</dt><dd>1 : '+p.rr+'</dd><dt>손절 폭</dt><dd>'+p.lossPct+'%</dd></dl><div class="jd-plan-note">'+esc(p.why.join(' · '))+'<br>'+esc(p.targetName)+'</div></section>';
  }).join('');
  const f=r.facts,notes=[...r.warnings];if(c.loadError)notes.unshift('최신 조회 실패 · 저장 일봉 사용: '+c.loadError);if(c.marketMissing)notes.push('시장 자료 없음 · 새로고침으로 비교 지수 일봉을 받아주세요.');
  q('#judgeEvidence').innerHTML='<div class="jd-section-heading"><h3>판단에 사용한 자료</h3><p>'+esc(r.confidenceWhy)+'</p></div>'+
   (notes.length?'<section class="jd-data-notes"><h3>자료 상태</h3>'+notes.map(t=>'<p>'+esc(t)+'</p>').join('')+'</section>':'')+
   (r.gates.length?'<details data-judge-detail="gates"><summary>진입을 막는 이유 '+r.gates.length+'개</summary><div class="jd-detail-inner">'+r.gates.map(t=>'<p>'+esc(t)+'</p>').join('')+'</div></details>':'')+
   ['direction','entry'].map(group=>'<details data-judge-detail="'+group+'"><summary>'+esc(group==='direction'?'방향을 판단한 항목':'진입을 판단한 항목')+'</summary><div class="jd-detail-inner">'+r.items.filter(it=>it.group===group).map(it=>'<div class="jd-item"><div><strong>'+esc(it.name)+'</strong><span>비중 '+it.weight+'%</span></div><small>상승 '+(signedScore(it.long,'long')??number(it.long))+' · 하락 '+(signedScore(it.short,'short')??number(it.short))+'</small><p>'+esc(it.text||'자료 없음')+'</p></div>').join('')+'</div></details>').join('')+
   '<details data-judge-detail="facts"><summary>가격 · 이동평균 · 비교 지수</summary><dl class="jd-facts">'+[['종가',pt(r.price)],['52주 고가 / 저가',pt(f.high52)+' / '+pt(f.low52)],['50 / 150 / 200일선',[f.sma50,f.sma150,f.sma200].map(pt).join(' / ')],['20EMA / ATR',pt(f.ema20)+' / '+pt(f.atr)],['20EMA 이격',f.stretchAtr+' ATR'],['비교 지수',c.indexSymbol+(c.indexDate?' · '+c.indexDate:' · 자료 없음')]].map(([a,b])=>'<dt>'+a+'</dt><dd>'+esc(b)+'</dd>').join('')+'</dl></details>';
  for(const el of qa('[data-judge-detail]'))if(details.has(el.dataset.judgeDetail))el.open=details.get(el.dataset.judgeDetail);
  for(const pane of qa('[data-judge-pane]'))pane.hidden=pane.dataset.judgePane!==activeTab;
  body.scrollTop=reset?0:scroll;controls();
 }
 async function run(options={}){
  const id=++requestId;busy=true;controls();
  try{const r=await controller.compute(options);if(id!==requestId||!dialog.open||!r)return;render(r,controller.context,{reset:!!options.reset});return r;}
  finally{if(id===requestId){busy=false;controls();}}
 }
 function open(){
  if(dialog.open)return;
  $('#sheet')?.close();selected=lensOf(storage.getItem('penny.judge.lens.v1'));q('#judgmentTitle').textContent=judgeText().lens[selected]+' 판정';activeTab='summary';for(const k of Object.keys(positions))positions[k]=0;
  snapshot=null;snapshotContext=null;q('#judgeDataDate').textContent='일봉 기준 분석';q('#judgeEmpty').hidden=false;q('#judgeEmpty').textContent='일봉 자료를 확인하고 있습니다.';q('#judgeApply').hidden=true;for(const p of qa('[data-judge-pane]'))p.hidden=true;
  for(const b of qa('[data-judge-tab]'))b.setAttribute('aria-pressed',String(b.dataset.judgeTab==='summary'));
  controls();dialog.showModal();body.scrollTop=0;void run({load:true,reset:true});
 }
 function closeAi(){if(!aiDialog.open)return false;aiDialog.close();q('#judgeAiOpen').focus({preventScroll:true});return true;}
 function close(){if(closeAi())return true;if(!dialog.open)return false;++requestId;busy=false;dialog.close();trigger.focus({preventScroll:true});if(dirty){dirty=false;controller.schedule();}return true;}
 function schedule(){if(dialog.open){dirty=true;return;}controller.schedule();}
 q('#judgeClose').onclick=close;
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 // Deliberate close and Android Back only. Scroll gestures and backdrop taps never dismiss this screen.
 for(const b of qa('[data-judge-lens]'))b.onclick=()=>{if(selected===b.dataset.judgeLens)return;selected=b.dataset.judgeLens;storage.setItem('penny.judge.lens.v1',selected);q('#judgmentTitle').textContent=judgeText().lens[selected]+' 판정';controls();paint();void run({reset:true});};
 for(const b of qa('[data-judge-tab]'))b.onclick=()=>tabs(b.dataset.judgeTab);
 q('#judgeRefresh').onclick=()=>void run({refresh:true});
 q('#judgeApply').onclick=()=>{if(controller.result?.ok){render(controller.result,controller.context);controls();}else void run();};
 q('#judgeAiOpen').onclick=()=>{
  if(!snapshot?.ok||!snapshotContext||busy)return;
  aiBundle={result:snapshot,context:snapshotContext,prompt:buildJudgmentAiPrompt({result:snapshot,context:snapshotContext})};
  const saved=getAiApp();aiPackage=AI_APPS.some(([id])=>id===saved)?saved:AI_APPS[0][0];
  for(const b of appButtons)b.setAttribute('aria-pressed',String(b.dataset.judgeAiApp===aiPackage));
  aq('#judgeAiSubject').textContent=snapshotContext.name+' · '+snapshotContext.symbol+' / '+snapshot.lensName;
  aq('#judgeAiPreview').textContent=aiBundle.prompt;aq('#judgeAiError').textContent='';aq('#judgeAiSend').disabled=false;sending=false;aiDialog.showModal();
 };
 for(const b of appButtons)b.onclick=()=>{aiPackage=b.dataset.judgeAiApp;for(const option of appButtons)option.setAttribute('aria-pressed',String(option===b));};
 aq('#judgeAiClose').onclick=closeAi;aiDialog.addEventListener('cancel',e=>{e.preventDefault();closeAi();});
 aq('#judgeAiSend').onclick=async()=>{
  if(sending||!aiBundle)return;sending=true;aq('#judgeAiSend').disabled=true;aq('#judgeAiError').textContent='';
  try{await shareAnalysis({...aiBundle,pkg:aiPackage});setAiApp(aiPackage);closeAi();}
  catch(e){aq('#judgeAiError').textContent=String(e?.message||e);}
  finally{sending=false;aq('#judgeAiSend').disabled=false;}
 };
 trigger.onclick=open;brief.onclick=open;
 // 타점: the long and short plans of this judgement (entry · stop · targets) as lines on the chart. Fixed label; on/off and
 // the leaning side are colour only. Only a result computed for the symbol on screen is drawn.
 // (function declarations only: paint() can run before this point)
 function planOn(){return storage.getItem('penny.judge.plan.v1')==='1';}
 function paintPlan(r,announce){
  const planBtn=$('#judgePlan');if(!planBtn)return;
  const on=planOn(),mine=r?.ok&&r.plans&&controller.context?.symbol===current()?.symbol;
  const side=mine&&(r.side==='long'||r.side==='short')?r.side:'neutral';
  if(planBtn.dataset.on!==(on?'1':'0'))planBtn.dataset.on=on?'1':'0';if(planBtn.dataset.side!==side)planBtn.dataset.side=side;
  planBtn.setAttribute('aria-pressed',String(on));
  drawPlan(on&&mine?r:null,announce&&on);
 }
 if($('#judgePlan'))$('#judgePlan').onclick=()=>{storage.setItem('penny.judge.plan.v1',planOn()?'0':'1');paintPlan(controller.result,true);if(planOn()&&!controller.result)controller.schedule();};

 document.addEventListener('penny:judge-data',schedule);document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
 function setLens(lens){storage.setItem('penny.judge.lens.v1',lensOf(lens));controller.invalidate();paint();controller.schedule();}
 return {schedule,setLens,lensName,compute:options=>dialog.open?run(options):controller.compute(options),open,close,get last(){return dialog.open?snapshot||controller.result:controller.result;},get isOpen(){return dialog.open;}};
}
