import { describe, expect, it } from 'vitest';
import { nextRetry, RETRY_INTERVAL_MINUTES } from '../../src/daily/retry-schedule.js';

describe('重试时刻（AC9、A8、R10）', () => {
  it('每 10 分钟一次', () => {
    expect(RETRY_INTERVAL_MINUTES).toBe(10);
    const r = nextRetry(new Date('2026-12-01T09:30:05+08:00'), '2026-12-01');
    expect(r).toEqual({ status: 'retrying', nextRetryAt: new Date('2026-12-01T09:40:05+08:00') });
  });

  it('下次重试不晚于当天 23:59:59 时仍重试', () => {
    expect(nextRetry(new Date('2026-12-01T23:49:59+08:00'), '2026-12-01').status).toBe('retrying');
  });

  it('超过当天 23:59:59 时放弃', () => {
    expect(nextRetry(new Date('2026-12-01T23:50:00+08:00'), '2026-12-01')).toEqual({ status: 'abandoned', nextRetryAt: null });
  });
});
