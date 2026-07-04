// Generates the extension icons: a white droplet on a blue rounded square.
// Pure Node (zlib) — no image dependencies.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icon');
mkdirSync(outDir, { recursive: true });

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, crcBuf]);
}

function encodePng(size, pixels /* RGBA Uint8Array */) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    pixels
      .subarray(y * size * 4, (y + 1) * size * 4)
      .forEach((v, i) => (raw[y * (size * 4 + 1) + 1 + i] = v));
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const BG = [0, 96, 223]; // Firefox blue
const FG = [255, 255, 255];

// Supersampled coverage test for smooth edges.
function coverage(px, py, size, shape) {
  const S = 4;
  let hits = 0;
  for (let sy = 0; sy < S; sy++)
    for (let sx = 0; sx < S; sx++)
      if (shape((px + (sx + 0.5) / S) / size, (py + (sy + 0.5) / S) / size)) hits++;
  return hits / (S * S);
}

// Unit-square shapes (coordinates 0..1).
function roundedSquare(x, y) {
  const r = 0.22;
  const dx = Math.max(Math.abs(x - 0.5) - (0.5 - r), 0);
  const dy = Math.max(Math.abs(y - 0.5) - (0.5 - r), 0);
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 && dx * dx + dy * dy <= r * r;
}

function droplet(x, y) {
  // Circle bottom + curved taper to a point at the top.
  const cx = 0.5,
    cy = 0.62,
    r = 0.21;
  if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) return true;
  // Taper: width shrinks quadratically from circle top (y=cy) to tip (y=0.2).
  const tipY = 0.2;
  if (y >= tipY && y <= cy) {
    const t = (y - tipY) / (cy - tipY); // 0 at tip, 1 at circle center height
    const halfW = r * t * t;
    return Math.abs(x - cx) <= halfW;
  }
  return false;
}

for (const size of [16, 32, 48, 96, 128]) {
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const bgA = coverage(x, y, size, roundedSquare);
      const fgA = coverage(x, y, size, droplet);
      // Composite: droplet over background over transparent.
      const a = bgA;
      for (let c = 0; c < 3; c++) px[i + c] = Math.round(FG[c] * fgA + BG[c] * (1 - fgA));
      px[i + 3] = Math.round(a * 255);
    }
  }
  writeFileSync(join(outDir, `${size}.png`), encodePng(size, px));
  console.log(`wrote public/icon/${size}.png`);
}
