import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

// 用例共享测试钩子的服务端时钟，必须串行（plan §6.5）
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts$/,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 15_000 },
  outputDir: path.join(os.tmpdir(), 'contract-reminder-e2e-results'),
  reporter: [['list']],
  use: {
    baseURL: process.env.AIDH_SERVICE_WEB_URL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1366, height: 900 },
    locale: 'zh-CN',
    ignoreHTTPSErrors: true,
  },
});
