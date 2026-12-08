# 编码计划：合同列表页标题旁显示合同总数

依据：已接受的意图第 2 版（AC1–AC6、假设 1–3、不做的事）、`spec.md`（FR-001～FR-007、LF-001～LF-002、SC-001、A1～A4、“错误与恢复行为”“可访问性行为”）、已批准原型第 1 轮（`prototype/`，无新增规则）、系统现状 `.ai-delivery/system-current.md`（第 4、7.2、10、12 节）、项目宪章。

系统现状中的技术栈、目录、命令、接口、数据模型、日志与部署约定全部沿用，本计划只写本次改什么。

## 1. 总体做法与理由

| 决定 | 做法 | 理由（指回） |
|---|---|---|
| 总数来源 | 沿用现有 `GET /api/contracts?q=&status=&page=` 返回的 `total`，前端不自行计数 | FR-001、FR-002（`total` 已是当前关键字与状态下所有页的合计，系统现状 7.2；集成测试 `test/integration/contracts-list.test.ts` 已覆盖跨页 `total` 与组合筛选）；spec“依赖”：不需要新数据来源 |
| 改动位置 | 只改页面三处：`public/contracts.html` 把现有总数元素 `#count`（保留 `id`、`data-testid="contract-count"`、`aria-live="polite"`）从筛选栏移到标题行；`public/contracts.js` 只调整加载失败时总数的显示；`public/style.css` 加标题行样式 | FR-001、FR-006、LF-001、LF-002；移动而不是新建元素，保证页面上只有一处总数（AC6 不变量），并让现有用例（`e2e/contracts.spec.ts` 用 `getByTestId('contract-count')` 断言总数）原样继续有效 |
| 标题行结构 | `<div class="title-line"><h1>合同列表</h1><span class="sub title-count" id="count" …></span></div>`：总数放在 `h1` **之外**、同一行紧跟其后 | LF-001“同一行、紧跟在标题文字之后”。放在 `h1` 外，标题的可访问名称仍是“合同列表”，读屏的标题导航不会把数字读成标题的一部分；原型把它放在 `h1` 内只是画法，两者视觉一致。属于不改变产品行为的技术做法，自行决定 |
| 观感 | 沿用筛选栏旧位置的 `.sub` 样式（13px、`#86909c`、常规字重），不另设字号颜色；`.title-line` 为 `display:flex; align-items:baseline; gap:4px 10px; flex-wrap:wrap; margin-bottom:4px`，其中 `h1` 的 `margin:0`；`.title-count` 设 `white-space:nowrap`，`:empty` 时 `display:none` | LF-001“比标题小、不加粗、与原来筛选栏里的‘共 n 份’同样是灰色小字”（原型用 14px，spec 以“与原来一致”为准，按 spec）；窄屏下标题行可换行但“共 n 份”不被拆开 |
| 更新时机 | 不改：总数仍在 `render(r)` 中由同一次响应写入（`'共 ' + r.total + ' 份'`），每次列表刷新（搜索、状态、重置、清除筛选、翻页、标记/撤销/删除后的 `load()`）都会经过 `render` | FR-002、FR-003、FR-005；意图“不改变搜索、筛选、分页、排序与各项操作的现有规则” |
| 新旧结果不混用 | 沿用现有 `seq` 序号：只有最后一次发出的请求的响应会进入 `render`/错误处理；总数与列表在同一次 `render` 中写入 | FR-007、spec 不变量“刷新完成后 n 与列表区域来自同一筛选条件” |
| 加载中 | 首次加载时总数元素为空（`:empty` 不显示）；之后刷新期间保留上一次的数，拿到新结果再更新（现状行为，不改） | spec“错误与恢复行为”、原型第 1 轮加载中场景、意图假设 3 |
| 加载失败 | **改**：错误分支（`my === seq` 时）在显示原有“加载失败，请稍后重试”的同时把 `#count` 文字清空，标题旁不显示数字；点“重新加载”成功后照常显示 | spec“不得显示与当前筛选条件不符、又被当作新结果的数字”：现状失败时旧数会留在原处，换到标题旁后会被当作新条件下的结果；原型第 1 轮加载失败场景也是“标题旁不显示数字”。属于 spec 交给实现的惯例 |
| 读屏播报 | 保留 `aria-live="polite"`，总数变化照常播报；清空时不播报内容 | spec“可访问性行为：移到标题旁后保持这一现有行为” |
| 不改 | 服务端 `src/**`、接口、`migrations/**`、群消息、其他页面（`index.html` 的“共 n 份合同……”是今日提醒页的现有说明，不是本次的合同总数，不动）、筛选栏其余控件、列表空状态文字 | 意图不做的事第 1–4 条；FR-004“列表区域原有说明不变” |

