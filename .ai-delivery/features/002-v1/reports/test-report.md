# 独立测试报告：登记表单超长提示只留一句（002-v1）

- 步骤：verify（第 9 步），第 1 轮（`recheck.items` 为空，全量验证）
- 测试环境：`AIDH_SERVICE_WEB_URL`（https://cand-d8182f3f4b7f.eastus2.cloudapp.azure.com，候选提交 26d4db3），镜像健康
- 时间：2026-12-05（北京时间，服务端 `/api/clock`）
- 方式：Playwright + Chromium 亲手操作登记页 `/contract-form.html` 与修改页 `/contract-form.html?id=`，桌面 1440×900 与手机竖屏 390×844 各一遍；每个场景独立浏览器上下文；修改页用的合同经公开接口 `POST /api/contracts` 造数，测完 `DELETE` 清理（204）。本系统无登录，不需要测试账号（部署声明 `testIdentities` 为空）。
- 复现步骤：`evidence/steps.md`（S1～S6）。所有截图都已打开查看，判定以截图所见与页面状态数据为准。
- 风险定级：本次只改提示显示，但 AC7 涉及“超长不能保存、原合同不变”（数据写入），按高风险做（界限两侧、登记/修改、保存被拒、混合情形、恢复后保存）；AC1～AC6 按中风险（正常路径、界限 100/101、20/21、删回、删空）。

## 要判定的条目

验收标准 AC1～AC7（意图第 2 版原文）；观感检查点 LF-001～LF-003（规格）。

## 逐条结论

### AC1 登记页合同名称输入 101 字只留红字 — 达标

- 预期：101 字时该项下面只有红字“合同名称最多 100 字”，灰字“最多 100 字”不显示；100 字时不出红字。
- 看到：100 字无红字、灰字可见；键入第 101 字后 `#name-msg`=“合同名称最多 100 字”，灰字不可见，该项下面可见文字只有这一句；输入框 101 字未截断；对方单位、负责人灰字照常（FR-005）。桌面与手机一致，手机无横向滚动（scrollWidth 390 = clientWidth 390）。计数假设 A2：100 个 emoji 不算超长、101 个 emoji 超长。
- 证据：`evidence/AC1-name-desktop.json`、`evidence/AC1-name-mobile.json`、`evidence/AC1-name-over-desktop.png`、`evidence/AC1-name-over-mobile.png`、`evidence/AC1-AC3-counting-edge.json`
- 依赖假设：A2（按字符/码点计数，去首尾空格）

### AC2 登记页对方单位输入 101 字只留红字 — 达标

- 预期：同 AC1，红字“对方单位最多 100 字”，灰字“最多 100 字”不显示。
- 看到：与预期一致；100 字时灰字可见、无红字；其他两项不受影响；桌面与手机一致。
- 证据：`evidence/AC2-counterparty-desktop.json`、`evidence/AC2-counterparty-mobile.json`、`evidence/AC2-counterparty-over-desktop.png`、`evidence/AC2-counterparty-over-mobile.png`

### AC3 登记页负责人输入 21 字只留红字 — 达标

- 预期：21 字时只有红字“负责人最多 20 字”，整行灰字“最多 20 字；只用于显示和群消息，不关联账号”不显示（A1）；20 字不出红字。
- 看到：与预期一致，整行灰字不可见；“首尾空格 + 20 字”不算超长、灰字可见；负责人超长时修改对方单位，负责人仍只有红字。
- 证据：`evidence/AC3-owner-desktop.json`、`evidence/AC3-owner-mobile.json`、`evidence/AC3-owner-over-desktop.png`、`evidence/AC3-owner-over-mobile.png`、`evidence/AC1-AC3-counting-edge.json`、`evidence/AC-edge-counting-and-date-desktop.png`
- 依赖假设：A1、A2

### AC4 删回上限以内恢复灰字 — 达标

