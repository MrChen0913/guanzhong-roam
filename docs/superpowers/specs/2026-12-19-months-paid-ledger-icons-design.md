# 适宜月份、明细表格、参考景点与地图图标设计

- 日期：2026-12-19
- 状态：已实现（分支 `feat/months-paid-icons`，提交 `2cae72c`、`ee9fb44`、`82a1136` 与文档/截图提交）
- 范围：`assets/data.js`、`assets/coords.js`、`assets/core.js`、`assets/app.js`、`assets/styles.css`、`index.html`、`sw.js`、`tests/*`、`README.md`、截图与说明文档

## 1. 背景与意图

本轮一次性处理 6 项需求：

1. 所有景点「适宜季节」改为「适宜月份」，并逐项复核适宜月份数据；
2. 权益清单「明细」模式改成每个属性独立成列的表格，按重要程度排序，编号（id）放最前；
3. 免费景点编号从 101–112 改为 201–212；
4. 二维表改为「月份 × 距离」：按适宜月份组合成行（每个景点只出现一次），当前月包含的组合排最前，条件宽泛的「全年」排后，不含当前月的排最后（用户已选定）；
5. 在免费景点之外新增一批付费参考景点；
6. 地图右下角「图例 / 家 / 我的位置」三个文字按钮改为纯图标按钮。

## 2. 目标与非目标

目标：

- 月份成为唯一适宜期口径：数据只保留 `bestMonths`，界面不再出现「季节」字段或「当季」文案，改为月份文案与「本月」。
- 逐项复核 112 项既有景点并重新确定适宜月份，修正与简介、标签、规则明显矛盾的条目。
- 明细模式为语义化 `<table>`，所有属性拆成独立列，列序按决策/识别重要性排列且 `编号` 第一；桌面端表格容器内可横向滚动，手机端每行转卡片并逐属性显示字段名，页面不横向溢出。
- 免费景点编号 201–212；旧本机记录与旧备份里的 101–112 自动迁移，不丢用户记录。
- 二维表按月份组合分组并按要求排序，与筛选、搜索、空态、家/距离、详情打开共用既有口径。
- 新增 12 处付费参考景点（`paidSpots`，编号 301–312），与免费景点同属年卡之外的参考清单：看详情、记到访（不限次、不计入年卡统计）、加入行程、上地图（「付」标）、可筛选。
- 地图右下角 3 个按钮只显示图标，保留可访问名称、提示与全部现有行为。

非目标：

- 不改动 100 项年卡权益的价格、次数、规则、编号、`legacyIdMap`、`routes`（仅按本轮要求复核并修正其 `bestMonths` 与移除 `bestSeason`）。
- 不改变年卡统计口径：`getStats`、首页/行囊总账、待用免费价值、自动推荐仍只统计 100 项年卡权益；免费与付费参考景点均不进入。
- 不持久化视图切换、筛选、图例、家菜单等 UI 状态；`schemaVersion` 保持 1，`catalogVersion` 保持 `2027.3`。
- 不引入构建步骤或新依赖；不自动推送；不读取/打印/提交 `assets/map-config.js`。

## 3. 约束

- 纯静态、经典脚本、`localStorage['guanzhong-roam-v1']`。
- 所有动态文本进入 HTML 前经 `Core.escapeHTML` / `esc()`；非法或损坏导入不得覆盖现有状态。
- 高德 Key 与安全密钥只在本机 `assets/map-config.js` 和 `localStorage['guanzhong-roam-map-v1']`；索引保持占位 blob `dd13d2fb9c5c234224950289a7e278eecee55654`（`S` 标记）。
- 静态资源改动必须把 `sw.js` 的 `CACHE_NAME` 从 `guanzhong-roam-2027-v11` 升到 `v12`，并同步测试与 README。
- 继续声明不是官方应用，不提供购卡、预约、核销或登录；免费/付费参考景点的开放、票价、预约以景区官方公告为准。
- 既有隐藏高德标识的实现与风险提示保持不变。

## 4. 方案选择

