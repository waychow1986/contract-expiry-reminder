# 编码计划：合同到期提醒 V1

依据：已确认意图第 2 版（AC1–AC11、假设 A1–A8）、`spec.md`（FR-001～FR-032、D-1～D-7、SEC-1～SEC-4、LF-001～LF-011、SA1～SA8）、已批准原型第 2 轮（`prototype/`，R1–R14）、项目宪章。
本项目还没有 `.ai-delivery/system-current.md`，仓库中只有 `README.md` 与交付文档，没有任何代码、CI 或基础设施定义：本计划全部是新建文件，没有要沿用或改动的现有约定。

本次一并写出（属于编码计划，实现中改动它们属于实质变化，需 `replan`）：

- `docs/dependencies.json`：依赖声明 v3（2 个依赖、2 个应用机密）
- `scripts/probe/db.sh`、`scripts/probe/wecom-robot.sh`：探测脚本
- `docs/deployment.json`：部署声明 v2（1 个服务，含 `operations.errorLogRules`）
- `.ai-delivery/features/001-v1/runtime/deployment.json`：开发者命令

---

## 1. 总体做法与理由

| 决定 | 做法 | 理由（指回） |
|---|---|---|
| 服务形态 | **一个**服务 `web`：Node.js（TypeScript）+ Fastify，同一进程提供页面、JSON 接口和每日检查/发送的定时循环 | 宪章“最简单架构”；需求只有一个内部小系统（范围、约束）。不拆前后端服务、不引入消息队列 |
| 页面 | 服务直接提供静态 HTML + 原生 JS + CSS（沿用原型的页面结构与 `style.css`），通过 JSON 接口取数，**不引入前端框架和前端构建** | 原型就是这一形态（`prototype/*.html`、`app.js`），LF-001～LF-010 按原型还原最直接 |
| 持久化 | PostgreSQL（依赖 `db`，平台以容器运行）。合同、已处理、当天清单、每条合同当天的发送记录、发送状态全部存库 | D-5“重启后保持不变”、AC8“重启也不能重复发”：状态必须在进程外持久保存；部署声明没有给服务挂卷的字段，服务容器不能自带持久文件，所以不用 SQLite |
| 群机器人 | 依赖 `wecom-robot`（客户提供），服务端以 HTTPS POST 调用企业微信群机器人 webhook，`msgtype: markdown` | 范围第 5 项、AC5、FR-027/028、约束（地址只在服务端） |
| 时间 | 全部按北京时间（固定 UTC+8，中国不实行夏令时）计算日历日，不依赖容器时区 | 假设 A6 |
| 定时 | 进程内每 30 秒一次“节拍”（tick），每次都按数据库状态判断该做什么；启动时立即执行一次 | AC3、A2（未运行时恢复后当天补做）、FR-031（10 分钟重试）。不依赖平台 cron（平台没有提供） |
| 幂等 | 当天清单以 `run_date` 为主键一次性原子生成；每份合同当天的发送以“先占用、后发送、再确认”的行记录保证最多一次 | AC8、FR-020、FR-030、D-4 |

不做：登录与权限（AC11、不做的事第 4 条）；历史清单、手动重发、操作记录、导入导出（spec 14.4 未纳入）；页面上配置机器人地址或检查时间（A7、SEC-1）。

## 2. 改哪些文件与顺序

全部为新建。实现按下列顺序推进，每完成一组按验收标准在本地 `git commit`（见 agent-pod 约定）；每组先写测试（tdd 技能）。

| 序 | 文件 | 内容 | 对应 |
|---|---|---|---|
| 0 | `package.json`、`package-lock.json`、`tsconfig.json`、`tsconfig.build.json`、`eslint.config.js`、`vitest.config.ts`、`vitest.integration.config.ts`、`.gitignore`、`.dockerignore`、`Dockerfile` | 工程骨架；依赖：运行时 `fastify`、`@fastify/static`、`pg`、`pino`；开发 `typescript`、`vitest`、`eslint`、`typescript-eslint`、`@types/pg`、`@playwright/test@1.65.1`（固定版本，见风险 RK6） | 部署声明 |
| 1 | `src/config.ts` | 读取 `AIDH_DEP_DB_*`、`AIDH_DEP_WECOM_ROBOT_*`、`AIDH_SECRET_DAILY_CHECK_TIME`、`AIDH_SECRET_TEST_HOOKS_TOKEN`、`PORT`（默认 8080）；检查时间格式 `HH:MM`，缺省或非法时用 `09:00` 并记一条 warn | A1、A7 |
| 1 | `src/time/beijing.ts`、`src/time/clock.ts` | 北京日历日、日期加减、星期、当天 23:59:59 的时刻；`Clock` 接口（系统时钟；测试钩子开启时可被覆盖，见 §6） | A6 |
| 1 | `src/log.ts` | pino JSON 日志，`level` 输出为字符串标签；只记事件名、合同 id、错误码；不记录合同名称/对方单位/负责人、请求查询串、群机器人地址与 key | SEC-2、宪章 |
| 2 | `migrations/001_init.sql`、`src/db/pool.ts`、`src/db/migrate.ts` | 建表（§4）；启动时在 `pg_advisory_lock` 下按文件名顺序执行未执行的迁移 | D-5 |
| 3 | `src/domain/contract-status.ts` | 状态判定（未到提醒期/快到期/已过期/已处理）、还剩/已过 N 天、提醒开始日期 | 第 3 节术语、D-1、AC4、AC10 |
| 3 | `src/domain/validate-contract.ts` | 必填（去首尾空格）、长度（按字符数：100/100/20）、天数 0–365 整数、日期格式 | FR-002～FR-004、SA1 |
| 3 | `src/repo/contracts-repo.ts`、`src/http/routes/contracts.ts` | 合同增删改查、列表（搜索、筛选、排序、分页）、标记/撤销已处理、重复提示 | AC1、AC2、AC6、AC7、AC10、FR-001～FR-017、FR-023～FR-025 |
| 4 | `public/style.css`、`public/common.js`、`public/contracts.html`、`public/contracts.js`、`public/contract-form.html`、`public/contract-form.js`、`public/contract-detail.html`、`public/contract-detail.js` | 合同列表、登记/修改、详情页面 | AC1、AC2、AC10、AC11、LF-001、LF-006～LF-010 |
| 5 | `src/daily/generate-run.ts`、`src/repo/runs-repo.ts` | 当天清单的原子生成 | AC3、FR-018～FR-020、FR-011、R9 |
| 5 | `src/http/routes/today.ts`、`public/index.html`、`public/index.js` | 今日提醒页与接口（清单、统计、发送状态） | AC4、FR-021、FR-022、FR-026、FR-032、LF-002～LF-005、LF-007 |
| 6 | `src/wecom/format-message.ts` | 群消息 Markdown 生成、转义、按 4096 字节拆分并标“第 x/y 条” | AC5、FR-028、FR-029、D-7、LF-011 |
| 6 | `src/wecom/wecom-client.ts` | 调用 webhook，把结果归类为 成功/明确失败/结果不确定（§5.3） | AC5、AC9 |
| 6 | `src/daily/send-run.ts`、`src/daily/scheduler.ts` | 发送（占用—发送—确认）、失败重试、启动时的恢复、每 30 秒节拍 | AC5、AC8、AC9、FR-027、FR-030、FR-031、A2、A3、A8 |
| 7 | `src/http/routes/test-hooks.ts` | 只在测试环境开放的造数入口（§6.3） | 可测性 |
| 7 | `src/http/app.ts`、`src/server.ts`、`src/http/routes/health.ts` | 组装、安全响应头、健康检查、启动顺序（迁移 → 恢复 → 监听 → 节拍） | 部署声明 |
| 8 | `test/unit/**`、`test/integration/**`、`e2e/**` | 见 §7（各组实现时测试先行，此处只列位置） | 全部 AC |
| 9 | `.ai-delivery/features/001-v1/reports/implementation.md` | 实现报告（进度、实现中自定的事项、冒烟用例更新：本次为新项目，无既有冒烟） | 平台约定 |

