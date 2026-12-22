# 地图图钉视觉编码 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 142 个地图图钉（仍不聚合）改用「大小=等级、颜色=类型、圈内图标=状态、右上角标=等级数字、外环线型=区域、透明度=状态、一次性动效」的视觉编码，并重做图例。

**Architecture:** 纯静态经典脚本。`assets/app.js` 的 `mapPinHTML()` 产出新结构，`assets/styles.css` 的 `.map-pin` 区块重写；本月推荐去掉常驻动画改为静态金环；选中与刚打卡用一次性 CSS 动画；图例 `mapLegendHTML()` 同步改为 6 行新口径。无数据、存储、统计口径改动。

**Tech Stack:** 原生 HTML/CSS/JS（ES5 风格）、Node 静态服务器、Playwright e2e、自研 dataset/core 测试。

**Spec:** `docs/superpowers/specs/2026-12-22-map-pin-encoding-design.md`

## Global Constraints

- 不聚合：不引入 `AMap.MarkerCluster`，142 个图钉各自渲染。
- 数据/存储不变：`localStorage['guanzhong-roam-v1']`、`schemaVersion: 1`、`catalogVersion: '2027.3'`；`justVisitedId` 只存内存（`ui.mapView`）。
- 动态文本进 HTML 前经 `esc()`；保留现有 DOM ID、`data-action`、`aria-*`、键盘 roving tabindex、焦点回焦、`:focus-visible`、`prefers-reduced-motion`、`file://` 回退。
- `title` / `aria-label` 文案不变（仍含短名、等级、类型、推荐月份、距家）。
- 不读取/暂存 `assets/map-config.js`；不触碰未跟踪 `docs/ai-upgrade-check-prompt.md`；禁止 `git add -A`。
- 新文案只用既有字符（`· ✓ × 5 4 3 2 1 印` 等），不新增字体子集。
- 界面不出现「季节/当季/春秋」；称谓用「免费开放地点」「付费参考地点」。
- e2e 断言总数保持 880（改断言不增删 check）。

## Review Focus

- 24px 小图钉（无等级/等级 A）上等级数字牌、状态图标、本月纸签、距家数字互不重叠且不出圈。
- 已用尽（`--exhausted`）图钉在选中/hover 时恢复全对比，取消选中后回到 0.55 去饱和。
- 区域外环（`::after`）不覆盖、不被 `box-shadow` 光晕遮挡，虚线环在 24px 与 44px 上都可辨。
- `is-just-visited` 只影响刚记录到访的那一枚，且重渲染后不残留。
- `prefers-reduced-motion: reduce` 下选中/刚打卡/本月全部无动画，静态金环仍在。

---

### Task 1: 图钉编码（markup + CSS + 审计断言）

**Files:**
- Modify: `assets/app.js`（`mapPinHTML`，约 2271–2311 行；`mapTypeBadge` 删除）
- Modify: `assets/styles.css`（`.map-pin` 区块 7983–8327 行）
- Test: `tests/e2e.mjs`（`pinAudit` 471–524、`pinTypeStyles` 525–539、`badgeFlagGeometry` 688–707、3915 附近免费/付费地图检查、2940/3413 移动图例类型样例）

**Interfaces:**
- Produces（Task 2/3 依赖）:
  - `mapPinHTML(a, status, season, distKm)` 输出类：`map-pin--grade-<gk> map-pin--region-<r> map-pin--card|--discount|--free|--paid`、`map-pin--visited|--exhausted`、`is-season`（Task 2 再加 `is-just-visited`）。
  - 子元素：`.map-pin-label`、`.map-pin-body`（内含 `.map-pin-status` 或 `.map-pin-dot`）、`.map-pin-grade`（仅等级项）、`.map-pin-season-flag`、`.map-pin-dist`。
  - 不再输出 `.map-pin-type`、`.map-pin-flag`。

- [ ] **Step 1: 更新 `mapPinHTML`**
  - 类型类：`card`（年卡免费，`spotTypeOf` 返回 `free` 且 `cardPrice <= 0`）/`discount`/`free`/`paid`。
  - 圈内：`visited` → `<span class="map-pin-status" aria-hidden="true">✓</span>`；`exhausted` → `×`；否则 `<span class="map-pin-dot" aria-hidden="true"></span>`。
  - 等级牌：`gk !== 'none'` 时 `<span class="map-pin-grade">` + 数字（`5a→5, 4a→4, 3a→3, 2a→2, a→1`）；`none` 不输出。
  - `title` 保持原文案不变。
