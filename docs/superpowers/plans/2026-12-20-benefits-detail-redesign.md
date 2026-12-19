# 权益清单与景点详情展示优化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改业务口径与数据结构的前提下，把权益清单页（桌面 / 移动）和景点详情弹层的展示做一次全面优化，让移动端首屏更快看到清单、清单更易扫读、详情更短更聚焦。

**Architecture:** 权益清单继续使用同一张 12 列语义表：桌面靠 CSS 调整列层次与斑马纹，移动端用 CSS Grid 把每条 `tr` 排成 6 层紧凑卡片；筛选在 ≤720px 收进「筛选 · N」按钮并用内存状态控制，搜索框常驻。景点详情保持既有数据与表单逻辑，移动端四项概况改 2×2，加入行程与行前须知改为可展开区（状态存 `ui.sheet`），完整资料 18 项始终可见。所有新增 UI 状态仅存内存，不落盘。

**Tech Stack:** 原生 HTML / CSS / JavaScript（经典脚本，零构建）、Playwright 端到端测试、Node 内置测试脚本。

**Spec:** `docs/superpowers/specs/2026-12-20-benefits-detail-redesign.md`

## Global Constraints

- `localStorage` 仅使用既有键 `guanzhong-roam-v1`；不新增持久化字段，`schemaVersion: 1`、`catalogVersion: 2027.3` 不变。
- 所有动态文本进入 HTML 前必须经 `esc()` / `Core.escapeHTML`。
- 年卡统计口径不变：只算 100 项年卡权益（id 1–100）；免费开放 201–212 与付费参考 301–312 不计入次数 / 回本 / 待用免费价值；`getStats` / `suggestStops` / `getPlanSummary` 不改。
- 只出现适宜月份与「本月」，不出现季节 / 当季文案。
- 景点名不含「折扣票」；二维表仍按适宜月份组合分组且每景点只出现一次，组合顺序不变。
- 明细表保持 12 列语义表格（`table > thead/tbody > tr > th/td`，每行 1 个 `th.lt-id` + 11 个 `td`）；详情完整资料保持 18 项字段且默认可见。
- `.ledger-matrix` 与 `.detail-fullinfo` 现有字段名 / 文案口径不被破坏。
- `assets/map-config.js` 不得读取、输出或提交；索引 blob 保持 `dd13d2fb9c5c234224950289a7e278eecee55654`（`S` 标记）；绝不 `git add -A` / `git add -f`。
- 改动静态资源后 `sw.js` 的 `CACHE_NAME` 从 `guanzhong-roam-2027-v14` 升到 `v15`；如新增汉字，重新子集化两份字体，合计保持 < 1 MB 且保留 OFL 许可证。
- 测试命令：
  - `C:\Users\Administrator\.config\opencode\tools\node\node.exe tests/dataset.test.js`
  - `C:\Users\Administrator\.config\opencode\tools\node\node.exe tests/core.test.js`
  - e2e 需先确保 `tests/node_modules` junction 指向 `C:\Users\Administrator\.config\opencode\node_modules`、本地 `server.js --port 4173` 已启动，再用该 node 运行 `tests/e2e.mjs`；跑完删除 junction、`tests/.tmp-e2e` 并停止 4173。
- 不主动 `git push`；按路径 `git add` 提交。

## Review Focus

1. **移动端筛选状态与结果刷新**：在收起的面板里选筛选后结果刷新，面板不能在每次 select change 时被重建或自动收起；切换路线再回来应恢复默认收起；移除单个条件后结果数、计数徽标与已选条件标签同步更新且不丢键盘焦点。
2. **320px 长文本卡片**：最长名称 / 规则 / 类型标签（付费景点（参考））在 6 层卡片里不横向溢出、不被截断，所有 12 列文本仍可读到。
3. **详情折叠区与重渲染**：详情打卡 / 加入行程触发 `renderSheet({ keepScroll: true })` 后，已展开的折叠区不能莫名收起；表单错误提示仍显示；关闭再打开另一景点时折叠区恢复默认收起。
4. **免费 / 付费参考景点详情**：201–212 与 301–312 使用不同的价格条、概况、提示与行前须知分支；优化后的结构与文案分支都正确，且页面上不出现年卡统计入口。
5. **键盘与读屏**：筛选切换按钮 `aria-expanded` 同步；已选条件标签是可访问的删除按钮；详情折叠按钮 / summary 可由键盘操作并在展开后能聚焦表单；关闭弹层焦点回到触发行。

---

### Task 1: 权益清单移动端筛选折叠与已选条件

**Files:**
- Modify: `assets/app.js`（`ui`、`renderBenefits`、`renderBenefitResults`、`syncBenefitResults`、click/change/route 事件）
- Modify: `assets/styles.css`（`.filters`、`.filter-toggle`、`.filter-chips`、≤720px 规则）
- Test: `tests/e2e.mjs`（移动端 390 / 窄屏 320 权益段与桌面筛选段）

