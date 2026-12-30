import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateBase,joinBase,baseHasHole,usesBase,dropShadowedHalfHours} from '../app/src/main/assets/minute-base.mjs';
import {nyClock} from '../app/src/main/assets/session.mjs';

// minutes of one New York day (04:00-20:00), `etOffsetHours` = UTC offset of New York that day (EST 5, EDT 4)
const day=(y,m,d,etOffsetHours,from=4*60,to=20*60)=>{const base=Date.UTC(y,m-1,d,etOffsetHours,0,0)/1000,out=[];for(let min=from;min<to;min++){const p=100+Math.sin(min/37);out.push({time:base+min*60,open:p,high:p+0.2,low:p-0.2,close:p+0.05,volume:10});}return out;};
const hhmm=(sec,zone='America/New_York')=>new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(sec*1000));

test('which intervals use the base',()=>{assert.deepEqual(['5m','15m','1h','4h','1d','1m'].map(usesBase),[true,true,true,true,false,false]);});

test('all sessions: UTC-aligned buckets, premarket starts 04:00, volume is conserved',()=>{
 const base=day(2026,11,12,5);   // Thursday, EST
 for(const [iv,sec,count] of [['5m',300,192],['15m',900,64]]){
  const out=aggregateBase(base,iv,'eth',nyClock);
  assert.equal(out.length,count,iv);assert.ok(out.every(b=>b.time%sec===0),iv+' on slot boundaries');
  assert.equal(hhmm(out[0].time),'04:00');assert.equal(hhmm(out.at(-1).time),iv==='5m'?'19:55':'19:45');
  assert.equal(out.reduce((s,b)=>s+b.volume,0),base.length*10,iv+' volume');
 }
 const h=aggregateBase(base,'1h','eth',nyClock);assert.equal(h.length,16);assert.ok(h.every(b=>b.time%3600===0));assert.equal(hhmm(h[0].time),'04:00');
 // 4h is UTC-aligned like the PC (floor(time/seconds)*seconds): in winter (EST) the buckets start 03:00, 07:00, 11:00, 15:00, 19:00 New York
 // (the first one holds the 04:00-07:00 premarket minutes)
 const f=aggregateBase(base,'4h','eth',nyClock);assert.deepEqual(f.map(b=>hhmm(b.time)),['03:00','07:00','11:00','15:00','19:00']);assert.ok(f.every(b=>b.time%14400===0));
});

test('all sessions in summer (EDT): 4h buckets start at 04:00, 08:00, 12:00, 16:00',()=>{
 const f=aggregateBase(day(2026,7,15,4),'4h','eth',nyClock);assert.deepEqual(f.map(b=>hhmm(b.time)),['04:00','08:00','12:00','16:00']);
});

test('regular only: 09:30-16:00, counted from 09:30 (as the PC), both EST and EDT',()=>{
 for(const [y,m,d,off] of [[2026,11,12,5],[2026,7,15,4]]){
  const base=day(y,m,d,off);
  const h=aggregateBase(base,'1h','regular',nyClock);assert.deepEqual(h.map(b=>hhmm(b.time)),['09:30','10:30','11:30','12:30','13:30','14:30','15:30']);
  const f=aggregateBase(base,'4h','regular',nyClock);assert.deepEqual(f.map(b=>hhmm(b.time)),['09:30','13:30']);
  const q=aggregateBase(base,'15m','regular',nyClock);assert.equal(hhmm(q[0].time),'09:30');assert.equal(hhmm(q.at(-1).time),'15:45');assert.equal(q.length,26);
  assert.equal(h.reduce((s,b)=>s+b.volume,0),390*10,'only the 390 regular minutes');
  assert.equal(f[1].volume,150*10,'13:30-16:00 is 150 minutes');
 }
});

test('regular only drops weekends',()=>{assert.equal(aggregateBase(day(2026,11,14,5),'15m','regular',nyClock).length,0);});   // Saturday

test('join: no duplicate, no overlap, no hole at the boundary',()=>{
 const sec=900;
 const older=[];for(let t=Date.UTC(2026,10,10,14,30)/1000;t<Date.UTC(2026,10,12,0,0)/1000;t+=sec)older.push({time:t,open:1,high:1,low:1,close:1,volume:1,old:true});   // 14:30 UTC Nov 10 -> Nov 12 00:00 UTC
 const base=day(2026,11,12,5).filter(b=>b.time>=Date.UTC(2026,10,12,9,7)/1000);   // starts at 09:07 UTC (inside the 09:00 bucket)
 const derived=aggregateBase(base,'15m','eth',nyClock);
 const out=joinBase(older,derived,base,'15m');
 const times=out.map(b=>b.time);assert.equal(new Set(times).size,times.length,'no duplicate time');
 assert.deepEqual(times,[...times].sort((a,b)=>a-b),'ascending');
 for(let i=1;i<out.length;i++)assert.ok(out[i].time>=out[i-1].time+sec,'no overlap');
 const fromBase=out.filter(b=>!b.old).map(b=>b.time);
 // the partial 09:00 bucket is not in `older` here (older ends at 00:00 UTC) -> it fills the hole between the two sources; then the complete 09:15 bucket on
 assert.equal(fromBase[0],Date.UTC(2026,10,12,9,0)/1000,'partial bucket fills the gap');assert.equal(fromBase[1],Date.UTC(2026,10,12,9,15)/1000,'first complete bucket is 09:15 UTC');
 assert.equal(fromBase.length,derived.length,'every base candle is used once');
});

