# 台账精简、地图联动与参考地点扩容 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按已确认的第二轮设计精简权益明细表、把月份×距离表改成 12 个独立月份、让详情直达地图、扩充并统一免费/付费参考地点、补齐开放时间、增强地图本月强调。

**Architecture:** 零构建静态站。先扩展 `assets/data.js` / `assets/coords.js` 并守住 `tests/dataset.test.js`、`tests/core.test.js`；再依次改权益台账、地图、详情三个页面区域与对应 `tests/e2e.mjs` 块；最后统一称谓、缓存、文档、字体与截图。数据与统计口径不变。

**Tech Stack:** 原生 HTML / CSS / 经典脚本；Node.js 运行 dataset/core 测试与 Playwright 驱动的 e2e。

**Spec:** `docs/superpowers/specs/2026-12-20-ledger-map-reference-hours.md`

## Global Constraints

- 零构建、无框架、无新运行时依赖、无新网络请求；不改 `assets/map-config.js`；禁止 `git add -A`、`git add -f assets/map-config.js`；只按路径暂存。
- 不改 100 项年卡权益的目录、价格、次数、规则与 `bestMonths`；总账 / 回本 / 待用免费价值 / 自动推荐 / 行程金额只统计 100 项年卡权益；免费与付费参考地点只记到访足迹。
- `localStorage['guanzhong-roam-v1']`、`schemaVersion: 1`、`catalogVersion: 2027.3` 不变；UI 状态只存内存；不新增持久化字段。
- 编号：年卡 `1–100`、免费 `201–224`、付费 `301–318`；保留现有 `201–212` / `301–312` 的 ID 含义；`legacyIdMap` 不变；不复用旧编号。
- 全部 142 项必须有 `openTime`、`closeTime`、`hoursNote`；前两者同时为合法 `HH:MM` / `24:00` 且 `openTime < closeTime`，或同时为 `null`；`hoursNote` 非空；不编造时间，场次 / 无法确认的用双 `null` + 说明。
- 参考类地点统一称「免费开放地点」「付费参考地点」；年卡权益仍可称景点/权益。界面只显示月份与「本月」，不出现「季节 / 当季 / 春秋」。
- 所有动态文本进入 HTML 前经 `esc()` / `Core.escapeHTML`；损坏或非法导入不得覆盖现有状态。
- 保留现有 DOM ID、`data-action`、`aria-*`、折叠状态、焦点回焦、`prefers-reduced-motion`、`:focus-visible`、`file://` 回退行为。
- 不主动推送；每个任务先让新增/修改的测试失败，再实现，再复跑通过后本地提交。

## Review Focus（最易遗漏的 5 个风险与测试归属）

| 风险 | 必须保住的输入 / 失败点 | 回归归属 |
| --- | --- | --- |
| 1. 320px 窄屏长内容 | 新地点长名称、5 项概况、`hoursNote` 长句、5 项明细卡片、12 行矩阵、地图本月角标与地点卡均不横向溢出 | Task 2：390/320 台账与矩阵块；Task 3：320 地图与地点卡；Task 4：320 详情 5 项概况 |
| 2. 新 ID / 老记录兼容 | 142 个 ID 唯一；老 `201` / `301` 到访记录仍指向原地点；未知 ID 导入被拒；统计仍只算 100 项年卡 | Task 1：dataset/core 全量；Task 4/5：导入导出与统计 e2e |
| 3. 开放时间空值 / 长说明 | 双 `null` 显示「以官方公告为准」+ `hoursNote`；不渲染 `null–null`；DOM 转义 | Task 1：hours schema 校验；Task 3：地点卡正常/空值；Task 4：详情正常/空值 |
| 4. 详情跳地图的边界 | 目标被筛选隐藏时重置筛选；可见时保留筛选；地图异步就绪后消费待聚焦 ID；已挂载地图往返不重复初始化；加载失败不报错 | Task 4：跳转 e2e 三组场景与既有回退上下文 |
| 5. 12 月矩阵语义 | 同一地点可出现在多个适宜月份行；当前月置顶且只有当前行 / 当前行 chip 高亮；空月份仍保留；列头计数去重；筛选/空态/sticky 联动 | Task 2：矩阵排序、重复出现、当前月、空结果、sticky、320 块 |