**Interfaces:**
- Consumes: `defaultFilters()`、`filterOptionHTML()`、现有 `data-filter` change 处理、`syncBenefitResults()`、`render()`。
- Produces:
  - `ui.benefitFiltersOpen: false`（内存，离开 `benefits` 路由时重置为 `false`）。
  - `FILTER_FIELDS = [{ key, label, def }]`（city/grade/category/benefit/status/bookable 及默认值）。
  - `activeFilterEntries()` → `[{ key, label, value, text }]`，只含非默认值的下拉条件，不含 `query`。
  - `syncBenefitFilterChrome()`：同步 `.filters[data-filters-open]`、`#benefit-filter-toggle`（`aria-expanded`、`.filter-toggle-label` 文案 `筛选`/`筛选 · N`/`收起筛选`/`收起筛选 · N`）与 `#benefit-filter-chips` 内容。
  - click action：`benefit-filter-toggle`（翻转 `ui.benefitFiltersOpen` 并 `syncBenefitFilterChrome()`）、`remove-filter`（读取 `data-filter-key`，将该条件恢复 `def`，重置对应 `<select>` 值，`syncBenefitFilterChrome(); syncBenefitResults();` 并把焦点还给 `#benefit-filter-toggle`）。
  - DOM：筛选切换按钮 `#benefit-filter-toggle[aria-controls="benefit-filter-panel"]`，6 个下拉外层容器 `#benefit-filter-panel.filter-grid`；已选条件容器 `#benefit-filter-chips`（每个 chip 为 `<button type="button" data-action="remove-filter" data-filter-key="…" aria-label="移除筛选：城市 西安">…</button>`）。

- [ ] **Step 1: Write the failing e2e assertions（移动端 390 权益页附近）**

```js
// 进入权益页后
const fClosed = await mp.evaluate(() => {
  const panel = document.querySelector('#benefit-filter-panel');
  const btn = document.querySelector('#benefit-filter-toggle');
  return { panelVisible: panel ? panel.getBoundingClientRect().height > 0 : false, expanded: btn?.getAttribute('aria-expanded'), text: btn?.innerText.trim() || '', openAttr: document.querySelector('.filters')?.getAttribute('data-filters-open') };
});
check('移动端权益筛选默认收起，搜索框常驻，按钮显示「筛选」', fClosed.panelVisible === false && fClosed.expanded === 'false' && fClosed.text === '筛选' && fClosed.openAttr === 'false' && (await mp.locator('#benefit-search').isVisible()));
// 展开面板、选西安
await mp.locator('#benefit-filter-toggle').click();
check('移动端展开权益筛选：面板显示且按钮变「收起筛选」', await mp.locator('#benefit-filter-panel').isVisible() && (await mp.locator('#benefit-filter-toggle').getAttribute('aria-expanded')) === 'true' && (await mp.locator('#benefit-filter-toggle').innerText()).includes('收起筛选'));
await mp.selectOption('#filter-city', '西安'); await settle();
const fActive = await mp.evaluate(() => ({ count: document.querySelectorAll('.ledger-row').length, btn: document.querySelector('#benefit-filter-toggle')?.innerText || '', expanded: document.querySelector('#benefit-filter-toggle')?.getAttribute('aria-expanded'), panelVisible: document.querySelector('#benefit-filter-panel').getBoundingClientRect().height > 0, chips: [...document.querySelectorAll('#benefit-filter-chips button')].map(b => ({ text: b.innerText.trim(), aria: b.getAttribute('aria-label') })) }));
check('移动端筛选后结果更新、面板保持展开且按钮显示数量', fActive.count === 48 && fActive.expanded === 'true' && fActive.panelVisible === true && /收起筛选\s*·\s*1/.test(fActive.btn) && fActive.chips.length === 1 && fActive.chips[0].text.includes('西安') && fActive.chips[0].aria.includes('城市'), JSON.stringify(fActive));
await mp.locator('#benefit-filter-chips button').click(); await settle();
check('移动端点已选条件标签可移除该项并恢复结果', (await mp.locator('.ledger-row').count()) === 124 && (await mp.locator('#benefit-filter-chips button').count()) === 0 && (await mp.locator('#filter-city').inputValue()) === '全部' && (await mp.locator('#benefit-filter-toggle').innerText()).includes('收起筛选'));
check('移动端移除条件后焦点回到筛选按钮', (await mp.evaluate(() => document.activeElement.id)) === 'benefit-filter-toggle');
// 离开再进入
await mp.locator('.tab-btn[data-route="home"]').click(); // 或实际底部页签选择器
await mp.locator('.tab-btn[data-route="benefits"]').click(); await settle();
check('离开权益页再回来筛选面板恢复收起', (await mp.locator('#benefit-filter-toggle').getAttribute('aria-expanded')) === 'false' && (await mp.locator('#benefit-filter-panel').isVisible()) === false);
```