不做：原型中标出改动位置的橙色虚线框与“改前/改后”对照条（spec 观感检查点：不属于产品界面）。

## 2. 改哪些文件与顺序

按 tdd 技能测试先行：先写端到端用例并在旧代码上运行，确认与位置、失败显示相关的断言失败（总数仍在筛选栏、失败时旧数仍在），再改实现。每完成一组按验收标准在本地 `git commit`。

| 序 | 文件 | 内容 | 对应 |
|---|---|---|---|
| 1 | `e2e/list-count.spec.ts`（新建） | 本次的端到端用例，见 §5.2。先写，先在旧代码上运行确认 L1、L5 失败 | AC1–AC6、FR-007 |
| 2 | `public/contracts.html` | ① 把 `<h1>合同列表</h1>` 换成 `<div class="title-line"><h1>合同列表</h1><span class="sub title-count" id="count" data-testid="contract-count" aria-live="polite"></span></div>`（`.sub` 说明行“登记、查看……”保持在其下方不变）；② 删去筛选栏中的 `<span class="spacer"></span>` 与原 `#count` 元素，筛选栏只剩搜索框、状态下拉与“重置” | FR-001、FR-006、LF-001、LF-002 |
| 3 | `public/style.css` | 新增 `.title-line`、`.title-line h1`、`.title-count`、`.title-count:empty` 四条规则（取值见 §1“观感”）；不改已有规则 | LF-001 |
| 4 | `public/contracts.js` | `load()` 的错误分支改为：`if (my === seq) { document.getElementById('count').textContent = ''; App.errorState(document.getElementById('table'), load); }`；`render()` 中写总数的语句不变；文件头注释补“003-v1 FR-001～FR-007” | spec“错误与恢复行为”、FR-007 |
| 5 | `.ai-delivery/features/003-v1/reports/implementation.md` | 实现报告（进度、实现中自定的事项、冒烟用例更新：见 §6.1），附 LF-001/LF-002 截图（1366 与 390 宽） | 平台约定；spec“本次没有写到的辅助显示……在实现报告中列出” |

本步（编码计划）一并写出：`.ai-delivery/features/003-v1/runtime/deployment.json`（开发者命令，§5.3）。

不改：`docs/dependencies.json`、`scripts/probe/*`、`docs/deployment.json`（§4）；`e2e/contracts.spec.ts`、`e2e/daily.spec.ts`、`e2e/form-hints.spec.ts`、`e2e/support.ts` 及全部单元、集成测试（规则 2；既有断言通过 `data-testid="contract-count"` 继续有效，见 §6 RK1）；`src/**`、`migrations/**`、其他 `public/**` 文件；`Dockerfile`、持续集成与部署脚本。

## 3. 接口契约与数据模型

- 本次**不新增、不修改**任何接口与数据模型。合同列表页继续只用系统现状第 7.2 节的 `GET /api/contracts`、`POST/DELETE /api/contracts/:id/handled`、`DELETE /api/contracts/:id`、`GET /api/clock`。
- 本次依赖的既有契约（不改，只为说明总数的来源）：`GET /api/contracts?q=<关键字，可省>&status=<not_due|due_soon|overdue|handled，可省>&page=<从 1 起，可省>` → `200 { "total": number（同时符合 q 与 status 的全部合同数，与 page 无关）, "page": number, "pageSize": 20, "items": Contract[] }`；参数不合法 `400 { "error": { "code": "INVALID_QUERY", … } }`；未处理异常 `500 { "error": { "code": "INTERNAL", … } }`（出处：`src/http/routes/contracts.ts:23-39`、`src/repo/contracts-repo.ts:68-113`、`src/http/app.ts:86-100`）。页面把任何非 2xx 或网络错误都按“加载失败”处理（现状 `App.api` 的拒绝分支）。
- 数据模型：无变化（系统现状第 8 节）。

