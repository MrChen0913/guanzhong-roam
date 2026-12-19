# 权益与地图筛选统一＋「当日可约」筛选实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 权益页与地图页共用同一套筛选条件与实现（含新增的「预约要求」：全部 / 当日可约 / 需提前预约），地图新增筛选收进默认折叠的「筛选」面板，不破坏手机端紧凑地图页。

**Architecture:** `assets/core.js` 的 `filterAttractions` 成为唯一筛选实现，`selectMapAttractions` 只做归一化后委托；`assets/app.js` 抽出两页共用的筛选项 `<option>` 构建函数，权益页把新下拉放进现有 6 列栅格，地图页用工具条「筛选」按钮 + 默认收起的面板承载 5 个下拉（等级 / 类别 / 权益类型 / 使用状态 / 预约要求），城市与搜索保留在主行。`sw.js` 缓存升 v7，补 core / e2e 断言与 README。

**Tech Stack:** 零构建纯静态 HTML / 经典脚本（ES5 风格 IIFE）/ CSS / Node 测试 / Playwright e2e（测试替身，不访问真实高德）。

**Spec:** `docs/superpowers/specs/2026-12-19-unified-filters-bookable-design.md`

## Global Constraints

- 不改 `assets/data.js`、`assets/coords.js`；`schemaVersion` 仍为 1；不改 `gatePrice` / `cardPrice` / `limit` / `rule` / `bestMonths` / `bestSeason`；不新增 `home` / `myLocation` / `pickMode` 取值或状态字段（筛选状态只存内存，不落盘、不进导出备份）。
- 不读取、不打印、不提交本机 `assets/map-config.js`（`git ls-files -v` 为 `S`，索引 blob 应为 `dd13d2fb9c5c234224950289a7e278eecee55654` / 370 字节）；只用显式路径 `git add`，禁止 `git add -f assets/map-config.js` 或 `git add -A`。
- 所有进入 HTML 的字段继续走 `Core.escapeHTML` / `esc()`；新选项只允许静态枚举文案与固定值比较，不拼接未转义状态。
- 新选项/标签文案：`全部预约` / `当日可约` / `需提前预约`；值 `all` / `sameDay` / `advance`。`当日可约 = (reservationDays || 0) === 0`。
- 测试不访问真实高德；e2e 运行方式：临时把 `tests\node_modules` junction 到 `C:\Users\Administrator\.config\opencode\node_modules`，启动 `node server.js --port 4173`，用 `C:\Users\Administrator\.config\opencode\tools\node\node.exe tests/e2e.mjs` 运行；结束后删除 junction、`tests/.tmp-e2e` 并停止服务。运行 e2e 会重写 `docs/screenshots/`，提交前检查并还原无关截图 diff。
- 静态资源修改后 `sw.js` 的 `CACHE_NAME` 从 `guanzhong-roam-2027-v6` 升到 `guanzhong-roam-2027-v7`，同步 `tests/dataset.test.js` 与 README。

## Review Focus

1. **搜索超过 20 字 / 命中规则、标签、简介的词**：地图搜索应与权益页一样命中完整字段，不因旧 `slice(0, 20)` 或窄字段集漏掉结果（Task 1 core、Task 3 e2e）。
2. **合成数据 / 旧数据缺 `reservationDays`**：按 `0` 归入当日可约，不出现 `undefined !== 0` 被误分到「需提前预约」（Task 1 core）。
3. **旧状态值 `unvisited` 与非法 `bookable`**：`selectMapAttractions` 兼容 `unvisited`→`unused`；未知筛选值不把全部结果误清空（Task 1 core）。
4. **地图未就绪时新控件状态与折叠面板开合**：`#map-fallback` 场景下「筛选」按钮与面板下拉应为 disabled、面板保持 `hidden`，不产生报错（Task 3 e2e 回退上下文）。
5. **离开地图页 / 切行程模式再回来**：`filtersOpen` 重置为 `false`（面板默认收起），筛选值仍只在内存中且不导致布局/报错（Task 3 e2e）。

---

### Task 1: Core 统一筛选与「当日可约」

**Files:**
- Modify: `assets/core.js`
- Test: `tests/core.test.js`

