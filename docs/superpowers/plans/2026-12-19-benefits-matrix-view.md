# 权益清单「季节 × 距离」二维表视图 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 在权益清单保留现有逐行明细为默认视图，新增「明细 / 季节 × 距离」切换按钮；二维表按 9 种推荐季节成行、按 7 个固定距离档成列分布 112 个景点标签，与筛选、搜索共用同一数据口径。

**Architecture:** 纯距离分档函数放入 `assets/core.js` 并单测；界面状态 `ui.benefitView` 仅存内存（默认 `'list'`），`assets/app.js` 复用 `filterAttractions`、`seasonInfoFor`、`benefitSpotDistance` 生成语义化 `<table>`，`assets/styles.css` 负责暖金手帖风格、移动端表格容器内横向滚动与季节列固定；静态资源变化同步把 `sw.js` 缓存名升至 `v11`。

**Tech Stack:** 零构建静态 HTML/CSS/经典脚本（ES5 风格）+ Node 内置 `assert` 单测 + Playwright e2e。

**Spec:** `docs/superpowers/specs/2026-12-19-benefits-matrix-view-design.md`

## Global Constraints

- 零构建、纯静态、经典脚本；数据仍存 `localStorage['guanzhong-roam-v1']`；`schemaVersion` 保持 `1`、`catalogVersion` 保持 `2027.3`。
- 持续声明不是官方应用，不提供购卡、预约、核销或登录，以「畅游西安 / 陕西旅游年票」官方小程序为准。
- 所有用户输入与数据字段进入 HTML 前必须经 `Core.escapeHTML` / `esc()`；损坏或非法导入不得覆盖现有状态。
- 高德 Key 与安全密钥只能存在于本机 `assets/map-config.js` 及 `localStorage['guanzhong-roam-map-v1']`；不读取、不打印、不提交 `assets/map-config.js`；索引必须保持占位 blob `dd13d2fb9c5c234224950289a7e278eecee55654`（`S` 标记）；禁止 `git add -A` / `git add -f assets/map-config.js`。
- 既有 100 项年卡权益的字段、价格、次数、规则、季节、编号与 `legacyIdMap`/`routes` 不改动；12 处免费景点仅限 `freeSpots`（id 101–112）。
- 年卡统计口径不变：`getStats`、首页/行囊总账、待用免费价值、自动推荐只算 100 项年卡权益；免费景点到访/行程不污染年卡口径。
- 筛选、视图切换、图例开合、筛选面板、家菜单等 UI 状态只存内存，不落盘不进备份。
- 修改静态资源必须升级 `sw.js` 的 `CACHE_NAME`（本轮 `guanzhong-roam-2027-v10` → `guanzhong-roam-2027-v11`）并同步测试与 README。
- 不自动 push；完成后本地合并回 `main`。

## Review Focus

1. **筛选/搜索/空态跨视图一致**：在二维表视图下改城市/搜索/清空筛选，标签总数、摘要与明细视图一致；切换视图不丢筛选条件，空态时切换按钮仍在且可恢复。
2. **家与距离边界**：未设家时只显示单列「未设家」并提示设家；设家后固定 7 个距离档，缺坐标进「距离未知」列；清家后恢复单列且标签总数不变，已用尽/非当季不误标当季。
3. **当季语义不回归**：二维表逐项沿用 `seasonInfoFor`，用尽年卡或非当季项不高亮、无当季徽标；行头只在存在当季标签时显示「当季」。
4. **点击与可达性**：点击二维表标签打开既有景点详情，关闭后保持二维表视图与筛选；切换按钮有 `aria-pressed`，切换后焦点留在当前按钮；表头为语义 `<th scope>`。
5. **移动端溢出与明细回归**：390px/320px 下页面本身无横向溢出，只有表格容器内部横向滚动且首列固定；切回明细后既有 7 列/卡片布局与既有 458 项断言不受影响。

---

### Task 1: 核心距离分档函数与缓存升级

**Files:**
- Modify: `assets/core.js`（`formatDistance` 附近新增常量与纯函数，底部导出）
- Modify: `sw.js`（`CACHE_NAME` → `guanzhong-roam-2027-v11`）
- Test: `tests/core.test.js`、`tests/dataset.test.js`

