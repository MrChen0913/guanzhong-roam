# 适宜月份、明细表格、参考景点与地图图标 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 把适宜季节改成适宜月份（并复核数据）、把权益明细改成每属性一列的表格、免费景点编号迁至 201–212、二维表改成按月份条件分组排序、新增 12 处付费参考景点、把地图右下角 3 个按钮改成纯图标。

**Architecture:** 先改数据与 `assets/core.js` 纯函数（`monthStateOf`、`isPaidSpot`、`remapReferenceIds` 与参考景点统计隔离），再改 `assets/app.js`/`assets/styles.css` 的权益页（明细表 + 月份二维表 + 付费参考景点 + 迁移）和地图付费图钉，然后改地图图标按钮，最后更新文档/截图并做全量验证。静态资源变化同步把 `sw.js` 缓存名从 `v11` 升到 `v12`。

**Tech Stack:** 零构建静态 HTML/CSS/经典脚本（ES5 风格）+ Node 内置 `assert` 单测 + Playwright e2e。

**Spec:** `docs/superpowers/specs/2026-12-19-months-paid-ledger-icons-design.md`

## Global Constraints

- 零构建、纯静态、经典脚本；数据仍存 `localStorage['guanzhong-roam-v1']`；`schemaVersion` 保持 `1`、`catalogVersion` 保持 `2027.3`。
- 持续声明不是官方应用，不提供购卡、预约、核销或登录，以「畅游西安 / 陕西旅游年票」官方小程序为准；免费/付费参考景点以景区官方公告为准。
- 所有动态文本进入 HTML 前必须经 `Core.escapeHTML` / `esc()`；损坏或非法导入不得覆盖现有状态。
- 高德 Key 与安全密钥只能存在于本机 `assets/map-config.js` 及 `localStorage['guanzhong-roam-map-v1']`；不读取、不打印、不提交 `assets/map-config.js`；索引必须保持占位 blob `dd13d2fb9c5c234224950289a7e278eecee55654`（`S` 标记）；禁止 `git add -A` / `git add -f assets/map-config.js`。
- 既有 100 项年卡权益除「移除 `bestSeason` + 按复核结果修正 `bestMonths`」外，价格、次数、规则、编号、`legacyIdMap`、`routes` 不改动。
- 年卡统计口径不变：`getStats`、首页/行囊总账、待用免费价值、自动推荐只算 100 项年卡权益；免费景点（201–212）与付费景点（301–312）均为参考清单，不计入次数/回款/推荐/行程金额。
- 筛选、视图切换、图例开合、筛选面板、家菜单等 UI 状态只存内存，不落盘不进备份。
- 修改静态资源必须升级 `sw.js` 的 `CACHE_NAME`（本轮 `guanzhong-roam-2027-v11` → `guanzhong-roam-2027-v12`）并同步测试与 README。
- 不自动 push；完成后本地合并回 `main`。

## Review Focus

1. **旧数据迁移不丢记录**：本机 `101–112` 的到访与行程站点自动改为 `201–212`；同时存在旧编号与新编号时 visits 全部保留、plan stops 按首次顺序去重，不因重复站点校验失败而清空手帖；未知/损坏 ID 仍被拒绝。
2. **参考景点隔离**：免费/付费景点的到访、行程、即将用完/有效期提示、金额（预计省下/卡内补差/门市合计）、首页统计、自动推荐均不进入年卡口径；付费景点在权益页/详情/地图仍可查看与记录。
3. **月份口径与排序**：无 `bestSeason` 残留；所有展示为月份文案、可游高亮为「本月」；二维表按月份组合分组且总标签数恒等于筛选数，当前月具体组合在首、全年随后、非当前月最后，同长度按数字序列比较。
4. **明细表与移动端**：每个属性独立列且编号第一，空值/不适用显示「—」；桌面页面不横向溢出（表格容器内滚动、编号列固定），手机逐属性卡片不溢出。
5. **地图按钮可访问性**：3 个按钮只显示图标，但 `aria-label`/`title`/`aria-expanded`/`aria-pressed` 与图例、家菜单、定位交互保持可用；付费/免费图钉标识与计数正确。

---

### Task 1: 数据与核心纯函数（月份、编号、付费参考景点、迁移、缓存 v12）

**Files:**
- Modify: `assets/data.js`
- Modify: `assets/coords.js`
- Modify: `assets/core.js`
- Modify: `sw.js`
- Test: `tests/dataset.test.js`
- Test: `tests/core.test.js`

**Interfaces:**
- Consumes: 既有 `Core.monthsLabel`、`Core.usageOf`、`Core.getStats`、`Core.filterAttractions`、`Core.getPlanSummary`、`Core.validateImport`。
- Produces:
  - `CARD_DATA.freeSpots` ids `201–212`、`CARD_DATA.paidSpots` 12 项 ids `301–312`；所有景点无 `bestSeason`。
  - `Core.isPaidSpot(attraction): boolean`、`Core.isReferenceSpot(attraction): boolean`。
  - `Core.monthStateOf(attraction, visits, todayISOValue): { months:number[], text:string, currentMonth:number|null, inMonth:boolean, remaining:number|null, hasRemaining:boolean, highlight:boolean }`；`Core.seasonStateOf` 保留为同一函数别名。
  - `Core.remapReferenceIds(state): { state: object, changed: boolean }`。
  - `sw.js` `CACHE_NAME = 'guanzhong-roam-2027-v12'`。

