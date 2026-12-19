# 2027.3 签约资源数据刷新实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按 7 张官方「签约资源」截图把年卡目录严格重排为 1–100 的 2027.3 版，补齐旧记录 / 旧备份的一次性 ID 迁移，并同步坐标、路线、界面文案、测试、文档与截图。

**Architecture:** `assets/data.js` 是唯一目录源（100 项 + `legacyIdMap` + `meta.catalogVersion='2027.3'`）；`assets/coords.js` 按新 ID 重建 100 项坐标；`assets/core.js` 新增 `migrateLegacyState` 并让 `serializeState` / `validateImport` 支持可选 `catalogVersion`；`assets/app.js` 启动读取本机与导入旧备份时迁移一次，并把硬编码「84」改为动态长度。无构建、无 git，逐任务用命令验证。

**Tech Stack:** 原生 HTML / CSS / ES5 风格经典脚本；Node `assert`；Playwright（仅测试）；高德 JS API 2.0（仅真实冒烟）。

**Spec:** `docs/superpowers/specs/2026-12-18-card-catalog-2027-3-refresh-design.md`（新条目、坐标、方案 B 与迁移口径以它为准）

## Global Constraints

- 目录不是 git 仓库：不要初始化 git；每个任务以命令验证收尾，不提交 commit。
- 不改 `schemaVersion: 1`、`state` 结构（activationDate / nickname / cardPrice / visits / plans）、卡价 ¥200/¥238、365 天有效期与统计口径；不新增构建或运行时依赖。
- 真实高德 Key / 安全密钥不得出现在任何文档、测试、日志、截图说明或导出备份中；只能从 `assets/map-config.js` 读取，脚本不得打印凭据或含 key 的请求 URL。
- 所有用户输入与数据字段渲染到 HTML 前必须经 `Core.escapeHTML`；本次新增文案保持同样约束。
- 官方截图为唯一数据依据：100 条、顺序与编号 1–100 严格按 7 张截屏顺序；武当山按补贴票建模（`gatePrice:240, cardPrice:120, limit:null, reservationDays:1`），说明写明「免门票；景交车、索道、金顶费用需自理」；不保留平利桃花溪为有效条目。
- 旧 ID 映射固定：旧 1–58 → 新 ID +2；旧 60–84 → 新 ID +1；旧 59（平利桃花溪）→ 无（`null`）。
- 任务 1–2 用系统 `node`（v14.21.3）；e2e / 真实冒烟用 `C:\Users\Administrator\.config\opencode\tools\node\node.exe`（v26）与 `tests\node_modules` junction（跑完删除）。
- 当前本地服务 `node server.js --port 4173` 已在后台运行、`tests\node_modules` junction 已存在；`tests/.tmp-poi*.mjs` 与 `%TEMP%\roam-poi*` 是本次 POI 核对临时产物，任务 4 清理。

## Review Focus

- 旧 `localStorage` 迁移：旧 59 桃花溪入园被移除、只含桃花溪的行程被移除、其余站点平移到新 ID；第二次刷新不得再次平移；迁移提示只在确实改动记录时出现。
- 旧备份（无 `catalogVersion`）导入自动迁移一次；新备份（带 `2027.3`）导入不得二次平移；损坏备份仍不得覆盖现有状态。
- 迁移后仍有旧目录残留：页面 / README / 测试 / 坐标中不再出现有效「84 项」或桃花溪有效条目；动态计数随 `ATTRACTIONS.length` 为 100。
- 价格下调与新补贴票影响：动物园已省 ¥80、回本 40%；「按偏好挑 3 处」在空记录时为 恐龙 VR / 鲁班 / 动物园（新 ID 76/74/5），动物园用尽后为 恐龙 VR / 鲁班 / 幻太奇。
- PWA 缓存升级：`sw.js` 缓存名 `guanzhong-roam-2027-v3`，预缓存清单 14 项不变，离线四页仍可用。

---

## 文件结构与契约

| 文件 | 改动 |
| --- | --- |
| `assets/data.js` | `meta` 升为 100 项 / `catalogVersion:'2027.3'` / 编译与核对日 2026-12-18；`attractions` 严格 1–100 新顺序；`routes[].days[].itemIds` 改为新 ID；新增导出 `legacyIdMap`（84 键：旧 1–58→+2，旧 59→`null`，旧 60–84→+1）。 |
| `assets/coords.js` | 1–100 新键；旧坐标按映射平移；新 17 项用 spec §3.1 坐标；`approx` 为 10、76、79、80；删除桃花溪坐标。 |
| `assets/core.js` | 新增 `migrateLegacyState(state, legacyIdMap)`；`serializeState(state, now, catalogVersion)` 可选顶层 `catalogVersion`；`validateImport(raw, attractions, opts)` 支持 `opts = { catalogVersion, legacyIdMap }`，返回成功对象增加 `migration`（未迁移为 `null`）。 |
| `assets/app.js` | 状态对象顶层 `catalogVersion` 随状态同一次写入（评审后由独立标记键修订为原子写法）；启动读取与导入时迁移；备份导出带 `catalogVersion`；动态长度替代「84」；口径文案与手册版本 2027.3。 |
| `sw.js` | `CACHE_NAME = 'guanzhong-roam-2027-v3'`（预缓存清单不变）。 |
| `tests/dataset.test.js` | 100 项、1..100、城市分布、免费 92 / 补贴 8、5A 4 项、新条目 / 改名 / 改价抽查、`legacyIdMap`、路线新 ID、坐标 100 项与锚点、SW v3。 |
| `tests/core.test.js` | 既有断言按新数据更新；新增迁移 / 带版本导入 / 序列化测试。 |
| `tests/e2e.mjs` | 按新目录更新数量、金额、ID；新增 localStorage 迁移与旧备份导入迁移场景；导出断言含 `catalogVersion`。 |
| `README.md` / `docs/screenshots/` | 100 项口径、2027.3、v3、迁移与备份说明、新截图与验证记录。 |

