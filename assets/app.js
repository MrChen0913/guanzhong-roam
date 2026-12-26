/* 关中漫游册 · 应用层（经典脚本，无构建依赖） */
(function () {
  'use strict';

  var DATA = window.CARD_DATA;
  var Core = window.RoamCore;
  var mainEl = document.getElementById('main');

  if (!DATA || !Core) {
    if (mainEl) {
      mainEl.innerHTML = '<div class="noscript-card"><h1>手帖没能展开</h1><p>核心脚本没有加载成功。请确认 assets/data.js 与 assets/core.js 与 index.html 在同一个文件夹里，然后刷新页面。</p></div>';
    }
    return;
  }

  var META = DATA.meta;
  var ATTRACTIONS = DATA.attractions;
  var FREE_SPOTS = DATA.freeSpots || [];
  var PAID_SPOTS = DATA.paidSpots || [];
  var ALL_SPOTS = ATTRACTIONS.concat(FREE_SPOTS, PAID_SPOTS);
  var CITIES = DATA.cities;
  var ROUTES = DATA.routes;
  var STORAGE_KEY = 'guanzhong-roam-v1';
  var SCHEMA_VERSION = 1;
  var CATEGORIES = ['自然山水', '历史人文', '博物馆', '演艺演出', '亲子乐园', '主题乐园', '冰雪运动', '红色旅游', '休闲度假', '图书馆', '美术馆', '街区', '公园'];
  var GRADES = ['5A', '4A', '3A', '2A', 'A'];
  var ROUTE_NAMES = ['home', 'nearby', 'map', 'benefits', 'trips', 'me'];
  var ROUTE_META = {
    home: { label: '漫游总览', short: '总览', doc: '漫游总览' },
    nearby: { label: '附近好去处', short: '附近', doc: '附近好去处' },
    map: { label: '漫游地图', short: '地图', doc: '漫游地图' },
    benefits: { label: '权益清单', short: '权益', doc: '权益清单' },
    trips: { label: '行程手帖', short: '行程', doc: '行程手帖' },
    me: { label: '我的行囊', short: '行囊', doc: '我的行囊' }
  };
  var STORAGE_WARNING = '浏览器禁用了本地存储，本次记录只在当前页面有效，刷新后会丢失。请关闭无痕模式，或允许本站保存数据后再使用。';
  var MAP_STORAGE_KEY = 'guanzhong-roam-map-v1';
  var FAVORITES_KEY = 'guanzhong-roam-favorites-v1';
  var INSTALL_DISMISS_KEY = 'guanzhong-roam-install-dismissed-v1';
  var COORDS = window.ROAM_COORDS || {};
  var FILE_MAP_CONFIG = window.ROAM_MAP_CONFIG || null;
  var AMAP_LOAD_TIMEOUT = 12000;

  var ATTR_BY_ID = {};
  var ROUTE_BY_ID = {};
  ALL_SPOTS.forEach(function (a) { ATTR_BY_ID[a.id] = a; });
  ROUTES.forEach(function (r) { ROUTE_BY_ID[r.id] = r; });

  var esc = Core.escapeHTML;
  var money = Core.money;
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ————— 收藏「想去」：独立存储键，不改主状态 schemaVersion 1 —————
  var favoriteIds = (function () {
    try {
      var raw = window.localStorage.getItem(FAVORITES_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      var seen = {};
      return arr.map(Number).filter(function (id) {
        if (!ATTR_BY_ID[id] || seen[id]) return false;
        seen[id] = true;
        return true;
      });
    } catch (e) {
      return [];
    }
  })();

  function saveFavorites() {
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(favoriteIds));
    } catch (e) { /* 存储不可用时仅保留内存状态 */ }
  }

  function isFavorite(id) {
    return favoriteIds.indexOf(Number(id)) !== -1;
  }

  function toggleFavorite(id) {
    var n = Number(id);
    if (!ATTR_BY_ID[n]) return false;
    var idx = favoriteIds.indexOf(n);
    if (idx === -1) favoriteIds.push(n);
    else favoriteIds.splice(idx, 1);
    saveFavorites();
    return idx === -1;
  }

  // ————— 全局错误兜底 —————
  function showGlobalError(message) {
    var el = document.getElementById('global-error');
    if (!el) {
      el = document.createElement('div');
      el.id = 'global-error';
      el.className = 'global-error';
      el.setAttribute('role', 'alert');
      el.innerHTML =
        '<span class="global-error-text"></span>' +
        '<button class="btn btn--ghost btn--sm" type="button" data-action="reload-page">刷新页面</button>' +
        '<button class="icon-btn global-error-close" type="button" data-action="dismiss-global-error" aria-label="关闭错误提示" title="关闭">' + icon('close') + '</button>';
      document.body.appendChild(el);
    }
    var textEl = el.querySelector('.global-error-text');
    if (textEl) textEl.textContent = '手帖遇到问题：' + String(message || '请刷新页面重试。');
    el.hidden = false;
  }

  function dismissGlobalError() {
    var el = document.getElementById('global-error');
    if (el) el.hidden = true;
  }

  function registerGlobalErrorHandlers() {
    window.addEventListener('error', function (ev) {
      if (!ev || !ev.message) return;
      showGlobalError(ev.message);
    });
    window.addEventListener('unhandledrejection', function (ev) {
      var reason = ev && ev.reason;
      var msg = reason && (reason.message || String(reason));
      showGlobalError(msg || '异步操作失败，请刷新重试。');
    });
  }

  // ————— PWA 安装引导 —————
  function installDismissed() {
    try { return window.localStorage.getItem(INSTALL_DISMISS_KEY) === '1'; } catch (e) { return false; }
  }

  function syncInstallBanner() {
    var el = document.getElementById('install-banner');
    if (!el) return;
    var show = !!(ui && ui.installPrompt) && !installDismissed();
    el.hidden = !show;
  }

  function handleInstallClick() {
    var promptEvt = ui && ui.installPrompt;
    if (!promptEvt) return;
    try {
      var result = typeof promptEvt.prompt === 'function' ? promptEvt.prompt() : null;
      if (promptEvt.userChoice && typeof promptEvt.userChoice.then === 'function') {
        promptEvt.userChoice.then(function () {
          ui.installPrompt = null;
          syncInstallBanner();
        }, function () {
          ui.installPrompt = null;
          syncInstallBanner();
        });
      } else {
        ui.installPrompt = null;
        syncInstallBanner();
      }
      if (result && typeof result.catch === 'function') result.catch(function () { /* ignore */ });
    } catch (e) {
      ui.installPrompt = null;
      syncInstallBanner();
    }
  }

  function dismissInstallBanner() {
    try { window.localStorage.setItem(INSTALL_DISMISS_KEY, '1'); } catch (e) { /* ignore */ }
    if (ui) ui.installPrompt = null;
    syncInstallBanner();
  }

  // ————— 分享与复制 —————
  function fallbackCopyText(text, okMsg) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand && document.execCommand('copy'); } catch (e1) { ok = false; }
      document.body.removeChild(ta);
      toast(ok ? (okMsg || '已复制') : '复制失败，请手动复制链接', ok ? undefined : 'error');
    } catch (e) {
      toast('复制失败，请手动复制链接', 'error');
    }
  }

  function copyTextToClipboard(text, okMsg) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        navigator.clipboard.writeText(text).then(function () {
          toast(okMsg || '已复制');
        }, function () {
          fallbackCopyText(text, okMsg);
        });
        return;
      } catch (e) { /* fall through */ }
    }
    fallbackCopyText(text, okMsg);
  }

  function attractionShareURL(id) {
    var base = String(location.href || '').split('#')[0];
    return base + '#/benefits?open=' + encodeURIComponent(String(id));
  }

  function shareAttraction(id) {
    var a = ATTR_BY_ID[Number(id)];
    if (!a) return;
    var url = attractionShareURL(a.id);
    var title = a.name + ' · 关中漫游册';
    var text = a.name + '（' + a.city + ' · ' + a.area + '）' + (a.blurb ? ' — ' + a.blurb : '');
    if (navigator.share && typeof navigator.share === 'function') {
      try {
        navigator.share({ title: title, text: text, url: url }).catch(function () { /* 用户取消或失败不打扰 */ });
        return;
      } catch (e) { /* fall through */ }
    }
    copyTextToClipboard(url, '链接已复制，发给朋友一起翻开');
  }

  function sharePlan(planId) {
    var plan = findPlan(String(planId));
    if (!plan) return;
    var stops = (plan.stops || []).map(function (id) {
      var a = ATTR_BY_ID[id];
      return a ? (a.shortName || a.name) : '';
    }).filter(Boolean).join(' → ');
    var title = plan.title + ' · ' + plan.date;
    var text = '【关中漫游册行程】' + plan.title + '\n日期：' + plan.date + ' ' + Core.weekdayCN(plan.date) +
      (stops ? '\n站点：' + stops : '') + (plan.note ? '\n备注：' + plan.note : '') +
      '\n来自：' + String(location.href || '').split('#')[0];
    if (navigator.share && typeof navigator.share === 'function') {
      try {
        navigator.share({ title: title, text: text }).catch(function () { /* ignore */ });
        return;
      } catch (e) { /* fall through */ }
    }
    copyTextToClipboard(text, '行程文字已复制');
  }

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function icon(name, cls) {
    return '<svg class="' + (cls || '') + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"></use></svg>';
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function genId(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function defaultFilters() {
    return { query: '', city: '全部', grade: '全部', category: '全部', benefit: 'all', status: 'all', bookable: 'all', month: 'all' };
  }

  var FILTER_FIELDS = [
    { key: 'city', label: '城市', def: '全部' },
    { key: 'grade', label: '等级', def: '全部' },
    { key: 'category', label: '类别', def: '全部' },
    { key: 'benefit', label: '权益类型', def: 'all' },
    { key: 'status', label: '使用状态', def: 'all' },
    { key: 'bookable', label: '预约要求', def: 'all' },
    { key: 'month', label: '适宜月份', def: 'all' }
  ];

  function activeFilterEntries() {
    var out = [];
    FILTER_FIELDS.forEach(function (field) {
      var value = ui.filters[field.key];
      if (value === field.def) return;
      var text = value;
      if (field.key === 'grade') text = gradeFilterLabel(value);
      else if (field.key === 'benefit') {
        text = value === 'free' ? '免费权益' : (value === 'discount' ? '补贴票（卡内补差）' : (value === 'freeOpen' ? '免费开放地点' : (value === 'paid' ? '付费参考地点' : value)));
      } else if (field.key === 'status') {
        text = value === 'unused' ? '未使用' : (value === 'available' ? '仍可用' : (value === 'exhausted' ? '次数已用完' : (value === 'visited' ? '已打卡' : value)));
      } else if (field.key === 'bookable') {
        text = value === 'sameDay' ? '当日可约' : (value === 'advance' ? '需提前预约' : value);
      } else if (field.key === 'month') {
        text = value + ' 月';
      }
      out.push({ key: field.key, label: field.label, value: value, text: text });
    });
    return out;
  }

  function filterOptionHTML(value, label, current) {
    return '<option value="' + esc(value) + '"' + (current === value ? ' selected' : '') + '>' + esc(label) + '</option>';
  }

  function gradeFilterLabel(g) {
    if (!g || g === '—') return '无等级';
    return g === 'A' ? 'A 级景区' : g + ' 级景区';
  }

  function gradeDetailLabel(g) {
    if (!g || g === '—') return '无等级';
    return g === 'A' ? 'A 级' : g + ' 级';
  }

  function gradeOptionsHTML(current) {
    var html = filterOptionHTML('全部', '全部等级', current);
    GRADES.forEach(function (g) {
      html += filterOptionHTML(g, gradeFilterLabel(g), current);
    });
    html += filterOptionHTML('—', '无等级', current);
    return html;
  }

  function categoryOptionsHTML(current) {
    var html = filterOptionHTML('全部', '全部类别', current);
    CATEGORIES.forEach(function (c) {
      html += filterOptionHTML(c, c, current);
    });
    return html;
  }

  function benefitOptionsHTML(current) {
    return filterOptionHTML('all', '全部权益', current) +
      filterOptionHTML('free', '免费权益', current) +
      filterOptionHTML('discount', '补贴票（卡内补差）', current) +
      filterOptionHTML('freeOpen', '免费开放地点', current) +
      filterOptionHTML('paid', '付费参考地点', current);
  }

  function isFreeOpen(a) {
    return Core.isFreeSpot(a);
  }

  function isPaidOpen(a) {
    return Core.isPaidSpot(a);
  }

  function isReferenceOpen(a) {
    return isFreeOpen(a) || isPaidOpen(a);
  }

  function spotTypeOf(a) {
    if (isFreeOpen(a)) return 'freeOpen';
    if (isPaidOpen(a)) return 'paid';
    return a.cardPrice > 0 ? 'discount' : 'free';
  }

  function statusOptionsHTML(current) {
    return filterOptionHTML('all', '全部状态', current) +
      filterOptionHTML('unused', '未使用', current) +
      filterOptionHTML('available', '仍可用', current) +
      filterOptionHTML('exhausted', '次数已用完', current) +
      filterOptionHTML('visited', '已打卡', current);
  }

  function bookableOptionsHTML(current) {
    return filterOptionHTML('all', '全部预约', current) +
      filterOptionHTML('sameDay', '当日可约', current) +
      filterOptionHTML('advance', '需提前预约', current);
  }

  function monthOptionsHTML(current) {
    var html = filterOptionHTML('all', '全部月份', current);
    for (var m = 1; m <= 12; m += 1) {
      html += filterOptionHTML(String(m), m + ' 月', current);
    }
    return html;
  }

  function signedMoney(n) {
    var v = Core.round2(Number(n) || 0);
    if (v > 0) return '+¥' + money(v);
    if (v < 0) return '−¥' + money(Math.abs(v));
    return '¥0';
  }

  function dateParts(iso) {
    var d = Core.toDate(iso);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      weekday: Core.weekdayCN(iso)
    };
  }

  function monthDayCN(iso) {
    var p = dateParts(iso);
    return p.month + '月' + p.day + '日';
  }

  function nextSaturday(today) {
    var dow = Core.toDate(today).getUTCDay();
    var add = (6 - dow + 7) % 7;
    if (add === 0) add = 7;
    return Core.addDays(today, add);
  }

  // ————————————————————— 状态与本地存储 —————————————————————

  var storageOk = true;
  var memRaw = null;
  var state;
  var initNotice = '';

  // 版本号与状态同一次写入 localStorage，避免“状态写回失败 / 标记已写”或“状态已写 / 标记失败”造成跳过迁移或二次平移。
  function stateForStorage(st) {
    var out = {};
    for (var k in st) {
      if (Object.prototype.hasOwnProperty.call(st, k)) out[k] = st[k];
    }
    out.catalogVersion = META.catalogVersion;
    return JSON.stringify(out);
  }

  function migrationNotice(mig, prefix) {
    if (!mig || (!mig.changed && !mig.droppedVisits && !mig.droppedPlans)) return '';
    var text = (prefix || '') + '已按 ' + META.catalogVersion + ' 新目录迁移旧记录';
    var drops = [];
    if (mig.droppedVisits) drops.push(mig.droppedVisits + ' 条入园记录');
    if (mig.droppedPlans) drops.push(mig.droppedPlans + ' 条行程');
    if (drops.length) text += '；平利桃花溪已不在新签约名单，移除 ' + drops.join('、');
    return text + '。';
  }

  function loadInitialState() {
    var raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      storageOk = false;
      raw = memRaw;
    }
    if (raw == null) {
      state = Core.emptyState(META.cardPrice);
      state.referenceVersion = META.referenceVersion;
      if (!storageOk) initNotice = STORAGE_WARNING;
      return;
    }
    var mig = null;
    var droppedLocations = false;
    var remappedRefs = false;
    var refStamped = false;
    var refMap = DATA.referenceIdMap || null;
    try {
      var parsed = JSON.parse(raw);
      var isLegacy = !parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.catalogVersion !== META.catalogVersion;
      if (isLegacy) {
        mig = Core.migrateLegacyState(parsed, DATA.legacyIdMap || null);
        parsed = mig.state;
      }
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        // 本轮之前保存的状态没有 referenceVersion：按新目录映射一次性迁移并落版本号；
        // 已落版本的状态不得再次改号（旧 id 与新 id 数值重叠，如旧 211 茯茶镇 vs 新 211 回民街）。
        if (parsed.referenceVersion !== META.referenceVersion) {
          var remap = Core.remapReferenceIds(parsed, refMap);
          parsed = remap.state;
          remappedRefs = remap.changed;
          parsed.referenceVersion = META.referenceVersion;
          refStamped = true;
        }
        var sanitized = Core.sanitizeStoredLocations(parsed);
        parsed = sanitized.state;
        droppedLocations = sanitized.dropped;
      }
      var res = Core.validateImport(JSON.stringify({ schemaVersion: SCHEMA_VERSION, state: parsed }), ALL_SPOTS);
      if (res.ok) {
        state = res.state;
        state.referenceVersion = META.referenceVersion;
        if ((isLegacy || droppedLocations || remappedRefs || refStamped) && storageOk) {
          // 只有写回成功才落盘版本；失败时 storageOk 置 false，旧原始数据保持不变，下次启动重新迁移一次。
          writeStorage(stateForStorage(state));
        }
        initNotice = migrationNotice(mig, '') +
          (remappedRefs ? (refMap ? '旧参考地点编号已按新目录迁移。' : '旧免费开放地点编号 101–112 已迁移为 201–212。') : '') +
          (droppedLocations ? '本机保存的位置信息无效，已忽略位置；其余记录保持不变。' : '');
      } else {
        state = Core.emptyState(META.cardPrice);
        state.referenceVersion = META.referenceVersion;
        initNotice = '读取本地记录时遇到问题（' + res.error + '），当前已回到初始状态；下一次保存会覆盖旧数据。';
      }
    } catch (e2) {
      state = Core.emptyState(META.cardPrice);
      state.referenceVersion = META.referenceVersion;
      initNotice = '本地记录不是有效的 JSON，当前已回到初始状态；下一次保存会覆盖旧数据。';
    }
    if (!storageOk) initNotice = STORAGE_WARNING;
  }

  function writeStorage(raw) {
    if (storageOk) {
      try {
        window.localStorage.setItem(STORAGE_KEY, raw);
        return true;
      } catch (e) {
        storageOk = false;
      }
    }
    memRaw = raw;
    return false;
  }

  function saveState() {
    var ok = writeStorage(stateForStorage(state));
    if (!ok) {
      renderBanner();
      return false;
    }
    if (ui.storageNotice && storageOk) {
      ui.storageNotice = '';
    }
    renderBanner();
    return true;
  }

  var ui = {
    sheet: null,
    planDraft: null,
    routeDraft: null,
    filters: defaultFilters(),
    highlightPlan: null,
    storageNotice: initNotice,
    importMessage: null,
    lastFocused: null,
    currentRoute: 'home',
    pendingRouteOpts: null,
    pendingMapAttractionId: null,
    pendingHomeMenu: false,
    benefitView: 'list',
    benefitFiltersOpen: false,
    ledgerSort: { key: 'default', dir: 'asc' },
    matrixShowWide: false,
    mapFocusInitialized: false,
    swipeGuardUntil: 0,
    nearby: { locating: false, point: null, origin: '', notice: '', tried: false },
    timelineQuery: '',
    timelineType: 'all',
    wantedOnly: false,
    installPrompt: null,
    mapView: { mode: 'benefits', city: '全部', grade: '全部', category: '全部', benefit: 'all', status: 'all', bookable: 'all', month: 'all', query: '', planId: null, selectedId: null, activePinId: null, pickMode: null, locating: false, homeMenuOpen: false, legendOpen: false, filtersOpen: false, justVisitedId: null, focus: false }
  };
  var routeEnterTimer = null;
  var editorDragSession = null;

  // ————————————————————— 查询辅助 —————————————————————

  function getCardInfo(today) {
    today = today || Core.todayISO();
    var act = state.activationDate;
    if (act && !Core.isValidISO(act)) act = null;
    var status = Core.cardStatus(act, today);
    var exp = act ? Core.expiryDate(act) : null;
    var remaining = Core.daysRemaining(act, today);
    var label = '未激活';
    var line = '未设置激活日，去「我的行囊」填上后开始计算 365 天有效期';
    var shortLine = '激活后 365 天';
    if (act && status === 'unactivated') {
      var wait = Core.diffDays(today, act);
      label = '待激活';
      line = '将于 ' + act + ' 激活（还有 ' + wait + ' 天）';
      shortLine = '待激活';
    } else if (status === 'active') {
      label = '生效中';
      line = '生效中 · 至 ' + exp + ' · 剩余 ' + remaining + ' 天';
      shortLine = '剩余 ' + remaining + ' 天';
    } else if (status === 'expired') {
      label = '已到期';
      line = '已到期 · 到期日为 ' + exp;
      shortLine = '已到期';
    }
    return {
      status: status,
      label: label,
      line: line,
      shortLine: shortLine,
      activationDate: act,
      expiryDate: exp,
      remaining: remaining
    };
  }

  function findPlan(planId) {
    for (var i = 0; i < state.plans.length; i += 1) {
      if (state.plans[i].id === planId) return state.plans[i];
    }
    return null;
  }

  function findVisit(visitId) {
    for (var i = 0; i < state.visits.length; i += 1) {
      if (state.visits[i].id === visitId) return state.visits[i];
    }
    return null;
  }

  function summarizePlans() {
    var today = Core.todayISO();
    var entries = [];
    state.plans.forEach(function (plan) {
      try {
        entries.push({ plan: plan, summary: Core.getPlanSummary(plan, ALL_SPOTS, today, state) });
      } catch (e) {
        // 损坏的行程（正常不会出现）直接跳过，不影响其余手帖
      }
    });
    var future = entries.filter(function (e) { return !e.summary.isPast; }).sort(function (a, b) {
      return a.plan.date.localeCompare(b.plan.date) ||
        String(a.plan.createdAt || '').localeCompare(String(b.plan.createdAt || '')) ||
        String(a.plan.id).localeCompare(String(b.plan.id));
    });
    var past = entries.filter(function (e) { return e.summary.isPast; }).sort(function (a, b) {
      return b.plan.date.localeCompare(a.plan.date) ||
        String(b.plan.createdAt || '').localeCompare(String(a.plan.createdAt || ''));
    });
    return { future: future, past: past, all: future.concat(past) };
  }

  function sortedVisits() {
    return state.visits.slice().sort(function (a, b) {
      return b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id));
    });
  }

  function visitsFor(attractionId) {
    return state.visits.filter(function (v) { return v.attractionId === attractionId; }).sort(function (a, b) {
      return b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id));
    });
  }

  function limitShort(attraction) {
    if (isReferenceOpen(attraction)) return '不限';
    return attraction.cardPrice > 0 ? '补贴票 · 限 ' + attraction.limit + ' 次' : '限 ' + attraction.limit + ' 次';
  }

  function benefitLabel(attraction) {
    if (isFreeOpen(attraction)) return '免费开放';
    if (isPaidOpen(attraction)) return '付费参考';
    return attraction.cardPrice === 0 ? '免费' : '卡内 ¥' + money(attraction.cardPrice);
  }

  function dotsHTML(attraction, usage, large) {
    var html = '<span class="quota-dots' + (large ? ' quota-dots--lg' : '') + '" aria-hidden="true">';
    var used = Math.min(usage.used, attraction.limit);
    for (var i = 0; i < attraction.limit; i += 1) {
      html += '<i class="' + (i < used ? 'dot-used' : 'dot-left') + '"></i>';
    }
    return html + '</span>';
  }

  function usageInlineHTML(attraction, usage) {
    var text;
    var cls = '';
    if (usage.exhausted) {
      text = '已用完';
      cls = ' is-exhausted';
    } else if (usage.used === 0) {
      text = '未用';
      cls = ' is-unused';
    } else {
      text = '剩 ' + usage.remaining + ' / ' + usage.limit;
    }
    return dotsHTML(attraction, usage, false) + '<span class="usage-text' + cls + '">' + text + '</span>';
  }

  function countdownText(summary) {
    if (summary.isPast) return '已结束';
    if (summary.daysUntil === 0) return '今天出发';
    if (summary.daysUntil === 1) return '明天出发';
    return '还有 ' + summary.daysUntil + ' 天';
  }

  function reservationBadge(item) {
    var r = item.reservation;
    if (r.status === 'none') {
      return { cls: 'none', label: '已结束', detail: '行程日期已过' };
    }
    if (r.status === 'late') {
      return { cls: 'late', label: '已来不及', detail: r.text };
    }
    if (r.text === '今天最晚预约') {
      return { cls: 'urgent', label: '今天必须约', detail: '今天是预约截止日' };
    }
    if (r.text === '可约当天') {
      return { cls: 'ok', label: '来得及', detail: '当天可约' };
    }
    return { cls: 'ok', label: '来得及', detail: r.text };
  }

  function routeStats(route) {
    var ids = [];
    route.days.forEach(function (d) { ids = ids.concat(d.itemIds); });
    var gate = 0;
    var card = 0;
    var exhausted = 0;
    ids.forEach(function (id) {
      var a = ATTR_BY_ID[id];
      if (!a) return;
      gate += a.gatePrice;
      card += a.cardPrice;
      if (Core.usageOf(a, state.visits).exhausted) exhausted += 1;
    });
    return { ids: ids, gate: Core.round2(gate), card: Core.round2(card), save: Core.round2(gate - card), exhausted: exhausted };
  }

  // ————————————————————— 导航与页面级重绘 —————————————————————

  function routeFromHash() {
    var name = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
    return ROUTE_NAMES.indexOf(name) !== -1 ? name : 'home';
  }

  function hashQuery() {
    var raw = String(location.hash || '');
    var qi = raw.indexOf('?');
    if (qi === -1) return {};
    var out = {};
    raw.slice(qi + 1).split('&').forEach(function (pair) {
      if (!pair) return;
      var eq = pair.indexOf('=');
      var key = eq === -1 ? pair : pair.slice(0, eq);
      var val = eq === -1 ? '' : pair.slice(eq + 1);
      try { out[decodeURIComponent(key)] = decodeURIComponent(val); } catch (e) { out[key] = val; }
    });
    return out;
  }

  // 深链：#/benefits?open=5 直接打开对应景点详情
  function handleHashQuery() {
    var q = hashQuery();
    if (!q.open) return;
    var id = Number(q.open);
    if (!isFinite(id) || !ATTR_BY_ID[id]) return;
    openAttraction(id);
  }

  function updateNav() {
    $all('.nav-item[data-nav], .tab-item[data-nav]').forEach(function (btn) {
      var active = btn.getAttribute('data-nav') === ui.currentRoute;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    var label = $('#mobile-page-label');
    if (label) label.textContent = ROUTE_META[ui.currentRoute].short;
  }

  function scrollToTop() {
    var root = document.documentElement;
    try {
      // behavior:'instant' 显式绕过 CSS scroll-behavior:smooth（现代浏览器支持；旧浏览器忽略或抛错后走下方回退）
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    } catch (e) {
      // 旧浏览器不支持滚动选项对象，使用下方回退
    }
    var y = window.pageYOffset || (root ? root.scrollTop : 0) || (document.body ? document.body.scrollTop : 0) || 0;
    if (!root || y <= 0) return;
    var prev = root.style.scrollBehavior;
    try {
      root.style.scrollBehavior = 'auto';
      // 先强制一次样式/布局计算，确保 auto 在下一次滚动调用前生效
      void root.offsetHeight;
      window.scrollTo(0, 0);
      // 在 auto 仍生效时再强制布局，确保滚动立即落位后再恢复内联样式
      void root.scrollTop;
      void root.offsetHeight;
    } catch (e) {
      // 忽略旧浏览器滚动异常
    } finally {
      root.style.scrollBehavior = prev;
    }
  }

  function applyRoute(name, opts) {
    if (ROUTE_NAMES.indexOf(name) === -1) name = 'home';
    var prevRoute = ui.currentRoute;
    if (prevRoute === 'map' && name !== 'map') teardownMapPage();
    if (prevRoute === 'benefits' && name !== 'benefits') {
      ui.benefitFiltersOpen = false;
      ui.ledgerSort = { key: 'default', dir: 'asc' };
      ui.matrixShowWide = false;
    }
    if (prevRoute === 'nearby' && name !== 'nearby') {
      ui.nearby.locating = false;
    }
    ui.currentRoute = name;
    document.body.classList.toggle('is-map-route', name === 'map');
    opts = opts || {};
    if (opts.city || opts.month) {
      ui.filters = defaultFilters();
      ui.wantedOnly = false;
      ui.ledgerSort = { key: 'default', dir: 'asc' };
      if (opts.city) ui.filters.city = opts.city;
      if (opts.month) ui.filters.month = String(opts.month);
    }
    if (opts.planId) ui.highlightPlan = opts.planId;
    updateNav();
    render();
    // B1：页面切换 200ms 淡入；减少动态效果时跳过。
    if (mainEl) {
      if (routeEnterTimer) {
        window.clearTimeout(routeEnterTimer);
        routeEnterTimer = null;
      }
      mainEl.classList.remove('is-route-enter');
      if (!reducedMotion && prevRoute !== name) {
        void mainEl.offsetWidth;
        mainEl.classList.add('is-route-enter');
        routeEnterTimer = window.setTimeout(function () {
          mainEl.classList.remove('is-route-enter');
          routeEnterTimer = null;
        }, 260);
      }
    }
    if (name !== 'map') scrollToTop();
    document.title = ROUTE_META[name].doc + ' · 关中漫游册';
    if (name === 'nearby') enterNearby();
    if (opts.focus === 'activation') {
      window.setTimeout(function () {
        var target = $('#settings-activation');
        if (target) {
          target.focus();
          if (target.scrollIntoView) target.scrollIntoView({ block: 'center' });
        }
      }, 50);
    } else if (opts.focus === 'map-settings') {
      window.setTimeout(function () {
        var target = $('#map-key');
        if (target) {
          try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
          if (target.scrollIntoView) {
            try { target.scrollIntoView({ block: 'center' }); } catch (e2) { /* ignore */ }
          }
        }
      }, 50);
    } else if (opts.focus === 'search') {
      window.setTimeout(function () {
        var target = $('#benefit-search');
        if (target) target.focus();
      }, 50);
    }
    if (ui.highlightPlan) {
      window.setTimeout(scrollToHighlightedPlan, 70);
    }
  }

  function navigate(name, opts) {
    if (ROUTE_NAMES.indexOf(name) === -1) name = 'home';
    if (opts) ui.pendingRouteOpts = opts;
    var target = '#/' + name;
    if (location.hash === target) {
      var pending = ui.pendingRouteOpts;
      ui.pendingRouteOpts = null;
      applyRoute(name, pending);
    } else {
      location.hash = target;
    }
  }

  function render() {
    if (!mainEl) return;
    if (ui.currentRoute === 'home') mainEl.innerHTML = renderHome();
    else if (ui.currentRoute === 'map') {
      if (!mapCtl.mounted) {
        mainEl.innerHTML = renderMapPage();
        mapCtl.mounted = true;
        initMapPage();
      } else {
        syncMapPage({ fit: false });
      }
    }
    else if (ui.currentRoute === 'benefits') {
      mainEl.innerHTML = renderBenefits();
      syncBenefitSortUI();
    }
    else if (ui.currentRoute === 'nearby') mainEl.innerHTML = renderNearby();
    else if (ui.currentRoute === 'trips') mainEl.innerHTML = renderTrips();
    else mainEl.innerHTML = renderMe();
    updateChrome();
  }

  function refreshAll() {
    render();
  }

  function updateChrome() {
    var stats = Core.getStats(ATTRACTIONS, state.visits, state.cardPrice);
    var info = getCardInfo();
    var pass = $('#spine-status');
    if (pass) {
      var headline = stats.totalVisits === 0 ? '尚未启程' : '已省 ¥' + money(stats.totalSaved);
      pass.innerHTML =
        '<div class="spine-pass-row"><span>' + esc(headline) + '</span><strong>' + stats.recoveryPct + '%</strong></div>' +
        '<div class="spine-pass-bar"><i style="width:' + Math.min(100, stats.recoveryPct) + '%"></i></div>' +
        '<p>' + esc(info.label) + (info.remaining != null ? ' · 剩 ' + info.remaining + ' 天' : '') + '</p>';
    }
    updateNav();
    renderBanner();
  }

  function renderBanner() {
    var el = $('#app-banner');
    if (!el) return;
    var msg = '';
    if (!storageOk) msg = STORAGE_WARNING;
    else if (ui.storageNotice) msg = ui.storageNotice;
    if (msg) {
      el.textContent = msg;
      el.hidden = false;
    } else {
      el.textContent = '';
      el.hidden = true;
    }
  }

  // ————————————————————— 总览页 —————————————————————————

  function heroArtHTML() {
    return (
      '<svg class="hero-art" viewBox="0 0 700 430" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">' +
        '<defs>' +
          '<linearGradient id="hero-sun" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#F1D28A"/><stop offset="1" stop-color="#C68B2C"/>' +
          '</linearGradient>' +
          '<linearGradient id="hero-mist" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0" stop-color="#F4ECDC" stop-opacity="0"/>' +
            '<stop offset="0.5" stop-color="#F4ECDC" stop-opacity="0.18"/>' +
            '<stop offset="1" stop-color="#F4ECDC" stop-opacity="0"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<circle cx="512" cy="124" r="82" fill="none" stroke="#D8A33E" stroke-opacity="0.28" stroke-width="1"/>' +
        '<circle cx="512" cy="124" r="62" fill="url(#hero-sun)" opacity="0.94"/>' +
        '<g class="hero-birds" fill="none" stroke="#EBC97F" stroke-width="2" stroke-linecap="round" opacity="0.78">' +
          '<path d="M332 108c6-7 11-7 17 0 6-7 11-7 17 0"/>' +
          '<path d="M382 86c4-5 8-5 12 0 4-5 8-5 12 0"/>' +
          '<path d="M298 142c3-4 6-4 9 0 3-4 6-4 9 0"/>' +
        '</g>' +
        '<path d="M0 330 84 262l58 26 80-82 66 52 66-36 62 58 92-54 76 46 116-44v232H0Z" fill="#1C4A41" opacity="0.72"/>' +
        '<path d="M0 363l72-48 68 20 72-62 72 52 66-32 84 52 74-34 86 42 106-42v111H0Z" fill="#123A33"/>' +
        '<path d="M84 262l58 26 32-32M342 222l62 58 56-32M540 270l76 46" fill="none" stroke="#D8A33E" stroke-opacity="0.36" stroke-width="1.5" stroke-linecap="round"/>' +
        '<rect x="0" y="296" width="700" height="26" fill="url(#hero-mist)"/>' +
        '<g class="hero-pavilion" fill="none" stroke="#EBC97F" stroke-linejoin="round" stroke-linecap="round">' +
          '<path d="M520 318h112M534 318v40M618 318v40M528 358h96" stroke-width="2" opacity="0.9"/>' +
          '<path d="M548 318v-24M604 318v-24M540 294h72" stroke-width="1.8" opacity="0.85"/>' +
          '<path d="M510 272c20 8 34 14 48 22h72c14-8 28-14 48-22-20 2-38-6-52-18h-64c-14 12-32 20-52 18Z" fill="#0D2A24" stroke-width="2.2"/>' +
          '<path d="M558 250c2-8 8-12 16-16h10c8 4 14 8 16 16" stroke-width="2"/>' +
          '<path d="M584 232v-12M578 226h12" stroke-width="1.8"/>' +
          '<path d="M544 294v24M608 294v24M556 294v24M596 294v24" stroke-width="1.4" opacity="0.7"/>' +
        '</g>' +
        '<path d="M0 397l78-32 88 18 80-42 84 38 82-18 86 34 96-24 106 32v37H0Z" fill="#0A2520"/>' +
        '<path d="M0 430h700" stroke="#D8A33E" stroke-opacity="0.35" stroke-width="1"/>' +
      '</svg>'
    );
  }

  function inviteArtHTML() {
    return (
      '<svg class="invite-art" viewBox="0 0 360 62" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
        '<path d="M0 56 48 34l34 12 48-26 44 22 42-16 48 26 46-18 50 22v6H0Z" fill="currentColor" opacity="0.2"/>' +
        '<path d="M0 56 48 34l34 12 48-26 44 22 42-16 48 26 46-18 50 22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="276" cy="16" r="9" fill="#D8A33E" opacity="0.8"/>' +
      '</svg>'
    );
  }

  function ticketHTML(stats, info) {
    var pct = stats.recoveryPct;
    var ringPct = Math.min(100, pct);
    var circumference = 351.86;
    var offset = circumference * (1 - ringPct / 100);
    var recovered = stats.totalSaved >= state.cardPrice && stats.totalSaved > 0;
    var remainingToBreakEven = Math.max(0, Core.round2(state.cardPrice - stats.totalSaved));
    var title = state.nickname ? esc(state.nickname) + '的漫游手帖' : '持卡人的漫游手帖';
    var no = 'NO. ' + esc(META.edition) + ' · ' + ('000' + stats.totalVisits).slice(-3);

    var expiryMain = '待激活';
    var expirySmall = '激活后 365 天有效';
    if (info.activationDate) {
      expiryMain = monthDayCN(info.expiryDate) + ' 到期';
      if (info.status === 'active') expirySmall = info.expiryDate + ' · 剩 ' + info.remaining + ' 天';
      else if (info.status === 'expired') expirySmall = info.expiryDate + ' · 已到期';
      else expirySmall = info.activationDate + ' 激活';
    }

    var netCls = stats.netGain > 0 ? ' is-positive' : (stats.netGain < 0 ? ' is-negative' : '');
    var stubLine = stats.totalVisits === 0
      ? '还没有入园记录'
      : (recovered ? '已回本，继续漫游' : '再省 ¥' + money(remainingToBreakEven) + ' 回本');
    var stubSub = '累计省 ¥' + money(stats.totalSaved) + ' / 卡价 ¥' + money(state.cardPrice);

    return (
      '<section class="ticket" aria-label="通关文牒 · 回本票根">' +
        '<div class="ticket-main">' +
          '<div class="ticket-head">' +
            '<div>' +
              '<div class="ticket-kicker">通关文牒 · 回本票根</div>' +
              '<h2 class="ticket-title">' + title + '</h2>' +
            '</div>' +
            '<span class="ticket-no" aria-hidden="true">' + no + '</span>' +
          '</div>' +
          '<div class="ticket-stats">' +
            '<div class="ticket-stat"><span>累计省下</span><strong>¥' + money(stats.totalSaved) + '</strong><small>门市 ¥' + money(stats.totalGate) + ' · 卡内 ¥' + money(stats.totalCardPaid) + '</small></div>' +
            '<div class="ticket-stat"><span>净收益</span><strong class="' + netCls.trim() + '">' + signedMoney(stats.netGain) + '</strong><small>已扣卡价 ¥' + money(state.cardPrice) + '</small></div>' +
            '<div class="ticket-stat"><span>已打卡</span><strong>' + stats.totalVisits + '<em> 次</em></strong><small>走过 ' + stats.visitedUnique + ' 处 · 补贴票 ' + stats.paidVisits + ' 次</small></div>' +
            '<div class="ticket-stat"><span>有效期</span><strong class="ticket-stat-date">' + esc(expiryMain) + '</strong><small>' + esc(expirySmall) + '</small></div>' +
          '</div>' +
          '<div class="ticket-foot">' +
            '<div class="ticket-status">' +
              '<i class="status-dot status-dot--' + info.status + '"></i>' +
              '<span>' + esc(info.line) + '</span>' +
              '<button class="link-btn" type="button" data-action="go-settings">' + (info.activationDate ? '修改' : '设置激活日') + '</button>' +
            '</div>' +
            '<div class="ticket-barcode" aria-hidden="true"></div>' +
          '</div>' +
        '</div>' +
        '<div class="ticket-stub">' +
          '<div class="ring-wrap" role="img" aria-label="回本进度 ' + pct + '%">' +
            '<svg viewBox="0 0 140 140" aria-hidden="true" focusable="false">' +
              '<circle class="ring-track" cx="70" cy="70" r="56"></circle>' +
              '<circle class="ring-fill" cx="70" cy="70" r="56" stroke-dasharray="' + circumference.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '"></circle>' +
            '</svg>' +
            '<div class="ring-center"><strong>' + pct + '%</strong><span>回本进度</span></div>' +
          '</div>' +
          '<div class="stub-line">' + esc(stubLine) + '</div>' +
          '<div class="stub-sub">' + esc(stubSub) + '</div>' +
        '</div>' +
        (recovered ? '<div class="ticket-stamp" aria-hidden="true">已回本</div>' : '') +
      '</section>'
    );
  }

  function homeRecommendSpot() {
    var picks = monthPickList(12).filter(function (a) { return !isReferenceOpen(a); });
    if (!picks.length) picks = monthPickList(12);
    if (!picks.length) return null;
    var home = Core.normalizePlacePoint(state.home);
    if (home) {
      picks = picks.slice().sort(function (a, b) {
        var da = pinDistanceKm(a);
        var db = pinDistanceKm(b);
        var va = da != null;
        var vb = db != null;
        if (va !== vb) return va ? -1 : 1;
        if (va && vb && da !== db) return da - db;
        return a.id - b.id;
      });
    }
    var a = picks[0];
    var c = COORDS[String(a.id)];
    var dist = home && c ? Core.distanceKm(home, { lng: c.lng, lat: c.lat }) : null;
    return { a: a, km: dist };
  }

  function onboardingHTML() {
    var hasDate = !!state.activationDate;
    var hasHome = !!Core.normalizePlacePoint(state.home);
    var steps = [
      { n: 1, done: hasDate, title: '填上激活日与卡价', text: '有效期从激活日算 365 天，回本进度也靠它。', action: 'go-settings', btn: '去填设置' },
      { n: 2, done: hasHome, title: '在地图上设家', text: '设家后，地图默认先看本月近处，权益清单也会按距家排序。', action: 'go-set-home', btn: '去设家' },
      { n: 3, done: false, title: '看看本月可去', text: '先翻本月适宜的免费权益，挑一个周末出发。', action: 'go-month-benefits', btn: '看本月可去' }
    ];
    return (
      '<section class="onboarding folio" aria-labelledby="onboarding-title">' +
        '<div class="section-head">' +
          '<div><h2 class="section-title" id="onboarding-title">第一次翻开这本手帖</h2><p class="section-sub">三步把卡片变成顺手的出行手帖；每一步都能随时跳过。</p></div>' +
          '<span class="section-note">新手引导</span>' +
        '</div>' +
        '<div class="guide-grid">' +
          steps.map(function (s) {
            return (
              '<article class="guide-card' + (s.done ? ' is-done' : '') + '">' +
                '<span class="guide-step" aria-hidden="true">' + (s.done ? '✓' : s.n) + '</span>' +
                '<div class="guide-copy"><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p></div>' +
                '<button class="btn ' + (s.done ? 'btn--ghost' : 'btn--primary') + '" type="button" data-action="' + s.action + '">' + esc(s.done ? '已设置 · 修改' : s.btn) + '</button>' +
              '</article>'
            );
          }).join('') +
        '</div>' +
        '<div class="onboarding-foot">' +
          '<span class="section-sub">不用等三步填完，已经去过的地方现在就能记一笔。</span>' +
          '<button class="btn btn--primary" type="button" data-action="open-quick-log">' + icon('stamp') + '记下今天这一笔</button>' +
        '</div>' +
      '</section>'
    );
  }

  function nextPlanHTML(entries) {
    if (!entries.future.length) {
      var rec = homeRecommendSpot();
      var recHTML = rec
        ? '<p class="invite-rec">本月推荐先去：<button class="link-btn" type="button" data-action="open-attraction" data-id="' + rec.a.id + '">' + esc(rec.a.shortName || rec.a.name) + '</button>' + (rec.km != null ? ' · 距家约 ' + esc(Core.formatDistance(rec.km, false)) : '') + '</p>'
        : '';
      return (
        '<div class="invite-box">' +
          inviteArtHTML() +
          '<h3>下一程，还没落笔</h3>' +
          '<p>从 8 条灵感路线里挑一条，或者按城市与偏好自己选三处。把日期写进手帖，预约截止日会倒着提醒你。</p>' +
          recHTML +
          '<button class="btn btn--primary" type="button" data-action="new-plan">' + icon('plus') + '新建行程</button>' +
        '</div>'
      );
    }
    var entry = entries.future[0];
    var plan = entry.plan;
    var summary = entry.summary;
    var parts = dateParts(plan.date);
    var cities = [];
    summary.items.forEach(function (it) {
      if (cities.indexOf(it.attraction.city) === -1) cities.push(it.attraction.city);
    });
    var names = summary.items.map(function (it) { return it.attraction.shortName || it.attraction.name; }).join(' → ');
    var warns = [];
    if (summary.items.some(function (it) { return it.reservation.status === 'late'; })) warns.push('有景点已过预约截止日');
    if (summary.items.some(function (it) { return it.quotaWarning; })) warns.push('有景点可用次数已用完');
    if (summary.items.some(function (it) { return it.expiredWarning; })) warns.push('行程日超出卡片有效期');
    return (
      '<div class="next-card">' +
        '<div class="next-date"><span>' + parts.month + ' 月</span><strong>' + parts.day + '</strong><span>' + esc(parts.weekday) + '</span></div>' +
        '<div class="next-info">' +
          '<span class="countdown-chip">' + countdownText(summary) + '</span>' +
          '<h3>' + esc(plan.title) + '</h3>' +
          '<p class="next-stops">' + esc(names) + '</p>' +
          '<div class="next-meta">' +
            '<span>' + esc(cities.join(' · ')) + '</span>' +
            '<span>' + summary.stopCount + ' 处景点</span>' +
            '<span>预计省下 ¥' + money(summary.totalSave) + '</span>' +
            '<span>卡内补差 ¥' + money(summary.totalCardCost) + '</span>' +
          '</div>' +
          (warns.length ? '<p class="inline-warn">' + esc(warns.join('；')) + '</p>' : '') +
        '</div>' +
        '<button class="btn btn--ghost next-open" type="button" data-action="go-plan" data-plan-id="' + esc(plan.id) + '">' + icon('arrow') + '查看行程</button>' +
      '</div>'
    );
  }

  function monthPickHTML(a) {
    var u = Core.usageOf(a, state.visits);
    var freeOpen = isFreeOpen(a);
    var paidOpen = isPaidOpen(a);
    var valueHTML;
    if (freeOpen) {
      valueHTML = '<span class="pick-value month-pick-ref"><strong>免费开放地点</strong></span>';
    } else if (paidOpen) {
      valueHTML = '<span class="pick-value month-pick-ref"><strong>参考 ¥' + esc(money(a.gatePrice)) + '</strong></span>';
    } else {
      valueHTML = '<span class="pick-value"><strong>+¥' + esc(money(Core.round2(a.gatePrice - a.cardPrice))) + '</strong><small>还剩 ' + esc(String(u.remaining || 0)) + ' 次</small></span>';
    }
    return (
      '<button class="month-pick" type="button" data-action="open-attraction" data-id="' + esc(String(a.id)) + '">' +
        '<span class="pick-main">' +
          '<strong>' + esc(a.name) + '</strong>' +
          '<small>' + esc(a.city + ' · ' + a.area) + '</small>' +
          '<span class="month-pick-tags">' + ledgerTypeTag(a) + '<span class="season-flag">本月</span></span>' +
        '</span>' +
        valueHTML +
        icon('arrow') +
      '</button>'
    );
  }

  function renderHome() {
    var today = Core.todayISO();
    var stats = Core.getStats(ATTRACTIONS, state.visits, state.cardPrice);
    var info = getCardInfo(today);
    var entries = summarizePlans();
    var onboardingEmpty = state.visits.length === 0 && (!state.activationDate || !Core.normalizePlacePoint(state.home));
    var monthPicks = monthPickList(5);
    var monthNow = currentMonth();
    var monthHTML = '';
    if (monthPicks.length) {
      monthHTML =
        '<section class="folio month-block" aria-labelledby="month-picks-title">' +
          '<div class="section-head">' +
            '<div><h2 class="section-title" id="month-picks-title">本月可去</h2><p class="section-sub">' + esc((monthNow !== null ? monthNow : '') + ' 月适宜游玩，先看还没用尽的年卡权益。') + '</p></div>' +
            '<button class="link-btn" type="button" data-action="go-month-benefits">看全部</button>' +
          '</div>' +
          '<div class="month-picks">' + monthPicks.map(monthPickHTML).join('') + '</div>' +
        '</section>';
    }

    var homeP = Core.normalizePlacePoint(state.home);
    var cmP = currentMonth();
    function pickScore(a) {
      var u = Core.usageOf(a, state.visits);
      var val = (u.remaining || 0) * (a.gatePrice - a.cardPrice);
      var monthBoost = cmP !== null && spotSuitableInMonth(a, cmP) ? 1.35 : 1;
      var nearBoost = 1;
      if (homeP) {
        var d = pinDistanceKm(a);
        if (d != null) nearBoost = 1 + Math.max(0, (20 - Math.min(20, d)) / 20) * 0.35;
      }
      return val * monthBoost * nearBoost;
    }
    var picks = ATTRACTIONS.filter(function (a) {
      if (a.cardPrice !== 0) return false;
      return !Core.usageOf(a, state.visits).exhausted;
    }).sort(function (a, b) {
      var sa = pickScore(a);
      var sb = pickScore(b);
      return (sb - sa) || (b.gatePrice - a.gatePrice) || (a.id - b.id);
    }).slice(0, 5);

    var picksHTML = '';
    if (picks.length) {
      picksHTML = '<div class="pick-list">';
      picks.forEach(function (a, idx) {
        var u = Core.usageOf(a, state.visits);
        var picksDist = homeP ? pinDistanceKm(a) : null;
        picksHTML +=
          '<button class="pick-row" type="button" data-action="open-attraction" data-id="' + a.id + '">' +
            '<span class="pick-index" aria-hidden="true">' + (idx + 1) + '</span>' +
            '<span class="pick-main">' +
              '<strong>' + esc(a.name) + '</strong>' +
              '<small>' + esc(a.city + ' · ' + a.area + ' · ' + limitShort(a)) + (picksDist != null ? ' · 距家约 ' + esc(Core.formatDistance(picksDist, false)) : '') + '</small>' +
            '</span>' +
            '<span class="pick-value"><strong>+¥' + money(a.gatePrice - a.cardPrice) + '</strong><small>还剩 ' + (u.remaining || 0) + ' 次</small></span>' +
            icon('arrow') +
          '</button>';
      });
      picksHTML += '</div>';
    } else {
      picksHTML = '<div class="empty-state empty-state--soft"><p>所有免费权益都已经打过卡了，翻翻补贴票，或者去「我的行囊」回顾这一年的足迹。</p><button class="btn btn--ghost" type="button" data-action="go-benefits">去权益清单</button></div>';
    }

    var cityHTML = '<div class="city-grid">';
    CITIES.forEach(function (c, idx) {
      var list = ATTRACTIONS.filter(function (a) { return a.city === c.name; });
      var used = 0;
      list.forEach(function (a) { if (Core.usageOf(a, state.visits).used > 0) used += 1; });
      cityHTML +=
        '<button class="city-tab" type="button" data-action="open-city" data-city="' + esc(c.name) + '">' +
          '<span class="city-index">第 ' + ('0' + (idx + 1)).slice(-2) + ' 册</span>' +
          '<span class="city-name">' + esc(c.name) + '</span>' +
          '<span class="city-count">' + list.length + ' 项权益' + (used ? ' · 已用 ' + used : '') + '</span>' +
          '<span class="city-note">' + esc(c.note) + '</span>' +
          icon('arrow', 'city-go') +
        '</button>';
    });
    cityHTML += '</div>';

    return (
      '<div class="home-page">' +
        '<section class="hero" aria-labelledby="hero-title">' +
          '<div class="hero-frame" aria-hidden="true"></div>' +
          heroArtHTML() +
          '<div class="hero-copy">' +
            '<p class="page-kicker page-kicker--hero">第 01 册 · 总览</p>' +
            '<p class="hero-kicker">西安旅游集团 · 2027 版关中平原主题卡</p>' +
            '<h1 class="hero-title" id="hero-title">关中漫游册</h1>' +
            '<p class="hero-sub">一卷摊开的关中山河手帖：哪项权益还没用、这张卡回本了没有、下个周末往哪里走，都替你记在这一页。</p>' +
            '<div class="hero-facts">' +
              '<span><strong>' + ATTRACTIONS.length + '</strong>项签约权益</span>' +
              '<span><strong>10</strong>座城市</span>' +
              '<span><strong>365</strong>天有效期</span>' +
            '</div>' +
            '<div class="hero-actions">' +
              '<button class="btn btn--gold" type="button" data-action="go-search">' + icon('search') + '翻权益清单</button>' +
              (onboardingEmpty ? '' : '<button class="btn btn--ghost-light" type="button" data-action="open-quick-log">' + icon('stamp') + '记下今天这一笔</button>') +
            '</div>' +
          '</div>' +
          '<div class="hero-vertical" aria-hidden="true">一卷山河 · 半部关中</div>' +
        '</section>' +
        ticketHTML(stats, info) +
        (onboardingEmpty ? onboardingHTML() : '') +
        '<div class="home-grid">' +
          '<section class="folio" aria-labelledby="next-title">' +
            '<div class="section-head">' +
              '<div><h2 class="section-title" id="next-title">下一程</h2><p class="section-sub">最近的未来行程，预约截止日已按日期倒推。</p></div>' +
              '<button class="link-btn" type="button" data-action="go-trips">全部行程</button>' +
            '</div>' +
            nextPlanHTML(entries) +
          '</section>' +
          '<section class="folio picks" aria-labelledby="picks-title">' +
            '<div class="section-head">' +
              '<div><h2 class="section-title" id="picks-title">本周推荐</h2><p class="section-sub">综合剩余价值、本月适宜度与离家距离，挑出五处还没用尽的免费权益。</p></div>' +
              '<button class="link-btn" type="button" data-action="go-search">去清单</button>' +
            '</div>' +
            picksHTML +
          '</section>' +
        '</div>' +
        monthHTML +
        '<section class="city-shelf" aria-labelledby="city-title">' +
          '<div class="section-head">' +
            '<div><h2 class="section-title" id="city-title">十城翻册</h2><p class="section-sub">从长安出发，沿渭河、黄河与汉水，一城一册。</p></div>' +
            '<span class="section-note">点城市名，直接翻到该城权益</span>' +
          '</div>' +
          cityHTML +
        '</section>' +
        '<div class="scope-strip">' +
          icon('info') +
          '<p><strong>先说清楚：</strong>本册不是官方应用，不提供购卡、预约或核销。目录按最新签约资源整理为 ' + ATTRACTIONS.length + ' 项年卡权益，另收 ' + FREE_SPOTS.length + ' 处免费开放地点与 ' + PAID_SPOTS.length + ' 处付费参考地点（非年卡，开放时间、票价与收费以景区公告为准）；一切景区名单、价格、次数、预约及节假日规则，以「畅游西安 / 陕西旅游年票」官方小程序实时展示为准。</p>' +
        '</div>' +
      '</div>'
    );
  }

  // ————————————————————— 权益清单 ——————————————————————————

  function hasActiveFilters() {
    var f = ui.filters;
    return !!(String(f.query || '').trim() || f.city !== '全部' || f.grade !== '全部' || f.category !== '全部' || f.benefit !== 'all' || f.status !== 'all' || f.bookable !== 'all' || f.month !== 'all');
  }

  function monthInfoFor(a) {
    return Core.monthStateOf(a, state.visits, Core.todayISO());
  }

  function seasonInfoFor(a) {
    return monthInfoFor(a);
  }

  // ————————————————————— 共享月度与可记录性（第三轮） —————————————————————
  // 首页「本月可去」、记一笔选择器、权益页「只看本月」与地图「适宜月份」共用同一套判断。

  function currentMonth() {
    return Core.monthOfISO(Core.todayISO());
  }

  function spotSuitableInMonth(a, month) {
    return monthInfoFor(a).months.indexOf(Number(month)) !== -1;
  }

  function canQuickLogSpot(a) {
    if (!a || typeof a !== 'object') return false;
    if (isReferenceOpen(a)) return true;
    if (Core.usageOf(a, state.visits).exhausted) return false;
    var info = getCardInfo();
    if (info && info.activationDate && info.status === 'unactivated') return false;
    return true;
  }

  function monthPickList(limit) {
    var max;
    if (limit === undefined || limit === null) max = 5;
    else if (typeof limit !== 'number' || !isFinite(limit)) max = 5;
    else max = Math.max(0, Math.floor(limit));
    var month = currentMonth();
    var cards = ALL_SPOTS.filter(function (a) {
      return !isReferenceOpen(a) && spotSuitableInMonth(a, month) && canQuickLogSpot(a);
    }).sort(function (a, b) {
      var sa = (Core.usageOf(a, state.visits).remaining || 0) * a.gatePrice;
      var sb = (Core.usageOf(b, state.visits).remaining || 0) * b.gatePrice;
      return (sb - sa) || (b.gatePrice - a.gatePrice) || (a.id - b.id);
    });
    var refs = ALL_SPOTS.filter(function (a) {
      return isReferenceOpen(a) && spotSuitableInMonth(a, month);
    }).sort(function (a, b) {
      return a.id - b.id;
    });
    return cards.concat(refs).slice(0, max);
  }

  function benefitSpotDistance(a) {
    var home = Core.normalizePlacePoint(state.home);
    if (!home) return { kind: 'unset', text: '未设家', km: null };
    var c = COORDS[String(a.id)];
    if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number' || !isFinite(c.lng) || !isFinite(c.lat)) {
      return { kind: 'none', text: '—', km: null };
    }
    var km = Core.distanceKm(home, { lng: c.lng, lat: c.lat });
    if (km == null) return { kind: 'none', text: '—', km: null };
    return { kind: 'ok', text: Core.formatDistance(km, false), km: km };
  }

  function benefitMatrixColumns(items) {
    var home = Core.normalizePlacePoint(state.home);
    if (!home) return [{ key: 'unset', label: '未设家' }];
    var cols = Core.DISTANCE_BANDS.map(function (band) {
      return { key: band, label: band };
    });
    var hasUnknown = items.some(function (a) {
      return benefitSpotDistance(a).kind === 'none';
    });
    if (hasUnknown) cols.push({ key: 'unknown', label: '距离未知' });
    return cols;
  }

  function benefitMatrixBucket(a) {
    var dist = benefitSpotDistance(a);
    if (dist.kind === 'unset') return 'unset';
    if (dist.kind === 'none') return 'unknown';
    return Core.distanceBand(dist.km) || 'unknown';
  }

  function matrixUsageText(a, u, referenceOpen) {
    if (referenceOpen) return u.used > 0 ? '已到访 ' + u.used + ' 次' : '未到访';
    if (u.exhausted) return '次数已用完';
    if (u.used === 0) return '未使用';
    return '已用 ' + u.used + ' / ' + u.limit + ' 次';
  }

  function benefitMatrixChipHTML(a, inCurrentRow) {
    var u = Core.usageOf(a, state.visits);
    var type = spotTypeOf(a);
    var freeOpen = type === 'freeOpen';
    var paidOpen = type === 'paid';
    var discount = type === 'discount';
    var referenceOpen = freeOpen || paidOpen;
    var month = monthInfoFor(a);
    var dist = benefitSpotDistance(a);
    var visited = u.used > 0;
    var exhausted = !referenceOpen && u.exhausted;
    var statusText = matrixUsageText(a, u, referenceOpen);
    var distLabel = dist.kind === 'ok' ? '距家 ' + dist.text : (dist.kind === 'none' ? '距离未知' : dist.text);
    var nature = freeOpen ? ' · 免费开放地点' : (paidOpen ? ' · 付费参考地点' : (discount ? ' · 补贴票' : ''));
    var aria = a.name + nature + ' · 推荐游玩：' + month.text + ' · ' + distLabel + ' · ' + statusText;
    var cls = 'mx-chip' + (inCurrentRow === true ? ' is-season' : '') + (freeOpen ? ' is-free-open' : '') + (paidOpen ? ' is-paid-open' : '') + (visited ? ' is-visited' : '') + (exhausted ? ' is-exhausted' : '');
    var mark = '';
    if (visited || exhausted) mark = '<span class="mx-chip-mark" aria-hidden="true">' + (exhausted ? '×' : '✓') + '</span>';
    var tag = '';
    if (freeOpen) tag = '<span class="mx-chip-tag">免</span>';
    else if (paidOpen) tag = '<span class="mx-chip-tag mx-chip-tag--paid">付</span>';
    else if (discount) tag = '<span class="mx-chip-tag mx-chip-tag--discount">折</span>';
    return (
      '<button class="' + cls + '" type="button" data-action="open-attraction" data-id="' + a.id + '" aria-label="' + esc(aria) + '" title="' + esc(aria) + '">' +
        tag +
        '<span class="mx-chip-name">' + esc(a.name) + '</span>' +
        mark +
      '</button>'
    );
  }

  function benefitMatrixMonthRows(items) {
    var currentMonth = Core.monthOfISO(Core.todayISO());
    var order = [];
    if (currentMonth !== null) order.push(currentMonth);
    for (var m = 1; m <= 12; m += 1) {
      if (m !== currentMonth) order.push(m);
    }
    var buckets = {};
    for (var b = 1; b <= 12; b += 1) buckets[b] = [];
    items.forEach(function (a) {
      var months = monthInfoFor(a).months;
      months.forEach(function (month) {
        if (buckets[month]) buckets[month].push(a);
      });
    });
    return order.map(function (month) {
      return {
        month: month,
        key: String(month),
        label: month + ' 月',
        isCurrent: currentMonth !== null && month === currentMonth,
        items: buckets[month]
      };
    });
  }

  var MATRIX_WIDE_BANDS = Core.DISTANCE_BANDS.slice(4);

  function isMatrixWideColumn(col) {
    return !!col && MATRIX_WIDE_BANDS.indexOf(col.key) !== -1;
  }

  function matrixBandTone(col) {
    if (!col || !col.key) return 'unknown';
    if (col.key === 'unset' || col.key === 'none') return 'unknown';
    var idx = Core.DISTANCE_BANDS.indexOf(col.key);
    if (idx <= 1) return 'near';
    if (idx <= 3) return 'mid';
    return 'far';
  }

  function benefitMatrixHTML(items) {
    var home = Core.normalizePlacePoint(state.home);
    var cols = benefitMatrixColumns(items);
    var groups = benefitMatrixMonthRows(items);
    var hasWideCols = cols.some(isMatrixWideColumn);
    var wideHidden = hasWideCols && !ui.matrixShowWide;
    var colCounts = cols.map(function () { return 0; });
    var colIndex = {};
    cols.forEach(function (c, i) { colIndex[c.key] = i; });
    var bucketIndexById = {};
    items.forEach(function (a) {
      var bucket = benefitMatrixBucket(a);
      var idx = Object.prototype.hasOwnProperty.call(colIndex, bucket) ? colIndex[bucket] : -1;
      bucketIndexById[a.id] = idx;
      if (idx >= 0) colCounts[idx] += 1;
    });
    var cells = {};
    groups.forEach(function (g) {
      cells[g.key] = cols.map(function () { return []; });
      g.items.forEach(function (a) {
        var idx = bucketIndexById[a.id];
        if (idx >= 0) cells[g.key][idx].push(a);
      });
    });

    var html = home
      ? ''
      : '<p class="matrix-hint">尚未设家，距离仅按「未设家」一列显示；点上方「去设家」后可按 7 个距离档查看分布。</p>';
    if (hasWideCols) {
      html +=
        '<div class="matrix-wide-bar">' +
          '<span class="matrix-wide-note">' + (ui.matrixShowWide ? '已显示 50 km 以上距离列' : '默认隐藏 50 km 以上距离列') + '</span>' +
          '<button class="matrix-wide-toggle" type="button" data-action="matrix-wide-toggle" aria-controls="ledger-matrix" aria-pressed="' + (ui.matrixShowWide ? 'true' : 'false') + '">' + (ui.matrixShowWide ? '隐藏 50 km 以上' : '显示 50 km 以上') + '</button>' +
        '</div>';
    }
    html +=
      '<div class="ledger-matrix-wrap">' +
        '<table class="ledger-matrix' + (wideHidden ? ' is-wide-hidden' : '') + '" id="ledger-matrix">' +
          '<caption class="visually-hidden">筛选结果按 12 个月份与距离分布，当前月置顶</caption>' +
          '<thead><tr>' +
            '<th scope="col" class="mx-corner">月份 / 距离</th>' +
            cols.map(function (c, i) {
              return '<th scope="col" class="mx-col' + (isMatrixWideColumn(c) ? ' mx-wide' : '') + '"><span class="mx-col-label">' + esc(c.label) + '</span><span class="mx-col-count">' + colCounts[i] + '</span></th>';
            }).join('') +
          '</tr></thead>' +
          '<tbody>';

    groups.forEach(function (g) {
      var rowChips = cells[g.key].reduce(function (sum, list) { return sum + list.length; }, 0);
      html +=
        '<tr class="mx-row' + (g.isCurrent ? ' is-season' : '') + (rowChips <= 3 ? ' is-sparse' : '') + '" data-month="' + g.month + '" data-month-label="' + esc(g.label) + '">' +
          '<th scope="row" class="mx-season">' +
            '<span class="mx-season-name">' + esc(g.label) + '</span>' +
            '<span class="mx-row-meta"><span class="mx-row-count">' + g.items.length + '</span>' +
              (g.isCurrent ? '<span class="season-flag">本月</span>' : '') +
            '</span>' +
          '</th>';
      cells[g.key].forEach(function (list, idx) {
        var wideClass = isMatrixWideColumn(cols[idx]) ? ' mx-wide' : '';
        var bandTone = ' data-band="' + matrixBandTone(cols[idx]) + '"';
        if (!list.length) {
          html += '<td class="mx-cell is-empty' + wideClass + '"' + bandTone + '><span aria-hidden="true">—</span></td>';
        } else {
          html += '<td class="mx-cell' + wideClass + '"' + bandTone + '><div class="mx-chips">' + list.map(function (a) { return benefitMatrixChipHTML(a, g.isCurrent); }).join('') + '</div></td>';
        }
      });
      html += '</tr>';
    });

    html += '</tbody></table></div>';
    return html;
  }

  var LEDGER_COLUMNS = ['名称', '权益 / 价格', '进度', '适宜月份', '距离', '详情'];
  var LEDGER_COLUMN_SORT_KEYS = ['name', 'value', 'progress', 'month', 'distance', null];
  var LEDGER_SORT_FIELDS = {
    name: { label: '名称', defaultDir: 'asc' },
    value: { label: '权益价值', defaultDir: 'desc' },
    progress: { label: '剩余次数', defaultDir: 'desc' },
    month: { label: '适宜月份', defaultDir: 'asc' },
    distance: { label: '距离', defaultDir: 'asc' }
  };
  var LEDGER_SORT_OPTIONS = [
    { value: 'default', label: '默认（推荐）' },
    { value: 'name:asc', label: '名称 A→Z' },
    { value: 'name:desc', label: '名称 Z→A' },
    { value: 'value:desc', label: '价值高→低' },
    { value: 'value:asc', label: '价值低→高' },
    { value: 'progress:desc', label: '剩余次数多→少' },
    { value: 'progress:asc', label: '剩余次数少→多' },
    { value: 'month:asc', label: '适宜月份近→远' },
    { value: 'month:desc', label: '适宜月份远→近' },
    { value: 'distance:asc', label: '距离近→远' },
    { value: 'distance:desc', label: '距离远→近' }
  ];

  function isLedgerSortActive() {
    var s = ui.ledgerSort;
    return !!(s && s.key && s.key !== 'default' && LEDGER_SORT_FIELDS[s.key]);
  }

  function ledgerSortValue(sort) {
    var s = sort || ui.ledgerSort || { key: 'default', dir: 'asc' };
    if (!s.key || s.key === 'default' || !LEDGER_SORT_FIELDS[s.key]) return 'default';
    return s.key + ':' + (s.dir === 'desc' ? 'desc' : 'asc');
  }

  function parseLedgerSortValue(value) {
    if (!value || value === 'default') return { key: 'default', dir: 'asc' };
    var parts = String(value).split(':');
    var key = parts[0];
    var field = LEDGER_SORT_FIELDS[key];
    if (!field) return { key: 'default', dir: 'asc' };
    var dir = parts[1] === 'asc' || parts[1] === 'desc' ? parts[1] : field.defaultDir;
    return { key: key, dir: dir };
  }

  function ledgerMonthOffsetFrom(a, startMonth) {
    if (startMonth == null) return 12;
    for (var i = 0; i < 12; i += 1) {
      var m = ((startMonth - 1 + i) % 12) + 1;
      if (spotSuitableInMonth(a, m)) return i;
    }
    return 12;
  }

  function ledgerSpotValue(a) {
    if (isReferenceOpen(a)) return Number(a.gatePrice) || 0;
    var remaining = Core.usageOf(a, state.visits).remaining || 0;
    return Core.round2(a.gatePrice - a.cardPrice) * Math.max(1, remaining);
  }

  function sortLedgerItems(items) {
    var list = Array.isArray(items) ? items.slice() : [];
    var sort = ui.ledgerSort || { key: 'default', dir: 'asc' };
    var key = sort.key;
    if (!key || key === 'default' || !LEDGER_SORT_FIELDS[key]) {
      // 默认排序：设家后先看离家最近的；未设家时本月可去优先、再按剩余价值高到低。
      if (Core.normalizePlacePoint(state.home)) {
        return list.sort(function (a, b) {
          var da = benefitSpotDistance(a);
          var db = benefitSpotDistance(b);
          var va = da.kind === 'ok';
          var vb = db.kind === 'ok';
          if (va !== vb) return va ? -1 : 1;
          if (va && vb) {
            var dc = da.km - db.km;
            if (dc) return dc;
          }
          var c = ledgerSpotValue(b) - ledgerSpotValue(a);
          return c !== 0 ? c : a.id - b.id;
        });
      }
      var cm = currentMonth();
      return list.sort(function (a, b) {
        var oa = ledgerMonthOffsetFrom(a, cm);
        var ob = ledgerMonthOffsetFrom(b, cm);
        if (oa !== ob) return oa - ob;
        var ra = isReferenceOpen(a);
        var rb = isReferenceOpen(b);
        if (ra !== rb) return ra ? 1 : -1;
        var c = ledgerSpotValue(b) - ledgerSpotValue(a);
        return c !== 0 ? c : a.id - b.id;
      });
    }
    var sign = sort.dir === 'desc' ? -1 : 1;
    var vals = {};
    var startMonth = key === 'month' ? currentMonth() : null;
    list.forEach(function (a) {
      if (key === 'name') vals[a.id] = String(a.name);
      else if (key === 'value') vals[a.id] = isReferenceOpen(a) ? (Number(a.gatePrice) || 0) : Core.round2(a.gatePrice - a.cardPrice);
      else if (key === 'progress') vals[a.id] = isReferenceOpen(a) ? null : Core.usageOf(a, state.visits).remaining;
      else if (key === 'month') vals[a.id] = ledgerMonthOffsetFrom(a, startMonth);
      else if (key === 'distance') {
        var dist = benefitSpotDistance(a);
        vals[a.id] = dist.kind === 'ok' && typeof dist.km === 'number' && isFinite(dist.km) ? dist.km : null;
      }
    });
    return list.sort(function (a, b) {
      var cmp = 0;
      if (key === 'name') {
        cmp = String(vals[a.id]).localeCompare(String(vals[b.id]), 'zh-Hans-CN');
        return cmp !== 0 ? cmp * sign : a.id - b.id;
      }
      if (key === 'progress') {
        var ra = isReferenceOpen(a), rb = isReferenceOpen(b);
        if (ra !== rb) return ra ? 1 : -1;
        if (ra && rb) return a.id - b.id;
        cmp = (Number(vals[a.id]) || 0) - (Number(vals[b.id]) || 0);
        return cmp !== 0 ? cmp * sign : a.id - b.id;
      }
      if (key === 'distance') {
        var da = vals[a.id], db = vals[b.id];
        var va = da != null, vb = db != null;
        if (va !== vb) return va ? -1 : 1;
        if (!va) return a.id - b.id;
        cmp = da - db;
        return cmp !== 0 ? cmp * sign : a.id - b.id;
      }
      cmp = (Number(vals[a.id]) || 0) - (Number(vals[b.id]) || 0);
      return cmp !== 0 ? cmp * sign : a.id - b.id;
    });
  }

  function benefitSortAnnouncerPrefix() {
    var s = ui.ledgerSort || { key: 'default', dir: 'asc' };
    var field = LEDGER_SORT_FIELDS[s.key];
    if (!field || s.key === 'default') return '';
    return '已按' + field.label + (s.dir === 'desc' ? '降序' : '升序') + '排序，';
  }

  function benefitAnnouncerText(count, viewLabel) {
    return (viewLabel ? '已切换到' + viewLabel + '，' : '') + benefitSortAnnouncerPrefix() + '筛出 ' + count + ' 项';
  }

  function ledgerKindOf(a) {
    var type = spotTypeOf(a);
    if (type === 'freeOpen') return 'free';
    if (type === 'paid') return 'paid';
    return 'card';
  }

  function ledgerTypeText(a) {
    var type = spotTypeOf(a);
    if (type === 'freeOpen') return '免费开放地点';
    if (type === 'paid') return '付费参考地点';
    if (type === 'discount') return '补贴票';
    return '免费权益';
  }

  function ledgerTypeTag(a) {
    var type = spotTypeOf(a);
    if (type === 'freeOpen') return '<span class="pay-tag pay-tag--open">免费开放地点</span>';
    if (type === 'paid') return '<span class="pay-tag pay-tag--paid">付费参考地点</span>';
    if (type === 'discount') return '<span class="pay-tag pay-tag--discount">补贴票</span>';
    return '<span class="pay-tag pay-tag--free">免费权益</span>';
  }

  function ledgerTd(label, html, cls, title) {
    return '<td data-label="' + esc(label) + '"' + (cls ? ' class="' + cls + '"' : '') + (title ? ' title="' + esc(title) + '"' : '') + '>' + html + '</td>';
  }

  function ledgerRowHTML(a) {
    var u = Core.usageOf(a, state.visits);
    var freeOpen = isFreeOpen(a);
    var paidOpen = isPaidOpen(a);
    var referenceOpen = isReferenceOpen(a);
    var kind = ledgerKindOf(a);
    var month = monthInfoFor(a);
    var dist = benefitSpotDistance(a);
    var save = referenceOpen ? null : Core.round2(a.gatePrice - a.cardPrice);
    var usageText;
    var usageCls = 'usage-text';
    if (referenceOpen) {
      usageText = u.used > 0 ? '已到访 ' + u.used + ' 次' : '未到访';
      if (u.used === 0) usageCls += ' is-unused';
    } else if (u.exhausted) {
      usageText = '次数已用完';
      usageCls += ' is-exhausted';
    } else if (u.used === 0) {
      usageText = '未使用';
      usageCls += ' is-unused';
    } else {
      usageText = '已用 ' + u.used + ' / ' + u.limit + ' 次';
    }
    var limitText = referenceOpen ? '不限' : '限 ' + a.limit + ' 次';
    var timesHTML = (referenceOpen ? '' : dotsHTML(a, u, false)) +
      '<span class="lt-limit">' + esc(limitText) + '</span>' +
      '<span class="lt-times-sep"> · </span>' +
      '<span class="' + usageCls + '">' + esc(usageText) + '</span>';
    var priceHTML;
    if (freeOpen) {
      priceHTML = esc('免费');
    } else if (paidOpen) {
      priceHTML = esc('参考 ¥' + money(a.gatePrice));
    } else {
      var flowText = '¥' + money(a.gatePrice) + ' → ' + (a.cardPrice === 0 ? '免费' : '¥' + money(a.cardPrice));
      priceHTML = '<span class="lt-price-main">' + esc(flowText) + '</span> <span class="lt-price-sub">· 省 ¥' + esc(money(save)) + '</span>';
    }
    var monthHTML = '<span class="lt-months">' + esc(month.text) + '</span>' + (month.highlight ? '<span class="season-flag">本月</span>' : '');
    var distCls = 'lt-distance' + (dist.kind === 'unset' ? ' is-unset' : (dist.kind === 'none' ? ' is-none' : ''));
    var rowCls = 'ledger-row' + (month.highlight ? ' is-season' : '') + (freeOpen ? ' is-free-open' : '') + (paidOpen ? ' is-paid-open' : '');
    var detailLabel = '查看详情：' + a.name;

    return (
      '<tr class="' + rowCls + '" data-id="' + a.id + '" data-kind="' + kind + '" data-action="open-attraction" tabindex="0">' +
        '<th scope="row" class="lt-id lt-name">' +
          '<span class="lt-no">' + a.id + '</span>' +
          '<button class="ledger-name-btn" type="button" data-action="open-attraction" data-id="' + a.id + '">' + esc(a.name) + '</button>' +
          ledgerTypeTag(a) +
        '</th>' +
        ledgerTd('权益 / 价格', priceHTML, 'lt-price') +
        ledgerTd('进度', timesHTML, 'lt-times') +
        ledgerTd('适宜月份', monthHTML, 'lt-months', '推荐游玩：' + month.text) +
        ledgerTd('距离', esc(dist.text), distCls, dist.kind === 'ok' ? '距家直线距离' : '') +
        ledgerTd('详情', '<button class="ledger-detail-btn" type="button" data-action="open-attraction" data-id="' + a.id + '" aria-label="' + esc(detailLabel) + '" title="' + esc(detailLabel) + '">' + icon('arrow') + '</button>' +
          '<span class="lt-swipe-actions"><button class="ledger-swipe-btn" type="button" data-action="open-attraction" data-id="' + a.id + '">记一笔</button><button class="ledger-swipe-btn" type="button" data-action="show-on-map" data-id="' + a.id + '">地图</button></span>', 'lt-detail') +
      '</tr>'
    );
  }

  function ledgerTableHTML(items) {
    var sort = ui.ledgerSort || { key: 'default', dir: 'asc' };
    var head = '<tr>' + LEDGER_COLUMNS.map(function (label, i) {
      var sortKey = LEDGER_COLUMN_SORT_KEYS[i];
      if (!sortKey) {
        return '<th scope="col">' + esc(label) + '</th>';
      }
      var active = sort.key === sortKey;
      var ariaSort = active ? (sort.dir === 'desc' ? 'descending' : 'ascending') : 'none';
      return '<th scope="col"' + (i === 0 ? ' class="lt-id"' : '') + ' aria-sort="' + ariaSort + '">' +
        '<button type="button" class="lt-sort-btn" data-action="sort-ledger" data-sort-key="' + sortKey + '">' + esc(label) + '</button>' +
      '</th>';
    }).join('') + '</tr>';
    return (
      '<div class="ledger-table-wrap">' +
        '<table class="ledger-table">' +
          '<caption class="visually-hidden">权益明细台账：名称、权益 / 价格、进度、适宜月份、距离与详情</caption>' +
          '<thead>' + head + '</thead>' +
          '<tbody>' + items.map(ledgerRowHTML).join('') + '</tbody>' +
        '</table>' +
      '</div>'
    );
  }

  function benefitFilteredSpots() {
    // 月份等全部条件统一由 RoamCore.filterAttractions 处理（参数 month 对应数据字段 bestMonths）。
    var list = Core.filterAttractions(ALL_SPOTS, ui.filters, state.visits);
    if (ui.wantedOnly) list = list.filter(function (a) { return isFavorite(a.id); });
    return list;
  }

  function renderBenefitResults() {
    var filtered = benefitFilteredSpots();
    var stats = Core.getStats(ATTRACTIONS, state.visits, state.cardPrice);
    var waitingFree = 0;
    var cardCount = 0;
    var freeOpenCount = 0;
    var paidCount = 0;
    filtered.forEach(function (a) {
      if (isFreeOpen(a)) {
        freeOpenCount += 1;
        return;
      }
      if (isPaidOpen(a)) {
        paidCount += 1;
        return;
      }
      cardCount += 1;
      if (a.cardPrice === 0) {
        var u = Core.usageOf(a, state.visits);
        waitingFree += (u.remaining || 0) * a.gatePrice;
      }
    });
    waitingFree = Core.round2(waitingFree);

    var viewSwitchHTML =
      '<div class="view-switch" role="group" aria-label="权益显示方式">' +
        '<button class="view-switch-btn' + (ui.benefitView === 'list' ? ' is-active' : '') + '" type="button" data-action="benefit-view" data-view="list" aria-pressed="' + (ui.benefitView === 'list' ? 'true' : 'false') + '">明细</button>' +
        '<button class="view-switch-btn' + (ui.benefitView === 'matrix' ? ' is-active' : '') + '" type="button" data-action="benefit-view" data-view="matrix" data-badge="表格" title="按 12 个月份 × 距离档查看分布" aria-label="月份 × 距离（表格视图）" aria-pressed="' + (ui.benefitView === 'matrix' ? 'true' : 'false') + '">月份 × 距离</button>' +
      '</div>';

    var html =
      (!Core.normalizePlacePoint(state.home)
        ? '<div class="home-hint" role="note"><p>还没设家：设家后可按距离看分布，也能用「离我最近」找附近地点。</p><button class="btn btn--ghost home-hint-btn" type="button" data-action="go-set-home">去设家</button></div>'
        : '') +
      '<div class="filter-bar" data-result-count="' + filtered.length + '">' +
        '<div class="filter-summary">' +
          '<div class="filter-summary-main">' +
            '<span>筛出 <strong>' + filtered.length + '</strong> 项</span>' +
            '<span class="sep" aria-hidden="true">·</span>' +
            '<span class="filter-breakdown">年卡 ' + cardCount + ' · 免费地点 ' + freeOpenCount + ' · 付费地点 ' + paidCount + '</span>' +
          '</div>' +
          '<div class="filter-summary-sub">' +
            '<span>其中待用免费价值 <strong>¥' + money(waitingFree) + '</strong></span>' +
            '<span class="sep" aria-hidden="true">·</span>' +
            '<span class="filter-count">年卡已记录 ' + stats.totalVisits + ' 次</span>' +
          '</div>' +
        '</div>' +
        '<div class="filter-bar-actions">' +
          viewSwitchHTML +
          (isLedgerSortActive() ? '<button class="link-btn" type="button" data-action="reset-ledger-sort">默认排序</button>' : '') +
          (hasActiveFilters()
            ? '<button class="link-btn" type="button" data-action="clear-filters">清空筛选</button>'
            : '<span class="muted-line">全册 ' + ATTRACTIONS.length + ' 项年卡权益 + ' + FREE_SPOTS.length + ' 处免费开放地点 + ' + PAID_SPOTS.length + ' 处付费参考地点 · 10 城</span>') +
        '</div>' +
      '</div>';

    if (!filtered.length) {
      html +=
        '<div class="empty-state empty-state--ledger">' +
          '<span class="empty-seal" aria-hidden="true">无</span>' +
          '<h3>没有符合条件的权益</h3>' +
          '<p>换个关键词，或者放宽城市、等级、类别、状态与预约要求筛选。若启用了『只看本月』，可移除该条件或放宽其他筛选。搜索支持名称、别名、区域、标签、开放/参考提示与简介，多个词用空格分开。</p>' +
          '<button class="btn btn--primary" type="button" data-action="clear-filters">清空全部筛选</button>' +
        '</div>';
      return html;
    }

    if (ui.benefitView === 'matrix') {
      html += benefitMatrixHTML(filtered);
      return html;
    }

    html += ledgerTableHTML(sortLedgerItems(filtered));
    return html;
  }

  function benefitFilterToggleLabel(open, count) {
    return (open ? '收起筛选' : '筛选') + (count ? ' · ' + count : '');
  }

  function benefitFilterChipsHTML(entries) {
    return entries.map(function (e) {
      var text = e.label + ' ' + e.text;
      return '<button class="filter-chip" type="button" data-action="remove-filter" data-filter-key="' + esc(e.key) + '" aria-label="' + esc('移除筛选：' + e.label + ' ' + e.text) + '"><span>' + esc(text) + '</span><span class="filter-chip-x" aria-hidden="true">×</span></button>';
    }).join('');
  }

  function benefitQuickActive(quick) {
    var f = ui.filters;
    var s = ui.ledgerSort || { key: 'default', dir: 'asc' };
    if (String(f.query || '').trim() || f.city !== '全部' || f.grade !== '全部' || f.category !== '全部' || f.bookable !== 'all') return false;
    if (quick !== 'wanted' && ui.wantedOnly) return false;
    if (quick === 'month') {
      var cm = currentMonth();
      return cm !== null && f.month === String(cm) && f.benefit === 'all' && f.status === 'all' && s.key === 'default';
    }
    if (quick === 'near') {
      return !!Core.normalizePlacePoint(state.home) && f.month === 'all' && f.benefit === 'all' && f.status === 'all' && s.key === 'distance' && s.dir === 'asc';
    }
    if (quick === 'value') {
      return f.month === 'all' && f.benefit === 'free' && f.status === 'unused' && s.key === 'value' && s.dir === 'desc';
    }
    if (quick === 'wanted') {
      return !!ui.wantedOnly && f.month === 'all' && f.benefit === 'all' && f.status === 'all' && s.key === 'default' && s.dir === 'asc';
    }
    return false;
  }

  function quickChipsHTML() {
    var defs = [
      { key: 'month', label: '本月可去', title: '只看本月适宜的地点' },
      { key: 'near', label: '离我最近', title: '设家后按距家直线距离由近到远' },
      { key: 'value', label: '高价值未用', title: '还没用过的免费权益，按可省价值由高到低' },
      { key: 'wanted', label: '我的想去', title: '只看在详情里标记了「想去」的地点' }
    ];
    return '<div class="quick-chips" role="group" aria-label="快捷筛选">' +
      '<span class="quick-chips-label">快捷看</span>' +
      defs.map(function (d) {
        var on = benefitQuickActive(d.key);
        return '<button class="quick-chip' + (on ? ' is-active' : '') + '" type="button" data-action="benefit-quick" data-quick="' + d.key + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(d.title) + '">' + esc(d.label) + '</button>';
      }).join('') +
    '</div>';
  }

  function syncQuickChipsUI() {
    $all('.quick-chip[data-action="benefit-quick"]').forEach(function (btn) {
      var on = benefitQuickActive(btn.getAttribute('data-quick'));
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function syncBenefitFilterChrome() {
    var filtersEl = document.querySelector('.filters');
    if (!filtersEl) return;
    var open = !!ui.benefitFiltersOpen;
    var entries = activeFilterEntries();
    filtersEl.setAttribute('data-filters-open', open ? 'true' : 'false');
    var btn = $('#benefit-filter-toggle');
    if (btn) {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      var label = btn.querySelector('.filter-toggle-label');
      if (label) label.textContent = benefitFilterToggleLabel(open, entries.length);
    }
    var monthBtn = document.querySelector('[data-action="benefit-month-toggle"]');
    if (monthBtn) {
      var cm = currentMonth();
      var monthActive = cm !== null && ui.filters.month === String(cm);
      monthBtn.classList.toggle('is-active', monthActive);
      monthBtn.setAttribute('aria-pressed', monthActive ? 'true' : 'false');
      monthBtn.textContent = monthActive ? '只看本月 · ' + cm + ' 月' : '只看本月';
    }
    var chips = $('#benefit-filter-chips');
    if (chips) chips.innerHTML = benefitFilterChipsHTML(entries);
    syncQuickChipsUI();
    syncBenefitSortUI();
  }

  function syncBenefitSortUI() {
    var sel = document.querySelector('[data-ledger-sort]');
    if (!sel) return;
    var val = ledgerSortValue(ui.ledgerSort);
    if (sel.value !== val) sel.value = val;
  }

  function focusWithPreventScroll(target) {
    if (!target) return;
    try {
      target.focus({ preventScroll: true });
    } catch (e) {
      try { target.focus(); } catch (e2) { /* ignore */ }
    }
  }

  var benefitSyncFrame = 0;
  var benefitSyncPending = null;

  function mergeBenefitSyncOpts(a, b) {
    var out = {};
    var k;
    if (a) for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) out[k] = a[k];
    if (b) for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) out[k] = b[k];
    return out;
  }

  function applyBenefitResultsSync(opts) {
    opts = opts || {};
    var box = $('#benefit-results');
    if (!box) return;
    box.innerHTML = renderBenefitResults();
    syncBenefitSortUI();
    var announcer = $('#benefit-announcer');
    if (announcer) {
      var bar = box.querySelector('.filter-bar');
      var count = bar ? bar.getAttribute('data-result-count') : '';
      var text = benefitAnnouncerText(count, opts.viewLabel);
      if (opts.widePrefix) text = opts.widePrefix + count + ' 项';
      if (announcer.textContent !== text) announcer.textContent = text;
    }
    if (opts.viewFocus) {
      focusWithPreventScroll(box.querySelector('[data-action="benefit-view"][data-view="' + opts.viewFocus + '"]'));
    } else if (opts.wideToggleFocus) {
      focusWithPreventScroll(box.querySelector('[data-action="matrix-wide-toggle"]'));
    } else if (opts.sortFocusKey) {
      focusWithPreventScroll(box.querySelector('[data-action="sort-ledger"][data-sort-key="' + opts.sortFocusKey + '"]'));
    } else if (opts.sortFocusReset) {
      var resetTarget = $('#ledger-sort');
      var resetVisible = !!(resetTarget && resetTarget.getClientRects && resetTarget.getClientRects().length > 0 && resetTarget.getBoundingClientRect().width > 0 && resetTarget.getBoundingClientRect().height > 0);
      if (!resetVisible) resetTarget = box.querySelector('.lt-sort-btn');
      focusWithPreventScroll(resetTarget);
    } else if (opts.sortFromSelect) {
      focusWithPreventScroll($('#ledger-sort'));
    }
  }

  function syncBenefitResults(opts) {
    opts = opts || {};
    var box = $('#benefit-results');
    if (!box) {
      render();
      return;
    }
    // A3：连续输入/筛选时用 rAF 合帧重绘；需要维持焦点与视图切换的调用同步执行。
    var immediate = !!opts.immediate || !!opts.viewLabel || !!opts.viewFocus || !!opts.widePrefix ||
      !!opts.wideToggleFocus || !!opts.sortFocusKey || !!opts.sortFocusReset || !!opts.sortFromSelect;
    if (immediate) {
      if (benefitSyncFrame) {
        window.cancelAnimationFrame(benefitSyncFrame);
        benefitSyncFrame = 0;
      }
      benefitSyncPending = null;
      applyBenefitResultsSync(opts);
      return;
    }
    benefitSyncPending = mergeBenefitSyncOpts(benefitSyncPending, opts);
    if (benefitSyncFrame) return;
    var run = function () {
      benefitSyncFrame = 0;
      var pending = benefitSyncPending || {};
      benefitSyncPending = null;
      applyBenefitResultsSync(pending);
    };
    if (typeof window.requestAnimationFrame === 'function') {
      benefitSyncFrame = window.requestAnimationFrame(run);
    } else {
      run();
    }
  }

  function renderBenefits() {
    var f = ui.filters;
    var cityOpts = '<option value="全部"' + (f.city === '全部' ? ' selected' : '') + '>全部城市</option>';
    CITIES.forEach(function (c) {
      cityOpts += '<option value="' + esc(c.name) + '"' + (f.city === c.name ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    });
    var gradeOpts = gradeOptionsHTML(f.grade);
    var catOpts = categoryOptionsHTML(f.category);
    var benefitOpts = benefitOptionsHTML(f.benefit);
    var statusOpts = statusOptionsHTML(f.status);
    var bookableOpts = bookableOptionsHTML(f.bookable);
    var initialCount = benefitFilteredSpots().length;
    var filterOpen = !!ui.benefitFiltersOpen;
    var filterEntries = activeFilterEntries();
    var filterToggleText = benefitFilterToggleLabel(filterOpen, filterEntries.length);
    var monthNow = currentMonth();
    var monthActive = monthNow !== null && f.month === String(monthNow);
    var monthToggleText = monthActive ? '只看本月 · ' + monthNow + ' 月' : '只看本月';
    var currentSortValue = ledgerSortValue(ui.ledgerSort);
    var sortOptionsHTML = LEDGER_SORT_OPTIONS.map(function (o) {
      return '<option value="' + esc(o.value) + '"' + (o.value === currentSortValue ? ' selected' : '') + '>' + esc(o.label) + '</option>';
    }).join('');

    return (
      '<div class="page page--ledger">' +
        '<div class="ledger-sheet">' +
          '<header class="page-head">' +
            '<div class="page-head-copy">' +
              '<p class="page-kicker">第 03 册 · 权益台账</p>' +
              '<h1 class="page-title"><span class="title-seal" aria-hidden="true">册</span>权益清单</h1>' +
              '<p class="page-lead">' + ATTRACTIONS.length + ' 项年卡权益、' + FREE_SPOTS.length + ' 处免费开放地点与 ' + PAID_SPOTS.length + ' 处付费参考地点，按最新签约资源整理成一本台账；点任意一行，记入园或到访、写备注、加进行程。免费/付费地点为非年卡参考，不计入年卡总账，完整口径见底部说明。</p>' +
            '</div>' +
            '<div class="page-head-aside">' +
              '<button class="btn btn--ghost" type="button" data-action="new-plan">' + icon('plus') + '规划行程</button>' +
            '</div>' +
          '</header>' +
          '<section class="filters" aria-label="筛选权益" data-filters-open="' + (filterOpen ? 'true' : 'false') + '">' +
            '<div class="search-box">' +
              icon('search') +
              '<label class="visually-hidden" for="benefit-search">搜索权益</label>' +
              '<input class="search-input" id="benefit-search" type="search" data-filter="query" value="' + esc(f.query) + '" placeholder="搜地点、城市、别名或标签" autocomplete="off" spellcheck="false">' +
              '<kbd aria-hidden="true">/</kbd>' +
            '</div>' +
            '<div class="filter-tools">' +
              '<button class="month-toggle-btn' + (monthActive ? ' is-active' : '') + '" type="button" data-action="benefit-month-toggle" aria-pressed="' + (monthActive ? 'true' : 'false') + '">' + esc(monthToggleText) + '</button>' +
              '<button class="filter-toggle" id="benefit-filter-toggle" type="button" data-action="benefit-filter-toggle" aria-expanded="' + (filterOpen ? 'true' : 'false') + '" aria-controls="benefit-filter-panel"><span class="filter-toggle-label">' + esc(filterToggleText) + '</span></button>' +
              '<label class="ledger-sort-mobile" for="ledger-sort"><span class="visually-hidden">排序权益明细</span><select id="ledger-sort" data-ledger-sort>' + sortOptionsHTML + '</select></label>' +
              '<div class="filter-chips" id="benefit-filter-chips" role="group" aria-label="已选筛选条件">' + benefitFilterChipsHTML(filterEntries) + '</div>' +
            '</div>' +
          '</section>' +
          quickChipsHTML() +
          '<div class="filter-grid" id="benefit-filter-panel">' +
            '<div class="field"><label for="filter-city">城市</label><select id="filter-city" data-filter="city">' + cityOpts + '</select></div>' +
            '<div class="field"><label for="filter-grade">等级</label><select id="filter-grade" data-filter="grade">' + gradeOpts + '</select></div>' +
            '<div class="field"><label for="filter-category">类别</label><select id="filter-category" data-filter="category">' + catOpts + '</select></div>' +
            '<div class="field"><label for="filter-benefit">权益类型</label><select id="filter-benefit" data-filter="benefit">' + benefitOpts + '</select></div>' +
            '<div class="field"><label for="filter-status">使用状态</label><select id="filter-status" data-filter="status">' + statusOpts + '</select></div>' +
            '<div class="field"><label for="filter-bookable">预约要求</label><select id="filter-bookable" data-filter="bookable">' + bookableOpts + '</select></div>' +
          '</div>' +
          '<p id="benefit-announcer" class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">' + esc(benefitAnnouncerText(initialCount)) + '</p>' +
          '<section id="benefit-results" aria-label="筛选结果">' + renderBenefitResults() + '</section>' +
          '<div class="scope-strip">' +
            icon('info') +
            '<p><strong>口径提示：</strong>这里收录按最新签约资源整理的 ' + ATTRACTIONS.length + ' 项年卡权益、' + FREE_SPOTS.length + ' 处年卡之外的免费开放地点与 ' + PAID_SPOTS.length + ' 处付费参考地点（参考清单，非年卡权益，票价、开放、预约与收费以景区官方公告为准）。年卡使用进度、待用免费价值与回本只统计年卡权益；预约、场次、闭园与节假日规则请以「畅游西安 / 陕西旅游年票」官方小程序为准。</p>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  // ————————————————————— 行程手帖 —————————————————————————

  function planWarnParts(items) {
    var parts = [];
    var late = 0, quota = 0, expired = 0;
    items.forEach(function (it) {
      if (it.reservation.status === 'late') late += 1;
      if (it.quotaWarning) quota += 1;
      if (it.expiredWarning) expired += 1;
    });
    if (late) parts.push(late + ' 处已过预约截止日');
    if (quota) parts.push(quota + ' 处可用次数已用完');
    if (expired) parts.push(expired + ' 处行程日在卡片有效期之外');
    return parts;
  }

  function planCardHTML(entry, today) {
    var plan = entry.plan;
    var summary = entry.summary;
    var parts = dateParts(plan.date);
    var cls = 'plan-card' + (summary.isPast ? ' plan-card--past' : '') + (ui.highlightPlan === plan.id ? ' is-highlight' : '');
    var stopsHTML = '';
    summary.items.forEach(function (it, idx) {
      var a = it.attraction;
      var badge = reservationBadge(it);
      var freeOpen = isFreeOpen(a);
      var paidOpen = isPaidOpen(a);
      var detail = '';
      if (it.reservation.status === 'none') detail = '行程日期已过';
      else if (it.reservation.status === 'late') detail = it.reservation.text;
      else if (badge.label === '今天必须约') detail = '今天是预约截止日';
      else detail = it.reservation.text;
      stopsHTML +=
        '<li class="stop-item">' +
          '<span class="stop-dot" aria-hidden="true">' + (idx + 1) + '</span>' +
          '<div class="stop-info">' +
            '<span class="stop-name">' + esc(a.shortName || a.name) + '</span>' +
            '<span class="stop-meta">' + esc(a.city + ' · ' + a.area + ' · ' + a.category + (freeOpen ? ' · 免费开放地点' : (paidOpen ? ' · 付费参考地点' : ''))) + '</span>' +
            '<div class="stop-badges">' +
              '<span class="res-badge res-badge--' + badge.cls + '">' + badge.label + '</span>' +
              '<span class="res-detail">' + esc(detail) + '</span>' +
              (it.quotaWarning ? '<span class="stop-warning">可用次数已用完</span>' : '') +
              (it.expiredWarning ? '<span class="stop-warning">行程日在有效期之外</span>' : '') +
            '</div>' +
          '</div>' +
        '</li>';
    });
    if (!stopsHTML) {
      stopsHTML = '<li class="stop-item"><div class="stop-info"><span class="stop-meta">这条行程没有有效景点，请编辑或删除。</span></div></li>';
    }
    var warnParts = planWarnParts(summary.items);
    var warnText = summary.warningCount > 0
      ? (warnParts.length ? warnParts.join('；') : '有 ' + summary.warningCount + ' 项需要留意')
      : '';

    return (
      '<article class="' + cls + '" data-plan-id="' + esc(plan.id) + '" tabindex="-1" aria-label="行程：' + esc(plan.title) + '">' +
        '<div class="plan-date">' +
          '<span class="plan-month">' + parts.month + ' 月</span>' +
          '<span class="plan-day">' + parts.day + '</span>' +
          '<span class="plan-week">' + esc(parts.weekday) + '</span>' +
          '<span class="plan-countdown">' + countdownText(summary) + '</span>' +
        '</div>' +
        '<div class="plan-body">' +
          '<div class="plan-head">' +
            '<div>' +
              '<h3 class="plan-title">' + esc(plan.title) + '</h3>' +
              (plan.note ? '<p class="plan-note">' + esc(plan.note) + '</p>' : '') +
            '</div>' +
            '<div class="plan-actions">' +
              '<button class="btn btn--ghost" type="button" data-action="edit-plan" data-plan-id="' + esc(plan.id) + '">' + icon('edit') + '编辑</button>' +
              '<button class="btn btn--ghost" type="button" data-action="share-plan" data-plan-id="' + esc(plan.id) + '">' + icon('share') + '分享</button>' +
              '<button class="icon-btn icon-btn--danger" type="button" data-action="delete-plan" data-plan-id="' + esc(plan.id) + '" aria-label="删除行程「' + esc(plan.title) + '」" title="删除行程">' + icon('trash') + '</button>' +
            '</div>' +
          '</div>' +
          '<ol class="stop-line">' + stopsHTML + '</ol>' +
          '<div class="plan-foot">' +
            '<div class="plan-figures">' +
              '<div class="is-save"><span>预计省下</span><strong>¥' + money(summary.totalSave) + '</strong></div>' +
              '<div><span>卡内补差</span><strong>¥' + money(summary.totalCardCost) + '</strong></div>' +
              '<div><span>门市合计</span><strong>¥' + money(summary.totalGate) + '</strong></div>' +
            '</div>' +
            (warnText ? '<span class="plan-warning">' + esc(warnText) + '</span>' : '') +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function routeCardHTML(route) {
    var rs = routeStats(route);
    var daysHTML = '';
    route.days.forEach(function (day) {
      var stops = '';
      day.itemIds.forEach(function (id, idx) {
        var a = ATTR_BY_ID[id];
        if (!a) return;
        var u = Core.usageOf(a, state.visits);
        stops +=
          '<li class="route-stop">' +
            '<span class="stop-dot" aria-hidden="true">' + (idx + 1) + '</span>' +
            '<div class="route-stop-info">' +
              '<strong>' + esc(a.shortName || a.name) + '</strong>' +
              '<small>' + esc(a.area) + ' · ' + (a.cardPrice === 0 ? '免费 · 限 ' + a.limit + ' 次' : '卡内 ¥' + money(a.cardPrice) + ' · 限 ' + a.limit + ' 次') + (u.exhausted ? ' · 已用完' : '') + '</small>' +
            '</div>' +
          '</li>';
      });
      daysHTML +=
        '<div class="route-day">' +
          '<span class="route-day-label">' + esc(day.label) + '</span>' +
          '<ol class="route-stops">' + stops + '</ol>' +
        '</div>';
    });
    return (
      '<article class="route-card" aria-label="灵感路线：' + esc(route.title) + '">' +
        '<div class="route-top">' +
          '<span class="route-city">' + esc(route.city) + '</span>' +
          '<span class="route-theme">' + esc(route.theme) + '</span>' +
        '</div>' +
        '<h3 class="route-title">' + esc(route.title) + '</h3>' +
        '<p class="route-summary">' + esc(route.summary) + '</p>' +
        '<div class="route-days">' + daysHTML + '</div>' +
        '<div class="route-foot">' +
          '<div class="route-value">' +
            '<span>预计省下 <strong>¥' + money(rs.save) + '</strong> · 卡内补差 ¥' + money(rs.card) + '</span>' +
            (rs.exhausted ? '<span class="route-warn">有 ' + rs.exhausted + ' 处权益已用尽，采用后可在行程里增减。</span>' : '') +
          '</div>' +
          '<button class="btn btn--primary" type="button" data-action="adopt-route" data-route-id="' + esc(route.id) + '">' + icon('calendar') + '采用路线</button>' +
        '</div>' +
      '</article>'
    );
  }

  function plansCalendarHTML(entries) {
    var today = Core.todayISO();
    var baseY = Number(today.slice(0, 4));
    var baseM = Number(today.slice(5, 7));
    var byDate = {};
    entries.all.forEach(function (en) {
      var d = en.plan.date;
      (byDate[d] = byDate[d] || []).push(en);
    });
    var monthsHTML = '';
    for (var i = 0; i < 3; i += 1) {
      var raw = baseM - 1 + i;
      var yy = baseY + Math.floor(raw / 12);
      var mm = (raw % 12) + 1;
      var days = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      var firstDow = new Date(Date.UTC(yy, mm - 1, 1)).getUTCDay();
      var offset = (firstDow + 6) % 7;
      var cells = '';
      for (var b = 0; b < offset; b += 1) cells += '<span class="cal-cell is-empty" aria-hidden="true"></span>';
      for (var d = 1; d <= days; d += 1) {
        var iso = yy + '-' + pad2(mm) + '-' + pad2(d);
        var plans = byDate[iso] || [];
        var isToday = iso === today;
        if (plans.length) {
          var titles = plans.map(function (p) { return p.plan.title; }).join('、');
          cells += '<button type="button" class="cal-cell cal-day has-plan' + (isToday ? ' is-today' : '') + '" data-action="go-plan" data-plan-id="' + esc(plans[0].plan.id) + '" aria-label="' + esc(mm + ' 月 ' + d + ' 日，' + plans.length + ' 条行程：' + titles) + '" title="' + esc(titles) + '"><span>' + d + '</span><i aria-hidden="true"></i></button>';
        } else {
          cells += '<span class="cal-cell cal-day' + (isToday ? ' is-today' : '') + '"' + (isToday ? ' aria-current="date"' : '') + '><span>' + d + '</span></span>';
        }
      }
      monthsHTML +=
        '<div class="cal-month" data-month="' + yy + '-' + pad2(mm) + '">' +
          '<h3 class="cal-title">' + yy + ' 年 ' + mm + ' 月</h3>' +
          '<div class="cal-grid cal-weekdays" aria-hidden="true"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>' +
          '<div class="cal-grid cal-days">' + cells + '</div>' +
        '</div>';
    }
    return (
      '<section class="calendar-section folio" aria-labelledby="calendar-title">' +
        '<div class="section-head">' +
          '<div><h2 class="section-title" id="calendar-title">未来三个月行程月历</h2><p class="section-sub">有行程的日子会点一枚金色印记，点日期直达对应行程。</p></div>' +
          '<span class="section-note">' + (entries.all.length ? '共 ' + entries.all.length + ' 条行程' : '暂无行程') + '</span>' +
        '</div>' +
        '<div class="calendar-grid">' + monthsHTML + '</div>' +
      '</section>'
    );
  }

  function renderTrips() {
    var today = Core.todayISO();
    var entries = summarizePlans();
    var plansHTML = '';

    if (!entries.all.length) {
      plansHTML =
        '<div class="empty-state empty-state--plans">' +
          '<span class="empty-seal" aria-hidden="true">程</span>' +
          '<h3>行程手帖还是空白的</h3>' +
          '<p>可以从下方 8 条灵感路线里挑一条改日期，也可以按自己的城市与偏好，从没用的权益里挑几处，写进下个周末。</p>' +
          '<button class="btn btn--primary" type="button" data-action="new-plan">' + icon('plus') + '新建第一条行程</button>' +
        '</div>';
    } else {
      plansHTML = '<div class="plan-list">';
      entries.all.forEach(function (entry) {
        plansHTML += planCardHTML(entry, today);
      });
      plansHTML += '</div>';
    }

    var routesHTML = '';
    ROUTES.forEach(function (route) {
      routesHTML += routeCardHTML(route);
    });

    return (
      '<div class="page">' +
        '<header class="page-head">' +
          '<div class="page-head-copy">' +
            '<p class="page-kicker">第 02 册 · 行程手帖</p>' +
            '<h1 class="page-title"><span class="title-seal" aria-hidden="true">程</span>行程手帖</h1>' +
            '<p class="page-lead">把想去的周末写下来。本册会按行程日倒推每处景点的最晚预约日，顺手算清卡内补差与预计省下。</p>' +
          '</div>' +
          '<div class="page-head-aside">' +
            '<button class="btn btn--primary" type="button" data-action="new-plan">' + icon('plus') + '新建行程</button>' +
            '<button class="btn btn--ghost" type="button" data-action="print-page">' + icon('print') + '打印行程</button>' +
          '</div>' +
        '</header>' +
        plansCalendarHTML(entries) +
        '<section class="plans-section" aria-labelledby="my-plans-title">' +
          '<div class="section-head">' +
            '<div><h2 class="section-title" id="my-plans-title">我的行程</h2><p class="section-sub">未来行程按日期由近到远，已结束的放在后面。</p></div>' +
            '<span class="section-note">' + (entries.all.length ? '共 ' + entries.all.length + ' 条 · 未来 ' + entries.future.length + ' 条' : '还没有行程') + '</span>' +
          '</div>' +
          plansHTML +
        '</section>' +
        '<section class="routes-section" aria-labelledby="routes-title">' +
          '<div class="section-head">' +
            '<div><h2 class="section-title" id="routes-title">灵感路线</h2><p class="section-sub">8 条按城市与主题整理的现成周末；采用后仍可改日期、换景点。</p></div>' +
            '<span class="section-note">两日路线会按天拆成两条行程</span>' +
          '</div>' +
          '<div class="route-grid">' + routesHTML + '</div>' +
        '</section>' +
        '<div class="scope-strip">' +
          icon('info') +
          '<p><strong>预约提醒怎么算：</strong>最晚预约日 = 行程日期 − 该景点标注的提前天数。今天还没过最晚日就是「来得及」，当天正好是截止日就是「今天必须约」，已经过了则是「已来不及」。这只是倒推提醒，真实场次与预约规则以官方小程序为准。</p>' +
        '</div>' +
      '</div>'
    );
  }

  // ————————————————————— 附近好去处 —————————————————————————
  function nearbyGeoSupported() {
    return !!(navigator.geolocation && typeof navigator.geolocation.getCurrentPosition === 'function');
  }

  function nearbyCenterPoint() {
    return Core.normalizePlacePoint(state.myLocation) || Core.normalizePlacePoint(ui.nearby.point) || Core.normalizePlacePoint(state.home) || null;
  }

  function nearbyCenterOrigin() {
    if (Core.normalizePlacePoint(state.myLocation)) return 'me';
    if (Core.normalizePlacePoint(ui.nearby.point)) return 'geo';
    if (Core.normalizePlacePoint(state.home)) return 'home';
    return '';
  }

  function nearbyItems(limit) {
    var center = nearbyCenterPoint();
    if (!center) return [];
    var items = [];
    ALL_SPOTS.forEach(function (a) {
      var c = COORDS[String(a.id)];
      if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number' || !isFinite(c.lng) || !isFinite(c.lat)) return;
      var km = Core.distanceKm(center, { lng: c.lng, lat: c.lat });
      if (km == null || !isFinite(km)) return;
      items.push({ a: a, km: km });
    });
    items.sort(function (x, y) { return (x.km - y.km) || (x.a.id - y.a.id); });
    return items.slice(0, limit || 20);
  }

  function nearbyRowHTML(item) {
    var a = item.a;
    var month = monthInfoFor(a);
    return (
      '<button type="button" class="nearby-row" data-action="open-attraction" data-id="' + a.id + '">' +
        '<span class="nearby-dist"><strong>' + esc(Core.formatDistance(item.km, false)) + '</strong><small>直线</small></span>' +
        '<span class="nearby-main">' +
          '<strong class="nearby-name">' + esc(a.name) + '</strong>' +
          '<span class="nearby-meta">' + ledgerTypeTag(a) + '<span>' + esc(a.city + ' · ' + a.area) + '</span>' + (month.highlight ? '<span class="season-flag">本月</span>' : '') + '</span>' +
        '</span>' +
        icon('arrow') +
      '</button>'
    );
  }

  function renderNearby() {
    var nb = ui.nearby;
    var center = nearbyCenterPoint();
    var origin = nearbyCenterOrigin();
    var items = center ? nearbyItems(20) : [];
    var statusText;
    if (nb.locating) statusText = '正在获取当前位置…';
    else if (nb.notice) statusText = nb.notice;
    else if (origin === 'me') statusText = '按「我的位置」由近到远排出前 20 处，距离为直线距离。';
    else if (origin === 'geo') statusText = '已定位，按当前位置由近到远排出前 20 处。';
    else if (origin === 'home') statusText = '暂未定位，先按家的位置由近到远排出前 20 处。';
    else statusText = '还没有位置。点下面定位，或者先去地图设家。';
    var listHTML;
    if (!items.length) {
      listHTML =
        '<div class="empty-state empty-state--soft">' +
          '<span class="empty-seal" aria-hidden="true">近</span>' +
          '<h3>' + (nb.locating ? '正在定位…' : '还没法排出附近地点') + '</h3>' +
          '<p>' + (nb.locating ? '请允许浏览器获取当前位置。' : '允许浏览器定位，或先去地图设一个「家」，就能看到离你最近的 20 处地点。') + '</p>' +
          '<div class="nearby-empty-actions">' +
            '<button class="btn btn--primary" type="button" data-action="nearby-locate">' + icon('locate') + '用当前位置找</button>' +
            '<button class="btn btn--ghost" type="button" data-action="go-set-home">' + icon('home') + '去地图设家</button>' +
          '</div>' +
        '</div>';
    } else {
      listHTML = '<div class="nearby-list">' + items.map(nearbyRowHTML).join('') + '</div>';
    }
    return (
      '<div class="page page--nearby">' +
        '<header class="page-head">' +
          '<div class="page-head-copy">' +
            '<p class="page-kicker">第 05 册 · 附近</p>' +
            '<h1 class="page-title"><span class="title-seal" aria-hidden="true">近</span>附近好去处</h1>' +
            '<p class="page-lead">用当前定位或家的位置，把 ' + ALL_SPOTS.length + ' 处年卡权益与参考地点按直线距离排一排，先看身边值得去的。</p>' +
          '</div>' +
          '<div class="page-head-aside">' +
            '<button class="btn btn--ghost" type="button" data-action="nearby-locate">' + icon('locate') + (center ? '重新定位' : '定位附近') + '</button>' +
          '</div>' +
        '</header>' +
        '<section class="nearby-panel" aria-labelledby="nearby-title">' +
          '<div class="section-head">' +
            '<div><h2 class="section-title" id="nearby-title">离我最近 20 处</h2><p class="section-sub" id="nearby-status" role="status" aria-live="polite">' + esc(statusText) + '</p></div>' +
            '<span class="section-note">' + (center ? '直线距离 · 非导航路线' : '等待定位') + '</span>' +
          '</div>' +
          listHTML +
        '</section>' +
        '<div class="scope-strip">' + icon('info') +
          '<p><strong>距离怎么算：</strong>用本机坐标系换算后的坐标做直线距离估算，不是道路里程；出行前请以地图导航为准。定位只在本机使用与保存，不会上传。</p>' +
        '</div>' +
      '</div>'
    );
  }

  function locateNearby() {
    var nb = ui.nearby;
    if (nb.locating) return;
    nb.tried = true;
    if (!nearbyGeoSupported()) {
      nb.locating = false;
      nb.notice = '当前浏览器不支持定位，先去地图设家，或到权益清单浏览。';
      if (ui.currentRoute === 'nearby') render();
      return;
    }
    nb.locating = true;
    nb.notice = '';
    if (ui.currentRoute === 'nearby') render();
    var finish = function (ok, payload) {
      if (ui.currentRoute !== 'nearby') return;
      nb.locating = false;
      if (!ok) {
        nb.notice = geoErrorMessage(payload) + '可重试，或先去地图设家。';
        render();
        return;
      }
      var coords = payload && payload.coords ? payload.coords : null;
      var raw = coords ? Core.normalizePlacePoint({ lng: coords.longitude, lat: coords.latitude }) : null;
      var pt = raw ? Core.wgs84ToGcj02(raw) : null;
      if (!pt) {
        nb.notice = '定位结果无效，可重试或先去地图设家。';
        render();
        return;
      }
      state.myLocation = pt;
      saveState();
      nb.point = pt;
      nb.notice = '';
      render();
    };
    try {
      navigator.geolocation.getCurrentPosition(
        function (pos) { finish(true, pos); },
        function (err) { finish(false, err); },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    } catch (e) {
      finish(false, null);
    }
  }

  function enterNearby() {
    var nb = ui.nearby;
    var me = Core.normalizePlacePoint(state.myLocation);
    if (me) {
      nb.point = me;
      nb.notice = '';
      return;
    }
    if (nb.point || nb.locating || nb.tried) return;
    locateNearby();
  }

  // ————————————————————— 我的行囊 —————————————————————————

  function idMountainsHTML() {
    return (
      '<svg class="id-mountains" viewBox="0 0 360 104" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
        '<path d="M0 96 48 62l34 18 44-38 38 30 40-22 42 34 42-20 72 32v8H0Z" fill="#061713" opacity="0.55"/>' +
        '<path d="M0 96 48 62l34 18 44-38 38 30 40-22 42 34 42-20 72 32" fill="none" stroke="#D8A33E" stroke-width="1" stroke-opacity="0.55" stroke-linejoin="round"/>' +
        '<path d="M114 52l12-10 10 8M218 44l12 8 10-6" fill="none" stroke="#EBC97F" stroke-width="0.8" stroke-opacity="0.4"/>' +
        '<circle cx="306" cy="26" r="15" fill="#D8A33E" opacity="0.32"/>' +
      '</svg>'
    );
  }

  function mapSettingsHTML() {
    var cs = mapCredentialState();
    var statusText = cs.source === 'override' ? '已配置 · 来自本机浏览器设置' : (cs.source === 'file' ? '已配置 · 来自本机配置文件' : '未配置 · 地图页会提示配置');
    var placeholder = cs.creds ? '已保存，如需更换请重新填写两项' : '粘贴高德 Web 端（JS API）Key';
    var placeholder2 = cs.creds ? '已保存，如需更换请重新填写两项' : '粘贴安全密钥 securityJsCode';
    return (
      '<section class="paper-panel map-settings-panel" id="me-map-settings" aria-labelledby="map-settings-title">' +
        '<div class="section-head">' +
          '<div><h2 class="section-title" id="map-settings-title">地图设置</h2><p class="section-sub">内嵌地图由高德提供，只有打开地图页时才联网加载；Key 与安全密钥只保存在本机浏览器。</p></div>' +
          '<span class="section-note map-settings-status" id="map-settings-status" data-source="' + esc(cs.source) + '">' + esc(statusText) + '</span>' +
        '</div>' +
        '<form class="settings-form map-settings-form" data-form="map-settings" id="map-settings-form" novalidate>' +
          '<div class="settings-row">' +
            '<div class="field">' +
              '<label for="map-key">高德 Web 端（JS API）Key</label>' +
              '<input id="map-key" name="key" type="password" autocomplete="off" maxlength="256" value="" placeholder="' + esc(placeholder) + '">' +
            '</div>' +
            '<div class="field">' +
              '<label for="map-secret">安全密钥 securityJsCode</label>' +
              '<input id="map-secret" name="securityJsCode" type="password" autocomplete="off" maxlength="256" value="" placeholder="' + esc(placeholder2) + '">' +
            '</div>' +
          '</div>' +
          '<p class="field-help">两项都填写并保存后，地图页会优先使用这里的本机浏览器设置（localStorage 键 <code>' + MAP_STORAGE_KEY + '</code>）；点「清除本机填写」可恢复读取 assets/map-config.js。备份文件不包含这两项，也不要把它写在公开仓库或发给别人。assets/map-config.js 中预填的是本机凭据，分享前请把其中两个字符串替换为空字符串或自己的 Key（保持文件存在，不要删除），并到高德控制台重置。</p>' +
          '<p class="form-error" id="map-settings-error" role="alert" tabindex="-1" hidden></p>' +
          '<div class="form-actions">' +
            '<button class="btn btn--primary" type="submit">' + icon('check') + '保存地图设置</button>' +
            (cs.source === 'override' ? '<button class="btn btn--danger-ghost" type="button" data-action="map-clear-settings">' + icon('trash') + '清除本机填写</button>' : '') +
            '<span class="form-hint">不会写入备份 · 地图页才联网</span>' +
          '</div>' +
        '</form>' +
      '</section>'
    );
  }

  function timelineTypeOf(a) {
    if (isFreeOpen(a)) return 'free';
    if (isPaidOpen(a)) return 'paid';
    return 'card';
  }

  function timelineFilteredVisits(allVisits) {
    var q = String(ui.timelineQuery || '').trim().toLowerCase();
    var type = ui.timelineType || 'all';
    return allVisits.filter(function (v) {
      var a = ATTR_BY_ID[v.attractionId];
      if (!a) return false;
      if (type !== 'all' && timelineTypeOf(a) !== type) return false;
      if (!q) return true;
      var hay = [
        a.name, a.shortName || '', a.city || '', a.area || '',
        v.date || '', v.note || '',
        isFreeOpen(a) ? '免费开放地点' : (isPaidOpen(a) ? '付费参考地点' : '年卡权益')
      ].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function timelineItemHTML(v) {
    var a = ATTR_BY_ID[v.attractionId];
    if (!a) return '';
    var p = dateParts(v.date);
    var freeOpen = isFreeOpen(a);
    var paidOpen = isPaidOpen(a);
    var referenceOpen = freeOpen || paidOpen;
    var save = referenceOpen ? 0 : Core.round2(a.gatePrice - a.cardPrice);
    var metaLine = freeOpen
      ? (v.date + ' ' + p.weekday + ' · ' + a.city + ' · ' + a.area + ' · 免费开放地点（非年卡）')
      : (paidOpen
        ? (v.date + ' ' + p.weekday + ' · ' + a.city + ' · ' + a.area + ' · 付费参考地点（非年卡） · 参考门票 ¥' + money(a.gatePrice))
        : (v.date + ' ' + p.weekday + ' · ' + a.city + ' · ' + a.area + ' · 门票 ¥' + money(a.gatePrice) + (a.cardPrice === 0 ? ' · 免费权益' : ' · 卡内 ¥' + money(a.cardPrice))));
    var saveBadge = freeOpen ? '<span class="tl-save tl-save--free">免费开放地点</span>' : (paidOpen ? '<span class="tl-save tl-save--free">付费参考地点</span>' : '<span class="tl-save">' + signedMoney(save) + '</span>');
    return (
      '<div class="timeline-item">' +
        '<div class="tl-date" aria-hidden="true"><strong>' + p.day + '</strong><span>' + p.month + '月 ' + esc(p.weekday) + '</span></div>' +
        '<div class="tl-body">' +
          '<div class="tl-head">' +
            '<strong>' + esc(a.shortName || a.name) + '</strong>' +
            '<div class="tl-head-right">' +
              saveBadge +
              '<button class="icon-btn icon-btn--danger" type="button" data-action="delete-visit" data-visit-id="' + esc(v.id) + '" data-source="timeline" aria-label="删除 ' + esc(v.date) + ' 在' + esc(a.shortName || a.name) + '的' + (referenceOpen ? '到访' : '入园') + '记录" title="删除这条记录">' + icon('trash') + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="tl-meta">' + esc(metaLine) + '</div>' +
          (v.note ? '<div class="tl-note">' + esc(v.note) + '</div>' : '') +
        '</div>' +
      '</div>'
    );
  }

  function timelineBodyHTML(allVisits, filtered) {
    if (!allVisits.length) {
      return (
        '<div class="empty-state empty-state--soft">' +
          '<span class="empty-seal" aria-hidden="true">记</span>' +
          '<h3>还没有入园记录</h3>' +
          '<p>每次入园后在权益清单里点开对应景点，记下日期与一句备注；次数、省下的钱和回本进度都会自动更新。</p>' +
          '<button class="btn btn--primary" type="button" data-action="go-benefits">' + icon('search') + '去权益清单记第一笔</button>' +
        '</div>'
      );
    }
    if (!filtered.length) {
      return (
        '<div class="empty-state empty-state--soft timeline-empty-filter">' +
          '<span class="empty-seal" aria-hidden="true">寻</span>' +
          '<h3>没有符合条件的记录</h3>' +
          '<p>换个关键词或类型；搜索支持地点名称、城市、区县、日期与备注。</p>' +
          '<button class="btn btn--ghost" type="button" data-action="timeline-clear-filters">清空记录筛选</button>' +
        '</div>'
      );
    }
    return '<div class="timeline">' + filtered.map(timelineItemHTML).join('') + '</div>';
  }

  function timelineCountText(allVisits, filtered) {
    if (!allVisits.length) return '暂无记录';
    if (filtered.length === allVisits.length) return '共 ' + allVisits.length + ' 条';
    return '显示 ' + filtered.length + ' / 共 ' + allVisits.length + ' 条';
  }

  function syncTimelineUI() {
    var listEl = $('#timeline-list');
    if (!listEl) return;
    var allVisits = sortedVisits();
    var filtered = timelineFilteredVisits(allVisits);
    listEl.innerHTML = timelineBodyHTML(allVisits, filtered);
    var countEl = $('#timeline-count');
    if (countEl) countEl.textContent = timelineCountText(allVisits, filtered);
  }

  function statsVizHTML() {
    var monthMap = {};
    var cityMap = {};
    state.visits.forEach(function (v) {
      var a = ATTR_BY_ID[v.attractionId];
      if (!a) return;
      var mk = String(v.date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(mk)) monthMap[mk] = (monthMap[mk] || 0) + 1;
      cityMap[a.city] = (cityMap[a.city] || 0) + 1;
    });
    var months = Object.keys(monthMap).sort().slice(-6);
    var maxMonth = 0;
    months.forEach(function (mk) { if (monthMap[mk] > maxMonth) maxMonth = monthMap[mk]; });
    var monthBars = months.map(function (mk) {
      var c = monthMap[mk];
      var pct = maxMonth ? Math.max(8, Math.round(c / maxMonth * 100)) : 0;
      return '<li class="viz-bar-row"><span class="viz-bar-label">' + esc(mk) + '</span><span class="viz-bar-track"><i style="width:' + pct + '%"></i></span><strong>' + c + '</strong></li>';
    }).join('');
    var cityRows = CITIES.map(function (c) {
      return { name: c.name, count: cityMap[c.name] || 0 };
    }).filter(function (r) { return r.count > 0; }).sort(function (a, b) {
      return b.count - a.count || a.name.localeCompare(b.name);
    });
    var cityMax = 0;
    cityRows.forEach(function (r) { if (r.count > cityMax) cityMax = r.count; });
    var cityBars = cityRows.map(function (r) {
      var pct = cityMax ? Math.max(8, Math.round(r.count / cityMax * 100)) : 0;
      return '<li class="viz-bar-row"><span class="viz-bar-label">' + esc(r.name) + '</span><span class="viz-bar-track"><i style="width:' + pct + '%"></i></span><strong>' + r.count + '</strong></li>';
    }).join('');
    var empty = !state.visits.length;
    return (
      '<section class="paper-panel viz-panel" aria-labelledby="viz-title">' +
        '<div class="section-head">' +
          '<div><h2 class="section-title" id="viz-title">足迹一览</h2><p class="section-sub">按你记录的入园与到访统计；月度最近 6 个有记录的月份，城市覆盖 ' + cityRows.length + ' / ' + CITIES.length + ' 城。</p></div>' +
          '<span class="section-note">共 ' + state.visits.length + ' 条</span>' +
        '</div>' +
        (empty
          ? '<p class="viz-empty">还没有入园记录，记下第一笔后这里会出现月度柱状图与城市足迹。</p>'
          : '<div class="viz-grid">' +
              '<div class="viz-block"><h3 class="viz-title">月度到访</h3><ul class="viz-bars" id="viz-months">' + monthBars + '</ul></div>' +
              '<div class="viz-block"><h3 class="viz-title">城市足迹</h3><ul class="viz-bars viz-bars--city" id="viz-cities">' + cityBars + '</ul></div>' +
            '</div>') +
      '</section>'
    );
  }

  function wantedPanelHTML() {
    var items = favoriteIds.map(function (id) { return ATTR_BY_ID[id]; }).filter(Boolean);
    var listHTML;
    if (!items.length) {
      listHTML = '<p class="muted-line">还没有标记想去的地点。在任意景点详情里点「想去」，这里会替你收好。</p>';
    } else {
      listHTML = '<div class="wanted-list">' + items.map(function (a) {
        return '<button class="wanted-item" type="button" data-action="open-attraction" data-id="' + a.id + '">' +
          '<span class="wanted-item-main">' +
            '<span class="wanted-item-name">' + esc(a.shortName || a.name) + '</span>' +
            '<span class="wanted-item-meta">' + esc(a.city + ' · ' + a.area) + ' · ' + esc(ledgerTypeText(a)) + '</span>' +
          '</span>' +
          icon('arrow', 'wanted-item-go') +
        '</button>';
      }).join('') + '</div>';
    }
    return (
      '<section class="paper-panel wanted-panel" aria-labelledby="wanted-title">' +
        '<div class="section-head">' +
          '<div><h2 class="section-title" id="wanted-title">想去清单</h2><p class="section-sub">在景点详情里点「想去」即可收藏，只保存在本机。</p></div>' +
          '<span class="section-note" id="wanted-count">' + (items.length ? '共 ' + items.length + ' 处' : '暂无') + '</span>' +
        '</div>' +
        listHTML +
      '</section>'
    );
  }

  function renderMe() {
    var today = Core.todayISO();
    var stats = Core.getStats(ATTRACTIONS, state.visits, state.cardPrice);
    var info = getCardInfo(today);
    var visits = sortedVisits();
    var filteredVisits = timelineFilteredVisits(visits);

    var statusText = info.label;
    var remainingText = '—';
    if (info.activationDate) {
      if (info.status === 'active') remainingText = info.remaining + ' 天';
      else if (info.status === 'expired') remainingText = '0 天';
      else remainingText = '待激活';
    }

    var timelineHTML = '';
    if (visits.length) {
      timelineHTML =
        '<div class="timeline-tools">' +
          '<div class="search-box search-box--sm timeline-search">' +
            icon('search') +
            '<label class="visually-hidden" for="timeline-search">搜索入园记录</label>' +
            '<input class="search-input" id="timeline-search" type="search" value="' + esc(ui.timelineQuery || '') + '" placeholder="搜地点、城市、日期或备注" autocomplete="off" spellcheck="false">' +
          '</div>' +
          '<label class="timeline-type" for="timeline-filter">' +
            '<span class="visually-hidden">按记录类型筛选</span>' +
            '<select id="timeline-filter" data-timeline-filter>' +
              '<option value="all"' + ((!ui.timelineType || ui.timelineType === 'all') ? ' selected' : '') + '>全部类型</option>' +
              '<option value="card"' + (ui.timelineType === 'card' ? ' selected' : '') + '>年卡权益</option>' +
              '<option value="free"' + (ui.timelineType === 'free' ? ' selected' : '') + '>免费开放地点</option>' +
              '<option value="paid"' + (ui.timelineType === 'paid' ? ' selected' : '') + '>付费参考地点</option>' +
            '</select>' +
          '</label>' +
        '</div>' +
        '<div id="timeline-list">' + timelineBodyHTML(visits, filteredVisits) + '</div>';
    } else {
      timelineHTML = '<div id="timeline-list">' + timelineBodyHTML(visits, filteredVisits) + '</div>';
    }

    var msgHTML = '';
    if (ui.importMessage) {
      msgHTML = '<div class="backup-message is-' + esc(ui.importMessage.type) + '" role="status">' + esc(ui.importMessage.text) + '</div>';
    }

    var netCls = stats.netGain > 0 ? ' is-positive' : (stats.netGain < 0 ? ' is-negative' : '');
    var savedCls = stats.totalSaved > 0 ? ' is-positive' : '';

    return (
      '<div class="page">' +
        '<header class="page-head">' +
          '<div class="page-head-copy">' +
            '<p class="page-kicker">第 04 册 · 我的行囊</p>' +
            '<h1 class="page-title"><span class="title-seal" aria-hidden="true">囊</span>我的行囊</h1>' +
            '<p class="page-lead">激活日期、卡价与入园记录都收在这里。数据只留在这台设备的浏览器里，换设备前记得导出备份。</p>' +
          '</div>' +
        '</header>' +
        '<div class="me-top-grid">' +
          '<section class="id-card" aria-label="持卡人信息">' +
            idMountainsHTML() +
            '<div class="id-card-head"><span class="id-brand">' + esc(META.brand) + ' · 关中平原主题卡</span><span class="id-edition">' + esc(META.edition) + '</span></div>' +
            '<div class="id-label">持卡人</div>' +
            '<div class="id-name">' + esc(state.nickname || '未署名旅人') + '</div>' +
            '<span class="status-pill status-pill--' + info.status + '"><i aria-hidden="true"></i>' + esc(statusText) + '</span>' +
            '<p class="id-status-line">' + esc(info.line) + '</p>' +
            '<dl class="id-dates">' +
              '<div><dt>激活日</dt><dd>' + esc(info.activationDate || '未设置') + '</dd></div>' +
              '<div><dt>到期日</dt><dd>' + esc(info.expiryDate || '—') + '</dd></div>' +
              '<div><dt>剩余</dt><dd>' + esc(remainingText) + '</dd></div>' +
            '</dl>' +
          '</section>' +
          '<section class="paper-panel settings-panel" aria-labelledby="settings-title">' +
            '<div class="section-head">' +
              '<div><h2 class="section-title" id="settings-title">手帖设置</h2><p class="section-sub">填上激活日，有效期与记录校验才会开始工作。</p></div>' +
            '</div>' +
            '<form class="settings-form" data-form="settings" id="settings-form" novalidate>' +
              '<div class="settings-row">' +
                '<div class="field">' +
                  '<label for="settings-activation">激活日期 <span class="label-hint">选填，可后补</span></label>' +
                  '<input id="settings-activation" name="activationDate" type="date" value="' + esc(state.activationDate || '') + '">' +
                '</div>' +
                '<div class="field">' +
                  '<label for="settings-card-price">实际卡价（元） <span class="label-hint">用于算回本</span></label>' +
                  '<input id="settings-card-price" name="cardPrice" type="number" inputmode="decimal" min="1" max="100000" step="0.01" value="' + esc(String(state.cardPrice)) + '" required>' +
                '</div>' +
                '<div class="field field--full">' +
                  '<label for="settings-nickname">称呼 <span class="label-hint">选填，最多 20 字</span></label>' +
                  '<input id="settings-nickname" name="nickname" type="text" maxlength="20" autocomplete="nickname" value="' + esc(state.nickname) + '" placeholder="这本手帖写给谁，例如：老张">' +
                '</div>' +
              '</div>' +
              '<p class="field-help">有效期自激活日起 365 天（含激活日），到期日 = 激活日 + 364 天。目录参考市场价 ¥' + money(META.cardPrice) + '、面价 ¥' + money(META.facePrice) + '，请按你的实际购卡价填写。留空激活日不会阻止记录，但会少一层有效期校验。</p>' +
              '<p class="form-error" id="settings-error" role="alert" tabindex="-1" hidden></p>' +
              '<div class="form-actions">' +
                '<button class="btn btn--primary" type="submit">' + icon('check') + '保存设置</button>' +
                '<span class="form-hint">只保存在本机浏览器</span>' +
              '</div>' +
            '</form>' +
          '</section>' +
        '</div>' +
        mapSettingsHTML() +
        '<section aria-labelledby="ledger-title">' +
          '<div class="section-head">' +
            '<div><h2 class="section-title" id="ledger-title">漫游总账</h2><p class="section-sub">按你手动记录的每次入园估算，不代表官方核销数据。</p></div>' +
            '<span class="section-note">卡价 ¥' + money(state.cardPrice) + ' · 记录 ' + stats.totalVisits + ' 次</span>' +
          '</div>' +
          '<div class="stat-ledger">' +
            '<div class="stat-cell"><span>累计省下</span><strong class="' + savedCls.trim() + '">¥' + money(stats.totalSaved) + '</strong><small>门市合计 ¥' + money(stats.totalGate) + ' · 已用卡内 ¥' + money(stats.totalCardPaid) + '</small></div>' +
            '<div class="stat-cell"><span>净收益</span><strong class="' + netCls.trim() + '">' + signedMoney(stats.netGain) + '</strong><small>累计省下 − 卡价 ¥' + money(state.cardPrice) + '</small></div>' +
            '<div class="stat-cell"><span>回本率</span><strong>' + stats.recoveryPct + '%</strong><small>累计省下 ÷ 卡价，上限 999%</small></div>' +
            '<div class="stat-cell"><span>待用免费价值</span><strong>¥' + money(stats.remainingFreeValue) + '</strong><small>还剩 ' + stats.freeRemainingUses + ' 次免费权益 · 足迹 ' + stats.visitedUnique + ' 处</small></div>' +
          '</div>' +
        '</section>' +
        statsVizHTML() +
        wantedPanelHTML() +
        '<div class="me-columns">' +
          '<section class="paper-panel timeline-panel" aria-labelledby="timeline-title">' +
            '<div class="section-head">' +
              '<div><h2 class="section-title" id="timeline-title">入园记录</h2><p class="section-sub">按入园日期倒序排列，可删除记错或重复的记录。</p></div>' +
              '<span class="section-note" id="timeline-count">' + esc(timelineCountText(visits, filteredVisits)) + '</span>' +
            '</div>' +
            timelineHTML +
          '</section>' +
          '<section class="paper-panel backup-panel" aria-labelledby="backup-title">' +
            '<div class="section-head">' +
              '<div><h2 class="section-title" id="backup-title">行囊备份</h2><p class="section-sub">换设备、清浏览器缓存前，先导出一份 JSON 备份。</p></div>' +
            '</div>' +
            '<div class="backup-actions">' +
              '<button class="btn btn--primary" type="button" data-action="export-data">' + icon('download') + '导出备份</button>' +
              '<button class="btn btn--ghost" type="button" data-action="import-data">' + icon('upload') + '导入备份</button>' +
              '<button class="btn btn--danger-ghost" type="button" data-action="reset-data">' + icon('trash') + '清空全部数据</button>' +
            '</div>' +
            '<input id="import-file" type="file" accept=".json,application/json" class="visually-hidden" tabindex="-1" aria-hidden="true">' +
            msgHTML +
            '<ul class="backup-notes">' +
              '<li>记录存在浏览器 localStorage（键名 <code>guanzhong-roam-v1</code>），不上传服务器，也不跨设备同步；家的位置与我的位置也只保存在本机。</li>' +
              '<li>备份文件含设置、入园/到访记录、全部行程（含免费开放地点与付费参考地点站点），以及你设置过的家的位置与我的位置（如有）；不含地图 Key 与安全密钥。分享备份前请留意其中的位置信息。导入成功会替换当前内容，文件有问题时原记录保持不动。</li>' +
              '<li>直接双击 index.html 与通过本地服务器打开属于不同存储位置，数据不互通，迁移请用导出 / 导入。</li>' +
              '<li>清空需要连续确认两次，且无法撤销；操作前建议先导出备份。</li>' +
            '</ul>' +
          '</section>' +
        '</div>' +
        '<section class="paper-panel scope-panel" aria-labelledby="scope-title">' +
          '<h2 class="section-title" id="scope-title">数据口径与版本</h2>' +
          '<dl class="scope-list">' +
            '<div><dt>权益目录</dt><dd>按最新签约资源整理的 ' + ATTRACTIONS.length + ' 项年卡权益 + ' + FREE_SPOTS.length + ' 处免费开放地点 + ' + PAID_SPOTS.length + ' 处付费参考地点（非年卡参考）· 目录版本 ' + esc(META.catalogVersion) + ' · 核对日期 ' + esc(META.checkedAt) + '</dd></div>' +
            '<div><dt>运营方</dt><dd>' + esc(META.operator) + '</dd></div>' +
            '<div><dt>参考卡价</dt><dd>市场参考价 ¥' + money(META.cardPrice) + ' / 面价 ¥' + money(META.facePrice) + '，以你实际购卡渠道为准</dd></div>' +
            '<div><dt>有效期</dt><dd>激活日起 ' + META.validDays + ' 天（含激活日）；入园记录须在激活日至到期日之间</dd></div>' +
            '<div><dt>主要来源</dt><dd><a href="' + esc(META.sourceUrl) + '" target="_blank" rel="noopener noreferrer">畅游西安 · 年票专区（公开页面）</a></dd></div>' +
            '<div><dt>地图服务</dt><dd>高德地图 JS API 2.0 · 只在打开「漫游地图」时联网加载；年卡坐标来自高德 POI 检索，免费开放地点与付费参考地点为近似参考坐标；进入地图后由浏览器自动实时定位（换算为高德坐标），「家」由你在地图上点选；Key 与安全密钥只保存在本机（assets/map-config.js 或本机浏览器设置），不写入导出备份</dd></div>' +
            '<div><dt>备份格式</dt><dd><code>schemaVersion: 1</code> · 本地存储键 <code>guanzhong-roam-v1</code> · 手册版本 2027.3</dd></div>' +
          '</dl>' +
          '<p class="scope-disclaimer">' + esc(META.disclaimer) + '</p>' +
          '<p class="scope-disclaimer">漫游总账、累计省下、回本率与待用免费价值只统计 100 项年卡权益；免费开放地点与付费参考地点到访仅作足迹记录，不计入年卡次数、回本与待用免费价值。</p>' +
          '<p class="scope-disclaimer">所有金额与次数只基于你在这本手帖里的手动记录，不代表官方核销数据；景区临时闭园、演出场次、节假日加价与预约规则，请出发前在官方小程序再次确认。</p>' +
        '</section>' +
      '</div>'
    );
  }

  // ————————————————————— 漫游地图：凭据与本机设置 ————————————————————

  function readMapOverride() {
    try {
      var raw = window.localStorage.getItem(MAP_STORAGE_KEY);
      if (!raw) return null;
      return Core.normalizeMapCredentials(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }

  function mapCredentialState() {
    var override = readMapOverride();
    var file = Core.normalizeMapCredentials(FILE_MAP_CONFIG);
    var creds = Core.pickMapCredentials(override, FILE_MAP_CONFIG);
    var source = 'none';
    if (creds) source = override ? 'override' : (file ? 'file' : 'none');
    return { source: source, creds: creds };
  }

  function saveMapOverride(creds) {
    try {
      window.localStorage.setItem(MAP_STORAGE_KEY, JSON.stringify({ key: creds.key, securityJsCode: creds.securityJsCode }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function handleSaveMapSettings(form) {
    setFormError('map-settings-error', '');
    var keyEl = form.querySelector('#map-key') || form.querySelector('[name="key"]');
    var secEl = form.querySelector('#map-secret') || form.querySelector('[name="securityJsCode"]');
    var creds = Core.normalizeMapCredentials({
      key: keyEl ? keyEl.value : '',
      securityJsCode: secEl ? secEl.value : ''
    });
    if (!creds) {
      setFormError('map-settings-error', '请同时填写 Key 与安全密钥（两项都不能为空）。');
      return;
    }
    if (!saveMapOverride(creds)) {
      setFormError('map-settings-error', '浏览器禁止本地存储，无法保存地图设置；可用 assets/map-config.js 配置。');
      return;
    }
    render();
    focusMain();
    toast('地图设置已保存');
  }

  function clearMapSettings() {
    confirmAction({
      title: '清除本机填写的地图设置？',
      message: '将删除保存在这台浏览器里的高德 Key 与安全密钥，改为读取 assets/map-config.js。入园记录、行程与备份文件不受影响。',
      confirmLabel: '清除本机填写',
      cancelLabel: '保留',
      danger: true,
      mark: '清'
    }).then(function (yes) {
      if (!yes) return;
      var ok = true;
      try { window.localStorage.removeItem(MAP_STORAGE_KEY); } catch (e) { ok = false; }
      if (ui.currentRoute === 'me') {
        render();
        focusMain();
      }
      toast(ok ? '已清除本机填写，恢复读取本机配置文件' : '浏览器禁止本地存储，未能清除本机填写', ok ? undefined : 'error');
    });
  }

  // ————————————————————— 漫游地图：页面骨架与控制器 ————————————

  var mapCtl = {
    mounted: false,
    status: 'idle',
    error: null,
    map: null,
    amap: null,
    overlays: [],
    markers: [],
    cityMarkers: [],
    citySig: '',
    benefitItems: [],
    boundaries: [],
    token: 0,
    locateToken: 0,
    resizeHandler: null,
    stageHandler: null,
    lastPinClickAt: 0,
    legendAutoShowTimer: null,
    legendAutoHideTimer: null,
    legendAutoDone: false
  };
  var amapPromise = null;

  function ensureAMap(creds) {
    if (window.AMap && window.AMap.Map) return Promise.resolve(window.AMap);
    if (amapPromise) return amapPromise;
    amapPromise = new Promise(function (resolve, reject) {
      var settled = false;
      var script = document.createElement('script');
      var timer = null;
      function fail(code) {
        if (settled) return;
        settled = true;
        if (timer) window.clearTimeout(timer);
        if (script.parentNode) script.parentNode.removeChild(script);
        amapPromise = null;
        reject({ code: code });
      }
      window._AMapSecurityConfig = { securityJsCode: creds.securityJsCode };
      script.async = true;
      script.src = 'https://webapi.amap.com/maps?v=2.0&key=' + encodeURIComponent(creds.key);
      script.setAttribute('data-roam-amap', '1');
      script.onload = function () {
        if (settled) return;
        if (window.AMap && window.AMap.Map) {
          settled = true;
          if (timer) window.clearTimeout(timer);
          amapPromise = null;
          resolve(window.AMap);
        } else {
          fail('auth');
        }
      };
      script.onerror = function () {
        fail(navigator.onLine === false ? 'offline' : 'network');
      };
      timer = window.setTimeout(function () {
        fail(navigator.onLine === false ? 'offline' : 'timeout');
      }, AMAP_LOAD_TIMEOUT);
      document.head.appendChild(script);
    });
    return amapPromise;
  }

  function mapFocusActive() {
    return ui.mapView.mode === 'benefits' && !!ui.mapView.focus && !!Core.normalizePlacePoint(state.home);
  }

  function mapCandidates() {
    // 月份条件由 selectMapAttractions 统一过滤（参数 month 对应数据字段 bestMonths）。
    var list = ALL_SPOTS;
    if (mapFocusActive()) {
      var cm = currentMonth();
      list = list.filter(function (a) {
        if (cm === null || !spotSuitableInMonth(a, cm)) return false;
        var d = pinDistanceKm(a);
        return d != null && d <= 20;
      });
    }
    return list;
  }

  function renderMapPage() {
    var mv = ui.mapView;
    var cityCounts = {};
    ALL_SPOTS.forEach(function (a) { cityCounts[a.city] = (cityCounts[a.city] || 0) + 1; });
    var cityOpts = '<option value="全部"' + (mv.city === '全部' ? ' selected' : '') + '>全部城市</option>';
    CITIES.forEach(function (c) {
      cityOpts += '<option value="' + esc(c.name) + '"' + (mv.city === c.name ? ' selected' : '') + '>' + esc(c.name) + '（' + (cityCounts[c.name] || 0) + '）</option>';
    });
    var modes = [
      { key: 'benefits', label: '权益地图' },
      { key: 'trips', label: '行程地图' }
    ];
    var modeBtns = modes.map(function (m) {
      var on = mv.mode === m.key;
      return '<button type="button" class="map-mode-btn' + (on ? ' is-active' : '') + '" data-action="map-mode" data-mode="' + m.key + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + m.label + '</button>';
    }).join('');
    var filterOpen = !!mv.filtersOpen;
    var filterCount = mapPanelFilterCount(mv);
    return (
      '<div class="map-page" data-map-mode="' + esc(mv.mode) + '" data-filters-open="false">' +
        '<h1 class="visually-hidden">漫游地图</h1>' +
        '<div class="map-sheet">' +
          '<div class="map-toolbar" role="group" aria-label="地图工具条">' +
            '<div class="map-mode-switch" role="group" aria-label="地图模式">' + modeBtns + '</div>' +
            '<span class="map-toolbar-title" aria-hidden="true">漫游地图</span>' +
            '<div class="map-benefit-tools" id="map-benefit-tools"' + (mv.mode === 'benefits' ? '' : ' hidden') + '>' +
              '<div class="map-primary-filters">' +
                '<label class="map-select-wrap"><span class="visually-hidden">按城市筛选</span><select id="map-city" data-map-filter="city" aria-label="按城市筛选">' + cityOpts + '</select></label>' +
                '<div class="map-search-wrap">' +
                  icon('search') +
                  '<input id="map-search" type="search" autocomplete="off" placeholder="搜地点 / 城市 / 标签" aria-label="搜索地点" value="' + esc(mv.query) + '">' +
                '</div>' +
              '</div>' +
              '<button type="button" class="map-filter-toggle" data-action="map-filter-toggle" aria-expanded="' + (filterOpen ? 'true' : 'false') + '" aria-controls="map-filter-panel" aria-label="' + esc('筛选条件' + (filterCount ? '，已启用 ' + filterCount + ' 项' : '')) + '"><span class="map-filter-toggle-label">' + esc(mapFilterToggleText(filterOpen, filterCount)) + '</span></button>' +
              '<div class="map-filter-panel" id="map-filter-panel"' + (filterOpen ? '' : ' hidden') + '>' +
                '<label class="map-select-wrap"><span class="visually-hidden">等级</span><select id="map-filter-grade" data-map-filter="grade" aria-label="按等级筛选">' + gradeOptionsHTML(mv.grade) + '</select></label>' +
                '<label class="map-select-wrap"><span class="visually-hidden">类别</span><select id="map-filter-category" data-map-filter="category" aria-label="按类别筛选">' + categoryOptionsHTML(mv.category) + '</select></label>' +
                '<label class="map-select-wrap"><span class="visually-hidden">权益类型</span><select id="map-filter-benefit" data-map-filter="benefit" aria-label="按权益类型筛选">' + benefitOptionsHTML(mv.benefit) + '</select></label>' +
                '<label class="map-select-wrap"><span class="visually-hidden">使用状态</span><select id="map-filter-status" data-map-filter="status" aria-label="按使用状态筛选">' + statusOptionsHTML(mv.status) + '</select></label>' +
                '<label class="map-select-wrap"><span class="visually-hidden">预约要求</span><select id="map-filter-bookable" data-map-filter="bookable" aria-label="按预约要求筛选">' + bookableOptionsHTML(mv.bookable) + '</select></label>' +
                '<label class="map-select-wrap"><span class="visually-hidden">适宜月份</span><select id="map-filter-month" data-map-filter="month" aria-label="按适宜月份筛选">' + monthOptionsHTML(mv.month) + '</select></label>' +
              '</div>' +
            '</div>' +
            '<div class="map-trip-tools" id="map-trip-tools"' + (mv.mode === 'trips' ? '' : ' hidden') + '>' +
              '<label class="map-select-wrap"><span class="visually-hidden">选择行程</span><select id="map-plan-select" aria-label="选择行程"></select></label>' +
            '</div>' +
            '<div class="map-count" id="map-count" aria-live="polite">' + (mv.mode === 'benefits' ? '显示 ' + ALL_SPOTS.length + ' / ' + ALL_SPOTS.length + ' 处地点' : '行程地图') + '</div>' +
            '<button type="button" class="map-focus-chip" data-action="map-focus-toggle" aria-pressed="false" hidden>本月 · 近家 ≤20 km</button>' +
          '</div>' +
          '<div class="map-stage" id="map-stage">' +
            '<div class="map-canvas" id="map-canvas" role="region" aria-label="' + (mv.mode === 'trips' ? '高德地图 · 行程示意' : '高德地图 · 权益分布') + '"></div>' +
            '<div class="map-loading" id="map-loading" role="status"><span class="map-loading-seal" aria-hidden="true">图</span><p>正在展开地图…</p></div>' +
            '<div class="map-fallback" id="map-fallback" hidden></div>' +
            '<div class="map-empty" id="map-empty" hidden></div>' +
            '<div class="map-city-overview" id="map-city-overview" hidden></div>' +
            '<div class="map-dock" id="map-dock" role="group" aria-label="地图工具">' +
              '<div class="map-legend-wrap" id="map-legend-wrap" hidden>' +
                '<div class="map-legend" id="map-legend" role="region" aria-label="地图图例" hidden></div>' +
              '</div>' +
              '<div class="map-dock-actions">' +
                '<button type="button" class="map-legend-toggle map-icon-btn" data-action="map-legend-toggle" aria-label="图例" title="图例" aria-expanded="false" aria-controls="map-legend">' + icon('legend') + '</button>' +
                '<div class="map-home-wrap">' +
                  '<button type="button" class="map-place-btn map-icon-btn map-home-btn" data-action="map-home-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="map-home-menu" aria-pressed="false" aria-label="设置家" title="设置家">' + icon('home') + '</button>' +
                  '<div class="map-home-menu" id="map-home-menu" role="menu" aria-label="家的位置" hidden></div>' +
                '</div>' +
                '<button type="button" class="map-place-btn map-icon-btn map-locate-btn" data-action="map-locate" aria-pressed="false" aria-busy="false" aria-label="我的位置" title="我的位置">' + icon('locate') + '</button>' +
              '</div>' +
            '</div>' +
            '<div class="map-card" id="map-card" aria-live="polite" hidden></div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  // ————— 地图覆盖物与卡片 —————

  function mapStatusLabel(st) {
    return st === 'exhausted' ? '已用尽' : (st === 'visited' ? '已打卡' : '未打卡');
  }

  var MAP_PIN_SIZES = { '5a': 44, '4a': 36, '3a': 30, '2a': 26, 'a': 24, none: 24 };

  function pinDistanceKm(a) {
    var home = Core.normalizePlacePoint(state.home);
    var c = COORDS[String(a.id)];
    if (!home || !c) return null;
    return Core.distanceKm(home, { lng: c.lng, lat: c.lat });
  }

  function pinZIndex(season, status) {
    if (season && season.highlight) return 132;
    return status === 'exhausted' ? 118 : 120;
  }

  function spotHoursText(a) {
    if (a && a.openTime && a.closeTime) {
      if (a.openTime === '00:00' && a.closeTime === '24:00') return '全天开放';
      return a.openTime + '–' + a.closeTime;
    }
    if (a && typeof a.amapHours === 'string' && a.amapHours.trim()) return a.amapHours;
    return '以官方公告为准';
  }

  function mapTypeKey(a) {
    var type = spotTypeOf(a);
    if (type === 'paid') return 'paid';
    if (type === 'freeOpen') return 'free';
    if (type === 'discount') return 'discount';
    return 'card';
  }

  var MAP_PIN_CAT_ICONS = {
    '自然山水': 'mountain',
    '历史人文': 'historic',
    '亲子乐园': 'ferris',
    '主题乐园': 'ferris',
    '休闲度假': 'resort',
    '演艺演出': 'theater',
    '博物馆': 'museum',
    '冰雪运动': 'snow',
    '红色旅游': 'redflag',
    '街区': 'street',
    '公园': 'park',
    '图书馆': 'book',
    '美术馆': 'palette'
  };

  function mapPinIconKey(a) {
    var name = String(a && a.name || '');
    var tags = (a && a.tags) || [];
    if (name.indexOf('城墙') !== -1) return 'wall';
    if (name.indexOf('动物园') !== -1 || tags.indexOf('动物') !== -1) return 'zoo';
    if (tags.indexOf('海洋') !== -1) return 'ocean';
    return MAP_PIN_CAT_ICONS[a && a.category] || 'mountain';
  }

  function mapPinIconHTML(key) {
    return '<svg class="map-pin-cat map-pin-cat--' + key + '" aria-hidden="true" focusable="false"><use href="#i-cat-' + key + '"></use></svg>';
  }

  function mapPinHTML(a, status, season, distKm) {
    var gk = Core.gradeKey(a);
    var size = MAP_PIN_SIZES[gk] || 24;
    var freeOpen = isFreeOpen(a);
    var paidOpen = isPaidOpen(a);
    var referenceOpen = freeOpen || paidOpen;
    var typeKey = mapTypeKey(a);
    var iconKey = mapPinIconKey(a);
    var typeLabel = typeKey === 'paid' ? '付费参考地点' : (typeKey === 'free' ? '免费开放地点' : (typeKey === 'discount' ? '补贴票' : '免费权益'));
    var gradeLabel = (referenceOpen && gk === 'none') ? typeLabel : ((gk === 'none' ? '演艺' : gk.toUpperCase()) + ' · ' + typeLabel);
    var short = a.shortName || a.name;
    var seasonInfo = season || seasonInfoFor(a);
    var dist = distKm === undefined ? pinDistanceKm(a) : distKm;
    var distCompact = dist != null ? Core.formatDistance(dist, true) : '';
    var title = short + ' · ' + gradeLabel + ' · 推荐游玩：' + seasonInfo.text;
    if (distCompact) title += ' · 距家 ' + Core.formatDistance(dist, false);
    var cls = 'map-pin map-pin--grade-' + gk + ' map-pin--' + typeKey;
    if (status === 'visited') cls += ' map-pin--visited';
    if (status === 'exhausted') cls += ' map-pin--exhausted';
    if (seasonInfo.highlight) cls += ' is-season';
    if (ui.mapView && ui.mapView.justVisitedId === a.id) cls += ' is-just-visited';
    var statusHTML = status === 'visited'
      ? '<span class="map-pin-status" aria-hidden="true">✓</span>'
      : (status === 'exhausted'
        ? '<span class="map-pin-status" aria-hidden="true">×</span>'
        : '');
    return '<button type="button" class="' + cls + '" data-attraction-id="' + a.id + '" tabindex="-1" style="--pin-size:' + size + 'px" title="' + esc(title) + '" aria-label="' + esc(title) + '">' +
      '<span class="map-pin-label">' + esc(short) + '</span>' +
      '<span class="map-pin-body">' + mapPinIconHTML(iconKey) + statusHTML + '</span>' +
      (distCompact ? '<span class="map-pin-dist">' + esc(distCompact) + '</span>' : '') +
    '</button>';
  }

  function mapLegendHTML() {
    var hasHome = !!Core.normalizePlacePoint(state.home);
    return (
      '<div class="map-legend-row">' +
        '<span class="map-legend-label">颜色</span>' +
        '<span class="map-legend-item"><i class="map-legend-pin map-pin--card" aria-hidden="true"></i>年卡权益</span>' +
        '<span class="map-legend-item"><i class="map-legend-pin map-pin--discount" aria-hidden="true"></i>补贴票</span>' +
        '<span class="map-legend-item"><i class="map-legend-pin map-pin--free" aria-hidden="true"></i>免费开放地点</span>' +
        '<span class="map-legend-item"><i class="map-legend-pin map-pin--paid" aria-hidden="true"></i>付费参考地点</span>' +
      '</div>' +
      '<div class="map-legend-row">' +
        '<span class="map-legend-label">大小</span>' +
        '<span class="map-legend-item map-legend-grades" aria-label="图钉大小按等级递减：5A > 4A > 3A > 2A > A / 无"><b class="lg-grade lg-grade--5a" aria-hidden="true"></b><i aria-hidden="true">&gt;</i><b class="lg-grade lg-grade--4a" aria-hidden="true"></b><i aria-hidden="true">&gt;</i><b class="lg-grade lg-grade--3a" aria-hidden="true"></b><i aria-hidden="true">&gt;</i><b class="lg-grade lg-grade--2a" aria-hidden="true"></b><i aria-hidden="true">&gt;</i><b class="lg-grade lg-grade--a" aria-hidden="true"></b><i aria-hidden="true">/</i><b class="lg-grade lg-grade--none" aria-hidden="true"></b></span>' +
      '</div>' +
      '<div class="map-legend-row">' +
        '<span class="map-legend-label">状态</span>' +
        '<span class="map-legend-item"><i class="map-legend-flag map-legend-flag--unvisited" aria-hidden="true"></i>未打卡</span>' +
        '<span class="map-legend-item"><i class="map-legend-flag map-legend-flag--visited" aria-hidden="true">✓</i>已打卡</span>' +
        '<span class="map-legend-item"><i class="map-legend-flag map-legend-flag--exhausted" aria-hidden="true">×</i>已用尽（变淡）</span>' +
      '</div>' +
      '<div class="map-legend-row">' +
        '<span class="map-legend-label">本月</span>' +
        '<span class="map-legend-item"><i class="map-legend-ring" aria-hidden="true"></i>单圈金环 = 本月推荐</span>' +
      '</div>' +
      '<div class="map-legend-row">' +
        '<span class="map-legend-label">城市</span>' +
        '<span class="map-legend-item"><i class="map-legend-boundary" aria-hidden="true"></i>底图线条 = 城市边界（选城市时加深）</span>' +
      '</div>' +
      '<div class="map-legend-row">' +
        '<span class="map-legend-label">距家</span>' +
        '<span class="map-legend-item">' + (hasHome ? '图钉下方数字 = 距家直线距离' : '设置家后显示距家直线距离') + '</span>' +
      '</div>'
    );
  }

  function syncMapLegendUI(page) {
    if (!page) page = mainEl ? $('.map-page', mainEl) : null;
    if (!page) return;
    var wrap = $('#map-legend-wrap', page);
    var legend = $('#map-legend', page);
    var toggle = $('[data-action="map-legend-toggle"]', page);
    if (!wrap || !legend || !toggle) return;
    var hidden = !!legend.hidden;
    if (hidden) ui.mapView.legendOpen = false;
    var open = !!ui.mapView.legendOpen;
    wrap.hidden = hidden;
    toggle.hidden = hidden;
    wrap.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    var legendLabel = open ? '收起图例' : '图例';
    toggle.setAttribute('aria-label', legendLabel);
    toggle.title = legendLabel;
  }

  // A2：首次进入地图且未互动时，5 秒后自动展开图例，约 4 秒后自动收起。
  function clearLegendAutoTimers() {
    if (mapCtl.legendAutoShowTimer) {
      window.clearTimeout(mapCtl.legendAutoShowTimer);
      mapCtl.legendAutoShowTimer = null;
    }
    if (mapCtl.legendAutoHideTimer) {
      window.clearTimeout(mapCtl.legendAutoHideTimer);
      mapCtl.legendAutoHideTimer = null;
    }
  }

  function cancelLegendAuto(opts) {
    clearLegendAutoTimers();
    if (opts && opts.done) mapCtl.legendAutoDone = true;
  }

  function scheduleLegendAutoShow() {
    clearLegendAutoTimers();
    if (mapCtl.legendAutoDone) return;
    mapCtl.legendAutoShowTimer = window.setTimeout(function () {
      mapCtl.legendAutoShowTimer = null;
      if (!mapCtl.mounted || ui.currentRoute !== 'map' || mapCtl.status !== 'ready') return;
      if (ui.mapView.legendOpen || mapCtl.legendAutoDone) return;
      var legend = document.getElementById('map-legend');
      if (!legend || legend.hidden) return;
      mapCtl.legendAutoDone = true;
      ui.mapView.legendOpen = true;
      syncMapLegendUI();
      mapCtl.legendAutoHideTimer = window.setTimeout(function () {
        mapCtl.legendAutoHideTimer = null;
        if (!mapCtl.mounted || ui.currentRoute !== 'map' || mapCtl.status !== 'ready') return;
        if (!ui.mapView.legendOpen) return;
        ui.mapView.legendOpen = false;
        syncMapLegendUI();
      }, 4000);
    }, 5000);
  }

  function mapPanelFilterCount(mv) {
    var count = 0;
    if (mv.grade !== '全部') count += 1;
    if (mv.category !== '全部') count += 1;
    if (mv.benefit !== 'all') count += 1;
    if (mv.status !== 'all') count += 1;
    if (mv.bookable !== 'all') count += 1;
    if (mv.month !== 'all') count += 1;
    return count;
  }

  function mapFilterToggleText(open, count) {
    return (open ? '收起筛选' : '筛选') + (count ? ' · ' + count : '');
  }

  function syncMapFilterUI(page) {
    if (!page) page = mainEl ? $('.map-page', mainEl) : null;
    if (!page) return;
    var panel = $('#map-filter-panel', page);
    var toggle = $('[data-action="map-filter-toggle"]', page);
    if (!panel || !toggle) return;
    var mv = ui.mapView;
    var open = !!mv.filtersOpen;
    var count = mapPanelFilterCount(mv);
    page.setAttribute('data-filters-open', open ? 'true' : 'false');
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', '筛选条件' + (count ? '，已启用 ' + count + ' 项' : ''));
    var label = $('.map-filter-toggle-label', toggle);
    if (label) label.textContent = mapFilterToggleText(open, count);
    ['grade', 'category', 'benefit', 'status', 'bookable', 'month'].forEach(function (key) {
      var el = $('#map-filter-' + key, page);
      if (el && el.value !== mv[key]) el.value = mv[key];
    });
  }

  function attachMarkerClick(marker, id) {
    if (!marker || typeof marker.on !== 'function') return;
    marker.on('click', function (ev) {
      mapCtl.lastPinClickAt = Date.now();
      if (ev && typeof ev.stopPropagation === 'function') {
        try { ev.stopPropagation(); } catch (e) { /* ignore */ }
      }
      selectMapAttraction(Number(id), { pan: true });
    });
  }

  var CITY_BOUNDARY_STYLES = {
    normal: { strokeColor: '#5E746B', strokeWeight: 1.2, strokeOpacity: 0.38, fillColor: '#5E746B', fillOpacity: 0.03 },
    active: { strokeColor: '#1E2A24', strokeWeight: 2, strokeOpacity: 0.72, fillColor: '#2E6B5D', fillOpacity: 0.08 },
    dim: { strokeColor: '#5E746B', strokeWeight: 1, strokeOpacity: 0.16, fillColor: '#5E746B', fillOpacity: 0.015 }
  };

  function renderCityBoundaries() {
    var map = mapCtl.map;
    var AMap = mapCtl.amap;
    var bounds = window.ROAM_CITY_BOUNDS;
    if (!map || !AMap || typeof AMap.Polygon !== 'function' || !bounds || !bounds.cities) return;
    Object.keys(bounds.cities).forEach(function (city) {
      var entry = bounds.cities[city];
      if (!entry || !entry.rings) return;
      entry.rings.forEach(function (ring) {
        if (!ring || ring.length < 3) return;
        try {
          var polygon = new AMap.Polygon({
            path: ring,
            strokeColor: CITY_BOUNDARY_STYLES.normal.strokeColor,
            strokeWeight: CITY_BOUNDARY_STYLES.normal.strokeWeight,
            strokeOpacity: CITY_BOUNDARY_STYLES.normal.strokeOpacity,
            strokeStyle: 'solid',
            fillColor: CITY_BOUNDARY_STYLES.normal.fillColor,
            fillOpacity: CITY_BOUNDARY_STYLES.normal.fillOpacity,
            bubble: true,
            cursor: 'default',
            zIndex: 80,
            map: map,
            extData: { city: city, adcode: entry.adcode }
          });
          mapCtl.boundaries.push({ city: city, adcode: entry.adcode, polygon: polygon });
        } catch (e) { /* ignore */ }
      });
    });
  }

  function applyCityBoundaryStyle() {
    if (!mapCtl.boundaries.length) return;
    var mv = ui.mapView;
    var focusCity = mv.mode === 'benefits' && mv.city && mv.city !== '全部' ? mv.city : '';
    mapCtl.boundaries.forEach(function (item) {
      var style = !focusCity ? CITY_BOUNDARY_STYLES.normal : (item.city === focusCity ? CITY_BOUNDARY_STYLES.active : CITY_BOUNDARY_STYLES.dim);
      try { if (item.polygon && typeof item.polygon.setOptions === 'function') item.polygon.setOptions(style); } catch (e) { /* ignore */ }
    });
  }

  function syncCityBoundaries() {
    if (!mapCtl.map || !mapCtl.amap) return;
    if (!mapCtl.boundaries.length) renderCityBoundaries();
    applyCityBoundaryStyle();
  }

  function clearCityBoundaries() {
    mapCtl.boundaries.forEach(function (item) {
      try { if (item.polygon && typeof item.polygon.setMap === 'function') item.polygon.setMap(null); } catch (e) { /* ignore */ }
    });
    mapCtl.boundaries = [];
  }

  function clearCityOverview() {
    mapCtl.citySig = '';
    var canvas = document.getElementById('map-canvas');
    if (canvas) canvas.classList.remove('is-city-overview');
    var el = document.getElementById('map-city-overview');
    if (el) {
      el.hidden = true;
      el.innerHTML = '';
    }
  }

  function expandMapCity(city) {
    if (!city) return;
    if (Date.now() - (mapCtl.lastBubbleAt || 0) < 250) return;
    mapCtl.lastBubbleAt = Date.now();
    var map = mapCtl.map;
    var g = { count: 0, lng: 0, lat: 0 };
    (mapCtl.benefitItems || []).forEach(function (a) {
      if (a.city !== city) return;
      var c = COORDS[String(a.id)];
      if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number') return;
      g.count += 1;
      g.lng += c.lng;
      g.lat += c.lat;
    });
    var center = g.count ? [g.lng / g.count, g.lat / g.count] : null;
    ui.mapView.city = city;
    ui.mapView.focus = false;
    ui.mapView.selectedId = null;
    try {
      if (map && center && typeof map.setZoomAndCenter === 'function') map.setZoomAndCenter(9, center, !!reducedMotion);
    } catch (e1) { /* ignore */ }
    syncMapPage({ fit: true });
  }

  function syncCityOverview() {
    var map = mapCtl.map;
    var AMap = mapCtl.amap;
    if (!map || !AMap || ui.mapView.mode !== 'benefits' || typeof map.getBounds !== 'function') {
      clearCityOverview();
      return;
    }
    var zoom = typeof map.getZoom === 'function' ? Number(map.getZoom()) : 10;
    if (!(zoom <= 7)) {
      clearCityOverview();
      return;
    }
    var items = mapCtl.benefitItems || [];
    var groups = {};
    items.forEach(function (a) {
      var c = COORDS[String(a.id)];
      if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number' || !isFinite(c.lng) || !isFinite(c.lat)) return;
      var g = groups[a.city] || (groups[a.city] = { count: 0, lng: 0, lat: 0 });
      g.count += 1;
      g.lng += c.lng;
      g.lat += c.lat;
    });
    var cities = Object.keys(groups);
    if (!cities.length) {
      clearCityOverview();
      return;
    }
    var sig = cities.map(function (c) { return c + ':' + groups[c].count; }).join('|');
    var el = document.getElementById('map-city-overview');
    if (!el) return;
    if (mapCtl.citySig === sig && !el.hidden) return;
    var canvas = document.getElementById('map-canvas');
    if (canvas) canvas.classList.add('is-city-overview');
    mapCtl.citySig = sig;
    el.innerHTML =
      '<div class="map-city-overview-card" role="group" aria-label="城市总览：点击城市展开该城图钉">' +
        '<p class="map-city-overview-title">当前视角覆盖多座城市，已汇总为城市气泡；点一座城市展开图钉。</p>' +
        '<div class="map-city-bubbles">' +
          cities.map(function (city) {
            var g = groups[city];
            return '<button type="button" class="map-city-bubble" data-city="' + esc(city) + '" aria-label="' + esc(city + '，' + g.count + ' 处地点，点击展开') + '"><span class="map-city-name">' + esc(city) + '</span><strong>' + g.count + '</strong><small>处地点</small></button>';
          }).join('') +
        '</div>' +
      '</div>';
    el.hidden = false;
  }

  function clearMapOverlays() {
    var map = mapCtl.map;
    clearCityOverview();
    mapCtl.overlays.forEach(function (o) {
      if (!o) return;
      try { if (typeof o.clearMarkers === 'function') o.clearMarkers(); } catch (e1) { /* ignore */ }
      try { if (typeof o.setMap === 'function') o.setMap(null); } catch (e2) { /* ignore */ }
      try { if (map && typeof map.remove === 'function') map.remove(o); } catch (e3) { /* ignore */ }
    });
    mapCtl.overlays = [];
    mapCtl.markers = [];
  }

  function addPlainBenefitMarker(a, st) {
    var AMap = mapCtl.amap;
    var c = COORDS[String(a.id)];
    if (!AMap || !c) return;
    var gk = Core.gradeKey(a);
    var size = MAP_PIN_SIZES[gk] || 24;
    var season = seasonInfoFor(a);
    var dist = pinDistanceKm(a);
    try {
      var marker = new AMap.Marker({
        position: [c.lng, c.lat],
        content: mapPinHTML(a, st, season, dist),
        offset: new AMap.Pixel(-size / 2, -(size + 6)),
        zIndex: pinZIndex(season, st),
        map: mapCtl.map,
        extData: { attractionId: a.id }
      });
      attachMarkerClick(marker, a.id);
      mapCtl.markers.push(marker);
      mapCtl.overlays.push(marker);
    } catch (e) { /* ignore */ }
  }

  function renderPlaceMarkers() {
    var AMap = mapCtl.amap;
    var map = mapCtl.map;
    if (!AMap || !map) return;
    var home = Core.normalizePlacePoint(state.home);
    if (home) {
      try {
        var homeMarker = new AMap.Marker({
          position: [home.lng, home.lat],
          content: '<div class="map-home-marker" role="img" aria-label="家的位置"><span class="map-home-seal">家</span><span class="map-home-tip" aria-hidden="true"></span></div>',
          offset: new AMap.Pixel(-16, -38),
          zIndex: 140,
          map: map,
          extData: { place: 'home' }
        });
        mapCtl.overlays.push(homeMarker);
      } catch (e1) { /* ignore */ }
    }
    var me = Core.normalizePlacePoint(state.myLocation);
    if (me) {
      try {
        var meMarker = new AMap.Marker({
          position: [me.lng, me.lat],
          content: '<div class="map-me-marker" role="img" aria-label="我的位置"><span class="map-me-pulse" aria-hidden="true"></span><span class="map-me-dot" aria-hidden="true"></span><span class="map-me-label">我</span></div>',
          offset: new AMap.Pixel(-12, -12),
          zIndex: 141,
          map: map,
          extData: { place: 'me' }
        });
        mapCtl.overlays.push(meMarker);
      } catch (e2) { /* ignore */ }
    }
  }

  function renderBenefitOverlays(items) {
    clearMapOverlays();
    mapCtl.benefitItems = Array.isArray(items) ? items : [];
    var map = mapCtl.map;
    var AMap = mapCtl.amap;
    if (map && AMap) {
      items.forEach(function (a) {
        var c = COORDS[String(a.id)];
        if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number' || !isFinite(c.lng) || !isFinite(c.lat)) return;
        addPlainBenefitMarker(a, Core.mapStatusOf(a, state.visits));
      });
      renderPlaceMarkers();
      syncCityOverview();
    }
    if (ui.mapView.justVisitedId != null) ui.mapView.justVisitedId = null;
  }

  function resolveMapPlan() {
    var all = summarizePlans().all;
    var mv = ui.mapView;
    var pick = null;
    var i;
    if (mv.planId) {
      for (i = 0; i < all.length; i += 1) {
        if (all[i].plan.id === mv.planId) { pick = all[i].plan; break; }
      }
    }
    if (!pick && ui.highlightPlan) {
      for (i = 0; i < all.length; i += 1) {
        if (all[i].plan.id === ui.highlightPlan) { pick = all[i].plan; break; }
      }
    }
    if (!pick && all.length) pick = all[0].plan;
    mv.planId = pick ? pick.id : null;
    return pick;
  }

  function renderTripOverlays(plan) {
    clearMapOverlays();
    var map = mapCtl.map;
    var AMap = mapCtl.amap;
    if (!map || !AMap || !plan) return [];
    var path = [];
    plan.stops.forEach(function (rawId, idx) {
      var a = ATTR_BY_ID[Number(rawId)];
      if (!a) return;
      var c = COORDS[String(a.id)];
      if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number' || !isFinite(c.lng) || !isFinite(c.lat)) return;
      var k = idx + 1;
      try {
        var marker = new AMap.Marker({
          position: [c.lng, c.lat],
          content: '<div class="map-stop-marker" data-attraction-id="' + a.id + '" title="' + esc(a.shortName || a.name) + '"><span>' + k + '</span></div>',
          offset: new AMap.Pixel(-16, -16),
          zIndex: 130,
          map: map,
          extData: { attractionId: a.id }
        });
        attachMarkerClick(marker, a.id);
        mapCtl.markers.push(marker);
        mapCtl.overlays.push(marker);
      } catch (e1) { /* ignore */ }
      path.push([c.lng, c.lat]);
    });
    if (path.length >= 2) {
      try {
        var line = new AMap.Polyline({
          path: path,
          strokeColor: '#B8432E',
          strokeWeight: 5,
          strokeOpacity: 0.9,
          strokeStyle: 'solid',
          showDir: true,
          zIndex: 110,
          map: map
        });
        mapCtl.overlays.push(line);
      } catch (e2) { /* ignore */ }
    }
    renderPlaceMarkers();
    return mapCtl.markers;
  }

  function fitMapView(mode, markers) {
    var map = mapCtl.map;
    if (!map || typeof map.setFitView !== 'function') return;
    if (mode === 'trips') {
      if (!markers || !markers.length) return;
      try { map.setFitView(markers, true, [70, 70, 70, 120], 12); } catch (e1) { try { map.setFitView(markers); } catch (e2) { /* ignore */ } }
      return;
    }
    if (!mapCtl.markers.length) return;
    try { map.setFitView(mapCtl.markers, true, [60, 60, 60, 90], 11); } catch (e3) { try { map.setFitView(mapCtl.markers); } catch (e4) { /* ignore */ } }
  }

  function focusMapAttraction(id) {
    var map = mapCtl.map;
    var c = COORDS[String(id)];
    if (!map || !c || typeof map.setZoomAndCenter !== 'function') return;
    var z = typeof map.getZoom === 'function' ? (map.getZoom() || 9) : 9;
    try {
      map.setZoomAndCenter(Math.max(z, 11), [c.lng, c.lat], !!reducedMotion);
    } catch (e) {
      try { map.setZoomAndCenter(Math.max(z, 11), [c.lng, c.lat]); } catch (e2) { /* ignore */ }
    }
  }

  function visibleMapPins() {
    var canvas = document.getElementById('map-canvas');
    if (!canvas) return [];
    return $all('.map-pin[data-attraction-id]', canvas);
  }

  function findMapPinById(pins, id) {
    if (id == null) return null;
    for (var i = 0; i < pins.length; i += 1) {
      if (Number(pins[i].getAttribute('data-attraction-id')) === Number(id)) return pins[i];
    }
    return null;
  }

  function setMapPinTabStop(id) {
    var pins = visibleMapPins();
    pins.forEach(function (el) {
      el.setAttribute('tabindex', id != null && Number(el.getAttribute('data-attraction-id')) === Number(id) ? '0' : '-1');
    });
    if (id != null) ui.mapView.activePinId = Number(id);
  }

  function syncMapPinTabStops() {
    if (ui.mapView.mode !== 'benefits') return;
    var pins = visibleMapPins();
    var activeId = null;
    if (findMapPinById(pins, ui.mapView.selectedId)) activeId = Number(ui.mapView.selectedId);
    else if (findMapPinById(pins, ui.mapView.activePinId)) activeId = Number(ui.mapView.activePinId);
    else if (pins.length) activeId = Number(pins[0].getAttribute('data-attraction-id'));
    pins.forEach(function (el) {
      el.setAttribute('tabindex', activeId != null && Number(el.getAttribute('data-attraction-id')) === activeId ? '0' : '-1');
    });
    ui.mapView.activePinId = activeId;
  }

  function mapPinArrowTarget(curId, key, pins) {
    var cur = COORDS[String(curId)];
    if (!cur) return null;
    var bestId = null;
    var bestScore = Infinity;
    pins.forEach(function (el) {
      var cid = Number(el.getAttribute('data-attraction-id'));
      if (cid === Number(curId)) return;
      var c = COORDS[String(cid)];
      if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number') return;
      var dx = (c.lng - cur.lng) * Math.cos(cur.lat * Math.PI / 180);
      var dy = c.lat - cur.lat;
      var primary;
      var perp;
      if (key === 'ArrowRight') {
        if (!(dx > 0)) return;
        primary = Math.abs(dx);
        perp = dy;
      } else if (key === 'ArrowLeft') {
        if (!(dx < 0)) return;
        primary = Math.abs(dx);
        perp = dy;
      } else if (key === 'ArrowUp') {
        if (!(dy > 0)) return;
        primary = Math.abs(dy);
        perp = dx;
      } else {
        if (!(dy < 0)) return;
        primary = Math.abs(dy);
        perp = dx;
      }
      var score = primary + 2 * Math.abs(perp);
      if (score < bestScore || (score === bestScore && (bestId === null || cid < bestId))) {
        bestScore = score;
        bestId = cid;
      }
    });
    return bestId;
  }

  function focusMapPinElement(el) {
    if (!el || typeof el.focus !== 'function') return;
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* ignore */ } }
  }

  function handleMapPinKeydown(e) {
    if (ui.currentRoute !== 'map' || !mapCtl.mounted || !e || !e.target) return false;
    if (ui.mapView.mode !== 'benefits') return false;
    var pin = e.target.closest ? e.target.closest('.map-pin[data-attraction-id]') : null;
    if (!pin) return false;
    var canvas = document.getElementById('map-canvas');
    if (!canvas || !canvas.contains(pin)) return false;
    var key = e.key;
    if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'Home' && key !== 'End') return false;
    if (e.altKey || e.ctrlKey || e.metaKey) return false;
    var pins = visibleMapPins();
    if (!pins.length) return false;
    e.preventDefault();
    var curId = Number(pin.getAttribute('data-attraction-id'));
    var targetId = null;
    if (key === 'Home') targetId = Number(pins[0].getAttribute('data-attraction-id'));
    else if (key === 'End') targetId = Number(pins[pins.length - 1].getAttribute('data-attraction-id'));
    else targetId = mapPinArrowTarget(curId, key, pins);
    if (targetId == null) return true;
    var target = findMapPinById(pins, targetId);
    if (!target) return true;
    setMapPinTabStop(targetId);
    focusMapPinElement(target);
    return true;
  }

  function updateMapSelection() {
    var canvas = document.getElementById('map-canvas');
    if (!canvas) return;
    var id = ui.mapView.selectedId;
    $all('.map-pin[data-attraction-id], .map-stop-marker[data-attraction-id]', canvas).forEach(function (el) {
      var on = id != null && Number(el.getAttribute('data-attraction-id')) === Number(id);
      el.classList.toggle('is-selected', on);
    });
    syncMapPinTabStops();
  }

  function mapPreviewInnerHTML(a, tripInfo) {
    var coord = COORDS[String(a.id)];
    var freeOpen = isFreeOpen(a);
    var paidOpen = isPaidOpen(a);
    var referenceOpen = freeOpen || paidOpen;
    var st = Core.mapStatusOf(a, state.visits);
    var u = Core.usageOf(a, state.visits);
    var free = !referenceOpen && a.cardPrice === 0;
    var short = a.shortName || a.name;
    var kicker = a.city + ' · ' + a.area + ' · ' + gradeDetailLabel(a.grade) + ' · ' + a.category + (freeOpen ? ' · 免费开放地点' : (paidOpen ? ' · 付费参考地点' : ''));
    var statusText = referenceOpen ? (u.used > 0 ? '已到访' : '未到访') : mapStatusLabel(st);
    var benefitLine;
    if (freeOpen) {
      benefitLine = '免费开放地点 · 非年卡 · ' + (u.used > 0 ? '已到访 ' + u.used + ' 次' : '未到访') + ' · 不限次数';
    } else if (paidOpen) {
      benefitLine = '付费参考地点 · 非年卡 · ' + (u.used > 0 ? '已到访 ' + u.used + ' 次' : '未到访') + ' · 不限次数';
    } else if (free) {
      benefitLine = u.exhausted
        ? ('免费权益 · 限 ' + a.limit + ' 次 · 已用尽')
        : ('免费权益 · 限 ' + a.limit + ' 次 · 还剩 ' + u.remaining + ' 次');
    } else {
      benefitLine = '补贴票 · 卡内 ¥' + money(a.cardPrice) + ' · 限 ' + a.limit + ' 次';
    }
    var save = referenceOpen ? 0 : Core.round2(a.gatePrice - a.cardPrice);
    var navUrl = Core.buildAmapNavUrl(coord, a.name);
    var tripLine = '';
    if (tripInfo && tripInfo.plan) {
      tripLine = '<p class="map-card-trip">第 ' + (tripInfo.stopIndex + 1) + ' 站 · ' + esc(tripInfo.plan.title) + '</p>';
    }
    var season = seasonInfoFor(a);
    var distKm = pinDistanceKm(a);
    var seasonFlag = season.highlight
      ? (referenceOpen ? '<span class="season-flag">本月推荐</span>' : '<span class="season-flag">本月推荐 · 还有 ' + esc(String(season.remaining)) + ' 次</span>')
      : '';
    var seasonHTML =
      '<p class="map-card-season' + (season.highlight ? ' is-season' : '') + '">' +
        '<span class="map-card-season-text">推荐游玩：' + esc(season.text) + '</span>' +
        seasonFlag +
      '</p>';
    var distanceHTML = distKm != null
      ? '<p class="map-card-distance">' + icon('pin') + '<span>距家约 ' + esc(Core.formatDistance(distKm, false)) + '（直线）</span></p>'
      : '';
    var hoursHTML =
      '<p class="map-card-hours">' + icon('clock') +
        '<span class="map-card-hours-text"><span>开放时间：' + esc(spotHoursText(a)) + '</span><small>' + esc(a.hoursNote || '') + '</small></span>' +
      '</p>';
    var benefitBadgeCls = referenceOpen ? (u.used > 0 ? 'map-status-badge--visited' : 'map-status-badge--unvisited') : st;
    var ruleLine = freeOpen ? ('开放提示：' + a.freeNote) : (paidOpen ? ('参考提示：' + a.paidNote) : ('使用规则：' + a.rule));
    var priceHTML = freeOpen
      ? '<p class="map-card-price"><span>门票参考价 <strong>免费</strong></span><span>非年卡权益 <strong>不计入</strong></span></p>'
      : (paidOpen
        ? '<p class="map-card-price"><span>门票参考价 <strong>¥' + money(a.gatePrice) + '</strong></span><span>非年卡权益 <strong>不计入</strong></span></p>'
        : '<p class="map-card-price"><span>门票参考价 <strong>¥' + money(a.gatePrice) + '</strong></span><span>最高可省 <strong>¥' + money(save) + '</strong></span></p>');
    return (
      '<div class="map-card-head">' +
        '<div>' +
          tripLine +
          '<p class="map-card-kicker">' + esc(kicker) + '</p>' +
          '<h2 class="map-card-title">' + esc(short) + '</h2>' +
        '</div>' +
        '<button class="icon-btn map-card-close" type="button" data-action="map-close-card" aria-label="关闭预览卡" title="关闭">' + icon('close') + '</button>' +
      '</div>' +
      '<p class="map-card-benefit"><span class="map-status-badge map-status-badge--' + benefitBadgeCls + '">' + esc(statusText) + '</span><span>' + esc(benefitLine) + '</span></p>' +
      seasonHTML +
      distanceHTML +
      hoursHTML +
      '<p class="map-card-rule">' + esc(ruleLine) + '</p>' +
      priceHTML +
      (coord && coord.precision === 'approx' ? '<p class="map-card-approx">位置为近似参考</p>' : '') +
      '<div class="map-card-actions">' +
        '<button class="btn btn--cinnabar" type="button" data-action="open-attraction" data-id="' + a.id + '">' + icon('stamp') + '详情与打卡</button>' +
        (navUrl ? '<a class="btn btn--ghost" href="' + esc(navUrl) + '" target="_blank" rel="noopener noreferrer">' + icon('pin') + '用高德导航</a>' : '') +
        (tripInfo && tripInfo.plan ? '<button class="btn btn--ghost" type="button" data-action="go-plan" data-plan-id="' + esc(tripInfo.plan.id) + '">' + icon('route') + '去行程手帖</button>' : '') +
      '</div>'
    );
  }

  function mapStopButtonsHTML(plan, selectedId) {
    var html = '';
    plan.stops.forEach(function (rawId, idx) {
      var a = ATTR_BY_ID[Number(rawId)];
      if (!a) return;
      var on = selectedId != null && Number(selectedId) === a.id;
      html += '<button type="button" class="map-stop-btn' + (on ? ' is-active' : '') + '" data-action="map-focus-stop" data-id="' + a.id + '"' + (on ? ' aria-current="true"' : '') + '>' +
        '<span class="map-stop-no" aria-hidden="true">' + (idx + 1) + '</span><span>' + esc(a.shortName || a.name) + '</span></button>';
    });
    return html;
  }

  function renderTripCard(plan) {
    var card = document.getElementById('map-card');
    if (!card) return;
    var mv = ui.mapView;
    if (!plan) {
      card.hidden = true;
      card.innerHTML = '';
      return;
    }
    var selA = mv.selectedId != null ? ATTR_BY_ID[Number(mv.selectedId)] : null;
    var stopIdx = selA ? plan.stops.map(Number).indexOf(selA.id) : -1;
    var html =
      '<div class="map-card-head">' +
        '<div>' +
          '<p class="map-card-kicker">' + esc(plan.date + ' ' + Core.weekdayCN(plan.date) + ' · ' + plan.stops.length + ' 站') + '</p>' +
          '<h2 class="map-card-title">' + esc(plan.title || '未命名行程') + '</h2>' +
        '</div>' +
      '</div>' +
      '<p class="map-card-note">示意连线，非实际导航路线；点站点或地图编号可查看该站权益。</p>' +
      '<div class="map-stop-list" role="group" aria-label="行程站点">' + mapStopButtonsHTML(plan, selA ? selA.id : null) + '</div>';
    if (selA && stopIdx !== -1) {
      html += '<div class="map-trip-preview">' + mapPreviewInnerHTML(selA, { plan: plan, stopIndex: stopIdx }) + '</div>';
    }
    card.innerHTML = html;
    card.hidden = false;
  }

  function renderMapCard() {
    var card = document.getElementById('map-card');
    if (!card) return;
    var mv = ui.mapView;
    if (mv.mode === 'benefits') {
      var a = mv.selectedId != null ? ATTR_BY_ID[Number(mv.selectedId)] : null;
      if (!a) {
        card.hidden = true;
        card.innerHTML = '';
        return;
      }
      card.innerHTML = mapPreviewInnerHTML(a, null);
      card.hidden = false;
      return;
    }
    renderTripCard(resolveMapPlan());
  }

  function selectMapAttraction(id, opts) {
    opts = opts || {};
    if (!mapCtl.mounted) return;
    cancelLegendAuto({ done: true });
    var n = Number(id);
    var a = ATTR_BY_ID[n];
    if (!a) return;
    var mv = ui.mapView;
    if (mv.mode === 'benefits') {
      var res = Core.selectMapAttractions(mapCandidates(), state.visits, mv);
      var visible = res.items.some(function (x) { return x.id === n; });
      if (!visible) return;
    } else {
      var plan = resolveMapPlan();
      if (!plan) return;
      if (plan.stops.map(Number).indexOf(n) === -1) return;
    }
    mv.selectedId = n;
    if (mv.mode === 'benefits') mv.activePinId = n;
    renderMapCard();
    updateMapSelection();
    if (opts.pan) focusMapAttraction(n);
  }

  function closeMapCard() {
    if (!mapCtl.mounted) return;
    if (ui.mapView.selectedId == null) return;
    ui.mapView.selectedId = null;
    renderMapCard();
    updateMapSelection();
  }

  function focusAttractionOnMap(id) {
    var a = ATTR_BY_ID[Number(id)];
    if (!a) return;
    cancelLegendAuto({ done: true });
    var mv = ui.mapView;
    mv.mode = 'benefits';
    mv.filtersOpen = false;
    mv.focus = false;
    var res = Core.selectMapAttractions(mapCandidates(), state.visits, mv);
    var visible = res.items.some(function (x) { return x.id === a.id; });
    if (!visible) {
      mv.city = '全部';
      mv.grade = '全部';
      mv.category = '全部';
      mv.benefit = 'all';
      mv.status = 'all';
      mv.bookable = 'all';
      mv.month = 'all';
      mv.query = '';
    }
    mv.selectedId = a.id;
    ui.pendingMapAttractionId = a.id;
    if (ui.sheet) closeSheet({ restoreFocus: false });
    navigate('map');
  }

  function consumePendingMapFocus(items) {
    var pending = ui.pendingMapAttractionId;
    if (pending == null) return;
    if (ui.mapView.mode !== 'benefits') return;
    var id = Number(pending);
    if (!ATTR_BY_ID[id]) {
      ui.pendingMapAttractionId = null;
      return;
    }
    var visible = (items || []).some(function (x) { return x.id === id; });
    if (!visible) return;
    ui.pendingMapAttractionId = null;
    selectMapAttraction(id, { pan: true });
  }

  function consumePendingHomeMenu(page) {
    if (!ui.pendingHomeMenu) return;
    if (!page || mapCtl.status !== 'ready' || !mapCtl.map) return;
    var menu = $('#map-home-menu', page);
    if (!menu) return;
    ui.pendingHomeMenu = false;
    ui.mapView.mode = 'benefits';
    ui.mapView.homeMenuOpen = true;
    ui.mapView.pickMode = null;
    syncMapPage({ fit: true });
    var first = $('.map-home-menu-item', menu);
    if (first && first.focus) {
      try { first.focus({ preventScroll: true }); } catch (e) { try { first.focus(); } catch (e2) { /* ignore */ } }
    }
  }

  function renderMapFallback(code) {
    var el = document.getElementById('map-fallback');
    if (!el) return;
    var html;
    if (code === 'missing') {
      html =
        '<div class="map-fallback-card">' +
          '<span class="map-fallback-seal" aria-hidden="true">图</span>' +
          '<h2>高德地图尚未配置</h2>' +
          '<p>到「我的行囊 → 地图设置」填入 Web 端（JS API）Key 与安全密钥后，回到这里重试。</p>' +
          '<div class="map-fallback-actions">' +
            '<button class="btn btn--primary" type="button" data-action="go-map-settings">去地图设置</button>' +
            '<button class="btn btn--ghost" type="button" data-action="go-benefits">先去权益清单</button>' +
          '</div>' +
        '</div>';
    } else {
      var reasons = {
        offline: '当前处于离线状态，离线时无法显示高德底图。',
        network: '高德地图脚本没有加载成功，可能是网络不通或被拦截。',
        timeout: '等待高德地图加载超时，可能是网络较慢，或 Key / 安全密钥未通过验证。',
        auth: '高德地图脚本已加载，但 Key 或安全密钥未通过验证。',
        render: '底图初始化失败，可能是浏览器不支持或资源不足。'
      };
      var reason = reasons[code] || reasons.network;
      html =
        '<div class="map-fallback-card">' +
          '<span class="map-fallback-seal" aria-hidden="true">图</span>' +
          '<h2>地图暂时没有展开</h2>' +
          '<p>' + esc(reason) + '</p>' +
          '<p class="map-fallback-soft">不影响清单、打卡与行程；联网后重试即可。</p>' +
          '<div class="map-fallback-actions">' +
            '<button class="btn btn--primary" type="button" data-action="map-retry">重试加载</button>' +
            '<button class="btn btn--ghost" type="button" data-action="go-benefits">去权益清单</button>' +
            '<button class="btn btn--ghost" type="button" data-action="go-map-settings">去地图设置</button>' +
          '</div>' +
        '</div>';
    }
    el.innerHTML = html;
    el.setAttribute('data-error', code || 'network');
    el.hidden = false;
  }

  function homeMenuHTML(mv, hasHome, hasMe) {
    var picking = mv.pickMode === 'home';
    var html = '';
    if (picking) {
      html += '<p class="map-home-menu-hint">点击地图空白处设置家的位置；点景点图钉仍可查看预览。</p>' +
        '<button type="button" class="map-home-menu-item" role="menuitem" data-action="map-pick-cancel">取消点选</button>';
    } else {
      html += '<button type="button" class="map-home-menu-item" role="menuitem" data-action="map-home-pick">在地图上选点</button>';
    }
    html += '<button type="button" class="map-home-menu-item" role="menuitem" data-action="map-home-from-me"' + (hasMe ? '' : ' disabled') + '>用当前位置设为家</button>' +
      '<button type="button" class="map-home-menu-item map-home-menu-item--danger" role="menuitem" data-action="map-home-clear"' + (hasHome ? '' : ' disabled') + '>清除家</button>';
    return html;
  }

  function syncMapControls() {
    var page = mainEl ? $('.map-page', mainEl) : null;
    if (!page || !mapCtl.mounted) return;
    var mv = ui.mapView;
    var ready = mapCtl.status === 'ready' && !!mapCtl.map;
    var hasHome = !!Core.normalizePlacePoint(state.home);
    var hasMe = !!Core.normalizePlacePoint(state.myLocation);
    var picking = mv.pickMode === 'home';
    var menuOpen = ready && !!mv.homeMenuOpen;
    var homeBtn = $('[data-action="map-home-menu"]', page);
    if (homeBtn) {
      homeBtn.classList.toggle('is-active', picking);
      homeBtn.classList.toggle('has-value', hasHome);
      homeBtn.setAttribute('aria-pressed', picking ? 'true' : 'false');
      homeBtn.setAttribute('aria-expanded', menuOpen ? 'true' : 'false');
      homeBtn.disabled = !ready;
      var homeText = picking ? '选点设家' : (hasHome ? '我的家' : '设置家');
      homeBtn.setAttribute('aria-label', homeText);
      homeBtn.title = homeText;
    }
    var menu = $('#map-home-menu', page);
    if (menu) {
      menu.hidden = !menuOpen;
      if (menuOpen) {
        var html = homeMenuHTML(mv, hasHome, hasMe);
        if (menu.getAttribute('data-html') !== html) {
          var activeInMenu = document.activeElement && menu.contains(document.activeElement) ? document.activeElement : null;
          var activeAction = activeInMenu ? activeInMenu.getAttribute('data-action') : null;
          menu.innerHTML = html;
          menu.setAttribute('data-html', html);
          if (activeInMenu) {
            var restoreEl = activeAction ? $('[data-action="' + activeAction + '"]', menu) : null;
            if (!restoreEl) restoreEl = $('.map-home-menu-item', menu);
            if (restoreEl && restoreEl.focus) {
              try { restoreEl.focus({ preventScroll: true }); } catch (e) { try { restoreEl.focus(); } catch (e2) { /* ignore */ } }
            }
          }
        }
      } else if (menu.innerHTML) {
        menu.innerHTML = '';
        menu.removeAttribute('data-html');
      }
    }
    var locateBtn = $('[data-action="map-locate"]', page);
    if (locateBtn) {
      var isLocating = !!mv.locating;
      locateBtn.classList.toggle('is-active', isLocating);
      locateBtn.classList.toggle('has-value', hasMe);
      locateBtn.setAttribute('aria-pressed', isLocating ? 'true' : 'false');
      locateBtn.setAttribute('aria-busy', isLocating ? 'true' : 'false');
      locateBtn.disabled = !ready || isLocating || !hasMe;
      locateBtn.setAttribute('aria-label', '我的位置');
      locateBtn.title = isLocating ? '正在获取当前位置…' : '我的位置';
    }
    var legendToggle = $('[data-action="map-legend-toggle"]', page);
    if (legendToggle) legendToggle.disabled = !ready;
    var focusChip = $('.map-focus-chip', page);
    if (focusChip) {
      var focusAvailable = mv.mode === 'benefits' && hasHome && ready;
      focusChip.hidden = !focusAvailable;
      focusChip.disabled = !ready;
      var focusOn = mapFocusActive();
      focusChip.classList.toggle('is-active', focusOn);
      focusChip.setAttribute('aria-pressed', focusOn ? 'true' : 'false');
      focusChip.textContent = focusOn ? '本月 · 近家 ≤20 km' : '显示全部';
      focusChip.setAttribute('aria-label', focusOn ? '当前聚焦本月与离家 20 km 内地点，点击显示全部' : '当前显示全部地点，点击聚焦本月与离家 20 km 内');
      focusChip.title = focusOn ? '点击显示全部地点' : '只看本月适宜且在离家 20 km 内的地点';
    }
  }

  function closeHomeMenu() {
    if (!ui.mapView.homeMenuOpen && !ui.mapView.pickMode) return;
    ui.mapView.homeMenuOpen = false;
    if (ui.mapView.pickMode === 'home') ui.mapView.pickMode = null;
    syncMapControls();
  }

  function toggleHomeMenu() {
    if (!mapCtl.mounted || mapCtl.status !== 'ready' || !mapCtl.map) return;
    var mv = ui.mapView;
    if (mv.homeMenuOpen) {
      mv.homeMenuOpen = false;
      if (mv.pickMode === 'home') mv.pickMode = null;
    } else {
      mv.homeMenuOpen = true;
    }
    syncMapControls();
  }

  function startHomePick() {
    if (!mapCtl.mounted || mapCtl.status !== 'ready' || !mapCtl.map) return;
    var mv = ui.mapView;
    mapCtl.locateToken = (mapCtl.locateToken || 0) + 1;
    mv.locating = false;
    mv.pickMode = 'home';
    mv.homeMenuOpen = true;
    syncMapControls();
  }

  function centerOnMyLocation() {
    if (!mapCtl.mounted || mapCtl.status !== 'ready' || !mapCtl.map) return false;
    var me = Core.normalizePlacePoint(state.myLocation);
    if (!me) return false;
    var map = mapCtl.map;
    if (typeof map.setZoomAndCenter !== 'function') return false;
    var z = typeof map.getZoom === 'function' ? (map.getZoom() || 10) : 10;
    try { map.setZoomAndCenter(Math.max(z, 10), [me.lng, me.lat], !!reducedMotion); } catch (e) { /* ignore */ }
    return true;
  }

  function readEventLngLat(ev) {
    if (!ev) return null;
    var ll = ev.lnglat || ev.latLng || ev.lngLat || null;
    if (!ll && (typeof ev.getLng === 'function' || typeof ev.getLat === 'function')) ll = ev;
    if (!ll || typeof ll !== 'object') return null;
    var lng = typeof ll.getLng === 'function' ? ll.getLng() : ll.lng;
    var lat = typeof ll.getLat === 'function' ? ll.getLat() : ll.lat;
    return Core.normalizePlacePoint({ lng: lng, lat: lat });
  }

  function geoErrorMessage(err) {
    var code = err && err.code;
    if (code === 1) return '定位权限被拒绝或已关闭。';
    if (code === 2) return '暂时无法获取当前位置。';
    if (code === 3) return '获取当前位置超时。';
    return '无法获取当前位置。';
  }

  function locateMe(opts) {
    opts = opts || {};
    if (!mapCtl.mounted || mapCtl.status !== 'ready' || !mapCtl.map) return;
    var mv = ui.mapView;
    mapCtl.locateToken = (mapCtl.locateToken || 0) + 1;
    var token = mapCtl.locateToken;
    mv.pickMode = null;
    if (!opts.keepHomeMenu) mv.homeMenuOpen = false;
    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      mv.locating = false;
      syncMapControls();
      toast('当前浏览器不支持定位，未设置我的位置。', 'error');
      return;
    }
    mv.locating = true;
    syncMapControls();
    var finish = function (ok, payload) {
      if (token !== mapCtl.locateToken || ui.currentRoute !== 'map' || !mapCtl.mounted) return;
      if (!ok) {
        mv.locating = false;
        syncMapControls();
        toast(geoErrorMessage(payload) + '未设置我的位置。', 'error');
        return;
      }
      var coords = payload && payload.coords ? payload.coords : null;
      var raw = coords ? Core.normalizePlacePoint({ lng: coords.longitude, lat: coords.latitude }) : null;
      var point = raw ? Core.wgs84ToGcj02(raw) : null;
      if (!point) {
        mv.locating = false;
        syncMapControls();
        toast('定位结果无效，未设置我的位置。', 'error');
        return;
      }
      mv.locating = false;
      state.myLocation = point;
      saveState();
      syncMapPage({ fit: false });
      centerOnMyLocation();
      if (opts.notify) notifySaved('已定位到当前位置');
    };
    try {
      navigator.geolocation.getCurrentPosition(
        function (pos) { finish(true, pos); },
        function (err) { finish(false, err); },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    } catch (e) {
      finish(false, null);
    }
  }

  function useMyLocationAsHome() {
    if (!mapCtl.mounted || mapCtl.status !== 'ready' || !mapCtl.map) return;
    var me = Core.normalizePlacePoint(state.myLocation);
    if (!me) return;
    var mv = ui.mapView;
    state.home = { lng: me.lng, lat: me.lat };
    saveState();
    mv.pickMode = null;
    mv.homeMenuOpen = false;
    mv.locating = false;
    syncMapPage({ fit: false });
    notifySaved('已用当前位置设为家，权益清单与地图已按距家排序');
  }

  function clearHome() {
    if (!mapCtl.mounted || mapCtl.status !== 'ready' || !mapCtl.map) return;
    if (!Core.normalizePlacePoint(state.home)) return;
    var mv = ui.mapView;
    state.home = null;
    saveState();
    mv.pickMode = null;
    mv.homeMenuOpen = false;
    syncMapPage({ fit: false });
    notifySaved('已清除家的位置');
  }

  function handleHomePickClick(ev) {
    var mv = ui.mapView;
    var point = readEventLngLat(ev);
    if (!point) {
      toast('没有读到有效的点击位置，请再点一下地图。', 'error');
      syncMapControls();
      return;
    }
    state.home = point;
    saveState();
    mv.pickMode = null;
    mv.homeMenuOpen = false;
    mapCtl.locateToken = (mapCtl.locateToken || 0) + 1;
    syncMapPage({ fit: false });
    notifySaved('已把家的位置设在地图上，权益清单与地图已按距家排序');
  }

  function bindMapStageEvents() {
    var stage = document.getElementById('map-stage');
    if (!stage) return;
    if (mapCtl.stageHandler) stage.removeEventListener('click', mapCtl.stageHandler);
    mapCtl.stageHandler = function (e) {
      cancelLegendAuto({ done: true });
      var pin = closestEl(e.target, '.map-pin[data-attraction-id], .map-stop-marker[data-attraction-id]');
      if (pin) {
        if (Date.now() - (mapCtl.lastPinClickAt || 0) < 350) return;
        selectMapAttraction(Number(pin.getAttribute('data-attraction-id')), { pan: true });
        return;
      }
      if (e.target === stage || e.target === document.getElementById('map-canvas')) {
        if (ui.mapView.pickMode !== 'home') {
          closeHomeMenu();
          closeMapCard();
        }
      }
    };
    stage.addEventListener('click', mapCtl.stageHandler);
    if (!stage.__roamLegendAutoBound) {
      stage.__roamLegendAutoBound = true;
      var stopAuto = function () { cancelLegendAuto({ done: true }); };
      stage.addEventListener('pointerdown', stopAuto, { passive: true });
      stage.addEventListener('wheel', stopAuto, { passive: true });
    }
  }

  function bindMapInstance(map) {
    try {
      if (typeof map.on === 'function') {
        map.on('click', function (ev) {
          cancelLegendAuto({ done: true });
          if (ui.mapView.pickMode === 'home') {
            if (Date.now() - (mapCtl.lastPinClickAt || 0) < 350) return;
            handleHomePickClick(ev);
            return;
          }
          closeHomeMenu();
          closeMapCard();
        });
        // 缩放/平移结束后，稍后再把选中态补回图钉
        var refreshSelection = function () {
          window.setTimeout(function () {
            if (mapCtl.map === map) {
              syncCityOverview();
              updateMapSelection();
            }
          }, 80);
        };
        map.on('moveend', refreshSelection);
        map.on('zoomend', refreshSelection);
      }
    } catch (e1) { /* ignore */ }
    if (mapCtl.resizeHandler) window.removeEventListener('resize', mapCtl.resizeHandler);
    mapCtl.resizeHandler = function () {
      if (!mapCtl.map) return;
      try { if (typeof mapCtl.map.resize === 'function') mapCtl.map.resize(); } catch (e2) { /* ignore */ }
    };
    window.addEventListener('resize', mapCtl.resizeHandler);
  }

  function showMapError(code) {
    var map = mapCtl.map;
    clearMapOverlays();
    if (map) {
      try { if (typeof map.destroy === 'function') map.destroy(); } catch (e) { /* ignore */ }
    }
    mapCtl.map = null;
    mapCtl.status = 'error';
    mapCtl.error = code || 'network';
    syncMapPage({ fit: false });
  }

  function initMapPage() {
    var token = (mapCtl.token += 1);
    clearLegendAutoTimers();
    mapCtl.locateToken = (mapCtl.locateToken || 0) + 1;
    mapCtl.status = 'loading';
    mapCtl.error = null;
    mapCtl.map = null;
    mapCtl.amap = null;
    mapCtl.overlays = [];
    mapCtl.markers = [];
    mapCtl.boundaries = [];
    ui.mapView.pickMode = null;
    ui.mapView.locating = false;
    ui.mapView.homeMenuOpen = false;
    ui.mapView.legendOpen = false;
    ui.mapView.filtersOpen = false;
    if (!ui.mapFocusInitialized) {
      ui.mapFocusInitialized = true;
      ui.mapView.focus = !ui.pendingMapAttractionId && !!Core.normalizePlacePoint(state.home);
    }
    var credState = mapCredentialState();
    if (!credState.creds) {
      mapCtl.status = 'error';
      mapCtl.error = 'missing';
      syncMapPage({ fit: false });
      return;
    }
    bindMapStageEvents();
    syncMapPage({ fit: false });
    ensureAMap(credState.creds).then(function (AMap) {
      if (token !== mapCtl.token || ui.currentRoute !== 'map' || !mapCtl.mounted) return;
      mapCtl.amap = AMap;
      var canvas = document.getElementById('map-canvas');
      if (!canvas) {
        showMapError('render');
        return;
      }
      var map;
      try {
        map = new AMap.Map(canvas, { zoom: 5, center: [108.9, 34.2], viewMode: '2D', resizeEnable: true, mapStyle: 'amap://styles/whitesmoke' });
      } catch (e) {
        showMapError('render');
        return;
      }
      if (token !== mapCtl.token || ui.currentRoute !== 'map' || !mapCtl.mounted) {
        try { if (map && typeof map.destroy === 'function') map.destroy(); } catch (e1) { /* ignore */ }
        return;
      }
      mapCtl.map = map;
      var finished = false;
      var finishReady = function () {
        if (mapCtl.status === 'ready') return;
        if (token !== mapCtl.token || ui.currentRoute !== 'map' || !mapCtl.mounted) return;
        if (mapCtl.map !== map) return;
        mapCtl.status = 'ready';
        mapCtl.error = null;
        bindMapInstance(map);
        var pendingBefore = ui.pendingMapAttractionId;
        var pendingJump = pendingBefore != null && ui.mapView.mode === 'benefits';
        var pendingHomeBefore = ui.pendingHomeMenu;
        syncMapPage({ fit: true });
        var pendingConsumed = pendingJump && ui.pendingMapAttractionId === null && ui.mapView.selectedId === Number(pendingBefore);
        var homeMenuConsumed = pendingHomeBefore && !ui.pendingHomeMenu;
        if (!pendingConsumed) {
          if (Core.normalizePlacePoint(state.myLocation)) centerOnMyLocation();
          locateMe({ auto: true, keepHomeMenu: homeMenuConsumed });
        }
        if (pendingConsumed || homeMenuConsumed) cancelLegendAuto({ done: true });
        else scheduleLegendAutoShow();
      };
      var ready = function () {
        if (finished) return;
        finished = true;
        finishReady();
      };
      try {
        if (typeof map.on === 'function') map.on('complete', ready);
      } catch (e2) { /* ignore */ }
      window.setTimeout(function () {
        if (finished) return;
        if (token !== mapCtl.token || ui.currentRoute !== 'map' || !mapCtl.mounted) return;
        if (mapCtl.map !== map) return;
        if (mapCtl.status === 'loading') {
          finished = true;
          finishReady();
        }
      }, 2000);
    }).catch(function (err) {
      if (token !== mapCtl.token || ui.currentRoute !== 'map' || !mapCtl.mounted) return;
      showMapError((err && err.code) || 'network');
    });
  }

  function teardownMapPage() {
    mapCtl.token += 1;
    clearLegendAutoTimers();
    mapCtl.locateToken = (mapCtl.locateToken || 0) + 1;
    ui.pendingMapAttractionId = null;
    ui.pendingHomeMenu = false;
    ui.mapView.pickMode = null;
    ui.mapView.locating = false;
    ui.mapView.homeMenuOpen = false;
    ui.mapView.legendOpen = false;
    ui.mapView.filtersOpen = false;
    ui.mapView.activePinId = null;
    ui.mapView.justVisitedId = null;
    var map = mapCtl.map;
    clearMapOverlays();
    clearCityBoundaries();
    if (map) {
      try { if (typeof map.destroy === 'function') map.destroy(); } catch (e1) { /* ignore */ }
    }
    if (mapCtl.resizeHandler) {
      window.removeEventListener('resize', mapCtl.resizeHandler);
      mapCtl.resizeHandler = null;
    }
    var stage = document.getElementById('map-stage');
    if (stage && mapCtl.stageHandler) stage.removeEventListener('click', mapCtl.stageHandler);
    mapCtl.stageHandler = null;
    mapCtl.map = null;
    mapCtl.amap = null;
    mapCtl.overlays = [];
    mapCtl.markers = [];
    mapCtl.boundaries = [];
    mapCtl.lastPinClickAt = 0;
    mapCtl.mounted = false;
    mapCtl.status = 'idle';
    mapCtl.error = null;
  }

  function syncPlanOptions(selectEl, entries, currentId) {
    var desired = entries.map(function (en) {
      return { id: en.plan.id, label: en.plan.title + ' · ' + en.plan.date + ' · ' + en.plan.stops.length + ' 站' };
    });
    var same = selectEl.options.length === desired.length;
    if (same) {
      for (var i = 0; i < desired.length; i += 1) {
        if (selectEl.options[i].value !== desired[i].id || selectEl.options[i].textContent !== desired[i].label) {
          same = false;
          break;
        }
      }
    }
    if (!same) {
      selectEl.innerHTML = '';
      desired.forEach(function (d) {
        var opt = document.createElement('option');
        opt.value = d.id;
        opt.textContent = d.label;
        selectEl.appendChild(opt);
      });
    }
    selectEl.value = currentId;
  }

  function syncTripMap(page, opts) {
    var mv = ui.mapView;
    var legend = $('#map-legend', page);
    var emptyEl = $('#map-empty', page);
    var countEl = $('#map-count', page);
    var selectEl = $('#map-plan-select', page);
    if (legend) legend.hidden = true;
    syncMapLegendUI(page);
    var plan = resolveMapPlan();
    if (!plan) {
      clearMapOverlays();
      mv.selectedId = null;
      if (selectEl) { selectEl.innerHTML = ''; selectEl.disabled = true; }
      if (countEl) countEl.textContent = '还没有保存的行程';
      if (emptyEl) {
        emptyEl.innerHTML =
          '<div class="map-empty-card">' +
            '<span class="empty-seal" aria-hidden="true">程</span>' +
            '<h2>还没有行程可以画在地图上</h2>' +
            '<p>先在行程手帖里新建一条行程、加入想去的地点，再回到这里看站序与示意连线。</p>' +
            '<button class="btn btn--primary" type="button" data-action="go-trips">去行程手帖新建</button>' +
          '</div>';
        emptyEl.hidden = false;
      }
      var card0 = $('#map-card', page);
      if (card0) { card0.hidden = true; card0.innerHTML = ''; }
      updateMapSelection();
      return;
    }
    if (selectEl) {
      syncPlanOptions(selectEl, summarizePlans().all, plan.id);
      selectEl.disabled = false;
    }
    var stopIds = plan.stops.map(Number);
    if (mv.selectedId != null && stopIds.indexOf(Number(mv.selectedId)) === -1) mv.selectedId = null;
    var markers = renderTripOverlays(plan);
    if (countEl) {
      countEl.textContent = '行程地图 · ' + plan.stops.length + ' 站' + (markers.length < plan.stops.length ? '（' + (plan.stops.length - markers.length) + ' 站缺坐标）' : '');
    }
    if (emptyEl) { emptyEl.hidden = true; emptyEl.innerHTML = ''; }
    if (opts && opts.fit) fitMapView('trips', mapCtl.markers);
    renderTripCard(plan);
    updateMapSelection();
  }

  function syncMapPage(opts) {
    opts = opts || {};
    var page = mainEl ? $('.map-page', mainEl) : null;
    if (!page || !mapCtl.mounted) return;
    var mv = ui.mapView;
    var ready = mapCtl.status === 'ready' && !!mapCtl.map;
    page.setAttribute('data-map-mode', mv.mode);

    $all('[data-action="map-mode"]', page).forEach(function (btn) {
      var on = btn.getAttribute('data-mode') === mv.mode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var bt = $('#map-benefit-tools', page);
    var tt = $('#map-trip-tools', page);
    if (bt) bt.hidden = mv.mode !== 'benefits';
    if (tt) tt.hidden = mv.mode !== 'trips';
    var toolbar = $('.map-toolbar', page);
    if (toolbar) {
      $all('button, input, select', toolbar).forEach(function (el) { el.disabled = !ready; });
    }
    var citySel = $('#map-city', page);
    if (citySel && citySel.value !== mv.city) citySel.value = mv.city;
    var searchEl = $('#map-search', page);
    if (searchEl && searchEl.value !== mv.query) searchEl.value = mv.query;
    syncMapFilterUI(page);

    var loading = $('#map-loading', page);
    var fallback = $('#map-fallback', page);
    var legend = $('#map-legend', page);
    var cardEl = $('#map-card', page);
    var emptyEl = $('#map-empty', page);
    var canvasEl = $('#map-canvas', page);
    var canvasLabel = mv.mode === 'trips' ? '高德地图 · 行程示意' : '高德地图 · 权益分布';
    if (canvasEl) canvasEl.setAttribute('aria-label', canvasLabel);

    if (!ready) {
      if (loading) loading.hidden = mapCtl.status !== 'loading';
      if (fallback) {
        if (mapCtl.status === 'error') {
          renderMapFallback(mapCtl.error);
          fallback.hidden = false;
        } else {
          fallback.hidden = true;
          fallback.innerHTML = '';
        }
      }
      if (legend) legend.hidden = true;
      syncMapLegendUI(page);
      if (cardEl) { cardEl.hidden = true; cardEl.innerHTML = ''; }
      if (emptyEl) { emptyEl.hidden = true; emptyEl.innerHTML = ''; }
      syncMapControls();
      return;
    }
    if (loading) loading.hidden = true;
    if (fallback) { fallback.hidden = true; fallback.innerHTML = ''; }
    syncCityBoundaries();

    if (mv.mode === 'benefits') {
      var res = Core.selectMapAttractions(mapCandidates(), state.visits, mv);
      var ids = {};
      res.items.forEach(function (a) { ids[a.id] = true; });
      if (mv.selectedId != null && !ids[Number(mv.selectedId)]) mv.selectedId = null;
      var focusedPinBefore = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.map-pin[data-attraction-id]') : null;
      var focusedPinBeforeId = focusedPinBefore ? Number(focusedPinBefore.getAttribute('data-attraction-id')) : null;
      renderBenefitOverlays(res.items);
      var countEl = $('#map-count', page);
      if (countEl) countEl.textContent = '显示 ' + res.items.length + ' / ' + ALL_SPOTS.length + ' 处地点';
      if (!res.items.length) {
        if (emptyEl) {
          emptyEl.innerHTML =
            '<div class="map-empty-card">' +
              '<span class="empty-seal" aria-hidden="true">寻</span>' +
              '<h2>没有符合条件的地点</h2>' +
              '<p>换个城市、等级、类别、权益类型、状态、预约要求、月份或关键词试试；也可以清除筛选，重新看全部 ' + ALL_SPOTS.length + ' 处地点。</p>' +
              '<button class="btn btn--primary" type="button" data-action="map-clear-filters">清除筛选</button>' +
            '</div>';
          emptyEl.hidden = false;
        }
        if (legend) legend.hidden = true;
        syncMapLegendUI(page);
      } else {
        if (emptyEl) { emptyEl.hidden = true; emptyEl.innerHTML = ''; }
        if (legend) {
          legend.innerHTML = mapLegendHTML();
          legend.hidden = false;
        }
        syncMapLegendUI(page);
        if (opts.fit) fitMapView('benefits', mapCtl.markers);
      }
      consumePendingMapFocus(res.items);
      renderMapCard();
      updateMapSelection();
      if (focusedPinBeforeId != null) {
        var pinsAfter = $all('.map-pin[data-attraction-id]', page);
        var restoreFocusEl = findMapPinById(pinsAfter, focusedPinBeforeId);
        if (!restoreFocusEl && mv.activePinId != null) restoreFocusEl = findMapPinById(pinsAfter, mv.activePinId);
        if (!restoreFocusEl) {
          var searchFocusEl = $('#map-search', page);
          if (searchFocusEl && !searchFocusEl.closest('[hidden]') && searchFocusEl.getClientRects().length > 0) {
            restoreFocusEl = searchFocusEl;
          } else {
            restoreFocusEl = $('[data-action="map-filter-toggle"]', page);
          }
        }
        focusMapPinElement(restoreFocusEl);
      }
    } else {
      syncTripMap(page, opts);
    }
    syncMapControls();
    consumePendingHomeMenu(page);
  }

  // ————————————————————— 轻提示与确认框 ——————————————————————————

  function toast(message, type) {
    var region = $('#toast-region');
    if (!region) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' toast--error' : (type === 'info' ? ' toast--info' : ''));
    el.textContent = String(message == null ? '' : message);
    region.appendChild(el);
    while (region.children.length > 3) region.removeChild(region.firstChild);
    window.setTimeout(function () { el.classList.add('is-in'); }, 20);
    window.setTimeout(function () {
      el.classList.remove('is-in');
      window.setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 260);
    }, type === 'error' ? 5400 : 5000);
  }

  function notifySaved(msg) {
    if (storageOk) toast(msg);
    else toast(msg + '（本次仅保存在当前页面，刷新会丢失）', 'error');
  }

  function lockBody() {
    var sheet = $('#sheet');
    var confirm = $('#confirm');
    var locked = !!((sheet && sheet.open) || (confirm && confirm.open));
    document.documentElement.classList.toggle('sheet-open', locked);
    document.body.classList.toggle('sheet-open', locked);
  }

  function settleConfirm(value) {
    var dialog = $('#confirm');
    var pending = ui.confirm;
    if (!dialog || !pending) return;
    ui.confirm = null;
    if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    lockBody();
    var last = pending.lastFocused;
    if (last && document.contains(last) && last.focus) {
      try { last.focus({ preventScroll: true }); } catch (e) { try { last.focus(); } catch (e2) { /* ignore */ } }
    }
    pending.resolve(!!value);
  }

  function confirmAction(opts) {
    return new Promise(function (resolve) {
      var dialog = $('#confirm');
      if (!dialog) {
        resolve(window.confirm((opts && opts.title ? opts.title + '\n\n' : '') + ((opts && opts.message) || '')));
        return;
      }
      if (ui.confirm) {
        resolve(false);
        return;
      }
      opts = opts || {};
      ui.confirm = { resolve: resolve, lastFocused: document.activeElement };
      dialog.innerHTML =
        '<div class="confirm-inner confirm-inner--folio" role="document">' +
          '<div class="confirm-mark" aria-hidden="true">' + esc(opts.mark || '！') + '</div>' +
          '<h2 class="confirm-title" id="confirm-title">' + esc(opts.title || '请确认') + '</h2>' +
          '<p class="confirm-message" id="confirm-message">' + esc(opts.message || '') + '</p>' +
          '<div class="confirm-actions">' +
            '<button class="btn btn--ghost" type="button" data-confirm-cancel data-autofocus>' + esc(opts.cancelLabel || '取消') + '</button>' +
            '<button class="btn ' + (opts.danger ? 'btn--cinnabar' : 'btn--primary') + '" type="button" data-confirm-ok>' + esc(opts.confirmLabel || '确定') + '</button>' +
          '</div>' +
        '</div>';
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      lockBody();
      var cancelBtn = dialog.querySelector('[data-confirm-cancel]');
      if (cancelBtn) cancelBtn.focus();
    });
  }

  function getFocusable(root) {
    var selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return $all(selector, root).filter(function (el) {
      if (el.hasAttribute('hidden')) return false;
      if (el.closest('[hidden]')) return false;
      return el.getClientRects().length > 0 || el === document.activeElement;
    });
  }

  function trapTab(e, dialog) {
    if (e.key !== 'Tab' || !dialog || !dialog.open) return;
    var list = getFocusable(dialog);
    if (!list.length) {
      e.preventDefault();
      return;
    }
    var first = list[0];
    var last = list[list.length - 1];
    var active = document.activeElement;
    if (!dialog.contains(active)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  // ————————————————————— 弹层基础 ————————————————————————————

  function sheetHeadHTML(kicker, title, wide, opts) {
    opts = opts || {};
    var afterTitleHTML = typeof opts.afterTitleHTML === 'string' ? opts.afterTitleHTML : '';
    return (
      '<div class="sheet-inner sheet-inner--folio' + (wide ? ' sheet-inner--wide' : '') + '">' +
        '<div class="sheet-head">' +
          '<div class="sheet-head-copy">' +
            '<div class="sheet-kicker">' + esc(kicker) + '</div>' +
            '<h2 class="sheet-title" id="sheet-title">' + esc(title) + '</h2>' +
            afterTitleHTML +
          '</div>' +
          '<button class="icon-btn sheet-close" type="button" data-action="sheet-close" aria-label="关闭弹层">' + icon('close') + '</button>' +
        '</div>' +
        '<div class="sheet-body">'
    );
  }

  function sheetFootHTML() {
    return '</div></div>';
  }

  function globalSearchResultsHTML(query) {
    var q = String(query || '').trim();
    if (!q) {
      var suggestions = ['西安', '博物馆', '亲子', '免费开放', '华山'];
      return '<div class="global-search-hint">' +
        '<p>输入地点名称、城市、区县、类别、标签或行程名称；按 Ctrl / Cmd + K 可随时打开。</p>' +
        '<p class="global-search-sugg">试试：' + suggestions.map(function (term) {
          return '<button class="global-search-sugg-btn" type="button" data-action="global-search-fill" data-term="' + esc(term) + '">' + esc(term) + '</button>';
        }).join('') + '</p>' +
      '</div>';
    }
    var spots = Core.filterAttractions(ALL_SPOTS, { query: q }, state.visits).slice(0, 30);
    var lower = q.toLowerCase();
    var plans = state.plans.filter(function (p) {
      return (String(p.title || '') + ' ' + String(p.note || '') + ' ' + String(p.date || '')).toLowerCase().indexOf(lower) !== -1;
    }).slice(0, 10);
    if (!spots.length && !plans.length) {
      return '<div class="global-search-empty"><p>没有找到与「' + esc(q) + '」匹配的地点或行程。</p><p class="muted-line">可以换一个关键词，或去权益清单按城市、等级与类型筛选。</p></div>';
    }
    var html = '';
    if (spots.length) {
      html += '<section class="global-search-section" aria-label="地点结果">' +
        '<h3 class="global-search-heading">地点 <small>' + spots.length + ' 条' + (spots.length === 30 ? ' · 仅显示前 30 条' : '') + '</small></h3>' +
        '<div class="quick-log-list global-search-list">' + spots.map(function (a) { return quickLogItemHTML(a); }).join('') + '</div>' +
      '</section>';
    }
    if (plans.length) {
      html += '<section class="global-search-section" aria-label="行程结果">' +
        '<h3 class="global-search-heading">行程 <small>' + plans.length + ' 条</small></h3>' +
        '<div class="global-search-plans">' + plans.map(function (p) {
          return '<button class="global-search-plan" type="button" data-action="go-plan" data-plan-id="' + esc(p.id) + '">' +
            '<span class="global-search-plan-title">' + esc(p.title) + '</span>' +
            '<span class="global-search-plan-meta">' + esc(p.date + ' ' + Core.weekdayCN(p.date)) + ' · ' + (p.stops ? p.stops.length : 0) + ' 站</span>' +
          '</button>';
        }).join('') + '</div>' +
      '</section>';
    }
    return html;
  }

  function renderGlobalSearchSheet() {
    var sheet = ui.sheet;
    var q = sheet && typeof sheet.query === 'string' ? sheet.query : '';
    return (
      sheetHeadHTML('全站搜索', '搜索地点与行程', false) +
        '<div class="global-search-bar">' +
          '<div class="search-box search-box--sm">' +
            icon('search') +
            '<label class="visually-hidden" for="global-search-input">全站搜索</label>' +
            '<input class="search-input" id="global-search-input" type="search" value="' + esc(q) + '" placeholder="搜地点、城市、类别、别名或行程" autocomplete="off" spellcheck="false">' +
          '</div>' +
        '</div>' +
        '<div id="global-search-results" class="global-search-results" aria-live="polite">' + globalSearchResultsHTML(q) + '</div>' +
      sheetFootHTML()
    );
  }

  function openGlobalSearch() {
    if (ui.sheet && ui.sheet.type === 'global-search') {
      focusInSheet('#global-search-input');
      return;
    }
    ui.sheet = { type: 'global-search', query: '' };
    presentSheet({ focusSelector: '#global-search-input' });
  }

  function focusInSheet(selector) {
    var dialog = $('#sheet');
    if (!dialog) return;
    var el = selector ? dialog.querySelector(selector) : null;
    if (!el) el = dialog.querySelector('.sheet-close');
    if (el && el.focus) {
      try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* ignore */ } }
    }
  }

  function renderSheet(opts) {
    opts = opts || {};
    var dialog = $('#sheet');
    if (!dialog || !ui.sheet) return;
    var prevBody = dialog.querySelector('.sheet-body');
    var prevScroll = prevBody ? prevBody.scrollTop : 0;
    var html;
    if (ui.sheet.type === 'detail') html = renderDetailSheet();
    else if (ui.sheet.type === 'quick-log') html = renderQuickLogSheet();
    else if (ui.sheet.type === 'global-search') html = renderGlobalSearchSheet();
    else if (ui.sheet.type === 'plan-editor') html = renderPlanEditorSheet();
    else if (ui.sheet.type === 'route-adopt') html = renderRouteAdoptSheet();
    else html = '';
    dialog.innerHTML = html;
    if (opts.keepScroll) {
      var newBody = dialog.querySelector('.sheet-body');
      if (newBody) newBody.scrollTop = opts.scrollTop != null ? opts.scrollTop : prevScroll;
    }
    if (ui.sheet && ui.sheet.type === 'detail') bindDetailFoldState(dialog);
    if (opts.focusSelector) focusInSheet(opts.focusSelector);
  }

  function bindDetailFoldState(dialog) {
    if (!dialog || !ui.sheet || ui.sheet.type !== 'detail') return;
    var planAdd = dialog.querySelector('.plan-add');
    if (planAdd) {
      planAdd.addEventListener('toggle', function () {
        if (ui.sheet && ui.sheet.type === 'detail' && dialog.contains(planAdd)) ui.sheet.planAddOpen = !!planAdd.open;
      });
    }
    var note = dialog.querySelector('.detail-note');
    if (note) {
      note.addEventListener('toggle', function () {
        if (ui.sheet && ui.sheet.type === 'detail' && dialog.contains(note)) ui.sheet.noticeOpen = !!note.open;
      });
    }
  }

  function presentSheet(opts) {
    opts = opts || {};
    var dialog = $('#sheet');
    if (!dialog || !ui.sheet) return;
    if (!dialog.open) {
      ui.sheetLastFocused = document.activeElement;
      renderSheet({});
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      lockBody();
      focusInSheet(opts.focusSelector || '.sheet-close');
    } else {
      renderSheet({ keepScroll: opts.keepScroll !== false, scrollTop: opts.scrollTop, focusSelector: opts.focusSelector });
      lockBody();
    }
  }

  function closeSheet(opts) {
    opts = opts || {};
    cancelEditorDrag();
    var dialog = $('#sheet');
    if (dialog && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    var last = ui.sheetLastFocused;
    ui.sheet = null;
    ui.planDraft = null;
    ui.routeDraft = null;
    ui.sheetLastFocused = null;
    lockBody();
    if (opts.restoreFocus !== false && last && document.contains(last) && last.focus) {
      try { last.focus({ preventScroll: true }); } catch (e) { try { last.focus(); } catch (e2) { /* ignore */ } }
    }
  }

  // ————————————————————— 景点详情弹层 ——————————————————————————

  function detailCitationHTML(a, freeOpen, paidOpen) {
    var num = ('000' + String(a.id)).slice(-3);
    var parts = ['第 ' + num + ' 号', '简称 ' + (a.shortName || '—')];
    var aliases = (a.aliases || []).filter(function (x) { return x; });
    if (aliases.length) parts.push('又称 ' + aliases.join('、'));
    return '<p class="detail-citation">' + esc(parts.join(' · ')) + '</p>';
  }

  function renderDetailSheet() {
    var sheet = ui.sheet;
    if (!sheet || sheet.type !== 'detail') return '';
    var a = ATTR_BY_ID[sheet.attractionId];
    if (!a) return '';
    var today = Core.todayISO();
    var info = getCardInfo(today);
    var u = Core.usageOf(a, state.visits);
    var season = seasonInfoFor(a);
    var visits = visitsFor(a.id);
    var freeOpen = isFreeOpen(a);
    var paidOpen = isPaidOpen(a);
    var referenceOpen = freeOpen || paidOpen;
    var save = referenceOpen ? 0 : Core.round2(a.gatePrice - a.cardPrice);
    var free = !referenceOpen && a.cardPrice === 0;
    var kicker = a.city + ' · ' + a.area + ' · ' + gradeDetailLabel(a.grade) + ' · ' + a.category + (freeOpen ? ' · 免费开放地点' : (paidOpen ? ' · 付费参考地点' : ''));
    var seasonDetailFlag = season.highlight
      ? (referenceOpen ? '<span class="season-flag detail-season-flag">本月推荐</span>' : '<span class="season-flag detail-season-flag">本月推荐 · 还有 ' + esc(String(season.remaining)) + ' 次</span>')
      : '';

    var usageTitle;
    var usageDesc;
    var usagePanel;
    var logPanel = '';

    if (referenceOpen) {
      usagePanel =
        '<section class="usage-panel usage-panel--free" aria-labelledby="usage-heading">' +
          '<div class="usage-head">' +
            '<div><span class="mini-label">到访记录</span><strong class="usage-title" id="usage-heading">已到访 ' + u.used + ' 次</strong></div>' +
          '</div>' +
          '<p class="usage-desc">' + (freeOpen ? '免费开放地点' : '付费参考地点') + '，不计入年卡次数、回本与待用免费价值；每次到访都可记录日期与备注，不限次数。</p>' +
        '</section>';
      logPanel =
        '<section class="log-panel" aria-labelledby="log-heading">' +
          '<h3 class="panel-title" id="log-heading">记一次到访 <small>' + (freeOpen ? '免费开放地点' : '付费参考地点') + ' · 不计入年卡</small></h3>' +
          '<form class="log-form" data-form="log-visit" id="log-visit-form" novalidate>' +
            '<input type="hidden" name="attractionId" value="' + a.id + '">' +
            '<div class="form-grid">' +
              '<div class="field">' +
                '<label for="log-visit-date">到访日期 <span class="label-hint">可选今天或之前</span></label>' +
                '<input id="log-visit-date" name="date" type="date" value="' + today + '" max="' + today + '" required>' +
              '</div>' +
              '<div class="field">' +
                '<label for="log-visit-note">备注 <span class="label-hint">选填，最多 60 字</span></label>' +
                '<textarea id="log-visit-note" name="note" maxlength="60" rows="2" placeholder="和谁一起、看了什么、下次还想再来吗"></textarea>' +
                '<span class="char-count" id="log-note-count" aria-hidden="true">0/60</span>' +
              '</div>' +
            '</div>' +
            '<p class="form-error" id="log-error" role="alert" tabindex="-1" hidden></p>' +
            '<div class="form-actions">' +
              '<button class="btn btn--cinnabar" type="submit">' + icon('stamp') + '记一次到访</button>' +
              '<span class="form-hint">不限次数 · 不计入年卡次数与省钱统计</span>' +
            '</div>' +
          '</form>' +
        '</section>';
    } else {
      if (u.exhausted) usageTitle = '已用完';
      else usageTitle = '还剩 ' + (u.remaining || 0) + ' 次';
      usageDesc = free
        ? '共 ' + a.limit + ' 次免费权益，已记录 ' + u.used + ' 次' + (u.exhausted ? '，可用次数已全部用完。' : '。')
        : '共 ' + a.limit + ' 次补贴票入园权益，已记录 ' + u.used + ' 次' + (u.exhausted ? '，可用次数已全部用完。' : '。') + '每次入园按卡内价 ¥' + money(a.cardPrice) + ' 补差，本册按门票差价累计节省。';
      if (info.activationDate) {
        usageDesc += ' 卡片有效期为 ' + info.activationDate + ' 至 ' + info.expiryDate + (info.status === 'expired' ? '（已到期）' : '') + '。';
      } else {
        usageDesc += ' 尚未设置激活日，记录时不会校验 365 天有效期。';
      }

      usagePanel =
        '<section class="usage-panel" aria-labelledby="usage-heading">' +
          '<div class="usage-head">' +
            '<div><span class="mini-label">我的使用进度</span><strong class="usage-title" id="usage-heading">' + esc(usageTitle) + '</strong></div>' +
            dotsHTML(a, u, true) +
          '</div>' +
          '<p class="usage-desc">' + esc(usageDesc) + '</p>' +
        '</section>';

      if (u.exhausted) {
        logPanel =
          '<div class="notice notice--warn">这项权益的 ' + a.limit + ' 次可用次数已经全部记录完毕，不能继续打卡。若记录有误，可在入园历史里删除对应记录后再记。</div>';
      } else if (info.activationDate && info.status === 'unactivated') {
        logPanel =
          '<div class="notice notice--warn">卡片将于 ' + esc(info.activationDate) + ' 激活；激活日之前还不能记录入园。请先在「我的行囊」核对激活日。<br><button class="link-btn" type="button" data-action="go-settings">去修改激活日</button></div>';
      } else {
        logPanel =
          '<section class="log-panel" aria-labelledby="log-heading">' +
            '<h3 class="panel-title" id="log-heading">记一次入园 <small>只用于个人统计</small></h3>' +
            (!info.activationDate ? '<div class="notice notice--info">还没有设置激活日：记录可以先保存，但不会校验 365 天有效期，补填后更准确。</div>' : '') +
            (info.activationDate && info.status === 'expired' ? '<div class="notice notice--warn">卡片已于 ' + esc(info.expiryDate) + ' 到期；这里只能补记有效期内的入园日期。</div>' : '') +
            '<form class="log-form" data-form="log-visit" id="log-visit-form" novalidate>' +
              '<input type="hidden" name="attractionId" value="' + a.id + '">' +
              '<div class="form-grid">' +
                '<div class="field">' +
                  '<label for="log-visit-date">入园日期 <span class="label-hint">可选今天或之前</span></label>' +
                  '<input id="log-visit-date" name="date" type="date" value="' + today + '" max="' + today + '" required>' +
                '</div>' +
                '<div class="field">' +
                  '<label for="log-visit-note">备注 <span class="label-hint">选填，最多 60 字</span></label>' +
                  '<textarea id="log-visit-note" name="note" maxlength="60" rows="2" placeholder="和谁一起、看了什么、下次还想再来吗"></textarea>' +
                  '<span class="char-count" id="log-note-count" aria-hidden="true">0/60</span>' +
                '</div>' +
              '</div>' +
              '<p class="form-error" id="log-error" role="alert" tabindex="-1" hidden></p>' +
              '<div class="form-actions">' +
                '<button class="btn btn--cinnabar" type="submit">' + icon('stamp') + '记一次入园</button>' +
                '<span class="form-hint">本次预计省下 ¥' + money(save) + ' · 将扣 1 次可用次数</span>' +
              '</div>' +
            '</form>' +
          '</section>';
      }
    }

    var historyHTML = '';
    if (!visits.length) {
      historyHTML = referenceOpen
        ? '<p class="muted-line">还没有到访记录。每次到访后记一笔，日期与备注会保存在本机。</p>'
        : '<p class="muted-line">还没有记录。每次入园后记一笔，剩余次数与回本进度会自动更新。</p>';
    } else {
      historyHTML = '<ul class="visit-history">';
      visits.forEach(function (v) {
        historyHTML +=
          '<li>' +
            '<span class="vh-date">' + esc(v.date) + '<small>' + esc(Core.weekdayCN(v.date)) + '</small></span>' +
            '<span class="vh-main">' +
              (v.note ? '<span class="vh-note">' + esc(v.note) + '</span>' : '<span class="vh-note vh-note--empty">未写备注</span>') +
              (referenceOpen ? '<small>' + (freeOpen ? '免费开放地点 · 不计入省钱统计' : '付费参考地点 · 非年卡权益 · 不计入省钱统计') + '</small>' : '<small>本次节省 +¥' + money(save) + '</small>') +
            '</span>' +
            '<button class="icon-btn icon-btn--danger" type="button" data-action="delete-visit" data-visit-id="' + esc(v.id) + '" data-source="detail" aria-label="删除 ' + esc(v.date) + ' 的' + (referenceOpen ? '到访' : '入园') + '记录" title="删除这条记录">' + icon('trash') + '</button>' +
          '</li>';
      });
      historyHTML += '</ul>';
    }

    var futurePlans = summarizePlans().future;
    var planFoldHint = futurePlans.length ? '已有 ' + futurePlans.length + ' 条未来行程，可直接加入或新建' : '新建一条行程并加入';
    var planAddHTML =
      '<details class="plan-add" aria-labelledby="plan-add-heading"' + (ui.sheet && ui.sheet.planAddOpen ? ' open' : '') + '>' +
        '<summary class="plan-add-summary fold-summary">' +
          '<span class="fold-summary-main">' +
            '<span class="panel-title plan-add-title" id="plan-add-heading">加入行程 <small>顺手排进下一次出发</small></span>' +
            '<span class="fold-summary-hint">' + esc(planFoldHint) + '</span>' +
          '</span>' +
          '<span class="fold-chevron" aria-hidden="true">' + icon('chevron') + '</span>' +
        '</summary>' +
        '<div class="plan-add-body">' +
          '<p class="muted-line">把它加进一条未来的行程，或者直接为它新建一条。</p>';
    if (futurePlans.length) {
      var opts = '';
      futurePlans.forEach(function (entry) {
        opts += '<option value="' + esc(entry.plan.id) + '">' + esc(entry.plan.title + ' · ' + entry.plan.date + ' ' + Core.weekdayCN(entry.plan.date)) + '</option>';
      });
      planAddHTML +=
        '<form class="plan-add-form" data-form="add-to-plan" id="add-to-plan-form" novalidate>' +
          '<input type="hidden" name="attractionId" value="' + a.id + '">' +
          '<div class="field"><label for="plan-add-existing">选择已有行程</label><select id="plan-add-existing" name="planId">' + opts + '</select></div>' +
          '<button class="btn btn--ghost" type="submit">' + icon('plus') + '加入所选行程</button>' +
        '</form>' +
        '<div class="or-line">或者新建一条</div>';
    } else {
      planAddHTML += '<p class="muted-line">当前没有未来的行程，直接在下面新建一条即可。</p>';
    }
    planAddHTML +=
        '<form class="plan-add-form" data-form="new-plan-add" id="new-plan-add-form" novalidate>' +
          '<input type="hidden" name="attractionId" value="' + a.id + '">' +
          '<div class="field">' +
            '<label for="plan-add-title-input">新行程名称 <span class="label-hint">最多 30 字</span></label>' +
            '<input id="plan-add-title-input" name="title" type="text" maxlength="30" autocomplete="off" placeholder="例如：周六亲子小环线">' +
          '</div>' +
          '<div class="field">' +
            '<label for="plan-add-date">出发日期</label>' +
            '<input id="plan-add-date" name="date" type="date" value="' + nextSaturday(today) + '" required>' +
          '</div>' +
          '<p class="form-error" id="plan-add-error" role="alert" tabindex="-1" hidden></p>' +
          '<button class="btn btn--primary" type="submit">' + icon('plus') + '新建行程并加入</button>' +
        '</form>' +
        '</div>' +
      '</details>';

    var noticeFoldHint = referenceOpen ? '预约、性质说明与官方公告口径' : '预约、次数、使用规则与目录版本说明';
    var noteHead =
      '<summary class="detail-note-summary fold-summary">' +
        '<span class="fold-summary-main">' +
          '<span class="detail-note-title" id="notice-heading">行前须知与口径说明</span>' +
          '<span class="fold-summary-hint">' + esc(noticeFoldHint) + '</span>' +
        '</span>' +
        '<span class="fold-chevron" aria-hidden="true">' + icon('chevron') + '</span>' +
      '</summary>';
    var noteOpenAttr = ui.sheet && ui.sheet.noticeOpen ? ' open' : '';
    var noteHTML;
    if (referenceOpen) {
      noteHTML =
        '<details class="detail-note" aria-labelledby="notice-heading"' + noteOpenAttr + '>' +
          noteHead +
          '<div class="detail-note-body">' +
            '<p>预约：' + (a.reservationDays > 0 ? '本册参考清单标注通常需提前 ' + a.reservationDays + ' 天预约；请以景区官方公告与官方小程序实际预约为准。' : '本册参考清单标注为无需提前预约；周末与节假日仍建议出发前确认开放与预约要求。') + '</p>' +
            '<p>性质：' + (freeOpen ? '免费开放地点（非年卡权益）' : '付费参考地点（非年卡权益）') + '，不计入年卡次数、回本与待用免费价值；到访记录不限次数，仅作为你的个人足迹。</p>' +
            '<p>' + (freeOpen ? '开放提示：' : '参考提示：') + esc(freeOpen ? a.freeNote : a.paidNote) + '</p>' +
            '<p>以上为年卡之外的' + (freeOpen ? '免费开放地点' : '付费参考地点') + '清单（目录版本 ' + esc(META.catalogVersion) + '）；开放时间仅供参考，票价、预约、闭园与园内另收费项目均以景区官方公告为准。</p>' +
          '</div>' +
        '</details>';
    } else {
      noteHTML =
        '<details class="detail-note" aria-labelledby="notice-heading"' + noteOpenAttr + '>' +
          noteHead +
          '<div class="detail-note-body">' +
            '<p>预约：' + (a.reservationDays > 0 ? '本册目录标注需提前 ' + a.reservationDays + ' 天预约，行程页会按出发日倒推出最晚预约日；请以官方小程序实际可约场次为准。' : '本册目录标注为当天可约；周末与节假日仍建议提前在官方小程序确认。') + '</p>' +
            '<p>次数：本卡权益限 ' + a.limit + ' 次' + (free ? '，免费权益。' : '，补贴票每次入园按卡内价 ¥' + money(a.cardPrice) + ' 补差。') + '本册只统计你手动记录的入园次数。</p>' +
            '<p>使用规则：' + esc(a.rule) + '。具体以官方小程序当日展示为准。</p>' +
            '<p>以上按最新签约资源（2027.3）整理；开放时间仅供参考，场次、闭园、节假日加价与预约规则以「畅游西安 / 陕西旅游年票」官方小程序实时展示为准。</p>' +
          '</div>' +
        '</details>';
    }

    var gradePart = a.grade && a.grade !== '—' ? a.grade + ' · ' : '无等级 · ';
    var referenceMeta = gradePart + a.category;
    var bannerSeal = '<span class="detail-banner-seal" aria-hidden="true">' + icon('stamp') + '</span>';
    var bannerHTML = referenceOpen
      ? '<div class="detail-banner detail-banner--' + (freeOpen ? 'free' : 'paid') + '">' +
          bannerSeal +
          '<div class="detail-banner-cell"><span>门票参考价</span><strong>' + (freeOpen ? '免费' : '¥' + money(a.gatePrice)) + '</strong></div>' +
          '<div class="detail-banner-cell detail-banner-cell--ref"><span>年卡统计</span><strong>非年卡权益</strong><em>不计入</em></div>' +
          '<div class="detail-banner-cell detail-banner-cell--save"><span>已到访</span><strong>' + u.used + ' 次</strong></div>' +
        '</div>'
      : '<div class="detail-banner">' +
          bannerSeal +
          '<div class="detail-banner-cell"><span>门票参考价</span><strong>¥' + money(a.gatePrice) + '</strong></div>' +
          '<div class="detail-banner-cell"><span>卡内权益</span><strong>' + (free ? '免费' : '补 ¥' + money(a.cardPrice)) + '</strong></div>' +
          '<div class="detail-banner-cell detail-banner-cell--save"><span>单次省下</span><strong>+¥' + money(save) + '</strong></div>' +
        '</div>';

    var hoursFactHTML =
      '<div class="detail-fact detail-fact--hours">' + icon('clock') +
        '<div><span>开放时间</span><strong>' + esc(spotHoursText(a)) + '</strong><small>' + esc(a.hoursNote || '') + '</small></div>' +
      '</div>';
    var factsHTML = referenceOpen
      ? '<div class="detail-facts">' +
          '<div class="detail-fact">' + icon('pin') + '<div><span>所在城市</span><strong>' + esc(a.city + ' · ' + a.area) + '</strong><small>' + esc(referenceMeta) + '</small></div></div>' +
          hoursFactHTML +
          '<div class="detail-fact">' + icon('info') + '<div><span>预约 / 性质</span><strong>' + (freeOpen ? '免费开放地点（非年卡权益）' : '付费参考地点（非年卡权益）') + '</strong><small>' + (a.reservationDays > 0 ? '建议提前 ' + a.reservationDays + ' 天预约' : '无需提前预约') + ' · 以景区官方公告为准</small></div></div>' +
          '<div class="detail-fact">' + icon('ticket') + '<div><span>参考价</span><strong>' + (freeOpen ? '免费' : '¥' + money(a.gatePrice)) + '</strong><small>非年卡权益 · 不计入年卡统计</small></div></div>' +
          '<div class="detail-fact detail-fact--season' + (season.highlight ? ' is-season' : '') + '">' + icon('calendar') + '<div><span>推荐游玩</span><strong>' + esc(season.text) + '</strong>' + seasonDetailFlag + '</div></div>' +
        '</div>'
      : '<div class="detail-facts">' +
          '<div class="detail-fact">' + icon('pin') + '<div><span>所在城市</span><strong>' + esc(a.city + ' · ' + a.area) + '</strong><small>' + esc(referenceMeta) + '</small></div></div>' +
          hoursFactHTML +
          '<div class="detail-fact">' + icon('info') + '<div><span>预约规则</span><strong>' + (a.reservationDays > 0 ? '需提前 ' + a.reservationDays + ' 天预约' : '当天可约') + '</strong><small>按行程日倒推预约截止日</small></div></div>' +
          '<div class="detail-fact">' + icon('ticket') + '<div><span>权益次数</span><strong>' + (free ? '免费 · 限 ' + a.limit + ' 次' : '补贴票 · 限 ' + a.limit + ' 次') + '</strong><small>' + (free ? '有效期内可用' : '每次按卡内价补差') + '</small></div></div>' +
          '<div class="detail-fact detail-fact--season' + (season.highlight ? ' is-season' : '') + '">' + icon('calendar') + '<div><span>推荐游玩</span><strong>' + esc(season.text) + '</strong>' + seasonDetailFlag + '</div></div>' +
        '</div>';

    var ruleHTML = freeOpen
      ? '<p class="detail-rule detail-rule--free"><span>开放提示</span><strong>' + esc(a.freeNote) + '</strong></p>'
      : (paidOpen
        ? '<p class="detail-rule detail-rule--paid"><span>参考提示</span><strong>' + esc(a.paidNote) + '</strong></p>'
        : '<p class="detail-rule"><span>使用规则</span><strong>' + esc(a.rule) + '</strong></p>');

    var sealType = freeOpen ? 'freeopen' : (paidOpen ? 'paid' : (a.cardPrice > 0 ? 'discount' : 'free'));
    var wanted = isFavorite(a.id);
    var introHTML =
      '<div class="detail-intro">' +
        '<p class="detail-blurb">' + esc(a.blurb || '') + '</p>' +
        '<span class="detail-kind-seal detail-kind-seal--' + sealType + '">' + esc(ledgerTypeText(a)) + '</span>' +
        '<div class="detail-tags">' + (a.tags || []).map(function (t) { return '<span class="detail-tag">' + esc(t) + '</span>'; }).join('') + '</div>' +
        '<button class="btn btn--ghost detail-map-btn" type="button" data-action="show-on-map" data-id="' + a.id + '">' + icon('map') + '在地图上看</button>' +
        '<button class="btn btn--ghost detail-fav-btn' + (wanted ? ' is-wanted' : '') + '" type="button" data-action="toggle-favorite" data-id="' + a.id + '" aria-pressed="' + (wanted ? 'true' : 'false') + '" title="' + (wanted ? '已在想去清单' : '加入想去清单') + '">' + icon('star') + (wanted ? '已想去' : '想去') + '</button>' +
        '<button class="btn btn--ghost detail-share-btn" type="button" data-action="share-attraction" data-id="' + a.id + '">' + icon('share') + '分享</button>' +
        (referenceOpen ? '<p class="detail-coord-note">' + icon('info') + '参考地点的坐标与开放信息来自公开资料整理，未逐一现场核验；出发前请以景区官方位置与公告为准。</p>' : '') +
      '</div>';

    var historyPanelHTML =
      '<section class="history-panel" aria-labelledby="history-heading">' +
        '<h3 class="panel-title" id="history-heading">' + (referenceOpen ? '到访历史' : '入园历史') + ' <small>' + (visits.length ? '共 ' + visits.length + ' 条' : '暂无') + '</small></h3>' +
        historyHTML +
      '</section>';

    return (
      sheetHeadHTML(kicker, a.name, false, { afterTitleHTML: detailCitationHTML(a, freeOpen, paidOpen) }) +
        introHTML +
        '<div class="detail-layout">' +
          '<div class="detail-main">' +
            bannerHTML +
            factsHTML +
            ruleHTML +
            usagePanel +
            logPanel +
          '</div>' +
          '<aside class="detail-aside">' +
            historyPanelHTML +
            planAddHTML +
            noteHTML +
          '</aside>' +
        '</div>' +
      sheetFootHTML()
    );
  }

  // ————————————————————— 行程编辑器弹层 ——————————————————————————

  function editorSelectedListHTML(draft) {
    if (!draft.stops.length) {
      return '<p class="pick-empty">还没有选景点。在右侧候选里勾选，或点上方「按偏好挑 3 处」。</p>';
    }
    var html = '';
    draft.stops.forEach(function (id, idx) {
      var a = ATTR_BY_ID[id];
      if (!a) return;
      var freeOpen = isFreeOpen(a);
      var paidOpen = isPaidOpen(a);
      var metaText = freeOpen ? '免费开放地点 · 非年卡' : (paidOpen ? '付费参考地点 · 非年卡 · 参考门票 ¥' + money(a.gatePrice) : (a.cardPrice === 0 ? '免费 · 限 ' + a.limit + ' 次' : '卡内 ¥' + money(a.cardPrice) + ' · 限 ' + a.limit + ' 次'));
      html +=
        '<div class="selected-item" data-stop-index="' + idx + '" title="按住拖动可调整站序">' +
          '<span class="sel-grip" aria-hidden="true"></span>' +
          '<span class="sel-order" aria-hidden="true">' + (idx + 1) + '</span>' +
          '<span class="sel-main"><strong>' + esc(a.shortName || a.name) + '</strong><small>' + esc(a.city + ' · ' + a.area + ' · ' + metaText) + '</small></span>' +
          '<span class="sel-actions">' +
            '<button class="icon-btn icon-btn--sm" type="button" data-action="editor-move" data-dir="-1" data-index="' + idx + '" aria-label="上移「' + esc(a.shortName || a.name) + '」" title="上移"' + (idx === 0 ? ' disabled' : '') + '>' + icon('chevron', 'rot-180') + '</button>' +
            '<button class="icon-btn icon-btn--sm" type="button" data-action="editor-move" data-dir="1" data-index="' + idx + '" aria-label="下移「' + esc(a.shortName || a.name) + '」" title="下移"' + (idx === draft.stops.length - 1 ? ' disabled' : '') + '>' + icon('chevron') + '</button>' +
            '<button class="icon-btn icon-btn--sm icon-btn--danger" type="button" data-action="editor-remove" data-index="' + idx + '" aria-label="移除「' + esc(a.shortName || a.name) + '」" title="移除">' + icon('close') + '</button>' +
          '</span>' +
        '</div>';
    });
    return html || '<p class="pick-empty">还没有选景点。</p>';
  }

  function editorCandidateList(draft) {
    var list = Core.filterAttractions(ALL_SPOTS, {
      city: draft.city,
      category: draft.category,
      query: draft.pickerQuery
    }, state.visits);
    return list.slice().sort(function (a, b) {
      var ea = Core.usageOf(a, state.visits).exhausted ? 1 : 0;
      var eb = Core.usageOf(b, state.visits).exhausted ? 1 : 0;
      if (ea !== eb) return ea - eb;
      var fa = a.cardPrice === 0 ? 0 : 1;
      var fb = b.cardPrice === 0 ? 0 : 1;
      if (fa !== fb) return fa - fb;
      return (b.gatePrice - b.cardPrice) - (a.gatePrice - a.cardPrice) || (a.id - b.id);
    });
  }

  function editorPickerListHTML(draft) {
    var candidates = editorCandidateList(draft);
    if (!candidates.length) {
      return '<p class="pick-empty">这个城市与偏好下没有匹配的景点，换个偏好或清空搜索词试试。</p>';
    }
    var html = '';
    candidates.forEach(function (a) {
      var u = Core.usageOf(a, state.visits);
      var freeOpen = isFreeOpen(a);
      var paidOpen = isPaidOpen(a);
      var referenceOpen = freeOpen || paidOpen;
      var selected = draft.stops.indexOf(a.id) !== -1;
      var exhausted = !referenceOpen && u.exhausted;
      var side = freeOpen
        ? '<em class="mini-free">免费开放</em>'
        : (paidOpen
          ? '<em class="mini-pay">付费参考 ¥' + money(a.gatePrice) + '</em>'
          : (exhausted
            ? '<em class="mini-warn">已用完</em>'
            : (a.cardPrice === 0 ? '<em class="mini-free">免费</em>' : '<em class="mini-pay">补 ¥' + money(a.cardPrice) + '</em>')));
      var small = freeOpen
        ? (a.area + ' · ' + a.category + ' · 免费开放地点（非年卡）')
        : (paidOpen
          ? (a.area + ' · ' + a.category + ' · 付费参考地点（非年卡）')
          : (a.area + ' · ' + a.category + ' · ' + (a.cardPrice === 0 ? '限 ' + a.limit + ' 次' + (exhausted ? ' · 已用完' : ' · 剩 ' + (u.remaining || 0) + ' 次') : '门市 ¥' + money(a.gatePrice) + ' · 限 ' + a.limit + ' 次')));
      html +=
        '<label class="pick-option' + (selected ? ' is-checked' : '') + (exhausted ? ' is-exhausted' : '') + '">' +
          '<input type="checkbox" data-editor-check value="' + a.id + '"' + (selected ? ' checked' : '') + (exhausted ? ' disabled' : '') + '>' +
          '<span class="pick-check" aria-hidden="true">' + icon('check') + '</span>' +
          '<span class="pick-option-main"><strong>' + esc(a.shortName || a.name) + '</strong><small>' + esc(small) + '</small></span>' +
          '<span class="pick-option-side">' + side + '</span>' +
        '</label>';
    });
    return html;
  }

  function renderPlanEditorSheet() {
    var draft = ui.planDraft;
    if (!draft) return '';
    var isEdit = !!draft.id;
    var cityOpts = '';
    CITIES.forEach(function (c) {
      cityOpts += '<option value="' + esc(c.name) + '"' + (draft.city === c.name ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    });
    var catOpts = '<option value="全部"' + (draft.category === '全部' ? ' selected' : '') + '>全部类别</option>';
    CATEGORIES.forEach(function (c) {
      catOpts += '<option value="' + esc(c) + '"' + (draft.category === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    });
    var candidates = editorCandidateList(draft);
    var noteLen = String(draft.note || '').length;

    return (
      sheetHeadHTML('行程手帖 · 编辑器', isEdit ? '编辑「' + draft.title + '」' : '写一条新行程', true) +
        '<form data-form="save-plan" id="plan-editor-form" novalidate>' +
          '<div class="editor-fields">' +
            '<div class="field field--full">' +
              '<label for="editor-title">行程名称 <span class="label-hint">必填，最多 30 字</span></label>' +
              '<input id="editor-title" data-editor-field="title" type="text" maxlength="30" autocomplete="off" value="' + esc(draft.title) + '" placeholder="例如：周六长安亲子小环线">' +
            '</div>' +
            '<div class="field">' +
              '<label for="editor-date">出发日期 <span class="label-hint">必填</span></label>' +
              '<input id="editor-date" data-editor-field="date" type="date" value="' + esc(draft.date) + '" required>' +
            '</div>' +
            '<div class="field">' +
              '<label for="editor-city">挑选城市 <span class="label-hint">决定候选范围</span></label>' +
              '<select id="editor-city" data-editor-field="city">' + cityOpts + '</select>' +
            '</div>' +
            '<div class="field">' +
              '<label for="editor-category">偏好类别 <span class="label-hint">决定推荐顺序</span></label>' +
              '<select id="editor-category" data-editor-field="category">' + catOpts + '</select>' +
            '</div>' +
            '<div class="field field--full">' +
              '<label for="editor-note">行程备注 <span class="label-hint">选填，最多 120 字</span></label>' +
              '<textarea id="editor-note" data-editor-field="note" maxlength="120" rows="2" placeholder="出发时间、集合地点、带娃或带长辈的小提醒">' + esc(draft.note) + '</textarea>' +
              '<span class="char-count" id="editor-note-count" aria-hidden="true">' + noteLen + '/120</span>' +
            '</div>' +
          '</div>' +
          '<div class="editor-tools">' +
            '<div class="editor-tools-copy">' +
              '<strong>懒得一个个挑？</strong>' +
              '<span>按「挑选城市 + 偏好类别」，从还没用完的权益里优先挑 3 处高价值免费项。</span>' +
            '</div>' +
            '<button class="btn btn--ghost" type="button" data-action="pick-for-me">' + icon('stamp') + '按偏好挑 3 处</button>' +
          '</div>' +
          '<p class="editor-hint">换城市或偏好会更新右侧候选；已选景点不会自动清空，可随时移除或调整顺序。次数已用完的景点不能新选。</p>' +
          '<div class="editor-columns">' +
            '<div class="editor-selected">' +
              '<div class="mini-title"><span>已选景点</span><span class="mini-count" id="editor-selected-count">共 ' + draft.stops.length + ' 处</span></div>' +
              '<div id="editor-selected-list" class="selected-list">' + editorSelectedListHTML(draft) + '</div>' +
            '</div>' +
            '<div class="editor-picker">' +
              '<div class="mini-title"><span>候选景点</span><span class="mini-count" id="editor-picker-count">共 ' + candidates.length + ' 处</span></div>' +
              '<div class="search-box search-box--sm">' +
                icon('search') +
                '<label class="visually-hidden" for="editor-picker-search">在候选中搜索</label>' +
                '<input class="search-input" id="editor-picker-search" type="search" data-editor-search value="' + esc(draft.pickerQuery) + '" placeholder="在候选里搜名称、区域或标签" autocomplete="off">' +
              '</div>' +
              '<div id="editor-picker-list" class="picker-list">' + editorPickerListHTML(draft) + '</div>' +
            '</div>' +
          '</div>' +
          '<p class="form-error" id="editor-error" role="alert" tabindex="-1" hidden></p>' +
          '<div class="sheet-actions">' +
            '<button class="btn btn--ghost" type="button" data-action="sheet-close">取消</button>' +
            '<button class="btn btn--primary" type="submit">' + icon('check') + '保存行程</button>' +
          '</div>' +
        '</form>' +
      sheetFootHTML()
    );
  }

  // ————————————————————— 路线采用弹层 ——————————————————————————

  function renderRouteAdoptSheet() {
    var draft = ui.routeDraft;
    if (!draft) return '';
    var route = ROUTE_BY_ID[draft.routeId];
    if (!route) return '';
    var rs = routeStats(route);
    var multi = route.days.length > 1;
    var daysHTML = '';
    route.days.forEach(function (day) {
      var names = day.itemIds.map(function (id) {
        var a = ATTR_BY_ID[id];
        return a ? (a.shortName || a.name) : '';
      }).filter(Boolean);
      daysHTML +=
        '<div class="preview-day">' +
          '<span class="preview-label">' + esc(day.label) + '</span>' +
          '<div class="preview-stops">' + names.map(function (n) { return '<span>' + esc(n) + '</span>'; }).join('') + '</div>' +
        '</div>';
    });
    var noteLen = String(draft.note || '').length;
    var routeNote = route.note.length > 120 ? route.note.slice(0, 120) : route.note;

    return (
      sheetHeadHTML('灵感路线 · 采用确认', route.title, false) +
        '<div class="route-preview">' +
          '<p class="route-preview-summary">' + esc(route.summary) + '</p>' +
          '<div class="preview-days">' + daysHTML + '</div>' +
        '</div>' +
        '<div class="notice notice--info" style="margin-top:12px">' +
          (multi
            ? '这是一条' + route.days.length + '日路线：保存后会从所选日期起按天拆成 ' + route.days.length + ' 条行程，每天顺延一天，行程顺序与上面的安排一致。'
            : '保存后会生成 1 条行程，包含上面 ' + rs.ids.length + ' 处景点，预计省下 ¥' + money(rs.save) + (rs.card > 0 ? '、卡内补差 ¥' + money(rs.card) : '') + '。') +
          ' 保存后还能在行程手帖里继续编辑。' +
        '</div>' +
        '<form data-form="save-route-adopt" id="route-adopt-form" novalidate style="margin-top:16px">' +
          '<div class="editor-fields">' +
            '<div class="field field--full">' +
              '<label for="route-title">行程名称 <span class="label-hint">必填，最多 24 字' + (multi ? '；两日路线自动加天次' : '') + '</span></label>' +
              '<input id="route-title" data-route-field="title" type="text" maxlength="24" autocomplete="off" value="' + esc(draft.title) + '" placeholder="给这次出发起个名字">' +
            '</div>' +
            '<div class="field">' +
              '<label for="route-date">' + (multi ? '第一天出发日期' : '出发日期') + ' <span class="label-hint">必填</span></label>' +
              '<input id="route-date" data-route-field="date" type="date" value="' + esc(draft.date) + '" required>' +
            '</div>' +
            '<div class="field">' +
              '<label for="route-info">路线信息</label>' +
              '<input id="route-info" type="text" value="' + esc(route.city + ' · ' + route.theme + ' · 预计省 ¥' + money(rs.save)) + '" readonly>' +
            '</div>' +
            '<div class="field field--full">' +
              '<label for="route-note">行程备注 <span class="label-hint">最多 120 字，已带入路线说明</span></label>' +
              '<textarea id="route-note" data-route-field="note" maxlength="120" rows="3">' + esc(draft.note) + '</textarea>' +
              '<span class="char-count" id="route-note-count" aria-hidden="true">' + noteLen + '/120</span>' +
            '</div>' +
          '</div>' +
          '<p class="form-error" id="route-adopt-error" role="alert" tabindex="-1" hidden></p>' +
          '<div class="sheet-actions">' +
            '<button class="btn btn--ghost" type="button" data-action="sheet-close">再想想</button>' +
            '<button class="btn btn--primary" type="submit">' + icon('check') + '保存到行程手帖</button>' +
          '</div>' +
        '</form>' +
      sheetFootHTML()
    );
  }

  // ————————————————————— 打开弹层与表单处理 ——————————————————————

  function closestEl(node, selector) {
    while (node && node !== document) {
      if (node.nodeType === 1 && typeof node.matches === 'function' && node.matches(selector)) return node;
      node = node.parentNode;
    }
    return null;
  }

  function focusMain() {
    if (!mainEl) return;
    try { mainEl.focus({ preventScroll: true }); } catch (e) { try { mainEl.focus(); } catch (e2) { /* ignore */ } }
  }

  function setFormError(id, msg) {
    var el = document.getElementById(id);
    if (!el) return;
    if (msg) {
      el.textContent = msg;
      el.hidden = false;
      try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* ignore */ } }
      if (el.scrollIntoView) {
        try { el.scrollIntoView({ block: 'nearest' }); } catch (e3) { /* ignore */ }
      }
    } else {
      el.textContent = '';
      el.hidden = true;
    }
  }

  function topPickList() {
    return ATTRACTIONS.filter(function (a) {
      if (a.cardPrice !== 0) return false;
      return !Core.usageOf(a, state.visits).exhausted;
    }).sort(function (a, b) {
      var sa = (Core.usageOf(a, state.visits).remaining || 0) * a.gatePrice;
      var sb = (Core.usageOf(b, state.visits).remaining || 0) * b.gatePrice;
      return (sb - sa) || (b.gatePrice - a.gatePrice) || (a.id - b.id);
    }).slice(0, 3);
  }

  function openAttraction(id, opts) {
    opts = opts || {};
    var a = ATTR_BY_ID[Number(id)];
    if (!a) {
      toast('没有找到这项权益，请刷新页面后再试。', 'error');
      return;
    }
    ui.sheet = { type: 'detail', attractionId: a.id, planAddOpen: false, noticeOpen: false };
    if (opts.resetScroll) presentSheet({ keepScroll: false, focusSelector: '.sheet-close' });
    else presentSheet({ focusSelector: '.sheet-close' });
  }

  // ————————————————————— 记一笔选择器 ————————————————————————————

  function quickLogGeoSupported() {
    return !!(navigator.geolocation && typeof navigator.geolocation.getCurrentPosition === 'function');
  }

  function quickLogGeoErrorMessage(err) {
    var code = err && err.code;
    if (code === 1) return '定位权限被拒绝，请在浏览器地址栏允许定位后再试。';
    if (code === 2) return '暂时无法获取位置，请稍后再试。';
    if (code === 3) return '定位超时，请重试，或直接用搜索。';
    return '定位失败，请用搜索或本月可去。';
  }

  function openQuickLog() {
    quickLogNearbyFocusSheet = null;
    ui.sheet = { type: 'quick-log', query: '', locating: false, nearby: null, notice: '' };
    presentSheet({ focusSelector: '#quick-log-search' });
  }

  function quickLogItemHTML(a, km) {
    var distHTML = '';
    if (typeof km === 'number' && isFinite(km)) {
      distHTML = '<span class="quick-log-item-distance">约 ' + esc(Core.formatDistance(km, false)) + '</span>';
    }
    return (
      '<button type="button" class="quick-log-item" data-action="open-attraction" data-id="' + esc(String(a.id)) + '">' +
        '<span class="quick-log-item-main">' +
          '<span class="quick-log-item-name">' + esc(a.name) + '</span>' +
          '<span class="quick-log-item-meta">' +
            ledgerTypeTag(a) +
            '<span class="quick-log-item-loc">' + esc(a.city + ' · ' + a.area) + '</span>' +
          '</span>' +
        '</span>' +
        distHTML +
        icon('arrow', 'quick-log-item-go') +
      '</button>'
    );
  }

  function quickLogMonthSectionHTML() {
    var picks = monthPickList(5);
    var month = currentMonth();
    var listHTML = picks.length
      ? '<div class="quick-log-list" id="quick-log-month-list">' +
          picks.map(function (a) { return quickLogItemHTML(a); }).join('') +
        '</div>'
      : '<p class="quick-log-empty-inline">本月暂时没有可推荐的地点，可直接搜索。</p>';
    return (
      '<section class="quick-log-section" aria-labelledby="quick-log-month-heading">' +
        '<div class="quick-log-section-head">' +
          '<h3 class="quick-log-heading" id="quick-log-month-heading">本月可去</h3>' +
          '<span class="quick-log-note">' + esc(month + ' 月适宜 · 先看还没用尽的权益') + '</span>' +
        '</div>' +
        listHTML +
      '</section>'
    );
  }

  function quickLogNearbyStatusText(sheet) {
    if (sheet.notice) return sheet.notice;
    if (!quickLogGeoSupported()) return '当前浏览器不支持定位，请用搜索或本月可去。';
    if (sheet.locating) return '正在定位…';
    if (sheet.nearby && sheet.nearby.items) return '已按当前位置列出 ' + sheet.nearby.items.length + ' 处';
    return '';
  }

  function quickLogNearbyItemsHTML(sheet) {
    if (!sheet.nearby || !sheet.nearby.items || !sheet.nearby.items.length) return '';
    return sheet.nearby.items.map(function (it) { return quickLogItemHTML(it.a, it.km); }).join('');
  }

  function quickLogNearbySectionHTML(sheet) {
    var supported = quickLogGeoSupported();
    var locating = !!sheet.locating;
    var statusText = quickLogNearbyStatusText(sheet);
    return (
      '<section class="quick-log-section quick-log-nearby" aria-labelledby="quick-log-nearby-heading">' +
        '<div class="quick-log-section-head">' +
          '<h3 class="quick-log-heading" id="quick-log-nearby-heading">离我最近</h3>' +
          '<span class="quick-log-note">只在本次打开时计算，不会保存位置</span>' +
        '</div>' +
        '<p class="quick-log-hint">按当前位置估算直线距离，找出附近可以马上记录的地点。</p>' +
        '<button type="button" class="btn btn--ghost quick-log-nearby-btn" id="quick-log-nearby-btn" data-action="quick-log-nearby"' + (locating || !supported ? ' disabled' : '') + '>' +
          icon('locate') +
          '<span class="quick-log-nearby-label">' + esc(locating ? '正在定位…' : '用当前位置找最近') + '</span>' +
        '</button>' +
        '<p class="quick-log-status' + (sheet.notice ? ' is-error' : '') + '" id="quick-log-nearby-status" role="status" aria-live="polite" tabindex="-1">' + esc(statusText) + '</p>' +
        '<div class="quick-log-list quick-log-nearby-results" id="quick-log-nearby-results">' + quickLogNearbyItemsHTML(sheet) + '</div>' +
      '</section>'
    );
  }

  function renderQuickLogResults() {
    var sheet = ui.sheet;
    if (!sheet || sheet.type !== 'quick-log') return '';
    var query = String(sheet.query || '').trim();
    if (query) {
      var list = Core.filterAttractions(ALL_SPOTS, { query: query }, state.visits).filter(canQuickLogSpot).slice(0, 8);
      if (!list.length) {
        return (
          '<div class="empty-state empty-state--soft quick-log-empty">' +
            '<p>没有找到可以记录的地点。换个关键词，或从默认的本月可去里选一处。</p>' +
            '<button class="btn btn--ghost" type="button" data-action="quick-log-clear">清空搜索</button>' +
          '</div>'
        );
      }
      return (
        '<section class="quick-log-section" aria-label="搜索结果">' +
          '<div class="quick-log-section-head">' +
            '<h3 class="quick-log-heading">搜索结果</h3>' +
            '<span class="quick-log-note">最多显示 8 处可记录地点</span>' +
          '</div>' +
          '<div class="quick-log-list">' +
            list.map(function (a) { return quickLogItemHTML(a); }).join('') +
          '</div>' +
        '</section>'
      );
    }
    return quickLogMonthSectionHTML() + quickLogNearbySectionHTML(sheet);
  }

  function renderQuickLogSheet() {
    var sheet = ui.sheet || {};
    var query = String(sheet.query || '');
    return (
      sheetHeadHTML('第 03 册 · 权益台账', '记一笔', false, { afterTitleHTML: '<p class="sheet-sub">选一处今天去过的地方，接着记入园或到访。</p>' }) +
        '<div class="quick-log">' +
          '<div class="search-box quick-log-search">' +
            icon('search') +
            '<label class="visually-hidden" for="quick-log-search">搜索地点</label>' +
            '<input class="search-input" id="quick-log-search" type="search" autocomplete="off" spellcheck="false" placeholder="搜地点、城市或标签" value="' + esc(query) + '">' +
          '</div>' +
          '<div id="quick-log-results" class="quick-log-results">' + renderQuickLogResults() + '</div>' +
        '</div>' +
      sheetFootHTML()
    );
  }

  // 记录定位期间把焦点暂存在状态节点上的弹层实例（仅内存）。
  var quickLogNearbyFocusSheet = null;

  function syncQuickLogNearbyButton() {
    var sheet = ui.sheet;
    if (!sheet || sheet.type !== 'quick-log') return;
    var btn = $('#quick-log-nearby-btn');
    if (!btn) return;
    var status = $('#quick-log-nearby-status');
    var locating = !!sheet.locating;
    var disabled = locating || !quickLogGeoSupported();
    if (disabled && document.activeElement === btn && status) {
      // 原生 disabled 会让焦点掉到 body：先把焦点停在不重建的状态节点上，定位结束后再回按钮。
      btn.disabled = true;
      quickLogNearbyFocusSheet = sheet;
      status.focus();
    } else {
      btn.disabled = disabled;
      if (!disabled && quickLogNearbyFocusSheet === sheet && status && document.activeElement === status) {
        quickLogNearbyFocusSheet = null;
        btn.focus();
      } else if (!locating && quickLogNearbyFocusSheet === sheet) {
        quickLogNearbyFocusSheet = null;
      }
    }
    var text = locating ? '正在定位…' : '用当前位置找最近';
    var label = btn.querySelector('.quick-log-nearby-label');
    if (label) label.textContent = text;
    else btn.textContent = text;
  }

  function syncQuickLogNearby() {
    // 只更新定位按钮、状态区文本与附近结果，不重建按钮与 aria-live 状态节点。
    var sheet = ui.sheet;
    if (!sheet || sheet.type !== 'quick-log') return;
    var status = $('#quick-log-nearby-status');
    if (status) {
      status.textContent = quickLogNearbyStatusText(sheet);
      status.classList.toggle('is-error', !!sheet.notice);
    }
    syncQuickLogNearbyButton();
    var box = $('#quick-log-nearby-results');
    if (box) box.innerHTML = quickLogNearbyItemsHTML(sheet);
  }

  function syncQuickLogResults() {
    var sheet = ui.sheet;
    if (!sheet || sheet.type !== 'quick-log') return;
    var box = $('#quick-log-results');
    if (!box) return;
    box.innerHTML = renderQuickLogResults();
    syncQuickLogNearbyButton();
  }

  function startQuickLogNearby() {
    var sheet = ui.sheet;
    if (!sheet || sheet.type !== 'quick-log' || sheet.locating) return;
    if (!quickLogGeoSupported()) {
      sheet.locating = false;
      sheet.nearby = null;
      sheet.notice = '当前浏览器不支持定位，请用搜索或本月可去。';
      syncQuickLogNearby();
      return;
    }
    sheet.locating = true;
    sheet.notice = '';
    syncQuickLogNearby();
    var finish = function (ok, payload) {
      // 弹层已关闭或已切换到别的弹层时丢弃回调结果
      if (ui.sheet !== sheet || sheet.type !== 'quick-log') return;
      sheet.locating = false;
      if (!ok) {
        sheet.nearby = null;
        sheet.notice = quickLogGeoErrorMessage(payload);
        syncQuickLogNearby();
        return;
      }
      var coords = payload && payload.coords ? payload.coords : null;
      var raw = coords ? Core.normalizePlacePoint({ lng: coords.longitude, lat: coords.latitude }) : null;
      var point = raw ? Core.wgs84ToGcj02(raw) : null;
      if (!point) {
        sheet.nearby = null;
        sheet.notice = '定位失败，请用搜索或本月可去。';
        syncQuickLogNearby();
        return;
      }
      var items = [];
      ALL_SPOTS.filter(canQuickLogSpot).forEach(function (a) {
        var c = COORDS[String(a.id)];
        if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number' || !isFinite(c.lng) || !isFinite(c.lat)) return;
        var km = Core.distanceKm(point, { lng: c.lng, lat: c.lat });
        if (km == null || !isFinite(km)) return;
        items.push({ a: a, km: km });
      });
      items.sort(function (x, y) { return (x.km - y.km) || (x.a.id - y.a.id); });
      sheet.nearby = { point: point, items: items.slice(0, 5) };
      sheet.notice = '';
      syncQuickLogNearby();
    };
    try {
      navigator.geolocation.getCurrentPosition(
        function (pos) { finish(true, pos); },
        function (err) { finish(false, err); },
        { timeout: 10000, maximumAge: 0, enableHighAccuracy: false }
      );
    } catch (e) {
      finish(false, null);
    }
  }

  function openPlanEditor(planId, preset) {
    preset = preset || {};
    var today = Core.todayISO();
    var draft;
    if (planId) {
      var plan = findPlan(planId);
      if (!plan) {
        toast('没有找到这条行程。', 'error');
        return;
      }
      var firstStop = plan.stops.length ? ATTR_BY_ID[plan.stops[0]] : null;
      var editStops = [];
      plan.stops.forEach(function (id) {
        if (ATTR_BY_ID[id] && editStops.indexOf(id) === -1) editStops.push(id);
      });
      draft = {
        id: plan.id,
        title: plan.title,
        date: plan.date,
        city: firstStop ? firstStop.city : '西安',
        category: '全部',
        note: plan.note || '',
        stops: editStops,
        pickerQuery: ''
      };
    } else {
      var stops = [];
      (preset.stops || []).forEach(function (id) {
        var n = Number(id);
        if (ATTR_BY_ID[n] && stops.indexOf(n) === -1) stops.push(n);
      });
      var city = preset.city || (stops.length ? ATTR_BY_ID[stops[0]].city : '西安');
      if (!CITIES.some(function (c) { return c.name === city; })) city = '西安';
      var category = preset.category || '全部';
      if (category !== '全部' && CATEGORIES.indexOf(category) === -1) category = '全部';
      draft = {
        id: null,
        title: preset.title || '',
        date: preset.date || nextSaturday(today),
        city: city,
        category: category,
        note: preset.note || '',
        stops: stops,
        pickerQuery: ''
      };
    }
    ui.planDraft = draft;
    ui.sheet = { type: 'plan-editor' };
    presentSheet({ focusSelector: '.sheet-close' });
  }

  function openRouteAdopt(routeId) {
    var route = ROUTE_BY_ID[routeId];
    if (!route) {
      toast('没有找到这条路线。', 'error');
      return;
    }
    var today = Core.todayISO();
    ui.routeDraft = {
      routeId: route.id,
      title: String(route.title || '').slice(0, 24),
      date: nextSaturday(today),
      note: String(route.note || '').slice(0, 120)
    };
    ui.sheet = { type: 'route-adopt' };
    presentSheet({ focusSelector: '.sheet-close' });
  }

  // ————————————————————— 入园记录与行程增删改 ————————————————————

  function handleLogVisit(form) {
    setFormError('log-error', '');
    var attrId = Number((form.querySelector('[name="attractionId"]') || {}).value);
    var a = ATTR_BY_ID[attrId];
    if (!a) {
      setFormError('log-error', '没有找到对应的景点，请关闭弹层后重试。');
      return;
    }
    var dateEl = form.querySelector('[name="date"]');
    var noteEl = form.querySelector('[name="note"]');
    var date = dateEl ? dateEl.value : '';
    var note = noteEl ? String(noteEl.value || '').trim().slice(0, 60) : '';
    var today = Core.todayISO();
    var check = Core.canLogVisit(a, state, date, today);
    if (!check.ok) {
      setFormError('log-error', check.reason);
      return;
    }
    var referenceOpen = isReferenceOpen(a);
    var save = referenceOpen ? 0 : Core.round2(a.gatePrice - a.cardPrice);
    if (ui.currentRoute === 'map' && ui.mapView.mode === 'benefits' && mapCtl.mounted) {
      ui.mapView.justVisitedId = a.id;
    }
    state.visits.push({ id: genId('v'), attractionId: a.id, date: date, note: note });
    saveState();
    render();
    presentSheet({ keepScroll: true, focusSelector: '.log-panel button[type="submit"]' });
    if (referenceOpen) {
      notifySaved('已记录到访 · ' + (a.shortName || a.name));
    } else {
      notifySaved('已记一次入园 · 本次省下 ¥' + money(save));
    }
  }

  function handleDeleteVisit(visitId, source) {
    var v = findVisit(visitId);
    if (!v) {
      toast('这条入园记录已经不存在。', 'error');
      return;
    }
    var a = ATTR_BY_ID[v.attractionId];
    var label = a ? (a.shortName || a.name) : '未知景点';
    var freeOpen = !!a && isFreeOpen(a);
    var paidOpen = !!a && isPaidOpen(a);
    var referenceOpen = freeOpen || paidOpen;
    confirmAction({
      title: referenceOpen ? '删除这条到访记录？' : '删除这条入园记录？',
      message: referenceOpen
        ? '将删除 ' + v.date + ' 在「' + label + '」的到访记录与备注；' + (freeOpen ? '免费开放地点' : '付费参考地点') + '到访不计入年卡总账。'
        : '将删除 ' + v.date + ' 在「' + label + '」的入园记录与备注，剩余次数、累计省下和回本进度会一起重算。',
      confirmLabel: '删除记录',
      cancelLabel: '保留记录',
      danger: true,
      mark: '删'
    }).then(function (yes) {
      if (!yes) return;
      var idx = -1;
      for (var i = 0; i < state.visits.length; i += 1) {
        if (state.visits[i].id === visitId) { idx = i; break; }
      }
      if (idx === -1) {
        toast('这条入园记录已经不存在。', 'error');
        return;
      }
      state.visits.splice(idx, 1);
      saveState();
      var keepDetail = source === 'detail' && ui.sheet && ui.sheet.type === 'detail';
      render();
      if (keepDetail) presentSheet({ keepScroll: true, focusSelector: '.sheet-close' });
      else focusMain();
      notifySaved('已删除 ' + v.date + ' · ' + label + ' 的' + (referenceOpen ? '到访' : '入园') + '记录');
    });
  }

  function handleDeletePlan(planId) {
    var plan = findPlan(planId);
    if (!plan) {
      toast('这条行程已经不存在。', 'error');
      return;
    }
    confirmAction({
      title: '删除这条行程？',
      message: '将删除「' + plan.title + '」（' + plan.date + '）及其 ' + plan.stops.length + ' 处景点安排。\n入园记录与回本统计不受影响。',
      confirmLabel: '删除行程',
      cancelLabel: '保留行程',
      danger: true,
      mark: '删'
    }).then(function (yes) {
      if (!yes) return;
      var idx = -1;
      for (var i = 0; i < state.plans.length; i += 1) {
        if (state.plans[i].id === planId) { idx = i; break; }
      }
      if (idx === -1) {
        toast('这条行程已经不存在。', 'error');
        return;
      }
      state.plans.splice(idx, 1);
      if (ui.highlightPlan === planId) ui.highlightPlan = null;
      saveState();
      render();
      focusMain();
      notifySaved('已删除行程「' + plan.title + '」');
    });
  }

  function handleAddExisting(form) {
    var attrId = Number((form.querySelector('[name="attractionId"]') || {}).value);
    var planId = (form.querySelector('[name="planId"]') || {}).value;
    var a = ATTR_BY_ID[attrId];
    var plan = findPlan(planId);
    if (!a || !plan) {
      toast('没有找到对应的行程或景点，请重试。', 'error');
      return;
    }
    var short = a.shortName || a.name;
    if (plan.stops.map(Number).indexOf(a.id) !== -1) {
      toast('「' + short + '」已经在行程「' + plan.title + '」里了，无需重复加入。', 'error');
      return;
    }
    plan.stops.push(a.id);
    saveState();
    render();
    presentSheet({ keepScroll: true, focusSelector: '#plan-add-existing' });
    notifySaved('已把「' + short + '」加入行程「' + plan.title + '」');
  }

  function handleNewPlanAdd(form) {
    setFormError('plan-add-error', '');
    var attrId = Number((form.querySelector('[name="attractionId"]') || {}).value);
    var a = ATTR_BY_ID[attrId];
    if (!a) {
      setFormError('plan-add-error', '没有找到对应的景点，请关闭弹层后重试。');
      return;
    }
    var titleEl = form.querySelector('[name="title"]');
    var dateEl = form.querySelector('[name="date"]');
    var title = titleEl ? String(titleEl.value || '').trim().slice(0, 30) : '';
    var date = dateEl ? String(dateEl.value || '').trim() : '';
    if (!title) {
      setFormError('plan-add-error', '请给新行程起个名字（最多 30 字）。');
      return;
    }
    if (!Core.isValidISO(date)) {
      setFormError('plan-add-error', '请选择有效的出发日期。');
      return;
    }
    var plan = {
      id: genId('p'),
      title: title,
      date: date,
      note: '',
      stops: [a.id],
      createdAt: new Date().toISOString()
    };
    state.plans.push(plan);
    saveState();
    render();
    presentSheet({ keepScroll: true, focusSelector: '.sheet-close' });
    notifySaved('已新建行程「' + title + '」并加入「' + (a.shortName || a.name) + '」');
  }

  // ————————————————————— 行程编辑器交互 ————————————————————————

  function syncPlanEditorDraftFromDom() {
    var d = ui.planDraft;
    var dialog = $('#sheet');
    if (!d || !dialog) return;
    ['title', 'date', 'city', 'category', 'note'].forEach(function (key) {
      var el = dialog.querySelector('[data-editor-field="' + key + '"]');
      if (el) d[key] = el.value;
    });
    var search = dialog.querySelector('[data-editor-search]');
    if (search) d.pickerQuery = search.value;
  }

  function updateEditorNoteCount() {
    var d = ui.planDraft;
    var el = $('#editor-note-count');
    if (d && el) el.textContent = String(d.note || '').length + '/120';
  }

  function updateRouteNoteCount() {
    var d = ui.routeDraft;
    var el = $('#route-note-count');
    if (d && el) el.textContent = String(d.note || '').length + '/120';
  }

  function syncEditorPickerChecks() {
    var d = ui.planDraft;
    var dialog = $('#sheet');
    if (!d || !dialog) return;
    $all('[data-editor-check]', dialog).forEach(function (input) {
      var on = d.stops.indexOf(Number(input.value)) !== -1;
      input.checked = on;
      var label = closestEl(input, '.pick-option');
      if (label) label.classList.toggle('is-checked', on);
    });
  }

  function updatePlanEditorSelectionUI(focusSpec) {
    var d = ui.planDraft;
    var dialog = $('#sheet');
    if (!d || !dialog) return;
    if (editorDragSession) cancelEditorDrag();
    var sel = dialog.querySelector('#editor-selected-list');
    if (sel) sel.innerHTML = editorSelectedListHTML(d);
    var sc = dialog.querySelector('#editor-selected-count');
    if (sc) sc.textContent = '共 ' + d.stops.length + ' 处';
    var pc = dialog.querySelector('#editor-picker-count');
    if (pc) pc.textContent = '共 ' + editorCandidateList(d).length + ' 处';
    syncEditorPickerChecks();
    if (!focusSpec) return;
    var btn = null;
    if (focusSpec.type === 'move') {
      btn = dialog.querySelector('[data-action="editor-move"][data-index="' + focusSpec.index + '"][data-dir="' + focusSpec.dir + '"]');
      if (btn && btn.disabled) {
        var other = dialog.querySelector('[data-action="editor-move"][data-index="' + focusSpec.index + '"][data-dir="' + (-focusSpec.dir) + '"]');
        btn = (other && !other.disabled) ? other : null;
      }
    }
    if (!btn) {
      btn = dialog.querySelector('[data-action="editor-remove"][data-index="' + focusSpec.index + '"]') ||
        dialog.querySelector('[data-action="editor-remove"][data-index="' + (focusSpec.index - 1) + '"]') ||
        dialog.querySelector('[data-action="pick-for-me"]') ||
        dialog.querySelector('.sheet-close');
    }
    if (btn && btn.focus) {
      try { btn.focus({ preventScroll: true }); } catch (e) { try { btn.focus(); } catch (e2) { /* ignore */ } }
    }
  }

  function renderEditorPickerListOnly() {
    var d = ui.planDraft;
    var dialog = $('#sheet');
    if (!d || !dialog) return;
    var list = dialog.querySelector('#editor-picker-list');
    if (list) {
      list.innerHTML = editorPickerListHTML(d);
      list.scrollTop = 0;
    }
    var pc = dialog.querySelector('#editor-picker-count');
    if (pc) pc.textContent = '共 ' + editorCandidateList(d).length + ' 处';
  }

  function handleEditorCheck(input) {
    var d = ui.planDraft;
    if (!d) return;
    var id = Number(input.value);
    var idx = d.stops.indexOf(id);
    if (input.checked) {
      if (input.disabled) {
        input.checked = false;
        return;
      }
      if (idx === -1) d.stops.push(id);
    } else if (idx !== -1) {
      d.stops.splice(idx, 1);
    }
    var label = closestEl(input, '.pick-option');
    if (label) label.classList.toggle('is-checked', input.checked);
    setFormError('editor-error', '');
    updatePlanEditorSelectionUI();
  }

  function editorMoveStop(index, dir) {
    var d = ui.planDraft;
    if (!d) return;
    var target = index + dir;
    if (index < 0 || index >= d.stops.length || target < 0 || target >= d.stops.length) return;
    var tmp = d.stops[index];
    d.stops[index] = d.stops[target];
    d.stops[target] = tmp;
    setFormError('editor-error', '');
    updatePlanEditorSelectionUI({ type: 'move', index: target, dir: dir });
  }

  function editorRemoveStop(index) {
    var d = ui.planDraft;
    if (!d || index < 0 || index >= d.stops.length) return;
    d.stops.splice(index, 1);
    setFormError('editor-error', '');
    updatePlanEditorSelectionUI({ type: 'remove', index: index });
  }

  // B3：拖拽排序（鼠标拖动 / 触屏长按），与上下按钮共用同一 stops 顺序。
  function reorderEditorStop(from, to) {
    var d = ui.planDraft;
    if (!d) return false;
    if (from < 0 || from >= d.stops.length || to < 0 || to >= d.stops.length || from === to) return false;
    var id = d.stops.splice(from, 1)[0];
    d.stops.splice(to, 0, id);
    setFormError('editor-error', '');
    updatePlanEditorSelectionUI({ type: 'move', index: to, dir: from < to ? -1 : 1 });
    return true;
  }

  function cancelEditorDrag() {
    var s = editorDragSession;
    if (!s) return;
    editorDragSession = null;
    if (s.timer) window.clearTimeout(s.timer);
    if (s.item) {
      s.item.classList.remove('is-dragging');
      s.item.style.transform = '';
    }
    if (s.list) {
      s.list.classList.remove('is-sorting');
      $all('.selected-item.is-drop-target', s.list).forEach(function (el) { el.classList.remove('is-drop-target'); });
    }
    document.body.classList.remove('is-editor-dragging');
    try {
      if (s.item && s.item.releasePointerCapture && s.item.hasPointerCapture && s.item.hasPointerCapture(s.pointerId)) {
        s.item.releasePointerCapture(s.pointerId);
      }
    } catch (e) { /* ignore */ }
  }

  function activateEditorDrag(s) {
    if (!s || editorDragSession !== s || s.active) return;
    s.active = true;
    s.list.classList.add('is-sorting');
    s.item.classList.add('is-dragging');
    document.body.classList.add('is-editor-dragging');
    s.toIndex = s.fromIndex;
  }

  function onEditorStopPointerDown(e) {
    if (!ui.planDraft || !e || typeof e.clientY !== 'number') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var list = closestEl(e.target, '#editor-selected-list');
    if (!list) return;
    var item = closestEl(e.target, '.selected-item');
    if (!item || item.parentElement !== list) return;
    if (closestEl(e.target, 'button, a, input, select, textarea')) return;
    cancelEditorDrag();
    var items = Array.prototype.slice.call(list.querySelectorAll('.selected-item'));
    var index = items.indexOf(item);
    if (index < 0) return;
    var s = {
      pointerId: e.pointerId,
      pointerType: e.pointerType || 'mouse',
      startX: e.clientX,
      startY: e.clientY,
      fromIndex: index,
      toIndex: index,
      item: item,
      list: list,
      active: false,
      timer: null
    };
    editorDragSession = s;
    if (s.pointerType === 'mouse') {
      // 鼠标需移动超过阈值才进入拖拽，避免普通点击误触。
    } else {
      s.timer = window.setTimeout(function () {
        if (editorDragSession !== s) return;
        s.timer = null;
        activateEditorDrag(s);
      }, 320);
    }
  }

  function onEditorStopPointerMove(e) {
    var s = editorDragSession;
    if (!s || s.pointerId !== e.pointerId) return;
    if (!s.active) {
      var dx = e.clientX - s.startX;
      var dy = e.clientY - s.startY;
      if (s.pointerType === 'mouse') {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (s.timer) { window.clearTimeout(s.timer); s.timer = null; }
        activateEditorDrag(s);
      } else {
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) cancelEditorDrag();
        return;
      }
    }
    if (e.cancelable) e.preventDefault();
    var deltaY = e.clientY - s.startY;
    s.item.style.transform = 'translateY(' + deltaY + 'px)';
    var items = Array.prototype.slice.call(s.list.querySelectorAll('.selected-item'));
    var others = items.filter(function (el) { return el !== s.item; });
    var ins = 0;
    others.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (e.clientY > r.top + r.height / 2) ins += 1;
    });
    s.toIndex = ins;
    $all('.selected-item.is-drop-target', s.list).forEach(function (el) { el.classList.remove('is-drop-target'); });
    if (ins !== s.fromIndex && others.length) {
      var mark = others[Math.min(ins, others.length - 1)];
      if (mark) mark.classList.add('is-drop-target');
    }
  }

  function onEditorStopPointerUp(e) {
    var s = editorDragSession;
    if (!s || s.pointerId !== e.pointerId) return;
    var active = s.active;
    var from = s.fromIndex;
    var to = s.toIndex;
    cancelEditorDrag();
    if (active && from !== to) reorderEditorStop(from, to);
  }

  function onEditorStopPointerCancel(e) {
    var s = editorDragSession;
    if (!s || s.pointerId !== e.pointerId) return;
    cancelEditorDrag();
  }

  function fillStopsByPreference() {
    var d = ui.planDraft;
    if (!d) return;
    syncPlanEditorDraftFromDom();
    var chosen = Core.suggestStops(ATTRACTIONS, state.visits, { city: d.city, category: d.category, max: 3 });
    if (!chosen.length) {
      toast('这个城市与偏好下暂时没有可用的景点，换个类别试试。', 'info');
      return;
    }
    d.stops = chosen.map(function (a) { return a.id; });
    setFormError('editor-error', '');
    updatePlanEditorSelectionUI();
    toast('已按「' + d.city + (d.category === '全部' ? ' · 全部类别' : ' · ' + d.category) + '」挑好 ' + chosen.length + ' 处，可继续增减。');
  }

  function syncRouteDraftFromDom() {
    var d = ui.routeDraft;
    var dialog = $('#sheet');
    if (!d || !dialog) return;
    ['title', 'date', 'note'].forEach(function (key) {
      var el = dialog.querySelector('[data-route-field="' + key + '"]');
      if (el) d[key] = el.value;
    });
  }

  function handleSavePlan() {
    syncPlanEditorDraftFromDom();
    var draft = ui.planDraft;
    if (!draft) return;
    setFormError('editor-error', '');
    var title = String(draft.title || '').trim().slice(0, 30);
    var date = String(draft.date || '').trim();
    var note = String(draft.note || '').trim().slice(0, 120);
    var stops = [];
    draft.stops.forEach(function (id) {
      var n = Number(id);
      if (ATTR_BY_ID[n] && stops.indexOf(n) === -1) stops.push(n);
    });
    if (!title) {
      setFormError('editor-error', '请填写行程名称（最多 30 字）。');
      return;
    }
    if (!Core.isValidISO(date)) {
      setFormError('editor-error', '请选择有效的出发日期。');
      return;
    }
    if (!stops.length) {
      setFormError('editor-error', '至少添加一处景点：在右侧候选中勾选，或点「按偏好挑 3 处」。');
      return;
    }
    var targetId;
    var msg;
    if (draft.id) {
      var plan = findPlan(draft.id);
      if (!plan) {
        setFormError('editor-error', '这条行程已经不存在，可能已被删除。请关闭弹层后刷新重试。');
        return;
      }
      plan.title = title;
      plan.date = date;
      plan.note = note;
      plan.stops = stops;
      targetId = plan.id;
      msg = '行程「' + title + '」已更新';
    } else {
      var newPlan = {
        id: genId('p'),
        title: title,
        date: date,
        note: note,
        stops: stops,
        createdAt: new Date().toISOString()
      };
      state.plans.push(newPlan);
      targetId = newPlan.id;
      msg = '行程「' + title + '」已保存';
    }
    saveState();
    closeSheet({ restoreFocus: false });
    navigate('trips', { planId: targetId });
    notifySaved(msg);
  }

  function handleSaveRouteAdopt() {
    syncRouteDraftFromDom();
    var draft = ui.routeDraft;
    if (!draft) return;
    setFormError('route-adopt-error', '');
    var route = ROUTE_BY_ID[draft.routeId];
    if (!route) {
      setFormError('route-adopt-error', '没有找到这条路线，请关闭弹层后重试。');
      return;
    }
    var title = String(draft.title || '').trim().slice(0, 24);
    var date = String(draft.date || '').trim();
    var note = String(draft.note || '').trim().slice(0, 120);
    if (!title) {
      setFormError('route-adopt-error', '请填写行程名称。');
      return;
    }
    if (!Core.isValidISO(date)) {
      setFormError('route-adopt-error', '请选择有效的出发日期。');
      return;
    }
    var multi = route.days.length > 1;
    var createdAt = new Date().toISOString();
    var created = [];
    route.days.forEach(function (day, idx) {
      var stops = [];
      day.itemIds.forEach(function (id) {
        if (ATTR_BY_ID[id] && stops.indexOf(id) === -1) stops.push(id);
      });
      if (!stops.length) return;
      var pTitle = multi ? (title + ' · ' + day.label).slice(0, 30) : title.slice(0, 30);
      var plan = {
        id: genId('p'),
        title: pTitle,
        date: Core.addDays(date, idx),
        note: note,
        stops: stops,
        createdAt: createdAt
      };
      state.plans.push(plan);
      created.push(plan);
    });
    if (!created.length) {
      setFormError('route-adopt-error', '这条路线暂时没有可用景点，请改用手动新建行程。');
      return;
    }
    saveState();
    closeSheet({ restoreFocus: false });
    navigate('trips', { planId: created[0].id });
    notifySaved(created.length > 1 ? '已按 ' + created.length + ' 天添加行程「' + title + '」' : '已添加行程「' + title + '」');
  }

  function handleSaveSettings(form) {
    setFormError('settings-error', '');
    var nickEl = form.querySelector('[name="nickname"]');
    var actEl = form.querySelector('[name="activationDate"]');
    var priceEl = form.querySelector('[name="cardPrice"]');
    var nick = nickEl ? String(nickEl.value || '').trim() : '';
    var act = actEl ? String(actEl.value || '').trim() : '';
    var priceRaw = priceEl ? String(priceEl.value || '').trim() : '';
    var price = Number(priceRaw);
    if (nick.length > 20) {
      setFormError('settings-error', '称呼最多 20 个字。');
      return;
    }
    if (act && !Core.isValidISO(act)) {
      setFormError('settings-error', '激活日期格式无效，请重新选择。');
      return;
    }
    if (!priceRaw || !isFinite(price) || price < 1 || price > 100000) {
      setFormError('settings-error', '卡价请填写 1 到 100000 之间的正数。');
      return;
    }
    state.nickname = nick.slice(0, 20);
    state.activationDate = act || null;
    state.cardPrice = Core.round2(price);
    saveState();
    ui.importMessage = null;
    render();
    focusMain();
    notifySaved('设置已保存' + (state.activationDate ? ' · 到期日 ' + Core.expiryDate(state.activationDate) : ''));
  }

  // ————————————————————— 备份、导入与清空 ————————————————————————

  function hasExistingData() {
    return state.visits.length > 0 || state.plans.length > 0 || !!state.activationDate || !!state.nickname || state.cardPrice !== META.cardPrice ||
      !!Core.normalizePlacePoint(state.home) || !!Core.normalizePlacePoint(state.myLocation);
  }

  function exportData() {
    try {
      var text = Core.serializeState(state, undefined, META.catalogVersion, META.referenceVersion);
      var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = '关中漫游册-备份-' + Core.todayISO() + '.json';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      window.setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
      }, 1200);
      toast('已导出备份（' + state.visits.length + ' 条入园、' + state.plans.length + ' 条行程）。');
    } catch (e) {
      toast('导出失败：浏览器未能生成下载文件，请换用 Chrome 或 Edge 再试。', 'error');
    }
  }

  function importFailed(message) {
    ui.importMessage = { type: 'error', text: message };
    render();
    focusMain();
    toast('导入失败，现有记录未被改动。', 'error');
  }

  function handleImportFile(file) {
    if (!file) return;
    ui.importMessage = null;
    if (file.size > 2 * 1024 * 1024) {
      importFailed('导入失败：备份文件超过 2 MB，不像是本册导出的备份。现有记录没有被改动。');
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      importFailed('导入失败：读取文件时出错，请确认文件可访问后重试。现有记录没有被改动。');
    };
    reader.onload = function () {
      var text = String(reader.result || '');
      var remapNotice = '';
      try {
        var parsedBackup = JSON.parse(text);
        if (parsedBackup && typeof parsedBackup === 'object' && parsedBackup.state && typeof parsedBackup.state === 'object' && !Array.isArray(parsedBackup.state)) {
          // 旧备份缺少当前 referenceVersion：按新目录映射一次性迁移；已带当前版本的新备份即使含 211 等重叠编号也不再改号。
          if (parsedBackup.referenceVersion !== META.referenceVersion) {
            var refMap = DATA.referenceIdMap || null;
            var remapRes = Core.remapReferenceIds(parsedBackup.state, refMap);
            parsedBackup.state = remapRes.state;
            parsedBackup.referenceVersion = META.referenceVersion;
            text = JSON.stringify(parsedBackup);
            if (remapRes.changed) {
              remapNotice = refMap ? '旧参考地点编号已按新目录迁移。' : '旧免费开放地点编号 101–112 已迁移为 201–212。';
            }
          }
        }
      } catch (eRemap) {}
      var res = Core.validateImport(text, ALL_SPOTS, {
        catalogVersion: META.catalogVersion,
        legacyIdMap: DATA.legacyIdMap || null
      });
      if (!res.ok) {
        importFailed('导入失败：' + res.error + ' 现有记录没有被改动。');
        return;
      }
      var incoming = res.state;
      incoming.referenceVersion = META.referenceVersion;
      var importMigText = migrationNotice(res.migration, ' ');
      var applyImport = function () {
        state = incoming;
        ui.filters = defaultFilters();
        ui.wantedOnly = false;
        ui.highlightPlan = null;
        saveState();
        ui.importMessage = {
          type: 'ok',
          text: '已从备份恢复：' + state.visits.length + ' 条入园记录 · ' + state.plans.length + ' 条行程 · 卡价 ¥' +
            money(state.cardPrice) + ' · ' + (state.activationDate ? '激活日 ' + state.activationDate : '未设置激活日') + '。' +
            (importMigText ? ' ' + importMigText : '') + (remapNotice ? ' ' + remapNotice : '')
        };
        if (ui.currentRoute === 'me') {
          render();
          focusMain();
        } else {
          navigate('me');
        }
        if (storageOk) toast('备份已导入，手帖已恢复。');
        else toast('备份已导入当前页面，但浏览器禁止本地存储，刷新后会丢失。', 'error');
      };
      if (hasExistingData()) {
        var incomingLocations = [];
        if (Core.normalizePlacePoint(incoming.home)) incomingLocations.push('家的位置');
        if (Core.normalizePlacePoint(incoming.myLocation)) incomingLocations.push('我的位置');
        confirmAction({
          title: '用这份备份替换当前手帖？',
          message: '备份包含 ' + incoming.visits.length + ' 条入园记录、' + incoming.plans.length + ' 条行程' +
            (incoming.activationDate ? '，激活日为 ' + incoming.activationDate : '，未设置激活日') +
            (incomingLocations.length ? '，以及' + incomingLocations.join('与') : '') + '。\n\n导入后会替换当前全部设置、位置、记录与行程，且无法撤销。',
          confirmLabel: '替换并导入',
          cancelLabel: '保留现状',
          danger: true,
          mark: '换'
        }).then(function (yes) {
          if (yes) {
            applyImport();
          } else {
            ui.importMessage = { type: 'ok', text: '已取消导入，现有记录保持原样。' };
            render();
            focusMain();
            toast('已取消导入，现有记录保持原样。', 'info');
          }
        });
      } else {
        applyImport();
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function resetData() {
    if (ui.resetBusy) return;
    var visitCount = state.visits.length;
    var planCount = state.plans.length;
    ui.resetBusy = true;
    confirmAction({
      title: '清空整本手帖？',
      message: '这会删除全部设置、家的位置与我的位置、' + visitCount + ' 条入园记录与 ' + planCount + ' 条行程，回本进度会归零。\n\n下一步还会再确认一次；清空后无法撤销，建议先导出备份。',
      confirmLabel: '继续清空',
      cancelLabel: '先不清空',
      danger: true,
      mark: '清'
    }).then(function (first) {
      if (!first) {
        ui.resetBusy = false;
        return;
      }
      return confirmAction({
        title: '再确认一次：永久清空？',
        message: '最后确认：' + visitCount + ' 条入园记录、' + planCount + ' 条行程以及昵称、激活日、卡价与位置信息都会恢复为初始状态，且无法找回。',
        confirmLabel: '确认清空全部数据',
        cancelLabel: '取消',
        danger: true,
        mark: '空'
      }).then(function (second) {
        ui.resetBusy = false;
        if (!second) return;
        state = Core.emptyState(META.cardPrice);
        state.referenceVersion = META.referenceVersion;
        ui.filters = defaultFilters();
        ui.wantedOnly = false;
        ui.highlightPlan = null;
        ui.importMessage = null;
        saveState();
        render();
        scrollToTop();
        focusMain();
        if (storageOk) toast('手帖已恢复为初始状态。');
        else toast('手帖已在当前页面重置，但浏览器禁止本地存储，旧记录可能仍留在浏览器中。', 'error');
      });
    });
  }

  // ————————————————————— 搜索聚焦与事件委托 ————————————————————

  function focusBenefitSearch() {
    if (ui.currentRoute === 'benefits') {
      var input = $('#benefit-search');
      if (input) {
        try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
        if (input.scrollIntoView) {
          try { input.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' }); } catch (e2) { /* ignore */ }
        }
      }
    } else {
      navigate('benefits', { focus: 'search' });
    }
  }

  function isTypingTarget(t) {
    if (!t) return false;
    if (t.isContentEditable) return true;
    var tag = t.tagName ? t.tagName.toUpperCase() : '';
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function scrollToHighlightedPlan() {
    if (!ui.highlightPlan) return;
    var planId = ui.highlightPlan;
    var cards = $all('.plan-card[data-plan-id]');
    var target = null;
    cards.forEach(function (el) {
      if (el.getAttribute('data-plan-id') === planId) target = el;
    });
    if (!target) {
      ui.highlightPlan = null;
      return;
    }
    try {
      target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
    } catch (e) {
      try { target.scrollIntoView(); } catch (e2) { /* ignore */ }
    }
    try { target.focus({ preventScroll: true }); } catch (e3) { try { target.focus(); } catch (e4) { /* ignore */ } }
    window.setTimeout(function () {
      if (target && target.classList) target.classList.remove('is-highlight');
      if (ui.highlightPlan === planId) ui.highlightPlan = null;
    }, 3200);
  }

  function bindEvents() {
    var sheetDialog = $('#sheet');
    var confirmDialog = $('#confirm');

    // 移动端台账纸条左滑露出「记一笔 / 地图」快捷操作（仅触摸手势触发）。
    var rowSwipe = null;
    document.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) return;
      var row = closestEl(e.target, '.ledger-row');
      if (!row) return;
      rowSwipe = { row: row, x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (!rowSwipe || !e.changedTouches || !e.changedTouches.length) { rowSwipe = null; return; }
      var st = rowSwipe;
      rowSwipe = null;
      var dx = e.changedTouches[0].clientX - st.x;
      var dy = e.changedTouches[0].clientY - st.y;
      if (Math.abs(dx) < 40 || Math.abs(dy) > 36) return;
      $all('.ledger-row.is-swiped').forEach(function (r) { if (r !== st.row) r.classList.remove('is-swiped'); });
      if (dx < 0) st.row.classList.add('is-swiped');
      else st.row.classList.remove('is-swiped');
      ui.swipeGuardUntil = Date.now() + 400;
    }, { passive: true });
    document.addEventListener('click', function (e) {
      if (closestEl(e.target, '.ledger-row')) return;
      $all('.ledger-row.is-swiped').forEach(function (r) { r.classList.remove('is-swiped'); });
    }, true);

    // B3：行程编辑器站序拖拽（pointer events，桌面拖动 / 触屏长按）。
    document.addEventListener('pointerdown', onEditorStopPointerDown);
    document.addEventListener('pointermove', onEditorStopPointerMove, { passive: false });
    document.addEventListener('pointerup', onEditorStopPointerUp);
    document.addEventListener('pointercancel', onEditorStopPointerCancel);

    document.addEventListener('click', function (e) {
      if (Date.now() < (ui.swipeGuardUntil || 0) && closestEl(e.target, '.ledger-row')) {
        e.preventDefault();
        return;
      }
      var cityBubbleEl = closestEl(e.target, '.map-city-bubble');
      if (cityBubbleEl) {
        e.preventDefault();
        expandMapCity(cityBubbleEl.getAttribute('data-city'));
        return;
      }
      var navEl = closestEl(e.target, '[data-nav]');
      if (navEl) {
        var navName = navEl.getAttribute('data-nav');
        if (ROUTE_NAMES.indexOf(navName) !== -1) {
          e.preventDefault();
          navigate(navName);
          return;
        }
      }

      var confirmBtn = closestEl(e.target, '[data-confirm-ok], [data-confirm-cancel]');
      if (confirmBtn) {
        e.preventDefault();
        settleConfirm(confirmBtn.hasAttribute('data-confirm-ok'));
        return;
      }

      if (ui.currentRoute === 'map' && mapCtl.mounted && ui.mapView.homeMenuOpen &&
          !closestEl(e.target, '#map-home-menu') && !closestEl(e.target, '[data-action="map-home-menu"]') &&
          !closestEl(e.target, '#map-stage')) {
        closeHomeMenu();
      }

      var actionEl = closestEl(e.target, '[data-action]');
      if (!actionEl) return;
      var action = actionEl.getAttribute('data-action');
      e.preventDefault();

      switch (action) {
        case 'go-search':
          if (ui.sheet) closeSheet({ restoreFocus: false });
          focusBenefitSearch();
          break;
        case 'go-benefits':
          if (ui.sheet) closeSheet({ restoreFocus: false });
          navigate('benefits');
          break;
        case 'go-set-home':
          ui.pendingHomeMenu = true;
          navigate('map');
          break;
        case 'nearby-locate':
          locateNearby();
          break;
        case 'go-trips':
          if (ui.sheet) closeSheet({ restoreFocus: false });
          navigate('trips');
          break;
        case 'go-settings':
          if (ui.sheet) closeSheet({ restoreFocus: false });
          navigate('me', { focus: 'activation' });
          break;
        case 'go-map-settings':
          if (ui.sheet) closeSheet({ restoreFocus: false });
          navigate('me', { focus: 'map-settings' });
          break;
        case 'map-mode': {
          var nextMode = actionEl.getAttribute('data-mode');
          cancelLegendAuto({ done: true });
          if ((nextMode === 'benefits' || nextMode === 'trips') && ui.mapView.mode !== nextMode) {
            ui.mapView.mode = nextMode;
            ui.mapView.selectedId = null;
            ui.mapView.justVisitedId = null;
            syncMapPage({ fit: true });
          }
          break;
        }
        case 'map-filter-toggle':
          cancelLegendAuto({ done: true });
          ui.mapView.filtersOpen = !ui.mapView.filtersOpen;
          syncMapFilterUI();
          break;
        case 'map-focus-toggle': {
          cancelLegendAuto({ done: true });
          if (!Core.normalizePlacePoint(state.home)) {
            toast('先点右下角「设置家」，再只看近处 20 km 内的地点。');
            break;
          }
          ui.mapView.focus = !ui.mapView.focus;
          ui.mapView.selectedId = null;
          syncMapPage({ fit: true });
          break;
        }
        case 'map-clear-filters':
          cancelLegendAuto({ done: true });
          ui.mapView.city = '全部';
          ui.mapView.grade = '全部';
          ui.mapView.category = '全部';
          ui.mapView.benefit = 'all';
          ui.mapView.status = 'all';
          ui.mapView.bookable = 'all';
          ui.mapView.month = 'all';
          ui.mapView.query = '';
          ui.mapView.selectedId = null;
          ui.mapView.homeMenuOpen = false;
          ui.mapView.focus = false;
          syncMapPage({ fit: true });
          (function () {
            var input = $('#map-search');
            if (input && input.offsetParent !== null) {
              try { input.focus({ preventScroll: true }); } catch (e1) { input.focus(); }
            }
          })();
          break;
        case 'map-close-card':
          cancelLegendAuto({ done: true });
          closeMapCard();
          break;
        case 'map-locate':
          cancelLegendAuto({ done: true });
          ui.mapView.homeMenuOpen = false;
          centerOnMyLocation();
          syncMapControls();
          break;
        case 'map-home-menu':
          cancelLegendAuto({ done: true });
          toggleHomeMenu();
          break;
        case 'map-home-pick':
          cancelLegendAuto({ done: true });
          startHomePick();
          break;
        case 'map-legend-toggle':
          cancelLegendAuto({ done: true });
          ui.mapView.legendOpen = !ui.mapView.legendOpen;
          syncMapLegendUI();
          break;
        case 'map-pick-cancel':
          closeHomeMenu();
          break;
        case 'map-home-from-me':
          cancelLegendAuto({ done: true });
          useMyLocationAsHome();
          break;
        case 'map-home-clear':
          cancelLegendAuto({ done: true });
          clearHome();
          break;
        case 'map-retry':
          cancelLegendAuto({ done: true });
          initMapPage();
          break;
        case 'map-focus-stop':
          selectMapAttraction(Number(actionEl.getAttribute('data-id')), { pan: true });
          break;
        case 'map-clear-settings':
          clearMapSettings();
          break;
        case 'go-plan':
          if (ui.sheet) closeSheet({ restoreFocus: false });
          navigate('trips', { planId: actionEl.getAttribute('data-plan-id') });
          break;
        case 'show-on-map':
          focusAttractionOnMap(Number(actionEl.getAttribute('data-id')));
          break;
        case 'open-attraction':
          openAttraction(actionEl.getAttribute('data-id'), (ui.sheet && (ui.sheet.type === 'quick-log' || ui.sheet.type === 'global-search')) ? { resetScroll: true } : undefined);
          break;
        case 'open-quick-log':
          openQuickLog();
          break;
        case 'open-global-search':
          openGlobalSearch();
          break;
        case 'global-search-fill': {
          var gsTerm = actionEl.getAttribute('data-term') || '';
          if (ui.sheet && ui.sheet.type === 'global-search') {
            ui.sheet.query = gsTerm;
            var gsInput = $('#global-search-input');
            var gsBox = $('#global-search-results');
            if (gsInput) {
              gsInput.value = gsTerm;
              try { gsInput.focus(); } catch (eGs) { /* ignore */ }
            }
            if (gsBox) gsBox.innerHTML = globalSearchResultsHTML(gsTerm);
          }
          break;
        }
        case 'toggle-favorite': {
          var favId = Number(actionEl.getAttribute('data-id'));
          if (!ATTR_BY_ID[favId]) break;
          var favAdded = toggleFavorite(favId);
          toast(favAdded ? '已加入想去清单' : '已从想去清单移除');
          if (ui.currentRoute === 'me') render();
          if (ui.sheet && ui.sheet.type === 'detail') {
            renderSheet({ keepScroll: true, focusSelector: '.detail-fav-btn' });
          }
          break;
        }
        case 'share-attraction':
          shareAttraction(actionEl.getAttribute('data-id'));
          break;
        case 'share-plan':
          sharePlan(actionEl.getAttribute('data-plan-id'));
          break;
        case 'print-page':
          try { window.print(); } catch (ePrint) { /* ignore */ }
          break;
        case 'install-app':
          handleInstallClick();
          break;
        case 'dismiss-install':
          dismissInstallBanner();
          break;
        case 'reload-page':
          try { location.reload(); } catch (eReload) { /* ignore */ }
          break;
        case 'dismiss-global-error':
          dismissGlobalError();
          break;
        case 'quick-log-nearby':
          startQuickLogNearby();
          break;
        case 'quick-log-clear':
          if (ui.sheet && ui.sheet.type === 'quick-log') {
            ui.sheet.query = '';
            var quickLogInput = $('#quick-log-search');
            if (quickLogInput) quickLogInput.value = '';
            syncQuickLogResults();
            focusInSheet('#quick-log-search');
          }
          break;
        case 'open-city':
          navigate('benefits', { city: actionEl.getAttribute('data-city') });
          break;
        case 'go-month-benefits':
          navigate('benefits', { month: currentMonth() });
          break;
        case 'clear-filters':
          ui.filters = defaultFilters();
          ui.wantedOnly = false;
          render();
          syncBenefitFilterChrome();
          (function () {
            var input = $('#benefit-search');
            if (input) {
              try { input.focus({ preventScroll: true }); } catch (e1) { input.focus(); }
              if (input.scrollIntoView) {
                try { input.scrollIntoView({ block: 'center' }); } catch (e2) { /* ignore */ }
              }
            }
          })();
          break;
        case 'benefit-filter-toggle':
          ui.benefitFiltersOpen = !ui.benefitFiltersOpen;
          syncBenefitFilterChrome();
          break;
        case 'benefit-quick': {
          var quickKey = actionEl.getAttribute('data-quick');
          if (quickKey !== 'month' && quickKey !== 'near' && quickKey !== 'value' && quickKey !== 'wanted') break;
          if (benefitQuickActive(quickKey)) {
            ui.filters = defaultFilters();
            ui.wantedOnly = false;
            ui.ledgerSort = { key: 'default', dir: 'asc' };
          } else if (quickKey === 'wanted') {
            ui.filters = defaultFilters();
            ui.wantedOnly = true;
            ui.ledgerSort = { key: 'default', dir: 'asc' };
          } else if (quickKey === 'near') {
            if (!Core.normalizePlacePoint(state.home)) {
              toast('先在权益页上方点「去设家」，再按距离找附近地点。');
              break;
            }
            ui.filters = defaultFilters();
            ui.wantedOnly = false;
            ui.ledgerSort = { key: 'distance', dir: 'asc' };
          } else if (quickKey === 'month') {
            ui.filters = defaultFilters();
            ui.wantedOnly = false;
            var quickMonth = currentMonth();
            if (quickMonth !== null) ui.filters.month = String(quickMonth);
            ui.ledgerSort = { key: 'default', dir: 'asc' };
          } else {
            ui.filters = defaultFilters();
            ui.wantedOnly = false;
            ui.filters.benefit = 'free';
            ui.filters.status = 'unused';
            ui.ledgerSort = { key: 'value', dir: 'desc' };
          }
          render();
          focusWithPreventScroll(document.querySelector('[data-action="benefit-quick"][data-quick="' + quickKey + '"]'));
          break;
        }
        case 'benefit-month-toggle': {
          var cmNow = currentMonth();
          if (cmNow === null) break;
          ui.wantedOnly = false;
          ui.filters.month = ui.filters.month === String(cmNow) ? 'all' : String(cmNow);
          syncBenefitFilterChrome();
          syncBenefitResults();
          break;
        }
        case 'remove-filter': {
          var filterKey = actionEl.getAttribute('data-filter-key');
          var fieldDef = null;
          FILTER_FIELDS.forEach(function (fd) { if (fd.key === filterKey) fieldDef = fd; });
          if (!fieldDef) break;
          ui.wantedOnly = false;
          ui.filters[fieldDef.key] = fieldDef.def;
          var fieldSelect = document.getElementById('filter-' + fieldDef.key);
          if (fieldSelect) fieldSelect.value = fieldDef.def;
          syncBenefitFilterChrome();
          syncBenefitResults();
          var filterToggleBtn = $('#benefit-filter-toggle');
          if (filterToggleBtn) {
            try { filterToggleBtn.focus({ preventScroll: true }); } catch (e1) { filterToggleBtn.focus(); }
          }
          break;
        }
        case 'benefit-view': {
          var nextView = actionEl.getAttribute('data-view');
          if (nextView !== 'list' && nextView !== 'matrix') break;
          if (ui.benefitView !== nextView) {
            ui.benefitView = nextView;
            syncBenefitResults({ viewLabel: nextView === 'matrix' ? '月份 × 距离' : '明细', viewFocus: nextView, immediate: true });
          }
          break;
        }
        case 'matrix-wide-toggle': {
          ui.matrixShowWide = !ui.matrixShowWide;
          syncBenefitResults({
            wideToggleFocus: true,
            widePrefix: ui.matrixShowWide ? '已显示 50 km 以上距离列，筛出 ' : '已隐藏 50 km 以上距离列，筛出 '
          });
          break;
        }
        case 'sort-ledger': {
          var ledgerSortKey = actionEl.getAttribute('data-sort-key');
          var ledgerSortField = LEDGER_SORT_FIELDS[ledgerSortKey];
          if (!ledgerSortField) break;
          if (ui.ledgerSort.key === ledgerSortKey) {
            ui.ledgerSort = { key: ledgerSortKey, dir: ui.ledgerSort.dir === 'asc' ? 'desc' : 'asc' };
          } else {
            ui.ledgerSort = { key: ledgerSortKey, dir: ledgerSortField.defaultDir };
          }
          syncBenefitResults({ sortFocusKey: ledgerSortKey });
          break;
        }
        case 'reset-ledger-sort':
          ui.ledgerSort = { key: 'default', dir: 'asc' };
          syncBenefitResults({ sortFocusReset: true });
          break;
        case 'new-plan':
          openPlanEditor(null, {});
          break;
        case 'edit-plan':
          openPlanEditor(actionEl.getAttribute('data-plan-id'));
          break;
        case 'delete-plan':
          handleDeletePlan(actionEl.getAttribute('data-plan-id'));
          break;
        case 'adopt-route':
          openRouteAdopt(actionEl.getAttribute('data-route-id'));
          break;
        case 'delete-visit':
          handleDeleteVisit(actionEl.getAttribute('data-visit-id'), actionEl.getAttribute('data-source') || 'timeline');
          break;
        case 'timeline-clear-filters':
          ui.timelineQuery = '';
          ui.timelineType = 'all';
          (function () {
            var input = $('#timeline-search');
            var sel = $('#timeline-filter');
            if (input) input.value = '';
            if (sel) sel.value = 'all';
            syncTimelineUI();
            if (input) {
              try { input.focus({ preventScroll: true }); } catch (e1) { input.focus(); }
            }
          })();
          break;
        case 'export-data':
          exportData();
          break;
        case 'import-data':
          (function () {
            var input = $('#import-file');
            if (input) {
              input.value = '';
              input.click();
            }
          })();
          break;
        case 'reset-data':
          resetData();
          break;
        case 'sheet-close':
          closeSheet();
          break;
        case 'pick-for-me':
          fillStopsByPreference();
          break;
        case 'editor-move':
          editorMoveStop(parseInt(actionEl.getAttribute('data-index'), 10), parseInt(actionEl.getAttribute('data-dir'), 10));
          break;
        case 'editor-remove':
          editorRemoveStop(parseInt(actionEl.getAttribute('data-index'), 10));
          break;
        default:
          break;
      }
    });

    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.matches) return;

      if (t.matches('[data-ledger-sort]')) {
        ui.ledgerSort = parseLedgerSortValue(t.value);
        syncBenefitResults({ sortFromSelect: true });
        return;
      }

      if (t.matches('[data-timeline-filter]')) {
        ui.timelineType = t.value;
        syncTimelineUI();
        return;
      }

      if (t.matches('[data-filter]')) {
        var key = t.getAttribute('data-filter');
        if (key === 'query') return;
        ui.wantedOnly = false;
        ui.filters[key] = t.value;
        syncBenefitFilterChrome();
        syncBenefitResults();
        return;
      }

      if (t.id === 'import-file') {
        var file = t.files && t.files[0];
        t.value = '';
        if (file) handleImportFile(file);
        return;
      }

      if (t.matches('[data-map-filter]')) {
        var mapFilterKey = t.getAttribute('data-map-filter');
        if (['city', 'grade', 'category', 'benefit', 'status', 'bookable', 'month'].indexOf(mapFilterKey) !== -1) {
          cancelLegendAuto({ done: true });
          ui.mapView[mapFilterKey] = t.value;
          ui.mapView.selectedId = null;
          syncMapPage({ fit: true });
        }
        return;
      }

      if (t.id === 'map-plan-select') {
        cancelLegendAuto({ done: true });
        ui.mapView.planId = t.value;
        ui.mapView.selectedId = null;
        syncMapPage({ fit: true });
        return;
      }

      if (t.matches('[data-editor-check]')) {
        handleEditorCheck(t);
        return;
      }

      if (t.matches('[data-editor-field]') && t.tagName === 'SELECT') {
        var d = ui.planDraft;
        if (!d) return;
        var field = t.getAttribute('data-editor-field');
        d[field] = t.value;
        if (field === 'city' || field === 'category') {
          d.pickerQuery = '';
          var search = $('#editor-picker-search');
          if (search) search.value = '';
          setFormError('editor-error', '');
          renderEditorPickerListOnly();
        }
        return;
      }
    });

    document.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.matches) return;

      if (t.id === 'global-search-input') {
        if (ui.sheet && ui.sheet.type === 'global-search') {
          ui.sheet.query = t.value;
          var gsResults = $('#global-search-results');
          if (gsResults) gsResults.innerHTML = globalSearchResultsHTML(t.value);
        }
        return;
      }

      if (t.matches('[data-filter="query"]')) {
        ui.wantedOnly = false;
        ui.filters.query = t.value;
        syncBenefitResults();
        return;
      }

      if (t.id === 'timeline-search') {
        ui.timelineQuery = t.value;
        syncTimelineUI();
        return;
      }

      if (t.id === 'quick-log-search') {
        if (ui.sheet && ui.sheet.type === 'quick-log') {
          ui.sheet.query = t.value;
          syncQuickLogResults();
        }
        return;
      }

      if (t.id === 'map-search') {
        cancelLegendAuto({ done: true });
        ui.mapView.query = t.value;
        syncMapPage({ fit: true });
        return;
      }

      if (closestEl(t, '#map-settings-form')) {
        setFormError('map-settings-error', '');
        return;
      }

      if (t.id === 'log-visit-note') {
        var counter = $('#log-note-count');
        if (counter) counter.textContent = String(t.value || '').length + '/60';
        setFormError('log-error', '');
        return;
      }

      if (t.matches('[data-editor-search]')) {
        if (!ui.planDraft) return;
        ui.planDraft.pickerQuery = t.value;
        renderEditorPickerListOnly();
        return;
      }

      if (t.matches('[data-editor-field]')) {
        if (t.tagName === 'SELECT' || !ui.planDraft) return;
        var field = t.getAttribute('data-editor-field');
        ui.planDraft[field] = t.value;
        if (field === 'note') updateEditorNoteCount();
        setFormError('editor-error', '');
        return;
      }

      if (t.matches('[data-route-field]')) {
        if (!ui.routeDraft) return;
        var routeField = t.getAttribute('data-route-field');
        ui.routeDraft[routeField] = t.value;
        if (routeField === 'note') updateRouteNoteCount();
        setFormError('route-adopt-error', '');
        return;
      }

      if (t.id === 'plan-add-title-input' || t.id === 'plan-add-date') {
        setFormError('plan-add-error', '');
        return;
      }

      if (closestEl(t, '#settings-form')) {
        setFormError('settings-error', '');
        return;
      }
    });

    document.addEventListener('submit', function (e) {
      var form = closestEl(e.target, 'form[data-form]');
      if (!form) return;
      e.preventDefault();
      var type = form.getAttribute('data-form');
      if (type === 'log-visit') handleLogVisit(form);
      else if (type === 'add-to-plan') handleAddExisting(form);
      else if (type === 'new-plan-add') handleNewPlanAdd(form);
      else if (type === 'save-plan') handleSavePlan();
      else if (type === 'save-route-adopt') handleSaveRouteAdopt();
      else if (type === 'settings') handleSaveSettings(form);
      else if (type === 'map-settings') handleSaveMapSettings(form);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (confirmDialog && confirmDialog.open) {
          e.preventDefault();
          settleConfirm(false);
          return;
        }
        if (sheetDialog && sheetDialog.open) {
          e.preventDefault();
          closeSheet();
          return;
        }
        if (ui.currentRoute === 'map' && mapCtl.mounted) {
          var mapMv = ui.mapView;
          if (mapMv.pickMode || mapMv.locating || mapMv.homeMenuOpen) {
            e.preventDefault();
            cancelLegendAuto({ done: true });
            if (mapMv.locating) mapCtl.locateToken = (mapCtl.locateToken || 0) + 1;
            mapMv.pickMode = null;
            mapMv.locating = false;
            mapMv.homeMenuOpen = false;
            syncMapControls();
            return;
          }
          if (mapMv.selectedId != null) {
            e.preventDefault();
            cancelLegendAuto({ done: true });
            closeMapCard();
            return;
          }
          if (mapMv.legendOpen) {
            e.preventDefault();
            cancelLegendAuto({ done: true });
            mapMv.legendOpen = false;
            syncMapLegendUI();
            return;
          }
          if (mapMv.filtersOpen) {
            e.preventDefault();
            cancelLegendAuto({ done: true });
            mapMv.filtersOpen = false;
            syncMapFilterUI();
            return;
          }
        }
      }
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey) && !e.altKey) {
        if (!(confirmDialog && confirmDialog.open)) {
          e.preventDefault();
          openGlobalSearch();
          return;
        }
      }
      if (confirmDialog && confirmDialog.open) {
        if (e.key === 'Tab') trapTab(e, confirmDialog);
        return;
      }
      if (sheetDialog && sheetDialog.open) {
        if (e.key === 'Tab') trapTab(e, sheetDialog);
        return;
      }
      if (handleMapPinKeydown(e)) return;
      var ledgerRow = e.target && e.target.closest ? e.target.closest('.ledger-row') : null;
      if (ledgerRow && e.target === ledgerRow && (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')) {
        e.preventDefault();
        openAttraction(Number(ledgerRow.getAttribute('data-id')));
        return;
      }
      if (e.key === 'Enter' && e.target && e.target.id === 'map-search') {
        if (ui.currentRoute !== 'map' || !mapCtl.mounted || mapCtl.status !== 'ready') return;
        var mapRes = Core.selectMapAttractions(mapCandidates(), state.visits, ui.mapView);
        if (mapRes.items.length) {
          e.preventDefault();
          selectMapAttraction(mapRes.items[0].id, { pan: true });
        }
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isTypingTarget(e.target)) return;
        e.preventDefault();
        focusBenefitSearch();
      }
    });

    window.addEventListener('beforeinstallprompt', function (e) {
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      ui.installPrompt = e;
      syncInstallBanner();
    });
    window.addEventListener('appinstalled', function () {
      ui.installPrompt = null;
      syncInstallBanner();
      toast('已安装到主屏幕');
    });

    if (sheetDialog) {
      sheetDialog.addEventListener('cancel', function (e) {
        e.preventDefault();
        closeSheet();
      });
      sheetDialog.addEventListener('click', function (e) {
        if (e.target === sheetDialog) closeSheet();
      });
    }

    if (confirmDialog) {
      confirmDialog.addEventListener('cancel', function (e) {
        e.preventDefault();
        settleConfirm(false);
      });
      confirmDialog.addEventListener('click', function (e) {
        if (e.target === confirmDialog) settleConfirm(false);
      });
    }

    window.addEventListener('hashchange', function () {
      var name = routeFromHash();
      var pending = ui.pendingRouteOpts;
      ui.pendingRouteOpts = null;
      if (ui.sheet) closeSheet({ restoreFocus: false });
      applyRoute(name, pending || {});
      handleHashQuery();
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    var start = function () {
      navigator.serviceWorker.register('sw.js').catch(function () {
        // 离线增强不可用不影响手帖本体
      });
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start);
  }

  function exposeAPI() {
    var api = {
      setRoute: function (name) { navigate(name); },
      refresh: function () { render(); },
      openAttraction: openAttraction,
      openPlanEditor: openPlanEditor,
      openRouteAdopt: openRouteAdopt,
      openSheet: function (type, payload) {
        if (type === 'detail') openAttraction(payload);
        else if (type === 'plan-editor') openPlanEditor(payload || null);
        else if (type === 'route-adopt') openRouteAdopt(payload);
      },
      closeSheet: closeSheet,
      toast: toast,
      exportData: exportData,
      reportError: showGlobalError,
      openGlobalSearch: openGlobalSearch,
      toggleFavorite: toggleFavorite,
      getFavorites: function () { return favoriteIds.slice(); }
    };
    try {
      Object.defineProperty(api, 'state', { get: function () { return state; }, enumerable: true });
      Object.defineProperty(api, 'route', { get: function () { return ui.currentRoute; }, enumerable: true });
      Object.defineProperty(api, 'mapView', { get: function () { return ui.mapView; }, enumerable: true });
      Object.defineProperty(api, 'pendingMapAttractionId', { get: function () { return ui.pendingMapAttractionId; }, enumerable: true });
      Object.defineProperty(api, 'pendingHomeMenu', { get: function () { return ui.pendingHomeMenu; }, enumerable: true });
    } catch (e) {
      api.state = state;
      api.route = ui.currentRoute;
      api.mapView = ui.mapView;
      api.pendingMapAttractionId = ui.pendingMapAttractionId;
      api.pendingHomeMenu = ui.pendingHomeMenu;
    }
    window.RoamApp = api;
  }

  function init() {
    ui.confirm = null;
    ui.sheetLastFocused = null;
    loadInitialState();
    ui.storageNotice = initNotice;
    registerGlobalErrorHandlers();
    bindEvents();
    var initial = routeFromHash();
    var rawHash = String(location.hash || '');
    var canonical = '#/' + initial;
    var qi = rawHash.indexOf('?');
    if (qi !== -1) canonical += rawHash.slice(qi);
    if (location.hash !== canonical) {
      try {
        history.replaceState(null, '', canonical);
      } catch (e) {
        try { location.hash = canonical; } catch (e2) { /* ignore */ }
      }
    }
    applyRoute(initial, {});
    handleHashQuery();
    registerServiceWorker();
    exposeAPI();
  }

  init();
})();
