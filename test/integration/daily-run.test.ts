import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sample, setupEnv, type TestEnv } from './helpers.js';

// 本文件不连群机器人（未配置），只验证清单生成；真实发送见 wecom-send.test.ts
let env: TestEnv;
beforeAll(async () => { env = await setupEnv({ now: '2026-12-01T08:59:00+08:00', config: { wecom: { host: '', key: '' } } }); });
afterAll(async () => { await env?.close(); });

const app = () => env.built.app;
let seq = 0;
async function create(over: Record<string, unknown>) {
  seq += 1;
  const r = await app().inject({ method: 'POST', url: '/api/contracts', payload: sample({ name: `合同${seq}`, counterparty: `单位${seq}`, ...over }) });
  expect(r.statusCode).toBe(201);
  return r.json() as { id: number };
}
const today = async () => (await app().inject({ method: 'GET', url: '/api/today' })).json();
const ids = (t: { run: { items: { contractId: number }[] } | null }) => (t.run ? t.run.items.map((i) => i.contractId) : null);
async function tickAt(iso: string) {
  env.clock.set(iso);
  await env.built.scheduler.tick();
  return today();
}

describe('每日检查与当天清单（AC3、AC6、AC7、FR-011、FR-020、SA4、A2、A3）', () => {
  const c: Record<string, number> = {};

  it('检查时间之前不生成：页面为待检查', async () => {
    // 今天 2026-12-01
    c.over11 = (await create({ dueDate: '2026-11-20', remindDays: 30 })).id; // 已过期 11 天
    c.over3 = (await create({ dueDate: '2026-11-28', remindDays: 7 })).id; // 已过期 3 天
    c.soon0 = (await create({ dueDate: '2026-12-01', remindDays: 15 })).id; // 快到期 0 天
    c.soon4 = (await create({ dueDate: '2026-12-05', remindDays: 4 })).id; // 恰好进入提醒期
    c.notYet = (await create({ dueDate: '2026-12-06', remindDays: 4 })).id; // 明天才进入
    c.zero = (await create({ dueDate: '2026-12-02', remindDays: 0 })).id; // N=0，后天之前不提醒
    c.handled = (await create({ dueDate: '2026-11-30', remindDays: 3 })).id;
    await app().inject({ method: 'POST', url: `/api/contracts/${c.handled}/handled` });

    const t = await tickAt('2026-12-01T08:59:59+08:00');
    expect(t.run).toBeNull();
    expect(t.delivery.status).toBe('pending_check');
    expect(t).toMatchObject({ date: '2026-12-01', weekday: '周二', checkTime: '09:00', totalContracts: 7 });
  });

  it('到点自动生成：恰好含快到期与已过期且未处理的合同，并排序', async () => {
    const t = await tickAt('2026-12-01T09:00:00+08:00');
    expect(ids(t)).toEqual([c.over11, c.over3, c.soon0, c.soon4]);
    expect(t.run.counts).toEqual({ total: 4, overdue: 2, dueSoon: 2 });
    expect(t.run.generatedAt).toBe('2026-12-01T09:00:00+08:00');
    expect(t.run.items[0]).toMatchObject({ category: 'overdue', days: 11, statusText: '已过期（已过 11 天）', handledNow: false, canMarkHandled: true });
    expect(t.run.items[2]).toMatchObject({ category: 'due_soon', days: 0, statusText: '快到期（还剩 0 天）' });
    expect(t.run.items[3].statusText).toBe('快到期（还剩 4 天）');
    // 未配置群机器人：按发送失败处理（SA7）
    expect(t.delivery).toMatchObject({ status: 'retrying', failureReason: 'NOT_CONFIGURED', failureReasonText: '群机器人地址未配置', attemptCount: 1 });
    expect(t.delivery.nextRetryAt).toBe('2026-12-01T09:10:00+08:00');
  });

  it('生成后：再次节拍、重启都不改变当天清单；检查后登记/修改不进当天清单', async () => {
    const late = await create({ dueDate: '2026-11-01', remindDays: 0 });
    c.late = late.id;
    await app().inject({ method: 'PUT', url: `/api/contracts/${c.notYet}`, payload: sample({ name: 'x改期', counterparty: 'y改期', dueDate: '2026-12-02', remindDays: 4 }) });
    await app().inject({ method: 'POST', url: `/api/contracts/${c.soon0}/handled` });
    await tickAt('2026-12-01T12:00:00+08:00');
    env.built = await env.restart();
    const t = await tickAt('2026-12-01T12:00:30+08:00');
    expect(ids(t)).toEqual([c.over11, c.over3, c.soon0, c.soon4]);
    // 当天标记已处理的仍在清单中，显示已处理，可撤销（FR-026）
    expect(t.run.items[2]).toMatchObject({ contractId: c.soon0, handledNow: true, canMarkHandled: false });
    expect(t.run.generatedAt).toBe('2026-12-01T09:00:00+08:00');
  });

  it('删除后从当天清单去掉', async () => {
    await app().inject({ method: 'DELETE', url: `/api/contracts/${c.over3}` });
    const t = await today();
    expect(ids(t)).toEqual([c.over11, c.soon0, c.soon4]);
  });

  it('次日：仍未处理的每天都在；已处理的不在；检查后登记/修改的从次日起计入', async () => {
    const t = await tickAt('2026-12-02T09:00:10+08:00');
    expect(t.date).toBe('2026-12-02');
    // 已过期按过期天数多的在前；快到期按剩余天数少的在前，同为 0 天时按合同编号
    expect(ids(t)).toEqual([c.late, c.over11, c.notYet, c.zero, c.soon4]);
    const byId = Object.fromEntries(t.run.items.map((i: { contractId: number }) => [i.contractId, i]));
    expect(byId[c.late].statusText).toBe('已过期（已过 31 天）');
    expect(byId[c.over11].statusText).toBe('已过期（已过 12 天）');
    expect(byId[c.zero].statusText).toBe('快到期（还剩 0 天）');
    expect(byId[c.notYet].statusText).toBe('快到期（还剩 0 天）');
    expect(byId[c.soon4].statusText).toBe('快到期（还剩 3 天）');
    expect(ids(t)).not.toContain(c.soon0);
    expect(ids(t)).not.toContain(c.handled);
  });

  it('已处理的合同改到期日期：进入范围则次日出现，未进入范围则不出现（AC7）', async () => {
    // c.handled 已处理（到期 2026-11-30）；改为 2026-12-04、提前 3 天 → 12-03 进入提醒期
    await app().inject({ method: 'PUT', url: `/api/contracts/${c.handled}`, payload: sample({ name: '改期A', counterparty: '改期A', dueDate: '2026-12-04', remindDays: 3 }) });
    // c.soon0 已处理；改为远期 → 不出现
    await app().inject({ method: 'PUT', url: `/api/contracts/${c.soon0}`, payload: sample({ name: '改期B', counterparty: '改期B', dueDate: '2027-12-01', remindDays: 3 }) });
    const t = await tickAt('2026-12-03T09:00:00+08:00');
    expect(ids(t)).toContain(c.handled);
    expect(ids(t)).not.toContain(c.soon0);
  });

  it('当天清单为空时为“今日无提醒”，不发送', async () => {
    const env2 = await setupEnv({ now: '2026-12-01T09:05:00+08:00', config: { wecom: { host: '', key: '' } } });
    try {
      await env2.built.app.inject({ method: 'POST', url: '/api/contracts', payload: sample({ dueDate: '2027-12-01', remindDays: 1 }) });
      await env2.built.scheduler.tick();
      const t = (await env2.built.app.inject({ method: 'GET', url: '/api/today' })).json();
      expect(t.run).toMatchObject({ counts: { total: 0, overdue: 0, dueSoon: 0 }, items: [] });
      expect(t.delivery).toMatchObject({ status: 'no_reminders', attemptCount: 0 });
      const n = await env2.pool.query('SELECT count(*)::int AS n FROM outbound_messages');
      expect(n.rows[0].n).toBe(0);
    } finally {
      await env2.close();
    }
  });

  it('检查时间可配置（A1）', async () => {
    const env3 = await setupEnv({ now: '2026-12-01T09:30:00+08:00', config: { checkTime: '10:00', wecom: { host: '', key: '' } } });
    try {
      await env3.built.scheduler.tick();
      expect((await env3.built.app.inject({ method: 'GET', url: '/api/today' })).json()).toMatchObject({ run: null, checkTime: '10:00' });
      env3.clock.set('2026-12-01T10:00:00+08:00');
      await env3.built.scheduler.tick();
      expect((await env3.built.app.inject({ method: 'GET', url: '/api/today' })).json().run).not.toBeNull();
    } finally {
      await env3.close();
    }
  });
});
