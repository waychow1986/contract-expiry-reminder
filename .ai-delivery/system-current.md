# 系统现状：contract-expiry-reminder（合同到期提醒）

> 本文只记录仓库代码中已有的事实，每条注明出处（仓库相对路径与行号或段落）。
> 依据：交付 DLV-20261201-5A1ECA80BD2B V1 分支上的代码（本次交付新建了全部应用代码；交付开始前仓库只有 `README.md` 与 `.ai-delivery/constitution.md`，出处：`git show 13c58d8`、`git show cdc6a2d`）。
> 更新：交付 DLV-20261204-D8182F3F4B7F V1（Feature `002-v1`，登记/修改合同页超长时只留红字提醒）发布后的样子；本次只改了 `public/contract-form.js`，新增 `e2e/form-hints.spec.ts`，接口、数据模型、依赖与配置不变（出处：`git diff 2e8dbd4 HEAD -- . ':!.ai-delivery'`）。
> 更新：交付 DLV-20261208-E227A6A07162 V1（Feature `003-v1`，合同列表页标题旁显示当前筛选条件下的合同总数）发布后的样子；本次只改了 `public/contracts.html`、`public/contracts.js`、`public/style.css`，新增 `e2e/list-count.spec.ts`，接口、数据模型、依赖与配置不变（出处：`git diff 6ba9b20 HEAD -- . ':!.ai-delivery'`）。
> 更新：交付 DLV-20261210-07C3A568EB66 V1（Feature `004-v1`，合同列表到期日期相同时按合同名称（拼音规则）排序）发布后的样子；本次新增 `src/domain/name-sort-key.ts`、`migrations/002_name_sort_key.sql`、依赖 `pinyin-pro`，改了 `src/repo/contracts-repo.ts`（列表排序、登记/修改时写排序键、补算）与 `src/server.ts`（启动时补算），新增 `test/unit/name-sort-key.test.ts`、`test/integration/contracts-sort.test.ts`、`e2e/list-sort.spec.ts`；页面、接口路径与返回字段、配置不变（出处：`git diff da9396d HEAD -- . ':!.ai-delivery'`）。

## 1. 系统概况

- 合同到期提醒内部服务：登记合同，每天按北京时间的检查时间自动生成当天提醒清单，在页面显示，并发到企业微信群机器人。出处：`docs/deployment.json` `services[0].description`；`src/daily/scheduler.ts:11-13`。
- 单一服务 `web`：页面（静态文件）、JSON 接口、每日检查与群消息发送在同一个 Node.js 进程中。出处：`docs/deployment.json` `services[0]`；`src/server.ts:9-58`。
- 不设登录：所有页面与 `/api/contracts*`、`/api/today`、`/api/clock` 接口没有任何认证检查（只有测试钩子按令牌保护）。出处：`src/http/app.ts:104-109`；`src/http/routes/contracts.ts`；页头文字“公司内网 · 无需登录”出处：`public/common.js:75`。
- 持久化：PostgreSQL（表 `contracts`、`daily_runs`、`daily_run_items`、`outbound_messages`、`test_settings`、`schema_migrations`）。出处：`migrations/001_init.sql`；`src/db/migrate.ts:15-17`。

## 2. 技术栈与版本

| 项 | 版本/取值 | 出处 |
| --- | --- | --- |
| 运行时 | Node.js ≥ 22（`engines.node`）；容器镜像 `node:22-alpine` | `package.json` `engines`；`Dockerfile:2,10` |
| 语言 | TypeScript 6.0.3（`target ES2023`、`module/moduleResolution NodeNext`、`strict`），ESM（`"type": "module"`） | `package-lock.json`；`tsconfig.json`；`package.json` `type` |
| Web 框架 | fastify 5.12.8，@fastify/static 11.0.0 | `package.json`；`package-lock.json` |
| 数据库驱动 | pg 8.23.1 | 同上 |
| 日志 | pino 10.4.0 | 同上 |
| 汉字拼音 | pinyin-pro 3.29.5（精确版本；用于合同名称排序键） | `package.json` `dependencies`；`package-lock.json:2791-2795`；`src/domain/name-sort-key.ts:1` |
| 数据库 | PostgreSQL；平台容器镜像 `postgres:16-alpine`（说明中写明也可用客户提供的 PostgreSQL 13 及以上） | `docs/dependencies.json` `dependencies[db].container.image`、`recommendation.reason` |
| 前端 | 无框架、无构建：`public/` 下的原生 HTML/CSS/JS（浏览器脚本以 `script` 方式运行，全局对象 `App`） | `public/*`；`eslint.config.js:9-12`；`public/common.js:6` |
| 单元/集成测试 | vitest 5.1.2 | `package-lock.json`；`vitest.config.ts`；`vitest.integration.config.ts` |
| 端到端测试 | @playwright/test 1.65.1 | `package-lock.json`；`e2e/playwright.config.ts` |
| 静态检查 | eslint 10.16.0 + typescript-eslint（recommended） | `package-lock.json`；`eslint.config.js` |

## 3. 目录与模块