### 关键数据表（任务 1 使用）

**既有条目只改这些字段（键为新 ID；未列出字段沿用旧条目）：**

| 新 ID | 改动 |
| ---: | --- |
| 5 | `gatePrice: 80` |
| 6 | `gatePrice: 40` |
| 7 | `gatePrice: 40` |
| 8 | `gatePrice: 25` |
| 9 | `gatePrice: 25` |
| 10 | `gatePrice: 50` |
| 27 | `gatePrice: 65` |
| 29 | `gatePrice: 70` |
| 32 | `gatePrice: 55` |
| 34 | `gatePrice: 20` |
| 39 | `gatePrice: 100` |
| 43 | `gatePrice: 50` |
| 44 | `gatePrice: 60` |
| 46 | `gatePrice: 25` |
| 48 | `gatePrice: 25` |
| 50 | `gatePrice: 35` |
| 64 | `gatePrice: 45` |
| 68 | `name: '白河庙山寨景区'`（`shortName` 保持「庙山寨」，`aliases` 加 `'白河山庙山寨景区'`） |
| 69 | `gatePrice: 15` |
| 71 | `gatePrice: 25` |
| 76 | `name: '电视塔-恐龙世界大冒险VR'`（`shortName` 保持「恐龙世界大冒险」），`gatePrice: 50` |
| 78 | `gatePrice: 40` |
| 81 | `grade: '4A'`, `gatePrice: 40` |

**新 ID ↔ 旧 ID：** 新 1、2 为全新；新 3–60 = 旧 1–58；新 61–85 = 旧 60–84；新 86–100 为全新（名称 / 城市 / 片区 / 等级 / 类别 / 价格 / 次数 / 预约 / 坐标严格照 spec §3.1；`shortName` 建议：1 武当山、2 金丝峡、86 临晋县衙、87 绛州文庙、88 西侯度遗址、89 马盘山、90 芍药谷、91 八鱼石刻博物馆、92 药王故里、93 昭陵博物馆、94 卧虎岭动物园、95 凤冠山、96 侏罗纪梦幻世界、97 秋沙鸭儿童乐园、98 沣东荷苑、99 太阳葡萄小镇、100 常宁宫游泳馆；`tags` 至少 2 个、`blurb` ≥ 8 字、`aliases` 至少 1 个，简介按 spec 与常识撰写）。武当山 `blurb` 必须包含「免门票」与「景交车、索道、金顶费用需自理」。

**路线新 `itemIds`：**

| 路线 id | 新 itemIds |
| --- | --- |
| `xian-changan-family` | `[5, 83, 76]` |
| `xian-huyi-mountain` | `[7, 62]` |
| `xian-west-indoor` | `[25, 74, 11]` |
| `xian-lintong-show` | `[73, 14]` |
| `hancheng-culture` | `[35, 41, 38]` |
| `tongchuan-zhaojin` | `[48, 46]` |
| `yuncheng-two-days` | `[21, 45]` / `[37, 30]` |
| `shiyan-yunyang-two-days` | `[54, 79]` / `[22, 84]` |

---

### Task 1: 新目录数据、坐标、路线与数据集测试

**Files:**
- Modify: `assets/data.js`、`assets/coords.js`、`sw.js`
- Test: `tests/dataset.test.js`、`tests/core.test.js`（只改既有断言的数值 / ID）

**Interfaces:**
- Produces:
  - `require('assets/data.js') -> { meta, cities, attractions, routes, legacyIdMap }`
  - `meta = { ..., totalCount: 100, catalogVersion: '2027.3', compiledAt: '2026-12-18', checkedAt: '2026-12-18', source: '按 2026-12-18 签约资源整理的 2027 版权益目录（100 项）', ... }`
  - `legacyIdMap['1'] === 3`、`legacyIdMap['58'] === 60`、`legacyIdMap['59'] === null`、`legacyIdMap['60'] === 61`、`legacyIdMap['84'] === 85`；`Object.keys(legacyIdMap).length === 84`
  - `window.ROAM_COORDS` / `module.exports` 100 键，`approx` 键为 `'10','76','79','80'`
  - `sw.js` 含 `guanzhong-roam-2027-v3`

