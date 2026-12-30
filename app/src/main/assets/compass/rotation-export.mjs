import {rotationView} from './rotation-view.mjs';
export function rotationExport(result,{tail=12,hidden=[],period='daily',endDate,range=252,exportedAt=new Date().toISOString()}={}){
 if(!result?.data?.SPY?.length)throw Error('먼저 증시나침반 자료를 조회하세요.');
 const view=rotationView(result,{tail,hidden,period,endDate,range});const sectors=view.rows.map(({allValues,...s})=>s);
 return {schema:'penny.campus.v2',exportedAt,asOf:view.asOf,provider:result.provider,benchmark:'SPY',parameters:{window:20,momentum:5,tail,period,range,adjusted:true,excludeCurrentNewYorkDate:true,excludeIncompleteWeek:period==='weekly',before:result.before||null},formula:{strength:'100 * (ETF / SPY) / SMA20(ETF / SPY)',momentum:'100 * strength / strength_5_periods_ago'},status:structuredClone(result.status),rawDailyCloses:structuredClone(result.data),periodCloses:view.data,sectors};
}
const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
export function rotationCsv(snapshot){
 const weekly=snapshot.parameters.period==='weekly';
 const rows=[['섹터코드','섹터명','날짜','ETF수정종가','SPY수정종가','ETF/SPY',weekly?'20주비율평균':'20거래일비율평균','상대강도',weekly?'5주전상대강도':'5거래일전상대강도','모멘텀','분면','현재그래프궤적','현재표시','자료제공자']];
 for(const s of snapshot.sectors){const dates=new Set(s.trail.map(p=>p.date));for(const p of s.values)rows.push([s.symbol,s.name,p.date,p.etfClose,p.spyClose,p.value,p.mean,p.x,p.previousStrength,p.y,p.quadrant,dates.has(p.date),s.visible,snapshot.provider]);}
 return '\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n');
}
