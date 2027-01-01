// Account sync: the PC's merge rules on the phone's own lists (assets/account-phone.mjs). Two devices and an account, no network.
import test from 'node:test';import assert from 'node:assert/strict';
import * as M from '../app/src/main/assets/account-sync-model.mjs';
import * as P from '../app/src/main/assets/account-phone.mjs';
import {TEXT} from '../app/src/main/assets/account-text.mjs';
import {checkAlert} from '../app/src/main/assets/core.mjs';

const isMacro=s=>s==='VIX';
class Phone{
 constructor(state={}){this.s={watch:[],alerts:[],drawAlerts:[],phoneDrawings:{},...state};this.local={};this.links={};this.base={};}
 read(kind,far){const e=this.local[kind]||{},l=this.links[kind],o={isMacro,far};return kind==='watch'?P.watchRead(e,l,this.s,o):kind==='drawings'?P.drawingsRead(e,l,this.s.phoneDrawings,o):P.alertsRead(e,l,this.s,o);}
 sync(kind,account){
  const far=account[kind]||{},m=M.merge(kind,this.base[kind]||null,this.read(kind,far),far);this.local[kind]=m.local;
  if(kind==='watch'){const r=P.watchWrite(m.local,this.s);Object.assign(this.s,{watch:r.watch,bookmarkGroups:r.bookmarkGroups});this.links.watch=r.links;}
  if(kind==='drawings'){const r=P.drawingsWrite(m.local,this.s.phoneDrawings,t=>t!=='pc-only');this.s.phoneDrawings=r.phoneDrawings;this.links.drawings=r.links;}
  if(kind==='alerts'){let n=0;const r=P.alertsWrite(m.local,this.links.alerts,this.s,{newId:()=>'new'+(++n)+Math.random()});Object.assign(this.s,{alerts:r.alerts,drawAlerts:r.drawAlerts});this.links.alerts=r.links;}
  account[kind]=structuredClone(m.remote);this.base[kind]=m.base;return m.conflicts;
 }
 quiet(kind,account){assert.ok(M.sameMap(kind,this.read(kind,account[kind]),account[kind]),kind+' settles: nothing left to send');}
}
const pcItem=(symbol,color,market='US',name=symbol+' Inc')=>({symbol,name,label:symbol.slice(0,4),color,market});
const pcWatch=(items,names={})=>M.watchMap({items,names,groupOrder:['blue','red'],removedGroups:[]});
const w=(symbol,color,provider='pc',name=symbol)=>({symbol,name,provider,tags:[],color});

