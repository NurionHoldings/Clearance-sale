import {markets, filters, visibleListings, soldListings, luxuryBoard} from './specialty-market.mjs';
import {checkoutFormHTML, orderSummaryHTML, deliveryLabel, postJSON, getJSON} from './checkout.mjs';
import {hallReturnNav} from './hall-chrome.mjs';
import {displayPhotoCaption} from './photo-library.mjs';

const market = document.body.dataset.specialty;
const config = markets[market];
const category = document.querySelector('#sm-category');
const state = document.querySelector('#sm-state');
const tabs = [...document.querySelectorAll('[data-category]')];
const result = document.querySelector('#sm-results');
const count = document.querySelector('#sm-count');
const notice = document.querySelector('#sm-empty');
const listBox = document.querySelector('#sm-products');
const listView = document.querySelector('#sm-list-view');
const detailView = document.querySelector('#sm-detail-view');
const returnBox = document.querySelector('#sm-return');
const catalogTitle = document.querySelector('#sm-catalog-title');
const countNote = document.querySelector('#sm-count-note');
const emptyTitle = document.querySelector('#sm-empty-title');
const boardNote = document.querySelector('#sm-board-note');
const boardTabs = [...document.querySelectorAll('[data-board]')];
const won = n => Number(n || 0).toLocaleString('ko-KR') + '원';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let catalog = [];
let sold = [];

function addOptions(select, values) {
  select.replaceChildren(...Object.entries(values).map(([value, label]) => new Option(label, value)));
}
addOptions(category, config.categories);
addOptions(state, config.states);

function selected() {
  return filters(market, new URLSearchParams(location.search));
}
function board() {
  return market === 'luxury' ? luxuryBoard(new URLSearchParams(location.search)) : 'sale';
}
function productId() {
  return new URLSearchParams(location.search).get('product') || '';
}
function listURL(sel = selected(), nextBoard = board()) {
  const params = new URLSearchParams();
  if (nextBoard === 'sold') params.set('board', 'sold');
  if (sel.category !== 'all') params.set('category', sel.category);
  if (sel.state !== 'all') params.set('state', sel.state);
  const s = params.toString();
  return location.pathname + (s ? '?' + s : '');
}
function detailURL(id, sel = selected(), nextBoard = board()) {
  const params = new URLSearchParams(listURL(sel, nextBoard).split('?')[1] || '');
  params.set('product', id);
  return location.pathname + '?' + params.toString();
}
function lastOrder() {
  try { return JSON.parse(sessionStorage.getItem('specialty-last-' + market) || 'null'); }
  catch { return null; }
}

function renderList() {
  const sel = selected();
  const soldBoard = board() === 'sold';
  category.value = sel.category;
  state.value = sel.state;
  tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.category === sel.category)));
  boardTabs.forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.board === (soldBoard ? 'sold' : 'sale'))));
  if (catalogTitle) catalogTitle.textContent = soldBoard ? '거래완료' : config.title + ' 상품';
  if (boardNote) boardNote.textContent = soldBoard
    ? '다판다에서 거래가 끝난 중고명품만 표시합니다. 다른 사이트의 상품명·사진·가격·판매자 정보는 가져오지 않습니다.'
    : '다판다에서 판매 승인된 상품만 표시합니다.';
  if (countNote) countNote.textContent = soldBoard ? '다판다 거래완료만 표시' : '판매 승인 상품만 표시';
  if (emptyTitle) emptyTitle.textContent = soldBoard ? '거래완료 상품' : '판매 승인 상품';
  const list = soldBoard ? soldListings(market, sel, sold) : visibleListings(market, sel, catalog);
  count.textContent = (soldBoard ? '거래완료 ' : '등록 상품 ') + list.length + '개';
  notice.textContent = (sel.category === 'all' ? '전체 상품' : config.categories[sel.category]) + ' · ' + config.states[sel.state] + (list.length
    ? (soldBoard ? ' — 다판다 거래완료 상품입니다.' : ' — 판매 승인 상품입니다.')
    : (soldBoard ? ' — 현재 다판다에서 거래가 끝난 중고명품이 없습니다. 결제대행사 연결 전이라 접수 중인 주문을 거래완료로 표시하지 않습니다.' : ' — 현재 등록된 판매 상품이 없습니다.'));
  result.querySelector('.sm-empty').hidden = list.length > 0;
  result.dataset.category = sel.category;
  result.dataset.state = sel.state;
  result.dataset.board = soldBoard ? 'sold' : 'sale';
  listBox.innerHTML = list.map(item => soldBoard
    ? `<a class="sm-product sm-sold" href="${esc(detailURL(item.id, sel, 'sold'))}" data-product="${esc(item.id)}"><figure><img src="../assets/photos/${esc(item.photoKey)}.webp" alt="" width="640" height="640"><span class="sm-sold-stamp">거래완료</span></figure><div><span class="muted">${esc(displayPhotoCaption(item.photoCaption))}</span><strong>${esc(item.title)}</strong><span>${esc(config.categories[item.category])} · ${esc(config.states[item.state])}</span><span>다판다 거래완료</span></div></a>`
    : `<a class="sm-product" href="${esc(detailURL(item.id, sel))}" data-product="${esc(item.id)}"><figure><img src="../assets/photos/${esc(item.photoKey)}.webp" alt="" width="640" height="640"></figure><div><span class="muted">${esc(displayPhotoCaption(item.photoCaption))}</span><strong>${esc(item.title)}</strong><span>${esc(config.categories[item.category])} · ${esc(config.states[item.state])}</span><span>${won(item.price)} · 판매가능 ${item.available}개</span></div></a>`
  ).join('');
}

