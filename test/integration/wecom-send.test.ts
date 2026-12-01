import { afterEach, describe, expect, it } from 'vitest';
import { sample, setupEnv, type TestEnv } from './helpers.js';

// 打真实的 dev 企业微信测试群机器人（宪章“测试与质量”）；不写模拟服务
const TOKEN = 'it-hooks-token';
const H = { 'x-test-hooks-token': TOKEN };
let envs: TestEnv[] = [];
afterEach(async () => {
  for (const e of envs) await e.close();
  envs = [];
});
async function env(now: string, config: Record<string, unknown> = {}) {
  const e = await setupEnv({ now, config: { testHooksToken: TOKEN, ...config } });
  envs.push(e);
  return e;
}
async function create(e: TestEnv, over: Record<string, unknown>) {
  const r = await e.built.app.inject({ method: 'POST', url: '/api/contracts', payload: sample({ confirmDuplicate: true, ...over }) });
  expect(r.statusCode).toBe(201);
  return r.json().id as number;
}
const today = async (e: TestEnv) => (await e.built.app.inject({ method: 'GET', url: '/api/today' })).json();
const messages = async (e: TestEnv, date: string) =>
  (await e.built.app.inject({ method: 'GET', url: `/api/test/runs/${date}/messages`, headers: H })).json().messages as {
    id: number; attemptNo: number; partNo: number; partTotal: number; status: string; errorCode: string | null;
    wecomErrcode: number | null; contractIds: number[]; body: string;
  }[];

