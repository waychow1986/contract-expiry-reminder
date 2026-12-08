const U=process.env.AIDH_SERVICE_WEB_URL;
const spec=[['甲','overdue',7],['甲','due_soon',3],['乙','overdue',5],['乙','due_soon',5],['丙','not_due',5],['丁','overdue',20]];
const due={overdue:['2026-12-01',7],due_soon:['2026-12-15',30],not_due:['2027-06-30',7]};
const out=[];
for (const [k,st,n] of spec) for (let i=1;i<=n;i++){
  const [d,r]=due[st];
  const body={name:`VT003-${k}-${st}-${String(i).padStart(2,'0')}`,counterparty:`验证单位${k}`,owner:'测试员',dueDate:d,remindDays:r,confirmDuplicate:true};
  const res=await fetch(U+'/api/contracts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const j=await res.json(); out.push(`${res.status} ${j.id} ${j.name} ${j.status}`);
}
console.log(out.join('\n'));
