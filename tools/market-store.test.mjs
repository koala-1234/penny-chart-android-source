// 2.8.45: saved candles are not downloaded again, and an update that cannot reach the saved candles does not leave a hole.
import test from 'node:test';import assert from 'node:assert/strict';
import {indexedDB} from './test-runtime/node_modules/fake-indexeddb/build/esm/index.js';
globalThis.indexedDB=indexedDB;
const values=new Map();globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
globalThis.PennyNative={downloadDelay:(id)=>queueMicrotask(()=>globalThis.__pennyDownloadDelay(id))};
const {createPrefetch,leavesHole}=await import('../app/src/main/assets/prefetch.mjs');
const {getBars,putBars,clearBars}=await import('../app/src/main/assets/barcache.mjs');
const D=86400,bar=(day,close=100)=>({time:day*D,open:close,high:close+1,low:close-1,close,volume:100});
const days=(from,to)=>Array.from({length:to-from+1},(_,i)=>bar(from+i));
const norm=x=>[...new Map(x.map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
function pf(symbol,loadCandles){return createPrefetch({getSettings:()=>({on:true,level:1,wifi:true}),getOwn:()=>[{symbol,provider:'pc'}],getImports:()=>({}),netType:()=>'wifi',isActive:()=>true,onRunning:()=>true,loadCandles,normalizeBars:norm});}
async function later(hours,fn){const real=Date.now;Date.now=()=>real()+hours*3600e3;try{return await fn();}finally{Date.now=real;}}

test('a source that only has a short history is fetched deep once, then only updated',async()=>{
 await clearBars();const calls=[];
 const p=pf('NEWCO',async(t,_i,_o,opts)=>{calls.push(opts);return opts.since?days(99,100):days(1,100);});   // listed 100 days ago, keep is 800
 await p.run({manual:true});assert.equal(calls.length,1);assert.equal(calls[0].count,800);
 await later(7,async()=>{p.networkChanged();await p.run({manual:true});});
 assert.equal(calls.length,2);assert.equal(calls[1].count,0);assert.ok(calls[1].since>0,'second run asks only for new candles');
 assert.equal((await getBars('pc:NEWCO:1d')).bars.length,100);
});
test('an update that starts after the saved candles fetches the series once instead of storing a hole',async()=>{
 await clearBars();await putBars('pc:GAPCO:1d',days(1,600),'1d');const calls=[];
 const p=pf('GAPCO',async(t,_i,_o,opts)=>{calls.push(opts);return opts.since?days(620,630):days(31,630);});
 await later(7,()=>p.run({manual:true}));
 assert.equal(calls.length,2);assert.ok(calls[0].since>0);assert.equal(calls[1].count,800);
 const saved=(await getBars('pc:GAPCO:1d')).bars;
 for(let i=1;i<saved.length;i++)assert.equal(saved[i].time-saved[i-1].time,D,'no hole');
 assert.equal(saved.at(-1).time,630*D);
});
test('a normal overlapping update is not treated as a hole',()=>{
 assert.equal(leavesHole(600*D,days(598,601),'1d'),false);
 assert.equal(leavesHole(600*D,[],'1d'),false);
 assert.equal(leavesHole(0,days(5,6),'1d'),false);
 assert.equal(leavesHole(600*D,days(603,604),'1d'),true);
});
