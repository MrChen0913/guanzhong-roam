# 免费景点、权益台账重构与地图 PC 同步实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 为手帖加入 12 处可打卡、可加入行程但不计入年卡总账的免费开放景点，重构权益清单表格（季节列 + 距离列 + 次级行），强化当季视觉，修复搜索框重叠，并把手机端地图紧凑交互同步到 PC、三按钮改为右下竖排。

**Architecture:** 数据层在 `assets/data.js` 追加独立 `freeSpots`（id 101–112）与 `assets/coords.js` 坐标，`assets/core.js` 用 `isFreeSpot()` 区分年卡权益与免费景点；应用层维护 `ATTRACTIONS`（年卡 100 项，用于总账/推荐）与 `ALL_SPOTS`（112 项，用于清单/地图/行程/导入）。样式在 `assets/styles.css` 里把地图紧凑工具条与可折叠图例改为全宽度基础规则，媒体查询只保留尺寸差异。

**Tech Stack:** 原生 HTML/CSS/JavaScript（经典脚本，无构建）、Node 内置 `assert` 测试、Playwright e2e、Service Worker。

**Spec:** `docs/superpowers/specs/2026-12-19-free-spots-ledger-map-sync-design.md`

## Global Constraints

- 零构建、零运行时依赖；所有用户输入/数据字段进入 HTML 必须经 `Core.escapeHTML` / `esc()`。
- `localStorage` 仍用 `guanzhong-roam-v1`；`schemaVersion` 保持 `1`，`catalogVersion` 保持 `2027.3`；筛选、图例/筛选面板开合等 UI 状态只存内存。
- 不修改既有 100 项年卡权益的任何数据字段（含 `gatePrice`/`cardPrice`/`limit`/`rule`/`bestMonths`/`bestSeason`）、编号或 `legacyIdMap`/`routes`；免费景点只能是 `freeSpots` 中 id 101–112 的 12 项。
- 年卡统计口径不变：`getStats`、首页/行囊总账、待用免费价值、自动推荐只算 100 项年卡权益；免费景点到访与行程费用为 0 且无次数/有效期警告。
- 不读取、不打印、不提交 `assets/map-config.js` 真实内容；其 Git 索引必须保持占位 blob `dd13d2fb9c5c234224950289a7e278eecee55654`（本地真实文件存在且 skip-worktree）。永远不要 `git add -A` 或 `git add -f assets/map-config.js`。
- 高德 Logo / 版权 / 审图号隐藏与删除归因行的现状保持不变。
- 修改静态资源必须把 `sw.js` 的 `CACHE_NAME` 从 `guanzhong-roam-2027-v9` 升到 `guanzhong-roam-2027-v10`，并同步 `tests/dataset.test.js` 与 README。
- Node 可执行文件：`C:\Users\Administrator\.config\opencode\tools\node\node.exe`。
- e2e 运行流程：创建 junction `cmd /c mklink /J tests\node_modules "C:\Users\Administrator\.config\opencode\node_modules"`，后台启动 `node server.js --port 4173`，运行 `tests/e2e.mjs`（结束后删除 junction、`tests/.tmp-e2e`、停止 4173，并 `git checkout --` 还原与本次无关的截图 diff）。
- 在 `feat/free-spots-ledger-map-sync` 分支工作；每个任务只 `git add` 该任务列出的文件并按给定信息提交。

## Review Focus

1. **旧备份/旧本机状态兼容**：切换到 `ALL_SPOTS` 后，只含 id 1–100 的旧备份/本机状态仍能读取与导入；未知 id、重复 id、年卡权益超次数仍整份拒绝，免费景点可无限次到访。
2. **免费景点不污染年卡口径**：免费景点到访或加入行程后，累计省下、回本率、待用免费价值、免费剩余次数、已打卡/足迹、首页高价值待打卡与自动推荐 3 处都不变化；免费景点行程不出现次数用尽或年卡过期警告。
3. **筛选语义不串**：`benefit=free`（年卡免费权益 92 项）绝不能包含免费景点；`freeOpen` 只返回 12 处；`all` 返回 112 处；权益清单与地图筛选结果一致；免费景点状态筛选（未到访/已到访）合理。
4. **距离列与无家/无坐标边界**：未设家时距离列显示「未设家」，设家后显示直线 km/m；坐标缺失显示「—」；设家/清家返回权益页后距离立即更新；320px 宽不横向溢出。
5. **地图层级与响应式**：图例展开/家菜单在预览卡之上可点；行程/无结果/未就绪时图例按钮与面板均隐藏并重置 `legendOpen`；PC 与手机三按钮竖排均不溢出，手机预览卡底边位于变高后的 dock 之上。

---

### Task 1: 免费景点数据、核心口径与缓存升级

**Files:**
- Modify: `assets/data.js`、`assets/coords.js`、`assets/core.js`、`sw.js`
- Test: `tests/dataset.test.js`、`tests/core.test.js`

**Interfaces:**
- Consumes: 现有 `CARD_DATA`、`ROAM_COORDS`、`RoamCore` 导出。
- Produces:
  - `CARD_DATA.freeSpots: Array<{ id:number, name:string, shortName:string, city:string, area:string, grade:'—', category:string, tags:string[], aliases:string[], blurb:string, bestMonths:number[], bestSeason:string, gatePrice:0, cardPrice:0, limit:null, rule:'常年免费开放', reservationDays:0|1, isFreeOpen:true, freeNote:string }>`（12 项，id 101–112）。
  - `ROAM_COORDS['101'..'112'] = { lng:number, lat:number, name:string, precision:'approx' }`。
  - `Core.isFreeSpot(attraction) -> boolean`。
  - `Core.usageOf(freeSpot, visits) -> { used, limit:null, remaining:null, exhausted:false, unlimited:true }`。
  - `Core.filterAttractions(..., { benefit: 'freeOpen' })`；`Core.canLogVisit/getStats/getPlanSummary/suggestStops/seasonStateOf/validateImport` 按规格处理免费景点。

