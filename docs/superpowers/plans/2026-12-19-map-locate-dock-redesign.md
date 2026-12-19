# 漫游地图定位、右下角控件与移动筛选实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 按设计说明改造漫游地图页的自动实时定位、右下角地点/图例控件、家按钮弹出菜单、移动端筛选收纳，并移除地点提示栏、自有归因行与高德 Logo/版权标识。

**Architecture:** 保持零构建经典脚本。`assets/app.js` 负责地图页 DOM、状态与事件；`assets/styles.css` 负责工具条/右下角 dock/移动端滤镜面板/高德标识隐藏；`sw.js` 缓存升 v8；e2e 使用现有高德与定位替身验证行为。

**Tech Stack:** 原生 HTML/CSS/JS，Node 测试，Playwright e2e，高德 JS API 2.0（仅冒烟）。

**Spec:** `docs/superpowers/specs/2026-12-19-map-locate-dock-redesign.md`

## Global Constraints

- 不改 `assets/data.js`、`assets/coords.js`、`schemaVersion`，不改价格 / 次数 / 规则 / 推荐季节 / 备份结构。
- 不新增 `home` / `myLocation` / `pickMode` 取值；菜单开合与筛选状态只存内存。
- 所有用户输入进入 HTML 前经 `esc()`；导入损坏数据不得覆盖当前状态（本次不碰导入）。
- 公开仓库 `assets/map-config.js` 保持占位 blob `dd13d2fb9c5c234224950289a7e278eecee55654`（370 字节）；不读取、不打印、不提交本机真实凭据，禁止 `git add -A` / `git add -f assets/map-config.js`。
- 修改静态资源后 `CACHE_NAME` 升 `guanzhong-roam-2027-v8` 并同步 `tests/dataset.test.js`。
- 设计说明中「隐藏高德 Logo/版权」为用户明确选择，实施时记录 Key/条款风险。

## Review Focus

- 进入地图自动定位未返回就离页 / 重进：旧回调不得写状态或移动新地图（token 守卫）。
- 无定位 / 定位失败 / 仍有旧 `myLocation`：自动定位失败保留旧值，视角回退到旧定位或 fitView，不报错。
- 手机折叠态与展开态：城市与搜索折叠时不可见，展开后可见且 320px 无横向溢出；预览卡不被右下角按钮遮挡。
- 家菜单：未就绪/回退时按钮禁用且菜单隐藏；无家/无定位时菜单项禁用态正确；点选模式点图钉仍开预览。
- 图例与右下角按钮：图例展开后仍位于右下角，不覆盖按钮行；无 `.map-pickbar`、`.map-attribution`；AMap 标识被隐藏。

---

### Task 1: 地图定位、家菜单与右下角 dock（结构、行为与样式）

**Files:**
- Modify: `assets/app.js`
- Modify: `assets/styles.css`
- Test: `tests/e2e.mjs`

**Interfaces:**
- Consumes: `Core.normalizePlacePoint`, `Core.wgs84ToGcj02`, `Core.selectMapAttractions`, `saveState`, `toast`, `notifySaved`, `syncMapPage(opts)`.
- Produces:
  - `ui.mapView.homeMenuOpen: boolean`（reset in `initMapPage`/`teardownMapPage`）。
  - DOM：`.map-dock` 内 `#map-legend-wrap`、`#map-home-menu-wrap`（按钮 `[data-action="map-home-menu"]`）、`[data-action="map-locate"]`；菜单 `#map-home-menu` 动作 `map-home-pick` / `map-home-from-me` / `map-home-clear` / `map-pick-cancel`；删除 `.map-pickbar`、`.map-attribution`、`.map-place-tools`、`map-me-clear`。
  - 函数：`locateMe(opts)` 自动实时定位（`maximumAge: 0`）；`centerOnMyLocation()` 按钮只回中；`toggleHomeMenu()` / `cancelHomePick()` / `reposition` 等。