**Interfaces:**
- Consumes: 现有 `Core.filterAttractions(attractions, filters, visits)`、`Core.selectMapAttractions(attractions, visits, filters)`、`Core.usageOf`。
- Produces:
  - `Core.filterAttractions` 新增识别 `filters.bookable`：`'sameDay'` 仅保留 `(a.reservationDays || 0) === 0`；`'advance'` 仅保留 `> 0`；`'all'` / 缺省 / 其他值不限制。其余字段行为不变。
  - `Core.selectMapAttractions(attractions, visits, filters)` 返回 `{ items, total }`，`items` 与 `Core.filterAttractions` 对同一组 `{ query, city, grade, category, benefit, status, bookable }` 完全一致；`status: 'unvisited'` 归一为 `'unused'`；`query` 不再截断 20 字；`total` 仍为 `list.length`。

- [x] **Step 1: 写 core 失败测试**

在 `tests/core.test.js` 的筛选测试区追加两个 `test(...)`：

```js
test('筛选：预约要求区分当日可约与需提前预约', () => {
  const sameDay = core.filterAttractions(attractions, { bookable: 'sameDay' }, []);
  const advance = core.filterAttractions(attractions, { bookable: 'advance' }, []);
  assert.strictEqual(sameDay.length, 70);
  assert.strictEqual(advance.length, 30);
  assert.ok(sameDay.some((a) => a.id === 2) && !sameDay.some((a) => a.id === 1));
  assert.ok(advance.some((a) => a.id === 1) && advance.some((a) => a.id === 15));
  assert.strictEqual(core.filterAttractions(attractions, { city: '西安', bookable: 'sameDay' }, []).length, 15);
  assert.deepStrictEqual(core.filterAttractions(attractions, { benefit: 'discount', bookable: 'sameDay' }, []).map((a) => a.id), [2]);
  const noDays = [{ id: 999, name: '合成项', city: '西安', area: '测试', grade: 'A', category: '休闲度假', cardPrice: 0, limit: 1 }];
  assert.strictEqual(core.filterAttractions(noDays, { bookable: 'sameDay' }, []).length, 1);
  assert.strictEqual(core.filterAttractions(noDays, { bookable: 'advance' }, []).length, 0);
  assert.strictEqual(core.filterAttractions(attractions, { bookable: 'all' }, []).length, 100);
});

test('地图筛选与权益清单共用同一套条件', () => {
  const visits = [
    { id: 'v1', attractionId: 5, date: '2026-12-18' },
    { id: 'v2', attractionId: 6, date: '2026-12-18' }
  ];
  const combos = [
    { city: '西安', grade: '5A' },
    { category: '演艺演出', city: '西安' },
    { benefit: 'discount', bookable: 'advance' },
    { status: 'available', bookable: 'sameDay' },
    { status: 'exhausted' },
    { status: 'visited' },
    { query: '景交车 金顶 自理 道教名山 世界遗产 索道' },
    { query: '周一闭馆不可用' },
    { query: '滑雪' }
  ];
  combos.forEach((f) => {
    const expected = core.filterAttractions(attractions, f, visits).map((a) => a.id);
    const got = core.selectMapAttractions(attractions, visits, f).items.map((a) => a.id);
    assert.deepStrictEqual(got, expected, JSON.stringify(f));
  });
  assert.deepStrictEqual(core.selectMapAttractions(attractions, [], { query: '周一闭馆不可用' }).items.map((a) => a.id), [25]);
  assert.deepStrictEqual(core.selectMapAttractions(attractions, [], { query: '景交车 金顶 自理 道教名山 世界遗产 索道' }).items.map((a) => a.id), [1]);
  assert.deepStrictEqual(
    core.selectMapAttractions(attractions, visits, { status: 'unvisited' }).items.map((a) => a.id),
    core.filterAttractions(attractions, { status: 'unused' }, visits).map((a) => a.id)
  );
  const all = core.selectMapAttractions(attractions, [], { bookable: 'bogus' });
  assert.strictEqual(all.items.length, 100);
  assert.strictEqual(all.total, 100);
  assert.deepStrictEqual(core.selectMapAttractions(null, null, { status: 'bogus' }), { items: [], total: 0 });
});
```

- [x] **Step 2: 跑 core 测试确认先失败**

