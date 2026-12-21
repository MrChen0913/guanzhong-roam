# 记一笔选择器、设家引导与本月可去 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把首页「记下今天这一笔」改成可搜索/本月/附近的选择器；在权益页给未设家用户可见引导并直达地图家菜单；新增首页「本月可去」、权益页「只看本月」与地图「适宜月份」筛选，共享同一份月度适宜数据。

**Architecture:** 继续零构建静态站。共享的月份/可记录性/推荐函数放在 `assets/app.js`，由新弹层 `quick-log`、首页区块、权益筛选与地图筛选共同调用；`assets/core.js` 不改，月份筛选在应用层叠加到 `Core.filterAttractions` 之上，地图先过滤候选再交给 `Core.selectMapAttractions`。新交互均写入现有点击委托/输入监听，样式就地补入现有分段与响应式。

**Tech Stack:** 原生 HTML / CSS / 经典脚本；Node.js 运行 dataset/core 测试与 Playwright 驱动的 e2e。

**Spec:** `docs/superpowers/specs/2026-12-21-quick-log-home-month.md`

## Global Constraints

- 零构建、无框架、无新运行时依赖、启动时不新增网络请求（只有用户点击「用当前位置找最近」才触发浏览器定位）；不改 `assets/core.js`、不改 `assets/map-config.js`；禁止 `git add -A` / `git add -f assets/map-config.js`；只按明确路径暂存。
- 年卡统计口径不变：`getStats`、总览、行囊总账、待用免费价值、行程金额只算 100 项年卡权益；免费/付费参考地点只记到访。
- `localStorage['guanzhong-roam-v1']`、`schemaVersion: 1`、`catalogVersion: '2027.3'` 不变；新增 UI 状态只在内存；不得新增持久化字段或读取/打印地图凭据。
- 142 项候选（100 年卡 + 24 免费 + 18 付费）；称谓统一「免费开放地点」「付费参考地点」；界面只出现月份与「本月」，不出现「季节 / 当季 / 春秋」。
- 动态文本进入 HTML 前经 `esc()` / `Core.escapeHTML`；损坏/非法数据不破坏页面。
- 保留现有 DOM ID、`data-action`、`aria-*`、折叠状态、焦点回焦、`prefers-reduced-motion`、`:focus-visible`、`file://` 回退、高德默认标识。
- 每任务先让测试失败再实现；每个任务单独提交；e2e 会重写 `docs/screenshots/`，任务 1–4 提交前用 `git restore docs/screenshots` 还原无关截图，截图统一在 Task 5 刷新。
- 固定测试日期 2026-12-19（12 月）；月度相关期望值一律从页面内 `CARD_DATA` 计算，不写死未核对的数字。

### 测试环境

- Node：`C:\Users\Administrator\.config\opencode\tools\node\node.exe`（下文简写 `node`）。
- e2e 前建立 junction（已存在则跳过）：`cmd /c mklink /J tests\node_modules "C:\Users\Administrator\.config\opencode\node_modules"`。
- 启动服务：`node server.js --port 4173`（后台），运行 `node tests/e2e.mjs`；结束后删除 junction、`tests/.tmp-e2e`、停止 4173。
- PowerShell 不支持 `&&`：逐条运行 `node --check <file>`；`git` 命令同样逐条运行。

## Review Focus（最易遗漏的 5 个风险与测试归属）

| 风险 | 必须保住的输入 / 失败点 | 测试归属 |
| --- | --- | --- |
| 1. 窄屏 quick-log | 320/390px 弹层搜索框、长名称、附近列表、错误文案不横向溢出；结果可点 | Task 1 e2e 320/390 块 |
| 2. 可记录性与弹层切换 | 已用尽、已设激活日但未激活的年卡不出现在搜索/本月/附近；参考地点始终可记录；quick-log → 详情滚动在顶部、焦点回详情关闭按钮；关闭丢弃附近结果 | Task 1 e2e 可记录性、切换与定位块 |
| 3. 设家 pending 生命周期 | 地图未就绪/失败时 pending 保留并可重试消费；离开地图清空；到达后菜单打开但不自动进入点选；提示条只在未设家时出现且页面只有一个按钮 | Task 2 e2e pending / 失败重试 / 320 块 |
| 4. 月份语义一致性 | 首页 3 项与 quick-log 5 项排除用尽年卡；「看全部」纯适宜月份（可含已用尽）；切换/chip 移除/清空/叠加/矩阵一致；当前月不写死 | Task 3 e2e 首页、筛选、矩阵与响应式块 |
| 5. 地图月份 + 跳转重置 | 地图 6 下拉布局 320/390 不溢出；计数分母仍 142；与 city/status 叠加；目标被月份筛掉时重置含 month；目标可见时保留；行程地图不受影响 | Task 4 e2e 筛选、跳转与响应式块 |

