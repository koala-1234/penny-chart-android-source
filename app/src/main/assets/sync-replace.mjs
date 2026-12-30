const providers=new Set(['pc','upbit','binance','csv','demo']);
export function normalizeWatch(items){
 if(!Array.isArray(items)||items.length>500)throw Error('동기화 관심목록 형식 오류');
 const out=[],seen=new Set();
 for(const item of items){
  if(!item||typeof (item.symbol??item.code)!=='string')throw Error('동기화 종목 형식 오류');
  const symbol=item.symbol??item.code,provider=providers.has(item.provider)?item.provider:symbol.startsWith('KRW-')?'upbit':symbol.endsWith('USDT')?'binance':'pc';
  const name=item.name??symbol,tags=item.tags??[];
  if(!symbol||symbol.length>80||typeof name!=='string'||name.length>100||!Array.isArray(tags)||tags.length>20||tags.some(t=>typeof t!=='string'||t.length>40))throw Error('동기화 종목 형식 오류');
  const key=provider+':'+symbol;if(seen.has(key))continue;seen.add(key);out.push({symbol,name,provider,tags:[...new Set(tags)],...(typeof item.color==='string'&&/^(red|orange|green|blue|purple|yellow|teal|pink|none|crypto|macro)$/.test(item.color)?{color:item.color}:{})});
 }return out;
}
// A full snapshot replaces the collection, including []. Never union deleted items back in.
// Legacy PC snapshots have no watch edit time: only apply an observed change when
// no local watch edit has happened since the last accepted baseline.
export function watchDecision(state,items,{at=0,source='pc',initial=false}={}){
 const watch=normalizeWatch(items),signature=JSON.stringify(watch),local=Number(state.watchModifiedAt)||0,stamp=Number(at)||0;
 const seen=state.watchSyncSeen?.[source],same=signature===JSON.stringify(normalizeWatch(state.watch||[]));
 let apply=false,reason='unchanged';
 if(stamp>0){apply=stamp>local||(stamp===local&&!same&&String(source)>String(state.watchSource||''));reason=apply?'newer':'older';}
 else if(initial||local===0){apply=!same;reason='baseline';}
 else if(seen&&seen.signature!==signature&&local<=seen.localAt){apply=!same;reason='legacy-change';}
 else if(!same&&seen?.signature!==signature)reason='conflict';
 return {watch,apply,reason,stamp,source,seen:{signature,localAt:apply?Math.max(local,stamp):local}};
}
export function replacementShared(state,remote,at,defaults){
 if(!remote||typeof remote!=='object'||Array.isArray(remote))throw Error('동기화 설정 형식 오류');
 if(!(Number(at)>Number(state.modifiedAt||0)))return null;
 const settings=remote.settings||{};
 return {...state,watch:normalizeWatch(remote.watch??[]),weights:structuredClone(remote.weights??defaults.weights),alerts:structuredClone(remote.alerts??[]),drawAlerts:structuredClone(remote.drawAlerts??state.drawAlerts??[]),history:structuredClone(remote.history??[]),portfolios:structuredClone(remote.portfolios??{}),indicatorSettings:structuredClone(remote.indicatorSettings??[]),templates:structuredClone(remote.templates??[]),drawings:structuredClone(remote.drawings??{}),phoneDrawings:structuredClone(remote.drawings??{}),bookmarkGroups:structuredClone(remote.bookmarkGroups??state.bookmarkGroups??{}),theme:settings.theme??defaults.theme,poll:settings.poll??defaults.poll,color:settings.color??defaults.color,modifiedAt:Number(at)};
}
