import {createRelatedSearch,koreanName} from './related-search.mjs';
import {installHome,startScreen,setStartScreen} from './home.mjs';
import {COLORS as WATCH_COLORS,NAMES as WATCH_NAMES,colorOf,groupsOf,amountOf} from './bookmark-groups.mjs';
import {recordFromAlarm,mergeFlowRecords,isSameFlow,renderAlarmTimeline,showFlowPopup,setFlowNameLookup} from './flow-history-ui.mjs';
import {installUpdateUi} from './update-ui.mjs';
import {installTradeMarks} from './mobile-trade-marks.mjs';
import {PC_CHART_THEME,PC_CHART_THEME_LIGHT} from './pc-chart-theme.mjs';
import {isYieldSymbol,supportedInterval,safeInterval,chartType,connectionState} from './market-presentation.mjs';
import {watchDecision,replacementShared,firstClash,firstWatch} from './sync-replace.mjs';
import {phoneSync,recordLocal,applyOps,adoptPc,authority as watchAuthority} from './watch-sync.mjs';
import {storageProgress} from './storage-progress.mjs';
import {savedCounts} from './barcache.mjs';
import {startAutoDownload} from './auto-download.mjs';
import {installCompass} from './compass-mobile.mjs';
import {syncPresentation} from './sync-status.mjs';
import {VERSION,INTERVALS,SEC,normalizeBars,parseCsv,checkAlert,validateBackup} from './core.mjs';
{document.title='Penny Chart '+VERSION;for(const id of ['appVersion','aboutVersion']){const el=document.getElementById(id);if(el)el.textContent=VERSION;}}
import {SEED,markets,request,loadCandles,quotes,currency,label,pcRead,pcMock,sourceFor,pennyDefault,stockCall,phoneProvider,localFinancial} from './data.mjs';
import {getBars,putBars,keepFor,setLevel,overview,clearBars} from './barcache.mjs';
import {createPrefetch,LEVELS,buildTargets,leavesHole} from './prefetch.mjs';
import {createChart,DEFAULT_THEME,hasIndicator,getIndicator} from './vendor/openalgo-charts.mjs';
import './vendor/openalgo-charts.indicators.mjs';
import {DrawingController} from './vendor/openalgo-charts.draw.mjs';
import {iconize,icon} from './icons.mjs';
import {installAccountSync} from './account-sync.mjs';import {TEXT} from './account-text.mjs';import {homeLocale} from './home-text.mjs';
import {AI_APPS,buildAiPrompt} from './ai-chat.mjs';
import {registerAll,loadStored,store,buildMap} from './pcscript/pcindicators.mjs';
import {frame as paintScriptObjects} from './pcscript/script-objects.mjs';
import {listKeys} from './barcache.mjs';
import {installRelay} from './relay-ui.mjs';
import {openIndicatorSheet} from './indicators-ui.mjs';
import {installJudgment} from './judge/judge-ui.mjs';
import {kindOf,KIND_NAME,PRESETS,presetLabel,touched,watchedPrices,pointsOf} from './draw-alerts.mjs';
import {registerPcBuiltins,RS_LINE_ID} from './pc-builtins.mjs';
import {benchmarkOf} from './judge/judge-data.mjs';
import {initRangeExtremes} from './range-extremes.mjs';
import {sessionAt,SESSION_NAME,isUsStock,isKrStock,dayInZone,nyMinute,nyClock} from './session.mjs';
import {usesBase,aggregateBase,joinBase,baseHasHole,dropShadowedHalfHours,BASE_MAX} from './minute-base.mjs';
import {tickerOf,initialOf,sparkCloses,sparkSvg,logoSpec,dataUriToBlobUrl} from './watch-row.mjs';
import {normalizeLayerOff,withHidden,withoutRemoved} from './layer-off.mjs';
// 2.8.47: start-up stages as User Timing marks (performance.getEntriesByType('mark'), read over the debug port); cheap, no logging
const pm=n=>{try{performance.mark(n);}catch{}};let lastPill='';
// 2.8.47: the last quotes are kept on the phone and drawn at once on start, dimmed and marked cached (never used as a live price: no alert
// comparison, no pre/after-hours price line, no judgment price); the first fresh answer replaces them. Unsaved symbols simply show "—" as before.
const QUOTE_KEY='penny.quotes.v1';
function restoreQuotes(){try{const v=JSON.parse(localStorage.getItem(QUOTE_KEY)||'null');if(!v||typeof v.q!=='object'||!v.q)return;let n=0;
 for(const [k,q] of Object.entries(v.q))if(q&&Number.isFinite(q.price)){quoteMap[k]={...q,cached:true};n++;}
 if(n){pm('pc:quotes-restored');document.body.dataset.quotesStale='1';const ms=document.querySelector('#marketSummary');if(ms)ms.innerHTML='<span class="live-dot" style="background:#9aa0a6"></span><span>저장된 시세 · 갱신 중…</span>';}}catch{}}
function saveQuotes(next){try{const prev=JSON.parse(localStorage.getItem(QUOTE_KEY)||'null')?.q||{},q={...prev};
 for(const [k,v] of Object.entries(next))if(Number.isFinite(v?.price)){const {receivedAt,cached,...rest}=v;q[k]=rest;}
 const keys=Object.keys(q);if(keys.length>120)for(const k of keys.slice(0,keys.length-120))delete q[k];
 localStorage.setItem(QUOTE_KEY,JSON.stringify({t:Date.now(),q}));}catch{}}
// PC built-ins (이동평균 묶음 · RS선) before anything filters the saved indicators by hasIndicator()
const rsIndexDaily=async ix=>{const c=await getBars('pc:'+ix+':1d',1500);const have=c?.bars||[];if(have.length>250&&Date.now()/1000-have.at(-1).time<4*86400)return have;
 const fresh=await loadCandles({provider:'pc',symbol:ix,interval:'1d'},imports,true,{count:2500});if(fresh?.length){await putBars('pc:'+ix+':1d',fresh,'1d');return fresh;}return have;};
const pcBuiltinFailed=registerPcBuiltins({indexDaily:rsIndexDaily,autoIndex:symbol=>{const s=String(symbol||'').replace(/^.*:/,'');if(!s||/USDT$|^KRW-|^(KOSPI|KOSDAQ|SPX|NDX|DJI|VIX|SPY|QQQ)$/.test(s))return null;return benchmarkOf({symbol:s});},
 refresh:()=>{for(const i of chart?.indicators?.()||[])if(i.indicatorId===RS_LINE_ID){try{i.setSettings({});}catch{}}}});
