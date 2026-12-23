import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {markets, filters, assessReadiness, visibleListings} from '../js/specialty-market.mjs';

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
test('home and hall pages expose specialty menus without paid checkout phrases', () => {
  const photos = JSON.parse(readFileSync('assets/photos/sources.json', 'utf8')).photos;
  for (const [key, market] of Object.entries(markets)) {
    for (const photo of Object.values(market.photoKeys)) {
      assert(photos.some(p => p.key === photo));
      assert(existsSync('assets/photos/' + photo + '.webp'));
    }
    const html = readFileSync((key === 'returns' ? 'return-market' : 'luxury') + '/index.html', 'utf8');
    assert(html.includes('연출 이미지'));
    assert(html.includes('주문 접수') || html.includes('결제 직전'));
    assert(!/결제하기|주문하기|지금 구매|결제 완료|주문 완료|구매 확정/.test(html));
  }
  const main = readFileSync('index.html', 'utf8');
  const primary = main.match(/<nav aria-label="주요 메뉴">[\s\S]*?<\/nav>/)[0];
  assert(primary.includes('href="luxury/"') && primary.includes('중고명품관'));
  assert(primary.includes('href="return-market/"') && primary.includes('반품마켓'));
  assert(primary.includes('href="live-academy/"') && primary.includes('라이브아카데미'));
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
  }
  const specialtyPage = readFileSync('js/specialty-page.mjs', 'utf8');
  const academyPage = readFileSync('js/academy-page.mjs', 'utf8');
  assert(specialtyPage.includes('hallReturnNav') && specialtyPage.includes("params.set('product'") && specialtyPage.includes('sm-detail-layout'));
  assert(academyPage.includes('hallReturnNav') && academyPage.includes("params.set('course'") && academyPage.includes('data-track'));
  const academy = readFileSync('live-academy/index.html', 'utf8');
  assert(academy.includes('수강 접수') && academy.includes('결제 직전'));
  assert(!/결제하기|주문하기|지금 구매|결제 완료|주문 완료|구매 확정/.test(academy));
});
