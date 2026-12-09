import {chromium,U,E,state,settle} from './lib.mjs';
import fs from 'fs';
const log=[]; const b=await chromium.launch();
const api=async q=>(await (await fetch(U+'/api/contracts?'+q)).json()).total;
const W=+process.argv[2]; const t='-'+W;
const ctx=await b.newContext({viewport:{width:W,height:W===390?844:900}}); const p=await ctx.newPage();
async function snap(name,step){ await p.screenshot({path:`${E}/${name}.png`,fullPage:true}); const s=await state(p); log.push({step,shot:`evidence/${name}.png`,...s}); console.log(name,s.count,'rows',s.rows,'hits',s.totalHits.length,s.url); }
const firstRowBtn=n=> p.locator('#table').getByRole('button',{name:n}).first();
async function confirmDialog(name){ await p.waitForTimeout(300); await p.screenshot({path:`${E}/${name}.png`}); const m=p.locator('.mask:not([hidden])'); console.log('dialog buttons',await m.locator('button').allTextContents()); await m.locator('button').last().click(); }
await p.goto(U+'/contracts.html?status=overdue'); await settle(p);
await snap('AC5-before-overdue'+t,'状态=已过期，操作前');
const name1=await p.locator('#table a').first().textContent();
await firstRowBtn('标记已处理').click(); await p.waitForTimeout(400);
if (await p.locator('.mask:not([hidden])').count()) { await confirmDialog('AC5-mark-dialog'+t); }
await settle(p);
await snap('AC5-after-mark-overdue'+t,`状态=已过期，标记 ${name1} 已处理后`);
log.push({api:{overdue:await api('status=overdue'),handled:await api('status=handled')}});
await p.selectOption('#st','handled'); await settle(p);
await snap('AC5-handled-filter'+t,'切到状态=已处理');
await firstRowBtn('撤销已处理').click(); await p.waitForTimeout(400);
if (await p.locator('.mask:not([hidden])').count()) { await confirmDialog('AC5-undo-dialog'+t); }
await settle(p);
await snap('AC5-after-undo-handled'+t,'状态=已处理，撤销后');
log.push({api:{handled:await api('status=handled')}});
await p.selectOption('#st','overdue'); await settle(p);
await snap('AC5-overdue-again'+t,'回到状态=已过期');
const name2=await p.locator('#table a').first().textContent();
p.on('dialog',d=>{console.log('native dialog',d.message()); d.accept();});
await firstRowBtn('删除').click(); await p.waitForTimeout(500);
await p.screenshot({path:`${E}/AC5-delete-confirm${t}.png`});
const masks=await p.locator('.mask:not([hidden]) button').allTextContents(); console.log('mask',masks);
if (masks.length) await p.locator('.mask:not([hidden])').getByRole('button',{name:/删除/}).last().click();
await settle(p);
await snap('AC5-after-delete-overdue'+t,`状态=已过期，删除 ${name2} 后`);
log.push({api:{overdue:await api('status=overdue'),all:await api('')}});
// no filter delete
await p.click('#reset'); await settle(p);
await snap('AC5-all-before-delete'+t,'不筛选，删除前');
await firstRowBtn('删除').click(); await p.waitForTimeout(500);
if (masks.length) await p.locator('.mask:not([hidden])').getByRole('button',{name:/删除/}).last().click();
await settle(p);
await snap('AC5-all-after-delete'+t,'不筛选，删除第一行后');
// mark without leaving filter
await p.fill('#kw','甲'); await settle(p);
await snap('AC5-kw-before-mark'+t,'关键字 甲，标记前');
await firstRowBtn('标记已处理').click(); await p.waitForTimeout(400);
if (await p.locator('.mask:not([hidden])').count()) await p.locator('.mask:not([hidden])').getByRole('button').last().click();
await settle(p);
await snap('AC5-kw-after-mark'+t,'关键字 甲，标记已处理后（仍符合关键字筛选）');
log.push({api:{all:await api(''),jia:await api('q=%E7%94%B2'),handled:await api('status=handled')}});
fs.writeFileSync(`${E}/ui-states-ac5${t}.json`,JSON.stringify(log,null,1)); console.log(JSON.stringify(log.filter(x=>x.api)));
await b.close();
