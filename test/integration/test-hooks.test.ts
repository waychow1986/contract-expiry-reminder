import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupEnv, type TestEnv } from './helpers.js';

let env: TestEnv;
let exited = 0;
beforeAll(async () => {
  env = await setupEnv({ config: { testHooksToken: 'secret-token' }, exit: () => { exited++; } });
});
afterAll(async () => { await env?.close(); });
const H = { 'x-test-hooks-token': 'secret-token' };

describe('测试钩子（plan §6.3）', () => {
  it('令牌不对一律 404', async () => {
    for (const headers of [{}, { 'x-test-hooks-token': 'wrong' }]) {
      const r = await env.built.app.inject({ method: 'PUT', url: '/api/test/clock', headers, payload: { now: '2201-03-04T08:59:00+08:00' } });
      expect(r.statusCode).toBe(404);
    }
  });

  it('冻结与恢复服务端时间；重启后保持', async () => {
    const r = await env.built.app.inject({ method: 'PUT', url: '/api/test/clock', headers: H, payload: { now: '2201-03-04T08:59:00+08:00' } });
    expect(r.json()).toEqual({ now: '2201-03-04T08:59:00+08:00', today: '2201-03-04' });
    expect((await env.built.app.inject({ method: 'GET', url: '/api/clock' })).json().today).toBe('2201-03-04');
    env.built = await env.restart();
    expect((await env.built.app.inject({ method: 'GET', url: '/api/clock' })).json().today).toBe('2201-03-04');
    const tick = await env.built.app.inject({ method: 'POST', url: '/api/test/scheduler/tick', headers: H });
    expect(tick.json()).toMatchObject({ date: '2201-03-04', run: null, delivery: { status: 'pending_check' } });
    expect((await env.built.app.inject({ method: 'DELETE', url: '/api/test/clock', headers: H })).statusCode).toBe(204);
    expect((await env.built.app.inject({ method: 'GET', url: '/api/clock' })).json().today).toBe('2026-12-01');
  });

  it('清理模拟日期的清单；真实今天 409', async () => {
    await env.built.app.inject({ method: 'PUT', url: '/api/test/clock', headers: H, payload: { now: '2201-03-04T09:00:00+08:00' } });
    await env.built.app.inject({ method: 'POST', url: '/api/test/scheduler/tick', headers: H });
    expect((await env.built.app.inject({ method: 'GET', url: '/api/today' })).json().run).not.toBeNull();
    expect((await env.built.app.inject({ method: 'DELETE', url: '/api/test/runs/2201-03-04', headers: H })).statusCode).toBe(204);
    expect((await env.built.app.inject({ method: 'GET', url: '/api/today' })).json().run).toBeNull();
    const realToday = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    expect((await env.built.app.inject({ method: 'DELETE', url: `/api/test/runs/${realToday}`, headers: H })).statusCode).toBe(409);
    await env.built.app.inject({ method: 'DELETE', url: '/api/test/clock', headers: H });
  });

  it('exit 返回 202 并退出进程', async () => {
    const r = await env.built.app.inject({ method: 'POST', url: '/api/test/exit', headers: H });
    expect(r.statusCode).toBe(202);
    await new Promise((res) => setTimeout(res, 400));
    expect(exited).toBe(1);
  });
});