## 文件结构

- `assets/data.js`：100 项年卡权益补开放时间；保留并复核现有 24 项参考地点，新增 `213–224` / `313–318`；参考地点归类调整；`meta.checkedAt` 改为 `2026-12-20`。
- `assets/coords.js`：追加 18 项参考坐标（`precision: "approx"`），更新头注释。
- `assets/app.js`：`CATEGORIES`；台账 6 列与移动卡片；12 月矩阵；权益页称谓；`spotHoursText`；地图图钉 / 本月强调 / 地点卡开放时间 / 地图称谓；详情第 5 项与「在地图上看」跳转；其余页面称谓与计数。
- `assets/styles.css`：就地修改台账 / 矩阵 / 详情 / 地图分段与响应式，不向文件末尾追加覆盖块。
- `tests/dataset.test.js`、`tests/core.test.js`、`tests/e2e.mjs`：数据、行为、响应式与称谓测试。
- `sw.js`：`CACHE_NAME` v16 → v17；预缓存条目不变。
- `assets/fonts/*.woff2`：仅在新增展示文案缺字时重新子集化，保留 OFL、合计 <1 MB。
- `README.md`、`docs/screenshots/`：同步文档与截图。
- 不改：`assets/core.js`（统计逻辑）、`index.html`（除非确需极小结构调整）、`assets/map-config.js`。

### 测试环境

- Node：`C:\Users\Administrator\.config\opencode\tools\node\node.exe`（下文简写 `node`）。
- e2e 前建立 junction（已存在则跳过）：`cmd /c mklink /J tests\node_modules "C:\Users\Administrator\.config\opencode\node_modules"`。
- 启动服务：`node server.js --port 4173`（另开终端），运行 `node tests/e2e.mjs`。
- PowerShell 不支持 `&&`：逐条运行 `node --check <file>`。
- e2e 固定测试日期为 2026-12-19（12 月）。本计划中新参考地点含 12 月的数量若与假设不同，按实际数据计算并同步硬编码计数；不得放宽断言。

---

### Task 1: 数据重选、开放时间与坐标

**Files:**
- Modify: `assets/data.js`、`assets/coords.js`、`assets/app.js`（仅 `CATEGORIES` 行）
- Test: `tests/dataset.test.js`、`tests/core.test.js`、`tests/e2e.mjs`（仅同步数据引起的固定值）

**Interfaces:**
- `freeSpots`：24 项，id `201–224`；新增 `213–224` 名称依次为 回民街、西安图书馆、西安美术馆、陕西考古博物馆、陈炉古镇、韩城古城、棣花古镇、安康博物馆、汉中天汉湿地公园、延安革命纪念馆、运城博物馆、十堰博物馆。
- `paidSpots`：18 项，id `301–318`；新增 `313–318` 名称依次为 长安十二时辰主题街区、司马迁祠、药王山、柞水溶洞、瀛湖风景区、石门栈道风景区。
- 保留的参考地点中：大唐不夜城、永兴坊、诗经里、茯茶镇、袁家村归「街区」；曲江池遗址公园、兴庆宫公园、汉城湖景区、昆明池·七夕公园归「公园」；新增免费地点按设计表归类。
- `assets/app.js` `CATEGORIES` 增加 `'图书馆', '美术馆', '街区', '公园'`。
- 全部 142 项带 `openTime: string|null`、`closeTime: string|null`、`hoursNote: string`；`meta.checkedAt === '2026-12-20'`；`meta.catalogVersion === '2027.3'`。
- `coords.js` 含 142 个键；`213–224`、`313–318` 为 `precision: "approx"`；既有坐标数值不变。
- 新增字段规则：`/^([01]\d|2[0-3]):[0-5]\d$/` 校验 `openTime`；`closeTime` 同上或 `'24:00'`；同时为 `null` 或同时有值且 `openTime < closeTime`；`hoursNote` 非空。至少保留一项双 `null` 的场次型地点（如演艺 / 观光车）用于 Task 3/4 空值测试。
- 新增 18 项 `bestMonths` 固定为：`213–216`、`220`、`222–224`、`313`、`316` 为全年 `[1..12]`；`217`、`219` 为 `[4,5,9,10]`；`218`、`221`、`314`、`315` 为 `[3,4,5,9,10,11]`；`317` 为 `[4,5,6,9,10]`；`318` 为 `[4,5,9,10]`。按 12 月测试时钟，原 41 项 + 新增 10 项 = 51 项本月高亮。

