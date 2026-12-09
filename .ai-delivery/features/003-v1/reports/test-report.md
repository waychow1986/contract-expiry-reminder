# 独立测试报告：合同列表页标题旁显示合同总数（003-v1）

- 步骤：verify（第 9 步），第 1 轮全量核验（`recheck` 未指定条目）
- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 `web`，候选提交 `c746bbf7`），`/healthz` 返回 `{"status":"ok"}`；服务端今天为 2026-12-09（`/api/clock`）
- 依据：`intent.md`（第 2 版）AC1–AC6，`spec.md` FR-001～FR-007、LF-001、LF-002，原型第 1 轮（`prototype/`）
- 方式：用 Playwright 驱动 Chromium 打开测试环境，在桌面宽度 1440 和手机竖屏 390 下各操作一遍，每张截图都打开看过。测试数据通过公开接口 `POST /api/contracts` 创建（名称以 `VT003-` 开头），验完通过 `DELETE /api/contracts/:id` 删除。驱动脚本的副本在 `evidence/scripts/`（不含任何机密，地址取自环境变量）
- 风险定级：中风险（核心列表页上的数字展示，不涉及金额与权限）。覆盖正常路径、边界（0 份、刚好分页、最后一页不足 20 条）、筛选组合、操作后刷新，以及快速连续切换条件（FR-007）

## 判定条目

AC1、AC2、AC3、AC4、AC5、AC6（验收标准）；LF-001、LF-002（观感检查点）。

## 测试数据（经公开接口准备）

空库开始（`GET /api/contracts` total=0）。建了 45 份合同（`evidence/seed-create-log.txt`，全部 201）：

| 组 | 名称 | 状态（今天 2026-12-09） | 份数 |
|---|---|---|---|
| 甲 | VT003-甲-overdue-01..07 / VT003-甲-due_soon-01..03 | 已过期 / 快到期 | 7 / 3 |
| 乙 | VT003-乙-overdue-01..05 / VT003-乙-due_soon-01..05 | 已过期 / 快到期 | 5 / 5 |
| 丙 | VT003-丙-not_due-01..05 | 未到提醒期 | 5 |
| 丁 | VT003-丁-overdue-01..20 | 已过期 | 20 |

推算出的预期：全部 45（3 页：20/20/5）；已过期 32（2 页：20/12）；快到期 8；关键字“甲”10；“甲”+已过期 7；“丙”+已过期 0；“丁”+已过期 20。接口核对与此一致（`evidence/api-totals-before.txt`）。

## 逐条结论

### AC1 不加筛选时标题旁显示“共 n 份”，n 为全部合同数 —— 达标

- 预期：空库时标题旁显示“共 0 份”；有 45 份时显示“共 45 份”，紧跟在“合同列表”后面。
- 看到的：空库时 1440 和 390 宽都显示“合同列表 共 0 份”，列表区域是原有的“还没有登记任何合同”（`evidence/AC4-empty-system-1440.png`、`evidence/AC4-empty-system-390.png`）。造数后打开页面，标题旁显示“共 45 份”，等于接口 total=45（`evidence/AC1-default-1440.png`、`evidence/AC1-default-390.png`、`evidence/ui-states-ac1-ac4.json`）。`#count` 的父元素是 `title-line`，前一个元素就是 `<h1>合同列表</h1>`。

### AC2 多于 20 份时 n 是所有页的合计，翻页不变 —— 达标

- 预期：45 份时第 1、2、3 页都显示“共 45 份”（第 3 页只有 5 行）；已过期 32 份时第 2 页（12 行）仍显示“共 32 份”。
- 看到的：第 2 页 20 行“共 45 份”，第 3 页 5 行“共 45 份”，点“上一页”回第 2 页“共 45 份”；状态选“已过期”后翻到第 2 页，12 行，“共 32 份”。1440 和 390 宽结果相同（`evidence/AC2-page2-1440.png`、`evidence/AC2-page3-1440.png`、`evidence/AC2-prev-to-page2-1440.png`、`evidence/AC2-overdue-page2-1440.png`，以及各自的 `-390.png`；数据在 `evidence/ui-states-ac1-ac4.json`）。

### AC3 关键字、状态单独或同时使用时 n 变为同时符合的数；“重置”或“清除筛选”后恢复 —— 达标

