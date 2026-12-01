import { timingSafeEqual, createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import type { HookableClock } from '../../time/hookable-clock.js';
import type { Scheduler } from '../../daily/scheduler.js';
import { RunsRepo } from '../../repo/runs-repo.js';
import { beijingDate, formatBeijing, isValidDate } from '../../time/beijing.js';
import { buildToday } from './today.js';

export type FaultMode = 'none' | 'unreachable';

export class FaultState {
  mode: FaultMode = 'none';
  async load(ctx: AppContext): Promise<void> {
    const r = await ctx.pool.query<{ value: { mode: FaultMode } }>(`SELECT value FROM test_settings WHERE key = 'wecom_fault'`);
    this.mode = r.rows[0]?.value.mode ?? 'none';
  }
  async set(ctx: AppContext, mode: FaultMode): Promise<void> {
    await ctx.pool.query(
      `INSERT INTO test_settings (key, value, updated_at) VALUES ('wecom_fault', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [JSON.stringify({ mode })],
    );
    this.mode = mode;
  }
}

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();

/** 只在测试环境开放的造数入口（plan §6.3）；令牌不对一律 404 */
export function testHookRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  deps: { token: string; clock: HookableClock; scheduler: Scheduler; fault: FaultState; exit: () => void },
): void {
  const expected = digest(deps.token);
  const guard = async (req: FastifyRequest) => {
    const h = req.headers['x-test-hooks-token'];
    const given = typeof h === 'string' ? h : '';
    if (!timingSafeEqual(digest(given), expected)) throw new ApiError(404, 'NOT_FOUND', '页面或接口不存在');
  };
  const runs = new RunsRepo(ctx.pool);

  app.put('/api/test/clock', { preHandler: guard }, async (req) => {
    const now = (req.body as { now?: unknown } | undefined)?.now;
    const t = typeof now === 'string' ? new Date(now) : null;
    if (!t || Number.isNaN(t.getTime())) throw new ApiError(400, 'BAD_REQUEST', 'now 需为 ISO 8601 时刻');
    await deps.clock.freeze(ctx.pool, t);
    return { now: formatBeijing(ctx.clock.now()), today: ctx.today() };
  });

  app.delete('/api/test/clock', { preHandler: guard }, async (_req, reply) => {
    await deps.clock.unfreeze(ctx.pool);
    return reply.code(204).send();
  });

  app.post('/api/test/scheduler/tick', { preHandler: guard }, async () => {
    await deps.scheduler.tick();
    return buildToday(ctx);
  });

  app.put('/api/test/wecom-fault', { preHandler: guard }, async (req) => {
    const mode = (req.body as { mode?: unknown } | undefined)?.mode;
    if (mode !== 'none' && mode !== 'unreachable') throw new ApiError(400, 'BAD_REQUEST', 'mode 需为 none 或 unreachable');
    await deps.fault.set(ctx, mode);
    return { mode };
  });

  app.get<{ Params: { date: string } }>('/api/test/runs/:date/messages', { preHandler: guard }, async (req) => {
    if (!isValidDate(req.params.date)) throw new ApiError(400, 'BAD_REQUEST', '日期格式不正确');
    const rows = await runs.messages(req.params.date);
    return {
      messages: rows.map((m) => ({
        id: m.id, attemptNo: m.attempt_no, partNo: m.part_no, partTotal: m.part_total, status: m.status,
        errorCode: m.error_code, wecomErrcode: m.wecom_errcode, contractIds: m.contract_ids ?? [], body: m.body,
      })),
    };
  });

  app.delete<{ Params: { date: string } }>('/api/test/runs/:date', { preHandler: guard }, async (req, reply) => {
    if (!isValidDate(req.params.date)) throw new ApiError(400, 'BAD_REQUEST', '日期格式不正确');
    if (req.params.date === beijingDate(new Date())) throw new ApiError(409, 'REAL_TODAY', '不能清理真实今天的清单');
    await runs.deleteRun(req.params.date);
    return reply.code(204).send();
  });

  app.post('/api/test/exit', { preHandler: guard }, async (_req, reply) => {
    reply.code(202).send({ status: 'exiting' });
    setTimeout(deps.exit, 200);
    return reply;
  });
}
