# 权益与地图筛选统一＋「当日可约」筛选设计

日期：2026-12-19
状态：待确认

## 1. 背景与目标

当前两页筛选口径不一致：

- **权益清单**有：关键词（匹配名称、短名、城市、片区、等级、类别、使用规则、标签、别名、简介）、城市、等级、类别、权益类型（免费权益 / 补贴票）、使用状态（未使用 / 仍可用 / 次数已用完 / 已打卡）。
- **漫游地图 → 权益地图**只有：城市、打卡状态按钮（全部 / 未打卡 / 已打卡）、关键词（最多 20 字，只匹配名称、短名、别名、城市、片区）。

本次目标：

1. 两页都新增「预约要求」筛选：全部 / **当日可约** / 需提前预约。
2. 地图的筛选条件与权益页**完全统一**：城市、等级、类别、权益类型、使用状态、预约要求、关键词全部可用，选项与语义一致，两页共用同一套筛选实现。
3. 地图新增筛选收进默认折叠的「筛选」面板，不破坏 2026-12-19 刚完成的手机端紧凑地图页。

## 2. 口径与数据

- 数据无需改动：`reservationDays` 已有且只取 `0 / 1 / 2`。
  - `0` = 当天可约，共 **70 项**（免费 69 + 补贴票 1，各城市均有）。
  - `1` = 需提前 1 天，29 项；`2` = 需提前 2 天，1 项；两者合计 **30 项**归入「需提前预约」。
  - 判定按 `(a.reservationDays || 0) === 0` 为当日可约，其余为需提前预约（与 `getPlanSummary` 的取值习惯一致）。
- 不修改 `assets/data.js`、`assets/coords.js`、`schemaVersion`（仍为 1）、任何 `gatePrice` / `cardPrice` / `limit` / `rule` / `bestMonths` / `bestSeason`。
- 筛选状态只存在内存中，不写入 `localStorage`、导出备份或页面 URL。

## 3. 方案选择（用户已确认）

- **统一程度：完全统一**。否决「只给地图补缺失项」——那会保留状态选项和搜索口径差异，后续仍会漂移。
- **地图呈现：默认折叠的「筛选」面板**。否决「始终展开」——桌面和手机工具条都会明显变高，手机端地图可视面积回退。

## 4. 筛选模型与核心逻辑

### 4.1 统一字段

筛选状态字段如下（两页同名同值）：

| 字段 | 取值 | 默认 | 选项文案 |
| --- | --- | --- | --- |
| `query` | 字符串 | `''` | 关键词 |
| `city` | `'全部'` 或城市名 | `'全部'` | 全部城市 / 各城市 |
| `grade` | `'全部'` 或 `GRADES` 值 | `'全部'` | 全部等级 / 5A / 4A / 3A / 2A / A |
| `category` | `'全部'` 或 `CATEGORIES` 值 | `'全部'` | 全部类别 / 8 类 |
| `benefit` | `'all' / 'free' / 'discount'` | `'all'` | 全部权益 / 免费权益 / 补贴票（卡内补差） |
| `status` | `'all' / 'unused' / 'available' / 'exhausted' / 'visited'` | `'all'` | 全部状态 / 未使用 / 仍可用 / 次数已用完 / 已打卡 |
| `bookable` | `'all' / 'sameDay' / 'advance'` | `'all'` | 全部 / 当日可约 / 需提前预约 |

- 权益页 `defaultFilters()` 增加 `bookable: 'all'`。
- 地图 `ui.mapView` 改为持有上述七项（`status` 改用权益页语义），另加 `filtersOpen: false` 控制面板开合。
- 选项生成抽成共享辅助函数（如等级 / 类别 / 权益类型 / 使用状态 / 预约要求各自的 `<option>` 构建），两页调用同一份，文案与值不再各写一套。

### 4.2 单一筛选实现（`assets/core.js`）

- `Core.filterAttractions(attractions, filters, visits)` 成为唯一筛选实现：
  - 增加 `bookable` 判断：`'sameDay'` 只保留 `(reservationDays || 0) === 0`；`'advance'` 只保留 `> 0`；`'all'` 或其缺失不限制。
  - 其余城市 / 等级 / 类别 / 权益类型 / 使用状态 / 关键词匹配规则保持不变。