- [x] **Step 1: 写数据测试（RED）**

在 `tests/dataset.test.js` 增加断言（保留全部既有 100 项年卡断言）：
- `data.freeSpots.length === 12`；id 依次为 `101..112`；名称依次为：陕西历史博物馆、西安博物院、大唐不夜城、大明宫国家遗址公园、曲江池遗址公园、兴庆宫公园、汉城湖景区、昆明池·七夕公园、永兴坊、诗经里、茯茶镇、袁家村。
- 每一项：`isFreeOpen === true`、`gatePrice === 0`、`cardPrice === 0`、`limit === null`、`grade === '—'`、`rule === '常年免费开放'`、`city` 在 CITIES 中（101–110 西安，111–112 咸阳）、`category` 在 8 类枚举中、`tags/aliases/freeNote/blurb` 非空、`bestMonths` 升序去重 1–12 整数、`bestSeason` 为 9 种规范文案之一且与月份推断季节一致、`reservationDays` 为 0 或 1。
- 合并 `[...data.attractions, ...data.freeSpots]` 共 112 项，id 唯一；`Core.validateCoords(coords, allSpots).ok === true`；新增 12 项坐标在 lng 105–113、lat 31–37.5，`precision === 'approx'`；原有年卡近似项仍恰为 id 10/76/79/80。
- `sw.js` 断言改为包含 `guanzhong-roam-2027-v10`。

Run: `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" tests/dataset.test.js`
Expected: FAIL（`freeSpots` 未定义 / sw 仍 v9）。

- [x] **Step 2: 写核心测试（RED）**

在 `tests/core.test.js` 增加用例（使用 `data.attractions`、`data.freeSpots`、`ALL = attractions.concat(freeSpots)`）：
- `isFreeSpot(freeSpots[0]) === true`，`isFreeSpot(attractions[0]) === false`，`isFreeSpot(null) === false`。
- `usageOf(freeSpots[0], [{ attractionId: 101 }, { attractionId: 101 }])` 返回 `used:2, exhausted:false, unlimited:true, remaining:null, limit:null`；年卡 id 6（限 3 次）3 条记录后仍 `exhausted:true`。
- `canLogVisit(freeSpots[0], { activationDate: '2027-01-01' }, '2026-12-19', '2026-12-19').ok === true`（激活日前也可）；已过期卡片同样 `ok`；未来日期返回 `ok:false`；年卡权益次数用完/激活日前仍拒绝。
- `getStats(ALL, visits, 200)` 与 `getStats(attractions, visits, 200)` 在 `visits` 同时含免费景点 5 条（id 101）和年卡记录时完全相等（`JSON.stringify` 一致）。
- `filterAttractions(ALL, { benefit:'freeOpen' }, [])` 返回 12 项且全部 `isFreeOpen`；`{ benefit:'free' }` 返回 92 项且全部 `!isFreeOpen`；`{ benefit:'discount' }` 返回 8 项；`{ benefit:'all' }` 返回 112 项；`{ benefit:'freeOpen', status:'unused' }` 只含无到访项，有到访记录 101 后 `{ benefit:'freeOpen', status:'visited' }` 只含 101；搜索 `freeNote` 关键词（如「周一闭馆」）能命中 101。
- `getPlanSummary({ id:'p1', title:'t', date:'2026-12-25', stops:[101, 1] }, ALL, '2026-12-19', { visits: [], activationDate: '2025-01-01' })`（卡已过期）：免费景点项 `quotaWarning:false`、`expiredWarning:false`、`perVisitSave:0`；年卡项仍按原逻辑；整单 `totalSave === 240 - 120`（仅 id 1 贡献）；含需预约免费景点且过期时仅预约迟到计入 warningCount。
- `suggestStops(ALL, [], { city:'西安', max:3 })` 不含任何 `isFreeOpen`。
- `seasonStateOf(freeSpots[0], [], '2026-12-19')`（四季皆宜）`highlight === true`、`hasRemaining === true`、`remaining === null`；非当季免费景点 `highlight === false`。
- `validateImport`：构造 `schemaVersion:1, catalogVersion:'2027.3'` 且含 5 条 id 101 到访记录、一条 `stops:[101,101]` 重复行程应拒绝；`stops:[101, 3]` 合法行程应通过；未知 id 999 拒绝；年卡 id 6 超过 3 次仍拒绝；无 `catalogVersion` 的旧备份（只含 id 1–100）仍迁移通过。

Run: `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" tests/core.test.js`
Expected: FAIL（`isFreeSpot` 未定义 / 语义不符）。

- [x] **Step 3: 实现数据与坐标**

在 `assets/data.js` 的 `attractions` 之后新增 `freeSpots`（12 条，字段同 Interfaces；`tags/aliases/blurb/freeNote` 用中文撰写并准确说明预约/闭园/园内另收费；`reservationDays`：101、102 为 `1`，其余 `0`；`bestMonths/bestSeason` 示例：101/103/109/111/112 四季皆宜 `[1..12]`，102/104/107 春秋两季 `[3,4,5,9,10,11]`，105 春秋两季，106 春季 `[3,4,5]`，108 春夏秋三季 `[4,5,6,7,8,9,10]`，110 春秋两季），返回对象增加 `freeSpots: freeSpots`。

