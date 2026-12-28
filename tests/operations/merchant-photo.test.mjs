import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import jpeg from 'jpeg-js';
import { createOperations } from '../../netlify/functions/_ops/service.mjs';
import { operationsHTTP } from '../../netlify/functions/_ops/http.mjs';
import { publicCatalogHTTP } from '../../netlify/functions/_ops/catalog.mjs';
import { representativeJPEG } from '../../netlify/functions/_ops/representative-jpeg.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function picture(red) {
 const data=Buffer.alloc(8*8*4);
 for(let i=0;i<data.length;i+=4){data[i]=red;data[i+1]=60;data[i+2]=120;data[i+3]=255;}
 return Buffer.from(jpeg.encode({data,width:8,height:8},85).data);
}
const old=picture(10), next=picture(240);
const note=Buffer.from('TEST-METADATA-NEVER-PUBLISH');
const comment=Buffer.alloc(note.length+4);comment.writeUInt16BE(0xfffe,0);comment.writeUInt16BE(note.length+2,2);note.copy(comment,4);
const input=Buffer.concat([next.subarray(0,2),comment,next.subarray(2)]);
const sanitized=representativeJPEG(input.toString('base64'));
const origin='https://fixture.invalid';
const owner={id:'fixture-owner',verified:true,admin:false};
const outsider={id:'fixture-outsider',verified:true,admin:false};
const admin={id:'fixture-admin',verified:true,admin:true};
const buyer={id:'fixture-buyer',verified:true,admin:false};

