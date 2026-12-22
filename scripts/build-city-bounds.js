/* 生成 assets/city-bounds.js：10 城简化行政边界（DataV.GeoAtlas 公开边界）
 * 仅生成时联网；运行时不请求网络。
 * 用法：node scripts/build-city-bounds.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const CITIES = [
  { city: '西安', adcode: '610100' },
  { city: '铜川', adcode: '610200' },
  { city: '咸阳', adcode: '610400' },
  { city: '渭南', adcode: '610500' },
  { city: '延安', adcode: '610600' },
  { city: '汉中', adcode: '610700' },
  { city: '安康', adcode: '610900' },
  { city: '商洛', adcode: '611000' },
  { city: '运城', adcode: '140800' },
  { city: '十堰', adcode: '420300' }
];
const TOLERANCE = 0.006;

function sqSegDist(p, a, b) {
  let x = a[0];
  let y = a[1];
  const dx = b[0] - x;
  const dy = b[1] - y;
  if (dx || dy) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  const ddx = p[0] - x;
  const ddy = p[1] - y;
  return ddx * ddx + ddy * ddy;
}

function simplify(points, sqTolerance) {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let maxDist = sqTolerance;
    let index = -1;
    for (let i = start + 1; i < end; i += 1) {
      const d = sqSegDist(points[i], points[start], points[end]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

async function main() {
  const cities = {};
  let totalRings = 0;
  let totalPoints = 0;
  for (const { city, adcode } of CITIES) {
    const url = 'https://geo.datav.aliyun.com/areas_v3/bound/' + adcode + '.json';
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${city} ${adcode} 下载失败：HTTP ${res.status}`);
    const json = await res.json();
    const feature = json.features && json.features[0];
    const geometry = feature && feature.geometry;
    if (!geometry || geometry.type !== 'MultiPolygon') throw new Error(`${city} ${adcode} 不是 MultiPolygon`);
    const rings = geometry.coordinates.map((poly) => {
      const outer = poly[0].map((pt) => [pt[0], pt[1]]);
      let pts = simplify(outer, TOLERANCE * TOLERANCE).map((pt) => [
        Number(pt[0].toFixed(4)),
        Number(pt[1].toFixed(4))
      ]);
      if (pts.length < 4) {
        // 很小的飞地/岛礁环在较大容差下会被压成两点，退回原始环（仍按 4 位小数取整）
        pts = outer.map((pt) => [Number(pt[0].toFixed(4)), Number(pt[1].toFixed(4))]);
      }
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (!first || !last || first[0] !== last[0] || first[1] !== last[1]) {
        pts.push([first[0], first[1]]);
      }
      return pts;
    });
    cities[city] = { adcode, rings };
    totalRings += rings.length;
    rings.forEach((r) => { totalPoints += r.length; });
  }
  const lines = [
    '/* 城市行政边界（简化示意，非官方行政区划图）',
    ' * 来源：阿里云 DataV.GeoAtlas 公开边界数据（https://geo.datav.aliyun.com/areas_v3/bound/{adcode}.json）',
    ` * 生成：scripts/build-city-bounds.js；Douglas–Peucker 容差 ${TOLERANCE}°（约 550 m），坐标保留 4 位小数，GCJ-02。`,
    ` * 共 10 城 ${totalRings} 环，仅作地图参考；请以官方行政区划与景区公告为准。`,
    ' */',
    'window.ROAM_CITY_BOUNDS = {',
    "  version: '2027.3',",
    "  source: 'DataV.GeoAtlas',",
    `  tolerance: ${TOLERANCE},`,
    '  cities: {'
  ];
  CITIES.forEach(({ city }, i) => {
    const comma = i === CITIES.length - 1 ? '' : ',';
    const entry = cities[city];
    lines.push(`    ${JSON.stringify(city)}: ${JSON.stringify(entry)}${comma}`);
  });
  lines.push('  }', '};', '');
  const outPath = path.join(__dirname, '..', 'assets', 'city-bounds.js');
  const text = lines.join('\n');
  fs.writeFileSync(outPath, text, 'utf8');
  console.log(`city-bounds.js: ${CITIES.length} 城 / ${totalRings} 环 / ${totalPoints} 点 / ${Buffer.byteLength(text, 'utf8')} 字节`);
}

main().catch((err) => {
  console.error(err && err.message ? err.message : err);
  process.exit(1);
});
