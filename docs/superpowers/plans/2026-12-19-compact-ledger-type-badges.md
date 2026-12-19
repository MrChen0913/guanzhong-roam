# 景点名称、精简明细表、完整详情与类型角标 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 去掉景点名中的「折扣票」并在二维表加「折」标签；把权益明细表压缩为 12 列并把全部资料补进景点详情；把地图角标从「本」改为类型角标（折 / 免 / 付）。

**Architecture:** 沿用纯静态经典脚本：`assets/data.js` 改 3 个景点名；`assets/app.js` 改 `benefitMatrixChipHTML`、`LEDGER_COLUMNS` / `ledgerRowHTML`、`renderDetailSheet`、`mapPinHTML`、`mapLegendHTML`；`assets/styles.css` 同步标签、表格卡片、完整资料与角标样式；`sw.js` 升到 `v13`；同步 `tests/*`、`README.md` 与截图。

**Tech Stack:** 原生 HTML / CSS / ES5 风格 JS、Node 断言测试、Playwright 端到端回归、Service Worker。

**Spec:** `docs/superpowers/specs/2026-12-19-compact-ledger-type-badges-design.md`

## Global Constraints

- `schemaVersion` 保持 1，`catalogVersion` 保持 `2027.3`，目录数据总数保持 100 年卡 + 12 免费（201–212）+ 12 付费参考（301–312），年卡统计口径不变。
- 所有动态文本进入 HTML 前经 `Core.escapeHTML` / `esc()`；损坏或非法导入不得覆盖现有状态。
- `assets/map-config.js` 不读取、不打印、不提交；索引保持 `dd13d2fb9c5c234224950289a7e278eecee55654`（`S` 标记）；禁止 `git add -A`。
- 静态资源改动后 `sw.js` `CACHE_NAME` 从 `guanzhong-roam-2027-v12` 升为 `guanzhong-roam-2027-v13`。
- UI 状态只存内存；不自动 push；不引入构建或新依赖；保留隐藏高德标识现状。
- 测试命令使用 `C:\Users\Administrator\.config\opencode\tools\node\node.exe`；e2e 运行前需 `cmd /c mklink /J tests\node_modules "C:\Users\Administrator\.config\opencode\node_modules"`、启动 `node server.js --port 4173`，跑完还原无关截图并清理 junction、`.tmp-e2e` 与服务。

## Review Focus

- 名称去掉「折扣票」后，所有引用、筛选、搜索、详情、矩阵与测试仍能正常识别 id 2 / 3 / 4。
- 明细表合并列后，免费开放 / 付费参考 / 年卡补贴票 / 年卡免费四类在「价格」「次数/进度」「规则/提示」中都不出现 `undefined`、`NaN` 或错误口径，空值显示「—」。
- 详情「完整资料」对四类景点都展示全部 18 项字段，标签 / 别名 / 简介等动态文本仍正确转义。
- 320px 与 390px 下 12 列明细转卡片不横向溢出；桌面容器内滚动且编号列 sticky；键盘 Enter / 空格打开详情保留。
- 地图类型角标与右上角 ✓ / × 状态旗标、金色本月光环可同时出现且互不遮挡；免费虚线 / 付费双线描边保留；年卡免费权益不出现角标；无「本」角标残留（DOM / 图例 / README 当前说明）。

---

### Task 1: 景点更名与二维表「折」标签

**Files:**
- Modify: `assets/data.js`
- Modify: `assets/app.js`（`benefitMatrixChipHTML`）
- Modify: `assets/styles.css`（`.mx-chip-tag--discount` 等）
- Modify: `tests/dataset.test.js`
- Modify: `tests/e2e.mjs`

**Interfaces:**
- Consumes: 既有 `benefitMatrixChipHTML(a)`、`isFreeOpen(a)`、`isPaidOpen(a)`。
- Produces: `mx-chip-tag--discount` 类；名称 `金丝峡` / `西安城墙` / `大唐芙蓉园`。

- [ ] **Step 1: 写失败断言**
  - `tests/dataset.test.js`：id 2 名称改为 `金丝峡`，并断言 id 3 `西安城墙`、id 4 `大唐芙蓉园`，且全部景点名不含 `折扣票`。
  - `tests/e2e.mjs`：二维表断言新增 `discountChips === 8`、每项含 `.mx-chip-tag--discount` 文本 `折`、计算样式与免 / 付不同，且 `aria-label` 含 `补贴票`；明细表 / 详情中不出现 `折扣票`。
- [ ] **Step 2: 运行失败测试**
  - `node tests/dataset.test.js` 与 `node tests/e2e.mjs` 应因旧名和缺折标签失败。
