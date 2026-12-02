import { expect, test } from '@playwright/test';
import { addDays, Backend, nextSimDate, PREFIX, realToday } from './support.js';

let be: Backend;
test.beforeEach(async () => { be = await Backend.create(); });
test.afterEach(async () => { await be.cleanup(); await be.dispose(); });

test('登记：不登录即可登记，缺项不能保存并提示缺少哪几项，保存后列表五项一致（AC1、AC11）', async ({ page }) => {
  const name = `${PREFIX}登记合同`;
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: '今日提醒清单' })).toBeVisible();
  await page.getByRole('link', { name: '+ 登记合同' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '登记合同' })).toBeVisible();

  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('alert')).toHaveText('不能保存：缺少 合同名称、对方单位、负责人、到期日期、提前提醒天数。');
  for (const label of ['合同名称', '对方单位', '负责人', '到期日期', '提前多少天提醒']) {
    await expect(page.getByLabel(label)).toHaveAttribute('aria-invalid', 'true');
  }

  // 只缺一项时只提示这一项
  await page.getByLabel('合同名称').fill(name);
  await page.getByLabel('对方单位').fill('端到端测试甲公司');
  await page.getByLabel('负责人').fill('测试王');
  await page.getByLabel('到期日期').fill('2031-06-30');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('alert')).toHaveText('不能保存：缺少 提前提醒天数。');

  await page.getByLabel('提前多少天提醒').fill('30');
  await expect(page.getByRole('status', { name: '提醒预览' })).toContainText('2031-05-31');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page).toHaveURL(/\/contracts\.html/);

  await page.getByRole('searchbox', { name: '搜索合同名称、对方单位或负责人' }).fill(name);
  const table = page.getByRole('table', { name: '合同列表' });
  await expect(table.locator('tbody tr')).toHaveCount(1);
  const row = table.locator('tbody tr').first();
  await expect(row.locator('td').nth(0)).toHaveText(name);
  await expect(row.locator('td').nth(1)).toHaveText('端到端测试甲公司');
  await expect(row.locator('td').nth(2)).toHaveText('测试王');
  await expect(row.locator('td').nth(3)).toHaveText('2031-06-30');
  await expect(row.locator('td').nth(4)).toHaveText('30 天');
  be.track(Number(await row.getAttribute('data-contract-id')));
});

test('超长：合同名称、对方单位、负责人超过上限时不截断、不能保存，并在该项处提示上限（AC1、FR-003）', async ({ page }) => {
  const longName = `${PREFIX}超长合同` + '名'.repeat(100);
  const longParty = '超长对方单位' + '司'.repeat(100);
  const longOwner = '超长负责人' + '人'.repeat(20);
  const countBefore = (await (await page.request.get(`/api/contracts?q=${encodeURIComponent(PREFIX + '超长合同')}`)).json()).total;

  await page.goto('/contract-form.html');
  await expect(page.getByRole('heading', { level: 1, name: '登记合同' })).toBeVisible();
  await page.getByLabel('合同名称').fill(longName);
  await page.getByLabel('对方单位').fill(longParty);
  await page.getByLabel('负责人').fill(longOwner);
  await page.getByLabel('到期日期').fill('2031-06-30');
  await page.getByLabel('提前多少天提醒').fill('30');
  // 输入框保留完整内容，不被静默截断
  await expect(page.getByLabel('合同名称')).toHaveValue(longName);
  await expect(page.getByLabel('对方单位')).toHaveValue(longParty);
  await expect(page.getByLabel('负责人')).toHaveValue(longOwner);

  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.locator('#name-msg')).toHaveText('合同名称最多 100 字');
  await expect(page.locator('#counterparty-msg')).toHaveText('对方单位最多 100 字');
  await expect(page.locator('#owner-msg')).toHaveText('负责人最多 20 字');
  for (const label of ['合同名称', '对方单位', '负责人']) {
    await expect(page.getByLabel(label)).toHaveAttribute('aria-invalid', 'true');
  }
  await expect(page).toHaveURL(/\/contract-form\.html/);
  const countAfter = (await (await page.request.get(`/api/contracts?q=${encodeURIComponent(PREFIX + '超长合同')}`)).json()).total;
  expect(countAfter).toBe(countBefore);

  // 改到上限以内后可以保存
  const okName = `${PREFIX}超长合同已改短`;
  await page.getByLabel('合同名称').fill(okName);
  await page.getByLabel('对方单位').fill('司'.repeat(100));
  await page.getByLabel('负责人').fill('人'.repeat(20));
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page).toHaveURL(/\/contracts\.html/);
  await page.getByRole('searchbox', { name: '搜索合同名称、对方单位或负责人' }).fill(okName);
  const row = page.getByRole('table', { name: '合同列表' }).locator('tbody tr').first();
  await expect(row.locator('td').nth(0)).toHaveText(okName);
  await expect(row.locator('td').nth(1)).toHaveText('司'.repeat(100));
  be.track(Number(await row.getAttribute('data-contract-id')));
});

