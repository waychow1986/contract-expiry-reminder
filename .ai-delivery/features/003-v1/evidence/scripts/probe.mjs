import {chromium,U,E,state,settle} from './lib.mjs';
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1440,height:900}});
await p.goto(U+'/contracts.html'); await settle(p);
console.log(JSON.stringify(await state(p),null,1));
console.log(await p.evaluate(()=>[...document.querySelectorAll('#table button, #table a')].slice(0,12).map(e=>e.tagName+'|'+e.className+'|'+e.textContent+'|'+(e.getAttribute('data-testid')||'')).join('\n')));
console.log(await p.evaluate(()=>document.querySelector('#table').lastElementChild.outerHTML));
await b.close();