- [ ] **Step 2: 重写 `.map-pin` CSS**
  - `--pin-color`：`--card` 朱砂 `var(--cinnabar)`、`--discount` 金渐变（`#FBE7AE → #D8A33E → #B9822A`）、`--free` `var(--teal)`、`--paid` `var(--indigo)`；删除区域改色规则（区域改走 `::after` 环）。
  - `.map-pin-body` 保持 `2px solid #FBF6EA` 纸色圆；`.map-pin-body::after` 画区域外环：xian 双环（内 `1.5px solid` + `box-shadow: 0 0 0 2.5px var(--pin-ring)`）、shaanxi 单环 `1.5px solid`、outside `1.5px dashed`；`--pin-ring` 取 `var(--ink)` 半透明。
  - `.map-pin-status` 圈内居中，字号随尺寸（5A/4A 16px，其余 12–13px）；`.map-pin-dot` 6px 实心纸色点（5A 8px）。
  - `.map-pin-grade` 改为右上角小方牌：纸底墨字、`border-radius: 2px`、`font-size: 9px`（5A/4A 10px），`top/right` 随尺寸微调。
  - 删除 `.map-pin-type*`、`.map-pin-flag*` 规则；保留 `.map-pin-season-flag`、`.map-pin-label`、`.map-pin-dist`。
  - 透明度：默认未打卡 0.78、已用尽 0.55 + `saturate(0.45)`；选中/hover 全对比；本月 1（保留）。
- [ ] **Step 3: 更新 e2e 断言（保持 880 条）**
  - `pinAudit`：`typeText/typeCls` → `typeCls`（匹配 `map-pin--(card|discount|free|paid)`）+ 四类计数 92/8/24/18；`gradeText` → 数字 `5/4/3/2/1` 且 `none` 为空；新增 `statusText`（`✓`/`×`/空）、`hasDot`、`hasTypeBadge`（恒 false）、`hasCornerFlag`（恒 false）。
  - `pinTypeStyles`：改为探测 `.map-pin--<type> .map-pin-body` 的 `backgroundColor/backgroundImage`。
  - `badgeFlagGeometry` 改为 `gradeStatusGeometry`：探测 5A/24px 下等级牌、状态图标、本月纸签互不重叠且不超出图钉边界。
  - 更新 518/519/520/521/581/3915 等描述与断言到新口径；3915 的类型文字改查 `title` 与类型类。
  - 2940/3413 移动图例断言暂改到新样例类（Task 3 会再定稿图例文案）。
- [ ] **Step 4: 运行**
  - `node tests/dataset.test.js`、`node tests/core.test.js`、`node --check assets/app.js tests/e2e.mjs`
  - 起 `server.js --port 4173` + `tests/node_modules` junction，`node tests/e2e.mjs` → `TOTAL 880 FAILED 0`；跑完 `git restore docs/screenshots`、删 `tests/.tmp-e2e` 与 junction、停 4173。
- [ ] **Step 5: Commit**
  - `git add assets/app.js assets/styles.css tests/e2e.mjs` → `feat: 图钉改按类型着色、等级数字牌与状态图标编码`

### Task 2: 动效（本月静态金环、选中落印、刚打卡一次性盖印）

**Files:**
- Modify: `assets/app.js`（`mapPinHTML` 增加 `is-just-visited`；记录到访处设 `ui.mapView.justVisitedId = a.id`；渲染后清空）
- Modify: `assets/styles.css`（`.map-pin.is-season` 去动画；新增 `@keyframes map-pin-stamp`、`map-pin-stamp-visited`；reduced-motion 关闭）
- Test: `tests/e2e.mjs`（623–669 动效检查重写；新增刚打卡断言，替换等量旧断言以保持 880）

**Interfaces:**
- Consumes: Task 1 的 `.map-pin` 结构与 `is-season`。
- Produces: `mapPinHTML` 在 `ui.mapView.justVisitedId === a.id` 时加 `is-just-visited`；`ui.mapView.justVisitedId` 初始 `null`。

