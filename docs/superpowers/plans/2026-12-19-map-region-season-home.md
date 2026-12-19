# 地图分级分区图钉、推荐季节与家/我的位置实施计划

> **Spec:** `docs/superpowers/specs/2026-12-19-map-region-season-home-design.md`（含 §13 用户澄清 1–9，已确认）
> **Goal:** 漫游地图移除点聚合，按景区等级缩放图钉、按区域着色、按当季与剩余次数高亮，显示距家直线距离；支持浏览器定位「我的位置」与地图点选「家」；权益清单、详情弹层、地图预览卡三处展示「推荐游玩月份 + 当季推荐」。
> **Architecture:** 继续使用零构建的原生 HTML/CSS/经典脚本。数据在 `assets/data.js`（`bestMonths` / `bestSeason`）；纯函数与状态校验在 `assets/core.js`；地图渲染和交互在 `assets/app.js`；样式在 `assets/styles.css`。地图使用懒加载的高德 JS API 2.0（仅 `AMap.Map` / `AMap.Marker` / `AMap.Polyline`，不再加载或调用 `MarkerCluster`），失败/离线/未配置时回退手帖风格面板。
> **Tech Stack:** 原生 HTML / CSS / ES5 风格 JavaScript（IIFE）；高德 JS API 2.0；Node 内置 `assert` / `vm` / `http`；Playwright（`C:\Users\Administrator\AppData\Local\Temp\opencode` 外置依赖，经 `tests\node_modules` junction 运行）；无构建、无 npm 依赖、无 git。
> **User Decisions (2026-12-19):** ① 全年项（`四季皆宜`）也参与当季高亮，但控制在约 30 项以内（实测 27 项）；② 点选模式仍只用于「设置家」，「我的位置」仅由浏览器定位产生；点选模式下点景点图钉仍打开预览卡，只有点地图空白处才设家；③ 定位成功先 WGS-84 → GCJ-02 再保存；④ `pickbar` 提供「清除我的位置」并在已设位置时常驻；⑤ 本机 `localStorage` 位置字段损坏只丢弃位置并提示，不清空打卡与行程；导入备份含非法位置仍整份拒绝。

## Global Constraints

- 不初始化 git、不提交 commit、不安装依赖、不引入构建步骤；保持经典脚本与 `file://` 回退能力。
- 不读取、不打印 `assets/map-config.js` 内容，不把任何真实凭据写入 README、文档、测试、日志或截图说明；凭据自查只按文件名/命中层面确认。测试替身只用假值 `test-key` / `test-secret`。
- 所有用户输入与数据字段进入 HTML 前必须经 `Core.escapeHTML` / `esc()`；定位错误原因、坐标、距离、季节文案均不可信。
- 不改变既有 `limit` / `rule` / `gatePrice` / `cardPrice` 字段；只新增 `bestMonths` / `bestSeason`（数据）与 `home` / `myLocation`（状态）。
- `schemaVersion` 仍为 1；旧备份缺位置字段时归一为 `null`；`stateForStorage` 原样保存完整 `state`。
- 地图资源高德脚本不在 SW 预缓存内；保留高德 Logo 与版权；`sw.js` 缓存名升级为 `guanzhong-roam-2027-v5`。
- 实现顺序：数据 → 核心 + 单测 → 地图/交互/展示 + 样式 → 版本/文档 → e2e 与截图 → 真实高德冒烟与清理。
- 测试驱动：每个任务先补断言，再实现，再跑对应测试；最后跑全量 `node --check`、核心、数据与 e2e。

## Review Focus（实现与验收时重点核对）

1. `home` / `myLocation` 严格校验：缺省/`null` 归一；非对象、缺字段、字符串数字、`NaN`、越界整份导入失败；6 位小数取整；`sanitizeStoredLocations` 仅本机读取路径容错。
2. 定位回调用 token 守卫：取消、离页、重新定位后旧回调不写状态；定位失败不覆盖旧 `myLocation`；永不进入我的位置点选模式。
3. 点选模式点击分派：点图钉（`attachMarkerClick`）仍打开预览卡；地图空白 `click` 仅在 `pickMode === 'home'` 时设家并退出、不关闭/打开预览卡；非点选空白点击仍关闭预览卡；`fitView` 只用 `mapCtl.markers`。
4. 图钉结构、尺寸、偏移、zIndex、当季高亮、区域色、状态角标与「已用尽不高亮」在 100 个 marker 上均正确，且不出现任何聚合。
5. 320px / 390px 下工具条、pickbar、图例、预览卡、清单行、详情弹层均无横向溢出；桌面地图截图中新图钉/图例/地点标记清晰。
6. 备份与 README 明示「备份文件可能包含家的位置与我的位置」。

---

## Task 1：数据季节字段与数据测试

**Files:** `assets/data.js`、`tests/dataset.test.js`

**Interfaces:**
- `attractions[i].bestMonths: number[]`（升序去重非空 1–12 整数）；`attractions[i].bestSeason: string`（9 种规范值之一）。
- 月份→季节：`12/1/2 → 冬`、`3/4/5 → 春`、`6/7/8 → 夏`、`9/10/11 → 秋`；全 12 月为 `四季皆宜`。
- 已确认的逐项取值（按 id）：