Run: `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" tests/core.test.js`
Expected: FAIL（`sameDay.length` 实际 100 而非 70；地图条件测试不相等）。

- [x] **Step 3: 实现 `filterAttractions` 的 `bookable` 与 `selectMapAttractions` 委托**

在 `assets/core.js` 的 `filterAttractions` 内、`benefit` 判断附近加入：

```js
var resDays = a.reservationDays || 0;
if (f.bookable === 'sameDay' && resDays !== 0) return false;
if (f.bookable === 'advance' && resDays === 0) return false;
```

把 `selectMapAttractions` 主体替换为归一化后调用 `filterAttractions`（保留 `Array.isArray` 防御与 `{ items, total }` 返回）：

```js
function selectMapAttractions(attractions, visits, filters) {
  var list = Array.isArray(attractions) ? attractions : [];
  var f = filters && typeof filters === 'object' ? filters : {};
  var city = typeof f.city === 'string' ? f.city.trim() : f.city;
  var status = f.status === 'unvisited' ? 'unused' : f.status;
  var items = filterAttractions(list, {
    query: f.query,
    city: city,
    grade: f.grade,
    category: f.category,
    benefit: f.benefit,
    status: status,
    bookable: f.bookable
  }, visits);
  return { items: items, total: list.length };
}
```

- [x] **Step 4: 跑 core 测试确认通过**

Run: `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" tests/core.test.js`
Expected: 44 项测试全部 PASS（原 42 + 新增 2）。

- [x] **Step 5: 语法检查并提交**

Run: `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" --check assets/core.js`
Expected: 无输出、退出码 0。

```bash
git add assets/core.js tests/core.test.js
git commit -m "feat(core): 统一权益与地图筛选并支持当日可约"
```

---

### Task 2: 权益清单新增「预约要求」并抽出共享选项

**Files:**
- Modify: `assets/app.js`
- Modify: `assets/styles.css`
- Test: `tests/e2e.mjs`

**Interfaces:**
- Consumes: Task 1 的 `Core.filterAttractions` 的 `bookable` 字段。
- Produces（供 Task 3 地图复用）：
  - `defaultFilters()` 返回 `{ query: '', city: '全部', grade: '全部', category: '全部', benefit: 'all', status: 'all', bookable: 'all' }`。
  - `filterOptionHTML(value, label, current)`：返回 `<option value="escaped value"[ selected]>escaped label</option>`（`current === value` 时带 ` selected`）。
  - `gradeOptionsHTML(current)`：`全部等级` + `5A/4A/3A/2A/A`（标签 `X 景区`）。
  - `categoryOptionsHTML(current)`：`全部类别` + 8 个 `CATEGORIES`。
  - `benefitOptionsHTML(current)`：`all` 全部权益 / `free` 免费权益 / `discount` 补贴票（卡内补差）。
  - `statusOptionsHTML(current)`：`all` 全部状态 / `unused` 未使用 / `available` 仍可用 / `exhausted` 次数已用完 / `visited` 已打卡。
  - `bookableOptionsHTML(current)`：`all` 全部预约 / `sameDay` 当日可约 / `advance` 需提前预约。

- [x] **Step 1: 写权益页 e2e 失败断言**

在 `tests/e2e.mjs` 权益清单筛选区（「再次清空恢复 100 项」附近）追加：

```js
await page.selectOption('#filter-bookable', 'sameDay'); await settle();
check('权益页预约要求「当日可约」→ 70 项', (await countRows()) === 70, `实际 ${await countRows()}`);
await page.selectOption('#filter-city', '西安'); await settle();
check('权益页 西安 + 当日可约 → 15 项', (await countRows()) === 15, `实际 ${await countRows()}`);
await page.selectOption('#filter-bookable', 'advance'); await settle();
check('权益页 西安 + 需提前预约 → 17 项', (await countRows()) === 17, `实际 ${await countRows()}`);
await page.selectOption('#filter-city', '全部'); await settle();
check('权益页预约要求「需提前预约」→ 30 项', (await countRows()) === 30, `实际 ${await countRows()}`);
await page.locator('.filter-bar [data-action="clear-filters"]').click(); await settle();
check('清空筛选恢复 100 项且预约要求回到全部', (await countRows()) === 100 && (await page.locator('#filter-bookable').inputValue()) === 'all');
```

