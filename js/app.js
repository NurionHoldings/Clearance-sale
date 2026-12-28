import { revealSelectedProducts } from './showcase.js';
import { productDetailURL, marketReturnURL, detailNavigation } from './navigation.mjs';
import { homeCategories, catalogArt, initializeHome, updateHomeNavigation } from './home-ui.js';
import { renderArirang } from './arirang-page.js';
import { MAX_VENDORS, MAX_PRODUCTS_PER_VENDOR, vendorSlots, applicationError } from './capacity.mjs';
import { menswearVendors } from './menswear-data.mjs';
import { productDraftManager } from './product-drafts.js';
import { categorySelection, categoryTrail, productCategoryPath, productInCategory, categoryURL } from './taxonomy.mjs';
import { menswearRoute } from './menswear-routing.mjs';
import { renderMenswearCollection, renderMenswearProduct } from './menswear-page.js';
import {
  availableQty,
  channelLabel,
  discountPct,
  freezeOrderSnapshot,
  liabilityCopy,
  stockCopy
} from './catalog.mjs';
import { checkoutFormHTML, deliveryLabel, orderSummaryHTML, postJSON } from './checkout.mjs';
import { liveCatalogListings, refreshCatalogStock, withLiveStock } from './catalog-stock.mjs';
import { listingPriceNote, refreshTradeSession } from './trade-session.mjs';
import { priceLabel } from './trade-pricing.mjs';

const knownVendors = menswearVendors;
const APP_KEY = 'clearance-demo-apps';
const THEME_KEY = 'clearance-theme';
const VIEWS = ['market', 'seller', 'manage', 'menswear', 'menswearDetail', 'arirang'];
let previousView = null;
let lastAppliedHash = null;
let previousMenswearProduct = null;
let previousMenswearPath = null;
const STATUS_LABEL = { pending: '검토 대기', approved: '승인', rejected: '반려' };

let category = {major:'',middle:'',minor:''};
let lastFocus = null;
let lastProductId = null;
const dialog = document.getElementById('productDialog');
const themeBtn = document.getElementById('themeBtn');
const themeColor = document.getElementById('themeColor');