**Interfaces:**
- Consumes: 既有 `Core.formatDistance`、`Core.distanceKm`。
- Produces: `Core.DISTANCE_BANDS: string[]`（固定 7 档）、`Core.distanceBand(km: number): string`（返回档位文案，非法输入返回 `''`）。

- [x] **Step 1: Write the failing unit test**

在 `tests/core.test.js` 末尾 `console.log` 之前新增：

```js
test('距离分档：7 个固定档位边界与非法输入', () => {
  assert.deepStrictEqual(core.DISTANCE_BANDS, ['≤5 km', '5–10 km', '10–20 km', '20–50 km', '50–100 km', '100–200 km', '>200 km']);
  assert.strictEqual(core.distanceBand(0), '≤5 km');
  assert.strictEqual(core.distanceBand(5), '≤5 km');
  assert.strictEqual(core.distanceBand(5.01), '5–10 km');
  assert.strictEqual(core.distanceBand(10), '5–10 km');
  assert.strictEqual(core.distanceBand(20), '10–20 km');
  assert.strictEqual(core.distanceBand(50), '20–50 km');
  assert.strictEqual(core.distanceBand(100), '50–100 km');
  assert.strictEqual(core.distanceBand(200), '100–200 km');
  assert.strictEqual(core.distanceBand(200.1), '>200 km');
  assert.strictEqual(core.distanceBand(-1), '');
  assert.strictEqual(core.distanceBand(NaN), '');
  assert.strictEqual(core.distanceBand(Infinity), '');
  assert.strictEqual(core.distanceBand('5'), '');
});
```

同步把 `tests/dataset.test.js` 中 SW 断言（约 419 行）改为 `guanzhong-roam-2027-v11`。

- [x] **Step 2: Run test to verify it fails**

Run: `node tests/core.test.js`
Expected: FAIL（`core.DISTANCE_BANDS` 为 `undefined` 或 `core.distanceBand` 不是函数）。

- [x] **Step 3: Implement core helper and bump SW**

在 `assets/core.js` 的 `formatDistance` 后新增：

```js
var DISTANCE_BANDS = ['≤5 km', '5–10 km', '10–20 km', '20–50 km', '50–100 km', '100–200 km', '>200 km'];

function distanceBand(km) {
  if (typeof km !== 'number' || !isFinite(km) || km < 0) return '';
  if (km <= 5) return DISTANCE_BANDS[0];
  if (km <= 10) return DISTANCE_BANDS[1];
  if (km <= 20) return DISTANCE_BANDS[2];
  if (km <= 50) return DISTANCE_BANDS[3];
  if (km <= 100) return DISTANCE_BANDS[4];
  if (km <= 200) return DISTANCE_BANDS[5];
  return DISTANCE_BANDS[6];
}
```

底部 `return { ... }` 增加 `DISTANCE_BANDS: DISTANCE_BANDS, distanceBand: distanceBand`。`sw.js` 第 4 行改为 `var CACHE_NAME = 'guanzhong-roam-2027-v11';`。

- [x] **Step 4: Run tests to verify they pass**

Run:
```
node tests/core.test.js
node tests/dataset.test.js
node --check assets/core.js
node --check sw.js
```
Expected: core 53 项全部通过；dataset PASS；两个 `--check` 退出码 0。

- [x] **Step 5: Commit**

```bash
git add assets/core.js sw.js tests/core.test.js tests/dataset.test.js
git commit -m "feat(core): 新增距离分档纯函数并升级缓存 v11"
```

---

### Task 2: 权益清单二维表切换视图（逻辑、样式与 e2e）

**Files:**
- Modify: `assets/app.js`（`ui` 状态、`renderBenefitResults` 切换与二维表渲染、`case 'benefit-view'`）
- Modify: `assets/styles.css`（切换按钮、二维表、chip、移动端滚动与固定首列）
- Test: `tests/e2e.mjs`（新增二维表断言并保留既有 458 项）