if(pcBuiltinFailed.length)console.warn('pc built-ins',pcBuiltinFailed);
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key='penny.android.v1';const defaults={provider:'upbit',symbol:'KRW-BTC',name:'비트코인',interval:'15m',type:'candlestick',priceScale:'linear',tradeMarks:true,tradeMarkStyle:'letters',theme:'dark',poll:5,color:'global',watch:SEED.filter(x=>['KRW-BTC','KRW-ETH','KRW-SOL','KRW-XRP'].includes(x.symbol)),weights:[35,30,20,15],alerts:[],history:[],portfolios:{},indicatorSettings:[{id:'ema',settings:{length:20}},{id:'volume',settings:{}}],view:'watch'};
let state,imports={};try{state={...defaults,...JSON.parse(localStorage.getItem(key)||'{}')};imports=JSON.parse(localStorage.getItem('penny.csv.v1')||'{}');}catch{state=structuredClone(defaults);}
// an alert row synced from the PC used to open with the desktop's provider (toss) and the alert's title as the name: the quote server answered 404
const symbolNameOf=symbol=>[...(state.watch||[]),...(state.recent||[])].find(w=>w.symbol===symbol&&w.name)?.name||symbol;
if(!['upbit','binance','pc','demo','csv'].includes(state.provider)){state.provider=phoneProvider(state.symbol,state.provider);state.name=symbolNameOf(state.symbol);}
for(const h of state.history||[])h.provider=phoneProvider(h.symbol,h.provider);
state.drawAlerts=Array.isArray(state.drawAlerts)?state.drawAlerts:[];
// 2.8.29 could save an empty symbol (a PC test alarm in the history has none): every start then asked for a symbol code
if(!state.symbol){state.symbol=defaults.symbol;state.provider=defaults.provider;state.name=defaults.name;}
if(!INTERVALS.some(([id])=>id===state.interval))state.interval='15m';state.interval=safeInterval(state);
let judgeUi=null,home=null,view='watch',watchList='all',universe=SEED.slice(),quoteMap={},bars=[],chart=null,series=null,indicators=[],generation=0,fetching=false,active=true,pollTimer=null,status='loading',loadedAt=0,toastTimer;
let activeSeriesType=null;const quoteHealth=new Map();
const normalizeCurrent=input=>normalizeBars(input,{allowNonPositive:isYieldSymbol(state.symbol,state.provider)});
const fmt=(n,p=state.provider)=>Number.isFinite(n)?n.toLocaleString('ko-KR',{maximumFractionDigits:p==='upbit'?0:n>=100?2:6}):'—';
const fmtChg=(a,price,p)=>{if(!Number.isFinite(a))return '—';if(p==='upbit')return fmt(a,p);const d=Math.abs(price)>=10||!Number.isFinite(price)?2:Math.abs(price)>=1?3:4;return a.toLocaleString('ko-KR',{minimumFractionDigits:0,maximumFractionDigits:d});};
const pct=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(2)+'%':'—';
const day=t=>new Date(t).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const sourceKey=()=>state.provider+':'+state.symbol+':'+state.interval;
const syncOrigin=(()=>{let id=localStorage.getItem('penny.syncOrigin.v1');if(!id){id=crypto.randomUUID();localStorage.setItem('penny.syncOrigin.v1',id);}return id;})();
state.watchModifiedAt??=Number(state.modifiedAt)||0;
// 2.8.45 per-item watch sync (stamps + tombstones on the phone clock); survives a wholesale state replacement
const wsync=()=>(state.watchSync=phoneSync(state.watchSync));
let watchHash=JSON.stringify(state.watch),syncHash='';const syncContent=()=>JSON.stringify([state.poll,state.color,state.watch,state.weights,state.alerts,state.drawAlerts,state.history,state.portfolios,state.indicatorSettings,state.phoneDrawings,state.kept?.templates]);
function save(){const w=JSON.stringify(state.watch);if(w!==watchHash){try{recordLocal(wsync(),JSON.parse(watchHash||'[]'),state.watch);}catch{}state.watchModifiedAt=Math.max(Date.now(),Number(state.watchModifiedAt||0)+1);state.watchSource=syncOrigin;watchHash=w;}const h=syncContent();if(h!==syncHash){if(syncHash)state.modifiedAt=Math.max(Date.now(),Number(state.modifiedAt||0)+1);syncHash=h;}try{localStorage.setItem(key,JSON.stringify(state));}catch{toast('저장 공간이 부족합니다. 데이터 백업 후 CSV를 정리해주세요.');}window.__watchChanged?.();}
syncHash=syncContent();
export function toast(msg){$('#toast').textContent=msg;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3500);}
const FLOW_KEY='penny.flow.history.v1';
let flowRows=[];try{flowRows=mergeFlowRecords([],JSON.parse(localStorage.getItem(FLOW_KEY)||'[]'));}catch{}
const saveFlow=()=>{localStorage.setItem(FLOW_KEY,JSON.stringify(flowRows));renderTimeline();};
// 2.8.58: one time-ordered list of what rang (price/drawing/PC alarms + flow news), filterable by kind
let alarmFilter='all';
function renderTimeline(){const fb=$('[data-alarm-filter=flow]');if(fb)fb.hidden=!flowOn();if(!flowOn()&&alarmFilter==='flow'){alarmFilter='all';$$('[data-alarm-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.alarmFilter==='all')));}renderAlarmTimeline($('#alarmTimeline'),{flow:flowOn()?flowRows:[],price:state.history||[],filter:alarmFilter,when:h=>(h.actual!=null?fmt(h.actual,h.provider)+' · ':'')+(h.label?h.label:h.direction==='above'?'상향 돌파':'하향 이탈'),onPrice:h=>showAlertOnChart(h,Number.isFinite(h.price??h.actual)?{price:h.price??h.actual,label:'발동 '+day(h.time)}:null)});}
$$('[data-alarm-filter]').forEach(b=>b.onclick=()=>{alarmFilter=b.dataset.alarmFilter;$$('[data-alarm-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderTimeline();});
// 2.8.60: ordinary per-stock flow is only recorded (알림 tab, filter 수급); only 특이 수급동향 (row.unusual, judged by the PC) pops up and notifies
// 2.8.61: 설정 → 수급 정보 off hides flow rows and silences flow popups/notifications; records are still kept
const flowOn=()=>state.flowInfo!==false;
function acceptFlow(row,popup=true){if(!row)return false;const fresh=!flowRows.some(r=>isSameFlow(r,row));flowRows=mergeFlowRecords(flowRows,[row]);saveFlow();if(fresh&&popup&&row.unusual&&flowOn())showFlowPopup(row);return fresh;}
window.__flowHistory=rows=>{const previous=flowRows;flowRows=mergeFlowRecords(flowRows,rows||[]);saveFlow();const fresh=flowOn()?flowRows.filter(r=>!previous.some(p=>isSameFlow(p,r))&&r.unusual):[];for(const r of fresh.slice(0,3).reverse())showFlowPopup(r);if(flowRows!==previous)try{renderTimeline();}catch{}};
const refreshFlowHistory=()=>{try{PennyNativeOr()?.flowHistory?.();}catch{}};
$('#refreshFlowHistory').onclick=refreshFlowHistory;
renderTimeline();refreshFlowHistory();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshFlowHistory();});
window.__nativeMessage=toast;window.__back=()=>{if(judgeUi?.close())return true;if($('#sheet').open){$('#sheet').close();return true;}if(window.__landReq&&window.PennyNative?.setLandscape){window.__landReq=false;PennyNative.setLandscape(false);return true;}if(document.body.classList.contains('fullchart')){document.body.classList.remove('fullchart');return true;}if(view!=='home'){navigate('home');return true;}return false;};
window.addEventListener('error',e=>{console.error('Penny:',e.message);toast('화면 처리 오류 · 차트를 새로고침해주세요');});window.addEventListener('unhandledrejection',e=>{console.error('Penny:',String(e.reason));toast(e.reason?.message||'작업을 완료하지 못했습니다');});
function sheet(title,html,setup){$('#sheetTitle').textContent=title;$('#sheetContent').innerHTML=html;if(!$('#sheet').open)$('#sheet').showModal();setup?.($('#sheetContent'));iconize($('#sheetContent'));}
$('#closeSheet').onclick=()=>$('#sheet').close();$('#sheet').addEventListener('click',e=>{if(e.target===$('#sheet')&&e.clientY<$('#sheet').getBoundingClientRect().top)$('#sheet').close();});
// 2.8.67: 일반(light) style with the PC light palette; dark stays the default.
function applyTheme(){state.theme=state.theme==='light'?'light':'dark';const light=state.theme==='light';document.body.classList.toggle('light',light);document.querySelector('meta[name=theme-color]')?.setAttribute('content',light?'#f8f4ea':'#0e0e0e');try{localStorage.setItem('penny.android.style',state.theme);globalThis.PennyNative?.setUiStyle?.(light);}catch{}document.body.classList.toggle('korea',state.color==='korea');const theme=chartTheme();chart?.setTheme(theme);if(series)applySeriesStyle();}
function chartTheme(){const korea=state.color==='korea',up=korea?'#f2787a':'#26a69a',down=korea?'#7ca4ff':'#ef5350';return {...DEFAULT_THEME,...(state.theme==='light'?PC_CHART_THEME_LIGHT:PC_CHART_THEME),upColor:up,downColor:down,wickUpColor:up,wickDownColor:down,lastPriceUp:up,lastPriceDown:down};}
const AXIS_MODES=['linear','logarithmic','percentage','indexed-to-100'],AXIS_LABELS={linear:'선형',logarithmic:'로그',percentage:'비율(%)','indexed-to-100':'100 기준'};
function paintAxisButton(){const b=$('#priceScaleCycle');if(!b)return;const disabled=isYieldSymbol(state.symbol,state.provider),mode=disabled?'linear':state.priceScale;b.disabled=disabled;b.textContent=AXIS_LABELS[mode]||'선형';b.setAttribute('aria-label','가격축: '+b.textContent+' · 클릭하면 다음 방식');}
$('#priceScaleCycle').onclick=()=>{ensureChart();const viewport=chart.getVisibleLogicalRange();state.priceScale=AXIS_MODES[(AXIS_MODES.indexOf(state.priceScale)+1)%AXIS_MODES.length];save();applyPriceScale();chart.setPriceAxisAutoFit(0,'right',true);if(viewport)chart.setVisibleLogicalRange(viewport);};
function applyPriceScale(){paintAxisButton();if(!series)return;const mode=!isYieldSymbol(state.symbol,state.provider)&&['linear','logarithmic','percentage','indexed-to-100'].includes(state.priceScale)?state.priceScale:'linear';series.priceScale().setOptions({mode});chart.invalidate(mask=>mask.invalidateGlobal(3));}
const executionMarks=installTradeMarks({getState:()=>state,getChart:()=>chart,getSeries:()=>series,linked:()=>!!syncInfo?.paired,read:pcRead,onOpen:rows=>sheet('매수·매도 체결 내역',rows.map(r=>'<p>'+esc(r.side==='BUY'?'매수':'매도')+' · '+esc(r.symbol)+' · '+esc(r.quantity)+'주 · '+esc(r.price)+' '+esc(r.currency||'')+'</p>').join(''))});
function applySeriesStyle(){const t=chartTheme();series.applyOptions({upColor:t.upColor,downColor:t.downColor,borderUpColor:t.upColor,borderDownColor:t.downColor,wickUpColor:t.upColor,wickDownColor:t.downColor,color:t.lineColor});}
function navigate(next){if(view==='compass'&&next!=='compass')window.__pauseCompass?.();if(view==='home'&&next!=='home')home?.hide();document.body.dataset.view=next;view=next;state.view=next;save();$$('.view').forEach(e=>e.classList.toggle('active',e.id===next+'View'));$$('.bottom-nav button').forEach(e=>e.classList.toggle('selected',e.dataset.view===next));if(next==='chart'){requestAnimationFrame(()=>{ensureChart();resizeCharts();writeChart(true);applyDrawings();paintAlertLines();requestAnimationFrame(resizeCharts);});}if(next==='home')home?.show();if(next==='alerts'){renderAlerts();void loadPcAlerts();}if(next==='compass')window.__openCompass?.();if(next==='settings'){renderSettings();paintSync();window.__prefStatus?.(prefetch.status());}}
$$('[data-view]').forEach(e=>e.onclick=()=>navigate(e.dataset.view));$('.brand').onclick=e=>{e.preventDefault();navigate('home');};$('#searchShortcut').onclick=()=>openSearch();$('#syncShortcut').onclick=()=>navigate('chart');
function resizeCharts(){const host=$('#chartPrimary');if(chart&&host&&view==='chart'&&host.clientWidth>0){chart.applySize(host.clientWidth,host.clientHeight);const r=chart.getVisibleLogicalRange();if(!r||r.to-r.from<3)writeChart(true);chart.invalidate(mask=>mask.invalidateGlobal(3));}}
window.addEventListener('resize',()=>requestAnimationFrame(resizeCharts));/* 2.8.45 landscape chart */const landQuery=matchMedia('(orientation:landscape)');const setLandscape=on=>{on=!!on;document.body.classList.toggle('landscape',on);const r=$('#rotateChart');if(r){r.setAttribute('aria-pressed',String(on));r.setAttribute('aria-label',on?'세로로 보기':'가로로 보기');}requestAnimationFrame(resizeCharts);};window.__orientation=setLandscape;landQuery.addEventListener('change',e=>setLandscape(e.matches));setLandscape(landQuery.matches);$('#rotateChart').onclick=()=>{const next=!document.body.classList.contains('landscape');window.__landReq=next;if(window.PennyNative?.setLandscape)PennyNative.setLandscape(next);else setLandscape(next);};new ResizeObserver(()=>{if(view==='chart')requestAnimationFrame(resizeCharts);}).observe($('#chartPrimary'));
function ensureChart(){if(chart)return;chart=createChart($('#chartPrimary'),{theme:chartTheme(),timezone:'Asia/Seoul',timeScale:{barSpacing:7,rightOffset:4},branding:false,crosshair:{mode:'normal'},priceAxisWidth:68,shortcuts:false});chart.setAxisChromeOptions({barCountdown:barLength});activeSeriesType=chartType(state,bars);series=chart.addSeries(activeSeriesType);applySeriesStyle();chart.setDataContext({symbol:state.symbol,exchange:state.provider,interval:state.interval});
 // 2.8.41: read the bar the chart shows. The index is into `shown`; with 정규장만 it is shorter than `bars`, so bars[index] was another day (10/29 12:00 read as 8/21).
 chart.subscribeCrosshairMove(e=>{const list=shown.length?shown:bars,index=e.time!=null?list.findIndex(b=>b.time===e.time):(e.index??e.logicalIndex??-1),b=list[index];if(b)$('#ohlcReadout').textContent=`${day(b.time*1000)}  O ${fmt(b.open)}  H ${fmt(b.high)}  L ${fmt(b.low)}  C ${fmt(b.close)}`;});
 setupTapPricePin();
 refreshRangeExtremes=initRangeExtremes(()=>({chart,avoid:rangeAvoid(),bars:shown.length?shown:bars,on:state.rangeExtremes!==false,korea:isKrStock(state.provider,state.symbol),intraday:!['1d','1w','1M'].includes(state.interval)}));   // 2.8.63 화면 고점·저점
 setIndicators();writeChart();
}
// The PC overlay painter (boxes, labels, markers ...) expects the PC chart widget; this is the one chart of the phone dressed as such.
{const host=()=>$('#chartPrimary');const widget={isDestroyed:false,get chart(){return chart;},series:{getData:()=>bars},get chartType(){return activeSeriesType||chartType(state,bars);},root:{querySelector:q=>q==='.oac-stage'||q==='.oac-chart'?host():null}};
 window.grid={cells:()=>chart&&view==='chart'?[{widget}]:[],active:()=>({widget})};
 const loop=()=>{if(view==='chart'&&chart&&!document.hidden){try{paintScriptObjects();}catch(e){window.__pennyObjErr=String(e&&e.stack||e).slice(0,400);}}requestAnimationFrame(loop);};requestAnimationFrame(loop);}
let pcSet=loadStored();let pcFailed=[];try{pcFailed=registerAll(pcSet.scripts);}catch(e){console.warn('pc scripts',e&&e.message);}
const pcIndicatorList=()=>{if(!pcSet.map)return null;const l=pcSet.map.bySymbol?.[String(state.symbol).toUpperCase()]||pcSet.map.fallback;return Array.isArray(l)&&l.length?l.filter(i=>i.visible!==false):null;};
// 2.8.53: the hidden layers are one list for every symbol (before: {SYMBOL:[ids]}); old data is turned into the list of the symbol on screen the first time it is read
const layerOff=()=>{if(!Array.isArray(state.layerOff))state.layerOff=normalizeLayerOff(state.layerOff,state.symbol);return state.layerOff;};
function allIndicatorItems(){const pcl=pcIndicatorList()||[],own=(state.indicatorSettings||[]).filter(i=>i&&hasIndicator(i.id));
 if(!pcl.length)return own;return state.indOwnTouched?[...pcl,...own.filter(i=>!pcl.some(p=>p.id===i.id))]:pcl;}
function effectiveIndicators(){const off=layerOff();return allIndicatorItems().filter(i=>!off.includes(i.id));}
function setIndicators(){if(!chart)return;for(const i of indicators)i.remove();indicators=[];for(const item of effectiveIndicators()){try{indicators.push(chart.addIndicator(item.id,item.settings));}catch(e){console.warn('Indicator',item.id,e.message);}}if(chart.panes().length>1){chart.setPaneWeight(0,3);for(let p=1;p<chart.panes().length;p++)chart.setPaneWeight(p,1);}}
let account=null;let draw=null,drawingCount=0,restoringDrawings=false,drawingUiOpen=false;
const drawingKey=()=>state.provider+':'+state.symbol;
function savePhoneDrawings(){if(restoringDrawings||!draw)return;state.phoneDrawings??={};state.phoneDrawings[drawingKey()]=JSON.parse(JSON.stringify(draw.drawings().filter(d=>ownDrawing(d)).map(d=>({...d,visible:undefined}))));syncDrawAlerts();drawingCount=draw.drawings().length;save();}
function ensureDrawingController(){if(draw)return;draw=new DrawingController(chart,{stayInDrawingMode:false,magnet:'weak'});chart.on('drawing:change',savePhoneDrawings);chart.on('drawing:select',()=>paintDrawingTools());chart.on('draw:tool',()=>paintDrawingTools());}

function applyDrawings(){if(!chart||drawingUiOpen)return;try{ensureDrawingController();}catch(e){console.warn('drawings',e&&e.message);return;}restoringDrawings=true;try{draw.setTool(null);draw.clear();}catch{}let n=0;const m=state.pcDrawings||{};for(const [k,list] of Object.entries(m)){let sym=k;try{sym=decodeURIComponent(k.slice(k.lastIndexOf(':')+1));}catch{}if(sym!==state.symbol)continue;for(const d of list){if(account?.covers(drawingKey(),d))continue;try{const {id,createdAt,...rest}=d;draw.add({...rest,id:'pc-import-'+n,locked:true,visible:!layerOff().includes('drawings')});n++;}catch(e){console.warn('drawing',e&&e.message);}}}for(const d of state.phoneDrawings?.[drawingKey()]||[]){try{draw.add({...d,locked:false,visible:!layerOff().includes('drawings')});n++;}catch{}}drawingCount=n;restoringDrawings=false;if(planShown&&planSymbol===state.symbol)drawPlan(planShown);}

// Drawing alerts (PC 3.2.1 port): a bell on a selected line / box / channel; the price touching it rings like a price alert.
const BELL='<svg class="bell" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
// PC drawings are re-imported under new ids on every sync, so an alert on one is tied to its tool and points instead
const drawRef=d=>String(d.id).startsWith('pc-import-')?'pc:'+d.tool+':'+JSON.stringify(pointsOf(d)):String(d.id);
const alertsOfDrawing=d=>state.drawAlerts.filter(a=>a.provider===state.provider&&a.symbol===state.symbol&&a.ref===drawRef(d));
// a phone drawing moved -> its alerts follow; deleted -> its alerts go with it
function syncDrawAlerts(){const own=state.phoneDrawings?.[drawingKey()]||[];let changed=false;
 state.drawAlerts=state.drawAlerts.filter(a=>{if(a.provider!==state.provider||a.symbol!==state.symbol||a.ref.startsWith('pc:')||a.kind==='bb')return true;const d=own.find(d=>String(d.id)===a.ref);if(!d){changed=true;return false;}const pts=pointsOf(d);if(JSON.stringify(pts)!==JSON.stringify(a.points)){a.points=pts;changed=true;}return true;});
 if(changed){renderAlerts();paintAlertLines();}}
function openDrawAlert(d){
 const kind=kindOf(d.tool);if(!kind)return toast('수평선 · 추세선 · 박스 · 평행 채널 · 볼린저 밴드에 알림을 걸 수 있습니다');
 if(!['upbit','binance','pc'].includes(state.provider))return toast('그림 알림은 실시간 시세 종목에서 걸 수 있습니다');
 const probe={kind,points:pointsOf(d),...(d.params?{params:d.params}:{}),interval:state.interval,enabled:true},now=Date.now()/1000;
 const where=PRESETS[kind].map(([level])=>level).filter((l,i,a)=>l!=='out'&&a.indexOf(l)===i).map(level=>{const v=watchedPrices({...probe,level},now,bars)[0];return Number.isFinite(v)?(kind==='bb'?{upper:'윗밴드',lower:'아랫밴드',middle:'중심선'}:{line:'선',top:'윗변',bottom:'아랫변',upper:'윗선',lower:'아랫선',middle:'가운데'})[level]+' '+fmt(v,state.provider):'';}).filter(Boolean).join(' · ');
 sheet(KIND_NAME[kind]+' 알림',`<p class="small muted">${esc(state.name||state.symbol)} · ${esc(state.interval)}${kind==='bb'?' · '+esc('길이 '+d.params.length+' · 표준편차 '+d.params.stdDev):''}${where?' · 지금 '+esc(where):''}</p><div class="chips draw-alert-presets">${PRESETS[kind].map(([,,label],i)=>`<button type="button" class="chip" data-draw-preset="${i}">${esc(label)}</button>`).join('')}</div><p class="small muted">${kind==='bb'?'밴드는 봉마다 다시 계산합니다. 시세를 받을 때마다 지금 밴드에 가격이 닿았는지 확인합니다.':'선은 오른쪽으로 계속 이어진다고 보고, 시세를 받을 때마다 가격이 닿았는지 확인합니다.'} 한 번 울리면 꺼지고 알림 탭에서 다시 켤 수 있습니다.</p><button id="drawAlertClear" class="secondary wide">${kind==='bb'?'이 밴드 알림 모두 지우기':'이 그림 알림 모두 지우기'}</button>`,root=>{
  const paint=()=>{const mine=alertsOfDrawing(d);root.querySelectorAll('[data-draw-preset]').forEach(b=>{const [level,condition]=PRESETS[kind][b.dataset.drawPreset];b.setAttribute('aria-pressed',String(mine.some(a=>a.enabled&&a.level===level&&a.condition===condition)));});root.querySelector('#drawAlertClear').disabled=!mine.length;renderAlerts();paintAlertLines();paintDrawingTools();};
  root.querySelectorAll('[data-draw-preset]').forEach(b=>b.onclick=()=>{const [level,condition,label]=PRESETS[kind][b.dataset.drawPreset],ref=drawRef(d),same=alertsOfDrawing(d).find(a=>a.level===level&&a.condition===condition);
   if(same?.enabled){state.drawAlerts=state.drawAlerts.filter(a=>a!==same);toast(label+' 알림을 껐습니다');}
   else if(same){same.enabled=true;same.points=pointsOf(d);toast(label+' 알림을 다시 켰습니다');}
   else{state.drawAlerts.unshift({id:crypto.randomUUID(),symbol:state.symbol,provider:state.provider,name:state.name,ref,tool:d.tool,kind,level,condition,interval:state.interval,points:pointsOf(d),...(d.params?{params:d.params}:{}),enabled:true,createdAt:Date.now()});toast(KIND_NAME[kind]+' · '+label+' 알림을 걸었습니다');}
   save();paint();});
  root.querySelector('#drawAlertClear').onclick=()=>{const ref=drawRef(d);state.drawAlerts=state.drawAlerts.filter(a=>!(a.provider===state.provider&&a.symbol===state.symbol&&a.ref===ref));save();paint();toast(kind==='bb'?'이 밴드의 알림을 모두 지웠습니다':'이 그림의 알림을 모두 지웠습니다');};
  paint();});
}
// bars of the alert's own interval: a sloped line is straight in bars (weekends and nights are not on the axis)
const alertBarCache=new Map();
function alertBars(a){
 if(a.provider===state.provider&&a.symbol===state.symbol&&a.interval===state.interval&&bars.length)return bars;
 const key=a.provider+':'+a.symbol+':'+a.interval,c=alertBarCache.get(key);
 if(!c||Date.now()-c.at>600000){alertBarCache.set(key,{at:Date.now(),bars:c?.bars??null});getBars(key).then(r=>alertBarCache.set(key,{at:Date.now(),bars:r?.bars||[]})).catch(()=>alertBarCache.set(key,{at:Date.now(),bars:[]}));}
 return c?.bars??null;
}
// 2.8.39: a Bollinger Bands indicator on the chart gets the same bell (from the 지표 · 레이어 sheet); one alert set per length · stdDev
function openBandAlert(settings){const length=Math.max(2,Math.round(Number(settings?.length)||20)),stdDev=Number(settings?.stdDev)||2;openDrawAlert({id:'bb:'+length+':'+stdDev,tool:'bollinger',points:[],params:{length,stdDev}});}
function checkDrawAlerts(k,previous,current){
 for(const a of state.drawAlerts){
  if(!a.enabled||a.provider+':'+a.symbol!==k)continue;
  const b=a.kind==='hline'||a.kind==='box'?[]:alertBars(a);if(b===null)continue;// sloped line: wait for its bars (next poll)
  const v=touched(a,previous,current,Date.now()/1000,b);if(v==null)continue;
  a.enabled=false;const label=(KIND_NAME[a.kind]||'그림')+' '+presetLabel(a),name=a.name||a.symbol;
  state.history.unshift({id:crypto.randomUUID(),symbol:a.symbol,provider:a.provider,name,price:v,actual:current,direction:current>=previous?'above':'below',label,kind:'draw',time:Date.now()});state.history=state.history.slice(0,200);save();
  toast(`${name} · ${label} · ${fmt(current,a.provider)}`);PennyNativeOr()?.notifyPrice(name+' 그림 알림',label+' · '+fmt(current,a.provider));if(view==='alerts')renderAlerts();
 }
}
// Alert levels on the chart: price alerts (amber), drawing alerts (blue, the line's price right now), PC drawing alerts (grey),
// and the place an alert from the list / history fired (orange, solid)
let alertLines=[],alertFocus=null;
// 타점 (judge-ui): the judgement's long and short plans as price lines. The side the judgement leans to is drawn solid,
// the other side faint and dashed, so both stay readable without one hiding the other.
// Drawings the user made on this phone: not the PC's imported ones, not the 타점 box.
const ownDrawing=d=>!/^(pc-import-|penny-plan-)/.test(String(d.id));
// 타점 (judge-ui): the judgement's plan as the chart library's Long / Short Position box (entry · target · stop, with its
// own % and risk/reward labels), from the last bar forward. Only the side the judgement leans to: two boxes from the same
// price would cover each other. Locked, and never saved with the phone's drawings.
let planShown=null,planSymbol='';
function drawPlan(r,announce){
 planShown=r;planSymbol=state.symbol;if(!draw)return;
 try{for(const d of draw.drawings())if(String(d.id).startsWith('penny-plan-'))draw.remove(d.id);}catch{}
 if(!r||!bars.length)return;
 const side=r.side==='short'||r.side==='long'?r.side:((r.entry?.short||0)>(r.entry?.long||0)?'short':'long'),p=r.plans?.[side];
 if(!p||!(p.entry>0&&p.target>0&&p.stop>0))return;
 // over the last bars (the chart keeps only a few empty bars on the right, so a box drawn forward would sit under the price axis)
 const sec=SEC[state.interval]||86400,start=(shown.length?shown:bars).at(-1).time,end=start+13*sec;
 // 2.8.39: make room on the right by widening the view, not by sliding it: sliding a zoomed-in chart (BTC 1d, ~30 bars wide) left only
 // ~12 candles beside a half-screen box. At least 60 candles stay in view next to the 16 empty bars.
 try{const vr=chart.getVisibleLogicalRange(),last=(shown.length||bars.length)-1,empty=vr.to-last,need=16;if(empty<need){const to=last+need,from=Math.max(0,Math.min(vr.from,to-Math.max(vr.to-vr.from,need+60)));chart.setVisibleLogicalRange({from,to});}}catch{}
 try{draw.add({tool:side==='long'?'long-position':'short-position',id:'penny-plan-'+side,locked:true,points:[{time:start,price:p.entry},{time:end,price:p.target},{time:end,price:p.stop}],style:{showLabels:false,fillOpacity:.16,accountSize:0,risk:0},props:{showPrices:true,showLossSize:false}});}catch(e){console.warn('plan box',e&&e.message);}
 if(announce){const fmt=v=>Number(v).toLocaleString('ko-KR',{maximumFractionDigits:Math.abs(v)>=100?2:4});toast((side==='short'?'숏':'롱')+' · '+(p.how||'')+' · 진입 '+fmt(p.entry)+' · 손절 '+fmt(p.stop)+' · 목표 '+fmt(p.target)+(p.rr?' · 손익비 '+p.rr:''));}
}
// 2.8.52 (user request): like Toss / TradingView — hold a finger on the chart and the price under it shows as a dashed horizontal line with that
// price (and the % from the current price) on the axis; drag and it follows the finger; lift and it is gone at once. Nothing toggles, nothing is saved.
// A touch that starts moving before PIN_HOLD_MS is the normal chart drag (scroll). Once the pin shows, moving the finger moves the pin and the chart
// does not scroll. A second finger (pinch zoom), a button, an open drawing tool, the indicator panes, the time axis and a price-alert line under the
// finger never start it. (Replaces the 2.8.51 tap-to-place line.)
const PIN_HOLD_MS=250,PIN_SLOP=8;
let pinEl=null,pinVEl=null,pinActive=false,pinPrice=0,pinX=NaN;
// The line and its tag are plain page elements laid over the chart: the chart library's own price lines left an unerasable ghost line behind
// at the first position while a finger was moving (checked on the phone), and a page element follows a finger without redrawing the chart.
// 2.8.63: a full crosshair like the PC — a vertical line on the bar under the finger with its date / time on the time axis, besides the
// horizontal price line; the OHLC readout shows that bar. Times are in the chart's own zone (Asia/Seoul); daily and longer bars show the date only.
const PIN_TIME_AXIS=22;   // the chart's time axis height (createChart default)
const pinTimeFmt=new Map();
function pinTimeText(sec,intraday){
 let f=pinTimeFmt.get(intraday);if(!f){f=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',...(intraday?{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}:{})});pinTimeFmt.set(intraday,f);}
 const p=Object.fromEntries(f.formatToParts(new Date(sec*1000)).map(x=>[x.type,x.value]));
 return `${p.year}.${p.month}.${p.day}`+(intraday?` ${p.hour}:${p.minute}`:'');
}
function pinBarAt(list,x){   // the bar nearest to x (host px), by time
 if(!list.length||!Number.isFinite(x))return null;let t;try{t=chart.coordinateToTime(x);}catch{return null;}if(!Number.isFinite(t))return null;
 let a=0,b=list.length-1;while(a<b){const m=(a+b)>>1;if(list[m].time<t)a=m+1;else b=m;}
 return a>0&&Math.abs(list[a-1].time-t)<=Math.abs(list[a].time-t)?list[a-1]:list[a];
}
function paintPin(){   // also called after every chart redraw, so a rescale moves the line to where its price now is
 const hide=()=>{if(pinEl)pinEl.hidden=true;if(pinVEl)pinVEl.hidden=true;};
 if(!pinActive||!chart||!(pinPrice>0))return hide();
 const y=chart.priceToCoordinate(pinPrice);if(!Number.isFinite(y))return hide();
 const host=$('#chartPrimary');
 if(!pinEl){pinEl=document.createElement('div');pinEl.className='pin-overlay';pinEl.setAttribute('aria-hidden','true');pinEl.innerHTML='<i></i><b></b>';host.append(pinEl);}
 if(!pinVEl){pinVEl=document.createElement('div');pinVEl.className='pin-vline';pinVEl.setAttribute('aria-hidden','true');pinVEl.innerHTML='<i></i><b></b>';host.append(pinVEl);}
 const list=shown.length?shown:bars,last=list[list.length-1]?.close,off=last>0?(pinPrice/last-1)*100:NaN;
 pinEl.querySelector('b').textContent=fmt(pinPrice)+(Number.isFinite(off)?' ('+(off>0?'+':'')+off.toFixed(2)+'%)':'');
 pinEl.style.transform='translateY('+y+'px)';pinEl.hidden=false;
 const bar=pinBarAt(list,pinX);let x=NaN;try{if(bar)x=chart.timeToCoordinate(bar.time);}catch{}
 const W=host.clientWidth,H=host.clientHeight;
 if(!bar||!Number.isFinite(x)||x<0||x>W){pinVEl.hidden=true;return;}
 const line=pinVEl.querySelector('i'),tag=pinVEl.querySelector('b');
 line.style.height=Math.max(0,H-PIN_TIME_AXIS)+'px';line.style.transform='translateX('+Math.round(x)+'px)';
 tag.textContent=pinTimeText(bar.time,!['1d','1w','1M'].includes(state.interval));pinVEl.hidden=false;
 const tw=tag.offsetWidth,ax=chart.plotRect?.(0),right=ax?ax.left+ax.width:W;
 tag.style.transform='translateX('+Math.round(Math.max(0,Math.min(right-tw,x-tw/2)))+'px)';
 $('#ohlcReadout').textContent=`${day(bar.time*1000)}  O ${fmt(bar.open)}  H ${fmt(bar.high)}  L ${fmt(bar.low)}  C ${fmt(bar.close)}`;
}
let refreshRangeExtremes=()=>{};
// the price-scale button (선형 / 로그) sits over the bottom-right of the price pane: the labels move past it (plot css px)
function rangeAvoid(){try{const b=$('#priceScaleCycle'),h=$('#chartPrimary'),pr=chart?.plotRect?.(0);if(!b||b.hidden||!h||!pr)return [];const r=b.getBoundingClientRect(),o=h.getBoundingClientRect();if(!r.width)return [];
 return [{x:r.left-o.left-pr.left-2,y:r.top-o.top-pr.top-2,w:r.width+4,h:r.height+4}];}catch{return [];}}
function setupTapPricePin(){
 const host=$('#chartPrimary');let start=null,timer=0,raf=0,lastX=0,lastY=0;
 const priceAt=clientY=>{if(!chart)return NaN;const y=clientY-host.getBoundingClientRect().top,pr=chart.plotRect(0);
  if(pr&&(y<pr.top||y>pr.top+pr.height))return NaN;return chart.coordinateToPrice(y);};   // an indicator pane / the time axis: this price scale does not apply
 const move=(clientX,clientY)=>{pinX=clientX-host.getBoundingClientRect().left;const p=priceAt(clientY);if(Number.isFinite(p)&&p>0)pinPrice=p;paintPin();};   // 2.8.63: the vertical line follows x even over an indicator pane
 const end=()=>{clearTimeout(timer);timer=0;start=null;if(raf){cancelAnimationFrame(raf);raf=0;}if(pinActive||(pinEl&&!pinEl.hidden)){pinActive=false;pinPrice=0;pinX=NaN;paintPin();}};
 host.addEventListener('pointerdown',e=>{
  end();if(!e.isPrimary)return;   // a second finger is the pinch zoom: no pin, and an active one is gone
  if(e.target.closest?.('button,a,input,select,[role=button],[contenteditable]')||drawingUiOpen||!chart)return;
  start={x:e.clientX,y:e.clientY};
  timer=setTimeout(()=>{timer=0;if(!start)return;const y=start.y-host.getBoundingClientRect().top;
   // a draggable price alert under the finger is for dragging that alert
   if(state.alerts.some(a=>a.enabled&&a.symbol===state.symbol&&(!a.provider||a.provider===state.provider)&&Math.abs((chart.priceToCoordinate(a.price)??1e9)-y)<=18))return;
   if(!(priceAt(start.y)>0))return;pinActive=true;try{navigator.vibrate?.(10);}catch{}move(start.x,start.y);},PIN_HOLD_MS);
 },{capture:true,passive:true});
 host.addEventListener('pointermove',e=>{
  if(!e.isPrimary)return;
  if(pinActive){e.stopImmediatePropagation();lastX=e.clientX;lastY=e.clientY;if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(pinActive)move(lastX,lastY);});return;}
  if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>PIN_SLOP){clearTimeout(timer);timer=0;start=null;}   // it is a drag: the chart scrolls, no pin
 },{capture:true,passive:true});
 host.addEventListener('touchmove',e=>{if(pinActive){e.stopImmediatePropagation();if(e.cancelable)e.preventDefault();}},{capture:true,passive:false});
 for(const name of ['pointerup','pointercancel'])host.addEventListener(name,e=>{if(e.isPrimary)end();},{capture:true,passive:true});
 window.addEventListener('blur',end);document.addEventListener('visibilitychange',()=>{if(document.hidden)end();});
}
function paintAlertLines(){
 if(!chart)return;for(const l of alertLines){try{chart.removePrimitive(l);}catch{}}alertLines=[];
 const here=a=>a.symbol===state.symbol&&(!a.provider||a.provider===state.provider),now=Date.now()/1000;
 const add=(price,color,label,dashed=true)=>{if(!(price>0))return;try{alertLines.push(chart.addPriceLine({price,color,lineWidth:1,dashed,lineStyle:dashed?2:0,label,id:'penny-alert-'+alertLines.length}));}catch(e){console.warn('alert line',e&&e.message);}};
 for(const a of state.alerts)if(a.enabled&&here(a))add(a.price,'#eab675','알림 '+(a.direction==='above'?'↑':'↓'));
 for(const a of state.drawAlerts)if(a.enabled&&here(a))for(const v of watchedPrices(a,now,alertBars(a)||[]))add(v,'#7aa2ff',(KIND_NAME[a.kind]||'그림')+' 알림');
 for(const a of state.pcDrawAlerts?.[state.symbol]||[])for(const v of watchedPrices(a,now,a.interval===state.interval?bars:[]))add(v,'#9aa0a6','PC 알림');
 if(alertFocus&&alertFocus.symbol===state.symbol)add(alertFocus.price,'#ff8a65',alertFocus.label,false);
 {const cur=sessionAt(Math.floor(Date.now()/1000),state.provider,state.symbol),q=quoteMap[state.provider+':'+state.symbol];
  if((cur==='pre'||cur==='post')&&Number.isFinite(q?.extendedPrice)&&!q.cached){add(q.extendedPrice,'#f5c542',(cur==='pre'?'프리 ':'애프터 ')+fmt(q.extendedPrice),true);
   // 2.8.48: with the pre / after-hours price the regular-session close is drawn too — while an extended price exists, the quote's price is that close
   // (StockData.quotes); only on a minute chart that shows the extended hours, so a regular-hours-only view does not get a line it has no candles for
   if(isUsStock(state.provider,state.symbol)&&state.sessionView==='eth'&&!['1d','1w','1M'].includes(state.interval)&&q.price>0)add(q.price,'#aab2bf','정규장 종가 '+fmt(q.price),true);}}
}
// a tap in the alert list / history opens the chart with the alert's level drawn on it
async function showAlertOnChart(a,focus){
 if(!a?.symbol)return toast('종목 정보가 없는 알림입니다');
 alertFocus=focus?{symbol:a.symbol,...focus}:null;
 const provider=phoneProvider(a.symbol,a.provider);
 if(a.symbol!==state.symbol||provider!==state.provider||a.points&&a.interval&&a.interval!==state.interval){if(a.points&&a.interval)state.interval=a.interval;await openSymbol({symbol:a.symbol,provider,name:a.name||symbolNameOf(a.symbol)});}
 else navigate('chart');
 paintAlertLines();
}
// PC 3.2.x keeps each chart's drawings and alerts inside its grid pane (oac-widget:<id>:grid -> panes[].chart)
const PC_CONDITION={crossingUp:'up',crossingDown:'down',crossing:'cross'};
const pcLevel=(kind,level)=>kind==='box'?(['top','bottom'].includes(level)?level:null):kind==='channel'?(['upper','lower','middle'].includes(level)?level:null):'line';
function gridDrawings(charts){
 const drawings={},alerts={};if(!charts||typeof charts!=='object')return {drawings,alerts};
 for(const [k,v] of Object.entries(charts)){
  if(!k.endsWith(':grid')||k.includes('sample'))continue;let g=null;try{g=JSON.parse(v);}catch{}
  for(const p of Array.isArray(g?.panes)?g.panes:[]){
   const sym=String(p?.symbol||'').toUpperCase(),list=p?.chart?.drawings?.drawings;if(!sym||!Array.isArray(list)||!list.length)continue;
   const key='grid:'+encodeURIComponent(sym);if(!drawings[key])drawings[key]=list;
   for(const al of p.chart?.alerts?.alerts||[]){
    const src=al?.source;if(src?.kind!=='drawing'||al.enabled===false||al.active===false)continue;
    const d=list.find(x=>x.id===src.drawingId),kind=kindOf(d?.tool),level=kind&&pcLevel(kind,src.level);if(!level)continue;
    (alerts[sym]??=[]).push({kind,level,condition:PC_CONDITION[al.condition]||'cross',interval:p.interval||'1d',points:pointsOf(d),enabled:true});
   }
  }
 }
 return {drawings,alerts};
}
// 정규장만(RTH) / 프리·애프터 포함(ETH), as on the PC: US minute charts only. `shown` is what the chart holds (indexes of the overlays follow it).
const rthOnly=()=>state.sessionView!=='eth'&&isUsStock(state.provider,state.symbol)&&!['1d','1w','1M'].includes(state.interval);
let shown=[];
// 2.8.41: 정규장 1시간 · 4시간봉 are built from 15-minute bars from 09:30 New York, as on TradingView (1h 09:30-10:30 … 15:30-16:00,
// 4h 09:30-13:30 and 13:30-16:00). Keeping the finished 1h/4h bars whose start is in regular hours dropped the 4h bar from 08:00 (09:30-12:00
// trades) and the 1h bar from 09:00 (09:30-10:00), and Alpaca's 12:00-16:00 4h bar was shown as the whole day (GPT audit 10/31).
const rthBuilt=()=>rthOnly()&&(state.interval==='1h'||state.interval==='4h');
let rthSrc={key:'',bars:[]};
const rthKey=()=>state.provider+':'+state.symbol+':15m';
function rthBars(src,iv){const out=[];let cur=null;
 for(const b of src){if(sessionAt(b.time,state.provider,state.symbol)!=='regular')continue;const open=b.time-b.time%60-(nyMinute(b.time)-570)*60,t=open+Math.floor((b.time-open)/iv)*iv;
  if(cur&&cur.time===t){cur.high=Math.max(cur.high,b.high);cur.low=Math.min(cur.low,b.low);cur.close=b.close;cur.volume=(cur.volume||0)+(b.volume||0);}
  else out.push(cur={time:t,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume||0});}
 return out;}
async function loadRth(){if(!rthBuilt())return;const key=rthKey(),gen=generation;let src=rthSrc.key===key?rthSrc.bars:[];
 if(!src.length){try{const c=await getBars(key,5000);if(c?.bars?.length)src=normalizeCurrent(c.bars);}catch{}}
 const fresh=await loadCandles({symbol:state.symbol,provider:state.provider,interval:'15m'},imports,false,{count:src.length>=200?0:8000,since:src.length>=200?Math.max(0,src.at(-1).time-2700):0});
 if(gen!==generation||key!==rthKey())return;const by=new Map();for(const b of [...src,...normalizeCurrent(fresh)])by.set(b.time,b);src=[...by.values()].sort((a,b)=>a.time-b.time).slice(-8000);
 rthSrc={key,bars:src};void putBars(key,src,'15m').catch(()=>{});}
const legacyShown=()=>!rthOnly()?bars:rthBuilt()&&rthSrc.key===rthKey()&&rthSrc.bars.length?rthBars(rthSrc.bars,SEC[state.interval]):bars.filter(b=>sessionAt(b.time,state.provider,state.symbol)==='regular');
// 2.8.46: like the PC, US stock 5m / 15m / 1h / 4h are built from a recent 1-minute base (minute-base.mjs: the PC's session rules, regular / all sessions
// is a view of the same minutes). The base holds ~5 trading days (barcache 'pc:SYMBOL:1m'); the per-interval candles (`bars`, rthSrc) are unchanged
// and stay the history before it. No base yet, or too short (< 60 minutes), or a failed load: exactly the previous behaviour.
let baseBars=[],baseFor='',baseVer=0,derivedMemo={k:'',v:[]};
const baseKey=()=>state.provider+':'+state.symbol+':1m';
const baseWanted=()=>isUsStock(state.provider,state.symbol)&&usesBase(state.interval);
const shownBars=()=>{const old=legacyShown();if(!baseWanted()||baseFor!==baseKey()||baseBars.length<60)return old;
 const mode=state.sessionView==='eth'?'eth':'regular',k=baseVer+'|'+state.interval+'|'+mode;
 if(derivedMemo.k!==k)derivedMemo={k,v:aggregateBase(baseBars,state.interval,mode,nyClock)};
 // all-sessions 1h only: the older part may hold Alpaca (:00) and Yahoo (:30) candles for the same hours -> show only the pair-covered ones once (display only)
 return joinBase(mode==='eth'&&state.interval==='1h'?dropShadowedHalfHours(old):old,derivedMemo.v,baseBars,state.interval);};
async function loadBase(gen){
 if(!baseWanted())return false;const key=baseKey(),req={symbol:state.symbol,provider:state.provider,interval:'1m'};
 let cached=baseFor===key?baseBars:[];
 if(!cached.length){try{const c=await getBars(key,1200);if(c?.bars?.length)cached=normalizeCurrent(c.bars);}catch{}
  if(gen!==generation)return false;if(cached.length){baseBars=cached;baseFor=key;baseVer++;writeChart(false);}}   // the saved minutes show at once
 const have=cached.length>=300,last=have?cached.at(-1).time:0;
 let next=normalizeCurrent(await loadCandles(req,imports,false,{count:have?1500:BASE_MAX,since:have?Math.max(0,last-180):0}));if(gen!==generation)return false;
 if(have&&baseHasHole(last,next)){next=normalizeCurrent([...await loadCandles(req,imports,false,{count:BASE_MAX}),...next]);if(gen!==generation)return false;}
 const by=new Map();for(const b of [...cached,...next])by.set(b.time,b);
 baseBars=[...by.values()].filter(b=>b.time%60===0).sort((a,b)=>a.time-b.time).slice(-BASE_MAX);baseFor=key;baseVer++;
 void putBars(key,baseBars,'1m').catch(()=>{});return true;}
// 2.8.41: the countdown's bar length comes from the chosen interval and, for 정규장 bars, the 16:00 New York close (13:30 bar: 2h30m).
// The chart guessed it from the spacing of the shown bars, which is a day with one 4h bar a day (23:20:22 on a 4h chart). No countdown once the bar has ended.
function barLength(start){const iv=SEC[state.interval];if(!iv||['1d','1w','1M'].includes(state.interval))return undefined;let end=start+iv;
 if(rthOnly())end=Math.min(end,start-start%60-(nyMinute(start)-960)*60);return Date.now()/1000<end?end-start:0;}
function writeChart(fit=false){if(!series)return;applyPriceScale();executionMarks.refresh();setTimeout(paintAlertLines,0);setTimeout(paintPin,0);setTimeout(()=>{if(planShown&&planSymbol===state.symbol)drawPlan(planShown);},0);setTimeout(()=>judgeUi?.schedule(),0);const type=chartType(state,bars);if(type!==activeSeriesType){chart.setSeriesType(series,type);activeSeriesType=type;applySeriesStyle();}const visible=shown=shownBars();series.setData(visible);refreshRangeExtremes();const range=chart.getVisibleLogicalRange();if(fit||!range||range.to-range.from<3){const n=visible.length;chart.setVisibleLogicalRange({from:Math.max(0,n-65),to:n+4});for(let p=0;p<chart.panes().length;p++){chart.setPriceAxisAutoFit(p,"right",true);chart.setPriceAxisAutoFit(p,"left",true);}}}
function paintConnection(){const q=quoteMap[state.provider+':'+state.symbol],health=quoteHealth.get(state.provider+':'+state.symbol);const c=connectionState({network:PennyNativeOr()?.netType?.()||'unknown',status,provider:state.provider,symbol:state.symbol,source:sourceFor(state.symbol).source,delay:sourceFor(state.symbol).delay,live:sourceFor(state.symbol).live,loadedAt,quote:q,failed:!!health?.failed&&health.at>loadedAt,poll:state.poll});{const why=delayReason(c);if(why){c.text+=' · '+why;const err=sourceFor(state.symbol).error;if(err)c.title=err;}}if(lastPill!==c.cls){lastPill=c.cls;pm('pc:pill-'+c.cls);}$('#syncShortcut').className='syncpill '+c.cls;$('#syncPillText').textContent=c.text.replace('실시간 · IEX','실시간');$('#syncShortcut').setAttribute('aria-label','시세 연결 상태 · '+c.text);return c;}
function publishedSource(source){return String(source).replace(/\s*·\s*일별 공표/g,'');}
// 2.8.63 (PC 3.3.31): the header day change as a broker app shows it — amount and % together. US / Korean stocks: "전일 대비 +3.91 (+0.59%)"
// in regular hours (against the previous close); in the pre / after-hours session with a live extended price, "프리마켓 101.20 +1.20 (+1.20%)"
// against the last regular close (the big price stays that close here, so the extended price is named in the field). Other symbols: the % as before.
// Korean amounts in whole won. An unknown base shows the % alone (or —).
function headerChangeText(q){
 const stock=isUsStock(state.provider,state.symbol)||isKrStock(state.provider,state.symbol),korea=isKrStock(state.provider,state.symbol);
 if(!stock||!q)return null;
 const num=(a,base)=>{const v=Math.abs(a);return korea?Math.round(v).toLocaleString('en-US'):v.toFixed(base<1?4:2);};
 const fmtc=(live,base)=>{if(!(live>0)||!(base>0))return null;const amt=live-base,p=(live/base-1)*100,dir=Math.abs(amt)<1e-9?0:amt>0?1:-1,sign=dir>0?'+':dir<0?'-':'';
  return {dir,text:sign+num(amt,base)+' ('+sign+Math.abs(p).toFixed(2)+'%)'};};
 const cur=sessionAt(Math.floor(Date.now()/1000),state.provider,state.symbol);
 if((cur==='pre'||cur==='post')&&Number.isFinite(q.extendedPrice)&&!q.cached&&q.price>0&&Math.abs(q.extendedPrice-q.price)>=1e-9){
  const c=fmtc(q.extendedPrice,q.price);if(c)return {...c,label:(cur==='pre'?'프리마켓 ':'애프터마켓 ')+(korea?Math.round(q.extendedPrice).toLocaleString('en-US'):fmt(q.extendedPrice))};}
 if(!(q.price>0)||!Number.isFinite(q.change))return null;
 const c=fmtc(q.price,q.price/(1+q.change/100));return c&&{...c,label:'전일 대비',prev:true};
}
function paintHeaderChange(q){
 const el=$('#chartChange'),c=headerChangeText(q);
 if(!c){el.textContent=pct(q?.change);el.className=(q?.change??0)>=0?'up':'down';return;}
 el.textContent='';const i=document.createElement('i');i.className='chg-label'+(c.prev?' prev':'');i.textContent=c.label+' ';el.append(i,c.text);
 el.className=c.dir>0?'up':c.dir<0?'down':'flat';
}
// 2.8.63 (PC 3.3.36): the company logo before the symbol name, the same one the watch list shows; no logo (indexes, futures): the first letter in a grey circle
function paintSymbolLogo(){
 const host=$('#symbolLogo');if(!host)return;const id=state.provider+':'+state.symbol;if(host.dataset.sym===id)return;host.dataset.sym=id;
 const w={symbol:state.symbol,provider:state.provider,name:state.name||state.symbol};
 host.innerHTML=logoIcon(w,'sym-logo','<b>'+esc(initialOf(w))+'</b>','#4a4a4a');
 const sp=logoSpec(w);if(sp)void fillLogos([sp]);
}
function renderHeader(){const typeName={candlestick:'캔들',line:'라인',area:'영역'}[chartType(state,bars)]||'캔들';$('#chartMenu').setAttribute('aria-label','캔들 종류: '+typeName+' · 차트 옵션');$('#chartMenu').dataset.candleName=typeName;const conn=paintConnection();const {source:stockSource,delay:stockDelay}=sourceFor(state.symbol);const q=quoteMap[state.provider+':'+state.symbol],last=bars.at(-1);$('#symbolName').textContent=state.name||state.symbol;$('#symbolCode').textContent=state.symbol+' · '+currency(state.provider,state.symbol);$('#chartPrice').textContent=fmt(q?.price??last?.close);paintHeaderChange(q);paintSymbolLogo();$('#favorite').innerHTML=icon('star');$('#favorite').classList.toggle('is-favorite',state.watch.some(w=>w.symbol===state.symbol&&w.provider===state.provider));const sourceName=publishedSource(sourceFor(state.symbol).source);const feed=stockSource==='Alpaca'&&q?.source==='toss'?'토스 현재가 + Alpaca 차트':sourceName;const published=isYieldSymbol(state.symbol,state.provider);// 2.8.61: colour and text come from one connectionState (was: colour from status, so a live quote over saved candles read '실시간' in yellow)
$('#sourceBadge').className='badge '+conn.cls;$('#sourceBadge').textContent=conn.text.replace('실시간 · IEX','실시간');$('#sourceBadge').title=conn.title||'';$('#sourceTime').textContent=loadedAt?'갱신 '+new Date(loadedAt).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}):'';
 $('#intervals').innerHTML=INTERVALS.map(([id,name])=>`<button title="${supportedInterval(state,id)?name:'일·주·월봉만 지원'}" ${supportedInterval(state,id)?'':'disabled aria-disabled="true"'} class="chip ${state.interval===id?'selected':''}" data-interval="${id}">${name}</button>`).join('');$$('[data-interval]').forEach(e=>e.onclick=()=>{if(!supportedInterval(state,e.dataset.interval)||e.dataset.interval===state.interval)return;state.interval=e.dataset.interval;save();chart?.setDataContext({symbol:state.symbol,exchange:state.provider,interval:state.interval});void reload(true);});}
