# 新增主题乐园、简化图钉与权益表冻结表头 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 增补 6 处主题乐园类付费参考地点，去掉图钉等级数字牌与本月纸签并收敛为单圈静态金环，桌面权益表冻结表头，同步测试、缓存与文档。

**Architecture:** 纯静态数据 / 经典脚本增量：`assets/data.js` 与 `assets/coords.js` 扩充 319–324；`assets/app.js` 增设「主题乐园」类别与图标映射、简化 `mapPinHTML()` 与 `mapLegendHTML()`；`assets/styles.css` 删除等级牌 / 本月纸签样式、单圈金环化、给 `.ledger-table-wrap` 加高度与滚动并为 `thead th` 加 sticky；`tests/dataset.test.js`、`tests/core.test.js`、`tests/e2e.mjs` 同步口径（e2e 保持 880 个 `check()`）；`sw.js` 升 v22，README 与 `index.html` meta 同步。

**Tech Stack:** 零构建静态 HTML/CSS/经典 JS、SVG `<symbol>`、高德 JS API 2.0 替身、Node 26 断言、Playwright e2e、Service Worker v22。

**Spec:** `docs/superpowers/specs/2026-12-25-theme-parks-pin-simplify-ledger-sticky-design.md`

## Global Constraints

- 零构建、纯静态、经典脚本；不新增框架 / 运行时依赖 / 启动时网络请求；地图页不加载 `AMap.DistrictSearch` 或 `plugin=AMap.`。
- 不读取 / 打印 / 暂存 / 提交 `assets/map-config.js` 内容；不触碰既有未跟踪 `docs/ai-upgrade-check-prompt.md`；只按明确路径 `git add`，禁止 `git add -A` / `git add -f`。
- 148 个图钉不聚合；年卡口径不变（100 项年卡 + 24 免费开放地点 + 24 付费参考地点）。
- `localStorage['guanzhong-roam-v1']`、`schemaVersion: 1`、`catalogVersion: '2027.3'`、`justVisitedId` 仅存内存不变；界面不出现「季节 / 当季 / 春秋」；称谓统一「免费开放地点 / 付费参考地点」。
- 图钉 `title` / `aria-label` 文案保持当前口径（短名 · 等级 · 类型 · 推荐游玩：… · 距家 …）；类型标签仍为 `补贴票` / `免费权益` / `免费开放地点` / `付费参考地点`。
- 动态文本进 HTML 前经 `esc()`；保留 DOM ID、`data-action`、`aria-*`、roving tabindex、方向键、Enter/Space 开卡、焦点回焦、`prefers-reduced-motion`、`:focus-visible`、`file://` 回退、高德 Logo / 版权 / 审图号可见。
- `tests/e2e.mjs` 断言总数保持 **880**（只改既有断言 / 既有 evaluate，不增删 `check()`）；`tests/core.test.js` 58 项保持通过；不新增字体子集。
- Service Worker 升到 **v22**（`guanzhong-roam-2027-v22`），`PRECACHE` 保持 15 项。
- 2026-12-25 用户已确认本轮方案；未获用户要求前不推送。

## Review Focus

1. 新地点 tags 与图标映射冲突：322/323 含 `'海洋'` 走 `ocean`、324 含 `'动物'` 走 `zoo`、其余 3 处走 `ferris`；图标总数应精确为 spec 列表。由 Task 1/2 的 `pinAudit.iconCounts` 断言覆盖。
2. 图钉无等级牌/纸签后，24px 小图钉在 visited / exhausted / 本月下状态角标仍不遮挡类别图标且不超出图钉盒。由 Task 2 `pinGeometry` 断言覆盖。
3. 单圈金环不改变选中落印：本月选中必须显示墨绿 3px 粗环 + `scale(1.06)`，不含金色；reduced-motion 下关闭一次性动效。由 Task 2 check 以及 `selectedProbe` / `seasonMotion*` 覆盖。
4. 权益表滚动到任意位置时，表头与首列在桌面端保持固定且背景不透明；移动端 320/390 宽卡片布局不出现嵌套滚动或横向溢出。由 Task 3 既有 `ledgerLayout` 断言与移动端既有断言覆盖。
5. 新增 6 项后所有筛选 / 月度矩阵 / 计数口径变化（148、53、58、1041、483、181/24、101、52 以 spec 汇总为准）在桌面与移动端均一致。由 Task 1 数据集断言与 Task 2 同步后的 e2e 断言覆盖。

