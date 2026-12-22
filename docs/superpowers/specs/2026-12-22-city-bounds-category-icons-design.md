# 城市边界线与地点分类图标（第六轮）设计

- 日期：2026-12-22
- 状态：待确认（2026-12-22 与用户确认「保留彩色圆形印章底」）
- 范围：地图页（权益地图 / 行程地图）与地图图例、图钉样式、离线资源、测试与截图

## 意图与原因

用户查看第五轮地图后提出：

> 城市画边界线，根据地点分类用图标，比如城墙用城墙，动物园用动物园，不要根据城市图标画圈。

即：
1. 取消图钉外用于区分「西安 / 陕西其他 / 省外」的区域外环（双环 / 单环 / 虚线环），改为在地图上直接绘制城市的行政边界线；
2. 图钉中心不再显示状态圆点 / ✓ / ×，改为按地点类别显示的图标（城墙用城墙图标、动物园用动物图标，其余类别各有图标）；
3. 已与用户确认：**保留彩色圆形印章底**（大小 = 等级、填充色 = 类型不变），只把中心换成类别图标；不改成无底色的独立图标。

## 目标

- 地图上以低对比松墨线条绘制目录涉及的 10 个城市行政边界（西安、铜川、咸阳、渭南、延安、汉中、安康、商洛、运城、十堰）；权益地图选择具体城市筛选时高亮该市边界、弱化其余边界。
- 142 个图钉全部显示类别图标（15 类），其中西安城墙使用城墙图标，西安秦岭野生动物园 / 卧虎岭景区动物园使用动物图标，幻太奇海洋馆使用水波图标。
- 图钉外圈区域环（`.map-pin-body::after` 与 `.map-pin--region-*`）完全移除；图例仍保持 6 行，把「区域」行改为「城市」边界说明行。
- 状态（未打卡 / 已打卡 / 已用尽）改由透明度 + 右下角小角标（✓ / ×）表达；已打卡与已用尽的角标不遮挡等级数字牌、本月纸签与状态图标，24px 小图钉同样无重叠。
- 所有边界数据与 SVG 图标离线可用、零运行时网络请求、零构建；不加载新的高德插件（不引入 `AMap.DistrictSearch` / `plugin=AMap.`）。
- 保持既有约束：142 图钉不聚合、`localStorage` / `schemaVersion: 1` / `catalogVersion: '2027.3'` 不变、年卡统计口径不变、称谓不变、无「季节/当季/春秋」文案、动态文本 `esc()`、DOM ID / `data-action` / `aria-*` / roving tabindex / 键盘操作 / `prefers-reduced-motion` / `file://` 回退 / 高德 Logo 版权审图号可见均保留。
- e2e 断言总数保持 **880 项**（通过改写既有断言覆盖新功能，不增删 `check()` 调用）。

## 非目标

- 不绘制区县级边界或道路/水系；不做省级边界分色；不提供边界线点击交互或行政信息弹窗。
- 不对 142 个地点逐一绘制专属插画；只按类别 + 少量明确特例（城墙 / 动物园 / 海洋馆）映射到 15 个 SVG 图标。
- 不改变图钉 `title` / `aria-label` 文案（仍为「短名 · 等级 · 类型 · 推荐游玩：… · 距家 …」）。
- 不改变类型颜色、等级尺寸、等级数字牌、本月金环与「本月」纸签、选中 / 刚打卡动效、筛选与统计逻辑。
- 不引入新的字体子集或第三方图标库。

## 方案选择

### 城市边界数据：内置简化静态数据（采用） vs 运行时高德 DistrictSearch