## 文件结构

- `assets/app.js`：共享月度/可记录性/推荐函数；`quick-log` 弹层渲染与事件；设家 pending 与「去设家」；首页「本月可去」；权益页月份筛选与路由参数；地图月份筛选与候选函数。
- `assets/styles.css`：就地补入 quick-log、`.home-hint`、`.month-block / .month-pick`、`.month-toggle-btn`、地图筛选面板 6 列/移动 3 行规则；不向文件末尾追加覆盖块。
- `tests/e2e.mjs`：新增独立「第三轮 UX 补全」测试段（放在 `file://` 块之前、`await browser.close()` 之前），使用新 context/page，不依赖前面测试页状态；同步 Task 4 涉及的 5 下拉硬编码断言。648+ 项。
- `tests/dataset.test.js`：仅 Task 5 更新缓存版本断言 v18。
- `sw.js`：Task 5 `CACHE_NAME = 'guanzhong-roam-2027-v18'`，`PRECACHE` 不变。
- `README.md`、`docs/screenshots/`：Task 5 同步功能说明、测试项数、缓存版本与截图。
- 不改：`assets/core.js`、`assets/data.js`、`assets/coords.js`、`assets/map-config.js`、`index.html`、`manifest.webmanifest`。

---

### Task 1: 记一笔选择器与共享月度/可记录性函数

**Files:**
- Modify: `assets/app.js`（新增共享函数、`ui.sheet` 新类型、`renderSheet`、`openAttraction`、首页按钮、点击/输入事件）
- Modify: `assets/styles.css`（弹层样式段）
- Test: `tests/e2e.mjs`（新增第三轮测试段第一块）

**Interfaces:**
- `currentMonth() -> number`：`Core.monthOfISO(Core.todayISO())`。
- `spotSuitableInMonth(a, month) -> boolean`：`monthInfoFor(a).months.indexOf(Number(month)) !== -1`。
- `canQuickLogSpot(a) -> boolean`：免费/付费参考地点恒为 `true`；年卡在 `Core.usageOf(a, state.visits).exhausted` 为 `true` 时返回 `false`；`getCardInfo()` 有 `activationDate` 且 `status === 'unactivated'` 时返回 `false`；其余 `true`。
- `monthPickList(limit) -> Array`：
  1. 年卡（`!isReferenceOpen(a)`）中适宜当前月且未用尽者，按 `(remaining||0)*gatePrice` 降序、`gatePrice` 降序、`id` 升序；
  2. 再按 `id` 升序追加适宜当前月的免费开放地点、付费参考地点；
  3. 取前 `limit` 项。
