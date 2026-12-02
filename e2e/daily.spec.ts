import { expect, test, type Page } from '@playwright/test';
import { addDays, Backend, nextSimDate } from './support.js';

let be: Backend;
test.beforeEach(async () => { be = await Backend.create(); });
test.afterEach(async () => { await be.cleanup(); await be.dispose(); });

type Item = { contractId: number; statusText: string };
const runIds = (t: { run: { items: Item[] } | null }) => (t.run ? t.run.items.map((i) => i.contractId) : []);

async function banner(page: Page) {
  const b = page.getByRole('status', { name: '发送状态' });
  await expect(b).toBeVisible();
  return b;
}

/** 已成功（或结果不确定）发出的消息中，某合同出现的次数 */
function timesSent(ms: { status: string; contractIds: number[] }[], id: number) {
  return ms.filter((m) => m.status === 'sent' || m.status === 'uncertain').reduce((n, m) => n + m.contractIds.filter((x) => x === id).length, 0);
}

test('到点自动生成当天清单，页面显示“还剩/已过 N 天”（AC3、AC4）', async ({ page }) => {
  const D = nextSimDate();
  await be.freeze(D, '08:59:00');
  const over = await be.createContract({ name: '自动-已过期', counterparty: '自动甲', owner: '甲', dueDate: addDays(D, -3), remindDays: 5 });
  const soon = await be.createContract({ name: '自动-快到期', counterparty: '自动乙', owner: '乙', dueDate: addDays(D, 2), remindDays: 5 });
  const edge = await be.createContract({ name: '自动-当天进入', counterparty: '自动丙', owner: '丙', dueDate: addDays(D, 5), remindDays: 5 });
  const notDue = await be.createContract({ name: '自动-未到期', counterparty: '自动丁', owner: '丁', dueDate: addDays(D, 6), remindDays: 5 });
  const handled = await be.createContract({ name: '自动-已处理', counterparty: '自动戊', owner: '戊', dueDate: addDays(D, -1), remindDays: 5 });
  await be.markHandled(handled.id);

  await be.tick();
  await page.goto('/');
  await expect(await banner(page)).toHaveAttribute('data-send-status', 'pending_check');
  await expect(page.getByText('今日清单将在 09:00 自动生成')).toBeVisible();

  await be.freeze(D, '09:00:30');
  await be.tick();
  await page.reload();
  const b = await banner(page);
  await expect(b).toHaveAttribute('data-send-status', 'sent');
  await expect(b).toContainText('已发送到企业微信群');
  const table = page.getByRole('table', { name: '今日提醒清单' });
  await expect(table.locator(`tr[data-contract-id="${over.id}"]`)).toContainText('已过期（已过 3 天）');
  await expect(table.locator(`tr[data-contract-id="${soon.id}"]`)).toContainText('快到期（还剩 2 天）');
  await expect(table.locator(`tr[data-contract-id="${edge.id}"]`)).toContainText('快到期（还剩 5 天）');
  const row = table.locator(`tr[data-contract-id="${over.id}"]`);
  await expect(row.locator('td').nth(1)).toHaveText('自动甲');
  await expect(row.locator('td').nth(2)).toHaveText('甲');
  await expect(row.locator('td').nth(3)).toHaveText(addDays(D, -3));
  await expect(table.locator(`tr[data-contract-id="${notDue.id}"]`)).toHaveCount(0);
  await expect(table.locator(`tr[data-contract-id="${handled.id}"]`)).toHaveCount(0);

  // 次日仍在清单中（每天都提醒，直到标记已处理）
  await be.freeze(addDays(D, 1), '09:00:30');
  const t2 = await be.tick();
  expect(runIds(t2)).toEqual(expect.arrayContaining([over.id, soon.id, edge.id, notDue.id]));
  expect(runIds(t2)).not.toContain(handled.id);
});

test('群消息与页面当天清单一致，列出名称、对方单位、负责人、到期日期与状态（AC5）', async ({ page }) => {
  const D = nextSimDate();
  await be.freeze(D, '08:00:00');
  const a = await be.createContract({ name: '群消息-已过期', counterparty: '群消息甲公司', owner: '张三', dueDate: addDays(D, -4), remindDays: 3 });
  const b = await be.createContract({ name: '群消息-快到期', counterparty: '群消息乙公司', owner: '李四', dueDate: addDays(D, 1), remindDays: 3 });
  await be.freeze(D, '09:00:30');
  const t = await be.tick();
  expect(t.delivery.status).toBe('sent');

  const ms = await be.messages(D);
  expect(ms.length).toBeGreaterThan(0);
  for (const m of ms) expect(m).toMatchObject({ status: 'sent', wecomErrcode: 0 });
  const sentIds = ms.flatMap((m) => m.contractIds).sort((x, y) => x - y);
  expect(sentIds).toEqual(runIds(t).sort((x, y) => x - y));

  const body = ms.map((m) => m.body).join('\n');
  expect(body).toContain(`合同到期提醒 · ${D}`);
  expect(body).toContain(`• **${a.name}**｜群消息甲公司｜负责人：张三｜到期：${addDays(D, -4)}｜<font color="warning">已过期（已过 4 天）</font>`);
  expect(body).toContain(`• **${b.name}**｜群消息乙公司｜负责人：李四｜到期：${addDays(D, 1)}｜<font color="comment">快到期（还剩 1 天）</font>`);

  await page.goto('/');
  const table = page.getByRole('table', { name: '今日提醒清单' });
  const pageIds = (await table.locator('tbody tr').evaluateAll((trs) => trs.map((x) => Number((x as HTMLElement).dataset.contractId)))).sort((x, y) => x - y);
  expect(pageIds).toEqual(sentIds);
});

