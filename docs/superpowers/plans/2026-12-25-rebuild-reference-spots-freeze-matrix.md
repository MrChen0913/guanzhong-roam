# 重编 10 城参考地点与月份 × 距离表冻结实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 10 城免费开放地点与付费参考地点重编为 56 + 57 = 113 处（年卡 100 项不变，总计 213 个地点），旧编号与旧备份自动迁移，并让桌面端月份 × 距离表冻结表头与首列。

**Architecture:** 纯静态数据 / 经典脚本增量：重建 `assets/data.js` 的 `freeSpots` / `paidSpots` 与 `assets/coords.js` 的 213 项坐标，导出 `referenceIdMap`；`assets/core.js` 扩展参考地点迁移函数，`assets/app.js` 增加 `referenceVersion` 状态标记与导入 / 读取迁移；`assets/styles.css` 给月份 × 距离表加限高滚动与 sticky 表头；同步 dataset / core / e2e 测试、v23 缓存、README 与地图截图。

**Tech Stack:** 原生 HTML + CSS + JavaScript（经典脚本）、Node 脚本测试、可选 Playwright 端到端回归、Service Worker。

**Spec:** `docs/superpowers/specs/2026-12-25-rebuild-reference-spots-freeze-matrix-design.md`（含新增地点完整字段与坐标附录 A）

## Global Constraints

- 零构建、纯静态、经典脚本；不新增框架、运行时依赖、启动时网络请求或字体子集；不加载 `AMap.DistrictSearch` / `plugin=AMap.`。
- 100 项年卡权益（id 1–100）、价格、次数、规则、坐标、统计口径与 `meta.catalogVersion: '2027.3'` 不变；`localStorage['guanzhong-roam-v1']` 键名、`schemaVersion: 1`、`justVisitedId` 仅存内存不变。
- 参考地点最终为：`freeSpots` 56 项 id `201–256`；`paidSpots` 57 项 id `301–357`；合计 213 项。城市顺序固定：西安 → 咸阳 → 渭南 → 商洛 → 铜川 → 安康 → 汉中 → 延安 → 运城 → 十堰；每城先保留旧地点相对顺序，再按 spec 名单追加新地点。
- `meta.referenceVersion = '2027.4'`；`assets/data.js` 导出 `referenceIdMap`（旧 101–112、201–224、301–324 → 新 id，共 60 个键，无 null）。
- 新参考地点全部为参考数据：坐标 `precision: "approx"`；付费 `paidNote` 含「未经官方页面核验」与「官方公告」；免费 `freeNote` 至少 6 字；新地点 `openTime: null / closeTime: null / hoursNote: '高德地图未收录具体时段；开放时间以景区官方公告为准。' / amapHours: null`；旧地点原有 `openTime / closeTime / hoursNote / amapHours` 保留。
- 动态文本写入 HTML 前经 `esc()`；保留 DOM ID、`data-action`、`aria-*`、roving tabindex、方向键、Enter/Space 开卡、焦点回原处、`prefers-reduced-motion`、`:focus-visible`、`file://` 回退、高德 Logo/版权/审图号。
- 不出现「季节 / 当季 / 春秋」文案；类型标签保持「补贴票 / 免费权益 / 免费开放地点 / 付费参考地点」。
- `tests/e2e.mjs` 断言总数保持 **880**：静态 `check(` 总数 812、行首 `check(` 754 不变（`check(` 前后对比相同；其余由循环产生）。`tests/core.test.js` 保持通过（58 项）；`sw.js` 升 v23、`PRECACHE` 保持 15 项。
- 不读取、打印、暂存或提交 `assets/map-config.js`；不触碰未跟踪的 `docs/ai-upgrade-check-prompt.md`；只按明确路径 `git add`，禁止 `git add -A` / `git add -f`；未获要求不推送。
- 本地静态服务：`node server.js --port 4173`（e2e 需要）；所有测试命令在仓库根目录执行；若本机需完整 node 路径可用 `C:\Users\Administrator\.config\opencode\tools\node\node.exe`。

## Review Focus

- 旧本地状态同时含 `101–112`、旧 `201–224`、旧 `301–324`，且旧 id 与新 id 数值重叠（如旧 211 茯茶镇 vs 新 211 回民街）：必须只迁移一次，刷新后不能把新 211 再次改成别的地点 → Task 2 core 迁移测试 + Task 3 e2e 本地迁移断言。
- 旧备份缺少 `referenceVersion` 导入时迁移；新备份已有 `referenceVersion` 但含新 id（如 211 回民街）导入时不得再迁移 → Task 2 core 序列化测试 + Task 3 e2e 导入 / 迁移断言。
- 月份 × 距离表在桌面同时纵向与横向滚动时，表头行、左上角 `月份 / 距离`、首列月份都要保持固定且背景不透明不露字；移动端不能因限高截断内容或产生页面横向溢出 → Task 4 e2e 桌面 sticky 滚动断言 + 既有 390 / 320 矩阵断言。
- 新参考地点字段完整性：重复 id、缺坐标、缺 `hoursNote`、非 `approx`、免费 / 付费缺必填提示、旧 id 坐标残留都会让地图或迁移出错 → Task 1 dataset 测试。
- 新类别 / 特殊名称的地图图标与文案：主题乐园 / 亲子乐园→ferris、名称或标签含「海洋」→ocean、含「动物」或「动物园」→zoo、街区→street、博物馆→museum、公园→park；图钉 title / aria-label 与 12 月本月 97 项保持一致 → Task 3 e2e 图钉审计断言。

---

### Task 1: 重编参考地点数据、坐标与 v23 缓存

