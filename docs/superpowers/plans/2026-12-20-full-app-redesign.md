# 全站重设计实现计划：一册摊开的手帖

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按已批准的「一册摊开的手帖」重做景点详情、权益清单与漫游地图，统一五个页面与主要弹层的册页语法，同时保持数据口径、功能、无障碍与离线能力不变。

**Architecture:** 零构建静态站。只改 `assets/app.js` 的渲染函数与 `assets/styles.css` 对应分段，保留全部 DOM ID、表单字段、`data-action`、`localStorage` 结构与交互逻辑；`tests/e2e.mjs` 继续用高德/定位测试替身做桌面、移动与 320px 回归。

**Tech Stack:** 原生 HTML / CSS / 经典脚本；Node.js 运行 `tests/dataset.test.js`、`tests/core.test.js` 与 Playwright 驱动的 `tests/e2e.mjs`；高德 JS API 仅地图页联网加载。

**Spec:** `docs/superpowers/specs/2026-12-20-full-app-redesign.md`（306 行，已批准，本计划按 §1–§11 逐项落地）

## Global Constraints

- 不新增框架、构建步骤、运行时依赖、图片素材或字体文件；不新增网络请求。
- 数据只在 `localStorage['guanzhong-roam-v1']`，`schemaVersion` 保持 `1`，`catalogVersion` 保持 `2027.3`；UI 状态只存内存，不新增持久化字段。
- 不改 `assets/data.js`、`assets/core.js`、`assets/coords.js` 的数据与统计口径；年卡统计、待用免费价值、自动推荐、行程金额只算 100 项年卡权益，免费开放（201–212）与付费参考（301–312）不计入。
- 不读取、不打印、不暂存、不提交 `assets/map-config.js`；禁止 `git add -A`、`git add -f assets/map-config.js`；只按路径暂存本计划涉及的文件。
- 景点只保留 `bestMonths`，界面只写月份与「本月」，不出现「季节 / 当季 / 春秋」文案。
- 所有动态文本进入 HTML 前必须经 `esc()` / `Core.escapeHTML`；损坏或非法导入不得覆盖现有状态。
- 保留 `#sheet-title`、`#usage-heading`、`.detail-banner`、`.detail-facts`、`.detail-rule`、`.usage-panel`、`.plan-add`、`.detail-note`、`.ledger-row`、`lt-*` 12 列语义、`#benefit-filter-toggle`、`#map-filter-toggle`、图钉 `map-pin--*` 类及现有 `data-action` / `aria-*` 语义。
- 不主动推送；不执行 git push，除非用户在当次对话明确要求。
- 保留 `prefers-reduced-motion`、`:focus-visible`、`file://` 下字体回退且不注册 Service Worker 的现有行为；新增展开/折叠/题签过渡只做 150–200ms 透明度或位移。
- 每个任务先让新增/修改的测试失败，再改实现，再复跑通过后本地提交；提交只 `git add <明确文件>`。

## Review Focus（最易遗漏的 5 个风险与测试归属）

| 风险 | 必须保住的输入 / 失败点 | 回归归属 |
| --- | --- | --- |
| 1. 320px 内容溢出与截断 | 超长景点名、补贴票/付费参考长类型标签、长规则在 320px 完整可读；详情概况仍 2×2，无资料表 | Task 1：`e2e` 320px 详情块；Task 2：`e2e` 320px 权益/筛选/二维表块 |
| 2. 参考景点分支漏字段 | 免费 201–212 与付费 301–312 无年卡字段，不逐个显示「— / 不限」；仍显示编号、简称、别名、城市/区县、类别、月份、预约/提示，票根写「非年卡权益 · 不计入」，无年卡统计入口 | Task 1：`e2e` 免费/付费详情独立上下文；不改 `core.test.js` 统计口径 |
| 3. 地图空态 / 失败 / 离线与高德标识 | 无 Key、加载失败、离线回退、筛选无结果仍可用；高德 logo/版权/审图号恢复默认显示且不被纸边遮挡；底图调用浅色样式 | Task 3：`e2e` 地图主流程、回退/未配置/离线上下文、`__mapStub.maps[0].opts.mapStyle`、标识计算样式 |
| 4. 筛选 / 二维表空结果与状态复位 | 筛选无结果空态、清空恢复 124、离页重置、二维表 sticky 首列与分组排序、本月 41 项；移动端筛选默认收起、320px 两列下拉 | Task 2：`e2e` 权益筛选/空态/二维表/320px 块；Task 3：`e2e` 地图筛选/空态/离页块 |
| 5. XSS、损坏导入与动态文案 | 备注/标题/昵称中的 HTML 原样文本化；损坏 JSON、超次、非法备份失败且状态不变；新增可见文案不超出字体子集、不写错口径 | Task 1/4：`e2e` XSS 备注与弹层；Task 5：`tests/core.test.js`、`tests/dataset.test.js`、导入/迁移 e2e 块与字体体积断言 |

