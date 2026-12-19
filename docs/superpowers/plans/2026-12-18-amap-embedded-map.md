# 内嵌高德地图实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在「关中漫游册」中新增第 5 个「漫游地图」页，用高德 JS API 2.0 内嵌展示 84 项权益分布与已保存行程的站序示意，并在未配置、离线或加载失败时优雅回退。

**Architecture:** 继续使用零构建的原生 HTML/CSS/经典脚本架构。`assets/coords.js` 静态保存 84 个 GCJ-02 坐标；`assets/core.js` 增加纯函数（筛选、状态、URI、凭据归一化、坐标校验）；`assets/app.js` 新增 `#/map` 路由与地图控制器（懒加载 AMap、聚合标记、预览卡、行程编号与连线、原地同步、销毁清理）；凭据只来自本机 `assets/map-config.js` 或 `localStorage` 覆盖值，绝不进入备份。

**Tech Stack:** 原生 HTML / CSS / ES5 风格 JavaScript（IIFE）、高德 JS API 2.0（`AMap.Map`、`AMap.MarkerCluster`、`AMap.Marker`、`AMap.Polyline`）、Node 内置 `assert`、Playwright（仅测试）。

**Spec:** `docs/superpowers/specs/2026-12-18-amap-embedded-map-design.md`（含附录 A 的 84 项坐标表）

## Global Constraints

- 目录不是 git 仓库：不要初始化 git；每个任务以实际命令验证收尾，不提交 commit。
- 不引入构建工具、框架或运行时 npm 依赖；`assets/*.js` 保持经典脚本，可 `file://` 双击运行。
- 不把真实高德 Key / 安全密钥写入本计划、README、设计文档、测试断言、日志、截图说明或导出备份；本机真实凭据只写入 `assets/map-config.js`（实现阶段从当前会话的用户输入取得；若取不到则先用空字符串占位并报告真实冒烟未执行）。
- `assets/map-config.js` 始终存在；分享版把两个字符串替换为空字符串或自己的值，不删除文件；`sw.js` 保持 `cache.addAll`。
- 所有用户输入与数据字段（昵称、备注、行程名、搜索词、景点名、坐标 `name` 等）进入 HTML 前必须经 `Core.escapeHTML`；不得拼入未转义字符串。
- 不改变 84 项权益数据、统计口径、预约规则、备份 schema（`schemaVersion: 1`）；导出 JSON 不含地图凭据。
- 地图页是唯一联网面：未进入 `#/map` 前不插入 `webapi.amap.com` 脚本；不把高德脚本/瓦片加入 Service Worker 缓存。
- 不隐藏高德 Logo/版权；保留「底图与检索服务由高德地图提供 · 仅打开本页时联网」「示意连线，非实际导航路线」文案。
- 界面主色沿用现有 CSS 变量（松墨 `#102E29`、纸白 `#F4ECDC`、朱砂 `#B8432E`、琉璃黄 `#D8A33E`、石青 `#2E6B5D`）；新增样式写在 `assets/styles.css` 末尾并遵守现有响应式断点。
- 无障碍：原生按钮/输入/下拉、可见焦点、图标按钮带 `aria-label`、搜索回车选中第一条；`prefers-reduced-motion: reduce` 下相机跳转不做动画。

## Review Focus

- 凭据缺失/清空或 `localStorage` 被禁用：应用仍正常启动，地图页显示「未配置」或保存失败提示，不抛未捕获异常，也不影响其余四页。
- 高德脚本失败、超时、被拦截或加载后没有 `AMap.Map`：回退面板分类文案正确，失败脚本被移除，重试可重新加载；离开地图页后异步回调不得写入已卸载的 DOM。
- 恶意/特殊字符内容（行程名、景点名、搜索词）：在地图工具条、查看选项、行程下拉、站点按钮、预览卡中全部按文本转义，不执行脚本。
- 在地图页打开景点弹层并记入园/删记录：地图实例不重建、相机不重置、不重新 `setFitView`，但图钉状态、预览卡、计数与聚合立即同步；`visited` 包含已用尽，「已打卡」筛选包含「已用尽」。
- 反复切换模式/行程/筛选与离开地图：旧聚合、标记与折线全部移除，不残留覆盖物；行程无行程、仅 1 站、缺少坐标或原选中项被筛掉时都有合理状态。

---

## 文件结构与命名契约

| 文件 | 责任 |
| --- | --- |
| `assets/coords.js`（新） | IIFE：挂 `window.ROAM_COORDS`，并 `module.exports` 供 Node 测试；键为 id 字符串，值 `{ lng, lat, name, precision }`（`address` 可选）。 |
| `assets/map-config.js`（新） | 普通脚本：`window.ROAM_MAP_CONFIG = { key, securityJsCode }`；本机真实凭据，分享版为空字符串。 |
| `assets/core.js` | 追加 6 个纯函数（见 Task 1），不接触 DOM/SDK/localStorage。 |
| `assets/app.js` | 路由、地图页 DOM/生命周期、AMap 懒加载、覆盖物、筛选、预览卡、行程地图、地图设置、事件。 |
| `assets/styles.css` | 地图页沉浸式布局、工具条、浮层卡片、图钉/聚合/编号标记、回退/空状态、设置面板、5 页签与窄屏适配。 |
| `index.html` | `#i-map` 图标；书脊与底栏各加「地图」项；在 `app.js` 前引入 `map-config.js`、`coords.js`。 |
| `sw.js` | 预缓存加入两个新脚本；缓存名 `guanzhong-roam-2027-v2`。 |
| `tests/core.test.js` | 新增纯函数单测。 |
| `tests/dataset.test.js` | 坐标完整性/范围/锚点/精度 + `map-config.js` 结构校验。 |
| `tests/e2e.mjs` | 更新 5 页签断言；新增地图测试替身场景（不访问真实高德网络）。 |
| `README.md` / `docs/screenshots/` | 地图页、凭据安全、离线说明、测试结果与新截图。 |