- `Core.selectMapAttractions(attractions, visits, filters)` 不再自己写一套过滤，改为归一化后直接调用 `filterAttractions`，返回 `{ items, total: list.length }`：
  - 兼容旧状态值：`unvisited` 归一为 `unused`（地图旧状态按钮语义）。
  - 关键词取消 20 字截断，匹配字段与分词规则与权益页完全一致（名称、短名、城市、片区、等级、类别、使用规则、标签、别名、简介；空格分词）。
- 现有 `filterAttractions` 对非法 `benefit` 返回空集等行为保持不变；未知 `bookable` 视为不限制（与未知 `status` 现有行为一致）。

## 5. 权益清单页

- `renderBenefits()` 在「使用状态」后新增一个字段：
  - 标签「预约要求」，`<select id="filter-bookable" data-filter="bookable">`，选项为「全部 / 当日可约 / 需提前预约」。
- `.filter-grid` 响应式：桌面 6 列，≤1120px 3 列（2 行），≤959px 2 列（3 行）。
- `hasActiveFilters()` 纳入 `bookable !== 'all'`，有筛选时显示「清空筛选」；清空筛选（`defaultFilters()`）一并重置。
- 空态文案补充「预约要求」。
- 现有 `change` 委托（`[data-filter]`）自动写入 `ui.filters[key]` 并局部刷新结果，无需新增监听分支。

## 6. 漫游地图页

### 6.1 工具条主行

- 主行保留：模式切换、城市下拉、搜索框、我的位置 / 设置家、计数；**移除旧的三段状态按钮**（`全部 / 未打卡 / 已打卡`，含 `data-action="map-status"` 分支）。
- 在权益工具区新增「筛选」按钮（`data-action="map-filter-toggle"`、`aria-expanded`、`aria-controls="map-filter-panel"`）：
  - 折叠时文案「筛选」；展开时「收起筛选」。
  - 面板内 5 项非默认筛选启用时显示数量，如「筛选 · 2」「收起筛选 · 2」；`aria-label` 同步已启用项数。
- 计数仍为「显示 N / 100 处权益」；空态文案更新为提示放宽城市、等级、类别、权益类型、状态、预约要求或关键词。

### 6.2 折叠筛选面板

- `#map-filter-panel` 放在权益工具区内，默认 `hidden`；`data-map-filter` 下拉统一由 `change` 委托写入 `ui.mapView[key]`，随后 `syncMapPage({ fit: true })`（重建图钉并 `setFitView`）。
- 面板包含 5 个下拉（复用共享选项构建；每个都有 `aria-label`，首项为「全部等级 / 全部类别 / 全部权益 / 全部状态 / 全部预约」）：
  1. 等级 `#map-filter-grade`
  2. 类别 `#map-filter-category`
  3. 权益类型 `#map-filter-benefit`
  4. 使用状态 `#map-filter-status`
  5. 预约要求 `#map-filter-bookable`
- `#map-city` 加上 `data-map-filter="city"` 走统一委托；原 `#map-city` 专用分支移除。`#map-filter-*` 与 `#map-city` 任一变化都会清空 `selectedId`。
- `#map-search` 取消 `maxlength="20"`，占位提示改为体现统一搜索范围（景点 / 城市 / 别名 / 标签 / 规则）。
- `map-clear-filters` 重置 `city / grade / category / benefit / status / bookable / query` 与 `selectedId`，保留原有「聚焦搜索框」行为。
- 面板相关状态与同步：
  - `ui.mapView.filtersOpen` 仅存内存；`initMapPage()` 与 `teardownMapPage()` 重置为 `false`；切换去行程模式时面板随权益工具区一起隐藏，不丢筛选值。
  - 新增 `syncMapFilterUI(page)`（或在 `syncMapPage` 中集中同步）：面板 `hidden`、按钮 `aria-expanded`、文案与数量、5 个下拉的 `value`；在地图未就绪、无结果、正常渲染、行程模式时都调用。
  - 未就绪时工具条内所有按钮 / 输入 / 下拉保持禁用（沿用现有逻辑）。
  - 旧 `map-status` 点击分支与 `syncMapPage` 中状态按钮同步逻辑删除；`selectMapAttractions` 改写后旧 `ui.mapView.status` 值不再使用。

