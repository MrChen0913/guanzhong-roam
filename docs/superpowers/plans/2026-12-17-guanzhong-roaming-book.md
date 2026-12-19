# 关中漫游册 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付一个零依赖、移动端优先、可离线使用的「2027 关中平原主题卡」个人使用手帖。

**Architecture:** 纯静态前端。`data.js` 内嵌 84 项公开整理权益；`core.js` 提供可在 Node 中单测的纯函数；`app.js` 用原生 DOM 渲染并持久化到 `localStorage`；`server.js` 提供本地静态服务与 PWA 能力。

**Tech Stack:** HTML5 / CSS3 / 原生 JavaScript（ES2017，经典脚本，兼容 Node 14 与常青浏览器）/ Node `assert` 测试 / 本地 WOFF2 字体。

**Spec:** `docs/superpowers/specs/2026-12-17-guanzhong-roaming-book-design.md`

## Global Constraints

- 不引入第三方运行时依赖，不请求外部 CDN、图片或 API。
- 数据口径以 84 项公开目录为准，界面显著位置声明“以畅游西安官方小程序为准”。
- 所有渲染到 HTML 的用户输入必须转义。
- 设计 token：松墨 `#102E29`、纸白 `#F4ECDC`、朱砂 `#B8432E`、琉璃黄 `#D8A33E`、石青 `#2E6B5D`、墨字 `#1E2A24`。
- localStorage 键名 `guanzhong-roam-v1`；导出 `schemaVersion: 1`。
- 桌面断点 `>= 960px` 显示左侧书脊导航；移动端显示底部四页签。

## Review Focus

- 同一天对同一 1 次权益重复点击“记一次入园”：第二次应被拒绝并说明“次数已用完”。
- 过期卡或激活日之前的日期：记录入园时不得计入累计省下。
- 行程日期为今天且景区要求提前 1 天预约：应显示“今天已来不及”，而不是“来得及”。
- 导入损坏的 JSON、缺少 `visits` 或伪造景点 ID：应报错且不破坏现有本地记录。
- 备注/昵称包含 `<script>` 或引号：页面不得执行脚本，属性和文本正确转义。

---

### Task 1: 数据与核心规则

**Files:**
- Create: `assets/data.js`
- Create: `assets/core.js`
- Test: `tests/dataset.test.js`, `tests/core.test.js`

**Interfaces:**
- Consumes: 无
- Produces:
  - `CARD_DATA = { meta, cities, attractions, routes }`（`window.CARD_DATA`；Node 通过 `require` 读取）
  - `attraction = { id:number, name:string, shortName?:string, city:string, area:string, grade:string, category:string, tags:string[], gatePrice:number, cardPrice:number, limit:1|3|null, reservationDays:0|1|2, blurb:string, aliases?:string[] }`
  - `route = { id:string, title:string, city:string, theme:string, summary:string, note:string, days:[{ label:string, itemIds:number[] }] }`
  - `RoamCore` 方法：
    - `toDate(iso:string): Date`、`formatDate(date:Date): string`、`addDays(iso:string, days:number): string`、`todayISO(): string`、`weekdayCN(iso:string): string`
    - `expiryDate(activationDate:string, validDays=365): string`
    - `daysRemaining(activationDate:string|null, today:string, validDays=365): number|null`
    - `cardStatus(activationDate:string|null, today:string, validDays=365): 'unactivated'|'active'|'expired'`
    - `usageOf(attraction, visits): { used:number, limit:number|null, remaining:number|null, exhausted:boolean }`
    - `canLogVisit(attraction, state, date:string, today:string): { ok:boolean, reason:string }`
    - `getStats(attractions, visits, cardPrice:number): { totalSaved, totalCardPaid, netGain, recoveryPct, totalVisits, visitedUnique, paidVisits, remainingFreeValue, freeRemainingUses }`
    - `filterAttractions(attractions, filters, visits): attraction[]`（`filters = { query, city, grade, category, benefit, status }`）
    - `getPlanSummary(plan, attractions, today:string, state?): { items: Array<{ attraction, reservation:{ status:'ok'|'late'|'none', latest:string, text:string }, quotaWarning:boolean, expiredWarning:boolean, perVisitSave:number }>, totalSave:number, totalCardCost:number, totalGate:number, stopCount:number, warningCount:number, isPast:boolean, dateLabel:string, daysUntil:number }`
    - `suggestStops(attractions, visits, { city, category, max=3 }): attraction[]`
    - `validateImport(raw:string, attractions): { ok:true, state } | { ok:false, error:string }`
    - `emptyState(cardPrice=200)` / `serializeState(state)`

