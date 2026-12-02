import type { Pool, PoolClient } from '../db/pool.js';

export type SendStatus = 'sending' | 'sent' | 'no_reminders' | 'retrying' | 'nothing_to_send' | 'abandoned';

export interface RunRow {
  run_date: string;
  generated_at: Date;
  check_time: string;
  send_status: SendStatus;
  attempt_count: number;
  last_attempt_at: Date | null;
  last_error_code: string | null;
  last_wecom_errcode: number | null;
  next_retry_at: Date | null;
  sent_at: Date | null;
  updated_at: Date;
}

export interface RunItemRow {
  run_date: string;
  contract_id: number;
  name: string;
  counterparty: string;
  owner: string;
  due_date: string;
  remind_days: number;
  category: 'overdue' | 'due_soon';
  days: number;
  delivery: 'pending' | 'sending' | 'sent';
  message_id: number | null;
}

/** 清单排序：已过期在前、过期天数多的在前；快到期在后、剩余天数少的在前；同序按合同编号（R13） */
export const ITEM_ORDER = `CASE WHEN i.category = 'overdue' THEN 0 ELSE 1 END,
  CASE WHEN i.category = 'overdue' THEN -i.days ELSE i.days END, i.contract_id`;

type Q = Pool | PoolClient;

export class RunsRepo {
  constructor(private pool: Pool) {}

  async get(runDate: string, q: Q = this.pool): Promise<RunRow | null> {
    const r = await q.query<RunRow>('SELECT * FROM daily_runs WHERE run_date = $1', [runDate]);
    return r.rows[0] ?? null;
  }

  /** 当天清单（含合同当前是否已处理、当前值用于判定能否标记） */
  async items(runDate: string, q: Q = this.pool) {
    const r = await q.query<RunItemRow & { c_handled: boolean; c_due_date: string; c_remind_days: number }>(
      `SELECT i.*, c.handled AS c_handled, c.due_date AS c_due_date, c.remind_days AS c_remind_days
       FROM daily_run_items i JOIN contracts c ON c.id = i.contract_id
       WHERE i.run_date = $1 ORDER BY ${ITEM_ORDER}`,
      [runDate],
    );
    return r.rows;
  }

  async messages(runDate: string) {
    const r = await this.pool.query<{
      id: number; attempt_no: number; part_no: number; part_total: number; status: string;
      error_code: string | null; wecom_errcode: number | null; body: string; created_at: Date; finished_at: Date | null;
      contract_ids: number[] | null;
    }>(
      `SELECT m.*, (SELECT array_agg(i.contract_id::float8 ORDER BY i.contract_id) FROM daily_run_items i WHERE i.message_id = m.id) AS contract_ids
       FROM outbound_messages m WHERE m.run_date = $1 ORDER BY m.id`,
      [runDate],
    );
    return r.rows;
  }

  async deleteRun(runDate: string): Promise<void> {
    await this.pool.query('DELETE FROM daily_runs WHERE run_date = $1', [runDate]);
  }
}
