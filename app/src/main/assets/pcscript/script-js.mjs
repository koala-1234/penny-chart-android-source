// JavaScript indicators (and Pine indicators compiled to JavaScript by renderer/pine). The code runs only inside renderer/script-runner.html
// (a sandboxed iframe + Worker, see that file): it never sees the app, the network or the order bridge, and an endless loop is stopped after 6 s.
// Besides plain lines a script can emit boxes, lines, markers, labels, bar colours and per-bar coloured lines; the engine draws the lines,
// renderer/script-objects.mjs paints the rest over the price pane.
// The chart asks for indicator values synchronously, so the first draw of new bars shows the previous values (or nothing);
// when the runner answers, the chart instances of that indicator are told to recompute and pick up the stored result.
import {beginScriptTask} from './script-progress.mjs';
import { registerIndicator, getIndicator } from '../vendor/openalgo-charts.mjs';
const fetchSecurity=async()=>null,emptyColumns=()=>({time:[],open:[],high:[],low:[],close:[],volume:[]});   // phone: no other-symbol requests
import { alignedColor, overlayPlot } from './script-geometry.mjs';

export const JS_LIMITS = { chars: 20000, plots: 64 };
const READY_TIMEOUT = 8000, MIN_GAP = 2500, MIN_GAP_LIVE = 4000;
let frame = null, ready = null, seq = 0;
const waiting = new Map();

function runner() {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
    const timer = setTimeout(() => { ready = null; frame.remove(); reject(new Error('스크립트 실행기를 열지 못했습니다.')); }, READY_TIMEOUT);
    addEventListener('message', e => {
      if (!frame || e.source !== frame.contentWindow || !e.data) return;
      if (e.data.pennyScript === 'ready') { clearTimeout(timer); resolve(frame); }
      if (e.data.pennyScript === 'result') { const w = waiting.get(e.data.id); if (w) { waiting.delete(e.data.id); w(e.data); } }
    });
    document.body.append(frame);
    frame.src = new URL('./runner.html', import.meta.url).href;
  });
  return ready;
}

const columns = bars => {
  const n = bars.length, c = { time: new Float64Array(n), open: new Float64Array(n), high: new Float64Array(n), low: new Float64Array(n), close: new Float64Array(n), volume: new Float64Array(n) };
  for (let i = 0; i < n; i++) { const b = bars[i]; c.time[i] = Number(b.time); c.open[i] = Number(b.open); c.high[i] = Number(b.high); c.low[i] = Number(b.low); c.close[i] = Number(b.close); c.volume[i] = Number(b.volume); }
  return c;
};

export class JsScriptError extends Error { constructor(message, line) { super((line ? line + '번째 줄: ' : '') + message); this.line = line || 0; } }

