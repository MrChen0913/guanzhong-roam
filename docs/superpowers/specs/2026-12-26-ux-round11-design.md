# 第十一轮：全站审计修复与新功能设计

## 目标
将 2026-12-26 全站审计列出的可行项全部落地，同时保持零构建、纯静态、无新依赖、不新增启动时网络请求、不改变 `localStorage['guanzhong-roam-v1']` / `schemaVersion: 1` / `catalogVersion: '2027.3'` / `referenceVersion: '2027.4'` 与 213 项目录口径。

## 范围与取舍

### 落地
1. 全局错误兜底：`window.error` / `unhandledrejection` 显示可关闭的错误条（含刷新按钮），暴露 `RoamApp.reportError`。
2. `#/nearby` 路由的 e2e 直接覆盖。
3. 测试长超时改条件等待（5200 / 3600 → `waitForFunction`）。
4. `index.html` 补 `rel=canonical`、Open Graph、Twitter Card、JSON-LD（WebApplication）；`color-scheme` 改为 `light dark`，`theme-color` 按明暗拆分。
5. PWA 安装引导：监听 `beforeinstallprompt` / `appinstalled`，显示底部安装条（可关闭，记住关闭状态于新键 `guanzhong-roam-install-dismissed-v1`）。
6. 打印：行程页页头加「打印」按钮，`@media print` 隐藏导航 / 页签 / 按钮并简化卡片。
7. 暗色模式：`@media (prefers-color-scheme: dark)` 覆盖 CSS 变量与少量硬编码浅色表面。
8. 分享：详情弹层「分享」按钮 + 行程卡片分享；优先 `navigator.share`，否则复制链接 / 文本；详情分享链接为 `#/benefits?open=<id>` 深链，启动与 hashchange 时解析并打开详情。
9. 全局搜索：书脊底部与移动顶栏入口，`Ctrl/Cmd+K` 快捷键；复用弹层系统（`sheet` 类型 `global-search`），搜索 213 处地点与行程，地点结果点击打开详情。
10. 景点收藏「想去」：独立键 `guanzhong-roam-favorites-v1`（不改主状态 schema）；详情弹层星标切换；权益页快捷筛选新增「我的想去」；我的行囊新增「想去清单」面板。
11. 数据可视化：我的行囊「漫游总账」下方新增月度到访柱状图与城市足迹分布（纯 HTML/CSS，无依赖）。

### 不落地（与既有约束冲突）
- CSS/JS 压缩：违反「零构建」且 GitHub Pages 默认 gzip；保留未压缩源码可维护性。
- 字体子集化：约束不新增字体子集，且无字体工具链；沿用现有两份 woff2。
- 行程天气：需运行时请求外部天气 API，违反零启动网络请求 / 离线优先设计。

## 约束
- 动态文本写入 HTML 前必须经 `esc()`。
- 保留现有 DOM ID / `data-action` / `aria-*` / 键盘 / 焦点恢复 / `prefers-reduced-motion` / `file://` 回退 / 高德版权。
- e2e 既有 880 项断言全部保留并通过，新增断言只增不减。
- `sw.js` 升至 `guanzhong-roam-2027-v26`（`PRECACHE` 保持 15 项）；README 同步。
- 不读取 / 暂存 `assets/map-config.js` 与 `docs/ai-upgrade-check-prompt.md`。
