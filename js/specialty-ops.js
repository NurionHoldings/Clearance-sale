const root = document.getElementById('specialtyRoot');
const status = document.getElementById('specialtyStatus');
const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const marketLabel = {luxury: '중고명품관', returns: '반품마켓'};
const orderLabel = {awaiting_payment: '결제 직전', cancelled: '취소'};
const deliveryLabel = {awaiting_partner: '배차 대기', assigned: '배송 연결', cancelled: '배송 취소'};
async function api(base, path, body) {
  const r = await fetch(base + path, {method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: body === undefined ? {} : {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(body)});
  const data = await r.json();
  if (!r.ok) throw Error(data.error || '처리에 실패했습니다.');
  return data;
}
function render(spec, academy) {
  root.innerHTML = `<section class="panel"><h2>중고명품관·반품마켓 상품</h2>
  <form id="productForm"><div class="fields"><label>전문관<select name="market"><option value="luxury">중고명품관</option><option value="returns">반품마켓</option></select></label><label>상품명<input name="title" required maxlength="80"></label></div>
  <div class="fields"><label>분류<input name="category" required maxlength="40" placeholder="bags 또는 fashion"></label><label>상태<input name="state" required maxlength="40" placeholder="good 또는 A"></label></div>
  <div class="fields"><label>판매가<input name="price" type="number" min="1" required></label><label>재고<input name="qtyOnHand" type="number" min="0" required></label></div>
  <div class="fields"><label>판매자<input name="sellerOfRecord" required maxlength="80"></label><label>사진 키<input name="photoKey" required maxlength="40" value="bag"></label></div>
  <label>상태 고지<textarea name="defects" maxlength="500"></textarea></label>
  <label class="check"><input name="ready" type="checkbox"> 공급·검수·고지·위험해소·공개 조건을 확인했습니다.</label>
  <button class="primary">상품 저장</button></form>
  <ul>${spec.products.map(p => `<li>${e(marketLabel[p.market] || p.market)} · ${e(p.title)} · ${p.price}원 · 공개 ${p.active ? '예' : '아니오'}</li>`).join('')}</ul></section>
  <section class="panel"><h2>전문관 주문·배송 연결</h2>${spec.orders.map(o => `<article class="batch"><h3>${e(o.title)} · ${e(orderLabel[o.status] || o.status)}</h3><p>${e(o.recipient_name)} · ${e(o.address)} · ${e(deliveryLabel[o.delivery_status] || o.delivery_status)}${o.partner_name ? ' · ' + e(o.partner_name) : ''}</p>${o.status === 'awaiting_payment' && o.delivery_status === 'awaiting_partner' ? `<form data-delivery="${o.id}"><label>배송업체명<input name="partnerName" required maxlength="80"></label><label>배송비<input name="deliveryFeeWon" type="number" min="0" value="0"></label><button class="primary">배송 연결</button></form>` : ''}${o.status === 'awaiting_payment' ? `<p><button type="button" data-cancel-order="${o.id}">주문 취소</button></p>` : ''}<p>결제 상태: 결제 연결 전 · 예약은 30분 후 자동 해제</p></article>`).join('') || '<p>접수된 주문이 없습니다.</p>'}</section>
  <section class="panel"><h2>라이브아카데미 과정</h2>
  <form id="courseForm"><div class="fields"><label>과정명<input name="title" required maxlength="80"></label><label>구분<select name="track"><option value="host">라이브 진행</option><option value="ops">방송 운영</option><option value="studio">스튜디오 실습</option></select></label></div>
  <label>과정 안내<textarea name="summary" required maxlength="300"></textarea></label>
  <div class="fields"><label>수강료<input name="tuitionWon" type="number" min="1" required></label><label>정원<input name="seats" type="number" min="0" required></label><label>사진 키<input name="photoKey" required maxlength="40" value="fashion"></label></div>
  <label class="check"><input name="active" type="checkbox"> 공개</label>
  <button class="primary">과정 저장</button></form>
  <ul>${academy.courses.map(c => `<li>${e(c.title)} · ${c.tuition_won}원 · 공개 ${c.active ? '예' : '아니오'}</li>`).join('')}</ul></section>
  <section class="panel"><h2>수강 접수·일정 확인</h2>${academy.enrollments.map(o => `<article class="batch"><h3>${e(o.title)} · ${e(orderLabel[o.status] || o.status)}</h3><p>${e(o.applicant_name)} · ${e(o.schedule_note || '일정 확인 대기')}</p>${o.status === 'awaiting_payment' && !o.schedule_note ? `<form data-schedule="${o.id}"><label>일정 안내<input name="scheduleNote" required maxlength="200"></label><button class="primary">일정 확인</button></form>` : ''}${o.status === 'awaiting_payment' ? `<p><button type="button" data-cancel-enroll="${o.id}">접수 취소</button></p>` : ''}<p>결제 상태: 결제 연결 전 · 예약은 30분 후 자동 해제</p></article>`).join('') || '<p>접수된 수강이 없습니다.</p>'}</section>`;
  document.getElementById('productForm').onsubmit = async ev => {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(ev.target));
    const ready = v.ready === 'on';
    try {
      await api('/specialty-api/', 'products', {
        market: v.market, title: v.title, category: v.category, state: v.state, grade: v.market === 'returns' ? v.state : undefined,
        price: Number(v.price), qtyOnHand: Number(v.qtyOnHand), sellerOfRecord: v.sellerOfRecord, photoKey: v.photoKey, defects: v.defects || '',
        authenticity: v.market === 'luxury' ? 'confirmed' : undefined, supplyApproved: ready, saleRights: ready, inspectionApproved: ready,
        disclosureApproved: ready, riskFlag: !ready, humanApproval: ready, actualPhoto: false, active: ready
      });
      await refresh();
      status.textContent = '상품을 저장했습니다. 결제대행사 연결 전입니다.';
    } catch (err) { status.textContent = err.message; }
  };
  document.getElementById('courseForm').onsubmit = async ev => {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(ev.target));
    try {
      await api('/academy-api/', 'courses', {title: v.title, track: v.track, summary: v.summary, tuitionWon: Number(v.tuitionWon), seats: Number(v.seats), photoKey: v.photoKey, active: v.active === 'on'});
      await refresh();
      status.textContent = '과정을 저장했습니다. 결제대행사 연결 전입니다.';
    } catch (err) { status.textContent = err.message; }
  };
  root.querySelectorAll('[data-delivery]').forEach(form => form.onsubmit = async ev => {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    try {
      await api('/specialty-api/', 'orders/' + form.dataset.delivery + '/delivery', {partnerName: v.partnerName, deliveryFeeWon: Number(v.deliveryFeeWon || 0)});
      await refresh();
      status.textContent = '배송업체를 연결했습니다. 결제대행사 연결 전입니다.';
    } catch (err) { status.textContent = err.message; }
  });
  root.querySelectorAll('[data-schedule]').forEach(form => form.onsubmit = async ev => {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    try {
      await api('/academy-api/', 'enrollments/' + form.dataset.schedule + '/schedule', {scheduleNote: v.scheduleNote});
      await refresh();
      status.textContent = '수강 일정을 확인했습니다. 결제대행사 연결 전입니다.';
    } catch (err) { status.textContent = err.message; }
  });
  root.querySelectorAll('[data-cancel-order]').forEach(btn => btn.onclick = async () => {
    try {
      await api('/specialty-api/', 'orders/' + btn.dataset.cancelOrder + '/admin-cancel', {});
      await refresh();
      status.textContent = '주문을 취소하고 예약 수량을 반환했습니다.';
    } catch (err) { status.textContent = err.message; }
  });
  root.querySelectorAll('[data-cancel-enroll]').forEach(btn => btn.onclick = async () => {
    try {
      await api('/academy-api/', 'enrollments/' + btn.dataset.cancelEnroll + '/admin-cancel', {});
      await refresh();
      status.textContent = '수강 접수를 취소하고 정원을 반환했습니다.';
    } catch (err) { status.textContent = err.message; }
  });
}
async function refresh() {
  const spec = await api('/specialty-api/', 'account');
  const academy = await api('/academy-api/', 'account');
  render(spec, academy);
  status.textContent = '전문관·아카데미 정보를 불러왔습니다. 결제대행사 연결 전입니다.';
}
refresh().catch(err => { status.textContent = err.message + ' 계약·정산센터에서 로그인한 뒤 다시 열어 주세요.'; });