## 文件结构

- `assets/app.js`：仅改渲染函数与少量 UI 辅助；不改事件委托、存储、统计调用。
  - 详情：`sheetHeadHTML`、`renderDetailSheet`；删除 `detailFullInfoHTML`。
  - 权益：`renderBenefits`、`renderBenefitResults`、`ledgerRowHTML`（如需）、`benefitMatrixHTML`（仅必要包装）。
  - 地图：`renderMapPage`、`mapPreviewInnerHTML`、`renderTripCard`（仅必要视觉包装）、`renderMapFallback`、`initMapPage`。
  - 页面/弹层：`renderHome`（题注）、`renderTrips`、`renderMe`、`confirmAction`。
- `assets/styles.css`：在现有「册页 / 权益 / 详情 / 地图 / 弹层 / 响应式」分段就地改写，不把覆盖规则追加到文件末尾。
- `tests/e2e.mjs`：更新详情、权益、地图的结构与视觉断言；保留全部行为断言。
- `tests/dataset.test.js`：SW 缓存名升到 v16；字体体积/许可断言保留。
- `sw.js`：`CACHE_NAME` 从 `guanzhong-roam-2027-v15` 升到 v16。
- `README.md`：同步版本、e2e 项数、重设计摘要与截图说明。
- `docs/screenshots/`：重拍桌面与移动端页面/弹层截图。
- 不改：`index.html`（本轮无需结构调整）、`assets/data.js`、`assets/core.js`、`assets/coords.js`、`assets/map-config.js`、`assets/fonts/*`（仅确需新字形时按 §5.1 重新子集化）。

### 测试环境

- Node：`C:\Users\Administrator\.config\opencode\tools\node\node.exe`（下文简写 `node`）。
- e2e 前建立 junction（已存在则跳过）：
  `cmd /c mklink /J tests\node_modules "C:\Users\Administrator\.config\opencode\node_modules"`
- 启动本地服务：`node server.js --port 4173`（另开终端），再运行 `node tests/e2e.mjs`。
- 每任务语法检查：逐条运行 `node --check assets/app.js`、`node --check tests/e2e.mjs`、`node --check sw.js`（PowerShell 不支持 `&&` 连接符）。

---

## Task 1：景点详情重做为「一页条目」

**Files:**
- Modify: `assets/app.js`（`sheetHeadHTML` 约 3169、`detailFullInfoHTML` 约 3273、`renderDetailSheet` 约 3312–3576）
- Modify: `assets/styles.css`（详情分段约 3094–3594 与响应式详情规则）
- Test: `tests/e2e.mjs`（详情约 999–1096、移动详情 2382–2413、320px 详情 2491–2503、免费约 2840–2874、付费约 2930–2958）

**Interfaces:**
- `sheetHeadHTML(kicker, title, wide, opts)`：新增可选第 4 参数；`opts.afterTitleHTML` 插在 `#sheet-title` 之后、仍在 `.sheet-head-copy` 内；`opts.folio` / 默认兼容旧两/三参调用（Task 4 再统一 folio 类）。
- 删除 `detailFullInfoHTML`；新增内部辅助 `detailCitationHTML(a, freeOpen, paidOpen)`，返回 `<p class="detail-citation">第 012 号 · 简称 … · 又称 …</p>`（简称缺失显示 `—`；别名缺失省略「又称」段；全部 `esc()`）。
- `renderDetailSheet()` 输出结构：
  - `sheetHeadHTML(kicker, a.name, false, { afterTitleHTML: detailCitationHTML(...) })`
  - `.detail-intro`：`.detail-blurb` 导语 + `.detail-kind-seal`（权益类型印）+ `.detail-tags` 标签行
  - `.detail-layout` > `.detail-main`（`.detail-banner` 票根 → `.detail-facts` 批注格 → `.detail-rule` 引文 → `.usage-panel` 盖章区 → `.log-panel` 打卡台账）与 `.detail-aside`（`.history-panel` 入园/到访历史 → `.plan-add` → `.detail-note`）
  - 结尾 `sheetFootHTML()`；不再出现 `.detail-fullinfo`、`.detail-info-grid`、`detailFullInfoHTML` 或「完整资料」标题。
