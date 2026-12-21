# 第四轮打磨 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成第四轮全部剩余优化（地图键盘 roving tabindex、移动端地图搜索常驻、权益明细排序、金额千分位、高德开放时间、POI 名称清理与上一轮小项修复），保持地图不聚合，更新缓存到 v19 并发布。

**Architecture:** 继续零构建静态站。数据层先清理 `coords.js` 名称并用一次性高德 `PlaceSearch` 脚本回填 `data.js` 的 `amapHours`；`Core.money` 全局加千分位；地图、权益、quick-log 的交互改动集中在 `assets/app.js` 与 `assets/styles.css`，测试集中在 `tests/e2e.mjs` / `tests/core.test.js` / `tests/dataset.test.js`。全部任务完成后做整分支审查、合并 `main` 并推送 `origin/main`。

**Tech Stack:** 原生 HTML / CSS / 经典脚本；Node.js 运行 dataset/core 测试与 Playwright e2e；一次性本机浏览器脚本调用高德 `AMap.PlaceSearch`。

**Spec:** `docs/superpowers/specs/2026-12-22-fourth-round-polish.md`

## Global Constraints

- 零构建、无框架、无新运行时依赖；启动时不新增网络请求。高德 `PlaceSearch` 只用于一次性数据采集脚本，运行时只读静态 `amapHours`。
- **不做地图聚合 / 聚类**；不加载 `AMap.MarkerCluster`，142 项仍各渲染一个 `.map-pin`。
- 不读取、不打印、不暂存、不提交 `assets/map-config.js`；采集脚本不输出 Key / 安全密钥 / 含 Key 的 URL；禁止 `git add -A` / `git add -f`；只按明确路径暂存。
- 年卡统计口径不变：`getStats`、总览、行囊总账、待用免费价值、行程金额只算 100 项年卡权益；免费/付费参考地点只记到访。
- `localStorage['guanzhong-roam-v1']`、`schemaVersion: 1`、`catalogVersion: '2027.3'` 不变；新增 UI 状态（`activePinId`、`ledgerSort`）只在内存，不写入存储或导出。
- 142 项候选（100 年卡 + 24 免费 + 18 付费）；界面只出现月份与「本月 / 本月推荐 / 只看本月」，不出现「季节 / 当季 / 春秋」；称谓统一「免费开放地点」「付费参考地点」。
- 动态文本进入 HTML 前经 `esc()` / `Core.escapeHTML`（含 `amapHours` 自由文本）；损坏 / 非法数据不得破坏页面。
- 保留现有 DOM ID、`data-action`、`aria-*`、折叠状态、焦点回焦、`prefers-reduced-motion`、`:focus-visible`、`file://` 回退、高德 Logo / 版权 / 审图号默认可见。
- 313–318 票价 / 预约保持「未经官方页面核验」，高德接口不提供该字段，不编造。
- 新文案优先复用现有字体子集；确需子集外字符时只重新子集化两份 woff2，保留 OFL 与族名，合计 < 1 MB 并同步断言与 README。
- 固定测试日期 2026-12-19（12 月）；新增排序 / 日期期望值从页面 `CARD_DATA`、`RoamApp.state.visits` 与 `COORDS` 计算，不写死未核对的数字。
- 每个任务单独提交；e2e 会重写 `docs/screenshots/`，Task 1–6 提交前用 `git restore docs/screenshots` 还原，截图统一在 Task 7 刷新。
- 不触碰既有未跟踪文件 `docs/ai-upgrade-check-prompt.md`；临时脚本放 `.superpowers/` 或系统临时目录并在结束时清理。

### 测试环境

- Node：`C:\Users\Administrator\.config\opencode\tools\node\node.exe`（下文简写 `node`）；git：`C:\Program Files\Git\cmd\git.exe`；bash：`C:\Program Files\Git\bin\bash.exe`。
- e2e 前建立 junction（已存在则跳过）：`cmd /c mklink /J tests\node_modules "C:\Users\Administrator\.config\opencode\node_modules"`。
- 启动服务：`node server.js --port 4173`（后台），运行 `node tests/e2e.mjs`；结束后删除 junction、`tests/.tmp-e2e`、停止 4173 进程。
- PowerShell 不支持 `&&`：逐条运行命令。基线测试：dataset PASS、core 57、e2e 755。

## Review Focus