- [x] **Step 1: 更新数据测试（先写 RED）**

在 `tests/dataset.test.js` 中：
- 移除所有 `bestSeason`/`SEASON_LABELS`/季节分布断言；改为断言所有 `attractions`、`freeSpots`、`paidSpots` 都 **没有** `bestSeason` 字段，`bestMonths` 合法（1–12 整数、严格升序去重、非空）。
- 锁定复核修订项：`byId[9].bestMonths` = `[6,7,8,9,10]`；`byId[23]`/`byId[24]`/`byId[72]` = 12 个月 `[1..12]`；`byId[55]` = `[6,7,8,9,10]`；`byId[98]` = `[6,7,8,9]`；其余抽检 `byId[1]` = `[4,5,9,10]`、`byId[47]` = `[1,2,12]`、`byId[65]` = `[5,6,7,8,9,10]`、`byId[90]` = `[4,5]`。
- 免费景点 ids 断言为 `201..212`，字段与原来一致（`isFreeOpen:true`、`limit:null`、`freeNote`）。
- 新增 `paidSpots` 校验：长度 12；ids `301..312`；每项有 `id,name,shortName,city,area,grade,category,tags,aliases,gatePrice,cardPrice=0,limit:null,rule,reservationDays,isPaidOpen:true,paidNote,blurb,bestMonths`；`gatePrice > 0`；`paidNote` 含「官方公告」；`reservationDays` 为 0 或 1；无 `bestSeason`。
- `allSpots = attractions.concat(freeSpots, paidSpots)` 共 124 项；ID 唯一且分段为 1–100、201–212、301–312；`coords.js` 124 项键齐全，免费/付费坐标 `precision:'approx'`；删掉旧的 101–112 键。
- SW 断言改为 `guanzhong-roam-2027-v12`。
- 锁定 `paidSpots` 编号城市与参考票价：301 西安 120、302 西安 120、303 西安 40、304 西安 30、305 西安 30、306 西安 65、307 咸阳 100、308 咸阳 70、309 渭南 160、310 延安 100、311 延安 75、312 运城 60。

在 `tests/core.test.js` 中：
- 把 `seasonStateOf` 预期改为 `monthStateOf` 语义：`text` 不再含季节（#47 为 `12–2 月`、#10 为 `全年`、#5 为 `4–5、9–10 月`），返回对象含 `currentMonth`、`inMonth` 且不含旧 `season` 展示依赖；`seasonStateOf` 仍可作为别名调用且结果一致。
- 更新免费景点测试 id 101→201、102→202。
- 新增测试：
  - `monthStateOf`：本月且有余次才 highlight；用尽/非本月/无日期/非法输入不 highlight；跨年月份 `monthsLabel([1,2,12]) === '12–2 月'`、`monthsLabel([4,5,9,10]) === '4–5、9–10 月'`。
  - `isPaidSpot` / `isReferenceSpot`：免费与付费为参考景点，年卡不是。
  - 参考景点隔离：`usageOf(paid, visits)` 返回 `unlimited:true, limit:null, exhausted:false`；`canLogVisit` 对参考景点只校验日期；`getStats(ATTRACTIONS, [免费/付费 visits])` 的 `totalVisits/totalSaved/remainingFreeValue` 不变；`filterAttractions(ALL, {benefit:'paid'})` 12 项、`freeOpen` 12 项、`free` 92 项、`discount` 8 项；`suggestStops(ALL, [], {max:3})` 不含参考景点；`getPlanSummary` 含付费景点时 `totalGate/totalSave/totalCardCost` 不计该景点且无配额/有效期警告。
  - `remapReferenceIds`：visits `101→201`、plan stops `[101,1]→[201,1]`；同时存在 `[101,201]` visits 保留两条都变 201；plan `[101,201]→[201]` 去重；无效/非对象状态原样返回 `changed:false`。
  - `validateImport` 传入 `ALL_SPOTS` 时接受 201/301 记录；未知 ID 仍失败。

- [x] **Step 2: 运行测试确认 RED**

Run: `node tests/dataset.test.js` 与 `node tests/core.test.js`
Expected: FAIL（旧数据/旧 API 不满足新断言）。

- [x] **Step 3: 修改数据与坐标**

`assets/data.js`：
- 删除所有 `bestSeason` 字段（100 年卡 + 12 免费景点）。
- 应用复核修正：`#9 [6,7,8,9,10]`、`#23 [1..12]`、`#24 [1..12]`、`#55 [6,7,8,9,10]`、`#72 [1..12]`、`#98 [6,7,8,9]`。
- `freeSpots` id 101–112 顺序改为 201–212。
- 在 `freeSpots` 后新增 `var paidSpots = [...]` 并导出（`return { meta, cities, attractions, freeSpots, paidSpots, routes, legacyIdMap }`）。12 项内容：