- 18 项年卡字段落位：编号/简称/别名→ `.detail-citation`；名称→ `#sheet-title`；权益类型→ `.sheet-kicker`/`.detail-kind-seal`；城市/区县/等级/类别→ `.sheet-kicker`（并在 `.detail-facts` 城市项重复）；参考门票/卡内价/单次省→ `.detail-banner`；限次/预约/适宜月份→ `.detail-facts`；规则/提示→ `.detail-rule`；标签→ `.detail-tags`；简介→ `.detail-blurb`。
- 参考景点（201–212 / 301–312）：票根第一格参考价、第二格 `非年卡权益` / `不计入`、第三格 `已到访 N 次`；`.detail-facts` 显示城市/性质/预约提示/推荐月份；不出现 `卡内价`、`单次省`、`限 1 次` 等年卡字段表；`.usage-panel` 保留「已到访 N 次」，无「还剩」；共用 `.detail-layout` 双栏结构。
- 布局断点：≥1120px 主栏 + 边栏双列；960–1119px 双列且边栏收窄（约 280–320px）；≤959px 边栏落到主栏下方单列；≤720px 概况 2×2。

**Steps:**
- [ ] 1.1 在 `tests/e2e.mjs` 改写详情断言：
  - 断言 `document.querySelector('.detail-fullinfo')`、`.detail-info-grid` 均不存在，`#sheet` 文本不含「完整资料」；同时逐项断言年卡 5 的 18 项值仍出现在规定的落位元素（题注含 `第 005 号` / `简称 秦岭野生动物园` / `又称 野生动物园`，kicker 含 `西安` `长安区` `4A` `亲子乐园`，`.detail-kind-seal` 含 `免费权益`，`.detail-banner` 含 `¥80` `免费` `+¥80`，`.detail-facts` 含 `免费 · 限 1 次`、`需提前 1 天预约`、`4–5、9–10 月`，`.detail-rule` 含 `法定节假日不可用`，`.detail-blurb` 含 `秦岭脚下`，`.detail-tags` 含 `动物` `亲子` `车行区`）。
  - 断言 1440px 下 `.detail-layout` 内 `.detail-main` 与 `.detail-aside` 并排（顶边差 ≤2px 且 aside 在右）；暂设视口 1024px 复测双列且无溢出、边栏宽度小于主栏；暂设 900px 断言 aside 顶边 ≥ main 底边；恢复 1440px。
  - 移动 390px：断言 `.detail-layout` 单列、`.detail-facts` 2×2、无 `.detail-info-grid`、无横向溢出；保留 `.plan-add` / `.detail-note` 默认收起、键盘展开、重渲染保持、`.detail-note` 文案与按钮触控 ≥44px。
  - 320px：原 `.detail-info-grid` 单列断言改为断言 `.detail-citation`、`.detail-rule`、`.detail-facts` 与更新后票根在 320px 内完整、无横向溢出（保留原规则文本与弹层边界断言）。
  - 免费景点：原 18 项 `fullPairs` 断言改为 `.detail-fullinfo` 不存在、题注含 `第 201 号` / `简称 陕西历史博物馆` / `别名 陕历博`，`.detail-kind-seal` 含 `免费开放景点`，票根含 `免费` + `非年卡权益` + `不计入` + `已到访` 且不含 `¥`，facts 含 `西安 · 雁塔区` `博物馆` `全年` 与预约提示，无「还剩」；保留「已到访 2 次」「官方小程序」「周一闭馆」等既有行为断言。
  - 付费景点：原 18 项断言改为无 `.detail-fullinfo`、题注含 `第 301 号` / `简称 兵马俑` / 别名，`.detail-kind-seal` 含 `付费景点（参考）`，票根含 `¥120` + `非年卡权益` + `不计入`，facts 含 `西安 · 临潼区` `5A` `博物馆` `全年`，规则/提示含 `官方公告` 与 `参考提示`，保留不限次到访与统计不变的断言。
  - 保留 XSS 备注、删除确认、`.detail-note`/`.plan-add` 折叠状态、焦点与关闭回焦等既有断言。
- [ ] 1.2 运行 `node tests/e2e.mjs`，确认新增断言因仍存在 `.detail-fullinfo` / 单列布局 / 旧票根而失败（记录失败项；不要改实现后再补测试）。
- [ ] 1.3 实现详情：
  - 在 `assets/app.js` 扩展 `sheetHeadHTML` 支持 `opts.afterTitleHTML`；删除 `detailFullInfoHTML`；按上述 Interfaces 重组 `renderDetailSheet`，保留所有表单 ID、`data-action`、`aria-labelledby`、折叠状态读取与参考分支。
  - 票根、批注格、引文、盖章区、历史/打卡/加入行程/须知按册页语义调整类名与层级；打孔虚线、缺口、朱砂小印只用 CSS。
  - 在 `assets/styles.css` 详情分段就地重写样式：≥1120 双栏、960–1119 窄边栏、≤959 单列、≤720 2×2；新样式无横向溢出，保留现有 `.notice` 警告与表单样式，不改变字段密度与触控尺寸。
