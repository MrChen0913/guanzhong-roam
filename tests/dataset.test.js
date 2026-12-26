'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const vm = require('vm');

const dataPath = path.join(__dirname, '..', 'assets', 'data.js');
assert.ok(fs.existsSync(dataPath), '缺少 assets/data.js');

const { meta, cities, attractions, freeSpots, paidSpots, routes, legacyIdMap, referenceIdMap } = require(dataPath);
const core = require(path.join(__dirname, '..', 'assets', 'core.js'));

// —— 规模与元信息 ——
assert.strictEqual(attractions.length, 100, '应有 100 项权益');
assert.strictEqual(meta.totalCount, 100, 'meta.totalCount 应为 100');
assert.strictEqual(meta.catalogVersion, '2027.3', '目录版本应为 2027.3');
assert.strictEqual(meta.cardPrice, 200, '平台售价应为 200');
assert.strictEqual(meta.validDays, 365, '有效期应为 365 天');
assert.strictEqual(meta.compiledAt, '2026-12-18', '目录版本日期应为 2026-12-18');
assert.strictEqual(meta.checkedAt, '2026-12-20', '核对日期应为 2026-12-20');
assert.strictEqual(meta.referenceVersion, '2027.4', '参考地点目录版本应为 2027.4');
assert.ok(meta.disclaimer && meta.disclaimer.indexOf('官方小程序') !== -1, '必须有以官方小程序为准的声明');
assert.ok(meta.disclaimer.indexOf('100 项') !== -1, '声明应写 100 项');

// —— ID 唯一且连续 ——
const ids = attractions.map((a) => a.id).sort((a, b) => a - b);
assert.deepStrictEqual(ids, Array.from({ length: 100 }, (_, i) => i + 1), 'ID 应为 1..100 且唯一');

// —— 城市口径 ——
const expectedCityCounts = {
  西安: 32, 咸阳: 8, 渭南: 8, 商洛: 12, 铜川: 5,
  安康: 5, 汉中: 1, 延安: 3, 运城: 15, 十堰: 11,
};
const cityCounts = {};
attractions.forEach((a) => { cityCounts[a.city] = (cityCounts[a.city] || 0) + 1; });
assert.deepStrictEqual(cityCounts, expectedCityCounts, '城市分布应为 10 城共 100 项');
assert.strictEqual(cities.length, 10, 'cities 应列出 10 城');
assert.deepStrictEqual(cities.map((c) => c.name).sort(), Object.keys(expectedCityCounts).sort(), 'cities 与权益中的城市一致');

// —— 字段与权益口径 ——
const allowedGrades = ['5A', '4A', '3A', '2A', 'A', '—'];
const allowedCategories = ['自然山水', '历史人文', '博物馆', '演艺演出', '亲子乐园', '主题乐园', '冰雪运动', '红色旅游', '休闲度假', '图书馆', '美术馆', '街区', '公园'];
const allowedRules = [
  '全年不限',
  '法定节假日不可用',
  '春节、五一、十一不可用',
  '五一、十一不可用',
  '农历三月初一至十五不可用',
  '周一闭馆不可用',
  '5月-10月可用',
  '仅含园内小火车',
  '全年不限，MR眼镜体验现场需付费',
];
const seenCities = new Set(cities.map((c) => c.name));

attractions.forEach((a) => {
  assert.ok(a.name && a.city && a.area && a.category && a.blurb, `#${a.id} 基础字段完整`);
  assert.ok(seenCities.has(a.city), `#${a.id} 城市须在 cities 中：${a.city}`);
  assert.ok(allowedGrades.indexOf(a.grade) !== -1, `#${a.id} 等级非法：${a.grade}`);
  assert.ok(allowedCategories.indexOf(a.category) !== -1, `#${a.id} 类别非法：${a.category}`);
  assert.ok(Array.isArray(a.tags) && a.tags.length >= 1, `#${a.id} 至少一个标签`);
  assert.ok(typeof a.gatePrice === 'number' && a.gatePrice > 0, `#${a.id} 门票参考价应为正数`);
  assert.ok(typeof a.cardPrice === 'number' && a.cardPrice >= 0, `#${a.id} 卡内价不能为负`);
  assert.ok(a.cardPrice <= a.gatePrice, `#${a.id} 卡内价不应高于门票价`);
  assert.ok([0, 1, 2].indexOf(a.reservationDays) !== -1, `#${a.id} 预约天数只能是 0/1/2`);
  assert.ok(a.blurb.length >= 8, `#${a.id} 简介太短`);
  assert.ok(Array.isArray(a.aliases) && a.aliases.length >= 1, `#${a.id} 至少一个别名`);

  assert.ok(a.limit === 1 || a.limit === 3, `#${a.id} 可用次数应为 1 或 3`);
  assert.ok(allowedRules.indexOf(a.rule) !== -1, `#${a.id} 使用规则非法：${a.rule}`);
});

// —— 关键口径抽查（2027.3 新目录） ——
const byId = Object.fromEntries(attractions.map((a) => [a.id, a]));
assert.strictEqual(byId[1].name, '武当山风景区（新）');
assert.strictEqual(byId[1].city, '十堰');
assert.strictEqual(byId[1].area, '丹江口市');
assert.strictEqual(byId[1].grade, '5A');
assert.strictEqual(byId[1].gatePrice, 240);
assert.strictEqual(byId[1].cardPrice, 120);
assert.strictEqual(byId[1].limit, 1);
assert.strictEqual(byId[1].rule, '法定节假日不可用');
assert.strictEqual(byId[1].reservationDays, 1);
assert.ok(byId[1].blurb.includes('免门票') && byId[1].blurb.includes('景交车'), '武当山需说明免门票与景交车自理');
assert.strictEqual(byId[2].name, '金丝峡');
assert.strictEqual(byId[3].name, '西安城墙');
assert.strictEqual(byId[4].name, '大唐芙蓉园');
[...attractions, ...freeSpots, ...paidSpots].forEach((a) => {
  assert.ok(a.name.indexOf('折扣票') === -1, `#${a.id} 名称不应包含「折扣票」：${a.name}`);
});
assert.strictEqual(byId[2].city, '商洛');
assert.strictEqual(byId[2].area, '商南县');
assert.strictEqual(byId[2].gatePrice, 100);
assert.strictEqual(byId[2].cardPrice, 50);
assert.strictEqual(byId[2].limit, 1);
assert.strictEqual(byId[2].rule, '法定节假日不可用');
assert.strictEqual(byId[2].reservationDays, 0);
assert.strictEqual(byId[3].cardPrice, 30);
assert.strictEqual(byId[3].limit, 1);
assert.strictEqual(byId[3].rule, '全年不限');
assert.strictEqual(byId[4].gatePrice, 120);
assert.strictEqual(byId[4].cardPrice, 60);
assert.strictEqual(byId[4].limit, 1);
assert.strictEqual(byId[4].rule, '全年不限');
assert.strictEqual(byId[12].limit, 3);
assert.strictEqual(byId[12].rule, '全年不限');
assert.strictEqual(byId[13].limit, 3);
assert.strictEqual(byId[14].limit, 3);
assert.strictEqual(byId[15].limit, 3);
assert.strictEqual(byId[5].gatePrice, 80, '动物园门票参考价 80');
assert.strictEqual(byId[5].limit, 1);
assert.strictEqual(byId[6].gatePrice, 40, '翠华山门票参考价 40');
assert.strictEqual(byId[6].limit, 3);
assert.strictEqual(byId[7].gatePrice, 40);
assert.strictEqual(byId[8].gatePrice, 25);
assert.strictEqual(byId[9].gatePrice, 25);
assert.strictEqual(byId[10].gatePrice, 50);
assert.strictEqual(byId[15].reservationDays, 2, '古城烽火需提前 2 天预约');
assert.strictEqual(byId[21].city, '运城', '鹳雀楼属运城');
assert.strictEqual(byId[22].city, '十堰', '九龙瀑大峡谷属十堰郧阳');
assert.strictEqual(byId[27].gatePrice, 65);
assert.strictEqual(byId[29].gatePrice, 70);
assert.strictEqual(byId[32].gatePrice, 55);
assert.strictEqual(byId[34].gatePrice, 20);
assert.strictEqual(byId[39].gatePrice, 100);
assert.strictEqual(byId[40].city, '渭南', '梁带村属渭南韩城');
assert.strictEqual(byId[43].city, '十堰', '五龙河属十堰');
assert.strictEqual(byId[43].gatePrice, 50);
assert.strictEqual(byId[44].gatePrice, 60);
assert.strictEqual(byId[46].gatePrice, 25);
assert.strictEqual(byId[48].gatePrice, 25);
assert.strictEqual(byId[50].gatePrice, 35);
assert.strictEqual(byId[52].city, '延安', '甘泉大峡谷属延安');
assert.strictEqual(byId[59].name, '东岳庙');
assert.strictEqual(byId[64].city, '汉中', '黎坪属汉中');
assert.strictEqual(byId[64].gatePrice, 45);
assert.strictEqual(byId[68].name, '白河庙山寨景区');
assert.strictEqual(byId[69].gatePrice, 15);
assert.strictEqual(byId[71].gatePrice, 25);
assert.strictEqual(byId[76].name, '电视塔-恐龙世界大冒险VR');
assert.strictEqual(byId[76].gatePrice, 50, '恐龙世界大冒险 VR 门票参考价 50');
assert.strictEqual(byId[76].limit, 3);
assert.strictEqual(byId[78].gatePrice, 40);
assert.strictEqual(byId[81].grade, '4A', '秦巴生态植物园应为 4A');
assert.strictEqual(byId[81].gatePrice, 40);
[86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100].forEach((id) => {
  assert.strictEqual(byId[id].cardPrice, 0, `#${id} 新免费项`);
});
assert.strictEqual(byId[86].name, '临晋县衙');
assert.strictEqual(byId[86].city, '运城');
assert.strictEqual(byId[86].area, '临猗县');
assert.strictEqual(byId[86].limit, 3);
assert.strictEqual(byId[87].city, '运城');
assert.strictEqual(byId[88].reservationDays, 1);
assert.strictEqual(byId[89].city, '安康');
assert.strictEqual(byId[89].limit, 1);
assert.strictEqual(byId[89].rule, '全年不限');
assert.strictEqual(byId[90].gatePrice, 49);
assert.strictEqual(byId[90].limit, 1);
assert.strictEqual(byId[90].rule, '全年不限');
assert.strictEqual(byId[91].city, '渭南');
assert.strictEqual(byId[92].city, '铜川');
assert.strictEqual(byId[93].city, '咸阳');
assert.strictEqual(byId[94].city, '商洛');
assert.strictEqual(byId[94].limit, 1);
assert.strictEqual(byId[95].city, '商洛');
assert.strictEqual(byId[95].limit, 1);
assert.strictEqual(byId[95].rule, '全年不限');
assert.strictEqual(byId[96].city, '商洛');
assert.strictEqual(byId[97].city, '商洛');
assert.strictEqual(byId[97].gatePrice, 69);
assert.strictEqual(byId[98].city, '西安');
assert.strictEqual(byId[98].gatePrice, 19.9);
assert.strictEqual(byId[99].city, '西安');
assert.strictEqual(byId[99].reservationDays, 1);
assert.strictEqual(byId[100].name, '常宁宫园林酒店游泳馆');
assert.strictEqual(byId[100].city, '西安');
assert.strictEqual(byId[100].gatePrice, 98);
assert.ok(!attractions.some((a) => a.name.indexOf('桃花溪') !== -1), '桃花溪不应再是有效条目');