| id | 名称 | shortName | city | area | grade | category | tags | aliases | gatePrice | rule | reservationDays | paidNote | bestMonths |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 301 | 秦始皇帝陵博物院（兵马俑） | 兵马俑 | 西安 | 临潼区 | 5A | 博物馆 | 世界遗产/秦文化/兵马俑 | 兵马俑/秦始皇陵/秦始皇帝陵博物院 | 120 | 需实名预约购票，以官方公告为准 | 1 | 参考门票 ¥120（旺季），通常需提前实名预约；票价、开放与预约规则以景区官方公告为准。 | 1–12 |
| 302 | 华清宫 | 华清宫 | 西安 | 临潼区 | 5A | 历史人文 | 皇家园林/温泉/西安事变旧址 | 华清池/华清宫 | 120 | 需实名预约购票，以官方公告为准 | 1 | 参考门票 ¥120（旺季），含华清池园区；《长恨歌》等演出另行购票，以景区官方公告为准。 | 3,4,5,9,10,11 |
| 303 | 大雁塔·大慈恩寺 | 大雁塔 | 西安 | 雁塔区 | 4A | 历史人文 | 唐代古塔/佛教/地标 | 大慈恩寺/大雁塔 | 40 | 需预约购票，以官方公告为准 | 1 | 参考门票 ¥40（大慈恩寺），登大雁塔需另行购票；以景区官方公告为准。 | 3,4,5,9,10,11 |
| 304 | 西安钟楼 | 钟楼 | 西安 | 碑林区 | 4A | 历史人文 | 明代建筑/地标/夜景 | 西安钟楼/钟楼 | 30 | 现场或线上购票，以官方公告为准 | 0 | 参考门票 ¥30；钟鼓楼联票与开放时间以景区官方公告为准。 | 1–12 |
| 305 | 西安鼓楼 | 鼓楼 | 西安 | 碑林区 | 4A | 历史人文 | 明代建筑/鼓乐/地标 | 西安鼓楼/鼓楼 | 30 | 现场或线上购票，以官方公告为准 | 0 | 参考门票 ¥30；钟鼓楼联票与开放时间以景区官方公告为准。 | 1–12 |
| 306 | 西安碑林博物馆 | 碑林博物馆 | 西安 | 碑林区 | 5A | 博物馆 | 碑刻/书法/博物馆 | 碑林/西安碑林博物馆 | 65 | 需预约购票，以官方公告为准 | 1 | 参考门票 ¥65（旺季）；票价与开放区域以景区官方公告为准。 | 3,4,5,9,10,11 |
| 307 | 乾陵 | 乾陵 | 咸阳 | 乾县 | 5A | 历史人文 | 唐陵/石刻/世界遗产 | 乾陵/乾陵博物馆 | 100 | 需预约购票，以官方公告为准 | 1 | 参考门票 ¥100（旺季，含乾陵与陪葬墓区）；以景区官方公告为准。 | 4,5,9,10 |
| 308 | 汉阳陵博物院 | 汉阳陵 | 咸阳 | 渭城区 | 4A | 博物馆 | 汉陵/地下遗址/博物馆 | 汉阳陵/汉阳陵博物院 | 70 | 需预约购票，以官方公告为准 | 1 | 参考门票 ¥70（旺季）；票价与开放区域以景区官方公告为准。 | 1–12 |
| 309 | 华山风景名胜区 | 华山 | 渭南 | 华阴市 | 5A | 自然山水 | 五岳/登山/险峰 | 华山/西岳华山 | 160 | 需实名预约购票，以官方公告为准 | 1 | 参考门票 ¥160（旺季），索道与进山车另计；以景区官方公告为准。 | 4,5,9,10 |
| 310 | 黄河壶口瀑布 | 壶口瀑布 | 延安 | 宜川县 | 5A | 自然山水 | 黄河/瀑布/摄影 | 壶口瀑布/黄河壶口瀑布 | 100 | 需预约购票，以官方公告为准 | 1 | 参考门票 ¥100（旺季，陕西侧）；水量与开放情况以景区官方公告为准。 | 4,5,9,10 |
| 311 | 黄帝陵 | 黄帝陵 | 延安 | 黄陵县 | 5A | 历史人文 | 人文始祖/古柏/祭祀 | 黄帝陵/轩辕庙 | 75 | 需预约购票，以官方公告为准 | 1 | 参考门票 ¥75（旺季）；票价与祭祀活动安排以景区官方公告为准。 | 4,5,9,10 |
| 312 | 永乐宫 | 永乐宫 | 运城 | 芮城县 | 4A | 历史人文 | 元代壁画/道教/古建 | 永乐宫/大纯阳万寿宫 | 60 | 需预约购票，以官方公告为准 | 1 | 参考门票 ¥60；壁画保护与开放安排以景区官方公告为准。 | 3,4,5,9,10,11 |

  每项还包含 `cardPrice: 0, limit: null, isPaidOpen: true` 和 `blurb`（各 30–60 字介绍，写明景点核心看点，不宣称年卡权益）。`blurb` 分别围绕兵马俑军阵/华清宫皇家园林/大慈恩寺唐塔/钟楼城中心/鼓楼鼓文化/碑林名碑/乾陵梁山/汉阳陵地下遗址/华山险峰/壶口瀑布/黄帝陵桥山古柏/永乐宫壁画。

