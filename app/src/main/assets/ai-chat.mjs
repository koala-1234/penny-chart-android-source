export const AI_APPS=[['com.openai.chatgpt','ChatGPT'],['com.google.android.apps.bard','Gemini'],['com.anthropic.claude','Claude'],['ai.perplexity.app.android','Perplexity'],['','공유창에서 고르기']];
const n=(v,d=2)=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:d}):'-';
const ma=(bars,len)=>bars.length>=len?bars.slice(-len).reduce((s,b)=>s+b.close,0)/len:NaN;
export function chartFacts(bars,quote){
 if(!bars?.length)return '';const last=bars.at(-1),yr=bars.slice(-252),hi=Math.max(...yr.map(b=>b.high)),lo=Math.min(...yr.map(b=>b.low)),px=quote?.price??last.close;
 const m50=ma(bars,50),m150=ma(bars,150),m200=ma(bars,200),vol50=bars.length>=50?bars.slice(-50).reduce((s,b)=>s+(b.volume||0),0)/50:NaN;
 return ['현재가 '+n(px),'최근봉 시/고/저/종 '+[last.open,last.high,last.low,last.close].map(v=>n(v)).join(' / '),'52주(최근 '+yr.length+'봉) 고가 '+n(hi)+' · 저가 '+n(lo)+' · 고가 대비 '+n((px/hi-1)*100)+'% · 저가 대비 +'+n((px/lo-1)*100)+'%','이동평균 50 '+n(m50)+' · 150 '+n(m150)+' · 200 '+n(m200),'최근봉 거래량 '+n(last.volume,0)+' · 50봉 평균 '+n(vol50,0)].join('\n');
}
export function buildAiPrompt({symbol,name,interval,bars,quote}){
 return `첨부한 차트 이미지는 ${name||symbol} (${symbol}) ${interval} 차트입니다.
마크 미너비니(Mark Minervini)의 SEPA 방식으로 이 종목이 지금 어느 단계인지 판정해주세요.

[차트에서 읽은 수치]
${chartFacts(bars,quote)}

[요청]
1. 트렌드 템플릿 8개 조건(현재가>150·200일선, 150일선>200일선, 200일선 최소 1개월 상승, 50일선>150·200일선, 현재가>50일선, 52주 저가 대비 +30% 이상, 52주 고가 대비 25% 이내, RS 상위 70~80% 이상)을 항목별로 충족/미충족 표로 정리
2. 스탠 와인스타인 Stage 1~4 중 현재 단계와 근거
3. 기업 실적: 최근 4분기 EPS·매출 성장률(YoY)과 가속 여부, 연간 EPS 성장, 마진 추세, 애널리스트 추정치 상향 여부, 다음 실적 발표일 (최신 정보를 직접 찾아서 확인하고 날짜를 적어주세요. 모르면 모른다고 말해주세요)
4. 차트 패턴: VCP(변동성 수축)·베이스 형성 여부, 피벗(매수 지점), 거래량 마름/급증
5. 매매 시나리오: 진입가, 손절가(손실 7~8% 이내), 1·2차 목표가, 손익비
6. 한 줄 결론: 지금 매수 / 대기 / 관망 / 회피 중 하나와 이유

표와 수치 위주로 간결하게 한국어로 답해주세요.`;
}
