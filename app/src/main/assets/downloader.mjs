import {createPrefetch} from './prefetch.mjs';
import {loadCandles} from './data.mjs';
import {normalizeBars} from './core.mjs';
try{
 const state=JSON.parse(localStorage.getItem('penny.android.v1')||'{}');
 const settings={on:true,level:2,wifi:true,...state.prefetch};
 const mix=JSON.parse(localStorage.getItem('penny.quoteMix.v1')||'{}');
 PennyNative.stockMix(mix.kr||'auto',mix.us||'auto');
 const pf=createPrefetch({getSettings:()=>settings,getOwn:()=>[...(state.watch||[]),...(state.recent||[])],getImports:()=>({}),loadCandles,normalizeBars,netType:()=>PennyNative.netType(),isActive:()=>true,onRunning:()=>true,onStatus:s=>{document.body.textContent=JSON.stringify(s);}});
 await pf.run({manual:true});
 localStorage.setItem('penny.backgroundDownload.v1',JSON.stringify({at:Date.now(),status:pf.status()}));
 PennyNative.downloadFinished(pf.status().failed>0);
}catch(error){try{localStorage.setItem('penny.backgroundDownload.v1',JSON.stringify({at:Date.now(),error:String(error?.message||error)}));}catch{}PennyNative.downloadFinished(true);}