在 `assets/coords.js` 追加 101–112 近似 GCJ-02 坐标（`precision:'approx'`，`name` 为对应景点名；示例：101 `{ lng:108.954300, lat:34.222400 }`、102 `{ lng:108.943600, lat:34.242500 }`、103 `{ lng:108.967200, lat:34.211500 }`、104 `{ lng:108.960000, lat:34.289500 }`、105 `{ lng:108.987000, lat:34.204000 }`、106 `{ lng:108.973500, lat:34.256000 }`、107 `{ lng:108.891000, lat:34.305000 }`、108 `{ lng:108.765000, lat:34.222000 }`、109 `{ lng:108.966500, lat:34.264000 }`、110 `{ lng:108.748000, lat:34.214000 }`、111 `{ lng:108.861000, lat:34.492000 }`、112 `{ lng:108.536000, lat:34.671000 }`）。不修改既有条目。

- [x] **Step 4: 实现 `assets/core.js` 口径**

- 新增 `isFreeSpot(a)` 并导出。
- 按 Interfaces 修改 `usageOf`、`canLogVisit`、`seasonStateOf`、`filterAttractions`、`getStats`、`getPlanSummary`、`suggestStops`、`normalizeState`（`usageCount` 上限校验跳过免费景点）。
- `filterAttractions` 的 `benefit` 必须显式分支：`freeOpen` 仅免费景点、`free` 仅非免费景点且 `cardPrice===0`、`discount` 仅 `cardPrice>0`。
- 把 `assets/data.js` 注释与 `sw.js` `CACHE_NAME` 同步更新为 v10。

- [x] **Step 5: 跑测试至全绿**

Run: `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" tests/dataset.test.js`、`tests/core.test.js`、`node --check assets/data.js assets/coords.js assets/core.js sw.js`
Expected: 两个测试均 PASS；`node --check` 全部退出码 0。

- [x] **Step 6: Commit**

```bash
git add assets/data.js assets/coords.js assets/core.js sw.js tests/dataset.test.js tests/core.test.js
git commit -m "feat(data): 新增 12 处免费开放景点与核心口径"
```

---

### Task 2: 应用层接入免费景点（清单、地图、详情、行程、行囊、导入）

**Files:**
- Modify: `assets/app.js`、`assets/styles.css`（仅免费景点标签/图钉等必要样式）、`tests/e2e.mjs`
- Test: `tests/e2e.mjs`

**Interfaces:**
- Consumes: Task 1 的 `CARD_DATA.freeSpots`、`Core.isFreeSpot`、`Core.filterAttractions`、`Core.getPlanSummary`、`Core.validateImport`。
- Produces:
  - `var FREE_SPOTS = DATA.freeSpots || []; var ALL_SPOTS = ATTRACTIONS.concat(FREE_SPOTS);` 及由 `ALL_SPOTS` 构建的 `ATTR_BY_ID`。
  - 免费景点 UI 类名：`.pay-tag--open`、`.lr-open-note`、地图图钉 `.map-pin--free`（圆面文字「免」）。

- [x] **Step 1: 更新并新增 e2e 断言（RED）**

在 `tests/e2e.mjs`：
- 将所有既有年卡计数断言从 `100` 更新为 `112`（`#map-count` 文案 `显示 112 / 112 处权益`、权益清单行数、图钉数 `112`、地图空态/清除筛选恢复 `112`、筛选面板 `benefit=all` 112 等）；全册摘要与页面口径文案出现「100 项年卡权益」「12 处免费开放景点」；旧 `benefit` 选项断言更新为 `['all:全部权益', 'free:免费权益', 'discount:补贴票（卡内补差）', 'freeOpen:免费开放景点']`（或最终统一文案）。
- 新增检查：
  - 权益清单默认显示 112 行，最后 12 行含「免费开放」与「非年卡权益」，且 `.lr-open-note`/免费景点不显示次数圆点。
  - `#filter-benefit` 选 `freeOpen` → 12 行、全部含「免费开放」；选 `free` → 92 行且不含「免费开放」；选 `all` 恢复 112 行。
  - 打开 101 陕西历史博物馆详情：无「¥」卡内价/单次省下，显示「免费开放」「不计入」「到访记录」；提交两次「记一次到访」均成功（第二次仍可提交，次数不限），到访历史 2 条；「我的行囊」时间线出现该条目标注「免费景点」且 `+¥0` 不出现；年卡总账 `累计省下` 仍为 0、`待用免费价值` 与未记录前一致。
  - 免费景点详情新建行程并加入（101）成功；行程卡片显示「免费开放」且无「可用次数已用完」「行程日在有效期之外」警告；行程编辑器候选列表可搜到「陕西历史博物馆」。
  - 回到地图：112 个图钉，id 101 图钉圆面文字为「免」且类含 `map-pin--free`；点击后预览卡含「免费开放 · 非年卡」与「未到访」，打卡后变为「已到访」；西安城市筛选计数含免费景点（西安 42）。
  - 导入旧备份（构造只有 id 1–100 的合法备份文本）成功；导入含未知 id 999 或年卡超次数仍拒绝且不覆盖现有状态。
  - 免费景点到访记录在导出备份 JSON 中包含 `attractionId:101`；重新导入后保留。

