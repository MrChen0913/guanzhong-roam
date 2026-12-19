# 关中漫游册 · 地图分级分区图钉、推荐季节与家/我的位置设计

日期：2026-12-19
状态：已由用户确认（方案：季节数据 + 无聚合分级/分区图钉 + 当季高亮 + 家与我的位置及距离，位置随本地状态与备份保存）
前置：`docs/superpowers/specs/2026-12-18-amap-embedded-map-design.md`、`docs/superpowers/specs/2026-12-18-card-catalog-2027-3-refresh-design.md`

## 1. 意图与目标

给「漫游地图」增加出行决策信息，让持卡人打开地图就能判断「现在适合去哪、离家多远、值不值得去」：

1. **家的位置**与**当前我的位置**可以设置、保存并在地图上标出。
2. 权益地图**不再聚合**：100 项权益各占一个独立图钉。
3. 图钉同时表达四类信息：
   - **景区等级** → 图钉大小（5A 最大，向下递减）；
   - **所在区域** → 图钉主色（西安 / 陕西其他 / 省外三色）；
   - **打卡状态** → 角标与明暗（✓ 已打卡、× 变淡已用尽，不占用主色）；
   - **当季可游且还有次数** → 金色光圈高亮。
4. 100 项权益各新增**推荐游玩月份与季节**（`bestMonths`、`bestSeason`），在地图预览卡、权益清单行、景点详情弹层同步展示；到推荐月份且还有剩余次数时高亮（地图图钉 + 预览卡 + 列表/详情徽标）。
5. 设置家后，每个图钉下方显示**距家直线公里数**，预览卡显示「距家约 X km（直线）」。
6. 更新图例解释视觉编码；位置、季节与高亮规则进入核心纯函数与自动化测试。

非目标：
- 不做真实路径规划 / 导航；高德导航链接仍跳到高德。
- 不新增后端、账号、上传位置或高德以外的地图服务。
- 不修改价格（`gatePrice` / `cardPrice`）、次数（`limit`）、使用规则（`rule`）、预约天数与 2027.3 目录编号。
- 不改变「本册不是官方应用」口径；所有数据以「畅游西安 / 陕西旅游年票」官方小程序为准。
- 不把地图凭据（Key / 安全密钥）写入任何新位置、状态、备份或测试输出。

## 2. 现状与关键发现

- `assets/data.js` 已有 `grade`（5A 4、4A 48、3A 23、2A 2、A 19、— 4）与 `city`，没有推荐季节字段。
- `assets/app.js` 的权益地图通过 `AMap.MarkerCluster` 聚合；图钉主色表达打卡状态（朱砂未打卡、石青已打卡、松墨已用尽）。无家/我的位置概念。
- 状态 `state` 经 `stateForStorage` / `Core.serializeState` / `Core.normalizeState` 持久化、导出与校验；当前字段为 `activationDate`、`nickname`、`cardPrice`、`visits`、`plans`。
- 清单行、地图预览卡、详情弹层已有统一的信息插入位置；搜索与筛选逻辑在 `assets/core.js`。
- 测试体系：`tests/dataset.test.js`（数据/坐标/配置/预缓存）、`tests/core.test.js`（纯函数与导入导出）、`tests/e2e.mjs`（Playwright + `window.AMap` 测试替身，不访问真实高德）。

## 3. 方案选择

| 主题 | 备选 | 结论 |
| --- | --- | --- |
| 我的位置 | A. 仅浏览器定位；B. 只填经纬度表单；**C. 浏览器定位为主，失败时自动进入地图点选，同时「设置家」可点地图选点或一键用我的位置设为家** | 选 C。A 在 `file://`、拒绝授权或旅行中设家时不可用；B 操作成本高。C 始终有可用的离线路径 |
| 家的位置与我的位置保存 | A. 仅存内存；B. 存单独 `localStorage` 键不进备份；**C. 作为可选字段进入 `state`（随备份导出/导入）** | 选 C（用户确认）。家庭位置属于个人配置，换设备应能随备份迁移；`schemaVersion` 仍为 1，旧备份缺字段按 `null` 兼容 |
| 季节数据 | A. 按类别自动套模板；**B. 每项填写 `bestMonths` 月份数组，并保存规范季节文案 `bestSeason`** | 选 B。类别过粗（同为自然山水有赏花、避暑、红叶、滑雪之分） |
| 图钉渲染 | A. 保留聚合、只改气泡；**B. 去掉 `AMap.MarkerCluster`，每项一个 `AMap.Marker`** | 选 B（用户明确要求）。在渲染函数内按等级/区域/状态/季节计算内容与偏移 |
| 视觉编码 | A. 颜色继续表示状态；**B. 颜色表示区域，大小表示等级，状态用角标与明暗，季节用金色光圈** | 选 B。颜色只有一组，按用户要求表达区域；状态仍有明确可辨的符号与图例 |