| 风险 | 必须保住的输入 / 失败点 | 测试归属 |
| --- | --- | --- |
| 1. 高德时段错配到别的地点 | 归一化名称必须完全相等；同名多候选取离 `coords` 最近；`(售票处)` 等附加值 POI 拒绝；未匹配保持 `null` 与兜底文案 | Task 1 采集脚本报告 + dataset / e2e |
| 2. 地图键盘焦点丢失 / 多停靠点 | 142 图钉仅 1 个 `tabindex="0"`；方向键按半平面评分；Home/End；Enter 开卡；筛选使焦点图钉消失后不落到 body | Task 3 e2e 键盘块 |
| 3. 移动地图工具条挤压 / 溢出 | 390/320 折叠态搜索常驻、城市隐藏、面板隐藏、无横向溢出、不遮舞台；展开后 6 下拉 2 列 3 行；桌面不变 | Task 4 e2e 响应式块 |
| 4. 排序破坏焦点 / 统计 / 矩阵 | 桌面表头重绘后焦点回同一按钮；移动下拉不重绘；筛选摘要 / 待用免费价值 / 矩阵不变；离页重置、不落盘 | Task 5 e2e 排序块 |
| 5. 千分位与高德原文的全局回归 | 金额仅显示变化、负数 / 小数边界正确；`amapHours` 长文本转义、自动换行、无 null 字样；320/390 卡片在 dock 之上 | Task 2 core+e2e；Task 1 e2e 长文本块 |

## 文件结构

- `assets/coords.js`：清理 13 个 POI `name` 的 `(暂停开放)` 后缀。
- `assets/data.js`：138 项新增 `amapHours` / 来源 `hoursNote`；4 项官方核验保持（并补 `amapHours: null`）。
- `assets/core.js`：仅改 `money()` 的千分位显示。
- `assets/app.js`：`spotHoursText` 高德原文回退；地图 roving tabindex / 方向键；移动端搜索布局相关（多半 CSS）；`ui.ledgerSort`、排序 helper、表头/移动下拉/事件/焦点/播报；`monthPickList`、`applyRoute` 小修；删除 `reservedText()`。
- `assets/styles.css`：地图图钉 `:focus-visible`、移动端搜索常驻 / 工具条网格、排序按钮与移动下拉、高德长时段换行、quick-log 状态 `:focus` 轮廓。
- `tests/core.test.js`：`Core.money` 千分位边界。
- `tests/dataset.test.js`：坐标名称清理、`amapHours` schema、缓存 v19、PRECACHE 14 项解析断言。
- `tests/e2e.mjs`：金额、高德时段、地图键盘、移动搜索、排序、小项清理与响应式回归。
- `sw.js`、`README.md`、`docs/screenshots/`、可选 `assets/fonts/*.woff2`（仅缺字时）。
- 不改：`index.html`、`manifest.webmanifest`、`assets/map-config.js`、导入导出格式。新增规格与计划进 `docs/superpowers/specs|plans/`。

---

### Task 1: 高德开放时间数据、坐标名称清理与展示

**Files:**
- Modify: `assets/coords.js`、`assets/data.js`、`assets/app.js`（`spotHoursText` 及必要时样式）、`assets/styles.css`（长原文换行）、`tests/dataset.test.js`、`tests/e2e.mjs`

**Interfaces:**
- 坐标清理：`assets/coords.js` 中 id 9、18、22、23、36、39、52、55、62、63、64、65、81 的 `name` 去掉 `(暂停开放)` 后缀（保留其余文字、坐标、`precision`）；全部 142 个 coordinate `name` 不含 `暂停开放`。
- 数据字段：142 项均有自有属性 `amapHours`（`string | null`）。4 项官方核验 201 / 301 / 306 / 308 的 `openTime` / `closeTime` / `hoursNote` 不变并令 `amapHours: null`。其余 138 项保持 `openTime: null, closeTime: null`，`amapHours` 为高德 `opentime2` 去首尾空白后的原文（空串为 `null`），`hoursNote` 取以下二选一：
  - `amapHours` 非空：`'来源：高德地图 POI，仅供参考；以景区官方公告为准。'`
  - `amapHours` 为空：`'高德地图未收录具体时段；开放时间以景区官方公告为准。'`