- [ ] 1.4 逐条运行 `node --check assets/app.js`、`node --check tests/e2e.mjs`，再运行 `node tests/e2e.mjs` 至全部通过；确认 e2e 截图中 `docs/screenshots/desktop-detail.png`、`mobile-detail.png` 已按新结构生成。
- [ ] 1.5 提交：`git add assets/app.js assets/styles.css tests/e2e.mjs docs/screenshots/desktop-detail.png docs/screenshots/mobile-detail.png`（截图若由后续任务统一提交，可只加前三项）；`git commit -m "feat: 景点详情重做为册页条目"`。

---

## Task 2：权益清单重做为「台账页」

**Files:**
- Modify: `assets/app.js`（`renderBenefits` 约 1288–1343、`renderBenefitResults` 约 1172–1242；必要时 `ledgerRowHTML` / `benefitMatrixHTML` 仅加包装类）
- Modify: `assets/styles.css`（权益分段约 2036–2860、响应式权益规则约 5200–5500）
- Test: `tests/e2e.mjs`（桌面权益约 668–997、移动权益 2320–2381、320px 权益 2459–2490）

**Interfaces:**
- `renderBenefits()` 外层返回 `<div class="page page--ledger"><div class="ledger-sheet">`，内含 `.page-head`（新增 `.page-kicker`：「第 03 册 · 权益台账」）、`.filters`、`#benefit-announcer`、`#benefit-results`、`.scope-strip`；所有既有 ID 与 `.filters[data-filters-open]` 结构、筛选下拉、`#benefit-filter-toggle`、`#benefit-filter-chips` 保持不变；不新增桌面城市「册脊」索引，沿用筛选下拉与已选条件书签。
- `renderBenefitResults()` 保留 `.filter-bar[data-result-count]`、`.filter-summary-main`、`.filter-summary-sub`、`.filter-bar-actions`、`.view-switch`、`.ledger-table-wrap`、`.ledger-table`、`.ledger-matrix-wrap`、`.ledger-matrix`、空态 `.empty-state--ledger`；摘要仍为两层（主层结果数与构成，次层待用免费价值与已记录次数）。
- 12 列语义与 `th.lt-id` + 11 个 `td.lt-*` 不变；移动端 `.ledger-row` 仍是 grid 卡片结构，全部 12 项字段可见。
- 本月视觉：`.ledger-row.is-season > th.lt-id` 左侧 3px 金线（`inset 3px 0 0 var(--gold)`）；只染 `td[data-label="适宜月份"]`（`.lt-months`）暖金底；`.season-flag` 改纸色印章（细边框、小圆角、朱砂/金色墨），不再整行铺金或斑马纹。

**Steps:**
- [ ] 2.1 更新 `tests/e2e.mjs`：
  - 新增台账纸面断言：`.ledger-sheet` 存在且同时包含 `.page-head`、`.filters`、`#benefit-results`、`.scope-strip`，`.page-kicker` 为 `第 03 册 · 权益台账`；桌面 `.filters` 与 `#benefit-results` 之间无卡片式外框（检查 `.ledger-sheet` 的子块无多重圆角/阴影可只断言结构，不脆弱绑定像素）。
  - 保留 12 列表头、`lt-*` 类名、行键盘 Enter/空格、名称按钮、城市/类别/等级/预约/关键词筛选、空态、清空恢复 124、announcer、摘要两层、对比度 ≥4.5、搜索框边距与 6 个移动端筛选下拉两列断言。
  - 改写旧「4px 金条 + 暖金底整行 + 实心金色胶囊」断言：读取 `.ledger-row.is-season` 的 `th.lt-id`、`td[data-label="适宜月份"]`、`.season-flag`；断言编号格 `boxShadow` 含 `3px`、月份格 `backgroundImage` 含 `linear-gradient`、徽标文本 `本月`、徽标 `borderStyle === 'solid'` 且 `borderRadius <= 4px`、`backgroundImage === 'none'`；保留 41 个 `.is-season` 行与「非本月不高亮」断言；继续断言结果区不含「春秋」。
  - 移动 390px 新增：首张 `.ledger-row` 为 grid、`borderLeftWidth >= 1px`（账页侧线）、`borderTopLeftRadius <= 2px`，12 项字段仍完整、卡片高度仍 ≤260px；二维表未设家 2 列、设家 8 列、sticky 首列/角落与内部横向滚动断言保留。
  - 320px：保留无溢出、筛选默认收起、展开 6 下拉两列、规则/月份完整、付费参考长标签可见、二维表内部滚动断言，并确认边线/紧凑卡片改动未导致溢出。
