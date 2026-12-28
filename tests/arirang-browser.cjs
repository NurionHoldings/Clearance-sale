const {chromium}=require('playwright');
const {startPreops}=require('./browser-preops.cjs');
const path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.DAPANDA_CHROMIUM_EXECUTABLE?{executablePath:process.env.DAPANDA_CHROMIUM_EXECUTABLE}:{})});
 const errors=[];
 for(const width of [320,390,768,1440]){
 // A completed order reserves fixture stock. Seed each viewport independently.
 const server=await startPreops(),url=server.url;
 try{
 const context=await browser.newContext({viewport:{width,height:940},reducedMotion:'reduce'}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'/#/market');await page.locator(width<=760?'#mobileNav [data-tab=food]':'header [data-view=arirang]').click();await page.locator('#arirang h1').waitFor({state:'visible'});await page.evaluate(()=>document.fonts.ready);
 await page.locator('#arRegion').selectOption({label:'서울 강동구'});await page.locator('#arirang .ar-card').first().waitFor();
 assert.equal(await page.locator('#marketHero').isVisible(),false);assert.equal(await page.locator('#arirang .ar-category-grid a').count(),12);assert.equal(await page.locator('#arirang .ar-card').count(),18);assert.equal(await page.locator('#arirang .ar-card').filter({hasText:'플레인 요거트'}).locator('button').isDisabled(),true);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 if(width===320||width===390||width===1440)await page.screenshot({path:path.join(os.tmpdir(),'arirang-home-'+width+'.png'),fullPage:true});
 await page.reload();await page.locator('#arRegion').waitFor();assert.equal(await page.locator('#arRegion').inputValue(),'서울 강동구');await page.locator('#arirang .ar-card').first().waitFor();
 await page.locator('.ar-category-grid a').filter({hasText:'과일'}).click();await page.locator('.ar-subcategories a').filter({hasText:'사과'}).click();await page.waitForFunction(()=>document.querySelectorAll('#arirang .ar-card').length===1);
 await page.locator('[data-ar-add]').click();assert.equal(await page.locator('.ar-top [data-ar-count]').innerText(),'1');await page.locator('.ar-card h3 a').click();await page.locator('.ar-detail h1').waitFor();assert((await page.locator('.ar-crumbs').innerText()).includes('과일'));await page.locator('[data-ar-add]').click();await page.locator('.ar-back').click();await page.waitForFunction(()=>document.querySelectorAll('.ar-card').length===1);assert(page.url().includes('minor=apples'));assert.equal(await page.locator('.ar-card').count(),1);
 await page.locator('.ar-basket-link').click();await page.locator('.ar-cart-item').waitFor();assert((await page.locator('.ar-cart-summary').innerText()).includes('13,800원'));await page.locator('[data-ar-change][data-delta="1"]').click();assert((await page.locator('.ar-cart-summary').innerText()).includes('20,700원'));await page.reload();await page.locator('.ar-quantity span').waitFor();assert.equal(await page.locator('.ar-quantity span').innerText(),'3');
 await page.locator('#arCheckout [name=recipientName]').fill('수령인');await page.locator('#arCheckout [name=phone]').fill('01012345678');await page.locator('#arCheckout [name=address]').fill('서울 강동구 테스트로 1');await page.locator('#arCheckout [name=consent]').check();await page.locator('#arCheckout button[type=submit]').click();await page.locator('.checkout-result').waitFor();assert((await page.locator('.checkout-result').innerText()).includes('결제 직전'));assert((await page.locator('.checkout-result').innerText()).includes('배달업체 배차 대기'));
 await page.goto(url+'/#/arirang');await page.locator('#arRegion').selectOption({label:'서울 강동구'});await page.locator('#arSort').waitFor();await page.locator('#arSort').selectOption('price-asc');await page.waitForFunction(()=>document.querySelector('.ar-card h3')?.textContent.includes('쿠키'));await page.locator('#arStock').check();await page.waitForFunction(()=>document.querySelectorAll('.ar-card').length===17);
 await page.locator('#arSearch input').fill('우유');await page.locator('#arSearch button').click();await page.waitForFunction(()=>document.querySelectorAll('.ar-card').length===1);await page.locator('.ar-card h3 a').click();await page.locator('.ar-back').click();await page.locator('#arSearch').waitFor();assert(page.url().includes('q='));assert.equal(await page.locator('#arSearch input').inputValue(),'우유');
 await page.goto(url+'/#/market?major=food&middle=fruit&minor=apples');await page.waitForURL(u=>u.hash==='#/arirang?middle=fruit&minor=apples');await page.waitForFunction(()=>document.querySelector('#arProductsTitle')?.textContent==='사과'&&document.querySelectorAll('.ar-card').length===1);assert.equal(await page.locator('#arRegion').inputValue(),'서울 강동구');assert((await page.locator('.ar-card h3').innerText()).includes('사과'));
 await page.goto(url+'/#/arirang?q='+encodeURIComponent('"><img src=x onerror="window.__unsafe=1">'));await page.locator('#arSearch').waitFor();assert.equal(await page.evaluate(()=>window.__unsafe),undefined);assert.equal(await page.locator('#arSearch img').count(),0);
 await page.goto(url+'/#/arirang/product/missing');await page.waitForFunction(()=>document.querySelector('#arirang h1')?.textContent.includes('찾을 수'));assert((await page.locator('#arirang h1').innerText()).includes('찾을 수'));await page.goto(url+'/#/arirang');await page.locator('#themeBtn').click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(width===390)await page.screenshot({path:path.join(os.tmpdir(),'arirang-dark-390.png'),fullPage:true});
 await page.locator(width<=760?'#mobileNav [data-tab=home]':'header [data-view=market]').click();await page.locator('#market').waitFor({state:'visible'});assert.equal(await page.locator('#marketHero').isVisible(),true);
 console.log(width+': nearest store, categories, cart, pre-payment order, search and overflow PASS');await context.close();
 }finally{server.close();}
 }
 assert.deepEqual(errors,[]);await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
