/* 关中漫游册 · 纯函数核心（浏览器 / Node 通用） */
(function (root, factory) {
  var core = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (root) root.RoamCore = core;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var DAY_MS = 86400000;
  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  var ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

  function toDate(iso) {
    if (typeof iso !== 'string' || !ISO_RE.test(iso)) throw new Error('无效日期：' + iso);
    var parts = iso.split('-').map(Number);
    var d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    if (d.getUTCFullYear() !== parts[0] || d.getUTCMonth() !== parts[1] - 1 || d.getUTCDate() !== parts[2]) {
      throw new Error('无效日期：' + iso);
    }
    return d;
  }

  function isValidISO(iso) {
    try { toDate(iso); return true; } catch (e) { return false; }
  }

  function formatDate(date) {
    var y = date.getUTCFullYear();
    var m = String(date.getUTCMonth() + 1).padStart(2, '0');
    var d = String(date.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function addDays(iso, days) {
    var d = toDate(iso);
    d.setUTCDate(d.getUTCDate() + days);
    return formatDate(d);
  }

  function todayISO() {
    var now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  }

  function diffDays(fromISO, toISO) {
    return Math.round((toDate(toISO).getTime() - toDate(fromISO).getTime()) / DAY_MS);
  }

  function weekdayCN(iso) {
    return WEEKDAYS[toDate(iso).getUTCDay()];
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function money(n) {
    var v = round2(Number(n) || 0);
    var negative = v < 0;
    var abs = Math.abs(v);
    var s = (Math.abs(v - Math.round(v)) < 0.005) ? String(Math.round(abs)) : abs.toFixed(2).replace(/0$/, '');
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (negative ? '-' : '') + parts.join('.');
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ————— 有效期 —————
  function validDaysOf(state) {
    return (state && typeof state.validDays === 'number' && state.validDays > 0) ? state.validDays : 365;
  }

  function expiryDate(activationDate, validDays) {
    if (!isValidISO(activationDate)) return null;
    return addDays(activationDate, (validDays || 365) - 1);
  }

  function cardStatus(activationDate, today, validDays) {
    if (!activationDate || !isValidISO(activationDate) || today < activationDate) return 'unactivated';
    var exp = expiryDate(activationDate, validDays || 365);
    return today > exp ? 'expired' : 'active';
  }

  function daysRemaining(activationDate, today, validDays) {
    if (!activationDate || !isValidISO(activationDate) || today < activationDate) return null;
    var exp = expiryDate(activationDate, validDays || 365);
    var left = diffDays(today, exp) + 1;
    return left > 0 ? left : 0;
  }

  // ————— 免费开放景点 / 付费参考景点（年卡之外） —————
  function isFreeSpot(attraction) {
    return !!(attraction && typeof attraction === 'object' && attraction.isFreeOpen === true);
  }

  function isPaidSpot(attraction) {
    return !!(attraction && typeof attraction === 'object' && attraction.isPaidOpen === true);
  }

  function isReferenceSpot(attraction) {
    return isFreeSpot(attraction) || isPaidSpot(attraction);
  }

  // ————— 权益次数 —————
  function usageOf(attraction, visits) {
    var list = Array.isArray(visits) ? visits : [];
    var used = 0;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].attractionId === attraction.id) used += 1;
    }
    if (isReferenceSpot(attraction)) {
      return { used: used, limit: null, remaining: null, exhausted: false, unlimited: true };
    }
    var limit = attraction.limit;
    var remaining = Math.max(0, limit - used);
    return { used: used, limit: limit, remaining: remaining, exhausted: remaining <= 0 };
  }

  function canLogVisit(attraction, state, date, today) {
    if (!isValidISO(date)) return { ok: false, reason: '请选择有效的入园日期。' };
    if (today && date > today) return { ok: false, reason: '入园日期不能晚于今天。' };
    if (isReferenceSpot(attraction)) return { ok: true, reason: '' };
    var visits = state && Array.isArray(state.visits) ? state.visits : [];
    var usage = usageOf(attraction, visits);
    if (usage.exhausted) {
      return { ok: false, reason: '这项权益的可用次数（' + attraction.limit + ' 次）已经用完。' };
    }
    if (state && state.activationDate) {
      if (date < state.activationDate) {
        return { ok: false, reason: '所选日期早于激活日期（' + state.activationDate + '），不计入本卡权益。' };
      }
      var exp = expiryDate(state.activationDate, validDaysOf(state));
      if (date > exp) {
        return { ok: false, reason: '所选日期已超过卡片有效期（至 ' + exp + '）。' };
      }
    }
    return { ok: true, reason: '' };
  }

  // ————— 总账 —————
  function getStats(attractions, visits, cardPrice) {
    var byId = {};
    (attractions || []).forEach(function (a) { byId[a.id] = a; });
    var list = Array.isArray(visits) ? visits : [];
    var totalSaved = 0, totalCardPaid = 0, totalGate = 0, totalVisits = 0, paidVisits = 0;
    var seen = {};
    list.forEach(function (v) {
      var a = v && byId[v.attractionId];
      if (!a || isReferenceSpot(a)) return;
      totalVisits += 1;
      seen[a.id] = true;
      totalGate += a.gatePrice;
      var aCard = Number(a.cardPrice) || 0;
      totalCardPaid += aCard;
      totalSaved += a.gatePrice - aCard;
      if (aCard > 0) paidVisits += 1;
    });
    var remainingFreeValue = 0, freeRemainingUses = 0;
    (attractions || []).forEach(function (a) {
      if (isReferenceSpot(a)) return;
      if ((Number(a.cardPrice) || 0) === 0) {
        var u = usageOf(a, list);
        remainingFreeValue += (u.remaining || 0) * a.gatePrice;
        freeRemainingUses += (u.remaining || 0);
      }
    });
    var price = Number(cardPrice) || 0;
    totalSaved = round2(totalSaved);
    return {
      totalSaved: totalSaved,
      totalCardPaid: round2(totalCardPaid),
      totalGate: round2(totalGate),
      netGain: round2(totalSaved - price),
      recoveryPct: price > 0 ? Math.min(999, Math.round(totalSaved / price * 100)) : 0,
      totalVisits: totalVisits,
      visitedUnique: Object.keys(seen).length,
      paidVisits: paidVisits,
      remainingFreeValue: round2(remainingFreeValue),
      freeRemainingUses: freeRemainingUses
    };
  }

  // ————— 筛选 —————
  function filterAttractions(attractions, filters, visits) {
    var f = filters || {};
    var tokens = String(f.query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    var list = attractions || [];
    var vis = Array.isArray(visits) ? visits : [];
    return list.filter(function (a) {
      if (f.city && f.city !== '全部' && a.city !== f.city) return false;
      if (f.grade && f.grade !== '全部' && a.grade !== f.grade) return false;
      if (f.category && f.category !== '全部' && a.category !== f.category) return false;
      if (f.benefit && f.benefit !== 'all') {
        var freeOpen = isFreeSpot(a);
        var paidOpen = isPaidSpot(a);
        if (f.benefit === 'freeOpen') {
          if (!freeOpen) return false;
        } else if (f.benefit === 'paid') {
          if (!paidOpen) return false;
        } else if (f.benefit === 'free') {
          if (freeOpen || paidOpen || a.cardPrice !== 0) return false;
        } else if (f.benefit === 'discount') {
          if (freeOpen || paidOpen || !(a.cardPrice > 0)) return false;
        } else {
          return false;
        }
      }

      var resDays = a.reservationDays || 0;
      // UI 筛选键 bookable 的 sameDay / advance 即按数据字段 reservationDays
      //（0 = 当天可约，>0 = 需提前预约）归并，避免把“预约要求”误读为独立数据字段。
      if (f.bookable === 'sameDay' && resDays !== 0) return false;
      if (f.bookable === 'advance' && resDays === 0) return false;

      // 适宜月份：数据源字段为 bestMonths，筛选参数沿用 month（1–12 / all）。
      if (f.month !== undefined && f.month !== null && f.month !== '' && f.month !== 'all') {
        var monthNum = Number(f.month);
        if (!isFinite(monthNum) || Math.floor(monthNum) !== monthNum || monthNum < 1 || monthNum > 12) return false;
        if (!Array.isArray(a.bestMonths) || a.bestMonths.indexOf(monthNum) === -1) return false;
      }

      if (f.status && f.status !== 'all') {
        var u = usageOf(a, vis);
        if (f.status === 'unused' && u.used !== 0) return false;
        if (f.status === 'available' && u.exhausted) return false;
        if (f.status === 'exhausted' && !u.exhausted) return false;
        if (f.status === 'visited' && u.used === 0) return false;
      }

      if (tokens.length) {
        var hay = [
          a.name, a.shortName || '', a.city, a.area, a.grade, a.category,
          a.rule || '', a.freeNote || '', a.paidNote || '', (a.tags || []).join(' '), (a.aliases || []).join(' '), a.blurb || ''
        ].join(' ').toLowerCase();
        for (var i = 0; i < tokens.length; i += 1) {
          if (hay.indexOf(tokens[i]) === -1) return false;
        }
      }
      return true;
    });
  }

  // ————— 行程 —————
  function getPlanSummary(plan, attractions, today, state) {
    if (!plan || !isValidISO(plan.date)) throw new Error('行程日期无效');
    var byId = {};
    (attractions || []).forEach(function (a) { byId[a.id] = a; });
    var st = state || { visits: [], activationDate: null };
    var visits = Array.isArray(st.visits) ? st.visits : [];
    var isPast = plan.date < today;
    var daysUntil = diffDays(today, plan.date);
    var exp = st.activationDate ? expiryDate(st.activationDate, validDaysOf(st)) : null;
    var totalSave = 0, totalCardCost = 0, totalGate = 0, warningCount = 0;

    var items = (plan.stops || []).map(function (id) {
      var a = byId[id];
      if (!a) return null;
      var usage = usageOf(a, visits);
      var d = a.reservationDays || 0;
      var latest = addDays(plan.date, -d);
      var reservation;
      if (isPast) {
        reservation = { status: 'none', latest: latest, text: '行程已结束' };
      } else if (d === 0) {
        reservation = { status: 'ok', latest: plan.date, text: '可约当天' };
      } else if (today > latest) {
        reservation = { status: 'late', latest: latest, text: '已过预约截止日（' + latest + '）' };
      } else if (today === latest) {
        reservation = { status: 'ok', latest: latest, text: '今天最晚预约' };
      } else {
        reservation = { status: 'ok', latest: latest, text: '最晚 ' + latest + ' 预约' };
      }
      var quotaWarning = !isReferenceSpot(a) && usage.exhausted;
      var expiredWarning = !isReferenceSpot(a) && !!(exp && plan.date > exp);
      if (reservation.status === 'late') warningCount += 1;
      if (quotaWarning) warningCount += 1;
      if (expiredWarning) warningCount += 1;

      var save = isReferenceSpot(a) ? 0 : round2(a.gatePrice - a.cardPrice);
      totalSave += save;
      if (!isReferenceSpot(a)) {
        totalCardCost += Number(a.cardPrice) || 0;
        totalGate += a.gatePrice;
      }
      return {
        attraction: a,
        usage: usage,
        reservation: reservation,
        quotaWarning: quotaWarning,
        expiredWarning: expiredWarning,
        perVisitSave: save
      };
    }).filter(Boolean);

    return {
      items: items,
      totalSave: round2(totalSave),
      totalCardCost: round2(totalCardCost),
      totalGate: round2(totalGate),
      stopCount: items.length,
      warningCount: warningCount,
      isPast: isPast,
      dateLabel: plan.date + ' · ' + weekdayCN(plan.date),
      daysUntil: daysUntil
    };
  }

  // ————— 推荐 —————
  function stopScore(a) {
    var freeBonus = a.cardPrice === 0 ? 1000000 : 0;
    var value = (a.gatePrice - a.cardPrice) * a.limit;
    return freeBonus + value;
  }

  function suggestStops(attractions, visits, options) {
    var opts = options || {};
    var city = opts.city;
    var category = opts.category;
    var max = opts.max || 3;
    var vis = Array.isArray(visits) ? visits : [];
    var candidates = (attractions || []).filter(function (a) {
      if (isReferenceSpot(a)) return false;
      if (a.cardPrice !== 0) return false;
      if (city && a.city !== city) return false;
      if (category && category !== '全部' && a.category !== category) return false;
      var u = usageOf(a, vis);
      return !u.exhausted;
    });
    candidates.sort(function (a, b) {
      return (stopScore(b) - stopScore(a)) || (b.gatePrice - a.gatePrice) || (a.id - b.id);
    });
    return candidates.slice(0, max);
  }

  // ————— 地点、距离、区域与适宜月份 —————
  var SHAANXI_CITIES = ['咸阳', '渭南', '商洛', '铜川', '安康', '汉中', '延安'];

  function round6(n) {
    var r = Math.round(n * 1000000) / 1000000;
    return r === 0 ? 0 : r;
  }

  function normalizePlacePoint(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var lng = raw.lng;
    var lat = raw.lat;
    if (typeof lng !== 'number' || typeof lat !== 'number' || !isFinite(lng) || !isFinite(lat)) return null;
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return null;
    return { lng: round6(lng), lat: round6(lat) };
  }

  // 浏览器 geolocation 返回 WGS-84；高德底图与景点坐标使用 GCJ-02。
  // 仅对用户主动定位的结果调用；地图点选本身已是 GCJ-02，不经过此函数。
  function wgs84ToGcj02(raw) {
    var point = normalizePlacePoint(raw);
    if (!point) return null;
    var lng = point.lng;
    var lat = point.lat;
    if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) return point;
    var x = lng - 105.0;
    var y = lat - 35.0;
    var PI = Math.PI;
    var dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    dLat += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
    dLat += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0;
    dLat += (160.0 * Math.sin(y / 12.0 * PI) + 320.0 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0;
    var dLng = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    dLng += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
    dLng += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0;
    dLng += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0;
    var radLat = lat / 180.0 * PI;
    var magic = Math.sin(radLat);
    magic = 1 - 0.00669342162296594323 * magic * magic;
    var sqrtMagic = Math.sqrt(magic);
    dLat = (dLat * 180.0) / ((6378245.0 * (1 - 0.00669342162296594323)) / (magic * sqrtMagic) * PI);
    dLng = (dLng * 180.0) / (6378245.0 / sqrtMagic * Math.cos(radLat) * PI);
    return normalizePlacePoint({ lng: lng + dLng, lat: lat + dLat });
  }

  function sanitizeStoredLocations(stateLike) {
    if (!stateLike || typeof stateLike !== 'object' || Array.isArray(stateLike)) {
      return { state: stateLike, dropped: false };
    }
    var copy = {};
    for (var key in stateLike) {
      if (Object.prototype.hasOwnProperty.call(stateLike, key)) copy[key] = stateLike[key];
    }
    var dropped = false;
    ['home', 'myLocation'].forEach(function (field) {
      var raw = stateLike[field];
      if (raw === undefined || raw === null) {
        copy[field] = null;
        return;
      }
      var point = normalizePlacePoint(raw);
      if (point) copy[field] = point;
      else {
        copy[field] = null;
        dropped = true;
      }
    });
    return { state: copy, dropped: dropped };
  }

  function distanceKm(from, to) {
    var a = normalizePlacePoint(from);
    var b = normalizePlacePoint(to);
    if (!a || !b) return null;
    var rad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * rad;
    var dLng = (b.lng - a.lng) * rad;
    var lat1 = a.lat * rad;
    var lat2 = b.lat * rad;
    var s1 = Math.sin(dLat / 2);
    var s2 = Math.sin(dLng / 2);
    var h = s1 * s1 + Math.cos(lat1) * Math.cos(lat2) * s2 * s2;
    h = Math.max(0, Math.min(1, h));
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  function formatDistance(km, compact) {
    if (typeof km !== 'number' || !isFinite(km) || km < 0) return '';
    var sep = compact ? '' : ' ';
    if (km < 1) {
      var meters = Math.round(km * 1000);
      if (meters >= 1000) return '1' + sep + 'km';
      return String(meters + 0) + sep + 'm';
    }
    if (km < 100) {
      var rounded1 = Math.round(km * 10) / 10;
      if (Math.abs(rounded1 - Math.round(rounded1)) < 1e-9) return String(Math.round(rounded1)) + sep + 'km';
      return rounded1.toFixed(1) + sep + 'km';
    }
    return String(Math.round(km)) + sep + 'km';
  }

  var DISTANCE_BANDS = ['≤5 km', '5–10 km', '10–20 km', '20–50 km', '50–100 km', '100–200 km', '>200 km'];

  function distanceBand(km) {
    if (typeof km !== 'number' || !isFinite(km) || km < 0) return '';
    if (km <= 5) return DISTANCE_BANDS[0];
    if (km <= 10) return DISTANCE_BANDS[1];
    if (km <= 20) return DISTANCE_BANDS[2];
    if (km <= 50) return DISTANCE_BANDS[3];
    if (km <= 100) return DISTANCE_BANDS[4];
    if (km <= 200) return DISTANCE_BANDS[5];
    return DISTANCE_BANDS[6];
  }

  function regionOf(attraction) {
    if (!attraction || typeof attraction !== 'object' || Array.isArray(attraction)) return 'outside';
    if (attraction.city === '西安') return 'xian';
    if (SHAANXI_CITIES.indexOf(attraction.city) !== -1) return 'shaanxi';
    return 'outside';
  }

  function gradeKey(attraction) {
    if (!attraction || typeof attraction !== 'object' || Array.isArray(attraction)) return 'none';
    var grade = typeof attraction.grade === 'string' ? attraction.grade.trim().toUpperCase() : '';
    if (grade === '5A') return '5a';
    if (grade === '4A') return '4a';
    if (grade === '3A') return '3a';
    if (grade === '2A') return '2a';
    if (grade === 'A') return 'a';
    return 'none';
  }

  function monthOfISO(iso) {
    if (!isValidISO(iso)) return null;
    return Number(iso.slice(5, 7));
  }

  function monthsLabel(months) {
    if (!Array.isArray(months)) return '';
    var seen = {};
    var list = [];
    months.forEach(function (m) {
      if (typeof m === 'number' && isFinite(m) && Math.floor(m) === m && m >= 1 && m <= 12 && !seen[m]) {
        seen[m] = true;
        list.push(m);
      }
    });
    if (!list.length) return '';
    list.sort(function (a, b) { return a - b; });
    if (list.length === 12) return '全年';
    var runs = [];
    var start = list[0];
    var prev = list[0];
    for (var i = 1; i < list.length; i += 1) {
      if (list[i] === prev + 1) {
        prev = list[i];
        continue;
      }
      runs.push([start, prev]);
      start = list[i];
      prev = list[i];
    }
    runs.push([start, prev]);
    if (runs.length > 1 && runs[0][0] === 1 && runs[runs.length - 1][1] === 12) {
      var first = runs.shift();
      var last = runs.pop();
      runs.unshift([last[0], first[1]]);
    }
    var parts = runs.map(function (r) {
      return r[0] === r[1] ? String(r[0]) : r[0] + '–' + r[1];
    });
    return parts.join('、') + ' 月';
  }

  function monthStateOf(attraction, visits, todayISOValue) {
    var a = attraction && typeof attraction === 'object' && !Array.isArray(attraction) ? attraction : null;
    // monthStateOf 返回的 months 是由数据字段 bestMonths 清洗、去重、排序后的派生数组；
    // 兼容旧调用名的 seasonStateOf 也返回同一结构。
    var months = [];
    if (a && Array.isArray(a.bestMonths)) {
      var seen = {};
      a.bestMonths.forEach(function (m) {
        if (typeof m === 'number' && isFinite(m) && Math.floor(m) === m && m >= 1 && m <= 12 && !seen[m]) {
          seen[m] = true;
          months.push(m);
        }
      });
      months.sort(function (x, y) { return x - y; });
    }
    var month = monthOfISO(todayISOValue);
    var inMonth = month !== null && months.indexOf(month) !== -1;
    var remaining = null;
    var hasRemaining = false;
    if (isReferenceSpot(a)) {
      hasRemaining = true;
    } else {
      remaining = 0;
      if (a && typeof a.id === 'number' && typeof a.limit === 'number' && isFinite(a.limit)) {
        remaining = usageOf(a, visits).remaining;
        if (typeof remaining !== 'number' || !isFinite(remaining) || remaining < 0) remaining = 0;
      }
      hasRemaining = remaining > 0;
    }
    var text = months.length ? monthsLabel(months) : '';
    return {
      months: months,
      text: text,
      currentMonth: month,
      inMonth: inMonth,
      remaining: remaining,
      hasRemaining: hasRemaining,
      highlight: inMonth && hasRemaining
    };
  }

  // 兼容旧调用名：语义已改为适宜月份。
  function seasonStateOf(attraction, visits, todayISOValue) {
    return monthStateOf(attraction, visits, todayISOValue);
  }

  // ————— 状态与导入导出 —————
  function emptyState(cardPrice) {
    return {
      activationDate: null,
      nickname: '',
      cardPrice: Number(cardPrice) > 0 ? Number(cardPrice) : 200,
      visits: [],
      plans: [],
      home: null,
      myLocation: null
    };
  }

  function serializeState(state, now, catalogVersion, referenceVersion) {
    var st = state || emptyState();
    var clean = {
      activationDate: st.activationDate || null,
      nickname: String(st.nickname || '').trim().slice(0, 20),
      cardPrice: Number(st.cardPrice) > 0 ? Number(st.cardPrice) : 200,
      visits: (Array.isArray(st.visits) ? st.visits : []).map(function (v) {
        return {
          id: String(v.id),
          attractionId: Number(v.attractionId),
          date: String(v.date),
          note: String(v.note || '').slice(0, 60)
        };
      }),
      plans: (Array.isArray(st.plans) ? st.plans : []).map(function (p) {
        return {
          id: String(p.id),
          title: String(p.title || ''),
          date: String(p.date),
          note: String(p.note || '').slice(0, 120),
          stops: (p.stops || []).map(Number),
          createdAt: p.createdAt || ''
        };
      }),
      home: normalizePlacePoint(st.home),
      myLocation: normalizePlacePoint(st.myLocation)
    };
    var out = {
      app: 'guanzhong-roam',
      appName: '关中漫游册',
      schemaVersion: 1
    };
    if (typeof catalogVersion === 'string' && catalogVersion) out.catalogVersion = catalogVersion;
    if (typeof referenceVersion === 'string' && referenceVersion) out.referenceVersion = referenceVersion;
    out.exportedAt = now || new Date().toISOString();
    out.state = clean;
    return JSON.stringify(out, null, 2);
  }

  function fail(error) { return { ok: false, error: error }; }

  function normalizeStatePlace(raw, label) {
    if (raw === undefined || raw === null) return { ok: true, value: null };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: label + '格式无效。' };
    var point = normalizePlacePoint(raw);
    if (!point) return { ok: false, error: label + '坐标无效。' };
    return { ok: true, value: point };
  }

  function normalizeState(input, attractions) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('导入文件缺少有效的 state。');
    var byId = {};
    (attractions || []).forEach(function (a) { byId[a.id] = a; });

    var activationDate = input.activationDate == null ? null : input.activationDate;
    if (activationDate !== null && !isValidISO(activationDate)) return fail('激活日期格式无效。');

    if (input.nickname !== undefined && typeof input.nickname !== 'string') return fail('昵称格式无效。');
    var nickname = typeof input.nickname === 'string' ? input.nickname.trim().slice(0, 20) : '';

    var cardPrice = input.cardPrice === undefined ? 200 : input.cardPrice;
    if (typeof cardPrice !== 'number' || !isFinite(cardPrice) || cardPrice <= 0 || cardPrice > 100000) {
      return fail('卡价必须是有效的正数。');
    }

    if (!Array.isArray(input.visits)) return fail('缺少有效的入园记录（visits）。');
    var visits = [];
    var visitIds = {};
    var usageCount = {};
    for (var i = 0; i < input.visits.length; i += 1) {
      var v = input.visits[i];
      if (!v || typeof v !== 'object') return fail('第 ' + (i + 1) + ' 条入园记录格式无效。');
      var vid = typeof v.id === 'string' ? v.id.trim() : '';
      if (!vid) return fail('第 ' + (i + 1) + ' 条入园记录缺少编号。');
      if (visitIds[vid]) return fail('入园记录编号重复：' + vid + '。');
      visitIds[vid] = true;
      var a = byId[v.attractionId];
      if (!a) return fail('入园记录引用了未知景点（ID ' + v.attractionId + '）。');
      if (!isValidISO(v.date)) return fail('景点「' + a.shortName + '」的记录日期无效。');
      if (v.note !== undefined && typeof v.note !== 'string') return fail('入园备注格式无效。');
      usageCount[a.id] = (usageCount[a.id] || 0) + 1;
      if (!isReferenceSpot(a) && usageCount[a.id] > a.limit) {
        return fail('景点「' + a.shortName + '」的记录次数超过权益上限（' + a.limit + ' 次）。');
      }
      visits.push({
        id: vid,
        attractionId: a.id,
        date: v.date,
        note: typeof v.note === 'string' ? v.note.trim().slice(0, 60) : ''
      });
    }

    var plans = [];
    if (input.plans !== undefined && !Array.isArray(input.plans)) return fail('行程列表（plans）格式无效。');
    var planIds = {};
    var planError = '';
    (input.plans || []).forEach(function (p, idx) {
      if (planError) return;
      if (!p || typeof p !== 'object') { planError = '第 ' + (idx + 1) + ' 条行程格式无效。'; return; }
      var pid = typeof p.id === 'string' ? p.id.trim() : '';
      if (!pid) { planError = '第 ' + (idx + 1) + ' 条行程缺少编号。'; return; }
      if (planIds[pid]) { planError = '行程编号重复：' + pid + '。'; return; }
      planIds[pid] = true;
      if (typeof p.title !== 'string' || !p.title.trim()) { planError = '第 ' + (idx + 1) + ' 条行程缺少名称。'; return; }
      if (!isValidISO(p.date)) { planError = '行程「' + p.title.trim() + '」的日期无效。'; return; }
      if (!Array.isArray(p.stops) || p.stops.length === 0) { planError = '行程「' + p.title.trim() + '」至少需要一处景点。'; return; }
      var seenStops = {};
      var stops = [];
      for (var j = 0; j < p.stops.length; j += 1) {
        var sid = p.stops[j];
        if (!byId[sid]) { planError = '行程「' + p.title.trim() + '」引用了未知景点（ID ' + sid + '）。'; return; }
        if (seenStops[sid]) { planError = '行程「' + p.title.trim() + '」包含重复景点。'; return; }
        seenStops[sid] = true;
        stops.push(sid);
      }
      if (p.note !== undefined && typeof p.note !== 'string') { planError = '行程备注格式无效。'; return; }
      plans.push({
        id: pid,
        title: p.title.trim().slice(0, 30),
        date: p.date,
        note: typeof p.note === 'string' ? p.note.trim().slice(0, 120) : '',
        stops: stops,
        createdAt: typeof p.createdAt === 'string' ? p.createdAt.slice(0, 40) : ''
      });
    });
    if (planError) return fail(planError);

    var homeRes = normalizeStatePlace(input.home, '家的位置');
    if (!homeRes.ok) return fail(homeRes.error);
    var meRes = normalizeStatePlace(input.myLocation, '我的位置');
    if (!meRes.ok) return fail(meRes.error);

    return {
      ok: true,
      state: {
        activationDate: activationDate,
        nickname: nickname,
        cardPrice: cardPrice,
        visits: visits,
        plans: plans,
        home: homeRes.value,
        myLocation: meRes.value
      }
    };
  }

  function validateImport(raw, attractions, opts) {
    if (typeof raw !== 'string' || !raw.trim()) return fail('文件内容为空。');
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return fail('这不是有效的 JSON 备份文件。'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('备份文件格式不正确。');
    if (parsed.schemaVersion !== 1) return fail('不支持的备份版本（需要 schemaVersion: 1）。');
    var migration = null;
    var stateInput = parsed.state;
    if (opts && opts.legacyIdMap && typeof opts.catalogVersion === 'string') {
      var backupVersion = parsed.catalogVersion;
      if (backupVersion === undefined || backupVersion === null || backupVersion === '') {
        // 旧版备份没有目录版本：按旧 ID 迁移一次
        var mig = migrateLegacyState(stateInput, opts.legacyIdMap);
        stateInput = mig.state;
        migration = { changed: mig.changed, droppedVisits: mig.droppedVisits, droppedPlans: mig.droppedPlans };
      } else if (backupVersion !== opts.catalogVersion) {
        return fail('备份的目录版本（' + backupVersion + '）与当前目录版本（' + opts.catalogVersion + '）不一致，无法导入。');
      }
    }
    var normalized = normalizeState(stateInput, attractions);
    if (!normalized.ok) return normalized;
    normalized.migration = migration;
    return normalized;
  }

  // ————— 旧目录 ID 迁移（2027.3） —————
  function migrateLegacyState(state, legacyIdMap) {
    if (!state || typeof state !== 'object' || Array.isArray(state) ||
        !legacyIdMap || typeof legacyIdMap !== 'object' || Array.isArray(legacyIdMap)) {
      return { state: state, changed: false, droppedVisits: 0, droppedPlans: 0 };
    }
    function mapId(id) {
      var key = String(id);
      if (!Object.prototype.hasOwnProperty.call(legacyIdMap, key)) return { keep: true, id: id, mapped: false };
      var mapped = legacyIdMap[key];
      if (mapped == null) return { keep: false, id: null, mapped: false };
      var nextId = Number(mapped);
      return { keep: true, id: nextId, mapped: nextId !== id };
    }
    function cloneWith(obj, key, value) {
      var copy = {};
      for (var k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) copy[k] = obj[k];
      }
      copy[key] = value;
      return copy;
    }
    var changed = false;
    var droppedVisits = 0;
    var droppedPlans = 0;
    var visits = [];
    if (Array.isArray(state.visits)) {
      state.visits.forEach(function (v) {
        if (!v || typeof v !== 'object') { visits.push(v); return; }
        var r = mapId(v.attractionId);
        if (!r.keep) {
          droppedVisits += 1;
          changed = true;
          return;
        }
        if (r.mapped) {
          changed = true;
          visits.push(cloneWith(v, 'attractionId', r.id));
        } else {
          visits.push(v);
        }
      });
    }
    var plans = [];
    if (Array.isArray(state.plans)) {
      state.plans.forEach(function (p) {
        if (!p || typeof p !== 'object' || !Array.isArray(p.stops)) { plans.push(p); return; }
        var stops = [];
        var stopChanged = false;
        p.stops.forEach(function (sid) {
          var r = mapId(sid);
          if (!r.keep) {
            stopChanged = true;
            changed = true;
            return;
          }
          if (r.mapped) {
            stopChanged = true;
            changed = true;
          }
          stops.push(r.id);
        });
        if (!stops.length && p.stops.length) {
          droppedPlans += 1;
          changed = true;
          return;
        }
        if (stopChanged) plans.push(cloneWith(p, 'stops', stops));
        else plans.push(p);
      });
    }
    if (!changed) return { state: state, changed: false, droppedVisits: 0, droppedPlans: 0 };
    var next = {};
    for (var key in state) {
      if (Object.prototype.hasOwnProperty.call(state, key)) next[key] = state[key];
    }
    if (Array.isArray(state.visits)) next.visits = visits;
    if (Array.isArray(state.plans)) next.plans = plans;
    return { state: next, changed: true, droppedVisits: droppedVisits, droppedPlans: droppedPlans };
  }

  // ————— 参考地点编号迁移 —————
  // 不传 map：保留旧行为 101–112 → 201–212；传 map（旧 id 字符串 → 新 id 数字）：按新目录查表改号。
  // 只改 visits[].attractionId 与 plans[].stops，行程站点去重保序，不修改入参。
  function remapReferenceIds(state, map) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      return { state: state, changed: false };
    }
    var useMap = !!map && typeof map === 'object' && !Array.isArray(map);
    function nextIdOf(id) {
      if (useMap) {
        var key = String(id);
        if (Object.prototype.hasOwnProperty.call(map, key)) return Number(map[key]);
        return id;
      }
      return (typeof id === 'number' && id >= 101 && id <= 112) ? id + 100 : id;
    }
    function cloneWith(obj, key, value) {
      var copy = {};
      for (var k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) copy[k] = obj[k];
      }
      copy[key] = value;
      return copy;
    }
    var visitsChanged = false;
    var visits = [];
    if (Array.isArray(state.visits)) {
      state.visits.forEach(function (v) {
        if (v && typeof v === 'object') {
          var nextId = nextIdOf(v.attractionId);
          if (nextId !== v.attractionId) {
            visits.push(cloneWith(v, 'attractionId', nextId));
            visitsChanged = true;
            return;
          }
        }
        visits.push(v);
      });
    }
    var plansChanged = false;
    var plans = [];
    if (Array.isArray(state.plans)) {
      state.plans.forEach(function (p) {
        if (!p || typeof p !== 'object' || !Array.isArray(p.stops)) {
          plans.push(p);
          return;
        }
        var seen = {};
        var stops = [];
        var stopChanged = false;
        p.stops.forEach(function (sid) {
          var nextId = nextIdOf(sid);
          if (typeof nextId === 'number') {
            if (seen[nextId]) {
              stopChanged = true;
              return;
            }
            seen[nextId] = true;
          }
          if (nextId !== sid) stopChanged = true;
          stops.push(nextId);
        });
        if (stopChanged) {
          plans.push(cloneWith(p, 'stops', stops));
          plansChanged = true;
        } else {
          plans.push(p);
        }
      });
    }
    if (!visitsChanged && !plansChanged) return { state: state, changed: false };
    var next = {};
    for (var key in state) {
      if (Object.prototype.hasOwnProperty.call(state, key)) next[key] = state[key];
    }
    if (Array.isArray(state.visits)) next.visits = visits;
    if (Array.isArray(state.plans)) next.plans = plans;
    return { state: next, changed: true };
  }

  // ————— 地图 —————
  function mapStatusOf(attraction, visits) {
    if (!attraction || typeof attraction !== 'object') return 'unvisited';
    var u = usageOf(attraction, visits);
    if (u.exhausted) return 'exhausted';
    return u.used > 0 ? 'visited' : 'unvisited';
  }

  function selectMapAttractions(attractions, visits, filters) {
    var list = Array.isArray(attractions) ? attractions : [];
    var f = filters && typeof filters === 'object' ? filters : {};
    var city = typeof f.city === 'string' ? f.city.trim() : f.city;
    var status = f.status === 'unvisited' ? 'unused' : f.status;
    var items = filterAttractions(list, {
      query: f.query,
      city: city,
      grade: f.grade,
      category: f.category,
      benefit: f.benefit,
      status: status,
      bookable: f.bookable,
      month: f.month
    }, visits);
    return { items: items, total: list.length };
  }

  function buildAmapNavUrl(coord, name) {
    if (!coord || typeof coord !== 'object') return '';
    var lng = coord.lng;
    var lat = coord.lat;
    if (typeof lng !== 'number' || typeof lat !== 'number' || !isFinite(lng) || !isFinite(lat)) return '';
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return '';
    var label = String(name == null ? '' : name).trim() || '目的地';
    return 'https://uri.amap.com/navigation?to=' + lng + ',' + lat + ',' + encodeURIComponent(label) +
      '&mode=car&policy=1&src=guanzhong-roam&coordinate=gaode&callnative=1';
  }

  function normalizeMapCredentials(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (typeof raw.key !== 'string' || typeof raw.securityJsCode !== 'string') return null;
    var key = raw.key.trim();
    var securityJsCode = raw.securityJsCode.trim();
    if (!key || !securityJsCode || key.length > 256 || securityJsCode.length > 256) return null;
    return { key: key, securityJsCode: securityJsCode };
  }

  function pickMapCredentials(override, fileConfig) {
    return normalizeMapCredentials(override) || normalizeMapCredentials(fileConfig) || null;
  }

  function validateCoords(coords, attractions) {
    var map = coords && typeof coords === 'object' && !Array.isArray(coords) ? coords : {};
    var list = Array.isArray(attractions) ? attractions : [];
    var expected = {};
    list.forEach(function (a) {
      if (a && a.id != null) expected[String(a.id)] = true;
    });

    var missing = [];
    Object.keys(expected).forEach(function (id) {
      if (!Object.prototype.hasOwnProperty.call(map, id)) missing.push(Number(id));
    });
    missing.sort(function (a, b) { return a - b; });

    var extra = [];
    var invalid = [];
    Object.keys(map).forEach(function (id) {
      if (!expected[id]) extra.push(id);
      var c = map[id];
      var ok = c && typeof c === 'object' && !Array.isArray(c) &&
        typeof c.lng === 'number' && typeof c.lat === 'number' &&
        isFinite(c.lng) && isFinite(c.lat) &&
        c.lng >= -180 && c.lng <= 180 && c.lat >= -90 && c.lat <= 90 &&
        typeof c.name === 'string' && c.name.trim() &&
        (c.precision === 'exact' || c.precision === 'approx');
      if (!ok) invalid.push(id);
    });
    extra.sort();
    invalid.sort();

    return {
      ok: missing.length === 0 && extra.length === 0 && invalid.length === 0,
      missing: missing,
      extra: extra,
      invalid: invalid
    };
  }

  return {
    toDate: toDate,
    isValidISO: isValidISO,
    formatDate: formatDate,
    addDays: addDays,
    todayISO: todayISO,
    diffDays: diffDays,
    weekdayCN: weekdayCN,
    isFreeSpot: isFreeSpot,
    isPaidSpot: isPaidSpot,
    isReferenceSpot: isReferenceSpot,
    expiryDate: expiryDate,
    cardStatus: cardStatus,
    daysRemaining: daysRemaining,
    usageOf: usageOf,
    canLogVisit: canLogVisit,
    getStats: getStats,
    filterAttractions: filterAttractions,
    getPlanSummary: getPlanSummary,
    suggestStops: suggestStops,
    emptyState: emptyState,
    serializeState: serializeState,
    validateImport: validateImport,
    escapeHTML: escapeHTML,
    money: money,
    round2: round2,
    mapStatusOf: mapStatusOf,
    selectMapAttractions: selectMapAttractions,
    buildAmapNavUrl: buildAmapNavUrl,
    normalizeMapCredentials: normalizeMapCredentials,
    pickMapCredentials: pickMapCredentials,
    validateCoords: validateCoords,
    migrateLegacyState: migrateLegacyState,
    remapReferenceIds: remapReferenceIds,
    normalizePlacePoint: normalizePlacePoint,
    wgs84ToGcj02: wgs84ToGcj02,
    sanitizeStoredLocations: sanitizeStoredLocations,
    distanceKm: distanceKm,
    formatDistance: formatDistance,
    DISTANCE_BANDS: DISTANCE_BANDS,
    distanceBand: distanceBand,
    SHAANXI_CITIES: SHAANXI_CITIES,
    regionOf: regionOf,
    gradeKey: gradeKey,
    monthOfISO: monthOfISO,
    monthsLabel: monthsLabel,
    monthStateOf: monthStateOf,
    seasonStateOf: seasonStateOf
  };
});