- [ ] **Step 1: 更新 `tests/dataset.test.js` 为失败断言**
  - 规模 / 元信息：
    ```js
    assert.strictEqual(attractions.length, 100, '应有 100 项权益');
    assert.strictEqual(meta.totalCount, 100, 'meta.totalCount 应为 100');
    assert.strictEqual(meta.catalogVersion, '2027.3', '目录版本应为 2027.3');
    assert.strictEqual(meta.compiledAt, '2026-12-18');
    assert.strictEqual(meta.checkedAt, '2026-12-18');
    const ids = attractions.map((a) => a.id).sort((a, b) => a - b);
    assert.deepStrictEqual(ids, Array.from({ length: 100 }, (_, i) => i + 1), 'ID 应为 1..100 且唯一');
    ```
  - 城市：
    ```js
    const expectedCityCounts = {
      西安: 32, 咸阳: 8, 渭南: 8, 商洛: 12, 铜川: 5,
      安康: 5, 汉中: 1, 延安: 3, 运城: 15, 十堰: 11,
    };
    ```
  - 口径抽查（替换原 `byId` 抽查段）：
    ```js
    assert.strictEqual(byId[1].name, '武当山风景区（新）');
    assert.strictEqual(byId[1].city, '十堰');
    assert.strictEqual(byId[1].area, '丹江口市');
    assert.strictEqual(byId[1].grade, '5A');
    assert.strictEqual(byId[1].gatePrice, 240);
    assert.strictEqual(byId[1].cardPrice, 120);
    assert.strictEqual(byId[1].limit, null);
    assert.strictEqual(byId[1].reservationDays, 1);
    assert.ok(byId[1].blurb.includes('免门票') && byId[1].blurb.includes('景交车'));
    assert.strictEqual(byId[2].name, '金丝峡折扣票');
    assert.strictEqual(byId[2].city, '商洛');
    assert.strictEqual(byId[2].gatePrice, 100);
    assert.strictEqual(byId[2].cardPrice, 50);
    assert.strictEqual(byId[2].reservationDays, 0);
    assert.strictEqual(byId[3].cardPrice, 30);
    assert.strictEqual(byId[4].gatePrice, 120);
    assert.strictEqual(byId[4].cardPrice, 60);
    assert.strictEqual(byId[5].gatePrice, 80);
    assert.strictEqual(byId[5].limit, 1);
    assert.strictEqual(byId[6].gatePrice, 40);
    assert.strictEqual(byId[6].limit, 3);
    assert.strictEqual(byId[15].reservationDays, 2);
    assert.strictEqual(byId[59].name, '东岳庙');
    assert.strictEqual(byId[64].gatePrice, 45);
    assert.strictEqual(byId[68].name, '白河庙山寨景区');
    assert.strictEqual(byId[76].gatePrice, 50);
    assert.strictEqual(byId[81].grade, '4A');
    assert.strictEqual(byId[81].gatePrice, 40);
    [86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100].forEach((id) => {
      assert.strictEqual(byId[id].cardPrice, 0, `#${id} 新免费项`);
    });
    assert.strictEqual(byId[86].name, '临晋县衙');
    assert.strictEqual(byId[86].city, '运城');
    assert.strictEqual(byId[94].city, '商洛');
    assert.strictEqual(byId[100].name, '常宁宫园林酒店游泳馆');
    assert.strictEqual(byId[100].city, '西安');
    assert.ok(!attractions.some((a) => a.name.includes('桃花溪')), '桃花溪不应再是有效条目');
    const discountCount = attractions.filter((a) => a.cardPrice > 0).length;
    const freeCount = attractions.filter((a) => a.cardPrice === 0).length;
    assert.strictEqual(discountCount, 8, '补贴票应为 8 项');
    assert.strictEqual(freeCount, 92, '免费权益应为 92 项');
    assert.deepStrictEqual(attractions.filter((a) => a.grade === '5A').map((a) => a.id).sort((a, b) => a - b), [1, 2, 3, 4]);
    ```
  - `legacyIdMap`（放在路线校验之前）：
    ```js
    const { legacyIdMap } = require(dataPath);
    assert.strictEqual(Object.keys(legacyIdMap).length, 84);
    for (let oldId = 1; oldId <= 58; oldId += 1) assert.strictEqual(legacyIdMap[String(oldId)], oldId + 2);
    assert.strictEqual(legacyIdMap['59'], null);
    for (let oldId = 60; oldId <= 84; oldId += 1) assert.strictEqual(legacyIdMap[String(oldId)], oldId + 1);
    const targets = Object.values(legacyIdMap).filter((v) => v != null);
    assert.strictEqual(targets.length, 83);
    assert.strictEqual(new Set(targets).size, 83);
    assert.ok(targets.every((v) => v >= 1 && v <= 100 && byId[v]));
    ```
  - 路线追加新站点断言：
    ```js
    const routeStops = Object.fromEntries(routes.map((r) => [r.id, r.days.map((d) => d.itemIds)]));
    assert.deepStrictEqual(routeStops['xian-changan-family'], [[5, 83, 76]]);
    assert.deepStrictEqual(routeStops['yuncheng-two-days'], [[21, 45], [37, 30]]);
    assert.deepStrictEqual(routeStops['shiyan-yunyang-two-days'], [[54, 79], [22, 84]]);
    ```
    （并确认所有路线站点的 `byId[id].city === r.city` 原断言保留。）
  - 坐标：
    ```js
    assert.strictEqual(Object.keys(coords).length, 100, '应有 100 项坐标');
    assert.deepStrictEqual(
      Object.keys(coords).filter((id) => coords[id].precision === 'approx').sort(),
      ['10', '76', '79', '80'].sort(),
      '近似坐标应恰为 10/76/79/80'
    );
    [
      ['1', 111.064479, 32.462186], ['2', 110.565892, 33.355401],
      ['6', 109.009545, 33.967491], ['21', 110.27058, 34.839492],
      ['43', 110.576013, 33.054533], ['53', 110.499444, 35.543389],
      ['79', 110.744152, 32.841052], ['80', 110.744152, 32.841052],
      ['86', 110.552769, 35.096804], ['100', 108.940417, 34.105762],
    ].forEach(([id, lng, lat]) => {
      assert.strictEqual(coords[id].lng, lng, `锚点 #${id} 经度`);
      assert.strictEqual(coords[id].lat, lat, `锚点 #${id} 纬度`);
    });
    ```
  - `sw.js` 断言改为 `swText.includes('guanzhong-roam-2027-v3')`（名称「Service Worker 缓存名应为 v3」）。末尾 `console.log` 保持动态。
- [ ] **Step 2: 运行 `node tests/dataset.test.js`，确认 FAIL**（「应有 100 项权益」或坐标数量断言）。
- [ ] **Step 3: 更新 `assets/data.js`、`assets/coords.js`、`sw.js`**
  - `assets/data.js`：改 `meta`（上列字段；`disclaimer` 改为「本册不是官方应用，不提供购卡、预约或核销。目录按最新签约资源整理为 100 项；景区名单、价格、次数、预约及节假日规则请以「畅游西安 / 陕西旅游年票」官方小程序实时展示为准。」）；按新顺序重写 `attractions`（新增 17 项按 spec §3.1，旧条目按字段表搬移）；路线按上表改 `itemIds`；返回对象加 `legacyIdMap`（显式写 84 个键或程序生成并冻结，导出值须满足上面断言）。
  - `assets/coords.js`：按新 ID 重写 100 行（旧坐标按映射平移；新 17 项用 spec §3.1 `lng/lat/name/precision:'exact'`；`name` 取 spec 括号内 POI 名；`approx` 仅 10、76、79、80，其中 76 的 `name` 仍为「陕西广播电视塔」，79/80 为「龙韵村」）。
  - `sw.js`：`CACHE_NAME = 'guanzhong-roam-2027-v3'`。
- [ ] **Step 4: 更新 `tests/core.test.js` 既有断言为新数据（不新增测试）**
  - 统计：`visits` 用新 ID `5`（动物园，省 80）与 `4`（大唐芙蓉园，省 60、卡内 60）→ `totalSaved 140`、`totalCardPaid 60`、`totalGate 200`、`netGain -60`、`recoveryPct 70`、`totalVisits 2`、`visitedUnique 2`、`paidVisits 1`、`freeRemainingUses = 免费项 limit 总和 − 1`。
  - 回本率上限：`attractionId: 5`，卡价 1 → `recoveryPct 999`、`netGain 79`。
  - 超过卡价：ID `5`（80）、`16`（西影 120）、`72`（热雪 128）→ `totalSaved 328`、`netGain 128`、`recoveryPct 164`。
  - 筛选：`飞云楼` 第 0 项 `id === 59`；`兵马俑` 命中 `14`；`西安 + 5A` → `[3, 4]`；`十堰 + free` 仍 10；`discount` 8；`西安 + 演艺演出` 6。
  - 状态筛选：`visits` 用 `{attractionId:5}`、`{attractionId:6}` → `exhausted` `[5]`、`visited` `[5, 6]`，其余不变。
  - 行程：今天出发用 stops `[5]`；明天用 `[5, 6]`；古城烽火 `[15]`；临潼过期行程 `stops: [5, 14]` → `totalGate 318`、`totalCardCost 100`、`totalSave 218`、`items[0].perVisitSave 80`；旧行程用 `[6]`。
  - 推荐：空记录亲子前 3 `[76, 74, 5]`；用尽记录 `74`、`5` 后仍包含 `76`，不包含 `74`、`5`。
  - 导入校验 `tooMany` 改为 `attractionId: 5` 两条；其余使用 `attractionId: 3` / `stops: [33, 36]` 的往返与丢弃未知字段测试保持有效（新 ID 3、33、36 均存在），不改。
  - 地图状态：`5` 无记录 unvisited、一条记录 exhausted；`6` 一条记录 visited；`4` 无记录 unvisited、一条记录 visited；`null` 不变。
  - 地图筛选：`all.total 100`、`items.length 100`；商洛 `total 100`、`items.length 12`；`visits [{attractionId:5}]` 时 `visited` 全为 5、`unvisited` 长度 99；`翠华` → `[6]`；`商洛` query 12；空白 query 100；组合西安+未visited+动物园 → `[5]`；不存在城市 `items 0`、`total 100`。
- [ ] **Step 5: 运行 `node tests/dataset.test.js` 与 `node tests/core.test.js`，确认全部 PASS；`node --check assets/data.js && node --check assets/coords.js && node --check sw.js`。**

---

### Task 2: 迁移纯函数与备份版本（`assets/core.js`）

**Files:**
- Modify: `assets/core.js`
- Test: `tests/core.test.js`

**Interfaces:**
- Produces:
  - `migrateLegacyState(state, legacyIdMap) -> { state, changed, droppedVisits, droppedPlans }`
    - 不修改入参；非法 / 空 `state` 或 `legacyIdMap` 时返回 `{ state: state, changed: false, droppedVisits: 0, droppedPlans: 0 }`。
    - `visits`：`map[String(v.attractionId)]` 为 `undefined` 时原样保留并复制；为 `null` 时移除该条并 `droppedVisits += 1`；有效数字且不同于原值时复制并把 `attractionId` 改为新值并 `changed = true`。
    - `plans`：逐个映射 `stops`；`null` 站点剔除并把 `changed = true`；映射后 `stops` 为空对象的行程整条移除并 `droppedPlans += 1`；保留行程复制并替换 `stops`。非数组 `stops` 不作处理，留给校验报错。
  - `serializeState(state, now, catalogVersion)`：当 `catalogVersion` 为非空字符串时，在顶层 JSON 增加 `"catalogVersion": catalogVersion`；未传时输出与现状完全一致。
  - `validateImport(raw, attractions, opts)`：`opts` 可选 `{ catalogVersion, legacyIdMap }`。当 `opts.catalogVersion` 为字符串、`opts.legacyIdMap` 存在且 `parsed.catalogVersion !== opts.catalogVersion` 时，先对 `parsed.state` 调 `migrateLegacyState` 再走原 `normalizeState`；成功返回 `{ ok: true, state, migration }`（`migration` 为 `{ changed, droppedVisits, droppedPlans }`）；未迁移或未传 `opts` 时 `migration: null`。失败返回结构不变（`{ ok:false, error }`）。

- [ ] **Step 1: 在 `tests/core.test.js` 末尾（`console.log` 之前）追加失败测试**
  ```js
  // ——————————————— 2027.3 旧 ID 迁移 ———————————————
  test('迁移：旧 ID 平移、桃花溪记录与空行程移除、不修改入参', () => {
    const { legacyIdMap } = data;
    const legacy = {
      activationDate: null, nickname: '', cardPrice: 200,
      visits: [
        { id: 'v1', attractionId: 3, date: '2026-12-01', note: '旧动物园' },
        { id: 'v2', attractionId: 59, date: '2026-12-02', note: '桃花溪' },
        { id: 'v3', attractionId: 84, date: '2026-12-03', note: '' }
      ],
      plans: [
        { id: 'p1', title: '旧两日', date: '2026-12-26', note: '', stops: [19, 43, 59], createdAt: '' },
        { id: 'p2', title: '只有桃花溪', date: '2026-12-27', note: '', stops: [59], createdAt: '' }
      ]
    };
    const snapshot = JSON.stringify(legacy);
    const res = core.migrateLegacyState(legacy, legacyIdMap);
    assert.strictEqual(JSON.stringify(legacy), snapshot, '不应修改入参');
    assert.strictEqual(res.changed, true);
    assert.strictEqual(res.droppedVisits, 1);
    assert.strictEqual(res.droppedPlans, 1);
    assert.deepStrictEqual(res.state.visits.map((v) => [v.id, v.attractionId]), [['v1', 5], ['v3', 85]]);
    assert.deepStrictEqual(res.state.plans.map((p) => [p.id, p.stops]), [['p1', [21, 45]]]);
    const noop = core.migrateLegacyState({ visits: [], plans: [] }, legacyIdMap);
    assert.deepStrictEqual([noop.changed, noop.droppedVisits, noop.droppedPlans], [false, 0, 0]);
    const bad = core.migrateLegacyState(null, legacyIdMap);
    assert.strictEqual(bad.changed, false);
  });

  test('导入校验：旧备份自动迁移一次，新备份不重复迁移', () => {
    const { legacyIdMap } = data;
    const legacyBackup = JSON.stringify({
      app: 'guanzhong-roam', appName: '关中漫游册', schemaVersion: 1, exportedAt: '2026-12-17T00:00:00.000Z',
      state: {
        activationDate: null, nickname: '旧客', cardPrice: 200,
        visits: [
          { id: 'v1', attractionId: 3, date: '2026-12-01', note: '' },
          { id: 'v2', attractionId: 59, date: '2026-12-02', note: '桃花溪' }
        ],
        plans: [{ id: 'p1', title: '旧行程', date: '2026-12-26', note: '', stops: [19, 43, 59], createdAt: '' }]
      }
    });
    const opts = { catalogVersion: '2027.3', legacyIdMap };
    const res = core.validateImport(legacyBackup, attractions, opts);
    assert.strictEqual(res.ok, true, res.ok ? '' : res.error);
    assert.deepStrictEqual(res.state.visits.map((v) => [v.id, v.attractionId]), [['v1', 5]]);
    assert.deepStrictEqual(res.state.plans.map((p) => p.stops), [[21, 45]]);
    assert.deepStrictEqual(res.migration, { changed: true, droppedVisits: 1, droppedPlans: 0 });
    assert.strictEqual(core.validateImport(legacyBackup, attractions).migration, null);

    const newRaw = core.serializeState(res.state, '2026-12-18T00:00:00.000Z', '2027.3');
    const parsed = JSON.parse(newRaw);
    assert.strictEqual(parsed.schemaVersion, 1);
    assert.strictEqual(parsed.catalogVersion, '2027.3');
    const again = core.validateImport(newRaw, attractions, opts);
    assert.strictEqual(again.ok, true);
    assert.strictEqual(again.migration, null);
    assert.deepStrictEqual(again.state.visits.map((v) => v.attractionId), [5]);
    assert.deepStrictEqual(again.state.plans.map((p) => p.stops), [[21, 45]]);
    const plain = JSON.parse(core.serializeState(res.state, '2026-12-18T00:00:00.000Z'));
    assert.strictEqual('catalogVersion' in plain, false, '未传 catalogVersion 时保持旧格式');
  });
  ```
- [ ] **Step 2: 运行 `node tests/core.test.js`，确认 FAIL**（`core.migrateLegacyState is not a function`）。
- [ ] **Step 3: 实现 `migrateLegacyState`，扩展 `serializeState` / `validateImport`，并挂到导出对象**
  - 放在导入导出一节（`normalizeState` 之后）；全部 `var` / `function`。
  - `validateImport` 末尾成功返回加 `migration: migration`；序列化对象构造处按 `if (typeof catalogVersion === 'string' && catalogVersion) out.catalogVersion = catalogVersion;` 的顺序拼 JSON（保持其余字段顺序与内容不变）。
  - 导出加 `migrateLegacyState: migrateLegacyState`。
- [ ] **Step 4: 运行 `node tests/core.test.js`，确认 PASS（31 项）。**

---

### Task 3: 应用层迁移、动态口径文案与 e2e 适配

**Files:**
- Modify: `assets/app.js`、`tests/e2e.mjs`
- Test: `tests/e2e.mjs`（Playwright，需本地服务与 `tests\node_modules` junction）

**Interfaces:**
- Consumes: `DATA.legacyIdMap`、`META.catalogVersion`、`Core.migrateLegacyState`、`Core.validateImport(raw, attractions, opts)`、`Core.serializeState(state, now, catalogVersion)`。
- Produces in `assets/app.js`:
  - `stateForStorage(st)`（把 `catalogVersion` 随状态同一次写入 `guanzhong-roam-v1`，评审后替代独立标记键）；`migrationNotice(mig, prefix)`（返回 `''` 或「…已按 2027.3 新目录迁移旧记录；平利桃花溪已不在新签约名单，移除 X 条入园记录、Y 条行程。」）。
  - 启动读取本机状态：标记不是 `META.catalogVersion` 时迁移旧状态并写回；有记录变动时 `initNotice` 显示迁移提示；成功校验后写入标记；无旧数据仅写标记。
  - `saveState()` 成功写入主状态后顺带写入标记（失败静默）；`exportData()` 调 `Core.serializeState(state, undefined, META.catalogVersion)`；`handleImportFile` 调 `Core.validateImport(text, ATTRACTIONS, { catalogVersion: META.catalogVersion, legacyIdMap: DATA.legacyIdMap || null })`，成功消息追加 `migrationNotice(res.migration, ' ')`。

- [ ] **Step 1: 更新 `tests/e2e.mjs`（先改到与新目录一致并加入迁移场景）**
  - 数量 / 金额 / 文案（按测试名定位）：
    - 首页：「首页声明 84 项与官方 100 余项口径」改为检查 `homeText.includes('100') && homeText.includes('签约资源') && homeText.includes('官方小程序')`。
    - 权益清单：`全册 84 行`→100；`筛选 西安 → 29 项`→32；`清空 / 空态清空 / 再次清空恢复 84 项`→100；`补贴票 → 6 项`→8；`5A → 2 项`→4；编辑器 `新建行程候选为西安全部 29 处`→`共 32 处`；离线清单行数 84→100。
    - 详情（动物园新 ID 5，门市 ¥80）：`详情展示门市价 ¥100`→`¥80`；`状态记录…attractionId === 3`→`5`；`RoamApp.openAttraction(3)`（桌面 3 处、移动 1 处、file 1 处）→`openAttraction(5)`；`刷新后侧脊显示已省 ¥100 与 50%`→`已省 ¥80`/`40%`；`首页票根累计省下 ¥100、回本率 50%`→`¥80`/`40%`。
    - 行囊：`行囊总账按卡价 238 计算` 检查 `meText.includes('¥80') && meText.includes('34%') && meText.includes('−¥158')`；导出断言追加 `exported.catalogVersion === '2027.3'`；「票根显示有效期与新回本率 42%」测试名可改 34%（断言未涉数字）；`invalidPath` 文件里两次 `attractionId: 3` 改为 `5`（仍触发次数超限）。
    - 行程：编辑器 `input[value="3"]`→`"5"`、`value="73"`→`"74"`；行程保存 stops `'[75,73,9]'`→`'[76,74,11]'`；预计省钱 `'¥267'`→`'¥218'`；`openAttraction(5)`（太平）→`openAttraction(7)`；加入后 stops `'[75,73,9,5]'`→`'[76,74,11,7]'`；p2 stops `'[5]'`→`'[7]'`；两日路线 `'[19,43]'`/`'[35,28]'`→`'[21,45]'`/`'[37,30]'`。
    - 地图桌面：所有 `显示 84 / 84 处权益`→`显示 100 / 100 处权益`；`benefitPins === 84`→100；`商洛 → 显示 7 / 84`→`显示 12 / 100` 且活跃点 12；空态计数 `0 / 84`→`0 / 100`；`翠华` 计数 `1 / 84`→`1 / 100`；`clickMarker(4)`→`clickMarker(6)`；筛选 extData `'4'`→`'6'`；组合计数 `1 / 84`→`1 / 100`；`clickMarker(8)`→`clickMarker(10)`。
    - 地图行程上下文：`直达 #/map 正常就绪且 84 点`→100；两站计划 stops `[4,3]`→`[6,5]`；`[data-id="3"]`→`[data-id="5"]`；`clickMarker(3)`→`clickMarker(5)`；单站计划 stops `[5]`→`[7]`；`84 点与图例恢复`→100；`再次进入地图…` 计数与 benefitPins 均 100；`显示 84 / 84` 全部改 100。
    - 移动端：地图计数 100、`activePins === 84`→100、`clickMarker(4)`→`clickMarker(6)`。
    - 回退上下文：所有 `显示 84 / 84 处权益`、`benefitPins === 84`、`ledger-row === 84` 改 100；`file://` `coordCount === 84`→100。
  - 新增迁移场景（放在回退上下文之前，独立 context，注入 `mapStubScript` 但不需要地图）：
    - 旧 `localStorage` 迁移：新 context → `goto(BASE)` → `evaluate` 写入旧 `guanzhong-roam-v1`（无 `catalogVersion`；`visits` 旧 3、旧 59；`plans` 旧 `[19,43,59]` 与 `[59]`）→ `reload` → 断言横幅（`#app-banner`）可见且含「迁移」「平利桃花溪」「1 条入园记录」「1 条行程」；`RoamApp.state.visits` 仅 1 条且 `attractionId === 5`；`plans` 仅 1 条且 `stops` 为 `[21,45]`；`JSON.parse(localStorage['guanzhong-roam-v1']).catalogVersion === '2027.3'`；再次 `reload` 后横幅不再含「迁移」，且 `attractionId` 仍为 `5`、`stops` 仍为 `[21,45]`（不二次平移）。另加迁移写回失败路径 context（`setItem` 对 `guanzhong-roam-v1` 抛一次配额错误）：原始旧数据与旧 ID 保持不变、不写版本，恢复后只平移一次。
    - 旧备份导入迁移：新 context → `goto(BASE)` → `RoamApp.setRoute('me')` → 写临时文件 `tests/.tmp-e2e/legacy-backup.json`（无 `catalogVersion`，`schemaVersion: 1`，`visits` 旧 3、旧 59；`plans` 旧 `[19,43,59]`）→ `#import-file` setInputFiles → 等 `.backup-message.is-ok` → 断言 `RoamApp.state.visits` 仅 1 条 `attractionId === 5`、`plans[0].stops` 为 `[21,45]`、`.backup-message` 含「迁移」；导出文件（点击导出并读取）含 `"catalogVersion": "2027.3"` 且不含旧 59 记录。完成后关闭该 context。