- **月份数据**：方案 A 保留 `bestSeason` 与 `bestMonths` 双字段并继续派生；方案 B 只保留 `bestMonths`，标签、排序、高亮统一从月份计算。选 **B**，从根上避免两套口径再次不一致。
- **明细展示**：方案 A 继续用现有行卡片、仅把次级行拆开；方案 B 改为语义化表格每属性一列 + 手机端卡片。选 **B**，符合「表格明细模式」「每个属性都拆分」「id 排最前面」。
- **付费景点归属**：方案 A 混入 `attractions`；方案 B 独立 `paidSpots`，与 `freeSpots` 同级参考清单。选 **B**，不污染 100 项年卡统计、次数、推荐、legacy 映射与路线。
- **二维表行**：方案 A 12 个自然月、景点多行重复；方案 B 按适宜月份组合分组、每个景点只出现一次；方案 C 12 月且每个景点只进一个主月。用户选定 **B**。
- **月份行排序**：包含当前月的具体月份组合最前（月份越少越具体越靠前）→「全年」等 12 个月宽泛条件随后 → 不含当前月的组合最后（同样具体在前、宽泛在后）；同档（月份数量相同）按升序月份数字序列逐项做数值比较（不是把 "1,2,10" 当字符串比较），保证稳定且跨环境一致。
- **地图按钮**：方案 A 保留文字仅加图标；方案 B 纯图标 + `aria-label` / `title` 提示。用户要求 **B**。

## 5. 详细设计

### 5.1 适宜月份

- `assets/data.js`：删除所有 `bestSeason` 字段；保留并复核 `bestMonths`（1–12 整数、严格升序去重）。既有 112 项复核后修正以下与简介/标签明显不一致的条目：
  - #9 朱雀国家森林公园 `[6,7,8]` → `[6,7,8,9,10]`（简介「秋看彩林，夏避酷暑」）。
  - #23 秦岭国家植物园 `[3,4,5]` → `[1..12]`（简介「四季各有花事」）。
  - #24 际华冰雪·西安冰雪中心 `[1,2,12]` → `[1..12]`（简介「四季开放的室内冰雪中心」）。
  - #55 陕西黄陵国家森林公园 `[6,7,8]` → `[6,7,8,9,10]`（简介「秋天层林尽染」）。
  - #72 西安热雪奇迹 `[1,2,12]` → `[1..12]`（简介「一年四季都能上雪」）。
  - #98 沣东荷苑 `[6,7,8]` → `[6,7,8,9]`（简介「夏日赏荷、秋日采藕」）。
  - 其余条目按简介、标签、规则逐项确认后保留；新增 12 处付费景点一并按实际适宜期填写。
- `assets/core.js`：以 `monthStateOf(attraction, visits, todayISOValue)` 取代 `seasonStateOf`，返回 `{ months, text, currentMonth, inMonth, remaining, hasRemaining, highlight }`；`text` 只用 `monthsLabel(months)`（如「4–5、9–10 月」「全年」），不再拼接季节；保留 `seasonStateOf` 作为同名兼容别名以避免遗漏调用。`monthsLabel` 继续处理跨年连续月份（如 `1,2,12` → 「12–2 月」）。
- 可见文案统一：
  - 「季节」→「月份」；「当季」→「本月」；「当季推荐」→「本月推荐」；地图图钉单字角标「当」→「本」。
  - 二维表切换按钮「明细 / 月份 × 距离」，左上角表头「月份 / 距离」，行头显示月份组合与数量，含本月且仍可游时带「本月」徽标并高亮。
  - 详情/预览卡/图钉 title 使用「推荐游玩：4–5、9–10 月」。
- 测试：`dataset.test.js` 移除 `bestSeason` 断言，改为校验 `bestMonths` 合法、无 `bestSeason`、锁定修订项与总体月份分布；`core.test.js` 更新为 `monthStateOf` 并覆盖非法输入、跨年月份标签、用尽/非本月不高亮。

### 5.2 明细模式表格

- 以 `<table class="ledger-table">` 替换原 `.ledger-head` + `.ledger` 卡片列表。列顺序（重要程度由高到低，编号第一）：
  1. 编号（id，`<th scope="row">`，固定首列）
  2. 名称
  3. 简称
  4. 权益类型（年卡免费权益 / 补贴票 / 免费开放景点 / 付费景点）
  5. 卡内价
  6. 限次
  7. 使用进度
  8. 参考门票
  9. 单次省
  10. 距离
  11. 适宜月份
  12. 城市
  13. 区县
  14. 等级
  15. 类别
  16. 预约
  17. 使用规则
  18. 开放/参考提示（免费景点 `freeNote`、付费景点 `paidNote`、年卡为「—」）
  19. 标签
  20. 别名
  21. 简介
  22. 详情（箭头按钮）
