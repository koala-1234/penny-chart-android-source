export const COLORS={red:'#f36773',orange:'#eea35d',green:'#35c5a2',blue:'#629dff',purple:'#b888eb',yellow:'#eac14d',teal:'#41c6d4',pink:'#ef98c0',none:'#646464',crypto:'#f2ad46',macro:'#80c9db'};
export const NAMES={red:'빨강',orange:'주황',green:'초록',blue:'파랑',purple:'보라',yellow:'노랑',teal:'청록',pink:'분홍',none:'미분류',crypto:'코인',macro:'매크로'};
export const colorOf=item=>COLORS[item?.color]?item.color:'none';
export const groupsOf=state=>{const config=state.bookmarkGroups||{},used=new Set(state.watch.map(colorOf)),order=[...new Set([...(config.groupOrder||Object.keys(COLORS)),...Object.keys(COLORS)])],removed=new Set(config.removedGroups||[]);return order.filter(c=>COLORS[c]&&(!removed.has(c)||used.has(c)));};
export const amountOf=q=>Number.isFinite(q?.changeAmount)?q.changeAmount:Number.isFinite(q?.price)&&Number.isFinite(q?.change)&&q.change!==-100?q.price-q.price/(1+q.change/100):NaN;