- `spotHoursText(a)`：现有 `openTime && closeTime` 分支优先（含 `全天开放`）；否则若 `a.amapHours` 为非空字符串返回 `a.amapHours`；否则返回 `'以官方公告为准'`。详情 `hoursFactHTML` 与地图预览卡 `hoursHTML` 继续共用它并 `esc()` `hoursNote`。
- 一次性采集脚本（不提交，放 `.superpowers/` 或系统临时目录）：
  1. 启动本地 4173 服务，用 Playwright 加载真实 `http://127.0.0.1:4173/#/map`（不注入替身），等 `window.AMap && window.AMap.Map && document.querySelector('.map-pin')`。
  2. 在 `page.evaluate` 内 `AMap.plugin('AMap.PlaceSearch', ...)`，对除 201/301/306/308 外的 138 项逐个查询：`city` 取 `data.city`，`citylimit: true`，`extensions: 'all'`，`pageSize: 5`；候选查询词依次为清理后的 `coords[String(id)].name`、`data.name`、`data.shortName`（去重，最多 3 个）。
  3. 归一化（POI 名与查询词同样处理）：`String(s).normalize('NFKC').toLowerCase()`，去掉空白与 `()（）·《》-` 等标点，循环去掉末尾通用后缀 `景区 / 风景区 / 旅游区 / 文化旅游景区 / 生态文化旅游景区 / 国家森林公园 / 国家地质公园 / 森林公园 / 博物馆 / 博物院 / 纪念馆`。仅归一化后完全相等才接受。多个同名候选时用坐标算直线距离（Haversine，可参考 `Core.distanceKm` 公式）取最近；某查询词无匹配再试下一个；全部无匹配记 `null`。不打印/记录任何 Key、配置对象或含 Key URL。
  4. 逐条间隔约 200ms；请求失败重试一次；记录每个 id 的 `{matchedName, amapHours}` 到临时 JSON；统计成功 / 无 `opentime2` / 未匹配数量写入报告。
  5. 只把 `amapHours` 与 `hoursNote` 写回对应条目，保留 `data.js` 格式、其他字段与原 4 项官方数据；运行 `node --check assets/data.js`。
- 样式：高德原文较长，确保 `.detail-fact--hours strong` / `.detail-fact--hours small` 与 `.map-card-hours-text` 允许换行（`overflow-wrap:anywhere` / `word-break:break-word` 按现有模式），320/390 不横向溢出；地图卡内部滚动保持按钮可达、卡片仍在 dock 之上。

- [ ] **1.1 写失败测试（RED）**
  - `tests/dataset.test.js`：断言 142 个 coordinate `name` 不含 `暂停开放`；142 项均有 `amapHours` 且为 string|null；4 项官方条目 `openTime/closeTime/hoursNote` 与原来一致；其余 138 项 `openTime === null && closeTime === null`；`hoursNote` 为上述来源说明之一且与 `amapHours` 空/非空一致；若至少有 1 项 `amapHours` 非空，断言非空数 > 0。
  - `tests/e2e.mjs`：把现有写死「开放时间以官方公告为准（本册未收录经核验的具体时段）。」/特定时段文案的断言改为从页面 `CARD_DATA` 动态计算期望（与 `spotHoursText` 同规则）；新增独立 e2e 块（390×844 或复用上下文）：从 `CARD_DATA` 找一条 `amapHours` 非空的地点与一条 `amapHours === null` 且非官方 4 项的地点；前者打开详情与地图预览卡断言显示 `amapHours` 原文 + 新来源说明且无 null/undefined，后者断言显示「以官方公告为准」；再用页面内最长 `amapHours` 的条目在 320 / 390px 打开详情与地图卡断言不横向溢出、卡片仍在 dock 之上。
  - 运行 `node tests/dataset.test.js`、`node tests/e2e.mjs` 确认新断言失败。
- [ ] **1.2 清理坐标名称并采集数据**
  - 编辑 `assets/coords.js` 13 个名称；运行临时采集脚本得到真实数据 JSON；把 `amapHours` / `hoursNote` 写入 `assets/data.js`；若采集失败/未匹配，保持 null 与兜底说明，不编造；检查 4 项官方数据未被覆盖。
- [ ] **1.3 实现 `spotHoursText` 与长文本样式**
  - 按 Interfaces 修改 `assets/app.js`、`assets/styles.css`；所有动态文本 `esc()`。运行 `node --check assets/app.js assets/data.js assets/coords.js tests/e2e.mjs`。
- [ ] **1.4 运行测试并提交**
  - 运行 `node tests/dataset.test.js`、`node tests/e2e.mjs` 全通过；`git restore docs/screenshots`；清理临时脚本/服务/junction；`git add assets/coords.js assets/data.js assets/app.js assets/styles.css tests/dataset.test.js tests/e2e.mjs`；`git commit -m "feat: 清理暂停开放 POI 名称并接入高德开放时间"`。报告记录成功 / 无时段 / 未匹配数。