- [ ] **1.1 先改测试（RED）**
  - `tests/dataset.test.js`：规模改为 24 免费 / 18 付费 / 全体 142；更新 `freeSpots` / `paidSpots` 固定名单（含新增 18 项）；`allowedCategories` 加入四类；校验 24 项免费不再全是西安/咸阳、参考地点覆盖 10 城、城市集合包含 `图书馆 / 美术馆 / 街区 / 公园` 类别；校验全部 142 项 `openTime/closeTime/hoursNote` 合法（含双 `null` 分支、至少 1 项双 `null`）；`meta.checkedAt === '2026-12-20'`；坐标数量 142 且新增键 `approx`；更新月份组合分布期望与 `monthGroupCounts`。新增付费参考的 `gatePrice` / `reservationDays` 以实施核对值为准（测试写死核对后的数值）。
  - `tests/core.test.js`：仅同步数据规模（`124 → 142`、`freeOpen` 12→24、`paid` 12→18 及全量数组长度），不改统计断言逻辑。
  - 运行 `node tests/dataset.test.js` 与 `node tests/core.test.js`，记录预期失败（当前仍 12+12=124 且无 hours）。

- [ ] **1.2 实现数据与坐标**
  - 为 100 项年卡权益逐项核对并补 `openTime/closeTime/hoursNote`（演出 / 观光车等无可靠统一窗口的用双 `null` + 说明；淡旺季差异写入 `hoursNote`）。
  - 复核现有 24 项参考地点（价格、提示、最佳月份、开放时间、类别调整）；追加 18 项新地点完整字段（含 `shortName`、`aliases`、`tags`、`blurb`、`bestMonths`、`freeNote` / `paidNote`、`rule`、`reservationDays`、`grade` 等）；新参考地点 `isFreeOpen` / `isPaidOpen`、`cardPrice: 0`、`limit: null`。
  - 在 `assets/coords.js` 增加 18 条近似坐标并更新头注释；`assets/data.js` 的 `meta.checkedAt` 改为 `2026-12-20`；`assets/app.js` 的 `CATEGORIES` 加四类。
  - 运行 `node tests/dataset.test.js`、`node tests/core.test.js`，确认通过。

- [ ] **1.3 同步 e2e 数据固定值**
  - 在 `tests/e2e.mjs` 中把数据规模引起的硬编码同步为新数据：总地点 `142`、免费 `24`、付费 `18`、图钉 / 矩阵 / 台账数量；12 月高亮数量按 `bestMonths` 实际计算（按本计划新增地点的全年版，预期为 `51`，以实际数据为准）；地图筛选计数（等级 / 城市 / 权益类型等）按新数据更新；旧矩阵组合名称 / 行数暂按当前实现同步（Task 2 会替换为 12 月行）。
  - 只改计数与数据相关固定值，不放宽行为断言。运行 e2e 至全部通过。

- [ ] **1.4 检查与提交**
  - 逐条运行 `node --check assets/app.js`、`node --check assets/coords.js`、`node --check tests/dataset.test.js`、`node --check tests/core.test.js`、`node --check tests/e2e.mjs`。
  - `git add assets/data.js assets/coords.js assets/app.js tests/dataset.test.js tests/core.test.js tests/e2e.mjs`；`git commit -m "feat: 扩充参考地点并补齐开放时间"`。

---

### Task 2: 权益明细表 5 项 + 12 月矩阵 + 权益页称谓

**Files:**
- Modify: `assets/app.js`（`benefitMatrixChipHTML`、`benefitMatrixMonthRows`、`benefitMatrixHTML`、`LEDGER_COLUMNS`、`ledgerRowHTML`、`ledgerTableHTML`、`renderBenefits`、`renderBenefitResults`、权益相关文案）
- Modify: `assets/styles.css`（权益分段与响应式台账 / 矩阵 / 移动卡片）
- Test: `tests/e2e.mjs`（权益桌面约 668–1200、移动约 2320–2470、320px 权益块）

