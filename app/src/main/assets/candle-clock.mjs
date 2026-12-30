const seconds={'1m':60,'5m':300,'15m':900,'1h':3600,'4h':14400};
const parts=(ms,zone)=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(ms).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));
function zonedEpoch(date,hour,minute,zone){const target=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),hour,minute);let epoch=target;for(let i=0;i<3;i++){const p=parts(epoch,zone);epoch+=target-Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);}return epoch;}
export function candleClose({provider,symbol,interval,lastTime},now=Date.now()){
 if(seconds[interval])return {time:(lastTime+seconds[interval])*1000,estimated:false};
 if(!['1d','1w','1M'].includes(interval))return null;
 const stock=provider==='pc',kr=/^\d[0-9A-Z]{5}$|^KOSPI$|^KOSDAQ$/.test(symbol),zone=stock?(kr?'Asia/Seoul':'America/New_York'):(provider==='upbit'?'Asia/Seoul':'UTC');
 const p=parts(now,zone),date=new Date(Date.UTC(p.year,p.month-1,p.day));
 const hour=stock?(kr?15:16):(provider==='upbit'?9:0),minute=stock&&kr?30:0;
 const adjust=()=>{if(interval==='1w')date.setUTCDate(date.getUTCDate()+((stock?5:1)-date.getUTCDay()+7)%7);if(interval==='1M')date.setUTCMonth(date.getUTCMonth()+1,stock?0:1);if(stock)while([0,6].includes(date.getUTCDay()))date.setUTCDate(date.getUTCDate()-1);};
 adjust();let time=zonedEpoch(date,hour,minute,zone);
 if(time<=now){if(interval==='1M'){date.setUTCMonth(date.getUTCMonth()+2,0);if(!stock)date.setUTCDate(date.getUTCDate()+1);}else date.setUTCDate(date.getUTCDate()+(interval==='1w'?7:1));if(stock)while([0,6].includes(date.getUTCDay()))date.setUTCDate(date.getUTCDate()+1);time=zonedEpoch(date,hour,minute,zone);}
 return {time,estimated:stock};
}