function rememberRecent(){if(state.provider==='demo'||state.provider==='csv')return;const list=(state.recent||[]).filter(x=>!(x.symbol===state.symbol&&x.provider===state.provider));list.unshift({symbol:state.symbol,name:state.name,provider:state.provider});state.recent=list.slice(0,30);}
function cacheSave(){if(state.provider==='demo'||state.provider==='csv')return;void putBars(sourceKey(),bars,state.interval).catch(e=>toast(e.message));}
try{Object.keys(localStorage).filter(k=>k.startsWith('penny.cache.')).forEach(k=>localStorage.removeItem(k));}catch{}
async function reload(reset=false){state.interval=safeInterval(state);const gen=++generation;fetching=true;status='loading';let cachedBars=[];judgeUi?.schedule();if(reset){bars=[];series?.setData([]);$('#chartEmpty').hidden=true;}renderHeader();try{
 // show the saved recent candles at once, then merge the fresh ones in
 if(reset&&state.provider!=='demo'&&state.provider!=='csv'){const c=await getBars(sourceKey(),1200);pm('pc:cache-read');if(gen!==generation)return;if(c?.bars?.length){try{cachedBars=normalizeCurrent(c.bars);bars=cachedBars;loadedAt=c.time;status='refresh';writeChart(true);applyDrawings();renderHeader();pm('pc:cache-draw');}catch{cachedBars=[];}}}
 let next=await loadCandles(state,imports,reset,{count:cachedBars.length>=60?0:200,since:cachedBars.length>=60?Math.max(0,cachedBars.at(-1).time-3*(SEC[state.interval]||60)):0});pm('pc:bars-fetched');if(gen!==generation)return;
 // 2.8.45: the update did not reach back to the saved candles (source page cap) -> fetch the series once so no hole is stored
 if(cachedBars.length>=60&&leavesHole(cachedBars.at(-1).time,next,state.interval)){const filled=await loadCandles(state,imports,reset,{count:keepFor(state.interval)});if(gen!==generation)return;next=normalizeCurrent([...filled,...next]);}
 bars=normalizeCurrent(reset?[...cachedBars,...next]:[...bars,...next]);if(view==='chart'){ensureChart();resizeCharts();}if(reset){rememberRecent();const t={symbol:state.symbol,provider:state.provider,name:state.name};setTimeout(()=>window.__deepen?.(t),1200);}bars=bars.slice(-5000);if(!bars.length)throw Error('이 종목에 조회 가능한 캔들이 없습니다');if(rthBuilt()){try{await loadRth();}catch{}if(gen!==generation)return;}pm('pc:live');loadedAt=Date.now();status=state.provider==='demo'?'demo':state.provider==='csv'?'csv':'live';cacheSave();$('#chartEmpty').hidden=true;writeChart(reset);if(reset)applyDrawings();renderHeader();
 if(baseWanted()){try{if(await loadBase(gen)&&gen===generation)writeChart(false);}catch(e2){console.warn('minute base',e2&&e2.message);}}   // 2.8.46: a failed base keeps the chart as it is
 }catch(e){if(gen!==generation)return;if(cachedBars.length){bars=cachedBars;status='cache';writeChart(reset);}else if(bars.length)status='cache';else status='error';if(status==='error'){$('#chartEmpty').hidden=false;$('#chartEmpty').innerHTML=`<strong>시세를 가져오지 못했습니다</strong><p>${esc(e.message)}</p><button id="retryData" class="primary">다시 연결</button><button id="tryDemo" class="textbtn">샘플 차트 둘러보기</button>`;$('#retryData').onclick=()=>void reload(true);$('#tryDemo').onclick=()=>openSymbol({symbol:'DEMO-BTC',name:'샘플 비트코인',provider:'demo'});}renderHeader();
 }finally{if(gen===generation)fetching=false;}}
async function updateQuotes(){const requestCurrentKey=state.provider+':'+state.symbol,requestStarted=Date.now();const req=[...state.watch,...(marketTab==='recent'?(state.recent||[]):[]),...(view==='watch'?marketItems():[]),...state.alerts.filter(a=>a.enabled),...state.drawAlerts.filter(a=>a.enabled),{symbol:state.symbol,provider:state.provider}].filter(w=>['upbit','binance','pc'].includes(w.provider));if(!req.length)return;try{const next=await quotes(req);pm('pc:quotes-done');for(const [k,q]of Object.entries(next)){q.receivedAt=Date.now();quoteHealth.set(k,{failed:false});const previous=quoteMap[k]?.cached?undefined:quoteMap[k]?.price;for(const a of state.alerts.filter(a=>a.provider+':'+a.symbol===k)){if(checkAlert(a,previous,q.price)){a.enabled=false;const record={...a,time:Date.now(),actual:q.price};state.history.unshift(record);state.history=state.history.slice(0,200);save();toast(`${a.symbol} · ${fmt(q.price,a.provider)} 가격 알림`);PennyNativeOr()?.notifyPrice(a.symbol+' 가격 알림',fmt(q.price,a.provider));if(view==='alerts')renderAlerts();}}checkDrawAlerts(k,previous,q.price);}paintAlertLines();if(!next[requestCurrentKey])quoteHealth.set(requestCurrentKey,{failed:true,at:requestStarted});quoteMap={...quoteMap,...next};delete document.body.dataset.quotesStale;saveQuotes(next);$('#marketSummary').innerHTML='<span class="live-dot"></span><span>시장 연결됨 · '+new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false})+' 갱신</span>';renderWatch();renderHeader();}catch(e){quoteHealth.set(requestCurrentKey,{failed:true,at:requestStarted});paintConnection();$('#marketSummary').innerHTML='<span class="live-dot" style="background:#eab675"></span><span>연결 지연 · '+esc(e.message)+'</span>';}}
const PennyNativeOr=()=>globalThis.PennyNative;
function startPoll(){clearTimeout(pollTimer);if(!active)return;pollTimer=setTimeout(async()=>{await Promise.allSettled([updateQuotes(),active&&view==='chart'&&!fetching&&!drawingUiOpen&&['upbit','binance','pc'].includes(state.provider)?reload():Promise.resolve()]);startPoll();},Math.max(5,Number(state.poll))*1000);}
window.__nativeLifecycle=isActive=>{active=isActive;home?.setActive(isActive);if(!active){clearTimeout(pollTimer);window.__pauseCompass?.();}else{account?.resumed();void updateQuotes();startPoll();window.__resumeSync?.();window.__prefetchRun?.();if(view==='compass')window.__openCompass?.();}};document.addEventListener('visibilitychange',()=>window.__nativeLifecycle(!document.hidden));
const LOGO_COLORS=['#6a6a6a','#3f7a5e','#8c5b6e','#666666','#8c6e3f','#636363','#7a4a4a','#4a7a6e'];
function logoColor(s){let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))>>>0;return LOGO_COLORS[h%LOGO_COLORS.length];}
function renderWatchTabs(){const groups=groupsOf(state),names=state.bookmarkGroups?.names||{};if(watchList!=='all'&&!groups.includes(watchList))watchList='all';$('#watchLists').innerHTML=groups.map(c=>'<button class="bookmark-swatch" data-bookmark-group="'+c+'" aria-label="'+esc(names[c]||WATCH_NAMES[c])+' 북마크" aria-pressed="'+(watchList===c)+'"><i style="background:'+WATCH_COLORS[c]+'"></i></button>').join('')+'<button id="bookmarkGroups" class="bookmark-swatch" aria-label="북마크 그룹 관리">⋯</button>';
 // 2.8.48: no separate "all" swatch; tapping the selected colour again shows every bookmark
 $$('[data-bookmark-group]').forEach(b=>b.onclick=()=>{watchList=watchList===b.dataset.bookmarkGroup?'all':b.dataset.bookmarkGroup;renderWatch();});$('#bookmarkGroups').onclick=editBookmarkGroups;}