**DOM / 事件契约（Task 3–5 共用）：**
- 路由：`ROUTE_NAMES = ['home','map','benefits','trips','me']`；`ROUTE_META.map = { label: '漫游地图', short: '地图', doc: '漫游地图' }`。
- 进入地图路由时 `document.body` 加 `is-map-route`；离开时移除并销毁地图。
- 地图页根：`.map-page[data-map-mode]`；工具条 `.map-toolbar`；切换按钮 `[data-action="map-mode"][data-mode="benefits|trips"]`；权益工具 `#map-benefit-tools`；行程工具 `#map-trip-tools`；舞台 `.map-stage`；底图容器 `#map-canvas[role="region"]`；浮层 `#map-loading`、`#map-fallback`、`#map-empty`、`#map-legend`、`#map-card[aria-live="polite"]`；计数 `#map-count`；筛选 `#map-city`、`[data-action="map-status"][data-status]`、`#map-search`；行程下拉 `#map-plan-select`。
- 图钉/标记：`.map-pin[data-attraction-id]`（修饰 `--unvisited/--visited/--exhausted`，选中加 `.is-selected`）、`.map-cluster`、`.map-stop-marker[data-attraction-id]`（选中加 `.is-selected`）。
- 动作：`map-mode`、`map-status`、`map-clear-filters`、`map-close-card`、`map-retry`、`map-focus-stop`、`map-clear-settings`、`go-map-settings`、`go-trips`、`go-plan`、`open-attraction`。
- 设置表单：`section#me-map-settings`、`form[data-form="map-settings"]#map-settings-form`、`#map-key`、`#map-secret`（`type="password"`）、`#map-settings-error`、状态文案 `#map-settings-status`（`data-source="override|file|none"`）。

---

### Task 1: 地图纯函数（`assets/core.js`）与单元测试

**Files:**
- Modify: `assets/core.js`
- Test: `tests/core.test.js`

**Interfaces:**
- Produces（挂到 `RoamCore` 导出对象）:
  - `mapStatusOf(attraction, visits) -> 'unvisited' | 'visited' | 'exhausted'`：`usage.exhausted` 优先；否则 `used > 0` 为 `'visited'`；空/非法入参返回 `'unvisited'`。
  - `selectMapAttractions(attractions, visits, filters) -> { items, total }`：`filters = { city, status, query }`。`city` 为空/`'全部'` 不过滤；`status` 为 `'all'|'unvisited'|'visited'`（`'visited'` 包含已用尽，非法值当 `'all'`）；`query` trim 后截到 20 字、小写、按空白分词（AND），匹配 `name + shortName + aliases.join(' ') + city + area`；`items` 保留原顺序；`total` 为输入 `attractions` 长度。
  - `buildAmapNavUrl(coord, name) -> string`：坐标非有限数或越界返回 `''`；否则返回 `https://uri.amap.com/navigation?to=<lng>,<lat>,<encodeURIComponent(name||'目的地')>&mode=car&policy=1&src=guanzhong-roam&coordinate=gaode&callnative=1`（lng/lat 原样数值、6 位小数数据无需再截）。
  - `normalizeMapCredentials(raw) -> { key, securityJsCode } | null`：仅接受普通对象内两个字符串；trim 后都非空且长度 ≤ 256 才有效；不修改入参。
  - `pickMapCredentials(override, fileConfig) -> object | null`：有效 override 优先，否则有效 fileConfig，否则 `null`。
  - `validateCoords(coords, attractions) -> { ok, missing, extra, invalid }`：`missing` 为缺失的景点 id 数字数组（升序）；`extra` 为多余坐标键字符串数组（升序）；`invalid` 为键字符串数组（坐标不是有限数或 lng∉[-180,180]/lat∉[-90,90]、`name` 非非空字符串、`precision` 不是 `'exact'|'approx'`）；`ok` 为三数组全空。

- [ ] **Step 1: 写失败单测**（追加到 `tests/core.test.js` 末尾 `console.log` 之前，复用现有 `test()`）
  - `地图状态：未打卡 / 已打卡 / 已用尽 / 补贴票`：id 3 无记录→`unvisited`；1 条记录→`exhausted`；id 4 一条记录→`visited`；id 2（补贴票）无记录→`unvisited`、一条记录→`visited`。
  - `地图筛选：城市 / 状态 / 搜索 / 组合 / 非法输入`：全量 `selectMapAttractions(attractions, [], {})` 为 84；`city:'商洛'` 为 7；给 id 3 一条记录后 `status:'visited'` 含 id 3、`status:'unvisited'` 不含；`query:'翠华'` 命中 id 4；`query:'商洛'` 命中商洛 7 项；`query:'  '` 回到 84；`city:'不存在'` 为 0 项且 `total` 仍为 84；`attractions:null` 返回 `{items:[],total:0}`。
  - `地图导航链接：编码与非法坐标`：`buildAmapNavUrl({lng:109.009545,lat:33.967491}, '翠华山景区')` 精确等于 `https://uri.amap.com/navigation?to=109.009545,33.967491,%E7%BF%A0%E5%8D%8E%E5%B1%B1%E6%99%AF%E5%8C%BA&mode=car&policy=1&src=guanzhong-roam&coordinate=gaode&callnative=1`；空名回退「目的地」；`{lng:NaN,lat:34}`、`{lng:200,lat:34}`、`null` 均返回 `''`。
  - `地图凭据：归一化、优先级、非法输入`：`normalizeMapCredentials({key:' k ',securityJsCode:' s '})` 为 `{key:'k',securityJsCode:'s'}` 且入参未被修改；缺一项 / 空串 / 非字符串 / 数组 → `null`；`pickMapCredentials(null,{key:'f',securityJsCode:'fs'})` 取文件值；有效 override 覆盖文件；无效 override 回退文件；两者都无效 `null`。
  - `坐标校验：完整 / 缺失 / 多余 / 非法`：用 1 个景点构造合法坐标 `{ '1': {lng:108.9,lat:34.2,name:'测试',precision:'exact'} }` 得 `ok:true`；缺 `'1'` → `missing:[1]`；多 `'2'` → `extra:['2']`；`precision:'near'` 或 `lat:'x'` → `invalid:['1']`。

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/core.test.js`
Expected: FAIL（`core.mapStatusOf is not a function` 或同类错误）。

- [ ] **Step 3: 在 `assets/core.js` 实现 6 个函数并从返回对象导出**
  - 放在导入导出一节之后；复用 `usageOf`、`escapeHTML` 不适用（不拼 HTML）；全部用 `var` 与 `function`，不依赖 ES6+ 语法。

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/core.test.js`
Expected: `core.test.js: PASS — 29 项测试全部通过`（原 24 + 新 5）。

