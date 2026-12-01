# 测试报告：合同到期提醒 V1（第 9 步独立核验，第 3 轮，全量）

- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 `web`，候选提交 `535fc924967bbbd4eda378ede15bc01add16f200`）
- 依据：意图第 2 版（AC1～AC11、A1～A8）、`spec.md`（FR、LF-001～LF-011、SA1～SA8）、已批准原型第 2 轮、`plan.md` §3 接口契约、§5、§6 可测性约定（项目还没有 `system-current.md`），实现报告“修复记录”与各次“实现中自定的事项”。
- 范围：`recheck.round = 3`，`basis = null`，`items = null`，`verificationScope = full`，所以全部条目都重新验。本轮候选含验收退回意见的两处修复（表单超长不再截断、群消息小标题按本条列出的条数），这两处对应 AC1/LF-008 与 AC5/AC9/LF-011，本轮重点覆盖。
- 方法：脚本在仓库外 `/tmp/vt3`（副本存于 `evidence/r3-scripts/`，只从环境变量读令牌与地址，不含机密），用 Playwright 驱动 Chromium 像用户一样操作页面；跨日、发送失败、重启按 plan §6.3 的测试钩子造（模拟日期 2243 年），自造合同名称前缀 `R3-`，测完清理。核验开始时测试环境真实日期 2026-12-02（`/api/clock`），没有任何合同，状态“待检查”。

## 待判定条目

验收标准：AC1～AC11；观感检查点：LF-001～LF-011（共 22 条）。

## 进度

- 已验：AC1～AC11、LF-001～LF-011（全部 22 条）
- 剩余：无
- 下一步：无；已提交结果信封。

## 逐条结论

### AC1 登记合同五项；任一项为空时不能保存并提示缺少哪一项 — 达标（met）

- 风险：中（核心录入）。依据：AC1、FR-001～FR-007、SA1；本轮另核对验收退回意见修复（FR-003 超长）。
- 预期：五项都填写后保存，列表中出现该合同，五项与填写的一致（文字去掉首尾空格）。任一项为空（包括只填空格）时不能保存，表单顶部列出全部缺少的项，并标红对应输入项。天数只接受 0–365 的整数。名称、对方单位超过 100 字或负责人超过 20 字时，输入框保留全部内容，不能保存，并在该项处提示上限。到期日期早于今天时给出提示，仍可保存，保存后为“已过期”。名称和对方单位都相同时提示可能重复，再点一次“保存”才保存。预览推算（今天 2026-12-02）：到期 2027-01-10、N=30 → 提醒开始 2026-12-11、未到提醒期；到期 2026-11-20、N=0 → 已过期 12 天。
- 实际（在页面上操作，1440 宽；390 宽另看一次）：
  - 五项都空着点保存：顶部显示“不能保存：缺少 合同名称、对方单位、负责人、到期日期、提前提醒天数。”，五项都有 `aria-invalid=true` 并标红（`evidence/r3-s2-form-all-missing-1440.png`、`evidence/r3-s2-form-missing-390.png`）。
  - 名称只填空格、负责人为空：提示“缺少 合同名称、负责人”，只有这两项标红（`evidence/r3-s2-form-name-owner-missing-1440.png`）。只缺到期日期或只缺天数时，都只提示缺少的那一项（`evidence/r3-s2-form-days-missing-1440.png`）。
  - 天数填 -1、366、1.5：都不能保存，提示“提前提醒天数需为 0–365 的整数”（`evidence/r3-s2-form-days-invalid-1440.png`）。
  - **超长（本轮修复）**：输入 101 字名称、101 字对方单位、21 字负责人后，输入框保留全部 101/101/21 字，三项下方立即显示红字“合同名称最多 100 字”“对方单位最多 100 字”“负责人最多 20 字”。点保存后顶部显示“不能保存：合同名称最多 100 字；对方单位最多 100 字；负责人最多 20 字。”，三项标红，合同总数仍为 0（`evidence/r3-s2-form-too-long-typed-1440.png`、`evidence/r3-s2-form-too-long-save-1440.png`、`evidence/r3-s2-form-too-long-390.png`）。边界值 100 字名称、100 字对方单位、20 字负责人、365 天可以保存（`evidence/r3-s2-list-final-1440.png`）。
  - 填“  R3-AC1 合同甲  ”（前后带空格）等五项：预览为“从 2026-12-11 起每天进入提醒清单……状态为 未到提醒期”，与推算一致。保存后跳到合同列表，提示“合同已保存”，列表行“R3-AC1 合同甲｜R3-对方A 有限公司｜王敏｜2027-01-10｜30 天｜未到提醒期”，五项一致，首尾空格已去掉（`evidence/r3-s2-form-filled-preview-1440.png`、`evidence/r3-s2-list-after-register-1440.png`）。
  - 到期 2026-11-20、天数 0：表单提示“⚠ 到期日期早于今天，保存后该合同立即为‘已过期’”，预览“已过期（已过 12 天）”，保存后列表显示“已过期（已过 12 天）”（`evidence/r3-s2-form-past-date-1440.png`、`evidence/r3-s2-list-final-1440.png`）。
  - 重复：名称和对方单位都相同时，第一次点保存出现“已有同名合同……可能重复登记。确认无误请再次点击‘保存’”，没有保存；再点一次保存后才保存（`evidence/r3-s2-form-duplicate-1440.png`）。
  - 接口：101 字名称、101 字对方单位、21 字负责人、366/-1/1.5 天、2027-02-30、全空，都返回 400 `VALIDATION_FAILED`，`fields` 标出对应项（`evidence/r3-s2-ac1-log.json` 中的“api validation”）。
  - 全过程记录：`evidence/r3-s2-ac1-log.json`；测试数据已删除。

### AC2 修改任一项后列表显示新值；删除后不再出现在合同列表和之后的提醒清单 — 达标（met）

- 风险：中。依据：AC2、FR-008、FR-012、FR-013、SA6。
- 预期：修改五项并保存后，列表和详情显示新值，详情中提醒开始日期按新值计算（2027-03-15 − 7 = 2027-03-08）。删除前要二次确认（写明名称、对方单位，说明不可恢复），点“取消”不删除；确认后列表中不再出现，打开它的详情显示“该合同已不存在”；之后各天的提醒清单中也没有它。
- 实际（页面操作，真实日期 2026-12-02）：
  - 在列表点“修改”，表单标题“修改合同”，五项带出原值；改为“R3-AC2 合同甲（改）｜R3-对方A2｜赵六｜2027-03-15｜7”后保存，提示“合同已保存”。列表行和详情都是新值，详情显示“提醒开始日期 = 到期日期 2027-03-15 − 提前 7 天 = 2027-03-08”，接口 `updatedAt` 已更新（`evidence/r3-s3-edit-form-1440.png`、`evidence/r3-s3-list-after-edit-1440.png`、`evidence/r3-s3-detail-after-edit-1440.png`）。
  - 在列表点“删除”，弹出“删除合同”确认框：“确定删除「R3-AC1 合同甲」（R3-对方A 有限公司）？删除后不再出现在合同列表和之后的提醒清单中，且不可恢复。”点“取消”后合同仍在（接口 200）；确认删除后提示“已删除”，列表变成“共 1 份”，刷新后仍不在，接口返回 404 `CONTRACT_NOT_FOUND`（`evidence/r3-s3-delete-dialog-1440.png`、`evidence/r3-s3-list-after-delete-1440.png`）。
  - 在详情页删除：同样先弹确认框，确认后回到合同列表，接口返回 404；再打开它的详情，页面显示“该合同已不存在 / 可能已被删除 / 返回合同列表”（`evidence/r3-s3-detail-delete-dialog-1440.png`、`evidence/r3-s3-deleted-detail-1440.png`）。
  - 全过程记录：`evidence/r3-s3-ac2-log.json`。
  - 删除后不进入之后的提醒清单（模拟日期，见下方场景）：R3-X（到期 2243-06-12、N=10，删除前为“快到期（还剩 2 天）”）在 D1 08:59 于详情页删除（有确认框），D1～D3 自动生成的清单和群消息都没有它。D4 前删除 B、S 等合同后，D4 清单为空（`evidence/r3-s4-log.json`、`evidence/r3-d1-api-today.json`、`evidence/r3-d1-messages.json`、`evidence/r3-d4-api-today.json`）。

### 模拟日期场景说明（AC3～AC9 共用）

按 plan §6.3 用测试钩子冻结服务端时钟：D1 = 2243-06-10（周六），D2 = 06-11，D3 = 06-12，D4 = 06-13。D1 08:59 经公开接口登记 12 份合同（名称前缀 `R3-`）。H、P 经接口标记已处理，X 在详情页删除。各合同的到期日期 / N 如下：A 06-15/5，B 06-16/5，C 06-10/3，E 06-09/0，F 05-11/10，G 06-11/0，H 06-08/1（已处理），K 06-13/5，P 05-31/0（已处理），R 07-30/1，X 06-12/10（已删除），S 06-20/30（名称和对方单位带 Markdown/HTML 特殊字符）。生成清单时不手动跑节拍：时钟设为 09:00:00 后，只轮询只读的 `GET /api/today`，等系统自己的定时检查。全过程记录见 `evidence/r3-s4-log.json`、`evidence/r3-s5-log.json`。测完已删除全部合同、模拟日期的清单与发送记录，时钟和故障开关已恢复。测试环境回到真实日期 2026-12-02，0 份合同，状态“待检查”（`evidence/r3-s5-log.json` 末尾）。

