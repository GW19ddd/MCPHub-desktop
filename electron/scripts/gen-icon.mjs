/**
 * gen-icon.mjs
 *
 * Generates electron/assets/icon.png (256x256) with a pure-Node PNG encoder
 * (no third-party runtime dependency): a deep blue vertical gradient
 * background with a white "M" glyph built from rectangles. Then converts the
 * PNG to electron/assets/icon.ico using the png-to-ico devDependency.
 *
 * PNG structure written by hand:
 *   signature + IHDR + IDAT (zlib-deflated scanlines) + IEND
 * with a manual CRC32 implementation. Each scanline is prefixed with filter
 * byte 0.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const electronDir = path.resolve(__dirname, '..');
const assetsDir = path.join(electronDir, 'assets');

const SIZE = 256;
const pngPath = path.join(assetsDir, 'icon.png');
const icoPath = path.join(assetsDir, 'icon.ico');

// --- CRC32 ---------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// --- PNG chunk helpers ---------------------------------------------------

function chunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([lenBuf, body, crcBuf]);
}

function buildPng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  // Build raw scanlines, each prefixed with filter byte 0.
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter byte
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- Raster generation ---------------------------------------------------

// Colors as {r,g,b,a}.
function color(c) {
  return {
    r: (c >> 16) & 0xff,
    g: (c >> 8) & 0xff,
    b: c & 0xff,
    a: 255,
  };
}

const TOP = color(0x1e3a8a); // deep indigo-blue
const BOTTOM = color(0x0f2557); // darker navy
const WHITE = color(0xffffff);

// Normalized rectangle: {x0,y0,x1,y1} in [0,1] over the 256x256 canvas.
const M_BARS = [
  { x0: 0.18, y0: 0.28, x1: 0.30, y1: 0.72 }, // left vertical
  { x0: 0.30, y0: 0.46, x1: 0.44, y1: 0.60 }, // left diagonal block
  { x0: 0.44, y0: 0.28, x1: 0.56, y1: 0.42 }, // middle top
  { x0: 0.56, y0: 0.46, x1: 0.70, y1: 0.60 }, // right diagonal block
  { x0: 0.70, y0: 0.28, x1: 0.82, y1: 0.72 }, // right vertical
];

function insideRect(x, y, rect) {
  return x >= rect.x0 && x < rect.x1 && y >= rect.y0 && y < rect.y1;
}

function samplePixel(x, y) {
  // Vertical gradient background.
  const t = y / (SIZE - 1);
  let r = Math.round(TOP.r + (BOTTOM.r - TOP.r) * t);
  let g = Math.round(TOP.g + (BOTTOM.g - TOP.g) * t);
  let b = Math.round(TOP.b + (BOTTOM.b - TOP.b) * t);

  const nx = (x + 0.5) / SIZE;
  const ny = (y + 0.5) / SIZE;
  for (const rect of M_BARS) {
    if (insideRect(nx, ny, rect)) {
      r = WHITE.r;
      g = WHITE.g;
      b = WHITE.b;
      break;
    }
  }

  return [r, g, b, 255];
}

function generateRgba() {
  const buf = Buffer.alloc(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b, a] = samplePixel(x, y);
      const i = (y * SIZE + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = a;
    }
  }
  return buf;
}

// --- Main ----------------------------------------------------------------

function main() {
  fs.mkdirSync(assetsDir, { recursive: true });

  const rgba = generateRgba();
  const png = buildPng(SIZE, SIZE, rgba);
  fs.writeFileSync(pngPath, png);
  console.log(`[gen-icon] Wrote ${pngPath} (${png.length} bytes)`);

  // Convert PNG -> ICO with png-to-ico (devDependency of electron/).
  // png-to-ico returns a Promise; chain with .then to keep this file free of
  // the await keyword so `node --check` parses it cleanly.
  const require = createRequire(import.meta.url);
  const pngToIco = require('png-to-ico');

  return pngToIco(png).then((ico) => {
    fs.writeFileSync(icoPath, ico);
    console.log(`[gen-icon] Wrote ${icoPath} (${ico.length} bytes)`);
  });
}

main().catch((err) => {
  console.error('[gen-icon] ERROR:', err);
  process.exit(1);
});