**Interfaces:**
- Consumes: `Core.DISTANCE_BANDS`、`Core.distanceBand(km)`、既有 `Core.filterAttractions`、`Core.usageOf`、`isFreeOpen`、`seasonInfoFor`、`benefitSpotDistance`、`esc`、`syncBenefitResults`、`openAttraction`。
- Produces: `ui.benefitView`（`'list' | 'matrix'`，默认 `'list'`）；DOM：`.view-switch [data-action="benefit-view"][data-view]`、`.matrix-hint`、`.ledger-matrix-wrap > table.ledger-matrix`、行 `tr[data-season]`、行头 `.mx-row-count` / `.season-flag`、列头 `.mx-col-count`、单元格 `.mx-cell`、标签 `.mx-chip[data-id]`（状态类 `is-free-open` / `is-season` / `is-visited` / `is-exhausted`）。

- [x] **Step 1: Write failing e2e checks**

1. 在 `tests/e2e.mjs` 桌面权益清单 `await shot('desktop-benefits.png');`（约 719 行）之后、`// —— 景点详情` 之前插入二维表测试块：
   - 默认明细：`.view-switch [data-action="benefit-view"]` 为 2 个，文案 `明细`、`季节 × 距离`，`aria-pressed` 为 `true|false`，`.ledger-row` 112。
   - 点击 `[data-view="matrix"]` 后：`.ledger-row` 0、`.ledger-head` 0；`.ledger-matrix` 存在且为 `<table>`；按钮 `aria-pressed` 为 `false|true` 且 `document.activeElement` 的 `data-view === 'matrix'`。
   - 未设家：表头恰好 2 列，首列文案 `季节 / 距离`，次列含 `未设家` 与 `112`；9 个季节行按 `四季皆宜|春秋两季|春夏秋三季|夏秋两季|冬春两季|春季|夏季|秋季|冬季` 顺序；行计数之和 112；`.matrix-hint` 文案包含 `设家`。
   - 未设家标签：`.mx-chip` 112、`.mx-chip.is-free-open` 12、`.mx-chip.is-season` 36；高亮行恰为 `四季皆宜`、`冬春两季`、`冬季` 且行头 `.season-flag` 文本 `当季`，`夏季` 不高亮；`caption` 含「推荐季节」。
   - 设家演示：`await page.evaluate(() => { RoamApp.state.home = { lng: 108.94, lat: 34.26 }; RoamApp.refresh(); }); await settle();` → 表头 9 列（`季节 / 距离` + 7 档 `≤5 km`、`5–10 km`、`10–20 km`、`20–50 km`、`50–100 km`、`100–200 km`、`>200 km`），列计数之和 112，总标签 112；`await noOverflow('桌面权益清单二维表'); await shot('desktop-benefits-matrix.png');` 后再清家并 `refresh()`。
   - 缺坐标列：在 evaluate 内临时 `delete window.ROAM_COORDS['101']` 并 `RoamApp.refresh()`，断言第 9 列表头含 `距离未知` 且计数 1、101 标签位于该列第 8 列（`cellIndex === 8`）且 `closest('td')` 内含「陕西历史博物馆」；恢复 `ROAM_COORDS['101']`、`home = null` 并 `refresh()` 后恢复单列 `未设家`。
   - 筛选/搜索共用：在二维表下 `selectOption('#filter-city', '西安')` → 标签 42 且摘要含 `筛出 42 项`；点 `.filter-bar [data-action="clear-filters"]` → 仍为二维表且标签 112；搜索 `滑雪` → 标签 2 且结果文本含 `际华冰雪`、`热雪奇迹`；搜索 `不存在的关键词xyz` → `.empty-state--ledger` 可见、无 `.ledger-matrix`、切换按钮仍在且 `matrix` 按下；点空态清空 → 二维表 112 标签。
   - 标签打开详情：点 `.ledger-matrix .mx-chip[data-id="101"]` → `#sheet[open] #log-visit-form`、`#sheet-title` 为 `陕西历史博物馆`；`Escape` 关闭后仍为 `.ledger-matrix` 且 `matrix` 按钮 `aria-pressed="true"`。
   - 切回明细：点 `[data-view="list"]` → `.ledger-row` 112、`.ledger-matrix` 0、`aria-pressed` 为 `true|false`，焦点在 `list` 按钮。
