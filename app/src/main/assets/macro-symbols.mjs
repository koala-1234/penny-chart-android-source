// Market indicators findable by name or by TradingView's ticker (ES1!, BRN1!, GB30Y, SOLANA …), as in PC 3.2.6.
// "1!" = front-month future. USTECH100 is a broker CFD with no free source: the Nasdaq 100 future is the closest real market.
// TOTAL3 (crypto market cap without BTC/ETH) is not offered: the free figure differs from TradingView's by about 6%.
export const MACRO=[
 ['VIX','VIX 변동성 지수',['vix','공포지수','변동성','fear','volatility']],
 ['GOLD','금 선물',['gc1!','xauusd','gold','gc','xau','금']],
 ['SILVER','은 선물',['si1!','silver','si','xag','xagusd','은']],
 ['COPPER','구리 선물',['hg1!','copper','hg','구리']],
 ['OIL','WTI 원유 선물',['cl1!','wti','oil','crude','cl','원유','유가']],
 ['BRENT','브렌트유 선물',['brn1!','bz1!','brent','bz','브렌트']],
 ['ES=F','S&P500 선물',['es','es1!','es=f','eminisp500']],
 ['NQ','나스닥100 선물',['nq1!','nq=f','emininasdaq','ustech100','ustech100c','ustech100cfd','us100cash']],
 ['RTY','러셀2000 선물',['rty1!','rty=f','russell2000']],
 ['YM','다우 선물',['ym1!','ym=f','dowjones']],
 ['NATGAS','천연가스 선물',['ng1!','ng=f','naturalgas','natgas','천연가스']],
 ['DXY','달러 인덱스',['dxy','dx1!','dollarindex','달러인덱스']],
 ['USDKRW','원·달러',['usdkrw','krw=x','원달러','환율']],
 ['USDJPY','엔·달러',['usdjpy','jpy=x','엔달러']],
 ['NDX','나스닥100 지수',['ndx','nasdaq100','nas100','us100']],
 ['XSP','미니 S&P500 지수 (XSP)',['xsp','minispx']],
 ['USDTWD','달러·대만달러',['usdtwd','twd=x']],
 ['^MOVE','MOVE 채권 변동성 지수',['move','moveindex','^move']],
 ['TA35','텔아비브 35 지수',['ta35','telaviv35']],
 ['GB30Y','영국 30년 금리',['gb30y','uk30y','gilt30','gilt30y','영국30년']],
 ['US5Y','미국 5년 금리',['us05y','us5y','미국5년']],
 ['US10Y','미국 10년 금리',['us10y','tnx','미국10년']],
 ['US30Y','미국 30년 금리',['us30y','tyx','미국30년']],
 ['BTC-USD','비트코인',['btc','btcusd','xbtusd','비트코인']],
 ['ETH-USD','이더리움',['eth','ethusd','이더리움']],
 ['SOL-USD','솔라나',['sol','solana','solusd','솔라나']],
].map(([symbol,name,aka])=>({symbol,name,aka}));
const norm=q=>String(q||'').toLowerCase().replace(/(국채|금리|수익률|선물|futures?)/g,'').replace(/[\s·._\-/]/g,'');
// exact ticker / alias first; a typed stock ticker that is also a macro id (BTC = Grayscale's ETF) still finds the stock in the list below
export function macroHits(query){const q=norm(query);if(!q)return [];
 const score=e=>norm(e.symbol)===q||e.aka.includes(q)?3:q.length>=2&&e.aka.some(a=>a.startsWith(q))?2:q.length>=2&&norm(e.name).includes(q)?1:0;
 return MACRO.map(e=>[score(e),e]).filter(x=>x[0]>0).sort((a,b)=>b[0]-a[0]).slice(0,6).map(([,e])=>({symbol:e.symbol,name:e.name,display:e.name+' · 지표',provider:'pc',tags:[],exchange:'MACRO'}));}
