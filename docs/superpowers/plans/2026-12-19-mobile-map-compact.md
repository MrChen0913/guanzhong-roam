# 手机端地图页紧凑化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 压缩手机端地图页顶部（站点顶栏 + 工具条 + 地点栏），并把底部 5 行图例改为默认收起的「图例」按钮，释放地图可视面积。

**Architecture:** 纯静态、零构建。CSS 在既有 `@media (max-width: 959px)` 地图样式块内收紧尺寸；`app.js` 给图例包一层 `.map-legend-wrap` 并新增 `ui.mapView.legendOpen` 布尔状态与 `map-legend-toggle` 点击分支；桌面端保持原有常驻图例。SW 缓存名升至 v6。

**Tech Stack:** 原生 HTML/CSS/JS、Node 测试脚本、Playwright（仅测试用）。

**Spec:** `docs/superpowers/specs/2026-12-19-mobile-map-compact-design.md`

## Global Constraints

- 不读取、打印或提交 `assets/map-config.js` 的真实值；公开仓库该文件保持占位配置。
- 不改 `assets/data.js`、状态存储结构（`schemaVersion` 仍为 1，不新增持久化字段）与高德加载逻辑。
- 所有动态文案经 `esc()`；新按钮使用 `data-action` 与既有事件委托。
- 桌面端（≥960px）图例行为与位置不变；其他移动页顶栏保持 56px。
- `sw.js` 缓存名升级为 `guanzhong-roam-2027-v6`；README 与测试断言同步。
- 测试日期固定 2026-12-19；e2e 使用 `mapStubScript`，不访问真实高德。

## Review Focus

- 320px 窄屏下搜索框与「我的位置 / 设置家」是否仍能同排且不横向溢出（最易回归）。
- 点选「设置家」时，地点栏出现后工具条增高仍不得遮住下方内容；折叠图例按钮始终可点。
- 图例在无结果 / 行程地图 / 地图未就绪时必须整块（含按钮）隐藏，不能留下孤立按钮。
- 切到行程地图再切回权益地图、离开地图页再进入后，图例状态与 `aria-expanded` 正确。
- 桌面端既有图例位置、宽高与 5 行内容不因 wrapper 改变。

---

### Task 1: 测试先行（更新断言预期）

**Files:**
- Modify: `tests/e2e.mjs`（移动端 390 与 320 地图段）
- Modify: `tests/dataset.test.js`（SW 缓存名 v6）

**Interfaces:**
- Consumes: 现有 `mapStubScript`、`mMetrics`、`mMobileChrome`、`mMobilePick`、`xChrome`、`xPick` 段。
- Produces: 针对新 DOM `#map-legend-wrap` / `[data-action="map-legend-toggle"]` / `.map-legend-toggle-label` 与紧凑高度的断言。

- [x] **Step 1: dataset 断言改为 v6**

```js
assert.ok(swText.includes('guanzhong-roam-2027-v6'), 'Service Worker 缓存名应升级为 v6');
```

- [x] **Step 2: e2e 移动端断言改为折叠图例 + 紧凑顶栏**

- 首页进入地图前记录顶栏高（56）；地图页 `mMetrics` 增加 `topH`、`toolH`；断言 `topH <= 46` 且 `toolH <= 118`、`toolBottom <= 168`。
- `mMobileChrome`：折叠默认 `wrap` 可见、`toggle` 可见且高 ≥ 30、`aria-expanded="false"`、文案「图例」、`legend` 无布局盒（`getBoundingClientRect().height === 0`）；点 `map-legend-toggle` 后断言展开：`aria-expanded="true"`、文案「收起图例」、图例 5 行、`legendSW <= legendCW + 1`、`legendTop >= toolBottom`、`legendBottom <= stageBottom`、左右不出视口；再次点按恢复折叠。
- 设置家后新增断言工具条高 ≤ 182 且地点栏仍完整可见不溢出。
- 320px 段：工具条高 ≤ 118 且无溢出；图例折叠默认仅按钮可见；展开后 5 行完整、无溢出、`legendTop >= toolBottom`、`legendBottom <= stageBottom`；再收起后继续原有点选/卡片流程。
- 其他移动页顶栏保持 56px（可在首页 `mChrome` 增加 `topH` 断言）。

