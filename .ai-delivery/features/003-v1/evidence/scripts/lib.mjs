import { chromium } from 'playwright';
export const U=process.env.AIDH_SERVICE_WEB_URL;
export const E='/workspace/agent/repo/.ai-delivery/features/003-v1/evidence';
export async function state(p){ return p.evaluate(()=>{
  const c=document.querySelector('#count');
  const hits=[...document.querySelectorAll('body *')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&/共\s*\d+\s*份/.test(n.textContent))).map(e=>(e.id||e.className||e.tagName)+':'+e.textContent.trim());
  const f=document.querySelector('.filters');
  return {count:c?.textContent, countParent:c?.parentElement?.className, prevSibling:c?.previousElementSibling?.outerHTML,
    totalHits:hits, filtersText:f?.innerText.replace(/\s+/g,' '), filtersHasCount:/共\s*\d+\s*份/.test(f?.innerText||''),
    rows:document.querySelectorAll('#table tbody tr').length, url:location.search, scrollW:document.documentElement.scrollWidth, innerW:innerWidth,
    pager:document.querySelector('#table')?.innerText.split('\n').slice(-3).join(' | ')};});}
export async function settle(p){ await p.waitForLoadState('networkidle'); await p.waitForTimeout(700); }
export { chromium };
