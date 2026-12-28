import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setup,admin,seller,outsider,profile} from './helpers.mjs';
import {operationsHTTP,actorFromUser} from '../../netlify/functions/_ops/http.mjs';
import {publicCatalogHTTP} from '../../netlify/functions/_ops/catalog.mjs';
import {ownerReturnPath,sellerShopPath,sellerLoginPath} from '../../js/seller-links.mjs';

test('legacy QR vendor binding: verified Identity ownership, optimistic review, revocation, public minimization',async t=>{
 const {db,pool,s,close}=await setup();t.after(close);
 await db.exec(readFileSync('netlify/database/migrations/20261228100000_vendor_merchant_links.sql','utf8'));
 const m=await s.saveMerchant(seller,profile), other=await s.saveMerchant(outsider,{...profile,name:'다른 업체'});
 await s.verifyMerchant(admin,m.id,{checked:true,reference:'TEST-REF-NOT-PUBLIC'});
 const origin='https://fixture.invalid';
 const fromIdentity=a=>a?actorFromUser({id:a.id,email:a.email,confirmedAt:a.verified?'2026-12-28':null,roles:a.admin?['dapanda-admin']:[]}):null;
 const request=(a,route,body,headers={})=>operationsHTTP({getActor:async()=>fromIdentity(a),service:()=>s})(new Request(origin+'/ops-api/'+route,{method:body===undefined?'GET':'POST',headers:{origin,'content-type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)}));
 const pub=(code,method='GET')=>publicCatalogHTTP(()=>pool)(new Request(origin+'/catalog-api/vendor/'+code,{method}));
 const bind=(actor,patch={},h={})=>request(actor,'vendor-links',{vendorCode:'fashion',merchantId:m.id,merchantRevision:2,checked:true,...patch},h);
 const revoke=(actor,key,patch={})=>request(actor,'vendor-links/revoke',{vendorCode:'fashion',linkId:key,checked:true,...patch});
 const count=async()=>(await db.query("SELECT count(*)::int AS n FROM ops_audit WHERE action LIKE 'vendor.%'")).rows[0].n;
 let linked;
 await t.test('administrator only, cross-origin and malformed data denied, no implicit mapping',async()=>{
  assert.equal((await pub('fashion')).status,404);
  assert.equal((await request(null,'vendor-links')).status,401);
  assert.equal((await request(seller,'vendor-links')).status,403);
  assert.equal((await bind(null)).status,401);
  assert.equal((await bind({...admin,verified:false})).status,401);
  assert.equal((await bind(seller)).status,403);
  assert.equal((await bind(outsider)).status,403);
  assert.equal((await bind(admin,{}, {origin:'https://elsewhere.invalid'})).status,403);
  assert.equal((await bind(admin,{}, {'sec-fetch-site':'cross-site'})).status,403);
  for(const code of ['unknown','dapanda','fashion/other','s-fashion'])assert.equal((await bind(admin,{vendorCode:code})).status,400,code);
  assert.equal((await bind(admin,{merchantId:'s-fashion'})).status,400);
  assert.equal((await bind(admin,{merchantId:[m.id]})).status,400);
  assert.equal((await bind(admin,{checked:false})).status,400);
  assert.equal((await bind(admin,{merchantRevision:1})).status,409);
  assert.equal((await bind(admin,{merchantId:other.id,merchantRevision:1})).status,409);
  assert.equal(await count(),0);
 });
 await t.test('current verified merchant bound exactly once; public UUID only; one-to-one mapping',async()=>{
  const response=await bind(admin);assert.equal(response.status,200);
  linked=await response.json();assert.deepEqual(linked,{linkId:linked.linkId,vendorCode:'fashion',merchantId:m.id,merchantRevision:2,current:true});
  assert.deepEqual(await (await bind(admin)).json(),linked);assert.equal(await count(),1);
  assert.deepEqual(await (await request(admin,'vendor-links')).json(),{links:[linked]});
  const r=await pub('fashion');assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(await r.json(),{sellerId:m.id});
  assert.equal((await pub('fashion','POST')).status,405);
  assert.equal((await pub('dapanda')).status,400);
  assert.equal((await bind(admin,{vendorCode:'shoes'})).status,409);
  await s.verifyMerchant(admin,other.id,{checked:true,reference:'TEST-OTHER'});
  assert.equal((await bind(admin,{merchantId:other.id})).status,409);
 });
 await t.test('existing owner and current verified revision required; explicit stale link cleanup',async()=>{
  await s.saveMerchant(seller,{...profile,contact:'changed'});
  assert.equal((await pub('fashion')).status,404);
  assert.equal((await request(admin,'vendor-links').then(r=>r.json())).links[0].current,false);
  await s.verifyMerchant(admin,m.id,{checked:true,reference:'TEST-NEW'});
  assert.equal((await pub('fashion')).status,404);
  assert.equal((await bind(admin,{merchantRevision:4})).status,409);
  assert.equal((await revoke(seller,linked.linkId)).status,403);
  assert.equal((await revoke(admin,linked.linkId,{checked:false})).status,400);
  assert.equal((await revoke(admin,linked.linkId)).status,200);
  assert.equal((await revoke(admin,linked.linkId)).status,200);
  assert.equal(await count(),2);
  const current=await (await bind(admin,{merchantRevision:4})).json();
  assert.notEqual(current.linkId,linked.linkId);
  assert.equal((await revoke(admin,linked.linkId)).status,409);
  assert.equal((await pub('fashion')).status,200);
  await db.query('UPDATE ops_merchants SET owner_id=$2 WHERE id=$1',[m.id,'new-owner']);
  assert.equal((await pub('fashion')).status,404);
  await db.query('UPDATE ops_merchants SET owner_id=$2 WHERE id=$1',[m.id,seller.id]);
  assert.equal((await revoke(admin,current.linkId)).status,200);
  assert.equal((await pub('fashion')).status,404);
  assert.equal(await count(),4);
  assert.equal((await s.auditChain(admin)).valid,true);
 });
 await t.test('failed audit write rolls back the linkage atomically',async()=>{
  const failurePool={...pool,async connect(){const c=await pool.connect();return {...c,query:(sql,params)=>{if(sql.startsWith('INSERT INTO ops_audit'))throw Error('fixture audit write failed');return c.query(sql,params);}};}};
  const {createOperations}=await import('../../netlify/functions/_ops/service.mjs');
  const failure=createOperations(failurePool);
  await assert.rejects(()=>failure.bindVendorLink(admin,{vendorCode:'fashion',merchantId:m.id,merchantRevision:4,checked:true}),/fixture audit write failed/);
  assert.equal((await pub('fashion')).status,404);
  assert.equal(await count(),4);
 });
 await t.test('return path is same-origin UUID and tied to server-verified actual owner',async()=>{
  const target=m.id;
  const overview=await s.overview(seller);
  assert.equal(ownerReturnPath(target,overview),'/seller-shop/?sellerId='+target);
  for(const value of ['https://outside.invalid','//outside.invalid','javascript:alert(1)','s-fashion','../','%2f%2foutside.invalid',null,[target]]){
   assert.equal(sellerShopPath(value),null);assert.equal(sellerLoginPath(value),'/operations.html');assert.equal(ownerReturnPath(value,overview),null);
  }
  assert.equal(ownerReturnPath(target,await s.overview(outsider)),null);
  assert.equal(ownerReturnPath(target,await s.overview(admin)),null);
  assert.equal(ownerReturnPath(target,{...overview,actor:{...overview.actor,verified:false}}),null);
  assert.equal(ownerReturnPath(target,{...overview,merchants:[{...overview.merchants[0],verified:false}]}),null);
 });
});
