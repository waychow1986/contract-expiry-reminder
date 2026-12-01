import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseConfig, sample, setupEnv, type TestEnv } from './helpers.js';

// 日志不含合同内容、搜索关键字、群机器人 key 与 webhook 路径（SEC-1、SEC-2、宪章·安全与隐私）
let env: TestEnv;
const realKey = baseConfig().wecom.key;
beforeAll(async () => { env = await setupEnv({ now: '2026-12-01T09:00:00+08:00', config: { testHooksToken: 'log-token' } }); });
afterAll(async () => { await env?.close(); });

describe('日志隐私（SEC-1、SEC-2）', () => {
  it('完整流程的全部日志行不含敏感内容', async () => {
    const app = env.built.app;
    const c = (await app.inject({ method: 'POST', url: '/api/contracts', payload: sample({ name: '日志隐私合同名称', counterparty: '日志隐私对方单位', owner: '日志负责人', dueDate: '2026-11-30', remindDays: 3 }) })).json();
    await app.inject({ method: 'GET', url: '/api/contracts?q=' + encodeURIComponent('秘密搜索词') });
    await app.inject({ method: 'PUT', url: `/api/contracts/${c.id}`, payload: sample({ name: '日志隐私合同名称2', counterparty: '日志隐私对方单位', owner: '日志负责人', dueDate: '2026-11-30', remindDays: 3 }) });
    await app.inject({ method: 'POST', url: '/api/contracts', payload: { name: '日志校验失败名称' } });
    await env.built.scheduler.tick(); // 真实发送成功
    await app.inject({ method: 'PUT', url: '/api/test/wecom-fault', headers: { 'x-test-hooks-token': 'log-token' }, payload: { mode: 'unreachable' } });
    await app.inject({ method: 'POST', url: '/api/contracts', payload: sample({ name: '日志隐私第二份', counterparty: '某单位', dueDate: '2026-11-30', remindDays: 3 }) });
    // 无效 key 的失败路径
    env.built = await env.restart({ wecom: { host: baseConfig().wecom.host, key: 'log-test-invalid-key' }, testHooksToken: 'log-token' });
    env.clock.set('2026-12-02T09:00:00+08:00');
    await env.built.app.inject({ method: 'PUT', url: '/api/test/wecom-fault', headers: { 'x-test-hooks-token': 'log-token' }, payload: { mode: 'none' } });
    await env.built.scheduler.tick();

    const all = env.logs.join('');
    expect(env.logs.length).toBeGreaterThan(5);
    expect(all).toContain('"event":"wecom_send_ok"');
    expect(all).toContain('"event":"wecom_send_failed"');
    for (const s of ['日志隐私合同名称', '日志隐私对方单位', '日志负责人', '秘密搜索词', encodeURIComponent('秘密搜索词'), '日志校验失败名称', 'log-test-invalid-key', 'webhook', 'log-token']) {
      expect(all, s).not.toContain(s);
    }
    if (realKey) expect(all).not.toContain(realKey);
    // 每行都是 JSON，level 为字符串标签
    for (const line of env.logs) {
      const j = JSON.parse(line);
      expect(typeof j.level).toBe('string');
    }
  });
});