async function loadCatalog() {
  try {
    const data = await getJSON('/specialty-api/catalog?market=' + encodeURIComponent(market));
    catalog = (data.products || []).map(p => ({
      ...p,
      market,
      quantity: p.available,
      supplyApproved: true,
      saleRights: true,
      inspectionApproved: true,
      disclosureApproved: true,
      riskFlag: false,
      authenticity: market === 'luxury' ? 'confirmed' : undefined,
      humanApproval: market === 'luxury',
      grade: p.grade || p.state
    }));
  } catch (err) {
    catalog = [];
    notice.textContent = err.message;
  }
  if (market !== 'luxury') {
    sold = [];
    return;
  }
  try {
    const data = await getJSON('/specialty-api/completed?market=luxury');
    sold = (data.products || []).map(p => ({...p, market, sold: true, quantity: 0, grade: p.grade || p.state}));
  } catch (err) {
    sold = [];
    if (board() === 'sold') notice.textContent = err.message;
  }
}

function factsHTML(item) {
  const soldItem = item.sold === true;
  return `<dl class="sm-detail-facts">
    <div><dt>판매자</dt><dd>${esc(item.sellerOfRecord)}</dd></div>
    <div><dt>분류</dt><dd>${esc(config.categories[item.category] || item.category)}</dd></div>
    <div><dt>상태</dt><dd>${esc(config.states[item.state] || item.state)}</dd></div>
    <div><dt>${soldItem ? '거래 상태' : '판매가능'}</dt><dd>${soldItem ? '거래완료' : item.available + '개'}</dd></div>
    <div><dt>상태 고지</dt><dd>${esc(item.defects || '상태 고지는 검수 기록을 따릅니다.')}</dd></div>
    <div><dt>배송 안내</dt><dd>${soldItem ? '거래가 끝난 상품입니다. 구매자 정보는 공개하지 않습니다.' : '주문 접수 후 배달·배송업체 연결을 진행합니다. 결제대행사 연결 전입니다.'}</dd></div>
  </dl>`;
}

async function currentItem(id) {
  if (board() === 'sold') {
    const listed = sold.find(p => p.id === id);
    if (listed) return listed;
    try {
      const item = await getJSON('/specialty-api/completed/' + encodeURIComponent(id));
      return {...item, market, sold: true, quantity: 0, grade: item.grade || item.state};
    } catch {
      return null;
    }
  }
  const listed = catalog.find(p => p.id === id);
  if (listed) return listed;
  const saved = lastOrder();
  if (saved?.product?.id === id) return saved.product;
  try {
    const item = await getJSON('/specialty-api/products/' + encodeURIComponent(id));
    return {...item, market, quantity: item.available, grade: item.grade || item.state};
  } catch {
    return null;
  }
}