// Run code over bars → {name, overlay, plots:[{type,title,color,width,style,alpha,values,colors?}], objects:{boxes,lines,labels,markers,fills,alerts,barcolor,bgcolor}, inputs:[...]}
// opts.pine = a compiled Pine program (instead of code); opts.inputs = the indicator settings.
export async function runJs(code,bars,opts={}){const finish=opts.background?()=>{}:beginScriptTask(opts.noFetch?'코드 검사 중…':'지표 계산 중…');try{return await executeJs(code,bars,opts);}finally{finish();}}
async function executeJs(code, bars, opts = {}) {
  const pine = opts.pine;
  if (pine === undefined) {
    if (typeof code !== 'string' || !code.trim()) throw new JsScriptError('코드가 비어 있습니다.');
    if (code.length > JS_LIMITS.chars) throw new JsScriptError('코드가 너무 깁니다(최대 ' + JS_LIMITS.chars + '자).');
  } else if (typeof pine !== 'string' || !pine) throw new JsScriptError('변환된 코드가 비어 있습니다.');
  const f = await runner(), data = columns(bars), symbol = opts.symbol !== undefined ? opts.symbol : chartSymbol();
  const security = {}, missing = [];
  // request.security: the run answers {needs:[{symbol,tf}]} until every other series it asked for has been supplied (at most 3 rounds)
  for (let round = 0; round < 4; round++) {
    const id = ++seq, answer = new Promise(resolve => waiting.set(id, resolve));
    f.contentWindow.postMessage({ pennyScript: 'run', id, code: pine === undefined ? code : undefined, pine, inputs: opts.inputs || {}, bars: data, security, symbol: symbol || undefined }, '*');
    const r = await answer;
    if (!r.ok) throw new JsScriptError(r.error || '스크립트 오류', r.line);
    if (!r.needs) { if (missing.length) r.data.securityMissing = missing; return r.data; }
    await Promise.all(r.needs.map(async n => {
      const key = n.symbol + '|' + n.tf;
      if (security[key]) return;
      let cols = null;
      if (!opts.noFetch) { try { cols = await fetchSecurity({ symbol: n.symbol, tf: n.tf, chartSymbol: symbol, chartBars: bars }); } catch { cols = null; } }
      if (!cols) { cols = emptyColumns(); if (!opts.noFetch) missing.push(n.symbol + ' ' + n.tf); }
      security[key] = cols;
    }));
  }
  throw new JsScriptError('request.security 가 요청하는 자료가 계속 바뀌어 계산을 끝내지 못했습니다.');
}
const chartSymbol = () => { try { return window.PennyApp?.getState?.().symbol || ''; } catch { return ''; } };

