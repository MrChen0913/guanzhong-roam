# 漫游地图定位、右下角控件与移动筛选设计

日期：2026-12-19
状态：已实现

## 1. 背景与目标

本次调整漫游地图页（`#/map`）的定位、地点控件、移动端筛选与图面元素，减少工具条占用并统一右下角操作区：

1. 进入地图页时自动请求一次实时定位，地图视角移动到定位点；右下角「我的位置」按钮只把视角移回定位点，不再重新发起定位；定位请求改为实时（`maximumAge: 0`）。
2. 手机端（≤959px）把城市下拉与搜索框一并收进默认收起的「筛选」面板；桌面端主行布局不变。
3. 「我的位置」按钮移到地图右下角。
4. 「设置家 / 清除家 / 用当前位置设为家」合并为右下角单个「家」按钮，点击弹出小菜单选择。
5. 删除「清除我的位置」功能、按钮与事件分支。
6. 删除整个地点提示栏 `.map-pickbar`（含「获取当前位置超时…」提示及其父容器）；定位失败只显示短暂 toast，设家点选提示由「家」按钮弹出菜单承担。
7. 图例放到地图右下角，与右下角按钮同一操作区。
8. 删除地图下方 `.map-attribution` 文字行（「底图与检索服务由高德地图提供 · 仅打开本页时联网」）。
9. 隐藏地图容器内的高德 Logo 与版权元素（`.amap-logo` / `.amap-copyright` / `.amap-mcode`）。**用户明确选择隐藏，并已知悉此举违反高德 JS API 使用条款、可能导致 Key 被停用或底图异常的风险。**

## 2. 决策记录

| 议题 | 选择 |
| --- | --- |
| 定位触发 | 进入地图并加载完成后自动实时定位并移动视角；「我的位置」按钮只回中 |
| 地点提示栏 | 删除整个 `.map-pickbar`，错误改用 toast |
| 家按钮 | 单个按钮弹出小菜单：地图选点设家 / 用当前位置设为家 / 清除家 |
| 高德 Logo 与版权 | 按用户明确要求隐藏（记录风险） |
| 移动端城市与搜索 | 仅 ≤959px 收进筛选面板；桌面保持主行展示 |

## 3. 交互与行为

### 3.1 定位

- 地图首次就绪（`ready`）后调用实时定位：`navigator.geolocation.getCurrentPosition`，参数 `enableHighAccuracy: true`、`timeout: 10000`、`maximumAge: 0`。
- 进入地图时：
  - 若已有保存的 `state.myLocation`，先渲染标记并把视角移到该点，再发起实时定位。
  - 实时定位成功：WGS-84 → GCJ-02，写入 `state.myLocation` 并持久化，重绘标记，视角移到新定位点（缩放不低于 10）。自动定位成功不弹成功 toast。
  - 实时定位失败 / 不支持：保留原 `state.myLocation`，只弹一次错误 toast（权限 / 暂不可用 / 超时 / 不支持）；若没有已保存位置，视角回退到当前模式的 `fitView`（权益图钉或行程站点）。
  - 定位结果返回前离开地图页或重新进入：沿用 `locateToken` 守卫丢弃旧回调。
- 右下角「我的位置」按钮（`data-action="map-locate"`）：
  - 地图就绪且已有有效 `state.myLocation` 时可点击；点击只调用相机移到该点（缩放不低于 10），不调用浏览器定位。
  - 正在定位、地图未就绪或尚无定位时禁用（`disabled`）；定位中加 `is-active` / `aria-busy`。
  - 无任何「取消定位」按钮；`Esc` 仍可取消进行中的定位并递增 token。
- 「清除我的位置」功能删除：移除 `clearMyLocation`、`map-me-clear` 动作与相关文案；已保存的 `myLocation` 仍可被新定位覆盖，备份 schema 不变。

### 3.2 家按钮与弹出菜单

- 右下角单个按钮（`data-action="map-home-menu"`，`aria-haspopup="menu"`、`aria-expanded`、`aria-controls="map-home-menu"`）：
  - 无家时文案「设置家」；已有家时「我的家」；点选模式中「选点设家」。
  - 已有家时显示 `has-value` 小圆点；点选模式中 `is-active`、`aria-pressed="true"`。
- 点击按钮开合 `#map-home-menu`（`ui.mapView.homeMenuOpen`，仅存内存，`initMapPage` / `teardownMapPage` 重置为 `false`）：
  - 菜单项 1：`data-action="map-home-pick"`，文案「在地图上选点」；点选模式中变为提示「点击地图空白处设置家的位置；点景点图钉仍可查看预览」并显示「取消点选」（`data-action="map-pick-cancel"`）。
  - 菜单项 2：`data-action="map-home-from-me"`「用当前位置设为家」，无有效 `myLocation` 时禁用；成功后写入家坐标、关闭菜单与点选模式、重绘距离与标记。
  - 菜单项 3：`data-action="map-home-clear"`「清除家」，无家时禁用；成功后清除家、关闭菜单、重绘。
