const B = process.env.AIDH_SERVICE_WEB_URL;
const rows = [
 ['已过期合同甲','2026-11-01',30],
 ['丙合同','2026-12-12',30],
 ['北京采购合同','2026-12-20',30],
 ['安徽服务合同','2026-12-20',5],
 ['contract B','2026-12-20',30],
 ['Contract a','2026-12-20',5],
 ['A合同','2026-12-20',30],
 ['2号合同','2026-12-20',5],
 ['-合同','2026-12-20',30],
 ['Ａ合同','2026-12-20',5],
 ['安徽服务合同','2026-12-20',30],
 ['重庆合同','2026-12-20',30],
 ['阿里合同','2026-12-20',5],
 ['物流合同','2027-01-01',0],
 ['采购合同','2027-01-01',0],
 ['Beta合同','2027-01-01',0],
 ['租赁合同','2027-01-01',0],
 ['钟表合同','2027-01-15',0],
 ['张家合同','2027-01-15',0],
 ['王府合同','2027-01-15',0],
 ['李家合同','2027-01-15',0],
 ['何家合同','2027-01-15',0],
 ['高家合同','2027-01-15',0],
 ['后续合同一','2028-06-01',0],
 ['后续合同二','2028-06-01',0],
 ['后续合同三','2028-06-01',0],
];
const out=[];
for (const [i,[name,dueDate,remindDays]] of rows.entries()) {
  const r = await fetch(B+'/api/contracts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,counterparty:'测试对方单位'+i,owner:'测试员',dueDate,remindDays,confirmDuplicate:true})});
  const j = await r.json(); out.push({seq:i+1,status:r.status,id:j.id,name:j.name,dueDate:j.dueDate,st:j.status});
}
console.log(JSON.stringify(out,null,1));
