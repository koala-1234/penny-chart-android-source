import {initMarketState} from './compass/market-state-ui.mjs';
import {initSectorTable} from './compass/sector-table.mjs';
import {observeTones} from './compass/market-tone.mjs';
import {compassRequest} from './compass-data.mjs';
import {PACKS} from './packs.mjs';
import {stockCall} from './data.mjs';
const RATING={'extreme fear':'극단적 공포',fear:'공포',neutral:'중립',greed:'탐욕','extreme greed':'극단적 탐욕'};
function sentimentRow(label,value,note){const row=document.createElement('div');row.className='market-stat';const a=document.createElement('span'),b=document.createElement('strong');a.textContent=label;b.textContent=value;row.append(a,b);if(note)row.dataset.detail=note;return row;}
// Same as the PC compass: one 공포·탐욕 row inside the ⑤ 변동성·시장 심리 card, with the AAII link under the card. The card is
// redrawn by the market view, so the row is put back whenever it disappears.
function sentiment(host){
 const box=host.querySelector('.market-vix');if(!box)return;
 let fear=sentimentRow('공포·탐욕','불러오는 중…'),loading=false;
 const help=host.closest('#compassView').querySelector('#compassHelp'),detail=document.createElement('p');help.append(detail);
 const links=document.createElement('div');links.className='sentiment-links';links.innerHTML='<button type="button" class="market-link aaii-link">AAII 투자자 심리 보기 ↗</button><button type="button" class="market-link sentiment-refresh">심리 새로고침</button>';
 const place=()=>{if(fear.parentElement!==box)box.append(fear);if(links.parentElement!==help)help.append(links);detail.textContent=fear.dataset.detail?'공포·탐욕 · '+fear.dataset.detail:'';};
 new MutationObserver(place).observe(box,{childList:true});place();
 const draw=(f,stale,error)=>{const next=f?sentimentRow('공포·탐욕',String(Math.round(f.score))+' · '+(RATING[String(f.rating).toLowerCase()]||f.rating),(RATING[String(f.rating).toLowerCase()]||f.rating)+' · '+(stale?'저장값 '+String(f.date).slice(0,10)+' · ':'CNN · ')+'어제 '+Math.round(f.previousClose)+' · 1주 전 '+Math.round(f.week)+' · 1달 전 '+Math.round(f.month)+(error?' · 최신 조회 실패':'')):sentimentRow('공포·탐욕','—',error||'불러오지 못했습니다');fear.replaceWith(next);fear=next;place();};
 const load=async(force=false)=>{if(loading)return;loading=true;let saved;try{saved=JSON.parse(localStorage.getItem('penny.compass.sentiment')||'null');if(saved)draw(saved.value,true);if(!force&&saved&&Date.now()-saved.at<30*60e3){draw(saved.value,false);return;}const value=await stockCall('fearGreed');localStorage.setItem('penny.compass.sentiment',JSON.stringify({at:Date.now(),value}));draw(value,false);}catch(e){draw(saved?.value,!!saved,e.message);}finally{loading=false;}};
 links.querySelector('.sentiment-refresh').onclick=()=>void load(true);
 links.querySelector('.aaii-link').onclick=()=>globalThis.PennyNative?.openAaii?.();void load();
}
export function installCompass(host){
 let market,rotation,initialized=false;
 host.innerHTML='<div id="mobileMarket"></div><div id="mobileRotation"></div><details id="compassHelp"><summary>설명 · 자료 기준</summary><div class="mobile-metric-help"></div></details>';
 window.__pauseCompass=()=>{market?.pause();rotation?.pause();};
 window.__openCompass=()=>{
  if(!initialized){initialized=true;
   const packs=[['sp500','S&P 500'],['nasdaq100','나스닥 100'],['dow30','다우 30']].map(([id,name])=>({id,name,symbols:PACKS[id]||[],asOf:'앱 내 고정 구성'}));
   market=initMarketState(host.querySelector('#mobileMarket'),{request:compassRequest,packs});
   rotation=initSectorTable({request:compassRequest,host:host.querySelector('#mobileRotation')});
   // Describe this implementation's actual phone store, rather than the desktop aggregation path.
   const notes=host.querySelector('.market-notes');for(const p of notes.querySelectorAll('p'))if(p.textContent.startsWith('로컬 일봉을 먼저'))p.textContent='Yahoo·토스·Alpaca가 공용 차트 저장소에 모은 일봉으로 분석합니다. 증시나침반에서는 별도 차트 조회나 재다운로드를 하지 않습니다. 저장 자료가 부족하면 자료 부족으로 표시합니다.';
   const help=host.querySelector('#compassHelp');
   for(const node of host.querySelectorAll('.market-notes > p,.market-index-card > small,.market-heading p,.market-reason,.market-rule-help'))help.append(node);
   host.querySelector('.market-notes')?.remove();
   host.querySelector('.market-heading > div:first-child')?.remove();
   host.querySelector('.market-state-card > span')?.remove();
   host.querySelector('.market-settings > summary').textContent='판정 기준';
   host.querySelector('.market-update').textContent='새로고침';
   host.querySelector('.rotation-refresh').textContent='새로고침';
   host.querySelector('.campus-eyebrow')?.remove();
   observeTones(host);
   sentiment(host.querySelector('#mobileMarket'));
   // 미국 섹터 표는 ⑤ 변동성·시장 심리 바로 아래; 시장 상태 제목·설명·설정은 그 뒤로
   host.querySelector('.market-metric-grid').after(host.querySelector('#mobileRotation'));
   host.addEventListener('compass:date',e=>market.setDate(e.detail?.date||null));
  }
  market.activate();rotation.activate();
 };
}