- [x] **Step 2: 跑 e2e 确认先失败（此时尚无 `#filter-bookable`）**

按 Global Constraints 启动本地服务与 junction 后运行 e2e；Expected: 在 `#filter-bookable` 处超时/失败。完成后关闭服务（Task 3 再复跑完整 e2e）。

- [x] **Step 3: 实现共享选项函数与权益页新筛选**

在 `assets/app.js` 的 `defaultFilters()` 增加 `bookable: 'all'`，在附近新增上列 6 个选项构建函数；`renderBenefitResults` 空态文案改为「放宽城市、等级、类别、状态与预约要求筛选」。`hasActiveFilters()` 条件增加 `|| f.bookable !== 'all'`。

`renderBenefits()` 中：

- `gradeOpts = gradeOptionsHTML(f.grade)`、`catOpts = categoryOptionsHTML(f.category)`、`benefitOpts = benefitOptionsHTML(f.benefit)`、`statusOpts = statusOptionsHTML(f.status)`、`bookableOpts = bookableOptionsHTML(f.bookable)`。
- 在 `filter-grid` 的「使用状态」字段后加入：

```js
'<div class="field"><label for="filter-bookable">预约要求</label><select id="filter-bookable" data-filter="bookable">' + bookableOpts + '</select></div>'
```

`assets/styles.css` 把 `.filter-grid` 的桌面列数从 `repeat(5, minmax(0, 1fr))` 改为 `repeat(6, minmax(0, 1fr))`；现有 `max-width: 1120px`（3 列）与 `max-width: 959px`（2 列）保持不变。

- [x] **Step 4: 语法检查 + core 回归 + 完整 e2e 确认通过**

Run:
- `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" --check assets/app.js`
- `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" tests/core.test.js`（44 项 PASS）
- 完整 e2e：全部通过（新增 5 项断言；此时总数以实际输出为准，最终在 Task 4 更新 README）。

- [x] **Step 5: 提交**

```bash
git add assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat(benefits): 权益清单新增预约要求筛选并共享筛选项"
```

---

### Task 3: 地图统一筛选条件与折叠「筛选」面板

**Files:**
- Modify: `assets/app.js`
- Modify: `assets/styles.css`
- Test: `tests/e2e.mjs`

**Interfaces:**
- Consumes: Task 2 的 5 个 `*OptionsHTML(current)` 选项函数；Task 1 的 `Core.selectMapAttractions`（已统一全部条件）。
- Produces:
  - `ui.mapView` 初始字段：`mode:'benefits', city:'全部', grade:'全部', category:'全部', benefit:'all', status:'all', bookable:'all', query:'', planId:null, selectedId:null, pickMode:null, locating:false, pickNotice:'', legendOpen:false, filtersOpen:false`。
  - `mapPanelFilterCount(mv)`：统计 `grade !== '全部'`、`category !== '全部'`、`benefit !== 'all'`、`status !== 'all'`、`bookable !== 'all'` 的个数（0–5）。
  - `mapFilterToggleText(open, count)`：`(open ? '收起筛选' : '筛选') + (count ? ' · ' + count : '')`。
  - `syncMapFilterUI(page)`：同步 `#map-filter-panel.hidden = !ui.mapView.filtersOpen`；按钮 `aria-expanded`；`.map-filter-toggle-label` 文案；`aria-label = '筛选条件' + (count ? '，已启用 ' + count + ' 项' : '')`；同步 `#map-filter-grade / category / benefit / status / bookable` 的 `value = ui.mapView[key]`。
  - DOM：`#map-benefit-tools` 内结构为 `.map-quick-row`（城市 `<select id="map-city" data-map-filter="city">` + 筛选按钮 `button.map-filter-toggle[data-action="map-filter-toggle"][aria-expanded][aria-controls="map-filter-panel"]`，内含 `.map-filter-toggle-label`）→ `.map-search-wrap`（`input#map-search`，去掉 `maxlength="20"`，`placeholder="搜景点 / 城市 / 别名 / 标签 / 规则"`）→ `.map-filter-panel#map-filter-panel[hidden]`（5 个 `label > select`：`#map-filter-grade / #map-filter-category / #map-filter-benefit / #map-filter-status / #map-filter-bookable`，各有 `data-map-filter="<key>"` 与 `aria-label="按…筛选"`，首项来自共享选项函数）。删除旧 `.map-status-group` 三段按钮及 `map-status` 分支。