- [x] **Step 1: 更新 `assets/app.js` 地图页骨架**
  - `renderMapPage` 移除 `.map-place-tools` 与 `.map-attribution`；新增 `.map-dock`（图例 wrap、`.map-place-tools` 含「家」菜单按钮和「我的位置」）；新增 `#map-home-menu` 弹出菜单容器与 `data-filters-open="false"` 初始属性。
  - 删除 `mapAttributionText` 及 `syncMapPage` 中的 attribution 更新。
  - `ui.mapView` 增加 `homeMenuOpen: false`；`initMapPage`/`teardownMapPage` 重置。

- [x] **Step 2: 实现定位与家菜单行为，删除 pickbar/清除我的位置**
  - `locateMe()` 改为实时请求 `{ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }`；成功写入 `state.myLocation`、保存、重绘并移动视角；失败保留旧值并 toast；自动调用不弹成功 toast。
  - 地图 `ready` 后自动调用：已有 `myLocation` 先回中，再 `locateMe({ auto: true })`；失败且无旧定位时对当前模式 `fitMapView`。
  - `[data-action="map-locate"]` 只调用 `centerOnMyLocation()`，不请求定位；无定位 / 定位中 / 未就绪禁用。
  - 家按钮菜单：`map-home-menu` 开合、`map-home-pick` 进入点选、`map-home-from-me`、`map-home-clear`、`map-pick-cancel`；禁用态与文案同步；点选模式点空白设家、点图钉照常看预览；点击外部关闭菜单。
  - 删除 `pickbarModel/pickbarHTML/clearMyLocation/cancelMapLocate` 等 pickbar 专用代码与 `map-me-clear`、`map-notice-dismiss`、`map-locate-cancel` 分支；`Esc` 取消点选或定位并关闭菜单。
  - `syncMapPage` 禁用逻辑覆盖 dock 内按钮；回退时家菜单隐藏。

- [x] **Step 3: 更新 `assets/styles.css`**
  - 新增 `.map-dock` 右下角布局、按钮行、家菜单样式；`.map-legend-wrap` 移入 dock，桌面图例位于按钮行上方右对齐，手机图例按钮与「家」「我的位置」同行靠右、展开面板在按钮行上方右对齐。
  - 手机 `.map-card` 底部上移避开 dock；删除 `.map-pickbar*`、`.map-attribution`、工具条内 `.map-place-tools` 旧布局样式。
  - 添加 `#map-canvas .amap-logo, #map-canvas .amap-copyright, #map-canvas .amap-mcode { display: none !important; }`。
  - 地图未就绪 dock 禁用态、菜单项禁用态与焦点样式。

- [x] **Step 4: 更新 e2e 地图定位/家菜单/布局断言**
  - 进入地图自动实时定位：`maximumAge === 0`、更新 GCJ-02 状态、视角移动；再次进入先回中并重新请求；按钮点击不增加 geolocation 调用；无定位按钮禁用。
  - 家菜单：开合、三项动作与禁用态、点选、用当前位置设家、清除家；无 `.map-pickbar`、`[data-action="map-me-clear"]`；定位失败只 toast；旧 token 守卫保留。
  - dock / 图例右下角坐标断言；无 `.map-attribution`；注入 `.amap-logo` / `.amap-copyright` / `.amap-mcode` 计算样式隐藏。
  - 移除旧 pickbar/归因/清除我的位置断言；更新移动端紧凑高度预期（单行）与预览卡不遮挡。

- [x] **Step 5: 运行验证并提交**
  - Run: `node tests/dataset.test.js`、`node tests/core.test.js`、`node --check assets/app.js`、临时挂 Playwright junction 启动 4173 跑 `node tests/e2e.mjs`。
  - Expected: 全部 PASS / FAILED 0（如 sw 断言未改则保持 v7，Task 3 统一升级 v8）。
  - Commit: `feat(map): 重构定位、家菜单与右下角控件`.

---

### Task 2: 手机端城市与搜索收进筛选面板

**Files:**
- Modify: `assets/app.js`
- Modify: `assets/styles.css`
- Test: `tests/e2e.mjs`

**Interfaces:**
- Consumes: `syncMapFilterUI(page)`、`ui.mapView.filtersOpen`、现有 `#map-city` / `#map-search` / `#map-filter-panel`。
- Produces: `.map-page[data-filters-open="true|false"]` 由 `syncMapFilterUI` 同步；移动端 CSS 折叠/展开规则。

