// 2.8.46: US stock minute charts (5m / 15m / 1h / 4h) are built on the phone from a recent 1-minute base, with the same session rules as the PC
// (renderer/market-session.mjs sessionBucket + toss-feed.mjs aggregateBars):
//   all sessions  ("eth") : bucket = floor(time / seconds) * seconds   (UTC-aligned, so 5m/15m/1h sit on :00/:05/..., 4h on UTC 0/4/8/12/16/20)
//   regular only          : only candles inside 09:30-16:00 New York, bucket counted from 09:30 (1h 09:30-10:30 ... 4h 09:30-13:30, 13:30-16:00)
// "regular only / all sessions" is therefore a view of the same minutes. The base holds only the last ~5 trading days (barcache '1m' limits);
// older history keeps coming from the per-interval store and is joined at the first fully covered bucket.
export const BASE_INTERVALS=['5m','15m','1h','4h'];
export const BASE_MAX=5200;      // ~5 trading days of 04:00-20:00 minutes (960 a day), also the barcache limit of a ':1m' record
export const usesBase=interval=>BASE_INTERVALS.includes(interval);
const SEC={'5m':300,'15m':900,'1h':3600,'4h':14400};
const OPEN=570,CLOSE=960;       // 09:30 and 16:00 New York, in minutes of the day

/** One time-zone conversion per hour (New York offsets are whole hours): {wd, min} of a unix time through `clock(sec)` (session.mjs nyClock). */
function hourClock(clock){const memo=new Map();
 return time=>{const hour=time-time%3600;let c=memo.get(hour);if(!c){const v=clock(hour);c={wd:v.wd,min:v.min};memo.set(hour,c);}
  return {wd:c.wd,min:c.min+Math.floor((time-hour)/60)};};}

/** 1-minute candles (ascending) -> candles of `interval` ('5m' | '15m' | '1h' | '4h'); mode 'eth' = all sessions, 'regular' = 09:30-16:00 only. */
export function aggregateBase(base,interval,mode,clock){
 const sec=SEC[interval];if(!sec||!base?.length)return [];const at=hourClock(clock),groups=new Map();
 for(const b of base){
  let t;
  if(mode==='regular'){const {wd,min}=at(b.time);if(wd==='Sat'||wd==='Sun'||min<OPEN||min>=CLOSE)continue;const open=b.time-b.time%60-(min-OPEN)*60;t=open+Math.floor((b.time-open)/sec)*sec;}
  else t=Math.floor(b.time/sec)*sec;
  const g=groups.get(t);
  if(!g)groups.set(t,{time:t,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume||0});
  else{if(b.high>g.high)g.high=b.high;if(b.low<g.low)g.low=b.low;g.close=b.close;g.volume+=b.volume||0;}
 }
 return [...groups.values()].sort((a,b)=>a.time-b.time);
}

/**
 * Joins the per-interval candles (`older`, whatever the regular chart path produced) with the candles built from the base (`derived`).
 * - From the first bucket that starts at or after the first base minute (so it is complete) on, the base candles are used.
 * - Older candles are kept only if they end before that bucket: no bar twice, and none of them overlaps a base candle.
 * - The bucket the base starts inside of is partial: its base candle is used only where `older` has nothing that overlaps it (no hole).
 * Without a base (or with no complete bucket yet) `older` is returned unchanged.
 */
export function joinBase(older,derived,base,interval){
 const sec=SEC[interval];if(!sec||!derived?.length||!base?.length)return older;
 const first=base[0].time,i=derived.findIndex(d=>d.time>=first);if(i<0)return older;
 const start=derived[i].time,out=older.filter(b=>b.time+sec<=start);
 for(const p of derived.slice(0,i))if(!out.some(b=>b.time<p.time+sec&&b.time+sec>p.time))out.push(p);
 for(let k=i;k<derived.length;k++)out.push(derived[k]);
 return out.sort((a,b)=>a.time-b.time);
}

/**
 * Display-only cleanup of the OLDER part of the all-sessions 1h chart (stored records are never touched). The per-interval 1h store of a phone
 * can hold Alpaca candles (on the hour, :00) and Yahoo candles (:30 in regular hours) for the same days, so candles overlap on the chart.
 * A candle that is not on the hour is dropped only when BOTH on-hour candles it straddles are there (hour start and the next hour): those two
 * cover its whole range, so dropping it never makes a hole. A candle with no such pair stays — e.g. Yahoo-only data, where the regular
 * candles are 09:30, 10:30 … and the only on-hour candles are the pre/after-hours ones (a 09:00 candle alone does not remove the 09:30 one).
 */
export function dropShadowedHalfHours(rows){
 if(!rows?.length)return rows;const on=new Set();
 for(const b of rows)if(b.time%3600===0)on.add(b.time);
 return rows.filter(b=>{if(b.time%3600===0)return true;const h=b.time-b.time%3600;return !(on.has(h)&&on.has(h+3600));});
}

/** The base needs a refill when the update starts long after the last saved minute (more than a session break). */
export const baseHasHole=(lastSaved,fresh)=>lastSaved>0&&fresh.length>0&&fresh[0].time>lastSaved+45*60;
