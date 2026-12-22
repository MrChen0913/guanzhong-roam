# 城市边界线与地点分类图标 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 去掉图钉区域外环，改为在地图上绘制 10 城行政边界线；图钉中心改用 15 类地点图标，状态移到右下角小角标，保留彩色圆形印章底与既有筛选、动效、离线能力。

**Architecture:** 用生成脚本把阿里云 DataV.GeoAtlas 的 10 城边界简化为本地 `assets/city-bounds.js`，运行时用 `AMap.Polygon` 绘制并按城市筛选高亮；类别图标作为 SVG symbol 加入 `index.html` 现有 sprite，由 `mapPinHTML()` 渲染进图钉；CSS 移除区域外环并新增图标/状态角标样式；e2e 替身新增 `Polygon` 并改写既有断言（总数保持 880）。

**Tech Stack:** 零构建静态 HTML/CSS/经典 JS、SVG `<symbol>`、高德 JS API 2.0 替身、Node 26 `node:test` 风格断言、Playwright e2e、Service Worker v21。

**Spec:** `docs/superpowers/specs/2026-12-22-city-bounds-category-icons-design.md`

## Global Constraints

- 零构建、纯静态、经典脚本；不新增框架/运行时依赖/启动时网络请求；地图页不加载 `AMap.DistrictSearch` 或 `plugin=AMap.`。
- 不读取/打印/暂存/提交 `assets/map-config.js` 内容；不触碰既有未跟踪 `docs/ai-upgrade-check-prompt.md`；只按明确路径 `git add`，禁止 `git add -A` / `git add -f`。
- 142 个图钉不聚合（不加载 `AMap.MarkerCluster`），仍为 92 年卡 + 8 补贴票 + 24 免费开放地点 + 18 付费参考地点。
- `localStorage['guanzhong-roam-v1']`、`schemaVersion: 1`、`catalogVersion: '2027.3'`、统计口径与称谓不变；界面不出现「季节/当季/春秋」。
- 图钉 `title` / `aria-label` 文案不变（短名 · 等级 · 类型 · 推荐游玩：… · 距家 …）；类型标签仍为 `补贴票` / `免费权益` / `免费开放地点` / `付费参考地点`。
- 动态文本进 HTML 前经 `esc()`；保留 DOM ID、`data-action`、`aria-*`、roving tabindex、方向键、Enter/Space 开卡、焦点回焦、`prefers-reduced-motion`、`:focus-visible`、`file://` 回退、高德 Logo/版权/审图号可见。
- `tests/e2e.mjs` 断言总数保持 **880**（只改既有断言/既有 evaluate，不增删 `check()` 调用）；`tests/core.test.js` 58 项保持通过；不新增字体子集/图标字体。
- Service Worker 升到 **v21**（`guanzhong-roam-2027-v21`），`PRECACHE` 15 项（新增 `./assets/city-bounds.js`）。
- 2026-12-22 用户已确认：**保留彩色圆形印章底**；范围与文案见 spec。

## Review Focus

1. `window.ROAM_CITY_BOUNDS` 缺失/格式异常或 `AMap.Polygon` 不可用时，地图仍能渲染 142 图钉且无报错（优雅跳过边界）——在既有 `jctx` 地图上下文检查中把 `ROAM_CITY_BOUNDS` 置空并断言 pins 142 / polygons 0。
2. 城市筛选切换时边界高亮与恢复（商洛高亮、其余弱化、清空恢复全默认），以及行程地图不误高亮——在 Task 3 的既有城市筛选 check 949/973 与行程地图既有 check 中断言。
3. 未知类别或新增地点不会缺图标：`mapPinIconKey` 有兜底且 142 个图钉图标计数精确（wall 1 / zoo 2 / ocean 1 / mountain 37 / historic 39 / ferris 6 / resort 7 / theater 7 / museum 20 / snow 2 / redflag 3 / street 10 / park 5 / book 1 / palette 1）——Task 2 的 `pinAudit` 全量计数断言。
4. 24–30px 小图钉在 visited / exhausted / 本月 / 有等级数字牌时，状态角标不遮挡类别图标、等级牌、本月纸签且不超出图钉盒——Task 2 扩展 `pinGeometry` 断言。
5. 离开地图、离线重试与重新进入地图后边界多边形不泄漏（activePolygons 归零 / 重建 18 环）——Task 3 扩展既有 teardown 与离线重试 check。