| 文案 | 月份 | id 列表 |
| --- | --- | --- |
| 四季皆宜 | 1–12 | 10,11,12,13,14,15,16,20,25,26,32,40,41,53,57,59,60,69,70,73,74,76,78,79,80,91,93 |
| 春秋两季 | 4,5,9,10（id 3,21 为 3,4,5,9,10,11） | 1,3,5,6,8,17,19,21,27,28,29,30,31,33,34,35,37,38,42,45,46,48,51,52,56,58,61,66,67,68,71,75,82,83,86,87,88,92,94,95,97 |
| 夏季 | 6,7,8 | 2,7,9,36,49,50,55,63,84,89,98,100 |
| 夏秋两季 | 6,7,8,9（64 为 6–10；99 为 7–10） | 22,39,43,54,62,64,85,99 |
| 春夏秋三季 | 4–10（65 为 5–10） | 44,65,77,96 |
| 春季 | 3,4,5（90 为 4,5） | 23,81,90 |
| 冬季 | 12,1,2 | 24,47,72 |
| 秋季 | 9,10,11 | 18 |
| 冬春两季 | 12,1,2,3,4,5 | 4 |

分布：四季皆宜 27、春秋两季 41、夏季 12、夏秋两季 8、春夏秋三季 4、春季 3、冬季 3、秋季 1、冬春两季 1。

**Steps:**
1. 在 `tests/dataset.test.js` 增加断言：100 项均含 `bestMonths`（数组、非空、整数、1–12、严格升序）与 `bestSeason`（9 种之一）；由 `bestMonths` 推出的季节集合必须与 `bestSeason` 一致（`四季皆宜` 当且仅当 12 个月全覆盖；其余对应唯一季节集合）；分布计数锁定为上述值；关键项断言：10 全年/四季皆宜、24 & 72 冬季滑雪、47 冬季天鹅（含 12/1/2）、23 & 90 春季赏花、98 夏季荷苑、2 夏季漂流峡谷、18 秋季红叶、64 含秋的红叶森林、99 夏秋葡萄采摘。
2. 先用脚本或编辑仅向 `assets/data.js` 的 100 个权益对象注入 `bestMonths`/`bestSeason`（保持原有字段顺序与值不变，UTF-8/LF；推荐在两字段前保持清晰换行风格）；校验注入前后除新增字段外深层相等；运行 `node tests/dataset.test.js`。
3. `tests/dataset.test.js` 的 SW 缓存版本断言同步为 `guanzhong-roam-2027-v5`（本任务先改测试预期，Task 5 改 `sw.js` 后复跑）。

**Verify:** `node tests/dataset.test.js` 在 Task 5 前仅允许 SW 版本项失败，其余全绿；Task 5 后全绿。

---

## Task 2：核心纯函数与状态字段（含单测）

**Files:** `assets/core.js`、`tests/core.test.js`

**Interfaces（均为 `Core` 导出，纯函数）：**
```js
Core.emptyState(cardPrice) // 增加 home: null, myLocation: null
Core.normalizePlacePoint(raw) // 合法 → { lng, lat }（6 位小数）；否则 null
Core.wgs84ToGcj02(point) // 合法 → { lng, lat }（GCJ-02，6 位）；境外或非中国范围原样返回；非法 → null
Core.sanitizeStoredLocations(stateLike) // → { state, dropped }；仅位置字段容错，其余字段原样
Core.distanceKm(from, to) // Haversine R=6371；非法 → null
Core.formatDistance(km, compact) // '' 非法；<1km 米取整；<100km 1 位小数去 .0；≥100km 取整；compact 去空格
Core.SHAANXI_CITIES // 不含西安：['咸阳','渭南','商洛','铜川','安康','汉中','延安']
Core.regionOf(attraction) // 'xian' | 'shaanxi' | 'outside'；非法 → 'outside'
Core.gradeKey(attraction) // '5a'|'4a'|'3a'|'2a'|'a'|'none'
Core.monthOfISO(iso) // 1..12 | null
Core.monthsLabel(months) // 全年；连续区间合并含跨年 12–2 月；多段 '3–5、9–11 月'
Core.seasonStateOf(attraction, visits, todayISO) // { months, season, text, inSeason, remaining, hasRemaining, highlight }
```
- `serializeState(state, now, catalogVersion)`：输出 `state` 增加 `home`、`myLocation`（缺省为 `null`），其余不变。
- `normalizeState(input, attractions)`：`home` / `myLocation` 缺省或 `null` → `null`；非法对象/非数字/越界 → 失败并返回明确中文 `error`（如「家的位置格式无效」/「我的位置坐标无效」）；合法则经 `normalizePlacePoint` 取 6 位小数；严格检查 `home`/`myLocation` 字段，未知字段仍丢弃。
- `validateImport(raw, attractions, opts)`：复用严格校验，非法位置时整份拒绝。
- `migrateLegacyState(state, legacyIdMap)`：克隆保留合法的 `home`/`myLocation`（及既有未知字段策略不变）。

