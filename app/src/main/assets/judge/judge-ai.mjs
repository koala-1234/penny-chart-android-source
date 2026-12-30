import {summaryOf} from './judge-engine.mjs';

const text=(value,max=500)=>String(value??'자료 없음').slice(0,max);
const n=value=>Number.isFinite(value)?String(+value.toFixed(4)):'자료 없음';
export const AI_PROMPT_LIMIT=19000;
export function buildJudgmentAiPrompt({result:r,context:c}){
 if(!r?.ok||!c?.symbol)throw Error('판정 결과를 먼저 확인해주세요.');
 const summary=summaryOf(r),lines=[
  `Penny Chart 판정 분석을 보완해주세요. 대상: ${text(c.name,100)} (${text(c.symbol,30)}).`,
  `관점: ${text(r.lensName,50)} · 일봉 기준일 ${text(c.asOf,20)} · ${n(r.bars)}봉. 첨부 이미지는 ${text(c.chartInterval||'현재 주기',20)} 차트이며 아래 판정은 일봉으로 계산했습니다.`,
  '아래 앱 계산값을 검토하고, 빠진 자료와 반대 근거를 찾아 보완해주세요. 점수는 확률이 아닙니다. 없는 수치·출처·실적을 만들어내지 마세요.',
  '', '[앱의 현재 결론]',
  `결론: ${text(r.decisionText)} · 방향 단계: ${text(r.stageText)} · 진입 조건 충족: ${r.ready?'예':'아니오'}`,
  `설명: ${text(r.say,900)}`,
  `상승 방향 ${n(r.direction.long)}점 / 하락 방향 ${n(r.direction.short)}점`,
  `상승 진입 적합도 ${n(r.entry.long)}점 / 하락 진입 적합도 ${n(r.entry.short)}점`,
  `신뢰도 ${n(r.confidence)}% (${text(r.confidenceWhy)})`,
  `확인 조건: ${text(summary?.todo,900)}`,
  '', '[주요 근거]',...(summary?.reasons||[]).map(x=>'- '+text(x,700)),
  '', '[진입을 막는 이유]',...(r.gates.length?r.gates:['없음']).map(x=>'- '+text(x,700)),
  '', '[자료 상태]',...(r.warnings.length?r.warnings:['추가 경고 없음']).map(x=>'- '+text(x,700)),
  ...(c.loadError?['최신 조회 실패 · 저장 일봉 사용: '+text(c.loadError,300)]:[]),
  ...(c.marketMissing?['시장 판정 자료 없음.']:[]),
  `비교 지수: ${text(c.indexSymbol,30)} · ${text(c.indexDate,20)}`,
  '', '[항목별 점수와 실제 자료]',
  ...r.items.map(it=>`${text(it.group,30)} / ${text(it.name,100)} / 비중 ${n(it.weight)} / 상승 ${n(it.long)} / 하락 ${n(it.short)}: ${text(it.text,650)}`),
  '', '[양방향 참고 계획]',
 ];
 for(const side of ['long','short']){const p=r.plans[side];lines.push(
  `${side==='long'?'상승':'하락'}: ${text(p.how)} · 가격 도달 대기 ${p.waiting?'예':'아니오'}`,
  `진입 ${n(p.entry)}, 손절 ${n(p.stop)}, 1차 목표 ${n(p.target)}, 2차 목표 ${n(p.target2)}, 손익비 1:${n(p.rr)}, 손절폭 ${n(p.lossPct)}%`,
  `가격 근거: ${text(p.why?.join(' · '),600)} / ${text(p.targetName,200)}`
 );}
 const f=r.facts;
 lines.push('', '[계산 수치]',`종가 ${n(r.price)} · 52주 고가 ${n(f.high52)} / 저가 ${n(f.low52)}`,
  `50 / 150 / 200일선: ${n(f.sma50)} / ${n(f.sma150)} / ${n(f.sma200)}`,
  `20EMA ${n(f.ema20)} · ATR ${n(f.atr)} · 이격 ${n(f.stretchAtr)} ATR · RSI ${n(f.rsi)}`,
  '', '[보완 요청]',
  '1. 앱 결론에 동의/부분 동의/반대하는지와 가장 중요한 이유 3개를 제시하세요.',
  '2. 방향과 지금의 진입 적합도를 구분하고, 상승·하락 양쪽의 반대 근거를 확인하세요.',
  '3. 가능하면 최신 실적, 발표 일정, 중요한 뉴스와 시장 상황을 확인하고 기준일과 출처를 적으세요. 확인할 수 없으면 자료 없음으로 남기세요.',
  '4. 앱의 진입·손절·목표·손익비가 실제 지지저항과 맞는지 검토하세요. 다른 가격을 제시하면 근거를 함께 적으세요. 대기 계획을 현재 진입 신호로 바꾸어 해석하지 마세요.',
  '5. 마지막에 앱 판정 / 보완 의견 / 추가 확인 자료를 짧은 표로 비교해주세요. 한국어로 간결하게 답해주세요.'
 );
 const core=lines.join('\n');
 // The native bridge accepts at most 20,000 UTF-16 units. Keep a margin and include only bounded, relevant daily candles.
 const csv=['','[최근 일봉 OHLCV · time은 Unix 초]','time,open,high,low,close,volume',...(c.daily||[]).slice(-60).map(b=>[b.time,b.open,b.high,b.low,b.close,b.volume].map(n).join(','))].join('\n');
 const output=core+csv;
 if(output.length<=AI_PROMPT_LIMIT)return output;
 const end=output.lastIndexOf('\n',AI_PROMPT_LIMIT-30);
 return output.slice(0,end>0?end:AI_PROMPT_LIMIT-30)+'\n[추가 자료 일부 생략]';
}
