# 测试报告：合同到期提醒 V1（第 9 步独立核验，第 1 轮）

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
