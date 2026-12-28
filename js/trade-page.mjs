import {sellerShopPath,sellerLoginPath} from './seller-links.mjs';
import { liveListings } from './catalog.mjs';
import { vendorByCode, wholesalePath } from './trade-vendors.mjs';
import { publicListing, priceLabel } from './trade-pricing.mjs';
import { checkoutFormHTML, getJSON, orderSummaryHTML, postJSON } from './checkout.mjs';
import { currentAccount, loginTrade, logoutTrade, refreshTradeSession, signupGeneral, signupRetail } from './trade-session.mjs';

const won = (n) => Number(n).toLocaleString('ko-KR') + '원';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const params = new URLSearchParams(location.search);
const page = document.body.dataset.tradePage;
const root = document.getElementById('tradeRoot');

function vendorCode() {
  return vendorByCode(params.get('vendor') || '')?.code || '';
}

function notice(message) {
  return `<p class="notice">${esc(message)}</p>`;
}

async function renderJoinHome() {
  const data = await getJSON('/trade-api/vendors');
  root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">FLYER QR</p><h1>찌라시 QR 입점 연결</h1><p>도매 찌라시 QR은 해당 입점 도매 사이트로, 소매 찌라시 QR은 사업자 회원 가입 화면으로 연결됩니다.</p></section>
  <div class="trade-grid">${data.vendors.map((v) => `<article class="trade-card"><strong>${esc(v.name)}</strong><p class="muted">${v.trade === 'direct' ? '플랫폼 직접판매' : '도매 입점 판매자'}</p><a href="${esc(v.wholesalePath)}">도매 사이트 열기</a><a href="${esc(v.retailJoinPath)}">소매 사업자 가입</a><a href="/qr-print.html?vendor=${esc(v.code)}">찌라시 QR 인쇄</a></article>`).join('')}</div>`;
}

async function renderWholesaleJoin() {
  const code = vendorCode();
  if (code) {
    location.replace(wholesalePath(code));
    return;
  }
  const data = await getJSON('/trade-api/vendors');
  root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">WHOLESALE QR</p><h1>도매 입점 사이트</h1><p>입점업체가 배포한 찌라시 QR을 찍으면 해당 업체의 도매 사이트로 바로 이동합니다.</p></section>
  <div class="trade-grid">${data.vendors.map((v) => `<article class="trade-card"><strong>${esc(v.name)}</strong><a class="primary" href="${esc(v.wholesalePath)}">${esc(v.name)} 도매 사이트</a></article>`).join('')}</div>
  <p class="trade-actions"><a href="/operations.html">도매 입점 계약·정산센터</a></p>`;
}