**测试（先写测试再实现）：**
- 导出存在性与 `emptyState` 含 `home/myLocation === null`；既有 32 项更新快照。
- `normalizePlacePoint` 合法/取整/缺字段/字符串/NaN/Infinity/越界/null/数组。
- `wgs84ToGcj02` 非法 → null；西安 (108.93977,34.341574) → 约 (108.944426,34.340018)，偏移在数百米量级且落在陕西范围；境外点（如巴黎）坐标不变；6 位小数。
- `sanitizeStoredLocations`：合法保留；`home` 非对象/越界只归 null 且其余 visits/plans 保留、`dropped=true`；`myLocation` 缺字段正常为 null 且 `dropped=false`；输入不修改原对象。
- `distanceKm` 同点 0；对称；西安→咸阳已知距离合理（约 20–30 km）；非法 → null。
- `formatDistance`：`0.85 → '850 m'/'850m'`、`1.2 → '1.2 km'/'1.2km'`、`12.0 → '12 km'`、`99.96 → '100 km'`、`128.4 → '128 km'`、非法 → `''`。
- `regionOf` 西安/7 个陕西城市/运城/十堰/非法；`gradeKey` 5A/4A/3A/2A/A/`—`/未知。
- `monthOfISO` 合法/非法；`monthsLabel` 全年、单段、多段、跨年 `[12,1,2] → '12–2 月'`、乱序/重复的稳健性。
- `seasonStateOf`：使用真实景点——12 月时 id 47（冬季，余次）`highlight=true`；12 月时 id 98（夏季）`highlight=false`；有剩余但非当季；当季但已用尽（靠 visits 填满 limit）`highlight=false` 且 `hasRemaining=false`；全年项 id 10 在任意合法月份 `inSeason=true`，用尽后 `highlight=false`；非法输入不抛异常并返回安全默认。
- 导出/导入往返含位置、缺省兼容旧备份、非法位置整份拒绝且现状不变、迁移保留位置。

**Verify:** `node tests/core.test.js` 全绿。

---

## Task 3：地图核心——移除聚合、图钉、地点标记、定位/设家交互与三处季节展示

**Files:** `assets/app.js`（必要时 `index.html` 图标 symbol、`assets/coords.js` 不动）

**Interfaces / 实现点：**
1. **移除聚合**：`ensureAMap` 脚本 URL 去掉 `&plugin=AMap.MarkerCluster`；删除 `mapClusterSize`、`mapClusterHTML`、`AMap.MarkerCluster` 分支；`addPlainBenefitMarker(a, st)` 或新 `renderBenefitOverlays(items)` 始终逐个创建 `AMap.Marker`。
2. **图钉 HTML**（`mapPinHTML(a, status, seasonInfo, distKm)`）：
   - 单根 `<button type="button" class="map-pin map-pin--grade-<5a|4a|3a|2a|a|none> map-pin--region-<xian|shaanxi|outside> ..." data-attraction-id="..." style="--pin-size:<44|36|30|26|24>px" title="...">`；
   - 内含 `.map-pin-body`（圆面）+ `.map-pin-grade`（`5A/4A/3A/2A/A/演`）；状态角标 `.map-pin-flag`：`visited` 且未用尽 → `✓`（`.map-pin--visited`）；`exhausted` → `×`（`.map-pin--exhausted`，用尽则不再显示 ✓）；`unvisited` 无角标；
   - 当季且剩余 → 加 `.is-season`；选中由 `updateMapSelection` 加 `.is-selected`；标签 `.map-pin-label` 可选保留短名（沿用旧行为）并用 `esc()`；距离标签 `.map-pin-dist` 仅当 `state.home` 与景点坐标均有效时输出 `formatDistance(km, true)`（`esc()`），例如 `12km`、`850m`；
   - `title` = `短名/名称 · 等级 · 推荐季节文案` + 有效距离时的 ` · 距家 X`，全部 `esc()`；`aria-label` 合理。SUBAGENTS 的 `esc()` 是所有动态文本唯一出口。
3. **尺寸、偏移、zIndex**：
   - `MAP_PIN_SIZES = { '5a':44, '4a':36, '3a':30, '2a':26, 'a':24, none:24 }`；
   - marker `offset = new AMap.Pixel(-size/2, -(size+6))`；
   - `zIndex`：当季高亮 132，否则已用尽 118，否则 120；选中/其余保持 `.is-selected` 样式；`extData.attractionId` 保留；`anchor:'bottom-center'` 不需要，偏移已定位。
