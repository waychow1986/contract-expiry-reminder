import {chromium,U,E,state,settle} from './lib.mjs';
import fs from 'fs';
const log=[]; const b=await chromium.launch();
async function snap(p,name,step){ await p.screenshot({path:`${E}/${name}.png`,fullPage:true}); const s=await state(p); log.push({step,shot:`evidence/${name}.png`,...s}); console.log(name, s.count, 'rows',s.rows, 'hits',s.totalHits.length,'filtersHasCount',s.filtersHasCount, s.url, 'sw',s.scrollW); return s;}
for (const W of [1440,390]) {
  const ctx=await b.newContext({viewport:{width:W,height:W===390?844:900}}); const p=await ctx.newPage(); const t=`-${W}`;
  await p.goto(U+'/contracts.html'); await settle(p);
  await snap(p,'AC1-default'+t,`${W}: 打开列表页不加筛选`);
  if (W===1440){
    const st=await p.evaluate(()=>{const g=e=>{const c=getComputedStyle(e),r=e.getBoundingClientRect();return {fontSize:c.fontSize,fontWeight:c.fontWeight,color:c.color,top:r.top,bottom:r.bottom,left:r.left,right:r.right}};
      const h=document.querySelector('.title-line h1'),c=document.querySelector('#count'),sub=document.querySelector('.page-head .sub:not(#count)');return {h1:g(h),count:g(c),otherSub:g(sub)}});
    log.push({step:'LF-001 计算样式与位置',...st}); console.log(JSON.stringify(st));
    await p.locator('.page-head').screenshot({path:`${E}/LF-001-title-closeup-1440.png`});
  }
  await p.getByRole('button',{name:'第 2 页'}).click(); await settle(p);
  await snap(p,'AC2-page2'+t,`${W}: 翻到第 2 页`);
  await p.getByRole('button',{name:'第 3 页'}).click(); await settle(p);
  await snap(p,'AC2-page3'+t,`${W}: 翻到第 3 页（最后一页）`);
  await p.getByRole('button',{name:'上一页'}).click(); await settle(p);
  await snap(p,'AC2-prev-to-page2'+t,`${W}: 点上一页回第 2 页`);
  // filters
  await p.fill('#kw','甲'); await settle(p);
  await snap(p,'AC3-kw-jia'+t,`${W}: 输入关键字 甲`);
  await p.selectOption('#st','overdue'); await settle(p);
  await snap(p,'AC3-kw-jia-overdue'+t,`${W}: 关键字 甲 + 状态 已过期`);
  await p.click('#reset'); await settle(p);
  await snap(p,'AC3-reset'+t,`${W}: 点重置`);
  await p.selectOption('#st','overdue'); await settle(p);
  await snap(p,'AC3-overdue'+t,`${W}: 只选状态 已过期`);
  await p.getByRole('button',{name:'第 2 页'}).click(); await settle(p);
  await snap(p,'AC2-overdue-page2'+t,`${W}: 状态已过期翻到第 2 页`);
  await p.selectOption('#st','due_soon'); await settle(p);
  await snap(p,'AC3-due-soon'+t,`${W}: 改选状态 快到期`);
  await p.fill('#kw','丙'); await p.selectOption('#st','overdue'); await settle(p);
  await snap(p,'AC4-nomatch'+t,`${W}: 关键字 丙 + 已过期，无结果`);
  await p.getByRole('button',{name:'清除筛选'}).click(); await settle(p);
  await snap(p,'AC3-clear-filters'+t,`${W}: 点清除筛选`);
  await p.fill('#kw','zzz-不存在'); await settle(p);
  await snap(p,'AC4-nomatch-kw'+t,`${W}: 关键字无匹配`);
  await p.click('#reset'); await settle(p);
  // rapid changes
  await p.locator('#kw').pressSequentially('甲',{delay:10}); await p.selectOption('#st','overdue'); await p.fill('#kw','丁'); await p.selectOption('#st','due_soon'); await p.selectOption('#st','overdue'); await settle(p); await p.waitForTimeout(1000);
  await snap(p,'AC3-rapid-final-ding-overdue'+t,`${W}: 快速连续改条件，最后为 丁 + 已过期`);
  // URL restore
  await p.goto(U+'/contracts.html?q='+encodeURIComponent('甲')+'&status=overdue'); await settle(p);
  await snap(p,'AC3-url-restore'+t,`${W}: 带 q=甲&status=overdue 地址打开`);
  await ctx.close();
}
fs.writeFileSync(`${E}/ui-states-ac1-ac4.json`,JSON.stringify(log,null,1));
await b.close();
