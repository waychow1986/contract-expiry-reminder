# 编码计划：登记表单超长提示只留一句

依据：已接受的意图第 2 版（AC1–AC7、假设 A1–A2）、`spec.md`（FR-001～FR-008、LF-001～LF-003、SC-001～SC-002）、已批准原型第 1 轮（`prototype/`，无新增规则）、系统现状 `.ai-delivery/system-current.md`（第 4、9、10、12 节）、项目宪章。

系统现状中的技术栈、目录、命令、接口、数据模型、日志与部署约定全部沿用，本计划只写本次改什么。

## 1. 总体做法与理由

| 决定 | 做法 | 理由（指回） |
|---|---|---|
| 改动位置 | 只改前端脚本 `public/contract-form.js`：在设置每项红字提示的唯一入口 `setFieldError` 中，同时决定该项灰字说明（`#{k}-hint`）是否显示 | FR-001～FR-007 都是“该项下面显示什么”的规则；输入时校验与保存失败处理都经过 `setFieldError`（`public/contract-form.js` `setFieldError`、`input` 监听、`submit` 失败分支），在这一处改就能同时覆盖输入中、保存被拒、登记与修改两种模式（FR-006） |
| 判断依据 | 按“该项是否处于超长”这一状态决定，不比对提示文字：`setFieldError(k, msg, tooLong)` 新增布尔参数；输入时由现有的长度判断（`Array.from(val(k)).length > MAX[k]`）给出；保存被拒时由服务端 `fields[].code === 'TOO_LONG'` 给出；`clearErrors` 与其他提示（`REQUIRED`、天数、日期）一律为 `false` | FR-001、FR-003、FR-004（“请填写……”时灰字照常显示）、FR-005（每项独立）、FR-007；计数方式不变（意图 A2，`src/domain/validate-contract.ts` `charLength` 按码点、去首尾空格，与前端 `Array.from(val(k))` 一致） |
| 隐藏方式 | 灰字说明元素设 `hidden` 属性（不删除节点、不改文字）；回到上限以内时去掉 `hidden`，文字原样恢复 | FR-002（整行隐藏）、FR-003 / SC-002（文字与改动前一致）。`.field .hint` 未设置 `display`（`public/style.css:68`），`hidden` 的浏览器默认 `display:none` 生效，不需要改样式 |
| 无障碍描述 | 超长时把该输入框的 `aria-describedby` 由 `"{k}-msg {k}-hint"` 改为 `"{k}-msg"`，未超长时恢复原值 | FR-001“该项下面只有这一句提醒”：被 `aria-describedby` 直接引用的隐藏元素仍会被读屏软件读出，只隐藏而不改引用会让读屏用户继续听到两句。属于不改变产品行为的技术做法，自行决定 |
| 范围限定 | 只对有上限的三项（`MAX` 中的 `name`、`counterparty`、`owner`）生效；到期日期、提前提醒天数的说明与橙色提醒由 `preview()` 维护，不动 | FR-008；意图不做的事第 3 条 |
| 不改 | 服务端、接口、数据库、群消息、其他页面、`contract-form.html` 的灰字文案与结构、红字措辞、`public/style.css` | FR-008；意图不做的事第 1–4 条 |

不做：原型中标签旁的“原型：n / 上限 字”字数小框（spec“范围外边界”最后一条）；原型的“对照：看改前”按钮（只属原型）。

## 2. 改哪些文件与顺序

按 tdd 技能测试先行：先写端到端用例并确认它在旧代码上失败（灰字仍可见），再改实现。每完成一组按验收标准在本地 `git commit`。

