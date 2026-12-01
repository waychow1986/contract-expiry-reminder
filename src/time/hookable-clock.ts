import type { Pool } from '../db/pool.js';
import type { Clock } from './clock.js';

/** 冻结在设置后 30 分钟（按真实时间）自动失效（plan §6.3、RK4） */
export const FREEZE_TTL_MS = 30 * 60_000;

/**
 * 测试钩子开启时使用的时钟：可被冻结到指定时刻（存 test_settings，重启后保持）。
 */
export class HookableClock implements Clock {
  private frozen: { at: Date; expiresAt: number } | null = null;

  constructor(
    private base: Clock,
    private realNow: () => number = () => Date.now(),
  ) {}

  now(): Date {
    if (this.frozen && this.realNow() < this.frozen.expiresAt) return new Date(this.frozen.at.getTime());
    return this.base.now();
  }

  async load(pool: Pool): Promise<void> {
    const r = await pool.query<{ value: { at: string; expiresAt: number } }>(`SELECT value FROM test_settings WHERE key = 'clock'`);
    const v = r.rows[0]?.value;
    this.frozen = v ? { at: new Date(v.at), expiresAt: v.expiresAt } : null;
  }

  async freeze(pool: Pool, at: Date): Promise<void> {
    const v = { at: at.toISOString(), expiresAt: this.realNow() + FREEZE_TTL_MS };
    await pool.query(
      `INSERT INTO test_settings (key, value, updated_at) VALUES ('clock', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [JSON.stringify(v)],
    );
    this.frozen = { at, expiresAt: v.expiresAt };
  }

  async unfreeze(pool: Pool): Promise<void> {
    await pool.query(`DELETE FROM test_settings WHERE key = 'clock'`);
    this.frozen = null;
  }
}
