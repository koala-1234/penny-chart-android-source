// Server link helper for the phone: state from the native layer, the transmission log sheet and the Fiddler inspection switch.
// The phone registers itself as the main device on its own (native RelayLink). 2.8.57: the device list lives in the sync settings card (app.mjs paintDevices).
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const when=t=>{const d=new Date(t);return d.toLocaleTimeString('ko-KR',{hour12:false})+' '+(d.getMonth()+1)+'/'+d.getDate();};

export function installRelay({$,sheet,toast,native,onEvents}){
 let st=null,logRows=[];
 const call=(fn,...a)=>{try{native()?.[fn]?.(...a);}catch(e){toast(String(e&&e.message||e));}};
 window.__relayState=s=>{const wasMain=st&&st.registered&&st.isMain;st=s;if(s.registered&&s.isMain&&s.status==='active'&&!wasMain)setTimeout(()=>window.__linkPcs?.(),1500);if($('#sheet').open&&$('#sheetTitle').textContent==='전송 내역')head();window.__relayPaint?.();};
 window.__relayLog=rows=>{logRows=rows;paintLog();};
 window.__relayEvents=list=>{try{onEvents(list);}catch(e){console.warn('relay events',e&&e.message);}};

 function head(){
  const h=$('#relayHead');if(!h||!st)return;
  h.textContent=st.registered?'서버: 등록됨 · 지문 '+st.fingerprint+(st.fcm?' · 푸시 켜짐':'')+(st.error?' · 오류: '+st.error:''):'서버: 아직 등록 전'+(st.error?' · '+st.error:'')+' (인터넷에 연결되면 자동으로 등록합니다)';
 }
 function openLog(){
  sheet('전송 내역','<p id="relayHead" class="small"></p><label class="setting-row">전송 검사 허용 (Fiddler 등)<input type="checkbox" id="relayInspect" '+(st&&st.inspect?'checked':'')+'></label><p class="small muted">이 폰이 서버로 보낸 모든 요청입니다. 알림·변동사항은 서버에 암호문으로만 가며, 암호화 전 내용은 "원문"으로 같이 보여 드립니다.</p><div id="logRows">불러오는 중…</div><button id="logClear" class="secondary wide danger">내역 지우기</button>',()=>{
   head();$('#relayInspect').onchange=e=>call('relayInspect',e.target.checked);
   $('#logClear').onclick=()=>{if(confirm('전송 내역을 지울까요?')){call('relayLogClear');logRows=[];paintLog();}};});
  call('relayState');call('relayLog');
 }
 function paintLog(){
  const host=$('#logRows');if(!host)return;
  host.innerHTML=logRows.length?logRows.map(r=>'<details class="log-row"><summary>'+when(r.t)+' · '+esc(r.method)+' '+esc(r.path)+' · '+(r.error?'<b class="down">'+esc(r.error).slice(0,40)+'</b>':esc(r.status))+' · '+(r.sentBytes||0)+'B</summary>'+(r.plain?'<p class="small"><b>원문</b> '+esc(r.plain)+'</p>':'')+'<p class="small"><b>서버로 보낸 내용</b></p><pre class="log-pre">'+esc(r.body||'(없음)')+'</pre><p class="small"><b>서버 응답</b> '+esc(r.status)+' · '+r.ms+'ms</p><pre class="log-pre">'+esc(r.response||'')+'</pre></details>').join(''):'<div class="empty">아직 보낸 내역이 없습니다.</div>';
 }
 // 2.8.57: one group = up to 2 PCs and 2 phones. The first phone is the main device: it approves, removes and erases the others.
 // The settings card shows the first PC (pc()); every other device is listed under it (others()).
 const devId=d=>d.device_id||d.id;
 const waiting=()=>new Set(((st&&st.wipePending)||[]).map(w=>w.id));
 const others=()=>st&&st.registered?(st.devices||[]).filter(d=>devId(d)!==st.deviceId):[];
 const pc=()=>{const w=waiting();return others().find(d=>d.kind==='pc'&&d.status==='active'&&!w.has(devId(d)))||null;};
 const pcCount=()=>others().filter(d=>d.kind==='pc'&&d.status==='active').length;
 const revokePc=()=>{const d=pc();if(d)call('relayRevoke',devId(d));return !!d;};
 const killPc=()=>{const d=pc();if(d)call('relayKill',devId(d));return !!d;};
 const ensure=()=>{if(!st||!st.registered)call('relayEnsure');};
 return {state:()=>st,poll:()=>call('relayPoll'),refresh:()=>call('relayRefresh'),openLog,ensure,pc,revokePc,killPc,others,waiting,pcCount,devId,
  approve:id=>call('relayApprove',id),revoke:id=>call('relayRevoke',id),kill:id=>call('relayKill',id),leave:()=>call('relayForget')};
}
