import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readdirSync, readFileSync} from 'node:fs';
import {createCommerce} from '../netlify/functions/_commerce/service.mjs';
import {createTrade} from '../netlify/functions/_trade/service.mjs';
import {createAmart} from '../netlify/functions/_amart/service.mjs';
import {createSpecialty} from '../netlify/functions/_specialty/service.mjs';
import {createAcademy} from '../netlify/functions/_academy/service.mjs';
import {admin, seller} from './operations/helpers.mjs';

async function setup() {
  const db = new PGlite();
  for (const file of readdirSync('netlify/database/migrations').filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync('netlify/database/migrations/' + file, 'utf8'));
  }
  let tail = Promise.resolve();
  const pool = {
    query: (...a) => db.query(...a),
    async connect() {
      const old = tail;
      let release;
      tail = new Promise((r) => { release = r; });
      await old;
      return {query: (...a) => db.query(...a), release};
    }
  };
  return {
    db, pool,
    commerce: createCommerce(pool),
    trade: createTrade(pool),
    amart: createAmart(pool),
    specialty: createSpecialty(pool),
    academy: createAcademy(pool),
    close: () => db.close()
  };
}

const guestOrder = {
  recipientName: '가짜수령',
  phone: '01000000000',
  address: '서울 강동구 테스트로 1',
  consent: true
};

test('guest catalog orders can reserve stock, then expiry and admin cancel release it', async () => {
  const f = await setup();
  try {
    const before = await f.commerce.catalog();
    const item = before.products.find((p) => p.id === 'p-womenswear');
    const order = await f.commerce.placeOrder({listingId: item.id, qty: 2, ...guestOrder});
    assert.equal(order.status, 'awaiting_payment');
    assert.ok(order.expiresAt);
    const held = (await f.commerce.catalog()).products.find((p) => p.id === item.id);
    assert.equal(held.available, item.available - 2);

    await f.db.query("UPDATE catalog_orders SET expires_at = now() - interval '1 minute' WHERE id=$1", [order.id]);
    const expired = (await f.commerce.catalog()).products.find((p) => p.id === item.id);
    assert.equal(expired.available, item.available);
    const expiredOrder = await f.commerce.getOrder(order.id, order.lookupToken);
    assert.equal(expiredOrder.status, 'cancelled');

    const again = await f.commerce.placeOrder({listingId: item.id, qty: 1, ...guestOrder});
    const cancelled = await f.commerce.adminCancelOrder(admin, again.id);
    assert.equal(cancelled.status, 'cancelled');
    const released = (await f.commerce.catalog()).products.find((p) => p.id === item.id);
    assert.equal(released.available, item.available);
    await assert.rejects(() => f.commerce.adminCancelOrder(seller, again.id), /관리자/);
  } finally {
    await f.close();
  }
});

test('fake retail signup stays pending until admin approval', async () => {
  const f = await setup();
  try {
    const fake = await f.trade.signupRetail({
      email: 'fake-biz@example.test',
      password: 'retail-pass1',
      businessName: '가짜상점',
      businessNumber: '0000000000',
      consent: true
    });
    assert.equal(fake.account.status, 'pending');
    assert.equal(fake.account.priceKind, 'general');
    const pending = await f.commerce.catalog(fake.account);
    assert.equal(pending.products.find((p) => p.id === 'p-womenswear').priceKind, 'general');
    assert.equal(pending.products.find((p) => p.id === 'p-womenswear').price, 19000);
    await assert.rejects(() => f.trade.approveRetail(seller, fake.account.id), /관리자/);
    const listed = await f.trade.listRetail(admin);
    assert.equal(listed.accounts[0].status, 'pending');
    const approved = await f.trade.approveRetail(admin, fake.account.id);
    assert.equal(approved.status, 'active');
    const login = await f.trade.login({email: 'fake-biz@example.test', password: 'retail-pass1', role: 'retail'});
    assert.equal(login.account.priceKind, 'wholesale');
    const wholesale = await f.commerce.catalog(login.account);
    assert.equal(wholesale.products.find((p) => p.id === 'p-womenswear').price, 14000);
  } finally {
    await f.close();
  }
});

test('amart, specialty and academy holds expire and admin cancel restores capacity', async () => {
  const f = await setup();
  try {
    const merchantId = '11111111-1111-4111-8111-111111111111';
    await f.db.query('INSERT INTO ops_merchants(id,owner_id,data,verified) VALUES($1,$2,$3,true)', [merchantId, seller.id, JSON.stringify({name: '강동 근거리마트'})]);
    const store = await f.amart.saveStore(admin, {merchantId, storeType: 'small_mart', name: '가까운마트', address: '서울 강동구', lat: 37.5385, lng: 127.1237, radiusM: 4000});
    await f.amart.setStoreActive(admin, store.id, true);
    const product = await f.amart.saveProduct(admin, {storeId: store.id, title: '산뜻한 사과', unit: '3입', middle: 'fruit', minor: 'apples', price: 6900, qtyOnHand: 8, storage: 'ambient', origin: '국내산'});
    const amartOrder = await f.amart.placeOrder({storeId: store.id, lines: [{productId: product.id, qty: 2}], ...guestOrder});
    await f.db.query("UPDATE amart_orders SET expires_at = now() - interval '1 minute' WHERE id=$1", [amartOrder.id]);
    const amartCatalog = await f.amart.storeCatalog(store.id, {});
    assert.equal(amartCatalog.products.find((p) => p.id === product.id).stock, 8);

    const luxury = await f.specialty.saveProduct(admin, {market: 'luxury', title: '검수 승인 시계', category: 'watches', state: 'excellent', price: 450000, qtyOnHand: 1, sellerOfRecord: '명품 입점 판매자', photoKey: 'watch', defects: '사용 흔적 없음', authenticity: 'confirmed', supplyApproved: true, saleRights: true, inspectionApproved: true, disclosureApproved: true, riskFlag: false, humanApproval: true, actualPhoto: false, active: true});
    const luxuryOrder = await f.specialty.placeOrder({productId: luxury.id, qty: 1, ...guestOrder});
    const cancelledLuxury = await f.specialty.adminCancelOrder(admin, luxuryOrder.id);
    assert.equal(cancelledLuxury.status, 'cancelled');
    assert.equal((await f.specialty.product(luxury.id)).available, 1);

    const course = await f.academy.saveCourse(admin, {title: '라이브 진행 기초', track: 'host', summary: '진행 흐름을 실습합니다.', tuitionWon: 120000, seats: 2, photoKey: 'fashion', active: true});
    const enrollment = await f.academy.enroll({courseId: course.id, applicantName: '신청자', phone: '01012345678', consent: true});
    await f.db.query("UPDATE academy_enrollments SET expires_at = now() - interval '1 minute' WHERE id=$1", [enrollment.id]);
    const courses = await f.academy.courses();
    assert.equal(courses.courses.find((c) => c.id === course.id).available, 2);
  } finally {
    await f.close();
  }
});
