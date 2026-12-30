// 2.8.64: theme presets (PC 3.3.x theme-presets.mjs) work on the phone's per-market symbol lists.
import test from 'node:test';import assert from 'node:assert/strict';
import {KR,US,US_ALIAS} from '../app/src/main/assets/symbols.mjs';
import {createRelatedSearch} from '../app/src/main/assets/related-search.mjs';
import {THEME_PRESETS} from '../app/src/main/assets/theme-presets.mjs';
const make=(list,market)=>createRelatedSearch(list,{symbol:r=>r[0],name:r=>r[1],market:()=>market,aliases:US_ALIAS,locale:'ko'});
const kr=make(KR,'KR'),us=make(US,'US'),hits=(f,q)=>f(q).map(h=>h.row[0]);
test('cybersecurity theme words find Korean stocks and US ETFs',()=>{
 for(const q of ['사이버보안','보안주','cybersecurity','정보보안']){assert.ok(hits(kr,q).includes('053800'),q);for(const s of ['CIBR','HACK'])assert.ok(hits(us,q).includes(s),q+' '+s);}
});
test('other researched themes and the longest-word rule',()=>{
 for(const [q,s]of [['로봇','277810'],['조선주','042660'],['변압기','298040'],['위고비','128940'],['HBM','000660'],['반도체장비','240810']])assert.ok(hits(kr,q).includes(s),q+' '+s);
 for(const [q,s]of [['robotics','BOTZ'],['비만치료제','LLY'],['우주','RKLB'],['구리','FCX'],['지역은행','KRE']])assert.ok(hits(us,q).includes(s),q+' '+s);
 assert.ok(!hits(kr,'반도체장비').includes('005930'));
 assert.ok(hits(kr,'반도체').includes('005930'));assert.ok(hits(us,'원유 인버스').length>0);
});
test('presets: how many symbols are not in the phone lists (reported, not fatal)',()=>{
 const have=new Set([...KR,...US].map(r=>r[0])),miss=THEME_PRESETS.flatMap(t=>t.symbols.split(/\s+/).filter(s=>s&&!have.has(s)).map(s=>t.ko+':'+s));
 console.log(`themes ${THEME_PRESETS.length}, not in phone lists ${miss.length}: ${miss.join(' ')}`);
 assert.ok(THEME_PRESETS.length>=100);
});