- 点选模式（`mv.pickMode === 'home'`）：
  - 点地图空白处写入 `state.home`（GCJ-02），退出点选并关闭菜单，提示「已把家的位置设在地图上」；读不到坐标时 toast 提示重试并留在点选模式。
  - 点景点图钉 / 行程编号仍打开预览卡，不设家、不退出点选。
  - `Esc`：优先取消弹层/确认框；否则取消点选或定位，并关闭家菜单。
- 点击菜单与家按钮以外的地图 / 页面区域时关闭菜单（不改变已保存位置）。地图未就绪（回退页）时按钮禁用、菜单保持隐藏。

### 3.3 移动端筛选

- `syncMapFilterUI` 同步 `.map-page[data-filters-open="true|false"]`。
- 桌面（≥960px）：保持现有工具条主行（城市、搜索、筛选按钮）与下方 5 项筛选面板。
- 手机（≤959px）：
  - 折叠态工具条仅保留：模式切换、计数、「筛选」按钮（单行，约 42px 高）；城市下拉与搜索框隐藏。
  - 展开态：第一行仍为模式 + 计数 +「收起筛选」；第二行为城市下拉 + 搜索框；下方为 2 列 5 个筛选下拉面板。城市、搜索、5 个下拉均可见且无横向溢出。
  - 工具栏禁用逻辑覆盖新增/移动后的所有按钮与输入。
  - `map-clear-filters` 仍重置城市、5 项筛选、查询与 `selectedId`；仅在搜索框可见时聚焦它。

### 3.4 右下角操作区（地图 dock）

- 地图舞台右下角新增 `.map-dock`（`position:absolute; right; bottom; z-index` 高于地图与图例）：
  - 图例 `.map-legend-wrap / #map-legend / [data-action="map-legend-toggle"]` 移入 dock：桌面图例常驻在按钮行上方右对齐；手机折叠态为「图例」按钮（与「家」「我的位置」同一行靠右），点开后在按钮行上方右对齐展开，再点收起。
  - 按钮行包含：手机上显示的「图例」切换按钮、「家」按钮、「我的位置」按钮。
  - 桌面与手机都位于地图右下角；手机预览卡 `bottom` 上移，不与按钮行重叠。
- 删除 `.map-place-tools` 在工具条中的旧位置、`.map-attribution` 节点与 `mapAttributionText()`、`.map-pickbar` 节点与相关 CSS/函数/动作。
- 地图未就绪 / 回退 / 无审核元素时：dock 内按钮禁用，图例与家菜单隐藏。

### 3.5 隐藏高德 Logo 与版权

- 样式表中增加作用域规则隐藏 `#map-canvas` 内 `.amap-logo`、`.amap-copyright`、`.amap-mcode`（`display: none !important`）。
- 自有归因行 `.map-attribution` 删除。
- 行程卡内「示意连线，非实际导航路线」提示保留。

## 4. 涉及文件

- `assets/app.js`：自动定位与回中、移除 pickbar / 清除我的位置 / attribution、dock 与家菜单 DOM 与事件、移动筛选状态属性、高德隐藏辅助（如需要）。
- `assets/styles.css`：dock、菜单、图例右下落位、手机筛选折叠/展开、高德 Logo/版权隐藏、移除 pickbar / attribution 样式、移动卡片底部间距。
- `sw.js`：`CACHE_NAME` 升至 `guanzhong-roam-2027-v9`（实现完成后为 v8，独立审查修复移动端家菜单层级与图例按钮显隐后再升 v9）。
- `tests/e2e.mjs`、`tests/dataset.test.js`：更新与新增断言（自动实时定位、`maximumAge: 0`、按钮只回中、无清除我的位置、家菜单、无 pickbar / attribution、手机筛选收纳、dock / 图例右下角、Logo/版权隐藏 CSS）。
- `README.md`、本设计文档、实施计划与地图截图。

## 5. 非目标与约束

- 不改 `assets/data.js`、`assets/coords.js`、`schemaVersion`、价格 / 次数 / 规则 / 推荐季节；不改备份结构与旧数据迁移。
- 不恢复官方应用声明以外的任何功能；不新增 `home` / `myLocation` / `pickMode` 取值。
- 筛选与菜单开合状态只存内存，不落盘、不进备份、不进 URL。
- 公开仓库 `assets/map-config.js` 保持占位配置（blob `dd13d2fb9c5c234224950289a7e278eecee55654`，370 字节）；不读取、不打印、不提交本机真实凭据。
- 所有用户输入继续经 `esc()`；菜单与按钮文案为静态枚举。

## 6. 验收与测试