**Files:**
- Modify: `assets/data.js`
- Modify: `assets/coords.js`
- Modify: `sw.js`
- Test: `tests/dataset.test.js`

**Interfaces:**
- Consumes: 现有 `assets/data.js` 的 `meta / cities / attractions / routes / legacyIdMap` 与旧 24 + 24 参考地点字段；`assets/coords.js` 的旧坐标。
- Produces:
  - `CARD_DATA.meta.referenceVersion === '2027.4'`
  - `CARD_DATA.freeSpots`: 56 项，id 201..256；`CARD_DATA.paidSpots`: 57 项，id 301..357
  - `CARD_DATA.referenceIdMap`: `{ '101': 201, …, '112': 220, '201': 201, …, '224': 253, '301': 301, …, '324': 312 }`（60 键）
  - `assets/coords.js`: 213 键（1..100 原样 + 201..256 / 301..357 新编号），参考地点全部 `precision: 'approx'`
  - `sw.js` 缓存名 `guanzhong-roam-2027-v23`，`PRECACHE` 15 项不变

- [ ] **Step 1: 写失败的数据集测试**

更新 `tests/dataset.test.js` 断言为以下新口径（保留旧 100 项年卡断言不变）：
- `freeSpots.length === 56`、ids 连续 `201..256`；`paidSpots.length === 57`、ids 连续 `301..357`；`allSpots.length === 213`、id 唯一。
- 城市分布固定：
  - free：`{ 西安:18, 咸阳:5, 渭南:5, 商洛:4, 铜川:4, 安康:4, 汉中:4, 延安:4, 运城:4, 十堰:4 }`
  - paid：`{ 西安:16, 咸阳:7, 渭南:5, 商洛:4, 铜川:4, 安康:4, 汉中:4, 延安:5, 运城:4, 十堰:4 }`
- 免费 / 付费固定名单与顺序按 spec「10 城重编名单与编号」（固定 `freeSpots.map(a=>a.name)` 与 `paidSpots.map(a=>a.name)` 数组）；重点检查 201 陕西历史博物馆、211 回民街、215 西安世博园、219 茯茶镇、224 韩城古城、233 陈炉古镇、253 十堰博物馆；301 兵马俑、307 长安十二时辰主题街区、308 丝路欢乐世界、310 华夏文旅海洋公园、317 乾陵、319 乐华恒业欢乐世界、324 华山、345 黄河壶口瀑布、354 郧阳青龙山恐龙蛋化石群国家地质公园、357 房县野人谷景区。
- 免费 / 付费字段校验沿用（`isFreeOpen/gatePrice:0/cardPrice:0/limit:null/grade:'—'/rule:'常年免费开放'/freeNote≥6/blurb≥8/reservationDays 0|1`；付费 `isPaidOpen/cardPrice:0/limit:null/paidNote 含「官方公告」/新地点 paidNote 含「未经官方页面核验」/rule/blurb`），并断言全部新地点 `openTime === null && closeTime === null && amapHours === null`、无「季节 / 当季 / 春秋」字样。
- `meta.referenceVersion === '2027.4'`；`referenceIdMap` 60 键，断言抽样：`101→201, 110→210, 111→219, 112→220, 201→201, 211→219, 212→220, 213→211, 217→233, 218→224, 224→253, 301→301, 306→306, 307→317, 308→318, 309→324, 310→345, 311→346, 312→350, 313→307, 314→325, 315→333, 316→329, 317→337, 318→341, 319→308, 320→309, 321→319, 322→310, 323→311, 324→312`；每个值都存在对应新地点，键集合恰为 `101..112 ∪ 201..224 ∪ 301..324`。
- 适宜月份组合分布锁定为：`{'1,2,3,4,5,6,7,8,9,10,11,12':94,'4,5,9,10':47,'3,4,5,9,10,11':18,'6,7,8':12,'6,7,8,9':7,'6,7,8,9,10':3,'4,5,6,7,8,9,10':21,'3,4,5':2,'1,2,12':2,'1,2,3,4,5,12':1,'5,6,7,8,9,10':2,'9,10,11':1,'4,5':1,'7,8,9,10':1,'4,5,6,9,10':1}`；12 月适宜 97 项（年卡 32 + 免费 42 + 付费 23）；全站 5A 11 项。
- 坐标：`Object.keys(coords).length === 213`；所有 freeSpots / paidSpots id 均有坐标且 `precision === 'approx'`；旧 `101` 不存在；旧坐标按新 id 抽样 `coords['219']` 为旧 211 茯茶镇 `(108.861, 34.492)`、`coords['233']` 为旧 217 陈炉古镇 `(109.166, 34.972)`、`coords['308']` 为旧 319 丝路欢乐世界 `(108.745, 34.248)`、`coords['317']` 为旧 307 乾陵 `(108.213, 34.576)`、`coords['324']` 为旧 309 华山 `(110.087, 34.479)`；旧 id `101` 与旧 25? 仅参考旧 101 移除；新增 65 个 id 坐标 name 非空且 `precision === 'approx'`。
- 开放时间：保留官方核验 `201 / 301 / 306 / 318`（旧 308 汉阳陵→新 318）具体窗口与说明；其余 `openTime/closeTime` 双 `null`；`amapHours` 非空仍为 117 项（旧 117 项保留），`amapHours` 为 null 的共 96 项（旧 4 官方 null + 旧 27 非官方 null + 新增 65 项），`hoursNote` 与 `amapHours` 空 / 非空二选一一致。
- `sw.js` 缓存名 `guanzhong-roam-2027-v23`（不残留 v22 / v21 / v20 / ...），`PRECACHE` 恰 15 项且含 `./assets/city-bounds.js`。
- 先运行 `node tests/dataset.test.js`，期望 FAIL（当前仍是 24 / 24、缺少新字段）。