另在桌面段加：`#benefit-filter-toggle` 不可见且 `#benefit-filter-panel` 可见。

- [ ] **Step 2: Run e2e and confirm failure**

Run: e2e 命令（见 Global Constraints）。
Expected: 新增断言 FAIL（缺少 `#benefit-filter-toggle` / `#benefit-filter-chips` 等），原有通过项不回归。

- [ ] **Step 3: Implement in `assets/app.js`**

1. `ui` 增加 `benefitFiltersOpen: false`。
2. 新增 `FILTER_FIELDS` 与 `activeFilterEntries()`；`text` 取对应 `<option>` 文案（grade 显示 `5A 景区`，benefit 显示 `补贴票（卡内补差）` 等，必须与下拉选项文案一致）。
3. `renderBenefits()` 在 `.search-box` 后输出：

```html
<div class="filter-tools">
  <button class="filter-toggle" id="benefit-filter-toggle" type="button" data-action="benefit-filter-toggle" aria-expanded="false" aria-controls="benefit-filter-panel"><span class="filter-toggle-label">筛选</span></button>
  <div class="filter-chips" id="benefit-filter-chips"></div>
</div>
<div class="filter-grid" id="benefit-filter-panel">…原 6 个 field…</div>
```

`renderBenefits()` 入口按 `ui.benefitFiltersOpen` 输出 `.filters[data-filters-open="true|false"]`、按钮 `aria-expanded` 与初始 label。
4. 新增 `syncBenefitFilterChrome()`：更新 `.filters` 的 `data-filters-open`、按钮 `aria-expanded` 与 label（含数量）、chips innerHTML（label + text + close 图标 / `×`，均用 `esc()`）。
5. 在 click 处理里加 `benefit-filter-toggle`、`remove-filter`；在 change `[data-filter]` 分支里调用 `syncBenefitFilterChrome()` 后再 `syncBenefitResults()`（`syncBenefitResults()` 只重绘 `#benefit-results`，不重建 `.filters`，因此面板与焦点保留）；`clear-filters` action 里也调用 `syncBenefitFilterChrome()`。
6. 路由切换/离开 benefits 时把 `ui.benefitFiltersOpen = false`（沿用 map 在离开地图页重置筛选面板的现有位置与模式）。

- [ ] **Step 4: Implement CSS in `assets/styles.css`**

- 桌面默认：`.filter-tools { display: none; }`（搜索行内不显示切换按钮与 chips）。
- ≤720px：`.filter-tools { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 10px; }`；`.filter-toggle` 44px 高、1px 墨线边框；`.filter-chips` 可换行；chip 32px 高、圆角 2px、含 `×`；`.filters[data-filters-open="false"] .filter-grid { display: none; }`；展开后保持 2 列 10px 间距。搜索输入保持 50px（或 44px，与现有移动端样式一致）。
- chip / toggle 颜色沿用 `--paper-light`、`--line-strong`、`--ink`、`--ink-faint`，对比度 ≥ 4.5。

- [ ] **Step 5: Run e2e, fix regressions, then commit**

Run: e2e 命令。Expected: 全部 PASS（含原有 516 项语义调整后）。
Commit: `git add assets/app.js assets/styles.css tests/e2e.mjs && git commit -m "feat: 权益清单移动端筛选可收起并显示已选条件"`。

---

### Task 2: 权益清单页头、结果工具条与桌面 12 列层次

**Files:**
- Modify: `assets/app.js`（`renderBenefits` 导语文案、`renderBenefitResults` 工具条结构、`ledgerRowHTML` 单元格类名）
- Modify: `assets/styles.css`（`.filter-bar*`、`.ledger-table*` 桌面样式）
- Test: `tests/e2e.mjs`

**Interfaces:**
- Consumes: Task 1 的 `syncBenefitFilterChrome()`。
- Produces: 12 个单元格稳定类名：`th.lt-id`、`td.lt-name`、`td.lt-type`、`td.lt-price`、`td.lt-times`、`td.lt-months`、`td.lt-distance`、`td.lt-place`、`td.lt-grade-cat`、`td.lt-bookable`、`td.lt-rule-note`、`td.lt-detail`（`ledgerTd(label, html, cls, title)` 传入）。`LEDGER_COLUMNS` 数组与顺序不变。

- [ ] **Step 1: Add failing e2e assertions（桌面权益段）**

