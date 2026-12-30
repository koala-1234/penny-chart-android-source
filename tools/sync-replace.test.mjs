import test from 'node:test';import assert from 'node:assert/strict';
import {watchDecision,replacementShared} from '../app/src/main/assets/sync-replace.mjs';
const a={symbol:'AAPL',name:'Apple',provider:'pc',tags:['old']},b={symbol:'MSFT',name:'Microsoft',provider:'pc',tags:[]};
test('a newer full list replaces items, names and tags; empty list deletes everything',()=>{
 const state={watch:[a,b],watchModifiedAt:100};const d=watchDecision(state,[{...a,name:'Renamed',tags:[]}],{at:101,source:'remote'});
 assert.ok(d.apply);assert.deepEqual(d.watch,[{...a,name:'Renamed',tags:[]}]);assert.ok(watchDecision(state,[],{at:101}).apply);
});
test('late or replayed relay messages cannot resurrect a deleted item after restart',()=>{
 const state=JSON.parse(JSON.stringify({watch:[],watchModifiedAt:200,watchSource:'z'}));assert.equal(watchDecision(state,[a],{at:199,source:'remote'}).apply,false);assert.equal(watchDecision(state,[a],{at:200,source:'a'}).apply,false);
});
test('legacy unchanged PC union cannot reinsert a phone deletion',()=>{
 const signature=JSON.stringify([a]);const state={watch:[],watchModifiedAt:101,watchSyncSeen:{pc:{signature,localAt:100}}};assert.equal(watchDecision(state,[a],{source:'pc'}).apply,false);
});
test('legacy PC deletions replace phone list when no local edit occurred since baseline',()=>{
 const state={watch:[a],watchModifiedAt:100,watchSyncSeen:{pc:{signature:JSON.stringify([a]),localAt:100}}};const d=watchDecision(state,[],{source:'pc'});assert.ok(d.apply);assert.deepEqual(d.watch,[]);
});
test('undated conflicting PC snapshot is deferred instead of guessing newest',()=>{
 const state={watch:[a,b],watchModifiedAt:101,watchSyncSeen:{pc:{signature:JSON.stringify([a]),localAt:100}}};const d=watchDecision(state,[],{source:'pc'});assert.equal(d.apply,false);assert.equal(d.reason,'conflict');
});
test('explicit initial PC import replaces defaults, including an empty watch list',()=>assert.equal(watchDecision({watch:[a],watchModifiedAt:100},[],{initial:true,source:'pc'}).apply,true));
test('malformed snapshots are rejected without changing local data',()=>{
 const state={watch:[a],watchModifiedAt:100},before=structuredClone(state);assert.throws(()=>watchDecision(state,[{symbol:'AAPL',tags:[{}]}],{at:101}));assert.deepEqual(state,before);
});
test('latest shared document clears deleted fields instead of merging old arrays and maps',()=>{
 const state={watch:[a],alerts:[{id:'old'}],history:[{id:'old'}],portfolios:{old:{}},indicatorSettings:[{id:'old'}],phoneDrawings:{old:[]},modifiedAt:100,symbol:'KEEP',prefetch:{level:2}};
 const result=replacementShared(state,{watch:[]},101,{weights:[35,30,20,15],theme:'dark',poll:5,color:'global'});
 for(const key of ['watch','alerts','history','indicatorSettings','templates'])assert.deepEqual(result[key],[]);
 for(const key of ['portfolios','drawings','phoneDrawings'])assert.deepEqual(result[key],{});assert.equal(result.symbol,'KEEP');assert.deepEqual(result.prefetch,{level:2});
});
test('local edits made during a long sync are not overwritten by its older result',()=>assert.equal(replacementShared({modifiedAt:300},{watch:[]},200,{}),null));