- [ ] **Step 3: 实现**
  - `assets/data.js`：id 2/3/4 的 `name` 分别改为 `金丝峡`、`西安城墙`、`大唐芙蓉园`（`shortName` 不动）。
  - `assets/app.js`：`benefitMatrixChipHTML` 增加 `discount = !referenceOpen && a.cardPrice > 0`；`tag` 优先级 freeOpen「免」→ paidOpen「付」→ discount「折」（class `mx-chip-tag mx-chip-tag--discount`）；`aria` 的 `nature` 增补 `· 补贴票`。
  - `assets/styles.css`：在 `.mx-chip-tag` 基础规则之后新增 `.mx-chip-tag--discount`（金色系底、深金文字、边框），确保层叠生效。
- [ ] **Step 4: 跑测试并提交**
  - `node tests/dataset.test.js`、`node tests/core.test.js`、`node --check assets/app.js`、`node tests/e2e.mjs` 通过（截图差异稍后统一还原）。
  - 提交：`git add assets/data.js assets/app.js assets/styles.css tests/dataset.test.js tests/e2e.mjs && git commit -m "feat: 景点更名并在二维表新增折标签"`

### Task 2: 精简明细表与详情「完整资料」

**Files:**
- Modify: `assets/app.js`（`LEDGER_COLUMNS`、`ledgerRowHTML`、`renderDetailSheet`）
- Modify: `assets/styles.css`（明细列宽、手机卡片、`.detail-fullinfo` / `.detail-info-grid`）
- Modify: `tests/e2e.mjs`

**Interfaces:**
- Consumes: `ledgerTypeTag(a)`、`reservedText(a)`、`dotsHTML(a, u, false)`、`money()`、`esc()`。
- Produces: 12 列表头与 `data-label`；详情 `.detail-fullinfo` 中 18 项 `dt/dd`。

- [ ] **Step 1: 写失败断言（e2e）**
  - 表头严格等于 `['编号','名称','权益类型','价格','次数/进度','适宜月份','距离','城市·区县','等级·类别','预约','规则/提示','详情']`；明细行 `td[data-label]` 为后 11 列。
  - 首行武当山：类型 `补贴票`、价格文本含 `¥240 → ¥120` 与 `省 ¥120`、次数/进度含 `限 1 次` 与 `未使用`、城市·区县 `十堰 · 丹江口市`、等级·类别 `5A · 自然山水`、规则/提示 `法定节假日不可用`；id 2 名称 `金丝峡`。
  - id 201：价格 `免费`、次数/进度含 `不限` 与 `未到访`、规则/提示为 `freeNote`；id 301：价格 `参考 ¥120`、次数/进度 `不限 · 未到访`、规则/提示为 `paidNote`。
  - 详情点击首行：`.detail-fullinfo` 存在且 18 项字段齐全（编号、名称、简称、权益类型、城市、区县、等级、类别、参考门票、卡内价、单次省、限次、适宜月份、预约、规则/提示、标签、别名、简介），值正确且含别名「武当山」；201 / 301 详情也含完整字段（不适用项为 `—`）。
  - 390px / 320px 卡片无横向溢出，字段总数由 21 改为 11（`td[data-label]`）+ 编号；保留键盘 Enter / 空格打开详情。
- [ ] **Step 2: 运行失败测试**
  - `node tests/e2e.mjs` 在旧 22 列与缺完整资料处 FAIL。
- [ ] **Step 3: 实现**
  - `assets/app.js`：
    - `LEDGER_COLUMNS` 改为 12 列；`ledgerRowHTML` 按 5.2 口径生成「价格」「次数/进度」「城市·区县」「等级·类别」「规则/提示」合并单元格，并移除简称 / 标签 / 别名 / 简介列。
    - `renderDetailSheet` 在 `noteHTML` 附近（或 `sheetFootHTML()` 前）新增 `detailFullInfoHTML(a, ...)` 输出 `<section class="detail-fullinfo"><h3 class="detail-note-title">完整资料</h3><dl class="detail-info-grid">…</dl></section>`，18 个字段逐项 `dt/dd`，全部经 `esc()`。
  - `assets/styles.css`：更新 `.ledger-table td[data-label=...]` 宽度选择器与 `.ledger-table` `min-width`（约 1180px，仍容器内滚动、编号 sticky、手机转卡片）；新增完整资料两列网格（手机单列、长文本 `overflow-wrap:anywhere`）。
- [ ] **Step 4: 跑测试并提交**
  - `node tests/dataset.test.js`、`node tests/core.test.js`、`node --check assets/app.js`、`node tests/e2e.mjs` 通过。
  - 提交：`git add assets/app.js assets/styles.css tests/e2e.mjs && git commit -m "feat: 精简权益明细表并在详情展示完整资料"`

### Task 3: 地图类型角标、圆面等级与 6 行图例

**Files:**
- Modify: `assets/app.js`（`mapPinHTML`、`mapLegendHTML`）
- Modify: `assets/styles.css`（移除 `.map-pin-season`，新增 `.map-pin-type` / 类型变体，图例类型示例样式）
- Modify: `tests/e2e.mjs`（桌面、390px、320px 地图相关断言）

**Interfaces:**
- Consumes: `isFreeOpen(a)`、`isPaidOpen(a)`、`Core.gradeKey(a)`、`seasonInfoFor(a)`、`mapPinHTML(a, status, season, distKm)`。
- Produces: `.map-pin-type` / `--discount` / `--free` / `--paid` 类；`mapLegendHTML` 6 行。