const freeList = attractions.filter((a) => a.cardPrice === 0);
const discountList = attractions.filter((a) => a.cardPrice > 0);
assert.strictEqual(discountList.length, 8, '补贴票应为 8 项');
assert.strictEqual(freeList.length, 92, '免费权益应为 92 项');
assert.deepStrictEqual(discountList.map((a) => a.id).sort((a, b) => a - b), [1, 2, 3, 4, 12, 13, 14, 15]);
assert.deepStrictEqual(attractions.filter((a) => a.grade === '5A').map((a) => a.id).sort((a, b) => a - b), [1, 2, 3, 4], '5A 应为 1/2/3/4');

// —— 次数与使用规则口径（2026-12-19 官方列表补全） ——
assert.strictEqual(attractions.filter((a) => a.limit === 1).length, 42, '1 次项应为 42 项');
assert.strictEqual(attractions.filter((a) => a.limit === 3).length, 58, '3 次项应为 58 项');
const ruleCounts = {};
attractions.forEach((a) => { ruleCounts[a.rule] = (ruleCounts[a.rule] || 0) + 1; });
assert.deepStrictEqual(ruleCounts, {
  全年不限: 51,
  法定节假日不可用: 36,
  '春节、五一、十一不可用': 4,
  '五一、十一不可用': 3,
  农历三月初一至十五不可用: 2,
  周一闭馆不可用: 1,
  '5月-10月可用': 1,
  仅含园内小火车: 1,
  '全年不限，MR眼镜体验现场需付费': 1,
}, '规则分布应为归一化后的 9 种');
[30, 37, 42, 88].forEach((id) => {
  assert.strictEqual(byId[id].rule, '春节、五一、十一不可用', `#${id} 春节、五一、十一不可用`);
});
[22, 43, 97].forEach((id) => {
  assert.strictEqual(byId[id].rule, '五一、十一不可用', `#${id} 五一、十一不可用`);
});
[46, 48].forEach((id) => {
  assert.strictEqual(byId[id].rule, '农历三月初一至十五不可用', `#${id} 农历三月初一至十五不可用`);
});
assert.strictEqual(byId[25].rule, '周一闭馆不可用');
assert.strictEqual(byId[63].rule, '5月-10月可用');
assert.strictEqual(byId[96].rule, '仅含园内小火车');
assert.strictEqual(byId[80].rule, '全年不限，MR眼镜体验现场需付费');
assert.strictEqual(byId[17].rule, '全年不限');
assert.strictEqual(byId[5].rule, '法定节假日不可用');

// —— 适宜月份（2026-12-19 复核） ——
function assertBestMonths(a) {
  assert.ok(!Object.prototype.hasOwnProperty.call(a, 'bestSeason'), `#${a.id} 不应再有 bestSeason 字段`);
  assert.ok(Array.isArray(a.bestMonths) && a.bestMonths.length >= 1, `#${a.id} 缺少 bestMonths 数组`);
  a.bestMonths.forEach((m, i) => {
    assert.ok(Number.isInteger(m) && m >= 1 && m <= 12, `#${a.id} bestMonths 只允许 1–12 整数`);
    if (i > 0) assert.ok(m > a.bestMonths[i - 1], `#${a.id} bestMonths 应严格升序去重`);
  });
}
attractions.forEach(assertBestMonths);
const allMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
// 与简介/标签/规则逐项复核后修正的 6 项
[9, 55].forEach((id) => assert.deepStrictEqual(byId[id].bestMonths, [6, 7, 8, 9, 10], `#${id} 应含秋季 9–10 月`));
[23, 24, 72].forEach((id) => assert.deepStrictEqual(byId[id].bestMonths, allMonths, `#${id} 应全年适宜`));
assert.deepStrictEqual(byId[98].bestMonths, [6, 7, 8, 9], '#98 荷苑含秋日 9 月');
// 抽检保留项
assert.deepStrictEqual(byId[1].bestMonths, [4, 5, 9, 10], '#1 武当山');
assert.deepStrictEqual(byId[10].bestMonths, allMonths, '#10 城市观光车全年');
assert.deepStrictEqual(byId[47].bestMonths, [1, 2, 12], '#47 圣天湖冬季天鹅');
assert.deepStrictEqual(byId[65].bestMonths, [5, 6, 7, 8, 9, 10], '#65 望仙大峡谷');
assert.deepStrictEqual(byId[90].bestMonths, [4, 5], '#90 芍药谷春末');
assert.deepStrictEqual(byId[4].bestMonths, [1, 2, 3, 4, 5, 12], '#4 大唐芙蓉园');
assert.deepStrictEqual(byId[44].bestMonths, [4, 5, 6, 7, 8, 9, 10], '#44 木王');
assert.deepStrictEqual(byId[18].bestMonths, [9, 10, 11], '#18 少华山秋季红叶');

// —— 旧 ID 迁移映射 ——
assert.ok(legacyIdMap && typeof legacyIdMap === 'object', '应导出 legacyIdMap');
assert.strictEqual(Object.keys(legacyIdMap).length, 84, '旧 ID 映射应有 84 个键');
for (let oldId = 1; oldId <= 58; oldId += 1) {
  assert.strictEqual(legacyIdMap[String(oldId)], oldId + 2, `旧 #${oldId} 应映射到新 #${oldId + 2}`);
}
assert.strictEqual(legacyIdMap['59'], null, '旧 59（平利桃花溪）应无对应新条目');
for (let oldId = 60; oldId <= 84; oldId += 1) {
  assert.strictEqual(legacyIdMap[String(oldId)], oldId + 1, `旧 #${oldId} 应映射到新 #${oldId + 1}`);
}
const migrationTargets = Object.values(legacyIdMap).filter((v) => v != null);
assert.strictEqual(migrationTargets.length, 83);
assert.strictEqual(new Set(migrationTargets).size, 83);
assert.ok(migrationTargets.every((v) => v >= 1 && v <= 100 && byId[v]), '旧 ID 映射目标应全部存在');
assert.strictEqual(legacyIdMap[String(1)], 3, '旧 #1 西安城墙 → 新 #3');

