// 2.9.0 Home tab: what the feed reader accepts, both languages, and the screen itself on a phone-sized page with a made-up feed.
// PENNY_FEED=<file> PENNY_SHOTS=<folder> also draws a saved copy of the real feed to pictures.
import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {cleanFeed,isReady,newsItems} from '../app/src/main/assets/signal-feed.mjs';
import {TEXT} from '../app/src/main/assets/home-text.mjs';
import {barDate,closedBars} from '../app/src/main/assets/home.mjs';
const root=path.resolve(fileURLToPath(new URL('../app/src/main/assets/',import.meta.url)));
const at='2026-12-30T08:10:00Z',shape=(code,since='2026-12-30')=>({code,since,pivot:210,stop:180,note:{ko:'근거 '+code,en:'why '+code},draw:{from:'2026-11-02',line:[['2026-11-10',205],['2026-12-30',210]]}});
const both=s=>({ko:s+' 한글',en:'english words'}),pick=(symbol,name,state,charts=[])=>({symbol,name,reason:both('이유'),close:200,date:'2026-12-29',state,d20:3.2,d60:-1,rs:88,note:both('메모'),charts,last:204,lastDate:'2026-12-30'});
const list=items=>({date:'2026-12-30',at,live:false,by:{operator:'auto'},items});
export const FEED={version:1,updatedAt:at,signals:[],
 setups:{KR:list([{symbol:'005930',name:'삼성전자',close:200,change:1.2,rs:91,setups:[shape('flat'),shape('rs','2026-12-20')]}]),US:list([{symbol:'NVDA',name:'NVIDIA',close:200,change:-.8,rs:97,setups:[shape('vcp')]},{symbol:'<b>',name:'x',close:1,setups:[shape('vcp')]},{symbol:'BAD',name:'x',close:-1,setups:[shape('vcp')]},{symbol:'ODD',name:'x',close:5,setups:[shape('nope')]}])},
 shorts:{US:list([{symbol:'INTC',name:'Intel',close:200,change:-2,rs:4,setups:[shape('xlow')]}])},
 news:{at,by:{operator:'auto',models:['claude-opus-5-5']},score:{d5:{n:3,avg:1.5,win:66}},
  themes:[{id:'t1',flow:'f1',at,since:'2026-12-20T00:00:00Z',stage:'confirm',title:both('흐름 제목'),why:both('왜'),view:both('지금'),chain:[{...both('원인'),state:'seen'},{...both('결과'),state:'ahead'}],groups:{up:{n:4,ex20:2,ex60:5,above50:3,vol:1.4}},doubt:both('의심'),sources:[{name:'SEC',url:'https://www.sec.gov/x'},{name:'bad',url:'javascript:alert(1)'}],items:[pick('NVDA','NVIDIA','ready',[shape('vcp')]),pick('005930','삼성전자','wait')]}],
  risks:[{id:'r1',flow:'f2',at,since:at,stage:'spread',title:both('빠지는 흐름'),why:both('왜'),groups:{},items:[pick('INTC','Intel','late')]}]}};