### 3.1 页面结构契约（端到端用例与核验依赖）

| 元素 | 定位 | 本次之后的状态 |
|---|---|---|
| 页面标题 | `getByRole('heading', { level: 1, name: '合同列表', exact: true })` | 可访问名称仍为“合同列表”（总数不在 `h1` 内） |
| 合同总数 | `getByTestId('contract-count')`（`#count`，`aria-live="polite"`），位于 `.page-head .title-line` 内、紧跟 `h1` 之后 | 有结果时文字为 `共 {total} 份`（数字不加千位分隔符，A1）；首次加载未完成或加载失败时文字为空且不可见；之后刷新期间保留上一次的数 |
| 筛选栏 | `getByRole('search')`（`.row.filters`） | 只含搜索框 `getByRole('searchbox', { name: '搜索合同名称、对方单位或负责人' })`、状态下拉 `getByRole('combobox', { name: '状态' })`、按钮“重置”；**不含**任何“共 n 份”文字，也不含 `#count` |
| 列表 | `getByRole('table', { name: '合同列表' })`，行 `tbody tr[data-contract-id]` | 不变 |
| 分页 | `getByRole('navigation', { name: '分页' })` 内按钮“第 n 页”“上一页”“下一页”；页脚文字“每页 20 条 · 第 x/y 页” | 不变 |
| 空状态与失败 | 文字“没有符合条件的合同”及按钮“清除筛选”；“还没有登记任何合同”；失败 `role=alert`“加载失败，请稍后重试”及按钮“重新加载” | 不变 |
| 行操作 | 行内按钮“标记已处理”“撤销已处理”“删除”，确认框 `getByRole('dialog', { name: '标记为已处理' \| '撤销已处理' \| '删除合同' })` | 不变 |

公开观察点：标题旁总数从 `getByTestId('contract-count')` 的文字读取，取值为 `共 {n} 份`（n ≥ 0 的整数）或空（加载中首次 / 加载失败）。不新增任何测试专用端点。

## 4. 依赖与部署声明

- **外部依赖**：本次不新增、不改动依赖。`docs/dependencies.json`（`db`、`wecom-robot`，应用机密 `TEST_HOOKS_TOKEN`、`DAILY_CHECK_TIME`）与探测脚本 `scripts/probe/db.sh`、`scripts/probe/wecom-robot.sh` 原样沿用，本步不改写。
- **部署声明** `docs/deployment.json`：沿用，不改。服务仍为 `web`（`Dockerfile`、端口 8080、`/healthz`、对外）；`testIdentities` 仍为空：系统无登录，新用例只用公开接口造数与清理，不需要测试账号或造数令牌（`e2e/support.ts` 启动时要求的 `AIDH_SECRET_TEST_HOOKS_TOKEN` 是依赖声明中已有的应用机密，平台在执行端到端命令时注入；本次用例不调用测试钩子）。
- **错误日志规则**：本次只改页面静态文件，服务端不新增任何日志写法，`operations.errorLogRules` 不变。
- **开发者命令**：写在 `.ai-delivery/features/003-v1/runtime/deployment.json`（本步写出），见 §5.3。

## 5. 怎么证明做对

### 5.1 可测性约定（沿用系统现状，本次补充）

