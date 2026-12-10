# 操作步骤（可复现）

环境：`AIDH_SERVICE_WEB_URL`（https://cand-07c3a568eb66.eastus2.cloudapp.azure.com），候选提交 ff7e6cef，服务端“今天”= 2026-12-10（`/api/clock`，未冻结）。开始时库中合同数为 0。
驱动脚本（仓库外临时目录运行，副本留在 `scripts/`，不含任何机密）：Node + Playwright Chromium，未关闭 TLS 校验。

1. 造数（`scripts/seed.mjs`，经公开接口 `POST /api/contracts`，带 `confirmDuplicate: true`）：按 `seed-contracts.json` 的顺序登记 26 份合同（id 331–356，id 越大登记越晚）。其中 2026-12-20 同日 11 份，**登记顺序故意与期望顺序不同**：北京采购合同、安徽服务合同、contract B、Contract a、A合同、2号合同、-合同、Ａ合同（全角）、安徽服务合同（同名，后登记）、重庆合同、阿里合同。再经 `POST /api/contracts/341/handled` 把后登记的“安徽服务合同”标为已处理。
2. 预先推算期望次序（FR-001～FR-003、Q1 答案、A1～A4）：
   - 2026-11-01 已过期合同甲 → 2026-12-12 丙合同 →
   - 2026-12-20：-合同（符号）、2号合同（数字）、A合同(a he)、Ａ合同（全角=半角，后登记）、阿里合同(a li)、安徽服务合同 334、安徽服务合同 341（同名，先登记在前）、北京采购合同(bei)、Contract a、contract B（不区分大小写）、重庆合同(zhong，A2)
   - 2027-01-01：Beta合同、采购合同(cai)、物流合同(wu)、租赁合同(zu)
   - 2027-01-15：高、何、李 | 王、张、钟（第 20/21 行跨页）
   - 2028-06-01：后续合同二(er)、后续合同三(san)、后续合同一(yi)
3. `scripts/ui.mjs`：1440 与 390 宽度打开 `/contracts.html`，读取表格行、表头、总数，截图，点“下一页”再读第 2 页；同时记录页面拿到的 `/api/contracts` 返回（`ac1-desktop.json`、`ac1-mobile.json`）。
4. `scripts/ac4.mjs`：在界面上输入关键字（等待 1.5 s）、选择状态，遍历全部分页，与按同一期望总次序过滤出的期望结果比较（`ac4-results.json`）。
5. `scripts/seed2.mjs` 再登记 4 份 2027-01-15 未到提醒期的合同（Zeta合同、白家合同、6号合同、安家合同，id 357–360，`seed-contracts-2.json`）；`scripts/rename.mjs` 在列表点第 333 行的“修改”，把名称改为“2号采购合同”并保存，回到列表看位置（`fr006-*.png`、`fr006-rename.json`）。
6. `scripts/round2.mjs`：30 份合同时不加筛选的两页，以及“合同”+“未到提醒期”（21 份、跨 2 页）的组合；翻到第 2 页后再点“第 1 页”，确认第 1 页不变（`round2-results.json`）。
7. `scripts/ac5.mjs`：两种宽度下读取标题、总数、搜索框、状态选项、表头（含 aria-sort/title、是否可交互）、每行操作、分页、横向滚动；点表头“到期日期”“合同名称”后看次序是否改变；无结果与“重置”；接口返回字段、`sort/order` 参数、非法参数与超出页码（`ac5-results.json`）。
8. 清理：`DELETE /api/contracts/331…360` 全部 204，之后列表 `total: 0`（`cleanup.txt`）。