- 预期：三项从 101/101/21 退格到 100/100/20 时红字消失，灰字原文重新出现；删空同样显示灰字。
- 看到：三项退格到上限后红字为空、灰字可见且文字与原文完全相同、`aria-invalid` 不再为 true；再次超长只红字；全选删空后灰字可见。桌面与手机一致。
- 证据：`evidence/AC4-name-back-desktop.png`、`evidence/AC4-counterparty-back-desktop.png`、`evidence/AC4-owner-back-desktop.png`、`evidence/AC4-name-back-mobile.png`、`evidence/AC4-counterparty-back-mobile.png`、`evidence/AC4-owner-back-mobile.png`，以及 AC1～AC3 的 JSON（步骤“退格删回”“全选删空”）

### AC5 为空或未超长时显示原灰字说明 — 达标

- 预期：刚打开、填写中、点“保存”出现“请填写……”时，三项灰字原文都显示。
- 看到：刚打开三项灰字原文可见；空表单点“保存”三项分别出现“请填写合同名称/对方单位/负责人”，其下灰字照常显示；填“房屋”“王敏”后红字消失、灰字可见。混合情形（名称超长、负责人为空）中负责人“请填写负责人”与灰字同时显示。修改页载入原合同后灰字可见（见 AC6）。
- 证据：`evidence/AC5-register-desktop.json`、`evidence/AC5-register-mobile.json`、`evidence/AC5-empty-save-desktop.png`、`evidence/AC5-empty-save-mobile.png`、`evidence/AC5-filling-desktop.png`、`evidence/AC5-filling-mobile.png`、`evidence/AC7-register-mixed.png`

### AC6 修改页表现与登记页一致 — 达标

- 预期：修改页逐项改到超长只显示红字、无灰字；删回上限以内红字消失、灰字原文恢复。
- 看到：造合同（`evidence/AC6-seed-contract.json`）后打开修改页，标题“修改合同”，载入后三项灰字原文可见；三项依次改到 101/101/21 字均只红字、灰字不可见，退格到 100/100/20 红字消失、灰字原文恢复。桌面与手机一致。
- 证据：`evidence/AC6-seed-contract.json`、`evidence/AC6-edit-desktop.json`、`evidence/AC6-edit-mobile.json`、`evidence/AC6-edit-over-desktop.png`、`evidence/AC6-edit-over-mobile.png`

### AC7 超长时点“保存”不保存、不截断、只红字 — 达标

- 预期：登记页超长点保存 → 无新合同；修改页 → 原合同五项不变；输入框内容不截断；每个超长项只有红字；顶部“不能保存：……”照旧。
- 看到：
  - 登记页三项超长点保存：`POST /api/contracts` 返回 400 VALIDATION_FAILED（三项 TOO_LONG）；仍停在登记页；顶部“不能保存：合同名称最多 100 字；对方单位最多 100 字；负责人最多 20 字。”；三项只红字、灰字不可见，输入框内容完整；按本轮标记搜索合同条数 0→0。桌面与手机一致。
  - 混合（名称超长、负责人空）：名称只红字，负责人“请填写负责人”+灰字，对方单位灰字；未保存。名称退格到 100 字后灰字恢复，补负责人 20 字再保存 → 201，列表中名称完整 100 字（恢复路径）。
  - 修改页三项超长点保存：`PUT` 返回 400；仍在修改页，三项只红字、内容 101/101/21 字未截断；`GET /api/contracts/:id` 的五项与 `updatedAt` 与造数时完全一致。
- 证据：`evidence/AC7-register-all-over-desktop.json`、`evidence/AC7-register-all-over-desktop.png`、`evidence/AC7-register-all-over-mobile.json`、`evidence/AC7-register-all-over-mobile.png`、`evidence/AC7-register-mixed.json`、`evidence/AC7-register-mixed.png`、`evidence/AC6-edit-desktop.json`、`evidence/AC7-edit-save-desktop.png`、`evidence/AC7-edit-save-mobile.png`