| 路径 | 职责 | 出处 |
| --- | --- | --- |
| `src/server.ts` | 进程入口：读配置 → 建连接池 → 执行迁移（失败每 2 秒重试，最多 30 次后退出）→ 为已有合同补算名称排序键（失败同样每 2 秒重试，最多 30 次后退出）→ 组装应用 → 启动恢复 → 监听 `0.0.0.0:PORT` → 启动节拍；SIGTERM/SIGINT 时关闭应用与连接池 | `src/server.ts:9-67`（补算：`:34-49`） |
| `src/config.ts` | 从环境变量读取配置（见第 5 节） | `src/config.ts:43-68` |
| `src/log.ts` | pino JSON 日志，`level` 输出为字符串标签，时间为 ISO；对 `key/url/body/name/counterparty/owner` 字段打码 | `src/log.ts:9-23` |
| `src/db/pool.ts` | 连接池（max 默认 10，连接超时 10 s，空闲 30 s；可设 `search_path`）；`date` 列按 `YYYY-MM-DD` 字符串返回，`bigint` 按数字返回；`withTransaction` | `src/db/pool.ts:4-40` |
| `src/db/migrate.ts` | 在咨询锁（键 72031001）下按文件名顺序执行 `migrations/*.sql`，记入 `schema_migrations` | `src/db/migrate.ts:6-39` |
| `src/time/beijing.ts` | 北京时间（固定 UTC+8）日历日计算，不依赖容器时区 | `src/time/beijing.ts:1-56` |
| `src/time/clock.ts`、`src/time/hookable-clock.ts` | 时钟抽象；测试钩子开启时可冻结的时钟（冻结存 `test_settings`，30 分钟真实时间后失效） | `src/time/clock.ts`；`src/time/hookable-clock.ts:5-43` |
| `src/domain/contract-status.ts` | 合同状态判定 `computeStatus` 与提醒文字 | `src/domain/contract-status.ts:20-39` |
| `src/domain/name-sort-key.ts` | 合同名称排序键 `nameSortKey`（拼音规则，见第 9 节） | `src/domain/name-sort-key.ts:1-34` |
| `src/domain/validate-contract.ts` | 登记/修改的输入校验与提示文字 | `src/domain/validate-contract.ts:57-92` |
| `src/repo/contracts-repo.ts` | 合同表读写（登记/修改时同时写 `name_sort_key`）、列表搜索/筛选/分页/排序、疑似重复查询、名称排序键补算 `backfillNameSortKeys`、标记/撤销已处理 | `src/repo/contracts-repo.ts:78-197` |
| `src/repo/runs-repo.ts` | 当天清单、发送记录的查询 | `src/repo/runs-repo.ts:39-74` |
| `src/daily/scheduler.ts` | 每 30 秒一次节拍：生成当天清单 → 在发送锁下首发或重试 → 把早于今天仍未发完的置为放弃 | `src/daily/scheduler.ts:9-101` |
| `src/daily/generate-run.ts` | 到检查时间后在一个事务中原子生成当天清单 | `src/daily/generate-run.ts:10-34` |
| `src/daily/send-run.ts` | 发送尝试（占用—发送—确认）、中断恢复 | `src/daily/send-run.ts:18-205` |
| `src/daily/retry-schedule.ts` | 重试间隔 10 分钟，超过当天 23:59:59 放弃 | `src/daily/retry-schedule.ts:3-10` |
| `src/wecom/*` | 企业微信群机器人客户端、发送结果归类、Markdown 消息生成与拆分 | `src/wecom/wecom-client.ts`；`src/wecom/wecom-errors.ts`；`src/wecom/format-message.ts` |
| `src/http/app.ts`、`src/http/routes/*` | Fastify 应用组装、安全响应头、错误处理、各接口 | `src/http/app.ts:44-115` |
| `public/` | 四个页面：今日提醒 `index.html`、合同列表 `contracts.html`、合同详情 `contract-detail.html`、登记/修改 `contract-form.html`，公共脚本 `common.js` | `public/*.html` `<title>`；`public/common.js` |
| `migrations/001_init.sql`、`migrations/002_name_sort_key.sql` | 初始表结构；合同表增加名称排序键列与索引 | `migrations/001_init.sql`；`migrations/002_name_sort_key.sql` |
| `scripts/probe/` | 依赖探测脚本（数据库、群机器人） | `scripts/probe/db.sh`；`scripts/probe/wecom-robot.sh` |
| `test/unit`、`test/integration`、`e2e/` | 单元、集成（连真实数据库与 dev 群机器人）、端到端测试 | `vitest.config.ts`；`vitest.integration.config.ts`；`e2e/playwright.config.ts` |
| `docs/dependencies.json`、`docs/deployment.json` | 依赖声明、部署声明 | 文件本身 |

## 4. 命令

