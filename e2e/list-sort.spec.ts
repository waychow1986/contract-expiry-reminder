/* 004-v1：合同列表按到期日期从近到远排列，同日按合同名称（拼音规则）排序（AC1–AC5、FR-001～FR-008、LF-001、LF-002） */
import { expect, test, type Page } from '@playwright/test';
import { Backend, PREFIX } from './support.js';

let be: Backend;
test.beforeEach(async () => { be = await Backend.create(); });
test.afterEach(async () => { await be.cleanup(); await be.dispose(); });

/** 与时钟无关的状态（plan §6.1） */
const NOT_DUE = { dueDate: '9999-12-31', remindDays: 0 };
const OVERDUE = { dueDate: '2000-01-01', remindDays: 1 };

/** 改动前页面的表头、状态选项与行操作（public/contracts.html、public/contracts.js，AC5） */
const HEADERS = ['合同名称', '对方单位', '负责人', '到期日期 ↑', '提前提醒', '状态', '操作'];
const STATUS_OPTIONS = ['全部状态', '未到提醒期', '快到期', '已过期', '已处理'];
const NOT_DUE_ACTIONS = ['查看', '修改', '删除'];

/** sub 为 PREFIX + 用例子前缀；createContract 会自行加上 PREFIX */
async function make(sub: string, name: string, kind: { dueDate: string; remindDays: number }) {
  return be.createContract({ name: sub.slice(PREFIX.length) + name, counterparty: '端到端排序测试公司', owner: '测试赵', ...kind });
}

function ui(page: Page) {
  const table = page.getByRole('table', { name: '合同列表' });
  return {
    table,
    kw: page.getByRole('searchbox', { name: '搜索合同名称、对方单位或负责人' }),
    st: page.getByRole('combobox', { name: '状态' }),
    rows: table.locator('tbody tr[data-contract-id]'),
  };
}

const rowIds = (page: Page) => ui(page).rows.evaluateAll((trs) => trs.map((t) => Number((t as HTMLElement).dataset.contractId)));
const rowNames = (page: Page) => ui(page).rows.evaluateAll((trs) => trs.map((t) => (t.querySelector('td') as HTMLElement).innerText.trim()));
const rowDates = (page: Page) => ui(page).rows.evaluateAll((trs) => trs.map((t) => (t.querySelectorAll('td')[3] as HTMLElement).innerText.trim()));

async function search(page: Page, q: string) {
  await ui(page).kw.fill(q);
}

test('E1 不加筛选：到期日期不早于上一行，最早的在第 1 页第 1 行（AC1、FR-001、FR-008）', async ({ page }) => {
  const sub = `${PREFIX}E1-`;
  await make(sub, '最早', OVERDUE);
  await page.goto('/contracts.html');
  await expect(async () => {
    await page.reload();
    await expect(ui(page).rows.first()).toBeVisible({ timeout: 5_000 });
    const api = (await (await page.request.get('/api/contracts')).json()) as { items: { id: number; dueDate: string }[] };
    const dates = await rowDates(page);
    for (let i = 1; i < dates.length; i++) expect(dates[i] >= dates[i - 1], `第 ${i + 1} 行 ${dates[i]} 不早于 ${dates[i - 1]}`).toBe(true);
    expect(await rowIds(page)).toEqual(api.items.map((x) => x.id));
    expect(dates[0]).toBe(api.items[0].dueDate);
    expect(dates[0] <= OVERDUE.dueDate).toBe(true);
  }).toPass({ timeout: 30_000 });
});

test('E2 到期日期相同按合同名称排列，与登记先后无关；同名时先登记的在上（AC2、FR-002、FR-003）', async ({ page }) => {
  const sub = `${PREFIX}E2-`;
  for (const n of ['北京采购合同', '安徽服务合同', 'contract B', 'Contract a', '2号合同', 'A合同']) await make(sub, n, NOT_DUE);
  await page.goto('/contracts.html');
  await search(page, sub);
  const expected = ['2号合同', 'A合同', '安徽服务合同', '北京采购合同', 'Contract a', 'contract B'].map((n) => sub + n);
  await expect.poll(() => rowNames(page)).toEqual(expected);

  const firstAnhui = (await rowIds(page))[2];
  const second = await make(sub, '安徽服务合同', NOT_DUE);
  await page.reload();
  await search(page, sub);
  await expect.poll(() => rowNames(page)).toEqual([expected[0], expected[1], expected[2], expected[2], expected[3], expected[4], expected[5]]);
  expect((await rowIds(page)).slice(2, 4)).toEqual([firstAnhui, second.id]);
});

