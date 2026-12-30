import test from 'node:test';import assert from 'node:assert/strict';
import {newPhoneSync,recordLocal,applyOps,authority,adoptPc,newPcSync,pcLocalChanged,pcOutbox,pcApplyAuthority,watchKey,tick} from '../app/src/main/assets/watch-sync.mjs';
const it=(symbol,name=symbol,provider='pc')=>({symbol,name,provider,tags:[]});
const keys=l=>l.map(watchKey).sort();
// a tiny phone + PC pair; messages are delivered only when the test says so
function pair(phoneList,pcList,{phoneNow=()=>Date.now()}={}){
 const P={sync:newPhoneSync(),watch:phoneList.slice(),now:phoneNow},C={sync:newPcSync('pc-00000001'),watch:pcList.slice()};pcLocalChanged(C.sync,C.watch);
 const pcSave=list=>{C.watch=list;pcLocalChanged(C.sync,list);};
 const phoneEdit=list=>{recordLocal(P.sync,P.watch,list,P.now());P.watch=list;};
 const pcToPhone=(msg=pcOutbox(C.sync))=>{const r=applyOps(P.sync,P.watch,msg,P.now());P.watch=r.watch;return r;};
 const phoneToPc=(msg=authority(P.sync,P.watch,'phone-0000001'))=>{const a=pcApplyAuthority(C.sync,C.watch,msg);let w=C.watch.filter(i=>!a.remove.includes(watchKey(i)));w=w.map(i=>{const r=a.rename.find(x=>watchKey(x)===watchKey(i));return r?{...i,name:r.name}:i;});w=w.concat(a.add);C.watch=w;pcLocalChanged(C.sync,w);return a;};
 const round=()=>{pcToPhone();phoneToPc();};
 return {P,C,pcSave,phoneEdit,pcToPhone,phoneToPc,round};
}
test('first contact is a union: nothing is deleted on either side',()=>{
 const {P,C,round}=pair([it('AAPL'),it('MSFT')],[it('MSFT'),it('005930','삼성전자')]);round();
 assert.deepEqual(keys(P.watch),['pc:005930','pc:AAPL','pc:MSFT']);assert.deepEqual(keys(C.watch),keys(P.watch));
 assert.equal(Object.keys(C.sync.pending).length,0,'acked changes are dropped');
});
test('an add on the phone and a delete on the PC both survive (the old full-list replace lost one)',()=>{
 const {P,C,round,phoneEdit,pcSave}=pair([],[]);pcSave([it('AAPL'),it('MSFT')]);round();
 phoneEdit(P.watch.concat(it('NVDA')));pcSave(C.watch.filter(i=>i.symbol!=='MSFT'));round();
 assert.deepEqual(keys(P.watch),['pc:AAPL','pc:NVDA']);assert.deepEqual(keys(C.watch),['pc:AAPL','pc:NVDA']);
 assert.ok(P.sync.tomb['pc:MSFT'],'deletion leaves a tombstone on the phone');
});
test('a phone delete reaches the PC and is not resurrected by a late PC message',()=>{
 const {P,C,round,phoneEdit,pcToPhone,phoneToPc,pcSave}=pair([],[]);pcSave([it('AAPL'),it('TSLA')]);
 const stale=pcOutbox(C.sync);round();phoneEdit(P.watch.filter(i=>i.symbol!=='TSLA'));
 pcToPhone(stale);assert.deepEqual(keys(P.watch),['pc:AAPL'],'replayed PC changes are ignored by seq');
 phoneToPc();assert.deepEqual(keys(C.watch),['pc:AAPL']);
 pcSave(C.watch);assert.equal(pcOutbox(C.sync).ops.length,0,'applying the phone list makes no new PC change (no echo)');
});
test('unacked PC edits survive a phone answer that was written before it saw them',()=>{
 const {P,C,pcSave,phoneToPc,pcToPhone}=pair([],[]);pcSave([it('AAPL')]);
 const early=authority(P.sync,P.watch,'phone-0000001');   // phone has not seen AAPL yet
 phoneToPc(early);assert.deepEqual(keys(C.watch),['pc:AAPL'],'pending add is not removed by an older phone list');
 pcToPhone();phoneToPc();assert.deepEqual(keys(P.watch),['pc:AAPL']);assert.equal(Object.keys(C.sync.pending).length,0);
});
test('concurrent rename: the change the phone receives last wins, and both sides end equal',()=>{
 const {P,C,round,phoneEdit,pcSave}=pair([],[]);pcSave([it('AAPL','Apple')]);round();
 phoneEdit([it('AAPL','애플(폰)')]);pcSave([it('AAPL','Apple (PC)')]);round();
 assert.equal(P.watch[0].name,'Apple (PC)');assert.equal(C.watch[0].name,'Apple (PC)');
 phoneEdit([it('AAPL','애플')]);round();assert.equal(C.watch[0].name,'애플');
});
test('clock reversal: a PC clock far ahead or a phone clock going back cannot reorder changes',()=>{
 let t=1_000_000;const {P,C,round,phoneEdit,pcSave}=pair([],[],{phoneNow:()=>t});
 pcSave([it('AAPL'),it('MSFT')]);round();
 t-=500_000;phoneEdit(P.watch.filter(i=>i.symbol!=='AAPL'));   // phone clock jumped back
 const del=P.sync.tomb['pc:AAPL'];assert.ok(del>Math.max(...Object.values(P.sync.stamps).filter(x=>x!==P.sync.stamps['pc:MSFT'])),'tick stays monotonic');
 round();assert.deepEqual(keys(C.watch),['pc:MSFT']);
 t-=100_000;pcSave(C.watch.concat(it('AAPL')));round();assert.deepEqual(keys(P.watch),['pc:AAPL','pc:MSFT'],'later PC re-add applies in receipt order');
 const s=newPhoneSync();const a=tick(s,5000),b=tick(s,10);assert.ok(b>a);
});
test('a different phone starts over as a union instead of deleting PC items',()=>{
 const {C,round,pcSave}=pair([it('AAPL')],[]);pcSave([it('MSFT')]);round();
 const other=newPhoneSync();const a=pcApplyAuthority(C.sync,C.watch,authority(other,[it('BTCUSDT','BTC','binance')],'phone-0000002'));
 assert.deepEqual(a.remove,[]);assert.deepEqual(a.add.map(watchKey),['binance:BTCUSDT']);
});
test('first pairing adopts the PC list and marks its queued changes as seen',()=>{
 const C=newPcSync('pc-00000001');pcLocalChanged(C,[it('AAPL')]);const P=newPhoneSync();adoptPc(P,pcOutbox(C));
 assert.equal(applyOps(P,[it('AAPL')],pcOutbox(C)).changed,0);assert.equal(authority(P,[it('AAPL')],'p-0000001').ack,1);
});
test('csv/demo items and malformed messages are never synced or applied',()=>{
 const P=newPhoneSync();const a=authority(P,[it('X','x','csv'),it('AAPL')],'phone-0000001');assert.deepEqual(keys(a.items),['pc:AAPL']);
 assert.throws(()=>applyOps(P,[],{v:2,pc:'x',ops:[]}));assert.throws(()=>pcApplyAuthority(newPcSync('pc-00000001'),[],{v:2,items:[]}));
 const r=applyOps(P,[],{v:2,pc:'pc-00000001',ops:[{seq:1,k:'pc:AAPL',item:it('MSFT')}]});assert.equal(r.changed,0,'key must match the item');
});
