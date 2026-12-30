import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  availableQty,
  discountPct,
  freezeOrderSnapshot,
  inventoryConsistent,
  listings
} from '../js/catalog.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const fail = [];
const ok = (cond, msg) => { if (!cond) fail.push(msg); };

const html = read('index.html');
const readme = read('README.md');
const robots = read('robots.txt');
const netlify = read('netlify.toml');
const dna = read('intent_DNA/clearance-sale.seed.json');

ok(/<meta name="robots" content="index,follow">/.test(html), '공개 홈 검색 허용 설정이 없습니다.');
ok(!/noindex/.test(html), '공개 홈이 검색 차단되어 있습니다.');
ok(html.includes('https://xn--2j1ba128v.store/'), '대표 주소가 없습니다.');
ok(read('sitemap.xml').includes('<loc>https://xn--2j1ba128v.store/</loc>'), '공개 홈 사이트맵이 없습니다.');
ok(robots.includes('Allow: /$') && robots.includes('Allow: /privacy.html') && robots.includes('Allow: /terms.html') && robots.includes('Allow: /brokerage.html') && robots.includes('Disallow: /') && robots.includes('Sitemap: https://xn--2j1ba128v.store/sitemap.xml'), '공개 홈·고지 허용·내부 경로 차단·사이트맵 설정이 필요합니다.');
ok(!/for = "\/\*"[\s\S]*?X-Robots-Tag/.test(netlify), '전체 검색 차단 헤더가 남아 있습니다.');
for (const path of ['operations.html', 'live.html', 'amart-ops.html', 'specialty-ops.html', 'commerce-ops.html']) {
  ok(netlify.includes(`for = "/${path}"`) && /noindex/.test(read(path)), `${path}: 내부 화면 검색 차단이 필요합니다.`);
}
ok(html.includes('href="luxury/"') && html.includes('중고명품관') && html.includes('href="return-market/"') && html.includes('반품마켓') && html.includes('href="live-academy/"') && html.includes('라이브아카데미'), '중고명품관·반품마켓·라이브아카데미 메뉴가 없습니다.');
for (const path of ['luxury/index.html', 'return-market/index.html', 'live-academy/index.html']) {
  const hall = read(path);
  ok(hall.includes('id="top"') && hall.includes('입점신청') && hall.includes('id="themeBtn"') && hall.includes('class="site-footer"') && hall.includes('id="sm-detail-view"'), `${path}: 기존 메뉴와 같은 상단·상세 구성이 없습니다.`);
}
ok(read('luxury/index.html').includes('data-board="sold"') && read('luxury/index.html').includes('거래완료'), '중고명품관 거래완료 구성이 없습니다.');
ok(/결제대행사 연결 전/.test(html) && /주문·결제/.test(html), '결제 연결 전 고지 문구가 없습니다.');
ok(html.includes('privacy.html') && html.includes('terms.html') && html.includes('brokerage.html'), '개인정보처리방침·이용약관·통신판매중개 고지 링크가 없습니다.');
for (const path of ['privacy.html', 'terms.html', 'brokerage.html']) {
  const page = read(path);
  ok(/\(주\)포시즌프로방스/.test(page) && /138-81-50880/.test(page) && /박희갑/.test(page), `${path}: 운영사 실명 고지가 없습니다.`);
  ok(/결제대행사 연결 전/.test(page), `${path}: 결제 연결 전 고지가 없습니다.`);
}
ok(/payment_state='not_started'/.test(read('netlify/database/migrations/20261223140000_commerce_prepay.sql')), '카탈로그 주문 결제 상태 고정이 없습니다.');
ok(/payment_state='not_started'/.test(read('netlify/database/migrations/20261223150000_specialty_prepay.sql')) && /payment_state='not_started'/.test(read('netlify/database/migrations/20261223153000_academy_prepay.sql')), '전문관·아카데미 결제 상태 고정이 없습니다.');
ok(read('netlify/functions/commerce.mjs').includes('/commerce-api') && read('netlify/functions/amart.mjs').includes('/amart-api') && read('netlify/functions/specialty.mjs').includes('/specialty-api') && read('netlify/functions/academy.mjs').includes('/academy-api') && read('netlify/functions/trade.mjs').includes('/trade-api'), '주문 API 경로가 없습니다.');
ok(html.includes('join/wholesale/') && html.includes('join/retail/') && html.includes('account.html') && html.includes('login/personal/') && html.includes('login/business/') && html.includes('id="loginGate"') && html.includes('data-price-banner'), '도매 QR·소매 가입·개인/사업자 로그인·가격 구분 안내가 없습니다.');
for (const path of ['join/wholesale/index.html', 'join/retail/index.html', 'wholesale/index.html', 'qr-print.html', 'account.html', 'login/personal/index.html', 'login/business/index.html']) {
  ok(read(path).includes('viewport') && /결제대행사 연결 전/.test(read(path)), `${path}: 모바일 화면과 결제 연결 전 고지가 없습니다.`);
}
ok(/다판다/.test(html) && /다판다/.test(readme), '다판다 브랜드 표기가 없습니다.');
ok(/www\.다판다\.store/.test(readme + html) && /www\.다판다\.shop/.test(readme + html), '등록 도메인 안내가 없습니다.');
ok(/assets\/dapanda-symbol\.svg/.test(html), '다판다 심볼이 연결되지 않았습니다.');
ok(!/(지금 구매|결제하기|주문하기|결제 완료|주문 완료|구매 확정)/.test(html), '실제 거래처럼 보이는 구매·결제 문구가 있습니다.');
ok(/Never mark an order paid without verified payment-provider evidence/.test(dna), 'Intent DNA 결제 불변조건이 없습니다.');
ok(/qtyReserved/.test(dna), 'Intent DNA에 재고 예약 불변조건이 없습니다.');