// a script that calls one of the object APIs needs the overlay even if its conditions are not met on the sample bars
const OBJECT_CALLS = /(^|[^.\w])(box|marker|label|barColor|bgColor|fill)\s*\(|(^|[^.\w])line\s*\(|colors\s*:/;
const SAMPLE = Array.from({ length: 300 }, (_, i) => { const c = 100 + Math.sin(i / 6) * 8 + i * 0.1; return { time: 1700000000 + i * 86400, open: c - 0.5, high: c + 1.5, low: c - 1.5, close: c, volume: 1000 + (i % 7) * 50 }; });
// Check on sample bars; the result describes the plots and inputs so the indicator can be registered without running again at start-up.
export async function checkJs(code, opts = {}) {
  const r = await runJs(code, SAMPLE, { noFetch: true, ...opts });
  const o = r.objects || {};
  return {
    name: r.name, placement: r.overlay ? 'onchart' : 'pane',
    plots: r.plots.map(p => ({ title: p.title, type: p.type, color: p.color, width: p.width, style: p.style, alpha: p.alpha, colored: Array.isArray(p.colors), hidden: !!p.hidden, forceOverlay: !!p.forceOverlay })),
    inputs: r.inputs || [],
    objects: { polys: (o.polys || []).length, boxes: (o.boxes || []).length, lines: (o.lines || []).length, markers: (o.markers || []).length, labels: (o.labels || []).length, barcolor: !!o.barcolor, bgcolor: !!o.bgcolor, fills: (o.fills || []).length, tables: (o.tables || []).length, strategy: !!r.strategy },
    empty: !!r.empty, notices: Array.isArray(r.notices) ? r.notices : [],
    usesObjects: OBJECT_CALLS.test(String(code || '')) || !!((o.boxes || []).length || (o.polys || []).length || (o.lines || []).length || (o.markers || []).length || (o.labels || []).length || o.barcolor || o.bgcolor || (o.fills || []).length || (o.tables || []).length || (o.candles || []).length || !!r.strategy || r.plots.some(p => Array.isArray(p.colors) || p.forceOverlay || overlayPlot(p)))
  };
}

const keyOf = (bars, inputs, withoutVolume=false) => bars.length + '|' + bars[0]?.time + '|' + bars.at(-1)?.time + '|' + bars.at(-1)?.open + ',' + bars.at(-1)?.high + ',' + bars.at(-1)?.low + ',' + bars.at(-1)?.close + '|' + (withoutVolume?'':bars.at(-1)?.volume) + '|' + JSON.stringify(inputs);
const sameStart = (key, bars) => key.split('|')[1] === String(bars[0]?.time);
const barsKeyOf = bars => keyOf(bars, {}).slice(0, -2);   // the part of the key that describes the bars (everything before the settings)
// An input value coming from the settings dialog / the AI tool / a saved chart: numbers are forced into the declared range (and to whole numbers for int inputs),
// a value that is not a number at all falls back to the default (undefined). Exported for the tests.
export function sanitizeInput(def, v) {
  if (!def || v === undefined || v === null) return v;
  if (def.type === 'number') {
    let n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v);
    if (!Number.isFinite(n)) return undefined;
    if (def.int) n = Math.round(n);
    if (Number.isFinite(def.min) && n < def.min) n = def.min;
    if (Number.isFinite(def.max) && n > def.max) n = def.max;
    return n;
  }
  if (def.type === 'boolean') return !!v;
  return v;
}
function fit(out, n) {
  const r = {};
  for (const [k, v] of Object.entries(out)) r[k] = v.length === n ? v : v.length > n ? v.slice(v.length - n) : [...new Array(n - v.length).fill(null), ...v];
  return r;
}
// meta.inputs (what the script declared) -> the engine's input definitions (shown in the indicator's settings dialog)
const engineInputs = list => (list || []).map(i => {
  const base = { key: i.key, label: i.label || i.key, default: i.default, group: i.group || 'Inputs' };
  if (i.type === 'boolean') return { ...base, type: 'boolean' };
  if (i.type === 'color') return { ...base, type: 'color' };
  if (i.type === 'number' || i.type === 'int' || i.type === 'float') return { ...base, type: 'number', min: i.min, max: i.max, step: i.step, ...(i.int ? { int: true } : {}) };
  if (Array.isArray(i.options) && i.options.length) return { ...base, type: 'select', options: i.options.map(o => (typeof o === 'object' ? o : { label: String(o), value: o })) };
  return null; // free text inputs are not editable in the dialog; the default stays in effect
}).filter(Boolean);

// Objects of the latest run per indicator, for the overlay: scriptObjectStore(indicatorId).get(bars, settings) -> objects | null
const stores = new Map();
const registeredPrograms = new Map();
export const scriptObjectStore = indicatorId => stores.get(indicatorId) || null;

export function registerJs({ id, name, code, pine, meta }, indicatorId) {
  if (!meta?.plots?.length) throw new Error('먼저 저장해서 스크립트를 확인하세요.');
  if (meta.plots.some(overlayPlot)) meta.usesObjects = true;   // scripts saved before dots / step lines were painted by the overlay
  const metadata=JSON.stringify({...meta,name:null}),previous=registeredPrograms.get(indicatorId);
  // A chart instance holds the registered calculator. Replacing only its
  // object store on an identical registration disconnects its drawings forever.
  if(previous&&previous.code===code&&previous.pine===pine&&previous.metadata===metadata){
    // Renaming changes presentation only; keep the calculator and drawing store.
    const def=getIndicator(indicatorId),title=(meta.name||name||id).slice(0,30);
    if(previous.name===name&&def.name===title)return indicatorId;
    if(def)def.name=title;
    const store=stores.get(indicatorId);if(store)store.meta.name=meta.name;
    previous.name=name;
    for(const c of window.grid?.cells?.()||[])for(const ind of c.widget?.chart?.indicators?.()||[])if(ind.indicatorId===indicatorId){ind.name=title;ind._legend?.setOptions({title});}
    return indicatorId;
  }
  // plot(force_overlay = true) of a pane script lives on the price chart (drawn by script-objects.mjs): it must not be a pane series, or its price-sized
  // values stretch the pane's scale and flatten the oscillator
  const idxs = meta.plots.map((_, i) => i).filter(i => !(meta.placement !== 'onchart' && meta.plots[i].forceOverlay));
  if (!idxs.length) meta.plots.forEach((_, i) => idxs.push(i));
  const keyFor=(bars,inputs)=>keyOf(bars,inputs,meta.volumeIndependent===true);
  const results = new Map(), pending = new Map(), keys = idxs.map(i => 'p' + i);
  let latestPlots = [];   // plots (with per-bar colour arrays) of the newest finished run, read by the histogram colorBy below
  const empty = n => Object.fromEntries(keys.map(k => [k, new Array(n).fill(null)]));
  const inputsOf = settings => { const o = {}; for (const i of meta.inputs || []) if (settings && settings[i.key] !== undefined) { const v = sanitizeInput(i, settings[i.key]); if (v !== undefined) o[i.key] = v; } return o; };
  // Every request gets a sequence number; a result is only kept (and only used as the stand-in while newer settings are computed) if no newer request has been answered before it.
  let activeKey=null;
  let running = false, lastEnd = 0, timer = 0, lastSig = '', changed = true, lastDur = 0, lastLen = 0, lastTime = 0, reqSeq = 0, version = 0;
  const latest = (bars,inputs) => { let best = null; for (const [k, r] of results) if (!r.failed && sameStart(k, bars) && (inputs===undefined||r.inputsKey===JSON.stringify(inputs)) && (!best || r.gen >= best.gen)) best = r; return best; };
  // what the chart shows until this request's own result arrives (or when it failed): the same settings if computed before, else the newest result of any settings - never a blank overlay
  const shown = (bars, inputs) => latest(bars, inputs) || latest(bars);
  const refreshCharts = () => {
    for (const c of window.grid?.cells?.() || []) for (const ind of c.widget?.chart?.indicators?.() || []) if (ind.indicatorId === indicatorId) { try { ind.setSettings({}); } catch { /* chart closing */ } }
  };
  // A live chart changes its last bar on every tick; recomputing a whole script that often flickers the chart and burns the CPU.
  // Runs are spaced by MIN_GAP (the newest bars win) and the previous result keeps being shown in between.
  async function pump() {
    if (running || !pending.size || timer) return;
    const next = pending.values().next().value, sameBar = next && next.bars.length === lastLen && next.bars.at(-1)?.time === lastTime;
    // the spacing only protects against a live feed: a settings change, or a history load that changes the number of bars a lot, is computed at once
    const live = next && !next.now && Math.abs(next.bars.length - lastLen) <= 1;
    // the forming bar only ticks: run at most every few seconds (and never more than ~25% of the time); a new bar is picked up quickly
    const gap = sameBar ? Math.max(MIN_GAP_LIVE, lastDur * 4) : Math.max(MIN_GAP, lastDur * 2), wait = lastEnd + gap - Date.now();
    if (wait > 0 && live && [...results.keys()].some(k => sameStart(k, next.bars))) { timer = setTimeout(() => { timer = 0; void pump(); }, wait); return; }
    running = true; window.__scriptRuns = (window.__scriptRuns || 0) + 1; const t0 = Date.now();
    const [key, job] = pending.entries().next().value;
    pending.delete(key);activeKey=key;
    try {
      const r = await runJs(code, job.bars, { pine, inputs: job.inputs, background:!!latest(job.bars,job.inputs)&&!job.now }), out = {};
      // a plot the script hides (display.none / data window) is not drawn, so its values must not stretch the pane's scale either (a hidden 0..360 phase would flatten a -1..1 sine wave);
      // fill() reads the full values from r.plots below, not from this engine series
      idxs.forEach(i => { out['p' + i] = !r.plots[i]?.hidden && r.plots[i]?.values || new Array(job.bars.length).fill(null); });
      latestPlots = r.plots;
      // Compare the complete drawing result, not just object counts / the last 40 values.
      const sig=JSON.stringify([out,r.plots,r.objects,r.strategy,r.securityMissing,r.notices,r.empty]);
      const previousResult=latest(job.bars,job.inputs);
      changed=job.now||!previousResult||previousResult.sig!==sig;
      const old = results.get(key);
      const notices=Array.isArray(r.notices)?r.notices:[];
      if(r.empty&&!notices.length)notices.push({level:'info',text:'불러온 '+job.bars.length+'개 봉에서 표시 조건을 만족하는 구간이 없습니다.'});
      if (!old || old.failed || old.gen <= job.gen) results.set(key, { out, objects: r.objects || null, plots: r.plots, strategy: r.strategy || null, missing: r.securityMissing || null, notices, inputsKey:JSON.stringify(job.inputs),sig, gen: job.gen, ver: changed?++version:previousResult.ver });
    } catch (e) {   // the script window shows the error; the chart keeps showing the last good result (see latest()) instead of going blank
      changed = true; const old = results.get(key);
      if (!old || old.gen <= job.gen) results.set(key, { out: empty(job.bars.length), objects: null, plots: [], failed: true, notices: [{ level: 'error', text: '스크립트 오류: ' + String(e && e.message || e).slice(0, 200) }], gen: job.gen, ver: ++version });
    }
    while (results.size > 16) results.delete(results.keys().next().value);
    activeKey=null;running = false; lastEnd = Date.now(); lastDur = lastEnd - t0; lastLen = job.bars.length; lastTime = job.bars.at(-1)?.time;
    if (changed) refreshCharts();   // an identical result (a tick that changed nothing the script draws) needs no redraw
    void pump();
  }
  const def = {
    id: indicatorId, name: (meta.name || name || id).slice(0, 30), category: 'Script', placement: meta.placement, inputs: engineInputs(meta.inputs),
    plots: idxs.map(i => { const p = meta.plots[i], key = 'p' + i;
      // (dots and step lines are painted by the overlay, see script-geometry overlayPlot: the engine's plain line for them is invisible)
      const def = { key, type: p.type, title: p.title, colorKey: null, style: { color: p.hidden || overlayPlot(p) ? 'rgba(0,0,0,0)' : p.color, lineWidth: p.hidden ? 1 : p.width } };
      // per-bar colours of a histogram / columns plot (plot(..., color = cond ? a : b, style = plot.style_columns)) or of a line plot (plot(x, color = cond ? a : b)): the engine asks for the colour of each bar.
      // Whether a plot is bar-coloured is only known from the real run (the check run on sample bars may not see it), so every visible plot asks; no colour = the plot's own colour
      if (!p.hidden) def.colorBy = ({ index, values }) => {
        const cs = latestPlots[i] && latestPlots[i].colors;   // the newest result is aligned to the right end of the chart's bars
        const col = cs ? alignedColor(cs, values && values[key] ? values[key].length : cs.length, index) : undefined;
        return col === undefined && cs ? 'rgba(0,0,0,0)' : col;   // a bar whose colour is na is not drawn
      };
      return def; }),
    calc: (bars, settings) => {
      if (!Array.isArray(bars) || !bars.length) return empty(0);
      const inputs = inputsOf(settings), key = keyFor(bars, inputs), hit = results.get(key);
      if (hit && !hit.failed) return hit.out;
      if (hit && hit.failed && Date.now() - lastEnd < 10000) { const prev = shown(bars,inputs); return prev ? fit(prev.out, bars.length) : hit.out; }   // a failed run is not repeated at once
      // same bars, other settings = the user changed a setting: no waiting for the live-feed spacing and a full repaint afterwards
      if(activeKey===key){const prev=shown(bars,inputs);return prev?fit(prev.out,bars.length):empty(bars.length);}
      const bk = keyFor(bars,{}).slice(0,-2), now = [...results.keys()].some(k => k.startsWith(bk) && k !== key) || [...pending.keys()].some(k => k.startsWith(bk) && k !== key);
      for (const k of pending.keys()) if (sameStart(k, bars)) pending.delete(k); // only the newest bars of a chart matter
      pending.set(key, { bars: bars.slice(), inputs, gen: ++reqSeq, now });
      void pump();
      const prev = shown(bars,inputs); if (prev) return fit(prev.out, bars.length); // previous values until the new ones arrive
      return empty(bars.length);
    },
    __pennyCache: true // indicator-cache.mjs must not wrap it: this calc keeps its own results
  };
  registerIndicator(def);
  stores.set(indicatorId, {
    meta,
    // the stored result for exactly these bars and settings (null while the runner is still working)
    // (when the newest bars are still being computed the previous result of the same chart is returned, so the overlay never blanks out)
    get: (bars, settings) => {
      let v = results.get(keyFor(bars, inputsOf(settings)));
      if (!v || v.failed) v = shown(bars,inputsOf(settings)) || (v && v.failed ? v : null);
      return v ? { objects: v.objects, plots: v.plots, strategy: v.strategy, missing: v.missing, notices: v.notices || [], ver: v.ver } : null;
    }
  });
  registeredPrograms.set(indicatorId,{code,pine,name,metadata});
  return indicatorId;
}

export const JS_EXAMPLES = [
  { name: '이동평균 교차', code: '// 20일선과 60일선\nindicator("MA 교차", { overlay: true });\nplot(ta.ema(close, 20), "빠른선", "#ffd23f", 2);\nplot(ta.ema(close, 60), "느린선", "#4f8cff", 2);\n' },
  { name: 'MACD', code: 'indicator("내 MACD");\nconst m = ta.macd(close, 12, 26, 9);\nplot(m.macd, "MACD", "#4f8cff");\nplot(m.signal, "Signal", "#ff9f40");\nhist(m.hist, "Hist", "#26a69a");\n' },
  { name: '볼린저 밴드', code: 'indicator("볼린저", { overlay: true });\nconst b = ta.bb(close, 20, 2);\nplot(b.upper, "상단", "#ef5350");\nplot(b.basis, "중심", "#9aa3b5");\nplot(b.lower, "하단", "#26a69a");\n' },
  { name: 'RSI 과열', code: 'indicator("RSI");\nplot(ta.rsi(close, 14), "RSI", "#a77bff", 2);\nhline(70, "과열", "#ef5350");\nhline(30, "과매도", "#26a69a");\n' },
  { name: '거래량 급증 (반복문)', code: '// 평범한 JS 반복문도 됩니다\nindicator("거래량 배수");\nconst avg = ta.sma(volume, 20);\nconst ratio = [];\nfor (let i = 0; i < close.length; i++) {\n  ratio.push(avg[i] ? volume[i] / avg[i] : NaN);\n}\nhist(ratio, "20일 평균 대비", "#5ad1ff");\nhline(3, "3배", "#ef5350");\n' },
  { name: '돌파 박스·마커·캔들 색 (설정 가능)', code: '// 박스·선·마커·라벨·캔들 색을 쓰는 지표: 20봉 신고가/신저가 돌파\nindicator("20봉 돌파", { overlay: true });\nconst len = input("기간", 20, { min: 2 });\nconst up = input("상승 색", "#00ffbb"), dn = input("하락 색", "#ff1100");\nconst hh = ta.highest(high, len), ll = ta.lowest(low, len);\nconst cols = new Array(close.length).fill(null);\nfor (let i = len; i < close.length; i++) {\n  if (close[i] > hh[i - 1]) { marker(i, { shape: "triangleup", position: "below", color: up, size: "small", text: "돌파" }); cols[i] = up; }\n  else if (close[i] < ll[i - 1]) { marker(i, { shape: "triangledown", position: "above", color: dn, size: "small" }); cols[i] = dn; }\n}\nplot(hh, "신고가선", up, 1);\nplot(ll, "신저가선", dn, 1);\nbarColor(cols);\n' }
];

export const JS_HELP = [
  '평범한 JavaScript 입니다. 봉 자료는 배열이고, 선은 배열(봉 개수와 같은 길이)로 그립니다. 샌드박스에서 실행되며 인터넷·파일·앱 기능은 쓸 수 없고 6초 안에 끝나야 합니다.',
  '설정: indicator("이름", { overlay: true })  ·  overlay 를 빼면 아래 창에 그립니다 (박스·마커는 가격 차트 위에서만)',
  '입력값: const n = input("기간", 20, { min: 1, step: 1 }) · input("색", "#ff0000") · input("사용", true) → 지표 설정창에서 바꿀 수 있습니다',
  '선: plot(배열, "이름", "#색", 굵기, { colors: 봉별 색 배열, style: "line|linebr|stepline|circles|cross|area" }) · hist(배열, "이름", "#색") · hline(숫자, "이름", "#색") · fill(plot1, plot2, "#색", 투명도) (선 최대 16개)',
  '박스: box(왼쪽봉번호, 오른쪽봉번호, 위가격, 아래가격, { borderColor, borderAlpha, borderWidth, borderStyle: "solid|dashed|dotted", bgColor, bgAlpha, text }) · 봉번호는 0부터, 오른쪽 끝 다음 봉도 가능',
  '선분: line(x1봉, y1가격, x2봉, y2가격, { color, alpha, width, style, extend: "none|left|right|both" })',
  '마커: marker(봉번호, { shape: "circle|square|diamond|triangleup|triangledown|arrowup|arrowdown|cross|xcross|flag|char", char: "▽", position: "above|below|absolute", price, color, size: "tiny|small|normal|large", text })',
  '글자: label(봉번호, 가격, "글자", { color, textColor, size, style: "up|down|left|right|center" })',
  '캔들·배경 색: barColor(봉별 색 배열 또는 i => 색) · bgColor(색 배열 또는 i => 색, 투명도)  (색이 없는 봉은 null)',
  '안내: notice("글자", "info"|"warn"|"error") → 차트 왼쪽 위와 이 창에 안내 문구를 보여 줍니다(예: "일봉에서만 동작합니다")',
  '자료: open high low close volume time hl2 hlc3 ohlc4 (숫자 배열) · bars ([{time,open,high,low,close,volume}])',
  '지표: ta.sma ema wma rma hma rsi stdev highest lowest sum change(x,n) atr(n) tr() barssince(조건배열) pivothigh(왼쪽,오른쪽) pivotlow crossover crossunder · ta.macd(src,12,26,9) → {macd,signal,hist} · ta.bb(src,20,2) → {upper,basis,lower}',
  '도우미: series(i => 식) 로 숫자 배열 만들기 · math.add sub mul div max min abs (배열·숫자) · nz(x, 0) · na(v)',
  '값이 없는 곳은 NaN(또는 null). 상태가 필요한 계산(박스가 늘어나다 돌파 때 닫히는 식)은 for 문으로 직접 쓰면 됩니다.'
];

// For other AI tools: paste this and ask for an indicator.
export const JS_SPEC = [
  'Penny Chart 지표 스크립트(JavaScript) 규칙입니다. 이 규칙대로 코드만 작성해 주세요.',
  '- 코드는 함수 본문처럼 위에서 아래로 실행됩니다. import/export, 인터넷(fetch), DOM, 파일은 쓸 수 없습니다. 6초 안에 끝나야 합니다. 상태가 필요하면 for 문과 let 변수로 직접 계산하세요.',
  '- 주어지는 변수: open, high, low, close, volume, time, hl2, hlc3, ohlc4 (모두 봉 순서대로 된 숫자 배열, 과거→최신), bars ([{time,open,high,low,close,volume}]).',
  '- indicator("이름", { overlay: true|false }) 로 이름과 위치를 정합니다 (overlay: true = 가격 차트 위, false = 아래 창). 박스·선분·마커·글자·캔들 색은 overlay: true 일 때만 보입니다.',
  '- 입력값: input("이름", 기본값, { min, max, step, options:[...], key:"영문키" }) 가 현재 값을 돌려줍니다(숫자·true/false·"#rrggbb" 색·options 가 있으면 목록). 사용자가 지표 설정창에서 바꿀 수 있으니 기간·색은 하드코딩하지 말고 input 으로 받으세요.',
  '- 선: plot(배열, "이름", "#rrggbb", 굵기1~4, { colors: 봉별 색 배열(없으면 null), style: "line"|"linebr"|"stepline"|"circles"|"cross"|"area" }), hist(배열, "이름", "#rrggbb"), hline(숫자, "이름", "#rrggbb"), fill(plot반환값1, plot반환값2, "#rrggbb", 투명도0~1). 배열 길이는 봉 개수(close.length)와 같아야 하고, 값이 없는 곳은 NaN. 선은 최대 16개.',
  '- 박스: box(왼쪽봉, 오른쪽봉, 위가격, 아래가격, { borderColor, borderAlpha, borderWidth, borderStyle:"solid"|"dashed"|"dotted", bgColor, bgAlpha, text }). 봉 번호는 0 부터(close 배열의 인덱스)이고 마지막 봉 다음(close.length)도 쓸 수 있습니다. 최대 500개.',
  '- 선분: line(x1봉, y1가격, x2봉, y2가격, { color, alpha, width, style, extend:"none"|"left"|"right"|"both" }) 최대 500개.',
  '- 마커: marker(봉번호, { shape:"circle"|"square"|"diamond"|"triangleup"|"triangledown"|"arrowup"|"arrowdown"|"cross"|"xcross"|"flag"|"char", char:"▽", position:"above"|"below"|"absolute", price, color, size:"tiny"|"small"|"normal"|"large", text }) 최대 5000개. position "absolute" 는 price 위치.',
  '- 글자: label(봉번호, 가격, "글자(60자)", { color, textColor, size, style }) 최대 500개.',
  '- 캔들·배경 색: barColor(봉별 색 배열 또는 i => 색), bgColor(색 배열 또는 i => 색, 투명도).',
  '- 제공 함수 (Pine Script 의 ta.* 와 같은 뜻, 결과는 배열): ta.sma(x,n) ta.ema(x,n) ta.wma(x,n) ta.rma(x,n) ta.hma(x,n) ta.rsi(x,n) ta.stdev(x,n) ta.highest(x,n) ta.lowest(x,n) ta.sum(x,n) ta.change(x,n=1) ta.atr(n) ta.tr() ta.barssince(조건배열) ta.pivothigh(왼쪽,오른쪽) ta.pivotlow(왼쪽,오른쪽) (확정되는 봉 위치에 값) ta.crossover(a,b) ta.crossunder(a,b) (true/false 배열) ta.macd(x,12,26,9) → {macd,signal,hist} ta.bb(x,20,2) → {upper,basis,lower}.',
  '- 도우미: series(i => 값) 은 i 번째 봉의 값을 모아 숫자 배열을 만듭니다. math.add/sub/mul/div/max/min(a,b) 는 배열끼리(또는 숫자) 계산, math.abs(x). nz(x,0) 은 NaN 을 0으로.',
  '- 예시(돌파 박스·마커·캔들 색, 설정 가능):',
  JS_EXAMPLES.at(-1).code
].join('\n');

// Penny Script never contains these; JavaScript nearly always does.
export const looksLikeJs = code => /\b(const|let|var|function|return)\b|=>|;\s*$|\bindicator\s*\(|\bta\.|\bmath\./m.test(String(code || ''));
