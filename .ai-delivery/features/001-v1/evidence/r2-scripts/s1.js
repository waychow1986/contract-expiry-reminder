const {chromium}=require('playwright');
const {U,api,sleep,L,save,wj,waitToday}=require('./lib');
const KEY=process.env.AIDH_DEP_WECOM_ROBOT_KEY, HOST=(process.env.AIDH_DEP_WECOM_ROBOT_HOST||'').split(':')[0];
const D1='2242-05-10', D2='2242-05-11';
let browser, leaks=[];
async function shot(name){
  for (const w of [[1440,900],[390,844]]){
    const ctx=await browser.newContext({viewport:{width:w[0],height:w[1]}});
    const p=await ctx.newPage();
    p.on('response',async r=>{try{const t=await r.text();if((KEY&&t.includes(KEY))||(HOST&&t.includes(HOST)))leaks.push(r.url());}catch{}});
    await p.goto(U+'/');await p.waitForSelector('[data-send-status]');await sleep(1500);
    const st=await p.getAttribute('[data-send-status]','data-send-status');
    const banner=await p.locator('[aria-label="发送状态"]').innerText();
    const rows=await p.locator('table[aria-label="今日提醒清单"] tbody tr').allInnerTexts().catch(()=>[]);
    const sw=await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);
    await p.screenshot({path:require('./lib').EV+`r2-${name}-${w[0]}.png`,fullPage:true});
    L('page '+name+' '+w[0],{dataSendStatus:st,banner,rows,scroll:sw});
    await ctx.close();
  }
}
(async()=>{
  browser=await chromium.launch();
  L('clock',(await api('PUT','/api/test/clock',{now:D1+'T08:59:00+08:00'})).body);
  L('fault none',(await api('PUT','/api/test/wecom-fault',{mode:'none'})).body);
  const defs=[['R2-A 合同','R2-甲方','王敏','2242-05-12',5],['R2-F 合同','R2-乙方','李雷','2242-04-30',0],['R2-B 合同','R2-丙方','韩梅','2242-05-16',5],['R2-C 合同','R2-丁方','王敏','2242-05-10',0],['R2-H 合同','R2-戊方','赵六','2242-05-01',0],['R2-K 合同','R2-己方','钱七','2242-05-13',3]];
  const ids={};
  for(const d of defs){const r=await api('POST','/api/contracts',{name:d[0],counterparty:d[1],owner:d[2],dueDate:d[3],remindDays:d[4]});ids[d[0][3]]=r.body.id;L('create '+d[0],{status:r.status,id:r.body.id,statusText:r.body.statusText});}
  L('mark H',{status:(await api('POST',`/api/contracts/${ids.H}/handled`)).status});
  L('fault unreachable',(await api('PUT','/api/test/wecom-fault',{mode:'unreachable'})).body);
  L('today 08:59',(await api('GET','/api/today')).body.delivery);
  L('clock 09:00',(await api('PUT','/api/test/clock',{now:D1+'T09:00:00+08:00'})).body);
  let w=await waitToday(t=>t.run&&!['pending_check','sending'].includes(t.delivery.status));
  L('auto after 09:00 (no manual tick)',{waitedMs:w.ms,run:w.today.run,delivery:w.today.delivery});
  wj('r2-d1-api-today-failed.json',w.today);
  await shot('d1-failed');
  L('mark C during failure',{status:(await api('POST',`/api/contracts/${ids.C}/handled`)).status});
  L('clock 09:05',(await api('PUT','/api/test/clock',{now:D1+'T09:05:00+08:00'})).body);
  await sleep(40000);
  L('today 09:05 after 40s',(await api('GET','/api/today')).body.delivery);
  L('fault none',(await api('PUT','/api/test/wecom-fault',{mode:'none'})).body);
  L('clock 09:10:05',(await api('PUT','/api/test/clock',{now:D1+'T09:10:05+08:00'})).body);
  w=await waitToday(t=>t.delivery.status!=='retrying');
  L('auto retry',{waitedMs:w.ms,delivery:w.today.delivery});
  wj('r2-d1-api-today-recovered.json',w.today);
  let m=(await api('GET',`/api/test/runs/${D1}/messages`)).body; L('messages after retry',m); wj('r2-d1-messages-after-retry.json',m);
  await shot('d1-recovered');
  L('manual tick',(await api('POST','/api/test/scheduler/tick')).body.delivery);
  L('exit',(await api('POST','/api/test/exit')).status);
  let s=Date.now(),down=0;while(Date.now()-s<120000){let c;try{c=(await fetch(U+'/healthz')).status}catch{c='err'}if(c!==200)down++;else if(down>0)break;await sleep(200);}
  L('restart observed',{nonOkProbes:down,ms:Date.now()-s});
  await sleep(40000);
  L('tick after restart',(await api('POST','/api/test/scheduler/tick')).body.delivery);
  m=(await api('GET',`/api/test/runs/${D1}/messages`)).body; L('messages after rerun+restart',m); wj('r2-d1-messages-after-restart.json',m);
  await shot('d1-after-restart');
  // D2
  L('mark A at D1',{status:(await api('POST',`/api/contracts/${ids.A}/handled`)).status});
  L('clock D2 09:00',(await api('PUT','/api/test/clock',{now:D2+'T09:00:00+08:00'})).body);
  w=await waitToday(t=>t.run&&!['pending_check','sending'].includes(t.delivery.status));
  L('D2 auto',{waitedMs:w.ms,run:w.today.run,delivery:w.today.delivery}); wj('r2-d2-api-today.json',w.today);
  m=(await api('GET',`/api/test/runs/${D2}/messages`)).body; L('D2 messages',m); wj('r2-d2-messages.json',m);
  await shot('d2-sent');
  L('leaks',leaks);
  wj('r2-ids.json',ids);
  save('r2-s1-d1-d2-log.json');
  await browser.close();
})().catch(e=>{console.error(e);save('r2-s1-d1-d2-log.json');process.exit(1)});
