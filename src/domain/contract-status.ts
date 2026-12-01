import { addDays, diffDays } from '../time/beijing.js';

export type ContractStatus = 'not_due' | 'due_soon' | 'overdue' | 'handled';
export const CONTRACT_STATUSES: readonly ContractStatus[] = ['not_due', 'due_soon', 'overdue', 'handled'];

export interface StatusInput {
  dueDate: string;
  remindDays: number;
  handled: boolean;
}

export interface StatusResult {
  status: ContractStatus;
  daysLeft: number | null;
  daysOverdue: number | null;
  statusText: string;
  remindStartDate: string;
}

/** 按“今天”（北京日历日）判定合同状态（spec 第 3 节、D-1）。与 SQL 中的判定表达式保持一致。 */
export function computeStatus(c: StatusInput, today: string): StatusResult {
  const remindStartDate = addDays(c.dueDate, -c.remindDays);
  if (c.handled) {
    return { status: 'handled', daysLeft: null, daysOverdue: null, statusText: '已处理', remindStartDate };
  }
  if (today < remindStartDate) {
    return { status: 'not_due', daysLeft: null, daysOverdue: null, statusText: '未到提醒期', remindStartDate };
  }
  if (today > c.dueDate) {
    const n = diffDays(today, c.dueDate);
    return { status: 'overdue', daysLeft: null, daysOverdue: n, statusText: `已过期（已过 ${n} 天）`, remindStartDate };
  }
  const n = diffDays(c.dueDate, today);
  return { status: 'due_soon', daysLeft: n, daysOverdue: null, statusText: `快到期（还剩 ${n} 天）`, remindStartDate };
}

export function reminderText(category: 'overdue' | 'due_soon', days: number): string {
  return category === 'overdue' ? `已过期（已过 ${days} 天）` : `快到期（还剩 ${days} 天）`;
}