Run: 按 Global Constraints 启动服务后运行 e2e，Expected: 新增断言 FAIL。

- [x] **Step 2: 实现应用层合并与渲染**

在 `assets/app.js`：
- 顶部声明 `FREE_SPOTS`/`ALL_SPOTS`，`ATTR_BY_ID` 由 `ALL_SPOTS` 填充。
- 将 `validateImport`（启动读取与导入两处）、`summarizePlans` 内 `Core.getPlanSummary`、权益清单筛选/摘要、`renderBenefits` 文案、权益地图 `selectMapAttractions`/计数/空态、`renderMapPage` 城市计数、`renderBenefitOverlays` 图钉、`editorCandidateList`、`editorSelectedListHTML`、`planCardHTML`、`renderTripCard` 等全部改传 `ALL_SPOTS`；`getStats`、`topPickList`、`suggestStops`、首页城市翻册计数保持 `ATTRACTIONS`。
- 权益清单行按设计显示免费景点标签、进度「未到访/已到访 N 次」、参考门票「免费/常年开放」；筛选摘要显示年卡/免费景点分项（当前列布局可在 Task 4 进一步重构，本任务只需正确数据）。
- `mapPinHTML`：免费景点用 `'免'` 作圆面文字、标题含「免费开放」、加 `map-pin--free`；`renderMapCard` 免费景点分支显示「免费开放 · 非年卡」、到访状态（未到访/已到访）、当季推荐（无「还有 N 次」）、距离，操作按钮沿用；已用尽逻辑不会触发。
- `renderDetailSheet` 免费景点分支按规格：顶部 3 格「门票参考价 免费 / 年卡统计 不计入 / 已到访 N 次」，事实区（所在城市、开放说明、预约提示、推荐游玩），到访记录面板无圆点/无次数，表单标题/按钮「记一次到访」，提示不计入年卡、不限次数；提交逻辑对免费景点调用 `Core.canLogVisit`（已跳过激活/过期）并 toast「已记录到访」；历史条目不显示 `+¥`；「加入行程」照常。
- `renderMe` 时间线：免费景点条目标注「免费景点」且不显示 `+¥0`；总账区增加口径说明「漫游总账只统计 100 项年卡权益；免费景点到访仅作足迹，不计入回本与待用免费价值」；范围/口径文案更新 100 + 12。
- 事件处理：打卡成功 toast 文案按免费/年卡区分；删除记录、导出/导入沿用。

- [x] **Step 3: 添加最小样式**

在 `assets/styles.css` 增加 `.pay-tag--open`（深青/金配色与免费开放区分，白底或浅金底）、`.lr-open-note`、`.map-pin--free`（圆面可加虚线内圈或保持区域色）及免费景点详情 banner 配色，不破坏既有响应式。

- [x] **Step 4: 跑 e2e 至全绿**

Run: 重跑 `tests/e2e.mjs`，Expected: 全部 PASS（含更新后的旧断言与新增免费景点断言）。

- [x] **Step 5: Commit**

```bash
git add assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat(app): 接入免费开放景点的清单、地图、详情与行程"
```

---

### Task 3: 搜索框重叠修复与当季视觉增强

**Files:**
- Modify: `assets/app.js`（`mapPinHTML`、`mapLegendHTML`、预览卡/详情当季文案、清单行当季结构）、`assets/styles.css`、`tests/e2e.mjs`

**Interfaces:**
- Consumes: 现有 `seasonInfoFor`、`Core.seasonStateOf`、`.is-season` 类。
- Produces: `.map-pin-season` 角标元素、更新后的 `.map-legend-ring`/当季图例行与「免费景点」图例行、当季金色实心 `.season-flag`；搜索框规则 `.search-box .search-input`。

- [x] **Step 1: 写 e2e 断言（RED）**

- 搜索框（桌面 1440 与手机 390）：在 `#/benefits` 读取 `#benefit-search` 计算样式 paddingLeft/paddingRight、`.search-box > svg` 右边界、`kbd` 左边界与 input 左边界；断言 `svg.right <= input.left + paddingLeft - 8` 且 `kbd.left >= input.right - paddingRight + 8`，桌面 `paddingLeft >= 48`、`paddingRight >= 64`，手机 `paddingLeft >= 44`、`paddingRight >= 56`；页面无横向溢出。
- 当季视觉（固定日期 12 月）：
  - 权益清单首行「武当山风景区（新）」非当季；找当季且还有次数的行（如 id 4 大唐芙蓉园）断言行含 `.is-season`，季节列含 `.season-flag` 且文本「当季」，`.season-flag` 计算背景非透明且 `font-weight >= 800`。
  - 地图权益模式当季图钉（`.map-pin.is-season`）数量 31（免费景点中 12 月当季的也要计入，最终数值按 12 项 `bestMonths` 实际计算并写入断言），每个当季图钉含 `.map-pin-season` 文本「当」；当季图钉计算 `box-shadow` 非 `none`；已用尽项即使当季也无 `.is-season`。
  - 图例行数 6，含「免费景点」与「金色光环」；文案含「当」角标说明。
  - 打开当季景点预览卡/详情：`.map-card-season.is-season` 与 `.detail-fact--season.is-season` 的 `.season-flag` 文本含「当季推荐」；免费景点当季时不含「还有」。

Run: e2e，Expected: 新增检查 FAIL（搜索 padding 不足、角标/图例行数不符）。

- [x] **Step 2: 修复搜索框 CSS**

