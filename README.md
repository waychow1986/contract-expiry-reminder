# contract-expiry-reminder
AIDelivery Hub project: 下一阶段新项目：带定时任务的内部服务（合同到期提醒）

## 本地运行

需要 Node 22+ 与 PostgreSQL；连接信息从环境变量读取（`AIDH_DEP_DB_*`、`AIDH_DEP_WECOM_ROBOT_*`，见 `docs/dependencies.json`）。

```bash
npm ci
npm run build && node dist/server.js        # http://localhost:8080
npm run lint && npm run typecheck
npm run test:unit
npm run test:integration                    # 连 dev 数据库与 dev 群机器人
AIDH_SERVICE_WEB_URL=http://localhost:8080 AIDH_SECRET_TEST_HOOKS_TOKEN=<令牌> \
  npx playwright test -c e2e/playwright.config.ts   # 服务需以同一令牌启动
```