`assets/coords.js`：把键 `101`–`112` 改为 `201`–`212`（坐标值不变，`precision:'approx'`）；新增 `301`–`312` 近似坐标（`precision:'approx'`）：301 `{lng:109.278,lat:34.385}`、302 `{lng:109.214,lat:34.362}`、303 `{lng:108.964,lat:34.219}`、304 `{lng:108.947,lat:34.261}`、305 `{lng:108.945,lat:34.263}`、306 `{lng:108.953,lat:34.255}`、307 `{lng:108.213,lat:34.576}`、308 `{lng:108.931,lat:34.438}`、309 `{lng:110.087,lat:34.479}`、310 `{lng:110.444,lat:36.149}`、311 `{lng:109.263,lat:35.585}`、312 `{lng:110.687,lat:34.716}`。

- [x] **Step 4: 实现核心纯函数**

`assets/core.js`：
- 新增 `isPaidSpot(attraction)`：`attraction && attraction.isPaidOpen === true`；新增 `isReferenceSpot(attraction)`：`isFreeSpot(attraction) || isPaidSpot(attraction)`。
- `usageOf`：`isReferenceSpot(attraction)` 返回 `{ used, limit:null, remaining:null, exhausted:false, unlimited:true }`。
- `canLogVisit`：`isReferenceSpot(attraction)` 校验日期后返回 `{ok:true, reason:''}`。
- `getStats`：跳过 `isReferenceSpot(a)`（与 free 一样）。
- `filterAttractions`：`benefit === 'paid'` 只保留 `isPaidSpot(a)`；`freeOpen` 只保留 `isFreeSpot(a)`；`free`/`discount` 排除所有参考景点；搜索 hay 加入 `a.paidNote || ''`。
- `getPlanSummary`：`quotaWarning`/`expiredWarning` 用 `!isReferenceSpot(a)`；`save` 对参考景点为 0；`totalCardCost` 与 `totalGate` 对参考景点都不累加（`totalSave` 自然为 0）。
- `suggestStops`：排除 `isReferenceSpot(a)`。
- `normalizeState`：次数上限校验改为 `!isReferenceSpot(a) && usageCount[a.id] > a.limit`。
- 将 `seasonStateOf` 改为 `monthStateOf(attraction, visits, todayISOValue)`，返回 `{ months, text: months.length ? monthsLabel(months) : '', currentMonth: month, inMonth, remaining, hasRemaining, highlight: inMonth && hasRemaining }`；保留 `seasonStateOf` 指向同一实现（兼容旧调用）。导出 `monthStateOf`、`seasonStateOf`、`isPaidSpot`、`isReferenceSpot`、`remapReferenceIds`。
- 新增 `remapReferenceIds(state)`：非对象/数组原样返回 `{state, changed:false}`；复制对象；对 visits 数组把 `attractionId` 101–112 映射 +100；对 plans 的 stops 映射后按首次出现顺序去重；无变化返回原 state。
- `sw.js`：`CACHE_NAME = 'guanzhong-roam-2027-v12'`。

- [x] **Step 5: 运行测试确认 PASS，提交**

Run: `node tests/dataset.test.js`、`node tests/core.test.js`、`node --check assets/data.js assets/core.js sw.js assets/coords.js`
Expected: 全部 PASS，退出码 0。

```bash
git add assets/data.js assets/coords.js assets/core.js sw.js tests/dataset.test.js tests/core.test.js
git commit -m "feat(data): 改为适宜月份并新增付费参考景点编号 301–312"
```

---

### Task 2: 权益页明细表格、月份二维表、付费参考景点与地图付费图钉

**Files:**
- Modify: `assets/app.js`
- Modify: `assets/styles.css`
- Test: `tests/e2e.mjs`

**Interfaces:**
- Consumes Task 1 的 `Core.monthStateOf`、`Core.isPaidSpot`、`Core.isReferenceSpot`、`Core.remapReferenceIds`、`DATA.paidSpots`、`ALL_SPOTS`（124 项）、`Core.monthsLabel`。
- Produces:
  - `isPaidOpen(a): boolean` / `isReferenceOpen(a): boolean` app 辅助函数（或等价命名），供 ledger/detail/map/plan 复用。
  - 明细表 DOM：`.ledger-table-wrap > table.ledger-table`，行 `.ledger-row[data-id][data-kind]`，首列 `th.lt-id`，其余 `td[data-label]`，列头 22 列顺序固定为：`编号, 名称, 简称, 权益类型, 卡内价, 限次, 使用进度, 参考门票, 单次省, 距离, 适宜月份, 城市, 区县, 等级, 类别, 预约, 使用规则, 开放/参考提示, 标签, 别名, 简介, 详情`。
  - 月份二维表行：`tr.mx-row[data-months="1,2,12"][data-month-label="12–2 月"]`，行标签用 `Core.monthsLabel`；切换按钮文本 `明细|月份 × 距离`。

- [x] **Step 1: 更新 e2e 断言（先写 RED）**

