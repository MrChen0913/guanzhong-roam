# 手机端地图页紧凑化设计（2026-12-19）

## 背景

390×844 手机视口实测地图页：

- 站点顶栏 `.mobile-top` 56px；地图工具条 `.map-toolbar` 157px（有地点栏时 227px）→ 地图开始前被占 221–291px（约 26%–34% 屏高）。
- 底部图例 `.map-legend` 常驻 5 行、101px 高，加上归因行 17px 与底部页签 65px，正常状态地图实际净露出仅约 410px（设有地点时约 340px）。
- 桌面端布局与交互保持不变。

## 目标与非目标

- 目标：在 ≤959px 宽度下压缩地图页顶部整块（站点顶栏 + 地图工具条 + 地点提示栏），并把底部 5 行图例默认收起为「图例」小按钮，点按展开查看；释放地图可视面积。
- 非目标：不改桌面端（≥960px）布局；不改其他移动端页面 56px 顶栏；不改地图图钉、距离标签、卡片、数据模型、存储结构；不新增凭据或网络请求。

## 已确认方案（来自对话中的用户选择）

1. **顶部整块压缩**：站点顶栏 + 地图工具条 + 地点提示栏一起收紧；其他页面顶栏保持 56px。
2. **图例默认收起为「图例」按钮**（方案 A，推荐并被用户选中）；否决「保持常驻只压缩尺寸」（方案 B）。

## 规格

### 1. 地图页站点顶栏（仅 `body.is-map-route`，≤959px）

| 项 | 现状 | 改后 |
| --- | --- | --- |
| `.mobile-top` 高度 | 56px | 44px（左右内边距 12px） |
| `.brand-seal` | 34px / 字号 23px | 28px / 字号 19px |
| `.brand-name` | 24px（≤400px 为 22px） | 19px |
| `.brand--compact` 间距 | 9px | 7px |
| `.mobile-page-label` | 16px / 左内边距 12px | 13.5px / 左内边距 10px |

其他页面移动端顶栏仍为 56px（`brand-name` 24px / ≤400px 22px）。

### 2. 地图工具条与地点提示栏（≤959px）

| 项 | 现状 | 改后 |
| --- | --- | --- |
| `.map-toolbar` 外边距 | top/left/right 8px | 6px |
| `.map-toolbar` 间距 / 内边距 | 6px 8px / 7px 8px | 4px 6px / 5px 6px |
| `.map-mode-btn` | 高 32 / 左右 10 / 12.5px | 高 28 / 左右 9 / 12px |
| `.map-count` | 11.5px | 11px |
| `#map-city` | 高 34 / 最小宽 104 / 12.5px | 高 30 / 最小宽 100 / 12px |
| `.map-status-btn` | 高 30 / 左右 8 / 12px | 高 26 / 左右 7 / 11.5px |
| `.map-search-wrap` 输入框 | 高 34 / 图标 16px | 高 30 / 图标 15px / 12.5px |
| `.map-search-wrap` 最小宽 | 130px | 124px（≤400px 为 118px） |
| `.map-place-btn` | 高 32 / 左右 8 / 12px / 图标 15px | 高 30 / 左右 7 / 11.5px / 图标 14px（≤400px 左右 6px） |
| `.map-pickbar` | 间距 5px 8px / 内边距 6px 8px / 11.5px / 行高 1.55 | 间距 4px 6px / 内边距 5px 6px / 11px / 行高 1.4 |
| `.pickbar-btn` | 高 28 / 左右 8 / 11px | 高 26 / 左右 7 / 10.5px（≤400px 高 26px） |

预期：工具条 157 → 约 113px；有地点栏时 227 → 约 175px；顶栏 56 → 44px。地图上方遮挡 221 → 约 163px（有地点时 291 → 约 225px）。

### 3. 图例（桌面端 + 手机端）

DOM（`renderMapPage` 输出）：

```html
<div class="map-legend-wrap" id="map-legend-wrap" hidden>
  <div class="map-legend" id="map-legend" role="region" aria-label="地图图例" hidden></div>
  <button type="button" class="map-legend-toggle" data-action="map-legend-toggle"
          aria-expanded="false" aria-controls="map-legend">
    <span class="map-legend-toggle-label">图例</span>
  </button>
</div>
```

- **桌面端（≥960px）**：`.map-legend-toggle { display: none }`；wrapper 绝对定位在右下（right 16 / bottom 44 / z-index 18，与原 `.map-legend` 一致），图例始终展开、尺寸与现状一致，忽略 `is-open`。
- **手机端（≤959px）**：
  - wrapper 绝对定位 left 8 / right 8 / bottom 48，`align-items: flex-start`，按钮在面板下方。
  - 折叠（默认）：隐藏 `.map-legend`，只显示左下角「图例」按钮（`min-height: 32px`；≤400px 仅略减内边距与字号，高度仍为 32px；含上/下箭头指示与左侧金色竖线，风格与手帖一致）。
  - 展开：wrapper 加 `.is-open`，面板显示在按钮上方，按钮文字变为「收起图例」、`aria-expanded="true"`；面板字号 10px、行高 1.35、间距 1px、内边距 4px 7px，等级圆标 5A 18 / 4A 16 / 3A 15 / 其余 13px，状态角标 13px，当季环 11px，区域点 8px。面板 5 行完整、不横向溢出、不遮工具条。
  - 点按按钮在折叠/展开间切换；`data-action` 由既有全局点击委托处理，状态不写入 `localStorage`。
