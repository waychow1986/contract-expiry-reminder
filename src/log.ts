import { pino, type Logger, type DestinationStream } from 'pino';

export type { Logger };

/**
 * JSON 日志，level 输出为字符串标签（部署声明 errorLogRules 按它识别）。
 * 只记事件名、合同 id、错误码；不记录合同内容、查询串、群机器人地址与 key（SEC-1、SEC-2）。
 */
export function createLogger(destination?: DestinationStream, level = process.env.LOG_LEVEL ?? 'info'): Logger {
  return pino(
    {
      level,
      base: undefined,
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: {
        paths: ['key', 'url', 'body', 'name', 'counterparty', 'owner', '*.key', '*.url', '*.body', '*.name', '*.counterparty', '*.owner'],
        censor: '[redacted]',
      },
    },
    destination,
  );
}
