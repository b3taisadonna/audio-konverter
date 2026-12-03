// Erzeugt die Erweiterungs-Icons (16/32/48/128 px) als PNG – ohne Abhängigkeiten.
// Aufruf: npm run icons
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZES = [16, 32, 48, 128];
const PURPLE = [139, 92, 246];
const CYAN = [34, 211, 238];
const WHITE = [255, 255, 255];
// Drei Balken in 128er-Koordinaten: Mitte hoch, außen kürzer.
const BARS = [
  { cx: 44, y0: 47, y1: 81 },
  { cx: 64, y0: 34, y1: 94 },
  { cx: 84, y0: 42, y1: 86 },
];
const BAR_WIDTH = 12;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const targets = [
  join(root, 'extension/chrome/icons'),
  join(root, 'extension/firefox/icons'),
];

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8 Bit pro Kanal
  header[9] = 6; // RGBA
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // Filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Liegt der Punkt in einem abgerundeten Rechteck? */
function inRoundedRect(x, y, x0, y0, x1, y1, radius) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const dx = x < x0 + radius ? x0 + radius - x : x > x1 - radius ? x - (x1 - radius) : 0;
  const dy = y < y0 + radius ? y0 + radius - y : y > y1 - radius ? y - (y1 - radius) : 0;
  return dx * dx + dy * dy <= radius * radius;
}

function render(size) {
  const scale = size <= 16 ? 8 : 4;
  const big = size * scale;
  const k = big / 128;
  const sample = Buffer.alloc(big * big * 4);

  for (let y = 0; y < big; y += 1) {
    for (let x = 0; x < big; x += 1) {
      const i = (y * big + x) * 4;
      const insideCard = inRoundedRect(x + 0.5, y + 0.5, 4 * k, 4 * k, 124 * k, 124 * k, 28 * k);
      if (!insideCard) continue;

      const t = (x + y) / (2 * (big - 1));
      let color = [
        Math.round(PURPLE[0] + (CYAN[0] - PURPLE[0]) * t),
        Math.round(PURPLE[1] + (CYAN[1] - PURPLE[1]) * t),
        Math.round(PURPLE[2] + (CYAN[2] - PURPLE[2]) * t),
      ];

      const barRadius = (BAR_WIDTH / 2) * k;
      for (const bar of BARS) {
        const x0 = (bar.cx - BAR_WIDTH / 2) * k;
        const x1 = (bar.cx + BAR_WIDTH / 2) * k;
        if (inRoundedRect(x + 0.5, y + 0.5, x0, bar.y0 * k, x1, bar.y1 * k, barRadius)) {
          color = WHITE;
          break;
        }
      }

      sample[i] = color[0];
      sample[i + 1] = color[1];
      sample[i + 2] = color[2];
      sample[i + 3] = 255;
    }
  }

  // Herunterskalieren mit Box-Filter mittelt die Kanten weich.
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const i = ((y * scale + sy) * big + (x * scale + sx)) * 4;
          const alpha = sample[i + 3];
          r += sample[i] * alpha;
          g += sample[i + 1] * alpha;
          b += sample[i + 2] * alpha;
          a += alpha;
        }
      }
      const count = scale * scale;
      const o = (y * size + x) * 4;
      const alpha = a / count;
      if (a > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round(alpha);
    }
  }

  return encodePng(size, size, out);
}

for (const dir of targets) {
  mkdirSync(dir, { recursive: true });
  for (const size of SIZES) {
    const file = join(dir, `icon${size}.png`);
    writeFileSync(file, render(size));
    console.log(`${file} (${size}x${size})`);
  }
}