**Interfaces:**
- `LEDGER_COLUMNS = ['名称', '权益 / 价格', '进度', '适宜月份', '距离', '详情']`。
- `ledgerRowHTML(a)`：每行 1 个 `<th scope="row" class="lt-id lt-name">`（内含编号小字、`.ledger-name-btn`、`.pay-tag` 类型标签）+ 5 个 `<td>`：`.lt-price`（`data-label="权益 / 价格"`）、`.lt-times`（`进度`）、`.lt-months`（`适宜月份`）、`.lt-distance`（`距离`）、`.lt-detail`（`详情` 箭头按钮）；删除 `.lt-type/.lt-place/.lt-grade-cat/.lt-bookable/.lt-rule-note` 单元格与对应 CSS 选择器。
- `benefitMatrixMonthRows(items)` 返回固定 12 项：`{ month: 1..12, key: String(month), label: month + ' 月', isCurrent: boolean, items: [...] }`，顺序 `[当前月, 1..12 去掉当前月]`；`items` 为 `monthInfoFor(a).months.indexOf(month) !== -1` 的筛选结果。
- `benefitMatrixChipHTML(a, inCurrentRow)`：仅当 `inCurrentRow === true` 时加 `is-season`；其余 tag/aria/visited/exhausted 逻辑不变。
- `benefitMatrixHTML(items)`：`tr.mx-row` 带 `data-month`、`data-month-label`，当前月行 `is-season` 且行头带 `.season-flag`「本月」；行头计数为 `g.items.length`；列头计数为筛选结果中该距离档的去重地点数；chip 调用传 `g.isCurrent`；caption 含「12 个月份」。
- 权益页所有「免费开放景点 / 付费景点（参考）/ 付费参考景点」改「免费开放地点 / 付费参考地点」；摘要主层含 `免费地点 N · 付费地点 N`，次层仍含待用免费价值与已记录次数；筛选选项 / 标签 / 空态 / scope 文案同步。
- 样式：明细表 6 列、移动端台账纸条 5 个字段 + 箭头（卡片高度目标 ≤200px）、去掉已删除选择器；矩阵当前月行突出、行高 / sticky 保持，320px 内部横向滚动。

- [ ] **2.1 改写 e2e 权益/矩阵断言（RED）**
  - 明细表：表头文本严格等于 `['名称','权益 / 价格','进度','适宜月份','距离','详情']`；`.ledger-row` 数量 142；首行 `th.lt-id.lt-name` 含编号、名称按钮与类型标签；5 个 `td[data-label]` 的 label 列表正确；`.lt-type/.lt-place/.lt-grade-cat/.lt-bookable/.lt-rule-note` 不存在；名称按钮 / 行 Enter / 空格仍打开详情；移动 390px 与 320px 卡片含 5 个字段、display grid、高度 ≤200px、无横向溢出；筛选、空态、清空恢复 142、announcer、搜索框、对比度、二维表切换保持不变。
  - 矩阵：12 个 `tr.mx-row`；`data-month` 顺序 `['12','1','2','3','4','5','6','7','8','9','10','11']`；首行 `is-season` + `本月`；`data-month-label` 为 `12 月`…；全年项如 id 5 出现在 12 行，id 1（`[4,5,9,10]`）只出现在 4/5/9/10 月行；`.mx-chip.is-season` 只出现在首行且数量等于首行 chip 数；行 chip 总数 = 各筛选结果 `bestMonths.length` 之和；列头计数之和 = 142（去重）；筛选「翠华山」仍 12 行且仅 4/5/9/10 月行有 id 6；空月份保留 `—`；sticky 首列 / 角落、7 档距离（设家后）、未设家单列、320px 内部滚动保留。
  - 称谓断言：权益页不含「免费开放景点 / 付费景点 / 付费参考景点」，含「免费开放地点」「付费参考地点」；摘要两层文案保留并更新为新称谓。
  - 运行 `node tests/e2e.mjs`，确认新增列 / 矩阵 / 卡片 / 称谓断言失败。