- [ ] 2.2 运行 `node tests/e2e.mjs`，确认新台账结构 / 本月视觉 / 移动卡片断言失败。
- [ ] 2.3 实现：
  - `renderBenefits` 加 `.page--ledger`、`.ledger-sheet`、`.page-kicker`；筛选条与摘要保留现有可交互节点，只调整容器与装饰类。
  - `renderBenefitResults` 摘要结构与文案保持不变，仅按需加台账题注包装类（不破坏 `.filter-summary-main/.filter-summary-sub`）。
  - `assets/styles.css` 权益分段就地重写：同一张连续纸面、去嵌套卡片/阴影/斑马纹；筛选书签、摘要题注、12 列台账横线、册脊左边线、本月只在月份格与行首细线；移动卡片改为左侧细墨线台账纸条；二维表并入同一纸面并保留 sticky 与折/免/付标签；同步桌面/移动/320 响应式规则。
- [ ] 2.4 运行语法检查与 `node tests/e2e.mjs` 全通过；确认 `desktop-benefits.png`、`desktop-benefits-matrix.png`、`mobile-benefits.png`、`mobile-benefits-matrix.png` 更新。
- [ ] 2.5 提交：`git add assets/app.js assets/styles.css tests/e2e.mjs docs/screenshots/`（仅本任务实际改动的截图）；`git commit -m "feat: 权益清单改为台账页"`。

---

## Task 3：漫游地图重做为「折页地图」

**Files:**
- Modify: `assets/app.js`（`renderMapPage` 约 1888–1955、`mapPreviewInnerHTML` 约 2301–2371、`renderTripCard` 约 2385–2410、`renderMapFallback` 约 2460–2500、`initMapPage` 约 2780–2856）
- Modify: `assets/styles.css`（地图分段约 6180–7667；删除 6845–6852 的高德标识隐藏规则；按地图分段就地重写）
- Test: `tests/e2e.mjs`（地图主流程约 333–666、移动地图约 2154–2280、320px 地图约 2504–2580、回退/未配置/离线上下文）

**Interfaces:**
- `renderMapPage()` 外层保持 `.map-page[data-map-mode][data-filters-open]` 与唯一 `h1.visually-hidden`「漫游地图」；新增 `.map-sheet` 纸边包裹 `.map-toolbar`、`.map-stage`；保留 `#map-stage`、`#map-canvas`、`#map-loading`、`#map-fallback`、`#map-empty`、`#map-dock`、`#map-card`、所有 select/button/input ID 与 `data-action`。
- `.map-toolbar` 内新增 `.map-toolbar-title`（小字「漫游地图」）与 `.map-primary-filters`（`#map-city` + `#map-search`，桌面 ≥960px 常驻题签；<960px 由 `.map-page[data-filters-open="false"] .map-primary-filters` 隐藏，展开时位于 `#map-filter-panel` 上方成为筛选首行）。
- `#map-filter-panel` 继续承载 5 个筛选下拉（等级/类别/权益类型/使用状态/预约要求），`syncMapFilterUI` 的 `panel.hidden` 与 `aria-expanded` / `aria-controls` 逻辑不变；桌面收起面板时城市与搜索仍可见。
- 地图模式按钮保留 `.map-mode-btn.is-active` 与 `aria-pressed`；当前模式用朱砂下划线（`border-bottom: 2px solid var(--cinnabar)`），不再用胶囊底。
- 高德初始化：`new AMap.Map(canvas, { zoom: 5, center: [108.9, 34.2], viewMode: '2D', resizeEnable: true, mapStyle: 'amap://styles/whitesmoke' })`；不叠纸色滤镜；不新建/搬动 logo、版权、审图号 DOM；纸感只由图廓/题签/dock/印章承担。
- 删除 `#map-canvas .amap-logo/.amap-copyright/.amap-mcode { display:none !important; ... }` 规则；不改 SDK 标识默认位置，纸边/题签不覆盖它们。
- 图钉 HTML 类与尺寸/区域色/等级字/折·免·付角标/✓×/本月光环数据不变，只改 `.map-pin*` 视觉为纸色外环 + 墨线内圈印章。
- dock、图例、家菜单、定位保持现有 DOM/aria/键盘行为；预览卡保留 `.map-card-title`、`.map-card-kicker`、`.map-card-benefit`、`.map-card-season`、`.map-card-distance`、`.map-card-rule`、`.map-card-price`、`.map-card-actions` 及原有按钮/链接。
- `mapPreviewInnerHTML` 文案保持现有口径（参考景点「非年卡权益」、规则行、月份、距离、近似坐标提示）；若仅新增装饰包装不得改变 `innerText` 语义。
- 加载/回退/空态沿用 `.map-loading`、`.map-fallback-card`、`.map-fallback-seal`、`.map-empty-card`，CSS 改为纸色图版 + 印章；`renderMapFallback` 若加装饰类需保留所有重试/去行囊按钮 `data-action`。

