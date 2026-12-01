import { withTransaction, type Pool } from '../db/pool.js';
import type { Logger } from '../log.js';
import { ITEM_ORDER, type RunItemRow } from '../repo/runs-repo.js';
import { buildMessages, type MessageItem } from '../wecom/format-message.js';
import type { WecomSender } from '../wecom/wecom-client.js';
import type { FailureCode } from '../wecom/wecom-errors.js';
import { nextRetry } from './retry-schedule.js';

const toItem = (r: RunItemRow): MessageItem => ({
  contractId: r.contract_id, name: r.name, counterparty: r.counterparty, owner: r.owner,
  dueDate: r.due_date, category: r.category, days: r.days,
});

/**
 * 一次发送尝试：占用—发送—确认（plan §5.2、AC5、AC8、AC9、FR-027～FR-031、SA5）。
 * 调用方须持有发送锁。
 */
export async function attemptSend(pool: Pool, sender: WecomSender, logger: Logger, runDate: string, now: () => Date): Promise<void> {
  // 0. 持锁时不会有其他节拍或实例在发送：仍为“发送中”的消息一定是中断留下的（如确认时数据库出错），按结果不确定处理
  await recoverInterruptedSends(pool, logger, now(), 'interrupted');

  const run = (await pool.query<{ attempt_count: number }>('SELECT attempt_count FROM daily_runs WHERE run_date = $1', [runDate])).rows[0];
  if (!run) return;

  // 1. 待发：未发出、合同仍存在且当前未处理（重试时去掉期间已处理或已删除的，FR-031）
  const pending = (
    await pool.query<RunItemRow>(
      `SELECT i.* FROM daily_run_items i JOIN contracts c ON c.id = i.contract_id
       WHERE i.run_date = $1 AND i.delivery = 'pending' AND NOT c.handled ORDER BY ${ITEM_ORDER}`,
      [runDate],
    )
  ).rows;
  if (pending.length === 0) {
    await settleWithoutSending(pool, runDate, now());
    return;
  }

  const attemptNo = run.attempt_count + 1; // 中断的尝试已由恢复计入 attempt_count
  let failure: { code: FailureCode; wecomErrcode: number | null } | null = null;

  if (!sender.isConfigured()) {
    failure = { code: 'NOT_CONFIGURED', wecomErrcode: null };
    logger.warn({ event: 'wecom_send_failed', runDate, errorCode: 'NOT_CONFIGURED' }, 'wecom robot not configured');
  } else {
    // 2. 组消息：汇总行写当天整份清单的数字
    const totals = (
      await pool.query<{ total: number; overdue: number; due_soon: number }>(
        `SELECT count(*)::int AS total, count(*) FILTER (WHERE category = 'overdue')::int AS overdue,
                count(*) FILTER (WHERE category = 'due_soon')::int AS due_soon
         FROM daily_run_items WHERE run_date = $1`,
        [runDate],
      )
    ).rows[0];
    const msgs = buildMessages(runDate, pending.map(toItem), { total: totals.total, overdue: totals.overdue, dueSoon: totals.due_soon });

    // 3. 逐条发送
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      const messageId = await withTransaction(pool, async (c) => {
        const ins = await c.query<{ id: number }>(
          `INSERT INTO outbound_messages (run_date, attempt_no, part_no, part_total, body, status, created_at)
           VALUES ($1, $2, $3, $4, $5, 'sending', $6) RETURNING id`,
          [runDate, attemptNo, i + 1, msgs.length, m.content, now()],
        );
        const id = ins.rows[0].id;
        await c.query(
          `UPDATE daily_run_items SET delivery = 'sending', message_id = $3 WHERE run_date = $1 AND contract_id = ANY($2::bigint[])`,
          [runDate, m.contractIds, id],
        );
        return id;
      });

      const result = await sender.send(m.content);

      if (result.kind === 'ok') {
        await confirm(pool, messageId, 'sent', null, result.wecomErrcode, 'sent', now());
        logger.info({ event: 'wecom_send_ok', runDate, messageId, part: i + 1, parts: msgs.length }, 'wecom message sent');
      } else if (result.kind === 'uncertain') {
        // 无法确定是否已到群里：按已发出处理，保证不重复（AC8，plan §5.2、RK3）
        await confirm(pool, messageId, 'uncertain', result.code, null, 'sent', now());
        logger.warn({ event: 'wecom_send_uncertain', runDate, messageId, errorCode: result.code }, 'wecom send result uncertain');
      } else {
        await confirm(pool, messageId, 'failed', result.code, result.wecomErrcode, 'pending', now());
        logger.warn(
          { event: 'wecom_send_failed', runDate, messageId, errorCode: result.code, wecomErrcode: result.wecomErrcode },
          'wecom send failed',
        );
        failure = { code: result.code, wecomErrcode: result.wecomErrcode };
        break; // 停止发送本次剩余各条
      }
    }
  }

  // 4. 更新当天状态
  const attemptAt = now();
  const remaining = (
    await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM daily_run_items i JOIN contracts c ON c.id = i.contract_id
       WHERE i.run_date = $1 AND i.delivery = 'pending' AND NOT c.handled`,
      [runDate],
    )
  ).rows[0].n;
  if (remaining === 0 && !failure) {
    await pool.query(
      `UPDATE daily_runs SET send_status = 'sent', attempt_count = $2, last_attempt_at = $3, sent_at = $3,
         last_error_code = NULL, last_wecom_errcode = NULL, next_retry_at = NULL, updated_at = $3 WHERE run_date = $1`,
      [runDate, attemptNo, attemptAt],
    );
    return;
  }
  const nr = nextRetry(attemptAt, runDate);
  await pool.query(
    `UPDATE daily_runs SET send_status = $2, attempt_count = $3, last_attempt_at = $4, last_error_code = $5,
       last_wecom_errcode = $6, next_retry_at = $7, updated_at = $4 WHERE run_date = $1`,
    [runDate, nr.status, attemptNo, attemptAt, failure?.code ?? null, failure?.wecomErrcode ?? null, nr.nextRetryAt],
  );
  if (nr.status === 'abandoned') {
    logger.warn({ event: 'daily_send_abandoned', runDate }, 'daily reminders not delivered today; no more retries');
  }
}

async function confirm(
  pool: Pool, messageId: number, status: 'sent' | 'uncertain' | 'failed', errorCode: string | null,
  wecomErrcode: number | null, itemDelivery: 'sent' | 'pending', at: Date,
): Promise<void> {
  await withTransaction(pool, async (c) => {
    await c.query('UPDATE outbound_messages SET status = $2, error_code = $3, wecom_errcode = $4, finished_at = $5 WHERE id = $1', [
      messageId, status, errorCode, wecomErrcode, at,
    ]);
    await c.query(
      `UPDATE daily_run_items SET delivery = $2, message_id = CASE WHEN $2 = 'sent' THEN message_id ELSE NULL END WHERE message_id = $1`,
      [messageId, itemDelivery],
    );
  });
}

/** 没有需要发送的合同：之前发出过 → 已发送；一份都没发出过 → 无需发送（SA5） */
async function settleWithoutSending(pool: Pool, runDate: string, at: Date): Promise<void> {
  const sent = (
    await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM outbound_messages WHERE run_date = $1 AND status IN ('sent', 'uncertain')`, [runDate])
  ).rows[0].n;
  await pool.query(
    `UPDATE daily_runs SET send_status = $2, next_retry_at = NULL, sent_at = COALESCE(sent_at, CASE WHEN $2 = 'sent' THEN $3::timestamptz END),
       updated_at = $3 WHERE run_date = $1`,
    [runDate, sent > 0 ? 'sent' : 'nothing_to_send', at],
  );
}

