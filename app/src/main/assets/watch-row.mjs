import {isUsStock,isKrStock} from './session.mjs';
// 2.8.48: bookmark / recent rows = icon + ticker (name below) + small chart + price and change (pure helpers, tested in tools/watch-row.test.mjs)

/** Short ticker for the row: KRW-BTC / BTCUSDT -> BTC, BTC-USD -> BTC, stocks keep their ticker or code. */
export function tickerOf(w){
 const s=String(w?.symbol||'');
 if(w?.provider==='upbit')return s.replace(/^KRW-/,'');
 if(w?.provider==='binance')return s.replace(/USDT$/,'');
 return s.replace(/-USD$/,'');
}

/** One letter for the round icon: the ticker's first letter, or the first letter of the name when the ticker is a number (Korean codes). */
export function initialOf(w){
 const t=tickerOf(w),name=String(w?.name||'').trim();
 return (/^\d/.test(t)&&name?name:t||name||'?').slice(0,1).toUpperCase();
}

/** Closes of the last `limit` candles (needs at least 8) for the small chart; null when there is not enough saved. */
export function sparkCloses(bars,limit=30){
 if(!Array.isArray(bars)||bars.length<8)return null;
 const out=bars.slice(-limit).map(b=>Number(b.close)).filter(Number.isFinite);
 return out.length>=8?out:null;
}

/** Inline SVG of the closes (+ the live price as the last point when given); the colour class follows the first-to-last move. '' when it cannot be drawn. */
export function sparkSvg(closes,live,{w=64,h=26,pad=2,dir}={}){
 const a=Array.isArray(closes)?closes.slice():[];
 if(Number.isFinite(live)&&live>0)a.push(live);
 if(a.length<2)return '';
 let min=Infinity,max=-Infinity;for(const v of a){if(v<min)min=v;if(v>max)max=v;}
 const span=max-min||1,step=(w-pad*2)/(a.length-1);
 const pts=a.map((v,i)=>(pad+i*step).toFixed(1)+','+(h-pad-(v-min)/span*(h-pad*2)).toFixed(1)).join(' ');
 // 2.8.59: the row's change % decides the colour when known, so a +1.2% row never shows a red line.
 const cls=dir==='up'||dir==='down'?dir:a[a.length-1]>=a[0]?'up':'down';
 return '<svg class="spark '+cls+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><polyline points="'+pts+'"/></svg>';
}

/**
 * What to ask the logo store for: {k:'crypto'|'stock', s:'BTC'} — coins by their base asset, stocks (US tickers and Korean codes) by symbol.
 * null for anything that has no company or coin logo (indexes, futures, rates, currencies, samples).
 */
export function logoSpec(w){
 const s=String(w?.symbol||'').toUpperCase();
 if(w?.provider==='upbit'){const b=s.replace(/^KRW-/,'');return /^[A-Z0-9]{1,15}$/.test(b)?{k:'crypto',s:b}:null;}
 if(w?.provider==='binance'){const b=s.replace(/USDT$/,'');return /^[A-Z0-9]{1,15}$/.test(b)?{k:'crypto',s:b}:null;}
 if(w?.provider==='pc'){
  const coin=/^(BTC|ETH|SOL)-USD$/.exec(s);if(coin)return {k:'crypto',s:coin[1]};
  if(isKrStock('pc',s)||isUsStock('pc',s))return {k:'stock',s};
 }
 return null;
}

/** 'data:image/png;base64,...' -> a short blob: address (made once per logo, so a re-drawn list does not carry the image bytes again). '' when it cannot be made. */
export function dataUriToBlobUrl(uri){
 try{
  const m=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(uri||''));if(!m)return '';
  const bin=atob(m[2]),arr=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([arr],{type:m[1]}));
 }catch{return '';}
}