// ---- 마켓 탭: 북마크 · 최근 본 · 지수 · 매크로 · 코인 (토스식 보조 탭, 지표는 2단 카드) ----
const MARKET_SETS={
 market:[['지수',[['KOSPI','코스피'],['KOSDAQ','코스닥'],['XSP','S&P 500'],['NDX','나스닥 100'],['YM','다우 선물'],['RTY','러셀 2000 선물'],['NQ','나스닥100 선물'],['TA35','텔아비브 35']]],
  ['매크로',[['VIX','VIX 변동성'],['DXY','달러 인덱스'],['USDKRW','원 · 달러'],['USDJPY','엔 · 달러'],['GOLD','금'],['SILVER','은'],['COPPER','구리'],['OIL','WTI 원유'],['BRENT','브렌트유'],['NATGAS','천연가스'],['US5Y','미국 5년 금리'],['US10Y','미국 10년 금리'],['US30Y','미국 30년 금리']]]],
 };
// 2.8.48: the 코인 tab is gone (a saved 'crypto' tab falls back to the bookmarks)
let marketTab=['bookmark','recent','market'].includes(state.marketTab)?state.marketTab:'bookmark';
const marketItems=()=>(MARKET_SETS[marketTab]||[]).flatMap(([,list])=>list).map(([symbol,name])=>({symbol,name,provider:'pc'}));
function renderMarketCards(){const unit=sym=>/^US\d+Y$/.test(sym)?'%':'';const card=([symbol,name])=>{const q=quoteMap['pc:'+symbol],ch=q?.change,sign=(ch??0)>=0?'up':'down',amount=amountOf(q);return '<button class="market-card" data-symbol="'+esc(symbol)+'"><span class="mc-name">'+esc(name)+'</span><strong class="mc-price">'+(Number.isFinite(q?.price)?fmt(q.price,'pc')+unit(symbol):'—')+'</strong><span class="mc-change '+sign+'">'+(Number.isFinite(ch)?pct(ch):'—')+(Number.isFinite(amount)&&amount!==0&&!unit(symbol)?' <i>'+(amount>0?'+':'')+fmtChg(amount,q?.price,'pc')+'</i>':'')+'</span></button>';};
 $('#marketGrid').innerHTML=(MARKET_SETS[marketTab]||[]).map(([title,list])=>'<h3 class="mc-section">'+esc(title)+'</h3>'+list.map(card).join('')).join('');
 $$('#marketGrid .market-card').forEach(b=>b.onclick=()=>{openSymbol(marketItems().find(x=>x.symbol===b.dataset.symbol));});}
function renderWatch(){$$('#marketTabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mtab===marketTab)));const list=marketTab==='bookmark'||marketTab==='recent';$('#bookmarkPanel').hidden=!list;$('#marketGrid').hidden=list;if(list)renderBookmarks();else renderMarketCards();}
$('#clearRecent').onclick=()=>{state.recent=[];save();renderWatch();};
$$('#marketTabs button').forEach(b=>b.onclick=()=>{marketTab=b.dataset.mtab;state.marketTab=marketTab;save();renderWatch();void updateQuotes();});
// 2.8.48: the small chart of a row comes from the candles already saved on the phone (daily, else hourly, else 15-minute), never from a new request;
// a symbol with nothing saved shows no chart (asked again after a minute, a drawn one is refreshed every 10 minutes). The live price is its last point.
const sparkCache=new Map();let sparkRun=0;
const sparkFresh=id=>{const e=sparkCache.get(id);return e&&Date.now()-e.t<(e.c?600000:60000)?e:null;};
async function fillSparks(items){const run=++sparkRun;
 for(const w of items){const id=w.provider+':'+w.symbol;if(sparkFresh(id))continue;let c=null;
  for(const [iv,limit] of [['1d',30],['1h',40],['15m',48]]){try{c=sparkCloses((await getBars(id+':'+iv,600))?.bars,limit);}catch{}if(c)break;}
  sparkCache.set(id,{t:Date.now(),c});if(run!==sparkRun)continue;
  const q=quoteMap[id],slot=[...document.querySelectorAll('.bm-spark')].find(e=>e.dataset.spark===id);if(slot)slot.innerHTML=sparkSvg(c,q&&!q.cached?q.price:undefined,{dir:Number.isFinite(q?.change)?(q.change>=0?'up':'down'):undefined});}}
// 2.8.49: real logos instead of letters. The phone fetches them natively (LogoStore: Upbit for coins, Toss for stocks, kept on disk 30 days) and returns
// a data URI; it becomes a short blob: address once per logo. No logo (indexes, rates, an unknown ticker) or no answer: the letter circle stays.
const logoCache=new Map(),logoBusy=new Set();   // 'stock:NVDA' -> {t, u: blob url | ''}
const logoFresh=key=>{const e=logoCache.get(key);return e&&Date.now()-e.t<(e.u?86400000:120000)?e:null;};
function logoIcon(w,cls,letterHtml,bg,tail=''){const sp=logoSpec(w),k=sp?sp.k+':'+sp.s:'',lg=k?logoFresh(k):null;
 return '<span class="'+cls+(lg?.u?' has-logo':'')+'"'+(k?' data-logo="'+esc(k)+'"':'')+(bg&&!lg?.u?' style="background:'+bg+'"':'')+'>'+(lg?.u?'<img class="logo-img" src="'+lg.u+'" alt="">':letterHtml)+tail+'</span>';}
function applyLogos(){for(const el of document.querySelectorAll('[data-logo]')){const e=logoFresh(el.dataset.logo);if(!e?.u||el.querySelector('.logo-img'))continue;
 const img=document.createElement('img');img.className='logo-img';img.alt='';img.src=e.u;const dot=el.querySelector('i');el.textContent='';el.append(img);if(dot)el.append(dot);el.classList.add('has-logo');el.style.background='';}}
async function fillLogos(specs){const need=[...new Map(specs.filter(Boolean).map(x=>[x.k+':'+x.s,x])).values()].filter(x=>!logoFresh(x.k+':'+x.s)&&!logoBusy.has(x.k+':'+x.s));
 for(let i=0;i<need.length;i+=10){const chunk=need.slice(i,i+10);for(const x of chunk)logoBusy.add(x.k+':'+x.s);let got={};
  try{got=(await stockCall('logos',{items:chunk}))?.logos||{};}catch{}
  for(const x of chunk){const k=x.k+':'+x.s;logoBusy.delete(k);logoCache.set(k,{t:Date.now(),u:typeof got[k]==='string'&&got[k]?dataUriToBlobUrl(got[k]):''});}
  applyLogos();}}
function renderBookmarks(){const recentTab=marketTab==='recent';renderWatchTabs();$('#watchLists').hidden=recentTab;$('#watchSort').hidden=recentTab;$('#addWatch').hidden=recentTab;$('#recentBar').hidden=!recentTab;let items=recentTab?(state.recent||[]).filter(r=>r&&r.symbol).slice(0,30):state.watch.filter(w=>watchList==='all'||colorOf(w)===watchList);const sort=$('#watchSort').value;if(sort==='change')items=items.slice().sort((a,b)=>(quoteMap[b.provider+':'+b.symbol]?.change??-Infinity)-(quoteMap[a.provider+':'+a.symbol]?.change??-Infinity));if(sort==='name')items=items.slice().sort((a,b)=>a.name.localeCompare(b.name,'ko'));
 $('#watchList').innerHTML=items.length?items.map(w=>{const id=w.provider+':'+w.symbol,q=quoteMap[id],price=q?.price??imports[w.symbol]?.at(-1)?.close,ch=q?.change,sign=(ch??0)>=0?'up':'down',tk=tickerOf(w),spark=sparkSvg(sparkFresh(id)?.c,q&&!q.cached?q.price:undefined,{dir:Number.isFinite(ch)?sign:undefined});   // 2.8.48: icon + ticker (name below) + small chart + price / change
  return '<button class="bookmark-row" data-symbol="'+esc(w.symbol)+'" data-provider="'+esc(w.provider)+'">'+logoIcon(w,'bm-icon','<b>'+esc(initialOf(w))+'</b>',logoColor(tk),recentTab?'':'<i style="background:'+WATCH_COLORS[colorOf(w)]+'"></i>')+'<span class="bookmark-name" title="'+esc(w.name||w.symbol)+'"><strong>'+esc(tk)+'</strong><small>'+esc(w.name||'')+'</small></span><span class="bm-spark" data-spark="'+esc(id)+'">'+spark+'</span><span class="bm-quote"><strong class="bookmark-price">'+fmt(price,w.provider)+'</strong><span class="'+sign+'">'+pct(ch)+'</span></span></button>';}).join(''):'<div class="empty">'+(recentTab?'최근 본 종목이 없습니다.':'이 그룹에 북마크가 없습니다.')+'</div>';

 void fillSparks(items);void fillLogos(items.map(logoSpec));
 $$('#watchList button').forEach(e=>{const item=()=>[...state.watch,...(state.recent||[])].find(w=>w.symbol===e.dataset.symbol&&w.provider===e.dataset.provider);let timer=0,held=false,sx=0,sy=0;
  const stop=()=>{clearTimeout(timer);timer=0;};
  e.onpointerdown=ev=>{held=false;sx=ev.clientX;sy=ev.clientY;stop();timer=setTimeout(()=>{timer=0;held=true;try{navigator.vibrate?.(15);}catch{}editWatch(item());},550);};
  e.onpointermove=ev=>{if(timer&&(Math.abs(ev.clientX-sx)>10||Math.abs(ev.clientY-sy)>10))stop();};
  e.onpointerup=stop;e.onpointercancel=stop;e.oncontextmenu=ev=>{ev.preventDefault();};
  e.onclick=()=>{if(held){held=false;return;}openSymbol(item());};});}
$('#watchSort').onchange=renderWatch;
async function openSymbol(item){if(!item?.symbol)return;closeDrawingTools();state.provider=phoneProvider(item.symbol,item.provider);state.symbol=item.symbol;state.name=item.name;state.interval=safeInterval(state);loadedAt=0;chart?.setDataContext({symbol:state.symbol,exchange:state.provider,interval:state.interval});setIndicators();quoteMap[state.provider+':'+state.symbol]??={};save();$('#sheet').close();navigate('chart');await reload(true);void updateQuotes();}
let stockDir=null;
const loadDir=async()=>stockDir??=await import('./symbols.mjs');
// 2.8.59: flow rows and popups show the Korean name next to the code (000660 -> SK하이닉스); the directory loads once, lazily.
let krNames=null;setFlowNameLookup(code=>{if(!/^\d[0-9A-Z]{5}$/.test(String(code||'')))return '';if(!krNames){void loadDir().then(d=>{if(krNames)return;krNames=new Map((d.KR||[]).map(r=>[r[0],r[1]]));try{renderTimeline();}catch{}});return '';}return krNames.get(code)||'';});
// Large caps first when several names match equally (삼전 -> 삼성전자 before 삼영전자), as in the PC search.
const POPULAR=new Set('NVDA AAPL MSFT AMZN GOOGL GOOG META TSLA AVGO AMD NFLX PLTR IONQ SPY QQQ TQQQ SOXL COST JPM V MU INTC ORCL TSM ASML COIN MSTR 069500 229200 042700 012450 015760 005930 000660 373220 207940 005380 000270 068270 105560 035420 035720 005490 006400 051910 055550 012330 028260 086790 032830 009150 066570 034020 247540 086520 196170 323410 329180 000810 003550 096770 017670 030200 316140 010130 011200 009540 042660 267260 352820 259960 090430 018260 034730 010950 033780 003670 011170 004020 128940 138040'.split(' '));
const relatedSearches=new WeakMap(),searchKeys=new WeakMap();
// 2.9.0: the scores of the PC search (4.2.0 symbol-search.mjs): name / ticker / initials here, Korean names, brands and themes in related-search.mjs.
async function searchStocks(dir,market,query){
 const sp=await import('./ko-spelling.mjs');
 const forms=sp.variants(query);if(!forms.length)return [];const typed=query.trim(),rawCho=/^[ㄱ-ㅎ]+$/.test(typed)?typed:'',kr=market==='kr';
 const list=kr?dir.KR:dir.US;let related=relatedSearches.get(list);if(!related){related=createRelatedSearch(list,{symbol:r=>r[0],name:r=>r[1],market:()=>kr?'KR':'US',aliases:dir.US_ALIAS,locale:()=>document.documentElement.lang});relatedSearches.set(list,related);}
 let keys=searchKeys.get(list);if(!keys)searchKeys.set(list,keys=list.map(r=>({r,sym:r[0].toLowerCase(),name:sp.norm(r[1]),cho:kr?sp.choseong(r[1]):''}))); // once per list: every keystroke searches 12,000 rows
 const score=({sym,name,cho},f)=>{
  if(sym===f)return 100;if(sym.startsWith(f))return 85-Math.min(sym.length-f.length,10);if(name===f)return 95;if(name.startsWith(f))return 70;if(rawCho&&cho.startsWith(rawCho))return 65;if(sym.includes(f))return 55;if(name.includes(f))return 45;return rawCho&&cho.includes(rawCho)?35:0;};
 const found=new Map(),reasons=new Map();
 for(const k of keys){let best=0;for(const f of forms)best=Math.max(best,score(k,f));if(best)found.set(k.r,best);}
 for(const h of related(query)){found.set(h.row,Math.max(found.get(h.row)||0,h.score));if(h.reason)reasons.set(h.row,h);}
 // lenient fallback when little was found: every typed character appears in order (삼전 -> 삼성전자)
 if(found.size<5&&forms[0].length>=2)for(const {r,name} of keys){if(found.size>=60)break;if(!found.has(r)&&forms.some(f=>sp.subsequence(name,f)))found.set(r,20);}
 return [...found].map(([r,s])=>[s+(POPULAR.has(r[0])&&!reasons.get(r)?.related?9:0),r]).sort((x,y)=>y[0]-x[0]||x[1][0].length-y[1][0].length||x[1][0].localeCompare(y[1][0])).slice(0,60)
  .map(([s,r])=>{const ko=kr?'':koreanName(r[0])||dir.US_ALIAS[r[0]]||'',h=reasons.get(r);return {symbol:r[0],name:ko||r[1],display:ko&&ko!==r[1]?ko+' · '+r[1]:r[1],provider:'pc',tags:[],exchange:r[2],reason:h?(h.related?'연관 · ':'')+h.reason:'',rk:(110-s)/20,pop:0};});
}
const SEARCH_SCOPES=[['all','전체'],['kr','한국'],['us','미국'],['coin','코인'],['macro','지표'],['csv','내 CSV']];
function openSearch(){sheet('종목 찾기',`<div class="search-box"><input id="searchQuery" class="search-input" type="search" placeholder="종목명 · 티커 · 초성 · 테마 (엔비디아, 빅테크, 정유주)" aria-label="종목 검색" autocomplete="off" autocapitalize="off" spellcheck="false"></div><div class="chips search-scopes">${SEARCH_SCOPES.map(([id,name])=>`<button class="chip" data-scope="${id}">${name}</button>`).join('')}</div><div id="searchResults"></div>`,()=>{
 let scope=SEARCH_SCOPES.some(x=>x[0]===state.searchScope)?state.searchScope:'all',current=[],token=0;
 const match=(w,q)=>(w.symbol+' '+(w.name||'')+' '+(w.display||'')).toLowerCase().includes(q.toLowerCase());
 const paint=async()=>{const my=++token;$$('[data-scope]').forEach(e=>e.classList.toggle('selected',e.dataset.scope===scope));const query=$('#searchQuery').value.trim();let list=[],note='';
  const stocks=scope==='all'||scope==='kr'||scope==='us';
  if(stocks||scope==='macro'){
   if(query){
    const dir=stocks?await loadDir():null;if(my!==token)return;
    const [kr,us]=stocks?await Promise.all([scope==='us'?[]:searchStocks(dir,'kr',query),scope==='kr'?[]:searchStocks(dir,'us',query)]):[[],[]];if(my!==token)return;
    const {macroHits}=await import('./macro-symbols.mjs');if(my!==token)return;
    const macro=scope==='kr'||scope==='us'?[]:macroHits(query).map(h=>({...h,rk:0,pop:1})),seen=new Set(macro.map(h=>h.symbol));
    const coins=scope==='all'&&query.length>=2?universe.filter(w=>(w.provider==='upbit'||w.provider==='binance')&&match(w,query)).slice(0,6).map(w=>({...w,rk:3,pop:0})):[];
    list=[...macro,...[...kr,...us].filter(r=>!seen.has(r.symbol)),...coins].sort((x,y)=>x.rk-y.rk||(y.pop||0)-(x.pop||0)||(x.provider==='pc'&&/^\d/.test(x.symbol)?1:0)-(y.provider==='pc'&&/^\d/.test(y.symbol)?1:0)||x.symbol.length-y.symbol.length).slice(0,80);
    if(!hasPeer&&!state.keysKnown&&list.length)note='<div class="muted-note">PC 없이 휴대폰에서 기본 시세를 조회합니다. 토스·Alpaca 키가 있으면 설정한 제공처를 우선 사용합니다.</div>';
   }else if(scope==='macro'){const {MACRO}=await import('./macro-symbols.mjs');if(my!==token)return;list=MACRO.map(e=>({symbol:e.symbol,name:e.name,display:e.name+' · 지표',provider:'pc',tags:[],exchange:'MACRO'}));}
   else{const recent=(state.recent||[]).filter(r=>r&&r.symbol&&(scope==='all'||(scope==='kr')===/^\d/.test(r.symbol))).slice(0,12);list=recent;note='<div class="muted-note">'+(recent.length?'최근 본 종목입니다. ':'')+'한국 · 미국 주식, 지표, 코인을 한 번에 찾습니다. 한글 이름, 초성, 비슷한 발음, 제품 이름(신라면), 테마(정유주)로도 찾을 수 있습니다.</div>';}}
  else if(scope==='csv')list=Object.keys(imports).map(symbol=>({symbol,name:symbol,provider:'csv',tags:[]})).filter(w=>match(w,query)).slice(0,60);
  else list=universe.filter(w=>w.provider==='upbit'||w.provider==='binance').filter(w=>!query||match(w,query)).slice(0,60);
  current=list;if(list.length&&scope!=='csv'){clearTimeout(window.__warmTimer);window.__warmTimer=setTimeout(()=>prefetch.warm(current),500);}
  $('#searchResults').innerHTML=note+(list.map((w,i)=>`<button class="search-result" data-index="${i}">${logoIcon(w,'coin-icon',esc(w.symbol.replace('KRW-','').replace('USDT','').slice(0,3)),'')}<div><strong>${esc(w.display||w.name)}</strong><small>${esc(w.symbol)}${w.exchange?' · '+esc(w.exchange):''}</small></div><span class="badge">${esc(w.reason||w.exchange||label(w.provider))}</span></button>`).join('')||(query?'<div class="empty">검색 결과가 없습니다.</div>':''));void fillLogos(list.map(logoSpec));
  $$('[data-index]').forEach(e=>e.onclick=()=>openSymbol(current[Number(e.dataset.index)]));};
 $$('[data-scope]').forEach(e=>e.onclick=()=>{scope=e.dataset.scope;state.searchScope=scope;paint();});
 let typing=0;$('#searchQuery').oninput=()=>{clearTimeout(typing);typing=setTimeout(paint,80);};paint();setTimeout(()=>$('#searchQuery')?.focus(),60);});}
$('#addWatch').onclick=$('#symbolPicker').onclick=$('#symbolLogo').onclick=$('#bigSearch').onclick=openSearch;
// relay server: decrypted events from other devices (alarms / changes)
const relay=installRelay({$,sheet,toast,native:PennyNativeOr,onEvents:list=>{for(const ev of list){let b={};try{b=JSON.parse(ev.body);}catch{}
   if(ev.type==='alarm'&&b.interval==='flow'){
   const row=recordFromAlarm(b,ev);if(acceptFlow(row)&&row.unusual&&flowOn()){try{PennyNativeOr()?.notifyPrice?.(row.title,row.message);}catch{}}continue;
  }
  if(ev.type==='alarm'){const title=String(b.title||'알람'),text=String(b.text||'');
  // rings like the phone's own price alerts: same notification channel, so the sound/vibration are the ones set for Penny on this phone
  try{PennyNativeOr()?.notifyPrice?.(title,text||title);}catch{}
  if(b.test){sheet('테스트입니다','<div class="setup-big">테스트입니다</div><p class="small">'+esc(text)+'</p><p class="small muted">PC에서 보낸 시험 알람이 이 폰에 도착했습니다. 실제 알람도 이렇게 울립니다. (알람 기록에는 남기지 않습니다)</p>');}
  else{state.history.unshift({id:'relay-'+ev.id,name:b.title||'알람',symbol:b.symbol||'',provider:phoneProvider(b.symbol,b.provider),actual:b.price??null,direction:b.direction||'above',time:ev.ts});state.history=state.history.slice(0,100);save();renderAlerts();toast(title+(text?' · '+text:''));}} else if(ev.type==='change'){state.relayChanges=(state.relayChanges||[]).concat([{id:ev.id,from:ev.from,ts:ev.ts,kind:b.kind||''}]).slice(-50);save();}}}});
let lastWatchSig='',watchTimer=0;
// 2.8.45: the phone is the reference. It sends its whole list + how far it read the PC's changes (ack); the PC sends only changed items.
const watchMsg=()=>{const m=watchAuthority(wsync(),state.watch,syncOrigin);let body=JSON.stringify(m);if(body.length>39000){m.items=m.items.map(({tags,color,...i})=>i);body=JSON.stringify(m);}return body;};
const watchMsgSig=()=>{const m=watchAuthority(wsync(),state.watch,syncOrigin);return JSON.stringify([m.ack,m.items.map(i=>[i.provider,i.symbol,i.name])]);};
const relayPc=()=>{const s2=relay.state();return (s2?.devices||[]).find(d=>d.kind==='pc'&&d.status==='active'&&(d.device_id||d.id)!==s2.deviceId);};
const sendWatch=(force)=>{const st=relay.state();if(!st?.registered||st.status==='pending'||!relayPc())return false;const sig=watchMsgSig();if(!force&&sig===lastWatchSig)return false;lastWatchSig=sig;PennyNativeOr()?.relaySend?.('change',watchMsg());return true;};
window.__watchChanged=()=>{const st=relay.state();if(!st?.registered||st.status==='pending')return;if(watchMsgSig()===lastWatchSig)return;clearTimeout(watchTimer);watchTimer=setTimeout(()=>sendWatch(false),3000);};
window.__relayChanges=()=>PennyNativeOr()?.relayInbox?.();
function applySyncedWatch(items,meta){
 const d=watchDecision(state,items,meta);state.watchSyncSeen??={};state.watchSyncSeen[meta.source]=d.seen;
 if(d.apply){state.watch=d.watch;state.watchModifiedAt=d.stamp||state.watchModifiedAt||0;state.watchSource=meta.source;state.modifiedAt=Math.max(Number(state.modifiedAt)||0,d.stamp);}
 if(d.reason==='conflict')toast('PC 목록의 수정 시각이 없어 충돌을 보류했습니다. 휴대폰 목록을 보존합니다.');
 watchHash=JSON.stringify(state.watch);lastWatchSig=watchMsgSig();syncHash=syncContent();save();if(d.apply)renderWatch();return d;
}
// PC changes (v2): applied in the order this phone receives them, stamped with the phone's clock; the answer goes back at once
function applyPcOps(msg){
 const before=Number(wsync().seen[msg.pc])||0,r=applyOps(wsync(),state.watch,msg);if(r.changed){state.watch=r.watch;state.watchModifiedAt=wsync().clock;state.watchSource='pc:'+msg.pc;}
 if(r.changed||r.ack>before)state.modifiedAt=Math.max(Date.now(),Number(state.modifiedAt||0)+1);   // newer phone document -> the LAN sync carries the answer (ack) to the PC
 watchHash=JSON.stringify(state.watch);syncHash=syncContent();save();if(r.changed)renderWatch();return r;
}
window.__relayInbox=list=>{let v2=false;for(const ev of list||[]){try{const b=JSON.parse(ev.body);if(ev.type==='change'&&b.kind==='watch'&&b.v===2&&b.from==='pc'){applyPcOps(b);v2=true;continue;}if(ev.type!=='change'||b.kind!=='watch'||!Array.isArray(b.items))continue;const at=Number(b.modifiedAt)||Number(ev.ts);if(!Number.isFinite(at)||at<=0)continue;applySyncedWatch(b.items,{at,source:String(ev.from||'relay')});}catch(e){toast('동기화 목록을 적용하지 못했습니다 · '+e.message);}}if(v2){clearTimeout(watchTimer);sendWatch(false);}};
let lastLink=0;const linkPcs=()=>{if(Date.now()-lastLink<180000)return;lastLink=Date.now();PennyNativeOr()?.relayLinkPc?.();};
window.__linkPcs=linkPcs;
setTimeout(()=>{relay.ensure();relay.refresh();relay.poll();PennyNativeOr()?.relayInbox?.();try{if(!localStorage.getItem('penny.notifAsked')){localStorage.setItem('penny.notifAsked','1');PennyNativeOr()?.enableNotifications?.();}}catch{}},1500);
let relayTick=0;setInterval(()=>{if(document.hidden)return;const st=relay.state();relayTick++;if(!st?.registered)return relay.ensure();if(st.status==='pending'||relayTick%5===0)relay.refresh();if(st.status!=='pending')relay.poll();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&relay.state()?.registered){relay.poll();PennyNativeOr()?.relayInbox?.();}});
window.__lockState=l=>{const sw=$('#appLockSwitch');if(!sw)return;sw.checked=!!l.enabled;sw.disabled=!l.available;$('#appLockHint').textContent=l.available?'휴대폰에 설정한 지문(또는 화면 잠금)으로만 앱이 열립니다. 앱을 종료하거나 30분 이상 벗어나면 다시 확인하고, 켜고 끌 때도 지문이 필요합니다.':'이 휴대폰에 지문 또는 화면 잠금이 설정되어 있지 않아 앱 잠금을 쓸 수 없습니다. 휴대폰 설정에서 먼저 지문/화면 잠금을 설정하세요.';};
$('#appLockSwitch').onchange=e=>{PennyNativeOr()?.setAppLock?.(e.target.checked);};
PennyNativeOr()?.lockState?.();
judgeUi=installJudgment({$,sheet,drawPlan,current:()=>{const now=Math.floor(Date.now()/1000),session=sessionAt(now,state.provider,state.symbol),q=quoteMap[state.provider+':'+state.symbol];return {provider:state.provider,symbol:state.symbol,name:state.name,interval:state.interval,bars,session,sessionDay:dayInZone(now,state.provider,state.symbol),livePrice:session==='pre'&&Number.isFinite(q?.extendedPrice)&&!q.cached?q.extendedPrice:0,liveTime:now};},getBarsFor:async key=>(await getBars(key))?.bars||null,fetchDaily:(symbol,provider='pc')=>loadCandles({provider,symbol,interval:'1d'},imports,true,{count:750}),saveDaily:(symbol,daily,provider='pc')=>putBars(provider+':'+symbol+':1d',daily,'1d'),financial:symbol=>localFinancial(symbol),getAiApp:()=>state.aiApp??AI_APPS[0][0],setAiApp:pkg=>{state.aiApp=pkg;save();},shareAnalysis:({context,prompt,pkg})=>{if(context.symbol!==state.symbol||context.chartInterval!==state.interval)throw Error('차트가 바뀌었습니다. 판정을 다시 열어주세요.');const data=chartImageData();if(!data)throw Error('보낼 차트 이미지가 없습니다. 차트를 먼저 불러와주세요.');if(!PennyNativeOr()?.shareToAi)throw Error('AI 앱 전달은 Android 앱에서 사용할 수 있습니다.');PennyNative.shareToAi(data,prompt,pkg);}});


// notifications are what makes an alarm audible: say so when they are off (a re-install resets the permission)
window.__notifState=on=>{const b=$('#notifBanner');if(b)b.hidden=!!on;};
$('#notifOn').onclick=()=>{PennyNativeOr()?.enableNotifications?.();setTimeout(()=>PennyNativeOr()?.openNotificationSettings?.(),1200);};
const askNotif=()=>PennyNativeOr()?.notificationsState?.();
setTimeout(askNotif,1200);document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(askNotif,600);});
$('#favorite').onclick=()=>editWatch();
$('#refreshChart').onclick=()=>void reload(true);
const BM_COLOR={red:'#ef5350',orange:'#ff9800',yellow:'#fdd835',green:'#26a69a',blue:'#4f8cff',purple:'#a77bff',pink:'#ff6fa8'},BM_ORDER=Object.keys(BM_COLOR);
function pcBookmarks(){
 let org=null;try{org=JSON.parse(localStorage.getItem('penny.pcIndOrg.v1')||'null');}catch{}
 if(!org||typeof org!=='object')return [];
 const colors=org.colors||{},assign=org.assign||{},names=org.indicatorNames||{},rank=Array.isArray(org.order?.root)?org.order.root:[];
 const keys=new Set([...Object.keys(colors).filter(k=>colors[k]),...Object.keys(assign).filter(k=>assign[k]==='root')]),out=[];
 for(const key of keys){
  let id='';
  if(key.startsWith('b:'))id=key.slice(2);
  else if(key.startsWith('l:')){const sc=(pcSet.scripts||[]).find(s=>s&&s.lib===key.slice(2));if(sc)id='script-'+sc.id;}
  if(!id||!hasIndicator(id))continue;
  let def=null;try{def=getIndicator(id);}catch{}
  out.push({key,id,name:String(names[key]||def?.name||id),color:BM_COLOR[colors[key]]||'',ci:BM_ORDER.indexOf(colors[key]),ri:rank.indexOf(key)});
 }
 out.sort((x,y)=>((x.ri<0?1e9:x.ri)-(y.ri<0?1e9:y.ri))||((x.ci<0?9:x.ci)-(y.ci<0?9:y.ci))||x.name.localeCompare(y.name,'ko'));
 return out;
}
function openIndicators(){
 const raw=pcSet.map?(pcSet.map.bySymbol?.[String(state.symbol).toUpperCase()]||pcSet.map.fallback||[]):[];
 openIndicatorSheet({bookmarks:pcBookmarks,sheet,$,$$,toast,state,save:()=>{state.indOwnTouched=true;save();},setIndicators,pcInfo:()=>({available:!!pcSet.map&&raw.length>0}),
  layers:()=>{const own=state.indicatorSettings||[];return {drawings:drawingCount,items:allIndicatorItems().map(it=>({id:it.id,own:own.indexOf(it),settings:it.settings}))};},bandAlert:s=>openBandAlert(s),bandAlertOn:s=>state.drawAlerts.some(a=>a.enabled&&a.kind==='bb'&&a.provider===state.provider&&a.symbol===state.symbol&&a.params?.length===Math.max(2,Math.round(Number(s?.length)||20))&&a.params?.stdDev===(Number(s?.stdDev)||2)),
  isOff:key=>layerOff().includes(key),
  setOff:(key,off)=>{const l=layerOff(),i=l.indexOf(key);if(off&&i<0)l.push(key);if(!off&&i>=0)l.splice(i,1);save();if(key==='drawings'){if(drawingUiOpen)closeDrawingTools();applyDrawings();}else setIndicators();},
  // 2.8.53: hide / show every layer of this chart at once, and take every one of "내 지표" off (PC indicators and drawings are never taken off, only hidden)
  setAllOff:off=>{state.layerOff=off?withHidden(layerOff(),[...(drawingCount>0?['drawings']:[]),...allIndicatorItems().map(i=>i.id)]):[];save();if(drawingUiOpen)closeDrawingTools();applyDrawings();setIndicators();},
  removeAll:()=>{const own=state.indicatorSettings||[],pc=(pcIndicatorList()||[]).map(p=>p.id);state.layerOff=withoutRemoved(layerOff(),own.map(i=>i.id),pc);own.splice(0);save();setIndicators();}});
}
$('#indicatorsButton').onclick=openIndicators;
function chartOptions(){ensureChart();sheet('간단 차트',`<label class="field"><span>캔들 종류</span><select id="typePicker"><option value="candlestick">캔들</option><option value="line">라인</option><option value="area">영역</option></select></label>${isUsStock(state.provider,state.symbol)?'<label class="field"><span>표시 범위 (분봉)</span><select id="viewPicker"><option value="rth">정규장만 보기</option><option value="eth">프리장·애프터까지 다 보기</option></select></label>':''}${sessionAt(Math.floor(Date.now()/1000),state.provider,state.symbol)?'<label class="field"><span>프리장·애프터 구분 방식</span><select id="sessionPicker"><option value="shade">프리장·애프터를 배경색으로 구분</option><option value="dim">정규장 밖 구간을 흐리게</option><option value="off">구분하지 않음</option></select></label>':''}<label class="field"><span>가격 축</span><select id="priceScalePicker"><option value="linear">선형</option><option value="logarithmic">로그</option><option value="percentage">비율(%)</option><option value="indexed-to-100">100 기준</option></select></label><label class="setting-row">매수·매도 체결 표시<input id="chartTradeMarks" type="checkbox"></label><label class="field"><span>매수·매도 표시 방식</span><select id="chartTradeMarkStyle"><option value="arrows">화살표 봉 위아래</option><option value="letters">B·S 문자와 체결 가격선</option></select></label><p class="small muted">연결된 PC의 매매일지 체결 내역입니다. 지표가 만든 매수·매도 신호와는 별개입니다.</p><div class="row"><button id="fitChart" class="secondary">보기 재정렬</button><button id="fullChart" class="secondary">전체화면</button></div><button id="editTags" class="secondary wide">북마크 편집</button>`,()=>{$('#priceScalePicker').value=AXIS_MODES.includes(state.priceScale)?state.priceScale:'linear';$('#priceScalePicker').disabled=isYieldSymbol(state.symbol,state.provider);$('#priceScalePicker').onchange=e=>{state.priceScale=e.target.value;save();applyPriceScale();chart.setPriceAxisAutoFit(0,'right',true);};
$('#chartTradeMarks').checked=state.tradeMarks!==false;$('#chartTradeMarks').onchange=e=>{state.tradeMarks=e.target.checked;save();executionMarks.refresh();renderSettings();};$('#chartTradeMarkStyle').value=state.tradeMarkStyle==='arrows'?'arrows':'letters';$('#chartTradeMarkStyle').onchange=e=>{state.tradeMarkStyle=e.target.value;save();executionMarks.refresh();renderSettings();};
$('#typePicker').value=chartType(state,bars);const vp=$('#viewPicker');if(vp){vp.value=state.sessionView==='eth'?'eth':'rth';vp.onchange=()=>{state.sessionView=vp.value;save();sessionKey='x';writeChart();};}
const sp=$('#sessionPicker');if(sp){sp.value=state.sessionStyle||'shade';sp.onchange=()=>{state.sessionStyle=sp.value;sessionKey='x';save();};}$('#typePicker').querySelector('[value=candlestick]').disabled=isYieldSymbol(state.symbol,state.provider);$('#typePicker').onchange=e=>{state.type=e.target.value;save();activeSeriesType=chartType(state,bars);chart.setSeriesType(series,activeSeriesType);applySeriesStyle();writeChart();};$('#fitChart').onclick=()=>{writeChart(true);$('#sheet').close();};$('#fullChart').onclick=()=>{document.body.classList.toggle('fullchart');$('#sheet').close();requestAnimationFrame(resizeCharts);};$('#editTags').onclick=editWatch;});}
$('#chartMenu').onclick=chartOptions;
function editWatch(target){const w=target||state.watch.find(x=>x.symbol===state.symbol&&x.provider===state.provider),cur=w||{symbol:state.symbol,provider:state.provider,name:state.name};sheet('관심종목 편집 · '+(cur.name||cur.symbol),`<label class="field"><span>표시 이름</span><input id="watchName" maxlength="100" value="${esc(cur.name)}"></label><label class="field"><span>북마크 색상</span><select id="watchColor">${groupsOf(state).map(c=>'<option value="'+c+'">'+esc(state.bookmarkGroups?.names?.[c]||WATCH_NAMES[c])+'</option>').join('')}</select></label><button id="saveWatch" class="primary wide">북마크 저장</button><button id="removeWatch" class="secondary wide danger">관심목록에서 제거</button>`,()=>{$('#watchColor').value=w?colorOf(w):(watchList==='all'?'red':watchList);$('#saveWatch').onclick=()=>{const name=$('#watchName').value.trim()||cur.symbol,tags=w?.tags||[],color=$('#watchColor').value;if(w)Object.assign(w,{name,tags,color});else state.watch.push({symbol:state.symbol,provider:state.provider,name,tags,color});if(cur.symbol===state.symbol&&cur.provider===state.provider)state.name=name;save();renderWatch();renderHeader();$('#sheet').close();};$('#removeWatch').onclick=()=>{state.watch=state.watch.filter(x=>x!==w);save();renderWatch();renderHeader();$('#sheet').close();};});}
$('#snapshotButton').onclick=()=>{if(!chart||!bars.length)return toast('차트 데이터가 필요합니다');const original=chart.takeScreenshot();const out=document.createElement('canvas');out.width=original.width;out.height=original.height+100;const c=out.getContext('2d');c.fillStyle=chartTheme().background;c.fillRect(0,0,out.width,out.height);c.drawImage(original,0,70);c.fillStyle=chartTheme().axisText;c.font='bold 22px sans-serif';c.fillText('penny · '+state.symbol+' · '+state.interval,20,32);c.font='14px sans-serif';c.fillText(label(state.provider)+' · '+(status==='live'?'시세 조회':status==='cache'||status==='refresh'?'오프라인 캐시':'샘플 / 가져온 데이터')+' · '+day(Date.now()),20,54);c.fillText('Penny Chart Android '+VERSION+'',20,out.height-10);const data=out.toDataURL('image/png');if(PennyNativeOr())PennyNative.shareImage(data);else download('Penny-Chart.png',data,true);};
function newAlert(editId){const edit=typeof editId==='string'?state.alerts.find(a=>a.id===editId):null,sym=edit?{symbol:edit.symbol,provider:edit.provider,name:edit.name}:{symbol:state.symbol,provider:state.provider,name:state.name};
 const last=edit?(quoteMap[sym.provider+':'+sym.symbol]?.price??edit.price):(bars.at(-1)?.close||quoteMap[sym.provider+':'+sym.symbol]?.price||0);
 const dirText=p=>!(last>0)||!(p>0)?'':p>last?'현재가보다 높음 · 위로 돌파하면 알림':p<last?'현재가보다 낮음 · 아래로 내려가면 알림':'';
 sheet(edit?'가격 알림 수정':'가격 알림 만들기',`<p class="small muted">${esc(sym.name||sym.symbol)} · ${esc(sym.symbol)}${last>0?' · 현재 '+fmt(last,sym.provider):''}</p><label class="field"><span>목표 가격 (${currency(sym.provider,sym.symbol)})</span><input id="alertPrice" type="number" min="0" step="any" inputmode="decimal" value="${edit?edit.price:(last||'')}"></label><div class="chips" id="alertQuick">${[-10,-5,-3,3,5,10].map(v=>`<button type="button" class="chip" data-pct="${v}">${v>0?'+':''}${v}%</button>`).join('')}</div><p class="small muted" id="alertHint">${esc(dirText(edit?edit.price:last))}</p><button id="saveAlert" class="primary wide">${edit?'저장':'알림 등록'}</button>${edit?'<button id="deleteAlert" class="secondary wide danger">이 알림 삭제</button>':''}`,()=>{
  const input=$('#alertPrice'),hint=()=>{$('#alertHint').textContent=dirText(Number(input.value));};input.oninput=hint;
  $$('#alertQuick [data-pct]').forEach(e=>e.onclick=()=>{if(!(last>0))return;const v=last*(1+Number(e.dataset.pct)/100);input.value=String(Number(v.toPrecision(7)));hint();});
  $('#saveAlert').onclick=()=>{const price=Number(input.value);if(!['upbit','binance','pc'].includes(sym.provider))return toast('가격 알림은 실시간 시세 종목에서 등록해주세요');if(!Number.isFinite(price)||price<=0)return toast('올바른 가격을 입력해주세요');const direction=last>0&&price<last?'below':'above';
   if(edit){Object.assign(edit,{price,direction,enabled:true});delete edit.cross;}else state.alerts.unshift({id:crypto.randomUUID(),symbol:sym.symbol,provider:sym.provider,name:sym.name,price,direction,enabled:true,createdAt:Date.now()});save();$('#sheet').close();renderAlerts();toast(edit?'알림을 수정했습니다':'가격 알림을 등록했습니다');};
  const del=$('#deleteAlert');if(del)del.onclick=()=>{removeAlert(edit.id);$('#sheet').close();};});}