---

### Task 1: 生成并校验 10 城简化边界数据

**Files:**
- Create: `scripts/build-city-bounds.js`
- Create: `assets/city-bounds.js`（由脚本生成并提交）
- Test: `tests/dataset.test.js`（追加边界数据断言，不碰 v20 断言）

**Interfaces:**
- Produces: `window.ROAM_CITY_BOUNDS = { version: '2027.3', source: 'DataV.GeoAtlas', tolerance: 0.006, cities: { [city: string]: { adcode: string, rings: Array<Array<[number, number]>> } } }`；每个环为闭合 `[lng,lat]` 数组（首尾相同），共 10 城 18 环。
- Produces: `scripts/build-city-bounds.js` 可重复执行（Node 26 全局 `fetch`），无第三方依赖；输出固定排序（按 `CITIES` 顺序或固定数组）。

- [ ] **Step 1: 写失败的数据校验断言**

在 `tests/dataset.test.js`（SW 断言附近）追加：
- `assets/city-bounds.js` 存在；用 `vm.runInNewContext` 执行后 `sandbox.window.ROAM_CITY_BOUNDS` 存在；
- `cities` 键恰为 `['西安','铜川','咸阳','渭南','延安','汉中','安康','商洛','运城','十堰']`（顺序不限，集合相等）；adcode 分别为 `610100/610200/610400/610500/610600/610700/610900/611000/140800/420300`；
- 每个 `rings` 非空，环数合计 18（西安 3 / 铜川 1 / 咸阳 1 / 渭南 1 / 延安 1 / 汉中 2 / 安康 1 / 商洛 3 / 运城 1 / 十堰 4）；
- 每环为数组、长度 ≥ 4、每点为两个有限数字、首尾坐标相同；全部坐标 `lng ∈ [105, 113]`、`lat ∈ [31, 38]`。

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/dataset.test.js`
Expected: FAIL（缺少 `assets/city-bounds.js`）。

- [ ] **Step 3: 写生成脚本并生成文件**

`scripts/build-city-bounds.js`：
- 固定 10 城 `{ city, adcode }` 表；`fetch('https://geo.datav.aliyun.com/areas_v3/bound/' + adcode + '.json')`；
- 取 `features[0].geometry.coordinates`（MultiPolygon），每个多边形取外环 `poly[0]`；
- Douglas–Peucker 简化（垂直距离平方，容差 `0.006` 度）；保留首尾点；坐标 `Number(x.toFixed(4))`；首尾点确保相等；
- 写出 `assets/city-bounds.js`：文件头中文注释（来源 DataV.GeoAtlas 公开边界、简化容差约 550 m、仅作示意、GCJ-02 与高德底图一致、非官方行政区划图）+ `window.ROAM_CITY_BOUNDS = {...};`；数字紧凑输出，避免每行一个点。
Run: `node scripts/build-city-bounds.js`
Expected: 生成 `assets/city-bounds.js`（约 40–60 KB，10 城 18 环）。

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/dataset.test.js`
Expected: PASS（原有用例 + 新增边界校验）。

- [ ] **Step 5: Commit**

```bash
git add scripts/build-city-bounds.js assets/city-bounds.js tests/dataset.test.js
git commit -m "feat: 内置 10 城简化行政边界数据"
```

---

### Task 2: 图钉类别图标、状态角标与移除区域外环

**Files:**
- Modify: `index.html`（SVG sprite 新增 15 个 `i-cat-*` symbol）
- Modify: `assets/app.js`（`mapPinIconKey` / `mapPinIconHTML` / `mapPinHTML` / `mapLegendHTML` 状态样例）
- Modify: `assets/styles.css`（移除 `.map-pin-body::after` 区域环与 `.map-legend-region*`；新增 `.map-pin-cat*`、改写 `.map-pin-status`、状态样例样式）
- Test: `tests/e2e.mjs`（改写既有图钉/图例/几何/选中断言，check 总数不变）