- `openQuickLog() -> void`：`ui.sheet = { type: 'quick-log', query: '', locating: false, nearby: null, notice: '' }`，`presentSheet({ focusSelector: '#quick-log-search' })`。
- `renderQuickLogSheet() -> string`：`sheetHeadHTML('第 03 册 · 权益台账', '记一笔', false, { afterTitleHTML: '<p class="sheet-sub">选一处今天去过的地方，接着记入园或到访。</p>' })` 起头，body 含搜索框 `#quick-log-search`（`type="search"`、`autocomplete="off"`、placeholder「搜地点、城市或标签」）+ `#quick-log-results`；无查询时先渲染「本月可去」`monthPickList(5)` 与「离我最近」区（含按钮 `data-action="quick-log-nearby"`、说明、状态/错误文本），有查询时渲染 `Core.filterAttractions(ALL_SPOTS, { query }, state.visits).filter(canQuickLogSpot).slice(0, 8)`。条目统一为 `<button type="button" class="quick-log-item" data-action="open-attraction" data-id="…">`，含名称、类型标签（复用 `ledgerTypeTag`）与「城市 · 区县」；距离条目附「约 X km」。
- `syncQuickLogResults() -> void`：只替换 `#quick-log-results` 的 `innerHTML`（不重绘搜索框，保持输入焦点）；`syncQuickLogNearbyButton()` 更新定位按钮 `disabled` 与文案「正在定位…」。
- `openAttraction(id, opts)` 新增可选 `opts.resetScroll`：为真时调用 `presentSheet({ keepScroll: false, focusSelector: '.sheet-close' })`（现有调用不传时行为不变）。
- 首页按钮 `data-action="open-quick-log"`，删除 `openFirstPick()` 与 `case 'open-first-pick'`；保留 `topPickList()`。
- 事件：`case 'open-quick-log'` → `openQuickLog()`；`case 'quick-log-nearby'` → `startQuickLogNearby()`；`case 'quick-log-clear'` → 清空 `ui.sheet.query`、重绘结果并聚焦 `#quick-log-search`；输入监听 `t.id === 'quick-log-search'` 时写 `ui.sheet.query = t.value` 并 `syncQuickLogResults()`；`case 'open-attraction'` 中当 `ui.sheet && ui.sheet.type === 'quick-log'` 时调用 `openAttraction(id, { resetScroll: true })`。
- `startQuickLogNearby()`：无 `navigator.geolocation` 或 `getCurrentPosition` 时写 `ui.sheet.notice = '当前浏览器不支持定位，请用搜索或本月可去。'` 并重绘；否则 `locating=true`，调用 `getCurrentPosition(ok, err, { timeout: 10000, maximumAge: 0, enableHighAccuracy: false })`，成功用 `Core.wgs84ToGcj02` 转点后对 `ALL_SPOTS.filter(canQuickLogSpot)` 中有坐标者用 `Core.distanceKm` 排序取前 5 存 `ui.sheet.nearby = { point, items }`；失败按 `err.code` 映射：1「定位权限被拒绝，请在浏览器地址栏允许定位后再试。」、2「暂时无法获取位置，请稍后再试。」、3「定位超时，请重试，或直接用搜索。」，其他「定位失败，请用搜索或本月可去。」；回调前校验 `ui.sheet && ui.sheet.type === 'quick-log'`，弹层已关则丢弃。
- CSS：`.quick-log-*` 就地加在弹层/详情样式附近；窄屏单列、`min-height:44px` 条目、长名称换行不溢出；`prefers-reduced-motion` 不新增动画。

- [ ] **1.1 写新增 e2e 断言（RED）**

在 `tests/e2e.mjs` 的 `file://` 块之前新建「第三轮 UX 补全」块：独立 context（viewport 390×844，`freezeNowScript` + `geoMockScript`），断言：
- 首页按钮文本「记下今天这一笔」、`data-action="open-quick-log"`；点击后 `#sheet[open]`、标题「记一笔」、`#quick-log-search` 获得焦点、不存在 `#log-visit-form`（不是直接打开某详情）。
- 默认结果 `.quick-log-item` 恰为 5 项；每项 id 在 `CARD_DATA` 中查得且 `bestMonths` 含 12；年卡项（id≤100）无 `limit === used` 用尽；参考地点排在所有年卡之后；首页「高价值待打卡」仍 3 项。
- 搜索「陕西历史博物馆」：结果 1 项含「免费开放地点」；点击后 `#sheet-title` 文本为「陕西历史博物馆」、`#log-visit-form` 可见、`.sheet-body`.scrollTop === 0；Esc 关闭后焦点回首页触发按钮。
- 可记录性：在页面内选一个 12 月适宜、`cardPrice === 0` 的年卡权益，写足 `limit` 条到访记录后重载；搜索该名称无结果并出现空态与 `[data-action="quick-log-clear"]`；点清空后输入框为空且恢复默认 5 项；同页搜索 201 仍可打开详情与 `#log-visit-form`。
- 定位：`__geoMock.mode='success'` 点 `quick-log-nearby` 后附近结果最多 5 项、每项文本含「约 」与「km」、距离升序；关闭弹层重开无附近结果（未持久化）；`__geoMock.mode='error'` 设 `code=1` 再点出现「权限被拒绝」提示；`mode='missing'` 时按钮禁用或提示不支持。
- 320px：打开弹层、搜索长名称地点，页面 `scrollWidth <= clientWidth + 1`，弹层 body 无横向溢出，条目按钮高度 ≥44px；打开后 Tab 焦点不逃出弹层。

