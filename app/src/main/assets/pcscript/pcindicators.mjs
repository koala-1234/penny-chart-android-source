// The PC's indicator set on the phone: the saved indicator template and the script indicators it uses
// (Pine/JavaScript/Penny Script from the PC). Scripts run in the sandboxed runner (runner.html), never in the app page.
import {compilePine} from './pine/index.mjs';
import {registerJs} from './script-js.mjs';
import {registerScript,scriptIndicatorId} from './script-engine.mjs';

const KEY='penny.pcscripts.v1';
export const loadStored=()=>{try{const v=JSON.parse(localStorage.getItem(KEY)||'null');return v&&Array.isArray(v.scripts)?v:{scripts:[],map:null};}catch{return {scripts:[],map:null};}};
export const store=(scripts,map)=>{try{localStorage.setItem(KEY,JSON.stringify({scripts,map}));return true;}catch{return false;}};

// PC chart panes -> which indicators each symbol had. charts = the PC's saved workspace tabs ("desktop.workspaces.v1") and their grids ("oac-widget:...:grid").
// A symbol takes the indicators of the first pane showing it (the active tab and its active pane first); fallback = the first pane that uses a script indicator.
export function buildMap(charts){
 const parse=t=>{try{return JSON.parse(t);}catch{return null;}};
 const ws=parse(charts['desktop.workspaces.v1']||'null'),tabs=Array.isArray(ws?.tabs)?ws.tabs.slice():[];
 tabs.sort((a,b)=>(b.id===ws?.active)-(a.id===ws?.active));
 const grids=[];
 for(const t of tabs){const key=Object.keys(charts).find(k=>k.endsWith('-'+t.id+':grid')&&k.includes('desktop-toss-'))||Object.keys(charts).find(k=>k.endsWith('-'+t.id+':grid'));const g=key&&parse(charts[key]);if(g&&Array.isArray(g.panes))grids.push(g);}
 if(!grids.length)for(const [k,v] of Object.entries(charts)){if(!k.endsWith(':grid'))continue;const g=parse(v);if(g&&Array.isArray(g.panes))grids.push(g);}
 const bySymbol={};let fallback=null,anyScript=null;
 for(const g of grids){
  const panes=g.panes.slice().sort((a,b)=>(b.id===g.activePaneId)-(a.id===g.activePaneId));
  for(const p of panes){
   const list=(p.chart?.indicators||[]).filter(i=>i&&typeof i.indicatorId==='string').map(i=>({id:i.indicatorId,settings:i.settings||{},paneIndex:i.paneIndex|0,visible:i.visible!==false}));
   if(!list.length||!p.symbol)continue;
   const sym=String(p.symbol).toUpperCase();if(!bySymbol[sym])bySymbol[sym]=list;
   if(!anyScript&&list.some(i=>i.id.startsWith('script-')))anyScript=list;
   if(!fallback)fallback=list;
  }
 }
 return {bySymbol,fallback:anyScript||fallback};
}

export function registerAll(scripts){
 const failed=[];
 for(const s of scripts||[]){
  try{
   if(!s||typeof s.id!=='string'||typeof s.code!=='string')continue;
   if(s.lang==='pine'&&s.meta?.plots?.length){const c=compilePine(s.code);if(!c.ok)throw Error(c.diagnostics.map(d=>d.line+': '+d.message).join('; '));registerJs({id:s.id,name:s.name,pine:c.js,meta:{...s.meta,volumeIndependent:c.meta.volumeIndependent}},scriptIndicatorId(s.id));}
   else if((s.lang==='js'||s.lang==='pine')&&s.meta?.plots?.length)registerJs({id:s.id,name:s.name,code:s.code,meta:s.meta},scriptIndicatorId(s.id));
   else registerScript({...s});
  }catch(e){failed.push({id:s&&s.id,name:s&&s.name,error:String(e&&e.message||e)});}
 }
 return failed;
}
