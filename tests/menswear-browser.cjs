const {chromium}=require('playwright');
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict'),os=require('os');
const projectRoot=path.resolve(__dirname,'..');
(async()=>{
 const server=http.createServer((req,res)=>{const name=decodeURIComponent(new URL(req.url,'http://local').pathname);const file=path.join(projectRoot,name==='/'?'index.html':name);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).on('error',()=>{res.statusCode=404;res.end()}).pipe(res)});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.DAPANDA_CHROMIUM_EXECUTABLE?{executablePath:process.env.DAPANDA_CHROMIUM_EXECUTABLE}:{})});
 const errors=[];
 for(const width of [320,390,768,1440]){
  const context=await browser.newContext({viewport:{width,height:940},reducedMotion:'reduce'}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+'/#/market');await page.locator('#categories [data-taxonomy-level=major]').first().waitFor();assert.equal(await page.locator('#categories [data-taxonomy-level=major]').count(),12);
  await page.locator('#categories [data-taxonomy-id=footwear]').click();await page.locator('#categories [data-taxonomy-id=sneakers]').click();await page.locator('#categories [data-taxonomy-id=casual]').click();await page.waitForFunction(()=>document.querySelectorAll('#products .card').length===1);assert((await page.locator('#categories .taxonomy-current').innerText()).includes('신발 › 운동화 › 캐주얼 운동화'));
  await page.locator('#categories [data-taxonomy-id=menswear]').click();assert(!page.url().includes('middle='));await page.locator(width<=760?'#mobileNav [data-tab=home]':'header [data-view=market]').click();await page.locator('.collection-entry').click();await page.locator('#menswear').waitFor({state:'visible'});await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('#marketHero').isVisible(),false);
  assert.equal(await page.locator('#menswear .mw-card').count(),0);
  assert.equal(await page.locator('#menswear .mw-vendor').count(),0);
  assert((await page.locator('#menswear h1').innerText()).includes('남성복'));
  const currentURL=page.url();await page.locator('.footer-bottom a[href="#top"]').click();assert.equal(page.url(),currentURL);
  assert.equal(await page.locator('.mw-category-card').count(),9);await page.locator('.mw-category-card[href*="middle=pants"]').click();await page.waitForFunction(()=>document.querySelector('#menswear h1')?.textContent==='바지');await page.locator('#menswear [data-taxonomy-id=slacks]').click();await page.waitForFunction(()=>document.querySelector('#menswear h1')?.textContent==='슬랙스');
  assert.equal(await page.locator('#menswear .mw-vendor').count(),3);assert.equal(await page.locator('#menswear .mw-card').count(),0);
  for(const vendor of ['비버리힐스 폴로','이원재','TOP GUN']){
    await page.locator('.mw-vendor').filter({hasText:vendor}).click();
    await page.waitForFunction(name=>document.querySelector('#menswear h1')?.textContent===name,vendor);
    assert.equal(await page.locator('#menswear .mw-card').count(),0);
    const crumbs=await page.locator('#menswear .mw-breadcrumb').innerText();assert(crumbs.includes('남성복')&&crumbs.includes('바지')&&crumbs.includes('슬랙스')&&crumbs.includes(vendor));
    assert((await page.locator('.mw-empty').innerText()).includes('상품 정보를 준비'));
    assert(page.url().includes('minor=slacks'));await page.locator('.mw-page-heading>a').click();await page.waitForFunction(()=>document.querySelector('#menswear h1')?.textContent==='슬랙스');
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width===320||width===1440)await page.screenshot({path:path.join(os.tmpdir(),'dapanda-hierarchy-'+width+'.png')});
  await page.getByRole('link',{name:'전체 카탈로그 상품 보기 ↗'}).click();await page.waitForFunction(()=>document.querySelectorAll('#menswear .mw-card').length===6);
  await page.locator('#menswear [data-taxonomy-level=middle][data-taxonomy-id=shirts]').click();await page.locator('#menswear [data-taxonomy-id=oxford]').click();await page.waitForFunction(()=>document.querySelectorAll('#menswear .mw-card').length===1);assert((await page.locator('#menswear .mw-card h3').innerText()).includes('셔츠'));
  await page.locator('#mwReset').click();await page.waitForFunction(()=>document.querySelectorAll('#menswear .mw-card').length===6);
  await page.locator('#mwFilterForm [name=price]').selectOption('under30');await page.waitForFunction(()=>document.querySelectorAll('#menswear .mw-card').length===2);
  await page.locator('#mwSort').selectOption('price-asc');await page.waitForFunction(()=>document.querySelector('#menswear .mw-card h3').textContent.includes('셔츠'));assert((await page.locator('#mwFilterForm [name=price]').inputValue())==='under30');
  await page.locator('#menswear .mw-card h3 a').first().click();await page.locator('#menswearDetail').waitFor({state:'visible'});assert((await page.locator('#menswearDetail h1').innerText()).includes('셔츠'));
  await page.locator('[data-size="100"]').click();assert.equal(await page.locator('[data-size="100"]').getAttribute('aria-pressed'),'true');await page.locator('.mw-detail-actions [data-save]').click();assert.equal(await page.locator('.mw-detail-actions [data-save]').getAttribute('aria-pressed'),'true');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(width===320||width===1440)await page.screenshot({path:path.join(os.tmpdir(),'dapanda-menswear-detail-'+width+'.png')});
  await page.getByRole('link',{name:'카탈로그 상품 목록으로',exact:true}).click();await page.locator('#menswear').waitFor({state:'visible'});assert.equal(await page.locator('#menswear .mw-card').count(),2);assert.equal(await page.locator('#mwFilterForm [name=price]').inputValue(),'under30');
  await page.reload();assert.equal(await page.locator('#menswear .mw-card [data-save="p-men-shirt"]').getAttribute('aria-pressed'),'true');
  await page.locator('#mwReset').click();await page.waitForFunction(()=>document.querySelectorAll('#menswear .mw-card').length===6);await page.locator('#mwFilterForm [name=stock]').check();await page.waitForFunction(()=>document.querySelectorAll('#menswear .mw-card').length===5);
  await page.locator('#themeBtn').click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto(url+'/#/menswear/clothing/vendor/top-gun/product/p-menswear');await page.waitForFunction(()=>document.querySelector('#menswearDetail h1')?.textContent.includes('찾을 수'));assert((await page.locator('#menswearDetail h1').innerText()).includes('찾을 수'));await page.goto(url+'/#/menswear/product/p-menswear');await page.waitForURL(u=>u.hash==='#/menswear/samples/product/p-menswear');await page.locator('#menswearDetail .mw-detail-summary h1').waitFor({state:'visible'});assert((await page.locator('#menswearDetail h1').innerText()).includes('패딩'));
  await page.goto(url+'/#/menswear/samples?q='+encodeURIComponent('\"><img src=x onerror="window.__unsafe=1">'));await page.locator('#mwFilterForm').waitFor();assert.equal(await page.evaluate(()=>window.__unsafe),undefined);assert.equal(await page.locator('#mwFilterForm img').count(),0);
  await page.locator(width<=760?'#mobileNav [data-tab=home]':'[data-view=market]').click();await page.locator('#market').waitFor({state:'visible'});assert.equal(await page.locator('#marketHero').isVisible(),true);await page.locator('#products .card button').first().click();await page.waitForFunction(()=>document.querySelector('#menswear h1')?.textContent==='남성복');await page.locator(width<=760?'#mobileNav [data-tab=home]':'[data-view=market]').click();await page.locator('#market').waitFor({state:'visible'});await page.locator('#products .card button').nth(6).click();await page.locator('#productDialog').waitFor({state:'visible'});await page.locator('#closeProduct').click();await page.locator('[data-view=seller]').click();await page.locator('#seller').waitFor({state:'visible'});
  console.log(width+': parent/child hierarchy, scoped vendors, separated samples, legacy routes, combined filters, sort, sizes, saved persistence, back state, invalid URL, escaping, dark mode, legacy dialog/seller PASS');await context.close();
 }
 assert.deepEqual(errors,[]);await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1)});