// —— 参考地点重编映射（2027.4：旧 101–112 / 201–224 / 301–324 → 新编号） ——
assert.ok(referenceIdMap && typeof referenceIdMap === 'object', '应导出 referenceIdMap');
const referenceKeys = Object.keys(referenceIdMap);
assert.strictEqual(referenceKeys.length, 60, 'referenceIdMap 应恰有 60 个键');
const expectedReferenceKeys = [];
for (let oldId = 101; oldId <= 112; oldId += 1) expectedReferenceKeys.push(String(oldId));
for (let oldId = 201; oldId <= 224; oldId += 1) expectedReferenceKeys.push(String(oldId));
for (let oldId = 301; oldId <= 324; oldId += 1) expectedReferenceKeys.push(String(oldId));
assert.deepStrictEqual(referenceKeys.slice().sort(), expectedReferenceKeys.slice().sort(), 'referenceIdMap 键集合应恰为 101..112 ∪ 201..224 ∪ 301..324');
const referenceSamples = {
  '101': 201, '110': 210, '111': 219, '112': 220,
  '201': 201, '211': 219, '212': 220, '213': 211, '217': 233, '218': 224, '224': 253,
  '301': 301, '306': 306, '307': 317, '308': 318, '309': 324, '310': 345, '311': 346, '312': 350,
  '313': 307, '314': 325, '315': 333, '316': 329, '317': 337, '318': 341, '319': 308, '320': 309,
  '321': 319, '322': 310, '323': 311, '324': 312,
};
Object.keys(referenceSamples).forEach((key) => {
  assert.strictEqual(referenceIdMap[key], referenceSamples[key], `旧参考编号 ${key} 应映射到 ${referenceSamples[key]}`);
});
for (let oldId = 101; oldId <= 110; oldId += 1) {
  assert.strictEqual(referenceIdMap[String(oldId)], oldId + 100, `旧免费 ${oldId} 应映射到 ${oldId + 100}`);
}
for (let oldId = 201; oldId <= 210; oldId += 1) {
  assert.strictEqual(referenceIdMap[String(oldId)], oldId, `旧免费 ${oldId} 编号不变`);
}
for (let oldId = 301; oldId <= 306; oldId += 1) {
  assert.strictEqual(referenceIdMap[String(oldId)], oldId, `旧付费 ${oldId} 编号不变`);
}
const referenceTargets = Object.values(referenceIdMap);
assert.ok(referenceTargets.every((v) => v != null), 'referenceIdMap 不应有 null 值');
const referenceById = Object.fromEntries(freeSpots.concat(paidSpots).map((a) => [a.id, a]));
referenceTargets.forEach((v) => {
  assert.ok(referenceById[v], `referenceIdMap 目标 #${v} 应存在对应新参考地点`);
});

// —— 路线 ——
assert.ok(Array.isArray(routes) && routes.length >= 8, '至少 8 条精选路线');
const routeIds = new Set();
routes.forEach((r) => {
  assert.ok(r.id && r.title && r.city && r.summary && r.theme, `路线 ${r.id || '?'} 字段完整`);
  assert.ok(!routeIds.has(r.id), `路线 ID 重复：${r.id}`);
  routeIds.add(r.id);
  assert.ok(seenCities.has(r.city), `路线 ${r.id} 城市非法`);
  assert.ok(Array.isArray(r.days) && r.days.length >= 1, `路线 ${r.id} 需有日程`);
  let stopCount = 0;
  r.days.forEach((d) => {
    assert.ok(d.label && Array.isArray(d.itemIds) && d.itemIds.length >= 1, `路线 ${r.id} 日程格式`);
    d.itemIds.forEach((id) => {
      assert.ok(byId[id], `路线 ${r.id} 引用了未知景点 ${id}`);
      stopCount += 1;
    });
  });
  assert.ok(stopCount >= 2, `路线 ${r.id} 至少 2 站`);
  r.days.forEach((d) => d.itemIds.forEach((id) => {
    assert.strictEqual(byId[id].city, r.city, `路线 ${r.id} 的景点 #${id} 应与路线同城`);
  }));
});
const routeStops = Object.fromEntries(routes.map((r) => [r.id, r.days.map((d) => d.itemIds)]));
assert.deepStrictEqual(routeStops['xian-changan-family'], [[5, 83, 76]]);
assert.deepStrictEqual(routeStops['xian-huyi-mountain'], [[7, 62]]);
assert.deepStrictEqual(routeStops['xian-west-indoor'], [[25, 74, 11]]);
assert.deepStrictEqual(routeStops['xian-lintong-show'], [[73, 14]]);
assert.deepStrictEqual(routeStops['hancheng-culture'], [[35, 41, 38]]);
assert.deepStrictEqual(routeStops['tongchuan-zhaojin'], [[48, 46]]);
assert.deepStrictEqual(routeStops['yuncheng-two-days'], [[21, 45], [37, 30]]);
assert.deepStrictEqual(routeStops['shiyan-yunyang-two-days'], [[54, 79], [22, 84]]);