- [ ] **2.2 实现台账与矩阵**
  - 改 `assets/app.js` 上述函数与文案；保留 `.ledger-row` 的 `data-id`、`data-kind`、`data-action="open-attraction"`、`tabindex="0"`、键盘处理与 `openAttraction` 调用。
  - 改 `assets/styles.css` 权益段：合并 `.lt-id.lt-name` 单元格排版；删掉移除列的旧规则；重排移动卡片 grid；矩阵 12 行与当前行高亮；同步 390/320 响应式与 reduced-motion。
  - 运行语法检查与 e2e 至全部通过。

- [ ] **2.3 提交**
  - `git add assets/app.js assets/styles.css tests/e2e.mjs docs/screenshots/`（只加本任务实际更新的权益截图）；`git commit -m "feat: 精简权益明细并改为十二月矩阵"`。

---

### Task 3: 地图页图钉统一、本月强调与地点卡开放时间

**Files:**
- Modify: `assets/app.js`（`spotHoursText`、`mapPinHTML`、`mapLegendHTML`、`mapPreviewInnerHTML`、`mapTypeBadge`、`renderMapPage`、地图空态计数 / 文案、顶部权益筛选文案）
- Modify: `assets/styles.css`（地图分段与响应式 / reduced-motion）
- Test: `tests/e2e.mjs`（地图主流程 333–760、移动地图 2154–2380、320px 地图块）

**Interfaces:**
- `spotHoursText(a) -> string`：无起止时间返回 `'以官方公告为准'`；`00:00–24:00` 返回 `'全天开放'`；否则返回 `a.openTime + '–' + a.closeTime`（不转义，调用方 `esc()`）。
- `mapPinHTML(a, status, season, distKm)`：当 `seasonInfo.highlight` 时追加 `<span class="map-pin-season-flag" aria-hidden="true">本月</span>`；其余结构 / 类名 / `data-attraction-id` / `aria-label` 保留。
- `mapTypeBadge(a).label`：免费 `'免费开放地点'`、付费 `'付费参考地点'`；`mapLegendHTML` 类型行同步；本月行文字为「朱砂金环 + 本月角标 = 本月推荐」。
- `mapPreviewInnerHTML(a, tripInfo)`：在季节 / 距离与规则之间插入 `.map-card-hours`：`icon('clock')` + `开放时间：` + `esc(spotHoursText(a))` + `<small>` `esc(a.hoursNote)`；保留其余结构与按钮。
- 地图计数文案改为 `'显示 N / ' + ALL_SPOTS.length + ' 处地点'`；搜索 placeholder 改「搜地点 / 城市 / 标签」；空态 / 图例 / 权益筛选选项统一「免费开放地点 / 付费参考地点」。
- CSS：删除 `.map-pin--free .map-pin-body` 与 `.map-pin--paid .map-pin-body` 的虚线 / 双线差异；所有图钉共用同一主体边框 / 阴影；`.map-pin.is-season .map-pin-body` 放大（约 `scale(1.18)`，底部锚点）+ 朱砂 / 金色双层强光环 + 动画；`.map-pin-season-flag` 小印章；非本月非选中非 hover 图钉略降对比；`.map-pin.is-selected` / hover 恢复全对比；`.map-card-hours` 样式；`prefers-reduced-motion` 关闭呼吸 / 波纹并保留静态强环与角标。

- [ ] **3.1 改写 e2e 地图断言（RED）**
  - 图钉主体一致：免费（201）、付费（301）、补贴票、年卡（1）图钉 `.map-pin-body` 的 `borderTopStyle` 都为 `solid`、`borderTopWidth` 相同，不再有 dashed / double；类型角标仍保留 折 8 / 免 24 / 付 18。
  - 本月强调：`.map-pin.is-season` 数量等于当前月高亮数（12 月预期 51，从页面数据动态核对亦可）；`.map-pin-season-flag` 文本「本月」且只在该类图钉下；本月图钉 body `transform` 非 `none`（scale > 1）且 `boxShadow` 含多层；非本月 body `opacity < 1` 且小于本月；hover / selected 恢复 `opacity === 1`；图例文案含「本月角标」；`emulateMedia({ reducedMotion: 'reduce' })` 时本月动画名为 `none`，恢复后不改静态光环断言。
  - 地点卡：打开年卡地点（如 5 或 1）与参考地点（201 / 301），`.map-card-hours` 包含「开放时间：」、数据中的 `spotHoursText` 与 `hoursNote`；筛出/打开一个 `openTime === null` 的场次型地点（页面内从 `window.CARD_DATA` 查找），地点卡显示「以官方公告为准」且不出现 `null` 字样；320px 与移动端地点卡无横向溢出、关闭按钮仍 ≥44px。
  - 文案 / 计数：地图计数为 `显示 N / 142 处地点`、筛选选项与图例含「免费开放地点 / 付费参考地点」、空态称地点；同步既有地图计数 / 筛选 / 搜索 / 空态 / 图例 / 高德标识 / `mapStyle` 断言到新数据（不改行为语义）。
  - 运行 e2e 确认新断言失败。