### AC3 每日固定检查时间自动生成当天清单，规则正确 — 达标（met）

- 风险：高（核心计算）。依据：AC3、A1、A3、A5、A6、FR-018～FR-020、FR-011。
- 预期（先推算）：
  - D1 08:59 不生成。09:00 后无需操作，自动生成 D1 清单：已过期 F（30 天）、E（1 天）；快到期 C（0）、K（3）、A（5，界限内：06-15 − 5 = 06-10 = 今天）、S（10）。不在清单：B（提醒开始 06-11，在界限外 1 天）、G（N=0，明天到期）、H 和 P（已处理）、R（未到提醒期）、X（已删除）。
  - D1 检查后 H 改到期 06-11、P 改 09-20、R 改 06-05，K 标记已处理。由此推算 D2 清单：已过期 F31、R6、E2、C1；快到期 G0、H0、A4、B5、S9，共 9 份（已过期 4、快到期 5）。K、P 不在。
  - D3 清单：已过期 F32、R7、E3、C2、G1、H1；快到期 A3、B4、S8，共 9 份。
  - D4 只剩未到提醒期的 P，清单为空。
- 实际：
  - D1 08:59 手动跑一次节拍后，`run=null`，状态“待检查”，统计前三项为“—”（`evidence/r3-d1-0859-1440.png`、`evidence/r3-d1-0859-390.png`）。时钟到 09:00:00 后约 10 秒，系统自动生成清单，`generatedAt 09:00:00`，成员恰为 F30、E1、C0、K3、A5、S10（`evidence/r3-d1-api-today.json`）。
  - D2、D3 自动生成的清单都与推算完全一致，`counts` 分别为 9/4/5 和 9/6/3（`evidence/r3-d2-api-today.json`、`evidence/r3-d3-api-today-failed.json`）。D4 自动生成空清单，状态 `no_reminders`（`evidence/r3-d4-api-today.json`）。
  - 提醒期内每天都进入清单：A、C、E、F、S 在 D1～D3 每天都在，天数逐日变化。
  - 清单生成后修改合同，不改变当天清单（FR-011）：D1 检查后修改 H、P、R 并标记 K，D1 清单成员不变，只有 K 的 `handledNow` 变为 true（`evidence/r3-d1-api-today-end.json`）。
- 说明：检查时间为 09:00（`/api/clock` 的 `checkTime`），与 A1 一致。A2（停机跨过 09:00、恢复后补做）没有单独造出来，因为测试钩子要在进程运行时才能设置时钟。D2～D4 是把时钟直接设到 09:00 后，由节拍补生成，效果与补做相同。

### AC4 页面显示当天清单，每条五项并标“快到期（还剩 N 天）/已过期（已过 N 天）” — 达标（met）

- 风险：中。依据：AC4、FR-021、FR-022、FR-026、A6、R13。
- 预期：D1 今日提醒页依次显示 F（已过 30 天）、E（已过 1 天）、C（还剩 0 天）、K（3）、A（5）、S（10），每条有合同名称、对方单位、负责人、到期日期和状态标签。C 次日显示“已过期（已过 1 天）”。用户输入的特殊字符按原样显示为文字。
- 实际：1440 与 390 宽度下，页面显示的行、顺序、五项信息都与预期和 `/api/today` 一致；S 的名称显示为字面文字“R3-S <b>粗</b>*星*_下_”。D2 上 C 显示“已过期（已过 1 天）”，H 显示“快到期（还剩 0 天）”。D3 的 9 行与接口一致。检查前不显示清单，只显示“待检查”；D4 显示“今天没有快到期或已过期的合同”。标记已处理后该行仍在，划线，显示“已处理”和“撤销”。两种宽度都没有横向滚动（`scrollWidth = clientWidth`）。证据：`evidence/r3-d1-sent-1440.png`、`evidence/r3-d1-sent-390.png`、`evidence/r3-d2-sent-1440.png`、`evidence/r3-d3-failed-1440.png`、`evidence/r3-d1-after-mark-1440.png`、`evidence/r3-s5-d4-no-reminders-390.png`、`evidence/r3-s4-log.json`。

### AC5 群机器人发来的提醒消息列出每份合同五项与状态，与页面当天清单一致 — 达标（met）

- 风险：高（核心流程、外部对接）。依据：AC5、A3、FR-027～FR-029、SEC-4、LF-011；证据途径按 plan §6.3 的 `GET /api/test/runs/{date}/messages`（实际发出的正文与群机器人返回码）。
- 预期：清单生成后，无需操作就发出一条消息，所列合同与页面当天清单相同；每行包含名称、对方单位、负责人、到期日期和状态；清单为空时不发。
- 实际：
  - D1 发出一条消息，`status=sent`，群机器人（平台注入的 test 实例）返回 `errcode 0`。`contractIds` = {91 A, 93 C, 94 E, 95 F, 100 K, 102 S}，与页面 6 份一致。正文写“今日共 6 份合同需要处理：已过期 2 份，快到期 4 份”，下面是“已过期（2）”“快到期（4）”两组，每行“**名称**｜对方单位｜负责人：…｜到期：…｜状态”，顺序与页面相同。消息中没有 @，也没有链接（`evidence/r3-d1-messages.json`、`evidence/r3-d1-sent-1440.png`）。
  - D2 发出一条 9 份的消息，与页面 9 份完全一致（`evidence/r3-d2-messages.json`、`evidence/r3-d2-sent-1440.png`）。
  - D4 清单为空：状态“今日无提醒，未发送群消息”，没有发出记录（`evidence/r3-s5-log.json`“D4 messages”、`evidence/r3-s5-d4-no-reminders-390.png`）。
  - 特殊字符按 plan §3.3 转义：`R3-S &lt;b&gt;粗&lt;/b&gt;\*星\*\_下\_`、`R3-&amp;amp;单位 \[链接\]`。
- 说明：test 群机器人实例没有读取消息的公开接口，本条证据是它对每条消息返回的 `errcode 0` 与实际发出的正文。群里的实际显示需要由人在测试群核对（plan RK2），见“观察”。

### AC6 标记“已处理”后，到期日期不变即不再出现在之后各天的清单和群消息 — 达标（met）

- 风险：高（状态迁移）。依据：AC6、FR-023～FR-026、R7、R8。
- 预期：在 D1 今日提醒页把 K（快到期 3 天）标记已处理，确认框说明之后不再提醒；当天清单保留该条并划线。D2、D3 的清单和消息都不应有 K（K 到期 06-13，按日期仍在提醒期内）。非法迁移：未到提醒期的合同不能标记已处理。
- 实际：
  - 在今日提醒页点“标记已处理”，弹出确认框“标记为已处理 / 确认「R3-K 合同」已处理？到期日期 2243-06-13 不变时，之后各天不再提醒……”。确认后该行划线，显示“已处理”和“撤销”，接口为 `handled`。点“撤销”（也有确认框）后恢复为“快到期（还剩 3 天）”，再次标记成功（`evidence/r3-d1-mark-dialog-1440.png`、`evidence/r3-d1-after-mark-1440.png`、`evidence/r3-d1-undo-dialog-1440.png`）。
  - D2、D3 的清单与消息都没有 K（100）（`evidence/r3-d2-api-today.json`、`evidence/r3-d2-messages.json`、`evidence/r3-d3-messages.json`）。
  - 在合同列表把 A 标记已处理后，D3 的重试消息不含 A。在详情页撤销 A 再标记，都生效（`evidence/r3-s5-detail-undo-dialog-1440.png`、`evidence/r3-s5-log.json`）。未到提醒期的 P 在列表和详情中都没有“标记已处理”；经接口强行标记返回 409 `STATUS_CHANGED`，状态不变（`evidence/r3-s5-detail-notdue-1440.png`、`evidence/r3-s5-log.json`）。

### AC7 改到期日期后（含已处理的合同）按新日期重新判定 — 达标（met）

- 风险：高（状态迁移与计算）。依据：AC7、A4、FR-009～FR-011。
- 预期：
  - 已处理的 H 改到期为 06-11（N=1）后，已处理被清除，D1 当时状态为“快到期（还剩 1 天）”，D2 为“还剩 0 天”，进入清单与消息。
  - 已处理的 P 改为 09-20 后，已处理被清除，未到提醒期，不进入清单。
  - 未到提醒期的 R 改为 06-05 后，D2 为“已过期（已过 6 天）”，进入清单。
  - 这些修改都在 D1 检查之后，不改变 D1 清单。
