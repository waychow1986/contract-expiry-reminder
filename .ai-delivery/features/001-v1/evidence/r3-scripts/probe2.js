const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage();const U=process.env.AIDH_SERVICE_WEB_URL;await p.goto(U+'/contract-detail.html?id=88');await p.waitForTimeout(1200);
console.log(await p.locator('main').innerText());console.log(await p.$$eval('main button, main a',a=>a.map(e=>e.tagName+':'+e.textContent.trim())));await b.close();})();
