import test from 'node:test';import assert from 'node:assert/strict';
globalThis.localStorage={getItem:()=>null};
const {createPrefetch}=await import('../app/src/main/assets/prefetch.mjs');
test('screen-off download uses service lifetime and releases it after completion',async()=>{
 let visible=true,service=false,calls=0;const leases=[];
 const pf=createPrefetch({getSettings:()=>({on:true,level:1,wifi:true}),getOwn:()=>[{symbol:'AAPL',provider:'pc'},{symbol:'MSFT',provider:'pc'}],getImports:()=>({}),netType:()=> 'wifi',isActive:()=>visible||service,onRunning:on=>{service=on;leases.push(on);return true;},loadCandles:async()=>{calls++;visible=false;return [];},normalizeBars:x=>x});
 await pf.run({manual:true});assert.equal(calls,2);assert.equal(pf.running,false);assert.equal(service,false);assert.deepEqual(leases,[true,false]);
});
test('Wi-Fi loss ends download and releases native service',async()=>{
 let wifi=true,service=false,calls=0;
 const pf=createPrefetch({getSettings:()=>({on:true,level:1,wifi:true}),getOwn:()=>[{symbol:'AAPL',provider:'pc'},{symbol:'MSFT',provider:'pc'}],getImports:()=>({}),netType:()=>wifi?'wifi':'cellular',isActive:()=>service,onRunning:on=>{service=on;return true;},loadCandles:async()=>{calls++;wifi=false;return [];},normalizeBars:x=>x});
 await pf.run({manual:true});assert.equal(calls,1);assert.equal(service,false);assert.match(pf.status().message,/Wi-Fi/);
});
test('failed service start does not begin transfer',async()=>{
 let called=false;
 const pf=createPrefetch({getSettings:()=>({on:true,level:1,wifi:true}),getOwn:()=>[],getImports:()=>({}),netType:()=> 'wifi',isActive:()=>false,onRunning:()=>false,loadCandles:async()=>{called=true;},normalizeBars:x=>x});
 await pf.run({manual:true});assert.equal(called,false);assert.equal(pf.running,false);assert.match(pf.status().message,/화면/);
});
test('failure while building targets still releases service',async()=>{
 const leases=[];
 const pf=createPrefetch({getSettings:()=>({on:true,level:1,wifi:true}),getOwn:()=>{throw Error('target failure');},getImports:()=>({}),netType:()=> 'wifi',isActive:()=>true,onRunning:on=>{leases.push(on);return true;},normalizeBars:x=>x});
 await assert.rejects(pf.run({manual:true}),/target failure/);assert.equal(pf.running,false);assert.deepEqual(leases,[true,false]);
});
