import { chromium } from '/usr/lib/node_modules/playwright/index.mjs';
const B=process.env.AIDH_SERVICE_WEB_URL, E=process.argv[2]; const fs=await import('fs');
const browser=await chromium.launch(); const res={};
for (const [tag,w,h] of [['desktop',1440,900],['mobile',390,844]]){
 const page=await (await browser.newContext({viewport:{width:w,height:h}})).newPage();
 await page.goto(B+'/contracts.html'); await page.waitForSelector('tbody tr[data-contract-id]'); await page.waitForTimeout(600);
 await page.screenshot({path:`${E}/ac5-${tag}-viewport.png`});
 res[tag]=await page.evaluate(()=>({
  title:document.querySelector('h1')?.innerText, count:document.querySelector('[data-testid=contract-count]')?.innerText,
  countElems:document.querySelectorAll('[data-testid=contract-count]').length,
  search:[...document.querySelectorAll('input')].map(i=>({type:i.type,ph:i.placeholder,aria:i.getAttribute('aria-label')})),
  selectOptions:[...document.querySelectorAll('select option')].map(o=>o.value+'='+o.textContent),
  buttonsOutsideTable:[...document.querySelectorAll('button,a')].filter(b=>!b.closest('tbody')).map(b=>b.innerText.trim()||b.getAttribute('aria-label')),
  thead:[...document.querySelectorAll('thead th')].map(t=>({text:t.innerText.trim(),ariaSort:t.getAttribute('aria-sort'),title:t.getAttribute('title'),interactive:!!t.querySelector('button,a,input,select'),tabindex:t.getAttribute('tabindex'),role:t.getAttribute('role'),cursor:getComputedStyle(t).cursor})),
  firstRowActions:[...document.querySelector('tbody tr').querySelectorAll('a,button')].map(a=>a.innerText.trim()),
  pager:document.querySelector('nav')?.innerText?.replace(/\s+/g,' '), scrollW:document.documentElement.scrollWidth, clientW:document.documentElement.clientWidth }));
 if(tag==='desktop'){ // click header: must not change order
   const before=await page.$$eval('tbody tr[data-contract-id]',t=>t.map(r=>r.dataset.contractId));
   await page.locator('thead th',{hasText:'到期日期'}).click(); await page.waitForTimeout(800);
   await page.locator('thead th',{hasText:'合同名称'}).click(); await page.waitForTimeout(800);
   const after=await page.$$eval('tbody tr[data-contract-id]',t=>t.map(r=>r.dataset.contractId));
   res.headerClickOrderUnchanged=JSON.stringify(before)===JSON.stringify(after);
   await page.getByRole('searchbox').fill('不存在的关键字XYZ'); await page.waitForTimeout(1500);
   await page.screenshot({path:`${E}/ac5-desktop-empty.png`}); res.empty={count:await page.getByTestId('contract-count').innerText(), body:(await page.locator('body').innerText()).slice(0,600)};
   await page.getByRole('button',{name:'重置'}).click(); await page.waitForTimeout(1500);
   res.afterReset={count:await page.getByTestId('contract-count').innerText(), rows:await page.locator('tbody tr[data-contract-id]').count()};
 }
}
const api=async p=>{const r=await fetch(B+p); return {path:p,status:r.status,body:await r.json()}};
const base=await api('/api/contracts?page=1');
const sortTry=await api('/api/contracts?page=1&sort=name&order=desc');
res.api={keys:Object.keys(base.body),itemKeys:Object.keys(base.body.items[0]),total:base.body.total,pageSize:base.body.pageSize,
 sortParamIgnoredOrRejected:{status:sortTry.status,sameOrder:sortTry.status===200?JSON.stringify(sortTry.body.items.map(x=>x.id))===JSON.stringify(base.body.items.map(x=>x.id)):null,body:sortTry.status!==200?sortTry.body:undefined},
 page0:await api('/api/contracts?page=0'), badStatus:await api('/api/contracts?status=xx'), page3:await api('/api/contracts?page=3'),
 rawBaseContainsSortKey:JSON.stringify(base.body).includes('sort')};
fs.writeFileSync(`${E}/ac5-results.json`,JSON.stringify(res,null,1)); console.log(JSON.stringify(res,null,1).slice(0,6000));
await browser.close();