test('修改与删除：修改后列表与详情显示新值；删除后不在列表与之后的提醒清单中（AC2）', async ({ page }) => {
  const D = nextSimDate();
  await be.freeze(D, '08:00:00');
  const c = await be.createContract({ name: '待修改合同', counterparty: '修改前单位', owner: '修改前', dueDate: addDays(D, 60), remindDays: 10 });

  await page.goto(`/contract-form.html?id=${c.id}`);
  await expect(page.getByRole('heading', { level: 1, name: '修改合同' })).toBeVisible();
  await expect(page.getByLabel('合同名称')).toHaveValue(c.name);
  const newName = `${PREFIX}已修改合同`;
  await page.getByLabel('合同名称').fill(newName);
  await page.getByLabel('对方单位').fill('修改后单位');
  await page.getByLabel('负责人').fill('修改后');
  await page.getByLabel('到期日期').fill(addDays(D, -2));
  await page.getByLabel('提前多少天提醒').fill('7');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page).toHaveURL(/\/contracts\.html/);

  await page.getByRole('searchbox', { name: '搜索合同名称、对方单位或负责人' }).fill(newName);
  const row = page.getByRole('table', { name: '合同列表' }).locator(`tr[data-contract-id="${c.id}"]`);
  await expect(row.locator('td').nth(1)).toHaveText('修改后单位');
  await expect(row.locator('td').nth(2)).toHaveText('修改后');
  await expect(row.locator('td').nth(3)).toHaveText(addDays(D, -2));
  await expect(row.locator('td').nth(4)).toHaveText('7 天');
  await expect(row.locator('td').nth(5)).toHaveText('已过期（已过 2 天）');

  await page.goto(`/contract-detail.html?id=${c.id}`);
  await expect(page.getByRole('heading', { level: 1, name: newName })).toBeVisible();
  await expect(page.locator('h1 + .tag')).toHaveAttribute('data-status', 'overdue');

  // 生成模拟日的清单：该合同在清单中；删除后从当天清单与次日清单中消失
  await be.freeze(D, '09:00:30');
  await be.tick();
  await page.goto('/');
  await expect(page.getByRole('table', { name: '今日提醒清单' }).locator(`tr[data-contract-id="${c.id}"]`)).toBeVisible();

  await page.goto(`/contracts.html?q=${encodeURIComponent(newName)}`);
  await page.getByRole('table', { name: '合同列表' }).locator(`tr[data-contract-id="${c.id}"]`).getByRole('button', { name: '删除' }).click();
  const dialog = page.getByRole('dialog', { name: '删除合同' });
  await expect(dialog).toContainText('不可恢复');
  await dialog.getByRole('button', { name: '删除' }).click();
  await expect(page.getByTestId('toast')).toHaveText('已删除');
  await expect(page.getByText('没有符合条件的合同')).toBeVisible();
  await expect(page.getByTestId('contract-count')).toHaveText('共 0 份');

  await page.goto('/');
  await expect(page.locator('[data-send-status]')).toBeVisible();
  await expect(page.locator(`tr[data-contract-id="${c.id}"]`)).toHaveCount(0);
  await be.freeze(addDays(D, 1), '09:00:30');
  const t = await be.tick();
  expect(t.run.items.map((i: { contractId: number }) => i.contractId)).not.toContain(c.id);
});

test('搜索与筛选：按名称/对方单位/负责人关键字与四种状态筛选（AC10）', async ({ page }) => {
  const today = realToday();
  const tag = PREFIX.slice(4, 12);
  const notDue = await be.createContract({ name: '筛选-未到期', counterparty: `乙单位${tag}`, owner: '赵一', dueDate: addDays(today, 200), remindDays: 10 });
  const soon = await be.createContract({ name: '筛选-快到期', counterparty: '丙单位', owner: `钱${tag}`, dueDate: addDays(today, 3), remindDays: 10 });
  const over = await be.createContract({ name: '筛选-已过期', counterparty: '丁单位', owner: '孙三', dueDate: addDays(today, -3), remindDays: 1 });
  const handled = await be.createContract({ name: '筛选-已处理', counterparty: '戊单位', owner: '李四', dueDate: addDays(today, -1), remindDays: 1 });
  await be.markHandled(handled.id);

  await page.goto('/contracts.html');
  const search = page.getByRole('searchbox', { name: '搜索合同名称、对方单位或负责人' });
  const status = page.getByRole('combobox', { name: '状态' });
  const rows = page.getByRole('table', { name: '合同列表' }).locator('tbody tr');
  const ids = async () => (await rows.evaluateAll((trs) => trs.map((t) => Number((t as HTMLElement).dataset.contractId)))).sort();

  await search.fill(PREFIX);
  await expect(page.getByTestId('contract-count')).toHaveText('共 4 份');
  await expect.poll(ids).toEqual([notDue.id, soon.id, over.id, handled.id].sort());

  await search.fill('筛选-快到期');
  await expect(rows.filter({ hasText: PREFIX })).toHaveCount(1);
  await expect(rows.filter({ hasText: PREFIX }).first()).toHaveAttribute('data-contract-id', String(soon.id));

  await search.fill(`乙单位${tag}`);
  await expect(page.getByTestId('contract-count')).toHaveText('共 1 份');
  await expect.poll(ids).toEqual([notDue.id]);

  await search.fill(`钱${tag}`);
  await expect(page.getByTestId('contract-count')).toHaveText('共 1 份');
  await expect.poll(ids).toEqual([soon.id]);

  await search.fill(PREFIX);
  await expect(page.getByTestId('contract-count')).toHaveText('共 4 份');
  for (const [value, label, c] of [['not_due', '未到提醒期', notDue], ['due_soon', '快到期', soon], ['overdue', '已过期', over], ['handled', '已处理', handled]] as const) {
    await status.selectOption({ label });
    await expect(page.getByTestId('contract-count')).toHaveText('共 1 份');
    await expect.poll(ids, { message: value }).toEqual([c.id]);
  }

  await page.getByRole('button', { name: '重置' }).click();
  await expect(search).toHaveValue('');
  await expect(status).toHaveValue('');
});
