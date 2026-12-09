import { chromium } from 'playwright';
const U=process.env.AIDH_SERVICE_WEB_URL, E=process.argv[2], P=process.argv[3];
const b=await chromium.launch();
for (const [w,h,tag] of [[1440,900,'1440'],[390,844,'390']]) {
  const p=await b.newPage({viewport:{width:w,height:h}});
  await p.goto(`file://${P}/index.html`); await p.waitForTimeout(500);
  await p.screenshot({path:`${E}/proto-index-${tag}.png`,fullPage:true});
  await p.goto(`file://${P}/contracts.html`); await p.waitForTimeout(800);
  await p.screenshot({path:`${E}/proto-contracts-${tag}.png`,fullPage:true});
  await p.goto(U+'/contracts.html'); await p.waitForTimeout(1500);
  await p.screenshot({path:`${E}/AC4-empty-system-${tag}.png`,fullPage:true});
  console.log(tag, JSON.stringify(await p.evaluate(()=>({count:document.querySelector('#count')?.textContent, all:[...document.querySelectorAll('body *')].filter(e=>e.children.length===0&&/共\s*\d+\s*份/.test(e.textContent)).map(e=>e.id+'|'+e.textContent), sw:document.documentElement.scrollWidth}))));
}
await b.close();