4. **地点标记**：新增 `renderPlaceMarkers()`，在 `renderBenefitOverlays()` 与 `renderTripOverlays()` 末尾调用：`home` 有效 → `AMap.Marker` 内容 `.map-home-marker`（`<span class="map-home-seal">家</span><span class="map-home-tip"></span>`），坐标 `[lng,lat]`，offset 居中上方/底部锚点（如 `(-16,-34)` 或根据实际 CSS 尺寸），zIndex 140；`myLocation` 有效 → `.map-me-marker`（外圈光圈 + 蓝点 + 标签「我」），offset 使圆点中心落坐标（如 `(-10,-10)` 对应容器），zIndex 141；不绑景点点击、不放进 `mapCtl.markers`；`fitMapView('benefits')` 明确只传 `mapCtl.markers`，`fitView` 内同样只用 `mapCtl.markers`。地点标记追加到 `mapCtl.overlays`，清理仍走 `clearMapOverlays`。
5. **定位/设家状态与动作**：
   - `ui.mapView` 增加 `pickMode: null`、`locating: false`、`pickNotice: ''`；
   - `mapCtl` 增加 `locateToken: 0`（或独立模块变量）；
   - `renderMapPage` 工具条：在 `.map-mode-switch` 附近（权益/行程模式均可见）新增 `.map-place-tools`：按钮「我的位置」`data-action="map-locate"`、「设置家」`data-action="map-pick-home"`；`设置家` 在 `pickMode==='home'` 时加 `is-active` 与 `aria-pressed="true"`；新增 `.map-pickbar`（`hidden` 由 `syncMapPage` 控制）位于工具条内，内容由 `renderPickbar()` 生成：提示文字 `esc(pickNotice)` 或内置提示 + 操作按钮（`data-action`：`map-pick-cancel`、`map-locate-cancel`、`map-home-from-me`、`map-home-clear`、`map-me-clear`、`map-notice-dismiss`）；按钮 disabled 逻辑；
   - `mapPickbarState()` 纯渲染辅助（可在 app 内定义）决定 `hidden`/内容；`syncMapPage` 未 ready 时隐藏 legend/card/empty/pickbar 并禁用新按钮；ready 后刷新 pickbar，并在计数/渲染后刷新图例；
   - 动作：
     - `map-locate`：`locateMe()`——token++、取消 `pickMode`、`locating=true`、`pickNotice=''`、重绘 pickbar；`navigator.geolocation` 不可用 → 失败提示；可用 → `getCurrentPosition(ok, err, { enableHighAccuracy:true, timeout:10000, maximumAge:60000 })`；回调首行校验 token；成功：`p = normalizePlacePoint({lng: coords.longitude, lat: coords.latitude})`，`g = wgs84ToGcj02(p)`，仍有效则写入 `state.myLocation=g`、`saveState()`、`locating=false`、`pickNotice=''`、`syncMapPage({fit:false})`、`if (mapCtl.map) mapCtl.map.setZoomAndCenter(Math.max(getZoom(),10), [g.lng,g.lat])`、toast「已定位到当前位置」；失败或换算无效：`locating=false`、`pickNotice = reason + ' 未设置我的位置。'`（不覆盖旧值）、toast 同提示、`syncMapPage({fit:false})`；错误原因映射 `PERMISSION_DENIED` 权限被拒绝 / `POSITION_UNAVAILABLE` 暂时无法获取 / `TIMEOUT` 超时 / 其他；
     - `map-pick-home`：若 `locating` 则 token++ 并取消定位；若 `pickMode==='home'` 则退出（可清空 `pickNotice` 或保留提示清除）；否则 `pickMode='home'`、`pickNotice=''`；刷新工具条/pickbar，toast 或 pickbar 提示「点击地图空白处设置家的位置；点景点图钉仍可查看预览」；
     - `map-pick-cancel`：`pickMode=null`，刷新；
     - `map-locate-cancel`：token++、`locating=false`，刷新；
     - `map-home-from-me`：若 `state.myLocation` 有效 → `state.home = { lng, lat }` 副本（最好经 `normalizePlacePoint`），保存、`pickMode=null`、`pickNotice=''`、`syncMapPage({fit:false})`、toast「已用当前位置设为家」；
     - `map-home-clear`：`state.home=null`，保存、重绘、toast「已清除家的位置」；
     - `map-me-clear`：`state.myLocation=null`，保存、重绘、toast「已清除我的位置」；
     - `map-notice-dismiss`：`pickNotice=''`，刷新；
   - 地图 `click`（`bindMapInstance`）：若 `pickMode==='home'`：读取坐标 `readLngLat(ev.lnglat || ev)`（支持 `getLng()/getLat()` 或 `.lng/.lat`）；有效 → 写入 `state.home`（GCJ-02 不换算，经 `normalizePlacePoint`），保存、`pickMode=null`、`pickNotice=''`、`syncMapPage({fit:false})`，toast「已把家的位置设在地图上」；无效 → toast/pickNotice 提示重试。**不调用 `closeMapCard`**。否则保持 `closeMapCard()`。
   - `attachMarkerClick`：保持原有 `selectMapAttraction(a)` 行为，pickMode 下也照常打开预览卡；不因 pickMode 被拦截。
   - `Escape`（`keydown`）：在无弹层/确认框时，若 `ui.route === 'map'`（或地图打开）且（`pickMode` 或 `locating` 或 `pickNotice`）→ 优先取消：先提升 token 若 locating，再清 `pickMode`、`locating`、`pickNotice`，`syncMapPage({fit:false})`，阻止继续关闭其他层；否则走原有逻辑；
   - `teardownMapPage()`：`mapCtl.locateToken = (mapCtl.locateToken||0)+1`、`pickMode=null`、`locating=false`、`pickNotice=''`，其余清理不变；`applyRoute` 离开 map 已调用 teardown；
   - `loadInitialState()`：读取本机存储并 `JSON.parse` 后，先走 `Core.sanitizeStoredLocations` 再 `validateImport`（或等价安全顺序），`dropped===true` 时在 state 正常加载后显示提示（reuse `notice`/初始 toast 机制——检查现有 loadInitialState 的提示方式，确保用户可见，例如调用现有 `notice` 元素或 `toast` 且在渲染后执行；不破坏现有「数据损坏重置」逻辑；当其他字段也损坏时仍走原有失败重置路径）。导入备份仍用 `Core.validateImport` 严格拒绝。
