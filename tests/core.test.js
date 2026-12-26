'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const corePath = path.join(__dirname, '..', 'assets', 'core.js');
assert.ok(fs.existsSync(corePath), '缺少 assets/core.js');

const data = require(path.join(__dirname, '..', 'assets', 'data.js'));
const core = require(corePath);
const { attractions } = data;
const byId = Object.fromEntries(attractions.map((a) => [a.id, a]));
const freeSpots = data.freeSpots;
const paidSpots = data.paidSpots || [];
const ALL_SPOTS = attractions.concat(freeSpots || [], paidSpots);
const freeById = Object.fromEntries((freeSpots || []).map((a) => [a.id, a]));
const paidById = Object.fromEntries(paidSpots.map((a) => [a.id, a]));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    console.error('FAIL: ' + name);
    throw err;
  }
}

// ——————————————— 日期 ———————————————
test('日期换算：激活日当天算第 1 天，第 365 天到期', () => {
  assert.strictEqual(core.expiryDate('2026-12-17', 365), '2027-12-16');
  assert.strictEqual(core.expiryDate('2028-01-01', 365), '2028-12-30'); // 2028 闰年，按 365 天计
  assert.strictEqual(core.daysRemaining('2026-12-17', '2026-12-17', 365), 365);
  assert.strictEqual(core.daysRemaining('2026-12-17', '2027-12-16', 365), 1);
  assert.strictEqual(core.daysRemaining('2026-12-17', '2027-12-17', 365), 0);
  assert.strictEqual(core.daysRemaining(null, '2026-12-17'), null);
  assert.strictEqual(core.daysRemaining('2026-12-20', '2026-12-17', 365), null);
});

test('卡片状态：未激活 / 生效中 / 已到期', () => {
  assert.strictEqual(core.cardStatus(null, '2026-12-17'), 'unactivated');
  assert.strictEqual(core.cardStatus('2026-12-20', '2026-12-17'), 'unactivated');
  assert.strictEqual(core.cardStatus('2026-12-17', '2026-12-17'), 'active');
  assert.strictEqual(core.cardStatus('2026-12-17', '2027-12-16'), 'active');
  assert.strictEqual(core.cardStatus('2026-12-17', '2027-12-17'), 'expired');
});