```js
const ledgerClasses = await page.evaluate(() => {
  const row = document.querySelector('.ledger-row');
  return { tds: row.querySelectorAll('td').length, cls: [...row.children].map(el => el.className) };
});
check('明细表 12 个单元格各有稳定类名（编号 + 11 列）', ledgerClasses.tds === 11 && ledgerClasses.cls.join(' ').includes('lt-name') && ledgerClasses.cls.join(' ').includes('lt-bookable') && ledgerClasses.cls.join(' ').includes('lt-rule-note') && ledgerClasses.cls.join(' ').includes('lt-detail'), JSON.stringify(ledgerClasses));
const toolbarTier = await page.evaluate(() => {
  const bar = document.querySelector('.filter-bar');
  return { summaryMain: bar.querySelector('.filter-summary-main')?.innerText || '', summarySub: bar.querySelector('.filter-summary-sub')?.innerText || '' };
});
check('结果工具条摘要分主/次两层且文案保持', toolbarTier.summaryMain.includes('筛出 124 项') && toolbarTier.summaryMain.includes('年卡 100') && toolbarTier.summarySub.includes('待用免费价值') && toolbarTier.summarySub.includes('年卡已记录 0 次'), JSON.stringify(toolbarTier));
check('桌面筛选切换按钮隐藏且筛选面板可见', (await page.locator('#benefit-filter-toggle').isHidden()) && (await page.locator('#benefit-filter-panel').isVisible()));
```

- [ ] **Step 2: Run e2e and confirm failure**

Expected: 新断言 FAIL（无 `.filter-summary-main` 等）。

- [ ] **Step 3: Implement markup + styles**

- 精简 `.page-lead` 为两句（保留「100 项年卡权益、12 处免费开放景点与 12 处付费参考景点」「点任意一行…」要点；完整免责仍在 `.scope-strip`）。
- `renderBenefitResults()` 的 `.filter-summary` 内部改为 `.filter-summary-main`（筛出 N 项 · 年卡/免费景点/付费景点）与 `.filter-summary-sub`（其中待用免费价值 ¥… · 年卡已记录 N 次）；`.filter-bar-actions` 保持视图切换 + `清空筛选` / muted 全册说明。读屏 `#benefit-announcer` 现有 `count` 逻辑不变（仍从 `.filter-bar[data-result-count]` 取数）。
- `ledgerRowHTML()` 给每个 `ledgerTd` 补对应 class（`lt-name`、`lt-type`、`lt-price`、`lt-times`、`lt-bookable`、`lt-detail` 等；`lt-id` 保留在 `th`）。不改单元格内容与文案。
- CSS：
  - `.filter-bar` 改为上方摘要、下方或右侧动作的清晰布局（桌面可并排，≤720px 换行）；`.filter-summary-main` 13px 加粗（`strong` 用朱砂/深墨强调），`.filter-summary-sub` 11.5px `--ink-faint`；移除/保留旧 `.filter-summary .sep` 规则不冲突。
  - 桌面 `.ledger-table`：`td.lt-place, td.lt-grade-cat, td.lt-bookable { font-size: 11.5px; color: var(--ink-soft); }`；`.lt-rule-note { color: var(--ink-soft); }`；`.ledger-table tbody tr:nth-child(even) th, .ledger-table tbody tr:nth-child(even) td { background-color: rgba(252, 248, 238, 0.45); }`（本月高亮行与 hover 规则在其后覆盖，保持原有高亮）；`.ledger-table .lt-id { border-right: 1px solid var(--line); }`；`.lt-price-main { font-size: 13px; }`。
  - 检查所有调整后颜色对比度 ≥ 4.5（`--ink-soft` / `--ink-faint` 在纸底与斑马纹上）。

- [ ] **Step 4: Run tests and commit**

Run: e2e 命令。Expected: PASS。
Commit: `git add assets/app.js assets/styles.css tests/e2e.mjs && git commit -m "feat: 优化权益清单头部、结果工具条与桌面明细层次"`。

---

### Task 3: 权益清单移动端 6 层紧凑卡片与二维表固定首列

**Files:**
- Modify: `assets/styles.css`（≤720px `.ledger-table` 卡片规则、`.ledger-matrix` 粘性首列）
- Test: `tests/e2e.mjs`（移动端 390 / 窄屏 320 明细卡片与二维表断言）

**Interfaces:**
- Consumes: Task 2 的单元格类名与 `.ledger-row` 既有 DOM（`th.lt-id` + 11 个 `td`）。
- Produces: 移动端 `.ledger-row { display: grid; }`，布局区域（390px 参考）：

```css
.lt-id{grid-area:id} .lt-type{grid-area:type} .lt-detail{grid-area:detail}
.lt-name{grid-area:name} .lt-price{grid-area:price} .lt-times{grid-area:times}
.lt-months{grid-area:months} .lt-distance{grid-area:distance}
.lt-place{grid-area:place} .lt-grade-cat{grid-area:grade}
.lt-bookable{grid-area:bookable} .lt-rule-note{grid-area:rule}
/* areas:
"id type detail"
"name name detail"
"price times times"
"months months distance"
"place place grade"
"bookable rule rule"  (bookable 可缩为 auto 宽或与 rule 同格换行；确保 320px 不溢出)
*/
```