---

### Task 2: 金额千分位

**Files:**
- Modify: `assets/core.js`、`tests/core.test.js`、`tests/e2e.mjs`

**Interfaces:**
- `Core.money(n)` 返回值：原有 2 位四舍五入 / 整数无小数 / 去尾零规则不变，仅整数部分插入千分位逗号，负数保留 `-`。例：`200 → "200"`、`10104.1 → "10,104.1"`、`1234.5 → "1,234.5"`、`1000000 → "1,000,000"`、`999.99 → "999.99"`、`0.5 → "0.5"`、`-1234.5 → "-1,234.5"`。
- 只改显示；不改变任何状态数值、导出 JSON、计算函数。

- [ ] **2.1 写失败测试（RED）**
  - `tests/core.test.js` 增加上述 `Core.money` 断言并更新旧的金额字符串期望；运行 `node tests/core.test.js` 确认成功断言失败。
- [ ] **2.2 实现千分位并更新 e2e 金额期望**
  - 修改 `assets/core.js` 的 `money`：对 `Math.abs(v)` 的整数部分用正则插入逗号，负数加回 `-`。
  - 用 grep 找出 `tests/e2e.mjs` 全部金额断言（如 `¥10104.1 → ¥10,104.1`、`¥3038.7 → ¥3,038.7`，以及票根 / 行程 / 详情 / 地图卡 / Toast 等），逐项按新格式更新；不改变数值。
  - 运行 `node tests/core.test.js` 全通过；`node --check assets/core.js tests/e2e.mjs`。
- [ ] **2.3 运行 e2e 并提交**
  - 运行 `node tests/dataset.test.js`、`node tests/e2e.mjs` 全通过；`git restore docs/screenshots`；`git add assets/core.js tests/core.test.js tests/e2e.mjs`；`git commit -m "feat: 金额显示增加千分位"`。

---

### Task 3: 地图图钉键盘 roving tabindex

**Files:**
- Modify: `assets/app.js`、`assets/styles.css`、`tests/e2e.mjs`

**Interfaces:**
- `ui.mapView.activePinId`（初始 `null`，内存）；`teardownMapPage()` 清空；切到行程模式不参与。
- `mapPinHTML()` 输出的 `<button type="button" class="map-pin …" data-attraction-id="…" tabindex="-1" …>` 默认 `-1`。
- `updateMapSelection()`（可抽出 `syncMapPinTabStops()` 并调用）在权益模式下对可见 `.map-pin[data-attraction-id]` 同步：active id 取 `selectedId`（若可见）→ `activePinId`（若可见）→ 第一个可见图钉；仅该按钮 `tabindex="0"`，其余 `-1`；无可见图钉时无 `tabindex="0"`；同步 `ui.mapView.activePinId = activeId`。选中 / 点击搜索等 `selectMapAttraction(id)` 设 `activePinId = id`；`closeMapCard()` 保持 activePinId。
- 方向键（在 `.map-pin` 上）：从可见图钉取当前 `coords = COORDS[id]`，其他候选 `c`；`dx = (c.lng - cur.lng) * Math.cos(cur.lat * Math.PI / 180)`，`dy = c.lat - cur.lat`；候选必须 `dx > 0`（→）/ `dx < 0`（←）/ `dy > 0`（↑）/ `dy < 0`（↓）；得分 `primary + 2 * Math.abs(perp)`（→/← primary=|dx|，perp=dy；↑/↓ primary=|dy|，perp=dx），取最小得分，平分取 id 较小者；无候选不动。`Home` / `End` 取可见 DOM 顺序首 / 尾。移动焦点不选中、不打开卡片；更新 `activePinId` 与 tabindex。`Enter` / 空格保留原生按钮点击触发 `selectMapAttraction(id,{pan:true})`。
- 筛选 / 重绘导致当前聚焦图钉被移除时：`syncMapPage` 权益分支记录重绘前焦点是否在 `.map-pin`；重绘并同步后若焦点图钉已不存在，则聚焦新 active pin（存在时），否则聚焦 `#map-search`（若可见）或 `[data-action="map-filter-toggle"]`。
- 样式：`.map-pin:focus-visible` 给出可见焦点轮廓（与 `.is-selected` 金圈可区分），不新增动画；`prefers-reduced-motion` 不受影响。