| 用途 | 命令 | 出处 |
| --- | --- | --- |
| 安装依赖 | `npm ci --no-audit --no-fund` | `.ai-delivery/features/001-v1/runtime/deployment.json` `developerSetupCommands`；`README.md` |
| 构建 | `npm run build`（`tsc -p tsconfig.build.json`，输出 `dist/`） | `package.json` `scripts.build`；`tsconfig.build.json` |
| 启动 | `npm start`（`node dist/server.js`）；`npm run dev`（先构建再启动）；默认端口 8080 | `package.json` `scripts`；`src/config.ts:51` |
| 静态检查 | `npm run lint`（`eslint .`）、`npm run typecheck`（`tsc --noEmit -p tsconfig.json`） | `package.json` `scripts` |
| 单元测试 | `npm run test:unit`（`test/unit/**/*.test.ts`） | `package.json`；`vitest.config.ts` |
| 集成测试 | `npm run test:integration`（`test/integration/**/*.test.ts`，单测超时 60 s，文件串行执行；每个测试文件在 dev 数据库中建独立 schema `it_<随机>`，结束后删除；真实调用 dev 群机器人） | `vitest.integration.config.ts`；`test/integration/helpers.ts:27-66`；`README.md` |
| 端到端测试 | `npx playwright test -c e2e/playwright.config.ts`；需环境变量 `AIDH_SERVICE_WEB_URL` 与 `AIDH_SECRET_TEST_HOOKS_TOKEN`，服务须以同一令牌启动；单 worker 串行 | `e2e/playwright.config.ts`；`e2e/support.ts:3-6`；`README.md`；`.ai-delivery/features/001-v1/runtime/deployment.json` `functionalTests` |
| 容器镜像 | 两阶段构建（`npm ci` → `npm run build` → `npm prune --omit=dev`），运行阶段以用户 10001 运行，`EXPOSE 8080`，`CMD node dist/server.js`；镜像内含 `public/` 与 `migrations/` | `Dockerfile` |

## 5. 配置（环境变量）

| 变量 | 含义与默认 | 出处 |
| --- | --- | --- |
| `PORT` | 监听端口，非正数或未设时为 8080 | `src/config.ts:51`；`Dockerfile:11` |
| `AIDH_DEP_DB_HOST` | `主机名:端口`，端口缺省 5432 | `src/config.ts:45` |
| `AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD` | 数据库名、用户、口令 | `src/config.ts:55-57` |
| `AIDH_DEP_DB_SSLMODE` | 缺省 `disable`；其他非空值时启用 TLS（`rejectUnauthorized: false`） | `src/config.ts:46,58`；`src/db/pool.ts:19` |
| `AIDH_DEP_WECOM_ROBOT_HOST` | 群机器人接口 `主机名:端口`（端口缺省 443）；为空视为未配置 | `src/config.ts:61`；`src/wecom/wecom-client.ts:17-21,33-35` |
| `AIDH_DEP_WECOM_ROBOT_KEY` | 群机器人 webhook 的 key（机密）；为空视为未配置 | `src/config.ts:62`；`docs/dependencies.json` |
| `AIDH_SECRET_DAILY_CHECK_TIME` | 每日检查时间 `HH:MM`（北京时间），缺省 `09:00`；格式不对时用 09:00 并记 `daily_check_time_invalid` 警告 | `src/config.ts:27-34,47-48`；`src/server.ts:12` |
| `AIDH_SECRET_TEST_HOOKS_TOKEN` | 非空时开启测试钩子（第 7.3 节）；不提供时这些接口不存在 | `src/config.ts:49,65`；`src/http/app.ts:107-109` |
| `LOG_LEVEL` | 日志级别，缺省 `info` | `src/log.ts:9` |
| `NODE_ENV` | 镜像中设为 `production`（代码中未读取） | `Dockerfile:11` |

## 6. 外部依赖与部署

- `db`（PostgreSQL）：dev、test 都有真实实例；推荐由平台以容器运行（`postgres:16-alpine`，用户 `app`、库 `contracts`、存储 2 GiB、口令为平台生成的机密 `DB_PASSWORD`、`SSLMODE=disable`）；探测脚本 `scripts/probe/db.sh`（用 python3 标准库完成 PostgreSQL 登录握手，不写口令）。出处：`docs/dependencies.json` `dependencies[0]`；`scripts/probe/db.sh`。
- `wecom-robot`（企业微信群机器人 webhook）：由客户提供，接入字段 `HOST`、`KEY`（机密）；dev、test 各用测试群的机器人；探测脚本 `scripts/probe/wecom-robot.sh` 发送一条空内容 markdown 消息判断可达与 key 是否有效（errcode 93000 表示 key 无效），不在群里产生消息、不打印 key。出处：`docs/dependencies.json` `dependencies[1]`；`scripts/probe/wecom-robot.sh`。
- 机密 `TEST_HOOKS_TOKEN`（仅 test 环境，必填）与 `DAILY_CHECK_TIME`（dev、test，可选）。出处：`docs/dependencies.json` `secrets`。
- 部署：服务 `web`，用仓库根目录 `Dockerfile` 构建，端口 8080，健康检查 `/healthz`，对外暴露；无测试身份。出处：`docs/deployment.json` `services`、`testIdentities`。
- 告警日志规则：`level` 为 `error`/`fatal`（高）；`event=wecom_send_failed` 60 分钟内 3 次（中）；`event=wecom_send_uncertain`（中）；`event=daily_send_abandoned`（高）。出处：`docs/deployment.json` `operations.errorLogRules`。

## 7. 接口