运行 `node tests/e2e.mjs`，确认新增断言失败（按钮 action 仍为 `open-first-pick`、无 `#quick-log-search`）。

- [ ] **1.2 实现共享函数、弹层与样式**

按 Interfaces 增加函数、`renderSheet` 分支、事件与 CSS；删除 `openFirstPick` 及旧 action；确保搜索输入不触发整页 `render()`。逐条 `node --check assets/app.js tests/e2e.mjs`。

- [ ] **1.3 运行测试并提交**

运行 `node tests/dataset.test.js`、`node tests/e2e.mjs` 全部通过；`git restore docs/screenshots`；`git add assets/app.js assets/styles.css tests/e2e.mjs`；`git commit -m "feat: 记一笔改为搜索与附近选择器"`。

---

### Task 2: 设家引导与地图家菜单 pending

**Files:**
- Modify: `assets/app.js`（`ui.pendingHomeMenu`、`renderBenefitResults`、`matrix-hint`、点击事件、`syncMapPage`、`teardownMapPage`）
- Modify: `assets/styles.css`（权益页提示条样式与响应式）
- Test: `tests/e2e.mjs`（第三轮测试段第二块）

**Interfaces:**
- `ui.pendingHomeMenu = false`（内存）。
- 权益页提示：`renderBenefitResults()` 返回 HTML 最前面，当 `!Core.normalizePlacePoint(state.home)` 时插入
  `<div class="home-hint" role="note"><p>还没设家：设家后可按距离看分布，也能用「离我最近」找附近地点。</p><button class="btn btn--ghost home-hint-btn" type="button" data-action="go-set-home">去设家</button></div>`。
  未设家时该页面只存在这一个 `data-action="go-set-home"` 按钮；`benefitsMatrixHTML` 的未设家 `matrix-hint` 改为纯说明「尚未设家，距离仅按「未设家」一列显示；点上方「去设家」后可按 7 个距离档查看分布。」，不再含按钮。
- 事件 `case 'go-set-home'`：`ui.pendingHomeMenu = true; navigate('map');`。
- `consumePendingHomeMenu(page)`：`ui.pendingHomeMenu` 为真且 `mapCtl.status === 'ready'` 且存在 `#map-home-menu` 时，清 pending，设 `ui.mapView.mode = 'benefits'`、`ui.mapView.homeMenuOpen = true`、`ui.mapView.pickMode = null`，调用 `syncMapPage({ fit: false })` 使菜单渲染，然后把焦点移到 `#map-home-menu` 内第一个 `.map-home-menu-item`（若存在）。在 `syncMapPage` 的 ready 分支完成现有同步后调用。
- `teardownMapPage()` 增加 `ui.pendingHomeMenu = false;`（与 `pendingMapAttractionId` 清理同处）。地图未就绪/失败时 `syncMapPage` 提前返回，pending 保留；重试就绪后消费。
- 样式 `.home-hint` 沿用纸条提示视觉，左右不超出内容区；320/390 允许换行，按钮 `min-height: 44px`；不新增动画。

- [ ] **2.1 写设家引导 e2e 断言（RED）**