function removeAlert(id){const i=state.alerts.findIndex(a=>a.id===id);if(i<0)return;state.alerts.splice(i,1);save();renderAlerts();toast('알림을 삭제했습니다');}
$('#alertButton').onclick=$('#newAlert').onclick=()=>newAlert();
function renderAlerts(){$('#alertsList').innerHTML=(state.alerts.length||state.drawAlerts.length)?state.alerts.map(a=>`<div class="alert-card${a.enabled?'':' off'}" data-alert-show="${esc(a.id)}"><div><strong>${esc(a.name||a.symbol)}</strong><small>${fmt(a.price,a.provider)} ${a.cross?'가격 도달':a.direction==='above'?'상향 돌파':'하향 이탈'} · ${a.enabled?'감시 중':'꺼짐'}</small></div><button data-alert-edit="${esc(a.id)}" class="textbtn" aria-label="알림 수정">수정</button><button type="button" class="tgl" role="switch" data-alert-toggle="${esc(a.id)}" aria-checked="${a.enabled?'true':'false'}" aria-label="${esc(a.name||a.symbol)} 알림 ${a.enabled?'끄기':'켜기'}"></button><button data-alert-delete="${a.id}" class="danger" aria-label="알림 삭제">✕</button></div>`).join('')+state.drawAlerts.map(a=>`<div class="alert-card draw${a.enabled?'':' off'}" data-draw-alert-show="${esc(a.id)}"><div><strong>${esc(a.name||a.symbol)}</strong><small>${BELL}${esc(KIND_NAME[a.kind]||'그림')} · ${esc(presetLabel(a))} · ${esc(a.interval)} · ${a.enabled?'감시 중':'꺼짐'}</small></div><button type="button" class="tgl" role="switch" data-draw-alert-toggle="${esc(a.id)}" aria-checked="${a.enabled?'true':'false'}" aria-label="${esc(a.name||a.symbol)} 알림 ${a.enabled?'끄기':'켜기'}"></button><button data-draw-alert-delete="${esc(a.id)}" class="danger" aria-label="그림 알림 삭제">✕</button></div>`).join(''):'<div class="empty">아직 등록한 알림이 없습니다.<br>차트에서 원하는 가격을 등록하거나, 그린 선·박스에 종 버튼으로 알림을 거세요.</div>';$$('[data-alert-toggle]').forEach(e=>e.onclick=ev=>{ev.stopPropagation();const a=state.alerts.find(a=>a.id===e.dataset.alertToggle);a.enabled=!a.enabled;save();renderAlerts();});$$('[data-alert-delete]').forEach(e=>e.onclick=ev=>{ev.stopPropagation();removeAlert(e.dataset.alertDelete);});$$('[data-alert-edit]').forEach(e=>e.onclick=ev=>{ev.stopPropagation();newAlert(e.dataset.alertEdit);});$$('[data-alert-show]').forEach(e=>e.onclick=ev=>{if(ev.target.closest('button'))return;const a=state.alerts.find(a=>a.id===e.dataset.alertShow);if(a)showAlertOnChart(a,{price:a.price,label:'알림'});});$$('[data-draw-alert-show]').forEach(e=>e.onclick=ev=>{if(ev.target.closest('button'))return;const a=state.drawAlerts.find(a=>a.id===e.dataset.drawAlertShow);if(a)showAlertOnChart(a,null);});$$('[data-draw-alert-toggle]').forEach(e=>e.onclick=ev=>{ev.stopPropagation();const a=state.drawAlerts.find(a=>a.id===e.dataset.drawAlertToggle);if(!a)return;a.enabled=!a.enabled;save();renderAlerts();paintAlertLines();});$$('[data-draw-alert-delete]').forEach(e=>e.onclick=ev=>{ev.stopPropagation();state.drawAlerts=state.drawAlerts.filter(a=>a.id!==e.dataset.drawAlertDelete);save();renderAlerts();paintAlertLines();toast('그림 알림을 삭제했습니다');});renderTimeline();}
let pcAlertGeneration=0;
async function loadPcAlerts(){const g=++pcAlertGeneration;if(!hasPeer)return;const host=$('#pcAlertsList');host.textContent='PC 알림을 확인하고 있습니다…';try{const r=await pcRead('alerts');if(g!==pcAlertGeneration)return;host.innerHTML=r.alerts.length?r.alerts.map((a,i)=>`<div class="alert-card${a.enabled?'':' off'}"><div><strong>${esc(a.title||a.symbol)}</strong><small>${esc(a.symbol)} · ${esc(a.interval)} · ${a.price!=null?'가격 '+fmt(a.price,'pc'):'PC 조건 알림'}<br>${a.enabled?'켜짐':a.state==='triggered'?'발동됨':a.state==='expired'?'만료됨':'꺼짐'}</small></div><button type="button" class="tgl" role="switch" data-pc-alert="${i}" aria-checked="${a.enabled?'true':'false'}" aria-label="${esc(a.title||a.symbol)} 알림 ${a.enabled?'끄기':'켜기'}"></button></div>`).join(''):'현재 PC 작업 탭에 등록된 알림이 없습니다.';$$('[data-pc-alert]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const a=r.alerts[Number(b.dataset.pcAlert)];await pcRead('alertToggle',{workspaceId:a.workspaceId,paneId:a.paneId,id:a.id,enabled:!a.enabled});await loadPcAlerts();toast('PC 알림을 '+(a.enabled?'껐습니다':'켰습니다'));}catch(e){toast(e.message);b.disabled=false;}});}catch(e){host.textContent=e.message;}}
$('#refreshPcAlerts').onclick=()=>void loadPcAlerts();
function renderSettings(){$('#startScreenSetting').value=startScreen();$('#tradeMarksSetting').checked=state.tradeMarks!==false;$('#rangeExtremesSetting').checked=state.rangeExtremes!==false;$('#tradeMarkStyleRow').hidden=state.tradeMarks===false;$('#tradeMarkStyleSetting').value=state.tradeMarkStyle==='arrows'?'arrows':'letters';for(const [id,v]of [['pollSetting',state.poll],['colorSetting',state.color],['styleSetting',state.theme==='light'?'light':'dark']])$('#'+id).value=v;$('#drawAlertSwitch').checked=!!state.drawAlertButton;$('#flowInfoSwitch').checked=flowOn();$('#judgeLensSetting').value=localStorage.getItem('penny.judge.lens.v1')||'balanced';paintLensHint();account?.paint();PennyNativeOr()?.syncStatus?.();PennyNativeOr()?.keysList?.();}
$('#startScreenSetting').onchange=e=>setStartScreen(e.target.value);$('#rangeExtremesSetting').onchange=e=>{state.rangeExtremes=e.target.checked;save();refreshRangeExtremes();};$('#tradeMarksSetting').onchange=e=>{state.tradeMarks=e.target.checked;$('#tradeMarkStyleRow').hidden=!e.target.checked;save();executionMarks.refresh();};$('#tradeMarkStyleSetting').onchange=e=>{state.tradeMarkStyle=e.target.value;save();executionMarks.refresh();};
$('#colorSetting').onchange=e=>{state.color=e.target.value;save();applyTheme();};$('#styleSetting').onchange=e=>{state.theme=e.target.value==='light'?'light':'dark';save();applyTheme();};$('#pollSetting').onchange=e=>{state.poll=Number(e.target.value);save();startPoll();};$('#drawAlertSwitch').onchange=e=>{state.drawAlertButton=e.target.checked;save();paintDrawingTools();};$('#flowInfoSwitch').onchange=e=>{state.flowInfo=e.target.checked;save();renderTimeline();toast(e.target.checked?'수급 정보를 켰습니다':'수급 정보를 껐습니다 · 기록은 보관합니다');};
// the master chosen here is the one the chart's judge button and summary show (and the full judgement opens on)
const LENS_HINT={balanced:'세 대가가 공통으로 보는 추세 · 상대강도 · 시장을 중심으로, 실적은 조금만 봅니다.',minervini:'SEPA: 추세 템플릿 7조건 + 실적(분기 EPS +25% · 매출 +20% · 성장 가속) + 변동성 수축 뒤 돌파. 추세 조건을 못 채우면 매수하지 않습니다. 손절 최대 8%.',oneil:'CAN SLIM: 실적(C · A)과 시장 방향(M)을 가장 크게 봅니다. 시장이 꺾이면 사지 않습니다. 손절 7~8%.',qulla:'퀄라매기: 1~6개월 크게 오른 종목이 좁게 쉬다 돌파하는 자리. 실적은 보지 않고 지수 추세만 봅니다. 손절은 약 1 ATR.',stage:'와인스타인: 주봉 30주선이 오르고 종가가 그 위인 2단계에서만 사고, 숏은 4단계에서만 봅니다. 판정 창에 주봉 단계 점수와 10줄 체크가 나옵니다.'};
function paintLensHint(){const v=$('#judgeLensSetting').value;$('#judgeLensHint').textContent=LENS_HINT[v]||'';}
$('#judgeLensSetting').onchange=e=>{judgeUi?.setLens(e.target.value);paintLensHint();toast((judgeUi?.lensName()||'')+' 기준으로 판정합니다');};
function download(name,data,isUrl=false){const a=document.createElement('a'),url=isUrl?data:URL.createObjectURL(new Blob([data],{type:'application/json'}));a.href=url;a.download=name;a.click();if(!isUrl)setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('#exportBackup').onclick=()=>{const backup=JSON.stringify({format:'penny-android',schema:1,version:VERSION,createdAt:new Date().toISOString(),state,imports});if(PennyNativeOr())PennyNative.exportFile('Penny-Android-2.6.0-'+new Date().toISOString().slice(0,10)+'.json',backup);else download('Penny-Android-2.6.0.json',backup);};
function pickFile(){if(PennyNativeOr())PennyNative.importFile();else $('#fileInput').click();}
$('#importBackup').onclick=pickFile;$('#fileInput').onchange=async e=>{const f=e.target.files[0];if(f){if(f.size>16*1024*1024)return toast('파일은 16MB 이하여야 합니다');handleImport(await f.text());}e.target.value='';};window.__nativeImport=handleImport;
function handleImport(text){try{if(text.trim().startsWith('{')){const v=JSON.parse(text);if(v.format==='penny-android'){const valid=validateBackup(v);sheet('모바일 백업 복원',`<p class="small">관심종목 ${valid.state.watch.length}개 · 알림 ${valid.state.alerts.length}개<br>현재 모바일 설정을 이 백업으로 바꿉니다.</p><button id="restoreBackup" class="primary wide">복원</button>`,()=>{$('#restoreBackup').onclick=()=>{const backup={state:structuredClone(state),imports};try{localStorage.setItem('penny.beforeRestore',JSON.stringify(backup));localStorage.setItem('penny.csv.v1',JSON.stringify(valid.imports));state={...defaults,...valid.state};imports=valid.imports;save();location.reload();}catch{toast('저장 공간이 부족해 복원하지 못했습니다');}};});}else if(Array.isArray(v.items)){importDesktopWatch(v.items);toast('PC 관심목록을 가져왔습니다');}else throw Error('지원하지 않는 JSON 파일');}else {const next=parseCsv(text);sheet('CSV 차트 가져오기',`<p class="small">${next.length.toLocaleString()}개 캔들 · ${day(next[0].time*1000)}부터</p><label class="field"><span>종목 이름</span><input id="csvName" maxlength="60" placeholder="삼성전자_일봉"></label><button id="saveCsv" class="primary wide">기기에 저장하고 열기</button>`,()=>{$('#saveCsv').onclick=()=>{const name=$('#csvName').value.trim();if(!/^[A-Za-z0-9가-힣 ._-]{1,60}$/.test(name))return toast('종목 이름을 입력해주세요 (문자·숫자·공백·밑줄)');const nextImports={...imports,[name]:next};try{localStorage.setItem('penny.csv.v1',JSON.stringify(nextImports));imports=nextImports;void openSymbol({symbol:name,name,provider:'csv'});}catch{toast('저장 공간이 부족합니다. CSV 크기를 줄여주세요.');}};});}}catch(e){toast(e.message);}}
function importDesktopWatch(items){for(const w of items.slice(0,500)){const symbol=String(w.symbol||w.code||'').slice(0,80);if(!symbol)continue;const provider=symbol.startsWith('KRW-')?'upbit':symbol.endsWith('USDT')?'binance':'pc';const existing=state.watch.find(x=>x.symbol===symbol&&x.provider===provider);if(existing){if(WATCH_COLORS[w.color])existing.color=w.color;existing.tags=[...new Set([...existing.tags,...(Array.isArray(w.tags)?w.tags:[])])].slice(0,20);}if(!existing&&state.watch.length<500)state.watch.push({symbol,name:String(w.name||symbol).slice(0,100),provider,...(WATCH_COLORS[w.color]?{color:w.color}:{}),tags:(Array.isArray(w.tags)?w.tags:[]).map(x=>String(x).slice(0,40)).slice(0,20)});}save();renderWatch();}
$('#importCsv').onclick=()=>sheet('내 시세 데이터 가져오기','<p class="small muted">주식·가상자산 OHLCV CSV를 열 수 있습니다.<br>헤더: time,open,high,low,close,volume<br>시간은 Unix 초/밀리초, YYYY-MM-DD 또는 시간대가 포함된 ISO 날짜를 사용하세요. 최대 50,000봉 · 16MB.</p><button id="pickCsv" class="primary wide">CSV 파일 선택</button><div id="csvManage"></div>',()=>{$('#pickCsv').onclick=pickFile;$('#csvManage').innerHTML=Object.keys(imports).map((name,i)=>`<div class="indicator-row"><span>${esc(name)} · ${imports[name].length}봉</span><button data-csv-open="${i}">열기</button><button class="danger" data-csv-delete="${i}">삭제</button></div>`).join('');$$('[data-csv-open]').forEach(e=>{e.onclick=()=>{const name=Object.keys(imports)[Number(e.dataset.csvOpen)];openSymbol({symbol:name,name,provider:'csv'});};});$$('[data-csv-delete]').forEach(e=>{e.onclick=()=>{const name=Object.keys(imports)[Number(e.dataset.csvDelete)];delete imports[name];localStorage.setItem('penny.csv.v1',JSON.stringify(imports));$('#sheet').close();toast('CSV를 삭제했습니다');};});});
$('#notifyPermission').onclick=()=>PennyNativeOr()?.enableNotifications();$('#demoMode').onclick=()=>openSymbol({symbol:'DEMO-BTC',name:'샘플 비트코인',provider:'demo'});
$('#aboutButton').onclick=()=>sheet('Penny Chart '+VERSION,'<p class="small">차트: 핀치 확대, 드래그 이동, 길게 눌러 크로스헤어 확인.<br>지표: EMA 20, 거래량, RSI 14를 켜고 끄기.<br>매수·매도: PC 연결 계좌로 주문하며 폰과 PC에서 내용을 확인.<br>동기화: PC의 모바일 연결 화면에서 QR를 생성.<br>API 키와 PC 자료는 Android Keystore로 암호화해 보관하며 화면·모바일 백업에는 키 원문을 넣지 않습니다.</p><p class="small muted">Penny Chart · Copyright 2026 dorytossy<br>오픈소스 · GNU AGPL-3.0 · github.com/koala-1234/penny-chart-android-source<br>보증 없이 제공됩니다. AGPL-3.0에 따라 쓰고, 고치고, 나눌 수 있으며 이때 저작자 표시를 남겨야 합니다.<br>OpenAlgo Charts 2.6.0 · Copyright 2026 OpenAlgo · Apache License 2.0<br>다른 부품의 저작권과 라이선스는 APK 안 assets/licenses에 있습니다.</p>');
// ---- 동기화: one button. Linked => it only reports the state; not linked => pick how to connect (PC's QR / PC's number / a number from this phone). ----
function pastePair(){sheet('PC의 6자리 번호 입력',`<p class="small muted">PC의 <b>옵션 → 동기화 → 동기화</b>에 표시된 숫자 6자리를 입력하세요. 같은 Wi-Fi에서 PC를 자동으로 찾습니다.</p><label class="field"><span>6자리 연결 번호</span><input id="pairCode" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="000000" aria-label="6자리 연결 번호"></label><button id="pairNow" class="primary wide">PC 찾아 연결</button>`,()=>{const input=$('#pairCode');input.oninput=()=>{input.value=input.value.replace(/[^0-9]/g,'').slice(0,6);};$('#pairNow').onclick=()=>{const code=input.value.trim();if(!/^[0-9]{6}$/.test(code))return toast('숫자 6자리를 입력해주세요');if(!PennyNativeOr()?.pairPc)return toast('PC 연결은 Android 앱에서 사용할 수 있습니다');PennyNative.pairPc(code);$('#sheet').close();};input.onkeydown=e=>{if(e.key==='Enter')$('#pairNow').click();};input.focus();});}
function openSyncChoices(){if(PennyNativeOr()?.netType?.()!=='wifi')return toast('PC 동기화는 PC와 같은 Wi-Fi에서 가능합니다');
 sheet('동기화','<p class="small muted">같은 Wi-Fi의 PC와 한 번만 연결하면 됩니다. PC에서는 <b>옵션 → 동기화 → 동기화</b>를 누르세요.</p><button id="chQr" class="primary wide">PC 화면의 QR 스캔</button><button id="chPcCode" class="secondary wide">PC 화면의 6자리 번호 입력</button><button id="chMyCode" class="secondary wide">이 폰의 번호를 PC에 입력</button>',()=>{
  $('#chQr').onclick=()=>{$('#sheet').close();if(PennyNativeOr()?.scanQr)PennyNative.scanQr();else toast('Android 앱에서 사용할 수 있습니다');};
  $('#chPcCode').onclick=pastePair;
  $('#chMyCode').onclick=()=>{if(!PennyNativeOr()?.ownerPairStart)return toast('Android 앱에서 사용할 수 있습니다');$('#sheet').close();PennyNative.ownerPairStart();};
 });
}
window.__ownerPairState=s=>{if(s.digits){sheet('이 폰의 번호','<p class="small muted">PC의 <b>옵션 → 동기화</b>에서 [폰의 번호 입력]에 아래 숫자를 입력하세요. 2분 안에 한 번만 쓸 수 있습니다.</p><div class="bigcode">'+esc(s.digits)+'</div><p class="small muted">PC가 연결되면 이 창이 닫힙니다.</p>');}else if(s.message){toast(s.message);if($('#sheet').open&&$('#sheetTitle').textContent==='이 폰의 번호')$('#sheet').close();}};
$('#syncMain').onclick=()=>{if(!PennyNativeOr()?.syncPc)return toast('Android 앱에서 사용할 수 있습니다');if(hasPeer)return;if(relay.pc())return toast('이미 연결된 PC가 있습니다. 먼저 [해제]하세요');openSyncChoices();};
// [지금 동기화]: same Wi-Fi + LAN pairing -> the full LAN sync; otherwise the server: send this phone's list, then fetch the PC's changes
$('#syncNow').onclick=()=>{
 const wifi=PennyNativeOr()?.netType?.()==='wifi';
 if(hasPeer&&wifi&&!syncBusy){lastAutoSync=Date.now();PennyNativeOr()?.syncPc(syncDocument());}
 if(relay.pc()){sendWatch(true);relay.poll();setTimeout(()=>{PennyNativeOr()?.relayInbox?.();state.relaySyncAt=Date.now();save();paintSync();},2500);if(!(hasPeer&&wifi))$('#syncProgress').textContent='서버로 변경 사항을 주고받았습니다';}
 else if(!(hasPeer&&wifi))$('#syncProgress').textContent=hasPeer?'같은 Wi-Fi가 아니고 서버 연결도 아직 없습니다. PC와 같은 Wi-Fi에서 다시 시도하세요':'연결된 PC가 없습니다';
};
$('#relayLogOpen').onclick=()=>relay.openLog();
$('#keyQrScan').onclick=()=>{if(PennyNativeOr()?.scanQr)PennyNative.scanQr();else toast('Android 앱에서 사용할 수 있습니다');};
let hasPeer=false,syncBusy=false,lastAutoSync=0;
let syncInfo={paired:false,down:false,lastSync:0},prefPct=-1;
const stamp=t=>{if(!t)return '';const d=new Date(t),hm=d.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false});return d.toDateString()===new Date().toDateString()?hm:(d.getMonth()+1)+'/'+d.getDate()+' '+hm;};
// green = both devices reachable and synced a moment ago; yellow = linked but the other device is off / not reachable / not synced yet; grey = not linked
// 2.8.45: one card for the one linked PC (LAN pairing and/or the PC's server link) + [지금 동기화]; no card -> only [PC 연결]
function paintSync(){
 const s=syncInfo,wifi=PennyNativeOr()?.netType?.()==='wifi',rpc=relay.pc();
 try{paintKeyStatus();}catch{/* before the key state exists */}   // 2.8.63: the PC link (LAN or relay) decides the Toss owner line
 const {cls,box}=syncPresentation(s,{wifi,busy:syncBusy,stamp});
 const linked=!!s.paired||!!rpc,last=Math.max(Number(s.lastSync)||0,Number(state.relaySyncAt)||0);
 $('#syncStatus').className='syncbox '+(linked||syncBusy?cls:'off');$('#syncStatusText').textContent=!linked&&!syncBusy?'연결된 PC 없음 · PC와 같은 Wi-Fi에서 [PC 연결]을 누르세요':linked&&!s.paired?(rpc.name||'PC')+' · 서버로 연결됨 (Wi-Fi 직접 연결은 해제됨)':box;
 $('#pcCard').hidden=!linked;$('#pcRelink').hidden=!(linked&&!s.paired);   // 2.8.63: linked through the server alone — the Wi-Fi link (and the API keys) can be made again
 $('#pcCardName').textContent=(s.paired&&s.name)||rpc?.name||'PC';
 $('#syncLastTime').textContent=last?'최종 동기화 · '+new Date(last).toLocaleString('ko-KR',{hour12:false}):'최종 동기화 · 기록 없음';
 $('#pcKill').disabled=!rpc;$('#pcKill').title=rpc?'':'서버로 연결된 PC가 없어 보낼 수 없습니다';
 paintDevices();
 $('#syncNow').hidden=!linked;$('#syncNow').disabled=syncBusy;$('#syncMain').hidden=linked;$('#syncMain').disabled=syncBusy;$('#syncMain').textContent=syncBusy?'연결 중…':'PC 연결';
}
window.__relayPaint=()=>paintSync();
// 2.8.57: every other device of the group (second PC, second phone, requests waiting for approval, devices waiting to be erased).
// Only the main phone gets buttons; a secondary phone sees the list and can leave.
function paintDevices(){
 const host=$('#devList'),st=relay.state();if(!host)return;
 const main=!!(st&&st.registered&&st.isMain&&st.status==='active'),first=relay.pc(),wait=relay.waiting();
 const rows=st&&st.registered?relay.others().filter(d=>!first||relay.devId(d)!==relay.devId(first)):[];
 const sig=JSON.stringify([st&&st.registered,st&&st.status,main,rows.map(d=>[relay.devId(d),d.name,d.status,d.is_main,wait.has(relay.devId(d))]),syncBusy]);
 if(host.dataset.sig===sig)return;host.dataset.sig=sig;host.replaceChildren();
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const btn=(text,fn,cls='secondary')=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;return b;};
 const after=()=>setTimeout(()=>relay.refresh(),1500);
 if(st&&st.registered&&st.status==='pending')host.append(el('div','notice','메인 휴대폰의 승인을 기다리는 중입니다. 메인 휴대폰의 설정 › 동기화에서 [승인]을 눌러 주세요.'));
 if(st&&st.registered&&!st.isMain&&st.status==='active'){
  const mainDev=relay.others().find(d=>d.is_main),card=el('div','alert-card dev-card'),text=el('div');
  text.append(el('strong','','이 휴대폰은 보조 기기입니다'),el('small','','메인 기기 · '+(mainDev?.name||'휴대폰')+' (기기 관리는 메인에서 합니다)'));
  const actions=el('div','dev-actions');actions.append(btn('묶음에서 나가기',()=>{if(!confirm('이 휴대폰을 기기 묶음에서 뺍니다. 받아 둔 PC 자료와 API 키도 이 휴대폰에서 지웁니다. 계속할까요?'))return;PennyNativeOr()?.forgetPc?.();relay.leave();toast('기기 묶음에서 나왔습니다');after();}));
  card.append(text,actions);host.append(card);
 }
 for(const d of rows){
  const id=relay.devId(d),name=d.name||(d.kind==='pc'?'PC':'휴대폰'),pending=d.status==='pending',erasing=wait.has(id);
  const card=el('div','alert-card dev-card'+(erasing?' dev-erasing':'')),text=el('div'),title=el('strong','',name);
  if(d.is_main)title.append(el('span','badge','메인'));
  if(pending)title.append(el('span','badge warn','승인 대기'));
  if(erasing)title.append(el('span','badge down','초기화 대기'));
  text.append(title,el('small','',(d.kind==='pc'?'PC':'휴대폰')+(erasing?' · 기기가 켜져 인터넷에 연결되면 지워지고 목록에서 빠집니다':pending?' · 이 묶음에 들어오려고 합니다. 본인 기기일 때만 승인하세요':' · 연결됨')));
  card.append(text);
  if(main){
   const actions=el('div','dev-actions');
   if(pending)actions.append(btn('승인',()=>{if(!confirm(name+'을(를) 이 묶음에 넣습니다. 승인하면 이 기기도 알림과 관심종목 변경을 받습니다. 본인 기기가 맞나요?'))return;relay.approve(id);toast(name+' 승인을 보냈습니다');after();},'primary'),btn('거절',()=>{relay.revoke(id);after();}));
   else if(erasing)actions.append(btn('바로 해제',()=>{if(!confirm(name+'을(를) 지금 목록에서 뺍니다. 아직 켜지지 않은 기기는 초기화 명령을 받지 못하게 됩니다. 계속할까요?'))return;relay.revoke(id);after();},'secondary danger'));
   else actions.append(btn('해제',()=>{if(!confirm(name+' 연결을 해제합니다. 그 기기의 자료는 그대로 두고 연결만 끊습니다(휴대폰은 다음에 켤 때 받아 둔 API 키를 지웁니다). 계속할까요?'))return;if(d.kind==='pc')PennyNativeOr()?.pcForget?.(2);relay.revoke(id);toast(name+' 연결을 해제했습니다');after();}),
    btn('킬 스위치',()=>{if(!confirm('킬 스위치: '+name+'의 API 키와 받아 둔 자료를 지우라고 보냅니다. 꺼져 있으면 다시 켜질 때 지워집니다. 계속할까요?'))return;if(!confirm('정말 '+name+'의 자료를 지울까요? 되돌릴 수 없습니다.'))return;if(d.kind==='pc')PennyNativeOr()?.pcForget?.(2);relay.kill(id);toast(name+'에 킬 스위치를 보냈습니다');after();},'secondary danger'));
   card.append(actions);
  }
  host.append(card);
 }
 const add=$('#pcAdd');if(add){add.hidden=!(main&&hasPeer&&relay.pcCount()<(st.maxPcs||2));add.disabled=syncBusy;}
}
// 2.8.63: the same PC again over Wi-Fi. Safe with the server link in place: RelayLink.approveTrusted leaves an already active PC as it is.
$('#pcRelink').onclick=()=>{if(!PennyNativeOr()?.syncPc)return toast('Android 앱에서 사용할 수 있습니다');openSyncChoices();};
$('#pcAdd').onclick=()=>{if(!PennyNativeOr()?.syncPc)return toast('Android 앱에서 사용할 수 있습니다');openSyncChoices();};
// this phone paired with a PC that already has a main phone: ask to join that group (the main phone approves)
window.__memberPaired=()=>{PennyNativeOr()?.relayJoinViaPc?.();toast('메인 휴대폰에 참여를 요청했습니다. 메인 휴대폰에서 승인해 주세요');setTimeout(()=>relay.refresh(),4000);};

window.__syncStatus=s=>{if((s.pcs||[]).length>(syncInfo.pcs||[]).length){lastLink=0;setTimeout(()=>window.__linkPcs?.(),1200);}hasPeer=!!s.paired;syncInfo=s;if(!s.paired)executionMarks.clear();else executionMarks.refresh();paintSync();if(s.paired&&$('#sheet').open&&$('#sheetTitle').textContent==='이 폰의 번호')$('#sheet').close();};
setInterval(()=>{paintSync();paintConnection();},10000);
window.__syncProgress=s=>{syncBusy=!!s.busy;$('#syncProgress').textContent=s.message||'';paintSync();};
let firstImport=false,askingFirst=false;
// first link: the phone and the PC have different lists, so the user says which one replaces the other. Closing the box joins both.
function askFirst(c,done){
 const w=k=>TEXT[homeLocale().startsWith('en')?'en':'ko'][k],box=document.createElement('dialog');box.className='first-ask';
 const names=l=>l.slice(0,6).map(x=>x.name||x.symbol).join(', ')+(l.length>6?' …':'');
 const line=(title,n,only)=>'<p><b>'+esc(title)+' · '+n+'</b>'+(only.length?'<small>'+esc(w('firstOnly')+': '+names(only))+'</small>':'')+'</p>';
 box.innerHTML='<h2>'+esc(w('firstTitle'))+'</h2><p class="small muted">'+esc(w('firstHint'))+'</p>'+line(w('mine'),c.phone,c.phoneOnly)+line('PC',c.pc,c.pcOnly)+(c.shared?'<p class="small muted">'+esc(w('firstShared'))+'</p>':'')
  +'<button type="button" class="primary wide" data-pick="pc">'+esc(w('firstPc'))+'</button><button type="button" class="primary wide" data-pick="phone">'+esc(w('firstPhone'))+'</button><button type="button" class="secondary wide" data-pick="both">'+esc(w('firstBoth'))+'</button>';
 let pick='both';for(const b of box.querySelectorAll('[data-pick]'))b.onclick=()=>{pick=b.dataset.pick;box.close();};
 box.addEventListener('close',()=>{box.remove();done(pick);});document.body.append(box);box.showModal();
}
window.__syncComplete=payload=>{
 if(askingFirst)return;
 const clash=firstImport?firstClash(state,payload):null;if(!clash)return applySync(payload,'pc');
 askingFirst=true;askFirst(clash,pick=>{askingFirst=false;applySync(payload,pick);if(pick!=='pc')PennyNativeOr()?.syncPc?.(syncDocument());});
};
function applySync(payload,choice){
 const keepPhone=choice!=='pc';
 const first=firstImport,source='pc:'+String(payload.syncSource||'primary');let sharedApplied=false,scriptsChanged=false,watchConflict=false;
 setTimeout(()=>window.__linkPcs?.(),2500);
 if(payload.mobile&&!keepPhone){try{
  const candidate=replacementShared(state,payload.mobile,payload.mobileAt,defaults);
  if(candidate){const valid=validateBackup({format:'penny-android',schema:1,state:candidate,imports}),keepSync=state.watchSync;state=valid.state;state.watchSync=keepSync;
   state.kept={drawings:state.drawings,templates:state.templates,indicatorSettings:state.indicatorSettings};
   state.indicatorSettings=state.indicatorSettings.filter(i=>hasIndicator(i.id)).slice(0,8);delete state.drawings;delete state.templates;
   state.watchModifiedAt=Number(payload.mobileAt)||0;state.watchSource=source;sharedApplied=true;
  }
 }catch(e){toast('PC 모바일 설정 확인 필요 · '+e.message);}}
 if(payload.drawings&&typeof payload.drawings==='object'||payload.pcCharts){const grid=gridDrawings(payload.pcCharts);state.pcDrawings={...(payload.drawings&&typeof payload.drawings==='object'?payload.drawings:{}),...grid.drawings};state.pcDrawAlerts=grid.alerts;try{applyDrawings();paintAlertLines();}catch{}}
 if(typeof payload.pcIndOrg==='string'){if(payload.pcIndOrg)localStorage.setItem('penny.pcIndOrg.v1',payload.pcIndOrg);else localStorage.removeItem('penny.pcIndOrg.v1');}
 if(typeof payload.pcSetup==='string'){if(payload.pcSetup)localStorage.setItem('desk.setupConfig.v1',payload.pcSetup);else localStorage.removeItem('desk.setupConfig.v1');}

 if(payload.pcCharts){scriptsChanged=JSON.stringify(pcSet.scripts)!==JSON.stringify(payload.pcScripts||[]);pcSet={scripts:Array.isArray(payload.pcScripts)?payload.pcScripts:[],map:buildMap(payload.pcCharts)};store(pcSet.scripts,pcSet.map);try{pcFailed=registerAll(pcSet.scripts);}catch(e){console.warn('pc scripts',e.message);}}
 if(Array.isArray(payload.watch?.items)){
  if(!keepPhone)state.bookmarkGroups={names:payload.watch.names||{},groupOrder:payload.watch.groupOrder||Object.keys(WATCH_COLORS),removedGroups:payload.watch.removedGroups||[]};
  for(const item of state.watch){if(item.color)continue;const remote=payload.watch.items.find(w=>w.symbol===item.symbol);if(remote&&WATCH_COLORS[remote.color])item.color=remote.color;}
  if(payload.watchSync?.v===2){   // 2.8.45 PC: per-item changes; the first pairing still adopts the PC list as is
   try{if(keepPhone){keepFirst(payload,choice);adoptPc(wsync(),payload.watchSync);}else if(first){applySyncedWatch(payload.watch.items,{at:0,source,initial:true});adoptPc(wsync(),payload.watchSync);state.modifiedAt=Math.max(Date.now(),Number(state.modifiedAt||0)+1);}else applyPcOps(payload.watchSync);}catch(e){toast('PC 관심목록 변경을 적용하지 못했습니다 · '+e.message);}}
  else if(keepPhone)keepFirst(payload,choice);
  else if(sharedApplied){const d=watchDecision(state,payload.watch.items,{source});state.watchSyncSeen??={};state.watchSyncSeen[source]=d.seen;}
  else watchConflict=applySyncedWatch(payload.watch.items,{at:Number(payload.watchAt)||0,source,initial:first}).reason==='conflict';
 }
 watchHash=JSON.stringify(state.watch);lastWatchSig=watchMsgSig();syncHash=syncContent();save();applyTheme();renderSettings();renderWatch();setIndicators();renderAlerts();
 lastAutoSync=Date.now();firstImport=false;$('#syncProgress').textContent=watchConflict?'PC 관심목록 충돌 보류 · 휴대폰 목록 보존':'동기화 완료 · 최신 설정 및 삭제 반영 · '+payload.files+'개 파일';
 PennyNativeOr()?.keysList?.();if(scriptsChanged)setTimeout(()=>location.reload(),500);toast(watchConflict?'PC 수정 시각이 없어 관심목록 충돌을 보류했습니다':'동기화 자료를 반영했습니다');setTimeout(()=>window.__prefetchRun?.(),1500);
}
const SHOWN_INDICATORS=[];const syncDocument=()=>JSON.stringify({watchSync:watchAuthority(wsync(),state.watch,syncOrigin),bookmarkGroups:state.bookmarkGroups||{},drawings:{...(state.kept?.drawings||{}),...(state.phoneDrawings||{})},...(Array.isArray(state.kept?.templates)?{templates:state.kept.templates}:{}),modifiedAt:state.modifiedAt||0,settings:{theme:state.theme==='light'?'light':'dark',poll:Number(state.poll),color:state.color},watch:state.watch,weights:state.weights,alerts:state.alerts,drawAlerts:state.drawAlerts,history:state.history,portfolios:state.portfolios,indicatorSettings:[...state.indicatorSettings,...(state.kept?.indicatorSettings||[]).filter(i=>!hasIndicator(i.id)&&!SHOWN_INDICATORS.includes(i.id))].slice(0,8)});
// the phone's answer must be newer than what the PC keeps, or the next sync would bring the PC's back
function keepFirst(payload,choice){state.watch=firstWatch(state.watch,payload.watch.items,choice);save();state.watchModifiedAt=state.modifiedAt=Math.max(Date.now(),Number(state.modifiedAt||0)+1,Number(payload.mobileAt||0)+1,Number(payload.watchAt||0)+1);state.watchSource=syncOrigin;}
window.__paired=()=>{firstImport=true;lastLink=0;PennyNativeOr()?.initialSync(syncDocument());};
setInterval(()=>{if(active&&hasPeer&&!syncBusy&&!askingFirst&&Date.now()-lastAutoSync>60000){lastAutoSync=Date.now();PennyNativeOr()?.syncPc(syncDocument());}},10000);
PennyNativeOr()?.syncStatus?.();
$('#pcUnlink').onclick=()=>sheet('PC 연결 해제','<p class="small">이 폰과 PC의 연결(같은 Wi-Fi 연결과 서버 연결)을 모두 끊고, 이 폰에 받아 둔 PC 자료와 API 키를 지웁니다. PC 원본 자료와 이 폰의 관심종목은 그대로 둡니다. PC가 꺼져 있으면 PC에서도 [연결 해제]를 눌러 주세요. 해제한 뒤에 다른 PC를 연결할 수 있습니다.</p><button id="confirmForget" class="primary wide">PC 연결 해제</button>',()=>{$('#confirmForget').onclick=()=>{PennyNativeOr()?.forgetPc();relay.revokePc();$('#sheet').close();toast('PC 연결을 해제했습니다');setTimeout(()=>relay.refresh(),1500);};});
$('#pcKill').onclick=()=>{const d=relay.pc();if(!d)return toast('서버로 연결된 PC가 없어 킬 스위치를 보낼 수 없습니다');const name=d.name||'PC';
 if(!confirm('킬 스위치: '+name+'의 API 키와 이 폰에서 받은 자료를 지우고 연결을 끊습니다. PC가 꺼져 있으면 다음에 켜질 때 지워집니다. 계속할까요?'))return;
 if(!confirm('정말 '+name+'의 자료를 지울까요? 되돌릴 수 없습니다.'))return;
 relay.killPc();PennyNativeOr()?.forgetPc();toast(name+'에 킬 스위치를 보냈습니다. PC가 켜져 인터넷에 연결되면 지워지고 목록에서 빠집니다');setTimeout(()=>relay.refresh(),2000);};


// ---- API keys: they travel with the PC sync and stay inside the native layer. The phone has no screen to view, type or send them. ----
let keyState={stored:0};
window.__resumeSync=()=>{if(hasPeer&&!syncBusy&&Date.now()-lastAutoSync>15000){lastAutoSync=Date.now();PennyNativeOr()?.syncPc(syncDocument());}};
window.__keys=s=>{window.__refreshMix?.();keyState=s;state.keysKnown=s.groups.some(g=>(g.id==='toss'||g.id==='alpaca')&&g.fields.some(f=>f.set));paintKeyStatus();if(chart)renderHeader();};
// 2.8.63: whether the API keys reached this phone — only set / not set per item, never a value. Keys come over the same Wi-Fi
// connection or the key QR, never through the relay server, so a phone linked through the server alone has none.
const KEY_SHORT={toss:'토스',alpaca:'Alpaca',fmp:'FMP',sec:'SEC',grok:'Grok',discord:'Discord',coinalyze:'Coinalyze'};
function keySet(id){return !!keyState.groups?.some(g=>g.id===id&&g.fields.every(f=>f.set));}
function paintKeyStatus(){
 const el=$('#keyStatus');if(!el||!keyState.groups)return;
 const items=[];let broker=false,any=false;
 for(const g of keyState.groups){const on=g.fields.every(f=>f.set);if(on)any=true;if(g.id.startsWith('broker:')){broker=broker||on;continue;}items.push([KEY_SHORT[g.id]||g.label,on]);}
 items.push(['증권사',broker]);const ORDER=['토스','Alpaca','증권사','FMP','SEC'];const rank=n=>{const i=ORDER.indexOf(n);return i<0?ORDER.length:i;};items.sort((x,y)=>rank(x[0])-rank(y[0]));
 el.innerHTML='<b>API 키</b>'+items.map(([n,on])=>'<span class="'+(on?'on':'off')+'">'+esc(n)+' '+(on?'연결됨':'없음')+'</span>').join('')
  +'<button type="button" class="textbtn key-qr">키 QR 받기</button>'+tossOwnerHtml()+(any?'':'<p class="small muted">서버 연결로는 키가 오지 않습니다 · [같은 Wi-Fi로 다시 연결]이나 [키 QR 받기]를 하세요. 키 QR은 PC의 옵션 → 동기화 → [키 QR 보기]에 있습니다.</p>');
 el.querySelector('.key-qr').onclick=()=>{if(PennyNativeOr()?.scanQr)PennyNative.scanQr();else toast('Android 앱에서 사용할 수 있습니다');};
 const own=el.querySelector('.toss-here');if(own)own.onclick=()=>{const here=PennyNative.tossHere();
  if(!here&&!confirm('토스는 키 하나에 토큰 하나만 살아 있습니다. 이 폰이 토큰을 직접 받으면 PC의 토스 연결이 끊깁니다.\nPC를 끄고 밖에 나와 있을 때만 쓰세요. 계속할까요?'))return;
  PennyNative.setTossHere(!here);paintKeyStatus();toast(here?'토스를 PC에 돌려줬습니다 · PC와 같은 Wi-Fi에서는 PC를 거쳐 읽습니다':'이 폰에서 토스를 씁니다 · 잠시 뒤 시세부터 적용됩니다');};
}
// 2.8.63: Toss keeps one token per key. A phone linked to a PC does not take the token unless the user chooses to here.
// 2.8.66: no choice to make any more: the device in use takes the token (PC 4.0.11+ waits when the phone has it).
function tossOwnerHtml(){
 const n=PennyNativeOr();if(!keySet('toss')||!n?.pcLinked?.())return '';const yielded=n.tossYielded?.();
 return '<p class="small toss-owner">토스: '+(yielded?'PC에서 사용 중 · 앱을 누르면 폰으로 가져옵니다':'지금 쓰는 기기가 가져갑니다 · 같은 Wi-Fi에서는 PC를 거쳐 읽습니다')+'</p>';
}
// 2.8.66: a real touch while the PC holds Toss takes it back (the next read issues the phone's token; the PC then waits)
{let last=0;addEventListener('pointerdown',e=>{if(!e.isTrusted)return;const n=PennyNativeOr();if(!n?.tossYielded?.())return;const now=Date.now();if(now-last<3000)return;last=now;n.tossReclaim();toast('토스를 이 폰으로 가져옵니다');},{capture:true,passive:true});}
// 2.8.63: why a stock chart is late — the phone fell back to Yahoo. Korean stocks use Toss only with its key and on Wi-Fi (the key
// is registered to the home IP); US stocks use Toss (Wi-Fi) or Alpaca. 'free' (야후 기본) is the user's own choice: no reason shown.
function delayReason(c){
 if(c.cls!=='delayed')return '';const kr=isKrStock(state.provider,state.symbol),us=isUsStock(state.provider,state.symbol);if(!kr&&!us)return '';
 const src=sourceFor(state.symbol).source;if(src!=='야후'&&src!=='yahoo')return '';
 if(($('#'+(kr?'mixKr':'mixUs'))?.value||'auto')==='free')return '';
 if(!keyState.groups)return '';
 const toss=keySet('toss'),alpaca=keySet('alpaca'),wifi=PennyNativeOr()?.netType?.()==='wifi',err=String(sourceFor(state.symbol).error||'');
 // the native read says why Toss / Alpaca failed (StockData sourceError): a rate limit is named as such
 const tossFail=/PC가 토스 사용 중/.test(err)?'PC가 토스 사용 중':/토스:.*(한도|429)/.test(err)?'토스 한도 초과':/토스:.*(401|403|인증|토큰|IP)/i.test(err)?'토스 인증 거절':'토스 연결 실패';
 if(kr)return !toss?'토스 키 없음':!wifi?'Wi-Fi 아님':tossFail;
 if(!toss&&!alpaca)return '토스·Alpaca 키 없음';
 return alpaca?'Alpaca 연결 실패':!wifi?'Wi-Fi 아님':tossFail;
}
PennyNativeOr()?.keysList?.();

// Compact portrait layout: the symbol, price and star live in the top bar next to the logo, so the chart gets the room.
{const top=$('#topSym');if(top){top.append($('#symbolLogo'),$('#symbolPicker'),$('.quote-row'),$('#favorite'),$('#chartMenu'),$('#rotateChart'));}}
// ---- 시세 조합: Korean and US symbols pick their own source (see StockData.java)
{const KEY='penny.quoteMix.v1',MIGRATION='penny.autoQuote.v2',norm=v=>['auto','free','toss','alpaca','combo'].includes(v)?v:'auto';let mix={kr:'auto',us:'auto'};try{if(localStorage.getItem(MIGRATION)){const v=JSON.parse(localStorage.getItem(KEY)||'{}');mix={kr:norm(v.kr),us:norm(v.us)};}localStorage.setItem(MIGRATION,'1');}catch{}
 const changed=()=>{mix={kr:$('#mixKr').value||'auto',us:$('#mixUs').value||'auto'};localStorage.setItem(KEY,JSON.stringify(mix));PennyNativeOr()?.stockMix?.(mix.kr,mix.us);};
 PennyNativeOr()?.stockMix?.(mix.kr,mix.us);
 window.__refreshMix=async()=>{try{const has=await stockCall('has');for(const [id,market]of [['mixKr','kr'],['mixUs','us']]){const el=$('#'+id),previous=mix[market];el.replaceChildren(new Option('자동 · 등록된 키 우선','auto'),new Option('야후 기본','free'));if(has.toss)el.add(new Option('토스 우선 · Wi-Fi','toss'));if(market==='us'&&has.alpaca){el.add(new Option('Alpaca 우선 · IEX','alpaca'));if(has.toss)el.add(new Option('토스 현재가 + Alpaca 차트 · Wi-Fi','combo'));}el.value=[...el.options].some(o=>o.value===previous)?previous:'auto';}changed();}catch{}};
 $('#mixKr').onchange=$('#mixUs').onchange=()=>{changed();void reload(true);void updateQuotes();};void window.__refreshMix();
 window.__setMix=(kr,us)=>{$('#mixKr').value=norm(kr);$('#mixUs').value=norm(us);changed();};}
// Brokers such as Toss only answer from the IP registered for the key (home). Outside it the call is refused: say so once in a while and offer the way out.
{let lastWarn=0;window.__keyBlocked=msg=>{if(Date.now()-lastWarn<30*60e3||$('#sheet').open)return;lastWarn=Date.now();
 sheet('토스 시세가 막혔어요','<p>토스 같은 증권사 API는 <b>키를 등록한 IP(보통 집 Wi-Fi)</b>에서만 시세를 줍니다. 지금처럼 집 밖(모바일 데이터·다른 Wi-Fi)이면 막힙니다.</p><p class="small muted">집 밖에서는 <b>페니 기본</b>(키 없이 쓰는 무료 시세)을 쓰면 됩니다. 집에 돌아오면 등록된 증권사 API를 선택하세요. 집 안인데도 이 창이 뜨면 키가 바뀌었거나 만료된 것이니 PC에서 키를 확인하세요.</p><button id="blkFree" class="primary wide">페니 기본으로 바꾸기</button><button id="blkKeep" class="secondary wide">그대로 두기</button><p class="small muted">'+esc(msg)+'</p>',()=>{$('#blkFree').onclick=()=>{window.__setMix?.('free','free');$('#sheet').close();};$('#blkKeep').onclick=()=>$('#sheet').close();});};}
// ---- 앱 업데이트: a popup once per version (skip = never again for that version); Settings > 업데이트 always works ----
installUpdateUi({version:VERSION,native:PennyNativeOr,sheet,toast,stamp});
// ---- 차트 자료 저장: 3 levels like the PC's chart-data management (see prefetch.mjs) ----
state.prefetch={on:true,level:2,wifi:true,...(state.prefetch||{})};state.prefetch.on=true;localStorage.removeItem('penny.noprefetch');delete state.prefetch.preset;if(![1,2,3].includes(Number(state.prefetch.level)))state.prefetch.level=2;state.prefetch.level=Number(state.prefetch.level);setLevel(state.prefetch.level);
const prefetch=createPrefetch({
 getSettings:()=>state.prefetch,
 getOwn:()=>[...state.watch,...(state.recent||[])],
 loadCandles,normalizeBars,getImports:()=>imports,netType:()=>PennyNativeOr()?.netType?.()||'wifi',isActive:()=>active||!!PennyNativeOr()?.downloadAlive?.(),
 onStatus:s=>{window.__prefStatus?.(s);},
 onRunning:running=>PennyNativeOr()?.downloadRunning?.(running)??true
});
let prefPaint=0;
window.__prefStatus=async s=>{
 const paint=++prefPaint,level=state.prefetch.level,ivs=LEVELS[level].intervals;
 try{
 const [o,counts,targets]=await Promise.all([overview(),savedCounts(),buildTargets(level,[...state.watch,...(state.recent||[])])]);
 if(paint!==prefPaint)return;
 const all=storageProgress(targets,ivs,counts,level),current=storageProgress([{provider:state.provider,symbol:state.symbol}],ivs,counts,level);
 prefPct=all.total?all.percent:-1;paintSync();
 const mb=o.bars*72/1048576,size=mb>=1024?(mb/1024).toFixed(2)+'GB':mb.toFixed(1)+'MB',num=n=>n.toLocaleString('ko-KR'),pct=n=>n>=100?'100%':n.toFixed(1)+'%';
 $('#prefStatus').innerHTML='<strong>'+num(o.symbols)+'개 종목 · 봉 '+num(o.bars)+'개 · 약 '+size+'</strong> 저장됨<br><span class="small muted">'+(s.running?'받는 중'+(s.current?' · '+esc(s.current):''):s.message?esc(s.message):s.finishedAt?'마지막 갱신 '+day(s.finishedAt):'Wi-Fi에서 자동으로 받습니다.')+'</span>';
 $('#prefBarBox').hidden=false;
 $('#prefBarBox').innerHTML='<p class="small"><strong>현재 종목 '+esc(state.symbol)+' · 합산 '+pct(current.percent)+'</strong></p><div class="pbar"><i id="prefBar" style="width:'+current.percent.toFixed(2)+'%"></i></div><p id="prefBarText" class="small muted">'+num(current.have)+' / '+num(current.want)+'봉 · 아래 주기별 저장량의 합계</p><p class="small"><strong>전체 '+num(targets.length)+'개 종목 · '+pct(all.percent)+'</strong></p><div class="pbar"><i id="prefAllBar" style="width:'+all.percent.toFixed(2)+'%"></i></div><p id="prefAllText" class="small muted">'+num(all.have)+' / '+num(all.want)+'봉 · 자료 있는 종목·주기 '+num(all.entries)+' / '+num(all.total)+(s.failed?' · 이번 조회 실패 '+num(s.failed):'')+'</p><p class="small muted">전체에는 현재 종목 외의 미수신 종목도 포함합니다. 제공처의 이력이 짧으면 최대 보관량까지 채워지지 않을 수 있습니다.</p>';
 $('#prefLevelNote').textContent=LEVELS[level].note;void renderRange();
 }catch(e){if(paint===prefPaint)$('#prefStatus').textContent='저장량 확인 실패 · '+e.message;}
};
setInterval(()=>{if(view==='settings'&&active)void window.__prefStatus(prefetch.status());},5000);
// how much one symbol can hold at the chosen level, and how much of it the current symbol already has
const spanText=(iv,bars)=>{const sec=SEC[iv]||86400,intraday=sec<86400,days=intraday?bars*sec/(6.5*3600):bars*sec/86400;return days>=730?'약 '+(days/365).toFixed(1)+'년':days>=60?'약 '+Math.round(days/30)+'개월':'약 '+Math.max(1,Math.round(days))+'일';};
async function renderRange(){const host=$('#prefRange');if(!host||!$('#prefRangeBox').open)return;
 const level=LEVELS[state.prefetch.level]?state.prefetch.level:2,ivs=LEVELS[level].intervals,rows=[];setLevel(level);
 for(const iv of ivs){const max=keepFor(iv,level),c=await getBars(state.provider+':'+state.symbol+':'+iv),have=c?.bars?.length||0,pct=Math.min(100,have/max*100),name=(INTERVALS.find(x=>x[0]===iv)||[iv,iv])[1];
  const first=have?new Date(c.bars[0].time*1000).toISOString().slice(0,10):'',last=have?new Date(c.bars[have-1].time*1000).toISOString().slice(0,10):'';
  rows.push('<div class="rng-row"><b>'+esc(name)+'</b><div><div class="pbar"><i style="width:'+pct.toFixed(0)+'%"></i></div><small>'+have.toLocaleString('ko-KR')+' / '+max.toLocaleString('ko-KR')+'봉 · 최대 '+spanText(iv,max)+(have?' · 저장: '+first+' ~ '+last:' · 아직 저장 안 됨')+'</small></div></div>');}
 host.innerHTML='<p class="muted">'+esc((LEVELS[level]||LEVELS[2]).label)+' 기준 · 현재 종목 <b>'+esc(state.symbol)+'</b> (종목 하나당 주기별 최대 보관량)</p>'+rows.join('')+'<p class="muted">증권사가 주는 기간이 더 짧으면 그만큼만 받아집니다. 오래된 봉은 새 봉이 쌓이면 지워집니다.</p>';}
$('#prefRangeBox').ontoggle=()=>void renderRange();
$('#prefOn').value='1';$('#prefOn').disabled=true;$('#prefLevel').value=String(state.prefetch.level);$('#prefWifi').value=state.prefetch.wifi?'1':'0';
$('#prefOn').onchange=e=>{state.prefetch.on=e.target.value==='1';save();if(state.prefetch.on)void prefetch.run({manual:true});else prefetch.stop();};
$('#prefLevel').onchange=e=>{const lv=Number(e.target.value);if(lv===3&&!confirm('3단계는 PC만큼 많은 차트(수 GB)를 받습니다. Wi-Fi에서 앱을 켜 둔 채 수 시간 걸리고 저장 공간을 많이 씁니다. 계속할까요?')){e.target.value=String(state.prefetch.level);return;}state.prefetch.level=lv;setLevel(lv);save();window.__prefStatus(prefetch.status());prefetch.stop();setTimeout(()=>void prefetch.run({manual:true}),300);};
$('#prefWifi').onchange=e=>{state.prefetch.wifi=e.target.value==='1';save();prefetch.networkChanged();void prefetch.run();};
$('#prefNow').onclick=()=>{void prefetch.run({manual:true});};
$('#prefClear').onclick=async()=>{if(!confirm('이 휴대폰에 저장된 차트 자료를 모두 삭제할까요? (설정·관심종목은 그대로입니다)'))return;prefetch.stop();await clearBars();window.__prefStatus(prefetch.status());toast('저장된 차트 자료를 삭제했습니다');};
startAutoDownload(prefetch,{network:()=>PennyNativeOr()?.netType?.()||'wifi',settings:()=>state.prefetch,onError:e=>toast(e.message)});
window.__deepen=t=>void prefetch.deepen(t);
setTimeout(()=>window.__prefStatus(prefetch.status()),1000);
installCompass(document.querySelector('#compassView')); 
// Compact diagnostic state supports emulator automation without exposing credentials.
// 2.8.63: the 2.8.36 visible high / low marks (page elements here) are replaced by range-extremes.mjs (PC 3.3.36 style), drawn in the chart
const planMarks=['target','entry','stop'].map(k=>{const el=document.createElement('div');el.className='plan-mark '+k;el.hidden=true;$('#chartRegion').append(el);return el;});
function paintPlanMarks(){
 const hide=()=>planMarks.forEach(m=>{if(!m.hidden)m.hidden=true;});
 const r=planShown;if(!chart||view!=='chart'||!r||planSymbol!==state.symbol||!bars.length)return hide();
 const side=r.side==='short'||r.side==='long'?r.side:((r.entry?.short||0)>(r.entry?.long||0)?'short':'long'),p=r.plans?.[side];
 if(!p||!(p.entry>0&&p.target>0&&p.stop>0))return hide();
 const pane=chart._paneLayout()[chart._primaryIndex?.()??0],plotW=$('#chartPrimary').clientWidth-68,pc=(v,b)=>(v>=b?'+':'−')+(Math.abs(v/b-1)*100).toFixed(1)+'%';
 const rows=[[planMarks[0],p.target,'목표 '+fmt(p.target)+' '+pc(p.target,p.entry)],[planMarks[1],p.entry,'진입 '+fmt(p.entry)],[planMarks[2],p.stop,'손절 '+fmt(p.stop)+' '+pc(p.stop,p.entry)]];
 for(const [el,price,text] of rows){let y;try{y=chart.priceToCoordinate(price);}catch{el.hidden=true;continue;}
  if(!Number.isFinite(y)||y<pane.top||y>pane.top+pane.height){el.hidden=true;continue;}
  if(el.textContent!==text)el.textContent=text;
  const w=el.offsetWidth||120,h=el.offsetHeight||16,above=el===planMarks[0]||el===planMarks[1]&&side==='short'?false:false;
  const top=el===planMarks[0]?(side==='long'?y-h-1:y+1):el===planMarks[2]?(side==='long'?y+1:y-h-1):y-h/2;
  el.style.transform='translate('+Math.round(plotW-w-4)+'px,'+Math.round(top)+'px)';el.hidden=false;}
}
const rangeLoop=()=>{try{paintPlanMarks();}catch{}requestAnimationFrame(rangeLoop);};requestAnimationFrame(rangeLoop);
// ---- 정규장 / 프리장 / 애프터: header pill + (intraday) chart tint, chosen in the chart options ----
const sessionCanvas=document.createElement('canvas');sessionCanvas.className='session-canvas';$('#chartRegion').prepend(sessionCanvas);
let sessionKey='',sessionPillText='';
function paintSession(){
 const pill=$('#sessionPill'),tog=$('#sessionToggle'),now=Math.floor(Date.now()/1000),cur=sessionAt(now,state.provider,state.symbol);
 {const show=view==='chart'&&isUsStock(state.provider,state.symbol)&&!['1d','1w','1M'].includes(state.interval),t='프리·애프터',on=String(state.sessionView==='eth');if(tog.hidden===show)tog.hidden=!show;if(tog.textContent!==t)tog.textContent=t;if(tog.getAttribute('aria-pressed')!==on){tog.setAttribute('aria-pressed',on);tog.title=on==='true'?'프리장·애프터 포함해서 보는 중 (누르면 정규장만)':'정규장만 보는 중 (누르면 프리장·애프터 포함)';}}
 if(!cur||view!=='chart'){if(!pill.hidden)pill.hidden=true;sessionPillText='';}
 else{const q=quoteMap[state.provider+':'+state.symbol],ext=(cur==='pre'||cur==='post')&&Number.isFinite(q?.extendedPrice)&&!q?.cached?q.extendedPrice:NaN,chg=Number.isFinite(ext)&&q?.price>0?(ext/q.price-1)*100:NaN;
  const text=SESSION_NAME[cur]+(Number.isFinite(ext)?' '+fmt(ext)+' '+pct(chg):'');
  if(text!==sessionPillText){sessionPillText=text;pill.textContent=text;pill.className='session-pill '+cur;pill.hidden=false;}}
 // chart tint
 const mode=state.sessionStyle||'shade',intraday=!['1d','1w','1M'].includes(state.interval),host=$('#chartPrimary');
 const clear=()=>{if(sessionKey!==''){sessionKey='';const c=sessionCanvas.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,sessionCanvas.width,sessionCanvas.height);}};
 if(!chart||!shown.length||view!=='chart'||!cur||!intraday||mode==='off'||rthOnly())return clear();
 let vr;try{vr=chart.getVisibleLogicalRange();}catch{return clear();}
 const w=host.clientWidth,h=host.clientHeight,dpr=window.devicePixelRatio||1,plotW=w-68,i0=Math.max(0,Math.ceil(vr.from)),i1=Math.min(shown.length-1,Math.floor(vr.to));
 const key=[i0,i1,w,h,mode,shown.length,state.symbol,state.interval].join(':');if(key===sessionKey)return;sessionKey=key;
 if(sessionCanvas.width!==Math.round(w*dpr)||sessionCanvas.height!==Math.round(h*dpr)){sessionCanvas.width=Math.round(w*dpr);sessionCanvas.height=Math.round(h*dpr);sessionCanvas.style.width=w+'px';sessionCanvas.style.height=h+'px';}
 const c=sessionCanvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
 const step=plotW/Math.max(1,vr.to-vr.from),fill={pre:mode==='dim'?'rgba(14,14,14,.58)':'rgba(79,140,255,.11)',post:mode==='dim'?'rgba(14,14,14,.58)':'rgba(167,123,255,.11)'};
 let run=null;const flush=()=>{if(run){c.fillStyle=fill[run.s];c.fillRect(run.x,0,run.w,h);run=null;}};
 for(let i=i0;i<=i1;i++){const s=sessionAt(shown[i].time,state.provider,state.symbol);if(s!=='pre'&&s!=='post'){flush();continue;}
  let x;try{x=chart.timeToCoordinate(shown[i].time);}catch{continue;}if(!Number.isFinite(x))continue;
  if(run&&run.s===s&&Math.abs(x-step/2-(run.x+run.w))<2)run.w+=step;else{flush();run={s,x:x-step/2,w:step};}}
 flush();
}
setInterval(()=>{try{paintSession();}catch{}},400);
$('#sessionToggle').onclick=()=>{state.sessionView=state.sessionView==='eth'?'rth':'eth';save();sessionKey='x';writeChart(true);if(rthBuilt()&&rthSrc.key!==rthKey())void loadRth().then(()=>writeChart(true)).catch(()=>{});};
window.PennyApp={judgment:judgeUi,drawAlerts:{check:checkDrawAlerts,paint:paintAlertLines,grid:gridDrawings,open:openDrawAlert,show:showAlertOnChart,draw:()=>draw,lines:()=>alertLines.length},prefetch,prefetchOwn:()=>[...state.watch,...(state.recent||[])],getState:()=>({version:VERSION,view,status,bars:bars.length,symbol:state.symbol,interval:state.interval,indicators:state.indicatorSettings.length,actualIndicators:chart?.indicators().length||0,panes:chart?.panes().length||0,range:chart?.getVisibleLogicalRange(),visibleBars:series?.getData().length||0,chartType:activeSeriesType,weights:state.weights,watch:state.watch.length,drawings:drawingCount,pcDrawingSymbols:Object.keys(state.pcDrawings||{}).length}),navigate,openSymbol,reload,shown:()=>shown.map(b=>[b.time,b.open,b.high,b.low,b.close,b.volume]),quotes:()=>quoteMap,pin:()=>({active:pinActive,price:pinPrice,y:chart&&pinPrice?chart.priceToCoordinate(pinPrice):null,plot:chart?chart.plotRect(0):null,toPrice:y=>chart?chart.coordinateToPrice(y):null}),handleImport,nativeReady:!!PennyNativeOr()};
iconize();function chartImageData(){if(!chart||!bars.length)return '';const original=chart.takeScreenshot();const out=document.createElement('canvas');out.width=original.width;out.height=original.height+70;const c=out.getContext('2d');c.fillStyle=chartTheme().background;c.fillRect(0,0,out.width,out.height);c.drawImage(original,0,50);c.fillStyle=chartTheme().axisText;c.font='bold 22px sans-serif';c.fillText((state.name||state.symbol)+' · '+state.symbol+' · '+state.interval,20,32);return out.toDataURL('image/png');}
function sendToAi(){const data=chartImageData();if(!data)return toast('차트 데이터가 필요합니다');const pkg=state.aiApp??AI_APPS[0][0];const text=buildAiPrompt({symbol:state.symbol,name:state.name,interval:state.interval,bars,quote:quoteMap[state.provider+':'+state.symbol]});if(PennyNativeOr()?.shareToAi)PennyNative.shareToAi(data,text,pkg);else download('Penny-Chart.png',data,true);}
$('#tradeButton').onclick=()=>{const cur=state.aiApp??AI_APPS[0][0];sheet('AI에게 차트 분석 요청','<p class="small muted">현재 차트 이미지와 미너비니 SEPA 단계 · 기업 실적 분석 요청 문구를 선택한 AI 앱으로 보냅니다. 문구는 클립보드에도 복사되니 입력창이 비어 있으면 붙여넣으세요.</p><label class="field"><span>보낼 AI 앱</span><select id="aiAppSelect">'+AI_APPS.map(([id,name])=>'<option value="'+id+'"'+(id===cur?' selected':'')+'>'+name+'</option>').join('')+'</select></label><button id="aiSend" class="primary wide">차트 + 분석 요청 보내기</button>',root=>{root.querySelector('#aiAppSelect').onchange=e=>{state.aiApp=e.target.value;save();};root.querySelector('#aiSend').onclick=()=>{state.aiApp=root.querySelector('#aiAppSelect').value;save();$('#sheet').close();sendToAi();};});};
state.indicatorSettings=state.indicatorSettings.filter(i=>hasIndicator(i.id)).slice(0,8);if(!['candlestick','line','area'].includes(state.type))state.type='candlestick';delete state.drawings;delete state.templates;
pm('pc:boot');restoreQuotes();applyTheme();renderWatch();renderHeader();renderAlerts();{
 // 2.9.0 Home: the published signals (home.mjs). It reads and changes the phone's own bookmarks; one colour group per stock.
 const markOf=symbol=>state.watch.find(w=>w.symbol===symbol&&w.provider==='pc'),names=()=>state.bookmarkGroups?.names||{};
 home=installHome({root:$('#homeView'),dot:$('#homeDot'),request,shown:()=>view==='home',sheet,closeSheet:()=>$('#sheet').close(),
  bars:(symbol,since)=>loadCandles({provider:'pc',symbol,interval:'1d'},{},false,{since,bulk:true}),
  open:item=>{state.interval='1d';void openSymbol(item);},
  marks:symbol=>{const w=markOf(symbol);return w?colorOf(w):'';},
  setMark:(symbol,name,color)=>{const w=markOf(symbol);if(!color)state.watch=state.watch.filter(x=>x!==w);else if(w)w.color=color;else state.watch.push({symbol,provider:'pc',name:String(name||symbol).slice(0,100),tags:[],color});save();renderWatch();renderHeader();void updateQuotes();},
  groups:()=>groupsOf(state),groupName:c=>{const n=names()[c];return n&&n!==WATCH_NAMES[c]?n:'';},groupDefault:c=>WATCH_NAMES[c],groupColor:c=>WATCH_COLORS[c],openGroup:()=>watchList==='all'?'red':watchList,
  logo:w=>logoIcon(w,'home-logo','<b>'+esc(initialOf(w))+'</b>',logoColor(tickerOf(w))),fillLogos:symbols=>fillLogos(symbols.map(symbol=>logoSpec({symbol,provider:'pc'}))),
  notify:(title,text)=>{try{PennyNativeOr()?.notifyPrice?.(title,text);}catch{}},openWeb:url=>{try{PennyNativeOr()?.openWeb?.(url);}catch{}}});
}
account=installAccountSync($('#setAcct'),{state:()=>state,save,active:()=>active,drawing:()=>drawingUiOpen,chartState:()=>chart?.getState?.()||null,nameOf:symbolNameOf,sheet,closeSheet:()=>$('#sheet').close(),toast,openWeb:url=>PennyNativeOr()?.openWeb?.(url),tookIndicators:()=>setIndicators(),
 changed:(kind,charts)=>{if(kind==='watch'){renderWatch();renderHeader();void updateQuotes();}if(kind==='drawings'&&charts.includes(drawingKey())){applyDrawings();paintAlertLines();}if(kind==='alerts'){renderAlerts();paintAlertLines();}if(kind==='options'){applyTheme();refreshRangeExtremes();executionMarks.refresh();paintDrawingTools();renderSettings();}}});
{const first=startScreen(),views=['home','watch','chart','compass','alerts','settings'];navigate(first==='last'&&views.includes(state.view)?state.view:first==='chart'?'chart':'home');}
home.start();void reload(true);void updateQuotes();startPoll();markets().then(up=>{universe=[...up,...SEED.filter(x=>x.provider==='binance')];}).catch(()=>{});