卡片为 `paper-light` 底、1px `--line` 边框、圆角 2px、行间距 8px；保留 `.ledger-row.is-season` 浅金渐变与左侧金色条。

- [ ] **Step 1: Update and extend failing mobile e2e assertions**

- 把现有移动端断言的 `rowDisplay === 'block'` 改为 `'grid'`、`tdCount === 11` 保留。
- 新增：

```js
const mCard = await mp.evaluate(() => {
  const rows = [...document.querySelectorAll('.ledger-row')];
  const first = rows[0];
  const r = first.getBoundingClientRect();
  const visible = [...first.querySelectorAll('th,td')].every(cell => cell.getBoundingClientRect().height > 0 && cell.textContent.trim().length > 0);
  return { display: getComputedStyle(first).display, h: Math.round(r.height), sw: first.scrollWidth, cw: first.clientWidth, visible, tableSW: document.querySelector('.ledger-table').scrollWidth, wrapCW: document.querySelector('.ledger-table-wrap').clientWidth, gridCols: getComputedStyle(first).gridTemplateColumns.split(' ').length };
});
check('移动端明细为 6 层紧凑卡片：12 个单元格都可见、不横向溢出、高度受控', mCard.display === 'grid' && mCard.visible && mCard.sw <= mCard.cw + 1 && mCard.h <= 260 && mCard.tableSW <= mCard.wrapCW + 1, JSON.stringify(mCard));
const mSecondary = await mp.evaluate(() => { const r = document.querySelector('.ledger-row'); const q = s => r.querySelector(s)?.innerText.trim() || ''; return { place: q('.lt-place'), grade: q('.lt-grade-cat'), bookable: q('.lt-bookable'), rule: q('.lt-rule-note'), name: q('.lt-name'), type: q('.lt-type'), price: q('.lt-price'), times: q('.lt-times'), months: q('.lt-months'), dist: q('.lt-distance') }; });
check('移动端卡片保留 12 列全部信息（无截断）', mSecondary.name.includes('武当山') && mSecondary.type.includes('补贴票') && mSecondary.price.includes('¥240') && mSecondary.price.includes('省') && mSecondary.times.includes('限') && mSecondary.months.includes('月') && mSecondary.dist.length > 0 && mSecondary.place.includes('十堰') && mSecondary.grade.includes('5A') && mSecondary.bookable.length > 0 && mSecondary.rule.includes('法定节假日不可用'), JSON.stringify(mSecondary));
const mMatrixSticky = await mp.evaluate(() => { const th = document.querySelector('.ledger-matrix .mx-season'); return { pos: getComputedStyle(th).position, left: getComputedStyle(th).left }; });
check('移动端二维表首列月份固定在左侧', mMatrixSticky.pos === 'sticky' && mMatrixSticky.left === '0px', JSON.stringify(mMatrixSticky));
```

（二维表部分需在切到二维表视图后检查；320px 段保留并扩展无溢出与规则全文断言。）

- [ ] **Step 2: Run e2e and confirm failure**

Expected: 移动端 `display` 仍为 `block`、新高度/粘性断言 FAIL。

- [ ] **Step 3: Rewrite ≤720px ledger CSS**

替换现有 5297–5420 一带的移动端 `tr` block / `td` flex 规则：

- `thead` 仍隐藏；`tbody { display: flex; flex-direction: column; gap: 8px; border-top: 0; padding-top: 2px; }`；`tr.ledger-row` 设为 `display: grid`（`position: relative; width: 100%; border: 1px solid var(--line); border-radius: 2px; background: var(--paper-light); padding: 11px 12px 12px;` + 上面的 areas / columns / gap）。
- 每个单元格 `padding: 0; border: 0; display: block; text-align: left; font-size: 12px; min-width: 0; overflow-wrap: anywhere;`；取消 `::before` 的 5.8em 标签列。
- `.lt-id`：11px faint，显示为 `#1` 或 `编号 1`（沿用现有 `::before content:'编号：'`，可调成小字）；`.lt-type` 右对齐在 type 区；`.lt-detail` 自身靠右，按钮 28px 保留（可点区域通过整行点击与按钮 `aria-label` 保证）；`.lt-name` 用 `.ledger-name-btn` 15px 加粗。
- `.lt-price` / `.lt-times` / `.lt-months` / `.lt-distance`：给关键数值加小型内联字段名（`::before { content: '价格 '; font-size: 10.5px; font-weight: 700; color: var(--ink-faint); }` 等，或通过视觉层次省略显而易见字段名；`距离` 需要有「距家 / 未设家」上下文）；`price` 与 `times` 并排，`price` 允许换行；`months` 与 `distance` 并排（distance 右对齐）。
- `.lt-place` / `.lt-grade-cat`：11.5px `--ink-faint`，place 左、grade 右，各自 `min-width: 0`、允许换行。
- `.lt-bookable` / `.lt-rule-note`：`bookable` 为 11.5px faint（可带「预约」前缀）；`rule` 13px 主墨色，右侧区域完整显示不截断，若过长自然换行。`bookable` 列建议 `auto` 宽上限 ~40%，避免 320px 挤压规则文。
- `.is-season` 卡片保留浅金渐变与 4px 金色左条（改为 border-left 或 inset box-shadow + 圆角），hover 不影响移动端可读性。
- 二维表移动端：`.ledger-matrix .mx-season, .ledger-matrix .mx-corner { position: sticky; left: 0; z-index: 2; background: var(--paper-light); }` 并给 `.mx-corner` 足够层级 + 右边框，确保横向滚动时首列不透明覆盖滚动内容。
- 320px 检查：如有溢出，收紧间距与字号上限 / 允许长词断行（`overflow-wrap: anywhere`），不改 DOM。