## 4. 数据契约

### 4.1 权益新增字段（100 项全部必填）

- `bestMonths`：升序、去重、非空的 1–12 整数数组。
- `bestSeason`：规范中文文案，取以下 9 种之一，并与 `bestMonths` 推出的季节集合一致：
  `四季皆宜`、`春季`、`夏季`、`秋季`、`冬季`、`春秋两季`、`春夏秋三季`、`夏秋两季`、`冬春两季`。
  - 季节归属：12/1/2 月为冬，3/4/5 月为春，6/7/8 月为夏，9/10/11 月为秋；全 12 个月为 `四季皆宜`。
- 取值原则（逐项人工核对，结合类别、标签与常识）：
  - 博物馆、室内演艺、城市观光、室内亲子/VR、四季可游的人文古建 → 全年（`1..12`，`四季皆宜`）或春秋；
  - 赏花（植物园、芍药谷、荷苑）→ 春 / 夏；避暑、瀑布、漂流、峡谷、亲水乐园 → 夏 / 夏秋；
  - 红叶、登高 → 春秋 / 夏秋；滑雪 → 冬季；冬季天鹅湿地（圣天湖）→ 冬季；葡萄采摘 → 夏秋。
  - 具体 100 项取值在实现时写入 `assets/data.js` 并由 `tests/dataset.test.js` 锁定分布与关键项。

### 4.2 状态新增可选字段

- `state.home`、`state.myLocation`：`null` 或缺省，或 `{ lng, lat }`。
- 坐标校验：`lng` / `lat` 为有限数字，`-180 ≤ lng ≤ 180`，`-90 ≤ lat ≤ 90`；保存时四舍五入到 6 位小数（GCJ-02，与高德底图一致）。
- `Core.emptyState()` 显式包含 `home: null`、`myLocation: null`。
- `Core.serializeState()` 导出这两个字段；`Core.validateImport()` / `normalizeState()`：
  - 缺省或 `null` → 归一为 `null`（兼容既有备份）；
  - 非法对象、非数字、越界或 `NaN` → 整份导入失败并给出明确原因，原状态保持不变；
  - 未知字段仍被丢弃；`migrateLegacyState` 原样保留这两个字段。
- 位置不做任何远端请求或上传；仅浏览器本地状态与用户主动导出的备份包含它们。备份说明与 README 明示「备份文件现在可能包含家的位置与我的位置」。
- `stateForStorage` 原样序列化 `state`，`home` / `myLocation` 自动进入 `guanzhong-roam-v1`；地图凭据仍在 `guanzhong-roam-map-v1`，互不混入。

## 5. 核心纯函数（`assets/core.js`）

新增导出（均无 DOM 依赖，可在 Node 测试）：

- `normalizePlacePoint(raw)`：合法返回 `{ lng, lat }`（6 位小数），否则返回 `null`。
- `wgs84ToGcj02(point)`：把浏览器定位得到的 WGS-84 坐标换算为高德 GCJ-02（6 位小数）；中国境外原样归一；非法输入返回 `null`。仅用于浏览器定位结果，地图点选坐标已是 GCJ-02，不再换算。
- `sanitizeStoredLocations(stateLike)`：本机 `localStorage` 读取时的位置容错入口，返回 `{ state, dropped }`：`home` / `myLocation` 非法或缺失时只把这些字段归为 `null` 并置 `dropped = true`，其余合法字段保留（供 `loadInitialState()` 追加提示）；导入备份与迁移仍走 `validateImport()` / `normalizeState()` 的严格校验。
- `distanceKm(from, to)`：两点球面直线距离（Haversine，地球半径 6371 km），非法输入返回 `null`；不做路线距离。
- `formatDistance(km, compact)`：人类可读距离；无效返回 `''`。规则：
  - `< 1 km` → 米（`850 m`，compact 为 `850m`）；
  - `< 100 km` → 保留 1 位小数并去掉 `.0`（`12.4 km` / `12 km`）；
  - `≥ 100 km` → 取整（`128 km`）。
  - `compact = true` 时去掉数字与单位间空格，供图钉下方小标签使用。