---

### Task 1: 新增 6 处主题乐园付费参考地点、主题乐园类别与 v22 缓存

**Files:**
- Modify: `assets/data.js`（头部与付费参考注释 18→24；`paidSpots` 追加 319–324）
- Modify: `assets/coords.js`（头部注释 142→148、18→24；追加 319–324 approx 坐标）
- Modify: `sw.js`（`CACHE_NAME` v21→v22）
- Test: `tests/dataset.test.js`、`tests/core.test.js`

**Interfaces:**
- Produces: `CARD_DATA.paidSpots` 长度 24、ID 301..324；新条目字段含 `id/name/shortName/city/area/grade/category:'主题乐园'/tags/aliases/gatePrice/cardPrice:0/limit:null/rule/reservationDays:0/isPaidOpen:true/paidNote/blurb/bestMonths/openTime:null/closeTime:null/hoursNote/amapHours:null`。
- Produces: `ROAM_COORDS['319'..'324']` 为 `{ lng, lat, name, precision: 'approx' }`。
- Produces: `sw.js` `CACHE_NAME = 'guanzhong-roam-2027-v22'`，`PRECACHE` 仍 15 项。
- Consumes: 无。

- [ ] **Step 1: 更新数据集断言（RED）**

`tests/dataset.test.js`：
- `allowedCategories` 加入 `'主题乐园'`。
- 付费参考断言：`paidSpots.length === 24`；ID 为 `301..324`；名单追加 `'丝路欢乐世界', '西安欢乐谷·玛雅海滩', '乐华恒业欢乐世界', '华夏文旅海洋公园', '曲江海洋极地公园', '秦岭四宝科学公园'`。
- `paidExpected` 追加：`319:['西安',198,0] 320:['西安',180,0] 321:['咸阳',230,0] 322:['西安',180,0] 323:['西安',180,0] 324:['西安',60,0]`。
- `newPaidExpected` 追加 319–324（名称 / 城市 / 区域 / 等级 / 类别 / 适宜月份按 spec 明细表）。
- `refSpots.length === 48`；`refCategories` 断言包含 `'主题乐园'`；`allSpots.length === 148`；唯一 ID 148。
- `monthGroupCounts`：`'1,2,3,4,5,6,7,8,9,10,11,12': 51`、`'6,7,8': 10`、`'4,5,6,7,8,9,10': 7`；12 月适宜数 `51→53`（32 年卡 + 13 免费 + 8 付费），注释同步。
- 坐标：`Object.keys(coords).length === 148`；新增坐标列表加入 `319..324`；其余 approx 断言沿用。
- SW 断言：`guanzhong-roam-2027-v22`，不含 v21，`PRECACHE` 15 项。

`tests/core.test.js`：
- `filterAttractions(ALL_SPOTS, { benefit: 'all' }, []).length === 148`；`benefit: 'paid'` 长度 `18→24`。

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/dataset.test.js`；`node tests/core.test.js`
Expected: FAIL（付费参考地点仍为 18、缺类别与坐标、SW 仍 v21）。

- [ ] **Step 3: 实现数据、坐标与缓存版本**

- `assets/data.js`：按 spec 明细表写入 6 个对象；每个 `tags` 与 spec 图标说明一致（322/323 含 `'海洋'`，324 含 `'动物'`）；`paidNote` 使用 `参考门票约 ¥{gatePrice}（未经官方页面核验）；票价、预约与开放安排以景区官方公告为准。`；`blurb` 至少 8 字；`bestMonths` 严格升序；`gatePrice` 按 spec。
- `assets/coords.js`：在 318 后补逗号，追加 319–324 坐标，`precision: 'approx'`，`name` 与 `data.js` 一致。
- `sw.js`：`var CACHE_NAME = 'guanzhong-roam-2027-v22';`。

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/dataset.test.js`；`node tests/core.test.js`
Expected: PASS（core 58 项全通过）。

- [ ] **Step 5: Commit**

```bash
git add assets/data.js assets/coords.js sw.js tests/dataset.test.js tests/core.test.js
git commit -m "feat: 新增 6 处主题乐园付费参考地点与 v22 缓存"
```

