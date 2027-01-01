// 2.9.0: watchlist, drawings and alerts kept in step through the member's Penny Chart account (Settings > Account sync), the same
// account and rules as Penny Chart 4.2.0 for PC. The app needs no account; without one nothing here runs. Requests go through
// AccountSync.java, which holds the session (Android Keystore); the password stays in this page and only a proof made from it is sent.
// Never sent: API keys, broker accounts, orders, scripts and indicators that came from a PC. The QR link with a PC is separate.
import * as M from './account-sync-model.mjs';
import * as P from './account-phone.mjs';
import * as ENGINE from './vendor/openalgo-charts.indicators.mjs';
import {hasDrawingTool} from './vendor/openalgo-charts.draw.mjs';
import {hasIndicator} from './vendor/openalgo-charts.mjs';
import {MACRO} from './macro-symbols.mjs';
import {accountCall} from './data.mjs';
import {homeLocale} from './home-text.mjs';
import {startScreen,setStartScreen} from './home.mjs';
import {tr} from './account-text.mjs';

const LIMIT=512*1024,PULL_MS=5*60000,OFF_KEY='penny.account.off.v1';
// drawings before alerts: an alert on a drawing needs its drawing
export const KINDS=['watch','drawings','alerts','indicators','options','layout-phone'];
const LAYOUT=['type','priceScale','interval','theme','color','tradeMarks','tradeMarkStyle','rangeExtremes','sessionView','sessionStyle','drawAlertButton','flowInfo'];
const macro=new Set(MACRO.map(m=>m[0])),isMacro=s=>macro.has(s);
let market=null;const listed=s=>market?.get(s)||''; // KOSPI or KOSDAQ, from the search list; loaded only for a signed-in phone
const engineIds=new Set(Object.values(ENGINE).filter(x=>x&&typeof x==='object'&&typeof x.id==='string').map(x=>x.id)); // the chart engine's own: nothing a PC sent
const canDraw=t=>{try{return hasDrawingTool(t);}catch{return false;}};

