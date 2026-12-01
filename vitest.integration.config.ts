import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // 共用真实的 dev 群机器人：逐个文件执行，避免超过每分钟 20 条的限制
    fileParallelism: false,
  },
});