// —— 免费开放地点（年卡之外，56 项，编号 201–256） ——
assert.ok(Array.isArray(freeSpots), '应导出 freeSpots 数组');
assert.strictEqual(freeSpots.length, 56, '免费开放地点应为 56 项');
assert.deepStrictEqual(freeSpots.map((a) => a.id), Array.from({ length: 56 }, (_, i) => i + 201), '免费开放地点 ID 应为 201..256');
assert.deepStrictEqual(freeSpots.map((a) => a.name), [
  '陕西历史博物馆', '西安博物院', '大唐不夜城', '大明宫国家遗址公园', '曲江池遗址公园', '兴庆宫公园',
  '汉城湖景区', '昆明池·七夕公园', '永兴坊', '诗经里', '回民街', '西安图书馆',
  '西安美术馆', '陕西考古博物馆', '西安世博园', '西安浐灞国家湿地公园', '白鹿原·白鹿仓景区', '陕西科学技术馆',
  '茯茶镇', '袁家村', '兴平马嵬驿民俗文化村', '咸阳湖景区', '清渭楼美术博物馆',
  '韩城古城', '渭南市博物馆', '富平中华郡文化旅游景区', '大荔同州湖景区', '渭南老街',
  '棣花古镇', '山阳漫川古镇', '柞水凤凰古镇', '商洛市博物馆',
  '陈炉古镇', '陕甘边革命根据地照金纪念馆', '铜川博物馆', '铜川人民公园',
  '安康博物馆', '石泉老街', '后柳水乡', '安康汉江龙舟文化园',
  '汉中天汉湿地公园', '汉中市博物馆（古汉台）', '勉县诸葛古镇', '宁强青木川古镇',
  '延安革命纪念馆', '枣园革命旧址', '杨家岭革命旧址', '延安红街',
  '运城博物馆', '运城禹都公园', '永济市博物馆', '河津市博物馆',
  '十堰博物馆', '十堰人民公园', '十堰四方山植物园', '郧阳汉江公园',
], '免费开放地点名单与顺序应固定');
const freeCityCounts = {};
freeSpots.forEach((a) => { freeCityCounts[a.city] = (freeCityCounts[a.city] || 0) + 1; });
assert.deepStrictEqual(freeCityCounts, {
  西安: 18, 咸阳: 5, 渭南: 5, 商洛: 4, 铜川: 4,
  安康: 4, 汉中: 4, 延安: 4, 运城: 4, 十堰: 4,
}, '免费开放地点城市分布应固定');
assert.deepStrictEqual(freeSpots.map((a) => a.city), [
  '西安', '西安', '西安', '西安', '西安', '西安', '西安', '西安', '西安', '西安',
  '西安', '西安', '西安', '西安', '西安', '西安', '西安', '西安',
  '咸阳', '咸阳', '咸阳', '咸阳', '咸阳',
  '渭南', '渭南', '渭南', '渭南', '渭南',
  '商洛', '商洛', '商洛', '商洛',
  '铜川', '铜川', '铜川', '铜川',
  '安康', '安康', '安康', '安康',
  '汉中', '汉中', '汉中', '汉中',
  '延安', '延安', '延安', '延安',
  '运城', '运城', '运城', '运城',
  '十堰', '十堰', '十堰', '十堰',
], '免费开放地点城市顺序应固定（每城先旧后新）');
assert.ok(freeSpots.some((a) => a.city !== '西安' && a.city !== '咸阳'), '免费开放地点不应全部集中在西安 / 咸阳');
freeSpots.forEach((a) => {
  assert.strictEqual(a.isFreeOpen, true, `#${a.id} 应标记 isFreeOpen`);
  assert.strictEqual(a.gatePrice, 0, `#${a.id} 门票为 0`);
  assert.strictEqual(a.cardPrice, 0, `#${a.id} 卡内价为 0`);
  assert.strictEqual(a.limit, null, `#${a.id} 不限次`);
  assert.strictEqual(a.grade, '—', `#${a.id} 等级为 —`);
  assert.strictEqual(a.rule, '常年免费开放', `#${a.id} 规则`);
  assert.ok(seenCities.has(a.city), `#${a.id} 城市须在 cities 中`);
  assert.ok(allowedCategories.indexOf(a.category) !== -1, `#${a.id} 类别非法：${a.category}`);
  assert.ok(a.area && a.shortName, `#${a.id} 基础字段完整`);
  assert.ok(Array.isArray(a.tags) && a.tags.length >= 1, `#${a.id} 至少一个标签`);
  assert.ok(Array.isArray(a.aliases) && a.aliases.length >= 1, `#${a.id} 至少一个别名`);
  assert.ok(typeof a.blurb === 'string' && a.blurb.length >= 8, `#${a.id} 简介太短`);
  assert.ok(typeof a.freeNote === 'string' && a.freeNote.length >= 6, `#${a.id} 需要开放提示`);
  assert.ok(a.reservationDays === 0 || a.reservationDays === 1, `#${a.id} 预约天数只能 0/1`);
  assertBestMonths(a);
});
// 保留项归类（重编后新编号）
[203, 209, 210, 211, 219, 220, 224, 229, 233].forEach((id) => {
  assert.strictEqual(freeSpots.find((a) => a.id === id).category, '街区', `#${id} 应归入街区`);
});
[205, 206, 207, 208, 215, 216, 222].forEach((id) => {
  assert.strictEqual(freeSpots.find((a) => a.id === id).category, '公园', `#${id} 应归入公园`);
});
// 重点抽查（重编名单锚点）
assert.strictEqual(freeSpots.find((a) => a.id === 201).name, '陕西历史博物馆');
assert.strictEqual(freeSpots.find((a) => a.id === 211).name, '回民街');
assert.strictEqual(freeSpots.find((a) => a.id === 215).name, '西安世博园');
assert.strictEqual(freeSpots.find((a) => a.id === 219).name, '茯茶镇');
assert.strictEqual(freeSpots.find((a) => a.id === 224).name, '韩城古城');
assert.strictEqual(freeSpots.find((a) => a.id === 233).name, '陈炉古镇');
assert.strictEqual(freeSpots.find((a) => a.id === 253).name, '十堰博物馆');
// 新增 32 处免费地点字段
const newFreeIds = [
  215, 216, 217, 218, 221, 222, 223, 225, 226, 227, 228, 230,
  231, 232, 234, 235, 236, 238, 239, 240, 242, 243, 244, 246,
  247, 248, 250, 251, 252, 254, 255, 256,
];
const newFreeExpected = {
  215: ['西安世博园', '西安', '灞桥区', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  216: ['西安浐灞国家湿地公园', '西安', '未央区 · 浐灞', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  217: ['白鹿原·白鹿仓景区', '西安', '灞桥区', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  218: ['陕西科学技术馆', '西安', '新城区', '亲子乐园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  221: ['兴平马嵬驿民俗文化村', '咸阳', '兴平市', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  222: ['咸阳湖景区', '咸阳', '秦都区', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  223: ['清渭楼美术博物馆', '咸阳', '渭城区', '美术馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  225: ['渭南市博物馆', '渭南', '临渭区', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  226: ['富平中华郡文化旅游景区', '渭南', '富平县', '亲子乐园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  227: ['大荔同州湖景区', '渭南', '大荔县', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  228: ['渭南老街', '渭南', '临渭区', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  230: ['山阳漫川古镇', '商洛', '山阳县', '街区', [3, 4, 5, 9, 10, 11]],
  231: ['柞水凤凰古镇', '商洛', '柞水县', '街区', [3, 4, 5, 9, 10, 11]],
  232: ['商洛市博物馆', '商洛', '商州区', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  234: ['陕甘边革命根据地照金纪念馆', '铜川', '耀州区', '红色旅游', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  235: ['铜川博物馆', '铜川', '耀州区', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  236: ['铜川人民公园', '铜川', '王益区', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  238: ['石泉老街', '安康', '石泉县', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  239: ['后柳水乡', '安康', '石泉县', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  240: ['安康汉江龙舟文化园', '安康', '汉滨区', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  242: ['汉中市博物馆（古汉台）', '汉中', '汉台区', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  243: ['勉县诸葛古镇', '汉中', '勉县', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  244: ['宁强青木川古镇', '汉中', '宁强县', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  246: ['枣园革命旧址', '延安', '宝塔区', '红色旅游', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  247: ['杨家岭革命旧址', '延安', '宝塔区', '红色旅游', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  248: ['延安红街', '延安', '宝塔区', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  250: ['运城禹都公园', '运城', '盐湖区', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  251: ['永济市博物馆', '运城', '永济市', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  252: ['河津市博物馆', '运城', '河津市', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  254: ['十堰人民公园', '十堰', '张湾区', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  255: ['十堰四方山植物园', '十堰', '张湾区', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  256: ['郧阳汉江公园', '十堰', '郧阳区', '公园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
};
assert.deepStrictEqual(newFreeIds.slice().sort((a, b) => a - b), Object.keys(newFreeExpected).map(Number).sort((a, b) => a - b), '新增免费编号清单应一致');
Object.keys(newFreeExpected).forEach((key) => {
  const a = freeSpots.find((x) => x.id === Number(key));
  const exp = newFreeExpected[key];
  assert.ok(a, `缺少新增免费地点 #${key}`);
  assert.deepStrictEqual([a.name, a.city, a.area, a.category], exp.slice(0, 4), `#${key} 基础信息`);
  assert.deepStrictEqual(a.bestMonths, exp[4], `#${key} 适宜月份`);
});
// 保留旧免费地点字段（只换编号）
const retainedFreeExpected = {
  211: ['回民街', '西安', '莲湖区', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  212: ['西安图书馆', '西安', '未央区', '图书馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  213: ['西安美术馆', '西安', '曲江新区', '美术馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  214: ['陕西考古博物馆', '西安', '长安区', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  219: ['茯茶镇', '咸阳', '泾阳县', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  220: ['袁家村', '咸阳', '礼泉县', '街区', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  224: ['韩城古城', '渭南', '韩城市', '街区', [3, 4, 5, 9, 10, 11]],
  229: ['棣花古镇', '商洛', '丹凤县', '街区', [4, 5, 9, 10]],
  233: ['陈炉古镇', '铜川', '印台区', '街区', [4, 5, 9, 10]],
  237: ['安康博物馆', '安康', '汉滨区', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  241: ['汉中天汉湿地公园', '汉中', '汉台区', '公园', [3, 4, 5, 9, 10, 11]],
  245: ['延安革命纪念馆', '延安', '宝塔区', '红色旅游', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  249: ['运城博物馆', '运城', '盐湖区', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  253: ['十堰博物馆', '十堰', '茅箭区', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
};
Object.keys(retainedFreeExpected).forEach((key) => {
  const a = freeSpots.find((x) => x.id === Number(key));
  const exp = retainedFreeExpected[key];
  assert.ok(a, `缺少保留免费地点 #${key}`);
  assert.deepStrictEqual([a.name, a.city, a.area, a.category], exp.slice(0, 4), `#${key} 保留基础信息`);
  assert.deepStrictEqual(a.bestMonths, exp[4], `#${key} 保留适宜月份`);
});

// —— 付费参考地点（年卡之外，57 项，编号 301–357） ——
assert.ok(Array.isArray(paidSpots), '应导出 paidSpots 数组');
assert.strictEqual(paidSpots.length, 57, '付费参考地点应为 57 项');
assert.deepStrictEqual(paidSpots.map((a) => a.id), Array.from({ length: 57 }, (_, i) => i + 301), '付费参考地点 ID 应为 301..357');
assert.deepStrictEqual(paidSpots.map((a) => a.name), [
  '秦始皇帝陵博物院（兵马俑）', '华清宫', '大雁塔·大慈恩寺', '西安钟楼', '西安鼓楼', '西安碑林博物馆',
  '长安十二时辰主题街区', '丝路欢乐世界', '西安欢乐谷·玛雅海滩', '华夏文旅海洋公园', '曲江海洋极地公园', '秦岭四宝科学公园',
  '陕西自然博物馆', '陕西省西安植物园', '西安华夏文旅水世界', '西安高陵场畔农耕文化生态观光产业园',
  '乾陵', '汉阳陵博物院', '乐华恒业欢乐世界', '乐华城·88℃温泉乐园', '咸阳海泉湾温泉世界', '三原城隍庙', '彬州大佛寺石窟',
  '华山风景名胜区', '司马迁祠', '合阳洽川风景区', '富平陶艺村', '桥陵',
  '柞水溶洞', '柞水终南山寨', '柞水九天山景区', '丹凤船帮会馆',
  '药王山', '照金国际滑雪场', '金锁关石林景区', '宜君花溪谷景区',
  '瀛湖风景区', '宁陕秦岭峡谷乐园', '南宫山国家森林公园', '石泉中坝大峡谷',
  '石门栈道风景区', '兴汉胜境', '汉中龙头山国际旅游度假区', '勉县武侯祠',
  '黄河壶口瀑布', '黄帝陵', '延川黄河乾坤湾景区', '子长钟山石窟', '红秀《延安 延安》',
  '永乐宫', '运城盐湖景区', '舜帝陵景区', '永济普救寺',
  '郧阳青龙山恐龙蛋化石群国家地质公园', '武当山快乐谷旅游区', '丹江口大坝旅游区', '房县野人谷景区',
], '付费参考地点名单与顺序应固定');
const paidCityCounts = {};
paidSpots.forEach((a) => { paidCityCounts[a.city] = (paidCityCounts[a.city] || 0) + 1; });
assert.deepStrictEqual(paidCityCounts, {
  西安: 16, 咸阳: 7, 渭南: 5, 商洛: 4, 铜川: 4,
  安康: 4, 汉中: 4, 延安: 5, 运城: 4, 十堰: 4,
}, '付费参考地点城市分布应固定');
assert.deepStrictEqual(paidSpots.map((a) => a.city), [
  '西安', '西安', '西安', '西安', '西安', '西安', '西安', '西安',
  '西安', '西安', '西安', '西安', '西安', '西安', '西安', '西安',
  '咸阳', '咸阳', '咸阳', '咸阳', '咸阳', '咸阳', '咸阳',
  '渭南', '渭南', '渭南', '渭南', '渭南',
  '商洛', '商洛', '商洛', '商洛',
  '铜川', '铜川', '铜川', '铜川',
  '安康', '安康', '安康', '安康',
  '汉中', '汉中', '汉中', '汉中',
  '延安', '延安', '延安', '延安', '延安',
  '运城', '运城', '运城', '运城',
  '十堰', '十堰', '十堰', '十堰',
], '付费参考地点城市顺序应固定（每城先旧后新）');
const paidExpected = {
  301: ['西安', 120, 1], 302: ['西安', 120, 1], 303: ['西安', 40, 1], 304: ['西安', 30, 0],
  305: ['西安', 30, 0], 306: ['西安', 65, 1], 307: ['西安', 128, 0], 308: ['西安', 198, 0],
  309: ['西安', 180, 0], 310: ['西安', 180, 0], 311: ['西安', 180, 0], 312: ['西安', 60, 0],
  313: ['西安', 30, 1], 314: ['西安', 10, 0], 315: ['西安', 160, 0], 316: ['西安', 60, 0],
  317: ['咸阳', 100, 1], 318: ['咸阳', 70, 1], 319: ['咸阳', 230, 0], 320: ['咸阳', 160, 0],
  321: ['咸阳', 168, 0], 322: ['咸阳', 40, 0], 323: ['咸阳', 35, 0],
  324: ['渭南', 160, 1], 325: ['渭南', 80, 0], 326: ['渭南', 55, 0], 327: ['渭南', 60, 0], 328: ['渭南', 30, 0],
  329: ['商洛', 120, 1], 330: ['商洛', 60, 0], 331: ['商洛', 80, 0], 332: ['商洛', 30, 0],
  333: ['铜川', 70, 0], 334: ['铜川', 120, 0], 335: ['铜川', 60, 0], 336: ['铜川', 60, 0],
  337: ['安康', 100, 0], 338: ['安康', 80, 0], 339: ['安康', 80, 0], 340: ['安康', 60, 0],
  341: ['汉中', 80, 1], 342: ['汉中', 100, 0], 343: ['汉中', 80, 0], 344: ['汉中', 60, 0],
  345: ['延安', 100, 1], 346: ['延安', 75, 1], 347: ['延安', 90, 0], 348: ['延安', 40, 0], 349: ['延安', 180, 1],
  350: ['运城', 60, 1], 351: ['运城', 60, 0], 352: ['运城', 30, 0], 353: ['运城', 50, 0],
  354: ['十堰', 60, 0], 355: ['十堰', 80, 0], 356: ['十堰', 65, 0], 357: ['十堰', 80, 0],
};
paidSpots.forEach((a) => {
  const exp = paidExpected[a.id];
  assert.ok(exp, `未知付费景点 #${a.id}`);
  assert.strictEqual(a.city, exp[0], `#${a.id} 城市`);
  assert.strictEqual(a.gatePrice, exp[1], `#${a.id} 参考门票`);
  assert.strictEqual(a.reservationDays, exp[2], `#${a.id} 预约天数`);
  assert.strictEqual(a.isPaidOpen, true, `#${a.id} 应标记 isPaidOpen`);
  assert.strictEqual(a.cardPrice, 0, `#${a.id} 非年卡卡内价为 0`);
  assert.strictEqual(a.limit, null, `#${a.id} 不限次参考`);
  assert.ok(seenCities.has(a.city), `#${a.id} 城市须在 cities 中`);
  assert.ok(allowedGrades.indexOf(a.grade) !== -1, `#${a.id} 等级非法：${a.grade}`);
  assert.ok(allowedCategories.indexOf(a.category) !== -1, `#${a.id} 类别非法：${a.category}`);
  assert.ok(a.area && a.shortName, `#${a.id} 基础字段完整`);
  assert.ok(Array.isArray(a.tags) && a.tags.length >= 1, `#${a.id} 至少一个标签`);
  assert.ok(Array.isArray(a.aliases) && a.aliases.length >= 1, `#${a.id} 至少一个别名`);
  assert.ok(typeof a.rule === 'string' && a.rule.length >= 4, `#${a.id} 规则完整`);
  assert.ok(typeof a.paidNote === 'string' && a.paidNote.indexOf('官方公告') !== -1, `#${a.id} 付费提示须注明官方公告`);
  assert.ok(typeof a.blurb === 'string' && a.blurb.length >= 8, `#${a.id} 简介太短`);
  assertBestMonths(a);
});
// 重点抽查（重编名单锚点）
assert.strictEqual(paidSpots.find((a) => a.id === 301).name, '秦始皇帝陵博物院（兵马俑）');
assert.strictEqual(paidSpots.find((a) => a.id === 307).name, '长安十二时辰主题街区');
assert.strictEqual(paidSpots.find((a) => a.id === 308).name, '丝路欢乐世界');
assert.strictEqual(paidSpots.find((a) => a.id === 310).name, '华夏文旅海洋公园');
assert.strictEqual(paidSpots.find((a) => a.id === 317).name, '乾陵');
assert.strictEqual(paidSpots.find((a) => a.id === 319).name, '乐华恒业欢乐世界');
assert.strictEqual(paidSpots.find((a) => a.id === 324).name, '华山风景名胜区');
assert.strictEqual(paidSpots.find((a) => a.id === 345).name, '黄河壶口瀑布');
assert.strictEqual(paidSpots.find((a) => a.id === 354).name, '郧阳青龙山恐龙蛋化石群国家地质公园');
assert.strictEqual(paidSpots.find((a) => a.id === 357).name, '房县野人谷景区');
// 保留旧付费地点适宜月份（只换编号）
assert.deepStrictEqual(paidSpots.find((a) => a.id === 301).bestMonths, allMonths, '#301 兵马俑全年');
assert.deepStrictEqual(paidSpots.find((a) => a.id === 324).bestMonths, [4, 5, 9, 10], '#324 华山');
assert.deepStrictEqual(paidSpots.find((a) => a.id === 302).bestMonths, [3, 4, 5, 9, 10, 11], '#302 华清宫');
assert.deepStrictEqual(paidSpots.find((a) => a.id === 307).bestMonths, allMonths, '#307 长安十二时辰全年');
assert.deepStrictEqual(paidSpots.find((a) => a.id === 308).bestMonths, [4, 5, 6, 7, 8, 9, 10], '#308 丝路欢乐世界');
assert.deepStrictEqual(paidSpots.find((a) => a.id === 319).bestMonths, [4, 5, 6, 7, 8, 9, 10], '#319 乐华恒业欢乐世界');
assert.deepStrictEqual(paidSpots.find((a) => a.id === 310).bestMonths, allMonths, '#310 华夏文旅海洋公园全年');
assert.deepStrictEqual(paidSpots.find((a) => a.id === 311).bestMonths, allMonths, '#311 曲江海洋极地公园全年');
// 新增 33 处付费地点字段
const newPaidIds = [
  313, 314, 315, 316, 320, 321, 322, 323, 326, 327, 328, 330,
  331, 332, 334, 335, 336, 338, 339, 340, 342, 343, 344, 347,
  348, 349, 351, 352, 353, 354, 355, 356, 357,
];
const newPaidExpected = {
  313: ['陕西自然博物馆', '西安', '雁塔区', '—', '博物馆', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  314: ['陕西省西安植物园', '西安', '雁塔区', '—', '亲子乐园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  315: ['西安华夏文旅水世界', '西安', '灞桥区 · 浐灞', '—', '主题乐园', [6, 7, 8]],
  316: ['西安高陵场畔农耕文化生态观光产业园', '西安', '高陵区', '—', '亲子乐园', [4, 5, 6, 7, 8, 9, 10]],
  320: ['乐华城·88℃温泉乐园', '咸阳', '泾阳县 · 西咸新区', '—', '主题乐园', [6, 7, 8]],
  321: ['咸阳海泉湾温泉世界', '咸阳', '秦都区', '—', '休闲度假', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  322: ['三原城隍庙', '咸阳', '三原县', '—', '历史人文', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  323: ['彬州大佛寺石窟', '咸阳', '彬州市', '—', '历史人文', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  326: ['合阳洽川风景区', '渭南', '合阳县', '4A', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  327: ['富平陶艺村', '渭南', '富平县', '—', '亲子乐园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  328: ['桥陵', '渭南', '蒲城县', '—', '历史人文', [3, 4, 5, 9, 10, 11]],
  330: ['柞水终南山寨', '商洛', '柞水县', '—', '亲子乐园', [4, 5, 6, 7, 8, 9, 10]],
  331: ['柞水九天山景区', '商洛', '柞水县', '—', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  332: ['丹凤船帮会馆', '商洛', '丹凤县', '—', '历史人文', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  334: ['照金国际滑雪场', '铜川', '耀州区', '—', '冰雪运动', [1, 2, 12]],
  335: ['金锁关石林景区', '铜川', '印台区', '—', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  336: ['宜君花溪谷景区', '铜川', '宜君县', '—', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  338: ['宁陕秦岭峡谷乐园', '安康', '宁陕县', '—', '主题乐园', [5, 6, 7, 8, 9, 10]],
  339: ['南宫山国家森林公园', '安康', '岚皋县', '4A', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  340: ['石泉中坝大峡谷', '安康', '石泉县', '—', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  342: ['兴汉胜境', '汉中', '汉台区', '4A', '历史人文', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  343: ['汉中龙头山国际旅游度假区', '汉中', '南郑区', '4A', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  344: ['勉县武侯祠', '汉中', '勉县', '4A', '历史人文', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  347: ['延川黄河乾坤湾景区', '延安', '延川县', '4A', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  348: ['子长钟山石窟', '延安', '子长市', '—', '历史人文', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  349: ['红秀《延安 延安》', '延安', '宝塔区', '—', '演艺演出', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  351: ['运城盐湖景区', '运城', '盐湖区', '4A', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
  352: ['舜帝陵景区', '运城', '盐湖区', '4A', '历史人文', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  353: ['永济普救寺', '运城', '永济市', '4A', '历史人文', [3, 4, 5, 9, 10, 11]],
  354: ['郧阳青龙山恐龙蛋化石群国家地质公园', '十堰', '郧阳区', '—', '亲子乐园', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  355: ['武当山快乐谷旅游区', '十堰', '丹江口市', '—', '主题乐园', [4, 5, 6, 7, 8, 9, 10]],
  356: ['丹江口大坝旅游区', '十堰', '丹江口市', '—', '历史人文', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  357: ['房县野人谷景区', '十堰', '房县', '4A', '自然山水', [4, 5, 6, 7, 8, 9, 10]],
};
assert.deepStrictEqual(newPaidIds.slice().sort((a, b) => a - b), Object.keys(newPaidExpected).map(Number).sort((a, b) => a - b), '新增付费编号清单应一致');
Object.keys(newPaidExpected).forEach((key) => {
  const a = paidSpots.find((x) => x.id === Number(key));
  const exp = newPaidExpected[key];
  assert.ok(a, `缺少新增付费参考地点 #${key}`);
  assert.deepStrictEqual([a.name, a.city, a.area, a.grade, a.category], exp.slice(0, 5), `#${key} 基础信息`);
  assert.deepStrictEqual(a.bestMonths, exp[5], `#${key} 适宜月份`);
  assert.ok(a.paidNote.indexOf('非年卡权益') !== -1 && a.paidNote.indexOf('不计入年度总账') !== -1, `#${key} 参考票价须在 paidNote 说明非年卡权益且不计入总账`);
  assert.ok(a.paidNote.indexOf('官方公告') !== -1, `#${key} paidNote 须注明官方公告`);
});

// 参考地点覆盖 10 城与新增类别
const refSpots = freeSpots.concat(paidSpots);
assert.strictEqual(refSpots.length, 113, '参考地点共 113 项（56 免费开放 + 57 付费参考）');
assert.deepStrictEqual(
  [...new Set(refSpots.map((a) => a.city))].sort(),
  cities.map((c) => c.name).sort(),
  '参考地点应覆盖全部 10 城'
);
const refCategories = new Set(refSpots.map((a) => a.category));
['图书馆', '美术馆', '街区', '公园', '主题乐园', '冰雪运动', '演艺演出', '休闲度假'].forEach((cat) => {
  assert.ok(refCategories.has(cat), `参考地点应包含类别：${cat}`);
});

const allSpots = attractions.concat(freeSpots, paidSpots);
assert.strictEqual(allSpots.length, 213, '合计 213 项（100 年卡 + 56 免费开放 + 57 付费参考）');
assert.strictEqual(new Set(allSpots.map((a) => a.id)).size, 213, '全部地点 ID 唯一');
assert.strictEqual(allSpots.filter((a) => a.grade === '5A').length, 11, '全站 5A 应为 11 项');
const monthGroupCounts = {};
allSpots.forEach((a) => {
  const key = a.bestMonths.join(',');
  monthGroupCounts[key] = (monthGroupCounts[key] || 0) + 1;
});
assert.deepStrictEqual(monthGroupCounts, {
  '1,2,3,4,5,6,7,8,9,10,11,12': 94,
  '4,5,9,10': 47,
  '3,4,5,9,10,11': 18,
  '6,7,8': 12,
  '6,7,8,9': 7,
  '6,7,8,9,10': 3,
  '4,5,6,7,8,9,10': 21,
  '3,4,5': 2,
  '1,2,12': 2,
  '1,2,3,4,5,12': 1,
  '5,6,7,8,9,10': 2,
  '9,10,11': 1,
  '4,5': 1,
  '7,8,9,10': 1,
  '4,5,6,9,10': 1,
}, '适宜月份组合分布应锁定');
assert.strictEqual(attractions.filter((a) => a.bestMonths.includes(12)).length, 32, '12 月适宜年卡 32 项');
assert.strictEqual(freeSpots.filter((a) => a.bestMonths.includes(12)).length, 42, '12 月适宜免费开放地点 42 项');
assert.strictEqual(paidSpots.filter((a) => a.bestMonths.includes(12)).length, 23, '12 月适宜付费参考地点 23 项');
assert.strictEqual(allSpots.filter((a) => a.bestMonths.includes(12)).length, 97, '12 月适宜共 97 项（32 年卡 + 42 免费 + 23 付费）');

// —— 开放时间字段（全部 213 项） ——
const openTimeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
const closeTimeRe = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
let nullHoursCount = 0;
allSpots.forEach((a) => {
  assert.ok(Object.prototype.hasOwnProperty.call(a, 'openTime'), `#${a.id} 缺少 openTime`);
  assert.ok(Object.prototype.hasOwnProperty.call(a, 'closeTime'), `#${a.id} 缺少 closeTime`);
  assert.ok(Object.prototype.hasOwnProperty.call(a, 'hoursNote'), `#${a.id} 缺少 hoursNote`);
  assert.ok(typeof a.hoursNote === 'string' && a.hoursNote.trim().length > 0, `#${a.id} hoursNote 必须非空`);
  const openNull = a.openTime === null;
  const closeNull = a.closeTime === null;
  assert.strictEqual(openNull, closeNull, `#${a.id} openTime 与 closeTime 应同时为 null 或同时有值`);
  if (openNull) {
    nullHoursCount += 1;
  } else {
    assert.ok(typeof a.openTime === 'string' && openTimeRe.test(a.openTime), `#${a.id} openTime 非法：${a.openTime}`);
    assert.ok(typeof a.closeTime === 'string' && closeTimeRe.test(a.closeTime), `#${a.id} closeTime 非法：${a.closeTime}`);
    assert.ok(a.openTime < a.closeTime, `#${a.id} openTime 应早于 closeTime`);
  }
});
assert.ok(nullHoursCount >= 1, '至少应有 1 项双 null 的场次型 / 无法确认地点');
assert.ok(
  allSpots.some((a) => a.category === '演艺演出' && a.openTime === null && a.closeTime === null),
  '至少应有 1 项双 null 的演艺演出场次型地点'
);
// 仅官方页面已核验的地点保留具体窗口，其余双 null + 高德原文回填或官方公告兜底
const allById = Object.fromEntries(allSpots.map((a) => [a.id, a]));
const verifiedHoursExpected = {
  201: ['09:00', '17:30', '周一闭馆（法定节假日除外）；秦汉馆周二闭馆，以官方公告为准。'],
  301: ['08:30', '17:00', '旺季 3 月 16 日–11 月 15 日 08:30–17:00，淡季 11 月 16 日–次年 3 月 15 日 08:30–16:30；以官方公告为准。'],
  306: ['09:00', '18:00', '17:00 停止检票；官网页脚另标 18:30 闭馆，以官方最新公告为准。'],
  318: ['08:30', '18:30', '售票 08:30–17:00；参观 08:30–18:30，实行实名制线上预约购票，以官方公告为准。'],
};
const AMAP_HOURS_SOURCE_NOTE = '来源：高德地图 POI，仅供参考；以景区官方公告为准。';
const AMAP_HOURS_EMPTY_NOTE = '高德地图未收录具体时段；开放时间以景区官方公告为准。';
let amapHoursNonEmpty = 0;
allSpots.forEach((a) => {
  assert.ok(Object.prototype.hasOwnProperty.call(a, 'amapHours'), `#${a.id} 缺少自有属性 amapHours`);
  assert.ok(a.amapHours === null || typeof a.amapHours === 'string', `#${a.id} amapHours 必须为 string|null`);
  if (verifiedHoursExpected[a.id]) {
    const exp = verifiedHoursExpected[a.id];
    assert.deepStrictEqual([a.openTime, a.closeTime, a.hoursNote], exp, `#${a.id} 官方核验开放时间与说明保持不变`);
    assert.strictEqual(a.amapHours, null, `#${a.id} 官方核验条目 amapHours 应为 null`);
  } else {
    assert.strictEqual(a.openTime, null, `#${a.id} 未核验开放时间 openTime 应为 null`);
    assert.strictEqual(a.closeTime, null, `#${a.id} 未核验开放时间 closeTime 应为 null`);
    if (a.amapHours !== null) {
      assert.ok(a.amapHours.length > 0 && a.amapHours === a.amapHours.trim(), `#${a.id} amapHours 应为去首尾空白后的非空原文或 null`);
      amapHoursNonEmpty += 1;
    }
    assert.strictEqual(a.hoursNote, a.amapHours ? AMAP_HOURS_SOURCE_NOTE : AMAP_HOURS_EMPTY_NOTE, `#${a.id} hoursNote 应与 amapHours 空/非空一致`);
  }
});
assert.strictEqual(amapHoursNonEmpty, 117, '高德开放时间非空应恰为 117 项（旧 117 项原样保留）');
assert.strictEqual(allSpots.filter((a) => a.amapHours === null).length, 96, 'amapHours 为 null 应恰为 96 项（4 官方核验 + 27 旧非官方 + 65 新增）');
// 全部 65 处新地点：双 null + 未收录说明 + amapHours null
newFreeIds.concat(newPaidIds).forEach((id) => {
  const a = allById[id];
  assert.ok(a, `缺少新参考地点 #${id}`);
  assert.strictEqual(a.openTime, null, `新地点 #${id} openTime 应为 null`);
  assert.strictEqual(a.closeTime, null, `新地点 #${id} closeTime 应为 null`);
  assert.strictEqual(a.amapHours, null, `新地点 #${id} amapHours 应为 null`);
  assert.strictEqual(a.hoursNote, AMAP_HOURS_EMPTY_NOTE, `新地点 #${id} hoursNote 应为未收录统一说明`);
});
// 参考地点不出现「季节 / 当季 / 春秋」文案
refSpots.forEach((a) => {
  const text = [a.name, a.shortName, a.blurb, a.rule, a.freeNote || '', a.paidNote || '', a.hoursNote]
    .concat(a.tags, a.aliases).join('|');
  ['季节', '当季', '春秋'].forEach((word) => {
    assert.ok(text.indexOf(word) === -1, `#${a.id} 不应出现「${word}」文案`);
  });
});

// —— 地图坐标与配置 ——
const coordsPath = path.join(__dirname, '..', 'assets', 'coords.js');
assert.ok(fs.existsSync(coordsPath), '缺少 assets/coords.js');
const coords = require(coordsPath);
const coordCheck = core.validateCoords(coords, allSpots);
assert.ok(coordCheck.ok, '坐标应完整合法：' + JSON.stringify(coordCheck));
assert.strictEqual(Object.keys(coords).length, 213, '应有 213 项坐标');
const expectedCoordIds = [];
for (let id = 1; id <= 100; id += 1) expectedCoordIds.push(String(id));
for (let id = 201; id <= 256; id += 1) expectedCoordIds.push(String(id));
for (let id = 301; id <= 357; id += 1) expectedCoordIds.push(String(id));
assert.deepStrictEqual(
  Object.keys(coords).sort((a, b) => Number(a) - Number(b)),
  expectedCoordIds,
  '坐标键应恰为 1..100 ∪ 201..256 ∪ 301..357（旧参考编号不残留）'
);
Object.entries(coords).forEach(([id, c]) => {
  assert.ok(typeof c.name === 'string' && c.name.trim().length > 0, `#${id} 坐标名称应非空`);
  assert.ok(!c.name.includes('暂停开放'), `#${id} 坐标名称不应含「暂停开放」`);
});
Object.entries(coords).forEach(([id, c]) => {
  assert.ok(c.lng >= 105 && c.lng <= 113, `#${id} 经度应在关中周边合理范围`);
  assert.ok(c.lat >= 31 && c.lat <= 37.5, `#${id} 纬度应在关中周边合理范围`);
});
assert.deepStrictEqual(
  Object.keys(coords).filter((id) => coords[id].precision === 'approx' && Number(id) <= 100).sort(),
  ['10', '76', '79', '80'].sort(),
  '年卡权益近似坐标应恰为 10/76/79/80'
);
freeSpots.forEach((a) => {
  const c = coords[String(a.id)];
  assert.ok(c, `免费开放地点 #${a.id} 缺少坐标`);
  assert.strictEqual(c.precision, 'approx', `免费开放地点 #${a.id} 参考坐标标为 approx`);
});
paidSpots.forEach((a) => {
  const c = coords[String(a.id)];
  assert.ok(c, `付费参考地点 #${a.id} 缺少坐标`);
  assert.strictEqual(c.precision, 'approx', `付费参考地点 #${a.id} 参考坐标标为 approx`);
});
newFreeIds.concat(newPaidIds).map(String).forEach((id) => {
  assert.ok(coords[id], `新增参考地点 #${id} 缺少坐标`);
  assert.strictEqual(coords[id].precision, 'approx', `新增参考地点 #${id} 坐标应为 approx`);
  assert.ok(coords[id].name && coords[id].name.trim().length > 0, `新增参考地点 #${id} 坐标名称应非空`);
});
assert.strictEqual(coords['101'], undefined, '旧免费编号 101 坐标应已移除');
assert.strictEqual(coords['201'].lng, 108.955044, '免费景点 #201 坐标经高德重新核对');
assert.strictEqual(coords['201'].lat, 34.224199, '免费景点 #201 纬度经高德重新核对');
// 参考地点坐标锚点（2026-12-26 高德 PlaceSearch 重新核对后的修正值；名称沿用数据名）
[
  ['219', 108.897797, 34.519545, '茯茶镇'],
  ['233', 109.154997, 35.028187, '陈炉古镇'],
  ['308', 108.702649, 34.268931, '丝路欢乐世界'],
  ['317', 108.219484, 34.572302, '乾陵'],
  ['324', 110.070978, 34.493336, '华山风景名胜区'],
].forEach(([id, lng, lat, name]) => {
  assert.strictEqual(coords[id].lng, lng, `修正锚点 #${id} 经度`);
  assert.strictEqual(coords[id].lat, lat, `修正锚点 #${id} 纬度`);
  assert.strictEqual(coords[id].name, name, `修正锚点 #${id} 名称`);
  assert.strictEqual(coords[id].precision, 'approx', `修正锚点 #${id} 应为 approx`);
});
// 用户报错 / 修正幅度较大的参考地点坐标锁定（高德重新核对值）
[
  ['212', 108.94785, 34.32108],
  ['221', 108.380351, 34.322858],
  ['232', 109.920127, 33.88327],
  ['251', 110.449221, 34.86502],
  ['256', 110.782668, 32.845431],
  ['309', 108.739544, 34.242747],
  ['315', 109.019964, 34.350956],
  ['316', 109.06042, 34.583846],
  ['319', 108.918418, 34.472564],
  ['320', 108.924737, 34.472924],
  ['321', 108.724956, 34.317438],
  ['327', 109.177963, 34.769632],
  ['354', 110.730127, 32.810673],
].forEach(([id, lng, lat]) => {
  assert.ok(Math.abs(coords[id].lng - lng) < 1e-6, `重点修正锚点 #${id} 经度`);
  assert.ok(Math.abs(coords[id].lat - lat) < 1e-6, `重点修正锚点 #${id} 纬度`);
  assert.strictEqual(coords[id].precision, 'approx', `重点修正锚点 #${id} 应为 approx`);
});
[
  ['1', 111.064479, 32.462186],
  ['2', 110.565892, 33.355401],
  ['6', 109.009545, 33.967491],
  ['21', 110.27058, 34.839492],
  ['43', 110.576013, 33.054533],
  ['53', 110.499444, 35.543389],
  ['79', 110.744152, 32.841052],
  ['80', 110.744152, 32.841052],
  ['86', 110.552769, 35.096804],
  ['100', 108.940417, 34.105762],
].forEach(([id, lng, lat]) => {
  assert.strictEqual(coords[id].lng, lng, `锚点 #${id} 经度`);
  assert.strictEqual(coords[id].lat, lat, `锚点 #${id} 纬度`);
});

// —— 城市边界数据（DataV.GeoAtlas 简化，离线绘制） ——
const boundsPath = path.join(__dirname, '..', 'assets', 'city-bounds.js');
assert.ok(fs.existsSync(boundsPath), '缺少 assets/city-bounds.js');
const boundsSandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(boundsPath, 'utf8'), boundsSandbox, { filename: 'city-bounds.js' });
const cityBounds = boundsSandbox.window.ROAM_CITY_BOUNDS;
assert.ok(cityBounds && typeof cityBounds === 'object', 'city-bounds.js 应设置 ROAM_CITY_BOUNDS');
assert.ok(cityBounds.cities && typeof cityBounds.cities === 'object', 'ROAM_CITY_BOUNDS.cities 应为对象');
const expectedBounds = {
  '西安': '610100', '铜川': '610200', '咸阳': '610400', '渭南': '610500', '延安': '610600',
  '汉中': '610700', '安康': '610900', '商洛': '611000', '运城': '140800', '十堰': '420300'
};
const expectedRingCounts = { '西安': 3, '铜川': 1, '咸阳': 1, '渭南': 1, '延安': 1, '汉中': 2, '安康': 1, '商洛': 3, '运城': 1, '十堰': 4 };
assert.deepStrictEqual(Object.keys(cityBounds.cities).sort(), Object.keys(expectedBounds).sort(), '边界数据应恰覆盖 10 城');
let totalRings = 0;
Object.entries(expectedBounds).forEach(([city, adcode]) => {
  const c = cityBounds.cities[city];
  assert.ok(c, `边界数据缺少 ${city}`);
  assert.strictEqual(c.adcode, adcode, `${city} adcode 应为 ${adcode}`);
  assert.ok(Array.isArray(c.rings) && c.rings.length > 0, `${city} rings 应为非空数组`);
  assert.strictEqual(c.rings.length, expectedRingCounts[city], `${city} 环数应为 ${expectedRingCounts[city]}`);
  c.rings.forEach((ring, idx) => {
    assert.ok(Array.isArray(ring) && ring.length >= 4, `${city} 第 ${idx + 1} 环应为至少 4 点的数组`);
    ring.forEach((pt) => {
      assert.ok(Array.isArray(pt) && pt.length === 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]), `${city} 环内点应为 [lng, lat] 有限数字`);
      assert.ok(pt[0] >= 105 && pt[0] <= 113, `${city} 经度应在合理范围：${pt[0]}`);
      assert.ok(pt[1] >= 31 && pt[1] <= 38, `${city} 纬度应在合理范围：${pt[1]}`);
    });
    assert.deepStrictEqual(ring[0], ring[ring.length - 1], `${city} 第 ${idx + 1} 环应闭合`);
  });
  totalRings += c.rings.length;
});
assert.strictEqual(totalRings, 18, '10 城边界环数合计应为 18');

const configPath = path.join(__dirname, '..', 'assets', 'map-config.js');
assert.ok(fs.existsSync(configPath), '缺少 assets/map-config.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(configPath, 'utf8'), sandbox, { filename: 'map-config.js' });
assert.ok(sandbox.window.ROAM_MAP_CONFIG && typeof sandbox.window.ROAM_MAP_CONFIG === 'object', 'map-config.js 应设置 ROAM_MAP_CONFIG');
assert.strictEqual(typeof sandbox.window.ROAM_MAP_CONFIG.key, 'string', 'ROAM_MAP_CONFIG.key 应为字符串');
assert.strictEqual(typeof sandbox.window.ROAM_MAP_CONFIG.securityJsCode, 'string', 'ROAM_MAP_CONFIG.securityJsCode 应为字符串');

const swText = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
assert.ok(swText.includes('guanzhong-roam-2027-v24'), 'Service Worker 缓存名应升级为 v24');
assert.ok(!swText.includes('guanzhong-roam-2027-v23'), 'Service Worker 不应残留 v23');
assert.ok(!swText.includes('guanzhong-roam-2027-v22'), 'Service Worker 不应残留 v22');
assert.ok(!swText.includes('guanzhong-roam-2027-v21'), 'Service Worker 不应残留 v21');
assert.ok(!swText.includes('guanzhong-roam-2027-v20'), 'Service Worker 不应残留 v20');
assert.ok(!swText.includes('guanzhong-roam-2027-v19'), 'Service Worker 不应残留 v19');
assert.ok(!swText.includes('guanzhong-roam-2027-v18'), 'Service Worker 不应残留 v18');
assert.ok(!swText.includes('guanzhong-roam-2027-v17'), 'Service Worker 不应残留 v17');
assert.ok(!swText.includes('guanzhong-roam-2027-v16'), 'Service Worker 不应残留 v16');
assert.ok(!swText.includes('guanzhong-roam-2027-v15'), 'Service Worker 不应残留 v15');
assert.ok(!swText.includes('guanzhong-roam-2027-v14'), 'Service Worker 不应残留 v14');
assert.ok(swText.includes('./assets/map-config.js'), '预缓存应包含 map-config.js');
assert.ok(swText.includes('./assets/coords.js'), '预缓存应包含 coords.js');
assert.ok(swText.includes('./assets/city-bounds.js'), '预缓存应包含 city-bounds.js');
const precacheMatch = swText.match(/var PRECACHE\s*=\s*\[([\s\S]*?)\];/);
assert.ok(precacheMatch, 'Service Worker 应定义 PRECACHE 数组');
const precacheEntries = precacheMatch[1].match(/'(?:[^'\\]|\\.)*'/g) || [];
assert.strictEqual(precacheEntries.length, 15, `Service Worker PRECACHE 应恰为 15 条目（实际 ${precacheEntries.length}）`);

// —— 字体子集化（降低首屏体积，仍由 OFL 许可覆盖） ——
let fontTotalBytes = 0;
['ma-shan-zheng-sc.woff2', 'zcool-xiaowei-sc.woff2'].forEach((name) => {
  const fontPath = path.join(__dirname, '..', 'assets', 'fonts', name);
  assert.ok(fs.existsSync(fontPath), `缺少字体文件 ${name}`);
  const size = fs.statSync(fontPath).size;
  fontTotalBytes += size;
  assert.ok(size > 10000 && size < 1024 * 1024, `${name} 应已子集化且小于 1 MB（实际 ${size} 字节）`);
});
assert.ok(fontTotalBytes < 1024 * 1024, `两份字体合计应小于 1 MB（实际 ${fontTotalBytes} 字节）`);
['LICENSE-ma-shan-zheng.txt', 'LICENSE-zcool-xiaowei.txt'].forEach((name) => {
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', 'fonts', name)), `缺少字体许可 ${name}`);
});

console.log(`dataset.test.js: PASS — ${attractions.length} 项年卡权益 + ${freeSpots.length} 处免费开放地点 + ${paidSpots.length} 处付费参考地点 / ${cities.length} 城 / ${routes.length} 条路线 / 免费项 ${freeList.length} 项 / 补贴票 ${discountList.length} 项`);
