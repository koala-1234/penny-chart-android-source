export function syncPresentation(s,{wifi,busy,stamp}){
 const who=s.name||'PC',t=s.lastSync||0,last=t?' · 최종 '+stamp(t):'';
 if(!wifi)return {cls:'warn',pill:t?'Wi-Fi 대기':'미동기화',box:who+' · PC 동기화는 같은 Wi-Fi에서 가능합니다'+last,action:'Wi-Fi에서 동기화 가능'};
 if(busy)return {cls:'busy',pill:'동기화 중',box:who+' · 동기화 중…'+last,action:'동기화 중…'};
 if(!s.paired)return {cls:'off',pill:'미동기화',box:'미동기화 · PC와 같은 Wi-Fi에서 연결해주세요',action:'PC 연결 · 동기화 시작'};
 if(t&&Date.now()-t<10*60000&&!s.down)return {cls:'ok',pill:'동기화됨',box:who+' · 동기화됨'+last,action:'동기화됨 · '+stamp(t)};
 return {cls:'warn',pill:t?'동기화 대기':'미동기화',box:who+(s.down?' · PC 연결 대기':' · 동기화 대기')+last,action:t?'동기화 대기':'연결됨 · 아직 미동기화'};
}
