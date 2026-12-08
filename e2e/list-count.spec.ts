/* 003-v1：合同列表页标题旁显示当前筛选条件下的合同总数（AC1–AC6、FR-001～FR-007、LF-001、LF-002） */
import { expect, test, type Page } from '@playwright/test';
import { Backend, PREFIX } from './support.js';

let be: Backend;
test.beforeEach(async () => { be = await Backend.create(); });
test.afterEach(async () => { await be.cleanup(); await be.dispose(); });

/** 与时钟无关的状态（plan §5.1）：not_due 用 9999-12-31，overdue 用 2000-01-01 */
const NOT_DUE = { dueDate: '9999-12-31', remindDays: 0 };
const OVERDUE = { dueDate: '2000-01-01', remindDays: 1 };
const COUNT_TEXT = /^共 \d+ 份$/;

async function make(name: string, kind: { dueDate: string; remindDays: number }) {
  return be.createContract({ name, counterparty: '端到端总数测试公司', owner: '测试李', ...kind });
}

function ui(page: Page) {
  return {
    count: page.getByTestId('contract-count'),
    kw: page.getByRole('searchbox', { name: '搜索合同名称、对方单位或负责人' }),
    st: page.getByRole('combobox', { name: '状态' }),
    rows: page.getByRole('table', { name: '合同列表' }).locator('tbody tr[data-contract-id]'),
    title: page.getByRole('heading', { level: 1, name: '合同列表', exact: true }),
  };
}

/** 全局总数会被并发用例改变：取接口 total 与页面比对，不一致则刷新页面重试 */
async function expectCountMatchesApi(page: Page, query: string) {
  await expect(async () => {
    const total = (await (await page.request.get(`/api/contracts${query}`)).json()).total as number;
    const text = (await ui(page).count.textContent({ timeout: 3_000 })) ?? '';
    if (text !== `共 ${total} 份`) {
      await page.reload();
      await expect(ui(page).count).toHaveText(COUNT_TEXT, { timeout: 5_000 });
    }
    expect(text).toBe(`共 ${total} 份`);
  }).toPass({ timeout: 15_000 });
}

/** 页面上显示合同总数的只有标题旁一处，筛选栏没有 */
async function expectSingleCount(page: Page) {
  const search = page.getByRole('search');
  await expect(search.locator('[data-testid=contract-count]')).toHaveCount(0);
  await expect(search).not.toContainText(/共\s*\d+\s*份/);
  await expect(page.getByText(COUNT_TEXT)).toHaveCount(1);
  await expect(page.locator('.page-head').getByTestId('contract-count')).toHaveCount(1);
}

async function expectBesideTitle(page: Page) {
  const { count, title } = ui(page);
  await expect(count).toBeVisible();
  const t = await title.boundingBox();
  const c = await count.boundingBox();
  expect(t && c).toBeTruthy();
  // 同一行（竖直方向重叠），紧跟在标题之后
  expect(c!.y < t!.y + t!.height && t!.y < c!.y + c!.height).toBe(true);
  expect(c!.x).toBeGreaterThanOrEqual(t!.x + t!.width - 0.5);
  expect(c!.x - (t!.x + t!.width)).toBeLessThan(40);
}

test('L1 不加筛选：标题旁显示全部合同数，页面只有这一处（AC1、AC6、LF-001、LF-002）', async ({ page }) => {
  await make('L1-一份', NOT_DUE);
  await page.goto('/contracts.html');
  const { count, title } = ui(page);
  await expectCountMatchesApi(page, '');
  await expectBesideTitle(page);
  await expectSingleCount(page);

  const style = await count.evaluate((el) => {
    const s = getComputedStyle(el);
    return { weight: s.fontWeight, size: parseFloat(s.fontSize), color: s.color };
  });
  const titleSize = await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(style.weight).toBe('400');
  expect(style.size).toBeLessThan(titleSize);
  expect(style.color).toBe('rgb(134, 144, 156)');

  await page.setViewportSize({ width: 390, height: 844 });
  await expectBesideTitle(page);
  await expectSingleCount(page);
});

test('L2 多页时是所有页的合计，翻页不变（AC2）', async ({ page }) => {
  const sub = PREFIX + 'L2分页-';
  for (let i = 0; i < 23; i++) await make(`L2分页-${String(i).padStart(2, '0')}`, NOT_DUE);
  const { count, kw, rows } = ui(page);
  await page.goto('/contracts.html');
  await kw.fill(sub);
  await expect(count).toHaveText('共 23 份');
  await expect(rows).toHaveCount(20);
  await expect(page.getByText('每页 20 条 · 第 1/2 页')).toBeVisible();

  const pager = page.getByRole('navigation', { name: '分页' });
  await pager.getByRole('button', { name: '第 2 页' }).click();
  await expect(rows).toHaveCount(3);
  await expect(count).toHaveText('共 23 份');
  await pager.getByRole('button', { name: '上一页' }).click();
  await expect(rows).toHaveCount(20);
  await expect(count).toHaveText('共 23 份');

  await page.goto(`/contracts.html?q=${encodeURIComponent(sub)}&page=2`);
  await expect(rows).toHaveCount(3);
  await expect(count).toHaveText('共 23 份');
  await expectSingleCount(page);
});