### 6.3 样式与手机端紧凑布局

- 桌面：`.map-filter-toggle` 与现有工具栏控件同高（36px 风格）；展开面板占工具条内新一行（`flex: 1 1 100%`），下拉网格 `repeat(auto-fit, minmax(132px, 1fr))`，带浅分隔线与小间距；收起时桌面工具条高度不增加（按钮比原三段状态更窄）。
- ≤959px：
  - 折叠态保持 3 行结构：模式 + 计数 / 城市 + 筛选按钮 / 搜索 + 地点按钮；工具栏高度目标仍 ≤118px（含地点栏 ≤182px），320px 无横向溢出。
  - 「筛选」按钮高度 30px、字号 11.5px，放在城市下拉右侧并靠右（`order: 4`，`margin-left: auto`）。
  - 展开面板放在工具条内最后一行（`order: 8`，`flex: 1 1 100%`），2 列网格；下拉 `min-height: 30px; height: 30px; font-size: 12px`，需显式覆盖全局表单 `min-height: 46px`。
  - 展开时工具条会临时向下延伸覆盖地图顶部，收起后恢复；不改变地图实例、图钉尺寸、图例折叠、预览卡与地点栏逻辑。
- ≤400px：沿用 320px 规则，必要时仅微调按钮内边距 / 字号（筛选按钮仍 28–30px 高）。
- `:focus-visible` 沿用地图工具条金色描边。
- 新增选项均为静态文案或与固定枚举比较，不把用户输入插入 HTML；现有城市 / 查询等转义保持不变。

## 7. 离线缓存与文档

- 修改静态资源后 `sw.js` 的 `CACHE_NAME` 从 `guanzhong-roam-2027-v6` 升到 `guanzhong-roam-2027-v7`，同步 `tests/dataset.test.js` 断言与 README。
- README 更新：权益页筛选添加「预约要求」；地图筛选改为统一条件 + 折叠筛选面板；搜索不再限 20 字；SW v7；测试项数与验证记录。

## 8. 测试与验收

- `tests/core.test.js`：
  - `filterAttractions` 的 `bookable`：`sameDay` 70 项、`advance` 30 项，与城市 / 权益类型组合正确，缺省与合成对象缺 `reservationDays` 按当日可约。
  - `selectMapAttractions` 与 `filterAttractions` 对同一组条件返回相同结果（城市、等级、类别、权益类型、状态、预约要求、多词搜索、规则 / 标签搜索）；旧 `unvisited` 兼容；`query` 超过 20 字仍按完整词匹配；空输入 / 非法输入安全。
- `tests/e2e.mjs`：
  - 地图旧 `[data-action="map-status"]` 交互改为 `#map-filter-status` 下拉；补充等级 / 类别 / 权益类型 / 预约要求 / 组合筛选与清空。
  - 筛选面板默认收起、按钮 `aria-expanded=false`、面板无布局盒；点开显示 5 个下拉、不横向溢出、可再次收起；面板筛选启用时数量徽标正确；离开地图页再进入恢复默认收起；切换行程地图再切回行为正常。
  - 桌面 1440×1000 与移动 390×844、320×640 的折叠态工具条高度 / 溢出断言保持通过；展开态手机端无横向溢出、不遮出界面。
  - 权益页新增「预约要求」：当日可约 70 项、需提前预约 30 项、与城市 / 类别组合、清空恢复 100 项。
  - 测试总数更新（预计 e2e 从 381 增至约 395+，core 从 42 增至约 45；以实际运行结果为准）。
- 全量验证：`node tests/dataset.test.js`、`node tests/core.test.js`、各 JS `node --check`、临时挂 Playwright junction 跑 `tests/e2e.mjs` 全部通过；真实高德冒烟 / 截图视需要重拍（工具条主行变化涉及 `docs/screenshots/map*.png`）。
- 提交前确认公开仓库 `assets/map-config.js` 仍为占位 blob（`dd13d2fb9c5c234224950289a7e278eecee55654`，370 字节），不读取、不打印本机凭据。