| 序 | 文件 | 内容 | 对应 |
|---|---|---|---|
| 1 | `e2e/form-hints.spec.ts`（新建） | 本次的端到端用例，见 §5.2。先写、先在旧代码上运行确认失败 | AC1–AC7 |
| 2 | `public/contract-form.js` | ① `setFieldError(k, msg, tooLong)`：在现有逻辑后，若 `MAX[k]` 存在，则 `hint.hidden = !!tooLong`，并按 §1 设置 `aria-describedby`；② `input` 监听：先算 `var over = !!MAX[k] && Array.from(val(k)).length > MAX[k]`，调用 `setFieldError(k, over ? LABELS[k] + '最多 ' + MAX[k] + ' 字' : '', over)`（提示文字不变）；③ 保存失败 `VALIDATION_FAILED` 分支：`setFieldError(f.field, fieldMessage(f), f.code === 'TOO_LONG')`；④ `clearErrors` 不变（第三个参数缺省即未超长）；⑤ 文件头注释补“002-v1 FR-001～FR-007” | FR-001～FR-007 |
| 3 | `.ai-delivery/features/002-v1/reports/implementation.md` | 实现报告（进度、实现中自定的事项、冒烟用例更新：见 §6.1） | 平台约定 |

不改：`docs/dependencies.json`、`scripts/probe/*`、`docs/deployment.json`（见 §4）；`e2e/contracts.spec.ts` 等既有测试（规则 2；既有“超长”用例只断言红字与不保存，与本次行为兼容，见 §6 RK1）；`src/**`、`migrations/**`、其他 `public/**` 文件；持续集成、`Dockerfile` 与部署脚本。

## 3. 接口契约与数据模型

- 本次**不新增、不修改**任何接口与数据模型。页面继续使用系统现状第 7.2 节的 `GET /api/clock`、`GET /api/contracts/:id`、`POST /api/contracts`、`PUT /api/contracts/:id`。
- 本次依赖的既有契约（不改，只为说明前端的判断依据）：保存校验失败时 `400 { "error": { "code": "VALIDATION_FAILED", "message": "不能保存：……", "fields": [ { "field": "name"|"counterparty"|"owner"|"dueDate"|"remindDays", "code": "REQUIRED"|"TOO_LONG"|"INVALID_DAYS"|"INVALID_DATE", "max"?: number } ] } }`（出处：`src/domain/validate-contract.ts`、`public/contract-form.js` `fieldMessage`）。前端以 `code === "TOO_LONG"` 判定该项超长。
- 数据模型：无变化（`contracts.name varchar(100)`、`counterparty varchar(100)`、`owner varchar(20)` 不变，系统现状第 8 节）。

### 3.1 页面结构契约（端到端用例与核验依赖）

| 元素 | 定位 | 本次之后的状态 |
|---|---|---|
| 三项输入框 | `getByLabel('合同名称' \| '对方单位' \| '负责人')`（`<label for>`，可见名称即标签文字） | 不变；超长时 `aria-invalid="true"`（现状） |
| 红字上限提醒 | `#name-msg`、`#counterparty-msg`、`#owner-msg` | 超长时文字为“合同名称最多 100 字”/“对方单位最多 100 字”/“负责人最多 20 字”（措辞不变）；未超长时为空 |
| 灰字说明 | `#name-hint`、`#counterparty-hint`、`#owner-hint` | **超长时带 `hidden` 属性、不可见**；未超长时可见，文字分别为“最多 100 字”“最多 100 字”“最多 20 字；只用于显示和群消息，不关联账号” |
| 输入框的 `aria-describedby` | 三项输入框 | 超长时 `"{k}-msg"`；未超长时 `"{k}-msg {k}-hint"`（现状值） |
| 顶部提示 | `#topErr` 内 `role="alert"` | 不变 |
| 保存按钮 | `getByRole('button', { name: '保存' })` | 不变 |

这些就是本次的公开观察点：灰字说明是否显示从 `#{k}-hint` 的可见性（`hidden` 属性）读取，取值“可见 / 隐藏”；红字从 `#{k}-msg` 的文字读取。

## 4. 依赖与部署声明

- **外部依赖**：本次不新增、不改动依赖。`docs/dependencies.json`（`db`、`wecom-robot`，机密 `TEST_HOOKS_TOKEN`、`DAILY_CHECK_TIME`）与探测脚本 `scripts/probe/db.sh`、`scripts/probe/wecom-robot.sh` 原样沿用，本步不改写。新的端到端用例通过现有 `e2e/support.ts` 的 `Backend` 用公开接口造数与清理，需要 `AIDH_SERVICE_WEB_URL` 与已声明的应用机密 `AIDH_SECRET_TEST_HOOKS_TOKEN`（`support.ts` 启动时要求它存在；本次用例不调用测试钩子）。
- **部署声明** `docs/deployment.json`：沿用，不改。服务仍为 `web`（`Dockerfile`、端口 8080、`/healthz`、对外）；`testIdentities` 仍为空：本系统无登录，用例不需要测试账号或造数令牌。
- **错误日志规则**：本次只改浏览器端脚本，服务端不新增任何日志写法，`operations.errorLogRules` 不变。
- **开发者命令**：写在 `.ai-delivery/features/002-v1/runtime/deployment.json`（本步一并写出），见 §5.3。