2. 移动端 390px 在 `mShot('mobile-benefits.png')` 与移动端详情测试之间插入：
   - 点切到二维表：未设家单列、112 标签、页面 `scrollWidth <= clientWidth + 1`。
   - 设家 `{ lng: 108.94, lat: 34.26 }` 并 `refresh()`：表头 8 列且含 `≤5 km`、标签 112、页面不溢出；`.ledger-matrix-wrap` 的 `scrollWidth > clientWidth`、`overflowX` 为 `auto`/`scroll`、左右边界在视口内；`tbody th` 的 `position === 'sticky'`；`await mShot('mobile-benefits-matrix.png');`。
   - 清家、切回明细：`.ledger-row` 112、`.ledger-matrix` 0。
3. 320px 在 `xSearch` 断言之后、`xp.evaluate(() => RoamApp.openAttraction(1))` 之前插入：
   - 切二维表未设家：单列、112 标签、页面不溢出、包裹容器右边界 `<= 320`、首列 `position === 'sticky'`。
   - 设家并 `refresh()`：8 个表头、页面不溢出而包裹容器 `scrollWidth > clientWidth`、右边界 `<= 320`。
   - 清家并切回明细：`.ledger-row` 112。

- [x] **Step 2: Run e2e to verify new checks fail**

启动本地服务并临时建立 `tests\node_modules` junction 后运行 `node tests/e2e.mjs`；预期新二维表断言 FAIL（页面尚无 `.ledger-matrix` / 切换按钮），既有断言仍 PASS。

- [x] **Step 3: Implement app logic in `assets/app.js`**

1. `ui` 增加 `benefitView: 'list'`（不写入 localStorage/备份）。
2. 在 `benefitSpotDistance` 之后新增：
   - `var MATRIX_SEASON_ORDER = ['四季皆宜', '春秋两季', '春夏秋三季', '夏秋两季', '冬春两季', '春季', '夏季', '秋季', '冬季'];`
   - `function benefitMatrixColumns(items)`：未设家（`Core.normalizePlacePoint(state.home)` 为空）返回 `[{ key: 'unset', label: '未设家' }]`；设家返回 `Core.DISTANCE_BANDS` 映射为 `{ key: band, label: band }`，若 `items` 中存在 `benefitSpotDistance(a).kind === 'none'` 再追加 `{ key: 'unknown', label: '距离未知' }`。
   - `function benefitMatrixBucket(a)`：`benefitSpotDistance(a)` 的 `kind` 为 `unset` → `'unset'`、`none` → `'unknown'`，否则 `Core.distanceBand(dist.km) || 'unknown'`。
   - `function benefitMatrixChipHTML(a)`：用 `Core.usageOf`、`isFreeOpen`、`seasonInfoFor`、`benefitSpotDistance` 生成 `<button class="mx-chip ..." type="button" data-action="open-attraction" data-id="...">`；`is-season` 取 `season.highlight`，`is-free-open` 取免费景点，`is-visited` 取 `u.used > 0`，`is-exhausted` 取 `!freeOpen && u.exhausted`；免费景点内置 `<span class="mx-chip-tag">免</span>`，已到访 / 已用尽显示 `<span class="mx-chip-mark" aria-hidden="true">✓ / ×</span>`；`aria-label` 与 `title` 经 `esc()`，包含完整名称、`免费开放景点`（如适用）、`推荐游玩：season.text`、`距家 dist.text`（未设家为 `未设家`）与状态文案（年卡`未使用 / 已用 x / y 次 / 次数已用完`，免费`未到访 / 已到访 x 次`）；名称文本用 `esc(a.name)`。
   - `function benefitMatrixHTML(filtered)`：按 `MATRIX_SEASON_ORDER` 分组且只输出非空行；9 种之外的数据兜底并入末尾「其他」行（当前数据不会触发）。列见 `benefitMatrixColumns(filtered)`。输出未设家时 `<p class="matrix-hint">尚未设家，距离仅按「未设家」一列显示；到地图页右下角「家」设家后，可按 7 个距离档查看分布。</p>`，随后 `.ledger-matrix-wrap > table.ledger-matrix`：`<caption class="visually-hidden">筛选结果按推荐季节与距家距离分布</caption>`；`thead` 首格 `<th scope="col" class="mx-corner">季节 / 距离</th>`，其余列头含 `.mx-col-label` 与 `.mx-col-count`（该列标签数）；`tbody` 行 `<tr class="mx-row[ is-season]" data-season="...">`，行首 `<th scope="row" class="mx-season">` 含 `.mx-season-name`（季节全称）、`.mx-row-count`、行内存在 `season.highlight` 时 `<span class="season-flag">当季</span>`；单元格 `<td class="mx-cell">` 非空时内含 `.mx-chips` 与对应 chip，空时 `<span aria-hidden="true">—</span>`。全部动态文本经 `esc()`。
