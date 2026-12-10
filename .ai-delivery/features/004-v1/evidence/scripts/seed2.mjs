const B=process.env.AIDH_SERVICE_WEB_URL; const out=[];
for (const [i,name] of ['Zeta合同','白家合同','6号合同','安家合同'].entries()){
 const r=await fetch(B+'/api/contracts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,counterparty:'测试对方单位X'+i,owner:'测试员',dueDate:'2027-01-15',remindDays:0})});
 const j=await r.json(); out.push({status:r.status,id:j.id,name:j.name,dueDate:j.dueDate,st:j.status});}
console.log(JSON.stringify(out));