---

### Task 2: 84 项坐标、地图配置与本机存储常量

**Files:**
- Create: `assets/coords.js`
- Create: `assets/map-config.js`
- Modify: `assets/sw.js`
- Test: `tests/dataset.test.js`

**Interfaces:**
- `assets/coords.js` 形态：
  ```js
  (function (root, coords) {
    if (typeof module !== 'undefined' && module.exports) module.exports = coords;
    if (root) root.ROAM_COORDS = coords;
  })(typeof window !== 'undefined' ? window : null, {
    "1": { lng: 108.946504, lat: 34.251891, name: "西安城墙", precision: "exact" },
    // …共 84 项，逐行照附录 A；id 8/75/78/79 为 "approx"
  });
  ```
- `assets/map-config.js` 形态：`window.ROAM_MAP_CONFIG = { key: '…', securityJsCode: '…' };`（真实凭据由实现阶段从用户会话填入；文件内注释提醒分享前替换为空字符串且不要删除文件）。
- `sw.js`：`CACHE_NAME = 'guanzhong-roam-2027-v2'`；`PRECACHE` 在 `assets/core.js` 后加入 `./assets/map-config.js`、`./assets/coords.js`（共 15 项，保持 `cache.addAll`）。

- [ ] **Step 1: 写失败数据集测试**（追加到 `tests/dataset.test.js` 末尾 `console.log` 之前）
  - 读取 `assets/coords.js`（`require`）与 `assets/core.js`：
    ```js
    const core = require(path.join(__dirname, '..', 'assets', 'core.js'));
    const coords = require(path.join(__dirname, '..', 'assets', 'coords.js'));
    const v = core.validateCoords(coords, attractions);
    assert.ok(v.ok, '坐标应完整合法：' + JSON.stringify(v));
    assert.strictEqual(Object.keys(coords).length, 84);
    Object.entries(coords).forEach(([id, c]) => {
      assert.ok(c.lng >= 105 && c.lng <= 113 && c.lat >= 31 && c.lat <= 37.5, `#${id} 坐标应在关中周边合理范围`);
    });
    assert.deepStrictEqual(Object.keys(coords).filter((id) => coords[id].precision === 'approx').sort(), ['75', '78', '79', '8'].sort());
    [
      ['4', 109.009545, 33.967491], ['19', 110.27058, 34.839492], ['41', 110.576013, 33.054533],
      ['51', 110.499444, 35.543389], ['78', 110.744152, 32.841052], ['79', 110.744152, 32.841052],
    ].forEach(([id, lng, lat]) => {
      assert.strictEqual(coords[id].lng, lng, `锚点 #${id} lng`);
      assert.strictEqual(coords[id].lat, lat, `锚点 #${id} lat`);
    });
    ```
  - `map-config.js` 结构校验（不打印内容）：用 `fs.readFileSync` + `vm.runInNewContext(code, { window: {} })`，断言 `typeof sandbox.window.ROAM_MAP_CONFIG.key === 'string'` 且 `typeof ...securityJsCode === 'string'`；不要断言非空（分享版允许空串）。
  - 断言 `sw.js` 文本含 `guanzhong-roam-2027-v2`、`./assets/map-config.js`、`./assets/coords.js`。

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/dataset.test.js`
Expected: FAIL（`Cannot find module '.../assets/coords.js'`）。

- [ ] **Step 3: 创建 `assets/coords.js`、`assets/map-config.js`，更新 `sw.js`**
  - 84 行严格照设计文档附录 A 的 id → 选用 POI / lng / lat / 精度 转录，每项 `name` 取附录 A「选用 POI」列；不包含 `address` 也可。
  - `map-config.js` 写入本机真实 Key 与安全密钥；若当前会话拿不到凭据，写空字符串并在最终报告注明真实冒烟未执行。
  - 更新 `sw.js` 缓存名与预缓存列表，不改 fetch 策略。

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/dataset.test.js`
Expected: PASS（原有 84 项/10 城/8 路线/免费 78 项断言 + 坐标与预缓存断言全部通过）。

---

### Task 3: 第 5 页导航、`#/map` 外壳、「我的行囊 → 地图设置」

**Files:**
- Modify: `index.html`
- Modify: `assets/app.js`
- Modify: `assets/styles.css`