- [x] **Step 1: 更新 `syncMapFilterUI` 与 `map-clear-filters`**
  - 在 `syncMapFilterUI` 设置 `page.setAttribute('data-filters-open', open ? 'true' : 'false')`。
  - `map-clear-filters` 聚焦 `#map-search` 前检查其为可见（`offsetParent !== null` 或计算样式可见），隐藏时不强行聚焦。

- [x] **Step 2: 更新手机端 CSS**
  - ≤959px 折叠态：隐藏 `.map-quick-row > .map-select-wrap` 与 `.map-search-wrap`；工具条单行显示模式、计数、筛选按钮（约 42px 高），无横向溢出。
  - 展开态：`.map-quick-row { display: contents; }`；筛选按钮留在首行，城市下拉与搜索框为第二行两列，`#map-filter-panel` 在其下 2 列 5 下拉；320px 无横向溢出；桌面布局不变。
  - 空态清除筛选按钮仍可用。

- [x] **Step 3: 更新 e2e 移动端断言**
  - 折叠态：`#map-city` / `#map-search` 不可见，工具条高度显著降低且 ≤60px（390×844 与 320×640 无横向溢出）。
  - 展开态：城市、搜索、5 个下拉全部可见；原有筛选功能断言更新为先展开面板再操作城市/搜索。
  - 进入 / 离开地图页重置 `filtersOpen` 与 `data-filters-open="false"`。

- [x] **Step 4: 运行验证并提交**
  - Run: `node --check assets/app.js` + e2e。
  - Expected: 全部 PASS / FAILED 0。
  - Commit: `feat(map): 手机端城市与搜索收进筛选面板`.

---

### Task 3: 缓存 v8、文档、截图与真实高德冒烟

**Files:**
- Modify: `sw.js` (`CACHE_NAME = 'guanzhong-roam-2027-v8'`)
- Modify: `tests/dataset.test.js`
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-12-19-map-locate-dock-redesign.md`
- Modify: `docs/superpowers/plans/2026-12-19-map-locate-dock-redesign.md`
- Screenshots: `docs/screenshots/desktop-map*.png`, `mobile-map*.png` 等地图相关截图

- [x] **Step 1: 升级 SW 缓存并同步测试断言**
  - `sw.js` `CACHE_NAME` 改为 `guanzhong-roam-2027-v8`；`tests/dataset.test.js` 断言同步；`node tests/dataset.test.js` PASS。

- [x] **Step 2: 更新 README 与设计/计划文档**
  - README：漫游地图功能表、地图说明（自动实时定位、按钮只回中、家菜单、删除清除我的位置与地点栏、右下角图例/按钮、移除归因行与隐藏高德标识并注明风险、手机筛选折叠）、测试数、SW v8、验证记录。
  - 设计文档状态改「已实现」并补实现备注；计划全部勾选。

- [x] **Step 3: 重拍截图与真实高德冒烟**
  - 使用本机真实凭据（不读取/不输出内容）跑冒烟：自动定位视角、我的位置回中、家菜单三项、图例与按钮右下角、AMap Logo/版权隐藏、手机折叠/展开筛选；重拍地图截图。
  - e2e 运行后还原无关截图 diff。

- [x] **Step 4: 最终验证并提交**
  - Run: `node tests/dataset.test.js`、`node tests/core.test.js`、所有 JS `node --check`、e2e 全量、`git ls-files -s assets/map-config.js` 核对占位 blob。
  - Commit: `docs: 更新地图定位与右下角控件说明、缓存 v8 与测试记录`.

## 执行备注

- Task 1 与 Task 2 因 `tests/e2e.mjs` 为单体脚本且全部新断言已先行写入，合并为一次 RED→GREEN 测试周期与单个提交 `240da38 feat(map): 重构定位、家菜单、右下角控件与移动端筛选`；功能与断言均覆盖计划中的任务 1、任务 2 全部内容。
- 独立审查后修复 2 个 Important 缺陷（移动端家菜单被预览卡遮挡、无图例时图例按钮未隐藏）并更新 README 隐私说明；静态资源变更按约定将 `CACHE_NAME` 从 v8 再升到 `guanzhong-roam-2027-v9`，e2e 扩至 421 项。