- `SHAANXI_CITIES`（不含西安的陕西城市名单）与 `regionOf(attraction)`：
  - `city === '西安'` → `'xian'`；
  - 陕西其他城市（咸阳、渭南、商洛、铜川、安康、汉中、延安）→ `'shaanxi'`；
  - 其余（运城、十堰等）→ `'outside'`；非对象返回 `'outside'`。
- `gradeKey(attraction)`：返回 `'5a'` / `'4a'` / `'3a'` / `'2a'` / `'a'` / `'none'`（`—` 与未知值归 `none`）。
- `monthOfISO(iso)`：返回 1–12 月；无效返回 `null`。
- `monthsLabel(months)`：把月份数组压成便于阅读的区间；全 12 个月返回 `全年`；跨年连续段（含 12 与 1）合并，例如 `[12,1,2]` → `12–2 月`、`[3,4,5]` → `3–5 月`、`[3,4,5,9,10,11]` → `3–5、9–11 月`。
- `seasonStateOf(attraction, visits, todayISO)`：返回 `{ months, season, text, inSeason, remaining, hasRemaining, highlight }`。
  - `text = monthsLabel + ' · ' + bestSeason`（如 `3–5 月 · 春季`、`全年 · 四季皆宜`）；
  - `inSeason = bestMonths.indexOf(monthOfISO(todayISO)) !== -1`；
  - `hasRemaining = usageOf(attraction, visits).remaining > 0`；
  - `highlight = inSeason && hasRemaining`（已用尽时即使当季也不高亮）。
- `usageOf`、`mapStatusOf`、`mapStatusOf` / `selectMapAttractions` 原有语义不变；`mapStatusOf` 仍只返回 `unvisited / visited / exhausted`。

## 6. 地图图钉规范（无聚合）

### 6.1 标记尺寸与偏移

| 等级 | class | 圆面直径 | 说明 |
| --- | --- | ---: | --- |
| 5A | `map-pin--grade-5a` | 44 px | 最大 |
| 4A | `map-pin--grade-4a` | 36 px | |
| 3A | `map-pin--grade-3a` | 30 px | |
| 2A | `map-pin--grade-2a` | 26 px | |
| A | `map-pin--grade-a` | 24 px | |
| — / 未知 | `map-pin--grade-none` | 24 px | 圆面显示 `演`（当前 4 项均为演艺演出） |

- 图钉结构：`.map-pin`（宽 = 直径，高 = 直径 + 6px 尖尾）→ `.map-pin-body`（圆形主色底、2.5px 宣纸描边）→ `.map-pin-grade`（等级文字）；下方 6px 三角尖尾；`AMap.Marker` 偏移 = `(-size / 2, -(size + 6))`，使尖尾端点落在坐标上。
- 圆面内含等级文字（5A/4A/3A/2A/A/演），大小随圆面同比缩放。
- 悬浮/选中的名称标签（`.map-pin-label`）位于图钉上方，不改变锚点；`title` 同时给出「短名 · 等级 · 距家 X」文本（经 `esc()`）。

### 6.2 颜色与状态

- 主色由区域决定（CSS 变量）：
  - 西安：朱砂 `#B8432E`；
  - 陕西其他：松青 `#2E6B5D`；
  - 省外：靛蓝 `#3D5A99`（新增 token）。
- 打卡状态不再改变主色：
  - 未打卡：无角标，正常不透明；
  - 已打卡（用了一部分但未用尽）：右上角小圆角标 `✓`，保持主色；
  - 已用尽：右上角角标 `×`，整体降低不透明度并轻微去饱和（仍可辨认区域色），选中时恢复清晰。
- 选中：沿用金色外圈（`.is-selected`），`updateMapSelection()` 逻辑不变。
- 当季高亮（`.is-season`，仅 `highlight === true` 时输出）：
  - `.map-pin-body` 外圈金色光环 + 轻柔呼吸动画；`prefers-reduced-motion: reduce` 时只保留静态金环；
  - 图钉 `zIndex` 提高（当季 132 > 普通 120 > 已用尽 118），避免被普通点遮住；
  - 图钉内容始终经过 `mapPinHTML` 的 `esc()`。

### 6.3 距家距离

