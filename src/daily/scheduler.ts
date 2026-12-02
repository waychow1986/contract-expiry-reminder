import type { Pool } from '../db/pool.js';
import type { Logger } from '../log.js';
import type { Clock } from '../time/clock.js';
import { beijingDate } from '../time/beijing.js';
import type { WecomSender } from '../wecom/wecom-client.js';
import { generateRunIfDue } from './generate-run.js';
import { attemptSend, recoverInterruptedSends } from './send-run.js';

export const TICK_INTERVAL_MS = 30_000;

/**
 * 每 30 秒一次的节拍（plan §5.3）：按数据库状态判断该做什么，进程内不保存业务状态。
 */
export class Scheduler {
  private timer: NodeJS.Timeout | null = null;
  private chain: Promise<void> = Promise.resolve();
  private stopped = false;

  constructor(
    private pool: Pool,
    private clock: Clock,
    private sender: WecomSender,
    private logger: Logger,
    private checkTime: () => string,
  ) {}

  async recover(): Promise<void> {
    await recoverInterruptedSends(this.pool, this.logger, this.clock.now());
  }

  /** 一次节拍；同一进程内串行（并发调用等待同一次执行完成后再执行） */
  tick(): Promise<void> {
    const p = this.chain.then(() => this.doTick());
    this.chain = p.catch(() => undefined);
    return p;
  }

  private async doTick(): Promise<void> {
    const now = this.clock.now();
    const today = beijingDate(now);

    // ① 生成当天清单
    const g = await generateRunIfDue(this.pool, now, this.checkTime());
    if (g.generated) this.logger.info({ event: 'daily_run_generated', runDate: g.runDate, count: g.count }, 'daily run generated');

    // ② 首发或重试：在发送锁下进行（防止两个节拍或两个实例同时发送）
    const client = await this.pool.connect();
    try {
      const lock = await client.query<{ ok: boolean }>(`SELECT pg_try_advisory_lock(hashtext(current_schema() || ':send')) AS ok`);
      if (!lock.rows[0].ok) return;
      try {
        const run = (
          await client.query<{ send_status: string; next_retry_at: Date | null; pending: number }>(
            `SELECT r.send_status, r.next_retry_at,
               (SELECT count(*)::int FROM daily_run_items i JOIN contracts c ON c.id = i.contract_id
                WHERE i.run_date = r.run_date AND i.delivery = 'pending' AND NOT c.handled) AS pending
             FROM daily_runs r WHERE r.run_date = $1`,
            [today],
          )
        ).rows[0];
        const due =
          run &&
          (run.send_status === 'sending' ||
            (run.send_status === 'retrying' && (run.pending === 0 || (run.next_retry_at !== null && now.getTime() >= run.next_retry_at.getTime()))));
        if (due) await attemptSend(this.pool, this.sender, this.logger, today, () => this.clock.now());
      } finally {
        await client.query(`SELECT pg_advisory_unlock(hashtext(current_schema() || ':send'))`);
      }

      // ③ 早于今天仍未发完的：不再补发（A8）
      const old = await client.query<{ run_date: string }>(
        `UPDATE daily_runs SET send_status = 'abandoned', next_retry_at = NULL, updated_at = $2
         WHERE run_date < $1 AND send_status IN ('retrying', 'sending') RETURNING run_date`,
        [today, now],
      );
      for (const r of old.rows) this.logger.warn({ event: 'daily_send_abandoned', runDate: r.run_date }, 'daily reminders not delivered; day passed');
    } finally {
      client.release();
    }
  }

  start(): void {
    this.stopped = false;
    const loop = async () => {
      try {
        await this.tick();
      } catch (e) {
        this.logger.error({ event: 'scheduler_tick_failed', errCode: (e as { code?: string }).code ?? (e as Error).name }, 'scheduler tick failed');
      }
      if (!this.stopped) this.timer = setTimeout(loop, TICK_INTERVAL_MS);
    };
    void loop();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.chain;
  }
}