把 `.search-input` 改为 `.search-box .search-input`（或 `input.search-input[type='search']`）并同步响应式规则（≤720px 保留 `.search-box .search-input` 优先级），设置桌面 `padding: 0 68px 0 50px;`，≤720px 左 50px / 右 60px（并确认 `.search-box--sm .search-input` 0,2,0 优先级仍正确）。确认放大镜与文字、`kbd` 与文字均有 ≥8px 间距。

- [x] **Step 3: 实现当季视觉增强**

- `mapPinHTML`：`seasonInfo.highlight` 时追加 `<span class="map-pin-season" aria-hidden="true">当</span>`；保持 `data-attraction-id`、title、`--pin-size` 与图钉层级逻辑不变。
- `mapLegendHTML`：当季行文案改为「金色光环 +『当』角标 = 当季可游且还有次数」；新增「免费景点」行 `<i class="map-legend-pin">免</i> = 非年卡 · 免费开放`。
- 预览卡/详情：免费景点当季徽标只显示「当季推荐」，年卡仍显示「当季推荐 · 还有 N 次」；调整 `.map-card-season.is-season`、`.detail-fact--season.is-season` 更强金色底/左边框。
- 清单行：季节列结构在 Task 4 完成完整重构；本任务先确保 `.ledger-row.is-season` 更强暖金渐变 + 4px 金色左边条，`.season-flag` 改为金色实心胶囊（文字深金、背景 `linear-gradient` 金色、字重 800）。
- CSS：`.map-pin.is-season .map-pin-body` 使用 3px 实金环 + 更大外扩光晕（如 `0 0 0 3px var(--gold), 0 0 0 7px rgba(216,163,62,.34), 0 0 0 12px rgba(216,163,62,.14), ...`）与更强呼吸动画；`.map-pin-season` 绝对定位左上角金色圆形徽标（约 15–17px、深色「当」字、白描边与阴影，5A/4A 可略大，z-index 4）；`prefers-reduced-motion` 下保持静态加粗金环；图例新增 `.map-legend-pin` 样式（桌面/手机尺寸适配）。

- [x] **Step 4: 跑 e2e 至全绿**

Run: e2e，Expected: 全部 PASS。

- [x] **Step 5: Commit**

```bash
git add assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat(ui): 修复权益搜索框重叠并强化当季推荐视觉"
```

---

### Task 4: 权益清单表格重构（季节列 + 距离列 + 次级行）

**Files:**
- Modify: `assets/app.js`（`renderBenefitResults`、`renderBenefits`、`hasActiveFilters` 不变）、`assets/styles.css`、`tests/e2e.mjs`

**Interfaces:**
- Consumes: `Core.distanceKm`、`Core.formatDistance`、`COORDS`、`Core.normalizePlacePoint(state.home)`、Task 2 的免费景点行数据、Task 3 的季节列徽标。
- Produces: 表格类名 `.lr-season-col`、`.lr-season-short`、`.lr-distance`、`.lr-extra`；表头 7 列顺序 `季节 / 权益 / 景点 / 卡内权益 / 使用进度 / 距离 / 参考门票 / 箭头`。

- [x] **Step 1: 写 e2e 断言（RED）**

- 桌面 `#/benefits`：
  - `.ledger-head` 可见文本按序含「季节」「权益 / 景点」「卡内权益」「使用进度」「距离」「参考门票」；第一列网格轨道为季节列（视觉上 `.lr-season-col` 的 left 小于 `.lr-main` 的 left，且与表头第一列对齐）。
  - 无家状态下（清空 `state.home` 并刷新）任意行 `.lr-distance` 文本为「未设家」；设置 `state.home = { lng:108.94, lat:34.26 }` 刷新后同一行 `.lr-distance` 匹配 `/^\d+(\.\d+)?(km|m)$/` 且合理（如 id 6 翠华山为 km 数值）；坐标缺失的模拟项显示「—」（可用 `RoamApp` 屏蔽某坐标或单独断言逻辑）。
  - `.lr-main` 不含 `使用规则：`、不含 `.lr-tags`、不含 `推荐游玩：`（季节移出）；`.lr-extra` 存在且含标签与「使用规则：法定节假日不可用」（免费景点为「开放提示：…」）。
  - `.lr-season-col` 文本含季节简称（如「春秋」「四季」），当季行含「当季」实心徽标。
  - 免费景点行距离列显示距离或「未设家」，进度列「未到访」无 `.quota-dots`。
- 移动端 390×844 与 320×640：表头隐藏，行仍显示季节列、距离文本、次级行；`documentElement.scrollWidth === clientWidth`；无元素溢出视口。
- 在权益页设置/清除家后返回权益页距离即时更新。

Run: e2e，Expected: 新增断言 FAIL。

- [x] **Step 2: 重构渲染结构**

在 `assets/app.js`：
- 新增辅助：
  - `seasonShortLabel(season)`：映射 9 种规范文案到简称（四季皆宜→四季、春秋两季→春秋、夏秋两季→夏秋、冬春两季→冬春、春夏秋三季→春夏秋、春季→春、夏季→夏、秋季→秋、冬季→冬；未知原样返回）。
  - `benefitSpotDistance(a)`：`home = Core.normalizePlacePoint(state.home)`，`c = COORDS[String(a.id)]`，返回 `{ state:'no-home'|'no-coord'|'ok', km, text }`，`text` 用 `Core.formatDistance(km, false)`。