- 仅当 `state.home` 有效且景点坐标有效时计算 `distanceKm(home, coord)`。
- 图钉下方（尖尾之下）显示 `.map-pin-dist` 小标签，如 `12km`、`850m`（`formatDistance(km, true)`），居中于图钉，不参与锚点计算（允许溢出 marker 容器）。
- 未设置家时完全不渲染该标签，不占位。
- 预览卡（含行程预览）显示 `<p class="map-card-distance">距家约 12 km（直线）</p>`（格式 `formatDistance(km, false)`）；未设置家或坐标无效时不显示。
- 行程地图的编号标记不显示距离标签；但行程内选中站点的预览卡同样显示距家距离；家/我的位置标记在权益地图与行程地图都渲染。

### 6.4 家与我的位置标记

- 家：`.map-home-marker`（鎏金方形印章风格，文字「家」，下方小三角锚点），`zIndex 140`，坐标取 `state.home`。
- 我的位置：`.map-me-marker`（亮蓝圆点 + 浅蓝光圈 + 小标签「我」），`zIndex 141`，坐标取 `state.myLocation`。
- 两者均由 `renderPlaceMarkers()` 在 `renderBenefitOverlays()` / `renderTripOverlays()` 末尾追加到 `mapCtl.overlays`，**不**放进 `mapCtl.markers`；`fitMapView('benefits')` 明确只传 `mapCtl.markers`，避免家/我的位置把初始视野拉偏。
- 地点标记不绑定景点点击逻辑；点击仍走地图空白点击（非点选模式时关闭预览卡）。

### 6.5 移除聚合

- `ensureAMap()` 的脚本 URL 去掉 `&plugin=AMap.MarkerCluster`；代码中不再引用 `AMap.MarkerCluster`、`mapClusterSize`、`mapClusterHTML` 与 `.map-cluster` 样式。
- `renderBenefitOverlays(items)`：逐个有效坐标调用 `addPlainBenefitMarker(a, status)`，偏移按图钉尺寸动态计算，`extData.attractionId` 保留，点击仍打开预览卡。
- 筛选 / 搜索 / 清空仍通过 `Core.selectMapAttractions` 过滤后重建普通标记，并 `fitView` 到可见标记。

## 7. 位置交互流程

### 7.1 工具条入口

- 地图工具条新增地点按钮组（权益/行程模式均可见，就绪后可点）：
  - `我的位置`（`data-action="map-locate"`）
  - `设置家`（`data-action="map-pick-home"`；已设置家时视觉可标注已设置，选中态 `is-active` / `aria-pressed`）
- 工具条内新增 `.map-pickbar`（`flex-basis: 100%`，默认 `hidden`），在定位中或点选模式显示当前提示与操作按钮。

### 7.2 我的位置（仅浏览器定位，无地图点选兜底）

1. 定位来源只有 `navigator.geolocation.getCurrentPosition`；不进入地图点选模式，`pickMode` 仅取 `null | 'home'`。仅用户点击「我的位置」后触发，不自动请求权限。
2. 点击「我的位置」：先取消家点选、递增定位 token、清除旧提示；若 `navigator.geolocation` 或 `getCurrentPosition` 不可用，则提示「当前浏览器不支持定位，未设置我的位置。」（toast + pickbar 提示），不修改既有 `state.myLocation`。
3. 可用时显示「正在获取当前位置…」（`locating = true`），调用 `getCurrentPosition(onOk, onErr, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 })`，按钮禁用。
4. 成功：`{ longitude, latitude }` 先经 `Core.normalizePlacePoint({ lng, lat })`，再经 `Core.wgs84ToGcj02()` 换算为 GCJ-02 并归一为 6 位小数；写入 `state.myLocation`，`saveState()`；清除定位中状态，`syncMapPage({ fit: false })` 重绘地点标记，并把地图视野平移到当前位置（`setZoomAndCenter(max(当前缩放, 10), [lng, lat])`），toast「已定位到当前位置」。WGS-84 原始值不落盘。
5. 失败（拒绝权限 / 不可用 / 超时 / 无安全上下文）：`locating = false`，**不覆盖**既有 `state.myLocation`，不进入任何点选模式；toast 与 pickbar 提示具体原因 +「未设置我的位置。」。
6. 回调带 token 守卫：取消、离开地图页或重新定位后，旧定位回调不写状态、不重绘、不弹 toast。
7. 地图上点选永远不会设置「我的位置」，只服务「设置家」。