- [ ] **Step 1: 编写数据完整性测试（先失败）**：断言 84 项、ID 唯一连续、城市恰为 10 个（西安 29、咸阳 7、渭南 7、商洛 7、铜川 4、安康 4、汉中 1、延安 3、运城 12、十堰 10）、免费项 `cardPrice===0 && limit∈{1,3}`、补贴项 `cardPrice>0 && limit===null`、`reservationDays∈{0,1,2}`、路线景点 ID 有效且路线覆盖至少 8 条。
- [ ] **Step 2: 运行 `node tests/dataset.test.js`，确认因缺少数据而失败。**
- [ ] **Step 3: 写入 `assets/data.js`**：按公开整理的 84 项目录逐条录入，附一句具体介绍与别名；写入 8 条精选路线（长安亲子、鄠邑山水、西郊室内、临潼演艺、韩城文史、照金一日、运城黄河古建两日、郧阳山水两日）。
- [ ] **Step 4: 编写核心测试（先失败）**：覆盖日期/到期日/剩余天数、次数用尽、激活日前与到期日后拒绝记录、统计与回本率、五种筛选、预约临界日（今天且需提前 1 天为 late）、过期行程、次数不足警示、推荐排除已用尽项、导入导出往返与损坏输入拒绝。
- [ ] **Step 5: 运行 `node tests/core.test.js` 确认失败；实现 `assets/core.js` 后再次运行，全部通过。**
- [ ] **Step 6: 运行 `node tests/dataset.test.js && node tests/core.test.js` 确认全绿。**

### Task 2: 页面骨架、视觉系统与静态场景

**Files:**
- Create: `assets/fonts/`（下载 `ma-shan-zheng-chinese-simplified-400-normal.woff2`、`zcool-xiaowei-chinese-simplified-400-normal.woff2` 与 `LICENSE.md`）
- Create: `assets/icons/icon-192.png`、`assets/icons/icon-512.png`、`assets/icon.svg`（脚本生成）
- Create: `manifest.webmanifest`、`sw.js`
- Create: `index.html`、`assets/styles.css`
- Create: `assets/app.js`（先搭静态壳与路由，后续任务补交互）
- Create: `server.js`、`start.bat`

**Interfaces:**
- Consumes: `CARD_DATA`, `RoamCore`
- Produces: `window.RoamApp = { state, route, setRoute(name), refresh(), openAttraction(id), openSheet(...), closeSheet(), toast(msg) }`（供后续任务扩展）；`#app` 主容器；`<dialog id="sheet">`；`#toast`。

- [ ] **Step 1:** 下载字体与许可；编写 Node 脚本生成 192/512 PNG 图标（松墨底、朱砂印、纸白“游”字不可用时以纯几何山川图形代替）。
- [ ] **Step 2:** 编写 `index.html`：语义化骨架、内联 SVG 图标集、跳转链接、`noscript` 提示、按顺序加载 `data.js`/`core.js`/`app.js`。
- [ ] **Step 3:** 编写 `assets/styles.css`：设计 token、纸纹、书脊与底部导航、按钮、表单、印章、弹层、响应式；确保 `:focus-visible`、`prefers-reduced-motion`、`min-height: 44px` 触控区。
- [ ] **Step 4:** 编写 `assets/app.js` 静态渲染壳：四个页面头部与空状态，能切换路由并持久化当前页签到 hash（`#/home`、`#/benefits`、`#/trips`、`#/me`）。
- [ ] **Step 5:** 编写 `server.js`（0.0.0.0 可选、默认 4173、无缓存开发头、静态 MIME、`--open` 参数）与 `start.bat`；编写 `manifest.webmanifest` 与 `sw.js`。
- [ ] **Step 6:** 启动 `node server.js`，确认首页 200、字体与脚本 200、无 404。**

### Task 3: 总览页与权益清单交互

**Files:**
- Modify: `assets/app.js`、`assets/styles.css`

**Interfaces:**
- Consumes: Task 1 全部核心方法、Task 2 的 `RoamApp` 壳
- Produces: 渲染函数 `renderHome()`, `renderBenefits()`；状态变更 `saveState()`, `logVisit()`, `undoVisit()`；筛选状态 `ui.filters`；详情弹层。

