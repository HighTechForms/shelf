// Generates Shelf's app icons as PNGs with no dependencies (Node's zlib only).
// Run with `npm run icons`; the output in public/icons/ is committed.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const BG = [0x2f, 0x48, 0x58];
const CREAM = [0xf6, 0xf1, 0xe7];
const SPINES = [
  [0xe0, 0x9f, 0x3e],
  [0xf6, 0xf1, 0xe7],
  [0x9e, 0x2a, 0x2b],
];

// Shapes in a 0..1 unit square: three book spines standing on a shelf.
const books = [
  { x0: 0.27, x1: 0.37, y0: 0.3, y1: 0.68, c: SPINES[0] },
  { x0: 0.39, x1: 0.51, y0: 0.24, y1: 0.68, c: SPINES[1] },
  { x0: 0.53, x1: 0.62, y0: 0.34, y1: 0.68, c: SPINES[2] },
];
const shelf = { x0: 0.22, x1: 0.78, y0: 0.68, y1: 0.73, c: CREAM };
// The leaning fourth book, as a rotated rectangle.
const lean = { cx: 0.7, cy: 0.515, w: 0.09, h: 0.36, angle: (-18 * Math.PI) / 180, c: SPINES[0] };

function colourAt(u, v, { rounded, scale }) {
  // Map into the inner area (maskable icons keep content in the central 80%).
  const cu = 0.5 + (u - 0.5) / scale;
  const cv = 0.5 + (v - 0.5) / scale;
  if (rounded) {
    const r = 0.22;
    const dx = Math.max(r - u, 0, u - (1 - r));
    const dy = Math.max(r - v, 0, v - (1 - r));
    if (dx * dx + dy * dy > r * r) return null;
  }
  for (const b of [...books, shelf]) {
    if (cu >= b.x0 && cu <= b.x1 && cv >= b.y0 && cv <= b.y1) return b.c;
  }
  const s = Math.sin(-lean.angle);
  const c = Math.cos(-lean.angle);
  const lx = (cu - lean.cx) * c - (cv - lean.cy) * s;
  const ly = (cu - lean.cx) * s + (cv - lean.cy) * c;
  if (Math.abs(lx) <= lean.w / 2 && Math.abs(ly) <= lean.h / 2 && cv <= shelf.y0) return lean.c;
  return BG;
}

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, opts) {
  const SS = 4; // supersampling for smooth edges
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const col = colourAt((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size, opts);
          if (col) { r += col[0]; g += col[1]; b += col[2]; a += 255; }
        }
      }
      const n = SS * SS;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const cov = a / 255 || 1;
      raw[o] = Math.round(r / cov);
      raw[o + 1] = Math.round(g / cov);
      raw[o + 2] = Math.round(b / cov);
      raw[o + 3] = Math.round(a / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = (c) => '#' + c.map((n) => n.toString(16).padStart(2, '0')).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<rect width="100" height="100" rx="22" fill="${hex(BG)}"/>
${books.map((b) => `<rect x="${b.x0 * 100}" y="${b.y0 * 100}" width="${(b.x1 - b.x0) * 100}" height="${(b.y1 - b.y0) * 100}" fill="${hex(b.c)}"/>`).join('\n')}
<rect x="${(lean.cx - lean.w / 2) * 100}" y="${(lean.cy - lean.h / 2) * 100}" width="${lean.w * 100}" height="${lean.h * 100}" fill="${hex(lean.c)}" transform="rotate(-18 ${lean.cx * 100} ${lean.cy * 100})"/>
<rect x="${shelf.x0 * 100}" y="${shelf.y0 * 100}" width="${(shelf.x1 - shelf.x0) * 100}" height="${(shelf.y1 - shelf.y0) * 100}" fill="${hex(shelf.c)}"/>
</svg>
`;

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('icon-192.png', out), png(192, { rounded: true, scale: 1 }));
writeFileSync(new URL('icon-512.png', out), png(512, { rounded: true, scale: 1 }));
writeFileSync(new URL('maskable-512.png', out), png(512, { rounded: false, scale: 0.8 }));
writeFileSync(new URL('icon.svg', out), svg);
console.log('Icons written to public/icons/');