- 预期：“甲”→10；“甲”+已过期→7；重置→45；只选已过期→32；只选快到期→8；“丙”+已过期→0，点“清除筛选”→45；快速连续改条件，最后是“丁”+已过期→20；地址带 `q=甲&status=overdue` 打开→7。
- 看到的：每一步的标题数字都和预期一致，当前页的行数也和数字对得上（`min(n,20)`）：“共 10 份”10 行、“共 7 份”7 行、“共 45 份”、“共 32 份”、“共 8 份”、“共 0 份”、清除筛选后“共 45 份”。快速连续输入关键字、切换状态之后，最后停在“共 20 份”，列表 20 行，地址是 `?q=丁&status=overdue`，数字和列表属于同一组条件（FR-007）。带条件的地址打开后显示“共 7 份”。1440 和 390 宽结果相同（`evidence/AC3-kw-jia-1440.png`、`evidence/AC3-kw-jia-overdue-1440.png`、`evidence/AC3-reset-1440.png`、`evidence/AC3-overdue-1440.png`、`evidence/AC3-due-soon-1440.png`、`evidence/AC3-clear-filters-1440.png`、`evidence/AC3-rapid-final-ding-overdue-1440.png`、`evidence/AC3-url-restore-1440.png`，以及各自的 `-390.png`；数据在 `evidence/ui-states-ac1-ac4.json`）。

### AC4 没有符合条件的合同时显示“共 0 份” —— 达标

- 预期：“丙”+已过期、关键字“zzz-不存在”、空库这三种情况都显示“共 0 份”，列表区域保留原有的说明文字。
- 看到的：三种情况标题旁都显示“共 0 份”；筛选无结果时列表区域是“没有符合条件的合同 / 换个关键字或状态试试，或 清除筛选”，空库时是“还没有登记任何合同”（`evidence/AC4-nomatch-1440.png`、`evidence/AC4-nomatch-kw-1440.png`、`evidence/AC4-empty-system-1440.png`，以及各自的 `-390.png`）。

### AC5 删除、标记或撤销已处理后，列表刷新时 n 随之变化 —— 达标

- 预期（1440 这一轮）：状态=已过期 32，标记第一行已处理后变成 31；切到“已处理”显示 1，撤销后变成 0；回到已过期 32，删除第一行后变成 31；不筛选时 44，删除一行后变成 43；关键字“甲”8，标记一份已处理后它仍符合关键字条件，数字保持 8（FR-005 后半句）。
- 看到的：每一步都和预期一致。操作会弹出确认框（“取消/标记已处理”“取消/撤销”“取消/删除”），确认后显示提示，标题数字更新。接口核对结果：标记后已过期 total=31、已处理 total=1；撤销后已处理 total=0；删除后已过期 total=31、全部 total=44；最后全部 total=43、“甲” total=8，说明改动确实保存了（`evidence/ui-states-ac5-1440.json`）。390 宽在剩下的数据上又做了一遍，同样一致：29→28、已处理 2→1、29→28、42→41、6→6（`evidence/ui-states-ac5-390.json`）。截图：`evidence/AC5-before-overdue-1440.png`、`evidence/AC5-mark-dialog-1440.png`、`evidence/AC5-after-mark-overdue-1440.png`、`evidence/AC5-handled-filter-1440.png`、`evidence/AC5-undo-dialog-1440.png`、`evidence/AC5-after-undo-handled-1440.png`、`evidence/AC5-overdue-again-1440.png`、`evidence/AC5-delete-confirm-1440.png`、`evidence/AC5-after-delete-overdue-1440.png`、`evidence/AC5-all-before-delete-1440.png`、`evidence/AC5-all-after-delete-1440.png`、`evidence/AC5-kw-before-mark-1440.png`、`evidence/AC5-kw-after-mark-1440.png`，以及各自的 `-390.png`。

### AC6 筛选栏不再显示“共 n 份”，页面上只有标题旁一处总数 —— 达标

- 预期：在任何条件、任何页码下，筛选栏里都没有“共 n 份”；整页上带“共 n 份”文字的元素只有一个，就是标题旁的 `#count`。
- 看到的：上面 AC1–AC5 记录的每一个状态（两种宽度，共 60 多个）都检查过，`filtersHasCount=false`，筛选栏的文字只有下拉选项和“重置”；“共 n 份”在全页只出现 1 处（`totalHits` 长度都是 1，就是 `count`）（`evidence/ui-states-ac1-ac4.json`、`evidence/ui-states-ac5-1440.json`、`evidence/ui-states-ac5-390.json`；截图如 `evidence/AC1-default-1440.png`、`evidence/AC3-kw-jia-overdue-390.png`）。