**Interfaces:**
- Produces in `assets/app.js`:
  - `mapPinIconKey(a) -> 'wall'|'zoo'|'ocean'|'mountain'|'historic'|'ferris'|'resort'|'theater'|'museum'|'snow'|'redflag'|'street'|'park'|'book'|'palette'`
  - `mapPinIconHTML(key) -> '<svg class="map-pin-cat map-pin-cat--KEY" aria-hidden="true" focusable="false"><use href="#i-cat-KEY"></use></svg>'`
  - `mapPinHTML(a, status, season, distKm)` 输出：`.map-pin-body` 内为类别图标 +（visited/exhausted 时）`<span class="map-pin-status" aria-hidden="true">✓|×</span>`；不再输出 `.map-pin-dot`、`.map-pin--region-*`。
- Produces in `index.html`: symbols `i-cat-wall/zoo/ocean/mountain/historic/ferris/resort/theater/museum/snow/redflag/street/park/book/palette`，全部 `viewBox="0 0 24 24"` 线描路径。
- Produces CSS: `.map-pin-cat`（约 50% 宽高，白线 2.2 描边）、`.map-pin-status`（右下角纸色小圆牌：默认 10px / 5A·4A 14px / 3A 11px，`right:-4px; bottom:-4px`，已用尽字色朱砂）；未打卡无状态节点。
- Consumes: 无（不依赖 Task 1）。

- [ ] **Step 1: 更新 e2e 断言为失败状态**

`tests/e2e.mjs`（只改既有 evaluate / check）：
- `pinAudit`：去掉 `region` 解析，改为 `icon`（从 `map-pin-cat--([a-z]+)` 解析）、`hasCatSvg`、`regionClassCount`（含 `map-pin--region-` 的图钉数）、`iconCounts`（15 类计数）；`hasDot` 保留但应恒 false；新增样本 `wall: info(3)`、`zoo: info(5)`、`ocean: info(11)`；保留 `p5/p4/p3/p2/p2b/pa/pn/xian/shaanxi/outside/summer/ski/free201/paid301`。
- 改写 check 520-524：
  - 520：142 图钉、未打卡时 0 状态角标、0 圆点、142 个类别图标、无旧类型角标 / 状态旗标 / 距离标签；
  - 521：免费/付费参考图钉无等级牌的仍为 grade none，图标为 `museum`，title 口径不变；
  - 522：类型填充类计数不变；
  - 523：等级尺寸/偏移不变（保留）；
  - 524：图标分布精确等于 15 类计数（见 Review Focus 3），`wall.icon === 'wall'`、`zoo.icon === 'zoo'`、`ocean.icon === 'ocean'`、`regionClassCount === 0`、`p5.icon === 'historic'`、`p4.icon === 'mountain'`、`ski.icon === 'snow'`、`pn.icon === 'theater'`、`pa.icon === 'resort'`、`p2b.icon === 'ferris'`。