- 实际：在修改表单上，H、P 显示“本合同当前为‘已处理’，修改到期日期后视为新的提醒周期，‘已处理’会清除。今天 09:00 之后的修改从明天的清单起生效”。保存后：H `handled=false`、“快到期（还剩 1 天）”；P `handled=false`、“未到提醒期”；R“已过期（已过 5 天）”（`evidence/r3-d1-edit-handled-H-1440.png`、`evidence/r3-s4-log.json`）。D1 清单不变（`evidence/r3-d1-api-today-end.json`）。D2 清单和群消息有 H（还剩 0 天）、R（已过 6 天），没有 P（`evidence/r3-d2-api-today.json`、`evidence/r3-d2-messages.json`）。

### AC8 同一份合同同一天群消息中最多出现一次（重启、检查重跑、失败重试） — 达标（met）

- 风险：高（需求原文明确约束）。依据：AC8、FR-020、FR-030、D-4、D-5。
- 预期：当天已发出后，无论再次执行检查、进程重启，还是失败后重试，都不会再发出包含已发合同的消息；发送状态保持“已发送”。
- 实际：
  - D1 发送后手动再跑一次节拍：仍为 `sent`、`attemptCount 1`。随后 `POST /api/test/exit` 让进程退出，以 0.2 秒间隔探测 `/healthz`，观察到约 13.6 秒的非 200（确实重启了）。恢复后等 35 秒，再手动跑一次节拍：D1 仍只有 1 条发出记录（`evidence/r3-d1-messages-after-rerun-restart.json`、`evidence/r3-s4-log.json`“restart observed D1”）。
  - D2 发出后手动跑节拍，仍只有 1 条（`evidence/r3-d2-messages-after-tick.json`）。
  - D3：第 1 次失败（未送达，`contractIds` 为空），第 2 次重试成功。之后再让进程退出（约 22.8 秒非 200）、恢复后手动跑节拍，仍然只有 1 条失败、1 条成功，没有新消息。全天唯一一条成功消息里，每份合同只出现一次（`evidence/r3-d3-messages.json`、`evidence/r3-d3-messages-after-restart.json`）。
- 说明：“确认发送结果时数据库出错”这一子场景无法从公开入口造出（测试钩子没有数据库故障开关，可测性约定写明“直接改库：不需要”），与第 2 轮相同，只能由开发者集成测试 ⑦、⑧ 证明。这不影响本条按公开入口判定的结论。

### AC9 发送失败后当天自动重试，页面显示发送状态 — 达标（met）

- 风险：高。依据：AC9、A8、FR-031、FR-032、R10、R11、SEC-1；本轮另核对验收退回意见修复（重试消息的小标题数字）。
- 预期：
  - D3 用测试钩子把机器人设为不可达。09:00 自动检查后，状态为“发送失败，等待自动重试”，显示最近尝试 09:00:00、原因（不含地址）、下次重试 09:10、已尝试 1 次。
  - 时钟到 09:05 时不重试。
  - 失败期间在合同列表把 A 标记已处理。恢复后，09:10 起无需操作自动重试成功，只发 8 份（去掉 A）。页面显示“已发送”。重试消息的小标题为“已过期（6）”“快到期（2）”，与本条实际列出的条数一致。
- 实际：
  - 09:00 后约 10 秒状态为 `retrying`：`failureReason UNREACHABLE`，原因文字“群机器人地址暂时无法访问”，`nextRetryAt 09:10:00`，`attemptCount 1`。页面横幅红底 ❌“发送失败，等待自动重试”，写明“今日清单（9 份合同）尚未发到企业微信群。最近一次尝试 09:00:00，失败原因：群机器人地址暂时无法访问。下次自动重试：09:10……已尝试 1 次”（`evidence/r3-d3-api-today-failed.json`、`evidence/r3-d3-failed-1440.png`、`evidence/r3-d3-failed-390.png`）。
  - 时钟设到 09:05 后等 40 秒：仍为 `retrying`，只尝试过 1 次。
  - 恢复机器人、时钟设到 09:10:05 后，系统自动重试成功：`sent`、`sentCount 8`、`attemptCount 2`、`sentAt 09:10:05`。第 2 条消息返回 `errcode 0`，`contractIds` 为 8 份，不含期间已处理的 A（91）。小标题为“**已过期（6）**”下 6 行、“**快到期（2）**”下 2 行，数字与所列条数一致。汇总行仍写“今日共 9 份……快到期 3 份”，这一做法实现报告已申报。页面横幅变为绿底 ✅“09:10:05 已发送今日清单（8 份合同）”，A 行显示“已处理”（`evidence/r3-d3-api-today-recovered.json`、`evidence/r3-d3-messages.json`、`evidence/r3-d3-recovered-1440.png`、`evidence/r3-d3-recovered-390.png`）。
  - 页面收到的所有响应里，都没有群机器人的 key 和主机名，页面也没有脚本错误（`evidence/r3-s4-log.json`、`evidence/r3-s5-log.json` 中 `leaks` 为空）。

### AC10 关键字搜索与状态筛选 — 达标（met）

- 风险：中。依据：AC10、FR-014～FR-017、SA3、R13、R14。
- 预期（D3 10:00，共 23 份，其中 12 份为分页用的“R3-页 nn”）：
  - 搜索：“王敏”→ E、K、A；“物业”→ C；“r3-c”→ C（不区分大小写）；“  甲方  ”→ A（去掉首尾空格）；“_”→ 只有 S（按字面匹配）；“%”→ 0 份。
  - 状态：已处理 → K、A；快到期 → B、S；未到提醒期 → P 与 12 份分页合同；已过期 → F、R、E、C、G、H；“王敏”+已过期 → E。
  - 重置后 23 份。没有匹配时显示空状态和“清除筛选”。按到期日期升序排列，每页 20 条；在第 2 页改筛选，回到第 1 页。
- 实际：全部与预期一致。第 1 页 20 条，第 2 页 3 条；在第 2 页选“已过期”后回到第 1 页（地址里没有 page），共 6 份。接口 `status=foo` 返回 400 `INVALID_QUERY`。证据：`evidence/r3-s5-log.json`、`evidence/r3-s5-list-all-1440.png`、`evidence/r3-s5-page2-1440.png`、`evidence/r3-s5-filter-overdue-1440.png`、`evidence/r3-s5-search-1440.png`、`evidence/r3-s5-combined-1440.png`、`evidence/r3-s5-no-match-1440.png`、`evidence/r3-s5-list-all-390.png`。

### AC11 不需要登录即可登记、修改、删除和标记已处理 — 达标（met）

- 风险：中。依据：AC11、SEC-3。
- 预期：页面和接口都不要求登录，不带任何凭据就能完成全部操作。
- 实际：所有页面操作都在全新、没有 cookie 的浏览器上下文中完成（AC1 登记、AC2 修改与删除、AC6 标记与撤销），没有出现登录页。不带凭据请求各页面和接口，都返回 200，没有 `WWW-Authenticate`，也没有 `Set-Cookie`（`evidence/r3-s1-log.json`“no-login GETs”）。不带凭据的登记 POST 返回 201、DELETE 返回 204（`evidence/r3-s4-log.json`、`evidence/r3-s5-log.json`）。“仅限内网”由部署网络保证（plan RK5）；测试环境是平台公开的 HTTPS 地址，不在本条判定范围内。

### 观感检查点（对照已批准原型第 2 轮；原型截图 `evidence/proto-*.png`）

各页面在 1440 与 390 宽度下都截图查看过，都没有横向滚动（`scrollWidth = clientWidth`），没有报错或调试信息，按钮都能点到。按规格第 12 节，原型专用元素（橙色场景条、“已定 R#”、导航中的“群消息样例”）已去掉。