- [ ] **Step 4: Run e2e (390 / 320), adjust to pass, commit**

Run: e2e 命令。Expected: PASS 且桌面表格规则不受影响（桌面 `.ledger-table` 基础规则保持，≤720px 覆盖）。
Commit: `git add assets/styles.css tests/e2e.mjs && git commit -m "feat: 权益清单移动端改为紧凑卡片并固定二维表首列"`。

---

### Task 4: 景点详情展示优化

**Files:**
- Modify: `assets/app.js`（`openAttraction` / `ui.sheet` 初始化、`renderDetailSheet`、`detailFullInfoHTML`、`renderSheet` 折叠区状态同步）
- Modify: `assets/styles.css`（`.detail-banner*`、`.detail-facts*`、`.detail-grid`、`.plan-add*`、`.detail-note*`、`.detail-fullinfo` 等）
- Test: `tests/e2e.mjs`

**Interfaces:**
- Consumes: 现有 `renderSheet({ keepScroll: true })`、`presentSheet()`、`handleAddExisting`、`handleNewPlanAdd`、`handleLogVisit`、`esc()`、`Core.usageOf` 等。
- Produces:
  - `ui.sheet` 详情对象增加 `planAddOpen: false`、`noticeOpen: false`（在 `openAttraction` 处初始化；关闭弹层层时 `ui.sheet = null` 自动丢弃）。
  - `toggle-plan-add` / `toggle-notice`（若用 `<details>` 则通过 `toggle` 事件同步 `ui.sheet.planAddOpen` / `ui.sheet.noticeOpen`，并在 `renderDetailSheet` 输出 `open` 属性），保证重渲染后保持展开。
  - 移动端 `.detail-facts` 2×2：≤720px `grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;` 每格为紧凑卡片（图标 + 标签 / 主值 / 小字）；桌面保持 4 列。
  - `.plan-add` 默认收起：摘要行（标题 + 小字 + 当前未来行程数量 / 展开提示 + chevron，`<summary>` 或按钮，键盘可达）；展开后显示既有 `#add-to-plan-form`、`.or-line`、`#new-plan-add-form`（表单 id / name 不变）。
  - `.detail-note` 默认收起：标题「行前须知与口径说明」+ 一行摘要，展开显示既有全部段落（不改口径文案）。
  - 完整资料 18 项保留默认可见，`detailFullInfoHTML` 给长字段（名称、简介、规则/提示、标签、别名）所在 `<div>` 加 `is-wide` 类；桌面 2 列、移动 1 列。

- [ ] **Step 1: Write / update failing e2e assertions**

在桌面详情测试处更新：

- `.detail-note` 断言改为先确认默认收起，再展开后检查：

```js
const noticeClosed = await page.evaluate(() => { const el = document.querySelector('.detail-note'); return { exists: !!el, open: el?.hasAttribute('open') || false, bodyVisible: el ? el.getBoundingClientRect().height > 0 && !!el.querySelector('p') && el.querySelector('p').getBoundingClientRect().height > 0 : false }; });
check('行前须知默认收起', noticeClosed.exists && noticeClosed.open === false && noticeClosed.bodyVisible === false, JSON.stringify(noticeClosed));
await page.locator('.detail-note summary').click(); await settle();
check('展开行前须知后显示预约、次数与规则口径', (await page.locator('.detail-note').innerText()).includes('本卡权益限 1 次') && (await page.locator('.detail-note').innerText()).includes('使用规则：法定节假日不可用') && (await page.locator('.detail-note').innerText()).includes('官方小程序'));
```

- 套餐/加入行程测试前先展开 `.plan-add`：`await page.locator('.plan-add summary').click();`，再保持既有表单断言；并新增：