- [ ] **3.1 写键盘 e2e 断言（RED）**
  - 新独立 context（1280×900 与 390×844，`freezeNowScript` + `mapStubScript`，无 geo 依赖）：地图就绪后断言 142 `.map-pin`、`tabindex="0"` 恰 1 个其余 `-1`；按 `CARD_DATA` + `COORDS` 计算 active pin 的 ArrowRight / ArrowLeft / ArrowUp / ArrowDown 期望目标（若存在）与 Home/End；用真实键盘 press 验证焦点 id 与 tabindex 同步；Enter 打开对应 `#map-card`；搜索选中目标后该目标 `tabindex="0"`；筛选城市「西安」后可见图钉减少且仍恰 1 个 `tabindex="0"`；聚焦某图钉再被筛掉后焦点不在 `body`（落到新的 active pin 或 `#map-search`）；行程地图模式没有 `.map-pin` 且原行程测试不受影响；无聚合新插件 / clusters=0。
  - 运行 e2e 确认失败。
- [ ] **3.2 实现 roving tabindex、方向键与焦点恢复**
  - 按 Interfaces 修改 `assets/app.js`、`assets/styles.css`；确保现有鼠标 / 触摸点击、搜索回车、选中等回归通过；`node --check assets/app.js tests/e2e.mjs`。
- [ ] **3.3 运行测试并提交**
  - 运行 `node tests/e2e.mjs` 全通过；`git restore docs/screenshots`；`git add assets/app.js assets/styles.css tests/e2e.mjs`；`git commit -m "feat: 地图图钉支持方向键与 roving tabindex"`。

---

### Task 4: 移动端地图搜索常驻

**Files:**
- Modify: `assets/styles.css`（必要时 `assets/app.js` 结构）、`tests/e2e.mjs`

**Interfaces:**
- ≥960px 桌面 / 窄桌面行为与断言不变（城市 + 搜索在题签首行）。
- <960px 权益地图（`data-map-mode="benefits"`）：
  - 折叠态（`data-filters-open="false"`）：第一行仍是模式 + 计数 + 筛选按钮；第二行常驻 `.map-search-wrap` / `#map-search`（全宽、30px 高、placeholder「搜地点 / 城市 / 标签」、`aria-label="搜索地点"`）；城市 `#map-city` 与筛选面板隐藏；搜索输入 / 回车选中 / 清除筛选聚焦都能直接工作。
  - 展开态（`data-filters-open="true"`）：第一行控制；第二行搜索保持可见；第三行城市下拉 + 6 个筛选下拉（2 列 3 行）可见；工具条底边仍在地图舞台内、无横向溢出。
  - 行程地图（`data-map-mode="trips"`）不显示权益搜索框。
- 实现方式：可保持现有 DOM 结构不变，在 `@media (max-width: 959px)` 内为 benefits 模式增加常驻的 primary-row 搜索布局，折叠时隐藏 `.map-select-wrap`（城市）只留搜索，展开时恢复两列；必要时调整 `data-filters-open` 相关 grid-template-areas。不得新增 ID 或改变 `#map-search` / `#map-city` 行为。
- 移动工具条高度因搜索行增加约 30–36px；更新现有 390/320 折叠高度上限与几何断言，保持按钮高度（筛选 30、搜索 30）与不遮舞台。

- [ ] **4.1 更新旧断言并写新断言（RED）**
  - 更新 `tests/e2e.mjs` 中移动地图折叠态旧断言（原隐藏城市与搜索）为：搜索可见、城市隐藏、面板隐藏、无溢出、按钮高度不变；展开断言保留 6 下拉 2 列 3 行并断言城市与搜索都可见；桌面 1440 / 960 / 1024 / 1119 断言保持不变。
  - 新独立 390×844 与 320×640 context：折叠态直接点 `#map-search` 输入「翠华」回车选中翠华山并打开 `#map-card`；清除搜索 / 清除筛选后 `#map-search` 仍可见并聚焦；展开面板选择城市「西安」与月份 12 月后计数按 `CARD_DATA` 计算；收起面板后搜索仍可见；全程无横向溢出、搜索 / 筛选按钮在视口内、工具条不遮满舞台。
  - 运行 e2e 确认失败。
- [ ] **4.2 实现移动搜索常驻样式 / 结构**
  - 按 Interfaces 改 `assets/styles.css`（必要时 `assets/app.js`）；确保 320/390 折叠与展开不溢出、搜索可用、桌面无回退。
- [ ] **4.3 运行测试并提交**
  - 运行 `node tests/e2e.mjs` 全通过；`git restore docs/screenshots`；`git add assets/app.js assets/styles.css tests/e2e.mjs`（按实际改动）；`git commit -m "feat: 移动端地图搜索常驻工具栏"`。