async function renderRetailJoin() {
  const code = vendorCode();
  const vendor = code ? await getJSON('/trade-api/vendors/' + code) : null;
  await refreshTradeSession();
  const account = currentAccount();
  if (account.role === 'retail' && account.status === 'active') {
    root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">RETAIL MEMBER</p><h1>소매 사업자 가입이 완료되었습니다</h1><p>${esc(account.businessName)} 계정으로 도매수량과 도매가를 확인하고 주문할 수 있습니다.</p><div class="trade-actions"><a class="primary" href="${vendor ? vendor.wholesalePath : '/#/market'}">상품 주문으로 이동</a></div></section>`;
    return;
  }
  root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">RETAIL QR</p><h1>소매 사업자 회원 가입</h1><p>${vendor ? esc(vendor.name) + ' 찌라시로 연결되었습니다. ' : ''}사업자 회원으로 가입하면 도매수량과 도매가로 주문 접수할 수 있습니다.</p></section>
  <section class="trade-panel"><form id="retailForm" class="trade-form">
    <label>상호<input name="businessName" maxlength="80" required></label>
    <label>사업자등록번호<input name="businessNumber" maxlength="12" required placeholder="0000000000"></label>
    <label>이메일<input name="email" type="email" maxlength="200" required></label>
    <label>비밀번호<input name="password" type="password" minlength="10" maxlength="80" required></label>
    <label class="check"><input name="consent" type="checkbox" required> 사업자 회원 정보 이용에 동의합니다. <a href="/privacy.html">개인정보처리방침</a></label>
    <button class="primary" type="submit">사업자 회원 가입</button>
    <p id="retailStatus" role="status"></p>
  </form></section>`;
  document.getElementById('retailForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const status = document.getElementById('retailStatus');
    try {
      await signupRetail({
        businessName: f.get('businessName'),
        businessNumber: f.get('businessNumber'),
        email: f.get('email'),
        password: f.get('password'),
        vendorCode: code,
        consent: f.get('consent') === 'on'
      });
      location.href = vendor ? vendor.wholesalePath : '/#/market';
    } catch (err) {
      status.textContent = err.message;
    }
  });
}

async function renderWholesaleSite() {
  const code = vendorCode();
  if (!code) {
    location.replace('/join/wholesale/');
    return;
  }
  const vendor = await getJSON('/trade-api/vendors/' + code);
  await refreshTradeSession();
  const account = currentAccount();
  let products = liveListings().filter((p) => p.sellerId === vendor.sellerId).map((p) => publicListing(p, account));
  try {
    const catalog = await getJSON('/commerce-api/catalog');
    products = (catalog.products || []).filter((p) => p.sellerId === vendor.sellerId);
  } catch {}
  root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">WHOLESALE SITE</p><h1>${esc(vendor.name)}</h1><p>도매 입점 사이트입니다. 일반 고객과 일반 회원에게는 일반가격을, 소매 사업자에게는 도매수량과 도매가를 표시합니다.</p>
    <p class="trade-price-banner" data-price-banner></p>
    <div class="trade-actions"><a href="${esc(vendor.retailJoinPath)}">소매 사업자 가입</a><a href="/login/business/">사업자 로그인</a><a href="/qr-print.html?vendor=${esc(vendor.code)}">찌라시 QR 인쇄</a></div><div class="trade-actions" data-connected-seller hidden></div></section>
    <div class="trade-grid">${products.map((p) => `<article class="trade-card"><strong>${esc(p.title)}</strong><p>${esc(priceLabel(p))} ${won(p.price)}</p>${p.priceKind === 'wholesale' ? `<p class="trade-wholesale-note">도매수량 ${p.wholesaleMinQty}개 이상</p>` : '<p class="muted">일반가격</p>'}<p class="muted">판매가능 ${p.available ?? (p.qtyOnHand - p.qtyReserved)}개 · 연출 이미지</p><button type="button" data-order="${esc(p.id)}">주문 접수</button><div data-order-box="${esc(p.id)}"></div></article>`).join('') || '<p class="notice">이 입점 사이트에 공개된 상품이 없습니다.</p>'}</div>`;
  // The legacy vendor code remains a customer QR / pricing route, never a merchant login.
  if (vendorByCode(code)?.trade === 'wholesale') {
    void getJSON('/catalog-api/vendor/'+encodeURIComponent(code)).then(({sellerId})=>{
      const path=sellerShopPath(sellerId), box=root.querySelector('[data-connected-seller]');
      if(!path||!box)return;
      for(const [href,label] of [[path,'검증 업체 판매 페이지'],[sellerLoginPath(sellerId),'입점업체 로그인 · 사진 편집']]){
        const a=document.createElement('a');a.href=href;a.textContent=label;box.append(a);
      }
      box.hidden=false;
    }).catch(()=>{}); // An unlinked/stale code has no merchant edit path.
  }
  document.querySelector('[data-price-banner]').textContent = account.priceKind === 'wholesale' ? '소매 사업자 로그인 · 도매수량과 도매가' : '일반가격 표시 중';
  root.querySelectorAll('[data-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const product = products.find((p) => p.id === btn.dataset.order);
      const box = root.querySelector(`[data-order-box="${product.id}"]`);
      box.innerHTML = checkoutFormHTML('order-' + product.id, { minQty: product.minOrderQty || 1, priceKind: product.priceKind });
      box.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        try {
          const order = await postJSON('/commerce-api/orders', {
            listingId: product.id,
            qty: Number(f.get('qty')),
            recipientName: f.get('recipientName'),
            phone: f.get('phone'),
            address: f.get('address'),
            consent: f.get('consent') === 'on'
          });
          box.innerHTML = orderSummaryHTML(order);
        } catch (err) {
          box.insertAdjacentHTML('beforeend', notice(err.message));
        }
      });
    });
  });
}