test('日期格式化与星期', () => {
  assert.strictEqual(core.addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(core.addDays('2026-03-01', -1), '2026-02-28');
  assert.strictEqual(core.formatDate(core.toDate('2026-12-17')), '2026-12-17');
  assert.strictEqual(core.weekdayCN('2026-12-17'), '周四');
  assert.throws(() => core.toDate('2026-13-01'));
  assert.throws(() => core.toDate('not-a-date'));
});

// ——————————————— 金额显示 ———————————————
test('金额显示：整数部分千分位，保留整数无小数、最多 2 位去尾零与负数', () => {
  assert.strictEqual(core.money(200), '200');
  assert.strictEqual(core.money(0), '0');
  assert.strictEqual(core.money(0.5), '0.5');
  assert.strictEqual(core.money(999.99), '999.99');
  assert.strictEqual(core.money(1234.5), '1,234.5');
  assert.strictEqual(core.money(10104.1), '10,104.1');
  assert.strictEqual(core.money(3038.7), '3,038.7');
  assert.strictEqual(core.money(1000000), '1,000,000');
  assert.strictEqual(core.money(1234.567), '1,234.57');
  assert.strictEqual(core.money(1234.004), '1,234');
  assert.strictEqual(core.money(-1234.5), '-1,234.5');
  assert.strictEqual(core.money(-1000), '-1,000');
  assert.strictEqual(core.money(-0.5), '-0.5');
  assert.strictEqual(core.money(-1234.567), '-1,234.57');
  assert.strictEqual(core.money('1234.5'), '1,234.5');
  assert.strictEqual(core.money(NaN), '0');
});

// ——————————————— 次数与记录 ———————————————
test('次数：免费项与补贴票统一按数字 limit 计次', () => {
  const visits = [
    { id: 'v1', attractionId: 5, date: '2026-12-20', note: '' },
    { id: 'v2', attractionId: 4, date: '2026-12-20', note: '' },
    { id: 'v3', attractionId: 12, date: '2026-12-20', note: '' }
  ];
  const u1 = core.usageOf(byId[5], visits);
  assert.deepStrictEqual([u1.used, u1.limit, u1.remaining, u1.exhausted], [1, 1, 0, true]);

  const u3 = core.usageOf(byId[6], visits);
  assert.deepStrictEqual([u3.used, u3.limit, u3.remaining, u3.exhausted], [0, 3, 3, false]);

  const u4 = core.usageOf(byId[4], visits);
  assert.deepStrictEqual([u4.used, u4.limit, u4.remaining, u4.exhausted], [1, 1, 0, true], '1 次补贴票用完即耗尽');

  const u12 = core.usageOf(byId[12], visits);
  assert.deepStrictEqual([u12.used, u12.limit, u12.remaining, u12.exhausted], [1, 3, 2, false], '3 次补贴票可继续');

  const u1Fresh = core.usageOf(byId[1], []);
  assert.deepStrictEqual([u1Fresh.used, u1Fresh.limit, u1Fresh.remaining, u1Fresh.exhausted], [0, 1, 1, false]);
});

test('记录校验：次数用尽后拒绝（含补贴票）', () => {
  const state = { activationDate: null, visits: [{ id: 'v1', attractionId: 5, date: '2026-12-01', note: '' }] };
  const r = core.canLogVisit(byId[5], state, '2026-12-17', '2026-12-17');
  assert.strictEqual(r.ok, false);
  assert.ok(r.reason.indexOf('次数') !== -1);

  const subsidyState = { activationDate: null, visits: [{ id: 'v2', attractionId: 1, date: '2026-12-01', note: '' }] };
  const r1 = core.canLogVisit(byId[1], subsidyState, '2026-12-17', '2026-12-17');
  assert.strictEqual(r1.ok, false, '1 次补贴票用完应拒绝继续记录');
  assert.ok(r1.reason.includes('1 次') && r1.reason.includes('用完'), r1.reason);

  const threeVisits = [1, 2, 3].map((n) => ({ id: 's' + n, attractionId: 12, date: '2026-12-01', note: '' }));
  assert.strictEqual(core.canLogVisit(byId[12], { activationDate: null, visits: threeVisits.slice(0, 2) }, '2026-12-17', '2026-12-17').ok, true);
  const r3 = core.canLogVisit(byId[12], { activationDate: null, visits: threeVisits }, '2026-12-17', '2026-12-17');
  assert.strictEqual(r3.ok, false, '3 次补贴票用完应拒绝继续记录');
  assert.ok(r3.reason.includes('3 次') && r3.reason.includes('用完'), r3.reason);
});

test('记录校验：未来日期、激活日前、到期日后均拒绝；有效期内可补记', () => {
  const state = { activationDate: '2026-12-17', visits: [] };
  assert.strictEqual(core.canLogVisit(byId[4], state, '2026-12-18', '2026-12-17').ok, false);
  assert.strictEqual(core.canLogVisit(byId[4], state, '2026-12-16', '2026-12-17').ok, false);
  assert.strictEqual(core.canLogVisit(byId[4], state, '2027-12-17', '2027-12-20').ok, false);
  assert.strictEqual(core.canLogVisit(byId[4], state, '2027-12-16', '2027-12-20').ok, true);
  assert.strictEqual(core.canLogVisit(byId[4], state, '2026-12-17', '2026-12-17').ok, true);
});

test('记录校验：未激活时可记录，但不能填非法日期', () => {
  const state = { activationDate: null, visits: [] };
  assert.strictEqual(core.canLogVisit(byId[4], state, '2026-12-17', '2026-12-17').ok, true);
  assert.strictEqual(core.canLogVisit(byId[4], state, '2026-02-30', '2026-12-17').ok, false);
});

// ——————————————— 统计 ———————————————
test('统计：空记录时净收益为负卡价，回本率 0', () => {
  const s = core.getStats(attractions, [], 200);
  assert.strictEqual(s.totalSaved, 0);
  assert.strictEqual(s.netGain, -200);
  assert.strictEqual(s.recoveryPct, 0);
  assert.strictEqual(s.totalVisits, 0);
  assert.strictEqual(s.visitedUnique, 0);
  assert.strictEqual(s.remainingFreeValue, core.round2(attractions.filter((a) => a.cardPrice === 0).reduce((sum, a) => sum + a.gatePrice * a.limit, 0)));
});

test('统计：免费项与补贴票的省下、卡内支出、净收益、回本率', () => {
  const visits = [
    { id: 'v1', attractionId: 5, date: '2026-12-18', note: '' }, // 动物园：省 80
    { id: 'v2', attractionId: 4, date: '2026-12-19', note: '' }  // 大唐芙蓉园：省 60，卡内付 60
  ];
  const s = core.getStats(attractions, visits, 200);
  assert.strictEqual(s.totalSaved, 140);
  assert.strictEqual(s.totalCardPaid, 60);
  assert.strictEqual(s.totalGate, 200);
  assert.strictEqual(s.netGain, -60);
  assert.strictEqual(s.recoveryPct, 70);
  assert.strictEqual(s.totalVisits, 2);
  assert.strictEqual(s.visitedUnique, 2);
  assert.strictEqual(s.paidVisits, 1);
  const free = attractions.filter((a) => a.cardPrice === 0);
  assert.strictEqual(s.freeRemainingUses, free.reduce((sum, a) => sum + a.limit, 0) - 1);
  const expectedFreeValue = core.round2(free.reduce((sum, a) => sum + a.gatePrice * a.limit, 0) - byId[5].gatePrice);
  assert.strictEqual(s.remainingFreeValue, expectedFreeValue, '待用免费价值只扣免费项使用，不计补贴票');
});

test('统计：回本率上限为 999%，不因极低卡价无限放大', () => {
  const visits = [{ id: 'v1', attractionId: 5, date: '2026-12-18' }]; // 省 80
  const s = core.getStats(attractions, visits, 1);
  assert.strictEqual(s.recoveryPct, 999);
  assert.strictEqual(s.netGain, 79);
});

test('统计：超过卡价后回本率为正且净收益为正', () => {
  const visits = [
    { id: 'v1', attractionId: 5, date: '2026-12-18' }, // 80
    { id: 'v2', attractionId: 16, date: '2026-12-19' }, // 120
    { id: 'v3', attractionId: 72, date: '2026-12-20' } // 128
  ];
  const s = core.getStats(attractions, visits, 200);
  assert.strictEqual(s.totalSaved, 328);
  assert.strictEqual(s.netGain, 128);
  assert.strictEqual(s.recoveryPct, 164);
});

// ——————————————— 筛选 ———————————————
test('筛选：搜索可命中别名、标签、简介与使用规则', () => {
  assert.strictEqual(core.filterAttractions(attractions, { query: '宋城' }, []).length, 1);
  assert.strictEqual(core.filterAttractions(attractions, { query: '飞云楼' }, [])[0].id, 59);
  assert.strictEqual(core.filterAttractions(attractions, { query: '兵马俑' }, []).map((a) => a.id).indexOf(14) !== -1, true);
  assert.strictEqual(core.filterAttractions(attractions, { query: '  滑雪 ' }, []).length, 2);
  assert.deepStrictEqual(core.filterAttractions(attractions, { query: '周一闭馆不可用' }, []).map((a) => a.id), [25]);
  assert.deepStrictEqual(core.filterAttractions(attractions, { query: '仅含园内小火车' }, []).map((a) => a.id), [96]);
});

test('筛选：城市、等级、类别、权益类型组合', () => {
  const xian5a = core.filterAttractions(attractions, { city: '西安', grade: '5A' }, []);
  assert.deepStrictEqual(xian5a.map((a) => a.id), [3, 4]);
  const free = core.filterAttractions(attractions, { benefit: 'free', city: '十堰' }, []);
  assert.strictEqual(free.length, 10);
  const discount = core.filterAttractions(attractions, { benefit: 'discount' }, []);
  assert.strictEqual(discount.length, 8);
  const shows = core.filterAttractions(attractions, { category: '演艺演出', city: '西安' }, []);
  assert.strictEqual(shows.length, 6);
  const noGrade = core.filterAttractions(attractions, { grade: '—' }, []);
  assert.ok(noGrade.length > 0 && noGrade.every((a) => a.grade === '—'));
});

test('筛选：状态区分未用、还有次数、已用完、去过', () => {
  const visits = [
    { id: 'v1', attractionId: 5, date: '2026-12-18' },
    { id: 'v2', attractionId: 6, date: '2026-12-18' }
  ];
  const unused = core.filterAttractions(attractions, { city: '西安', status: 'unused' }, visits);
  assert.ok(unused.every((a) => a.id !== 5 && a.id !== 6));
  const available = core.filterAttractions(attractions, { city: '西安', status: 'available' }, visits);
  assert.ok(available.some((a) => a.id === 6) && !available.some((a) => a.id === 5));
  const exhausted = core.filterAttractions(attractions, { status: 'exhausted' }, visits);
  assert.deepStrictEqual(exhausted.map((a) => a.id), [5]);
  const visited = core.filterAttractions(attractions, { status: 'visited' }, visits);
  assert.deepStrictEqual(visited.map((a) => a.id), [5, 6]);

  const subsidyVisits = [{ id: 'v3', attractionId: 4, date: '2026-12-18' }];
  const exhaustedSubsidy = core.filterAttractions(attractions, { benefit: 'discount', status: 'exhausted' }, subsidyVisits);
  assert.deepStrictEqual(exhaustedSubsidy.map((a) => a.id), [4], '用完的 1 次补贴票应归入已用完');
  const availableSubsidy = core.filterAttractions(attractions, { benefit: 'discount', status: 'available' }, subsidyVisits);
  assert.strictEqual(availableSubsidy.length, 7);
  assert.ok(!availableSubsidy.some((a) => a.id === 4));
});

test('筛选：预约要求区分当日可约与需提前预约', () => {
  const sameDay = core.filterAttractions(attractions, { bookable: 'sameDay' }, []);
  const advance = core.filterAttractions(attractions, { bookable: 'advance' }, []);
  assert.strictEqual(sameDay.length, 70);
  assert.strictEqual(advance.length, 30);
  assert.ok(sameDay.some((a) => a.id === 2) && !sameDay.some((a) => a.id === 1));
  assert.ok(advance.some((a) => a.id === 1) && advance.some((a) => a.id === 15));
  assert.strictEqual(core.filterAttractions(attractions, { city: '西安', bookable: 'sameDay' }, []).length, 15);
  assert.deepStrictEqual(core.filterAttractions(attractions, { benefit: 'discount', bookable: 'sameDay' }, []).map((a) => a.id), [2]);
  const noDays = [{ id: 999, name: '合成项', city: '西安', area: '测试', grade: 'A', category: '休闲度假', cardPrice: 0, limit: 1 }];
  assert.strictEqual(core.filterAttractions(noDays, { bookable: 'sameDay' }, []).length, 1);
  assert.strictEqual(core.filterAttractions(noDays, { bookable: 'advance' }, []).length, 0);
  assert.strictEqual(core.filterAttractions(attractions, { bookable: 'all' }, []).length, 100);
});

test('地图筛选与权益清单共用同一套条件', () => {
  const visits = [
    { id: 'v1', attractionId: 5, date: '2026-12-18' },
    { id: 'v2', attractionId: 6, date: '2026-12-18' }
  ];
  const combos = [
    { city: '西安', grade: '5A' },
    { category: '演艺演出', city: '西安' },
    { benefit: 'discount', bookable: 'advance' },
    { status: 'available', bookable: 'sameDay' },
    { status: 'exhausted' },
    { status: 'visited' },
    { query: '景交车 金顶 自理 道教名山 世界遗产 索道' },
    { query: '周一闭馆不可用' },
    { query: '滑雪' },
    { month: 12 },
    { month: '12', city: '西安' },
    { month: '7', benefit: 'free' }
  ];
  combos.forEach((f) => {
    const expected = core.filterAttractions(attractions, f, visits).map((a) => a.id);
    const got = core.selectMapAttractions(attractions, visits, f).items.map((a) => a.id);
    assert.deepStrictEqual(got, expected, JSON.stringify(f));
  });
  assert.deepStrictEqual(core.selectMapAttractions(attractions, [], { query: '周一闭馆不可用' }).items.map((a) => a.id), [25]);
  assert.deepStrictEqual(core.selectMapAttractions(attractions, [], { query: '景交车 金顶 自理 道教名山 世界遗产 索道' }).items.map((a) => a.id), [1]);
  assert.deepStrictEqual(
    core.selectMapAttractions(attractions, visits, { status: 'unvisited' }).items.map((a) => a.id),
    core.filterAttractions(attractions, { status: 'unused' }, visits).map((a) => a.id)
  );
  const all = core.selectMapAttractions(attractions, [], { bookable: 'bogus' });
  assert.strictEqual(all.items.length, 100);
  assert.strictEqual(all.total, 100);
  assert.strictEqual(core.filterAttractions(attractions, { month: 'all' }, []).length, 100);
  assert.strictEqual(core.filterAttractions(attractions, { month: '' }, []).length, 100);
  const month12 = core.filterAttractions(attractions, { month: 12 }, []);
  assert.ok(month12.length > 0 && month12.length < 100);
  assert.ok(month12.every((a) => a.bestMonths.indexOf(12) !== -1));
  assert.strictEqual(core.filterAttractions(attractions, { month: 13 }, []).length, 0);
  assert.strictEqual(core.filterAttractions(attractions, { month: 'bogus' }, []).length, 0);
  assert.deepStrictEqual(core.selectMapAttractions(attractions, [], { month: 12 }).items.map((a) => a.id), month12.map((a) => a.id));
  assert.deepStrictEqual(core.selectMapAttractions(null, null, { status: 'bogus' }), { items: [], total: 0 });
});

// ——————————————— 行程 ———————————————
test('行程校验：今天出发且需提前 1 天 → 已来不及', () => {
  const plan = { id: 'p1', title: '说走就走', date: '2026-12-17', stops: [5] };
  const sum = core.getPlanSummary(plan, attractions, '2026-12-17', core.emptyState());
  const item = sum.items[0];
  assert.strictEqual(item.reservation.status, 'late');
  assert.strictEqual(item.reservation.latest, '2026-12-16');
  assert.strictEqual(sum.warningCount, 1);
  assert.strictEqual(sum.daysUntil, 0);
  assert.strictEqual(sum.isPast, false);
});

test('行程校验：明天出发且需提前 1 天 → 今天最晚预约（ok）；无需预约当天可约', () => {
  const plan = { id: 'p1', title: '周末', date: '2026-12-18', stops: [5, 6] };
  const sum = core.getPlanSummary(plan, attractions, '2026-12-17', core.emptyState());
  assert.strictEqual(sum.items[0].reservation.status, 'ok');
  assert.strictEqual(sum.items[0].reservation.latest, '2026-12-17');
  assert.strictEqual(sum.items[0].reservation.text, '今天最晚预约');
  assert.strictEqual(sum.items[1].reservation.status, 'ok');
  assert.strictEqual(sum.items[1].reservation.latest, '2026-12-18');
  assert.strictEqual(sum.warningCount, 0);
});

test('行程校验：提前 2 天演出的临界值与已过预约期', () => {
  const plan = { id: 'p1', title: '古城烽火', date: '2026-12-19', stops: [15] };
  const ok = core.getPlanSummary(plan, attractions, '2026-12-17', core.emptyState());
  assert.strictEqual(ok.items[0].reservation.latest, '2026-12-17');
  assert.strictEqual(ok.items[0].reservation.status, 'ok');
  const late = core.getPlanSummary(plan, attractions, '2026-12-18', core.emptyState());
  assert.strictEqual(late.items[0].reservation.status, 'late');
});

test('行程校验：金额汇总、过期行程、次数不足与过期警示', () => {
  const state = core.emptyState();
  state.activationDate = '2026-12-17';
  state.visits = [{ id: 'v1', attractionId: 5, date: '2026-12-17', note: '' }];
  const plan = { id: 'p1', title: '临潼', date: '2027-12-20', stops: [5, 14] };
  const sum = core.getPlanSummary(plan, attractions, '2026-12-17', state);
  assert.strictEqual(sum.totalGate, 318);
  assert.strictEqual(sum.totalCardCost, 100);
  assert.strictEqual(sum.totalSave, 218);
  assert.strictEqual(sum.items[0].quotaWarning, true);
  assert.strictEqual(sum.items[1].quotaWarning, false);
  assert.strictEqual(sum.items[0].expiredWarning, true);
  assert.strictEqual(sum.items[0].perVisitSave, 80);

  const past = core.getPlanSummary({ id: 'p0', title: '旧行程', date: '2026-12-01', stops: [6] }, attractions, '2026-12-17', state);
  assert.strictEqual(past.isPast, true);
  assert.strictEqual(past.items[0].reservation.status, 'none');
  assert.strictEqual(past.warningCount, 0);
});

// ——————————————— 推荐 ———————————————
test('推荐：同城、同类、仅免费权益按价值排序，最多 3 处', () => {
  const picks = core.suggestStops(attractions, [], { city: '西安', category: '亲子乐园', max: 3 });
  assert.deepStrictEqual(picks.map((a) => a.id), [76, 74, 5]);
  assert.ok(picks.every((a) => a.city === '西安' && a.category === '亲子乐园' && a.cardPrice === 0));
});

test('推荐：排除已用尽项，不指定类别时也返回同城 3 处', () => {
  const visits = [
    { id: 'v1', attractionId: 74, date: '2026-12-01' },
    { id: 'v2', attractionId: 5, date: '2026-12-01' }
  ];
  const picks = core.suggestStops(attractions, visits, { city: '西安', category: '亲子乐园', max: 3 });
  assert.ok(picks.every((a) => a.id !== 74 && a.id !== 5));
  assert.ok(picks.some((a) => a.id === 76));
  const any = core.suggestStops(attractions, [], { city: '西安', category: '全部', max: 3 });
  assert.strictEqual(any.length, 3);
  assert.ok(any.every((a) => a.city === '西安'));
});

test('推荐：补贴票不进入按偏好推荐', () => {
  const picks = core.suggestStops(attractions, [], { city: '十堰', max: 50 });
  assert.ok(picks.length > 0);
  assert.ok(picks.every((a) => a.city === '十堰' && a.cardPrice === 0), '推荐只应包含免费权益');
  assert.ok(!picks.some((a) => a.id === 1), '武当山补贴票不应被推荐');
});

// ——————————————— 转义、导入导出 ———————————————
test('escapeHTML 转义脚本与属性字符', () => {
  assert.strictEqual(core.escapeHTML('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.strictEqual(core.escapeHTML("a & 'b'"), 'a &amp; &#39;b&#39;');
});

test('导出导入：完整往返', () => {
  const state = core.emptyState();
  state.nickname = '长安客';
  state.activationDate = '2026-12-17';
  state.visits = [{ id: 'v1', attractionId: 3, date: '2026-12-18', note: '天气很好' }];
  state.plans = [{ id: 'p1', title: '周末去韩城', date: '2026-12-26', note: '', stops: [33, 36], createdAt: '2026-12-17T00:00:00.000Z' }];
  const raw = core.serializeState(state, '2026-12-17T00:00:00.000Z');
  const res = core.validateImport(raw, attractions);
  assert.strictEqual(res.ok, true, res.ok ? '' : res.error);
  assert.deepStrictEqual(res.state, state);
  assert.strictEqual('referenceVersion' in JSON.parse(raw), false, '未传 referenceVersion 时不写该字段');

  const raw4 = core.serializeState(state, '2026-12-17T00:00:00.000Z', '2027.3', '2027.4');
  const parsed4 = JSON.parse(raw4);
  assert.strictEqual(parsed4.referenceVersion, '2027.4', '第 4 参数应写入顶层 referenceVersion');
  assert.strictEqual(parsed4.catalogVersion, '2027.3', 'catalogVersion 保持 2027.3');
  const res4 = core.validateImport(raw4, ALL_SPOTS);
  assert.strictEqual(res4.ok, true, res4.ok ? '' : res4.error);
  assert.deepStrictEqual(res4.state, state);
  const raw3 = core.serializeState(state, '2026-12-17T00:00:00.000Z', '2027.3');
  assert.strictEqual('referenceVersion' in JSON.parse(raw3), false, '三参数调用不写 referenceVersion');
});

test('导入校验：损坏 JSON、版本不符、缺 visits、伪造景点 ID、重复次数超限', () => {
  assert.strictEqual(core.validateImport('{bad json', attractions).ok, false);
  assert.strictEqual(core.validateImport('null', attractions).ok, false);
  const wrap = (state) => JSON.stringify({ app: 'guanzhong-roam', schemaVersion: 1, state: state });
  const base = core.emptyState();

  const wrongVer = JSON.parse(wrap(base));
  wrongVer.schemaVersion = 2;
  assert.strictEqual(core.validateImport(JSON.stringify(wrongVer), attractions).ok, false);

  const noVisits = Object.assign({}, base);
  delete noVisits.visits;
  assert.strictEqual(core.validateImport(wrap(noVisits), attractions).ok, false);

  const forged = Object.assign({}, base, { visits: [{ id: 'v1', attractionId: 999, date: '2026-12-17', note: '' }] });
  assert.strictEqual(core.validateImport(wrap(forged), attractions).ok, false);

  const badDate = Object.assign({}, base, { visits: [{ id: 'v1', attractionId: 3, date: '2026-02-30', note: '' }] });
  assert.strictEqual(core.validateImport(wrap(badDate), attractions).ok, false);

  const tooMany = Object.assign({}, base, { visits: [
    { id: 'v1', attractionId: 5, date: '2026-12-17', note: '' },
    { id: 'v2', attractionId: 5, date: '2026-12-18', note: '' }
  ] });
  assert.strictEqual(core.validateImport(wrap(tooMany), attractions).ok, false);

  const tooManySubsidy1 = Object.assign({}, base, { visits: [
    { id: 'v3', attractionId: 1, date: '2026-12-17', note: '' },
    { id: 'v4', attractionId: 1, date: '2026-12-18', note: '' }
  ] });
  assert.strictEqual(core.validateImport(wrap(tooManySubsidy1), attractions).ok, false, '1 次补贴票超次应拒绝导入');

  const subsidy3Ok = Object.assign({}, base, { visits: [1, 2, 3].map((n) => ({ id: 'd' + n, attractionId: 12, date: '2026-12-17', note: '' })) });
  assert.strictEqual(core.validateImport(wrap(subsidy3Ok), attractions).ok, true, '3 次补贴票在 3 次内应导入成功');

  const tooManySubsidy3 = Object.assign({}, base, { visits: [1, 2, 3, 4].map((n) => ({ id: 'd' + n, attractionId: 12, date: '2026-12-17', note: '' })) });
  assert.strictEqual(core.validateImport(wrap(tooManySubsidy3), attractions).ok, false, '3 次补贴票第 4 次应拒绝导入');

  const badPlan = Object.assign({}, base, { plans: [{ id: 'p1', title: '空行程', date: '2026-12-20', stops: [] }] });
  assert.strictEqual(core.validateImport(wrap(badPlan), attractions).ok, false);

  const goodPlanUnknownStop = Object.assign({}, base, { plans: [{ id: 'p1', title: '伪造', date: '2026-12-20', stops: [1, 999] }] });
  assert.strictEqual(core.validateImport(wrap(goodPlanUnknownStop), attractions).ok, false);
});

test('导入校验：丢弃未知字段、截断超长备注、空昵称归一', () => {
  const state = core.emptyState();
  state.activationDate = null;
  state.nickname = '  ';
  state.visits = [{ id: 'v1', attractionId: 3, date: '2026-12-17', note: 'x'.repeat(500), evil: '<script>' }];
  const raw = JSON.stringify({ app: 'x', schemaVersion: 1, state: state, extra: 1 });
  const res = core.validateImport(raw, attractions);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.state.nickname, '');
  assert.strictEqual(res.state.visits[0].note.length, 60);
  assert.strictEqual(res.state.visits[0].evil, undefined);
  assert.strictEqual(res.state.extra, undefined);
});

// ——————————————— 地图纯函数 ———————————————
test('地图状态：未打卡 / 已打卡 / 已用尽（含补贴票）', () => {
  assert.strictEqual(core.mapStatusOf(byId[5], []), 'unvisited');
  assert.strictEqual(core.mapStatusOf(byId[5], [{ id: 'v1', attractionId: 5, date: '2026-12-18' }]), 'exhausted');
  assert.strictEqual(core.mapStatusOf(byId[6], [{ id: 'v2', attractionId: 6, date: '2026-12-18' }]), 'visited');
  assert.strictEqual(core.mapStatusOf(byId[4], []), 'unvisited');
  assert.strictEqual(core.mapStatusOf(byId[4], [{ id: 'v3', attractionId: 4, date: '2026-12-18' }]), 'exhausted');
  assert.strictEqual(core.mapStatusOf(byId[12], [{ id: 'v4', attractionId: 12, date: '2026-12-18' }]), 'visited');
  assert.strictEqual(core.mapStatusOf(byId[12], [1, 2, 3].map((n) => ({ id: 'v' + n, attractionId: 12, date: '2026-12-18' }))), 'exhausted');
  assert.strictEqual(core.mapStatusOf(null, []), 'unvisited');
});

test('地图筛选：城市 / 状态 / 搜索 / 组合 / 非法输入', () => {
  const all = core.selectMapAttractions(attractions, [], {});
  assert.strictEqual(all.total, 100);
  assert.strictEqual(all.items.length, 100);

  const shangluo = core.selectMapAttractions(attractions, [], { city: '商洛' });
  assert.strictEqual(shangluo.total, 100);
  assert.strictEqual(shangluo.items.length, 12);
  assert.ok(shangluo.items.every((a) => a.city === '商洛'));

  const visits = [{ id: 'v1', attractionId: 5, date: '2026-12-18', note: '' }];
  const visited = core.selectMapAttractions(attractions, visits, { status: 'visited' });
  assert.ok(visited.items.some((a) => a.id === 5), '已用尽也应归入已打卡');
  assert.ok(visited.items.every((a) => a.id === 5));
  const unvisited = core.selectMapAttractions(attractions, visits, { status: 'unvisited' });
  assert.ok(!unvisited.items.some((a) => a.id === 5));
  assert.strictEqual(unvisited.items.length, 99);

  assert.deepStrictEqual(core.selectMapAttractions(attractions, [], { query: '翠华' }).items.map((a) => a.id), [6]);
  assert.strictEqual(core.selectMapAttractions(attractions, [], { query: '商洛' }).items.length, 12);
  assert.strictEqual(core.selectMapAttractions(attractions, [], { query: '   ' }).items.length, 100);
  const combo = core.selectMapAttractions(attractions, [], { city: '西安', status: 'unvisited', query: '动物园' });
  assert.deepStrictEqual(combo.items.map((a) => a.id), [5]);

  const none = core.selectMapAttractions(attractions, [], { city: '不存在' });
  assert.strictEqual(none.items.length, 0);
  assert.strictEqual(none.total, 100);
  assert.deepStrictEqual(core.selectMapAttractions(null, null, { status: 'bogus' }), { items: [], total: 0 });
});

test('地图导航链接：编码与非法坐标', () => {
  assert.strictEqual(
    core.buildAmapNavUrl({ lng: 109.009545, lat: 33.967491 }, '翠华山景区'),
    'https://uri.amap.com/navigation?to=109.009545,33.967491,%E7%BF%A0%E5%8D%8E%E5%B1%B1%E6%99%AF%E5%8C%BA&mode=car&policy=1&src=guanzhong-roam&coordinate=gaode&callnative=1'
  );
  assert.strictEqual(
    core.buildAmapNavUrl({ lng: 108.9, lat: 34.2 }, ''),
    'https://uri.amap.com/navigation?to=108.9,34.2,%E7%9B%AE%E7%9A%84%E5%9C%B0&mode=car&policy=1&src=guanzhong-roam&coordinate=gaode&callnative=1'
  );
  assert.strictEqual(core.buildAmapNavUrl({ lng: NaN, lat: 34 }, 'x'), '');
  assert.strictEqual(core.buildAmapNavUrl({ lng: 200, lat: 34 }, 'x'), '');
  assert.strictEqual(core.buildAmapNavUrl(null, 'x'), '');
});

test('地图凭据：归一化、优先级、非法输入', () => {
  const raw = { key: ' k ', securityJsCode: ' s ' };
  assert.deepStrictEqual(core.normalizeMapCredentials(raw), { key: 'k', securityJsCode: 's' });
  assert.deepStrictEqual(raw, { key: ' k ', securityJsCode: ' s ' }, '不应修改入参');
  assert.strictEqual(core.normalizeMapCredentials({ key: 'k' }), null);
  assert.strictEqual(core.normalizeMapCredentials({ key: '  ', securityJsCode: 's' }), null);
  assert.strictEqual(core.normalizeMapCredentials({ key: 1, securityJsCode: 's' }), null);
  assert.strictEqual(core.normalizeMapCredentials([]), null);
  assert.strictEqual(core.normalizeMapCredentials(null), null);
  assert.strictEqual(core.normalizeMapCredentials({ key: 'x'.repeat(257), securityJsCode: 's' }), null);

  const file = { key: 'f', securityJsCode: 'fs' };
  assert.deepStrictEqual(core.pickMapCredentials(null, file), { key: 'f', securityJsCode: 'fs' });
  assert.deepStrictEqual(core.pickMapCredentials({ key: 'o', securityJsCode: 'os' }, file), { key: 'o', securityJsCode: 'os' });
  assert.deepStrictEqual(core.pickMapCredentials({ key: '', securityJsCode: 'os' }, file), { key: 'f', securityJsCode: 'fs' });
  assert.strictEqual(core.pickMapCredentials({ key: '', securityJsCode: '' }, {}), null);
});

test('坐标校验：完整 / 缺失 / 多余 / 非法', () => {
  const attrs = [{ id: 1 }];
  const ok = core.validateCoords({ '1': { lng: 108.9, lat: 34.2, name: '测试', precision: 'exact' } }, attrs);
  assert.strictEqual(ok.ok, true);
  assert.deepStrictEqual([ok.missing, ok.extra, ok.invalid], [[], [], []]);

  const missing = core.validateCoords({}, attrs);
  assert.strictEqual(missing.ok, false);
  assert.deepStrictEqual(missing.missing, [1]);

  const extra = core.validateCoords({ '1': { lng: 108.9, lat: 34.2, name: '测试', precision: 'exact' }, '2': { lng: 108, lat: 34, name: '多', precision: 'exact' } }, attrs);
  assert.strictEqual(extra.ok, false);
  assert.deepStrictEqual(extra.extra, ['2']);

  const badPrecision = core.validateCoords({ '1': { lng: 108.9, lat: 34.2, name: '测试', precision: 'near' } }, attrs);
  assert.deepStrictEqual(badPrecision.invalid, ['1']);
  const badLat = core.validateCoords({ '1': { lng: 108.9, lat: 'x', name: '测试', precision: 'exact' } }, attrs);
  assert.deepStrictEqual(badLat.invalid, ['1']);
});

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
  const futureRaw = JSON.stringify({ app: 'guanzhong-roam', schemaVersion: 1, catalogVersion: '2027.4', state: res.state });
  const future = core.validateImport(futureRaw, attractions, opts);
  assert.strictEqual(future.ok, false, '不同目录版本的备份不应被静默迁移');
  assert.ok(future.error.indexOf('目录版本') !== -1, future.error);
});

