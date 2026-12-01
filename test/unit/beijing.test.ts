import { describe, expect, it } from 'vitest';
import {
  addDays, beijingDate, beijingInstant, diffDays, endOfBeijingDay, formatBeijing, isValidDate, weekdayOf,
  beijingTimeOfDay,
} from '../../src/time/beijing.js';

describe('北京日历日（A6）', () => {
  it('UTC 23:30 已是北京次日', () => {
    expect(beijingDate(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01');
    expect(beijingDate(new Date('2026-11-30T15:59:59Z'))).toBe('2026-11-30');
    expect(beijingDate(new Date('2026-11-30T16:00:00Z'))).toBe('2026-12-01');
  });

  it('日期加减跨月、跨年、闰年', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDays('2026-12-01', -365)).toBe('2025-12-01');
  });

  it('日期差', () => {
    expect(diffDays('2026-12-01', '2026-11-20')).toBe(11);
    expect(diffDays('2026-11-20', '2026-12-01')).toBe(-11);
    expect(diffDays('2027-01-01', '2026-12-31')).toBe(1);
  });

  it('星期', () => {
    expect(weekdayOf('2026-12-01')).toBe('周二');
    expect(weekdayOf('2026-12-06')).toBe('周日');
  });

  it('北京时刻与格式', () => {
    const t = beijingInstant('2026-12-01', '09:00');
    expect(t.toISOString()).toBe('2026-12-01T01:00:00.000Z');
    expect(formatBeijing(t)).toBe('2026-12-01T09:00:00+08:00');
    expect(endOfBeijingDay('2026-12-01').toISOString()).toBe('2026-12-01T15:59:59.000Z');
    expect(beijingTimeOfDay(new Date('2026-12-01T01:30:05Z'))).toBe('09:30:05');
  });

  it('日期格式校验', () => {
    expect(isValidDate('2026-12-01')).toBe(true);
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('2026-2-3')).toBe(false);
    expect(isValidDate('abc')).toBe(false);
    expect(isValidDate('0000-01-01')).toBe(false);
  });
});
