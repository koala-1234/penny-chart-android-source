import {TradeMarkerPrimitive} from './trade-marker-primitive.mjs';
import {filterTrades,markerGroups} from './trade-marker-groups.mjs';

// Reuse the existing paired PC's read-only journal API; never place an order.
// Execution records stay in memory and are cleared when the PC is disconnected.
export function installTradeMarks({getState,getChart,getSeries,linked,read,onOpen}){
 let rows=[],primitive=null,host=null,loaded=0,request=0,pending=false,lastKey='';
 const visible=()=>getState().tradeMarks!==false;
 const style=()=>getState().tradeMarkStyle==='arrows'?'arrows':'letters';
 function clear(){request++;pending=false;rows=[];loaded=0;lastKey='';primitive?.refresh();}
 function refresh(){
  const chart=getChart();if(!chart)return;
  if(chart!==host){host=chart;primitive=new TradeMarkerPrimitive({prefix:'mobile-trade:',style,groups:()=>{
   if(!visible()||!linked())return [];
   const s=getState(),symbol=String(s.symbol).replace(/^[A-Z]+:/,'');
   const interval=s.interval==='1M'?'1mo':s.interval;
   return markerGroups(filterTrades(rows).filter(r=>String(r.symbol).replace(/^[A-Z]+:/,'')===symbol),getSeries()?.getData()||[],interval);
  }});chart.addPrimitive(primitive,{anchor:'primary-pane'});
   chart.subscribeClick(id=>{const ids=primitive.recordIds(id);if(ids?.length)onOpen?.(rows.filter(r=>ids.includes(r.id)));});
  }
  primitive.refresh();
  const key=getState().provider+':'+getState().symbol;
  if(!linked()){if(rows.length||pending)clear();return;}
  if(visible()&&!pending&&(key!==lastKey||Date.now()-loaded>=60000))void reload();
 }
 async function reload(){
  if(pending||!visible()||!linked())return;
  pending=true;const token=++request;lastKey=getState().provider+':'+getState().symbol;loaded=Date.now();
  try{const result=await read('journal');if(token!==request||!linked())return;
   const data=Array.isArray(result.data)?result.data:[];
   rows=data.filter(r=>r&&typeof r.id==='string'&&typeof r.symbol==='string'&&['BUY','SELL'].includes(r.side)&&Number.isFinite(r.price)&&r.price>0&&Number.isFinite(r.quantity)&&r.quantity>0);
   primitive?.refresh();
  }catch{if(token===request){rows=[];primitive?.refresh();}}
  finally{if(token===request)pending=false;}
 }
 const timer=setInterval(()=>{if(!document.hidden)refresh();},60000);
 addEventListener('beforeunload',()=>clearInterval(timer),{once:true});
 return {refresh,clear,reload,positions:()=>primitive?.positions||[]};
}
