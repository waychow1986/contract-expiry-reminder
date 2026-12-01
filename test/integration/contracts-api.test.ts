import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sample, setupEnv, type TestEnv } from './helpers.js';

let env: TestEnv;
beforeAll(async () => { env = await setupEnv(); });
afterAll(async () => { await env?.close(); });

const api = () => env.built.app;
let seq = 0;
async function create(over: Record<string, unknown> = {}) {
  seq += 1;
  const r = await api().inject({ method: 'POST', url: '/api/contracts', payload: sample({ counterparty: `单位${seq}`, ...over }) });
  expect(r.statusCode).toBe(201);
  return r.json();
}

describe('合同接口（AC1、AC2、AC6、AC7、AC11）', () => {
  it('登记后可查看，五项一致，且不需要任何身份（AC1、AC11）', async () => {
    const c = await create({ name: '  租赁合同A ', counterparty: '上海华茂置业有限公司', dueDate: '2026-12-20', remindDays: '30' });
    expect(c).toMatchObject({
      name: '租赁合同A', counterparty: '上海华茂置业有限公司', owner: '王敏', dueDate: '2026-12-20', remindDays: 30,
      remindStartDate: '2026-11-20', handled: false, handledAt: null, status: 'due_soon', daysLeft: 19, statusText: '快到期（还剩 19 天）',
    });
    const g = await api().inject({ method: 'GET', url: `/api/contracts/${c.id}` });
    expect(g.statusCode).toBe(200);
    expect(g.json()).toMatchObject({ id: c.id, name: '租赁合同A' });
    const list = (await api().inject({ method: 'GET', url: '/api/contracts?q=租赁合同A' })).json();
    expect(list.items.map((x: { id: number }) => x.id)).toEqual([c.id]);
  });

  it('缺项时 400，列出全部缺项', async () => {
    const r = await api().inject({ method: 'POST', url: '/api/contracts', payload: { name: '', counterparty: '', owner: '', dueDate: '', remindDays: '' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatchObject({
      code: 'VALIDATION_FAILED', message: '不能保存：缺少 合同名称、对方单位、负责人、到期日期、提前提醒天数。',
    });
    expect(r.json().error.fields).toHaveLength(5);
  });

  it('可能重复：409，再以 confirmDuplicate 保存成功；只有一项相同不提示（FR-006）', async () => {
    const a = await create({ name: '重复测试合同', counterparty: '甲公司' });
    const r = await api().inject({ method: 'POST', url: '/api/contracts', payload: sample({ name: '重复测试合同', counterparty: '甲公司' }) });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toMatchObject({ code: 'DUPLICATE_SUSPECTED', duplicate: { id: a.id, name: '重复测试合同', counterparty: '甲公司' } });
    const ok = await api().inject({ method: 'POST', url: '/api/contracts', payload: sample({ name: '重复测试合同', counterparty: '甲公司', confirmDuplicate: true }) });
    expect(ok.statusCode).toBe(201);
    await create({ name: '重复测试合同', counterparty: '乙公司' });
    // 修改自身时不与自己比较
    const u = await api().inject({ method: 'PUT', url: `/api/contracts/${a.id}`, payload: sample({ name: '重复测试合同', counterparty: '甲公司', owner: '李娜' }) });
    expect(u.statusCode).toBe(409); // 与 ok 那份重复
  });

  it('修改任一项后显示新值（AC2）', async () => {
    const c = await create();
    const r = await api().inject({ method: 'PUT', url: `/api/contracts/${c.id}`, payload: { name: '新名称', counterparty: '新单位', owner: '新人', dueDate: '2027-05-01', remindDays: 10 } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ name: '新名称', counterparty: '新单位', owner: '新人', dueDate: '2027-05-01', remindDays: 10, status: 'not_due' });
    expect((await api().inject({ method: 'GET', url: `/api/contracts/${c.id}` })).json().name).toBe('新名称');
  });

  it('标记已处理只对快到期/已过期生效，否则 409；撤销（AC6、FR-023、FR-025）', async () => {
    const notDue = await create({ dueDate: '2027-06-01', remindDays: 10 });
    const r1 = await api().inject({ method: 'POST', url: `/api/contracts/${notDue.id}/handled` });
    expect(r1.statusCode).toBe(409);
    expect(r1.json().error).toMatchObject({ code: 'STATUS_CHANGED', contract: { id: notDue.id, status: 'not_due' } });

    const over = await create({ dueDate: '2026-11-20', remindDays: 0 });
    expect(over.status).toBe('overdue');
    const m = await api().inject({ method: 'POST', url: `/api/contracts/${over.id}/handled` });
    expect(m.statusCode).toBe(200);
    expect(m.json()).toMatchObject({ status: 'handled', handled: true });
    expect(m.json().handledAt).toMatch(/\+08:00$/);
    expect((await api().inject({ method: 'POST', url: `/api/contracts/${over.id}/handled` })).statusCode).toBe(409);

    const u = await api().inject({ method: 'DELETE', url: `/api/contracts/${over.id}/handled` });
    expect(u.statusCode).toBe(200);
    expect(u.json()).toMatchObject({ status: 'overdue', handled: false, handledAt: null });
    expect((await api().inject({ method: 'DELETE', url: `/api/contracts/${over.id}/handled` })).statusCode).toBe(409);
  });

  it('修改到期日期清除已处理；只改天数保留（AC7、FR-009、FR-010、SA2）', async () => {
    const c = await create({ dueDate: '2026-11-25', remindDays: 5 });
    await api().inject({ method: 'POST', url: `/api/contracts/${c.id}/handled` });
    const onlyDays = await api().inject({ method: 'PUT', url: `/api/contracts/${c.id}`, payload: sample({ dueDate: '2026-11-25', remindDays: 9 }) });
    expect(onlyDays.json()).toMatchObject({ handled: true, status: 'handled', remindDays: 9 });
    const newDate = await api().inject({ method: 'PUT', url: `/api/contracts/${c.id}`, payload: sample({ dueDate: '2026-12-03', remindDays: 9 }) });
    expect(newDate.json()).toMatchObject({ handled: false, handledAt: null, status: 'due_soon', daysLeft: 2 });
  });

  it('删除后 404，各操作都返回 CONTRACT_NOT_FOUND（AC2、SA6）', async () => {
    const c = await create();
    expect((await api().inject({ method: 'DELETE', url: `/api/contracts/${c.id}` })).statusCode).toBe(204);
    for (const [method, url] of [
      ['GET', `/api/contracts/${c.id}`], ['PUT', `/api/contracts/${c.id}`], ['DELETE', `/api/contracts/${c.id}`],
      ['POST', `/api/contracts/${c.id}/handled`], ['DELETE', `/api/contracts/${c.id}/handled`], ['GET', '/api/contracts/abc'],
    ] as const) {
      const r = await api().inject({ method, url, payload: method === 'PUT' ? sample() : undefined });
      expect(r.statusCode, `${method} ${url}`).toBe(404);
      expect(r.json().error.code).toBe('CONTRACT_NOT_FOUND');
    }
  });

  it('未知接口 404 NOT_FOUND；测试钩子未开启时 /api/test/* 为 404', async () => {
    const r = await api().inject({ method: 'GET', url: '/api/nope' });
    expect(r.statusCode).toBe(404);
    expect(r.json().error.code).toBe('NOT_FOUND');
    const t = await api().inject({ method: 'PUT', url: '/api/test/clock', payload: { now: '2201-01-01T09:00:00+08:00' } });
    expect(t.statusCode).toBe(404);
  });

  it('时钟接口返回服务端的今天', async () => {
    const r = (await api().inject({ method: 'GET', url: '/api/clock' })).json();
    expect(r).toMatchObject({ today: '2026-12-01', weekday: '周二', checkTime: '09:00', now: '2026-12-01T08:00:00+08:00' });
  });

  it('健康检查与安全响应头', async () => {
    const r = await api().inject({ method: 'GET', url: '/healthz' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ status: 'ok' });
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(String(r.headers['content-security-policy'])).toContain("default-src 'self'");
  });
});

describe('请求格式', () => {
  it('不带请求体但带 JSON Content-Type 的请求照常处理；格式错误的 JSON 返回 400', async () => {
    const c = (await api().inject({ method: 'POST', url: '/api/contracts', payload: sample({ name: '空体测试', dueDate: '2026-11-01', remindDays: 0 }) })).json();
    const r = await api().inject({ method: 'POST', url: `/api/contracts/${c.id}/handled`, headers: { 'content-type': 'application/json' } });
    expect(r.statusCode).toBe(200);
    const bad = await api().inject({ method: 'POST', url: '/api/contracts', headers: { 'content-type': 'application/json' }, payload: '{bad' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('BAD_REQUEST');
  });
});
