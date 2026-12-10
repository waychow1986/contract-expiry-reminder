import { chromium } from '/usr/lib/node_modules/playwright/index.mjs';
const B=process.env.AIDH_SERVICE_WEB_URL, E=process.argv[2], tag=process.argv[3], width=+process.argv[4], url=process.argv[5]||'/contracts.html';
const browser=await chromium.launch(); const ctx=await browser.newContext({viewport:{width,height: width<500?844:900}});
const page=await ctx.newPage(); const apis=[];
page.on('response',async r=>{ if(r.url().includes('/api/contracts')) apis.push({url:r.url().replace(B,''),status:r.status(),body:await r.json().catch(()=>null)}); });
await page.goto(B+url); await page.waitForSelector('tbody tr[data-contract-id]',{timeout:15000}).catch(()=>{});
await page.waitForTimeout(800);
async function dump(n){
  const rows=await page.$$eval('tbody tr[data-contract-id]',trs=>trs.map(tr=>[tr.dataset.contractId,...[...tr.cells].map(c=>c.innerText.trim().replace(/\s+/g,' '))]));
  const head=await page.$$eval('thead th',ths=>ths.map(t=>({text:t.innerText.trim(),ariaSort:t.getAttribute('aria-sort'),title:t.getAttribute('title')})));
  const count=await page.getByTestId('contract-count').innerText().catch(()=>null);
  const sw=await page.evaluate(()=>({scrollW:document.documentElement.scrollWidth,clientW:document.documentElement.clientWidth}));
  await page.screenshot({path:`${E}/${tag}-${n}.png`,fullPage:true});
  return {count,head,rows,sw};
}
const res={}; res.p1=await dump('p1');
const nxt=page.getByRole('navigation',{name:'分页'}).getByRole('button',{name:'下一页'});
if(await nxt.count() && await nxt.isEnabled()){ await nxt.click(); await page.waitForTimeout(1200); res.p2=await dump('p2'); }
res.apis=apis;
const fs=await import('fs'); fs.writeFileSync(`${E}/${tag}.json`,JSON.stringify(res,null,1));
console.log(JSON.stringify({p1:res.p1,p2:res.p2&&{count:res.p2.count,rows:res.p2.rows,sw:res.p2.sw}},null,0));
await browser.close();