function bindLoginForm(role) {
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const status = document.getElementById('loginStatus');
    try {
      await loginTrade({ email: f.get('email'), password: f.get('password'), role });
      location.href = '/#/market';
    } catch (err) {
      status.textContent = err.message;
    }
  });
}

async function renderLoggedInAccount(account) {
  root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">ACCOUNT</p><h1>${esc(account.email)}</h1><p>${account.role === 'retail' ? '소매 사업자 · 도매수량과 도매가' : '일반 회원 · 일반가격'}</p>
    <div class="trade-actions"><a class="primary" href="/#/market">상품 보기</a><button type="button" id="logoutBtn">로그아웃</button></div></section>`;
  document.getElementById('logoutBtn').onclick = async () => { await logoutTrade(); location.reload(); };
}

async function renderAccount() {
  await refreshTradeSession();
  const account = currentAccount();
  if (account.role === 'general' || account.role === 'retail') {
    await renderLoggedInAccount(account);
    return;
  }
  root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">ACCOUNT</p><h1>로그인 창을 선택하세요</h1><p>개인 회원은 일반가격으로, 소매 사업자는 도매수량과 도매가로 주문합니다.</p></section>
  <div class="login-choice">
    <a class="login-choice-card personal" href="/login/personal/"><strong>개인 로그인</strong><span>일반 회원 · 일반가격</span></a>
    <a class="login-choice-card business" href="/login/business/"><strong>사업자 로그인</strong><span>소매 사업자 · 도매수량과 도매가</span></a>
  </div>
  <p class="trade-actions"><a href="/#/market">로그인 없이 둘러보기</a></p>`;
}