- 重写 `renderBenefitResults` 行 markup：
  ```
  <button class="ledger-row [is-season]" ...>
    <span class="lr-season-col" title="推荐游玩：完整文本"><span class="lr-season-short">春秋</span>[<span class="season-flag">当季</span>]</span>
    <span class="lr-main"><span class="lr-name">名称 + 等级徽标 (+ 免费景点可加小标)</span><span class="lr-meta">城市 · 区县 · 类别</span></span>
    <span class="lr-benefit">…</span>
    <span class="lr-usage">…</span>
    <span class="lr-distance">距离文本</span>
    <span class="lr-price">…</span>
    <span class="lr-go">…</span>
    <span class="lr-extra">[标签 chips] + <span class="lr-rule">使用规则：…</span> 或 免费景点 <span class="lr-rule">开放提示：…</span></span>
  </button>
  ```
  所有动态文本必须 `esc()`；`aria-label` 可不加，按钮已有可见文本；季节完整文本放入 `title` 与 `.visually-hidden` 可选。
- 更新 `.ledger-head` 的 7 列顺序与文案；更新筛选摘要：`筛出 <strong>N</strong> 项` 后加 `年卡 X · 免费景点 Y`（根据 `filtered` 统计 `!isFreeOpen` 与 `isFreeSpot`），`全册 100 项年卡权益 + 12 处免费开放景点 · 10 城`；空态文案同步 112 处并保留筛选建议；`renderBenefits` 页头/口径提示更新为「100 项年卡权益 + 12 处免费开放景点」。
- 免费景点行：权益列 `免费开放 / 非年卡权益`；进度列 `未到访` / `已到访 N 次`（无圆点）；价格列 `免费` + `常年开放`。

- [x] **Step 3: 更新 CSS 网格布局**

- 基础 `.ledger-head, .ledger-row`：`grid-template-columns: 64px minmax(0, 1.6fr) minmax(132px, 0.85fr) 108px 92px 104px 28px; gap: 12px;`，`align-items: start/center` 按效果；`.lr-season-col` 垂直/居中显示，`.lr-season-short` 字重小号，`.season-flag` 金色实心；`.lr-distance` 小号右/左对齐不换行；`.lr-extra` `grid-column: 1 / -1; display:flex; flex-wrap:wrap; gap:4px 10px; padding-top:6px; margin-top:2px; border-top:1px dashed var(--line); font-size:11.5px; color:var(--ink-soft);`，标签与规则合并在次级行；`.lr-main` 字号/元信息维持，标签/季节/规则样式可清理或复用到 `.lr-extra`。
- `@media (max-width: 1180px)`：调整 7 列宽度（例如 `56px minmax(0,1.4fr) minmax(120px,0.8fr) 94px 80px 92px 24px; gap:10px`）。
- `@media (max-width: 720px)` 卡片式：
  ```
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas:
    'season main price'
    'benefit benefit benefit'
    'usage distance go'
    'extra extra extra';
  ```
  为各子元素设置对应 `grid-area`；`.lr-season-col` 左对齐窄列，`.lr-price` 右对齐；`.lr-distance` 左对齐、`white-space: nowrap`；`.lr-usage` 行内排列；`.lr-extra` 宽度 100%。检查 320px 无溢出。

- [x] **Step 4: 跑 e2e 至全绿并检查截图文案**

Run: e2e，Expected: 全部 PASS；检查移动/桌面布局无溢出断言。

- [x] **Step 5: Commit**

```bash
git add assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat(benefits): 重构权益台账季节列、距离列与次级信息"
```

---

### Task 5: 地图 PC 与手机统一紧凑布局、竖排三按钮与可折叠图例

**Files:**
- Modify: `assets/styles.css`、`assets/app.js`（仅当需要同步图例/筛选 UI 或 DOM 顺序；优先纯 CSS）、`tests/e2e.mjs`

**Interfaces:**
- Consumes: 既有 `ui.mapView.legendOpen`、`ui.mapView.filtersOpen`、`syncMapLegendUI`、`syncMapFilterUI`、`.map-page[data-filters-open]`、`data-map-mode`。
- Produces: 全宽度统一的 `.map-toolbar` Grid 布局、`.map-legend-toggle` 基础可见样式、`.map-dock-actions` 竖排规则。

- [x] **Step 1: 写/改 e2e 断言（RED）**

更新桌面地图测试（原线 330–560 附近）并新增：
- 桌面 1440×1000 权益地图：
  - 默认 `.map-toolbar` 单行高度 ≤ 64px；`#map-city` 与 `#map-search` 不可见（宽度 0 或被隐藏）；按钮文本「筛选」；`#map-count` 文本含 `显示 112 / 112 处权益`。
  - 点击 `[data-action="map-filter-toggle"]` 后：面板可见，`#map-city` 与 `#map-search` 可见且位于第二行（`city.top >= toolbar.top + 40` 且同一水平带），5 个筛选下拉位于其下方（top 更大），桌面为 5 列（`.map-filter-panel` 计算 `grid-template-columns` 分割为 5 列）且工具条无横向溢出；按钮变「收起筛选」且 `data-filters-open="true"`。
  - 默认图例隐藏（`#map-legend` 不可见/高度 0），`[data-action="map-legend-toggle"]` 可见且文本「图例」，`aria-expanded="false"`；点击后图例可见且位于图例按钮上方（legend.bottom <= button.top + 1）、右对齐；文本「收起图例」；再点收起。
  - 右下角三按钮 `图例 / 家 / 我的位置` 垂直排列：三者中心 x 差异 ≤ 4px 或右边界对齐差异 ≤ 4px，且 top 依次递增（toggle.top < home.top < locate.top），按钮在 `#map-dock` 内；dock 在 stage 右下角。
  - 点击当季/普通图钉打开预览卡时，图例若展开则层级不遮挡卡片（可选），家菜单仍位于卡片之上。
  - 行程地图/无结果时图例按钮隐藏并重置 `legendOpen`（桌面同步）。
