import { expect, request, type APIRequestContext } from '@playwright/test';

export const BASE_URL = process.env.AIDH_SERVICE_WEB_URL ?? '';
const TOKEN = process.env.AIDH_SECRET_TEST_HOOKS_TOKEN ?? '';
if (!BASE_URL) throw new Error('AIDH_SERVICE_WEB_URL is required');
if (!TOKEN) throw new Error('AIDH_SECRET_TEST_HOOKS_TOKEN is required');

/** 本次运行的编号；自造合同的名称都以 E2E-<编号>- 开头 */
export const RUN = Date.now().toString(36);
export const PREFIX = `E2E-${RUN}-`;

export interface Contract {
  id: number; name: string; counterparty: string; owner: string; dueDate: string; remindDays: number;
  status: string; statusText: string; handled: boolean;
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 远期模拟日期：2200 年以后，按运行时刻（秒）取不同的起点，避免与真实日期和上一轮冲突（plan §6.3）。
 * 同一运行中每次调用向后错开 10 天。
 */
const simBase = addDays('2200-01-01', Math.floor(Date.now() / 1000) % 250_000);
let simCounter = 0;
export function nextSimDate(): string {
  simCounter += 1;
  return addDays(simBase, simCounter * 10);
}

export class Backend {
  private usedDates = new Set<string>();
  private createdIds = new Set<number>();
  private constructor(public api: APIRequestContext, public hooks: APIRequestContext) {}

  static async create(): Promise<Backend> {
    const api = await request.newContext({ baseURL: BASE_URL, ignoreHTTPSErrors: true });
    const hooks = await request.newContext({ baseURL: BASE_URL, ignoreHTTPSErrors: true, extraHTTPHeaders: { 'x-test-hooks-token': TOKEN } });
    return new Backend(api, hooks);
  }

  async createContract(c: { name: string; counterparty: string; owner: string; dueDate: string; remindDays: number }): Promise<Contract> {
    const r = await this.api.post('/api/contracts', { data: { ...c, name: PREFIX + c.name, confirmDuplicate: true } });
    expect(r.status(), await r.text()).toBe(201);
    const body = (await r.json()) as Contract;
    this.createdIds.add(body.id);
    return body;
  }

  track(id: number): void {
    this.createdIds.add(id);
  }

  async markHandled(id: number): Promise<void> {
    const r = await this.api.post(`/api/contracts/${id}/handled`);
    expect(r.status(), await r.text()).toBe(200);
  }

  async getContract(id: number): Promise<Contract | null> {
    const r = await this.api.get(`/api/contracts/${id}`);
    return r.status() === 200 ? ((await r.json()) as Contract) : null;
  }

  async freeze(date: string, time: string): Promise<void> {
    this.usedDates.add(date);
    const r = await this.hooks.put('/api/test/clock', { data: { now: `${date}T${time}+08:00` } });
    expect(r.status(), await r.text()).toBe(200);
  }

  async tick() {
    const r = await this.hooks.post('/api/test/scheduler/tick');
    expect(r.status(), await r.text()).toBe(200);
    return r.json();
  }

  async today() {
    return (await this.api.get('/api/today')).json();
  }

  async fault(mode: 'none' | 'unreachable'): Promise<void> {
    const r = await this.hooks.put('/api/test/wecom-fault', { data: { mode } });
    expect(r.status()).toBe(200);
  }

  async messages(date: string): Promise<{ id: number; attemptNo: number; status: string; wecomErrcode: number | null; contractIds: number[]; body: string }[]> {
    const r = await this.hooks.get(`/api/test/runs/${date}/messages`);
    expect(r.status()).toBe(200);
    return (await r.json()).messages;
  }

  async exitAndWaitRestart(): Promise<void> {
    const r = await this.hooks.post('/api/test/exit');
    expect(r.status()).toBe(202);
    // 等进程退出，再等平台把它重新拉起来（最多 120 秒）
    const deadline = Date.now() + 120_000;
    let sawDown = false;
    while (Date.now() < deadline) {
      await new Promise((res) => setTimeout(res, 1_000));
      try {
        const h = await this.api.get('/healthz', { timeout: 3_000 });
        if (h.status() === 200 && sawDown) return;
        if (h.status() !== 200) sawDown = true;
      } catch {
        sawDown = true;
      }
    }
    throw new Error('service did not come back within 120s after exit');
  }

  /** 清理：删除自造合同、模拟日期的清单与发送记录，恢复时钟与故障开关 */
  async cleanup(): Promise<void> {
    await this.hooks.delete('/api/test/clock').catch(() => undefined);
    await this.hooks.put('/api/test/wecom-fault', { data: { mode: 'none' } }).catch(() => undefined);
    for (const d of this.usedDates) await this.hooks.delete(`/api/test/runs/${d}`).catch(() => undefined);
    this.usedDates.clear();
    // 自造合同：按记录的编号删除，再按前缀兜底
    for (const id of this.createdIds) await this.api.delete(`/api/contracts/${id}`).catch(() => undefined);
    this.createdIds.clear();
    for (let i = 0; i < 20; i++) {
      const r = await this.api.get(`/api/contracts?q=${encodeURIComponent(PREFIX)}`).catch(() => null);
      const items = r ? ((await r.json()).items as Contract[]) : [];
      if (!items.length) break;
      for (const c of items) await this.api.delete(`/api/contracts/${c.id}`).catch(() => undefined);
    }
  }

  async dispose(): Promise<void> {
    await this.api.dispose();
    await this.hooks.dispose();
  }
}

/** 真实的“今天”（北京时间） */
export function realToday(): string {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
}