// ——————————————— 地点、距离、区域与适宜月份（2026-12-19） ———————————————
test('地点坐标归一：合法取 6 位小数、非法返回 null', () => {
  assert.deepStrictEqual(core.normalizePlacePoint({ lng: 108.9444257, lat: 34.3400184 }), { lng: 108.944426, lat: 34.340018 });
  assert.deepStrictEqual(core.normalizePlacePoint({ lng: 0, lat: 0 }), { lng: 0, lat: 0 });
  assert.deepStrictEqual(core.normalizePlacePoint({ lng: -180, lat: -90 }), { lng: -180, lat: -90 });
  [{ lng: 181, lat: 34 }, { lng: 109, lat: -91 }, { lng: NaN, lat: 34 }, { lng: Infinity, lat: 34 }, { lng: '108.9', lat: 34.2 }, { lng: 109 }, null, undefined, [], 'x', [109, 34]].forEach((raw) => {
    assert.strictEqual(core.normalizePlacePoint(raw), null);
  });
});

test('WGS-84 → GCJ-02：境内纠偏、境外不变、非法返回 null', () => {
  assert.deepStrictEqual(core.wgs84ToGcj02({ lng: 108.93977, lat: 34.341574 }), { lng: 108.944426, lat: 34.340018 });
  assert.deepStrictEqual(core.wgs84ToGcj02({ lng: 2.3522, lat: 48.8566 }), { lng: 2.3522, lat: 48.8566 });
  assert.deepStrictEqual(core.wgs84ToGcj02({ lng: 139.6917, lat: 35.6895 }), { lng: 139.6917, lat: 35.6895 });
  assert.strictEqual(core.wgs84ToGcj02(null), null);
  assert.strictEqual(core.wgs84ToGcj02({ lng: 'x', lat: 34 }), null);
  assert.strictEqual(core.wgs84ToGcj02({ lng: 181, lat: 34 }), null);
  const shifted = core.wgs84ToGcj02({ lng: 108.93977, lat: 34.341574 });
  const d = core.distanceKm({ lng: 108.93977, lat: 34.341574 }, shifted);
  assert.ok(d > 0.3 && d < 0.9, '境内偏移应为数百米，实际 ' + Math.round(d * 1000) + ' m');
});