- [ ] **Step 2: 运行 e2e 确认新增迁移断言与数量断言 FAIL**（`node --check tests/e2e.mjs` 后跑 e2e；详见下方命令）。
- [ ] **Step 3: 修改 `assets/app.js`**
  - 新增 `stateForStorage(st)`（复制状态并附加 `catalogVersion: META.catalogVersion` 后 `JSON.stringify`，用于 `saveState` 与迁移写回；评审后替代独立标记键）。
  - 在 `loadInitialState` 之前加 `readCatalogMarker()`、`writeCatalogMarker()`、`migrationNotice(mig, prefix)`。
  - 重写 `loadInitialState()`：
    - 读 `raw`（异常沿用现有 `storageOk=false; raw=memRaw` 逻辑）。
    - `raw == null`：`state = Core.emptyState(META.cardPrice)`；`if (storageOk) writeCatalogMarker()`；若非 `storageOk` 保留 `initNotice = STORAGE_WARNING`。
    - `raw != null`：`JSON.parse(raw)`（异常分支保持原提示并 `writeCatalogMarker`）；若 `readCatalogMarker() !== META.catalogVersion`，调 `Core.migrateLegacyState(parsed, DATA.legacyIdMap || null)` 得 `mig` 并把 `parsed = mig.state`；再 `Core.validateImport(JSON.stringify({ schemaVersion: SCHEMA_VERSION, state: parsed }), ATTRACTIONS)`；成功时 `state = res.state`，`if (storageOk) { if (mig && (mig.changed || mig.droppedVisits || mig.droppedPlans)) writeStorage(JSON.stringify(state)); writeCatalogMarker(); }`，`initNotice = migrationNotice(mig, '') || ''`（若 storage 警告优先沿用）；校验失败沿用原「读取本地记录时遇到问题」提示并写标记。
  - `saveState()` 在 `writeStorage` 成功后调用 `writeCatalogMarker()`（忽略返回值）。
  - `exportData()` 改 `Core.serializeState(state, undefined, META.catalogVersion)`。
  - `handleImportFile`：`var res = Core.validateImport(text, ATTRACTIONS, { catalogVersion: META.catalogVersion, legacyIdMap: DATA.legacyIdMap || null });`；`applyImport` 中 `text` 末尾追加 `migrationNotice(res.migration, ' ')`（仅非空时拼接）。
  - 动态文案（全部用 `ATTRACTIONS.length`）：
    - 首页 picks 空态：`'所有免费权益都已经打过卡了，翻翻补贴票，或者去「我的行囊」回顾这一年的足迹。'`
    - 首页 hero-fact：`'<span><strong>' + ATTRACTIONS.length + '</strong>项签约权益</span>'`
    - 首页声明：`'<p><strong>先说清楚：</strong>本册不是官方应用，不提供购卡、预约或核销。目录按最新签约资源整理为 ' + ATTRACTIONS.length + ' 项；一切景区名单、价格、次数、预约及节假日规则，以「畅游西安 / 陕西旅游年票」官方小程序实时展示为准。</p>'`
    - 权益页 lead：`ATTRACTIONS.length + ' 项权益按最新签约资源整理成一本台账：免费项标出可用次数，补贴票标出卡内价与差价。点任意一行，记入园、写备注或加进行程。'`
    - 权益页口径提示：`'这里收录的是按最新签约资源整理的 ' + ATTRACTIONS.length + ' 项，可能随季节与运营调整。使用进度只来自你的手动记录，预约、场次、闭园与节假日规则请以「畅游西安 / 陕西旅游年票」官方小程序为准。'`
    - 行囊「权益目录」行：`'按最新签约资源整理的 ' + ATTRACTIONS.length + ' 项 · 目录版本 ' + esc(META.catalogVersion) + ' · 核对日期 ' + esc(META.checkedAt)`；「备份格式」行手册版本 `2027.3`。
  - 用 `grep 84 assets/app.js` 确认只剩与数量无关的数值（插画 path 数字等），没有「84 项」「84 行」文案。
