// Indicator picker for the phone: every built-in indicator of the chart library (the ones the PC offers), with its settings.
// "내 지표" is the phone's own list (max 8, kept in state.indicatorSettings, shared with the PC mobile document); the PC's indicators of the symbol come on top when "PC 지표 사용" is on.
import {registeredIndicators,getIndicator,INDICATOR_SOURCES} from './vendor/openalgo-charts.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const MAX_OWN=8;
const CATS=[['Trend','추세'],['Momentum','모멘텀'],['Volume','거래량'],['Volatility','변동성'],['Penny 내장','Penny 내장'],['Script','PC 스크립트']];
const INTERVAL_OPTIONS=[['','차트와 같게'],['5m','5분'],['15m','15분'],['30m','30분'],['1h','1시간'],['4h','4시간'],['1d','일'],['1w','주'],['1M','월']];

export const allIndicators=()=>{try{return [...registeredIndicators()].filter(i=>i&&i.id);}catch{return [];}};
export const nameOf=id=>{try{return getIndicator(id)?.name||id;}catch{return id;}};
const defaultsOf=def=>Object.fromEntries((def.inputs||[]).filter(x=>x.default!==undefined).map(x=>[x.key,x.default]));

export function openIndicatorSheet({sheet,$,$$,toast,state,save,setIndicators,pcInfo,bookmarks=()=>[],layers=()=>({drawings:0,items:[]}),isOff=()=>false,setOff=()=>{},setAllOff=()=>{},removeAll=()=>{},bandAlert=null,bandAlertOn=()=>false}){
 let category='Trend',query='';
 const own=()=>state.indicatorSettings;
 const commit=()=>{save();setIndicators();};
 const bmName=id=>{const b=bookmarks().find(x=>x.id===id);return b?b.name:null;};

 function render(){
  const lay=layers(),bms=bookmarks(),have=new Set(own().map(i=>i.id));
  const eye=(key,on)=>'<button type="button" class="layer-eye" data-layer-eye="'+esc(key)+'" aria-pressed="'+on+'" aria-label="'+(on?'숨기기':'보이기')+'"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'+(on?'':'<path d="M4 4l16 16"/>')+'</svg></button>';
  // 2.8.38: the 그리기 layer is listed only while this chart has drawings (an empty layer row was just noise)
  const rows=(lay.drawings>0?['<div class="layer-row'+(isOff('drawings')?' off':'')+'">'+eye('drawings',!isOff('drawings'))+'<div class="layer-name"><strong>그리기</strong><small>'+lay.drawings+'개 · 추세선 · 수평선 · 사각형</small></div></div>']:[])
   .concat(lay.items.map(it=>{const off=isOff(it.id);return '<div class="layer-row'+(off?' off':'')+'">'+eye(it.id,!off)+'<div class="layer-name"><strong>'+esc(bmName(it.id)||nameOf(it.id))+(it.own<0?' <em>PC</em>':'')+'</strong><small>'+esc(summary(it.own>=0?own()[it.own]:{id:it.id}))+'</small></div>'+(it.id==='bollinger'&&bandAlert?'<button type="button" class="layer-bell'+(bandAlertOn(it.settings)?' on':'')+'" data-band-alert="'+esc(JSON.stringify(it.settings||{}))+'" aria-label="볼린저 밴드 알림"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg></button>':'')+(it.own>=0?'<button class="secondary" data-ind-edit="'+it.own+'">설정</button><button class="danger" data-ind-del="'+it.own+'" aria-label="제거">✕</button>':'')+'</div>';})).join('');
  const list=allIndicators().filter(i=>query?(i.name+' '+i.id).toLowerCase().includes(query.toLowerCase()):i.category===category);   // a search looks through every category
  const bmHtml=bms.length?'<details class="ind-bm"><summary>PC에서 북마크한 지표 ('+bms.length+')</summary>'+bms.map(b=>'<button type="button" class="bm-row" data-ind-bm="'+esc(b.id)+'"><i style="background:'+esc(b.color||'var(--muted)')+'"></i><span>'+esc(b.name)+'</span><small>'+(have.has(b.id)?'추가됨 ✓':'추가')+'</small></button>').join('')+'<button type="button" class="secondary wide" id="bmAll">북마크 모두 추가</button></details>':'';
  const count=lay.items.length+(lay.drawings>0?1:0);
  // 2.8.53: one toggle for hide-all / show-all (hiding is one list for every symbol) and "모두 빼기" for the phone's own indicators (PC indicators and drawings are not taken off)
  const ids=[...(lay.drawings>0?['drawings']:[]),...lay.items.map(i=>i.id)],hidden=ids.length>0&&ids.every(isOff);
  const bulk='<div class="layer-bulk"><button type="button" id="layerHideAll" data-next="'+(hidden?'show':'hide')+'">'+(hidden?'모두 보이기':'모두 숨기기')+'</button>'+(own().length?'<button type="button" id="layerRemoveAll" class="danger">모두 빼기</button>':'')+'</div>';
  const html='<h3 class="ind-h">레이어 <small>'+count+'</small></h3>'+(count?bulk+'<div class="layer-list">'+rows+'</div>':'<p class="small muted">차트에 켠 지표나 그림이 없습니다.</p>')+'<p class="small muted">눈 모양을 눌러 차트에서 켜고 끕니다. 내가 추가한 지표는 '+own().length+'/'+MAX_OWN+'개입니다.</p>'
   +'<h3 class="ind-h">지표 추가</h3><input id="indSearch" type="search" placeholder="이름으로 찾기 (예: MACD, RSI, 볼린저)" value="'+esc(query)+'" autocomplete="off"><div class="chips" id="indCats">'+CATS.map(([k,l])=>'<button type="button" class="chip '+(k===category&&!query?'selected':'')+'" data-ind-cat="'+k+'">'+l+'</button>').join('')+'</div>'
   +'<div class="ind-list">'+(list.length?list.map(i=>'<button type="button" class="ind-pick" data-ind-add="'+esc(i.id)+'"><span>'+esc(i.name)+'</span><small>'+(i.placement==='pane'?'별도 창':'차트 위')+'</small></button>').join(''):'<p class="small muted">일치하는 지표가 없습니다.</p>')+'</div>'+bmHtml;
  sheet('지표 · 레이어',html,wire);
 }
 function summary(it){
  const def=safeDef(it.id);if(!def)return '';
  const parts=(def.inputs||[]).filter(x=>x.type==='number'&&it.settings&&it.settings[x.key]!==undefined).slice(0,3).map(x=>x.label+' '+it.settings[x.key]);
  return (def.placement==='pane'?'별도 창':'차트 위')+(parts.length?' · '+parts.join(' · '):'');
 }
 const safeDef=id=>{try{return getIndicator(id);}catch{return null;}};

 function wire(){
  $$('[data-layer-eye]').forEach(b=>b.onclick=()=>{const key=b.dataset.layerEye;setOff(key,!isOff(key));render();});
  const hideAll=$('#layerHideAll');if(hideAll)hideAll.onclick=()=>{setAllOff(hideAll.dataset.next==='hide');render();};
  const rmAll=$('#layerRemoveAll');if(rmAll)rmAll.onclick=()=>{const n=own().length,pc=layers().items.filter(i=>i.own<0).length;if(!n)return;
   if(!confirm('내 지표 '+n+'개를 모두 뺄까요?\n'+(pc?'PC 지표 '+pc+'개는 지울 수 없어 그대로 두고, ':'')+'그리기는 그대로입니다.'))return;removeAll();toast('내 지표 '+n+'개를 뺐습니다');render();};
  $$('[data-band-alert]').forEach(b=>b.onclick=()=>{let s={};try{s=JSON.parse(b.dataset.bandAlert);}catch{}bandAlert(s);});
 $$('[data-ind-cat]').forEach(b=>b.onclick=()=>{category=b.dataset.indCat;render();});
  const s=$('#indSearch');if(s)s.oninput=()=>{query=s.value;const pos=s.selectionStart;render();const n=$('#indSearch');n.focus();try{n.setSelectionRange(pos,pos);}catch{}};
  $$('[data-ind-add]').forEach(b=>b.onclick=()=>{
   if(own().length>=MAX_OWN)return toast('내 지표는 '+MAX_OWN+'개까지 추가할 수 있습니다');
   const def=safeDef(b.dataset.indAdd);if(!def)return;
   own().push({id:def.id,settings:defaultsOf(def)});commit();toast(def.name+' 추가');render();
  });
  $$('[data-ind-del]').forEach(b=>b.onclick=()=>{own().splice(Number(b.dataset.indDel),1);commit();render();});
  $$('[data-ind-edit]').forEach(b=>b.onclick=()=>editor(Number(b.dataset.indEdit)));
  $$('[data-ind-bm]').forEach(b=>b.onclick=()=>{
   const id=b.dataset.indBm,i=own().findIndex(x=>x.id===id);
   if(i>=0){own().splice(i,1);commit();render();return;}
   if(own().length>=MAX_OWN)return toast('내 지표는 '+MAX_OWN+'개까지 추가할 수 있습니다');
   const def=safeDef(id);if(!def)return;own().push({id:def.id,settings:defaultsOf(def)});commit();render();
  });
  const all=$('#bmAll');if(all)all.onclick=()=>{let n=0;for(const bm of bookmarks()){if(own().length>=MAX_OWN)break;if(own().some(x=>x.id===bm.id))continue;const def=safeDef(bm.id);if(!def)continue;own().push({id:def.id,settings:defaultsOf(def)});n++;}commit();toast(n+'개 추가'+(own().length>=MAX_OWN?' (최대 '+MAX_OWN+'개)':''));render();};
 }

 function field(x,v){
  const id='f_'+x.key,label='<span>'+esc(x.label||x.key)+'</span>';
  if(x.type==='number')return '<label class="field">'+label+'<input id="'+id+'" type="number" inputmode="decimal" step="'+(x.step??'any')+'" '+(x.min!==undefined?'min="'+x.min+'" ':'')+(x.max!==undefined?'max="'+x.max+'" ':'')+'value="'+esc(v)+'"></label>';
  if(x.type==='color')return '<label class="field">'+label+'<input id="'+id+'" type="color" value="'+(/^#[0-9a-fA-F]{6}$/.test(v)?v:'#4f8cff')+'"></label>';
  if(x.type==='boolean')return '<label class="setting-row">'+esc(x.label||x.key)+'<input id="'+id+'" type="checkbox" '+(v?'checked':'')+'></label>';
  if(x.type==='source')return '<label class="field">'+label+'<select id="'+id+'">'+(INDICATOR_SOURCES||[]).map(o=>'<option value="'+o.value+'" '+(o.value===v?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select></label>';
  if(x.type==='interval')return '<label class="field">'+label+'<select id="'+id+'">'+INTERVAL_OPTIONS.map(([k,l])=>'<option value="'+k+'" '+(k===(v||'')?'selected':'')+'>'+l+'</option>').join('')+'</select></label>';
  if(x.type==='select')return '<label class="field">'+label+'<select id="'+id+'">'+(x.options||[]).map(o=>'<option value="'+esc(o.value)+'" '+(o.value===v?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select></label>';
  if(x.type==='text')return '<label class="field">'+label+'<input id="'+id+'" type="text" maxlength="200" value="'+esc(v)+'"></label>';
  return '';
 }
 function read(x){
  const el=$('#f_'+x.key);if(!el)return undefined;
  if(x.type==='number'){const n=Number(el.value);if(!Number.isFinite(n))return x.default;return Math.min(x.max??Infinity,Math.max(x.min??-Infinity,n));}
  if(x.type==='boolean')return el.checked;
  return el.value;
 }
 function editor(index){
  const it=own()[index],def=it&&safeDef(it.id);if(!def)return;
  const inputs=(def.inputs||[]).filter(x=>['number','color','boolean','source','interval','select','text'].includes(x.type));
  let group='',html='';
  for(const x of inputs){if(x.group&&x.group!==group){group=x.group;html+='<h3 class="ind-h">'+esc(group)+'</h3>';}const v=it.settings&&it.settings[x.key]!==undefined?it.settings[x.key]:x.default;html+=field(x,v);}
  sheet((bmName(def.id)||def.name)+' 설정','<div class="ind-form">'+html+'</div><button id="indApply" class="primary wide">적용</button><button id="indReset" class="secondary wide">기본값으로</button><button id="indBack" class="secondary wide">← 지표 목록</button>',()=>{
   $('#indApply').onclick=()=>{const s={};for(const x of inputs){const v=read(x);if(v!==undefined)s[x.key]=v;}it.settings=s;commit();render();};
   $('#indReset').onclick=()=>{it.settings=defaultsOf(def);commit();editor(index);};
   $('#indBack').onclick=()=>render();
  });
 }
 render();
}
