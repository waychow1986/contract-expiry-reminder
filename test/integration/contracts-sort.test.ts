import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ContractsRepo } from '../../src/repo/contracts-repo.js';
import { sample, setupEnv, type TestEnv } from './helpers.js';

// 合同列表排序：到期日期升序 → 名称（拼音规则）升序 → 登记先后（plan §6.2，AC1～AC5、FR-001～FR-008）
let env: TestEnv;
beforeEach(async () => { env = await setupEnv(); }); // 今天 2026-12-01
afterEach(async () => { await env?.close(); });

const FAR = '2099-06-30'; // 未到提醒期（提前 0 天）
const PAST = '2026-11-20'; // 已过期（提前 7 天）

async function mk(name: string, dueDate = FAR, remindDays = 0): Promise<number> {
  const r = await env.built.app.inject({ method: 'POST', url: '/api/contracts', payload: { ...sample({ name, dueDate, remindDays }), confirmDuplicate: true } });
  expect(r.statusCode).toBe(201);
  return r.json().id;
}
async function list(qs = '') {
  const r = await env.built.app.inject({ method: 'GET', url: `/api/contracts${qs}` });
  expect(r.statusCode).toBe(200);
  return r.json() as { total: number; page: number; pageSize: number; items: { id: number; name: string; dueDate: string }[] };
}
const ids = async (qs = '') => (await list(qs)).items.map((x) => x.id);
const names = async (qs = '') => (await list(qs)).items.map((x) => x.name);

