const U=process.env.AIDH_SERVICE_WEB_URL; const out=[];
for(;;){ const j=await (await fetch(U+'/api/contracts?q=VT003-')).json(); if(!j.items.length) break;
 for(const c of j.items){ const r=await fetch(U+'/api/contracts/'+c.id,{method:'DELETE'}); out.push(`${r.status} ${c.id} ${c.name}`);} }
out.push('after: '+JSON.stringify((await (await fetch(U+'/api/contracts')).json())));
console.log(out.join('\n'));