- `node tests/dataset.test.js`（SW v9 断言）、`node tests/core.test.js`、各 JS `node --check` 全部通过。
- `tests/e2e.mjs` 更新后全部通过，覆盖：
  - 进入地图自动调用实时定位（`maximumAge: 0`）、更新我的位置并回中；再次进入复用保存位置；定位失败保留旧值且视角回退。
  - 「我的位置」按钮点击只移动视角、不增加 geolocation 调用；无定位时禁用。
  - 家按钮弹出菜单：三项动作、禁用态、地图选点、用当前位置设家、清除家；无 pickbar / 清除我的位置。
  - 手机 390×844 与 320×640：折叠态仅模式 / 计数 / 筛选按钮且工具条单行无溢出；展开态城市、搜索、5 下拉可见；图例与按钮位于右下角。
  - 地图无 `.map-attribution`；注入 `.amap-logo` / `.amap-copyright` / `.amap-mcode` 后计算样式为隐藏。
- 真实高德冒烟：本机真实凭据下验证自动定位、回中、家菜单、隐藏 Logo/版权、移动端筛选与截图；不输出凭据内容。

## 7. 实现备注与验证记录

- **实现文件**：`assets/app.js`（`ui.mapView.homeMenuOpen`、自动调用 `locateMe({auto:true})`、`maximumAge: 0`、`centerOnMyLocation()`、移除 `pickNotice` / pickbar / `clearMyLocation`、`.map-dock` 与 `#map-home-menu`、`data-filters-open` 同步、隐藏归因行与地图提示栏）、`assets/styles.css`（右下角 `.map-dock`、家菜单、图例落位、手机单行工具条与筛选面板收纳、隐藏 `.amap-logo/.amap-copyright/.amap-mcode`、移除 pickbar / attribution 样式）、`sw.js`（`CACHE_NAME = 'guanzhong-roam-2027-v9'`）、`tests/dataset.test.js`、`tests/e2e.mjs`、`README.md` 与 4 张地图截图。
- **行为细节**：进入地图 `ready` 后先渲染并 `fitView`，已有 `myLocation` 时先回中，再发起自动实时定位；成功写入并回中（不弹成功 toast），失败仅弹错误 toast 并保留旧值。右下角「我的位置」只调用 `centerOnMyLocation()`；无定位 / 定位中 / 未就绪禁用。家按钮点击弹出菜单，菜单内处理地图选点 / 用当前位置设为家 / 清除家 / 取消点选；点击地图空白、点击菜单外区域或 `Esc` 会关闭菜单。手机折叠态工具条只保留模式、计数与筛选按钮；展开时城市下拉与搜索框作为第二行，5 个下拉在下方 2 列网格。
- **自动化测试**：`node tests/dataset.test.js` PASS（含 sw v9 断言）；`node tests/core.test.js` PASS（44 项）；`node --check` 全部通过；`node tests/e2e.mjs` **421 项检查全部通过（失败 0）**。
- **独立审查修复（Important，RED→GREEN）**：① `.map-dock` 的 `z-index` 由 20 提升到 27（高于预览卡 26、低于回退/加载/工具条），修复手机端预览卡打开时家菜单被卡片遮挡不可点击；② `syncMapLegendUI` 同步 `toggle.hidden = !!legend.hidden` 并在图例隐藏时重置 `legendOpen`，修复手机端行程地图/无结果时仍显示可点击「图例」按钮；③ README 隐私说明改为进入地图自动实时定位（按钮只回中），旧实测记录标注为已被重设计取代。新增 5 项 e2e 回归断言（预览卡上家菜单 topmost、无结果/行程地图图例按钮隐藏、清除筛选及切回权益后按钮恢复）。
- **真实高德冒烟（本机真实凭据，不读取/不输出凭据内容）**：**19 项检查全部通过（LIVE SUMMARY: PASS 19 FAIL 0）**。桌面 1440×1000：自动实时定位 1 次（`maximumAge: 0`）、GCJ-02 `{108.963705, 34.216432}`、我标记位于舞台中心（847,500）；「我的位置」不增加定位调用；100 图钉 + 家/我标记 + 100 距家标签；dock 360×163、图例 360×123 位于右下角；家菜单三项可见；真实 `.amap-logo` / `.amap-copyright` / `.amap-mcode` 各 1 个且计算样式隐藏；无归因行/提示栏；行程地图 3 站与大唐芙蓉园预览卡正常。手机 390×844：折叠工具条 45px 单行、城市与搜索隐藏；dock 高 38px 右下角；图例展开 5 行位于按钮行上方右对齐；筛选展开后城市 190×30、搜索 168×30 与 5 下拉（2 列、面板 104px、工具条 187px）全部可见无溢出；当日可约 70 图钉；搜索芙蓉园打开大唐芙蓉园预览卡（含推荐季节与距家 6.1 km，底边 728 在 dock 顶边 734 之上）；0 个控制台/页面错误。按此重拍 `desktop-map.png`、`desktop-map-trips.png`、`mobile-map.png`、`mobile-map-card.png`。
- **安全与风险核对**：本机 `assets/map-config.js` 未读取 / 未打印 / 未提交；公开索引仍为占位 blob `dd13d2fb9c5c234224950289a7e278eecee55654` / 370 字节。隐藏高德标识按用户明确选择实施，README 已记录违反高德条款与 Key 停用风险。