- [x] **Step 3: 运行验证测试先失败**

Run: `node tests/dataset.test.js`（预期 FAIL：缓存名仍为 v5）
Run: 启动 `node server.js --port 4173` 后 `node tests/e2e.mjs`（预期新增移动端断言 FAIL：无 `map-legend-toggle`、高度过大）

---

### Task 2: CSS 紧凑化与图例按钮样式

**Files:**
- Modify: `assets/styles.css`

**Interfaces:**
- Consumes: 现有变量 `--gold`、`--line-strong`、`--paper-light`、`--ink` 等。
- Produces: `.map-legend-wrap` / `.map-legend-toggle` / `.map-legend-toggle-label` 样式；手机端地图页紧凑尺寸。

- [x] **Step 1: 桌面端图例 wrapper 基础样式**

将 `.map-legend` 的绝对定位移到 `.map-legend-wrap`（right 16 / bottom 44 / z-index 18 / flex column / align-items flex-end / gap 6px / max-width `min(360px, calc(100% - 32px))`），`.map-legend` 改为静态 flex 列（保留 min-width 266px、max-width 100%、padding、字号等原值）；`.map-legend-wrap[hidden] { display: none; }`；`.map-legend-toggle { display: none; }`。

- [x] **Step 2: 手机端（≤959px）压缩顶栏、工具条、地点栏**

在 `@media (max-width: 959px)` 的地图块中加入：
- `body.is-map-route .mobile-top` 44px / padding 0 12px；`.brand--compact` gap 7px；seal 28px/19px；brand-name 19px；`.mobile-page-label` 13.5px / padding-left 10px。
- `.map-toolbar` top/left/right 6px、gap 4px 6px、padding 5px 6px；`.map-mode-btn` 28px / 0 9px / 12px；`.map-count` 11px；`#map-city` 30px / min-width 100px / 12px；`.map-status-btn` 26px / 0 7px / 11.5px；`.map-search-wrap` min-width 124px，输入框 30px / padding 左 27px / 12.5px，图标 15px；`.map-place-btn` 30px / 0 7px / 11.5px，图标 14px；`.map-pickbar` gap 4px 6px / padding 5px 6px / 11px / line-height 1.4；`.pickbar-btn` 26px / 0 7px / 10.5px。
- 图例：`.map-legend-wrap` left/right 8px、bottom 48px、align-items flex-start、gap 4px、max-width none；`.map-legend-toggle` 恢复为 inline-flex（32px 高、0 12px、12px 粗体、纸底、左侧 3px 金线、箭头指示）；折叠时 `.map-legend-wrap:not(.is-open) .map-legend { display: none; }`；展开时 `.map-legend` 紧凑（width 100%、min-width 0、padding 4px 7px、font-size 10px、line-height 1.35、gap 1px、圆标/角标/环略缩）；`.map-legend-toggle:focus-visible` 加金色描边。
- `@media (max-width: 400px)`：`.map-search-wrap` min-width 118px；`.map-place-btn` padding 0 6px；`.map-legend-toggle` 0 10px / 11.5px（高度保持 32px）；`.pickbar-btn` min-height 26px。

- [x] **Step 3: 语法与样式初检**

Run: `node --check assets/app.js`（此时 app.js 未改也应通过）
（完整 e2e 在 Task 3 后运行。）

---

### Task 3: JS 图例折叠 + 缓存版本

**Files:**
- Modify: `assets/app.js`
- Modify: `sw.js`

