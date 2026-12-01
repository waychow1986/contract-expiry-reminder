const {chromium}=require('playwright');const X=require('./lib');const {U,api,L,save,snap,newPage,leaks,sleep}=X;
(async()=>{const b=await chromium.launch();
for(const w of [1440,390]){
 const p=await newPage(b,w);
 await p.goto(U+'/');await p.waitForSelector('[data-send-status]');await sleep(1200);
 L('today '+w,{status:await p.getAttribute('[data-send-status]','data-send-status'),text:(await p.locator('main').innerText()).slice(0,800),nav:await p.locator('nav a[aria-current="page"]').allInnerTexts()});
 await snap(p,`r3-s1-today-empty-${w}.png`);
 await p.goto(U+'/contracts.html');await sleep(1500);
 L('contracts '+w,{text:(await p.locator('main').innerText()).slice(0,600),nav:await p.locator('nav a[aria-current="page"]').allInnerTexts()});
 await snap(p,`r3-s1-contracts-empty-${w}.png`);
 await p.context().close();}
// AC11 no login: raw requests without any credential
const out=[];
for(const path of ['/','/contracts.html','/contract-form.html','/api/contracts','/api/today','/api/clock']){const r=await fetch(U+path);out.push({path,status:r.status,wwwAuth:r.headers.get('www-authenticate'),setCookie:r.headers.get('set-cookie')});}
L('no-login GETs',out);
L('leaks',leaks);save('r3-s1-log.json');await b.close();})().catch(e=>{console.error(e);save('r3-s1-log.json');process.exit(1)});
