const won=n=>Number(n||0).toLocaleString('ko-KR')+'원';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function deliveryLabel(delivery){
 if(!delivery)return '배송 정보 없음';
 if(delivery.status==='assigned')return '배달업체 연결 · '+(delivery.partner_name||delivery.partnerName||'');
 if(delivery.status==='cancelled')return '배송 취소';
 return '배달업체 배차 대기';
}

export function orderSummaryHTML(order){
 const fee=order.deliveryFeeWon??0, quote=order.quoteWon??order.goodsWon;
 const kind=order.priceKind==='wholesale'?'도매가':'일반가';
 return `<section class="checkout-result" aria-live="polite"><h3>주문 접수 · 결제 직전</h3>
 <p>주문번호 ${esc(order.id)}</p>
 <p>${esc(kind)} ${won(order.unitPrice)} · 수량 ${esc(order.qty)}개</p>
 <p>상품 금액 ${won(order.goodsWon)} · 배송비 ${fee?won(fee):'배차 후 확정'}</p>
 <p><strong>결제 예정 금액 ${won(quote)}</strong></p>
 <p>${esc(deliveryLabel(order.delivery))}</p>
 <p class="notice">결제대행사 연결 전입니다. 이 주문은 접수·재고 예약만 되었고 결제완료로 처리하지 않습니다. 결제 대기 예약은 30분 후 자동 해제됩니다.</p>
 ${order.lookupToken?`<p class="muted">조회 확인값 ${esc(order.lookupToken)}</p>`:''}
 </section>`;
}

export function checkoutFormHTML(id='checkoutForm', options={}){
 const min=Math.max(1, Number(options.minQty)||1);
 const wholesale=options.priceKind==='wholesale';
 return `<form id="${id}" class="checkout-form">
  <div class="fields"><label>받는 분<input name="recipientName" maxlength="40" required></label><label>휴대전화<input name="phone" maxlength="20" required placeholder="01012345678"></label></div>
  <label>주문 수량<input name="qty" type="number" min="${min}" max="${wholesale?200:20}" step="1" value="${min}" required></label>
  ${wholesale?`<p class="muted">도매 주문은 ${min}개 이상부터 접수합니다.</p>`:'<p class="muted">일반 주문은 일반가격으로 접수합니다.</p>'}
  <label>배송 주소<input name="address" maxlength="300" required></label>
  <label class="check"><input name="consent" type="checkbox" required> 배송을 위한 수령 정보 이용에 동의합니다. <a href="/privacy.html">개인정보처리방침</a> · <a href="/terms.html">이용약관</a></label>
  <p><button class="primary" type="submit">주문 접수</button></p>
  <p class="muted">주문 접수 후 배송 연결과 결제 예정 금액을 확인합니다. 결제대행사 연결 전이라 결제는 진행하지 않습니다.</p>
 </form>`;
}

export async function postJSON(url,body){
 const r=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await r.json().catch(()=>({error:'서버 응답을 읽지 못했습니다.'}));
 if(!r.ok)throw Error(data.error||'요청에 실패했습니다.');
 return data;
}

export async function getJSON(url){
 const r=await fetch(url,{credentials:'same-origin'});
 const data=await r.json().catch(()=>({error:'서버 응답을 읽지 못했습니다.'}));
 if(!r.ok)throw Error(data.error||'요청에 실패했습니다.');
 return data;
}
