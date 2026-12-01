import { withTransaction, type Pool } from '../db/pool.js';
import { beijingDate, beijingInstant } from '../time/beijing.js';

/**
 * 当天清单的原子生成（plan §5.1、AC3、FR-018～FR-020、A2、R9）。
 * 到检查时间且当天还没有清单时，在一个事务中写入 daily_runs 与清单快照；
 * 主键冲突说明已生成（重启、并发、重复执行），什么也不做。
 * 返回是否本次新生成。
 */
export async function generateRunIfDue(pool: Pool, now: Date, checkTime: string): Promise<{ generated: boolean; runDate: string; count: number }> {
  const today = beijingDate(now);
  if (now.getTime() < beijingInstant(today, checkTime).getTime()) return { generated: false, runDate: today, count: 0 };
  return withTransaction(pool, async (c) => {
    const ins = await c.query(
      `INSERT INTO daily_runs (run_date, generated_at, check_time, send_status, updated_at)
       VALUES ($1, $2, $3, 'sending', $2) ON CONFLICT (run_date) DO NOTHING RETURNING run_date`,
      [today, now, checkTime],
    );
    if (ins.rowCount === 0) return { generated: false, runDate: today, count: 0 };
    const items = await c.query(
      `INSERT INTO daily_run_items (run_date, contract_id, name, counterparty, owner, due_date, remind_days, category, days)
       SELECT $1::date, id, name, counterparty, owner, due_date, remind_days,
              CASE WHEN $1::date > due_date THEN 'overdue' ELSE 'due_soon' END,
              CASE WHEN $1::date > due_date THEN $1::date - due_date ELSE due_date - $1::date END
       FROM contracts WHERE NOT handled AND $1::date >= due_date - remind_days`,
      [today],
    );
    const count = items.rowCount ?? 0;
    if (count === 0) {
      await c.query(`UPDATE daily_runs SET send_status = 'no_reminders' WHERE run_date = $1`, [today]);
    }
    return { generated: true, runDate: today, count };
  });
}