describe('合同列表排序', () => {
  it('S1 按到期日期升序，不按状态分组（AC1、FR-001）', async () => {
    const notDue = await mk('丁', '2027-03-01', 30);
    const soon = await mk('丙', '2026-12-05', 7);
    const handled = await mk('乙', '2026-11-30', 14);
    const overdue = await mk('甲', '2026-11-28', 7);
    await env.built.app.inject({ method: 'POST', url: `/api/contracts/${handled}/handled` });
    expect(await ids()).toEqual([overdue, handled, soon, notDue]);
  });

  it('S2 同日按名称（拼音规则）排列，与登记先后无关（AC2、FR-002）', async () => {
    for (const n of ['北京采购合同', '安徽服务合同', 'contract B', 'Contract a', 'A合同', '2号合同', '-合同', '重庆合同', '昌平合同']) await mk(n);
    expect(await names()).toEqual(['-合同', '2号合同', 'A合同', '安徽服务合同', '北京采购合同', 'Contract a', 'contract B', '昌平合同', '重庆合同']);
  });

  it('S3 名称相同或按规则无法区分时先登记的在前（FR-003、A3、A4）', async () => {
    const x1 = await mk('采购合同');
    const x2 = await mk('采购合同');
    const y1 = await mk('Ａ合同');
    const y2 = await mk('A合同');
    const z1 = await mk('鞍山合同');
    const z2 = await mk('安山合同');
    expect(await ids()).toEqual([y1, y2, z1, z2, x1, x2]);
  });

  it('S4 跨页连续、无重复无遗漏（AC3、FR-004）', async () => {
    const nums = Array.from({ length: 25 }, (_, i) => i + 1);
    const shuffled = [...nums].sort((a, b) => ((a * 7) % 25) - ((b * 7) % 25));
    const byNum = new Map<number, number>();
    for (const n of shuffled) byNum.set(n, await mk(`排序合同${String(n).padStart(2, '0')}`, '2030-01-01'));
    const later = await mk('啊', '2030-01-02');
    const earlier = await mk('最', '2029-12-31');
    const p1 = await list('?page=1');
    const p2 = await list('?page=2');
    expect(p1.items).toHaveLength(20);
    expect(p2.items).toHaveLength(7);
    expect([...p1.items, ...p2.items].map((x) => x.id)).toEqual([earlier, ...nums.map((n) => byNum.get(n)), later]);
    expect(p2.items[0].name).toBe('排序合同20');
    expect(p1.items[19].name).toBe('排序合同19');
  });

  it('S5 搜索、状态筛选及其组合下同一次序（AC4、FR-005）', async () => {
    const all: number[] = [];
    for (const n of ['北京采购合同', '安徽服务合同', 'Contract a', '2号合同']) all.push(await mk(n));
    const ob = await mk('北京维保合同', PAST, 7);
    const oa = await mk('安徽维保合同', PAST, 7);
    const oz = await mk('重庆维保', PAST, 7);
    await env.built.app.inject({ method: 'POST', url: `/api/contracts/${oa}/handled` });
    const full = await ids();
    expect(full).toEqual([oa, ob, oz, all[3], all[1], all[0], all[2]]);
    const sub = (qs: string, expected: number[]) => ids(qs).then((got) => {
      expect(got).toEqual(expected);
      expect(got).toEqual(full.filter((id) => got.includes(id)));
    });
    await sub('?q=' + encodeURIComponent('合同'), [oa, ob, all[3], all[1], all[0]]);
    await sub('?status=overdue', [ob, oz]);
    await sub('?status=handled', [oa]);
    await sub('?status=not_due', [all[3], all[1], all[0], all[2]]);
    await sub('?status=overdue&q=' + encodeURIComponent('维保'), [ob, oz]);
    await sub('?status=not_due&q=' + encodeURIComponent('合同'), [all[3], all[1], all[0]]);
  });

  it('S6 修改名称或到期日期后按新值排列；标记已处理不改变位置（FR-006）', async () => {
    const a = await mk('甲合同');
    const b = await mk('乙合同');
    const put = (id: number, over: Record<string, unknown>) =>
      env.built.app.inject({ method: 'PUT', url: `/api/contracts/${id}`, payload: { ...sample({ dueDate: FAR, remindDays: 0, ...over }), confirmDuplicate: true } });
    expect((await put(b, { name: '王合同' })).statusCode).toBe(200);
    expect(await ids()).toEqual([a, b]);
    expect((await put(b, { name: '阿合同' })).statusCode).toBe(200);
    expect(await ids()).toEqual([b, a]);
    expect((await put(b, { name: '阿合同', dueDate: '2099-07-01' })).statusCode).toBe(200);
    expect(await ids()).toEqual([a, b]);
    // 已过期的同日合同：标记/撤销已处理不改变位置
    const c = await mk('北京合同', PAST, 7);
    const d = await mk('安徽合同', PAST, 7);
    expect(await ids()).toEqual([d, c, a, b]);
    await env.built.app.inject({ method: 'POST', url: `/api/contracts/${d}/handled` });
    expect(await ids()).toEqual([d, c, a, b]);
    await env.built.app.inject({ method: 'DELETE', url: `/api/contracts/${d}/handled` });
    expect(await ids()).toEqual([d, c, a, b]);
  });

  it('S7 已有合同在启动时补算排序键，可重入，不改合同数据', async () => {
    const ins = `INSERT INTO contracts (name, counterparty, owner, due_date, remind_days, created_at, updated_at)
      VALUES ($1, '甲公司', '王敏', '2099-01-01', 0, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z') RETURNING id`;
    const bj = (await env.pool.query<{ id: number }>(ins, ['北京'])).rows[0].id;
    const ah = (await env.pool.query<{ id: number }>(ins, ['安徽'])).rows[0].id;
    const repo = new ContractsRepo(env.pool);
    expect(await repo.backfillNameSortKeys()).toBe(2);
    expect(await ids()).toEqual([ah, bj]);
    expect(await repo.backfillNameSortKeys()).toBe(0);
    const rows = (await env.pool.query<{ updated_at: Date; name: string }>('SELECT name, updated_at FROM contracts ORDER BY id')).rows;
    expect(rows.map((r) => [r.name, r.updated_at.toISOString()])).toEqual([['北京', '2026-01-02T00:00:00.000Z'], ['安徽', '2026-01-02T00:00:00.000Z']]);
  });

  it('S8 接口形状不变（FR-008、AC5）', async () => {
    await mk('安徽服务合同');
    const b = await list();
    expect(Object.keys(b).sort()).toEqual(['items', 'page', 'pageSize', 'total']);
    expect(Object.keys(b.items[0]).sort()).toEqual([
      'counterparty', 'createdAt', 'daysLeft', 'daysOverdue', 'dueDate', 'handled', 'handledAt', 'id', 'name', 'owner',
      'remindDays', 'remindStartDate', 'status', 'statusText', 'updatedAt',
    ]);
    const bad = await env.built.app.inject({ method: 'GET', url: '/api/contracts?page=0' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('INVALID_QUERY');
  });
});