| 编号 | 考什么 | 结论 | 证据 |
|---|---|---|---|
| LF-001 | 顶部系统名“合同到期提醒”与导航“今日提醒”“合同列表”，当前页突出 | 达标：当前页的导航项为蓝色并带下划线（`aria-current=page`） | `evidence/r3-s1-today-empty-1440.png`、`evidence/r3-s1-contracts-empty-390.png`、`evidence/r3-s5-list-all-1440.png` |
| LF-002 | 今日提醒页标题“今日提醒清单”，带日期和星期、说明行，右侧“+ 登记合同” | 达标：“2243-06-10（周六）· 每天 09:00（北京时间）自动检查，列出快到期和已过期、且未标记已处理的合同” | `evidence/r3-d1-sent-1440.png`、`evidence/proto-index.png` |
| LF-003 | 发送状态横幅：各状态图标可区分，失败时醒目并列出四项信息 | 达标：待检查 ⏳ 灰，已发送 ✅ 绿，发送失败 ❌ 红（列出最近尝试 09:00:00、原因、下次重试 09:10、已尝试 1 次），今日无提醒 ℹ️ 蓝 | `evidence/r3-d1-0859-1440.png`、`evidence/r3-d1-sent-1440.png`、`evidence/r3-d3-failed-1440.png`、`evidence/r3-d3-failed-390.png`、`evidence/r3-s5-d4-no-reminders-390.png` |
| LF-004 | 四个统计数字；检查前前三项显示“—” | 达标 | `evidence/r3-d1-0859-1440.png`、`evidence/r3-d1-sent-1440.png` |
| LF-005 | 今日清单表格六列；两种状态标签可区分；已处理的行划线并显示“已处理”和“撤销”；显示“清单（n 份）”和生成时间 | 达标 | `evidence/r3-d1-sent-1440.png`、`evidence/r3-d1-after-mark-1440.png` |
| LF-006 | 列表筛选栏（搜索、状态下拉、重置、共 n 份），七列，到期日期标出排序方向，分页注明每页 20 条 | 达标：“到期日期 ↑”，“每页 20 条 · 第 1/2 页” | `evidence/r3-s5-list-all-1440.png`、`evidence/r3-s5-page2-1440.png`、`evidence/proto-contracts.png` |
| LF-007 | 没有匹配时显示“没有符合条件的合同”和“清除筛选”；没有合同时两页都显示“还没有登记任何合同”和“登记第一份合同”；今日清单为空时显示“今天没有快到期或已过期的合同” | 达标 | `evidence/r3-s5-no-match-1440.png`、`evidence/r3-s1-today-empty-1440.png`、`evidence/r3-s1-contracts-empty-390.png`、`evidence/r3-s5-d4-no-reminders-390.png` |
| LF-008 | 表单路径导航、必填标记、说明文字、“不能保存：缺少……”并标红、提醒预览、保存和取消按钮 | 达标：修改时标题为“修改合同”；超长时在该项处给出红字上限提示 | `evidence/r3-s2-form-all-missing-1440.png`、`evidence/r3-s2-form-missing-390.png`、`evidence/r3-s2-form-filled-preview-1440.png`、`evidence/r3-s3-edit-form-1440.png`、`evidence/r3-s2-form-too-long-save-1440.png`、`evidence/proto-contract-form.png` |
| LF-009 | 详情页以合同名称为标题，旁边是状态标签；有标记/撤销、修改、删除按钮；有五项信息和“提醒开始日期 = 到期日期 − 提前天数 = 某日”及说明 | 达标 | `evidence/r3-s5-detail-overdue-1440.png`、`evidence/r3-s5-detail-handled-1440.png`、`evidence/r3-s5-detail-notdue-1440.png`、`evidence/r3-s5-detail-duesoon-1440.png`、`evidence/r3-s5-detail-overdue-390.png`、`evidence/proto-contract-detail_id_3.png` |
| LF-010 | 标记、撤销、删除都用确认框（标题、说明、取消和确认按钮），删除按钮为警示样式 | 达标：删除按钮为红色 | `evidence/r3-d1-mark-dialog-1440.png`、`evidence/r3-d1-undo-dialog-1440.png`、`evidence/r3-s5-detail-undo-dialog-1440.png`、`evidence/r3-s3-delete-dialog-1440.png` |
| LF-011 | 群消息首行“📅 合同到期提醒 · 日期”、汇总行、“已过期（a）”“快到期（b）”小标题、每行用“｜”分隔、末行提示 | 达标（按发出的正文判定）。首发消息的小标题数字等于清单数；重试消息“快到期（2）”下面恰好列出 2 行，与 plan §3.3 修订后的写法一致 | `evidence/r3-d1-messages.json`、`evidence/r3-d2-messages.json`、`evidence/r3-d3-messages.json`、`evidence/proto-wecom-message.png` |

## 未申报的自定事项

无新增。第 1 轮列出的“输入超长时直接截断”已在本轮候选中改为按 FR-003 处理（见 AC1），不再存在。本轮看到的其他行为（输入时立即提示上限、重试时汇总行写整份清单的数字、轻提示、窄屏卡片布局等）都已在实现报告“实现中自定的事项”中列出。

## 观察（不判定）

1. 群机器人的 test 实例是平台托管的服务，没有读取消息的接口。AC5、LF-011 依据的是该实例返回的 `errcode 0` 和发出的正文。建议在验收（G4）时，按 plan RK2 由人在真实企业微信测试群核对一条消息的显示，包括转义效果（plan H2）。
2. 重试消息的汇总行“今日共 9 份……快到期 3 份”写的是整份清单的数字，下面只列出 8 份（A 已处理）。实现报告已申报这一做法，这里只作记录。
3. 表单的天数错误提示原话为“提前提醒天数需为 0–365 的整数”，规格 FR-004 写的是“请填写 0–365 的整数”，意思相同。
4. 表单顶部的“不能保存：……”提示框只在点保存时刷新：先因天数错误被拦下，改好天数并输入超长名称后，保存前顶部仍显示旧的天数提示，各输入项下方的提示是最新的；再点保存后顶部更新为正确内容（`evidence/r3-s2-form-too-long-typed-1440.png`）。规格没有要求顶部提示实时刷新，所以不判定。
5. 测试环境中两次让进程退出，平台恢复服务分别用了约 13.6 秒和 22.8 秒，期间 `/healthz` 不可用。这是平台重启容器的行为。

## 冒烟的挑选与确认

- 候选：本次端到端用例只有一条命令 `functionalTests[0]`（`npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts`），覆盖登记、每日生成、发送与不重复发送等主路径，实现报告实测约 13 秒（含 `npm ci`）。核验会话不读测试代码，挑不出单个用例的过滤条件，所以以整条命令为候选，与前两轮相同。
- 冒烟用例更新：实现报告各会话都写“无”，没有需要确认的更新，也没有要去掉的用例。

## 汇总

- 验收标准 AC1～AC11：11 条全部达标。
- 观感检查点 LF-001～LF-011：11 条全部达标。
- 验收退回意见的两处修复都已在测试环境上确认：表单超长时保留输入、不能保存，并在该项处提示上限（AC1、LF-008）；重试消息的小标题数字等于本条实际列出的条数（AC9、LF-011）。
- 未申报的自定事项：无新增。观察 5 条。测试缺口说明 1 处（AC8 中“确认结果时数据库出错”的子场景，只能由开发者集成测试证明，不影响结论）。
- 测试数据已全部清理，测试时钟与故障开关已恢复。测试环境回到真实日期 2026-12-02，0 份合同，状态“待检查”。

---

# 附：第 1、2 轮报告（原始记录）

# 测试报告：合同到期提醒 V1（第 9 步独立核验，第 2 轮重验）

- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 `web`，候选提交 `1a7b2c568cd5dfcd3f23b549ddeb464dc47f59cd`）
- 依据：意图第 2 版、`spec.md`、原型第 2 轮、`plan.md` §3、§5.2、§6、§14（含评审修复后的“节拍内中断恢复”），实现报告“修复记录”与“实现中自定的事项（评审意见修复会话追加）”。
- 方法：与第 1 轮相同，脚本放在仓库外 `/tmp/vt2`（副本存于 `evidence/r2-scripts/`，只从环境变量读令牌，不含机密），模拟日期 2242-05-10 起，自造合同名称前缀 `R2-`，测完已全部清理。

## 第 2 轮重验范围与理由

- `recheck.round = 2`，`basis = affected`，`items = null`。触发原因：AI 评审意见指出，确认发送结果时数据库出错、进程又没有重启时，“发送中”的消息会卡住，当天状态被错误地写成“无需发送”。实现报告称已修改 `attemptSend`（拿到发送锁之后先做中断恢复）、启动恢复（重算当天状态）和节拍。
- 可能受影响、本轮重验的条目：**AC3**（节拍里生成清单）、**AC4**（今日提醒页显示清单与状态）、**AC5**（发送与消息内容）、**AC6**（已处理之后各天不再提醒，跨日生成）、**AC8**（重跑、重启、重试都不重复发送）、**AC9**（失败、自动重试、发送状态显示）、**LF-003**（发送状态横幅）、**LF-011**（群消息格式）。
- 不重验（沿用第 1 轮结论）：AC1、AC2、AC7、AC10、AC11、LF-001、LF-002、LF-004～LF-010。这些条目只涉及合同的登记、修改、删除、列表、表单、详情和确认框，本次修改的发送流程和节拍不会影响它们。

## 进度

- 本轮已验：AC3、AC4、AC5、AC6、AC8、AC9、LF-003、LF-011（共 8 条，全部判完）
- 剩余：无
- 下一步：无；已提交结果信封。

## 第 2 轮逐条结论

### 第 2 轮模拟日期场景

D1 = 2242-05-10，D2 = 05-11。D1 08:59 经接口登记 6 份合同（到期日期 / N）：A 05-12/5，F 04-30/0，B 05-16/5，C 05-10/0，H 05-01/0（登记后标记已处理），K 05-13/3。推算 D1 清单：F（已过 10 天）、C（还剩 0 天）、A（还剩 2 天）、K（还剩 3 天，提醒开始 05-10 = 今天，界限内）；B 的提醒开始日期是 05-11，比今天晚 1 天，不在清单；H 已处理，也不在清单。完整操作与返回见 `evidence/r2-s1-d1-d2-log.json`。

### AC3 每日固定检查时间自动生成当天清单 — 达标（met）