在 `tests/e2e.mjs` 中按新口径更新（重点区域 616–860 行及全局数量/查找）：
- 全局 112 → 124；免费景点 id 101→201、102→202（包括删坐标缺省用例、二维表 chip 点击用例）；相关文案「100 年卡 + 12 免费景点」改为「100 年卡 + 12 免费 + 12 付费」。
- 权益清单行数 124；西安 48、西安+亲子乐园 5（空态仍 5A 组合保持空）；5A 7 项；当日可约 82、需提前预约 42；西安+当日可约 25、西安+需提前预约 23；补贴票 8 项；搜索「滑雪」2 项。
- 明细表断言改为：`.ledger-table` 存在且 `.ledger-head`/`.ledger` 不存在；表头 22 列顺序如上；首行首列是 `1`；每个 `<td>` 有 `data-label` 且与表头对应；首行含 `4–5、9–10 月`（#1）；`#201` 免费景点行各列拆分显示 `免费开放景点`、`—`、`不限`、`未到访`、`免费`、`—`、`—`、`免费开放，通常需提前…`；`#301` 付费景点行显示 `付费景点（参考）`、`不限`、`¥120`、`参考门票` 相关提示；距离缺坐标显示 `—`。
- 月份文案：详情 #5 显示 `推荐游玩` + `4–5、9–10 月`（无 `· 春秋两季`、无「当季」）；#10 `全年`；12 月高亮数 41（32 年卡 + 5 免费 + 4 付费），行/详情/地图徽标为「本月」/「本月推荐」；非本月（沣东荷苑）无徽标；地图图钉角标文案「本」。
- 二维表断言：切换按钮 `明细|月份 × 距离`；未设家单列「未设家」、总标签 124（含 `is-free-open` 12、`is-paid-open` 12、本月高亮 41）；行按月份组合返回：前 3 行为 `12–2 月`（#47）、`12–5 月`（#4）、`全年`，其后行不含 12 月；每行 `data-months` 数值序列唯一；行高亮行数为 3 且带「本月」；设家后 7 档且计数和 124；缺坐标 `201` 归「距离未知」列、`aria-label`/`title` 写「距离未知」；西安筛选 48 标签；搜索滑雪 2 标签；空态/点击 chip 详情（#201）/切回明细 124 行。
- 地图 stub 用例：图钉总数 124（100 年卡 + 12 免费 + 12 付费），免费 `map-pin--free` 12，付费 `map-pin--paid` 12，12 月高亮 41；付费图钉预览卡显示「付费景点（参考）」「参考门票」「非年卡权益 不计入」，付费图钉可被筛选/点击；地图筛选计数与权益页一致（西安 48 等）。
- 详情/记录/导入：付费景点详情可记到访（不限次、不计入年卡统计），年卡统计不变；旧数据（visits/plans 含 101/102）载入迁移为 201/202 并写回；旧备份含 101 也迁移导入；同时含 101 与 201 的 visits 都保留、plan stops 去重。新增断言保持 `.ledger-row` 点击可开详情（行内名称/详情按钮、行自身点击均可）。
- 手机端 390/320px：`.ledger-table-wrap` 内可横向滚动、页面无横向溢出；手机行变卡片，每个 `td` 前显示字段名（`data-label`）；二维表仍仅容器内横向滚动、首列 sticky。

- [x] **Step 2: 运行 e2e 确认 RED（若需本地服务按既有流程）**

Run: 建立临时 `tests/node_modules` junction、启动 `node server.js --port 4173`、`node tests/e2e.mjs`
Expected: FAIL（旧界面/旧计数/旧文案）。

- [x] **Step 3: 实现 app.js 月份口径、迁移、明细表、付费参考景点与二维表**

`assets/app.js`：
1. 数组与辅助：
   - `PAID_SPOTS = DATA.paidSpots || []`；`ALL_SPOTS = ATTRACTIONS.concat(FREE_SPOTS, PAID_SPOTS)`；`ATTR_BY_ID` 遍历 ALL_SPOTS。
   - 新增 `isPaidOpen(a) { return Core.isPaidSpot(a); }` 与 `isReferenceOpen(a) { return isFreeOpen(a) || isPaidOpen(a); }`；`benefitOptionsHTML` 增加 `filterOptionHTML('paid', '付费景点（参考）', current)`。
   - `benefitLabel(a)` 对免费/付费参考景点返回对应中文；`limitShort` 对参考景点返回 `不限`；`dotsHTML` 只对非参考景点调用。
   - 将 `seasonInfoFor` 改为 `monthInfoFor(a) { return Core.monthStateOf(a, state.visits, Core.todayISO()); }`（保留旧名别名仅当无引用可删）；移除 `seasonShortLabel`；替换全文件可见文案：`当季`→`本月`、`当季推荐`→`本月推荐`、图钉角标 `当`→`本`、`推荐游玩`文本使用 `month.text` 无季节后缀；地图图例标题「当季」→「本月」等。保留 CSS 类名 `.is-season`/`.season-flag`/`.map-pin-season` 以减少样式变动（仅文案/数据语义变为月份）。
   - 迁移：`loadInitialState` 在 legacy 迁移后对 `parsed` 调 `Core.remapReferenceIds(parsed)`，`remapChanged` 时 `writeStorage(stateForStorage(state))` 并在 `initNotice` 追加「旧免费景点编号 101–112 已迁移为 201–212。」；`handleImportFile` 在 `validateImport` 前解析 JSON 并对 `state` 调 `remapReferenceIds` 后重新 `JSON.stringify` 再校验，迁移成功时在导入提示后追加同样说明。