async function renderPersonalLogin() {
  await refreshTradeSession();
  const account = currentAccount();
  if (account.role === 'general') {
    await renderLoggedInAccount(account);
    return;
  }
  if (account.role === 'retail') {
    root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">PERSONAL</p><h1>개인 로그인</h1><p>현재 사업자 계정으로 로그인되어 있습니다.</p><div class="trade-actions"><a class="primary" href="/login/business/">사업자 로그인 창</a><a href="/#/market">상품 보기</a></div></section>`;
    return;
  }
  root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">PERSONAL</p><h1>개인 로그인</h1><p>개인 회원은 일반가격으로 주문 접수합니다.</p></section>
  <section class="trade-panel"><form id="loginForm" class="trade-form"><h2>개인 로그인</h2>
    <label>이메일<input name="email" type="email" required></label>
    <label>비밀번호<input name="password" type="password" minlength="10" required></label>
    <button class="primary" type="submit">개인 로그인</button><p id="loginStatus" role="status"></p></form></section>
  <section class="trade-panel"><form id="generalForm" class="trade-form"><h2>개인 회원 가입</h2>
    <label>이메일<input name="email" type="email" required></label>
    <label>비밀번호<input name="password" type="password" minlength="10" required></label>
    <label class="check"><input name="consent" type="checkbox" required> 회원 정보 이용에 동의합니다. <a href="/privacy.html">개인정보처리방침</a></label>
    <button type="submit">개인 회원 가입</button><p id="generalStatus" role="status"></p></form></section>
  <p class="trade-actions"><a href="/login/business/">사업자 로그인</a><a href="/account.html">로그인 창 선택</a></p>`;
  bindLoginForm('general');
  document.getElementById('generalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await signupGeneral({ email: f.get('email'), password: f.get('password'), consent: f.get('consent') === 'on' });
      location.href = '/#/market';
    } catch (err) {
      document.getElementById('generalStatus').textContent = err.message;
    }
  });
}

async function renderBusinessLogin() {
  await refreshTradeSession();
  const account = currentAccount();
  if (account.role === 'retail' && account.status === 'active') {
    await renderLoggedInAccount(account);
    return;
  }
  if (account.role === 'general') {
    root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">BUSINESS</p><h1>사업자 로그인</h1><p>현재 개인 계정으로 로그인되어 있습니다.</p><div class="trade-actions"><a class="primary" href="/login/personal/">개인 로그인 창</a><a href="/#/market">상품 보기</a></div></section>`;
    return;
  }
  root.innerHTML = `<section class="trade-hero"><p class="trade-kicker">BUSINESS</p><h1>사업자 로그인</h1><p>소매 사업자는 도매수량과 도매가로 주문 접수합니다.</p></section>
  <section class="trade-panel"><form id="loginForm" class="trade-form"><h2>사업자 로그인</h2>
    <label>이메일<input name="email" type="email" required></label>
    <label>비밀번호<input name="password" type="password" minlength="10" required></label>
    <button class="primary" type="submit">사업자 로그인</button><p id="loginStatus" role="status"></p></form></section>
  <section class="trade-panel"><form id="retailForm" class="trade-form"><h2>사업자 회원 가입</h2>
    <label>상호<input name="businessName" maxlength="80" required></label>
    <label>사업자등록번호<input name="businessNumber" maxlength="12" required placeholder="0000000000"></label>
    <label>이메일<input name="email" type="email" maxlength="200" required></label>
    <label>비밀번호<input name="password" type="password" minlength="10" maxlength="80" required></label>
    <label class="check"><input name="consent" type="checkbox" required> 사업자 회원 정보 이용에 동의합니다. <a href="/privacy.html">개인정보처리방침</a></label>
    <button type="submit">사업자 회원 가입</button><p id="retailStatus" role="status"></p></form></section>
  <p class="trade-actions"><a href="/login/personal/">개인 로그인</a><a href="/account.html">로그인 창 선택</a></p>`;
  bindLoginForm('retail');
  document.getElementById('retailForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await signupRetail({
        businessName: f.get('businessName'),
        businessNumber: f.get('businessNumber'),
        email: f.get('email'),
        password: f.get('password'),
        consent: f.get('consent') === 'on'
      });
      location.href = '/#/market';
    } catch (err) {
      document.getElementById('retailStatus').textContent = err.message;
    }
  });
}

async function renderPrint() {
  const code = vendorCode();
  const vendor = code ? await getJSON('/trade-api/vendors/' + code) : null;
  const q = vendor ? '&vendor=' + encodeURIComponent(vendor.code) : '';
  root.innerHTML = `<section class="trade-hero trade-print"><p class="trade-kicker">PRINT QR</p><h1>찌라시 QR 인쇄</h1><p>${vendor ? esc(vendor.name) : '플랫폼 공통'} 찌라시에 아래 QR을 인쇄하면 해당 화면으로 바로 연결됩니다.</p>
    <div class="trade-qr">
      <figure><img src="/trade-api/qr.svg?kind=wholesale${q}" alt="도매 입점 사이트 QR"><figcaption>도매 입점 사이트 QR</figcaption></figure>
      <figure><img src="/trade-api/qr.svg?kind=retail${q}" alt="소매 사업자 가입 QR"><figcaption>소매 사업자 가입 QR</figcaption></figure>
    </div>
    <p class="trade-actions"><button type="button" onclick="print()">인쇄</button></p></section>`;
}

const pages = {
  join: renderJoinHome,
  'join-wholesale': renderWholesaleJoin,
  'join-retail': renderRetailJoin,
  wholesale: renderWholesaleSite,
  account: renderAccount,
  'login-personal': renderPersonalLogin,
  'login-business': renderBusinessLogin,
  print: renderPrint
};

refreshTradeSession().then(() => pages[page]?.()).catch((err) => {
  root.innerHTML = notice(err.message || '화면을 불러오지 못했습니다.');
});