test('距家直线距离：已知坐标、对称、同点、非法', () => {
  const xian = { lng: 108.93977, lat: 34.341574 };
  const xianyang = { lng: 108.705182, lat: 34.329111 };
  const d = core.distanceKm(xian, xianyang);
  assert.ok(d > 15 && d < 35, '西安到咸阳直线距离约 20 余公里，实际 ' + d);
  assert.ok(Math.abs(d - core.distanceKm(xianyang, xian)) < 1e-9, '距离应对称');
  assert.strictEqual(core.distanceKm(xian, xian), 0);
  assert.strictEqual(core.distanceKm(xian, null), null);
  assert.strictEqual(core.distanceKm({ lng: 200, lat: 34 }, xian), null);
  assert.strictEqual(core.distanceKm(undefined, xian), null);
});

test('距离文案：米 / 公里小数 / 大数取整 / 紧凑模式 / 非法', () => {
  assert.strictEqual(core.formatDistance(0), '0 m');
  assert.strictEqual(core.formatDistance(0.85), '850 m');
  assert.strictEqual(core.formatDistance(0.85, true), '850m');
  assert.strictEqual(core.formatDistance(0.9996), '1 km');
  assert.strictEqual(core.formatDistance(1.2), '1.2 km');
  assert.strictEqual(core.formatDistance(1.2, true), '1.2km');
  assert.strictEqual(core.formatDistance(12), '12 km');
  assert.strictEqual(core.formatDistance(12.04, true), '12km');
  assert.strictEqual(core.formatDistance(99.96), '100 km');
  assert.strictEqual(core.formatDistance(128.4), '128 km');
  assert.strictEqual(core.formatDistance(128.4, true), '128km');
  ['', null, undefined, NaN, Infinity, -1, '12'].forEach((v) => {
    assert.strictEqual(core.formatDistance(v), '');
  });
});

