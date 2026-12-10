import { chromium } from '/usr/lib/node_modules/playwright/index.mjs';
const B=process.env.AIDH_SERVICE_WEB_URL, E=process.argv[2];
const EXP=[331,332,339,333,338,337,340,343,334,341,336,335,342,346,345,344,347,359,360,358,353,352,351,350,357,349,348,355,356,354];
const all=[]; for(let p=1;p<=2;p++){ const j=await (await fetch(B+'/api/contracts?page='+p)).json(); all.push(...j.items); }
const st=Object.fromEntries(all.map(c=>[c.id,c.status])), nm=Object.fromEntries(all.map(c=>[c.id,c.name]));
const scen=[{tag:'ac3-nofilter-r2',q:'',s:'',pred:()=>true},{tag:'ac4-combo-multipage',q:'合同',s:'not_due',pred:id=>st[id]==='not_due'&&nm[id].includes('合同')}];
const browser=await chromium.launch(); const out=[];
for(const sc of scen){
  const page=await (await browser.newContext({viewport:{width:1440,height:900}})).newPage(); const apis=[];
  page.on('response',async r=>{ if(r.url().includes('/api/contracts?')) apis.push({url:decodeURIComponent(r.url().replace(B,'')),status:r.status(),body:await r.json().catch(()=>null)}); });
  await page.goto(B+'/contracts.html'); await page.waitForSelector('tbody tr[data-contract-id]');
  if(sc.q){ await page.getByRole('searchbox',{name:'搜索合同名称、对方单位或负责人'}).fill(sc.q); await page.waitForTimeout(1500); }
  if(sc.s){ await page.getByRole('combobox',{name:'状态'}).selectOption(sc.s); await page.waitForTimeout(1500); }
  const pages=[]; let p=1;
  while(true){ const rows=await page.$$eval('tbody tr[data-contract-id]',t=>t.map(r=>+r.dataset.contractId)); pages.push(rows);
    await page.screenshot({path:`${E}/${sc.tag}-p${p}.png`,fullPage:true});
    const n=page.getByRole('navigation',{name:'分页'}).getByRole('button',{name:'下一页'});
    if(await n.count() && await n.isEnabled()){ await n.click(); await page.waitForTimeout(1200); p++; } else break; }
  // also go back to page 1 via page button to check stability
  await page.getByRole('navigation',{name:'分页'}).getByRole('button',{name:'第 1 页'}).click().catch(()=>{}); await page.waitForTimeout(1200);
  const back=await page.$$eval('tbody tr[data-contract-id]',t=>t.map(r=>+r.dataset.contractId));
  const ids=pages.flat(); const exp=EXP.filter(sc.pred);
  const r={tag:sc.tag,count:await page.getByTestId('contract-count').innerText(),pageSizes:pages.map(x=>x.length),dupes:ids.length-new Set(ids).size,
    page1Last:nm[pages[0].at(-1)],page2First:pages[1]?nm[pages[1][0]]:null,backToP1Same:JSON.stringify(back)===JSON.stringify(pages[0]),
    actual:ids.map(i=>i+':'+nm[i]),expected:exp.map(i=>i+':'+nm[i]),match:JSON.stringify(ids)===JSON.stringify(exp),apis:apis.map(a=>({url:a.url,status:a.status,total:a.body?.total,ids:a.body?.items?.map(x=>x.id)}))};
  out.push(r); console.log(r.tag,r.count,r.pageSizes,'dupes',r.dupes,r.page1Last,'->',r.page2First,'back',r.backToP1Same,'match',r.match);
}
(await import('fs')).writeFileSync(`${E}/round2-results.json`,JSON.stringify(out,null,1)); await browser.close();
