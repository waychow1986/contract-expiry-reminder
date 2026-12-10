# 实现报告：合同列表按到期日从近到远排序（同日按合同名称）

## 进度

- 已完成（全部验收标准 AC1～AC5）：
  - 排序键 `src/domain/name-sort-key.ts` 与单元测试 `test/unit/name-sort-key.test.ts`（FR-002、A1～A4）；依赖 `pinyin-pro@3.29.5`（精确版本，`package-lock.json` 锁定）。
  - 迁移 `migrations/002_name_sort_key.sql`；`ContractsRepo` 列表排序改为 `due_date, name_sort_key, id`，新增/修改时写排序键，新增 `backfillNameSortKeys()`；`src/server.ts` 在迁移后、监听前补算（失败每 2 秒重试，30 次后 fatal 退出）。
  - 集成测试 `test/integration/contracts-sort.test.ts` S1～S8。改动前 S2～S7 失败、S1、S8 通过；改动后 8/8 通过。
  - 端到端用例 `e2e/list-sort.spec.ts` E1～E5。在 localhost 起本次构建：5/5 通过（2.4 s）；在 localhost 起改动前的构建（提交 9c4e7a1）：E2、E3、E4 失败，E1、E5 通过，与计划 §6.3 的预期一致。
  - 观感检查点截图：`reports/screenshots/LF-001.png`（桌面 1366×900）、`LF-002.png`（手机宽 390）。页面没有改动（`public/**` 无差异），截图核对表头“到期日期 ↑”、总数、搜索、筛选、分页与行操作同改动前一致，同日 7 份合同按“2号、A、安徽、北京、Contract a、contract B、重庆”排列。
- 正在做：无。
- 剩余：无。测试环境上的端到端执行由平台准备测试环境时完成。
- 关键决定：
  - 补算循环按 `id > 上一批最后 id` 推进（计划写“直到查不到”）。原因：某行在补算时名称被改、`UPDATE` 跳过它时，原写法会反复选中该行而死循环。属非实质偏离，行为与计划一致（该行留空键，下次启动再补）。
  - 不改 `public/**`、`src/http/**`、`docs/**`、`Dockerfile`、已有测试文件（与计划 §3 一致）。
- 下一步：无（交测试环境）。

## 测试与验证

| 项目 | 命令 | 结果 | 用时 |
|---|---|---|---|
| 静态检查 + 构建 | `npm run lint`、`npm run typecheck`、`npm run build` | 通过 | 约 5 s |
| 单元测试 | `npm run test:unit` | 61/61 通过（新增 10 条） | 约 1 s |
| 集成测试 | `npm run test:integration`（dev 数据库、dev 群机器人） | 7 个文件 48/48 通过（新增 8 条） | 约 11 s |
| 端到端（本次新增） | `npx playwright test -c e2e/playwright.config.ts list-sort.spec.ts`（localhost） | 5/5 通过 | 2.4 s |

未运行：既有端到端用例（`contracts.spec.ts`、`daily.spec.ts`、`form-hints.spec.ts`、`list-count.spec.ts`）与冒烟集，按约定由平台准备测试环境时执行。

## 实现中自定的事项

- 计划 §8 已列的 D1～D4 照计划实现：无拼音的生僻汉字排在所有字母之后（D1）；带附加符号的拉丁字母去掉符号后按字母比较（D2）；ü 记作 v，在 u 与 w 之间（D3）；`name_sort_key` 可为空、旧索引保留（D4）。
- 补充：经 NFKC 后既不是汉字、数字，也不是可去掉附加符号变成 a–z 的拉丁字母（如 `æ`、`ß`、表情符号），都按“其他字符”处理，排在数字之前（同类按码点）。
- 补算按 id 游标推进，补算期间被改名的行本次跳过，下次启动再补（见“关键决定”）。
- 未偏离原型（本次无原型）。

## 冒烟用例更新

既有冒烟用例 SMK-001～SMK-003 不依赖同日次序，命令与用例不变。建议在第 12 步把 `list-sort.spec.ts` 登记为新的冒烟用例：`npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts list-sort.spec.ts`（计划 §6.5）。
