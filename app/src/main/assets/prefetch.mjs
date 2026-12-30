import {supportedInterval,isYieldSymbol} from './market-presentation.mjs';
import {downloadAllowed,retryDelay} from './download-policy.mjs';
// Background download of chart candles, in three levels like the PC's chart-data management.
//  1단계 적게 : watch list + recently opened, daily candles only                       (tens of MB)
//  2단계 중간 : + major KR/US stocks, indexes, commodity/bond ETFs; daily/weekly/1h/15m (hundreds of MB)
//  3단계 최대 : + S&P 500/400/600, Nasdaq 100, all KOSPI/KOSDAQ, KR ETFs; every interval (about 5-7 GB, hours of downloading)
// Later runs fetch only what is newer than the saved candles. A run can be stopped at any time and continues where it left off.
import {getBars,putBars,keepFor,setLevel} from './barcache.mjs';
import {SEC} from './core.mjs';
export const LEVELS={
 1:{label:'1단계 · 적게',note:'관심종목·최근 본 종목의 일봉 (수십 MB)',packs:[],popularKR:false,intervals:['1d']},
 2:{label:'2단계 · 중간',note:'+ 주요 종목·지수·ETF, 일/주/1시간/15분봉 (수백 MB)',packs:['kr-index','dow30','nasdaq100','sp500','commodities','bonds','fx-vol','market-etf'],popularKR:true,intervals:['1d','1w','1h','15m']},
 3:{label:'3단계 · 최대 (PC 수준)',note:'+ S&P·나스닥·코스피·코스닥·ETF 전 종목, 모든 주기 (약 5~7GB · 수 시간)',packs:['kr-index','dow30','nasdaq100','sp500','commodities','bonds','fx-vol','market-etf','sp400','sp600','kospi','kosdaq','kr-etf'],popularKR:true,intervals:['1d','1w','4h','1h','15m']}
};
import {downloadSleep as sleep} from './download-delay.mjs';
const staleMs=iv=>Math.min(6*3600e3,Math.max(60e3,SEC[iv]*500));
// 증시나침반이 읽는 일봉: 판정 지수·VIX와 미국 11개 섹터 ETF를 가장 먼저 받는다
const COMPASS_FIRST='SPY QQQ IWM VIX XLB XLC XLE XLF XLI XLK XLP XLRE XLU XLV XLY'.split(' ');
const POPULAR_KR='005930 000660 373220 207940 005380 000270 068270 105560 035420 035720 005490 006400 051910 055550 012330 028260 086790 032830 015760 009150 066570 034020 247540 086520 196170 323410 329180 000810 003550 096770 017670 030200 316140 010130 011200 009540 042660 267260 352820 259960 090430 018260 034730 010950 033780 003670 011170 004020 128940 138040'.split(' ');
// which (symbol, interval) pairs already hold enough candles, remembered between runs so the bar shows the whole job, not just this run
const DONE_KEY='penny.prefDone.v1';
const readDone=()=>{try{const v=JSON.parse(localStorage.getItem(DONE_KEY)||'null');return v&&typeof v==='object'?v:{};}catch{return {};}};
const writeDone=m=>{try{const keys=Object.keys(m);if(keys.length>6000)for(const k of keys.slice(0,keys.length-6000))delete m[k];localStorage.setItem(DONE_KEY,JSON.stringify(m));}catch{}};
// 2.8.45: pairs whose source cannot give the full depth (Toss Korean minute candles, new listings ...). A deep fetch that still came
// back short is remembered here, so later runs only add the new candles instead of downloading the whole series again.
// The mark expires after 30 days, then one deep fetch checks whether the source now has more.
const FLOOR_KEY='penny.prefFloor.v1',FLOOR_MS=30*86400e3;
const readFloor=()=>{try{const v=JSON.parse(localStorage.getItem(FLOOR_KEY)||'null');return v&&typeof v==='object'?v:{};}catch{return {};}};
const writeFloor=m=>{try{const keys=Object.keys(m);if(keys.length>6000)for(const k of keys.slice(0,keys.length-6000))delete m[k];localStorage.setItem(FLOOR_KEY,JSON.stringify(m));}catch{}};
export const floorMap=readFloor();
export const floored=key=>Date.now()-(Number(floorMap[key])||0)<FLOOR_MS;
export function markFloor(key,have,want){if(have<want*0.6){floorMap[key]=Date.now();writeFloor(floorMap);}else if(floorMap[key]){delete floorMap[key];writeFloor(floorMap);}}
// Incremental results start a few candles before the saved last one. If they start after it, the source capped the request
// (e.g. Toss gives at most 2,800 one-minute candles) and merging would leave a hole.
export const leavesHole=(lastSaved,fresh,iv)=>lastSaved>0&&fresh.length>0&&fresh[0].time>lastSaved+2*(SEC[iv]||60);
let packsCache=null;
const loadPacks=async()=>packsCache??=(await import('./packs.mjs')).PACKS;
export async function buildTargets(level,own){
 const cfg=LEVELS[level]||LEVELS[2],seen=new Set(),out=[];
 const add=(symbol,provider,name)=>{const k=provider+':'+symbol;if(seen.has(k))return;seen.add(k);out.push({symbol,provider,name:name||symbol});};
 for(const w of own)if(w.provider!=='demo'&&w.provider!=='csv')add(w.symbol,w.provider,w.name);
 if(cfg.packs.includes('sp500'))for(const s of COMPASS_FIRST)add(s,'pc');
 if(cfg.popularKR)for(const s of POPULAR_KR)add(s,'pc');
 const packs=await loadPacks();for(const id of cfg.packs)for(const s of packs[id]||[])add(s,'pc');
 return out;
}
export function createPrefetch({getSettings,getOwn,loadCandles,normalizeBars,getImports,netType,isActive,onStatus,onRunning=()=>true,pause=true}){
 let running=false,cancel=false,nextRun=0,restart=false;
 const status={running:false,done:0,doneRun:0,total:0,failed:0,current:'',message:'',finishedAt:0,level:2};
 let doneMap=readDone();
 const emit=()=>onStatus?.({...status});
 async function fetchInto(t,iv,{deepOnly=false}={}){
  if(!supportedInterval(t,iv))return 'unsupported';
  const norm=b=>normalizeBars(b,{allowNonPositive:isYieldSymbol(t.symbol,t.provider)});
  const key=t.provider+':'+t.symbol+':'+iv;
  const c=await getBars(key),have=c?.bars?.length||0,want=keepFor(iv);
  if(have>0&&doneMap[key]!==have)doneMap[key]=have;   // stored = this pair has data (a source may offer less than the full depth)
  const enough=have>=want*0.6||have>0&&floored(key);
  if(c&&Date.now()-c.time<staleMs(iv)&&enough)return 'fresh';
  const deep=!enough,last=have?c.bars[have-1].time:0,ask=o=>loadCandles({symbol:t.symbol,provider:t.provider,interval:iv},getImports(),false,{...o,bulk:true});   // 2.8.63: bulk = no Toss (its rate limit is kept for the open chart)
  if(deepOnly&&!deep&&c)return 'fresh';
  let fresh=norm(await ask(deep?{count:want}:{count:0,since:Math.max(0,last-3*SEC[iv])})),filled=deep;
  if(!deep&&leavesHole(last,fresh,iv)){fresh=norm([...await ask({count:want}),...fresh]);filled=true;}
  const merged=norm([...(c?.bars||[]),...fresh]);if(!merged.length)throw Error('수신한 차트 자료가 없습니다');await putBars(key,merged,iv);doneMap[key]=merged.length;
  if(filled)markFloor(key,Math.min(merged.length,want),want);
  return 'saved';
 }
 async function run({manual=false}={}){
  if(running)return;const cfg=getSettings();setLevel(cfg.level);
  if(!downloadAllowed(cfg,netType(),manual)){status.message='Wi-Fi 연결을 기다립니다';emit();return;}
  if(!manual&&Date.now()<nextRun)return;
  if(onRunning(true)===false){status.message="화면을 켠 상태에서 다운로드를 시작해주세요";emit();return;}
  running=true;cancel=false;restart=false;
  try {
  const level=LEVELS[cfg.level]?cfg.level:2,cfgL=LEVELS[level];
  const targets=await buildTargets(level,getOwn());
  // Persist a cursor so a stopped run cannot starve the end of a large universe.
  const cursorKey='penny.prefCursor.v3.'+level;
  let cursor=Number(localStorage.getItem(cursorKey)||0)||0;
  const total=targets.reduce((n,t)=>n+cfgL.intervals.filter(iv=>supportedInterval(t,iv)).length,0);
  doneMap=readDone();
  const storedAtStart=new Set();for(const t of targets)for(const iv of cfgL.intervals){if(!supportedInterval(t,iv))continue;const k=t.provider+':'+t.symbol+':'+iv;if((doneMap[k]||0)>0)storedAtStart.add(k);}
  Object.assign(status,{running:true,done:storedAtStart.size,doneRun:0,total,failed:0,current:'',message:'',finishedAt:0,level});emit();
  // 일봉을 모든 종목에 먼저 받고(나침반·S&P 500 판정이 빨리 채워지도록) 그다음 주봉·1시간·15분
  const jobs=cfgL.intervals.flatMap(iv=>targets.filter(t=>supportedInterval(t,iv)).map(t=>({t,iv})));
  if(cursor>=jobs.length)cursor=0;
  let streak=0,interrupted=false;
  // 2.8.59: every run first brings the daily candles up to date (the compass reads them), then continues the cursor.
  // Before, the cursor walked daily → weekly → 1h → 15m (~2,800 jobs) and the S&P 500 dailies waited for the next lap, so the
  // compass judged on days-old data (seen: 11-06 on 11-17). A daily that is already fresh costs one local read, no request.
  const firstPass=new Set();
  for(const {t,iv} of jobs){
   if(iv!=='1d')break;
   if(cancel||!isActive()){interrupted=true;break;}
   if(!downloadAllowed(getSettings(),netType(),manual)){status.message='Wi-Fi가 끊겨 대기합니다 · 연결되면 이어서 받습니다';interrupted=true;break;}
   const k=t.provider+':'+t.symbol+':'+iv;firstPass.add(k);
   try{const r=await fetchInto(t,iv);streak=0;if(!storedAtStart.has(k)&&(doneMap[k]||0)>0){status.done++;storedAtStart.add(k);}if(r==='saved'){status.current=(t.name||t.symbol)+' · 일봉 최신';emit();await sleep(t.provider==='pc'?(/^\d/.test(t.symbol)||/^KOS/.test(t.symbol)?600:350):250);}}
   catch(e){status.failed++;streak++;status.message=String(e?.message||e).slice(0,90);}
   if(streak>=5){interrupted=true;status.message='연결 지연 · 1분 후 자동으로 이어서 받습니다';break;}
  }
  if(!interrupted)writeDone(doneMap);
  for(let n=0;n<jobs.length&&!interrupted;n++){
   if(cancel||!isActive()){interrupted=true;break;}
   if(!downloadAllowed(getSettings(),netType(),manual)){status.message='Wi-Fi가 끊겨 대기합니다 · 연결되면 이어서 받습니다';interrupted=true;break;}
   const i=(cursor+n)%jobs.length,{t,iv}=jobs[i],k=t.provider+':'+t.symbol+':'+iv;
   if(firstPass.has(k)){status.doneRun++;try{localStorage.setItem(cursorKey,String((i+1)%Math.max(1,jobs.length)));}catch{}continue;}   // already asked in the daily pass of this run
   status.current=(t.name||t.symbol)+' · '+iv;emit();
   try{const r=await fetchInto(t,iv);streak=0;status.doneRun++;if(!storedAtStart.has(k)&&(doneMap[k]||0)>0){status.done++;storedAtStart.add(k);}if(status.doneRun%10===0)writeDone(doneMap);if(r==='saved')await sleep(t.provider==='pc'?(/^\d/.test(t.symbol)||/^KOS/.test(t.symbol)?600:350):250);}
   catch(e){status.failed++;status.doneRun++;streak++;status.message=String(e?.message||e).slice(0,90);}
   try{localStorage.setItem(cursorKey,String((i+1)%Math.max(1,jobs.length)));}catch{}
   if(streak>=5){interrupted=true;status.message='연결 지연 · 1분 후 자동으로 이어서 받습니다';break;}
  }
  nextRun=Date.now()+retryDelay({failed:status.failed,interrupted});
  }finally{writeDone(doneMap);onRunning(false);running=false;Object.assign(status,{running:false,current:'',finishedAt:Date.now()});emit();if(restart){nextRun=0;void run();}}

 }
 /** Search results: the first few hits are fetched (daily, one page) so tapping one opens at once. */
 async function warm(items){
  for(const t of items.slice(0,4)){try{await fetchInto({symbol:t.symbol,provider:t.provider||'pc',name:t.name},'1d');}catch{}}
 }
 /** A just-opened symbol is deepened in the background (all intervals of the current level). */
 async function deepen(t){
  const cfg=getSettings();setLevel(cfg.level);if(running||!downloadAllowed(cfg,netType()))return;
  for(const iv of (LEVELS[cfg.level]||LEVELS[2]).intervals){if(running||!isActive())return;try{const r=await fetchInto(t,iv,{deepOnly:true});if(r==='saved')await sleep(400);}catch{return;}}
 }
 return {run,warm,deepen,networkChanged:()=>{nextRun=0;if(running){cancel=true;restart=true;}},stop:()=>{cancel=true;restart=false;},status:()=>({...status}),get running(){return running;}};
}