test('区域与等级：西安 / 陕西其他 / 省外，等级键与兜底', () => {
  const shaanxi = ['咸阳', '渭南', '商洛', '铜川', '安康', '汉中', '延安'];
  assert.deepStrictEqual(core.SHAANXI_CITIES.slice().sort(), shaanxi.slice().sort());
  assert.strictEqual(core.SHAANXI_CITIES.indexOf('西安'), -1);
  assert.strictEqual(core.regionOf({ city: '西安' }), 'xian');
  shaanxi.forEach((city) => assert.strictEqual(core.regionOf({ city }), 'shaanxi', city));
  ['运城', '十堰', '北京', '', '西安 ', undefined].forEach((city) => {
    assert.strictEqual(core.regionOf({ city }), 'outside', String(city));
  });
  assert.strictEqual(core.regionOf(null), 'outside');
  assert.strictEqual(core.regionOf('西安'), 'outside');
  assert.strictEqual(core.regionOf([]), 'outside');

  assert.strictEqual(core.gradeKey(byId[4]), '5a');
  assert.strictEqual(core.gradeKey(byId[5]), '4a');
  assert.strictEqual(core.gradeKey(byId[16]), '3a');
  assert.strictEqual(core.gradeKey({ grade: '2A' }), '2a');
  assert.strictEqual(core.gradeKey(byId[10]), 'a');
  assert.strictEqual(core.gradeKey(byId[12]), 'none');
  assert.strictEqual(core.gradeKey({ grade: '5a' }), '5a');
  assert.strictEqual(core.gradeKey({ grade: '未知' }), 'none');
  assert.strictEqual(core.gradeKey({}), 'none');
  assert.strictEqual(core.gradeKey(null), 'none');
  assert.strictEqual(core.gradeKey('5A'), 'none');
});

test('推荐月份文案：全年、区间、跨年合并与非法输入', () => {
  assert.strictEqual(core.monthOfISO('2026-12-19'), 12);
  assert.strictEqual(core.monthOfISO('2026-01-01'), 1);
  assert.strictEqual(core.monthOfISO('2026-13-01'), null);
  assert.strictEqual(core.monthOfISO('bad'), null);
  assert.strictEqual(core.monthOfISO(null), null);

  assert.strictEqual(core.monthsLabel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), '全年');
  assert.strictEqual(core.monthsLabel([3, 4, 5]), '3–5 月');
  assert.strictEqual(core.monthsLabel([3, 4, 5, 9, 10, 11]), '3–5、9–11 月');
  assert.strictEqual(core.monthsLabel([12, 1, 2]), '12–2 月');
  assert.strictEqual(core.monthsLabel([1, 2, 12]), '12–2 月');
  assert.strictEqual(core.monthsLabel([4, 5]), '4–5 月');
  assert.strictEqual(core.monthsLabel([9]), '9 月');
  assert.strictEqual(core.monthsLabel([4, 5, 6, 7, 8, 9, 10]), '4–10 月');
  assert.strictEqual(core.monthsLabel([12, 1, 2, 3, 4, 5]), '12–5 月');
  assert.strictEqual(core.monthsLabel([1, 2, 3, 4, 5, 12]), '12–5 月');
  assert.strictEqual(core.monthsLabel([3, 4, 4, 5]), '3–5 月');
  assert.strictEqual(core.monthsLabel([12, 1, 2, 6, 7, 8]), '12–2、6–8 月');
  assert.strictEqual(core.monthsLabel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 0, 'x']), '全年');
  assert.strictEqual(core.monthsLabel([]), '');
  assert.strictEqual(core.monthsLabel(null), '');
  assert.strictEqual(core.monthsLabel('3,4,5'), '');
});

test('适宜月份状态：本月且有剩余次数才高亮', () => {
  const winter = core.monthStateOf(byId[47], [], '2026-12-19');
  assert.deepStrictEqual(winter, {
    months: [1, 2, 12],
    text: '12–2 月',
    currentMonth: 12,
    inMonth: true,
    remaining: 3,
    hasRemaining: true,
    highlight: true
  });
  assert.strictEqual('season' in winter, false, '不再返回季节字段');

  const summerOff = core.monthStateOf(byId[98], [], '2026-12-19');
  assert.deepStrictEqual([summerOff.currentMonth, summerOff.inMonth, summerOff.hasRemaining, summerOff.highlight], [12, false, true, false]);
  assert.strictEqual(summerOff.text, '6–9 月');
  assert.strictEqual(summerOff.remaining, 3);

  const summerOn = core.monthStateOf(byId[99], [], '2026-08-15');
  assert.deepStrictEqual([summerOn.currentMonth, summerOn.inMonth, summerOn.remaining, summerOn.highlight], [8, true, 3, true]);
  assert.strictEqual(summerOn.text, '7–10 月');

  const used98 = [1, 2, 3].map((n) => ({ id: 'v98-' + n, attractionId: 98, date: '2026-07-0' + n, note: '' }));
  const exhausted = core.monthStateOf(byId[98], used98, '2026-07-15');
  assert.deepStrictEqual([exhausted.inMonth, exhausted.hasRemaining, exhausted.highlight, exhausted.remaining], [true, false, false, 0]);

  const allYear = core.monthStateOf(byId[10], [], '2026-04-01');
  assert.deepStrictEqual([allYear.currentMonth, allYear.inMonth, allYear.hasRemaining, allYear.highlight, allYear.remaining], [4, true, true, true, 1]);
  assert.strictEqual(allYear.text, '全年');
  const allYearUsed = core.monthStateOf(byId[10], [{ id: 'v10', attractionId: 10, date: '2026-04-01', note: '' }], '2026-04-01');
  assert.deepStrictEqual([allYearUsed.inMonth, allYearUsed.hasRemaining, allYearUsed.highlight], [true, false, false]);

  const noDate = core.monthStateOf(byId[47], [], null);
  assert.deepStrictEqual([noDate.currentMonth, noDate.inMonth, noDate.highlight], [null, false, false]);

  const bad = core.monthStateOf(null, null, 'bad');
  assert.deepStrictEqual(bad, {
    months: [],
    text: '',
    currentMonth: null,
    inMonth: false,
    remaining: 0,
    hasRemaining: false,
    highlight: false
  });
  assert.deepStrictEqual(core.seasonStateOf(byId[47], [], '2026-12-19'), winter, 'seasonStateOf 保留为兼容别名');
});

test('状态位置：空状态字段、导出往返、缺省兼容、非法整份拒绝', () => {
  const empty = core.emptyState();
  assert.strictEqual(empty.home, null);
  assert.strictEqual(empty.myLocation, null);

  const state = core.emptyState();
  state.visits = [{ id: 'v1', attractionId: 3, date: '2026-12-18', note: '' }];
  state.home = { lng: 108.9444264, lat: 34.3400176 };
  state.myLocation = { lng: 108.9, lat: 34.2 };
  const raw = core.serializeState(state, '2026-12-19T00:00:00.000Z');
  const parsed = JSON.parse(raw);
  assert.strictEqual(parsed.schemaVersion, 1);
  assert.strictEqual(parsed.state.home.lng, 108.944426);
  assert.strictEqual(parsed.state.home.lat, 34.340018);
  const res = core.validateImport(raw, attractions);
  assert.strictEqual(res.ok, true, res.ok ? '' : res.error);
  assert.deepStrictEqual(res.state.home, { lng: 108.944426, lat: 34.340018 });
  assert.deepStrictEqual(res.state.myLocation, { lng: 108.9, lat: 34.2 });

  const legacy = JSON.parse(raw);
  delete legacy.state.home;
  delete legacy.state.myLocation;
  const legacyRes = core.validateImport(JSON.stringify(legacy), attractions);
  assert.strictEqual(legacyRes.ok, true, legacyRes.ok ? '' : legacyRes.error);
  assert.strictEqual(legacyRes.state.home, null);
  assert.strictEqual(legacyRes.state.myLocation, null);

  const stripped = JSON.parse(raw);
  stripped.state.home = { lng: 109, lat: 34.2, extra: 1 };
  stripped.state.myLocation = { lng: 108.9, lat: 34.2, evil: '<x>' };
  const strippedRes = core.validateImport(JSON.stringify(stripped), attractions);
  assert.strictEqual(strippedRes.ok, true, strippedRes.ok ? '' : strippedRes.error);
  assert.deepStrictEqual(strippedRes.state.home, { lng: 109, lat: 34.2 });
  assert.deepStrictEqual(strippedRes.state.myLocation, { lng: 108.9, lat: 34.2 });

  const badHome = [{ lng: 181, lat: 34 }, { lng: 109 }, { lng: '109', lat: 34 }, { lng: 109, lat: -91 }, [], 'x', 5, true];
  badHome.forEach((bad) => {
    const obj = JSON.parse(raw);
    obj.state.home = bad;
    const r = core.validateImport(JSON.stringify(obj), attractions);
    assert.strictEqual(r.ok, false, '非法 home 应拒绝：' + JSON.stringify(bad));
    assert.ok(r.error.indexOf('家的位置') !== -1, '错误原因应指明家的位置：' + r.error);
  });
  const badMe = [{ lng: 109, lat: 95 }, { lng: null, lat: 34 }, { lng: 109, lat: '34' }, [], 'x', 5, false];
  badMe.forEach((bad) => {
    const obj = JSON.parse(raw);
    obj.state.myLocation = bad;
    const r = core.validateImport(JSON.stringify(obj), attractions);
    assert.strictEqual(r.ok, false, '非法 myLocation 应拒绝：' + JSON.stringify(bad));
    assert.ok(r.error.indexOf('我的位置') !== -1, '错误原因应指明我的位置：' + r.error);
  });

  const odd = core.emptyState();
  odd.home = { lng: 999, lat: 0 };
  odd.myLocation = 'bad';
  const oddParsed = JSON.parse(core.serializeState(odd, '2026-12-19T00:00:00.000Z'));
  assert.strictEqual(oddParsed.state.home, null);
  assert.strictEqual(oddParsed.state.myLocation, null);
});