### 7.3 设置家

1. 点击「设置家」：`pickMode` 在 `null` 与 `'home'` 间切换；进入时若正在定位则递增 token 取消定位，并提示「点击地图空白处设置家的位置；点景点图钉仍可查看预览」。
2. 点选模式下点击地图空白处（地图 `click` 事件）：读取并校验坐标 → 写入 `state.home`（GCJ-02，不再换算），保存、重绘（图钉距离标签与预览卡立即更新）、退出点选，toast「已把家的位置设在地图上」；不打开/不关闭预览卡。
3. 点选模式下点击景点图钉或行程编号标记：按正常逻辑打开该景点预览卡，**不设置位置、不退出点选**（用户确认：图钉仍打开预览卡）。
4. pickbar 提供「用当前位置设为家」：仅当 `state.myLocation` 存在时可点，把 `state.home` 设为 `state.myLocation` 的副本，保存、重绘、退出家点选，toast「已用当前位置设为家」。
5. 已有 `state.home` 时 pickbar 提供「清除家」：`state.home = null`，保存、重绘，toast「已清除家的位置」。
6. 已有 `state.myLocation` 时 pickbar 提供「清除我的位置」：`state.myLocation = null`，保存、重绘，toast「已清除我的位置」；不影响 `state.home`。
7. 点选模式下图钉打开预览卡后的地图空白点击仍只设置家并退出点选，不关闭已打开的卡；非点选模式空白点击保持原逻辑（关闭预览卡）。

### 7.4 其他交互细节

- `ui.mapView` 新增 `pickMode`（`null | 'home'`）、`locating`（布尔）、`pickNotice`（提示文案）；离开地图页 `teardownMapPage()` 时递增定位 token 并清空三者。
- `.map-pickbar` 在以下任一情况显示（否则 `hidden`）：`pickMode === 'home'`、`locating === true`、`pickNotice` 非空、已有 `state.home` 或 `state.myLocation`。内容依次为当前提示（经 `esc()`）、操作按钮：
  - 家点选中：「取消点选」「用当前位置设为家」（有我的位置时）；
  - 定位中：「取消定位」；
  - 已有家：「清除家」；
  - 已有我的位置：「清除我的位置」「用当前位置设为家」；
  - `pickNotice` 非空且未在点选/定位：「关闭提示」。
  家点选中重复提供「清除家」也可接受，但同一按钮不重复出现。
- `Escape`：无弹层/确认框且处于地点点选或定位中时，先取消点选/定位（定位则递增 token）并清空提示，不关闭/不触发其他层；已有 `pickNotice` 时也先清除提示。
- 工具条在未就绪（未配置/加载失败/离线）时，地点按钮「我的位置」「设置家」与现有控件一样禁用；pickbar 隐藏（`syncMapPage` 的未就绪分支）。
- 点选提示文案与 toast 全部视为不可信文本渲染（`esc()` / `textContent`）。

## 8. 推荐季节的展示与高亮

- **地图预览卡**（`mapPreviewInnerHTML`，权益地图与行程预览共用）：
  - 新增 `.map-card-season` 行：`推荐游玩：3–5 月 · 春季`；`highlight` 为真时加 `.is-season` 并显示徽标「当季推荐 · 还有 N 次」（N 为剩余次数）；不满足时只显示推荐季文案；
  - `map-card-distance` 行按第 6.3 节显示距家距离；
  - 使用规则、价格、近似坐标提示、按钮保持原有顺序与文案，新增行不破坏窄屏换行。
- **权益清单行**：每行展示 `推荐游玩：…`；当季且有剩余次数时行内出现「当季推荐」徽标并加高亮样式（`.lr-season` / `.is-season`），CSS 顶部边框或左侧色条用金色区分；不影响现有次数点、规则、筛选与搜索。
- **景点详情弹层**：基础信息中加入「推荐游玩」与「当季推荐」徽标/高亮（与清单同一核心函数与文案），已用尽时不显示「当季推荐」。
- **图例**（`.map-legend`）重排为紧凑多行，说明：
  1. 区域颜色：● 西安 ● 陕西 ● 省外；
  2. 图钉大小：5A > 4A > 3A > 2A / A / —；
  3. 状态：✓ 已打卡、变淡 × 已用尽、未打卡无角标；
  4. 金色光圈：当季可游且还有次数；
  5. 图钉下方数字：距家直线距离（仅设置家后显示；无家时该项隐藏或标注「设置家后显示」）。