test('isolated merchant representative photo HTTP + seven real migrations',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const migrations=['20261101170000_merchant_operations','20261215104000_merchant_catalog','20261215113800_catalog_stock','20261215121000_catalog_drafts_photo','20261215123000_admission_paths','20261215124500_catalog_detail_photos','20261215125500_designer_edit_guard'];
 for(const name of migrations)await db.exec(await readFile(new URL('../../netlify/database/migrations/'+name+'.sql',import.meta.url),'utf8'));
 const mid=randomUUID(), otherMid=randomUUID(), unapprovedMid=randomUUID(), pid=randomUUID(), otherId=randomUUID(), hiddenId=randomUUID(), unapprovedId=randomUUID(), outdatedId=randomUUID(), detailId=randomUUID();
 for(const [id,a,verified] of [[mid,owner.id,true],[otherMid,outsider.id,true],[unapprovedMid,'fixture-unapproved',false]]) {
  await db.query('INSERT INTO ops_merchants(id,owner_id,data,verified,revision) VALUES($1,$2,$3,$4,3)',[id,a,JSON.stringify({name:'가상 업체 '+a,secret:'NOT-PUBLIC'}),verified]);
 }
 for(const [id,m,status,published] of [[pid,mid,'published',3],[otherId,otherMid,'published',3],[hiddenId,mid,'hidden',null],[unapprovedId,unapprovedMid,'published',3],[outdatedId,mid,'published',2]]) {
  await db.query("INSERT INTO ops_catalog_products(id,merchant_id,title,description,major,middle,minor,price,status,published_merchant_revision,stock_qty,shipping_fee,revision,stock_revision) VALUES($1,$2,'가상 상품','가상 설명','대','중','소',12345,$3,$4,12,3000,5,7)",[id,m,status,published]);
  await db.query('INSERT INTO ops_catalog_photos(product_id,data) VALUES($1,$2)',[id,old]);
 }
 await db.query('INSERT INTO ops_catalog_detail_photos(id,product_id,data) VALUES($1,$2,$3)',[detailId,pid,old]);
 let auditFailure=false, beforeConnect=null;
 const query=(sql,params)=>{if(auditFailure&&sql.startsWith('INSERT INTO ops_audit'))throw new Error('injected fixture write failure');return db.query(sql,params);};
 const pool={query,async connect(){if(beforeConnect){const run=beforeConnect;beforeConnect=null;await run();}return {query,release(){}};}};
 const service=createOperations(pool);
 const pub=publicCatalogHTTP(()=>pool);
 const get=path=>pub(new Request(origin+path));
 const post=(actor,id,overrides={},headers={})=>operationsHTTP({getActor:async()=>actor,service:()=>service})(new Request(origin+'/ops-api/catalog/'+id+'/photo',{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify({photo:input.toString('base64'),revision:5,merchantRevision:3,rightsConfirmed:true,...overrides})}));
 const row=async id=>(await db.query('SELECT * FROM ops_catalog_products WHERE id=$1',[id])).rows[0];
 const photo=async id=>Buffer.from((await db.query('SELECT data FROM ops_catalog_photos WHERE product_id=$1',[id])).rows[0].data);
 const before=await row(pid);
 await t.test('public filter exposes approved products only; private fields withheld',async()=>{
  const all=await (await get('/catalog-api')).json();assert.deepEqual(new Set(all.products.map(p=>p.id)),new Set([pid,otherId]));
  const response=await get('/catalog-api?sellerId='+mid);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  const filtered=await response.json();assert.equal(filtered.products.length,1);assert.equal(filtered.products[0].id,pid);assert.equal(filtered.products[0].photoVersion,5);
  assert.equal(JSON.stringify(filtered).includes('NOT-PUBLIC'),false);
  const stock=await (await get('/catalog-api?stock='+pid+','+otherId+'&sellerId='+mid)).json();assert.deepEqual(stock.products.map(p=>p.id),[pid]);assert.equal((await get('/catalog-api?sellerId=bad')).status,400);
  assert.equal((await get('/catalog-api/photo/'+hiddenId)).status,404);
 });
 await t.test('auth, CSRF, merchant ownership, admin denial',async()=>{
  assert.equal((await post(null,pid)).status,401);
  assert.equal((await post({...owner,verified:false},pid)).status,401);
  assert.equal((await post(outsider,pid)).status,403);
  assert.equal((await post(buyer,pid)).status,403);
  assert.equal((await post(admin,pid)).status,403);
  assert.equal((await post(owner,pid,{}, {origin:'https://outside.invalid'})).status,403);
 });
 await t.test('visibility, approved merchant, stale revisions, rights, invalid/oversize inputs',async()=>{
  assert.equal((await post(owner,hiddenId)).status,409);
  assert.equal((await post({id:'fixture-unapproved',verified:true,admin:false},unapprovedId)).status,409);
  assert.equal((await post(owner,outdatedId)).status,409);
  assert.equal((await post(owner,pid,{revision:4})).status,409);
  assert.equal((await post(owner,pid,{merchantRevision:2})).status,409);
  assert.equal((await post(owner,pid,{rightsConfirmed:false})).status,400);
  assert.equal((await post(owner,pid,{price:1})).status,400);
  assert.equal((await post(owner,pid,{photo:'YWJjZA=='})).status,400);
  assert.equal((await post(owner,pid,{photo:Buffer.alloc(400000).toString('base64')})).status,413);
  assert.equal((await post(owner,pid,{photo:Buffer.concat([old,Buffer.from('PAYLOAD')]).toString('base64')})).status,400);
  assert.deepEqual(await row(pid),before);assert.deepEqual(await photo(pid),old);
 });
 await t.test('revalidate compare-and-swap after preflight and before locked write',async()=>{
  beforeConnect=()=>db.query('UPDATE ops_catalog_products SET revision=6 WHERE id=$1',[pid]);
  assert.equal((await post(owner,pid)).status,409);
  assert.equal((await row(pid)).revision,6);assert.deepEqual(await photo(pid),old);
  await db.query('UPDATE ops_catalog_products SET revision=5 WHERE id=$1',[pid]);
 });
 await t.test('transaction rollback on post-upsert audit failure',async()=>{
  auditFailure=true;try {assert.equal((await post(owner,pid)).status,500);} finally {auditFailure=false;}
  assert.deepEqual(await row(pid),before);assert.deepEqual(await photo(pid),old);
 });
 await t.test('successful owner edit, sanitized public bytes, version and audit, immutable commerce fields',async()=>{
  const response=await post(owner,pid);assert.equal(response.status,200,await response.clone().text());
  const result=await response.json();assert.deepEqual(result,{id:pid,hasPhoto:true,revision:6,photoVersion:6});
  const updated=await row(pid);assert.deepEqual(updated,{...before,revision:6});
  const updatedBytes=await photo(pid);assert.deepEqual(updatedBytes,sanitized);assert.notDeepEqual(updatedBytes,old);assert.equal(updatedBytes.includes(note),false);
  assert.equal(jpeg.decode(updatedBytes).width,8);
  const publiclyVisible=await get('/catalog-api/photo/'+pid+'?v=6');assert.equal(publiclyVisible.headers.get('cache-control'),'no-store');assert.equal(publiclyVisible.headers.get('content-type'),'image/jpeg');
  assert.deepEqual(Buffer.from(await publiclyVisible.arrayBuffer()),updatedBytes);
  const filtered=await (await get('/catalog-api?sellerId='+mid)).json();assert.equal(filtered.products[0].photoVersion,6);
  assert.equal((await post(owner,pid)).status,409);
  assert.deepEqual(await photo(otherId),old);
  assert.deepEqual(Buffer.from(await (await get('/catalog-api/photo/'+pid+'/'+detailId)).arrayBuffer()),old);
  const audit=(await db.query('SELECT actor_id,action,entity_id FROM ops_audit')).rows;assert.equal(audit.length,1);assert.equal(audit[0].actor_id,owner.id);assert.equal(audit[0].entity_id,pid);assert.ok(audit[0].action.includes(sha(old)));assert.ok(audit[0].action.includes(sha(updatedBytes)));assert.ok(audit[0].action.includes(':rev:5:6:merchant:3:rights:confirmed'));assert.equal(audit[0].action.includes(note),false);
 });
 await t.test('designer admission guard preserved, denial counter and lockout',async()=>{
  const entry=randomUUID(), secret='0427', digest=Buffer.from(sha(Buffer.from(entry+':'+secret)),'hex');
  await db.query("INSERT INTO ops_admissions(id,owner_id,type,data,edit_code_digest) VALUES($1,$2,'designer','{}',$3)",[entry,owner.id,digest]);
  assert.equal((await post(owner,pid,{revision:6})).status,400);
  assert.equal((await post(owner,pid,{revision:6,editCode:'0000'})).status,403);
  assert.equal((await post(owner,pid,{revision:6,editCode:secret})).status,200);
  for(let i=0;i<4;i++)assert.equal((await post(owner,pid,{revision:7,editCode:'0000'})).status,403);
  assert.equal((await post(owner,pid,{revision:7,editCode:'0000'})).status,429);
  assert.equal((await post(owner,pid,{revision:7,editCode:secret})).status,429);
  assert.equal((await row(pid)).revision,7);
 });
});