test('watchlist: joined, the PC order and groups kept, one row for a symbol in two groups',()=>{
 const acc={watch:pcWatch([pcItem('NVDA','blue'),pcItem('NVDA','red'),pcItem('VIX','macro','MACRO'),pcItem('KRW-BTC','crypto','CRYPTO')],{red:'mine',blue:'blue'})};
 const p=new Phone({watch:[w('NVDA','green','pc','my name'),w('005930','red'),{symbol:'file',name:'file',provider:'csv',tags:[]}]});
 assert.deepEqual(p.sync('watch',acc),[]);p.quiet('watch',acc);
 assert.deepEqual(p.s.watch.map(x=>x.provider+':'+x.symbol+':'+x.color),['pc:NVDA:blue','pc:VIX:macro','upbit:KRW-BTC:crypto','pc:005930:red','csv:file:undefined']);
 assert.deepEqual(p.s.bookmarkGroups.names,{red:'mine'});assert.deepEqual(p.s.bookmarkGroups.groupOrder,['blue','red']);
 const pc=M.mapWatch(acc.watch,{});assert.deepEqual(pc.items.map(i=>i.symbol+':'+i.color+':'+i.market),['NVDA:blue:US','NVDA:red:US','VIX:macro:MACRO','KRW-BTC:crypto:CRYPTO','005930:red:undefined']);
});
test('a stock added on the phone is the same item the PC would have made',()=>{
 const acc={},p=new Phone();p.s.watch=[w('TSLA','red'),w('005930','red','pc','삼성전자'),w('KRW-BTC','red','upbit')];p.sync('watch',acc);
 assert.deepEqual(Object.keys(acc.watch).filter(k=>k.startsWith('i|')),['i||TSLA|red','i||005930|red','i|CRYPTO|KRW-BTC|red']);assert.equal(acc.watch['i||005930|red'].label,'삼성전자');
});
test('watchlist: rename, move and delete on the phone; add and delete on the PC',()=>{
 const acc={watch:pcWatch([pcItem('NVDA','blue'),pcItem('AAPL','red'),pcItem('MSFT','red')])},p=new Phone();p.sync('watch',acc);
 p.s.watch.find(x=>x.symbol==='NVDA').color='red';p.s.watch.find(x=>x.symbol==='AAPL').name='사과';p.s.watch=p.s.watch.filter(x=>x.symbol!=='MSFT');p.s.watch.push(w('TSLA','red'));
 p.sync('watch',acc);p.quiet('watch',acc);assert.deepEqual(M.mapWatch(acc.watch,{}).items.map(i=>[i.symbol,i.color,i.name]),[['NVDA','red','NVDA Inc'],['AAPL','red','사과'],['TSLA','red','TSLA']]);
 delete acc.watch['i|US|AAPL|red'];acc.watch['i|US|AMD|red']=pcItem('AMD','red');p.sync('watch',acc);assert.deepEqual(p.s.watch.map(x=>x.symbol).sort(),['AMD','NVDA','TSLA']);
});
test('both renamed the same stock: nothing is lost until one is picked',()=>{
 const acc={watch:pcWatch([pcItem('NVDA','red')])},p=new Phone();p.sync('watch',acc);
 p.s.watch[0].name='phone';acc.watch['i|US|NVDA|red']=pcItem('NVDA','red','US','pc');
 let c=p.sync('watch',acc);assert.equal(c.length,1);assert.equal(p.s.watch[0].name,'phone');assert.equal(acc.watch['i|US|NVDA|red'].name,'pc');
 for(const [pick,name] of [['theirs','pc']]){p.base.watch=M.settle(p.base.watch,c[0],pick);assert.deepEqual(p.sync('watch',acc),[]);assert.equal(p.s.watch[0].name,name);}
 p.s.watch[0].name='phone2';acc.watch['i|US|NVDA|red']=pcItem('NVDA','red','US','pc2');c=p.sync('watch',acc);p.base.watch=M.settle(p.base.watch,c[0],'mine');p.sync('watch',acc);assert.equal(acc.watch['i|US|NVDA|red'].name,'phone2');
});