- 图例在 320px / 390px 窄屏不横向溢出，不遮挡工具条与归因行。

## 9. 关键文件与影响面

- `assets/data.js`：100 项新增 `bestMonths`、`bestSeason`（仅新增字段，其他字段不动）；保持 LF 与 UTF-8，文件头注释说明。
- `assets/core.js`：新增地点/区域/等级/季节/距离纯函数；`emptyState`、`serializeState`、`normalizeState` 支持 `home`/`myLocation`。
- `assets/app.js`：
  - 移除聚合与 `MarkerCluster` 插件；
  - 重写 `mapPinHTML` / `addPlainBenefitMarker` / `renderBenefitOverlays`，新增图钉度量、地点标记、图例；
  - 工具条与 pickbar、定位/点选/清除动作、地图点击分派、Escape 取消、teardown 清理；
  - `mapPreviewInnerHTML`、清单行、详情弹层新增季节/距离展示；
  - 现有 `mapStatusOf`、筛选、原地同步（记入园/删除后不重建地图）保持不变。
- `assets/styles.css`：新 token、图钉尺寸/区域色/状态角标/当季高亮/距离标签、地点标记、pickbar、图例、季节徽标与清单/详情高亮；移除 `.map-cluster`；响应式适配 320/390/1440。
- `sw.js`：`CACHE_NAME` 升级为 `guanzhong-roam-2027-v5`（避免旧 CSS/JS 缓存）。
- `index.html`：仅按需补充缺失的 SVG 图标 symbol（如家/定位/清除），不改 CDN 与脚本顺序。
- `tests/dataset.test.js`：`bestMonths` / `bestSeason` 完整性、规范值、与月份一致、分布与关键项；SW v5。
- `tests/core.test.js`：新增纯函数与状态字段校验测试，更新数量。
- `tests/e2e.mjs`：新增独立上下文的图钉/地点/季节流程测试；更新 fitView 断言与测试替身；保留原有回归断言并全部通过。
- `README.md`：更新地图、数据字段、备份含位置、隐私、测试数量与截图说明。
- `docs/superpowers/specs/`、`docs/superpowers/plans/`：本设计文档与实施计划；实施完成后在 README 与设计文档补充验证记录。
- `docs/screenshots/`：重拍自动化截图；真实高德截图在实现后重新联网冒烟截取（不输出凭据）。

## 10. 测试与验收

### 10.1 核心 / 数据

- 数据：100 项均含合法 `bestMonths`（1–12 升序去重非空）与 9 种规范 `bestSeason` 之一；每个季节文案与月份推出的季节集合一致；关键项（全年、冬季滑雪/天鹅、春季赏花、夏季荷苑/漂流、秋季红叶）核对；价格/次数/规则未动。
- 核心：`normalizePlacePoint` 合法性/取整；`distanceKm`（已知坐标与对称性）；`formatDistance`（m / km / 大数 / compact / 非法）；`regionOf`（西安/陕西/省外/非法）；`gradeKey`；`monthsLabel`（全年/单段/多段/跨年）；`seasonStateOf`（当季+剩次 → highlight、当季但用尽 → 不高亮、非当季+剩次 → 不高亮、全年权益、无效输入）；`emptyState` / `serializeState` / `validateImport` 对 `home` / `myLocation` 的往返、非法拒绝、缺省兼容、旧备份迁移保留。

### 10.2 端到端（`tests/e2e.mjs`）

- 地图初始化：无 `MarkerCluster` 调用（测试替身 `clusters.length === 0`）；100 个独立图钉；脚本 URL 不含 `MarkerCluster` 插件。
- 图钉内容：5A/4A/3A/2A/A/— 对应 class 与圆面文字；区域 class（西安/陕西/省外）；状态角标（✓/×）与 class；当季高亮 class 只出现在「当季且还有次数」的项上；模拟已用尽后高亮消失。
- 位置流程（独立上下文，替换地理定位替身）：
  - 定位成功 → `state.myLocation` 写入并持久化，出现「我」标记，预览卡/状态正确；
  - 定位失败 → 进入点选提示，点击地图设「我的位置」成功；无坐标点击提示重试；
  - 设置家 → 点选地图设家 → 出现「家」标记、图钉出现距离标签、预览卡显示「距家约 …（直线）」；
  - 「用当前位置设为家」、再次点选改家、「清除家」；切换行程地图与权益地图后地点标记仍存在；
  - 刷新后家/我的位置仍存在；导入含合法位置的备份成功、非法位置备份被拒绝且保留原状态；
  - 所有交互无 console/page error，320px 下工具条/pickbar/图例/图钉 / 预览卡无横向溢出。