test('本机位置容错：只丢弃非法位置、标记 dropped、不改入参', () => {
  const src = {
    activationDate: null,
    nickname: '客',
    cardPrice: 200,
    visits: [{ id: 'v1', attractionId: 3, date: '2026-12-18', note: '' }],
    plans: [],
    home: 'bad',
    myLocation: { lng: 108.9, lat: 34.2 }
  };
  const snap = JSON.stringify(src);
  const r = core.sanitizeStoredLocations(src);
  assert.strictEqual(r.dropped, true);
  assert.strictEqual(r.state.home, null);
  assert.deepStrictEqual(r.state.myLocation, { lng: 108.9, lat: 34.2 });
  assert.deepStrictEqual(r.state.visits, src.visits);
  assert.strictEqual(JSON.stringify(src), snap, '不应修改入参');

  const missing = core.sanitizeStoredLocations({ visits: [], plans: [] });
  assert.strictEqual(missing.dropped, false);
  assert.strictEqual(missing.state.home, null);
  assert.strictEqual(missing.state.myLocation, null);

  const bothBad = core.sanitizeStoredLocations({ visits: [], plans: [], home: { lng: 200, lat: 34 }, myLocation: [] });
  assert.strictEqual(bothBad.dropped, true);
  assert.deepStrictEqual([bothBad.state.home, bothBad.state.myLocation], [null, null]);
  const wrapped = JSON.stringify({ app: 'guanzhong-roam', schemaVersion: 1, state: bothBad.state });
  assert.strictEqual(core.validateImport(wrapped, attractions).ok, true, '容错后的状态应能继续通过严格校验');

  const good = core.sanitizeStoredLocations({ visits: [], plans: [], home: { lng: 108.1234567, lat: 34.1234567 } });
  assert.strictEqual(good.dropped, false);
  assert.deepStrictEqual(good.state.home, { lng: 108.123457, lat: 34.123457 });
  assert.strictEqual(good.state.myLocation, null);

  const nullRes = core.sanitizeStoredLocations(null);
  assert.strictEqual(nullRes.dropped, false);
  assert.strictEqual(nullRes.state, null);
  const arrRes = core.sanitizeStoredLocations([]);
  assert.strictEqual(arrRes.dropped, false);
});

test('迁移与导入：旧备份缺位置兼容，旧 ID 迁移保留合法位置并拒绝非法位置', () => {
  const { legacyIdMap } = data;
  const backup = {
    app: 'guanzhong-roam',
    schemaVersion: 1,
    state: {
      activationDate: null, nickname: '', cardPrice: 200,
      visits: [{ id: 'v1', attractionId: 3, date: '2026-12-01', note: '' }],
      plans: [],
      home: { lng: 108.9, lat: 34.2 },
      myLocation: { lng: 109.1, lat: 34.3 }
    }
  };
  const opts = { catalogVersion: '2027.3', legacyIdMap };
  const res = core.validateImport(JSON.stringify(backup), attractions, opts);
  assert.strictEqual(res.ok, true, res.ok ? '' : res.error);
  assert.deepStrictEqual(res.state.home, { lng: 108.9, lat: 34.2 });
  assert.deepStrictEqual(res.state.myLocation, { lng: 109.1, lat: 34.3 });
  assert.deepStrictEqual(res.state.visits.map((v) => v.attractionId), [5]);
  assert.deepStrictEqual(res.migration, { changed: true, droppedVisits: 0, droppedPlans: 0 });

  const badMig = JSON.parse(JSON.stringify(backup));
  badMig.state.home = { lng: 'x', lat: 34 };
  const badRes = core.validateImport(JSON.stringify(badMig), attractions, opts);
  assert.strictEqual(badRes.ok, false);
  assert.ok(badRes.error.indexOf('家的位置') !== -1, badRes.error);
});

// ——————————————— 免费开放景点与付费参考景点（年卡之外） ———————————————

test('免费景点：isFreeSpot 区分年卡权益与免费景点', () => {
  assert.ok(Array.isArray(freeSpots) && freeSpots.length === 56, '应导出 56 项免费开放地点');
  assert.strictEqual(core.isFreeSpot(freeById[201]), true);
  assert.ok(freeById[256], '新增末尾免费地点 256 应存在');
  assert.strictEqual(core.isFreeSpot(freeById[256]), true);
  assert.strictEqual(core.isFreeSpot(byId[1]), false);
  assert.strictEqual(core.isFreeSpot(null), false);
  assert.strictEqual(core.isFreeSpot(undefined), false);
});

test('免费景点：usageOf 不限次且不标记用尽', () => {
  const visits = [
    { id: 'f1', attractionId: 201, date: '2026-12-01', note: '' },
    { id: 'f2', attractionId: 201, date: '2026-12-02', note: '' }
  ];
  const u = core.usageOf(freeById[201], visits);
  assert.strictEqual(u.used, 2);
  assert.strictEqual(u.limit, null);
  assert.strictEqual(u.remaining, null);
  assert.strictEqual(u.exhausted, false);
  assert.strictEqual(u.unlimited, true);

  const passVisits = [1, 2, 3].map((n) => ({ id: 'p' + n, attractionId: 6, date: '2026-12-01', note: '' }));
  const up = core.usageOf(byId[6], passVisits);
  assert.deepStrictEqual([up.used, up.limit, up.remaining, up.exhausted], [3, 3, 0, true], '年卡限次逻辑不变');
});

test('免费景点：canLogVisit 忽略次数与卡片有效期，但仍拒绝未来/非法日期', () => {
  const futureCard = { activationDate: '2027-01-01', visits: [] };
  assert.strictEqual(core.canLogVisit(freeById[201], futureCard, '2026-12-19', '2026-12-19').ok, true, '激活日前也可记录');
  const expiredCard = { activationDate: '2025-01-01', visits: [] };
  assert.strictEqual(core.canLogVisit(freeById[201], expiredCard, '2026-12-19', '2026-12-19').ok, true, '到期后也可记录');
  const manyVisits = { activationDate: null, visits: Array.from({ length: 8 }, (_, i) => ({ id: 'm' + i, attractionId: 201, date: '2026-12-01', note: '' })) };
  assert.strictEqual(core.canLogVisit(freeById[201], manyVisits, '2026-12-19', '2026-12-19').ok, true, '不限次数');
  assert.strictEqual(core.canLogVisit(freeById[201], expiredCard, '2026-12-20', '2026-12-19').ok, false, '未来日期拒绝');
  assert.strictEqual(core.canLogVisit(freeById[201], expiredCard, '2026-02-30', '2026-12-19').ok, false, '非法日期拒绝');

  const passState = { activationDate: '2027-01-01', visits: [] };
  assert.strictEqual(core.canLogVisit(byId[4], passState, '2026-12-19', '2026-12-19').ok, false, '年卡激活日前仍拒绝');
  const used = { activationDate: null, visits: [{ id: 'u1', attractionId: 5, date: '2026-12-01', note: '' }] };
  assert.strictEqual(core.canLogVisit(byId[5], used, '2026-12-19', '2026-12-19').ok, false, '年卡次数用尽仍拒绝');
});

test('免费景点：getStats 只统计年卡，免费景点到访不改变任何总账字段', () => {
  const visits = [
    { id: 'f1', attractionId: 201, date: '2026-12-01', note: '' },
    { id: 'f2', attractionId: 201, date: '2026-12-02', note: '' },
    { id: 'f3', attractionId: 202, date: '2026-12-03', note: '' },
    { id: 'f4', attractionId: 203, date: '2026-12-04', note: '' },
    { id: 'f5', attractionId: 204, date: '2026-12-05', note: '' },
    { id: 'c1', attractionId: 3, date: '2026-12-06', note: '' },
    { id: 'c2', attractionId: 6, date: '2026-12-07', note: '' }
  ];
  const withFree = core.getStats(ALL_SPOTS, visits, 200);
  const passOnly = core.getStats(attractions, visits.slice(5), 200);
  assert.deepStrictEqual(withFree, passOnly);
  assert.strictEqual(withFree.totalVisits, 2);
  assert.strictEqual(withFree.visitedUnique, 2);
  assert.strictEqual(withFree.totalSaved, 70);
});

