const {chromium}=require('playwright');const X=require('./lib');const {U,api,L,save,snap,newPage,leaks,sleep}=X;
(async()=>{const b=await chromium.launch();const p=await newPage(b,1440);
const id=88;
await p.goto(U+'/contracts.html?q=R3-AC1');await sleep(1500);
await p.locator(`tr[data-contract-id="${id}"]`).getByRole('link',{name:'修改'}).click();await sleep(1200);
L('edit form prefill',{url:p.url(),title:await p.locator('h1, h2').first().innerText(),vals:await p.$$eval('#name,#counterparty,#owner,#dueDate,#remindDays',a=>a.map(e=>e.value))});
await snap(p,'r3-s3-edit-form-1440.png');
for(const [s,v] of [['#name','R3-AC2 合同甲（改）'],['#counterparty','R3-对方A2'],['#owner','赵六'],['#dueDate','2027-03-15'],['#remindDays','7']]) await p.locator(s).fill(v);
await sleep(300);await p.getByRole('button',{name:'保存'}).click();await sleep(1500);
L('after save',{url:p.url(),toast:await p.locator('[data-testid="toast"]').innerText().catch(()=>null)});
await p.goto(U+'/contracts.html?q=R3-AC2');await sleep(1500);L('list row after edit',await p.locator('table[aria-label="合同列表"] tbody tr').allInnerTexts());await snap(p,'r3-s3-list-after-edit-1440.png');
await p.goto(U+'/contract-detail.html?id='+id);await sleep(1200);L('detail after edit',(await p.locator('main').innerText()));await snap(p,'r3-s3-detail-after-edit-1440.png');
L('api after edit',(await api('GET','/api/contracts/'+id)).body);
// delete from list: cancel then confirm (contract 90 duplicate 张三)
await p.goto(U+'/contracts.html?q=R3-AC1');await sleep(1500);
const row=p.locator('tr[data-contract-id="90"]');await row.getByRole('button',{name:'删除'}).click();await sleep(500);
const dlg=p.getByRole('dialog');L('delete dialog',await dlg.innerText());await snap(p,'r3-s3-delete-dialog-1440.png');
await dlg.getByRole('button',{name:'取消'}).click();await sleep(800);L('after cancel',{rows:await p.locator('table[aria-label="合同列表"] tbody tr').count(),api:(await api('GET','/api/contracts/90')).status});
await row.getByRole('button',{name:'删除'}).click();await sleep(500);await p.getByRole('dialog').getByRole('button',{name:'删除'}).click();await sleep(1500);
L('after confirm delete',{toast:await p.locator('[data-testid="toast"]').innerText().catch(()=>null),rows:await p.locator('table[aria-label="合同列表"] tbody tr').allInnerTexts(),count:await p.locator('[data-testid="contract-count"]').innerText(),api:(await api('GET','/api/contracts/90')).body});
await p.reload();await sleep(1500);L('after reload',await p.locator('table[aria-label="合同列表"] tbody tr').allInnerTexts());await snap(p,'r3-s3-list-after-delete-1440.png');
// delete from detail page (id 88)
await p.goto(U+'/contract-detail.html?id='+id);await sleep(1200);await p.getByRole('button',{name:'删除'}).click();await sleep(500);
L('detail delete dialog',await p.getByRole('dialog').innerText());await snap(p,'r3-s3-detail-delete-dialog-1440.png');
await p.getByRole('dialog').getByRole('button',{name:'删除'}).click();await sleep(1500);L('after detail delete',{url:p.url(),api:(await api('GET','/api/contracts/'+id)).status});
await p.goto(U+'/contract-detail.html?id='+id);await sleep(1200);L('deleted detail',await p.locator('main').innerText());await snap(p,'r3-s3-deleted-detail-1440.png');
L('leaks',leaks);save('r3-s3-ac2-log.json');await b.close();})().catch(e=>{console.error(e);save('r3-s3-ac2-log.json');process.exit(1)});