**Steps:**
- [ ] 3.1 更新 `tests/e2e.mjs`：
  - 高德标识：将「被样式隐藏」改为断言注入 `#map-canvas` 的 `.amap-logo/.amap-copyright/.amap-mcode` 计算样式 `display !== 'none'`、`visibility !== 'hidden'`、`opacity !== '0'`；保留无自有归因行、无 `.map-attribution`/`#map-pickbar`、无点聚合断言。
  - 增加 `mapStyle` 断言：`window.__mapStub.maps[0].opts.mapStyle === 'amap://styles/whitesmoke'`，构造次数仍为 1。
  - 增加 `.map-sheet` / 纸边断言：桌面 1440px 时 `#map-stage` 与 `.map-page` 左右/上/下间隙均在 12–18px 内；移动 390px 与 320px 间隙在 6–9px 内；`.map-toolbar-title` 文本为「漫游地图」；当前 `.map-mode-btn.is-active` 的 `borderBottomWidth === '2px'` 且颜色非透明。
  - 桌面筛选：重写原 539–540 / 551–552 / 663–664 中「收起后城市与搜索隐藏」的断言为：面板收起时 `#map-filter-panel.hidden === true`，但 `#map-city`、`#map-search` 在桌面仍可见且位于题签单行内（`toolbar.height <= 64px`）；展开后 `#map-filter-panel` 可见且 5 个下拉呈网格、不溢出；选项数组/组合筛选/计数/清空/离页重置断言全部保留。
  - 移动 390px：保留折叠态 `#map-city`/`#map-search` 隐藏、`toolH <= 60`、图例/家/定位纯图标纵向 dock 断言；展开筛选后新增断言 `.map-primary-filters` 可见且位于 `#map-filter-panel` 上方（首行），无横向溢出；320px 同样验证展开首行与面板不溢出。
  - 预览卡：保留翠华山/武当山/近似坐标/打卡同步/导航链接/最高可省/规则/月份/距离断言；新增 `.map-card` 在移动端不溢出且关闭按钮 ≥44px（若现有断言未覆盖），图钉 124 个及折 8/免 12/付 12 计数断言保留。
  - 回退/未配置/离线/加载上下文：保留原有可重试、去行囊、纸色占位行为断言；新增 `.map-fallback-card` / `.map-loading-seal` / `.map-empty-card` 存在且无横向溢出。
- [ ] 3.2 运行 `node tests/e2e.mjs`，确认因缺少 `.map-sheet` / `mapStyle` / 高德标识仍为 `display:none` / 桌面城市搜索仍收起等失败。
- [ ] 3.3 实现：
  - 改 `renderMapPage`：包 `.map-sheet`，题签新增 `.map-toolbar-title`，把城市/搜索移入 `.map-primary-filters` 并放在 `#map-filter-panel` 之前，保留所有 ID/aria/data 属性与 5 个下拉顺序；行程模式工具保持 `#map-trip-tools`。
  - 改 `initMapPage` 加 `mapStyle: 'amap://styles/whitesmoke'`；检查 `mapPreviewInnerHTML` / `renderTripCard` / `renderMapFallback` 仅做必要装饰包装，不动交互。
  - 改 `assets/styles.css`：删除 6845–6852 隐藏高德标识的规则；在地图分段就地重写纸边（桌面 14px、移动 7px）、四角册页角标、图廓与题签、模式页签下划线、桌面筛选常驻与移动筛选首行、印章式图钉（保留尺寸与颜色变量）、右侧竖向书签 dock、纸色图例、纸色地点卡（顶部朱砂细线，与详情票根/引文同一行文）、纸色加载/空态/回退；同步移动与 320px 响应式。
- [ ] 3.4 运行语法检查与 `node tests/e2e.mjs` 全通过；确认 `desktop-map.png`、`mobile-map.png` 等地图截图更新（真实高德底图截图可在 Task 5 用本机凭据刷新，过程中不打印凭据）。
- [ ] 3.5 提交：`git add assets/app.js assets/styles.css tests/e2e.mjs docs/screenshots/`（仅本任务截图）；`git commit -m "feat: 漫游地图改为折页地图"`。

