import test from 'node:test';
import assert from 'node:assert/strict';
import {roseChart,roseSegments,signedScore,roseTip,ROSE_COLORS,ROSE_SHORT_COLORS,ROSE_SHORT_NAMES} from '../app/src/main/assets/judge/judge-rose.mjs';

const item=(key,name,weight,long,short,group='direction')=>({group,key,name,weight,long,short});
const result=side=>({side,direction:{long:39,short:61},entry:{long:50,short:40},items:[
 item('market','시장 (나침반)',20,10,90),item('trend','상승 추세',20,60,40),item('momentum','상승 탄력',25,2,98),item('rs','상대 강세',15,null,null),
 item('earnings','실적 강세',10,100,0),item('volume','거래량 (매수)',10,45,55),
 item('setup','셋업',50,70,30,'entry')]});
const textOf=svg=>svg.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');

test('signed score: + long, - short, 0 and no data have no sign, values are rounded and clamped',()=>{
 assert.equal(signedScore(39,'long'),'+39');assert.equal(signedScore(61,'short'),'-61');assert.equal(signedScore(61.4,'short'),'-61');
 assert.equal(signedScore(0,'long'),'0');assert.equal(signedScore(0,'short'),'0');assert.equal(signedScore(0.2,'short'),'0');
 assert.equal(signedScore(null,'short'),null);assert.equal(signedScore(undefined,'long'),null);assert.equal(signedScore('x','long'),null);
 assert.equal(signedScore(140,'short'),'-100');
});

test('short side: bearish names, red-family colours, -scores with the long score in the tip and legend',()=>{
 const html=roseChart(result('short'),'short');
 for(const n of ['시장 약세 (나침반)','하락 추세','하락 탄력','실적 약세','거래량 (매도)'])assert.ok(html.includes(n),n);
 assert.ok(!html.includes('시장 (나침반)')&&!html.includes('상승 탄력'),'the long names are gone');
 assert.ok(html.includes('하락 탄력: -98점 (롱 2점) · 비중 25%'),'tip: -98점 (롱 2점)');
 assert.ok(html.includes('시장 약세 (나침반): -90점 (롱 10점)'));
 assert.ok(html.includes('실적 약세: 0점'),'0 has no sign');
 assert.ok(html.includes('상대 약세: 자료 없음'),'no data stays "자료 없음"');
 assert.ok(html.includes('class="rose-total">-61<'),'centre number -61');
 assert.ok(html.includes('방향 점수 -61점 · 숏 기준'),'aria / title');
 assert.ok(html.includes(ROSE_SHORT_COLORS.momentum)&&html.includes('fill="#c2255c"'),'momentum slice #c2255c');
 for(const c of Object.values(ROSE_COLORS))assert.ok(!html.includes('fill="'+c+'"'),'no long colour '+c);
 assert.ok(!/[>\s]\+\d+점/.test(textOf(html)),'no + score on the short side');
 assert.ok(html.includes('(롱 2점)'),'legend shows the long score too');
});

test('long side: original names and colours, +scores, no long-score hint',()=>{
 const html=roseChart(result('long'),'long');
 for(const n of ['시장 (나침반)','상승 추세','상승 탄력','실적 강세','거래량 (매수)'])assert.ok(html.includes(n),n);
 assert.ok(html.includes('상승 탄력: +2점 · 비중 25%'));assert.ok(html.includes('시장 (나침반): +10점'));assert.ok(html.includes('실적 강세: +100점'));
 assert.ok(html.includes('class="rose-total">+39<')&&html.includes('방향 점수 +39점 · 롱 기준'));
 assert.ok(html.includes('fill="#199e70"'),'momentum keeps its colour');assert.ok(!html.includes('(롱 '),'no long-score hint on the long side');
 assert.ok(!/[>\s]-\d+점/.test(textOf(html)),'no - score on the long side');
});

test('entry score has no sign on either side; names of items left out of the view are not renamed',()=>{
 for(const side of ['long','short']){const html=roseChart(result(side),side);assert.ok(/진입 적합도 <strong>\d+점<\/strong>/.test(html),side);}
 const r=result('short');r.items.push(item('rs2','제외 항목',0,50,50));
 assert.ok(roseChart(r,'short').includes('이 관점에서 제외: 제외 항목'));
});

test('segments follow the side: short scores come from .short, long score is kept for the tip',()=>{
 const s=roseSegments(result('short'),'short').find(x=>x.key==='momentum');
 assert.equal(s.score,98);assert.equal(s.longScore,2);assert.equal(s.name,ROSE_SHORT_NAMES.momentum);
 assert.equal(roseTip({...s,score:null},'short'),'하락 탄력: 자료 없음 · 비중 25%');
});