- [x] **Step 1: 更新并新增地图 e2e 断言（先失败）**

在 `tests/e2e.mjs` 桌面地图筛选段：

- 现有状态按钮操作改为：先点 `[data-action="map-filter-toggle"]` 展开面板，再用 `page.selectOption('#map-filter-status', 'visited')` / `'unused'` / `'all'`；清空断言增加面板下拉回到默认值，且保留 `focus === 'map-search'`。
- 在现有首次地图断言后新增（展开前先断言折叠态，再把上面这组展开 / 筛选断言接在点击展开之后）：

```js
const mapFilterClosed = await page.evaluate(() => {
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const panel = document.querySelector('#map-filter-panel');
  const label = btn ? btn.querySelector('.map-filter-toggle-label') : null;
  return {
    visible: !!btn && btn.getBoundingClientRect().height >= 28,
    expanded: btn ? btn.getAttribute('aria-expanded') : null,
    text: label ? label.textContent.trim() : '',
    panelHidden: !!panel && panel.hidden,
    panelH: panel ? Math.round(panel.getBoundingClientRect().height) : -1,
    selects: panel ? panel.querySelectorAll('select').length : 0
  };
});
check('地图筛选按钮默认折叠、面板隐藏且含 5 个下拉', mapFilterClosed.visible && mapFilterClosed.expanded === 'false' && mapFilterClosed.text === '筛选' && mapFilterClosed.panelHidden && mapFilterClosed.panelH === 0 && mapFilterClosed.selects === 5, JSON.stringify(mapFilterClosed));
await page.locator('[data-action="map-filter-toggle"]').click(); await settle(120);
const mapFilterOpen = await page.evaluate(() => {
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const panel = document.querySelector('#map-filter-panel');
  const tb = document.querySelector('.map-toolbar');
  const ids = ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable'];
  const tr = tb.getBoundingClientRect();
  return {
    expanded: btn.getAttribute('aria-expanded'),
    text: btn.querySelector('.map-filter-toggle-label').textContent.trim(),
    panelHidden: panel.hidden,
    panelH: Math.round(panel.getBoundingClientRect().height),
    visibleSelects: ids.filter((id) => { const el = document.getElementById(id); const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length,
    options: ids.map((id) => [...document.getElementById(id).options].map((o) => o.value + ':' + o.textContent)),
    toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), vw: innerWidth
  };
});
check('地图展开筛选面板显示 5 个统一条件且不溢出', mapFilterOpen.expanded === 'true' && mapFilterOpen.text === '收起筛选' && !mapFilterOpen.panelHidden && mapFilterOpen.panelH > 0 && mapFilterOpen.visibleSelects === 5 && JSON.stringify(mapFilterOpen.options[4]) === JSON.stringify(['all:全部预约', 'sameDay:当日可约', 'advance:需提前预约']) && JSON.stringify(mapFilterOpen.options[3]) === JSON.stringify(['all:全部状态', 'unused:未使用', 'available:仍可用', 'exhausted:次数已用完', 'visited:已打卡']) && JSON.stringify(mapFilterOpen.options[2]) === JSON.stringify(['all:全部权益', 'free:免费权益', 'discount:补贴票（卡内补差）']) && mapFilterOpen.toolLeft >= 0 && mapFilterOpen.toolRight <= mapFilterOpen.vw, JSON.stringify(mapFilterOpen));
await page.selectOption('#map-filter-grade', '5A'); await settle(140);
check('地图等级筛选 5A → 4 项', (await page.locator('#map-count').textContent()) === '显示 4 / 100 处权益');
await page.selectOption('#map-filter-bookable', 'sameDay'); await settle(140);
check('地图 5A + 当日可约 → 1 项（金丝峡）', (await page.locator('#map-count').textContent()) === '显示 1 / 100 处权益' && (await page.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 1);
await page.selectOption('#map-filter-grade', '全部'); await page.selectOption('#map-filter-bookable', 'advance'); await page.selectOption('#map-filter-benefit', 'discount'); await settle(140);
check('地图补贴票 + 需提前预约 → 7 项', (await page.locator('#map-count').textContent()) === '显示 7 / 100 处权益');
const filterBadge = await page.evaluate(() => document.querySelector('[data-action="map-filter-toggle"] .map-filter-toggle-label').textContent.trim());
check('地图筛选启用数量显示在按钮上', filterBadge === '收起筛选 · 2', filterBadge);
```