- `pinVisualAudit`：`probe()` 改为读取 `ringContent: getComputedStyle(body,'::after').content` 与 `catCount: pin.querySelectorAll('.map-pin-cat').length`；删除 ringStyle/ringShadow/ringTop/ringLeft 断言；check 589 改为四类主体仍为 solid 2px 且图钉无 `::after` 区域外环（`ringContent === 'none'`）；check 591 保留 season scale>1.05、≥4 层阴影、`本月` 纸签与无角标，去掉 ringTop 断言。
- check 646：去掉 `ringTop` 依赖；保留选中墨绿 3px 环、scale 1.06、`map-pin-stamp`、本月选中纸签与已用尽恢复断言；`selectedProbe` 额外断言图钉含 `.map-pin-cat`。
- `pinGeometry`：`probe()` 的 `inner` 改为类别图标 + 可选状态节点；删除 `.map-pin-dot` 查找；新增：
  - `catCentered` / `catContained`（类别图标中心与圆面中心偏差 ≤1px，四角在圆面半径内）；
  - `statusBadge`（`.map-pin-status` 矩形在 `.map-pin` 盒内，且位于圆面右下象限：中心 x > 圆面中心 x、y > 圆面中心 y）；
  - `statusCatOverlap`、`statusGradeOverlap`、`statusFlagOverlap`、`gradeFlagOverlap` 全部为 false；
  - 覆盖 5A / 4A / 3A / 2A / A / 24px：visited、exhausted、season(dot/visited/exhausted) 组合（保留既有 visit5a/exhausted5a/visitedSmall/season5a/seasonSmall 字段名并补齐）。
  - check 785 断言所有组合居中/不越界/无两两重叠，并保留原 pinW、statusText、flagText、gradeText、dot 为 false 等断言（改为无 dot）。
- 图例状态行：`mapLegendHTML()` 未打卡样例保持 `map-legend-flag--unvisited`（内部清空，不再有 `·`），已打卡 `✓`、已用尽 `×`；e2e 图例 check 745 的 `hasFlag`/`未打卡/已打卡/已用尽（变淡）` 文本断言保留；区域行暂不动（Task 3 改）。
- 运行 `node tests/e2e.mjs`（此时会因 `map-pin-dot`、region 类、图标缺失等 FAIL）。

- [ ] **Step 2: 添加 15 个 SVG symbol**

在 `index.html` sprite 末尾加 15 个 `<symbol id="i-cat-…" viewBox="0 0 24 24">`：城墙（垛口+门洞）、爪印、水波、山、古建塔、摩天轮、帐篷、面具、博物馆柱廊、雪花、旗帜、牌坊、树、书、调色盘；路径保持简洁粗线、24 格内、不依赖 fill。

- [ ] **Step 3: 实现 `mapPinIconKey` / `mapPinIconHTML` 与 `mapPinHTML`**

- 映射按 spec：名称含「城墙」→ wall；名称含「动物园」或 tags 含「动物」→ zoo；tags 含「海洋」→ ocean；其余按 category 表；未知兜底 `mountain`。
- `mapPinHTML` 删除 `Core.regionOf` 调用与 `map-pin--region-` 类；body 内输出 `mapPinIconHTML(iconKey)` + 状态角标（仅 visited/exhausted）；title/aria-label 表达式保持原样。
- `mapLegendHTML()` 状态行去掉未打卡 `·` 字符（保留 class）。

- [ ] **Step 4: 更新 CSS**

- 删除 `.map-pin-body::after` 全部规则（含 season 退环规则）、`.map-pin--region-*` 规则、`.map-pin-dot` 规则、`.map-legend-region*` 规则与移动媒体查询里相关死样式。
- 新增 `.map-pin-cat` 尺寸/描边/居中（`width:50%; height:50%; fill:none; stroke:#FFF7EA; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round; pointer-events:none;`）；保持 `.map-pin-body` flex 居中。
- 改写 `.map-pin-status`：`position:absolute; right:-4px; bottom:-4px; z-index:4; display:grid; place-items:center; box-sizing:border-box; width:10px; height:10px; font-family:var(--font-body); font-size:8px; font-weight:800; line-height:1; color:var(--pine); background:#FFF7EA; border:1px solid rgba(30,42,36,0.55); border-radius:50%; box-shadow:0 1px 2px rgba(7,22,19,0.3); pointer-events:none;`；`5A` 14px/10px、`4A`/`3A` 11–12px/9px，`--exhausted` 字色朱砂。删除旧的状态字号规则。
- `.map-legend-flag--unvisited` 改为浅淡纸色小圆牌无字；保留 visited/exhausted 样式。

- [ ] **Step 5: 跑 e2e 并修正几何/断言**

Run: `node tests/e2e.mjs`
Expected: **880 项检查，通过 880 项，失败 0**；若小图钉状态角标与图标/等级牌/纸签有重叠，微调 `.map-pin-status` 尺寸或偏移后重跑。