```js
const planAddClosed = await page.evaluate(() => { const el = document.querySelector('.plan-add'); return { open: el?.hasAttribute('open') || false, formVisible: !!document.querySelector('#new-plan-add-form') && document.querySelector('#new-plan-add-form').getBoundingClientRect().height > 0 }; });
check('加入行程默认收起，展开前不显示表单', planAddClosed.open === false && planAddClosed.formVisible === false, JSON.stringify(planAddClosed));
await page.locator('.plan-add summary').click(); await settle();
check('展开加入行程后显示原有表单', (await page.locator('.plan-add').getAttribute('open')) !== null && (await page.locator('#add-to-plan-form, #new-plan-add-form').first().isVisible()));
```

- 移动端详情新增（390px）：

```js
const mFacts = await mp.evaluate(() => { const facts = document.querySelector('.detail-facts'); const items = [...facts.querySelectorAll('.detail-fact')].map(f => { const r = f.getBoundingClientRect(); return { top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), text: f.innerText }; }); return { cols: getComputedStyle(facts).gridTemplateColumns.split(' ').length, items, factsH: Math.round(facts.getBoundingClientRect().height) }; });
check('移动端详情四项概况改为 2×2 紧凑格', mFacts.cols === 2 && mFacts.items.length === 4 && Math.abs(mFacts.items[0].top - mFacts.items[1].top) <= 1 && Math.abs(mFacts.items[2].top - mFacts.items[3].top) <= 1 && mFacts.items[2].top > mFacts.items[0].top && mFacts.factsH <= 240, JSON.stringify(mFacts));
```

- 完整资料测试保持 18 项断言不降级；新增长字段跨列检查（桌面 `getComputedStyle(.is-wide).gridColumnEnd` 含 `span 2` 或宽度跨两列）。
- 免费 / 付费参考景点详情测试同步更新：`.detail-note` 先展开再断言（或改查 `textContent`），并断言免费 / 付费分支的提示与 `年卡统计 / 不计入` 仍正确。

- [ ] **Step 2: Run e2e and confirm failure**

Expected: 默认收起 / 2×2 / 展开类新增断言 FAIL；原有表单相关项因需点击展开而失败。

- [ ] **Step 3: Implement `assets/app.js`**

- `openAttraction`（约 3737 行）改为 `ui.sheet = { type: 'detail', attractionId: a.id, planAddOpen: false, noticeOpen: false };`。
- `renderSheet()` 渲染后若当前为 detail 且携带 `planAddOpen/noticeOpen`，确保 `<details>` 的 `open` 属性由状态输出；为 `.plan-add` 与 `.detail-note` 绑定 `toggle` 事件（或统一 `document` `toggle` 捕获监听 — `toggle` 不冒泡，需在 `renderSheet` 中对新节点 `addEventListener('toggle', ...)` 更新 `ui.sheet` 对应布尔字段；注意仅在 `ui.sheet.type === 'detail'` 时写）。
- `renderDetailSheet()`：
  - `.plan-add` 外层改 `<details class="plan-add" aria-labelledby="plan-add-heading"` + `(ui.sheet.planAddOpen ? ' open' : '')` + `>`；首行 `<summary class="plan-add-summary">` 包含 `<h3 class="panel-title" id="plan-add-heading">加入行程 <small>顺手排进下一次出发</small></h3>` 及摘要提示（如 `futurePlans.length ? futurePlans.length + ' 条未来行程' : '新建或加入` + chevron 图标），其余原有内容包在 `<div class="plan-add-body">` 内；表单 id、name、字段不变。移除旧的描述重复句（或保留在展开体首行）。
  - `.detail-note` 外层改 `<details class="detail-note"` + `(ui.sheet.noticeOpen ? ' open' : '')` + `>`；`<summary class="detail-note-summary"><h3 class="detail-note-title">行前须知与口径说明</h3><span class="detail-note-hint">…一行摘要…</span></summary><div class="detail-note-body">原有段落</div>`。
  - 价格条、概况、规则条文案与分支不变；仅可加类名/微调标签。
  - `detailFullInfoHTML()`：对 `名称 / 简介 / 规则/提示 / 标签 / 别名` 的 `<div>` 增加 `is-wide`；其余 18 项顺序与内容不变。
- 检查 e2e 中所有依赖 `.detail-note`、`.plan-add` 文本/可见性的断言并更新为展开后检查；不删减对 18 项完整资料的断言。

- [ ] **Step 4: Implement CSS in `assets/styles.css`**