- **状态**：`ui.mapView.legendOpen`（布尔，默认 `false`）。`initMapPage()` / `teardownMapPage()` 重置为 `false`（离开后再次进入恢复默认收起）。
- **可用性**：按钮 `aria-expanded` / `aria-controls="map-legend"`；图例 `role="region" aria-label="地图图例"`；按钮获得与工具条一致的 `focus-visible` 金色描边。
- **显隐同步**：沿用 `#map-legend.hidden` 表示图例是否可用（未就绪 / 行程模式 / 筛选无结果时为 `true`）；新增 `syncMapLegendUI(page)` 同步 wrapper 的 `hidden`、`.is-open`、按钮 `aria-expanded` 与文案。

## 验收标准

- 390×844（地图页、权益地图、100 项）：
  - `.mobile-top` 高 44px；工具条高 ≤ 118px（实测约 113px）；设置家后含地点栏 ≤ 182px（实测约 175px）。
  - 折叠默认：仅显示「图例」按钮（高 ≥ 30px），`#map-legend` 不可见，`aria-expanded="false"`，按钮完整位于视口内且在地图舞台内。
  - 点按按钮：图例 5 行完整可见、无横向溢出、不遮工具条、底部不超出舞台；`aria-expanded="true"`，文案「收起图例」；再次点按恢复折叠。
  - 其他移动页面（如首页）顶栏仍为 56px。
- 320×640：工具条、图例按钮与展开面板均无横向溢出，面板 5 行完整，展开时面板顶边不低于工具条底边。
- 桌面 1440×1000：图例常驻可见、5 行完整，既有断言全部通过；`.map-legend-toggle` 不可见。
- `tests/core.test.js` 42 项 PASS；`tests/dataset.test.js` PASS（`sw.js` 缓存名 `guanzhong-roam-2027-v6`）；`tests/e2e.mjs` 全量 PASS；`node --check` 通过。
- 更新 `docs/screenshots/mobile-map.png` 与 `mobile-map-card.png` 为紧凑后的布局；README 缓存版本、测试计数与说明同步；SW 缓存名升级为 `guanzhong-roam-2027-v6`。

## 实现备注

- 全局表单样式给 `input[type='search']` / `select` 设了 `min-height: 46px`，会盖过较小的 `height`；手机端地图控件需同时显式设置 `min-height: 30px`，工具条高度才真正从 157px 降到 113px。
- 工具条换行依赖 flex 基准尺寸：城市下拉用 `flex: 0 1 44%`（基准 44%）保证第 1 行放不下城市，第 2 行放不下搜索框；≤400px 时搜索框改为 `flex: 1 1 118px`，使 320px 下搜索框与地点按钮仍同排（否则基准 140px 会把地点按钮挤到第 4 行）。
- `.map-count` 保持 `margin-left: auto` 靠右；`.map-benefit-tools` 在手机端仍为 `display: contents`，子项通过 `order` 参与工具条换行。

## 验证记录（2026-12-19）

- **390×844 真实高德实测**（本地 `server.js` + 本机配置，不读取或输出凭据）：
  - 正常状态：`.mobile-top` 44px；`.map-toolbar` top 50 / bottom 163 / 高 113px（3 行：模式+计数 32px、城市+状态 30px、搜索+地点 30px）；图例折叠按钮 60×32px 位于 top 700 / bottom 732，`#map-legend` 无布局盒（`display: none`）；地图净露出 163→700 约 537px；无横向溢出。
  - 点按「图例」：`aria-expanded="true"`、文案「收起图例」，面板 374×87px（top 609 / bottom 696），5 行完整、无横向溢出、不遮工具条；再次点按恢复折叠（`aria-expanded="false"`、文案「图例」、高度 0）。
  - 设置家 + 我的位置后：工具条 174px（top 50 / bottom 224），地点栏 364×57px 完整可见；地图净露出 224→700 约 476px。
  - 控制台 / 页面错误 0。
- **320×640 真实高德实测**：顶栏 44px、工具条 113px（top 50 / bottom 163）、无横向溢出；折叠按钮 60×32px 位于 top 496 / bottom 528；展开图例 304×87px（top 405 / bottom 492），5 行完整。修复前工具条在 320px 为 147px（地点按钮被挤到第 4 行），调整搜索框 `flex-basis` 为 118px 后为 113px。
- **桌面 1440×1000 真实高德实测**：`.mobile-top` 与折叠按钮 `display: none`；图例常驻 305×123px（top 833 / bottom 956，right 1424），5 行完整；其余地图与页面未变。
- **自动化测试**：`node tests/dataset.test.js` PASS（含 `sw.js` 缓存名 `guanzhong-roam-2027-v6`）；`node tests/core.test.js` PASS（42 项）；`node --check assets/app.js`、`node --check sw.js` 通过；`node tests/e2e.mjs` 全量 **381 项检查全部通过（TOTAL 381 FAILED 0）**，新增断言覆盖：其他移动页顶栏 56px、地图页顶栏 44px / 工具条 ≤118px、折叠按钮默认态与 `aria-expanded`、展开图例 5 行且不遮工具条、再次收起、设置家后工具条 ≤182px、320px 折叠/展开/收起全流程。
- **截图与发布**：按实测重拍 `docs/screenshots/mobile-map.png`（390×844，家与我的位置 + 地点栏，图例收起）与 `docs/screenshots/mobile-map-card.png`（大唐芙蓉园预览卡）；`sw.js` 缓存名升级为 `guanzhong-roam-2027-v6`；README 同步。
