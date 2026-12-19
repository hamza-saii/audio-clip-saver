// Generates crisp generic PNG icons (16, 32, 48, 128 px) for Audio Clip Saver
// without external image dependencies (pure Node + zlib).

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";

const SIZES = [16, 32, 48, 128];
const OUT_DIR = resolve(process.cwd(), "public/icons");

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // no filter
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function distToRoundedRect(px, py, x, y, w, h, r) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const dx = Math.abs(px - cx) - (w / 2 - r);
  const dy = Math.abs(py - cy) - (h / 2 - r);
  const ax = Math.max(dx, 0);
  const ay = Math.max(dy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(dx, dy), 0) - r;
}

const BARS = [
  { x: 26, y: 48, w: 10, h: 24, r: 5 },
  { x: 42, y: 34, w: 10, h: 52, r: 5 },
  { x: 59, y: 24, w: 10, h: 72, r: 5 },
  { x: 76, y: 38, w: 10, h: 44, r: 5 },
  { x: 92, y: 50, w: 10, h: 20, r: 5 },
];

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = 128 / size;
  const sub = 4; // 4x4 supersampling for smooth edges

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const x = (px + (sx + 0.5) / sub) * scale;
          const y = (py + (sy + 0.5) / sub) * scale;
          const bgDist = distToRoundedRect(x, y, 6, 6, 116, 116, 28);
          if (bgDist > 0) continue;

          // Subtle diagonal teal gradient (#14b8a6 -> #0f766e)
          const t = Math.min(1, Math.max(0, (x + y) / 256));
          let r = 20 + (15 - 20) * t;
          let g = 184 + (118 - 184) * t;
          let b = 166 + (110 - 166) * t;

          for (const bar of BARS) {
            if (distToRoundedRect(x, y, bar.x, bar.y, bar.w, bar.h, bar.r) <= 0) {
              r = 255;
              g = 255;
              b = 255;
              break;
            }
          }

          rAcc += r;
          gAcc += g;
          bAcc += b;
          aAcc += 255;
        }
      }

      const samples = sub * sub;
      const idx = (py * size + px) * 4;
      if (aAcc > 0) {
        const covered = aAcc / 255;
        rgba[idx] = Math.round(rAcc / covered);
        rgba[idx + 1] = Math.round(gAcc / covered);
        rgba[idx + 2] = Math.round(bAcc / covered);
        rgba[idx + 3] = Math.round(aAcc / samples);
      }
    }
  }

  return encodePng(size, size, rgba);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  for (const size of SIZES) {
    const png = renderIcon(size);
    await writeFile(resolve(OUT_DIR, `icon-${size}.png`), png);
    console.log(`Generated public/icons/icon-${size}.png (${png.length} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