## 5. 怎么证明做对

### 5.1 可测性约定（沿用系统现状，本次补充）

- 接口契约位置：系统现状第 7 节（本次无变化）；本次的页面结构契约见本计划 §3.1。
- 关键控件的无障碍角色与可见名称：三项输入框以标签文字为可见名称（`getByLabel`）；“保存”按钮 `role=button` 名称“保存”；页面标题 `heading level 1`“登记合同”/“修改合同”；顶部提示 `role=alert`。均为现状，本次不改。
- 造数与清理：用现有公开接口（`POST /api/contracts` 造修改模式要用的合同，`DELETE /api/contracts/:id` 清理），经 `e2e/support.ts` 的 `Backend.createContract` / `track` / `cleanup`；自造合同名以 `E2E-<编号>-` 开头（现状约定）。本次不需要随机、罕见或要久等的状态，不新增造数入口，也不新增任何测试专用端点。
- 测试身份：无（`testIdentities` 为空，系统无登录）。
- 公开观察点：见 §3.1（`#{k}-hint` 可见/隐藏，`#{k}-msg` 文字）。
- 端到端用例运行：`npx playwright test -c e2e/playwright.config.ts form-hints.spec.ts`，需 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOKS_TOKEN`；单 worker 串行（现状配置）。实现会话在 Pod 内以 `localhost` 启动服务自测：连 dev 数据库，`AIDH_SECRET_TEST_HOOKS_TOKEN` 用会话内临时生成的随机值同时传给服务与用例（dev 环境不提供该机密；值不写入仓库与日志）。

### 5.2 端到端用例（新建 `e2e/form-hints.spec.ts`）

每条用例自造自清、互不依赖，沿用 `contracts.spec.ts` 的 `beforeEach`/`afterEach`（`Backend.create` / `cleanup` / `dispose`）。断言一律用 `#{k}-msg` 的文字与 `#{k}-hint` 的可见性（`toBeVisible` / `toBeHidden`），并断言灰字文字与 LF-002 原文一致。

| 用例 | 步骤与断言 | 对应 |
|---|---|---|
| E1 登记页三项分别超长时只留红字 | 打开 `/contract-form.html`；先断言三项灰字可见、文字为原文、红字为空（刚打开）。合同名称填 101 字 → `#name-msg`=“合同名称最多 100 字”，`#name-hint` 隐藏，`#name` 的 `aria-describedby`=`name-msg`；同时对方单位、负责人仍未超长 → 其灰字可见（每项独立）。再对对方单位 101 字、负责人 21 字做同样断言（负责人整行灰字隐藏） | AC1、AC2、AC3、AC5（刚打开）、FR-001、FR-002、FR-005、LF-001 |
| E2 删回上限以内恢复灰字 | 承接三项超长的状态，把三项分别删到恰好上限（100/100/20 字）→ 红字为空、灰字可见且文字与原文一致、`aria-describedby` 恢复为 `"{k}-msg {k}-hint"`；再删空 → 灰字仍可见 | AC4、FR-003、SC-002、LF-002 |
| E3 “请填写……”时灰字照常显示 | 空表单点“保存” → `#name-msg`=“请填写合同名称”等，三项灰字均可见 | AC5、FR-004 |
| E4 登记页超长时点“保存” | 三项都超长并填好日期、天数 → 点“保存”：仍在 `/contract-form.html`；三项红字为上限提醒、灰字隐藏；输入框值完整未截断；按名称前缀查询 `GET /api/contracts?q=` 条数不变；顶部 `role=alert` 以“不能保存：”开头。另测混合情形：名称超长、负责人为空 → 名称只有红字、负责人显示“请填写负责人”且灰字可见 | AC7、FR-005、FR-007 |
| E5 修改页同样表现且原合同不变 | 用 `Backend.createContract` 造一份合同，打开 `/contract-form.html?id=` → 标题“修改合同”，载入后三项灰字可见；把三项依次改到超长 → 只红字、灰字隐藏；点“保存” → 仍在表单页，`GET /api/contracts/:id` 的五项与原值相同，输入框值未截断；再删回上限以内 → 红字消失、灰字恢复 | AC6、AC7、FR-004（修改模式载入后）、FR-006 |