const won = (n) => Number(n).toLocaleString('ko-KR') + '원';
function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2);
}
function parseHash() {
  const parts = location.hash.split('?')[0].replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'menswear') {
    const page = menswearRoute(location.hash);
    return { view: page.level === 'product' ? 'menswearDetail' : 'menswear', menswearId: page.productId, menswearRoute: page, productId: null };
  }
  if(parts[0]==='arirang'||(parts[0]==='market'&&new URLSearchParams(location.hash.split('?')[1]||'').get('major')==='food'))return {view:'arirang',productId:null};
  if (parts[0] === 'product' && parts[1]) return { view: 'market', productId: parts[1] };
  if (['market', 'seller', 'manage'].includes(parts[0])) return { view: parts[0], productId: null };
  return { view: 'market', productId: null };
}
function go(view, productId) {
  if(view==='market'&&!productId)document.getElementById('query').value='';
  const next = productId ? '#/product/' + productId : '#/' + view;
  if (location.hash === next) applyRoute();
  else location.hash = next;
}
function preferredTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return 'dark';
}
function applyTheme(theme) {
  const dark = theme === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.dataset.appearance = theme;
  document.body.classList.toggle('dark', dark);
  themeColor.setAttribute('content', dark ? '#0b0b0a' : '#f4f0e8');
  themeBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
}
function normalizeApps(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(a => a && typeof a === 'object').map((a, i) => {
    const status = ['pending', 'approved', 'rejected'].includes(a.status) ? a.status : 'pending';
    return {
      id: String(a.id || 'legacy-' + i),
      name: String(a.name || '').trim().slice(0, 60),
      type: String(a.type || '').slice(0, 30),
      createdAt: a.createdAt || new Date(0).toISOString(),
      status
    };
  }).filter((a) => a.name);
}
function getApps() {
  try { return normalizeApps(JSON.parse(localStorage.getItem(APP_KEY) || '[]')); }
  catch { return []; }
}
function setApps(apps) {
  try {
    localStorage.setItem(APP_KEY, JSON.stringify(apps));
    return true;
  } catch {
    return false;
  }
}
function syncNav(view) {
  document.querySelectorAll('header nav [data-view]').forEach((btn) => {
    if (btn.dataset.view === view) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
}
function showView(id) {
  document.body.dataset.view=id;
  if(['seller','manage'].includes(id)){const section=document.getElementById(id);if(!section.querySelector(':scope > .page-return-nav'))section.insertAdjacentHTML('afterbegin',detailNavigation('#/market'));}
  updateHomeNavigation(id,category,document.getElementById('query').value);
  for (const name of VIEWS) document.getElementById(name).classList.toggle('hidden', name !== id);
  const menswear = id === 'menswear' || id === 'menswearDetail';
  const specialized=id!=='market';
  document.getElementById('marketHero').classList.toggle('hidden', specialized);
  document.getElementById('marketDemoNotice').classList.toggle('hidden', specialized);
  document.getElementById('homeSearchBar').classList.toggle('hidden',specialized);
  syncNav(menswear ? 'market' : id);
  if (id === 'manage') renderApps();
  if (id === 'seller') renderCapacity();
}
function renderCategories() {
  document.getElementById('categories').innerHTML = homeCategories(category);
}
function renderProducts() {
  const q = document.getElementById('query').value.trim().toLowerCase();
  if(parseHash().view==='market')updateHomeNavigation('market',category,q);
  const items = liveCatalogListings().filter((x) => {
    if (!productInCategory(x, category)) return false;
    const ids=productCategoryPath(x),labels=categoryTrail({major:ids[0],middle:ids[1],minor:ids[2]}).map(c=>c.name);
    const hay = [x.title, ...labels, x.sellerOfRecord, channelLabel(x), x.region, x.condition].join(' ').toLowerCase();
    return hay.includes(q);
  });
  const root = document.getElementById('products');
  const status = document.getElementById('resultStatus');
  const trail=categoryTrail(category);document.querySelector('.home-products-heading h2').textContent=trail.length?trail.at(-1).name+' 상품 전시':'지금 둘러볼 상품';
  root.replaceChildren();
  status.textContent = items.length ? items.length + '건 표시 · 주문 접수 후 결제 연결 전' : (q ? '검색 결과가 없습니다.' : '선택한 분류에 등록된 상품이 없습니다.');
  if(!items.length){const empty=document.createElement('div');empty.className='home-empty-actions';const reset=document.createElement('button');reset.type='button';reset.textContent='전체 상품 다시 보기';reset.onclick=()=>{document.getElementById('query').value='';go('market');};const seller=document.createElement('a');seller.href='#/seller';seller.textContent='입점 신청 안내';empty.append(reset,seller);root.append(empty);}
  for (const p of items) {
    const article = document.createElement('article');
    article.className = 'card';
    const art = document.createElement('a');
    art.className = 'art';
    art.href=productDetailURL(p.id,category,document.getElementById('query').value);
    art.setAttribute('aria-label',p.title+' 상세 보기');
    art.dataset.productId=p.id;
    art.addEventListener('click',()=>{lastFocus=art;lastProductId=p.id;});
    art.innerHTML = catalogArt(p);
    const detail = document.createElement('div');
    detail.className = 'details';
    const tag = document.createElement('span');
    tag.className = 'tag';
    const ids=productCategoryPath(p);
    tag.textContent = categoryTrail({major:ids[0],middle:ids[1],minor:ids[2]}).map(c=>c.name).join(' · ');
    const h = document.createElement('h3');
    const titleLink=document.createElement('a');titleLink.href=art.href;titleLink.textContent=p.title;titleLink.addEventListener('click',()=>{lastFocus=titleLink;lastProductId=p.id;});h.append(titleLink);
    const seller = document.createElement('p');
    seller.className = 'muted home-seller';
    seller.textContent = '판매자 · ' + p.sellerOfRecord;
    const stock = document.createElement('p');
    stock.className = 'muted home-stock';
    stock.textContent = '상태 · ' + p.condition + ' · 판매가능 ' + availableQty(p) + '개';
    if (p.listPrice > p.price && p.price > 0) {
      const old = document.createElement('div');
      old.className = 'old';
      old.textContent = '기준가 ' + won(p.listPrice);
      detail.append(tag, h, seller, stock, old);
    } else {
      detail.append(tag, h, seller, stock);
    }
    const row = document.createElement('div');
    row.className = 'row';
    const price = document.createElement('span');
    price.className = 'price';
    price.textContent = won(p.price);
    row.append(price);
    const kind = document.createElement('small');
    kind.className = 'muted home-trade-status';
    kind.textContent = '거래 · ' + listingPriceNote(p) + ' · 주문 접수 후 결제 연결 전';
    row.append(kind);
    const off = discountPct(p.price, p.listPrice);
    if (off !== null) {
      const discount = document.createElement('strong');
      discount.textContent = off + '% 할인';
      row.append(discount);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = p.subcategory === '남성복' ? '남성복 입점업체 보기' : productCategoryPath(p)[0]==='food'?'A마트 보기':'상세 보기';
    btn.addEventListener('click', () => {
      lastFocus = btn;lastProductId=p.id;
      if (p.subcategory === '남성복') location.hash = '#/menswear/clothing';
      else if(productCategoryPath(p)[0]==='food')location.hash='#/arirang?middle='+productCategoryPath(p)[1];
      else location.hash=productDetailURL(p.id,category,document.getElementById('query').value);
    });
    detail.append(row, btn);
    article.append(art, detail);
    root.append(article);
  }
}
function render() {
  renderCategories();
  renderProducts();
}
function fact(dl, label, value) {
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.textContent = value;
  dl.append(dt, dd);
}
function fillDialog(p) {
  document.getElementById('productTitle').textContent = p.title;
  document.getElementById('productChannel').textContent = channelLabel(p);
  document.getElementById('productVisual').innerHTML = catalogArt(p);
  document.getElementById('productDisplayPrice').textContent = won(p.price);
  document.querySelector('.noir-detail-summary .muted').textContent = priceLabel(p) + (p.priceKind==='wholesale'?' · 도매수량 '+p.wholesaleMinQty+'개 이상':'') + ' · 주문 접수 후 결제 예정 금액을 확인합니다.';
  const discount = discountPct(p.price,p.listPrice);
  document.getElementById('productDisplayDiscount').textContent = discount===null?'':discount+'%';
  document.getElementById('productDisplayOld').textContent = p.listPrice>p.price?won(p.listPrice):'';
  const dl = document.getElementById('productFacts');
  dl.replaceChildren();
  fact(dl, '법적 판매자', p.sellerOfRecord);
  fact(dl, '판매 채널', channelLabel(p));
  const ids=productCategoryPath(p),trail=categoryTrail({major:ids[0],middle:ids[1],minor:ids[2]});
  document.getElementById('productTrail').textContent = trail.map(c=>c.name).join(' › ');
  fact(dl, '상태', p.condition);
  fact(dl, '지역', p.region);
  fact(dl, '판매가능', String(availableQty(p))+'개');
  fact(dl, '배송·교환 안내', '주문 접수 후 배송업체를 연결합니다. 결제대행사 연결 전입니다.');
  document.getElementById('productLiability').textContent = liabilityCopy(p);
  const snap = freezeOrderSnapshot(p, 1);
  document.getElementById('productSnapshot').textContent = JSON.stringify(snap, null, 2);
  const box=document.getElementById('productCheckoutBox'), result=document.getElementById('productOrderResult');
  result.replaceChildren();
  if(availableQty(p)<1){box.innerHTML='<p class="notice">판매가능 수량이 없어 주문을 접수할 수 없습니다.</p>';return;}
  box.innerHTML=checkoutFormHTML('productCheckout',{minQty:p.minOrderQty||1,priceKind:p.priceKind});
  box.querySelector('#productCheckout').addEventListener('submit',async e=>{
    e.preventDefault();
    const f=new FormData(e.target);
    try{
      const order=await postJSON('/commerce-api/orders',{listingId:p.id,qty:Number(f.get('qty')||1),recipientName:f.get('recipientName'),phone:f.get('phone'),address:f.get('address'),consent:f.get('consent')==='on'});
      result.innerHTML=orderSummaryHTML(order);
      box.innerHTML='<p class="notice">주문을 접수했습니다. '+deliveryLabel(order.delivery)+'</p>';
      refreshCatalogStock().then(()=>renderProducts());
    }catch(err){result.innerHTML='<p class="notice">'+String(err.message).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))+'</p>';}
  });
}
async function applyRoute() {
  await refreshCatalogStock();
  lastAppliedHash=location.hash;
  const route = parseHash();
  showView(route.view);
  if(route.view==='arirang'){
    if(dialog.open)dialog.close();
    if(location.hash.startsWith('#/market')){const q=new URLSearchParams(location.hash.split('?')[1]||'');q.delete('major');history.replaceState(null,'','#/arirang'+(q.toString()?'?'+q:''));}
    const foodHash = location.hash;
    previousView='arirang';previousMenswearPath=null;previousMenswearProduct=null;
    await renderArirang();
    if(location.hash===foodHash&&foodHash.split('?')[0]==='#/arirang'&&new URLSearchParams(foodHash.split('?')[1]||'').get('minor'))revealSelectedProducts('arirang');
    return;
  }
  if (route.view === 'menswear' || route.view === 'menswearDetail') {
    if (dialog.open) dialog.close();
    if (location.hash !== route.menswearRoute.canonical) history.replaceState(null, '', route.menswearRoute.canonical);
    if (route.view === 'menswear') renderMenswearCollection();
    else renderMenswearProduct(route.menswearId);
    const titles = {collection:'남성복',category:'남성복 · 입점업체 선택',vendor:'남성복 · 업체별 상품',samples:'남성복 · 카탈로그 상품',product:'남성복 · 개별 상품'};
    document.title = titles[route.menswearRoute.level] + ' | 다판다';
    const pagePath = route.menswearRoute.canonical.split('?')[0];
    if (previousView !== route.view || previousMenswearProduct !== route.menswearId || previousMenswearPath !== pagePath) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      document.getElementById(route.view).querySelector('h1')?.focus({ preventScroll: true });
    }
    if(route.view==='menswear'&&new URLSearchParams(location.hash.split('?')[1]||'').get('minor'))revealSelectedProducts('menswear');
    previousView = route.view; previousMenswearProduct = route.menswearId; previousMenswearPath = pagePath;
    return;
  }
  const routeParams=new URLSearchParams(location.hash.split('?')[1]||'');
  if(route.view==='market')document.getElementById('query').value=(routeParams.get('q')||'').slice(0,80);
  category = categorySelection(routeParams);
  render();
  if(route.view==='market'&&category.minor&&!route.productId)revealSelectedProducts('market');
  if(route.view==='market'){
    const action=new URLSearchParams(location.hash.split('?')[1]||'');
    if(action.get('focus')==='search')document.getElementById('query').focus({preventScroll:true});
    if(action.get('browse')==='categories')document.getElementById('categories').scrollIntoView({behavior:'instant',block:'start'});
  }
  previousView = route.view; previousMenswearProduct = null; previousMenswearPath = null;
  document.title = '다판다 | 빠른 판매, 좋은 상품, 합리적인 가격';
  const p = route.productId ? liveCatalogListings().find((x) => x.id === route.productId) : null;
  if (p) {
    fillDialog(withLiveStock(p));
    if (!dialog.open) dialog.showModal();
  } else {
    if (dialog.open) dialog.close();
    if (route.productId) document.getElementById('resultStatus').textContent = '해당 상품을 찾을 수 없습니다.';
  }
}
const draftManager=productDraftManager(()=>getApps().filter(a=>a.status==='approved'));
function renderCapacity(){const remaining=vendorSlots(knownVendors,getApps());document.querySelectorAll('[data-vendor-capacity]').forEach(el=>{el.textContent=`입점 정원 ${MAX_VENDORS}개 · 등록·심사 대기 ${MAX_VENDORS-remaining}개 · 남은 정원 ${remaining}개 / 업체별 상품 최대 ${MAX_PRODUCTS_PER_VENDOR}개`;});}
function renderApps() {
  renderCapacity();
  draftManager.refresh();
  const el = document.getElementById('applications');
  el.replaceChildren();
  const apps = getApps();
  if (!apps.length) {
    el.textContent = '브라우저 초안 신청 내역이 없습니다.';
    return;
  }
  apps.forEach((a) => {
    const row = document.createElement('div');
    row.className = 'app-item';
    const info = document.createElement('p');
    info.style.margin = '0';
    const when = Number.isNaN(Date.parse(a.createdAt)) ? '-' : new Date(a.createdAt).toLocaleString('ko-KR');
    info.textContent = a.name + ' · ' + a.type + ' · ' + STATUS_LABEL[a.status] + ' · ' + when;
    const actions = document.createElement('div');
    actions.className = 'app-actions';
    const approve = document.createElement('button');
    approve.type = 'button';
    approve.className = 'primary';
    approve.textContent = '승인';
    approve.disabled = a.status === 'approved';
    approve.addEventListener('click', () => setAppStatus(a.id, 'approved'));
    const reject = document.createElement('button');
    reject.type = 'button';
    reject.textContent = '반려';
    reject.disabled = a.status === 'rejected';
    reject.addEventListener('click', () => setAppStatus(a.id, 'rejected'));
    actions.append(approve, reject);
    row.append(info, actions);
    el.append(row);
  });
}
function setAppStatus(id, status) {
  const current=getApps(),target=current.find(a=>a.id===id);
  if(!target)return;
  if(status==='approved'){const error=applicationError(knownVendors,current,target.name,id);if(error){document.getElementById('manageStatus').textContent=error;return;}}
  const apps = current.map((a) => a.id === id ? { ...a, status } : a);
  if (!setApps(apps)) {
    document.getElementById('manageStatus').textContent = '브라우저 저장 용량을 초과했습니다.';
    return;
  }
  renderApps();
}

