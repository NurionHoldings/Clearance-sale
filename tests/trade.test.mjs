import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readdirSync, readFileSync, existsSync} from 'node:fs';
import {createCommerce} from '../netlify/functions/_commerce/service.mjs';
import {createTrade} from '../netlify/functions/_trade/service.mjs';
import {listings} from '../js/catalog.mjs';
import {publicListing} from '../js/trade-pricing.mjs';
import {vendorByCode, wholesaleJoinPath, retailJoinPath} from '../js/trade-vendors.mjs';

async function setup() {
  const db = new PGlite();
  for (const file of readdirSync('netlify/database/migrations').filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync('netlify/database/migrations/' + file, 'utf8'));
  }
  let tail = Promise.resolve();
  const pool = {query: (...a) => db.query(...a), async connect() { const old = tail; let release; tail = new Promise((r) => release = r); await old; return {query: (...a) => db.query(...a), release}; }};
  return {db, pool, commerce: createCommerce(pool), trade: createTrade(pool), close: () => db.close()};
}

test('catalog listings keep general price and wholesale terms', () => {
  for (const listing of listings) {
    assert(listing.wholesalePrice < listing.price, listing.id);
    assert(listing.wholesaleMinQty >= 2, listing.id);
    const guest = publicListing(listing, {role: 'guest'});
    assert.equal(guest.price, listing.price);
    assert.equal(guest.priceKind, 'general');
    assert.equal(guest.wholesalePrice, undefined);
    const retail = publicListing(listing, {role: 'retail', status: 'active'});
    assert.equal(retail.price, listing.wholesalePrice);
    assert.equal(retail.wholesaleMinQty, listing.wholesaleMinQty);
  }
});

test('guest and general members see general prices; retailers see wholesale qty and price', async () => {
  const f = await setup();
  try {
    const guest = await f.commerce.catalog();
    const item = guest.products.find((p) => p.id === 'p-womenswear');
    assert.equal(item.price, 19000);
    assert.equal(item.wholesalePrice, undefined);
    const general = await f.trade.signupGeneral({email: 'buyer@example.test', password: 'general-pass', consent: true});
    await assert.rejects(() => f.trade.login({email: 'buyer@example.test', password: 'general-pass', role: 'retail'}), /개인 계정/);
    const generalCatalog = await f.commerce.catalog(general.account);
    assert.equal(generalCatalog.products.find((p) => p.id === 'p-womenswear').price, 19000);
    const retail = await f.trade.signupRetail({email: 'shop@example.test', password: 'retail-pass1', businessName: '동네소매점', businessNumber: '1234567890', vendorCode: 'fashion', consent: true});
    assert.equal(retail.account.status, 'pending');
    assert.equal(retail.account.priceKind, 'general');
    const pendingCatalog = await f.commerce.catalog(retail.account);
    assert.equal(pendingCatalog.products.find((p) => p.id === 'p-womenswear').price, 19000);
    const admin = {id: 'platform-owner', email: 'admin@example.test', verified: true, admin: true};
    const approved = await f.trade.approveRetail(admin, retail.account.id);
    assert.equal(approved.status, 'active');
    await assert.rejects(() => f.trade.login({email: 'shop@example.test', password: 'retail-pass1', role: 'general'}), /사업자 계정/);
    const retailLogin = await f.trade.login({email: 'shop@example.test', password: 'retail-pass1', role: 'retail'});
    assert.equal(retailLogin.account.role, 'retail');
    assert.equal(retailLogin.account.status, 'active');
    const retailCatalog = await f.commerce.catalog(retailLogin.account);
    const wholesale = retailCatalog.products.find((p) => p.id === 'p-womenswear');
    assert.equal(wholesale.price, 14000);
    assert.equal(wholesale.wholesaleMinQty, 12);
    const generalOrder = await f.commerce.placeOrder({listingId: 'p-womenswear', qty: 1, recipientName: '수령인', phone: '01012345678', address: '서울 강동구 테스트로 1', consent: true}, general.account);
    assert.equal(generalOrder.unitPrice, 19000);
    assert.equal(generalOrder.priceKind, 'general');
    await assert.rejects(() => f.commerce.placeOrder({listingId: 'p-womenswear', qty: 2, recipientName: '수령인', phone: '01012345678', address: '서울 강동구 테스트로 1', consent: true}, retailLogin.account), /도매 주문은 12개 이상/);
    const retailOrder = await f.commerce.placeOrder({listingId: 'p-womenswear', qty: 12, recipientName: '수령인', phone: '01012345678', address: '서울 강동구 테스트로 1', consent: true}, retailLogin.account);
    assert.equal(retailOrder.unitPrice, 14000);
    assert.equal(retailOrder.qty, 12);
    assert.equal(retailOrder.priceKind, 'wholesale');
    assert.equal(retailOrder.paymentState, 'not_started');
  } finally {
    await f.close();
  }
});

test('flyer QR paths open wholesale site or retail signup', async () => {
  const f = await setup();
  try {
    assert.equal(vendorByCode('fashion').sellerId, 's-fashion');
    assert.equal(wholesaleJoinPath('fashion'), '/join/wholesale/?vendor=fashion');
    assert.equal(retailJoinPath('fashion'), '/join/retail/?vendor=fashion');
    const qr = await f.trade.qrSvg('https://xn--2j1ba128v.store', 'wholesale', 'fashion');
    assert.match(qr.url, /\/join\/wholesale\/\?vendor=fashion$/);
    assert.match(qr.svg, /<svg/);
    const retailQr = await f.trade.qrSvg('https://xn--2j1ba128v.store', 'retail', 'fashion');
    assert.match(retailQr.url, /\/join\/retail\/\?vendor=fashion$/);
  } finally {
    await f.close();
  }
});

test('QR landing pages and print sheet exist without paid checkout phrases', () => {
  for (const path of ['join/index.html', 'join/wholesale/index.html', 'join/retail/index.html', 'wholesale/index.html', 'account.html', 'qr-print.html', 'login/personal/index.html', 'login/business/index.html']) {
    assert(existsSync(path), path);
    const html = readFileSync(path, 'utf8');
    assert(!/결제하기|주문하기|지금 구매|결제 완료|주문 완료|구매 확정/.test(html), path);
    assert(html.includes('viewport'), path);
  }
  const home = readFileSync('index.html', 'utf8');
  assert(home.includes('id="loginGate"') && home.includes('login/personal/') && home.includes('login/business/') && home.includes('js/login-gate.mjs'));
  assert(readFileSync('login/personal/index.html', 'utf8').includes('data-trade-page="login-personal"'));
  assert(readFileSync('login/business/index.html', 'utf8').includes('data-trade-page="login-business"'));
});
