# 编码计划：合同列表按到期日从近到远排序（同日按合同名称）

依据：已接受的意图第 2 版（AC1–AC5、假设 1–4、不做的事、Q1 的答案）、`spec.md`（FR-001～FR-008、LF-001～LF-002、SC-001、A1～A5）、系统现状 `.ai-delivery/system-current.md`（第 3、7.2、8、10、12 节）、项目宪章。本次不另做原型。

系统现状中的技术栈、目录、命令、接口、日志与部署约定全部沿用，本计划只写本次改什么。

## 1. 总体做法与理由

现状：`src/repo/contracts-repo.ts:108` 为 `ORDER BY due_date ASC, id ASC`。本次只需把“同日”的次序从 `id` 改为“名称（拼音规则）→ id”。

| 决定 | 做法 | 理由（指回） |
|---|---|---|
| 名称怎么比先后 | 在应用中由名称算出一个**排序键**（纯 ASCII 字符串），存入 `contracts.name_sort_key`（列排序规则 `COLLATE "C"`，即按字节比较），列表 SQL 改为 `ORDER BY due_date ASC, name_sort_key ASC, id ASC` | FR-002、A1～A4 需要“汉字按无声调拼音、与英文字母一起、不区分大小写、数字在字母前、其他符号在数字前、全角=半角、同音字视为相同再按登记先后”。排序与分页必须在数据库里一起完成（FR-004：先全部排好再每页 20 条），所以键要能在 SQL 中比较；用 `"C"` 规则比较 ASCII 键，结果与数据库的区域设置、ICU 版本无关（意图 Q1 中“按数据库默认文字排序规则”已被否定） |
| 为什么不用数据库的 ICU 中文排序规则 | 不用 | ICU `zh` 拼音规则给每个汉字不同的主权重：同音不同字（“安”“鞍”）分出先后，不符合 A4；大小写、全半角只在次要层级区分，要做到“视为相同再按登记先后”还需非确定性规则；且是否可用取决于部署的 PostgreSQL 是否带 ICU（依赖说明允许客户自备 PostgreSQL 13+）。应用侧的键可以把 FR-002 的每条规则写成单元测试 |
| 拼音来源 | 新增 npm 运行依赖 `pinyin-pro`（MIT，纯 JS，无传递依赖，约 1.2 MB），固定版本 `3.29.5`；**逐字**调用 `pinyin(ch, { toneType: 'none', type: 'array', v: true })` 取该字的常用读音 | A2“多音字按该字最常用的读音”。编码计划会话中已在仓库外实测：单字调用时“重”→`zhong`、“长”→`chang`、“行”→`xing`、“乐”→`le`、“〇”→`ling`、繁体“銀”→`yin`；整句调用会按词语改读音（“重庆”→`chong qing`），与 A2 不符，所以逐字调用。固定版本，避免字典升级悄悄改变顺序 |
| 已有合同的键 | 迁移 `002_name_sort_key.sql` 只加列与索引（可为空）；服务启动时、迁移之后由应用把 `name_sort_key IS NULL` 的合同逐批补算（每批 500 条，`UPDATE … WHERE id=$1 AND name=$2`，可重入） | SQL 迁移算不出拼音；补算在监听端口之前完成，页面拿到的列表已是新顺序。补算只写派生列，不改合同数据（spec 不变量“排序不改变任何已保存的数据”） |
| 键的维护 | `create`、`update` 写入时同时写 `name_sort_key = nameSortKey(name)`；名称只经这两处写入 | FR-006“修改名称后按新值排列” |
| 同名或同键 | 键相同时按 `id ASC`（登记先后）；`id` 唯一，所以总次序确定，分页不重复不遗漏 | FR-003、A4、FR-004 |
| 接口 | `GET /api/contracts` 的参数、返回字段、`total`、分页、错误码均不变，只有 `items` 的次序变化；`name_sort_key` **不**出现在返回中（`toContract` 只取既有字段） | FR-008、A5 |
| 页面 | 不改 `public/**` 任何文件：表头“到期日期 ↑”与提示、总数、搜索、筛选、分页、行操作保持原样 | FR-007、LF-001、LF-002、AC5 |
| 不改 | “今日提醒”清单与群消息顺序（`src/repo/runs-repo.ts`）、状态判定、提醒规则、`findDuplicate`、详情页、其他接口 | 意图不做的事第 2、4 条 |