/**
 * 中断恢复（plan §5.2）：仍为 sending 的消息说明上次发送在确认前中断（进程退出，或确认时数据库出错），
 * 结果不确定，按已发出处理；再按第 4 步重算受影响各天的状态。调用方须保证此时没有正在进行的发送
 * （启动时，或持有发送锁）。
 */
export async function recoverInterruptedSends(pool: Pool, logger: Logger, at: Date, cause: 'restart' | 'interrupted' = 'restart'): Promise<number> {
  const recovered = await withTransaction(pool, async (c) => {
    const r = await c.query<{ id: number; run_date: string }>(
      `UPDATE outbound_messages SET status = 'uncertain', finished_at = $1 WHERE status = 'sending' RETURNING id, run_date`,
      [at],
    );
    for (const m of r.rows) {
      await c.query(`UPDATE daily_run_items SET delivery = 'sent' WHERE message_id = $1`, [m.id]);
      logger.warn(
        { event: 'wecom_send_uncertain', runDate: m.run_date, messageId: m.id, errorCode: 'INTERRUPTED' },
        cause === 'restart' ? 'send interrupted by restart' : 'send interrupted before confirmation',
      );
    }
    // 没有对应消息却停在 sending 的条目（不应出现），退回待发
    await c.query(`UPDATE daily_run_items SET delivery = 'pending' WHERE delivery = 'sending' AND message_id IS NULL`);
    return r.rows;
  });
  for (const runDate of new Set(recovered.map((m) => m.run_date))) await recomputeAfterRecovery(pool, runDate, at);
  return recovered.length;
}

/**
 * 中断恢复后重算当天状态（plan §5.2 第 4 步）：中断的那次尝试计入尝试次数；
 * 没有待发的合同 → 已发送；仍有待发的保持“发送中/等待重试”，由节拍照常发送或重试。
 */
async function recomputeAfterRecovery(pool: Pool, runDate: string, at: Date): Promise<void> {
  await pool.query(
    `UPDATE daily_runs r SET
       attempt_count = GREATEST(r.attempt_count, m.max_attempt),
       last_attempt_at = GREATEST(r.last_attempt_at, m.last_created),
       updated_at = $2
     FROM (SELECT max(attempt_no) AS max_attempt, max(created_at) AS last_created FROM outbound_messages WHERE run_date = $1) m
     WHERE r.run_date = $1 AND r.send_status IN ('sending', 'retrying')`,
    [runDate, at],
  );
  const st = (
    await pool.query<{ send_status: string; pending: number }>(
      `SELECT r.send_status,
         (SELECT count(*)::int FROM daily_run_items i JOIN contracts c ON c.id = i.contract_id
          WHERE i.run_date = r.run_date AND i.delivery = 'pending' AND NOT c.handled) AS pending
       FROM daily_runs r WHERE r.run_date = $1`,
      [runDate],
    )
  ).rows[0];
  if (st && (st.send_status === 'sending' || st.send_status === 'retrying') && st.pending === 0) {
    await pool.query(
      `UPDATE daily_runs SET last_error_code = NULL, last_wecom_errcode = NULL WHERE run_date = $1`,
      [runDate],
    );
    await settleWithoutSending(pool, runDate, at);
  }
}
