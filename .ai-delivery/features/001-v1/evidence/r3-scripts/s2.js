const {chromium}=require('playwright');const X=require('./lib');const {U,api,L,save,snap,newPage,leaks,sleep,wj}=X;
async function fill(p,v){const f=[['#name',v[0]],['#counterparty',v[1]],['#owner',v[2]],['#dueDate',v[3]],['#remindDays',String(v[4])]];for(const [l,x] of f){await p.locator(l).fill(x);}await sleep(400);}
async function state(p){return {alerts:await p.getByRole('alert').allInnerTexts(),invalid:await p.$$eval('[aria-invalid="true"]',a=>a.map(e=>e.id||e.name)),preview:(await p.locator('[aria-label="提醒预览"]').isVisible())?await p.locator('[aria-label="提醒预览"]').innerText():null,url:p.url()};}
(async()=>{const b=await chromium.launch();const p=await newPage(b,1440);
const before=(await api('GET','/api/contracts')).body.total;L('total before',before);
await p.goto(U+'/contract-form.html');await sleep(1000);await snap(p,'r3-s2-form-blank-1440.png');
await p.getByRole('button',{name:'保存'}).click();await sleep(800);L('all missing',await state(p));await snap(p,'r3-s2-form-all-missing-1440.png');
await fill(p,['   ','R3-对方A','','2027-01-10','30']);await p.getByRole('button',{name:'保存'}).click();await sleep(800);L('name spaces+owner missing',await state(p));await snap(p,'r3-s2-form-name-owner-missing-1440.png');
await fill(p,['R3-AC1 合同甲','R3-对方A','王敏','','30']);await p.getByRole('button',{name:'保存'}).click();await sleep(800);L('date missing',await state(p));
await fill(p,['R3-AC1 合同甲','R3-对方A','王敏','2027-01-10','']);await p.getByRole('button',{name:'保存'}).click();await sleep(800);L('days missing',await state(p));await snap(p,'r3-s2-form-days-missing-1440.png');
for(const d of ['-1','366','1.5']){await p.locator('#remindDays').fill(d);await p.getByRole('button',{name:'保存'}).click();await sleep(800);L('days '+d,await state(p));}
await snap(p,'r3-s2-form-days-invalid-1440.png');
// overlength (fix under test)
const n101='长'.repeat(101), c101='单'.repeat(101), o21='人'.repeat(21);
await fill(p,[n101,c101,o21,'2027-01-10','30']);
const vals={name:(await p.locator('#name').inputValue()).length,cp:(await p.locator('#counterparty').inputValue()).length,owner:(await p.locator('#owner').inputValue()).length};
L('overlength typed (before save)',{inputLengths:vals,...await state(p),fieldHints:(await p.locator('form').innerText()).match(/[^\n]*最多[^\n]*/g)});
await snap(p,'r3-s2-form-too-long-typed-1440.png');
await p.getByRole('button',{name:'保存'}).click();await sleep(1200);L('overlength after save click',await state(p));
await snap(p,'r3-s2-form-too-long-save-1440.png');
L('total after overlength',(await api('GET','/api/contracts')).body.total);
// boundary 100/100/20 should save
await fill(p,['R3-'+'界'.repeat(97),'R3-'+'位'.repeat(97),'人'.repeat(20),'2027-01-10','365']);await p.getByRole('button',{name:'保存'}).click();await sleep(1500);L('boundary 100/100/20/365',await state(p));
// valid with spaces
await p.goto(U+'/contract-form.html');await sleep(800);
await fill(p,['  R3-AC1 合同甲  ','R3-对方A 有限公司','王敏','2027-01-10','30']);L('preview valid',await state(p));await snap(p,'r3-s2-form-filled-preview-1440.png');
await p.getByRole('button',{name:'保存'}).click();await sleep(1500);L('saved',{url:p.url(),toast:await p.locator('[data-testid="toast"]').innerText().catch(()=>null)});
await p.getByRole('searchbox').fill('R3-AC1');await sleep(1200);
L('list row',await p.locator('table[aria-label="合同列表"] tbody tr').allInnerTexts());await snap(p,'r3-s2-list-after-register-1440.png');
// past date
await p.goto(U+'/contract-form.html');await sleep(800);
await fill(p,['R3-AC1 过期合同','R3-对方B','李雷','2026-11-20','0']);L('past date',await state(p),);L('past form text',(await p.locator('form').innerText()).match(/[^\n]*早于今天[^\n]*/g));await snap(p,'r3-s2-form-past-date-1440.png');
await p.getByRole('button',{name:'保存'}).click();await sleep(1500);L('past saved',{url:p.url()});
// duplicate
await p.goto(U+'/contract-form.html');await sleep(800);
await fill(p,['R3-AC1 合同甲','R3-对方A 有限公司','张三','2027-02-01','10']);await p.getByRole('button',{name:'保存'}).click();await sleep(1000);L('dup 1st',await state(p));await snap(p,'r3-s2-form-duplicate-1440.png');
await p.getByRole('button',{name:'保存'}).click();await sleep(1500);L('dup 2nd',{url:p.url()});
// 390 form missing
const q=await newPage(b,390);await q.goto(U+'/contract-form.html');await sleep(800);await q.getByRole('button',{name:'保存'}).click();await sleep(800);L('390 missing',await state(q));await snap(q,'r3-s2-form-missing-390.png');
await q.locator('#name').fill(n101);await sleep(400);await snap(q,'r3-s2-form-too-long-390.png');
// list final
await p.goto(U+'/contracts.html?q=R3-');await sleep(1500);L('list final',await p.locator('table[aria-label="合同列表"] tbody tr').allInnerTexts());await snap(p,'r3-s2-list-final-1440.png');
const all=(await api('GET','/api/contracts?q=R3-')).body;L('api list',all.items.map(c=>({id:c.id,name:c.name,counterparty:c.counterparty,owner:c.owner,dueDate:c.dueDate,remindDays:c.remindDays,statusText:c.statusText,remindStartDate:c.remindStartDate})));
// API validation
const bad=[['name101',{name:n101,counterparty:'x',owner:'y',dueDate:'2027-01-01',remindDays:1}],['cp101',{name:'R3-x',counterparty:c101,owner:'y',dueDate:'2027-01-01',remindDays:1}],['owner21',{name:'R3-x',counterparty:'x',owner:o21,dueDate:'2027-01-01',remindDays:1}],['days366',{name:'R3-x',counterparty:'x',owner:'y',dueDate:'2027-01-01',remindDays:366}],['days-1',{name:'R3-x',counterparty:'x',owner:'y',dueDate:'2027-01-01',remindDays:-1}],['days1.5',{name:'R3-x',counterparty:'x',owner:'y',dueDate:'2027-01-01',remindDays:1.5}],['date0230',{name:'R3-x',counterparty:'x',owner:'y',dueDate:'2027-02-30',remindDays:1}],['allEmpty',{name:' ',counterparty:'',owner:'',dueDate:'',remindDays:''}]];
const res=[];for(const [k,bd] of bad){const r=await api('POST','/api/contracts',bd);res.push({case:k,status:r.status,body:r.body});}L('api validation',res);
L('leaks',leaks);save('r3-s2-ac1-log.json');await b.close();})().catch(e=>{console.error(e);save('r3-s2-ac1-log.json');process.exit(1)});
