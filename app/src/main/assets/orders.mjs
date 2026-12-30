// Mobile order entry delegates to the PC's existing confirmation and account controls.
export function installOrders({getState,pcRead,sheet,toast,esc,day}){
 const $=s=>document.querySelector(s);let side='BUY',accounts=[],busy=false,lastResult=null,generation=0;
 const number=(v,c='KRW')=>Number(v).toLocaleString('ko-KR',{maximumFractionDigits:c==='KRW'?0:4})+' '+c;
 async function render(){
  const g=++generation,s=getState(),host=$('#ordersContent');
  host.innerHTML=`<div class="notice">${esc(s.name)} · ${esc(s.symbol)}<br>연결된 PC의 계좌로 주문합니다. 휴대폰에서 내용을 확인한 뒤 PC에서도 승인해주세요.</div><div id="orderForm"><p class="small muted">PC 주문 계좌를 확인하고 있습니다…</p></div><div id="orderResult" class="order-status"></div>`;
  if(s.provider!=='pc'){host.querySelector('#orderForm').innerHTML='<div class="empty">PC 관심목록에서 주식 종목을 선택해주세요.<br>Upbit·Binance는 시세 확인을 지원합니다.</div>';return;}
  try{
   const r=await pcRead('orderAccounts');if(g!==generation)return;accounts=r.accounts.filter(a=>a.ready);
   if(!accounts.length)throw Error('PC에서 주문용 계좌와 API를 먼저 연결해주세요.');
   $('#orderForm').innerHTML=`<div class="order-side"><button id="orderBuy" class="secondary buy ${side==='BUY'?'selected':''}">매수</button><button id="orderSell" class="secondary sell ${side==='SELL'?'selected':''}">매도</button></div><label class="field"><span>PC 주문 계좌</span><select id="orderAccount">${accounts.map((a,i)=>`<option value="${i}" ${a.provider!=='toss'&&!/^\d{6}$/.test(s.symbol)?'disabled':''}>${esc(a.label)}${a.demo?' [모의]':a.live?' [실주문]':' [실주문 꺼짐]'}</option>`).join('')}</select></label><label class="field"><span>주문 방식</span><select id="orderType"><option value="LIMIT">지정가</option><option value="MARKET">시장가</option></select></label><div class="fieldgrid"><label class="field"><span>수량 (주)</span><input id="orderQty" type="number" inputmode="numeric" min="1" max="1000000" step="1" value="1"></label><label class="field"><span>지정 가격</span><input id="orderPrice" type="number" inputmode="decimal" min="0" step="any" placeholder="가격 입력"></label></div><div id="orderMode" class="notice"></div><button id="prepareOrder" class="primary wide">주문 내용 확인</button><button id="openOrders" class="secondary wide">PC 미체결 주문 조회</button>`;
   const update=()=>{const a=accounts[Number($('#orderAccount').value)];$('#orderMode').textContent=a.demo?'모의 주문 · 실제 자금이 사용되지 않습니다':a.live?'PC 실주문 사용 중 · 최종 주문 전 PC 승인이 필요합니다':'PC 실주문이 꺼져 있습니다. PC에서 설정해주세요';$('#prepareOrder').disabled=busy||(!a.demo&&!a.live);$('#orderPrice').disabled=$('#orderType').value==='MARKET';};
   $('#orderAccount').onchange=$('#orderType').onchange=update;
   for(const [id,value]of [['orderBuy','BUY'],['orderSell','SELL']])$('#'+id).onclick=()=>{side=value;$('#orderBuy').classList.toggle('selected',side==='BUY');$('#orderSell').classList.toggle('selected',side==='SELL');};
   $('#prepareOrder').onclick=prepare;$('#openOrders').onclick=showOpen;update();
   void pcRead('quotes',{symbols:[s.symbol]}).then(r=>{if(g!==generation)return;const rows=Array.isArray(r.data)?r.data:r.data?.prices||[],q=rows.find(q=>q.symbol===s.symbol),price=Number(q?.lastPrice??q?.price);if(price>0&&!$('#orderPrice').value)$('#orderPrice').value=/^\d{6}$/.test(s.symbol)?Math.round(price):price.toFixed(price>=1?2:4);}).catch(()=>{});
   if(lastResult)$('#orderResult').textContent=lastResult;
  }catch(e){if(g===generation){$('#orderForm').innerHTML=`<div class="empty">${esc(e.message)}</div><button id="retryOrders" class="secondary wide">다시 조회</button>`;$('#retryOrders').onclick=render;}}
 }
 async function prepare(){if(busy)return;busy=true;$('#prepareOrder').disabled=true;
  try{const s=getState(),a=accounts[Number($('#orderAccount').value)],quantity=Number($('#orderQty').value),price=Number($('#orderPrice').value),orderType=$('#orderType').value;if(!Number.isInteger(quantity)||quantity<1||quantity>1000000)throw Error('수량은 1~1,000,000주의 정수로 입력해주세요');if(orderType==='LIMIT'&&(!Number.isFinite(price)||price<=0))throw Error('지정 가격을 입력해주세요');
   const p=await pcRead('orderPrepare',{symbol:s.symbol,provider:a.provider,accountId:a.id,side,orderType,quantity,price});
   sheet(p.demo?'모의 주문 확인':'실제 주문 확인',`<div class="notice">${p.demo?'모의 계좌':'실제 계좌'} · 이 확인은 60초 동안 유효합니다.</div><dl class="confirm-order"><dt>종목 · 방향</dt><dd>${esc(s.name)} (${esc(p.symbol)}) · ${p.side==='BUY'?'매수':'매도'}</dd><dt>계좌</dt><dd>${esc(p.account)}</dd><dt>수량 · 방식</dt><dd>${p.quantity.toLocaleString()}주 · ${p.orderType==='LIMIT'?'지정가':'시장가'}</dd><dt>${p.orderType==='LIMIT'?'지정 가격':'참고 현재가'}</dt><dd>${number(p.price,p.currency)}</dd><dt>예상 금액 · 수수료 제외</dt><dd class="order-total">${number(p.estimated,p.currency)}</dd></dl>${p.orderType==='MARKET'?'<p class="small muted">시장가의 실제 체결 가격과 금액은 달라질 수 있습니다.</p>':''}<button id="confirmOrder" class="primary wide">내용 확인 · PC에 승인 요청</button><button id="cancelOrderConfirm" class="secondary wide">돌아가기</button>`,()=>{
    $('#cancelOrderConfirm').onclick=()=>$('#sheet').close();$('#confirmOrder').onclick=async()=>{if(busy)return;busy=true;$('#confirmOrder').disabled=true;$('#confirmOrder').textContent='PC에서 승인해주세요…';
     try{const r=await pcRead('orderCommit',{id:p.id,confirmed:true});const statuses={MOCK:'모의 주문 완료',DEMO_SENT:'증권사 모의 주문 전송',SENT:'주문 전송 완료 · 체결 상태는 PC에서 확인',CANCELLED:'PC에서 주문 승인을 취소했습니다'};lastResult=(statuses[r.status]||'PC 주문 상태 확인 필요')+' · '+day(Date.now());$('#sheet').close();toast(lastResult);}
     catch(e){lastResult=e.message+' · 전송 여부가 불확실하면 재전송 전에 PC의 주문·체결 내역을 확인해주세요';$('#sheet').close();toast('PC 주문 내역을 확인해주세요');}
     finally{busy=false;if($('#orderResult'))$('#orderResult').textContent=lastResult;if($('#prepareOrder'))$('#prepareOrder').disabled=false;}
    };
   });
  }catch(e){toast(e.message);}finally{busy=false;if($('#prepareOrder'))$('#prepareOrder').disabled=false;}
 }
 async function showOpen(){try{const a=accounts[Number($('#orderAccount').value)],r=await pcRead('openOrders',{provider:a.provider,accountId:a.id}),rows=Array.isArray(r.data)?r.data:r.data?.orders||[];sheet('PC 미체결 주문',rows.length?rows.map(o=>`<div class="history-row"><strong>${esc(o.symbol||o.name)} · ${esc(o.side||'')}</strong><small>수량 ${esc(o.quantity??o.qty??'—')} · 가격 ${esc(o.price??'—')} · ${esc(o.orderId||o.orderNo||'')}</small></div>`).join(''):'<div class="empty">미체결 주문이 없습니다.</div>');}catch(e){toast(e.message);}}
 return render;
}
