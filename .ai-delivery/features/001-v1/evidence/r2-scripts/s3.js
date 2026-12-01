const {api,L,save,wj,sleep}=require('./lib');
(async()=>{
 const D='2242-05-15';
 await sleep(35000);
 L('tick',(await api('POST','/api/test/scheduler/tick')).body.delivery);
 const m=(await api('GET',`/api/test/runs/${D}/messages`)).body.messages;
 L('2242-05-15 after long restart',m.map(x=>({id:x.id,attemptNo:x.attemptNo,status:x.status,wecomErrcode:x.wecomErrcode,contractIds:x.contractIds})));
 const ids=require('/workspace/agent/repo/.ai-delivery/features/001-v1/evidence/r2-ids.json');
 for(const k in ids) L('delete '+k,(await api('DELETE','/api/contracts/'+ids[k])).status);
 for(const d of ['2242-05-10','2242-05-11','2242-05-12','2242-05-13','2242-05-14','2242-05-15']) L('delete run '+d,(await api('DELETE','/api/test/runs/'+d)).status);
 L('fault none',(await api('PUT','/api/test/wecom-fault',{mode:'none'})).body);
 L('clock delete',(await api('DELETE','/api/test/clock')).status);
 L('clock',(await api('GET','/api/clock')).body);
 L('contracts',(await api('GET','/api/contracts')).body.total);
 L('today',(await api('GET','/api/today')).body);
 save('r2-cleanup-log.json');
})();