**Interfaces:**
- `index.html`：SVG sprite 加 `#i-map`（折叠地图 + 折线，24 网格、无填充描边）；书脊 `.spine-nav` 与底栏 `.tabbar` 在 `home` 之后插入 `data-nav="map"` 项（文案分别「漫游地图」「地图」）；在 `assets/core.js` 后、`assets/app.js` 前加入 `<script src="assets/map-config.js"></script>` 与 `<script src="assets/coords.js"></script>`。
- `app.js` 新增常量：`MAP_STORAGE_KEY = 'guanzhong-roam-map-v1'`、`COORDS = window.ROAM_COORDS || {}`、`FILE_MAP_CONFIG = window.ROAM_MAP_CONFIG || null`；`ui.mapView = { mode:'benefits', city:'全部', status:'all', query:'', planId:null, selectedId:null }`。
- 凭据辅助函数：`readMapOverride()`（读 `localStorage[MAP_STORAGE_KEY]`，JSON 解析失败/异常返回 `null`）、`mapCredentialState()` 返回 `{ source:'override'|'file'|'none', creds }`（用 `Core.pickMapCredentials` 与 `Core.normalizeMapCredentials` 判断来源）、`saveMapOverride(creds)`（成功 true/异常 false）。
- `renderMe()`：在 `.me-top-grid` 后、漫游总账前插入「地图设置」`paper-panel` 区块，按契约实现状态行、密码表单（两个输入 `autocomplete="off"`，已有任一有效凭据时 placeholder 为「已保存，如需更换请重新填写两项」）、错误区（`p.form-error#map-settings-error role="alert" tabindex="-1"`）、保存按钮、存在 override 时的「清除本机填写」按钮与安全提示；`数据口径与版本` 增加「地图服务」一行，手册版本改为 `2027.2`。
- `handleSaveMapSettings(form)`：两项 trim 后交给 `Core.normalizeMapCredentials`；失败在当前 `#map-settings-error` 报「请同时填写 Key 与安全密钥（两项都不能为空）。」并聚焦；写入失败报「浏览器禁止本地存储，无法保存地图设置；可用 assets/map-config.js 配置。」；成功后 `render(); focusMain(); toast('地图设置已保存');`，输入框不保留明文。
- `clearMapSettings()`：`confirmAction` 二次确认，确认后 `removeItem(MAP_STORAGE_KEY)`、`render(); focusMain(); toast(...)`，恢复读取 `map-config.js`。
- 路由：`render()` 在 `map` 路由时先渲染 `renderMapPage()` 静态骨架（工具条、舞台、loading 提示、归因文案），并调用 `initMapPage()`（本任务可先只把状态置为 `missing/error` 由 Task 4 接替）；`applyRoute` 处理 `body.classList.toggle('is-map-route', name === 'map')`、离开 `map` 调 `teardownMapPage()`、支持 `opts.focus === 'map-settings'` 聚焦 `#map-key`。
- 本任务先实现地图页壳与设置；`initMapPage/teardownMapPage/syncMapPage` 可先定义最小空实现，Task 4/5 替换。

- [ ] **Step 1: 先写/更新失败的 e2e 断言**
  - 在 `tests/e2e.mjs` 桌面初始处补：书脊导航按钮顺序 `['home','map','benefits','trips','me']`、`#i-map` 存在；点击 `.spine-nav [data-nav="map"]` 后 hash `#/map`、标题 `漫游地图 · 关中漫游册`、`#main .map-page` 存在且 `document.body.classList.contains('is-map-route')`；`#main` 含「底图与检索服务由高德地图提供」。
  - 更新移动端既有断言：`.tab-item` 数量 5、文案 `['总览','地图','权益','行程','行囊']`、触控高度均 ≥ 44；并把「移动端四个页签…」改名「五个页签…」。
  - 在「我的行囊」场景补：`#me-map-settings` 存在、`#map-settings-status` 文本为「已配置 · 来自本机配置文件」（本机真实配置存在时；用 route 模拟空配置的场景放到 Task 4/6）或按 credential 来源断言 `data-source` 为 `file`；表单两项为空提交 → 错误出现；填入 `test-key`/`test-secret` 提交 → `localStorage['guanzhong-roam-map-v1']` 含两项、状态变 `override`、输入框为空、toast「地图设置已保存」；导出备份 JSON 不出现 `test-key`/`test-secret`；「清除本机填写」确认后状态回到 `file`。

- [ ] **Step 2: 运行 e2e 确认新增项失败**（本地服务需在 `http://127.0.0.1:4173/`；`tests/node_modules` junction 指向 `C:\Users\Administrator\.config\opencode\node_modules`）

Run: `C:\Users\Administrator\.config\opencode\tools\node\node.exe tests/e2e.mjs`
Expected: 新增断言 FAIL（缺少第 5 页/设置面板），原 174 项除“四个页签”外仍通过。

- [ ] **Step 3: 修改 `index.html`、`assets/app.js`、`assets/styles.css`**
  - CSS：`.tabbar { grid-template-columns: repeat(5, minmax(0, 1fr)); }`；`max-width: 400px` 下略缩 `.tab-item` 字号/间距避免换行；`.is-map-route` 下让 `.page-wrap` 高度锁定（`100vh` + `100dvh` 回退）、`.main` 去掉 `max-width/padding`、隐藏 `.site-foot`；手机端 `.is-map-route .main` 高度 = 视口减 `.mobile-top` 与 `.tabbar`（用 `flex:1`、`min-height:0` 与 `height: calc(100dvh - …)` 组合，并让 `.tabbar` 保持在最上层）。
  - 地图页骨架先占满内容区：`.map-page` 相对定位、`.map-stage` 绝对铺满、工具条/卡片/空态/回退层 `position:absolute`；`.map-card` 桌面左下、移动端贴底且在 `.tabbar` 之上、内部可滚动。
  - 设置面板沿用 `.paper-panel` 视觉，两列表单在 ≤720px 变单列，错误/提示样式复用 `.form-error`、`.field-help`。

- [ ] **Step 4: 运行 e2e 确认相关断言通过**

Run: 同上
Expected: 新增导航/设置断言 PASS；无横向溢出；`docs/screenshots/desktop-home.png`、`mobile-home.png` 等自动重拍后体现 5 页签。

---

### Task 4: 高德懒加载、权益地图、筛选、预览卡与原地同步

**Files:**
- Modify: `assets/app.js`
- Modify: `assets/styles.css`
- Modify: `tests/e2e.mjs`

**Interfaces:**
- 运行时 `mapCtl = { mounted:false, status:'idle'|'loading'|'ready'|'error', error:null, map:null, overlays:[], markers:[], token:0, resizeHandler:null, onlineHandler:null }`。
- `ensureAMap(creds) -> Promise<window.AMap>`：
  - 已有 `window.AMap && window.AMap.Map` → 立即 resolve。
  - 复用进行中的 `amapPromise`；先设 `window._AMapSecurityConfig = { securityJsCode: creds.securityJsCode }`，再动态插入 `<script src="https://webapi.amap.com/maps?v=2.0&key=<encodeURIComponent(key)>&plugin=AMap.MarkerCluster">`。
  - `onload`：有 `AMap.Map` resolve，否则 reject `{code:'auth'}`；`onerror`：reject `{code: navigator.onLine === false ? 'offline' : 'network'}`；12 秒超时 reject `{code: navigator.onLine === false ? 'offline' : 'timeout'}`；失败时移除脚本并清空 `amapPromise`，成功保留。
