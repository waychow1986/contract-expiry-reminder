import { loadConfig } from './config.js';
import { createLogger } from './log.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { buildApp } from './http/app.js';
import { ContractsRepo } from './repo/contracts-repo.js';
import { systemClock } from './time/clock.js';

/** 启动顺序：迁移 → 启动恢复 → 监听 → 节拍（plan §5.3） */
async function main(): Promise<void> {
  const logger = createLogger();
  const { config, warnings } = loadConfig();
  for (const w of warnings) logger.warn({ event: w }, 'config warning; using default 09:00');
  const pool = createPool(config.db);
  pool.on('error', (e: Error & { code?: string }) => logger.error({ event: 'db_pool_error', errCode: e.code ?? e.name }, 'database pool error'));

  // 数据库可能晚于服务就绪：迁移失败时重试，直到成功
  for (let attempt = 1; ; attempt++) {
    try {
      const applied = await migrate(pool);
      logger.info({ event: 'migrations_applied', count: applied.length }, 'migrations done');
      break;
    } catch (e) {
      const code = (e as { code?: string }).code ?? (e as Error).name;
      if (attempt >= 30) {
        logger.fatal({ event: 'migration_failed', errCode: code }, 'migration failed');
        process.exit(1);
      }
      logger.warn({ event: 'migration_retry', attempt, errCode: code }, 'database not ready; retrying');
      await new Promise((r) => setTimeout(r, 2_000));
    }
  }

  // 已有合同补算名称排序键（004-v1 plan §1）：在监听前完成，页面拿到的列表已是新顺序
  for (let attempt = 1; ; attempt++) {
    try {
      const count = await new ContractsRepo(pool).backfillNameSortKeys();
      logger.info({ event: 'name_sort_keys_backfilled', count }, 'name sort keys backfilled');
      break;
    } catch (e) {
      const code = (e as { code?: string }).code ?? (e as Error).name;
      if (attempt >= 30) {
        logger.fatal({ event: 'name_sort_keys_backfill_failed', errCode: code }, 'name sort key backfill failed');
        process.exit(1);
      }
      logger.warn({ event: 'name_sort_keys_backfill_retry', attempt, errCode: code }, 'name sort key backfill failed; retrying');
      await new Promise((r) => setTimeout(r, 2_000));
    }
  }

  const { app, scheduler } = await buildApp({ config, pool, clock: systemClock, logger });
  await scheduler.recover();
  await app.listen({ host: '0.0.0.0', port: config.port });
  logger.info(
    { event: 'server_started', port: config.port, checkTime: config.checkTime, testHooks: config.testHooksToken !== null, wecomConfigured: config.wecom.host !== '' && config.wecom.key !== '' },
    'server started',
  );
  scheduler.start();

  const shutdown = async (signal: string) => {
    logger.info({ event: 'server_stopping', signal }, 'shutting down');
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((e: Error & { code?: string }) => {
  // 不输出异常消息原文（可能含连接信息）
  process.stderr.write(JSON.stringify({ level: 'fatal', event: 'startup_failed', errCode: e.code ?? e.name, msg: 'startup failed' }) + '\n');
  process.exit(1);
});