---

### Task 5: 权益明细排序

**Files:**
- Modify: `assets/app.js`、`assets/styles.css`、`tests/e2e.mjs`

**Interfaces:**
- `ui.ledgerSort = { key: 'default', dir: 'asc' }`（内存）；离开权益页时（`applyRoute` 中 `prevRoute === 'benefits' && name !== 'benefits'`）重置为 `{ key:'default', dir:'asc' }`。不写入 storage。
- 排序字段与默认方向：
  - `default`：编号升序，无方向切换。
  - `name`：`String(a.name).localeCompare(String(b.name), 'zh-Hans-CN')`，默认 `asc`，并列按 id 升序。
  - `value`：年卡 `Core.round2(a.gatePrice - a.cardPrice)`；参考地点 `a.gatePrice`（免费为 0）；默认 `desc`，并列按 id。
  - `progress`：参考地点始终排在年卡之后（再按 id 升序）；年卡按 `Core.usageOf(a, state.visits).remaining`，默认 `desc`，并列按 id。
  - `month`：从 `currentMonth()` 起向后找第一个 `spotSuitableInMonth(a, m)` 的月份偏移 0–11（全年为 0）；默认 `asc`，并列按 id。
  - `distance`：`benefitSpotDistance(a)` 为 `ok` 时取 `km`；未设家 / 缺坐标（`unset`/`none`）无论升降序都排在有效距离之后，按 id；默认 `asc`，有效值并列按 id。
- `LEDGER_SORT_FIELDS`（或等价常量）标签：`name: '名称'`、`value: '权益价值'`、`progress: '剩余次数'`、`month: '适宜月份'`、`distance: '距离'`。
- `sortLedgerItems(items)` 返回新数组；只用于明细表行顺序，在 `benefitFilteredSpots()` 之后排序，不改变筛选数组、摘要计数、待用免费价值、矩阵顺序与 `data-id`。
- 桌面表头：首列「名称」、「权益 / 价格」、「进度」、「适宜月份」、「距离」可排序，`th` 上 `aria-sort="ascending|descending|none"`，内含 `<button type="button" class="lt-sort-btn" data-action="sort-ledger" data-sort-key="…">`（保留原 `LEDGER_COLUMNS` 文本与 `th` / `td` 类名断言）；「详情」列不可排序。点击另一列使用该列默认方向；点击当前列切换升 / 降序；排序表头不含 `default`（点击名称进入 `name:asc`），默认编号由重置按钮恢复。排序生效时在 `.filter-bar-actions` 渲染 `<button class="link-btn" data-action="reset-ledger-sort">默认排序</button>`。
- 移动端：在 `renderBenefits()` 的 `.filter-tools` 内（静态容器，不随结果重绘）加 `<label class="ledger-sort-mobile" for="ledger-sort"><span class="visually-hidden">排序权益明细</span><select id="ledger-sort" data-ledger-sort>…</select></label>`；≤720px 显示，桌面隐藏；选项值 `default`、`name:asc/desc`、`value:desc/asc`、`progress:desc/asc`、`month:asc/desc`、`distance:asc/desc`，文案「默认（编号）」「名称 A→Z / Z→A」「价值高→低 / 低→高」「剩余次数多→少 / 少→多」「适宜月份近→远 / 远→近」「距离近→远 / 远→近」；`syncBenefitSortUI()` 在结果 / chrome 同步时把 select 值与当前 `ui.ledgerSort` 对齐。
- 事件：`sort-ledger` 更新 `ui.ledgerSort` 后调用 `syncBenefitResults({ sortFocusKey: key })`，渲染后把焦点放回同名 `[data-action="sort-ledger"][data-sort-key="…"]`；`reset-ledger-sort` 重置为 default 后调用 `syncBenefitResults({ sortFocusReset: true })`，焦点移到可见的 `#ledger-sort`，否则首个 `.lt-sort-btn`；`data-ledger-sort` change 解析值更新状态，调用 `syncBenefitResults({ sortFromSelect: true })`（焦点留在 select）。`#benefit-announcer`：默认排序时仍为「筛出 N 项」；非默认时为「已按{label}{升序/降序}排序，筛出 N 项」。
- `syncBenefitResults()` 重新渲染结果后调用 `syncBenefitSortUI()`，确保移动下拉值同步；「清空筛选」不改排序；切换列表 / 矩阵：矩阵不排序，切回明细保持当前排序。
- 样式：桌面 `.lt-sort-btn` 为文字按钮 + 当前方向小标记（不挤压列宽、无横向溢出）；移动排序 select 触控高度 ≥44px、与「只看本月」/ chips 可不换行或自然换行但 320/390 不溢出；桌面隐藏 `.ledger-sort-mobile`。