**Interfaces:**
- Produces: `ui.mapView.legendOpen: boolean`；`syncMapLegendUI(page?)`；`[data-action="map-legend-toggle"]` 点击切换。
- Consumes: 既有 `renderMapPage`、`syncMapPage`、`syncTripMap`、主点击 `switch (action)`。

- [x] **Step 1: 新增状态**

`ui.mapView` 初始化加入 `legendOpen: false`；`initMapPage()` 与 `teardownMapPage()` 中重置 `ui.mapView.legendOpen = false`。

- [x] **Step 2: 渲染 wrapper 与按钮**

`renderMapPage()` 把 `<div class="map-legend" id="map-legend" hidden></div>` 替换为 wrapper 结构（见设计文档），按钮文案在 `.map-legend-toggle-label` 中。

- [x] **Step 3: 同步函数与调用点**

新增 `syncMapLegendUI(page)`：读取 `#map-legend-wrap` / `#map-legend` / `[data-action="map-legend-toggle"]`，`wrap.hidden = legend.hidden`，`wrap.classList.toggle('is-open', !!ui.mapView.legendOpen)`，`aria-expanded`，label 文案（`图例` / `收起图例`）。在以下位置调用：`syncTripMap` 设置 `legend.hidden = true` 后；`syncMapPage` 未就绪、无结果隐藏图例后；渲染图例并 `legend.hidden = false` 后。

- [x] **Step 4: 点击分支**

主 `switch (action)` 增加：

```js
case 'map-legend-toggle':
  ui.mapView.legendOpen = !ui.mapView.legendOpen;
  syncMapLegendUI();
  break;
```

- [x] **Step 5: SW 缓存名**

`sw.js`：`var CACHE_NAME = 'guanzhong-roam-2027-v6';`

- [x] **Step 6: 语法检查**

Run: `node --check assets/app.js && node --check sw.js && node --check assets/core.js && node --check assets/data.js`（逐条执行；均无输出且退出码 0）。

---

### Task 4: 验证、截图、文档与发布

**Files:**
- Modify: `README.md`、`docs/superpowers/specs/2026-12-19-mobile-map-compact-design.md`（验证记录）
- Update: `docs/screenshots/mobile-map.png`、`docs/screenshots/mobile-map-card.png`

- [x] **Step 1: 运行全部测试**

Run: `node tests/dataset.test.js`、`node tests/core.test.js`、`node --check ...`、`node tests/e2e.mjs`（先建 `tests/node_modules` junction 并启动 `server.js --port 4173`，跑完清理）。预期全部 PASS，记录新的 e2e 总数。

- [x] **Step 2: 390×844 真实页面检测与截图**

用本机 Playwright + 本地服务（不打印任何凭据）实测：正常状态 `mobile-top` 44、工具条约 113、折叠按钮约 32 且图例不可见；点开图例后 5 行完整；设置家后工具条约 175；无 console/page 错误；重拍 `docs/screenshots/mobile-map.png`（含地点与地点栏、图例收起）与 `docs/screenshots/mobile-map-card.png`（打开大唐芙蓉园预览卡）。检查截图观感。

- [x] **Step 3: 更新 README 与设计文档验证记录**

- README：缓存名 v5→v6 相关行；e2e 测试计数与移动端描述（紧凑顶栏、折叠图例）；验证结果段。
- 设计文档：补「验证记录」（实测尺寸、测试结果）。

- [x] **Step 4: 清理并提交推送**

- 删除临时脚本、`tests/.tmp-e2e`、`tests/node_modules` junction，停本地服务；确认 `git status` 仅含预期文件且 `assets/map-config.js` 索引 blob 仍为占位。
- `git add` 预期文件（不要 `git add -f assets/map-config.js`），提交信息如 `feat(map): 紧凑化手机端地图页顶栏与可折叠图例`，推送 `origin main`。
- 通过代理核对 GitHub Pages 构建 `built` 与在线站关键资源 200、在线移动端复测（可选）。