test('标记已处理后之后各天不再提醒；改到期日期后按新日期重新判定（AC6、AC7）', async ({ page }) => {
  const D = nextSimDate();
  await be.freeze(D, '08:00:00');
  const c = await be.createContract({ name: '处理-已过期', counterparty: '处理单位', owner: '王五', dueDate: addDays(D, -2), remindDays: 5 });
  await be.freeze(D, '09:00:30');
  await be.tick();

  await page.goto('/');
  const row = page.getByRole('table', { name: '今日提醒清单' }).locator(`tr[data-contract-id="${c.id}"]`);
  await row.getByRole('button', { name: '标记已处理' }).click();
  await page.getByRole('dialog', { name: '标记为已处理' }).getByRole('button', { name: '标记已处理' }).click();
  await expect(page.getByTestId('toast')).toContainText('已标记为已处理');
  await expect(row).toHaveClass(/done/);
  await expect(row).toContainText('已处理');
  await expect(row.getByRole('button', { name: '撤销' })).toBeVisible();

  // 次日：不在清单与群消息中
  const D1 = addDays(D, 1);
  await be.freeze(D1, '09:00:30');
  const t1 = await be.tick();
  expect(runIds(t1)).not.toContain(c.id);
  expect(timesSent(await be.messages(D1), c.id)).toBe(0);

  // 续签：改为进入提醒范围的新日期（D1 之后 2 天到期，提前 5 天）→ 次日重新出现
  await page.goto(`/contract-form.html?id=${c.id}`);
  await expect(page.getByText('“已处理”会清除')).toBeVisible();
  await page.getByLabel('到期日期').fill(addDays(D1, 3));
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page).toHaveURL(/\/contracts\.html/);
  expect((await be.getContract(c.id))?.status).toBe('due_soon');
  const D2 = addDays(D, 2);
  await be.freeze(D2, '09:00:30');
  const t2 = await be.tick();
  expect(runIds(t2)).toContain(c.id);
  expect(t2.run.items.find((i: Item) => i.contractId === c.id).statusText).toBe('快到期（还剩 2 天）');
  expect(timesSent(await be.messages(D2), c.id)).toBe(1);

  // 再改为未进入提醒范围的日期 → 之后不出现
  const r = await be.api.put(`/api/contracts/${c.id}`, { data: { name: c.name, counterparty: c.counterparty, owner: c.owner, dueDate: addDays(D2, 40), remindDays: 5, confirmDuplicate: true } });
  expect(r.status()).toBe(200);
  const D3 = addDays(D, 3);
  await be.freeze(D3, '09:00:30');
  const t3 = await be.tick();
  expect(runIds(t3)).not.toContain(c.id);
});

test('同一合同同一天只发一次：再次检查与系统重启后都不重复发送（AC8）', async () => {
  const D = nextSimDate();
  await be.freeze(D, '08:00:00');
  const c = await be.createContract({ name: '不重复-已过期', counterparty: '不重复单位', owner: '赵六', dueDate: addDays(D, -1), remindDays: 3 });
  await be.freeze(D, '09:00:30');
  const t = await be.tick();
  expect(t.delivery.status).toBe('sent');
  const before = await be.messages(D);
  expect(timesSent(before, c.id)).toBe(1);

  await be.freeze(D, '09:05:00');
  await be.tick();
  await be.exitAndWaitRestart();
  // 冻结的时钟保存在库中，重启后仍为模拟日
  await be.freeze(D, '09:20:00');
  const after = await be.tick();
  expect(after.delivery.status).toBe('sent');
  const ms = await be.messages(D);
  expect(ms.length).toBe(before.length);
  expect(timesSent(ms, c.id)).toBe(1);
});

test('发送失败后当天自动重试，页面显示失败状态，恢复后发出且只发一次（AC9）', async ({ page }) => {
  const D = nextSimDate();
  await be.freeze(D, '08:00:00');
  const c = await be.createContract({ name: '重试-已过期', counterparty: '重试单位', owner: '钱七', dueDate: addDays(D, -1), remindDays: 3 });
  await be.fault('unreachable');
  await be.freeze(D, '09:00:30');
  await be.tick();

  await page.goto('/');
  const b = await banner(page);
  await expect(b).toHaveAttribute('data-send-status', 'retrying');
  await expect(b).toContainText('发送失败，等待自动重试');
  await expect(b).toContainText('群机器人地址暂时无法访问');
  await expect(b).toContainText('最近一次尝试 09:00:30');
  await expect(b).toContainText('下次自动重试：09:10');
  await expect(b).toContainText('已尝试 1 次');

  // 地址恢复，10 分钟后自动重试（不需要人工操作）
  await be.fault('none');
  await be.freeze(D, '09:10:31');
  await be.tick();
  await page.reload();
  await expect(await banner(page)).toHaveAttribute('data-send-status', 'sent');
  const ms = await be.messages(D);
  expect(ms.some((m) => m.status === 'failed')).toBe(true);
  const ok = ms.filter((m) => m.status === 'sent');
  expect(ok.length).toBeGreaterThan(0);
  for (const m of ok) expect(m.wecomErrcode).toBe(0);
  expect(timesSent(ms, c.id)).toBe(1);
});