- 风险：高。预期：08:59 不生成；时钟到 09:00 后无需手动操作，系统自动生成 D1 清单 {F, C, A, K}。D2 前把 A 标记为已处理，推算 D2 清单 = F（已过 11 天）、K（还剩 2 天）、B（还剩 5 天，提醒开始 = 今天，界限内）。
- 实际：08:59 时状态为 `pending_check`；09:00 后约 22 秒系统自动生成清单，`generatedAt 09:00:00`，成员与推算完全一致，`counts` 为 4/1/3（`evidence/r2-d1-api-today-failed.json`）。D2 约 18 秒后自动生成，成员为 F11、K2、B5，与推算一致（`evidence/r2-d2-api-today.json`）。另外 05-12～05-15 每天 09:00 都只生成一份清单（`evidence/r2-s2-interrupt-log.json`）。

### AC4 页面显示当天清单与“快到期/已过期”标注 — 达标（met）

- 风险：中。预期：页面依次显示 F（已过期，已过 10 天）、C（0 天）、A（2 天）、K（3 天），每行五项信息；1440 和 390 宽度都没有横向滚动。
- 实际：1440 与 390 宽度下，页面显示的行与接口一致；C 在失败期间被标记已处理后，该行划线并显示“已处理/撤销”；D2 页面显示 F11、K2、B5。`scrollWidth` 等于 `clientWidth`（`evidence/r2-d1-failed-1440.png`、`evidence/r2-d1-failed-390.png`、`evidence/r2-d1-after-restart-1440.png`、`evidence/r2-d2-sent-1440.png`、`evidence/r2-d2-sent-390.png`、`evidence/r2-s1-d1-d2-log.json`）。

### AC5 群消息列出清单中的合同且与页面一致 — 达标（met）

- 风险：高。预期：D2 发出一条消息，包含与页面清单相同的 3 份合同；每行有名称、对方单位、负责人、到期日期和状态。
- 实际：D2 消息 `status=sent`，群机器人返回 `errcode 0`，`contractIds` = {65 F, 66 B, 69 K}，与页面清单一致；正文按已过期/快到期分组，每行“名称｜对方单位｜负责人：…｜到期：…｜状态”（`evidence/r2-d2-messages.json`、`evidence/r2-d2-sent-1440.png`）。D1 重试成功的那条消息见 AC9。

### AC6 标记已处理后之后各天不再提醒 — 达标（met）

- 风险：高。预期：A 在 D1 被标记已处理，到期日期不变，D2 清单和消息里不应出现 A；C 在 D1 被标记已处理，D2 起也不应出现。
- 实际：D2 清单和消息都不含 A（64）和 C（67）（`evidence/r2-d2-api-today.json`、`evidence/r2-d2-messages.json`）；05-12～05-15 每天的消息也只含 65、66、69（`evidence/r2-s2-interrupt-log.json`）。

### AC8 同一份合同同一天最多发一次（重跑、重启、重试） — 达标（met）

- 风险：高。预期：D1 第 1 次发送失败、第 2 次重试成功之后，再手动跑一次节拍、进程重启后，D1 都不应再发出新消息；05-12～05-15 每天在发送前后让进程退出，重启后也不应重发。
- 实际：
  - D1：重试成功后手动跑节拍，状态仍为 `sent`、`attemptCount 2`；`POST /api/test/exit` 后观察到约 13 秒的非 200（确有重启），恢复后等 40 秒再手动跑节拍，D1 仍只有 1 条失败（未送达）、1 条成功的消息；页面横幅仍是“已发送……今天不会再重复发送，即使系统重启”（`evidence/r2-d1-messages-after-restart.json`、`evidence/r2-d1-after-restart-1440.png`、`evidence/r2-d1-after-restart-390.png`）。
  - 05-12～05-15：每天把时钟设到 09:00 后立即手动跑节拍，并在 40/80/120/180 毫秒后让进程退出。重启后等待并再跑节拍，每天都只有 1 条成功消息，状态 `sent`、`attemptCount 1`（`evidence/r2-s2-interrupt-log.json`、`evidence/r2-cleanup-log.json`）。
- 测试缺口说明（不影响本条结论）：评审意见所说的场景是“已占用、发送后，确认结果时数据库出错，而进程没有重启”。这个状态从公开入口造不出来：测试钩子没有数据库故障开关，可测性约定也写明“直接改库：不需要”。我尝试用 `POST /api/test/exit` 在发送进行中退出进程，但节拍从生成到发送确认一共不到 40 毫秒，4 次都在发送确认之后才退出，没有造出“发送中”的消息（`evidence/r2-s2-interrupt-log.json` 中重启后的消息都是 `sent`）。之后的重启等待逐次变长（27 → 57 → 81 → 超过 120 秒），所以停止了这项尝试。修复后的中断恢复（标为 `uncertain`、记 `wecom_send_uncertain`、重算当天状态）只有开发者集成测试 ⑦、⑧ 能证明，请人在验收时确认。

### AC9 发送失败后当天自动重试，页面显示发送状态 — 达标（met）

- 风险：高。预期：机器人地址不可达时，D1 09:00 自动检查后状态为 `retrying`，页面显示最近尝试 09:00:00、原因（不含地址）、下次重试 09:10 和“已尝试 1 次”；09:05 不重试。失败期间把 C 标记已处理；恢复后 09:10 起无需操作自动重试成功，只发 F、A、K 三份（去掉 C），`sentCount 3`、`attemptCount 2`，页面显示“已发送”。
- 实际：
  - 09:00 后约 22 秒，状态为 `retrying`，`failureReasonText`“群机器人地址暂时无法访问”，`nextRetryAt 09:10:00`，`attemptCount 1`；页面横幅红色“发送失败，等待自动重试”，列出最近一次尝试 09:00:00、失败原因、下次自动重试 09:10 和“已尝试 1 次”（`evidence/r2-d1-api-today-failed.json`、`evidence/r2-d1-failed-1440.png`、`evidence/r2-d1-failed-390.png`）。第 1 条消息 `status=failed`、`errorCode UNREACHABLE`，没有记为已发出的合同。
  - 时钟设到 09:05 后等 40 秒：仍为 `retrying`，只尝试过 1 次。
  - 恢复机器人、时钟设到 09:10:05 后约 16 秒，系统自动重试成功：`sent`、`sentCount 3`、`attemptCount 2`；第 2 条消息 `errcode 0`、`contractIds` = {64 A, 65 F, 69 K}，不含期间已处理的 C（`evidence/r2-d1-api-today-recovered.json`、`evidence/r2-d1-messages-after-retry.json`、`evidence/r2-d1-recovered-1440.png`、`evidence/r2-d1-recovered-390.png`）。
  - 页面收到的所有响应里都没有群机器人的 key 和主机名（`evidence/r2-s1-d1-d2-log.json` 中 `leaks` 为空）。
- 本轮没有出现评审意见所说的错误状态，即当天应为已发送或重试中，却显示“无需发送”。数据库出错这一子场景无法从公开入口造出，见 AC8 的测试缺口说明。

### 观感检查点（第 2 轮重验部分）

| 编号 | 考什么 | 结论 | 证据 |
|---|---|---|---|
| LF-003 | 发送状态横幅：失败时醒目并列出四项信息，已发送时为绿色 | 达标：失败时 ❌ 红底，列出最近尝试 09:00:00、原因、下次重试 09:10、已尝试 1 次；已发送时 ✅ 绿底，写明发送时间、份数和“不会重复发送”；1440 与 390 宽度都能完整读到 | `evidence/r2-d1-failed-1440.png`、`evidence/r2-d1-failed-390.png`、`evidence/r2-d1-recovered-1440.png`、`evidence/r2-d2-sent-390.png` |
| LF-011 | 群消息首行“📅 合同到期提醒 · 日期”、汇总行、分组小标题、每行用“｜”分隔、末行提示 | 达标（按发出的正文判定） | `evidence/r2-d2-messages.json`、`evidence/r2-d1-messages-after-retry.json` |

## 第 2 轮观察

1. 重试消息的汇总行和小标题仍按整份清单计数，与第 1 轮观察 2 相同：D1 重试消息写“快到期（3）”，下面只列了 2 份（C 已处理被去掉）（`evidence/r2-d1-messages-after-retry.json`）。实现报告已申报这一做法，这里只作记录。
2. 测试环境中连续让进程退出后，平台重启容器的等待逐次变长（第 1 轮约 11 秒；本轮依次约 13、27、57、81 秒，最后一次超过 120 秒），期间 `/healthz` 返回 503（`evidence/r2-s2-interrupt-log.json`）。这看起来是平台对频繁退出的容器做了重启退避，不是产品行为，只作记录。

## 第 2 轮未申报的自定事项

无新增。第 1 轮列出的“输入超长时直接截断”不在本轮重验范围内，沿用第 1 轮结论。

## 第 2 轮冒烟

- 候选与第 1 轮相同：`functionalTests[0]`（`npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts`）。实现报告写明本次修复没有改端到端用例。
- 冒烟用例更新：实现报告写“无”，没有需要确认的更新，也没有要去掉的用例。

## 第 2 轮汇总

