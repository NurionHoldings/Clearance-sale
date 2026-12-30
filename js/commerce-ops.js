const root = document.getElementById('commerceRoot');
const status = document.getElementById('commerceStatus');
const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const orderLabel = {awaiting_payment: '결제 직전', cancelled: '취소'};
const retailLabel = {pending: '승인 대기', active: '승인', suspended: '이용 정지'};

async function api(base, path, body) {
  const r = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: body === undefined ? {} : {'Content-Type': 'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || '처리에 실패했습니다.');
  return data;
}

function render(orders, retailers) {
  root.innerHTML = `<section class="panel"><h2>일반 카탈로그 주문</h2>
  <p class="hint">결제 대기 예약은 30분 후 자동 해제됩니다. 관리자 취소는 예약 수량을 바로 반환합니다.</p>
  ${orders.map((o) => `<article class="batch"><h3>${e(o.title)} · ${e(orderLabel[o.status] || o.status)}</h3>
    <p>${e(o.recipient_name)} · ${e(o.phone)} · ${e(o.address)}</p>
    <p>수량 ${e(o.qty)} · ${e(o.price_kind === 'wholesale' ? '도매가' : '일반가')} · ${e(o.delivery_status)}</p>
    ${o.status === 'awaiting_payment' ? `<p><button type="button" data-cancel="${e(o.id)}">주문 취소</button></p>` : ''}
    <p>결제 상태: 결제 연결 전</p></article>`).join('') || '<p>접수된 주문이 없습니다.</p>'}</section>
  <section class="panel"><h2>사업자 회원 승인</h2>
  <p class="hint">가입 직후 상태는 승인 대기입니다. 승인 전에는 일반가격이 적용됩니다.</p>
  ${retailers.map((a) => `<article class="batch"><h3>${e(a.businessName)} · ${e(retailLabel[a.status] || a.status)}</h3>
    <p>${e(a.email)} · 사업자등록번호 ${e(a.businessNumber)}</p>
    ${a.status === 'pending' ? `<p><button type="button" class="primary" data-approve="${e(a.id)}">도매가 승인</button> <button type="button" data-reject="${e(a.id)}">가입 거절</button></p>` : ''}</article>`).join('') || '<p>등록된 사업자 회원이 없습니다.</p>'}</section>`;
  root.querySelectorAll('[data-cancel]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api('/commerce-api/', 'orders/' + btn.dataset.cancel + '/admin-cancel', {});
        await refresh();
        status.textContent = '주문을 취소하고 예약 수량을 반환했습니다.';
      } catch (err) { status.textContent = err.message; }
    };
  });
  root.querySelectorAll('[data-approve]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api('/trade-api/', 'admin/retailers/' + btn.dataset.approve + '/approve', {});
        await refresh();
        status.textContent = '사업자 회원을 승인했습니다. 이후 로그인부터 도매가가 적용됩니다.';
      } catch (err) { status.textContent = err.message; }
    };
  });
  root.querySelectorAll('[data-reject]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api('/trade-api/', 'admin/retailers/' + btn.dataset.reject + '/reject', {});
        await refresh();
        status.textContent = '사업자 가입을 거절했습니다.';
      } catch (err) { status.textContent = err.message; }
    };
  });
}

async function refresh() {
  const catalog = await api('/commerce-api/', 'account');
  const retail = await api('/trade-api/', 'admin/retailers');
  render(catalog.orders || [], retail.accounts || []);
  status.textContent = '주문·사업자 회원 정보를 불러왔습니다. 결제대행사 연결 전입니다.';
}

refresh().catch((err) => {
  status.textContent = err.message + ' 계약·정산센터에서 관리자로 로그인한 뒤 다시 열어 주세요.';
});