在第三轮测试段追加独立移动/桌面 context：
- 默认未设家进入 `#/benefits`：`.home-hint` 可见、文本含「还没设家」与「去设家」，可见 `[data-action="go-set-home"]` 数量为 1；切到「月份 × 距离」后 `.home-hint` 仍在、按钮仍为 1、`.matrix-hint` 文本含「尚未设家」且内部无按钮。
- 点击「去设家」：hash 变为 `#/map`；地图 stub 就绪后 `#map-home-menu` 可见（`hidden === false`）、`RoamApp.mapView.mode === 'benefits'`、`homeMenuOpen === true`、`pickMode === null`、`pendingHomeMenu === false`；焦点位于 `#map-home-menu` 内；菜单文本含「在地图上选点」「用当前位置设为家」。点菜单外关闭菜单；离开地图再进入不自动打开。
- pending 清理：点击「去设家」后立刻 `RoamApp.setRoute('benefits')`（地图未就绪或离开），断言 `pendingHomeMenu === false`；随后重新进图不弹菜单。
- 失败/重试保留：用现有 stub 失败/离线方式让首次进图失败，断言 `pendingHomeMenu === true` 且菜单隐藏；恢复并点 `#map-fallback [data-action="map-retry"]` 出图后菜单自动打开且 pending 清零（若现有离线机制要求网络事件，按现有 e2e 离线块方式组织）。
- 已设家：写入一个 `home` 点并重载后进入权益页，无 `.home-hint`、无 `go-set-home`。
- 390px 与 320px 权益页（提示条可见）均无横向溢出，提示条左右在容器内，按钮高度 ≥44px 且可点击。

运行 e2e 确认失败（无 `.home-hint` / `go-set-home`）。

- [ ] **2.2 实现提示条、pending 与样式**

按 Interfaces 实现；确认菜单原有键盘/点击外部/Esc 行为不受影响；`node --check assets/app.js tests/e2e.mjs`。

- [ ] **2.3 运行测试并提交**

`node tests/e2e.mjs` 全通过；`git restore docs/screenshots`；`git add assets/app.js assets/styles.css tests/e2e.mjs`；`git commit -m "feat: 权益页增加设家引导并直达地图家菜单"`。

---

### Task 3: 首页「本月可去」与权益页「只看本月」

**Files:**
- Modify: `assets/app.js`（`defaultFilters`、`FILTER_FIELDS`、`activeFilterEntries`、`hasActiveFilters`、`renderBenefits`、`renderBenefitResults`、`renderHome`、`applyRoute`、点击委托、`syncBenefitFilterChrome`）
- Modify: `assets/styles.css`（首页本月区块、月份开关与响应式）
- Test: `tests/e2e.mjs`（第三轮测试段第三块）

**Interfaces:**
- `defaultFilters()` 增加 `month: 'all'`；`FILTER_FIELDS` 追加 `{ key: 'month', label: '适宜月份', def: 'all' }`；`activeFilterEntries()` 对 `month !== 'all'` 输出 `text = value + ' 月'`；`hasActiveFilters()` 增加 `f.month !== 'all'`。
- `benefitFilteredSpots() -> Array`：`Core.filterAttractions(ALL_SPOTS, ui.filters, state.visits)` 后，若 `ui.filters.month !== 'all'` 再按 `spotSuitableInMonth(a, Number(ui.filters.month))` 过滤。`renderBenefitResults()` 与 `renderBenefits()` 的 `initialCount` 都使用它；待用免费价值仍只累加其中年卡免费项的 `remaining * gatePrice`。
- 权益页 `.filter-tools` 内、`#benefit-filter-toggle` 之前加 `<button class="month-toggle-btn" type="button" data-action="benefit-month-toggle" aria-pressed="…">只看本月</button>`（启用时文案 `只看本月 · ${currentMonth()} 月`、`is-active` 类）；`syncBenefitFilterChrome()` 同步该按钮的 `aria-pressed`、文本与类（基于 `ui.filters.month === String(currentMonth())`）。
- 事件 `case 'benefit-month-toggle'`：当前已是本月则设 `'all'`，否则设 `String(currentMonth())`；调用 `syncBenefitFilterChrome()` 与 `syncBenefitResults()`。现有 `remove-filter` / `clear-filters` 恢复 `month: 'all'` 后同样刷新按钮。
- 空态文案（`!filtered.length`）追加「若启用了『只看本月』，可移除该条件或放宽其他筛选。」
- 首页：`renderHome()` 计算 `monthPicks = monthPickList(3)`；当非空时在 `.home-grid` 之后、`.city-shelf` 之前插入
  `<section class="folio month-block" aria-labelledby="month-picks-title">`：标题「本月可去」，副标题 `${currentMonth()} 月适宜游玩，先看还没用尽的年卡权益。`，链接按钮 `<button class="link-btn" type="button" data-action="go-month-benefits">看全部</button>`，列表 `.month-picks` 内每项 `<button class="month-pick" type="button" data-action="open-attraction" data-id="…">`：名称、`城市 · 区县`、`ledgerTypeTag(a)`、`本月` 小标（`.season-flag`）；右侧：年卡 `+¥{round2(gatePrice-cardPrice)}` 与 `还剩 {remaining} 次`；免费开放地点显示「免费开放地点」；付费参考地点显示 `参考 ¥{money(gatePrice)}`。全部动态值 `esc()`。
