const {chromium}=require('playwright');const X=require('./lib');const {U,api,L,save,snap,newPage,leaks,sleep,wj,waitToday}=X;
const ids=require(X.EV+'r3-ids.json');const D3='2243-06-12',D4='2243-06-13';
async function rows(p){await sleep(1300);return {count:await p.locator('[data-testid="contract-count"]').innerText(),rows:(await p.locator('table[aria-label="合同列表"] tbody tr').allInnerTexts()).map(r=>r.split(/\t|\n/)[0]),url:p.url()};}
(async()=>{const b=await chromium.launch();
L('clock D3 10:00',(await api('PUT','/api/test/clock',{now:D3+'T10:00:00+08:00'})).body);
const extra=[];for(let i=1;i<=12;i++){const r=await api('POST','/api/contracts',{name:'R3-页 '+String(i).padStart(2,'0'),counterparty:'R3-分页单位',owner:'测试',dueDate:'2244-01-'+String(i).padStart(2,'0'),remindDays:1});extra.push(r.body.id);}
L('extra created',extra);
const p=await newPage(b,1440);await p.goto(U+'/contracts.html');await sleep(1500);
const all=await rows(p);L('all',all);await snap(p,'r3-s5-list-all-1440.png');
await p.locator('nav[aria-label="分页"]').getByRole('button',{name:'第 2 页'}).click();const pg2=await rows(p);L('page2',pg2);await snap(p,'r3-s5-page2-1440.png');
await p.getByRole('combobox',{name:'状态'}).selectOption({label:'已过期'});const ov=await rows(p);L('page2 -> filter overdue (back to page 1)',ov);await snap(p,'r3-s5-filter-overdue-1440.png');
await p.getByRole('button',{name:'重置'}).click();await sleep(500);
for(const q of ['王敏','物业','r3-c','  甲方  ','_','%']){await p.getByRole('searchbox').fill(q);L('q='+JSON.stringify(q),await rows(p));if(q==='王敏')await snap(p,'r3-s5-search-1440.png');}
await p.getByRole('searchbox').fill('');await sleep(400);
for(const s of ['未到提醒期','快到期','已过期','已处理']){await p.getByRole('combobox',{name:'状态'}).selectOption({label:s});L('status='+s,await rows(p));}
await p.getByRole('searchbox').fill('王敏');await p.getByRole('combobox',{name:'状态'}).selectOption({label:'已过期'});L('王敏+已过期',await rows(p));await snap(p,'r3-s5-combined-1440.png');
await p.getByRole('button',{name:'重置'}).click();L('reset',await rows(p));
await p.getByRole('searchbox').fill('不存在的关键字XYZ');L('no match',await rows(p));L('no match text',await p.locator('main').innerText());await snap(p,'r3-s5-no-match-1440.png');
await p.getByRole('button',{name:'清除筛选'}).or(p.getByRole('link',{name:'清除筛选'})).click();L('after 清除筛选',await rows(p));
const q=await newPage(b,390);await q.goto(U+'/contracts.html?q=R3-&status=');await sleep(1500);await snap(q,'r3-s5-list-all-390.png');
// API check of search semantics
L('api q=_',(await api('GET','/api/contracts?q=_')).body.items.map(c=>c.name));
L('api bad status',(await api('GET','/api/contracts?status=foo')).body);
// details
for(const [k,tag] of [['F','overdue'],['A','handled'],['P','notdue'],['B','duesoon']]){await p.goto(U+'/contract-detail.html?id='+ids[k]);await sleep(1200);L('detail '+k,{text:await p.locator('main').innerText(),status:await p.getAttribute('[data-status]','data-status'),buttons:await p.$$eval('main button, main a',a=>a.map(e=>e.textContent.trim()))});await snap(p,`r3-s5-detail-${tag}-1440.png`);}
await q.goto(U+'/contract-detail.html?id='+ids.F);await sleep(1200);await snap(q,'r3-s5-detail-overdue-390.png');
// undo A in detail and re-mark
await p.goto(U+'/contract-detail.html?id='+ids.A);await sleep(1200);await p.getByRole('button',{name:'撤销已处理'}).click();await sleep(400);L('detail undo dialog',await p.getByRole('dialog').innerText());await snap(p,'r3-s5-detail-undo-dialog-1440.png');
await p.getByRole('dialog').getByRole('button',{name:'撤销'}).click();await sleep(1200);L('A after undo',(await api('GET','/api/contracts/'+ids.A)).body.statusText);
await p.getByRole('button',{name:'标记已处理'}).click();await sleep(400);await p.getByRole('dialog').getByRole('button',{name:'标记已处理'}).click();await sleep(1200);L('A after remark',(await api('GET','/api/contracts/'+ids.A)).body.statusText);
// non-legal transition: mark not_due P via API
L('mark not_due P via api',(await api('POST',`/api/contracts/${ids.P}/handled`)).body);
// D4: delete all except P
for(const id of extra)await api('DELETE','/api/contracts/'+id);
for(const k of Object.keys(ids)){if(k==='P'||k==='X')continue;L('delete '+k,(await api('DELETE','/api/contracts/'+ids[k])).status);}
L('clock D4 09:00',(await api('PUT','/api/test/clock',{now:D4+'T09:00:00+08:00'})).body);
const w=await waitToday(t=>t.date===D4&&t.run&&!['pending_check','sending'].includes(t.delivery.status));L('D4 auto',{ok:w.ok,ms:w.ms,today:w.today});wj('r3-d4-api-today.json',w.today);
L('D4 messages',(await api('GET','/api/test/runs/'+D4+'/messages')).body);
for(const [pg,wd] of [[p,1440],[q,390]]){await pg.goto(U+'/');await sleep(1500);L('D4 page '+wd,await pg.locator('main').innerText());await snap(pg,`r3-s5-d4-no-reminders-${wd}.png`);}
// cleanup
L('delete P',(await api('DELETE','/api/contracts/'+ids.P)).status);
for(const d of ['2243-06-10','2243-06-11',D3,D4])L('delete run '+d,(await api('DELETE','/api/test/runs/'+d)).status);
L('fault none',(await api('PUT','/api/test/wecom-fault',{mode:'none'})).body);
L('clock reset',(await api('DELETE','/api/test/clock')).status);
L('final today',(await api('GET','/api/today')).body);L('final contracts total',(await api('GET','/api/contracts')).body.total);
L('leaks',leaks);save('r3-s5-log.json');await b.close();console.log('DONE');})().catch(e=>{console.error(e);save('r3-s5-log.json');process.exit(1)});