test('L3 关键字、状态、两者同时、重置、清除筛选与没有结果（AC3、AC4、AC6）', async ({ page }) => {
  const sub = PREFIX + 'L3组合-';
  for (const n of ['未到1', '未到2']) await make(`L3组合-${n}`, NOT_DUE);
  for (const n of ['过期1', '过期2', '过期3']) await make(`L3组合-${n}`, OVERDUE);
  const h = await make('L3组合-已处理', OVERDUE);
  await be.markHandled(h.id);

  const { count, kw, st, rows } = ui(page);
  await page.goto('/contracts.html');
  await expect(count).toHaveText(COUNT_TEXT);
  await kw.fill(sub);
  await expect(count).toHaveText('共 6 份');
  await expect(rows).toHaveCount(6);
  await expectSingleCount(page);

  for (const [label, n] of [['已过期', 3], ['未到提醒期', 2], ['已处理', 1]] as const) {
    await st.selectOption({ label });
    await expect(count).toHaveText(`共 ${n} 份`);
    await expect(rows).toHaveCount(n);
    await expectSingleCount(page);
  }

  await page.getByRole('button', { name: '重置' }).click();
  await expect(kw).toHaveValue('');
  await expect(st).toHaveValue('');
  await expectCountMatchesApi(page, '');

  await st.selectOption({ label: '已过期' });
  await expectCountMatchesApi(page, '?status=overdue');

  await page.goto(`/contracts.html?q=${encodeURIComponent(sub)}&status=overdue`);
  await expect(count).toHaveText('共 3 份');
  await expect(rows).toHaveCount(3);

  await st.selectOption({ label: '全部状态' });
  await kw.fill(sub + '不存在');
  await expect(count).toHaveText('共 0 份');
  await expect(page.getByText('没有符合条件的合同')).toBeVisible();
  await expectSingleCount(page);
  await page.getByRole('button', { name: '清除筛选' }).click();
  await expect(kw).toHaveValue('');
  await expectCountMatchesApi(page, '');
  await expectSingleCount(page);
});

test('L4 在列表上标记、撤销、删除后，刷新时总数随之更新（AC5）', async ({ page }) => {
  const sub = PREFIX + 'L4操作-';
  for (const n of ['甲', '乙', '丙']) await make(`L4操作-${n}`, OVERDUE);
  const { count, kw, st, rows } = ui(page);
  await page.goto('/contracts.html');
  await kw.fill(sub);
  await st.selectOption({ label: '已过期' });
  await expect(count).toHaveText('共 3 份');
  await expect(rows).toHaveCount(3);

  await rows.first().getByRole('button', { name: '标记已处理' }).click();
  await page.getByRole('dialog', { name: '标记为已处理' }).getByRole('button', { name: '标记已处理' }).click();
  await expect(count).toHaveText('共 2 份');
  await expect(rows).toHaveCount(2);

  await st.selectOption({ label: '已处理' });
  await expect(count).toHaveText('共 1 份');
  await rows.first().getByRole('button', { name: '撤销已处理' }).click();
  await page.getByRole('dialog', { name: '撤销已处理' }).getByRole('button', { name: '撤销' }).click();
  await expect(count).toHaveText('共 0 份');
  await expect(page.getByText('没有符合条件的合同')).toBeVisible();

  await st.selectOption({ label: '已过期' });
  await expect(count).toHaveText('共 3 份');
  await rows.first().getByRole('button', { name: '删除' }).click();
  await page.getByRole('dialog', { name: '删除合同' }).getByRole('button', { name: '删除' }).click();
  await expect(count).toHaveText('共 2 份');
  await expect(rows).toHaveCount(2);

  await st.selectOption({ label: '全部状态' });
  await expect(count).toHaveText('共 2 份');
  await rows.first().getByRole('button', { name: '标记已处理' }).click();
  await page.getByRole('dialog', { name: '标记为已处理' }).getByRole('button', { name: '标记已处理' }).click();
  await expect(page.getByTestId('toast')).toHaveText('已标记为已处理');
  await expect(rows.locator('[data-status=handled]')).toHaveCount(1);
  await expect(count).toHaveText('共 2 份');
  await expectSingleCount(page);
});

test('L5 先发后到的旧结果不覆盖新结果；加载失败时标题旁不显示数字（FR-007）', async ({ page }) => {
  const sub = PREFIX + 'L5乱序-';
  for (const n of ['未到1', '未到2']) await make(`L5乱序-${n}`, NOT_DUE);
  await make('L5乱序-过期', OVERDUE);
  const { count, kw, st, rows } = ui(page);
  await page.goto('/contracts.html');
  await expect(count).toHaveText(COUNT_TEXT);

  // ① 乱序：只按关键字的请求延迟 2 秒才放行，期间改选“已过期”
  const qParam = `q=${encodeURIComponent(sub)}`;
  let delayedSent!: () => void;
  const sent = new Promise<void>((res) => { delayedSent = res; });
  const slow = async (route: import('@playwright/test').Route) => {
    const url = route.request().url();
    if (url.includes(qParam) && !url.includes('status=')) {
      delayedSent();
      const response = await route.fetch();
      await new Promise((r) => setTimeout(r, 2_000));
      await route.fulfill({ response });
      return;
    }
    await route.continue();
  };
  await page.route('**/api/contracts?*', slow);
  await kw.fill(sub);
  await sent;
  await st.selectOption({ label: '已过期' });
  await expect(count).toHaveText('共 1 份');
  await page.waitForTimeout(3_000);
  await expect(count).toHaveText('共 1 份');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('L5乱序-过期');
  await page.unroute('**/api/contracts?*', slow);

  // ② 失败：下一次列表请求中止
  await page.route('**/api/contracts?*', (route) => route.abort(), { times: 1 });
  await st.selectOption({ label: '未到提醒期' });
  await expect(page.getByRole('alert')).toContainText('加载失败，请稍后重试');
  await expect(count).toHaveText('');
  await expect(count).toBeHidden();
  await expect(page.getByText(COUNT_TEXT)).toHaveCount(0);

  await page.getByRole('button', { name: '重新加载' }).click();
  await expect(count).toHaveText('共 2 份');
  await expect(rows).toHaveCount(2);
  await expectSingleCount(page);
});