### 7.1 通用约定

- 错误响应统一为 `{ "error": { "code", "message", ...附加字段 } }`；其他 4xx 一律 `BAD_REQUEST`“请求格式不正确”；未处理异常为 500 `INTERNAL`“操作失败，请稍后重试”（日志只记错误码）；未匹配路由 404 `NOT_FOUND`。出处：`src/http/app.ts:86-100`；`src/http/errors.ts`。
- 请求体上限 16 KiB；`application/json` 空请求体按“无请求体”处理，非法 JSON 返回 400。出处：`src/http/app.ts:55,72-84`。
- 所有响应带安全头：CSP `default-src 'self'`（含 `frame-ancestors 'none'`）、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`、`X-Frame-Options: DENY`。出处：`src/http/app.ts:37-42,67-70`。
- 静态页面由 @fastify/static 从 `public/` 提供，`/` 对应 `index.html`，不设缓存头。出处：`src/http/app.ts:19,102`。
- 时间字段以北京时间 ISO 8601（`+08:00`，精确到秒）返回；日期为 `YYYY-MM-DD`。出处：`src/time/beijing.ts:44-48`；`src/repo/contracts-repo.ts:50-69`。
- 合同 id 路径参数须为 1–15 位数字，否则按 404 `CONTRACT_NOT_FOUND`“该合同已不存在”。出处：`src/http/routes/contracts.ts:8-11`；`src/http/errors.ts:12`。

### 7.2 端点

| 方法与路径 | 说明 | 出处 |
| --- | --- | --- |
| `GET /healthz` | 执行 `SELECT 1`：成功 `{status:"ok"}`，失败 503 `{status:"db_unavailable"}` | `src/http/routes/health.ts:6-14` |
| `GET /api/clock` | 服务端当前时刻、今天（北京日历日）、星期、检查时间 | `src/http/routes/health.ts:16-20` |
| `GET /api/contracts?q=&status=&page=` | 合同列表：`q` 对名称、对方单位、负责人做不区分大小写的包含匹配（`%`、`_`、`\` 按字面）；`status` ∈ `not_due/due_soon/overdue/handled`；`page` 从 1 起，每页 20 条；按到期日期升序 → 名称排序键 `name_sort_key` 升序（拼音规则，见第 9 节）→ id 升序（`ORDER BY due_date ASC, name_sort_key ASC, id ASC`），搜索、筛选与各页均用同一顺序；返回 `{total,page,pageSize,items}`（排序键不出现在返回中）；参数不合法 400 `INVALID_QUERY` | `src/http/routes/contracts.ts:23-39`；`src/repo/contracts-repo.ts:40,72-116`（排序：`:111`） |
| `GET /api/contracts/:id` | 单个合同 | `src/http/routes/contracts.ts:41-45` |
| `POST /api/contracts` | 登记，201；校验失败 400 `VALIDATION_FAILED`（含 `fields`）；同名且同对方单位时 409 `DUPLICATE_SUSPECTED`（含 `duplicate`），请求带 `confirmDuplicate: true` 时跳过该检查 | `src/http/routes/contracts.ts:13-18,47-57,107-111` |
| `PUT /api/contracts/:id` | 全量修改，规则同登记；到期日期变化时清除“已处理” | `src/http/routes/contracts.ts:59-71`；`src/repo/contracts-repo.ts:135-146` |
| `DELETE /api/contracts/:id` | 删除，204；关联的清单条目级联删除 | `src/http/routes/contracts.ts:73-79`；`migrations/001_init.sql:52` |
| `POST /api/contracts/:id/handled` | 标记已处理：只在未处理且今天 ≥ 到期日期 − 提前天数（快到期或已过期）时成功；否则 409 `STATUS_CHANGED`（含当前 `contract`） | `src/http/routes/contracts.ts:81-92`；`src/repo/contracts-repo.ts:181-188` |
| `DELETE /api/contracts/:id/handled` | 撤销已处理：只在已处理时成功，否则 409 `STATUS_CHANGED` | `src/http/routes/contracts.ts:94-105`；`src/repo/contracts-repo.ts:190-196` |
| `GET /api/today` | 今天的提醒：`date/weekday/checkTime/totalContracts`；`run` 为 null（未到检查时间或尚未生成）或 `{generatedAt, counts{total,overdue,dueSoon}, items[]}`；`delivery{status,sentAt,sentCount,attemptCount,lastAttemptAt,failureReason,failureReasonText,nextRetryAt}`，未生成时 `status` 为 `pending_check` | `src/http/routes/today.ts:11-65` |

合同对象字段：`id,name,counterparty,owner,dueDate,remindDays,remindStartDate,handled,handledAt,status,daysLeft,daysOverdue,statusText,createdAt,updatedAt`。出处：`src/repo/contracts-repo.ts:22-38`、`:50-69`（`toContract` 不输出 `name_sort_key`）。

清单条目字段：`contractId,name,counterparty,owner,dueDate,category,days,statusText,handledNow,canMarkHandled`（前 7 项为生成时的快照，`handledNow`、`canMarkHandled` 按合同当前值计算）。出处：`src/http/routes/today.ts:27-35`。

### 7.3 测试钩子（仅在 `AIDH_SECRET_TEST_HOOKS_TOKEN` 非空时注册）

请求头 `x-test-hooks-token` 与令牌比较（SHA-256 后定时比较），不符一律 404。出处：`src/http/routes/test-hooks.ts:29-42`。

| 方法与路径 | 说明 | 出处 |
| --- | --- | --- |
| `PUT /api/test/clock` `{now}` | 冻结服务端时间（存库，重启后保持，30 分钟后自动失效） | `src/http/routes/test-hooks.ts:45-51`；`src/time/hookable-clock.ts` |
| `DELETE /api/test/clock` | 解除冻结 | `src/http/routes/test-hooks.ts:53-56` |
| `POST /api/test/scheduler/tick` | 立即执行一次节拍，返回同 `/api/today` | `src/http/routes/test-hooks.ts:58-61` |
| `PUT /api/test/wecom-fault` `{mode: none\|unreachable}` | 模拟群机器人不可达（发往 `127.0.0.1:1`，真实连接被拒）；存库 | `src/http/routes/test-hooks.ts:13-27,63-68`；`src/http/app.ts:53`；`src/wecom/wecom-client.ts:14-15` |
| `GET /api/test/runs/:date/messages` | 某天实际发出的消息记录（含正文与涉及的合同 id） | `src/http/routes/test-hooks.ts:70-79`；`src/repo/runs-repo.ts:58-69` |
| `DELETE /api/test/runs/:date` | 删除某天的清单与发送记录；不能删真实今天（409 `REAL_TODAY`） | `src/http/routes/test-hooks.ts:81-86` |
| `POST /api/test/exit` | 202 后约 200 ms 退出进程（模拟重启） | `src/http/routes/test-hooks.ts:88-92`；`src/http/app.ts:108` |

### 7.4 出站：企业微信群机器人

- `POST https://{HOST}/cgi-bin/webhook/send?key={KEY}`，请求体 `{"msgtype":"markdown","markdown":{"content":...}}`；连接超时 5 s，总超时 15 s；不复用连接。出处：`src/wecom/wecom-client.ts:5-6,37-80`。
- 结果归类：HTTP 200 且 `errcode=0` 为成功；`errcode=45009` 为 `RATE_LIMITED`；其他 errcode 或响应格式不对为 `REJECTED`；非 200 为 `UNREACHABLE`；请求发出前的网络错误/超时为明确失败（`UNREACHABLE`/`TIMEOUT`），请求发出后的超时或中断为“结果不确定”。未配置地址为 `NOT_CONFIGURED`。出处：`src/wecom/wecom-errors.ts:1-31`；`src/daily/send-run.ts:41-43`。
- 消息格式：标题 `## 📅 合同到期提醒 · {日期}`，汇总行“今日共 n 份合同需要处理：已过期 a 份，快到期 b 份”（始终为当天整份清单的数字），按“已过期（k）”“快到期（k）”分组列出每条“名称｜对方单位｜负责人：…｜到期：…｜状态”，结尾提示到系统中标记已处理；用户文字转义 Markdown 符号与 `< > &`、换行换成空格。超过 4000 字节时按顺序拆成多条，标题加“（第 x/y 条）”，每份合同只在一条中。出处：`src/wecom/format-message.ts:24-90`。