- [ ] **Step 1: CSS**
  - `.map-pin.is-season .map-pin-body`：保留 `scale(1.12)` 与 5 层金环/朱砂环 `box-shadow`，删除 `animation` 与 `::before` 波纹。
  - `.map-pin.is-selected .map-pin-body`：墨绿粗环 + `scale(1.06)` + `animation: map-pin-stamp 0.32s ease-out 1`（keyframes: scale 1.25→1，opacity 0.85→1）。
  - `.map-pin.is-just-visited .map-pin-body`：`animation: map-pin-stamp-visited 0.7s ease-out 1`（keyframes: 0% scale 1.5 + 金色 0 0 0 6px rgba(216,163,62,.9)；100% scale 1 + 金环透明）。
  - 现有 `@media (prefers-reduced-motion: reduce)` 块内确保 `.map-pin-body`、`::before`、`::after` `animation: none !important`。
- [ ] **Step 2: JS**
  - `ui.mapView` 增加 `justVisitedId: null`。
  - `mapPinHTML` 中若 `ui.mapView.justVisitedId === a.id` 则加 `is-just-visited`；在生成 HTML 后（或渲染完成处）清空为 `null`（保证只渲染一次）。
  - 记录到访（`state.visits.push(...)` 前）设置 `ui.mapView.justVisitedId = a.id`。
- [ ] **Step 3: e2e**
  - 重写 669：本月无 `animationName`、`::before` 无动画、5 层静态环仍在；reduced-motion 下同样无动画；恢复后无变化。
  - 选中探针：`.is-selected .map-pin-body` 的 `animationName` 为 `map-pin-stamp`，reduced-motion 下为 `none`。
  - 刚打卡：在权益地图记一次到访后，目标图钉含 `is-just-visited` 且 `animationName` 为 `map-pin-stamp-visited`；其他图钉不含；再次渲染后不残留。
- [ ] **Step 4: 运行全套并 Commit**
  - 同 Task 1 Step 4；commit `feat: 图钉动效改为选中落印与刚打卡一次性盖印`

### Task 3: 图例重做（6 行新口径）

**Files:**
- Modify: `assets/app.js`（`mapLegendHTML`）
- Modify: `assets/styles.css`（图例样例：`.map-legend-pin`、`.map-legend-ring`、`.map-legend-flag` 等）
- Test: `tests/e2e.mjs`（`legendOpen` 677–687、移动端 2940、3413）

**Interfaces:**
- Consumes: Task 1 的 `.map-pin--card|--discount|--free|--paid` 类与 `--pin-color`。
- Produces: `#map-legend` 仍 6 个 `.map-legend-row`。

- [ ] **Step 1: `mapLegendHTML` 6 行**
  1. 类型（颜色）：`年卡权益`（朱砂）/`补贴票`（金）/`免费开放地点`（青）/`付费参考地点`（靛），样例复用 `.map-legend-pin.map-pin--<type>`。
  2. 等级（大小 + 右上数字）：`5 > 4 > 3 > 2 > 1`，无等级不显示数字。
  3. 状态（圈内图标）：`· 未打卡` / `✓ 已打卡` / `× 已用尽（变淡）`。
  4. 本月：`金色双环 + 本月角标 = 本月推荐`。
  5. 区域（外环线型）：`双环 西安` / `单环 陕西其他` / `虚线环 省外`。
  6. 距家：`图钉下方数字 = 距家直线距离`（无家时 `设置家后显示距家直线距离`）。
- [ ] **Step 2: e2e**
  - `legendOpen`：`hasType` 改查 `map-pin--card/discount/free/paid`；`typeStyle` 取 `.map-legend-pin .map-pin-body` 样式；文案断言更新为新六行；`rows === 6`。
  - 移动端 2940/3413 同步。
- [ ] **Step 3: 运行全套并 Commit**
  - 同 Task 1 Step 4；commit `feat: 重做地图图例为六通道新口径`

### Task 4: 缓存版本、README、截图

**Files:**
- Modify: `sw.js`（`CACHE_NAME = 'guanzhong-roam-2027-v20'`）、`tests/dataset.test.js`（如断言版本号）、`README.md`
- Modify: `docs/screenshots/*.png`（地图相关截图重拍）

- [ ] **Step 1:** 升 `sw.js` 到 v20，同步 dataset 断言与 README 中 v19 字样。
- [ ] **Step 2:** README 更新图钉编码说明（六通道 + 无聚合 + 类型色为唯一颜色线索的取舍）。
- [ ] **Step 3:** 重拍地图相关截图并 `git restore` 无关截图。
- [ ] **Step 4:** 全套测试 + 提交 `chore: 缓存升至 v20 并同步图钉编码文档与截图`。
