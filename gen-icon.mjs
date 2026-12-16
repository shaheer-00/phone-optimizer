// Generates build/icon.png (256x256) with zero dependencies: a dark rounded
// square with an accent phone glyph. electron-builder converts PNG -> ICO.
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SIZE = 256;

const BG = [0x14, 0x17, 0x1a, 255]; // window bg
const PANEL = [0x1a, 0x1e, 0x22, 255];
const ACCENT = [0x3d, 0xdc, 0x97, 255]; // #3DDC97
const MUTED = [0x2b, 0x31, 0x38, 255]; // border

const px = new Uint8Array(SIZE * SIZE * 4);
function set(x, y, c) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = c[3];
}
function roundRect(x0, y0, w, h, r, c) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const dx = Math.min(x - x0, x0 + w - 1 - x);
      const dy = Math.min(y - y0, y0 + h - 1 - y);
      if (dx < r && dy < r) {
        const ddx = r - dx, ddy = r - dy;
        if (ddx * ddx + ddy * ddy > r * r) continue;
      }
      set(x, y, c);
    }
  }
}
function fill(c) {
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) set(x, y, c);
}

// background rounded square
fill([0, 0, 0, 0]);
roundRect(8, 8, SIZE - 16, SIZE - 16, 56, BG);

// phone body
const pw = 92, ph = 168, pxx = (SIZE - pw) / 2, pyy = (SIZE - ph) / 2;
roundRect(pxx, pyy, pw, ph, 20, PANEL);
// phone border (1px-ish ring)
roundRect(pxx, pyy, pw, 6, 20, MUTED);
roundRect(pxx, pyy + ph - 6, pw, 6, 20, MUTED);
// screen accent bar
roundRect(pxx + 14, pyy + 34, pw - 28, 8, 4, ACCENT);
roundRect(pxx + 14, pyy + 50, pw - 44, 8, 4, ACCENT);
roundRect(pxx + 14, pyy + 66, pw - 36, 8, 4, MUTED);
roundRect(pxx + 14, pyy + 82, pw - 52, 8, 4, MUTED);
// home indicator
roundRect(pxx + pw / 2 - 14, pyy + ph - 20, 28, 6, 3, ACCENT);

// encode PNG
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0; // filter
  Buffer.from(px.buffer, y * SIZE * 4, SIZE * 4).copy(raw, y * (SIZE * 4 + 1) + 1);
}
const idat = zlib.deflateSync(raw, { level: 9 });
const png = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
fs.mkdirSync(path.join(__dirname, 'build'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'build', 'icon.png'), png);
console.log('wrote build/icon.png', png.length, 'bytes');