test('the reader drops what it does not know and keeps the rest',()=>{
 const d=cleanFeed(structuredClone(FEED));assert.deepEqual(d.setups.US.items.map(i=>i.symbol),['NVDA']);assert.equal(d.news.themes[0].sources.length,1);
 assert.deepEqual(newsItems(d).filter(x=>isReady(d,x.item)).map(x=>x.item.symbol),['NVDA']);assert.throws(()=>cleanFeed({version:2,signals:[]}));assert.throws(()=>cleanFeed(null));
});
test('Korean and English have the same words, and the notice is the published one',()=>{
 assert.deepEqual(Object.keys(TEXT.ko).sort(),Object.keys(TEXT.en).sort());assert.equal(TEXT.ko['home.noticeTitle'],'AI를 그대로 믿지 마세요.');assert.match(TEXT.ko['home.times'],/07:30·22:00/);assert.ok(!Object.values(TEXT.en).some(v=>/[가-힣]/.test(v)));
});
test('daily bars: the market day, and today only after the close',()=>{
 const kst=Date.parse('2026-12-30T00:00:00+09:00')/1000,ny=Date.parse('2026-12-30T00:00:00-05:00')/1000;
 assert.equal(barDate({time:kst},'005930'),'2026-12-30');assert.equal(barDate({time:ny},'NVDA'),'2026-12-30');assert.equal(barDate({time:Date.UTC(2026,11,30)/1000},'NVDA'),'2026-12-30');
 const bar=[{time:kst,close:1}],n=t=>closedBars(bar,'KOSPI',Date.parse(t)/1000).length;assert.equal(n('2026-12-30T11:00:00+09:00'),0);assert.equal(n('2026-12-30T15:35:00+09:00'),0);assert.equal(n('2026-12-30T15:41:00+09:00'),1);assert.equal(n('2026-12-31T08:00:00+09:00'),1);
});
test('the Home screen on a phone',async t=>{
 let chromium;try{({chromium}=await import('./test-runtime/node_modules/playwright/index.mjs'));}catch{t.skip('playwright is not installed (npm ci in tools/test-runtime)');return;}
 const type={'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png'};
 const browser=await chromium.launch(process.env.PENNY_BROWSER?{executablePath:process.env.PENNY_BROWSER}:process.platform==='win32'?{channel:'msedge'}:{});
 const server=http.createServer(async(q,s)=>{try{const f=path.resolve(root,'.'+decodeURIComponent(new URL(q.url,'http://x').pathname));if(!f.startsWith(root+path.sep))throw 0;const b=await fs.readFile(f);s.setHeader('Content-Type',type[path.extname(f)]||'application/octet-stream');s.end(b);}catch{s.statusCode=404;s.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const real=process.env.PENNY_FEED?JSON.parse(await fs.readFile(process.env.PENNY_FEED,'utf8')):null,shots=process.env.PENNY_SHOTS;
  const openPage=async(feed,{locale='ko-KR',width=390,light=false}={})=>{
   const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,locale});
   await context.addInitScript(({feed,light})=>{
    if(!localStorage.getItem('penny.android.v1'))localStorage.setItem('penny.android.v1',JSON.stringify({symbol:'KRW-BTC',provider:'upbit',name:'비트코인',interval:'15m',theme:light?'light':'dark',watch:[],prefetch:{on:false,level:1,wifi:true}}));if(light)localStorage.setItem('penny.android.style','light');
    window.feed=feed;window.links=[];window.asked=[];const reply=(id,v,e)=>queueMicrotask(()=>window.__nativeResult(id,v,e||null));
    const bars=symbol=>{const out=[],end=Date.UTC(2026,11,30)/1000;let d=end-86400*430,p=120,n=symbol.charCodeAt(0);for(;d<=end;d+=86400){if([0,6].includes(new Date(d*1000).getUTCDay()))continue;p*=1+Math.sin(out.length/9+n)*.012+.0016;out.push({time:d,open:p*.995,high:p*1.012,low:p*.985,close:p,volume:1000+out.length%7*300});}const k=200/out.at(-1).close;return out.map(b=>({...b,open:b.open*k,high:b.high*k,low:b.low*k,close:b.close*k}));};
    window.PennyNative=new Proxy({appVersion:()=>'2.9.0',netType:()=>'wifi',downloadAlive:()=>false,downloadRunning:()=>false,openWeb:u=>window.links.push(u),request:(id,url)=>{if(url.includes('penny-signals')){window.asked.push(url);window.feed?reply(id,window.feed):reply(id,null,'offline');}else reply(id,[]);},
     stockCall:(id,method,args)=>{const a=JSON.parse(args);if(method==='bars')reply(id,{bars:bars(a.symbol),base:'raw',source:'yahoo'});else if(method==='quotes')reply(id,{data:[]});else reply(id,{});}},{get:(o,k)=>k in o?o[k]:k==='then'?undefined:()=>undefined,has:()=>true});
   },{feed,light});
   const page=await context.newPage(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');await page.waitForSelector(feed?'.home-views':'.home-error');return {page,errors,context};
  };
  const {page,errors,context}=await openPage(FEED),text=()=>page.locator('#homeView').innerText();
  assert.equal(await page.evaluate(()=>PennyApp.getState().view),'home');assert.equal(await page.locator('.bottom-nav button').count(),6);
  let s=await text();for(const k of ['home.noticeTitle','home.notice','home.times'])assert.ok(s.includes(TEXT.ko[k]),k);assert.match(s,/판단한 AI: Claude Opus 5\.5/);assert.match(s,/흐름 제목 한글/);assert.match(s,/엔비디아/);
  await page.locator('.home-setup .home-chart').first().scrollIntoViewIfNeeded();await page.waitForSelector('.setup-candles .shape',{state:'attached'});
  assert.equal(await page.evaluate(()=>{const v=document.querySelector('#homeView');return v.scrollWidth<=v.clientWidth;}),true,'no sideways scrolling');
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('#homeView button')].every(b=>b.getBoundingClientRect().height>=43.5)),'every button is large enough to tap');
  await page.locator('.home-flow-more summary').first().tap();await page.locator('.home-source').first().tap();assert.deepEqual(await page.evaluate(()=>links),['https://www.sec.gov/x']);
  // star: tap adds, tap again removes; held = choose the colour
  const star=page.locator('.home-star[data-star=NVDA]').first(),watch=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('penny.android.v1')).watch.map(w=>w.symbol+':'+w.color));
  await star.tap();assert.deepEqual(await watch(),['NVDA:red']);assert.equal(await star.getAttribute('aria-pressed'),'true');await star.tap();assert.deepEqual(await watch(),[]);
  const box=await star.boundingBox();await page.mouse.move(box.x+20,box.y+20);await page.mouse.down();await page.waitForSelector('.home-marks');await page.mouse.up();await page.locator('.home-marks button',{hasText:'파랑'}).click();assert.deepEqual(await watch(),['NVDA:blue']);
  await page.tap('[data-key=view-both]');assert.equal(await page.locator('.home-setup').count(),1);
  await page.tap('[data-key=view-setups]');assert.equal(await page.locator('.home-setup').count(),2);await page.locator('[data-symbol="005930"] .home-setup-tabs button').nth(1).tap();assert.match(await page.locator('[data-symbol="005930"]').innerText(),/근거 rs/);
  await page.tap('[data-key=svcp]');assert.equal(await page.locator('.home-setup').count(),1);
  await page.tap('[data-key=side-true]');s=await text();assert.match(s,/숏 셋업/);assert.match(s,/52주 신저가 이탈/);await page.tap('[data-key=side-false]');
  await page.tap('[data-key=view-setups]');const card=page.locator('[data-symbol=NVDA] .home-setup-open').first();await card.tap();await page.waitForSelector('.home-ask');assert.match(await page.locator('#sheetTitle').innerText(),/차트로 갈까요/);await page.locator('.home-ask-row button').first().tap();assert.equal(await page.evaluate(()=>PennyApp.getState().view),'home','cancel stays');await card.tap();await page.locator('.home-ask-go').tap();await page.waitForFunction(()=>PennyApp.getState().view==='chart');assert.equal(await page.evaluate(()=>PennyApp.getState().symbol+PennyApp.getState().interval),'NVDA1d');
  assert.equal(await page.evaluate(()=>window.__back()),true);assert.equal(await page.evaluate(()=>PennyApp.getState().view),'home');assert.equal(await page.evaluate(()=>window.__back()),false);
  assert.deepEqual([...new Set(await page.evaluate(()=>asked))],['https://penny-signals.dorytossy.workers.dev/feed.json']);
  // start screen setting
  await page.tap('[data-view=settings]');await page.selectOption('#startScreenSetting','last');await page.reload();await page.waitForFunction(()=>window.PennyApp);assert.equal(await page.evaluate(()=>PennyApp.getState().view),'settings');assert.deepEqual(errors,[]);await context.close();
  // English, a narrow phone, light style
  const en=await openPage(FEED,{locale:'en-US',width:360,light:true});s=await en.page.locator('#homeView').innerText();assert.ok(s.includes(TEXT.en['home.notice']));assert.ok(!/[가-힣]/.test(s.replace('한국어','').replaceAll('삼성전자','').replace(/^삼$/gm,'')),'no Korean left: '+(s.match(/.*[가-힣].*/g)||[]).join(' / '));await en.context.close();
  const off=await openPage(null);assert.ok((await off.page.locator('#homeView').innerText()).includes(TEXT.ko['home.offline']));assert.deepEqual(off.errors,[]);await off.context.close();
  if(real&&shots){await fs.mkdir(shots,{recursive:true});for(const [name,opt] of [['ko-dark',{}],['en-light',{locale:'en-US',width:360,light:true}]]){const p=await openPage(real,opt);await p.page.waitForTimeout(1500);await p.page.screenshot({path:path.join(shots,name+'-1.png')});for(const v of ['news','both','setups']){await p.page.tap('[data-key=view-'+v+']');await p.page.evaluate(()=>{document.querySelector('#homeView').scrollTop=document.querySelector('.home-main').offsetTop-10;});await p.page.waitForTimeout(900);await p.page.screenshot({path:path.join(shots,name+'-'+v+'.png')});if(v==='news'){await p.page.evaluate(()=>document.querySelector('.home-setup').scrollIntoView());await p.page.waitForTimeout(900);await p.page.screenshot({path:path.join(shots,name+'-newscard.png')});}}assert.deepEqual(p.errors,[]);await p.context.close();}}
 }finally{await browser.close();server.close();}
});