- `initMapPage()`：挂载 token 自增；无凭据 → `showMapError('missing')` 不联网；有凭据 → 状态 `loading`、显示 loading、禁用工具条控件，`ensureAMap(creds).then(...)` 后校验 token 与 `ui.currentRoute === 'map'`，`new AMap.Map(canvas, { zoom: 5, center: [108.9, 34.2], viewMode: '2D', resizeEnable: true })`，等 `map.on('complete', ready)`（另有 2 秒兜底 `ready`），`ready` 后状态 `ready`、隐藏 loading、调用 `syncMapPage({ fit: true })`。构造抛错或加载失败 → 分类错误 `offline/network/timeout/auth/render`，渲染回退面板。
- 回退面板 `renderMapFallback(code)`：
  - `missing`：标题「高德地图尚未配置」，说明「到「我的行囊 → 地图设置」填入 Web 端（JS API）Key 与安全密钥后，回到这里重试」，按钮「去地图设置」（`data-action="go-map-settings"`）、「先去权益清单」（`data-action="go-benefits"`）。
  - 其它：标题「地图暂时没有展开」，按 `offline/network/timeout/auth/render` 给不含凭据的原因（离线额外说明「离线时无法显示高德底图」），说明「不影响清单、打卡与行程；联网后重试即可」，按钮「重试加载」（`data-action="map-retry"`）、「去权益清单」、「去地图设置」。
- 覆盖物：`clearMapOverlays()` 对 `mapCtl.overlays` 逐个执行 `clearMarkers()`（如有）、`setMap(null)`（如有）、`map.remove(o)`（如有）并清空数组；`renderBenefitOverlays(items)` 先清覆盖物，构造 `points = [{lng, lat, attractionId}]`；若 `AMap.MarkerCluster` 存在，`new AMap.MarkerCluster(map, points, { gridSize: 56, renderMarker, renderClusterMarker })`，`renderMarker(ctx)` 用 `mapPinHTML(a, status)` 调 `ctx.marker.setContent`、`ctx.marker.setOffset(new AMap.Pixel(-14,-34))` 并绑定 `click -> selectMapAttraction(id, { pan: true })`；`renderClusterMarker(ctx)` 设置 `.map-cluster` 内容（含 `ctx.count`）与居中偏移；构造/渲染抛错则清理后降级为逐个 `new AMap.Marker({ position, content, offset, zIndex: 120, map })` 并加入 `mapCtl.markers`。降级/普通标记同样绑定 click。舞台事件委托监听 `.map-pin[data-attraction-id]` 点击作为 DOM 兜底。
- `fitMapView(mode, markers)`：权益模式 `map.setFitView(null, true, [60, 60, 60, 90], 11)`；行程模式 `map.setFitView(markers, true, [70, 70, 70, 120], 12)`；无点不调用。`focusMapAttraction(id)`：`map.setZoomAndCenter(Math.max(map.getZoom() || 9, 11), [lng, lat], reducedMotion)`（`reducedMotion` 时立即，否则动画）。
- `syncMapPage(opts = {})`：不重建地图、不改相机（`opts.fit !== true` 时绝不 fit）。更新：
  - 工具条：`data-map-mode`、模式按钮 `.is-active`/`aria-pressed`、`#map-benefit-tools`/`#map-trip-tools` 的 `hidden`；城市/状态/搜索控件的值与选中态；`#map-count` 文案「显示 N / 84 处权益」；`disabled` 状态仅在 `ready` 时为 false。
  - 未 ready：显示 loading 或 fallback，隐藏 legend/card/empty。
  - `benefits` 模式：`res = Core.selectMapAttractions(ATTRACTIONS, state.visits, ui.mapView)`；重建权益覆盖物；若 `selectedId` 不在 `res.items` 中则清空；`res.items.length === 0` 显示 `#map-empty`（「没有符合条件的权益」+ 清除筛选按钮）并隐藏 legend；否则隐藏 empty、显示 legend；`opts.fit` 且有结果则 `fitMapView('benefits')`；最后 `renderMapCard()` 并调用 `updateMapSelection()`（仅切换选中样式，不 pan）。
  - 选中高亮：`updateMapSelection()` 按当前 `selectedId` 切换 `.map-pin.is-selected`/`.map-stop-marker.is-selected` 并在标记存在时将其移入视野（仅 `selectMapAttraction` 触发时 pan，不在普通 sync 中 pan）。
- `selectMapAttraction(id, opts)`：仅接受当前可见的权益/当前行程站点；设置 `ui.mapView.selectedId`；`renderMapCard()`；`updateMapSelection()`；`opts.pan` 时 `focusMapAttraction(id)`。`closeMapCard()` 清空 selectedId，仅更新卡片与选中样式，不改相机/覆盖物。
- `renderMapCard()`：
  - 权益模式无选中 → 隐藏；有选中 → 纸面卡片：`shortName`、`city · area`（grade 非 `—` 才显示）` · category`、权益行（免费：`免费权益 · 限 N 次 · 还剩 M 次` 或 `已用尽`；补贴票：`补贴票 · 卡内 ¥X · 不限次`）、`门票参考价 ¥gatePrice`、`最高可省 ¥(gatePrice-cardPrice)`、状态标签（未打卡/已打卡/已用尽）、approx 时「位置为近似参考」。操作：`详情与打卡`（`data-action="open-attraction"`）、`用高德导航`（`<a target="_blank" rel="noopener noreferrer" href="<esc(Core.buildAmapNavUrl(coord, a.name))>">`）、关闭按钮（`data-action="map-close-card"`）。全部动态文本 `esc`。
  - 行程模式由 Task 5 扩展；本任务先保留最小实现占位。