const line=(price,extra={})=>({tool:'trend-line',points:[{time:1,price},{time:2,price:price+1}],style:{color:'#fff'},zIndex:0,paneIndex:0,...extra});
test('drawings: the PC exchange name is reused, hidden or unknown ones stay in the account',()=>{
 const acc={drawings:{'KOSPI:005930|100-d1':line(10,{locked:true}),'US:NVDA|200-d1':line(5),'US:NVDA|300-d2':line(6,{visible:false}),'US:NVDA|400-d3':{...line(7),tool:'pc-only'}}};
 const p=new Phone({phoneDrawings:{'pc:005930':[{...line(20),id:'d1',createdAt:900}],'demo:X':[{...line(1),id:'d1',createdAt:5}]}});p.sync('drawings',acc);p.quiet('drawings',acc);
 assert.ok(acc.drawings['KOSPI:005930|900-d1']);assert.equal(Object.keys(acc.drawings).length,5);
 assert.deepEqual(p.s.phoneDrawings['pc:NVDA'].map(d=>[d.id,d.createdAt]),[['s200-d1',200]]);assert.equal(p.s.phoneDrawings['pc:005930'].length,2);assert.equal(p.s.phoneDrawings['demo:X'].length,1);
 const got=p.s.phoneDrawings['pc:005930'].find(d=>d.id==='s100-d1');got.points[0].price=11;p.s.phoneDrawings['pc:NVDA']=[];p.sync('drawings',acc);p.quiet('drawings',acc);
 assert.equal(acc.drawings['KOSPI:005930|100-d1'].points[0].price,11);assert.equal(acc.drawings['KOSPI:005930|100-d1'].locked,true);assert.deepEqual(Object.keys(acc.drawings).filter(k=>/NVDA/.test(k)),['US:NVDA|300-d2','US:NVDA|400-d3']);
 delete acc.drawings['KOSPI:005930|900-d1'];p.sync('drawings',acc);assert.deepEqual(p.s.phoneDrawings['pc:005930'].map(d=>d.id),['s100-d1']);
});
const pcAlert=(inst,interval,condition,source,extra={})=>['c|'+inst+'|'+interval+'|'+condition+'|'+M.canon(source),{source,condition,policy:'onBarClose',repeat:'once',title:'t',cooldownSeconds:0,interval,...extra}];
test('alerts: price and drawing alerts both ways; what the phone has no words for is left alone',()=>{
 const acc={drawings:{'US:NVDA|200-d1':line(5)},alerts:Object.fromEntries([pcAlert('US:NVDA','1h','crossing',{kind:'price',price:100}),pcAlert('US:NVDA','1d','greaterThan',{kind:'price',price:120}),pcAlert('US:NVDA','1d','enteringRange',{kind:'price',price:1,upperPrice:2}),pcAlert('US:NVDA','1d','crossingUp',{kind:'drawing',drawingId:'200-d1',level:'line'}),pcAlert('US:NVDA','1d','crossing',{kind:'drawing',drawingId:'200-d1',level:'fib'}),['b|x',true],['signals','all']])};
 const p=new Phone({alerts:[{id:'own',symbol:'AAPL',provider:'pc',name:'Apple',price:50,direction:'below',enabled:true},{id:'rang',symbol:'AAPL',provider:'pc',name:'Apple',price:51,direction:'below',enabled:false}],drawAlerts:[{id:'bb',symbol:'NVDA',provider:'pc',ref:'bb:20:2',kind:'bb',level:'upper',condition:'up',interval:'1d',points:[],enabled:true}]});
 p.sync('drawings',acc);p.sync('alerts',acc);p.quiet('alerts',acc);
 assert.deepEqual(p.s.alerts.map(a=>[a.symbol,a.price,a.cross?'cross':a.direction,a.enabled]),[['NVDA',100,'cross',true],['NVDA',120,'above',true],['AAPL',50,'below',true],['AAPL',51,'below',false]]);
 assert.deepEqual(p.s.drawAlerts.map(a=>[a.kind,a.ref,a.condition]),[['line','s200-d1','up'],['bb','bb:20:2','up']]);assert.equal(Object.keys(acc.alerts).length,8);
 const mine=Object.entries(acc.alerts).find(([k])=>/AAPL/.test(k));assert.equal(mine[0],'c|US:AAPL|1d|crossingDown|{"kind":"price","price":50}');assert.equal(mine[1].policy,'onTouch');
 // ringing here switches it off here only; moving and deleting reach the account
 p.s.alerts[0].enabled=false;p.quiet('alerts',acc);p.s.alerts[1].price=130;p.s.alerts=p.s.alerts.filter(a=>a.id!=='own');p.sync('alerts',acc);p.quiet('alerts',acc);
 const keys=Object.keys(acc.alerts);assert.ok(!keys.some(k=>/AAPL/.test(k)));assert.ok(keys.some(k=>/greaterThan.*130/.test(k)));assert.ok(!keys.some(k=>/"price":120/.test(k)));assert.ok(acc.alerts['b|x']&&acc.alerts.signals);
 // the PC deletes one that already rang here
 delete acc.alerts[keys.find(k=>/\|1h\|/.test(k))];p.sync('alerts',acc);assert.ok(!p.s.alerts.some(a=>a.price===100));assert.ok(p.s.alerts.some(a=>a.id==='rang'));
});
test('an alert from the PC that rings from either side',()=>{const a={enabled:true,cross:true,direction:'above',price:10};assert.ok(checkAlert(a,9,11)&&checkAlert(a,11,9));assert.ok(!checkAlert({...a,cross:undefined},11,9));});
test('two phones and an account end up the same',()=>{
 const acc={},a=new Phone({watch:[w('NVDA','red')]}),b=new Phone({watch:[w('AAPL','red')]});a.sync('watch',acc);b.sync('watch',acc);a.sync('watch',acc);assert.deepEqual(a.s.watch,b.s.watch);
 a.s.watch=[];a.sync('watch',acc);b.sync('watch',acc);assert.deepEqual(b.s.watch,[]);
});
test('keys with secret-looking names are never sent; both languages have the same words',()=>{assert.ok(P.hasSecretKeys({a:[{apiKey:1}]}));assert.ok(!P.hasSecretKeys({a:[{key:1}]}));assert.deepEqual(Object.keys(TEXT.ko).sort(),Object.keys(TEXT.en).sort());assert.ok(!Object.values(TEXT.en).some(v=>/[가-힣]/.test(v)));});
test('a drawing on a Korean stock goes under the market name a PC uses, unless the account already has another',()=>{
 const listed=x=>x==='247540'?'KOSDAQ':'KOSPI',mine=c=>({[c]:[{id:'d1',createdAt:5,tool:'horizontal-line',points:[{time:1,price:1}]}]});
 assert.deepEqual(Object.keys(P.drawingsRead({},{},mine('pc:247540'),{listed})),['KOSDAQ:247540|5-d1']);
 const pc={'KRX:005930|1-d9':{tool:'horizontal-line',points:[{time:1,price:2}]}};
 assert.ok(P.drawingsRead(pc,{},mine('pc:005930'),{listed,far:pc})['KRX:005930|5-d1']);
 const both={...pc,'KOSPI:005930|2-d9':pc['KRX:005930|1-d9']};assert.ok(P.drawingsRead(both,{},mine('pc:005930'),{listed,far:both})['KOSPI:005930|5-d1']);
});
const store=(o={})=>{const m=new Map(Object.entries(o));return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v))};};
class Opt{constructor(s={},st={}){this.s={theme:'dark',tradeMarks:true,tradeMarkStyle:'letters',...s};this.st=store(st);}
 read(){return P.optionsRead(this.local||{},this.links,this.s,this.st);}
 sync(acc){const m=M.merge('options',this.base||null,this.read(),acc.options||{});this.local=m.local;this.links=P.optionsWrite(m.local,this.s,this.st).links;acc.options=structuredClone(m.remote);this.base=m.base;return m.conflicts;}}