- 每个属性独立 `<td>`（或行首 `<th scope="row">`），不再合并「城市 · 区县 · 类别」、不再使用跨列次级行。值均为空/不适用时显示「—」。
- 交互与可达性：名称与末列箭头为真实 `<button data-action="open-attraction" data-id="...">`，行本身也保留 `data-action="open-attraction"` 点击委托；键盘可通过按钮打开既有详情。表头为 `<th scope="col">`；当筛选为空显示既有空状态。
- 桌面：`.ledger-table-wrap` 内部 `overflow-x: auto`，表格设合理最小宽度，编号列 `position: sticky; left: 0` 并保持不透明背景；页面本身不横向溢出。
- 手机（≤720px）：隐藏 `<thead>`，每行转为卡片，每个 `<td>` 通过 `data-label` 逐属性显示「字段名：值」，仍保持每个属性独立拆分；页面不横向溢出；点击名称/详情仍打开详情。
- 沿用既有筛选、排序（数据原顺序）、空态与摘要；高亮样式复用「本月」。

### 5.3 免费景点编号 201–212

- `assets/data.js` 中 `freeSpots` 的 `id` 改为 201–212，顺序、字段与内容不变（`bestSeason` 移除，月份按 5.1 复核）。
- `assets/coords.js` 对应键 101–112 改为 201–212，坐标值与 `precision:'approx'` 不变。
- 旧数据迁移：新增 `Core.remapReferenceIds(state)`，将 visits 的 `attractionId` 与 plans 的 `stops` 中 101–112 映射到 201–212；仅映射该区间，不影响 1–100、`legacyIdMap` 与其他未知 ID。若同一状态已同时存在旧编号与新编号（如 visits 同时有 101 与 201），visits 全部保留、只改编号；plan 的 stops 映射后若出现重复景点（如 `[101, 201]` → `[201, 201]`），按首次出现顺序去重（保留先出现的一项），避免校验因重复站点失败而重置整本手帖。`loadInitialState` 在清洗/校验前执行并写回，`handleImportFile` 在 `validateImport` 前执行；若映射发生则提示旧免费景点编号已迁移。损坏/非法数据仍按既有规则拒绝且不覆盖现有状态。
- 更新所有测试、README、文档和截图中的旧编号。

### 5.4 月份 × 距离二维表

- 切换按钮：`明细`（默认，内存态 `ui.benefitView='list'`）与 `月份 × 距离`（`'matrix'`）；状态不落盘，刷新恢复明细；筛选摘要右侧，保留 `aria-pressed` 与切换后焦点留在当前按钮。
- 行：按当前筛选结果中的 `bestMonths` 组合分组（组合键为升序月份数字串），每个景点恰好属于一行；行标签用 `Core.monthsLabel`（如「12–2 月」「4–5、9–10 月」「全年」）。只渲染非空行。
- 行排序（当前月取 `Core.todayISO()` 的月份）：
  1. 包含当前月且不是 12 个月的组合（按月份数量升序，少者更具体在前；同数量按升序月份数字序列逐项数值比较，如 `[1,2,3]` 在 `[1,2,10]` 前、`[2,12]` 在 `[11,12]` 前）；
  2. 12 个月的「全年」行（宽泛条件）；
  3. 不包含当前月的组合（同样按月份数量升序、同数量按月份数字序列逐项数值比较）。
- 行头：月份标签、数量；行内存在 `monthStateOf(...).highlight` 的景点时行高亮并显示「本月」徽标；「全年」行在 12 月等任意月包含当前月但归入宽泛档，若含可游景点仍可高亮。
- 列：与现有一致——未设家时单列「未设家」+ 提示点地图页右下角「家」图标设家；设家后固定 7 个距离档（`Core.DISTANCE_BANDS`），有缺坐标时末尾追加「距离未知」列。
- 单元格标签：复用既有 `mx-chip` 交互与状态标识；免费景点金色「免」、付费景点独立「付」标；本月可游且有余次高亮；已到访 ✓、年卡用尽 ×；缺坐标时 `aria-label`/`title` 距离写「距离未知」而非「—」；`title`/`aria-label` 含名称、性质、推荐游玩月份、距离、状态。
- `caption` 使用「筛选结果按适宜月份与距离分布」；所有动态文本经 `esc()`。
- 点击标签仍复用 `open-attraction` 打开详情，关闭后保持二维表视图与筛选。

