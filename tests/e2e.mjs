import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 端到端回归脚本（可选）：需要 Playwright 与已启动的本地服务（node server.js --port 4173）。
// 运行：node tests/e2e.mjs       可用 ROAM_URL=https://... 指定其他地址。
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const TMP = path.join(ROOT, 'tests', '.tmp-e2e');
const BASE = process.env.ROAM_URL || 'http://127.0.0.1:4173/';
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  const ok = !!cond;
  if (!ok) failed += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

// Windows 上截图文件偶尔会被索引 / 杀毒短暂占用，写入失败时自动重试
async function screenshotRetry(pg, opts, tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i += 1) {
    try {
      await pg.screenshot(opts);
      return;
    } catch (e) {
      lastErr = e;
      await pg.waitForTimeout(200);
    }
  }
  throw lastErr;
}

// 与 spotHoursText 同规则：官方时段优先，其次高德原文，最后官方公告兜底
function expectedHoursText(a) {
  if (!a || !a.openTime || !a.closeTime) {
    return (a && typeof a.amapHours === 'string' && a.amapHours.trim()) ? a.amapHours : '以官方公告为准';
  }
  if (a.openTime === '00:00' && a.closeTime === '24:00') return '全天开放';
  return a.openTime + '–' + a.closeTime;
}

// 独立于 Core.money 的金额显示期望：整数部分千分位、最多 2 位小数、去尾零、负数保留 -。
function expectedMoneyText(n) {
  const v = Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const s = Math.abs(v - Math.round(v)) < 0.005 ? String(Math.round(Math.abs(v))) : Math.abs(v).toFixed(2).replace(/0$/, '');
  const parts = s.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (v < 0 ? '-' : '') + parts.join('.');
}

// 月份 × 距离表宽列默认隐藏 / 切换按钮探针（桌面与 390 / 320 移动端共用）。
function matrixWideProbe() {
  const table = document.querySelector('.ledger-matrix');
  const wrap = document.querySelector('.ledger-matrix-wrap');
  const bar = document.querySelector('.matrix-wide-bar');
  const note = document.querySelector('.matrix-wide-note');
  const toggle = document.querySelector('.matrix-wide-toggle');
  const ths = table ? [...table.querySelectorAll('thead th.mx-col')] : [];
  const firstRow = table ? table.querySelector('tbody tr') : null;
  const tds = firstRow ? [...firstRow.querySelectorAll('td.mx-cell')] : [];
  const vis = (el) => {
    if (!el) return false;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && el.getClientRects().length > 0 && r.width > 0 && r.height > 0;
  };
  const labelOf = (th) => th ? (th.querySelector('.mx-col-label')?.textContent.trim() || '') : '';
  let hScroll = { canScroll: false, left: 0, restored: false, seasonSticky: false, cornerSticky: false };
  if (wrap) {
    const seasonTh = wrap.querySelector('tbody th.mx-season');
    const corner = wrap.querySelector('thead .mx-corner');
    const sBefore = seasonTh ? seasonTh.getBoundingClientRect().left : 0;
    const cBefore = corner ? corner.getBoundingClientRect().left : 0;
    wrap.scrollLeft = 120;
    const left = wrap.scrollLeft;
    const sAfter = seasonTh ? seasonTh.getBoundingClientRect().left : 0;
    const cAfter = corner ? corner.getBoundingClientRect().left : 0;
    wrap.scrollLeft = 0;
    hScroll = {
      canScroll: wrap.scrollWidth > wrap.clientWidth,
      left,
      restored: wrap.scrollLeft === 0,
      seasonSticky: Math.abs(sAfter - sBefore) <= 1,
      cornerSticky: Math.abs(cAfter - cBefore) <= 1
    };
  }
  const doc = document.documentElement;
  const tr = toggle ? toggle.getBoundingClientRect() : null;
  const br = bar ? bar.getBoundingClientRect() : null;
  const seasonNow = firstRow ? firstRow.querySelector('.mx-season') : null;
  return {
    table: !!table,
    tableClass: table ? table.className : '',
    hiddenClass: !!(table && table.classList.contains('is-wide-hidden')),
    headerLabels: ths.map(labelOf),
    headerCounts: ths.map(th => Number((th.querySelector('.mx-col-count')?.textContent || '0').trim())),
    visibleHeaders: ths.filter(vis).map(labelOf),
    hiddenHeaders: ths.filter(th => !vis(th)).map(labelOf),
    wideThCount: table ? table.querySelectorAll('thead th.mx-col.mx-wide').length : 0,
    wideTdCount: table ? table.querySelectorAll('tbody td.mx-cell.mx-wide').length : 0,
    wideThs: ths.filter(th => th.classList.contains('mx-wide')).map(th => ({ label: labelOf(th), display: getComputedStyle(th).display, rects: th.getClientRects().length, w: Math.round(th.getBoundingClientRect().width) })),
    rowTds: tds.map(td => ({ cls: td.className, display: getComputedStyle(td).display, rects: td.getClientRects().length, w: Math.round(td.getBoundingClientRect().width), visible: vis(td) })),
    chips: table ? table.querySelectorAll('.mx-chip').length : 0,
    rows: table ? table.querySelectorAll('tbody tr').length : 0,
    bar: !!bar,
    note: note ? note.textContent.trim() : '',
    toggle: !!toggle,
    toggleText: toggle ? toggle.textContent.trim() : '',
    togglePressed: toggle ? (toggle.getAttribute('aria-pressed') || '') : '',
    toggleControls: toggle ? (toggle.getAttribute('aria-controls') || '') : '',
    toggleType: toggle ? (toggle.getAttribute('type') || '') : '',
    toggleFocused: !!toggle && document.activeElement === toggle,
    toggleVisible: vis(toggle),
    toggleH: tr ? Math.round(tr.height) : 0,
    toggleLeft: tr ? Math.round(tr.left) : 0,
    toggleRight: tr ? Math.round(tr.right) : 0,
    barRight: br ? Math.round(br.right) : 0,
    barSW: bar ? bar.scrollWidth : 0,
    barCW: bar ? bar.clientWidth : 0,
    sw: doc.scrollWidth,
    cw: doc.clientWidth,
    vw: window.innerWidth,
    announcer: document.querySelector('#benefit-announcer')?.textContent || '',
    headerPos: ths[0] ? getComputedStyle(ths[0]).position : '',
    seasonPos: seasonNow ? getComputedStyle(seasonNow).position : '',
    hScroll
  };
}
const mxAllLabels = ['≤5 km', '5–10 km', '10–20 km', '20–50 km', '50–100 km', '100–200 km', '>200 km'];
const mxNarrowLabels = mxAllLabels.slice(0, 4);
const mxWideLabels = mxAllLabels.slice(4);
const mxWideHiddenShapeOk = (s) => s.hiddenClass && s.tableClass.split(/\s+/).includes('ledger-matrix') &&
  JSON.stringify(s.visibleHeaders) === JSON.stringify(mxNarrowLabels) && JSON.stringify(s.hiddenHeaders) === JSON.stringify(mxWideLabels) &&
  s.wideThCount === 3 && s.wideTdCount === 36 && s.wideThs.length === 3 &&
  s.wideThs.every(t => t.display === 'none' && t.rects === 0 && t.w === 0) &&
  s.rowTds.length === 7 && s.rowTds.slice(0, 4).every(t => t.visible && t.display !== 'none') &&
  s.rowTds.slice(4).every(t => !t.visible && t.display === 'none' && t.rects === 0 && t.w === 0 && t.cls.includes('mx-wide')) &&
  s.chips === 1694 && s.rows === 12;
const mxWideShownShapeOk = (s) => !s.hiddenClass && !s.tableClass.split(/\s+/).includes('is-wide-hidden') &&
  JSON.stringify(s.visibleHeaders) === JSON.stringify(mxAllLabels) && s.hiddenHeaders.length === 0 &&
  s.wideThCount === 3 && s.wideTdCount === 36 && s.wideThs.every(t => t.display !== 'none' && t.rects > 0 && t.w > 0) &&
  s.rowTds.length === 7 && s.rowTds.every(t => t.visible) && s.chips === 1694 && s.rows === 12;
const mxWideMobileHiddenOk = (s) => mxWideHiddenShapeOk(s) && s.toggle && s.toggleVisible &&
  s.toggleText === '显示 50 km 以上' && s.togglePressed === 'false' && s.toggleControls === 'ledger-matrix' &&
  s.note === '默认隐藏 50 km 以上距离列' && s.toggleH >= 44 && s.toggleLeft >= 0 && s.toggleRight <= s.vw &&
  s.barRight <= s.vw && s.barSW <= s.barCW + 1 && s.sw <= s.cw + 1 &&
  s.hScroll.canScroll && s.hScroll.left > 0 && s.hScroll.restored && s.hScroll.seasonSticky && s.hScroll.cornerSticky;
const mxWideMobileShownOk = (s) => mxWideShownShapeOk(s) && s.toggle && s.toggleVisible &&
  s.toggleText === '隐藏 50 km 以上' && s.togglePressed === 'true' && s.toggleControls === 'ledger-matrix' &&
  s.note === '已显示 50 km 以上距离列' && s.toggleH >= 44 && s.toggleLeft >= 0 && s.toggleRight <= s.vw &&
  s.barRight <= s.vw && s.barSW <= s.barCW + 1 && s.sw <= s.cw + 1 &&
  s.hScroll.canScroll && s.hScroll.left > 0 && s.hScroll.restored && s.hScroll.seasonSticky && s.hScroll.cornerSticky;

// 固定测试日期为 2026-12-19（12 月属冬季），保证推荐季节相关断言稳定。
function freezeNowScript() {
  (function () {
    var RealDate = Date;
    var FIXED = new RealDate(2026, 11, 19, 12, 0, 0).getTime();
    function FakeDate() {
      if (!(this instanceof FakeDate)) return new RealDate(FIXED).toString();
      if (arguments.length === 0) return new RealDate(FIXED);
      if (arguments.length === 1) return new RealDate(arguments[0]);
      return new RealDate(arguments[0], arguments[1], arguments[2] === undefined ? 1 : arguments[2], arguments[3] || 0, arguments[4] || 0, arguments[5] || 0, arguments[6] || 0);
    }
    FakeDate.prototype = RealDate.prototype;
    FakeDate.now = function () { return RealDate.now(); };
    FakeDate.parse = RealDate.parse;
    FakeDate.UTC = RealDate.UTC;
    window.Date = FakeDate;
  })();
}

// 可控的浏览器定位替身：success / error / pending / missing。
function geoMockScript() {
  if (window.__geoMock) return;
  var mock = { mode: 'success', lng: 108.93977, lat: 34.341574, code: 1, calls: 0, lastOptions: null, pending: null };
  window.__geoMock = mock;
  var geo = {
    getCurrentPosition: function (ok, err, opts) {
      mock.calls += 1;
      mock.lastOptions = opts || null;
      var mode = mock.mode;
      if (mode === 'success') {
        setTimeout(function () { ok({ coords: { longitude: mock.lng, latitude: mock.lat, accuracy: 12 } }); }, 20);
      } else if (mode === 'error') {
        setTimeout(function () { err({ code: mock.code, message: 'mock error' }); }, 20);
      } else if (mode === 'pending') {
        mock.pending = { ok: ok, err: err };
      }
    }
  };
  try {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      get: function () { return mock.mode === 'missing' ? undefined : geo; }
    });
  } catch (e) {
    window.__geoMock.overrideError = String((e && e.message) || e);
    try { navigator.geolocation.getCurrentPosition = geo.getCurrentPosition; } catch (e2) { /* ignore */ }
  }
}

// 高德 JS API 测试替身：不访问真实网络，只记录地图/标记/折线/相机调用。
function mapStubScript() {
  if (window.__mapStub) return;
  var stub = {
    maps: [], markers: [], clusters: [], polylines: [], polygons: [], destroyed: [], fitViewCalls: [], zoomCenterCalls: [],
    allMarkers: [], allPolylines: [], allPolygons: [], activeMarkers: [], activePolylines: [], activePolygons: []
  };
  window.__mapStub = stub;
  function removeActive(list, item) {
    var i = list.indexOf(item);
    if (i !== -1) list.splice(i, 1);
  }
  function syncMarkerDom(marker) {
    if (marker._dom && marker._dom.parentNode) marker._dom.parentNode.removeChild(marker._dom);
    marker._dom = null;
    var map = marker.map;
    if (!map || !map.el || !marker.content) return;
    var holder = document.createElement('div');
    if (window.__mapStubFocusablePins) {
      // Opt-in（Task 3 键盘测试用）：保持布局零影响但让图钉按钮可聚焦
      holder.style.position = 'absolute';
      holder.style.left = '0';
      holder.style.top = '0';
      holder.style.width = '0';
      holder.style.height = '0';
      holder.style.overflow = 'hidden';
      holder.style.pointerEvents = 'none';
    } else {
      holder.style.display = 'none';
    }
    holder.innerHTML = String(marker.content);
    map.el.appendChild(holder);
    marker._dom = holder;
  }
  function Marker(opts) {
    opts = opts || {};
    this.opts = opts;
    this.content = opts.content || '';
    this.position = opts.position || null;
    this.map = opts.map || null;
    this.handlers = {};
    this.offset = opts.offset || null;
    this.zIndex = opts.zIndex || 100;
    this.extData = opts.extData || null;
    this.visible = !!opts.map;
    this._roamBound = false;
    this._dom = null;
    stub.allMarkers.push(this);
    if (opts.map) stub.activeMarkers.push(this);
    syncMarkerDom(this);
  }
  Marker.prototype.on = function (ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); return this; };
  Marker.prototype.fire = function (ev, payload) {
    var list = (this.handlers[ev] || []).slice();
    var evt = payload || {};
    evt.target = evt.target || this;
    for (var i = 0; i < list.length; i += 1) list[i](evt);
  };
  Marker.prototype.setContent = function (c) { this.content = c; syncMarkerDom(this); };
  Marker.prototype.getContent = function () { return this.content; };
  Marker.prototype.setOffset = function (o) { this.offset = o; };
  Marker.prototype.setzIndex = function (z) { this.zIndex = z; };
  Marker.prototype.setExtData = function (d) { this.extData = d; };
  Marker.prototype.off = function () {};
  Marker.prototype.setMap = function (m) {
    if (m) {
      this.visible = true;
      if (stub.activeMarkers.indexOf(this) === -1) stub.activeMarkers.push(this);
    } else {
      this.visible = false;
      removeActive(stub.activeMarkers, this);
    }
    this.map = m;
    syncMarkerDom(this);
  };
  function Cluster(map, points, opts) {
    opts = opts || {};
    this.map = map;
    this.points = points || [];
    this.opts = opts;
    this.markers = [];
    this.decor = [];
    this.visible = true;
    stub.clusters.push(this);
    for (var i = 0; i < this.points.length; i += 1) {
      var p = this.points[i];
      var pos = p.lnglat || [p.lng, p.lat];
      var m = new Marker({ position: pos, map: map, extData: p });
      this.markers.push(m);
      stub.markers.push(m);
      if (opts.renderMarker) opts.renderMarker({ marker: m, data: [p], count: 1, indexs: [i] });
    }
    if (opts.renderClusterMarker) {
      var cm = new Marker({ map: map });
      this.decor.push(cm);
      opts.renderClusterMarker({ marker: cm, count: this.points.length, data: this.points });
    }
  }
  Cluster.prototype.clearMarkers = function () {
    this.markers.forEach(function (m) { m.setMap(null); });
    this.markers = [];
    this.decor.forEach(function (m) { m.setMap(null); });
    this.decor = [];
    this.visible = false;
  };
  Cluster.prototype.setMap = function (m) { if (!m) this.clearMarkers(); };
  function Polyline(opts) {
    opts = opts || {};
    this.opts = opts;
    this.path = opts.path || [];
    this.map = opts.map || null;
    this.visible = !!opts.map;
    stub.allPolylines.push(this);
    if (opts.map) stub.activePolylines.push(this);
  }
  Polyline.prototype.setMap = function (m) {
    if (m) {
      this.visible = true;
      if (stub.activePolylines.indexOf(this) === -1) stub.activePolylines.push(this);
    } else {
      this.visible = false;
      removeActive(stub.activePolylines, this);
    }
    this.map = m;
  };
  Polyline.prototype.getPath = function () { return this.path; };
  function Polygon(opts) {
    opts = opts || {};
    this.opts = opts;
    this.path = opts.path || [];
    this.map = opts.map || null;
    this.visible = !!opts.map;
    this.strokeColor = opts.strokeColor;
    this.strokeWeight = opts.strokeWeight;
    this.strokeOpacity = opts.strokeOpacity;
    this.fillColor = opts.fillColor;
    this.fillOpacity = opts.fillOpacity;
    this.strokeStyle = opts.strokeStyle;
    this.zIndex = opts.zIndex;
    stub.allPolygons.push(this);
    if (opts.map) stub.activePolygons.push(this);
  }
  Polygon.prototype.setMap = function (m) {
    if (m) {
      this.visible = true;
      if (stub.activePolygons.indexOf(this) === -1) stub.activePolygons.push(this);
    } else {
      this.visible = false;
      removeActive(stub.activePolygons, this);
    }
    this.map = m;
  };
  Polygon.prototype.setOptions = function (o) {
    o = o || {};
    var self = this;
    Object.keys(o).forEach(function (k) { self.opts[k] = o[k]; });
    ['strokeColor', 'strokeWeight', 'strokeOpacity', 'fillColor', 'fillOpacity', 'strokeStyle', 'zIndex'].forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(o, k)) self[k] = o[k];
    });
  };
  Polygon.prototype.getPath = function () { return this.path; };
  function Pixel(x, y) { this.x = x; this.y = y; }
  function Map(el, opts) {
    this.el = el;
    this.opts = opts || {};
    this.handlers = {};
    this.overlays = [];
    this.zoom = (opts && opts.zoom) || 10;
    this.center = (opts && opts.center) || [108.9, 34.2];
    this.destroyed = false;
    stub.maps.push(this);
  }
  Map.prototype.on = function (ev, fn) {
    (this.handlers[ev] = this.handlers[ev] || []).push(fn);
    if (ev === 'complete') {
      var self = this;
      setTimeout(function () { if (!self.destroyed) self.emit(ev, {}); }, 0);
    }
    return this;
  };
  Map.prototype.emit = function (ev, payload) {
    var list = (this.handlers[ev] || []).slice();
    for (var i = 0; i < list.length; i += 1) list[i](payload || {});
  };
  Map.prototype.add = function (o) { this.overlays.push(o); if (o && typeof o.setMap === 'function') o.setMap(this); };
  Map.prototype.remove = function (o) {
    removeActive(this.overlays, o);
    if (o && o.markers) o.markers.slice().forEach(function (m) { m.setMap(null); });
    if (o && typeof o.setMap === 'function') o.setMap(null);
  };
  Map.prototype.setFitView = function (overlays, immediately, avoid, maxZoom) {
    stub.fitViewCalls.push({ map: this, overlays: overlays || null, count: Array.isArray(overlays) ? overlays.length : null, immediately: immediately, avoid: avoid || null, maxZoom: maxZoom || null });
  };
  Map.prototype.setZoomAndCenter = function (zoom, center, immediately) {
    this.zoom = zoom;
    this.center = center;
    stub.zoomCenterCalls.push({ map: this, zoom: zoom, center: center, immediately: immediately });
  };
  Map.prototype.getZoom = function () { return this.zoom; };
  Map.prototype.getCenter = function () { return this.center; };
  Map.prototype.resize = function () {};
  Map.prototype.destroy = function () { this.destroyed = true; stub.destroyed.push(this); };
  stub.activeCounts = function () {
    return {
      markers: stub.activeMarkers.filter(function (m) { return m.visible; }).length,
      stopMarkers: stub.activeMarkers.filter(function (m) { return m.visible && String(m.content).indexOf('map-stop-marker') !== -1; }).length,
      benefitPins: stub.activeMarkers.filter(function (m) { return m.visible && String(m.content).indexOf('map-pin') !== -1; }).length,
      clusters: stub.activeMarkers.filter(function (m) { return m.visible && String(m.content).indexOf('map-cluster') !== -1; }).length,
      polylines: stub.activePolylines.filter(function (p) { return p.visible; }).length,
      polygons: stub.activePolygons.filter(function (p) { return p.visible; }).length
    };
  };
  stub.clickMarker = function (id) {
    var target = null;
    for (var i = stub.activeMarkers.length - 1; i >= 0; i -= 1) {
      var m = stub.activeMarkers[i];
      if (!m.visible) continue;
      var hitId = m.extData && m.extData.attractionId != null ? String(m.extData.attractionId) : null;
      if (hitId === String(id) && String(m.content).indexOf('map-pin') !== -1) { target = m; break; }
      if (hitId === String(id) && String(m.content).indexOf('map-stop-marker') !== -1) { target = m; break; }
      if (String(m.content).indexOf('data-attraction-id="' + id + '"') !== -1) { target = m; break; }
    }
    if (!target) return false;
    target.fire('click', { stopPropagation: function () {} });
    return true;
  };
  stub.clickMap = function () {
    var map = stub.maps[stub.maps.length - 1];
    if (map) map.emit('click', {});
  };
  stub.clickMapRaw = function (payload) {
    var map = stub.maps[stub.maps.length - 1];
    if (map) map.emit('click', payload || {});
  };
  stub.clickMapAt = function (lng, lat) {
    var map = stub.maps[stub.maps.length - 1];
    if (!map) return;
    map.emit('click', {
      lnglat: {
        lng: lng,
        lat: lat,
        getLng: function () { return lng; },
        getLat: function () { return lat; }
      }
    });
  };
  stub.latestMap = function () { return stub.maps[stub.maps.length - 1] || null; };
  function buildAMap() {
    return { version: 'stub-2.0', Map: Map, Marker: Marker, MarkerCluster: Cluster, Polyline: Polyline, Polygon: Polygon, Pixel: Pixel };
  }
  stub.installAMap = function () { window.AMap = buildAMap(); };
  stub.removeAMap = function () { try { delete window.AMap; } catch (e) { window.AMap = undefined; } window.AMap = undefined; };
  window.AMap = buildAMap();
}

const browser = await chromium.launch({ headless: true });

// ———————————————————————— 桌面端全流程 ————————————————————————
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, acceptDownloads: true });
await context.addInitScript(freezeNowScript);
await context.addInitScript(mapStubScript);
const page = await context.newPage();
const settle = async (ms = 80) => page.waitForTimeout(ms);
const amapRequests = [];
page.on('request', r => { if (r.url().includes('webapi.amap.com')) amapRequests.push(r.url()); });
const consoleErrors = [];
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(`[console.error] ${m.text()}`); });
page.on('pageerror', e => consoleErrors.push(`[pageerror] ${e.message}`));
page.on('requestfailed', r => consoleErrors.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));

const hideToasts = async (pg) => {
  await pg.evaluate(() => { document.querySelectorAll('#toast-region .toast').forEach(t => { t.style.display = 'none'; }); var s = document.querySelector('.skip-link'); if (s) s.style.display = 'none'; window.scrollTo(0, 0); });
  await pg.waitForTimeout(90);
};
const shot = async (name, opts = {}) => {
  const full = opts.fullPage !== false;
  if (full) await hideToasts(page);
  await screenshotRetry(page, { path: path.join(SHOTS, name), fullPage: full });
};
const noOverflow = async (label) => {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  check(`${label} 无横向溢出`, m.sw <= m.cw + 1, `scrollWidth=${m.sw}, clientWidth=${m.cw}`);
};

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForSelector('.home-page');
await page.waitForTimeout(400);
const today = await page.evaluate(() => RoamCore.todayISO());
const nextSat = await page.evaluate(() => {
  const d = new Date(RoamCore.todayISO() + 'T00:00:00Z');
  const dow = d.getUTCDay();
  let add = (6 - dow + 7) % 7;
  if (add === 0) add = 7;
  const t = new Date(d.getTime() + add * 86400000);
  return t.toISOString().slice(0, 10);
});
console.log('today =', today, '| nextSat =', nextSat);

// —— 首页 ——
check('首页 hash 规范为 #/home', (await page.evaluate(() => location.hash)) === '#/home');
check('首页标题正确', (await page.title()) === '漫游总览 · 关中漫游册');
check('首页 H1 为「关中漫游册」', (await page.locator('h1.hero-title').textContent()) === '关中漫游册');
const homeText = await page.locator('#main').innerText();
check('首页声明 100 项签约资源与官方小程序口径', homeText.includes('100') && homeText.includes('签约资源') && homeText.includes('官方小程序'));
check('首页展示 10 城翻册', (await page.locator('.city-tab').count()) === 10);
check('首页 5 条本周推荐', (await page.locator('.pick-row').count()) === 5);
check('首页本周推荐只推免费权益（不含补贴票）', !(await page.locator('.pick-list').innerText()).includes('补贴票'));
check('首页票根初始 0% 回本', (await page.locator('.ring-center strong').textContent()) === '0%');
check('首页初始「尚未启程」', (await page.locator('#spine-status').innerText()).includes('尚未启程'));
check('首页票根金额默认 ¥200', (await page.locator('.ticket').innerText()).includes('¥200'));
const fonts = await page.evaluate(async () => { await document.fonts.ready; return { ma: document.fonts.check('16px "Ma Shan Zheng"'), zcool: document.fonts.check('16px "ZCOOL XiaoWei"'), loaded: [...document.fonts].map(f => f.family + ':' + f.status) }; });
check('本地字体 Ma Shan Zheng 已加载', fonts.ma, fonts.loaded.join(', '));
check('本地字体 ZCOOL XiaoWei 已加载', fonts.zcool);
await noOverflow('桌面首页');
const homeGrammar = await page.evaluate(() => {
  const pageKicker = document.querySelector('.hero-copy > .page-kicker--hero');
  const kicker = document.querySelector('.hero-kicker');
  const title = document.querySelector('.hero-title');
  const sub = document.querySelector('.hero-sub');
  const actions = [...document.querySelectorAll('.hero-actions .btn')];
  const folios = [...document.querySelectorAll('.home-grid > .folio')].map(el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
  const overlap = folios.length >= 2 ? !(folios[0].right <= folios[1].left + 1 || folios[1].right <= folios[0].left + 1 || folios[0].bottom <= folios[1].top + 1 || folios[1].bottom <= folios[0].top + 1) : false;
  const ks = kicker ? getComputedStyle(kicker) : null;
  const pk = pageKicker ? getComputedStyle(pageKicker) : null;
  const pkr = pageKicker ? pageKicker.getBoundingClientRect() : null;
  const kr = kicker ? kicker.getBoundingClientRect() : null;
  const cityTabs = [...document.querySelectorAll('.city-tab')];
  const guideLog = document.querySelector('.onboarding [data-action="open-quick-log"]');
  const stampProbe = document.createElement('div');
  stampProbe.className = 'ticket-stamp';
  stampProbe.textContent = '已回本';
  document.body.appendChild(stampProbe);
  const stampCS = getComputedStyle(stampProbe);
  const stampAnim = stampCS.animationName + '|' + stampCS.animationDuration;
  stampProbe.remove();
  return {
    guideLog: !!guideLog && guideLog.textContent.includes('记下今天这一笔'),
    stampAnim: stampAnim,
    pageKicker: pageKicker ? pageKicker.textContent.trim() : '',
    pageKickerStyle: { fontSize: pk ? pk.fontSize : '', letterSpacing: pk ? pk.letterSpacing : '', color: pk ? pk.color : '' },
    pageKickerAbove: !!(pkr && kr && pkr.bottom <= kr.top + 1 && pkr.top >= 0 && pkr.width > 0),
    kicker: kicker ? kicker.textContent.trim() : '',
    kickerStyle: { fontSize: ks ? ks.fontSize : '', letterSpacing: ks ? ks.letterSpacing : '' },
    title: title ? title.textContent.trim() : '',
    sub: sub ? sub.innerText.trim() : '',
    actions: actions.map(b => ({ text: b.innerText.trim(), h: Math.round(b.getBoundingClientRect().height) })),
    homeGrid: !!document.querySelector('.home-grid'),
    cityShelf: !!document.querySelector('.city-shelf'),
    folios: folios.length,
    overlap: overlap,
    cityTabsOk: cityTabs.length === 10 && cityTabs.every(b => b.getBoundingClientRect().height >= 44),
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth
  };
});
check('首页 hero-copy 顶部显示册号「第 01 册 · 总览」，金色小字与 hero-kicker 同字号字距且在原文上方', homeGrammar.pageKicker === '第 01 册 · 总览' && homeGrammar.pageKickerAbove && homeGrammar.pageKickerStyle.fontSize === homeGrammar.kickerStyle.fontSize && homeGrammar.pageKickerStyle.letterSpacing === homeGrammar.kickerStyle.letterSpacing && homeGrammar.pageKickerStyle.color === 'rgb(235, 201, 127)', JSON.stringify({ pageKicker: homeGrammar.pageKicker, style: homeGrammar.pageKickerStyle, kickerStyle: homeGrammar.kickerStyle, above: homeGrammar.pageKickerAbove }));
check('首页 hero-kicker 保留原文，空态仅保留主按钮且按钮 ≥44px、无横向溢出；引导含记一笔入口；回本印章带盖印动画', homeGrammar.kicker === '西安旅游集团 · 2027 版关中平原主题卡' && homeGrammar.title === '关中漫游册' && homeGrammar.sub.length > 10 && homeGrammar.actions.length === 1 && homeGrammar.actions[0].text.includes('翻权益清单') && homeGrammar.actions.every(a => a.h >= 44) && homeGrammar.guideLog && homeGrammar.stampAnim === 'stamp-in|0.56s' && homeGrammar.cityTabsOk && homeGrammar.sw <= homeGrammar.cw + 1, JSON.stringify(homeGrammar));
check('首页保留 .home-grid / .city-shelf 布局且卡片无异常重叠', homeGrammar.homeGrid && homeGrammar.cityShelf && homeGrammar.folios === 2 && !homeGrammar.overlap, JSON.stringify(homeGrammar));
await shot('desktop-home.png');

// —— 漫游地图：导航、权益地图、筛选、预览卡、原地同步、XSS ——
const navOrder = await page.evaluate(() => [...document.querySelectorAll('.spine-nav .nav-item')].map(el => el.getAttribute('data-nav')));
check('书脊导航为 6 项且顺序为 home/nearby/map/benefits/trips/me', JSON.stringify(navOrder) === JSON.stringify(['home', 'nearby', 'map', 'benefits', 'trips', 'me']), navOrder.join(','));
check('书脊地图项使用 #i-map 图标', (await page.locator('.spine-nav [data-nav="map"] use[href="#i-map"]').count()) === 1);
check('进入地图页前没有高德脚本请求', amapRequests.length === 0, amapRequests.length + ' 个');
await page.locator('.spine-nav [data-nav="map"]').click();
await page.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
await settle(120);
const legendClosed = await page.evaluate(() => {
  const wrap = document.querySelector('#map-legend-wrap'); const lg = document.querySelector('#map-legend'); const btn = document.querySelector('[data-action="map-legend-toggle"]');
  const br = btn ? btn.getBoundingClientRect() : null; const lr = lg ? lg.getBoundingClientRect() : null;
  return { open: !!wrap && wrap.classList.contains('is-open'), wrapHidden: !wrap || wrap.hidden, toggleVisible: !!btn && !btn.hidden && getComputedStyle(btn).display !== 'none' && !!br && br.width > 0 && br.height > 0, expanded: btn ? btn.getAttribute('aria-expanded') : null, text: btn ? btn.innerText.trim() : '', label: btn ? btn.getAttribute('aria-label') : '', title: btn ? btn.getAttribute('title') : '', iconCount: btn ? btn.querySelectorAll('svg').length : 0, spanCount: btn ? btn.querySelectorAll('span').length : 0, w: br ? Math.round(br.width) : 0, h: br ? Math.round(br.height) : 0, legendH: lr ? Math.round(lr.height) : -1, legendW: lr ? Math.round(lr.width) : -1 };
});
check('导航到漫游地图并更新 hash', (await page.evaluate(() => location.hash)) === '#/map');
check('地图页标题为「漫游地图 · 关中漫游册」', (await page.title()) === '漫游地图 · 关中漫游册');
check('地图页根节点与 is-map-route 生效', (await page.locator('#main .map-page').count()) === 1 && (await page.evaluate(() => document.body.classList.contains('is-map-route'))));
check('地图页有唯一的一级标题「漫游地图」', (await page.locator('#main h1').count()) === 1 && (await page.locator('#main h1').textContent()) === '漫游地图');
const mapAria = await page.evaluate(() => ({ mode: document.querySelector('.map-page')?.getAttribute('data-map-mode'), role: document.querySelector('#map-canvas')?.getAttribute('role'), label: document.querySelector('#map-canvas')?.getAttribute('aria-label') }));
check('地图页 mode=benefits 且底图容器有 region 语义', mapAria.mode === 'benefits' && mapAria.role === 'region' && String(mapAria.label).includes('权益分布'), JSON.stringify(mapAria));
const mapSearchMeta = await page.evaluate(() => { const el = document.querySelector('#map-search'); return { placeholder: el ? el.getAttribute('placeholder') : '', aria: el ? el.getAttribute('aria-label') : '', count: document.querySelector('#map-count')?.textContent || '' }; });
check('地图搜索占位与无障碍名称统一称「地点」，计数为「显示 213 / 213 处地点」', mapSearchMeta.placeholder === '搜地点 / 城市 / 标签' && mapSearchMeta.aria === '搜索地点' && mapSearchMeta.count === '显示 213 / 213 处地点', JSON.stringify(mapSearchMeta));
const mapMainText = await page.locator('#main').innerText();
check('地图页无自有归因行与地点提示栏', !mapMainText.includes('底图与检索服务由高德地图提供') && !mapMainText.includes('仅打开本页时联网') && (await page.locator('.map-attribution').count()) === 0 && (await page.locator('.map-pickbar').count()) === 0);
const amapMarks = await page.evaluate(() => {
  const c = document.querySelector('#map-canvas');
  ['amap-logo', 'amap-copyright', 'amap-mcode'].forEach((cls) => { const d = document.createElement('div'); d.className = cls; d.textContent = 'x'; c.appendChild(d); });
  return ['amap-logo', 'amap-copyright', 'amap-mcode'].map((cls) => {
    const cs = getComputedStyle(c.querySelector('.' + cls));
    return { cls: cls, display: cs.display, visibility: cs.visibility, opacity: cs.opacity };
  });
});
check('高德 Logo / 版权 / 审图号保持默认可见（未被样式隐藏）', amapMarks.every((m) => m.display !== 'none' && m.visibility !== 'hidden' && m.opacity !== '0'), JSON.stringify(amapMarks));
const mapInit = await page.evaluate(() => {
  const st = window.__mapStub;
  const polys = st.activePolygons.filter(p => p.visible);
  const cityOf = (p) => p.opts && p.opts.extData && p.opts.extData.city;
  return {
    maps: st.maps.length,
    active: st.activeCounts(),
    fits: st.fitViewCalls.length,
    boundaries: polys.length,
    boundaryCities: Array.from(new Set(polys.map(cityOf).filter(Boolean))).length,
    boundaryDefault: polys.length === 18 && polys.every(p => p.strokeColor === '#5E746B' && p.strokeWeight === 1.2 && p.strokeOpacity === 0.38 && p.fillOpacity === 0.03)
  };
});
check('地图替身构造 1 次、213 个权益点（100 年卡 + 56 免费 + 57 付费）、首次 fitView 1 次，并绘制 10 城 18 环默认边界', mapInit.maps === 1 && mapInit.active.benefitPins === 213 && mapInit.fits === 1 && mapInit.boundaries === 18 && mapInit.boundaryCities === 10 && mapInit.boundaryDefault, JSON.stringify(mapInit));
const mapStyleInfo = await page.evaluate(() => ({ maps: window.__mapStub.maps.length, style: window.__mapStub.maps[0] && window.__mapStub.maps[0].opts.mapStyle, filter: getComputedStyle(document.querySelector('#map-canvas')).filter }));
check('高德底图使用内置浅色样式 whitesmoke、只构造 1 次且不叠 CSS 滤镜', mapStyleInfo.maps === 1 && mapStyleInfo.style === 'amap://styles/whitesmoke' && mapStyleInfo.filter === 'none', JSON.stringify(mapStyleInfo));
const mapChrome = await page.evaluate(() => {
  const pageEl = document.querySelector('.map-page');
  const sheet = document.querySelector('.map-sheet');
  const toolbar = document.querySelector('.map-toolbar');
  const stage = document.querySelector('#map-stage');
  const pr = pageEl.getBoundingClientRect();
  const sr = stage.getBoundingClientRect();
  const active = document.querySelector('.map-mode-btn.is-active');
  const acs = active ? getComputedStyle(active) : null;
  return {
    sheetExists: !!sheet,
    sheetWraps: !!sheet && sheet.contains(toolbar) && sheet.contains(stage),
    gaps: { left: Math.round(sr.left - pr.left), right: Math.round(pr.right - sr.right), top: Math.round(sr.top - pr.top), bottom: Math.round(pr.bottom - sr.bottom) },
    title: document.querySelector('.map-toolbar-title') ? document.querySelector('.map-toolbar-title').textContent.trim() : '',
    activeText: active ? active.textContent.trim() : '',
    activePressed: active ? active.getAttribute('aria-pressed') : null,
    borderBottomWidth: acs ? acs.borderBottomWidth : '',
    borderBottomColor: acs ? acs.borderBottomColor : ''
  };
});
check('地图页以 .map-sheet 纸边包裹题签与舞台，桌面四边留白 12–18px', mapChrome.sheetExists && mapChrome.sheetWraps && ['left', 'right', 'top', 'bottom'].every((k) => mapChrome.gaps[k] >= 12 && mapChrome.gaps[k] <= 18), JSON.stringify({ sheet: mapChrome.sheetExists, wraps: mapChrome.sheetWraps, gaps: mapChrome.gaps }));
check('地图题签含小字「漫游地图」，当前模式页签以朱砂下划线标示', mapChrome.title === '漫游地图' && mapChrome.activeText === '权益地图' && mapChrome.activePressed === 'true' && mapChrome.borderBottomWidth === '2px' && mapChrome.borderBottomColor !== 'rgba(0, 0, 0, 0)' && mapChrome.borderBottomColor !== 'transparent', JSON.stringify(mapChrome));
const noCluster = await page.evaluate(async () => {
  const js = await (await fetch('assets/app.js')).text();
  const css = await (await fetch('assets/styles.css')).text();
  return {
    jsClean: js.indexOf('MarkerCluster') === -1 && js.indexOf('map-cluster') === -1 && js.indexOf('plugin=AMap.') === -1,
    cssClean: css.indexOf('.map-cluster') === -1,
    clusters: window.__mapStub.clusters.length,
    activeClusters: window.__mapStub.activeCounts().clusters
  };
});
check('地图无点聚合：不加载 MarkerCluster 插件、代码/样式无聚合、0 个聚合实例', noCluster.jsClean && noCluster.cssClean && noCluster.clusters === 0 && noCluster.activeClusters === 0 && mapInit.active.clusters === 0, JSON.stringify(noCluster));
const fitArgs = await page.evaluate(() => { const f = window.__mapStub.fitViewCalls[0]; return { count: f.count, isMarkers: Array.isArray(f.overlays) && f.overlays.every(m => m && m.extData && m.extData.attractionId != null) }; });
check('权益地图 fitView 只传权益标记数组', fitArgs.count === 213 && fitArgs.isMarkers, JSON.stringify(fitArgs));
const pinAudit = await page.evaluate(() => {
  const st = window.__mapStub;
  const pins = st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('class="map-pin ') !== -1);
  function info(id) {
    const m = pins.find(x => x.extData && String(x.extData.attractionId) === String(id));
    if (!m) return null;
    const html = String(m.content);
    return {
      html: html,
      z: m.zIndex,
      ox: m.offset && m.offset.x,
      oy: m.offset && m.offset.y,
      grade: (html.match(/map-pin--grade-([a-z0-9]+)/) || [])[1],
      icon: (html.match(/map-pin-cat--([a-z]+)/) || [])[1] || '',
      catSvg: /<svg class="map-pin-cat map-pin-cat--[a-z]+" aria-hidden="true" focusable="false"><use href="#i-cat-[a-z]+"><\/use><\/svg>/.test(html),
      regionClass: /map-pin--region-/.test(html),
      gradeText: (html.match(/map-pin-grade"[^>]*>([^<]+)</) || [])[1] || '',
      typeCls: (html.match(/map-pin--(card|discount|free|paid)\b/) || [])[1] || '',
      statusText: (html.match(/map-pin-status"[^>]*>([^<]+)</) || [])[1] || '',
      hasDot: html.indexOf('map-pin-dot') !== -1,
      season: html.indexOf('is-season') !== -1,
      seasonFlag: /<span class="map-pin-season-flag" aria-hidden="true">本月<\/span>/.test(html),
      oldSeasonBadge: html.indexOf('>本<') !== -1 || html.indexOf('map-pin-season"') !== -1,
      visited: html.indexOf('map-pin--visited') !== -1,
      exhausted: html.indexOf('map-pin--exhausted') !== -1,
      dist: (html.match(/map-pin-dist">([^<]+)</) || [])[1] || null,
      title: (html.match(/title="([^"]*)"/) || [])[1] || ''
    };
  }
  const htmlOf = (m) => String(m.content);
  return {
    count: pins.length,
    cardCount: pins.filter(m => /map-pin--card\b/.test(htmlOf(m))).length,
    discountCount: pins.filter(m => /map-pin--discount\b/.test(htmlOf(m))).length,
    freeCount: pins.filter(m => /map-pin--free\b/.test(htmlOf(m))).length,
    paidCount: pins.filter(m => /map-pin--paid\b/.test(htmlOf(m))).length,
    seasonCount: pins.filter(m => String(m.content).indexOf('is-season') !== -1).length,
    gradeChipCount: pins.filter(m => String(m.content).indexOf('map-pin-grade') !== -1).length,
    gradeNums: pins.reduce((acc, m) => { const g = (htmlOf(m).match(/map-pin-grade"[^>]*>([^<]+)</) || [])[1]; if (g) acc[g] = (acc[g] || 0) + 1; return acc; }, {}),
    statusIconCount: pins.filter(m => String(m.content).indexOf('map-pin-status') !== -1).length,
    dotCount: pins.filter(m => String(m.content).indexOf('map-pin-dot') !== -1).length,
    catCount: pins.filter(m => /<svg class="map-pin-cat map-pin-cat--[a-z]+"/.test(String(m.content))).length,
    regionClassCount: pins.filter(m => /map-pin--region-/.test(String(m.content))).length,
    iconCounts: pins.reduce((acc, m) => { const ic = (htmlOf(m).match(/map-pin-cat--([a-z]+)/) || [])[1]; if (ic) acc[ic] = (acc[ic] || 0) + 1; return acc; }, {}),
    typeBadgeCount: pins.filter(m => String(m.content).indexOf('map-pin-type') !== -1).length,
    cornerFlagCount: pins.filter(m => String(m.content).indexOf('map-pin-flag') !== -1).length,
    seasonFlagCount: pins.filter(m => /<span class="map-pin-season-flag" aria-hidden="true">本月<\/span>/.test(String(m.content))).length,
    seasonFlagOutsideSeasonCount: pins.filter(m => String(m.content).indexOf('is-season') === -1 && String(m.content).indexOf('map-pin-season-flag') !== -1).length,
    oldSeasonBadgeCount: pins.filter(m => String(m.content).indexOf('>本<') !== -1 || String(m.content).indexOf('map-pin-season"') !== -1).length,
    distCount: pins.filter(m => String(m.content).indexOf('map-pin-dist') !== -1).length,
    p5: info(4), p5off: info(3), p4: info(47), p3: info(16), p2: info(70), p2b: info(84), pa: info(10), pn: info(12),
    xian: info(6), shaanxi: info(2), outside: info(1), summer: info(98), ski: info(24), free201: info(201), paid301: info(301),
    wall: info(3), zoo: info(5), ocean: info(11), free215: info(215), paid310: info(310), paid311: info(311), paid312: info(312), paid313: info(313), paid315: info(315), paid319: info(319), paid324: info(324)
  };
});
const expectedIconCounts = { wall: 1, zoo: 3, ocean: 3, mountain: 48, historic: 49, ferris: 20, resort: 8, theater: 8, museum: 27, snow: 3, redflag: 6, street: 19, park: 15, book: 1, palette: 2 };
const iconCountsOk = Object.keys(expectedIconCounts).every((k) => pinAudit.iconCounts[k] === expectedIconCounts[k]) && Object.keys(pinAudit.iconCounts).length === Object.keys(expectedIconCounts).length;
check('213 个独立图钉且未打卡时无状态角标、无圆点，全部显示类别图标、无旧类型角标、无状态旗标、无距离标签（56 免费 + 57 付费）', pinAudit.count === 213 && pinAudit.cardCount === 92 && pinAudit.discountCount === 8 && pinAudit.freeCount === 56 && pinAudit.paidCount === 57 && pinAudit.statusIconCount === 0 && pinAudit.dotCount === 0 && pinAudit.catCount === 213 && pinAudit.regionClassCount === 0 && pinAudit.typeBadgeCount === 0 && pinAudit.cornerFlagCount === 0 && pinAudit.distCount === 0, JSON.stringify({ count: pinAudit.count, card: pinAudit.cardCount, discount: pinAudit.discountCount, free: pinAudit.freeCount, paid: pinAudit.paidCount, status: pinAudit.statusIconCount, dots: pinAudit.dotCount, cats: pinAudit.catCount, region: pinAudit.regionClassCount, badges: pinAudit.typeBadgeCount, flags: pinAudit.cornerFlagCount, dist: pinAudit.distCount }));
check('全部图钉不再显示等级数字牌，免费/付费类型由填充色类区分，圆面显示博物馆类别图标，标题含参考口径', pinAudit.free201 && pinAudit.free201.grade === 'none' && pinAudit.free201.gradeText === '' && pinAudit.free201.typeCls === 'free' && pinAudit.free201.catSvg && pinAudit.free201.icon === 'museum' && pinAudit.free201.hasDot === false && pinAudit.free201.title.includes('免费开放地点') && pinAudit.paid301 && pinAudit.paid301.grade === '5a' && pinAudit.paid301.gradeText === '' && pinAudit.paid301.typeCls === 'paid' && pinAudit.paid301.catSvg && pinAudit.paid301.icon === 'museum' && pinAudit.paid301.title.includes('付费参考地点'), JSON.stringify({ free: pinAudit.free201 && [pinAudit.free201.gradeText, pinAudit.free201.typeCls, pinAudit.free201.icon], paid: pinAudit.paid301 && [pinAudit.paid301.grade, pinAudit.paid301.gradeText, pinAudit.paid301.typeCls, pinAudit.paid301.icon, pinAudit.paid301.title] }));
check('图钉类型填充：92 年卡（card）、8 补贴票（discount）、56 免费开放（free）、57 付费参考（paid）', pinAudit.cardCount === 92 && pinAudit.discountCount === 8 && pinAudit.freeCount === 56 && pinAudit.paidCount === 57 && pinAudit.p5.typeCls === 'discount' && pinAudit.free201.typeCls === 'free' && pinAudit.paid301.typeCls === 'paid' && pinAudit.p4.typeCls === 'card' && pinAudit.xian.typeCls === 'card' && pinAudit.outside.typeCls === 'discount' && pinAudit.shaanxi.typeCls === 'discount' && pinAudit.pn.typeCls === 'discount' && pinAudit.summer.typeCls === 'card', JSON.stringify({ card: pinAudit.cardCount, discount: pinAudit.discountCount, free: pinAudit.freeCount, paid: pinAudit.paidCount, p5: pinAudit.p5.typeCls, p4: pinAudit.p4.typeCls }));
check('图钉按等级缩放并动态偏移：5A 44 / 4A 36 / 3A 30 / 2A 26 / A 24 / 演 24，不再显示等级数字牌', pinAudit.p5.grade === '5a' && pinAudit.p5.ox === -22 && pinAudit.p5.oy === -50 && pinAudit.p5.gradeText === '' && pinAudit.p4 && pinAudit.p4.grade === '4a' && pinAudit.p4.ox === -18 && pinAudit.p4.oy === -42 && pinAudit.p4.gradeText === '' && pinAudit.p3.grade === '3a' && pinAudit.p3.ox === -15 && pinAudit.p3.oy === -36 && pinAudit.p3.gradeText === '' && pinAudit.p2.grade === '2a' && pinAudit.p2.ox === -13 && pinAudit.p2.oy === -32 && pinAudit.p2.gradeText === '' && pinAudit.p2b.grade === '2a' && pinAudit.p2b.ox === -13 && pinAudit.p2b.oy === -32 && pinAudit.pa.grade === 'a' && pinAudit.pa.ox === -12 && pinAudit.pa.oy === -30 && pinAudit.pa.gradeText === '' && pinAudit.pn.grade === 'none' && pinAudit.pn.ox === -12 && pinAudit.pn.oy === -30 && pinAudit.pn.gradeText === '' && pinAudit.gradeChipCount === 0 && Object.keys(pinAudit.gradeNums).length === 0, JSON.stringify({ p5: pinAudit.p5 && [pinAudit.p5.grade, pinAudit.p5.ox, pinAudit.p5.oy, pinAudit.p5.gradeText], p4: [pinAudit.p4 && pinAudit.p4.ox, pinAudit.p4.oy, pinAudit.p4 && pinAudit.p4.gradeText], p3: pinAudit.p3 && [pinAudit.p3.grade, pinAudit.p3.ox, pinAudit.p3.oy, pinAudit.p3.gradeText], p2: pinAudit.p2 && [pinAudit.p2.grade, pinAudit.p2.ox, pinAudit.p2.oy, pinAudit.p2.gradeText], pa: pinAudit.pa && [pinAudit.pa.grade, pinAudit.pa.gradeText], pn: pinAudit.pn && [pinAudit.pn.grade, pinAudit.pn.gradeText], chips: pinAudit.gradeChipCount, nums: pinAudit.gradeNums }));
check('图钉按地点类别显示 15 类图标：城墙/动物园/海洋馆特例 + 主题乐园等类别兜底，且不再输出区域类', iconCountsOk && pinAudit.wall.icon === 'wall' && pinAudit.zoo.icon === 'zoo' && pinAudit.ocean.icon === 'ocean' && pinAudit.p5.icon === 'historic' && pinAudit.p4.icon === 'mountain' && pinAudit.pn.icon === 'theater' && pinAudit.pa.icon === 'resort' && pinAudit.p2b.icon === 'ferris' && pinAudit.paid319.icon === 'ferris' && pinAudit.paid310.icon === 'ocean' && pinAudit.paid311.icon === 'ocean' && pinAudit.paid312.icon === 'zoo' && pinAudit.paid313.icon === 'museum' && pinAudit.paid315.icon === 'ferris' && pinAudit.paid324.icon === 'mountain' && pinAudit.free215.icon === 'park' && pinAudit.ski.icon === 'snow' && pinAudit.xian.icon === 'mountain' && pinAudit.shaanxi.icon === 'mountain' && pinAudit.outside.icon === 'mountain', JSON.stringify({ counts: pinAudit.iconCounts, wall: pinAudit.wall.icon, zoo: pinAudit.zoo.icon, ocean: pinAudit.ocean.icon, paidIcons: [pinAudit.paid319 && pinAudit.paid319.icon, pinAudit.paid310 && pinAudit.paid310.icon, pinAudit.paid311 && pinAudit.paid311.icon, pinAudit.paid312 && pinAudit.paid312.icon, pinAudit.paid313 && pinAudit.paid313.icon, pinAudit.paid315 && pinAudit.paid315.icon, pinAudit.paid324 && pinAudit.paid324.icon, pinAudit.free215 && pinAudit.free215.icon] }));
check('本月与全年未用尽项高亮（12 月共 97 项：32 项年卡 + 42 处免费 + 23 处付费），非本月不高亮', pinAudit.seasonCount === 97 && pinAudit.p4.season && pinAudit.p4.z === 132 && pinAudit.ski.season && pinAudit.ski.z === 132 && pinAudit.p2.season && pinAudit.p2.z === 132 && pinAudit.pa.season && pinAudit.pa.z === 132 && pinAudit.pn.season && pinAudit.pn.z === 132 && pinAudit.p5.season && pinAudit.p5.z === 132 && pinAudit.free201.season && pinAudit.free201.z === 132 && pinAudit.paid301.season && pinAudit.paid301.z === 132 && !pinAudit.summer.season && pinAudit.summer.z === 120 && !pinAudit.p5off.season && pinAudit.p5off.z === 120, JSON.stringify({ seasonCount: pinAudit.seasonCount, p4z: pinAudit.p4.z, summerz: pinAudit.summer.z, p3z: pinAudit.p5off && pinAudit.p5off.z }));
check('本月 97 项图钉只保留 is-season 类，不再输出「本月」纸签，非本月无纸签且无旧「本」角标', pinAudit.seasonCount === 97 && pinAudit.seasonFlagCount === 0 && pinAudit.seasonFlagOutsideSeasonCount === 0 && pinAudit.oldSeasonBadgeCount === 0 && pinAudit.p4.season && !pinAudit.p4.seasonFlag && !pinAudit.summer.season && !pinAudit.summer.seasonFlag, JSON.stringify({ season: pinAudit.seasonCount, seasonFlag: pinAudit.seasonFlagCount, outside: pinAudit.seasonFlagOutsideSeasonCount, oldBadge: pinAudit.oldSeasonBadgeCount, p4: pinAudit.p4.season, summer: pinAudit.summer.season }));
check('图钉 title 含短名、等级、类型与推荐游玩月份（不再含季节，补贴票标为补贴票）', pinAudit.p4.title.indexOf('圣天湖') !== -1 && pinAudit.p4.title.indexOf('4A') !== -1 && pinAudit.p4.title.indexOf('免费权益') !== -1 && pinAudit.p4.title.indexOf('12–2 月') !== -1 && pinAudit.p4.title.indexOf('冬季') === -1 && pinAudit.p5.title.includes('补贴票') && pinAudit.p5.title.indexOf('免费权益') === -1 && pinAudit.p5off.title.includes('补贴票') && pinAudit.free201.title.includes('免费开放地点') && pinAudit.paid301.title.includes('付费参考地点'), pinAudit.p4.title + ' | ' + pinAudit.p5.title);
const pinTypeStyles = await page.evaluate(() => {
  const out = {};
  ['card', 'discount', 'free', 'paid'].forEach((k) => {
    const el = document.createElement('span');
    el.className = 'map-pin map-pin--' + k;
    el.innerHTML = '<span class="map-pin-body"></span>';
    el.style.cssText = 'position:absolute;visibility:hidden;';
    document.body.appendChild(el);
    const cs = getComputedStyle(el.querySelector('.map-pin-body'));
    out[k] = cs.backgroundColor + '|' + cs.backgroundImage;
    el.remove();
  });
  return out;
});
check('地图类型填充色可区分：年卡朱砂 / 补贴票金 / 免费开放淡绿 / 付费参考淡橙（保留点线 / 虚线边框）', pinTypeStyles.card && pinTypeStyles.discount && pinTypeStyles.free && pinTypeStyles.paid && pinTypeStyles.card !== pinTypeStyles.discount && pinTypeStyles.card !== pinTypeStyles.free && pinTypeStyles.card !== pinTypeStyles.paid && pinTypeStyles.discount !== pinTypeStyles.free && pinTypeStyles.discount !== pinTypeStyles.paid && pinTypeStyles.free !== pinTypeStyles.paid && pinTypeStyles.free === 'rgb(220, 232, 226)|none' && pinTypeStyles.paid === 'rgb(246, 225, 200)|none', JSON.stringify(pinTypeStyles));
const pinVisualAudit = await page.evaluate(() => {
  const st = window.__mapStub;
  const pins = st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('class="map-pin ') !== -1);
  const htmlOf = (id) => { const m = pins.find(x => x.extData && String(x.extData.attractionId) === String(id)); return m ? String(m.content) : ''; };
  function probe(id) {
    const html = htmlOf(id);
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;';
    host.innerHTML = html;
    document.body.appendChild(host);
    const pin = host.firstElementChild;
    const body = pin ? pin.querySelector('.map-pin-body') : null;
    const flag = pin ? pin.querySelector('.map-pin-season-flag') : null;
    const cs = body ? getComputedStyle(body) : null;
    const out = {
      exists: !!pin && !!body,
      borderTopStyle: cs ? cs.borderTopStyle : '',
      borderTopWidth: cs ? cs.borderTopWidth : '',
      borderTopColor: cs ? cs.borderTopColor : '',
      opacity: cs ? cs.opacity : '',
      transform: cs ? cs.transform : '',
      boxShadow: cs ? cs.boxShadow : '',
      animationName: cs ? cs.animationName : '',
      rippleAnimationName: body ? getComputedStyle(body, '::before').animationName : '',
      ringContent: body ? getComputedStyle(body, '::after').content : '',
      catCount: pin ? pin.querySelectorAll('.map-pin-cat').length : 0,
      flagText: flag ? flag.textContent : '',
      flagHtml: html.indexOf('map-pin-season-flag') !== -1,
      season: !!pin && pin.classList.contains('is-season')
    };
    host.remove();
    return out;
  }
  function shadowLayers(s) { return (String(s).match(/rgba?\(/g) || []).length; }
  const annual = probe(1), discount = probe(4), free201 = probe(201), paid301 = probe(301);
  const season = probe(47), nonSeason = probe(98);
  const xian = probe(6), shaanxi = probe(2), outside = probe(1);
  return {
    annual: annual, discount: discount, free201: free201, paid301: paid301,
    season: season, nonSeason: nonSeason,
    xian: xian, shaanxi: shaanxi, outside: outside,
    seasonShadowLayers: shadowLayers(season.boxShadow), nonSeasonShadowLayers: shadowLayers(nonSeason.boxShadow),
    seasonGoldLayers: (String(season.boxShadow).match(/216, 163, 62/g) || []).length
  };
});
const pinBodyBorders = [pinVisualAudit.free201, pinVisualAudit.paid301, pinVisualAudit.discount, pinVisualAudit.annual];
const pinProbes = [pinVisualAudit.free201, pinVisualAudit.paid301, pinVisualAudit.discount, pinVisualAudit.annual, pinVisualAudit.season, pinVisualAudit.nonSeason, pinVisualAudit.xian, pinVisualAudit.shaanxi, pinVisualAudit.outside];
check('图钉边框：年卡/补贴票实线 2px，免费开放地点点线、付费参考地点虚线（参考地点减权），圆面内均有 1 个类别图标且不再有区域外环 ::after', pinVisualAudit.free201.borderTopStyle === 'dotted' && pinVisualAudit.paid301.borderTopStyle === 'dashed' && pinVisualAudit.discount.borderTopStyle === 'solid' && pinVisualAudit.annual.borderTopStyle === 'solid' && pinBodyBorders.every(p => p.exists && p.borderTopWidth === '2px') && !pinBodyBorders.some(p => p.borderTopStyle === 'double') && pinProbes.every(p => p.catCount === 1 && p.ringContent === 'none'), JSON.stringify({ borders: pinBodyBorders.map(p => ({ s: p.borderTopStyle, w: p.borderTopWidth })), cats: pinProbes.map(p => p.catCount), rings: pinProbes.map(p => p.ringContent) }));
const seasonTransformScale = (() => { const m = /^matrix\(([^,]+),\s*([^,]+),/.exec(pinVisualAudit.season.transform || ''); return m ? Math.hypot(parseFloat(m[1]), parseFloat(m[2])) : 0; })();
check('本月图钉主体不放大，带单圈金环 3 层阴影且无「本月」纸签，非本月无纸签', pinVisualAudit.season.season && (pinVisualAudit.season.transform === 'none' || Math.abs(seasonTransformScale - 1) < 0.01) && pinVisualAudit.seasonShadowLayers === 3 && pinVisualAudit.seasonGoldLayers === 1 && pinVisualAudit.season.flagText === '' && !pinVisualAudit.season.flagHtml && !pinVisualAudit.nonSeason.flagHtml && pinVisualAudit.nonSeason.flagText === '', JSON.stringify({ scale: seasonTransformScale, transform: pinVisualAudit.season.transform, layers: pinVisualAudit.seasonShadowLayers, gold: pinVisualAudit.seasonGoldLayers, flag: pinVisualAudit.season.flagText }));
check('非本月图钉主体略降对比（opacity < 1 且低于本月），本月保持全对比', pinVisualAudit.season.opacity === '1' && parseFloat(pinVisualAudit.nonSeason.opacity) < 1 && parseFloat(pinVisualAudit.nonSeason.opacity) < parseFloat(pinVisualAudit.season.opacity) && pinVisualAudit.nonSeason.opacity === '0.78', JSON.stringify({ season: pinVisualAudit.season.opacity, nonSeason: pinVisualAudit.nonSeason.opacity }));
const selectedProbe = await page.evaluate(() => {
  const st = window.__mapStub;
  const pins = st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('class="map-pin ') !== -1);
  const htmlOf = (id) => { const m = pins.find(x => x.extData && String(x.extData.attractionId) === String(id)); return m ? String(m.content) : ''; };
  const scaleOf = (t) => { const m = /^matrix\(([^,]+),\s*([^,]+),/.exec(t || ''); return m ? Math.hypot(parseFloat(m[1]), parseFloat(m[2])) : 0; };
  function probe(id, extra) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;';
    host.innerHTML = htmlOf(id);
    document.body.appendChild(host);
    const pin = host.firstElementChild;
    if (pin && extra) String(extra).split(/\s+/).forEach(function (c) { if (c) pin.classList.add(c); });
    const body = pin ? pin.querySelector('.map-pin-body') : null;
    if (body && body.getAnimations) body.getAnimations().forEach(function (an) { an.finish(); });
    const cs = body ? getComputedStyle(body) : null;
    const grade = pin ? pin.querySelector('.map-pin-grade') : null;
    const flag = pin ? pin.querySelector('.map-pin-season-flag') : null;
    const out = {
      opacity: cs ? cs.opacity : '',
      filter: cs ? cs.filter : '',
      boxShadow: cs ? cs.boxShadow : '',
      scale: cs ? scaleOf(cs.transform) : 0,
      animationName: cs ? cs.animationName : '',
      hasGrade: !!grade,
      hasFlag: !!flag,
      flagText: flag ? flag.textContent : '',
      catCount: pin ? pin.querySelectorAll('.map-pin-cat').length : 0
    };
    host.remove();
    return out;
  }
  return {
    normalSelected: probe(98, 'is-selected'),
    seasonSelected: probe(47, 'is-selected'),
    exhaustedDefault: probe(98, 'map-pin--exhausted'),
    exhaustedSelected: probe(98, 'map-pin--exhausted is-selected')
  };
});
const hoverProbe = await page.evaluate(() => {
  const st = window.__mapStub;
  const pins = st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('class="map-pin ') !== -1);
  const m = pins.find(x => x.extData && String(x.extData.attractionId) === '98');
  const host = document.createElement('div');
  host.id = '__map-pin-hover-probe';
  host.style.cssText = 'position:fixed;left:40px;top:140px;z-index:99999;';
  host.innerHTML = m ? String(m.content) : '';
  document.body.appendChild(host);
  const body = host.querySelector('.map-pin-body');
  const r = body.getBoundingClientRect();
  const host2 = document.createElement('div');
  host2.id = '__map-pin-hover-probe-exhausted';
  host2.style.cssText = 'position:fixed;left:40px;top:240px;z-index:99999;';
  host2.innerHTML = m ? String(m.content) : '';
  const pin2 = host2.firstElementChild;
  if (pin2) pin2.classList.add('map-pin--exhausted');
  document.body.appendChild(host2);
  const body2 = host2.querySelector('.map-pin-body');
  const r2 = body2.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, before: getComputedStyle(body).opacity, exX: r2.left + r2.width / 2, exY: r2.top + r2.height / 2 };
});
await page.mouse.move(hoverProbe.x, hoverProbe.y); await settle(320);
const hoverOpacity = await page.evaluate(() => {
  const host = document.querySelector('#__map-pin-hover-probe');
  const body = host ? host.querySelector('.map-pin-body') : null;
  const out = body ? getComputedStyle(body).opacity : '';
  if (host) host.remove();
  return out;
});
await page.mouse.move(hoverProbe.exX, hoverProbe.exY); await settle(320);
const exhaustedHover = await page.evaluate(() => {
  const host = document.querySelector('#__map-pin-hover-probe-exhausted');
  const body = host ? host.querySelector('.map-pin-body') : null;
  const out = { opacity: body ? getComputedStyle(body).opacity : '', filter: body ? getComputedStyle(body).filter : '' };
  if (host) host.remove();
  return out;
});
await page.mouse.move(5, 5);
const pineRgb = 'rgb(16, 46, 41)';
check('非本月图钉选中或 hover 时恢复全对比，选中为墨绿 3px 粗环 + scale 1.06 落印（含本月选中无纸签且仍为墨绿粗环），已用尽默认变淡且选中 / hover 恢复，所有图钉无等级牌与纸签', hoverProbe.before === '0.78' && selectedProbe.normalSelected.opacity === '1' && hoverOpacity === '1' && selectedProbe.normalSelected.animationName === 'map-pin-stamp' && selectedProbe.normalSelected.catCount === 1 && selectedProbe.normalSelected.boxShadow.indexOf(pineRgb) !== -1 && selectedProbe.normalSelected.boxShadow.indexOf('0px 0px 0px 3px') !== -1 && Math.abs(selectedProbe.normalSelected.scale - 1.06) < 0.01 && selectedProbe.seasonSelected.opacity === '1' && selectedProbe.seasonSelected.flagText === '' && selectedProbe.seasonSelected.animationName === 'map-pin-stamp' && selectedProbe.seasonSelected.catCount === 1 && selectedProbe.seasonSelected.boxShadow.indexOf(pineRgb) !== -1 && selectedProbe.seasonSelected.boxShadow.indexOf('0px 0px 0px 3px') !== -1 && selectedProbe.seasonSelected.boxShadow.indexOf('216, 163, 62') === -1 && Math.abs(selectedProbe.seasonSelected.scale - 1.06) < 0.01 && selectedProbe.exhaustedDefault.opacity === '0.55' && selectedProbe.exhaustedDefault.filter.indexOf('0.45') !== -1 && selectedProbe.exhaustedSelected.opacity === '1' && selectedProbe.exhaustedSelected.filter === 'none' && exhaustedHover.opacity === '1' && exhaustedHover.filter === 'none' && [selectedProbe.normalSelected, selectedProbe.seasonSelected, selectedProbe.exhaustedDefault, selectedProbe.exhaustedSelected].every(p => !p.hasGrade && !p.hasFlag), JSON.stringify({ selected: selectedProbe.normalSelected, seasonSelected: selectedProbe.seasonSelected, exhausted: selectedProbe.exhaustedDefault, exhaustedSelected: selectedProbe.exhaustedSelected, exhaustedHover: exhaustedHover, hoverBefore: hoverProbe.before, hover: hoverOpacity }));
const seasonMotionNormal = await page.evaluate(() => {
  const st = window.__mapStub;
  const pins = st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('class="map-pin ') !== -1);
  const m = pins.find(x => x.extData && String(x.extData.attractionId) === '47');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;';
  host.innerHTML = m ? String(m.content) : '';
  document.body.appendChild(host);
  const body = host.querySelector('.map-pin-body');
  const flag = host.querySelector('.map-pin-season-flag');
  const cs = getComputedStyle(body);
  const stampProbe = (extra) => {
    const h = document.createElement('div');
    h.style.cssText = 'position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;';
    h.innerHTML = m ? String(m.content) : '';
    document.body.appendChild(h);
    const p = h.firstElementChild;
    if (p) p.classList.add(extra);
    const b = p ? p.querySelector('.map-pin-body') : null;
    const a = b ? getComputedStyle(b).animationName : '';
    h.remove();
    return a;
  };
  const out = { animationName: cs.animationName, ripple: getComputedStyle(body, '::before').animationName, boxShadow: cs.boxShadow, hasFlag: !!flag, flag: flag ? flag.textContent : '', gold: (cs.boxShadow.match(/216, 163, 62/g) || []).length, layers: (cs.boxShadow.match(/rgba?\(/g) || []).length, selectedAnim: stampProbe('is-selected'), justAnim: stampProbe('is-just-visited') };
  host.remove();
  return out;
});
await page.emulateMedia({ reducedMotion: 'reduce' });
const seasonMotionReduced = await page.evaluate(() => {
  const st = window.__mapStub;
  const pins = st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('class="map-pin ') !== -1);
  const m = pins.find(x => x.extData && String(x.extData.attractionId) === '47');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;';
  host.innerHTML = m ? String(m.content) : '';
  document.body.appendChild(host);
  const body = host.querySelector('.map-pin-body');
  const flag = host.querySelector('.map-pin-season-flag');
  const cs = getComputedStyle(body);
  const stampProbe = (extra) => {
    const h = document.createElement('div');
    h.style.cssText = 'position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;';
    h.innerHTML = m ? String(m.content) : '';
    document.body.appendChild(h);
    const p = h.firstElementChild;
    if (p) p.classList.add(extra);
    const b = p ? p.querySelector('.map-pin-body') : null;
    const a = b ? getComputedStyle(b).animationName : '';
    h.remove();
    return a;
  };
  const out = { animationName: cs.animationName, ripple: getComputedStyle(body, '::before').animationName, boxShadow: cs.boxShadow, hasFlag: !!flag, flag: flag ? flag.textContent : '', gold: (cs.boxShadow.match(/216, 163, 62/g) || []).length, layers: (cs.boxShadow.match(/rgba?\(/g) || []).length, selectedAnim: stampProbe('is-selected'), justAnim: stampProbe('is-just-visited') };
  host.remove();
  return out;
});
await page.emulateMedia({ reducedMotion: null });
const seasonMotionRestored = await page.evaluate(() => {
  const st = window.__mapStub;
  const pins = st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('class="map-pin ') !== -1);
  const m = pins.find(x => x.extData && String(x.extData.attractionId) === '47');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;';
  host.innerHTML = m ? String(m.content) : '';
  document.body.appendChild(host);
  const body = host.querySelector('.map-pin-body');
  const cs = getComputedStyle(body);
  const stampProbe = (extra) => {
    const h = document.createElement('div');
    h.style.cssText = 'position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;';
    h.innerHTML = m ? String(m.content) : '';
    document.body.appendChild(h);
    const p = h.firstElementChild;
    if (p) p.classList.add(extra);
    const b = p ? p.querySelector('.map-pin-body') : null;
    const a = b ? getComputedStyle(b).animationName : '';
    h.remove();
    return a;
  };
  const out = { animationName: cs.animationName, ripple: getComputedStyle(body, '::before').animationName, boxShadow: cs.boxShadow, hasFlag: !!host.querySelector('.map-pin-season-flag'), flag: '', gold: (cs.boxShadow.match(/216, 163, 62/g) || []).length, layers: (cs.boxShadow.match(/rgba?\(/g) || []).length, selectedAnim: stampProbe('is-selected'), justAnim: stampProbe('is-just-visited') };
  host.remove();
  return out;
});
check('本月推荐为静态单圈金环（无呼吸/波纹动画、无纸签）；选中落印与刚打卡盖印在 reduced-motion 下关闭，恢复后静态金环保持', seasonMotionNormal.animationName === 'none' && seasonMotionNormal.ripple === 'none' && seasonMotionNormal.layers === 3 && seasonMotionNormal.gold === 1 && !seasonMotionNormal.hasFlag && seasonMotionNormal.flag === '' && seasonMotionNormal.selectedAnim === 'map-pin-stamp' && seasonMotionNormal.justAnim === 'map-pin-stamp-visited' && seasonMotionReduced.animationName === 'none' && seasonMotionReduced.ripple === 'none' && seasonMotionReduced.layers === 3 && seasonMotionReduced.gold === 1 && !seasonMotionReduced.hasFlag && seasonMotionReduced.flag === '' && seasonMotionReduced.selectedAnim === 'none' && seasonMotionReduced.justAnim === 'none' && seasonMotionRestored.animationName === 'none' && seasonMotionRestored.ripple === 'none' && seasonMotionRestored.layers === 3 && seasonMotionRestored.gold === 1 && !seasonMotionRestored.hasFlag && seasonMotionRestored.flag === '' && seasonMotionRestored.selectedAnim === 'map-pin-stamp' && seasonMotionRestored.justAnim === 'map-pin-stamp-visited', JSON.stringify({ normal: [seasonMotionNormal.animationName, seasonMotionNormal.ripple, seasonMotionNormal.layers, seasonMotionNormal.gold, seasonMotionNormal.hasFlag, seasonMotionNormal.selectedAnim, seasonMotionNormal.justAnim], reduced: [seasonMotionReduced.animationName, seasonMotionReduced.ripple, seasonMotionReduced.layers, seasonMotionReduced.gold, seasonMotionReduced.hasFlag, seasonMotionReduced.selectedAnim, seasonMotionReduced.justAnim], restored: [seasonMotionRestored.animationName, seasonMotionRestored.ripple, seasonMotionRestored.layers, seasonMotionRestored.gold, seasonMotionRestored.hasFlag, seasonMotionRestored.selectedAnim, seasonMotionRestored.justAnim] }));
// A2：首次进入地图 5 秒后自动展开图例，约 4 秒后自动收起
await page.waitForFunction(() => { const w = document.querySelector('#map-legend-wrap'); return w && w.classList.contains('is-open'); }, null, { timeout: 9000 });
const legendAutoOpen = await page.evaluate(() => {
  const wrap = document.querySelector('#map-legend-wrap'); const lg = document.querySelector('#map-legend'); const btn = document.querySelector('[data-action="map-legend-toggle"]');
  const lr = lg ? lg.getBoundingClientRect() : null;
  return { open: !!wrap && wrap.classList.contains('is-open'), expanded: btn ? btn.getAttribute('aria-expanded') : null, legendOpen: RoamApp.mapView.legendOpen, visible: !!lg && !lg.hidden && !!lr && lr.height > 0 };
});
await page.waitForFunction(() => { const w = document.querySelector('#map-legend-wrap'); const lg = document.querySelector('#map-legend'); return w && !w.classList.contains('is-open') && !!lg && !lg.hidden && lg.getBoundingClientRect().height === 0; }, null, { timeout: 9000 });
const legendAutoClosed = await page.evaluate(() => {
  const wrap = document.querySelector('#map-legend-wrap'); const lg = document.querySelector('#map-legend'); const btn = document.querySelector('[data-action="map-legend-toggle"]');
  const lr = lg ? lg.getBoundingClientRect() : null;
  return { open: !!wrap && wrap.classList.contains('is-open'), expanded: btn ? btn.getAttribute('aria-expanded') : null, legendOpen: RoamApp.mapView.legendOpen, legendH: lr ? Math.round(lr.height) : -1 };
});
check('桌面图例默认折叠为纯图标按钮：无文字、含图例 SVG、aria-label/title 为图例、尺寸≥36；首次进入 5 秒后自动展开约 4 秒再收起', legendClosed.open === false && !legendClosed.wrapHidden && legendClosed.toggleVisible && legendClosed.expanded === 'false' && legendClosed.text === '' && legendClosed.label === '图例' && legendClosed.title === '图例' && legendClosed.iconCount === 1 && legendClosed.spanCount === 0 && legendClosed.w >= 36 && legendClosed.h >= 36 && legendClosed.legendH === 0 && legendAutoOpen.open && legendAutoOpen.expanded === 'true' && legendAutoOpen.legendOpen === true && legendAutoOpen.visible && !legendAutoClosed.open && legendAutoClosed.expanded === 'false' && legendAutoClosed.legendOpen === false && legendAutoClosed.legendH === 0, JSON.stringify({ closed: legendClosed, autoOpen: legendAutoOpen, autoClosed: legendAutoClosed }));
await page.locator('[data-action="map-legend-toggle"]').click(); await settle(140);
const legendOpen = await page.evaluate(() => {
  const wrap = document.querySelector('#map-legend-wrap'); const el = document.querySelector('#map-legend'); const btn = document.querySelector('[data-action="map-legend-toggle"]');
  const html = el ? el.innerHTML : ''; const text = el ? el.innerText : ''; const r = el ? el.getBoundingClientRect() : null; const br = btn ? btn.getBoundingClientRect() : null;
  const stage = document.querySelector('#map-stage').getBoundingClientRect(); const dock = document.querySelector('#map-dock').getBoundingClientRect(); const tool = document.querySelector('.map-toolbar').getBoundingClientRect();
  const typeEl = (cls) => el ? el.querySelector('.map-legend-pin.map-pin--' + cls) : null;
  const typeStyle = (cls) => { const t = typeEl(cls); return t ? getComputedStyle(t).backgroundColor + '|' + getComputedStyle(t).backgroundImage : ''; };
  return { open: !!wrap && wrap.classList.contains('is-open'), expanded: btn ? btn.getAttribute('aria-expanded') : null, toggleText: btn ? btn.innerText.trim() : '', toggleLabel: btn ? btn.getAttribute('aria-label') : '', toggleTitle: btn ? btn.getAttribute('title') : '', toggleIcon: btn ? btn.querySelectorAll('svg').length : 0, toggleSpanCount: btn ? btn.querySelectorAll('span').length : 0, toggleTop: br ? Math.round(br.top) : null, visible: !!el && !el.hidden && !!r && r.width > 0 && r.height > 0, hasBoundary: html.indexOf('map-legend-boundary') !== -1, hasOldRegion: /map-legend-region/.test(html), boundaryStyle: (() => { const b = el ? el.querySelector('.map-legend-boundary') : null; if (!b) return ''; const bs = getComputedStyle(b); return bs.borderTopStyle + '|' + bs.borderTopWidth + '|' + bs.borderTopColor + '|' + bs.height; })(), hasFlag: html.indexOf('map-legend-flag--unvisited') !== -1 && html.indexOf('map-legend-flag--visited') !== -1 && html.indexOf('map-legend-flag--exhausted') !== -1, hasRing: html.indexOf('map-legend-ring') !== -1, hasType: html.indexOf('map-pin--card') !== -1 && html.indexOf('map-pin--discount') !== -1 && html.indexOf('map-pin--free') !== -1 && html.indexOf('map-pin--paid') !== -1, typeSampleClasses: el ? [...el.querySelectorAll('.map-legend-pin')].map(t => t.className) : [], cardTypeStyle: typeStyle('card'), discountTypeStyle: typeStyle('discount'), freeTypeStyle: typeStyle('free'), paidTypeStyle: typeStyle('paid'), gradeDots: el ? [...el.querySelectorAll('.lg-grade')].map(d => ({ text: d.textContent.trim(), w: Math.round(d.getBoundingClientRect().width), h: Math.round(d.getBoundingClientRect().height) })) : [], gradeAria: (() => { const g = el ? el.querySelector('.map-legend-grades') : null; return g ? (g.getAttribute('aria-label') || '') : ''; })(), ringStyle: (() => { const r = el ? el.querySelector('.map-legend-ring') : null; if (!r) return null; const rs = getComputedStyle(r); return { borderTopWidth: rs.borderTopWidth, borderTopColor: rs.borderTopColor, boxShadow: rs.boxShadow, backgroundColor: rs.backgroundColor, backgroundImage: rs.backgroundImage }; })(), rows: el ? el.querySelectorAll('.map-legend-row').length : 0, text: text, left: r && Math.round(r.left), right: r && Math.round(r.right), top: r && Math.round(r.top), bottom: r && Math.round(r.bottom), vw: innerWidth, toolBottom: Math.round(tool.bottom), stageBottom: Math.round(stage.bottom), stageRight: Math.round(stage.right), dockRight: Math.round(dock.right), dockBottom: Math.round(dock.bottom) };
});
check('图例说明颜色、大小圆点、状态角标、单圈金环本月推荐、城市边界线与距家提示（6 行）', legendOpen.visible && legendOpen.rows === 6 && legendOpen.hasBoundary && !legendOpen.hasOldRegion && legendOpen.boundaryStyle === 'solid|2px|rgb(94, 116, 107)|2px' && legendOpen.hasFlag && legendOpen.hasRing && legendOpen.hasType && legendOpen.text.includes('颜色') && legendOpen.text.includes('年卡权益') && legendOpen.text.includes('补贴票') && legendOpen.text.includes('免费开放地点') && legendOpen.text.includes('付费参考地点') && legendOpen.text.includes('大小') && legendOpen.text.includes('状态') && legendOpen.text.includes('未打卡') && legendOpen.text.includes('已打卡') && legendOpen.text.includes('已用尽（变淡）') && legendOpen.text.includes('本月') && legendOpen.text.includes('单圈金环 = 本月推荐') && legendOpen.gradeAria.includes('图钉大小按等级递减：5A > 4A > 3A > 2A > A / 无') && legendOpen.gradeDots.length === 6 && legendOpen.gradeDots.every(d => d.text === '') && legendOpen.gradeDots[0].w > legendOpen.gradeDots[1].w && legendOpen.gradeDots[1].w > legendOpen.gradeDots[2].w && legendOpen.gradeDots[2].w > legendOpen.gradeDots[3].w && legendOpen.gradeDots[3].w > legendOpen.gradeDots[4].w && legendOpen.gradeDots[4].w === legendOpen.gradeDots[5].w && legendOpen.ringStyle && legendOpen.ringStyle.borderTopWidth === '2px' && legendOpen.ringStyle.borderTopColor === 'rgb(216, 163, 62)' && legendOpen.ringStyle.boxShadow === 'none' && (legendOpen.ringStyle.backgroundColor === 'rgba(0, 0, 0, 0)' || legendOpen.ringStyle.backgroundColor === 'transparent') && legendOpen.ringStyle.backgroundImage === 'none' && legendOpen.text.includes('城市') && legendOpen.text.includes('底图线条 = 城市边界（选城市时加深）') && legendOpen.text.includes('设置家后显示') && !legendOpen.text.includes('双环') && !legendOpen.text.includes('角标') && !legendOpen.text.includes('右上数字') && !legendOpen.text.includes('金色双环 + 本月角标') && !legendOpen.text.includes('朱砂金环') && !legendOpen.text.includes('「本」角标') && !legendOpen.text.includes('金色光环 +') && !legendOpen.text.includes('免费开放景点') && !legendOpen.text.includes('付费景点'), JSON.stringify({ style: legendOpen.boundaryStyle, gradeAria: legendOpen.gradeAria, gradeDots: legendOpen.gradeDots, ring: legendOpen.ringStyle, text: legendOpen.text.replace(/\n/g, ' | ').slice(0, 400) }));
check('图例类型示例年卡/补贴票/免费开放/付费参考以四种配色区分', legendOpen.cardTypeStyle && legendOpen.discountTypeStyle && legendOpen.freeTypeStyle && legendOpen.paidTypeStyle && new Set([legendOpen.cardTypeStyle, legendOpen.discountTypeStyle, legendOpen.freeTypeStyle, legendOpen.paidTypeStyle]).size === 4, JSON.stringify({ card: legendOpen.cardTypeStyle, discount: legendOpen.discountTypeStyle, free: legendOpen.freeTypeStyle, paid: legendOpen.paidTypeStyle }));
check('图例类型样例复用图钉类型类（map-pin--年卡/补贴/免费/付费）且填充样式与图钉圆面一致', legendOpen.typeSampleClasses.length === 4 && legendOpen.typeSampleClasses.some(c => c.indexOf('map-pin--card') !== -1) && legendOpen.typeSampleClasses.some(c => c.indexOf('map-pin--discount') !== -1) && legendOpen.typeSampleClasses.some(c => c.indexOf('map-pin--free') !== -1) && legendOpen.typeSampleClasses.some(c => c.indexOf('map-pin--paid') !== -1) && legendOpen.cardTypeStyle === pinTypeStyles.card && legendOpen.discountTypeStyle === pinTypeStyles.discount && legendOpen.freeTypeStyle === pinTypeStyles.free && legendOpen.paidTypeStyle === pinTypeStyles.paid, JSON.stringify({ classes: legendOpen.typeSampleClasses, legend: [legendOpen.cardTypeStyle, legendOpen.discountTypeStyle, legendOpen.freeTypeStyle, legendOpen.paidTypeStyle], pin: pinTypeStyles }));
const pinGeometry = await page.evaluate(() => {
  const catHtml = '<svg class="map-pin-cat map-pin-cat--mountain" aria-hidden="true" focusable="false"><use href="#i-cat-mountain"></use></svg>';
  function probe(sizeCls, kindCls, inner) {
    const pin = document.createElement('div');
    pin.className = 'map-pin ' + sizeCls + ' ' + kindCls;
    pin.style.cssText = 'position:fixed;left:-2000px;top:-2000px;visibility:hidden;';
    pin.innerHTML = '<span class="map-pin-body">' + catHtml + inner + '</span>';
    document.body.appendChild(pin);
    const pr = pin.getBoundingClientRect();
    const body = pin.querySelector('.map-pin-body');
    const br = body.getBoundingClientRect();
    const cat = pin.querySelector('.map-pin-cat');
    const cr = cat.getBoundingClientRect();
    const st = pin.querySelector('.map-pin-status');
    const sr = st ? st.getBoundingClientRect() : null;
    const overlap = (a, b) => !!a && !!b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
    const cx = (br.left + br.right) / 2, cy = (br.top + br.bottom) / 2, radius = br.width / 2;
    const contained = (r) => !!r && [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].every(([x, y]) => Math.hypot(x - cx, y - cy) <= radius + 0.5);
    const out = {
      pinW: Math.round(pr.width),
      hasGrade: !!pin.querySelector('.map-pin-grade'),
      hasFlag: !!pin.querySelector('.map-pin-season-flag'),
      statusText: st ? st.textContent : '',
      hasStatus: !!st,
      hasCat: !!cat,
      catCentered: Math.abs((cr.left + cr.right) / 2 - cx) <= 1 && Math.abs((cr.top + cr.bottom) / 2 - cy) <= 1,
      catContained: contained(cr),
      statusCorner: !sr ? true : ((sr.left + sr.right) / 2 > cx && (sr.top + sr.bottom) / 2 > cy),
      statusInPin: !sr ? true : (sr.top >= br.top && sr.left >= br.left && sr.bottom <= pr.bottom + 0.5 && sr.right <= br.right + 5),
      statusCatOverlap: overlap(sr, cr)
    };
    document.body.removeChild(pin);
    return out;
  }
  return {
    visited5a: probe('map-pin--grade-5a', 'map-pin--paid map-pin--visited', '<span class="map-pin-status">✓</span>'),
    exhausted5a: probe('map-pin--grade-5a', 'map-pin--paid map-pin--exhausted', '<span class="map-pin-status">×</span>'),
    visited4a: probe('map-pin--grade-4a', 'map-pin--card map-pin--visited', '<span class="map-pin-status">✓</span>'),
    visited3a: probe('map-pin--grade-3a', 'map-pin--card map-pin--visited', '<span class="map-pin-status">✓</span>'),
    exhausted3a: probe('map-pin--grade-3a', 'map-pin--card map-pin--exhausted', '<span class="map-pin-status">×</span>'),
    visited2a: probe('map-pin--grade-2a', 'map-pin--card map-pin--visited', '<span class="map-pin-status">✓</span>'),
    exhausted2a: probe('map-pin--grade-2a', 'map-pin--card map-pin--exhausted', '<span class="map-pin-status">×</span>'),
    visitedA: probe('map-pin--grade-a', 'map-pin--card map-pin--visited', '<span class="map-pin-status">✓</span>'),
    exhaustedA: probe('map-pin--grade-a', 'map-pin--card map-pin--exhausted', '<span class="map-pin-status">×</span>'),
    visitedSmall: probe('map-pin--grade-none', 'map-pin--free map-pin--visited', '<span class="map-pin-status">✓</span>'),
    exhaustedSmall: probe('map-pin--grade-none', 'map-pin--free map-pin--exhausted', '<span class="map-pin-status">×</span>'),
    season4aVisited: probe('map-pin--grade-4a', 'map-pin--card is-season map-pin--visited', '<span class="map-pin-status">✓</span>'),
    season5a: probe('map-pin--grade-5a', 'map-pin--card is-season', ''),
    season2a: probe('map-pin--grade-2a', 'map-pin--card is-season map-pin--visited', '<span class="map-pin-status">✓</span>'),
    seasonA: probe('map-pin--grade-a', 'map-pin--card is-season map-pin--exhausted', '<span class="map-pin-status">×</span>'),
    seasonSmall: probe('map-pin--grade-none', 'map-pin--card is-season', ''),
    seasonSmallVisited: probe('map-pin--grade-none', 'map-pin--card is-season map-pin--visited', '<span class="map-pin-status">✓</span>'),
    seasonSmallExhausted: probe('map-pin--grade-none', 'map-pin--card is-season map-pin--exhausted', '<span class="map-pin-status">×</span>')
  };
});
check('类别图标在圆面内居中且不越界，状态角标位于右下角且与类别图标互不重叠，且不再输出等级数字牌与本月纸签（5A/4A/3A/2A/A/24px 各状态含本月）', Object.values(pinGeometry).every(g => g.hasCat && g.catCentered && g.catContained && g.statusCorner && g.statusInPin && !g.statusCatOverlap && !g.hasGrade && !g.hasFlag) && pinGeometry.visited5a.pinW === 44 && pinGeometry.exhausted5a.pinW === 44 && pinGeometry.visited4a.pinW === 36 && pinGeometry.visited3a.pinW === 30 && pinGeometry.visited2a.pinW === 26 && pinGeometry.visitedA.pinW === 24 && pinGeometry.visitedSmall.pinW === 24 && pinGeometry.visited5a.statusText === '✓' && pinGeometry.visited5a.hasStatus && pinGeometry.exhausted5a.statusText === '×' && pinGeometry.exhaustedA.statusText === '×' && pinGeometry.exhaustedA.hasStatus && pinGeometry.visitedSmall.statusText === '✓' && pinGeometry.visitedSmall.hasStatus && pinGeometry.season5a.hasStatus === false && pinGeometry.season4aVisited.hasStatus && pinGeometry.season2a.hasStatus && pinGeometry.seasonA.hasStatus && pinGeometry.seasonSmall.hasStatus === false && pinGeometry.seasonSmallVisited.statusText === '✓' && pinGeometry.seasonSmallExhausted.statusText === '×', JSON.stringify(pinGeometry));
check('桌面图例在右下角按钮列上方展开，纯图标按钮 aria-label/title 变收起图例且不遮工具条', legendOpen.open && legendOpen.expanded === 'true' && legendOpen.toggleText === '' && legendOpen.toggleLabel === '收起图例' && legendOpen.toggleTitle === '收起图例' && legendOpen.toggleIcon === 1 && legendOpen.toggleSpanCount === 0 && legendOpen.left >= 0 && legendOpen.right <= legendOpen.vw && legendOpen.right >= legendOpen.vw - 48 && legendOpen.bottom <= legendOpen.toggleTop - 1 && legendOpen.bottom <= legendOpen.stageBottom && legendOpen.top >= legendOpen.toolBottom && legendOpen.dockRight >= legendOpen.stageRight - 20 && legendOpen.dockBottom >= legendOpen.stageBottom - 20, JSON.stringify({ l: legendOpen.left, r: legendOpen.right, b: legendOpen.bottom, tt: legendOpen.toggleTop, tb: legendOpen.toolBottom, vw: legendOpen.vw, dockR: legendOpen.dockRight, dockB: legendOpen.dockBottom }));
await page.locator('[data-action="map-legend-toggle"]').click(); await settle(120);
const legendReclosed = await page.evaluate(() => { const wrap = document.querySelector('#map-legend-wrap'); const lg = document.querySelector('#map-legend'); const btn = document.querySelector('[data-action="map-legend-toggle"]'); return { open: wrap.classList.contains('is-open'), expanded: btn.getAttribute('aria-expanded'), text: btn.innerText.trim(), label: btn.getAttribute('aria-label'), title: btn.getAttribute('title'), h: Math.round(lg.getBoundingClientRect().height), legendOpen: RoamApp.mapView.legendOpen }; });
check('桌面再次点按恢复折叠：图标按钮 aria-label/title 回到图例', !legendReclosed.open && legendReclosed.expanded === 'false' && legendReclosed.text === '' && legendReclosed.label === '图例' && legendReclosed.title === '图例' && legendReclosed.h === 0 && legendReclosed.legendOpen === false, JSON.stringify(legendReclosed));
await page.locator('[data-action="map-legend-toggle"]').click(); await settle(120);
await page.keyboard.press('Escape'); await settle(120);
const legendEscClosed = await page.evaluate(() => { const wrap = document.querySelector('#map-legend-wrap'); const lg = document.querySelector('#map-legend'); const btn = document.querySelector('[data-action="map-legend-toggle"]'); return { open: wrap.classList.contains('is-open'), expanded: btn.getAttribute('aria-expanded'), h: Math.round(lg.getBoundingClientRect().height), legendOpen: RoamApp.mapView.legendOpen }; });
const mapToolsInit = await page.evaluate(() => {
  const locate = document.querySelector('[data-action="map-locate"]');
  const home = document.querySelector('[data-action="map-home-menu"]');
  const toggle = document.querySelector('[data-action="map-legend-toggle"]');
  const dock = document.querySelector('#map-dock');
  const menu = document.querySelector('#map-home-menu');
  const stage = document.querySelector('#map-stage').getBoundingClientRect();
  const rect = (el) => { const r = el ? el.getBoundingClientRect() : null; return r ? { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) } : null; };
  const iconOnly = (el) => !!el && el.innerText.trim() === '' && el.querySelectorAll('svg').length === 1 && el.querySelectorAll('span').length === 0;
  return {
    locateInDock: !!locate && !!dock && dock.contains(locate) && iconOnly(locate) && locate.getAttribute('aria-label') === '我的位置' && locate.title === '我的位置',
    homeInDock: !!home && !!dock && dock.contains(home) && !home.disabled && iconOnly(home) && home.getAttribute('aria-label') === '设置家' && home.title === '设置家',
    legendInDock: !!toggle && !!dock && dock.contains(toggle) && iconOnly(toggle) && toggle.getAttribute('aria-label') === '图例' && toggle.title === '图例',
    noOldLabels: !document.querySelector('.map-home-btn-label, .map-legend-toggle-label'),
    menuHidden: !!menu && menu.hidden,
    oldToolbarPlace: !!document.querySelector('.map-toolbar [data-action="map-locate"], .map-toolbar [data-action="map-home-menu"]'),
    noPickbar: !document.querySelector('#map-pickbar'),
    noAttr: !document.querySelector('.map-attribution'),
    toggleR: rect(toggle), homeR: rect(home), locateR: rect(locate), stageBottom: Math.round(stage.bottom)
  };
});
check('右下角 dock 三个纯图标按钮（无文字、各 1 个 SVG、aria-label/title 完整），无旧文字标签，家菜单默认隐藏；Escape 可收起图例', mapToolsInit.locateInDock && mapToolsInit.homeInDock && mapToolsInit.legendInDock && mapToolsInit.noOldLabels && mapToolsInit.menuHidden && !mapToolsInit.oldToolbarPlace && mapToolsInit.noPickbar && mapToolsInit.noAttr && !legendEscClosed.open && legendEscClosed.expanded === 'false' && legendEscClosed.h === 0 && legendEscClosed.legendOpen === false, JSON.stringify({ init: mapToolsInit, esc: legendEscClosed }));
check('桌面右下角三按钮垂直排列、右对齐、图标按钮尺寸≥36', mapToolsInit.toggleR.top < mapToolsInit.homeR.top && mapToolsInit.homeR.top < mapToolsInit.locateR.top && Math.abs(mapToolsInit.toggleR.right - mapToolsInit.homeR.right) <= 2 && Math.abs(mapToolsInit.homeR.right - mapToolsInit.locateR.right) <= 2 && mapToolsInit.toggleR.w >= 36 && mapToolsInit.toggleR.h >= 36 && mapToolsInit.homeR.w >= 36 && mapToolsInit.homeR.h >= 36 && mapToolsInit.locateR.w >= 36 && mapToolsInit.locateR.h >= 36 && mapToolsInit.locateR.bottom <= mapToolsInit.stageBottom && mapToolsInit.toggleR.left >= 0, JSON.stringify({ t: mapToolsInit.toggleR, h: mapToolsInit.homeR, l: mapToolsInit.locateR, sb: mapToolsInit.stageBottom }));
check('地图页就绪后未请求真实高德（替身已就绪）', amapRequests.length === 0, amapRequests.length + ' 个');
const noOverflowMap = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
check('桌面地图页无横向溢出', noOverflowMap.sw <= noOverflowMap.cw + 1, JSON.stringify(noOverflowMap));

// 折叠筛选面板
const mapFilterClosed = await page.evaluate(() => {
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const panel = document.querySelector('#map-filter-panel');
  const label = btn ? btn.querySelector('.map-filter-toggle-label') : null;
  const tb = document.querySelector('.map-toolbar'); const tr = tb.getBoundingClientRect();
  const primary = document.querySelector('.map-primary-filters');
  const city = document.querySelector('#map-city').getBoundingClientRect(); const search = document.querySelector('#map-search').getBoundingClientRect();
  return {
    visible: !!btn && btn.getBoundingClientRect().height >= 28,
    expanded: btn ? btn.getAttribute('aria-expanded') : null,
    text: label ? label.textContent.trim() : '',
    panelHidden: !!panel && panel.hidden,
    panelH: panel ? Math.round(panel.getBoundingClientRect().height) : -1,
    selects: panel ? panel.querySelectorAll('select').length : 0,
    toolH: Math.round(tr.height), toolTop: Math.round(tr.top), toolBottom: Math.round(tr.bottom), toolSW: tb.scrollWidth, toolCW: tb.clientWidth,
    primaryVisible: !!primary && getComputedStyle(primary).display !== 'none' && primary.getBoundingClientRect().width > 0,
    cityVisible: city.width > 0 && city.height >= 30 && city.top >= tr.top && city.bottom <= tr.bottom,
    searchVisible: search.width > 0 && search.height >= 30 && search.top >= tr.top && search.bottom <= tr.bottom,
    sameRow: Math.abs(city.top - search.top) <= 2,
    cityHidden: city.width === 0, searchHidden: search.width === 0
  };
});
check('桌面地图筛选默认折叠：面板隐藏，但城市与搜索常驻题签单行内且含 6 个下拉', mapFilterClosed.visible && mapFilterClosed.expanded === 'false' && mapFilterClosed.text === '筛选' && mapFilterClosed.panelHidden && mapFilterClosed.panelH === 0 && mapFilterClosed.selects === 6 && mapFilterClosed.toolH <= 64 && mapFilterClosed.toolSW <= mapFilterClosed.toolCW + 1 && mapFilterClosed.primaryVisible && mapFilterClosed.cityVisible && mapFilterClosed.searchVisible && mapFilterClosed.sameRow && !mapFilterClosed.cityHidden && !mapFilterClosed.searchHidden, JSON.stringify(mapFilterClosed));
// 960–1119px 窄桌面：题签单行仍保留城市与尽量宽的搜索框（≥140px），无溢出
const mapNarrow = [];
for (const vw of [960, 1024, 1119]) {
  await page.setViewportSize({ width: vw, height: 900 }); await settle(140);
  const info = await page.evaluate(() => {
    const tb = document.querySelector('.map-toolbar');
    const rect = (sel) => { const el = document.querySelector(sel); if (!el) return { left: 0, right: 0, top: 0, bottom: 0, w: 0, h: 0 }; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      tool: rect('.map-toolbar'), toolSW: tb.scrollWidth, toolCW: tb.clientWidth,
      city: rect('#map-city'), search: rect('#map-search'), count: rect('.map-count'), toggle: rect('.map-filter-toggle')
    };
  });
  mapNarrow.push(Object.assign({ vw: vw }, info));
}
await page.setViewportSize({ width: 1440, height: 1000 }); await settle(160);
const mapNarrowOk = mapNarrow.every(m => m.sw <= m.cw + 1 && m.tool.h <= 64 && m.toolSW <= m.toolCW + 1 && m.city.w >= 110 && m.city.h >= 30 && m.search.w >= 140 && m.search.h >= 30 && Math.abs(m.city.top - m.search.top) <= 2 && m.city.right <= m.search.left + 1 && m.search.right <= m.count.left + 1 && m.count.right <= m.toggle.left + 1 && m.city.top >= m.tool.top && m.city.bottom <= m.tool.bottom && m.search.top >= m.tool.top && m.search.bottom <= m.tool.bottom && m.search.left >= m.tool.left && m.toggle.right <= m.tool.right + 1);
check('960/1024/1119px 桌面地图题签单行：城市与搜索常驻、搜索宽 ≥140px、不溢出且题签 ≤64px', mapNarrow.length === 3 && mapNarrowOk, JSON.stringify(mapNarrow));
await page.locator('[data-action="map-filter-toggle"]').click(); await settle(140);
const mapFilterOpen = await page.evaluate(() => {
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const panel = document.querySelector('#map-filter-panel');
  const tb = document.querySelector('.map-toolbar');
  const ids = ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable', 'map-filter-month'];
  const tr = tb.getBoundingClientRect();
  const rect = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const pr = panel.getBoundingClientRect();
  const primaryEl = document.querySelector('.map-primary-filters');
  const pbr = primaryEl ? primaryEl.getBoundingClientRect() : { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
  return {
    expanded: btn.getAttribute('aria-expanded'),
    text: btn.querySelector('.map-filter-toggle-label').textContent.trim(),
    panelHidden: panel.hidden,
    panelH: Math.round(pr.height), panelTop: Math.round(pr.top), panelLeft: Math.round(pr.left), panelRight: Math.round(pr.right), panelSW: panel.scrollWidth, panelCW: panel.clientWidth,
    cols: getComputedStyle(panel).gridTemplateColumns.split(' ').filter(Boolean).length,
    selectTops: ids.map((id) => Math.round(document.getElementById(id).getBoundingClientRect().top)),
    city: rect('map-city'), search: rect('map-search'),
    primary: { top: Math.round(pbr.top), bottom: Math.round(pbr.bottom), left: Math.round(pbr.left), right: Math.round(pbr.right), sw: primaryEl ? primaryEl.scrollWidth : 0, cw: primaryEl ? primaryEl.clientWidth : 0 },
    visibleSelects: ids.filter((id) => { const el = document.getElementById(id); const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length,
    options: ids.map((id) => [...document.getElementById(id).options].map((o) => o.value + ':' + o.textContent)),
    toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolBottom: Math.round(tr.bottom), toolTop: Math.round(tr.top), vw: innerWidth
  };
});
check('地图展开筛选面板显示 6 个统一条件且不溢出', mapFilterOpen.expanded === 'true' && mapFilterOpen.text === '收起筛选' && !mapFilterOpen.panelHidden && mapFilterOpen.panelH > 0 && mapFilterOpen.visibleSelects === 6 && JSON.stringify(mapFilterOpen.options[5]) === JSON.stringify(['all:全部月份', '1:1 月', '2:2 月', '3:3 月', '4:4 月', '5:5 月', '6:6 月', '7:7 月', '8:8 月', '9:9 月', '10:10 月', '11:11 月', '12:12 月']) && JSON.stringify(mapFilterOpen.options[4]) === JSON.stringify(['all:全部预约', 'sameDay:当日可约', 'advance:需提前预约']) && JSON.stringify(mapFilterOpen.options[3]) === JSON.stringify(['all:全部状态', 'unused:未使用', 'available:仍可用', 'exhausted:次数已用完', 'visited:已打卡']) && JSON.stringify(mapFilterOpen.options[2]) === JSON.stringify(['all:全部权益', 'free:免费权益', 'discount:补贴票（卡内补差）', 'freeOpen:免费开放地点', 'paid:付费参考地点']) && mapFilterOpen.toolLeft >= 0 && mapFilterOpen.toolRight <= mapFilterOpen.vw, JSON.stringify(mapFilterOpen));
check('桌面展开筛选面板：城市与搜索仍在题签首行可见，6 个筛选下拉在其下方呈 6 列且不溢出', mapFilterOpen.city.w >= 120 && mapFilterOpen.city.h >= 30 && mapFilterOpen.city.top < mapFilterOpen.panelTop && mapFilterOpen.search.w >= 200 && mapFilterOpen.search.h >= 30 && Math.abs(mapFilterOpen.search.top - mapFilterOpen.city.top) <= 2 && mapFilterOpen.search.left > mapFilterOpen.city.left && mapFilterOpen.cols === 6 && mapFilterOpen.selectTops.length === 6 && new Set(mapFilterOpen.selectTops).size === 1 && mapFilterOpen.panelTop >= mapFilterOpen.city.bottom && mapFilterOpen.panelTop >= mapFilterOpen.primary.bottom && mapFilterOpen.primary.left >= mapFilterOpen.toolLeft && mapFilterOpen.primary.right <= mapFilterOpen.toolRight && mapFilterOpen.primary.sw <= mapFilterOpen.primary.cw + 1 && mapFilterOpen.panelLeft >= mapFilterOpen.toolLeft && mapFilterOpen.panelRight <= mapFilterOpen.toolRight && mapFilterOpen.panelSW <= mapFilterOpen.panelCW + 1 && mapFilterOpen.search.right <= mapFilterOpen.toolRight, JSON.stringify({ city: mapFilterOpen.city, search: mapFilterOpen.search, primary: mapFilterOpen.primary, panelTop: mapFilterOpen.panelTop, cols: mapFilterOpen.cols, selectTops: mapFilterOpen.selectTops, tt: mapFilterOpen.toolTop, tb: mapFilterOpen.toolBottom }));
await page.selectOption('#map-filter-grade', '5A'); await settle(140);
check('地图等级筛选 5A → 11 项', (await page.locator('#map-count').textContent()) === '显示 11 / 213 处地点');
await page.selectOption('#map-filter-bookable', 'sameDay'); await settle(140);
check('地图 5A + 当日可约 → 1 项（金丝峡）', (await page.locator('#map-count').textContent()) === '显示 1 / 213 处地点' && (await page.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 1);
await page.selectOption('#map-filter-grade', '全部'); await page.selectOption('#map-filter-bookable', 'advance'); await page.selectOption('#map-filter-benefit', 'discount'); await settle(140);
check('地图补贴票 + 需提前预约 → 7 项', (await page.locator('#map-count').textContent()) === '显示 7 / 213 处地点');
const filterBadge = await page.evaluate(() => document.querySelector('[data-action="map-filter-toggle"] .map-filter-toggle-label').textContent.trim());
check('地图筛选启用数量显示在按钮上', filterBadge === '收起筛选 · 2', filterBadge);
await page.selectOption('#map-filter-benefit', 'all'); await page.selectOption('#map-filter-bookable', 'all'); await settle(140);
await page.locator('[data-action="map-filter-toggle"]').click(); await settle(140);
const filterReclosed = await page.evaluate(() => { const btn = document.querySelector('[data-action="map-filter-toggle"]'); const panel = document.querySelector('#map-filter-panel'); const city = document.querySelector('#map-city').getBoundingClientRect(); const search = document.querySelector('#map-search').getBoundingClientRect(); const tb = document.querySelector('.map-toolbar').getBoundingClientRect(); return { expanded: btn.getAttribute('aria-expanded'), text: btn.querySelector('.map-filter-toggle-label').textContent.trim(), panelHidden: panel.hidden, count: document.querySelector('#map-count').textContent, cityHidden: city.width === 0, searchHidden: search.width === 0, cityVisible: city.width > 0 && city.height > 0, searchVisible: search.width > 0 && search.height > 0, toolH: Math.round(tb.height) }; });
check('地图再次点按收起筛选面板并恢复 213 项，桌面城市/搜索仍常驻题签', filterReclosed.expanded === 'false' && filterReclosed.text === '筛选' && filterReclosed.panelHidden && filterReclosed.count === '显示 213 / 213 处地点' && filterReclosed.cityVisible && filterReclosed.searchVisible && !filterReclosed.cityHidden && !filterReclosed.searchHidden && filterReclosed.toolH <= 64, JSON.stringify(filterReclosed));
await page.locator('[data-action="map-filter-toggle"]').click(); await settle(140);

// 城市筛选（面板保持展开）
const fitsBeforeCity = await page.evaluate(() => window.__mapStub.fitViewCalls.length);
await page.selectOption('#map-city', '商洛'); await settle(140);
check('地图城市筛选 商洛 → 显示 20 / 213 处地点', (await page.locator('#map-count').textContent()) === '显示 20 / 213 处地点');
const sl = await page.evaluate(() => {
  const st = window.__mapStub;
  const polys = st.activePolygons.filter(p => p.visible);
  const cityOf = (p) => p.opts && p.opts.extData && p.opts.extData.city;
  const slPolys = polys.filter(p => cityOf(p) === '商洛');
  const otherPolys = polys.filter(p => cityOf(p) !== '商洛');
  return {
    active: st.activeCounts().benefitPins,
    fits: st.fitViewCalls.length,
    boundaryActive: slPolys.length > 0 && slPolys.every(p => p.strokeColor === '#1E2A24' && p.strokeWeight === 2 && p.strokeOpacity === 0.72),
    boundaryDim: otherPolys.length > 0 && otherPolys.every(p => p.strokeColor === '#5E746B' && p.strokeWeight === 1 && p.strokeOpacity === 0.16)
  };
});
check('商洛筛选后活跃权益点 20 个、重新 fitView 且高亮商洛边界 / 弱化其余边界', sl.active === 20 && sl.fits === fitsBeforeCity + 1 && sl.boundaryActive && sl.boundaryDim, JSON.stringify({ active: sl.active, fits: sl.fits, before: fitsBeforeCity, hi: sl.boundaryActive, dim: sl.boundaryDim }));
// 状态筛选
await page.selectOption('#map-filter-status', 'visited'); await settle(140);
const emptyMapText = await page.locator('#map-empty').innerText();
check('已打卡且无记录 → 0 项与空态', (await page.locator('#map-count').textContent()) === '显示 0 / 213 处地点' && (await page.locator('#map-empty').isVisible()) && emptyMapText.includes('没有符合条件的地点') && emptyMapText.includes('213 处地点'), emptyMapText.replace(/\n/g, ' | '));
const emptyCardInfo = await page.evaluate(() => {
  const wrap = document.querySelector('#map-empty'); const card = wrap.querySelector('.map-empty-card'); const seal = wrap.querySelector('.empty-seal');
  if (!card) return { card: false };
  const r = card.getBoundingClientRect(); const sr = seal ? seal.getBoundingClientRect() : null;
  return { card: true, sealText: seal ? seal.textContent.trim() : '', sealVisible: !!sr && sr.width > 0 && sr.height > 0, sw: card.scrollWidth, cw: card.clientWidth, left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, bg: getComputedStyle(card).backgroundColor };
});
check('筛选空态使用 .map-empty-card 纸色卡片 + 印章且不横向溢出', emptyCardInfo.card && emptyCardInfo.sealText === '寻' && emptyCardInfo.sealVisible && emptyCardInfo.sw <= emptyCardInfo.cw + 1 && emptyCardInfo.left >= 0 && emptyCardInfo.right <= emptyCardInfo.vw && emptyCardInfo.bg === 'rgb(251, 246, 234)', JSON.stringify(emptyCardInfo));
check('空态时无活跃权益点', (await page.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 0);
await page.locator('#map-empty [data-action="map-clear-filters"]').click(); await settle(140);
const cleared = await page.evaluate(() => ({
  count: document.querySelector('#map-count').textContent,
  city: document.querySelector('#map-city').value,
  query: document.querySelector('#map-search').value,
  panel: ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable', 'map-filter-month'].map((id) => document.getElementById(id).value),
  expanded: document.querySelector('[data-action="map-filter-toggle"]').getAttribute('aria-expanded'),
  label: document.querySelector('[data-action="map-filter-toggle"] .map-filter-toggle-label').textContent.trim(),
  active: window.__mapStub.activeCounts().benefitPins,
  boundaryDefault: window.__mapStub.activePolygons.filter(p => p.visible).length === 18 && window.__mapStub.activePolygons.filter(p => p.visible).every(p => p.strokeColor === '#5E746B' && p.strokeWeight === 1.2 && p.strokeOpacity === 0.38),
  focus: document.activeElement && document.activeElement.id
}));
check('清除筛选恢复 213 项、面板下拉复位、边界恢复默认并聚焦搜索框', cleared.count === '显示 213 / 213 处地点' && cleared.city === '全部' && cleared.query === '' && JSON.stringify(cleared.panel) === JSON.stringify(['全部', '全部', 'all', 'all', 'all', 'all']) && cleared.active === 213 && cleared.boundaryDefault && cleared.focus === 'map-search', JSON.stringify(cleared));
// 搜索 + 回车
await page.fill('#map-search', '翠华'); await settle(140);
check('地图搜索「翠华」→ 1 项', (await page.locator('#map-count').textContent()) === '显示 1 / 213 处地点');
await page.locator('#map-search').press('Enter'); await settle(140);
const card1 = await page.locator('#map-card').innerText();
check('回车选中第一条并打开翠华山预览卡', (await page.locator('#map-card').isVisible()) && (await page.locator('#map-card .map-card-title').textContent()) === '翠华山');
check('预览卡展示权益、剩余次数、使用规则、门票与最高可省', card1.includes('免费权益') && card1.includes('限 3 次') && card1.includes('还剩 3 次') && card1.includes('使用规则：法定节假日不可用') && card1.includes('门票参考价') && card1.includes('最高可省') && card1.includes('未打卡'), card1.replace(/\n/g, ' | '));
check('预览卡显示推荐游玩月份（非本月不加徽标）', card1.includes('推荐游玩：4–5、9–10 月') && !card1.includes('春秋两季') && (await page.locator('#map-card .map-card-season').count()) === 1 && (await page.locator('#map-card .map-card-season.is-season').count()) === 0 && (await page.locator('#map-card .map-card-season .season-flag').count()) === 0, (await page.locator('#map-card .map-card-season').innerText()));
check('未设置家时预览卡不显示距离行', (await page.locator('#map-card .map-card-distance').count()) === 0);
const navHref = await page.locator('#map-card a', { hasText: '用高德导航' }).getAttribute('href');
check('预览卡高德导航链接编码正确', String(navHref).startsWith('https://uri.amap.com/navigation?to=109.009545,33.967491,') && String(navHref).includes('coordinate=gaode'), String(navHref));
check('预览卡操作含「详情与打卡」「用高德导航」', (await page.locator('#map-card [data-action="open-attraction"]').count()) === 1 && (await page.locator('#map-card a', { hasText: '用高德导航' }).count()) === 1);
await page.fill('#map-search', '武当山'); await settle(140);
await page.locator('#map-search').press('Enter'); await settle(140);
const cardSubsidy = await page.locator('#map-card').innerText();
check('地图补贴票预览卡展示限次与使用规则', (await page.locator('#map-card .map-card-title').textContent()) === '武当山' && cardSubsidy.includes('补贴票 · 卡内 ¥120 · 限 1 次') && cardSubsidy.includes('使用规则：法定节假日不可用'), cardSubsidy.replace(/\n/g, ' | '));
const readMapCardHours = async () => page.evaluate(() => {
  const card = document.querySelector('#map-card');
  const row = card ? card.querySelector('.map-card-hours') : null;
  const season = card ? card.querySelector('.map-card-season') : null;
  const rule = card ? card.querySelector('.map-card-rule') : null;
  const titleEl = card ? card.querySelector('.map-card-title') : null;
  const selectedId = RoamApp.mapView.selectedId;
  const all = (window.CARD_DATA.attractions || []).concat(window.CARD_DATA.freeSpots || [], window.CARD_DATA.paidSpots || []);
  const a = all.filter(x => x.id === selectedId)[0] || null;
  function expectedHours(item) {
    if (!item || !item.openTime || !item.closeTime) return (item && typeof item.amapHours === 'string' && item.amapHours.trim()) ? item.amapHours : '以官方公告为准';
    if (item.openTime === '00:00' && item.closeTime === '24:00') return '全天开放';
    return item.openTime + '–' + item.closeTime;
  }
  const order = !!(season && row && rule && (season.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) && (row.compareDocumentPosition(rule) & Node.DOCUMENT_POSITION_FOLLOWING));
  return {
    title: titleEl ? titleEl.textContent : '',
    id: selectedId,
    count: card ? card.querySelectorAll('.map-card-hours').length : 0,
    rowText: row ? row.innerText : '',
    expected: a ? expectedHours(a) : '',
    expectedNote: a ? a.hoursNote : '',
    hasIcon: !!row && !!row.querySelector('svg use[href="#i-clock"]'),
    order: order,
    hasNullWord: /null|undefined/i.test(row ? row.textContent : ''),
    openTime: a ? a.openTime : undefined,
    closeTime: a ? a.closeTime : undefined,
    amapHours: a ? a.amapHours : undefined,
    cardOverflowY: card ? getComputedStyle(card).overflowY : '',
    cardMaxHeight: card ? getComputedStyle(card).maxHeight : ''
  };
});
const openMapCardById = async (id) => { await page.fill('#map-search', ''); await settle(140); const clicked = await page.evaluate((targetId) => window.__mapStub.clickMarker(targetId), id); await settle(160); return Object.assign({ clicked: clicked }, await readMapCardHours()); };
const cardHours5 = await openMapCardById(5);
check('年卡地点卡新增 .map-card-hours：时钟图标、动态开放时间（高德原文或兜底）+ hoursNote，位于季节/距离与规则之间且不渲染 null；预览卡限高内部滚动', cardHours5.clicked && cardHours5.id === 5 && cardHours5.openTime === null && cardHours5.closeTime === null && cardHours5.amapHours !== undefined && cardHours5.count === 1 && cardHours5.expected === expectedHoursText(cardHours5) && cardHours5.rowText.includes('开放时间：' + cardHours5.expected) && cardHours5.rowText.includes(cardHours5.expectedNote) && cardHours5.hasIcon && cardHours5.order && cardHours5.cardOverflowY === 'auto' && cardHours5.cardMaxHeight !== 'none' && !cardHours5.hasNullWord, JSON.stringify(cardHours5));
const cardHours201 = await openMapCardById(201);
check('免费开放地点卡展示具体开放时段与 hoursNote', cardHours201.clicked && cardHours201.id === 201 && cardHours201.count === 1 && cardHours201.amapHours === null && cardHours201.expected === expectedHoursText(cardHours201) && cardHours201.rowText.includes('开放时间：' + cardHours201.expected) && cardHours201.rowText.includes(cardHours201.expectedNote) && cardHours201.hasIcon && cardHours201.order && !cardHours201.hasNullWord, JSON.stringify(cardHours201));
const cardHours301 = await openMapCardById(301);
check('付费参考地点卡展示具体开放时段与 hoursNote', cardHours301.clicked && cardHours301.id === 301 && cardHours301.count === 1 && cardHours301.amapHours === null && cardHours301.expected === expectedHoursText(cardHours301) && cardHours301.rowText.includes('开放时间：' + cardHours301.expected) && cardHours301.rowText.includes(cardHours301.expectedNote) && cardHours301.hasIcon && cardHours301.order && !cardHours301.hasNullWord, JSON.stringify(cardHours301));
const nullHoursShow = await page.evaluate(() => {
  const all = (window.CARD_DATA.attractions || []).concat(window.CARD_DATA.freeSpots || [], window.CARD_DATA.paidSpots || []);
  const hasAmap = (a) => typeof a.amapHours === 'string' && a.amapHours.trim().length > 0;
  const official = [201, 301, 306, 318];
  const pick = all.filter(a => !hasAmap(a) && a.openTime === null && a.closeTime === null && a.category === '演艺演出')[0] || all.filter(a => !hasAmap(a) && a.openTime === null && a.closeTime === null && official.indexOf(a.id) === -1)[0] || all.filter(a => !hasAmap(a) && a.openTime === null && a.closeTime === null)[0] || null;
  return pick ? { id: pick.id, shortName: pick.shortName || pick.name, name: pick.name, hoursNote: pick.hoursNote, openTime: pick.openTime, closeTime: pick.closeTime, amapHours: pick.amapHours } : null;
});
const cardHoursNullShow = nullHoursShow ? await openMapCardById(nullHoursShow.id) : null;
check('无高德时段的双 null 地点卡显示「以官方公告为准」并保留 hoursNote，不出现 null 字样', !!nullHoursShow && cardHoursNullShow.clicked && cardHoursNullShow.id === nullHoursShow.id && cardHoursNullShow.openTime === null && cardHoursNullShow.closeTime === null && cardHoursNullShow.amapHours === null && cardHoursNullShow.count === 1 && cardHoursNullShow.expected === '以官方公告为准' && cardHoursNullShow.rowText.includes('开放时间：以官方公告为准') && cardHoursNullShow.rowText.includes(nullHoursShow.hoursNote) && cardHoursNullShow.hasIcon && cardHoursNullShow.order && !cardHoursNullShow.hasNullWord, JSON.stringify({ picked: nullHoursShow, card: cardHoursNullShow }));
// 无结果
await page.fill('#map-search', '不存在xyz'); await settle(140);
const noResultMapText = await page.locator('#map-empty').innerText();
check('地图搜索无结果显示空态与清除筛选', (await page.locator('#map-empty').isVisible()) && noResultMapText.includes('没有符合条件的地点') && noResultMapText.includes('213 处地点') && (await page.locator('#map-card').isHidden()), noResultMapText.replace(/\n/g, ' | '));
await page.locator('#map-empty [data-action="map-clear-filters"]').click(); await settle(140);
// 统一搜索：规则 / 简介与超过 20 字的多词
await page.fill('#map-search', '景交车 金顶 自理 道教名山 世界遗产 索道'); await settle(140);
check('地图搜索超过 20 字且命中简介 → 1 项', (await page.locator('#map-count').textContent()) === '显示 1 / 213 处地点' && (await page.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 1);
await page.fill('#map-search', '周一闭馆不可用'); await settle(140);
check('地图搜索命中使用规则 → 1 项', (await page.locator('#map-count').textContent()) === '显示 1 / 213 处地点');
await page.fill('#map-search', ''); await settle(140);
// 组合筛选（面板保持展开）
await page.selectOption('#map-city', '西安'); await settle(100);
await page.selectOption('#map-filter-status', 'unused'); await settle(100);
await page.fill('#map-search', '动物园'); await settle(140);
check('组合筛选 西安 + 未使用 + 动物园 → 1 项', (await page.locator('#map-count').textContent()) === '显示 1 / 213 处地点' && (await page.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 1);
await page.selectOption('#map-city', '全部'); await settle(100);
await page.selectOption('#map-filter-status', 'all'); await settle(100);
await page.fill('#map-search', ''); await settle(140);
check('清空组合条件后恢复 213 项', (await page.locator('#map-count').textContent()) === '显示 213 / 213 处地点');

// 标记点击 + 预览卡 + 原地同步
const fitsBeforeVisit = await page.evaluate(() => window.__mapStub.fitViewCalls.length);
const clicked = await page.evaluate(() => window.__mapStub.clickMarker(6)); await settle(140);
check('点击翠华山标记可打开预览卡', clicked === true && (await page.locator('#map-card').isVisible()) && (await page.locator('#map-card .map-card-title').textContent()) === '翠华山');
const zc1 = await page.evaluate(() => window.__mapStub.zoomCenterCalls.slice(-1)[0]);
check('点击标记将相机移到翠华山且缩放不低于 11', !!zc1 && zc1.zoom >= 11 && Math.abs(zc1.center[0] - 109.009545) < 1e-6 && Math.abs(zc1.center[1] - 33.967491) < 1e-6, JSON.stringify(zc1));
await page.locator('#map-card [data-action="open-attraction"]').click();
await page.waitForSelector('#sheet[open] #log-visit-form');
const MAP_XSS_NOTE = '<img src=x onerror="window.__mapXss=1"> 地图打卡';
await page.fill('#log-visit-note', MAP_XSS_NOTE); await settle();
await page.locator('#log-visit-form button[type="submit"]').click();
await page.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '还剩 2 次');
await settle(140);
const afterVisit = await page.evaluate(() => {
  const st = window.__mapStub;
  const pins = st.activeMarkers.filter(x => x.visible && x.extData && String(x.content).indexOf('map-pin') !== -1);
  const m = pins.filter(x => String(x.extData.attractionId) === '6')[0];
  const just = pins.filter(x => String(x.content).indexOf('is-just-visited') !== -1);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;';
  host.innerHTML = m ? String(m.content) : '';
  document.body.appendChild(host);
  const body = host.querySelector('.map-pin-body');
  const justAnim = body ? getComputedStyle(body).animationName : '';
  host.remove();
  return { maps: st.maps.length, destroyed: st.destroyed.length, fits: st.fitViewCalls.length, markerClassVisited: !!m && String(m.content).indexOf('map-pin--visited') !== -1, count: document.querySelector('#map-count').textContent, card: document.querySelector('#map-card').innerText, xss: window.__mapXss, stateVisits: RoamApp.state.visits.length, justCount: just.length, justId: just[0] ? String(just[0].extData.attractionId) : '', justAnim: justAnim };
});
check('记入园后地图实例不重建、不销毁、不重新 fitView', afterVisit.maps === 1 && afterVisit.destroyed === 0 && afterVisit.fits === fitsBeforeVisit, JSON.stringify({ maps: afterVisit.maps, destroyed: afterVisit.destroyed, fits: afterVisit.fits, before: fitsBeforeVisit }));
check('预览卡 XSS 备注未执行且以文本显示', afterVisit.xss === undefined && (await page.locator('.vh-note img').count()) === 0);
await page.keyboard.press('Escape');
await page.waitForSelector('#sheet', { state: 'hidden' });
await page.selectOption('#map-city', '西安'); await settle(180);
const afterFilter = await page.evaluate(() => ({
  justCount: window.__mapStub.activeMarkers.filter(x => x.visible && String(x.content).indexOf('is-just-visited') !== -1).length,
  justVisitedId: RoamApp.mapView.justVisitedId,
  count: document.querySelector('#map-count').textContent
}));
await page.selectOption('#map-city', '全部'); await settle(180);
const fitsAfterReRender = await page.evaluate(() => window.__mapStub.fitViewCalls.length);
await page.evaluate(() => window.__mapStub.clickMarker(6)); await settle(140);
check('记入园后图钉、预览卡与计数原地同步，仅该图钉带 is-just-visited 盖印动画（0.7s），普通重渲染后不残留', afterVisit.markerClassVisited && afterVisit.card.includes('已打卡') && afterVisit.card.includes('还剩 2 次') && afterVisit.count === '显示 213 / 213 处地点' && afterVisit.stateVisits === 1 && afterVisit.justCount === 1 && afterVisit.justId === '6' && afterVisit.justAnim === 'map-pin-stamp-visited' && afterFilter.justCount === 0 && afterFilter.justVisitedId === null && afterFilter.count === '显示 66 / 213 处地点', afterVisit.card.replace(/\n/g, ' | ').slice(0, 200) + ' | just=' + JSON.stringify({ n: afterVisit.justCount, id: afterVisit.justId, anim: afterVisit.justAnim }) + ' | filter=' + JSON.stringify(afterFilter).slice(0, 160));
// 删除记录，恢复未打卡；仍原地同步
await page.locator('#map-card [data-action="open-attraction"]').click();
await page.waitForSelector('#sheet[open] .visit-history [data-action="delete-visit"]');
await page.locator('.visit-history [data-action="delete-visit"]').click();
await page.waitForSelector('#confirm[open]');
await page.locator('#confirm [data-confirm-ok]').click();
await page.waitForFunction(() => RoamApp.state.visits.length === 0 && document.querySelector('#usage-heading')?.textContent === '还剩 3 次');
await settle(140);
const afterDel = await page.evaluate(() => {
  const st = window.__mapStub;
  const m = st.activeMarkers.filter(x => x.visible && x.extData && String(x.extData.attractionId) === '6' && String(x.content).indexOf('map-pin') !== -1)[0];
  const html = m ? String(m.content) : '';
  const cleared = !!m && html.indexOf('map-pin--visited') === -1 && html.indexOf('map-pin--exhausted') === -1 && html.indexOf('map-pin-status') === -1 && html.indexOf('map-pin-cat') !== -1 && html.indexOf('is-just-visited') === -1 && html.indexOf('map-pin--grade-4a') !== -1;
  const justResidual = st.activeMarkers.filter(x => x.visible && String(x.content).indexOf('is-just-visited') !== -1).length;
  return { maps: st.maps.length, fits: st.fitViewCalls.length, unvisited: cleared, justResidual: justResidual, card: document.querySelector('#map-card').innerText };
});
check('删除记录后图钉与卡片恢复未打卡、不残留盖印动画且地图不重建', afterDel.maps === 1 && afterDel.fits === fitsAfterReRender && afterDel.unvisited && afterDel.justResidual === 0 && afterDel.card.includes('未打卡') && afterDel.card.includes('还剩 3 次'), JSON.stringify({ maps: afterDel.maps, fits: afterDel.fits, fitsAfterReRender: fitsAfterReRender, unvisited: afterDel.unvisited, justResidual: afterDel.justResidual }));
await page.keyboard.press('Escape');
await page.waitForSelector('#sheet', { state: 'hidden' });
await page.keyboard.press('Escape'); await settle(100);
const cardEscClosed = await page.locator('#map-card').isHidden();
await page.evaluate(() => window.__mapStub.clickMarker(6)); await settle(140);
await page.locator('#map-card [data-action="map-close-card"]').click(); await settle(100);
check('Escape 与点击关闭按钮均可收起预览卡', cardEscClosed && await page.locator('#map-card').isHidden());
// 近似坐标标注
await page.fill('#map-search', '观光车'); await settle(120);
await page.evaluate(() => window.__mapStub.clickMarker(10)); await settle(120);
check('近似坐标景点预览卡提示「位置为近似参考」', (await page.locator('#map-card').innerText()).includes('位置为近似参考'));
await page.fill('#map-search', ''); await settle(120);
await page.locator('#map-card [data-action="map-close-card"]').click(); await settle(100);
await page.locator('[data-action="map-filter-toggle"]').click(); await settle(120);
const desktopPanelClosed = await page.evaluate(() => ({ open: RoamApp.mapView.filtersOpen, panelHidden: document.querySelector('#map-filter-panel').hidden, cityHidden: document.querySelector('#map-city').getBoundingClientRect().width === 0, searchHidden: document.querySelector('#map-search').getBoundingClientRect().width === 0, cityVisible: document.querySelector('#map-city').getBoundingClientRect().width > 0 && document.querySelector('#map-city').getBoundingClientRect().height > 0, searchVisible: document.querySelector('#map-search').getBoundingClientRect().width > 0 && document.querySelector('#map-search').getBoundingClientRect().height > 0, toolH: Math.round(document.querySelector('.map-toolbar').getBoundingClientRect().height) }));
check('桌面收起筛选后恢复单行：面板隐藏，城市与搜索仍常驻题签', desktopPanelClosed.open === false && desktopPanelClosed.panelHidden && desktopPanelClosed.cityVisible && desktopPanelClosed.searchVisible && !desktopPanelClosed.cityHidden && !desktopPanelClosed.searchHidden && desktopPanelClosed.toolH <= 64, JSON.stringify(desktopPanelClosed));
await page.keyboard.press('Escape'); await settle(100);
const filterEscClosed = await page.evaluate(() => ({ open: RoamApp.mapView.filtersOpen, hidden: document.querySelector('#map-filter-panel').hidden }));
await page.locator('[data-action="map-filter-toggle"]').click(); await settle(100);
check('Escape 可收起筛选面板；离开地图页前重新展开筛选面板', !filterEscClosed.open && filterEscClosed.hidden && (await page.evaluate(() => RoamApp.mapView.filtersOpen)) === true && (await page.locator('#map-filter-panel').isVisible()));

// —— 权益清单：筛选与搜索 ——
await page.locator('.spine-nav [data-nav="benefits"]').click();
await page.waitForFunction(() => { const m = document.querySelector('#main'); return location.hash === '#/benefits' && m && m.classList.contains('is-route-enter'); }, null, { timeout: 1200 });
const fadeOnEnter = await page.evaluate(() => { const m = document.querySelector('#main'); const cs = getComputedStyle(m); return { anim: cs.animationName, dur: cs.animationDuration, cls: m.classList.contains('is-route-enter') }; });
await page.waitForSelector('.ledger-row');
check('离开地图页销毁实例、清理覆盖物与边界并移除 is-map-route', await page.evaluate(() => window.__mapStub.destroyed.length === 1 && window.__mapStub.activeCounts().markers === 0 && window.__mapStub.activeCounts().polygons === 0 && !document.body.classList.contains('is-map-route')));
check('离开地图页后筛选面板开合状态重置为收起', (await page.evaluate(() => RoamApp.mapView.filtersOpen)) === false);
check('导航到权益清单并更新 hash；页面切换带 200ms 淡入过渡', (await page.evaluate(() => location.hash)) === '#/benefits' && fadeOnEnter.cls && fadeOnEnter.anim === 'route-fade-in' && fadeOnEnter.dur === '0.2s', JSON.stringify(fadeOnEnter));
check('权益清单全册 213 行（100 年卡 + 56 免费开放地点 + 57 付费参考地点）', (await page.locator('.ledger-row').count()) === 213);
const dSearch = await page.evaluate(() => {
  const s = document.querySelector('#benefit-search'); const svg = document.querySelector('.search-box > svg'); const kbd = document.querySelector('.search-box kbd');
  const cs = getComputedStyle(s); const sr = s.getBoundingClientRect(); const vr = svg.getBoundingClientRect(); const kr = kbd.getBoundingClientRect();
  const pl = parseFloat(cs.paddingLeft); const pr = parseFloat(cs.paddingRight);
  return { pl: pl, pr: pr, svgRight: Math.round(vr.right), textLeft: Math.round(sr.left + pl), kbdLeft: Math.round(kr.left), textRight: Math.round(sr.right - pr) };
});
check('桌面权益搜索框：放大镜与 / 提示不压文字，左右内边距充足', dSearch.pl >= 48 && dSearch.pr >= 64 && dSearch.svgRight <= dSearch.textLeft - 8 && dSearch.kbdLeft >= dSearch.textRight + 8, JSON.stringify(dSearch));
check('桌面筛选切换按钮隐藏且筛选面板可见', (await page.locator('#benefit-filter-toggle').isHidden()) && (await page.locator('#benefit-filter-panel').isVisible()));
const ledgerSurface = await page.evaluate(() => {
  const pageEl = document.querySelector('.page--ledger');
  const sheet = document.querySelector('.ledger-sheet');
  const kicker = document.querySelector('.page-kicker');
  const head = sheet ? sheet.querySelector('.page-head') : null;
  const filters = sheet ? sheet.querySelector('.filters') : null;
  const results = sheet ? sheet.querySelector('#benefit-results') : null;
  const scope = sheet ? sheet.querySelector('.scope-strip') : null;
  const fcs = filters ? getComputedStyle(filters) : null;
  const bar = sheet ? sheet.querySelector('.filter-bar') : null;
  const bcs = bar ? getComputedStyle(bar) : null;
  const wrap = sheet ? sheet.querySelector('.ledger-table-wrap') : null;
  const wcs = wrap ? getComputedStyle(wrap) : null;
  return {
    pageLedger: !!pageEl && !!sheet && pageEl.contains(sheet),
    hasHead: !!head, hasFilters: !!filters, hasResults: !!results, hasScope: !!scope,
    direct: !!filters && !!results && !!scope && filters.parentElement === sheet && results.parentElement === sheet && scope.parentElement === sheet,
    kicker: kicker ? kicker.textContent.trim() : '',
    filtersBorder: fcs ? [fcs.borderTopWidth, fcs.borderRightWidth, fcs.borderBottomWidth, fcs.borderLeftWidth].join('|') : '',
    filtersShadow: fcs ? fcs.boxShadow : '',
    filtersBg: fcs ? fcs.backgroundColor : '',
    filtersPos: fcs ? fcs.position : '',
    filtersTop: fcs ? fcs.top : '',
    filtersPseudoBg: filters ? getComputedStyle(filters, '::before').backgroundImage : '',
    barBorder: bcs ? [bcs.borderTopWidth, bcs.borderRightWidth, bcs.borderLeftWidth].join('|') : '',
    barShadow: bcs ? bcs.boxShadow : '',
    barRadius: bcs ? parseFloat(bcs.borderTopLeftRadius) : 99,
    wrapBorder: wcs ? [wcs.borderTopWidth, wcs.borderRightWidth, wcs.borderBottomWidth].join('|') : '',
    wrapShadow: wcs ? wcs.boxShadow : '',
    wrapRadius: wcs ? parseFloat(wcs.borderTopLeftRadius) : 99
  };
});
check('权益页为连续台账纸面：ledger-sheet 包含页头、筛选、结果与口径页脚，册号为第 03 册 · 权益台账', ledgerSurface.pageLedger && ledgerSurface.hasHead && ledgerSurface.hasFilters && ledgerSurface.hasResults && ledgerSurface.hasScope && ledgerSurface.direct && ledgerSurface.kicker === '第 03 册 · 权益台账', JSON.stringify(ledgerSurface));
const benefitsHead = await page.evaluate(() => {
  const head = document.querySelector('.ledger-sheet .page-head');
  const kicker = head ? head.querySelector('.page-kicker') : null;
  const title = head ? head.querySelector('.page-title') : null;
  const lead = head ? head.querySelector('.page-lead') : null;
  const action = head ? head.querySelector('.page-head-aside .btn') : null;
  const ks = kicker ? getComputedStyle(kicker) : null;
  return {
    kickerStyle: { fontSize: ks ? ks.fontSize : '', letterSpacing: ks ? ks.letterSpacing : '' },
    title: title ? title.textContent.trim() : '',
    lead: lead ? lead.innerText.trim() : '',
    action: action ? { text: action.innerText.trim(), h: Math.round(action.getBoundingClientRect().height) } : null
  };
});
check('权益页页头保留标题/导语/主动作，册号字体字距与首页 hero-kicker 统一', benefitsHead.title.includes('权益清单') && benefitsHead.lead.length > 10 && !!benefitsHead.action && benefitsHead.action.h >= 44 && benefitsHead.kickerStyle.fontSize === homeGrammar.kickerStyle.fontSize && benefitsHead.kickerStyle.letterSpacing === homeGrammar.kickerStyle.letterSpacing, JSON.stringify(benefitsHead));
check('权益筛选条与结果区不再套卡片外框（无卡片边框/阴影/圆角），搜索与筛选工具栏 sticky 固定', ledgerSurface.filtersBorder === '0px|0px|0px|0px' && ledgerSurface.filtersShadow === 'none' && ledgerSurface.filtersBg === 'rgba(0, 0, 0, 0)' && ledgerSurface.filtersPos === 'sticky' && ledgerSurface.filtersTop === '0px' && ledgerSurface.filtersPseudoBg.includes('linear-gradient') && ledgerSurface.barBorder === '0px|0px|0px' && ledgerSurface.barShadow === 'none' && ledgerSurface.barRadius <= 2 && ledgerSurface.wrapBorder === '0px|0px|0px' && ledgerSurface.wrapShadow === 'none' && ledgerSurface.wrapRadius <= 2, JSON.stringify(ledgerSurface));
const ledgerClasses = await page.evaluate(() => {
  const row = document.querySelector('.ledger-row[data-id="1"]');
  const th = row ? row.querySelector('th.lt-id.lt-name') : null;
  const tds = row ? [...row.querySelectorAll('td')] : [];
  return {
    cells: row ? row.children.length : 0,
    tds: tds.length,
    thTag: th ? th.tagName : '',
    thScope: th ? th.getAttribute('scope') : '',
    thTokens: th ? th.className.split(/\s+/).filter(Boolean) : [],
    labels: tds.map(td => td.getAttribute('data-label')),
    tdFirstTokens: tds.map(td => td.className.split(/\s+/).filter(Boolean)[0] || ''),
    noText: th ? (th.querySelector('.lt-no')?.textContent.trim() || '') : '',
    nameText: th ? (th.querySelector('.ledger-name-btn')?.textContent.trim() || '') : '',
    tagText: th ? (th.querySelector('.pay-tag')?.textContent.trim() || '') : '',
    tagCls: th ? (th.querySelector('.pay-tag')?.className || '') : '',
    forbidden: row ? row.querySelectorAll('.lt-type, .lt-place, .lt-grade-cat, .lt-bookable, .lt-rule-note').length : -1
  };
});
check('明细表 5 项信息 + 详情箭头：合并名称首列含编号/名称按钮/类型标签，5 个 td 类名与 data-label 正确，旧列不存在', ledgerClasses.cells === 6 && ledgerClasses.tds === 5 && ledgerClasses.thTag === 'TH' && ledgerClasses.thScope === 'row' && ledgerClasses.thTokens.includes('lt-id') && ledgerClasses.thTokens.includes('lt-name') && JSON.stringify(ledgerClasses.labels) === JSON.stringify(['权益 / 价格', '进度', '适宜月份', '距离', '详情']) && JSON.stringify(ledgerClasses.tdFirstTokens) === JSON.stringify(['lt-price', 'lt-times', 'lt-months', 'lt-distance', 'lt-detail']) && ledgerClasses.noText === '1' && ledgerClasses.nameText === '武当山风景区（新）' && ledgerClasses.tagText === '补贴票' && ledgerClasses.tagCls.includes('pay-tag--discount') && ledgerClasses.forbidden === 0, JSON.stringify(ledgerClasses));
const toolbarTier = await page.evaluate(() => {
  const bar = document.querySelector('.filter-bar');
  return { summaryMain: bar.querySelector('.filter-summary-main')?.innerText || '', summarySub: bar.querySelector('.filter-summary-sub')?.innerText || '' };
});
check('结果工具条摘要分主/次两层：年卡 + 免费地点/付费地点计数与待用免费价值/已记录次数保持', toolbarTier.summaryMain.includes('筛出 213 项') && toolbarTier.summaryMain.includes('年卡 100') && toolbarTier.summaryMain.includes('免费地点 56 · 付费地点 57') && !toolbarTier.summaryMain.includes('景点') && toolbarTier.summarySub.includes('待用免费价值') && toolbarTier.summarySub.includes('待用免费价值 ¥10,104.1') && !toolbarTier.summarySub.includes('¥10104.1') && toolbarTier.summarySub.includes('年卡已记录 0 次'), JSON.stringify(toolbarTier));
const liveAudit = await page.evaluate(() => ({
  resultsLive: document.querySelector('#benefit-results').getAttribute('aria-live'),
  announcerRole: document.querySelector('#benefit-announcer')?.getAttribute('role') || '',
  announcerLive: document.querySelector('#benefit-announcer')?.getAttribute('aria-live') || '',
  announcerText: document.querySelector('#benefit-announcer')?.textContent || ''
}));
check('权益结果区不再整表 aria-live，改由紧凑状态区播报结果数', liveAudit.resultsLive === null && liveAudit.announcerRole === 'status' && liveAudit.announcerLive === 'polite' && liveAudit.announcerText === '筛出 213 项', JSON.stringify(liveAudit));
const contrastAudit = await page.evaluate(() => {
  function parseColor(s) {
    if (s.startsWith('#')) { let h = s.slice(1); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
    const m = s.match(/rgba?\(([^)]+)\)/); const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2]];
  }
  function lum(c) { return c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); }
  function ratio(a, b) { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
  const root = getComputedStyle(document.documentElement);
  const faint = parseColor(root.getPropertyValue('--ink-faint').trim());
  const paper = parseColor(root.getPropertyValue('--paper').trim());
  const input = document.querySelector('#benefit-search');
  const ph = parseColor(getComputedStyle(input, '::placeholder').color);
  const inputBg = parseColor(getComputedStyle(input).backgroundColor);
  return { faint: +ratio(faint, paper).toFixed(2), placeholder: +ratio(ph, inputBg).toFixed(2) };
});
check('浅色正文次要文字与输入占位符对比度 ≥ 4.5', contrastAudit.faint >= 4.5 && contrastAudit.placeholder >= 4.5, JSON.stringify(contrastAudit));
check('清单行不再展示规则/提示（仅保留在详情），名称首列保留编号/名称/类型标签', !(await page.locator('.ledger-row').first().innerText()).includes('法定节假日不可用') && (await page.locator('.ledger-row[data-id="1"] th.lt-id.lt-name .ledger-name-btn').innerText()).includes('武当山'));
const countRows = async () => page.locator('.ledger-row').count();
const headSpans = await page.evaluate(() => [...document.querySelectorAll('.ledger-table thead th')].map(s => s.textContent.trim()));
const expectedLedgerHead = ['名称', '权益 / 价格', '进度', '适宜月份', '距离', '详情'];
const expectedLedgerLabels = expectedLedgerHead.slice(1);
check('权益明细表 6 列表头：名称（含编号与类型标签）+ 5 项信息与详情', JSON.stringify(headSpans) === JSON.stringify(expectedLedgerHead), JSON.stringify(headSpans));
const ledgerLayout = await page.evaluate(() => {
  const wrap = document.querySelector('.ledger-table-wrap');
  const table = document.querySelector('.ledger-table');
  const row = document.querySelector('.ledger-row[data-id="1"]');
  const first = row ? row.querySelector('th.lt-id.lt-name') : null;
  const tds = row ? [...row.querySelectorAll('td')] : [];
  const labels = tds.map(td => td.getAttribute('data-label'));
  const cell = (label) => { const td = row ? row.querySelector('td[data-label="' + label + '"]') : null; return td ? td.textContent.trim() : ''; };
  const headTh = document.querySelector('.ledger-table thead th:not(.lt-id)');
  const headId = document.querySelector('.ledger-table thead th.lt-id');
  const bodyId = row ? row.querySelector('th.lt-id') : null;
  const hcs = headTh ? getComputedStyle(headTh) : null;
  const hics = headId ? getComputedStyle(headId) : null;
  const bcs = bodyId ? getComputedStyle(bodyId) : null;
  const wcs = wrap ? getComputedStyle(wrap) : null;
  let headOffsetBefore = null, headOffsetAfter = null, rowTopBefore = null, rowTopAfter = null, scrollMoved = false;
  if (wrap && headTh && row) {
    const wr = wrap.getBoundingClientRect();
    headOffsetBefore = headTh.getBoundingClientRect().top - wr.top;
    rowTopBefore = row.getBoundingClientRect().top;
    wrap.scrollTop = 180;
    scrollMoved = wrap.scrollTop > 0;
    headOffsetAfter = headTh.getBoundingClientRect().top - wrap.getBoundingClientRect().top;
    rowTopAfter = row.getBoundingClientRect().top;
    wrap.scrollTop = 0;
  }
  return {
    hasTable: !!table, wrapOverflow: wcs ? wcs.overflowX : '', wrapOverflowY: wcs ? wcs.overflowY : '', wrapMaxHeight: wcs ? parseFloat(wcs.maxHeight) || 0 : 0,
    headPosition: hcs ? hcs.position : '', headTop: hcs ? hcs.top : '', headBg: hcs ? hcs.backgroundColor : '', headZ: hcs ? parseInt(hcs.zIndex, 10) || 0 : 0,
    bodyIdZ: bcs ? parseInt(bcs.zIndex, 10) || 0 : 0,
    headIdPosition: hics ? hics.position : '', headIdLeft: hics ? hics.left : '', headIdZ: hics ? parseInt(hics.zIndex, 10) || 0 : 0,
    scrollMoved, headOffsetBefore, headOffsetAfter, rowTopBefore, rowTopAfter,
    oldHead: document.querySelectorAll('.ledger-head').length, oldLedger: document.querySelectorAll('.ledger').length,
    firstId: first ? (first.querySelector('.lt-no')?.textContent.trim() || '') : '', labels,
    sticky: first ? getComputedStyle(first).position : '', stickyLeft: first ? getComputedStyle(first).left : '',
    firstText: first ? first.innerText.replace(/\s+/g, ' ').trim() : '',
    name: first ? (first.querySelector('.ledger-name-btn')?.textContent.trim() || '') : '',
    type: first ? (first.querySelector('.pay-tag')?.textContent.trim() || '') : '',
    typeCls: first ? (first.querySelector('.pay-tag')?.className || '') : '',
    price: cell('权益 / 价格'), times: cell('进度'), months: cell('适宜月份'), dist: cell('距离'),
    detailBtn: row ? !!row.querySelector('td.lt-detail .ledger-detail-btn[aria-label="查看详情：武当山风景区（新）"]') : false,
    forbiddenCells: row ? row.querySelectorAll('.lt-type, .lt-place, .lt-grade-cat, .lt-bookable, .lt-rule-note').length : -1,
    noGroupedMeta: row ? row.querySelectorAll('.lr-main, .lr-extra, .lr-season-col').length : -1,
    docSW: document.documentElement.scrollWidth, docCW: document.documentElement.clientWidth
  };
});
check('明细表替换旧卡片：语义表格 6 列、名称首列固定、桌面表头冻结且背景不透明、5 个 data-label 正确、旧列已移除', ledgerLayout.hasTable && ledgerLayout.oldHead === 0 && ledgerLayout.oldLedger === 0 && ledgerLayout.firstId === '1' && ledgerLayout.sticky === 'sticky' && ledgerLayout.stickyLeft === '0px' && JSON.stringify(ledgerLayout.labels) === JSON.stringify(expectedLedgerLabels) && ledgerLayout.noGroupedMeta === 0 && ledgerLayout.forbiddenCells === 0 && ledgerLayout.detailBtn && (ledgerLayout.wrapOverflow === 'auto' || ledgerLayout.wrapOverflow === 'scroll') && ledgerLayout.wrapOverflowY === 'auto' && ledgerLayout.wrapMaxHeight > 0 && ledgerLayout.wrapMaxHeight <= 800 && ledgerLayout.headPosition === 'sticky' && ledgerLayout.headTop === '0px' && !!ledgerLayout.headBg && ledgerLayout.headBg !== 'rgba(0, 0, 0, 0)' && ledgerLayout.headBg !== 'transparent' && ledgerLayout.headZ > ledgerLayout.bodyIdZ && ledgerLayout.headIdPosition === 'sticky' && ledgerLayout.headIdLeft === '0px' && ledgerLayout.headIdZ > ledgerLayout.headZ && ledgerLayout.scrollMoved && ledgerLayout.headOffsetAfter !== null && Math.abs(ledgerLayout.headOffsetAfter) <= 1 && Math.abs(ledgerLayout.headOffsetAfter - ledgerLayout.headOffsetBefore) <= 1 && ledgerLayout.rowTopAfter < ledgerLayout.rowTopBefore - 100 && ledgerLayout.docSW <= ledgerLayout.docCW + 1, JSON.stringify({ first: ledgerLayout.firstId, labels: ledgerLayout.labels, sticky: ledgerLayout.sticky, wrapOverflow: ledgerLayout.wrapOverflow, wrapOverflowY: ledgerLayout.wrapOverflowY, wrapMaxHeight: ledgerLayout.wrapMaxHeight, headPosition: ledgerLayout.headPosition, headTop: ledgerLayout.headTop, headBg: ledgerLayout.headBg, headZ: ledgerLayout.headZ, bodyIdZ: ledgerLayout.bodyIdZ, headIdPosition: ledgerLayout.headIdPosition, headIdLeft: ledgerLayout.headIdLeft, headIdZ: ledgerLayout.headIdZ, scrollMoved: ledgerLayout.scrollMoved, headOffsetBefore: ledgerLayout.headOffsetBefore, headOffsetAfter: ledgerLayout.headOffsetAfter, rowTopBefore: ledgerLayout.rowTopBefore, rowTopAfter: ledgerLayout.rowTopAfter, forbidden: ledgerLayout.forbiddenCells }));
check('明细表首行展示武当山（编号/名称/补贴票/权益价格/进度/适宜月份/距离/详情箭头），不出现旧列内容', ledgerLayout.firstText.includes('武当山风景区（新）') && ledgerLayout.firstText.includes('补贴票') && ledgerLayout.name === '武当山风景区（新）' && ledgerLayout.type === '补贴票' && ledgerLayout.typeCls.includes('pay-tag--discount') && ledgerLayout.price === '¥240 → ¥120 · 省 ¥120' && ledgerLayout.times === '限 1 次 · 未使用' && ledgerLayout.months === '4–5、9–10 月' && ledgerLayout.dist === '未设家' && ledgerLayout.detailBtn && !JSON.stringify(ledgerLayout).includes('undefined') && !JSON.stringify(ledgerLayout).includes('NaN'), JSON.stringify(ledgerLayout));
const benefitWording = await page.evaluate(() => {
  const sheet = document.querySelector('.ledger-sheet');
  const input = document.querySelector('#benefit-search');
  return {
    text: sheet ? sheet.innerText : '',
    placeholder: input ? input.getAttribute('placeholder') || '' : '',
    summaryMain: document.querySelector('.filter-summary-main')?.innerText || '',
    summarySub: document.querySelector('.filter-summary-sub')?.innerText || '',
    lead: document.querySelector('.page-lead')?.innerText || '',
    scope: document.querySelector('.scope-strip')?.innerText || ''
  };
});
check('权益页称谓统一为「免费开放地点 / 付费参考地点」，无旧称谓；摘要两层与导语/口径同步', !benefitWording.text.includes('免费开放景点') && !benefitWording.text.includes('付费景点') && !benefitWording.text.includes('付费参考景点') && benefitWording.text.includes('免费开放地点') && benefitWording.text.includes('付费参考地点') && !benefitWording.placeholder.includes('景点') && benefitWording.placeholder.includes('地点') && benefitWording.summaryMain.includes('免费地点 56 · 付费地点 57') && benefitWording.summarySub.includes('待用免费价值') && benefitWording.summarySub.includes('年卡已记录 0 次') && benefitWording.lead.includes('免费开放地点') && benefitWording.lead.includes('付费参考地点') && benefitWording.scope.includes('免费开放地点') && benefitWording.scope.includes('付费参考地点'), JSON.stringify(benefitWording));
const rowKeyboard = await page.evaluate(() => {
  const row = document.querySelector('.ledger-row[data-id="1"]');
  const btn = row ? row.querySelector('.ledger-name-btn') : null;
  return { rowTab: row ? row.getAttribute('tabindex') : 'missing', rowTabIndex: row ? row.tabIndex : -99, btnTag: btn ? btn.tagName : '', btnTab: btn ? btn.tabIndex : -99 };
});
check('明细表行可键盘聚焦且名称按钮可聚焦', rowKeyboard.rowTab === '0' && rowKeyboard.btnTag === 'BUTTON' && rowKeyboard.btnTab >= 0, JSON.stringify(rowKeyboard));
await page.locator('.ledger-row[data-id="1"]').focus();
await page.keyboard.press('Enter');
await page.waitForSelector('#sheet[open] #log-visit-form');
check('键盘 Enter 在明细行上打开景点详情', (await page.locator('#sheet-title').textContent()) === '武当山风景区（新）', await page.locator('#sheet-title').textContent());
await page.keyboard.press('Escape');
await page.waitForSelector('#sheet', { state: 'hidden' });
await page.locator('.ledger-row[data-id="1"]').focus();
await page.keyboard.press(' ');
await page.waitForSelector('#sheet[open] #log-visit-form');
check('键盘空格在明细行上打开景点详情', (await page.locator('#sheet-title').textContent()) === '武当山风景区（新）', await page.locator('#sheet-title').textContent());
await page.keyboard.press('Escape');
await page.waitForSelector('#sheet', { state: 'hidden' });
await page.locator('.ledger-row[data-id="1"] .ledger-name-btn').focus();
await page.keyboard.press('Enter');
await page.waitForSelector('#sheet[open] #log-visit-form');
check('键盘 Enter 在名称按钮上打开景点详情', (await page.locator('#sheet-title').textContent()) === '武当山风景区（新）', await page.locator('#sheet-title').textContent());
await page.keyboard.press('Escape');
await page.waitForSelector('#sheet', { state: 'hidden' });
await page.locator('.ledger-row[data-id="1"] .ledger-detail-btn').click();
await page.waitForSelector('#sheet[open] #log-visit-form');
check('详情箭头按钮打开景点详情', (await page.locator('#sheet-title').textContent()) === '武当山风景区（新）', await page.locator('#sheet-title').textContent());
await page.keyboard.press('Escape');
await page.waitForSelector('#sheet', { state: 'hidden' });
const distCheck = await page.evaluate(() => {
  RoamApp.state.home = { lng: 108.94, lat: 34.26 }; RoamApp.refresh();
  const textOf = (id) => { const row = document.querySelector('.ledger-row[data-id="' + id + '"]'); const td = row ? row.querySelector('td[data-label="距离"]') : null; return td ? td.textContent.trim() : ''; };
  const text6 = textOf(6);
  const exp6 = RoamCore.formatDistance(RoamCore.distanceKm(RoamApp.state.home, window.ROAM_COORDS['6']), false);
  const savedCoord = window.ROAM_COORDS['201']; delete window.ROAM_COORDS['201']; RoamApp.refresh();
  const text201 = textOf(201);
  if (savedCoord) window.ROAM_COORDS['201'] = savedCoord;
  RoamApp.state.home = null; RoamApp.refresh();
  const back = textOf(1);
  return { text6: text6, exp6: exp6, text201: text201, back: back };
});
check('距离列：设家后显示距家直线距离，缺坐标显示 —，清家后恢复未设家', /^\d+(\.\d+)? ?(km|m)$/.test(distCheck.text6) && distCheck.text6 === distCheck.exp6 && distCheck.text201 === '—' && distCheck.back === '未设家', JSON.stringify(distCheck));
const freeRowInfo = await page.evaluate(() => {
  const row = document.querySelector('.ledger-row[data-id="201"]');
  const cell = (label) => { const td = row ? row.querySelector('td[data-label="' + label + '"]') : null; return td ? td.textContent.trim() : ''; };
  const th = row ? row.querySelector('th.lt-id.lt-name') : null;
  return { kind: row ? row.getAttribute('data-kind') : '', id: th ? (th.querySelector('.lt-no')?.textContent.trim() || '') : '', name: th ? (th.querySelector('.ledger-name-btn')?.textContent.trim() || '') : '', type: th ? (th.querySelector('.pay-tag')?.textContent.trim() || '') : '', price: cell('权益 / 价格'), times: cell('进度'), months: cell('适宜月份'), dist: cell('距离'), text: row ? row.innerText : '', dots: row ? row.querySelectorAll('.quota-dots').length : -1, forbidden: row ? row.querySelectorAll('.lt-type, .lt-place, .lt-grade-cat, .lt-bookable, .lt-rule-note').length : -1, cls: row ? row.className : '' };
});
check('免费开放地点行：类型标签「免费开放地点」、免费/不限未到访/月份/距离，无次数圆点且不展示开放提示旧列', freeRowInfo.kind === 'free' && freeRowInfo.id === '201' && freeRowInfo.name === '陕西历史博物馆' && freeRowInfo.type === '免费开放地点' && freeRowInfo.price === '免费' && freeRowInfo.times === '不限 · 未到访' && freeRowInfo.months === '全年本月' && freeRowInfo.dist === '未设家' && freeRowInfo.dots === 0 && freeRowInfo.forbidden === 0 && !freeRowInfo.text.includes('周一闭馆') && freeRowInfo.cls.includes('is-free-open'), JSON.stringify(freeRowInfo));
const paidRowInfo = await page.evaluate(() => {
  const row = document.querySelector('.ledger-row[data-id="301"]');
  const cell = (label) => { const td = row ? row.querySelector('td[data-label="' + label + '"]') : null; return td ? td.textContent.trim() : ''; };
  const th = row ? row.querySelector('th.lt-id.lt-name') : null;
  return { kind: row ? row.getAttribute('data-kind') : '', id: th ? (th.querySelector('.lt-no')?.textContent.trim() || '') : '', name: th ? (th.querySelector('.ledger-name-btn')?.textContent.trim() || '') : '', type: th ? (th.querySelector('.pay-tag')?.textContent.trim() || '') : '', price: cell('权益 / 价格'), times: cell('进度'), months: cell('适宜月份'), dist: cell('距离'), text: row ? row.innerText : '', dots: row ? row.querySelectorAll('.quota-dots').length : -1, forbidden: row ? row.querySelectorAll('.lt-type, .lt-place, .lt-grade-cat, .lt-bookable, .lt-rule-note').length : -1, cls: row ? row.className : '' };
});
check('付费参考地点行：类型标签「付费参考地点」、参考价/不限未到访/月份/距离，无次数圆点且不展示参考提示旧列', paidRowInfo.kind === 'paid' && paidRowInfo.id === '301' && paidRowInfo.name === '秦始皇帝陵博物院（兵马俑）' && paidRowInfo.type === '付费参考地点' && paidRowInfo.price === '参考 ¥120' && paidRowInfo.times === '不限 · 未到访' && paidRowInfo.months === '全年本月' && paidRowInfo.dist === '未设家' && paidRowInfo.dots === 0 && paidRowInfo.forbidden === 0 && paidRowInfo.cls.includes('is-paid-open'), JSON.stringify(paidRowInfo));
const discountRowInfo = await page.evaluate(() => {
  const row = document.querySelector('.ledger-row[data-id="2"]');
  const cell = (label) => { const td = row ? row.querySelector('td[data-label="' + label + '"]') : null; return td ? td.textContent.trim() : ''; };
  const th = row ? row.querySelector('th.lt-id.lt-name') : null;
  return { name: th ? (th.querySelector('.ledger-name-btn')?.textContent.trim() || '') : '', type: th ? (th.querySelector('.pay-tag')?.textContent.trim() || '') : '', price: cell('权益 / 价格'), times: cell('进度') };
});
check('补贴票行口径（金丝峡）：¥100 → ¥50、省 ¥50、限 1 次未使用', discountRowInfo.name === '金丝峡' && discountRowInfo.type === '补贴票' && discountRowInfo.price === '¥100 → ¥50 · 省 ¥50' && discountRowInfo.times === '限 1 次 · 未使用', JSON.stringify(discountRowInfo));

await page.selectOption('#filter-city', '西安'); await settle();
check('筛选 西安 → 66 项（年卡 32 + 免费开放地点 18 + 付费参考地点 16）', (await countRows()) === 66, `实际 ${await countRows()}`);
await page.selectOption('#filter-category', '亲子乐园'); await settle();
check('筛选 西安 + 亲子乐园 → 8 项', (await countRows()) === 8, `实际 ${await countRows()}`);
await page.selectOption('#filter-grade', '5A'); await settle();
check('筛选 西安 + 亲子乐园 + 5A → 空态', (await countRows()) === 0 && (await page.locator('.empty-state--ledger').count()) === 1);
check('空态文案提示放宽筛选', (await page.locator('.empty-state--ledger').innerText()).includes('没有符合条件的权益'));
await page.locator('.filter-bar [data-action="clear-filters"]').click(); await settle();
check('清空筛选恢复 213 项', (await countRows()) === 213);
check('清空后城市下拉回到「全部」', (await page.locator('#filter-city').inputValue()) === '全部');
check('权益清单每行有独立适宜月份列（完整月份 + title），武当山行 4–5、9–10 月且无季节文案', (await page.locator('.ledger-row td[data-label="适宜月份"]').count()) === 213 && (await page.locator('.ledger-row[data-id="1"] td[data-label="适宜月份"]').innerText()).includes('4–5、9–10 月') && ((await page.locator('.ledger-row[data-id="1"] td[data-label="适宜月份"]').getAttribute('title')) || '').includes('推荐游玩：4–5、9–10 月') && !(await page.locator('#benefit-results').innerText()).includes('春秋'));
check('权益清单本月与全年未用尽项高亮并带「本月」徽标（97 项）', (await page.locator('.ledger-row.is-season').count()) === 97 && (await page.locator('.ledger-row.is-season .season-flag', { hasText: '本月' }).count()) === 97, `rows=${await page.locator('.ledger-row.is-season').count()}`);
const summerRow = page.locator('.ledger-row', { hasText: '沣东荷苑' });
check('非本月权益（沣东荷苑）不高亮、无本月徽标', (await summerRow.locator('td[data-label="适宜月份"]').innerText()).includes('6–9 月') && ((await summerRow.locator('td[data-label="适宜月份"]').getAttribute('title')) || '').includes('推荐游玩：6–9 月') && (await summerRow.locator('.season-flag').count()) === 0 && !(await summerRow.evaluate(el => el.classList.contains('is-season'))));
const seasonRowStyle = await page.evaluate(() => {
  const row = document.querySelector('.ledger-row.is-season');
  const first = row ? row.querySelector('th.lt-id') : null;
  const months = row ? row.querySelector('td[data-label="适宜月份"]') : null;
  const other = row ? row.querySelector('td.lt-price') : null;
  const flag = row ? row.querySelector('.season-flag') : null;
  const rs = first ? getComputedStyle(first) : null;
  const ms = months ? getComputedStyle(months) : null;
  const os = other ? getComputedStyle(other) : null;
  const fs = flag ? getComputedStyle(flag) : null;
  return {
    shadow: rs ? rs.boxShadow : '',
    idBg: rs ? rs.backgroundImage : '',
    monthsBg: ms ? ms.backgroundImage : '',
    rowBg: os ? os.backgroundColor + '|' + os.backgroundImage : '',
    flagBg: fs ? fs.backgroundImage : '',
    flagBorder: fs ? fs.borderTopStyle : '',
    flagRadius: fs ? parseFloat(fs.borderTopLeftRadius) : 99,
    flagWeight: fs ? parseInt(fs.fontWeight, 10) : 0,
    flagText: flag ? flag.textContent.trim() : ''
  };
});
check('本月行视觉：行首 3px 金线 + 仅适宜月份格暖金底 + 纸色印章「本月」', seasonRowStyle.shadow.includes('3px') && seasonRowStyle.monthsBg.includes('linear-gradient') && seasonRowStyle.rowBg === 'rgba(0, 0, 0, 0)|none' && seasonRowStyle.flagText === '本月' && seasonRowStyle.flagBorder === 'solid' && seasonRowStyle.flagRadius <= 4 && seasonRowStyle.flagBg === 'none' && seasonRowStyle.flagWeight >= 800, JSON.stringify(seasonRowStyle));

await page.fill('#benefit-search', '滑雪'); await settle();
check('搜索「滑雪」→ 3 项', (await countRows()) === 3, `实际 ${await countRows()}`);
check('筛选变化后读屏状态区更新为筛出 3 项', (await page.locator('#benefit-announcer').textContent()) === '筛出 3 项');
check('搜索结果显示滑雪相关景点', (await page.locator('#benefit-results').innerText()).includes('际华冰雪') && (await page.locator('#benefit-results').innerText()).includes('热雪奇迹') && (await page.locator('#benefit-results').innerText()).includes('照金'));
await page.fill('#benefit-search', '西安 滑雪'); await settle();
check('多词搜索「西安 滑雪」→ 2 项', (await countRows()) === 2);
await page.fill('#benefit-search', '不存在的关键词xyz'); await settle();
check('无结果关键词显示空态', (await countRows()) === 0 && (await page.locator('.empty-state--ledger').count()) === 1);
await page.locator('.empty-state--ledger [data-action="clear-filters"]').click(); await settle();
check('空态清空全部筛选恢复 213 项', (await countRows()) === 213 && (await page.locator('#benefit-search').inputValue()) === '');

await page.fill('#benefit-search', '仅含园内小火车'); await settle();
check('搜索使用规则「仅含园内小火车」→ 1 项', (await countRows()) === 1 && (await page.locator('.ledger-row').first().innerText()).includes('镇安侏罗纪梦幻世界'), `实际 ${await countRows()}`);
await page.fill('#benefit-search', ''); await settle();
const rafCoalesce = await page.evaluate(() => new Promise((resolve) => {
  const box = document.querySelector('#benefit-results');
  const input = document.querySelector('#benefit-search');
  let renders = 0;
  const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(box, 'innerHTML', { configurable: true, get() { return desc.get.call(this); }, set(v) { renders += 1; desc.set.call(this, v); } });
  ['滑', '滑雪', '滑雪 '].forEach((v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    delete box.innerHTML;
    resolve({ renders: renders, rows: document.querySelectorAll('.ledger-row').length });
  }));
}));
await page.fill('#benefit-search', ''); await settle(120);
check('清空规则搜索恢复 213 项；连续输入经 rAF 合帧只重绘一次', (await countRows()) === 213 && rafCoalesce.renders === 1 && rafCoalesce.rows === 3, JSON.stringify(rafCoalesce));

await page.selectOption('#filter-benefit', 'discount'); await settle();
check('权益类型「补贴票」→ 8 项', (await countRows()) === 8, `实际 ${await countRows()}`);
const discountRows = await page.locator('.ledger-row').allInnerTexts();
check('补贴票行标注具体次数，使用规则收进详情不再占列', discountRows.length === 8 && discountRows[0].includes('补贴票') && discountRows.some((t) => t.includes('限 1 次')) && discountRows.every((t) => !t.includes('法定节假日不可用')), discountRows[0].replace(/\n/g, ' | '));
check('补贴票行不再出现「不限次」且均为具体次数', discountRows.every((t) => t.includes('补贴票') && /限 [13] 次/.test(t) && !t.includes('不限次')), discountRows.map((t) => t.replace(/\n/g, ' | ')).join(' || ').slice(0, 280));
await page.locator('.filter-bar [data-action="clear-filters"]').click(); await settle();
await page.selectOption('#filter-grade', '5A'); await settle();
check('等级筛选 5A → 11 项', (await countRows()) === 11, `实际 ${await countRows()}`);
await page.locator('.filter-bar [data-action="clear-filters"]').click(); await settle();
check('再次清空恢复 213 项', (await countRows()) === 213);
await page.selectOption('#filter-bookable', 'sameDay'); await settle();
check('权益页预约要求「当日可约」→ 153 项', (await countRows()) === 153, `实际 ${await countRows()}`);
await page.selectOption('#filter-city', '西安'); await settle();
check('权益页 西安 + 当日可约 → 39 项', (await countRows()) === 39, `实际 ${await countRows()}`);
await page.selectOption('#filter-bookable', 'advance'); await settle();
check('权益页 西安 + 需提前预约 → 27 项', (await countRows()) === 27, `实际 ${await countRows()}`);
await page.selectOption('#filter-city', '全部'); await settle();
check('权益页预约要求「需提前预约」→ 60 项', (await countRows()) === 60, `实际 ${await countRows()}`);
await page.locator('.filter-bar [data-action="clear-filters"]').click(); await settle();
check('清空筛选恢复 213 项且预约要求回到全部', (await countRows()) === 213 && (await page.locator('#filter-bookable').inputValue()) === 'all');
await noOverflow('桌面权益清单');
await shot('desktop-benefits.png');

// —— 权益清单：季节 × 距离二维表 ——
const viewToggle = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.filter-bar .view-switch [data-action="benefit-view"]')];
  return {
    count: btns.length,
    labels: btns.map(b => b.textContent.trim()),
    pressed: btns.map(b => b.getAttribute('aria-pressed')),
    active: btns.map(b => b.classList.contains('is-active')),
    matrixBadge: btns[1] ? btns[1].getAttribute('data-badge') : '',
    rows: document.querySelectorAll('.ledger-row').length
  };
});
check('权益清单默认明细视图并显示「明细 / 月份 × 距离」切换按钮（矩阵按钮带移动端角标）', viewToggle.count === 2 && viewToggle.labels.join('|') === '明细|月份 × 距离' && viewToggle.pressed.join('|') === 'true|false' && viewToggle.active.join('|') === 'true|false' && viewToggle.matrixBadge === '表格' && viewToggle.rows === 213, JSON.stringify(viewToggle));
await page.locator('[data-action="benefit-view"][data-view="matrix"]').click(); await settle();
const matrixNoHome = await page.evaluate(() => {
  const table = document.querySelector('.ledger-matrix');
  const heads = table ? [...table.querySelectorAll('thead th')] : [];
  const rows = table ? [...table.querySelectorAll('tbody tr')] : [];
  const allChips = table ? [...table.querySelectorAll('.mx-chip')] : [];
  const monthRows = rows.map(tr => ({
    month: tr.getAttribute('data-month'),
    label: tr.getAttribute('data-month-label'),
    title: tr.querySelector('.mx-season-name')?.textContent.trim() || '',
    highlight: tr.classList.contains('is-season'),
    flag: tr.querySelector('.season-flag')?.textContent.trim() || '',
    count: tr.querySelector('.mx-row-count')?.textContent.trim() || '',
    chips: tr.querySelectorAll('.mx-chip').length,
    chipIds: [...tr.querySelectorAll('.mx-chip')].map(c => c.getAttribute('data-id')),
    seasonChips: tr.querySelectorAll('.mx-chip.is-season').length,
    emptyCells: tr.querySelectorAll('.mx-cell.is-empty').length,
    cellCount: tr.querySelectorAll('.mx-cell').length
  }));
  const freeChips = allChips.filter(c => c.classList.contains('is-free-open'));
  const paidChips = allChips.filter(c => c.classList.contains('is-paid-open'));
  const discountChips = allChips.filter(c => c.querySelector('.mx-chip-tag--discount'));
  return {
    table: !!table,
    isSemanticTable: table ? table.tagName === 'TABLE' : false,
    caption: table?.querySelector('caption')?.textContent || '',
    heads: heads.map(th => th.innerText.replace(/\s+/g, ' ').trim()),
    colCounts: heads.slice(1).map(th => Number((th.querySelector('.mx-col-count')?.textContent || '0').trim())),
    colScopes: heads.map(th => th.getAttribute('scope')),
    rowScopes: rows.map(tr => tr.querySelector('th')?.getAttribute('scope') || ''),
    monthRows,
    chipCount: allChips.length,
    uniqueChipIds: new Set(allChips.map(c => c.getAttribute('data-id'))).size,
    freeChips: freeChips.length,
    freeUnique: new Set(freeChips.map(c => c.getAttribute('data-id'))).size,
    paidChips: paidChips.length,
    paidUnique: new Set(paidChips.map(c => c.getAttribute('data-id'))).size,
    discountChips: discountChips.length,
    discountUnique: new Set(discountChips.map(c => c.getAttribute('data-id'))).size,
    discountTagTexts: [...document.querySelectorAll('.ledger-matrix .mx-chip-tag--discount')].map(t => t.textContent.trim()),
    discountAriaMissing: allChips.filter(c => c.querySelector('.mx-chip-tag--discount') && (c.getAttribute('aria-label') || '').indexOf('补贴票') === -1).length,
    freeTagStyle: (() => { const t = document.querySelector('.ledger-matrix .mx-chip.is-free-open .mx-chip-tag'); return t ? getComputedStyle(t).backgroundColor + '|' + getComputedStyle(t).backgroundImage + '|' + getComputedStyle(t).color : ''; })(),
    paidTagStyle: (() => { const t = document.querySelector('.ledger-matrix .mx-chip.is-paid-open .mx-chip-tag'); return t ? getComputedStyle(t).backgroundColor + '|' + getComputedStyle(t).backgroundImage + '|' + getComputedStyle(t).color : ''; })(),
    discountTagStyle: (() => { const t = document.querySelector('.ledger-matrix .mx-chip-tag--discount'); return t ? getComputedStyle(t).backgroundColor + '|' + getComputedStyle(t).backgroundImage + '|' + getComputedStyle(t).color : ''; })(),
    resultText: document.querySelector('#benefit-results').innerText,
    paidChipBorder: (() => { const c = document.querySelector('.ledger-matrix .mx-chip.is-paid-open'); return c ? getComputedStyle(c).borderStyle : ''; })(),
    seasonChips: document.querySelectorAll('.ledger-matrix .mx-chip.is-season').length,
    hint: document.querySelector('.matrix-hint')?.textContent || '',
    ledgerRows: document.querySelectorAll('.ledger-row').length,
    ledgerHead: document.querySelectorAll('.ledger-head').length,
    pressed: [...document.querySelectorAll('[data-action="benefit-view"]')].map(b => b.getAttribute('aria-pressed')).join('|'),
    active: document.activeElement?.getAttribute('data-view') || '',
    tableClass: table ? table.className : '',
    wideBar: document.querySelectorAll('.matrix-wide-bar').length,
    wideToggle: document.querySelectorAll('.matrix-wide-toggle').length
  };
});
check('切到二维表：语义表格替代逐行明细，按钮状态与焦点更新，未设家不渲染宽列控制条', matrixNoHome.table && matrixNoHome.isSemanticTable && matrixNoHome.ledgerRows === 0 && matrixNoHome.ledgerHead === 0 && matrixNoHome.pressed === 'false|true' && matrixNoHome.active === 'matrix' && matrixNoHome.colScopes.join('|') === 'col|col' && matrixNoHome.rowScopes.length === 12 && matrixNoHome.rowScopes.every(s => s === 'row') && matrixNoHome.wideBar === 0 && matrixNoHome.wideToggle === 0 && !matrixNoHome.tableClass.split(/\s+/).includes('is-wide-hidden'), JSON.stringify({ table: matrixNoHome.table, rows: matrixNoHome.ledgerRows, head: matrixNoHome.ledgerHead, pressed: matrixNoHome.pressed, active: matrixNoHome.active, colScopes: matrixNoHome.colScopes, rowScopes: matrixNoHome.rowScopes.length, tableClass: matrixNoHome.tableClass, wideBar: matrixNoHome.wideBar, wideToggle: matrixNoHome.wideToggle }));
const expectedMatrixOrder = ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'];
const expectedMatrixLabels = expectedMatrixOrder.map(m => m + ' 月');
const expectedMatrixCounts = [97, 97, 97, 115, 185, 187, 140, 140, 140, 195, 188, 113];
check('二维表固定 12 个月份行：12 月置顶、其余按 1–11 月升序，行标签与计数正确，未设家单列且保留设家提示', matrixNoHome.heads.length === 2 && matrixNoHome.heads[0] === '月份 / 距离' && matrixNoHome.heads[1].includes('未设家') && matrixNoHome.heads[1].includes('213') && matrixNoHome.colCounts.join('|') === '213' && matrixNoHome.monthRows.length === 12 && matrixNoHome.monthRows.map(r => r.month).join('|') === expectedMatrixOrder.join('|') && matrixNoHome.monthRows.map(r => r.label).join('|') === expectedMatrixLabels.join('|') && matrixNoHome.monthRows.every(r => r.label === r.title && r.count === String(r.chips)) && matrixNoHome.monthRows.map(r => Number(r.count)).join('|') === expectedMatrixCounts.join('|') && matrixNoHome.monthRows.reduce((sum, r) => sum + Number(r.count), 0) === 1694 && matrixNoHome.monthRows.reduce((sum, r) => sum + r.chips, 0) === 1694 && matrixNoHome.hint.includes('设家'), JSON.stringify({ heads: matrixNoHome.heads, months: matrixNoHome.monthRows.map(r => r.label), counts: matrixNoHome.monthRows.map(r => r.count) }));
check('二维表当前月（12 月）仅首行高亮并带「本月」；每个地点按适宜月份重复出现（总计 1694 个 chip、213 个去重地点）', matrixNoHome.monthRows[0].month === '12' && matrixNoHome.monthRows[0].highlight === true && matrixNoHome.monthRows[0].flag === '本月' && matrixNoHome.monthRows.slice(1).every(r => !r.highlight && r.flag === '') && matrixNoHome.monthRows[0].chips === 97 && matrixNoHome.seasonChips === 97 && matrixNoHome.monthRows[0].seasonChips === matrixNoHome.monthRows[0].chips && matrixNoHome.monthRows.slice(1).every(r => r.seasonChips === 0) && matrixNoHome.chipCount === 1694 && matrixNoHome.uniqueChipIds === 213 && matrixNoHome.monthRows.every(r => r.chipIds.includes('10')) && matrixNoHome.monthRows.filter(r => r.chipIds.includes('1')).map(r => r.month).join('|') === '4|5|9|10' && matrixNoHome.caption.includes('12 个月份') && matrixNoHome.caption.includes('当前月置顶'), JSON.stringify({ first: matrixNoHome.monthRows[0], seasonChips: matrixNoHome.seasonChips, chips: matrixNoHome.chipCount, unique: matrixNoHome.uniqueChipIds }));
check('二维表免费/付费/补贴票标签随适宜月份重复出现（免费 581/56 处、付费 467/57 处、补贴票 67/8 处）', matrixNoHome.freeChips === 581 && matrixNoHome.freeUnique === 56 && matrixNoHome.paidChips === 467 && matrixNoHome.paidUnique === 57 && matrixNoHome.discountChips === 67 && matrixNoHome.discountUnique === 8 && matrixNoHome.discountTagTexts.length === 67 && matrixNoHome.discountTagTexts.every(t => t === '折') && matrixNoHome.discountAriaMissing === 0 && matrixNoHome.resultText.indexOf('折扣票') === -1, JSON.stringify({ free: [matrixNoHome.freeChips, matrixNoHome.freeUnique], paid: [matrixNoHome.paidChips, matrixNoHome.paidUnique], discount: [matrixNoHome.discountChips, matrixNoHome.discountUnique] }));
check('二维表付费「付」标签以靛蓝样式区别于免费「免」标签，付费标签点线边框', matrixNoHome.freeTagStyle && matrixNoHome.paidTagStyle && matrixNoHome.paidTagStyle !== matrixNoHome.freeTagStyle && matrixNoHome.paidChipBorder === 'dotted', JSON.stringify({ free: matrixNoHome.freeTagStyle, paid: matrixNoHome.paidTagStyle, chipBorder: matrixNoHome.paidChipBorder }));
check('二维表补贴票带金色「折」标签，样式区别于免 / 付', matrixNoHome.discountTagStyle && matrixNoHome.discountTagStyle !== matrixNoHome.freeTagStyle && matrixNoHome.discountTagStyle !== matrixNoHome.paidTagStyle, JSON.stringify({ style: matrixNoHome.discountTagStyle }));
await page.fill('#benefit-search', '翠华山'); await settle();
const matrixCuihua = await page.evaluate(() => {
  const table = document.querySelector('.ledger-matrix');
  const rows = table ? [...table.querySelectorAll('tbody tr')] : [];
  return {
    table: !!table,
    rows: rows.length,
    rowData: rows.map(tr => ({
      month: tr.getAttribute('data-month'),
      label: tr.getAttribute('data-month-label'),
      highlight: tr.classList.contains('is-season'),
      chips: [...tr.querySelectorAll('.mx-chip')].map(c => c.getAttribute('data-id')),
      emptyCells: tr.querySelectorAll('.mx-cell.is-empty').length,
      emptyText: tr.querySelector('.mx-cell.is-empty')?.textContent.trim() || ''
    })),
    chipCount: table ? table.querySelectorAll('.mx-chip').length : 0,
    colCounts: table ? [...table.querySelectorAll('thead th')].slice(1).map(th => Number((th.querySelector('.mx-col-count')?.textContent || '0').trim())) : []
  };
});
check('二维表筛选「翠华山」仍保留 12 个月份行，仅 4/5/9/10 月行含 id 6，其余月份保留 — 占位', matrixCuihua.table && matrixCuihua.rows === 12 && matrixCuihua.chipCount === 4 && matrixCuihua.rowData.filter(r => r.chips.length).map(r => r.month).join('|') === '4|5|9|10' && matrixCuihua.rowData.filter(r => r.chips.length).every(r => JSON.stringify(r.chips) === JSON.stringify(['6'])) && matrixCuihua.rowData.filter(r => !r.chips.length).every(r => r.emptyCells === 1 && r.emptyText === '—') && matrixCuihua.rowData[0].month === '12' && matrixCuihua.rowData[0].highlight === true && matrixCuihua.colCounts[0] === 1, JSON.stringify(matrixCuihua));
await page.locator('.filter-bar [data-action="clear-filters"]').click(); await settle();
check('二维表清空「翠华山」搜索恢复 1694 个 chip 与 213 个去重地点', (await page.locator('.ledger-matrix .mx-chip').count()) === 1694 && (await page.locator('#benefit-search').inputValue()) === '');
await page.evaluate(() => { RoamApp.state.home = { lng: 108.94, lat: 34.26 }; RoamApp.refresh(); }); await settle();
const matrixWideDefault = await page.evaluate(matrixWideProbe);
const matrixWideToggle = page.locator('.matrix-wide-toggle');
if (await matrixWideToggle.count()) await matrixWideToggle.click();
await settle();
const matrixWideShown = await page.evaluate(matrixWideProbe);
if (await matrixWideToggle.count()) await matrixWideToggle.click();
await settle();
const matrixWideRehidden = await page.evaluate(matrixWideProbe);
if (await matrixWideToggle.count()) await matrixWideToggle.click();
await settle();
await page.locator('.spine-nav [data-nav="home"]').click();
await page.waitForSelector('.home-page');
await settle();
await page.locator('.spine-nav [data-nav="benefits"]').click();
await page.waitForSelector('.ledger-matrix');
await settle();
const matrixWideAfterLeave = await page.evaluate(matrixWideProbe);
const matrixHome = await page.evaluate(() => {
  const table = document.querySelector('.ledger-matrix');
  const heads = table ? [...table.querySelectorAll('thead th')] : [];
  const wrap = document.querySelector('.ledger-matrix-wrap');
  const firstRow = table ? table.querySelector('tbody tr') : null;
  const headerTh = table ? table.querySelector('thead th.mx-col') : null;
  const corner = table ? table.querySelector('thead .mx-corner') : null;
  const season = firstRow ? firstRow.querySelector('.mx-season') : null;
  const wrapCS = wrap ? getComputedStyle(wrap) : null;
  const headerCS = headerTh ? getComputedStyle(headerTh) : null;
  const cornerCS = corner ? getComputedStyle(corner) : null;
  const seasonCS = season ? getComputedStyle(season) : null;
  const rect = (el) => el ? el.getBoundingClientRect() : null;
  const headerBefore = rect(headerTh);
  const rowBefore = rect(firstRow);
  const seasonBefore = rect(season);
  let stickyScroll = { scrollTop: 0, scrollLeft: 0, restored: false };
  if (wrap && headerBefore && rowBefore && seasonBefore && corner) {
    wrap.scrollTop = 300;
    wrap.scrollLeft = 200;
    const headerAfter = rect(headerTh);
    const rowAfter = rect(firstRow);
    const seasonAfter = rect(season);
    const cornerAfter = rect(corner);
    const wrapAfter = rect(wrap);
    stickyScroll = {
      scrollTop: wrap.scrollTop,
      scrollLeft: wrap.scrollLeft,
      headerTopBefore: Math.round(headerBefore.top * 100) / 100,
      headerTopAfter: Math.round(headerAfter.top * 100) / 100,
      firstRowTopBefore: Math.round(rowBefore.top * 100) / 100,
      firstRowTopAfter: Math.round(rowAfter.top * 100) / 100,
      seasonLeftBefore: Math.round(seasonBefore.left * 100) / 100,
      seasonLeftAfter: Math.round(seasonAfter.left * 100) / 100,
      cornerTopAfter: Math.round(cornerAfter.top * 100) / 100,
      cornerLeftAfter: Math.round(cornerAfter.left * 100) / 100,
      wrapTop: Math.round(wrapAfter.top * 100) / 100,
      wrapLeft: Math.round(wrapAfter.left * 100) / 100,
      restored: false
    };
    wrap.scrollTop = 0;
    wrap.scrollLeft = 0;
    stickyScroll.restored = wrap.scrollTop === 0 && wrap.scrollLeft === 0;
  }
  return {
    labels: heads.slice(1).map(th => th.querySelector('.mx-col-label')?.textContent.trim() || ''),
    colCounts: heads.slice(1).map(th => Number((th.querySelector('.mx-col-count')?.textContent || '0').trim())),
    chips: table ? table.querySelectorAll('.mx-chip').length : 0,
    rows: table ? table.querySelectorAll('tbody tr').length : 0,
    hint: document.querySelectorAll('.matrix-hint').length,
    maxHeight: wrapCS ? wrapCS.maxHeight : '',
    overflowX: wrapCS ? wrapCS.overflowX : '',
    overflowY: wrapCS ? wrapCS.overflowY : '',
    headerPos: headerCS ? headerCS.position : '',
    headerTop: headerCS ? headerCS.top : '',
    headerBg: headerCS ? headerCS.backgroundColor : '',
    headerZ: headerCS ? headerCS.zIndex : '',
    colPos: headerCS ? headerCS.position : '',
    colTop: headerCS ? headerCS.top : '',
    colBg: headerCS ? headerCS.backgroundColor : '',
    colZ: headerCS ? headerCS.zIndex : '',
    cornerPos: cornerCS ? cornerCS.position : '',
    cornerLeft: cornerCS ? cornerCS.left : '',
    cornerTop: cornerCS ? cornerCS.top : '',
    cornerBg: cornerCS ? cornerCS.backgroundColor : '',
    cornerZ: cornerCS ? cornerCS.zIndex : '',
    seasonPos: seasonCS ? seasonCS.position : '',
    seasonLeft: seasonCS ? seasonCS.left : '',
    seasonBg: seasonCS ? seasonCS.backgroundColor : '',
    seasonZ: seasonCS ? seasonCS.zIndex : '',
    stickyScroll
  };
});
const matrixHomeMaxH = parseFloat(matrixHome.maxHeight);
const matrixHomeOpaque = 'rgb(251, 246, 234)';
check('二维表设家：7 个固定距离档、列头计数去重合计 213、12 行与 1694 个 chip 且无未设家提示；默认隐藏 50 km 以上三档，切换按钮可显示 / 再隐藏并保持冻结与焦点，离页恢复默认隐藏', JSON.stringify(matrixHome.labels) === JSON.stringify(['≤5 km', '5–10 km', '10–20 km', '20–50 km', '50–100 km', '100–200 km', '>200 km']) && matrixHome.colCounts.reduce((a, b) => a + b, 0) === 213 && matrixHome.chips === 1694 && matrixHome.rows === 12 && matrixHome.hint === 0 && matrixHome.maxHeight.endsWith('px') && matrixHomeMaxH > 0 && matrixHomeMaxH <= 720 && matrixHome.overflowX === 'auto' && matrixHome.overflowY === 'auto' && matrixHome.headerPos === 'sticky' && matrixHome.headerTop === '0px' && matrixHome.headerBg === matrixHomeOpaque && matrixHome.headerZ === '3' && matrixHome.colPos === 'sticky' && matrixHome.colTop === '0px' && matrixHome.colBg === matrixHomeOpaque && matrixHome.colZ === '3' && matrixHome.cornerPos === 'sticky' && matrixHome.cornerLeft === '0px' && matrixHome.cornerTop === '0px' && matrixHome.cornerBg === matrixHomeOpaque && matrixHome.cornerZ === '4' && matrixHome.seasonPos === 'sticky' && matrixHome.seasonLeft === '0px' && matrixHome.seasonBg === matrixHomeOpaque && matrixHome.seasonZ === '2' && matrixHome.stickyScroll.scrollTop > 0 && matrixHome.stickyScroll.scrollLeft > 0 && Math.abs(matrixHome.stickyScroll.headerTopAfter - matrixHome.stickyScroll.headerTopBefore) <= 1 && matrixHome.stickyScroll.firstRowTopBefore - matrixHome.stickyScroll.firstRowTopAfter > 100 && Math.abs(matrixHome.stickyScroll.seasonLeftAfter - matrixHome.stickyScroll.seasonLeftBefore) <= 1 && Math.abs(matrixHome.stickyScroll.cornerTopAfter - matrixHome.stickyScroll.wrapTop) <= 2 && Math.abs(matrixHome.stickyScroll.cornerLeftAfter - matrixHome.stickyScroll.wrapLeft) <= 2 && matrixHome.stickyScroll.restored && mxWideHiddenShapeOk(matrixWideDefault) && matrixWideDefault.bar && matrixWideDefault.note === '默认隐藏 50 km 以上距离列' && matrixWideDefault.toggle && matrixWideDefault.toggleVisible && matrixWideDefault.toggleText === '显示 50 km 以上' && matrixWideDefault.togglePressed === 'false' && matrixWideDefault.toggleControls === 'ledger-matrix' && matrixWideDefault.toggleType === 'button' && matrixWideDefault.toggleH >= 36 && matrixWideDefault.toggleRight <= matrixWideDefault.vw && matrixWideDefault.barSW <= matrixWideDefault.barCW + 1 && matrixWideDefault.sw <= matrixWideDefault.cw + 1 && matrixWideDefault.hScroll.canScroll && matrixWideDefault.hScroll.left > 0 && matrixWideDefault.hScroll.restored && matrixWideDefault.hScroll.seasonSticky && matrixWideDefault.hScroll.cornerSticky && matrixWideDefault.announcer === '筛出 213 项' && mxWideShownShapeOk(matrixWideShown) && matrixWideShown.note === '已显示 50 km 以上距离列' && matrixWideShown.toggleText === '隐藏 50 km 以上' && matrixWideShown.togglePressed === 'true' && matrixWideShown.toggleControls === 'ledger-matrix' && matrixWideShown.toggleFocused && matrixWideShown.announcer === '已显示 50 km 以上距离列，筛出 213 项' && matrixWideShown.headerPos === 'sticky' && matrixWideShown.seasonPos === 'sticky' && matrixWideShown.hScroll.canScroll && matrixWideShown.hScroll.left > 0 && matrixWideShown.hScroll.restored && matrixWideShown.hScroll.seasonSticky && matrixWideShown.hScroll.cornerSticky && mxWideHiddenShapeOk(matrixWideRehidden) && matrixWideRehidden.note === '默认隐藏 50 km 以上距离列' && matrixWideRehidden.toggleText === '显示 50 km 以上' && matrixWideRehidden.togglePressed === 'false' && matrixWideRehidden.toggleFocused && matrixWideRehidden.announcer === '已隐藏 50 km 以上距离列，筛出 213 项' && mxWideHiddenShapeOk(matrixWideAfterLeave) && matrixWideAfterLeave.note === '默认隐藏 50 km 以上距离列' && matrixWideAfterLeave.toggleText === '显示 50 km 以上' && matrixWideAfterLeave.togglePressed === 'false' && !matrixWideAfterLeave.toggleFocused && matrixWideAfterLeave.announcer === '筛出 213 项', JSON.stringify({ maxHeight: matrixHome.maxHeight, overflow: matrixHome.overflowX + '|' + matrixHome.overflowY, header: matrixHome.headerPos + '|' + matrixHome.headerTop + '|' + matrixHome.headerBg + '|z' + matrixHome.headerZ, col: matrixHome.colPos + '|' + matrixHome.colTop + '|' + matrixHome.colBg + '|z' + matrixHome.colZ, corner: matrixHome.cornerPos + '|' + matrixHome.cornerLeft + '|' + matrixHome.cornerTop + '|' + matrixHome.cornerBg + '|z' + matrixHome.cornerZ, season: matrixHome.seasonPos + '|' + matrixHome.seasonLeft + '|' + matrixHome.seasonBg + '|z' + matrixHome.seasonZ, stickyScroll: matrixHome.stickyScroll, wideDefault: { tableClass: matrixWideDefault.tableClass, vis: matrixWideDefault.visibleHeaders, hid: matrixWideDefault.hiddenHeaders, toggle: matrixWideDefault.toggleText, pressed: matrixWideDefault.togglePressed, note: matrixWideDefault.note, h: matrixWideDefault.toggleH, hScroll: matrixWideDefault.hScroll }, wideShown: { tableClass: matrixWideShown.tableClass, vis: matrixWideShown.visibleHeaders, toggle: matrixWideShown.toggleText, pressed: matrixWideShown.togglePressed, focus: matrixWideShown.toggleFocused, announcer: matrixWideShown.announcer, headerPos: matrixWideShown.headerPos, seasonPos: matrixWideShown.seasonPos, hScroll: matrixWideShown.hScroll }, wideRehidden: { tableClass: matrixWideRehidden.tableClass, vis: matrixWideRehidden.visibleHeaders, toggle: matrixWideRehidden.toggleText, pressed: matrixWideRehidden.togglePressed, focus: matrixWideRehidden.toggleFocused, announcer: matrixWideRehidden.announcer }, wideAfterLeave: { tableClass: matrixWideAfterLeave.tableClass, vis: matrixWideAfterLeave.visibleHeaders, toggle: matrixWideAfterLeave.toggleText, pressed: matrixWideAfterLeave.togglePressed, announcer: matrixWideAfterLeave.announcer } }));
await noOverflow('桌面权益清单二维表');
await shot('desktop-benefits-matrix.png');
await page.evaluate(() => { RoamApp.state.home = null; RoamApp.refresh(); }); await settle();
const matrixUnknown = await page.evaluate(() => {
  RoamApp.state.home = { lng: 108.94, lat: 34.26 };
  const saved = window.ROAM_COORDS['201'];
  delete window.ROAM_COORDS['201'];
  RoamApp.refresh();
  const table = document.querySelector('.ledger-matrix');
  const heads = table ? [...table.querySelectorAll('thead th')] : [];
  const labels = heads.slice(1).map(th => th.querySelector('.mx-col-label')?.textContent.trim() || '');
  const counts = heads.slice(1).map(th => Number((th.querySelector('.mx-col-count')?.textContent || '0').trim()));
  const chip201 = table ? table.querySelector('.mx-chip[data-id="201"]') : null;
  const cell201 = chip201 ? chip201.closest('td') : null;
  const colHeads = table ? [...table.querySelectorAll('thead th.mx-col')] : [];
  const colVis = (el) => getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
  const colLabel = (th) => th.querySelector('.mx-col-label')?.textContent.trim() || '';
  const result = {
    heads: heads.length,
    labels: labels,
    counts: counts,
    chip201: !!chip201,
    cellIndex: cell201 ? cell201.cellIndex : -1,
    cellText: cell201 ? cell201.innerText : '',
    aria: chip201 ? chip201.getAttribute('aria-label') || '' : '',
    title: chip201 ? chip201.getAttribute('title') || '' : '',
    chips: table ? table.querySelectorAll('.mx-chip').length : 0,
    rows: table ? table.querySelectorAll('tbody tr').length : 0,
    tableHidden: !!(table && table.classList.contains('is-wide-hidden')),
    visibleLabels: colHeads.filter(colVis).map(colLabel),
    hiddenLabels: colHeads.filter(th => !colVis(th)).map(colLabel),
    cellDisplay: cell201 ? getComputedStyle(cell201).display : '',
    toggle: document.querySelectorAll('.matrix-wide-toggle').length
  };
  if (saved) window.ROAM_COORDS['201'] = saved;
  RoamApp.state.home = null;
  RoamApp.refresh();
  const after = document.querySelector('.ledger-matrix');
  result.afterHeads = after ? after.querySelectorAll('thead th').length : 0;
  result.afterHint = document.querySelector('.matrix-hint')?.textContent || '';
  result.afterChips = after ? after.querySelectorAll('.mx-chip').length : 0;
  result.afterToggle = document.querySelectorAll('.matrix-wide-toggle').length;
  result.afterTableClass = after ? after.className : '';
  return result;
});
check('二维表缺坐标归入「距离未知」列且读屏距离写距离未知（宽列仍默认隐藏、未知列可见），清家后恢复单列「未设家」且无控制条', matrixUnknown.heads === 9 && matrixUnknown.labels.length === 8 && matrixUnknown.labels[7] === '距离未知' && matrixUnknown.counts[7] === 1 && matrixUnknown.counts.reduce((a, b) => a + b, 0) === 213 && matrixUnknown.chip201 && matrixUnknown.cellIndex === 8 && matrixUnknown.cellText.includes('陕西历史博物馆') && matrixUnknown.aria.includes('距离未知') && matrixUnknown.title.includes('距离未知') && !matrixUnknown.aria.includes('· — ·') && matrixUnknown.chips === 1694 && matrixUnknown.rows === 12 && matrixUnknown.tableHidden && JSON.stringify(matrixUnknown.visibleLabels) === JSON.stringify(['≤5 km', '5–10 km', '10–20 km', '20–50 km', '距离未知']) && JSON.stringify(matrixUnknown.hiddenLabels) === JSON.stringify(['50–100 km', '100–200 km', '>200 km']) && matrixUnknown.cellDisplay !== 'none' && matrixUnknown.toggle === 1 && matrixUnknown.afterHeads === 2 && matrixUnknown.afterHint.includes('设家') && matrixUnknown.afterChips === 1694 && matrixUnknown.afterToggle === 0 && !matrixUnknown.afterTableClass.split(/\s+/).includes('is-wide-hidden'), JSON.stringify(matrixUnknown));
await page.selectOption('#filter-city', '西安'); await settle();
const matrixFiltered = await page.evaluate(() => ({ table: !!document.querySelector('.ledger-matrix'), chips: document.querySelectorAll('.ledger-matrix .mx-chip').length, summary: document.querySelector('.filter-summary').innerText, rowChips: [...document.querySelectorAll('.ledger-matrix tbody tr')].reduce((s, tr) => s + tr.querySelectorAll('.mx-chip').length, 0), rows: document.querySelectorAll('.ledger-matrix tbody tr').length }));
check('二维表沿用筛选：西安 66 处按适宜月份展开 565 个 chip、仍 12 行且保持二维表视图', matrixFiltered.table && matrixFiltered.chips === 565 && matrixFiltered.rowChips === 565 && matrixFiltered.rows === 12 && matrixFiltered.summary.includes('筛出 66 项'), JSON.stringify(matrixFiltered));
await page.locator('[data-action="benefit-view"][data-view="list"]').click(); await settle();
check('带城市筛选切回明细保留 66 行', (await page.locator('.ledger-row').count()) === 66 && (await page.locator('#filter-city').inputValue()) === '西安');
await page.locator('[data-action="benefit-view"][data-view="matrix"]').click(); await settle();
check('带城市筛选再切二维表保留 565 个 chip 与西安市筛选', (await page.locator('.ledger-matrix .mx-chip').count()) === 565 && (await page.locator('#filter-city').inputValue()) === '西安');
await page.locator('.filter-bar [data-action="clear-filters"]').click(); await settle();
check('二维表清空筛选恢复 1694 个 chip 且仍为二维表', (await page.locator('.ledger-matrix').count()) === 1 && (await page.locator('.ledger-matrix .mx-chip').count()) === 1694);
await page.fill('#benefit-search', '滑雪'); await settle();
const matrixSearch = await page.evaluate(() => ({ chips: document.querySelectorAll('.ledger-matrix .mx-chip').length, ids: new Set([...document.querySelectorAll('.ledger-matrix .mx-chip')].map(c => c.getAttribute('data-id'))).size, text: document.querySelector('#benefit-results').innerText, table: !!document.querySelector('.ledger-matrix'), wideToggle: document.querySelectorAll('.matrix-wide-toggle').length }));
check('二维表搜索「滑雪」→ 3 处共 27 个 chip 且结果正确，未设家时无宽列控制条', matrixSearch.table && matrixSearch.chips === 27 && matrixSearch.ids === 3 && matrixSearch.text.includes('际华冰雪') && matrixSearch.text.includes('热雪奇迹') && matrixSearch.text.includes('照金') && matrixSearch.wideToggle === 0, JSON.stringify({ chips: matrixSearch.chips, ids: matrixSearch.ids, wideToggle: matrixSearch.wideToggle }));
await page.fill('#benefit-search', '不存在的关键词xyz'); await settle();
const matrixEmpty = await page.evaluate(() => ({ empty: !!document.querySelector('.empty-state--ledger'), table: !!document.querySelector('.ledger-matrix'), toggle: document.querySelectorAll('.filter-bar [data-action="benefit-view"]').length, pressed: document.querySelector('[data-action="benefit-view"][data-view="matrix"]')?.getAttribute('aria-pressed') || '', wideToggle: document.querySelectorAll('.matrix-wide-toggle').length, wideBar: document.querySelectorAll('.matrix-wide-bar').length }));
check('二维表无结果显示空态且切换按钮保留，且不渲染宽列控制条', matrixEmpty.empty && !matrixEmpty.table && matrixEmpty.toggle === 2 && matrixEmpty.pressed === 'true' && matrixEmpty.wideToggle === 0 && matrixEmpty.wideBar === 0, JSON.stringify(matrixEmpty));
await page.locator('.empty-state--ledger [data-action="clear-filters"]').click(); await settle();
check('二维表空态清空筛选恢复 1694 个 chip', (await page.locator('.ledger-matrix .mx-chip').count()) === 1694 && (await page.locator('#benefit-search').inputValue()) === '');
await page.locator('.ledger-matrix .mx-row.is-season .mx-chip[data-id="201"]').click();
await page.waitForSelector('#sheet[open] #log-visit-form');
check('二维表标签点击打开既有景点详情', (await page.locator('#sheet-title').textContent()) === '陕西历史博物馆');
await page.keyboard.press('Escape'); await page.waitForSelector('#sheet', { state: 'hidden' });
const matrixAfterSheet = await page.evaluate(() => ({ table: !!document.querySelector('.ledger-matrix'), pressed: document.querySelector('[data-action="benefit-view"][data-view="matrix"]')?.getAttribute('aria-pressed') || '' }));
check('关闭详情后保持二维表视图', matrixAfterSheet.table && matrixAfterSheet.pressed === 'true', JSON.stringify(matrixAfterSheet));
await page.locator('[data-action="benefit-view"][data-view="list"]').click(); await settle();
const backToList = await page.evaluate(() => ({ rows: document.querySelectorAll('.ledger-row').length, matrix: !!document.querySelector('.ledger-matrix'), pressed: [...document.querySelectorAll('[data-action="benefit-view"]')].map(b => b.getAttribute('aria-pressed')).join('|'), active: document.activeElement?.getAttribute('data-view') || '' }));
check('切回明细视图恢复 213 行、按钮与焦点', backToList.rows === 213 && !backToList.matrix && backToList.pressed === 'true|false' && backToList.active === 'list', JSON.stringify(backToList));
await page.locator('[data-action="benefit-view"][data-view="matrix"]').click(); await settle();
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.ledger-row');
const viewAfterReload = await page.evaluate(() => ({ rows: document.querySelectorAll('.ledger-row').length, matrix: !!document.querySelector('.ledger-matrix'), pressed: [...document.querySelectorAll('[data-action="benefit-view"]')].map(b => b.getAttribute('aria-pressed')).join('|') }));
check('刷新后恢复默认明细视图（视图切换仅内存不落盘）', viewAfterReload.rows === 213 && !viewAfterReload.matrix && viewAfterReload.pressed === 'true|false', JSON.stringify(viewAfterReload));

// —— 景点详情：打卡、次数用尽、转义、刷新保留 ——
const XSS_NOTE = '<img src=x onerror="window.__xss=1"> 第一次逛动物园';
await page.locator('.ledger-row', { hasText: '西安秦岭野生动物园' }).click();
await page.waitForSelector('#sheet[open] #log-visit-form');
check('景点详情弹层标题', (await page.locator('#sheet-title').textContent()) === '西安秦岭野生动物园');
check('详情初始「还剩 1 次」', (await page.locator('#usage-heading').textContent()) === '还剩 1 次');
check('详情展示门市价 ¥80 与免费权益', (await page.locator('.detail-banner').innerText()).includes('¥80') && (await page.locator('.detail-banner').innerText()).includes('免费'));
check('详情展示限次与使用规则', (await page.locator('.detail-facts').innerText()).includes('免费 · 限 1 次') && (await page.locator('.detail-rule').innerText()).includes('使用规则') && (await page.locator('.detail-rule').innerText()).includes('法定节假日不可用'));
const noticeClosed = await page.evaluate(() => { const el = document.querySelector('.detail-note'); const p = el?.querySelector('p'); return { exists: !!el, open: el?.hasAttribute('open') || false, bodyVisible: p ? (p.checkVisibility ? p.checkVisibility() : p.getClientRects().length > 0) : false }; });
check('行前须知默认收起', noticeClosed.exists && noticeClosed.open === false && noticeClosed.bodyVisible === false, JSON.stringify(noticeClosed));
const planAddClosed = await page.evaluate(() => { const el = document.querySelector('.plan-add'); const f = document.querySelector('#new-plan-add-form'); return { exists: !!el, open: el?.hasAttribute('open') || false, formVisible: f ? (f.checkVisibility ? f.checkVisibility() : f.getClientRects().length > 0) : false }; });
check('加入行程默认收起，展开前不显示表单', planAddClosed.exists && planAddClosed.open === false && planAddClosed.formVisible === false, JSON.stringify(planAddClosed));
await page.locator('.detail-note summary').click(); await settle();
check('展开行前须知后显示预约、次数与规则口径', (await page.locator('.detail-note').innerText()).includes('本卡权益限 1 次') && (await page.locator('.detail-note').innerText()).includes('使用规则：法定节假日不可用') && (await page.locator('.detail-note').innerText()).includes('官方小程序'));
await page.locator('.plan-add summary').click(); await settle();
check('展开加入行程后显示原有表单', (await page.locator('.plan-add').getAttribute('open')) !== null && (await page.locator('#new-plan-add-form').isVisible()));
const detailSeason5 = await page.locator('.detail-fact--season').innerText();
check('详情基础信息展示推荐游玩月份（非本月无徽标、无季节文案）', detailSeason5.includes('推荐游玩') && detailSeason5.includes('4–5、9–10 月') && !detailSeason5.includes('春秋两季') && (await page.locator('.detail-fact--season.is-season').count()) === 0 && (await page.locator('.detail-fact--season .season-flag').count()) === 0, detailSeason5.replace(/\n/g, ' | '));
const detail5 = await page.evaluate(() => {
  const sheet = document.querySelector('#sheet');
  const txt = (sel) => { const el = sheet.querySelector(sel); return el ? el.innerText.replace(/\s+/g, ' ').trim() : ''; };
  const facts = [...sheet.querySelectorAll('.detail-facts .detail-fact')];
  const hoursEl = sheet.querySelector('.detail-facts .detail-fact--hours');
  const mapBtn = sheet.querySelector('.detail-intro .detail-map-btn[data-action="show-on-map"]');
  const br = mapBtn ? mapBtn.getBoundingClientRect() : null;
  const bs = mapBtn ? getComputedStyle(mapBtn) : null;
  const a5 = window.CARD_DATA.attractions.filter(x => x.id === 5)[0] || null;
  return {
    fullinfo: !!sheet.querySelector('.detail-fullinfo'),
    infoGrid: !!sheet.querySelector('.detail-info-grid'),
    sheetText: sheet.innerText,
    citation: txt('.detail-citation'),
    kicker: txt('.sheet-kicker'),
    seal: txt('.detail-kind-seal'),
    banner: txt('.detail-banner'),
    facts: txt('.detail-facts'),
    rule: txt('.detail-rule'),
    blurb: txt('.detail-blurb'),
    tags: [...sheet.querySelectorAll('.detail-tags .detail-tag')].map(el => el.textContent.trim()),
    factCount: facts.length,
    factLabels: facts.map(f => (f.querySelector('span')?.textContent || '').trim()),
    hours: hoursEl ? {
      label: (hoursEl.querySelector('span')?.textContent || '').trim(),
      strong: (hoursEl.querySelector('strong')?.textContent || '').trim(),
      small: (hoursEl.querySelector('small')?.textContent || '').trim(),
      hasClock: !!hoursEl.querySelector('svg use[href="#i-clock"]'),
      text: hoursEl.innerText.replace(/\s+/g, ' ').trim(),
      openTime: a5 ? a5.openTime : undefined,
      closeTime: a5 ? a5.closeTime : undefined,
      amapHours: a5 ? a5.amapHours : undefined,
      expectedNote: a5 ? a5.hoursNote : '',
      hasNullWord: /null|undefined/i.test(hoursEl.textContent || '')
    } : null,
    mapBtn: mapBtn ? {
      exists: true, text: mapBtn.innerText.trim(), type: mapBtn.getAttribute('type'), action: mapBtn.getAttribute('data-action'), id: mapBtn.getAttribute('data-id'),
      visible: !!br && br.width > 0 && br.height > 0 && bs.display !== 'none' && bs.visibility !== 'hidden',
      h: br ? Math.round(br.height) : 0, w: br ? Math.round(br.width) : 0,
      left: br ? Math.round(br.left) : 0, right: br ? Math.round(br.right) : 0,
      icon: !!mapBtn.querySelector('svg use'),
      inIntro: mapBtn.parentElement && mapBtn.parentElement.classList.contains('detail-intro'),
      introHasSeal: !!sheet.querySelector('.detail-intro .detail-kind-seal'),
      introHasTags: !!sheet.querySelector('.detail-intro .detail-tags')
    } : null,
    hasLayout: !!sheet.querySelector('.detail-layout > .detail-main') && !!sheet.querySelector('.detail-layout > .detail-aside'),
    mainOrder: [...sheet.querySelectorAll('.detail-main > *')].map(el => el.className.split(' ')[0]),
    asideOrder: [...sheet.querySelectorAll('.detail-aside > *')].map(el => el.className.split(' ')[0])
  };
});
check('景点详情移除完整资料表与「完整资料」标题', !detail5.fullinfo && !detail5.infoGrid && !detail5.sheetText.includes('完整资料'), JSON.stringify({ fullinfo: detail5.fullinfo, infoGrid: detail5.infoGrid }));
check('年卡详情册页题注：第 005 号 · 简称 · 又称', detail5.citation.includes('第 005 号') && detail5.citation.includes('简称 秦岭野生动物园') && detail5.citation.includes('又称 野生动物园'), detail5.citation);
check('年卡详情页眉 kicker 保留城市/区县/等级/类别', detail5.kicker.includes('西安') && detail5.kicker.includes('长安区') && detail5.kicker.includes('4A') && detail5.kicker.includes('亲子乐园'), detail5.kicker);
check('年卡详情类型印显示「免费权益」', detail5.seal.includes('免费权益'), detail5.seal);
check('年卡详情票根：¥80 / 免费 / +¥80', detail5.banner.includes('¥80') && detail5.banner.includes('免费') && detail5.banner.includes('+¥80'), detail5.banner);
check('年卡详情批注格：免费 · 限 1 次 / 需提前 1 天预约 / 4–5、9–10 月', detail5.facts.includes('免费 · 限 1 次') && detail5.facts.includes('需提前 1 天预约') && detail5.facts.includes('4–5、9–10 月'), detail5.facts);
check('年卡详情概况为 5 项且顺序为所在城市/开放时间/预约规则/权益次数/推荐游玩', detail5.factCount === 5 && JSON.stringify(detail5.factLabels) === JSON.stringify(['所在城市', '开放时间', '预约规则', '权益次数', '推荐游玩']), JSON.stringify(detail5.factLabels));
check('年卡详情第 2 项 .detail-fact--hours 展示动态开放时间（高德原文或兜底）与 hoursNote，不渲染 null', !!detail5.hours && detail5.hours.label === '开放时间' && detail5.hours.hasClock && detail5.hours.openTime === null && detail5.hours.closeTime === null && detail5.hours.amapHours !== undefined && detail5.hours.strong === expectedHoursText(detail5.hours) && detail5.hours.small === detail5.hours.expectedNote && detail5.hours.small.length > 0 && detail5.hours.text.includes('开放时间') && detail5.hours.text.includes(detail5.hours.expectedNote) && !detail5.hours.hasNullWord, JSON.stringify(detail5.hours));
check('年卡详情「在地图上看」按钮位于 .detail-intro、可见、含图标且高度 ≥44px，保留类型印与标签', !!detail5.mapBtn && detail5.mapBtn.exists && detail5.mapBtn.text === '在地图上看' && detail5.mapBtn.type === 'button' && detail5.mapBtn.action === 'show-on-map' && detail5.mapBtn.id === '5' && detail5.mapBtn.visible && detail5.mapBtn.h >= 44 && detail5.mapBtn.icon && detail5.mapBtn.inIntro && detail5.mapBtn.introHasSeal && detail5.mapBtn.introHasTags, JSON.stringify(detail5.mapBtn));
const mapBtnFocusable = await page.evaluate(() => { const b = document.querySelector('.detail-intro .detail-map-btn'); if (!b) return false; b.focus(); return document.activeElement === b && b.tabIndex >= 0 && !b.disabled; });
check('「在地图上看」按钮可键盘聚焦', mapBtnFocusable);
check('年卡详情引文含使用规则', detail5.rule.includes('法定节假日不可用'), detail5.rule);
check('年卡详情导语与标签落位', detail5.blurb.includes('秦岭脚下') && ['动物', '亲子', '车行区'].every(t => detail5.tags.includes(t)), JSON.stringify({ blurb: detail5.blurb, tags: detail5.tags }));
check('年卡详情主栏/边栏结构与顺序（票根→概况→引文→进度→打卡；历史→加入行程→须知）', detail5.hasLayout && JSON.stringify(detail5.mainOrder) === JSON.stringify(['detail-banner', 'detail-facts', 'detail-rule', 'usage-panel', 'log-panel']) && JSON.stringify(detail5.asideOrder) === JSON.stringify(['history-panel', 'plan-add', 'detail-note']), JSON.stringify({ main: detail5.mainOrder, aside: detail5.asideOrder }));
const detailCols = async (label) => page.evaluate(() => {
  const layout = document.querySelector('.detail-layout');
  const mainEl = document.querySelector('.detail-main');
  const asideEl = document.querySelector('.detail-aside');
  const main = mainEl ? mainEl.getBoundingClientRect() : { top: -99, bottom: -99, left: -99, right: -99, width: 0 };
  const aside = asideEl ? asideEl.getBoundingClientRect() : { top: -98, left: 0, width: 0 };
  const body = document.querySelector('#sheet .sheet-body');
  const doc = document.documentElement;
  const facts = document.querySelector('.detail-facts');
  const factItems = facts ? [...facts.querySelectorAll('.detail-fact')].map(f => { const r = f.getBoundingClientRect(); const cs = getComputedStyle(f); return { top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), sw: f.scrollWidth, cw: f.clientWidth, borderTop: parseFloat(cs.borderTopWidth), borderBottom: parseFloat(cs.borderBottomWidth), borderLeft: parseFloat(cs.borderLeftWidth), text: f.innerText.replace(/\s+/g, ' ').trim() }; }) : [];
  const fr = facts ? facts.getBoundingClientRect() : { left: 0, right: 0 };
  return {
    cols: layout ? getComputedStyle(layout).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
    mainTop: Math.round(main.top), mainBottom: Math.round(main.bottom), mainLeft: Math.round(main.left), mainRight: Math.round(main.right), mainW: Math.round(main.width),
    asideTop: Math.round(aside.top), asideLeft: Math.round(aside.left), asideW: Math.round(aside.width),
    sw: body.scrollWidth, cw: body.clientWidth, docSW: doc.scrollWidth, docCW: doc.clientWidth,
    factsCols: facts ? getComputedStyle(facts).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
    factsLeft: Math.round(fr.left), factsRight: Math.round(fr.right), factsSW: facts ? facts.scrollWidth : 0, factsCW: facts ? facts.clientWidth : 0, factItems
  };
});
const factsOk = (d) => d.factsCols === 3 && d.factItems.length === 5 && d.factsSW <= d.factsCW + 1 && d.factItems.every(f => f.sw <= f.cw + 1 && f.left >= d.factsLeft - 1 && f.right <= d.factsRight + 1)
  && Math.abs(d.factItems[0].top - d.factItems[1].top) <= 1 && Math.abs(d.factItems[1].top - d.factItems[2].top) <= 1
  && d.factItems[3].top > d.factItems[0].top && Math.abs(d.factItems[3].top - d.factItems[4].top) <= 1
  && Math.abs(d.factItems[3].left - d.factItems[0].left) <= 1 && Math.abs(d.factItems[4].left - d.factItems[1].left) <= 1
  && d.factItems[0].borderLeft === 0 && d.factItems[3].borderLeft === 0 && d.factItems[1].borderLeft >= 1 && d.factItems[2].borderLeft >= 1 && d.factItems[4].borderLeft >= 1
  && d.factItems.slice(0, 3).every(f => f.borderBottom >= 1) && d.factItems.slice(3).every(f => f.borderBottom === 0)
  && d.factItems.every(f => f.borderTop === 0);
const d1440 = await detailCols('1440');
check('1440px 详情主栏与边栏并排（顶边齐平、边栏在右）', d1440.cols === 2 && Math.abs(d1440.mainTop - d1440.asideTop) <= 2 && d1440.asideLeft >= d1440.mainRight - 1 && d1440.sw <= d1440.cw + 1 && d1440.docSW <= d1440.docCW + 1, JSON.stringify(d1440));
check('1440px 详情概况 3 列自然换行 3+2，首行底边横线贯穿三列且无溢出', factsOk(d1440), JSON.stringify({ cols: d1440.factsCols, items: d1440.factItems.map(f => ({ t: f.top, l: f.left, r: f.right, bt: f.borderTop, bb: f.borderBottom, bl: f.borderLeft, sw: f.sw, cw: f.cw })) }));
await page.setViewportSize({ width: 1024, height: 900 }); await settle(180);
const d1024 = await detailCols('1024');
check('1024px 详情保持双列、边栏收窄且无溢出', d1024.cols === 2 && Math.abs(d1024.mainTop - d1024.asideTop) <= 2 && d1024.asideLeft >= d1024.mainRight - 1 && d1024.asideW < d1024.mainW && d1024.sw <= d1024.cw + 1 && d1024.docSW <= d1024.docCW + 1, JSON.stringify(d1024));
check('1024px 详情概况仍为 3 列 5 项且无溢出', factsOk(d1024), JSON.stringify({ cols: d1024.factsCols, items: d1024.factItems.map(f => ({ t: f.top, l: f.left, r: f.right, sw: f.sw, cw: f.cw })) }));
await page.setViewportSize({ width: 900, height: 900 }); await settle(180);
const d900 = await detailCols('900');
check('900px 详情边栏落到主栏下方单列且无溢出', d900.cols === 1 && d900.asideTop >= d900.mainBottom - 1 && d900.sw <= d900.cw + 1 && d900.docSW <= d900.docCW + 1, JSON.stringify(d900));
await page.setViewportSize({ width: 1440, height: 1000 }); await settle(180);
await page.fill('#log-visit-note', XSS_NOTE); await settle();
check('备注字数计数更新', (await page.locator('#log-note-count').textContent()) === `${XSS_NOTE.length}/60`);
await page.evaluate(() => { const b = document.querySelector('.sheet-body'); if (b) b.scrollTop = 0; }); await settle(120);
await shot('desktop-detail.png', { fullPage: false });
await page.locator('#log-visit-form button[type="submit"]').click();
await page.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '已用完');
check('打卡后变为「已用完」', (await page.locator('#usage-heading').textContent()) === '已用完');
const foldPersist = await page.evaluate(() => ({ planOpen: document.querySelector('.plan-add')?.hasAttribute('open') || false, noticeOpen: document.querySelector('.detail-note')?.hasAttribute('open') || false, planFormVisible: !!document.querySelector('#new-plan-add-form') && document.querySelector('#new-plan-add-form').getBoundingClientRect().height > 0 }));
check('打卡重渲染后已展开的折叠区保持展开', foldPersist.planOpen && foldPersist.noticeOpen && foldPersist.planFormVisible, JSON.stringify(foldPersist));
check('用尽后隐藏打卡表单并提示不能继续', (await page.locator('#log-visit-form').count()) === 0 && (await page.locator('.sheet-body').innerText()).includes('不能继续打卡'));
const st1 = await page.evaluate(() => RoamApp.state);
check('状态记录 1 条入园记录', st1.visits.length === 1 && st1.visits[0].attractionId === 5 && st1.visits[0].date === today);
check('XSS 备注原样存储且未执行', st1.visits[0].note === XSS_NOTE && (await page.evaluate(() => window.__xss)) === undefined);
check('备注在 DOM 中以文本渲染而非 img 元素', (await page.locator('.vh-note').innerText()) === XSS_NOTE && (await page.locator('.vh-note img').count()) === 0);
check('入园历史出现 1 条', (await page.locator('.visit-history li').count()) === 1);
check('本地存储键 guanzhong-roam-v1 已写入', (await page.evaluate(() => JSON.parse(localStorage.getItem('guanzhong-roam-v1')).visits.length)) === 1);

// 刷新后仍存在
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.ledger-row');
const afterReload = await page.evaluate(() => ({ state: RoamApp.state, hash: location.hash, spine: document.querySelector('#spine-status').innerText, row: [...document.querySelectorAll('.ledger-row')].find(r => r.textContent.includes('西安秦岭野生动物园'))?.innerText || '' }));
check('刷新后 hash 保留 #/benefits', afterReload.hash === '#/benefits', afterReload.hash);
check('刷新后入园记录仍在', afterReload.state.visits.length === 1 && afterReload.state.visits[0].note === XSS_NOTE);
check('刷新后清单该行显示「次数已用完」', afterReload.row.includes('次数已用完'), afterReload.row.replace(/\n/g, ' | '));
check('刷新后侧脊显示已省 ¥80 与 40%', afterReload.spine.includes('已省 ¥80') && afterReload.spine.includes('40%'), afterReload.spine.replace(/\n/g, ' | '));
await page.locator('.spine-nav [data-nav="home"]').click();
await page.waitForSelector('.home-page');
const ticketText = await page.locator('.ticket').innerText();
check('刷新后首页票根累计省下 ¥80、回本率 40%', ticketText.includes('¥80') && (await page.locator('.ring-center strong').textContent()) === '40%', await page.locator('.ring-center strong').textContent());
check('刷新后首页「下一程」仍为空态', (await page.locator('.invite-box').count()) === 1);
await shot('desktop-home-after-log.png');

// 详情内删除：取消保留，确认删除后恢复可打卡，再记一次
await page.evaluate(() => RoamApp.openAttraction(5));
await page.waitForSelector('#sheet[open] .visit-history');
check('重开详情显示已用完与历史', (await page.locator('#usage-heading').textContent()) === '已用完' && (await page.locator('.visit-history li').count()) === 1);
const sgeo = await page.evaluate(() => { const r = document.querySelector('#sheet .sheet-inner').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), cx: r.left + r.width / 2, cy: r.top + r.height / 2, vw: innerWidth, vh: innerHeight }; });
check('桌面景点弹层水平垂直居中', Math.abs(sgeo.cx - sgeo.vw / 2) <= 2 && Math.abs(sgeo.cy - sgeo.vh / 2) <= 2 && sgeo.w <= 880, JSON.stringify(sgeo));
await page.mouse.click(12, 12);
await page.waitForSelector('#sheet', { state: 'hidden' });
check('点击弹层外空白可关闭详情', !(await page.locator('#sheet').evaluate(el => el.open)));
await page.evaluate(() => RoamApp.openAttraction(5));
await page.waitForSelector('#sheet[open] .visit-history');
await page.locator('.visit-history [data-action="delete-visit"]').click();
await page.waitForSelector('#confirm[open]');
check('删除记录弹出确认框', (await page.locator('#confirm-title').textContent()) === '删除这条入园记录？');
const cgeo = await page.evaluate(() => { const r = document.querySelector('#confirm .confirm-inner').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, vw: innerWidth, vh: innerHeight, w: Math.round(r.width) }; });
check('桌面确认框水平垂直居中', Math.abs(cgeo.cx - cgeo.vw / 2) <= 2 && Math.abs(cgeo.cy - cgeo.vh / 2) <= 2, JSON.stringify(cgeo));
const confirmFolio = await page.evaluate(() => {
  const inner = document.querySelector('#confirm .confirm-inner');
  const mark = inner ? inner.querySelector('.confirm-mark') : null;
  const mcs = mark ? getComputedStyle(mark) : null;
  const mr = mark ? mark.getBoundingClientRect() : null;
  const dcs = inner ? getComputedStyle(inner) : null;
  return {
    folio: !!inner && inner.classList.contains('confirm-inner--folio'),
    title: document.querySelector('#confirm-title') ? document.querySelector('#confirm-title').textContent : '',
    markText: mark ? mark.textContent : '',
    markRadius: mcs ? parseFloat(mcs.borderTopLeftRadius) : 99,
    markW: mr ? Math.round(mr.width) : 0,
    markH: mr ? Math.round(mr.height) : 0,
    markDisplay: mcs ? mcs.display : '',
    cancelFocus: !!inner && document.activeElement === inner.querySelector('[data-confirm-cancel]'),
    topBorder: dcs ? parseFloat(dcs.borderTopWidth) : 0
  };
});
check('确认框带 .confirm-inner--folio、印章为小圆角（≤4px）且默认聚焦取消按钮', confirmFolio.folio && confirmFolio.title === '删除这条入园记录？' && confirmFolio.markText === '删' && confirmFolio.markRadius <= 4 && confirmFolio.markW >= 32 && confirmFolio.markH >= 32 && confirmFolio.markDisplay === 'grid' && confirmFolio.cancelFocus && confirmFolio.topBorder >= 1, JSON.stringify(confirmFolio));
await screenshotRetry(page, { path: path.join(SHOTS, 'desktop-confirm.png'), fullPage: false });
await page.mouse.click(12, 12);
await page.waitForSelector('#confirm', { state: 'hidden' });
await settle(100);
check('点击确认框外空白可关闭且不改记录', (await page.evaluate(() => RoamApp.state.visits.length === 1 && !document.querySelector('#confirm').open)));
await page.locator('.visit-history [data-action="delete-visit"]').click();
await page.waitForSelector('#confirm[open]');
await page.locator('#confirm [data-confirm-cancel]').click();
await page.waitForSelector('#confirm', { state: 'hidden' });
await settle();
check('取消删除后记录仍在', (await page.evaluate(() => RoamApp.state.visits.length)) === 1);
await page.locator('.visit-history [data-action="delete-visit"]').click();
await page.waitForSelector('#confirm[open]');
await page.locator('#confirm [data-confirm-ok]').click();
await page.waitForSelector('#log-visit-form');
check('确认删除后记录清零且恢复打卡表单', (await page.evaluate(() => RoamApp.state.visits.length)) === 0 && (await page.locator('#usage-heading').textContent()) === '还剩 1 次');
await page.fill('#log-visit-note', XSS_NOTE);
await page.locator('#log-visit-form button[type="submit"]').click();
await page.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '已用完');
check('再次打卡成功（1 条记录）', (await page.evaluate(() => RoamApp.state.visits.length)) === 1);
// Esc 关闭弹层
await page.keyboard.press('Escape');
await page.waitForSelector('#sheet', { state: 'hidden' });
check('Esc 可关闭景点详情', !(await page.locator('#sheet').evaluate(el => el.open)));
check('弹层关闭后解除滚动锁定', !(await page.locator('body').evaluate(el => el.classList.contains('sheet-open'))));

// —— 行程编辑器：校验、按偏好挑 3 处、排序/移除/勾选、转义 ——
await page.locator('.spine-nav [data-nav="trips"]').click();
await page.waitForSelector('.routes-section');
const tripsHead = await page.evaluate(() => {
  const head = document.querySelector('.page-head');
  const kicker = head ? head.querySelector('.page-kicker') : null;
  const title = head ? head.querySelector('.page-title') : null;
  const lead = head ? head.querySelector('.page-lead') : null;
  const action = head ? head.querySelector('.page-head-aside [data-action="new-plan"]') : null;
  const routeBtns = [...document.querySelectorAll('.route-card .btn')];
  const routeCards = [...document.querySelectorAll('.route-card')].map(el => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; });
  const overlap = routeCards.some((a, i) => routeCards.some((b, j) => j > i && !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)));
  const ks = kicker ? getComputedStyle(kicker) : null;
  return {
    kicker: kicker ? kicker.textContent.trim() : '',
    title: title ? title.textContent.trim() : '',
    lead: lead ? lead.innerText.trim() : '',
    actionH: action ? Math.round(action.getBoundingClientRect().height) : 0,
    kickerStyle: { fontSize: ks ? ks.fontSize : '', letterSpacing: ks ? ks.letterSpacing : '' },
    plansSection: !!document.querySelector('.plans-section'),
    routesSection: !!document.querySelector('.routes-section'),
    routeBtnsOk: routeBtns.length === 8 && routeBtns.every(b => b.getBoundingClientRect().height >= 44),
    overlap: overlap,
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth
  };
});
check('行程页页头册号为「第 02 册 · 行程手帖」，标题/导语/主动作齐全且无横向溢出', tripsHead.kicker === '第 02 册 · 行程手帖' && tripsHead.title.includes('行程手帖') && tripsHead.lead.length > 10 && tripsHead.actionH >= 44 && tripsHead.sw <= tripsHead.cw + 1, JSON.stringify(tripsHead));
check('行程页册号与 hero-kicker 字体字距统一，保留 .plans-section/.routes-section 且按钮 ≥44px、卡片不重叠', tripsHead.kickerStyle.fontSize === homeGrammar.kickerStyle.fontSize && tripsHead.kickerStyle.letterSpacing === homeGrammar.kickerStyle.letterSpacing && tripsHead.plansSection && tripsHead.routesSection && tripsHead.routeBtnsOk && !tripsHead.overlap, JSON.stringify(tripsHead));
check('行程页空态 + 8 条灵感路线', (await page.locator('.empty-state--plans').count()) === 1 && (await page.locator('.route-card').count()) === 8);
await noOverflow('桌面行程页（空）');
await shot('desktop-trips-empty.png');

await page.locator('.page-head [data-action="new-plan"]').click();
await page.waitForSelector('#sheet[open] #plan-editor-form');
const editorFolio = await page.evaluate(() => {
  const inner = document.querySelector('#sheet .sheet-inner');
  const head = inner ? inner.querySelector('.sheet-head') : null;
  const cs = head ? getComputedStyle(head) : null;
  const close = inner ? inner.querySelector('.sheet-close') : null;
  const title = inner ? inner.querySelector('#sheet-title') : null;
  const ics = inner ? getComputedStyle(inner) : null;
  return {
    folio: !!inner && inner.classList.contains('sheet-inner--folio'),
    wide: !!inner && inner.classList.contains('sheet-inner--wide'),
    headLineStyle: cs ? cs.borderBottomStyle : '',
    headLineWidth: cs ? parseFloat(cs.borderBottomWidth) : 0,
    title: title ? title.textContent : '',
    closeFocus: !!close && document.activeElement === close,
    closeH: close ? Math.round(close.getBoundingClientRect().height) : 0,
    radius: ics ? parseFloat(ics.borderTopLeftRadius) : 99
  };
});
check('新建行程弹层带 .sheet-inner--folio、.sheet-head 实线（≥1px），标题/关闭焦点与圆角保留', editorFolio.folio && editorFolio.wide && editorFolio.headLineStyle === 'solid' && editorFolio.headLineWidth >= 1 && editorFolio.title === '写一条新行程' && editorFolio.closeFocus && editorFolio.closeH >= 44 && editorFolio.radius <= 4, JSON.stringify(editorFolio));
check('新建行程弹层默认日期为下周六', (await page.locator('#editor-date').inputValue()) === nextSat, `实际 ${await page.locator('#editor-date').inputValue()}`);
check('新建行程候选为西安全部 66 处（含 18 处免费 + 16 处付费参考地点）', (await page.locator('#editor-picker-count').textContent()) === '共 66 处', await page.locator('#editor-picker-count').textContent());
// 校验：名称为空
await page.locator('#plan-editor-form button[type="submit"]').click();
check('保存校验：名称为空报错', (await page.locator('#editor-error').innerText()).includes('请填写行程名称'));
// 校验：无景点
await page.fill('#editor-title', '周六亲子小环线');
check('输入行程名称后错误提示自动清除', await page.locator('#editor-error').evaluate(el => el.hidden));
await page.locator('#plan-editor-form button[type="submit"]').click();
check('保存校验：未选景点报错', (await page.locator('#editor-error').innerText()).includes('至少添加一处景点'));
await page.selectOption('#editor-category', '亲子乐园'); await settle();
check('切换偏好类别后候选为 8 处', (await page.locator('#editor-picker-count').textContent()) === '共 8 处', await page.locator('#editor-picker-count').textContent());
await page.locator('[data-action="pick-for-me"]').click(); await settle();
let selNames = await page.locator('#editor-selected-list .selected-item strong').allInnerTexts();
check('按偏好挑 3 处（跳过已用尽的秦岭野生动物园）：恐龙世界大冒险 / 鲁班奇幻乐园 / 幻太奇海洋馆', JSON.stringify(selNames) === JSON.stringify(['恐龙世界大冒险', '鲁班奇幻乐园', '幻太奇海洋馆']), selNames.join(' > '));
check('已选计数为 3', (await page.locator('#editor-selected-count').textContent()) === '共 3 处');
check('候选复选框同步勾选 3 个', (await page.locator('#editor-picker-list input:checked').count()) === 3);
check('已用尽景点在候选中禁用', await page.locator('#editor-picker-list input[value="5"]').isDisabled());
// 移动：第一处下移 → 第二处上移复原
await page.locator('#editor-selected-list [data-action="editor-move"][data-index="0"][data-dir="1"]').click();
selNames = await page.locator('#editor-selected-list .selected-item strong').allInnerTexts();
check('下移第一处后顺序变化', JSON.stringify(selNames) === JSON.stringify(['鲁班奇幻乐园', '恐龙世界大冒险', '幻太奇海洋馆']), selNames.join(' > '));
await page.locator('#editor-selected-list [data-action="editor-move"][data-index="1"][data-dir="-1"]').click();
selNames = await page.locator('#editor-selected-list .selected-item strong').allInnerTexts();
check('上移复原顺序', JSON.stringify(selNames) === JSON.stringify(['恐龙世界大冒险', '鲁班奇幻乐园', '幻太奇海洋馆']));
// 移除第二处（鲁班），再从候选勾回，再上移复原
await page.locator('#editor-selected-list [data-action="editor-remove"][data-index="1"]').click();
selNames = await page.locator('#editor-selected-list .selected-item strong').allInnerTexts();
check('移除一处后剩 2 处', JSON.stringify(selNames) === JSON.stringify(['恐龙世界大冒险', '幻太奇海洋馆']), selNames.join(' > '));
await page.locator('#editor-picker-list .pick-option:has(input[data-editor-check][value="74"])').click(); await settle();
selNames = await page.locator('#editor-selected-list .selected-item strong').allInnerTexts();
check('候选勾选可重新加入（追加到末尾）', JSON.stringify(selNames) === JSON.stringify(['恐龙世界大冒险', '幻太奇海洋馆', '鲁班奇幻乐园']), selNames.join(' > '));
const dragItems = page.locator('#editor-selected-list .selected-item');
const dragLast = await dragItems.nth(2).boundingBox();
const dragMid = await dragItems.nth(1).boundingBox();
await page.mouse.move(dragLast.x + 18, dragLast.y + dragLast.height / 2);
await page.mouse.down();
await page.mouse.move(dragLast.x + 18, dragMid.y + 2, { steps: 8 });
await page.mouse.up();
await settle(120);
selNames = await page.locator('#editor-selected-list .selected-item strong').allInnerTexts();
const dragFocus = await page.evaluate(() => { const a = document.activeElement; return { inList: !!(a && a.closest && a.closest('#editor-selected-list')), action: a ? a.getAttribute('data-action') : '' }; });
check('拖拽排序将第三处拖到第二处恢复偏好顺序，焦点回到已选列表操作按钮', JSON.stringify(selNames) === JSON.stringify(['恐龙世界大冒险', '鲁班奇幻乐园', '幻太奇海洋馆']) && dragFocus.inList && dragFocus.action === 'editor-move', JSON.stringify({ names: selNames, focus: dragFocus }));
// 候选搜索
await page.fill('#editor-picker-search', '海洋'); await settle();
check('候选搜索「海洋」缩小到 1 处', (await page.locator('#editor-picker-list .pick-option').count()) === 1, (await page.locator('#editor-picker-count').textContent()));
await page.fill('#editor-picker-search', ''); await settle();
check('清空候选搜索恢复 8 处', (await page.locator('#editor-picker-list .pick-option').count()) === 8);

const XSS_TITLE = '<b>周末"亲子"</b>';
const XSS_PLAN_NOTE = '<script>window.__xss2=1</script> 带娃看动物';
await page.fill('#editor-title', XSS_TITLE);
await page.fill('#editor-note', XSS_PLAN_NOTE); await settle();
check('行程备注字数计数更新', (await page.locator('#editor-note-count').textContent()) === `${XSS_PLAN_NOTE.length}/120`);
await page.waitForTimeout(250);
await shot('desktop-editor.png', { fullPage: false });
await page.locator('#plan-editor-form button[type="submit"]').click();
await page.waitForSelector('.plan-card.is-highlight');
check('保存后跳到 #/trips', (await page.evaluate(() => location.hash)) === '#/trips');
const p1 = await page.evaluate(() => RoamApp.state.plans[0]);
check('行程已保存：名称/日期/备注原样存储', p1.title === XSS_TITLE && p1.date === nextSat && p1.note === XSS_PLAN_NOTE && JSON.stringify(p1.stops) === '[76,74,11]', JSON.stringify(p1));
check('保存后新卡片高亮', (await page.locator('.plan-card.is-highlight').count()) === 1);
await page.waitForFunction(() => document.activeElement && document.activeElement.matches('.plan-card.is-highlight'));
check('保存后焦点落在高亮行程卡片上（而非卡片内删除按钮）', await page.evaluate(() => document.activeElement.matches('.plan-card.is-highlight') && document.activeElement.tagName === 'ARTICLE'));
check('卡片标题以文本转义显示', (await page.locator('.plan-title').textContent()) === XSS_TITLE && (await page.locator('.plan-title b').count()) === 0);
check('卡片备注以文本转义显示且脚本未执行', (await page.locator('.plan-note').textContent()) === XSS_PLAN_NOTE && (await page.evaluate(() => window.__xss2)) === undefined);
const cardText = await page.locator('.plan-card').innerText();
check('卡片展示 3 处景点与预计省钱', cardText.includes('恐龙世界大冒险') && cardText.includes('鲁班奇幻乐园') && cardText.includes('幻太奇海洋馆') && cardText.includes('¥218'));
const urgentExpected = await page.evaluate(({ today, nextSat }) => RoamCore.addDays(today, 1) === nextSat, { today, nextSat });
const urgentCount = await page.locator('.plan-card .res-badge--urgent').count();
check('卡片提示预约状态（下周六：按当天日期倒推预约截止提醒）', urgentCount === (urgentExpected ? 1 : 0) && (await page.locator('.plan-card .res-badge').count()) === 3 && (urgentExpected ? cardText.includes('今天必须约') : (cardText.includes('来得及') && cardText.includes('最晚 ' + (await page.evaluate((d) => RoamCore.addDays(d, -1), nextSat)) + ' 预约'))), cardText.replace(/\n/g, ' | ').slice(0, 320));
await noOverflow('桌面行程页（含行程）');
await shot('desktop-trips.png');
await page.waitForFunction(() => document.querySelectorAll('.plan-card.is-highlight').length === 0, null, { timeout: 6000 });
check('高亮 3.2 秒后自动移除', (await page.locator('.plan-card.is-highlight').count()) === 0);

// —— 编辑行程：改到今天 → 预约已过 ——
await page.locator('.plan-card [data-action="edit-plan"]').click();
await page.waitForSelector('#sheet[open] #plan-editor-form');
const editFolio = await page.evaluate(() => {
  const inner = document.querySelector('#sheet .sheet-inner');
  const head = inner ? inner.querySelector('.sheet-head') : null;
  const cs = head ? getComputedStyle(head) : null;
  const close = inner ? inner.querySelector('.sheet-close') : null;
  return {
    folio: !!inner && inner.classList.contains('sheet-inner--folio'),
    headLineStyle: cs ? cs.borderBottomStyle : '',
    headLineWidth: cs ? parseFloat(cs.borderBottomWidth) : 0,
    title: document.querySelector('#sheet-title') ? document.querySelector('#sheet-title').textContent : '',
    closeFocus: !!close && document.activeElement === close
  };
});
check('编辑行程弹层同样使用 .sheet-inner--folio、实线页眉与关闭焦点', editFolio.folio && editFolio.headLineStyle === 'solid' && editFolio.headLineWidth >= 1 && editFolio.title === `编辑「${XSS_TITLE}」` && editFolio.closeFocus, JSON.stringify(editFolio));
check('编辑弹层回填名称与 3 处景点', (await page.locator('#editor-title').inputValue()) === XSS_TITLE && (await page.locator('#editor-selected-list .selected-item').count()) === 3);
check('编辑弹层标题为「编辑…」', (await page.locator('#sheet-title').textContent()) === `编辑「${XSS_TITLE}」`);
await page.fill('#editor-date', today);
await page.locator('#plan-editor-form button[type="submit"]').click();
await page.waitForSelector('#sheet', { state: 'hidden' });
await settle(150);
const cardText2 = await page.locator('.plan-card').innerText();
check('编辑日期为今天后提示 1 处已过预约截止日', cardText2.includes('1 处已过预约截止日') && cardText2.includes('今天出发') && (await page.locator('.plan-card .res-badge--late').count()) === 1, cardText2.replace(/\n/g, ' | ').slice(0, 360));
check('编辑后行程数量仍为 1', (await page.evaluate(() => RoamApp.state.plans.length)) === 1);
check('编辑保存后卡片高亮并聚焦', (await page.locator('.plan-card.is-highlight').count()) === 1);

// —— 详情：加入已有行程 / 新建行程并加入 ——
await page.evaluate(() => RoamApp.openAttraction(7));
await page.waitForSelector('#sheet[open] .plan-add');
const planFold7 = await page.evaluate(() => { const el = document.querySelector('.plan-add'); const f = document.querySelector('#add-to-plan-form'); return { open: el?.hasAttribute('open') || false, formVisible: f ? (f.checkVisibility ? f.checkVisibility() : f.getClientRects().length > 0) : false, summary: el?.querySelector('summary')?.innerText || '' }; });
check('新开景点详情的加入行程默认收起', planFold7.open === false && planFold7.formVisible === false && planFold7.summary.includes('加入行程'), JSON.stringify(planFold7));
await page.locator('.plan-add summary').focus();
check('加入行程摘要可用键盘聚焦', (await page.evaluate(() => document.activeElement?.tagName)) === 'SUMMARY');
await page.keyboard.press('Enter'); await settle();
await page.waitForSelector('#sheet[open] #add-to-plan-form');
check('未用完景点详情显示打卡表单与加入行程', (await page.locator('#log-visit-form').count()) === 1 && (await page.locator('#add-to-plan-form').count()) === 1);
const planOptions = await page.locator('#plan-add-existing option').allInnerTexts();
check('加入已有行程下拉含当前未来行程', planOptions.length === 1 && planOptions[0].includes('周末"亲子"'), planOptions.join(' / '));
await page.locator('#add-to-plan-form button[type="submit"]').click();
await page.waitForFunction(() => RoamApp.state.plans[0].stops.length === 4);
check('已把太平国家森林公园加入已有行程', JSON.stringify(await page.evaluate(() => RoamApp.state.plans[0].stops)) === '[76,74,11,7]');
check('加入行程重渲染后折叠区仍展开', (await page.locator('.plan-add').getAttribute('open')) !== null && (await page.locator('#add-to-plan-form').isVisible()));
// 同一景点再次加入应拒绝
await page.locator('#add-to-plan-form button[type="submit"]').click(); await settle(120);
check('重复加入同一景点被拒绝（仍 4 处）', (await page.evaluate(() => RoamApp.state.plans[0].stops.length)) === 4);
// 新建行程并加入：先测空名称校验
await page.locator('#new-plan-add-form button[type="submit"]').click();
check('新建并加入：名称为空报错', (await page.locator('#plan-add-error').innerText()).includes('请给新行程起个名字'));
await page.fill('#plan-add-title-input', '<i>夜爬太平</i>');
check('填写新行程名称后错误提示自动清除', await page.locator('#plan-add-error').evaluate(el => el.hidden));
await page.fill('#plan-add-date', nextSat);
await page.locator('#new-plan-add-form button[type="submit"]').click();
await page.waitForFunction(() => RoamApp.state.plans.length === 2);
const p2 = await page.evaluate(() => RoamApp.state.plans[1]);
check('新建行程并加入成功（含 1 处景点，名称转义存储）', p2.title === '<i>夜爬太平</i>' && p2.date === nextSat && JSON.stringify(p2.stops) === '[7]');
await settle(120);
check('新行程名称在详情中安全显示', (await page.locator('.sheet-body').innerText()).includes('<i>夜爬太平</i>'));
await page.keyboard.press('Escape');
await page.waitForSelector('#sheet', { state: 'hidden' });

// —— 路线采用：校验、两日路线拆成两条行程 ——
await page.evaluate(() => RoamApp.setRoute('trips'));
await page.waitForSelector('.route-card');
const beforeAdopt = await page.evaluate(() => RoamApp.state.plans.length);
await page.locator('.route-card [data-action="adopt-route"][data-route-id="yuncheng-two-days"]').click();
await page.waitForSelector('#sheet[open] #route-adopt-form');
const routeFolio = await page.evaluate(() => {
  const inner = document.querySelector('#sheet .sheet-inner');
  const head = inner ? inner.querySelector('.sheet-head') : null;
  const cs = head ? getComputedStyle(head) : null;
  const close = inner ? inner.querySelector('.sheet-close') : null;
  const title = inner ? inner.querySelector('#sheet-title') : null;
  return {
    folio: !!inner && inner.classList.contains('sheet-inner--folio'),
    headLineStyle: cs ? cs.borderBottomStyle : '',
    headLineWidth: cs ? parseFloat(cs.borderBottomWidth) : 0,
    title: title ? title.textContent : '',
    closeFocus: !!close && document.activeElement === close,
    closeH: close ? Math.round(close.getBoundingClientRect().height) : 0
  };
});
check('路线采用弹层带 .sheet-inner--folio、.sheet-head 实线（≥1px），标题/关闭焦点保留', routeFolio.folio && routeFolio.headLineStyle === 'solid' && routeFolio.headLineWidth >= 1 && routeFolio.title === '运城黄河古建两日' && routeFolio.closeFocus && routeFolio.closeH >= 44, JSON.stringify(routeFolio));
check('路线采用弹层展示两日预览', (await page.locator('.preview-day').count()) === 2);
check('采用弹层默认日期为下周六', (await page.locator('#route-date').inputValue()) === nextSat);
await page.fill('#route-title', '');
await page.locator('#route-adopt-form button[type="submit"]').click();
check('路线采用：名称为空报错', (await page.locator('#route-adopt-error').innerText()).includes('请填写行程名称'));
await page.fill('#route-title', '运城两日 <b>慢游</b>');
check('填写路线行程名称后错误提示自动清除', await page.locator('#route-adopt-error').evaluate(el => el.hidden));
await page.fill('#route-note', '第一天鹳雀楼，第二天李家大院；<script>window.__xss3=1</script>');
await settle();
check('路线备注字数计数更新', (await page.locator('#route-note-count').textContent()).endsWith('/120'));
await shot('desktop-route-adopt.png', { fullPage: false });
await page.locator('#route-adopt-form button[type="submit"]').click();
await page.waitForSelector('#sheet', { state: 'hidden' });
await page.waitForFunction((n) => RoamApp.state.plans.length === n, beforeAdopt + 2);
await settle(180);
const p3 = await page.evaluate(() => RoamApp.state.plans[2]);
const p4 = await page.evaluate(() => RoamApp.state.plans[3]);
check('两日路线生成 2 条行程并按天命名', p3.title === '运城两日 <b>慢游</b> · 第一天' && p4.title === '运城两日 <b>慢游</b> · 第二天', `${p3.title} / ${p4.title}`);
check('两日行程日期为下周六与次日', p3.date === nextSat && p4.date === await page.evaluate((d) => RoamCore.addDays(d, 1), nextSat), `${p3.date} / ${p4.date}`);
check('两日行程景点分别是 [21,45] 与 [37,30]', JSON.stringify(p3.stops) === '[21,45]' && JSON.stringify(p4.stops) === '[37,30]');
check('采用后跳到行程页并高亮第一条新行程', (await page.evaluate(() => location.hash)) === '#/trips' && (await page.locator('.plan-card.is-highlight').count()) === 1 && (await page.locator('.plan-card.is-highlight').getAttribute('data-plan-id')) === p3.id);
check('路线备注中的脚本未执行、标题按文本显示', (await page.evaluate(() => window.__xss3)) === undefined && (await page.locator('.plan-title b').count()) === 0 && (await page.locator('.plan-title').allInnerTexts()).includes('运城两日 <b>慢游</b> · 第一天'));
check('行程总数 4 条', (await page.evaluate(() => RoamApp.state.plans.length)) === 4);
// 采用单日路线（默认名称）并取消弹层各一次
await page.waitForFunction(() => !document.querySelector('#toast-region .toast') && document.querySelectorAll('.plan-card.is-highlight').length === 0, null, { timeout: 9000 });
await page.locator('.route-card [data-action="adopt-route"][data-route-id="xian-changan-family"]').click();
await page.waitForSelector('#sheet[open] #route-adopt-form');
await page.locator('#route-adopt-form .sheet-actions [data-action="sheet-close"]').click();
await page.waitForSelector('#sheet', { state: 'hidden' });
await settle(120);
check('取消路线采用不新增行程', (await page.evaluate(() => RoamApp.state.plans.length)) === 4);

// —— 我的行囊：设置、校验、XSS 转义、统计 ——
await page.locator('.spine-nav [data-nav="me"]').click();
await page.waitForSelector('#settings-form');
const meHead = await page.evaluate(() => {
  const head = document.querySelector('.page-head');
  const kicker = head ? head.querySelector('.page-kicker') : null;
  const title = head ? head.querySelector('.page-title') : null;
  const lead = head ? head.querySelector('.page-lead') : null;
  const ks = kicker ? getComputedStyle(kicker) : null;
  const cols = [...document.querySelectorAll('.me-columns > .paper-panel')].map(el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
  const overlap = cols.length >= 2 ? !(cols[0].right <= cols[1].left + 1 || cols[1].right <= cols[0].left + 1 || cols[0].bottom <= cols[1].top + 1 || cols[1].bottom <= cols[0].top + 1) : false;
  const backupBtns = [...document.querySelectorAll('.backup-actions .btn')];
  return {
    kicker: kicker ? kicker.textContent.trim() : '',
    title: title ? title.textContent.trim() : '',
    lead: lead ? lead.innerText.trim() : '',
    kickerStyle: { fontSize: ks ? ks.fontSize : '', letterSpacing: ks ? ks.letterSpacing : '' },
    meColumns: !!document.querySelector('.me-columns'),
    scopePanel: !!document.querySelector('.scope-panel'),
    overlap: overlap,
    buttonsOk: backupBtns.length === 3 && backupBtns.every(b => b.getBoundingClientRect().height >= 44),
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth
  };
});
check('行囊页页头册号为「第 04 册 · 我的行囊」，标题/导语齐全且无横向溢出', meHead.kicker === '第 04 册 · 我的行囊' && meHead.title.includes('我的行囊') && meHead.lead.length > 10 && meHead.sw <= meHead.cw + 1, JSON.stringify(meHead));
check('行囊页册号与 hero-kicker 字体字距统一，保留 .me-columns/.scope-panel 且按钮 ≥44px、卡片不重叠', meHead.kickerStyle.fontSize === homeGrammar.kickerStyle.fontSize && meHead.kickerStyle.letterSpacing === homeGrammar.kickerStyle.letterSpacing && meHead.meColumns && meHead.scopePanel && !meHead.overlap && meHead.buttonsOk, JSON.stringify(meHead));
check('我的行囊页到达', (await page.evaluate(() => location.hash)) === '#/me');
check('行囊备份说明提示备份可能包含家的位置与我的位置', (await page.locator('.backup-notes').innerText()).includes('家的位置与我的位置') && (await page.locator('.backup-notes').innerText()).includes('分享备份前请留意'));
await page.fill('#timeline-search', '野生动物园'); await settle(120);
const tlSearchHit = await page.evaluate(() => ({ count: document.querySelectorAll('#timeline-list .timeline-item').length, text: document.querySelector('#timeline-count')?.textContent || '' }));
await page.fill('#timeline-search', '不存在xyz'); await settle(120);
const tlSearchEmpty = await page.evaluate(() => ({ empty: !!document.querySelector('#timeline-list .empty-state'), clearBtn: !!document.querySelector('#timeline-list [data-action="timeline-clear-filters"]'), text: document.querySelector('#timeline-list')?.innerText || '' }));
await page.locator('#timeline-list [data-action="timeline-clear-filters"]').click(); await settle(120);
await page.selectOption('#timeline-filter', 'free'); await settle(120);
const tlTypeFree = await page.evaluate(() => ({ count: document.querySelectorAll('#timeline-list .timeline-item').length, empty: !!document.querySelector('#timeline-list .empty-state'), value: document.querySelector('#timeline-search')?.value || '', countText: document.querySelector('#timeline-count')?.textContent || '' }));
await page.selectOption('#timeline-filter', 'all'); await settle(120);
check('我的行囊时间线含刚才的入园记录与转义备注；支持关键词搜索、类型筛选与清空筛选', (await page.locator('.timeline-item').count()) === 1 && (await page.locator('.timeline-item .tl-note').innerText()) === XSS_NOTE && (await page.locator('.timeline-item .tl-note img').count()) === 0 && tlSearchHit.count === 1 && tlSearchHit.text === '共 1 条' && tlSearchEmpty.empty && tlSearchEmpty.clearBtn && tlSearchEmpty.text.includes('没有符合条件的记录') && tlTypeFree.count === 0 && tlTypeFree.empty && tlTypeFree.value === '' && tlTypeFree.countText === '显示 0 / 共 1 条', JSON.stringify({ hit: tlSearchHit, empty: tlSearchEmpty, typeFree: tlTypeFree }));

// 地图设置：状态、校验、保存本机覆盖
check('我的行囊含地图设置面板且来源为配置文件', (await page.locator('#me-map-settings').count()) === 1 && (await page.locator('#map-settings-status').getAttribute('data-source')) === 'file' && (await page.locator('#map-settings-status').innerText()).includes('已配置 · 来自本机配置文件'), await page.locator('#map-settings-status').innerText());
check('地图设置两个输入均为密码框且不回显明文', (await page.locator('#map-key').getAttribute('type')) === 'password' && (await page.locator('#map-secret').getAttribute('type')) === 'password' && (await page.locator('#map-key').inputValue()) === '' && (await page.locator('#map-secret').inputValue()) === '' && (await page.locator('#map-key').getAttribute('autocomplete')) === 'off');
check('已有凭据时输入框 placeholder 提示已保存', (await page.locator('#map-key').getAttribute('placeholder')).includes('已保存'), await page.locator('#map-key').getAttribute('placeholder'));
await screenshotRetry(page, { path: path.join(SHOTS, 'desktop-me-map-settings.png'), fullPage: false });
await page.locator('#map-settings-form button[type="submit"]').click();
check('地图设置两项为空提交报错', (await page.locator('#map-settings-error').innerText()).includes('请同时填写 Key 与安全密钥'));
await page.fill('#map-key', 'test-key');
check('填写地图 Key 后错误自动清除', await page.locator('#map-settings-error').evaluate(el => el.hidden));
await page.locator('#map-settings-form button[type="submit"]').click();
check('只填一项仍报错且不写入覆盖', (await page.locator('#map-settings-error').innerText()).includes('请同时填写 Key 与安全密钥') && (await page.evaluate(() => localStorage.getItem('guanzhong-roam-map-v1'))) === null);
await page.fill('#map-secret', 'test-secret');
await page.locator('#map-settings-form button[type="submit"]').click();
await page.waitForFunction(() => document.querySelector('#map-settings-status')?.getAttribute('data-source') === 'override');
await settle(150);
const mapSaved = await page.evaluate(() => { const raw = localStorage.getItem('guanzhong-roam-map-v1'); return { raw: raw ? JSON.parse(raw) : null, statusText: document.querySelector('#map-settings-status').textContent, keyVal: document.querySelector('#map-key').value, secretVal: document.querySelector('#map-secret').value, toast: document.querySelector('#toast-region').innerText, hasClear: !!document.querySelector('[data-action="map-clear-settings"]') }; });
check('保存地图覆盖后写入 localStorage 且状态变为本机设置', mapSaved.raw && mapSaved.raw.key === 'test-key' && mapSaved.raw.securityJsCode === 'test-secret' && mapSaved.statusText.includes('来自本机浏览器设置') && mapSaved.hasClear, JSON.stringify({ key: mapSaved.raw && mapSaved.raw.key, statusText: mapSaved.statusText }));
check('保存后输入框清空不保留明文并提示已保存', mapSaved.keyVal === '' && mapSaved.secretVal === '' && mapSaved.toast.includes('地图设置已保存'), mapSaved.toast.replace(/\n/g, ' | '));
check('localStorage 地图键为测试覆盖值', await page.evaluate(() => localStorage.getItem('guanzhong-roam-map-v1') === JSON.stringify({ key: 'test-key', securityJsCode: 'test-secret' })));

const XSS_NICK = '<b>老张</b><i>x</i>&';
await page.fill('#settings-nickname', XSS_NICK);
await page.fill('#settings-activation', today);
await page.fill('#settings-card-price', '238');
await screenshotRetry(page, { path: path.join(SHOTS, 'desktop-me-form.png'), fullPage: false });
await page.locator('#settings-form button[type="submit"]').click();
await page.waitForFunction(() => RoamApp.state.cardPrice === 238);
await settle(150);
const st2 = await page.evaluate(() => RoamApp.state);
const exp = await page.evaluate((d) => RoamCore.expiryDate(d), today);
check('设置已保存：昵称/激活日/卡价 238', st2.nickname === XSS_NICK && st2.activationDate === today && st2.cardPrice === 238, JSON.stringify({ nickname: st2.nickname, act: st2.activationDate, price: st2.cardPrice }));
check('昵称在 DOM 中按文本转义显示', (await page.locator('.id-name').textContent()) === XSS_NICK && (await page.locator('.id-name b').count()) === 0 && (await page.locator('.id-name i').count()) === 0, await page.locator('.id-name').textContent());
check('到期日 = 激活日 + 364 天', (await page.locator('.id-dates').innerText()).includes(exp));
check('票根显示有效期与新回本率 34%', (await page.locator('.id-status-line').innerText()).includes('剩余') && (await page.locator('.me-columns').count()) === 1);
const meText = await page.locator('#main').innerText();
check('行囊总账按卡价 238 计算', meText.includes('¥80') && meText.includes('34%') && meText.includes('−¥158'), '');
check('设置保存提示 toast', (await page.locator('#toast-region').innerText()).includes('设置已保存'));
const toastInfo = await page.evaluate(() => {
  const region = document.querySelector('#toast-region');
  const t = region ? region.querySelector('.toast') : null;
  return {
    role: region ? region.getAttribute('role') : '',
    live: region ? region.getAttribute('aria-live') : '',
    text: t ? t.textContent : '',
    radius: t ? parseFloat(getComputedStyle(t).borderTopLeftRadius) : 99
  };
});
const toastDelays = await page.evaluate(() => {
  const orig = window.setTimeout; const delays = [];
  window.setTimeout = function (fn, ms) { delays.push(ms); return orig.call(window, fn, ms); };
  try { RoamApp.toast('普通计时测试'); RoamApp.toast('错误计时测试', 'error'); } finally { window.setTimeout = orig; }
  return delays;
});
check('toast 保留 role=status 与文本，呈现为小圆角册页纸签；普通 5000ms、错误 5400ms', toastInfo.role === 'status' && toastInfo.live === 'polite' && toastInfo.text.includes('设置已保存') && toastInfo.radius <= 2 && toastDelays.includes(5000) && toastDelays.includes(5400) && !toastDelays.includes(3400), JSON.stringify({ toastInfo, toastDelays }));
// 设置校验：非法卡价
await page.fill('#settings-card-price', '0.5');
await page.locator('#settings-form button[type="submit"]').click();
check('设置校验：卡价 0.5 也报错（必须 ≥ 1）', (await page.locator('#settings-error').innerText()).includes('卡价请填写 1 到 100000 之间的正数'));
await page.fill('#settings-card-price', '0');
await page.locator('#settings-form button[type="submit"]').click();
check('设置校验：卡价 0 报错', (await page.locator('#settings-error').innerText()).includes('卡价请填写 1 到 100000 之间的正数'));
check('设置校验失败不改状态', (await page.evaluate(() => RoamApp.state.cardPrice)) === 238);
await page.fill('#settings-card-price', '238');
check('修改卡价后设置错误提示自动清除', await page.locator('#settings-error').evaluate(el => el.hidden));
await page.locator('#settings-form button[type="submit"]').click();
await settle(120);
await page.waitForTimeout(300);
await noOverflow('桌面我的行囊');
await shot('desktop-me.png');

// —— 导出备份 ——
const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.locator('.backup-actions [data-action="export-data"]').click()
]);
const suggested = download.suggestedFilename();
const exportPath = path.join(TMP, 'export.json');
await download.saveAs(exportPath);
const exported = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
check('导出文件名含日期', suggested === `关中漫游册-备份-${today}.json`, suggested);
check('导出 JSON 根结构 schemaVersion=1 且标识为 guanzhong-roam', exported.schemaVersion === 1 && exported.app === 'guanzhong-roam' && exported.state && Array.isArray(exported.state.visits), JSON.stringify({ app: exported.app, schemaVersion: exported.schemaVersion }));
check('导出 JSON 带目录版本 catalogVersion=2027.3 与参考版本 referenceVersion=2027.4', exported.catalogVersion === '2027.3' && exported.referenceVersion === '2027.4', String(exported.catalogVersion) + ' / ' + String(exported.referenceVersion));
check('导出内容完整（1 条入园、4 条行程、设置）', exported.state.visits.length === 1 && exported.state.plans.length === 4 && exported.state.nickname === XSS_NICK && exported.state.cardPrice === 238 && exported.state.activationDate === today);
check('导出备份包含位置字段（未设置时为 null）', exported.state.home === null && exported.state.myLocation === null, JSON.stringify({ home: exported.state.home, myLocation: exported.state.myLocation }));
const exportedRaw = fs.readFileSync(exportPath, 'utf8');
check('导出备份不含地图凭据与地图存储键', !exportedRaw.includes('test-key') && !exportedRaw.includes('test-secret') && !exportedRaw.includes('securityJsCode') && !exportedRaw.includes('guanzhong-roam-map-v1'));

// 清除本机填写：取消保留，确认后恢复读取配置文件
await page.locator('#map-settings-form [data-action="map-clear-settings"]').click();
await page.waitForSelector('#confirm[open]');
check('清除本机填写弹出确认框', (await page.locator('#confirm-title').textContent()) === '清除本机填写的地图设置？');
await page.locator('#confirm [data-confirm-cancel]').click();
await page.waitForSelector('#confirm', { state: 'hidden' });
await settle(100);
check('取消清除保留本机覆盖', (await page.evaluate(() => localStorage.getItem('guanzhong-roam-map-v1') !== null)) && (await page.locator('#map-settings-status').getAttribute('data-source')) === 'override');
await page.locator('#map-settings-form [data-action="map-clear-settings"]').click();
await page.waitForSelector('#confirm[open]');
await page.locator('#confirm [data-confirm-ok]').click();
await page.waitForFunction(() => document.querySelector('#map-settings-status')?.getAttribute('data-source') === 'file');
await settle(120);
check('确认清除后恢复读取本机配置文件', (await page.evaluate(() => localStorage.getItem('guanzhong-roam-map-v1'))) === null && (await page.locator('#map-settings-status').innerText()).includes('已配置 · 来自本机配置文件') && (await page.locator('[data-action="map-clear-settings"]').count()) === 0);

// —— 导入：损坏 JSON、非法数据、取消确认、确认替换 ——
const badPath = path.join(TMP, 'bad.json');
fs.writeFileSync(badPath, '{ 这不是 JSON', 'utf8');
await page.locator('#import-file').setInputFiles(badPath);
await page.waitForSelector('.backup-message.is-error');
let msgText = await page.locator('.backup-message').innerText();
check('导入损坏 JSON 失败并保留原状态', msgText.includes('导入失败') && msgText.includes('现有记录没有被改动') && (await page.evaluate(() => { const s = RoamApp.state; return s.visits.length === 1 && s.plans.length === 4 && s.nickname === '<b>老张</b><i>x</i>&'; })), msgText);

const invalidPath = path.join(TMP, 'invalid-limit.json');
fs.writeFileSync(invalidPath, JSON.stringify({ schemaVersion: 1, catalogVersion: '2027.3', state: { visits: [ { id: 'v1', attractionId: 5, date: today, note: '' }, { id: 'v2', attractionId: 5, date: today, note: '' } ], plans: [] } }), 'utf8');
await page.locator('#import-file').setInputFiles(invalidPath);
await page.waitForFunction(() => document.querySelector('.backup-message')?.textContent.includes('次数'));
check('导入超次数据失败并保留原状态', (await page.evaluate(() => { const s = RoamApp.state; return s.visits.length === 1 && s.plans.length === 4; })) && (await page.locator('#confirm').evaluate(el => el.open)) === false, await page.locator('.backup-message').innerText());

const invalidSubsidyPath = path.join(TMP, 'invalid-subsidy-limit.json');
fs.writeFileSync(invalidSubsidyPath, JSON.stringify({ schemaVersion: 1, catalogVersion: '2027.3', state: { visits: [ { id: 'v1', attractionId: 4, date: today, note: '' }, { id: 'v2', attractionId: 4, date: today, note: '' } ], plans: [] } }), 'utf8');
await page.locator('#import-file').setInputFiles(invalidSubsidyPath);
await page.waitForFunction(() => document.querySelector('.backup-message')?.textContent.includes('大唐芙蓉园') && document.querySelector('.backup-message')?.textContent.includes('超过权益上限'));
const subMsg = await page.locator('.backup-message').innerText();
check('导入 1 次补贴票超次数据失败并保留原状态', subMsg.includes('导入失败') && subMsg.includes('大唐芙蓉园') && subMsg.includes('超过权益上限') && (await page.evaluate(() => { const s = RoamApp.state; return s.visits.length === 1 && s.plans.length === 4; })) && (await page.locator('#confirm').evaluate(el => el.open)) === false, subMsg);

const incoming = JSON.parse(JSON.stringify(exported));
incoming.state.nickname = '导入测试';
incoming.state.cardPrice = 200;
incoming.state.visits[0].note = '来自备份的备注';
incoming.state.plans = incoming.state.plans.slice(0, 1);
const goodPath = path.join(TMP, 'good.json');
fs.writeFileSync(goodPath, JSON.stringify(incoming), 'utf8');

await page.locator('#import-file').setInputFiles(goodPath);
await page.waitForSelector('#confirm[open]');
check('已有数据时导入先弹确认框', (await page.locator('#confirm-title').textContent()) === '用这份备份替换当前手帖？');
await page.locator('#confirm [data-confirm-cancel]').click();
await page.waitForFunction(() => document.querySelector('.backup-message')?.textContent.includes('已取消导入'));
await page.waitForSelector('#confirm', { state: 'hidden' });
check('取消导入保留现有状态', (await page.evaluate(() => { const s = RoamApp.state; return s.nickname === '<b>老张</b><i>x</i>&' && s.cardPrice === 238 && s.plans.length === 4; })));

await page.locator('#import-file').setInputFiles(goodPath);
await page.waitForSelector('#confirm[open]');
await page.locator('#confirm [data-confirm-ok]').click();
await page.waitForSelector('.backup-message.is-ok');
await settle(200);
const st3 = await page.evaluate(() => RoamApp.state);
check('确认导入后状态被备份替换', st3.nickname === '导入测试' && st3.cardPrice === 200 && st3.visits.length === 1 && st3.plans.length === 1 && st3.visits[0].note === '来自备份的备注', JSON.stringify({ n: st3.nickname, p: st3.cardPrice, v: st3.visits.length, pl: st3.plans.length }));
check('导入成功提示与页面同步更新', (await page.locator('.backup-message').innerText()).includes('已从备份恢复：1 条入园记录 · 1 条行程') && (await page.locator('.id-name').textContent()) === '导入测试' && (await page.locator('.timeline-item').count()) === 1);
check('导入后 localStorage 同步写入', (await page.evaluate(() => JSON.parse(localStorage.getItem('guanzhong-roam-v1')).nickname)) === '导入测试');
await page.waitForTimeout(300);

// —— 清空：两次确认 ——
await page.locator('.backup-actions [data-action="reset-data"]').click();
await page.waitForSelector('#confirm[open]');
check('清空第一重确认', (await page.locator('#confirm-title').textContent()) === '清空整本手帖？');
await page.locator('#confirm [data-confirm-cancel]').click();
await page.waitForSelector('#confirm', { state: 'hidden' });
await settle(100);
check('第一重取消不清空', (await page.evaluate(() => RoamApp.state.visits.length === 1 && RoamApp.state.plans.length === 1 && RoamApp.state.nickname === '导入测试')));

await page.locator('.backup-actions [data-action="reset-data"]').click();
await page.waitForSelector('#confirm[open]');
await page.locator('#confirm [data-confirm-ok]').click();
await page.waitForFunction(() => document.querySelector('#confirm-title')?.textContent === '再确认一次：永久清空？');
check('清空第二重确认文案', (await page.locator('#confirm-message').innerText()).includes('最后确认'));
await page.locator('#confirm [data-confirm-cancel]').click();
await page.waitForSelector('#confirm', { state: 'hidden' });
await settle(120);
check('第二重取消仍不清空', (await page.evaluate(() => RoamApp.state.visits.length === 1 && RoamApp.state.plans.length === 1)));

await page.locator('.backup-actions [data-action="reset-data"]').click();
await page.waitForSelector('#confirm[open]');
await page.locator('#confirm [data-confirm-ok]').click();
await page.waitForFunction(() => document.querySelector('#confirm-title')?.textContent === '再确认一次：永久清空？');
await page.locator('#confirm [data-confirm-ok]').click();
await page.waitForFunction(() => RoamApp.state.visits.length === 0 && RoamApp.state.plans.length === 0);
await settle(200);
const st4 = await page.evaluate(() => RoamApp.state);
check('两次确认后清空为初始状态', st4.visits.length === 0 && st4.plans.length === 0 && st4.nickname === '' && st4.activationDate === null && st4.cardPrice === 200, JSON.stringify(st4));
check('清空后页面回到未署名与空时间线', (await page.locator('.id-name').textContent()) === '未署名旅人' && (await page.locator('.timeline-panel').innerText()).includes('还没有入园记录'));
check('清空后 localStorage 同步为空状态', (await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('guanzhong-roam-v1')); return s.visits.length === 0 && s.plans.length === 0; })));
// 清空后可再次触发（resetBusy 已复位）
await page.locator('.backup-actions [data-action="reset-data"]').click();
await page.waitForSelector('#confirm[open]');
check('清空后再次点击仍能弹出确认（resetBusy 已释放）', (await page.locator('#confirm-title').textContent()) === '清空整本手帖？');
await page.locator('#confirm [data-confirm-cancel]').click();
await page.waitForSelector('#confirm', { state: 'hidden' });

// —— 本地存储损坏提示 ——
await page.evaluate(() => localStorage.setItem('guanzhong-roam-v1', '{broken json'));
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#settings-form');
check('本地数据损坏时显示横幅提示', (await page.locator('#app-banner').isVisible()) && (await page.locator('#app-banner').innerText()).includes('不是有效的 JSON'), await page.locator('#app-banner').innerText());
check('损坏数据回退为空状态', (await page.evaluate(() => RoamApp.state.visits.length === 0 && RoamApp.state.plans.length === 0)));
await page.locator('.spine-nav [data-nav="home"]').click();
await page.waitForSelector('.home-page');
check('损坏提示在切换页面后仍保留', (await page.locator('#app-banner').isVisible()) && (await page.locator('#app-banner').innerText()).includes('不是有效的 JSON'));

// —— 键盘：“/”聚焦搜索、Esc 关闭、Tab 焦点循环 ——
await page.keyboard.press('/');
await page.waitForFunction(() => location.hash === '#/benefits');
await page.waitForSelector('#benefit-search');
await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'benefit-search');
check('按 / 跳转权益页并聚焦搜索框', (await page.evaluate(() => document.activeElement.id)) === 'benefit-search');
await page.fill('#benefit-search', '城墙'); await settle();
check('搜索「城墙」有结果', (await countRows()) >= 1, `rows=${await countRows()}`);
await page.fill('#benefit-search', '');
await page.locator('.ledger-row').first().click();
await page.waitForSelector('#sheet[open]');
const firstFocus = await page.evaluate(() => document.activeElement && document.activeElement.className);
check('弹层打开后焦点在关闭按钮', String(firstFocus).includes('sheet-close'), String(firstFocus));
// Shift+Tab 从第一个可聚焦元素应循环到最后一个
await page.keyboard.press('Shift+Tab');
const wrapped = await page.evaluate(() => ({ inDialog: !!document.activeElement.closest('#sheet'), tag: document.activeElement.tagName, cls: document.activeElement.className }));
check('弹层内 Shift+Tab 焦点循环不逃出弹层', wrapped.inDialog === true, JSON.stringify(wrapped));
await page.keyboard.press('Escape');
await page.waitForSelector('#sheet', { state: 'hidden' });
const restored = await page.evaluate(() => ({ cls: document.activeElement.className, inLedger: !!document.activeElement.closest('.ledger-row') }));
check('Esc 关闭后焦点回到触发的列表行', restored.inLedger === true, JSON.stringify(restored));
await page.waitForTimeout(600);
await shot('desktop-home-corrupt-banner.png', { fullPage: false });

// —— 离线（Service Worker） ——
await page.evaluate(() => localStorage.removeItem('guanzhong-roam-v1'));
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller);
await page.waitForTimeout(600);
await context.setOffline(true);
let offlineOk = true;
try {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForSelector('.home-page', { timeout: 8000 });
  await page.locator('.spine-nav [data-nav="benefits"]').click();
  await page.waitForSelector('.ledger-row', { timeout: 5000 });
} catch (e) { offlineOk = false; console.log('offline error:', e.message); }
check('Service Worker 下离线刷新与切换页面可用', offlineOk && (await page.locator('.ledger-row').count()) === 213);
check('离线时字体仍可用', await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px "Ma Shan Zheng"') && [...document.fonts].some(f => f.family.includes('ZCOOL') && f.status === 'loaded'); }));
await context.setOffline(false);

check('桌面全流程无 console.error / pageerror / 请求失败', consoleErrors.length === 0, consoleErrors.join(' || '));
await context.close();

// ———————————————————————— 仅保存位置时的导入确认（独立上下文） ————————————————————————
const hctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await hctx.addInitScript(freezeNowScript);
await hctx.addInitScript(mapStubScript);
const hp = await hctx.newPage();
const hErrors = [];
hp.on('console', m => { if (m.type() === 'error') hErrors.push(`[console.error] ${m.text()}`); });
hp.on('pageerror', e => hErrors.push(`[pageerror] ${e.message}`));
await hp.goto(BASE + '#/me', { waitUntil: 'networkidle' });
await hp.waitForSelector('#settings-form');
await hp.evaluate(() => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    activationDate: null, nickname: '', cardPrice: 200, visits: [], plans: [],
    home: { lng: 108.9, lat: 34.2 }, myLocation: null, catalogVersion: '2027.3', referenceVersion: '2027.4'
  }));
});
await hp.reload({ waitUntil: 'networkidle' });
await hp.waitForSelector('#import-file', { state: 'attached' });
const emptyBackupPath = path.join(TMP, 'empty-backup.json');
fs.writeFileSync(emptyBackupPath, JSON.stringify({
  app: 'guanzhong-roam', appName: '关中漫游册', schemaVersion: 1, catalogVersion: '2027.3', referenceVersion: '2027.4',
  state: { activationDate: null, nickname: '', cardPrice: 200, visits: [], plans: [], home: null, myLocation: null }
}), 'utf8');
await hp.locator('#import-file').setInputFiles(emptyBackupPath);
await hp.waitForSelector('#confirm[open]');
const locConfirm = await hp.evaluate(() => ({ title: document.querySelector('#confirm-title')?.textContent || '', msg: document.querySelector('#confirm-message')?.innerText || '' }));
check('只保存了家的位置时导入也先弹确认框（位置也是现有数据）', locConfirm.title === '用这份备份替换当前手帖？' && locConfirm.msg.includes('全部设置、位置、记录与行程'), JSON.stringify(locConfirm));
await hp.locator('#confirm [data-confirm-cancel]').click();
await hp.waitForSelector('#confirm', { state: 'hidden' });
await hp.waitForTimeout(120);
check('取消导入后仅位置状态保持不变', await hp.evaluate(() => { const s = RoamApp.state; return !!(s.home && Math.abs(s.home.lng - 108.9) < 1e-6 && Math.abs(s.home.lat - 34.2) < 1e-6 && s.visits.length === 0); }));
check('仅位置导入确认流程无 console/page 错误', hErrors.length === 0, hErrors.join(' || '));
await hctx.close();

// ———————————————————————— 漫游地图 · 行程地图（独立上下文） ————————————————————————
const tctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
await tctx.addInitScript(freezeNowScript);
await tctx.addInitScript(mapStubScript);
const tp = await tctx.newPage();
const tErrors = [];
const tAmapRequests = [];
tp.on('console', m => { if (m.type() === 'error') tErrors.push(`[console.error] ${m.text()}`); });
tp.on('pageerror', e => tErrors.push(`[pageerror] ${e.message}`));
tp.on('request', r => { if (r.url().includes('webapi.amap.com')) tAmapRequests.push(r.url()); });
const tSettle = async (ms = 140) => tp.waitForTimeout(ms);
const tWaitMap = async (n) => {
  await tp.waitForFunction((expected) => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === expected && document.querySelector('#map-count')?.textContent !== ''; }, n);
  await tSettle(180);
};
await tp.goto(BASE + '#/map', { waitUntil: 'networkidle' });
await tWaitMap(1);
check('直达 #/map 正常就绪且 213 点', (await tp.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 213 && (await tp.evaluate(() => window.__mapStub.maps[0].el && window.__mapStub.maps[0].el.id === 'map-canvas')) && tAmapRequests.length === 0, tAmapRequests.length + ' 个 amap 请求');
const tripMapFilterInit = await tp.evaluate(() => ({ panelHidden: document.querySelector('#map-filter-panel').hidden, expanded: document.querySelector('[data-action="map-filter-toggle"]').getAttribute('aria-expanded'), filtersOpen: RoamApp.mapView.filtersOpen }));
check('行程地图上下文首次进入时筛选面板默认收起', tripMapFilterInit.panelHidden === true && tripMapFilterInit.expanded === 'false' && tripMapFilterInit.filtersOpen === false, JSON.stringify(tripMapFilterInit));

// 无行程空态
await tp.locator('[data-action="map-mode"][data-mode="trips"]').click(); await tSettle();
check('切到行程地图（无行程）显示空态与入口', (await tp.locator('.map-page').getAttribute('data-map-mode')) === 'trips' && (await tp.locator('#map-empty').isVisible()) && (await tp.locator('#map-empty').innerText()).includes('还没有行程可以画在地图上') && (await tp.locator('#map-empty [data-action="go-trips"]').count()) === 1);
const tripEmptyCard = await tp.evaluate(() => {
  const wrap = document.querySelector('#map-empty'); const card = wrap.querySelector('.map-empty-card'); const seal = wrap.querySelector('.empty-seal'); const doc = document.documentElement;
  if (!card) return { card: false };
  const r = card.getBoundingClientRect(); const sr = seal ? seal.getBoundingClientRect() : null;
  return { card: true, sealText: seal ? seal.textContent.trim() : '', sealVisible: !!sr && sr.width > 0 && sr.height > 0, sw: card.scrollWidth, cw: card.clientWidth, left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, docSW: doc.scrollWidth, docCW: doc.clientWidth };
});
check('行程空态使用 .map-empty-card + 印章且不横向溢出', tripEmptyCard.card && tripEmptyCard.sealText === '程' && tripEmptyCard.sealVisible && tripEmptyCard.sw <= tripEmptyCard.cw + 1 && tripEmptyCard.left >= 0 && tripEmptyCard.right <= tripEmptyCard.vw && tripEmptyCard.docSW <= tripEmptyCard.docCW + 1, JSON.stringify(tripEmptyCard));
const noPlanCounts = await tp.evaluate(() => window.__mapStub.activeCounts());
check('无行程时清空权益点与折线，保留 18 环城市边界', noPlanCounts.benefitPins === 0 && noPlanCounts.stopMarkers === 0 && noPlanCounts.polylines === 0 && noPlanCounts.polygons === 18, JSON.stringify(noPlanCounts));
await tp.locator('#map-empty [data-action="go-trips"]').click();
await tp.waitForSelector('.routes-section');
check('空态按钮跳转到行程手帖', (await tp.evaluate(() => location.hash)) === '#/trips');
check('离开地图后地图实例销毁且旧覆盖物清空', await tp.evaluate(() => window.__mapStub.destroyed.length === 1 && window.__mapStub.activeCounts().markers === 0 && window.__mapStub.activeCounts().polylines === 0 && window.__mapStub.activeCounts().polygons === 0 && !document.body.classList.contains('is-map-route')));

// 用 API 打开编辑器并保存两站行程（标题含 XSS）
await tp.evaluate((date) => RoamApp.openPlanEditor(null, { stops: [6, 5], date, title: '<b>地图</b>两站' }), nextSat);
await tp.waitForSelector('#sheet[open] #plan-editor-form');
await tp.locator('#plan-editor-form button[type="submit"]').click();
await tp.waitForSelector('.plan-card.is-highlight');
await tSettle(200);
const tripPlanId = await tp.evaluate(() => RoamApp.state.plans[0].id);
check('两站行程已保存并跳到行程页', (await tp.evaluate(() => RoamApp.state.plans.length)) === 1 && (await tp.evaluate(() => JSON.stringify(RoamApp.state.plans[0].stops))) === '[6,5]');
await tp.locator('.spine-nav [data-nav="map"]').click();
await tp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 2 && document.querySelectorAll('#map-plan-select option').length === 1; });
await tSettle(200);
check('返回地图页进入行程模式并列出该行程', (await tp.locator('.map-page').getAttribute('data-map-mode')) === 'trips' && (await tp.locator('#map-plan-select option').first().textContent()).includes('地图') && (await tp.locator('#map-plan-select option').first().textContent()).includes('2 站'));
const tripState = await tp.evaluate(() => {
  const st = window.__mapStub;
  const stops = st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('map-stop-marker') !== -1).map(m => String(m.content).replace(/<[^>]+>/g, '').trim()).sort();
  const lines = st.activePolylines.filter(p => p.visible).map(p => p.path);
  const polys = st.activePolygons.filter(p => p.visible);
  const fits = st.fitViewCalls.slice(-1)[0];
  const card = document.querySelector('#map-card');
  return { stops, lines, fitCount: fits && fits.count, fitMaxZoom: fits && fits.maxZoom, cardTitle: card.querySelector('.map-card-title')?.textContent, cardText: card.innerText, b: card.querySelectorAll('.map-card-title b').length, xss: window.__mapXss, active: st.activeCounts(), boundaryDefault: polys.length === 18 && polys.every(p => p.strokeColor === '#5E746B' && p.strokeWeight === 1.2 && p.strokeOpacity === 0.38) };
});
check('行程地图显示 2 个编号标记（1、2）', JSON.stringify(tripState.stops) === JSON.stringify(['1', '2']), JSON.stringify(tripState.stops));
check('行程地图只画 1 条 active 示意折线且 path 长度 2', tripState.lines.length === 1 && tripState.lines[0].length === 2 && Math.abs(tripState.lines[0][0][0] - 109.009545) < 1e-6 && Math.abs(tripState.lines[0][1][0] - 108.866715) < 1e-6, JSON.stringify(tripState.lines));
check('行程地图 fitView 使用 marker 数组且保留 18 环默认边界', tripState.fitCount === 2 && tripState.fitMaxZoom === 12 && tripState.active.polygons === 18 && tripState.boundaryDefault, JSON.stringify({ fitCount: tripState.fitCount, fitMaxZoom: tripState.fitMaxZoom, polygons: tripState.active.polygons, boundaryDefault: tripState.boundaryDefault }));
check('行程卡标题按文本转义显示且脚本未执行', tripState.cardTitle === '<b>地图</b>两站' && tripState.b === 0 && tripState.xss === undefined, String(tripState.cardTitle));
check('行程卡显示日期、2 站与示意连线提示', tripState.cardText.includes('2 站') && tripState.cardText.includes('示意连线，非实际导航路线') && tripState.cardText.includes(nextSat), tripState.cardText.replace(/\n/g, ' | ').slice(0, 200));
// 点站点 2 -> 预览
await tp.locator('#map-card [data-action="map-focus-stop"][data-id="5"]').click(); await tSettle(150);
const stop2 = await tp.locator('#map-card').innerText();
check('点击站点 2 显示该站预览与「第 2 站」', stop2.includes('第 2 站') && stop2.includes('秦岭野生动物园') && stop2.includes('免费权益 · 限 1 次 · 还剩 1 次') && stop2.includes('去行程手帖'), stop2.replace(/\n/g, ' | ').slice(0, 260));
check('站点 2 按钮为选中态', (await tp.locator('#map-card [data-action="map-focus-stop"][data-id="5"]').getAttribute('aria-current')) === 'true');
await tp.locator('#map-card [data-action="map-close-card"]').click(); await tSettle(120);
check('关闭站点预览回到行程总览卡（无关闭按钮）', (await tp.locator('#map-card .map-card-title').textContent()) === '<b>地图</b>两站' && (await tp.locator('#map-card [data-action="map-close-card"]').count()) === 0 && (await tp.locator('#map-card [data-action="map-focus-stop"]').count()) === 2);
// 用编号标记点击站点 2
await tp.evaluate(() => window.__mapStub.clickMarker(5)); await tSettle(150);
check('点击编号标记同样打开站点预览', (await tp.locator('#map-card').innerText()).includes('第 2 站'));
const zcTrip = await tp.evaluate(() => window.__mapStub.zoomCenterCalls.slice(-1)[0]);
check('行程站点聚焦到该站坐标', !!zcTrip && Math.abs(zcTrip.center[0] - 108.866715) < 1e-6 && Math.abs(zcTrip.center[1] - 34.047456) < 1e-6, JSON.stringify(zcTrip));
// 去行程手帖 -> 高亮
await tp.locator('#map-card [data-action="go-plan"]').click();
await tp.waitForSelector('.plan-card.is-highlight');
check('行程卡「去行程手帖」跳转并高亮对应行程', (await tp.evaluate(() => location.hash)) === '#/trips' && (await tp.locator('.plan-card.is-highlight').getAttribute('data-plan-id')) === tripPlanId);
check('离开地图后地图实例销毁且旧覆盖物清空（行程）', await tp.evaluate(() => window.__mapStub.destroyed.length === 2 && window.__mapStub.activeCounts().markers === 0 && window.__mapStub.activeCounts().polylines === 0 && window.__mapStub.activeCounts().polygons === 0 && !document.body.classList.contains('is-map-route')));
await tSettle(3500); // 等高亮计时结束

// 新增单站行程并切换
await tp.evaluate((date) => RoamApp.openPlanEditor(null, { stops: [7], date, title: '单站慢游' }), nextSat);
await tp.waitForSelector('#sheet[open] #plan-editor-form');
await tp.locator('#plan-editor-form button[type="submit"]').click();
await tp.waitForSelector('.plan-card.is-highlight');
await tSettle(200);
const secondPlanId = await tp.evaluate(() => RoamApp.state.plans[1].id);
await tp.locator('.spine-nav [data-nav="map"]').click();
await tp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 3 && document.querySelectorAll('#map-plan-select option').length === 2; });
await tSettle(200);
await tp.selectOption('#map-plan-select', secondPlanId); await tSettle(200);
const single = await tp.evaluate(() => {
  const st = window.__mapStub;
  return { counts: st.activeCounts(), stopTexts: st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('map-stop-marker') !== -1).map(m => String(m.content).replace(/<[^>]+>/g, '').trim()), cardText: document.querySelector('#map-card').innerText };
});
check('切换到单站行程：仅 1 个编号标记、无折线、旧覆盖物清理', single.counts.stopMarkers === 1 && single.counts.polylines === 0 && JSON.stringify(single.stopTexts) === JSON.stringify(['1']) && single.cardText.includes('单站慢游') && single.cardText.includes('1 站'), JSON.stringify(single.counts));
await tp.selectOption('#map-plan-select', tripPlanId); await tSettle(200);
check('切回两站行程：恢复 2 个编号标记与 1 条折线', (await tp.evaluate(() => { const c = window.__mapStub.activeCounts(); return c.stopMarkers === 2 && c.polylines === 1; })));
// 切回权益地图
await tp.locator('[data-action="map-mode"][data-mode="benefits"]').click(); await tSettle(200);
const backBenefit = await tp.evaluate(() => { const btn = document.querySelector('[data-action="map-legend-toggle"]'); const wrap = document.querySelector('#map-legend-wrap'); const lg = document.querySelector('#map-legend'); const br = btn ? btn.getBoundingClientRect() : null; return { counts: window.__mapStub.activeCounts(), legendBtn: !!btn && !btn.hidden && getComputedStyle(btn).display !== 'none' && !!br && br.width > 0, legendWrapVisible: !!wrap && !wrap.hidden, legendCollapsed: !!wrap && !wrap.classList.contains('is-open') && Math.round(lg.getBoundingClientRect().height) === 0, legendOpen: RoamApp.mapView.legendOpen, noAttr: !document.querySelector('.map-attribution') }; });
check('切回权益地图：行程覆盖物清空、213 点与图例按钮恢复且默认收起、无归因行', backBenefit.counts.stopMarkers === 0 && backBenefit.counts.polylines === 0 && backBenefit.counts.benefitPins === 213 && backBenefit.legendBtn && backBenefit.legendWrapVisible && backBenefit.legendCollapsed && backBenefit.legendOpen === false && backBenefit.noAttr, JSON.stringify(backBenefit));
await tp.locator('.spine-nav [data-nav="benefits"]').click();
await tp.waitForSelector('.ledger-row');
check('离开地图去权益页：实例销毁、旧标记全部失效', await tp.evaluate(() => window.__mapStub.destroyed.length === 3 && window.__mapStub.activeCounts().markers === 0 && !document.body.classList.contains('is-map-route')));
await tp.locator('.spine-nav [data-nav="map"]').click();
await tp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 4 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
await tSettle(200);
check('再次进入地图新建 1 个实例且无重复覆盖物', (await tp.evaluate(() => { const c = window.__mapStub.activeCounts(); return window.__mapStub.maps.length === 4 && c.benefitPins === 213 && c.stopMarkers === 0; })));
// 切到行程模式后删除选中的行程，再返回地图
await tp.locator('[data-action="map-mode"][data-mode="trips"]').click(); await tSettle(200);
await tp.locator('.spine-nav [data-nav="trips"]').click();
await tp.waitForSelector('.plan-card[data-plan-id="' + tripPlanId + '"]');
await tp.locator('.plan-card[data-plan-id="' + tripPlanId + '"] [data-action="delete-plan"]').click();
await tp.waitForSelector('#confirm[open]');
await tp.locator('#confirm [data-confirm-ok]').click();
await tp.waitForFunction(() => RoamApp.state.plans.length === 1);
await tSettle(150);
await tp.locator('.spine-nav [data-nav="map"]').click();
await tp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 5 && document.querySelectorAll('#map-plan-select option').length === 1; });
await tSettle(200);
check('删除地图选中的行程后返回地图自动退到下一条行程', (await tp.locator('#map-plan-select').inputValue()) === secondPlanId && (await tp.evaluate(() => window.__mapStub.activeCounts().stopMarkers)) === 1 && tErrors.length === 0, tErrors.join(' || '));
await tp.locator('.spine-nav [data-nav="trips"]').click();
await tp.waitForSelector('.plan-card[data-plan-id="' + secondPlanId + '"]');
await tp.locator('.plan-card[data-plan-id="' + secondPlanId + '"] [data-action="delete-plan"]').click();
await tp.waitForSelector('#confirm[open]');
await tp.locator('#confirm [data-confirm-ok]').click();
await tp.waitForFunction(() => RoamApp.state.plans.length === 0);
await tSettle(150);
await tp.locator('.spine-nav [data-nav="map"]').click();
await tp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 6; });
await tSettle(200);
check('删除全部行程后返回地图显示行程空态且无报错', (await tp.locator('#map-empty').isVisible()) && (await tp.locator('#map-empty').innerText()).includes('还没有行程可以画在地图上') && tErrors.length === 0, tErrors.join(' || '));
check('行程地图流程无 console.error / pageerror / 真实高德请求', tErrors.length === 0 && tAmapRequests.length === 0, tErrors.concat(tAmapRequests).join(' || '));
await tctx.close();

// ———————————————————————— 自动定位失败（无保存位置，独立上下文） ————————————————————————
const gctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
await gctx.addInitScript(freezeNowScript);
await gctx.addInitScript(geoMockScript);
await gctx.addInitScript(mapStubScript);
const gp = await gctx.newPage();
const gErrors = [];
gp.on('console', m => { if (m.type() === 'error') gErrors.push(`[console.error] ${m.text()}`); });
gp.on('pageerror', e => gErrors.push(`[pageerror] ${e.message}`));
await gp.goto(BASE, { waitUntil: 'networkidle' });
await gp.waitForSelector('.home-page');
await gp.evaluate(() => { window.__geoMock.mode = 'error'; window.__geoMock.code = 3; });
await gp.locator('.spine-nav [data-nav="map"]').click();
await gp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点' && window.__geoMock.calls === 1 && !RoamApp.mapView.locating; });
await gp.waitForTimeout(120);
const gInfo = await gp.evaluate(() => {
  const locate = document.querySelector('[data-action="map-locate"]');
  const home = document.querySelector('[data-action="map-home-menu"]');
  const st = window.__mapStub;
  return {
    calls: window.__geoMock.calls,
    options: window.__geoMock.lastOptions,
    toast: document.querySelector('#toast-region').innerText,
    myLocation: RoamApp.state.myLocation,
    mePins: st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('map-me-marker') !== -1).length,
    pins: st.activeCounts().benefitPins,
    fits: st.fitViewCalls.length,
    locateDisabled: !!locate && locate.disabled,
    homeDisabled: !!home && home.disabled,
    noPickbar: !document.querySelector('#map-pickbar'),
    noAttr: !document.querySelector('.map-attribution')
  };
});
check('自动实时定位失败（超时）：保留空位置、仅 toast 提示且无地点提示栏/归因行', gInfo.calls === 1 && gInfo.options && gInfo.options.maximumAge === 0 && gInfo.toast.includes('获取当前位置超时') && gInfo.toast.includes('未设置我的位置') && gInfo.myLocation === null && gInfo.mePins === 0 && gInfo.pins === 213 && gInfo.fits === 1 && gInfo.locateDisabled && !gInfo.homeDisabled && gInfo.noPickbar && gInfo.noAttr, JSON.stringify(gInfo));
await gp.locator('[data-action="map-home-menu"]').click(); await gp.waitForTimeout(100);
const gMenu = await gp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const q = (a) => menu.querySelector('[data-action="' + a + '"]');
  return { open: RoamApp.mapView.homeMenuOpen === true && !menu.hidden, pick: !!q('map-home-pick') && !q('map-home-pick').disabled, fromMeDisabled: !!q('map-home-from-me') && q('map-home-from-me').disabled, clearDisabled: !!q('map-home-clear') && q('map-home-clear').disabled };
});
check('家菜单：无定位/无家时地图选点可用，用当前位置与清除家禁用', gMenu.open && gMenu.pick && gMenu.fromMeDisabled && gMenu.clearDisabled, JSON.stringify(gMenu));
await gp.evaluate(() => window.__mapStub.clickMap()); await gp.waitForTimeout(100);
const gMenuClosed = await gp.evaluate(() => ({ open: RoamApp.mapView.homeMenuOpen, hidden: document.querySelector('#map-home-menu').hidden }));
check('点击地图空白关闭家菜单', gMenuClosed.open === false && gMenuClosed.hidden === true, JSON.stringify(gMenuClosed));
check('自动定位失败流程无 console/page 错误', gErrors.length === 0, gErrors.join(' || '));
await gctx.close();

// ———————————————————————— 地点、定位与推荐月份展示（独立上下文，固定 2026-12-19） ————————————————————————
const pctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
await pctx.addInitScript(freezeNowScript);
await pctx.addInitScript(geoMockScript);
await pctx.addInitScript(mapStubScript);
const pp = await pctx.newPage();
const pErrors = [];
pp.on('console', m => { if (m.type() === 'error') pErrors.push(`[console.error] ${m.text()}`); });
pp.on('pageerror', e => pErrors.push(`[pageerror] ${e.message}`));
const pSettle = async (ms = 140) => pp.waitForTimeout(ms);
const pWaitMap = async (n = 1) => {
  await pp.waitForFunction((expected) => {
    const l = document.querySelector('#map-loading');
    return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === expected && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点';
  }, n);
  await pSettle(180);
};
const pMapAudit = async () => pp.evaluate(() => {
  const st = window.__mapStub;
  const active = st.activeMarkers.filter(m => m.visible);
  const pins = active.filter(m => String(m.content).indexOf('class="map-pin ') !== -1);
  const place = (needle) => active.filter(m => String(m.content).indexOf(needle) !== -1).map(m => ({
    position: m.position, z: m.zIndex, ox: m.offset && m.offset.x, oy: m.offset && m.offset.y, content: String(m.content)
  }));
  const pin = (id) => {
    const m = pins.find(x => x.extData && String(x.extData.attractionId) === String(id));
    if (!m) return null;
    const html = String(m.content);
    return { html: html, z: m.zIndex, ox: m.offset && m.offset.x, oy: m.offset && m.offset.y, dist: (html.match(/map-pin-dist">([^<]+)</) || [])[1] || null };
  };
  return {
    counts: st.activeCounts(),
    clusterCalls: st.clusters.length,
    home: place('map-home-marker'),
    me: place('map-me-marker'),
    distCount: pins.filter(m => String(m.content).indexOf('map-pin-dist') !== -1).length,
    seasonPins: pins.filter(m => String(m.content).indexOf('is-season') !== -1).length,
    pin6: pin(6), pin47: pin(47), pin98: pin(98), pin24: pin(24), pin72: pin(72), pin10: pin(10),
    pickMode: RoamApp.mapView.pickMode,
    locating: RoamApp.mapView.locating,
    homeMenuOpen: RoamApp.mapView.homeMenuOpen,
    state: { home: RoamApp.state.home, myLocation: RoamApp.state.myLocation, visits: RoamApp.state.visits.length }
  };
});

await pp.goto(BASE + '#/map', { waitUntil: 'networkidle' });
await pp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点' && window.__geoMock.calls === 1 && RoamApp.state.myLocation && !RoamApp.mapView.locating; });
await pWaitMap(1);
let pm = await pMapAudit();
const geoInfo = await pp.evaluate(() => ({
  mock: { calls: window.__geoMock.calls, lastOptions: window.__geoMock.lastOptions, overrideError: window.__geoMock.overrideError || null },
  zc: window.__mapStub.zoomCenterCalls.slice(-1)[0],
  stored: JSON.parse(localStorage.getItem('guanzhong-roam-v1')),
  locateDisabled: document.querySelector('[data-action="map-locate"]').disabled,
  toast: document.querySelector('#toast-region').innerText,
  noPickbar: !document.querySelector('#map-pickbar'),
  noAttr: !document.querySelector('.map-attribution')
}));
check('进入地图自动调用实时定位（高精度、10 秒超时、maximumAge 0）', geoInfo.mock.calls === 1 && geoInfo.mock.lastOptions && geoInfo.mock.lastOptions.enableHighAccuracy === true && geoInfo.mock.lastOptions.timeout === 10000 && geoInfo.mock.lastOptions.maximumAge === 0, JSON.stringify(geoInfo.mock));
check('自动定位成功：WGS-84 换算为 GCJ-02 写入状态并持久化，不弹成功 toast', JSON.stringify(pm.state.myLocation) === JSON.stringify({ lng: 108.944426, lat: 34.340018 }) && JSON.stringify(geoInfo.stored.myLocation) === JSON.stringify(pm.state.myLocation) && !geoInfo.toast.includes('已定位到当前位置'), JSON.stringify({ s: pm.state.myLocation, stored: geoInfo.stored.myLocation, toast: geoInfo.toast }));
check('自动定位后出现「我」的标记（蓝点 + 我 标签，zIndex 141）', pm.me.length === 1 && JSON.stringify(pm.me[0].position) === JSON.stringify([108.944426, 34.340018]) && pm.me[0].ox === -12 && pm.me[0].oy === -12 && pm.me[0].z === 141 && pm.me[0].content.includes('map-me-dot') && pm.me[0].content.includes('map-me-label') && pm.me[0].content.includes('>我<'), JSON.stringify(pm.me.map(x => ({ p: x.position, z: x.z }))));
check('进入地图自动把视角移到定位（缩放不低于 10），且无提示栏/归因行', !!geoInfo.zc && geoInfo.zc.zoom >= 10 && Math.abs(geoInfo.zc.center[0] - 108.944426) < 1e-6 && Math.abs(geoInfo.zc.center[1] - 34.340018) < 1e-6 && geoInfo.noPickbar && geoInfo.noAttr && !geoInfo.locateDisabled, JSON.stringify({ zc: geoInfo.zc, locateDisabled: geoInfo.locateDisabled }));
check('地点流程初始：无家、无距离标签、213 图钉无聚合、97 项本月高亮', pm.counts.benefitPins === 213 && pm.clusterCalls === 0 && pm.home.length === 0 && pm.distCount === 0 && pm.state.home === null && pm.seasonPins === 97, JSON.stringify({ counts: pm.counts, home: pm.home.length, me: pm.me.length, dist: pm.distCount, month: pm.seasonPins }));

// 「我的位置」按钮只把视角移回定位，不再重新请求定位
const locateBefore = await pp.evaluate(() => ({ calls: window.__geoMock.calls, zc: window.__mapStub.zoomCenterCalls.length }));
await pp.locator('[data-action="map-locate"]').click(); await pSettle(140);
const locateAfter = await pp.evaluate(() => ({
  calls: window.__geoMock.calls,
  zcCount: window.__mapStub.zoomCenterCalls.length,
  zc: window.__mapStub.zoomCenterCalls.slice(-1)[0],
  disabled: document.querySelector('[data-action="map-locate"]').disabled
}));
check('点击「我的位置」只回中到定位点，不再次调用浏览器定位', locateAfter.calls === locateBefore.calls && locateAfter.zcCount === locateBefore.zc + 1 && !!locateAfter.zc && locateAfter.zc.zoom >= 10 && Math.abs(locateAfter.zc.center[0] - 108.944426) < 1e-6 && Math.abs(locateAfter.zc.center[1] - 34.340018) < 1e-6 && !locateAfter.disabled, JSON.stringify({ before: locateBefore, after: locateAfter }));

// 家菜单：开合、禁用态、点选模式、图钉仍开预览卡、无效坐标、空白设家
await pp.locator('[data-action="map-home-menu"]').click(); await pSettle(100);
const homeMenuOpen = await pp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const q = (a) => menu.querySelector('[data-action="' + a + '"]');
  const btn = document.querySelector('[data-action="map-home-menu"]');
  return {
    open: RoamApp.mapView.homeMenuOpen === true && !menu.hidden,
    btnExpanded: btn.getAttribute('aria-expanded'),
    text: btn.innerText.trim(),
    label: btn.getAttribute('aria-label'),
    title: btn.title,
    iconCount: btn.querySelectorAll('svg').length,
    spanCount: btn.querySelectorAll('span').length,
    menuText: menu.innerText,
    pick: !!q('map-home-pick') && !q('map-home-pick').disabled,
    fromMe: !!q('map-home-from-me') && !q('map-home-from-me').disabled,
    clearDisabled: !!q('map-home-clear') && q('map-home-clear').disabled
  };
});
check('家图标按钮弹出菜单：纯图标、aria-label/title 为设置家，地图选点/用当前位置可用，清除家禁用', homeMenuOpen.open && homeMenuOpen.btnExpanded === 'true' && homeMenuOpen.text === '' && homeMenuOpen.label === '设置家' && homeMenuOpen.title === '设置家' && homeMenuOpen.iconCount === 1 && homeMenuOpen.spanCount === 0 && homeMenuOpen.pick && homeMenuOpen.fromMe && homeMenuOpen.clearDisabled && homeMenuOpen.menuText.includes('在地图上选点') && !homeMenuOpen.menuText.includes('清除我的位置'), JSON.stringify(homeMenuOpen));
await pp.evaluate(() => window.__mapStub.clickMap()); await pSettle(100);
const homeMenuOutside = await pp.evaluate(() => ({ open: RoamApp.mapView.homeMenuOpen, hidden: document.querySelector('#map-home-menu').hidden }));
check('点击地图空白关闭家菜单', homeMenuOutside.open === false && homeMenuOutside.hidden === true, JSON.stringify(homeMenuOutside));
await pp.locator('[data-action="map-home-menu"]').click(); await pSettle(80);
await pp.locator('#map-home-menu [data-action="map-home-pick"]').click(); await pSettle(100);
const pickState = await pp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const btn = document.querySelector('[data-action="map-home-menu"]');
  return {
    pickMode: RoamApp.mapView.pickMode,
    pressed: btn.getAttribute('aria-pressed'),
    active: btn.classList.contains('is-active'),
    btnText: btn.innerText.trim(),
    btnLabel: btn.getAttribute('aria-label'),
    btnTitle: btn.title,
    btnSpans: btn.querySelectorAll('span').length,
    menuHidden: menu.hidden,
    menuText: menu.innerText
  };
});
check('家菜单「在地图上选点」进入点选模式：图标按钮 aria-label/title 变选点设家，菜单显示提示与取消', pickState.pickMode === 'home' && pickState.pressed === 'true' && pickState.active && pickState.btnText === '' && pickState.btnLabel === '选点设家' && pickState.btnTitle === '选点设家' && pickState.btnSpans === 0 && !pickState.menuHidden && pickState.menuText.includes('点击地图空白处设置家的位置') && pickState.menuText.includes('点景点图钉仍可查看预览') && pickState.menuText.includes('取消点选') && pickState.menuText.includes('用当前位置设为家') && pickState.menuText.includes('清除家'), JSON.stringify(pickState));
await pp.evaluate(() => window.__mapStub.clickMarker(6)); await pSettle(160);
const pinPick = await pp.evaluate(() => ({ title: document.querySelector('#map-card .map-card-title')?.textContent, home: RoamApp.state.home, mode: RoamApp.mapView.pickMode, cardHidden: document.querySelector('#map-card').hidden, menuHidden: document.querySelector('#map-home-menu').hidden }));
check('点选模式下点景点图钉仍打开预览卡，不设家也不退出点选', pinPick.title === '翠华山' && !pinPick.cardHidden && pinPick.home === null && pinPick.mode === 'home' && !pinPick.menuHidden, JSON.stringify(pinPick));
await pSettle(380); // 等高德图钉点击防误触时间窗（350ms）过去
await pp.evaluate(() => window.__mapStub.clickMap()); await pSettle(120);
const badClick = await pp.evaluate(() => ({ home: RoamApp.state.home, mode: RoamApp.mapView.pickMode, toast: document.querySelector('#toast-region').innerText, cardTitle: document.querySelector('#map-card .map-card-title')?.textContent, menuText: document.querySelector('#map-home-menu').innerText, noPickbar: !document.querySelector('#map-pickbar') }));
check('点选模式下无有效坐标的点击不设家，toast 提示重试并留在点选模式', badClick.home === null && badClick.mode === 'home' && badClick.toast.includes('没有读到有效的点击位置') && badClick.cardTitle === '翠华山' && badClick.menuText.includes('取消点选') && badClick.noPickbar, JSON.stringify(badClick));
await pp.evaluate(() => window.__mapStub.clickMapAt(109.012345, 34.056789)); await pSettle(200);
pm = await pMapAudit();
const homeSet = await pp.evaluate(() => ({
  toast: document.querySelector('#toast-region').innerText,
  stored: JSON.parse(localStorage.getItem('guanzhong-roam-v1')),
  cardText: document.querySelector('#map-card').innerText,
  cardTitle: document.querySelector('#map-card .map-card-title')?.textContent,
  legend: document.querySelector('#map-legend').textContent,
  menuHidden: document.querySelector('#map-home-menu').hidden,
  btnText: document.querySelector('[data-action="map-home-menu"]').innerText.trim(),
  btnLabel: document.querySelector('[data-action="map-home-menu"]').getAttribute('aria-label'),
  btnTitle: document.querySelector('[data-action="map-home-menu"]').title,
  hasValue: document.querySelector('[data-action="map-home-menu"]').classList.contains('has-value')
}));
check('点选地图空白处设家：写入 GCJ-02 坐标、退出点选并关闭菜单，图标按钮 aria-label/title 变我的家', JSON.stringify(pm.state.home) === JSON.stringify({ lng: 109.012345, lat: 34.056789 }) && pm.pickMode === null && pm.homeMenuOpen === false && homeSet.menuHidden && homeSet.btnText === '' && homeSet.btnLabel === '我的家' && homeSet.btnTitle === '我的家' && homeSet.hasValue && homeSet.toast.includes('已把家的位置设在地图上') && JSON.stringify(homeSet.stored.home) === JSON.stringify(pm.state.home), JSON.stringify({ home: pm.state.home, mode: pm.pickMode, btn: homeSet.btnLabel }));
check('设家后出现「家」印章标记且不占用权益图钉计数', pm.home.length === 1 && JSON.stringify(pm.home[0].position) === JSON.stringify([109.012345, 34.056789]) && pm.home[0].ox === -16 && pm.home[0].oy === -38 && pm.home[0].z === 140 && pm.home[0].content.includes('map-home-seal') && pm.home[0].content.includes('>家<') && pm.counts.benefitPins === 213 && pm.counts.markers === 215, JSON.stringify({ home: pm.home.map(x => ({ p: x.position, z: x.z })), counts: pm.counts }));
const expPin6Dist = await pp.evaluate(() => { const c = window.ROAM_COORDS['6']; return window.RoamCore.formatDistance(window.RoamCore.distanceKm(RoamApp.state.home, c), true); });
check('设家后 213 个图钉显示距家距离标签，数值正确', pm.distCount === 213 && pm.pin6 && pm.pin6.dist === expPin6Dist && /^\d+(\.\d+)?(km|m)$/.test(pm.pin6.dist), JSON.stringify({ n: pm.distCount, got: pm.pin6 && pm.pin6.dist, exp: expPin6Dist }));
check('空白点击设家不关闭已打开的预览卡，卡内距离立即更新', homeSet.cardTitle === '翠华山' && homeSet.cardText.includes('距家约 ') && homeSet.cardText.includes('（直线）') && homeSet.cardText.includes('推荐游玩：4–5、9–10 月'), homeSet.cardText.replace(/\n/g, ' | ').slice(0, 240));
check('设家后图例改为显示距家数字说明', homeSet.legend.includes('图钉下方数字 = 距家直线距离') && !homeSet.legend.includes('设置家后显示'), homeSet.legend.replace(/\n/g, ' | '));

// 刷新后位置与距离仍在，进入地图会再次自动实时定位并回中
await pp.reload({ waitUntil: 'networkidle' });
await pp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 1 && window.__geoMock.calls === 1 && !RoamApp.mapView.locating; });
const focusOnReload = await pp.evaluate(() => { const chip = document.querySelector('.map-focus-chip'); const c = window.__mapStub.activeCounts(); return { count: document.querySelector('#map-count')?.textContent || '', pressed: chip ? chip.getAttribute('aria-pressed') : '', hidden: chip ? chip.hidden : true, text: chip ? chip.textContent.trim() : '', pins: c.benefitPins, focus: RoamApp.mapView.focus }; });
await pp.locator('.map-focus-chip').click();
await pp.waitForFunction(() => document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点');
await pWaitMap(1);
pm = await pMapAudit();
const afterReloadPlace = await pp.evaluate(() => {
  const st = window.__mapStub;
  const pin6 = st.activeMarkers.find(m => m.visible && m.extData && String(m.extData.attractionId) === '6');
  return { pin6: pin6 ? String(pin6.content) : '', menuHidden: document.querySelector('#map-home-menu').hidden, btnText: document.querySelector('[data-action="map-home-menu"]').innerText.trim(), btnLabel: document.querySelector('[data-action="map-home-menu"]').getAttribute('aria-label'), btnTitle: document.querySelector('[data-action="map-home-menu"]').title, geo: window.__geoMock.calls, maxAge: window.__geoMock.lastOptions && window.__geoMock.lastOptions.maximumAge, zc: st.zoomCenterCalls.slice(-1)[0], noPickbar: !document.querySelector('#map-pickbar') };
});
check('刷新后家与我的位置持久化：设家后首次进图默认聚焦本月近家（可点显示全部），图标按钮 aria-label/title 为我的家，再次进入自动实时定位并回中', JSON.stringify(pm.state.home) === JSON.stringify({ lng: 109.012345, lat: 34.056789 }) && JSON.stringify(pm.state.myLocation) === JSON.stringify({ lng: 108.944426, lat: 34.340018 }) && focusOnReload.focus === true && focusOnReload.pressed === 'true' && !focusOnReload.hidden && focusOnReload.text.includes('≤20 km') && focusOnReload.pins > 0 && focusOnReload.pins < 213 && /显示 \d+ \/ 213 处地点/.test(focusOnReload.count) && pm.home.length === 1 && pm.me.length === 1 && pm.distCount === 213 && afterReloadPlace.pin6.includes('map-pin-dist') && afterReloadPlace.menuHidden && afterReloadPlace.btnText === '' && afterReloadPlace.btnLabel === '我的家' && afterReloadPlace.btnTitle === '我的家' && afterReloadPlace.geo === 1 && afterReloadPlace.maxAge === 0 && !!afterReloadPlace.zc && Math.abs(afterReloadPlace.zc.center[0] - 108.944426) < 1e-6 && afterReloadPlace.noPickbar, JSON.stringify({ home: pm.home.length, me: pm.me.length, dist: pm.distCount, focus: focusOnReload, geo: afterReloadPlace.geo, zc: afterReloadPlace.zc }));

// 行程地图仍渲染家/我标记；行程 fitView 只用站点标记
await pp.evaluate((date) => RoamApp.openPlanEditor(null, { stops: [6, 5], date, title: '地点测试行程' }), nextSat);
await pp.waitForSelector('#sheet[open] #plan-editor-form');
await pp.locator('#plan-editor-form button[type="submit"]').click();
await pp.waitForSelector('#sheet', { state: 'hidden' });
await pp.waitForFunction(() => location.hash === '#/trips' && !!document.querySelector('.plan-card.is-highlight'));
await pSettle(200);
await pp.locator('.spine-nav [data-nav="map"]').click();
await pWaitMap(2);
await pp.locator('[data-action="map-mode"][data-mode="trips"]').click(); await pSettle(200);
pm = await pMapAudit();
const tripFit = await pp.evaluate(() => { const f = window.__mapStub.fitViewCalls.slice(-1)[0]; return { count: f.count, allStops: Array.isArray(f.overlays) && f.overlays.every(m => m && m.extData && m.extData.attractionId != null) }; });
check('行程地图保留家/我标记，fitView 只传站点标记', pm.home.length === 1 && pm.me.length === 1 && pm.counts.stopMarkers === 2 && pm.counts.benefitPins === 0 && tripFit.count === 2 && tripFit.allStops, JSON.stringify({ home: pm.home.length, me: pm.me.length, counts: pm.counts, fit: tripFit }));
await pp.locator('#map-card [data-action="map-focus-stop"][data-id="6"]').click(); await pSettle(160);
const tripPreviewText = await pp.locator('#map-card').innerText();
check('行程内选中站预览卡也显示距家距离与推荐月份', tripPreviewText.includes('第 1 站') && tripPreviewText.includes('距家约 ') && tripPreviewText.includes('（直线）') && tripPreviewText.includes('推荐游玩：4–5、9–10 月'), tripPreviewText.replace(/\n/g, ' | ').slice(0, 280));
await pp.locator('[data-action="map-mode"][data-mode="benefits"]').click(); await pSettle(200);
pm = await pMapAudit();
check('切回权益地图后地点标记仍在', pm.home.length === 1 && pm.me.length === 1 && pm.distCount === 213 && pm.counts.benefitPins === 213, JSON.stringify({ home: pm.home.length, me: pm.me.length, dist: pm.distCount }));

// 家菜单：清除家 / 用当前位置设为家；删除清除我的位置
await pp.locator('[data-action="map-home-menu"]').click(); await pSettle(80);
await pp.locator('#map-home-menu [data-action="map-home-clear"]').click(); await pSettle(180);
pm = await pMapAudit();
const clearHomeInfo = await pp.evaluate(() => ({ toast: document.querySelector('#toast-region').innerText, menuHidden: document.querySelector('#map-home-menu').hidden, btnText: document.querySelector('[data-action="map-home-menu"]').innerText.trim(), btnLabel: document.querySelector('[data-action="map-home-menu"]').getAttribute('aria-label'), btnTitle: document.querySelector('[data-action="map-home-menu"]').title, legend: document.querySelector('#map-legend').textContent, noMeClear: document.querySelectorAll('[data-action="map-me-clear"]').length === 0 && !document.querySelector('#main').innerText.includes('清除我的位置') }));
check('家菜单「清除家」：移除家标记与全部距离标签，保留我的位置，图标按钮恢复 aria-label/title 为设置家', pm.state.home === null && pm.home.length === 0 && pm.distCount === 0 && pm.me.length === 1 && clearHomeInfo.toast.includes('已清除家的位置') && clearHomeInfo.legend.includes('设置家后显示') && clearHomeInfo.menuHidden && clearHomeInfo.btnText === '' && clearHomeInfo.btnLabel === '设置家' && clearHomeInfo.btnTitle === '设置家' && clearHomeInfo.noMeClear, JSON.stringify({ home: pm.home.length, me: pm.me.length, dist: pm.distCount, btn: clearHomeInfo.btnLabel }));
await pp.locator('[data-action="map-home-menu"]').click(); await pSettle(80);
await pp.locator('#map-home-menu [data-action="map-home-from-me"]').click(); await pSettle(180);
pm = await pMapAudit();
const fromMe = await pp.evaluate(() => ({ toast: document.querySelector('#toast-region').innerText, menuHidden: document.querySelector('#map-home-menu').hidden }));
check('家菜单「用当前位置设为家」：家 = 我的位置副本并重新显示距离标签', JSON.stringify(pm.state.home) === JSON.stringify({ lng: 108.944426, lat: 34.340018 }) && pm.state.home !== pm.state.myLocation && pm.home.length === 1 && JSON.stringify(pm.home[0].position) === JSON.stringify([108.944426, 34.340018]) && pm.distCount === 213 && fromMe.toast.includes('已用当前位置设为家') && fromMe.menuHidden, JSON.stringify({ home: pm.state.home, me: pm.state.myLocation, toast: fromMe.toast.replace(/\n/g, ' | ') }));
await pp.locator('[data-action="map-home-menu"]').click(); await pSettle(80);
await pp.locator('#map-home-menu [data-action="map-home-clear"]').click(); await pSettle(180);
pm = await pMapAudit();
const savedPoint = await pp.evaluate(() => JSON.parse(JSON.stringify(RoamApp.state.myLocation)));
check('再次清除家后我的位置仍保留，视图为 213 图钉 + 我标记且无地点提示栏', pm.state.home === null && JSON.stringify(pm.state.myLocation) === JSON.stringify(savedPoint) && pm.home.length === 0 && pm.me.length === 1 && pm.distCount === 0 && pm.counts.markers === 214 && (await pp.evaluate(() => !document.querySelector('#map-pickbar'))), JSON.stringify({ home: pm.home.length, me: pm.me.length, counts: pm.counts }));

// 自动定位失败（拒绝权限）：保留已保存位置、仅 toast 提示
const errBefore = await pp.evaluate(() => window.__geoMock.calls);
await pp.evaluate(() => { window.__geoMock.mode = 'error'; window.__geoMock.code = 1; });
await pp.locator('.spine-nav [data-nav="benefits"]').click();
await pp.waitForSelector('.ledger-row');
await pp.locator('.spine-nav [data-nav="map"]').click();
await pp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 3 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点' && window.__geoMock.calls === 3 && !RoamApp.mapView.locating; });
await pSettle(160);
pm = await pMapAudit();
const failInfo = await pp.evaluate(() => ({ toast: document.querySelector('#toast-region').innerText, noPickbar: !document.querySelector('#map-pickbar'), locateDisabled: document.querySelector('[data-action="map-locate"]').disabled, mode: RoamApp.mapView.pickMode, menuHidden: document.querySelector('#map-home-menu').hidden }));
check('再次进入自动定位失败：保留原位置、仅 toast 提示、不进入点选且按钮仍可回中', JSON.stringify(pm.state.myLocation) === JSON.stringify(savedPoint) && pm.me.length === 1 && failInfo.mode === null && failInfo.toast.includes('定位权限') && failInfo.toast.includes('未设置我的位置') && failInfo.noPickbar && !failInfo.locateDisabled && failInfo.menuHidden && errBefore === 2, JSON.stringify({ toast: failInfo.toast, errBefore, calls: pm.state }));
const errClickBefore = await pp.evaluate(() => ({ calls: window.__geoMock.calls, zc: window.__mapStub.zoomCenterCalls.length }));
await pp.locator('[data-action="map-locate"]').click(); await pSettle(140);
const errClickAfter = await pp.evaluate(() => ({ calls: window.__geoMock.calls, zcCount: window.__mapStub.zoomCenterCalls.length, zc: window.__mapStub.zoomCenterCalls.slice(-1)[0] }));
check('定位失败后「我的位置」仍只回中，不再请求定位', errClickAfter.calls === errClickBefore.calls && errClickAfter.zcCount === errClickBefore.zc + 1 && !!errClickAfter.zc && Math.abs(errClickAfter.zc.center[0] - savedPoint.lng) < 1e-6 && Math.abs(errClickAfter.zc.center[1] - savedPoint.lat) < 1e-6, JSON.stringify({ before: errClickBefore, after: errClickAfter }));
await pp.evaluate(() => window.__mapStub.clickMarker(6)); await pSettle(120);
await pp.evaluate(() => window.__mapStub.clickMapAt(109.2, 34.2)); await pSettle(120);
const afterBlank = await pp.evaluate(() => ({ myLocation: JSON.parse(JSON.stringify(RoamApp.state.myLocation)), home: RoamApp.state.home, cardHidden: document.querySelector('#map-card').hidden, menuOpen: RoamApp.mapView.homeMenuOpen }));
check('非点选模式下点空白不设置位置，只关闭预览卡/菜单', JSON.stringify(afterBlank.myLocation) === JSON.stringify(savedPoint) && afterBlank.home === null && afterBlank.cardHidden === true && afterBlank.menuOpen === false, JSON.stringify(afterBlank));
await pp.keyboard.press('Escape'); await pSettle(100);
const escState = await pp.evaluate(() => ({ myLocation: JSON.parse(JSON.stringify(RoamApp.state.myLocation)), noPickbar: !document.querySelector('#map-pickbar') }));
check('Escape 不清除已保存位置且无地点提示栏', JSON.stringify(escState.myLocation) === JSON.stringify(savedPoint) && escState.noPickbar, JSON.stringify(escState));

// 浏览器不支持定位：保留原位置、仅 toast
await pp.evaluate(() => { window.__geoMock.mode = 'missing'; });
await pp.locator('.spine-nav [data-nav="benefits"]').click();
await pp.waitForSelector('.ledger-row');
await pp.locator('.spine-nav [data-nav="map"]').click();
await pp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 4 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点' && document.querySelector('#toast-region')?.innerText.includes('当前浏览器不支持定位'); });
await pSettle(120);
const missingInfo = await pp.evaluate(() => ({ toast: document.querySelector('#toast-region').innerText, myLocation: JSON.parse(JSON.stringify(RoamApp.state.myLocation)), overrideError: window.__geoMock.overrideError || null, noPickbar: !document.querySelector('#map-pickbar'), locateDisabled: document.querySelector('[data-action="map-locate"]').disabled }));
check('浏览器不支持定位时 toast 提示原因、保留原位置且不显示提示栏', missingInfo.toast.includes('当前浏览器不支持定位') && missingInfo.toast.includes('未设置我的位置') && JSON.stringify(missingInfo.myLocation) === JSON.stringify(savedPoint) && missingInfo.noPickbar && !missingInfo.locateDisabled, JSON.stringify({ toast: missingInfo.toast, loc: missingInfo.myLocation }));

// 自动定位中禁用按钮；Escape / 离页取消并用 token 丢弃旧回调
await pp.evaluate(() => { window.__geoMock.mode = 'pending'; window.__geoMock.pending = null; });
await pp.locator('.spine-nav [data-nav="benefits"]').click();
await pp.waitForSelector('.ledger-row');
await pp.locator('.spine-nav [data-nav="map"]').click();
await pp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 5 && !!window.__geoMock.pending && RoamApp.mapView.locating; });
const pendingInfo = await pp.evaluate(() => ({ locating: RoamApp.mapView.locating, locateDisabled: document.querySelector('[data-action="map-locate"]').disabled, hasPending: !!window.__geoMock.pending, noCancel: !document.querySelector('[data-action="map-locate-cancel"]'), noPickbar: !document.querySelector('#map-pickbar'), zc: window.__mapStub.zoomCenterCalls.length }));
check('自动定位中禁用「我的位置」按钮，无取消定位/地点提示栏', pendingInfo.locating && pendingInfo.hasPending && pendingInfo.locateDisabled && pendingInfo.noCancel && pendingInfo.noPickbar, JSON.stringify(pendingInfo));
await pp.keyboard.press('Escape'); await pSettle(100);
const canceledLoc = await pp.evaluate(() => { const info = { locating: RoamApp.mapView.locating, locateDisabled: document.querySelector('[data-action="map-locate"]').disabled, noPendingBtn: !document.querySelector('[data-action="map-locate-cancel"]') }; if (window.__geoMock.pending) window.__geoMock.pending.ok({ coords: { longitude: 110.1, latitude: 35.1 } }); return info; });
await pSettle(160);
const afterCancelLoc = await pp.evaluate(() => ({ myLocation: JSON.parse(JSON.stringify(RoamApp.state.myLocation)), locating: RoamApp.mapView.locating, zc: window.__mapStub.zoomCenterCalls.length }));
check('Escape 取消自动定位后旧回调被丢弃（token 守卫）', !canceledLoc.locating && !canceledLoc.locateDisabled && afterCancelLoc.locating === false && JSON.stringify(afterCancelLoc.myLocation) === JSON.stringify(savedPoint), JSON.stringify({ canceled: canceledLoc, state: afterCancelLoc }));
await pp.evaluate(() => { window.__geoMock.pending = null; });
await pp.locator('.spine-nav [data-nav="benefits"]').click();
await pp.waitForSelector('.ledger-row');
await pp.locator('.spine-nav [data-nav="map"]').click();
await pp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 6 && !!window.__geoMock.pending && RoamApp.mapView.locating; });
const leavePending = await pp.evaluate(() => !!window.__geoMock.pending && RoamApp.mapView.locating);
await pp.locator('.spine-nav [data-nav="benefits"]').click();
await pp.waitForSelector('.ledger-row');
await pp.evaluate(() => { if (window.__geoMock.pending) window.__geoMock.pending.ok({ coords: { longitude: 110.3, latitude: 35.3 } }); });
await pSettle(160);
const afterLeaveMap = await pp.evaluate(() => ({ hash: location.hash, myLocation: JSON.parse(JSON.stringify(RoamApp.state.myLocation)), locating: RoamApp.mapView.locating, pickMode: RoamApp.mapView.pickMode, homeMenuOpen: RoamApp.mapView.homeMenuOpen }));
check('离开地图页取消自动定位：旧回调不写状态且地图状态清空', leavePending && afterLeaveMap.hash === '#/benefits' && JSON.stringify(afterLeaveMap.myLocation) === JSON.stringify(savedPoint) && afterLeaveMap.locating === false && afterLeaveMap.pickMode === null && afterLeaveMap.homeMenuOpen === false, JSON.stringify({ pending: leavePending, after: afterLeaveMap }));

// 月份展示：清单 / 详情 / 地图预览卡（本月、非本月、全年、用尽）
await pp.evaluate(() => { window.__geoMock.mode = 'success'; });
await pp.locator('.spine-nav [data-nav="map"]').click();
await pWaitMap(7);
await pp.locator('[data-action="map-home-menu"]').click(); await pSettle(80);
await pp.locator('#map-home-menu [data-action="map-home-pick"]').click(); await pSettle(100);
const pickAgain = await pp.evaluate(() => ({ mode: RoamApp.mapView.pickMode, pressed: document.querySelector('[data-action="map-home-menu"]').getAttribute('aria-pressed'), menuHidden: document.querySelector('#map-home-menu').hidden }));
await pp.keyboard.press('Escape'); await pSettle(100);
const pickEsc = await pp.evaluate(() => ({ mode: RoamApp.mapView.pickMode, pressed: document.querySelector('[data-action="map-home-menu"]').getAttribute('aria-pressed'), menuHidden: document.querySelector('#map-home-menu').hidden, menuOpen: RoamApp.mapView.homeMenuOpen }));
check('家按钮可再次进入点选，Escape 取消点选并收起菜单', pickAgain.mode === 'home' && pickAgain.pressed === 'true' && !pickAgain.menuHidden && pickEsc.mode === null && pickEsc.pressed === 'false' && pickEsc.menuHidden && pickEsc.menuOpen === false, JSON.stringify({ again: pickAgain, esc: pickEsc }));
await pp.evaluate(() => window.__mapStub.clickMarker(47)); await pSettle(160);
const card47 = await pp.evaluate(() => {
  const s = document.querySelector('#map-card .map-card-season'); const fl = s ? s.querySelector('.season-flag') : null; const fs = fl ? getComputedStyle(fl) : null;
  return { text: document.querySelector('#map-card').innerText, seasonCls: s?.className || '', seasonText: s?.innerText || '', flag: fl?.textContent || '', seasonBgImg: s ? getComputedStyle(s).backgroundImage : '', flagBg: fs ? fs.backgroundImage : '', flagBorder: fs ? fs.borderTopStyle : '', flagRadius: fs ? parseFloat(fs.borderTopLeftRadius) : 99, distCount: document.querySelectorAll('#map-card .map-card-distance').length };
});
check('地图预览卡（本月）：圣天湖高亮并显示「本月推荐 · 还有 3 次」，金色提示更醒目，本月为纸色印章', card47.text.includes('推荐游玩：12–2 月') && !card47.text.includes('冬季') && card47.seasonCls.includes('is-season') && card47.flag === '本月推荐 · 还有 3 次' && card47.distCount === 0 && card47.seasonBgImg.includes('linear-gradient') && card47.flagBg === 'none' && card47.flagBorder === 'solid' && card47.flagRadius <= 4, JSON.stringify({ cls: card47.seasonCls, flag: card47.flag, bg: card47.seasonBgImg, fbg: card47.flagBg, border: card47.flagBorder, radius: card47.flagRadius }));
await pp.evaluate(() => window.__mapStub.clickMarker(10)); await pSettle(160);
const card10 = await pp.evaluate(() => ({ seasonText: document.querySelector('#map-card .map-card-season')?.innerText || '', cls: document.querySelector('#map-card .map-card-season')?.className || '', flag: document.querySelector('#map-card .map-card-season .season-flag')?.textContent || '' }));
check('全年项（城市观光车）预览卡显示 highlight 与「全年」', card10.seasonText.includes('推荐游玩：全年') && !card10.seasonText.includes('四季皆宜') && card10.cls.includes('is-season') && card10.flag === '本月推荐 · 还有 1 次', JSON.stringify(card10));
await pp.evaluate(() => window.__mapStub.clickMarker(98)); await pSettle(160);
const card98 = await pp.evaluate(() => ({ seasonText: document.querySelector('#map-card .map-card-season')?.innerText || '', cls: document.querySelector('#map-card .map-card-season')?.className || '', flags: document.querySelectorAll('#map-card .season-flag').length }));
check('非本月项（沣东荷苑）预览卡仅显示推荐月份，无本月徽标', card98.seasonText.includes('推荐游玩：6–9 月') && !card98.cls.includes('is-season') && card98.flags === 0, JSON.stringify(card98));
await pp.evaluate(() => window.__mapStub.clickMarker(24)); await pSettle(160);
const card24 = await pp.evaluate(() => ({ seasonText: document.querySelector('#map-card .map-card-season')?.innerText || '', cls: document.querySelector('#map-card .map-card-season')?.className || '', flag: document.querySelector('#map-card .map-card-season .season-flag')?.textContent || '' }));
check('室内冰雪项（际华冰雪）预览卡全年适宜且本月高亮', card24.seasonText.includes('推荐游玩：全年') && card24.cls.includes('is-season') && card24.flag === '本月推荐 · 还有 1 次', JSON.stringify(card24));

await pp.locator('.spine-nav [data-nav="benefits"]').click();
await pp.waitForSelector('.ledger-row'); await pSettle(150);
const ledgerSeason = await pp.evaluate(() => {
  const row = (id) => document.querySelector('.ledger-row[data-id="' + id + '"]');
  const info = (id) => { const r = row(id); const m = r ? r.querySelector('td[data-label="适宜月份"]') : null; return r ? { cls: r.className, text: r.innerText, title: m?.getAttribute('title') || '', months: m?.textContent.trim() || '', flags: r.querySelectorAll('.season-flag').length } : null; };
  return {
    rows: document.querySelectorAll('.ledger-row').length,
    monthsCols: document.querySelectorAll('.ledger-row td[data-label="适宜月份"]').length,
    highlighted: document.querySelectorAll('.ledger-row.is-season').length,
    flags: document.querySelectorAll('.ledger-row.is-season .season-flag').length,
    r47: info(47), r98: info(98), r10: info(10), r24: info(24)
  };
});
check('权益清单月份展示：213 行均有独立适宜月份列，97 项本月高亮并带徽标', ledgerSeason.rows === 213 && ledgerSeason.monthsCols === 213 && ledgerSeason.highlighted === 97 && ledgerSeason.flags === 97, JSON.stringify({ rows: ledgerSeason.rows, months: ledgerSeason.monthsCols, highlighted: ledgerSeason.highlighted, flags: ledgerSeason.flags }));
check('清单适宜月份与高亮：圣天湖/城市观光车/际华冰雪高亮，荷苑不高亮', ledgerSeason.r47.cls.includes('is-season') && ledgerSeason.r47.flags === 1 && ledgerSeason.r47.title.includes('推荐游玩：12–2 月') && ledgerSeason.r47.text.includes('本月') && ledgerSeason.r47.months === '12–2 月本月' && ledgerSeason.r10.cls.includes('is-season') && ledgerSeason.r10.title.includes('推荐游玩：全年') && ledgerSeason.r10.text.includes('本月') && ledgerSeason.r24.cls.includes('is-season') && ledgerSeason.r24.title.includes('推荐游玩：全年') && !ledgerSeason.r98.cls.includes('is-season') && ledgerSeason.r98.flags === 0 && ledgerSeason.r98.title.includes('推荐游玩：6–9 月') && ledgerSeason.r98.months === '6–9 月', JSON.stringify({ r47: ledgerSeason.r47, r98: ledgerSeason.r98, r24: ledgerSeason.r24 }));
await pp.locator('.ledger-row[data-id="47"]').click();
await pp.waitForSelector('#sheet[open] .detail-fact--season');
const d47 = await pp.evaluate(() => { const f = document.querySelector('.detail-fact--season'); const fl = f.querySelector('.season-flag'); const fs = fl ? getComputedStyle(fl) : null; return { text: f.innerText, cls: f.className, flag: fl?.textContent || '', factBgImg: getComputedStyle(f).backgroundImage, flagBg: fs ? fs.backgroundImage : '', flagBorder: fs ? fs.borderTopStyle : '', flagRadius: fs ? parseFloat(fs.borderTopLeftRadius) : 99, facts: document.querySelector('.detail-facts').innerText }; });
check('景点详情（本月）：推荐游玩 + 本月推荐徽标 + 剩余次数，金色底更醒目，本月为纸色印章', d47.facts.includes('推荐游玩') && d47.text.includes('12–2 月') && !d47.text.includes('冬季') && d47.cls.includes('is-season') && d47.flag === '本月推荐 · 还有 3 次' && d47.factBgImg.includes('linear-gradient') && d47.flagBg === 'none' && d47.flagBorder === 'solid' && d47.flagRadius <= 4, JSON.stringify(d47));
await pp.keyboard.press('Escape'); await pp.waitForSelector('#sheet', { state: 'hidden' });
await pp.locator('.ledger-row[data-id="98"]').click();
await pp.waitForSelector('#sheet[open] .detail-fact--season');
const d98 = await pp.evaluate(() => { const f = document.querySelector('.detail-fact--season'); return { text: f.innerText, cls: f.className, flags: f.querySelectorAll('.season-flag').length, facts: document.querySelector('.detail-facts').innerText }; });
check('景点详情（非本月）：仅显示推荐游玩月份，无本月徽标', d98.facts.includes('推荐游玩') && d98.text.includes('6–9 月') && !d98.text.includes('夏季') && !d98.cls.includes('is-season') && d98.flags === 0, JSON.stringify(d98));
await pp.keyboard.press('Escape'); await pp.waitForSelector('#sheet', { state: 'hidden' });
await pp.locator('.ledger-row[data-id="24"]').click();
await pp.waitForSelector('#sheet[open] #log-visit-form');
await pp.locator('#log-visit-form button[type="submit"]').click();
await pp.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '已用完');
await pSettle(150);
const d24 = await pp.evaluate(() => { const f = document.querySelector('.detail-fact--season'); return { text: f.innerText, cls: f.className, flags: f.querySelectorAll('.season-flag').length, usage: document.querySelector('#usage-heading')?.textContent }; });
check('用尽后详情保留推荐月份但去掉本月高亮/徽标', d24.text.includes('推荐游玩') && d24.text.includes('全年') && !d24.cls.includes('is-season') && d24.flags === 0 && d24.usage === '已用完', JSON.stringify(d24));
await pp.keyboard.press('Escape'); await pp.waitForSelector('#sheet', { state: 'hidden' });
const afterUse24 = await pp.evaluate(() => {
  const r = document.querySelector('.ledger-row[data-id="24"]');
  return { highlighted: document.querySelectorAll('.ledger-row.is-season').length, flags: document.querySelectorAll('.ledger-row.is-season .season-flag').length, cls: r.className, text: r.innerText, title: r.querySelector('td[data-label="适宜月份"]')?.getAttribute('title') || '', flags24: r.querySelectorAll('.season-flag').length };
});
check('用尽全年项后清单高亮与徽标从 97 降为 96，该行无本月徽标且保留推荐月份', afterUse24.highlighted === 96 && afterUse24.flags === 96 && !afterUse24.cls.includes('is-season') && afterUse24.flags24 === 0 && afterUse24.title.includes('推荐游玩：全年') && afterUse24.text.includes('次数已用完'), JSON.stringify({ h: afterUse24.highlighted, title: afterUse24.title, r: afterUse24.text.replace(/\n/g, ' | ').slice(0, 200) }));
await pp.locator('[data-action="benefit-view"][data-view="matrix"]').click(); await pSettle(150);
const mxExhausted = await pp.evaluate(() => {
  const chips24 = [...document.querySelectorAll('.ledger-matrix .mx-chip[data-id="24"]')];
  const chip = chips24[0] || null;
  const row = chip ? chip.closest('tr') : null;
  const currentRowSeasonChips = row ? row.querySelectorAll('.mx-chip.is-season').length : 0;
  const chip301 = document.querySelector('.ledger-matrix .mx-row.is-season .mx-chip[data-id="301"]');
  const other24Season = chips24.filter(c => !c.closest('tr')?.classList.contains('is-season')).some(c => c.classList.contains('is-season'));
  return { chipCount: chips24.length, chipSeason: chip ? chip.classList.contains('is-season') : false, chipExhausted: chip ? chip.classList.contains('is-exhausted') : false, rowMonth: row ? row.getAttribute('data-month') : '', rowLabel: row ? row.getAttribute('data-month-label') : '', rowSeason: row ? row.classList.contains('is-season') : false, flag: row ? (row.querySelector('.season-flag')?.textContent.trim() || '') : '', currentRowSeasonChips: currentRowSeasonChips, other24Season: other24Season, paidSeason: chip301 ? chip301.classList.contains('is-season') : false, paidCls: chip301 ? chip301.className : '' };
});
check('二维表用尽年卡后该 chip 在 12 行中仅当前月行带本月高亮并标已用尽，当前月行与付费参考地点照常本月高亮，非当前月行不出现季节高亮', mxExhausted.chipCount === 12 && mxExhausted.chipSeason && mxExhausted.chipExhausted && !mxExhausted.other24Season && mxExhausted.rowMonth === '12' && mxExhausted.rowLabel === '12 月' && mxExhausted.rowSeason && mxExhausted.flag === '本月' && mxExhausted.currentRowSeasonChips > 0 && mxExhausted.paidSeason && mxExhausted.paidCls.includes('is-paid-open') && mxExhausted.paidCls.includes('is-season'), JSON.stringify(mxExhausted));
await pp.locator('[data-action="benefit-view"][data-view="list"]').click(); await pSettle(150);
await pp.locator('.spine-nav [data-nav="map"]').click();
await pWaitMap(8);
pm = await pMapAudit();
check('用尽后地图：该全年项不再高亮并显示 × 已用尽（zIndex 118），其他本月项仍高亮', pm.seasonPins === 96 && pm.pin24 && !pm.pin24.html.includes('is-season') && pm.pin24.html.includes('map-pin--exhausted') && pm.pin24.html.includes('map-pin-status') && pm.pin24.html.includes('>×<') && pm.pin24.z === 118 && pm.pin72 && pm.pin72.html.includes('is-season') && pm.pin72.z === 132 && pm.pin47.html.includes('is-season') && pm.clusterCalls === 0, JSON.stringify({ month: pm.seasonPins, p24: pm.pin24 && { z: pm.pin24.z, html: pm.pin24.html.slice(0, 160) } }));
await pp.evaluate(() => window.__mapStub.clickMarker(24)); await pSettle(160);
const card24After = await pp.evaluate(() => ({ text: document.querySelector('#map-card').innerText, cls: document.querySelector('#map-card .map-card-season')?.className || '', flags: document.querySelectorAll('#map-card .season-flag').length }));
check('用尽项预览卡显示已用尽、不再显示本月徽标', card24After.text.includes('已用尽') && card24After.text.includes('推荐游玩：全年') && !card24After.cls.includes('is-season') && card24After.flags === 0, JSON.stringify({ flags: card24After.flags, cls: card24After.cls }));
await pp.evaluate(() => window.__mapStub.clickMarker(47)); await pSettle(160);
check('同月其他本月项预览仍显示「本月推荐 · 还有 3 次」', (await pp.locator('#map-card .map-card-season.is-season .season-flag').textContent()) === '本月推荐 · 还有 3 次');

// 位置备份：合法导入渲染标记、非法位置整份拒绝并保留现状
await pp.locator('.spine-nav [data-nav="me"]').click();
await pp.waitForSelector('#import-file', { state: 'attached' });
const validBackup = {
  app: 'guanzhong-roam', appName: '关中漫游册', schemaVersion: 1, catalogVersion: '2027.3', referenceVersion: '2027.4',
  state: {
    activationDate: null, nickname: '位置备份', cardPrice: 200,
    visits: [{ id: 'v1', attractionId: 3, date: '2026-12-18', note: '' }],
    plans: [],
    home: { lng: 108.95, lat: 34.25 },
    myLocation: { lng: 109.01, lat: 34.06 }
  }
};
await pp.locator('#import-file').setInputFiles({ name: 'place-valid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(validBackup), 'utf8') });
await pp.waitForSelector('#confirm[open]');
await pp.locator('#confirm [data-confirm-ok]').click();
await pp.waitForSelector('.backup-message.is-ok');
await pSettle(180);
const importedPlace = await pp.evaluate(() => ({ nickname: RoamApp.state.nickname, home: RoamApp.state.home, myLocation: RoamApp.state.myLocation, stored: JSON.parse(localStorage.getItem('guanzhong-roam-v1')) }));
check('导入含合法位置的备份成功并保存位置', importedPlace.nickname === '位置备份' && JSON.stringify(importedPlace.home) === JSON.stringify({ lng: 108.95, lat: 34.25 }) && JSON.stringify(importedPlace.myLocation) === JSON.stringify({ lng: 109.01, lat: 34.06 }) && JSON.stringify(importedPlace.stored.home) === JSON.stringify(importedPlace.home) && JSON.stringify(importedPlace.stored.myLocation) === JSON.stringify(importedPlace.myLocation), JSON.stringify({ home: importedPlace.home, me: importedPlace.myLocation }));
const badPlaceBackup = JSON.parse(JSON.stringify(validBackup));
badPlaceBackup.state.nickname = '坏位置';
badPlaceBackup.state.home = { lng: 200, lat: 34 };
await pp.locator('#import-file').setInputFiles({ name: 'place-bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(badPlaceBackup), 'utf8') });
await pp.waitForFunction(() => document.querySelector('.backup-message')?.textContent.includes('家的位置'));
const badImport = await pp.evaluate(() => ({ msg: document.querySelector('.backup-message')?.innerText || '', open: document.querySelector('#confirm').open, nickname: RoamApp.state.nickname, home: RoamApp.state.home, myLocation: RoamApp.state.myLocation }));
check('导入含非法家的位置备份被拒绝，现状保持不变', badImport.msg.includes('导入失败') && badImport.msg.includes('家的位置') && !badImport.open && badImport.nickname === '位置备份' && JSON.stringify(badImport.home) === JSON.stringify({ lng: 108.95, lat: 34.25 }) && JSON.stringify(badImport.myLocation) === JSON.stringify({ lng: 109.01, lat: 34.06 }), JSON.stringify(badImport).slice(0, 300));
const badMeBackup = JSON.parse(JSON.stringify(validBackup));
badMeBackup.state.nickname = '坏我的位置';
badMeBackup.state.myLocation = { lng: '109', lat: 34 };
await pp.locator('#import-file').setInputFiles({ name: 'place-bad-me.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(badMeBackup), 'utf8') });
await pp.waitForFunction(() => document.querySelector('.backup-message')?.textContent.includes('我的位置'));
const badMeImport = await pp.evaluate(() => ({ msg: document.querySelector('.backup-message')?.innerText || '', open: document.querySelector('#confirm').open, nickname: RoamApp.state.nickname, myLocation: RoamApp.state.myLocation }));
check('导入含非法我的位置备份被拒绝，现状保持不变', badMeImport.msg.includes('导入失败') && badMeImport.msg.includes('我的位置') && !badMeImport.open && badMeImport.nickname === '位置备份' && JSON.stringify(badMeImport.myLocation) === JSON.stringify({ lng: 109.01, lat: 34.06 }), JSON.stringify(badMeImport).slice(0, 300));
await pp.evaluate(() => { window.__geoMock.mode = 'error'; window.__geoMock.code = 2; });
await pp.locator('.spine-nav [data-nav="map"]').click();
await pWaitMap(9);
await pp.waitForFunction(() => !RoamApp.mapView.locating);
pm = await pMapAudit();
check('导入位置后（自动定位失败保留导入值）地图渲染家/我标记与 213 个距家距离标签', pm.home.length === 1 && pm.me.length === 1 && pm.distCount === 213 && JSON.stringify(pm.home[0].position) === JSON.stringify([108.95, 34.25]) && JSON.stringify(pm.me[0].position) === JSON.stringify([109.01, 34.06]) && pm.clusterCalls === 0, JSON.stringify({ home: pm.home.map(x => x.position), me: pm.me.map(x => x.position), dist: pm.distCount }));
check('地点与月份流程无 console.error / pageerror', pErrors.length === 0, pErrors.join(' || '));
await pctx.close();

// ———————————————————————— 本机位置字段损坏容错（独立上下文） ————————————————————————
const cctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await cctx.addInitScript(freezeNowScript);
await cctx.addInitScript(mapStubScript);
const cp = await cctx.newPage();
const cErrors = [];
cp.on('console', m => { if (m.type() === 'error') cErrors.push(`[console.error] ${m.text()}`); });
cp.on('pageerror', e => cErrors.push(`[pageerror] ${e.message}`));
await cp.goto(BASE, { waitUntil: 'networkidle' });
await cp.waitForSelector('.home-page');
await cp.evaluate(() => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    activationDate: null, nickname: '本机坏位置', cardPrice: 200, catalogVersion: '2027.3', referenceVersion: '2027.4',
    visits: [{ id: 'v1', attractionId: 3, date: '2026-12-18', note: '保留我' }],
    plans: [],
    home: 'bad-home',
    myLocation: { lng: 181, lat: 34 }
  }));
});
await cp.reload({ waitUntil: 'networkidle' });
await cp.waitForSelector('.home-page'); await cp.waitForTimeout(120);
const corruptLoc = await cp.evaluate(() => ({
  banner: document.querySelector('#app-banner')?.innerText || '',
  bannerHidden: document.querySelector('#app-banner')?.hidden,
  state: { home: RoamApp.state.home, myLocation: RoamApp.state.myLocation, visits: RoamApp.state.visits, nickname: RoamApp.state.nickname },
  stored: JSON.parse(localStorage.getItem('guanzhong-roam-v1'))
}));
check('本机位置字段损坏：只丢弃位置并提示，不清空打卡与设置', corruptLoc.bannerHidden === false && corruptLoc.banner.includes('位置信息无效') && corruptLoc.banner.includes('已忽略位置') && corruptLoc.state.home === null && corruptLoc.state.myLocation === null && corruptLoc.state.visits.length === 1 && corruptLoc.state.visits[0].note === '保留我' && corruptLoc.state.nickname === '本机坏位置' && corruptLoc.stored.home === null && corruptLoc.stored.myLocation === null, JSON.stringify({ banner: corruptLoc.banner, state: corruptLoc.state }));
await cp.locator('.spine-nav [data-nav="map"]').click();
await cp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
await cp.waitForTimeout(180);
const corruptMap = await cp.evaluate(() => ({ counts: window.__mapStub.activeCounts(), noPickbar: !document.querySelector('#map-pickbar'), noAttr: !document.querySelector('.map-attribution'), dist: window.__mapStub.activeMarkers.filter(m => m.visible && String(m.content).indexOf('map-pin-dist') !== -1).length, places: window.__mapStub.activeMarkers.filter(m => m.visible && (String(m.content).indexOf('map-home-marker') !== -1 || String(m.content).indexOf('map-me-marker') !== -1)).length }));
check('位置容错后地图正常显示 213 个图钉且无地点标记/距离标签/提示栏/归因行', corruptMap.counts.benefitPins === 213 && corruptMap.places === 0 && corruptMap.dist === 0 && corruptMap.noPickbar && corruptMap.noAttr, JSON.stringify(corruptMap));
check('位置容错流程无 console/page 错误', cErrors.length === 0, cErrors.join(' || '));
await cctx.close();

// ———————————————————————— 移动端 390px ————————————————————————
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await mctx.addInitScript(freezeNowScript);
await mctx.addInitScript(geoMockScript);
await mctx.addInitScript(mapStubScript);
const mp = await mctx.newPage();
const mErrors = [];
mp.on('console', m => { if (m.type() === 'error') mErrors.push(`[console.error] ${m.text()}`); });
mp.on('pageerror', e => mErrors.push(`[pageerror] ${e.message}`));
mp.on('requestfailed', r => mErrors.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
const mShot = async (name, fullPage = false) => {
  if (fullPage) await hideToasts(mp);
  else await mp.evaluate(() => { document.querySelectorAll('#toast-region .toast').forEach(t => { t.style.display = 'none'; }); window.scrollTo(0, 0); });
  await mp.waitForTimeout(90);
  await screenshotRetry(mp, { path: path.join(SHOTS, name), fullPage });
};
const mNoOverflow = async (label) => {
  const m = await mp.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  check(`${label} 无横向溢出`, m.sw <= m.cw + 1, `scrollWidth=${m.sw}, clientWidth=${m.cw}`);
};
await mp.goto(BASE, { waitUntil: 'networkidle' });
await mp.waitForSelector('.home-page');
await mp.waitForTimeout(500);
const mChrome = await mp.evaluate(() => {
  const vis = (sel) => { const el = document.querySelector(sel); if (!el) return false; const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const tabs = [...document.querySelectorAll('.tab-item')].map(el => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), label: el.textContent.trim(), nav: el.getAttribute('data-nav') }; });
  return { spine: vis('.spine'), tabbar: vis('.tabbar'), tabs, topbar: vis('.mobile-top'), topH: Math.round(document.querySelector('.mobile-top').getBoundingClientRect().height), label: document.querySelector('#mobile-page-label')?.textContent };
});
check('移动端隐藏桌面书脊、显示顶部栏与底部页签', !mChrome.spine && mChrome.tabbar && mChrome.topbar, JSON.stringify(mChrome));
check('移动端其他页面顶栏保持 56px', mChrome.topH === 56, `topH=${mChrome.topH}`);
check('移动端六个页签触控高度 ≥ 44px 且顺序为 总览/附近/地图/权益/行程/行囊', mChrome.tabs.length === 6 && mChrome.tabs.every(t => t.h >= 44) && JSON.stringify(mChrome.tabs.map(t => t.label)) === JSON.stringify(['总览', '附近', '地图', '权益', '行程', '行囊']) && JSON.stringify(mChrome.tabs.map(t => t.nav)) === JSON.stringify(['home', 'nearby', 'map', 'benefits', 'trips', 'me']), JSON.stringify(mChrome.tabs));
check('移动端顶部页签标签为「总览」', mChrome.label === '总览');
const mHomeKicker = await mp.evaluate(() => {
  const pk = document.querySelector('.hero-copy > .page-kicker--hero');
  const k = document.querySelector('.hero-kicker');
  const ps = pk ? getComputedStyle(pk) : null;
  const ks = k ? getComputedStyle(k) : null;
  return { text: pk ? pk.textContent.trim() : '', fs: ps ? ps.fontSize : '', ls: ps ? ps.letterSpacing : '', kfs: ks ? ks.fontSize : '', kls: ks ? ks.letterSpacing : '' };
});
check('移动端首页保留册号「第 01 册 · 总览」，≤720px 字号字距与 hero-kicker 统一为 11px', mHomeKicker.text === '第 01 册 · 总览' && mHomeKicker.fs === '11px' && mHomeKicker.fs === mHomeKicker.kfs && mHomeKicker.ls === mHomeKicker.kls, JSON.stringify(mHomeKicker));
await mNoOverflow('移动端首页');
await mShot('mobile-home.png');

// 移动端漫游地图
await mp.locator('.tabbar [data-nav="map"]').click();
await mp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
await mp.waitForTimeout(250);
check('移动端底部页签切到漫游地图', (await mp.evaluate(() => location.hash)) === '#/map' && (await mp.locator('#mobile-page-label').textContent()) === '地图' && (await mp.evaluate(() => document.body.classList.contains('is-map-route'))));
const mMetrics = await mp.evaluate(() => {
  const page = document.querySelector('.map-page').getBoundingClientRect();
  const stage = document.querySelector('#map-stage').getBoundingClientRect();
  const tb = document.querySelector('.tabbar').getBoundingClientRect();
  const tool = document.querySelector('.map-toolbar').getBoundingClientRect();
  const mt = document.querySelector('.mobile-top').getBoundingClientRect();
  const dock = document.querySelector('#map-dock').getBoundingClientRect();
  const city = document.querySelector('#map-city').getBoundingClientRect();
  const search = document.querySelector('#map-search').getBoundingClientRect();
  const locate = document.querySelector('[data-action="map-locate"]').getBoundingClientRect();
  const home = document.querySelector('[data-action="map-home-menu"]').getBoundingClientRect();
  const legendBtn = document.querySelector('[data-action="map-legend-toggle"]').getBoundingClientRect();
  const sheet = document.querySelector('.map-sheet');
  return {
    topH: Math.round(mt.height), toolH: Math.round(tool.height), toolW: Math.round(tool.width), toolTop: Math.round(tool.top), pageBottom: Math.round(page.bottom), stageBottom: Math.round(stage.bottom), stageRight: Math.round(stage.right), tabTop: Math.round(tb.top), stageH: Math.round(stage.height), toolLeft: Math.round(tool.left), toolRight: Math.round(tool.right), toolBottom: Math.round(tool.bottom), vw: innerWidth,
    search: { left: Math.round(search.left), right: Math.round(search.right), top: Math.round(search.top), bottom: Math.round(search.bottom), w: Math.round(search.width), h: Math.round(search.height) },
    sheetWraps: !!sheet && sheet.contains(document.querySelector('.map-toolbar')) && sheet.contains(document.querySelector('#map-stage')),
    paperGaps: { left: Math.round(stage.left - page.left), right: Math.round(page.right - stage.right), top: Math.round(stage.top - page.top), bottom: Math.round(page.bottom - stage.bottom) },
    activePins: window.__mapStub.activeCounts().benefitPins,
    filtersOpenAttr: document.querySelector('.map-page').getAttribute('data-filters-open'),
    cityHidden: city.width === 0 || city.height === 0, searchHidden: search.width === 0 || search.height === 0,
    primaryHidden: !document.querySelector('.map-primary-filters') || getComputedStyle(document.querySelector('.map-primary-filters')).display === 'none',
    noAttr: !document.querySelector('.map-attribution'), noPickbar: !document.querySelector('#map-pickbar'),
    dockRight: Math.round(dock.right), dockBottom: Math.round(dock.bottom),
    locateRight: Math.round(locate.right), locateBottom: Math.round(locate.bottom), locateTop: Math.round(locate.top), homeRight: Math.round(home.right), homeBottom: Math.round(home.bottom), homeTop: Math.round(home.top),
    legendRight: Math.round(legendBtn.right), legendBottom: Math.round(legendBtn.bottom), legendTop: Math.round(legendBtn.top)
  };
});
check('移动端地图铺满页签上方区域且不遮挡页签', mMetrics.pageBottom <= mMetrics.tabTop + 1 && mMetrics.stageH >= 400 && mMetrics.toolLeft >= 0 && mMetrics.toolRight <= mMetrics.vw, JSON.stringify(mMetrics));
check('移动端地图 213 个权益点，无归因行与地点提示栏', mMetrics.activePins === 213 && mMetrics.noAttr && mMetrics.noPickbar);
check('移动端地图纸边四边留白 6–9px 且 .map-sheet 包裹题签与舞台', mMetrics.sheetWraps && ['left', 'right', 'top', 'bottom'].every((k) => mMetrics.paperGaps[k] >= 6 && mMetrics.paperGaps[k] <= 9), JSON.stringify({ wraps: mMetrics.sheetWraps, gaps: mMetrics.paperGaps }));
check('移动端地图页顶栏 44px、折叠工具条两行不超过 100px，城市已收起且搜索常驻全宽 30px', mMetrics.topH === 44 && mMetrics.toolH <= 100 && mMetrics.toolBottom <= mMetrics.stageBottom && mMetrics.filtersOpenAttr === 'false' && mMetrics.cityHidden && !mMetrics.searchHidden && !mMetrics.primaryHidden && mMetrics.search.h === 30 && mMetrics.search.top >= mMetrics.toolTop && mMetrics.search.bottom <= mMetrics.toolBottom && mMetrics.search.left >= mMetrics.toolLeft && mMetrics.search.right <= mMetrics.toolRight && mMetrics.search.w >= mMetrics.toolW - 24, JSON.stringify({ topH: mMetrics.topH, toolH: mMetrics.toolH, toolBottom: mMetrics.toolBottom, stageBottom: mMetrics.stageBottom, cityHidden: mMetrics.cityHidden, search: mMetrics.search, tool: { l: mMetrics.toolLeft, r: mMetrics.toolRight, t: mMetrics.toolTop, b: mMetrics.toolBottom, w: mMetrics.toolW } }));
const mDockIcons = await mp.evaluate(() => ['map-legend-toggle', 'map-home-menu', 'map-locate'].map(action => {
  const el = document.querySelector('[data-action="' + action + '"]');
  const r = el.getBoundingClientRect();
  return { action: action, text: el.innerText.trim(), label: el.getAttribute('aria-label'), title: el.title, icon: el.querySelectorAll('svg').length, spans: el.querySelectorAll('span').length, w: Math.round(r.width), h: Math.round(r.height) };
}));
check('移动端三个按钮只显示图标：无文字/无 span、各 1 个 SVG、aria-label/title 完整、尺寸≥36', mDockIcons.length === 3 && mDockIcons[0].label === '图例' && mDockIcons[0].title === '图例' && mDockIcons[1].label === '设置家' && mDockIcons[1].title === '设置家' && mDockIcons[2].label === '我的位置' && mDockIcons[2].title === '我的位置' && mDockIcons.every(b => b.text === '' && b.spans === 0 && b.icon === 1 && b.w >= 36 && b.h >= 36), JSON.stringify(mDockIcons));
check('移动端「图例」「家」「我的位置」位于地图右下角 dock 并垂直排列', mMetrics.dockRight >= mMetrics.stageRight - 20 && mMetrics.dockBottom >= mMetrics.stageBottom - 24 && mMetrics.locateRight >= mMetrics.vw - 24 && mMetrics.homeRight <= mMetrics.locateRight && mMetrics.legendRight <= mMetrics.homeRight && Math.abs(mMetrics.legendRight - mMetrics.homeRight) <= 4 && Math.abs(mMetrics.homeRight - mMetrics.locateRight) <= 4 && mMetrics.legendTop < mMetrics.homeTop && mMetrics.homeTop < mMetrics.locateTop && mMetrics.locateBottom <= mMetrics.stageBottom && mMetrics.legendBottom <= mMetrics.stageBottom, JSON.stringify({ dockR: mMetrics.dockRight, dockB: mMetrics.dockBottom, sr: mMetrics.stageRight, sb: mMetrics.stageBottom, lr: mMetrics.locateRight, hr: mMetrics.homeRight, gr: mMetrics.legendRight, lt: mMetrics.legendTop, ht: mMetrics.homeTop, ot: mMetrics.locateTop }));
await mNoOverflow('移动端地图');
const mMobileFilterClosed = await mp.evaluate(() => {
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const panel = document.querySelector('#map-filter-panel');
  const tb = document.querySelector('.map-toolbar');
  const br = btn ? btn.getBoundingClientRect() : null;
  const tr = tb.getBoundingClientRect();
  const label = btn ? btn.querySelector('.map-filter-toggle-label') : null;
  const input = document.querySelector('#map-search');
  const sr = input ? input.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
  const city = document.querySelector('#map-city').getBoundingClientRect();
  return { visible: !!btn && !!br && getComputedStyle(btn).display !== 'none' && br.width > 0 && br.height >= 28, btnH: br ? Math.round(br.height) : 0, btnLeft: br ? Math.round(br.left) : 0, btnRight: br ? Math.round(br.right) : 0, expanded: btn ? btn.getAttribute('aria-expanded') : null, text: label ? label.textContent.trim() : '', panelHidden: !!panel && panel.hidden, panelH: Math.round(panel ? panel.getBoundingClientRect().height : -1), sw: tb.scrollWidth, cw: tb.clientWidth, toolH: Math.round(tr.height), toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolTop: Math.round(tr.top), toolBottom: Math.round(tr.bottom), toolW: Math.round(tr.width), search: { left: Math.round(sr.left), right: Math.round(sr.right), top: Math.round(sr.top), bottom: Math.round(sr.bottom), w: Math.round(sr.width), h: Math.round(sr.height) }, placeholder: input ? input.getAttribute('placeholder') : '', aria: input ? input.getAttribute('aria-label') : '', cityHidden: city.width === 0, stageBottom: Math.round(document.querySelector('#map-stage').getBoundingClientRect().bottom) };
});
check('移动端筛选按钮默认折叠且不占地图，搜索常驻折叠态全宽 30px、占位与无障碍名正确、城市隐藏', mMobileFilterClosed.visible && mMobileFilterClosed.btnH === 30 && mMobileFilterClosed.expanded === 'false' && mMobileFilterClosed.text === '筛选' && mMobileFilterClosed.panelHidden && mMobileFilterClosed.panelH === 0 && mMobileFilterClosed.sw <= mMobileFilterClosed.cw + 1 && mMobileFilterClosed.btnLeft >= mMobileFilterClosed.toolLeft && mMobileFilterClosed.btnRight <= mMobileFilterClosed.toolRight && mMobileFilterClosed.search.h === 30 && mMobileFilterClosed.search.w >= mMobileFilterClosed.toolW - 24 && mMobileFilterClosed.search.left >= mMobileFilterClosed.toolLeft && mMobileFilterClosed.search.right <= mMobileFilterClosed.toolRight && mMobileFilterClosed.search.top >= mMobileFilterClosed.toolTop && mMobileFilterClosed.search.bottom <= mMobileFilterClosed.toolBottom && mMobileFilterClosed.toolBottom <= mMobileFilterClosed.stageBottom && mMobileFilterClosed.placeholder === '搜地点 / 城市 / 标签' && mMobileFilterClosed.aria === '搜索地点' && mMobileFilterClosed.cityHidden, JSON.stringify(mMobileFilterClosed));
const mMobileChrome = await mp.evaluate(() => {
  const wrap = document.querySelector('#map-legend-wrap');
  const lg = document.querySelector('#map-legend');
  const btn = document.querySelector('[data-action="map-legend-toggle"]');
  const lr = lg.getBoundingClientRect();
  const br = btn ? btn.getBoundingClientRect() : null;
  const tb = document.querySelector('.map-toolbar');
  const tr = tb.getBoundingClientRect();
  const stage = document.querySelector('#map-stage').getBoundingClientRect();
  return { wrapVisible: !!wrap && !wrap.hidden, open: !!wrap && wrap.classList.contains('is-open'), toggleVisible: !!btn && !!br && getComputedStyle(btn).display !== 'none' && br.width > 0 && br.height > 0, toggleExpanded: btn ? btn.getAttribute('aria-expanded') : null, toggleText: btn ? btn.innerText.trim() : '', toggleLabel: btn ? btn.getAttribute('aria-label') : '', toggleTitle: btn ? btn.title : '', toggleIcon: btn ? btn.querySelectorAll('svg').length : 0, toggleSpans: btn ? btn.querySelectorAll('span').length : 0, toggleLeft: br ? Math.round(br.left) : null, toggleRight: br ? Math.round(br.right) : null, toggleTop: br ? Math.round(br.top) : null, toggleBottom: br ? Math.round(br.bottom) : null, toggleH: br ? Math.round(br.height) : null, toggleW: br ? Math.round(br.width) : null, legendBoxH: Math.round(lr.height), legendBoxW: Math.round(lr.width), legendSW: lg.scrollWidth, legendCW: lg.clientWidth, toolBottom: Math.round(tr.bottom), toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolSW: tb.scrollWidth, toolCW: tb.clientWidth, stageTop: Math.round(stage.top), stageBottom: Math.round(stage.bottom), vw: innerWidth };
});
check('移动端图例默认收起为纯图标按钮（无文字/1 个 SVG/36px，aria-label 为图例）且不占地图', mMobileChrome.wrapVisible && !mMobileChrome.open && mMobileChrome.toggleVisible && mMobileChrome.toggleH >= 36 && mMobileChrome.toggleW >= 36 && mMobileChrome.toggleExpanded === 'false' && mMobileChrome.toggleText === '' && mMobileChrome.toggleLabel === '图例' && mMobileChrome.toggleTitle === '图例' && mMobileChrome.toggleIcon === 1 && mMobileChrome.toggleSpans === 0 && mMobileChrome.legendBoxH === 0 && mMobileChrome.toggleLeft >= 0 && mMobileChrome.toggleRight <= mMobileChrome.vw && mMobileChrome.toggleTop >= mMobileChrome.stageTop && mMobileChrome.toggleBottom <= mMobileChrome.stageBottom && mMobileChrome.toolSW <= mMobileChrome.toolCW + 1, JSON.stringify(mMobileChrome));
await mp.locator('[data-action="map-legend-toggle"]').click(); await mp.waitForTimeout(160);
const mLegendOpen = await mp.evaluate(() => {
  const wrap = document.querySelector('#map-legend-wrap');
  const lg = document.querySelector('#map-legend');
  const btn = document.querySelector('[data-action="map-legend-toggle"]');
  const lr = lg.getBoundingClientRect(); const br = btn.getBoundingClientRect();
  const tb = document.querySelector('.map-toolbar'); const tr = tb.getBoundingClientRect();
  const stage = document.querySelector('#map-stage').getBoundingClientRect();
  return { open: wrap.classList.contains('is-open'), expanded: btn.getAttribute('aria-expanded'), text: btn.innerText.trim(), label: btn.getAttribute('aria-label'), title: btn.title, icon: btn.querySelectorAll('svg').length, spans: btn.querySelectorAll('span').length, legendVisible: getComputedStyle(lg).display !== 'none' && lr.width > 0 && lr.height > 0, left: Math.round(lr.left), right: Math.round(lr.right), top: Math.round(lr.top), bottom: Math.round(lr.bottom), sw: lg.scrollWidth, cw: lg.clientWidth, rows: lg.querySelectorAll('.map-legend-row').length, legendText: lg.innerText, btnTop: Math.round(br.top), btnBottom: Math.round(br.bottom), toolBottom: Math.round(tr.bottom), toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolSW: tb.scrollWidth, toolCW: tb.clientWidth, stageTop: Math.round(stage.top), stageBottom: Math.round(stage.bottom), vw: innerWidth };
});
check('移动端图例在右下角按钮行上方展开，6 行完整可见、图标按钮 aria-label 变收起图例、不溢出且不遮工具条', mLegendOpen.open && mLegendOpen.expanded === 'true' && mLegendOpen.text === '' && mLegendOpen.label === '收起图例' && mLegendOpen.title === '收起图例' && mLegendOpen.icon === 1 && mLegendOpen.spans === 0 && mLegendOpen.legendVisible && mLegendOpen.rows === 6 && ['城市', '大小', '状态', '本月', '颜色', '距家'].every(t => mLegendOpen.legendText.includes(t)) && ['年卡权益', '补贴票', '免费开放地点', '付费参考地点', '未打卡', '已打卡', '已用尽（变淡）', '底图线条 = 城市边界（选城市时加深）'].every(t => mLegendOpen.legendText.includes(t)) && mLegendOpen.legendText.includes('单圈金环 = 本月推荐') && !mLegendOpen.legendText.includes('本月角标') && !mLegendOpen.legendText.includes('双环') && !mLegendOpen.legendText.includes('「本」角标') && !mLegendOpen.legendText.includes('免费开放景点') && !mLegendOpen.legendText.includes('付费景点') && mLegendOpen.left >= 0 && mLegendOpen.right <= mLegendOpen.vw && mLegendOpen.right >= mLegendOpen.vw - 24 && mLegendOpen.sw <= mLegendOpen.cw + 1 && mLegendOpen.top >= mLegendOpen.toolBottom && mLegendOpen.bottom >= mLegendOpen.btnTop - 12 && mLegendOpen.bottom <= mLegendOpen.btnTop + 1 && mLegendOpen.btnBottom <= mLegendOpen.stageBottom && mLegendOpen.toolSW <= mLegendOpen.toolCW + 1, JSON.stringify(mLegendOpen));
await mp.locator('[data-action="map-legend-toggle"]').click(); await mp.waitForTimeout(140);
const mLegendClosed = await mp.evaluate(() => { const wrap = document.querySelector('#map-legend-wrap'); const lg = document.querySelector('#map-legend'); const btn = document.querySelector('[data-action="map-legend-toggle"]'); return { open: wrap.classList.contains('is-open'), expanded: btn.getAttribute('aria-expanded'), text: btn.innerText.trim(), label: btn.getAttribute('aria-label'), title: btn.title, legendH: Math.round(lg.getBoundingClientRect().height) }; });
check('移动端再次点按恢复默认折叠：图标按钮 aria-label/title 回到图例', !mLegendClosed.open && mLegendClosed.expanded === 'false' && mLegendClosed.text === '' && mLegendClosed.label === '图例' && mLegendClosed.title === '图例' && mLegendClosed.legendH === 0, JSON.stringify(mLegendClosed));
await mp.locator('[data-action="map-filter-toggle"]').click(); await mp.waitForTimeout(160);
const mMobileFilterOpen = await mp.evaluate(() => {
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const panel = document.querySelector('#map-filter-panel');
  const tb = document.querySelector('.map-toolbar');
  const ids = ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable', 'map-filter-month'];
  const doc = document.documentElement;
  const pr = panel.getBoundingClientRect();
  const tr = tb.getBoundingClientRect();
  const vr = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const primaryEl = document.querySelector('.map-primary-filters');
  const br = btn.getBoundingClientRect();
  const stage = document.querySelector('#map-stage').getBoundingClientRect();
  return {
    expanded: btn.getAttribute('aria-expanded'), text: btn.querySelector('.map-filter-toggle-label').textContent.trim(), panelHidden: panel.hidden,
    filtersOpenAttr: document.querySelector('.map-page').getAttribute('data-filters-open'),
    btnH: Math.round(br.height),
    panelH: Math.round(pr.height), panelTop: Math.round(pr.top), panelLeft: Math.round(pr.left), panelRight: Math.round(pr.right), panelSW: panel.scrollWidth, panelCW: panel.clientWidth,
    cols: getComputedStyle(panel).gridTemplateColumns.split(' ').filter(Boolean).length,
    primaryExists: !!primaryEl && primaryEl.contains(document.getElementById('map-city')) && primaryEl.contains(document.getElementById('map-search')),
    city: vr('map-city'), search: vr('map-search'),
    selects: ids.map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { id: id, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), h: Math.round(r.height) }; }),
    toolH: Math.round(tr.height), toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolTop: Math.round(tr.top), toolBottom: Math.round(tr.bottom), toolSW: tb.scrollWidth, toolCW: tb.clientWidth,
    sw: doc.scrollWidth, cw: doc.clientWidth, vw: innerWidth, stageTop: Math.round(stage.top), stageBottom: Math.round(stage.bottom)
  };
});
check('移动端展开筛选面板：搜索保持第二行可见，城市与 6 个下拉 2 列 3 行在其下方完整可见且不横向溢出', mMobileFilterOpen.expanded === 'true' && mMobileFilterOpen.text === '收起筛选' && !mMobileFilterOpen.panelHidden && mMobileFilterOpen.filtersOpenAttr === 'true' && mMobileFilterOpen.btnH === 30 && mMobileFilterOpen.panelH > 0 && mMobileFilterOpen.cols === 2 && mMobileFilterOpen.selects.length === 6 && new Set(mMobileFilterOpen.selects.map((s) => s.top)).size === 3 && new Set(mMobileFilterOpen.selects.map((s) => s.left)).size === 2 && mMobileFilterOpen.primaryExists && mMobileFilterOpen.city.w > 0 && mMobileFilterOpen.city.h >= 28 && mMobileFilterOpen.city.left >= 0 && mMobileFilterOpen.city.right <= mMobileFilterOpen.vw && mMobileFilterOpen.city.top >= mMobileFilterOpen.search.bottom && mMobileFilterOpen.city.bottom <= mMobileFilterOpen.panelTop + 1 && mMobileFilterOpen.search.w > 0 && mMobileFilterOpen.search.h >= 28 && mMobileFilterOpen.search.left >= 0 && mMobileFilterOpen.search.right <= mMobileFilterOpen.vw && mMobileFilterOpen.search.top >= mMobileFilterOpen.toolTop && mMobileFilterOpen.panelLeft >= 0 && mMobileFilterOpen.panelRight <= mMobileFilterOpen.vw && mMobileFilterOpen.panelSW <= mMobileFilterOpen.panelCW + 1 && mMobileFilterOpen.selects.every((s) => s.h >= 28 && s.left >= 0 && s.right <= mMobileFilterOpen.vw && s.left >= mMobileFilterOpen.panelLeft - 1 && s.right <= mMobileFilterOpen.panelRight + 1) && mMobileFilterOpen.toolLeft >= 0 && mMobileFilterOpen.toolRight <= mMobileFilterOpen.vw && mMobileFilterOpen.toolTop >= mMobileFilterOpen.stageTop && mMobileFilterOpen.toolBottom <= mMobileFilterOpen.stageBottom && mMobileFilterOpen.toolSW <= mMobileFilterOpen.toolCW + 1 && mMobileFilterOpen.sw <= mMobileFilterOpen.cw + 1, JSON.stringify(mMobileFilterOpen));
await mp.selectOption('#map-filter-bookable', 'sameDay'); await mp.waitForTimeout(140);
check('移动端筛选面板选择当日可约 → 153 项且按钮显示数量', (await mp.locator('#map-count').textContent()) === '显示 153 / 213 处地点' && (await mp.locator('[data-action="map-filter-toggle"] .map-filter-toggle-label').textContent()).trim() === '收起筛选 · 1' && (await mp.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 153);
await mp.selectOption('#map-filter-bookable', 'all'); await mp.waitForTimeout(140);
await mp.locator('[data-action="map-filter-toggle"]').click(); await mp.waitForTimeout(140);
const mMobileFilterReclosed = await mp.evaluate(() => { const tb = document.querySelector('.map-toolbar'); const tr = tb.getBoundingClientRect(); const sr = document.querySelector('#map-search').getBoundingClientRect(); const city = document.querySelector('#map-city').getBoundingClientRect(); return { expanded: document.querySelector('[data-action="map-filter-toggle"]').getAttribute('aria-expanded'), text: document.querySelector('[data-action="map-filter-toggle"] .map-filter-toggle-label').textContent.trim(), panelHidden: document.querySelector('#map-filter-panel').hidden, count: document.querySelector('#map-count').textContent, toolH: Math.round(tr.height), toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolBottom: Math.round(tr.bottom), filtersOpenAttr: document.querySelector('.map-page').getAttribute('data-filters-open'), cityHidden: city.width === 0, search: { left: Math.round(sr.left), right: Math.round(sr.right), top: Math.round(sr.top), h: Math.round(sr.height), w: Math.round(sr.width) }, primaryHidden: !document.querySelector('.map-primary-filters') || getComputedStyle(document.querySelector('.map-primary-filters')).display === 'none', sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, stageBottom: Math.round(document.querySelector('#map-stage').getBoundingClientRect().bottom) }; });
check('移动端再次点按收起筛选面板：城市/面板重新收起，搜索仍常驻第二行且工具条保持紧凑', mMobileFilterReclosed.expanded === 'false' && mMobileFilterReclosed.text === '筛选' && mMobileFilterReclosed.panelHidden && mMobileFilterReclosed.count === '显示 213 / 213 处地点' && mMobileFilterReclosed.toolH <= 100 && mMobileFilterReclosed.filtersOpenAttr === 'false' && mMobileFilterReclosed.cityHidden && !mMobileFilterReclosed.primaryHidden && mMobileFilterReclosed.search.w > 0 && mMobileFilterReclosed.search.h === 30 && mMobileFilterReclosed.search.left >= mMobileFilterReclosed.toolLeft && mMobileFilterReclosed.search.right <= mMobileFilterReclosed.toolRight && mMobileFilterReclosed.search.top >= 0 && mMobileFilterReclosed.toolBottom <= mMobileFilterReclosed.stageBottom && mMobileFilterReclosed.sw <= mMobileFilterReclosed.cw + 1, JSON.stringify(mMobileFilterReclosed));
await mp.locator('[data-action="map-home-menu"]').click(); await mp.waitForTimeout(100);
const mMobileHomeMenu = await mp.evaluate(() => { const menu = document.querySelector('#map-home-menu'); const r = menu.getBoundingClientRect(); const btn = document.querySelector('[data-action="map-home-menu"]').getBoundingClientRect(); const stage = document.querySelector('#map-stage').getBoundingClientRect(); return { visible: !menu.hidden, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), btnTop: Math.round(btn.top), stageTop: Math.round(stage.top), stageBottom: Math.round(stage.bottom), vw: innerWidth, text: menu.innerText }; });
check('移动端家菜单在右下角按钮上方可见且不溢出', mMobileHomeMenu.visible && mMobileHomeMenu.left >= 0 && mMobileHomeMenu.right <= mMobileHomeMenu.vw && mMobileHomeMenu.top >= mMobileHomeMenu.stageTop && mMobileHomeMenu.bottom <= mMobileHomeMenu.btnTop && mMobileHomeMenu.bottom <= mMobileHomeMenu.stageBottom && mMobileHomeMenu.text.includes('在地图上选点') && mMobileHomeMenu.text.includes('用当前位置设为家') && mMobileHomeMenu.text.includes('清除家'), JSON.stringify(mMobileHomeMenu));
await mp.locator('#map-home-menu [data-action="map-home-pick"]').click(); await mp.waitForTimeout(120);
const mMobilePick = await mp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const r = menu.getBoundingClientRect();
  const tb = document.querySelector('.map-toolbar').getBoundingClientRect();
  const btn = document.querySelector('[data-action="map-home-menu"]');
  return { visible: !menu.hidden, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), vw: innerWidth, sw: menu.scrollWidth, cw: menu.clientWidth, toolLeft: Math.round(tb.left), toolRight: Math.round(tb.right), toolH: Math.round(tb.height), text: menu.innerText, pressed: btn.getAttribute('aria-pressed'), noPickbar: !document.querySelector('#map-pickbar') };
});
check('移动端家菜单进入点选：提示完整可见、不溢出且不撑高工具条', mMobilePick.visible && mMobilePick.left >= 0 && mMobilePick.right <= mMobilePick.vw && mMobilePick.sw <= mMobilePick.cw + 1 && mMobilePick.text.includes('点击地图空白处设置家的位置') && mMobilePick.text.includes('取消点选') && mMobilePick.toolH <= 100 && mMobilePick.toolLeft >= 0 && mMobilePick.toolRight <= mMobilePick.vw && mMobilePick.pressed === 'true' && mMobilePick.noPickbar, JSON.stringify(mMobilePick));
await mp.keyboard.press('Escape'); await mp.waitForTimeout(120);
const mMobilePickGone = await mp.evaluate(() => ({ hidden: document.querySelector('#map-home-menu').hidden, pressed: document.querySelector('[data-action="map-home-menu"]').getAttribute('aria-pressed'), menuOpen: RoamApp.mapView.homeMenuOpen }));
check('移动端 Escape 取消家点选并收起家菜单', mMobilePickGone.hidden === true && mMobilePickGone.pressed === 'false' && mMobilePickGone.menuOpen === false, JSON.stringify(mMobilePickGone));
check('移动端地图无 console/page/request 错误（含家菜单）', mErrors.length === 0, mErrors.join(' || '));
// 移动端点选预览卡：展开筛选面板后搜索与筛选同时可用
await mp.locator('[data-action="map-filter-toggle"]').click(); await mp.waitForTimeout(140);
await mp.fill('#map-search', '翠华'); await mp.waitForTimeout(160);
await mp.evaluate(() => window.__mapStub.clickMarker(6)); await mp.waitForTimeout(160);
const mCardBox = await mp.evaluate(() => { const cardEl = document.querySelector('#map-card'); const c = cardEl.getBoundingClientRect(); const s = document.querySelector('#map-stage').getBoundingClientRect(); const tb = document.querySelector('.tabbar').getBoundingClientRect(); const d = document.querySelector('#map-dock').getBoundingClientRect(); const close = cardEl.querySelector('.map-card-close').getBoundingClientRect(); const hours = cardEl.querySelector('.map-card-hours'); const hr = hours ? hours.getBoundingClientRect() : null; const sid = RoamApp.mapView.selectedId; const all = (window.CARD_DATA.attractions || []).concat(window.CARD_DATA.freeSpots || [], window.CARD_DATA.paidSpots || []); const item = all.filter(x => x.id === sid)[0] || null; const expected = !item || !item.openTime || !item.closeTime ? ((item && typeof item.amapHours === 'string' && item.amapHours.trim()) ? item.amapHours : '以官方公告为准') : (item.openTime === '00:00' && item.closeTime === '24:00' ? '全天开放' : item.openTime + '–' + item.closeTime); const cardCS = getComputedStyle(cardEl); return { visible: !cardEl.hidden, left: Math.round(c.left), right: Math.round(c.right), bottom: Math.round(c.bottom), top: Math.round(c.top), vw: innerWidth, stageBottom: Math.round(s.bottom), tabTop: Math.round(tb.top), dockTop: Math.round(d.top), dockLeft: Math.round(d.left), dockRight: Math.round(d.right), cardSW: cardEl.scrollWidth, cardCW: cardEl.clientWidth, cardOverflowY: cardCS.overflowY, cardMaxHeight: cardCS.maxHeight, closeW: Math.round(close.width), closeH: Math.round(close.height), text: cardEl.innerText, hoursCount: cardEl.querySelectorAll('.map-card-hours').length, hoursText: hours ? hours.innerText : '', expected: expected, hoursLeft: hr ? Math.round(hr.left) : null, hoursRight: hr ? Math.round(hr.right) : null, hoursSW: hours ? hours.scrollWidth : null, hoursCW: hours ? hours.clientWidth : null }; });
check('移动端景点预览卡在地图内、位于右下角 dock 之上且不溢出、限高内部滚动、关闭按钮 ≥44px，开放时间行不溢出', mCardBox.visible && mCardBox.left >= 0 && mCardBox.right <= mCardBox.vw && mCardBox.bottom <= mCardBox.dockTop - 1 && mCardBox.bottom <= mCardBox.tabTop + 1 && mCardBox.dockLeft >= 0 && mCardBox.dockRight <= mCardBox.vw && mCardBox.cardSW <= mCardBox.cardCW + 1 && mCardBox.cardOverflowY === 'auto' && mCardBox.cardMaxHeight !== 'none' && mCardBox.closeW >= 44 && mCardBox.closeH >= 44 && mCardBox.text.includes('翠华山') && mCardBox.hoursCount === 1 && mCardBox.hoursText.includes('开放时间：' + mCardBox.expected) && !/null|undefined/i.test(mCardBox.hoursText) && mCardBox.hoursLeft >= mCardBox.left && mCardBox.hoursRight <= mCardBox.right && mCardBox.hoursSW <= mCardBox.hoursCW + 1, JSON.stringify({ l: mCardBox.left, r: mCardBox.right, b: mCardBox.bottom, dt: mCardBox.dockTop, sb: mCardBox.stageBottom, tt: mCardBox.tabTop, sw: mCardBox.cardSW, cw: mCardBox.cardCW, oy: mCardBox.cardOverflowY, mh: mCardBox.cardMaxHeight, cw2: mCardBox.closeW, ch: mCardBox.closeH, exp: mCardBox.expected, hl: mCardBox.hoursLeft, hr: mCardBox.hoursRight, hsw: mCardBox.hoursSW, hcw: mCardBox.hoursCW }));
// 预览卡打开时家菜单必须位于卡片之上，可直接点击菜单项
await mp.locator('[data-action="map-home-menu"]').click(); await mp.waitForTimeout(140);
const mCardMenu = await mp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const items = [...menu.querySelectorAll('.map-home-menu-item')];
  const item = items[0];
  const r = item ? item.getBoundingClientRect() : null;
  const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
  return { visible: !menu.hidden, items: items.length, topmost: !!hit && menu.contains(hit), hit: hit ? (hit.className || hit.tagName) : '', dockZ: getComputedStyle(document.querySelector('#map-dock')).zIndex, cardZ: getComputedStyle(document.querySelector('#map-card')).zIndex };
});
check('移动端预览卡打开时家菜单位于卡片之上且菜单项可点击', mCardMenu.visible && mCardMenu.items >= 3 && mCardMenu.topmost, JSON.stringify(mCardMenu));
await mp.keyboard.press('Escape'); await mp.waitForTimeout(100);
await mNoOverflow('移动端地图预览卡');
await mp.locator('#map-card [data-action="map-close-card"]').click(); await mp.waitForTimeout(120);
await mp.fill('#map-search', ''); await mp.waitForTimeout(140);
check('移动端离开前筛选面板保持展开', (await mp.evaluate(() => RoamApp.mapView.filtersOpen)) === true && (await mp.locator('#map-filter-panel').isVisible()) && (await mp.locator('#map-search').isVisible()));
// 无结果与行程地图无图例时，手机端图例按钮也应隐藏
await mp.fill('#map-search', '不存在xyz'); await mp.waitForTimeout(160);
const mEmptyLegend = await mp.evaluate(() => { const toggle = document.querySelector('[data-action="map-legend-toggle"]'); const legend = document.querySelector('#map-legend'); const r = toggle.getBoundingClientRect(); return { emptyVisible: !document.querySelector('#map-empty').hidden, toggleHidden: toggle.hidden || getComputedStyle(toggle).display === 'none' || r.width === 0 || r.height === 0, legendHidden: legend.hidden, legendRectW: Math.round(legend.getBoundingClientRect().width) }; });
check('移动端筛选无结果时隐藏图例与图例按钮', mEmptyLegend.emptyVisible && mEmptyLegend.toggleHidden && mEmptyLegend.legendHidden && mEmptyLegend.legendRectW === 0, JSON.stringify(mEmptyLegend));
await mp.locator('#map-empty [data-action="map-clear-filters"]').click(); await mp.waitForTimeout(160);
const mLegendRestored = await mp.evaluate(() => { const toggle = document.querySelector('[data-action="map-legend-toggle"]'); return { count: document.querySelector('#map-count').textContent, toggleVisible: !toggle.hidden && getComputedStyle(toggle).display !== 'none' && toggle.getBoundingClientRect().width > 0 }; });
check('移动端清除筛选后图例按钮恢复', mLegendRestored.count === '显示 213 / 213 处地点' && mLegendRestored.toggleVisible, JSON.stringify(mLegendRestored));
await mp.locator('[data-action="map-mode"][data-mode="trips"]').click(); await mp.waitForTimeout(180);
const mTripLegend = await mp.evaluate(() => { const toggle = document.querySelector('[data-action="map-legend-toggle"]'); const legend = document.querySelector('#map-legend'); const r = toggle.getBoundingClientRect(); return { mode: document.querySelector('.map-page').getAttribute('data-map-mode'), toggleHidden: toggle.hidden || getComputedStyle(toggle).display === 'none' || r.width === 0 || r.height === 0, legendHidden: legend.hidden, legendOpen: RoamApp.mapView.legendOpen }; });
check('移动端行程地图无图例时隐藏图例按钮', mTripLegend.mode === 'trips' && mTripLegend.toggleHidden && mTripLegend.legendHidden && mTripLegend.legendOpen === false, JSON.stringify(mTripLegend));
await mp.locator('[data-action="map-mode"][data-mode="benefits"]').click(); await mp.waitForTimeout(180);
const mBackLegend = await mp.evaluate(() => { const toggle = document.querySelector('[data-action="map-legend-toggle"]'); return { toggleVisible: !toggle.hidden && getComputedStyle(toggle).display !== 'none' && toggle.getBoundingClientRect().width >= 36, expanded: toggle.getAttribute('aria-expanded'), text: toggle.innerText.trim(), label: toggle.getAttribute('aria-label'), title: toggle.title, icon: toggle.querySelectorAll('svg').length, legendHidden: document.querySelector('#map-legend').hidden }; });
check('切回权益地图后图标按钮恢复且默认收起', mBackLegend.toggleVisible && !mBackLegend.legendHidden && mBackLegend.expanded === 'false' && mBackLegend.text === '' && mBackLegend.label === '图例' && mBackLegend.title === '图例' && mBackLegend.icon === 1, JSON.stringify(mBackLegend));

await mp.locator('.tabbar [data-nav="benefits"]').click();
await mp.waitForSelector('.ledger-row');
await mp.waitForTimeout(250);
check('移动端底部页签切到权益清单', (await mp.evaluate(() => location.hash)) === '#/benefits' && (await mp.locator('#mobile-page-label').textContent()) === '权益');
check('移动端离开地图页后筛选面板开合状态重置', (await mp.evaluate(() => RoamApp.mapView.filtersOpen)) === false);
const fClosed = await mp.evaluate(() => {
  const panel = document.querySelector('#benefit-filter-panel');
  const btn = document.querySelector('#benefit-filter-toggle');
  return { panelVisible: panel ? panel.getBoundingClientRect().height > 0 : false, expanded: btn?.getAttribute('aria-expanded'), text: btn?.innerText.trim() || '', openAttr: document.querySelector('.filters')?.getAttribute('data-filters-open') };
});
check('移动端权益筛选默认收起，搜索框常驻，按钮显示「筛选」', fClosed.panelVisible === false && fClosed.expanded === 'false' && fClosed.text === '筛选' && fClosed.openAttr === 'false' && (await mp.locator('#benefit-search').isVisible()), JSON.stringify(fClosed));
await mp.locator('#benefit-filter-toggle').click(); await mp.waitForTimeout(150);
const fOpen = await mp.evaluate(() => ({ visible: !!document.querySelector('#benefit-filter-panel') && document.querySelector('#benefit-filter-panel').getBoundingClientRect().height > 0, expanded: document.querySelector('#benefit-filter-toggle')?.getAttribute('aria-expanded'), text: document.querySelector('#benefit-filter-toggle')?.innerText.trim() || '', selects: [...document.querySelectorAll('#benefit-filter-panel select')].filter(s => s.getBoundingClientRect().height > 0).length }));
check('移动端展开权益筛选：面板显示且按钮变「收起筛选」', fOpen.visible && fOpen.expanded === 'true' && fOpen.text === '收起筛选' && fOpen.selects === 6, JSON.stringify(fOpen));
await mp.selectOption('#filter-city', '西安'); await mp.waitForTimeout(160);
const fActive = await mp.evaluate(() => ({ count: document.querySelectorAll('.ledger-row').length, btn: document.querySelector('#benefit-filter-toggle')?.innerText || '', expanded: document.querySelector('#benefit-filter-toggle')?.getAttribute('aria-expanded'), panelVisible: document.querySelector('#benefit-filter-panel').getBoundingClientRect().height > 0, chips: [...document.querySelectorAll('#benefit-filter-chips button')].map(b => ({ text: b.innerText.trim(), aria: b.getAttribute('aria-label') })) }));
check('移动端筛选后结果更新、面板保持展开且按钮显示数量', fActive.count === 66 && fActive.expanded === 'true' && fActive.panelVisible === true && /收起筛选\s*·\s*1/.test(fActive.btn) && fActive.chips.length === 1 && fActive.chips[0].text.includes('西安') && fActive.chips[0].aria.includes('城市'), JSON.stringify(fActive));
await mp.locator('#benefit-filter-chips button').click(); await mp.waitForTimeout(160);
const fRemoved = await mp.evaluate(() => ({ count: document.querySelectorAll('.ledger-row').length, chips: document.querySelectorAll('#benefit-filter-chips button').length, city: document.querySelector('#filter-city')?.value, btn: document.querySelector('#benefit-filter-toggle')?.innerText || '', focused: document.activeElement?.id || '', expanded: document.querySelector('#benefit-filter-toggle')?.getAttribute('aria-expanded') }));
check('移动端点已选条件标签可移除该项并恢复结果', fRemoved.count === 213 && fRemoved.chips === 0 && fRemoved.city === '全部' && fRemoved.btn === '收起筛选' && fRemoved.expanded === 'true', JSON.stringify(fRemoved));
check('移动端移除条件后焦点回到筛选按钮', fRemoved.focused === 'benefit-filter-toggle');
await mp.locator('.tabbar [data-nav="home"]').click(); await mp.waitForTimeout(180);
await mp.locator('.tabbar [data-nav="benefits"]').click();
await mp.waitForSelector('.ledger-row'); await mp.waitForTimeout(220);
const fReset = await mp.evaluate(() => ({ expanded: document.querySelector('#benefit-filter-toggle')?.getAttribute('aria-expanded'), visible: document.querySelector('#benefit-filter-panel').getBoundingClientRect().height > 0, text: document.querySelector('#benefit-filter-toggle')?.innerText.trim() || '', rows: document.querySelectorAll('.ledger-row').length }));
check('离开权益页再回来筛选面板恢复收起', fReset.expanded === 'false' && fReset.visible === false && fReset.text === '筛选' && fReset.rows === 213, JSON.stringify(fReset));
const mSearch = await mp.evaluate(() => {
  const s = document.querySelector('#benefit-search'); const svg = document.querySelector('.search-box > svg'); const kbd = document.querySelector('.search-box kbd');
  const cs = getComputedStyle(s); const sr = s.getBoundingClientRect(); const vr = svg.getBoundingClientRect(); const kr = kbd.getBoundingClientRect();
  const pl = parseFloat(cs.paddingLeft); const pr = parseFloat(cs.paddingRight);
  return { pl: pl, pr: pr, svgRight: Math.round(vr.right), textLeft: Math.round(sr.left + pl), kbdLeft: Math.round(kr.left), textRight: Math.round(sr.right - pr), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
});
check('移动端权益搜索框：放大镜与 / 提示不压文字且无横向溢出', mSearch.pl >= 44 && mSearch.pr >= 56 && mSearch.svgRight <= mSearch.textLeft - 8 && mSearch.kbdLeft >= mSearch.textRight + 8 && mSearch.sw <= mSearch.cw + 1, JSON.stringify(mSearch));
const mBenefitLayout = await mp.evaluate(() => {
  const row = document.querySelector('.ledger-row[data-id="1"]');
  const thead = document.querySelector('.ledger-table thead');
  const cell = (label) => row ? row.querySelector('td[data-label="' + label + '"]') : null;
  const dist = cell('距离'), months = cell('适宜月份');
  const th = row ? row.querySelector('th.lt-id.lt-name') : null;
  return {
    headHidden: !thead || getComputedStyle(thead).display === 'none',
    rowDisplay: row ? getComputedStyle(row).display : '',
    distText: dist ? dist.textContent.trim() : '',
    monthsText: months ? months.textContent.trim() : '',
    tdCount: row ? row.querySelectorAll('td[data-label]').length : 0,
    labels: row ? [...row.querySelectorAll('td[data-label]')].map(td => td.getAttribute('data-label')) : [],
    thTokens: th ? th.className.split(/\s+/).filter(Boolean) : [],
    thNo: th ? (th.querySelector('.lt-no')?.textContent.trim() || '') : '',
    thName: th ? (th.querySelector('.ledger-name-btn')?.textContent.trim() || '') : '',
    thTag: th ? (th.querySelector('.pay-tag')?.textContent.trim() || '') : '',
    forbidden: row ? row.querySelectorAll('.lt-type, .lt-place, .lt-grade-cat, .lt-bookable, .lt-rule-note').length : -1,
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth
  };
});
check('移动端权益卡片：表头隐藏，合并名称首列 + 5 个字段语义保留，旧列不存在且不溢出', mBenefitLayout.headHidden && mBenefitLayout.rowDisplay === 'grid' && mBenefitLayout.tdCount === 5 && JSON.stringify(mBenefitLayout.labels) === JSON.stringify(['权益 / 价格', '进度', '适宜月份', '距离', '详情']) && mBenefitLayout.thTokens.includes('lt-id') && mBenefitLayout.thTokens.includes('lt-name') && mBenefitLayout.thNo === '1' && mBenefitLayout.thName.includes('武当山') && mBenefitLayout.thTag === '补贴票' && mBenefitLayout.forbidden === 0 && mBenefitLayout.distText === '未设家' && mBenefitLayout.monthsText.includes('4–5、9–10 月') && mBenefitLayout.sw <= mBenefitLayout.cw + 1, JSON.stringify(mBenefitLayout));
const mCard = await mp.evaluate(() => {
  const rows = [...document.querySelectorAll('.ledger-row')];
  const first = rows[0];
  const r = first.getBoundingClientRect();
  const visible = [...first.querySelectorAll('th,td')].every(cell => cell.getBoundingClientRect().height > 0 && (cell.textContent.trim().length > 0 || !!cell.querySelector('button[aria-label]')));
  const cellOf = (sel) => { const el = first.querySelector(sel); return el ? Math.round(el.getBoundingClientRect().height) : 0; };
  return { display: getComputedStyle(first).display, h: Math.round(r.height), sw: first.scrollWidth, cw: first.clientWidth, visible, tableSW: document.querySelector('.ledger-table').scrollWidth, wrapCW: document.querySelector('.ledger-table-wrap').clientWidth, cellHeights: ['lt-name', 'lt-price', 'lt-times', 'lt-months', 'lt-distance', 'lt-detail'].map(c => cellOf('.' + c)) };
});
check('移动端明细为紧凑台账卡片：6 个单元格都可见、不横向溢出、高度≤200px', mCard.display === 'grid' && mCard.visible && mCard.sw <= mCard.cw + 1 && mCard.h <= 200 && mCard.tableSW <= mCard.wrapCW + 1 && mCard.cellHeights.every(h => h > 0), JSON.stringify(mCard));
const mLedgerCard = await mp.evaluate(() => {
  const first = document.querySelector('.ledger-row');
  const cs = getComputedStyle(first);
  const cells = [...first.querySelectorAll('th,td')];
  const visible = cells.every(cell => cell.getBoundingClientRect().height > 0 && (cell.textContent.trim().length > 0 || !!cell.querySelector('button[aria-label]')));
  return { display: cs.display, borderLeft: parseFloat(cs.borderLeftWidth), radius: parseFloat(cs.borderTopLeftRadius), fields: cells.length, visible: visible, h: Math.round(first.getBoundingClientRect().height), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
});
check('移动端权益卡片为左侧细墨线台账纸条：网格、边框侧线≥1px、小圆角、6 个单元格完整且高度≤200', mLedgerCard.display === 'grid' && mLedgerCard.borderLeft >= 1 && mLedgerCard.radius <= 2 && mLedgerCard.fields === 6 && mLedgerCard.visible && mLedgerCard.h <= 200 && mLedgerCard.sw <= mLedgerCard.cw + 1, JSON.stringify(mLedgerCard));
const mFields = await mp.evaluate(() => {
  const r = document.querySelector('.ledger-row[data-id="1"]');
  const q = s => r.querySelector(s);
  const th = q('th.lt-id.lt-name');
  return {
    no: th?.querySelector('.lt-no')?.textContent.trim() || '',
    name: th?.querySelector('.ledger-name-btn')?.innerText.trim() || '',
    type: th?.querySelector('.pay-tag')?.innerText.trim() || '',
    price: q('.lt-price')?.innerText.trim() || '',
    times: q('.lt-times')?.innerText.trim() || '',
    months: q('.lt-months')?.innerText.trim() || '',
    dist: q('.lt-distance')?.innerText.trim() || '',
    detailBtn: !!q('.lt-detail .ledger-detail-btn[aria-label]'),
    forbidden: r.querySelectorAll('.lt-type, .lt-place, .lt-grade-cat, .lt-bookable, .lt-rule-note').length
  };
});
check('移动端卡片保留 5 项信息 + 箭头：编号/名称/补贴票/权益价格/进度/适宜月份/距离，无旧列内容', mFields.no === '1' && mFields.name.includes('武当山') && mFields.type.includes('补贴票') && mFields.price.includes('¥240') && mFields.price.includes('省') && mFields.times.includes('限') && mFields.months.includes('月') && mFields.dist === '未设家' && mFields.detailBtn && mFields.forbidden === 0, JSON.stringify(mFields));
await mNoOverflow('移动端权益清单');
await mShot('mobile-benefits.png');

// 移动端二维表
await mp.locator('[data-action="benefit-view"][data-view="matrix"]').click(); await mp.waitForTimeout(200);
const mMxUnset = await mp.evaluate(() => { const mBtn = document.querySelector('[data-action="benefit-view"][data-view="matrix"]'); return { heads: [...document.querySelectorAll('.ledger-matrix thead th')].map(th => th.innerText.replace(/\s+/g, ' ').trim()), rows: document.querySelectorAll('.ledger-matrix tbody tr').length, chips: document.querySelectorAll('.ledger-matrix .mx-chip').length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, wrapMaxHeight: getComputedStyle(document.querySelector('.ledger-matrix-wrap')).maxHeight, headerPos: getComputedStyle(document.querySelector('.ledger-matrix thead th.mx-col')).position, wideToggle: document.querySelectorAll('.matrix-wide-toggle').length, wideBar: document.querySelectorAll('.matrix-wide-bar').length, badgeContent: mBtn ? getComputedStyle(mBtn, '::after').content : '', badgePadRight: mBtn ? parseFloat(getComputedStyle(mBtn).paddingRight) : 0 }; });
check('移动端二维表未设家单列、12 个月份行 1694 个 chip 且页面不横向溢出、无宽列控制条；矩阵按钮带「表格」角标', mMxUnset.heads.length === 2 && mMxUnset.heads[1].includes('未设家') && mMxUnset.rows === 12 && mMxUnset.chips === 1694 && mMxUnset.sw <= mMxUnset.cw + 1 && mMxUnset.wrapMaxHeight === 'none' && mMxUnset.headerPos === 'static' && mMxUnset.wideToggle === 0 && mMxUnset.wideBar === 0 && mMxUnset.badgeContent === '"表格"' && mMxUnset.badgePadRight >= 26, JSON.stringify(mMxUnset));
await mp.evaluate(() => { RoamApp.state.home = { lng: 108.94, lat: 34.26 }; RoamApp.refresh(); }); await mp.waitForTimeout(200);
const mMxWideDefault = await mp.evaluate(matrixWideProbe);
const mMxWideToggle = mp.locator('.matrix-wide-toggle');
if (await mMxWideToggle.count()) await mMxWideToggle.click();
await mp.waitForTimeout(160);
const mMxWideShown = await mp.evaluate(matrixWideProbe);
if (await mMxWideToggle.count()) await mMxWideToggle.click();
await mp.waitForTimeout(160);
const mMxWideRehidden = await mp.evaluate(matrixWideProbe);
const mMxHome = await mp.evaluate(() => {
  const wrap = document.querySelector('.ledger-matrix-wrap'); const seasonTh = document.querySelector('.ledger-matrix tbody th'); const corner = document.querySelector('.ledger-matrix thead .mx-corner'); const headerTh = document.querySelector('.ledger-matrix thead th.mx-col'); const r = wrap.getBoundingClientRect(); const wrapCS = getComputedStyle(wrap);
  const seasonLeftBefore = seasonTh.getBoundingClientRect().left; const cornerLeftBefore = corner ? corner.getBoundingClientRect().left : 0;
  wrap.scrollLeft = 120;
  const hScrollLeft = wrap.scrollLeft; const seasonLeftAfter = seasonTh.getBoundingClientRect().left; const cornerLeftAfter = corner ? corner.getBoundingClientRect().left : 0;
  wrap.scrollLeft = 0;
  return { labels: [...document.querySelectorAll('.ledger-matrix thead th')].slice(1).map(th => th.querySelector('.mx-col-label')?.textContent.trim() || ''), heads: document.querySelectorAll('.ledger-matrix thead th').length, rows: document.querySelectorAll('.ledger-matrix tbody tr').length, chips: document.querySelectorAll('.ledger-matrix .mx-chip').length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, wrapSW: wrap.scrollWidth, wrapCW: wrap.clientWidth, wrapSH: wrap.scrollHeight, wrapCH: wrap.clientHeight, wrapLeft: Math.round(r.left), wrapRight: Math.round(r.right), vw: window.innerWidth, sticky: getComputedStyle(seasonTh).position, seasonLeft: getComputedStyle(seasonTh).left, seasonBg: getComputedStyle(seasonTh).backgroundColor, cornerSticky: corner ? getComputedStyle(corner).position : '', cornerLeft: corner ? getComputedStyle(corner).left : '', overflowX: wrapCS.overflowX, overflowY: wrapCS.overflowY, wrapMaxHeight: wrapCS.maxHeight, headerPos: headerTh ? getComputedStyle(headerTh).position : '', headerTop: headerTh ? getComputedStyle(headerTh).top : '', hScrollLeft, seasonLeftBefore, seasonLeftAfter, cornerLeftBefore, cornerLeftAfter, hScrollRestored: wrap.scrollLeft === 0 };
});
check('移动端设家后二维表默认隐藏 50 km 以上三档、4 窄列可见且切换按钮不溢出，展开后可横向滚动、页面不溢出，再点恢复隐藏；12 行内部横向滚动、首列与表头角落固定', mMxHome.heads === 8 && mMxHome.rows === 12 && mMxHome.labels[0] === '≤5 km' && mMxHome.labels[6] === '>200 km' && mMxHome.chips === 1694 && mMxHome.sw <= mMxHome.cw + 1 && mMxHome.wrapSW > mMxHome.wrapCW && mMxHome.wrapLeft >= 0 && mMxHome.wrapRight <= mMxHome.vw && mMxHome.sticky === 'sticky' && mMxHome.seasonLeft === '0px' && mMxHome.seasonBg !== 'rgba(0, 0, 0, 0)' && mMxHome.cornerSticky === 'sticky' && mMxHome.cornerLeft === '0px' && (mMxHome.overflowX === 'auto' || mMxHome.overflowX === 'scroll') && mMxHome.wrapMaxHeight === 'none' && mMxHome.wrapSH <= mMxHome.wrapCH + 1 && mMxHome.headerPos === 'static' && mMxHome.hScrollLeft > 0 && Math.abs(mMxHome.seasonLeftAfter - mMxHome.seasonLeftBefore) <= 1 && Math.abs(mMxHome.cornerLeftAfter - mMxHome.cornerLeftBefore) <= 1 && mMxHome.hScrollRestored && mxWideMobileHiddenOk(mMxWideDefault) && mMxWideDefault.announcer === '筛出 213 项' && mxWideMobileShownOk(mMxWideShown) && mMxWideShown.announcer === '已显示 50 km 以上距离列，筛出 213 项' && mxWideMobileHiddenOk(mMxWideRehidden) && mMxWideRehidden.announcer === '已隐藏 50 km 以上距离列，筛出 213 项', JSON.stringify({ mMxHome, wideDefault: { cls: mMxWideDefault.tableClass, vis: mMxWideDefault.visibleHeaders, hid: mMxWideDefault.hiddenHeaders, toggle: mMxWideDefault.toggleText, pressed: mMxWideDefault.togglePressed, h: mMxWideDefault.toggleH, l: mMxWideDefault.toggleLeft, r: mMxWideDefault.toggleRight, barSW: mMxWideDefault.barSW, barCW: mMxWideDefault.barCW, sw: mMxWideDefault.sw, cw: mMxWideDefault.cw, hScroll: mMxWideDefault.hScroll }, wideShown: { cls: mMxWideShown.tableClass, vis: mMxWideShown.visibleHeaders, toggle: mMxWideShown.toggleText, pressed: mMxWideShown.togglePressed, h: mMxWideShown.toggleH, barSW: mMxWideShown.barSW, barCW: mMxWideShown.barCW, sw: mMxWideShown.sw, cw: mMxWideShown.cw, hScroll: mMxWideShown.hScroll }, wideRehidden: { cls: mMxWideRehidden.tableClass, vis: mMxWideRehidden.visibleHeaders, toggle: mMxWideRehidden.toggleText, pressed: mMxWideRehidden.togglePressed } }));
await hideToasts(mp);
await mp.evaluate(() => { document.querySelectorAll('.tabbar').forEach(t => { t.style.visibility = 'hidden'; }); window.scrollTo(0, 0); });
await mp.waitForTimeout(100);
await screenshotRetry(mp, { path: path.join(SHOTS, 'mobile-benefits-matrix.png'), fullPage: true });
await mp.evaluate(() => { document.querySelectorAll('.tabbar').forEach(t => { t.style.visibility = ''; }); });
await mp.evaluate(() => { RoamApp.state.home = null; RoamApp.refresh(); }); await mp.waitForTimeout(150);
await mp.locator('[data-action="benefit-view"][data-view="list"]').click(); await mp.waitForTimeout(150);
check('移动端切回明细视图恢复 213 张卡片', (await mp.locator('.ledger-row').count()) === 213 && (await mp.locator('.ledger-matrix').count()) === 0);

// 移动端详情弹层
await mp.evaluate(() => RoamApp.openAttraction(5));
await mp.waitForSelector('#sheet[open] #log-visit-form');
await mp.waitForTimeout(300);
const sheetBox = await mp.evaluate(() => {
  const d = document.querySelector('#sheet'); const inner = d.querySelector('.sheet-inner'); const body = d.querySelector('.sheet-body');
  const r = d.getBoundingClientRect(); const ir = inner.getBoundingClientRect();
  const btn = d.querySelector('#log-visit-form button[type="submit"]').getBoundingClientRect();
  return { dialogW: Math.round(r.width), innerW: Math.round(ir.width), vw: window.innerWidth, scrollW: body.scrollWidth, clientW: body.clientWidth, btnW: Math.round(btn.width), btnH: Math.round(btn.height), bodyOverflowY: getComputedStyle(body).overflowY };
});
check('移动端详情弹层贴合视口且内容不横向溢出', sheetBox.dialogW <= 390 && sheetBox.innerW <= 390 && sheetBox.scrollW <= sheetBox.clientW + 1, JSON.stringify(sheetBox));
const mSheetGeo = await mp.evaluate(() => { const r = document.querySelector('#sheet .sheet-inner').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, vw: innerWidth, vh: innerHeight }; });
check('移动端详情为贴底抽屉（底边贴视口底部、左右贴边）', Math.abs(mSheetGeo.bottom - mSheetGeo.vh) <= 1 && Math.abs(mSheetGeo.left) <= 1 && Math.abs(mSheetGeo.right - mSheetGeo.vw) <= 1, JSON.stringify(mSheetGeo));
check('移动端弹层主按钮触控高度 ≥ 44px', sheetBox.btnH >= 44, JSON.stringify(sheetBox));
const mFacts = await mp.evaluate(() => {
  const facts = document.querySelector('.detail-facts');
  const body = document.querySelector('#sheet .sheet-body');
  const items = [...facts.querySelectorAll('.detail-fact')].map(f => { const r = f.getBoundingClientRect(); const cs = getComputedStyle(f); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), sw: f.scrollWidth, cw: f.clientWidth, bt: parseFloat(cs.borderTopWidth), bb: parseFloat(cs.borderBottomWidth), cls: f.className, text: f.innerText }; });
  return { cols: getComputedStyle(facts).gridTemplateColumns.split(' ').length, items, factsH: Math.round(facts.getBoundingClientRect().height), factsSW: facts.scrollWidth, factsCW: facts.clientWidth, bodySW: body.scrollWidth, bodyCW: body.clientWidth, docSW: document.documentElement.scrollWidth, docCW: document.documentElement.clientWidth };
});
check('移动端详情五项概况为 2 列，第 5 项跨两列（宽度约等于前两项之和）且无横向溢出', mFacts.cols === 2 && mFacts.items.length === 5 && Math.abs(mFacts.items[0].top - mFacts.items[1].top) <= 1 && Math.abs(mFacts.items[2].top - mFacts.items[3].top) <= 1 && mFacts.items[2].top > mFacts.items[0].top && mFacts.items[4].top > mFacts.items[2].top && Math.abs(mFacts.items[4].w - (mFacts.items[0].w + mFacts.items[1].w)) <= 3 && Math.abs(mFacts.items[4].left - mFacts.items[0].left) <= 1 && mFacts.items.every(f => f.sw <= f.cw + 1) && mFacts.items.every(f => f.bb === 0) && mFacts.items.slice(0, 2).every(f => f.bt === 0) && mFacts.items.slice(2).every(f => f.bt >= 1) && mFacts.factsSW <= mFacts.factsCW + 1 && mFacts.bodySW <= mFacts.bodyCW + 1 && mFacts.docSW <= mFacts.docCW + 1 && mFacts.factsH <= 380, JSON.stringify(mFacts));
const mIntro = await mp.evaluate(() => {
  const intro = document.querySelector('.detail-intro');
  const btn = intro.querySelector('.detail-map-btn');
  const seal = intro.querySelector('.detail-kind-seal');
  const tags = intro.querySelector('.detail-tags');
  const blurb = intro.querySelector('.detail-blurb');
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), sw: el.scrollWidth, cw: el.clientWidth }; };
  const overlap = (a, b) => !!a && !!b && !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1);
  const r = { intro: rect(intro), btn: rect(btn), seal: rect(seal), tags: rect(tags), blurb: rect(blurb) };
  if (btn) { btn.focus(); r.focused = document.activeElement === btn; }
  return Object.assign(r, {
    text: btn ? btn.innerText.trim() : '', action: btn ? btn.getAttribute('data-action') : '', id: btn ? btn.getAttribute('data-id') : '',
    icon: !!btn && !!btn.querySelector('svg use'), visible: !!btn && !!r.btn && r.btn.w > 0 && r.btn.h > 0 && getComputedStyle(btn).display !== 'none',
    overlapSeal: overlap(r.btn, r.seal), overlapTags: overlap(r.btn, r.tags), overlapBlurb: overlap(r.btn, r.blurb),
    tagsBtnCentered: !!r.btn && !!r.tags && Math.abs((r.btn.top + r.btn.bottom) / 2 - (r.tags.top + r.tags.bottom) / 2) <= 2
  });
});
check('390px 详情「在地图上看」按钮可见、可聚焦、≥44px、位于 intro 内与标签对齐且不重叠不溢出', !!mIntro.btn && mIntro.text === '在地图上看' && mIntro.action === 'show-on-map' && mIntro.id === '5' && mIntro.icon && mIntro.visible && mIntro.focused && mIntro.btn.h >= 44 && mIntro.btn.left >= 0 && mIntro.btn.right <= 390 && mIntro.btn.sw <= mIntro.btn.cw + 1 && mIntro.btn.left >= mIntro.intro.left - 1 && mIntro.btn.right <= mIntro.intro.right + 1 && !mIntro.overlapSeal && !mIntro.overlapTags && !mIntro.overlapBlurb && mIntro.tagsBtnCentered, JSON.stringify(mIntro));
const mFold = await mp.evaluate(() => { const pa = document.querySelector('.plan-add'); const nt = document.querySelector('.detail-note'); const f = document.querySelector('#new-plan-add-form'); const p = nt?.querySelector('p'); return { planOpen: pa?.hasAttribute('open') || false, planFormVisible: f ? (f.checkVisibility ? f.checkVisibility() : f.getClientRects().length > 0) : false, noticeOpen: nt?.hasAttribute('open') || false, noticeBodyVisible: p ? (p.checkVisibility ? p.checkVisibility() : p.getClientRects().length > 0) : true }; });
check('移动端详情：加入行程与行前须知默认收起', mFold.planOpen === false && mFold.planFormVisible === false && mFold.noticeOpen === false && mFold.noticeBodyVisible === false, JSON.stringify(mFold));
const mLayout = await mp.evaluate(() => {
  const layout = document.querySelector('.detail-layout');
  const mainEl = document.querySelector('.detail-main');
  const asideEl = document.querySelector('.detail-aside');
  const main = mainEl ? mainEl.getBoundingClientRect() : { top: 0, bottom: 999 };
  const aside = asideEl ? asideEl.getBoundingClientRect() : { top: 0 };
  const facts = document.querySelector('.detail-facts');
  const body = document.querySelector('#sheet .sheet-body');
  return { cols: layout ? getComputedStyle(layout).gridTemplateColumns.split(' ').filter(Boolean).length : 0, asideTop: Math.round(aside.top), mainBottom: Math.round(main.bottom), factsCols: getComputedStyle(facts).gridTemplateColumns.split(' ').filter(Boolean).length, fullinfo: !!document.querySelector('.detail-fullinfo'), infoGrid: !!document.querySelector('.detail-info-grid'), sw: body.scrollWidth, cw: body.clientWidth, docSW: document.documentElement.scrollWidth, docCW: document.documentElement.clientWidth };
});
check('移动端详情单列阅读、概况 2 列 5 项、无完整资料表且不横向溢出', mLayout.cols === 1 && mLayout.asideTop >= mLayout.mainBottom - 1 && mLayout.factsCols === 2 && !mLayout.fullinfo && !mLayout.infoGrid && mLayout.sw <= mLayout.cw + 1 && mLayout.docSW <= mLayout.docCW + 1, JSON.stringify(mLayout));
await mShot('mobile-detail.png', false);
// 移动端快捷打卡一次（验证触控路径）
await mp.locator('#log-visit-form button[type="submit"]').click();
await mp.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '已用完');
check('移动端记一次入园成功', (await mp.evaluate(() => RoamApp.state.visits.length)) === 1);
await mp.keyboard.press('Escape');
await mp.waitForSelector('#sheet', { state: 'hidden' });

// 移动端行程页与编辑器
await mp.locator('.tabbar [data-nav="trips"]').click();
await mp.waitForSelector('.routes-section');
await mp.waitForTimeout(250);
const mTripsHead = await mp.evaluate(() => {
  const head = document.querySelector('.page-head');
  const kicker = head ? head.querySelector('.page-kicker') : null;
  const title = head ? head.querySelector('.page-title') : null;
  const lead = head ? head.querySelector('.page-lead') : null;
  const action = head ? head.querySelector('.page-head-aside .btn') : null;
  return {
    kicker: kicker ? kicker.textContent.trim() : '',
    title: title ? title.textContent.trim() : '',
    lead: lead ? lead.innerText.trim() : '',
    actionH: action ? Math.round(action.getBoundingClientRect().height) : 0,
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth
  };
});
check('移动端行程页保留册号「第 02 册 · 行程手帖」、标题/导语/主动作 ≥44px 且无横向溢出', mTripsHead.kicker === '第 02 册 · 行程手帖' && mTripsHead.title.includes('行程手帖') && mTripsHead.lead.length > 10 && mTripsHead.actionH >= 44 && mTripsHead.sw <= mTripsHead.cw + 1, JSON.stringify(mTripsHead));
check('移动端行程页到达', (await mp.evaluate(() => location.hash)) === '#/trips');
await mNoOverflow('移动端行程页');
await mShot('mobile-trips.png');
await mp.evaluate(() => RoamApp.openPlanEditor(null));
await mp.waitForSelector('#sheet[open] #plan-editor-form');
await mp.waitForTimeout(300);
const editorBox = await mp.evaluate(() => {
  const d = document.querySelector('#sheet'); const body = d.querySelector('.sheet-body'); const r = d.getBoundingClientRect();
  const pickBtn = d.querySelector('[data-action="pick-for-me"]').getBoundingClientRect();
  return { dialogW: Math.round(r.width), dialogH: Math.round(r.height), vw: window.innerWidth, vh: window.innerHeight, scrollW: body.scrollWidth, clientW: body.clientWidth + 1, pickW: Math.round(pickBtn.width), pickH: Math.round(pickBtn.height) };
});
check('移动端行程编辑器弹层不横向溢出', editorBox.dialogW <= 390 && editorBox.scrollW <= editorBox.clientW, JSON.stringify(editorBox));
const mEditorFolio = await mp.evaluate(() => {
  const inner = document.querySelector('#sheet .sheet-inner');
  const head = inner ? inner.querySelector('.sheet-head') : null;
  const cs = head ? getComputedStyle(head) : null;
  const close = inner ? inner.querySelector('.sheet-close') : null;
  const cr = close ? close.getBoundingClientRect() : null;
  return {
    folio: !!inner && inner.classList.contains('sheet-inner--folio'),
    lineStyle: cs ? cs.borderBottomStyle : '',
    lineWidth: cs ? parseFloat(cs.borderBottomWidth) : 0,
    title: document.querySelector('#sheet-title') ? document.querySelector('#sheet-title').textContent : '',
    closeH: cr ? Math.round(cr.height) : 0,
    radius: inner ? parseFloat(getComputedStyle(inner).borderTopLeftRadius) : 99
  };
});
check('移动端编辑器弹层带 .sheet-inner--folio、.sheet-head 实线、小圆角与 ≥44px 关闭按钮', mEditorFolio.folio && mEditorFolio.lineStyle === 'solid' && mEditorFolio.lineWidth >= 1 && mEditorFolio.title === '写一条新行程' && mEditorFolio.closeH >= 44 && mEditorFolio.radius <= 4, JSON.stringify(mEditorFolio));
await mShot('mobile-editor.png', false);
await mp.locator('[data-action="pick-for-me"]').click();
await mp.waitForTimeout(200);
check('移动端「按偏好挑 3 处」可用', (await mp.locator('#editor-selected-list .selected-item').count()) === 3);
await mp.keyboard.press('Escape');
await mp.waitForSelector('#sheet', { state: 'hidden' });

// 移动端我的行囊
await mp.locator('.tabbar [data-nav="me"]').click();
await mp.waitForSelector('#settings-form');
await mp.waitForTimeout(250);
const mMeHead = await mp.evaluate(() => {
  const kicker = document.querySelector('.page-head .page-kicker');
  const title = document.querySelector('.page-head .page-title');
  const lead = document.querySelector('.page-head .page-lead');
  return {
    kicker: kicker ? kicker.textContent.trim() : '',
    title: title ? title.textContent.trim() : '',
    lead: lead ? lead.innerText.trim() : '',
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth
  };
});
check('移动端行囊页保留册号「第 04 册 · 我的行囊」、标题/导语且无横向溢出', mMeHead.kicker === '第 04 册 · 我的行囊' && mMeHead.title.includes('我的行囊') && mMeHead.lead.length > 10 && mMeHead.sw <= mMeHead.cw + 1, JSON.stringify(mMeHead));
await mNoOverflow('移动端我的行囊');
await mShot('mobile-me.png');
// 移动端底部页签不被内容遮挡（固定定位贴在视口底部）
const tabBarPos = await mp.evaluate(() => { const t = document.querySelector('.tabbar'); const r = t.getBoundingClientRect(); const cs = getComputedStyle(t); return { position: cs.position, bottom: Math.round(r.bottom), vh: window.innerHeight, top: Math.round(r.top), h: Math.round(r.height) }; });
check('移动端底部页签固定在视口底部', tabBarPos.position === 'fixed' && Math.abs(tabBarPos.bottom - tabBarPos.vh) <= 2 && tabBarPos.h >= 44, JSON.stringify(tabBarPos));
check('移动端全流程无 console.error / pageerror / 请求失败', mErrors.length === 0, mErrors.join(' || '));
await mctx.close();

// ———————————————————————— 320px 窄屏（独立上下文） ————————————————————————
const xctx = await browser.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await xctx.addInitScript(freezeNowScript);
await xctx.addInitScript(geoMockScript);
await xctx.addInitScript(mapStubScript);
const xp = await xctx.newPage();
const xErrors = [];
xp.on('console', m => { if (m.type() === 'error') xErrors.push(`[console.error] ${m.text()}`); });
xp.on('pageerror', e => xErrors.push(`[pageerror] ${e.message}`));
await xp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await xp.waitForSelector('.ledger-row');
const xLedger = await xp.evaluate(() => {
  const doc = document.documentElement; const row = document.querySelector('.ledger-row[data-id="1"]');
  const th = row ? row.querySelector('th.lt-id.lt-name') : null;
  const months = row ? row.querySelector('td[data-label="适宜月份"]') : null; const dist = row ? row.querySelector('td[data-label="距离"]') : null; const thead = document.querySelector('.ledger-table thead');
  const paid = document.querySelector('.ledger-row[data-id="301"]');
  const paidCells = paid ? [...paid.querySelectorAll('th,td')].map(c => { const r = c.getBoundingClientRect(); return { tag: c.className || c.tagName, w: Math.round(r.width), h: Math.round(r.height), sw: c.scrollWidth, cw: c.clientWidth, text: c.textContent.trim() }; }) : [];
  const rowCS = row ? getComputedStyle(row) : null;
  return { sw: doc.scrollWidth, cw: doc.clientWidth, rowSW: row ? row.scrollWidth : 0, rowCW: row ? row.clientWidth : 0, rowDisplay: row ? rowCS.display : '', rowBorderLeft: rowCS ? parseFloat(rowCS.borderLeftWidth) : 0, rowRadius: rowCS ? parseFloat(rowCS.borderTopLeftRadius) : 99, rowH: row ? Math.round(row.getBoundingClientRect().height) : 0, thNo: th ? (th.querySelector('.lt-no')?.textContent.trim() || '') : '', thName: th ? (th.querySelector('.ledger-name-btn')?.textContent.trim() || '') : '', thTag: th ? (th.querySelector('.pay-tag')?.textContent.trim() || '') : '', monthsText: months ? months.textContent.trim() : '', monthsSW: months ? months.scrollWidth : 0, monthsCW: months ? months.clientWidth : 0, distText: dist ? dist.textContent.trim() : '', headHidden: !thead || getComputedStyle(thead).display === 'none', tdCount: row ? row.querySelectorAll('td[data-label]').length : 0, fieldCount: row ? row.querySelectorAll('th,td').length : 0, labels: row ? [...row.querySelectorAll('td[data-label]')].map(td => td.getAttribute('data-label')) : [], forbidden: row ? row.querySelectorAll('.lt-type, .lt-place, .lt-grade-cat, .lt-bookable, .lt-rule-note').length : -1, paidSW: paid ? paid.scrollWidth : 0, paidCW: paid ? paid.clientWidth : 0, paidH: paid ? Math.round(paid.getBoundingClientRect().height) : 0, paidCells };
});
check('320px 权益清单紧凑卡片无横向溢出，合并名称首列 + 5 个字段完整显示，高度≤200px，表头隐藏', xLedger.sw <= xLedger.cw + 1 && xLedger.rowSW <= xLedger.rowCW + 1 && xLedger.rowDisplay === 'grid' && xLedger.rowBorderLeft >= 1 && xLedger.rowRadius <= 2 && xLedger.rowH <= 200 && xLedger.thNo === '1' && xLedger.thName.includes('武当山') && xLedger.thTag === '补贴票' && xLedger.monthsSW <= xLedger.monthsCW + 1 && xLedger.monthsText.includes('4–5、9–10 月') && xLedger.distText === '未设家' && xLedger.headHidden && xLedger.tdCount === 5 && xLedger.fieldCount === 6 && JSON.stringify(xLedger.labels) === JSON.stringify(['权益 / 价格', '进度', '适宜月份', '距离', '详情']) && xLedger.forbidden === 0, JSON.stringify(xLedger));
check('320px 付费参考地点长标签卡片完整可见且不溢出，高度≤200px', xLedger.paidSW <= xLedger.paidCW + 1 && xLedger.paidCells.length === 6 && xLedger.paidCells.every(c => c.h > 0 && c.sw <= c.cw + 1) && xLedger.paidCells.some(c => c.text.includes('付费参考地点')) && xLedger.paidH <= 200, JSON.stringify({ paidSW: xLedger.paidSW, paidCW: xLedger.paidCW, paidH: xLedger.paidH, cells: xLedger.paidCells.map(c => ({ t: c.tag, h: c.h, sw: c.sw, cw: c.cw })) }));
const xBenefitFilterClosed = await xp.evaluate(() => { const btn = document.querySelector('#benefit-filter-toggle'); const panel = document.querySelector('#benefit-filter-panel'); const r = btn ? btn.getBoundingClientRect() : null; return { visible: !!btn && getComputedStyle(btn).display !== 'none' && r.width > 0 && r.height >= 44, expanded: btn?.getAttribute('aria-expanded'), text: btn?.innerText.trim() || '', panelH: panel ? Math.round(panel.getBoundingClientRect().height) : -1 }; });
check('320px 权益筛选按钮可见且默认收起', xBenefitFilterClosed.visible && xBenefitFilterClosed.expanded === 'false' && xBenefitFilterClosed.text === '筛选' && xBenefitFilterClosed.panelH === 0, JSON.stringify(xBenefitFilterClosed));
await xp.locator('#benefit-filter-toggle').click(); await xp.waitForTimeout(140);
const xBenefitFilterOpen = await xp.evaluate(() => { const doc = document.documentElement; const panel = document.querySelector('#benefit-filter-panel'); const selects = [...document.querySelectorAll('#benefit-filter-panel select')].filter(s => { const r = s.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth; }); return { expanded: document.querySelector('#benefit-filter-toggle')?.getAttribute('aria-expanded'), panelH: Math.round(panel.getBoundingClientRect().height), selects: selects.length, cols: getComputedStyle(panel).gridTemplateColumns.split(' ').length, sw: doc.scrollWidth, cw: doc.clientWidth }; });
check('320px 展开权益筛选：6 个下拉两列完整可见且不溢出', xBenefitFilterOpen.expanded === 'true' && xBenefitFilterOpen.panelH > 0 && xBenefitFilterOpen.selects === 6 && xBenefitFilterOpen.cols === 2 && xBenefitFilterOpen.sw <= xBenefitFilterOpen.cw + 1, JSON.stringify(xBenefitFilterOpen));
await xp.locator('#benefit-filter-toggle').click(); await xp.waitForTimeout(120);
const xSearch = await xp.evaluate(() => {
  const s = document.querySelector('#benefit-search'); const svg = document.querySelector('.search-box > svg'); const kbd = document.querySelector('.search-box kbd');
  const cs = getComputedStyle(s); const sr = s.getBoundingClientRect(); const vr = svg.getBoundingClientRect(); const kr = kbd.getBoundingClientRect();
  const pl = parseFloat(cs.paddingLeft); const pr = parseFloat(cs.paddingRight);
  return { pl: pl, pr: pr, svgRight: Math.round(vr.right), textLeft: Math.round(sr.left + pl), kbdLeft: Math.round(kr.left), textRight: Math.round(sr.right - pr) };
});
check('320px 权益搜索框：放大镜与 / 提示不压文字', xSearch.pl >= 44 && xSearch.pr >= 56 && xSearch.svgRight <= xSearch.textLeft - 8 && xSearch.kbdLeft >= xSearch.textRight + 8, JSON.stringify(xSearch));
await xp.locator('[data-action="benefit-view"][data-view="matrix"]').click(); await xp.waitForTimeout(150);
const xMx = await xp.evaluate(() => { const wrap = document.querySelector('.ledger-matrix-wrap'); const th = document.querySelector('.ledger-matrix tbody th'); const r = wrap ? wrap.getBoundingClientRect() : null; const headerTh = document.querySelector('.ledger-matrix thead th.mx-col'); return { table: !!document.querySelector('.ledger-matrix'), heads: document.querySelectorAll('.ledger-matrix thead th').length, rows: document.querySelectorAll('.ledger-matrix tbody tr').length, chips: document.querySelectorAll('.ledger-matrix .mx-chip').length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, wrapRight: r ? Math.round(r.right) : 0, sticky: th ? getComputedStyle(th).position : '', wrapMaxHeight: wrap ? getComputedStyle(wrap).maxHeight : '', headerPos: headerTh ? getComputedStyle(headerTh).position : '', wideToggle: document.querySelectorAll('.matrix-wide-toggle').length, wideBar: document.querySelectorAll('.matrix-wide-bar').length }; });
check('320px 二维表未设家单列、12 个月份行 1694 个 chip、无页面横向溢出且月份列固定、无宽列控制条', xMx.table && xMx.heads === 2 && xMx.rows === 12 && xMx.chips === 1694 && xMx.sw <= xMx.cw + 1 && xMx.wrapRight <= 320 && xMx.sticky === 'sticky' && xMx.wrapMaxHeight === 'none' && xMx.headerPos === 'static' && xMx.wideToggle === 0 && xMx.wideBar === 0, JSON.stringify(xMx));
await xp.evaluate(() => { RoamApp.state.home = { lng: 108.94, lat: 34.26 }; RoamApp.refresh(); }); await xp.waitForTimeout(150);
const xMxWideDefault = await xp.evaluate(matrixWideProbe);
const xMxWideToggle = xp.locator('.matrix-wide-toggle');
if (await xMxWideToggle.count()) await xMxWideToggle.click();
await xp.waitForTimeout(160);
const xMxWideShown = await xp.evaluate(matrixWideProbe);
if (await xMxWideToggle.count()) await xMxWideToggle.click();
await xp.waitForTimeout(160);
const xMxWideRehidden = await xp.evaluate(matrixWideProbe);
const xMxHome = await xp.evaluate(() => {
  const wrap = document.querySelector('.ledger-matrix-wrap'); const seasonTh = document.querySelector('.ledger-matrix tbody th'); const corner = document.querySelector('.ledger-matrix thead .mx-corner'); const headerTh = document.querySelector('.ledger-matrix thead th.mx-col'); const wrapCS = getComputedStyle(wrap);
  const seasonLeftBefore = seasonTh.getBoundingClientRect().left; const cornerLeftBefore = corner ? corner.getBoundingClientRect().left : 0;
  wrap.scrollLeft = 120;
  const hScrollLeft = wrap.scrollLeft; const seasonLeftAfter = seasonTh.getBoundingClientRect().left; const cornerLeftAfter = corner ? corner.getBoundingClientRect().left : 0;
  wrap.scrollLeft = 0;
  return { heads: document.querySelectorAll('.ledger-matrix thead th').length, rows: document.querySelectorAll('.ledger-matrix tbody tr').length, chips: document.querySelectorAll('.ledger-matrix .mx-chip').length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, wrapSW: wrap.scrollWidth, wrapCW: wrap.clientWidth, wrapSH: wrap.scrollHeight, wrapCH: wrap.clientHeight, wrapRight: Math.round(wrap.getBoundingClientRect().right), wrapMaxHeight: wrapCS.maxHeight, overflowX: wrapCS.overflowX, sticky: getComputedStyle(seasonTh).position, seasonLeft: getComputedStyle(seasonTh).left, seasonBg: getComputedStyle(seasonTh).backgroundColor, cornerSticky: corner ? getComputedStyle(corner).position : '', cornerLeft: corner ? getComputedStyle(corner).left : '', headerPos: headerTh ? getComputedStyle(headerTh).position : '', hScrollLeft, seasonLeftBefore, seasonLeftAfter, cornerLeftBefore, cornerLeftAfter, hScrollRestored: wrap.scrollLeft === 0 };
});
check('320px 设家后二维表默认隐藏 50 km 以上三档、4 窄列可见且切换按钮不溢出，展开后可横向滚动、页面不溢出，再点恢复隐藏；12 行在自身容器内横向滚动且不撑破页面', xMxHome.heads === 8 && xMxHome.rows === 12 && xMxHome.chips === 1694 && xMxHome.sw <= xMxHome.cw + 1 && xMxHome.wrapSW > xMxHome.wrapCW && xMxHome.wrapRight <= 320 && xMxHome.wrapMaxHeight === 'none' && xMxHome.wrapSH <= xMxHome.wrapCH + 1 && (xMxHome.overflowX === 'auto' || xMxHome.overflowX === 'scroll') && xMxHome.sticky === 'sticky' && xMxHome.seasonLeft === '0px' && xMxHome.seasonBg !== 'rgba(0, 0, 0, 0)' && xMxHome.cornerSticky === 'sticky' && xMxHome.cornerLeft === '0px' && xMxHome.headerPos === 'static' && xMxHome.hScrollLeft > 0 && Math.abs(xMxHome.seasonLeftAfter - xMxHome.seasonLeftBefore) <= 1 && Math.abs(xMxHome.cornerLeftAfter - xMxHome.cornerLeftBefore) <= 1 && xMxHome.hScrollRestored && mxWideMobileHiddenOk(xMxWideDefault) && xMxWideDefault.announcer === '筛出 213 项' && mxWideMobileShownOk(xMxWideShown) && xMxWideShown.announcer === '已显示 50 km 以上距离列，筛出 213 项' && mxWideMobileHiddenOk(xMxWideRehidden) && xMxWideRehidden.announcer === '已隐藏 50 km 以上距离列，筛出 213 项', JSON.stringify({ xMxHome, wideDefault: { cls: xMxWideDefault.tableClass, vis: xMxWideDefault.visibleHeaders, hid: xMxWideDefault.hiddenHeaders, toggle: xMxWideDefault.toggleText, pressed: xMxWideDefault.togglePressed, h: xMxWideDefault.toggleH, l: xMxWideDefault.toggleLeft, r: xMxWideDefault.toggleRight, barSW: xMxWideDefault.barSW, barCW: xMxWideDefault.barCW, sw: xMxWideDefault.sw, cw: xMxWideDefault.cw, hScroll: xMxWideDefault.hScroll }, wideShown: { cls: xMxWideShown.tableClass, vis: xMxWideShown.visibleHeaders, toggle: xMxWideShown.toggleText, pressed: xMxWideShown.togglePressed, h: xMxWideShown.toggleH, barSW: xMxWideShown.barSW, barCW: xMxWideShown.barCW, sw: xMxWideShown.sw, cw: xMxWideShown.cw, hScroll: xMxWideShown.hScroll }, wideRehidden: { cls: xMxWideRehidden.tableClass, vis: xMxWideRehidden.visibleHeaders, toggle: xMxWideRehidden.toggleText, pressed: xMxWideRehidden.togglePressed } }));
await xp.evaluate(() => { RoamApp.state.home = null; RoamApp.refresh(); }); await xp.waitForTimeout(150);
await xp.locator('[data-action="benefit-view"][data-view="list"]').click(); await xp.waitForTimeout(150);
check('320px 切回明细视图恢复 213 张卡片', (await xp.locator('.ledger-row').count()) === 213 && (await xp.locator('.ledger-matrix').count()) === 0);
await xp.evaluate(() => RoamApp.openAttraction(1));
await xp.waitForSelector('#sheet[open] #log-visit-form');
await xp.waitForTimeout(150);
const xDetail = await xp.evaluate(() => {
  const d = document.querySelector('#sheet'); const body = d.querySelector('.sheet-body'); const rule = d.querySelector('.detail-rule');
  const r = d.getBoundingClientRect(); const rr = rule.getBoundingClientRect();
  return { dlgW: Math.round(r.width), dlgLeft: Math.round(r.left), dlgRight: Math.round(r.right), sw: body.scrollWidth, cw: body.clientWidth, ruleSW: rule.scrollWidth, ruleCW: rule.clientWidth, ruleText: rule.textContent, ruleLeft: Math.round(rr.left), ruleRight: Math.round(rr.right), vw: innerWidth };
});
check('320px 补贴票详情无横向溢出且展示规则', xDetail.dlgW <= 320 && xDetail.dlgLeft >= 0 && xDetail.dlgRight <= 320 && xDetail.sw <= xDetail.cw + 1 && xDetail.ruleSW <= xDetail.ruleCW + 1 && xDetail.ruleLeft >= 0 && xDetail.ruleRight <= 320 && xDetail.ruleText.includes('使用规则') && xDetail.ruleText.includes('法定节假日不可用'), JSON.stringify(xDetail));
const xLayout = await xp.evaluate(() => {
  const body = document.querySelector('#sheet .sheet-body');
  const pick = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), sw: el.scrollWidth, cw: el.clientWidth, text: el.innerText.replace(/\s+/g, ' ').trim() }; };
  const facts = [...document.querySelectorAll('.detail-facts .detail-fact')];
  const hoursEl = document.querySelector('.detail-facts .detail-fact--hours');
  const mapBtnEl = document.querySelector('.detail-intro .detail-map-btn');
  const all = (window.CARD_DATA.attractions || []).concat(window.CARD_DATA.freeSpots || [], window.CARD_DATA.paidSpots || []);
  const a1 = all.filter(x => x.id === 1)[0] || null;
  const expected1 = a1 ? (!a1.openTime || !a1.closeTime ? ((typeof a1.amapHours === 'string' && a1.amapHours.trim()) ? a1.amapHours : '以官方公告为准') : (a1.openTime === '00:00' && a1.closeTime === '24:00' ? '全天开放' : a1.openTime + '–' + a1.closeTime)) : '';
  return {
    citation: pick(document.querySelector('.detail-citation')),
    rule: pick(document.querySelector('.detail-rule')),
    banner: pick(document.querySelector('.detail-banner')),
    bannerCells: [...document.querySelectorAll('.detail-banner .detail-banner-cell')].map(c => Object.assign(pick(c), { sw: c.scrollWidth, cw: c.clientWidth })),
    facts: facts.map(f => Object.assign(pick(f), { sw: f.scrollWidth, cw: f.clientWidth })),
    hours: hoursEl ? Object.assign(pick(hoursEl), { cls: hoursEl.className, hasClock: !!hoursEl.querySelector('svg use[href="#i-clock"]'), hasNullWord: /null|undefined/i.test(hoursEl.textContent || ''), expected: expected1 }) : null,
    mapBtn: mapBtnEl ? Object.assign(pick(mapBtnEl), { action: mapBtnEl.getAttribute('data-action'), icon: !!mapBtnEl.querySelector('svg use'), visible: getComputedStyle(mapBtnEl).display !== 'none' }) : null,
    fullinfo: !!document.querySelector('.detail-fullinfo'),
    infoGrid: !!document.querySelector('.detail-info-grid'),
    sw: body ? body.scrollWidth : 0,
    cw: body ? body.clientWidth : 0,
    docSW: document.documentElement.scrollWidth,
    docCW: document.documentElement.clientWidth
  };
});
const fits320 = (el) => !!el && el.left >= 0 && el.right <= 320 && el.sw <= el.cw + 1;
check('320px 详情题注/引文/概况/票根完整可读且无横向溢出，不再有完整资料表',
  !xLayout.fullinfo && !xLayout.infoGrid && xLayout.docSW <= xLayout.docCW + 1 && xLayout.sw <= xLayout.cw + 1 &&
  fits320(xLayout.citation) && xLayout.citation.text.includes('第 001 号') && xLayout.citation.text.includes('简称 武当山') && xLayout.citation.text.includes('又称') &&
  fits320(xLayout.rule) && xLayout.rule.text.includes('使用规则') && xLayout.rule.text.includes('法定节假日不可用') &&
  fits320(xLayout.banner) && xLayout.bannerCells.length === 3 && xLayout.bannerCells.every(fits320) &&
  xLayout.facts.length === 5 && xLayout.facts.every(fits320) &&
  Math.abs(xLayout.facts[4].w - (xLayout.facts[0].w + xLayout.facts[1].w)) <= 3 && xLayout.facts[4].top > xLayout.facts[2].top,
  JSON.stringify(xLayout));
check('320px 详情第 2 项开放时间概况与「在地图上看」按钮完整、不溢出，按钮高度 ≥44px',
  !!xLayout.hours && xLayout.hours.cls.includes('detail-fact--hours') && xLayout.hours.hasClock && fits320(xLayout.hours) && xLayout.hours.text.includes('开放时间') && xLayout.hours.text.includes(xLayout.hours.expected) && !xLayout.hours.hasNullWord &&
  !!xLayout.mapBtn && xLayout.mapBtn.visible && xLayout.mapBtn.action === 'show-on-map' && xLayout.mapBtn.icon && xLayout.mapBtn.text === '在地图上看' && xLayout.mapBtn.h >= 44 && fits320(xLayout.mapBtn),
  JSON.stringify({ hours: xLayout.hours, mapBtn: xLayout.mapBtn }));
await xp.keyboard.press('Escape');
await xp.waitForSelector('#sheet', { state: 'hidden' });
await xp.evaluate(() => { location.hash = '#/map'; });
await xp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 && window.__geoMock.calls === 1 && !RoamApp.mapView.locating && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
await xp.waitForTimeout(200);
const xChrome = await xp.evaluate(() => {
  const tb = document.querySelector('.map-toolbar'); const tr = tb.getBoundingClientRect();
  const wrap = document.querySelector('#map-legend-wrap');
  const lg = document.querySelector('#map-legend'); const lr = lg.getBoundingClientRect();
  const btn = document.querySelector('[data-action="map-legend-toggle"]'); const br = btn ? btn.getBoundingClientRect() : null;
  const fbtn = document.querySelector('[data-action="map-filter-toggle"]'); const fbr = fbtn ? fbtn.getBoundingClientRect() : null;
  const fpanel = document.querySelector('#map-filter-panel');
  const flabel = fbtn ? fbtn.querySelector('.map-filter-toggle-label') : null;
  const stage = document.querySelector('#map-stage').getBoundingClientRect();
  const pageEl = document.querySelector('.map-page').getBoundingClientRect();
  const sheet = document.querySelector('.map-sheet');
  const dock = document.querySelector('#map-dock').getBoundingClientRect();
  const city = document.querySelector('#map-city').getBoundingClientRect();
  const search = document.querySelector('#map-search');
  const sr = search.getBoundingClientRect();
  const doc = document.documentElement;
  return { sw: doc.scrollWidth, cw: doc.clientWidth, toolH: Math.round(tr.height), toolW: Math.round(tr.width), toolTop: Math.round(tr.top), toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolSW: tb.scrollWidth, toolCW: tb.clientWidth, toolBottom: Math.round(tr.bottom), sheetWraps: !!sheet && sheet.contains(tb) && sheet.contains(document.querySelector('#map-stage')), paperGaps: { left: Math.round(stage.left - pageEl.left), right: Math.round(pageEl.right - stage.right), top: Math.round(stage.top - pageEl.top), bottom: Math.round(pageEl.bottom - stage.bottom) }, wrapVisible: !!wrap && !wrap.hidden, legendOpen: !!wrap && wrap.classList.contains('is-open'), legendH: Math.round(lr.height), btnVisible: !!btn && !!br && getComputedStyle(btn).display !== 'none' && br.width > 0 && br.height > 0, btnLeft: br ? Math.round(br.left) : null, btnRight: br ? Math.round(br.right) : null, btnH: br ? Math.round(br.height) : null, btnW: br ? Math.round(br.width) : null, expanded: btn ? btn.getAttribute('aria-expanded') : null, btnText: btn ? btn.innerText.trim() : '', btnLabel: btn ? btn.getAttribute('aria-label') : '', btnTitle: btn ? btn.title : '', btnIcon: btn ? btn.querySelectorAll('svg').length : 0, btnSpans: btn ? btn.querySelectorAll('span').length : 0, filterBtnVisible: !!fbtn && !!fbr && getComputedStyle(fbtn).display !== 'none' && fbr.width > 0 && fbr.height >= 28, filterBtnH: fbr ? Math.round(fbr.height) : 0, filterBtnLeft: fbr ? Math.round(fbr.left) : 0, filterBtnRight: fbr ? Math.round(fbr.right) : 0, filterExpanded: fbtn ? fbtn.getAttribute('aria-expanded') : null, filterText: flabel ? flabel.textContent.trim() : '', filterPanelHidden: !!fpanel && fpanel.hidden, filterPanelH: Math.round(fpanel ? fpanel.getBoundingClientRect().height : -1), cityHidden: city.width === 0, search: { left: Math.round(sr.left), right: Math.round(sr.right), top: Math.round(sr.top), bottom: Math.round(sr.bottom), w: Math.round(sr.width), h: Math.round(sr.height) }, searchHidden: sr.width === 0, placeholder: search ? search.getAttribute('placeholder') : '', aria: search ? search.getAttribute('aria-label') : '', primaryHidden: !document.querySelector('.map-primary-filters') || getComputedStyle(document.querySelector('.map-primary-filters')).display === 'none', dockRight: Math.round(dock.right), dockBottom: Math.round(dock.bottom), stageRight: Math.round(stage.right), stageBottom: Math.round(stage.bottom), noAttr: !document.querySelector('.map-attribution'), noPickbar: !document.querySelector('#map-pickbar') };
});
check('320px 地图工具条折叠两行不超过 100px 不横向溢出，图例为默认收起纯图标按钮（≥36px），城市隐藏且搜索常驻全宽 30px', xChrome.sw <= xChrome.cw + 1 && xChrome.toolH <= 100 && xChrome.toolTop >= 0 && xChrome.toolLeft >= 0 && xChrome.toolRight <= 320 && xChrome.toolSW <= xChrome.toolCW + 1 && xChrome.wrapVisible && !xChrome.legendOpen && xChrome.legendH === 0 && xChrome.btnVisible && xChrome.btnH >= 36 && xChrome.btnW >= 36 && xChrome.btnLeft >= 0 && xChrome.btnRight <= 320 && xChrome.expanded === 'false' && xChrome.btnText === '' && xChrome.btnLabel === '图例' && xChrome.btnTitle === '图例' && xChrome.btnIcon === 1 && xChrome.btnSpans === 0 && xChrome.filterBtnH === 30 && xChrome.filterBtnLeft >= xChrome.toolLeft && xChrome.filterBtnRight <= xChrome.toolRight && xChrome.cityHidden && !xChrome.searchHidden && !xChrome.primaryHidden && xChrome.search.h === 30 && xChrome.search.w >= xChrome.toolW - 24 && xChrome.search.left >= xChrome.toolLeft && xChrome.search.right <= xChrome.toolRight && xChrome.search.top >= xChrome.toolTop && xChrome.search.bottom <= xChrome.toolBottom && xChrome.toolBottom <= xChrome.stageBottom && xChrome.placeholder === '搜地点 / 城市 / 标签' && xChrome.aria === '搜索地点' && xChrome.dockRight >= xChrome.stageRight - 20 && xChrome.dockBottom >= xChrome.stageBottom - 24 && xChrome.noAttr && xChrome.noPickbar, JSON.stringify(xChrome));
check('320px 地图纸边四边留白 6–9px 且 .map-sheet 包裹题签与舞台', xChrome.sheetWraps && ['left', 'right', 'top', 'bottom'].every((k) => xChrome.paperGaps[k] >= 6 && xChrome.paperGaps[k] <= 9), JSON.stringify({ wraps: xChrome.sheetWraps, gaps: xChrome.paperGaps }));
check('320px 筛选按钮默认折叠、面板隐藏', xChrome.filterBtnVisible && xChrome.filterExpanded === 'false' && xChrome.filterText === '筛选' && xChrome.filterPanelHidden && xChrome.filterPanelH === 0, JSON.stringify({ visible: xChrome.filterBtnVisible, expanded: xChrome.filterExpanded, text: xChrome.filterText, hidden: xChrome.filterPanelHidden, h: xChrome.filterPanelH }));
const xVertical = await xp.evaluate(() => {
  const rect = (sel) => { const el = document.querySelector(sel); const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), text: el.innerText.trim(), label: el.getAttribute('aria-label'), title: el.title, icon: el.querySelectorAll('svg').length, spans: el.querySelectorAll('span').length }; };
  const t = rect('[data-action="map-legend-toggle"]'), h = rect('[data-action="map-home-menu"]'), l = rect('[data-action="map-locate"]');
  const stage = document.querySelector('#map-stage').getBoundingClientRect(); const doc = document.documentElement;
  return { t: t, h: h, l: l, stageBottom: Math.round(stage.bottom), sw: doc.scrollWidth, cw: doc.clientWidth };
});
check('320px 右下角三按钮为纯图标（无文字/无 span/各 1 SVG/aria-label 完整/尺寸≥36），垂直排列、右对齐且不溢出', xVertical.t.top < xVertical.h.top && xVertical.h.top < xVertical.l.top && Math.abs(xVertical.t.right - xVertical.h.right) <= 4 && Math.abs(xVertical.h.right - xVertical.l.right) <= 4 && xVertical.l.bottom <= xVertical.stageBottom && xVertical.t.left >= 0 && xVertical.l.right <= 320 && xVertical.sw <= xVertical.cw + 1 && [xVertical.t, xVertical.h, xVertical.l].every(b => b.text === '' && b.spans === 0 && b.icon === 1 && b.w >= 36 && b.h >= 36) && xVertical.t.label === '图例' && xVertical.t.title === '图例' && xVertical.h.label === '设置家' && xVertical.h.title === '设置家' && xVertical.l.label === '我的位置' && xVertical.l.title === '我的位置', JSON.stringify(xVertical));
await xp.locator('[data-action="map-legend-toggle"]').click(); await xp.waitForTimeout(160);
const xLegend = await xp.evaluate(() => {
  const lg = document.querySelector('#map-legend'); const lr = lg.getBoundingClientRect();
  const btn = document.querySelector('[data-action="map-legend-toggle"]'); const br = btn.getBoundingClientRect();
  const tb = document.querySelector('.map-toolbar'); const tr = tb.getBoundingClientRect();
  const stage = document.querySelector('#map-stage').getBoundingClientRect();
  const doc = document.documentElement;
  return { open: document.querySelector('#map-legend-wrap').classList.contains('is-open'), expanded: btn.getAttribute('aria-expanded'), text: btn.innerText.trim(), label: btn.getAttribute('aria-label'), title: btn.title, icon: btn.querySelectorAll('svg').length, spans: btn.querySelectorAll('span').length, sw: doc.scrollWidth, cw: doc.clientWidth, legendLeft: Math.round(lr.left), legendRight: Math.round(lr.right), legendTop: Math.round(lr.top), legendBottom: Math.round(lr.bottom), legendSW: lg.scrollWidth, legendCW: lg.clientWidth, rows: lg.querySelectorAll('.map-legend-row').length, legendText: lg.innerText, typeClasses: [...lg.querySelectorAll('.map-legend-pin')].map(t => t.className), toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolBottom: Math.round(tr.bottom), toolSW: tb.scrollWidth, toolCW: tb.clientWidth, stageBottom: Math.round(stage.bottom), btnTop: Math.round(br.top), btnBottom: Math.round(br.bottom), btnLeft: Math.round(br.left), btnRight: Math.round(br.right), btnSW: btn.scrollWidth, btnCW: btn.clientWidth };
});
check('320px 图例在右下角按钮上方展开，图标按钮 aria-label 变收起图例，6 行完整不溢出不遮工具条', xLegend.open && xLegend.expanded === 'true' && xLegend.text === '' && xLegend.label === '收起图例' && xLegend.title === '收起图例' && xLegend.icon === 1 && xLegend.spans === 0 && xLegend.sw <= xLegend.cw + 1 && xLegend.rows === 6 && ['城市', '大小', '状态', '本月', '颜色', '距家'].every(t => xLegend.legendText.includes(t)) && ['年卡权益', '补贴票', '免费开放地点', '付费参考地点', '未打卡', '已打卡', '已用尽（变淡）', '底图线条 = 城市边界（选城市时加深）'].every(t => xLegend.legendText.includes(t)) && xLegend.legendText.includes('单圈金环 = 本月推荐') && !xLegend.legendText.includes('本月角标') && !xLegend.legendText.includes('双环') && !xLegend.legendText.includes('「本」角标') && !xLegend.legendText.includes('免费开放景点') && !xLegend.legendText.includes('付费景点') && xLegend.typeClasses.length === 4 && xLegend.typeClasses.every(c => c.indexOf('map-pin--') !== -1) && xLegend.legendLeft >= 0 && xLegend.legendRight <= 320 && xLegend.legendRight >= 320 - 24 && xLegend.legendSW <= xLegend.legendCW + 1 && xLegend.legendTop >= xLegend.toolBottom && xLegend.legendBottom >= xLegend.btnTop - 12 && xLegend.legendBottom <= xLegend.btnTop + 1 && xLegend.btnBottom <= xLegend.stageBottom && xLegend.btnLeft >= 0 && xLegend.btnRight <= 320 && xLegend.btnSW <= xLegend.btnCW + 1 && xLegend.toolSW <= xLegend.toolCW + 1, JSON.stringify(xLegend));
await xp.locator('[data-action="map-legend-toggle"]').click(); await xp.waitForTimeout(140);
const xLegendClosed = await xp.evaluate(() => { const lg = document.querySelector('#map-legend'); const wrap = document.querySelector('#map-legend-wrap'); const btn = document.querySelector('[data-action="map-legend-toggle"]'); return { open: wrap.classList.contains('is-open'), expanded: btn.getAttribute('aria-expanded'), label: btn.getAttribute('aria-label'), title: btn.title, text: btn.innerText.trim(), h: Math.round(lg.getBoundingClientRect().height), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
check('320px 图例再次点按恢复折叠且 aria-label/title 回到图例', !xLegendClosed.open && xLegendClosed.expanded === 'false' && xLegendClosed.label === '图例' && xLegendClosed.title === '图例' && xLegendClosed.text === '' && xLegendClosed.h === 0 && xLegendClosed.sw <= xLegendClosed.cw + 1, JSON.stringify(xLegendClosed));
await xp.locator('[data-action="map-filter-toggle"]').click(); await xp.waitForTimeout(160);
const xFilterOpen = await xp.evaluate(() => {
  const panel = document.querySelector('#map-filter-panel');
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const tb = document.querySelector('.map-toolbar'); const tr = tb.getBoundingClientRect();
  const doc = document.documentElement;
  const pr = panel.getBoundingClientRect();
  const br = btn.getBoundingClientRect();
  const ids = ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable', 'map-filter-month'];
  const vr = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), w: Math.round(r.width) }; };
  const primaryEl = document.querySelector('.map-primary-filters');
  const stage = document.querySelector('#map-stage').getBoundingClientRect();
  return {
    expanded: btn.getAttribute('aria-expanded'), text: btn.querySelector('.map-filter-toggle-label').textContent.trim(), hidden: panel.hidden, btnH: Math.round(br.height),
    panelH: Math.round(pr.height), panelTop: Math.round(pr.top), panelLeft: Math.round(pr.left), panelRight: Math.round(pr.right), panelSW: panel.scrollWidth, panelCW: panel.clientWidth,
    cols: getComputedStyle(panel).gridTemplateColumns.split(' ').filter(Boolean).length,
    primaryExists: !!primaryEl && primaryEl.contains(document.getElementById('map-city')) && primaryEl.contains(document.getElementById('map-search')),
    city: vr('map-city'), search: vr('map-search'),
    selects: ids.map((id) => { const el = document.getElementById(id); const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), h: Math.round(r.height) }; }),
    toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolTop: Math.round(tr.top), toolSW: tb.scrollWidth, toolCW: tb.clientWidth, toolBottom: Math.round(tr.bottom),
    stageTop: Math.round(stage.top), stageBottom: Math.round(stage.bottom), sw: doc.scrollWidth, cw: doc.clientWidth
  };
});
check('320px 展开筛选面板：搜索保持第二行可见，城市与 2 列 6 个下拉（3 行）在其下方完整可见且不溢出', xFilterOpen.expanded === 'true' && xFilterOpen.text === '收起筛选' && !xFilterOpen.hidden && xFilterOpen.btnH === 30 && xFilterOpen.panelH > 0 && xFilterOpen.cols === 2 && xFilterOpen.selects.length === 6 && new Set(xFilterOpen.selects.map((s) => s.top)).size === 3 && new Set(xFilterOpen.selects.map((s) => s.left)).size === 2 && xFilterOpen.primaryExists && xFilterOpen.city.w > 0 && xFilterOpen.city.h >= 28 && xFilterOpen.city.left >= 0 && xFilterOpen.city.right <= 320 && xFilterOpen.city.top >= xFilterOpen.search.bottom && xFilterOpen.city.bottom <= xFilterOpen.panelTop + 1 && xFilterOpen.search.w > 0 && xFilterOpen.search.h >= 28 && xFilterOpen.search.left >= 0 && xFilterOpen.search.right <= 320 && xFilterOpen.search.top >= xFilterOpen.toolTop && xFilterOpen.panelLeft >= 0 && xFilterOpen.panelRight <= 320 && xFilterOpen.panelSW <= xFilterOpen.panelCW + 1 && xFilterOpen.selects.every((s) => s.h >= 28 && s.left >= 0 && s.right <= 320 && s.left >= xFilterOpen.panelLeft - 1 && s.right <= xFilterOpen.panelRight + 1) && xFilterOpen.toolLeft >= 0 && xFilterOpen.toolRight <= 320 && xFilterOpen.toolTop >= xFilterOpen.stageTop && xFilterOpen.toolSW <= xFilterOpen.toolCW + 1 && xFilterOpen.toolBottom <= xFilterOpen.stageBottom && xFilterOpen.sw <= xFilterOpen.cw + 1, JSON.stringify(xFilterOpen));
await xp.locator('[data-action="map-filter-toggle"]').click(); await xp.waitForTimeout(140);
const xFilterClosed = await xp.evaluate(() => { const panel = document.querySelector('#map-filter-panel'); const btn = document.querySelector('[data-action="map-filter-toggle"]'); const tb = document.querySelector('.map-toolbar'); const tr = tb.getBoundingClientRect(); const sr = document.querySelector('#map-search').getBoundingClientRect(); return { hidden: panel.hidden, h: Math.round(panel.getBoundingClientRect().height), expanded: btn.getAttribute('aria-expanded'), text: btn.querySelector('.map-filter-toggle-label').textContent.trim(), btnH: Math.round(btn.getBoundingClientRect().height), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, toolH: Math.round(tr.height), toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolBottom: Math.round(tr.bottom), stageBottom: Math.round(document.querySelector('#map-stage').getBoundingClientRect().bottom), cityHidden: document.querySelector('#map-city').getBoundingClientRect().width === 0, search: { left: Math.round(sr.left), right: Math.round(sr.right), top: Math.round(sr.top), w: Math.round(sr.width), h: Math.round(sr.height) }, primaryHidden: !document.querySelector('.map-primary-filters') || getComputedStyle(document.querySelector('.map-primary-filters')).display === 'none' }; });
check('320px 筛选面板再次点按收起：城市/面板隐藏，搜索仍常驻第二行且工具条保持紧凑', xFilterClosed.hidden && xFilterClosed.h === 0 && xFilterClosed.expanded === 'false' && xFilterClosed.text === '筛选' && xFilterClosed.btnH === 30 && xFilterClosed.toolH <= 100 && xFilterClosed.cityHidden && !xFilterClosed.primaryHidden && xFilterClosed.search.w > 0 && xFilterClosed.search.h === 30 && xFilterClosed.search.left >= xFilterClosed.toolLeft && xFilterClosed.search.right <= xFilterClosed.toolRight && xFilterClosed.search.top >= 0 && xFilterClosed.toolBottom <= xFilterClosed.stageBottom && xFilterClosed.sw <= xFilterClosed.cw + 1, JSON.stringify(xFilterClosed));
await xp.locator('[data-action="map-home-menu"]').click(); await xp.waitForTimeout(100);
await xp.locator('#map-home-menu [data-action="map-home-pick"]').click(); await xp.waitForTimeout(120);
const xPick = await xp.evaluate(() => { const menu = document.querySelector('#map-home-menu'); const r = menu.getBoundingClientRect(); const tb = document.querySelector('.map-toolbar'); const tr = tb.getBoundingClientRect(); const doc = document.documentElement; return { visible: !menu.hidden, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), sw: menu.scrollWidth, cw: menu.clientWidth, docSW: doc.scrollWidth, docCW: doc.clientWidth, toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolSW: tb.scrollWidth, toolCW: tb.clientWidth, toolH: Math.round(tr.height), text: menu.innerText, noPickbar: !document.querySelector('#map-pickbar') }; });
check('320px 家菜单进入点选完整可见、不横向溢出且不撑高工具条', xPick.visible && xPick.left >= 0 && xPick.right <= 320 && xPick.top >= 0 && xPick.bottom <= 640 && xPick.sw <= xPick.cw + 1 && xPick.docSW <= xPick.docCW + 1 && xPick.toolLeft >= 0 && xPick.toolRight <= 320 && xPick.toolSW <= xPick.toolCW + 1 && xPick.toolH <= 100 && xPick.text.includes('取消点选') && xPick.text.includes('点击地图空白处设置家的位置') && xPick.noPickbar, JSON.stringify(xPick));
await xp.keyboard.press('Escape'); await xp.waitForTimeout(120);
await xp.locator('[data-action="map-filter-toggle"]').click(); await xp.waitForTimeout(140);
await xp.fill('#map-search', '武当山'); await xp.waitForTimeout(140);
await xp.locator('#map-search').press('Enter'); await xp.waitForTimeout(160);
const xMap = await xp.evaluate(() => {
  const doc = document.documentElement; const card = document.querySelector('#map-card'); const rule = card.querySelector('.map-card-rule'); const c = card.getBoundingClientRect(); const rr = rule.getBoundingClientRect(); const d = document.querySelector('#map-dock').getBoundingClientRect(); const close = card.querySelector('.map-card-close').getBoundingClientRect(); const hours = card.querySelector('.map-card-hours'); const hr = hours ? hours.getBoundingClientRect() : null;
  const sid = RoamApp.mapView.selectedId; const all = (window.CARD_DATA.attractions || []).concat(window.CARD_DATA.freeSpots || [], window.CARD_DATA.paidSpots || []); const item = all.filter(x => x.id === sid)[0] || null; const expected = !item || !item.openTime || !item.closeTime ? ((item && typeof item.amapHours === 'string' && item.amapHours.trim()) ? item.amapHours : '以官方公告为准') : (item.openTime === '00:00' && item.closeTime === '24:00' ? '全天开放' : item.openTime + '–' + item.closeTime);
  return { visible: !card.hidden, sw: doc.scrollWidth, cw: doc.clientWidth, cardLeft: Math.round(c.left), cardRight: Math.round(c.right), cardBottom: Math.round(c.bottom), dockTop: Math.round(d.top), cardSW: card.scrollWidth, cardCW: card.clientWidth, closeW: Math.round(close.width), closeH: Math.round(close.height), ruleLeft: Math.round(rr.left), ruleRight: Math.round(rr.right), ruleSW: rule.scrollWidth, ruleCW: rule.clientWidth, ruleText: rule.textContent, hoursCount: card.querySelectorAll('.map-card-hours').length, hoursText: hours ? hours.innerText : '', expected: expected, hoursLeft: hr ? Math.round(hr.left) : null, hoursRight: hr ? Math.round(hr.right) : null, hoursSW: hours ? hours.scrollWidth : null, hoursCW: hours ? hours.clientWidth : null };
});
check('320px 地图补贴票预览卡无横向溢出、位于 dock 之上、关闭按钮 ≥44px，展示动态开放时间且不渲染 null，并展示规则', xMap.visible && xMap.sw <= xMap.cw + 1 && xMap.cardLeft >= 0 && xMap.cardRight <= 320 && xMap.cardBottom <= xMap.dockTop - 1 && xMap.cardSW <= xMap.cardCW + 1 && xMap.closeW >= 44 && xMap.closeH >= 44 && xMap.ruleLeft >= 0 && xMap.ruleRight <= 320 && xMap.ruleSW <= xMap.ruleCW + 1 && xMap.ruleText === '使用规则：法定节假日不可用' && xMap.hoursCount === 1 && xMap.hoursText.includes('开放时间：' + xMap.expected) && !/null|undefined/i.test(xMap.hoursText) && xMap.hoursLeft >= xMap.cardLeft && xMap.hoursRight <= xMap.cardRight && xMap.hoursSW <= xMap.hoursCW + 1, JSON.stringify(xMap));
check('320px 窄屏流程无 console/page 错误', xErrors.length === 0, xErrors.join(' || '));
await xctx.close();

// ———————————————————————— 旧版数据迁移（2027.3） ————————————————————————
const lctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await lctx.addInitScript(freezeNowScript);
await lctx.addInitScript(mapStubScript);
const lp = await lctx.newPage();
const lErrors = [];
lp.on('console', m => { if (m.type() === 'error') lErrors.push(`[console.error] ${m.text()}`); });
lp.on('pageerror', e => lErrors.push(`[pageerror] ${e.message}`));
await lp.goto(BASE, { waitUntil: 'networkidle' });
await lp.waitForSelector('.home-page');
await lp.evaluate(({ today, nextSat }) => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    activationDate: null, nickname: '旧客', cardPrice: 200,
    visits: [
      { id: 'v1', attractionId: 3, date: today, note: '旧动物园' },
      { id: 'v2', attractionId: 59, date: today, note: '桃花溪' }
    ],
    plans: [
      { id: 'p1', title: '旧行程', date: nextSat, note: '', stops: [19, 43, 59], createdAt: '2026-12-01T00:00:00.000Z' },
      { id: 'p2', title: '只有桃花溪', date: nextSat, note: '', stops: [59], createdAt: '2026-12-01T00:00:00.000Z' }
    ]
  }));
  localStorage.removeItem('guanzhong-roam-catalog-v1');
}, { today, nextSat });
await lp.reload({ waitUntil: 'networkidle' });
await lp.waitForSelector('.home-page');
const lState = await lp.evaluate(() => ({ banner: document.querySelector('#app-banner')?.innerText || '', bannerHidden: document.querySelector('#app-banner')?.hidden, state: RoamApp.state, stored: JSON.parse(localStorage.getItem('guanzhong-roam-v1')), marker: localStorage.getItem('guanzhong-roam-catalog-v1') }));
check('旧 localStorage 启动时自动迁移并提示', lState.bannerHidden === false && lState.banner.includes('迁移') && lState.banner.includes('平利桃花溪') && lState.banner.includes('1 条入园记录') && lState.banner.includes('1 条行程'), lState.banner);
check('旧 localStorage 迁移后记录平移到新 ID 且版本随状态写入', lState.state.visits.length === 1 && lState.state.visits[0].attractionId === 5 && lState.state.visits[0].note === '旧动物园' && lState.state.plans.length === 1 && JSON.stringify(lState.state.plans[0].stops) === '[21,45]' && lState.stored.catalogVersion === '2027.3' && lState.stored.referenceVersion === '2027.4' && lState.stored.visits[0].attractionId === 5 && lState.marker === null, JSON.stringify({ v: lState.state.visits.map(v => v.attractionId), p: lState.state.plans.map(p => p.stops), cv: lState.stored.catalogVersion, rv: lState.stored.referenceVersion, marker: lState.marker }));
await lp.reload({ waitUntil: 'networkidle' });
await lp.waitForSelector('.home-page');
const lState2 = await lp.evaluate(() => ({ banner: document.querySelector('#app-banner')?.innerText || '', hidden: document.querySelector('#app-banner')?.hidden, state: RoamApp.state }));
check('再次刷新不重复迁移且不再提示迁移', lState2.hidden === true && !lState2.banner.includes('迁移') && lState2.state.visits.length === 1 && lState2.state.visits[0].attractionId === 5 && JSON.stringify(lState2.state.plans[0].stops) === '[21,45]', JSON.stringify({ hidden: lState2.hidden, banner: lState2.banner, v: lState2.state.visits.map(v => v.attractionId) }));
check('旧 localStorage 迁移流程无 console/page 错误', lErrors.length === 0, lErrors.join(' || '));
await lctx.close();

// 迁移写回失败：版本不写入、旧数据原样保留，存储恢复后只平移一次
const qctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await qctx.addInitScript(freezeNowScript);
await qctx.addInitScript(() => {
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    if (k === 'guanzhong-roam-v1' && sessionStorage.getItem('__fail_once') === '1') {
      sessionStorage.removeItem('__fail_once');
      throw new DOMException('quota', 'QuotaExceededError');
    }
    return orig.call(this, k, v);
  };
});
const qp = await qctx.newPage();
const qErrors = [];
qp.on('console', m => { if (m.type() === 'error') qErrors.push(`[console.error] ${m.text()}`); });
qp.on('pageerror', e => qErrors.push(`[pageerror] ${e.message}`));
await qp.goto(BASE, { waitUntil: 'networkidle' });
await qp.waitForSelector('.home-page');
await qp.evaluate(({ today, nextSat }) => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    activationDate: null, nickname: '', cardPrice: 200,
    visits: [{ id: 'v1', attractionId: 3, date: today, note: '' }],
    plans: [{ id: 'p1', title: '旧行程', date: nextSat, note: '', stops: [19, 43], createdAt: '' }]
  }));
}, { today, nextSat });
await qp.evaluate(() => sessionStorage.setItem('__fail_once', '1'));
await qp.reload({ waitUntil: 'networkidle' });
await qp.waitForSelector('.home-page');
const qFail = await qp.evaluate(() => ({ raw: JSON.parse(localStorage.getItem('guanzhong-roam-v1')), state: RoamApp.state, banner: document.querySelector('#app-banner')?.innerText || '' }));
check('迁移写回失败时不写版本标记，旧数据原样保留', qFail.state.visits[0].attractionId === 5 && qFail.raw.visits[0].attractionId === 3 && !('catalogVersion' in qFail.raw) && !('referenceVersion' in qFail.raw) && qFail.banner.includes('本地存储'), JSON.stringify({ v: qFail.state.visits[0].attractionId, rawV: qFail.raw.visits[0].attractionId, hasCv: 'catalogVersion' in qFail.raw, hasRv: 'referenceVersion' in qFail.raw }));
await qp.reload({ waitUntil: 'networkidle' });
await qp.waitForSelector('.home-page');
const qAfter = await qp.evaluate(() => ({ state: RoamApp.state, stored: JSON.parse(localStorage.getItem('guanzhong-roam-v1')), banner: document.querySelector('#app-banner')?.innerText || '', hidden: document.querySelector('#app-banner')?.hidden }));
check('存储恢复后重新迁移只平移一次并写入版本', qAfter.state.visits.length === 1 && qAfter.state.visits[0].attractionId === 5 && JSON.stringify(qAfter.state.plans[0].stops) === '[21,45]' && qAfter.stored.visits[0].attractionId === 5 && qAfter.stored.catalogVersion === '2027.3' && qAfter.stored.referenceVersion === '2027.4' && qAfter.hidden === false && qAfter.banner.includes('迁移'), JSON.stringify({ v: qAfter.state.visits.map(v => v.attractionId), p: qAfter.state.plans.map(p => p.stops), cv: qAfter.stored.catalogVersion, rv: qAfter.stored.referenceVersion }));
await qp.reload({ waitUntil: 'networkidle' });
await qp.waitForSelector('.home-page');
const qAfter2 = await qp.evaluate(() => ({ state: RoamApp.state, banner: document.querySelector('#app-banner')?.innerText || '', hidden: document.querySelector('#app-banner')?.hidden }));
check('迁移写回失败恢复后再次刷新仍不重复平移', qAfter2.state.visits[0].attractionId === 5 && JSON.stringify(qAfter2.state.plans[0].stops) === '[21,45]' && qAfter2.hidden === true, JSON.stringify({ v: qAfter2.state.visits.map(v => v.attractionId), hidden: qAfter2.hidden }));
check('迁移写回失败路径无 console/page 错误', qErrors.length === 0, qErrors.join(' || '));
await qctx.close();

const bctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
await bctx.addInitScript(freezeNowScript);
await bctx.addInitScript(mapStubScript);
const bp = await bctx.newPage();
const bErrors = [];
bp.on('console', m => { if (m.type() === 'error') bErrors.push(`[console.error] ${m.text()}`); });
bp.on('pageerror', e => bErrors.push(`[pageerror] ${e.message}`));
await bp.goto(BASE, { waitUntil: 'networkidle' });
await bp.waitForSelector('.home-page');
await bp.evaluate(() => RoamApp.setRoute('me'));
await bp.waitForSelector('#import-file', { state: 'attached' });
const legacyBackupPath = path.join(TMP, 'legacy-backup.json');
fs.writeFileSync(legacyBackupPath, JSON.stringify({
  app: 'guanzhong-roam', appName: '关中漫游册', schemaVersion: 1, exportedAt: '2026-12-17T00:00:00.000Z',
  state: {
    activationDate: null, nickname: '旧备份', cardPrice: 200,
    visits: [
      { id: 'v1', attractionId: 3, date: today, note: '旧动物园' },
      { id: 'v2', attractionId: 59, date: today, note: '桃花溪' }
    ],
    plans: [
      { id: 'p1', title: '旧备份行程', date: nextSat, note: '', stops: [19, 43, 59], createdAt: '2026-12-01T00:00:00.000Z' },
      { id: 'p2', title: '只有桃花溪', date: nextSat, note: '', stops: [59], createdAt: '2026-12-01T00:00:00.000Z' }
    ]
  }
}), 'utf8');
await bp.locator('#import-file').setInputFiles(legacyBackupPath);
await bp.waitForSelector('.backup-message.is-ok');
await bp.waitForTimeout(200);
const bState = await bp.evaluate(() => ({ state: RoamApp.state, msg: document.querySelector('.backup-message')?.innerText || '' }));
check('旧备份导入自动迁移并提示', bState.msg.includes('已从备份恢复') && bState.msg.includes('迁移') && bState.msg.includes('平利桃花溪') && bState.state.visits.length === 1 && bState.state.visits[0].attractionId === 5 && bState.state.plans.length === 1 && JSON.stringify(bState.state.plans[0].stops) === '[21,45]' && bState.state.nickname === '旧备份', JSON.stringify({ msg: bState.msg, v: bState.state.visits.map(v => v.attractionId), p: bState.state.plans.map(p => p.stops) }));
const [bDownload] = await Promise.all([
  bp.waitForEvent('download'),
  bp.locator('.backup-actions [data-action="export-data"]').click()
]);
const bExportPath = path.join(TMP, 'migrated-export.json');
await bDownload.saveAs(bExportPath);
const bRaw = fs.readFileSync(bExportPath, 'utf8');
const bExport = JSON.parse(bRaw);
check('迁移后导出备份带 catalogVersion=2027.3、referenceVersion=2027.4 且不含桃花溪记录', bExport.catalogVersion === '2027.3' && bExport.referenceVersion === '2027.4' && bExport.schemaVersion === 1 && bExport.state.visits.length === 1 && bExport.state.visits[0].attractionId === 5 && JSON.stringify(bExport.state.plans[0].stops) === '[21,45]' && !bRaw.includes('桃花溪'), JSON.stringify({ cv: bExport.catalogVersion, rv: bExport.referenceVersion, v: bExport.state.visits.map(v => v.attractionId) }));
check('旧备份导入流程无 console/page 错误', bErrors.length === 0, bErrors.join(' || '));
await bctx.close();

// ———————————————————————— 旧参考地点编号迁移与一次性改号（独立上下文） ————————————————————————
const rctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
await rctx.addInitScript(freezeNowScript);
await rctx.addInitScript(mapStubScript);
const rp = await rctx.newPage();
const rErrors = [];
rp.on('console', m => { if (m.type() === 'error') rErrors.push(`[console.error] ${m.text()}`); });
rp.on('pageerror', e => rErrors.push(`[pageerror] ${e.message}`));
await rp.goto(BASE, { waitUntil: 'networkidle' });
await rp.waitForSelector('.home-page');
await rp.evaluate(({ today, nextSat }) => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    activationDate: null, nickname: '旧参考编号', cardPrice: 200, catalogVersion: '2027.3',
    visits: [
      { id: 'm1', attractionId: 101, date: today, note: '' },
      { id: 'm2', attractionId: 201, date: today, note: '' },
      { id: 'm3', attractionId: 112, date: today, note: '' },
      { id: 'm4', attractionId: 211, date: today, note: '旧 211 茯茶镇' },
      { id: 'm5', attractionId: 308, date: today, note: '旧 308 汉阳陵' }
    ],
    plans: [
      { id: 'mp1', title: '旧编号行程', date: nextSat, note: '', stops: [101, 201, 3, 211, 308], createdAt: '' }
    ]
  }));
}, { today, nextSat });
await rp.reload({ waitUntil: 'networkidle' });
await rp.waitForSelector('.home-page');
const rLoad = await rp.evaluate(() => ({ state: RoamApp.state, stored: JSON.parse(localStorage.getItem('guanzhong-roam-v1')), banner: document.querySelector('#app-banner')?.innerText || '' }));
await rp.reload({ waitUntil: 'networkidle' });
await rp.waitForSelector('.home-page');
const rLoad2 = await rp.evaluate(() => ({ state: RoamApp.state, stored: JSON.parse(localStorage.getItem('guanzhong-roam-v1')), hidden: document.querySelector('#app-banner')?.hidden }));
check('本机旧免费/旧参考编号按新目录一次性迁移（101→201 / 112→220 / 旧 211→219 / 旧 308→318），stops 去重且刷新不二次改号', JSON.stringify(rLoad.state.visits.map(v => v.attractionId)) === '[201,201,220,219,318]' && JSON.stringify(rLoad.state.plans[0].stops) === '[201,3,219,318]' && JSON.stringify(rLoad.stored.visits.map(v => v.attractionId)) === '[201,201,220,219,318]' && rLoad.stored.referenceVersion === '2027.4' && rLoad.stored.catalogVersion === '2027.3' && rLoad.banner.includes('旧参考地点编号已按新目录迁移') && JSON.stringify(rLoad2.state.visits.map(v => v.attractionId)) === '[201,201,220,219,318]' && JSON.stringify(rLoad2.state.plans[0].stops) === '[201,3,219,318]' && rLoad2.stored.referenceVersion === '2027.4' && rLoad2.hidden === true, JSON.stringify({ visits: rLoad.state.visits.map(v => v.attractionId), stops: rLoad.state.plans[0].stops, after: rLoad2.state.visits.map(v => v.attractionId), stops2: rLoad2.state.plans[0].stops, banner: rLoad.banner }));
await rp.evaluate(() => RoamApp.setRoute('me'));
await rp.waitForSelector('#import-file', { state: 'attached' });
const oldFreeBackupPath = path.join(TMP, 'old-free-backup.json');
fs.writeFileSync(oldFreeBackupPath, JSON.stringify({
  app: 'guanzhong-roam', appName: '关中漫游册', schemaVersion: 1, catalogVersion: '2027.3',
  state: {
    activationDate: null, nickname: '旧免费备份', cardPrice: 200,
    visits: [{ id: 'ob1', attractionId: 102, date: today, note: '' }],
    plans: [{ id: 'obp', title: '旧编号备份行程', date: nextSat, note: '', stops: [102] }],
    home: null, myLocation: null
  }
}), 'utf8');
await rp.locator('#import-file').setInputFiles(oldFreeBackupPath);
await rp.waitForSelector('#confirm[open]');
await rp.locator('#confirm [data-confirm-ok]').click();
await rp.waitForFunction(() => document.querySelector('.backup-message')?.textContent.includes('已从备份恢复：1 条入园记录'));
await rp.waitForTimeout(150);
const rImport = await rp.evaluate(() => ({ state: RoamApp.state, msg: document.querySelector('.backup-message')?.innerText || '' }));
const newRefBackupPath = path.join(TMP, 'new-ref-backup.json');
fs.writeFileSync(newRefBackupPath, JSON.stringify({
  app: 'guanzhong-roam', appName: '关中漫游册', schemaVersion: 1, catalogVersion: '2027.3', referenceVersion: '2027.4',
  state: {
    activationDate: null, nickname: '新参考备份', cardPrice: 200,
    visits: [
      { id: 'nb1', attractionId: 211, date: today, note: '新 211 回民街' },
      { id: 'nb2', attractionId: 318, date: today, note: '新 318 汉阳陵' }
    ],
    plans: [{ id: 'nbp', title: '新编号备份行程', date: nextSat, note: '', stops: [211, 318] }],
    home: null, myLocation: null
  }
}), 'utf8');
await rp.locator('#import-file').setInputFiles(newRefBackupPath);
await rp.waitForSelector('#confirm[open]');
await rp.locator('#confirm [data-confirm-ok]').click();
await rp.waitForFunction(() => RoamApp.state.visits.length === 2 && (document.querySelector('.backup-message')?.textContent || '').includes('2 条入园记录'));
await rp.waitForTimeout(150);
const rNewImport = await rp.evaluate(() => ({ state: RoamApp.state, msg: document.querySelector('.backup-message')?.innerText || '', stored: JSON.parse(localStorage.getItem('guanzhong-roam-v1')) }));
check('旧备份 102 按新目录迁移为 202；已带 referenceVersion 的新备份 211 回民街 / 318 汉阳陵导入不再改号', JSON.stringify(rImport.state.visits.map(v => v.attractionId)) === '[202]' && JSON.stringify(rImport.state.plans[0].stops) === '[202]' && rImport.msg.includes('旧参考地点编号已按新目录迁移') && JSON.stringify(rNewImport.state.visits.map(v => v.attractionId)) === '[211,318]' && JSON.stringify(rNewImport.state.plans[0].stops) === '[211,318]' && !rNewImport.msg.includes('旧参考地点编号已按新目录迁移') && rNewImport.msg.includes('已从备份恢复') && rNewImport.stored.referenceVersion === '2027.4', JSON.stringify({ visits: rImport.state.visits.map(v => v.attractionId), stops: rImport.state.plans[0].stops, msg: rImport.msg, newVisits: rNewImport.state.visits.map(v => v.attractionId), newStops: rNewImport.state.plans[0].stops, newMsg: rNewImport.msg }));
check('旧免费编号迁移流程无 console/page 错误', rErrors.length === 0, rErrors.join(' || '));
await rctx.close();

// ———————————————————————— 补贴票限次与使用规则（独立上下文） ————————————————————————
const sctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await sctx.addInitScript(freezeNowScript);
await sctx.addInitScript(mapStubScript);
const sp = await sctx.newPage();
const sErrors = [];
sp.on('console', m => { if (m.type() === 'error') sErrors.push(`[console.error] ${m.text()}`); });
sp.on('pageerror', e => sErrors.push(`[pageerror] ${e.message}`));
await sp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await sp.waitForSelector('.ledger-row');
const subsidyRow = await sp.locator('.ledger-row', { hasText: '武当山风景区（新）' }).innerText();
check('补贴票清单行展示「补贴票」「限 1 次」，使用规则收进详情不再占列', subsidyRow.includes('补贴票') && subsidyRow.includes('限 1 次') && !subsidyRow.includes('法定节假日不可用'), subsidyRow.replace(/\n/g, ' | '));
await sp.locator('.ledger-row', { hasText: '武当山风景区（新）' }).click();
await sp.waitForSelector('#sheet[open] #log-visit-form');
await sp.locator('.detail-note summary').click(); await sp.waitForTimeout(120);
check('补贴票详情展示限次、使用规则与须知', (await sp.locator('.detail-facts').innerText()).includes('补贴票 · 限 1 次') && (await sp.locator('.detail-rule').innerText()).includes('法定节假日不可用') && (await sp.locator('.detail-note').innerText()).includes('补贴票每次入园按卡内价 ¥120 补差') && (await sp.locator('#usage-heading').textContent()) === '还剩 1 次');
await sp.locator('#log-visit-form button[type="submit"]').click();
await sp.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '已用完');
check('补贴票打卡 1 次后用完并隐藏表单', (await sp.locator('#log-visit-form').count()) === 0 && (await sp.locator('.sheet-body').innerText()).includes('不能继续打卡') && (await sp.evaluate(() => RoamApp.state.visits.length === 1 && RoamApp.state.visits[0].attractionId === 1)));
await sp.keyboard.press('Escape');
await sp.waitForSelector('#sheet', { state: 'hidden' });
await sp.evaluate(() => RoamApp.openAttraction(12));
await sp.waitForSelector('#sheet[open] #log-visit-form');
await sp.locator('#log-visit-form button[type="submit"]').click();
await sp.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '还剩 2 次');
await sp.locator('#log-visit-form button[type="submit"]').click();
await sp.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '还剩 1 次');
await sp.locator('#log-visit-form button[type="submit"]').click();
await sp.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '已用完');
const sub12 = await sp.evaluate(() => ({ visits: RoamApp.state.visits.length, used: RoamApp.state.visits.filter(v => v.attractionId === 12).length }));
check('3 次补贴票逐次扣减并在第 3 次后用完', sub12.visits === 4 && sub12.used === 3 && (await sp.locator('#log-visit-form').count()) === 0, JSON.stringify(sub12));
check('补贴票流程无 console/page 错误', sErrors.length === 0, sErrors.join(' || '));
await sctx.close();

// ———————————————————————— 免费开放景点（年卡之外，独立上下文） ————————————————————————
const fspotCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
await fspotCtx.addInitScript(freezeNowScript);
await fspotCtx.addInitScript(geoMockScript);
await fspotCtx.addInitScript(mapStubScript);
const fsp = await fspotCtx.newPage();
const fspotErrors = [];
fsp.on('console', m => { if (m.type() === 'error') fspotErrors.push(`[console.error] ${m.text()}`); });
fsp.on('pageerror', e => fspotErrors.push(`[pageerror] ${e.message}`));
const fspotSettle = async (ms = 150) => fsp.waitForTimeout(ms);
const fspotRows = async () => fsp.locator('.ledger-row').count();
await fsp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await fsp.waitForSelector('.ledger-row');
check('参考景点：权益清单默认 213 行（100 年卡 + 56 免费开放地点 + 57 付费参考地点）', (await fspotRows()) === 213, `actual ${await fspotRows()}`);
const freeSpotsRowInfo = await fsp.evaluate(() => {
  const rows = [...document.querySelectorAll('.ledger-row')];
  const freeRows = rows.filter(r => { const id = Number(r.getAttribute('data-id')); return id >= 201 && id <= 256; });
  const paidRows = rows.filter(r => { const id = Number(r.getAttribute('data-id')); return id >= 301 && id <= 357; });
  const typeOf = (r) => r.querySelector('th.lt-id.lt-name .pay-tag')?.textContent.trim() || '';
  return {
    ids: freeRows.map(r => r.getAttribute('data-id')),
    allOpen: freeRows.every(r => typeOf(r) === '免费开放地点' && r.querySelectorAll('.quota-dots').length === 0 && r.querySelectorAll('.lt-type, .lt-place, .lt-grade-cat, .lt-bookable, .lt-rule-note').length === 0),
    noDots: freeRows.every(r => r.querySelectorAll('.quota-dots').length === 0),
    paidIds: paidRows.map(r => r.getAttribute('data-id')),
    paidAll: paidRows.every(r => typeOf(r) === '付费参考地点' && r.querySelectorAll('.quota-dots').length === 0 && r.querySelectorAll('.lt-type, .lt-place, .lt-grade-cat, .lt-bookable, .lt-rule-note').length === 0),
    firstFreeText: freeRows[0] ? freeRows[0].innerText.replace(/\n/g, ' | ') : '',
    summary: document.querySelector('.filter-bar')?.innerText || '',
    lead: document.querySelector('.page-lead')?.innerText || '',
    scope: document.querySelector('.scope-strip')?.innerText || ''
  };
});
check('免费/付费参考行：类型标签为「免费开放地点」「付费参考地点」、无次数圆点与旧列，摘要/页头/口径含 56 免费 + 57 付费新称谓', JSON.stringify(freeSpotsRowInfo.ids.map(Number).sort((a, b) => a - b)) === JSON.stringify(Array.from({ length: 56 }, (_, i) => 201 + i)) && JSON.stringify(freeSpotsRowInfo.paidIds.map(Number).sort((a, b) => a - b)) === JSON.stringify(Array.from({ length: 57 }, (_, i) => 301 + i)) && freeSpotsRowInfo.allOpen && freeSpotsRowInfo.paidAll && freeSpotsRowInfo.noDots && freeSpotsRowInfo.summary.includes('免费地点 56') && freeSpotsRowInfo.summary.includes('付费地点 57') && !freeSpotsRowInfo.summary.includes('景点') && freeSpotsRowInfo.lead.includes('56') && freeSpotsRowInfo.lead.includes('57') && freeSpotsRowInfo.lead.includes('免费开放地点') && freeSpotsRowInfo.lead.includes('付费参考地点') && freeSpotsRowInfo.scope.includes('免费开放地点') && freeSpotsRowInfo.scope.includes('付费参考地点') && !freeSpotsRowInfo.scope.includes('景点'), JSON.stringify(freeSpotsRowInfo));
const benefitOptions = await fsp.evaluate(() => [...document.getElementById('filter-benefit').options].map(o => o.value + ':' + o.textContent));
check('权益类型筛选含「免费开放地点」与「付费参考地点」选项', JSON.stringify(benefitOptions) === JSON.stringify(['all:全部权益', 'free:免费权益', 'discount:补贴票（卡内补差）', 'freeOpen:免费开放地点', 'paid:付费参考地点']), JSON.stringify(benefitOptions));
await fsp.selectOption('#filter-benefit', 'freeOpen'); await fspotSettle();
const freeOnlyState = await fsp.evaluate(() => ({ ids: [...document.querySelectorAll('.ledger-row')].map(r => r.getAttribute('data-id')), chips: [...document.querySelectorAll('#benefit-filter-chips button')].map(b => b.innerText.trim()) }));
check('筛选「免费开放地点」只返回 56 处免费开放地点，已选条件标签同步新称谓', freeOnlyState.ids.length === 56 && freeOnlyState.ids.map(Number).sort((a, b) => a - b).join(',') === Array.from({ length: 56 }, (_, i) => String(201 + i)).join(',') && freeOnlyState.chips.length === 1 && freeOnlyState.chips[0].includes('免费开放地点') && !freeOnlyState.chips[0].includes('景点'), JSON.stringify(freeOnlyState));
await fsp.selectOption('#filter-benefit', 'paid'); await fspotSettle();
const paidOnlyState = await fsp.evaluate(() => ({ ids: [...document.querySelectorAll('.ledger-row')].map(r => r.getAttribute('data-id')), chips: [...document.querySelectorAll('#benefit-filter-chips button')].map(b => b.innerText.trim()) }));
check('筛选「付费参考地点」只返回 57 处付费参考地点，已选条件标签同步新称谓', paidOnlyState.ids.length === 57 && paidOnlyState.ids.map(Number).sort((a, b) => a - b).join(',') === Array.from({ length: 57 }, (_, i) => String(301 + i)).join(',') && paidOnlyState.chips.length === 1 && paidOnlyState.chips[0].includes('付费参考地点') && !paidOnlyState.chips[0].includes('景点'), JSON.stringify(paidOnlyState));
await fsp.selectOption('#filter-benefit', 'free'); await fspotSettle();
const passFreeCount = await fspotRows();
const passFreeHasOpen = (await fsp.locator('#benefit-results').innerText()).includes('免费开放');
check('筛选「免费权益」只返回 92 项年卡免费权益，不含免费景点', passFreeCount === 92 && !passFreeHasOpen, `rows=${passFreeCount}`);
await fsp.selectOption('#filter-benefit', 'discount'); await fspotSettle();
check('筛选「补贴票」仍为 8 项', (await fspotRows()) === 8);
await fsp.selectOption('#filter-benefit', 'all'); await fspotSettle();
check('清空权益类型筛选恢复 213 行', (await fspotRows()) === 213);
const statsBeforeFree = await fsp.evaluate(() => RoamCore.getStats(CARD_DATA.attractions, RoamApp.state.visits, RoamApp.state.cardPrice));

// 免费景点详情：不计年卡、可多次到访、可加入行程
await fsp.locator('.ledger-row[data-id="201"]').click();
await fsp.waitForSelector('#sheet[open] #log-visit-form');
const freeDetail = await fsp.evaluate(() => {
  const sheet = document.querySelector('#sheet');
  const facts = [...sheet.querySelectorAll('.detail-facts .detail-fact')];
  const hoursEl = sheet.querySelector('.detail-facts .detail-fact--hours');
  const mapBtn = sheet.querySelector('.detail-intro .detail-map-btn[data-action="show-on-map"]');
  const a201 = window.CARD_DATA.freeSpots.filter(x => x.id === 201)[0] || null;
  const br = mapBtn ? mapBtn.getBoundingClientRect() : null;
  return {
    title: document.querySelector('#sheet-title')?.textContent,
    citation: document.querySelector('.detail-citation')?.innerText.replace(/\s+/g, ' ').trim() || '',
    kicker: document.querySelector('.sheet-kicker')?.innerText.replace(/\s+/g, ' ').trim() || '',
    seal: document.querySelector('.detail-kind-seal')?.innerText.replace(/\s+/g, ' ').trim() || '',
    banner: document.querySelector('.detail-banner')?.innerText.replace(/\s+/g, ' ').trim() || '',
    facts: document.querySelector('.detail-facts')?.innerText.replace(/\s+/g, ' ').trim() || '',
    factCount: facts.length,
    factLabels: facts.map(f => (f.querySelector('span')?.textContent || '').trim()),
    hours: hoursEl ? { label: (hoursEl.querySelector('span')?.textContent || '').trim(), strong: (hoursEl.querySelector('strong')?.textContent || '').trim(), small: (hoursEl.querySelector('small')?.textContent || '').trim(), hasClock: !!hoursEl.querySelector('svg use[href="#i-clock"]'), openTime: a201 ? a201.openTime : undefined, closeTime: a201 ? a201.closeTime : undefined, amapHours: a201 ? a201.amapHours : undefined, expectedNote: a201 ? a201.hoursNote : '', hasNullWord: /null|undefined/i.test(hoursEl.textContent || '') } : null,
    mapBtn: mapBtn ? { exists: true, text: mapBtn.innerText.trim(), action: mapBtn.getAttribute('data-action'), id: mapBtn.getAttribute('data-id'), visible: !!br && br.width > 0 && br.height > 0 && getComputedStyle(mapBtn).display !== 'none', h: br ? Math.round(br.height) : 0, icon: !!mapBtn.querySelector('svg use'), inIntro: mapBtn.parentElement && mapBtn.parentElement.classList.contains('detail-intro') } : null,
    sheetText: sheet.innerText,
    rule: document.querySelector('.detail-rule')?.innerText || '',
    usage: document.querySelector('.usage-panel')?.innerText || '',
    submitText: document.querySelector('#log-visit-form button[type="submit"]')?.innerText || '',
    seasonFlag: document.querySelector('.detail-fact--season .season-flag')?.textContent || '',
    formInside: !!document.querySelector('.detail-banner')?.closest('#sheet'),
    blurb: document.querySelector('.detail-blurb')?.innerText.trim() || '',
    tags: [...document.querySelectorAll('.detail-tags .detail-tag')].map(el => el.textContent.trim()),
    fullinfo: !!document.querySelector('.detail-fullinfo'),
    infoGrid: !!document.querySelector('.detail-info-grid'),
    fullTitle: (document.querySelector('#sheet')?.innerText || '').includes('完整资料'),
    hasLayout: !!document.querySelector('.detail-layout > .detail-main') && !!document.querySelector('.detail-layout > .detail-aside')
  };
});
check('免费开放地点详情：显示免费开放/非年卡权益/不计入/已到访，不显示卡内价与单次省下，本月徽标不含剩余次数', freeDetail.title === '陕西历史博物馆' && freeDetail.banner.includes('免费') && freeDetail.banner.includes('非年卡权益') && freeDetail.banner.includes('不计入') && freeDetail.banner.includes('已到访') && !freeDetail.banner.includes('¥') && freeDetail.facts.includes('免费开放') && freeDetail.facts.includes('西安 · 雁塔区') && freeDetail.facts.includes('博物馆') && freeDetail.facts.includes('全年') && freeDetail.facts.includes('提前 1 天预约') && freeDetail.rule.includes('开放提示') && freeDetail.rule.includes('周一闭馆') && freeDetail.usage.includes('到访记录') && !freeDetail.usage.includes('还剩') && freeDetail.submitText.includes('记一次到访') && freeDetail.seasonFlag === '本月推荐', JSON.stringify(freeDetail));
check('免费开放地点详情：概况 5 项，第 2 项展示动态开放时间与 hoursNote，第 3/4 项保留预约与性质/参考价', freeDetail.factCount === 5 && JSON.stringify(freeDetail.factLabels) === JSON.stringify(['所在城市', '开放时间', '预约 / 性质', '参考价', '推荐游玩']) && !!freeDetail.hours && freeDetail.hours.label === '开放时间' && freeDetail.hours.hasClock && freeDetail.hours.amapHours === null && freeDetail.hours.strong === expectedHoursText(freeDetail.hours) && freeDetail.hours.small === freeDetail.hours.expectedNote && freeDetail.hours.small.length > 0 && !freeDetail.hours.hasNullWord && freeDetail.facts.includes('免费开放地点（非年卡权益）') && freeDetail.facts.includes('参考价') && freeDetail.facts.includes('免费'), JSON.stringify({ facts: freeDetail.facts, hours: freeDetail.hours }));
check('免费开放地点详情：类型印与 kicker 使用新称谓，含「在地图上看」按钮，全文无旧称谓', freeDetail.kicker.includes('免费开放地点') && freeDetail.seal.includes('免费开放地点') && freeDetail.usage.includes('免费开放地点') && !!freeDetail.mapBtn && freeDetail.mapBtn.exists && freeDetail.mapBtn.text === '在地图上看' && freeDetail.mapBtn.action === 'show-on-map' && freeDetail.mapBtn.id === '201' && freeDetail.mapBtn.visible && freeDetail.mapBtn.h >= 44 && freeDetail.mapBtn.icon && freeDetail.mapBtn.inIntro && !/免费开放景点|付费景点|付费参考景点|免费景点/.test(freeDetail.sheetText), JSON.stringify({ kicker: freeDetail.kicker, seal: freeDetail.seal, mapBtn: freeDetail.mapBtn }));
check('免费开放地点详情：无完整资料表，题注含编号/简称/又称，导语标签落位', !freeDetail.fullinfo && !freeDetail.infoGrid && !freeDetail.fullTitle && freeDetail.hasLayout && freeDetail.citation.includes('第 201 号') && freeDetail.citation.includes('简称 陕西历史博物馆') && freeDetail.citation.includes('又称 陕历博') && freeDetail.kicker.includes('西安') && freeDetail.kicker.includes('雁塔区') && freeDetail.kicker.includes('博物馆') && freeDetail.blurb.includes('国家级博物馆') && freeDetail.tags.includes('博物馆'), JSON.stringify({ citation: freeDetail.citation, kicker: freeDetail.kicker, blurb: freeDetail.blurb, tags: freeDetail.tags }));
const freeNoticeClosed = await fsp.evaluate(() => { const el = document.querySelector('.detail-note'); const p = el?.querySelector('p'); return { open: el?.hasAttribute('open') || false, bodyVisible: p ? (p.checkVisibility ? p.checkVisibility() : p.getClientRects().length > 0) : true }; });
check('免费开放地点详情行前须知默认收起', freeNoticeClosed.open === false && freeNoticeClosed.bodyVisible === false, JSON.stringify(freeNoticeClosed));
await fsp.locator('.detail-note summary').click(); await fspotSettle(120);
const freeNoticeText = await fsp.locator('.detail-note').innerText();
check('免费开放地点行前须知展开后说明免费开放性质与官方公告口径，无旧称谓', freeNoticeText.includes('免费开放地点（非年卡权益）') && freeNoticeText.includes('免费开放地点清单') && freeNoticeText.includes('开放时间仅供参考') && freeNoticeText.includes('官方公告') && freeNoticeText.includes('官方小程序') && !/免费开放景点|付费景点|付费参考景点|免费景点/.test(freeNoticeText), freeNoticeText.replace(/\n/g, ' | ').slice(0, 260));
await fsp.evaluate(() => { const el = document.querySelector('.plan-add'); if (el && !el.hasAttribute('open')) el.querySelector('summary').click(); }); await fspotSettle(120);
for (let i = 1; i <= 2; i += 1) {
  await fsp.locator('#log-visit-form button[type="submit"]').click();
  await fsp.waitForFunction((n) => RoamApp.state.visits.filter(v => v.attractionId === 201).length === n, i);
  await fspotSettle(120);
}
const freeAfterVisits = await fsp.evaluate(() => ({
  visits: RoamApp.state.visits.filter(v => v.attractionId === 201).length,
  history: document.querySelectorAll('.visit-history li').length,
  historyText: document.querySelector('.visit-history')?.innerText || '',
  usage: document.querySelector('.usage-panel')?.innerText || '',
  stillHasForm: !!document.querySelector('#log-visit-form'),
  planAddOpen: document.querySelector('.plan-add')?.hasAttribute('open') || false,
  toast: document.querySelector('#toast-region')?.innerText || ''
}));
check('免费开放地点可不限次数记到访：连续 2 次成功、历史 2 条且不显示 +¥0，历史称谓为新称谓', freeAfterVisits.visits === 2 && freeAfterVisits.history === 2 && freeAfterVisits.stillHasForm && freeAfterVisits.usage.includes('已到访 2 次') && freeAfterVisits.historyText.includes('免费开放地点') && !freeAfterVisits.historyText.includes('免费开放景点') && !freeAfterVisits.historyText.includes('+¥0') && freeAfterVisits.toast.includes('到访'), JSON.stringify(freeAfterVisits));
check('免费景点到访重渲染后加入行程折叠区保持展开', freeAfterVisits.planAddOpen && (await fsp.locator('#plan-add-title-input').isVisible()));
const statsAfterFree = await fsp.evaluate(() => RoamCore.getStats(CARD_DATA.attractions, RoamApp.state.visits, RoamApp.state.cardPrice));
check('免费景点到访不改变年卡总账（累计省下/回本/待用免费价值等）', JSON.stringify(statsAfterFree) === JSON.stringify(statsBeforeFree), JSON.stringify({ before: statsBeforeFree, after: statsAfterFree }));

// 加入新建行程
await fsp.fill('#plan-add-title-input', '免费开放地点半日游');
await fsp.fill('#plan-add-date', nextSat);
await fsp.locator('#new-plan-add-form button[type="submit"]').click();
await fsp.waitForFunction(() => RoamApp.state.plans.length === 1);
await fspotSettle(150);
const freePlan = await fsp.evaluate(() => ({ stops: RoamApp.state.plans[0].stops, date: RoamApp.state.plans[0].date }));
check('免费景点可新建行程并加入（201）', JSON.stringify(freePlan.stops) === '[201]' && freePlan.date === nextSat, JSON.stringify(freePlan));
await fsp.keyboard.press('Escape');
await fsp.waitForSelector('#sheet', { state: 'hidden' });

// 行程卡片与编辑器候选
await fsp.evaluate(() => RoamApp.setRoute('trips'));
await fsp.waitForSelector('.plan-card');
const freePlanCard = await fsp.locator('.plan-card').innerText();
check('行程卡片展示免费开放地点且无次数用尽/年卡过期警告', freePlanCard.includes('陕西历史博物馆') && freePlanCard.includes('免费开放地点') && !freePlanCard.includes('免费开放景点') && !freePlanCard.includes('免费景点') && !freePlanCard.includes('可用次数已用完') && !freePlanCard.includes('行程日在有效期之外') && freePlanCard.includes('¥0'), freePlanCard.replace(/\n/g, ' | ').slice(0, 300));
await fsp.evaluate(() => RoamApp.openPlanEditor(null));
await fsp.waitForSelector('#sheet[open] #plan-editor-form');
await fsp.fill('#editor-picker-search', '陕西历史博物馆'); await fspotSettle();
const freeCandidate = await fsp.evaluate(() => { const opts = [...document.querySelectorAll('#editor-picker-list .pick-option')]; return { count: opts.length, text: opts[0] ? opts[0].innerText : '' }; });
check('行程编辑器候选可搜索并显示免费开放地点', freeCandidate.count === 1 && freeCandidate.text.includes('陕西历史博物馆') && freeCandidate.text.includes('免费开放地点') && !freeCandidate.text.includes('免费开放景点'), JSON.stringify(freeCandidate));
await fsp.keyboard.press('Escape');
await fsp.waitForSelector('#sheet', { state: 'hidden' });

// 我的行囊时间线与口径
await fsp.evaluate(() => RoamApp.setRoute('me'));
await fsp.waitForSelector('#timeline-title');
const freeTimeline = await fsp.evaluate(() => {
  const items = [...document.querySelectorAll('.timeline-item')];
  const item = items.find(el => el.innerText.includes('陕西历史博物馆'));
  return { count: items.length, text: item ? item.innerText.replace(/\n/g, ' | ') : '', ledger: document.querySelector('.stat-ledger')?.innerText || '', scope: document.querySelector('.scope-panel')?.innerText || '' };
});
check('我的行囊时间线展示免费开放地点到访且不显示 +¥0，总账口径注明只算年卡', freeTimeline.count === 2 && freeTimeline.text.includes('免费开放地点') && !freeTimeline.text.includes('免费开放景点') && !freeTimeline.text.includes('免费景点') && !freeTimeline.text.includes('+¥0') && freeTimeline.ledger.includes('¥0') && freeTimeline.scope.includes('免费开放地点') && freeTimeline.scope.includes('付费参考地点') && freeTimeline.scope.includes('不计入') && !/免费开放景点|付费景点|付费参考景点|免费景点/.test(freeTimeline.scope), JSON.stringify(freeTimeline).slice(0, 400));

// 导出 / 重新导入包含免费景点到访与行程
const [fDownload] = await Promise.all([
  fsp.waitForEvent('download'),
  fsp.locator('.backup-actions [data-action="export-data"]').click()
]);
const freeExportPath = path.join(TMP, 'free-spots-export.json');
await fDownload.saveAs(freeExportPath);
const freeExport = JSON.parse(fs.readFileSync(freeExportPath, 'utf8'));
check('导出备份保留免费景点到访（201 ×2）与行程站点', freeExport.schemaVersion === 1 && freeExport.catalogVersion === '2027.3' && freeExport.referenceVersion === '2027.4' && freeExport.state.visits.filter(v => v.attractionId === 201).length === 2 && JSON.stringify(freeExport.state.plans[0].stops) === '[201]', JSON.stringify({ visits: freeExport.state.visits.map(v => v.attractionId), plans: freeExport.state.plans.map(p => p.stops), rv: freeExport.referenceVersion }));
await fsp.locator('#import-file').setInputFiles(freeExportPath);
await fsp.waitForSelector('#confirm[open]');
await fsp.locator('#confirm [data-confirm-ok]').click();
await fsp.waitForSelector('.backup-message.is-ok'); await fspotSettle();
const freeReimport = await fsp.evaluate(() => ({ visits: RoamApp.state.visits.filter(v => v.attractionId === 201).length, plans: RoamApp.state.plans.map(p => p.stops) }));
check('重新导入备份保留免费景点到访与行程', freeReimport.visits === 2 && JSON.stringify(freeReimport.plans[0]) === '[201]', JSON.stringify(freeReimport));

// 付费参考景点：详情、记录到访、不计年卡统计
await fsp.locator('.spine-nav [data-nav="benefits"]').click();
await fsp.waitForSelector('.ledger-row');
await fsp.locator('.ledger-row[data-id="301"]').click();
await fsp.waitForSelector('#sheet[open] #log-visit-form');
const paidDetail = await fsp.evaluate(() => {
  const sheet = document.querySelector('#sheet');
  const facts = [...sheet.querySelectorAll('.detail-facts .detail-fact')];
  const hoursEl = sheet.querySelector('.detail-facts .detail-fact--hours');
  const mapBtn = sheet.querySelector('.detail-intro .detail-map-btn[data-action="show-on-map"]');
  const a301 = window.CARD_DATA.paidSpots.filter(x => x.id === 301)[0] || null;
  const br = mapBtn ? mapBtn.getBoundingClientRect() : null;
  return {
    title: document.querySelector('#sheet-title')?.textContent,
    citation: document.querySelector('.detail-citation')?.innerText.replace(/\s+/g, ' ').trim() || '',
    kicker: document.querySelector('.sheet-kicker')?.innerText.replace(/\s+/g, ' ').trim() || '',
    seal: document.querySelector('.detail-kind-seal')?.innerText.replace(/\s+/g, ' ').trim() || '',
    banner: document.querySelector('.detail-banner')?.innerText.replace(/\s+/g, ' ').trim() || '',
    facts: document.querySelector('.detail-facts')?.innerText.replace(/\s+/g, ' ').trim() || '',
    factCount: facts.length,
    factLabels: facts.map(f => (f.querySelector('span')?.textContent || '').trim()),
    hours: hoursEl ? { label: (hoursEl.querySelector('span')?.textContent || '').trim(), strong: (hoursEl.querySelector('strong')?.textContent || '').trim(), small: (hoursEl.querySelector('small')?.textContent || '').trim(), hasClock: !!hoursEl.querySelector('svg use[href="#i-clock"]'), openTime: a301 ? a301.openTime : undefined, closeTime: a301 ? a301.closeTime : undefined, amapHours: a301 ? a301.amapHours : undefined, expectedNote: a301 ? a301.hoursNote : '', hasNullWord: /null|undefined/i.test(hoursEl.textContent || '') } : null,
    mapBtn: mapBtn ? { exists: true, text: mapBtn.innerText.trim(), action: mapBtn.getAttribute('data-action'), id: mapBtn.getAttribute('data-id'), visible: !!br && br.width > 0 && br.height > 0 && getComputedStyle(mapBtn).display !== 'none', h: br ? Math.round(br.height) : 0, icon: !!mapBtn.querySelector('svg use'), inIntro: mapBtn.parentElement && mapBtn.parentElement.classList.contains('detail-intro') } : null,
    sheetText: sheet.innerText,
    rule: document.querySelector('.detail-rule')?.innerText || '',
    usage: document.querySelector('.usage-panel')?.innerText || '',
    submitText: document.querySelector('#log-visit-form button[type="submit"]')?.innerText || '',
    flag: document.querySelector('.detail-fact--season .season-flag')?.textContent || '',
    blurb: document.querySelector('.detail-blurb')?.innerText.trim() || '',
    tags: [...document.querySelectorAll('.detail-tags .detail-tag')].map(el => el.textContent.trim()),
    fullinfo: !!document.querySelector('.detail-fullinfo'),
    infoGrid: !!document.querySelector('.detail-info-grid'),
    fullTitle: (document.querySelector('#sheet')?.innerText || '').includes('完整资料'),
    hasLayout: !!document.querySelector('.detail-layout > .detail-main') && !!document.querySelector('.detail-layout > .detail-aside')
  };
});
check('付费参考地点详情：参考门票 ¥120、非年卡权益不计入、记一次到访，本月徽标不含剩余次数', paidDetail.title === '秦始皇帝陵博物院（兵马俑）' && paidDetail.banner.includes('¥120') && paidDetail.banner.includes('非年卡权益') && paidDetail.banner.includes('不计入') && paidDetail.banner.includes('已到访') && paidDetail.facts.includes('付费参考地点（非年卡权益）') && paidDetail.facts.includes('西安 · 临潼区') && paidDetail.facts.includes('5A') && paidDetail.facts.includes('博物馆') && paidDetail.facts.includes('全年') && paidDetail.rule.includes('参考提示') && paidDetail.rule.includes('官方公告') && paidDetail.usage.includes('到访记录') && !paidDetail.usage.includes('还剩') && paidDetail.submitText.includes('记一次到访') && paidDetail.flag === '本月推荐', JSON.stringify(paidDetail));
check('付费参考地点详情：概况 5 项，第 2 项展示动态开放时间与 hoursNote，第 4 项展示参考价 ¥120', paidDetail.factCount === 5 && JSON.stringify(paidDetail.factLabels) === JSON.stringify(['所在城市', '开放时间', '预约 / 性质', '参考价', '推荐游玩']) && !!paidDetail.hours && paidDetail.hours.label === '开放时间' && paidDetail.hours.hasClock && paidDetail.hours.amapHours === null && paidDetail.hours.strong === expectedHoursText(paidDetail.hours) && paidDetail.hours.small === paidDetail.hours.expectedNote && paidDetail.hours.small.length > 0 && !paidDetail.hours.hasNullWord && paidDetail.facts.includes('付费参考地点（非年卡权益）') && paidDetail.facts.includes('参考价') && paidDetail.facts.includes('¥120'), JSON.stringify({ facts: paidDetail.facts, hours: paidDetail.hours }));
check('付费参考地点详情：类型印与 kicker 使用新称谓，含「在地图上看」按钮，全文无旧称谓', paidDetail.kicker.includes('付费参考地点') && paidDetail.seal.includes('付费参考地点') && paidDetail.usage.includes('付费参考地点') && !!paidDetail.mapBtn && paidDetail.mapBtn.exists && paidDetail.mapBtn.text === '在地图上看' && paidDetail.mapBtn.action === 'show-on-map' && paidDetail.mapBtn.id === '301' && paidDetail.mapBtn.visible && paidDetail.mapBtn.h >= 44 && paidDetail.mapBtn.icon && paidDetail.mapBtn.inIntro && !/免费开放景点|付费景点|付费参考景点|免费景点/.test(paidDetail.sheetText), JSON.stringify({ kicker: paidDetail.kicker, seal: paidDetail.seal, mapBtn: paidDetail.mapBtn }));
check('付费参考地点详情：无完整资料表，题注含编号/简称/又称，导语标签落位', !paidDetail.fullinfo && !paidDetail.infoGrid && !paidDetail.fullTitle && paidDetail.hasLayout && paidDetail.citation.includes('第 301 号') && paidDetail.citation.includes('简称 兵马俑') && paidDetail.citation.includes('又称 兵马俑') && paidDetail.kicker.includes('西安') && paidDetail.kicker.includes('临潼区') && paidDetail.kicker.includes('5A') && paidDetail.kicker.includes('博物馆') && paidDetail.blurb.includes('世界文化遗产') && paidDetail.tags.includes('兵马俑'), JSON.stringify({ citation: paidDetail.citation, kicker: paidDetail.kicker, blurb: paidDetail.blurb, tags: paidDetail.tags }));
await fsp.locator('.detail-note summary').click(); await fspotSettle(120);
const paidNoticeText = await fsp.locator('.detail-note').innerText();
check('付费参考地点行前须知展开后说明付费参考性质与官方公告口径，无旧称谓', paidNoticeText.includes('付费参考地点（非年卡权益）') && paidNoticeText.includes('付费参考地点清单') && paidNoticeText.includes('开放时间仅供参考') && paidNoticeText.includes('官方公告') && paidNoticeText.includes('官方小程序') && !/免费开放景点|付费景点|付费参考景点|免费景点/.test(paidNoticeText), paidNoticeText.replace(/\n/g, ' | ').slice(0, 260));
await fsp.locator('#log-visit-form button[type="submit"]').click();
await fsp.waitForFunction(() => RoamApp.state.visits.filter(v => v.attractionId === 301).length === 1);
await fspotSettle(120);
const paidAfterVisit = await fsp.evaluate(() => ({
  visits: RoamApp.state.visits.filter(v => v.attractionId === 301).length,
  usage: document.querySelector('.usage-panel')?.innerText || '',
  historyText: document.querySelector('.visit-history')?.innerText || '',
  stillHasForm: !!document.querySelector('#log-visit-form'),
  stats: RoamCore.getStats(CARD_DATA.attractions, RoamApp.state.visits, RoamApp.state.cardPrice)
}));
check('付费参考地点可不限次记到访且不改变年卡总账，历史称谓为新称谓', paidAfterVisit.visits === 1 && paidAfterVisit.usage.includes('已到访 1 次') && paidAfterVisit.stillHasForm && paidAfterVisit.historyText.includes('付费参考地点') && !paidAfterVisit.historyText.includes('付费景点') && paidAfterVisit.historyText.includes('非年卡权益') && paidAfterVisit.historyText.includes('不计入省钱统计') && JSON.stringify(paidAfterVisit.stats) === JSON.stringify(statsBeforeFree), JSON.stringify(paidAfterVisit).slice(0, 400));
await fsp.keyboard.press('Escape');
await fsp.waitForSelector('#sheet', { state: 'hidden' });

// 地图：213 图钉、免费景点「免」与付费景点「付」图钉及预览卡、城市计数
await fsp.evaluate(() => RoamApp.setRoute('map'));
await fsp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点' && !RoamApp.mapView.locating; });
await fspotSettle(180);
const freeMapInfo = await fsp.evaluate(() => {
  const st = window.__mapStub;
  const pins = st.activeMarkers.filter(m => m.visible && String(m.content).indexOf('class="map-pin ') !== -1);
  const pin201 = pins.find(m => m.extData && String(m.extData.attractionId) === '201');
  const pin301 = pins.find(m => m.extData && String(m.extData.attractionId) === '301');
  const html = pin201 ? String(pin201.content) : '';
  const paidHtml = pin301 ? String(pin301.content) : '';
  return {
    count: pins.length,
    html: html,
    freeClass: /map-pin--free\b/.test(html),
    gradeText: (html.match(/map-pin-grade"[^>]*>([^<]+)</) || [])[1] || '',
    freeType: (html.match(/map-pin--(card|discount|free|paid)\b/) || [])[1] || '',
    title: (html.match(/title="([^"]*)"/) || [])[1] || '',
    paidClass: /map-pin--paid\b/.test(paidHtml),
    paidGradeText: (paidHtml.match(/map-pin-grade"[^>]*>([^<]+)</) || [])[1] || '',
    paidType: (paidHtml.match(/map-pin--(card|discount|free|paid)\b/) || [])[1] || '',
    paidTitle: (paidHtml.match(/title="([^"]*)"/) || [])[1] || '',
    freeCount: pins.filter(m => /map-pin--free\b/.test(String(m.content))).length,
    paidCount: pins.filter(m => /map-pin--paid\b/.test(String(m.content))).length,
    discountCount: pins.filter(m => /map-pin--discount\b/.test(String(m.content))).length,
    freeStatus: (html.match(/map-pin-status"[^>]*>([^<]+)</) || [])[1] || '',
    paidStatus: (paidHtml.match(/map-pin-status"[^>]*>([^<]+)</) || [])[1] || '',
    justVisitedCount: pins.filter(m => String(m.content).indexOf('is-just-visited') !== -1).length,
    justVisitedId: RoamApp.mapView.justVisitedId
  };
});
check('地图 213 图钉，免费/付费参考以填充色类区分各 56 / 57 个、补贴票 8 个，圆面不显示等级牌且已到访显示 ✓，非地图记录后进入不误播盖印', freeMapInfo.count === 213 && freeMapInfo.freeCount === 56 && freeMapInfo.paidCount === 57 && freeMapInfo.discountCount === 8 && freeMapInfo.freeClass && freeMapInfo.gradeText === '' && freeMapInfo.freeType === 'free' && freeMapInfo.freeStatus === '✓' && freeMapInfo.title.includes('免费开放地点') && freeMapInfo.paidClass && freeMapInfo.paidGradeText === '' && freeMapInfo.paidType === 'paid' && freeMapInfo.paidStatus === '✓' && freeMapInfo.paidTitle.includes('付费参考地点') && freeMapInfo.justVisitedCount === 0 && freeMapInfo.justVisitedId === null, JSON.stringify(freeMapInfo).slice(0, 480));
await fsp.evaluate(() => window.__mapStub.clickMarker(201)); await fspotSettle(180);
const freeMapCard = await fsp.evaluate(() => { const a = window.CARD_DATA.freeSpots.filter(x => x.id === 201)[0] || null; const expected = a ? (a.openTime && a.closeTime ? (a.openTime === '00:00' && a.closeTime === '24:00' ? '全天开放' : a.openTime + '–' + a.closeTime) : ((typeof a.amapHours === 'string' && a.amapHours.trim()) ? a.amapHours : '以官方公告为准')) : ''; return { hidden: document.querySelector('#map-card').hidden, text: document.querySelector('#map-card').innerText, expected: expected }; });
check('免费开放地点预览卡显示「免费开放地点 · 非年卡」、已到访状态与开放时间', !freeMapCard.hidden && freeMapCard.text.includes('免费开放地点 · 非年卡') && freeMapCard.text.includes('已到访') && freeMapCard.text.includes('开放时间：' + freeMapCard.expected) && freeMapCard.text.includes('周一闭馆'), freeMapCard.text.replace(/\n/g, ' | ').slice(0, 360));
await fsp.evaluate(() => window.__mapStub.clickMarker(301)); await fspotSettle(180);
const paidMapCard = await fsp.evaluate(() => { const a = window.CARD_DATA.paidSpots.filter(x => x.id === 301)[0] || null; const expected = a ? (a.openTime && a.closeTime ? (a.openTime === '00:00' && a.closeTime === '24:00' ? '全天开放' : a.openTime + '–' + a.closeTime) : ((typeof a.amapHours === 'string' && a.amapHours.trim()) ? a.amapHours : '以官方公告为准')) : ''; return { hidden: document.querySelector('#map-card').hidden, text: document.querySelector('#map-card').innerText, expected: expected }; });
check('付费参考地点预览卡显示「付费参考地点」「参考门票」「非年卡权益 不计入」与开放时间', !paidMapCard.hidden && paidMapCard.text.includes('付费参考地点') && !paidMapCard.text.includes('付费景点') && paidMapCard.text.includes('非年卡权益 不计入') && paidMapCard.text.includes('¥120') && paidMapCard.text.includes('参考提示') && paidMapCard.text.includes('官方公告') && paidMapCard.text.includes('已到访') && paidMapCard.text.includes('开放时间：' + paidMapCard.expected), paidMapCard.text.replace(/\n/g, ' | ').slice(0, 400));
if (await fsp.locator('#map-filter-panel').isHidden()) { await fsp.locator('[data-action="map-filter-toggle"]').click(); await fspotSettle(140); }
await fsp.selectOption('#map-city', '西安'); await fspotSettle(180);
const freeXian = await fsp.evaluate(() => ({ count: document.querySelector('#map-count')?.textContent, pins: window.__mapStub.activeCounts().benefitPins }));
check('地图城市筛选西安 → 66 项（年卡 32 + 免费开放地点 18 + 付费参考地点 16）', freeXian.count === '显示 66 / 213 处地点' && freeXian.pins === 66, JSON.stringify(freeXian));
check('免费景点全流程无 console/page 错误', fspotErrors.length === 0, fspotErrors.join(' || '));
await fspotCtx.close();

// ———————————————————————— 详情跳转地图：未挂载 / 筛选重置与保留 / 已挂载往返（独立上下文） ————————————————————————
const jctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
await jctx.addInitScript(freezeNowScript);
await jctx.addInitScript(geoMockScript);
await jctx.addInitScript(mapStubScript);
const jp = await jctx.newPage();
const jErrors = [];
jp.on('console', m => { if (m.type() === 'error') jErrors.push(`[console.error] ${m.text()}`); });
jp.on('pageerror', e => jErrors.push(`[pageerror] ${e.message}`));
const jSettle = async (ms = 170) => jp.waitForTimeout(ms);
const jWaitJumpMap = async (expectedMaps, expectedCount) => {
  await jp.waitForFunction(({ expected, count }) => {
    const l = document.querySelector('#map-loading');
    const card = document.querySelector('#map-card');
    const title = card ? card.querySelector('.map-card-title') : null;
    const c = document.querySelector('#map-count');
    return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === expected &&
      c && c.textContent === '显示 ' + count + ' / 213 处地点' &&
      !card.hidden && !!title && title.textContent.includes('秦岭野生动物园') &&
      RoamApp.mapView.selectedId === 5 && RoamApp.pendingMapAttractionId === null;
  }, { expected: expectedMaps, count: expectedCount });
  await jSettle(180);
};
const jOpenDetail5Map = async () => {
  await jp.waitForSelector('.ledger-row');
  await jp.locator('.ledger-row[data-id="5"]').click();
  await jp.waitForSelector('#sheet[open] #log-visit-form');
  const btn = jp.locator('#sheet .detail-intro .detail-map-btn[data-action="show-on-map"]');
  await btn.waitFor();
  await btn.click();
};
const jReadJumpState = async () => jp.evaluate(() => {
  const card = document.querySelector('#map-card');
  const sheet = document.querySelector('#sheet');
  const pins = [...document.querySelectorAll('#map-canvas .map-pin[data-attraction-id]')];
  const selected = pins.filter(p => p.classList.contains('is-selected'));
  const zc = window.__mapStub.zoomCenterCalls.slice(-1)[0] || null;
  const sid = RoamApp.mapView.selectedId;
  const allItems = (window.CARD_DATA.attractions || []).concat(window.CARD_DATA.freeSpots || [], window.CARD_DATA.paidSpots || []);
  const selItem = allItems.filter(x => x.id === sid)[0] || null;
  const cardHoursExpected = selItem ? (!selItem.openTime || !selItem.closeTime ? ((typeof selItem.amapHours === 'string' && selItem.amapHours.trim()) ? selItem.amapHours : '以官方公告为准') : (selItem.openTime === '00:00' && selItem.closeTime === '24:00' ? '全天开放' : selItem.openTime + '–' + selItem.closeTime)) : '';
  const activePolys = window.__mapStub.activePolygons.filter(p => p.visible);
  const cityOfPoly = (p) => p.opts && p.opts.extData && p.opts.extData.city;
  const boundaryHi = Array.from(new Set(activePolys.filter(p => p.strokeColor === '#1E2A24' && p.strokeWeight === 2 && p.strokeOpacity === 0.72).map(cityOfPoly).filter(Boolean)));
  const boundaryDim = activePolys.some(p => p.strokeOpacity === 0.16);
  return {
    sheetOpen: !!(sheet && sheet.open),
    hash: location.hash,
    mode: RoamApp.mapView.mode,
    pageMode: document.querySelector('.map-page')?.getAttribute('data-map-mode') || '',
    benefitsPressed: document.querySelector('[data-action="map-mode"][data-mode="benefits"]')?.getAttribute('aria-pressed') || '',
    maps: window.__mapStub.maps.length,
    destroyed: window.__mapStub.destroyed.length,
    polygons: window.__mapStub.activeCounts().polygons,
    boundaryDefault: activePolys.length === 18 && activePolys.every(p => p.strokeColor === '#5E746B' && p.strokeWeight === 1.2 && p.strokeOpacity === 0.38),
    boundaryHi: boundaryHi,
    boundaryDim: boundaryDim,
    selectedId: RoamApp.mapView.selectedId,
    pending: RoamApp.pendingMapAttractionId,
    cardVisible: !!card && !card.hidden,
    cardTitle: card?.querySelector('.map-card-title')?.textContent || '',
    cardText: card?.innerText || '',
    cardHoursExpected: cardHoursExpected,
    pinDomCount: pins.length,
    selectedPinCount: selected.length,
    selectedPinId: selected[0] ? selected[0].getAttribute('data-attraction-id') : null,
    selectedPinClass: selected[0] ? selected[0].className : '',
    filtersOpen: RoamApp.mapView.filtersOpen,
    panelHidden: document.querySelector('#map-filter-panel')?.hidden,
    city: RoamApp.mapView.city,
    grade: RoamApp.mapView.grade,
    category: RoamApp.mapView.category,
    benefit: RoamApp.mapView.benefit,
    status: RoamApp.mapView.status,
    bookable: RoamApp.mapView.bookable,
    month: RoamApp.mapView.month,
    query: RoamApp.mapView.query,
    citySel: document.getElementById('map-city')?.value || '',
    monthSel: document.getElementById('map-filter-month')?.value || '',
    searchVal: document.getElementById('map-search')?.value || '',
    filterText: document.querySelector('[data-action="map-filter-toggle"] .map-filter-toggle-label')?.textContent.trim() || '',
    filterExpanded: document.querySelector('[data-action="map-filter-toggle"]')?.getAttribute('aria-expanded') || '',
    count: document.getElementById('map-count')?.textContent || '',
    activePins: window.__mapStub.activeCounts().benefitPins,
    zoomCenter: zc ? zc.center : null,
    zoom: zc ? zc.zoom : 0,
    zoomCenters: window.__mapStub.zoomCenterCalls.map(c => ({ center: c.center, zoom: c.zoom }))
  };
});
const zoomedTo5 = (calls) => {
  if (!Array.isArray(calls) || !calls.length) return false;
  const last = calls[calls.length - 1];
  return Array.isArray(last.center) && Math.abs(last.center[0] - 108.866715) < 1e-6 && Math.abs(last.center[1] - 34.047456) < 1e-6 && last.zoom >= 11;
};

await jp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await jp.waitForSelector('.ledger-row');
// 详情小时说明转义（临时注入恶意 hoursNote，验证以文本渲染且不执行）
const hoursXssCheck = await jp.evaluate(() => {
  const a5 = window.CARD_DATA.attractions.filter(x => x.id === 5)[0];
  const orig = a5.hoursNote;
  a5.hoursNote = '<img src=x onerror="window.__xssHours=1"> 以官方公告为准';
  RoamApp.openAttraction(5);
  const fact = document.querySelector('#sheet .detail-fact--hours');
  const out = {
    imgs: fact ? fact.querySelectorAll('img').length : -1,
    small: fact ? (fact.querySelector('small')?.textContent || '') : '',
    rawImgTag: /<img/i.test(fact ? fact.innerHTML : ''),
    xss: window.__xssHours
  };
  a5.hoursNote = orig;
  RoamApp.openAttraction(5);
  out.restored = (document.querySelector('#sheet .detail-fact--hours small')?.textContent || '') === orig;
  return out;
});
check('详情 hoursNote 经 HTML 转义：注入的 img 不生成元素、脚本未执行，恢复后正常显示', hoursXssCheck.imgs === 0 && !hoursXssCheck.rawImgTag && hoursXssCheck.small === '<img src=x onerror="window.__xssHours=1"> 以官方公告为准' && hoursXssCheck.xss === undefined && hoursXssCheck.restored, JSON.stringify(hoursXssCheck));
await jp.keyboard.press('Escape');
await jp.waitForSelector('#sheet', { state: 'hidden' });

// 场景 A：未挂载地图，从权益清单打开 5 号详情，用键盘触发「在地图上看」
await jp.locator('.ledger-row[data-id="5"]').click();
await jp.waitForSelector('#sheet[open] #log-visit-form');
await jp.locator('#sheet .detail-intro .detail-map-btn[data-action="show-on-map"]').focus();
await jp.keyboard.press('Enter');
await jWaitJumpMap(1, 213);
const jumpA = await jReadJumpState();
check('场景 A（未挂载地图）：详情跳转后关闭弹层、到 #/map 权益模式、只构造 1 次地图并选中 5 号、展开地点卡且清空 pending',
  !jumpA.sheetOpen && jumpA.hash === '#/map' && jumpA.mode === 'benefits' && jumpA.pageMode === 'benefits' && jumpA.benefitsPressed === 'true' &&
  jumpA.maps === 1 && jumpA.destroyed === 0 && jumpA.selectedId === 5 && jumpA.pending === null &&
  jumpA.cardVisible && jumpA.cardTitle.includes('秦岭野生动物园') && jumpA.cardText.includes('开放时间：' + jumpA.cardHoursExpected) &&
  jumpA.pinDomCount === 213 && jumpA.selectedPinCount === 1 && jumpA.selectedPinId === '5' && jumpA.selectedPinClass.includes('is-selected') &&
  jumpA.filtersOpen === false && jumpA.panelHidden === true && jumpA.activePins === 213 && jumpA.polygons === 18 && jumpA.boundaryDefault &&
  zoomedTo5(jumpA.zoomCenters),
  JSON.stringify(jumpA));

// 场景 B1：当前筛选会把目标隐藏（商洛 + 5A + 自然山水 + 免费权益 + 未使用 + 当日可约 + 月份 12 月 + 搜索「金」）→ 跳转后全部重置
await jp.locator('[data-action="map-filter-toggle"]').click(); await jSettle(120);
await jp.selectOption('#map-city', '商洛'); await jSettle(140);
await jp.selectOption('#map-filter-grade', '5A'); await jSettle(140);
await jp.selectOption('#map-filter-category', '自然山水'); await jSettle(140);
await jp.selectOption('#map-filter-benefit', 'free'); await jSettle(140);
await jp.selectOption('#map-filter-status', 'unused'); await jSettle(140);
await jp.selectOption('#map-filter-bookable', 'sameDay'); await jSettle(140);
await jp.selectOption('#map-filter-month', '12'); await jSettle(140);
await jp.fill('#map-search', '金'); await jSettle(160);
const filterBeforeReset = await jp.evaluate(() => ({ city: RoamApp.mapView.city, grade: RoamApp.mapView.grade, category: RoamApp.mapView.category, benefit: RoamApp.mapView.benefit, status: RoamApp.mapView.status, bookable: RoamApp.mapView.bookable, month: RoamApp.mapView.month, query: RoamApp.mapView.query, count: document.querySelector('#map-count').textContent }));
check('场景 B 前置：地图已设隐藏 5 号的组合筛选（含月份 12 月）', filterBeforeReset.city === '商洛' && filterBeforeReset.grade === '5A' && filterBeforeReset.category === '自然山水' && filterBeforeReset.benefit === 'free' && filterBeforeReset.status === 'unused' && filterBeforeReset.bookable === 'sameDay' && filterBeforeReset.month === '12' && filterBeforeReset.query === '金', JSON.stringify(filterBeforeReset));
await jp.locator('.spine-nav [data-nav="benefits"]').click();
await jp.waitForSelector('.ledger-row');
await jp.evaluate(() => { window.__roamCityBounds = window.ROAM_CITY_BOUNDS; window.ROAM_CITY_BOUNDS = null; });
await jOpenDetail5Map();
await jWaitJumpMap(2, 213);
const jumpB1 = await jReadJumpState();
check('场景 B（筛选重置）：目标被筛选隐藏时重置全部 8 项筛选（含月份），回到 213 项并选中 5 号、打开地点卡',
  !jumpB1.sheetOpen && jumpB1.hash === '#/map' && jumpB1.mode === 'benefits' && jumpB1.maps === 2 && jumpB1.destroyed === 1 &&
  jumpB1.city === '全部' && jumpB1.grade === '全部' && jumpB1.category === '全部' && jumpB1.benefit === 'all' && jumpB1.status === 'all' && jumpB1.bookable === 'all' && jumpB1.month === 'all' && jumpB1.query === '' &&
  jumpB1.citySel === '全部' && jumpB1.monthSel === 'all' && jumpB1.searchVal === '' && jumpB1.filterText === '筛选' && jumpB1.filterExpanded === 'false' && jumpB1.panelHidden === true && jumpB1.filtersOpen === false &&
  jumpB1.count === '显示 213 / 213 处地点' && jumpB1.activePins === 213 && jumpB1.pinDomCount === 213 && jumpB1.polygons === 0 &&
  jumpB1.selectedId === 5 && jumpB1.pending === null && jumpB1.cardVisible && jumpB1.cardTitle.includes('秦岭野生动物园') &&
  jumpB1.selectedPinCount === 1 && jumpB1.selectedPinId === '5' && jumpB1.selectedPinClass.includes('is-selected') &&
  zoomedTo5(jumpB1.zoomCenters),
  JSON.stringify(jumpB1));
await jp.evaluate(() => { window.ROAM_CITY_BOUNDS = window.__roamCityBounds; });

// 场景 B2：当前筛选已包含目标（城市西安）→ 跳转保留筛选
await jp.selectOption('#map-city', '西安'); await jSettle(180);
await jp.waitForFunction(() => document.querySelector('#map-count')?.textContent === '显示 66 / 213 处地点');
const filterBeforePreserve = await jp.evaluate(() => ({ city: RoamApp.mapView.city, count: document.querySelector('#map-count').textContent, pins: window.__mapStub.activeCounts().benefitPins }));
check('场景 B 前置：地图城市筛选西安（66 项）包含 5 号', filterBeforePreserve.city === '西安' && filterBeforePreserve.count === '显示 66 / 213 处地点' && filterBeforePreserve.pins === 66, JSON.stringify(filterBeforePreserve));
await jp.locator('.spine-nav [data-nav="benefits"]').click();
await jp.waitForSelector('.ledger-row');
await jOpenDetail5Map();
await jWaitJumpMap(3, 66);
const jumpB2 = await jReadJumpState();
check('场景 B（筛选保留）：目标在当前筛选结果内时保留城市西安筛选，选中 5 号并打开地点卡',
  !jumpB2.sheetOpen && jumpB2.hash === '#/map' && jumpB2.mode === 'benefits' && jumpB2.maps === 3 && jumpB2.destroyed === 2 &&
  jumpB2.city === '西安' && jumpB2.citySel === '西安' && jumpB2.grade === '全部' && jumpB2.category === '全部' && jumpB2.benefit === 'all' && jumpB2.status === 'all' && jumpB2.bookable === 'all' && jumpB2.month === 'all' && jumpB2.monthSel === 'all' && jumpB2.query === '' &&
  jumpB2.filtersOpen === false && jumpB2.panelHidden === true &&
  jumpB2.count === '显示 66 / 213 处地点' && jumpB2.activePins === 66 && jumpB2.pinDomCount === 66 && jumpB2.polygons === 18 && JSON.stringify(jumpB2.boundaryHi) === JSON.stringify(['西安']) && jumpB2.boundaryDim &&
  jumpB2.selectedId === 5 && jumpB2.pending === null && jumpB2.cardVisible && jumpB2.cardTitle.includes('秦岭野生动物园') &&
  jumpB2.selectedPinCount === 1 && jumpB2.selectedPinId === '5' && jumpB2.selectedPinClass.includes('is-selected') &&
  zoomedTo5(jumpB2.zoomCenters),
  JSON.stringify(jumpB2));

// 场景 C：地图已挂载，地点卡 → 详情与打卡 → 在地图上看，不重复初始化地图
const beforeRoundTrip = await jp.evaluate(() => ({ maps: window.__mapStub.maps.length, destroyed: window.__mapStub.destroyed.length, pins: window.__mapStub.activeCounts().benefitPins }));
await jp.locator('#map-card [data-action="open-attraction"]').click();
await jp.waitForSelector('#sheet[open] #log-visit-form');
const roundTripDetail = await jp.evaluate(() => ({ title: document.querySelector('#sheet-title')?.textContent || '', hasMapBtn: !!document.querySelector('#sheet .detail-intro .detail-map-btn[data-action="show-on-map"]'), seal: document.querySelector('#sheet .detail-kind-seal')?.textContent.trim() || '', oldWording: /免费开放景点|付费景点|付费参考景点|免费景点/.test(document.querySelector('#sheet')?.innerText || '') }));
check('场景 C 前置：地图地点卡「详情与打卡」打开同一详情并含「在地图上看」', roundTripDetail.title === '西安秦岭野生动物园' && roundTripDetail.hasMapBtn && roundTripDetail.seal === '免费权益' && !roundTripDetail.oldWording, JSON.stringify(roundTripDetail));
await jp.locator('#sheet .detail-intro .detail-map-btn[data-action="show-on-map"]').click();
await jp.waitForFunction(() => { const s = document.querySelector('#sheet'); return !s || !s.open; });
await jSettle(220);
const jumpC = await jReadJumpState();
check('场景 C（已挂载往返）：详情再跳地图不重复构造/销毁实例，5 号仍选中且地点卡可见，筛选保留西安',
  !jumpC.sheetOpen && jumpC.hash === '#/map' && jumpC.mode === 'benefits' &&
  jumpC.maps === beforeRoundTrip.maps && jumpC.destroyed === beforeRoundTrip.destroyed && jumpC.maps === 3 && jumpC.destroyed === 2 &&
  jumpC.city === '西安' && jumpC.count === '显示 66 / 213 处地点' && jumpC.activePins === beforeRoundTrip.pins && jumpC.activePins === 66 &&
  jumpC.selectedId === 5 && jumpC.pending === null && jumpC.cardVisible && jumpC.cardTitle.includes('秦岭野生动物园') &&
  jumpC.selectedPinCount === 1 && jumpC.selectedPinId === '5' && jumpC.selectedPinClass.includes('is-selected') && jumpC.filtersOpen === false &&
  zoomedTo5(jumpC.zoomCenters),
  JSON.stringify({ before: beforeRoundTrip, after: jumpC }));
check('详情跳转地图流程无 console.error / pageerror', jErrors.length === 0, jErrors.join(' || '));
await jctx.close();

// ———————————————————————— 全站称谓与计数口径（独立上下文） ————————————————————————
const wctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await wctx.addInitScript(freezeNowScript);
await wctx.addInitScript(geoMockScript);
await wctx.addInitScript(mapStubScript);
const wp = await wctx.newPage();
const wErrors = [];
wp.on('console', m => { if (m.type() === 'error') wErrors.push(`[console.error] ${m.text()}`); });
wp.on('pageerror', e => wErrors.push(`[pageerror] ${e.message}`));
const wSettle = async (ms = 150) => wp.waitForTimeout(ms);
const W_OLD = /免费开放景点|付费景点|付费参考景点|免费景点/;
await wp.goto(BASE + '#/home', { waitUntil: 'networkidle' });
await wp.evaluate(() => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    activationDate: '2026-12-01', nickname: '称谓检查', cardPrice: 200, catalogVersion: '2027.3', referenceVersion: '2027.4',
    visits: [
      { id: 'w-visit-201', attractionId: 201, date: '2026-12-18', note: '' },
      { id: 'w-visit-301', attractionId: 301, date: '2026-12-18', note: '' }
    ],
    plans: [{ id: 'w-plan-1', title: '参考地点一日', date: '2026-12-26', note: '', stops: [201, 301] }],
    home: null, myLocation: null
  }));
});
await wp.reload({ waitUntil: 'networkidle' });
await wp.waitForSelector('.home-page');
const wCounts = await wp.evaluate(() => ({
  card: CARD_DATA.attractions.length,
  free: CARD_DATA.freeSpots.length,
  paid: CARD_DATA.paidSpots.length,
  total: CARD_DATA.attractions.length + CARD_DATA.freeSpots.length + CARD_DATA.paidSpots.length,
  cityCounts: [...document.querySelectorAll('.city-tab .city-count')].map(el => parseInt(el.textContent, 10)),
  homeText: document.querySelector('.home-page')?.innerText || '',
  homeHero: document.querySelector('.hero-facts')?.innerText || ''
}));
check('全站数据计数一致：100 年卡 + 56 免费开放地点 + 57 付费参考地点 = 213；首页 hero 与十城翻册只数 100 项年卡',
  wCounts.card === 100 && wCounts.free === 56 && wCounts.paid === 57 && wCounts.total === 213 &&
  wCounts.cityCounts.length === 10 && wCounts.cityCounts.reduce((a, b) => a + b, 0) === 100 &&
  wCounts.homeHero.includes('100') && wCounts.homeHero.includes('项签约权益') && wCounts.homeHero.includes('10') && wCounts.homeHero.includes('座城市'),
  JSON.stringify({ card: wCounts.card, free: wCounts.free, paid: wCounts.paid, total: wCounts.total, cityCounts: wCounts.cityCounts, hero: wCounts.homeHero.replace(/\n/g, ' | ') }));
check('首页可见文本无旧称谓，含「免费开放地点」「付费参考地点」与 56 / 57 / 100 计数',
  !W_OLD.test(wCounts.homeText) && wCounts.homeText.includes('免费开放地点') && wCounts.homeText.includes('付费参考地点') &&
  wCounts.homeText.includes('56 处免费开放地点') && wCounts.homeText.includes('57 处付费参考地点') && wCounts.homeText.includes('100 项年卡权益'),
  wCounts.homeText.replace(/\n/g, ' | ').slice(0, 600));
await wp.evaluate(() => RoamApp.setRoute('benefits'));
await wp.waitForSelector('.ledger-row');
const wBenefits = await wp.evaluate(() => ({
  text: document.querySelector('.page')?.innerText || '',
  rows: document.querySelectorAll('.ledger-row').length,
  main: document.querySelector('.filter-summary-main')?.innerText || '',
  lead: document.querySelector('.page-lead')?.innerText || ''
}));
check('权益页可见文本无旧称谓，含新称谓与 213 / 56 / 57 计数',
  wBenefits.rows === 213 && !W_OLD.test(wBenefits.text) && wBenefits.text.includes('免费开放地点') && wBenefits.text.includes('付费参考地点') &&
  wBenefits.text.includes('100 项年卡权益') && wBenefits.text.includes('56 处免费开放地点') && wBenefits.text.includes('57 处付费参考地点') &&
  wBenefits.main.includes('筛出 213 项'),
  JSON.stringify({ rows: wBenefits.rows, main: wBenefits.main, lead: wBenefits.lead.replace(/\n/g, ' | ') }));
await wp.evaluate(() => RoamApp.setRoute('trips'));
await wp.waitForSelector('.plan-card');
const wTrips = await wp.evaluate(() => ({
  text: document.querySelector('.page')?.innerText || '',
  card: document.querySelector('.plan-card')?.innerText || ''
}));
check('行程页可见文本无旧称谓，行程卡站点使用「免费开放地点」「付费参考地点」',
  !W_OLD.test(wTrips.card) && wTrips.card.includes('免费开放地点') && wTrips.card.includes('付费参考地点') && !W_OLD.test(wTrips.text),
  wTrips.card.replace(/\n/g, ' | ').slice(0, 420));
await wp.evaluate(() => RoamApp.setRoute('me'));
await wp.waitForSelector('#timeline-title');
const wMe = await wp.evaluate(() => ({
  text: document.querySelector('.page')?.innerText || '',
  timeline: document.querySelector('.timeline')?.innerText || '',
  scopePanel: document.querySelector('.scope-panel')?.innerText || '',
  backups: document.querySelector('.backup-notes')?.innerText || ''
}));
check('行囊页可见文本无旧称谓，时间线徽标与权益目录 / 口径含新称谓与 100 + 56 + 57',
  !W_OLD.test(wMe.text) && wMe.timeline.includes('免费开放地点') && wMe.timeline.includes('付费参考地点') &&
  wMe.scopePanel.includes('100 项年卡权益 + 56 处免费开放地点 + 57 处付费参考地点') &&
  wMe.scopePanel.includes('免费开放地点与付费参考地点') &&
  wMe.backups.includes('免费开放地点') && wMe.backups.includes('付费参考地点'),
  JSON.stringify({ timeline: wMe.timeline.replace(/\n/g, ' | ').slice(0, 300), scope: wMe.scopePanel.replace(/\n/g, ' | ').slice(0, 420), backups: wMe.backups.replace(/\n/g, ' | ').slice(0, 300) }));
await wp.evaluate(() => RoamApp.setRoute('map'));
await wp.waitForFunction(() => {
  const l = document.querySelector('#map-loading');
  return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点';
});
await wp.locator('[data-action="map-legend-toggle"]').click(); await wSettle(140);
const wMap = await wp.evaluate(() => ({
  text: document.querySelector('.map-page')?.innerText || '',
  legend: document.querySelector('#map-legend')?.innerText || '',
  count: document.querySelector('#map-count')?.textContent || ''
}));
check('地图页可见文本无旧称谓，图例含「免费开放地点」「付费参考地点」且计数 213',
  !W_OLD.test(wMap.text) && wMap.legend.includes('免费开放地点') && wMap.legend.includes('付费参考地点') && wMap.count === '显示 213 / 213 处地点',
  JSON.stringify({ count: wMap.count, legend: wMap.legend.replace(/\n/g, ' | ') }));
await wp.evaluate(() => RoamApp.openPlanEditor(null));
await wp.waitForSelector('#sheet[open] #plan-editor-form');
await wSettle();
const wEditor = await wp.evaluate(() => ({
  text: document.querySelector('#sheet')?.innerText || '',
  count: document.querySelector('#editor-picker-count')?.textContent || ''
}));
check('行程编辑器可见文本无旧称谓，候选使用「免费开放地点」「付费参考地点」并显示全部 66 处',
  !W_OLD.test(wEditor.text) && wEditor.text.includes('免费开放地点') && wEditor.text.includes('付费参考地点') && wEditor.count === '共 66 处',
  JSON.stringify({ count: wEditor.count, text: wEditor.text.replace(/\n/g, ' | ').slice(0, 520) }));
await wp.keyboard.press('Escape');
await wp.waitForSelector('#sheet', { state: 'hidden' });
await wp.evaluate(() => RoamApp.openAttraction(201));
await wp.waitForSelector('#sheet[open] #log-visit-form');
const wDetail201 = await wp.evaluate(() => document.querySelector('#sheet')?.innerText || '');
check('201 免费开放地点详情可见文本无旧称谓并含「免费开放地点」与开放时间',
  !W_OLD.test(wDetail201) && wDetail201.includes('免费开放地点') && wDetail201.includes('开放时间'),
  wDetail201.replace(/\n/g, ' | ').slice(0, 420));
await wp.keyboard.press('Escape');
await wp.waitForSelector('#sheet', { state: 'hidden' });
await wp.evaluate(() => RoamApp.openAttraction(301));
await wp.waitForSelector('#sheet[open] #log-visit-form');
const wDetail301 = await wp.evaluate(() => document.querySelector('#sheet')?.innerText || '');
check('301 付费参考地点详情可见文本无旧称谓并含「付费参考地点」与开放时间',
  !W_OLD.test(wDetail301) && wDetail301.includes('付费参考地点') && wDetail301.includes('开放时间'),
  wDetail301.replace(/\n/g, ' | ').slice(0, 420));
await wp.keyboard.press('Escape');
await wp.waitForSelector('#sheet', { state: 'hidden' });
const wFirstRouteId = await wp.evaluate(() => CARD_DATA.routes[0].id);
await wp.evaluate((id) => RoamApp.openRouteAdopt(id), wFirstRouteId);
await wp.waitForSelector('#sheet[open] #route-adopt-form');
const wRouteAdopt = await wp.evaluate(() => document.querySelector('#sheet')?.innerText || '');
check('路线采用弹层可见文本无旧称谓', !W_OLD.test(wRouteAdopt) && wRouteAdopt.includes('保存到行程手帖'),
  wRouteAdopt.replace(/\n/g, ' | ').slice(0, 320));
await wp.keyboard.press('Escape');
await wp.waitForSelector('#sheet', { state: 'hidden' });
check('全站称谓与计数流程无 console.error / pageerror', wErrors.length === 0, wErrors.join(' || '));
await wctx.close();

// ———————————————————————— 地图加载态（独立上下文，高德脚本保持加载中） ————————————————————————
const mlctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const mlp = await mlctx.newPage();
const mlErrors = [];
mlp.on('pageerror', e => mlErrors.push(`[pageerror] ${e.message}`));
await mlp.route('https://webapi.amap.com/**', () => { /* 保持请求挂起，停留在地图加载态 */ });
await mlp.goto(BASE + '#/map', { waitUntil: 'domcontentloaded' });
await mlp.waitForSelector('#map-loading:not([hidden])');
const loadingInfo = await mlp.evaluate(() => {
  const l = document.querySelector('#map-loading');
  const seal = l.querySelector('.map-loading-seal');
  const r = l.getBoundingClientRect();
  const sr = seal ? seal.getBoundingClientRect() : null;
  const doc = document.documentElement;
  return { visible: !l.hidden && getComputedStyle(l).display !== 'none' && r.width > 0 && r.height > 0, sealText: seal ? seal.textContent.trim() : '', sealVisible: !!sr && sr.width > 0 && sr.height > 0 && getComputedStyle(seal).display !== 'none', text: l.innerText.trim(), sw: doc.scrollWidth, cw: doc.clientWidth, left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth };
});
check('地图加载态以纸色图版与「图」字印章占位且无横向溢出', loadingInfo.visible && loadingInfo.sealVisible && loadingInfo.sealText === '图' && loadingInfo.text.includes('正在展开地图') && loadingInfo.sw <= loadingInfo.cw + 1 && loadingInfo.left >= 0 && loadingInfo.right <= loadingInfo.vw, JSON.stringify(loadingInfo));
check('地图加载态流程无 pageerror', mlErrors.length === 0, mlErrors.join(' || '));
await mlctx.close();

// ———————————————————————— 详情跳转地图：异步就绪消费 pending 与离开 teardown 清空（独立上下文） ————————————————————————
const jlctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await jlctx.addInitScript(freezeNowScript);
await jlctx.addInitScript(geoMockScript);
await jlctx.addInitScript(mapStubScript);
await jlctx.addInitScript(() => { window.__mapStub.removeAMap(); });
const jlp = await jlctx.newPage();
const jlErrors = [];
jlp.on('console', m => { if (m.type() === 'error') jlErrors.push(`[console.error] ${m.text()}`); });
jlp.on('pageerror', e => jlErrors.push(`[pageerror] ${e.message}`));
let jlAmapRequests = 0;
await jlp.route('https://webapi.amap.com/**', async route => {
  jlAmapRequests += 1;
  await new Promise(resolve => setTimeout(resolve, 700));
  await route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: 'window.__mapStub.installAMap();' });
});
const jlOpenDetail5 = async () => {
  await jlp.waitForSelector('.ledger-row');
  await jlp.locator('.ledger-row[data-id="5"]').click();
  await jlp.waitForSelector('#sheet[open] #log-visit-form');
  await jlp.locator('#sheet .detail-intro .detail-map-btn[data-action="show-on-map"]').click();
};
await jlp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await jlp.waitForSelector('.ledger-row');
await jlOpenDetail5();
await jlp.waitForFunction(() => location.hash === '#/map' && RoamApp.pendingMapAttractionId === 5);
await jlp.waitForSelector('#map-loading:not([hidden])');
const jlLoading = await jlp.evaluate(() => ({
  hash: location.hash, sheetOpen: !!document.querySelector('#sheet')?.open,
  loadingVisible: !!document.querySelector('#map-loading') && !document.querySelector('#map-loading').hidden,
  pending: RoamApp.pendingMapAttractionId, selectedId: RoamApp.mapView.selectedId,
  mode: RoamApp.mapView.mode, maps: window.__mapStub.maps.length,
  cardHidden: document.querySelector('#map-card').hidden
}));
check('详情跳转时地图仍在异步加载：保留 pending=5、显示 loading 占位且不报错', jlLoading.hash === '#/map' && !jlLoading.sheetOpen && jlLoading.loadingVisible && jlLoading.pending === 5 && jlLoading.selectedId === 5 && jlLoading.mode === 'benefits' && jlLoading.maps === 0 && jlLoading.cardHidden === true, JSON.stringify(jlLoading));
await jlp.waitForFunction(() => {
  const l = document.querySelector('#map-loading');
  const card = document.querySelector('#map-card');
  const title = card ? card.querySelector('.map-card-title') : null;
  return l && l.hidden && window.__mapStub.maps.length === 1 && !card.hidden && !!title && title.textContent.includes('秦岭野生动物园') &&
    RoamApp.pendingMapAttractionId === null && RoamApp.mapView.selectedId === 5;
});
await jlp.waitForTimeout(200);
const jlReady = await jlp.evaluate(() => {
  const pins = [...document.querySelectorAll('#map-canvas .map-pin[data-attraction-id]')];
  const selected = pins.filter(p => p.classList.contains('is-selected'));
  return {
    maps: window.__mapStub.maps.length, pending: RoamApp.pendingMapAttractionId, selectedId: RoamApp.mapView.selectedId,
    cardTitle: document.querySelector('#map-card .map-card-title')?.textContent || '',
    selectedPinCount: selected.length, selectedPinId: selected[0] ? selected[0].getAttribute('data-attraction-id') : null,
    selectedPinClass: selected[0] ? selected[0].className : '', activePins: window.__mapStub.activeCounts().benefitPins,
    count: document.querySelector('#map-count')?.textContent || ''
  };
});
check('地图异步就绪后消费 pending：选中 5 号、打开地点卡、图钉 is-selected 且 pending 清空', jlReady.maps === 1 && jlReady.pending === null && jlReady.selectedId === 5 && jlReady.cardTitle.includes('秦岭野生动物园') && jlReady.selectedPinCount === 1 && jlReady.selectedPinId === '5' && jlReady.selectedPinClass.includes('is-selected') && jlReady.activePins === 213 && jlReady.count === '显示 213 / 213 处地点', JSON.stringify(jlReady));
// 再次跳转后立即离开地图：teardown 清空 pending，旧加载回调不建图
await jlp.evaluate(() => window.__mapStub.removeAMap());
await jlp.locator('.spine-nav [data-nav="benefits"]').click();
await jlp.waitForSelector('.ledger-row');
await jlOpenDetail5();
await jlp.waitForFunction(() => location.hash === '#/map' && RoamApp.pendingMapAttractionId === 5);
await jlp.locator('.spine-nav [data-nav="benefits"]').click();
await jlp.waitForSelector('.ledger-row');
await jlp.waitForTimeout(850);
const jlTeardown = await jlp.evaluate(() => ({ route: RoamApp.route, hash: location.hash, pending: RoamApp.pendingMapAttractionId, maps: window.__mapStub.maps.length, destroyed: window.__mapStub.destroyed.length }));
check('离开地图 teardown 清空 pending；加载中的旧回调不创建新地图', jlTeardown.route === 'benefits' && jlTeardown.hash === '#/benefits' && jlTeardown.pending === null && jlTeardown.maps === 1 && jlTeardown.destroyed === 1, JSON.stringify(jlTeardown));
check('异步加载/teardown 流程无 console/page 错误', jlErrors.length === 0, jlErrors.join(' || '));
await jlctx.close();

// ———————————————————————— 详情跳转地图：加载失败保留 pending，重试后消费（独立上下文） ————————————————————————
const jfctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const jfp = await jfctx.newPage();
const jfErrors = [];
jfp.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) jfErrors.push(`[console.error] ${m.text()}`); });
jfp.on('pageerror', e => jfErrors.push(`[pageerror] ${e.message}`));
await jfp.route('https://webapi.amap.com/**', route => route.abort());
await jfp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await jfp.waitForSelector('.ledger-row');
await jfp.locator('.ledger-row[data-id="5"]').click();
await jfp.waitForSelector('#sheet[open] #log-visit-form');
await jfp.locator('#sheet .detail-intro .detail-map-btn').click();
await jfp.waitForSelector('#map-fallback:not([hidden])');
const jfFailed = await jfp.evaluate(() => ({
  hash: location.hash, sheetOpen: !!document.querySelector('#sheet')?.open,
  pending: RoamApp.pendingMapAttractionId, selectedId: RoamApp.mapView.selectedId,
  error: document.querySelector('#map-fallback')?.getAttribute('data-error') || '',
  fallbackText: document.querySelector('#map-fallback')?.innerText || ''
}));
check('地图加载失败时详情跳转仍显示纸色回退面板并保留 pending=5，不报错', jfFailed.hash === '#/map' && !jfFailed.sheetOpen && jfFailed.pending === 5 && jfFailed.selectedId === 5 && jfFailed.error === 'network' && jfFailed.fallbackText.includes('地图暂时没有展开') && jfFailed.fallbackText.includes('重试加载'), JSON.stringify(jfFailed));
await jfp.evaluate(mapStubScript);
await jfp.locator('#map-fallback [data-action="map-retry"]').click();
await jfp.waitForFunction(() => {
  const l = document.querySelector('#map-loading');
  const card = document.querySelector('#map-card');
  const title = card ? card.querySelector('.map-card-title') : null;
  return l && l.hidden && window.__mapStub.maps.length === 1 && !card.hidden && !!title && title.textContent.includes('秦岭野生动物园') &&
    RoamApp.pendingMapAttractionId === null && RoamApp.mapView.selectedId === 5;
});
await jfp.waitForTimeout(180);
const jfRetried = await jfp.evaluate(() => {
  const selected = [...document.querySelectorAll('#map-canvas .map-pin[data-attraction-id].is-selected')];
  return {
    maps: window.__mapStub.maps.length, pending: RoamApp.pendingMapAttractionId, selectedId: RoamApp.mapView.selectedId,
    cardTitle: document.querySelector('#map-card .map-card-title')?.textContent || '',
    selectedPinCount: selected.length, selectedPinId: selected[0] ? selected[0].getAttribute('data-attraction-id') : null,
    fallbackHidden: document.querySelector('#map-fallback')?.hidden === true
  };
});
check('失败后重试就绪消费 pending：选中 5 号、打开地点卡、图钉选中并隐藏回退面板', jfRetried.maps === 1 && jfRetried.pending === null && jfRetried.selectedId === 5 && jfRetried.cardTitle.includes('秦岭野生动物园') && jfRetried.selectedPinCount === 1 && jfRetried.selectedPinId === '5' && jfRetried.fallbackHidden, JSON.stringify(jfRetried));
check('加载失败→重试跳转流程无 pageerror 与非预期的 console.error', jfErrors.length === 0, jfErrors.join(' || '));
await jfctx.close();

// ———————————————————————— 地图回退：未配置（独立上下文） ————————————————————————
const nctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const np = await nctx.newPage();
const nErrors = [];
const nAmap = [];
np.on('console', m => { if (m.type() === 'error') nErrors.push(`[console.error] ${m.text()}`); });
np.on('pageerror', e => nErrors.push(`[pageerror] ${e.message}`));
np.on('request', r => { if (r.url().includes('webapi.amap.com')) nAmap.push(r.url()); });
await np.route('**/assets/map-config.js', route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: 'window.ROAM_MAP_CONFIG = null;' }));
await np.route('https://webapi.amap.com/**', route => route.abort());
await np.goto(BASE + '#/map', { waitUntil: 'networkidle' });
await np.waitForSelector('#map-fallback:not([hidden])');
const nFallback = await np.locator('#map-fallback').innerText();
check('空配置直达地图页显示「高德地图尚未配置」', nFallback.includes('高德地图尚未配置') && nFallback.includes('地图设置') && (await np.locator('#map-fallback [data-action="go-map-settings"]').count()) === 1, nFallback.replace(/\n/g, ' | '));
check('未配置时不请求高德脚本', nAmap.length === 0, nAmap.join(' '));
check('未配置时工具条控件禁用且无 console/page 错误', (await np.locator('#map-search').isDisabled()) && nErrors.length === 0, nErrors.join(' || '));
const nFilterControls = await np.evaluate(() => {
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const panel = document.querySelector('#map-filter-panel');
  const ids = ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable', 'map-filter-month'];
  return { btnExists: !!btn, btnDisabled: !!btn && btn.disabled, panelHidden: !!panel && panel.hidden, selectsDisabled: ids.every((id) => { const el = document.getElementById(id); return !!el && el.disabled; }) };
});
check('未配置时筛选按钮与面板下拉禁用且面板保持收起', nFilterControls.btnExists && nFilterControls.btnDisabled && nFilterControls.panelHidden && nFilterControls.selectsDisabled, JSON.stringify(nFilterControls));
check('未配置时右下角「我的位置」「设置家」禁用、家菜单隐藏且无地点提示栏/归因行', (await np.locator('[data-action="map-locate"]').isDisabled()) && (await np.locator('[data-action="map-home-menu"]').isDisabled()) && (await np.locator('#map-home-menu').isHidden()) && (await np.locator('#map-pickbar').count()) === 0 && (await np.locator('.map-attribution').count()) === 0);
const nFallbackCard = await np.evaluate(() => {
  const wrap = document.querySelector('#map-fallback'); const card = wrap.querySelector('.map-fallback-card'); const seal = wrap.querySelector('.map-fallback-seal'); const doc = document.documentElement;
  if (!card) return { card: false };
  const r = card.getBoundingClientRect(); const sr = seal ? seal.getBoundingClientRect() : null;
  return { card: true, sealText: seal ? seal.textContent.trim() : '', sealVisible: !!sr && sr.width > 0 && sr.height > 0, sw: card.scrollWidth, cw: card.clientWidth, left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, docSW: doc.scrollWidth, docCW: doc.clientWidth, bg: getComputedStyle(card).backgroundColor };
});
check('未配置回退为纸色图版 + 印章卡片且不横向溢出', nFallbackCard.card && nFallbackCard.sealText === '图' && nFallbackCard.sealVisible && nFallbackCard.sw <= nFallbackCard.cw + 1 && nFallbackCard.left >= 0 && nFallbackCard.right <= nFallbackCard.vw && nFallbackCard.docSW <= nFallbackCard.docCW + 1 && nFallbackCard.bg === 'rgb(251, 246, 234)', JSON.stringify(nFallbackCard));
await screenshotRetry(np, { path: path.join(SHOTS, 'desktop-map-fallback.png'), fullPage: false });
await np.locator('#map-fallback [data-action="go-map-settings"]').click();
await np.waitForFunction(() => location.hash === '#/me' && document.activeElement && document.activeElement.id === 'map-key');
check('回退面板「去地图设置」到我的行囊并聚焦 Key 输入', (await np.evaluate(() => location.hash)) === '#/me' && (await np.evaluate(() => document.activeElement.id)) === 'map-key');
const nStatus = await np.evaluate(() => ({ source: document.querySelector('#map-settings-status')?.getAttribute('data-source'), text: document.querySelector('#map-settings-status')?.textContent, overlay: !!document.querySelector('#me-map-settings') }));
check('地图设置显示未配置来源', nStatus.source === 'none' && nStatus.text.includes('未配置') && nStatus.overlay, JSON.stringify(nStatus));
check('设置页无 console.error / pageerror', nErrors.length === 0, nErrors.join(' || '));
// 未配置地图时从详情跳转：进入地图回退、保留 pending、离开时 teardown 清空
await np.locator('.spine-nav [data-nav="benefits"]').click();
await np.waitForSelector('.ledger-row');
await np.locator('.ledger-row[data-id="5"]').click();
await np.waitForSelector('#sheet[open] #log-visit-form');
await np.locator('#sheet .detail-intro .detail-map-btn[data-action="show-on-map"]').click();
await np.waitForSelector('#map-fallback:not([hidden])');
const nMissingJump = await np.evaluate(() => ({
  hash: location.hash, sheetOpen: !!document.querySelector('#sheet')?.open,
  pending: RoamApp.pendingMapAttractionId, selectedId: RoamApp.mapView.selectedId,
  error: document.querySelector('#map-fallback')?.getAttribute('data-error') || '',
  text: document.querySelector('#map-fallback')?.innerText || ''
}));
check('未配置地图时详情跳转仍进入地图回退并保留 pending=5、不发高德请求不报错', nMissingJump.hash === '#/map' && !nMissingJump.sheetOpen && nMissingJump.pending === 5 && nMissingJump.selectedId === 5 && nMissingJump.error === 'missing' && nMissingJump.text.includes('高德地图尚未配置') && nAmap.length === 0 && nErrors.length === 0, JSON.stringify(nMissingJump));
await np.locator('.spine-nav [data-nav="benefits"]').click();
await np.waitForSelector('.ledger-row');
const nMissingCleared = await np.evaluate(() => ({ route: RoamApp.route, hash: location.hash, pending: RoamApp.pendingMapAttractionId }));
check('离开未配置/加载中的地图路由 teardown 清空 pending', nMissingCleared.route === 'benefits' && nMissingCleared.hash === '#/benefits' && nMissingCleared.pending === null, JSON.stringify(nMissingCleared));
await nctx.close();

// ———————————————————————— 地图回退：加载失败、重试与离线（独立上下文） ————————————————————————
const ectx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const ep = await ectx.newPage();
const eErrors = [];
ep.on('pageerror', e => eErrors.push(`[pageerror] ${e.message}`));
await ep.route('https://webapi.amap.com/**', route => route.abort());
await ep.goto(BASE + '#/map', { waitUntil: 'domcontentloaded' });
await ep.waitForSelector('#map-fallback:not([hidden])');
const eFallback = await ep.locator('#map-fallback').innerText();
check('高德脚本加载失败显示回退面板与重试按钮', eFallback.includes('地图暂时没有展开') && eFallback.includes('重试加载') && eFallback.includes('不影响清单、打卡与行程') && (await ep.locator('#map-fallback').getAttribute('data-error')) === 'network', eFallback.replace(/\n/g, ' | '));
const eFallbackCard = await ep.evaluate(() => {
  const wrap = document.querySelector('#map-fallback'); const card = wrap.querySelector('.map-fallback-card'); const seal = wrap.querySelector('.map-fallback-seal'); const doc = document.documentElement;
  if (!card) return { card: false };
  const r = card.getBoundingClientRect(); const sr = seal ? seal.getBoundingClientRect() : null;
  return { card: true, sealText: seal ? seal.textContent.trim() : '', sealVisible: !!sr && sr.width > 0 && sr.height > 0, sw: card.scrollWidth, cw: card.clientWidth, left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, docSW: doc.scrollWidth, docCW: doc.clientWidth };
});
check('加载失败回退使用 .map-fallback-card 与印章且不横向溢出', eFallbackCard.card && eFallbackCard.sealText === '图' && eFallbackCard.sealVisible && eFallbackCard.sw <= eFallbackCard.cw + 1 && eFallbackCard.left >= 0 && eFallbackCard.right <= eFallbackCard.vw && eFallbackCard.docSW <= eFallbackCard.docCW + 1, JSON.stringify(eFallbackCard));
await ep.evaluate(mapStubScript);
await ep.locator('#map-fallback [data-action="map-retry"]').click();
await ep.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
await ep.waitForTimeout(150);
check('点击重试后地图恢复并显示 213 点与 18 环边界', (await ep.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 213 && (await ep.evaluate(() => window.__mapStub.activeCounts().polygons)) === 18 && (await ep.locator('#map-fallback').isHidden()));
check('失败脚本已被移除', (await ep.locator('script[data-roam-amap]').count()) === 0);
await ep.locator('.spine-nav [data-nav="benefits"]').click();
await ep.waitForSelector('.ledger-row');
check('离开地图销毁实例并移除 is-map-route（回退上下文）', await ep.evaluate(() => window.__mapStub.destroyed.length === 1 && window.__mapStub.activeCounts().markers === 0 && window.__mapStub.activeCounts().polygons === 0 && !document.body.classList.contains('is-map-route')));
await ep.locator('.spine-nav [data-nav="map"]').click();
await ep.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 2 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
check('再次进入地图复用已加载 AMap 并新建 1 个实例（边界重建 18 环）', (await ep.evaluate(() => window.__mapStub.maps.length)) === 2 && (await ep.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 213 && (await ep.evaluate(() => window.__mapStub.activeCounts().polygons)) === 18);
// 离线：移除 AMap，断网后重新进入地图
await ep.locator('.spine-nav [data-nav="benefits"]').click();
await ep.waitForSelector('.ledger-row');
await ep.evaluate(() => window.__mapStub.removeAMap());
await ectx.setOffline(true);
await ep.evaluate(() => RoamApp.setRoute('map'));
await ep.waitForSelector('#map-fallback:not([hidden])');
const offFallback = await ep.locator('#map-fallback').innerText();
check('离线重新进入显示离线原因与重试按钮', (await ep.locator('#map-fallback').getAttribute('data-error')) === 'offline' && offFallback.includes('离线时无法显示高德底图') && offFallback.includes('重试加载') && offFallback.includes('不影响清单、打卡与行程'), offFallback.replace(/\n/g, ' | '));
const offFallbackCard = await ep.evaluate(() => {
  const wrap = document.querySelector('#map-fallback'); const card = wrap.querySelector('.map-fallback-card'); const seal = wrap.querySelector('.map-fallback-seal'); const doc = document.documentElement;
  if (!card) return { card: false };
  const r = card.getBoundingClientRect(); const sr = seal ? seal.getBoundingClientRect() : null;
  return { card: true, sealText: seal ? seal.textContent.trim() : '', sealVisible: !!sr && sr.width > 0 && sr.height > 0, sw: card.scrollWidth, cw: card.clientWidth, left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, docSW: doc.scrollWidth, docCW: doc.clientWidth };
});
check('离线回退仍使用 .map-fallback-card 与印章且不横向溢出', offFallbackCard.card && offFallbackCard.sealText === '图' && offFallbackCard.sealVisible && offFallbackCard.sw <= offFallbackCard.cw + 1 && offFallbackCard.left >= 0 && offFallbackCard.right <= offFallbackCard.vw && offFallbackCard.docSW <= offFallbackCard.docCW + 1, JSON.stringify(offFallbackCard));
await ep.locator('.spine-nav [data-nav="benefits"]').click();
await ep.waitForSelector('.ledger-row');
check('离线时其余页面仍可正常使用', (await ep.locator('.ledger-row').count()) === 213);
await ep.locator('.spine-nav [data-nav="map"]').click();
await ep.waitForFunction(() => { const f = document.querySelector('#map-fallback'); return f && !f.hidden && f.getAttribute('data-error') === 'offline'; });
await ectx.setOffline(false);
await ep.evaluate(() => window.__mapStub.installAMap());
await ep.locator('#map-fallback [data-action="map-retry"]').click();
await ep.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub.maps.length === 3 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
check('恢复在线后重试可重新出图并重建 18 环边界', (await ep.evaluate(() => window.__mapStub.activeCounts().benefitPins)) === 213 && (await ep.evaluate(() => window.__mapStub.activeCounts().polygons)) === 18 && (await ep.locator('#map-fallback').isHidden()));
check('回退/重试流程无 pageerror', eErrors.length === 0, eErrors.join(' || '));
await ectx.close();

// ———————————————————————— 第三轮 UX 补全：记一笔选择器（独立上下文） ————————————————————————
const uxctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await uxctx.addInitScript(freezeNowScript);
await uxctx.addInitScript(geoMockScript);
const uxp = await uxctx.newPage();
const uxErrors = [];
uxp.on('console', m => { if (m.type() === 'error') uxErrors.push(`[console.error] ${m.text()}`); });
uxp.on('pageerror', e => uxErrors.push(`[pageerror] ${e.message}`));
await uxp.goto(BASE, { waitUntil: 'networkidle' });
await uxp.waitForSelector('.home-page');
await uxp.waitForTimeout(150);

// —— 记一笔：首页入口、默认视图、搜索与切换详情 ——
const uxHeroBtn = await uxp.evaluate(() => {
  const heroBtn = document.querySelector('.hero-actions [data-action="open-quick-log"]');
  const guideBtn = document.querySelector('.onboarding [data-action="open-quick-log"]');
  return {
    heroExists: !!heroBtn,
    guideExists: !!guideBtn,
    text: guideBtn ? guideBtn.innerText.trim() : '',
    oldAction: document.querySelectorAll('[data-action="open-first-pick"]').length,
    pickRows: document.querySelectorAll('.picks .pick-row').length
  };
});
check('记一笔：首页空态隐藏 hero 按钮，引导卡提供「记下今天这一笔」入口（data-action 为 open-quick-log，移除 open-first-pick）', !uxHeroBtn.heroExists && uxHeroBtn.guideExists && uxHeroBtn.text === '记下今天这一笔' && uxHeroBtn.oldAction === 0 && uxHeroBtn.pickRows === 5, JSON.stringify(uxHeroBtn));

await uxp.locator('.onboarding [data-action="open-quick-log"]').click();
await uxp.waitForSelector('#sheet[open] #quick-log-search');
await uxp.waitForTimeout(100);
const uxOpen = await uxp.evaluate(() => {
  const search = document.querySelector('#quick-log-search');
  const sheet = document.querySelector('#sheet');
  return {
    open: !!(sheet && sheet.open),
    title: document.querySelector('#sheet-title')?.textContent.trim() || '',
    kicker: document.querySelector('#sheet .sheet-kicker')?.textContent.trim() || '',
    sub: document.querySelector('#sheet .sheet-sub')?.textContent.trim() || '',
    searchFocused: document.activeElement === search,
    searchType: search ? search.getAttribute('type') : '',
    autocomplete: search ? search.getAttribute('autocomplete') : '',
    placeholder: search ? search.getAttribute('placeholder') : '',
    logForm: document.querySelectorAll('#log-visit-form').length,
    hasResultsBox: !!document.querySelector('#quick-log-results'),
    hasClose: !!document.querySelector('#sheet .sheet-close'),
    pickRows: document.querySelectorAll('.picks .pick-row').length
  };
});
check('记一笔：点首页按钮打开「记一笔」弹层并聚焦搜索框，不直接打开详情/记录表单', uxOpen.open && uxOpen.title === '记一笔' && uxOpen.kicker === '第 03 册 · 权益台账' && uxOpen.sub === '选一处今天去过的地方，接着记入园或到访。' && uxOpen.searchFocused && uxOpen.searchType === 'search' && uxOpen.autocomplete === 'off' && uxOpen.placeholder === '搜地点、城市或标签' && uxOpen.logForm === 0 && uxOpen.hasResultsBox && uxOpen.hasClose, JSON.stringify(uxOpen));

const uxDefault = await uxp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const byId = {};
  all.forEach(a => { byId[a.id] = a; });
  const month = R.monthOfISO(R.todayISO());
  const visits = window.RoamApp.state.visits;
  const cards = data.attractions.filter(a => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1 && !R.usageOf(a, visits).exhausted)
    .sort((a, b) => (((R.usageOf(b, visits).remaining || 0) * b.gatePrice) - ((R.usageOf(a, visits).remaining || 0) * a.gatePrice)) || (b.gatePrice - a.gatePrice) || (a.id - b.id));
  const refs = (data.freeSpots || []).concat(data.paidSpots || []).filter(a => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1).sort((a, b) => a.id - b.id);
  const expectedIds = cards.concat(refs).slice(0, 5).map(a => a.id);
  const items = [...document.querySelectorAll('#quick-log-results .quick-log-item')];
  const ids = items.map(el => Number(el.getAttribute('data-id')));
  return {
    month,
    count: items.length,
    ids,
    expectedIds,
    allKnown: ids.every(id => !!byId[id]),
    allSuitable: ids.every(id => byId[id] && Array.isArray(byId[id].bestMonths) && byId[id].bestMonths.indexOf(month) !== -1),
    exhaustedCards: ids.filter(id => id <= 100).filter(id => { const a = byId[id]; const u = R.usageOf(a, visits); return u.limit === u.used; }),
    refBeforeCard: ids.some((id, i) => id > 100 && ids.slice(i + 1).some(x => x <= 100)),
    monthHeading: document.querySelector('#quick-log-results .quick-log-heading')?.textContent.trim() || '',
    nearbyBtn: document.querySelector('#quick-log-results [data-action="quick-log-nearby"]')?.innerText.trim() || '',
    nearbyItems: document.querySelectorAll('#quick-log-nearby-results .quick-log-item').length,
    nearbyText: document.querySelector('#quick-log-results .quick-log-nearby')?.innerText || '',
    picks: document.querySelectorAll('.picks .pick-row').length
  };
});
check('记一笔：默认「本月可去」恰 5 项、均查得且适宜 12 月、无已用尽年卡、参考地点排在年卡之后', uxDefault.month === 12 && uxDefault.count === 5 && JSON.stringify(uxDefault.ids) === JSON.stringify(uxDefault.expectedIds) && uxDefault.allKnown && uxDefault.allSuitable && uxDefault.exhaustedCards.length === 0 && !uxDefault.refBeforeCard && uxDefault.picks === 5, JSON.stringify({ month: uxDefault.month, count: uxDefault.count, ids: uxDefault.ids, expectedIds: uxDefault.expectedIds, exhausted: uxDefault.exhaustedCards, refBeforeCard: uxDefault.refBeforeCard, picks: uxDefault.picks }));
check('记一笔：默认视图含「本月可去」与「离我最近」区（按钮、说明、状态区），未定位时不展示附近结果', uxDefault.monthHeading === '本月可去' && uxDefault.nearbyBtn.includes('用当前位置找最近') && uxDefault.nearbyText.includes('离我最近') && uxDefault.nearbyText.includes('直线距离') && uxDefault.nearbyText.includes('不会保存') && uxDefault.nearbyItems === 0, JSON.stringify({ monthHeading: uxDefault.monthHeading, nearbyBtn: uxDefault.nearbyBtn, nearbyItems: uxDefault.nearbyItems }));

await uxp.fill('#quick-log-search', '陕西历史博物馆');
await uxp.waitForTimeout(100);
const uxSearch = await uxp.evaluate(() => {
  const items = [...document.querySelectorAll('#quick-log-results .quick-log-item')];
  return {
    count: items.length,
    text: items.map(el => el.innerText.replace(/\s+/g, ' ')).join(' | '),
    focused: document.activeElement === document.querySelector('#quick-log-search')
  };
});
check('记一笔：搜索「陕西历史博物馆」仅 1 项并标注「免费开放地点」，输入不丢焦点', uxSearch.count === 1 && uxSearch.text.includes('陕西历史博物馆') && uxSearch.text.includes('免费开放地点') && uxSearch.focused, JSON.stringify(uxSearch));

await uxp.locator('#quick-log-results .quick-log-item').first().click();
await uxp.waitForSelector('#sheet[open] #log-visit-form');
await uxp.waitForTimeout(100);
const uxDetail = await uxp.evaluate(() => {
  const form = document.querySelector('#log-visit-form');
  const r = form ? form.getBoundingClientRect() : null;
  const body = document.querySelector('.sheet-body');
  return {
    title: document.querySelector('#sheet-title')?.textContent.trim() || '',
    formVisible: !!r && r.width > 0 && r.height > 0,
    scrollTop: body ? body.scrollTop : -1,
    sheetOpen: !!document.querySelector('#sheet')?.open,
    quickLogGone: !document.querySelector('#quick-log-search')
  };
});
check('记一笔：选中搜索结果后切到景点详情（标题正确、表单可见、内容滚动在顶部）', uxDetail.sheetOpen && uxDetail.quickLogGone && uxDetail.title === '陕西历史博物馆' && uxDetail.formVisible && uxDetail.scrollTop === 0, JSON.stringify(uxDetail));

await uxp.keyboard.press('Escape');
await uxp.waitForSelector('#sheet', { state: 'hidden' });
await uxp.waitForTimeout(80);
const uxFocusBack = await uxp.evaluate(() => {
  const btn = document.querySelector('.onboarding [data-action="open-quick-log"]');
  return { activeIsTrigger: document.activeElement === btn, activeTag: document.activeElement ? document.activeElement.tagName : '' };
});
check('记一笔：Esc 关闭详情后焦点回到首页引导触发按钮', uxFocusBack.activeIsTrigger, JSON.stringify(uxFocusBack));

// —— 可记录性：已用尽年卡不出现在搜索/本月 ——
const uxExhaust = await uxp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const today = R.todayISO();
  const month = R.monthOfISO(today);
  const cands = data.attractions.filter(a => a.cardPrice === 0 && Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1 && a.limit >= 1);
  for (let i = 0; i < cands.length; i += 1) {
    const a = cands[i];
    const hits = R.filterAttractions(all, { query: a.name }, []).filter(x => R.isFreeSpot(x) || R.isPaidSpot(x) || !R.usageOf(x, []).exhausted);
    if (hits.length === 1 && hits[0].id === a.id) {
      const visits = [];
      for (let n = 0; n < a.limit; n += 1) visits.push({ id: 'v-exhaust-' + a.id + '-' + n, attractionId: a.id, date: today, note: '' });
      const st = { activationDate: null, nickname: '', cardPrice: 200, visits: visits, plans: [], home: null, myLocation: null, catalogVersion: data.meta.catalogVersion, referenceVersion: data.meta.referenceVersion };
      localStorage.setItem('guanzhong-roam-v1', JSON.stringify(st));
      return { id: a.id, name: a.name, limit: a.limit, month: month, today: today };
    }
  }
  return null;
});
check('可记录性：页面内找到可构造的 12 月 cardPrice=0 年卡权益并写足次数', !!uxExhaust && uxExhaust.month === 12 && uxExhaust.limit >= 1, JSON.stringify(uxExhaust));
await uxp.reload({ waitUntil: 'networkidle' });
await uxp.waitForSelector('.home-page');
await uxp.waitForTimeout(150);
await uxp.locator('.hero-actions [data-action="open-quick-log"]').click();
await uxp.waitForSelector('#sheet[open] #quick-log-search');
await uxp.waitForTimeout(100);
const uxAfterReload = await uxp.evaluate(() => ({
  visits: window.RoamApp.state.visits.length,
  monthIds: [...document.querySelectorAll('#quick-log-month-list .quick-log-item')].map(el => Number(el.getAttribute('data-id'))),
  allCount: document.querySelectorAll('#quick-log-results .quick-log-item').length
}));
check('可记录性：重载后已用尽年卡不出现在默认「本月可去」，默认仍为 5 项', !!uxExhaust && uxAfterReload.visits === uxExhaust.limit && uxAfterReload.monthIds.length === 5 && uxAfterReload.allCount === 5 && uxAfterReload.monthIds.indexOf(uxExhaust.id) === -1, JSON.stringify(uxAfterReload));

await uxp.fill('#quick-log-search', uxExhaust ? uxExhaust.name : '');
await uxp.waitForTimeout(100);
const uxExhaustSearch = await uxp.evaluate(() => {
  const res = document.querySelector('#quick-log-results');
  const clearBtn = document.querySelector('#quick-log-results [data-action="quick-log-clear"]');
  const r = clearBtn ? clearBtn.getBoundingClientRect() : null;
  return {
    items: document.querySelectorAll('#quick-log-results .quick-log-item').length,
    empty: !!document.querySelector('#quick-log-results .empty-state'),
    clearBtn: !!clearBtn,
    clearVisible: !!r && r.width > 0 && r.height > 0,
    text: res ? res.innerText.replace(/\s+/g, ' ') : ''
  };
});
check('可记录性：已用尽年卡在搜索中无结果，并出现空态与「清空搜索」按钮', uxExhaustSearch.items === 0 && uxExhaustSearch.empty && uxExhaustSearch.clearBtn && uxExhaustSearch.clearVisible, JSON.stringify(uxExhaustSearch));

await uxp.locator('#quick-log-results [data-action="quick-log-clear"]').click();
await uxp.waitForTimeout(100);
const uxCleared = await uxp.evaluate(() => ({
  value: document.querySelector('#quick-log-search')?.value,
  focused: document.activeElement === document.querySelector('#quick-log-search'),
  items: document.querySelectorAll('#quick-log-results .quick-log-item').length,
  ids: [...document.querySelectorAll('#quick-log-results .quick-log-item')].map(el => Number(el.getAttribute('data-id'))),
  monthHeading: document.querySelector('#quick-log-results .quick-log-heading')?.textContent.trim() || ''
}));
check('可记录性：点「清空搜索」后输入框清空、焦点回搜索框并恢复默认 5 项（仍排除已用尽项）', uxCleared.value === '' && uxCleared.focused && uxCleared.items === 5 && uxCleared.monthHeading === '本月可去' && !!uxExhaust && uxCleared.ids.indexOf(uxExhaust.id) === -1, JSON.stringify(uxCleared));

const uxRef201 = await uxp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const a = all.find(x => x.id === 201);
  return a ? { id: a.id, name: a.name, type: R.isFreeSpot(a) ? 'freeOpen' : (R.isPaidSpot(a) ? 'paid' : 'card') } : null;
});
await uxp.fill('#quick-log-search', uxRef201 ? uxRef201.name : '201');
await uxp.waitForTimeout(100);
const uxRef201List = await uxp.evaluate(() => {
  const items = [...document.querySelectorAll('#quick-log-results .quick-log-item')];
  return { count: items.length, ids: items.map(el => Number(el.getAttribute('data-id'))) };
});
await uxp.locator('#quick-log-results .quick-log-item[data-id="201"]').click();
await uxp.waitForSelector('#sheet[open] #log-visit-form');
await uxp.waitForTimeout(80);
const uxRef201Detail = await uxp.evaluate(() => {
  const form = document.querySelector('#log-visit-form');
  const r = form ? form.getBoundingClientRect() : null;
  return { title: document.querySelector('#sheet-title')?.textContent.trim() || '', formVisible: !!r && r.width > 0 && r.height > 0 };
});
check('可记录性：同页搜索参考地点 201 仍可打开详情与到访表单', !!uxRef201 && uxRef201List.ids.indexOf(201) !== -1 && uxRef201Detail.title === uxRef201.name && uxRef201Detail.formVisible, JSON.stringify({ ref: uxRef201, list: uxRef201List, detail: uxRef201Detail }));

// —— 定位：成功 / 关闭丢弃 / 错误码 / 不支持 / 过时回调 ——
await uxp.keyboard.press('Escape');
await uxp.waitForSelector('#sheet', { state: 'hidden' });
await uxp.evaluate(() => { window.__geoMock.mode = 'success'; window.__geoMock.calls = 0; });
await uxp.locator('.hero-actions [data-action="open-quick-log"]').click();
await uxp.waitForSelector('#sheet[open] #quick-log-nearby-btn');
await uxp.locator('#quick-log-nearby-btn').click();
await uxp.waitForSelector('#quick-log-nearby-results .quick-log-item');
await uxp.waitForTimeout(120);
const uxNearby = await uxp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const visits = window.RoamApp.state.visits;
  const recordable = all.filter(a => R.isFreeSpot(a) || R.isPaidSpot(a) || !R.usageOf(a, visits).exhausted);
  const point = R.wgs84ToGcj02({ lng: window.__geoMock.lng, lat: window.__geoMock.lat });
  const coords = window.ROAM_COORDS || {};
  const expected = recordable.map(a => {
    const c = coords[String(a.id)];
    if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number') return null;
    const km = R.distanceKm(point, { lng: c.lng, lat: c.lat });
    if (km == null) return null;
    return { id: a.id, km: km, label: '约 ' + R.formatDistance(km, false) };
  }).filter(Boolean).sort((x, y) => (x.km - y.km) || (x.id - y.id)).slice(0, 5);
  const items = [...document.querySelectorAll('#quick-log-nearby-results .quick-log-item')];
  const parsed = items.map(el => {
    const t = el.innerText.replace(/\s+/g, ' ');
    const m = /约\s*([\d.]+)\s*km/.exec(t);
    return { id: Number(el.getAttribute('data-id')), text: t, km: m ? parseFloat(m[1]) : null };
  });
  return {
    expected, parsed, count: items.length,
    calls: window.__geoMock.calls,
    lastOptions: window.__geoMock.lastOptions,
    status: (document.querySelector('#quick-log-nearby-status')?.textContent || '').trim(),
    btnDisabled: document.querySelector('#quick-log-nearby-btn')?.disabled
  };
});
const uxNearbyTextOk = uxNearby.parsed.length === uxNearby.expected.length && uxNearby.parsed.every((p, i) => p.text.includes('约 ') && p.text.includes('km') && p.text.includes(uxNearby.expected[i].label));
const uxNearbyOrderOk = uxNearby.parsed.map(p => p.id).join(',') === uxNearby.expected.map(e => e.id).join(',');
const uxNearbyAsc = uxNearby.parsed.every((p, i) => i === 0 || (p.km != null && uxNearby.parsed[i - 1].km != null && p.km >= uxNearby.parsed[i - 1].km - 1e-9));
check('记一笔：定位成功后附近最多 5 项、均含「约 X km」、距离升序且与坐标计算一致，状态区播报数量', uxNearby.count > 0 && uxNearby.count <= 5 && uxNearby.count === uxNearby.expected.length && uxNearbyTextOk && uxNearbyOrderOk && uxNearbyAsc && uxNearby.status === '已按当前位置列出 ' + uxNearby.count + ' 处' && !!uxNearby.lastOptions && uxNearby.lastOptions.timeout === 10000 && uxNearby.lastOptions.maximumAge === 0 && uxNearby.lastOptions.enableHighAccuracy === false && uxNearby.btnDisabled === false, JSON.stringify(uxNearby));

await uxp.keyboard.press('Escape');
await uxp.waitForSelector('#sheet', { state: 'hidden' });
await uxp.locator('.hero-actions [data-action="open-quick-log"]').click();
await uxp.waitForSelector('#sheet[open] #quick-log-nearby-btn');
await uxp.waitForTimeout(100);
const uxReopened = await uxp.evaluate(() => ({
  nearbyItems: document.querySelectorAll('#quick-log-nearby-results .quick-log-item').length,
  monthItems: document.querySelectorAll('#quick-log-month-list .quick-log-item').length,
  btnText: document.querySelector('#quick-log-nearby-btn')?.innerText.trim() || '',
  stateHasNearby: Object.keys(window.RoamApp.state).some(k => /nearby/i.test(k)),
  stored: String(localStorage.getItem('guanzhong-roam-v1') || '')
}));
check('记一笔：关闭重开后不保留附近结果（仅内存，不写入 state 与 localStorage）', uxReopened.nearbyItems === 0 && uxReopened.monthItems === 5 && uxReopened.btnText.includes('用当前位置找最近') && !uxReopened.stateHasNearby && uxReopened.stored.indexOf('nearby') === -1, JSON.stringify({ nearbyItems: uxReopened.nearbyItems, monthItems: uxReopened.monthItems, btnText: uxReopened.btnText, stateHasNearby: uxReopened.stateHasNearby, storedLen: uxReopened.stored.length }));

await uxp.evaluate(() => { window.__geoMock.mode = 'error'; window.__geoMock.code = 1; });
await uxp.locator('#quick-log-nearby-btn').click();
await uxp.waitForFunction(() => (document.querySelector('#quick-log-nearby-status')?.textContent || '').indexOf('权限被拒绝') !== -1);
await uxp.waitForTimeout(60);
const uxGeoErr = await uxp.evaluate(() => ({
  status: (document.querySelector('#quick-log-nearby-status')?.textContent || '').trim(),
  btnText: document.querySelector('#quick-log-nearby-btn')?.innerText.trim() || '',
  btnDisabled: document.querySelector('#quick-log-nearby-btn')?.disabled,
  nearbyItems: document.querySelectorAll('#quick-log-nearby-results .quick-log-item').length,
  monthItems: document.querySelectorAll('#quick-log-month-list .quick-log-item').length
}));
check('记一笔：定位权限被拒绝（code=1）显示明确提示，按钮可重试且保留本月可去', uxGeoErr.status === '定位权限被拒绝，请在浏览器地址栏允许定位后再试。' && uxGeoErr.btnText.includes('用当前位置找最近') && uxGeoErr.btnDisabled === false && uxGeoErr.nearbyItems === 0 && uxGeoErr.monthItems === 5, JSON.stringify(uxGeoErr));

const uxErrExpect = { 2: '暂时无法获取位置，请稍后再试。', 3: '定位超时，请重试，或直接用搜索。', 9: '定位失败，请用搜索或本月可去。' };
const uxErrSeen = {};
for (const code of ['2', '3', '9']) {
  await uxp.evaluate((c) => { window.__geoMock.mode = 'error'; window.__geoMock.code = Number(c); }, code);
  await uxp.locator('#quick-log-nearby-btn').click();
  await uxp.waitForFunction((exp) => (document.querySelector('#quick-log-nearby-status')?.textContent || '').trim() === exp, uxErrExpect[code]);
  uxErrSeen[code] = await uxp.evaluate(() => (document.querySelector('#quick-log-nearby-status')?.textContent || '').trim());
}
check('记一笔：定位失败按错误码映射提示（2 / 3 / 其他）', uxErrSeen[2] === uxErrExpect[2] && uxErrSeen[3] === uxErrExpect[3] && uxErrSeen[9] === uxErrExpect[9], JSON.stringify(uxErrSeen));

await uxp.evaluate(() => { window.__geoMock.mode = 'missing'; });
await uxp.locator('#quick-log-nearby-btn').click();
await uxp.waitForTimeout(120);
const uxGeoMissing = await uxp.evaluate(() => ({
  status: (document.querySelector('#quick-log-nearby-status')?.textContent || '').trim(),
  btnDisabled: document.querySelector('#quick-log-nearby-btn')?.disabled,
  monthItems: document.querySelectorAll('#quick-log-month-list .quick-log-item').length
}));
check('记一笔：浏览器不支持定位时禁用按钮并提示「不支持定位」，本月可去保留', uxGeoMissing.btnDisabled === true && uxGeoMissing.status === '当前浏览器不支持定位，请用搜索或本月可去。' && uxGeoMissing.monthItems === 5, JSON.stringify(uxGeoMissing));

await uxp.keyboard.press('Escape');
await uxp.waitForSelector('#sheet', { state: 'hidden' });
await uxp.evaluate(() => { window.__geoMock.mode = 'pending'; window.__geoMock.pending = null; });
await uxp.locator('.hero-actions [data-action="open-quick-log"]').click();
await uxp.waitForSelector('#sheet[open] #quick-log-nearby-btn');
await uxp.locator('#quick-log-nearby-btn').click();
await uxp.waitForTimeout(80);
const uxLocating = await uxp.evaluate(() => {
  const status = document.querySelector('#quick-log-nearby-status');
  const cs = status ? getComputedStyle(status) : null;
  return {
    disabled: document.querySelector('#quick-log-nearby-btn')?.disabled,
    text: document.querySelector('#quick-log-nearby-btn')?.innerText.trim() || '',
    pending: !!window.__geoMock.pending,
    statusText: (status?.textContent || '').trim(),
    focusedStatus: document.activeElement === status,
    outlineStyle: cs ? cs.outlineStyle : '',
    outlineWidth: cs ? parseFloat(cs.outlineWidth) : 0,
    nearbyItems: document.querySelectorAll('#quick-log-nearby-results .quick-log-item').length
  };
});
check('记一笔：指针点击定位后按钮禁用并显示「正在定位…」，焦点状态节点有非空可访问文本与可见焦点轮廓', uxLocating.disabled === true && uxLocating.text.includes('正在定位') && uxLocating.pending && uxLocating.statusText === '正在定位…' && uxLocating.focusedStatus && uxLocating.outlineStyle !== 'none' && uxLocating.outlineWidth >= 1 && uxLocating.nearbyItems === 0, JSON.stringify(uxLocating));

await uxp.keyboard.press('Escape');
await uxp.waitForSelector('#sheet', { state: 'hidden' });
await uxp.locator('.hero-actions [data-action="open-quick-log"]').click();
await uxp.waitForSelector('#sheet[open] #quick-log-nearby-btn');
await uxp.evaluate(() => {
  const p = window.__geoMock.pending;
  window.__geoMock.pending = null;
  if (p) p.ok({ coords: { longitude: window.__geoMock.lng, latitude: window.__geoMock.lat, accuracy: 12 } });
});
await uxp.waitForTimeout(140);
const uxStale = await uxp.evaluate(() => ({
  nearbyItems: document.querySelectorAll('#quick-log-nearby-results .quick-log-item').length,
  btnDisabled: document.querySelector('#quick-log-nearby-btn')?.disabled,
  btnText: document.querySelector('#quick-log-nearby-btn')?.innerText.trim() || '',
  status: (document.querySelector('#quick-log-nearby-status')?.textContent || '').trim()
}));
check('记一笔：弹层关闭重开后旧的定位回调被丢弃，不污染新弹层', uxStale.nearbyItems === 0 && uxStale.btnDisabled === false && uxStale.btnText.includes('用当前位置找最近') && uxStale.status === '', JSON.stringify(uxStale));

// —— 回归：定位按钮/状态节点稳定（aria-live 不重建）且键盘焦点不落回 body ——
await uxp.keyboard.press('Escape');
await uxp.waitForSelector('#sheet', { state: 'hidden' });
await uxp.evaluate(() => { window.__geoMock.mode = 'pending'; window.__geoMock.pending = null; });
await uxp.locator('.hero-actions [data-action="open-quick-log"]').click();
await uxp.waitForSelector('#sheet[open] #quick-log-nearby-btn');
await uxp.waitForTimeout(80);
await uxp.evaluate(() => {
  const btn = document.querySelector('#quick-log-nearby-btn');
  const status = document.querySelector('#quick-log-nearby-status');
  window.__qlNodes = { btn, status };
  btn.focus();
});
await uxp.keyboard.press('Enter');
await uxp.waitForTimeout(80);
const uxFocusLocating = await uxp.evaluate(() => {
  const n = window.__qlNodes;
  const active = document.activeElement;
  const btn = document.querySelector('#quick-log-nearby-btn');
  const status = document.querySelector('#quick-log-nearby-status');
  const cs = status ? getComputedStyle(status) : null;
  return {
    pending: !!window.__geoMock.pending,
    disabled: btn ? btn.disabled : null,
    btnSame: btn === n.btn,
    statusSame: status === n.status,
    activeIsStatus: active === n.status,
    activeIsBtn: active === n.btn,
    activeIsBody: active === document.body,
    activeTag: active ? active.tagName : '',
    statusText: (status && status.textContent || '').trim(),
    outlineStyle: cs ? cs.outlineStyle : '',
    outlineWidth: cs ? parseFloat(cs.outlineWidth) : 0,
    monthItems: document.querySelectorAll('#quick-log-month-list .quick-log-item').length
  };
});
check('记一笔回归：定位中不重建按钮与状态节点，焦点从按钮停在有文本且有可见焦点环的状态节点而非 body', uxFocusLocating.pending && uxFocusLocating.disabled === true && uxFocusLocating.btnSame && uxFocusLocating.statusSame && uxFocusLocating.activeIsStatus && !uxFocusLocating.activeIsBtn && !uxFocusLocating.activeIsBody && uxFocusLocating.statusText === '正在定位…' && uxFocusLocating.outlineStyle !== 'none' && uxFocusLocating.outlineWidth >= 1 && uxFocusLocating.monthItems === 5, JSON.stringify(uxFocusLocating));

await uxp.evaluate(() => {
  const p = window.__geoMock.pending;
  window.__geoMock.pending = null;
  if (p) p.ok({ coords: { longitude: window.__geoMock.lng, latitude: window.__geoMock.lat, accuracy: 12 } });
});
await uxp.waitForSelector('#quick-log-nearby-results .quick-log-item');
await uxp.waitForTimeout(100);
const uxFocusSuccess = await uxp.evaluate(() => {
  const n = window.__qlNodes;
  const active = document.activeElement;
  const btn = document.querySelector('#quick-log-nearby-btn');
  const status = document.querySelector('#quick-log-nearby-status');
  return {
    btnSame: btn === n.btn,
    statusSame: status === n.status,
    activeIsBtn: active === n.btn,
    activeIsBody: active === document.body,
    btnDisabled: btn ? btn.disabled : null,
    btnText: btn ? btn.innerText.trim() : '',
    statusText: (status && status.textContent || '').trim(),
    nearbyItems: document.querySelectorAll('#quick-log-nearby-results .quick-log-item').length
  };
});
check('记一笔回归：定位成功后按钮/状态节点仍是同一元素，状态区播报数量且焦点回到原按钮', uxFocusSuccess.btnSame && uxFocusSuccess.statusSame && uxFocusSuccess.activeIsBtn && !uxFocusSuccess.activeIsBody && uxFocusSuccess.btnDisabled === false && uxFocusSuccess.btnText.includes('用当前位置找最近') && uxFocusSuccess.statusText === '已按当前位置列出 ' + uxFocusSuccess.nearbyItems + ' 处' && uxFocusSuccess.nearbyItems > 0, JSON.stringify(uxFocusSuccess));

await uxp.evaluate(() => { window.__geoMock.mode = 'pending'; window.__geoMock.pending = null; });
await uxp.keyboard.press('Enter');
await uxp.waitForTimeout(80);
await uxp.evaluate(() => {
  const p = window.__geoMock.pending;
  window.__geoMock.pending = null;
  if (p) p.err({ code: 1, message: 'mock denied' });
});
await uxp.waitForFunction(() => (document.querySelector('#quick-log-nearby-status')?.textContent || '').indexOf('权限被拒绝') !== -1);
await uxp.waitForTimeout(80);
const uxFocusError = await uxp.evaluate(() => {
  const n = window.__qlNodes;
  const active = document.activeElement;
  const btn = document.querySelector('#quick-log-nearby-btn');
  const status = document.querySelector('#quick-log-nearby-status');
  return {
    btnSame: btn === n.btn,
    statusSame: status === n.status,
    activeIsBtn: active === n.btn,
    activeIsBody: active === document.body,
    btnDisabled: btn ? btn.disabled : null,
    btnText: btn ? btn.innerText.trim() : '',
    statusText: (status && status.textContent || '').trim(),
    statusIsError: !!(status && status.classList.contains('is-error')),
    nearbyItems: document.querySelectorAll('#quick-log-nearby-results .quick-log-item').length,
    monthItems: document.querySelectorAll('#quick-log-month-list .quick-log-item').length
  };
});
check('记一笔回归：定位失败时同一 aria-live 状态节点更新为错误提示，焦点回到原按钮', uxFocusError.btnSame && uxFocusError.statusSame && uxFocusError.statusText === '定位权限被拒绝，请在浏览器地址栏允许定位后再试。' && uxFocusError.statusIsError && uxFocusError.activeIsBtn && !uxFocusError.activeIsBody && uxFocusError.btnDisabled === false && uxFocusError.btnText.includes('用当前位置找最近') && uxFocusError.nearbyItems === 0 && uxFocusError.monthItems === 5, JSON.stringify(uxFocusError));

// —— 320px 窄屏：无横向溢出、条目 ≥44px、长名称换行、Tab 焦点不逃出 ——
await uxp.keyboard.press('Escape');
await uxp.waitForSelector('#sheet', { state: 'hidden' });
await uxp.evaluate(() => { window.__geoMock.mode = 'success'; });
await uxp.setViewportSize({ width: 320, height: 640 });
await uxp.waitForTimeout(150);
await uxp.locator('.hero-actions [data-action="open-quick-log"]').click();
await uxp.waitForSelector('#sheet[open] #quick-log-results .quick-log-item');
await uxp.waitForTimeout(120);
const uxNarrowDefault = await uxp.evaluate(() => {
  const doc = document.documentElement;
  const body = document.querySelector('.sheet-body');
  const inner = document.querySelector('.sheet-inner');
  const items = [...document.querySelectorAll('#quick-log-results .quick-log-item')];
  const ir = inner ? inner.getBoundingClientRect() : null;
  return {
    docSW: doc.scrollWidth, docCW: doc.clientWidth,
    bodySW: body ? body.scrollWidth : -1, bodyCW: body ? body.clientWidth : -1,
    innerLeft: ir ? Math.round(ir.left) : -1, innerRight: ir ? Math.round(ir.right) : -1, vw: window.innerWidth,
    count: items.length,
    minHeight: items.length ? Math.min(...items.map(el => el.getBoundingClientRect().height)) : 0,
    maxRight: items.length ? Math.max(...items.map(el => Math.round(el.getBoundingClientRect().right))) : 0,
    bodyRight: body ? Math.round(body.getBoundingClientRect().right) : 0
  };
});
check('记一笔 320px：默认弹层不横向溢出（页面与弹层 body）、条目均 ≥44px', uxNarrowDefault.docSW <= uxNarrowDefault.docCW + 1 && uxNarrowDefault.bodySW <= uxNarrowDefault.bodyCW + 1 && uxNarrowDefault.innerLeft >= -1 && uxNarrowDefault.innerRight <= uxNarrowDefault.vw + 1 && uxNarrowDefault.count === 5 && uxNarrowDefault.minHeight >= 44 && uxNarrowDefault.maxRight <= uxNarrowDefault.bodyRight + 1, JSON.stringify(uxNarrowDefault));

const uxLong = await uxp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const visits = window.RoamApp.state.visits;
  const recordable = all.filter(a => R.isFreeSpot(a) || R.isPaidSpot(a) || !R.usageOf(a, visits).exhausted);
  const sorted = recordable.slice().sort((a, b) => b.name.length - a.name.length || a.id - b.id);
  const a = sorted[0];
  return a ? { id: a.id, name: a.name } : null;
});
await uxp.fill('#quick-log-search', uxLong ? uxLong.name : '');
await uxp.waitForTimeout(120);
const uxNarrowSearch = await uxp.evaluate((t) => {
  const doc = document.documentElement;
  const body = document.querySelector('.sheet-body');
  const items = [...document.querySelectorAll('#quick-log-results .quick-log-item')];
  const target = items.find(el => Number(el.getAttribute('data-id')) === t.id) || null;
  const r = target ? target.getBoundingClientRect() : null;
  const nameEl = target ? target.querySelector('.quick-log-item-name') : null;
  const nr = nameEl ? nameEl.getBoundingClientRect() : null;
  const br = body ? body.getBoundingClientRect() : null;
  return {
    docSW: doc.scrollWidth, docCW: doc.clientWidth,
    bodySW: body ? body.scrollWidth : -1, bodyCW: body ? body.clientWidth : -1,
    count: items.length, found: !!target,
    minHeight: items.length ? Math.min(...items.map(el => el.getBoundingClientRect().height)) : 0,
    itemLeft: r ? Math.round(r.left) : -1, itemRight: r ? Math.round(r.right) : -1,
    itemRightRaw: r ? r.right : -1,
    nameRightRaw: nr ? nr.right : -1,
    bodyLeft: br ? Math.round(br.left) : -1, bodyRight: br ? Math.round(br.right) : -1,
    nameH: nr ? Math.round(nr.height) : 0
  };
}, uxLong);
check('记一笔 320px：搜索长名称地点不横向溢出、条目 ≥44px 且名称在条目内换行且不超出条目右缘', !!uxLong && uxNarrowSearch.found && uxNarrowSearch.count >= 1 && uxNarrowSearch.docSW <= uxNarrowSearch.docCW + 1 && uxNarrowSearch.bodySW <= uxNarrowSearch.bodyCW + 1 && uxNarrowSearch.minHeight >= 44 && uxNarrowSearch.itemLeft >= uxNarrowSearch.bodyLeft - 1 && uxNarrowSearch.itemRight <= uxNarrowSearch.bodyRight + 1 && uxNarrowSearch.nameRightRaw <= uxNarrowSearch.itemRightRaw + 1 && uxNarrowSearch.nameH > 0, JSON.stringify(uxNarrowSearch));

await uxp.locator('#quick-log-results .quick-log-item[data-id="' + (uxLong ? uxLong.id : 0) + '"]').click();
await uxp.waitForSelector('#sheet[open] #log-visit-form');
await uxp.waitForTimeout(80);
const uxNarrowDetail = await uxp.evaluate(() => ({ title: document.querySelector('#sheet-title')?.textContent.trim() || '', open: !!document.querySelector('#sheet')?.open }));
check('记一笔 320px：搜索结果可点击进入详情并出现记录表单', uxNarrowDetail.open && !!uxLong && uxNarrowDetail.title === uxLong.name, JSON.stringify(uxNarrowDetail));
await uxp.keyboard.press('Escape');
await uxp.waitForSelector('#sheet', { state: 'hidden' });

await uxp.locator('.hero-actions [data-action="open-quick-log"]').click();
await uxp.waitForSelector('#sheet[open] #quick-log-search');
await uxp.waitForTimeout(120);
const uxTabStart = await uxp.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
const uxTabEscaped = [];
for (let i = 0; i < 20; i += 1) {
  await uxp.keyboard.press('Tab');
  const inside = await uxp.evaluate(() => {
    const d = document.querySelector('#sheet');
    return !!(d && d.open && document.activeElement && d.contains(document.activeElement));
  });
  if (!inside) uxTabEscaped.push('t' + i);
}
for (let i = 0; i < 10; i += 1) {
  await uxp.keyboard.press('Shift+Tab');
  const inside = await uxp.evaluate(() => {
    const d = document.querySelector('#sheet');
    return !!(d && d.open && document.activeElement && d.contains(document.activeElement));
  });
  if (!inside) uxTabEscaped.push('s' + i);
}
check('记一笔 320px：打开后 Tab / Shift+Tab 焦点不逃出弹层', uxTabStart === 'quick-log-search' && uxTabEscaped.length === 0, 'start=' + uxTabStart + ' escaped=' + uxTabEscaped.join(','));
await uxp.keyboard.press('Escape');
await uxp.waitForSelector('#sheet', { state: 'hidden' });

check('第三轮记一笔：无 console.error / pageerror', uxErrors.length === 0, uxErrors.join(' || '));
await uxctx.close();

// —— 可记录性：未激活年卡（未来激活日）不出现在默认 / 搜索 / 附近，参考地点仍保留 ——
const uactx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await uactx.addInitScript(freezeNowScript);
await uactx.addInitScript(geoMockScript);
const uap = await uactx.newPage();
const uaErrors = [];
uap.on('console', m => { if (m.type() === 'error') uaErrors.push(`[console.error] ${m.text()}`); });
uap.on('pageerror', e => uaErrors.push(`[pageerror] ${e.message}`));
await uap.goto(BASE, { waitUntil: 'networkidle' });
await uap.waitForSelector('.home-page');
await uap.evaluate(() => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    activationDate: '2027-01-01', nickname: '', cardPrice: 200, visits: [], plans: [], home: { lng: 108.94, lat: 34.26 }, myLocation: null,
    catalogVersion: window.CARD_DATA.meta.catalogVersion, referenceVersion: window.CARD_DATA.meta.referenceVersion
  }));
});
await uap.reload({ waitUntil: 'networkidle' });
await uap.waitForSelector('.home-page');
await uap.waitForTimeout(150);
await uap.locator('.hero-actions [data-action="open-quick-log"]').click();
await uap.waitForSelector('#sheet[open] #quick-log-search');
await uap.waitForTimeout(100);
const uaDefault = await uap.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const month = R.monthOfISO(R.todayISO());
  const status = R.cardStatus(RoamApp.state.activationDate, R.todayISO());
  const refs = (data.freeSpots || []).concat(data.paidSpots || []).filter(a => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1).sort((a, b) => a.id - b.id);
  const expectedIds = refs.slice(0, 5).map(a => a.id);
  const annual = new Set(data.attractions.map(a => a.id));
  const items = [...document.querySelectorAll('#quick-log-month-list .quick-log-item')];
  const ids = items.map(el => Number(el.getAttribute('data-id')));
  return {
    activationDate: RoamApp.state.activationDate,
    status,
    month,
    count: ids.length,
    ids,
    expectedIds,
    annualIds: ids.filter(id => annual.has(id)),
    has201: ids.indexOf(201) !== -1,
    expectedHas201: expectedIds.indexOf(201) !== -1
  };
});
check('可记录性：未来激活日未激活年卡不出现在默认「本月可去」，仅保留参考地点', uaDefault.activationDate === '2027-01-01' && uaDefault.status === 'unactivated' && uaDefault.month === 12 && uaDefault.count === uaDefault.expectedIds.length && uaDefault.count === 5 && JSON.stringify(uaDefault.ids) === JSON.stringify(uaDefault.expectedIds) && uaDefault.annualIds.length === 0 && uaDefault.has201 === uaDefault.expectedHas201, JSON.stringify(uaDefault));

const uaCard = await uap.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const month = R.monthOfISO(R.todayISO());
  const cands = data.attractions.filter(a => a.cardPrice === 0 && Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1 && a.limit >= 1);
  for (let i = 0; i < cands.length; i += 1) {
    const a = cands[i];
    const hits = R.filterAttractions(all, { query: a.name }, []).filter(x => R.isFreeSpot(x) || R.isPaidSpot(x) || !R.usageOf(x, []).exhausted);
    if (hits.length === 1 && hits[0].id === a.id) return { id: a.id, name: a.name, month };
  }
  return null;
});
await uap.fill('#quick-log-search', uaCard ? uaCard.name : '未找到');
await uap.waitForTimeout(100);
const uaSearchCard = await uap.evaluate(() => {
  const ids = [...document.querySelectorAll('#quick-log-results .quick-log-item')].map(el => Number(el.getAttribute('data-id')));
  return {
    count: ids.length,
    ids,
    empty: !!document.querySelector('#quick-log-results .empty-state'),
    clearBtn: !!document.querySelector('#quick-log-results [data-action="quick-log-clear"]')
  };
});
check('可记录性：未来激活日未激活年卡搜索无结果并显示空态与「清空搜索」', !!uaCard && uaCard.month === 12 && uaSearchCard.count === 0 && uaSearchCard.ids.indexOf(uaCard.id) === -1 && uaSearchCard.empty && uaSearchCard.clearBtn, JSON.stringify({ card: uaCard, search: uaSearchCard }));

const uaRef201 = await uap.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const a = all.find(x => x.id === 201);
  return a ? { id: a.id, name: a.name, type: R.isFreeSpot(a) ? 'freeOpen' : (R.isPaidSpot(a) ? 'paid' : 'card') } : null;
});
await uap.fill('#quick-log-search', uaRef201 ? uaRef201.name : '201');
await uap.waitForTimeout(100);
const uaSearch201 = await uap.evaluate(() => {
  const ids = [...document.querySelectorAll('#quick-log-results .quick-log-item')].map(el => Number(el.getAttribute('data-id')));
  return { count: ids.length, ids };
});
check('可记录性：未来激活日未激活年卡场景下免费开放地点 201 仍可搜索到', !!uaRef201 && uaRef201.type === 'freeOpen' && uaSearch201.ids.indexOf(201) !== -1, JSON.stringify({ ref: uaRef201, search: uaSearch201 }));

await uap.fill('#quick-log-search', '');
await uap.waitForTimeout(100);
await uap.evaluate(() => { window.__geoMock.mode = 'success'; window.__geoMock.calls = 0; });
await uap.locator('#quick-log-nearby-btn').click();
await uap.waitForSelector('#quick-log-nearby-results .quick-log-item');
await uap.waitForTimeout(120);
const uaNearby = await uap.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const today = R.todayISO();
  const status = R.cardStatus(RoamApp.state.activationDate, today);
  const recordable = all.filter(a => R.isFreeSpot(a) || R.isPaidSpot(a) || (status !== 'unactivated' && !R.usageOf(a, RoamApp.state.visits).exhausted));
  const point = R.wgs84ToGcj02({ lng: window.__geoMock.lng, lat: window.__geoMock.lat });
  const coords = window.ROAM_COORDS || {};
  const expected = recordable.map(a => {
    const c = coords[String(a.id)];
    if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number') return null;
    const km = R.distanceKm(point, { lng: c.lng, lat: c.lat });
    if (km == null || !isFinite(km)) return null;
    return { id: a.id, km };
  }).filter(Boolean).sort((x, y) => (x.km - y.km) || (x.id - y.id)).slice(0, 5).map(x => x.id);
  const annual = new Set(data.attractions.map(a => a.id));
  const items = [...document.querySelectorAll('#quick-log-nearby-results .quick-log-item')];
  const ids = items.map(el => Number(el.getAttribute('data-id')));
  return {
    status,
    count: ids.length,
    ids,
    expected,
    annualIds: ids.filter(id => annual.has(id)),
    statusText: (document.querySelector('#quick-log-nearby-status')?.textContent || '').trim()
  };
});
check('可记录性：未来激活日未激活年卡不出现在「离我最近」，结果与参考地点距离排序一致', uaNearby.status === 'unactivated' && uaNearby.count === uaNearby.expected.length && uaNearby.count > 0 && JSON.stringify(uaNearby.ids) === JSON.stringify(uaNearby.expected) && uaNearby.annualIds.length === 0 && uaNearby.statusText === '已按当前位置列出 ' + uaNearby.count + ' 处', JSON.stringify(uaNearby));
check('可记录性：未激活年卡排除流程无 console.error / pageerror', uaErrors.length === 0, uaErrors.join(' || '));
await uactx.close();

// ———————————————————————— 第三轮 UX 补全：设家引导与地图家菜单 pending（独立上下文） ————————————————————————
const homeDctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
await homeDctx.addInitScript(freezeNowScript);
await homeDctx.addInitScript(geoMockScript);
await homeDctx.addInitScript(mapStubScript);
const homeDp = await homeDctx.newPage();
const homeDErrors = [];
homeDp.on('console', m => { if (m.type() === 'error') homeDErrors.push(`[console.error] ${m.text()}`); });
homeDp.on('pageerror', e => homeDErrors.push(`[pageerror] ${e.message}`));
await homeDp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await homeDp.waitForSelector('.ledger-row');
await homeDp.waitForTimeout(120);
const homeDList = await homeDp.evaluate(() => {
  const hint = document.querySelector('#benefit-results .home-hint');
  const btn = hint ? hint.querySelector('[data-action="go-set-home"]') : null;
  const bar = hint ? hint.nextElementSibling : null;
  const hr = hint ? hint.getBoundingClientRect() : null;
  const br = bar ? bar.getBoundingClientRect() : null;
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const btns = [...document.querySelectorAll('[data-action="go-set-home"]')];
  return {
    exists: !!hint,
    visible: visible(hint),
    top: document.querySelector('#benefit-results')?.firstElementChild === hint,
    role: hint ? hint.getAttribute('role') : '',
    text: hint ? hint.innerText.replace(/\s+/g, ' ').trim() : '',
    btnText: btn ? btn.innerText.trim() : '',
    btnCount: btns.length,
    visibleBtnCount: btns.filter(visible).length,
    hintSW: hint ? hint.scrollWidth : -1,
    hintCW: hint ? hint.clientWidth : -1,
    nextIsFilterBar: !!(bar && bar.classList.contains('filter-bar')),
    hintFilterGap: hr && br ? Math.round(br.top - hr.bottom) : -1
  };
});
check('设家引导：未设家进入权益页，顶部显示 .home-hint 与唯一的「去设家」按钮，与筛选条留有间距', homeDList.exists && homeDList.visible && homeDList.top && homeDList.role === 'note' && homeDList.text.includes('还没设家：设家后可按距离看分布，也能用「离我最近」找附近地点。') && homeDList.btnText === '去设家' && homeDList.btnCount === 1 && homeDList.visibleBtnCount === 1 && homeDList.hintSW <= homeDList.hintCW + 1 && homeDList.nextIsFilterBar && homeDList.hintFilterGap >= 6, JSON.stringify(homeDList));

await homeDp.locator('[data-action="benefit-view"][data-view="matrix"]').click();
await homeDp.waitForTimeout(120);
const homeDMatrix = await homeDp.evaluate(() => {
  const hint = document.querySelector('#benefit-results .home-hint');
  const mh = document.querySelector('.matrix-hint');
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const btns = [...document.querySelectorAll('[data-action="go-set-home"]')];
  return {
    hintVisible: visible(hint),
    hintTop: document.querySelector('#benefit-results')?.firstElementChild === hint,
    btnCount: btns.length,
    visibleBtnCount: btns.filter(visible).length,
    matrixVisible: !!document.querySelector('.ledger-matrix'),
    matrixHint: mh ? mh.innerText.replace(/\s+/g, ' ').trim() : '',
    matrixHintButtons: mh ? mh.querySelectorAll('button, [data-action]').length : -1
  };
});
check('设家引导：月份 × 距离视图保留提示条且仍只有一个「去设家」按钮，矩阵提示为纯说明', homeDMatrix.hintVisible && homeDMatrix.hintTop && homeDMatrix.btnCount === 1 && homeDMatrix.visibleBtnCount === 1 && homeDMatrix.matrixVisible && homeDMatrix.matrixHint.includes('尚未设家，距离仅按「未设家」一列显示；点上方「去设家」后可按 7 个距离档查看分布。') && homeDMatrix.matrixHintButtons === 0, JSON.stringify(homeDMatrix));

await homeDp.fill('#benefit-search', '不存在的关键词xyz');
await homeDp.waitForTimeout(150);
const homeDEmpty = await homeDp.evaluate(() => {
  const hint = document.querySelector('#benefit-results .home-hint');
  const empty = document.querySelector('#benefit-results .empty-state');
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const btns = [...document.querySelectorAll('[data-action="go-set-home"]')];
  return {
    emptyVisible: visible(empty),
    hintVisible: visible(hint),
    top: document.querySelector('#benefit-results')?.firstElementChild === hint,
    btnCount: btns.length,
    visibleBtnCount: btns.filter(visible).length
  };
});
check('设家引导：筛选为空时提示条仍在结果顶部且仅一个「去设家」按钮', homeDEmpty.emptyVisible && homeDEmpty.hintVisible && homeDEmpty.top && homeDEmpty.btnCount === 1 && homeDEmpty.visibleBtnCount === 1, JSON.stringify(homeDEmpty));
await homeDp.locator('#benefit-results .empty-state [data-action="clear-filters"]').click();
await homeDp.waitForSelector('.ledger-matrix');
await homeDp.waitForTimeout(100);

await homeDp.evaluate(() => { window.__geoMock.mode = 'pending'; });
await homeDp.locator('[data-action="go-set-home"]').click();
await homeDp.waitForFunction(() => {
  const l = document.querySelector('#map-loading');
  const menu = document.querySelector('#map-home-menu');
  return location.hash === '#/map' && l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 &&
    document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点' &&
    RoamApp.mapView.homeMenuOpen === true && menu && menu.hidden === false &&
    document.activeElement && menu.contains(document.activeElement);
});
await homeDp.waitForTimeout(150);
const homeDMap = await homeDp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const menuRect = menu ? menu.getBoundingClientRect() : null;
  const active = document.activeElement;
  return {
    hash: location.hash,
    menuHidden: menu ? menu.hidden : null,
    menuVisible: !!menu && !menu.hidden && !!menuRect && menuRect.width > 0 && menuRect.height > 0,
    mode: RoamApp.mapView.mode,
    homeMenuOpen: RoamApp.mapView.homeMenuOpen,
    pickMode: RoamApp.mapView.pickMode,
    pending: RoamApp.pendingHomeMenu,
    focusInMenu: !!(menu && active && menu.contains(active)),
    focusAction: active ? active.getAttribute('data-action') : '',
    menuText: menu ? menu.innerText : '',
    homeBtnExpanded: document.querySelector('[data-action="map-home-menu"]')?.getAttribute('aria-expanded'),
    maps: window.__mapStub.maps.length
  };
});
check('设家引导：点「去设家」进入地图并自动打开家菜单、聚焦首项且不进入点选', homeDMap.hash === '#/map' && homeDMap.menuHidden === false && homeDMap.menuVisible && homeDMap.mode === 'benefits' && homeDMap.homeMenuOpen === true && homeDMap.pickMode === null && homeDMap.pending === false && homeDMap.focusInMenu && homeDMap.focusAction === 'map-home-pick' && homeDMap.menuText.includes('在地图上选点') && homeDMap.menuText.includes('用当前位置设为家') && homeDMap.homeBtnExpanded === 'true' && homeDMap.maps === 1, JSON.stringify(homeDMap));

const homeDPendingGeo = await homeDp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const fromMe = menu ? menu.querySelector('[data-action="map-home-from-me"]') : null;
  const locate = document.querySelector('[data-action="map-locate"]');
  const active = document.activeElement;
  return {
    myLocation: RoamApp.state.myLocation,
    locating: RoamApp.mapView.locating,
    geoPending: !!window.__geoMock.pending,
    geoMode: window.__geoMock.mode,
    open: RoamApp.mapView.homeMenuOpen,
    menuHidden: menu ? menu.hidden : null,
    focusInMenu: !!(menu && active && menu.contains(active)),
    focusAction: active ? active.getAttribute('data-action') : '',
    fromMeDisabled: fromMe ? fromMe.disabled : null,
    locateDisabled: locate ? locate.disabled : null
  };
});
check('设家引导：新用户经「去设家」进图后自动定位进行中，家菜单保持打开且焦点留在首项', homeDPendingGeo.myLocation === null && homeDPendingGeo.locating === true && homeDPendingGeo.geoPending && homeDPendingGeo.geoMode === 'pending' && homeDPendingGeo.open === true && homeDPendingGeo.menuHidden === false && homeDPendingGeo.focusInMenu && homeDPendingGeo.focusAction === 'map-home-pick' && homeDPendingGeo.fromMeDisabled === true && homeDPendingGeo.locateDisabled === true, JSON.stringify(homeDPendingGeo));

await homeDp.evaluate(() => { window.__geoMock.pending.ok({ coords: { longitude: 108.93977, latitude: 34.341574 } }); });
await homeDp.waitForFunction(() => {
  const menu = document.querySelector('#map-home-menu');
  return !!RoamApp.state.myLocation && !RoamApp.mapView.locating && RoamApp.mapView.homeMenuOpen === true &&
    !!menu && !menu.hidden && !!document.activeElement && menu.contains(document.activeElement);
});
await homeDp.waitForTimeout(120);
const homeDGeoOk = await homeDp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const fromMe = menu ? menu.querySelector('[data-action="map-home-from-me"]') : null;
  const locate = document.querySelector('[data-action="map-locate"]');
  const active = document.activeElement;
  return {
    myLocation: RoamApp.state.myLocation,
    locating: RoamApp.mapView.locating,
    open: RoamApp.mapView.homeMenuOpen,
    pending: RoamApp.pendingHomeMenu,
    pickMode: RoamApp.mapView.pickMode,
    menuHidden: menu ? menu.hidden : null,
    menuVisible: !!menu && !menu.hidden && menu.getBoundingClientRect().height > 0,
    focusInMenu: !!(menu && active && menu.contains(active)),
    focusAction: active ? active.getAttribute('data-action') : '',
    focusIsMenuItem: !!(active && active.classList && active.classList.contains('map-home-menu-item')),
    fromMeDisabled: fromMe ? fromMe.disabled : null,
    locateDisabled: locate ? locate.disabled : null,
    menuText: menu ? menu.innerText : ''
  };
});
check('设家引导：自动定位成功后「用当前位置设为家」可用、菜单仍打开且焦点保留在菜单项', !!homeDGeoOk.myLocation && homeDGeoOk.locating === false && homeDGeoOk.open === true && homeDGeoOk.pending === false && homeDGeoOk.pickMode === null && homeDGeoOk.menuHidden === false && homeDGeoOk.menuVisible && homeDGeoOk.focusInMenu && homeDGeoOk.focusAction === 'map-home-pick' && homeDGeoOk.focusIsMenuItem && homeDGeoOk.fromMeDisabled === false && homeDGeoOk.locateDisabled === false && homeDGeoOk.menuText.includes('用当前位置设为家'), JSON.stringify(homeDGeoOk));
await homeDp.evaluate(() => { window.__geoMock.mode = 'success'; });

await homeDp.locator('#map-count').click();
await homeDp.waitForTimeout(120);
const homeDClosed = await homeDp.evaluate(() => ({
  open: RoamApp.mapView.homeMenuOpen,
  hidden: document.querySelector('#map-home-menu').hidden,
  expanded: document.querySelector('[data-action="map-home-menu"]')?.getAttribute('aria-expanded')
}));
check('设家引导：点菜单外关闭家菜单', !homeDClosed.open && homeDClosed.hidden === true && homeDClosed.expanded === 'false', JSON.stringify(homeDClosed));

await homeDp.locator('.spine-nav [data-nav="benefits"]').click();
await homeDp.waitForSelector('.page--ledger');
await homeDp.locator('.spine-nav [data-nav="map"]').click();
await homeDp.waitForFunction(() => {
  const l = document.querySelector('#map-loading');
  return l && l.hidden && window.__mapStub.maps.length === 2 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点';
});
await homeDp.waitForTimeout(150);
const homeDReenter = await homeDp.evaluate(() => ({
  mode: RoamApp.mapView.mode,
  open: RoamApp.mapView.homeMenuOpen,
  hidden: document.querySelector('#map-home-menu').hidden,
  pending: RoamApp.pendingHomeMenu,
  maps: window.__mapStub.maps.length,
  focusInMenu: !!document.querySelector('#map-home-menu')?.contains(document.activeElement)
}));
check('设家引导：正常离开并重新进入地图不自动打开家菜单', homeDReenter.maps === 2 && homeDReenter.open === false && homeDReenter.hidden === true && homeDReenter.pending === false && !homeDReenter.focusInMenu, JSON.stringify(homeDReenter));
check('设家引导桌面流程无 console.error / pageerror', homeDErrors.length === 0, homeDErrors.join(' || '));
await homeDctx.close();

// —— 设家 pending：此前停留在行程地图模式下消费 pending，最终权益地图按权益标记重新 fit ——
const homeTctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await homeTctx.addInitScript(freezeNowScript);
await homeTctx.addInitScript(geoMockScript);
await homeTctx.addInitScript(mapStubScript);
const homeTp = await homeTctx.newPage();
const homeTErrors = [];
homeTp.on('console', m => { if (m.type() === 'error') homeTErrors.push(`[console.error] ${m.text()}`); });
homeTp.on('pageerror', e => homeTErrors.push(`[pageerror] ${e.message}`));
await homeTp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await homeTp.waitForSelector('.page--ledger');
await homeTp.evaluate(() => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    activationDate: null, nickname: '', cardPrice: 200, visits: [], home: null, myLocation: null,
    catalogVersion: window.CARD_DATA.meta.catalogVersion, referenceVersion: window.CARD_DATA.meta.referenceVersion,
    plans: [{ id: 'home-trip-plan', title: '行程模式保留测试', date: '2026-12-26', note: '', stops: [6, 5], createdAt: '' }]
  }));
});
await homeTp.evaluate(() => { location.hash = '#/map'; });
await homeTp.reload({ waitUntil: 'networkidle' });
await homeTp.waitForFunction(() => {
  const l = document.querySelector('#map-loading');
  return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 &&
    document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点';
});
await homeTp.waitForTimeout(150);
await homeTp.evaluate(() => { window.__geoMock.mode = 'error'; window.__geoMock.code = 1; });
await homeTp.locator('[data-action="map-mode"][data-mode="trips"]').click();
await homeTp.waitForFunction(() => RoamApp.mapView.mode === 'trips' && document.querySelector('#map-count')?.textContent.includes('行程地图 · 2 站'));
await homeTp.waitForTimeout(120);
await homeTp.locator('.spine-nav [data-nav="benefits"]').click();
await homeTp.waitForSelector('.page--ledger');
await homeTp.waitForTimeout(120);
await homeTp.locator('#benefit-results .home-hint [data-action="go-set-home"]').click();
await homeTp.waitForFunction(() => {
  const l = document.querySelector('#map-loading');
  const menu = document.querySelector('#map-home-menu');
  return location.hash === '#/map' && l && l.hidden && window.__mapStub.maps.length === 2 &&
    RoamApp.pendingHomeMenu === false && RoamApp.mapView.mode === 'benefits' &&
    RoamApp.mapView.homeMenuOpen === true && !!menu && menu.hidden === false &&
    !RoamApp.mapView.locating;
});
await homeTp.waitForTimeout(150);
const homeTMap = await homeTp.evaluate(() => {
  const st = window.__mapStub;
  const last = st.fitViewCalls.slice(-1)[0] || null;
  return {
    mode: RoamApp.mapView.mode,
    pending: RoamApp.pendingHomeMenu,
    open: RoamApp.mapView.homeMenuOpen,
    menuHidden: document.querySelector('#map-home-menu')?.hidden,
    count: document.querySelector('#map-count')?.textContent || '',
    maps: st.maps.length,
    fitCount: st.fitViewCalls.length,
    tripFits: st.fitViewCalls.filter(f => f.maxZoom === 12).length,
    benefitFits: st.fitViewCalls.filter(f => f.count === 213 && f.maxZoom === 11).length,
    lastCount: last ? last.count : null,
    lastMaxZoom: last ? last.maxZoom : null,
    lastIsBenefits: !!(last && Array.isArray(last.overlays) && last.overlays.length === 213 && last.overlays.every(m => m && m.extData && m.extData.attractionId != null))
  };
});
check('设家引导：此前停留在行程地图模式下点「去设家」，就绪后落在权益地图并按权益标记重新 fit', homeTMap.mode === 'benefits' && homeTMap.pending === false && homeTMap.open === true && homeTMap.menuHidden === false && homeTMap.count === '显示 213 / 213 处地点' && homeTMap.maps === 2 && homeTMap.tripFits >= 1 && homeTMap.benefitFits >= 2 && homeTMap.lastCount === 213 && homeTMap.lastMaxZoom === 11 && homeTMap.lastIsBenefits, JSON.stringify(homeTMap));
check('设家引导行程模式保留流程无 console.error / pageerror', homeTErrors.length === 0, homeTErrors.join(' || '));
await homeTctx.close();

// —— 设家引导：新用户自动定位失败时菜单保持打开且流程可用 ——
const homeGfctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await homeGfctx.addInitScript(freezeNowScript);
await homeGfctx.addInitScript(geoMockScript);
await homeGfctx.addInitScript(() => { window.__geoMock.mode = 'error'; window.__geoMock.code = 1; });
await homeGfctx.addInitScript(mapStubScript);
const homeGfp = await homeGfctx.newPage();
const homeGfErrors = [];
homeGfp.on('console', m => { if (m.type() === 'error') homeGfErrors.push(`[console.error] ${m.text()}`); });
homeGfp.on('pageerror', e => homeGfErrors.push(`[pageerror] ${e.message}`));
await homeGfp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await homeGfp.waitForSelector('.ledger-row');
await homeGfp.locator('[data-action="go-set-home"]').click();
await homeGfp.waitForFunction(() => {
  const menu = document.querySelector('#map-home-menu');
  return location.hash === '#/map' && window.__mapStub && window.__mapStub.maps.length === 1 &&
    document.querySelector('#map-loading')?.hidden === true &&
    RoamApp.pendingHomeMenu === false && RoamApp.mapView.homeMenuOpen === true &&
    !RoamApp.mapView.locating && window.__geoMock.calls === 1 &&
    !!document.querySelector('#toast-region')?.innerText.includes('未设置我的位置') &&
    !!menu && menu.hidden === false && !!document.activeElement && menu.contains(document.activeElement);
});
await homeGfp.waitForTimeout(120);
const homeGfState = await homeGfp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const fromMe = menu ? menu.querySelector('[data-action="map-home-from-me"]') : null;
  const active = document.activeElement;
  return {
    hash: location.hash,
    myLocation: RoamApp.state.myLocation,
    locating: RoamApp.mapView.locating,
    pending: RoamApp.pendingHomeMenu,
    mode: RoamApp.mapView.mode,
    open: RoamApp.mapView.homeMenuOpen,
    pickMode: RoamApp.mapView.pickMode,
    menuHidden: menu ? menu.hidden : null,
    menuVisible: !!menu && !menu.hidden && menu.getBoundingClientRect().height > 0,
    focusInMenu: !!(menu && active && menu.contains(active)),
    focusAction: active ? active.getAttribute('data-action') : '',
    fromMeDisabled: fromMe ? fromMe.disabled : null,
    toast: document.querySelector('#toast-region')?.innerText || '',
    count: document.querySelector('#map-count')?.textContent || '',
    maps: window.__mapStub.maps.length
  };
});
check('设家引导：新用户自动定位失败时保留家菜单打开与菜单内焦点，页面流程不中断', homeGfState.hash === '#/map' && homeGfState.myLocation === null && homeGfState.locating === false && homeGfState.pending === false && homeGfState.mode === 'benefits' && homeGfState.open === true && homeGfState.pickMode === null && homeGfState.menuHidden === false && homeGfState.menuVisible && homeGfState.focusInMenu && homeGfState.focusAction === 'map-home-pick' && homeGfState.fromMeDisabled === true && homeGfState.toast.includes('定位权限被拒绝或已关闭') && homeGfState.toast.includes('未设置我的位置') && homeGfState.count === '显示 213 / 213 处地点' && homeGfState.maps === 1, JSON.stringify(homeGfState));
await homeGfp.locator('#map-home-menu [data-action="map-home-pick"]').click();
await homeGfp.waitForTimeout(100);
const homeGfPick = await homeGfp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  return {
    pickMode: RoamApp.mapView.pickMode,
    open: RoamApp.mapView.homeMenuOpen,
    hidden: menu ? menu.hidden : null,
    text: menu ? menu.innerText : ''
  };
});
check('设家引导：自动定位失败后仍可从家菜单进入地图选点', homeGfPick.pickMode === 'home' && homeGfPick.open === true && homeGfPick.hidden === false && homeGfPick.text.includes('取消点选'), JSON.stringify(homeGfPick));
check('设家引导自动定位失败流程无 console.error / pageerror', homeGfErrors.length === 0, homeGfErrors.join(' || '));
await homeGfctx.close();

// —— 设家 pending：地图未就绪时保留，离开 teardown 清空 ——
const homePctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await homePctx.addInitScript(freezeNowScript);
await homePctx.addInitScript(geoMockScript);
await homePctx.addInitScript(mapStubScript);
await homePctx.addInitScript(() => { window.__mapStub.removeAMap(); });
const homePp = await homePctx.newPage();
const homePErrors = [];
homePp.on('console', m => { if (m.type() === 'error') homePErrors.push(`[console.error] ${m.text()}`); });
homePp.on('pageerror', e => homePErrors.push(`[pageerror] ${e.message}`));
await homePp.route('https://webapi.amap.com/**', async route => {
  await new Promise(resolve => setTimeout(resolve, 700));
  await route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: 'window.__mapStub.installAMap();' });
});
await homePp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await homePp.waitForSelector('.ledger-row');
await homePp.locator('[data-action="go-set-home"]').click();
await homePp.waitForFunction(() => location.hash === '#/map' && RoamApp.pendingHomeMenu === true && !!document.querySelector('#map-loading') && !document.querySelector('#map-loading').hidden);
const homePLoading = await homePp.evaluate(() => ({
  hash: location.hash,
  pending: RoamApp.pendingHomeMenu,
  loading: !!document.querySelector('#map-loading') && !document.querySelector('#map-loading').hidden,
  menuHidden: document.querySelector('#map-home-menu')?.hidden,
  open: RoamApp.mapView.homeMenuOpen,
  maps: window.__mapStub.maps.length
}));
check('设家引导：地图未就绪时保留 pending 且家菜单保持隐藏', homePLoading.hash === '#/map' && homePLoading.pending === true && homePLoading.loading && homePLoading.menuHidden === true && homePLoading.open === false && homePLoading.maps === 0, JSON.stringify(homePLoading));
await homePp.evaluate(() => RoamApp.setRoute('benefits'));
await homePp.waitForSelector('.page--ledger');
await homePp.waitForTimeout(850);
const homePLeft = await homePp.evaluate(() => ({
  route: RoamApp.route,
  hash: location.hash,
  pending: RoamApp.pendingHomeMenu,
  maps: window.__mapStub.maps.length
}));
check('设家引导：未就绪时离开地图 teardown 清空 pending 且旧回调不建图', homePLeft.route === 'benefits' && homePLeft.hash === '#/benefits' && homePLeft.pending === false && homePLeft.maps === 0, JSON.stringify(homePLeft));
await homePp.locator('.spine-nav [data-nav="map"]').click();
await homePp.waitForFunction(() => {
  const l = document.querySelector('#map-loading');
  return l && l.hidden && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点';
});
await homePp.waitForTimeout(150);
const homePReenter = await homePp.evaluate(() => ({
  mode: RoamApp.mapView.mode,
  open: RoamApp.mapView.homeMenuOpen,
  hidden: document.querySelector('#map-home-menu').hidden,
  pending: RoamApp.pendingHomeMenu
}));
check('设家引导：pending 清理后重新进图不自动打开家菜单', homePReenter.open === false && homePReenter.hidden === true && homePReenter.pending === false, JSON.stringify(homePReenter));
check('设家引导 pending 清理流程无 console.error / pageerror', homePErrors.length === 0, homePErrors.join(' || '));
await homePctx.close();

// —— 设家 pending：首次进图失败保留，重试就绪后消费 ——
const homeFctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await homeFctx.addInitScript(freezeNowScript);
await homeFctx.addInitScript(geoMockScript);
const homeFp = await homeFctx.newPage();
const homeFErrors = [];
homeFp.on('console', m => {
  if (m.type() !== 'error') return;
  const url = (m.location() && m.location().url) || '';
  const expectedAmapAbort = /net::ERR_(ABORTED|FAILED)/.test(m.text()) && /amap\.com/i.test(url);
  if (!expectedAmapAbort) homeFErrors.push(`[console.error] ${m.text()} @ ${url}`);
});
homeFp.on('pageerror', e => homeFErrors.push(`[pageerror] ${e.message}`));
await homeFp.route('https://webapi.amap.com/**', route => route.abort());
await homeFp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await homeFp.waitForSelector('.ledger-row');
await homeFp.locator('[data-action="go-set-home"]').click();
await homeFp.waitForSelector('#map-fallback:not([hidden])');
const homeFFailed = await homeFp.evaluate(() => ({
  hash: location.hash,
  pending: RoamApp.pendingHomeMenu,
  menuHidden: document.querySelector('#map-home-menu')?.hidden,
  open: RoamApp.mapView.homeMenuOpen,
  error: document.querySelector('#map-fallback')?.getAttribute('data-error') || '',
  fallbackText: document.querySelector('#map-fallback')?.innerText || ''
}));
check('设家引导：首次进图失败时保留 pending 且家菜单隐藏', homeFFailed.hash === '#/map' && homeFFailed.pending === true && homeFFailed.menuHidden === true && homeFFailed.open === false && homeFFailed.error === 'network' && homeFFailed.fallbackText.includes('重试加载'), JSON.stringify(homeFFailed));
await homeFp.evaluate(mapStubScript);
await homeFp.locator('#map-fallback [data-action="map-retry"]').click();
await homeFp.waitForFunction(() => {
  const l = document.querySelector('#map-loading');
  const menu = document.querySelector('#map-home-menu');
  return l && l.hidden && window.__mapStub.maps.length === 1 &&
    document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点' &&
    RoamApp.pendingHomeMenu === false && RoamApp.mapView.homeMenuOpen === true &&
    menu && menu.hidden === false && document.activeElement && menu.contains(document.activeElement);
});
await homeFp.waitForTimeout(150);
const homeFRetried = await homeFp.evaluate(() => {
  const menu = document.querySelector('#map-home-menu');
  const active = document.activeElement;
  return {
    maps: window.__mapStub.maps.length,
    pending: RoamApp.pendingHomeMenu,
    mode: RoamApp.mapView.mode,
    open: RoamApp.mapView.homeMenuOpen,
    pickMode: RoamApp.mapView.pickMode,
    menuHidden: menu.hidden,
    menuVisible: !!menu && !menu.hidden && menu.getBoundingClientRect().height > 0,
    focusInMenu: !!(menu && active && menu.contains(active)),
    focusAction: active ? active.getAttribute('data-action') : '',
    menuText: menu.innerText,
    fallbackHidden: document.querySelector('#map-fallback')?.hidden === true
  };
});
check('设家引导：失败后重试就绪自动打开家菜单并清零 pending，聚焦菜单首项', homeFRetried.maps === 1 && homeFRetried.pending === false && homeFRetried.mode === 'benefits' && homeFRetried.open === true && homeFRetried.pickMode === null && homeFRetried.menuHidden === false && homeFRetried.menuVisible && homeFRetried.focusInMenu && homeFRetried.focusAction === 'map-home-pick' && homeFRetried.menuText.includes('在地图上选点') && homeFRetried.menuText.includes('用当前位置设为家') && homeFRetried.fallbackHidden, JSON.stringify(homeFRetried));
check('设家引导失败重试流程无 pageerror 与非预期 console.error', homeFErrors.length === 0, homeFErrors.join(' || '));
await homeFctx.close();

// —— 已设家：权益页无提示条与「去设家」 ——
const homeActx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await homeActx.addInitScript(freezeNowScript);
const homeAp = await homeActx.newPage();
const homeAErrors = [];
homeAp.on('console', m => { if (m.type() === 'error') homeAErrors.push(`[console.error] ${m.text()}`); });
homeAp.on('pageerror', e => homeAErrors.push(`[pageerror] ${e.message}`));
await homeAp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await homeAp.waitForSelector('.ledger-row');
await homeAp.evaluate(() => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    activationDate: null, nickname: '已设家', cardPrice: 238, catalogVersion: '2027.3', referenceVersion: '2027.4',
    visits: [], plans: [], home: { lng: 108.94, lat: 34.26 }, myLocation: null
  }));
});
await homeAp.reload({ waitUntil: 'networkidle' });
await homeAp.waitForSelector('.ledger-row');
await homeAp.waitForTimeout(120);
const homeAInfo = await homeAp.evaluate(() => ({
  home: RoamApp.state.home,
  hint: document.querySelectorAll('.home-hint').length,
  buttons: document.querySelectorAll('[data-action="go-set-home"]').length
}));
check('设家引导：已设家用户权益页不显示提示条与「去设家」按钮', !!homeAInfo.home && homeAInfo.hint === 0 && homeAInfo.buttons === 0, JSON.stringify(homeAInfo));
await homeAp.locator('[data-action="benefit-view"][data-view="matrix"]').click();
await homeAp.waitForTimeout(120);
const homeAMatrix = await homeAp.evaluate(() => ({
  hint: document.querySelectorAll('.home-hint').length,
  buttons: document.querySelectorAll('[data-action="go-set-home"]').length,
  matrixHint: document.querySelectorAll('.matrix-hint').length,
  matrixVisible: !!document.querySelector('.ledger-matrix')
}));
check('设家引导：已设家用户矩阵视图无未设家提示', homeAMatrix.matrixVisible && homeAMatrix.hint === 0 && homeAMatrix.buttons === 0 && homeAMatrix.matrixHint === 0, JSON.stringify(homeAMatrix));
check('设家引导已设家流程无 console.error / pageerror', homeAErrors.length === 0, homeAErrors.join(' || '));
await homeActx.close();

// —— 设家引导：390px 与 320px 提示条不溢出且按钮可点 ——
for (const [vw, vh] of [[390, 844], [320, 640]]) {
  const homeRctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await homeRctx.addInitScript(freezeNowScript);
  await homeRctx.addInitScript(geoMockScript);
  await homeRctx.addInitScript(mapStubScript);
  const homeRp = await homeRctx.newPage();
  const homeRErrors = [];
  homeRp.on('console', m => { if (m.type() === 'error') homeRErrors.push(`[console.error] ${m.text()}`); });
  homeRp.on('pageerror', e => homeRErrors.push(`[pageerror] ${e.message}`));
  await homeRp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
  await homeRp.waitForSelector('.ledger-row');
  await homeRp.waitForTimeout(150);
  await homeRp.evaluate(() => {
    const btn = document.querySelector('#benefit-results .home-hint [data-action="go-set-home"]');
    if (btn && btn.scrollIntoView) {
      try { btn.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch (e) { /* ignore */ }
    }
  });
  await homeRp.waitForTimeout(80);
  const homeRInfo = await homeRp.evaluate(() => {
    const hint = document.querySelector('#benefit-results .home-hint');
    const btn = hint ? hint.querySelector('[data-action="go-set-home"]') : null;
    const bar = hint ? hint.nextElementSibling : null;
    const sheet = document.querySelector('.ledger-sheet');
    const hr = hint ? hint.getBoundingClientRect() : null;
    const fr = bar ? bar.getBoundingClientRect() : null;
    const sr = sheet ? sheet.getBoundingClientRect() : null;
    const br = btn ? btn.getBoundingClientRect() : null;
    const bs = btn ? getComputedStyle(btn) : null;
    const hit = br ? document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2) : null;
    return {
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      hintVisible: !!hint && !!hr && hr.width > 0 && hr.height > 0,
      hintLeft: hr ? Math.round(hr.left) : null,
      hintRight: hr ? Math.round(hr.right) : null,
      sheetLeft: sr ? Math.round(sr.left) : null,
      sheetRight: sr ? Math.round(sr.right) : null,
      insideSheet: !!hr && !!sr && hr.left >= sr.left - 0.5 && hr.right <= sr.right + 0.5,
      inViewport: !!hr && hr.left >= -0.5 && hr.right <= innerWidth + 0.5,
      btnH: br ? Math.round(br.height) : 0,
      btnW: br ? Math.round(br.width) : 0,
      btnMinH: bs ? bs.minHeight : '',
      btnHit: !!btn && !!hit && (hit === btn || btn.contains(hit)),
      hintSW: hint ? hint.scrollWidth : -1,
      hintCW: hint ? hint.clientWidth : -1,
      nextIsFilterBar: !!(bar && bar.classList.contains('filter-bar')),
      hintFilterGap: hr && fr ? Math.round(fr.top - hr.bottom) : -1
    };
  });
  check(`设家引导 ${vw}px：权益页提示条在容器内、与筛选条留有间距且无横向溢出，按钮高度 ≥44px 且可点`, homeRInfo.sw <= homeRInfo.cw + 1 && homeRInfo.hintVisible && homeRInfo.insideSheet && homeRInfo.inViewport && homeRInfo.btnH >= 44 && homeRInfo.btnW > 0 && homeRInfo.btnHit && homeRInfo.hintSW <= homeRInfo.hintCW + 1 && homeRInfo.nextIsFilterBar && homeRInfo.hintFilterGap >= 6, JSON.stringify(homeRInfo));
  await homeRp.locator('#benefit-results .home-hint [data-action="go-set-home"]').click();
  await homeRp.waitForFunction(() => location.hash === '#/map' && !!document.querySelector('.map-page'));
  check(`设家引导 ${vw}px：点击提示条「去设家」跳转地图`, (await homeRp.evaluate(() => location.hash)) === '#/map');
  check(`设家引导 ${vw}px：无 console.error / pageerror`, homeRErrors.length === 0, homeRErrors.join(' || '));
  await homeRctx.close();
}

// ———————————————————————— 第三轮 UX 补全：首页「本月可去」与权益页「只看本月」（独立上下文） ————————————————————————
const mthctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await mthctx.addInitScript(freezeNowScript);
const mthp = await mthctx.newPage();
const mthErrors = [];
mthp.on('console', m => { if (m.type() === 'error') mthErrors.push(`[console.error] ${m.text()}`); });
mthp.on('pageerror', e => mthErrors.push(`[pageerror] ${e.message}`));
await mthp.goto(BASE, { waitUntil: 'networkidle' });
await mthp.waitForSelector('.home-page');
await mthp.waitForTimeout(150);

const mthHome = await mthp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const byId = {};
  all.forEach(a => { byId[a.id] = a; });
  const month = R.monthOfISO(R.todayISO());
  const visits = window.RoamApp.state.visits;
  const block = document.querySelector('.month-block');
  const grid = document.querySelector('.home-grid');
  const shelf = document.querySelector('.city-shelf');
  const afterGrid = !!(block && grid && (grid.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING));
  const beforeShelf = !!(block && shelf && (block.compareDocumentPosition(shelf) & Node.DOCUMENT_POSITION_FOLLOWING));
  const items = [...document.querySelectorAll('.month-block .month-pick')];
  const ids = items.map(el => Number(el.getAttribute('data-id')));
  const cards = data.attractions.filter(a => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1 && !R.usageOf(a, visits).exhausted)
    .sort((a, b) => (((R.usageOf(b, visits).remaining || 0) * b.gatePrice) - ((R.usageOf(a, visits).remaining || 0) * a.gatePrice)) || (b.gatePrice - a.gatePrice) || (a.id - b.id));
  const refsList = (data.freeSpots || []).concat(data.paidSpots || []).filter(a => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1).sort((a, b) => a.id - b.id);
  const expectedIds = cards.concat(refsList).slice(0, 5).map(a => a.id);
  const cardPositions = ids.map((id, i) => (id <= 100 ? i : -1)).filter(i => i >= 0);
  const refPositions = ids.map((id, i) => (id > 100 ? i : -1)).filter(i => i >= 0);
  const refBeforeCard = refPositions.some(i => cardPositions.some(ci => ci > i));
  const itemsInfo = items.map(el => {
    const id = Number(el.getAttribute('data-id'));
    const a = byId[id];
    const u = a ? R.usageOf(a, visits) : null;
    const text = el.innerText.replace(/\s+/g, ' ').trim();
    const valueText = (el.querySelector('.pick-value')?.innerText || '').replace(/\s+/g, ' ').trim();
    let expectedValue = '';
    if (a) {
      if (R.isFreeSpot(a)) expectedValue = '免费开放地点';
      else if (R.isPaidSpot(a)) expectedValue = '参考 ¥' + R.money(a.gatePrice);
      else expectedValue = '+¥' + R.money(R.round2(a.gatePrice - a.cardPrice)) + ' 还剩 ' + (u.remaining || 0) + ' 次';
    }
    return {
      id,
      name: a ? a.name : '',
      hasName: !!a && text.includes(a.name),
      hasTag: !!el.querySelector('.pay-tag'),
      hasMonthFlag: (el.querySelector('.season-flag')?.textContent || '').trim() === '本月',
      valueText,
      expectedValue,
      valueOk: !!a && valueText.includes(expectedValue),
      ref: id > 100,
      sw: el.scrollWidth,
      cw: el.clientWidth
    };
  });
  const br = block ? block.getBoundingClientRect() : null;
  return {
    month,
    blockExists: !!block,
    afterGrid,
    beforeShelf,
    title: document.querySelector('#month-picks-title')?.textContent.trim() || '',
    sub: (block?.querySelector('.section-sub')?.textContent || '').trim(),
    link: document.querySelector('.month-block [data-action="go-month-benefits"]')?.innerText.trim() || '',
    count: items.length,
    ids,
    expectedIds,
    allKnown: ids.every(id => !!byId[id]),
    allSuitable: ids.every(id => !!byId[id] && Array.isArray(byId[id].bestMonths) && byId[id].bestMonths.indexOf(month) !== -1),
    exhaustedCards: ids.filter(id => id <= 100).filter(id => !!byId[id] && R.usageOf(byId[id], visits).exhausted),
    refBeforeCard,
    itemsInfo,
    badValues: itemsInfo.filter(it => !it.hasName || !it.hasTag || !it.hasMonthFlag || !it.valueOk).map(it => ({ id: it.id, name: it.hasName, tag: it.hasTag, flag: it.hasMonthFlag, value: it.valueText, expectedValue: it.expectedValue })),
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
    blockSW: block ? block.scrollWidth : -1,
    blockCW: block ? block.clientWidth : -1,
    blockInView: !!br && br.left >= -0.5 && br.right <= innerWidth + 0.5,
    itemOverflow: itemsInfo.filter(it => it.sw > it.cw + 1).length
  };
});
check('本月可去：首页 .month-block 位于 .home-grid 之后、.city-shelf 之前，标题/副标题/「看全部」齐全', mthHome.month === 12 && mthHome.blockExists && mthHome.afterGrid && mthHome.beforeShelf && mthHome.title === '本月可去' && mthHome.sub.includes(mthHome.month + ' 月') && mthHome.sub.includes('适宜游玩') && mthHome.sub.includes('还没用尽的年卡权益') && mthHome.link === '看全部', JSON.stringify({ month: mthHome.month, block: mthHome.blockExists, afterGrid: mthHome.afterGrid, beforeShelf: mthHome.beforeShelf, title: mthHome.title, sub: mthHome.sub, link: mthHome.link }));
check('本月可去：首页恰 5 项，均查得且适宜 12 月、年卡未用尽、参考地点排在年卡之后，与推荐排序一致', mthHome.count === 5 && JSON.stringify(mthHome.ids) === JSON.stringify(mthHome.expectedIds) && mthHome.allKnown && mthHome.allSuitable && mthHome.exhaustedCards.length === 0 && !mthHome.refBeforeCard, JSON.stringify({ count: mthHome.count, ids: mthHome.ids, expectedIds: mthHome.expectedIds, allKnown: mthHome.allKnown, allSuitable: mthHome.allSuitable, exhausted: mthHome.exhaustedCards, refBeforeCard: mthHome.refBeforeCard }));
check('本月可去：每项含名称、类型标签与「本月」标记，并按类型展示节省/剩余次数或参考说明', mthHome.itemsInfo.length === 5 && mthHome.badValues.length === 0, JSON.stringify(mthHome.badValues.length ? mthHome.badValues : mthHome.itemsInfo.map(it => ({ id: it.id, value: it.valueText }))));
check('本月可去 390px：首页本月区块与条目无横向溢出', mthHome.sw <= mthHome.cw + 1 && mthHome.blockSW <= mthHome.blockCW + 1 && mthHome.blockInView && mthHome.itemOverflow === 0, JSON.stringify({ sw: mthHome.sw, cw: mthHome.cw, blockSW: mthHome.blockSW, blockCW: mthHome.blockCW, inView: mthHome.blockInView, itemOverflow: mthHome.itemOverflow }));

const mthFirstPickName = await mthp.locator('.month-block .month-pick .pick-main > strong').first().textContent();
await mthp.locator('.month-block .month-pick').first().focus();
await mthp.keyboard.press('Enter');
await mthp.waitForSelector('#sheet[open] #sheet-title');
await mthp.waitForTimeout(100);
const mthKeyOpen = await mthp.evaluate(() => ({
  open: !!document.querySelector('#sheet')?.open,
  title: document.querySelector('#sheet-title')?.textContent.trim() || '',
  detail: !!document.querySelector('#sheet .sheet-body')
}));
check('本月可去：键盘 Enter 在首页本月条目上打开景点详情', mthKeyOpen.open && mthKeyOpen.detail && mthKeyOpen.title === (mthFirstPickName || '').trim(), JSON.stringify({ open: mthKeyOpen.open, title: mthKeyOpen.title, expected: (mthFirstPickName || '').trim() }));
await mthp.keyboard.press('Escape');
await mthp.waitForSelector('#sheet', { state: 'hidden' });
await mthp.waitForTimeout(80);
const mthFocusBack = await mthp.evaluate(() => {
  const btn = document.querySelector('.month-block .month-pick');
  return { activeIsTrigger: document.activeElement === btn, activeCls: document.activeElement ? document.activeElement.className : '' };
});
check('本月可去：关闭详情后焦点回到首页本月条目', mthFocusBack.activeIsTrigger, JSON.stringify(mthFocusBack));

// 写入 1 条已用记录后，核对「看全部」的筛选结果与待用免费价值重算
const mthSeed = await mthp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const today = R.todayISO();
  const month = R.monthOfISO(today);
  const suitableFree = data.attractions.filter(a => a.cardPrice === 0 && Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1);
  const target = suitableFree.find(a => (R.usageOf(a, []).remaining || 0) >= 2) || suitableFree[0] || data.attractions.find(a => a.cardPrice === 0);
  const st = {
    activationDate: null, nickname: '', cardPrice: 200, catalogVersion: data.meta.catalogVersion, referenceVersion: data.meta.referenceVersion,
    visits: [{ id: 'v-mth-seed', attractionId: target.id, date: today, note: '' }],
    plans: [], home: null, myLocation: null
  };
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify(st));
  return { id: target.id, name: target.name, month: month };
});
await mthp.reload({ waitUntil: 'networkidle' });
await mthp.waitForSelector('.month-block');
await mthp.waitForTimeout(120);
await mthp.locator('.month-block [data-action="go-month-benefits"]').click();
await mthp.waitForSelector('.page--ledger');
await mthp.waitForTimeout(150);

const mthBenefit = await mthp.evaluate((seedId) => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const month = R.monthOfISO(R.todayISO());
  const visits = window.RoamApp.state.visits;
  const expected = all.filter(a => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1);
  const expCard = expected.filter(a => !R.isReferenceSpot(a)).length;
  const expFree = expected.filter(a => R.isFreeSpot(a)).length;
  const expPaid = expected.filter(a => R.isPaidSpot(a)).length;
  let expWaiting = 0;
  expected.forEach(a => {
    if (R.isReferenceSpot(a)) return;
    if (a.cardPrice === 0) expWaiting += (R.usageOf(a, visits).remaining || 0) * a.gatePrice;
  });
  expWaiting = R.round2(expWaiting);
  let fullWaiting = 0;
  expected.forEach(a => {
    if (R.isReferenceSpot(a)) return;
    if (a.cardPrice === 0) fullWaiting += (R.usageOf(a, []).remaining || 0) * a.gatePrice;
  });
  fullWaiting = R.round2(fullWaiting);
  const bar = document.querySelector('#benefit-results .filter-bar');
  const toggle = document.querySelector('[data-action="benefit-month-toggle"]');
  const chips = [...document.querySelectorAll('#benefit-filter-chips .filter-chip')];
  const monthChip = chips.find(c => c.getAttribute('data-filter-key') === 'month');
  const breakdown = document.querySelector('.filter-breakdown')?.textContent || '';
  const parts = (breakdown.match(/\d+/g) || []).map(Number);
  const trect = toggle ? toggle.getBoundingClientRect() : null;
  const tools = document.querySelector('.filter-tools');
  const chipsEl = document.querySelector('#benefit-filter-chips');
  const tr = tools ? tools.getBoundingClientRect() : null;
  return {
    hash: location.hash,
    month,
    total: all.length,
    expectedCount: expected.length,
    expCard,
    expFree,
    expPaid,
    expWaiting,
    fullWaiting,
    seedUsed: visits.some(v => v && v.attractionId === seedId),
    visits: visits.length,
    count: bar ? Number(bar.getAttribute('data-result-count')) : -1,
    rows: document.querySelectorAll('#benefit-results .ledger-row').length,
    toggleExists: !!toggle,
    togglePressed: toggle ? toggle.getAttribute('aria-pressed') : '',
    toggleText: toggle ? toggle.innerText.trim() : '',
    toggleActive: toggle ? toggle.classList.contains('is-active') : false,
    toggleH: trect ? Math.round(trect.height) : 0,
    toggleInView: !!trect && trect.left >= -0.5 && trect.right <= innerWidth + 0.5,
    toolsSW: tools ? tools.scrollWidth : -1,
    toolsCW: tools ? tools.clientWidth : -1,
    toolsInView: !!tr && tr.left >= -0.5 && tr.right <= innerWidth + 0.5,
    chipsSW: chipsEl ? chipsEl.scrollWidth : -1,
    chipsCW: chipsEl ? chipsEl.clientWidth : -1,
    chipsInside: chipsEl ? chipsEl.getBoundingClientRect().left >= -0.5 && chipsEl.getBoundingClientRect().right <= innerWidth + 0.5 : false,
    monthChip: monthChip ? monthChip.innerText.replace(/\s+/g, ' ').trim() : '',
    chipCount: chips.length,
    summaryMain: (document.querySelector('.filter-summary-main')?.innerText || '').replace(/\s+/g, ' ').trim(),
    summarySub: (document.querySelector('.filter-summary-sub')?.innerText || '').replace(/\s+/g, ' ').trim(),
    breakdown,
    breakdownSum: parts.slice(0, 3).reduce((a, b) => a + b, 0),
    announcer: document.querySelector('#benefit-announcer')?.textContent.trim() || '',
    hintPresent: !!document.querySelector('#benefit-results .home-hint'),
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth
  };
}, mthSeed.id);
check('只看本月：首页点「看全部」路由到 #/benefits，开关为按下态并含 12 月，chip 为「适宜月份 12 月」', mthBenefit.hash === '#/benefits' && mthBenefit.month === 12 && mthBenefit.seedUsed && mthBenefit.toggleExists && mthBenefit.togglePressed === 'true' && mthBenefit.toggleActive && mthBenefit.toggleText.includes(mthBenefit.month + ' 月') && mthBenefit.monthChip.includes('适宜月份 ' + mthBenefit.month + ' 月') && mthBenefit.hintPresent, JSON.stringify({ hash: mthBenefit.hash, pressed: mthBenefit.togglePressed, text: mthBenefit.toggleText, active: mthBenefit.toggleActive, chip: mthBenefit.monthChip, seedUsed: mthBenefit.seedUsed, hint: mthBenefit.hintPresent }));
check('只看本月：结果数等于 CARD_DATA 中适宜 12 月的项数，摘要分项之和与结果数一致', mthBenefit.count === mthBenefit.expectedCount && mthBenefit.rows === mthBenefit.expectedCount && mthBenefit.breakdownSum === mthBenefit.expectedCount && mthBenefit.summaryMain.includes('筛出 ' + mthBenefit.expectedCount + ' 项') && mthBenefit.summaryMain.includes('年卡 ' + mthBenefit.expCard) && mthBenefit.summaryMain.includes('免费地点 ' + mthBenefit.expFree) && mthBenefit.summaryMain.includes('付费地点 ' + mthBenefit.expPaid) && mthBenefit.announcer === '筛出 ' + mthBenefit.expectedCount + ' 项', JSON.stringify({ count: mthBenefit.count, rows: mthBenefit.rows, expected: mthBenefit.expectedCount, breakdown: mthBenefit.breakdown, breakdownSum: mthBenefit.breakdownSum, summary: mthBenefit.summaryMain, announcer: mthBenefit.announcer }));
check('只看本月：待用免费价值按筛选后的年卡免费项与已用记录重算比对', mthBenefit.visits === 1 && mthBenefit.expWaiting < mthBenefit.fullWaiting && mthBenefit.summarySub.includes('待用免费价值 ¥' + expectedMoneyText(mthBenefit.expWaiting)) && mthBenefit.summarySub.includes('待用免费价值 ¥3,038.7'), JSON.stringify({ visits: mthBenefit.visits, expWaiting: mthBenefit.expWaiting, fullWaiting: mthBenefit.fullWaiting, sub: mthBenefit.summarySub }));
check('只看本月 390px：开关/筛选工具条/chips 无横向溢出且开关高度 ≥44px', mthBenefit.sw <= mthBenefit.cw + 1 && mthBenefit.toggleInView && mthBenefit.toolsInView && mthBenefit.toolsSW <= mthBenefit.toolsCW + 1 && mthBenefit.chipsInside && mthBenefit.chipsSW <= mthBenefit.chipsCW + 1 && mthBenefit.toggleH >= 44, JSON.stringify({ sw: mthBenefit.sw, cw: mthBenefit.cw, toggleInView: mthBenefit.toggleInView, toggleH: mthBenefit.toggleH, toolsSW: mthBenefit.toolsSW, toolsCW: mthBenefit.toolsCW, toolsInView: mthBenefit.toolsInView, chipsSW: mthBenefit.chipsSW, chipsCW: mthBenefit.chipsCW, chipsInside: mthBenefit.chipsInside }));

await mthp.locator('[data-action="benefit-month-toggle"]').click();
await mthp.waitForTimeout(120);
const mthOff = await mthp.evaluate(() => ({
  pressed: document.querySelector('[data-action="benefit-month-toggle"]')?.getAttribute('aria-pressed'),
  text: document.querySelector('[data-action="benefit-month-toggle"]')?.innerText.trim() || '',
  active: document.querySelector('[data-action="benefit-month-toggle"]')?.classList.contains('is-active'),
  monthChip: document.querySelectorAll('#benefit-filter-chips [data-filter-key="month"]').length,
  count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count')),
  rows: document.querySelectorAll('#benefit-results .ledger-row').length,
  announcer: document.querySelector('#benefit-announcer')?.textContent.trim() || ''
}));
check('只看本月：再次点击开关关闭，aria-pressed=false、无月份 chip、结果恢复全量', mthOff.pressed === 'false' && !mthOff.active && mthOff.text === '只看本月' && mthOff.monthChip === 0 && mthOff.count === mthBenefit.total && mthOff.rows === mthBenefit.total && mthOff.announcer === '筛出 ' + mthBenefit.total + ' 项', JSON.stringify(mthOff));

await mthp.locator('[data-action="benefit-month-toggle"]').click();
await mthp.waitForTimeout(120);
const mthOnAgain = await mthp.evaluate(() => ({
  pressed: document.querySelector('[data-action="benefit-month-toggle"]')?.getAttribute('aria-pressed'),
  text: document.querySelector('[data-action="benefit-month-toggle"]')?.innerText.trim() || '',
  monthChip: (document.querySelector('#benefit-filter-chips [data-filter-key="month"]')?.innerText || '').replace(/\s+/g, ' ').trim(),
  count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count'))
}));
check('只看本月：再次开启恢复当月筛选数量与月份 chip', mthOnAgain.pressed === 'true' && mthOnAgain.text.includes(mthBenefit.month + ' 月') && mthOnAgain.monthChip.includes('适宜月份 ' + mthBenefit.month + ' 月') && mthOnAgain.count === mthBenefit.expectedCount, JSON.stringify(mthOnAgain));

await mthp.locator('#benefit-filter-chips [data-filter-key="month"]').click();
await mthp.waitForTimeout(120);
const mthChipRemoved = await mthp.evaluate(() => ({
  pressed: document.querySelector('[data-action="benefit-month-toggle"]')?.getAttribute('aria-pressed'),
  text: document.querySelector('[data-action="benefit-month-toggle"]')?.innerText.trim() || '',
  active: document.querySelector('[data-action="benefit-month-toggle"]')?.classList.contains('is-active'),
  monthChip: document.querySelectorAll('#benefit-filter-chips [data-filter-key="month"]').length,
  chips: document.querySelectorAll('#benefit-filter-chips .filter-chip').length,
  count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count')),
  rows: document.querySelectorAll('#benefit-results .ledger-row').length
}));
check('只看本月：点月份 chip 的移除后结果恢复全量且开关关闭', mthChipRemoved.pressed === 'false' && !mthChipRemoved.active && mthChipRemoved.text === '只看本月' && mthChipRemoved.monthChip === 0 && mthChipRemoved.chips === 0 && mthChipRemoved.count === mthBenefit.total && mthChipRemoved.rows === mthBenefit.total, JSON.stringify(mthChipRemoved));

await mthp.locator('[data-action="benefit-month-toggle"]').click();
await mthp.waitForTimeout(120);
await mthp.locator('#benefit-results .filter-bar [data-action="clear-filters"]').click();
await mthp.waitForTimeout(150);
const mthCleared = await mthp.evaluate(() => ({
  pressed: document.querySelector('[data-action="benefit-month-toggle"]')?.getAttribute('aria-pressed'),
  text: document.querySelector('[data-action="benefit-month-toggle"]')?.innerText.trim() || '',
  monthChip: document.querySelectorAll('#benefit-filter-chips [data-filter-key="month"]').length,
  chips: document.querySelectorAll('#benefit-filter-chips .filter-chip').length,
  count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count')),
  rows: document.querySelectorAll('#benefit-results .ledger-row').length
}));
check('只看本月：开启后点「清空筛选」恢复全量且开关关闭', mthCleared.pressed === 'false' && mthCleared.text === '只看本月' && mthCleared.monthChip === 0 && mthCleared.chips === 0 && mthCleared.count === mthBenefit.total && mthCleared.rows === mthBenefit.total, JSON.stringify(mthCleared));

// 叠加筛选：月份 × 城市 × 状态 + 矩阵视图
await mthp.locator('[data-action="benefit-month-toggle"]').click();
await mthp.waitForTimeout(100);
if (await mthp.locator('#benefit-filter-panel').isHidden()) {
  await mthp.locator('#benefit-filter-toggle').click();
  await mthp.waitForTimeout(120);
}
await mthp.selectOption('#filter-city', '西安');
await mthp.waitForTimeout(120);
await mthp.selectOption('#filter-status', 'unused');
await mthp.waitForTimeout(150);
const mthCombo = await mthp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const month = R.monthOfISO(R.todayISO());
  const visits = window.RoamApp.state.visits;
  const expectedIds = all.filter(a => a.city === '西安' && Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1 && R.usageOf(a, visits).used === 0).map(a => a.id);
  const ids = [...document.querySelectorAll('#benefit-results .ledger-row')].map(el => Number(el.getAttribute('data-id')));
  const chips = [...document.querySelectorAll('#benefit-filter-chips .filter-chip')].map(c => ({ key: c.getAttribute('data-filter-key'), text: c.innerText.replace(/\s+/g, ' ').trim() }));
  return {
    month,
    expectedIds,
    ids,
    count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count')),
    rows: ids.length,
    togglePressed: document.querySelector('[data-action="benefit-month-toggle"]')?.getAttribute('aria-pressed'),
    chips,
    announcer: document.querySelector('#benefit-announcer')?.textContent.trim() || ''
  };
});
check('只看本月：与城市「西安」+ 状态「未使用」叠加，结果均满足西安/当月适宜/未使用且数量与页面内计算一致', mthCombo.count === mthCombo.expectedIds.length && mthCombo.rows === mthCombo.expectedIds.length && JSON.stringify(mthCombo.ids.slice().sort((a, b) => a - b)) === JSON.stringify(mthCombo.expectedIds.slice().sort((a, b) => a - b)) && mthCombo.togglePressed === 'true' && mthCombo.chips.length === 3 && mthCombo.chips.some(c => c.key === 'month' && c.text.includes('适宜月份 ' + mthCombo.month + ' 月')) && mthCombo.chips.some(c => c.key === 'city' && c.text.includes('西安')) && mthCombo.chips.some(c => c.key === 'status' && c.text.includes('未使用')) && mthCombo.announcer === '筛出 ' + mthCombo.expectedIds.length + ' 项', JSON.stringify({ count: mthCombo.count, expected: mthCombo.expectedIds.length, ids: mthCombo.ids, expectedIds: mthCombo.expectedIds, chips: mthCombo.chips, announcer: mthCombo.announcer }));

await mthp.locator('[data-action="benefit-view"][data-view="matrix"]').click();
await mthp.waitForTimeout(150);
const mthMatrix = await mthp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const byId = {};
  all.forEach(a => { byId[a.id] = a; });
  const month = R.monthOfISO(R.todayISO());
  const visits = window.RoamApp.state.visits;
  const expectedIds = all.filter(a => a.city === '西安' && Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1 && R.usageOf(a, visits).used === 0).map(a => a.id).sort((a, b) => a - b);
  const rows = [...document.querySelectorAll('.ledger-matrix tbody tr')];
  const chips = [...document.querySelectorAll('.ledger-matrix .mx-chip')];
  const chipIds = chips.map(c => Number(c.getAttribute('data-id')));
  const bad = chipIds.filter(id => !byId[id] || !Array.isArray(byId[id].bestMonths) || byId[id].bestMonths.indexOf(month) === -1);
  const uniq = [...new Set(chipIds)].sort((a, b) => a - b);
  return {
    rows: rows.length,
    chipCount: chips.length,
    bad,
    uniq,
    expectedIds,
    hintPresent: !!document.querySelector('#benefit-results .home-hint'),
    togglePressed: document.querySelector('[data-action="benefit-month-toggle"]')?.getAttribute('aria-pressed'),
    count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count'))
  };
});
check('只看本月：切到「月份 × 距离」仍有 12 行，所有 chip 均适宜 12 月且与叠加筛选集合一致', mthMatrix.rows === 12 && mthMatrix.chipCount > 0 && mthMatrix.bad.length === 0 && JSON.stringify(mthMatrix.uniq) === JSON.stringify(mthMatrix.expectedIds) && mthMatrix.count === mthMatrix.expectedIds.length && mthMatrix.togglePressed === 'true' && mthMatrix.hintPresent, JSON.stringify({ rows: mthMatrix.rows, chips: mthMatrix.chipCount, bad: mthMatrix.bad, uniq: mthMatrix.uniq, expected: mthMatrix.expectedIds, hint: mthMatrix.hintPresent }));

await mthp.locator('#benefit-results .filter-bar [data-action="clear-filters"]').click();
await mthp.waitForTimeout(150);
await mthp.locator('[data-action="benefit-view"][data-view="list"]').click();
await mthp.waitForTimeout(120);
await mthp.locator('[data-action="benefit-month-toggle"]').click();
await mthp.waitForTimeout(100);
await mthp.fill('#benefit-search', '不存在的关键词task3');
await mthp.waitForTimeout(150);
const mthEmpty = await mthp.evaluate(() => {
  const empty = document.querySelector('#benefit-results .empty-state--ledger');
  const r = empty ? empty.getBoundingClientRect() : null;
  return {
    emptyVisible: !!empty && !!r && r.width > 0 && r.height > 0,
    text: (empty?.innerText || '').replace(/\s+/g, ' ').trim(),
    clearBtn: !!empty?.querySelector('[data-action="clear-filters"]'),
    hintPresent: !!document.querySelector('#benefit-results .home-hint'),
    togglePressed: document.querySelector('[data-action="benefit-month-toggle"]')?.getAttribute('aria-pressed'),
    count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count'))
  };
});
check('只看本月：启用后搜索不存在的词显示空态，含「只看本月」提示与清空按钮，设家提示条保留', mthEmpty.emptyVisible && mthEmpty.text.includes('只看本月') && mthEmpty.text.includes('若启用了『只看本月』，可移除该条件或放宽其他筛选。') && mthEmpty.clearBtn && mthEmpty.hintPresent && mthEmpty.togglePressed === 'true' && mthEmpty.count === 0, JSON.stringify(mthEmpty));
await mthp.locator('#benefit-results .empty-state [data-action="clear-filters"]').click();
await mthp.waitForTimeout(150);
const mthRecovered = await mthp.evaluate(() => ({
  count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count')),
  rows: document.querySelectorAll('#benefit-results .ledger-row').length,
  pressed: document.querySelector('[data-action="benefit-month-toggle"]')?.getAttribute('aria-pressed'),
  text: document.querySelector('[data-action="benefit-month-toggle"]')?.innerText.trim() || '',
  search: document.querySelector('#benefit-search')?.value
}));
check('只看本月：空态点「清空全部筛选」恢复全量且开关关闭、搜索清空', mthRecovered.count === mthBenefit.total && mthRecovered.rows === mthBenefit.total && mthRecovered.pressed === 'false' && mthRecovered.text === '只看本月' && mthRecovered.search === '', JSON.stringify(mthRecovered));
check('本月可去与只看本月 390px 流程无 console.error / pageerror', mthErrors.length === 0, mthErrors.join(' || '));
await mthctx.close();

// —— 320px：首页本月区块与权益页开关/工具条/chips 不溢出 ——
const mthSctx = await browser.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await mthSctx.addInitScript(freezeNowScript);
const mthSp = await mthSctx.newPage();
const mthSErrors = [];
mthSp.on('console', m => { if (m.type() === 'error') mthSErrors.push(`[console.error] ${m.text()}`); });
mthSp.on('pageerror', e => mthSErrors.push(`[pageerror] ${e.message}`));
await mthSp.goto(BASE, { waitUntil: 'networkidle' });
await mthSp.waitForSelector('.month-block');
await mthSp.waitForTimeout(150);
const mthHome320 = await mthSp.evaluate(() => {
  const doc = document.documentElement;
  const block = document.querySelector('.month-block');
  const br = block.getBoundingClientRect();
  const items = [...document.querySelectorAll('.month-block .month-pick')];
  return {
    sw: doc.scrollWidth,
    cw: doc.clientWidth,
    count: items.length,
    blockSW: block.scrollWidth,
    blockCW: block.clientWidth,
    blockInView: br.left >= -0.5 && br.right <= innerWidth + 0.5,
    itemOverflow: items.filter(el => el.scrollWidth > el.clientWidth + 1).length,
    itemInView: items.every(el => { const r = el.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; })
  };
});
check('本月可去 320px：首页本月区块 5 项在视口内且无横向溢出', mthHome320.count === 5 && mthHome320.sw <= mthHome320.cw + 1 && mthHome320.blockSW <= mthHome320.blockCW + 1 && mthHome320.blockInView && mthHome320.itemOverflow === 0 && mthHome320.itemInView, JSON.stringify(mthHome320));
await mthSp.locator('.month-block [data-action="go-month-benefits"]').click();
await mthSp.waitForSelector('.page--ledger');
await mthSp.waitForTimeout(150);
const mthBenefit320 = await mthSp.evaluate(() => {
  const R = window.RoamCore;
  const doc = document.documentElement;
  const month = R.monthOfISO(R.todayISO());
  const toggle = document.querySelector('[data-action="benefit-month-toggle"]');
  const tools = document.querySelector('.filter-tools');
  const chips = document.querySelector('#benefit-filter-chips');
  const tr = toggle.getBoundingClientRect();
  const tor = tools.getBoundingClientRect();
  const cr = chips.getBoundingClientRect();
  return {
    month,
    sw: doc.scrollWidth,
    cw: doc.clientWidth,
    toggleH: Math.round(tr.height),
    toggleInView: tr.left >= -0.5 && tr.right <= innerWidth + 0.5,
    toolsSW: tools.scrollWidth,
    toolsCW: tools.clientWidth,
    toolsInView: tor.left >= -0.5 && tor.right <= innerWidth + 0.5,
    chipsSW: chips.scrollWidth,
    chipsCW: chips.clientWidth,
    chipsInView: cr.left >= -0.5 && cr.right <= innerWidth + 0.5,
    pressed: toggle.getAttribute('aria-pressed'),
    chipText: (chips.querySelector('[data-filter-key="month"]')?.innerText || '').replace(/\s+/g, ' ').trim(),
    count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count'))
  };
});
check('只看本月 320px：开关高度 ≥44px，开关/筛选工具条/月份 chip 在视口内且无横向溢出', mthBenefit320.sw <= mthBenefit320.cw + 1 && mthBenefit320.toggleH >= 44 && mthBenefit320.toggleInView && mthBenefit320.toolsSW <= mthBenefit320.toolsCW + 1 && mthBenefit320.toolsInView && mthBenefit320.chipsSW <= mthBenefit320.chipsCW + 1 && mthBenefit320.chipsInView && mthBenefit320.pressed === 'true' && mthBenefit320.chipText.includes('适宜月份 ' + mthBenefit320.month + ' 月') && mthBenefit320.count > 0, JSON.stringify(mthBenefit320));
check('本月可去与只看本月 320px 流程无 console.error / pageerror', mthSErrors.length === 0, mthSErrors.join(' || '));
await mthSctx.close();

// —— 1280px 桌面：只看本月开关与月份 chip 可见可用 ——
const mthDctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
await mthDctx.addInitScript(freezeNowScript);
const mthDp = await mthDctx.newPage();
const mthDErrors = [];
mthDp.on('console', m => { if (m.type() === 'error') mthDErrors.push(`[console.error] ${m.text()}`); });
mthDp.on('pageerror', e => mthDErrors.push(`[pageerror] ${e.message}`));
await mthDp.goto(BASE, { waitUntil: 'networkidle' });
await mthDp.waitForSelector('.month-block');
await mthDp.waitForTimeout(120);
await mthDp.locator('.month-block [data-action="go-month-benefits"]').click();
await mthDp.waitForSelector('.page--ledger');
await mthDp.waitForTimeout(150);
const mthDesktopActive = await mthDp.evaluate(() => {
  const R = window.RoamCore;
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const month = R.monthOfISO(R.todayISO());
  const expectedCount = all.filter(a => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(month) !== -1).length;
  const doc = document.documentElement;
  const toggle = document.querySelector('[data-action="benefit-month-toggle"]');
  const chip = document.querySelector('#benefit-filter-chips [data-filter-key="month"]');
  const tools = document.querySelector('.filter-tools');
  const panel = document.querySelector('#benefit-filter-panel');
  const filterToggle = document.querySelector('#benefit-filter-toggle');
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const tr = toggle ? toggle.getBoundingClientRect() : null;
  const cr = chip ? chip.getBoundingClientRect() : null;
  const hitAt = el => { if (!el) return false; const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && (hit === el || el.contains(hit)); };
  return {
    month,
    total: all.length,
    expectedCount,
    count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count')),
    rows: document.querySelectorAll('#benefit-results .ledger-row').length,
    toggleVisible: visible(toggle),
    toggleInView: !!tr && tr.left >= -0.5 && tr.right <= innerWidth + 0.5 && tr.top >= -0.5 && tr.bottom <= innerHeight + 0.5,
    toggleHit: hitAt(toggle),
    toggleH: tr ? Math.round(tr.height) : 0,
    togglePressed: toggle ? toggle.getAttribute('aria-pressed') : '',
    toggleText: toggle ? toggle.innerText.trim() : '',
    toggleActive: toggle ? toggle.classList.contains('is-active') : false,
    chipVisible: visible(chip),
    chipInView: !!cr && cr.left >= -0.5 && cr.right <= innerWidth + 0.5 && cr.top >= -0.5 && cr.bottom <= innerHeight + 0.5,
    chipHit: hitAt(chip),
    chipText: chip ? chip.innerText.replace(/\s+/g, ' ').trim() : '',
    toolsVisible: visible(tools),
    panelVisible: visible(panel),
    filterToggleHidden: !visible(filterToggle),
    sw: doc.scrollWidth,
    cw: doc.clientWidth,
    scrollY: window.scrollY
  };
});
check('只看本月 1280px：首页「看全部」后开关与月份 chip 在桌面可见、在视口内且可点，筛选面板常驻', mthDesktopActive.month === 12 && mthDesktopActive.toggleVisible && mthDesktopActive.toggleInView && mthDesktopActive.toggleHit && mthDesktopActive.toggleH >= 44 && mthDesktopActive.togglePressed === 'true' && mthDesktopActive.toggleActive && mthDesktopActive.toggleText.includes(mthDesktopActive.month + ' 月') && mthDesktopActive.chipVisible && mthDesktopActive.chipInView && mthDesktopActive.chipHit && mthDesktopActive.chipText.includes('适宜月份 ' + mthDesktopActive.month + ' 月') && mthDesktopActive.toolsVisible && mthDesktopActive.panelVisible && mthDesktopActive.filterToggleHidden && mthDesktopActive.count === mthDesktopActive.expectedCount && mthDesktopActive.rows === mthDesktopActive.expectedCount && mthDesktopActive.sw <= mthDesktopActive.cw + 1 && mthDesktopActive.scrollY === 0, JSON.stringify(mthDesktopActive));
if (mthDesktopActive.toggleVisible) await mthDp.locator('[data-action="benefit-month-toggle"]').click();
else await mthDp.evaluate(() => document.querySelector('[data-action="benefit-month-toggle"]').click());
await mthDp.waitForTimeout(120);
const mthDesktopOff = await mthDp.evaluate(() => {
  const toggle = document.querySelector('[data-action="benefit-month-toggle"]');
  const chip = document.querySelector('#benefit-filter-chips [data-filter-key="month"]');
  const r = toggle ? toggle.getBoundingClientRect() : null;
  const s = toggle ? getComputedStyle(toggle) : null;
  return {
    toggleVisible: !!toggle && !!s && s.display !== 'none' && !!r && r.width > 0 && r.height > 0,
    pressed: toggle ? toggle.getAttribute('aria-pressed') : '',
    text: toggle ? toggle.innerText.trim() : '',
    active: toggle ? toggle.classList.contains('is-active') : false,
    monthChip: document.querySelectorAll('#benefit-filter-chips [data-filter-key="month"]').length,
    chipVisible: !!chip && getComputedStyle(chip).display !== 'none' && chip.getBoundingClientRect().width > 0,
    count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count')),
    rows: document.querySelectorAll('#benefit-results .ledger-row').length
  };
});
check('只看本月 1280px：点击开关关闭后 aria-pressed=false、月份 chip 消失、结果恢复全量', mthDesktopOff.toggleVisible && mthDesktopOff.pressed === 'false' && mthDesktopOff.text === '只看本月' && !mthDesktopOff.active && mthDesktopOff.monthChip === 0 && !mthDesktopOff.chipVisible && mthDesktopOff.count === mthDesktopActive.total && mthDesktopOff.rows === mthDesktopActive.total, JSON.stringify(mthDesktopOff));
if (mthDesktopOff.toggleVisible) await mthDp.locator('[data-action="benefit-month-toggle"]').click();
else await mthDp.evaluate(() => document.querySelector('[data-action="benefit-month-toggle"]').click());
await mthDp.waitForTimeout(120);
const mthDesktopOn = await mthDp.evaluate(() => {
  const toggle = document.querySelector('[data-action="benefit-month-toggle"]');
  const chip = document.querySelector('#benefit-filter-chips [data-filter-key="month"]');
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const cr = chip ? chip.getBoundingClientRect() : null;
  return {
    pressed: toggle ? toggle.getAttribute('aria-pressed') : '',
    text: toggle ? toggle.innerText.trim() : '',
    active: toggle ? toggle.classList.contains('is-active') : false,
    chipVisible: visible(chip),
    chipInView: !!cr && cr.left >= -0.5 && cr.right <= innerWidth + 0.5,
    chipText: chip ? chip.innerText.replace(/\s+/g, ' ').trim() : '',
    count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count'))
  };
});
check('只看本月 1280px：再次开启恢复当月结果与可见月份 chip', mthDesktopOn.pressed === 'true' && mthDesktopOn.active && mthDesktopOn.text.includes(mthDesktopActive.month + ' 月') && mthDesktopOn.chipVisible && mthDesktopOn.chipInView && mthDesktopOn.chipText.includes('适宜月份 ' + mthDesktopActive.month + ' 月') && mthDesktopOn.count === mthDesktopActive.expectedCount, JSON.stringify(mthDesktopOn));
if (mthDesktopOn.chipVisible) await mthDp.locator('#benefit-filter-chips [data-filter-key="month"]').click();
else await mthDp.evaluate(() => document.querySelector('#benefit-filter-chips [data-filter-key="month"]').click());
await mthDp.waitForTimeout(120);
const mthDesktopRemoved = await mthDp.evaluate(() => {
  const toggle = document.querySelector('[data-action="benefit-month-toggle"]');
  return {
    pressed: toggle ? toggle.getAttribute('aria-pressed') : '',
    text: toggle ? toggle.innerText.trim() : '',
    active: toggle ? toggle.classList.contains('is-active') : false,
    monthChip: document.querySelectorAll('#benefit-filter-chips [data-filter-key="month"]').length,
    chips: document.querySelectorAll('#benefit-filter-chips .filter-chip').length,
    count: Number(document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count')),
    rows: document.querySelectorAll('#benefit-results .ledger-row').length
  };
});
check('只看本月 1280px：点击月份 chip 移除后恢复全量且开关关闭', mthDesktopRemoved.pressed === 'false' && mthDesktopRemoved.text === '只看本月' && !mthDesktopRemoved.active && mthDesktopRemoved.monthChip === 0 && mthDesktopRemoved.chips === 0 && mthDesktopRemoved.count === mthDesktopActive.total && mthDesktopRemoved.rows === mthDesktopActive.total, JSON.stringify(mthDesktopRemoved));
check('本月可去与只看本月 1280px 流程无 console.error / pageerror', mthDErrors.length === 0, mthDErrors.join(' || '));
await mthDctx.close();

// ———————————————————————— 第三轮 UX 补全：地图「适宜月份」筛选（独立上下文） ————————————————————————
const mmMonthLabels = ['全部月份', '1 月', '2 月', '3 月', '4 月', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '11 月', '12 月'];
const mmMonthValues = ['all', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const mmExpectedState = async (pg, opts) => pg.evaluate((o) => {
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const hasMonth = (a, mon) => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(mon) !== -1;
  const month = (o && o.month !== null && o.month !== undefined) ? Number(o.month) : null;
  const expected = month === null ? null : all.filter(a => hasMonth(a, month) && (!o.city || a.city === o.city)).map(a => a.id).sort((a, b) => a - b);
  const pins = window.__mapStub.activeMarkers.filter(mk => mk.visible && String(mk.content).indexOf('map-pin') !== -1);
  const pinIds = pins.map(mk => mk.extData && mk.extData.attractionId).filter(v => v != null).map(Number).sort((a, b) => a - b);
  const domPins = [...document.querySelectorAll('#map-canvas .map-pin[data-attraction-id]')];
  const domIds = domPins.map(el => Number(el.getAttribute('data-attraction-id'))).sort((a, b) => a - b);
  const selectedPins = domPins.filter(el => el.classList.contains('is-selected')).map(el => Number(el.getAttribute('data-attraction-id')));
  const card = document.querySelector('#map-card');
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const label = btn ? btn.querySelector('.map-filter-toggle-label') : null;
  const countEl = document.querySelector('#map-count');
  const monthSelect = document.querySelector('#map-filter-month');
  return {
    total: all.length,
    expected: expected,
    expectedCount: expected ? expected.length : null,
    count: countEl ? countEl.textContent : '',
    benefitPins: window.__mapStub.activeCounts().benefitPins,
    pinIds: pinIds,
    domIds: domIds,
    allSuitable: month === null ? null : pinIds.every(id => { const a = all.find(x => x.id === id); return !!a && hasMonth(a, month); }),
    stateMonth: RoamApp.mapView.month,
    selectVal: monthSelect ? monthSelect.value : '',
    filterLabel: label ? label.textContent.trim() : '',
    filterAria: btn ? btn.getAttribute('aria-label') : '',
    selectedId: RoamApp.mapView.selectedId,
    pending: RoamApp.pendingMapAttractionId,
    selectedPinIds: selectedPins,
    cardVisible: !!card && !card.hidden,
    cardTitle: card && card.querySelector('.map-card-title') ? card.querySelector('.map-card-title').textContent : ''
  };
}, opts);

// —— 1280×900 桌面：选项/默认值、筛选计数与集合、城市叠加、空态与清除、跳转重置、行程地图不受影响 ——
const mmDctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
await mmDctx.addInitScript(freezeNowScript);
await mmDctx.addInitScript(mapStubScript);
await mmDctx.addInitScript(() => {
  try {
    localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
      activationDate: null, nickname: '', cardPrice: 200, catalogVersion: '2027.3', referenceVersion: '2027.4',
      visits: [],
      plans: [{ id: 'mm-plan-1', title: '月份测试行程', date: '2026-12-26', note: '', stops: [6, 5], createdAt: '' }],
      home: null, myLocation: null
    }));
  } catch (e) { /* ignore */ }
});
const mmDp = await mmDctx.newPage();
const mmDErrors = [];
mmDp.on('console', m => { if (m.type() === 'error') mmDErrors.push(`[console.error] ${m.text()}`); });
mmDp.on('pageerror', e => mmDErrors.push(`[pageerror] ${e.message}`));
const mmSettle = async (ms = 160) => mmDp.waitForTimeout(ms);
await mmDp.goto(BASE + '#/map', { waitUntil: 'networkidle' });
await mmDp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
await mmSettle(120);
await mmDp.locator('[data-action="map-filter-toggle"]').click(); await mmSettle();
const mmInit = await mmDp.evaluate(() => {
  const panel = document.querySelector('#map-filter-panel');
  const ids = [...panel.querySelectorAll('select')].map(s => s.id);
  const sel = document.querySelector('#map-filter-month');
  const wrap = sel ? sel.closest('label') : null;
  return {
    panelOpen: !panel.hidden,
    ids: ids,
    exists: !!sel,
    opts: sel ? [...sel.options].map(o => ({ v: o.value, t: o.textContent })) : [],
    value: sel ? sel.value : '',
    stateMonth: RoamApp.mapView.month,
    aria: sel ? sel.getAttribute('aria-label') : '',
    dataFilter: sel ? sel.getAttribute('data-map-filter') : '',
    hiddenLabel: wrap ? (wrap.querySelector('.visually-hidden')?.textContent || '') : '',
    cols: getComputedStyle(panel).gridTemplateColumns.split(' ').filter(Boolean).length
  };
});
check('地图月份筛选：面板第 6 个下拉为适宜月份，选项为全部月份 + 1–12 月且默认 all，桌面 6 列一行',
  mmInit.panelOpen && mmInit.exists && mmInit.ids.length === 6 && mmInit.ids[5] === 'map-filter-month' &&
  JSON.stringify(mmInit.opts.map(o => o.v + ':' + o.t)) === JSON.stringify(mmMonthValues.map((v, i) => v + ':' + mmMonthLabels[i])) &&
  mmInit.value === 'all' && mmInit.stateMonth === 'all' && mmInit.aria === '按适宜月份筛选' && mmInit.dataFilter === 'month' &&
  mmInit.hiddenLabel === '适宜月份' && mmInit.cols === 6,
  JSON.stringify(mmInit));

await mmDp.selectOption('#map-filter-month', '12'); await mmSettle(180);
const mm12 = await mmExpectedState(mmDp, { month: 12 });
check('地图月份 12 月：计数 N/213、图钉数与集合均按 CARD_DATA 适宜 12 月计算，按钮为 收起筛选 · 1',
  mm12.total === 213 && mm12.count === '显示 ' + mm12.expectedCount + ' / 213 处地点' && mm12.benefitPins === mm12.expectedCount &&
  JSON.stringify(mm12.pinIds) === JSON.stringify(mm12.expected) && JSON.stringify(mm12.domIds) === JSON.stringify(mm12.expected) && mm12.allSuitable &&
  mm12.stateMonth === '12' && mm12.selectVal === '12' && mm12.filterLabel === '收起筛选 · 1' && mm12.filterAria === '筛选条件，已启用 1 项',
  JSON.stringify({ n: mm12.expectedCount, count: mm12.count, pins: mm12.benefitPins, label: mm12.filterLabel }));

await mmDp.selectOption('#map-city', '西安'); await mmSettle(180);
const mm12xian = await mmExpectedState(mmDp, { month: 12, city: '西安' });
check('地图月份 12 月 + 城市西安：显示交集数量与图钉集合',
  mm12xian.expectedCount < mm12.expectedCount && mm12xian.count === '显示 ' + mm12xian.expectedCount + ' / 213 处地点' &&
  mm12xian.benefitPins === mm12xian.expectedCount && JSON.stringify(mm12xian.pinIds) === JSON.stringify(mm12xian.expected) &&
  JSON.stringify(mm12xian.domIds) === JSON.stringify(mm12xian.expected) && mm12xian.stateMonth === '12' && mm12xian.selectVal === '12' &&
  mm12xian.filterLabel === '收起筛选 · 1',
  JSON.stringify({ n: mm12xian.expectedCount, count: mm12xian.count, pins: mm12xian.benefitPins }));

await mmDp.selectOption('#map-city', '全部'); await mmDp.selectOption('#map-filter-month', '7'); await mmSettle(180);
const mm7 = await mmExpectedState(mmDp, { month: 7 });
check('地图月份 7 月：计数与图钉集合按 CARD_DATA 重新计算且区别于 12 月',
  JSON.stringify(mm7.expected) !== JSON.stringify(mm12.expected) && mm7.expectedCount > 0 &&
  mm7.count === '显示 ' + mm7.expectedCount + ' / 213 处地点' && mm7.benefitPins === mm7.expectedCount &&
  JSON.stringify(mm7.pinIds) === JSON.stringify(mm7.expected) && JSON.stringify(mm7.domIds) === JSON.stringify(mm7.expected) && mm7.allSuitable &&
  mm7.stateMonth === '7' && mm7.selectVal === '7' && mm7.filterLabel === '收起筛选 · 1',
  JSON.stringify({ n: mm7.expectedCount, count: mm7.count, pins: mm7.benefitPins }));

await mmDp.selectOption('#map-filter-month', '12'); await mmSettle(140);
await mmDp.fill('#map-search', '不存在xyz'); await mmSettle(180);
const mmEmpty = await mmDp.evaluate(() => {
  const empty = document.querySelector('#map-empty');
  const copy = empty ? empty.innerText : '';
  return { visible: !!empty && !empty.hidden && empty.getBoundingClientRect().height > 0, copy: copy, count: document.querySelector('#map-count')?.textContent || '' };
});
check('地图月份 + 无结果关键词：显示空态且文案含「月份」、计数为 0/213',
  mmEmpty.visible && mmEmpty.copy.includes('没有符合条件的地点') && mmEmpty.copy.includes('月份') && mmEmpty.copy.includes('213 处地点') && mmEmpty.count === '显示 0 / 213 处地点',
  JSON.stringify({ visible: mmEmpty.visible, count: mmEmpty.count, copy: mmEmpty.copy.replace(/\n/g, ' | ') }));
await mmDp.locator('#map-empty [data-action="map-clear-filters"]').click(); await mmSettle(180);
const mmCleared = await mmExpectedState(mmDp, { month: null });
const mmClearUi = await mmDp.evaluate(() => {
  const panel = document.querySelector('#map-filter-panel');
  const btn = document.querySelector('[data-action="map-filter-toggle"]');
  const label = btn.querySelector('.map-filter-toggle-label').textContent.trim();
  return {
    city: document.getElementById('map-city').value,
    query: document.getElementById('map-search').value,
    month: RoamApp.mapView.month,
    monthSelect: document.getElementById('map-filter-month').value,
    panelValues: ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable', 'map-filter-month'].map(id => document.getElementById(id).value),
    label: label,
    aria: btn.getAttribute('aria-label'),
    expanded: btn.getAttribute('aria-expanded'),
    panelHidden: panel.hidden,
    emptyHidden: document.querySelector('#map-empty').hidden,
    focus: document.activeElement ? document.activeElement.id : ''
  };
});
check('地图空态「清除筛选」：月份与其他筛选复位为 all、恢复 213 项、按钮计数为 0 且聚焦搜索框',
  mmClearUi.month === 'all' && mmClearUi.monthSelect === 'all' && mmClearUi.city === '全部' && mmClearUi.query === '' &&
  JSON.stringify(mmClearUi.panelValues) === JSON.stringify(['全部', '全部', 'all', 'all', 'all', 'all']) &&
  mmCleared.benefitPins === 213 && mmCleared.cardVisible === false && mmCleared.selectedId === null &&
  mmClearUi.label === '收起筛选' && !mmClearUi.label.includes('·') && mmClearUi.aria === '筛选条件' && mmClearUi.expanded === 'true' && !mmClearUi.panelHidden &&
  mmClearUi.emptyHidden && mmClearUi.focus === 'map-search',
  JSON.stringify(mmClearUi));

// —— 跳转重置 / 保留：月份 7 + 目标是否适宜 7 月 ——
const mmTargets = await mmDp.evaluate(() => {
  const list = window.CARD_DATA.attractions;
  const has = (a, m) => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(m) !== -1;
  const no7 = list.find(a => !has(a, 7));
  const yes7 = list.find(a => has(a, 7));
  const all = window.CARD_DATA.attractions.concat(window.CARD_DATA.freeSpots || [], window.CARD_DATA.paidSpots || []);
  return { no7: { id: no7.id, name: no7.name }, yes7: { id: yes7.id, name: yes7.name }, n7: all.filter(a => has(a, 7)).length };
});
const mmOpenTargetMap = async (target, expectedMaps) => {
  await mmDp.locator('.spine-nav [data-nav="benefits"]').click();
  await mmDp.waitForSelector('.ledger-row[data-id="' + target.id + '"]');
  await mmDp.locator('.ledger-row[data-id="' + target.id + '"]').click();
  await mmDp.waitForSelector('#sheet[open] #log-visit-form');
  await mmDp.locator('#sheet .detail-intro .detail-map-btn[data-action="show-on-map"]').click();
  await mmDp.waitForFunction(({ id, maps }) => {
    const l = document.querySelector('#map-loading');
    const card = document.querySelector('#map-card');
    return location.hash === '#/map' && l && l.hidden && window.__mapStub.maps.length === maps &&
      RoamApp.pendingMapAttractionId === null && RoamApp.mapView.selectedId === id &&
      card && !card.hidden && !!card.querySelector('.map-card-title');
  }, { id: target.id, maps: expectedMaps });
  await mmSettle(180);
};
await mmDp.selectOption('#map-filter-month', '7'); await mmSettle(160);
await mmOpenTargetMap(mmTargets.no7, 2);
const mmJumpReset = await mmExpectedState(mmDp, { month: null });
const mmJumpResetUi = await mmDp.evaluate(() => ({
  month: RoamApp.mapView.month,
  monthSelect: document.getElementById('map-filter-month').value,
  city: RoamApp.mapView.city,
  query: RoamApp.mapView.query,
  panelHidden: document.querySelector('#map-filter-panel').hidden,
  filterLabel: document.querySelector('[data-action="map-filter-toggle"] .map-filter-toggle-label').textContent.trim()
}));
check('跳转重置：月份 7 隐藏目标时，从权益详情「在地图上看」后月份重置为 all、恢复 213 项，目标选中且地点卡可见',
  mmJumpResetUi.month === 'all' && mmJumpResetUi.monthSelect === 'all' && mmJumpResetUi.city === '全部' && mmJumpResetUi.query === '' &&
  mmJumpResetUi.panelHidden && mmJumpResetUi.filterLabel === '筛选' &&
  mmJumpReset.benefitPins === 213 && mmJumpReset.count === '显示 213 / 213 处地点' && mmJumpReset.selectedId === mmTargets.no7.id && mmJumpReset.pending === null &&
  mmJumpReset.cardVisible && mmJumpReset.selectedPinIds.length === 1 && mmJumpReset.selectedPinIds[0] === mmTargets.no7.id,
  JSON.stringify({ ui: mmJumpResetUi, selectedId: mmJumpReset.selectedId, target: mmTargets.no7.id, count: mmJumpReset.count }));

await mmDp.locator('[data-action="map-filter-toggle"]').click(); await mmSettle(140);
await mmDp.selectOption('#map-filter-month', '7'); await mmSettle(180);
const mm7before = await mmExpectedState(mmDp, { month: 7 });
await mmOpenTargetMap(mmTargets.yes7, 3);
const mmJumpKeep = await mmExpectedState(mmDp, { month: 7 });
const mmJumpKeepUi = await mmDp.evaluate(() => ({
  month: RoamApp.mapView.month,
  monthSelect: document.getElementById('map-filter-month').value,
  panelHidden: document.querySelector('#map-filter-panel').hidden,
  filterLabel: document.querySelector('[data-action="map-filter-toggle"] .map-filter-toggle-label').textContent.trim()
}));
check('跳转保留：目标适宜当前月份 7 时，跳转后保留月份 7、图钉仍为 7 月集合且目标选中、地点卡可见',
  mmJumpKeepUi.month === '7' && mmJumpKeepUi.monthSelect === '7' && mmJumpKeepUi.panelHidden && mmJumpKeepUi.filterLabel === '筛选 · 1' &&
  mm7before.pinIds.indexOf(mmTargets.yes7.id) !== -1 &&
  mmJumpKeep.stateMonth === '7' && mmJumpKeep.selectVal === '7' && mmJumpKeep.count === '显示 ' + mmTargets.n7 + ' / 213 处地点' &&
  mmJumpKeep.benefitPins === mmTargets.n7 && JSON.stringify(mmJumpKeep.pinIds) === JSON.stringify(mmJumpKeep.expected) && JSON.stringify(mmJumpKeep.expected) === JSON.stringify(mm7.expected) &&
  mmJumpKeep.selectedId === mmTargets.yes7.id && mmJumpKeep.pending === null && mmJumpKeep.cardVisible &&
  mmJumpKeep.selectedPinIds.length === 1 && mmJumpKeep.selectedPinIds[0] === mmTargets.yes7.id,
  JSON.stringify({ ui: mmJumpKeepUi, n: mmTargets.n7, count: mmJumpKeep.count, selectedId: mmJumpKeep.selectedId, target: mmTargets.yes7.id }));

// —— 行程地图不受月份影响 ——
await mmDp.locator('[data-action="map-mode"][data-mode="trips"]').click(); await mmSettle(200);
const mmTrip = await mmDp.evaluate(() => {
  const panel = document.querySelector('#map-filter-panel');
  const toggle = document.querySelector('[data-action="map-filter-toggle"]');
  const pr = panel.getBoundingClientRect();
  const tr = toggle.getBoundingClientRect();
  return {
    mode: document.querySelector('.map-page').getAttribute('data-map-mode'),
    benefitToolsHidden: document.querySelector('#map-benefit-tools').hidden,
    panelVisible: !panel.hidden && getComputedStyle(panel).display !== 'none' && pr.width > 0 && pr.height > 0,
    toggleVisible: getComputedStyle(toggle).display !== 'none' && tr.width > 0 && tr.height > 0,
    count: document.querySelector('#map-count').textContent,
    stopMarkers: window.__mapStub.activeCounts().stopMarkers,
    polylines: window.__mapStub.activeCounts().polylines,
    benefitPins: window.__mapStub.activeCounts().benefitPins,
    month: RoamApp.mapView.month,
    monthSelect: document.getElementById('map-filter-month').value,
    planOptions: document.querySelectorAll('#map-plan-select option').length
  };
});
check('行程地图：筛选面板与按钮不可见，月份保持 7 但计数仍为 行程地图 · 2 站且只画行程站点',
  mmTrip.mode === 'trips' && mmTrip.benefitToolsHidden && !mmTrip.panelVisible && !mmTrip.toggleVisible &&
  mmTrip.count === '行程地图 · 2 站' && mmTrip.stopMarkers === 2 && mmTrip.polylines === 1 && mmTrip.benefitPins === 0 &&
  mmTrip.month === '7' && mmTrip.monthSelect === '7' && mmTrip.planOptions === 1,
  JSON.stringify(mmTrip));
await mmDp.locator('[data-action="map-mode"][data-mode="benefits"]').click(); await mmSettle(200);
const mmBackBenefits = await mmExpectedState(mmDp, { month: 7 });
check('行程地图切回权益地图：月份仍为 7，计数与图钉恢复 7 月集合',
  mmBackBenefits.stateMonth === '7' && mmBackBenefits.selectVal === '7' &&
  mmBackBenefits.count === '显示 ' + mmTargets.n7 + ' / 213 处地点' && mmBackBenefits.benefitPins === mmTargets.n7 &&
  JSON.stringify(mmBackBenefits.pinIds) === JSON.stringify(mmBackBenefits.expected),
  JSON.stringify({ n: mmTargets.n7, count: mmBackBenefits.count, pins: mmBackBenefits.benefitPins }));
check('第三轮地图适宜月份 1280px 流程无 console.error / pageerror', mmDErrors.length === 0, mmDErrors.join(' || '));
await mmDctx.close();

// —— 390×844 与 320×568 移动端：6 个下拉 2 列 3 行、面板不溢出、月份筛选可用 ——
const mmMobileCases = [
  { label: '390px', width: 390, height: 844 },
  { label: '320px', width: 320, height: 568 }
];
for (const mc of mmMobileCases) {
  const mctx = await browser.newContext({ viewport: { width: mc.width, height: mc.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await mctx.addInitScript(freezeNowScript);
  await mctx.addInitScript(mapStubScript);
  const mp = await mctx.newPage();
  const mErrors = [];
  mp.on('console', m => { if (m.type() === 'error') mErrors.push(`[console.error] ${m.text()}`); });
  mp.on('pageerror', e => mErrors.push(`[pageerror] ${e.message}`));
  await mp.goto(BASE + '#/map', { waitUntil: 'networkidle' });
  await mp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
  await mp.waitForTimeout(140);
  const mmClosed = await mp.evaluate(() => {
    const btn = document.querySelector('[data-action="map-filter-toggle"]');
    const panel = document.querySelector('#map-filter-panel');
    const br = btn.getBoundingClientRect();
    const sr = document.querySelector('#map-search').getBoundingClientRect();
    const city = document.querySelector('#map-city').getBoundingClientRect();
    return { visible: getComputedStyle(btn).display !== 'none' && br.width > 0 && br.height >= 28, btnH: Math.round(br.height), expanded: btn.getAttribute('aria-expanded'), text: btn.querySelector('.map-filter-toggle-label').textContent.trim(), panelHidden: panel.hidden, panelH: Math.round(panel.getBoundingClientRect().height), toolH: Math.round(document.querySelector('.map-toolbar').getBoundingClientRect().height), cityHidden: city.width === 0, searchW: Math.round(sr.width), searchH: Math.round(sr.height) };
  });
  check(mc.label + ' 地图月份筛选：筛选按钮默认折叠、面板隐藏，搜索常驻且城市收起', mmClosed.visible && mmClosed.btnH === 30 && mmClosed.expanded === 'false' && mmClosed.text === '筛选' && mmClosed.panelHidden && mmClosed.panelH === 0 && mmClosed.toolH <= 100 && mmClosed.cityHidden && mmClosed.searchW > 0 && mmClosed.searchH === 30, JSON.stringify(mmClosed));
  await mp.locator('[data-action="map-filter-toggle"]').click(); await mp.waitForTimeout(180);
  const mmOpen = await mp.evaluate(() => {
    const panel = document.querySelector('#map-filter-panel');
    const btn = document.querySelector('[data-action="map-filter-toggle"]');
    const tb = document.querySelector('.map-toolbar');
    const primary = document.querySelector('.map-primary-filters');
    const sel = document.querySelector('#map-filter-month');
    const pr = panel.getBoundingClientRect(); const tr = tb.getBoundingClientRect(); const br = btn.getBoundingClientRect();
    const vr = (id) => { const el = document.getElementById(id); const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
    const stage = document.querySelector('#map-stage').getBoundingClientRect();
    const doc = document.documentElement;
    const ids = ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable', 'map-filter-month'];
    const selects = ids.map((id) => {
      const el = document.getElementById(id);
      const s = el ? getComputedStyle(el) : null;
      const r = el ? el.getBoundingClientRect() : { left: 0, right: 0, top: 0, width: 0, height: 0 };
      return { id: id, exists: !!el, visible: !!el && !!s && s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    });
    return {
      expanded: btn.getAttribute('aria-expanded'), panelHidden: panel.hidden,
      btnH: Math.round(br.height),
      cols: getComputedStyle(panel).gridTemplateColumns.split(' ').filter(Boolean).length,
      selectCount: panel.querySelectorAll('select').length,
      selects: selects,
      monthOptions: sel ? [...sel.options].map(o => o.textContent) : [],
      monthValues: sel ? [...sel.options].map(o => o.value) : [],
      monthValue: sel ? sel.value : '', stateMonth: RoamApp.mapView.month,
      panelLeft: Math.round(pr.left), panelRight: Math.round(pr.right), panelSW: panel.scrollWidth, panelCW: panel.clientWidth,
      panelTop: Math.round(pr.top), primaryExists: !!primary && primary.contains(document.getElementById('map-city')) && primary.contains(document.getElementById('map-search')),
      city: vr('map-city'), search: vr('map-search'),
      toolLeft: Math.round(tr.left), toolRight: Math.round(tr.right), toolTop: Math.round(tr.top), toolSW: tb.scrollWidth, toolCW: tb.clientWidth, toolBottom: Math.round(tr.bottom),
      stageTop: Math.round(stage.top), stageBottom: Math.round(stage.bottom), vw: innerWidth, sw: doc.scrollWidth, cw: doc.clientWidth
    };
  });
  check(mc.label + ' 展开筛选面板：搜索保持第二行，城市与 6 个下拉 2 列 3 行完整可见、不溢出且不遮舞台，按钮高度不变',
    mmOpen.expanded === 'true' && !mmOpen.panelHidden && mmOpen.btnH === mmClosed.btnH && mmOpen.btnH === 30 &&
    mmOpen.cols === 2 && mmOpen.selectCount === 6 && mmOpen.selects.length === 6 &&
    mmOpen.selects.every(s => s.exists && s.visible && s.h >= 28 && s.left >= 0 && s.right <= mmOpen.vw && s.left >= mmOpen.panelLeft - 1 && s.right <= mmOpen.panelRight + 1) &&
    new Set(mmOpen.selects.map(s => s.top)).size === 3 && new Set(mmOpen.selects.map(s => s.left)).size === 2 &&
    JSON.stringify(mmOpen.monthOptions) === JSON.stringify(mmMonthLabels) && JSON.stringify(mmOpen.monthValues) === JSON.stringify(mmMonthValues) &&
    mmOpen.monthValue === 'all' && mmOpen.stateMonth === 'all' &&
    mmOpen.primaryExists && mmOpen.search.w > 0 && mmOpen.search.h === 30 && mmOpen.search.left >= mmOpen.toolLeft && mmOpen.search.right <= mmOpen.toolRight &&
    mmOpen.city.w > 0 && mmOpen.city.h >= 28 && mmOpen.city.left >= mmOpen.toolLeft && mmOpen.city.right <= mmOpen.toolRight &&
    mmOpen.city.top >= mmOpen.search.bottom && mmOpen.city.bottom <= mmOpen.panelTop + 1 &&
    mmOpen.panelLeft >= 0 && mmOpen.panelRight <= mmOpen.vw && mmOpen.panelSW <= mmOpen.panelCW + 1 &&
    mmOpen.panelLeft >= mmOpen.toolLeft - 1 && mmOpen.panelRight <= mmOpen.toolRight + 1 &&
    mmOpen.toolLeft >= 0 && mmOpen.toolRight <= mmOpen.vw && mmOpen.toolTop >= mmOpen.stageTop && mmOpen.toolSW <= mmOpen.toolCW + 1 &&
    mmOpen.toolBottom <= mmOpen.stageBottom && mmOpen.sw <= mmOpen.cw + 1,
    JSON.stringify({ cols: mmOpen.cols, rows: new Set(mmOpen.selects.map(s => s.top)).size, selects: mmOpen.selects, city: mmOpen.city, search: mmOpen.search, panel: { l: mmOpen.panelLeft, r: mmOpen.panelRight, sw: mmOpen.panelSW, cw: mmOpen.panelCW }, tool: { l: mmOpen.toolLeft, r: mmOpen.toolRight, sw: mmOpen.toolSW, cw: mmOpen.toolCW, b: mmOpen.toolBottom, sb: mmOpen.stageBottom }, btnH: mmOpen.btnH }));
  await mp.selectOption('#map-filter-month', '12'); await mp.waitForTimeout(180);
  const mmM12 = await mmExpectedState(mp, { month: 12 });
  check(mc.label + ' 选择 12 月：计数与图钉集合按 CARD_DATA 计算且按钮显示 收起筛选 · 1',
    mmM12.total === 213 && mmM12.count === '显示 ' + mmM12.expectedCount + ' / 213 处地点' && mmM12.benefitPins === mmM12.expectedCount &&
    JSON.stringify(mmM12.pinIds) === JSON.stringify(mmM12.expected) && JSON.stringify(mmM12.domIds) === JSON.stringify(mmM12.expected) && mmM12.allSuitable &&
    mmM12.stateMonth === '12' && mmM12.selectVal === '12' && mmM12.filterLabel === '收起筛选 · 1',
    JSON.stringify({ n: mmM12.expectedCount, count: mmM12.count, pins: mmM12.benefitPins, label: mmM12.filterLabel }));
  check('第三轮地图适宜月份 ' + mc.label + ' 流程无 console.error / pageerror', mErrors.length === 0, mErrors.join(' || '));
  await mctx.close();
}

// ———————————————————————— 高德开放时间展示与长原文换行（390 / 320） ————————————————————————
const AMAP_NOTE_SRC = '来源：高德地图 POI，仅供参考；以景区官方公告为准。';
const AMAP_NOTE_EMPTY = '高德地图未收录具体时段；开放时间以景区官方公告为准。';
const readDetailHoursPanel = (p, id) => p.evaluate(() => {
  const fact = document.querySelector('#sheet .detail-fact--hours');
  const strong = fact ? fact.querySelector('strong') : null;
  const small = fact ? fact.querySelector('small') : null;
  const body = document.querySelector('#sheet .sheet-body');
  const boxOf = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), sw: el.scrollWidth, cw: el.clientWidth }; };
  return {
    exists: !!fact,
    title: document.querySelector('#sheet-title')?.textContent || '',
    strong: strong ? strong.textContent.trim() : '',
    small: small ? small.textContent.trim() : '',
    text: fact ? fact.innerText.replace(/\s+/g, ' ').trim() : '',
    hasNullWord: /null|undefined/i.test(fact ? fact.textContent : ''),
    fact: boxOf(fact),
    strongBox: boxOf(strong),
    smallBox: boxOf(small),
    bodySW: body ? body.scrollWidth : 0,
    bodyCW: body ? body.clientWidth : 0,
    docSW: document.documentElement.scrollWidth,
    docCW: document.documentElement.clientWidth,
    vw: innerWidth
  };
});
const readPreviewHoursPanel = (p, id) => p.evaluate(() => {
  const card = document.querySelector('#map-card');
  const row = card ? card.querySelector('.map-card-hours') : null;
  const textWrap = row ? row.querySelector('.map-card-hours-text') : null;
  const span = textWrap ? textWrap.querySelector('span') : null;
  const small = row ? row.querySelector('small') : null;
  return {
    visible: !!card && !card.hidden,
    title: card ? (card.querySelector('.map-card-title')?.textContent || '') : '',
    rowText: row ? row.innerText.replace(/\s+/g, ' ').trim() : '',
    strong: span ? span.textContent.trim() : '',
    small: small ? small.textContent.trim() : '',
    hasNullWord: /null|undefined/i.test(row ? row.textContent : '')
  };
});
const openHoursCard = async (p, id) => { const clicked = await p.evaluate((targetId) => window.__mapStub.clickMarker(targetId), id); await p.waitForTimeout(180); return clicked ? await readPreviewHoursPanel(p, id) : null; };
const hrctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await hrctx.addInitScript(freezeNowScript);
await hrctx.addInitScript(geoMockScript);
await hrctx.addInitScript(mapStubScript);
const hrp = await hrctx.newPage();
const hrErrors = [];
hrp.on('console', m => { if (m.type() === 'error') hrErrors.push(`[console.error] ${m.text()}`); });
hrp.on('pageerror', e => hrErrors.push(`[pageerror] ${e.message}`));
await hrp.goto(BASE + '#/map', { waitUntil: 'networkidle' });
await hrp.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 && window.__geoMock.calls === 1 && !RoamApp.mapView.locating && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
await hrp.waitForTimeout(200);
const hrPicks = await hrp.evaluate(() => {
  const all = (window.CARD_DATA.attractions || []).concat(window.CARD_DATA.freeSpots || [], window.CARD_DATA.paidSpots || []);
  const official = [201, 301, 306, 318];
  const withHours = all.filter(a => typeof a.amapHours === 'string' && a.amapHours.trim().length > 0).map(a => ({ id: a.id, name: a.name, shortName: a.shortName || a.name, amapHours: a.amapHours, hoursNote: a.hoursNote }));
  const sorted = withHours.slice().sort((a, b) => b.amapHours.length - a.amapHours.length);
  const nullPick = all.filter(a => official.indexOf(a.id) === -1 && a.amapHours === null)[0] || null;
  return {
    nonEmpty: withHours[0] || null,
    withHoursCount: withHours.length,
    longest: sorted[0] || null,
    nullSpot: nullPick ? { id: nullPick.id, name: nullPick.name, shortName: nullPick.shortName || nullPick.name, amapHours: nullPick.amapHours, hoursNote: nullPick.hoursNote } : null
  };
});
check('390px 高德开放时间前置：CARD_DATA 含至少 1 项非空 amapHours 与 1 项非官方 null 兜底', !!hrPicks.nonEmpty && hrPicks.withHoursCount > 0 && !!hrPicks.nullSpot && hrPicks.nullSpot.amapHours === null, JSON.stringify({ nonEmptyId: hrPicks.nonEmpty && hrPicks.nonEmpty.id, withHoursCount: hrPicks.withHoursCount, longestId: hrPicks.longest && hrPicks.longest.id, nullId: hrPicks.nullSpot && hrPicks.nullSpot.id }));
if (hrPicks.nonEmpty) {
  await hrp.evaluate((id) => RoamApp.openAttraction(id), hrPicks.nonEmpty.id);
  await hrp.waitForSelector('#sheet[open] .detail-fact--hours');
  await hrp.waitForTimeout(160);
  const hrDetailNonEmpty = await readDetailHoursPanel(hrp);
  check('390px 有 amapHours 的条目详情展示高德原文 + 来源说明，不出现 null/undefined', hrDetailNonEmpty.exists && hrDetailNonEmpty.title === hrPicks.nonEmpty.name && hrDetailNonEmpty.strong === hrPicks.nonEmpty.amapHours && hrDetailNonEmpty.small === AMAP_NOTE_SRC && !hrDetailNonEmpty.hasNullWord, JSON.stringify({ title: hrDetailNonEmpty.title, strong: hrDetailNonEmpty.strong, small: hrDetailNonEmpty.small }));
  await hrp.keyboard.press('Escape');
  await hrp.waitForSelector('#sheet', { state: 'hidden' });
  const hrCardNonEmpty = await openHoursCard(hrp, hrPicks.nonEmpty.id);
  check('390px 有 amapHours 的条目地图预览卡展示高德原文 + 来源说明，不出现 null/undefined', !!hrCardNonEmpty && hrCardNonEmpty.visible && hrCardNonEmpty.title === hrPicks.nonEmpty.shortName && hrCardNonEmpty.rowText.includes('开放时间：' + hrPicks.nonEmpty.amapHours) && hrCardNonEmpty.strong === '开放时间：' + hrPicks.nonEmpty.amapHours && hrCardNonEmpty.small === AMAP_NOTE_SRC && !hrCardNonEmpty.hasNullWord, JSON.stringify(hrCardNonEmpty));
}
if (hrPicks.nullSpot) {
  await hrp.evaluate((id) => RoamApp.openAttraction(id), hrPicks.nullSpot.id);
  await hrp.waitForSelector('#sheet[open] .detail-fact--hours');
  await hrp.waitForTimeout(160);
  const hrDetailNull = await readDetailHoursPanel(hrp);
  check('390px amapHours 为 null 的非官方条目详情显示「以官方公告为准」+ 未收录说明，不出现 null/undefined', hrDetailNull.exists && hrDetailNull.title === hrPicks.nullSpot.name && hrDetailNull.strong === '以官方公告为准' && hrDetailNull.small === AMAP_NOTE_EMPTY && !hrDetailNull.hasNullWord, JSON.stringify({ title: hrDetailNull.title, strong: hrDetailNull.strong, small: hrDetailNull.small }));
  await hrp.keyboard.press('Escape');
  await hrp.waitForSelector('#sheet', { state: 'hidden' });
  const hrCardNull = await openHoursCard(hrp, hrPicks.nullSpot.id);
  check('390px amapHours 为 null 的非官方条目地图预览卡显示「以官方公告为准」+ 未收录说明，不出现 null/undefined', !!hrCardNull && hrCardNull.visible && hrCardNull.title === hrPicks.nullSpot.shortName && hrCardNull.rowText.includes('开放时间：以官方公告为准') && hrCardNull.strong === '开放时间：以官方公告为准' && hrCardNull.small === AMAP_NOTE_EMPTY && !hrCardNull.hasNullWord, JSON.stringify(hrCardNull));
}
check('390px 高德开放时间展示无 console.error / pageerror', hrErrors.length === 0, hrErrors.join(' || '));
await hrctx.close();

const longestSpot = hrPicks.longest;
for (const size of [{ w: 390, h: 844 }, { w: 320, h: 640 }]) {
  const w = size.w;
  const h = size.h;
  const nctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await nctx.addInitScript(freezeNowScript);
  await nctx.addInitScript(geoMockScript);
  await nctx.addInitScript(mapStubScript);
  const np = await nctx.newPage();
  const nErrors = [];
  np.on('console', m => { if (m.type() === 'error') nErrors.push(`[console.error] ${m.text()}`); });
  np.on('pageerror', e => nErrors.push(`[pageerror] ${e.message}`));
  await np.goto(BASE + '#/map', { waitUntil: 'networkidle' });
  await np.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 && window.__geoMock.calls === 1 && !RoamApp.mapView.locating && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
  await np.waitForTimeout(200);
  if (longestSpot) {
    await np.evaluate((id) => RoamApp.openAttraction(id), longestSpot.id);
    await np.waitForSelector('#sheet[open] .detail-fact--hours');
    await np.waitForTimeout(160);
    const nd = await readDetailHoursPanel(np);
    const fitsDetail = !!nd.fact && nd.fact.left >= 0 && nd.fact.right <= nd.vw && nd.fact.sw <= nd.fact.cw + 1 && !!nd.strongBox && nd.strongBox.sw <= nd.strongBox.cw + 1 && !!nd.smallBox && nd.smallBox.sw <= nd.smallBox.cw + 1 && nd.bodySW <= nd.bodyCW + 1 && nd.docSW <= nd.docCW + 1;
    check(w + 'px 最长 amapHours 条目详情展示原文 + 来源说明、自动换行且无横向溢出', nd.exists && nd.title === longestSpot.name && nd.strong === longestSpot.amapHours && nd.small === AMAP_NOTE_SRC && !nd.hasNullWord && fitsDetail, JSON.stringify({ title: nd.title, fact: nd.fact, strong: nd.strongBox, small: nd.smallBox, body: [nd.bodySW, nd.bodyCW], doc: [nd.docSW, nd.docCW], vw: nd.vw }));
    await np.keyboard.press('Escape');
    await np.waitForSelector('#sheet', { state: 'hidden' });
    const clicked = await np.evaluate((id) => window.__mapStub.clickMarker(id), longestSpot.id);
    await np.waitForTimeout(180);
    const nc = await np.evaluate(() => {
      const card = document.querySelector('#map-card');
      const cardR = card.getBoundingClientRect();
      const dockR = document.querySelector('#map-dock').getBoundingClientRect();
      const stageR = document.querySelector('#map-stage').getBoundingClientRect();
      const row = card.querySelector('.map-card-hours');
      const textWrap = row ? row.querySelector('.map-card-hours-text') : null;
      const span = textWrap ? textWrap.querySelector('span') : null;
      const small = row ? row.querySelector('small') : null;
      const close = card.querySelector('.map-card-close');
      const closeR = close ? close.getBoundingClientRect() : null;
      const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), sw: el.scrollWidth, cw: el.clientWidth, h: Math.round(r.height) }; };
      const before = {
        visible: !card.hidden,
        title: card.querySelector('.map-card-title')?.textContent || '',
        card: { left: Math.round(cardR.left), right: Math.round(cardR.right), top: Math.round(cardR.top), bottom: Math.round(cardR.bottom), sw: card.scrollWidth, cw: card.clientWidth },
        dockTop: Math.round(dockR.top),
        stageBottom: Math.round(stageR.bottom),
        vw: innerWidth,
        docSW: document.documentElement.scrollWidth,
        docCW: document.documentElement.clientWidth,
        cardCount: card.querySelectorAll('.map-card-hours').length,
        row: box(row),
        textWrap: box(textWrap),
        span: box(span),
        small: box(small),
        spanText: span ? span.textContent.trim() : '',
        smallText: small ? small.textContent.trim() : '',
        spanH: span ? Math.round(span.getBoundingClientRect().height) : 0,
        hasNullWord: /null|undefined/i.test(row ? row.textContent : ''),
        closeH: closeR ? Math.round(closeR.height) : 0,
        closeW: closeR ? Math.round(closeR.width) : 0,
        overflowY: getComputedStyle(card).overflowY
      };
      card.scrollTop = card.scrollHeight;
      const btn = card.querySelector('[data-action="open-attraction"]');
      const btnR = btn ? btn.getBoundingClientRect() : null;
      const cardR2 = card.getBoundingClientRect();
      const visibleTop = Math.max(cardR2.top, 0);
      const visibleBottom = Math.min(cardR2.bottom, innerHeight);
      return Object.assign(before, {
        scrolled: card.scrollTop,
        button: btn ? { text: btn.innerText.trim(), left: Math.round(btnR.left), right: Math.round(btnR.right), top: Math.round(btnR.top), bottom: Math.round(btnR.bottom), w: Math.round(btnR.width), h: Math.round(btnR.height) } : null,
        buttonReachable: !!btn && btnR.width > 0 && btnR.height > 0 && btnR.top >= visibleTop - 1 && btnR.bottom <= visibleBottom + 1 && btnR.left >= cardR2.left - 1 && btnR.right <= cardR2.right + 1
      });
    });
    const fitsCard = nc.card.left >= 0 && nc.card.right <= nc.vw && nc.card.top >= 0 && nc.card.bottom <= nc.dockTop - 1 && nc.card.sw <= nc.card.cw + 1 && nc.docSW <= nc.docCW + 1 && !!nc.row && nc.row.sw <= nc.row.cw + 1 && !!nc.textWrap && nc.textWrap.sw <= nc.textWrap.cw + 1 && !!nc.span && nc.span.sw <= nc.span.cw + 1 && !!nc.small && nc.small.sw <= nc.small.cw + 1 && nc.closeW >= 44 && nc.closeH >= 44 && (nc.overflowY === 'auto' || nc.overflowY === 'scroll') && nc.buttonReachable;
    check(w + 'px 最长 amapHours 条目地图预览卡展示原文、自动换行无横向溢出，卡片仍在 dock 之上且操作按钮可滚动到达', clicked && nc.visible && nc.title === longestSpot.shortName && nc.cardCount === 1 && nc.spanText === '开放时间：' + longestSpot.amapHours && nc.smallText === AMAP_NOTE_SRC && !nc.hasNullWord && nc.spanH > 20 && fitsCard, JSON.stringify(nc));
  }
  check(w + 'px 最长 amapHours 换行流程无 console.error / pageerror', nErrors.length === 0, nErrors.join(' || '));
  await nctx.close();
}

// ———————————————————————— 第四轮：地图图钉键盘 roving tabindex（独立上下文） ————————————————————————
const kbPinState = async (pg) => pg.evaluate(() => {
  const pins = [...document.querySelectorAll('#map-canvas .map-pin[data-attraction-id]')];
  const ids = pins.map(el => Number(el.getAttribute('data-attraction-id')));
  const tabbable = pins.filter(el => el.getAttribute('tabindex') === '0').map(el => Number(el.getAttribute('data-attraction-id')));
  const minusOne = pins.filter(el => el.getAttribute('tabindex') === '-1').length;
  const active = document.activeElement;
  const activePin = active && active.closest ? active.closest('.map-pin[data-attraction-id]') : null;
  const card = document.querySelector('#map-card');
  const empty = document.querySelector('#map-empty');
  const search = document.querySelector('#map-search');
  const toggle = document.querySelector('[data-action="map-filter-toggle"]');
  const vis = (el) => !!el && !el.closest('[hidden]') && el.getClientRects().length > 0;
  return {
    count: pins.length,
    ids: ids,
    tabbableIds: tabbable,
    minusOneCount: minusOne,
    focusedPinId: activePin ? Number(activePin.getAttribute('data-attraction-id')) : null,
    activeIsBody: active === document.body,
    activeId: active && active.id ? active.id : '',
    activeAction: active && active.getAttribute ? (active.getAttribute('data-action') || '') : '',
    stateActivePinId: RoamApp.mapView.activePinId,
    selectedId: RoamApp.mapView.selectedId,
    selectedPinIds: pins.filter(el => el.classList.contains('is-selected')).map(el => Number(el.getAttribute('data-attraction-id'))),
    cardHidden: !!card && card.hidden,
    cardTitle: card && card.querySelector('.map-card-title') ? card.querySelector('.map-card-title').textContent : '',
    emptyVisible: !!empty && !empty.hidden,
    clusters: window.__mapStub.clusters.length,
    clusterCount: window.__mapStub.activeCounts().clusters,
    clusterDom: document.querySelectorAll('.map-cluster').length,
    stubPins: window.__mapStub.activeCounts().benefitPins,
    searchVisible: vis(search),
    toggleVisible: vis(toggle)
  };
});
const kbFocusPin = async (pg, id) => pg.evaluate((targetId) => {
  const el = document.querySelector('#map-canvas .map-pin[data-attraction-id="' + targetId + '"]');
  if (!el) return false;
  try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
  return document.activeElement === el;
}, id);
const kbExpectedArrow = async (pg, curId, dir) => pg.evaluate(({ curId, dir }) => {
  const coords = window.ROAM_COORDS || {};
  const pins = [...document.querySelectorAll('#map-canvas .map-pin[data-attraction-id]')];
  const ids = pins.map(el => Number(el.getAttribute('data-attraction-id')));
  if (dir === 'Home') return ids.length ? ids[0] : null;
  if (dir === 'End') return ids.length ? ids[ids.length - 1] : null;
  const cur = coords[String(curId)];
  if (!cur) return null;
  let best = null;
  let bestScore = Infinity;
  for (const cid of ids) {
    if (cid === curId) continue;
    const c = coords[String(cid)];
    if (!c) continue;
    const dx = (c.lng - cur.lng) * Math.cos(cur.lat * Math.PI / 180);
    const dy = c.lat - cur.lat;
    let ok = false;
    let primary = 0;
    let perp = 0;
    if (dir === 'ArrowRight') { ok = dx > 0; primary = Math.abs(dx); perp = dy; }
    else if (dir === 'ArrowLeft') { ok = dx < 0; primary = Math.abs(dx); perp = dy; }
    else if (dir === 'ArrowUp') { ok = dy > 0; primary = Math.abs(dy); perp = dx; }
    else if (dir === 'ArrowDown') { ok = dy < 0; primary = Math.abs(dy); perp = dx; }
    if (!ok) continue;
    const score = primary + 2 * Math.abs(perp);
    if (score < bestScore || (score === bestScore && (best === null || cid < best))) { bestScore = score; best = cid; }
  }
  return best;
}, { curId, dir });
const kbCityExpectedIds = async (pg, city) => pg.evaluate((c) => {
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  return all.filter(a => a.city === c).map(a => a.id);
}, city);
const kbSpotTitle = async (pg, id) => pg.evaluate((spotId) => {
  const data = window.CARD_DATA;
  const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
  const a = all.filter(x => x.id === spotId)[0];
  return a ? (a.shortName || a.name) : '';
}, id);
const kbTripState = async (pg) => pg.evaluate(() => {
  const card = document.querySelector('#map-card');
  const select = document.querySelector('#map-plan-select');
  return {
    hash: location.hash,
    pins: document.querySelectorAll('#map-canvas .map-pin[data-attraction-id]').length,
    tabbable: document.querySelectorAll('#map-canvas .map-pin[tabindex="0"]').length,
    stopDom: document.querySelectorAll('#map-canvas .map-stop-marker[data-attraction-id]').length,
    stopButtons: card ? card.querySelectorAll('.map-stop-btn').length : 0,
    activeStopBtns: card ? [...card.querySelectorAll('.map-stop-btn.is-active')].map(el => Number(el.getAttribute('data-id'))) : [],
    preview: !!card && !!card.querySelector('.map-trip-preview'),
    cardHidden: !!card && card.hidden,
    cardText: card ? card.innerText : '',
    planOptions: select ? select.options.length : 0,
    planValue: select ? select.value : '',
    planDisabled: !!select && select.disabled,
    stub: window.__mapStub.activeCounts(),
    clusters: window.__mapStub.clusters.length,
    clusterDom: document.querySelectorAll('.map-cluster').length,
    selectedId: RoamApp.mapView.selectedId,
    activePinId: RoamApp.mapView.activePinId
  };
});

for (const kbView of [{ w: 1280, h: 900, tag: '1280×900 地图键盘' }, { w: 390, h: 844, tag: '390×844 地图键盘' }]) {
  const kbCtx = await browser.newContext({ viewport: { width: kbView.w, height: kbView.h }, deviceScaleFactor: 1 });
  await kbCtx.addInitScript(freezeNowScript);
  await kbCtx.addInitScript(() => { window.__mapStubFocusablePins = true; });
  await kbCtx.addInitScript(mapStubScript);
  await kbCtx.addInitScript(() => {
    try {
      localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
        activationDate: null, nickname: '', cardPrice: 200, catalogVersion: '2027.3', referenceVersion: '2027.4',
        visits: [],
        plans: [{ id: 'kb-plan-1', title: '键盘测试行程', date: '2026-12-26', note: '', stops: [6, 5], createdAt: '' }],
        home: null, myLocation: null
      }));
    } catch (e) { /* ignore */ }
  });
  const kbPg = await kbCtx.newPage();
  const kbErrors = [];
  kbPg.on('console', m => { if (m.type() === 'error') kbErrors.push(`[console.error] ${m.text()}`); });
  kbPg.on('pageerror', e => kbErrors.push(`[pageerror] ${e.message}`));
  const tag = kbView.tag;
  await kbPg.goto(BASE + '#/map', { waitUntil: 'networkidle' });
  await kbPg.waitForFunction(() => {
    const l = document.querySelector('#map-loading');
    return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 &&
      document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点';
  });
  await kbPg.waitForTimeout(200);

  const kbInit = await kbPinState(kbPg);
  check(`${tag} 初始 roving tabindex：213 个 .map-pin 仅 1 个 tabindex=0 其余 -1，activePinId 同步`,
    kbInit.count === 213 && kbInit.tabbableIds.length === 1 && kbInit.minusOneCount === 212 &&
    kbInit.tabbableIds[0] === kbInit.ids[0] && kbInit.stateActivePinId === kbInit.ids[0] &&
    kbInit.selectedId === null && kbInit.cardHidden && kbInit.selectedPinIds.length === 0,
    JSON.stringify({ count: kbInit.count, tab: kbInit.tabbableIds, minusOne: kbInit.minusOneCount, active: kbInit.stateActivePinId }));
  check(`${tag} 地图不聚合：213 个独立图钉、无 MarkerCluster 实例或聚合标记`,
    kbInit.count === 213 && kbInit.stubPins === 213 && kbInit.clusters === 0 && kbInit.clusterCount === 0 && kbInit.clusterDom === 0,
    JSON.stringify({ pins: kbInit.count, stubPins: kbInit.stubPins, clusters: kbInit.clusters, clusterCount: kbInit.clusterCount }));

  // Home / End：可见 DOM 顺序首尾
  const kbHomeExp = await kbExpectedArrow(kbPg, kbInit.stateActivePinId, 'Home');
  const kbFocusInitOk = await kbFocusPin(kbPg, kbInit.stateActivePinId);
  await kbPg.keyboard.press('Home');
  await kbPg.waitForTimeout(60);
  const kbHome = await kbPinState(kbPg);
  check(`${tag} Home 聚焦可见 DOM 首个图钉并同步 tabindex 与 activePinId`,
    kbFocusInitOk && kbHome.focusedPinId === kbHomeExp && kbHome.tabbableIds.length === 1 && kbHome.tabbableIds[0] === kbHomeExp &&
    kbHome.stateActivePinId === kbHomeExp && kbHome.selectedId === null && kbHome.cardHidden && kbHome.selectedPinIds.length === 0,
    JSON.stringify({ exp: kbHomeExp, focus: kbHome.focusedPinId, tab: kbHome.tabbableIds, active: kbHome.stateActivePinId }));
  const kbEndExp = await kbExpectedArrow(kbPg, kbHome.focusedPinId, 'End');
  await kbPg.keyboard.press('End');
  await kbPg.waitForTimeout(60);
  const kbEnd = await kbPinState(kbPg);
  check(`${tag} End 聚焦可见 DOM 最后一个图钉并同步 tabindex 与 activePinId`,
    kbEnd.focusedPinId === kbEndExp && kbEnd.tabbableIds.length === 1 && kbEnd.tabbableIds[0] === kbEndExp &&
    kbEnd.stateActivePinId === kbEndExp && kbEnd.selectedId === null && kbEnd.cardHidden && kbEnd.selectedPinIds.length === 0,
    JSON.stringify({ exp: kbEndExp, focus: kbEnd.focusedPinId, tab: kbEnd.tabbableIds, active: kbEnd.stateActivePinId }));
  await kbPg.keyboard.press('Home');
  await kbPg.waitForTimeout(60);
  const kbHome2 = await kbPinState(kbPg);
  check(`${tag} 从尾端按 Home 回到可见 DOM 首个图钉`,
    kbHome2.focusedPinId === kbHomeExp && kbHome2.tabbableIds.length === 1 && kbHome2.tabbableIds[0] === kbHomeExp && kbHome2.stateActivePinId === kbHomeExp,
    JSON.stringify({ exp: kbHomeExp, focus: kbHome2.focusedPinId, tab: kbHome2.tabbableIds }));

  // 方向键：按半平面评分规则，从四个方向都有候选的图钉出发
  const kbArrowPin = await kbPg.evaluate(() => {
    const coords = window.ROAM_COORDS || {};
    const pins = [...document.querySelectorAll('#map-canvas .map-pin[data-attraction-id]')];
    const ids = pins.map(el => Number(el.getAttribute('data-attraction-id')));
    const target = (curId, dir) => {
      const cur = coords[String(curId)];
      if (!cur) return null;
      let best = null;
      let bestScore = Infinity;
      for (const cid of ids) {
        if (cid === curId) continue;
        const c = coords[String(cid)];
        if (!c) continue;
        const dx = (c.lng - cur.lng) * Math.cos(cur.lat * Math.PI / 180);
        const dy = c.lat - cur.lat;
        let ok = false;
        let primary = 0;
        let perp = 0;
        if (dir === 'ArrowRight') { ok = dx > 0; primary = Math.abs(dx); perp = dy; }
        else if (dir === 'ArrowLeft') { ok = dx < 0; primary = Math.abs(dx); perp = dy; }
        else if (dir === 'ArrowUp') { ok = dy > 0; primary = Math.abs(dy); perp = dx; }
        else if (dir === 'ArrowDown') { ok = dy < 0; primary = Math.abs(dy); perp = dx; }
        if (!ok) continue;
        const score = primary + 2 * Math.abs(perp);
        if (score < bestScore || (score === bestScore && (best === null || cid < best))) { bestScore = score; best = cid; }
      }
      return best;
    };
    for (const id of ids) {
      const r = target(id, 'ArrowRight');
      const l = target(id, 'ArrowLeft');
      const u = target(id, 'ArrowUp');
      const d = target(id, 'ArrowDown');
      if (r != null && l != null && u != null && d != null) return { id: id, all: true };
    }
    return { id: ids[0], all: false };
  });
  for (const kbDir of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) {
    const kbExp = await kbExpectedArrow(kbPg, kbArrowPin.id, kbDir);
    const kbFocusOk = await kbFocusPin(kbPg, kbArrowPin.id);
    const kbBefore = await kbPinState(kbPg);
    await kbPg.keyboard.press(kbDir);
    await kbPg.waitForTimeout(60);
    const kbAfter = await kbPinState(kbPg);
    const kbMoveOk = kbExp == null
      ? kbAfter.focusedPinId === kbArrowPin.id && kbAfter.stateActivePinId === kbBefore.stateActivePinId && JSON.stringify(kbAfter.tabbableIds) === JSON.stringify(kbBefore.tabbableIds)
      : kbAfter.focusedPinId === kbExp && kbAfter.tabbableIds.length === 1 && kbAfter.tabbableIds[0] === kbExp && kbAfter.stateActivePinId === kbExp;
    check(`${tag} 方向键 ${kbDir}：焦点、tabindex 与 activePinId 按半平面评分同步（${kbExp == null ? '无候选不动' : '目标 ' + kbExp}）`,
      kbFocusOk && kbMoveOk && kbAfter.selectedId === null && kbAfter.cardHidden && kbAfter.selectedPinIds.length === 0,
      JSON.stringify({ from: kbArrowPin.id, allDirs: kbArrowPin.all, exp: kbExp, focus: kbAfter.focusedPinId, tab: kbAfter.tabbableIds, active: kbAfter.stateActivePinId }));
  }

  // :focus-visible 轮廓与 prefers-reduced-motion
  await kbPg.keyboard.press('Home');
  await kbPg.waitForTimeout(60);
  const kbFocusStyle = await kbPg.evaluate(() => {
    const pin = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.map-pin[data-attraction-id]') : null;
    if (!pin) return null;
    const cs = getComputedStyle(pin);
    const body = pin.querySelector('.map-pin-body');
    return {
      focusVisible: pin.matches(':focus-visible'),
      outlineStyle: cs.outlineStyle,
      outlineWidth: parseFloat(cs.outlineWidth) || 0,
      outlineColor: cs.outlineColor,
      animationName: cs.animationName,
      bodyAnimationName: body ? getComputedStyle(body).animationName : 'none',
      isSelected: pin.classList.contains('is-selected'),
      focusId: Number(pin.getAttribute('data-attraction-id'))
    };
  });
  check(`${tag} 图钉 :focus-visible 提供可见焦点轮廓（区别于选中金圈）且不新增动画`,
    !!kbFocusStyle && kbFocusStyle.focusVisible && kbFocusStyle.outlineStyle === 'solid' && kbFocusStyle.outlineWidth >= 2 &&
    kbFocusStyle.outlineColor !== 'rgb(216, 163, 62)' && kbFocusStyle.outlineColor !== 'rgba(0, 0, 0, 0)' &&
    kbFocusStyle.animationName === 'none' && !kbFocusStyle.isSelected,
    JSON.stringify(kbFocusStyle));
  await kbPg.emulateMedia({ reducedMotion: 'reduce' });
  await kbPg.keyboard.press('End');
  await kbPg.waitForTimeout(60);
  const kbRmStyle = await kbPg.evaluate(() => {
    const pin = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.map-pin[data-attraction-id]') : null;
    if (!pin) return null;
    const cs = getComputedStyle(pin);
    return { focusVisible: pin.matches(':focus-visible'), outlineStyle: cs.outlineStyle, outlineWidth: parseFloat(cs.outlineWidth) || 0, outlineColor: cs.outlineColor, animationName: cs.animationName, focusId: Number(pin.getAttribute('data-attraction-id')) };
  });
  check(`${tag} prefers-reduced-motion 下焦点轮廓仍可见且不依赖动画`,
    !!kbRmStyle && kbRmStyle.focusVisible && kbRmStyle.outlineStyle === 'solid' && kbRmStyle.outlineWidth >= 2 && kbRmStyle.animationName === 'none',
    JSON.stringify(kbRmStyle));
  await kbPg.emulateMedia({ reducedMotion: 'no-preference' });

  // Enter 打开对应预览卡
  const kbPreEnter = await kbPinState(kbPg);
  const kbEnterId = kbPreEnter.focusedPinId;
  const kbEnterTitle = await kbSpotTitle(kbPg, kbEnterId);
  await kbPg.keyboard.press('Enter');
  await kbPg.waitForTimeout(180);
  const kbAfterEnter = await kbPinState(kbPg);
  check(`${tag} Enter 原生激活聚焦图钉：打开对应 #map-card 且 selectedId/tabindex 同步`,
    kbEnterId != null && kbAfterEnter.selectedId === kbEnterId && kbAfterEnter.stateActivePinId === kbEnterId &&
    kbAfterEnter.focusedPinId === kbEnterId && JSON.stringify(kbAfterEnter.tabbableIds) === JSON.stringify([kbEnterId]) &&
    JSON.stringify(kbAfterEnter.selectedPinIds) === JSON.stringify([kbEnterId]) &&
    !kbAfterEnter.cardHidden && kbAfterEnter.cardTitle === kbEnterTitle,
    JSON.stringify({ id: kbEnterId, expTitle: kbEnterTitle, selected: kbAfterEnter.selectedId, active: kbAfterEnter.stateActivePinId, tab: kbAfterEnter.tabbableIds, title: kbAfterEnter.cardTitle }));

  // 关闭预览卡保持 activePinId；空格原生激活另一个图钉
  await kbPg.locator('#map-card [data-action="map-close-card"]').click();
  await kbPg.waitForTimeout(120);
  const kbAfterClose = await kbPinState(kbPg);
  check(`${tag} 关闭预览卡后保持 activePinId 与对应 tabindex=0 图钉`,
    kbAfterClose.selectedId === null && kbAfterClose.cardHidden && kbAfterClose.selectedPinIds.length === 0 &&
    kbAfterClose.stateActivePinId === kbEnterId && JSON.stringify(kbAfterClose.tabbableIds) === JSON.stringify([kbEnterId]),
    JSON.stringify({ active: kbAfterClose.stateActivePinId, tab: kbAfterClose.tabbableIds }));
  const kbSpaceId = kbAfterClose.ids.filter(id => id !== kbEnterId)[0];
  const kbSpaceTitle = await kbSpotTitle(kbPg, kbSpaceId);
  await kbFocusPin(kbPg, kbSpaceId);
  await kbPg.keyboard.press(' ');
  await kbPg.waitForTimeout(180);
  const kbAfterSpace = await kbPinState(kbPg);
  check(`${tag} 空格原生激活聚焦图钉：打开对应 #map-card 且 selectedId/tabindex 同步`,
    kbAfterSpace.selectedId === kbSpaceId && kbAfterSpace.stateActivePinId === kbSpaceId && kbAfterSpace.focusedPinId === kbSpaceId &&
    JSON.stringify(kbAfterSpace.tabbableIds) === JSON.stringify([kbSpaceId]) &&
    JSON.stringify(kbAfterSpace.selectedPinIds) === JSON.stringify([kbSpaceId]) &&
    !kbAfterSpace.cardHidden && kbAfterSpace.cardTitle === kbSpaceTitle,
    JSON.stringify({ id: kbSpaceId, expTitle: kbSpaceTitle, selected: kbAfterSpace.selectedId, active: kbAfterSpace.stateActivePinId, tab: kbAfterSpace.tabbableIds, title: kbAfterSpace.cardTitle }));
  await kbPg.locator('#map-card [data-action="map-close-card"]').click();
  await kbPg.waitForTimeout(100);

  // 搜索选中目标后该目标 tabindex=0（移动端搜索在折叠态也常驻可用）
  const kbSearchShown = await kbPg.evaluate(() => { const el = document.querySelector('#map-search'); return !!el && el.getClientRects().length > 0; });
  check(`${tag} 折叠态搜索框直接可见可用`, kbSearchShown, 'searchShown=' + kbSearchShown);
  const kbTarget = await kbPg.evaluate(() => {
    const data = window.CARD_DATA;
    const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
    const hay = (a) => [a.name, a.shortName || '', a.city, a.area, a.grade, a.category, a.rule || '', a.freeNote || '', a.paidNote || '', (a.tags || []).join(' '), (a.aliases || []).join(' '), a.blurb || ''].join(' ').toLowerCase();
    const pick = (list) => {
      for (const a of list) {
        const q = String(a.name || '').trim();
        if (!q) continue;
        const ql = q.toLowerCase();
        const hits = all.filter(o => hay(o).includes(ql));
        if (hits.length === 1 && hits[0].id === a.id) return { id: a.id, query: q, name: a.name, shortName: a.shortName || a.name, city: a.city };
      }
      return null;
    };
    return pick(all.filter(a => a.city === '西安')) || pick(all);
  });
  await kbPg.locator('#map-search').fill(kbTarget.query);
  await kbPg.waitForTimeout(140);
  await kbPg.keyboard.press('Enter');
  await kbPg.waitForTimeout(200);
  const kbAfterSearch = await kbPinState(kbPg);
  check(`${tag} 搜索回车选中目标：该图钉 tabindex=0、activePinId 与卡片同步`,
    !!kbTarget && kbAfterSearch.selectedId === kbTarget.id && kbAfterSearch.stateActivePinId === kbTarget.id &&
    kbAfterSearch.tabbableIds.length === 1 && kbAfterSearch.tabbableIds[0] === kbTarget.id &&
    JSON.stringify(kbAfterSearch.selectedPinIds) === JSON.stringify([kbTarget.id]) &&
    !kbAfterSearch.cardHidden && kbAfterSearch.cardTitle === kbTarget.shortName,
    JSON.stringify({ target: kbTarget && kbTarget.id, selected: kbAfterSearch.selectedId, tab: kbAfterSearch.tabbableIds, active: kbAfterSearch.stateActivePinId, title: kbAfterSearch.cardTitle }));
  await kbPg.locator('#map-search').fill('');
  await kbPg.waitForTimeout(180);

  // 筛选城市「西安」：移动端折叠态城市下拉隐藏，先点筛选展开面板
  const kbCityShown = await kbPg.evaluate(() => { const el = document.querySelector('#map-city'); return !!el && el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0; });
  if (!kbCityShown) {
    await kbPg.locator('[data-action="map-filter-toggle"]').click();
    await kbPg.waitForTimeout(160);
  }
  await kbPg.locator('#map-city').selectOption('西安');
  await kbPg.waitForTimeout(220);
  const kbXian = await kbPinState(kbPg);
  const kbXianExpected = (await kbCityExpectedIds(kbPg, '西安')).sort((a, b) => a - b);
  const kbXianTabExp = !!kbTarget && kbTarget.city === '西安' ? kbTarget.id : kbXian.ids[0];
  check(`${tag} 筛选城市「西安」：可见图钉减少、仍恰 1 个 tabindex=0 且 activePinId 符合优先级`,
    kbXianExpected.length > 0 && kbXianExpected.length < 213 && kbXian.count === kbXianExpected.length &&
    JSON.stringify(kbXian.ids.map(id => id).sort((a, b) => a - b)) === JSON.stringify(kbXianExpected) &&
    kbXian.tabbableIds.length === 1 && kbXian.tabbableIds[0] === kbXianTabExp &&
    kbXian.stateActivePinId === kbXianTabExp && kbXian.minusOneCount === kbXian.count - 1 &&
    kbXian.selectedId === null && kbXian.cardHidden,
    JSON.stringify({ n: kbXianExpected.length, count: kbXian.count, tab: kbXian.tabbableIds, expTab: kbXianTabExp, active: kbXian.stateActivePinId }));

  // 聚焦某图钉后该图钉被筛掉：焦点回落到新 active pin，不落到 body
  const kbOther = await kbPg.evaluate(() => {
    const data = window.CARD_DATA;
    const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
    const cities = {};
    all.forEach(a => { if (a.city && a.city !== '西安') cities[a.city] = (cities[a.city] || 0) + 1; });
    const names = Object.keys(cities).sort((a, b) => cities[b] - cities[a] || a.localeCompare(b));
    if (!names.length) return null;
    const city = names[0];
    const ids = all.filter(a => a.city === city).map(a => a.id);
    const xianIds = [...document.querySelectorAll('#map-canvas .map-pin[data-attraction-id]')].map(el => Number(el.getAttribute('data-attraction-id')));
    const focusId = xianIds.filter(id => ids.indexOf(id) === -1)[0] || xianIds[0];
    return { city: city, ids: ids, firstId: ids[0], focusId: focusId };
  });
  const kbFocusRemovedOk = await kbFocusPin(kbPg, kbOther.focusId);
  const kbBeforeRemove = await kbPinState(kbPg);
  await kbPg.evaluate((city) => {
    const sel = document.querySelector('#map-city');
    sel.value = city;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }, kbOther.city);
  await kbPg.waitForTimeout(240);
  const kbAfterRemove = await kbPinState(kbPg);
  const kbOtherExpected = kbOther.ids.slice().sort((a, b) => a - b);
  const kbOtherTabExp = kbOther.ids.indexOf(kbTarget.id) !== -1 ? kbTarget.id : kbOther.firstId;
  check(`${tag} 聚焦图钉被筛选移除后：焦点落到新 active pin（不落 body），tabindex 仍唯一`,
    kbFocusRemovedOk && kbBeforeRemove.focusedPinId === kbOther.focusId &&
    kbAfterRemove.count === kbOtherExpected.length && kbAfterRemove.count < 213 &&
    JSON.stringify(kbAfterRemove.ids.slice().sort((a, b) => a - b)) === JSON.stringify(kbOtherExpected) &&
    kbAfterRemove.ids.indexOf(kbOther.focusId) === -1 &&
    !kbAfterRemove.activeIsBody && kbAfterRemove.focusedPinId != null &&
    kbAfterRemove.tabbableIds.length === 1 && kbAfterRemove.tabbableIds[0] === kbOtherTabExp &&
    kbAfterRemove.focusedPinId === kbOtherTabExp && kbAfterRemove.stateActivePinId === kbOtherTabExp &&
    kbAfterRemove.minusOneCount === kbAfterRemove.count - 1,
    JSON.stringify({ city: kbOther.city, beforeFocus: kbBeforeRemove.focusedPinId, removed: kbOther.focusId, focus: kbAfterRemove.focusedPinId, tab: kbAfterRemove.tabbableIds, exp: kbOtherTabExp, active: kbAfterRemove.stateActivePinId, n: kbAfterRemove.count, body: kbAfterRemove.activeIsBody }));

  // 筛选后无可见图钉：焦点落到 #map-search（若可见）或筛选按钮
  const kbEmptyFocusId = kbAfterRemove.tabbableIds[0];
  const kbEmptyFocusOk = await kbFocusPin(kbPg, kbEmptyFocusId);
  await kbPg.evaluate(() => {
    const input = document.querySelector('#map-search');
    input.value = '不存在xyz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await kbPg.waitForTimeout(220);
  const kbEmpty = await kbPinState(kbPg);
  const kbEmptyFocusExpected = kbEmpty.searchVisible ? (kbEmpty.activeId === 'map-search') : (kbEmpty.activeAction === 'map-filter-toggle');
  check(`${tag} 筛选后无可见图钉：无 tabindex=0、activePinId 清空，焦点回落到搜索框或筛选按钮（不落 body）`,
    kbEmptyFocusOk && kbEmpty.count === 0 && kbEmpty.tabbableIds.length === 0 && kbEmpty.stateActivePinId === null &&
    kbEmpty.emptyVisible && !kbEmpty.activeIsBody && kbEmptyFocusExpected,
    JSON.stringify({ count: kbEmpty.count, tab: kbEmpty.tabbableIds, active: kbEmpty.stateActivePinId, searchVisible: kbEmpty.searchVisible, activeId: kbEmpty.activeId, activeAction: kbEmpty.activeAction, body: kbEmpty.activeIsBody, empty: kbEmpty.emptyVisible }));

  // 清除筛选恢复 213 个图钉与唯一 tabindex=0
  await kbPg.locator('#map-empty [data-action="map-clear-filters"]').click();
  await kbPg.waitForTimeout(240);
  const kbCleared = await kbPinState(kbPg);
  check(`${tag} 清除筛选恢复 213 个图钉且仍恰 1 个 tabindex=0`,
    kbCleared.count === 213 && kbCleared.tabbableIds.length === 1 && kbCleared.minusOneCount === 212 &&
    kbCleared.stateActivePinId === kbCleared.tabbableIds[0] && kbCleared.selectedId === null && !kbCleared.emptyVisible,
    JSON.stringify({ count: kbCleared.count, tab: kbCleared.tabbableIds, active: kbCleared.stateActivePinId }));

  // 行程地图模式：没有 .map-pin，原行程站点标记/卡片可用
  await kbPg.locator('[data-action="map-mode"][data-mode="trips"]').click();
  await kbPg.waitForTimeout(260);
  const kbTrip = await kbTripState(kbPg);
  check(`${tag} 行程地图模式：无 .map-pin / tabindex=0，站点标记、行程下拉与行程卡正常`,
    kbTrip.hash === '#/map' && kbTrip.pins === 0 && kbTrip.tabbable === 0 && kbTrip.stopDom === 2 &&
    kbTrip.stopButtons === 2 && !kbTrip.cardHidden && kbTrip.cardText.includes('键盘测试行程') &&
    kbTrip.planOptions === 1 && kbTrip.planValue === 'kb-plan-1' && !kbTrip.planDisabled &&
    kbTrip.stub.benefitPins === 0 && kbTrip.stub.stopMarkers === 2 && kbTrip.stub.polylines === 1 &&
    kbTrip.clusters === 0 && kbTrip.clusterDom === 0,
    JSON.stringify(kbTrip));
  await kbPg.evaluate(() => { window.__mapStub.clickMarker(6); });
  await kbPg.waitForTimeout(180);
  const kbTripClicked = await kbTripState(kbPg);
  check(`${tag} 行程地图点站点仍可选中并展示站点预览（原行程行为不受影响）`,
    kbTripClicked.selectedId === 6 && kbTripClicked.preview && kbTripClicked.activeStopBtns.length === 1 &&
    kbTripClicked.activeStopBtns[0] === 6 && kbTripClicked.pins === 0 && kbTripClicked.tabbable === 0,
    JSON.stringify({ selected: kbTripClicked.selectedId, preview: kbTripClicked.preview, activeStop: kbTripClicked.activeStopBtns, pins: kbTripClicked.pins }));

  // 离开地图 teardown 清空 activePinId
  await kbPg.evaluate(() => RoamApp.setRoute('benefits'));
  await kbPg.waitForSelector('.ledger-row');
  await kbPg.waitForTimeout(120);
  const kbTeardown = await kbPg.evaluate(() => ({ route: RoamApp.route, activePinId: RoamApp.mapView.activePinId }));
  check(`${tag} 离开地图 teardown 清空 activePinId`, kbTeardown.route === 'benefits' && kbTeardown.activePinId === null, JSON.stringify(kbTeardown));
  check(`${tag} 流程无 console.error / pageerror`, kbErrors.length === 0, kbErrors.join(' || '));
  await kbCtx.close();
}

// ———————————————————————— 第四轮：移动端地图搜索常驻（独立上下文） ————————————————————————
const msaCases = [
  { label: '390×844', width: 390, height: 844 },
  { label: '320×640', width: 320, height: 640 }
];
for (const msac of msaCases) {
  const msaCtx = await browser.newContext({ viewport: { width: msac.width, height: msac.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await msaCtx.addInitScript(freezeNowScript);
  await msaCtx.addInitScript(mapStubScript);
  const msaPg = await msaCtx.newPage();
  const msaErrors = [];
  msaPg.on('console', m => { if (m.type() === 'error') msaErrors.push(`[console.error] ${m.text()}`); });
  msaPg.on('pageerror', e => msaErrors.push(`[pageerror] ${e.message}`));
  msaPg.on('requestfailed', r => msaErrors.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
  const msaSettle = async (ms = 160) => msaPg.waitForTimeout(ms);
  const msaState = async () => msaPg.evaluate(() => {
    const rect = (el) => { if (!el) return { left: 0, right: 0, top: 0, bottom: 0, w: 0, h: 0 }; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
    const tb = document.querySelector('.map-toolbar');
    const btn = document.querySelector('[data-action="map-filter-toggle"]');
    const panel = document.querySelector('#map-filter-panel');
    const stage = document.querySelector('#map-stage');
    const input = document.querySelector('#map-search');
    const city = document.querySelector('#map-city');
    const active = document.activeElement;
    const doc = document.documentElement;
    const ids = ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable', 'map-filter-month'];
    const selects = ids.map(id => rect(document.getElementById(id)));
    const page = document.querySelector('.map-page');
    const card = document.querySelector('#map-card');
    return {
      mode: page.getAttribute('data-map-mode'),
      filtersOpen: page.getAttribute('data-filters-open'),
      expanded: btn ? btn.getAttribute('aria-expanded') : null,
      toggleText: btn ? btn.querySelector('.map-filter-toggle-label').textContent.trim() : '',
      btn: rect(btn), panel: rect(panel), panelHidden: !!panel && panel.hidden, panelSW: panel ? panel.scrollWidth : 0, panelCW: panel ? panel.clientWidth : 0,
      panelCols: panel ? getComputedStyle(panel).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
      panelSelects: panel ? panel.querySelectorAll('select').length : 0,
      selects: selects, selectRows: new Set(selects.map(s => s.top)).size, selectCols: new Set(selects.map(s => s.left)).size,
      city: rect(city), cityHidden: !city || rect(city).w === 0 || rect(city).h === 0,
      search: rect(input), searchVisible: !!input && input.getClientRects().length > 0 && rect(input).w > 0 && rect(input).h > 0,
      placeholder: input ? input.getAttribute('placeholder') : '', aria: input ? input.getAttribute('aria-label') : '',
      inputDisabled: input ? input.disabled : true, query: input ? input.value : '',
      tool: rect(tb), toolSW: tb ? tb.scrollWidth : 0, toolCW: tb ? tb.clientWidth : 0,
      stage: rect(stage), sw: doc.scrollWidth, cw: doc.clientWidth, vw: innerWidth,
      activeId: active && active.id ? active.id : '', activeAction: active && active.getAttribute ? (active.getAttribute('data-action') || '') : '',
      count: document.querySelector('#map-count') ? document.querySelector('#map-count').textContent : '',
      pins: window.__mapStub ? window.__mapStub.activeCounts().benefitPins : -1,
      cardVisible: !!card && !card.hidden, cardTitle: card && card.querySelector('.map-card-title') ? card.querySelector('.map-card-title').textContent : ''
    };
  });
  const msaFits = (s, label) => {
    const maxToolH = s.filtersOpen === 'true' ? 280 : 100;
    check(`${msac.label} ${label}：无横向溢出、搜索与筛选按钮在视口内、工具条不遮满舞台`,
      s.sw <= s.cw + 1 && s.toolSW <= s.toolCW + 1 && s.tool.left >= 0 && s.tool.right <= s.vw && s.tool.top >= s.stage.top && s.tool.bottom <= s.stage.bottom &&
      s.tool.h > 0 && s.tool.h <= maxToolH && s.stage.bottom - s.tool.bottom >= 150 && s.tool.h <= s.stage.h - 150 &&
      s.searchVisible && s.search.left >= 0 && s.search.right <= s.vw && s.search.left >= s.tool.left && s.search.right <= s.tool.right &&
      s.btn.left >= 0 && s.btn.right <= s.vw && s.btn.left >= s.tool.left && s.btn.right <= s.tool.right && s.btn.h === 30,
      JSON.stringify({ sw: s.sw, cw: s.cw, tool: s.tool, search: s.search, btn: s.btn, stage: s.stage }));
  };
  await msaPg.goto(BASE + '#/map', { waitUntil: 'networkidle' });
  await msaPg.waitForFunction(() => { const l = document.querySelector('#map-loading'); return l && l.hidden && window.__mapStub && window.__mapStub.maps.length === 1 && document.querySelector('#map-count')?.textContent === '显示 213 / 213 处地点'; });
  await msaSettle(220);
  const msaClosed = await msaState();
  check(`${msac.label} 折叠态：模式/计数/筛选首行保留，搜索第二行全宽 30px、城市与面板隐藏`,
    msaClosed.mode === 'benefits' && msaClosed.filtersOpen === 'false' && msaClosed.expanded === 'false' && msaClosed.toggleText === '筛选' &&
    msaClosed.panelHidden && msaClosed.panel.h === 0 && msaClosed.cityHidden && msaClosed.searchVisible &&
    msaClosed.search.h === 30 && msaClosed.search.w >= msaClosed.tool.w - 24 &&
    msaClosed.placeholder === '搜地点 / 城市 / 标签' && msaClosed.aria === '搜索地点' && !msaClosed.inputDisabled,
    JSON.stringify({ mode: msaClosed.mode, filtersOpen: msaClosed.filtersOpen, panelHidden: msaClosed.panelHidden, cityHidden: msaClosed.cityHidden, search: msaClosed.search, tool: msaClosed.tool, placeholder: msaClosed.placeholder, aria: msaClosed.aria }));
  msaFits(msaClosed, '折叠态');

  // 折叠态直接点击 #map-search 输入「翠华」回车选中翠华山并打开卡片
  await msaPg.locator('#map-search').click();
  await msaPg.locator('#map-search').fill('翠华');
  await msaSettle(180);
  const msaBeforeEnter = await msaState();
  await msaPg.locator('#map-search').press('Enter');
  await msaSettle(220);
  const msaPicked = await msaState();
  check(`${msac.label} 折叠态直接点搜索输入「翠华」：实时筛选 1 项，回车选中翠华山并打开 #map-card（面板仍折叠）`,
    msaBeforeEnter.count === '显示 1 / 213 处地点' && msaBeforeEnter.pins === 1 && msaBeforeEnter.panelHidden &&
    msaPicked.cardVisible && msaPicked.cardTitle === '翠华山' && msaPicked.panelHidden && msaPicked.filtersOpen === 'false' && msaPicked.searchVisible,
    JSON.stringify({ before: { count: msaBeforeEnter.count, pins: msaBeforeEnter.pins }, card: msaPicked.cardTitle, cardVisible: msaPicked.cardVisible, panelHidden: msaPicked.panelHidden, filtersOpen: msaPicked.filtersOpen }));
  msaFits(msaPicked, '折叠态搜索选中');

  // 清除搜索：清空输入后搜索框仍可见并保持焦点
  await msaPg.locator('#map-card [data-action="map-close-card"]').click();
  await msaSettle(140);
  await msaPg.locator('#map-search').click();
  await msaPg.locator('#map-search').fill('');
  await msaSettle(160);
  const msaClearedSearch = await msaState();
  check(`${msac.label} 清除搜索词后恢复 213 项，搜索框仍可见并保持聚焦，面板保持折叠`,
    msaClearedSearch.count === '显示 213 / 213 处地点' && msaClearedSearch.pins === 213 && msaClearedSearch.query === '' &&
    msaClearedSearch.searchVisible && msaClearedSearch.activeId === 'map-search' && msaClearedSearch.panelHidden && msaClearedSearch.filtersOpen === 'false',
    JSON.stringify({ count: msaClearedSearch.count, query: msaClearedSearch.query, activeId: msaClearedSearch.activeId, searchVisible: msaClearedSearch.searchVisible }));

  // 清除筛选：无结果空态点击「清除筛选」后搜索仍可见并聚焦
  await msaPg.locator('#map-search').fill('不存在xyz');
  await msaSettle(180);
  const msaEmpty = await msaState();
  await msaPg.locator('#map-empty [data-action="map-clear-filters"]').click();
  await msaSettle(200);
  const msaClearedFilters = await msaState();
  check(`${msac.label} 折叠态空态「清除筛选」：恢复 213 项、搜索仍可见并聚焦、城市与面板保持隐藏`,
    msaEmpty.pins === 0 && msaClearedFilters.count === '显示 213 / 213 处地点' && msaClearedFilters.pins === 213 &&
    msaClearedFilters.query === '' && msaClearedFilters.searchVisible && msaClearedFilters.activeId === 'map-search' &&
    msaClearedFilters.cityHidden && msaClearedFilters.panelHidden && msaClearedFilters.filtersOpen === 'false',
    JSON.stringify({ emptyPins: msaEmpty.pins, count: msaClearedFilters.count, query: msaClearedFilters.query, activeId: msaClearedFilters.activeId, searchVisible: msaClearedFilters.searchVisible, cityHidden: msaClearedFilters.cityHidden, panelHidden: msaClearedFilters.panelHidden }));

  // 展开面板：第二行搜索保持可见，第三行城市，下方 6 个筛选下拉 2 列 3 行
  await msaPg.locator('[data-action="map-filter-toggle"]').click();
  await msaSettle(200);
  const msaExpanded = await msaState();
  check(`${msac.label} 展开态：搜索保持第二行可见，城市紧随其后，6 个筛选下拉 2 列 3 行完整可见`,
    msaExpanded.filtersOpen === 'true' && msaExpanded.expanded === 'true' && msaExpanded.toggleText === '收起筛选' && !msaExpanded.panelHidden &&
    msaExpanded.btn.h === 30 && msaExpanded.searchVisible && msaExpanded.search.h === 30 && !msaExpanded.cityHidden &&
    msaExpanded.city.h >= 28 && msaExpanded.city.top >= msaExpanded.search.bottom && msaExpanded.city.bottom <= msaExpanded.panel.top + 1 &&
    msaExpanded.panelCols === 2 && msaExpanded.panelSelects === 6 && msaExpanded.selects.length === 6 &&
    msaExpanded.selectRows === 3 && msaExpanded.selectCols === 2 &&
    msaExpanded.selects.every(s => s.w > 0 && s.h >= 28 && s.left >= msaExpanded.panel.left - 1 && s.right <= msaExpanded.panel.right + 1 && s.top >= msaExpanded.panel.top - 1 && s.bottom <= msaExpanded.panel.bottom + 1) &&
    msaExpanded.panel.left >= msaExpanded.tool.left - 1 && msaExpanded.panel.right <= msaExpanded.tool.right + 1 && msaExpanded.panelSW <= msaExpanded.panelCW + 1,
    JSON.stringify({ search: msaExpanded.search, city: msaExpanded.city, panel: msaExpanded.panel, rows: msaExpanded.selectRows, cols: msaExpanded.panelCols, selects: msaExpanded.selects }));
  msaFits(msaExpanded, '展开态');

  // 展开面板选择城市「西安」与月份 12 月：计数按 CARD_DATA 计算
  const msaExpected = await msaPg.evaluate(() => {
    const data = window.CARD_DATA;
    const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
    const has12 = (a) => Array.isArray(a.bestMonths) && a.bestMonths.indexOf(12) !== -1;
    const expected = all.filter(a => a.city === '西安' && has12(a)).map(a => a.id).sort((a, b) => a - b);
    return { total: all.length, expected: expected, count: expected.length };
  });
  await msaPg.selectOption('#map-city', '西安');
  await msaSettle(160);
  await msaPg.selectOption('#map-filter-month', '12');
  await msaSettle(200);
  const msaFiltered = await msaState();
  const msaPinIds = await msaPg.evaluate(() => [...document.querySelectorAll('#map-canvas .map-pin[data-attraction-id]')].map(el => Number(el.getAttribute('data-attraction-id'))).sort((a, b) => a - b));
  const msaPanelCount = await msaPg.evaluate(() => ['map-filter-grade', 'map-filter-category', 'map-filter-benefit', 'map-filter-status', 'map-filter-bookable', 'map-filter-month'].filter(id => document.getElementById(id).value !== 'all' && document.getElementById(id).value !== '全部').length);
  check(`${msac.label} 展开态选择城市「西安」+ 12 月：计数、图钉集合与按钮计数按 CARD_DATA 计算`,
    msaExpected.count > 0 && msaExpected.count < 213 && msaPanelCount === 1 && msaFiltered.count === '显示 ' + msaExpected.count + ' / 213 处地点' &&
    msaFiltered.pins === msaExpected.count && JSON.stringify(msaPinIds) === JSON.stringify(msaExpected.expected) &&
    msaFiltered.toggleText === '收起筛选 · ' + msaPanelCount && msaFiltered.searchVisible && !msaFiltered.cityHidden,
    JSON.stringify({ expected: msaExpected.count, count: msaFiltered.count, pins: msaFiltered.pins, toggleText: msaFiltered.toggleText, panelCount: msaPanelCount }));
  msaFits(msaFiltered, '展开态筛选后');

  // 收起面板：城市与面板隐藏，搜索仍可见，筛选结果保留
  await msaPg.locator('[data-action="map-filter-toggle"]').click();
  await msaSettle(180);
  const msaReclosed = await msaState();
  check(`${msac.label} 收起面板后：城市与面板隐藏，搜索仍常驻第二行，已选筛选计数保留`,
    msaReclosed.filtersOpen === 'false' && msaReclosed.expanded === 'false' && msaReclosed.toggleText === '筛选 · ' + msaPanelCount &&
    msaReclosed.panelHidden && msaReclosed.panel.h === 0 && msaReclosed.cityHidden && msaReclosed.searchVisible &&
    msaReclosed.search.h === 30 && msaReclosed.count === '显示 ' + msaExpected.count + ' / 213 处地点' && msaReclosed.pins === msaExpected.count,
    JSON.stringify({ filtersOpen: msaReclosed.filtersOpen, toggleText: msaReclosed.toggleText, panelHidden: msaReclosed.panelHidden, cityHidden: msaReclosed.cityHidden, search: msaReclosed.search, count: msaReclosed.count, pins: msaReclosed.pins }));
  msaFits(msaReclosed, '再次收起');

  // 行程地图不显示权益搜索框，切回权益地图后搜索恢复常驻
  await msaPg.locator('[data-action="map-mode"][data-mode="trips"]').click();
  await msaSettle(220);
  const msaTrip = await msaState();
  await msaPg.locator('[data-action="map-mode"][data-mode="benefits"]').click();
  await msaSettle(220);
  const msaBack = await msaState();
  check(`${msac.label} 行程地图不显示权益搜索框，切回权益地图后搜索恢复常驻折叠态`,
    msaTrip.mode === 'trips' && !msaTrip.searchVisible && msaTrip.search.w === 0 &&
    msaBack.mode === 'benefits' && msaBack.searchVisible && msaBack.search.h === 30 && msaBack.cityHidden && msaBack.panelHidden && msaBack.filtersOpen === 'false',
    JSON.stringify({ tripMode: msaTrip.mode, tripSearchVisible: msaTrip.searchVisible, tripSearchW: msaTrip.search.w, backMode: msaBack.mode, backSearchVisible: msaBack.searchVisible, backCityHidden: msaBack.cityHidden }));
  check(`${msac.label} 搜索常驻与筛选流程无 console.error / pageerror / requestfailed`, msaErrors.length === 0, msaErrors.join(' || '));
  await msaCtx.close();
}

// ———————————————————————— 第四轮：权益明细排序（独立上下文） ————————————————————————
async function ledgerRowsState(pg) {
  return pg.evaluate(() => {
    const results = document.querySelector('#benefit-results');
    const rows = [...document.querySelectorAll('#benefit-results .ledger-row')];
    const headThs = [...document.querySelectorAll('.ledger-table thead th')];
    const active = document.activeElement;
    const sel = document.querySelector('#ledger-sort');
    const selVisible = !!sel && getComputedStyle(sel).display !== 'none' && sel.getClientRects().length > 0 && sel.getBoundingClientRect().width > 0 && sel.getBoundingClientRect().height > 0;
    const reset = document.querySelector('.filter-bar-actions [data-action="reset-ledger-sort"]');
    const tools = document.querySelector('.filter-tools');
    const chips = document.querySelector('#benefit-filter-chips');
    const doc = document.documentElement;
    const bar = document.querySelector('#benefit-results .filter-bar');
    const selLabel = sel ? sel.closest('label') : null;
    const selRect = sel ? sel.getBoundingClientRect() : null;
    const chipsRect = chips ? chips.getBoundingClientRect() : null;
    return {
      ids: rows.map(r => Number(r.getAttribute('data-id'))),
      kinds: rows.map(r => r.getAttribute('data-kind') || ''),
      names: rows.map(r => (r.querySelector('.ledger-name-btn')?.textContent || '').trim()),
      count: Number(bar ? bar.getAttribute('data-result-count') : -1),
      announcer: document.querySelector('#benefit-announcer')?.textContent || '',
      homeHintFirst: results ? (results.firstElementChild && results.firstElementChild.classList.contains('home-hint')) : false,
      head: headThs.map(th => ({
        text: th.textContent.trim(),
        ariaSort: th.getAttribute('aria-sort'),
        keys: [...th.querySelectorAll('[data-action="sort-ledger"]')].map(b => b.getAttribute('data-sort-key')),
        btnTexts: [...th.querySelectorAll('[data-action="sort-ledger"]')].map(b => b.textContent.trim()),
        btnClasses: [...th.querySelectorAll('[data-action="sort-ledger"]')].map(b => b.className)
      })),
      sortButtons: [...document.querySelectorAll('.ledger-table thead .lt-sort-btn')].length,
      activeSortKey: active && active.getAttribute ? (active.getAttribute('data-sort-key') || '') : '',
      activeAction: active && active.getAttribute ? (active.getAttribute('data-action') || '') : '',
      activeId: active && active.id ? active.id : '',
      activeTag: active && active.tagName ? active.tagName : '',
      resetCount: reset ? 1 : 0,
      resetText: reset ? reset.textContent.trim() : '',
      resetClass: reset ? reset.className : '',
      selectValue: sel ? sel.value : '',
      selectVisible: selVisible,
      selectRect: selRect ? { w: Math.round(selRect.width), h: Math.round(selRect.height), left: Math.round(selRect.left), right: Math.round(selRect.right) } : null,
      selectOptions: sel ? [...sel.options].map(o => ({ value: o.value, text: o.textContent.trim() })) : [],
      selectLabelFor: selLabel ? (selLabel.getAttribute('for') || '') : '',
      selectHiddenText: selLabel ? (selLabel.querySelector('.visually-hidden')?.textContent.trim() || '') : '',
      theadDisplay: (() => { const th = document.querySelector('.ledger-table thead'); return th ? getComputedStyle(th).display : ''; })(),
      toolsSW: tools ? tools.scrollWidth : 0,
      toolsCW: tools ? tools.clientWidth : 0,
      chipsSW: chips ? chips.scrollWidth : 0,
      chipsCW: chips ? chips.clientWidth : 0,
      chipsInView: !!chipsRect && chipsRect.left >= -0.5 && chipsRect.right <= innerWidth + 0.5,
      docSW: doc.scrollWidth,
      docCW: doc.clientWidth
    };
  });
}

async function expectedLedgerIds(pg, spec) {
  return pg.evaluate((s) => {
    const data = window.CARD_DATA;
    const all = data.attractions.concat(data.freeSpots || [], data.paidSpots || []);
    const sign = s.dir === 'desc' ? -1 : 1;
    const isRef = (a) => a.isFreeOpen === true || a.isPaidOpen === true;
    const list = all.filter((a) => {
      if (s.city && a.city !== s.city) return false;
      if (s.month && !(Array.isArray(a.bestMonths) && a.bestMonths.indexOf(s.month) !== -1)) return false;
      return true;
    });
    const start = window.RoamCore.monthOfISO(window.RoamCore.todayISO());
    const monthOffset = (a) => {
      for (let i = 0; i < 12; i += 1) {
        const m = ((start - 1 + i) % 12) + 1;
        if (Array.isArray(a.bestMonths) && a.bestMonths.indexOf(m) !== -1) return i;
      }
      return 12;
    };
    const home = window.RoamCore.normalizePlacePoint(window.RoamApp.state.home);
    const distKm = (a) => {
      if (!home) return null;
      const c = window.ROAM_COORDS && window.ROAM_COORDS[String(a.id)];
      if (!c || typeof c.lng !== 'number' || typeof c.lat !== 'number') return null;
      const km = window.RoamCore.distanceKm(home, { lng: c.lng, lat: c.lat });
      return km == null ? null : km;
    };
    const valOf = (a) => {
      if (isRef(a)) return Number(a.gatePrice) || 0;
      const rem = window.RoamCore.usageOf(a, window.RoamApp.state.visits).remaining || 0;
      return window.RoamCore.round2(a.gatePrice - a.cardPrice) * Math.max(1, rem);
    };
    if (!s.key || s.key === 'default') {
      if (home) {
        list.sort((a, b) => {
          const da = distKm(a), db = distKm(b);
          const va = da != null, vb = db != null;
          if (va !== vb) return va ? -1 : 1;
          if (va && vb && da !== db) return da - db;
          const c = valOf(b) - valOf(a);
          return c !== 0 ? c : a.id - b.id;
        });
      } else {
        list.sort((a, b) => {
          const oa = monthOffset(a), ob = monthOffset(b);
          if (oa !== ob) return oa - ob;
          const ra = isRef(a), rb = isRef(b);
          if (ra !== rb) return ra ? 1 : -1;
          const c = valOf(b) - valOf(a);
          return c !== 0 ? c : a.id - b.id;
        });
      }
      return list.map(a => a.id);
    }
    list.sort((a, b) => {
      let cmp = 0;
      if (s.key === 'name') {
        cmp = String(a.name).localeCompare(String(b.name), 'zh-Hans-CN');
        return cmp !== 0 ? cmp * sign : a.id - b.id;
      }
      if (s.key === 'value') {
        const va = isRef(a) ? (Number(a.gatePrice) || 0) : window.RoamCore.round2(a.gatePrice - a.cardPrice);
        const vb = isRef(b) ? (Number(b.gatePrice) || 0) : window.RoamCore.round2(b.gatePrice - b.cardPrice);
        cmp = va - vb;
        return cmp !== 0 ? cmp * sign : a.id - b.id;
      }
      if (s.key === 'progress') {
        const ra = isRef(a), rb = isRef(b);
        if (ra !== rb) return ra ? 1 : -1;
        if (ra && rb) return a.id - b.id;
        const ua = window.RoamCore.usageOf(a, window.RoamApp.state.visits).remaining;
        const ub = window.RoamCore.usageOf(b, window.RoamApp.state.visits).remaining;
        cmp = ua - ub;
        return cmp !== 0 ? cmp * sign : a.id - b.id;
      }
      if (s.key === 'month') {
        cmp = monthOffset(a) - monthOffset(b);
        return cmp !== 0 ? cmp * sign : a.id - b.id;
      }
      if (s.key === 'distance') {
        const da = distKm(a), db = distKm(b);
        const va = da != null, vb = db != null;
        if (va !== vb) return va ? -1 : 1;
        if (!va) return a.id - b.id;
        cmp = da - db;
        return cmp !== 0 ? cmp * sign : a.id - b.id;
      }
      return a.id - b.id;
    });
    return list.map(a => a.id);
  }, spec);
}

const lstCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await lstCtx.addInitScript(freezeNowScript);
const lstPg = await lstCtx.newPage();
const lstErrors = [];
lstPg.on('console', m => { if (m.type() === 'error') lstErrors.push(`[console.error] ${m.text()}`); });
lstPg.on('pageerror', e => lstErrors.push(`[pageerror] ${e.message}`));
lstPg.on('requestfailed', r => lstErrors.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
const sSettle = async (ms = 100) => lstPg.waitForTimeout(ms);
const sortClick = async (key) => {
  const loc = lstPg.locator(`.ledger-table thead [data-action="sort-ledger"][data-sort-key="${key}"]`);
  if (await loc.count()) await loc.click();
  await sSettle();
};
const resetClick = async () => {
  const loc = lstPg.locator('.filter-bar-actions [data-action="reset-ledger-sort"]');
  if (await loc.count()) await loc.click();
  await sSettle();
};

await lstPg.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
await lstPg.waitForSelector('.ledger-row');
await sSettle(140);
const s0 = await ledgerRowsState(lstPg);
const s0Exp = await expectedLedgerIds(lstPg, { key: 'default', dir: 'asc' });
check('排序桌面：默认按编号升序展示 213 行，播报仍为「筛出 213 项」', JSON.stringify(s0.ids) === JSON.stringify(s0Exp) && s0.ids.length === 213 && s0.announcer === '筛出 213 项', JSON.stringify({ first: s0.ids.slice(0, 5), announcer: s0.announcer, n: s0.ids.length }));
check('排序桌面：5 个可排序表头按钮与 aria-sort 初始 none，详情列不可排序，表头文本保持不变', s0.head.length === 6 &&
  JSON.stringify(s0.head.map(h => h.text)) === JSON.stringify(['名称', '权益 / 价格', '进度', '适宜月份', '距离', '详情']) &&
  JSON.stringify(s0.head.map(h => h.keys[0] || null)) === JSON.stringify(['name', 'value', 'progress', 'month', 'distance', null]) &&
  s0.sortButtons === 5 && s0.head.slice(0, 5).every(h => h.ariaSort === 'none' && h.keys.length === 1 && h.btnTexts[0] === h.text && h.btnClasses[0] === 'lt-sort-btn') &&
  s0.head[5].ariaSort === null && s0.head[5].keys.length === 0 && s0.resetCount === 0 &&
  (await lstPg.locator('.ledger-table thead .lt-sort-btn').first().evaluate(b => b.getAttribute('type') === 'button')),
  JSON.stringify(s0.head));

await sortClick('name');
const sNameAsc = await ledgerRowsState(lstPg);
const expNameAsc = await expectedLedgerIds(lstPg, { key: 'name', dir: 'asc' });
check('排序桌面：点击名称默认升序，按 CARD_DATA 名称排序，焦点留在同按钮，播报「已按名称升序排序」并出现默认排序按钮',
  JSON.stringify(sNameAsc.ids) === JSON.stringify(expNameAsc) && sNameAsc.head[0].ariaSort === 'ascending' && sNameAsc.head.slice(1, 5).every(h => h.ariaSort === 'none') &&
  sNameAsc.activeSortKey === 'name' && sNameAsc.activeAction === 'sort-ledger' && sNameAsc.activeTag === 'BUTTON' &&
  sNameAsc.announcer === '已按名称升序排序，筛出 213 项' && sNameAsc.resetCount === 1 && sNameAsc.resetText === '默认排序' && sNameAsc.resetClass.split(/\s+/).includes('link-btn'),
  JSON.stringify({ first: sNameAsc.ids.slice(0, 5), active: sNameAsc.activeSortKey, announcer: sNameAsc.announcer, reset: sNameAsc.resetText }));

await sortClick('name');
const sNameDesc = await ledgerRowsState(lstPg);
const expNameDesc = await expectedLedgerIds(lstPg, { key: 'name', dir: 'desc' });
check('排序桌面：再次点击名称切换降序，焦点留在同按钮，播报「已按名称降序排序」',
  JSON.stringify(sNameDesc.ids) === JSON.stringify(expNameDesc) && sNameDesc.head[0].ariaSort === 'descending' &&
  sNameDesc.activeSortKey === 'name' && sNameDesc.activeAction === 'sort-ledger' &&
  sNameDesc.announcer === '已按名称降序排序，筛出 213 项',
  JSON.stringify({ first: sNameDesc.ids.slice(0, 5), active: sNameDesc.activeSortKey, announcer: sNameDesc.announcer }));

await sortClick('value');
const sValueDesc = await ledgerRowsState(lstPg);
const expValueDesc = await expectedLedgerIds(lstPg, { key: 'value', dir: 'desc' });
check('排序桌面：点击权益价值默认降序，按年卡省额/参考价计算，焦点留按钮，播报「已按权益价值降序排序」',
  JSON.stringify(sValueDesc.ids) === JSON.stringify(expValueDesc) && sValueDesc.head[1].ariaSort === 'descending' &&
  sValueDesc.head[0].ariaSort === 'none' && sValueDesc.activeSortKey === 'value' && sValueDesc.activeAction === 'sort-ledger' &&
  sValueDesc.announcer === '已按权益价值降序排序，筛出 213 项',
  JSON.stringify({ first: sValueDesc.ids.slice(0, 5), active: sValueDesc.activeSortKey, announcer: sValueDesc.announcer }));

await sortClick('value');
const sValueAsc = await ledgerRowsState(lstPg);
const expValueAsc = await expectedLedgerIds(lstPg, { key: 'value', dir: 'asc' });
check('排序桌面：再次点击权益价值切换升序，播报「已按权益价值升序排序」',
  JSON.stringify(sValueAsc.ids) === JSON.stringify(expValueAsc) && sValueAsc.head[1].ariaSort === 'ascending' &&
  sValueAsc.activeSortKey === 'value' && sValueAsc.announcer === '已按权益价值升序排序，筛出 213 项',
  JSON.stringify({ first: sValueAsc.ids.slice(0, 5), active: sValueAsc.activeSortKey, announcer: sValueAsc.announcer }));

await lstPg.evaluate(() => { RoamApp.state.visits.push({ id: 'sort-visit-1', attractionId: 1, date: '2026-12-18', note: '' }); RoamApp.refresh(); });
await sSettle(140);
await sortClick('progress');
const sProgDesc = await ledgerRowsState(lstPg);
const expProgDesc = await expectedLedgerIds(lstPg, { key: 'progress', dir: 'desc' });
const progRefsAfter = (st) => { const firstRef = st.kinds.findIndex(k => k !== 'card'); return firstRef !== -1 && st.kinds.slice(firstRef).every(k => k !== 'card'); };
check('排序桌面：点击剩余次数默认降序，按 state.visits 计算且参考地点始终排在年卡之后',
  JSON.stringify(sProgDesc.ids) === JSON.stringify(expProgDesc) && progRefsAfter(sProgDesc) && sProgDesc.head[2].ariaSort === 'descending' &&
  sProgDesc.activeSortKey === 'progress' && sProgDesc.activeAction === 'sort-ledger' &&
  sProgDesc.announcer === '已按剩余次数降序排序，筛出 213 项',
  JSON.stringify({ first: sProgDesc.ids.slice(0, 5), tail: sProgDesc.ids.slice(-5), kindsTail: sProgDesc.kinds.slice(-5), active: sProgDesc.activeSortKey, announcer: sProgDesc.announcer }));

await sortClick('progress');
const sProgAsc = await ledgerRowsState(lstPg);
const expProgAsc = await expectedLedgerIds(lstPg, { key: 'progress', dir: 'asc' });
check('排序桌面：再次点击剩余次数切换升序，参考地点仍排在年卡之后且按编号升序',
  JSON.stringify(sProgAsc.ids) === JSON.stringify(expProgAsc) && progRefsAfter(sProgAsc) && sProgAsc.head[2].ariaSort === 'ascending' &&
  sProgAsc.activeSortKey === 'progress' && sProgAsc.announcer === '已按剩余次数升序排序，筛出 213 项',
  JSON.stringify({ first: sProgAsc.ids.slice(0, 5), tail: sProgAsc.ids.slice(-5), kindsTail: sProgAsc.kinds.slice(-5), active: sProgAsc.activeSortKey, announcer: sProgAsc.announcer }));

await sortClick('month');
const sMonthAsc = await ledgerRowsState(lstPg);
const expMonthAsc = await expectedLedgerIds(lstPg, { key: 'month', dir: 'asc' });
check('排序桌面：点击适宜月份默认升序，从当前月向后偏移 0–11 计算，焦点留按钮',
  JSON.stringify(sMonthAsc.ids) === JSON.stringify(expMonthAsc) && sMonthAsc.head[3].ariaSort === 'ascending' &&
  sMonthAsc.activeSortKey === 'month' && sMonthAsc.activeAction === 'sort-ledger' &&
  sMonthAsc.announcer === '已按适宜月份升序排序，筛出 213 项',
  JSON.stringify({ first: sMonthAsc.ids.slice(0, 5), active: sMonthAsc.activeSortKey, announcer: sMonthAsc.announcer }));

await sortClick('month');
const sMonthDesc = await ledgerRowsState(lstPg);
const expMonthDesc = await expectedLedgerIds(lstPg, { key: 'month', dir: 'desc' });
check('排序桌面：再次点击适宜月份切换降序，播报「已按适宜月份降序排序」',
  JSON.stringify(sMonthDesc.ids) === JSON.stringify(expMonthDesc) && sMonthDesc.head[3].ariaSort === 'descending' &&
  sMonthDesc.activeSortKey === 'month' && sMonthDesc.announcer === '已按适宜月份降序排序，筛出 213 项',
  JSON.stringify({ first: sMonthDesc.ids.slice(0, 5), active: sMonthDesc.activeSortKey, announcer: sMonthDesc.announcer }));

await sortClick('distance');
const sDistUnset = await ledgerRowsState(lstPg);
const expDistUnset = await expectedLedgerIds(lstPg, { key: 'distance', dir: 'asc' });
check('排序桌面：未设家时点击距离默认升序，unset 项按编号排序',
  JSON.stringify(sDistUnset.ids) === JSON.stringify(expDistUnset) && sDistUnset.head[4].ariaSort === 'ascending' &&
  sDistUnset.activeSortKey === 'distance' && sDistUnset.activeAction === 'sort-ledger' &&
  sDistUnset.announcer === '已按距离升序排序，筛出 213 项',
  JSON.stringify({ first: sDistUnset.ids.slice(0, 5), active: sDistUnset.activeSortKey, announcer: sDistUnset.announcer }));

await lstPg.evaluate(() => { RoamApp.state.home = { lng: 108.94, lat: 34.26 }; RoamApp.refresh(); });
await sSettle(140);
const sDistHome = await ledgerRowsState(lstPg);
const expDistHome = await expectedLedgerIds(lstPg, { key: 'distance', dir: 'asc' });
check('排序桌面：设家后按坐标 Haversine 距离升序排列，刷新后仍保持距离排序与 aria-sort',
  JSON.stringify(sDistHome.ids) === JSON.stringify(expDistHome) && sDistHome.head[4].ariaSort === 'ascending' &&
  sDistHome.announcer === '已按距离升序排序，筛出 213 项' && sDistHome.resetCount === 1,
  JSON.stringify({ first: sDistHome.ids.slice(0, 5), last: sDistHome.ids.slice(-5), aria: sDistHome.head[4].ariaSort, announcer: sDistHome.announcer }));

await lstPg.evaluate(() => { window.__sortSavedCoord201 = window.ROAM_COORDS['201']; delete window.ROAM_COORDS['201']; RoamApp.refresh(); });
await sSettle(140);
const sDistMissing = await ledgerRowsState(lstPg);
const expDistMissing = await expectedLedgerIds(lstPg, { key: 'distance', dir: 'asc' });
check('排序桌面：缺坐标（none）无论排序方向都排在有效距离之后并按编号',
  JSON.stringify(sDistMissing.ids) === JSON.stringify(expDistMissing) && sDistMissing.ids[sDistMissing.ids.length - 1] === 201,
  JSON.stringify({ tail: sDistMissing.ids.slice(-5) }));
await lstPg.evaluate(() => { if (window.__sortSavedCoord201) window.ROAM_COORDS['201'] = window.__sortSavedCoord201; delete window.__sortSavedCoord201; RoamApp.refresh(); });
await sSettle(140);

await sortClick('distance');
const sDistDesc = await ledgerRowsState(lstPg);
const expDistDesc = await expectedLedgerIds(lstPg, { key: 'distance', dir: 'desc' });
check('排序桌面：再次点击距离切换降序，焦点留按钮，播报「已按距离降序排序」',
  JSON.stringify(sDistDesc.ids) === JSON.stringify(expDistDesc) && sDistDesc.head[4].ariaSort === 'descending' &&
  sDistDesc.activeSortKey === 'distance' && sDistDesc.activeAction === 'sort-ledger' &&
  sDistDesc.announcer === '已按距离降序排序，筛出 213 项',
  JSON.stringify({ first: sDistDesc.ids.slice(0, 5), active: sDistDesc.activeSortKey, announcer: sDistDesc.announcer }));

await resetClick();
const sReset = await ledgerRowsState(lstPg);
const sResetExp = await expectedLedgerIds(lstPg, { key: 'default', dir: 'asc' });
check('排序桌面：默认排序按钮还原编号顺序，aria-sort 全部 none，焦点回到首个排序表头，播报回到「筛出 213 项」',
  JSON.stringify(sReset.ids) === JSON.stringify(sResetExp) && sReset.head.slice(0, 5).every(h => h.ariaSort === 'none') &&
  sReset.resetCount === 0 && sReset.announcer === '筛出 213 项' &&
  sReset.activeSortKey === 'name' && sReset.activeAction === 'sort-ledger' && sReset.activeTag === 'BUTTON' && !sReset.selectVisible,
  JSON.stringify({ first: sReset.ids.slice(0, 5), active: sReset.activeSortKey, announcer: sReset.announcer, selectVisible: sReset.selectVisible }));

await lstPg.selectOption('#filter-city', '西安');
await sSettle();
await lstPg.locator('[data-action="benefit-month-toggle"]').click();
await sSettle(140);
const sMonthNow = await lstPg.evaluate(() => RoamCore.monthOfISO(RoamCore.todayISO()));
const sFilteredDefaultExp = await expectedLedgerIds(lstPg, { key: 'default', dir: 'asc', city: '西安', month: sMonthNow });
const sFilteredDefault = await ledgerRowsState(lstPg);
check('排序桌面：叠加城市西安 + 只看本月筛选后默认结果按编号排列',
  JSON.stringify(sFilteredDefault.ids) === JSON.stringify(sFilteredDefaultExp) && sFilteredDefault.ids.length > 0 && sFilteredDefault.ids.length < 213 &&
  sFilteredDefault.count === sFilteredDefault.ids.length,
  JSON.stringify({ n: sFilteredDefault.ids.length, count: sFilteredDefault.count }));
await lstPg.locator('[data-action="benefit-view"][data-view="matrix"]').click();
await sSettle(140);
const sMatrixBase = await lstPg.evaluate(() => {
  const table = document.querySelector('.ledger-matrix');
  return { html: table ? table.outerHTML : '', chips: table ? table.querySelectorAll('.mx-chip').length : 0 };
});
await lstPg.locator('[data-action="benefit-view"][data-view="list"]').click();
await sSettle(140);

await sortClick('name');
const sFilteredSorted = await ledgerRowsState(lstPg);
const sFilteredSortedExp = await expectedLedgerIds(lstPg, { key: 'name', dir: 'asc', city: '西安', month: sMonthNow });
check('排序桌面：筛选结果内按名称升序排序，只影响行顺序，摘要计数不变',
  sFilteredSorted.ids.length === sFilteredDefault.ids.length && JSON.stringify(sFilteredSorted.ids) === JSON.stringify(sFilteredSortedExp) &&
  sFilteredSorted.count === sFilteredDefault.count && sFilteredSorted.head[0].ariaSort === 'ascending' &&
  sFilteredSorted.announcer === '已按名称升序排序，筛出 ' + sFilteredSorted.ids.length + ' 项' &&
  sFilteredSorted.resetCount === 1 && sFilteredSorted.selectValue === 'name:asc',
  JSON.stringify({ n: sFilteredSorted.ids.length, first: sFilteredSorted.ids.slice(0, 5), count: sFilteredSorted.count, announcer: sFilteredSorted.announcer }));

await lstPg.locator('[data-action="benefit-view"][data-view="matrix"]').click();
await sSettle(140);
const sMatrixSorted = await lstPg.evaluate(() => {
  const table = document.querySelector('.ledger-matrix');
  const sel = document.querySelector('#ledger-sort');
  const reset = document.querySelector('.filter-bar-actions [data-action="reset-ledger-sort"]');
  return {
    html: table ? table.outerHTML : '',
    chips: table ? table.querySelectorAll('.mx-chip').length : 0,
    selectValue: sel ? sel.value : '',
    resetCount: reset ? 1 : 0,
    ledgerRows: document.querySelectorAll('.ledger-row').length,
    sortButtons: document.querySelectorAll('.lt-sort-btn').length
  };
});
check('排序桌面：切到矩阵后矩阵内容与排序前完全一致（不受排序影响），排序状态保留',
  sMatrixBase.chips > 0 && sMatrixBase.html === sMatrixSorted.html && sMatrixSorted.chips === sMatrixBase.chips &&
  sMatrixSorted.ledgerRows === 0 && sMatrixSorted.sortButtons === 0 &&
  sMatrixSorted.selectValue === 'name:asc' && sMatrixSorted.resetCount === 1,
  JSON.stringify({ chipsBase: sMatrixBase.chips, chipsSorted: sMatrixSorted.chips, same: sMatrixBase.html === sMatrixSorted.html, select: sMatrixSorted.selectValue }));

await lstPg.locator('[data-action="benefit-view"][data-view="list"]').click();
await sSettle(140);
const sBackList = await ledgerRowsState(lstPg);
check('排序桌面：矩阵切回明细保持当前名称升序排序与结果行顺序',
  JSON.stringify(sBackList.ids) === JSON.stringify(sFilteredSortedExp) && sBackList.head[0].ariaSort === 'ascending' &&
  sBackList.announcer.includes('已按名称升序排序') && sBackList.homeHintFirst === false,
  JSON.stringify({ n: sBackList.ids.length, first: sBackList.ids.slice(0, 5), announcer: sBackList.announcer }));

await lstPg.locator('.filter-bar [data-action="clear-filters"]').click();
await sSettle(140);
const sCleared = await ledgerRowsState(lstPg);
const sClearedExp = await expectedLedgerIds(lstPg, { key: 'name', dir: 'asc' });
check('排序桌面：清空筛选不改排序，恢复 213 行且仍按名称升序',
  sCleared.ids.length === 213 && JSON.stringify(sCleared.ids) === JSON.stringify(sClearedExp) &&
  sCleared.head[0].ariaSort === 'ascending' && sCleared.selectValue === 'name:asc' && sCleared.resetCount === 1 &&
  sCleared.announcer === '已按名称升序排序，筛出 213 项',
  JSON.stringify({ n: sCleared.ids.length, first: sCleared.ids.slice(0, 5), announcer: sCleared.announcer }));

await sortClick('name');
const sBeforeLeave = await ledgerRowsState(lstPg);
check('排序桌面：离页前名称降序处于生效状态', sBeforeLeave.head[0].ariaSort === 'descending' && sBeforeLeave.announcer === '已按名称降序排序，筛出 213 项' && sBeforeLeave.resetCount === 1, JSON.stringify({ aria: sBeforeLeave.head[0].ariaSort, announcer: sBeforeLeave.announcer }));
await lstPg.locator('.spine-nav [data-nav="home"]').click();
await lstPg.waitForSelector('.home-page');
await sSettle(120);
await lstPg.locator('.spine-nav [data-nav="benefits"]').click();
await lstPg.waitForSelector('.ledger-row');
await sSettle(140);
const sReturn = await ledgerRowsState(lstPg);
const sReturnExp = await expectedLedgerIds(lstPg, { key: 'default', dir: 'asc' });
const sStorageAudit = await lstPg.evaluate(() => {
  let raw = '';
  try { raw = localStorage.getItem('guanzhong-roam-v1') || ''; } catch (e) { raw = ''; }
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
  const keys = parsed && typeof parsed === 'object' ? Object.keys(parsed) : [];
  const stateKeys = parsed && parsed.state && typeof parsed.state === 'object' ? Object.keys(parsed.state) : [];
  return { rawHasLedgerSort: raw.indexOf('ledgerSort') !== -1, rawHasSortKey: /"sortKey"|"sort"\s*:/.test(raw), hasLedgerSortKey: keys.indexOf('ledgerSort') !== -1 || stateKeys.indexOf('ledgerSort') !== -1 };
});
check('排序桌面：离开权益页再回来恢复默认排序、无排序残留，localStorage 无排序键',
  JSON.stringify(sReturn.ids) === JSON.stringify(sReturnExp) && sReturn.head.slice(0, 5).every(h => h.ariaSort === 'none') &&
  sReturn.resetCount === 0 && sReturn.announcer === '筛出 213 项' && sReturn.selectValue === 'default' &&
  !sStorageAudit.rawHasLedgerSort && !sStorageAudit.rawHasSortKey && !sStorageAudit.hasLedgerSortKey,
  JSON.stringify({ first: sReturn.ids.slice(0, 5), announcer: sReturn.announcer, select: sReturn.selectValue, storage: sStorageAudit }));
check('排序桌面流程无 console.error / pageerror / requestfailed', lstErrors.length === 0, lstErrors.join(' || '));
await lstCtx.close();

const sMobileCases = [
  { label: '390×844', width: 390, height: 844 },
  { label: '320×640', width: 320, height: 640 }
];
const sOptionValues = ['default', 'name:asc', 'name:desc', 'value:desc', 'value:asc', 'progress:desc', 'progress:asc', 'month:asc', 'month:desc', 'distance:asc', 'distance:desc'];
const sOptionLabels = ['默认（推荐）', '名称 A→Z', '名称 Z→A', '价值高→低', '价值低→高', '剩余次数多→少', '剩余次数少→多', '适宜月份近→远', '适宜月份远→近', '距离近→远', '距离远→近'];
for (const sc of sMobileCases) {
  const smctx = await browser.newContext({ viewport: { width: sc.width, height: sc.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await smctx.addInitScript(freezeNowScript);
  const smp = await smctx.newPage();
  const smErrors = [];
  smp.on('console', m => { if (m.type() === 'error') smErrors.push(`[console.error] ${m.text()}`); });
  smp.on('pageerror', e => smErrors.push(`[pageerror] ${e.message}`));
  smp.on('requestfailed', r => smErrors.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
  const smSettle = async (ms = 110) => smp.waitForTimeout(ms);
  const selectSort = async (value) => {
    const loc = smp.locator('#ledger-sort');
    if (await loc.count()) await loc.selectOption(value);
    await smSettle();
  };
  await smp.goto(BASE + '#/benefits', { waitUntil: 'networkidle' });
  await smp.waitForSelector('.ledger-row');
  await smSettle(140);
  const sm0 = await ledgerRowsState(smp);
  const smDefExp = await expectedLedgerIds(smp, { key: 'default', dir: 'asc' });
  check(`${sc.label} 移动端：桌面表头隐藏，#ledger-sort 可见且触控高度 ≥44px，选项完整，无横向溢出`,
    sm0.theadDisplay === 'none' && sm0.sortButtons === 5 && sm0.selectVisible &&
    sm0.selectRect && sm0.selectRect.w > 0 && sm0.selectRect.h >= 44 && sm0.selectRect.left >= 0 && sm0.selectRect.right <= sc.width + 0.5 &&
    sm0.selectLabelFor === 'ledger-sort' && sm0.selectHiddenText === '排序权益明细' && sm0.selectValue === 'default' &&
    JSON.stringify(sm0.selectOptions.map(o => o.value)) === JSON.stringify(sOptionValues) &&
    JSON.stringify(sm0.selectOptions.map(o => o.text)) === JSON.stringify(sOptionLabels) &&
    JSON.stringify(sm0.ids) === JSON.stringify(smDefExp) && sm0.announcer === '筛出 213 项' &&
    sm0.toolsSW <= sm0.toolsCW + 1 && sm0.docSW <= sm0.docCW + 1,
    JSON.stringify({ head: sm0.theadDisplay, rect: sm0.selectRect, options: sm0.selectOptions, tools: [sm0.toolsSW, sm0.toolsCW], sw: sm0.docSW, cw: sm0.docCW }));

  await selectSort('name:desc');
  const smName = await ledgerRowsState(smp);
  const smNameExp = await expectedLedgerIds(smp, { key: 'name', dir: 'desc' });
  check(`${sc.label} 移动端：选择名称 Z→A 后行顺序符合计算，焦点留在 select，无横向溢出`,
    JSON.stringify(smName.ids) === JSON.stringify(smNameExp) && smName.activeId === 'ledger-sort' && smName.activeTag === 'SELECT' &&
    smName.selectValue === 'name:desc' && smName.announcer === '已按名称降序排序，筛出 213 项' && smName.resetCount === 1 &&
    smName.toolsSW <= smName.toolsCW + 1 && smName.docSW <= smName.docCW + 1,
    JSON.stringify({ first: smName.ids.slice(0, 5), active: smName.activeId, announcer: smName.announcer, sw: smName.docSW, cw: smName.docCW }));

  await smp.evaluate(() => { RoamApp.state.home = { lng: 108.94, lat: 34.26 }; RoamApp.refresh(); });
  await smSettle(140);
  await selectSort('distance:asc');
  const smDist = await ledgerRowsState(smp);
  const smDistExp = await expectedLedgerIds(smp, { key: 'distance', dir: 'asc' });
  check(`${sc.label} 移动端：选择距离近→远后行顺序符合 Haversine 计算，焦点留在 select，无横向溢出`,
    JSON.stringify(smDist.ids) === JSON.stringify(smDistExp) && smDist.activeId === 'ledger-sort' && smDist.activeTag === 'SELECT' &&
    smDist.selectValue === 'distance:asc' && smDist.announcer === '已按距离升序排序，筛出 213 项' && smDist.resetCount === 1 &&
    smDist.toolsSW <= smDist.toolsCW + 1 && smDist.docSW <= smDist.docCW + 1,
    JSON.stringify({ first: smDist.ids.slice(0, 5), active: smDist.activeId, announcer: smDist.announcer, sw: smDist.docSW, cw: smDist.docCW }));

  await smp.evaluate(() => { RoamApp.state.visits.push({ id: 'sort-mobile-visit-1', attractionId: 2, date: '2026-12-18', note: '' }); RoamApp.refresh(); });
  await smSettle(140);
  await selectSort('progress:desc');
  const smProg = await ledgerRowsState(smp);
  const smProgExp = await expectedLedgerIds(smp, { key: 'progress', dir: 'desc' });
  const smProgRefsAfter = (() => { const firstRef = smProg.kinds.findIndex(k => k !== 'card'); return firstRef !== -1 && smProg.kinds.slice(firstRef).every(k => k !== 'card'); })();
  check(`${sc.label} 移动端：选择剩余次数多→少后行顺序符合 state.visits 计算、参考地点靠后，焦点留在 select，无横向溢出`,
    JSON.stringify(smProg.ids) === JSON.stringify(smProgExp) && smProgRefsAfter && smProg.activeId === 'ledger-sort' && smProg.activeTag === 'SELECT' &&
    smProg.selectValue === 'progress:desc' && smProg.announcer === '已按剩余次数降序排序，筛出 213 项' && smProg.resetCount === 1 &&
    smProg.toolsSW <= smProg.toolsCW + 1 && smProg.docSW <= smProg.docCW + 1,
    JSON.stringify({ first: smProg.ids.slice(0, 5), tail: smProg.kinds.slice(-5), active: smProg.activeId, announcer: smProg.announcer, sw: smProg.docSW, cw: smProg.docCW }));

  const smResetBtn = smp.locator('.filter-bar-actions [data-action="reset-ledger-sort"]');
  if (await smResetBtn.count()) await smResetBtn.click();
  await smSettle();
  const smReset = await ledgerRowsState(smp);
  const smResetExp = await expectedLedgerIds(smp, { key: 'default', dir: 'asc' });
  check(`${sc.label} 移动端：默认排序按钮还原默认顺序（设家后按距离），焦点移到可见的 #ledger-sort`,
    JSON.stringify(smReset.ids) === JSON.stringify(smResetExp) && smReset.head.slice(0, 5).every(h => h.ariaSort === 'none') &&
    smReset.resetCount === 0 && smReset.selectValue === 'default' && smReset.announcer === '筛出 213 项' &&
    smReset.activeId === 'ledger-sort' && smReset.activeTag === 'SELECT' && smReset.docSW <= smReset.docCW + 1,
    JSON.stringify({ first: smReset.ids.slice(0, 5), active: smReset.activeId, announcer: smReset.announcer }));

  await smp.locator('[data-action="benefit-month-toggle"]').click();
  await smSettle(140);
  const smMonth = await ledgerRowsState(smp);
  check(`${sc.label} 移动端：与「只看本月」chips 同屏时不溢出，排序下拉仍可见`,
    smMonth.selectVisible && smMonth.selectRect && smMonth.selectRect.right <= sc.width + 0.5 &&
    smMonth.toolsSW <= smMonth.toolsCW + 1 && smMonth.chipsInView && smMonth.chipsSW <= smMonth.chipsCW + 1 &&
    smMonth.docSW <= smMonth.docCW + 1 && smMonth.count > 0 && smMonth.count < 213,
    JSON.stringify({ select: smMonth.selectRect, tools: [smMonth.toolsSW, smMonth.toolsCW], chips: [smMonth.chipsSW, smMonth.chipsCW], inView: smMonth.chipsInView, sw: smMonth.docSW, cw: smMonth.docCW }));
  check(`${sc.label} 排序移动端流程无 console.error / pageerror / requestfailed`, smErrors.length === 0, smErrors.join(' || '));
  await smctx.close();
}

// ———————————————————————— 第十一轮：全站审计修复与新功能 ————————————————————————
const r11ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
await r11ctx.addInitScript(freezeNowScript);
await r11ctx.addInitScript(() => {
  window.__shareCalls = [];
  try {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: function (data) { window.__shareCalls.push(data); return Promise.resolve(); }
    });
  } catch (e) { /* ignore */ }
});
const r11p = await r11ctx.newPage();
const r11Errors = [];
r11p.on('console', m => { if (m.type() === 'error') r11Errors.push(`[console.error] ${m.text()}`); });
r11p.on('pageerror', e => r11Errors.push(`[pageerror] ${e.message}`));
r11p.on('requestfailed', r => r11Errors.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
const r11Settle = async (ms = 100) => r11p.waitForTimeout(ms);
await r11p.goto(BASE, { waitUntil: 'networkidle' });
await r11p.waitForSelector('.home-page');

// 1. #/nearby 直接路由覆盖
await r11p.evaluate(() => { location.hash = '#/nearby'; });
await r11p.waitForSelector('.page--nearby');
const r11Nearby = await r11p.evaluate(() => ({ hash: location.hash, title: document.querySelector('.page-title')?.textContent.trim() || '', kicker: document.querySelector('.page-kicker')?.textContent.trim() || '', panel: !!document.querySelector('.nearby-panel'), label: document.querySelector('#mobile-page-label')?.textContent.trim() || '' }));
check('#/nearby 直接路由渲染附近好去处页', r11Nearby.hash === '#/nearby' && r11Nearby.title.includes('附近好去处') && r11Nearby.kicker === '第 05 册 · 附近' && r11Nearby.panel && r11Nearby.label === '附近', JSON.stringify(r11Nearby));

// 2. 全站搜索（桌面入口 + Ctrl+K + 地点结果）
await r11p.locator('.spine-search').click();
await r11p.waitForSelector('#sheet[open] #global-search-input');
const r11SearchOpen = await r11p.evaluate(() => ({ focused: document.activeElement && document.activeElement.id === 'global-search-input', title: document.querySelector('#sheet-title')?.textContent.trim() || '', sugg: document.querySelectorAll('.global-search-sugg-btn').length }));
await r11p.fill('#global-search-input', '西安城墙'); await r11Settle(140);
const r11SearchHit = await r11p.evaluate(() => ({ items: document.querySelectorAll('#global-search-results .quick-log-item').length, first: (document.querySelector('#global-search-results .quick-log-item')?.innerText || '').replace(/\s+/g, ' ').trim() }));
await r11p.locator('#global-search-results .quick-log-item').first().click();
await r11p.waitForFunction(() => document.querySelector('#sheet-title')?.textContent.trim() === '西安城墙');
const r11SearchOpenDetail = await r11p.evaluate(() => ({ title: document.querySelector('#sheet-title')?.textContent.trim() || '', detail: !!document.querySelector('.detail-intro') }));
await r11p.keyboard.press('Escape');
await r11p.waitForSelector('#sheet', { state: 'hidden' });
await r11p.keyboard.press('Control+k'); await r11Settle(150);
const r11SearchShortcut = await r11p.evaluate(() => ({ open: !!document.querySelector('#sheet[open] #global-search-input'), focused: document.activeElement && document.activeElement.id === 'global-search-input' }));
await r11p.keyboard.press('Escape');
await r11p.waitForSelector('#sheet', { state: 'hidden' });
check('全站搜索：桌面书脊入口打开、建议词可见、输入关键词命中并打开详情', r11SearchOpen.focused && r11SearchOpen.title === '搜索地点与行程' && r11SearchOpen.sugg >= 3 && r11SearchHit.items >= 1 && r11SearchHit.first.includes('西安城墙') && r11SearchOpenDetail.title === '西安城墙' && r11SearchOpenDetail.detail, JSON.stringify({ open: r11SearchOpen, hit: r11SearchHit, detail: r11SearchOpenDetail }));
check('全站搜索：Ctrl+K 快捷键重新打开并聚焦搜索框', r11SearchShortcut.open && r11SearchShortcut.focused, JSON.stringify(r11SearchShortcut));

// 3. 收藏「想去」：详情切换 / 本地存储 / 权益页筛选 / 行囊清单
await r11p.evaluate(() => RoamApp.openAttraction(5));
await r11p.waitForSelector('#sheet[open] .detail-fav-btn');
const r11FavBefore = await r11p.evaluate(() => { const b = document.querySelector('.detail-fav-btn'); return { text: b.innerText.trim(), pressed: b.getAttribute('aria-pressed'), stored: localStorage.getItem('guanzhong-roam-favorites-v1') }; });
await r11p.locator('.detail-fav-btn').click(); await r11Settle(120);
const r11FavAfter = await r11p.evaluate(() => { const b = document.querySelector('.detail-fav-btn'); return { text: b.innerText.trim(), pressed: b.getAttribute('aria-pressed'), stored: JSON.parse(localStorage.getItem('guanzhong-roam-favorites-v1') || '[]'), focused: document.activeElement === b }; });
check('收藏想去：详情按钮切换为已想去，写入独立存储键并保持焦点', r11FavBefore.text === '想去' && r11FavBefore.pressed === 'false' && !r11FavBefore.stored && r11FavAfter.text === '已想去' && r11FavAfter.pressed === 'true' && JSON.stringify(r11FavAfter.stored) === '[5]' && r11FavAfter.focused, JSON.stringify({ before: r11FavBefore, after: r11FavAfter }));

// 4. 分享：Web Share 参数与深链地址
const r11Share = await r11p.evaluate(() => new Promise((resolve) => {
  const btn = document.querySelector('.detail-share-btn');
  if (btn) btn.click();
  setTimeout(() => {
    const calls = window.__shareCalls || [];
    resolve({ btn: !!btn, calls: calls.length, url: calls[0] && calls[0].url, title: calls[0] && calls[0].title });
  }, 80);
}));
check('分享景点：调用 Web Share 且链接包含 #/benefits?open=5 深链', r11Share.btn && r11Share.calls === 1 && String(r11Share.url).includes('#/benefits?open=5') && String(r11Share.title).includes('西安秦岭野生动物园'), JSON.stringify(r11Share));
await r11p.keyboard.press('Escape');
await r11p.waitForSelector('#sheet', { state: 'hidden' });
const r11deep = await r11ctx.newPage();
const r11DeepErrors = [];
r11deep.on('pageerror', e => r11DeepErrors.push(e.message));
await r11deep.goto(BASE + '#/benefits?open=5', { waitUntil: 'networkidle' });
await r11deep.waitForSelector('#sheet[open] .detail-intro');
const r11Deep = await r11deep.evaluate(() => ({ hash: location.hash, route: RoamApp.route, title: document.querySelector('#sheet-title')?.textContent.trim() || '' }));
check('深链 #/benefits?open=5 直接打开景点详情并保留查询参数', r11Deep.hash === '#/benefits?open=5' && r11Deep.route === 'benefits' && r11Deep.title === '西安秦岭野生动物园' && r11DeepErrors.length === 0, JSON.stringify(r11Deep));
await r11deep.close();

await r11p.evaluate(() => RoamApp.setRoute('benefits'));
await r11p.waitForSelector('.ledger-row');
const r11WantedChip = await r11p.evaluate(() => { const chip = document.querySelector('.quick-chip[data-quick="wanted"]'); return { exists: !!chip, text: chip ? chip.textContent.trim() : '', pressed: chip ? chip.getAttribute('aria-pressed') : '' }; });
await r11p.locator('.quick-chip[data-quick="wanted"]').click();
await r11p.waitForFunction(() => document.querySelectorAll('.ledger-row').length === 1);
const r11WantedFilter = await r11p.evaluate(() => ({ rows: [...document.querySelectorAll('.ledger-row')].map(r => r.getAttribute('data-id')), pressed: document.querySelector('.quick-chip[data-quick="wanted"]')?.getAttribute('aria-pressed'), count: document.querySelector('#benefit-results .filter-bar')?.getAttribute('data-result-count') }));
await r11p.locator('.quick-chip[data-quick="wanted"]').click();
await r11p.waitForFunction(() => document.querySelectorAll('.ledger-row').length === 213);
const r11WantedOff = await r11p.evaluate(() => ({ rows: document.querySelectorAll('.ledger-row').length, pressed: document.querySelector('.quick-chip[data-quick="wanted"]')?.getAttribute('aria-pressed') }));
check('权益页快捷筛选「我的想去」只显示收藏地点，再次点击恢复 213 项', r11WantedChip.exists && r11WantedChip.text === '我的想去' && r11WantedChip.pressed === 'false' && JSON.stringify(r11WantedFilter.rows) === '["5"]' && r11WantedFilter.pressed === 'true' && r11WantedFilter.count === '1' && r11WantedOff.rows === 213 && r11WantedOff.pressed === 'false', JSON.stringify({ chip: r11WantedChip, filter: r11WantedFilter, off: r11WantedOff }));
await r11p.evaluate(() => RoamApp.setRoute('me'));
await r11p.waitForSelector('#wanted-title');
const r11WantedPanel = await r11p.evaluate(() => ({ count: document.querySelector('#wanted-count')?.textContent.trim() || '', items: document.querySelectorAll('.wanted-item').length, name: (document.querySelector('.wanted-item-name')?.textContent || '').trim() }));
check('我的行囊显示想去清单与收藏地点', r11WantedPanel.items === 1 && r11WantedPanel.name === '秦岭野生动物园' && r11WantedPanel.count === '共 1 处', JSON.stringify(r11WantedPanel));

// 5. 种子数据：足迹可视化 + 行程搜索
await r11p.evaluate(() => {
  localStorage.setItem('guanzhong-roam-v1', JSON.stringify({
    catalogVersion: '2027.3', referenceVersion: '2027.4',
    activationDate: null, nickname: '', cardPrice: 200,
    visits: [
      { id: 'r11-v1', attractionId: 5, date: '2026-11-20', note: '' },
      { id: 'r11-v2', attractionId: 1, date: '2026-12-01', note: '' },
      { id: 'r11-v3', attractionId: 3, date: '2026-12-02', note: '' }
    ],
    plans: [{ id: 'r11-p1', title: '冬日内测行程', date: '2026-12-26', note: '', stops: [5, 3], createdAt: '' }],
    home: null, myLocation: null
  }));
});
await r11p.reload({ waitUntil: 'networkidle' });
await r11p.waitForSelector('#viz-title');
const r11Viz = await r11p.evaluate(() => ({
  vizTitle: document.querySelector('#viz-title')?.textContent.trim() || '',
  months: [...document.querySelectorAll('#viz-months .viz-bar-row .viz-bar-label')].map(el => el.textContent.trim()),
  cities: [...document.querySelectorAll('#viz-cities .viz-bar-row .viz-bar-label')].map(el => el.textContent.trim()),
  cityCounts: [...document.querySelectorAll('#viz-cities .viz-bar-row strong')].map(el => el.textContent.trim()),
  cityPct: [...document.querySelectorAll('#viz-cities .viz-bar-row .viz-bar-track i')].map(el => el.style.width)
}));
check('我的行囊足迹可视化：最近 2 个月柱状图与 2 城足迹分布', r11Viz.vizTitle === '足迹一览' && JSON.stringify(r11Viz.months) === JSON.stringify(['2026-11', '2026-12']) && JSON.stringify(r11Viz.cities.slice().sort()) === JSON.stringify(['十堰', '西安']) && r11Viz.cityCounts.length === 2 && r11Viz.cityPct.length === 2, JSON.stringify(r11Viz));
await r11p.locator('.spine-search').click();
await r11p.waitForSelector('#sheet[open] #global-search-input');
await r11p.fill('#global-search-input', '冬日内测'); await r11Settle(140);
const r11PlanHit = await r11p.evaluate(() => ({ plans: document.querySelectorAll('#global-search-results .global-search-plan').length, text: (document.querySelector('#global-search-results .global-search-plan')?.innerText || '').replace(/\s+/g, ' ').trim() }));
await r11p.locator('#global-search-results .global-search-plan').first().click();
await r11p.waitForFunction(() => location.hash === '#/trips');
await r11Settle(140);
const r11PlanNav = await r11p.evaluate(() => ({ hash: location.hash, highlight: document.querySelectorAll('.plan-card.is-highlight').length, title: document.querySelector('.plan-card.is-highlight .plan-title')?.textContent.trim() || '' }));
check('全站搜索命中行程并跳转到行程页高亮', r11PlanHit.plans === 1 && r11PlanHit.text.includes('冬日内测行程') && r11PlanNav.hash === '#/trips' && r11PlanNav.highlight === 1 && r11PlanNav.title === '冬日内测行程', JSON.stringify({ hit: r11PlanHit, nav: r11PlanNav }));

// 6. 打印行程
const r11PrintBtn = await r11p.evaluate(() => {
  const b = document.querySelector('[data-action="print-page"]');
  window.__printCalls = 0;
  const orig = window.print;
  window.print = function () { window.__printCalls += 1; };
  if (b) b.click();
  window.print = orig;
  return { exists: !!b, text: b ? b.innerText.trim() : '', h: b ? Math.round(b.getBoundingClientRect().height) : 0, calls: window.__printCalls };
});
await r11p.emulateMedia({ media: 'print' });
const r11Print = await r11p.evaluate(() => ({ spine: getComputedStyle(document.querySelector('.spine')).display, aside: getComputedStyle(document.querySelector('.page-head-aside')).display, routes: getComputedStyle(document.querySelector('.routes-section')).display, card: document.querySelector('.plan-card') ? getComputedStyle(document.querySelector('.plan-card')).display : 'none' }));
await r11p.emulateMedia({ media: 'screen' });
await r11Settle(80);
const r11PrintBack = await r11p.evaluate(() => ({ spine: getComputedStyle(document.querySelector('.spine')).display, aside: getComputedStyle(document.querySelector('.page-head-aside')).display }));
check('打印行程：按钮存在且调用 window.print；打印媒体下隐藏导航与路线、保留行程卡片', r11PrintBtn.exists && r11PrintBtn.text.includes('打印行程') && r11PrintBtn.h >= 44 && r11PrintBtn.calls === 1 && r11Print.spine === 'none' && r11Print.aside === 'none' && r11Print.routes === 'none' && r11Print.card !== 'none' && r11PrintBack.spine !== 'none' && r11PrintBack.aside !== 'none', JSON.stringify({ btn: r11PrintBtn, print: r11Print, back: r11PrintBack }));

// 7. 全局错误兜底
const r11Err = await r11p.evaluate(() => {
  RoamApp.reportError('测试错误 <b>x</b>');
  const el = document.getElementById('global-error');
  const first = { exists: !!el, hidden: el ? el.hidden : true, role: el ? el.getAttribute('role') : '', text: el ? el.textContent : '', bTags: el ? el.querySelectorAll('b').length : 0 };
  const btn = el ? el.querySelector('[data-action="dismiss-global-error"]') : null;
  if (btn) btn.click();
  const after = { hidden: el ? el.hidden : true };
  window.dispatchEvent(new ErrorEvent('error', { message: '监听错误' }));
  const second = { hidden: el ? el.hidden : true, text: el ? el.textContent : '' };
  if (btn) btn.click();
  return { first, after, second };
});
check('全局错误兜底：错误条以文本显示消息、可关闭；window error 事件同样触发', r11Err.first.exists && !r11Err.first.hidden && r11Err.first.role === 'alert' && r11Err.first.text.includes('测试错误 <b>x</b>') && r11Err.first.bTags === 0 && r11Err.after.hidden && !r11Err.second.hidden && r11Err.second.text.includes('监听错误'), JSON.stringify(r11Err));

// 8. PWA 安装引导
const r11Install = await r11p.evaluate(() => new Promise((resolve) => {
  let prompted = 0;
  const ev = new Event('beforeinstallprompt');
  ev.prompt = function () { prompted += 1; };
  ev.userChoice = Promise.resolve({ outcome: 'accepted' });
  window.dispatchEvent(ev);
  const banner = document.getElementById('install-banner');
  const shown = banner && !banner.hidden;
  const installBtn = banner ? banner.querySelector('[data-action="install-app"]') : null;
  if (installBtn) installBtn.click();
  setTimeout(() => {
    const hiddenAfterInstall = banner ? banner.hidden : true;
    const ev2 = new Event('beforeinstallprompt');
    ev2.prompt = function () {};
    ev2.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(ev2);
    const shown2 = banner && !banner.hidden;
    const dismissBtn = banner ? banner.querySelector('[data-action="dismiss-install"]') : null;
    if (dismissBtn) dismissBtn.click();
    resolve({ shown: !!shown, prompted, hiddenAfterInstall, shown2: !!shown2, dismissed: banner ? banner.hidden : true, flag: localStorage.getItem('guanzhong-roam-install-dismissed-v1') });
  }, 40);
}));
check('PWA 安装引导：beforeinstallprompt 显示安装条，点击安装调用 prompt 并收起；关闭后记住不再显示', r11Install.shown && r11Install.prompted === 1 && r11Install.hiddenAfterInstall && r11Install.shown2 && r11Install.dismissed && r11Install.flag === '1', JSON.stringify(r11Install));

// 9. 暗色模式
await r11p.emulateMedia({ colorScheme: 'dark' });
await r11Settle(360);
const r11Dark = await r11p.evaluate(() => {
  const cs = getComputedStyle(document.documentElement);
  return { paper: cs.getPropertyValue('--paper').trim(), ink: cs.getPropertyValue('--ink').trim(), bodyBg: getComputedStyle(document.body).backgroundColor, ghostColor: getComputedStyle(document.querySelector('.btn--ghost')).color };
});
await r11p.emulateMedia({ colorScheme: 'light' });
await r11Settle(360);
const r11Light = await r11p.evaluate(() => ({ paper: getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() }));
check('暗色模式：prefers-color-scheme: dark 下切换纸色 / 墨色变量与按钮文字对比', r11Dark.paper === '#121B18' && r11Dark.ink === '#ECE6D8' && r11Dark.bodyBg === 'rgb(18, 27, 24)' && r11Dark.ghostColor === 'rgb(236, 230, 216)' && r11Light.paper === '#F4ECDC', JSON.stringify({ dark: r11Dark, light: r11Light }));
check('第十一轮流程无 console.error / pageerror / requestfailed', r11Errors.length === 0, r11Errors.join(' || '));
await r11ctx.close();

// ———————————————————————— file:// 直接打开 ————————————————————————
const fctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const fp = await fctx.newPage();
const fErrors = [];
const fFontReqs = [];
fp.on('console', m => { if (m.type() === 'error') fErrors.push(`[console.error] ${m.text()}`); });
fp.on('pageerror', e => fErrors.push(`[pageerror] ${e.message}`));
fp.on('request', r => { if (r.url().includes('.woff2')) fFontReqs.push(r.url()); });
fp.on('requestfailed', r => fErrors.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
const fileUrl = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/');
await fp.goto(fileUrl, { waitUntil: 'load' });
await fp.waitForSelector('.home-page');
await fp.waitForTimeout(800);
const fileInfo = await fp.evaluate(async () => {
  await document.fonts.ready;
  return { h1: document.querySelector('.hero-title')?.textContent, hash: location.hash, api: !!window.RoamApp, isFile: document.documentElement.classList.contains('is-file'), fontDisplay: getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim(), fonts: [...document.fonts].map(f => f.family + ':' + f.status), sw: !!navigator.serviceWorker?.controller, spineNavs: [...document.querySelectorAll('.spine-nav .nav-item')].map(el => el.getAttribute('data-nav')), hasMapConfig: !!(window.ROAM_MAP_CONFIG && typeof window.ROAM_MAP_CONFIG === 'object'), coordCount: window.ROAM_COORDS ? Object.keys(window.ROAM_COORDS).length : 0 };
});
check('file:// 直接双击可用且不注册 Service Worker', fileInfo.h1 === '关中漫游册' && fileInfo.api === true && fileInfo.hash === '#/home' && fileInfo.sw === false, 'h1=' + fileInfo.h1 + ' api=' + fileInfo.api + ' sw=' + fileInfo.sw);
check('file:// 下显示 6 项导航并加载本地坐标与地图配置脚本', JSON.stringify(fileInfo.spineNavs) === JSON.stringify(['home', 'nearby', 'map', 'benefits', 'trips', 'me']) && fileInfo.coordCount === 213 && fileInfo.hasMapConfig === true, JSON.stringify({ nav: fileInfo.spineNavs, coords: fileInfo.coordCount, cfg: fileInfo.hasMapConfig }));
check('file:// 启用系统楷体/宋体回退且不请求本地 woff2', fileInfo.isFile === true && fileInfo.fontDisplay.startsWith("'KaiTi'") && fFontReqs.length === 0, 'fontDisplay=' + fileInfo.fontDisplay + ' fontReqs=' + fFontReqs.length);
check('file:// 无 console.error / pageerror / 请求失败', fErrors.length === 0, fErrors.join(' || '));
// file:// 下快速验证脚本与存储仍可用
await fp.locator('.spine-nav [data-nav="benefits"]').click();
await fp.waitForSelector('.ledger-row');
await fp.evaluate(() => RoamApp.openAttraction(5));
await fp.waitForSelector('#log-visit-form');
await fp.locator('#log-visit-form button[type="submit"]').click();
await fp.waitForFunction(() => document.querySelector('#usage-heading')?.textContent === '已用完');
await fp.keyboard.press('Escape');
await fp.waitForSelector('#sheet', { state: 'hidden' });
await fp.reload({ waitUntil: 'load' });
await fp.waitForSelector('.ledger-row');
check('file:// 下入园记录刷新后保留', (await fp.evaluate(() => RoamApp.state.visits.length)) === 1);
await screenshotRetry(fp, { path: path.join(SHOTS, 'file-home.png') });
await fctx.close();

await browser.close();

console.log('\n================ 汇总 ================');
console.log(`共 ${results.length} 项检查，通过 ${results.length - failed} 项，失败 ${failed} 项`);
if (failed) {
  console.log('\n失败项：');
  results.filter(r => r.startsWith('FAIL')).forEach(r => console.log('  ' + r));
}
fs.writeFileSync(path.join(TMP, 'last-run.txt'), results.join('\n') + `\n\nTOTAL ${results.length} FAILED ${failed}\n`, 'utf8');
process.exit(failed ? 1 : 0);