describe('发到企业微信群（AC5、AC8、AC9）', () => {
  it('① 首发成功，消息与页面清单一致；② 再节拍与重启后不重复发送', async () => {
    const e = await env('2026-12-01T09:00:05+08:00');
    const a = await create(e, { name: '集成测试-已过期合同', counterparty: '集成测试甲公司', owner: '王敏', dueDate: '2026-11-20', remindDays: 30 });
    const b = await create(e, { name: '集成测试-快到期合同', counterparty: '集成测试乙公司', owner: '李娜', dueDate: '2026-12-03', remindDays: 7 });
    await create(e, { name: '集成测试-未到提醒期', counterparty: '集成测试丙公司', dueDate: '2027-12-01', remindDays: 7 });
    await e.built.scheduler.tick();
    const t = await today(e);
    expect(t.delivery).toMatchObject({ status: 'sent', sentCount: 2, attemptCount: 1, failureReason: null });
    expect(t.delivery.sentAt).toMatch(/^2026-12-01T09:00:05\+08:00$/);
    const ms = await messages(e, '2026-12-01');
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({ status: 'sent', wecomErrcode: 0, partNo: 1, partTotal: 1 });
    expect(ms[0].contractIds.sort()).toEqual(t.run.items.map((i: { contractId: number }) => i.contractId).sort());
    expect(ms[0].contractIds.sort()).toEqual([a, b].sort());
    expect(ms[0].body).toContain('• **集成测试-已过期合同**｜集成测试甲公司｜负责人：王敏｜到期：2026-11-20｜<font color="warning">已过期（已过 11 天）</font>');
    expect(ms[0].body).toContain('• **集成测试-快到期合同**｜集成测试乙公司｜负责人：李娜｜到期：2026-12-03｜<font color="comment">快到期（还剩 2 天）</font>');
    expect(ms[0].body).not.toContain('未到提醒期');

    await e.built.scheduler.tick();
    e.clock.advanceMinutes(30);
    await e.built.scheduler.tick();
    e.built = await e.restart();
    await e.built.scheduler.tick();
    expect(await messages(e, '2026-12-01')).toHaveLength(1);
    expect((await today(e)).delivery.status).toBe('sent');
  });

  it('③ 地址不可达 → 等待重试；恢复后第 10 分钟自动重试成功，去掉期间已处理的合同', async () => {
    const e = await env('2026-12-01T09:00:00+08:00');
    const a = await create(e, { name: '集成测试-重试A', counterparty: '重试单位A', dueDate: '2026-11-30', remindDays: 3 });
    const b = await create(e, { name: '集成测试-重试B', counterparty: '重试单位B', dueDate: '2026-12-01', remindDays: 3 });
    await e.built.app.inject({ method: 'PUT', url: '/api/test/wecom-fault', headers: H, payload: { mode: 'unreachable' } });
    await e.built.scheduler.tick();
    let t = await today(e);
    expect(t.delivery).toMatchObject({
      status: 'retrying', attemptCount: 1, failureReason: 'UNREACHABLE', failureReasonText: '群机器人地址暂时无法访问',
      lastAttemptAt: '2026-12-01T09:00:00+08:00', nextRetryAt: '2026-12-01T09:10:00+08:00', sentCount: 0,
    });
    let ms = await messages(e, '2026-12-01');
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({ status: 'failed', errorCode: 'UNREACHABLE', wecomErrcode: null });

    // 9 分钟后不重试
    e.clock.advanceMinutes(9);
    await e.built.scheduler.tick();
    expect((await today(e)).delivery.attemptCount).toBe(1);

    // 期间 A 已处理；地址恢复；第 10 分钟重试
    await e.built.app.inject({ method: 'POST', url: `/api/contracts/${a}/handled` });
    await e.built.app.inject({ method: 'PUT', url: '/api/test/wecom-fault', headers: H, payload: { mode: 'none' } });
    e.clock.advanceMinutes(1);
    await e.built.scheduler.tick();
    t = await today(e);
    expect(t.delivery).toMatchObject({ status: 'sent', attemptCount: 2, failureReason: null, nextRetryAt: null, sentCount: 1 });
    ms = await messages(e, '2026-12-01');
    expect(ms).toHaveLength(2);
    expect(ms[1]).toMatchObject({ attemptNo: 2, status: 'sent', wecomErrcode: 0, contractIds: [b] });
    expect(ms[1].body).not.toContain('集成测试-重试A');
    // 汇总行仍写整份清单的数字
    expect(ms[1].body).toContain('今日共 2 份合同需要处理');
  });

  it('③ 重试只发部分合同时，群消息小标题的数字等于下面实际列出的条数（验收退回意见 2）', async () => {
    const e = await env('2026-12-01T09:00:00+08:00');
    const ids: number[] = [];
    for (const [i, due] of ['2026-12-02', '2026-12-03', '2026-12-04'].entries()) {
      ids.push(await create(e, { name: `集成测试-小标题${i + 1}`, counterparty: `小标题单位${i + 1}`, dueDate: due, remindDays: 5 }));
    }
    await e.built.app.inject({ method: 'PUT', url: '/api/test/wecom-fault', headers: H, payload: { mode: 'unreachable' } });
    await e.built.scheduler.tick();
    await e.built.app.inject({ method: 'POST', url: `/api/contracts/${ids[0]}/handled` });
    await e.built.app.inject({ method: 'PUT', url: '/api/test/wecom-fault', headers: H, payload: { mode: 'none' } });
    e.clock.advanceMinutes(10);
    await e.built.scheduler.tick();
    const ms = await messages(e, '2026-12-01');
    expect(ms[1]).toMatchObject({ status: 'sent', wecomErrcode: 0, contractIds: [ids[1], ids[2]] });
    const lines = ms[1].body.split('\n');
    expect(lines[1]).toBe('今日共 3 份合同需要处理：已过期 0 份，快到期 3 份');
    expect(lines).toContain('**快到期（2）**');
    expect(lines.filter((l) => l.startsWith('• '))).toHaveLength(2);
    expect(ms[1].body).not.toContain('**快到期（3）**');
  });

  it('③ 重试前清单中的合同都已处理 → 无需发送', async () => {
    const e = await env('2026-12-01T09:00:00+08:00');
    const a = await create(e, { name: '集成测试-全部处理', counterparty: '单位X', dueDate: '2026-11-30', remindDays: 3 });
    await e.built.app.inject({ method: 'PUT', url: '/api/test/wecom-fault', headers: H, payload: { mode: 'unreachable' } });
    await e.built.scheduler.tick();
    await e.built.app.inject({ method: 'POST', url: `/api/contracts/${a}/handled` });
    await e.built.scheduler.tick(); // 已没有待发：立即结束重试
    const t = await today(e);
    expect(t.delivery).toMatchObject({ status: 'nothing_to_send', nextRetryAt: null });
    expect(await messages(e, '2026-12-01')).toHaveLength(1);
  });

  it('当天最后一次重试超过 23:59:59 → 放弃，次日按次日清单发送（A8）', async () => {
    const e = await env('2026-12-01T23:55:00+08:00');
    await create(e, { name: '集成测试-当天放弃', counterparty: '单位Y', dueDate: '2026-11-30', remindDays: 3 });
    await e.built.app.inject({ method: 'PUT', url: '/api/test/wecom-fault', headers: H, payload: { mode: 'unreachable' } });
    await e.built.scheduler.tick();
    expect((await today(e)).delivery).toMatchObject({ status: 'abandoned', nextRetryAt: null, failureReason: 'UNREACHABLE' });
    expect(e.logs.some((l) => l.includes('"event":"daily_send_abandoned"'))).toBe(true);
  });

  it('④ key 无效 → 企业微信真实返回 93000 → REJECTED', async () => {
    const base = (await import('./helpers.js')).baseConfig();
    const e = await env('2026-12-01T09:00:00+08:00', { wecom: { host: base.wecom.host, key: 'invalid-key-for-integration-test' } });
    await create(e, { name: '集成测试-无效key', counterparty: '单位Z', dueDate: '2026-11-30', remindDays: 3 });
    await e.built.scheduler.tick();
    const t = await today(e);
    expect(t.delivery).toMatchObject({ status: 'retrying', failureReason: 'REJECTED', failureReasonText: '群机器人拒绝了消息（错误码 93000）' });
    expect(JSON.stringify(t)).not.toContain('invalid-key-for-integration-test');
  });

  it('⑤ 约 60 份合同拆成多条，全部被企业微信接受；特殊符号转义（H2、H3）', async () => {
    const e = await env('2026-12-01T09:00:00+08:00');
    const created: number[] = [];
    created.push(await create(e, { name: '符号*加粗*_下划线_[链接](x) #标题 <b>&', counterparty: '反斜杠\\单位`代码`', owner: '王*敏', dueDate: '2026-11-25', remindDays: 3 }));
    for (let i = 0; i < 59; i++) {
      created.push(await create(e, {
        name: `集成测试拆分合同第${i + 1}份（较长的合同名称用于测试企业微信消息长度上限）`,
        counterparty: `集成测试拆分对方单位有限责任公司第${i + 1}号`,
        owner: `负责人${i % 7}`, dueDate: i % 2 ? '2026-11-20' : '2026-12-10', remindDays: 30,
      }));
    }
    await e.built.scheduler.tick();
    const t = await today(e);
    expect(t.delivery).toMatchObject({ status: 'sent', sentCount: 60 });
    const ms = await messages(e, '2026-12-01');
    expect(ms.length).toBeGreaterThan(1);
    for (const m of ms) {
      expect(m).toMatchObject({ status: 'sent', wecomErrcode: 0, partTotal: ms.length });
      expect(Buffer.byteLength(m.body, 'utf8')).toBeLessThanOrEqual(4096);
    }
    const all = ms.flatMap((m) => m.contractIds);
    expect(all.length).toBe(60);
    expect(new Set(all)).toEqual(new Set(created));
    expect(ms.map((m) => m.body).join('\n')).toContain('符号\\*加粗\\*\\_下划线\\_\\[链接\\](x) \\#标题 &lt;b&gt;&amp;');
  });

  it('⑥ 启动恢复：中途退出留下的“发送中”记为不确定，不重发', async () => {
    const e = await env('2026-12-01T09:00:00+08:00', { wecom: { host: '', key: '' } });
    const a = await create(e, { name: '集成测试-中断', counterparty: '单位W', dueDate: '2026-11-30', remindDays: 3 });
    await e.built.scheduler.tick(); // 未配置 → retrying，条目 pending
    // 模拟“已占用、请求已发出、确认前进程退出”
    const m = await e.pool.query<{ id: number }>(
      `INSERT INTO outbound_messages (run_date, attempt_no, part_no, part_total, body, status, created_at)
       VALUES ('2026-12-01', 2, 1, 1, 'x', 'sending', now()) RETURNING id`,
    );
    await e.pool.query(`UPDATE daily_run_items SET delivery = 'sending', message_id = $1 WHERE contract_id = $2`, [m.rows[0].id, a]);
    e.built = await e.restart();
    expect(e.logs.some((l) => l.includes('"event":"wecom_send_uncertain"'))).toBe(true);
    await e.built.scheduler.tick();
    const t = await today(e);
    expect(t.delivery.status).toBe('sent');
    const ms = await messages(e, '2026-12-01');
    expect(ms.map((x) => x.status)).toEqual(['uncertain']);
  });
  it('⑦ 确认结果时数据库出错（进程未重启）：下一节拍把“发送中”记为不确定，状态为已发送且不重发', async () => {
    const e = await env('2026-12-01T09:00:00+08:00');
    const a = await create(e, { name: '集成测试-确认失败', counterparty: '单位Q', dueDate: '2026-11-30', remindDays: 3 });
    // 群机器人调用返回后，让下一次取数据库连接失败一次（模拟网络短暂中断，confirm 抛出）
    const sender = e.built.sender;
    const realSend = sender.send.bind(sender);
    sender.send = async (content: string) => {
      const r = await realSend(content);
      const realConnect = e.pool.connect.bind(e.pool);
      (e.pool as unknown as { connect: () => Promise<unknown> }).connect = async () => {
        (e.pool as unknown as { connect: typeof realConnect }).connect = realConnect;
        throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
      };
      return r;
    };
    await expect(e.built.scheduler.tick()).rejects.toThrow();
    sender.send = realSend;
    expect((await messages(e, '2026-12-01')).map((x) => x.status)).toEqual(['sending']);

    await e.built.scheduler.tick();
    const t = await today(e);
    expect(t.delivery.status).toBe('sent');
    expect(t.delivery.attemptCount).toBe(1);
    const ms = await messages(e, '2026-12-01');
    expect(ms.map((x) => x.status)).toEqual(['uncertain']);
    expect(ms[0].contractIds).toEqual([a]);
    expect(e.logs.filter((l) => l.includes('"event":"wecom_send_uncertain"'))).toHaveLength(1);
    // 再节拍、重启后也不重发
    e.clock.advanceMinutes(30);
    await e.built.scheduler.tick();
    e.built = await e.restart();
    await e.built.scheduler.tick();
    expect(await messages(e, '2026-12-01')).toHaveLength(1);
    expect((await today(e)).delivery.status).toBe('sent');
  });

  it('⑧ 启动恢复后按第 4 步重算当天状态（不等下一节拍）', async () => {
    const e = await env('2026-12-01T09:00:00+08:00', { wecom: { host: '', key: '' } });
    const a = await create(e, { name: '集成测试-恢复重算', counterparty: '单位R', dueDate: '2026-11-30', remindDays: 3 });
    await e.built.scheduler.tick(); // 未配置 → retrying
    const m = await e.pool.query<{ id: number }>(
      `INSERT INTO outbound_messages (run_date, attempt_no, part_no, part_total, body, status, created_at)
       VALUES ('2026-12-01', 2, 1, 1, 'x', 'sending', now()) RETURNING id`,
    );
    await e.pool.query(`UPDATE daily_run_items SET delivery = 'sending', message_id = $1 WHERE contract_id = $2`, [m.rows[0].id, a]);
    e.built = await e.restart();
    const t = await today(e);
    expect(t.delivery.status).toBe('sent');
    expect(t.delivery.attemptCount).toBe(2);
    expect(t.delivery.failureReason).toBeNull();
  });
});
