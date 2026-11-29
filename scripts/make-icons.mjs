// Draws the app icons (the card with a dit and a dah) as PNGs, with no
// dependencies: a tiny shape rasteriser plus Node's own zlib.
//
//   node scripts/make-icons.mjs
//
// Output goes to public/. Re-run after changing the design below.

import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const INK = [0x1e, 0x1b, 0x2e];
const BG = [0xff, 0xf6, 0xe5];
const WHITE = [0xff, 0xff, 0xff];
const YELLOW = [0xff, 0xc6, 0x33];
const CORAL = [0xff, 0x6f, 0x59];

// Signed distance functions, in a 64-unit design space.
const circle = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r;
function rrect(x, y, w, h, r) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return (px, py) => {
    const qx = Math.abs(px - cx) - w / 2 + r;
    const qy = Math.abs(py - cy) - h / 2 + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
}

// Painted in order. A stroke is centred on the shape's edge.
const DESIGN = [
  { sdf: rrect(6, 7, 54, 54, 15), fill: INK },
  { sdf: rrect(2, 2, 54, 54, 15), fill: WHITE, stroke: 4 },
  { sdf: circle(17, 29, 8), fill: YELLOW, stroke: 4 },
  { sdf: rrect(30, 21, 21, 16, 8), fill: CORAL, stroke: 4 },
];

/** Colour of one point of the design, or null where it is transparent. */
function sample(x, y) {
  let colour = null;
  for (const shape of DESIGN) {
    const d = shape.sdf(x, y);
    const half = (shape.stroke ?? 0) / 2;
    if (shape.stroke && Math.abs(d) <= half) colour = INK;
    else if (d <= 0) colour = shape.fill;
  }
  return colour;
}

/**
 * Render at `size` px. The 58-unit design (2..60) is scaled to `scale` of the
 * canvas and centred; `background` fills the rest (or leaves it transparent).
 */
function render(size, scale, background) {
  const SS = 4; // 4x4 supersampling for smooth edges
  const px = new Uint8Array(size * size * 4);
  const unit = (size * scale) / 58;
  const offset = (size - size * scale) / 2;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (i + (sx + 0.5) / SS - offset) / unit + 2;
          const y = (j + (sy + 0.5) / SS - offset) / unit + 2;
          const c = sample(x, y) ?? background;
          if (!c) continue;
          r += c[0]; g += c[1]; b += c[2]; a += 1;
        }
      }
      const k = (j * size + i) * 4;
      if (a > 0) {
        px[k] = Math.round(r / a);
        px[k + 1] = Math.round(g / a);
        px[k + 2] = Math.round(b / a);
      }
      px[k + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  return png(size, px);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // no filter
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../public/', import.meta.url);
const icons = [
  // Regular icons: the card alone on a transparent canvas.
  ['icon-192.png', 192, 0.94, null],
  ['icon-512.png', 512, 0.94, null],
  // Maskable: launchers crop to any shape inside the central 80%, so the card stays well inside.
  ['icon-maskable-512.png', 512, 0.66, BG],
  // iOS paints transparency black, so the home-screen icon gets a solid background.
  ['apple-touch-icon.png', 180, 0.8, BG],
];
for (const [name, size, scale, background] of icons) {
  writeFileSync(new URL(name, out), render(size, scale, background));
  console.log(`wrote public/${name}`);
}
