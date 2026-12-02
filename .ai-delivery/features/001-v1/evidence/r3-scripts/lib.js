const fs=require('fs');
const U=process.env.AIDH_SERVICE_WEB_URL, T=process.env.AIDH_SECRET_TEST_HOOKS_TOKEN;
const KEY=process.env.AIDH_DEP_WECOM_ROBOT_KEY||'', HOST=(process.env.AIDH_DEP_WECOM_ROBOT_HOST||'').split(':')[0];
const EV='/workspace/agent/repo/.ai-delivery/features/001-v1/evidence/';
const H={'Content-Type':'application/json','X-Test-Hooks-Token':T};
async function api(method,path,body){const r=await fetch(U+path,{method,headers:path.startsWith('/api/test')?H:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const t=await r.text();let j;try{j=JSON.parse(t)}catch{j=t}return {status:r.status,body:j};}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const log=[];function L(step,data){const e={t:new Date().toISOString(),step,data};log.push(e);console.log(JSON.stringify(e).slice(0,700));}
function save(name){fs.writeFileSync(EV+name,JSON.stringify(log,null,2));}
function wj(name,o){fs.writeFileSync(EV+name,JSON.stringify(o,null,2));}
async function waitToday(pred,maxMs=100000){const s=Date.now();let r;while(Date.now()-s<maxMs){r=(await api('GET','/api/today')).body;if(pred(r))return {ok:true,ms:Date.now()-s,today:r};await sleep(2000);}return {ok:false,today:r};}
const leaks=[];
function watch(p){p.on('response',async r=>{try{const t=await r.text();if((KEY&&t.includes(KEY))||(HOST&&t.includes(HOST)))leaks.push(r.url());}catch{}});p.on('pageerror',e=>leaks.push('pageerror:'+e.message));}
async function newPage(browser,w=1440){const ctx=await browser.newContext({viewport:{width:w,height:w>1000?900:844}});const p=await ctx.newPage();watch(p);return p;}
async function snap(p,name){const sw=await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);await p.screenshot({path:EV+name,fullPage:true});L('shot '+name,{scroll:sw});return sw;}
module.exports={U,T,EV,api,sleep,L,log,save,wj,waitToday,leaks,watch,newPage,snap,KEY,HOST};