- 事件 `case 'go-month-benefits'`：`navigate('benefits', { month: currentMonth() })`；`applyRoute` 增加 `if (opts.month) { ui.filters = defaultFilters(); ui.filters.month = String(opts.month); }`（放在 `opts.city` 块之后）。
- CSS：`.month-block` 沿用 folio/paper 卡片样式，列表行与首页 `.pick-row` 视觉一致；320/390 单列换行、不溢出；`.month-toggle-btn` 与现有 `.filter-toggle` 同高（≥44px 触控），active 用朱砂/金强调。不新增字体或动画依赖。

- [ ] **3.1 写本月 e2e 断言（RED）**

追加独立 context（390×844，冻结 12 月）：
- 首页：`.month-block` 存在且 DOM 中位于 `.home-grid` 之后、`.city-shelf` 之前；标题「本月可去」、副标题含「12 月」；`.month-pick` 恰好 3 项；每项 id 的 `bestMonths` 含 12，年卡项均未用尽，参考项只出现在年卡项之后；每项含名称、类型标签或「本月」标记；「看全部」按钮存在。
- 从首页点「看全部」：路由到 `#/benefits`，`.month-toggle-btn[aria-pressed="true"]` 文本含「12 月」，`.filter-chip` 文本含「适宜月份 12 月」，结果数 `data-result-count` 等于页面内 `CARD_DATA` 全部 142 项中 `bestMonths` 含 12 的项数；摘要 `年卡/免费地点/付费地点` 分项之和等于结果数；待用免费价值只按筛选后的年卡免费项重算比对（可用 localStorage 造 1 条已用记录后核对）。
- 开关与 chip：点 `.month-toggle-btn` 关闭 → `aria-pressed="false"`、无月份 chip、结果 142；再打开 → 结果回到 12 月数量；点月份 chip 上的移除 → 结果 142 且按钮 `aria-pressed="false"`；再开启后点「清空筛选」→ 142、按钮关闭。
- 叠加：开启本月后选城市「西安」与状态「未使用」，结果中每项 `city==='西安'`、合适 12 月、年卡未使用；数量与页面内计算一致；切到「月份 × 距离」后仍有 12 行且所有 `.mx-chip` 的 id 均适宜 12 月。
- 空态：开启本月后搜索一个不存在的词 → 空态文本含「只看本月」提示与清空按钮；点清空恢复 142。
- 390px 与 320px 首页本月区块、权益页开关/筛选工具条/chips 无横向溢出；`.month-toggle-btn` 高度 ≥44px；首页本月条目可键盘 Enter 打开详情、焦点回焦正常。

运行 e2e，确认新增断言失败（无 `.month-block` / 开关）。

- [ ] **3.2 实现首页区块、月份筛选与样式**

按 Interfaces 实现；确保 `syncBenefitFilterChrome` 同时更新开关，`remove-filter`/`clear-filters` 后开关状态正确；`node --check assets/app.js tests/e2e.mjs`。

- [ ] **3.3 运行测试并提交**

`node tests/e2e.mjs` 全通过；`git restore docs/screenshots`；`git add assets/app.js assets/styles.css tests/e2e.mjs`；`git commit -m "feat: 首页新增本月可去并支持权益只看本月"`。

---

### Task 4: 地图「适宜月份」筛选

**Files:**
- Modify: `assets/app.js`（`ui.mapView.month`、`mapCandidates`、`renderMapPage`、`mapPanelFilterCount`、`syncMapFilterUI`、筛选变更处理、`map-clear-filters`、`focusAttractionOnMap`、四处 `selectMapAttractions` 调用、空态文案）
- Modify: `assets/styles.css`（地图筛选面板列数与响应式）
- Test: `tests/e2e.mjs`（同步现有 5 下拉硬编码断言 + 第三轮测试段第四块）

