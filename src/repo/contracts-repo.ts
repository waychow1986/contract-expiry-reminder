import type { Pool } from '../db/pool.js';
import { computeStatus, type ContractStatus } from '../domain/contract-status.js';
import { nameSortKey } from '../domain/name-sort-key.js';
import type { ContractInput } from '../domain/validate-contract.js';
import { formatBeijing } from '../time/beijing.js';

export interface ContractRow {
  id: number;
  name: string;
  counterparty: string;
  owner: string;
  due_date: string;
  remind_days: number;
  /** 名称排序键（plan §2），只供列表排序，不出现在接口返回中 */
  name_sort_key: string | null;
  handled: boolean;
  handled_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface Contract {
  id: number;
  name: string;
  counterparty: string;
  owner: string;
  dueDate: string;
  remindDays: number;
  remindStartDate: string;
  handled: boolean;
  handledAt: string | null;
  status: ContractStatus;
  daysLeft: number | null;
  daysOverdue: number | null;
  statusText: string;
  createdAt: string;
  updatedAt: string;
}

export const PAGE_SIZE = 20;

/** 状态判定的 SQL 表达式（$1 为今天），与 computeStatus 一致（plan §4） */
const STATUS_SQL = `CASE WHEN handled THEN 'handled'
  WHEN $1::date < due_date - remind_days THEN 'not_due'
  WHEN $1::date > due_date THEN 'overdue'
  ELSE 'due_soon' END`;

const BACKSLASH = String.fromCharCode(92);

export function toContract(r: ContractRow, today: string): Contract {
  const s = computeStatus({ dueDate: r.due_date, remindDays: r.remind_days, handled: r.handled }, today);
  return {
    id: r.id,
    name: r.name,
    counterparty: r.counterparty,
    owner: r.owner,
    dueDate: r.due_date,
    remindDays: r.remind_days,
    remindStartDate: s.remindStartDate,
    handled: r.handled,
    handledAt: r.handled_at ? formatBeijing(r.handled_at) : null,
    status: s.status,
    daysLeft: s.daysLeft,
    daysOverdue: s.daysOverdue,
    statusText: s.statusText,
    createdAt: formatBeijing(r.created_at),
    updatedAt: formatBeijing(r.updated_at),
  };
}

/** LIKE 模式中的反斜杠、% 与 _ 按字面匹配（转义符为反斜杠） */
export function escapeLike(s: string): string {
  let out = '';
  for (const ch of s) out += ch === BACKSLASH || ch === '%' || ch === '_' ? BACKSLASH + ch : ch;
  return out;
}

export class ContractsRepo {
  constructor(private pool: Pool) {}

  async get(id: number): Promise<ContractRow | null> {
    const r = await this.pool.query<ContractRow>('SELECT * FROM contracts WHERE id = $1', [id]);
    return r.rows[0] ?? null;
  }

  async count(): Promise<number> {
    const r = await this.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM contracts');
    return r.rows[0].n;
  }

