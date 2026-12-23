import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readdirSync,readFileSync} from 'node:fs';
import {createAmart} from '../netlify/functions/_amart/service.mjs';
import {createCommerce} from '../netlify/functions/_commerce/service.mjs';
import {createSpecialty} from '../netlify/functions/_specialty/service.mjs';
import {createAcademy} from '../netlify/functions/_academy/service.mjs';
import {admin,seller} from './operations/helpers.mjs';

async function setup(){
 const db=new PGlite();
 for(const file of readdirSync('netlify/database/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('netlify/database/migrations/'+file,'utf8'));
 let tail=Promise.resolve();
 const pool={query:(...a)=>db.query(...a),async connect(){const old=tail;let release;tail=new Promise(r=>release=r);await old;return {query:(...a)=>db.query(...a),release};}};
 return {db,pool,amart:createAmart(pool),commerce:createCommerce(pool),specialty:createSpecialty(pool),academy:createAcademy(pool),close:()=>db.close()};
}

test('nearest store order reserves stock, waits for delivery and stays pre-payment',async()=>{
 const f=await setup();
 try{
  const merchantId='11111111-1111-4111-8111-111111111111';
  await f.db.query('INSERT INTO ops_merchants(id,owner_id,data,verified) VALUES($1,$2,$3,true)',[merchantId,seller.id,JSON.stringify({name:'강동 근거리마트'})]);
  const near=await f.amart.saveStore(admin,{merchantId,storeType:'small_mart',name:'가까운마트',address:'서울 강동구',lat:37.5385,lng:127.1237,radiusM:4000});
  const far=await f.amart.saveStore(admin,{merchantId,storeType:'convenience',name:'먼편의점',address:'서울 강동구',lat:37.5000,lng:127.1600,radiusM:8000});
  await f.amart.setStoreActive(admin,near.id,true);await f.amart.setStoreActive(admin,far.id,true);
  const product=await f.amart.saveProduct(admin,{storeId:near.id,title:'산뜻한 사과',unit:'3입',middle:'fruit',minor:'apples',price:6900,qtyOnHand:8,storage:'ambient',origin:'국내산'});
  const nearby=await f.amart.nearby({district:'서울 강동구'});
  assert.equal(nearby.stores[0].id,near.id);
  const order=await f.amart.placeOrder({storeId:near.id,lines:[{productId:product.id,qty:2}],recipientName:'수령인',phone:'01012345678',address:'서울 강동구 테스트로 1',consent:true});
  assert.equal(order.status,'awaiting_payment');assert.equal(order.paymentState,'not_started');assert.equal(order.paymentConnected,false);assert.equal(order.quoteWon,13800);assert.equal(order.delivery.status,'awaiting_partner');
  const stock=(await f.db.query('SELECT qty_reserved FROM amart_products WHERE id=$1',[product.id])).rows[0];assert.equal(stock.qty_reserved,2);
  const assigned=await f.amart.assignDelivery(admin,order.id,{partnerName:'근거리배달',deliveryFeeWon:3000});
  assert.equal(assigned.delivery.status,'assigned');assert.equal(assigned.quoteWon,16800);assert.equal(assigned.paymentState,'not_started');
  const cancelled=await f.amart.cancelOrder(order.id,order.lookupToken);assert.equal(cancelled.status,'cancelled');
  const after=(await f.db.query('SELECT qty_reserved FROM amart_products WHERE id=$1',[product.id])).rows[0];assert.equal(after.qty_reserved,0);
 }finally{await f.close();}
});

test('catalog order reserves listing stock and freezes a pre-payment quote',async()=>{
 const f=await setup();
 try{
  const catalog=await f.commerce.catalog();
  const item=catalog.products.find(p=>p.id==='p-womenswear');
  assert(item.available>0);
  const order=await f.commerce.placeOrder({listingId:item.id,qty:1,recipientName:'수령인',phone:'01012345678',address:'서울 강동구 테스트로 1',consent:true});
  assert.equal(order.status,'awaiting_payment');assert.equal(order.paymentConnected,false);assert.equal(order.quoteWon,item.price);assert.equal(order.delivery.status,'awaiting_partner');
  const assigned=await f.commerce.assignDelivery(admin,order.id,{partnerName:'택배연결',deliveryFeeWon:2500});
  assert.equal(assigned.delivery.partner_name,'택배연결');assert.equal(assigned.quoteWon,item.price+2500);assert.equal(assigned.paymentState,'not_started');
  const after=(await f.commerce.catalog()).products.find(p=>p.id===item.id);
  assert.equal(after.available,item.available-1);
 }finally{await f.close();}
});

test('luxury and returns orders reserve stock and stay pre-payment', async () => {
 const f = await setup();
 try {
  const luxury = await f.specialty.saveProduct(admin, {market: 'luxury', title: '검수 승인 시계', category: 'watches', state: 'excellent', price: 450000, qtyOnHand: 1, sellerOfRecord: '명품 입점 판매자', photoKey: 'watch', defects: '사용 흔적 없음', authenticity: 'confirmed', supplyApproved: true, saleRights: true, inspectionApproved: true, disclosureApproved: true, riskFlag: false, humanApproval: true, actualPhoto: false, active: true});
  const returns = await f.specialty.saveProduct(admin, {market: 'returns', title: '미개봉 생활용품', category: 'home', state: 'S', grade: 'S', price: 18000, qtyOnHand: 3, sellerOfRecord: '반품 입점 판매자', photoKey: 'kitchen', defects: '미개봉', supplyApproved: true, saleRights: true, inspectionApproved: true, disclosureApproved: true, riskFlag: false, actualPhoto: false, active: true});
  const luxuryCatalog = await f.specialty.catalog('luxury');
  assert.equal(luxuryCatalog.products.length, 1);
  const order = await f.specialty.placeOrder({productId: luxury.id, qty: 1, recipientName: '수령인', phone: '01012345678', address: '서울 강동구 테스트로 1', consent: true});
  assert.equal(order.status, 'awaiting_payment');
  assert.equal(order.paymentState, 'not_started');
  assert.equal(order.paymentConnected, false);
  const assigned = await f.specialty.assignDelivery(admin, order.id, {partnerName: '전문배송', deliveryFeeWon: 4000});
  assert.equal(assigned.quoteWon, 454000);
  assert.equal(assigned.paymentState, 'not_started');
  const completed = await f.specialty.completed('luxury');
  assert.equal(completed.products.length, 0);
  assert.equal(completed.paymentConnected, false);
  const returnOrder = await f.specialty.placeOrder({productId: returns.id, qty: 2, recipientName: '수령인', phone: '01012345678', address: '서울 강동구 테스트로 1', consent: true});
  assert.equal(returnOrder.quoteWon, 36000);
  const cancelled = await f.specialty.cancelOrder(returnOrder.id, returnOrder.lookupToken);
  assert.equal(cancelled.status, 'cancelled');
 } finally { await f.close(); }
});

test('academy enrollment reserves a seat and stays pre-payment', async () => {
 const f = await setup();
 try {
  const course = await f.academy.saveCourse(admin, {title: '라이브 진행 기초', track: 'host', summary: '라이브 진행 흐름을 실습합니다.', tuitionWon: 120000, seats: 2, photoKey: 'fashion', active: true});
  const listed = await f.academy.courses();
  assert.equal(listed.courses.length, 1);
  const row = await f.academy.enroll({courseId: course.id, applicantName: '신청자', phone: '01012345678', consent: true});
  assert.equal(row.status, 'awaiting_payment');
  assert.equal(row.paymentState, 'not_started');
  assert.equal(row.paymentConnected, false);
  const confirmed = await f.academy.confirmSchedule(admin, row.id, {scheduleNote: '토요일 오후 실습'});
  assert.equal(confirmed.scheduleNote, '토요일 오후 실습');
  assert.equal(confirmed.paymentState, 'not_started');
  const after = await f.academy.courses();
  assert.equal(after.courses[0].available, 1);
 } finally { await f.close(); }
});