- [ ] **Step 4: 跑 `node --check assets/app.js` 与 e2e，确认全部 PASS 且无 console/page 错误；检查 `tests/.tmp-e2e/last-run.txt` 的 `TOTAL N FAILED 0`。**

运行命令（首次需确保服务与 junction）：

```powershell
# 若 4173 未启动：node server.js --port 4173（后台）
if (-not (Test-Path 'tests\node_modules')) { cmd /c mklink /J tests\node_modules C:\Users\Administrator\.config\opencode\node_modules }
cmd /c "C:\Users\Administrator\.config\opencode\tools\node\node.exe tests\e2e.mjs > C:\Users\Administrator\AppData\Local\Temp\roam-e2e.log 2>&1"
Get-Content -LiteralPath 'tests\.tmp-e2e\last-run.txt' -Encoding UTF8 -Tail 3
```

---

### Task 4: 文档、真实高德冒烟、截图与清理

**Files:**
- Modify: `README.md`
- Update: `docs/screenshots/`（由 e2e 与真实冒烟重拍）
- Clean: 临时脚本、日志、junction、后台服务

- [ ] **Step 1: 更新 `README.md`**
  - 全文「84 项」「84 项公开整理权益」「官方宣传 100 余项」等改为 100 项 / 签约资源口径；城市分布改为 西安 32、咸阳 8、渭南 8、商洛 12、铜川 5、安康 5、汉中 1、延安 3、运城 15、十堰 11；免费 92、补贴票 8（列 8 项卡内价，含武当山 ¥120 与金丝峡 ¥50，并注明武当山景交车/索道/金顶自理）；5A 4 项。
  - 版本：手册版本 `2027.3`、`meta.catalogVersion`、目录版本 / 核对日期 2026-12-18、`sw.js` 缓存名 `guanzhong-roam-2027-v3`（预缓存仍 14 项）；测试项数按实际输出更新（core 31 项、e2e 实际项数、真实冒烟项数）。
  - 新增/更新「旧记录迁移」说明：旧 ID 映射规则、桃花溪旧记录移除、状态对象随附 `catalogVersion`（原子写入）、旧备份自动迁移、异版本备份拒绝、新备份带 `catalogVersion`、备份示例 JSON 加 `"catalogVersion": "2027.3"`（`schemaVersion` 仍 1）。
  - 地图说明：100 点、坐标来源追加 2026-12-18 新 17 项 POI；`approx` 仍为 10/76/79/80。
  - 目录结构 `data.js` / `core.js` / `coords.js` 描述同步；`RoamApp` 调试说明保留。
  - 确认 README 不含真实 Key / 安全密钥。