test('E3 跨页：第 2 页接在第 1 页之后，无重复无遗漏（AC3、FR-004）', async ({ page }) => {
  const sub = `${PREFIX}E3-`;
  const nums = Array.from({ length: 23 }, (_, i) => i + 1);
  const shuffled = [...nums].sort((a, b) => ((a * 5) % 23) - ((b * 5) % 23));
  for (const n of shuffled) await make(sub, `排序${String(n).padStart(2, '0')}`, NOT_DUE);
  const label = (n: number) => `${sub}排序${String(n).padStart(2, '0')}`;
  await page.goto('/contracts.html');
  await search(page, sub);
  await expect.poll(() => rowNames(page)).toEqual(nums.slice(0, 20).map(label));
  const p1 = await rowIds(page);
  await page.getByRole('navigation', { name: '分页' }).getByRole('button', { name: '第 2 页' }).click();
  await expect.poll(() => rowNames(page)).toEqual(nums.slice(20).map(label));
  const p2 = await rowIds(page);
  expect(new Set([...p1, ...p2]).size).toBe(23);
});

test('E4 搜索、状态筛选及组合下按同一顺序（AC4、FR-005）', async ({ page }) => {
  const sub = `${PREFIX}E4-`;
  const ob = await make(sub, '北京', OVERDUE);
  const oa = await make(sub, '安徽', OVERDUE);
  const oz = await make(sub, '重庆', OVERDUE);
  const nb = await make(sub, '北京', NOT_DUE);
  const na = await make(sub, '安徽', NOT_DUE);
  await be.markHandled(oa.id);
  const { st } = ui(page);
  await page.goto('/contracts.html');

  await search(page, sub);
  await expect.poll(() => rowIds(page)).toEqual([oa.id, ob.id, oz.id, na.id, nb.id]);
  await st.selectOption({ label: '已过期' });
  await expect.poll(() => rowIds(page)).toEqual([ob.id, oz.id]);
  await st.selectOption({ label: '已处理' });
  await expect.poll(() => rowIds(page)).toEqual([oa.id]);
  await st.selectOption({ label: '未到提醒期' });
  await expect.poll(() => rowIds(page)).toEqual([na.id, nb.id]);

  await st.selectOption({ label: '已过期' });
  await search(page, '');
  await expect(async () => {
    const api = (await (await page.request.get('/api/contracts?status=overdue')).json()) as { items: { id: number }[] };
    expect(await rowIds(page)).toEqual(api.items.map((x) => x.id));
  }).toPass({ timeout: 30_000 });
});

test('E5 除行的先后顺序外页面内容不变（AC5、FR-007、LF-001、LF-002）', async ({ page }) => {
  const sub = `${PREFIX}E5-`;
  const c = await make(sub, '安徽服务合同', NOT_DUE);
  await page.goto('/contracts.html');
  const { table, kw, st, rows } = ui(page);
  await expect(page.getByRole('heading', { level: 1, name: '合同列表', exact: true })).toBeVisible();
  await expect(page.getByTestId('contract-count')).toHaveText(/^共 \d+ 份$/);
  await expect(table.locator('thead th')).toHaveText(HEADERS);
  const dueTh = table.locator('thead th').nth(3);
  await expect(dueTh).toHaveAttribute('aria-sort', 'ascending');
  await expect(dueTh).toHaveAttribute('title', '按到期日期从近到远排列');
  await expect(table.locator('thead').locator('button, a, [role=button]')).toHaveCount(0);
  await expect(kw).toBeVisible();
  await expect(st.locator('option')).toHaveText(STATUS_OPTIONS);
  await expect(page.getByRole('button', { name: '重置' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '分页' })).toBeVisible();

  await search(page, sub);
  await expect(rows).toHaveCount(1);
  const row = page.locator(`tbody tr[data-contract-id="${c.id}"]`);
  await expect(row.locator('td')).toHaveText([c.name, '端到端排序测试公司', '测试赵', NOT_DUE.dueDate, '0 天', '未到提醒期', /.*/]);
  await expect(row.locator('td.actions').locator('a, button')).toHaveText(NOT_DUE_ACTIONS);
  await expect(page.getByTestId('contract-count')).toHaveText('共 1 份');
});