- [ ] **Step 6: Commit**

```bash
git add index.html assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat: 图钉改为地点分类图标与状态角标并移除区域外环"
```

---

### Task 3: 地图城市边界渲染、图例更新与缓存 v21

**Files:**
- Modify: `index.html`（在 `assets/coords.js` 后加载 `assets/city-bounds.js`）
- Modify: `assets/app.js`（`mapCtl.boundaries`、`renderCityBoundaries` / `applyCityBoundaryStyle` / `clearCityBoundaries` / `syncCityBoundaries`；`mapLegendHTML` 第 5 行；`syncMapPage`、`initMapPage`、`teardownMapPage` 接入）
- Modify: `assets/styles.css`（`.map-legend-boundary` 线条样例，删除旧区域图例样式）
- Modify: `sw.js`（v21，precache + `./assets/city-bounds.js`）
- Test: `tests/dataset.test.js`（v21 / 15 项 precache / 含 city-bounds）
- Test: `tests/e2e.mjs`（mapStub 新增 `Polygon`、activeCounts.polygons；改写既有地图/图例/筛选/转场断言，总数仍 880）

**Interfaces:**
- Consumes: Task 1 `window.ROAM_CITY_BOUNDS`；Task 2 图钉 DOM 与图例状态行。
- Produces in `assets/app.js`:
  - `mapCtl.boundaries: Array<{ city: string, adcode: string, polygon: object }>`；
  - `renderCityBoundaries() -> void`：按 `ROAM_CITY_BOUNDS.cities` 每环创建一个 `AMap.Polygon({ path: ring, strokeColor, strokeWeight, strokeOpacity, strokeStyle: 'solid', fillColor, fillOpacity, bubble: true, cursor: 'default', zIndex: 80, map: mapCtl.map })` 并 push；缺数据/缺 `AMap.Polygon` 时直接 return；
  - `applyCityBoundaryStyle() -> void`：普通 `#5E746B / 1.2 / 0.38 / fill #5E746B 0.03`；权益地图 `ui.mapView.mode === 'benefits' && ui.mapView.city !== '全部'` 且 city 匹配时高亮 `#1E2A24 / 2 / 0.72 / fill #2E6B5D 0.08`、其余 `#5E746B / 1 / 0.16 / fill #5E746B 0.015`；通过 `polygon.setOptions` 更新；
  - `clearCityBoundaries() -> void`：每个 polygon `setMap(null)`，清空数组；
  - `syncCityBoundaries() -> void`：无边界时先渲染，再应用样式。
- Produces in `tests/e2e.mjs` stub: `Polygon` 构造器（`opts`, `path`, `map`, `visible`, 样式字段, `setMap`, `setOptions`, `getPath`）、`stub.polygons/allPolygons/activePolygons`、`activeCounts().polygons`、`buildAMap()` 含 `Polygon`。
- Produces legend 第 5 行：`<div class="map-legend-row"><span class="map-legend-label">城市</span><span class="map-legend-item"><i class="map-legend-boundary" aria-hidden="true"></i>底图线条 = 城市边界（选城市时加深）</span></div>`。

- [ ] **Step 1: 更新测试为失败状态**