## 8. 数据模型（`migrations/001_init.sql`、`migrations/002_name_sort_key.sql`）

| 表 | 主要字段与约束 | 出处 |
| --- | --- | --- |
| `contracts` | `id bigserial` 主键；`name varchar(100)`、`counterparty varchar(100)`、`owner varchar(20)`（均非空且去空格后不为空）；`due_date date`；`remind_days integer`（0–365）；`handled boolean` 默认 false；`handled_at`、`created_at`、`updated_at timestamptz`；索引 `contracts_due_idx (due_date, id)`；`name_sort_key text COLLATE "C"` 可空（名称排序键，应用算出的纯 ASCII，按字节比较；登记/修改时写入，已有行在启动时补算）；索引 `contracts_due_name_idx (due_date, name_sort_key, id)` | `migrations/001_init.sql:3-15`；`migrations/002_name_sort_key.sql:1-5`；`src/repo/contracts-repo.ts:15,126-146,148-173` |
| `daily_runs` | 每天一行，主键 `run_date date`；`generated_at`、`check_time`；`send_status` ∈ `sending/sent/no_reminders/retrying/nothing_to_send/abandoned`；`attempt_count`、`last_attempt_at`、`last_error_code`、`last_wecom_errcode`、`next_retry_at`、`sent_at`、`updated_at` | `migrations/001_init.sql:17-31` |
| `outbound_messages` | 每条实际发给企业微信的消息：`run_date`（级联删除）、`attempt_no`、`part_no/part_total`、`body`、`status` ∈ `sending/sent/failed/uncertain`、`error_code`、`wecom_errcode`、`created_at`、`finished_at` | `migrations/001_init.sql:33-47` |
| `daily_run_items` | 当天清单快照，主键 `(run_date, contract_id)`；合同五项信息快照、`category` ∈ `overdue/due_soon`、`days`、`delivery` ∈ `pending/sending/sent`、`message_id`；随 `daily_runs` 或 `contracts` 删除而级联删除 | `migrations/001_init.sql:49-64` |
| `test_settings` | 测试钩子的键值（`clock`、`wecom_fault`） | `migrations/001_init.sql:66-67`；`src/time/hookable-clock.ts:24`；`src/http/routes/test-hooks.ts:16` |
| `schema_migrations` | 已执行的迁移文件名 | `src/db/migrate.ts:15-17,26` |

