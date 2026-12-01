import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance, type FastifyError } from 'fastify';
import fastifyStatic from '@fastify/static';
import type { Config } from '../config.js';
import type { Pool } from '../db/pool.js';
import type { Logger } from '../log.js';
import type { Clock } from '../time/clock.js';
import { createContext, type AppContext } from './context.js';
import { ApiError } from './errors.js';
import { contractRoutes } from './routes/contracts.js';
import { healthRoutes } from './routes/health.js';
import { todayRoutes } from './routes/today.js';
import { FaultState, testHookRoutes } from './routes/test-hooks.js';
import { HookableClock } from '../time/hookable-clock.js';
import { Scheduler } from '../daily/scheduler.js';
import { UNREACHABLE_HOST, WecomClient, type WecomSender } from '../wecom/wecom-client.js';

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');

export interface AppDeps {
  config: Config;
  pool: Pool;
  clock: Clock;
  logger: Logger;
  /** 测试钩子 /api/test/exit 调用；缺省为 process.exit(0) */
  exit?: () => void;
}

export interface BuiltApp {
  app: FastifyInstance;
  ctx: AppContext;
  scheduler: Scheduler;
  sender: WecomSender;
}

const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
};

export async function buildApp(deps: AppDeps): Promise<BuiltApp> {
  const token = deps.config.testHooksToken;
  const hookClock = token ? new HookableClock(deps.clock) : null;
  const fault = new FaultState();
  const ctx = createContext({ ...deps, clock: hookClock ?? deps.clock });
  if (hookClock) {
    await hookClock.load(deps.pool);
    await fault.load(ctx);
  }
  const sender = new WecomClient(deps.config.wecom, () => (token && fault.mode === 'unreachable' ? UNREACHABLE_HOST : null));
  const scheduler = new Scheduler(deps.pool, ctx.clock, sender, deps.logger, () => deps.config.checkTime);
  const app = Fastify({ logger: false, bodyLimit: 16 * 1024 });

  // 自写的请求完成日志：只记方法、路由模板、状态码与耗时；不记查询串与请求体（SEC-2）
  app.addHook('onResponse', async (req, reply) => {
    const route = req.routeOptions?.url ?? 'unmatched';
    const level = route === '/healthz' ? 'debug' : 'info';
    ctx.logger[level](
      { event: 'http_request', method: req.method, route, statusCode: reply.statusCode, ms: Math.round(reply.elapsedTime) },
      'request completed',
    );
  });

  app.addHook('onSend', async (_req, reply, payload) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) reply.header(k, v);
    return payload;
  });

  // 空请求体按“无请求体”处理（标记/撤销/删除等不带请求体的请求可能带着 JSON 的 Content-Type）
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (text.trim() === '') return done(null, undefined);
    try {
      done(null, JSON.parse(text));
    } catch {
      const e = new Error('invalid json') as Error & { statusCode: number };
      e.statusCode = 400;
      done(e, undefined);
    }
  });

  app.setErrorHandler((err: FastifyError | ApiError, _req, reply) => {
    if (err instanceof ApiError) {
      return reply.code(err.statusCode).send({ error: { code: err.code, message: err.message, ...err.extra } });
    }
    const status = typeof err.statusCode === 'number' ? err.statusCode : 500;
    if (status >= 400 && status < 500) {
      return reply.code(status).send({ error: { code: 'BAD_REQUEST', message: '请求格式不正确' } });
    }
    ctx.logger.error({ event: 'unhandled_error', errCode: (err as { code?: string }).code ?? err.name }, 'unhandled error');
    return reply.code(500).send({ error: { code: 'INTERNAL', message: '操作失败，请稍后重试' } });
  });

  app.setNotFoundHandler((_req, reply) => {
    reply.code(404).send({ error: { code: 'NOT_FOUND', message: '页面或接口不存在' } });
  });

  await app.register(fastifyStatic, { root: PUBLIC_DIR, prefix: '/', index: ['index.html'], cacheControl: false });

  healthRoutes(app, ctx);
  contractRoutes(app, ctx);
  todayRoutes(app, ctx);
  if (token && hookClock) {
    testHookRoutes(app, ctx, { token, clock: hookClock, scheduler, fault, exit: deps.exit ?? (() => process.exit(0)) });
  }
  app.addHook('onClose', async () => {
    await scheduler.stop();
  });

  return { app, ctx, scheduler, sender };
}