- 移动端 390×844：三按钮同样垂直排列（right 对齐、y 递增），展开图例位于按钮列上方，筛选面板 2 列且展开/收起正常，预览卡底边 ≤ dock 顶边 - 1 且不遮挡按钮；`documentElement.scrollWidth === clientWidth`（320×640 同样无溢出，筛选展开/收起、图例展开、家菜单展开）。
- 切回权益地图/清除筛选后图例按钮恢复且默认收起（双端）。

Run: e2e，Expected: 桌面旧断言与新增断言 FAIL。

- [x] **Step 2: 统一工具条布局（CSS Grid）**

在 `assets/styles.css`：
- 基础 `.map-toolbar` 改为 `display: grid; grid-template-columns: auto minmax(0,1fr) auto; grid-template-areas: 'mode count toggle'; align-items:center; gap:8px 10px;`（保留桌面位置/内边距/边框）。定义：
  - `.map-mode-switch { grid-area: mode; }`
  - `.map-count { grid-area: count; justify-self: end; margin-left: 0; }`
  - `.map-benefit-tools, .map-quick-row { display: contents; }`
  - `.map-filter-toggle { grid-area: toggle; justify-self: end; }`
  - `.map-quick-row > .map-select-wrap { display: none; }`
  - `.map-search-wrap { display: none; }`
  - `.map-filter-panel { grid-area: panel; }`（`hidden` 属性控制显示）
- 展开规则：
  ```css
  .map-page[data-map-mode="benefits"][data-filters-open="true"] .map-toolbar {
    grid-template-areas: 'mode count toggle' 'city search search' 'panel panel panel';
  }
  .map-page[data-filters-open="true"] .map-quick-row > .map-select-wrap { display: flex; grid-area: city; }
  .map-page[data-filters-open="true"] .map-search-wrap { display: flex; grid-area: search; max-width: none; }
  ```
  桌面 `#map-city` 宽度自动/最小 140px，搜索框随列伸展；`.map-filter-panel` 桌面 `grid-template-columns: repeat(5, minmax(0,1fr));`。
- 行程模式：`.map-trip-tools { grid-area: trip; min-width:0; }`，`.map-page[data-map-mode="trips"] .map-toolbar { grid-template-columns: auto minmax(0,1fr) auto; grid-template-areas: 'mode trip count'; }`（`#map-plan-select` 宽度自适应/最大 460px）。≤959px 若 320px 溢出，允许行程下拉换到第二行（`grid-template-areas: 'mode count' 'trip trip'`）并测试 320px。
- 保留现有 `#map-search`、筛选下拉、trip select 的尺寸/禁用/焦点样式；清理原 `.map-quick-row { display: contents }` 等冲突规则，避免重复分叉。
- ≤959px 媒体查询只保留移动尺寸覆盖（工具条 top/left/right/padding、按钮高度 30px、字号、筛选面板 `repeat(2, minmax(0,1fr))`、搜索/城市高度等），删除与新基础布局冲突的 order/display 规则。

- [x] **Step 3: 图例全宽度折叠 + 三按钮竖排**

- 将原手机媒体查询中的 `.map-legend-toggle`、`.map-legend-toggle::after`、`.map-legend-wrap:not(.is-open) .map-legend { display:none }`、`.map-legend-wrap.is-open .map-legend { display:flex }` 提升为全宽度基础规则；基础 `.map-legend-toggle { display:inline-flex; ... }`（不再 `display:none`）；桌面图例宽 `min(360px, calc(100vw - 32px))`，字号与行距保持桌面可读，手机媒体查询内仅覆盖更紧凑尺寸。
- `.map-dock-actions { flex-direction: column; align-items: flex-end; gap: 6px; }`（手机媒体查询内 gap 4px 保留）；三按钮宽度按内容、右对齐；`.map-dock` 仍 `z-index: 27`，`.map-home-menu` 仍在上方（`bottom: calc(100% + 8px)`）。
- 确保 `syncMapLegendUI` 在隐藏图例时同时 `wrap.hidden = toggle.hidden = true` 并重置 `legendOpen`（现有行为保持）；检查初始渲染 `#map-legend` 的 `hidden` 属性与 `.is-open` 互不冲突：默认 `ui.mapView.legendOpen === false`，`renderMapLegend` 后 `legend.hidden = false` 但 `.map-legend-wrap` 无 `.is-open` → CSS 隐藏内部 `.map-legend`；展开只切 `.is-open`。
- 手机预览卡：≤959px `.map-card { bottom: 需大于 dock 高度（三按钮 3×≥30px + 2×4px gap + dock bottom 8px + 余量，约 124px）; max-height: calc(100% - 150px) 或调整保证卡片在舞台内 }`；确保预览卡底边 ≤ dock 顶边 - 1 且在地图舞台内。桌面预览卡仍 `left:16px; bottom:42px`。

- [x] **Step 4: 跑 e2e 至全绿**

Run: e2e，Expected: 全部 PASS（含桌面与手机场景）。

- [x] **Step 5: Commit**

```bash
git add assets/styles.css assets/app.js tests/e2e.mjs
git commit -m "feat(map): PC 与手机统一紧凑工具条、折叠图例与竖排 dock"
```

