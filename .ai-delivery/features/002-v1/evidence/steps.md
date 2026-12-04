# 复现步骤（002-v1 独立核验，2026-12-05 北京时间，测试环境 AIDH_SERVICE_WEB_URL）

驱动：Playwright 1.65 + Chromium（临时脚本在仓库外，已弃用）；视口桌面 1440×900、手机竖屏 390×844。每个场景使用独立的浏览器上下文。
JSON 中 `state` 每项：`msg`=`#{k}-msg` 文字；`hintVisible`=灰字说明 `#{k}-hint` 是否实际可见（有渲染盒）；`hintText`；`visibleLinesUnderField`=该项 `.field` 中除标签和输入框外、实际可见且非空的所有元素（用于判“只有这一句”）；`valueLength`=输入框字数（按码点）。

## S1 登记页逐项超长与删回（AC1–AC4）— `AC{1,2,3}-{name,counterparty,owner}-{desktop,mobile}.json`
1. 打开 `/contract-form.html`，确认三项灰字原文可见、红字为空。
2. 点该项，填入上限−1 字，再用键盘键入 1 字 → 恰好上限（100/100/20），确认无红字、灰字可见。
3. 键盘再键入 1 字（101/101/21）→ 记录状态、截图 `AC{n}-{k}-over-*.png`。
4. 按退格回到上限 → 记录、截图 `AC4-{k}-back-*.png`；再键入 1 字超长、全选删空 → 记录。
5. 手机宽度另测 `scrollWidth <= clientWidth`。

## S2 字数计数与独立性（A2）— `AC1-AC3-counting-edge.json`、`AC-edge-counting-and-date-desktop.png`
名称 100/101 个 emoji；负责人“首尾空格 + 20 字”；负责人 21 字后修改对方单位；到期日期填过去日期看橙色提醒照旧。

## S3 空表单与填写中（AC5）— `AC5-register-{desktop,mobile}.json`、`AC5-empty-save-*.png`、`AC5-filling-*.png`
打开登记页 → 直接点“保存” → 三项“请填写……”，灰字照常；再填名称“房屋”、负责人“王敏”。

## S4 登记页超长点保存（AC7）— `AC7-register-all-over-{desktop,mobile}.json/.png`、`AC7-register-mixed.json/.png`
1. 三项分别填 101/101/21 字（名称、单位以本轮唯一标记 VT002… 开头），到期 2201-03-01、提前 30 天，点“保存”。
2. 记录 POST 响应（400 VALIDATION_FAILED，三项 TOO_LONG）、页面状态、输入框原值、`GET /api/contracts?q=标记` 条数（0）。
3. 混合：名称 101 字、负责人空 → 保存被拒；名称只红字、负责人“请填写负责人”+灰字；名称退格到 100 字 → 灰字恢复；填负责人 20 字 → 保存成功（201），列表中名称完整 100 字。

## S5 修改页（AC6、AC7）— `AC6-seed-contract.json`、`AC6-edit-{desktop,mobile}.json`、`AC6-edit-over-*.png`、`AC7-edit-save-*.png`
1. `POST /api/contracts` 造合同（见 seed 文件），打开 `/contract-form.html?id=`。
2. 载入后三项灰字原文可见；逐项改到上限+1 → 只红字；退格到上限 → 灰字恢复；再超长。
3. 三项都超长点“保存” → PUT 400；仍在修改页、内容未截断；`GET /api/contracts/:id` 五项与 `updatedAt` 与造数时一致。
4. 测完 `DELETE` 清理本轮造的合同（204）。

## S6 原型对照（LF-001～LF-003）— `LF-proto-*.png` 与 `LF-app-*.png`
原型 `prototype/contract-form.html` 与测试环境登记页，在同一视口下分别截“刚打开”和“三项超长”。
