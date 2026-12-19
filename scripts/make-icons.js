'use strict';
/* 生成 PWA 图标：松墨底、鎏金日轮、层叠山峦与朱砂印 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

function inTriangle(px, py, a, b, c) {
  const d1 = (px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (py - b[1]);
  const d2 = (px - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (py - c[1]);
  const d3 = (px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1]);
  const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}
function inCircle(px, py, cx, cy, r) { return Math.hypot(px - cx, py - cy) <= r; }
function inRect(px, py, x, y, w, h, r) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return Math.hypot(px - cx, py - cy) <= r;
}

function makeIcon(size, outPath) {
  const W = 512, H = 512;
  const bg = [16, 46, 41], sun = [216, 163, 62], far = [46, 107, 93], mid = [30, 78, 68], paper = [244, 236, 220], seal = [184, 67, 46], goldLine = [216, 163, 62];
  const big = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let col = bg;
      if (inCircle(x, y, 360, 140, 64)) col = sun;
      if (inTriangle(x, y, [20, 400], [190, 200], [360, 420])) col = far;
      if (inTriangle(x, y, [170, 430], [345, 235], [512, 430])) col = mid;
      if (inTriangle(x, y, [80, 430], [250, 290], [430, 430])) col = far;
      // 纸色山脊线
      if (Math.abs(y - (400 - Math.max(0, 90 - Math.abs(x - 190)) * 2.0)) < 2.2 && x > 100 && x < 280) col = paper;
      // 朱砂印
      if (inRect(x, y, 70, 74, 112, 112, 14)) {
        col = seal;
        if (inRect(x, y, 84, 88, 84, 84, 8)) col = seal;
        else if (inRect(x + 1, y, 84, 88, 84, 84, 8)) col = bg;
      }
      // 印内“山”形三笔
      if (x > 100 && x < 152 && y > 136 && y < 150) col = paper;
      if (x > 122 && x < 136 && y > 104 && y < 158) col = paper;
      if (x > 100 && x < 113 && y > 116 && y < 158) col = paper;
      if (x > 142 && x < 155 && y > 112 && y < 158) col = paper;
      // 底部金线
      if (y > 448 && y < 456 && x > 64 && x < 448) col = goldLine;
      const i = (y * W + x) * 4;
      big[i] = col[0]; big[i + 1] = col[1]; big[i + 2] = col[2]; big[i + 3] = 255;
    }
  }
  if (size === W) { fs.writeFileSync(outPath, encodePNG(W, H, big)); return; }
  const out = Buffer.alloc(size * size * 4);
  const ratio = W / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sx = Math.min(W - 1, Math.floor(x * ratio)), sy = Math.min(H - 1, Math.floor(y * ratio));
    const si = (sy * W + sx) * 4, di = (y * size + x) * 4;
    out[di] = big[si]; out[di + 1] = big[si + 1]; out[di + 2] = big[si + 2]; out[di + 3] = 255;
  }
  fs.writeFileSync(outPath, encodePNG(size, size, out));
}

const dir = path.join(__dirname, '..', 'assets', 'icons');
fs.mkdirSync(dir, { recursive: true });
makeIcon(512, path.join(dir, 'icon-512.png'));
makeIcon(192, path.join(dir, 'icon-192.png'));
console.log('icons generated');