6. **三处季节展示**：
   - 统一通过 `Core.seasonStateOf(a, state.visits, todayISO())`（app 现有今日日期函数；确保返回 `YYYY-MM-DD` 本地日期，与现有代码一致）获取 `season` 信息。
   - `mapPreviewInnerHTML(a, tripInfo)`：新增 `<p class="map-card-season ...">推荐游玩：<strong>esc(season.text)</strong>...</p>`（或结构化 span），highlight 时加 `.is-season` 与徽标 `<span class="season-flag">当季推荐 · 还有 N 次</span>`（N=remaining）；新增 `<p class="map-card-distance">距家约 ${esc(formatDistance(km,false))}（直线）</p>` 仅在 home 与坐标有效时；位置放在受益/规则/价格附近的合理顺序（推荐在规则/价格之前或之后，确保不破坏已有断言文本）。
   - 权益清单行（`renderBenefitResults` 内模板）：新增 `<span class="lr-season">推荐游玩：esc(season.text)</span>`（与 `.lr-rule` 同级）；highlight 时行加 `.is-season` 类并显示 `<span class="season-flag">当季推荐</span>`（可放标题旁或季节行内）；`lr-rule` 文案保持；已用尽不显示当季徽标与高亮。
   - 详情弹层（`renderDetailSheet`）：在 `.detail-facts` 增加第 4 个 fact「推荐游玩」（`.detail-fact`，含 `理由/季节` 结构，宽度适配 4 列或响应式；若 4 列在移动端过挤，CSS 用 2×2 / 响应式网格）；当季且有剩余时在推荐季节旁显示「当季推荐」徽标并高亮（`.is-season`）；已用尽不显示徽标；`detail-rule` 等保持原状。检查现有 `.detail-facts` 断言/结构并同步。
   - 图例（`mapLegendHTML` 或模板）：重排为多行紧凑结构：区域颜色（西安/陕西/省外 → `.legend-dot--xian/shaanxi/outside`）、等级大小（5A > 4A > 3A > 2A / A / —）、状态（✓ 已打卡、× 已用尽变淡、未打卡无角标）、金色光圈（当季可游且还有次数）、距家数字（`距家直线距离`；无家时隐藏该项或显示「设置家后显示」，二者取一，推荐无家时隐藏以免占位；如果隐藏，e2e 断言无家图例不含距离项，设家后出现）。`syncMapPage` 中图例 HTML 在设家变化后同步更新。注意当前 `.map-legend` 若由 `syncMapPage` 动态填充，更新其生成逻辑；若为静态模板，改 `renderMapPage` 并依赖刷新。
7. **测试辅助（不在 app 内）：** e2e 的 AMap stub 需支持 Map 事件携带 `lnglat`（`clickMapAt(lng, lat)` 触发 `click` 事件并带 `{lnglat:{getLng,getLat,lng,lat}}`）；`clickMarker(id)` 不触发地图 click；记录 `MarkerCluster` 构造调用为 0（若仍保留 stub 属性）。`setZoomAndCenter` 已记录 `zoomCenterCalls`。

**Verify（局部）：** `node --check assets/app.js`；e2e 在 Task 6 全量运行前至少通过手动/冒烟检查页面无报错（以最终 e2e 为准）。

---

## Task 4：样式——图钉、地点标记、pickbar、图例、季节徽标与响应式

**Files:** `assets/styles.css`（必要时 `index.html` 图标）

**实现点：**
- `:root` 新增 `--indigo: #3D5A99` 及柔和色（如 `--indigo-soft`），区域颜色变量由 `.map-pin--region-xian/shaanxi/outside` 设置 `--pin-color`：`#B8432E` / `#2E6B5D` / `#3D5A99`。
- 删除 `.map-cluster` 规则（约 L5710-5725）。
- 重写 `.map-pin` 系列（约 L5641-5708）：固定 `width: var(--pin-size, 28px)`、高度随内容；背景透明、无边框；`.map-pin-body` 为圆形主色底、`2.5px` 宣纸描边、柔和阴影，`width/height:100%`；`.map-pin-grade` 居中白色文字，`font-size` 随 `--pin-size`（5A 约 13–14px、4A 约 12px、3A 约 10.5px、2A 约 9.5px、A/演 约 9px），数字/字母紧凑加粗；`::after` 6px 底部三角尖尾同色；`.map-pin--grade-5a` 等设置 `--pin-size`，或 inline style 已给尺寸时类仍满足断言（建议同时类控制尺寸以便测试与 CSS 清晰；e2e 可断言 class；inline `--pin-size` 两者都有）。
- `.map-pin-flag`：右上角小圆角标（约 15px 圆），`visited` 用宣纸底 + 主色字「✓」或深底白字；`exhausted` 显示「×」。`.map-pin--exhausted` 整体 `opacity: .55; filter: saturate(.55)`（或对 body 应用），`.is-selected .map-pin-body`/`.map-pin.is-selected` 恢复 opacity/filter 清晰并金色外圈（`box-shadow: 0 0 0 2.5px var(--gold-soft)...` 或 outline）。
- `.map-pin.is-season .map-pin-body`：金色光环（外圈 `box-shadow: 0 0 0 3px var(--gold)` / 双层 ring），`animation: map-season-breathe 2.8s ease-in-out infinite`；`@media (prefers-reduced-motion: reduce)` 关闭动画仅留金环；与 `.is-selected` 同时存在要协调（金色更高亮/白环 + 阴影，不能互相覆盖掉可辨识性）。zIndex 由 marker 设置。
- `.map-pin-label` 位置按新尺寸调整（上方居中，`transform: translate(-50%, ...)`），不变更锚点；`.map-pin-dist` 绝对定位于尖尾下方（`top: 100%` 附近居中，`white-space: nowrap`，小字号 10px，宣纸底/描边/圆角，指针穿透），不能导致 marker 容器被裁剪（通常 marker 内容容器无 overflow hidden；若默认样式有需处理）。确保点击距离标签不拦截：`pointer-events: none`。
- 地点标记：`.map-home-marker`（鎏金/暖金方形印章约 26–28px，圆角或细边，内字「家」白色/深色，底部小三角用 `::after`；可加轻微阴影）；`.map-me-marker`（约 22px 外圈浅蓝半透明光圈 + 中心 10–12px 亮蓝 #2D7FF9 圆点白边，标签「我」位于上方或右侧小字）；两者 `pointer-events: none`（不绑点击，也不应挡住地图空白点击设家/关闭卡——**重要**：仅在 `pickMode==='home'` 时空白点击设家，如果地点标记接收点击会阻挡；设 `pointer-events:none` 让事件落到地图）。
- 工具条：`.map-place-tools`（inline-flex gap，类似 map-mode-switch 按钮风格）；`.map-place-btn` / 复用 `.map-tool-btn` 样式（检查现有按钮 class；使用一致的 `min-height:34px`、padding、边框、`is-active` 高亮 `aria-pressed`）；`.map-pickbar`（`flex-basis:100%`、顶部细虚线或宣纸深底、flex wrap、gap、padding、小字号；`[hidden]{display:none}`）；`.map-pickbar-note`、`.map-pickbar-actions`、`.pickbar-btn`；窄屏换行不溢出。
- 季节展示：`.lr-season` 样式（类似 `.lr-rule` 但色偏主字/青绿）；`.lr-item.is-season` 或 `.lr-item--season` 左侧金色条/顶部 gold 强调、淡金底；`.season-flag` 徽标（金色小胶囊，`font-size:10.5px`，padding，`white-space:nowrap`，可换行）；`.map-card-season`（预览卡内小字；`.is-season` 金色高亮/背景）；`.map-card-distance`（预览卡内小字，带定位图标或前缀）；详情 `.detail-facts` 兼容 4 项：桌面 4 列或 2 列（检查现有 3 列 `.detail-facts` 样式与 959px 响应式），详情「推荐游玩」fact 与徽标 `.detail-season-flag`/`.season-flag`；320px 无溢出（可用 2×2 网格）。
- 图例 `.map-legend`：重排为纵向多行紧凑面板（宽度自适应，`max-width: min(360px, calc(100% - 16px))`，窄屏与工具条/卡片不重叠；考虑当前 legend 定位位置并调整），每行 flex wrap；`.legend-dot` / `.legend-dot--xian/shaanxi/outside` 圆形色块 8–10px；图例中迷你图钉/等级符号；320/390px 无横向溢出；如图例遮挡工具条需在 959px 调整 bottom/left/right/top 或 z-index。
- 响应式：959px 下工具条行布局调整（`.map-place-tools` order 等 ensure not overflow；`.map-pickbar` 在 `display: contents` 下如何表现需注意：`.map-benefit-tools { display:contents }` 仅直接影响其子级；pickbar 若是 `.map-toolbar` 直接子级或放在 `.map-benefit-tools` 外，避免被 `display:contents` 影响。设计上把 `.map-place-tools` 与 `.map-pickbar` 放在 `.map-toolbar` 顶层，权益/行程视图共用，不放进 `.map-benefit-tools` / `.map-trip-tools` 免被隐藏；检查 `syncMapPage` 或 CSS 对 `.map-benefit-tools`/`.map-trip-tools` 的 `hidden` 控制。）；`@media (max-width: 400px)` 进一步缩小字号/间距；320px 无横向滚动（`document.documentElement.scrollWidth <= innerWidth`、工具条/图例/卡片 bounding box 在视口内）。