test('options: an untouched phone takes the account theme and sends nothing of its own; unknown ones stay',()=>{
 const acc={},a=new Opt();a.sync(acc);assert.deepEqual(acc.options,{});
 acc.options={style:'light','desktop.chart.tradeMarks.style.v1':'small','desktop.chart.rangeExtremes.v1':'0','desktop.judge.view':{a:1},'desk.setupConfig.v1':{ma:50}};
 const want=structuredClone(acc.options);assert.deepEqual(a.sync(acc),[]);assert.deepEqual(acc.options,want);assert.equal(a.s.theme,'light');assert.equal(a.s.rangeExtremes,false);assert.equal(a.s.tradeMarkStyle,'letters');assert.equal(a.st.getItem('desk.setupConfig.v1'),'{"ma":50}');
 a.sync(acc);assert.deepEqual(acc.options,want);
 a.s.theme='dark';a.s.tradeMarkStyle='arrows';a.sync(acc);assert.deepEqual(acc.options,{...want,style:'dark','desktop.chart.tradeMarks.style.v1':'arrows'});
});
test('options: both changed asks',()=>{const acc={options:{style:'light'}},a=new Opt({theme:'dark'}),b=new Opt();a.sync(acc);b.sync(acc);a.st.setItem('penny.ui.startScreen.v1','chart');b.st.setItem('penny.ui.startScreen.v1','last');a.sync(acc);assert.equal(b.sync(acc).length,1);});