test('免费景点：filterAttractions 的 benefit=free/freeOpen 语义与状态筛选', () => {
  const all = core.filterAttractions(ALL_SPOTS, { benefit: 'all' }, []);
  assert.strictEqual(all.length, 213);
  const open = core.filterAttractions(ALL_SPOTS, { benefit: 'freeOpen' }, []);
  assert.strictEqual(open.length, 56);
  assert.ok(open.every((a) => a.isFreeOpen === true));
  const free = core.filterAttractions(ALL_SPOTS, { benefit: 'free' }, []);
  assert.strictEqual(free.length, 92, '免费权益仍只算年卡免费项');
  assert.ok(free.every((a) => !a.isFreeOpen && !a.isPaidOpen && a.cardPrice === 0));
  const discount = core.filterAttractions(ALL_SPOTS, { benefit: 'discount' }, []);
  assert.strictEqual(discount.length, 8);
  assert.ok(discount.every((a) => a.cardPrice > 0));
  const paidFilter = core.filterAttractions(ALL_SPOTS, { benefit: 'paid' }, []);
  assert.strictEqual(paidFilter.length, 57);
  assert.ok(paidFilter.every((a) => a.isPaidOpen === true));
  const unknown = core.filterAttractions(ALL_SPOTS, { benefit: 'bogus' }, []);
  assert.strictEqual(unknown.length, 0);

  const noVisits = core.filterAttractions(ALL_SPOTS, { benefit: 'freeOpen', status: 'unused' }, []);
  assert.strictEqual(noVisits.length, 56);
  const visit201 = [{ id: 'f1', attractionId: 201, date: '2026-12-01', note: '' }];
  const unusedAfter = core.filterAttractions(ALL_SPOTS, { benefit: 'freeOpen', status: 'unused' }, visit201);
  assert.strictEqual(unusedAfter.length, 55);
  assert.ok(!unusedAfter.some((a) => a.id === 201));
  const visitedAfter = core.filterAttractions(ALL_SPOTS, { benefit: 'freeOpen', status: 'visited' }, visit201);
  assert.deepStrictEqual(visitedAfter.map((a) => a.id), [201]);
  const exhaustedOpen = core.filterAttractions(ALL_SPOTS, { benefit: 'freeOpen', status: 'exhausted' }, visit201);
  assert.strictEqual(exhaustedOpen.length, 0);
  const availableOpen = core.filterAttractions(ALL_SPOTS, { benefit: 'freeOpen', status: 'available' }, []);
  assert.strictEqual(availableOpen.length, 56);

  const byNote = core.filterAttractions(ALL_SPOTS, { query: '周一闭馆' }, []);
  assert.ok(byNote.some((a) => a.id === 201), '搜索应能匹配 freeNote');
});

test('免费景点：getPlanSummary 零费用、无次数与年卡有效期警告，保留预约提醒', () => {
  const plan = { id: 'p1', title: '免费+年卡', date: '2026-12-25', stops: [201, 1] };
  const st = { visits: [], activationDate: '2025-01-01' };
  const sum = core.getPlanSummary(plan, ALL_SPOTS, '2026-12-19', st);
  assert.strictEqual(sum.items.length, 2);
  const freeItem = sum.items[0];
  assert.strictEqual(freeItem.attraction.id, 201);
  assert.strictEqual(freeItem.quotaWarning, false);
  assert.strictEqual(freeItem.expiredWarning, false);
  assert.strictEqual(freeItem.perVisitSave, 0);
  const passItem = sum.items[1];
  assert.strictEqual(passItem.expiredWarning, true, '年卡项过期警告仍在');
  assert.strictEqual(passItem.perVisitSave, 120);
  assert.strictEqual(sum.totalSave, 120);
  assert.strictEqual(sum.totalCardCost, 120);
  assert.strictEqual(sum.totalGate, 240);

  const latePlan = { id: 'p2', title: '临近预约', date: '2026-12-19', stops: [201] };
  const lateSum = core.getPlanSummary(latePlan, ALL_SPOTS, '2026-12-19', st);
  assert.strictEqual(lateSum.items[0].reservation.status, 'late', '免费景点仍保留预约提醒');
  assert.strictEqual(lateSum.items[0].expiredWarning, false);
  assert.strictEqual(lateSum.items[0].quotaWarning, false);
  assert.strictEqual(lateSum.warningCount, 1);
});

test('免费景点：suggestStops 与 monthStateOf', () => {
  const picks = core.suggestStops(ALL_SPOTS, [], { city: '西安', max: 3 });
  assert.strictEqual(picks.length, 3);
  assert.ok(picks.every((a) => !a.isFreeOpen && !a.isPaidOpen && a.cardPrice === 0), '自动推荐只选年卡免费权益');

  const inMonth = core.monthStateOf(freeById[201], [], '2026-12-19');
  assert.strictEqual(inMonth.highlight, true);
  assert.strictEqual(inMonth.hasRemaining, true);
  assert.strictEqual(inMonth.remaining, null);
  const offMonth = core.monthStateOf(freeById[202], [], '2026-12-19');
  assert.strictEqual(offMonth.inMonth, false);
  assert.strictEqual(offMonth.highlight, false);
  assert.strictEqual(offMonth.remaining, null);
});

test('免费景点：validateImport 允许不限次到访与加入行程，仍拒绝非法数据', () => {
  const baseState = () => ({
    activationDate: null, nickname: '', cardPrice: 200, visits: [], plans: [], home: null, myLocation: null
  });
  const wrap = (state, withCatalog) => JSON.stringify(Object.assign(
    { app: 'guanzhong-roam', schemaVersion: 1, state },
    withCatalog === false ? {} : { catalogVersion: '2027.3' }
  ));
  const opts = { catalogVersion: '2027.3', legacyIdMap: data.legacyIdMap };

  const okState = baseState();
  okState.visits = Array.from({ length: 5 }, (_, i) => ({ id: 'fv' + i, attractionId: 201, date: '2026-12-0' + (i + 1), note: '' }));
  okState.plans = [{ id: 'fp1', title: '免费景点行程', date: '2026-12-25', note: '', stops: [201, 3] }];
  const okRes = core.validateImport(wrap(okState), ALL_SPOTS, opts);
  assert.strictEqual(okRes.ok, true, okRes.ok ? '' : okRes.error);
  assert.strictEqual(okRes.state.visits.length, 5);
  assert.deepStrictEqual(okRes.state.plans[0].stops, [201, 3]);

  const dupStop = baseState();
  dupStop.plans = [{ id: 'fp2', title: '重复', date: '2026-12-25', note: '', stops: [201, 201] }];
  assert.strictEqual(core.validateImport(wrap(dupStop), ALL_SPOTS, opts).ok, false, '行程重复站点应拒绝');

  const unknown = baseState();
  unknown.visits = [{ id: 'x1', attractionId: 999, date: '2026-12-01', note: '' }];
  assert.strictEqual(core.validateImport(wrap(unknown), ALL_SPOTS, opts).ok, false, '未知景点应拒绝');

  const overPass = baseState();
  overPass.visits = Array.from({ length: 4 }, (_, i) => ({ id: 'pv' + i, attractionId: 6, date: '2026-12-0' + (i + 1), note: '' }));
  assert.strictEqual(core.validateImport(wrap(overPass), ALL_SPOTS, opts).ok, false, '年卡权益超次数仍拒绝');

  const legacy = baseState();
  legacy.visits = [{ id: 'oldv', attractionId: 1, date: '2026-12-01', note: '' }];
  legacy.plans = [{ id: 'oldp', title: '旧行程', date: '2026-12-25', note: '', stops: [1] }];
  const legacyRes = core.validateImport(wrap(legacy, false), ALL_SPOTS, opts);
  assert.strictEqual(legacyRes.ok, true, legacyRes.ok ? '' : legacyRes.error);
  assert.deepStrictEqual(legacyRes.state.visits.map((v) => v.attractionId), [3], '旧备份仍按旧映射迁移');
  assert.deepStrictEqual(legacyRes.state.plans[0].stops, [3]);
});

test('付费参考景点：isPaidSpot / isReferenceSpot / usageOf / canLogVisit', () => {
  assert.ok(Array.isArray(paidSpots) && paidSpots.length === 57, '应导出 57 项付费参考地点');
  assert.strictEqual(core.isPaidSpot(paidById[301]), true);
  assert.ok(paidById[357], '新增末尾付费地点 357 应存在');
  assert.strictEqual(core.isPaidSpot(paidById[357]), true);
  assert.strictEqual(core.isPaidSpot(freeById[201]), false);
  assert.strictEqual(core.isPaidSpot(byId[1]), false);
  assert.strictEqual(core.isPaidSpot(null), false);
  assert.strictEqual(core.isReferenceSpot(paidById[301]), true);
  assert.strictEqual(core.isReferenceSpot(freeById[201]), true);
  assert.strictEqual(core.isReferenceSpot(byId[1]), false);
  assert.strictEqual(core.isReferenceSpot(null), false);

  const visits = [
    { id: 'p1', attractionId: 301, date: '2026-12-01', note: '' },
    { id: 'p2', attractionId: 301, date: '2026-12-02', note: '' }
  ];
  const u = core.usageOf(paidById[301], visits);
  assert.deepStrictEqual([u.used, u.limit, u.remaining, u.exhausted, u.unlimited], [2, null, null, false, true]);

  const futureCard = { activationDate: '2027-01-01', visits: [] };
  assert.strictEqual(core.canLogVisit(paidById[301], futureCard, '2026-12-19', '2026-12-19').ok, true, '参考景点激活日前可记录');
  const expiredCard = { activationDate: '2025-01-01', visits: [] };
  assert.strictEqual(core.canLogVisit(paidById[301], expiredCard, '2026-12-19', '2026-12-19').ok, true, '参考景点到期后可记录');
  const many = { activationDate: null, visits: Array.from({ length: 20 }, (_, i) => ({ id: 'm' + i, attractionId: 301, date: '2026-12-01', note: '' })) };
  assert.strictEqual(core.canLogVisit(paidById[301], many, '2026-12-19', '2026-12-19').ok, true, '参考景点不限次数');
  assert.strictEqual(core.canLogVisit(paidById[301], expiredCard, '2026-12-20', '2026-12-19').ok, false, '未来日期仍拒绝');
});

