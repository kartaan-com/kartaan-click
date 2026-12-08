// Generates the extension icons from scratch — the Kartaan K (kartaan.com/icon.svg,
// 64 units) with a small truck, Dispatch's own mark (D816, D1669). Written by hand
// (no image library) so the repo stays dependency-free: `node tools/make-icons.js`.

const fs   = require('fs');
const zlib = require('zlib');

const BRAND = [92, 26, 10];      // Kartaan brand  #5C1A0A
const CREAM = [248, 243, 236];   // Kartaan bg     #F8F3EC
const GOLD  = [184, 131, 42];    // Kartaan accent #B8832A

// Is (x, y) inside a rounded rectangle?
const inRounded = (x, y, left, top, w, h, r) =>
  Math.hypot(Math.max(left + r - x, x - (left + w - r), 0), Math.max(top + r - y, y - (top + h - r), 0)) <= r;

// Is (x, y) on a round-ended stroke 7 units wide?
function onStroke(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= 3.5;
}

// The truck in the bottom-right corner; `gap` widens it into the brown edge around it.
const wheel = (x, y, gap) => Math.hypot(x - 42, y - 56) <= 4 + gap || Math.hypot(x - 55, y - 56) <= 4 + gap;
const body = (x, y, gap) => inRounded(x, y, 35 - gap, 39 - gap, 17 + 2 * gap, 16 + 2 * gap, 2) ||
  inRounded(x, y, 51 - gap, 46 - gap, 10 + 2 * gap, 9 + 2 * gap, 3);

// The colour at one point of the 64 x 64 drawing, or null outside the square.
function colourAt(x, y) {
  if (!inRounded(x, y, 0, 0, 64, 64, 14)) return null;
  if (wheel(x, y, 0)) return GOLD;
  if (body(x, y, 0)) return CREAM;
  if (wheel(x, y, 2) || body(x, y, 2)) return BRAND;
  const u = (x - 9) / 0.82 + 16.5, v = (y - 6) / 0.82 + 10.5;   // the K, smaller and up-left, to make room
  if (onStroke(u, v, 27, 31, 44, 50)) return GOLD;
  if (onStroke(u, v, 20, 14, 20, 50) || onStroke(u, v, 43, 15, 25, 32)) return CREAM;
  return BRAND;
}

// Each pixel is the average of 4 x 4 points, so the edges are smooth.
function drawIcon(size) {
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = [0];  // PNG filter byte: 0 = none
    for (let x = 0; x < size; x++) {
      const hits = [];
      for (let i = 0; i < 16; i++) {
        const c = colourAt((x + (i % 4 + 0.5) / 4) * 64 / size, (y + (Math.floor(i / 4) + 0.5) / 4) * 64 / size);
        if (c) hits.push(c);
      }
      const mean = k => hits.length ? Math.round(hits.reduce((sum, c) => sum + c[k], 0) / hits.length) : 0;
      row.push(mean(0), mean(1), mean(2), Math.round(hits.length * 255 / 16));
    }
    rows.push(Buffer.from(row));
  }
  return Buffer.concat(rows);
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc  = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return c ^ -1;
}

function writePng(size, path) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;   // 8 bits per channel
  header[9] = 6;   // RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(drawIcon(size), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path, png);
  console.log(`wrote ${path} (${size}x${size}, ${png.length} bytes)`);
}

for (const size of [16, 48, 128, 300]) writePng(size, `${__dirname}/../icons/icon${size}.png`);