### LF-001 超长项下只有一行红字，登记与修改相同 — 达标

- 预期：超长项输入框下只有一行红字上限提醒，其下无灰字；原型“登记·三项超长”画面一致（原型专用的“原型：n / 上限 字”小框与场景栏按规格不做）。
- 看到：测试环境与原型在桌面、手机两种宽度下逐屏对照：红字位置、颜色、单行、输入框红框一致，均无灰字；差别只有原型专用的字数小框、场景栏与页脚“界面原型”字样（规格“范围外边界”、实现报告已说明）。修改页同样只一行红字。
- 证据：`evidence/LF-app-three-over-desktop.png`、`evidence/LF-proto-three-over-desktop.png`、`evidence/LF-app-three-over-mobile.png`、`evidence/LF-proto-three-over-mobile.png`、`evidence/AC6-edit-over-desktop.png`、`evidence/AC7-edit-save-mobile.png`

### LF-002 未超长时灰字说明文字与现有一致 — 达标

- 预期：合同名称“最多 100 字”、对方单位“最多 100 字”、负责人“最多 20 字；只用于显示和群消息，不关联账号”。
- 看到：刚打开、删回、删空、“请填写……”时文字逐字一致（JSON 中 `hintText` 比对）；与原型“刚打开”画面一致。
- 证据：`evidence/LF-app-initial-desktop.png`、`evidence/LF-proto-initial-desktop.png`、`evidence/LF-app-initial-mobile.png`、`evidence/LF-proto-initial-mobile.png`、`evidence/AC4-owner-back-desktop.png`

### LF-003 页面其余部分沿用现有样式 — 达标

- 预期：路径导航、必填标记、到期日期与提前提醒天数说明、提醒预览、顶部提示、“保存”“取消”按钮与现有页面/原型一致。
- 看到：与原型逐屏对照一致；到期日期填过去日期时“⚠ 到期日期早于今天，保存后该合同立即为‘已过期’。”橙色提醒照常出现；提醒预览、顶部“不能保存：……”、修改页黄色提示与按钮样式正常；手机宽度无横向滚动、无内容被截、按钮可点。
- 证据：`evidence/LF-app-initial-desktop.png`、`evidence/LF-proto-initial-desktop.png`、`evidence/AC-edge-counting-and-date-desktop.png`、`evidence/AC7-register-all-over-desktop.png`、`evidence/AC7-edit-save-mobile.png`

## 未申报的自定事项

无。超长时输入框 `aria-describedby` 改为只引用红字（步骤 JSON 中可见），已在编码计划 §1 与实现报告“实现中自定的事项”中列出，不属于未申报。

## 观察

- 页面与接口返回中未见不该给当前用户看到的信息（返回内容只有合同本身的字段与校验错误）；无报错或调试信息。

## 冒烟的挑选与确认

- 候选：本次端到端用例 `form-hints.spec.ts`（5 条，覆盖登记页三项超长/删回、“请填写……”、超长保存、修改页，实现报告记单独运行约 3 秒），命令 `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts form-hints.spec.ts`。
- 更新与去掉：实现报告“冒烟用例更新”为“无”，SMK-001 不变，无需确认。

## 汇总

| 编号 | 结论 |
|---|---|
| AC1 | 达标（依赖假设 A2） |
| AC2 | 达标 |
| AC3 | 达标（依赖假设 A1、A2） |
| AC4 | 达标 |
| AC5 | 达标 |
| AC6 | 达标 |
| AC7 | 达标 |
| LF-001 | 达标 |
| LF-002 | 达标 |
| LF-003 | 达标 |

共 10 条：达标 10，不达标 0，无法验证 0。

## 进度

- 已验：AC1～AC7、LF-001～LF-003（全部）。
- 剩余：无。
- 下一步：提交结果信封。