并补统一搜索断言：`await page.fill('#map-search', '景交车 金顶 自理 道教名山 世界遗产 索道'); await settle(140);` 期望 `显示 1 / 100 处权益`，再填 `'周一闭馆不可用'` 期望 1 项；之后用空态「清除筛选」恢复 100 项并核对 `#map-filter-grade/#map-filter-category/#map-filter-benefit/#map-filter-status/#map-filter-bookable` 全为默认值、按钮文案回到「筛选」。

在移动 390×844 地图段与 320px 段：

- 折叠态断言工具条高度仍 ≤118、筛选按钮可见且高 ≥28、`aria-expanded=false`、面板 `hidden`、无横向溢出；含地点栏仍 ≤182。
- 点击筛选按钮展开后断言面板在工具条内、5 个下拉在 390 / 320 宽度下全部可见且右边界 ≤ 视口宽（320px 为 2 列布局）、无横向溢出；再次点击收起恢复 `hidden`。
- 在移动段展开后选 `#map-filter-bookable = 'sameDay'` 断言计数 70，再改回 `'all'`，再收起，避免影响后续搜索武当山等断言。
- 在桌面/移动离开地图页前展开面板，切到其他页面后断言 `RoamApp.mapView.filtersOpen === false`；行程地图上下文首次进入时断言面板默认收起。
- 在回退上下文（空配置 `#/map`）补断言：「筛选」按钮与 5 个下拉均为 `disabled`，面板保持 `hidden`，无 `pageerror`。

- [x] **Step 2: 跑 e2e 确认先失败**

按 Global Constraints 启动服务与 junction 运行 `tests/e2e.mjs`；Expected: 在 `[data-action="map-filter-toggle"]` 处失败。

- [x] **Step 3: 实现地图筛选状态、渲染、同步与事件**

在 `assets/app.js`：

1. `ui.mapView` 初始化加上 `grade:'全部', category:'全部', benefit:'all', status:'all'`（替换旧 `status` 注释语义）、`bookable:'all', filtersOpen:false`。
2. 新增 `mapPanelFilterCount(mv)`、`mapFilterToggleText(open, count)`、`syncMapFilterUI(page)`（放在 `syncMapLegendUI` 附近，默认 `page = $('.map-page', mainEl)`）。
3. `renderMapPage()`：
   - 删除 `statuses` / `statusBtns` 与旧 `.map-status-group`；
   - 城市下拉加 `data-map-filter="city"`；
   - 按 Interfaces 的 DOM 结构插入 `.map-quick-row`（城市 + 筛选按钮）、搜索框（去掉 `maxlength="20"`、更新 placeholder）、筛选面板 5 个下拉（`gradeOptionsHTML(mv.grade)` 等，`id` 与 `aria-label`：按等级筛选 / 按类别筛选 / 按权益类型筛选 / 按使用状态筛选 / 按预约要求筛选）；
   - 计数与空态初始文案保持可用。
4. `syncMapPage()`：
   - 删除旧 `[data-action="map-status"]` 同步循环；
   - 在城市下拉同步附近调用 `syncMapFilterUI(page)`（覆盖未就绪 / 权益 / 行程 / 无结果路径；页面顶部已统一调用即可）；
   - 空态文案更新为「换个城市、等级、类别、权益类型、状态、预约要求或关键词试试；也可以清除筛选，重新看全部 100 处权益。」。
