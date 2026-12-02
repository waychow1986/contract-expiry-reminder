import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { computeStatus, reminderText } from '../../domain/contract-status.js';
import { RunsRepo, type RunRow } from '../../repo/runs-repo.js';
import { formatBeijing, weekdayOf } from '../../time/beijing.js';
import { failureReasonText } from '../../wecom/wecom-errors.js';

const iso = (d: Date | null) => (d ? formatBeijing(d) : null);

/** 今日提醒（plan §3.2 Today、FR-021、FR-022、FR-026、FR-032） */
export async function buildToday(ctx: AppContext) {
  const runs = new RunsRepo(ctx.pool);
  const today = ctx.today();
  const run = await runs.get(today);
  const totalContracts = await ctx.contracts.count();
  const base = { date: today, weekday: weekdayOf(today), checkTime: ctx.config.checkTime, totalContracts };
  if (!run) {
    return {
      ...base,
      run: null,
      delivery: {
        status: 'pending_check', sentAt: null, sentCount: 0, attemptCount: 0, lastAttemptAt: null,
        failureReason: null, failureReasonText: null, nextRetryAt: null,
      },
    };
  }
  const rows = await runs.items(today);
  const items = rows.map((r) => {
    const cur = computeStatus({ dueDate: r.c_due_date, remindDays: r.c_remind_days, handled: r.c_handled }, today);
    return {
      contractId: r.contract_id, name: r.name, counterparty: r.counterparty, owner: r.owner, dueDate: r.due_date,
      category: r.category, days: r.days, statusText: reminderText(r.category, r.days),
      handledNow: r.c_handled, canMarkHandled: cur.status === 'due_soon' || cur.status === 'overdue',
    };
  });
  const overdue = items.filter((i) => i.category === 'overdue').length;
  return {
    ...base,
    checkTime: run.check_time,
    run: {
      generatedAt: formatBeijing(run.generated_at),
      counts: { total: items.length, overdue, dueSoon: items.length - overdue },
      items,
    },
    delivery: delivery(run, rows.filter((r) => r.delivery === 'sent').length),
  };
}

function delivery(run: RunRow, sentCount: number) {
  const failing = run.send_status === 'retrying' || run.send_status === 'abandoned';
  return {
    status: run.send_status,
    sentAt: iso(run.sent_at),
    sentCount,
    attemptCount: run.attempt_count,
    lastAttemptAt: iso(run.last_attempt_at),
    failureReason: failing ? run.last_error_code : null,
    failureReasonText: failing ? failureReasonText(run.last_error_code, run.last_wecom_errcode) : null,
    nextRetryAt: run.send_status === 'retrying' ? iso(run.next_retry_at) : null,
  };
}

export function todayRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/today', async () => buildToday(ctx));
}