不改：平台路径（`.github/**`、`.ai-delivery/` 下的平台文件等）；`docs/dependencies.json`、`docs/deployment.json`、探测脚本与开发者命令已在本步写好，实现中只在 `replan` 后改。`README.md` 可补一段本地运行说明（非必须）。

## 3. 接口契约（服务 `web` 对页面的 JSON 接口）

接口契约的位置：本节（实现后以 `src/http/routes/*.ts` 为准，第 12 步写入系统现状）。所有接口不需要登录、不带任何身份（AC11、SEC-3）。请求与响应均为 `application/json; charset=utf-8`，请求体上限 16 KB。日期一律 `YYYY-MM-DD`（北京日历日），时刻一律 ISO 8601 带 `+08:00`。

### 3.1 通用

错误响应体：

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "不能保存：缺少 合同名称、负责人。", "fields": [ { "field": "name", "code": "REQUIRED" } ] } }
```

| HTTP | `error.code` | 何时 | 页面行为（出处） |
|---|---|---|---|
| 400 | `VALIDATION_FAILED` | 登记/修改校验不通过；`fields[].code` ∈ `REQUIRED`、`TOO_LONG`、`INVALID_DAYS`、`INVALID_DATE` | 表单顶部列出全部问题，对应输入项标红（FR-002～FR-004、LF-008） |
| 400 | `INVALID_QUERY` | 列表参数非法（`status` 不在取值内、`page` 非正整数） | — |
| 404 | `CONTRACT_NOT_FOUND` | 对已删除/不存在的合同查看、修改、删除、标记、撤销 | 提示“该合同已不存在”，回到列表或今日提醒页（第 7 节、SA6） |
| 409 | `DUPLICATE_SUSPECTED` | 名称与对方单位都与另一份合同相同且 `confirmDuplicate` 不为 `true`；附 `duplicate: {id, name, counterparty, dueDate}` | 提示可能重复，再点一次“保存”以 `confirmDuplicate: true` 重新提交（FR-006） |
| 409 | `STATUS_CHANGED` | 标记已处理时合同不是快到期/已过期；撤销时合同不是已处理；附 `contract`（最新的合同对象） | 不改动，提示“合同状态已变化”并显示最新状态（第 7 节、SA6） |
| 404 | `NOT_FOUND` | 未知路径；测试钩子未开启时访问 `/api/test/*` | — |
| 500 | `INTERNAL` | 未预期错误（响应不含堆栈与内部信息） | 提示“操作失败，请稍后重试” |

合同对象 `Contract`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | integer | 合同编号 |
| `name` | string | 合同名称，1–100 字符 |
| `counterparty` | string | 对方单位，1–100 字符 |
| `owner` | string | 负责人，1–20 字符 |
| `dueDate` | string(date) | 到期日期 |
| `remindDays` | integer | 提前提醒天数 0–365 |
| `remindStartDate` | string(date) | `dueDate − remindDays`（FR-013） |
| `handled` | boolean | 是否已对当前到期日期标记已处理 |
| `handledAt` | string(date-time) \| null | 标记时刻 |
| `status` | string | **公开观察点**：`not_due`（未到提醒期）、`due_soon`（快到期）、`overdue`（已过期）、`handled`（已处理），按服务端的“今天”判定（D-1） |
| `daysLeft` | integer \| null | `status = due_soon` 时为 `dueDate − 今天`（≥0），否则 null |
| `daysOverdue` | integer \| null | `status = overdue` 时为 `今天 − dueDate`（≥1），否则 null |
| `statusText` | string | `未到提醒期`、`快到期（还剩 N 天）`、`已过期（已过 N 天）`、`已处理` |
| `createdAt`、`updatedAt` | string(date-time) | |

字符数按 Unicode 码点计（`[...s].length`），与 PostgreSQL `varchar(n)` 一致。

### 3.2 端点

| 方法与路径 | 请求 | 成功响应 | 错误码 | 对应 |
|---|---|---|---|---|
| `GET /healthz` | — | 200 `{"status":"ok"}`（数据库可达）；数据库不可达 503 `{"status":"db_unavailable"}` | — | 部署声明 |
| `GET /api/clock` | — | 200 `{ "now": "…+08:00", "today": "2026-12-01", "weekday": "周二", "checkTime": "09:00" }` | — | 表单预览（FR-007）、页头日期（LF-002）用服务端的“今天” |
| `GET /api/contracts` | 查询参数：`q`（可选，去首尾空格后为空则不过滤；在 `name`/`counterparty`/`owner` 中做不区分大小写的包含匹配，`%`、`_`、`\` 按字面匹配）；`status`（可选，`not_due`\|`due_soon`\|`overdue`\|`handled`）；`page`（可选，默认 1） | 200 `{ "total": 58, "page": 1, "pageSize": 20, "items": [Contract…] }`；排序 `dueDate` 升序，再按 `id` 升序；`page` 超过总页数时 `items` 为空 | `INVALID_QUERY` | FR-014～FR-017、AC10、R13、R14、SA3 |
| `POST /api/contracts` | `{ "name": string, "counterparty": string, "owner": string, "dueDate": "YYYY-MM-DD", "remindDays": integer\|string, "confirmDuplicate"?: boolean }`（文字去首尾空格后保存） | 201 `Contract` | `VALIDATION_FAILED`、`DUPLICATE_SUSPECTED` | FR-001～FR-006、AC1 |
| `GET /api/contracts/{id}` | — | 200 `Contract` | `CONTRACT_NOT_FOUND` | FR-013 |
| `PUT /api/contracts/{id}` | 与 POST 相同（五项全量） | 200 `Contract`；`dueDate` 与原值不同时清除已处理（`handled=false`、`handledAt=null`）；只改 `remindDays` 时保留已处理 | `VALIDATION_FAILED`、`DUPLICATE_SUSPECTED`（排除自身）、`CONTRACT_NOT_FOUND` | FR-008～FR-010、AC2、AC7、A4、SA2 |
| `DELETE /api/contracts/{id}` | — | 204 | `CONTRACT_NOT_FOUND` | FR-012、AC2、R5 |
| `POST /api/contracts/{id}/handled` | — | 200 `Contract`（`status=handled`）；只在当前 `status ∈ {due_soon, overdue}` 时生效 | `CONTRACT_NOT_FOUND`、`STATUS_CHANGED` | FR-023、FR-024、AC6、R7 |
| `DELETE /api/contracts/{id}/handled` | — | 200 `Contract`（按当前值重新判定） | `CONTRACT_NOT_FOUND`、`STATUS_CHANGED` | FR-025、R6 |
| `GET /api/today` | — | 200 `Today`（见下） | — | FR-021、FR-022、FR-026、FR-032、AC4、AC9 |

修改与删除不做乐观锁，后保存的为准（SA6）。

`Today` 响应：

```json
{
  "date": "2026-12-01", "weekday": "周二", "checkTime": "09:00",
  "totalContracts": 9,
  "run": {
    "generatedAt": "2026-12-01T09:00:03+08:00",
    "counts": { "total": 5, "overdue": 3, "dueSoon": 2 },
    "items": [
      { "contractId": 1, "name": "…", "counterparty": "…", "owner": "…", "dueDate": "2026-11-20",
        "category": "overdue", "days": 11, "statusText": "已过期（已过 11 天）",
        "handledNow": false, "canMarkHandled": true }
    ]
  },
  "delivery": {
    "status": "sent",
    "sentAt": "2026-12-01T09:00:12+08:00", "sentCount": 5,
    "attemptCount": 1, "lastAttemptAt": "…", "failureReason": null, "failureReasonText": null,
    "nextRetryAt": null
  }
}
```

- `run`：当天清单尚未生成时为 `null`（页面显示“今日清单将在 HH:MM 自动生成”，FR-022）。`items` 为生成时的快照（FR-021、SA4），已删除的合同不在其中；排序：已过期在前、`days` 大的在前，快到期在后、`days` 小的在前，同序按 `contractId`（R13）。`counts` 按 `items` 计算。
- `handledNow`：该合同当前是否已处理（FR-026：划线并显示“已处理”，操作变为“撤销”）；`canMarkHandled`：该合同当前状态为快到期/已过期。
- `delivery.status` 是 **公开观察点**（页面横幅另以 `data-send-status` 属性给出同一取值）：

| 取值 | 含义 | 页面文案（FR-032、LF-003） |
|---|---|---|
| `pending_check` | 当天清单尚未生成 | 待检查 |
| `sending` | 清单已生成、首次发送正在进行（通常只持续几秒） | 已生成清单，正在发送到企业微信群（辅助显示，编码自定，见 §9） |
| `sent` | 清单中应发的合同都已成功发到群里 | 已发送到企业微信群（`sentAt`、`sentCount`，今天不会重复发送） |
| `no_reminders` | 当天清单为空，不发群消息 | 今日无提醒，未发送群消息 |
| `retrying` | 有未发出的合同，等待自动重试 | 发送失败，等待自动重试（最近尝试时间、失败原因、下次重试时间、已尝试次数） |
| `nothing_to_send` | 重试前清单中未发出的合同都已处理或删除，且一份都没发出过 | 无需发送（SA5） |
| `abandoned` | 当天已到 23:59:59 仍有未发出的合同，不再重试 | 发送失败，今天不再重试（辅助显示，编码自定，A8） |

- `failureReason` 取值与 `failureReasonText`（不含机器人地址，SEC-1）：`NOT_CONFIGURED`“群机器人地址未配置”（SA7）、`UNREACHABLE`“群机器人地址暂时无法访问”、`TIMEOUT`“群机器人响应超时”、`RATE_LIMITED`“群机器人发送过于频繁”、`REJECTED`“群机器人拒绝了消息（错误码 N）”（N 为企业微信 `errcode`，例如 93000 表示地址无效）。

### 3.3 与企业微信群机器人之间的接口（出站）

- 请求：`POST https://{AIDH_DEP_WECOM_ROBOT_HOST}/cgi-bin/webhook/send?key={AIDH_DEP_WECOM_ROBOT_KEY}`，`Content-Type: application/json`，体 `{"msgtype":"markdown","markdown":{"content":"<正文>"}}`；`HOST` 为 `主机名:端口`，端口 443 时照常拼入。连接超时 5 秒，总超时 15 秒。
- 响应：HTTP 200 且 `{"errcode":0,"errmsg":"ok"}` 为成功；`errcode` 45009 归为 `RATE_LIMITED`；其他非 0 归为 `REJECTED`（记录 `errcode` 数字）。
- 平台限制（企业微信公开文档）：markdown `content` 最长 4096 字节（UTF-8）；每个机器人每分钟最多 20 条。拆分按 4000 字节留余量。
- 正文格式（FR-028、LF-011，与原型 `wecom-message.html` 一致）：

```
## 📅 合同到期提醒 · 2026-12-01（第 1/2 条）      ← 只有拆分时才带“（第 x/y 条）”
今日共 5 份合同需要处理：已过期 3 份，快到期 2 份
**已过期（3）**
• **办公楼租赁合同**｜上海华茂置业有限公司｜负责人：王敏｜到期：2026-11-20｜<font color="warning">已过期（已过 11 天）</font>
**快到期（2）**
• **云服务器采购合同**｜杭州云启科技有限公司｜负责人：张伟｜到期：2026-12-01｜<font color="comment">快到期（还剩 0 天）</font>
> 处理完成后请在“合同到期提醒”系统中标记为已处理。
```

  汇总行写当天整份清单的数字；拆分时每条只列本条的合同，组标题只在本条含该组合同时出现、括号中的数字为本条下面实际列出的条数（验收退回意见修订；重试时同样），每份合同只出现在一条中（FR-029）。不 @ 任何人、不含页面链接（SEC-4）。
- 用户文字的转义（D-7、SA8）：对合同名称、对方单位、负责人中的 `\` `*` `_` `` ` `` `[` `]` `#` 加反斜杠，`<` `>` `&` 换成 `&lt;` `&gt;` `&amp;`，换行替换为空格。企业微信 markdown 是否按此原样显示属于待验证假设 H2（§10）。

## 4. 数据模型（`migrations/001_init.sql`，PostgreSQL）

```sql
CREATE TABLE schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE contracts (
  id            bigserial PRIMARY KEY,
  name          varchar(100) NOT NULL CHECK (btrim(name) <> ''),
  counterparty  varchar(100) NOT NULL CHECK (btrim(counterparty) <> ''),
  owner         varchar(20)  NOT NULL CHECK (btrim(owner) <> ''),
  due_date      date         NOT NULL,
  remind_days   integer      NOT NULL CHECK (remind_days BETWEEN 0 AND 365),
  handled       boolean      NOT NULL DEFAULT false,
  handled_at    timestamptz  NULL,
  created_at    timestamptz  NOT NULL,
  updated_at    timestamptz  NOT NULL
);
CREATE INDEX contracts_due_idx ON contracts (due_date, id);

-- 每天一行：当天清单与发送状态（AC3、AC8、AC9、FR-020、FR-032）
CREATE TABLE daily_runs (
  run_date          date PRIMARY KEY,                 -- 北京日历日
  generated_at      timestamptz NOT NULL,
  check_time        text        NOT NULL,             -- 生成时生效的检查时间 HH:MM
  send_status       text        NOT NULL CHECK (send_status IN
                      ('sending','sent','no_reminders','retrying','nothing_to_send','abandoned')),
  attempt_count     integer     NOT NULL DEFAULT 0,
  last_attempt_at   timestamptz NULL,
  last_error_code   text        NULL,                 -- NOT_CONFIGURED|UNREACHABLE|TIMEOUT|RATE_LIMITED|REJECTED
  last_wecom_errcode integer    NULL,
  next_retry_at     timestamptz NULL,
  sent_at           timestamptz NULL,                 -- 最后一份应发合同成功发出的时刻
  updated_at        timestamptz NOT NULL
);

-- 当天清单的每一条（生成时的快照）与该合同当天的发送记录
CREATE TABLE outbound_messages (
  id             bigserial PRIMARY KEY,
  run_date       date        NOT NULL REFERENCES daily_runs(run_date) ON DELETE CASCADE,
  attempt_no     integer     NOT NULL,
  part_no        integer     NOT NULL,
  part_total     integer     NOT NULL,
  body           text        NOT NULL,                -- 发出的 markdown 正文（只存库，不写日志）
  status         text        NOT NULL CHECK (status IN ('sending','sent','failed','uncertain')),
  error_code     text        NULL,
  wecom_errcode  integer     NULL,
  created_at     timestamptz NOT NULL,
  finished_at    timestamptz NULL
);

CREATE TABLE daily_run_items (
  run_date       date    NOT NULL REFERENCES daily_runs(run_date) ON DELETE CASCADE,
  contract_id    bigint  NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,   -- 删除合同即从当天清单去掉（SA4）
  name           varchar(100) NOT NULL,
  counterparty   varchar(100) NOT NULL,
  owner          varchar(20)  NOT NULL,
  due_date       date    NOT NULL,
  remind_days    integer NOT NULL,
  category       text    NOT NULL CHECK (category IN ('overdue','due_soon')),
  days           integer NOT NULL,                     -- 已过天数或剩余天数
  delivery       text    NOT NULL DEFAULT 'pending' CHECK (delivery IN ('pending','sending','sent')),
  message_id     bigint  NULL REFERENCES outbound_messages(id),
  PRIMARY KEY (run_date, contract_id)
);

-- 只在测试钩子开启时读写（§6.3）
CREATE TABLE test_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL);
```

- “已处理”用 `handled` 表示；`PUT` 时 `due_date` 变化则同一语句把 `handled=false, handled_at=null`（D-2、A4）。
- 合同状态在 SQL 中按参数 `$today` 计算（列表筛选与计数用同一表达式，保证页面与筛选一致）：`handled` → `handled`；`$today < due_date - remind_days` → `not_due`；`$today > due_date` → `overdue`；否则 `due_soon`。
- 没有软删除：删除即 `DELETE`（D-6）。

## 5. 关键机制

### 5.1 当天清单的生成（AC3、FR-018～FR-020、FR-011、A2、R9）

每次节拍：若 `now ≥ 今天的检查时间` 且 `daily_runs` 中没有今天，在**一个事务**中：

1. `INSERT INTO daily_runs(run_date=今天, send_status='sending', …) ON CONFLICT (run_date) DO NOTHING RETURNING run_date`；没有返回行说明已生成（重启、并发、重复执行），结束。
2. `INSERT INTO daily_run_items … SELECT … FROM contracts WHERE NOT handled AND $today >= due_date - remind_days`，同时写入快照、`category`、`days`。
3. 若插入 0 行，把 `send_status` 置为 `no_reminders`（A3：不发消息）。

结果：当天清单只生成一次，生成之后登记、修改、撤销都不改变它包含哪些合同（R9、D-3）；系统在检查时间未运行时，启动后的第一个节拍即补做（A2）；检查时间之前启动则等待。只处理“今天”，不补生成以前的日期（A8）。

### 5.2 发送：占用—发送—确认（AC5、AC8、AC9、FR-027～FR-031、SA5）

触发：生成后同一节拍立即发送一次；之后节拍发现 `send_status='retrying'`、`run_date=今天` 且 `now ≥ next_retry_at` 时重试。整个发送过程在 `pg_try_advisory_lock(<固定键>)` 下进行，拿不到锁就跳过本节拍（防止两个节拍或两个实例同时发送）。

1. **选出待发**：`delivery='pending'` 且合同仍存在、当前 `handled=false` 的条目（重试时去掉期间已处理或已删除的，FR-031）。
   - 若为空：之前有过已发出的条目 → `sent`；一份都没发出过 → `nothing_to_send`（SA5）。结束。
2. **组消息**：按 §3.3 的顺序与格式生成，按 4000 字节拆成若干条（第 x/y 条按本次要发的条数编号）。
3. **逐条发送**，每条：
   a. 事务内：插入 `outbound_messages(status='sending')`，把该条包含的条目 `delivery` 改为 `sending`、`message_id` 指向它，提交（占用落库）；
   b. 调用 webhook；
   c. 事务内按结果确认：成功 → 消息 `sent`、条目 `sent`；**明确未送达**（连接被拒、域名解析失败、连接超时、HTTP 非 200、`errcode≠0`）→ 消息 `failed`、条目退回 `pending`，并停止发送本次剩余各条；**结果不确定**（请求已发出但等待响应超时或连接中断）→ 消息 `uncertain`、条目视为 `sent`（理由见下）。
4. **更新状态**：`attempt_count+1`、`last_attempt_at`；全部发出 → `sent` 与 `sent_at`；仍有 `pending` → 若 `last_attempt_at + 10 分钟 ≤ 今天 23:59:59` 则 `retrying`、`next_retry_at = last_attempt_at + 10 分钟`，否则 `abandoned`（A8、R10）。
5. **未配置**：`AIDH_DEP_WECOM_ROBOT_HOST` 或 `KEY` 为空时不发请求，按明确失败处理，`last_error_code='NOT_CONFIGURED'`（SA7）。

**启动恢复**：进程启动时，把仍为 `sending` 的消息改为 `uncertain`、对应条目改为 `sent`，再按第 4 步重算当天状态。

**“结果不确定”按已发出处理（技术决定，记下理由）**：进程在请求发出后、确认落库前被中断，或请求已发出但响应超时，此时无法知道企业微信是否已经发到群里。需求原文与 AC8 明确要求“就算系统中途重启过也不能重复发”，因此这一窗口按“最多一次”处理：不再重发，并写一条 `warn` 日志 `event=wecom_send_uncertain`（只含 `runDate`、`messageId`）。正常的发送失败（地址不可达、拒绝、限流）都是明确未送达，照常重试（AC9）。代价是极少数情况下（毫秒级窗口内的崩溃，或企业微信已收到却 15 秒都没响应）当天的这条可能漏发，页面显示为“已发送”。见风险 RK3。

### 5.3 节拍（`src/daily/scheduler.ts`）

- 启动顺序：迁移 → 启动恢复 → 开始监听端口 → 立即一次节拍 → 之后每 30 秒一次（`setTimeout` 链，上一次结束后再排下一次，不会重叠）。
- 每次节拍：①按 5.1 生成；②按 5.2 首发或重试；③把早于今天且仍为 `retrying` 或 `sending` 的行置为 `abandoned`（A8）。
- 节拍中的异常只记一条 `error` 日志（`event=scheduler_tick_failed`，不含合同内容），不让进程退出，下一个节拍会再试。
- 30 秒的粒度意味着生成时间在检查时间后 0–30 秒，重试在预定时间后 0–30 秒；规格中的时间（09:00、每 10 分钟）是计划时刻，这一误差不改变产品行为。

### 5.4 页面

- 静态文件由 `@fastify/static` 从 `public/` 提供；路由：`/` → `index.html`（今日提醒），`/contracts.html`，`/contract-form.html`（`?id=` 时为修改），`/contract-detail.html?id=`。
- 视觉以原型 `style.css` 为基础，去掉原型专用元素（橙色场景条、“已定 R#”标记、`rules.html`、“原型演示提示”、导航中的“群消息样例”），见 spec 第 12 节。
- 所有用户文字用 `textContent` 或 `createElement` 写入页面，不拼接 HTML（D-7）。响应头：`Content-Security-Policy: default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`（不内联脚本与样式）。
- 页头日期、表单预览、“到期日期早于今天”的提示都按 `GET /api/clock` 返回的服务端“今天”计算，不用浏览器本地时间（A6）。
- 表单的重复确认：收到 `DUPLICATE_SUSPECTED` 后显示提示并记下“已提示”；再次点“保存”时带 `confirmDuplicate: true`；修改任一输入项后清除“已提示”（FR-006）。
- 列表的搜索输入做 300 毫秒防抖；改变搜索或筛选回到第 1 页；“重置”与“清除筛选”清空两者（FR-017）。
- 删除、标记已处理、撤销都先弹确认框（LF-010），文案沿用原型；接口返回 `CONTRACT_NOT_FOUND`/`STATUS_CHANGED` 时按 §3.1 提示并刷新。

### 5.5 安全与日志（SEC-1～SEC-4、宪章·安全与隐私）

- 群机器人地址只来自 `AIDH_DEP_WECOM_ROBOT_HOST`/`KEY` 环境变量，只在 `wecom-client.ts` 中拼成 URL；任何日志、错误响应、页面、`outbound_messages` 中都不出现 URL 与 key。webhook 调用的异常只取错误码（如 `ECONNREFUSED`、`UND_ERR_CONNECT_TIMEOUT`）归类，不记录异常消息原文（其中可能带 URL）。
- Fastify 自带的请求日志关闭，改为自写的请求完成日志：`method`、路由模板（如 `/api/contracts/:id`）、`statusCode`、耗时；不记录查询串（搜索关键字可能含合同内容）和请求体。
- pino 配置 `redact` 兜底：`*.key`、`*.url`、`*.body`、`*.name`、`*.counterparty`、`*.owner`。
- 数据库访问一律参数化查询；搜索的 `%`、`_`、`\` 转义。
- 没有登录（AC11）；“仅限公司内网”由部署网络保证，见风险 RK5。

## 6. 可测性约定

### 6.1 关键控件的无障碍角色与可见名称

| 页面 | 控件 | 角色 | 可见名称 / 定位 |
|---|---|---|---|
| 所有页 | 导航 | `navigation` 中的 `link` | “今日提醒”“合同列表”；当前页带 `aria-current="page"`（LF-001） |
| 今日提醒、合同列表 | 登记入口 | `link` | “+ 登记合同”；空状态时“登记第一份合同” |
| 今日提醒 | 页标题 | `heading` level 1 | “今日提醒清单” |
| 今日提醒 | 发送状态横幅 | `status`，`aria-label="发送状态"` | 属性 `data-send-status` = §3.2 `delivery.status` 取值 |
| 今日提醒 | 统计 | 四个带标签的数字，`data-stat` = `today`/`overdue`/`dueSoon`/`total` | “今日提醒”“已过期”“快到期”“已登记合同” |
| 今日提醒 | 清单表格 | `table`，`aria-label="今日提醒清单"`；每行 `data-contract-id` | 列头“合同名称”“对方单位”“负责人”“到期日期”“状态”“操作” |
| 今日提醒 | 行操作 | `button` | “标记已处理”；当天已标记的行为“撤销” |
| 合同列表 | 搜索框 | `searchbox` | `aria-label="搜索合同名称、对方单位或负责人"` |
| 合同列表 | 状态筛选 | `combobox` | `aria-label="状态"`，选项“全部状态”“未到提醒期”“快到期”“已过期”“已处理” |
| 合同列表 | 重置 | `button` | “重置” |
| 合同列表 | 份数 | 文本，`data-testid="contract-count"` | “共 n 份” |
| 合同列表 | 表格 | `table`，`aria-label="合同列表"`；每行 `data-contract-id` | |
| 合同列表 | 行操作 | `link` “查看”“修改”；`button` “标记已处理”“撤销已处理”“删除” | |
| 合同列表 | 分页 | `navigation`，`aria-label="分页"`；页码 `button`，`aria-label="第 n 页"` | |
| 登记/修改 | 输入项 | `textbox` “合同名称”“对方单位”“负责人”；日期输入 “到期日期”；`spinbutton` “提前多少天提醒” | `<label for>` 关联；出错项 `aria-invalid="true"` |
| 登记/修改 | 表单错误 | `alert` | 以“不能保存：”开头 |
| 登记/修改 | 重复提示 | `alert` | 含“可能重复登记” |
| 登记/修改 | 提醒预览 | `status`，`aria-label="提醒预览"` | |
| 登记/修改 | 按钮 | `button` “保存”；`link` “取消” | |
| 详情 | 标题 | `heading` level 1 = 合同名称 | 状态标签 `data-status` = `Contract.status` |
| 详情 | 操作 | `button` “标记已处理”/“撤销已处理”、`link` “修改”、`button` “删除” | |
| 确认框 | 对话框 | `dialog`（`aria-modal="true"`），名称为标题：“标记为已处理”“撤销已处理”“删除合同” | 按钮“取消”与确认按钮“标记已处理”/“撤销”/“删除” |
| 操作结果提示 | 轻提示 | `status`，`data-testid="toast"` | |

### 6.2 造数与清理

- 默认用公开接口：`POST /api/contracts` 造合同，`POST/DELETE /api/contracts/{id}/handled` 造已处理，`DELETE /api/contracts/{id}` 清理。端到端用例的合同名称统一加前缀 `E2E-<运行编号>-`，用例结束时删除自己造的合同。
- 直接改库：不需要。

### 6.3 只在测试环境开放的造数入口（测试钩子）

需要这些入口的原因：每日检查在 09:00 才发生、“之后各天”需要跨日、重试要等 10 分钟、发送失败与系统重启是罕见状态（AC3、AC6～AC9）。

- **开启条件**：服务的环境变量 `AIDH_SECRET_TEST_HOOKS_TOKEN` 非空（依赖声明中的应用机密，只声明 `test` 环境）。未设置时所有 `/api/test/*` 返回 404，节拍与时钟只用系统时间，不读 `test_settings`。
- **调用**：请求头 `X-Test-Hooks-Token: <令牌>`（常量时间比较）；令牌不对返回 404。端到端用例从 `AIDH_SECRET_TEST_HOOKS_TOKEN` 取令牌（平台向 `functionalTests` 注入应用机密的 `test` 值，见 `runtime/candidate.md`）。

| 方法与路径 | 请求 | 响应 | 作用 |
|---|---|---|---|
| `PUT /api/test/clock` | `{ "now": "2201-03-04T08:59:00+08:00" }` | 200 `{ "now", "today" }` | 冻结服务端时间（存 `test_settings`，重启后保持），页面、接口、节拍全部使用它；冻结在设置后 30 分钟（按真实时间）自动失效，防止用例中断后测试环境停在模拟日期 |
| `DELETE /api/test/clock` | — | 204 | 恢复系统时间 |
| `POST /api/test/scheduler/tick` | — | 200 `Today` | 立即同步执行一次节拍（与定时节拍走同一段代码），免去等待 30 秒 |
| `PUT /api/test/wecom-fault` | `{ "mode": "unreachable" \| "none" }` | 200 `{ "mode" }` | `unreachable` 时发送改连 `127.0.0.1:1`（真实的连接被拒，走同一段客户端代码），用于造“地址暂时不可用”；存 `test_settings`，重启后保持 |
| `GET /api/test/runs/{date}/messages` | — | 200 `{ "messages": [ { "id", "attemptNo", "partNo", "partTotal", "status", "errorCode", "wecomErrcode", "contractIds": [..], "body" } ] }` | 读取当天实际发给企业微信的正文与企业微信的返回码。企业微信群机器人没有读消息的接口，这是自动化证明 AC5（消息与页面一致）、AC8（同一合同当天只出现一次）的唯一途径；正文只返回给持令牌的测试 |
| `DELETE /api/test/runs/{date}` | — | 204；`date` 等于真实的今天时 409 | 清理模拟日期产生的当天清单与发送记录 |
| `POST /api/test/exit` | — | 202，随后进程以退出码 0 退出（容器由平台重启） | 在测试环境造“系统中途重启”（AC8、A2） |

使用约定：端到端用例只使用远期的模拟日期（2200 年以后、每次运行按时间戳取不同日期，避免与真实日期和上一轮冲突），用完 `DELETE /api/test/runs/{date}`、`DELETE /api/test/clock`、`PUT /api/test/wecom-fault {"mode":"none"}`，并删除自造的合同。模拟日期下，测试环境中其他人登记的合同也会按模拟日期进入清单并真实发到测试群，断言只针对自造合同（AC5 的“一致”比较整份清单与整份消息，不受影响）。

### 6.4 公开观察点

| 状态 | 从哪里读 | 取值 |
|---|---|---|
| 合同状态 | `GET /api/contracts`、`GET /api/contracts/{id}` 的 `status`；详情页状态标签 `data-status` | `not_due`、`due_soon`、`overdue`、`handled` |
| 当天清单 | `GET /api/today` 的 `run`（`null` 表示未生成） | 条目 `category` ∈ `overdue`、`due_soon` |
| 当天发送状态 | `GET /api/today` 的 `delivery.status`；页面横幅 `data-send-status` | `pending_check`、`sending`、`sent`、`no_reminders`、`retrying`、`nothing_to_send`、`abandoned` |
| 失败原因 | `delivery.failureReason` | `NOT_CONFIGURED`、`UNREACHABLE`、`TIMEOUT`、`RATE_LIMITED`、`REJECTED` |

### 6.5 端到端用例怎么运行

Playwright（`@playwright/test` 1.65.1，与镜像预装的 Chromium 版本一致，用镜像的 `PLAYWRIGHT_BROWSERS_PATH`），配置 `e2e/playwright.config.ts`：`baseURL = process.env.AIDH_SERVICE_WEB_URL`、`workers: 1`、`fullyParallel: false`（用例共享测试钩子的时钟，必须串行）、失败时截图与 trace 输出到仓库外的 `$TMPDIR`。命令见 §7.2 的 `functionalTests`。

## 7. 怎么证明做对

### 7.1 测试分层与覆盖

宪章“测试与质量”：群机器人对接的 contract、integration 与 end-to-end 测试都打真实的企业微信测试群机器人（开发时为 `dev` 实例，测试环境为 `test` 实例）；不写企业微信的模拟服务。

**单元测试**（`test/unit/`，vitest，不连数据库与网络）：

| 文件 | 断言 | 对应 |
|---|---|---|
| `beijing.test.ts` | UTC 23:30 是北京次日；日期加减跨月跨年；星期 | A6 |
| `contract-status.test.ts` | 到期前 N+1 天为未到提醒期、前 N 天为快到期（还剩 N 天）、当天“还剩 0 天”、次日“已过 1 天”；N=0；已处理优先 | AC3、AC4、A5、A6 |
| `validate-contract.test.ts` | 每项为空/只有空格 → REQUIRED 且列出全部缺项；101 字/21 字 → TOO_LONG（按码点，含 emoji）；天数 -1、366、1.5、“abc” → INVALID_DAYS；0、365 通过；去首尾空格 | AC1、FR-002～FR-004、SA1 |
| `format-message.test.ts` | 标题、汇总行、分组与顺序、每行字段与“｜”、末行提示（对照 LF-011）；无 @、无链接；转义 `*_[]#<>&` 与换行；超过 4000 字节拆分、“第 x/y 条”、每份合同只出现一次、每条 ≤ 4096 字节；单条时不带“第 x/y 条” | AC5、FR-028、FR-029、D-7 |
| `retry-schedule.test.ts` | 下次重试 = 上次 + 10 分钟；超过 23:59:59 → `abandoned` | AC9、A8、R10 |
| `wecom-errors.test.ts` | 错误归类：ECONNREFUSED/ENOTFOUND/连接超时 → 明确失败；响应超时 → 不确定；errcode 45009 → RATE_LIMITED；其他 → REJECTED；归类结果与文案不含 URL/key | AC9、SEC-1 |

**集成测试**（`test/integration/`，vitest，连 `db` 的 `dev` 实例与 `wecom-robot` 的 `dev` 实例）：每个测试文件建一个独立 schema（`it_<随机>`，连接参数 `search_path`），跑迁移，结束时 `DROP SCHEMA … CASCADE`；应用以 `buildApp({config, clock})` 在进程内创建，用 `app.inject` 调接口，时钟用可注入的假时钟。

| 文件 | 场景 | 对应 |
|---|---|---|
| `contracts-api.test.ts` | 登记/查看/修改/删除；缺项 400 与 `fields`；重复 409 后 `confirmDuplicate` 成功；修改到期日期清除已处理、只改天数保留；标记已处理只对快到期/已过期，否则 409；撤销；对已删除合同 404；无任何身份头即可全部操作 | AC1、AC2、AC6、AC7、AC11、FR-006、FR-009、FR-010、SA6 |
| `contracts-list.test.ts` | 关键字在三字段中匹配、大小写不敏感、`%`/`_` 字面匹配、空关键字不过滤；四种状态筛选；组合；排序；每页 20 条与翻页 | AC10、FR-015～FR-017 |
| `daily-run.test.ts` | 检查时间前不生成；到点生成的清单恰好含快到期与已过期且未处理的合同；连续两天都在；检查后登记/修改不进当天清单、次日进入；已处理次日不在；改到期日期后按新日期进出；删除后从当天清单去掉；同一天多次节拍与新建应用实例后清单不变；空清单 → `no_reminders` 且不发送 | AC3、AC6、AC7、FR-011、FR-020、SA4、A2、A3 |
| `wecom-send.test.ts`（真实 dev 群机器人） | ①首发成功：企业微信返回 errcode 0、`delivery.status=sent`、消息正文中的合同集合 = `GET /api/today` 的清单；②再节拍、关闭应用后新建实例再节拍：`outbound_messages` 不增加；③故障模式（连 127.0.0.1:1，真实连接被拒）→ `retrying`、`UNREACHABLE`、`next_retry_at`=+10 分钟；时钟前进 9 分钟不重试，前进 10 分钟且恢复后重试成功；重试前标记已处理的合同不在重试消息中；全部已处理 → `nothing_to_send`；④ key 为无效值 → 真实返回 93000 → `REJECTED`；⑤约 60 份合同的清单拆成多条并全部被企业微信接受；⑥启动恢复：库中留有 `sending` 的消息时，新实例把它记为 `uncertain` 且不重发 | AC5、AC8、AC9、FR-029、FR-031、SA5、§5.2 |
| `logging.test.ts` | 捕获上述流程的全部日志行：不含合同名称、对方单位、负责人、搜索关键字、`AIDH_DEP_WECOM_ROBOT_KEY` 的值与 webhook 路径 | SEC-1、SEC-2 |

集成测试每次全量运行向 dev 测试群发约 8 条消息，低于每分钟 20 条的限制。

**端到端用例**（`e2e/`，Playwright，对着测试环境，真实 `test` 群机器人）：

| 用例 | 步骤要点 | 对应 |
|---|---|---|
| `e2e/contracts.spec.ts` · 登记 | 不登录打开首页 → “+ 登记合同” → 直接保存，看到“不能保存：缺少 合同名称、对方单位、负责人、到期日期、提前提醒天数。” → 填写五项保存 → 列表中该行五项一致 | AC1、AC11 |
| 同上 · 修改与删除 | 修改各项后列表与详情显示新值；删除确认后列表搜不到、当天（模拟日）清单中没有 | AC2 |
| 同上 · 搜索与筛选 | 造 4 份不同状态的合同，按名称/对方单位/负责人关键字、按四种状态筛选，只显示相应合同；重置 | AC10 |
| `e2e/daily.spec.ts` · 自动生成与显示 | 冻结时钟到模拟日 08:59 → 页面“待检查”；09:00:30 → tick → 清单含应含的自造合同、不含不应含的；标签“已过期（已过 N 天）”“快到期（还剩 N 天）”；横幅 `sent` | AC3、AC4 |
| 同上 · 群消息一致 | 读取模拟日的 `messages`：`wecomErrcode=0`，正文中的合同集合与页面清单完全一致，每行含名称、对方单位、负责人、到期日期与状态 | AC5 |
| 同上 · 已处理与改期 | 页面标记已处理 → 当天该行划线显示“已处理”；次日模拟日 tick → 不在清单与消息中；把到期日期改为进入提醒范围的新日期 → 再下一日出现；改为未进入范围的日期 → 不出现 | AC6、AC7 |
| 同上 · 不重复发送 | 发出后再 tick、调用 `exit` 等服务重启（轮询 `/healthz`，最多 120 秒）后再 tick：模拟日的 `sent` 消息里每个自造合同只出现一次，没有新增消息 | AC8 |
| 同上 · 失败与自动重试 | `wecom-fault=unreachable` → 生成后横幅为“发送失败，等待自动重试”，显示原因“群机器人地址暂时无法访问”、下次重试时间与已尝试次数；恢复 `none`、时钟前进 10 分钟 → tick → 横幅 `sent`，消息 `wecomErrcode=0`，每个合同只出现一次 | AC9、AC8 |

AC5 中“群中收到”的最终确认需要有人在测试群里看到消息（企业微信没有读消息的接口），自动化证据是企业微信对每条消息返回 `errcode 0` 与发出的正文，见风险 RK2。

### 7.2 开发者命令（`.ai-delivery/features/001-v1/runtime/deployment.json`）

| 类别 | 命令 | 全量运行一次的大致用时 |
|---|---|---|
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 约 40 秒 |
| `staticAnalysis` | `npm run lint`（eslint）；`npm run typecheck`（`tsc --noEmit`，含 `e2e/`） | 约 20 秒 |
| `build` | `npm run build`（`tsc -p tsconfig.build.json` 输出 `dist/`） | 约 10 秒 |
| `developerTests` | `npm run test:unit` | 约 10 秒 |
| `integrationTests` | `npm run test:integration`（需 `AIDH_DEP_DB_*`、`AIDH_DEP_WECOM_ROBOT_*` 的 dev 值） | 约 90 秒 |
| `functionalTests` | `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts`（需 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOKS_TOKEN`） | 约 5 分钟（含安装约 40 秒、一次服务重启等待） |

`npm run test:unit` 与 `test:integration` 在没有找到任何测试时以非零退出（vitest `--passWithNoTests` 不开）。

## 8. 依赖与部署声明

### 8.1 外部依赖（`docs/dependencies.json`）

| 依赖 | 推荐 | 接入字段（注入为 `AIDH_DEP_{N}_{FIELD}`） | 实例 | 探测 |
|---|---|---|---|---|
| `db`（PostgreSQL 16） | `container`：`postgres:16-alpine`，以镜像内置的 postgres 用户 UID/GID 70 运行，持久存储 2 GiB 挂在 `/var/lib/postgresql/data`，数据目录设在子目录 `pgdata`（挂载根目录属主不是该用户）；口令由平台生成 `DB_PASSWORD` | `HOST`（目标）、`DATABASE`、`USER`、`PASSWORD`（机密）、`SSLMODE` | dev、test 都是真实实例 | `scripts/probe/db.sh`：用 python3 标准库走 PostgreSQL 协议握手与 SCRAM-SHA-256/MD5 登录（探测环境没有 psql），连不上写 `reachable:false`，被拒写 `authenticated:false` |
| `wecom-robot`（企业微信群机器人） | `customer`：客户在测试群中创建机器人并提供地址 | `HOST`（目标，`qyapi.weixin.qq.com:443`）、`KEY`（机密） | dev、test 都是真实的测试群机器人（宪章“测试与质量”） | `scripts/probe/wecom-robot.sh`：发送内容为空的 markdown，key 无效时企业微信返回 93000（本会话实测），有效时因内容为空被拒、不在群里出现消息（假设 H1）；逐条报告约束 `wecom-group-robot` |

- 应用只实现 `AUTH_MODE=credential`（两个依赖都没有 `platform-identity` 的选项）。
- 应用机密（`secrets`，注入为 `AIDH_SECRET_{NAME}`）：`TEST_HOOKS_TOKEN`（只 `test`，必填；开启 §6.3 的测试钩子，正式环境不提供），`DAILY_CHECK_TIME`（`dev`、`test`，可选，缺省 `09:00`，A1）。部署声明没有给服务写普通环境变量的字段，检查时间只能经应用机密由人提供，这是声明里唯一能“在部署配置中调整”的入口。
- 测试身份：`testIdentities` 为空。端到端用例要用的造数令牌就是应用机密 `TEST_HOOKS_TOKEN`：服务必须持有它才能校验请求，平台按 `runtime/candidate.md` 向 `functionalTests` 与独立核验注入应用机密的 `test` 值，不需要另设一个同名的测试身份。
- 没有云资源，不写 IaC。没有共享隔离脚本（每个实例只给本项目用）。

### 8.2 部署声明（`docs/deployment.json`）

- 一个服务 `web`：构建上下文 `.`、`Dockerfile`，端口 8080，健康检查 `/healthz`（数据库可连通才 200），`exposed: true`（测试环境的端到端用例与独立核验经 HTTPS 访问它）。
- `Dockerfile`：两阶段，`node:22-alpine` 构建（`npm ci`、`npm run build`、`npm prune --omit=dev`），运行阶段只带 `dist/`、`public/`、`migrations/`、`node_modules/`，`USER 10001`，`CMD ["node","dist/server.js"]`。
- 服务读取的环境变量：`AIDH_DEP_DB_HOST`/`DATABASE`/`USER`/`PASSWORD`/`SSLMODE`、`AIDH_DEP_WECOM_ROBOT_HOST`/`KEY`、`AIDH_SECRET_DAILY_CHECK_TIME`、`AIDH_SECRET_TEST_HOOKS_TOKEN`、`PORT`（缺省 8080）。不写死任何地址。
- `operations.errorLogRules`（按 §5.5 的日志写法：pino 每行一个 JSON，`level` 为字符串标签，业务事件带 `event` 字段，消息在 `msg`）：

| 规则 | 形式 | 匹配 | 严重度 / 阈值 |
|---|---|---|---|
| `app-error` | structured | `level` ∈ `error`、`fatal`（未预期异常、节拍失败 `scheduler_tick_failed`、迁移失败） | high，出现即报 |
| `wecom-send-failed` | structured | `event` = `wecom_send_failed`（明确失败，`warn` 级） | medium，60 分钟内 3 次（偶发失败会自动重试，连续失败才值得报） |
| `wecom-send-uncertain` | structured | `event` = `wecom_send_uncertain`（`warn` 级） | medium，出现即报 |
| `daily-send-abandoned` | structured | `event` = `daily_send_abandoned`（当天到 23:59:59 仍未发出，`warn` 级） | high，出现即报 |

  这三个业务事件都记为 `warn` 级，只由各自的 `event` 规则识别，不会被 `app-error` 重复计入。端到端用例 AC9 会故意造 1–2 次 `wecom_send_failed`，低于阈值。

## 9. 实现中自定、需在实现报告中列出的事项（不改变规格行为）

- `sending` 状态的页面文案“已生成清单，正在发送到企业微信群”；`abandoned` 的文案“发送失败，今天不再重试”；`retrying` 而下次重试已超出当天时不显示下次重试时间（spec §5.6 的辅助显示）。
- 节拍间隔 30 秒，生成与重试在计划时刻后 0–30 秒内发生（§5.3）。
- 群消息的 Markdown 具体写法与颜色（`warning` 用于已过期，`comment` 用于快到期），以原型 `wecom-message.html` 为准。
- 拆分阈值 4000 字节（企业微信上限 4096 字节）。
- 列表搜索的 300 毫秒防抖；操作成功的轻提示文案沿用原型。

## 10. 待验证的假设

| 编号 | 假设 | 影响的决定 | 何时验证 | 验证失败时的后备做法 |
|---|---|---|---|---|
| H1 | key 有效时，向企业微信群机器人发送内容为空的 markdown，返回非 0、非 93000 的 errcode，且群里不出现消息 | 探测脚本不在群里留下消息 | 第 6 步平台用真实 key 探测时（本会话只验证了无效 key 返回 93000 与连接失败两条路径） | 若返回 0 或在群里出现消息：把探测改为发一条 `text` 消息“合同到期提醒：连通性探测”（会在测试群里出现一条消息），改动走 `replan` |
| H2 | 企业微信 markdown 中反斜杠能转义 `* _ [ ] # \``，`&lt;`/`&gt;`/`&amp;` 显示为 `<`/`>`/`&` | D-7 用户文字原样显示 | 实现时向 dev 测试群发一条含这些符号的消息（集成测试 ⑤ 附带）；Agent 看不到群里的显示，需由人在测试群里看，最迟在验收（G4） | 对无法转义的字符改用全角等形字符（`＊`、`＿`、`［`、`］`、`＃`、`＜`、`＞`），只影响群消息中的这几个符号，页面不变；作为“实现中自定的事项”报告 |
| H3 | 企业微信 markdown `content` 上限 4096 字节、每个机器人每分钟 20 条（企业微信公开文档） | 拆分阈值、集成测试发送量 | 集成测试 ⑤（约 60 份合同真实发送） | 被拒时（errcode 40058 等）把阈值降到 2000 字节；只改常量 |
| H4 | `postgres:16-alpine` 以 UID/GID 70 运行、`PGDATA` 在挂载点子目录时能正常初始化 | 依赖 `db` 的容器形态 | 第 6 步平台创建实例并探测时 | 改为 `postgres:16`（Debian，UID/GID 999）；改依赖声明走 `replan` |
| H5 | 测试环境中服务进程退出后，平台（Kubernetes）会自动重启该容器 | 端到端用例“系统重启”一步（AC8） | 第 8 步首次执行 `functionalTests` | 端到端只保留“检查再次执行”不重复发送的断言，“进程重启后不重复”以集成测试（新建应用实例 + 启动恢复）为证据，在实现报告与核验中按测试缺口说明 |

## 11. 风险

编号 RK#（与原型规则 R# 区分）。

| 编号 | 风险 | 证据 | 处理 |
|---|---|---|---|
| RK1 | 规格检查结论：未发现与意图矛盾、缺少必须规则或做不到的地方。有一处按规格字面理解、请批准时确认：当天清单首发失败后，有人把清单里的合同撤销已处理，下次重试会把它发出（它仍在当天清单中且未处理），这与 FR-011“撤销不加入当天已生成的清单”不冲突，因为它本来就在清单里 | spec FR-011、FR-026、FR-031 | 按此实现；如需不同行为请退回规格 |
| RK2 | AC5“群中收到”：企业微信群机器人没有读取群消息的接口，自动化测试与独立核验只能证明企业微信对每条消息返回 `errcode 0` 及发出的正文；消息在群里的实际显示（含 H2 的转义效果）只能由人在测试群里看 | 企业微信群机器人只有发送接口 | 端到端用例与核验以 `errcode 0` + 正文 + 页面一致为证据；验收（G4）时请产品负责人在测试群里核对一条消息 |
| RK3 | “结果不确定”按已发出处理（§5.2）：极少数情况下当天的提醒可能漏发而页面显示“已发送” | 需求原文与 AC8 要求重启也不能重复发；HTTP 发送与落库无法做成原子操作，二者只能选其一 | 选“不重复”；每次发生都有 `wecom_send_uncertain` 日志并被 `errorLogRules` 报告。若技术负责人认为应改为“宁可重复也不漏发”，需回到产品负责人决定，因为会违反 AC8 |
| RK4 | 测试钩子能改服务时间、模拟故障、重启进程，若在正式环境开启会破坏正常提醒 | §6.3 | 只有提供 `TEST_HOOKS_TOKEN` 时才开启，依赖声明只为 `test` 环境声明它；令牌不对一律 404；冻结时钟 30 分钟自动失效 |
| RK5 | “仅限公司内网访问”不由代码实现：系统按意图不设登录，访问范围取决于部署网络。测试环境中 `exposed: true` 是为了让端到端用例与核验经平台的 HTTPS 地址访问 | 意图约束、AC11；`runtime/candidate.md` | 发布（第 13 步）时由人确认正式环境只在内网可达；本次不加 IP 白名单（经网关转发后来源地址不可靠，且需求没有要求） |
| RK6 | 端到端用例依赖镜像预装的 Chromium：`@playwright/test` 固定为 1.65.1 以匹配 `/ms-playwright/chromium-1255`；本 Pod 实际为 Node 26（文档写 Node 22），代码只用 Node 22 已有的能力 | 本会话检查：`PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`、全局 `playwright@1.65.1`、`node v26` | 镜像升级导致版本不匹配时只需改 `package.json` 中的版本号 |
| RK7 | 端到端用例与集成测试会真实地向测试群发消息；在模拟日期下，测试环境中其他人登记的合同也会出现在这些消息里 | §6.3 | 依赖声明中已写明 dev/test 只用测试群，不要用正式群 |
| RK8 | 检查时间只能经应用机密 `DAILY_CHECK_TIME` 调整（部署声明没有普通环境变量） | `runtime/candidate.md` 的服务字段 | 不提供时按 09:00；格式不对时按 09:00 并记 warn |
| RK9 | 只按单实例设计，但发送受数据库咨询锁保护、清单生成靠主键冲突，多实例也不会重复生成或重复发送 | §5.1、§5.2 | 无需处理 |

## 12. 拆分建议

不需要拆分：一个服务、四个页面、5 张表，单元、集成与端到端测试合计约 20 个文件，一次实现可以完成。

## 13. 验收标准追溯

| AC | 机制 | 证明 |
|---|---|---|
| AC1 | §3.2 `POST /api/contracts`、§3.1 `VALIDATION_FAILED`、§5.4 表单 | `validate-contract.test.ts`、`contracts-api.test.ts`、e2e 登记 |
| AC2 | `PUT`/`DELETE /api/contracts/{id}`、`ON DELETE CASCADE`（§4） | `contracts-api.test.ts`、`daily-run.test.ts`、e2e 修改与删除 |
| AC3 | §5.1 生成、§5.3 节拍、`DAILY_CHECK_TIME` | `contract-status.test.ts`、`daily-run.test.ts`、e2e 自动生成 |
| AC4 | `GET /api/today`、今日提醒页 | `contract-status.test.ts`、e2e 自动生成与显示 |
| AC5 | §3.3 消息格式、§5.2 发送 | `format-message.test.ts`、`wecom-send.test.ts` ①⑤、e2e 群消息一致；人在测试群核对（RK2） |
| AC6 | `POST /api/contracts/{id}/handled`、§5.1 只选未处理 | `contracts-api.test.ts`、`daily-run.test.ts`、e2e 已处理与改期 |
| AC7 | `PUT` 改到期日期清除已处理（§4）、次日按新值生成 | `contracts-api.test.ts`、`daily-run.test.ts`、e2e 已处理与改期 |
| AC8 | §5.1 主键幂等、§5.2 占用—发送—确认与启动恢复、咨询锁 | `wecom-send.test.ts` ②⑥、e2e 不重复发送 |
| AC9 | §5.2 重试、`retrying` 状态与失败原因、页面横幅 | `retry-schedule.test.ts`、`wecom-errors.test.ts`、`wecom-send.test.ts` ③④、e2e 失败与自动重试 |
| AC10 | `GET /api/contracts?q=&status=&page=` | `contracts-list.test.ts`、e2e 搜索与筛选 |
| AC11 | 无身份校验的接口与页面 | `contracts-api.test.ts`、e2e 全程不登录 |

## 14. 实现中的非实质调整（编码会话追加）

不改变范围、字段级接口契约、数据模型字段、依赖与部署声明、风险判断与证明方式：

- 顺序：先完成服务端（§2 第 5–7 组），再写页面（第 4 组），因为今日提醒页依赖 `/api/today`。
- 文件拆分：另有 `src/http/context.ts`、`src/http/errors.ts`、`src/time/hookable-clock.ts`（测试钩子的冻结时钟）、`src/wecom/wecom-errors.ts`（发送结果归类）、`src/daily/retry-schedule.ts`、`public/favicon.svg`、`test/integration/helpers.ts`、`test/integration/test-hooks.test.ts`、`e2e/support.ts`。
- 迁移：`schema_migrations` 由 `src/db/migrate.ts` 以 `CREATE TABLE IF NOT EXISTS` 建立（不写在 `001_init.sql` 中）；`001_init.sql` 另加两个索引（`outbound_messages(run_date, id)`、`daily_run_items(contract_id)`），`daily_run_items.message_id` 外键加 `ON DELETE SET NULL`。字段不变。
- 发送锁的键按 `hashtext(current_schema() || ':send')` 取，使各集成测试 schema 互不影响；单实例部署下效果与固定键相同。
- 中断恢复的执行时机（评审意见修复）：除启动时外，`attemptSend` 在持有发送锁、选出待发之前也执行一次同样的恢复（持锁时不会有其他发送在进行，仍为 `sending` 的消息必然是中断留下的，例如确认时数据库出错而进程未重启）；恢复后按 §5.2 第 4 步重算受影响各天的状态（中断的尝试计入尝试次数；没有待发的合同 → `sent`）。处理规则与 §5.2“结果不确定按已发出处理”相同，不改变范围与风险判断。