export async function proofOf(id,password){
 const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('penny-web-v1:'+id.toLowerCase()),iterations:600000},key,256);
 return btoa(String.fromCharCode(...new Uint8Array(bits))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

/** app: {state(), save(), changed(kind,chart?), drawing(), active(), chartState(), nameOf(symbol), sheet, closeSheet, toast, openWeb, tookIndicators()} */
export function installAccountSync(root,app){
 let acct={signedIn:false},store=null,busy=false,again=false,mode='off',code='',conflicts=[],failures=0,nextTry=0,lastPull=0,soonTimer=0;
 const offList=()=>{try{return new Set(JSON.parse(localStorage.getItem(OFF_KEY)||'[]'));}catch{return new Set();}};
 const say=(m,c='')=>{mode=m;code=c;paint();};
 const persist=()=>store&&accountCall('saveBase',store).catch(()=>{});
 const blank=uid=>({v:1,uid,device:crypto.randomUUID().slice(0,8),turn:0,seq:0,rev:{},base:{},far:{},local:{},links:{},own:{},known:{}});

 // The page's storage and the merge record are two files. If the page's one is older (cleared, restored, or not yet written when the
 // phone was switched off), what it lacks was not deleted by the user: the record is dropped and both sides are joined afresh.
 function openStoreWith(saved){
  const ok=saved?.v===1&&saved.uid===acct.uid,mark=app.state().accountMark;
  store=ok&&mark?.device===saved.device&&mark.turn>=saved.turn?saved:blank(acct.uid);
  for(const k of ['rev','base','far','local','links','own','known'])store[k]||={};
  stamp();
 }
 const openStore=async()=>{market??=await import('./symbols.mjs').then(m=>new Map(m.KR.map(x=>[x[0],x[2]]))).catch(()=>null);openStoreWith(await accountCall('base').catch(()=>null));};
 function stamp(){app.state().accountMark={device:store.device,turn:++store.turn};app.save();}

 // ---------- the kinds ----------
 const deviceName=()=>'Phone-'+store.device.slice(0,4).toUpperCase();
 function ownCopy(name,make){const o=store.own[name];if(o&&Date.now()-o.checked<600000)return o.v;const body=make();if(!body)return o?.v||null;const at=o&&M.canon(o.v.body)===M.canon(body)?o.v.at:Date.now();store.own[name]={checked:Date.now(),v:{device:deviceName(),at,body}};return store.own[name].v;}
 const makers={
  indicators:()=>{const s=app.chartState();if(!s)return null;const list=(s.indicators||[]).filter(i=>engineIds.has(i.indicatorId));return list.length?JSON.parse(JSON.stringify({version:s.version,indicators:list,panes:s.panes,primaryPane:s.primaryPane})):null;},
  'layout-phone':()=>({...Object.fromEntries(LAYOUT.filter(k=>app.state()[k]!==undefined).map(k=>[k,app.state()[k]])),startScreen:startScreen()})
 };
 function collect(kind,far){
  const entries=store.local[kind]||{},links=store.links[kind],s=app.state();
  if(kind==='watch')return P.watchRead(entries,links,s,{isMacro,far});
  if(kind==='drawings')return P.drawingsRead(entries,links,s.phoneDrawings,{isMacro,listed,far});
  if(kind==='alerts')return P.alertsRead(entries,links,s,{isMacro,listed,far});
  if(kind==='options')return P.optionsRead(entries,links,s,localStorage);
  const own=ownCopy(kind,makers[kind]);return own?{...entries,['_dev|'+store.device]:own}:{...entries}; // everything else in it belongs to the PCs
 }
 function apply(kind,e){
  const s=app.state();store.local[kind]=e;
  if(kind==='watch'){const r=P.watchWrite(e,s);store.links.watch=r.links;if(M.canon([s.watch,s.bookmarkGroups||{}])!==M.canon([r.watch,r.bookmarkGroups])){s.watch=r.watch;s.bookmarkGroups=r.bookmarkGroups;app.save();app.changed('watch');}}
  if(kind==='drawings'){const r=P.drawingsWrite(e,s.phoneDrawings,canDraw),was=s.phoneDrawings||{};store.links.drawings=r.links;for(const l of Object.values(r.links))store.known[l.id]=1;
   const known=Object.keys(store.known);if(known.length>4000)for(const k of known.slice(0,known.length-4000))delete store.known[k];
   const charts=[...new Set([...Object.keys(was),...Object.keys(r.phoneDrawings)])].filter(k=>M.canon(was[k]||[])!==M.canon(r.phoneDrawings[k]||[]));
   if(charts.length){s.phoneDrawings=r.phoneDrawings;app.save();app.changed('drawings',charts);}}
  if(kind==='options'){const r=P.optionsWrite(e,s,localStorage);store.links.options=r.links;if(r.changed){app.save();app.changed('options');}}
  if(kind==='alerts'){const r=P.alertsWrite(e,store.links.alerts,s,{nameOf:app.nameOf});store.links.alerts=r.links;if(M.canon([s.alerts,s.drawAlerts])!==M.canon([r.alerts,r.drawAlerts])){s.alerts=r.alerts;s.drawAlerts=r.drawAlerts;app.save();app.changed('alerts');}}
 }

 // ---------- one round ----------
 async function sync(){
  if(!acct.signedIn||!store||busy){again=busy;return;}
  busy=true;say('busy');const mine=store;
  try{
   let tries=0,rest;
   do{
    rest=[];const got=await accountCall('pull',{since:store.seq});
    if(store!==mine||got.uid!==store.uid)throw Error('server');
    const off=offList(),send={},ready={},found=[],big=[];
    for(const kind of KINDS){
     const item=got.items[kind],far=item?item.data?.e||{}:store.far[kind]||store.base[kind]||{};
     if(item)store.rev[kind]=item.rev;
     // switched off, or a drawing is being made right now: remember what came, join it later
     if(off.has(kind)||app.drawing()&&(kind==='drawings'||kind==='alerts')){if(item)store.far[kind]=far;continue;}
     try{
      const m=M.merge(kind,store.base[kind]||null,collect(kind,far),far);apply(kind,m.local);
      for(const c of m.conflicts)found.push({kind,...c});
      const keep=()=>{store.base[kind]=m.base;if(m.conflicts.length)store.far[kind]=m.remote;else delete store.far[kind];};
      if(M.sameMap(kind,m.remote,far)){keep();continue;}
      const data={v:1,e:m.remote};
      if(new TextEncoder().encode(JSON.stringify(data)).length>LIMIT||P.hasSecretKeys(data)){if(item)store.far[kind]=far;big.push(kind);continue;}
      send[kind]={base:store.rev[kind]||0,data};ready[kind]=keep;
     }catch(e){console.warn('account sync',kind,e?.message);if(item)store.far[kind]=far;big.push(kind);}
    }
    let seq=got.rev;
    if(Object.keys(send).length){
     const r=await accountCall('push',send);if(store!==mine)throw Error('server');
     const revs=Object.entries(r.saved);for(const [kind,rev] of revs){store.rev[kind]=rev;ready[kind]();}
     // nobody wrote in between: our own rows need not come back
     if(!r.stale.length&&revs.length&&Math.max(...revs.map(x=>x[1]))===got.rev+revs.length)seq=got.rev+revs.length;
     rest=r.stale;
    }
    if(!rest.length)store.seq=seq;
    conflicts=found;store.big=big;
   }while(rest.length&&++tries<4);
   store.at=Date.now();lastPull=Date.now();failures=0;stamp();await persist();
   if(store!==mine)return;say(store.big.length?'big':conflicts.length?'ask':'ok');
  }catch(e){
   if(store===mine){failures++;nextTry=Date.now()+Math.min(30,2**failures)*60000;stamp();void persist();}
   if(e.message==='not_signed_in'){acct=await accountCall('status').catch(()=>acct);say('out',e.message);}else if(acct.signedIn)say('error',e.message);
  }finally{busy=false;if(again){again=false;soon();}}
 }
 const soon=()=>{clearTimeout(soonTimer);soonTimer=setTimeout(()=>void sync(),3000);};
 function check(){ // did something change on this phone?
  if(!acct.signedIn||!store||busy||!app.active()||Date.now()<nextTry)return;
  if(Date.now()-lastPull>PULL_MS){void sync();return;}
  const off=offList();
  for(const kind of KINDS){
   if(off.has(kind)||store.big?.includes(kind)||app.drawing()&&(kind==='drawings'||kind==='alerts'))continue;
   const asked=new Set(conflicts.filter(c=>c.kind===kind).map(c=>c.key)),cut=m=>Object.fromEntries(Object.entries(m).filter(([k])=>!asked.has(k)));
   let l;try{l=collect(kind,store.far[kind]||{});}catch{continue;}
   if(!M.sameMap(kind,cut(l),cut(store.base[kind]||{}))){soon();return;}
  }
 }

 // ---------- sign in / out ----------
 async function login(id,password){
  if(!/^[A-Za-z]{4,20}$/.test(id))throw Error('invalid_id');const n=[...password].length;if(n<8||n>128)throw Error('bad_credentials');
  acct=await accountCall('login',{id,proof:await proofOf(id,password)});await openStore();nextTry=0;paint();await sync();return acct;
 }
 async function logout(){const last=store;acct=await accountCall('logout');conflicts=[];if(last)await accountCall('saveBase',last).catch(()=>{});store=null;say('off');}
 async function settle(picks){for(const {kind,key,pick} of picks){const c=conflicts.find(x=>x.kind===kind&&x.key===key);if(c)store.base[kind]=M.settle(store.base[kind],c,pick);}conflicts=[];await sync();}
 // another device's indicators or screen settings, on request only
 const devices=name=>Object.entries(store?.local[name]||{}).filter(([k,v])=>k.startsWith('_dev|')&&k!=='_dev|'+store.device&&v?.body).map(([,v])=>v).sort((a,b)=>b.at-a.at);
 function take(name,device){
  const d=devices(name).find(x=>x.device===device),s=app.state();if(!d)return;
  if(name==='indicators'){
   const list=(d.body.indicators||[]).filter(i=>engineIds.has(i.indicatorId)&&hasIndicator(i.indicatorId)).map(i=>({id:i.indicatorId,settings:structuredClone(i.settings||{})})).slice(0,8);
   if(!list.length)return app.toast(tr('noIndicators'));if(!confirm(tr('takeAsk',{p0:device})))return;
   s.indicatorSettings=list;s.indOwnTouched=true;app.save();app.tookIndicators();app.toast(tr('tookIndicators'));return;
  }
  if(!confirm(tr('takeLayoutAsk',{p0:device})))return;
  for(const k of LAYOUT)if(['string','boolean'].includes(typeof d.body[k]))s[k]=d.body[k];
  if(['home','chart','last'].includes(d.body.startScreen))setStartScreen(d.body.startScreen);
  app.save();location.reload(); // the start-up code checks every one of these values
 }

 // ---------- Settings > Account sync ----------
 const el=(tag,props,...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids.flat().filter(k=>k!=null&&k!==false));return n;};
 const when=t=>new Date(t).toLocaleString(homeLocale(),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
 const errorText=c=>{const k='err.'+c,v=tr(k);return v===k?tr('err.server'):v;};
 const kindName=k=>tr('kind.'+k);
 let shown='',note='';const msg=el('p',{className:'small muted',id:'acctMsg'});msg.setAttribute('role','status');
 const tell=v=>{note=v;msg.textContent=v;msg.hidden=!v;};tell('');
 function line(){
  const at=store?.at?when(store.at):'';
  if(!acct.signedIn)return mode==='out'?['warn',errorText('not_signed_in')]:['off',tr('off')];
  if(mode==='error')return ['warn',errorText(code)+(at?' · '+tr('last',{p0:at}):'')];
  if(mode==='busy')return ['busy',tr('busy')];
  if(conflicts.length)return ['warn',tr('ask',{p0:conflicts.length})];
  if(store?.big?.length)return ['warn',tr('big',{p0:store.big.map(kindName).join(', ')})];
  return at?['ok',tr('ok',{p0:at})]:['busy',tr('busy')];
 }
 const box=el('div',{className:'syncbox off',id:'acctStatus'},el('i',{className:'sdot'}),el('span',{id:'acctText'})),head=el('h2'),body=el('div',{id:'acctBody'});root.append(head,box,body,msg);
 function signedOut(){
  const id=el('input',{type:'text',id:'acctId',autocomplete:'username',autocapitalize:'none',spellcheck:false,maxLength:20,value:acct.id||''}),pw=el('input',{type:'password',id:'acctPw',autocomplete:'current-password',maxLength:128}),go=el('button',{type:'submit',id:'acctGo',className:'primary wide',textContent:tr('login')});
  const form=el('form',{id:'acctForm'},el('label',{className:'field'},el('span',{textContent:tr('id')}),id),el('label',{className:'field'},el('span',{textContent:tr('pw')}),pw),el('div',{className:'acct-row'},go));
  form.onsubmit=async e=>{e.preventDefault();if(go.disabled)return;go.disabled=true;tell(tr('logging'));try{const s=await login(id.value.trim(),pw.value);tell(s.termsNeeded?tr('terms'):'');}catch(x){tell(errorText(x.message));}finally{pw.value='';go.disabled=false;}};
  body.replaceChildren(el('p',{className:'small muted',textContent:tr('hint')}),form,el('p',{className:'small muted',textContent:tr('privacy')}));
 }
 function signedIn(){
  const off=offList(),kinds=KINDS.map(k=>{const c=el('input',{type:'checkbox',className:'switch',checked:!off.has(k),value:k});c.onchange=()=>{const o=offList();c.checked?o.delete(k):o.add(k);localStorage.setItem(OFF_KEY,JSON.stringify([...o]));soon();};return el('label',{className:'setting-row'},kindName(k),c);});
  const give=(name,label)=>{const d=devices(name);if(!d.length)return null;const pick=el('select',{},d.map(x=>el('option',{value:x.device,textContent:x.device+' · '+when(x.at)})));pick.setAttribute('aria-label',label);return el('div',{className:'acct-take'},el('span',{textContent:label}),pick,el('button',{type:'button',className:'secondary',textContent:tr('take'),onclick:()=>take(name,pick.value)}));};
  body.replaceChildren(el('div',{className:'acct-row'},el('button',{type:'button',id:'acctNow',className:'primary wide',textContent:tr('now'),onclick:()=>void sync()}),el('button',{type:'button',id:'acctOut',className:'secondary wide',textContent:tr('logout'),onclick:async()=>{try{await logout();tell(tr('loggedOut'));}catch(e){tell(errorText(e.message));}}})),
   ...(conflicts.length?[el('button',{type:'button',id:'acctAsk',className:'primary wide',textContent:tr('askOpen'),onclick:ask})]:[]),el('h3',{textContent:tr('kinds')}),...kinds,...[give('indicators',tr('fromIndicators')),give('layout-phone',tr('fromLayout'))].filter(Boolean),el('p',{className:'small muted',textContent:tr('privacy')}));
 }
 function paint(){
  const [cls,t]=line();box.className='syncbox '+cls;box.querySelector('span').textContent=(acct.signedIn?acct.id+' · ':'')+t;head.textContent=tr('title');
  // rebuilt only when its parts change, so typing and open lists are left alone
  const sig=JSON.stringify([homeLocale(),acct.signedIn,acct.id,conflicts.length,acct.signedIn&&['indicators','layout-phone'].map(n=>devices(n).map(d=>[d.device,d.at]))]);if(sig===shown)return;shown=sig;acct.signedIn?signedIn():signedOut();
 }
 // what a colliding item is called, and one side of it in words
 const itemName=c=>{const v=c.mine||c.theirs;if(c.kind==='options')return tr('opt.'+({style:'style','desktop.chart.tradeMarks.v1':'marks','desktop.chart.tradeMarks.style.v1':'marks','desktop.chart.rangeExtremes.v1':'range','desktop.drawAlerts.button.v2':'bell','penny.ui.startScreen.v1':'start','desk.setupConfig.v1':'setup'}[c.key]||'compass'));if(c.kind==='watch')return c.key.startsWith('i|')?v?.symbol||c.key:tr('group',{p0:c.key.slice(2)});return c.key.replace(/^c\|/,'').split('|')[0].split(':').pop();};
 const num=n=>typeof n==='number'?n.toLocaleString(homeLocale(),{maximumSignificantDigits:8}):n;
 function sideText(c,v){
  if(v===undefined)return tr('none');if(c.kind==='options'&&(v==='1'||v==='0'))return tr(v==='1'?'on':'offValue');if(typeof v!=='object')return c.kind==='options'&&c.key==='style'?tr('opt.'+v):String(v);if(c.kind==='options')return tr('opt.own');
  if(c.kind==='watch')return [v.name,v.label].filter(Boolean).join(' · ');
  if(c.kind==='drawings')return [v.tool,v.text?.value,...(v.points||[]).slice(0,2).map(p=>num(p.price))].filter(x=>x!=null&&x!=='').join(' · ');
  if(c.kind==='alerts')return [v.title,num(v.source?.price),v.interval].filter(x=>x!=null&&x!=='').join(' · ');
  return JSON.stringify(v).slice(0,160);
 }
 // a new collision opens the chooser by itself, once: after "later" it waits behind the button until something else collides
 const asked=new Set(),mark=c=>[c.kind,c.key,M.canon(c.mine??null),M.canon(c.theirs??null)].join('|');
 function popup(){if(!conflicts.some(c=>!asked.has(mark(c)))||busy||!app.active()||app.drawing()||document.querySelector('dialog[open]'))return;ask();}
 function ask(){
  const list=conflicts;if(!list.length)return;for(const c of list)asked.add(mark(c));
  app.sheet(tr('askTitle'),'<div class="acct-ask"></div>',host=>{
   const picks=list.map(c=>({kind:c.kind,key:c.key,pick:null})),rows=el('div',{className:'acct-ask-list'}),save=el('button',{type:'button',id:'acctSave',className:'primary wide',textContent:tr('save'),disabled:true,onclick:()=>{app.closeSheet();void settle(picks);}});
   list.forEach((c,i)=>{const side=(name,v,title)=>{const r=el('input',{type:'radio',name:'acct-pick-'+i,value:name});r.onchange=()=>{picks[i].pick=name;save.disabled=picks.some(p=>!p.pick);};return el('label',{},r,el('span',{},el('b',{textContent:title}),el('small',{textContent:sideText(c,v)})));};
    rows.append(el('div',{className:'acct-ask-item'},el('strong',{textContent:kindName(c.kind)+' · '+itemName(c)}),side('mine',c.mine,tr('mine')),side('theirs',c.theirs,tr('theirs'))));});
   const all=name=>()=>{for(const r of rows.querySelectorAll('input[value='+name+']')){r.checked=true;r.onchange();}};
   host.querySelector('.acct-ask').append(el('p',{className:'small muted',textContent:tr('askHint')}),el('div',{className:'acct-row'},el('button',{type:'button',className:'secondary wide',textContent:tr('allMine'),onclick:all('mine')}),el('button',{type:'button',className:'secondary wide',textContent:tr('allTheirs'),onclick:all('theirs')})),rows,
    el('div',{className:'acct-row'},el('button',{type:'button',className:'secondary wide',textContent:tr('later'),onclick:()=>app.closeSheet()}),save));
  });
 }

 // ---------- start ----------
 paint();
 void accountCall('status').then(async s=>{acct=s;if(s.signedIn){await openStore();setTimeout(()=>void sync(),4000);}paint();}).catch(()=>{});
 setInterval(()=>{check();popup();},5000);
 return {paint,sync,login,logout,settle,take,devices,
  resumed:()=>{if(acct.signedIn&&Date.now()-lastPull>60000&&Date.now()>nextTry)void sync();},
  // the QR link brings the PC's drawings as a locked copy: one that the account keeps in step is not drawn a second time
  covers:(chart,d)=>!!(acct.signedIn&&store&&!offList().has('drawings')&&store.known[chart+'|'+M.drawingKey(d)]),
  status:()=>({acct,mode,code,conflicts,note,at:store?.at||0,big:store?.big||[],store})};
}
