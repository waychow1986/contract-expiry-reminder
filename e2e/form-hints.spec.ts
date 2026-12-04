import { expect, test, type Page } from '@playwright/test';
import { Backend, PREFIX } from './support.js';

// 002-v1：超长时该项下面只留红字上限提醒，不超长时显示原来的灰字说明（AC1–AC7、FR-001～FR-007）

let be: Backend;
test.beforeEach(async () => { be = await Backend.create(); });
test.afterEach(async () => { await be.cleanup(); await be.dispose(); });

type Key = 'name' | 'counterparty' | 'owner';
const F: Record<Key, { label: string; max: number; hint: string; tooLong: string; ch: string }> = {
  name: { label: '合同名称', max: 100, hint: '最多 100 字', tooLong: '合同名称最多 100 字', ch: '名' },
  counterparty: { label: '对方单位', max: 100, hint: '最多 100 字', tooLong: '对方单位最多 100 字', ch: '司' },
  owner: { label: '负责人', max: 20, hint: '最多 20 字；只用于显示和群消息，不关联账号', tooLong: '负责人最多 20 字', ch: '人' },
};
const KEYS: Key[] = ['name', 'counterparty', 'owner'];

/** 该项未超长：没有红字上限提醒，灰字说明可见且文字为原文，读屏描述同时引用两者 */
async function expectNormal(page: Page, k: Key, msg = '') {
  await expect(page.locator(`#${k}-msg`)).toHaveText(msg);
  await expect(page.locator(`#${k}-hint`)).toBeVisible();
  await expect(page.locator(`#${k}-hint`)).toHaveText(F[k].hint);
  await expect(page.getByLabel(F[k].label)).toHaveAttribute('aria-describedby', `${k}-msg ${k}-hint`);
}

/** 该项超长：只有红字上限提醒，灰字说明不显示，读屏描述只引用红字 */
async function expectTooLong(page: Page, k: Key) {
  await expect(page.locator(`#${k}-msg`)).toHaveText(F[k].tooLong);
  await expect(page.locator(`#${k}-hint`)).toBeHidden();
  await expect(page.getByLabel(F[k].label)).toHaveAttribute('aria-describedby', `${k}-msg`);
  await expect(page.getByLabel(F[k].label)).toHaveAttribute('aria-invalid', 'true');
}

async function count(page: Page, q: string): Promise<number> {
  return (await (await page.request.get(`/api/contracts?q=${encodeURIComponent(q)}`)).json()).total;
}

test('登记：三项分别超长时只留红字上限提醒，其他项灰字照常（AC1、AC2、AC3、AC5）', async ({ page }) => {
  await page.goto('/contract-form.html');
  await expect(page.getByRole('heading', { level: 1, name: '登记合同' })).toBeVisible();
  for (const k of KEYS) await expectNormal(page, k);

  // 合同名称 101 字
  await page.getByLabel('合同名称').fill('名'.repeat(101));
  await expectTooLong(page, 'name');
  await expectNormal(page, 'counterparty');
  await expectNormal(page, 'owner');

  // 对方单位 101 字
  await page.getByLabel('对方单位').fill('司'.repeat(101));
  await expectTooLong(page, 'counterparty');
  await expectNormal(page, 'owner');

  // 负责人 21 字：整行灰字（含“只用于显示和群消息，不关联账号”）都不显示
  await page.getByLabel('负责人').fill('人'.repeat(21));
  await expectTooLong(page, 'owner');
  await expect(page.getByText('只用于显示和群消息，不关联账号')).toBeHidden();

  // 到期日期、提前提醒天数的说明不受影响
  await expect(page.locator('#dueDate-hint')).toBeVisible();
  await expect(page.locator('#remindDays-hint')).toBeVisible();
});

test('登记：从超长删回上限以内，红字消失、灰字说明原样恢复（AC4、AC5）', async ({ page }) => {
  await page.goto('/contract-form.html');
  await expect(page.getByRole('heading', { level: 1, name: '登记合同' })).toBeVisible();
  for (const k of KEYS) {
    const input = page.getByLabel(F[k].label);
    await input.fill(F[k].ch.repeat(F[k].max + 1));
    await expectTooLong(page, k);
    // 逐字删回恰好上限
    await input.press('End');
    await input.press('Backspace');
    await expect(input).toHaveValue(F[k].ch.repeat(F[k].max));
    await expectNormal(page, k);
    // 再次超长、再删空
    await input.press('End');
    await input.pressSequentially(F[k].ch);
    await expectTooLong(page, k);
    await input.fill('');
    await expectNormal(page, k);
  }
});