**Interfaces:**
- `ui.mapView` 增加 `month: 'all'`；`mapCandidates() -> Array`：`ui.mapView.month === 'all'` 时返回 `ALL_SPOTS`，否则 `ALL_SPOTS.filter(spotSuitableInMonth(a, Number(ui.mapView.month)))`。
- `renderMapPage()` 的 `#map-filter-panel` 末尾追加 `<label class="map-select-wrap"><span class="visually-hidden">适宜月份</span><select id="map-filter-month" data-map-filter="month" aria-label="按适宜月份筛选">…</select></label>`，选项 `全部月份`（value `all`）+ `1 月`…`12 月`（value `'1'`…`'12'`），当前值 selected。
- `mapPanelFilterCount(mv)` 增加 `mv.month !== 'all'`；`syncMapFilterUI` 的同步 key 列表加入 `'month'`；筛选变更 key 白名单加入 `'month'`；`map-clear-filters` 增加 `ui.mapView.month = 'all'`。
- `focusAttractionOnMap(id)`：可见性检查使用 `Core.selectMapAttractions(mapCandidates(), state.visits, mv)`；不可见重置列表追加 `mv.month = 'all'`。
- 权益地图四处 `Core.selectMapAttractions(ALL_SPOTS, state.visits, …)` 改为 `mapCandidates()`；计数仍显示 `显示 N / 142 处地点`。
- 地图空态文案追加「月份」；行程地图逻辑与计数不变，筛选面板在 trips 模式保持隐藏。
- CSS：桌面 `.map-filter-panel` 由 5 列改 6 列一行；移动端保持 2 列（现 5 项为 3 行，6 项正好 3 行）；检查面板高度不与工具栏重叠，320/390 不溢出。

- [ ] **4.1 同步现有地图断言并写月份 e2e（RED）**

- 把 `tests/e2e.mjs` 中所有写死 5 个筛选下拉的断言更新为 6 个（加入 `map-filter-month`）：桌面面板 5 列→6 列、移动端下拉 id 列表、`radius`/`panel` 面板字段与 `mapPanelFilterCount` 相关文案；不要放宽其他行为断言。用 grep `map-filter-|cols === 5|selects === 5` 定位全部位置（当前已知至少含 733、757、776–777、815、2910、2929、3379、3394、4352 行附近），确保面板 select 数、移动端 2 列 3 行与 320/390px 断言同步更新。
- 新增独立地图 context（桌面 1280×900 + 移动 390×844 + 320×568，`freezeNowScript` + `mapStubScript`）：地图就绪后打开筛选面板，`#map-filter-month` 存在且选项文本依次为 `全部月份, 1 月, …, 12 月`，默认值 `all`。
- 选 `12`：`#map-count` 为 `显示 N / 142 处地点`（N = 页面内 `CARD_DATA` 全部 142 项中 `bestMonths` 含 12 的项数），`activeCounts().benefitPins === N`，可见 `.map-pin` 的 id 集合全部适宜 12 月；筛选按钮文案为 `收起筛选 · 1`。再选城市「西安」得到交集数量并核对。选 `7` 时集合与 12 月不同且按数据计算匹配。
- 空态与清除：选月份 + 在 `#map-search` 输入不存在词 → `#map-empty` 可见且文案含「月份」；点 `#map-empty [data-action="map-clear-filters"]` → 月份回到 `all`、结果 142、按钮计数为 0。
- 跳转重置：在地图设月份 7（先切到不合适的目标，从 `CARD_DATA` 取一个 `bestMonths` 不含 7 的权益；另取一个含 7 的权益）→ 回权益页打开不含 7 的权益详情点「在地图上看」→ 回地图后 `month === 'all'`、目标选中且 `#map-card` 可见；重复时把地图月份设为含目标的月份 → 跳转后该月份保留且目标仍选中。已有 pending/已挂载往返断言保持通过。
- 行程地图：筛选面板在 `trips` 模式下不可见，切换行程不受月份值影响（计数仍为 `行程地图 · N 站`）。
- 移动 390/320：打开筛选面板后 6 个下拉可见、面板宽度在手势区/视口内、`scrollWidth <= clientWidth + 1`、面板不溢出，按钮高度保持现有标准。