---

### Task 2: 图钉简化、单圈金环与图例更新（含 e2e 口径同步）

**Files:**
- Modify: `assets/app.js`（`CATEGORIES`、`MAP_PIN_CAT_ICONS`、删除 `MAP_GRADE_NUM`、`mapPinHTML()`、`mapLegendHTML()`）
- Modify: `assets/styles.css`（删除 `.map-pin-grade` / `.map-pin-season-flag` 及关联规则；单圈金环；图例 `.lg-grade*`、`.map-legend-ring`；移动端媒体查询）
- Test: `tests/e2e.mjs`（只改既有 evaluate / check，保持 880 个 `check()`）

**Interfaces:**
- Consumes: Task 1 的 `paidSpots` 319–324 与 `ROAM_COORDS`。
- Produces: `mapPinHTML()` 输出只含 `.map-pin-label`、`.map-pin-body`（内含类别图标与可选 `.map-pin-status`）、可选 `.map-pin-dist`；不再输出 `.map-pin-grade` / `.map-pin-season-flag`。
- Produces: `mapLegendHTML()` 等级行为 6 个空文本 `.lg-grade` 圆点（容器 `aria-label="图钉大小按等级递减：5A > 4A > 3A > 2A > A / 无"`）；本月行为 `.map-legend-ring` + 文案 `单圈金环 = 本月推荐`。
- Produces CSS：`.map-pin.is-season .map-pin-body` 无 `scale`，`box-shadow` 为 3 层（外缘 1px、单圈 `var(--gold)` 4px、内缘 inset）；`.map-legend-ring` 为 `2px solid var(--gold)` 空心圆环、`box-shadow: none`；`.map-pin.is-selected .map-pin-body` 保持墨绿 3px 粗环 + `scale(1.06)`。

- [ ] **Step 1: 更新 e2e 断言为失败状态（RED）**

`tests/e2e.mjs`（不增删 `check()`）：
- 全文件计数口径同步：`142→148`（地图计数、fitView、pin 数、ledger 行数、距离标签数、矩阵去重数、离线与 `file://` 坐标数等）；`付费地点 18→24`、`18 付费→24 付费`、`paidCount === 18→24`、`paidIds` 追加 `319..324`、`paidRows = rows.slice(124, 148)`；`12 月 51→53`、`本月 51→53`、`seasonCount/seasonFlag` 相关均按 53；`西安 53→58`（含 `西安 + 免费 14 + 付费 12`）；`993→1041`、`442→483`、`付费 133/18→181/24`；`当日可约 95→101`；`用尽后 50→52`；`markers === 144→150`、`markers === 143→149`；`2026-12`/`12 月` 矩阵首行 chip `51→53`；`gradeNums` 5:11/4:61/3:23/2:2/1:19（若保留）改为无数字牌断言。
- `pinAudit`：`gradeChipCount` 断言 `0`、`gradeNums` 空、`seasonFlagCount` 断言 `0`；`paid301.gradeText === ''`；`expectedIconCounts = { wall:1, zoo:3, ocean:3, mountain:37, historic:39, ferris:9, resort:7, theater:7, museum:20, snow:2, redflag:3, street:10, park:5, book:1, palette:1 }`；图标样本补充或调整验证 `ferris`/`ocean`/`zoo` 新点。
- check 576–583 改写：无等级数字牌、无本月纸签；本月 53 项只带 `is-season`；title 口径不变。
- `pinVisualAudit` / check 647：`season` 的 `transform` 为 `none`（scale 1）、`boxShadow` 层数 `3`、金色 `216, 163, 62` 恰 1 处、无纸签；非本月无纸签；check 648 保持 opacity 断言。
- `selectedProbe` / check 727：移除 `.map-pin-grade` 的 opacity 断言，新增 `hasGrade/hasFlag` 全为 false；本月选中仍 `boxShadow` 含墨绿 `0px 0px 0px 3px`、不含 `216, 163, 62`，`scale≈1.06`，`flagText === ''`。
- `seasonMotionNormal/Reduced/Restored` / check 810：无纸签、层数 `3`、金色 1 处、无呼吸/波纹动画；reduced-motion 关闭一次性动效。
- `pinGeometry` / check 891：probe 不再构造 grade/flag 节点；断言 `hasGrade === false && hasFlag === false`，保留类别图标居中 / 不越界与状态角标不重叠、尺寸、✓/× 断言，移除 gradeText/flagText 相关条件。
- 图例：check 826 改为断言 6 行、等级行 6 个空文本圆点宽度严格递减（5A>4A>3A>2A>A=A 无）、容器 aria 含「图钉大小按等级递减」、本月文案含「单圈金环 = 本月推荐」、不含「双环」「角标」「右上数字」、金环样例 `boxShadow === 'none'` 且 `borderTopWidth === '2px'`；移动端 check 3157 / 3630 同步「单圈金环 = 本月推荐」并去除「本月角标」。
- 运行 `node tests/e2e.mjs`（需先起 4173 服务并建 `tests\node_modules` junction）确认因旧实现 FAIL。