test('登记：点“保存”出现“请填写……”时灰字说明照常显示（AC5）', async ({ page }) => {
  await page.goto('/contract-form.html');
  await expect(page.getByRole('heading', { level: 1, name: '登记合同' })).toBeVisible();
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('alert')).toContainText('不能保存：');
  for (const k of KEYS) await expectNormal(page, k, `请填写${F[k].label}`);
});

test('登记：超长时点“保存”不保存、不截断，超长项只留红字（AC7）', async ({ page }) => {
  const longName = `${PREFIX}提示超长` + '名'.repeat(100);
  const longParty = '司'.repeat(101);
  const longOwner = '人'.repeat(21);
  const before = await count(page, PREFIX + '提示超长');

  await page.goto('/contract-form.html');
  await expect(page.getByRole('heading', { level: 1, name: '登记合同' })).toBeVisible();
  await page.getByLabel('合同名称').fill(longName);
  await page.getByLabel('对方单位').fill(longParty);
  await page.getByLabel('负责人').fill(longOwner);
  await page.getByLabel('到期日期').fill('2031-06-30');
  await page.getByLabel('提前多少天提醒').fill('30');
  await page.getByRole('button', { name: '保存' }).click();

  await expect(page.getByRole('alert')).toContainText('不能保存：');
  await expect(page).toHaveURL(/\/contract-form\.html/);
  for (const k of KEYS) await expectTooLong(page, k);
  await expect(page.getByLabel('合同名称')).toHaveValue(longName);
  await expect(page.getByLabel('对方单位')).toHaveValue(longParty);
  await expect(page.getByLabel('负责人')).toHaveValue(longOwner);
  expect(await count(page, PREFIX + '提示超长')).toBe(before);

  // 混合：名称超长、负责人为空 → 名称只有红字；负责人“请填写负责人”且灰字照常
  await page.getByLabel('对方单位').fill('端到端测试甲公司');
  await page.getByLabel('负责人').fill('');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.locator('#owner-msg')).toHaveText('请填写负责人');
  await expectTooLong(page, 'name');
  await expectNormal(page, 'counterparty');
  await expectNormal(page, 'owner', '请填写负责人');
  expect(await count(page, PREFIX + '提示超长')).toBe(before);
});

test('修改：改到超长只留红字，点“保存”原合同不变；删回上限以内灰字恢复（AC6、AC7）', async ({ page }) => {
  const c = await be.createContract({ name: '提示修改', counterparty: '端到端测试乙公司', owner: '测试李', dueDate: '2031-06-30', remindDays: 30 });
  await page.goto(`/contract-form.html?id=${c.id}`);
  await expect(page.getByRole('heading', { level: 1, name: '修改合同' })).toBeVisible();
  await expect(page.getByLabel('合同名称')).toHaveValue(c.name);
  for (const k of KEYS) await expectNormal(page, k);

  const long: Record<Key, string> = { name: c.name + '名'.repeat(100), counterparty: '司'.repeat(101), owner: '人'.repeat(21) };
  for (const k of KEYS) {
    await page.getByLabel(F[k].label).fill(long[k]);
    await expectTooLong(page, k);
  }
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('alert')).toContainText('不能保存：');
  await expect(page).toHaveURL(/\/contract-form\.html\?id=/);
  for (const k of KEYS) {
    await expectTooLong(page, k);
    await expect(page.getByLabel(F[k].label)).toHaveValue(long[k]);
  }
  const after = await be.getContract(c.id);
  expect(after && { name: after.name, counterparty: after.counterparty, owner: after.owner, dueDate: after.dueDate, remindDays: after.remindDays })
    .toEqual({ name: c.name, counterparty: c.counterparty, owner: c.owner, dueDate: c.dueDate, remindDays: c.remindDays });

  // 删回上限以内
  await page.getByLabel('合同名称').fill(c.name);
  await page.getByLabel('对方单位').fill('司'.repeat(100));
  await page.getByLabel('负责人').fill('人'.repeat(20));
  for (const k of KEYS) await expectNormal(page, k);
});