- [ ] **Step 1: 写失败断言（e2e）**
  - 124 图钉中无 `.map-pin-season` 或 `>本<`；`is-season` 仍为 41 且 zIndex 132（本月光环类保留）。
  - 类型角标统计：8 个「折」、12 个「免」、12 个「付」，其余 92 个年卡免费权益无角标；id 1 角标「折」、id 201 角标「免」、id 301 角标「付」、id 47 无角标。
  - 圆面等级：id 1 `5A`、id 47 `4A`、id 301（付费）`5A`、id 201（免费开放）`—`；title 仍含类型说明与推荐月份。
  - 角标计算样式：折 / 免 / 付三色可区分，与右上角 `✓` / `×` 旗标同时存在时不重叠（角标在左、旗标在右）。
  - 图例 6 行，文案含「本月可游且还有次数」且不再要求「角标」字样；含「类型」行及 折 / 免 / 付 三项样例，样例计算样式与角标一致；桌面 / 390px / 320px 仍不溢出、不遮工具条、不遮预览卡。
- [ ] **Step 2: 运行失败测试**
  - `node tests/e2e.mjs` 在旧「本」角标、旧图例行数与旧圆面文本处 FAIL。
- [ ] **Step 3: 实现**
  - `assets/app.js`：`mapPinHTML` 按 5.4 生成圆面等级文本与 `.map-pin-type--*` 角标，移除 `.map-pin-season`；`title`/`aria-label` 对补贴票写「补贴票」、免费开放写「免费开放」、付费写「付费景点（参考）」，保留推荐游玩与距家；`mapLegendHTML` 改为 6 行（区域 / 等级 / 状态 / 本月 / 类型 / 距家），类型样例使用 `.map-legend-type` 类。
  - `assets/styles.css`：删除 `.map-pin-season` 及响应式规则，新增 `.map-pin-type`（左上角、与 `.map-pin-flag` 右上角错开、5A/4A 尺寸适配）及 `--discount`（金）/`--free`（青）/`--paid`（靛）变体；新增图例类型样例样式；必要时清理 `.map-pin--free/.map-pin--paid .map-pin-body` 文本相关旧假设。
- [ ] **Step 4: 跑测试并提交**
  - `node tests/dataset.test.js`、`node tests/core.test.js`、`node --check assets/app.js`、`node tests/e2e.mjs` 通过。
  - 提交：`git add assets/app.js assets/styles.css tests/e2e.mjs && git commit -m "feat(map): 图钉角标改为折免付类型并更新图例"`

### Task 4: 缓存升级、文档、截图与最终验证

**Files:**
- Modify: `sw.js`
- Modify: `tests/dataset.test.js`
- Modify: `README.md`
- Update: `docs/screenshots/*`（相关截图）
- Modify: 设计说明状态与本计划勾选记录

**Interfaces:**
- Consumes: 前三任务全部功能与测试。
- Produces: `CACHE_NAME = 'guanzhong-roam-2027-v13'` 与同步文档。

- [ ] **Step 1: 写失败断言并升级 SW**
  - `tests/dataset.test.js` 中缓存名断言由 `v12` 改为 `v13`；先运行确认失败。
  - `sw.js` `CACHE_NAME` 改为 `guanzhong-roam-2027-v13`；运行 `node tests/dataset.test.js` 通过。
- [ ] **Step 2: 更新 README 与设计文档**
  - 更新当前功能说明：景点新名称、12 列明细表及合并口径、详情完整资料 18 项、二维表折 / 免 / 付标签、地图类型角标（折=补贴票、免=免费开放景点、付=付费参考景点）、圆面等级、本月光环无角标、6 行图例、测试数量、SW v13；明确历史记录块中的旧名/旧角标仅作历史记录；更新文件结构说明。
  - 设计说明状态改为已实现并记录提交/验证。
- [ ] **Step 3: 全量验证与截图**
  - `node tests/dataset.test.js`、`node tests/core.test.js`、全部改动 JS `node --check`、`tests/e2e.mjs` 全绿。
  - e2e 后还原无关截图差异；保留/更新权益明细、二维表、详情、地图相关截图（必要时执行临时真实高德冒烟脚本验证 124 图钉 / 8 折 + 12 免 + 12 付 / 41 本月光环 / 无「本」/ 6 行图例 / 0 错误并重拍地图截图，完成后删除脚本）。
  - 确认 `assets/map-config.js` 索引仍为占位 blob、无未提交临时文件。
- [ ] **Step 4: 提交**
  - `git add sw.js tests/dataset.test.js README.md docs/superpowers/specs/2026-12-19-compact-ledger-type-badges-design.md docs/superpowers/plans/2026-12-19-compact-ledger-type-badges.md <相关截图路径>`，提交 `docs: 同步类型角标、精简明细表与缓存 v13 说明及截图`。