**Verify:** 人工/e2e 截图检查；Task 6 e2e 含 320/390 溢出断言。

---

## Task 5：Service Worker 缓存版本与 README

**Files:** `sw.js`、`README.md`、设计文档验证记录

**Steps:**
1. `sw.js`：`CACHE_NAME = 'guanzhong-roam-2027-v5'`（保持 PRECACHE 列表与策略不变，含 `./assets/map-config.js` 仅作文件名单，不读取内容）。
2. `README.md` 更新：
   - 功能总览：地图无聚合、100 个按 5A/4A/3A/2A/A/— 分级的图钉、区域配色（西安朱砂/陕西松青/省外靛蓝）、状态角标与用尽变淡、当季金环高亮、距家距离、家与我的位置；
   - 地图页说明：去掉「带点聚合的图钉」等旧描述，写清无 `MarkerCluster`、浏览器定位（WGS-84→GCJ-02，仅点击后触发、失败不兜底）、设置家（点选地图空白；点图钉仍看预览；用当前位置设为家；清除家/我的位置）、图例与季节展示三处位置；
   - 数据字段：`bestMonths` / `bestSeason` 说明；状态字段 `home` / `myLocation`（GCJ-02，6 位小数）；备份文件现在可能包含家的位置与我的位置，提醒分享备份注意隐私；本机位置损坏只忽略位置并提示，导入含非法位置整份拒绝；
   - 测试清单与数量（核心 32 + 新增、数据、e2e 总数）；
   - 隐私说明：不再宣称备份不含位置；地图凭据仍仅存在 `assets/map-config.js`/本机 `guanzhong-roam-map-v1`；缓存版本 v5 与更新后刷新提示。
3. 设计文档末尾补「验证记录（日期、测试结果、截图）」。

**Verify:** `node tests/dataset.test.js` 现在应全绿；检查 README 无凭据值。

---

## Task 6：端到端测试与截图更新

**Files:** `tests/e2e.mjs`、`docs/screenshots/*.png`