2. 权益页：
   - `renderBenefitResults` 摘要计数改为 年卡 / 免费景点 / 付费景点；`waitingFree` 只统计年卡免费权益；切换按钮文案 `明细` / `月份 × 距离`。
   - 用 `ledgerTableHTML(filtered)` 替换旧 `.ledger-head` + `.ledger` 循环：生成上述 22 列语义表；每行 `<tr class="ledger-row[ is-season][ is-free-open][ is-paid-open]" data-id data-kind>`；首列 `<th scope="row" class="lt-id">id</th>`；名称与末列详情为 `<button type="button" data-action="open-attraction" data-id="...">`（行也带 `data-action="open-attraction"` 以支持整行点击）；各列内容：
     - 名称纯名称；简称；类型标签（年卡免费权益 / 补贴票 / 免费开放景点 / 付费景点（参考））；卡内价（参考 `—`、年卡免费 `免费`、补贴 `¥N`）；限次（参考 `不限`、年卡 `限 N 次`）；使用进度（参考 `已到访 N 次`/`未到访`；年卡圆点 + 文案）；参考门票（免费参考 `免费`、付费参考 `¥N`、年卡 `¥N`）；单次省（参考 `—`、年卡 `¥(gate-card)`）；距离（未设家/—/km 与 title）；适宜月份（`monthInfoFor(a).text`，可游时行级 `.is-season` + `.season-flag` 文本「本月」，title `推荐游玩：...`）；城市；区县；等级（`—` 显示 `—`）；类别；预约（`reservedText(a)`）；使用规则（`a.rule`）；开放/参考提示（`freeNote` / `paidNote` / `—`）；标签（全部 `tags` 用 ` · ` 连接或 `—`）；别名（`aliases.join('、')` 或 `—`）；简介（`blurb`）；详情箭头按钮。
   - 页面 lead、scope-strip、空态与摘要文案用长度动态写出免费/付费景点数量（`FREE_SPOTS.length`、`PAID_SPOTS.length`）并注明参考景点非年卡权益、以官方公告为准。
3. 二维表：
   - 实现 `monthGroupInfo(items, currentMonth)` 与比较器：按 `bestMonths` 升序数字序列分组，键为逗号串；组对象 `{ months, key, label: Core.monthsLabel(months), hasCurrent, fullYear }`；排序 rank：`hasCurrent && !fullYear` → 0，`fullYear` → 1，否则 2；同 rank 先比 `months.length` 升序，再逐项比较月份数字（`a.months[i] - b.months[i]`）。
   - 行 `data-months`、`data-month-label`，行头显示 `label`、数量与「本月」徽标（存在 highlight 时）；行高亮沿用 `.is-season`；`caption`「筛选结果按适宜月份与距离分布」；未设家提示改为点地图页右下角「家」图标设家。
   - `benefitMatrixChipHTML`：`dist.kind === 'none'` 的读屏/title 距离文案用「距离未知」；`aria` 文案含免费开放景点/付费景点（参考）、推荐游玩月份、距离、状态；付费 chip 加 `is-paid-open` 与 `<span class="mx-chip-tag mx-chip-tag--paid">付</span>`，免费保留金色「免」。
   - 矩阵使用更新后的 `monthInfoFor`。
4. 付费参考景点在详情、行程、地图：
   - 详情 `renderDetailSheet`：`freeOpen` 基础上引入 `paidOpen`/`isRef`；`kicker` 加 `· 付费景点（参考）`；banner 参考景点显示「门票参考价 ¥N / 年卡统计 不计入 / 已到访 N 次」；facts 显示性质「付费景点（非年卡权益）」、参考门票、预约、推荐游玩月份；到访表单/历史/文案对参考景点使用「记一次到访」「到访历史」「非年卡权益 不计入省钱统计」；note 写明 `paidNote` 与官方公告免责；加入行程/新建行程沿用既有表单可包含付费景点。
   - `mapPinHTML`：`paidOpen` 时 `gradeText='付'`、`gradeLabel` 包含「付费景点（参考）」、class 加 `map-pin--paid`；免费仍「免」/`map-pin--free`；title 用 `推荐游玩：` + 月文案 + 距离；角标文字「本」。
   - `mapPreviewInnerHTML`：付费分支类似免费：`benefitLine = '付费景点（参考） · 非年卡 · 已到访/未到访 · 不限次数'`，`save=0`，`ruleLine = '参考提示：' + paidNote`，price 区 `门票参考价 ¥N / 非年卡权益 不计入`；免费分支同样用免费文案；月份徽标 `本月推荐`（年卡带剩余次数）。
   - `mapLegendHTML`：增加付费参考说明行「付 非年卡 · 付费景点（参考）」，免费行保留；本月文案。
   - `planCardHTML` 站点 meta 对付费景点追加 `· 付费景点（参考）`（免费已有 `· 免费开放`）。
   - `renderBenefits` / `renderMe` 等硬编码 112/12/100 文案改为动态长度或更新为 100 年卡 + 12 免费 + 12 付费（首页统计仍 100 年卡，不显示参考景点总数误导）。