## 9. 业务规则

- 日期一律按北京时间（UTC+8）的日历日计算。出处：`src/time/beijing.ts:1-9`；`src/http/context.ts:21`。
- 合同状态（今天为 T，提醒开始日 = 到期日期 − 提前提醒天数）：已处理 → `handled`；T < 提醒开始日 → `not_due`“未到提醒期”；T > 到期日期 → `overdue`“已过期（已过 N 天）”；否则 `due_soon`“快到期（还剩 N 天）”（到期当天还剩 0 天）。SQL 中有同样的判定表达式用于筛选。出处：`src/domain/contract-status.ts:20-35`；`src/repo/contracts-repo.ts:43-46`。
- 输入校验：名称、对方单位、负责人、到期日期、提前提醒天数均必填（去首尾空格）；名称与对方单位最多 100 字、负责人最多 20 字（按 Unicode 码点）；天数为 0–365 的整数；日期须为有效的 `YYYY-MM-DD`；失败提示形如“不能保存：缺少 合同名称、负责人；……。”。出处：`src/domain/validate-contract.ts:22-92`。
- 修改：到期日期变化时清除“已处理”与处理时间；只改提前天数等其他项时保留“已处理”。出处：`src/repo/contracts-repo.ts:135-146`。
- 合同列表顺序：到期日期从早到晚（不按状态分组）；到期日期相同按合同名称排序键升序；排序键也相同（同名或按规则无法区分）按 id（登记先后）升序。出处：`src/repo/contracts-repo.ts:111`；`test/integration/contracts-sort.test.ts:27-108`。
- 名称排序键 `nameSortKey(name)`：名称先做 NFKC 规范化（全角与半角视为相同），逐字符生成“字元”，每个字元后接一个空格作结束符（因此前面相同时较短的在前）：汉字 → 无声调小写拼音（pinyin-pro 逐字取常用读音，ü 写作 `v`；同音字视为相同；多音字如“重/行/长”取 `zhong/xing/chang`），字典里没有拼音的汉字 → `~` + 6 位十六进制码点（排在所有字母之后）；拉丁字母 → 去掉附加符号后的小写字母（不区分大小写，与拼音一起按字母顺序）；数字 → 数字本身（排在字母之前）；其他字符 → `!` + 6 位十六进制码点（排在数字之前）。键只含 ASCII，数据库按字节（`COLLATE "C"`）比较。出处：`src/domain/name-sort-key.ts:3-34`；`migrations/002_name_sort_key.sql:2-4`；`test/unit/name-sort-key.test.ts:7-61`。
- 排序键的写入与补算：登记、修改时按名称写入 `name_sort_key`；服务启动时（迁移之后、监听之前）`backfillNameSortKeys` 为排序键为空的合同按 id 每批 500 条补算，只写排序键、不改 `updated_at`，补算期间名称被改的行跳过（`WHERE name = $2 AND name_sort_key IS NULL`），可重入，返回补算条数。代码注释约定：修改键规则或升级 pinyin-pro 时，须在新迁移中把 `name_sort_key` 置空，让启动补算重新计算。出处：`src/repo/contracts-repo.ts:126-173`；`src/server.ts:34-49`；`src/domain/name-sort-key.ts:12-13`。
- 当天清单生成：当前时刻 ≥ 当天检查时间且当天还没有 `daily_runs` 行时，在一个事务中插入当天行（`ON CONFLICT DO NOTHING`）并把所有“未处理且 T ≥ 到期日期 − 提前天数”的合同写成快照；清单为空时当天状态为 `no_reminders`（不发消息）。错过检查时间后进程恢复，当天的下一次节拍补做。出处：`src/daily/generate-run.ts:10-34`。
- 清单顺序：已过期在前（过期天数多的在前），快到期在后（剩余天数少的在前），同序按合同 id。出处：`src/repo/runs-repo.ts:33-35`。
- 节拍：进程启动后立即执行一次，此后每 30 秒一次，同一进程内串行；首发与重试在 PostgreSQL 咨询锁（`hashtext(current_schema()||':send')`）下进行，防止多个节拍或实例同时发送；早于今天仍为 `sending/retrying` 的日子置为 `abandoned` 并记 `daily_send_abandoned`。出处：`src/daily/scheduler.ts:9-101`。
- 发送（占用—发送—确认）：只发“未发出、合同仍存在且当前未处理”的条目；每条消息先在事务中写入 `outbound_messages(status=sending)` 并把条目置为 `sending`，再调用企业微信，然后确认：成功 → 消息 `sent`、条目 `sent`；结果不确定 → 消息 `uncertain`、条目按已发出（`sent`）处理，保证不重复；明确失败 → 消息 `failed`、条目退回 `pending` 并停止本次剩余各条。出处：`src/daily/send-run.ts:14-135`。
- 当天状态：全部发出 → `sent`；有失败 → 10 分钟后重试（`retrying`，`next_retry_at`），重试时刻超过当天 23:59:59 则 `abandoned`，不跨日补发；重试前待发条目全部已处理或删除时 → 之前发出过为 `sent`，否则 `nothing_to_send`。出处：`src/daily/send-run.ts:94-147`；`src/daily/retry-schedule.ts`；`src/daily/scheduler.ts:61-64`。
- 中断恢复：启动时与每次发送前，把仍为 `sending` 的消息置为 `uncertain`、其条目置为 `sent`（按已发出处理），再重算当天尝试次数与状态。出处：`src/daily/send-run.ts:149-205`；`src/server.ts:52`；`src/daily/send-run.ts:20`。
- 页面“今日提醒”的发送状态文字（`delivery.failureReasonText`）：未配置 / 暂时无法访问 / 响应超时 / 发送过于频繁 / 拒绝了消息（错误码 n）。出处：`src/wecom/wecom-errors.ts:33-43`；`src/http/routes/today.ts:49-61`。