- 季节展示：清单行 / 详情 / 预览卡含「推荐游玩：…」；当季有次数时出现「当季推荐」徽标与高亮；已用尽项不出现；320px 布局无溢出。
- 既有 298 项检查保持通过（必要时仅更新与新行为直接冲突的断言，如 `fitView` 传参、脚本插件、图钉文案）。
- `node --check` 全部脚本、`node tests/dataset.test.js`、`node tests/core.test.js`、`node tests/e2e.mjs` 全部通过。
- 真实高德冒烟：联网打开 `#/map` 验证真实底图下 100 个独立标记（无聚合）、等级大小/区域颜色/季节高亮/距离标签/家与我的位置正常显示，无 console/page error；失败时回退面板仍正常；凭据不出现在任何输出或文件中。

## 11. 安全与隐私

- 位置只在本机处理：「我的位置」只来自浏览器 `navigator.geolocation`（用户主动点击后）；「家」来自用户在地图上点选或点「用当前位置设为家」。不向本应用之外的服务器上传；高德底图/瓦片仍由高德按既有方式提供。
- 位置写入 `state` 时只保留 `{ lng, lat }`（6 位小数），不保存高精度原始值；导入时严格校验范围与类型。
- 备份文件现在可能包含 `home` / `myLocation`；README、备份说明与导出提示（如需要）注明，提醒用户分享备份前注意隐私。
- 地图凭据约束不变：仅存在于 `assets/map-config.js` 或 `localStorage['guanzhong-roam-map-v1']`；测试替身只用假值 `test-key` / `test-secret`；凭据自查只在文件名/匹配层面确认不泄露。
- 所有新 HTML 字符串（地点提示、徽标、距离、坐标、季节文案、错误原因）经 `esc()`；数值计算不拼接未校验的用户输入。

## 12. 实施顺序（供计划参考）

1. 数据：补全 100 项 `bestMonths` / `bestSeason`（脚本或编辑注入并校验），更新 `tests/dataset.test.js`。
2. 核心：新增纯函数与状态字段支持，更新 `tests/core.test.js`，运行数据与核心测试。
3. 地图：移除聚合、实现图钉分级/分区/状态/季节/距离、地点标记、工具条 + pickbar + 定位/点选流程。
4. 其他展示：预览卡、清单行、详情弹层、图例、响应式样式。
5. 版本与文档：SW v5、README、设计与计划文档。
6. 测试：更新并扩充 e2e（含独立上下文）、全量运行、320px 截图检查。
7. 真实高德冒烟与截图重拍；清理临时文件/服务/依赖 junction；凭据自查；最终汇报。

## 13. 评审澄清（2026-12-19 用户确认）

独立设计评审提出以下问题，均已确定并覆盖上文未明确处：