- [ ] **Step 2: 真实高德冒烟（临时脚本，跑完删除）**
  - 新建 `tests/.tmp-live-smoke.mjs`（跑完即删）：分别用 HTTP 桌面 1440×1000、HTTP 移动 390×844、`file://.../index.html#/map` 打开地图，等待 `#map-loading` 隐藏且 `#map-canvas canvas` 存在；断言 `#map-count` 为 `显示 100 / 100 处权益`、真实 `.amap-marker` 与 `.map-pin`/`.map-cluster` 数量 > 0、高德 Logo/版权可见；搜索「翠华」回车 → 预览卡标题「翠华山」且含「门票参考价 ¥40」；点击真实 `.map-pin[data-attraction-id="6"]` 成功；预置两站行程 `[6, 5]` 切行程地图 → `.map-stop-marker` 2 个且无回退；全程无 `pageerror`；只打印布尔与数量，绝不打印 Key、安全密钥或含 key 的 URL。
  - 截图：`docs/screenshots/desktop-map.png`（1440×1000，预览卡打开）、`desktop-map-trips.png`、`mobile-map.png`（390×844）。
  - 320px 窄屏快速核对：无横向溢出、工具条 3 行内、归因行不遮挡高德 Logo（可临时截图到 `%TEMP%` 查看后删除）。
  - 依次在三个上下文各跑一次并记录 `LIVE SUMMARY: PASS n FAIL 0`。