- **A. 内置简化静态边界（采用）**：从阿里云 DataV.GeoAtlas 公开城市边界（`https://geo.datav.aliyun.com/areas_v3/bound/{adcode}.json`）离线生成 10 城简化环，落到 `assets/city-bounds.js`（`window.ROAM_CITY_BOUNDS`）。运行时用 `AMap.Polygon` 绘制，写入 Service Worker 预缓存。优点：离线 / `file://` / 无 Key 回退均可，加载快，e2e 可用 stub 精确断言，不依赖额外高德插件与网络；代价：仓库增加约 40–60 KB 静态数据，需要保留生成脚本与来源说明。
- **B. 运行时 `AMap.DistrictSearch`（不采用）**：边界总是最新，但需要额外插件脚本与网络请求，失败/离线时无边界，增加加载状态与超时分支；且 e2e 替身需模拟插件回调，违背离线优先与最小运行时依赖原则。
- **C. 按坐标外接凸包绘制示意范围（不采用）**：无需外部数据，但不是真实行政边界，形状与城市轮廓不符，容易误导。

### 图钉中心图标：现有 SVG sprite 扩展（采用） vs 图标字体 / 图片

- **A. 扩展 `index.html` 现有 `<symbol>` sprite（采用）**：新增 15 个 24×24 线描 symbol，复用 `icon()` 的 `<use>` 方式，无新字体、无图片请求，随 HTML 缓存；通过 CSS 控制尺寸与松墨/纸白色。
- **B. 重新子集化图标字体 / 外链图片（不采用）**：需要新字体文件或图片资源，离线缓存与视觉一致性成本更高。

### 状态表达：右下角小角标（采用）

中心图标让位给类别图标后，状态用：
- 未打卡：无角标，主体 `opacity: 0.78` + `saturate(0.82)`（与既有未打卡视觉一致）；
- 已打卡：右下角纸色小圆牌 `✓`，主体全对比；
- 已用尽：右下角纸色小圆牌 `×`，主体 `opacity: 0.55` + `saturate(0.45)`（更淡）。
选中 / hover 时主体恢复全对比、等级牌恢复不透明度；角标随主体缩放。状态不只靠颜色（✓ / × 有形状与文字区分；未打卡由变淡 + 无角标表达，图例有说明）。

## 设计细节

### 1. 城市边界数据与绘制

- 生成脚本 `scripts/build-city-bounds.js`（仅生成时需网络，运行时不联网）：
  - 10 城 adcode：西安 `610100`、铜川 `610200`、咸阳 `610400`、渭南 `610500`、延安 `610600`、汉中 `610700`、安康 `610900`、商洛 `611000`、运城 `140800`、十堰 `420300`。
  - 每个 MultiPolygon 的每个外环独立保存；Douglas–Peucker 简化容差 `0.006°`（约 550 m），坐标四舍五入到 4 位小数；保留全部 18 个环。
  - `assets/city-bounds.js` 导出 `window.ROAM_CITY_BOUNDS = { version, source, tolerance, cities: { '西安': { adcode, rings: [[[lng,lat],...]] }, ... } }`；文件头注释注明来源为阿里云 DataV.GeoAtlas 公开边界、经简化仅作示意、非官方行政区划图。
  - 运行时为 GCJ-02（与高德底图一致；实施时用真实高德底图人工核验对齐，如发现偏移再在生成脚本统一转换）。
- 运行时 `assets/app.js`：
  - `mapCtl.boundaries = []`；地图就绪后由 `renderCityBoundaries()` 按环创建 `AMap.Polygon`（`bubble: true`、`zIndex: 80`、`cursor: 'default'`，不加入 `mapCtl.overlays` / `mapCtl.markers`，不参与 `fitView` 与键盘图钉顺序）。
  - 样式三态：
    - 普通（全部城市或行程地图）：松墨 `#5E746B`，`strokeWeight: 1.2`，`strokeOpacity: 0.38`，`fillColor: '#5E746B'`，`fillOpacity: 0.03`；
    - 高亮（权益地图 `mv.city === 城市名`）：`#1E2A24`，`strokeWeight: 2`，`strokeOpacity: 0.72`，`fillColor: '#2E6B5D'`，`fillOpacity: 0.08`；
    - 弱化（已选其他城市）：`#5E746B`，`strokeWeight: 1`，`strokeOpacity: 0.16`，`fillOpacity: 0.015`。
  - `syncMapPage()` 在就绪后、模式分支之前调用 `syncCityBoundaries()`：首次创建边界，之后改筛选只需 `setOptions` 更新样式；权益地图与行程地图都显示边界；无 `ROAM_CITY_BOUNDS` 或 `AMap.Polygon` 时静默跳过。
  - `initMapPage()` / `teardownMapPage()` 清空边界引用；地图 `destroy()` 一并销毁。