async function renderDetail(id) {
  const item = await currentItem(id);
  const sel = selected();
  returnBox.innerHTML = hallReturnNav(listURL(sel));
  if (!item) {
    detailView.innerHTML = `<div class="sm-empty"><h1 tabindex="-1">상품을 찾을 수 없습니다.</h1><p>${board() === 'sold' ? '거래완료 목록에서 다시 선택해 주세요.' : '판매 승인 상품 목록에서 다시 선택해 주세요.'}</p><a class="sm-btn" href="${esc(listURL(sel))}">상품 목록으로</a></div>`;
    return;
  }
  const trail = config.categories[item.category] || item.category;
  const soldItem = board() === 'sold' || item.sold === true;
  detailView.innerHTML = `<nav class="sm-crumb" aria-label="현재 위치"><a href="../#/market">홈</a> / <a href="${esc(listURL({category:'all', state:'all'}))}">${esc(config.title)}</a> / <a href="${esc(listURL({category:item.category, state:'all'}))}">${esc(trail)}</a> / ${esc(item.title)}</nav>
  <article class="sm-detail-layout">
    <figure class="sm-detail-gallery"><img src="../assets/photos/${esc(item.photoKey)}.webp" alt="${esc(item.title)}" width="640" height="640"><figcaption>${esc(displayPhotoCaption(item.photoCaption))}</figcaption></figure>
    <section class="sm-detail-copy">
      <p class="sm-eyebrow">${esc(config.title)} · ${soldItem ? '거래완료' : '상품 상세'}</p>
      <h1 tabindex="-1">${esc(item.title)}</h1>
      ${soldItem ? '<p class="sm-detail-price"><strong>거래완료</strong> <span>다판다 거래</span></p><p class="muted">다판다에서 거래가 끝난 상품입니다. 추가 주문은 받지 않습니다.</p>' : `<p class="sm-detail-price"><strong>${won(item.price)}</strong> <span>판매가</span></p><p class="muted">주문 접수 후 배송 연결과 결제 예정 금액을 확인합니다.</p>`}
      ${factsHTML(item)}
      <div id="smCheckout"></div>
      <div id="smOrder"></div>
      <p class="notice">${soldItem ? '거래완료 상품은 주문 접수를 받지 않습니다. 구매자 정보는 공개하지 않습니다.' : '주문 접수 후 배송 연결과 결제 직전 단계까지 진행합니다. 결제대행사 연결 전이라 결제완료로 처리하지 않습니다.'}</p>
    </section>
  </article>`;
  const box = detailView.querySelector('#smCheckout');
  const out = detailView.querySelector('#smOrder');
  if (soldItem) {
    box.innerHTML = '<p class="notice">거래완료 상품입니다.</p>';
    return;
  }
  const saved = lastOrder();
  if (saved?.id && saved?.token && saved.productId === item.id) {
    try {
      const order = await getJSON('/specialty-api/orders/' + saved.id + '?token=' + encodeURIComponent(saved.token));
      out.innerHTML = orderSummaryHTML(order);
      box.innerHTML = '<p class="notice">주문을 접수했습니다. ' + deliveryLabel(order.delivery) + '</p>';
      return;
    } catch {}
  }
  if (item.available < 1) {
    box.innerHTML = '<p class="notice">판매가능 수량이 없어 주문을 접수할 수 없습니다.</p>';
    return;
  }
  box.innerHTML = checkoutFormHTML('specialtyCheckout');
  box.querySelector('#specialtyCheckout').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const order = await postJSON('/specialty-api/orders', {
        productId: item.id,
        qty: 1,
        recipientName: f.get('recipientName'),
        phone: f.get('phone'),
        address: f.get('address'),
        consent: f.get('consent') === 'on'
      });
      sessionStorage.setItem('specialty-last-' + market, JSON.stringify({id: order.id, token: order.lookupToken, productId: item.id, product: {...item, available: Math.max(0, item.available - 1)}}));
      await loadCatalog();
      await renderDetail(item.id);
    } catch (err) {
      out.innerHTML = '<p class="notice">' + esc(err.message) + '</p>';
    }
  });
}

async function render() {
  const id = productId();
  if (id) {
    listView.hidden = true;
    detailView.hidden = false;
    await renderDetail(id);
    detailView.querySelector('h1')?.focus({preventScroll: true});
    return;
  }
  listView.hidden = false;
  detailView.hidden = true;
  detailView.replaceChildren();
  returnBox.innerHTML = hallReturnNav('../#/market');
  renderList();
}

function update(categoryValue, stateValue, scroll = false, nextBoard = board()) {
  history.pushState(null, '', listURL({category: categoryValue, state: stateValue}, nextBoard) + (scroll ? '#catalog' : ''));
  render();
  if (scroll) document.querySelector('#catalog')?.scrollIntoView({block: 'start'});
}

category.addEventListener('change', () => update(category.value, state.value));
state.addEventListener('change', () => update(category.value, state.value));
tabs.forEach(tab => tab.addEventListener('click', () => update(tab.dataset.category, state.value, true)));
boardTabs.forEach(tab => tab.addEventListener('click', () => update(category.value, state.value, true, tab.dataset.board)));
document.querySelector('#sm-reset').addEventListener('click', () => update('all', 'all'));
listBox.addEventListener('click', event => {
  const link = event.target.closest('[data-product]');
  if (!link) return;
  event.preventDefault();
  history.pushState(null, '', link.getAttribute('href'));
  render();
});
window.addEventListener('popstate', () => { render(); });
await loadCatalog();
await render();
