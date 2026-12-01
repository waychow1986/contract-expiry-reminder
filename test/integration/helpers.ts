import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import pg from 'pg';
import type { DestinationStream } from 'pino';
import { loadConfig, type Config } from '../../src/config.js';
import { createPool, type Pool } from '../../src/db/pool.js';
import { migrate } from '../../src/db/migrate.js';
import { createLogger, type Logger } from '../../src/log.js';
import { FixedClock } from '../../src/time/clock.js';
import { buildApp, type BuiltApp } from '../../src/http/app.js';

export interface TestEnv {
  schema: string;
  pool: Pool;
  clock: FixedClock;
  logs: string[];
  logger: Logger;
  config: Config;
  built: BuiltApp;
  /** 用同一 schema 新建一个应用实例（模拟重启） */
  restart(overrides?: Partial<Config>): Promise<BuiltApp>;
  close(): Promise<void>;
}

export const baseConfig = (): Config => loadConfig().config;

export async function setupEnv(opts: { now?: string; config?: Partial<Config>; exit?: () => void } = {}): Promise<TestEnv> {
  const config: Config = { ...baseConfig(), ...opts.config };
  const schema = `it_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({
    host: config.db.host, port: config.db.port, database: config.db.database,
    user: config.db.user, password: config.db.password, ssl: config.db.ssl ? { rejectUnauthorized: false } : undefined,
  });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.end();
  const pool = createPool(config.db, { searchPath: schema, max: 5 });
  await migrate(pool);
  const clock = new FixedClock(new Date(opts.now ?? '2026-12-01T08:00:00+08:00'));
  const logs: string[] = [];
  const stream = new Writable({ write(chunk, _enc, cb) { logs.push(String(chunk)); cb(); } });
  const logger = createLogger(stream as unknown as DestinationStream, 'debug');
  const apps: BuiltApp[] = [];
  const make = async (overrides: Partial<Config> = {}) => {
    const b = await buildApp({ config: { ...config, ...overrides }, pool, clock, logger, exit: opts.exit });
    await b.app.ready();
    await b.scheduler.recover();
    apps.push(b);
    return b;
  };
  const built = await make();
  return {
    schema, pool, clock, logs, logger, config, built,
    restart: async (overrides) => {
      const last = apps[apps.length - 1];
      await last.app.close();
      return make(overrides);
    },
    close: async () => {
      for (const a of apps) await a.app.close().catch(() => undefined);
      await pool.query(`DROP SCHEMA ${schema} CASCADE`).catch(() => undefined);
      await pool.end();
    },
  };
}

export const sample = (over: Record<string, unknown> = {}) => ({
  name: '办公楼租赁合同', counterparty: '上海华茂置业有限公司', owner: '王敏', dueDate: '2026-12-20', remindDays: 30, ...over,
});