3. `renderBenefitResults()`：
   - 在筛选摘要右侧新增 `.filter-bar-actions`，内含 `.view-switch[role="group"][aria-label="权益显示方式"]`（两个 `button.view-switch-btn`，`data-action="benefit-view"`，`data-view="list"|"matrix"`，`aria-pressed`，激活加 `is-active`）与既有清空按钮 / 全册说明。
   - 空态逻辑保持并返回（切换按钮仍在）。
   - `if (ui.benefitView === 'matrix') { html += benefitMatrixHTML(filtered); return html; }`；否则走既有 `.ledger-head` + `.ledger-row` 渲染不动。
4. 点击事件 switch 新增 `case 'benefit-view'`：读取 `data-view`，仅接受 `list`/`matrix`；与当前不同时更新 `ui.benefitView` 并 `syncBenefitResults()`；随后聚焦 `#benefit-results [data-action="benefit-view"][data-view="<view>"]`。

- [x] **Step 4: Implement styles in `assets/styles.css`**

在权益清单样式区（`ledger-head` 之前或之后）新增基础规则，并只在 `@media (max-width: 959px)` 中做尺寸微调：

- `.filter-bar-actions` 横向可换行右对齐；`.view-switch` 分段控件（边框 `var(--line-strong)`、底色淡纸色、圆角 2–3px）；`.view-switch-btn` 高约 34px、字号 12.5px、`is-active` 用 `var(--pine)` 底 + `var(--paper-light)` 字；`:focus-visible` 可见焦点。
- `.matrix-hint` 小字说明；`.ledger-matrix-wrap` 边框、纸色底、`overflow-x: auto`、`max-width: 100%`。
- `.ledger-matrix` 宽 100%、`border-collapse: separate; border-spacing: 0;`；首列 `.mx-corner` / `.mx-season` `position: sticky; left: 0; z-index: 1;`（角格 `z-index: 2`）且使用不透明纸色背景；季节行 `tr.is-season .mx-season` 用暖金渐变背景 + `inset 4px 0 0 var(--gold)`；数据单元格与表头 `min-width: 128px`、首列 `min-width: 108px`，细线分隔、左对齐、顶部对齐；`.mx-season-name` 加粗、`.mx-row-count` / `.mx-col-count` 小胶囊；`.mx-col-label` 加粗。
- `.mx-chips` flex wrap 间距 5px；`.mx-chip` 小号按钮（11.5px、圆角 2px、边框 `var(--line-strong)`、纸白底，hover/focus-visible 强调）；`.is-season` 金色边框 + 暖金渐变底；`.is-free-open` 虚线边框；`.is-exhausted` 弱化 + 名称划线；`.mx-chip-tag` 金色「免」徽标；`.mx-chip-mark` 青绿 ✓ / 朱砂 ×。
- `@media (max-width: 959px)`：`.filter-bar-actions` 占满可用宽度并保持切换按钮与清空链接不换行挤压；二维表字号/单元格最小宽度略缩小、首列宽约 92px；确保 `.ledger-matrix-wrap` 不超出页面内容宽度。

- [x] **Step 5: Run tests to verify all pass**

