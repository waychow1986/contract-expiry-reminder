# 实现报告：合同列表页标题旁显示合同总数（003-v1）

## 进度

- 已完成：AC1–AC6 全部，以及 FR-007（新旧结果不混用、加载失败时不显示旧数）。
  - 新建端到端用例 `e2e/list-count.spec.ts`（5 条，对应计划 §5.2 的 L1–L5）。先在旧代码上运行：5 条全部失败。L1 失败在“总数紧跟标题”（总数还在筛选栏）；L5 失败在“加载失败后总数为空”（旧代码仍显示 `共 1 份`）；L2–L4 的总数断言（跨页合计、组合筛选、操作后刷新）在旧代码上都已成立，只在各自的“页面只有一处总数、筛选栏不含总数”（AC6，计划 L3 写明“全程断言”，L2/L4 同样加了一次）断言处失败。
  - `public/contracts.html`：把原有的总数元素 `#count`（保留 `id`、`data-testid="contract-count"`、`aria-live="polite"`）从筛选栏移到 `.title-line` 里，紧跟 `<h1>合同列表</h1>`（放在 `h1` 外）；删掉筛选栏里的 `spacer` 和原来的 `#count`。
  - `public/style.css`：新增 `.title-line`、`.title-line h1`、`.title-count`、`.title-count:empty`。
  - `public/contracts.js`：`load()` 的错误分支在显示“加载失败，请稍后重试”之前清空总数；`render()` 不变。
  - 改后 5 条全部通过；既有 `e2e/contracts.spec.ts` 4/4 通过（RK1 回归）。
  - 截图（第 1 轮后又改了一轮：标题与总数的间距从 10px 收到 8px，和原型更接近；最终截图在改后截取）：
    - `reports/screenshots/LF-001.png`：桌面 1366×900，不加筛选，23 份示例合同，标题旁显示“共 23 份”，与原型“默认”场景逐屏对照一致（原型的橙色虚线框和场景条只属原型，不做）。
    - `reports/screenshots/LF-002.png`：手机宽 390×844，状态筛选“已过期”，标题旁显示“共 10 份”，筛选栏只有搜索框、状态和“重置”。
    - 另外看过：dev 数据库是空库时（1366 与 390 宽），标题旁显示“共 0 份”，列表显示“还没有登记任何合同”。这是 RK3 / FR-004 后半在本机的人工核对，没存图（每个检查点只留一张）。截图用的示例合同截完已用接口删掉（23 条 DELETE 都返回 204，之后 total=0）。
- 正在做：无。
- 剩余：无。
- 关键决定：按计划 §1 实现，没有偏离；`plan.md` 没有改。唯一的取值调整是 `.title-line` 的列间距：计划写 10px，按原型改成 8px（属于观感微调，不影响规则）。
- 下一步：交给测试环境准备（`functionalTests` 执行 `list-count.spec.ts`）。

## 自验证（本次会话）

| 命令 | 结果 | 用时 |
|---|---|---|
| `npm ci --no-audit --no-fund` | 通过 | 约 15 秒 |
| `npm run lint` | 通过 | 约 1 秒 |
| `npm run typecheck` | 通过 | 约 2 秒 |
| `npm run build` | 通过 | 约 2 秒 |
| `npm run test:unit` | 51/51 通过 | 约 1 秒 |
| `npm run test:integration`（dev 数据库、dev 群机器人） | 40/40 通过 | 约 8 秒 |
| `npx playwright test -c e2e/playwright.config.ts list-count.spec.ts`（本机 localhost 服务，连 dev 数据库，测试钩子令牌为会话内临时随机值） | 改前 0/5 通过（5 条都失败，原因见上）；改后 5/5 通过 | 改前约 70 秒（失败等待超时），改后约 7 秒 |
| 附带：`e2e/contracts.spec.ts` | 4/4 通过 | 约 5 秒 |

`e2e/daily.spec.ts`、`e2e/form-hints.spec.ts` 等其余既有端到端用例没有在会话中运行，由准备测试环境时的冒烟集执行。没有在测试环境上验证。

## 实现中自定的事项

- 加载失败时标题旁不显示数字（清空总数），点“重新加载”成功后再显示；首次加载完成前不显示；之后刷新期间保留上一次的数，拿到新结果再更新（计划 §1、RK5、RK6，符合原型第 1 轮）。
- 总数放在 `h1` 之外、同一行紧跟其后，标题的可访问名称仍是“合同列表”；总数保留 `aria-live="polite"`，变化时照常播报。
- 观感取值：沿用原筛选栏的 `.sub`（13px、`#86909c`、常规字重），标题与总数间距 8px；窄屏可以换行，但“共 n 份”不拆开。原型的总数是 14px，这里按规格 LF-001“与原来筛选栏里的一致”用 13px。
- 不得不偏离原型之处：原型里标出改动位置的橙色虚线框、场景条与“改前/改后”对照条只属原型，不做；原型把总数画在 `h1` 内，这里放在 `h1` 外（看上去一样）。
- 没有新的业务规则、数值或权限。

## 冒烟用例更新

无需改动。既有冒烟用例都还成立：SMK-001 只按 `data-testid="contract-count"` 读总数文字，不依赖位置，本次已在本机运行其中的 `contracts.spec.ts`（4/4 通过）；它的命令 `npx playwright test -c e2e/playwright.config.ts` 会跑 `e2e/` 下所有用例，以后会自动带上新的 `list-count.spec.ts`。SMK-002（`form-hints.spec.ts`）不受影响。如果要把本次单独登记，建议编号 SMK-003，命令 `npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts list-count.spec.ts`。