## 2. 排序键规则（`src/domain/name-sort-key.ts`）

`nameSortKey(name: string): string`，纯函数。先对名称做 `normalize('NFKC')`（全角字母数字→半角，A3），再逐个码点生成一个“字元”，每个字元后接一个空格 `' '`（0x20，作为字元结束符，保证“前面都相同时较短的在前”，A1），拼接成键：

| 字符类别 | 字元 | 依据 |
|---|---|---|
| 汉字（`\p{Script=Han}`）且 `pinyin-pro` 能给出拼音 | 无声调小写拼音，如“安”→`an`，`ü` 写作 `v`（调用时传 `v: true`，实测“绿”→`lv`、“女”→`nv`） | FR-002、A1、A2；`v` 落在 `u` 与 `w` 之间，与常见拼音索引一致 |
| 英文字母 | 小写字母；带附加符号的拉丁字母先 `NFKD` 去掉附加符号（`é`→`e`） | FR-002“不区分大小写，与拼音一起按字母顺序” |
| 数字 0–9 | 该数字本身 | FR-002“数字排在字母之前”（`0`–`9` 的字节值小于 `a`–`z`） |
| 其他字符（标点、空格、其他符号与文字） | `!` + 码点的 6 位十六进制（如全角“（”经 NFKC 成为“(”，字元为 `!000028`） | A3“排在数字之前”（`!`=0x21 小于 `0`=0x30）；同类之间按码点，次序确定 |
| 字典里没有拼音的生僻汉字 | `~` + 码点的 6 位十六进制 | 规格未规定；仍是汉字，不该排到符号与数字前面，放在所有字母之后（`~`=0x7E 大于 `z`），记为本计划自定（§8 D1） |

比较即逐字节比较键（`COLLATE "C"`）。示例（即单元测试用例）：

- “安徽服务合同” < “北京采购合同”（`an hui …` < `bei jing …`）
- “Contract a” < “contract B”；“Contract a” 与 “contract a” 键相同 → 按登记先后
- “2号合同” < “A合同”；“-合同” < “2号合同”
- “Ａ合同”（全角）与 “A合同” 键相同
- “安” < “安徽”（较短在前）；“Contract” < “昌平”（`c ` < `chang `：英文按字母逐字比较）；“a” < “安”（`a ` < `an `）；“阿” 与 “a” 键相同（拼音 `a` 与字母 `a` 一起按字母顺序）
- “安” 与 “鞍” 键相同（同音，A4）
- “重” 的键为 `zhong `（A2）

键最长约 100 × 8 = 800 字节，B-tree 索引条目上限约 2700 字节，足够。

## 3. 改哪些文件与顺序

按 tdd 技能测试先行：每组先写测试并在旧代码上运行确认失败，再改实现；每完成一组按验收标准在本地 `git commit`。

| 序 | 文件 | 内容 | 对应 |
|---|---|---|---|
| 1 | `test/unit/name-sort-key.test.ts`（新建） | §2 示例逐条断言（比较 `nameSortKey(a) < nameSortKey(b)` 或相等），外加：多音字“重”“行”“长”取常用读音、生僻字在字母之后、空格与标点在数字之前、键只含 ASCII | FR-002、A1～A4 |
| 2 | `package.json`、`package-lock.json` | `dependencies` 增加 `"pinyin-pro": "3.29.5"`（精确版本）；`npm install pinyin-pro@3.29.5 --save-exact` 生成锁文件 | §1“拼音来源” |
| 3 | `src/domain/name-sort-key.ts`（新建） | §2 的实现 | FR-002 |
| 4 | `test/integration/contracts-sort.test.ts`（新建） | 见 §6.2，先写；在旧代码上 S2、S3、S5、S6 应失败 | AC1–AC4、FR-001～FR-006、FR-008 |
| 5 | `migrations/002_name_sort_key.sql`（新建） | `ALTER TABLE contracts ADD COLUMN name_sort_key text COLLATE "C";` `CREATE INDEX contracts_due_name_idx ON contracts (due_date, name_sort_key, id);`（旧索引 `contracts_due_idx` 保留不动，避免迁移中删除对象） | §1 |
| 6 | `src/repo/contracts-repo.ts` | ① `ContractRow` 增加 `name_sort_key: string \| null`；② `list()` 的 `ORDER BY` 改为 `due_date ASC, name_sort_key ASC, id ASC`；③ `create`、`update` 同时写 `name_sort_key`（参数取 `nameSortKey(v.name)`）；④ 新增 `backfillNameSortKeys(): Promise<number>`：循环 `SELECT id, name FROM contracts WHERE name_sort_key IS NULL ORDER BY id LIMIT 500`，逐条 `UPDATE contracts SET name_sort_key=$3 WHERE id=$1 AND name=$2 AND name_sort_key IS NULL`，直到查不到，返回补算条数；不改 `updated_at` | FR-001～FR-006 |
| 7 | `src/server.ts` | 迁移成功后、`buildApp` 前调用 `new ContractsRepo(pool).backfillNameSortKeys()`，记 `logger.info({ event: 'name_sort_keys_backfilled', count })`（只记条数，不记名称）。补算失败（数据库异常）按迁移同样的方式处理：记 `warn` `name_sort_keys_backfill_retry` 后 2 秒重试，最多 30 次后 `fatal` `name_sort_keys_backfill_failed` 并退出 | §1“已有合同的键” |
| 8 | `e2e/list-sort.spec.ts`（新建） | 见 §6.3 | AC1–AC5 |
| 9 | `.ai-delivery/features/004-v1/reports/implementation.md` | 实现报告（进度、自定事项、冒烟用例更新建议见 §6.5） | 平台约定 |

本步（编码计划）一并写出：`.ai-delivery/features/004-v1/runtime/deployment.json`（开发者命令，§6.4）。

不改：`public/**`；`src/http/**`（`toContract` 不输出新列，路由不变）；`src/repo/runs-repo.ts`、`src/daily/**`、`src/wecom/**`；`docs/dependencies.json`、`docs/deployment.json`、`scripts/probe/*`、`Dockerfile`；**全部已有测试文件**（见 §7 RK5：已有断言都不依赖“同日按 id”的次序）。

## 4. 接口契约与数据模型

### 4.1 接口（不新增、不修改契约，只改变次序）

`GET /api/contracts?q=<关键字，可省>&status=<not_due|due_soon|overdue|handled，可省>&page=<从 1 起，可省>`

- `200 { "total": number, "page": number, "pageSize": 20, "items": Contract[] }`；`Contract` 字段不变：`id,name,counterparty,owner,dueDate,remindDays,remindStartDate,handled,handledAt,status,daysLeft,daysOverdue,statusText,createdAt,updatedAt`（**不**增加 `nameSortKey` 等字段）。
- **本次改变**：`items` 的次序 = 在符合 `q` 与 `status` 的全部合同上按 `dueDate` 升序 → 名称排序键升序（§2）→ `id` 升序 排定后，取第 `(page−1)×20+1` 到 `page×20` 条。
- 错误不变：参数不合法 `400 { "error": { "code": "INVALID_QUERY", "message" } }`；未处理异常 `500 INTERNAL`（出处：`src/http/routes/contracts.ts:23-39`、`src/http/app.ts:86-100`）。
- 其他接口（`POST/PUT/DELETE /api/contracts…`、`/api/today` 等）的请求、响应与错误不变；`POST`、`PUT` 只是在服务端多写一个派生列。

### 4.2 数据模型（`migrations/002_name_sort_key.sql`）

| 表 | 变化 |
|---|---|
| `contracts` | 新增 `name_sort_key text COLLATE "C" NULL`：由 `name` 按 §2 算出的排序键，只供列表排序使用；新登记与修改时由应用写入，已有行在服务启动时补算。为空只出现在“迁移后、补算前”的启动过程中（此时服务尚未监听）。新增索引 `contracts_due_name_idx (due_date, name_sort_key, id)`。其他列、约束、旧索引不变 |

不设 `NOT NULL` 约束：补算由应用完成，迁移时无法给已有行赋值；`ORDER BY name_sort_key ASC` 在 PostgreSQL 中把空值排在同日最后，即使出现也只影响同日内次序、不影响分页的完整性。

## 5. 依赖与部署声明

- **外部依赖**：不新增、不改动。`docs/dependencies.json`（`db`、`wecom-robot`，应用机密 `TEST_HOOKS_TOKEN`、`DAILY_CHECK_TIME`）与探测脚本 `scripts/probe/db.sh`、`scripts/probe/wecom-robot.sh` 原样沿用，本步不改写。`pinyin-pro` 是打进镜像的 npm 库（`Dockerfile` 现有的 `npm ci` / `npm prune --omit=dev` 会带上它），不是运行时外部服务，不进依赖声明。
- **数据库要求**：只用 `ALTER TABLE … ADD COLUMN`、`COLLATE "C"`、普通 B-tree 索引，PostgreSQL 13+ 都支持，不需要 ICU，不改依赖说明中的版本要求。
- **部署声明** `docs/deployment.json`：沿用，不改。服务 `web`（`Dockerfile`、端口 8080、`/healthz`、对外）；`testIdentities` 仍为空：系统无登录，新用例只用公开接口造数与清理，不需要测试账号或造数令牌（`e2e/support.ts` 启动时要求的 `AIDH_SECRET_TEST_HOOKS_TOKEN` 是依赖声明中已有的应用机密，平台在执行端到端命令时注入；本次用例不调用测试钩子）。
- **错误日志规则**：新增的日志为 `name_sort_keys_backfilled`（info）、`name_sort_keys_backfill_retry`（warn）、`name_sort_keys_backfill_failed`（fatal）。`fatal` 已被现有规则 `app-error`（`level` ∈ `error/fatal`）覆盖，`operations.errorLogRules` 不需要改。
- **开发者命令**：写在 `.ai-delivery/features/004-v1/runtime/deployment.json`（本步写出），见 §6.4。

## 6. 怎么证明做对

### 6.1 可测性约定（沿用系统现状，本次补充）

- 接口契约位置：系统现状第 7 节；本次的次序契约见 §4.1。
- 公开观察点：本次有意改变的行为是“同日合同的次序”，从两处读取：① 接口 `GET /api/contracts` 返回的 `items[].id` 的次序；② 页面表格 `getByRole('table', { name: '合同列表' })` 中 `tbody tr[data-contract-id]` 自上而下的次序（第 1 列为名称、第 4 列为到期日期，现状）。取值：按 §4.1 的次序。不新增任何端点或字段。
- 关键控件的无障碍角色与可见名称（现状，不改）：表格“合同列表”；表头“到期日期 ↑”（`th` 带 `aria-sort="ascending"` 与 `title`“按到期日期从近到远排列”，出处 `public/contracts.js:99`）；搜索框 `searchbox`“搜索合同名称、对方单位或负责人”；`combobox`“状态”；按钮“重置”；`navigation`“分页”内“第 n 页”“上一页”“下一页”；总数 `getByTestId('contract-count')`。
- 造数与清理：用现有公开接口，经 `e2e/support.ts` 的 `Backend.createContract`（`POST /api/contracts`，带 `confirmDuplicate: true`，可造同名合同）、`markHandled`、`cleanup`（`DELETE /api/contracts/:id`）。自造合同名以 `E2E-<编号>-` 开头，每条用例再加自己的子前缀，用“关键字 = 子前缀”把次序断言限定在自造数据上。同一子前缀下各名称的公共前缀相同，不影响名称之间的比较。
- 与时钟无关的造数（测试环境中冒烟会冻结服务端时钟，与本次用例同时执行）：沿用 `list-count.spec.ts` 的做法，`not_due` 用到期日期 `9999-12-31`、提前 0 天；`overdue` 用到期日期 `2000-01-01`、提前 1 天；`handled` 由 `overdue` 标记得到。不需要随机、罕见或要久等的状态，不新增造数入口。
- 名称相同、登记先后相反的造数：按用例给定的次序逐个 `POST`，`id` 递增即登记先后。
- 测试身份：无（`testIdentities` 为空）。
- 端到端用例运行：`npx playwright test -c e2e/playwright.config.ts list-sort.spec.ts`，需 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOKS_TOKEN`；单 worker 串行（现状配置）。实现会话在 Pod 内以 `localhost` 启动服务自测：连 dev 数据库，`AIDH_SECRET_TEST_HOOKS_TOKEN` 用会话内临时生成的随机值同时传给服务与用例（值不写入仓库与日志）。

### 6.2 集成测试（新建 `test/integration/contracts-sort.test.ts`）

沿用 `helpers.ts` 的 `setupEnv`（真实 PostgreSQL、独立 schema、今天固定为 2026-12-01）。经 `app.inject` 调用 `POST /api/contracts`（同名时带 `confirmDuplicate: true`）造数、`GET /api/contracts` 断言 `items[].id` 次序。

| 用例 | 步骤与断言 | 对应 |
|---|---|---|
| S1 按到期日期升序 | 不同日期的 4 份（含已过期、快到期、未到提醒期、已处理）按打乱的次序登记 → 次序为到期日期升序，不按状态分组 | AC1、FR-001 |
| S2 同日按名称（拼音），与登记先后无关 | 同一到期日依次登记“北京采购合同”“安徽服务合同”“contract B”“Contract a”“A合同”“2号合同”“-合同”“重庆合同”“昌平合同”→ 次序为 `-合同`、`2号合同`、`A合同`、`安徽服务合同`、`北京采购合同`、`Contract a`、`contract B`、`昌平合同`、`重庆合同`（逐字比较：英文字母“C”是一个字，键 `c ` 短于“昌”的 `chang `，所以 `Contract a` 在 `昌平合同` 之前；“重”按常用读音 zhong） | AC2、FR-002、A1～A3 |
| S3 名称相同或按规则无法区分时先登记的在前 | 同日依次登记“采购合同”(x1)、“采购合同”(x2)、“Ａ合同”(全角，y1)、“A合同”(y2)、“鞍山合同”(z1)、“安山合同”(z2) → `y1,y2,z1,z2,x1,x2` | FR-003、A3、A4 |
| S4 跨页连续 | 同一到期日登记 25 份，名称为打乱次序的“排序合同01”～“排序合同25”，另 1 份更早、1 份更晚 → 第 1 页 20 条、第 2 页 7 条；两页 `id` 拼接 = 全部 27 份按规则排序的结果，无重复无遗漏；第 2 页第 1 条在第 1 页最后一条之后 | AC3、FR-004 |
| S5 搜索、筛选及组合下同一次序 | 在 S2/S3 的数据上：`q=合同` → 次序为全集按规则排序后的子序列；`status=overdue`、`status=handled`、`q`+`status` 组合同理（造同日的已过期 3 份，其中标记 1 份已处理） | AC4、FR-005 |
| S6 修改名称或到期日期后按新值排列 | 同日“甲合同”“乙合同”，把“乙合同”改名为“王合同”（wang）→仍在后；改名为“阿合同”→排到前面；把它的到期日期改晚一天 → 排到该日之后；标记/撤销已处理不改变位置 | FR-006 |
| S7 已有数据补算 | 用 `env.pool` 直接 `INSERT` 两行 `name_sort_key` 为空的同日合同（名称“北京”“安徽”，先插北京），调用 `ContractsRepo.backfillNameSortKeys()` → 返回 2，列表次序为安徽、北京；再调用一次返回 0；`updated_at` 未变 | §1“已有合同的键” |
| S8 接口形状不变 | 返回体只含 `total,page,pageSize,items`；`items[0]` 的键集合与系统现状 7.2 的合同字段完全一致（不含 `nameSortKey`/`name_sort_key`）；`page=0` 仍 400 `INVALID_QUERY` | FR-008、AC5 |

旧代码上的预期：S2、S3、S5、S6（改名部分）、S7 失败（S7 因列不存在）；S1、S4（数量与无重复部分）、S8 在旧代码上已通过，作为回归。

单元测试 `test/unit/name-sort-key.test.ts` 见 §3 序 1。

### 6.3 端到端用例（新建 `e2e/list-sort.spec.ts`）

每条用例自造自清、互不依赖，沿用 `list-count.spec.ts` 的 `beforeEach`/`afterEach`（`Backend.create`/`cleanup`/`dispose`）。`rows = table.locator('tbody tr[data-contract-id]')`；读次序用 `rows.evaluateAll(trs => trs.map(t => t.dataset.contractId))`；`sub = PREFIX + '<用例名>-'`。

| 用例 | 步骤与断言 | 对应 |
|---|---|---|
| E1 不加筛选：到期日期不早于上一行，最早的在第 1 页第 1 行 | 造 1 份到期日期 `2000-01-01` 的合同。打开 `/contracts.html`，`toPass`（并发用例会增删合同）：第 1 页各行第 4 列日期非递减；第 1 页的行 id 次序 = 同一时刻 `GET /api/contracts` 的 `items` 次序；第 1 行到期日期 = `GET /api/contracts` 第 1 条的到期日期且 ≤ `2000-01-01` | AC1、FR-001、FR-008 |
| E2 同日按名称 | 同一到期日（`9999-12-31`）按“北京采购合同、安徽服务合同、contract B、Contract a、2号合同、A合同”的次序登记（子前缀 `sub`）；搜索 `sub` → 行名称次序为 `2号合同、A合同、安徽服务合同、北京采购合同、Contract a、contract B`（各带前缀）；再登记同名“安徽服务合同”一份 → 两份相邻，先登记的在上 | AC2、FR-002、FR-003 |
| E3 跨页 | 同一到期日造 23 份，名称为“排序01”～“排序23”按打乱次序登记；搜索 `sub` → 第 1 页 20 行为 01～20；点“第 2 页” → 3 行为 21～23；两页 id 无重复且合计 23 | AC3、FR-004 |
| E4 搜索、状态及组合 | 造 `overdue`（`2000-01-01`）“北京”“安徽”“重庆”与 `not_due`（`9999-12-31`）“北京”“安徽”，再把 `overdue`“安徽”标记已处理；① 搜索 `sub` → 安徽(已处理)、北京、重庆（2000-01-01）、安徽、北京（9999-12-31）；② 加选“已过期” → 北京、重庆；③ 改选“已处理” → 安徽；④ 改选“未到提醒期” → 安徽、北京；⑤ 只选“已过期”（清空关键字）→ `toPass`：页面次序 = `GET ?status=overdue` 的次序 | AC4、FR-005 |
| E5 页面其他内容不变 | 打开 `/contracts.html`：1 级标题“合同列表”；总数 `contract-count` 文字匹配 `/^共 \d+ 份$/`；表头文字依次为现状的各列（实现时从改动前页面读出并写成常量，含“到期日期 ↑”）；“到期日期”列头 `aria-sort="ascending"`、`title`“按到期日期从近到远排列”；表头内没有 `button`/`a`/可点击的 `[role=button]`；搜索框、状态下拉（5 个选项文字不变）、“重置”、分页 `navigation`“分页” 存在；E2 数据所在行的操作按钮文字与改动前相同（“查看”“修改”“删除”等，实现时从现状读出） | AC5、FR-007、LF-001、LF-002 |

整个文件预计 5 条用例，全量运行一次约 40 秒（含 `npm ci` 约 15 秒；E3 造 23 份合同约 5 秒）。

旧代码上的预期：E2、E3、E4 失败（同日按登记先后）；E1、E5 已通过，作为“首要次序与页面不变”的回归证据。

`AC5` 的“改动前后对比”另由：本次不改 `public/**` 任何文件（`git diff` 可核对）+ 既有 `e2e/list-count.spec.ts`、`e2e/contracts.spec.ts` 原样通过 共同证明。

### 6.4 开发者命令（`.ai-delivery/features/004-v1/runtime/deployment.json`）

| 类别 | 命令 | 说明与大致用时 |
|---|---|---|
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 沿用；约 15 秒 |
| `staticAnalysis` | `npm run lint`、`npm run typecheck` | 沿用；约 15 秒 |
| `build` | `npm run build` | 沿用；约 10 秒 |
| `developerTests` | `npm run test:unit` | 含新的 `name-sort-key.test.ts`；约 5 秒 |
| `integrationTests` | `npm run test:integration` | 含新的 `contracts-sort.test.ts`；连 dev 数据库与 dev 群机器人；约 70 秒 |
| `functionalTests` | `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts list-sort.spec.ts` | 本次的端到端用例（§6.3），部署后对着测试环境执行；约 40 秒。既有全部端到端用例由冒烟集 SMK-001 在同一次准备测试环境时执行 |

### 6.5 冒烟用例更新（交实现报告）

本次有意改变了列表中同日合同的次序。既有冒烟用例 SMK-001～SMK-003 都不依赖同日次序（§7 RK5），命令与用例不变。建议在第 12 步把 `list-sort.spec.ts` 登记为新的冒烟用例（命令 `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts list-sort.spec.ts`）。

## 7. 风险

| 编号 | 风险 | 处理 |
|---|---|---|
| RK1 | **规格问题（交技术负责人决定是否退回规格）**：A2 规定多音字按“该字最常用的读音”，会使部分常见名称的位置与用户直觉不同：“重庆××合同”按 zhong 排在 Z 段、“××银行合同”中“行”按 xing、“长沙××”按 chang（此例与直觉一致）。按词语读音（“重庆”→chong）需要分词，规格没有采用。 | 按已接受的规格 A2 实现（逐字取常用读音，§1）。证据：编码计划会话实测 `pinyin-pro` 单字“重”→`zhong`，整句“重庆银行”→`chong qing yin hang`。若技术负责人改为按词语读音，只需把 §2 的拼音来源改为整句调用并调整单元测试，接口与数据结构不变（另需对已有数据重算键，见 RK3） |
| RK2 | 英文单词逐字母与汉字拼音比较（A1“逐字比较”）：“Contract” 排在 “昌平” 之前、“A合同”在“安徽”之前。这是 A1 与 FR-002 的直接推论，但可能与“按整词拼音”的另一种理解不同 | 按 A1 实现并在单元测试、集成测试 S2 中固定；实现报告中写明示例 |
| RK3 | 排序键是派生数据：若以后升级 `pinyin-pro` 或修改 §2 规则，已有行的键不会自动重算 | 依赖固定精确版本 `3.29.5`；补算只处理空值。以后改规则时须在迁移中把 `name_sort_key` 置空，让启动补算重算（本次不需要，写进 `name-sort-key.ts` 文件头注释） |
| RK4 | 部署过程中若新旧两个版本短暂同时运行，旧版本登记或改名的合同 `name_sort_key` 为空或过期，直到下次启动补算 | 现有部署是单服务 `web`；空键排在同日最后，不影响翻页完整性（§4.2）。旧版本改名后键过期属同一窗口，概率很低；实现报告中注明。不为此增加触发器或定时补算（最简单做法） |
| RK5 | 已有测试依赖“同日按 id”的次序则会失败 | 已逐一检查：`test/integration/contracts-list.test.ts` 的次序断言用的是四个不同到期日期，分页用例只断言条数；`e2e/contracts.spec.ts` 的 `.first()` 均在按唯一名称搜索后取行，`:153-162` 按 id 排序后比较集合；`e2e/list-count.spec.ts` 的 `rows.first()` 用于同一子前缀、同状态的合同上的操作，只断言数量变化，不依赖是哪一行。均不需要修改（不列入 `testChanges`） |
| RK6 | 测试环境中冒烟用例与本次用例并发增删合同、冻结时钟 | 次序断言都限定在自造子前缀内；E1 的全局断言用 `toPass` 与同一时刻的接口结果比对；只用与时钟无关的到期日期（§6.1） |
| RK7 | 新增 npm 运行依赖带来的供应链与镜像体积 | `pinyin-pro` 为 MIT、无传递依赖、约 1.2 MB，精确版本并由 `package-lock.json` 锁定完整性哈希；不引入原生模块 |
| RK8 | 启动补算在数据量大时延长启动时间 | 合同为内部登记数据（单表、每条一次 `UPDATE`），千条量级约 1–2 秒，只在首次部署时发生；健康检查 `/healthz` 在监听后才可用，平台等待健康检查通过 |

规格检查：除 RK1（A2 的多音字取音与常见地名读音不一致，属规格选择而非矛盾）外，未发现规格与意图矛盾、缺少必须规则或做不到的地方。§2 的“生僻汉字放在字母之后”为规格未覆盖处的技术自定（§8 D1）。

## 8. 实现中自定的技术事项（不改变已确认的产品行为）

- **D1** 字典中没有拼音的生僻汉字排在所有字母之后（同类按码点）；理由：仍是汉字，不应排在符号与数字之前，又无拼音可比。
- **D2** 带附加符号的拉丁字母去掉附加符号后按字母比较（`é`→`e`）；理由：FR-002“英文字母……按字母顺序”的自然延伸，避免它们落入“其他字符”排在数字之前。
- **D3** `ü` 以 `v` 表示（`lv`、`nv`），位于 `u` 与 `w` 之间。
- **D4** 不加 `NOT NULL` 约束、不删旧索引（§4.2、§3 序 5），减少迁移风险。

## 9. 拆分

改动为一个纯函数、一列一索引的迁移、仓库中三处 SQL 写法、启动时一次补算，加单元、集成与端到端测试，一次实现可以完成，不拆分。

## 10. 需要决定的事项

无阻塞事项。RK1（A2 多音字取音）按已接受规格实现，作为规格风险交技术负责人在批准时判断是否退回规格；不影响本计划的结构。
