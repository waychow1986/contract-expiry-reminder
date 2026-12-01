const {chromium}=require('playwright');const X=require('./lib');const {U,api,L,save,snap,newPage,leaks,sleep,wj,waitToday}=X;
const D=['2243-06-10','2243-06-11','2243-06-12','2243-06-13'];
let b;
async function todayShot(tag){const out={};for(const w of [1440,390]){const p=await newPage(b,w);await p.goto(U+'/');await p.waitForSelector('[data-send-status]');await sleep(1500);
 out[w]={status:await p.getAttribute('[data-send-status]','data-send-status'),banner:await p.locator('[aria-label="发送状态"]').innerText(),stats:await p.$$eval('[data-stat]',a=>a.map(e=>e.getAttribute('data-stat')+'='+e.innerText.replace(/\n/g,' '))),rows:await p.locator('table[aria-label="今日提醒清单"] tbody tr').allInnerTexts().catch(()=>[]),head:(await p.locator('main').innerText()).slice(0,300)};
 out[w].scroll=await snap(p,`r3-${tag}-${w}.png`);await p.context().close();}
 L('today page '+tag,out);return out;}
async function msgs(d,file){const m=(await api('GET',`/api/test/runs/${d}/messages`)).body;L('messages '+d,m);if(file)wj(file,m);return m;}
async function restart(tag){L('exit '+tag,(await api('POST','/api/test/exit')).status);const s=Date.now();let down=0;while(Date.now()-s<240000){let c;try{c=(await fetch(U+'/healthz')).status}catch{c='err'}if(c!==200)down++;else if(down>0)break;await sleep(200);}L('restart observed '+tag,{nonOkProbes:down,ms:Date.now()-s});}
(async()=>{b=await chromium.launch();
L('fault none',(await api('PUT','/api/test/wecom-fault',{mode:'none'})).body);
L('clock D1 08:59',(await api('PUT','/api/test/clock',{now:D[0]+'T08:59:00+08:00'})).body);
L('clean runs',[(await api('DELETE','/api/test/runs/'+D[0])).status,(await api('DELETE','/api/test/runs/'+D[1])).status,(await api('DELETE','/api/test/runs/'+D[2])).status,(await api('DELETE','/api/test/runs/'+D[3])).status]);
const defs={A:['R3-A 合同','R3-甲方','王敏','2243-06-15',5],B:['R3-B 合同','R3-乙方','李雷','2243-06-16',5],C:['R3-C 合同','R3-物业公司','韩梅','2243-06-10',3],E:['R3-E 合同','R3-丙方','王敏','2243-06-09',0],F:['R3-F 合同','R3-丁方','钱七','2243-05-11',10],G:['R3-G 合同','R3-戊方','孙八','2243-06-11',0],H:['R3-H 合同','R3-己方','赵六','2243-06-08',1],P:['R3-P 合同','R3-庚方','周九','2243-05-31',0],R:['R3-R 合同','R3-辛方','吴十','2243-07-30',1],K:['R3-K 合同','R3-壬方','王敏','2243-06-13',5],X:['R3-X 合同','R3-癸方','郑一','2243-06-12',10],S:['R3-S <b>粗</b>*星*_下_','R3-&amp;单位 [链接]','冯二','2243-06-20',30]};
const ids={};for(const k in defs){const d=defs[k];const r=await api('POST','/api/contracts',{name:d[0],counterparty:d[1],owner:d[2],dueDate:d[3],remindDays:d[4]});ids[k]=r.body.id;L('create '+k,{status:r.status,id:r.body.id,statusText:r.body.statusText});}
wj('r3-ids.json',ids);
for(const k of ['H','P'])L('mark '+k,(await api('POST',`/api/contracts/${ids[k]}/handled`)).body.statusText);
// delete X on detail page (UI)
{const p=await newPage(b,1440);await p.goto(U+'/contract-detail.html?id='+ids.X);await sleep(1200);L('X before delete',(await api('GET','/api/contracts/'+ids.X)).body.statusText);await p.getByRole('button',{name:'删除'}).click();await sleep(400);await p.getByRole('dialog').getByRole('button',{name:'删除'}).click();await sleep(1200);L('X deleted',(await api('GET','/api/contracts/'+ids.X)).status);await p.context().close();}
L('tick 08:59',(await api('POST','/api/test/scheduler/tick')).body);
await todayShot('d1-0859');
L('clock D1 09:00',(await api('PUT','/api/test/clock',{now:D[0]+'T09:00:00+08:00'})).body);
let w=await waitToday(t=>t.run&&!['pending_check','sending'].includes(t.delivery.status));L('D1 auto (no manual tick)',{ok:w.ok,waitedMs:w.ms});wj('r3-d1-api-today.json',w.today);
await msgs(D[0],'r3-d1-messages.json');
await todayShot('d1-sent');
// AC8 rerun + restart
L('D1 manual tick',(await api('POST','/api/test/scheduler/tick')).body.delivery);
await restart('D1');await sleep(35000);
L('D1 tick after restart',(await api('POST','/api/test/scheduler/tick')).body.delivery);
await msgs(D[0],'r3-d1-messages-after-rerun-restart.json');
// AC6 mark K on today page UI, undo, remark
{const p=await newPage(b,1440);await p.goto(U+'/');await sleep(1500);const row=p.locator(`tr[data-contract-id="${ids.K}"]`);
 await row.getByRole('button',{name:'标记已处理'}).click();await sleep(400);L('mark dialog',await p.getByRole('dialog').innerText());await snap(p,'r3-d1-mark-dialog-1440.png');
 await p.getByRole('dialog').getByRole('button',{name:'标记已处理'}).click();await sleep(1500);L('after mark row',{row:await row.innerText(),api:(await api('GET','/api/contracts/'+ids.K)).body.status});await snap(p,'r3-d1-after-mark-1440.png');
 await row.getByRole('button',{name:'撤销'}).click();await sleep(400);L('undo dialog',await p.getByRole('dialog').innerText());await snap(p,'r3-d1-undo-dialog-1440.png');
 await p.getByRole('dialog').getByRole('button',{name:'撤销'}).click();await sleep(1500);L('after undo row',{row:await row.innerText(),api:(await api('GET','/api/contracts/'+ids.K)).body.statusText});
 await row.getByRole('button',{name:'标记已处理'}).click();await sleep(400);await p.getByRole('dialog').getByRole('button',{name:'标记已处理'}).click();await sleep(1500);L('remark',(await api('GET','/api/contracts/'+ids.K)).body.status);
 // AC7 edits via form UI
 for(const [k,nd] of [['H','2243-06-11'],['P','2243-09-20'],['R','2243-06-05']]){await p.goto(U+'/contract-form.html?id='+ids[k]);await sleep(1200);const hint=(await p.locator('form').innerText()).match(/[^\n]*已处理[^\n]*/g);await p.locator('#dueDate').fill(nd);await sleep(500);if(k==='H')await snap(p,'r3-d1-edit-handled-H-1440.png');await p.getByRole('button',{name:'保存'}).click();await sleep(1500);const c=(await api('GET','/api/contracts/'+ids[k])).body;L('edit '+k,{hint,newDue:c.dueDate,handled:c.handled,statusText:c.statusText});}
 await p.context().close();}
const t1=(await api('GET','/api/today')).body;L('D1 list after edits (should be unchanged)',t1.run.items.map(i=>[i.name,i.statusText,i.handledNow]));wj('r3-d1-api-today-end.json',t1);
await todayShot('d1-end');
// D2
L('clock D2 09:00',(await api('PUT','/api/test/clock',{now:D[1]+'T09:00:00+08:00'})).body);
w=await waitToday(t=>t.date===D[1]&&t.run&&!['pending_check','sending'].includes(t.delivery.status));L('D2 auto',{ok:w.ok,waitedMs:w.ms});wj('r3-d2-api-today.json',w.today);
await msgs(D[1],'r3-d2-messages.json');await todayShot('d2-sent');
L('D2 manual tick',(await api('POST','/api/test/scheduler/tick')).body.delivery);await msgs(D[1],'r3-d2-messages-after-tick.json');
// D3 failure
L('clock D3 08:59',(await api('PUT','/api/test/clock',{now:D[2]+'T08:59:00+08:00'})).body);
L('fault unreachable',(await api('PUT','/api/test/wecom-fault',{mode:'unreachable'})).body);
L('clock D3 09:00',(await api('PUT','/api/test/clock',{now:D[2]+'T09:00:00+08:00'})).body);
w=await waitToday(t=>t.date===D[2]&&t.run&&!['pending_check','sending'].includes(t.delivery.status));L('D3 auto',{ok:w.ok,waitedMs:w.ms});wj('r3-d3-api-today-failed.json',w.today);
await todayShot('d3-failed');
// mark A on contract list UI during failure
{const p=await newPage(b,1440);await p.goto(U+'/contracts.html?q=R3-A');await sleep(1500);await p.locator(`tr[data-contract-id="${ids.A}"]`).getByRole('button',{name:'标记已处理'}).click();await sleep(400);await p.getByRole('dialog').getByRole('button',{name:'标记已处理'}).click();await sleep(1500);L('A marked in list',(await api('GET','/api/contracts/'+ids.A)).body.status);await p.context().close();}
L('clock D3 09:05',(await api('PUT','/api/test/clock',{now:D[2]+'T09:05:00+08:00'})).body);await sleep(40000);
L('D3 09:05 after 40s',(await api('GET','/api/today')).body.delivery);
L('fault none',(await api('PUT','/api/test/wecom-fault',{mode:'none'})).body);
L('clock D3 09:10:05',(await api('PUT','/api/test/clock',{now:D[2]+'T09:10:05+08:00'})).body);
w=await waitToday(t=>t.delivery.status!=='retrying');L('D3 auto retry',{ok:w.ok,waitedMs:w.ms,delivery:w.today.delivery});wj('r3-d3-api-today-recovered.json',w.today);
await msgs(D[2],'r3-d3-messages.json');await todayShot('d3-recovered');
await restart('D3');await sleep(35000);L('D3 tick after restart',(await api('POST','/api/test/scheduler/tick')).body.delivery);await msgs(D[2],'r3-d3-messages-after-restart.json');
L('leaks',leaks);save('r3-s4-log.json');await b.close();console.log('DONE');})().catch(e=>{console.error(e);save('r3-s4-log.json');process.exit(1)});
