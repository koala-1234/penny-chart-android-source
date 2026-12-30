// 2.9.0: Korean names, initials, sounds, brands and themes (the search of Penny Chart 4.2.0 for PC) on the phone's own symbol lists.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {KR,US,US_ALIAS} from '../app/src/main/assets/symbols.mjs';
import * as sp from '../app/src/main/assets/ko-spelling.mjs';
import {createRelatedSearch,koreanName} from '../app/src/main/assets/related-search.mjs';
// searchStocks as it is in app.mjs, so the merged order is what the phone shows
const src=fs.readFileSync(new URL('../app/src/main/assets/app.mjs',import.meta.url),'utf8'),cut=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b));
const search=new Function('sp','createRelatedSearch','koreanName','document',cut('const POPULAR=','const SEARCH_SCOPES=').replace("const sp=await import('./ko-spelling.mjs');",'')+';return searchStocks;')(sp,createRelatedSearch,koreanName,{documentElement:{lang:'ko'}});
const dir={KR,US,US_ALIAS},top=async(m,q,n=3)=>(await search(dir,m,q)).slice(0,n).map(x=>x.symbol);
test('names, initials, half-typed syllables and similar sounds',async()=>{
 const t0=performance.now();for(const [m,q,s] of [['us','엔비디아','NVDA'],['us','앤비디아','NVDA'],['us','코카','KO'],['us','코캌','KO'],['us','ㅇㅂㄷㅇ','NVDA'],['us','nvda','NVDA'],['kr','삼성전자','005930'],['kr','삼전','005930'],['kr','ㅅㅅㅈㅈ','005930'],['kr','하이닉스','000660'],['kr','005930','005930'],['us','버크셔해서웨이','BRK.B']])assert.equal((await top(m,q,1))[0],s,q+' -> '+await top(m,q));const t1=performance.now();for(const q of ['엔','엔비','ㅅㅅ','반도체'])await Promise.all([search(dir,'kr',q),search(dir,'us',q)]);console.log('first searches',Math.round(t1-t0),'ms, then each',Math.round((performance.now()-t1)/4),'ms');
});
test('brands and themes say why they are listed',async()=>{
 const hit=(await search(dir,'kr','신라면')).find(x=>x.symbol==='004370');assert.ok(hit);assert.match(hit.reason,/^연관 · /);
 assert.ok((await top('us','정유주',8)).some(s=>['XOM','CVX','VLO','MPC','PSX'].includes(s)));assert.equal((await search(dir,'us','엔비디아'))[0].reason,'');assert.deepEqual(await search(dir,'us','없는회사이름입니다'),[]);
});
