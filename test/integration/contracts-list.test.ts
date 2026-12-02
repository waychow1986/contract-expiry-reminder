import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sample, setupEnv, type TestEnv } from './helpers.js';

let env: TestEnv;
const ids: Record<string, number> = {};
beforeAll(async () => {
  env = await setupEnv();
  const mk = async (key: string, over: Record<string, unknown>) => {
    const r = await env.built.app.inject({ method: 'POST', url: '/api/contracts', payload: sample(over) });
    ids[key] = r.json().id;
  };
  // 今天 2026-12-01
  await mk('notDue', { name: 'Alpha 软件许可', counterparty: '深圳数联', owner: '张伟', dueDate: '2027-03-01', remindDays: 30 });
  await mk('soon', { name: '保洁服务合同', counterparty: '上海洁美 100%_物业', owner: '李娜', dueDate: '2026-12-05', remindDays: 7 });
  await mk('overdue', { name: '打印机租赁', counterparty: '上海印通', owner: '王敏', dueDate: '2026-11-28', remindDays: 7 });
  await mk('handled', { name: '门禁维保', counterparty: '安居智能', owner: '刘洋', dueDate: '2026-11-30', remindDays: 14 });
  await env.built.app.inject({ method: 'POST', url: `/api/contracts/${ids.handled}/handled` });
});
afterAll(async () => { await env?.close(); });

async function list(qs: string) {
  const r = await env.built.app.inject({ method: 'GET', url: `/api/contracts${qs}` });
  return r;
}
const idsOf = (body: { items: { id: number }[] }) => body.items.map((x) => x.id);

describe('合同列表搜索与筛选（AC10、FR-014～FR-017）', () => {
  it('按到期日期升序，含总数与分页信息', async () => {
    const b = (await list('')).json();
    expect(b).toMatchObject({ total: 4, page: 1, pageSize: 20 });
    expect(idsOf(b)).toEqual([ids.overdue, ids.handled, ids.soon, ids.notDue]);
  });

  it('关键字匹配名称、对方单位、负责人，不区分大小写', async () => {
    expect(idsOf((await list('?q=' + encodeURIComponent('保洁'))).json())).toEqual([ids.soon]);
    expect(idsOf((await list('?q=' + encodeURIComponent('印通'))).json())).toEqual([ids.overdue]);
    expect(idsOf((await list('?q=' + encodeURIComponent('刘洋'))).json())).toEqual([ids.handled]);
    expect(idsOf((await list('?q=alpha')).json())).toEqual([ids.notDue]);
    expect(idsOf((await list('?q=' + encodeURIComponent('  上海 '))).json())).toEqual([ids.overdue, ids.soon]);
  });

  it('% 与 _ 按字面匹配；空关键字不过滤', async () => {
    expect(idsOf((await list('?q=' + encodeURIComponent('%'))).json())).toEqual([ids.soon]);
    expect(idsOf((await list('?q=' + encodeURIComponent('_'))).json())).toEqual([ids.soon]);
    expect((await list('?q=' + encodeURIComponent('   '))).json().total).toBe(4);
  });

  it('四种状态筛选与组合', async () => {
    expect(idsOf((await list('?status=not_due')).json())).toEqual([ids.notDue]);
    expect(idsOf((await list('?status=due_soon')).json())).toEqual([ids.soon]);
    expect(idsOf((await list('?status=overdue')).json())).toEqual([ids.overdue]);
    expect(idsOf((await list('?status=handled')).json())).toEqual([ids.handled]);
    expect(idsOf((await list('?status=overdue&q=' + encodeURIComponent('上海'))).json())).toEqual([ids.overdue]);
    expect((await list('?status=handled&q=' + encodeURIComponent('上海'))).json().total).toBe(0);
  });

  it('非法参数 INVALID_QUERY', async () => {
    expect((await list('?status=foo')).json().error.code).toBe('INVALID_QUERY');
    expect((await list('?page=0')).statusCode).toBe(400);
    expect((await list('?page=abc')).statusCode).toBe(400);
  });

  it('每页 20 条与翻页', async () => {
    for (let i = 0; i < 21; i++) {
      await env.built.app.inject({ method: 'POST', url: '/api/contracts', payload: sample({ name: `分页合同${String(i).padStart(2, '0')}`, dueDate: '2028-01-01', counterparty: `分页单位${i}` }) });
    }
    const p1 = (await list('?q=' + encodeURIComponent('分页合同'))).json();
    expect(p1.total).toBe(21);
    expect(p1.items).toHaveLength(20);
    const p2 = (await list('?page=2&q=' + encodeURIComponent('分页合同'))).json();
    expect(p2.items).toHaveLength(1);
    expect(p2.page).toBe(2);
    expect((await list('?page=9&q=' + encodeURIComponent('分页合同'))).json().items).toHaveLength(0);
  });
});