- [ ] **3.2 实现地图改动**
  - 新增 `spotHoursText`；改 `mapPinHTML`、`mapTypeBadge`、`mapLegendHTML`、`mapPreviewInnerHTML`、`renderMapPage` 等文案与结构。
  - 就地重写 `assets/styles.css` 地图分段中图钉 / 图例 / 地点卡 / 响应式 / reduced-motion 规则；确认 320 / 390 / 1440 无溢出。
  - 运行语法检查与 e2e 至全部通过。

- [ ] **3.3 提交**
  - `git add assets/app.js assets/styles.css tests/e2e.mjs docs/screenshots/`（只加本任务更新的地图截图）；`git commit -m "feat: 地图图钉统一并强化本月推荐"`。

---

### Task 4: 详情开放时间与「在地图上看」

**Files:**
- Modify: `assets/app.js`（`ui.pendingMapAttractionId`、`renderDetailSheet`、`focusAttractionOnMap`、`syncMapPage`、点击委托 `show-on-map`、详情称谓）
- Modify: `assets/styles.css`（详情概况 5 项、`.detail-map-btn`、响应式）
- Test: `tests/e2e.mjs`（详情桌面约 1100–1280、移动详情 2382–2415、320px 详情、免费 / 付费详情块、地图联动新块）

**Interfaces:**
- 详情 `.detail-facts` 共 5 项，顺序为 `[所在城市, 开放时间, 预约 / 性质, 权益次数 / 参考价, 推荐游玩]`；新增 `.detail-fact.detail-fact--hours` 含 `icon('clock')`、`span`「开放时间」、`strong` `esc(spotHoursText(a))`、`small` `esc(a.hoursNote)`。
- `.detail-intro` 增加 `<button class="btn btn--ghost detail-map-btn" type="button" data-action="show-on-map" data-id="…">在地图上看</button>`（保留 `.detail-kind-seal` 与 `.detail-tags`）。
- `ui.pendingMapAttractionId = null`（只存内存）。新增 `focusAttractionOnMap(id)`：校验地点存在 → 设 `mv.mode='benefits'`、`mv.filtersOpen=false` → 用 `Core.selectMapAttractions(ALL_SPOTS, state.visits, mv)` 判断当前筛选是否可见，不可见则重置 `city/grade/category/benefit/status/bookable/query` 为默认 → 设 `mv.selectedId=id`、`ui.pendingMapAttractionId=id` → `closeSheet({restoreFocus:false})` → `navigate('map')`。
- 点击委托新增 `case 'show-on-map'` 调用 `focusAttractionOnMap(Number(actionEl.getAttribute('data-id')))`。
- `syncMapPage` 在权益地图 ready 且渲染完叠加层 / 计数后消费 pending：若 `ui.pendingMapAttractionId != null` 且目标在当前筛选结果内，则取 `id`、清 pending、调用 `selectMapAttraction(id, { pan: true })`；未 ready / 失败时保留 pending 供加载完成或重试后消费；加载完成后 `renderMapCard()` 与 `updateMapSelection()` 能看到选中态。`teardownMapPage`（离开地图路由）清空 pending，避免下次进入地图时意外定位。
- 详情文案：`免费开放景点` → `免费开放地点`；`付费景点（参考）` / `付费参考景点` → `付费参考地点`；票根 / 盖章区 / 须知 / 类型印章同步。
- CSS：`.detail-facts` 桌面 3 列布局（5 项自然换行，边框 / 间距清晰）；≤720px 2 列，第 5 项跨两列；`.detail-map-btn` 与 intro / tags 对齐，触控高度 ≥44px；320px 无溢出；不改变折叠、表单与焦点行为。