  async list(today: string, opts: { q?: string; status?: ContractStatus; page: number }): Promise<{ total: number; rows: ContractRow[] }> {
    const params: unknown[] = [today];
    const where: string[] = [];
    if (opts.q) {
      params.push(`%${escapeLike(opts.q)}%`);
      params.push(BACKSLASH);
      const p = `$${params.length - 1}`;
      const e = `$${params.length}`;
      where.push(`(name ILIKE ${p} ESCAPE ${e} OR counterparty ILIKE ${p} ESCAPE ${e} OR owner ILIKE ${p} ESCAPE ${e})`);
    }
    if (opts.status) {
      params.push(opts.status);
      where.push(`(${STATUS_SQL}) = $${params.length}`);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    // $1（今天）只在按状态筛选时被引用；显式声明类型以免未引用时报错
    const total = (await this.pool.query<{ n: number }>(`SELECT count(*)::int AS n, $1::date AS _t FROM contracts ${w}`, params)).rows[0].n;
    params.push(PAGE_SIZE, (opts.page - 1) * PAGE_SIZE);
    const rows = (
      await this.pool.query<ContractRow>(
        `SELECT *, $1::date AS _t FROM contracts ${w} ORDER BY due_date ASC, name_sort_key ASC, id ASC LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      )
    ).rows;
    return { total, rows };
  }

  async findDuplicate(name: string, counterparty: string, excludeId: number | null): Promise<ContractRow | null> {
    const r = await this.pool.query<ContractRow>(
      'SELECT * FROM contracts WHERE name = $1 AND counterparty = $2 AND ($3::bigint IS NULL OR id <> $3) ORDER BY id LIMIT 1',
      [name, counterparty, excludeId],
    );
    return r.rows[0] ?? null;
  }

  async create(v: ContractInput, now: Date): Promise<ContractRow> {
    const r = await this.pool.query<ContractRow>(
      `INSERT INTO contracts (name, counterparty, owner, due_date, remind_days, created_at, updated_at, name_sort_key)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $7) RETURNING *`,
      [v.name, v.counterparty, v.owner, v.dueDate, v.remindDays, now, nameSortKey(v.name)],
    );
    return r.rows[0];
  }

  /** 全量修改；到期日期变化时清除“已处理”（D-2、FR-009），只改天数时保留（SA2） */
  async update(id: number, v: ContractInput, now: Date): Promise<ContractRow | null> {
    const r = await this.pool.query<ContractRow>(
      `UPDATE contracts SET name = $2, counterparty = $3, owner = $4, remind_days = $6, updated_at = $7, name_sort_key = $8,
         handled = CASE WHEN due_date <> $5::date THEN false ELSE handled END,
         handled_at = CASE WHEN due_date <> $5::date THEN NULL ELSE handled_at END,
         due_date = $5::date
       WHERE id = $1 RETURNING *`,
      [id, v.name, v.counterparty, v.owner, v.dueDate, v.remindDays, now, nameSortKey(v.name)],
    );
    return r.rows[0] ?? null;
  }

  /**
   * 为排序键为空的合同补算 name_sort_key（迁移 002 之后、服务监听之前调用；plan §1）。
   * 每批 500 条，只写派生列、不改 updated_at；名称在补算期间被改时跳过该行（WHERE name = $2），可重入。
   * 返回补算条数。
   */
  async backfillNameSortKeys(): Promise<number> {
    let count = 0;
    let lastId = 0;
    for (;;) {
      const batch = (
        await this.pool.query<{ id: number; name: string }>(
          'SELECT id, name FROM contracts WHERE name_sort_key IS NULL AND id > $1 ORDER BY id LIMIT 500',
          [lastId],
        )
      ).rows;
      if (batch.length === 0) return count;
      for (const r of batch) {
        const u = await this.pool.query(
          'UPDATE contracts SET name_sort_key = $3 WHERE id = $1 AND name = $2 AND name_sort_key IS NULL',
          [r.id, r.name, nameSortKey(r.name)],
        );
        count += u.rowCount ?? 0;
      }
      lastId = batch[batch.length - 1].id;
    }
  }

  async delete(id: number): Promise<boolean> {
    const r = await this.pool.query('DELETE FROM contracts WHERE id = $1', [id]);
    return (r.rowCount ?? 0) > 0;
  }

  /** 只在当前为快到期/已过期时标记（FR-023） */
  async markHandled(id: number, today: string, now: Date): Promise<ContractRow | null> {
    const r = await this.pool.query<ContractRow>(
      `UPDATE contracts SET handled = true, handled_at = $3, updated_at = $3
       WHERE id = $1 AND NOT handled AND $2::date >= due_date - remind_days RETURNING *`,
      [id, today, now],
    );
    return r.rows[0] ?? null;
  }

  async unmarkHandled(id: number, now: Date): Promise<ContractRow | null> {
    const r = await this.pool.query<ContractRow>(
      'UPDATE contracts SET handled = false, handled_at = NULL, updated_at = $2 WHERE id = $1 AND handled RETURNING *',
      [id, now],
    );
    return r.rows[0] ?? null;
  }
}
