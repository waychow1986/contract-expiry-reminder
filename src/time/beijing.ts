// 北京时间（固定 UTC+8，中国不实行夏令时）的日历日计算，不依赖容器时区（意图假设 A6）。
const OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 某一时刻在北京时间的日历日 YYYY-MM-DD */
export function beijingDate(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** 某一时刻在北京时间的 HH:MM:SS */
export function beijingTimeOfDay(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(11, 19);
}

function dateToUtcMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function addDays(date: string, n: number): string {
  return new Date(dateToUtcMs(date) + n * DAY_MS).toISOString().slice(0, 10);
}

/** a − b 的天数 */
export function diffDays(a: string, b: string): number {
  return Math.round((dateToUtcMs(a) - dateToUtcMs(b)) / DAY_MS);
}

export function weekdayOf(date: string): string {
  return WEEKDAYS[new Date(dateToUtcMs(date)).getUTCDay()];
}

/** 北京日历日 date 的 time（HH:MM 或 HH:MM:SS）对应的时刻 */
export function beijingInstant(date: string, time: string): Date {
  const t = time.length === 5 ? `${time}:00` : time;
  return new Date(Date.parse(`${date}T${t}+08:00`));
}

/** 北京日历日当天 23:59:59 */
export function endOfBeijingDay(date: string): Date {
  return beijingInstant(date, '23:59:59');
}

/** ISO 8601，带 +08:00，精确到秒 */
export function formatBeijing(instant: Date): string {
  const s = new Date(instant.getTime() + OFFSET_MS).toISOString();
  return `${s.slice(0, 19)}+08:00`;
}

export function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(`${s}T00:00:00Z`);
  if (Number.isNaN(ms)) return false;
  if (s < '0001-01-01') return false;
  return new Date(ms).toISOString().slice(0, 10) === s;
}