运行 e2e，确认新增断言失败（无 `#map-filter-month`）。

- [ ] **4.2 实现地图月份筛选与样式**

按 Interfaces 实现；确认 `syncMapFilterUI` 在重绘/重进后回填月份；`node --check assets/app.js tests/e2e.mjs`。

- [ ] **4.3 运行测试并提交**

`node tests/e2e.mjs` 全通过；`git restore docs/screenshots`；`git add assets/app.js assets/styles.css tests/e2e.mjs`；`git commit -m "feat: 地图筛选新增适宜月份"`。

---

### Task 5: 缓存 v18、文档、截图与全量收尾

**Files:**
- Modify: `sw.js`、`tests/dataset.test.js`、`README.md`、`docs/screenshots/`
- Test: `tests/dataset.test.js`、`tests/core.test.js`、`tests/e2e.mjs`

**Interfaces:**
- `sw.js`：`var CACHE_NAME = 'guanzhong-roam-2027-v18';`，`PRECACHE` 14 项不变。
- `tests/dataset.test.js` 缓存断言改为 v18，并断言 `sw.js` 不残留 v17 / v16 / v15 / v14。
- README：首页「记一笔」选择器（搜索/本月/附近，定位只在主动点击时触发、不持久化）、设家提示条与自动展开家菜单、首页本月可去（排除用尽年卡）、权益只看本月与 chip/清空、地图 6 个筛选含适宜月份、缓存 v18、e2e 最终项数与 docs 树新增本轮 spec/plan。保留非官方声明、统计口径、字体合计 <1 MB、截图列表。
- 截图：由最终一次完整 e2e 生成标准截图；4 张真实高德地图截图按既有真实冒烟方式重拍（不读取/打印 `assets/map-config.js`；若网络/凭据不可用，在交付说明明确标注未重拍，不伪造）。新增按钮/区块涉及的 `desktop-home.png`、`mobile-home.png`、`desktop-benefits.png`、`mobile-benefits.png`、`mobile-map.png`、`mobile-map-card.png`、`desktop-map.png` 等一并刷新。

- [ ] **5.1 更新缓存与断言（RED）**

先改 `tests/dataset.test.js` 期望 v18 并拒绝 v14–v17；运行 `node tests/dataset.test.js` 确认失败（当前 v17）。

- [ ] **5.2 升缓存、核对字体覆盖并同步 README**

改 `sw.js`；运行 `node tests/dataset.test.js`、`node tests/core.test.js` 通过。核对本任务新增的全部界面文案（含 quick-log 搜索/本月/附近/错误提示、设家提示、首页本月区块、只看本月、地图月份筛选选项与空态）用字是否都已在当前字体子集覆盖范围内：提取新增文案中不在本轮改动前 `index.html` / `manifest.webmanifest` / `assets/*.js` 字符集内的字符并逐个核对（或等价的字体字符表检查），并避开已知原字体不含的 `嵕 浐 鄠` 等字；若确需子集外字符，只重新子集化现有两份 `assets/fonts/*.woff2`，保留 OFL 与族名，合计 < 1 MB，并同步 `tests/dataset.test.js` 体积断言与 README；若全部覆盖，在报告与 README 记录“未重新子集化，字体体积不变”。更新 README。

- [ ] **5.3 全量 e2e 与截图**

建立 junction、启动 4173，运行 `node tests/e2e.mjs` 至全部通过，记录最终检查总数并回填 README；真实高德冒烟并重拍地图截图；清理 junction、`tests/.tmp-e2e`、停止服务。`node --check` 覆盖改动脚本。

- [ ] **5.4 提交**

`git add sw.js tests/dataset.test.js README.md`（如重新子集化则显式加入两份 `assets/fonts/*.woff2` 路径），再显式加入实际更新的截图文件路径（不用 `-A` / 通配符）；`git commit -m "chore: 升级缓存至 v18 并同步第三轮文档截图"`。