- [ ] **Step 2: 重建 `assets/data.js`**

- 文件头注释改为「100 项年卡权益 + 56 处免费开放地点 + 57 处付费参考地点（2026-12-25 重编参考地点）」。
- `meta` 增加 `referenceVersion: '2027.4'`（保留 `catalogVersion: '2027.3'`、`compiledAt: '2026-12-18'`、`checkedAt: '2026-12-20'`）。
- 按 spec「10 城重编名单与编号」与附录 A 替换 `freeSpots`（56 项，201–256）与 `paidSpots`（57 项，301–357）：
  - 旧地点：克隆原对象，只改 `id`（保留原 `name / shortName / city / area / grade / category / tags / aliases / gatePrice / cardPrice / limit / rule / reservationDays / freeNote|paidNote / blurb / bestMonths / openTime / closeTime / hoursNote / amapHours`）。
  - 新地点：按附录 A 字段 + 统一模板补全（免费 / 付费模板见 spec 附录 A 头部说明）；`shortName` 使用附录中的值；`freeNote` / `blurb` / `tags` / `aliases` / `bestMonths` 原样写入；新付费 `grade` 用附录值（'4A' 或 '—'）；新地点 `hoursNote` 用 `'高德地图未收录具体时段；开放时间以景区官方公告为准。'`。
  - 保证每城先旧后新、城市顺序为 `西安 咸阳 渭南 商洛 铜川 安康 汉中 延安 运城 十堰`。
- 在 `legacyIdMap` 附近新增 `referenceIdMap` 对象（60 键，映射见 spec「编号迁移细节」），并在 `return { ... }` 导出 `referenceIdMap`。

- [ ] **Step 3: 重建 `assets/coords.js`**

- 保留 id 1–100 原坐标对象不变。
- 旧参考地点坐标按 `referenceIdMap` 搬到新 id（包含旧 101–112 → 新免费、旧 201–224 → 新免费、旧 301–324 → 新付费）；删除旧 id 中被搬走的条目（尤其 101–112、旧 201–224、旧 301–324 中所有已改号 id）。
- 65 个新地点按 spec 附录 A 的 `name / lng / lat` 添加 `{ lng, lat, name, precision: 'approx' }`。
- 文件头注释改为 213 项坐标。

- [ ] **Step 4: 升级 `sw.js`**

- `CACHE_NAME` 改为 `'guanzhong-roam-2027-v23'`；`PRECACHE` 仍为 15 项（不增删）。

- [ ] **Step 5: 运行数据集测试验证通过**

Run: `node tests/dataset.test.js`
Expected: PASS（100 年卡 + 56 免费 + 57 付费 / 10 城 / 8 路线 / 213 坐标 / v23 等全部通过）

- [ ] **Step 6: 提交**

```bash
git add assets/data.js assets/coords.js sw.js tests/dataset.test.js
git commit -m "feat: 重编 10 城 56 处免费与 57 处付费参考地点"
```

---

### Task 2: 参考编号迁移函数与状态版本

**Files:**
- Modify: `assets/core.js`
- Modify: `assets/app.js`
- Test: `tests/core.test.js`

**Interfaces:**
- Consumes: `CARD_DATA.referenceIdMap`（60 键）、`CARD_DATA.meta.referenceVersion === '2027.4'`（Task 1）。
- Produces:
  - `Core.remapReferenceIds(state, map)` → `{ state, changed }`：可传 `map`（对象，key 为旧 id 字符串，value 为新 id 数字）；不传时保留旧行为 `101–112 → 201–212`；对 `visits[].attractionId` 与 `plans[].stops` 改号，行程站点去重保序；不修改入参。
  - `Core.serializeState(state, now, catalogVersion, referenceVersion)` → JSON 字符串；第 4 参数非空字符串时在顶层写入 `referenceVersion`（`catalogVersion` 仍写 `2027.3`）。
  - 本地状态对象增加 `referenceVersion` 字段；读取旧本地状态 / 导入旧备份时按 `DATA.referenceIdMap` 一次性迁移并写入 `META.referenceVersion`。

- [ ] **Step 1: 写失败的 core 测试**

更新 `tests/core.test.js`：
- 免费 / 付费数量断言从 24 改为 56 / 57（`core.isFreeSpot(freeById[201])`、`paidById[301]` 仍成立；新增抽样 `freeById[256]`、`paidById[357]` 存在且分别 isFreeSpot / isPaidSpot）。
- `remapReferenceIds` 默认无 map 用例保持原断言（101–112 → 201–212）。
- 新增显式 map 用例：`const map = data.referenceIdMap;` 输入 visits `[101,111,112,211,213,319,324,301]`，期望 `[201,219,220,219,211,308,312,301]`；plans stops `[112, 3]`、`[324, 1]` 期望 `[[220, 3], [312, 1]]`；重复映射去重（例如 stops `[112, 212, 3]` → `[220, 3]`）；旧 id 不在 map 的 1 / 3 保持不动；不修改入参；校验 `r.changed === true`；对空输入返回 `{ state: null, changed: false }` / `{ state: [], changed: false }`。
- `serializeState` 四参数用例：`const raw = core.serializeState(state, '2026-12-17T00:00:00.000Z', '2027.3', '2027.4')`，`JSON.parse(raw).referenceVersion === '2027.4'`、`catalogVersion === '2027.3'`、`validateImport(raw, ALL_SPOTS)` 仍 ok 且 state 等价；三参数调用不写 `referenceVersion`（兼容旧断言）。
- 迁移后校验用例：用 `core.remapReferenceIds(oldState, map)` 得到的新 id（201 / 219 / 211 / 308 / 324 等）可被 `core.validateImport(..., ALL_SPOTS, ...)` 接受；旧 101 / 325? （旧 325 不存在）未知 id 仍被拒绝；`ALL_SPOTS` 在测试文件中更新为 `attractions.concat(freeSpots, paidSpots)`（213 项，含新增地点）。
- 运行 `node tests/core.test.js`，期望 FAIL（旧实现忽略 map，映射 101→201 会把 211 当旧编号改错 / 尚未支持第 4 参数）。