- `index.html` 在 `coords.js` 后引入 `assets/city-bounds.js`；`sw.js` 预缓存增加该文件，缓存版本升至 **v21**（15 项）。
- 地图图例第 5 行：标签「城市」，样例为一段松墨细线（`.map-legend-boundary`），文案「底图线条 = 城市边界（选城市时加深）」；删除旧区域双环 / 单环 / 虚线环样例与 CSS。

### 2. 地点分类图标

- 在 `index.html` SVG sprite 新增 15 个 symbol（统一 `viewBox="0 0 24 24"`，线描、圆角）：
  `i-cat-wall`（城墙）、`i-cat-zoo`（动物园）、`i-cat-ocean`（海洋馆/水波）、`i-cat-mountain`（自然山水）、`i-cat-historic`（历史人文/古建）、`i-cat-ferris`（亲子乐园）、`i-cat-resort`（休闲度假/帐篷）、`i-cat-theater`（演艺演出）、`i-cat-museum`（博物馆）、`i-cat-snow`（冰雪运动）、`i-cat-redflag`（红色旅游）、`i-cat-street`（街区/牌坊）、`i-cat-park`（公园/树）、`i-cat-book`（图书馆）、`i-cat-palette`（美术馆）。
- `mapPinIconKey(a)` 映射：
  - 名称含「城墙」→ `wall`（西安城墙）；
  - 名称含「动物园」或标签含「动物」→ `zoo`（西安秦岭野生动物园、卧虎岭景区动物园）；
  - 标签含「海洋」→ `ocean`（西安幻太奇海洋馆）；
  - 其余按 `a.category`：自然山水→`mountain`、历史人文→`historic`、亲子乐园→`ferris`、休闲度假→`resort`、演艺演出→`theater`、博物馆→`museum`、冰雪运动→`snow`、红色旅游→`redflag`、街区→`street`、公园→`park`、图书馆→`book`、美术馆→`palette`；
  - 未知类别兜底 `mountain`（保证任何条目都有图标）。
  - 预期分布（142 项）：wall 1 / zoo 2 / ocean 1 / mountain 37 / historic 39 / ferris 6 / resort 7 / theater 7 / museum 20 / snow 2 / redflag 3 / street 10 / park 5 / book 1 / palette 1。
- `mapPinHTML()` 图钉结构：
  ```html
  <span class="map-pin-body">
    <svg class="map-pin-cat map-pin-cat--wall" aria-hidden="true" focusable="false"><use href="#i-cat-wall"></use></svg>
    <span class="map-pin-status" aria-hidden="true">✓</span> <!-- 仅已打卡/已用尽 -->
  </span>
  ```
  删除 `.map-pin-dot`、`.map-pin--region-*` 类及区域外环 CSS；`Core.regionOf` 保留但不被图钉调用（core.test.js 既有断言不变）。