- [ ] **Step 1:** 实现状态层：读取/校验 localStorage、默认状态、`saveState()`、`todayISO()` 注入、hash 路由、移动端导航同步。
- [ ] **Step 2:** 实现总览页：卷首深松绿主视觉（SVG 山峦、日轮、亭阁）、通关文牒票根（回本环、累计省下、净收益、打卡数、有效期、条码、已回本印章）、激活日期设置入口、下一程卡片、高价值待打卡前三、十城翻册入口。
- [ ] **Step 3:** 实现权益清单：搜索（名称/城市/区域/标签/别名/简介）、城市/等级/类别/权益类型/状态筛选、结果计数与待用免费价值、台账式行渲染、空状态与清空筛选；`/` 聚焦搜索。
- [ ] **Step 4:** 实现景点详情弹层与“记一次入园”表单：日期默认今天、最大今天、备注上限 60 字；校验失败显示原因；成功后更新次数、统计、印章与 toast，并保持弹层刷新；支持删除某条记录（带确认）。
- [ ] **Step 5:** 实现“加入行程”：选择已有行程或新建（名称 + 日期），添加后去重，提示已在行程中。
- [ ] **Step 6:** 用浏览器手动验证：筛选组合、记一次入园、次数用尽提示、刷新后数据保留、无控制台错误。**

### Task 4: 行程手帖与我的行囊

**Files:**
- Modify: `assets/app.js`、`assets/styles.css`

**Interfaces:**
- Consumes: `getPlanSummary`, `suggestStops`, `validateImport`, `emptyState`, `serializeState`
- Produces: `renderTrips()`, `renderMe()`, `openPlanEditor(planId|null, preset)`, `openRouteAdopt(routeId)`, `exportData()`, `importData(file)`, `resetData()`。

- [ ] **Step 1:** 实现行程列表：按日期升序显示未来行程、已结束置后；卡片显示倒计时/今天/已结束、景点顺序、预约状态（来得及/今天必须约/已来不及）、次数与有效期警示、预计省下/补差、编辑与删除。
- [ ] **Step 2:** 实现灵感路线：8 条路线手帖卡，按天显示连线站点；采用时弹出日期与名称确认，默认下周六；保存后跳到行程页并打开新行程卡片。
- [ ] **Step 3:** 实现行程编辑器（新建/编辑共用）：名称、日期、城市、偏好；“按偏好挑 3 处”调用 `suggestStops` 填充；可搜索勾选/取消景点；已选列表可移除；保存校验至少 1 处、日期必填；删除行程需确认。
- [ ] **Step 4:** 实现我的行囊：激活日期/昵称/卡价表单并保存；到期日与状态；总账四项；入园记录按日期倒序时间线（含删除）；导出 JSON 下载；导入文件（错误提示且不破坏原数据，成功替换并刷新）；清空需二次确认；数据口径与版本说明。
- [ ] **Step 5:** 浏览器验证：采用路线、修改日期触发预约提示变化、新建手动行程、编辑移除站点、导出文件、导入错误与成功、清空恢复初始状态。**

### Task 5: 收尾、离线、可访问性与回归

**Files:**
- Create: `README.md`
- Test: `tests/core.test.js`、`tests/dataset.test.js`（补边界）
- Modify: 根据截图与检查结果微调 `assets/styles.css`、`assets/app.js`

**Interfaces:**
- Consumes: 前面全部
- Produces: 可交付版本与验证记录

- [ ] **Step 1:** 检查弹层焦点（打开聚焦首个控件、Tab 循环、Esc 关闭、关闭后恢复焦点）、滚动锁定、按钮 aria-label、对比度与 `prefers-reduced-motion`。
- [ ] **Step 2:** 浏览器截图审查桌面 1440px 与移动 390px：总览、清单、行程、我的、详情弹层；修正溢出、错位、文字截断与视觉噪声。
- [ ] **Step 3:** 注入脚本/引号昵称与备注，确认无脚本执行且显示为纯文本；导入损坏文件确认原数据保留。
- [ ] **Step 4:** 运行 `node tests/dataset.test.js && node tests/core.test.js`，确认全部通过；检查浏览器控制台零错误。
- [ ] **Step 5:** 写 `README.md`：一键启动方式（`start.bat` 或双击 `index.html`）、功能、数据口径、备份与恢复、测试命令、目录结构、字体与数据来源声明。