- [ ] **Step 2: 实现 `Core.remapReferenceIds(state, map)` 与 `serializeState` 第 4 参数**

- `assets/core.js`：
  - `remapReferenceIds` 增加可选参数 `map`；有 map 时用 `Object.prototype.hasOwnProperty.call(map, String(id))` 查表，值转 Number；无 map 时保留原 101–112→+100 逻辑；其余去重、克隆、不修改入参语义不变。
  - `serializeState` 增加第 4 参数 `referenceVersion`；`out` 构造时若 `typeof referenceVersion === 'string' && referenceVersion` 则 `out.referenceVersion = referenceVersion`。
- 运行 `node tests/core.test.js`，期望 PASS。

- [ ] **Step 3: 实现 app 状态读取 / 保存 / 导出 / 导入迁移**

- `assets/app.js`：
  - 读取本地状态（`loadInitialState`）：先做既有 `migrateLegacyState`（若 `catalogVersion` 不符）；若 `parsed.referenceVersion !== META.referenceVersion`，执行 `Core.remapReferenceIds(parsed, DATA.referenceIdMap || null)`，将 `parsed.referenceVersion = META.referenceVersion`，记录 `refMigrated = true`（或与旧 remap 合并）；`validateImport` 成功后把 `res.state.referenceVersion = META.referenceVersion`；有迁移 / 位置丢弃 / 版本不同且 `storageOk` 时写回；提示文案统一为「旧参考地点编号已按新目录迁移。」（不再写死 101–112→201–212；若 `DATA.referenceIdMap` 不存在则回退旧提示）。
  - 本地无记录：`Core.emptyState` 后设置 `state.referenceVersion = META.referenceVersion`。
  - `stateForStorage`：保留全部 state 字段（已含 `referenceVersion`）。
  - 导出备份（约 5225 行）：调用 `Core.serializeState(state, undefined, META.catalogVersion, META.referenceVersion)`。
  - 导入备份（`handleImportFile`）：以 `parsedBackup.referenceVersion !== META.referenceVersion` 判断旧备份；若不同，对 `parsedBackup.state` 调用 `Core.remapReferenceIds(parsedBackup.state, DATA.referenceIdMap || null)`，设置 `parsedBackup.referenceVersion = META.referenceVersion` 并回写 `text`；提示「旧参考地点编号已按新目录迁移。」；`validateImport` 后设置 `incoming.referenceVersion = META.referenceVersion`；`applyImport` 内 `saveState()` 落盘。
  - 保持 `catalogVersion: META.catalogVersion` 校验与 `schemaVersion: 1` 不变。
- 用 `node --check assets/app.js` 与 `node tests/core.test.js` 验证语法和 core PASS。

- [ ] **Step 4: 提交**

```bash
git add assets/core.js assets/app.js tests/core.test.js
git commit -m "feat: 参考地点编号重编迁移与 referenceVersion 状态"
```

---

### Task 3: 端到端口径与编号同步

**Files:**
- Modify: `tests/e2e.mjs`

**Interfaces:**
- Consumes: Task 1 的 213 项数据 / 新 id / 新坐标 / 新图标分布；Task 2 的 `referenceVersion` 状态字段与迁移函数。
- Produces: `tests/e2e.mjs` 与 213 项数据完全一致，仍为 880 项检查（`check(` 812 / 行首 754）；不新增 / 删除 `check()`。

- [ ] **Step 1: 先跑一次旧 e2e，记录失败基线**

Run: `node tests/e2e.mjs 2>&1 | Select-Object -Last 40`（PowerShell；或 Git Bash 管道）；期望大量 FAIL（旧计数 148 / 24 / 24、旧 id 与图标 / 本月数不匹配）。

- [ ] **Step 2: 按新口径同步测试常量与断言**