**Steps:**
1. 更新 AMap 测试替身（`mapStubScript()`）：
   - `MarkerCluster` 可保留替身构造器用于断言未调用，或移除并在 `installAMap` 中断言；`activeCounts()` 的 `clusters` 仍统计（要求 0）；`stub.clusterCalls` 计数。
   - `Map.on('click')` 等事件 emitter 支持 `stub.clickMapAt(lng, lat)`：emit `'click'` 带 `lnglat: { getLng: ()=>lng, getLat: ()=>lat, lng, lat }`；`clickMap()` 无参保持原行为（可测试无效坐标提示）。
   - `Marker` 需暴露 `getContent()/setContent`、offset/zIndex/extData；`setZoomAndCenter` 记录继续；`getZoom` 默认值记录（stub 是否支持 zoom 字段，检查现有 stub 实现，确保 `getZoom()` 返回数字，无则补 `zoom = 12` 或 `getZoom` 返回 `this._zoom || 12`；检查现有 e2e 是否已有调用）。
   - 若现有测试断言 `plugin=AMap.MarkerCluster` 或聚合行为，更新为新行为；所有旧 298 项检查在必要时只更新直接冲突的断言。
2. 更新地图初始化与图钉断言：
   - `ensureAMap` 脚本 URL 不含 `MarkerCluster`/`map-cluster`；`AMap.MarkerCluster` 调用 0 次；active benefitPins 100、clusters 0；`fitView('benefits')` 传入 markers 数 100（仍 1 次初始 fit）。
   - 图钉内容断言：抽 5A（id? 需选 5A 且有坐标的，如 id 4 或 2）→ class `map-pin--grade-5a` 与尺寸 44；4A → 36；3A → 30；2A（若数据有 2A 需查 id）→ 26；A → 24；`—`（4 项）→ `grade-none` 且圆面文字「演」；region：西安项 `region-xian`、陕西其他 `region-shaanxi`、省外 `region-outside`。
   - 状态：刚清空时 unvisited 无 `✓/×`；点击某景点预览卡记入园后原地图不重建、pin 内容更新为 `visited` 且含 `✓`；把某低 limit 项用尽（通过 state 或 UI 多次记入园）→ `exhausted` 含 `×`、无当季高亮、zIndex 118；普通 120；当季 132。
   - 当季高亮：以当前真实日期（e2e 运行日 2026-12-19，12 月）验证一个冬季且未用尽项（如 id 47 圣天湖 or 24 但注意 24 需剩余）带 `is-season` 且 zIndex 132，冬季但已用尽后 `is-season` 消失；夏季项 id 98 不带 `is-season`；全年项 id 10（如 limit 剩余）也带 `is-season`。注意当前日期跨天/跨月时 e2e 需在页面内固定日期（若 app 的 todayISO 可被 stub 或通过 `page.addInitScript` 固定 `Date`；检查现有 app `todayISO` 实现，优先使用 Playwright `page.clock` 或 init script 覆盖 Date 固定 2026-12-19，确保当季断言稳定。若现 e2e 未固定时钟，新增固定日期后核对既有预约提醒等日期相关断言）。
   - 无家时无 `.map-pin-dist`；地点标记初始不存在。
3. 新增独立上下文位置流程（新开 `browser.newContext()`，注入 mock geolocation；可用 `context.grantPermissions(['geolocation'])` 或将 `navigator.geolocation` 用 `addInitScript` 替换为可控替身；建议可控替身支持成功/失败/挂起回调，测试 token 守卫；必须同时测试「真实 API 不可用」场景；使用 `test-key/test-secret` 的 `map-config` stub 或既有测试初始化方式，勿读取真实凭据）：
   - 初始化空状态；打开 `#/map`；工具条按钮存在且未 disabled；点「我的位置」→ 成功回调 `{ longitude: 108.93977, latitude: 34.341574 }` → `state.myLocation` ≈ `{lng:108.944426,lat:34.340018}`（6 位小数），localStorage 持久化，出现 `.map-me-marker`，`zoomCenterCalls` 新增一次且 zoom ≥ 10，toast「已定位到当前位置」；「用当前位置设为家」在未设家时或点选时可用；点「设置家」→ pickMode 激活、pickbar 显示提示；点空白 `clickMapAt(109.0, 34.35)` → `state.home` 写入该坐标，`.map-home-marker` 出现，`.map-pin-dist` 出现且内容形如 `\d+(\.\d+)?(km|m)`，`.map-home-marker` 文案「家」；预览卡（点 pin 或 `select`）显示「距家约 …（直线）」与 `推荐游玩：`。
   - 刷新页面：`home`/`myLocation` 从存储恢复，两个标记与距离仍在。
   - 「用当前位置设为家」：先设 me 再点设置家用它 → `home` 等于 me 副本，toast「已用当前位置设为家」；位置标记与 0m/近距离合理显示（distance 0 → `0 m`? 检查 formatDistance 对 0 的处理：`<1km` 米取整 → `0 m`；预览卡「距家约 0 m（直线）」）。
   - pickbar「清除家」→ `state.home===null`、`.map-home-marker` 与 `.map-pin-dist` 消失、预览卡无距离行、toast「已清除家的位置」；「清除我的位置」→ `state.myLocation===null`、`.map-me-marker` 消失、toast「已清除我的位置」；此时空地点 pickbar 隐藏（除非提示）。
   - 定位失败：设置 me 成功后再触发失败（拒绝权限）→ 旧 `myLocation` 保留、`locating=false`、pickbar 出现失败原因提示与「关闭提示」、toast 提示、未进入 map-pick 点选；点击空白地图**不**设置 `myLocation`（验证无点选兜底）；
   - 定位中取消/离页 token 守卫：让 geolocation 替身挂起回调；点击「我的位置」→ 点「取消定位」或按 Escape → 再触发旧成功回调 → `state.myLocation` 未变、无 toast/未设标记；如可行再测离页（切到 `#/benefits` 后回调）不写入。
   - 点选模式图钉行为：在 `pickMode='home'` 时点景点图钉 → 预览卡打开、`state.home` 未变、pickMode 仍为 home（工具条仍激活/pickbar 可见）；再点空白地图设家成功并退出点选，预览卡不被关闭（若之前打开）；非点选模式点空白地图关闭预览卡。
   - 无坐标点击（`clickMap()` 无 lnglat）在 pickMode 下不设家并提示重试。
   - 键盘：pickMode/Escape、locating/Escape、pickNotice/Escape 优先取消，不误关其他层；teardown 后状态清空。
   - 存储容错：向 localStorage 写入含非法 `home`（如 `"bad"`）但 visits/plans 合法的状态，刷新后打卡/行程仍在、位置为 null、出现忽略位置提示；导入含非法位置的备份 JSON 被拒绝且当前状态不变；合法备份（含 home/myLocation）导入成功并渲染标记。用 `Core` 在页面上下文中生成合法序列化或手写合法状态；旧备份无位置字段导入成功为 null。
