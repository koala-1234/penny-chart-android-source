import test from 'node:test';
import assert from 'node:assert/strict';
import {tickerOf,initialOf,sparkCloses,sparkSvg,logoSpec,dataUriToBlobUrl} from '../app/src/main/assets/watch-row.mjs';

test('ticker: exchange prefixes and quote suffixes are dropped, stocks keep theirs',()=>{
 assert.equal(tickerOf({provider:'upbit',symbol:'KRW-BTC'}),'BTC');
 assert.equal(tickerOf({provider:'binance',symbol:'ETHUSDT'}),'ETH');
 assert.equal(tickerOf({provider:'pc',symbol:'BTC-USD'}),'BTC');
 assert.equal(tickerOf({provider:'pc',symbol:'NVDA'}),'NVDA');
 assert.equal(tickerOf({provider:'pc',symbol:'005930'}),'005930');
 assert.equal(tickerOf(null),'');
});

test('icon letter: first letter of the ticker; the name for numeric Korean codes',()=>{
 assert.equal(initialOf({provider:'pc',symbol:'nvda',name:'NVIDIA'}),'N');
 assert.equal(initialOf({provider:'upbit',symbol:'KRW-XRP',name:'리플'}),'X');
 assert.equal(initialOf({provider:'pc',symbol:'005930',name:'삼성전자'}),'삼');
 assert.equal(initialOf({provider:'pc',symbol:'005930'}),'0');
 assert.equal(initialOf({}),'?');
});

test('small chart data: needs 8 candles, keeps the last 30, ignores broken values',()=>{
 const mk=n=>Array.from({length:n},(_,i)=>({close:100+i}));
 assert.equal(sparkCloses(mk(7)),null);assert.equal(sparkCloses(null),null);assert.equal(sparkCloses([]),null);
 assert.equal(sparkCloses(mk(8)).length,8);
 const c=sparkCloses(mk(100));assert.equal(c.length,30);assert.equal(c.at(-1),199);
 assert.equal(sparkCloses([...mk(7),{close:'x'}]),null,'7 usable candles are not enough');
});

test('small chart: points stay inside the box, colour follows the move, live price is the last point',()=>{
 const up=sparkSvg([1,2,3,4,5,6,7,8]);
 assert.match(up,/^<svg class="spark up"/);
 const pts=up.match(/points="([^"]+)"/)[1].split(' ').map(p=>p.split(',').map(Number));
 assert.equal(pts.length,8);for(const [x,y] of pts){assert.ok(x>=2&&x<=62,'x '+x);assert.ok(y>=2&&y<=24,'y '+y);}
 assert.ok(pts[0][1]>pts.at(-1)[1],'rising line: the last point is higher (smaller y)');
 const down=sparkSvg([8,7,6,5,4,3,2,1]);assert.match(down,/class="spark down"/);
 const withLive=sparkSvg([1,2,3,4,5,6,7,8],0.5);assert.match(withLive,/class="spark down"/,'the live price (0.5) ends below the first close');
 assert.equal(withLive.match(/points="([^"]+)"/)[1].split(' ').length,9);
});

test('small chart: flat data and too little data',()=>{
 assert.match(sparkSvg([5,5,5,5,5,5,5,5]),/<polyline/,'a flat line is drawn, no division by zero');
 assert.ok(!/NaN/.test(sparkSvg([5,5,5,5,5,5,5,5])));
 assert.equal(sparkSvg([]),'');assert.equal(sparkSvg([1]),'');assert.equal(sparkSvg([1],NaN),'');assert.equal(sparkSvg(null),'');
});

test('logo spec: coins by base asset, stocks by symbol, everything else has no logo',()=>{
 assert.deepEqual(logoSpec({provider:'upbit',symbol:'KRW-BTC'}),{k:'crypto',s:'BTC'});
 assert.deepEqual(logoSpec({provider:'binance',symbol:'ETHUSDT'}),{k:'crypto',s:'ETH'});
 assert.deepEqual(logoSpec({provider:'pc',symbol:'SOL-USD'}),{k:'crypto',s:'SOL'});
 assert.deepEqual(logoSpec({provider:'pc',symbol:'NVDA'}),{k:'stock',s:'NVDA'});
 assert.deepEqual(logoSpec({provider:'pc',symbol:'nvda'}),{k:'stock',s:'NVDA'});
 assert.deepEqual(logoSpec({provider:'pc',symbol:'005930'}),{k:'stock',s:'005930'});
 assert.deepEqual(logoSpec({provider:'pc',symbol:'BRK-B'}),{k:'stock',s:'BRK-B'});
 for(const s of ['VIX','GOLD','USDKRW','US10Y','KOSPI','NQ','DXY','^TNX','ES'])assert.equal(logoSpec({provider:'pc',symbol:s}),null,s+' has no logo');
 assert.equal(logoSpec({provider:'demo',symbol:'DEMO-BTC'}),null);assert.equal(logoSpec({provider:'csv',symbol:'AAPL'}),null);
 assert.equal(logoSpec(null),null);assert.equal(logoSpec({provider:'upbit',symbol:'KRW-<script>'}),null,'unsafe characters are refused');
});

test('blob url: only png / jpeg / webp data URIs are accepted',()=>{
 const png='data:image/png;base64,iVBORw0KGgo=';
 assert.match(dataUriToBlobUrl(png),/^blob:/);
 for(const bad of ['','data:text/html;base64,PGI+','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,***','javascript:alert(1)',null,undefined])assert.equal(dataUriToBlobUrl(bad),'',String(bad));
});