更新 `tests/e2e.mjs`（只改既有 evaluate / check，不增删 `check()`）：
- 全局计数：`148 → 213`、`免费开放地点 24 → 56`、`付费参考地点 24 → 57`、`24 免费 + 24 付费 → 56 免费 + 57 付费`、`1041 → 1694` 个 matrix chip、`148` 去重地点 → `213`、地图搜索 / 空态 / 摘要 / 导出 / 离线等全部总数。
- 城市计数：西安总 `58 → 66`（免费 18 + 付费 16 + 年卡 32）、西安当日可约 `33 → 39`、西安需提前预约 `25 → 27`；商洛 `14 → 20`；其他地图筛选计数按实际 DATA 计算更新（如 `#map-count`、清理后 `显示 213 / 213 处地点`）。
- 12 月 / 本月数：`53 → 97`（32 年卡 + 42 免费 + 23 付费）；用尽全年项后的数字按实际运行与 DATA 重新计算；`expectedMatrixCounts = [97, 97, 97, 115, 185, 187, 140, 140, 140, 195, 188, 113]`；matrix 当前月 chips 97、总 chip 1694、唯一 213。
- ID 替换：按 Task 1 的 `referenceIdMap` 更新所有测试样本 id（注意用一次性映射，避免链式替换；201–210、301–306 不变）。测试中重点样本建议：
  - 免费：`201` 陕历博（保留）、`211` 回民街（原 213）、`219` 茯茶镇（原 211）、`220` 袁家村（原 212）、`233` 陈炉古镇（原 217）、`224` 韩城古城（原 218）、`237` 安康博物馆（原 220）、`241` 天汉湿地公园（原 221）、`245` 延安革命纪念馆（原 222）、`249` 运城博物馆（原 223）、`253` 十堰博物馆（原 224）、`215` 西安世博园（新）。
  - 付费：`301` 兵马俑（保留）、`306` 碑林（保留）、`318` 汉阳陵（原 308）、`317` 乾陵（原 307）、`307` 长安十二时辰（原 313）、`308` 丝路欢乐世界（原 319）、`309` 玛雅海滩（原 320）、`310` 华夏文旅海洋公园（原 322）、`311` 曲江海洋极地公园（原 323）、`312` 秦岭四宝科学公园（原 324）、`319` 乐华恒业欢乐世界（原 321）、`324` 华山（原 309）、`325` 司马迁祠（原 314）、`329` 柞水溶洞（原 316）、`333` 药王山（原 315）、`337` 瀛湖（原 317）、`341` 石门栈道（原 318）、`345` 壶口瀑布（原 310）、`346` 黄帝陵（原 311）、`350` 永乐宫（原 312）、`344` 勉县武侯祠（新）。
  - 注意：测试中硬编码的 `openMapCardById(201/301/306/308)` 的 308 现在仍是汉阳陵（新 318? 不，新 308 是丝路欢乐世界！）——官方核验时间测试必须改用 `318`（汉阳陵）；`expectedHoursText` 仍需覆盖官方 201 / 301 / 306 / 318。
- 图钉审计：`pinAudit` 样本增加新地点（如 `paid313` 陕西自然博物馆 / `paid315` 华夏文旅水世界 / `paid319` 乐华恒业欢乐世界 / `paid324` 华山 / `free215` 西安世博园 等）；断言图标总数按新数据：`mountain 48 / wall 1 / historic 49 / zoo 3 / resort 8 / ocean 3 / theater 8 / museum 27 / snow 3 / redflag 6 / ferris 20 / street 19 / park 15 / book 1 / palette 2`；类型填充计数 `92 card / 8 discount / 56 free / 57 paid`；12 月 `seasonCount === 97`。
- `paidIds` / `paidRows` / `paidUnique` / `paidOnlyState` 等动态计数更新为 57 项（`paidRows = rows.slice(156, 213)`；`paidIds` 可用 `Array.from({ length: 57 }, (_, i) => i + 301)`）。
- 过滤计数：`5A 11`（西安 5A 5）、`当日可约 153`、`需提前预约 60`、`西安 66`、`西安 + 当日可约 39`、`西安 + 需提前预约 27`、`西安 + 亲子乐园 8`、`西安 12 月适宜 35`、`补贴票 8`；用尽全年项后 12 月本月数 97 → 96。
- 所有“当前状态” localStorage 写入 / 导入备份 fixture 加 `referenceVersion: '2027.4'`（如未来新状态 fixtures；旧迁移测试 fixture 保持缺省或旧 id 以测试迁移，但不要和当前状态样本混淆）。注意 `catalogVersion` 仍保持 `'2027.3'`。
- `version` / README 引用的断言（如 `sw v23`）与导出备份 `referenceVersion` 断言同步。
- 若 `tests/e2e.mjs` 还有硬编码的 4 个官方核验 id 顺序 `[201,301,306,308]`，改为 `[201,301,306,318]`。
- 修改后运行 `node tests/e2e.mjs`；预期通过 880/880。若仍有旧的 142 / 148 / 24 / 18 / 53 / 1041 / 旧 id 残留，按失败详情逐条修（不要改回动态期望；用实际 `CARD_DATA` 计算或新常量）。

- [ ] **Step 3: 确认 `check(` 总数未变**

Run: `node -e "const fs=require('fs');const s=fs.readFileSync('tests/e2e.mjs','utf8');console.log((s.match(/check\(/g)||[]).length,(s.match(/^check\(/gm)||[]).length)"`
Expected: `812 754`（与 HEAD 相同）。

- [ ] **Step 4: 提交**

```bash
git add tests/e2e.mjs
git commit -m "test: 同步 10 城参考地点重编后的端到端口径"
```

---

### Task 4: 月份 × 距离表冻结

**Files:**
- Modify: `tests/e2e.mjs`
- Modify: `assets/styles.css`

**Interfaces:**
- Consumes: 现有 `.ledger-matrix-wrap` / `.ledger-matrix thead th` / `.mx-corner` / `.mx-col` / `.mx-season` 结构与矩阵测试。
- Produces: 桌面端矩阵滚动容器限高 `min(72vh, 720px)` + 双轴滚动，表头行与左上角 / 首列 sticky 不透明；≤720px 移动端取消容器限高（保留横向滚动与首列固定）。

- [ ] **Step 1: 写失败的 e2e 断言（只改既有矩阵 check）**

