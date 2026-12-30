// PC 3.2.1 built-in indicators the phone did not have, so a PC chart that uses them shows the same on the phone
// (and they can be picked in the phone's indicator list):
//   • 이동평균 묶음 (ma-bundle)   — PC renderer/ma-bundle.mjs, same lines and defaults
//   • RS선 (rs-line)             — PC renderer/rs-line.mjs; the index's daily bars come from the phone's own data (no PC)
import {registerIndicator} from './vendor/openalgo-charts.mjs';

export const MA_BUNDLE_ID='ma-bundle',RS_LINE_ID='rs-line',BUILTIN_CATEGORY='Penny 내장';

// ---- 이동평균 묶음: up to ten moving averages in one indicator; turning a line on is how one is "added".
const MA_SLOTS=10,MA_DEFAULTS=[
 ['EMA',10,'#5fb3f9',true],['EMA',20,'#43c59e',true],['SMA',50,'#f0a35e',true],['SMA',150,'#c58af0',true],['SMA',200,'#e05d75',true],
 ['SMA',5,'#e8e8e8',false],['SMA',60,'#f2d16b',false],['SMA',100,'#8fd16b',false],['SMA',120,'#6bc5d1',false],['SMA',240,'#a0a0a0',false]];
const MA_TYPES=['SMA','EMA','WMA','SMMA'];
function average(close,type,len){
 const n=close.length,out=new Array(n).fill(null);if(!(len>=1))return out;
 if(type==='SMA'){let sum=0;for(let i=0;i<n;i++){sum+=close[i];if(i>=len)sum-=close[i-len];if(i>=len-1)out[i]=sum/len;}return out;}
 if(type==='WMA'){const d=len*(len+1)/2;for(let i=len-1;i<n;i++){let s=0;for(let k=0;k<len;k++)s+=close[i-k]*(len-k);out[i]=s/d;}return out;}
 // EMA and SMMA (RMA) start from the simple average of the first `len` bars
 const a=type==='EMA'?2/(len+1):1/len;let prev=null,sum=0;
 for(let i=0;i<n;i++){if(i<len){sum+=close[i];if(i===len-1){prev=sum/len;out[i]=prev;}continue;}prev=prev+a*(close[i]-prev);out[i]=prev;}
 return out;
}
function registerMaBundle(){
 const inputs=[],plots=[];
 for(let k=1;k<=MA_SLOTS;k++){
  const [type,length,color,on]=MA_DEFAULTS[k-1],group='선 '+k;
  inputs.push({key:'show'+k,type:'boolean',label:'표시',default:on,group},
   {key:'type'+k,type:'select',label:'종류',default:type,options:MA_TYPES.map(v=>({label:v,value:v})),group},
   {key:'length'+k,type:'number',label:'기간',default:length,min:1,max:1000,step:1,group},
   {key:'color'+k,type:'color',label:'색',default:color,group});
  plots.push({key:'ma'+k,type:'line',title:'MA '+k,colorKey:'color'+k,style:{lineWidth:1.5}});
 }
 registerIndicator({id:MA_BUNDLE_ID,name:'이동평균 묶음',category:'Trend',placement:'onchart',inputs,plots,
  calc:(bars,settings)=>{
   const n=bars?.length||0,close=(bars||[]).map(b=>b.close),out={};
   for(let k=1;k<=MA_SLOTS;k++){const d=MA_DEFAULTS[k-1],on=settings?.['show'+k]??d[3];
    out['ma'+k]=on?average(close,MA_TYPES.includes(settings?.['type'+k])?settings['type'+k]:d[0],Math.round(Number(settings?.['length'+k]??d[1]))):new Array(n).fill(null);}
   return out;
  }});
}

// ---- RS선: close ÷ index close, 100 at the first bar. The calc only gets the chart's bars, so the index's daily bars
// are loaded here (kept 30 minutes) and the RS lines on the chart are asked to recompute once they arrive.
const RS_INDEXES=['auto','SPY','QQQ','KOSPI','KOSDAQ'],RS_FRESH=30*60e3,rsCache=new Map();
function registerRsLine({indexDaily,autoIndex,refresh}){
 const indexBars=ix=>{
  const hit=rsCache.get(ix);if(hit?.bars&&Date.now()-hit.at<RS_FRESH)return hit.bars;
  if(!hit?.loading){const entry={bars:hit?.bars||null,at:hit?.at||0,loading:true};rsCache.set(ix,entry);
   Promise.resolve().then(()=>indexDaily(ix))
    .then(rows=>{const list=(rows||[]).filter(b=>Number.isFinite(b?.close)&&b.close>0).sort((a,b)=>a.time-b.time);if(list.length){entry.bars=list;entry.at=Date.now();}})
    .catch(()=>{}).finally(()=>{entry.loading=false;if(entry.bars)refresh();});}
  return hit?.bars||null;
 };
 registerIndicator({id:RS_LINE_ID,name:'RS선 (지수 대비 상대강도)',category:'Trend',placement:'pane',
  inputs:[
   {key:'index',type:'select',label:'비교 지수',default:'auto',options:RS_INDEXES.map(v=>({label:v==='auto'?'자동 (국내 KOSPI·KOSDAQ / 해외 SPY)':v,value:v}))},
   {key:'color',type:'color',label:'선 색',default:'#4fc3f7'}],
  plots:[{key:'rs',type:'line',title:'RS',colorKey:'color',style:{lineWidth:2}}],
  calc:(bars,settings,state,context)=>{
   const n=bars?.length||0,out={rs:new Array(n).fill(null)};if(n<2)return out;
   const ix=settings?.index&&settings.index!=='auto'?settings.index:autoIndex(context?.symbol);if(!ix)return out;
   const list=indexBars(ix);if(!list)return out;
   // index bar for each chart bar: the last index close at or before the bar (12 h of slack for daily bars stamped in UTC)
   let j=0,base=null;
   for(let i=0;i<n;i++){
    const t=bars[i].time+12*3600;while(j+1<list.length&&list[j+1].time<=t)j++;
    if(list[j].time>t||!(bars[i].close>0))continue;
    const ratio=bars[i].close/list[j].close;if(base==null)base=ratio;out.rs[i]=+(ratio/base*100).toFixed(3);
   }
   return out;
  },
  __pennyCache:true});
}

/** indexDaily(ix) -> daily bars of SPY / QQQ / KOSPI / KOSDAQ; autoIndex(symbol) -> index or null; refresh() recomputes RS lines. */
export function registerPcBuiltins(deps){
 const failed=[];
 for(const [name,fn] of [['ma-bundle',registerMaBundle],['rs-line',()=>registerRsLine(deps)]])try{fn();}catch(e){failed.push(name+': '+(e?.message||e));}
 return failed;
}