- [ ] **5.1 写排序 e2e（RED）**
  - 独立 context 桌面 1440×900（冻结 12 月，可在某些断言写入 home 测距离）：默认顺序 id 升序；断言 5 个排序表头按钮与 `aria-sort`；按页面 `CARD_DATA` 计算并验证名称 asc/desc（重复点击切换）、价值默认 desc、进度默认 desc 且参考地点在年卡后、适宜月份 asc（当前月适宜为 0 的在前）、距离 asc（设家后按坐标 Haversine 计算，未设家项靠后）；每次点击后焦点仍在同一按钮，`#benefit-announcer` 含「已按…排序」；重置按钮出现并还原编号顺序与焦点；与筛选叠加（城市西安 + 只看本月）后只对筛选结果排序；切矩阵再切回保持排序且矩阵 chip 集合/行内容不受排序影响；离开权益页再回来恢复默认、无排序残留，`localStorage` 无排序键。
  - 390×844 与 320×640 context：桌面表头隐藏但 `#ledger-sort` 可见（≥44px）、选项完整、选择名称降序 / 距离 / 进度后行顺序符合计算、焦点留在 select、无横向溢出、桌面宽度下该下拉隐藏。
  - 运行 e2e 确认失败。
- [ ] **5.2 实现排序状态、渲染、控件、事件与样式**
  - 按 Interfaces 修改 `assets/app.js`、`assets/styles.css`；注意 `renderBenefitResults()` 的 `.home-hint` 注入、空态、矩阵与既有 announcer 断言保持；`node --check assets/app.js tests/e2e.mjs`。
- [ ] **5.3 运行测试并提交**
  - 运行 `node tests/e2e.mjs` 全通过；`git restore docs/screenshots`；`git add assets/app.js assets/styles.css tests/e2e.mjs`；`git commit -m "feat: 权益明细支持排序"`。

---

### Task 6: 上一轮延后的代码 / 测试小项

**Files:**
- Modify: `assets/app.js`、`assets/styles.css`、`tests/e2e.mjs`

**Interfaces / exact fixes:**
1. `monthPickList(limit)`：`limit === undefined || limit === null` 或非有限数 → 默认 5；显式 `0` → 返回 `[]`；负数按 0；保持排序与参考地点补位。
2. 删除 `assets/app.js` 未调用的 `reservedText(attraction)`，grep 确认无引用。
3. `applyRoute(name, opts)`：`if (opts.city || opts.month) { ui.filters = defaultFilters(); if (opts.city) ui.filters.city = opts.city; if (opts.month) ui.filters.month = String(opts.month); }`（删除原两个独立 if 块，防止只传 month 时覆盖 city 或反之）。
4. e2e：320px 长名称复用现有测试断言 `nameRect.right <= itemRect.right + 1`；把本轮/上一轮 e2e 中适宜性 / 副标题的硬编码 `12` 改为页面算出的 `month` 变量；`mmExpectedState(pg, { month: 0 })` 改为明确的状态读取参数（如 `{ month: null }` 跳过期 Filter 断言，或拆出 `readMapState(pg)` 辅助），不再用 0 哨兵。
5. 桌面地图 e2e 在 `cols === 6` 外增加 6 个 `#map-filter-*` select 的 `top` 值全部相等（同一行）。
6. quick-log 失败重试管线的 `homeFErrors` 过滤收窄：只忽略本次预期中止的高德请求相关错误（匹配 `net::ERR_ABORTED` 且/或对应 AMap 请求），不再用宽泛 `/Failed to load resource/` 吞掉其它资源错误；其余 console.error / pageerror 仍失败。
7. 鼠标 / 键盘点击「用当前位置找最近」时焦点状态节点都可见：`.quick-log-status:focus` 提供可见轮廓（保留 `:focus-visible` 兼容），新增 e2e 断言 `outlineStyle !== 'none'`（含指针点击）且既有键盘回归保持。

- [ ] **6.1 更新 / 新增断言（RED）**
  - 在 `tests/e2e.mjs` 补 / 改上述断言（320 名称右边缘、桌面地图 6 个 select 同行、指针点击定位状态 outline、窄 console 过滤规则；`month` 计算与哨兵改造）；运行 e2e 确认至少新增断言的 RED（如 outline / 同行断言）。