---

### Task 6: 文档、截图与最终验证

**Files:**
- Modify: `README.md`、`docs/superpowers/specs/2026-12-19-free-spots-ledger-map-sync-design.md`（状态改「已实现」并补验证记录）、`docs/superpowers/plans/2026-12-19-free-spots-ledger-map-sync.md`（勾选）
- Regenerate: `docs/screenshots/desktop-benefits.png`、`mobile-benefits.png`、`desktop-map.png`、`desktop-map-trips.png`、`mobile-map.png`、`mobile-map-card.png`、`desktop-map-fallback.png`（e2e 产物；提交前还原无关截图，如 `desktop-detail.png`、`desktop-me*.png`、`desktop-trips.png`、`file-home.png` 等）

**Interfaces:**
- Consumes: Tasks 1–5 的实现与测试。

- [x] **Step 1: 更新 README**

更新以下内容并保持全文一致：
- 简介/功能总览：100 项年卡权益 + 12 处免费开放景点；免费景点可到访/加入行程但不计入年卡总账、回本、待用免费价值；5 个页面说明中权益清单/地图/行程/行囊相应变化。
- 「权益清单」：新表头（季节 / 权益景点 / 卡内权益 / 使用进度 / 距离 / 参考门票 / 箭头）、季节列简称与当季徽标、次级行使用规则/标签、距离列（未设家显示未设家）、筛选类型新增「免费开放景点」、合计 112 项（100 项年卡 + 12 处免费开放景点）、当季视觉增强、搜索框修复说明可简述。
- 「漫游地图」：112 图钉（100 年卡 + 12 免费「免」字图钉）、当季图钉金环 +「当」角标、图例 6 行（含免费景点）、PC 与手机统一单行折叠工具条/筛选面板收纳/图例默认折叠/三按钮右下竖排、手机预览卡位于 dock 上方；更新手机端/桌面端说明。
- 数据/口径：免费景点名单与坐标近似说明、`freeSpots` 数据契约、备份导入导出包含免费景点到访但 schemaVersion 仍 1、统计口径只算 100 项年卡；`sw.js` v10 和「下次改动升 v11」；测试数量（core 与 e2e 最终实际数量）；文件结构 `e2e.mjs` 说明；移除/标注过时的旧实测记录。
- 保留高德标识隐藏的条款/Key 风险提示、凭据隐私说明。

- [x] **Step 2: 运行全量验证**

```powershell
$node = "C:\Users\Administrator\.config\opencode\tools\node\node.exe"
& $node tests/dataset.test.js
& $node tests/core.test.js
foreach ($f in @('assets/app.js','assets/core.js','assets/data.js','assets/coords.js','sw.js','tests/e2e.mjs','tests/core.test.js','tests/dataset.test.js')) { & $node --check $f }
```
Expected: dataset PASS、core PASS（记录最终断言数）、全部 `node --check` 退出码 0。

按 Global Constraints 起服务并运行 e2e，Expected: 全部检查通过、失败 0（记录最终总数并同步 README/设计文档）。跑完还原无关截图 diff，删除 `tests/.tmp-e2e`、`tests/node_modules` junction、临时日志并停止 4173。

- [x] **Step 3:（可选）真实高德联网冒烟**

若使用本机真实 `assets/map-config.js` 跑临时 Playwright 冒烟（不读取/打印/提交凭据）：确认 112 个图钉、免费景点「免」字图钉与预览卡、当季金环 +「当」角标、桌面/手机图例折叠与竖排三按钮、自动定位、无控制台错误；脚本跑完删除。未运行时在文档中注明仅完成 stub e2e。

- [x] **Step 4: 提交文档与截图**

```bash
git add README.md docs/superpowers/specs/2026-12-19-free-spots-ledger-map-sync-design.md docs/superpowers/plans/2026-12-19-free-spots-ledger-map-sync.md docs/screenshots/desktop-benefits.png docs/screenshots/mobile-benefits.png docs/screenshots/desktop-map.png docs/screenshots/desktop-map-trips.png docs/screenshots/mobile-map.png docs/screenshots/mobile-map-card.png docs/screenshots/desktop-map-fallback.png
git commit -m "docs: 更新免费景点、权益台账与地图 PC 同步说明"
```

确认 `git status --short` 干净、`git ls-files -s assets/map-config.js` 仍为占位 blob `dd13d2fb… 0 assets/map-config.js`、本机 `assets/map-config.js` 未被提交、无 4173 监听。

---

## 自检记录

- **规格覆盖**：7 条需求分别映射 Task 2（免费景点接入）、Task 3（搜索修复 + 当季视觉）、Task 4（季节列/距离列/次级行）、Task 5（PC 同步 + 竖向三按钮）；数据、核心口径、缓存、文档与测试映射 Task 1/6。
- **接口一致性**：`ALL_SPOTS`、`isFreeSpot`、`freeSpots`、`.lr-season-col`/`.lr-distance`/`.lr-extra`、`.map-pin-season`、`.map-pin--free`、`pay-tag--open` 在 Tasks 1–6 中命名一致。
- **Review Focus 测试归属**：1 → Task 1（validateImport 兼容/拒绝）、2 → Task 1/2（getStats/getPlanSummary/e2e）、3 → Task 1/2（filter core + e2e）、4 → Task 4（距离列无家/设家/缺坐标 + 320px 断言）、5 → Task 3/5（图例隐藏与层级、双端竖排与预览卡位置）。