在 `tests/e2e.mjs` 现有矩阵检查（约 1626 行「二维表设家：7 个固定距离档…」及其 evaluate `matrixHome` / 新增字段，不新增 `check()`）补充：
- 桌面 evaluate 读取 `.ledger-matrix-wrap`：`maxHeight` 为像素值 > 0 且 ≤ 720，`overflowX === 'auto'`，`overflowY === 'auto'`；`thead th` 计算 `position === 'sticky'`、`top === '0px'`、`backgroundColor === 'rgb(251, 246, 234)'`（不透明）；`.mx-corner` `position==='sticky'`、`left==='0px'`、`top==='0px'`，`zIndex` 为 4；`.mx-col` `position==='sticky'`、`top==='0px'`；`.mx-season` `left==='0px'`、`position==='sticky'`、背景不透明。
- 滚动前记录表头 th / 首行 / 首列位置；设置 `wrap.scrollTop = 300` 与 `wrap.scrollLeft = 200`，断言 `wrap.scrollTop > 0`、`wrap.scrollLeft > 0`、表头 `getBoundingClientRect().top` 不变（±1px）、首行 top 上移 >100px、首列 left 不变、`.mx-corner` 同时贴住容器左上；滚动后恢复 `scrollTop = 0 / scrollLeft = 0`。
- 移动端 390 / 320 既有矩阵断言补充：`.ledger-matrix-wrap` `maxHeight === 'none'`（或 `overflowY === 'visible'` / 不产生纵向裁切），仍可横向滚动（`scrollWidth > clientWidth` 时可滚），页面 `scrollWidth <= clientWidth`，首列 sticky 仍成立；表头行不强制 `position: sticky` 纵向贴顶（移动端可 `static`）但横向表头角落固定。
- 运行 `node tests/e2e.mjs`，期望失败（旧 CSS 无 `max-height` / `sticky` 表头）。

- [ ] **Step 2: 实现矩阵冻结 CSS**

- `assets/styles.css`：
  - `.ledger-matrix-wrap`：在 `margin: 14px 26px 22px;` 附近增加 `max-height: min(72vh, 720px); overflow: auto;`（替换 `overflow-x: auto;`；保留 `-webkit-overflow-scrolling: touch` 等）。
  - `.ledger-matrix thead th`（可复用 `.mx-corner, .mx-col`）：`position: sticky; top: 0; z-index: 3; background-color: var(--paper-light, #FCF8EE);`；`.mx-col` 现有 `background: rgba(244, 236, 220, 0.35)` 改为不透明纸色（如 `background-color: var(--paper-light, #FCF8EE); background-image: linear-gradient(...)` 可选，但不能透出底字）；`border-bottom` 保留。
  - `.mx-corner`：`position: sticky; left: 0; top: 0; z-index: 4; background-color: var(--paper-light, #FCF8EE);`（保留原 border / 字体）。
  - `.mx-season`：保持 `position: sticky; left: 0; z-index: 2;`，背景不透明（`var(--paper-light)` 已有；当前月 `.mx-row.is-season .mx-season` 透明渐变叠加在 paper-light 上需保持不透明）。
  - ≤720px 媒体查询（约 6307 行 `.ledger-matrix-wrap` 与 6627 行移动端 sticky 规则）：`.ledger-matrix-wrap { max-height: none; overflow-y: visible; }`（保留 `overflow-x: auto`，注意 CSS 中不能同时用 shorthand 覆盖掉横向滚动；如需可写 `overflow-x: auto; overflow-y: visible; max-height: none;`），移动端 `.ledger-matrix thead th` / `.mx-col` 可设 `position: static; top: auto;`（`.mx-corner` / `.mx-season` 仍固定左侧，`.mx-corner` z-index 3），确保首列与角落固定、页面不横向溢出。
- 运行 `node tests/e2e.mjs`，期望 880/880 PASS。
- 提交：

```bash
git add assets/styles.css tests/e2e.mjs
git commit -m "feat: 月份距离二维表冻结表头与首列"
```

---

### Task 5: 月份 × 距离表默认隐藏 50 km 以上列

**Files:**
- Modify: `assets/app.js`
- Modify: `assets/styles.css`
- Modify: `tests/e2e.mjs`

**Interfaces:**
- Consumes: 现有 `benefitMatrixHTML(items)`、`.ledger-matrix` 列结构、`ui` 状态、`syncBenefitResults(opts)`、矩阵既有桌面 / 移动 e2e。
- Produces:
  - `ui.matrixShowWide`（默认 `false`，仅内存；离开权益页重置为 `false`）。
  - 设家后默认表格 `class="ledger-matrix is-wide-hidden"`；50–100 km / 100–200 km / >200 km 的 `th.mx-col` 与 `td.mx-cell` 带 `mx-wide` 类；隐藏时这三列 `display: none`，其他列（≤5 / 5–10 / 10–20 / 20–50 km 及距离未知）可见。
  - 矩阵上方控制条按钮 `data-action="matrix-wide-toggle"`，`aria-controls="ledger-matrix"`，默认文案「显示 50 km 以上」/ `aria-pressed="false"`；展开后「隐藏 50 km 以上」/ `aria-pressed="true"`；未设家（无 50 km 以上列）时不渲染控制条。
  - 点击切换后重渲染矩阵、焦点留在切换按钮，读屏状态区播报「已显示 50 km 以上距离列，筛出 N 项」/「已隐藏 50 km 以上距离列，筛出 N 项」。

- [ ] **Step 1: 扩展 e2e 既有矩阵 check（保持 880 项，静态 `check(` 812 / 行首 754）**

