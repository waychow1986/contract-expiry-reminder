import { describe, expect, it } from 'vitest';
import { computeStatus } from '../../src/domain/contract-status.js';

const today = '2026-12-01';
const c = (dueDate: string, remindDays: number, handled = false) => ({ dueDate, remindDays, handled });

describe('合同状态（第 3 节术语、AC3、AC4、A5、A6）', () => {
  it('到期前 N+1 天为未到提醒期', () => {
    const s = computeStatus(c('2026-12-31', 29), today);
    expect(s.status).toBe('not_due');
    expect(s.statusText).toBe('未到提醒期');
    expect(s.daysLeft).toBeNull();
    expect(s.remindStartDate).toBe('2026-12-02');
  });

  it('到期前 N 天进入快到期（还剩 N 天）', () => {
    const s = computeStatus(c('2026-12-31', 30), today);
    expect(s).toMatchObject({ status: 'due_soon', daysLeft: 30, daysOverdue: null, statusText: '快到期（还剩 30 天）' });
  });

  it('到期当天为“还剩 0 天”，次日为“已过 1 天”', () => {
    expect(computeStatus(c('2026-12-01', 15), today)).toMatchObject({ status: 'due_soon', daysLeft: 0, statusText: '快到期（还剩 0 天）' });
    expect(computeStatus(c('2026-11-30', 15), today)).toMatchObject({ status: 'overdue', daysOverdue: 1, statusText: '已过期（已过 1 天）' });
  });

  it('N=0 只在到期当天及之后提醒', () => {
    expect(computeStatus(c('2026-12-02', 0), today).status).toBe('not_due');
    expect(computeStatus(c('2026-12-01', 0), today).status).toBe('due_soon');
    expect(computeStatus(c('2026-11-20', 0), today)).toMatchObject({ status: 'overdue', daysOverdue: 11, statusText: '已过期（已过 11 天）' });
  });

  it('已处理优先于其他状态', () => {
    for (const due of ['2026-11-01', '2026-12-01', '2027-06-01']) {
      expect(computeStatus(c(due, 30, true), today)).toMatchObject({ status: 'handled', statusText: '已处理', daysLeft: null, daysOverdue: null });
    }
  });
});