- 本轮重验 8 条（AC3、AC4、AC5、AC6、AC8、AC9、LF-003、LF-011），全部达标。
- 测试缺口 1 处：确认发送结果时数据库出错的子场景，无法从公开入口造出（见 AC8），只能靠开发者集成测试 ⑦、⑧ 证明，请人确认。
- 测试数据、模拟日期的清单与发送记录都已清理，时钟和故障开关已恢复（`evidence/r2-cleanup-log.json`）。

---

# 附：第 1 轮报告（沿用的结论与原始记录）


- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 `web`，候选提交 `606d73ef377a5b107888ea420ba4c3e3cdf30ae3`）
- 依据：意图第 2 版（AC1～AC11、假设 A1～A8）、`spec.md`（FR、LF-001～LF-011、SA1～SA8）、已批准原型第 2 轮、`plan.md` §3 接口契约与 §6 可测性约定（项目还没有 `system-current.md`）。
- 范围：`recheck.round = 1`，`verificationScope = full`，全部条目都验。
- 方法：在仓库外 `/tmp/vt` 写临时 Playwright（Chromium）脚本，像用户一样操作页面；跨日、发送失败、重启等状态按 plan §6.3 用测试钩子（令牌取自 `AIDH_SECRET_TEST_HOOKS_TOKEN`）冻结模拟日期（2240 年以后），只对本次自造的合同（名称前缀 `VT-`）断言，测完删除。
- 真实“今天”：核验开始时服务端 `/api/clock` 为 2026-12-02 01:46（北京时间），测试环境中没有任何合同。

## 待判定条目

验收标准：AC1～AC11；观感检查点：LF-001～LF-011（共 22 条）。

## 进度

- 已验：AC1～AC11、LF-001～LF-011（全部 22 条）
- 剩余：无
- 下一步：无；已提交结果信封。

## 逐条结论

### AC1 登记合同五项；任一项为空时不能保存并提示缺少哪一项 — 达标（met）

- 风险：中（核心录入）。依据：AC1、FR-001～FR-007、SA1。
- 预期：五项都填后保存，列表出现该合同且五项一致（文字去首尾空格）；任一项为空（含只填空格）不能保存，表单顶部列出全部缺少项并标红对应输入项；天数只接受 0–365 整数；早于今天的日期给出提示仍可保存且为“已过期”；名称+对方单位都相同时提示可能重复、再点保存才保存。预览：到期 2027-01-10、N=30 → 提醒开始 2026-12-11；到期 2026-11-20、今天 2026-12-02 → 已过期 12 天。
- 实际（页面操作，1440 宽）：
  - 五项全空保存 → 顶部“不能保存：缺少 合同名称、对方单位、负责人、到期日期、提前提醒天数。”，五项 `aria-invalid=true` 且标红（`evidence/s2-form-all-missing-1440.png`）。
  - 名称只填空格、负责人为空 → “缺少 合同名称、负责人”，只这两项标红（`evidence/s2-form-name-owner-missing-1440.png`）；单独缺到期日期、单独缺天数时分别只提示该项（`evidence/s2-form-days-missing-1440.png`）。
  - 天数 -1、366、1.5 → 不能保存，提示“提前提醒天数需为 0–365 的整数”（`evidence/s2-form-days-invalid-1440.png`）；接口同样拒绝 101 字名称、21 字负责人、366/-1/1.5 天、2027-02-30（`evidence/s2-ac1-api-validation.txt`）。
  - 名称前后带空格的“  VT-AC1 合同甲  ”保存后跳到合同列表、轻提示“合同已保存”，列表一行：VT-AC1 合同甲｜VT-对方A 有限公司｜王敏｜2027-01-10｜30 天｜未到提醒期，五项一致（`evidence/s2-list-after-register-1440.png`）；预览“从 2026-12-11 起每天进入提醒清单”与推算一致（`evidence/s2-form-filled-preview-1440.png`）。
  - 到期 2026-11-20、天数 0：表单提示“到期日期早于今天，保存后该合同立即为‘已过期’”，预览“已过期（已过 12 天）”，保存后列表为“已过期（已过 12 天）”（`evidence/s2-form-past-date-1440.png`、`evidence/s2-list-final-1440.png`）。
  - 边界：100 字名称、20 字负责人、天数 365 可以保存。
  - 重复：同名同对方单位第一次保存出现“……可能重复登记。确认无误请再次点击‘保存’”，未保存；再点保存后保存（`evidence/s2-form-duplicate-1440.png`、`evidence/s2-list-final-1440.png`，共 4 份）。
  - 全过程记录：`evidence/s2-ac1-log.json`。
- 观察（不影响本条结论）：名称/负责人输入框带 `maxlength`，输入或粘贴超过 100/20 字时被直接截断、不出现 FR-003 的“在该项处提示上限”；截断后的内容可直接保存（`evidence/s2-too-long-truncated-saved-1440.png`，该测试数据已删除）。接口对超长输入按 FR-003 拒绝。天数错误的提示原话与 FR-004 的“请填写 0–365 的整数”略有不同。

### AC2 修改任一项后列表显示新值；删除后不再出现在合同列表和之后的提醒清单 — 达标（met）

- 风险：中。依据：AC2、FR-008、FR-012、FR-013、SA6。
- 预期：修改五项保存后，列表与详情显示新值；删除需二次确认（写明名称与对方单位、不可恢复），取消不删；确认后列表不再出现，打开该合同提示“该合同已不存在”；之后各天的提醒清单不含它。
- 实际（页面操作）：
  - 列表“修改”打开表单，五项带出原值；改为“VT-AC2 合同甲（改）｜VT-对方A2｜赵六｜2027-03-15｜7”保存，列表行与详情均为新值，详情“提醒开始日期 = 2027-03-15 − 7 天 = 2027-03-08”（`evidence/s3-edit-form-1440.png`、`evidence/s3-list-after-edit-1440.png`、`evidence/s3-detail-after-edit-1440.png`）。
  - 列表“删除”弹出“删除合同”确认框（写明「VT-AC1 合同甲」（VT-对方A 有限公司）与不可恢复），取消后仍在；确认后行消失、“共 3 份”，刷新后仍不在，接口 404 `CONTRACT_NOT_FOUND`；详情页删除同样有确认框并回到列表；打开已删合同详情显示“该合同已不存在”（`evidence/s3-delete-dialog-1440.png`、`evidence/s3-list-after-delete-1440.png`、`evidence/s3-detail-delete-dialog-1440.png`、`evidence/s3-deleted-detail-1440.png`、`evidence/s3-ac2-log.json`）。
  - 删除后不进入之后的提醒清单（模拟日期，见 AC3 的场景）：VT-X（2241-03-06 到期、N=10，删除前为“快到期（还剩 2 天）”）在 D1 08:59 于详情页删除（确认框），D1 09:00 自动生成的当天清单与群消息都不含它（`evidence/s4-d1-log.json`、`evidence/s4-d1-api-today.json`、`evidence/s4-d1-messages.json`）。
- **结论：达标（met）**。

### 模拟日期场景说明（AC3～AC9 共用）

测试钩子冻结服务端时钟：D1 = 2241-03-04（周四）、D2 = 03-05、D3 = 03-06、D4 = 03-07。D1 08:59 经公开接口登记 11 份合同（名称前缀 `VT-`），H、P 经接口标记已处理，X 在页面上删除。各合同（到期日期 / N）：A 03-09/5，B 03-10/5，C 03-04/3，E 03-03/0，F 02-02/10，G 03-05/0，H 03-02/1（已处理），K 03-07/5，P 02-22/0（已处理），R 04-23/1，X 03-06/10（删除）。生成清单不使用手动节拍：把时钟设为 09:00:00 后只轮询 `GET /api/today`（只读）等系统自己的定时检查。全部测试数据、模拟日期的清单与发送记录、时钟、故障开关测完已清理/恢复（`evidence/s9-d4-and-cleanup-log.json`）。

### AC3 每日固定检查时间自动生成当天清单，规则正确 — 达标（met）

- 风险：高（核心计算）。依据：AC3、A1、A5、A6、FR-018～FR-020、FR-011。
- 预期（先推算）：D1 08:59 不生成；09:00 后无需操作自动生成。D1 清单 = 已过期 F（30 天）、E（1 天），快到期 C（0）、K（3）、A（5，界限内：03-09−5=03-04=今天）；不在清单：B（提醒开始 03-05，界限外 1 天）、G（N=0、明天到期）、H/P（已处理）、R（未到提醒期）、X（已删）。D2（检查前 H 改到期 03-05、P 改 06-12、R 改 02-27，K 已处理）：已过期 F31、R6、E2、C1，快到期 G0、H0、A4、B5，共 8；K、P 不在。D3：已过期 F32、R7、E3、C2、G1、H1，快到期 A3、B4，共 8。
- 实际：
  - D1 08:59 执行节拍后 `run=null`、发送状态“待检查”（`evidence/s4-d1-0859-pending-1440.png`）；时钟到 09:00:00 后约 24 秒系统自动生成，`generatedAt 09:00:00`，清单恰为 F30、E1、C0、K3、A5（`evidence/s4-d1-api-today.json`、`evidence/s4-d1-log.json`）。
  - D2 自动生成（约 15 秒），恰为 F31、R6、E2、C1、G0、H0、A4、B5（`evidence/s6-d2-api-today.json`）。D3 自动生成，恰为预期 8 份（`evidence/s7-d3-api-today-failed.json`）。D4 只剩未到提醒期的合同时清单为空（`evidence/s9-d4-and-cleanup-log.json`）。
  - 同一合同在提醒期内每天都在清单中：A、F、E 在 D1～D3 每天都出现，天数逐日变化。
  - 清单生成后的修改不改变当天清单（FR-011）：D1 检查后修改 H、P、R 与标记 K，D1 清单成员不变，只 K 的 `handledNow` 变为 true（`evidence/s5-d1-log.json`）。
