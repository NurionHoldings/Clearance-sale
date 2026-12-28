import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {markets, filters, assessReadiness, visibleListings, soldListings, luxuryBoard, photoCaption} from '../js/specialty-market.mjs';
import {displayPhotoCaption} from '../js/photo-library.mjs';

const valid = {supplyApproved: true, saleRights: true, inspectionApproved: true, disclosureApproved: true, price: 100000, quantity: 1, riskFlag: false};
const luxury = {...valid, market: 'luxury', authenticity: 'confirmed', humanApproval: true, category: 'bags', state: 'good'};
const returns = {...valid, market: 'returns', grade: 'A', quantity: 5, category: 'fashion', state: 'A'};

test('approved specialty listings stay visible and unready items stay hidden', () => {
  assert.deepEqual(visibleListings('luxury', {category: 'all', state: 'all'}, [luxury]).map(x => x.category), ['bags']);
  assert.deepEqual(visibleListings('returns', {category: 'all', state: 'all'}, [{...returns, grade: 'C'}]), []);
});
test('luxury requires expert decision, human approval, one item', () => {
  assert.equal(assessReadiness('luxury', luxury).ready, true);
  for (const item of [{authenticity: 'unverified'}, {humanApproval: false}, {quantity: 2}]) assert.equal(assessReadiness('luxury', {...luxury, ...item}).ready, false);
});
test('return product requires sale grade; C and X blocked', () => {
  assert.equal(assessReadiness('returns', returns).ready, true);
  for (const grade of ['C', 'X', 'unknown']) assert.equal(assessReadiness('returns', {...returns, grade}).ready, false);
});
test('filter accepts known category or grade, defaults for injected values', () => {
  assert.deepEqual(filters('returns', new URLSearchParams('category=fashion&state=A')), {category: 'fashion', state: 'A'});
  assert.deepEqual(filters('luxury', new URLSearchParams('category=__proto__&state=<script>')), {category: 'all', state: 'all'});
});
test('luxury sold board keeps Dapanda completed items and ignores sale-only rows', () => {
  assert.equal(luxuryBoard(new URLSearchParams('board=sold')), 'sold');
  assert.equal(luxuryBoard(new URLSearchParams('board=copy')), 'sale');
  const sold = {...luxury, sold: true, quantity: 0};
  assert.deepEqual(soldListings('luxury', {category: 'all', state: 'all'}, [sold, luxury]).map(x => x.sold), [true]);
  assert.deepEqual(soldListings('luxury', {category: 'watches', state: 'all'}, [sold]), []);
});
test('home and hall pages expose specialty menus without paid checkout phrases', () => {
  const photos = JSON.parse(readFileSync('assets/photos/sources.json', 'utf8')).photos;
  for (const [key, market] of Object.entries(markets)) {
    for (const photo of Object.values(market.photoKeys)) {
      assert(photos.some(p => p.key === photo));
      assert(existsSync('assets/photos/' + photo + '.webp'));
    }
    const html = readFileSync((key === 'returns' ? 'return-market' : 'luxury') + '/index.html', 'utf8');
    assert(!html.includes('연출 이미지'));
    assert(html.includes('분류 사진은 실제 상품 사진이 아닙니다.'));
    assert(html.includes('주문 접수') || html.includes('결제 직전'));
    assert(!/결제하기|주문하기|지금 구매|결제 완료|주문 완료|구매 확정/.test(html));
    if (key === 'luxury') {
      assert(html.includes('data-board="sold"') && html.includes('거래완료'));
      assert(html.includes('다판다에서 판매 승인된 상품만 표시합니다.'));
    } else {
      assert(!html.includes('data-board="sold"'));
    }
  }
  const main = readFileSync('index.html', 'utf8');
  const primary = main.match(/<nav aria-label="주요 메뉴">[\s\S]*?<\/nav>/)[0];
  const specialty = main.match(/<section class="specialty-entries"[\s\S]*?<\/section>/)[0];
  assert(!primary.includes('href="luxury/"') && !primary.includes('href="return-market/"') && !primary.includes('href="live-academy/"'));
  assert(specialty.includes('href="luxury/"') && specialty.includes('중고명품관'));
  assert(specialty.includes('href="return-market/"') && specialty.includes('반품마켓'));
  assert(specialty.includes('href="live-academy/"') && specialty.includes('라이브아카데미'));
  assert(specialty.includes('assets/photos/returns.webp') && specialty.includes('assets/photos/academy.webp'));
  assert(!main.includes('연출 이미지'));
  assert(main.includes('id="homeSpecialtyPhotoNotice">실제 상품·시설 사진이 아닙니다.'));
  assert(main.includes('id="homeProductPhotoNotice">실제 판매 상품 사진이 아닙니다.'));
  assert(main.includes('<figcaption>사진은 실제 판매 상품 또는 입점 브랜드의 촬영 자료가 아닙니다.'));
  assert(!readFileSync('js/app.js', 'utf8').includes('home-sample-label'));
  assert(!main.includes('hall-menu-row'));
  for (const path of ['luxury/index.html', 'return-market/index.html', 'live-academy/index.html']) {
    const hall = readFileSync(path, 'utf8');
    assert(hall.includes('href="../luxury/"') && hall.includes('중고명품관'));
    assert(hall.includes('href="../return-market/"') && hall.includes('반품마켓'));
    assert(hall.includes('href="../live-academy/"') && hall.includes('라이브아카데미'));
    assert(hall.includes('id="top"') && hall.includes('입점신청') && hall.includes('id="themeBtn"'));
    assert(hall.includes('class="site-footer"') && hall.includes('id="mobileNav"') && hall.includes('id="sm-detail-view"'));
    assert(hall.includes('../privacy.html') && hall.includes('../terms.html') && hall.includes('../brokerage.html'));
    assert(!hall.includes('sm-hall-row') && !hall.includes('sm-head'));
    assert(!hall.includes('연출 이미지'));
    assert(hall.includes('실제 ' + (path.startsWith('live-academy') ? '수업' : '상품') + ' 사진이 아닙니다.'));
  }
  const specialtyPage = readFileSync('js/specialty-page.mjs', 'utf8');
  const academyPage = readFileSync('js/academy-page.mjs', 'utf8');
  assert(specialtyPage.includes('hallReturnNav') && specialtyPage.includes("params.set('product'") && specialtyPage.includes('sm-detail-layout'));
  assert(specialtyPage.includes("params.set('board', 'sold')") && specialtyPage.includes('/specialty-api/completed') && specialtyPage.includes('다른 사이트의 상품명·사진·가격·판매자 정보는 가져오지 않습니다.'));
  const menuCss = readFileSync('assets/trade.css', 'utf8');
  for (const selector of ['[data-view="market"]', '[data-view="arirang"]', '.hall-menu.luxury', '.hall-menu.returns', '.hall-menu.academy', '.live-header-link', '[data-view="seller"]', '.store-menu', '#themeBtn', 'a[href*="#/market"]', 'a[href*="#/arirang"]', 'a[href*="#/seller"]', '.mobile-nav a']) {
    assert(menuCss.includes(selector) && menuCss.includes('background:#'), selector + ' 메뉴 배경색이 없습니다.');
  }
  assert(menuCss.includes('[data-view="arirang"]{background:#ff0000') && menuCss.includes('a[href*="#/arirang"]{background:#ff0000') && menuCss.includes('.mobile-nav a[data-tab="food"]{background:#ff0000'), 'A마트 메뉴는 강렬한 빨강 배경이어야 합니다.');
  assert(academyPage.includes('hallReturnNav') && academyPage.includes("params.set('course'") && academyPage.includes('data-track'));
  for (const page of [specialtyPage, academyPage]) {
    assert(!page.includes('연출 이미지'));
    assert(!page.includes('<small>${esc(item.photoCaption)}</small>'));
    assert(page.includes('<figcaption>${esc(displayPhotoCaption(item.photoCaption))}</figcaption>'));
    assert(page.includes('<span class="muted">${esc(displayPhotoCaption(item.photoCaption))}</span>'));
  }
  const academy = readFileSync('live-academy/index.html', 'utf8');
  assert(academy.includes('수강 접수') && academy.includes('결제 직전'));
  assert(!/결제하기|주문하기|지금 구매|결제 완료|주문 완료|구매 확정/.test(academy));
});

test('public photo captions remove the repeated label without hiding provenance', () => {
  assert.equal(displayPhotoCaption(photoCaption({actualPhoto: false})), '실제 상품 사진 아님');
  assert.equal(displayPhotoCaption(photoCaption({actualPhoto: true})), '등록 사진 · 실제 상품 여부는 검수 기록을 따름');
  assert.equal(displayPhotoCaption('연출 이미지 · 실제 수업 사진 아님'), '실제 수업 사진 아님');
  assert.equal(displayPhotoCaption('연출 이미지'), '실제 촬영 자료인지 확인이 필요합니다.');
});