- [ ] **4.1 改写详情与跳转 e2e（RED）**
  - 详情结构：年卡 / 免费 / 付费三处 `.detail-facts .detail-fact` 均为 5 项；`.detail-fact--hours` 含「开放时间」、`spotHoursText` 与 `hoursNote`；双 `null` 地点显示「以官方公告为准」；原四项字段断言仍保留（更新 facts 文本匹配顺序无关）。
  - 布局：桌面 1440/1024 仍主栏 + 边栏；390px `.detail-facts` 为 2 列且第 5 项跨两列（宽度约等于前两项之和）、无横向溢出；320px 详情与新增概况 / 按钮不溢出；`.detail-map-btn` 可见、可键盘聚焦、触控高度 ≥44px。
  - 跳转场景 A（未挂载地图）：在权益清单打开 5 号详情 → 点「在地图上看」→ sheet 关闭、hash `#/map`、地图模式 `benefits`、地图替身构造 1 次、`ui.mapView.selectedId === 5`、`#map-card` 可见且含景点名、`.map-pin[data-attraction-id="5"].is-selected`、`pendingMapAttractionId === null`。
  - 场景 B（筛选重置）：在地图设城市「商洛」→ 去权益清单打开 5 号（西安）详情 → 点「在地图上看」→ 城市筛选回到「全部」、5 号被选中并打开地点卡；另测当前筛选已包含目标（如城市「西安」）时筛选保留。
  - 场景 C（已挂载往返）：地图选中 5 号打开地点卡 → 点「详情与打卡」→ 在详情点「在地图上看」→ sheet 关闭、地图未重复构造、5 号仍选中且地点卡可见；既有回退 / 未配置 / 离线上下文仍通过。
  - 更新详情免费 / 付费文案 / 类型印章 / 须知断言为新称谓；保留 XSS 备注、折叠状态、焦点与删除记录断言。
  - 运行 e2e 确认新增断言失败。

- [ ] **4.2 实现详情与跳转**
  - 在 `assets/app.js` 增加 pending 状态、`focusAttractionOnMap`、点击 case 与 `syncMapPage` 消费逻辑；改 `renderDetailSheet` 5 项概况、按钮与称谓；注意所有字符串 `esc()`。
  - 改 `assets/styles.css` 详情概况 / 按钮 / 响应式；确认 3 列桌面与 2 列移动视觉无重叠。
  - 运行语法检查与 e2e 至全部通过。

- [ ] **4.3 提交**
  - `git add assets/app.js assets/styles.css tests/e2e.mjs docs/screenshots/`（只加本任务实际更新的详情 / 地图截图）；`git commit -m "feat: 详情补齐开放时间并可跳转地图"`。

---

### Task 5: 收尾（全站称谓、缓存 v17、字体、文档、截图与全量回归）

**Files:**
- Modify: `assets/app.js`（首页 / 行囊 / 行程 / 编辑器 / 路线采用等剩余参考称谓与计数文案）
- Modify: `tests/e2e.mjs`（全站称谓断言与最终数量）
- Modify: `sw.js`、`tests/dataset.test.js`（v17）、`README.md`、`docs/screenshots/`
- 条件修改：`assets/fonts/ma-shan-zheng-sc.woff2`、`assets/fonts/zcool-xiaowei-sc.woff2`

**Interfaces:**
- 全站参考称谓：「免费开放地点」「付费参考地点」；首页 hero 仍写 100 项签约权益（年卡统计不变）；首页“十城翻册”只数 100 项年卡；scope / 行囊 / 行程 / 编辑器 / 路线采用 / 空态 / README 同步为新计数 `100 + 24 + 18 = 142`。
- `sw.js` `CACHE_NAME = 'guanzhong-roam-2027-v17'`，`PRECACHE` 14 项不变。
- `tests/dataset.test.js` 断言 v17 且不残留 v16 / v15 / v14；字体体积断言保留（`10000 < size < 1024*1024`）。
- README 记录：第二轮调整摘要、参考地点 24+18 与 10 城覆盖、开放时间口径（含双 `null` 与“以官方公告为准”）、缓存 v17、最终测试项数、新截图说明；保留非官方应用 / 官方小程序声明与统计口径。