### LF-001 “共 n 份”与标题同一行、紧跟在标题后，比标题小、不加粗，是灰色小字 —— 达标

- 预期：和原型“改后”画面一致（`evidence/proto-index-1440.png`、`evidence/proto-contracts-1440.png`）；字号、颜色和原来筛选栏里的“共 n 份”一样（原来用的是页面的灰色小字 `.sub` 样式）。
- 看到的：标题 h1 是 20px、700、`rgb(31,35,41)`，垂直范围 76–108；“共 45 份”是 13px、400、`rgb(134,144,156)`，垂直范围 85–106，横向从 232 开始，h1 在 224 结束，间距 8px，在同一行紧跟在后面；它和标题下方那行灰色说明文字（同为 `.sub`）的字号、字重、颜色完全一样（`evidence/ui-states-ac1-ac4.json` 中“LF-001 计算样式与位置”）。截图 `evidence/LF-001-title-closeup-1440.png`、`evidence/AC1-default-1440.png`；390 宽同样在一行（`evidence/AC1-default-390.png`）。产品里没有原型中的橙色虚线框。原型画的是 14px，实现报告已经说明按规格“与原来筛选栏里的一致”用了 13px，规格以此为准，不算偏离。

### LF-002 筛选栏只有搜索框、状态下拉和“重置”，最右侧不再有“共 n 份” —— 达标

- 看到的：1440 宽时筛选栏是一行：搜索框、状态下拉、“重置”，右侧空白；390 宽时是搜索框一行、下拉和“重置”一行，都没有总数（`evidence/AC1-default-1440.png`、`evidence/AC1-default-390.png`、`evidence/AC4-nomatch-1440.png`），和原型“改后”一致（`evidence/proto-index-1440.png`）。

## 两种宽度下的使用问题检查

1440 和 390 宽下，所有截到的状态 `scrollWidth` 都等于视口宽度，没有横向滚动；390 宽下列表变成卡片，按钮都能点（AC5 在 390 宽下的操作都成功了）；没有看到报错或调试信息。

## 未申报的自定事项

无。加载失败时标题旁不显示数字、重试成功后再显示，这一点实现报告的“实现中自定的事项”已经列出，也符合原型第 1 轮。

## 观察（不判定）

- 加载失败（在浏览器里中断列表请求来模拟）：标题旁变成空白，列表显示“加载失败，请稍后重试 / 重新加载”；恢复后点“重新加载”，显示“共 27 份”，和当时已过期的数量一致（`evidence/OBS-load-fail-1440.png`、`evidence/OBS-load-retry-1440.png`、`evidence/ui-states-load-fail.json`）。和规格“错误与恢复行为”、实现报告的自定事项一致。

## 冒烟的挑选与确认

- 候选：本次端到端用例 `functionalTests[0]`（`list-count.spec.ts`，实现报告说本地 5 条约 7 秒），覆盖本次主路径。命令：`npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts list-count.spec.ts`。
- 冒烟用例更新：实现报告写的是“无需改动”，没有提出更新或去掉的用例，所以没有需要确认的内容。

## 测试数据清理

（另：AC5 第一次运行时脚本没有点确认框，停在“撤销已处理”这一步；接口核对已处理 total=0，说明这次没有改动任何数据，修正脚本后重新跑了一遍，上面的结果都来自重跑。）

验完之后通过接口删除了剩下的 41 份 `VT003-` 合同（全部 204；另外 4 份在 AC5 中已经从界面删掉），最后全部 total=0（`evidence/cleanup-log.txt`）。

## 汇总

| 编号 | 结论 |
|---|---|
| AC1 | 达标 |
| AC2 | 达标 |
| AC3 | 达标 |
| AC4 | 达标 |
| AC5 | 达标 |
| AC6 | 达标 |
| LF-001 | 达标 |
| LF-002 | 达标 |

8 条都达标，没有产品缺陷，没有无法验证的条目，没有依赖假设的判定。

## 进度

- 已验：AC1、AC2、AC3、AC4、AC5、AC6、LF-001、LF-002（全部）
- 剩余：无
- 下一步：无（已提交结果信封）