## 10. 页面

| 页面 | 内容 | 出处 |
| --- | --- | --- |
| `/`（`index.html`） | 今日提醒：当天清单、发送状态（待检查 / 已生成清单，正在发送到企业微信群 / 已发送到企业微信群 / 今日无提醒，未发送群消息 / 无需发送 / 发送失败，等待自动重试 / 发送失败，今天不再重试）、标记与撤销已处理 | `public/index.html`；`public/index.js:9-45` |
| `/contracts.html` | 合同列表：标题“合同列表”旁显示当前筛选条件下的合同总数“共 n 份”（见下）；关键字搜索、状态筛选、分页，查看/修改/标记/撤销/删除 | `public/contracts.html`；`public/contracts.js` |
| `/contract-detail.html?id=` | 合同详情：修改、标记/撤销已处理、删除 | `public/contract-detail.html`；`public/contract-detail.js` |
| `/contract-form.html[?id=]` | 登记或修改；疑似重复时可确认后继续保存；输入超长时即时提示（超长项只显示红字上限提醒、隐藏灰字说明，见下） | `public/contract-form.html`；`public/contract-form.js` |

- 登记/修改合同页的字段提示（登记与修改模式相同）：每项下方有红字提示 `#{k}-msg` 与灰字说明 `#{k}-hint`；合同名称、对方单位、负责人的灰字分别为“最多 100 字”“最多 100 字”“最多 20 字；只用于显示和群消息，不关联账号”。出处：`public/contract-form.html:20-34`。
  - 这三项（`MAX = { name: 100, counterparty: 100, owner: 20 }`）超长时（输入时去首尾空格按码点计数超过上限，或点“保存”被服务端以 `TOO_LONG` 拒绝），红字为“合同名称最多 100 字”/“对方单位最多 100 字”/“负责人最多 20 字”，同时给灰字说明加 `hidden`（整行不显示），输入框 `aria-describedby` 改为只引用 `{k}-msg`；不超长时（包括删回上限以内、为空、“请填写……”等其他提示）去掉 `hidden`、灰字原文照常显示，`aria-describedby` 恢复为 `{k}-msg {k}-hint`。超长内容不截断、不能保存。出处：`public/contract-form.js:8,21-32,110,127-131`。
  - 到期日期、提前提醒天数的说明与提醒不受上述规则影响，由 `preview()` 维护。出处：`public/contract-form.js:27,43`。
- 合同列表页的合同总数：只在标题旁显示一处——标题行 `.title-line` 内 `<h1>合同列表</h1>` 后的 `<span id="count" class="sub title-count" data-testid="contract-count" aria-live="polite">`；筛选栏（搜索框、状态下拉、“重置”一行）不再有总数。出处：`public/contracts.html:15,22-32`。
  - 每次列表加载成功后由 `render()` 写入“共 ' + r.total + ' 份”，`total` 为 `GET /api/contracts` 在当前关键字 `q` 与状态 `status` 下所有页的合计（不是当前页条数），无结果时为“共 0 份”。搜索（输入后 300 ms）、状态筛选、重置/清除筛选、翻页、标记/撤销已处理与删除后都经 `load()` 重新加载。出处：`public/contracts.js:27-35,44-56,76,124,129-130,145-147`。
  - 只采用最后一次发出的请求的结果（`seq` 序号），先发后到的旧结果不覆盖；加载失败时清空总数（不保留旧数字），同时显示表格区的错误与重试。出处：`public/contracts.js:8,28,35-41`。
  - 样式：标题与总数同行、按基线对齐、窄屏可换行；总数不折行，内容为空时不显示（`.title-count:empty{display:none}`）。出处：`public/style.css:22-23`。