- 说明：检查时间 09:00 与 A1 一致（`/api/clock` 的 `checkTime`）。“系统未运行时恢复后补做”（A2）没有单独造“停机跨过 09:00”；D2、D3、D4 是把时钟直接设到 09:00 后由启动后的节拍生成，行为与补做相同。

### AC4 页面显示当天清单，每条五项信息并标“快到期（还剩 N 天）/已过期（已过 N 天）” — 达标（met）

- 风险：中。依据：AC4、FR-021、FR-022、FR-026、A6、R13。
- 预期：今日提醒页显示 D1 清单 5 条，每条合同名称、对方单位、负责人、到期日期、状态标签；排序：已过期天数多的在前，快到期剩余少的在前；到期当天为“还剩 0 天”，次日起“已过 1 天”。
- 实际：D1 页面依次 F（已过 30 天）、E（已过 1 天）、C（还剩 0 天）、K（还剩 3 天）、A（还剩 5 天），五项与登记一致；C 次日（D2）显示“已过期（已过 1 天）”；D2/D3 的页面与 `/api/today` 一致（`evidence/s4-d1-today-sent-1440.png`、`evidence/s4-d1-today-sent-390.png`、`evidence/s6-d2-today-1440.png`、`evidence/s7-d3-failed-1440.png`）。检查前显示“待检查”说明不显示清单（`evidence/s1-today-empty-1440.png`），清单为空显示“今天没有快到期或已过期的合同”（`evidence/s9-d4-no-reminders-1440.png`）。标记已处理后该条保留、划线、显示“已处理”与“撤销”（`evidence/s5-d1-after-mark-1440.png`）。1440 与 390 宽均无横向滚动。

### AC5 群机器人发来的提醒消息列出每份合同五项与状态，与页面当天清单一致 — 达标（met）

- 风险：高（核心流程、外部对接）。依据：AC5、A3、FR-027～FR-029、SEC-4、LF-011；证据途径按 plan §6.3 的 `GET /api/test/runs/{date}/messages`（发出的正文与群机器人返回码）与 RK2。
- 预期：清单生成后无需操作发出一条 Markdown 消息，列出与页面当天清单相同的合同，每行名称、对方单位、负责人、到期日期、状态；清单为空不发。
- 实际：
  - D1：一条消息，`status=sent`、群机器人返回 `errcode 0`，`contractIds` = {22,24,25,26,29}，与页面清单 5 份相同；正文“今日共 5 份合同需要处理：已过期 2 份，快到期 3 份”，按已过期/快到期分组，每行“名称｜对方单位｜负责人：…｜到期：…｜状态”，顺序与页面相同，无 @、无链接（`evidence/s4-d1-messages.json`、`evidence/s4-d1-today-sent-1440.png`）。
  - D2：一条消息 8 份，与页面 8 份完全一致（`evidence/s6-d2-messages.json`、`evidence/s6-d2-today-1440.png`）。
  - D4 清单为空：发送状态“今日无提醒，未发送群消息”，没有任何发出记录（`evidence/s9-d4-and-cleanup-log.json`）。
- 说明：群机器人地址是平台注入的 test 依赖实例（`AIDH_DEP_WECOM_ROBOT_HOST` 为平台托管的 `wecom-test…azurecontainerapps.io`，类型 `wecom-group-robot-webhook`），它没有可读取消息的公开接口；本条证据是该实例对每条消息返回 `errcode 0` 与实际发出的正文。消息在企业微信群里的实际显示须由人在测试群核对（plan RK2），见“观察”。

### AC6 标记“已处理”后到期日期不变即不再出现在之后各天的清单和群消息 — 达标（met）

- 风险：高（状态迁移）。依据：AC6、FR-023～FR-026、R7、R8。
- 预期：K（快到期 3 天）在 D1 今日提醒页标记已处理：确认框说明之后不再提醒；当天清单保留该条并划线；D2、D3 的清单和群消息都不含 K。非法迁移：未到提醒期的合同没有“标记已处理”入口。
- 实际：
  - 今日提醒页点“标记已处理” → 确认框“标记为已处理 / 到期日期 2241-03-07 不变时，之后各天不再提醒……”→ 确认后行划线、标签“已处理”、操作变“撤销”，接口状态 `handled`；撤销（有确认框）后恢复“快到期（还剩 3 天）”，再次标记成功（`evidence/s5-d1-mark-dialog-1440.png`、`evidence/s5-d1-after-mark-1440.png`、`evidence/s5-d1-undo-dialog-1440.png`、`evidence/s5-d1-log.json`）。
  - D2 清单与消息不含 K（K 的到期日 03-07 仍处于提醒期）；D3 同样不含（`evidence/s6-d2-api-today.json`、`evidence/s6-d2-messages.json`、`evidence/s7-d3-messages.json`）。
  - 合同列表与详情也可标记/撤销：D3 在合同列表把 A 标记已处理，详情页撤销后再标记 K 都生效（`evidence/s7-d3-log.json`、`evidence/s8-ac10-log.json`）；未到提醒期的 P 在列表与详情中没有“标记已处理”（`evidence/s8-list-all-1440.png`、`evidence/s8-detail-notdue-1440.png`）。

### AC7 改到期日期后（含已处理的合同）按新日期重新判定 — 达标（met）

- 风险：高（状态迁移与计算）。依据：AC7、A4、FR-009～FR-011。
- 预期：已处理的 H 改到期为 03-05（N=1）→ 已处理清除，D2 为“快到期（还剩 0 天）”进入清单与消息；已处理的 P 改为 06-12 → 已处理清除，未到提醒期，不进入；未到提醒期的 R 改为 02-27 → D2 为“已过期（已过 6 天）”进入；D1 检查后修改，不改变 D1 清单。
- 实际：在修改表单上（H、P 显示“本合同当前为‘已处理’，修改到期日期后视为新的提醒周期，‘已处理’会清除”），保存后 H `handled=false`、快到期，P `handled=false`、未到提醒期，R 已过期 5 天（`evidence/s5-d1-edit-handled-H-1440.png`、`evidence/s5-d1-log.json`）；D1 清单不变；D2 清单与群消息含 H（还剩 0 天）、R（已过 6 天），不含 P（`evidence/s6-d2-api-today.json`、`evidence/s6-d2-messages.json`）。

### AC8 同一份合同同一天群消息中最多出现一次（重启、检查重跑、失败重试） — 达标（met）

- 风险：高（需求原文明确约束）。依据：AC8、FR-020、FR-030、D-4、D-5。
- 预期：当天发出后再次执行检查、进程重启、失败后重试，都不会再次发出包含已发合同的消息；发送状态保持“已发送”。
- 实际：
  - D1：发送后手动再执行一次节拍 → 仍 `sent`、`attemptCount 1`；`POST /api/test/exit` 让进程退出，服务恢复后等待启动节拍与一次定时节拍、再手动执行一次节拍 → 当天发出记录仍只有 1 条；页面横幅仍“已发送……今天不会再重复发送，即使系统重启”（`evidence/s5-d1-ac8-messages-after-rerun-restart.json`、`evidence/s5-d1-after-restart-1440.png`）。
  - D2：重启时以 0.2 秒间隔探测 `/healthz`，观察到约 11 秒的 503（确有重启），恢复后仍只有 1 条发出记录（`evidence/s6-d2-log.json`、`evidence/s6-d2-messages-after-restart.json`）。
  - D3：第 1 次失败（未送达）、第 2 次重试成功后，再执行节拍不再发送；全天唯一一条成功消息中每份合同只出现一次（`evidence/s7-d3-messages.json`）。

### AC9 发送失败后当天自动重试，页面显示发送状态 — 达标（met）

- 风险：高。依据：AC9、A8、FR-031、FR-032、R10、R11、SEC-1。
- 预期：D3 机器人不可达 → 状态“发送失败，等待自动重试”，显示最近尝试 09:00:00、原因（不含地址）、下次重试 09:10、已尝试 1 次；09:05 不重试；恢复后 09:10 起无需操作重试成功；重试时去掉期间已处理的 A，发出 7 份；页面显示“已发送”。
- 实际：
  - 用测试钩子造“地址暂时不可用”，D3 09:00 自动检查后 `retrying`，`failureReasonText`“群机器人地址暂时无法访问”，`nextRetryAt 09:10:00`，`attemptCount 1`；横幅红色“发送失败，等待自动重试”并列出上述信息（`evidence/s7-d3-api-today-failed.json`、`evidence/s7-d3-failed-1440.png`、`evidence/s7-d3-failed-390.png`）。
  - 时钟 09:05 等待 40 秒：仍 `retrying`、只尝试 1 次。
  - 期间在合同列表把 A 标记已处理；恢复机器人、时钟到 09:10:05 后约 15 秒系统自动重试成功：`sent`、`sentCount 7`、`attemptCount 2`；第 2 次发出的消息不含 A（`evidence/s7-d3-api-today-recovered.json`、`evidence/s7-d3-recovered-1440.png`、`evidence/s7-d3-messages.json`）。
  - 页面、页面拿到的所有响应中都没有群机器人 key 与主机名（`evidence/s7-d3-log.json` 的 leak check 全为 false）。