整个文件预计 5 条用例，全量运行一次约 30 秒（含 `npm ci` 约 15 秒）。

### 5.3 开发者命令（`.ai-delivery/features/002-v1/runtime/deployment.json`）

| 类别 | 命令 | 说明与大致用时 |
|---|---|---|
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 沿用；约 15 秒 |
| `staticAnalysis` | `npm run lint`、`npm run typecheck` | 沿用；`eslint .` 覆盖 `public/*.js` 与新的 `e2e/form-hints.spec.ts`；约 15 秒 |
| `build` | `npm run build` | 沿用；约 10 秒 |
| `developerTests` | `npm run test:unit` | 沿用既有单元测试，作为回归（本次没有服务端逻辑变化，页面脚本无单元测试设施，见 §6 RK2）；约 5 秒 |
| `integrationTests` | `npm run test:integration` | 沿用，作为回归（连 dev 数据库与 dev 群机器人）；约 60 秒 |
| `functionalTests` | `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts form-hints.spec.ts` | 本次的端到端用例（§5.2），部署后对着测试环境执行；约 30 秒。既有全部端到端用例由冒烟集 SMK-001 在同一次准备测试环境时执行 |

## 6. 风险

| 编号 | 风险 | 处理 |
|---|---|---|
| RK1 | 既有端到端用例 `e2e/contracts.spec.ts`“超长”只断言红字文字、`aria-invalid` 与不保存，不涉及灰字；本次改动后它应继续通过。若实现误改了红字措辞或保存行为，它会失败 | 不改该用例（规则 2）；冒烟 SMK-001 在准备测试环境时全量运行它，作为 FR-008 的回归证据 |
| RK2 | 页面脚本是无构建的浏览器脚本（IIFE，全局 `App`），vitest 以 `node` 环境运行，没有 DOM，无法为 `setFieldError` 写单元测试 | 不为此引入 jsdom 等新依赖（最简单做法）；以 §5.2 的端到端用例（真实 Chromium、真实服务与数据库）证明，符合宪章“functional acceptance 用真实服务” |
| RK3 | 若日后样式给 `.hint` 设了 `display`，`hidden` 会失效 | 当前 `public/style.css:68` 未设 `display`；E1/E4/E5 用 `toBeHidden` 断言真实可见性，样式回归会被发现 |
| RK4 | 前后端“超长”判定不一致（例如首尾空格、代理对字符）会导致输入时与保存后显示不同 | 两端都是去首尾空格后按码点计数（前端 `Array.from(val(k))`，后端 `charLength(text(v))`），本次不改；保存被拒时以服务端 `TOO_LONG` 为准设置显示 |
| RK5 | 修改模式载入原合同时以程序赋值填入（`fill()`，不触发 `input` 事件），灰字保持初始可见；数据库列宽保证原值不超长 | 符合 FR-004；E5 断言载入后灰字可见 |

规格检查：未发现规格与意图矛盾、缺少必须规则或做不到的地方。

### 6.1 冒烟用例更新（交实现报告）

本次没有有意改变老功能的端到端行为；SMK-001 的命令与用例不变，实现报告“冒烟用例更新”写“无”。核验可从 `form-hints.spec.ts` 中挑主路径（E1、E5）作为冒烟候选。

## 7. 拆分

改动只涉及一个页面脚本和一个新的端到端用例文件，一次实现可以完成，不拆分。

## 8. 需要决定的事项

无。规格、意图与原型对本次行为都有明确规定；读屏描述（`aria-describedby`）的处理是不改变产品行为的技术做法，已在 §1 记下理由。