- `tests/dataset.test.js`：v20 → v21（断言含 `guanzhong-roam-2027-v21` 且不含 v20）、`PRECACHE` 15 项并含 `./assets/city-bounds.js`。
- `tests/e2e.mjs`：
  - `mapStubScript`：新增 Polygon 替身与 `activeCounts().polygons`；`buildAMap` 返回 `Polygon`；`Map.destroy` 行为不变（由 app 调用 `setMap(null)` 清理）。
  - mapInit check 433：evaluate 同时返回 `boundaries: activeCounts().polygons`、`boundaryCities`（去重 city 数）、`boundaryDefault`（全部 18 个 active 多边形的 `strokeColor === '#5E746B' && strokeWeight === 1.2 && strokeOpacity === 0.38 && fillOpacity === 0.03`），断言 `boundaries === 18 && boundaryCities === 10 && boundaryDefault`；保留 142 pins / 1 fitView。
  - 城市筛选 check 949（商洛）：evaluate 增加 activePolygons 样式，断言商洛多边形 `strokeColor '#1E2A24' && strokeWeight === 2 && strokeOpacity === 0.72`，其余城市 `strokeOpacity === 0.16`；保留 14 pins / fitView。
  - 清除筛选 check 973（城市恢复全部）：evaluate 增加 `boundaryDefault`（全部回到 `#5E746B / 1.2 / 0.38`）并断言。
  - 离开地图 check 1134：增加 `activeCounts().polygons === 0`。
  - 行程地图既有 check（任选一处有 `activeCounts()` 的行程检查，如 6573/6583）：断言 `polygons === 18` 且全部为默认样式（未误高亮）；保留 `polylines === 1` 等原断言。
  - 离线恢复 check（约 4643）：evaluate 增加 `activePolygons === 18`。
  - 既有 `jctx`（详情跳转地图独立上下文）首个地图就绪检查：先 `window.ROAM_CITY_BOUNDS = null` 再进地图（或通过已有 route 切换前删除），断言 142 pins 且 `activePolygons === 0` 且无 pageerror；随后如该上下文需边界可恢复（仅只读地图用途，确保其余断言不受影响）。
  - 图例 check 745：`legendOpen` evaluate 把 `hasXian/hasShaanxi/hasOutside` 改为 `hasBoundary: html.indexOf('map-legend-boundary') !== -1`、`hasOldRegion: /map-legend-region/.test(html)`、`boundaryStyle`（样例边框色/宽度）；check 745 改为 6 行、含 `城市` / `底图线条 = 城市边界（选城市时加深）`、`!hasOldRegion`、不含 `双环 · 西安` / `单环 · 陕西其他` / `虚线环 · 省外`，其余类型/等级/状态/本月/距家断言保留。
  - 全程不新增/删除 `check()`。
- Run `node tests/dataset.test.js` / `node tests/e2e.mjs` 确认失败。

- [ ] **Step 2: 实现地图边界绘制与样式**

- `assets/app.js`：`mapCtl` 增加 `boundaries: []`；实现上述四个函数；`syncMapPage` 在 `if (!ready) ... return;` 之后、模式分支之前调用 `syncCityBoundaries()`；`initMapPage` 重置 `mapCtl.boundaries = []`；`teardownMapPage` 调用 `clearCityBoundaries()`（在 `map.destroy()` 前）；`clearMapOverlays` 不触碰 boundaries。
- 边界不加入 `mapCtl.overlays` / `mapCtl.markers`；`fitMapView` 只传图钉/站点 markers。
- `mapLegendHTML()` 第 5 行替换为「城市」边界行。

- [ ] **Step 3: 接入脚本、样式与缓存**

- `index.html` 在 `assets/coords.js` 后加 `<script src="assets/city-bounds.js"></script>`。
- `assets/styles.css` 删除 `.map-legend-region*` 旧规则，新增 `.map-legend-boundary { display:inline-block; width:26px; height:0; border-top:2px solid #5E746B; vertical-align:middle; margin-right:6px; }`（窄屏适配如需保持可见）。
- `sw.js`：`CACHE_NAME = 'guanzhong-roam-2027-v21'`；`PRECACHE` 在 `./assets/coords.js` 后加 `./assets/city-bounds.js`，共 15 项。

- [ ] **Step 4: 跑测试并修正**

Run: `node tests/dataset.test.js && node tests/core.test.js && node tests/e2e.mjs`
Expected: 全部 PASS；e2e **880/880**。

- [ ] **Step 5: Commit**

```bash
git add index.html assets/app.js assets/styles.css sw.js tests/dataset.test.js tests/e2e.mjs
git commit -m "feat: 地图绘制 10 城边界线并更新图例与 v21 缓存"
```

---

### Task 4: 文档、真实高德冒烟与地图截图

