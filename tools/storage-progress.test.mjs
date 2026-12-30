import test from 'node:test';import assert from 'node:assert/strict';
import {storageProgress} from '../app/src/main/assets/storage-progress.mjs';
const btc={provider:'upbit',symbol:'KRW-BTC'},ivs=['1d','1w','1h','15m'];
const counts=new Map([['1d',1500],['1w',474],['1h',2000],['15m',2000]].map(([iv,n])=>['upbit:KRW-BTC:'+iv,n]));
test('screenshot interval rows sum to 5974/6100 bars, 97.9%, without download bookkeeping',()=>{
 const r=storageProgress([btc],ivs,counts,2);assert.equal(r.have,5974);assert.equal(r.want,6100);assert.equal(r.percent.toFixed(1),'97.9');assert.equal(r.full,3);
});
test('whole-universe progress includes empty symbols instead of pretending BTC represents all stocks',()=>{
 const r=storageProgress([btc,{provider:'pc',symbol:'SPY'}],ivs,counts,2);assert.equal(r.want,12200);assert.equal(r.percent.toFixed(1),'49.0');assert.equal(r.entries,4);assert.equal(r.total,8);
});
test('clearing real storage resets progress even if an old done log says completed',()=>{assert.equal(storageProgress([btc],ivs,new Map(),2).percent,0);});
test('existing over-depth records cap at the current storage level and other caches are excluded',()=>{
 const c=new Map([...counts,['upbit:KRW-BTC:1d',3000],['compass:SPY:1d',600]]);const r=storageProgress([btc],['1d'],c,1);assert.equal(r.have,800);assert.equal(r.percent,100);
});
test('no target has zero progress, never NaN',()=>assert.equal(storageProgress([],ivs,counts,2).percent,0));