- `render()` 在 `map` 路由：首次 `mapCtl.mounted` 为 false 时写入 `renderMapPage()` 并 `initMapPage()`；已挂载则只调 `syncMapPage({ fit: false })`（`handleLogVisit`、删除记录、`refresh` 等数据变化后保持地图与相机，更新图钉/卡片/计数）。`teardownMapPage()` 自增 token、清覆盖物、`map.destroy()`（try/catch）、移除 resize/online 监听与委托、重置字段。
- 事件：
  - click：`map-mode` 切换 `ui.mapView.mode`、清 `selectedId`、`syncMapPage({fit:true})`；`map-status` 设置 status 同上；`map-clear-filters` 重置 city/status/query、同步 DOM 输入、`syncMapPage({fit:true})`、聚焦搜索框；`map-retry` 记录当前 `ui.mapView`、`initMapPage()`；`go-map-settings` 关闭弹层并 `navigate('me', { focus:'map-settings' })`；点击地图空白处取消选中：地图创建后注册 `map.on('click', function () { closeMapCard(); })`，同时舞台事件委托在 `e.target === #map-canvas || e.target === .map-stage` 时调用 `closeMapCard()`（不拦截图钉/卡片/按钮点击）。
  - change：`[data-map-filter="city"]` 更新 city → 若选中项不再可见 sync 会清空 → `syncMapPage({fit:true})`；`[data-map-filter="status"]` 不在 change 用（按钮 click）。
  - input：`#map-search` 更新 query → `syncMapPage({fit:true})`。
  - keydown：焦点在 `#map-search` 且 `Enter` → 取当前 `Core.selectMapAttractions` 第一项，存在则 `selectMapAttraction(id, { pan:true })` 并阻止默认。
  - submit：`map-settings` → `handleSaveMapSettings`；input 事件在 `#map-settings-form` 内清除错误。
- `sw.js` 已在 Task 2 更新；本任务确认 `window.AMap` 加载为全局按需脚本，不缓存第三方资源。

- [ ] **Step 1: 在 `tests/e2e.mjs` 增加 AMap 测试替身与权益地图场景**
  - 定义 `mapStubScript`（`page.addInitScript` 注入）：实现 `window.AMap.Map`（记录 `maps`、提供 `on/emit/setFitView/setZoomAndCenter/getZoom/resize/destroy`，构造后 `setTimeout(()=>emit('complete'), 0)`）、`Marker`、`Pixel`、`MarkerCluster`（按点调用 `renderMarker({marker,data})`）、`Polyline`；提供 `window.__mapStub.clickMarker(id)`（找到含 `data-attraction-id="id"` 的 active marker 触发所有 `click` 回调）与 `activeCounts()`；所有 `setMap(null)`/`clearMarkers()`/`remove()` 更新 active 状态。**绝不**访问真实 `webapi.amap.com`。
  - 新建干净 context（1440×1000）注入 stub、打开 `BASE`，记录请求 URL，断言首页阶段 `amapRequests.length === 0`；点击书脊地图项 → 等待 `#map-canvas canvas`/`.map-pin` 对应 stub 就绪（`#map-loading` 隐藏、`#map-count` 为「显示 84 / 84 处权益」）→ 断言 `__mapStub.maps.length === 1`、活跃权益点 84、`setFitView` 已调用 1 次、`webapi.amap.com` 请求数为 0（stub 已就绪）。
  - 筛选：城市「商洛」→ 计数「显示 7 / 84 处权益」、活跃点 7、fitView 增加；状态「已打卡」在无记录时为 0 并出现 `#map-empty`；点「清除筛选」恢复 84；搜索「翠华」→ 1 项；回车 → 预览卡标题含「翠华山」、卡片按钮包含「详情与打卡」「用高德导航」，导航链接 `href` 以 `https://uri.amap.com/navigation?to=109.009545,33.967491,` 开头；搜索「不存在xyz」→ 空态 + 「清除筛选」；组合「西安 + 未打卡 + 搜索 `动物园`」→ 1 项（id 3）。
  - 标记与预览卡：`__mapStub.clickMarker(4)` → 卡片显示翠华山、免费权益、限 3 次、还剩 3 次、门票参考价、最高可省、状态「未打卡」；点击卡片「详情与打卡」→ `#sheet[open] #log-visit-form` 打开；提交一次入园（可加 XSS 备注）→ 关闭/停留均可：`__mapStub.maps.length` 仍为 1、`destroy` 未发生、卡片状态变「已打卡」、剩余 2 次、计数不变、`setFitView` 调用次数未增加（原地同步）。再删除该记录确认状态回未打卡。
  - XSS：注入含 `<img src=x onerror="window.__mapXss=1">` 的景点备注/行程名（后者在 Task 5 行程场景），确认 `window.__mapXss === undefined` 且卡片/选项以文本显示。
  - 回退场景（单独 context + `page.route('**/assets/map-config.js', ...)` 返回 `window.ROAM_MAP_CONFIG = null;`，并清空 `localStorage` 的地图键）：直接打开 `#/map` → 出现「高德地图尚未配置」，点击「去地图设置」到 `#/me` 且 `#map-key` 获得焦点。
  - 加载失败/重试场景（单独 context，先拦截 `https://webapi.amap.com/**` 为 `route.abort()`，不注入 stub，本机 `map-config.js` 有真实凭据）：打开 `#/map` → 回退「地图暂时没有展开」含「重试加载」且无 `pageerror`；随后 `page.evaluate` 注入 stub，点击「重试加载」→ 地图 ready、84 点、`maps.length === 1`；或先进入其他页再进入地图并断言离开时 `destroy` 调用。
  - 离线回退：`context.setOffline(true)` 后重试（stub 清除并断网）→ 文案含「离线」且提供「重试加载」；恢复在线后重试可恢复。若等待 12 秒超时太慢，则用 `page.route` abort 模拟网络失败并保留文案断言，不新增超时等待测试。

- [ ] **Step 2: 运行 e2e 确认新增权益地图断言失败**

Expected: 地图页仍在 loading 或缺少地图控制器，断言 FAIL。

- [ ] **Step 3: 实现 Task 4 的 `assets/app.js` 与 `assets/styles.css`**
  - 图钉/聚合/状态点使用内联 DOM + CSS，不引用外部图片；`mapPinHTML` 与 `mapClusterHTML` 只用 `esc` 处理文本。
  - 注意 `render()` 地图原地同步分支与 `teardownMapPage()` 的顺序：`applyRoute` 离开 `map` 时先销毁再切换路由；守卫用 `mapCtl.token` 防止异步 resolve 在卸载后写 DOM。
  - 样式包括 `.map-pin` 三种状态（朱砂/石青/松墨）、选中环、`.map-cluster`（松墨底、金边、白字计数）、loading 呼吸动画（reduce-motion 关闭）、`.map-card` 纸面卡片与按钮布局、legend、approx 小字、高德归因行不遮挡高德 Logo（放舞台底部右侧上移/左侧安全区）。