在 `tests/e2e.mjs` 既有矩阵断言中补充（不新增 / 不删除 `check()`）：
- 设家默认：`.ledger-matrix` 带 `is-wide-hidden`；7 个列头中仅前 4 档（≤5 km、5–10 km、10–20 km、20–50 km）有可见矩形（`getClientRects().length > 0` / `getBoundingClientRect().width > 0`），`50–100 km` / `100–200 km` / `>200 km` 的 `th` 与首行对应 `td` 计算 `display === 'none'` 且无可见矩形；三列仍保留 `mx-wide` 类和列头计数；`matrixHome.chips === 1694` 等 DOM 口径不变。
- 控制条：`.matrix-wide-toggle` 存在、文案「显示 50 km 以上」、`aria-pressed="false"`、`aria-controls="ledger-matrix"`；点击后 7 列全部可见、按钮文案「隐藏 50 km 以上」、`aria-pressed="true"`、焦点在按钮、announcer 含「已显示 50 km 以上距离列」；再次点击恢复隐藏与默认文案、焦点仍在按钮、announcer 含「已隐藏 50 km 以上距离列」。
- 未设家 / 搜索空态：无 `matrix-wide-toggle`（或未渲染控制条），原有「未设家」单列断言保持。
- 移动端 390 / 320 既有矩阵断言补充：默认 `is-wide-hidden`、4 个窄列可见 + 宽列隐藏、切换按钮可见且不横向溢出；点击展开后仍可横向滚动、页面 `scrollWidth <= clientWidth`；点击恢复隐藏。
- 离开权益页再回来恢复默认隐藏（可在既有离页 / 视图重置附近断言 `RoamApp.ui.matrixShowWide === false` 或重新进入后矩阵带 `is-wide-hidden`）。
- 运行 `node tests/e2e.mjs`，期望 FAIL（旧实现无隐藏 / 按钮）。

- [ ] **Step 2: 实现 `assets/app.js`**

- `ui` 初始化增加 `matrixShowWide: false`；`applyRoute` 离开 benefits 时重置 `ui.matrixShowWide = false`（与 `ledgerSort` 重置并列）。
- 新增常量 / 辅助判断宽列：`['50–100 km', '100–200 km', '>200 km']`（按 `Core.DISTANCE_BANDS` 的 key 匹配），为 `benefitMatrixHTML` 的 `th.mx-col` 与对应 `td.mx-cell` 输出 `mx-wide` 类。
- `benefitMatrixHTML`：
  - 当存在宽列（设家）时，在表格前输出控制条：
    `<div class="matrix-wide-bar"><span class="matrix-wide-note">…</span><button class="matrix-wide-toggle" type="button" data-action="matrix-wide-toggle" aria-controls="ledger-matrix" aria-pressed="…">…</button></div>`
    默认 note「默认隐藏 50 km 以上距离列」、按钮「显示 50 km 以上」/false；`ui.matrixShowWide` 为 true 时 note「已显示 50 km 以上距离列」、按钮「隐藏 50 km 以上」/true。未设家时 cols 只有 `unset`，不输出控制条。
  - `<table class="ledger-matrix' + (ui.matrixShowWide ? '' : ' is-wide-hidden') + '" id="ledger-matrix">`（仅设家时加 `is-wide-hidden`；未设家不必加，或保持不隐藏单列）。
- 事件委托增加 `case 'matrix-wide-toggle'`：切换 `ui.matrixShowWide`；调用 `syncBenefitResults({})` 重渲染；重新聚焦 `#benefit-results [data-action="matrix-wide-toggle"]`（使用 `focusWithPreventScroll`）；把 `#benefit-announcer` 文本更新为「已显示 50 km 以上距离列，筛出 N 项」/「已隐藏 50 km 以上距离列，筛出 N 项」（N 取 `.filter-bar[data-result-count]`）。
- 不改筛选 / 行计数 / 矩阵 chip 数据与 `benefitSpotDistance()`。

- [ ] **Step 3: 实现 `assets/styles.css`**

- `.ledger-matrix.is-wide-hidden .mx-wide { display: none; }`（放在矩阵样式附近，确保覆盖表格单元格默认 display）。
- `.matrix-wide-bar`：`display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin: 12px 26px 0;`；`.matrix-wide-note` 小字（与 `.matrix-hint` 协调）；`.matrix-wide-toggle` 可点击按钮（最小高度 ≥36px，`:focus-visible` 轮廓，纸色底/墨线，样式与台账页按钮一致）；移动端 ≤720px 适当 margin `10px 16px 0`、按钮最小高度 ≥44px，320px 不溢出 / 换行。
- 确保隐藏列不影响表头 / 首列 sticky 与横向滚动布局；显示宽列后与原冻结行为一致。

- [ ] **Step 4: 运行测试验证通过**

Run: `node tests/e2e.mjs` → 期望 880/880 PASS；`node tests/dataset.test.js`、`node tests/core.test.js` PASS；静态 `check(` 总数 812 / 行首 754 不变；`git restore docs/screenshots` 还原 e2e 改写的非地图标准截图后再提交（如需保留新的 `desktop-benefits-matrix.png` 留给 Task 6 重拍并提交）。

- [ ] **Step 5: 提交**

```bash
git add assets/app.js assets/styles.css tests/e2e.mjs
git commit -m "feat: 月份距离表默认隐藏 50 km 以上距离列"
```

---

### Task 6: README、meta、真实环境验收与截图

**Files:**
- Modify: `README.md`
- Modify: `index.html`
- Modify: `docs/screenshots/desktop-map.png`、`desktop-map-trips.png`、`mobile-map.png`、`mobile-map-card.png`
- 清理临时文件与 `tests/node_modules` junction

**Interfaces:**
- Consumes: 前四任务全部实现与测试通过状态。
- Produces: 文档口径（56 免费 / 57 付费 / 213 地点 / referenceVersion 2027.4 / sw v23 / 矩阵冻结）与真实环境验收截图。

- [ ] **Step 1: 更新文档与 meta**