### 5.5 付费参考景点

- `assets/data.js` 新增 `paidSpots` 数组，编号 301–312，12 处：秦始皇帝陵博物院（兵马俑）、华清宫、大雁塔·大慈恩寺、西安钟楼、西安鼓楼、西安碑林博物馆、乾陵、汉阳陵博物院、华山风景名胜区、黄河壶口瀑布、黄帝陵、永乐宫。每项字段：`id, name, shortName, city, area, grade, category, tags, aliases, gatePrice（参考门票）, cardPrice: 0, limit: null, rule, reservationDays, isPaidOpen: true, paidNote, blurb, bestMonths`（不含 `bestSeason`）。参考票价、开放与预约规则在 `paidNote` 与页面声明中注明以景区官方公告为准。
- 适用范围：`ALL_SPOTS = ATTRACTIONS.concat(FREE_SPOTS, PAID_SPOTS)` 共 124 项；`ATTR_BY_ID`、坐标、筛选、详情、行程、地图均包含；`assets/coords.js` 为 301–312 增补近似坐标（`precision:'approx'`）。
- `Core`：新增 `isPaidSpot(a)`（`a.isPaidOpen === true`）与内部参考景点判断（`isFreeSpot || isPaidSpot`）。参考景点：`usageOf` 不限次、`canLogVisit` 只校验日期不校验次数/激活期、`filterAttractions` 新增 `benefit: 'paid'` 且 free/discount 过滤排除付费景点、搜索包含 `paidNote`、`suggestStops` 排除、`getStats` 不计。`getPlanSummary` 中参考景点（免费与付费）不计次数/有效期警告，且不贡献任何年卡金额：`perVisitSave = 0`、`totalSave` / `totalCardCost` / `totalGate` 均不计入；行程站点仍显示，并通过站点性质标注「付费景点（参考）」说明其参考门票不进入年卡统计。`ATTRACTIONS` 单独统计不变。
- 权益页：摘要「年卡 N · 免费景点 N · 付费景点 N」；权益类型筛选新增「付费景点（参考）」；明细行与详情用「付费景点（非年卡权益）」标识，参考门票列显示「¥X」，单次省显示「—」，使用规则显示 `rule`，提示列显示 `paidNote`；详情 banner 显示参考门票/年卡统计不计入/已到访次数；到访表单、历史、加入行程沿用免费景点模式（不限次、不计入年卡统计）。页面标题、口径提示、空态文案同步更新数量与说明。
- 地图：付费景点有图钉（大小按等级，主体字「付」，`map-pin--paid` 独立样式），可被筛选与预览卡展示；预览卡/图例注明非年卡付费参考。其他首页/行囊/自动推荐不包含付费景点。
- 数据测试：锁定 `paidSpots` 数量 12、编号 301–312、字段完整、无 `bestSeason`、`isPaidOpen`、`paidNote`、坐标合法且 `approx`；`ALL_SPOTS` 124 项且 ID 唯一连续分段（1–100、201–212、301–312）。

### 5.6 地图右下角图标按钮

- `index.html` 新增 `i-legend` 图标 symbol；`assets/app.js` 中地图 dock 改为三个纯图标按钮：
  - 图例：`icon('legend')`，`aria-label="图例"`、`title="图例"`、`aria-expanded`、`aria-controls="map-legend"`；
  - 家：`icon('home')`，`aria-label` / `title` 随状态为「设置家 / 我的家 / 选点设家」，保留 `aria-haspopup`、`aria-expanded`、`aria-pressed` 与菜单；
  - 我的位置：`icon('locate')`，保留 `aria-label="我的位置"`、`title`、`aria-pressed`、`aria-busy` 与定位逻辑。