test('join: the partial bucket never replaces an older candle',()=>{
 const sec=900,t0=Date.UTC(2026,10,12,9,0)/1000;
 const older=[{time:t0,open:1,high:2,low:0,close:1,volume:99,old:true}];
 const base=day(2026,11,12,5).filter(b=>b.time>=t0+7*60&&b.time<t0+60*60);
 const out=joinBase(older,aggregateBase(base,'15m','eth',nyClock),base,'15m');
 assert.equal(out.filter(b=>b.time===t0).length,1);assert.ok(out.find(b=>b.time===t0).old);
 assert.ok(out.every(b=>b.old||b.time>=t0+sec));
});

test('join falls back to the older candles when there is no base',()=>{const older=[{time:900,open:1,high:1,low:1,close:1,volume:1}];assert.equal(joinBase(older,[],[],'15m'),older);assert.equal(joinBase(older,aggregateBase([],'15m','eth',nyClock),[],'15m'),older);});

test('base hole: only a gap longer than a session break needs a refill',()=>{
 assert.equal(baseHasHole(1000,[{time:1000+120}]),false);assert.equal(baseHasHole(1000,[{time:1000+30*60}]),false);assert.equal(baseHasHole(1000,[{time:1000+46*60}]),true);assert.equal(baseHasHole(0,[{time:5}]),false);assert.equal(baseHasHole(1000,[]),false);
});

// ---- all-sessions 1h, older part: Alpaca (:00) and Yahoo (:30) candles for the same hours (display-only cleanup) ----
const hb=t=>({time:t,open:1,high:1,low:1,close:1,volume:1});
const coverage=rows=>{const spans=rows.map(b=>[b.time,b.time+3600]).sort((a,b)=>a[0]-b[0]);let sum=0,end=-Infinity;for(const [s,e] of spans){if(s>end){sum+=e-s;end=e;}else if(e>end){sum+=e-end;end=e;}}return sum;};
const overlaps=rows=>{let n=0;for(let i=1;i<rows.length;i++)if(rows[i].time-rows[i-1].time<3600)n++;return n;};
const Z=Date.UTC(2026,10,12,14,0)/1000;   // 14:00 UTC = 09:00 New York (EST)

test('1h cleanup: mixed :00 / :30 candles -> the :30 ones go, same hours stay covered, no overlap',()=>{
 const rows=[];for(let h=0;h<5;h++)rows.push(hb(Z+h*3600));for(let h=0;h<4;h++)rows.push(hb(Z+h*3600+1800));rows.sort((a,b)=>a.time-b.time);
 assert.ok(overlaps(rows)>0,'the input overlaps');
 const out=dropShadowedHalfHours(rows);
 assert.deepEqual(out.map(b=>b.time),[0,1,2,3,4].map(h=>Z+h*3600));assert.equal(overlaps(out),0);assert.equal(coverage(out),coverage(rows),'no hole');
 assert.equal(rows.length,9,'the input is not changed');
});

test('1h cleanup: Yahoo-only data is unchanged (pre/after-hours :00 candles do not remove the regular :30 ones)',()=>{
 const et=(h,m)=>Date.UTC(2026,10,12,h+5,m)/1000,rows=[];
 for(const h of [4,5,6,7,8,9])rows.push(hb(et(h,0)));                       // premarket on the hour (04:00 ... 09:00)
 for(const h of [9,10,11,12,13,14,15])rows.push(hb(et(h,30)));              // regular hours: 09:30 ... 15:30
 for(const h of [16,17,18,19])rows.push(hb(et(h,0)));                       // after hours
 rows.sort((a,b)=>a.time-b.time);
 const out=dropShadowedHalfHours(rows);
 assert.equal(out.length,rows.length);assert.deepEqual(out.map(b=>b.time),rows.map(b=>b.time));assert.equal(coverage(out),coverage(rows));
});

test('1h cleanup: a :30 candle without both :00 partners stays (no hole)',()=>{
 const rows=[hb(Z),hb(Z+1800),hb(Z+3600+1800),hb(Z+2*3600)];                 // :00 candles at 0h and 2h, 1h missing; :30 candles at 0:30 and 1:30
 const out=dropShadowedHalfHours(rows);
 assert.deepEqual(out.map(b=>b.time),rows.map(b=>b.time),'neither :30 has both neighbours');assert.equal(coverage(out),coverage(rows));
 // one partner is not enough either
 const one=[hb(Z),hb(Z+1800)];assert.equal(dropShadowedHalfHours(one).length,2);
});

test('1h cleanup: only the mixed stretch changes, Yahoo-only days next to it stay',()=>{
 const day1=[hb(Z),hb(Z+1800),hb(Z+3600),hb(Z+3600+1800),hb(Z+2*3600)];       // mixed
 const D2=Z+86400,day2=[hb(D2+1800),hb(D2+3600+1800),hb(D2+2*3600+1800)];     // next day, Yahoo-only :30 candles (09:30, 10:30, 11:30 style)
 const rows=[...day1,...day2].sort((a,b)=>a.time-b.time);
 const out=dropShadowedHalfHours(rows);
 assert.deepEqual(out.map(b=>b.time),[Z,Z+3600,Z+2*3600,D2+1800,D2+3600+1800,D2+2*3600+1800]);
 assert.equal(coverage(out),coverage(rows),'no hole');
});

test('1h cleanup: empty input and the join with the base keep no overlap in the older part',()=>{
 assert.deepEqual(dropShadowedHalfHours([]),[]);
 const older=[];for(let h=0;h<10;h++){older.push(hb(Z-86400+h*3600));if(h<9)older.push(hb(Z-86400+h*3600+1800));}
 older.sort((a,b)=>a.time-b.time);
 const base=day(2026,11,12,5),derived=aggregateBase(base,'1h','eth',nyClock);
 const out=joinBase(dropShadowedHalfHours(older),derived,base,'1h');
 for(let i=1;i<out.length;i++)assert.ok(out[i].time>=out[i-1].time+3600,'no overlap across the whole series');
});
