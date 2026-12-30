import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLayerOff,withHidden,withoutRemoved,allHidden} from '../app/src/main/assets/layer-off.mjs';

test('old per-symbol data: only the symbol on screen is kept, the rest is dropped',()=>{
 const old={NVDA:['ema','macd'],AAPL:['rsi'],'KRW-BTC':['drawings']};
 assert.deepEqual(normalizeLayerOff(old,'nvda'),['ema','macd']);
 assert.deepEqual(normalizeLayerOff(old,'KRW-BTC'),['drawings']);
 assert.deepEqual(normalizeLayerOff(old,'TSLA'),[],'a symbol without a list: nothing hidden');
});

test('a list stays a list (duplicates and junk removed); anything else becomes empty',()=>{
 assert.deepEqual(normalizeLayerOff(['ema','ema','drawings',3,'',null],'X'),['ema','drawings']);
 for(const bad of [undefined,null,'ema',5,true])assert.deepEqual(normalizeLayerOff(bad,'X'),[]);
 assert.deepEqual(normalizeLayerOff({NVDA:'ema'},'NVDA'),[],'a non-array entry is ignored');
});

test('hide all: everything on the chart is added, earlier hidden ids stay, no duplicates',()=>{
 assert.deepEqual(withHidden(['rsi'],['drawings','ema','rsi']),['rsi','drawings','ema']);
 assert.deepEqual(withHidden(undefined,['ema']),['ema']);
});

test('remove all: removed indicators are forgotten; PC indicators, drawings stay hidden if they were',()=>{
 assert.deepEqual(withoutRemoved(['ema','macd','drawings','pc-x'],['ema','macd'],['pc-x']),['drawings','pc-x']);
 assert.deepEqual(withoutRemoved(['ema'],['ema'],['ema']),['ema'],'an id that is also a PC indicator is kept');
 assert.deepEqual(withoutRemoved(undefined,['ema']),[]);
});

test('toggle label: "모두 보이기" only when there is a layer and all are hidden',()=>{
 const off=new Set(['ema','drawings']);
 assert.equal(allHidden(['ema','drawings'],id=>off.has(id)),true);
 assert.equal(allHidden(['ema','rsi'],id=>off.has(id)),false);
 assert.equal(allHidden([],()=>true),false,'no layers: nothing to show or hide');
});