## 9. 非目标

- 不新增后端、不调用官方小程序接口、不判断实时库存或真实可约状态；「当日可约 / 需提前预约」仅按目录标注的 `reservationDays` 筛选，界面仍需保留以官方小程序为准的声明。
- 不改地图加载、图钉、距离、图例、预览卡、定位 / 设家、行程地图逻辑。
- 不改权益目录、价格、次数、规则、推荐季节、备份 schema 与旧数据迁移。
- 不处理此前排除的 4 张截图价值列差异、小程序短链问题。

## 10. 实现备注与验证记录

- **实现文件**：`assets/core.js`（`filterAttractions` 增加 `bookable`；`selectMapAttractions` 归一化后委托，兼容 `unvisited`→`unused`，取消查询 20 字截断）、`assets/app.js`（共享 `gradeOptionsHTML / categoryOptionsHTML / benefitOptionsHTML / statusOptionsHTML / bookableOptionsHTML`；权益页新增 `#filter-bookable`；地图页 `ui.mapView` 增加统一筛选字段与 `filtersOpen`，新增 `mapPanelFilterCount / mapFilterToggleText / syncMapFilterUI`，`.map-quick-row` + `[data-action="map-filter-toggle"]` + `#map-filter-panel` 5 个下拉，`[data-map-filter]` 统一 change 委托，移除旧 `map-status` 按钮与分支）、`assets/styles.css`（6/3/2 列权益筛选栅格；地图折叠按钮、面板桌面自适应网格与手机 2 列 30px 下拉；移除 `.map-status-group/.map-status-btn`）、`sw.js`（`CACHE_NAME = 'guanzhong-roam-2027-v7'`）、`tests/core.test.js`、`tests/e2e.mjs`、`tests/dataset.test.js`、`README.md` 与 `docs/screenshots/`（重拍 `desktop-map.png`、`desktop-map-trips.png`、`mobile-map.png`、`mobile-map-card.png`）。
- **行为细节**：`map-clear-filters` 重置 7 项筛选与 `selectedId`，保留 `filtersOpen` 与聚焦 `#map-search`；面板开合状态只存内存，`initMapPage()` / `teardownMapPage()` 重置为 `false`，切换行程模式时随权益工具区隐藏但不丢筛选值；地图搜索占位提示为「搜景点 / 城市 / 标签」，实际匹配字段与权益页一致。
- **实测尺寸**：布局探针（未配置回退页，工具条 DOM/CSS 相同）390×844 折叠态工具条 113px、筛选按钮 39×30px、展开面板 364×104px 2 列、展开态工具条 221px；320×640 折叠态工具条 113px、面板 294×104px；1440×1000 折叠态工具条 67px、展开面板 636×105px 自适应 4+1 列；均无横向溢出。
- **真实高德冒烟**：本机真实凭据下 8 项检查全部通过（`LIVE SUMMARY: PASS 8 FAIL 0`）——桌面 100 图钉 / 图例 5 行 / 面板默认收起 / 5A 筛选 4 图钉 / 行程 3 站预览；手机 390×844 顶栏 44px、含地点栏工具条 174px、展开面板 364×104px 2 列、选「当日可约」70 图钉且按钮显示「收起筛选 · 1」，预览卡含推荐季节 / 当季推荐 / 距家距离，清空搜索后仍保持 100 图钉；0 个控制台 / 页面错误。按此重拍 4 张地图截图。
- **自动化测试**：`node tests/dataset.test.js` PASS（含 sw v7 断言）；`node tests/core.test.js` PASS（**44 项**）；`node --check` 全部通过；`node tests/e2e.mjs` 全量 **408 项检查全部通过（TOTAL 408 FAILED 0）**。
- **安全核对**：本机 `assets/map-config.js` 未读取 / 未打印 / 未提交；公开索引仍为占位 blob `dd13d2fb9c5c234224950289a7e278eecee55654` / 370 字节（`git ls-files -v` 为 `S`）。