5. `initMapPage()` 与 `teardownMapPage()` 重置 `ui.mapView.filtersOpen = false`。
6. 事件委托：
   - 删除 `case 'map-status'`；新增 `case 'map-filter-toggle': ui.mapView.filtersOpen = !ui.mapView.filtersOpen; syncMapFilterUI(); break;`；
   - `map-clear-filters` 重置 `city`、`grade`、`category`、`benefit`、`status`、`bookable`、`query` 与 `selectedId`，保留 `filtersOpen` 与聚焦 `#map-search`；
   - `change` 委托删除 `if (t.id === 'map-city')` 专用分支，改为 `if (t.matches('[data-map-filter]'))`，白名单 `['city','grade','category','benefit','status','bookable']`，写入 `ui.mapView[key] = t.value`、清 `selectedId`、`syncMapPage({ fit: true })`。
   - 保持 `map-search` 输入分支不变（`ui.mapView.query = t.value`）。

- [x] **Step 4: 实现地图筛选样式与手机端紧凑布局**

在 `assets/styles.css`：

- 删除 `.map-status-group`、`.map-status-btn`、`.map-status-btn.is-active` 基础样式，以及 ≤959px / ≤400px 中的旧状态按钮规则。
- 桌面新增：
  - `.map-quick-row { display: contents; }`
  - `.map-filter-toggle { display: inline-flex; align-items: center; justify-content: center; height: 36px; padding: 0 12px; font-size: 13px; font-weight: 700; color: var(--ink); background: var(--paper-light); border: 1px solid var(--line-strong); border-radius: 2px; white-space: nowrap; transition: background-color .18s, color .18s, border-color .18s; }`
  - `.map-filter-panel { display: grid; flex: 1 1 100%; grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); gap: 6px 8px; min-width: 0; padding-top: 6px; border-top: 1px dashed var(--line); }`
  - `.map-filter-panel .map-select-wrap { display: flex; min-width: 0; }` 与 `.map-filter-panel select { width: 100%; height: 34px; font-size: 12.5px; }`（沿用 `.map-select-wrap select` 的颜色 / 边框；`[hidden]` 已有 `display:none !important`，默认隐藏生效）。
  - 工具条 `focus-visible` 规则已覆盖 `button / select / input`。
- ≤959px 中：
  - `.map-benefit-tools { display: contents; }` 保持。
  - 新增 `.map-quick-row { display: flex; align-items: center; gap: 4px 6px; flex: 1 1 100%; order: 3; min-width: 0; }`；把原 `.map-benefit-tools > .map-select-wrap` 规则改为 `.map-quick-row > .map-select-wrap { flex: 0 1 44%; max-width: 44%; min-width: 0; }`。
  - `.map-filter-toggle { order: 4; flex: 0 0 auto; margin-left: auto; min-height: 30px; height: 30px; padding: 0 8px; font-size: 11.5px; }`。
  - `.map-search-wrap { order: 5; flex: 1 1 140px; ... 原规则保留 }`、`.map-place-tools { order: 6; ... }`、`.map-pickbar { order: 7; ... }` 不变。
  - `.map-filter-panel { order: 8; flex: 1 1 100%; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 6px; padding-top: 5px; }` 与 `.map-filter-panel select { min-height: 30px; height: 30px; padding: 0 8px; font-size: 12px; }`。
  - 移除 `.map-benefit-tools > .map-status-group`、`.map-status-btn` 规则。
- ≤400px：移除 `.map-status-btn` 规则；必要时只微调 `.map-filter-toggle` 的 padding / font-size（保持高度 30px）。

- [x] **Step 5: 语法检查 + 完整 e2e 确认通过**

Run:
- `node --check assets/app.js`
- 完整 e2e：全部通过（预计 381 → 约 395+ 项；记录实际 `TOTAL` 与失败数，最终写入 README）。
- 若手机端工具条实测高度 / 宽度与断言偏差，先修正 CSS 再复跑，不放松核心断言（折叠态 390 / 320 仍应 ≤118px、无横向溢出、5 个下拉在展开态全部可见）。

- [x] **Step 6: 提交**

```bash
git add assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat(map): 统一地图筛选条件并收起为筛选面板"
```

---

### Task 4: 缓存升级、文档与最终验证