**Files:**
- Modify: `README.md`
- Modify: `docs/screenshots/desktop-map.png` / `desktop-map-trips.png` / `mobile-map.png` / `mobile-map-card.png`

**Interfaces:**
- Consumes: 前三个任务完成后的最终页面与 `assets/city-bounds.js`。

- [ ] **Step 1: 更新 README**

- 新增「第六轮调整摘要（2026-12-23：城市边界线与地点分类图标）」：删除区域外环；15 类 SVG 图标映射（含城墙/动物园/海洋馆特例与兜底）；状态角标规则；10 城简化边界（DataV.GeoAtlas 来源、0.006° 容差、18 环、仅示意、离线静态、AMap.Polygon、筛选高亮/其余弱化、行程地图保持默认、不参与 fitView）；图例 6 行新口径；SW v21 / 15 项预缓存；e2e 仍 880 项；真实高德三端实测与截图重拍结果。
- 更新「漫游地图」功能表行、图例说明、图钉视觉条目、可访问性、离线资源与版本表、冒烟测试记录；历史轮次摘要不改。
- 说明边界数据生成脚本 `scripts/build-city-bounds.js` 与来源/免责声明。

- [ ] **Step 2: 语法与 Node 测试**

Run: `node --check assets/app.js`、`node --check sw.js`、`node --check scripts/build-city-bounds.js`、`node --check tests/e2e.mjs`、`node tests/dataset.test.js`、`node tests/core.test.js`
Expected: 全部通过。

- [ ] **Step 3: 真实高德冒烟 + 重拍 4 张地图截图**

- 重建 `tests/node_modules` junction（指向 `C:\Users\Administrator\.config\opencode\node_modules`），启动 `node server.js --port 4173`（后台）；不读取/输出 `assets/map-config.js` 内容。
- 用 Playwright 真实页面（1440×1000、390×844、320×640）验证：142 图钉、15 类图标计数与预期一致、无 `.map-pin-dot` / `.map-pin--region-*` / 区域 `::after` 环、18 个边界多边形且无 console/page 错误、0 横向溢出、高德 Logo 可见、恰 1 个 `tabindex="0"`；选择城市（如西安/商洛）时对应边界高亮，清空恢复。
- 重拍 `desktop-map.png`（搜索陕西历史博物馆 + 201 预览卡）、`desktop-map-trips.png`（行程地图 3 站）、`mobile-map.png`（390 全部 142 图钉）、`mobile-map-card.png`（搜索秦始皇帝陵 + 301 预览卡），复制到 `docs/screenshots/`；人工查看截图确认图标与边界线清晰、无遮挡。

- [ ] **Step 4: 最终 e2e 与截图清理**

Run: `node tests/e2e.mjs`
Expected: **880/880** 通过，0 失败；随后对 e2e 改写的非地图标准截图逐路径 `git restore`（只保留 4 张地图截图改动），确认 `git status --short` 仅剩 `README.md` 与 4 张地图截图、未跟踪 `docs/ai-upgrade-check-prompt.md`。

- [ ] **Step 5: Commit**

```bash
git add README.md docs/screenshots/desktop-map.png docs/screenshots/desktop-map-trips.png docs/screenshots/mobile-map.png docs/screenshots/mobile-map-card.png
git commit -m "docs: 记录城市边界线与分类图标并重拍地图截图"
```

---

## 完成前检查

- [ ] `node tests/dataset.test.js`、`node tests/core.test.js`（58 项）通过。
- [ ] `node --check` 全部修改 JS 文件通过。
- [ ] `node tests/e2e.mjs` 最终 **880/880** 通过。
- [ ] 真实高德 1440 / 390 / 320 冒烟通过并重拍 4 张地图截图。
- [ ] `git status --short` 仅剩未跟踪 `docs/ai-upgrade-check-prompt.md`（未触碰）。
- [ ] 停止 4173 本地服务、移除 `tests\node_modules` junction 与 `tests\.tmp-e2e`。
- [ ] 提交拆分清晰，只按明确路径提交；未提交 `assets/map-config.js`。