- [ ] **Step 2: 确认 RED**

Run: `node tests/e2e.mjs`
Expected: FAIL（缺新地点 / 图标计数、仍存在 grade 与 season-flag、图例文案与金环样式不符、表头未冻结）。

- [ ] **Step 3: 实现 `assets/app.js` 与 `assets/styles.css`**

`assets/app.js`：
- `CATEGORIES` 在 `'亲子乐园'` 后加入 `'主题乐园'`；
- `MAP_PIN_CAT_ICONS` 加入 `'主题乐园': 'ferris'`；
- 删除 `MAP_GRADE_NUM` 与 `mapPinHTML()` 中 `gradeNum`、grade span、season flag span（保留 `is-season` 类、`title`/`aria-label`、`dist`）；
- `mapLegendHTML()` 等级行与本月行按 Interfaces 文案输出。

`assets/styles.css`：
- 删除 `.map-pin-grade` 全部规则、`.map-pin-season-flag` 全部规则、`.map-pin--exhausted ... .map-pin-grade`、`.map-pin--grade-5a/4a .map-pin-season-flag`；
- `.map-pin.is-season .map-pin-body` 改为无 `transform`，`box-shadow: 0 0 0 1px rgba(30, 42, 36, 0.62), 0 0 0 4px var(--gold), inset 0 0 0 1.5px rgba(30, 42, 36, 0.4);`；
- `.map-pin.is-season:not(.is-selected):hover .map-pin-body` 同步保留单圈金环，不新增多层光环；
- `.map-legend-ring` 改为 `box-sizing: border-box; width: 13px; height: 13px; background: transparent; border: 2px solid var(--gold); border-radius: 50%; box-shadow: none;`；
- `.lg-grade*` 去掉字体相关属性（保留圆点与尺寸/底色），媒体查询 9073–9084 保留尺寸、去掉 font-size。

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/e2e.mjs`
Expected: 880/880 PASS（若仍有 Task 3 表头相关旧断言失败，可先只验证地图相关断言，Task 3 完成后再全绿）。

- [ ] **Step 5: Commit**

```bash
git add assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat: 图钉去掉等级数字与本月纸签并收敛为单圈金环"
```

---

### Task 3: 权益表冻结表头（桌面）与移动端保持卡片

**Files:**
- Modify: `assets/styles.css`（`.ledger-table-wrap`、`.ledger-table thead th`、`.ledger-table thead .lt-id`、移动端媒体查询）
- Test: `tests/e2e.mjs`（在既有 `ledgerLayout` evaluate 与 check 1345 中补充断言，不增删 `check()`）

**Interfaces:**
- Consumes: 既有 `.ledger-table-wrap` / `.ledger-table` / `thead th` / `.lt-id` 结构与 Task 2 后的 e2e 文件。
- Produces CSS：桌面 `.ledger-table-wrap { max-height: min(72vh, 720px); overflow: auto; }`；`.ledger-table thead th { position: sticky; top: 0; z-index: 3; background-color: var(--paper-light, #FCF8EE); }`；`.ledger-table thead .lt-id { z-index: 4; }`；移动端 `max-width: 720px` 的 `.ledger-table-wrap` 增加 `max-height: none; overflow: visible;`（`thead { display: none; }` 保留）。

- [ ] **Step 1: 写失败断言（RED）**

在 `tests/e2e.mjs` 的 `ledgerLayout` evaluate 中补充：
- `.ledger-table-wrap` 的 `overflowY`、`maxHeight`；
- `thead th` 的 `position`、`top`、`backgroundColor`、`zIndex`，`thead .lt-id` 的 `position`/`left`/`zIndex`；
- 将 `wrap.scrollTop = 180` 后记录表头 `getBoundingClientRect().top` 与首行位置变化，随后恢复 `scrollTop = 0`；
- 在既有 check（明细表替换旧卡片）中追加断言：`wrapOverflowY === 'auto'`、`wrapMaxHeight > 0 && wrapMaxHeight <= 800`、表头 `position === 'sticky'`、`top === '0px'`、背景不透明且非 `rgba(0, 0, 0, 0)`、`headZ > bodyIdZ`、`headIdPosition === 'sticky'`、`headIdLeft === '0px'`、`headIdZ > headZ`、滚动后表头仍贴住容器顶部且首行已上移；
- 运行 `node tests/e2e.mjs` 确认该 check FAIL。

- [ ] **Step 2: 确认 RED**

Run: `node tests/e2e.mjs`
Expected: FAIL（`.ledger-table-wrap` 无 max-height / overflow-y 非 auto，表头非 sticky）。

- [ ] **Step 3: 实现冻结表头样式**

按 Interfaces 修改 `assets/styles.css`：
- `.ledger-table-wrap`：`overflow-x: auto` → `overflow: auto; max-height: min(72vh, 720px);`；
- `.ledger-table thead th`：`background: transparent` → `position: sticky; top: 0; z-index: 3; background-color: var(--paper-light, #FCF8EE);`；
- `.ledger-table thead .lt-id` 的 `z-index` 提到 `4`；
- 移动端（`max-width: 720px`）`.ledger-table-wrap` 增加 `max-height: none; overflow: visible;`。

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/e2e.mjs`
Expected: 880/880 PASS（同时确认移动端 320/390 卡片断言仍通过）。

- [ ] **Step 5: Commit**

```bash
git add assets/styles.css tests/e2e.mjs
git commit -m "feat: 权益明细台账桌面端冻结表头"
```

---

### Task 4: README、meta 与真实环境截图验收

**Files:**
- Modify: `README.md`（第 5 行 18→24 处付费参考地点；轮次摘要追加第七轮与 v22）
- Modify: `index.html`（第 7 行 meta description 18→24）
- Modify: `docs/screenshots/desktop-map.png`、`docs/screenshots/desktop-map-trips.png`、`docs/screenshots/mobile-map.png`、`docs/screenshots/mobile-map-card.png`（重拍）

**Interfaces:**
- Consumes: 前三个任务的全部实现与 e2e 通过状态。
- Produces: 文档口径与页面 meta 同步。

- [ ] **Step 1: 更新文档与 meta**

- `README.md`：第 5 行与轮次摘要中的付费参考地点数量改为 24，并新增 2026-12-25 第七轮说明（新增 6 处主题乐园付费参考地点、图钉去掉等级数字牌与本月纸签、单圈金环、权益表冻结表头、v22）。
- `index.html` 第 7 行：`18 处付费参考地点` → `24 处付费参考地点`。

- [ ] **Step 2: 运行全部测试**

Run: `node tests/dataset.test.js`；`node tests/core.test.js`；`node tests/e2e.mjs`
Expected: 全部 PASS；e2e 880/880；并用脚本确认 `tests/e2e.mjs` 中 `check(` 调用总数恰为 880。

- [ ] **Step 3: 真实高德环境验收与重拍截图**

- 不读取 / 不输出 / 不提交 `assets/map-config.js` 内容，使用本地服务与真实页面在 1440 / 390 / 320 宽度验收地图图钉、图例、权益表冻结表头与移动端卡片；
- 重拍 4 张截图到 `docs/screenshots/`；清理临时脚本、临时截图、`tests/node_modules` junction 与本地服务；用 `git restore` 还原 e2e 改写的非地图标准截图。

- [ ] **Step 4: Commit**

```bash
git add README.md index.html docs/screenshots/desktop-map.png docs/screenshots/desktop-map-trips.png docs/screenshots/mobile-map.png docs/screenshots/mobile-map-card.png
git commit -m "docs: 记录主题乐园与图钉简化、冻结表头并重拍地图截图"
```