4. 季节展示断言（当前页面固定日期 2026-12-19）：
   - 清单行：全部 100 项含 `推荐游玩：`；id 47 等冬季/全年未用尽项有 `.lr-season` 文案、行 `.is-season` 与「当季推荐」；id 98 夏季项无「当季推荐」；把某当季项用尽后当季徽标消失。
   - 详情弹层：打开 id 47 或全年项（用搜索筛选便于点击）→ 详情含「推荐游玩」「x 月 · 冬/四季皆宜」与「当季推荐」徽标；id 98 无当季徽标；用尽后无徽标。
   - 地图预览卡：id 47（有剩余）→ `.map-card-season` 含 `推荐游玩：`、`.is-season` 与「当季推荐 · 还有 N 次」；id 98 → 有季节行无徽标；全年项（剩余）→ 徽标；用尽项（如将 id 47 次数耗尽后）→ 无当季徽标。
5. 320px / 390px 响应式：更新现有移动/320px 断言，覆盖工具条（含新地点按钮）、pickbar（点选模式显示时）、图例、预览卡（含季节/距离行）、清单行、详情弹层无横向溢出，body/HTML scrollWidth ≤ innerWidth；必要时截图更新。
6. 截图：e2e 截取并覆盖 `docs/screenshots/desktop-map.png`、`desktop-map-trips.png`、`mobile-map.png` 及清单/详情相关现有截图（按 e2e 实际截图路径；不要删除未涉及截图）；检查截图尺寸/内容（打开查看）。

**Verify:** 用 Node v26 运行 e2e：
```powershell
# 建立依赖 junction（如不存在）
cmd /c mklink /J "tests\node_modules" "C:\Users\Administrator\.config\opencode\node_modules"
# 后台启动服务
& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" server.js --port 4173
# 运行（另一个命令或后台）
& "C:\Users\Administrator\.config\opencode\tools\node\node.exe" tests/e2e.mjs
```
要求 `TOTAL N FAILED 0`（N ≥ 298 + 新增）。跑完停止服务、删 junction 与 `tests/.tmp-e2e`。

---

## Task 7：真实高德冒烟、截图与清理自查

**Steps:**
1. 确认联网可用后，用 Playwright 打开 `http://127.0.0.1:4173/#/map`（使用真实 `assets/map-config.js`，不读取/打印其内容；不把页面 console 中任何凭据输出到文件）；等待底图加载；确认 100 个独立 marker、无 console/page error；截图覆盖 `docs/screenshots/desktop-map.png`（及 `desktop-map-trips.png`、`mobile-map.png` 如 e2e 截图是 stub 场景需替换为真实底图版，沿用上一任务做法；检查截图是否为真实高德底图）。
   - 同时冒烟：清单/详情/地图预览卡季节展示、定位 stub 或真实许可下的家/我标记与距离（真实 geolocation 在无头环境可能失败，只做 UI 冒烟；不强制真实定位成功）。
2. 如果加载失败/离线：确认回退面板仍正常（e2e 已覆盖未配置/失败/离线），不把失败状态截图当作成功。
3. 停止服务，删除 `tests/node_modules` junction、`tests/.tmp-e2e` 与所有临时脚本（`%TEMP%\opencode` 中本任务创建的文件），确认 4173 端口空闲。
4. 凭据自查：仅按文件名/匹配层面确认高德凭据不出现在 `README.md`、`docs/`、`tests/`（除 `assets/map-config.js` 外）、临时文件/日志/output 中；不打印配置文件内容。
5. 最终全量命令与结果记录：
   - `node --check assets/core.js assets/app.js assets/data.js assets/coords.js sw.js server.js tests/e2e.mjs`（`node --check` 一次只接受一个文件，需逐个执行或循环；用系统 Node 或 Node v26 均可）
   - `node tests/core.test.js`
   - `node tests/dataset.test.js`
   - e2e 结果
   - 记录核心/数据/e2e 数量与通过状态到 README 与设计文档。
6. 最终检查 `git` 不存在/不初始化；未提交；无未清理临时文件。

---

## Task Dependency Summary

```
Task 1（数据）──┐
Task 2（核心）──┼─> Task 3（app）─> Task 4（CSS）─> Task 6（e2e + 截图）─> Task 7（真实冒烟 + 清理）
Task 5（SW/README，其中 SW 断言依赖 Task1）──┘（README 最终数字在 Task 6/7 后回填）
```

**预计测试增量：** core 32 → 约 45–50 项；dataset 约 60+ 断言/检查（现有结构扩展）；e2e 298 → 约 340+ 项（具体以运行结果为准）。