---

## Task 4：册页语法与弹层轻统一

**Files:**
- Modify: `assets/app.js`（`renderHome` 约 830–880、`renderTrips` 约 1503–1533、`renderMe` 约 1649–1657、`sheetHeadHTML` 约 3169、`confirmAction` 约 3102–3134；不重排 `renderPlanEditorSheet` / `renderRouteAdoptSheet` 表单布局）
- Modify: `assets/styles.css`（页头/hero/页脚/卡片阴影/章节标题约 1010–1300、弹层 2861–3160、编辑器 3595–3880、路线采用、确认框、toast、响应式）
- Test: `tests/e2e.mjs`（页头/空态/弹层焦点与几何、编辑器 1098–1260、确认框 1071–1090、toast、移动端编辑器 2415–2436）

**Interfaces:**
- 统一页头片段：`.page-head` 内 `.page-head-copy` 顶部新增 `<p class="page-kicker">第 0X 册 · 主题</p>`，后接现有 `.page-title`（保留 `.title-seal`）与 `.page-lead`；册号：总览 `第 01 册 · 总览`（hero 内 `.hero-kicker` 保留原文并统一字体/线）、地图题签事务已在 Task 3 完成、权益 `第 03 册 · 权益台账`（Task 2）、行程 `第 02 册 · 行程手帖`、行囊 `第 04 册 · 我的行囊`。
- `sheetHeadHTML` 输出 `.sheet-inner ... sheet-inner--folio`；`confirmAction` 的 `.confirm-inner` 加 `.confirm-inner--folio`；编辑器与路线采用不新增 DOM 步骤、不移动双列选择器，只共享排版视觉。
- 页脚 `.site-foot` 文案保持「关中漫游册 · 私人使用手帖 · 非官方应用」与现有说明；不删口径声明。

**Steps:**
- [ ] 4.1 在 `tests/e2e.mjs` 增加/调整断言：
  - 行程页 `.page-kicker` 文本为 `第 02 册 · 行程手帖`，行囊页为 `第 04 册 · 我的行囊`；首页 `.hero-kicker` 仍含 `西安旅游集团 · 2027 版关中平原主题卡`；三页 `.page-head` 与首页均保留标题、导语、主动作且无横向溢出。
  - 新建/编辑行程弹层、路线采用弹层：`.sheet-inner.sheet-inner--folio` 存在；`.sheet-head` 下边线可见（`borderBottomStyle === 'solid'` 且宽度 ≥1px），标题/关闭按钮/焦点/键盘 Trap 与所有原有表单断言保留。
  - 确认框：`.confirm-inner.confirm-inner--folio` 存在，`.confirm-mark` 为小圆角印章（`borderRadius <= 4px`），取消/确认焦点与点击外关闭行为保留；toast 文本与 `role=status` 行为保留。
  - 首页/行程/行囊触控按钮仍 ≥44px（如已有断言则保留）、卡片无异常重叠；保留 `.home-grid`、`.city-shelf`、`.plans-section`、`.routes-section`、`.me-columns`、`.scope-panel` 等结构与功能断言。
- [ ] 4.2 运行 `node tests/e2e.mjs`，确认新增 `.page-kicker` / `.sheet-inner--folio` / `.confirm-inner--folio` / 边线断言失败。
- [ ] 4.3 实现：
  - `renderTrips`、`renderMe` 补 `.page-kicker`（如 Task 2 已加权益则保持一致）；`renderHome` 仅按需补统一类名，不改 hero/票根/十城翻册布局。
  - `sheetHeadHTML` 加 `sheet-inner--folio`；`confirmAction` 加 `confirm-inner--folio`。
  - `assets/styles.css` 就地收口：页头/hero/页脚/章节标题/导语/按钮/横线统一；卡片阴影减一档、边框改横线或极浅底，但保留票根、行程卡、行囊卡面布局；弹层轻统一 `.sheet-head` 横线与印章、标题字、横线、按钮、确认框与 toast；不改编辑器/路线采用表单密度、双列候选与触控面积；响应式规则同步。
- [ ] 4.4 运行语法检查与 `node tests/e2e.mjs` 全通过；确认 `desktop-home.png`、`desktop-trips.png`、`desktop-me.png`、`desktop-editor.png`、`desktop-route-adopt.png`、`desktop-confirm.png`、`mobile-home.png`、`mobile-trips.png`、`mobile-me.png`、`mobile-editor.png` 更新。
- [ ] 4.5 提交：`git add assets/app.js assets/styles.css tests/e2e.mjs docs/screenshots/`（仅本任务截图）；`git commit -m "style: 统一册页语法与弹层视觉"`。