- [ ] **Step 4: 运行 e2e 与语法检查**

Run: `node --check assets/app.js`；再跑 `tests/e2e.mjs`。
Expected: 权益地图/同步/回退/设置断言 PASS；没有 `pageerror`/`console.error`（真实网络请求被拦截的失败场景按测试约定处理）。

---

### Task 5: 行程地图（编号标记、示意连线、行程卡、清理）

**Files:**
- Modify: `assets/app.js`
- Modify: `assets/styles.css`
- Modify: `tests/e2e.mjs`

**Interfaces:**
- `resolveMapPlan()`：按 `summarizePlans().all` 顺序（未来由近到远、已结束在后）；优先 `state.plans` 中存在的 `ui.mapView.planId`，否则 `ui.highlightPlan` 对应的行程，否则第一条；都无返回 `null`；解析结果回写 `ui.mapView.planId`（无则 `null`）。
- `renderTripOverlays(plan)`：先清覆盖物；遍历 `plan.stops` 保留原序号 `k = index + 1`，跳过无坐标景点；每个有坐标站点创建 `new AMap.Marker({ position, content: '<div class="map-stop-marker" data-attraction-id="'+id+'"><span>'+k+'</span></div>', offset: new AMap.Pixel(-16,-16), zIndex: 130, map })`，绑定 click → `selectMapAttraction(id, { pan: true })`，加入 `mapCtl.markers` 与 `mapCtl.overlays`；若有效站点 ≥ 2 创建 `new AMap.Polyline({ path, strokeColor:'#B8432E', strokeWeight:5, strokeOpacity:0.9, strokeStyle:'solid', showDir:true, zIndex:110, map })` 加入 `mapCtl.overlays`；单站不画线。
- `renderTripCard(plan, resolvedMarkers)`：`#map-card` 显示行程标题、`date · weekdayCN(date)`、`N 站`、示意说明「示意连线，非实际导航路线」、站点按钮列表（`data-action="map-focus-stop"` + `data-id`，选中态 `.is-active`/`aria-current="true"`）；无选中景点时这是行程总览卡（无关闭按钮）；选中站点时追加该景点预览（复用权益预览内容）及「第 k 站 · 行程名」和次要动作「去行程手帖」（`data-action="go-plan"`，`data-plan-id`），主操作仍为「详情与打卡」「用高德导航」，关闭按钮清空选中回到行程总览。
- `syncMapPage` 的 `trips` 分支：
  - `plan = resolveMapPlan()`；无行程 → 清覆盖物、清选中、隐藏 legend/card，显示 `#map-empty`：「还没有行程可以画在地图上」+ 按钮「去行程手帖新建」（`data-action="go-trips"`）；不调用 fit。
  - 有行程 → 重建行程覆盖物；若 `selectedId` 不在 `plan.stops` 则清空；隐藏 empty；隐藏 legend（权益图例不适用）；更新 `#map-plan-select` 选项（标题 + 日期 + 站数，`value=plan.id`，选中当前）；`opts.fit` 时 `fitMapView('trips', mapCtl.markers)`；渲染行程卡。
  - 切回权益模式时清除行程覆盖物/选中（`ui.mapView.selectedId = null`），恢复权益覆盖物与 legend。
- 发布入口：`#map-plan-select` change → 更新 `ui.mapView.planId`、清 `selectedId`、`syncMapPage({ fit:true })`；`map-focus-stop` click → `selectMapAttraction(id, { pan: true })`；行程空态按钮复用 `go-trips`。`applyRoute` 的 `opts.planId` 高亮逻辑保持，若从地图卡跳行程页则 `ui.highlightPlan` 生效滚动高亮。
- `teardownMapPage()` 必须清理任务 5 的标记、折线与卡片（统一走 `clearMapOverlays()`）。

- [ ] **Step 1: 在 `tests/e2e.mjs` 增加行程地图场景**（承接 Task 4 的 stub 或新建干净 stub context）
  - 无行程：切到「行程地图」模式 → `#map-empty` 文案含「还没有行程可以画在地图上」；点「去行程手帖新建」→ hash `#/trips`。
  - 用现有 API `RoamApp.openPlanEditor(null, { stops:[4,3], date: nextSat })` 保存一条两站行程（或通过 UI 新建），标题含 XSS 片段 `<b>地图</b>`；返回 `#/map` 切到行程地图 → `#map-plan-select` 含该行程；活跃 `.map-stop-marker` 数量 2，文本按站序 `1`、`2`；`__mapStub.polylines` 有 1 条 active 折线、`path` 长度 2；`setFitView` 用 marker 数组调用；行程卡显示标题文本化（无 `<b>` 元素）、日期、2 站、示意连线提示；`window.__mapXss` 仍未定义。
  - 点击站点按钮「2」或 `__mapStub.clickMarker(3)` → 卡片出现「第 2 站」、景点「西安秦岭野生动物园」、按钮「去行程手帖」；点击该按钮 → `#/trips` 且对应行程卡带 `.is-highlight`（`ui.highlightPlan` 生效）。
  - 再次进入 `#/map`，切到行程模式：选另一条已保存行程或新增单站行程 → 旧 markers/polyline 全部 active=false，新行程单站时 active `.map-stop-marker` 为 1 且 active 折线为 0。
  - 切回权益模式 → 行程点/折线 active 为 0、权益点恢复 84、legend 可见；离开地图去「权益」页 → `__mapStub.destroyed.length` 增加、`body.is-map-route` 为 false、旧 markers 均 inactive；再次返回地图 → `__mapStub.maps.length` 增加 1（新实例）且无重复覆盖物。
  - 删除地图选中行程后 `RoamApp.refresh()`（或返回地图）→ 不抛错，选中退到下一条或空态。

