// Test-only localhost fixture. All actors, images, and catalog data are fabricated.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname, extname, sep } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import jpeg from 'jpeg-js';
import { createOperations } from '../netlify/functions/_ops/service.mjs';
import { operationsHTTP, actorFromUser } from '../netlify/functions/_ops/http.mjs';
import { publicCatalogHTTP } from '../netlify/functions/_ops/catalog.mjs';
import { createTrade } from '../netlify/functions/_trade/service.mjs';
import { tradeHTTP } from '../netlify/functions/_trade/http.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'), evidence=resolve(process.env.DAPANDA_BROWSER_EVIDENCE||'/tmp/dapanda-vendor-link-browser');
await mkdir(evidence,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex');
const pass=(name,fields={})=>console.log('PASS '+name+' '+JSON.stringify(fields));
const picture=(width,height,pattern)=>{
  const d=Buffer.alloc(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;
    const c=pattern?(x<width*.5?(y<height*.5?[220,38,38]:[22,163,74]):(y<height*.5?[37,99,235]:[234,179,8])):[35,50,65];
    d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];d[i+3]=255;
  }
  return Buffer.from(jpeg.encode({data:d,width,height},85).data);
};
const old=picture(100,100,false), upload=picture(1200,600,true);
const db=new PGlite();
for(const n of (await readdir(resolve(root,'netlify/database/migrations'))).sort())await db.exec(await readFile(resolve(root,'netlify/database/migrations',n),'utf8'));
const mid=randomUUID(),otherMid=randomUUID(),pid=randomUUID(),otherId=randomUUID(),detailId=randomUUID();
const fixtureUsers=[
 {id:'fixture-owner',email:'owner@example.test',confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{roles:[]},user_metadata:{}},
 {id:'fixture-other',email:'other@example.test',confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{roles:[]},user_metadata:{}},
 {id:'fixture-admin',email:'admin@example.test',confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{roles:['dapanda-admin']},user_metadata:{}}
];
// The real browser SDK talks only to this fake localhost Identity service.
// The server accepts only tokens issued by this fixture, not user-supplied claims.
const actors=fixtureUsers.map(u=>actorFromUser({id:u.id,email:u.email,confirmedAt:u.confirmed_at,roles:u.app_metadata.roles}));
const [owner,other,admin]=actors;
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const tokens=new Map();
const tokenFor=user=>{const token=b64({alg:'fixture'})+'.'+b64({sub:user.id,exp:Math.floor(Date.now()/1000)+3600})+'.'+randomUUID();tokens.set(token,user);return token;};
const actorFor=req=>{const cookie=(req.headers.get('cookie')||'').match(/(?:^|;\s*)nf_jwt=([^;]+)/);const u=cookie&&tokens.get(decodeURIComponent(cookie[1]));return u?actors.find(a=>a.id===u.id):null;};
let identityLoginCount=0;
for(const [id,a] of [[mid,owner],[otherMid,other]])await db.query('INSERT INTO ops_merchants(id,owner_id,data,verified,revision) VALUES($1,$2,$3,true,3)',[id,a.id,JSON.stringify({name:a===owner?'가상 시험 업체':'다른 가상 업체',businessNumber:'1234567890',representative:'가상 대표',contact:'가상 연락처',address:'가상 주소'})]);
for(const [id,m] of [[pid,mid],[otherId,otherMid]]) {
 await db.query("INSERT INTO ops_catalog_products(id,merchant_id,title,description,major,middle,minor,price,status,published_merchant_revision,stock_qty,shipping_fee,revision,stock_revision) VALUES($1,$2,'가상 상품','통합 시험 상품','대','중','소',12345,'published',3,12,3000,5,7)",[id,m]);
 await db.query('INSERT INTO ops_catalog_photos(product_id,data) VALUES($1,$2)',[id,old]);
}
await db.query('INSERT INTO ops_catalog_detail_photos(id,product_id,data) VALUES($1,$2,$3)',[detailId,pid,old]);
const query=(...args)=>db.query(...args), pool={query,async connect(){return {query,release(){}};}};
const svc=createOperations(pool), publicAPI=publicCatalogHTTP(()=>pool);
const opsAPI=operationsHTTP({getActor:async req=>actorFor(req),service:()=>svc});
const tradeAPI=tradeHTTP({service:()=>createTrade(pool)});
const staticRoot=resolve(root,'dist');
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
let queue=Promise.resolve(), postCount=0;
const server=createServer(async(req,res)=>{
 try{
  const { pathname }=new URL(req.url,'http://localhost');
  if(pathname.startsWith('/.netlify/identity/')){
   if(pathname.endsWith('/settings'))return json(res,200,{autoconfirm:false,disable_signup:true,external:{email:true}});
   if(pathname.endsWith('/token')&&req.method==='POST'){
    const chunks=[];for await(const c of req)chunks.push(c);
    const body=new URLSearchParams(Buffer.concat(chunks).toString());
    const user=fixtureUsers.find(u=>u.email===body.get('username'));
    if(!user||body.get('password')!=='fixture-local-password')return json(res,401,{msg:'Fixture login rejected'});
    identityLoginCount++;
    return json(res,200,{access_token:tokenFor(user),refresh_token:'local-fixture-'+user.id,expires_in:3600,token_type:'bearer'});
   }
   if(pathname.endsWith('/user')){const user=tokens.get((req.headers.authorization||'').replace(/^Bearer /,''));return json(res,user?200:401,user||{msg:'fixture auth denied'});}
   return json(res,404,{msg:'not implemented by local fixture'});
  }
  if(pathname==='/commerce-api/catalog')return json(res,200,{products:[]});
  if(!['/ops-api','/catalog-api','/trade-api'].some(p=>pathname.startsWith(p))){
   const rel=pathname.endsWith('/')?pathname+'index.html':pathname;
   const file=resolve(staticRoot,'.'+rel);
   if(!file.startsWith(staticRoot+sep)){res.writeHead(404);res.end();return;}
   const type=mime[extname(file)];if(!type){res.writeHead(404);res.end();return;}
   try{const bytes=await readFile(file);res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(bytes);}catch{res.writeHead(404);res.end();}
   return;
  }
  const chunks=[]; for await(const chunk of req)chunks.push(chunk); const body=Buffer.concat(chunks);
  const request=new Request('http://127.0.0.1:'+server.address().port+req.url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body}: {})});
  if(req.method==='POST'&&pathname.startsWith('/ops-api/catalog/'))postCount++;
  const job=queue.then(async()=>{
   const r=await(pathname.startsWith('/ops-api')?opsAPI(request):pathname.startsWith('/trade-api')?tradeAPI(request):publicAPI(request));
   res.writeHead(r.status,Object.fromEntries(r.headers.entries()));res.end(Buffer.from(await r.arrayBuffer()));
  });
  queue=job.catch(()=>{});await job;
 }catch(e){console.error(e); if(!res.headersSent)res.writeHead(500);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const sellerUrl=origin+'/seller-shop/?sellerId='+mid;
let browser;
try{
 browser=await chromium.launch({...(process.env.DAPANDA_CHROMIUM_EXECUTABLE?{executablePath:process.env.DAPANDA_CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-setuid-sandbox']});
 const ownerCtx=await browser.newContext({viewport:{width:390,height:844}}), guestCtx=await browser.newContext({viewport:{width:1280,height:900}});
 const otherCtx=await browser.newContext({viewport:{width:1280,height:900}}),adminCtx=await browser.newContext({viewport:{width:1440,height:900}});
 for(const ctx of [ownerCtx,guestCtx,otherCtx,adminCtx])await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const ownerPage=await ownerCtx.newPage(), guestPage=await guestCtx.newPage(), otherPage=await otherCtx.newPage(),adminPage=await adminCtx.newPage(), pageErrors=[];
 for(const p of [ownerPage,guestPage,otherPage,adminPage])p.on('pageerror',e=>pageErrors.push(e.message));
 const login=async(page,email)=>{
  await page.locator('#authForm input[name=email]').fill(email);
  await page.locator('#authForm input[name=password]').fill('fixture-local-password');
  await page.locator('#authForm button[type=submit]').click();
 };
 const wholesaleUrl=origin+'/wholesale/?vendor=fashion';
 await guestPage.goto(wholesaleUrl);
 await guestPage.locator('.trade-hero').waitFor();
 assert.equal(await guestPage.getByRole('link',{name:'검증 업체 판매 페이지'}).count(),0);
 assert.equal(await guestPage.locator('a[href="/login/business/"]').count(),1);
 await adminPage.goto(origin+'/operations.html');await login(adminPage,'admin@example.test');
 await adminPage.locator('#vendorLinkForm').waitFor();
 await adminPage.locator('#vendorLinkForm select[name=vendorCode]').selectOption('fashion');
 await adminPage.locator('#vendorLinkForm select[name=merchantId]').selectOption(mid);
 await adminPage.locator('#vendorLinkForm input[name=checked]').check();
 await adminPage.locator('#vendorLinkForm button').click();
 await adminPage.locator('[data-revoke-vendor=fashion]').waitFor();
 await guestPage.reload();
 await guestPage.getByRole('link',{name:'검증 업체 판매 페이지'}).waitFor();
 assert.equal(await guestPage.getByRole('link',{name:'검증 업체 판매 페이지'}).getAttribute('href'),'/seller-shop/?sellerId='+mid);
 assert.equal(await guestPage.locator('a[href="/login/business/"]').count(),1);
 await ownerPage.goto(wholesaleUrl);
 await ownerPage.getByRole('link',{name:'입점업체 로그인 · 사진 편집'}).click();
 assert.equal(new URL(ownerPage.url()).searchParams.get('returnSellerId'),mid);
 await login(ownerPage,'owner@example.test');await ownerPage.waitForURL(sellerUrl);
 await ownerPage.getByRole('button',{name:'사진 편집'}).waitFor();
 await guestPage.getByRole('link',{name:'검증 업체 판매 페이지'}).click();await guestPage.locator('.product').waitFor();
 await otherPage.goto(origin+'/operations.html?returnSellerId='+mid);await login(otherPage,'other@example.test');
 await otherPage.locator('#opsStatus').getByText('이 판매 페이지를 편집하려면 해당 업체의 검증된 본인 계정으로 로그인해야 합니다.').waitFor();
 assert.equal(new URL(otherPage.url()).pathname,'/operations.html');
 await otherPage.goto(sellerUrl);await otherPage.locator('.product').waitFor();
 pass('verified administrator UI binds existing QR; actual bundled Identity SDK invokes local fake token/user endpoints; only matching owner returns',{identityLoginCount,legacy_customer_login_preserved:true,unauthorized_stays_in_operations:true});
 assert.equal(await ownerPage.locator('.product').count(),1);
 assert.equal(await guestPage.getByRole('button',{name:'사진 편집'}).count(),0);
 assert.equal(await otherPage.getByRole('button',{name:'사진 편집'}).count(),0);
 const beforeGuest=await guestPage.locator('.product img').getAttribute('src');assert.ok(beforeGuest.endsWith('?v=5'));
 const oldPublic=await fetch(origin+'/catalog-api/photo/'+pid+'?v=5');assert.equal(oldPublic.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await oldPublic.arrayBuffer()),old);
 const rowBefore=(await db.query('SELECT * FROM ops_catalog_products WHERE id=$1',[pid])).rows[0];
 pass('owner-only edit control; guest/other read-only; old public bytes',{revision:5,old_sha256:sha(old),displayed_price:await guestPage.locator('.price').innerText()});
 await guestPage.screenshot({path:resolve(evidence,'browser-customer-before.png'),fullPage:true});
 await ownerPage.getByRole('button',{name:'사진 편집'}).click();
 await ownerPage.locator('#image-file').setInputFiles({name:'fixture-pattern.jpg',mimeType:'image/jpeg',buffer:upload});
 await ownerPage.waitForFunction(()=>!document.querySelector('#save').disabled);
 assert.equal(await ownerPage.locator('#editor').evaluate(el=>el.open),true);
 const canvasHash=async()=>sha(Buffer.from(await ownerPage.locator('#preview').evaluate(el=>el.toDataURL('image/jpeg',.8))));
 const baseCanvas=await canvasHash();
 await ownerPage.locator('#zoom').fill('1.4');await ownerPage.locator('#shift-x').fill('0.35');
 const cropped=await canvasHash(); assert.notEqual(cropped,baseCanvas);
 await ownerPage.locator('#rotate').click();const rotated=await canvasHash();assert.notEqual(rotated,cropped);
 pass('real browser JPEG decode, crop, shift, rotate, preview',{viewport:'390x844',canvas_width:900,preview_changed:true});
 await ownerPage.screenshot({path:resolve(evidence,'browser-merchant-editor.png'),fullPage:true});
 await ownerPage.locator('#rights').check();
 const saved=ownerPage.waitForResponse(r=>r.url().endsWith('/ops-api/catalog/'+pid+'/photo')&&r.request().method()==='POST');
 await ownerPage.locator('#save').click();
 const post=await saved;assert.equal(post.status(),200,await post.text());const savedData=await post.json();assert.equal(savedData.photoVersion,6);
 await ownerPage.locator('#editor-status').getByText('사진을 저장했습니다. 고객 공개 사진이 교체되었습니다.').waitFor();
 const after=await fetch(origin+'/catalog-api/photo/'+pid+'?v=6');const newPublic=Buffer.from(await after.arrayBuffer());assert.notDeepEqual(newPublic,old);assert.equal(after.headers.get('cache-control'),'no-store');
 const decoded=jpeg.decode(newPublic);assert.equal(decoded.width,900);assert.equal(decoded.height,900);
 assert.equal((await ownerPage.locator('.product img').getAttribute('src')).endsWith('?v=6'),true);
 pass('save returns 200; customer public API already serves new image without admin approval',{new_sha256:sha(newPublic),old_sha256:sha(old),version:6,bytes:newPublic.length,dimensions:[decoded.width,decoded.height],cache_control:after.headers.get('cache-control')});
 await guestPage.reload();await guestPage.locator('.product img').waitFor();assert.equal((await guestPage.locator('.product img').getAttribute('src')).endsWith('?v=6'),true);
 await guestPage.waitForFunction(()=>document.querySelector('.product img')?.naturalWidth===900);
 const guestBytes=await guestPage.evaluate(async()=>{const r=await fetch(document.querySelector('.product img').src,{cache:'no-store'});return Array.from(new Uint8Array(await r.arrayBuffer()));});assert.deepEqual(Buffer.from(guestBytes),newPublic);
 assert.equal(await guestPage.getByRole('button',{name:'사진 편집'}).count(),0);
 const rowAfter=(await db.query('SELECT * FROM ops_catalog_products WHERE id=$1',[pid])).rows[0];assert.deepEqual(rowAfter,{...rowBefore,revision:6});
 const otherBytes=Buffer.from((await db.query('SELECT data FROM ops_catalog_photos WHERE product_id=$1',[otherId])).rows[0].data);assert.deepEqual(otherBytes,old);
 const detailBytes=Buffer.from((await db.query('SELECT data FROM ops_catalog_detail_photos WHERE id=$1',[detailId])).rows[0].data);assert.deepEqual(detailBytes,old);
 assert.equal(postCount,1);assert.equal(pageErrors.length,0,JSON.stringify(pageErrors));
 await guestPage.screenshot({path:resolve(evidence,'browser-customer-after.png'),fullPage:true});
 pass('guest reload renders new image; prices, stock, visibility, shipping, other seller, detail unchanged',{guest_version:6,postCount,console_errors:pageErrors.length,public_sha256:sha(newPublic)});
 // Browser fixture request to current existing quote path only, verifying pure quote remains before-payment, no order/charging/reservation.
 const quote=await fetch(origin+'/catalog-api/quote',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({productId:pid,quantity:1,expectedPrice:12345,expectedShippingFee:3000})});assert.equal(quote.status,200,await quote.clone().text());const q=await quote.json();assert.equal(q.status,'before-payment');assert.equal(q.inventoryReserved,false);assert.equal(q.charged,false);
 assert.deepEqual((await db.query('SELECT * FROM ops_catalog_products WHERE id=$1',[pid])).rows[0],rowAfter);
 pass('unchanged before-payment quote; no inventory reservation or charge',{total:q.total,charged:q.charged,reserved:q.inventoryReserved});
 await adminPage.locator('[data-revoke-vendor=fashion] input[name=checked]').check();
 await adminPage.locator('[data-revoke-vendor=fashion] button').click();
 await adminPage.locator('[data-revoke-vendor=fashion]').waitFor({state:'detached'});
 await guestPage.goto(wholesaleUrl);await guestPage.locator('.trade-hero').waitFor();
 assert.equal((await fetch(origin+'/catalog-api/vendor/fashion')).status,404);
 assert.equal(await guestPage.getByRole('link',{name:'검증 업체 판매 페이지'}).count(),0);
 pass('administrator UI revocation hides legacy QR linkage; customer pricing route remains');
 assert.equal(identityLoginCount,3);
 console.log('BROWSER INTEGRATION PASS; Chromium '+browser.version()+'; real bundled SDK, mock localhost Identity service only (not live Netlify login).');
}catch(e){console.error(e);process.exitCode=1;}finally{
 await browser?.close();await new Promise(r=>server.close(r));await db.close();
}