for (const listing of listings) {
  ok(listing.sellerOfRecord && listing.channel && listing.sellerId, `${listing.id}: 판매자 식별이 불완전합니다.`);
  ok(['direct', 'marketplace'].includes(listing.channel), `${listing.id}: channel이 잘못되었습니다.`);
  ok(inventoryConsistent(listing), `${listing.id}: 예약 수량이 보유 재고를 넘습니다.`);
  ok(listing.wholesalePrice < listing.price && listing.wholesaleMinQty >= 2, `${listing.id}: 도매가·도매수량이 없습니다.`);
  ok(availableQty(listing) === Math.max(0, listing.qtyOnHand - listing.qtyReserved), `${listing.id}: 판매가능 수량 계산이 틀립니다.`);
  const snap = freezeOrderSnapshot(listing, 1);
  ok(snap.executable === false, `${listing.id}: 스냅샷이 실행 가능으로 표시됩니다.`);
  ok(snap.sellerOfRecord === listing.sellerOfRecord, `${listing.id}: 스냅샷에 법적 판매자가 고정되지 않았습니다.`);
  ok(snap.paymentState === 'not-started', `${listing.id}: 스냅샷이 결제 상태를 가집니다.`);
  ok(snap.inventoryEffect === 'none', `${listing.id}: 스냅샷이 재고를 변경합니다.`);
}

ok(discountPct(100, 200) === 50, '할인율 정상 계산 실패');
ok(discountPct(0, 100) === null, '할인율 가드(0원) 실패');
ok(discountPct(200, 100) === null, '할인율 가드(역전) 실패');

const oversell = freezeOrderSnapshot(listings.find((x) => x.id === 'p-display-microwave'), 1);
ok(oversell.wouldOversell === true, '판매가능 0인 상품의 초과판매 감지가 실패했습니다.');

if (process.env.CLEARANCE_PAID_RELEASE === '1') {
  fail.push('결제대행사 웹훅 검증 전에는 결제완료 운영을 열 수 없습니다.');
}

if (process.env.CLEARANCE_PRODUCTION_RELEASE === '1') {
  ok(/주문 접수/.test(html) && /결제 직전/.test(html), '공개 운영 배포에는 주문 접수·결제 직전 안내가 필요합니다.');
  ok(!/결제완료로 처리합니다/.test(html + read('privacy.html') + read('terms.html')), '결제완료 처리 문구가 있습니다.');
}

if (fail.length) {
  console.error('production-gate FAIL');
  for (const item of fail) console.error('- ' + item);
  process.exit(1);
}
console.log(process.env.CLEARANCE_PRODUCTION_RELEASE === '1'
  ? 'production-gate PASS (pre-payment public release; paid checkout stays blocked)'
  : 'production-gate PASS (pre-payment only; paid checkout stays blocked)');