### AC10 关键字搜索与状态筛选 — 达标（met）

- 风险：中。依据：AC10、FR-014～FR-017、SA3、R13、R14。
- 预期（D3 时 10 份）：“王敏”→ E、K、A；“物业”→ C；“边界”→ A、B；“vt-c”→ C（不区分大小写）；“  甲方  ”→ A；已处理 → K、A；快到期 → B；未到提醒期 → P；已过期 → F、R、E、C、G、H；“王敏”+已过期 → E；重置 → 10；无匹配 → 空状态；按到期日期升序、每页 20 条，换筛选回到第 1 页。
- 实际：全部与预期一致；23 份时第 1 页 20 条、第 2 页 3 条，在第 2 页改筛选回到第 1 页（`evidence/s8-ac10-log.json`、`evidence/s8-search-1440.png`、`evidence/s8-filter-overdue-1440.png`、`evidence/s8-combined-1440.png`、`evidence/s8-no-match-1440.png`、`evidence/s8-page2-1440.png`）。

### AC11 不需要登录即可登记、修改、删除和标记已处理 — 达标（met）

- 风险：中。依据：AC11、SEC-3。
- 预期：页面与接口不要求登录，无凭据即可完成全部操作。
- 实际：所有页面操作都在全新、无 cookie 的浏览器上下文中完成（AC1、AC2、AC6、AC7 的证据），没有出现登录页；无凭据请求页面与接口均 200、无 `WWW-Authenticate`，无凭据 POST 登记 201、DELETE 204（`evidence/s10-ac11-no-login.txt`）。“仅限内网”由部署网络保证（plan RK5），测试环境为平台公开的 HTTPS 地址，不在本条判定。

### 观感检查点（对照已批准原型第 2 轮；原型截图 `evidence/proto-*.png`）

各页面在 1440 与 390 宽都截图查看，均无横向滚动（`scrollWidth = clientWidth`），无报错或调试信息，按钮可点；原型专用元素（橙色场景条、“已定 R#”、导航“群消息样例”）按规格第 12 节去掉。

| 编号 | 考什么 | 结论 | 证据 |
|---|---|---|---|
| LF-001 | 顶部系统名“合同到期提醒”与导航“今日提醒”“合同列表”，当前页突出 | 达标 | `evidence/s1-today-empty-1440.png`、`evidence/s8-list-all-1440.png`、`evidence/s1-today-empty-390.png` |
| LF-002 | 今日提醒页标题“今日提醒清单”+日期星期、说明行、右侧“+ 登记合同” | 达标 | `evidence/s4-d1-today-sent-1440.png`、`evidence/proto-index.png` |
| LF-003 | 发送状态横幅各状态图标可区分、失败醒目并列出四项信息 | 达标：待检查 ⏳ 灰、已发送 ✅ 绿、失败 ❌ 红（最近尝试、原因、下次重试、已尝试次数）、今日无提醒 ℹ️ 蓝 | `evidence/s1-today-empty-1440.png`、`evidence/s4-d1-today-sent-1440.png`、`evidence/s7-d3-failed-1440.png`、`evidence/s9-d4-no-reminders-1440.png` |
| LF-004 | 四个统计数字，检查前前三项“—” | 达标 | `evidence/s1-today-empty-1440.png`、`evidence/s4-d1-today-sent-1440.png` |
| LF-005 | 今日清单表格六列、两种状态标签可区分、已处理划线+“已处理”+“撤销”、“清单（n 份）”与生成时间 | 达标 | `evidence/s4-d1-today-sent-1440.png`、`evidence/s5-d1-after-mark-1440.png` |
| LF-006 | 列表筛选栏（搜索、状态下拉、重置、共 n 份）、七列、到期日期标排序方向、分页注明每页 20 条 | 达标 | `evidence/s8-list-all-1440.png`、`evidence/s8-page2-1440.png`、`evidence/proto-contracts.png` |
| LF-007 | 无结果“没有符合条件的合同”+“清除筛选”；无合同“还没有登记任何合同”+“登记第一份合同”（两页）；今日清单为空“今天没有快到期或已过期的合同” | 达标 | `evidence/s8-no-match-1440.png`、`evidence/s1-today-empty-1440.png`、`evidence/s1-contracts-empty-390.png`、`evidence/s9-d4-no-reminders-1440.png` |
| LF-008 | 表单路径导航、必填标记、说明文字、“不能保存：缺少……”+标红、提醒预览、保存/取消 | 达标（修改时标题“修改合同”） | `evidence/s2-form-all-missing-1440.png`、`evidence/s8-form-missing-390.png`、`evidence/s2-form-filled-preview-1440.png`、`evidence/s8-form-edit-handled-1440.png` |
| LF-009 | 详情标题=名称+状态标签、标记/撤销/修改/删除按钮、五项信息、“提醒开始日期 = 到期日期 − 提前天数 = 某日”及说明 | 达标 | `evidence/s8-detail-overdue-1440.png`、`evidence/s8-detail-handled-1440.png`、`evidence/s8-detail-notdue-1440.png`、`evidence/s8-detail-overdue-390.png`、`evidence/proto-contract-detail_id_3.png` |
| LF-010 | 标记、撤销、删除都用确认框（标题、说明、取消+确认），删除按钮警示样式 | 达标 | `evidence/s5-d1-mark-dialog-1440.png`、`evidence/s5-d1-undo-dialog-1440.png`、`evidence/s3-delete-dialog-1440.png` |
| LF-011 | 群消息首行“📅 合同到期提醒 · 日期”、汇总行、“已过期（a）”“快到期（b）”小标题、每行“｜”分隔、末行提示 | 达标（按发出的正文判定；群内实际显示见观察） | `evidence/s4-d1-messages.json`、`evidence/s6-d2-messages.json`、`evidence/proto-wecom-message.png` |

## 未申报的自定事项

1. **输入超长时直接截断**：登记/修改表单的“合同名称”“对方单位”“负责人”输入框限制最大长度，输入或粘贴超过 100/20 字的内容时被静默截断，不出现 FR-003 所写的“超出时不能保存并在该项处提示上限”，截断后的内容可以直接保存。实现报告“实现中自定的事项”未列出。证据：`evidence/s2-too-long-truncated-saved-1440.png`、`evidence/s2-ac1-log.json`（`maxlength: "100"`，输入 101 字后值长度 100）。接口层面对超长仍按 FR-003 拒绝（`evidence/s2-ac1-api-validation.txt`）。交产品负责人决定是否接受。

## 观察（不判定）

1. 群机器人的 test 实例是平台托管的服务（`wecom-test…azurecontainerapps.io`），不是 `qyapi.weixin.qq.com`，也没有读取消息的接口；AC5、LF-011 依据的是该实例返回的 `errcode 0` 与发出正文。建议验收（G4）时按 plan RK2 由人在真实企业微信测试群核对一条消息的显示（含转义效果，plan H2）。
2. 重试时只发出未发过的合同，但汇总行与分组小标题仍写整份清单的数字：D3 重试消息“快到期（2）”下只列出 1 份（A 已处理被去掉）（`evidence/s7-d3-messages.json`）。实现报告已申报“汇总行写当天整份清单的数字”，小标题的数字与所列条数不同可能让群成员困惑。
3. 天数错误的提示原话为“提前提醒天数需为 0–365 的整数”，规格 FR-004 写“请填写 0–365 的整数”，意思相同。
4. 用户文字按原样显示：名称“VT-<b>粗体</b>*星号*”、对方单位“VT-&amp;单位”在详情页原样显示为文字（`evidence/s9-special-chars-detail-1440.png`）。

## 冒烟的挑选与确认

- 候选：本次端到端用例只有一条命令 `functionalTests[0]`（`npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts`），覆盖登记、每日生成、发送与不重复发送等主路径，实现报告实测约 13 秒（含 `npm ci`），选为冒烟候选。核验会话不读测试代码，无法挑出单个用例的过滤条件，所以以整条命令为候选。
- 冒烟用例更新：实现报告写“无（新项目）”，无需确认；无去掉的用例。

## 汇总

- 验收标准 AC1～AC11：11 条全部达标。
- 观感检查点 LF-001～LF-011：11 条全部达标。
- 未申报的自定事项 1 项（输入超长截断），观察 4 条。
- 测试数据已全部清理，测试时钟与故障开关已恢复，测试环境回到真实日期、0 份合同、“待检查”。