- 接口契约位置：系统现状第 7 节（本次无变化）；本次的页面结构契约见 §3.1。
- 关键控件的无障碍角色与可见名称：见 §3.1（标题 `heading` 1 级“合同列表”、`search` 区域、`searchbox`、`combobox`“状态”、按钮“重置”“清除筛选”“重新加载”、表格“合同列表”、`navigation`“分页”）。均为现状，本次只移动总数元素。
- 造数与清理：用现有公开接口，经 `e2e/support.ts` 的 `Backend.createContract`（`POST /api/contracts`）、`markHandled`（`POST /api/contracts/:id/handled`）、`cleanup`（按记录 id 与名称前缀 `DELETE /api/contracts/:id`）；自造合同名以 `E2E-<编号>-` 开头（现状约定），每条用例再加自己的子前缀，用“关键字 = 子前缀”把断言限定在自造数据上。
- 与时钟无关的造数：测试环境里冒烟（含 `e2e/daily.spec.ts`，会把服务端时钟冻结到 2200 年以后）与本次 `functionalTests` **同时执行**，共用一个服务与数据库。因此本次用例只用不受时钟影响的状态：`not_due` 用到期日期 `9999-12-31`、提前 0 天；`overdue` 用到期日期 `2000-01-01`、提前 1 天；`handled` 由 `overdue` 合同标记得到。不造 `due_soon`（它的区间会随冻结时钟变化；`due_soon` 筛选已由既有 `contracts.spec.ts` 覆盖，计数规则与其他状态相同）。本次不需要随机、罕见或要久等的状态，不新增造数入口。
- 不受其他用例影响的断言：凡涉及“全部合同数”或“只按状态”的总数（其他并发用例会增删合同），用 `expect(async () => { … }).toPass()` 在同一轮里先取 `GET /api/contracts[?status=]` 的 `total`、再读页面总数比对，失败时刷新页面重试，直到两者一致（超时 15 秒）。只按自造子前缀过滤的断言给出确定的数字。
- 加载失败与先后乱序：在浏览器侧用 Playwright `page.route` 对页面发出的 `/api/contracts?…` 请求做中止（`route.abort()`）或延迟后放行（`route.fetch()` 取得真实服务的响应，等待后 `route.fulfill({ response })`）。这只改变浏览器收到真实响应的时机或让一次请求失败，不替换服务端数据，不需要任何测试专用端点。
- 测试身份：无（`testIdentities` 为空）。
- 公开观察点：`getByTestId('contract-count')` 的文字（§3.1）。
- 端到端用例运行：`npx playwright test -c e2e/playwright.config.ts list-count.spec.ts`，需 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOKS_TOKEN`；单 worker 串行（现状配置）。实现会话在 Pod 内以 `localhost` 启动服务自测：连 dev 数据库，`AIDH_SECRET_TEST_HOOKS_TOKEN` 用会话内临时生成的随机值同时传给服务与用例（值不写入仓库与日志）；另用 390 宽视口截 LF 截图。

### 5.2 端到端用例（新建 `e2e/list-count.spec.ts`）

每条用例自造自清、互不依赖，沿用 `contracts.spec.ts` 的 `beforeEach`/`afterEach`（`Backend.create` / `cleanup` / `dispose`）。`count = page.getByTestId('contract-count')`；`sub = PREFIX + '<用例名>-'`。

| 用例 | 步骤与断言 | 对应 |
|---|---|---|
| L1 不加筛选：标题旁一处总数 | 打开 `/contracts.html`（无参数）。① `toPass`：`count` 文字 = `共 ${GET /api/contracts 的 total} 份`；② `count` 在 `.page-head` 内、紧跟 1 级标题“合同列表”（`exact`）之后：两者包围盒竖直方向重叠、`count` 左边 ≥ 标题右边；③ `getByRole('search')` 不含文字匹配 `/共\s*\d+\s*份/`，也不含 `[data-testid=contract-count]`；④ 全页匹配 `/^共 \d+ 份$/` 的文字元素恰好 1 个；⑤ `count` 的计算样式：`font-weight` 为 400、`font-size` 小于标题、颜色为 `rgb(134, 144, 156)`。另以 390×844 视口重复 ②④ | AC1、AC6、FR-001、FR-006、LF-001、LF-002 |
| L2 多页时是所有页的合计 | 造 23 份 `not_due` 合同（`sub`=`分页-`）。搜索 `sub` → `共 23 份`、表格 20 行、页脚“第 1/2 页”；点“第 2 页” → `共 23 份`、3 行；点“上一页” → `共 23 份`。再直接打开 `/contracts.html?q=<sub>&page=2` → `共 23 份`（A2） | AC2、FR-002 |
| L3 关键字、状态、两者同时、重置与清除筛选、没有结果 | 造 2 份 `not_due`、3 份 `overdue`、1 份由 `overdue` 标记得到的 `handled`（同一 `sub`）。① 搜索 `sub` → `共 6 份`；② 再选“已过期” → `共 3 份`，选“未到提醒期” → `共 2 份`，选“已处理” → `共 1 份`（每次同时断言表格行数相同）；③ 点“重置” → 搜索框与状态为空，`toPass`：`count` = 全部合同 `total`；④ 只选“已过期” → `toPass`：`count` = `GET ?status=overdue` 的 `total`；⑤ 打开 `/contracts.html?q=<sub>&status=overdue` → `共 3 份`（A2）；⑥ 搜索 `sub + '不存在'` → `共 0 份` 且出现“没有符合条件的合同”；点“清除筛选” → `toPass`：`count` = 全部合同 `total`。全程断言页面上总数只有一处（L1 ④ 的判定） | AC3、AC4、AC6、FR-003、FR-004 |
| L4 列表上操作后随刷新更新 | 造 3 份 `overdue`（同一 `sub`）。搜索 `sub` + 选“已过期” → `共 3 份`；在第一行点“标记已处理”并确认 → `共 2 份`、该行消失；改选“已处理” → `共 1 份`；点“撤销已处理”并确认 → `共 0 份`、“没有符合条件的合同”；改选“已过期” → `共 3 份`；删除一行并确认 → `共 2 份`。再把状态改回“全部状态”（只剩关键字）→ `共 2 份`；标记一行已处理 → 仍为 `共 2 份`（合同没有离开当前筛选结果） | AC5、FR-005 |
| L5 先后乱序与加载失败 | 造 2 份 `not_due`、1 份 `overdue`（同一 `sub`）。① 乱序：`page.route` 让 URL 含 `q=<sub>` 且不含 `status=` 的请求延迟 2 秒后放行；输入 `sub`，在其请求发出后立即选“已过期”；等 3 秒（延迟响应到达之后）→ `count` 为 `共 1 份`、表格只有那份 `overdue` 合同，不被迟到的 `共 3 份` 覆盖；取消该路由。② 失败：设路由使下一次 `/api/contracts` 请求 `abort`；改选“未到提醒期” → 出现 `role=alert`“加载失败，请稍后重试”，`count` 文字为空且不可见（不保留之前的 `共 1 份`）；取消路由后点“重新加载” → `共 2 份` | FR-007、spec“错误与恢复行为” |

整个文件预计 5 条用例，全量运行一次约 60 秒（含 `npm ci` 约 15 秒；L2 造 23 份合同约 5 秒）。

旧代码上的预期：L1 ②③ 失败（总数在筛选栏），L5 ② 失败（失败后旧数仍在）；L2–L4 在旧代码上已通过（它们证明总数规则不变，是 FR-002～FR-005 的回归证据）。

“系统里还没有任何合同时显示 `共 0 份`”（FR-004 后半）在共用的测试环境中无法造出（不能删掉别人的数据）；它与 L3 ⑥ 走同一条代码（`render` 中 `r.total === 0`），由 L3 ⑥ 间接证明，见 §6 RK3。

### 5.3 开发者命令（`.ai-delivery/features/003-v1/runtime/deployment.json`）

| 类别 | 命令 | 说明与大致用时 |
|---|---|---|
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 沿用；约 15 秒 |
| `staticAnalysis` | `npm run lint`、`npm run typecheck` | 沿用；`eslint .` 覆盖 `public/contracts.js` 与新的 `e2e/list-count.spec.ts`；约 15 秒 |
| `build` | `npm run build` | 沿用；约 10 秒 |
| `developerTests` | `npm run test:unit` | 沿用既有单元测试，作为回归（本次没有服务端逻辑变化；页面脚本无 DOM 单元测试设施，见 §6 RK2）；约 5 秒 |
| `integrationTests` | `npm run test:integration` | 沿用，作为回归；其中 `contracts-list.test.ts` 已证明 `total` 是跨页合计并随 `q`、`status` 组合变化（本次总数的来源）；连 dev 数据库与 dev 群机器人；约 60 秒 |
| `functionalTests` | `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts list-count.spec.ts` | 本次的端到端用例（§5.2），部署后对着测试环境执行；约 60 秒。既有全部端到端用例（含断言 `contract-count` 的 `contracts.spec.ts`）由冒烟集 SMK-001 在同一次准备测试环境时执行 |

## 6. 风险

| 编号 | 风险 | 处理 |
|---|---|---|
| RK1 | 既有 `e2e/contracts.spec.ts` 用 `getByTestId('contract-count')` 断言总数（删除后 `共 0 份`、筛选后 `共 4/1 份`）。若移动时丢了 `data-testid` 或新建了第二个元素，它会失败或页面出现两处总数 | 移动原元素、保留 `id` 与 `data-testid`（§2 序 2）；不改该用例（规则 2）；SMK-001 全量运行它作为回归证据，L1 ④ 断言总数只有一处 |
| RK2 | 页面脚本是无构建的浏览器脚本（IIFE，全局 `App`），vitest 以 `node` 环境运行、没有 DOM，不能为页面写单元测试 | 不为此引入 jsdom 等新依赖（最简单做法）；以 §5.2 的端到端用例（真实 Chromium、真实服务与数据库）证明，符合宪章“functional acceptance 用真实服务” |
| RK3 | FR-004 后半“系统里还没有任何合同时显示 `共 0 份`”在共用测试环境中无法端到端造出 | 与“没有符合条件的合同”共用 `render` 中写总数的同一条语句（写总数发生在两种空状态分支之前，现状代码），L3 ⑥ 覆盖该语句；实现报告注明；独立核验如能在空库环境操作可补充截图 |
| RK4 | 冒烟（含冻结时钟的 `daily.spec.ts`、增删合同的 `contracts.spec.ts`）与本次 `functionalTests` 同时执行：全局总数会变、状态会随冻结时钟变化，导致用例偶发失败 | 只用与时钟无关的到期日期造数（§5.1），确定数字的断言都限定在自造子前缀内；全局总数用 `toPass` 与接口 `total` 比对；不造 `due_soon` |
| RK5 | 加载失败时清空总数是对现状的一处细微改变（现状失败时旧数留在筛选栏） | spec“错误与恢复行为”交给实现但禁止“与当前筛选条件不符、又被当作新结果的数字”，原型第 1 轮失败场景即为不显示数字；L5 ② 断言。仅影响失败瞬间，“加载失败”提示与重试不变 |
| RK6 | 刷新期间（搜索输入防抖 300 ms 加请求时间）标题旁短暂保留上一次的数 | 原型第 1 轮“之后刷新时保留上一次的数，拿到新结果再更新”，spec 认可；刷新完成后由 `seq` 保证一致（L5 ①） |
| RK7 | 窄屏（390 宽）下标题与总数可能换行 | `.title-line` 允许换行但 `.title-count` 不拆开；L1 在 390 宽下断言仍在标题行内且只有一处；实现报告附 390 宽截图 |

规格检查：未发现规格与意图矛盾、缺少必须规则或做不到的地方。原型把总数放在 `h1` 内、字号 14px，spec LF-001 要求与原筛选栏“同样是灰色小字”（13px），本计划按 spec（§1）。

### 6.1 冒烟用例更新（交实现报告）

本次有意改变了老功能的显示位置（总数从筛选栏移到标题旁），但 SMK-001 的既有用例只按 `data-testid` 读取总数文字、不依赖位置，命令与用例不变。建议在第 12 步把 `list-count.spec.ts` 登记为新的冒烟用例（命令 `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts list-count.spec.ts`），实现报告“冒烟用例更新”照此写。

## 7. 拆分

改动只涉及一个页面的 HTML、脚本中一行错误处理、四条样式规则和一个新的端到端用例文件，一次实现可以完成，不拆分。

## 8. 需要决定的事项

无。意图、规格与原型对总数的位置、写法、含义与更新时机都有明确规定；加载中/失败时的显示属于 spec 交给实现的惯例（§1，RK5），总数放在 `h1` 外属于不改变产品行为的技术做法（§1），均已记下理由。