- 删除按钮内可见文字 span 与 `.map-legend-toggle::after` 箭头伪元素；按钮为统一方形图标按钮（约 38×38，手机 36×36，保留金色点缀与手帖风格，禁用/激活样式沿用）。
- `syncMapControls` 与 `syncMapLegendUI` 改为更新 `aria-label` / `title`（图例展开时「收起图例」），不再写文字标签。
- 测试更新为断言按钮只含图标无可见文字、可访问名称/提示/展开状态与点击打开图例、家菜单、定位行为正常；重拍地图相关截图并做真实高德冒烟（124 图钉：100 年卡 + 12 免费 + 12 付费；图标 dock 正常；0 控制台/页面错误）。

## 6. 测试与文档

- `tests/dataset.test.js`：更新免费景点编号与总数（124），月份口径（无 `bestSeason`、修订项与分布），paidSpots 校验、坐标、SW `v12`。
- `tests/core.test.js`：更新/新增 `monthStateOf`、`monthsLabel`、参考景点（免费+付费）使用次数/记录/筛选/统计隔离、`remapReferenceIds` 迁移、`validateImport` 对 201–212/301–312 的校验。
- `tests/e2e.mjs`：更新既有数量、月份文案、编号与表结构断言；新增明细表格列序/每属性独立列/手机卡片/横向滚动、二维表月份组合行与排序（当前月最前、全年后、非当前月最后）、免费/付费/年卡筛选与详情/记录、地图图标按钮与付费图钉等断言；跑通全量。
- `sw.js`：`CACHE_NAME` 升 `guanzhong-roam-2027-v12`。
- `README.md`、设计/计划文档、截图同步更新；真实高德冒烟确认地图与图标/付费图钉/统计口径无回归。

## 7. 实现与验证记录（2026-12-19）

- 分支 `feat/months-paid-icons` 上按计划 4 个任务完成并提交：
  1. `2cae72c feat(data): 改为适宜月份并新增付费参考景点编号 301–312`（`assets/data.js` 移除全部 `bestSeason` 并修订 6 项 `bestMonths`，免费景点 id 201–212、新增 `paidSpots` 12 项 301–312；`assets/coords.js` 124 项坐标；`assets/core.js` 新增 `isPaidSpot` / `isReferenceSpot` / `monthStateOf`（保留 `seasonStateOf` 别名）/ `remapReferenceIds` 与参考景点统计隔离；`sw.js` 升 `v12`；dataset/core 测试）。
  2. `ee9fb44 feat(benefits): 明细表格化、月份二维表与付费参考景点`（权益 22 列语义明细表 + 手机逐属性卡片、月份条件分组二维表与排序、免费/付费参考景点在清单/详情/行程/地图/筛选的完整口径、旧免费编号 101–112 → 201–212 启动与导入迁移；e2e 492 项通过（最终含审查修复 499 项））。
  3. `82a1136 feat(map): 右下角工具按钮改为纯图标`（`index.html` 新增 `i-legend`；图例 / 家 / 我的位置三按钮改为 38px（手机 36px）纯图标按钮，`aria-label`/`title` 随状态更新；删除按钮文字与 `.map-legend-toggle::after`；手机预览卡底部改 `bottom: 136px` 以避让 36px 图标 dock；e2e 499 项通过）。
  4. 文档、README、设计与计划归档、截图更新与最终验证（本文件与提交记录）。
- 自动化测试：`node tests/dataset.test.js` PASS（100 项年卡 + 12 免费 + 12 付费参考，124 项坐标，SW v12）；`node tests/core.test.js` PASS **57 项**；全部修改 JS `node --check` 退出码 0；`node tests/e2e.mjs` **499 项检查全部通过（失败 0）**。
- 真实高德联网冒烟（本机真实凭据，不读取/输出凭据内容）：桌面 1440×1000 与手机 390×844 真实地图就绪，124 图钉（12 免费 + 12 付费）、41 本月高亮、底图 canvas、纯图标 dock（38/36px，图例 7 行）、家菜单 3 项、西安筛选 48、付费 301 预览卡（付费景点参考 / ¥120 / 非年卡权益不计入 / 参考提示）、圣天湖本月推荐卡、行程地图 3 站，0 console.error / pageerror / 本地请求失败；**LIVE SUMMARY: PASS 14 FAIL 0**。重拍 `desktop-map.png`、`desktop-map-trips.png`、`mobile-map.png`、`mobile-map-card.png` 及权益/二维表截图。
- 独立审查（final whole-branch review）：见提交后的最终审查记录；如发现 Critical / Important 将在同一修复轮处理并复跑全套测试。