- [ ] **5.1 全站称谓与测试**
  - 在 `assets/app.js` 搜索并替换剩余参考类旧称谓（`免费开放景点`、`付费景点`、`付费参考景点`、`免费景点`），保留“年卡景点 / 景区”作为通用或年卡语境；同步 `renderHome` / `renderMe` / `renderTrips` / 行程卡 / timeline / `renderPlanEditorSheet` / `renderRouteAdoptSheet` / 空态 / 标题 aria。
  - 在 `tests/e2e.mjs` 增加全站口径检查：首页、权益、地图、行程、行囊、编辑器、201/301 详情可见文本不含 `免费开放景点|付费景点|付费参考景点`，包含「免费开放地点」「付费参考地点」，且 142 / 24 / 18 与数据一致；更新仍写旧称谓 / 旧计数的断言。
  - 运行语法检查与 e2e 至全部通过，记录最终 TOTAL。

- [ ] **5.2 缓存 v17（TDD）**
  - 先改 `tests/dataset.test.js` 缓存断言为 v17、不残留 v16/v15/v14；运行 `node tests/dataset.test.js` 确认失败（`sw.js` 仍 v16）。
  - 改 `sw.js` 为 `guanzhong-roam-2027-v17`；再运行 `node tests/dataset.test.js` 通过。

- [ ] **5.3 字体核对**
  - 检查新增展示文案与实际数据中的地点名（含新地点名、`hoursNote` 中会出现在标题/字体的字符）是否被现有两份 woff2 覆盖；可用浏览器测量 / 字体字符表核对。若缺字，只重新子集化现有两份 woff2，保留 OFL 许可证、族名、合计 <1 MB，并同步体积断言与 README；不得新增字体文件。无需重子集化则记录结论。

- [ ] **5.4 全量验证与截图**
  - 逐条运行 `node --check assets/app.js`、`assets/core.js`、`assets/data.js`、`assets/coords.js`、`sw.js`、`tests/e2e.mjs`、`tests/dataset.test.js`、`tests/core.test.js`。
  - 运行 `node tests/dataset.test.js`、`node tests/core.test.js`（57 项逻辑断言保持通过）。
  - 建立 junction、启动 4173，运行 `node tests/e2e.mjs`，确认 `FAILED 0`；检查 `docs/screenshots/` 标准截图已重拍。
  - 若本机凭据与网络可用，按既有临时脚本方式跑真实高德地图冒烟并更新 4 张真实地图截图（不读取 / 打印 / 提交 `assets/map-config.js`）；不可用则如实记录，不伪造截图。

- [ ] **5.5 README、清理与提交**
  - 更新 `README.md`：第二轮摘要、目录 / 数量 / 称谓、开放时间说明、测试项数（以最终输出为准）、缓存 v17、截图与真实地图冒烟结果；同步旧的 124 / 12+12 / 547 / 588 描述。
  - 删除 `tests/node_modules` junction 与 `tests/.tmp-e2e`，停止 4173 服务；确认 `git status` 不显示 `assets/map-config.js`。
  - `git add sw.js tests/dataset.test.js README.md assets/app.js tests/e2e.mjs docs/screenshots/`（及确需的字体文件）；`git commit -m "chore: 升级缓存至 v17 并同步文档截图"`。

## 收尾自检

- [ ] 对照 spec §5.1–§5.9：明细 5 项 + 详情、12 月矩阵、24+18 参考地点与四类新分类、开放时间（正常 / 全天 / 双 null）、详情跳地图、图钉同形与本月强调、称谓统一、缓存 v17、截图 / README 全部覆盖。
- [ ] 确认 `assets/core.js` 统计逻辑、`localStorage` 结构、`schemaVersion`、`catalogVersion`、`assets/map-config.js` 未变。
- [ ] 报告最终测试输出、提交列表与待用户决定的合并 / 推送操作；不主动推送。