{let notified='';window.__comboFallback=reason=>{if(notified===reason)return;notified=reason;toast(reason);};window.__comboRecovered=()=>{notified='';};}

function editBookmarkGroups(){const config=state.bookmarkGroups??={names:{},groupOrder:Object.keys(WATCH_COLORS),removedGroups:[]};sheet('북마크 그룹',groupsOf(state).map(c=>'<label class="setting-row"><span><i class="bookmark-dot" style="background:'+WATCH_COLORS[c]+'"></i>'+esc(WATCH_NAMES[c])+'</span><input data-group-name="'+c+'" maxlength="20" value="'+esc(config.names?.[c]||WATCH_NAMES[c])+'"></label>').join('')+'<button id="saveBookmarkGroups" class="primary wide">이름 저장</button>',()=>{$('#saveBookmarkGroups').onclick=()=>{config.names??={};$$('[data-group-name]').forEach(e=>config.names[e.dataset.groupName]=e.value.trim()||WATCH_NAMES[e.dataset.groupName]);save();renderWatch();$('#sheet').close();};});}
const DRAW_TOOLS=[['trend-line','↗','추세선'],['horizontal-line','—','수평선'],['rectangle','▭','사각형'],['parallel-channel','▱','평행 채널'],['brush','✎','펜']];
const rail=document.createElement('div');rail.id='mobileDrawRail';rail.hidden=true;rail.innerHTML='<button data-draw-tool="" aria-label="이동 · 선택">↖</button>'+DRAW_TOOLS.map(([id,icon,name])=>'<button data-draw-tool="'+id+'" aria-label="'+name+'" title="'+name+'">'+icon+'</button>').join('')+'<button id="drawAlertButton" aria-label="그림 알림" title="그림 알림" hidden>'+BELL+'</button><button id="deletePhoneDrawing" aria-label="폰 그림 삭제">⌫</button><button id="closeDrawingTools" aria-label="그리기 닫기">×</button>';$('#chartRegion').append(rail);
const drawingHint=document.createElement('div');drawingHint.id='drawingHint';drawingHint.hidden=true;$('#intervals').after(drawingHint);
function paintDrawingTools(){if(!draw)return;const tool=draw.activeTool();$$('[data-draw-tool]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.drawTool||null)===tool)));drawingHint.textContent=tool?((DRAW_TOOLS.find(t=>t[0]===tool)||[])[2]||'그리기')+(tool==='brush'?' · 차트에서 드래그':' · 차트에 점을 눌러 그리기'):'그림을 눌러 선택 · 빈 곳은 이동';
 const d=selectedDrawing(),bell=$('#drawAlertButton');bell.hidden=!d||!kindOf(d.tool)||!(state.drawAlertButton||alertsOfDrawing(d).length);bell.classList.toggle('on',!!d&&alertsOfDrawing(d).some(a=>a.enabled));}
// the controller's selection holds drawing ids
function selectedDrawing(){const id=draw?.selection()[0];return id==null?null:draw.get(typeof id==='object'?id.id:id)||null;}
$('#drawAlertButton').onclick=()=>{const d=selectedDrawing();if(d)openDrawAlert(d);};
function closeDrawingTools(){if(!drawingUiOpen)return;draw?.setTool(null);drawingUiOpen=false;rail.hidden=true;drawingHint.hidden=true;$('#drawButton').setAttribute('aria-pressed','false');}
$('#drawButton').onclick=()=>{ensureChart();ensureDrawingController();if(!drawingUiOpen&&layerOff().includes('drawings')){layerOff().splice(layerOff().indexOf('drawings'),1);save();applyDrawings();}if(drawingUiOpen){closeDrawingTools();return;}drawingUiOpen=true;rail.hidden=false;drawingHint.hidden=false;$('#drawButton').setAttribute('aria-pressed','true');paintDrawingTools();};
$$('[data-draw-tool]').forEach(b=>b.onclick=()=>{draw.setTool(b.dataset.drawTool||null);paintDrawingTools();});$('#closeDrawingTools').onclick=closeDrawingTools;
$('#deletePhoneDrawing').onclick=()=>{const selected=draw.selection().map(id=>draw.get(typeof id==='object'?id.id:id)).filter(d=>d&&ownDrawing(d));const own=draw.drawings().filter(d=>ownDrawing(d));const targets=selected.length?selected:own.slice(-1);for(const d of targets)draw.remove(d.id);savePhoneDrawings();toast(targets.length?'폰 그림을 지웠습니다':'삭제할 폰 그림이 없습니다');};