5. 更新 `assets/styles.css`：
   - 新增 `.ledger-table-wrap`（`overflow-x:auto; max-width:100%`）、`.ledger-table`（border-collapse、字号、边框、表头手帖风格）、`.lt-id` sticky left 不透明背景、列宽/换行、`.ledger-name-btn`、`.lt-months`、`.pay-tag--paid`、`.mx-chip.is-paid-open`、`.mx-chip-tag--paid`、`.map-pin--paid` 样式（与免费/年卡区分且不破坏等级/区域样式）、地图图例付费标记。
   - 移动端 `@media (max-width:720px)` 隐藏 `.ledger-table thead`，`.ledger-table`/`tbody`/`tr`/`td` block 化，`td::before { content: attr(data-label); }` 逐属性显示字段，行卡片保持暖金本月高亮；`.lt-id` 不 sticky；确保 320/390px 无页面横向溢出。
   - 保留既有二维表移动端规则（`.ledger-matrix-wrap` sticky 首列）。清理不再使用的旧 `.ledger-head`/`.lr-*` 规则或确认不冲突；保留配色变量与手帖风格。

- [x] **Step 4: 运行 e2e 确认 PASS（本任务 UI 变更全部通过；地图 dock 文案仍为旧版）**

Run: 启动本地服务后 `node tests/e2e.mjs`
Expected: 全部检查通过，失败 0（截图可在 Task 4 统一复核/还原后提交）。

- [x] **Step 5: 提交**

```bash
git add assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat(benefits): 明细表格化、月份二维表与付费参考景点"
```

---

### Task 3: 地图右下角三个按钮改为纯图标

**Files:**
- Modify: `index.html`（新增 `i-legend` symbol）
- Modify: `assets/app.js`
- Modify: `assets/styles.css`
- Test: `tests/e2e.mjs`

**Interfaces:**
- Consumes Task 2 的地图 DOM 结构（`.map-dock`、`#map-legend-wrap`、`#map-home-menu`、`syncMapControls`、`syncMapLegendUI`）。
- Produces: 三个按钮 `.map-legend-toggle` / `.map-home-btn` / `.map-locate-btn` 均只含 `<svg>` 图标与无障碍名称；`aria-label`、`title`、`aria-expanded`、`aria-pressed`、`aria-busy` 正常更新。

- [x] **Step 1: 更新 e2e 断言（RED）**

在 `tests/e2e.mjs` 地图相关段落：
- 断言 dock 三个按钮 `innerText.trim() === ''`、各有且仅有 1 个 `svg`、无可访问文本子节点；`aria-label` 分别为「图例」「设置家/我的家/选点设家」「我的位置」且 `title` 同步；不再存在 `.map-home-btn-label`、`.map-legend-toggle-label` 或按钮内文字 span。
- 图例点击：`aria-expanded` false→true，展开 `#map-legend` 仍可见，再次点击收起；`aria-label` 展开时可为「收起图例」。
- 家菜单：点击图标按钮展开 `#map-home-menu`、`aria-expanded`、`aria-pressed` 状态与菜单项行为不变；设家后 `aria-label`/`title` 变「我的家」；选点中变「选点设家」。
- 我的位置：`aria-pressed`/`aria-busy`/disabled/定位行为不变。
- 按钮触摸目标尺寸 ≥36px（桌面/手机）且不显示文字；右下角竖排顺序仍为图例/家/我的位置。

- [x] **Step 2: 运行 e2e 确认 RED**

Expected: FAIL（当前按钮含文字/标签节点）。

- [x] **Step 3: 实现图标按钮**

- `index.html`：新增 `<symbol id="i-legend" viewBox="0 0 24 24">…</symbol>`（简洁图例/列表图标，例如三条横线 + 圆点）。
- `assets/app.js` `renderMapPage` dock：
  - 图例按钮：`<button type="button" class="map-legend-toggle map-icon-btn" data-action="map-legend-toggle" aria-label="图例" title="图例" aria-expanded="false" aria-controls="map-legend">` + `icon('legend')` + `</button>`。
  - 家按钮：`icon('home')` 后不放可见 span；初始 `aria-label="设置家" title="设置家"`，保留 `aria-haspopup/menu`、`aria-expanded`、`aria-controls`、`aria-pressed`。
  - 我的位置按钮：`icon('locate')` 后移除 `<span>我的位置</span>`；保留 `aria-label`/`title`/`aria-pressed`/`aria-busy`。
  - `syncMapControls`：家按钮更新 `aria-label`/`title` 为 `picking ? '选点设家' : (hasHome ? '我的家' : '设置家')`，不再查找 `.map-home-btn-label`；我的位置按钮更新 `title`。
  - `syncMapLegendUI`：移除 `.map-legend-toggle-label` 文本更新，改为更新 `aria-label`/`title`（open ? '收起图例' : '图例'）。