- [ ] **Step 3: 清理**
  - 删除 `tests/.tmp-poi.mjs`、`tests/.tmp-poi2.mjs`、`tests/.tmp-live-smoke.mjs`、若存在的 `tests/.tmp-debug.mjs`；删除 `tests/.tmp-e2e/`；`cmd /c rmdir tests\node_modules`（不要删目标目录）。
  - 删除 `%TEMP%\roam-poi.json`、`roam-poi2.json`、`roam-poi.log`、`roam-poi2.log`、`roam-e2e.log`、`roam-live.log`、`roam-320.png` 等本次临时文件。
  - 停止后台 `node server.js --port 4173` 进程（仅匹配 `server.js` 的 node 进程）。
- [ ] **Step 4: 全量最终回归**
  - `node tests/core.test.js` → PASS 31 项
  - `node tests/dataset.test.js` → PASS（100 项 / 10 城 / 8 条路线 / 免费项 92 项）
  - `node --check assets/app.js && node --check assets/core.js && node --check assets/data.js && node --check assets/coords.js && node --check assets/map-config.js && node --check sw.js`
  - e2e 日志 `TOTAL N FAILED 0`（若清理前最后改动过非 README 文件则重跑）。
  - 用脚本搜索本机凭据的两个字符串确认只命中 `assets/map-config.js`（只打印文件名，不打印内容）；`grep -n "84" assets/app.js README.md tests/*.js tests/*.mjs` 人工确认没有残留的「84 项」有效口径（仅允许「旧版 84 项」等历史 / 迁移说明与无关数字）；README 引用的截图均存在。
- [ ] **Step 5: 更新 README 的「当前验证结果」为实际最终输出并收尾。**

---

## 执行方式

沿用用户此前偏好：Native（本会话直接执行，逐任务 TDD 验证；无 git 不提交）。
