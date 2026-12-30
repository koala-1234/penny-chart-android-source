// Update discovery and user choice. The native updater verifies the signed manifest and APK.
export function installUpdateUi({version,native,sheet,toast,stamp}){
 const $=s=>document.querySelector(s),dialog=$('#sheet'),SKIP='penny.updateSkip',AUTO='penny.updateAuto';
 const read=k=>{try{return localStorage.getItem(k)||'';}catch{return '';}},write=(k,v)=>{try{localStorage.setItem(k,v);}catch{}};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let state={status:'idle',current:version},manual=false,pendingManual=false,prompted='',installVersion='',lastAttempt=0;
 const percent=()=>state.size?Math.min(100,Math.floor(state.received/state.size*100)):0;
 const available=()=>['available','ready'].includes(state.status)&&!!state.version;
 const title=()=>$('#sheetTitle').textContent;
 const ownDialog=()=>dialog.open&&title().startsWith('새 버전 v');
 const enabled=()=>$('#updAuto').checked;
 function line(){switch(state.status){
  case 'checking':return '업데이트 확인 중…';
  case 'uptodate':return '최신 버전입니다 · v'+state.current;
  case 'available':return '새 버전 v'+state.version+' · 현재 v'+state.current;
  case 'downloading':return 'v'+state.version+' 다운로드 중 · '+percent()+'%';
  case 'ready':return 'v'+state.version+' 다운로드 완료 · 설치할 수 있습니다';
  case 'error':return '확인 실패 · '+(state.error||'잠시 후 다시 시도해주세요');
  default:return '현재 버전 v'+state.current;
 }}
 function paint(){
  $('#updBox').textContent=line()+(state.error&&state.status!=='error'?' · '+state.error:'')+(state.checkedAt?' · '+stamp(state.checkedAt)+' 확인':'');
  $('#updBar').hidden=state.status!=='downloading';$('#updBarFill').style.width=percent()+'%';
  $('#updCheck').disabled=['checking','downloading'].includes(state.status);
  $('#updGo').hidden=!available();$('#updGo').textContent=state.status==='ready'?'최신 버전 설치하기':'최신 버전 다운로드';
 }
 function act(){
  write(SKIP,'');
  if(state.status==='ready'){installVersion='';native()?.updateInstall?.();}
  else if(state.status==='available'){installVersion=String(state.version);native()?.updateDownload?.();}
 }
 function open(){
  prompted=String(state.version);pendingManual=false;
  const busy=state.status==='downloading',ready=state.status==='ready';
  sheet('새 버전 v'+state.version,
   '<p class="small muted">현재 v'+esc(state.current)+(state.size?' · '+(state.size/1048576).toFixed(1)+'MB':'')+'</p>'+
   (state.notes?'<pre class="log-pre" style="white-space:pre-wrap;max-height:30vh;overflow:auto">'+esc(state.notes)+'</pre>':'')+
   (state.error?'<p class="small danger" role="alert">'+esc(state.error)+'</p>':'')+
   (busy?'<p role="status">다운로드 중 '+percent()+'%</p><div class="pbar"><i style="width:'+percent()+'%"></i></div>':'')+
   '<p class="small muted">'+(ready?'안드로이드 설치 화면에서 업데이트를 완료해주세요.':'설치하기를 누르면 최신 버전을 받아 설치 화면을 엽니다.')+'</p>'+
   '<button id="updNow" class="primary wide" '+(busy?'disabled':'')+'>'+(busy?'다운로드 중…':'설치하기')+'</button>'+
   (!busy?'<button id="updSkipBtn" class="secondary wide">버전 건너뛰기</button>':'')+
   '<p class="small muted">건너뛰어도 설정에서 다시 확인할 수 있습니다.</p>',()=>{
    $('#updNow').onclick=act;
    const skip=$('#updSkipBtn');if(skip)skip.onclick=()=>{write(SKIP,String(state.version));installVersion='';pendingManual=false;dialog.close();paint();};
   });
 }
 function maybePrompt(){
  if(!available())return;
  const forced=pendingManual;
  if(!forced&&(!enabled()||read(SKIP)===String(state.version)||prompted===String(state.version)))return;
  if(dialog.open&&!ownDialog())return;
  open();
 }
 function check(forced=false){
  if(!native()?.updateCheck){if(forced)toast('Android 앱에서 사용할 수 있습니다');return;}
  if(['checking','downloading'].includes(state.status))return;
  manual=forced;lastAttempt=Date.now();native().updateCheck();
 }
 window.__updateState=next=>{
  state=next;paint();
  if(state.status==='checking')return;
  if(manual){
   if(available())pendingManual=true;
   else if(['uptodate','error'].includes(state.status)){toast(state.status==='uptodate'?'최신 버전입니다 · v'+state.current:state.error||'업데이트를 확인하지 못했습니다');}
   manual=false;
  }
  if(ownDialog()){
   if(['available','ready','downloading'].includes(state.status))open();
   else dialog.close();
  }
  maybePrompt();
  if(state.status==='ready'&&installVersion===String(state.version)){
   installVersion='';native()?.updateInstall?.();
  }
 };
 dialog.addEventListener('close',()=>setTimeout(maybePrompt,0));
 $('#updCheck').onclick=()=>check(true);
 $('#updGo').onclick=()=>{if(available()){pendingManual=true;maybePrompt();}};
 $('#updAuto').checked=read(AUTO)!=='0';$('#updAuto').onchange=e=>{write(AUTO,e.target.checked?'1':'0');if(e.target.checked)check(false);};
 const automatic=()=>{if(enabled()&&!document.hidden&&Date.now()-lastAttempt>=15*60000)check(false);};
 document.addEventListener('visibilitychange',automatic);window.addEventListener('online',automatic);
 setTimeout(()=>{native()?.updateState?.();automatic();},5000);
 setInterval(automatic,15*60000);paint();
 return {check:()=>check(true)};
}
