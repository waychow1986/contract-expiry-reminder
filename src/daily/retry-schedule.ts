import { endOfBeijingDay } from '../time/beijing.js';

export const RETRY_INTERVAL_MINUTES = 10;

/** 发送失败后的下一次重试：上次尝试 + 10 分钟；超过当天 23:59:59 则放弃（FR-031、A8） */
export function nextRetry(lastAttemptAt: Date, runDate: string): { status: 'retrying' | 'abandoned'; nextRetryAt: Date | null } {
  const next = new Date(lastAttemptAt.getTime() + RETRY_INTERVAL_MINUTES * 60_000);
  if (next.getTime() > endOfBeijingDay(runDate).getTime()) return { status: 'abandoned', nextRetryAt: null };
  return { status: 'retrying', nextRetryAt: next };
}