---

## Task 5：收尾（缓存、字体核对、文档、截图与全量验证）

**Files:**
- Modify: `sw.js`（`CACHE_NAME` v15 → v16）
- Modify: `tests/dataset.test.js`（约 437–439 断言 v16、不再含 v15；443–450 字体体积/许可断言保留）
- Modify: `README.md`（版本记录、e2e 项数、重设计摘要、截图/口径说明）
- Update: `docs/screenshots/*.png`（重拍 `desktop-home`、`desktop-benefits`、`desktop-benefits-matrix`、`desktop-detail`、`desktop-map`、`desktop-trips`、`desktop-me` 及对应移动端；含本次已有的弹层截图）
- 条件修改：`assets/fonts/ma-shan-zheng-sc.woff2`、`assets/fonts/zcool-xiaowei-sc.woff2`（仅当新增展示文案确需子集外字符时，按 spec §5.1 重新子集化，保留 OFL 许可，总大小 <1 MB，并同步 `tests/dataset.test.js` 与 README）

**Interfaces:**
- `sw.js` 缓存名唯一为 `guanzhong-roam-2027-v16`，预缓存列表仍含 `./assets/map-config.js`、`./assets/coords.js` 等全部现有资源，不新增/删除条目。
- `README.md` 测试记录与实际 e2e 项数一致（以最终运行输出为准），版本记录写清 v16 与重设计结果；不改「非官方应用 / 官方小程序为准」口径。

**Steps:**
- [ ] 5.1 先改 `tests/dataset.test.js`：将 `v15` 断言改为 `v16`（并保留「不残留 v14」与新增「不残留 v15」），运行 `node tests/dataset.test.js` 确认失败（`sw.js` 仍为 v15）。
- [ ] 5.2 改 `sw.js` 为 `guanzhong-roam-2027-v16`，运行 `node tests/dataset.test.js` 通过；确认未触碰 `assets/map-config.js`，`git status` 不显示该文件。
- [ ] 5.3 字体核对：确认新增展示文案字符都在现有两份 woff2 子集中（新增册号/台账/题签等用字优先复用现有词）；若确有缺失，只重新子集化现有两份 woff2，保留 OFL 许可、总大小 <1 MB，同步 `tests/dataset.test.js` 体积断言与 `README.md`；不新增字体文件。无需重子集化则记录原因。
- [ ] 5.4 全量回归：
  - 逐条运行 `node --check assets/app.js`、`assets/core.js`、`assets/data.js`、`assets/coords.js`、`sw.js`、`tests/e2e.mjs`、`tests/dataset.test.js`、`tests/core.test.js`（逐项以 `node --check <file>` 执行）。
  - `node tests/dataset.test.js`、`node tests/core.test.js`（57 项不变）
  - 本地起 `node server.js --port 4173`，运行 `node tests/e2e.mjs`，记录最终 TOTAL 与 FAILED（应为 FAILED 0）；确认 320px、移动、桌面、回退/离线、导入失败与 XSS 断言全过。
- [ ] 5.5 截图：通过最终 e2e 重拍标准截图；如本机已配置真实高德凭据，按现有流程重跑真实地图冒烟并更新 `desktop-map.png` / `desktop-map-trips.png` / `mobile-map.png`（不读取、不打印、不提交 `assets/map-config.js`）；若网络不可用，按实际结果在 README 注明并保留未冒充为最新的截图。
- [ ] 5.6 更新 `README.md`：写清 2026-12-20 全站重设计（详情「一页条目」、权益「台账页」、地图「折页地图」、页眉/弹层轻统一、缓存 v16、e2e 最终项数），并同步目录/测试说明中旧的「完整资料」「547 项」等描述；不改数据口径与非官方声明。
- [ ] 5.7 清理：删除 `tests/node_modules` junction 与 `tests/.tmp-e2e/`（若存在），停止 4173 服务；运行 `git status --short` 确认只有计划内文件，`assets/map-config.js` 未修改/未暂存。
- [ ] 5.8 提交：`git add sw.js tests/dataset.test.js README.md docs/screenshots/`（及确需的字体/测试文件）；`git commit -m "chore: 升级缓存至 v16 并同步文档截图"`。
- [ ] 5.9 最终核对 spec §1–§11：功能保留、口径不变、无官方声明删减、字体体积合规、截图与 README 一致；向用户报告验证输出与提交列表，等待是否合并/推送的明确指示。
