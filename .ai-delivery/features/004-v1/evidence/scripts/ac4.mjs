import { chromium } from '/usr/lib/node_modules/playwright/index.mjs';
const B=process.env.AIDH_SERVICE_WEB_URL, E=process.argv[2];
const seed=JSON.parse((await import('fs')).readFileSync('seed-out.json'));
const byId=Object.fromEntries(seed.map(s=>[s.id,s]));
const EXP=[331,332,339,338,337,340,343,334,341,333,336,335,342,346,345,344,347,353,352,351,350,349,348,355,356,354];
const stat={...Object.fromEntries(seed.map(s=>[s.id,s.st])),341:'handled'};
const scen=[
 {tag:'ac4-q-anhui',q:'安徽',st:'',pred:id=>byId[id].name.includes('安徽')},
 {tag:'ac4-q-contract',q:'CONTRACT',st:'',pred:id=>byId[id].name.toLowerCase().includes('contract')},
 {tag:'ac4-q-hetong',q:'合同',st:'',pred:id=>byId[id].name.includes('合同')},
 {tag:'ac4-st-duesoon',q:'',st:'due_soon',pred:id=>stat[id]==='due_soon'},
 {tag:'ac4-st-notdue',q:'',st:'not_due',pred:id=>stat[id]==='not_due'},
 {tag:'ac4-q-hetong-notdue',q:'合同',st:'not_due',pred:id=>stat[id]==='not_due'&&byId[id].name.includes('合同')},
 {tag:'ac4-q-anhui-handled',q:'安徽',st:'handled',pred:id=>stat[id]==='handled'&&byId[id].name.includes('安徽')},
 {tag:'ac4-q-ceshi-duesoon',q:'测试员',st:'due_soon',pred:id=>stat[id]==='due_soon'},
];
const browser=await chromium.launch(); const out=[];
for(const s of scen){
  const ctx=await browser.newContext({viewport:{width:1440,height:900}}); const page=await ctx.newPage(); const apis=[];
  page.on('response',async r=>{ if(r.url().includes('/api/contracts?')) apis.push({url:decodeURIComponent(r.url().replace(B,'')),status:r.status(),body:await r.json().catch(()=>null)}); });
  await page.goto(B+'/contracts.html'); await page.waitForSelector('tbody tr[data-contract-id]');
  if(s.q){ await page.getByRole('searchbox',{name:'搜索合同名称、对方单位或负责人'}).fill(s.q); await page.waitForTimeout(1500); }
  if(s.st){ await page.getByRole('combobox',{name:'状态'}).selectOption(s.st); await page.waitForTimeout(1500); }
  const ids=[]; let p=1;
  while(true){
    const rows=await page.$$eval('tbody tr[data-contract-id]',t=>t.map(r=>+r.dataset.contractId));
    ids.push(...rows); await page.screenshot({path:`${E}/${s.tag}-p${p}.png`,fullPage:true});
    const n=page.getByRole('navigation',{name:'分页'}).getByRole('button',{name:'下一页'});
    if(await n.count() && await n.isEnabled()){ await n.click(); await page.waitForTimeout(1200); p++; } else break;
  }
  const count=await page.getByTestId('contract-count').innerText();
  const exp=EXP.filter(s.pred);
  const r={tag:s.tag,q:s.q,status:s.st,count,pages:p,actual:ids.map(i=>i+':'+byId[i].name),expected:exp.map(i=>i+':'+byId[i].name),match:JSON.stringify(ids)===JSON.stringify(exp),apis:apis.map(a=>({url:a.url,status:a.status,total:a.body?.total,ids:a.body?.items?.map(x=>x.id)}))};
  out.push(r); console.log(r.tag,r.count,'pages',p,'match',r.match); await ctx.close();
}
(await import('fs')).writeFileSync(`${E}/ac4-results.json`,JSON.stringify(out,null,1));
await browser.close();
