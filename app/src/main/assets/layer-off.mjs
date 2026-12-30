// 2.8.53: which chart layers (indicators and the 그리기 layer) are hidden is ONE list for every symbol. Before, each symbol had its own list
// (state.layerOff = {SYMBOL: [ids]}) while "내 지표" itself was shared, so hiding one indicator on one chart left it on every other chart.
/** Old data {SYMBOL: [ids]} -> the list of the symbol on screen, the lists of the other symbols are dropped. A list stays a list. Anything else -> []. */
export function normalizeLayerOff(raw,symbol){
 const clean=a=>[...new Set(a.filter(x=>typeof x==='string'&&x&&x.length<=80))];
 if(Array.isArray(raw))return clean(raw);
 if(raw&&typeof raw==='object'){const l=raw[String(symbol||'').toUpperCase()];return Array.isArray(l)?clean(l):[];}
 return [];
}
/** the hidden list after "모두 숨기기": everything that is on this chart is added, ids hidden earlier stay */
export const withHidden=(off,ids)=>[...new Set([...(off||[]),...ids])];
/** the hidden list after "모두 빼기": the removed indicators are forgotten (so adding one again later is not hidden at once); `keep` ids (PC indicators, still there) and 'drawings' stay */
export const withoutRemoved=(off,removedIds,keep=[])=>(off||[]).filter(k=>k==='drawings'||keep.includes(k)||!removedIds.includes(k));
/** true when there is at least one layer and every one is hidden: the toggle then offers "모두 보이기" */
export const allHidden=(ids,isOff)=>ids.length>0&&ids.every(isOff);