- `index.html` 第 7 行 meta description：`24 处免费开放地点与 24 处付费参考地点` → `56 处免费开放地点与 57 处付费参考地点`。
- `README.md`：
  - 首段及当前口径段落中的 24/24/148/1041/142 等旧口径同步为 56/57/213/1694（历史轮次摘要中标注历史纪实的旧数字保留，新增「第八轮调整摘要（2026-12-25：重编 10 城参考地点与矩阵冻结）」）。
  - 第八轮摘要写明：免费 201–256 56 处 + 付费 301–357 57 处（西安 34、咸阳 12、渭南 10、商洛/铜川/安康/汉中/运城/十堰各 8、延安 9）+ 年卡 100 = 213；新增主题乐园 / 亲子 / 步行街 / 博物馆 / 公园等；`referenceVersion: '2027.4'` 与旧编号自动迁移；月份 × 距离表桌面冻结表头与首列、移动端横向滚动，且 50 km 以上三列默认隐藏（可点「显示 50 km 以上」展开）；`sw.js` v23、`PRECACHE` 15 项；测试与字体说明。
  - 数据来源 / 坐标 / 参考提示段落更新为 213 项、56/57、元数据；地图段落更新 213 图钉、56 免费 / 57 付费、12 月 97 项本月、图标 15 类分布（mountain 48 / wall 1 / historic 49 / zoo 3 / resort 8 / ocean 3 / theater 8 / museum 27 / snow 3 / redflag 6 / ferris 20 / street 19 / park 15 / book 1 / palette 2）。
  - 目录结构 `data.js / coords.js / app.js / core.js / sw.js (v23)` 与测试输出说明更新；字体不变（未重新子集化，缺失字符仍系统回退）。
- 运行 `node tests/dataset.test.js`、`node tests/core.test.js` 确认通过（改文档后再确认测试）。

- [ ] **Step 2: 真实高德环境验收与重拍截图**

- 前提：本地服务 `node server.js --port 4173` 运行中；不读取 / 输出 / 提交 `assets/map-config.js` 内容。
- 写临时 Playwright 验收脚本（放 `tests/_live-check.mjs`，结束删除）使用与第七轮相同的演示状态（家 `{108.947, 34.261}`、我的位置 `{108.968723, 34.217444}`、激活日 `2026-12-01`、打卡 #5 / #12、行程「长安亲子一日」`{5,83,76}`，并写入 `referenceVersion: '2027.4'`），在 1440×1000 / 390×844 / 320×640 真实上下文打开 `#/map` 与 `#/benefits`：
  - 三端真实 DOM：213 图钉（92 年卡 + 8 补贴票 + 56 免费 + 57 付费）、0 等级数字牌 / 0「本月」纸签、97 项本月单圈金环（3 层阴影金色 1 处、无 transform）、15 类图标分布与数据一致、10 城 18 环边界、0 聚合、恰 1 个 `tabindex="0"`、高德 `.amap-logo` 可见、无横向溢出、0 console.error / pageerror。
  - 桌面 1440 权益表 213 行、`.ledger-table-wrap` 冻结表头（沿用第七轮验证）；切到「月份 × 距离」视图验证默认隐藏 50–100 / 100–200 / >200 km 三列（`.ledger-matrix.is-wide-hidden`）、仅 4 个 ≤50 km 档可见、控制条按钮「显示 50 km 以上」可展开 7 列并再次隐藏；`.ledger-matrix-wrap` 限高、纵向 / 横向滚动后 `thead th` 与 `.mx-corner` 保持贴顶 / 贴左、首列 `.mx-season` 固定且背景不透明。
  - 390 / 320 移动端权益表仍为卡片布局（213 行、表头隐藏、无横向溢出）；月份 × 距离表默认隐藏宽列、可展开、容器横向可滚、首列固定、`max-height: none`、无页面横向溢出。
  - 重拍 4 张地图截图（`desktop-map.png` 搜索「陕西历史博物馆」打开 201 预览卡；`desktop-map-trips.png` 行程地图 3 站；`mobile-map.png` 390 全部 213 图钉；`mobile-map-card.png` 展开筛选搜索「秦始皇帝陵」打开 301 兵马俑预览卡）；同时保留 e2e 生成的 `desktop-benefits-matrix.png`、`mobile-benefits-matrix.png` 以反映 50 km 以上默认隐藏后的矩阵界面。
- 更新 README 截图说明中的真实 DOM 数字（213 图钉、56/57、97 本月、2026-12-25 重拍）。

- [ ] **Step 3: 清理与最终验证**

- 删除临时脚本（`tests/_live-check.mjs`、`tests/_geo-check.mjs`、`tests/_geo-query.mjs` 等）、临时截图；删除 `tests/node_modules` junction（不要提交）；停止本地服务；`git restore` 还原 e2e 改写的其它非地图标准截图（确认修改只剩 README.md、index.html、4 张地图截图与 `desktop-benefits-matrix.png` / `mobile-benefits-matrix.png`）。
- 运行 `node tests/dataset.test.js`、`node tests/core.test.js`、`node tests/e2e.mjs` 全部 PASS；脚本确认 `tests/e2e.mjs` 中 `check(` 总数仍为 812 / 行首 754（e2e 报告 880/880）。
- 检查 `git status --short`：不得出现 `assets/map-config.js` 或 `docs/ai-upgrade-check-prompt.md` 变更；不得有多余未跟踪文件。

- [ ] **Step 4: 提交**

```bash
git add README.md index.html docs/screenshots/desktop-map.png docs/screenshots/desktop-map-trips.png docs/screenshots/mobile-map.png docs/screenshots/mobile-map-card.png docs/screenshots/desktop-benefits-matrix.png docs/screenshots/mobile-benefits-matrix.png
git commit -m "docs: 记录 10 城参考地点重编与矩阵冻结并重拍截图"
```