1. **浏览器定位坐标纠偏**：`navigator.geolocation` 返回 WGS-84，保存前经 `Core.wgs84ToGcj02(point)` 换算为 GCJ-02（中国境外原样返回；结果按 `normalizePlacePoint` 保留 6 位小数）。地图点选取到的坐标已是 GCJ-02，不再换算。保存的 `state.myLocation` / `state.home` 统一为 GCJ-02。
2. **全年项也高亮**：`四季皆宜`（1–12 月）权益在任意月份都满足 `inSeason`，只要还有剩余次数就参与金色高亮与「当季推荐」徽标；全年项数量控制在约 30 项（仅真正全年可游的室内博物馆、演艺、城市观光、室内亲子/VR 等），避免视觉泛滥。
3. **季节文案与月份自洽**：保留 9 种规范 `bestSeason`，不扩展词汇；每项 `bestMonths` 按季节主题取值，使月份推出的季节集合恰为 9 种之一（避开「春夏」等无文案组合）；由 `tests/dataset.test.js` 逐项校验并锁定分布与关键项。
4. **本机位置字段损坏的容错**：导入备份仍严格校验（非法 `home` / `myLocation` 整份拒绝、现状不变）；但 `loadInitialState()` 读取本机 `localStorage` 时，若位置字段非法，只把非法位置归一为 `null` 并追加提示（如「本机保存的位置信息无效，已忽略位置」），其余打卡与行程照常保留。`normalizeState` 仍作为导入与迁移后的严格校验入口。
5. **点选模式下图钉行为**：点选模式下点击景点图钉或行程编号标记仍按正常逻辑打开该景点预览卡（不设置位置、不退出点选）；只有点击地图空白处（无图钉处）才设置家的位置并退出点选。点选模式下点空白地图不关闭/不打开预览卡。
6. **清除我的位置**：`pickbar` 除点选/定位提示外，在 `state.home` 或 `state.myLocation` 存在时保持可见：显示已设置状态，并提供「清除家」（有家时）、「清除我的位置」（有我的位置时）、「用当前位置设为家」（我的位置存在且家点选时/或任意时均可）；另可随时点「我的位置」「设置家」重设。`pickbar` 的按钮均为 `data-action`，事件委托统一处理，文案经 `esc()`。
7. **`Core.wgs84ToGcj02(point)` 加入核心纯函数与单测**（非法输入返回 `null`；中国境内点产生数百米级偏移；境外点不变）；WGS-84 原始值不落盘。
8. **新增 `Core.normalizeState` 对可选位置字段的严格校验**（见第 4 节）；`emptyState` / `serializeState` 增加 `home` / `myLocation`；`loadInitialState()` 的本机容错通过 `Core.sanitizeStoredLocations(stateObj)`（返回 `{ state, dropped }`）实现，避免在 `app.js` 复制校验逻辑。
9. **「我的位置」仅由浏览器定位产生（2026-12-19 用户再次确认）**：取消「定位失败后点地图设我的位置」兜底；定位失败只提示原因并保留既有位置。地图点选仅用于「设置家」。定位成功经 WGS-84 → GCJ-02 换算后保存。详见 §7.2。

## 14. 验证记录（2026-12-19）

- **数据**：100 项全部补全 `bestMonths` / `bestSeason`；分布为四季皆宜 27、春秋两季 41、夏季 12、夏秋两季 8、春夏秋三季 4、春季 3、冬季 3、秋季 1、冬春两季 1；既有 `limit` / `rule` / 价格 / 名称等字段未改动。`node tests/dataset.test.js` PASS（含 `sw.js` 缓存名 `guanzhong-roam-2027-v5`）。
- **核心**：`node tests/core.test.js` PASS — 42 项测试全部通过（新增 10 组地点 / 距离 / 区域 / 等级 / 季节 / 状态位置 / 本机容错 / 迁移保留测试）。
- **端到端**：`node tests/e2e.mjs` — TOTAL 374 FAILED 0。页面日期在测试上下文固定为 2026-12-19（仅 `new Date()` 固定，`Date.now()` 保留真实时间供防误触时间窗使用），因此 12 月当季项为 27 项全年 + id 4 / 24 / 47 / 72 共 31 项；用尽 id 24 后降为 30 项。覆盖无聚合、图钉尺寸 / 偏移 / 区域 / 状态 / 当季高亮 / zIndex、图例 5 行、三处季节展示、浏览器定位成功 / 失败 / 不支持 / 取消 / 离页 token 守卫、设家 / 取消 / 无效坐标 / 图钉仍开预览卡 / 用当前位置设为家 / 清除家 / 清除我的位置、刷新持久化、行程地图地点标记与预览、位置备份合法导入与非法拒绝、本机位置损坏容错，以及 390 / 320px 无横向溢出。
- **真实高德联网冒烟**：桌面 1440×1000 与移动 390×844 共 7 项检查全部通过（`LIVE SUMMARY: PASS 7 FAIL 0`）：真实 DOM 中 100 个独立权益图钉、31 个当季高亮、100 个距家标签、家 / 我标记、图例与预览卡（推荐季节 / 当季徽标 / 距家 6 km）、行程地图 3 站连线与站预览、0 个 console/page 错误、移动端无横向溢出。重拍 `docs/screenshots/desktop-map.png`、`desktop-map-trips.png`、`mobile-map.png`，新增 `mobile-map-card.png`。
- **隐私与凭据**：README、备份说明、确认文案与版本表均注明备份可能包含 `home` / `myLocation`；凭据仅存在于 `assets/map-config.js`（测试替身只用假值），文档、测试与输出未包含真实凭据。
- **清理**：临时截图 / 冒烟脚本、Playwright junction、`tests/.tmp-e2e` 与本地服务均已清理；端口 4173 空闲。