- `.detail-banner-cell` 移动端 padding 略收紧（如 10px 9px 9px，strong 22px），保持三格不换行；`.detail-blurb` / `.detail-tags` 间距微调。
- `.detail-facts` 移动端 2×2：`grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; border: 0; margin-top: 12px;`；`.detail-fact { display: block; padding: 10px 10px 9px; border: 1px solid var(--line); background: var(--paper-light); }`；图标 16px + 标签 10.5px；strong 13px；small 10.5px；本月高亮保持浅金底与金色下边。桌面保持 4 列原样（清掉重复 border-left 影响）。
- `.plan-add` / `.detail-note` 改为 `<details>` 样式：卡片边框（沿用原 `.detail-note` 浅金底 / `.plan-add` 纸底边框），`summary { display:flex; align-items:center; justify-content:space-between; gap:12px; cursor:pointer; list-style:none; min-height:44px; }`，隐藏默认 marker 并加 chevron 旋转（`details[open] .fold-chevron { transform: rotate(90deg); }`），`summary:focus-visible` 有清晰 outline；展开体 `margin-top: 10px;`。
- `.detail-fullinfo`：桌面 `.detail-info-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }`，`.detail-info-grid > div.is-wide { grid-column: 1 / -1; }`；移动 1 列时取消跨列影响。微调 dl 标签宽与背景层次。
- 对比度检查保持 AA；检查 320px 详情弹层无横向溢出。

- [ ] **Step 5: Run e2e (desktop + mobile + 320 + free/paid), fix regressions, commit**

Run: e2e 命令。Expected: 全部 PASS。
Commit: `git add assets/app.js assets/styles.css tests/e2e.mjs && git commit -m "feat: 重组景点详情层级并压缩移动端首屏"`。

---

### Task 5: 字体子集、缓存 v15、文档、截图与全量验证

**Files:**
- Modify: `sw.js`（`CACHE_NAME = 'guanzhong-roam-2027-v15'`）
- Modify: `tests/dataset.test.js`（v14 → v15 断言）
- Modify: `README.md`（功能说明、测试计数、缓存版本、变更记录）
- Modify: `docs/superpowers/specs/2026-12-20-benefits-detail-redesign.md`（状态改为已实现并记录验证结果）
- Possibly regenerate: `assets/fonts/ma-shan-zheng-sc.woff2`、`assets/fonts/zcool-xiaowei-sc.woff2`
- Regenerate: `docs/screenshots/*.png`（由 e2e 重写受影响截图）

**Interfaces:**
- Consumes: Task 1–4 的最终 UI 与文案。
- Produces: 完整可复现的测试与文档状态。

- [ ] **Step 1: Check font subset coverage**

列出 `index.html` / `assets/*.js` / `manifest.webmanifest` 中所有非 ASCII 字符，确认新增 UI 文案用字都已在当前两份 `woff2` 子集中；缺失则重新子集化（保留族名与 OFL 许可证，两份合计 < 1 MB），并更新 `tests/dataset.test.js` 体积断言（如大小变化）。

- [ ] **Step 2: Bump cache & tests**

- `sw.js`：`var CACHE_NAME = 'guanzhong-roam-2027-v15';`
- `tests/dataset.test.js`：断言 `guanzhong-roam-2027-v15` 且不含 `v14`。
- 若 e2e 有缓存名硬编码断言，一并更新。

- [ ] **Step 3: Run all tests and regenerate screenshots**

- `node --check` 全部修改 JS；
- `node tests/dataset.test.js`（PASS）；
- `node tests/core.test.js`（57 项 PASS）；
- 建 junction、启动 server 4173、运行 `tests/e2e.mjs`（预期全部 PASS，失败 0；截图已更新）；
- 目视检查 `docs/screenshots/desktop-benefits.png`、`desktop-benefits-matrix.png`、`desktop-detail.png`、`mobile-benefits.png`、`mobile-benefits-matrix.png`、`mobile-detail.png` 等受影响截图。

- [ ] **Step 4: Update docs**

- `README.md`：权益清单页说明（移动筛选可收起、已选条件、移动 6 层卡片、桌面层次与斑马纹）、景点详情说明（2×2 概况、加入行程 / 行前须知可展开、完整资料 18 项）、e2e 测试计数与新增回归项、缓存名 v15 / 下次 v16、目录树描述、变更记录（2026-12-20 权益清单与景点详情展示优化）。
- 设计文档状态：已实现并验证，补充测试计数。
- 如有需要，把实现计划里的关键取舍同步到设计文档（若有偏差）。

- [ ] **Step 5: Cleanup, final verification, commit**

- 停止 4173、删除 `tests/node_modules` junction 与 `tests/.tmp-e2e`、任何临时脚本/目录；
- 确认 `git ls-files -s assets/map-config.js` 仍为 `dd13d2fb…`、`git ls-files -v` 为 `S`，文件未被暂存；
- 按路径提交所有改动（不含 `assets/map-config.js`）：
  `git add ... && git commit -m "chore: 权益清单与详情优化后升级缓存、文档与截图"`
- 最终 `git status --short` 干净，汇报测试结果、提交号与未推送状态。