- `assets/styles.css`：
  - `.map-legend-toggle` 与 `.map-place-btn` 统一方形图标按钮：约 38×38（桌面），`padding:0; justify-content:center; gap:0`，保留边框/阴影/金色点缀与 `has-value`/`is-active` 状态；删除 `.map-legend-toggle::after` 及展开旋转规则（或改为无）；手机 36×36；移除依赖文字宽度的响应式 padding 规则。
  - 保留图例弹层、家菜单、右下角竖排布局与手机预览卡位置（不与 dock 重叠）。

- [x] **Step 4: 运行 e2e 确认 PASS**

Run: 本地服务后 `node tests/e2e.mjs`
Expected: 全部通过，失败 0。

- [x] **Step 5: 提交**

```bash
git add index.html assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat(map): 右下角工具按钮改为纯图标"
```

---

### Task 4: 文档、截图、全量验证与真实高德冒烟

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-12-19-months-paid-ledger-icons-design.md`（状态改已实现 + 验证记录）
- Modify: `docs/superpowers/plans/2026-12-19-months-paid-ledger-icons.md`（勾选与验证记录）
- Modify/Add: `docs/screenshots/*` 相关截图（权益明细、二维表、桌面/手机地图等）

**Interfaces:**
- Consumes 前三任务的全部功能。
- Produces: 文档与截图同步；所有自动化测试与真实高德冒烟通过记录。

- [x] **Step 1: 运行完整自动化验证**

Run:
- `node tests/dataset.test.js`
- `node tests/core.test.js`
- `node --check assets/app.js assets/core.js assets/data.js assets/coords.js sw.js tests/e2e.mjs tests/core.test.js tests/dataset.test.js`
- 临时 junction + 本地服务运行 `node tests/e2e.mjs`
Expected: dataset PASS；core 全部 PASS；check 全 0；e2e 全部通过、失败 0。记录最终 e2e 总项数到 README/设计文档。

- [x] **Step 2: 更新 README 与文档**

- README：更新功能说明（适宜月份、本月、明细 22 列表格及手机卡片、免费景点 201–212、月份×距离二维表及行排序、12 处付费参考景点 301–312 与非年卡口径、地图右下角图标按钮、迁移 101–112→201–212）；更新测试项数、SW v12、真实冒烟结果、数据数量（100 年卡 + 12 免费 + 12 付费）、目录树与截图说明；移除所有过时的「季节/当季/112/101–112/v11」表述（保留历史记录处标注历史）。
- 设计说明状态改「已实现」，补充实现与验证记录；计划全部勾选。

- [x] **Step 3: 更新截图**

运行 e2e 生成最新桌面/手机权益明细、二维表与地图截图；检查关键截图（桌面明细表、桌面二维表、手机明细卡片、手机二维表、地图图标 dock）内容正确；以 `git checkout -- docs/screenshots` 还原与本次无关的截图差异，只保留需要更新的相关截图（新二维表/明细/地图相关）。

- [x] **Step 4: 真实高德冒烟（本机真实凭据，不读取/输出 `assets/map-config.js` 内容）**

临时 Playwright 脚本（用完删除）验证：桌面 1440×1000 真实高德地图就绪；图钉 124（100 年卡 + 12 免费 `map-pin--free` + 12 付费 `map-pin--paid`）；至少 1 个 canvas 底图；工具条计数 124/124；西安筛选 48；打卡/预览付费图钉显示「付费景点（参考）」「非年卡权益 不计入」；右下角 3 个按钮只含图标且点击图例/家菜单正常；0 console.error / pageerror / 本地请求失败（忽略 AMap 瓦片自身 `net::ERR_ABORTED`）。记录 `LIVE SUMMARY`。

- [x] **Step 5: 清理、提交并交独立审查**

- 删除临时脚本、日志、junction，停止本地服务；确认 `assets/map-config.js` 索引仍为占位 blob `dd13d2fb…`、`S` 标记、未被修改/提交；工作区干净。
- 提交文档与相关截图：
```bash
git add README.md docs/superpowers/specs/2026-12-19-months-paid-ledger-icons-design.md docs/superpowers/plans/2026-12-19-months-paid-ledger-icons.md docs/screenshots/...
git commit -m "docs: 更新月份、付费景点、明细表与地图图标说明"
```
- 整分支独立审查；无 Critical/Important 后本地快进合并回 `main`，复跑核心/数据集/e2e 验证并清理分支；不 push。

---

## 实现与验证记录（2026-12-19）

- Task 1 `2cae72c` 完成（dataset PASS、core 57 项 PASS、node --check 0）；Task 2 `ee9fb44` 完成（e2e 492 项 PASS）；Task 3 `82a1136` 完成（e2e 493 项 PASS）；Task 4 文档/截图/最终验证与审查。
- 最终验证：`node tests/dataset.test.js` PASS；`node tests/core.test.js` PASS 57 项；`node --check` 全 0；`node tests/e2e.mjs` TOTAL 493 FAILED 0；真实高德冒烟 LIVE SUMMARY: PASS 14 FAIL 0。
- 移动端预览卡底部为避让 36px 图标按钮由 124px 调整为 136px（属布局实现细节，不改变任务目标）。