document.querySelectorAll('header nav [data-view]').forEach((btn) => {
  btn.addEventListener('click', () => go(btn.dataset.view));
});
document.querySelector('.footer-bottom a[href="#top"]').addEventListener('click', (event) => {
  event.preventDefault();
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  document.querySelector('header .brand').focus({ preventScroll: true });
});
themeBtn.addEventListener('click', () => {
  const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, next);
  applyTheme(next);
});
document.getElementById('searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const searchParams=new URLSearchParams();const text=document.getElementById('query').value.trim();if(text)searchParams.set('q',text.slice(0,80));
  const next=categoryURL(category,'#/market',searchParams);
  if(location.hash!==next)history.pushState(null,'',next);
  applyRoute();
  document.getElementById('products').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
});
document.getElementById('query').addEventListener('input', () => {
  if (!document.getElementById('market').classList.contains('hidden')) renderProducts();
});
document.getElementById('sellerForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const name = String(f.get('name') || '').trim().slice(0, 60);
  const type = String(f.get('type') || '').slice(0, 30);
  const statusEl = document.getElementById('sellerStatus');
  if (!name) {
    statusEl.textContent = '업체명을 입력하세요.';
    return;
  }
  const apps = getApps();
  const error=applicationError(knownVendors,apps,name);
  if(error){statusEl.textContent=error;return;}
  apps.push({ id: uid(), name, type, createdAt: new Date().toISOString(), status: 'pending' });
  if (!setApps(apps)) {
    statusEl.textContent = '브라우저 저장에 실패했습니다. 저장 용량을 확인하세요.';
    return;
  }
  statusEl.textContent = '초안 신청을 이 브라우저에 저장했습니다. 계약·정산센터 접수가 아닙니다.';
  renderCapacity();
  e.target.reset();
});
document.getElementById('clearDemo').addEventListener('click', () => {
  if (!confirm('이 브라우저의 초안 입점 신청과 상품 초안을 모두 지울까요?')) return;
  draftManager.clear();
  localStorage.removeItem(APP_KEY);
  renderApps();
});
function returnFromProduct(){
 if(parseHash().productId){history.replaceState(null,'',marketReturnURL(new URLSearchParams(location.hash.split('?')[1]||'')));applyRoute();}
 else if(dialog.open)dialog.close();
}
document.getElementById('closeProduct').addEventListener('click',returnFromProduct);
document.getElementById('productPrevious').addEventListener('click',returnFromProduct);
dialog.addEventListener('cancel',e=>{e.preventDefault();returnFromProduct();});
dialog.addEventListener('close', () => {
  if(parseHash().productId)returnFromProduct();
  requestAnimationFrame(()=>{const active=document.activeElement;if(active&&active!==document.body&&active!==dialog&&active.id!=='closeProduct')return;const target=lastFocus?.isConnected?lastFocus:lastProductId?document.querySelector('#products [data-product-id="'+CSS.escape(lastProductId)+'"]'):null;target?.focus({preventScroll:true});});
});
document.addEventListener('click',event=>{const a=event.target.closest?.('[data-taxonomy-level=minor],.ar-subcategories a');if(a&&a.getAttribute('href')===location.hash)revealSelectedProducts(parseHash().view);});
window.addEventListener('hashchange',event=>{if(event.newURL&&lastAppliedHash===location.hash)return;applyRoute();});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (localStorage.getItem(THEME_KEY)) return;
  applyTheme('dark');
});

initializeHome();
applyTheme(preferredTheme());
if (!location.hash) history.replaceState(null, '', '#/market');
// applyRoute refreshes stock and renders the selected route once; avoid replacing an already displayed initial catalog.
refreshTradeSession().then(()=>applyRoute());