Run: `node tests/e2e.mjs`（需 4173 服务与 `tests\node_modules` junction）。
Expected: 既有 458 项 + 新增二维表检查全部 PASS，0 FAIL；无 console/page 错误。

- [x] **Step 6: Commit**

```bash
git add assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat(benefits): 新增季节 × 距离二维表切换视图"
```

---

### Task 3: 文档、截图、真实冒烟与最终验证

**Files:**
- Modify: `README.md`、`docs/superpowers/specs/2026-12-19-benefits-matrix-view-design.md`
- Modify: `docs/superpowers/plans/2026-12-19-benefits-matrix-view.md`（勾选复选框）
- Add/Update: `docs/screenshots/desktop-benefits-matrix.png`、`docs/screenshots/mobile-benefits-matrix.png`（以及本轮重拍的 `desktop-benefits.png`、`mobile-benefits.png` 等仅限相关截图）

**Interfaces:**
- Consumes: 前两个任务完成的功能、测试总数与截图。
- Produces: 与实现一致的 README / 设计说明 / 计划 / 截图记录。

- [x] **Step 1: Update spec and plan status**

设计文档状态改为「已实现」，追加实现与验证记录（分支、提交、dataset/core/e2e 结果、真实冒烟结果、独立审查结论）；实施计划所有 `- [x]` 改 `- [x]`。

- [x] **Step 2: Update README**

- 权益清单页面表（约 87 行）补充「默认明细视图，可切换『季节 × 距离』二维表」；「权益清单表格」条目新增二维表说明：9 行固定顺序、7 个距离档（半开边界）、未设家单列提示、缺坐标「距离未知」、chip 状态与点击详情、筛选/搜索共用、视图切换只存内存。
- 修正推荐季节条目中免费景点分布错误为「5 项四季皆宜、5 项春秋两季、1 项春季、1 项春夏秋三季」；理顺 7 列表头文案（`季节｜权益 / 景点｜卡内权益｜使用进度｜距离｜参考门票｜>`）。
- 更新缓存说明 `v10` → `v11`、e2e 检查总数（填入实际通过数）、核心测试数（53 项）、截图与文件树说明、真实冒烟记录。
- 检查所有 `v10` / 旧总数引用并同步（历史记录段落可保留为历史，但需明确标注）。

- [x] **Step 3: Screenshots and live smoke**

- 运行 e2e 生成矩阵截图；只保留本轮相关截图变更（`desktop-benefits.png`、`desktop-benefits-matrix.png`、`mobile-benefits.png`、`mobile-benefits-matrix.png` 等），用 `git checkout -- <path>` 还原无关截图。
- 用临时 Playwright 脚本对本机真实高德配置做一次地图冒烟（不读取/打印 `assets/map-config.js`）：进入 `#/map`，确认地图就绪、112 图钉、0 console/page 错误，随后删除临时脚本。若网络不可用，如实记录并注明地图代码未改动。

- [x] **Step 4: Final verification**

Run:
```
node tests/dataset.test.js
node tests/core.test.js
node tests/e2e.mjs
```
并对所有修改的 JS 执行 `node --check`。Expected: dataset PASS；core 53 项 PASS；e2e 全部 PASS（0 FAIL）；所有 `--check` 退出码 0。核对 `git ls-files -s assets/map-config.js` 仍为占位 blob `dd13d2fb…`、`git ls-files -v assets/map-config.js` 为 `S`。

- [x] **Step 5: Commit and cleanup**

```bash
git add README.md docs/superpowers/specs/2026-12-19-benefits-matrix-view-design.md docs/superpowers/plans/2026-12-19-benefits-matrix-view.md docs/screenshots/desktop-benefits.png docs/screenshots/desktop-benefits-matrix.png docs/screenshots/mobile-benefits.png docs/screenshots/mobile-benefits-matrix.png
git commit -m "docs: 更新权益二维表说明、缓存 v11 与截图"
```

删除临时脚本、`tests/.tmp-e2e`、`tests/node_modules` junction 与本地日志；停止 4173 服务。按用户既有选择在本地快进合并回 `main`、删除功能分支、不自动 push，合并后在 `main` 复跑全部测试。