**Files:**
- Modify: `sw.js`
- Modify: `tests/dataset.test.js`
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-12-19-unified-filters-bookable-design.md`（追加实现与验证记录）
- Possibly update: `docs/screenshots/map*.png` / `mobile-map*.png`（因工具条 UI 变化）

**Interfaces:**
- Consumes: Task 1–3 的最终行为、测试输出与截图。
- Produces: `CACHE_NAME = 'guanzhong-roam-2027-v7'` 与同步的文档 / 测试断言。

- [x] **Step 1: 升级 Service Worker 缓存名**

`sw.js`：`var CACHE_NAME = 'guanzhong-roam-2027-v6';` → `'guanzhong-roam-2027-v7'`（`PRECACHE` 保持 14 项不变）。
`tests/dataset.test.js`：`swText.includes('guanzhong-roam-2027-v6')` 与提示改为 v7。

- [x] **Step 2: 更新 README**

- 「权益清单」行与「漫游地图」行：加入「预约要求（全部 / 当日可约 / 需提前预约）」；地图改为统一筛选条件 + 默认收起的「筛选」面板，状态选项统一为未使用 / 仍可用 / 次数已用完 / 已打卡；搜索匹配字段同权益页、不再限 20 字。
- 漫游地图章节：删除/替换「按城市 / 打卡状态（全部 / 未打卡 / 已打卡）/ 搜索框（最长 20 字…）」与手机端紧凑布局说明（补充筛选面板默认收起、展开态为 2 列临时覆盖地图顶部）。
- 离线与 PWA：缓存名改 `guanzhong-roam-2027-v7`（本次筛选统一由 v6 升级到 v7），下次升 v8；目录结构 `sw.js` 行同步 v7。
- 测试与校验：`core.test.js` 42→实际项数（预期 44）、`e2e.mjs` 381→实际项数（以 Task 3 输出为准），并在验证结果块记录本次改动与实测结果；补充 e2e 覆盖描述。

- [x] **Step 3: 更新截图与设计文档**

- 运行完整 e2e 后检查 `docs/screenshots/` 变更：保留本次地图筛选面板 / 权益页筛选相关的截图变化（`desktop-map*.png`、`mobile-map*.png` 等）；用 `git checkout -- <file>` 还原无关时间/动画 diff（如 `desktop-home-corrupt-banner.png`、`desktop-me*.png`、`desktop-route-adopt.png`、`desktop-trips.png` 等）。若需真实底图截图，可用本机真实高德凭据做一次性冒烟并重拍，但绝不读取 / 打印 / 暂存 `assets/map-config.js`；若只更新 mock 截图，保持现有截图命名不变。
- 在设计文档末尾追加「实现备注与验证记录」：记录最终文件、实际测试项数、390×844 / 320×640 / 1440×1000 实测尺寸、SW v7。

- [x] **Step 4: 全量验证**

Run:
- `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" tests/dataset.test.js` → PASS（含 v7 断言）
- `& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" tests/core.test.js` → 全部 PASS
- 逐个 `--check`：`assets/app.js`、`assets/core.js`、`assets/data.js`、`assets/coords.js`、`assets/map-config.js`、`sw.js`、`tests/e2e.mjs` → 退出码 0
- 完整 e2e → 记录 `TOTAL <N> FAILED 0` 与 `N 项检查，通过 N 项，失败 0`
- 清理：删除 `tests\node_modules` junction、`tests/.tmp-e2e`、临时脚本 / 输出；确认 4173 无监听

- [x] **Step 5: 提交并核对**

```bash
git add sw.js tests/dataset.test.js README.md docs/superpowers/specs/2026-12-19-unified-filters-bookable-design.md docs/superpowers/plans/2026-12-19-unified-filters-bookable.md
# 再按实际变更的截图路径单独 git add docs/screenshots/<changed>.png
git status --short
git commit -m "docs: 更新筛选统一说明、缓存 v7 与测试记录"
```

最后核对：
- `git status --short` 干净；`git ls-files -s assets/map-config.js` 仍为占位 blob `dd13d2fb…` / 370 字节，`git ls-files -v` 为 `S`，本机真实文件未被暂存或打印。
- 如需发布：推送 `origin main` 后等待 GitHub Pages `built` 且 commit 匹配，用 cache-busted 请求核对线上 `sw.js` 含 `guanzhong-roam-2027-v7`、`assets/app.js` 含 `map-filter-toggle`、`assets/map-config.js` 仍为占位（370 字节）。
