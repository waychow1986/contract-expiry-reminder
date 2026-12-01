export interface DbConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl: boolean;
}

export interface WecomConfig {
  /** 主机名:端口；为空表示未配置 */
  host: string;
  /** webhook 的 key；为空表示未配置 */
  key: string;
}

export interface Config {
  port: number;
  db: DbConfig;
  wecom: WecomConfig;
  /** 每日检查时间 HH:MM（北京时间） */
  checkTime: string;
  /** 非空时开启测试钩子（§6.3） */
  testHooksToken: string | null;
}

export const DEFAULT_CHECK_TIME = '09:00';

export function parseCheckTime(v: string | undefined): { value: string; valid: boolean } {
  if (v === undefined || v.trim() === '') return { value: DEFAULT_CHECK_TIME, valid: true };
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v.trim());
  if (!m) return { value: DEFAULT_CHECK_TIME, valid: false };
  return { value: `${m[1]}:${m[2]}`, valid: true };
}

function splitHostPort(v: string, defaultPort: number): { host: string; port: number } {
  const i = v.lastIndexOf(':');
  if (i <= 0) return { host: v, port: defaultPort };
  const port = Number(v.slice(i + 1));
  return { host: v.slice(0, i), port: Number.isInteger(port) && port > 0 ? port : defaultPort };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): { config: Config; warnings: string[] } {
  const warnings: string[] = [];
  const { host, port } = splitHostPort(env.AIDH_DEP_DB_HOST ?? '', 5432);
  const sslmode = (env.AIDH_DEP_DB_SSLMODE ?? 'disable').trim().toLowerCase();
  const check = parseCheckTime(env.AIDH_SECRET_DAILY_CHECK_TIME);
  if (!check.valid) warnings.push('daily_check_time_invalid');
  const token = (env.AIDH_SECRET_TEST_HOOKS_TOKEN ?? '').trim();
  const config: Config = {
    port: Number(env.PORT) > 0 ? Number(env.PORT) : 8080,
    db: {
      host,
      port,
      database: env.AIDH_DEP_DB_DATABASE ?? '',
      user: env.AIDH_DEP_DB_USER ?? '',
      password: env.AIDH_DEP_DB_PASSWORD ?? '',
      ssl: sslmode !== '' && sslmode !== 'disable',
    },
    wecom: {
      host: (env.AIDH_DEP_WECOM_ROBOT_HOST ?? '').trim(),
      key: (env.AIDH_DEP_WECOM_ROBOT_KEY ?? '').trim(),
    },
    checkTime: check.value,
    testHooksToken: token === '' ? null : token,
  };
  return { config, warnings };
}