- 合同列表页的行顺序即 `GET /api/contracts` 返回的顺序（到期日期 → 名称拼音规则 → 登记先后，见第 9 节），页面不再排序；“到期日期”列表头为“到期日期 ↑”（`aria-sort="ascending"`，提示“按到期日期从近到远排列”），没有切换排序的操作。出处：`public/contracts.js:85,99`；`src/repo/contracts-repo.ts:111`。
- 页面的“今天”取服务端 `/api/clock`，不用浏览器本地时间；用户文字一律以 `textContent`/`createElement` 写入，不拼接 HTML。出处：`public/common.js:1-2,68-72`。

## 11. 安全与日志约定

- 群机器人地址与 key 只在服务端从环境变量读取，只在发出请求时拼入 URL，不进入日志、错误信息与接口返回。出处：`src/config.ts:60-63`；`src/wecom/wecom-client.ts:23-26,54`。
- 日志：JSON 一行一条，只记事件名、合同 id、错误码等；请求日志只记方法、路由模板、状态码与耗时（不记查询串与请求体，`/healthz` 为 debug 级）；对 `key/url/body/name/counterparty/owner` 字段打码；启动失败时只输出错误码。出处：`src/log.ts:5-23`；`src/http/app.ts:57-65`；`src/server.ts:70-73`。
- 主要日志事件：`migrations_applied`、`name_sort_keys_backfilled`（只记补算条数）/`name_sort_keys_backfill_retry`（warn）/`name_sort_keys_backfill_failed`（fatal，随后退出）、`server_started`、`contract_created/updated/deleted/marked_handled/unmarked_handled`、`daily_run_generated`、`wecom_send_ok`、`wecom_send_failed`、`wecom_send_uncertain`、`daily_send_abandoned`、`scheduler_tick_failed`、`unhandled_error`、`http_request`。出处：`src/server.ts`（补算事件：`:38,43,46`）；`src/http/routes/contracts.ts`；`src/daily/*.ts`；`src/http/app.ts`。
- 测试钩子仅在配置了令牌时注册，令牌不符返回 404。出处：`src/http/app.ts:107-109`；`src/http/routes/test-hooks.ts:38-42`。

## 12. 测试

- 单元测试：北京日历日、合同状态、群消息格式与拆分、重试时刻、输入校验、发送结果归类、合同名称排序键（`test/unit/name-sort-key.test.ts`）。出处：`test/unit/*.test.ts`。
- 集成测试（真实 PostgreSQL 与 dev 群机器人，每文件独立 schema）：合同接口、列表搜索筛选、每日检查、日志隐私、测试钩子、企业微信发送、合同列表排序（S1–S8：按到期日期不分组、同日按名称、同名按登记先后、跨页、搜索筛选组合、修改后重排与标记不动、启动补算可重入、接口形状不变；`test/integration/contracts-sort.test.ts:26-134`）。出处：`test/integration/*.test.ts`；`test/integration/helpers.ts`。
- 端到端（Playwright，经测试钩子冻结时间；自造合同名以 `E2E-<编号>-` 开头，模拟日期取 2200 年以后）：登记、超长、修改与删除、搜索筛选、到点生成清单、群消息与页面一致、标记已处理与改日期、同日不重复、失败重试；登记/修改页超长时只留红字、灰字说明的隐藏与恢复、超长时点“保存”不保存不截断（`e2e/form-hints.spec.ts`，单独运行：`npx playwright test -c e2e/playwright.config.ts form-hints.spec.ts`）；合同列表页标题旁的总数：不加筛选、多页合计与翻页不变、关键字/状态/两者同时/重置/清除筛选/无结果、标记/撤销/删除后更新、页面只有一处总数、旧结果不覆盖新结果与加载失败时不显示数字（`e2e/list-count.spec.ts` L1–L5，单独运行：`npx playwright test -c e2e/playwright.config.ts list-count.spec.ts`）；合同列表排序：不加筛选时到期日期递增、同日按名称与登记先后无关、同名先登记的在上、跨页无重复无遗漏、搜索/状态筛选及组合、除顺序外页面内容不变（`e2e/list-sort.spec.ts` E1–E5，单独运行：`npx playwright test -c e2e/playwright.config.ts list-sort.spec.ts`）。出处：`e2e/list-sort.spec.ts:41-140`；`.ai-delivery/features/004-v1/runtime/deployment.json` `functionalTests`；`e2e/contracts.spec.ts`；`e2e/daily.spec.ts`；`e2e/form-hints.spec.ts`；`e2e/list-count.spec.ts:62-192`；`.ai-delivery/features/003-v1/runtime/deployment.json` `functionalTests`；`e2e/support.ts:8-30`；`.ai-delivery/features/002-v1/runtime/deployment.json` `functionalTests`。
- 冒烟集：`SMK-001`“合同到期提醒 V1 端到端用例”，命令 `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts`（运行 `e2e/` 下全部用例，含 `form-hints.spec.ts`、`list-count.spec.ts`、`list-sort.spec.ts`）；`SMK-002`“登记/修改合同页超长时只留红字提醒”，命令 `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts form-hints.spec.ts`。`SMK-003`“合同列表页标题旁显示合同总数（list-count.spec.ts）”，命令 `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts list-count.spec.ts`。本分支的冒烟集中还没有单独针对 `list-sort.spec.ts` 的条目。出处：`.ai-delivery/smoke/index.json`；`e2e/` 目录。
