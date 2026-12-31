// Home tab (2.9.0): the signals Penny Chart's operator publishes, laid out for a phone. Rules and wording follow Penny Chart 4.2.0 for PC
// (renderer/home-view.mjs). The phone only reads the feed (signal-feed.mjs checks it); nothing about the user is sent.
import {cleanFeed,changeOf,liveGroups,allSignals,newsShapes,newsItems,isReady,modelName,SIGNAL_URL,SETUPS,SHORTS} from './signal-feed.mjs';
import {miniCandles,setupCandles} from './mini-candles.mjs';
import {t,homeLang,setHomeLang,homeLocale} from './home-text.mjs';
import {koreanName} from './related-search.mjs';
import {dayInZone,sessionAt} from './session.mjs';
const CACHE_KEY='penny.signals.cache.v1',SEEN_KEY='penny.signals.seen.v1',ALERT_KEY='penny.signals.alert.v1',VIEW_KEY='penny.home.view.v1',SIDE_KEY='penny.home.side.v1',START_KEY='penny.home.start.v1';
const INDEXES=[['KOSPI','KOSPI'],['KOSDAQ','KOSDAQ'],['SPY','S&P 500 (SPY)'],['QQQ','Nasdaq 100 (QQQ)']];
const POLL_MS=900000,FRESH_MS=120000,MARKET_MS=1800000,CHART_BARS=60,HISTORY_DAYS=440,CHART_WORKERS=2,CHART_RETRY_MS=60000,PAGE=30;
const GROUP_EN={red:'Red',orange:'Orange',green:'Green',blue:'Blue',purple:'Purple',yellow:'Yellow',teal:'Teal',pink:'Pink',none:'Ungrouped',crypto:'Coins',macro:'Macro'};
const read=(k,d)=>{try{return localStorage.getItem(k)||d;}catch{return d;}},write=(k,v)=>{try{localStorage.setItem(k,v);}catch{/* storage may be blocked */}};
export const STARTS=['home','chart','last'];
export const startScreen=()=>{const v=read(START_KEY,'home');return STARTS.includes(v)?v:'home';};
export const setStartScreen=v=>write(START_KEY,STARTS.includes(v)?v:'home');
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
// Icons of the Radar, drawn for this app: the shape carries the meaning together with the colour and the word
const ICONS={latent:'M12 21v-9M12 14C12 9.5 9 7 4 7c0 5 3 7 8 7M12 12c0-4.5 3-8 8-8 0 5.5-3 8-8 8',confirm:'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M8 12.300l2.8 2.700L16 9.5',spread:'M12 14.500a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5M7.8 7.800a6 6 0 0 0 0 8.400M16.2 7.800a6 6 0 0 1 0 8.400M4.9 4.900a10 10 0 0 0 0 14.200M19.1 4.900a10 10 0 0 1 0 14.2',hot:'M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 .8-3.5 2-4.5.2 1.5.8 2.3 1.7 2.700C9.8 9 10.5 5.5 12 3',fade:'M3 7l6 6 4-4 8 8M21 11.500V17h-5.5',seen:'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M8 12.300l2.8 2.700L16 9.5',growing:'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 7v5l3.5 2',ahead:'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M8 12h.01M12 12h.01M16 12h.01',ready:'M6 21V4M6 5h12l-3 4 3 4H6',wait:'M7 3h10M7 21h10M8 3v3.500L12 12l4-5.500V3M8 21v-3.500L12 12l4 5.500V21',notice:'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 11v5M12 8h.01'};
const icon=name=>{const NS='http://www.w3.org/2000/svg',s=document.createElementNS(NS,'svg'),p=document.createElementNS(NS,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('class','home-icon');s.setAttribute('aria-hidden','true');p.setAttribute('d',ICONS[name]||ICONS.notice);s.append(p);return s;};
const marked=(e,name)=>{e.prepend(icon(name));return e;};
const button=(cls,text,run)=>{const b=el('button',cls,text);b.type='button';b.onclick=run;return b;};
export const isKr=s=>/^\d[0-9A-Z]{5}$/.test(s)||s==='KOSPI'||s==='KOSDAQ';
const price=(v,s)=>Number(v).toLocaleString(homeLocale(),/^\d/.test(s)?{maximumFractionDigits:0}:{minimumFractionDigits:2,maximumFractionDigits:2});
const signed=v=>(v>0?'+':'')+v.toFixed(2)+'%',tone=v=>v>0?'up':v<0?'down':'',points=v=>(v>0?'+':'')+v.toFixed(1)+'%p';
const stateName=code=>SETUPS.includes(code)||SHORTS.includes(code)?t('home.setup.'+code):t('home.code.'+code);
const words=v=>homeLang()==='en'?v.en||v.ko:v.ko||v.en;
const nameOf=(symbol,name)=>homeLang()==='ko'&&!isKr(symbol)&&koreanName(symbol)||name;
/** The trading day of a daily bar. A day stamped 00:00 UTC keeps that date; the others are stamped in the market's own zone. */
export const barDate=(bar,symbol)=>bar.time%86400===0?new Date(bar.time*1000).toISOString().slice(0,10):dayInZone(bar.time,'pc',isKr(symbol)?'000000':'SPY');
/** Daily bars whose close is final: today's bar is left out until ten minutes after the regular close. */
export function closedBars(bars,symbol,now=Date.now()/1000){
 const like=isKr(symbol)?'000000':'SPY',today=dayInZone(now,'pc',like),open=['pre','regular'].includes(sessionAt(now-600,'pc',like))||sessionAt(now,'pc',like)==='regular';
 return (bars||[]).filter(b=>{const d=barDate(b,symbol);return Number.isFinite(b?.close)&&(d<today||d===today&&!open);});
}
export function installHome(app){
 // app: {root, dot, request, bars(symbol,sinceSec), open(item), marks(symbol), setMark(symbol,name,color|null), groups(), groupName(c), groupDefault(c), groupColor(c), openGroup(), sheet, closeSheet, logo(item), fillLogos(symbols), notify(title,text), openWeb(url), shown()}
 const {root}=app;let loading=false,loadedAt=0,failed=false,data=null,markets=[],marketsAt=0,setupCode='',setupMarket='',short=false,active=true;
 const fresh=new Set(),chosen=new Map(),opened=new Set(),more=new Map();
 try{data=cleanFeed(JSON.parse(read(CACHE_KEY,'null')));}catch{data=null;}
 function markSeen(){if(!data)return;app.dot.hidden=true;let old=[];try{old=JSON.parse(read(SEEN_KEY,'[]'));}catch{/* starts again */}write(SEEN_KEY,JSON.stringify([...new Set([...(Array.isArray(old)?old:[]),...allSignals(data).map(s=>s.id)])].slice(-600)));}

 // ---- bookmarks: the app's own list, one colour group per stock ----
 const groupLabel=c=>app.groupName(c)||(homeLang()==='en'?GROUP_EN[c]:app.groupDefault(c))||c;
 function paintStar(b){const on=app.marks(b.dataset.star);b.textContent=on?'★':'☆';b.classList.toggle('on',!!on);b.setAttribute('aria-pressed',String(!!on));b.setAttribute('aria-label',t('home.mark',{name:b.stockName})+' · '+(on?t('home.markOn',{groups:groupLabel(on)}):t('home.markAdd',{group:groupLabel(app.openGroup())})));}
 const paintStars=()=>{for(const b of root.querySelectorAll('.home-star'))paintStar(b);};
 function openMarks(b){
  const symbol=b.dataset.star,on=app.marks(symbol);
  app.sheet(t('home.markTitle',{name:b.stockName}),'<div class="home-marks"></div>',box=>{const list=box.querySelector('.home-marks');
   for(const c of app.groups()){const row=button('',undefined,()=>{app.setMark(symbol,b.stockName,app.marks(symbol)===c?null:c);paintStars();app.closeSheet();}),dot=el('i');dot.style.background=app.groupColor(c);row.append(dot,el('span','',groupLabel(c)));row.setAttribute('aria-pressed',String(on===c));list.append(row);}});
 }
 function markStar(symbol,name){
  let timer=0,held=false;const b=button('home-star',undefined,()=>{if(held){held=false;return;}app.setMark(symbol,name,app.marks(symbol)?null:app.openGroup());paintStars();});b.dataset.star=symbol;b.stockName=name;
  const stop=()=>clearTimeout(timer);b.onpointerdown=()=>{held=false;stop();timer=setTimeout(()=>{held=true;openMarks(b);},480);};b.onpointerup=b.onpointerleave=b.onpointercancel=stop;b.oncontextmenu=e=>e.preventDefault();
  paintStar(b);return b;
 }

 // ---- feed ----
 async function refresh(force=false){
  if(app.shown()&&Date.now()-marketsAt>MARKET_MS)void loadMarkets();
  if(loading||!force&&Date.now()-loadedAt<FRESH_MS)return;loading=true;paint();
  try{
   const next=cleanFeed(await app.request(SIGNAL_URL));let seen=null;try{seen=JSON.parse(read(SEEN_KEY,'null'));}catch{/* first run */}
   const added=Array.isArray(seen)?allSignals(next).filter(s=>s.status!=='faded'&&!seen.includes(s.id)):[];
   data=next;failed=false;loadedAt=Date.now();write(CACHE_KEY,JSON.stringify({version:1,...next}));for(const s of added)fresh.add(s.id);
   if(app.shown()&&active||!Array.isArray(seen))markSeen();else if(added.length)app.dot.hidden=false;
   if(added.length&&!(app.shown()&&active)){const known=new Set([...(seen||[]),...allSignals(next).map(s=>s.id)]);write(SEEN_KEY,JSON.stringify([...known].slice(-600)));if(read(ALERT_KEY,'on')==='on')app.notify(t('home.alertTitle',{n:added.length}),added.slice(0,4).map(s=>nameOf(s.symbol,s.name)+' '+stateName(s.code)+(s.live?' ('+t('home.live')+')':'')).join(', '));}
  }catch{failed=true;loadedAt=Date.now()-FRESH_MS+20000;}finally{loading=false;paint();}
 }

 // ---- card charts: loaded only when a card comes near the screen, a few at a time, and kept for a while ----
 const charts=new Map(),queue=[];let running=0;
 const load=symbol=>app.bars(symbol,Math.floor(Date.now()/1000)-HISTORY_DAYS*86400);
 const near=new IntersectionObserver(list=>{for(const x of list)if(x.isIntersecting){near.unobserve(x.target);queue.push(x.target);}pump();},{root,rootMargin:'250px 0px'});
 function pump(){while(active&&app.shown()&&running<CHART_WORKERS&&queue.length){const box=queue.shift();if(!box.isConnected)continue;const {symbol}=box.signal,hit=charts.get(symbol);
   if(hit&&Date.now()<hit.until){hit.job.then(()=>drawChart(box));continue;}
   const entry={bars:null,all:[],until:Date.now()+MARKET_MS};charts.set(symbol,entry);running++;
   entry.job=(async()=>{try{entry.all=await load(symbol);entry.bars=closedBars(entry.all,symbol).slice(-CHART_BARS);}catch{/* said in the card */}if(!(entry.bars?.length>1)){entry.bars=null;entry.until=Date.now()+CHART_RETRY_MS;}entry.done=true;})();
   entry.job.then(()=>{running--;drawChart(box);pump();});}}
 function drawChart(box){
  const s=box.signal,hit=charts.get(s.symbol);let svg=null;
  if(box.setup){const bars=(hit?.all||[]).filter(b=>barDate(b,s.symbol)<=s.day);svg=setupCandles(bars,bars.map(b=>barDate(b,s.symbol)),{...box.setup,close:s.close});} // ends on the day of the list, also while that day is still trading
  else{const bars=hit?.bars;svg=bars&&miniCandles(bars,{level:s.invalidation,mark:bars.findIndex(b=>barDate(b,s.symbol)===s.date)});}
  box.classList.toggle('is-empty',!svg);box.replaceChildren(svg||el('span','',t('home.chartNone')));
 }
 function chartBox(s,setup){const box=el('div','home-chart'),hit=charts.get(s.symbol);box.signal=s;if(setup)box.setup=setup;if(hit?.done&&Date.now()<hit.until)drawChart(box);else near.observe(box);return box;}
 async function loadMarkets(){
  marketsAt=Date.now();const since=Math.floor(Date.now()/1000)-20*86400;
  const rows=await Promise.all(INDEXES.map(async([symbol,name])=>{try{const b=closedBars(await app.bars(symbol,since),symbol),z=b.at(-1),y=b.at(-2);return z&&y?{symbol,name,date:barDate(z,symbol),close:z.close,change:(z.close/y.close-1)*100}:null;}catch{return null;}}));
  const got=rows.filter(Boolean);if(got.length)markets=got;else marketsAt=Date.now()-MARKET_MS+CHART_RETRY_MS;paint();
 }

 // ---- cards ----
 // a tap on a card asks first, like the PC version
 const open=(symbol,name)=>app.sheet(t('home.ask',{name}),'<div class="home-ask"></div>',box=>{const go=button('home-ask-go',t('home.askGo'),()=>{app.closeSheet();void app.open({symbol,name,provider:'pc',tags:[]});}),row=el('div','home-ask-row');row.append(button('',t('home.askCancel'),()=>app.closeSheet()),go);box.querySelector('.home-ask').append(el('p','',t('home.askNote')),row);go.focus();});
 const facts=()=>{const box=el('div','home-card-facts');box.add=(k,v,c)=>{const d=el('div');d.append(el('small','',k),el('span',c,v));box.append(d);};return box;};
 function cardTop(symbol,name,...tags){const top=el('div','home-card-top'),who=el('div','home-card-name'),logo=el('span','home-logo-slot');logo.innerHTML=app.logo({symbol,name,provider:'pc'});who.append(el('b','',name),el('small','',symbol));top.append(logo,who,...tags.filter(Boolean));return top;}
 function card(s){
  const name=nameOf(s.symbol,s.name),live=s.id.endsWith('|live'),b=button('home-card'+(s.status==='active'?'':' is-broken'),undefined,()=>open(s.symbol,name)),f=facts(),move=changeOf(s);b.setAttribute('aria-label',t('home.openChart',{name}));
  f.add(t(live?'home.livePrice':'home.closeAt'),price(s.close,s.symbol));if(s.invalidation!==null)f.add(t('home.invalid'),price(s.invalidation,s.symbol));if(move!==null&&s.lastDate>s.date)f.add(t('home.since',{date:s.lastDate.slice(5)}),signed(move),tone(move));
  b.append(cardTop(s.symbol,name,fresh.has(s.id)&&el('span','home-new',t('home.new')),live&&el('span','home-live',t('home.live')),s.grade&&el('span','home-grade',s.grade+(s.score===null?'':' '+s.score))),el('strong','home-state',stateName(s.code)),chartBox(s));
  if(words(s.note))b.append(el('p','home-reasons',words(s.note)));b.append(f);
  if(s.status==='faded')b.append(el('p','home-note',t('home.liveFaded')));if(s.status==='broken')b.append(el('p','home-note',t('home.broken',{date:s.brokenDate})));return b;
 }
 // one stock with one or more setups: the card opens the chart, the buttons below switch between its setups
 function setupTabs(list,current,name,pick){const nav=el('div','home-setup-tabs');nav.setAttribute('role','group');nav.setAttribute('aria-label',t('home.setupsOf',{name}));for(const x of list){const b=button('',stateName(x.code),()=>pick(x.code));b.setAttribute('aria-pressed',String(x===current));nav.append(b);}return nav;}
 const swap=(box,next)=>{box.replaceWith(next);void app.fillLogos([next.dataset.symbol]);};
 function setupCard(item,group){
  const has=c=>item.setups.find(s=>s.code===c),s=has(setupCode)||has(chosen.get(item.symbol))||item.setups.find(x=>x.since===group.date)||item.setups[0],name=nameOf(item.symbol,item.name),box=el('article','home-card home-setup');box.dataset.symbol=item.symbol;
  const main=button('home-setup-open',undefined,()=>open(item.symbol,name)),now=el('div','home-setup-price'),f=facts();main.setAttribute('aria-label',t('home.openChart',{name}));
  now.append(el('b','',price(item.close,item.symbol)));if(item.change!==null)now.append(el('small',tone(item.change),signed(item.change)));
  if(s.pivot!==null)f.add(t('home.pivot'),price(s.pivot,item.symbol));if(s.stop!==null)f.add(t('home.invalid'),price(s.stop,item.symbol));if(item.rs)f.add(t('home.rs'),String(item.rs));f.add(t('home.setupSince'),t(s.long?'home.setupBefore':'home.setupFrom',{date:s.since.slice(5)}));
  main.append(cardTop(item.symbol,name,s.since===group.date&&el('span','home-new',t('home.setupNew')),group.live&&el('span','home-live',t('home.live')),now),el('strong','home-state',stateName(s.code)));if(words(s.note))main.append(el('p','home-reasons',words(s.note)));
  main.append(chartBox({symbol:item.symbol,close:item.close,day:group.date},s),f);box.append(main,markStar(item.symbol,name));
  if(item.setups.length>1&&!setupCode)box.append(setupTabs(item.setups,s,name,code=>{chosen.set(item.symbol,code);swap(box,setupCard(item,group));}));return box;
 }
 // which AI judged a list (or that none did) and who sent it. Nothing is said when the feed does not tell
 const byLine=(by,ai)=>{if(!by||ai&&!by.models.length)return [];const who=!by.operator||by.operator==='auto'?t('home.byAuto'):by.operator;return [el('p','home-muted home-by',ai?t('home.byAi',{model:by.models.map(modelName).join(', '),who}):t('home.byRule',{who}))];};
 const lists=()=>data[short?'shorts':'setups']||{},section=cls=>el('section','home-main'+(cls||'')+(short?' is-short':'')),K=(up,down)=>t(short?down:up);
 const chip=(key,label,n,on,run)=>{const b=button('home-chip',label,()=>{run();paint();});b.dataset.key=key;b.setAttribute('aria-pressed',String(on));if(n!==null)b.append(' ',el('small','',String(n)));return b;};
 function setupSection(){
  const groups=['KR','US'].filter(m=>lists()[m]).map(m=>({market:m,...lists()[m]}));if(setupMarket&&!groups.some(g=>g.market===setupMarket))setupMarket='';
  const inMarket=groups.filter(g=>!setupMarket||g.market===setupMarket),count=c=>inMarket.reduce((n,g)=>n+g.items.filter(i=>!c||i.setups.some(s=>s.code===c)).length,0);if(setupCode&&!count(setupCode))setupCode='';
  const sec=section();sec.append(el('h2','',K('home.setups','home.shorts')),el('p','home-muted',K('home.setupsRule','home.shortsRule')),...byLine((inMarket.length===1?inMarket[0]:groups.reduce((a,g)=>!a||g.at>a.at?g:a,null))?.by,false));
  if(groups.length>1){const pick=el('div','home-chips');for(const [m,k] of [['','home.all'],['KR','home.kr'],['US','home.us']])pick.append(chip('m'+m,t(k),null,setupMarket===m,()=>{setupMarket=m;}));sec.append(pick);}
  const kinds=el('div','home-chips home-scroll');kinds.append(chip('s',t('home.allSetups'),count(''),!setupCode,()=>{setupCode='';}));for(const c of short?SHORTS:SETUPS)if(count(c))kinds.append(chip('s'+c,stateName(c),count(c),setupCode===c,()=>{setupCode=c;}));sec.append(kinds);
  sec.append(el('p','home-muted',setupCode?t('home.setupIs.'+setupCode):K('home.setupHint','home.shortHint')));
  for(const g of inMarket){const items=g.items.filter(i=>!setupCode||i.setups.some(s=>s.code===setupCode)),key=[g.market,short,setupCode].join('|'),limit=more.get(key)||PAGE;sec.append(el('h3','',t(g.live?'home.setupsLive':'home.setupsDay',{market:t(g.market==='KR'?'home.kr':'home.us'),date:g.date,time:new Date(g.at).toLocaleTimeString(homeLocale(),{hour:'2-digit',minute:'2-digit'})})+' · '+items.length));
   if(!items.length){sec.append(el('p','home-muted',t('home.setupsNone')));continue;}const list=el('div','home-cards');for(const i of items.slice(0,limit))list.append(setupCard(i,g));sec.append(list);
   if(items.length>limit)sec.append(button('secondary wide home-more',(homeLang()==='en'?'Show more · ':'더 보기 · ')+(items.length-limit),()=>{more.set(key,limit+PAGE);paint();}));}
  return sec;
 }
 // the experimental list: AI picked it from overseas news, the publisher's code checked it. Always apart from the setups
 function newsCard(i,theme){
  const name=nameOf(i.symbol,i.name),shape=newsShapes(data,i,short),pick=(short?'risk|':'news|')+i.symbol,s=shape.list.find(x=>x.code===chosen.get(pick))||shape.list[0],box=el('article','home-card home-setup'),main=button('home-setup-open',undefined,()=>open(i.symbol,name)),f=facts(),move=changeOf(i);box.dataset.symbol=i.symbol;main.setAttribute('aria-label',t('home.openChart',{name}));
  main.append(cardTop(i.symbol,name,i.state&&!i.risen&&marked(el('span','home-flow-state is-'+i.state,t('home.state.'+i.state)),i.state),i.risen&&el('span','home-live',K('home.newsRisen','home.risksFallen'))));
  if(newsItems(data,!short).some(x=>x.item.symbol===i.symbol))main.append(el('p','home-note',K('home.alsoRisk','home.alsoGood')));if(i.risen)main.append(el('p','home-note',K('home.newsRisenIs','home.risksFallenIs')));
  if(theme)main.append(el('p','home-card-theme',words(theme.title)));main.append(el('p','home-reasons',words(i.reason)));if(i.note)main.append(el('p','home-flow-note',words(i.note)));
  if(s){main.append(el('strong','home-state',stateName(s.code)));if(words(s.note))main.append(el('p','home-reasons',words(s.note)));}
  main.append(chartBox({symbol:i.symbol,close:shape.close,day:shape.day},s||{draw:{mark:i.date}}));
  f.add(t('home.newsClose',{date:i.date.slice(5)}),price(i.close,i.symbol));if(i.state){for(const [k,v] of [['home.vs20',i.d20],['home.vs60',i.d60]])if(v!==null)f.add(t(k),points(v),tone(v));if(i.rs)f.add(t('home.rs'),String(i.rs));}else if(i.d5!==null)f.add(t('home.newsBefore'),points(i.d5));if(move!==null&&i.lastDate>i.date)f.add(t('home.newsSince',{date:i.lastDate.slice(5)}),signed(move),tone(move));
  if(s?.pivot)f.add(t('home.pivot'),price(s.pivot,i.symbol));if(s?.stop)f.add(t('home.invalid'),price(s.stop,i.symbol));main.append(f);box.append(main,markStar(i.symbol,name));
  if(shape.list.length>1)box.append(setupTabs(shape.list,s,name,code=>{chosen.set(pick,code);swap(box,newsCard(i,theme));}));return box;
 }
 const lab=()=>el('span','home-live',t('home.newsLab')),bothItems=()=>newsItems(data,short).filter(({item})=>isReady(data,item,short));
 const cardsOf=(items,theme)=>{const list=el('div','home-cards');for(const i of items)list.append(newsCard(i,theme));return list;};
 // news and chart together: the picks the AI called ready. Not yet risen ones first
 function bothSection(){
  const sec=section(),h=el('h2','',K('home.both','home.riskBoth')+' '),list=bothItems().sort((a,b)=>!!a.item.risen-!!b.item.risen||b.theme.at.localeCompare(a.theme.at)),cards=el('div','home-cards');h.append(lab());sec.append(h,el('p','home-muted',K('home.bothRule','home.riskBothRule')),...byLine(data.news?.by,true));
  if(!list.length)sec.append(el('p','home-muted',K('home.bothNone','home.riskBothNone')));for(const {item,theme} of list)cards.append(newsCard(item,theme));sec.append(cards);return sec;
 }
 const sources=(x,time)=>{const src=el('p','home-muted home-sources',t('home.newsPicked',{time:time(x.at)}));for(const s of x.sources)src.append(' ',button('home-source',s.name+' ↗',()=>app.openWeb(s.url)));return src;};
 const chain=x=>{const steps=el('ol','home-chain');steps.setAttribute('aria-label',t('home.chain'));for(const c of x.chain){const li=el('li',c.state?'is-'+c.state:'');li.append(el('span','',words(c)));if(c.state)li.append(marked(el('small','',t('home.link.'+c.state)),c.state));steps.append(li);}return steps;};
 // one flow: what is happening now, the chain, both groups, then its stocks. The reasoning opens on demand
 function flowBox(x,time){
  const box=el('article','home-theme home-flow'),head=el('div','home-flow-head');head.append(marked(el('span','home-stage is-'+x.stage,t('home.stage.'+x.stage)),x.stage),el('h3','',words(x.title)),el('small','home-muted',t('home.stageIs.'+x.stage)+' · '+t('home.flowSince',{date:new Date(x.since).toLocaleDateString(homeLocale(),{month:'long',day:'numeric'})})));box.append(head);
  if(x.view)box.append(el('p','home-flow-view',words(x.view)));if(x.chain)box.append(chain(x));
  const sides=el('div','home-groups');for(const [k,label] of [['up','home.groupUp'],['down','home.groupDown']]){const g=x.groups[k];if(!g)continue;const p=el('p');p.append(el('b','',t(label)),' ',t('home.groupIs',{n:g.n,above:g.above50,ex20:g.ex20===null?'—':points(g.ex20),ex60:g.ex60===null?'—':points(g.ex60),vol:g.vol??'—'}));sides.append(p);}box.append(sides);
  const det=el('details','home-flow-more');det.open=opened.has(x.flow);det.ontoggle=()=>det.open?opened.add(x.flow):opened.delete(x.flow);det.append(el('summary','',t('home.flowMore')),el('p','home-why',words(x.why)));for(const k of ['when','signs','doubt'])if(x[k])det.append(el('p','home-muted home-doubt',t('home.'+k,{text:words(x[k])})));det.append(sources(x,time));
  box.append(det,cardsOf(x.items));return box;
 }
 function newsSection(){
  const n=data.news,time=v=>new Date(v).toLocaleString(homeLocale(),{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}),sec=section(),h=el('h2','',K('home.news','home.risks')+' '),themes=(short?n.risks:n.themes)||[];h.append(lab());sec.append(h,el('p','home-muted',K('home.newsRule','home.risksRule')),...byLine(n.by,true));
  const s=(short?[['r5',5],['r20',20],['r60',60]]:[['d5',5],['d20',20],['d60',60]]).filter(([k])=>n.score[k]).map(([k,days])=>t(short?'home.risksScore':'home.newsScore',{days,n:n.score[k].n,avg:(n.score[k].avg>0?'+':'')+n.score[k].avg.toFixed(1),win:n.score[k].win}));sec.append(el('p','home-muted',s.length?s.join(' · '):t('home.newsNoScore')),el('p','home-muted',t('home.newsHint')));
  if(!themes.length)sec.append(el('p','home-muted',t('home.newsNone',{time:time(n.at)})));
  for(const x of themes)if(x.stage)sec.append(flowBox(x,time));else{const box=el('div','home-theme');box.append(el('h3','',words(x.title)),el('p','home-why',words(x.why)));if(x.chain)box.append(chain(x));for(const k of ['when','doubt'])if(x[k])box.append(el('p','home-muted home-doubt',t('home.'+k,{text:words(x[k])})));box.append(sources(x,time),cardsOf(x.items));sec.append(box);}
  return sec;
 }
 // setups and the experimental news list never share one page: a switch at the top
 function viewSwitch(view){
  const bar=el('div','home-views');bar.setAttribute('role','group');bar.setAttribute('aria-label',t('home.title'));
  if(data.shorts){const pair=el('div','home-segment');for(const v of [false,true])pair.append(chip('side-'+v,t(v?'home.short':'home.long'),null,v===short,()=>{write(SIDE_KEY,v?'short':'long');setupCode='';root.scrollTop=0;}));bar.append(pair);}
  const pages=el('div','home-segment');for(const [id,label,n] of [['news',t('home.news'),((short?data.news?.risks:data.news?.themes)||[]).length],['both',K('home.both','home.riskBoth'),data.news?bothItems().length:0],['setups',K('home.setups','home.shorts'),Object.values(lists()).reduce((s,x)=>s+x.items.length,0)]])if(id==='setups'||data.news)pages.append(chip('view-'+id,label,n,id===view,()=>{write(VIEW_KEY,id);root.scrollTop=0;}));bar.append(pages);return bar;
 }
 function paint(){
  if(!app.shown())return;short=!!data?.shorts&&!!data.setups&&read(SIDE_KEY,'long')==='short';near.disconnect();queue.length=0;root.lang=homeLang();
  const page=el('div','home-page'),header=el('header','home-head'),title=el('div'),scroll=root.scrollTop,chipsAt=root.querySelector('.home-scroll')?.scrollLeft||0,focus=root.contains(document.activeElement)?document.activeElement.dataset.key:'';title.append(el('h1','',t('home.title')),el('p','home-muted',t('home.rule')));
  const when=data?.updatedAt?t('home.updated',{time:new Date(data.updatedAt).toLocaleString(homeLocale(),{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})}):'',status=el('span','home-status',loading&&!data?t('home.loading'):when);status.setAttribute('role','status');
  const again=button('home-act',t('home.refresh'),()=>void refresh(true));again.disabled=loading;const other=homeLang()==='en'?'ko':'en',lang=button('home-act',other==='en'?'English':'한국어',()=>{setHomeLang(other);paint();});lang.lang=other;
  const alerts=el('label','home-alerts'),box=el('input');box.type='checkbox';box.checked=read(ALERT_KEY,'on')==='on';box.onchange=()=>write(ALERT_KEY,box.checked?'on':'off');alerts.append(box,t('home.alerts'));
  const actions=el('div','home-actions');actions.append(status,again,lang);header.append(title,actions);
  const notice=el('p','home-notice');notice.setAttribute('role','note');notice.append(marked(el('b','',t('home.noticeTitle')),'notice'),' ',t('home.notice'),el('span','home-times',t('home.times')));page.append(header,notice);
  if(markets.length){const line=el('div','home-markets');for(const m of markets){const b=button('home-market',undefined,()=>open(m.symbol,m.name));b.append(el('span','',m.name),el('b','',price(m.close,'')),el('i',tone(m.change),signed(m.change)));line.append(b);}
   const day=k=>markets.find(m=>isKr(m.symbol)===k)?.date,basis=[[day(true),'home.kr'],[day(false),'home.us']].filter(x=>x[0]).map(([d,k])=>t(k)+' '+d).join(' · ');page.append(line,el('p','home-muted home-basis',t('home.basis',{dates:basis})));}
  if(failed)page.append(el('p','home-error',t(data?'home.offlineCached':'home.offline')));
  const saved=read(VIEW_KEY,'news'),view=data?.news&&['news','both'].includes(saved)?saved:'setups';if((data?.news||data?.shorts)&&data.setups)page.append(viewSwitch(view));if(data?.news&&!data.setups)page.append(newsSection());
  if(data?.setups)page.append(view==='news'?newsSection():view==='both'?bothSection():setupSection(),el('p','home-muted home-foot',t('home.markMenu')));
  else{
   for(const x of liveGroups(data)){const sec=el('section','home-main'),list=el('div','home-cards');sec.append(el('h2','',t('home.liveTitle')),el('p','home-muted',t('home.liveRule')),el('h3','',t('home.liveDay',{market:t(x.market==='KR'?'home.kr':'home.us'),time:new Date(x.at).toLocaleString(homeLocale(),{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})})),list);for(const s of [...x.signals].sort((a,b)=>(a.status==='faded')-(b.status==='faded')))list.append(card(s));page.append(sec);}
   const main=el('section','home-main');main.append(el('h2','',t('home.signals')));
   if(data){let day='',list;if(!data.signals.length)main.append(el('p','home-muted',t('home.empty')));for(const s of data.signals){if(s.date!==day){day=s.date;main.append(el('h3','',t('home.day',{date:day})));list=el('div','home-cards');main.append(list);}list.append(card(s));}}
   else if(!failed)main.append(el('p','home-muted',t('home.loading')));page.append(main);
  }
  page.append(alerts,el('p','home-muted',t('home.disclaimer')));root.replaceChildren(page);root.scrollTop=scroll;const chips=root.querySelector('.home-scroll');if(chips)chips.scrollLeft=chipsAt;if(focus)root.querySelector(`[data-key="${focus}"]`)?.focus({preventScroll:true});
  void app.fillLogos([...new Set([...root.querySelectorAll('.home-logo-slot')].map(e=>e.nextSibling.lastChild.textContent))]);
 }
 setInterval(()=>{if(active)void refresh();},POLL_MS);
 return {
  show(){paint();markSeen();void refresh();},hide(){fresh.clear();},refresh,paintStars,
  setActive(on){active=on;if(on){void refresh();pump();}},
  start(){void refresh();},get data(){return data;}
 };
}