- [ ] **6.2 实现小项修复**
  - 按 exact fixes 修改 `assets/app.js`、`assets/styles.css`；注意 `monthPickList(3/5)` 调用结果不变，`applyRoute` 现有 `opts.city` / `opts.month` 单参数流程不变。
- [ ] **6.3 运行测试并提交**
  - 运行 `node tests/e2e.mjs` 全通过；`git restore docs/screenshots`；`git add assets/app.js assets/styles.css tests/e2e.mjs`；`git commit -m "fix: 清理遗留交互与测试小项"`。

---

### Task 7: 缓存 v19、文档、字体、截图与全量收尾

**Files:**
- Modify: `sw.js`、`tests/dataset.test.js`、`README.md`、`docs/screenshots/`、可选 `assets/fonts/*.woff2`

**Interfaces:**
- `sw.js`：`var CACHE_NAME = 'guanzhong-roam-2027-v19';`，`PRECACHE` 14 项不变。
- `tests/dataset.test.js`：缓存断言 v19 且不残留 v14–v18；保留 PRECACHE 长度 14 解析断言；保留 Task 1 的名称 / amapHours / hoursNote 断言；字体断言保持 <1 MB / OFL。
- README 同步：v19 与「由 v18 升级」；本轮功能——地图 roving tabindex / 方向键 / Home / End（强调无聚合）、移动端地图搜索常驻与折叠 / 展开布局、权益明细排序字段 / 桌面表头 / 移动下拉 / 离页重置 / 统计与矩阵不受影响、金额千分位示例（`¥10,104.1`）、13 个 POI 名称清理、高德开放时间来源 / 实际成功数量 / 无时段数量 / 仅 4 项官方核验 / 313–318 仍未核验、`amapHours` 静态字段、e2e 最终项数、docs 树新增本规格与计划；保留历史记录、非官方声明、口径说明与字体说明。
- 字体核对：新增 UI 文案（排序标签、方向箭头、高德来源说明等）字符需在现有 woff2 子集内；缺字时只重新子集化现有两份 woff2（保留族名 / OFL，合计 <1 MB），同步 README 与 dataset 体积相关说明；无需子集化则记录结论。
- 截图：最终完整 e2e 重拍标准截图（移动地图搜索行、权益排序控件 / 表头、金额千分位、详情 / 地图卡高德时段等）；4 张真实高德地图截图（`desktop-map.png`、`desktop-map-trips.png`、`mobile-map.png`、`mobile-map-card.png`）按既有真实冒烟方式重拍，并额外验证：真实地图 142 图钉仍无聚合、键盘焦点 / tabindex（可用真实 DOM 检查）、移动端搜索常驻、有 `amapHours` 的地点卡显示原文、320/390 无溢出、0 console/page 错误；不读取 / 打印凭据，临时脚本不提交；不可用则如实标注未重拍。

- [ ] **7.1 更新缓存断言（RED）**
  - 先改 `tests/dataset.test.js` 期望 v19 并拒绝 v14–v18；运行 `node tests/dataset.test.js` 确认失败（当前 v18）。
- [ ] **7.2 升缓存、字体核对与 README**
  - 改 `sw.js`；运行 `node tests/dataset.test.js`、`node tests/core.test.js` 通过；完成字体字符覆盖核对（必要时重新子集化两份 woff2）；更新 README。
- [ ] **7.3 全量 e2e、真实高德冒烟与截图**
  - 建立 junction / 启动 4173；运行 `node tests/e2e.mjs` 至全部通过，记录最终检查总数回填 README；真实高德冒烟并重拍 4 张地图截图（含本轮验证项）；清理 junction、`tests/.tmp-e2e`、服务与临时脚本。
- [ ] **7.4 提交**
  - `git add sw.js tests/dataset.test.js README.md`（如字体变化显式加两份 woff2 路径），再显式加入实际更新的 `docs/screenshots/<file>` 路径（不用 `-A` / 通配符）；`git commit -m "chore: 升级缓存至 v19 并同步第四轮文档截图"`。
- **发布（controller 收尾，不在任务提交内）**：整分支最终审查通过后，把分支合并到 `main` 并 `git push origin main`（如需代理用既有 `127.0.0.1:7890` 环境），随后核对线上 `sw.js` 为 `guanzhong-roam-2027-v19`（GitHub Pages 边缘缓存可能延迟约 2 分钟）；清理本地临时脚本与工作区。