- [ ] **Step 2: 运行 e2e 确认行程地图断言失败**

Expected: 行程模式空态/编号/折线相关断言 FAIL。

- [ ] **Step 3: 实现任务 5 的 `assets/app.js` 与 `assets/styles.css`**
  - 行程卡与权益卡共用 `.map-card` 视觉；站点按钮可横向滚动或换行（窄屏不溢出）；编号标记 32×32 朱砂圆底浅色数字 + 1.5px 纸白描边，选中加金色外环；`showDir:true` 折线在真实高德底图上可见。
  - 不调用任何真实路径规划 API；不绘制非站序路线。

- [ ] **Step 4: 运行语法检查与 e2e**

Run: `node --check assets/app.js`；再跑 `tests/e2e.mjs`。
Expected: 行程地图全部新断言 PASS，原功能无回归。

---

### Task 6: 数据/离线收尾、文档、真实冒烟与全量回归

**Files:**
- Modify: `README.md`
- Modify: `docs/screenshots/`（由 e2e 与真实冒烟生成/更新）
- Clean: 临时验证脚本与 `tests/.tmp-e2e/`

- [ ] **Step 1: 更新 `README.md`**
  - 顶部功能行/「功能总览」：导航改为五个页面，新增「漫游地图」`#/map` 行；补地图页说明（权益地图：84 点聚合、城市/状态/搜索、预览卡、详情与打卡原地同步、高德导航链接；行程地图：站序编号、示意连线非实际路线、去行程手帖；无行程/无结果空态）。
  - 新增「地图、凭据与隐私」小节：高德 JS API 2.0；懒加载仅打开地图页联网；`assets/map-config.js` 与浏览器 `guanzhong-roam-map-v1` 覆盖；设置入口与清除；**分享/公开前把两串替换为空字符串或自己的 Key（不要删除文件，否则 SW 预缓存失败）并到高德控制台重置/限制 Key**；导出备份不含凭据；离线时地图页显示回退，其余四页离线可用；84 项坐标来自 2026-12-18 高德 `PlaceSearch` GCJ-02 检索，仅位置参考，id 8/75/78/79 为近似位置（电视塔下 VR、观光车售票处、龙韵村演出）。
  - 离线/PWA：预缓存 15 项、缓存名 `guanzhong-roam-2027-v2`，不缓存高德资源；`file://` 下地图可用性说明（本次已实测 JS API 在 `file://` 可加载，仍需联网）。
  - 测试章节：更新 `core.test.js` 项数（29）、e2e 总项数（以实际输出为准）、新增地图 e2e 场景说明；记录全量回归与真实冒烟结果；目录结构补 `coords.js`、`map-config.js`；版本 `2027.2`。
  - 手册口径补「地图服务」一行与地图凭据不导出说明；确认 README 中没有真实 Key/安全密钥。

- [ ] **Step 2: 清理临时产物**
  - 删除 `C:\Users\Administrator\.config\opencode\skills\webapp-testing\examples\` 下本次创建的 `amap-key-check.mjs`、`amap-batch-check.mjs`、`amap-query.mjs`、`amap-file-check.mjs`（如还存在）以及 `C:\Users\Administrator\AppData\Local\Temp\amap-*.json/.txt/.png`。
  - e2e 跑完后删除 `tests/.tmp-e2e/` 与 `tests/node_modules` junction（`cmd /c rmdir tests\node_modules`，不要删目标目录）。

- [ ] **Step 3: 全量自动化回归**

Run（系统 Node v14）:
- `node tests/core.test.js` → PASS 29 项
- `node tests/dataset.test.js` → PASS
- `node --check assets/app.js`、`node --check assets/core.js`、`node --check assets/coords.js`、`node --check assets/map-config.js`、`node --check sw.js`

Run（Playwright Node v26，先确保 `node server.js --port 4173` 正在运行、已建 `tests/node_modules` junction）:
- `C:\Users\Administrator\.config\opencode\tools\node\node.exe tests/e2e.mjs` → 全部 PASS，记录 `TOTAL N FAILED 0`；检查 `tests/.tmp-e2e/last-run.txt`；更新 README 的项数与验证记录。

- [ ] **Step 4: 真实高德联网冒烟**（仅本机，不写入自动化断言）
  - 用 `C:\Users\Administrator\.config\opencode\tools\node\node.exe` 运行临时 Playwright 脚本（放临时目录/示例目录，结束删除）：加载 `http://127.0.0.1:4173/#/map` 与 `file:///.../index.html#/map`，等待真实 `#map-loading` 隐藏；记录并断言 `#map-canvas canvas` 存在、`#map-count` 为「显示 84 / 84 处权益」、地图容器内有高德瓦片/标记（`#map-canvas .amap-marker` 或 AMap 内部 marker 节点数量 > 0）、可点选标记显示预览卡；再切行程地图（预置一条行程）确认编号标记与折线存在。脚本只打印布尔/数量，不打印 Key/安全密钥/页面请求 URL；失败时记录错误类型并修复。
  - 截图：真实地图桌面 `docs/screenshots/desktop-map.png`（1440×1000）与移动 `docs/screenshots/mobile-map.png`（390×844，含预览卡或行程卡）；若 e2e 用 stub 覆盖了同名截图，确保最终保留真实地图截图或另命名 `desktop-map-live.png`/`mobile-map-live.png` 并在 README 引用。
  - 实机/真实底图检查视觉：工具条不挡高德 Logo、图钉/聚合清晰、预览卡与页签不重叠、移动端无横向溢出与地图可拖拽。

- [ ] **Step 5: 最终核对**
  - `README.md`/设计/计划/测试输出/导出备份中均无真实凭据（用 grep 搜索 Key 片段与 `securityJsCode` 值确认只存在于 `assets/map-config.js` 与本机 `localStorage` 运行时）。
  - 手动走查：离线暖启动后进地图页显示回退而非整页失败；重新联网点重试恢复；设置里清除本机填写回到文件来源；分享版空 `map-config.js` 场景（可用 Playwright route 模拟）不崩溃。
  - 确认 `docs/screenshots/` 旧图更新为 5 页签且无过时四页签主截图。
