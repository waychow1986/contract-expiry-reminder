const {U,api,sleep,L,save,wj,waitToday}=require('./lib');
const days=['2242-05-12','2242-05-13','2242-05-14','2242-05-15','2242-05-16','2242-05-17'];
const delays=[40,80,120,180,260,350];
async function waitRestart(){let s=Date.now(),down=0;while(Date.now()-s<120000){let c;try{c=(await fetch(U+'/healthz')).status}catch{c='err'}if(c!==200)down++;else if(down>0)break;await sleep(200);}return {down,ms:Date.now()-s};}
(async()=>{
 for(let i=0;i<days.length;i++){
  const D=days[i],d=delays[i];
  L('clock '+D,(await api('PUT','/api/test/clock',{now:D+'T09:00:00+08:00'})).body);
  const tp=api('POST','/api/test/scheduler/tick').then(r=>({status:r.status,delivery:r.body&&r.body.delivery})).catch(e=>({err:String(e)}));
  await sleep(d);
  const ex=await api('POST','/api/test/exit');
  const tr=await tp;
  L('race '+D,{delayMs:d,exit:ex.status,tick:tr});
  const rs=await waitRestart(); L('restart',rs);
  const right=(await api('GET','/api/today')).body; L('today right after restart',{run:!!right.run,delivery:right.delivery});
  const msgs0=(await api('GET',`/api/test/runs/${D}/messages`)).body.messages;
  L('messages right after restart',msgs0.map(m=>({id:m.id,attemptNo:m.attemptNo,status:m.status,errorCode:m.errorCode,wecomErrcode:m.wecomErrcode,contractIds:m.contractIds})));
  await sleep(40000);
  L('tick',(await api('POST','/api/test/scheduler/tick')).body.delivery);
  const t=(await api('GET','/api/today')).body;
  const msgs=(await api('GET',`/api/test/runs/${D}/messages`)).body.messages;
  L('after 40s+tick '+D,{delivery:t.delivery,runItems:t.run&&t.run.items.map(x=>x.contractId),messages:msgs.map(m=>({id:m.id,attemptNo:m.attemptNo,status:m.status,errorCode:m.errorCode,wecomErrcode:m.wecomErrcode,contractIds:m.contractIds}))});
  if(msgs0.some(m=>m.status==='uncertain'||m.status==='sending')){wj('r2-interrupt-today.json',t);wj('r2-interrupt-messages.json',{date:D,messages:msgs});L('HIT',D);break;}
 }
 save('r2-s2-interrupt-log.json');
})().catch(e=>{console.error(e);save('r2-s2-interrupt-log.json');process.exit(1)});
