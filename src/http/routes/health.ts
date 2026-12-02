import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { formatBeijing, weekdayOf } from '../../time/beijing.js';

export function healthRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/healthz', async (_req, reply) => {
    try {
      await ctx.pool.query('SELECT 1');
      return { status: 'ok' };
    } catch {
      reply.code(503);
      return { status: 'db_unavailable' };
    }
  });

  app.get('/api/clock', async () => {
    const now = ctx.clock.now();
    const today = ctx.today();
    return { now: formatBeijing(now), today, weekday: weekdayOf(today), checkTime: ctx.config.checkTime };
  });
}