- CSS：`.map-pin-cat` 宽高约 `54%`（24px 图钉约 13px、5A 约 24px），`fill: none; stroke: #FFF7EA; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none;`；`.map-pin-body` 保持 `display:flex; align-items:center; justify-content:center`。
- CSS：`.map-pin-status` 改为右下角纸色圆形角标（默认 12px，5A/4A 15px；绝对定位 `right: -4px; bottom: -4px`，纸色底、松墨字、细描边、轻投影；已用尽 `×` 用朱砂字色）；未打卡不渲染该节点。图钉主体变淡 / 恢复、等级牌 0.72 / 恢复、选中墨绿粗环与落印、刚打卡盖印、本月金环与纸签逻辑保持不变。
- 图例状态行样例同步：未打卡小圆点为浅淡纸色圆牌（无字符），已打卡 `✓`，已用尽 `×`；文案仍为「未打卡 / 已打卡 / 已用尽（变淡）」。
- 图钉几何：新增状态角标后，在 e2e `pinGeometry` 中扩展等级 / 状态 / 本月组合（含 5A/4A/3A/2A/A/24px），断言状态角标居中于右下角定位且不与等级牌、本月纸签、图钉底部尖尾相撞，类别图标在圆面内居中且不越界；如有必要再微调 `right/bottom` 偏移。

### 3. 测试与文档

- `tests/dataset.test.js`：校验 `assets/city-bounds.js` 存在且导出 10 城、每城至少 1 个闭合环、坐标落在合理经纬度范围、环为 `[lng,lat]` 数组；校验 `assets/coords.js` 等既有断言不变；SW 断言更新 v21、预缓存 15 项并包含 `./assets/city-bounds.js`。
- `tests/e2e.mjs`（总数仍 **880**，改写既有断言、不增删 `check()`）：
  - 地图替身新增 `Polygon` 构造器（记录 active polygons、`setOptions` 合并样式、`destroy` 清理），不影响既有 `polylines` 计数与行程断言；
  - `pinAudit` 改为统计类别图标 15 类与分布、无 `.map-pin-dot`、无 `.map-pin--region-*`、无 `.map-pin-body::after` 区域环、状态角标仅 visited/exhausted 出现；断言城墙 / 动物园 / 海洋馆示例图标正确；
  - 图钉 title / 类型颜色 / 等级 / 本月 / 选中 / 已用尽 / 动效 / 几何等既有断言按新 DOM 更新；
  - 地图初始化检查补充城市边界多边形数量（18 环）、默认样式、`mapCtl` 不把边界加入 fitView；城市筛选「西安」检查补充高亮 / 弱化样式与切换回「全部」恢复；离开地图 / 切换模式 / 离线回退检查补充边界清理或不崩溃；
  - 图例 6 行断言更新为「城市」边界行 + 新状态样例，仍断言 6 行与无溢出。
  - 全程 142 图钉 / 0 聚合 / 0 console/page 错误断言保持。
- `README.md`：新增第六轮摘要（方案、边界数据来源与简化说明、15 类图标映射、状态角标、移除区域环、v21、880 项检查、截图与真实高德冒烟结果），更新功能描述、图例、可访问性、离线缓存与版本表；保留历史轮次摘要不动。
- 重拍 4 张真实高德地图截图（1440 / 390 / 320 实测 142 图钉、15 类图标、18 边界环、城市筛选高亮、无横向溢出、无 console/page 错误），e2e 重拍标准截图后恢复非地图截图，只提交地图截图。
- 提交拆分为：docs（spec + plan）、feat（边界数据/图标/样式/e2e）、chore（缓存 v21、README、截图）。

## 风险与取舍

- 边界数据为简化示意（容差约 550 m），不能用于精确行政区划判断；应在 README 与文件头注明来源与「仅供参考」。真实高德底图上需人工核对边界对齐（GCJ-02）。
- 15 个线描图标在 24px 图钉上只有约 13px，需保证线宽与留白足够；城墙、动物园、博物馆、山等轮廓差异明显，必要时通过真实截图微调。
- 状态角标会占用图钉右下角空间，24px 小图钉上需与等级牌（右上）、本月纸签（左下）、底部尖尾做几何断言，避免重叠。
- 图例新增「城市」行文字若不在现有字体子集内会回退系统字体；本轮不重新子集化字体，优先复用既有字符措辞。
- 边界多边形数量（18）与样式变化会增加地图替身断言；必须保持 `fitView` 只传图钉数组、`polylines` 计数仍只统计行程连线。