test('付费参考景点：统计、筛选、推荐与行程金额均不污染年卡口径', () => {
  const visits = [
    { id: 'p1', attractionId: 301, date: '2026-12-01', note: '' },
    { id: 'p2', attractionId: 302, date: '2026-12-02', note: '' },
    { id: 'f1', attractionId: 201, date: '2026-12-03', note: '' },
    { id: 'c1', attractionId: 3, date: '2026-12-04', note: '' },
    { id: 'c2', attractionId: 6, date: '2026-12-05', note: '' }
  ];
  const withRefs = core.getStats(ALL_SPOTS, visits, 200);
  const cardOnly = core.getStats(attractions, visits, 200);
  assert.deepStrictEqual(withRefs, cardOnly, '统计只算年卡权益');
  assert.deepStrictEqual([withRefs.totalVisits, withRefs.totalSaved], [2, 70]);

  const paidFiltered = core.filterAttractions(ALL_SPOTS, { benefit: 'paid' }, []);
  assert.strictEqual(paidFiltered.length, 57);
  assert.ok(paidFiltered.every((a) => a.isPaidOpen === true));
  const byPaidNote = core.filterAttractions(ALL_SPOTS, { query: '官方公告' }, []);
  assert.ok(byPaidNote.some((a) => a.id === 301), '搜索应能匹配 paidNote/参考提示');
  const byPaidName = core.filterAttractions(ALL_SPOTS, { query: '秦始皇帝陵' }, []);
  assert.deepStrictEqual(byPaidName.map((a) => a.id), [301]);

  const picks = core.suggestStops(ALL_SPOTS, [], { city: '西安', max: 99 });
  assert.ok(picks.length > 0 && picks.every((a) => !core.isReferenceSpot(a)), '自动推荐不含免费/付费参考景点');

  const paidOnly = core.getPlanSummary({ id: 'pp1', title: '仅付费', date: '2026-12-25', stops: [301] }, ALL_SPOTS, '2026-12-19', { visits: [], activationDate: '2025-01-01' });
  assert.strictEqual(paidOnly.items.length, 1);
  assert.strictEqual(paidOnly.items[0].expiredWarning, false);
  assert.strictEqual(paidOnly.items[0].quotaWarning, false);
  assert.strictEqual(paidOnly.items[0].perVisitSave, 0);
  assert.deepStrictEqual([paidOnly.totalSave, paidOnly.totalCardCost, paidOnly.totalGate, paidOnly.warningCount], [0, 0, 0, 0]);

  const mixed = core.getPlanSummary({ id: 'pp2', title: '混合', date: '2026-12-25', stops: [301, 1] }, ALL_SPOTS, '2026-12-19', { visits: [], activationDate: '2025-01-01' });
  assert.deepStrictEqual([mixed.totalSave, mixed.totalCardCost, mixed.totalGate, mixed.warningCount], [120, 120, 240, 1]);
});

test('参考编号迁移：默认 101–112 → 201–212；显式 referenceIdMap 按新目录改号、去重、不改入参', () => {
  const src = {
    visits: [
      { id: 'a', attractionId: 101, date: '2026-12-01', note: '' },
      { id: 'b', attractionId: 201, date: '2026-12-02', note: '' },
      { id: 'c', attractionId: 112, date: '2026-12-03', note: '' },
      { id: 'd', attractionId: 301, date: '2026-12-04', note: '' }
    ],
    plans: [
      { id: 'p1', title: '旧到新', date: '2026-12-25', stops: [101, 201, 3] },
      { id: 'p2', title: '末尾', date: '2026-12-26', stops: [112, 1] }
    ]
  };
  const snap = JSON.stringify(src);
  const r = core.remapReferenceIds(src);
  assert.strictEqual(r.changed, true);
  assert.deepStrictEqual(r.state.visits.map((v) => v.attractionId), [201, 201, 212, 301], 'visits 全部保留并改号');
  assert.deepStrictEqual(r.state.plans.map((p) => p.stops), [[201, 3], [212, 1]], 'plan stops 映射后去重保序');
  assert.strictEqual(JSON.stringify(src), snap, '不应修改入参');

  const same = { visits: [{ id: 'x', attractionId: 1, date: '2026-12-01', note: '' }], plans: [{ id: 'p', title: 'x', date: '2026-12-25', stops: [1, 2] }] };
  const noChange = core.remapReferenceIds(same);
  assert.strictEqual(noChange.changed, false);
  assert.strictEqual(noChange.state, same);
  assert.deepStrictEqual(core.remapReferenceIds(null), { state: null, changed: false });
  assert.deepStrictEqual(core.remapReferenceIds([]), { state: [], changed: false });

  // 显式 map：旧 101–112 / 201–224 / 301–324 → 新目录编号（旧 211 茯茶镇 → 新 219，新 211 为回民街）
  const map = data.referenceIdMap;
  const oldIds = [101, 111, 112, 211, 213, 319, 324, 301];
  const src2 = {
    visits: oldIds.map((id, i) => ({ id: 'r' + i, attractionId: id, date: '2026-12-0' + (i + 1), note: '' })),
    plans: [
      { id: 'q1', title: '免费混合', date: '2026-12-25', stops: [112, 3] },
      { id: 'q2', title: '付费混合', date: '2026-12-26', stops: [324, 1] },
      { id: 'q3', title: '映射后重复', date: '2026-12-27', stops: [112, 212, 3] }
    ]
  };
  const snap2 = JSON.stringify(src2);
  const r2 = core.remapReferenceIds(src2, map);
  assert.strictEqual(r2.changed, true);
  assert.deepStrictEqual(r2.state.visits.map((v) => v.attractionId), [201, 219, 220, 219, 211, 308, 312, 301], 'visits 按 map 改号并全部保留');
  assert.deepStrictEqual(r2.state.plans.map((p) => p.stops), [[220, 3], [312, 1], [220, 3]], 'plan stops 按 map 改号、去重保序，年卡 1/3 不动');
  assert.strictEqual(JSON.stringify(src2), snap2, '显式 map 也不应修改入参');
  assert.deepStrictEqual(core.remapReferenceIds(null, map), { state: null, changed: false });
  assert.deepStrictEqual(core.remapReferenceIds([], map), { state: [], changed: false });
});

test('参考景点：validateImport 接受新编号与迁移后记录，拒绝未知 ID 与未迁移旧编号', () => {
  const base = { activationDate: null, nickname: '', cardPrice: 200, visits: [], plans: [], home: null, myLocation: null };
  const wrap = (state) => JSON.stringify({ app: 'guanzhong-roam', schemaVersion: 1, catalogVersion: '2027.3', state });
  const st = Object.assign({}, base, {
    visits: [
      { id: 'pv1', attractionId: 301, date: '2026-12-01', note: '' },
      { id: 'fv1', attractionId: 201, date: '2026-12-02', note: '' }
    ],
    plans: [{ id: 'pl1', title: '参考景点行程', date: '2026-12-25', note: '', stops: [301, 201] }]
  });
  const res = core.validateImport(wrap(st), ALL_SPOTS, { catalogVersion: '2027.3', legacyIdMap: data.legacyIdMap });
  assert.strictEqual(res.ok, true, res.ok ? '' : res.error);
  assert.deepStrictEqual(res.state.visits.map((v) => v.attractionId), [301, 201]);
  assert.deepStrictEqual(res.state.plans[0].stops, [301, 201]);

  const unknown = Object.assign({}, base, { visits: [{ id: 'x', attractionId: 399, date: '2026-12-01', note: '' }] });
  assert.strictEqual(core.validateImport(wrap(unknown), ALL_SPOTS, { catalogVersion: '2027.3', legacyIdMap: data.legacyIdMap }).ok, false);
  const oldFree = Object.assign({}, base, { visits: [{ id: 'o', attractionId: 101, date: '2026-12-01', note: '' }] });
  assert.strictEqual(core.validateImport(wrap(oldFree), ALL_SPOTS, { catalogVersion: '2027.3', legacyIdMap: data.legacyIdMap }).ok, false, '未迁移的旧编号应由应用层先迁移，核心校验不直接放行');

  // 旧状态经 referenceIdMap 一次性迁移后，新编号（201/219/211/308/312/324）应通过严格校验
  const oldState = Object.assign({}, base, {
    visits: [101, 111, 213, 319, 324, 309].map((id, i) => ({ id: 'm' + i, attractionId: id, date: '2026-12-0' + (i + 1), note: '' })),
    plans: [{ id: 'mp1', title: '迁移后行程', date: '2026-12-25', note: '', stops: [112, 213, 3] }]
  });
  const migrated = core.remapReferenceIds(oldState, data.referenceIdMap);
  assert.strictEqual(migrated.changed, true);
  const migRes = core.validateImport(wrap(migrated.state), ALL_SPOTS, { catalogVersion: '2027.3', legacyIdMap: data.legacyIdMap });
  assert.strictEqual(migRes.ok, true, migRes.ok ? '' : migRes.error);
  assert.deepStrictEqual(migRes.state.visits.map((v) => v.attractionId), [201, 219, 211, 308, 312, 324]);
  assert.deepStrictEqual(migRes.state.plans[0].stops, [220, 211, 3]);
});

test('距离分档：7 个固定档位边界与非法输入', () => {
  assert.deepStrictEqual(core.DISTANCE_BANDS, ['≤5 km', '5–10 km', '10–20 km', '20–50 km', '50–100 km', '100–200 km', '>200 km']);
  assert.strictEqual(core.distanceBand(0), '≤5 km');
  assert.strictEqual(core.distanceBand(5), '≤5 km');
  assert.strictEqual(core.distanceBand(5.01), '5–10 km');
  assert.strictEqual(core.distanceBand(10), '5–10 km');
  assert.strictEqual(core.distanceBand(20), '10–20 km');
  assert.strictEqual(core.distanceBand(50), '20–50 km');
  assert.strictEqual(core.distanceBand(100), '50–100 km');
  assert.strictEqual(core.distanceBand(200), '100–200 km');
  assert.strictEqual(core.distanceBand(200.1), '>200 km');
  assert.strictEqual(core.distanceBand(-1), '');
  assert.strictEqual(core.distanceBand(NaN), '');
  assert.strictEqual(core.distanceBand(Infinity), '');
  assert.strictEqual(core.distanceBand('5'), '');
});

console.log(`core.test.js: PASS — ${passed} 项测试全部通过`);
