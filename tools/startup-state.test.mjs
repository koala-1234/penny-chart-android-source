import test from 'node:test';
import assert from 'node:assert/strict';
import {connectionState} from '../app/src/main/assets/market-presentation.mjs';

const base={provider:'pc',symbol:'NVDA',source:'Alpaca',live:true,poll:15};

test('start-up: saved candles on screen while the fresh ones load show "갱신 중", not a lost connection',()=>{
 const now=1_000_000_000_000,c=connectionState({...base,status:'refresh',loadedAt:now-6*3600*1000,network:'wifi',now});
 assert.deepEqual(c,{cls:'busy',text:'갱신 중'});
});

test('start-up: a failed quote fetch still shows the lost connection, even while refreshing',()=>{
 const now=1_000_000_000_000;
 assert.equal(connectionState({...base,status:'refresh',loadedAt:now-1000,failed:true,network:'wifi',now}).text,'연결 끊김');
});

test('start-up: no network always shows the lost connection',()=>{
 assert.equal(connectionState({...base,status:'refresh',loadedAt:0,network:'none',now:5}).text,'연결 끊김');
});

test('a failed load (status cache, old saved candles) is still a lost connection, unchanged',()=>{
 const now=1_000_000_000_000;
 assert.equal(connectionState({...base,status:'cache',loadedAt:now-6*3600*1000,network:'wifi',now}).text,'연결 끊김');
});

test('no saved candles and nothing fetched yet is still "연결 중"; a fresh fetch is live',()=>{
 const now=1_000_000_000_000;
 assert.equal(connectionState({...base,status:'loading',loadedAt:0,network:'wifi',now}).text,'연결 중');
 assert.equal(connectionState({...base,status:'live',loadedAt:now-2000,network:'wifi',now}).cls,'ok');
});
