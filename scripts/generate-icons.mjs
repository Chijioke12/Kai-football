// Programmatically generates rounded-square KaiOS launcher icons (56, 112, 128, 512)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ICON_DIR = path.join(process.cwd(), 'public', 'icons');
fs.mkdirSync(ICON_DIR, { recursive: true });

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(rgba, width, height) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOut = y * (stride + 1);
    const rowIn = y * stride;
    raw[rowOut] = 1;
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? rgba[rowIn + x - 4] : 0;
      raw[rowOut + 1 + x] = (rgba[rowIn + x] - left) & 0xff;
    }
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))]);
}

function blend(buf, size, x, y, r, g, b, a) {
  if (a <= 0) return;
  const idx = (y * size + x) * 4;
  const sa = a / 255;
  const da = buf[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * sa + buf[idx] * da * (1 - sa)) / outA);
  buf[idx + 1] = Math.round((g * sa + buf[idx + 1] * da * (1 - sa)) / outA);
  buf[idx + 2] = Math.round((b * sa + buf[idx + 2] * da * (1 - sa)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

// Signed distance to a rounded rectangle centered at (cx, cy)
function sdRoundedBox(px, py, cx, cy, halfW, halfH, rad) {
  const qx = Math.abs(px - cx) - halfW + rad;
  const qy = Math.abs(py - cy) - halfH + rad;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - rad;
}

function renderLauncherIcon(size) {
  const buf = new Uint8Array(size * size * 4);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const margin = size * 0.035;
  const half = size * 0.5 - margin;
  const radius = size * 0.22; // rounded square corners
  const borderW = Math.max(1.5, size * 0.035);

  const ballCx = cx;
  const ballCy = cy + size * 0.02;
  const ballR = size * 0.31;
  const outlineW = Math.max(1.4, size * 0.028);

  // Pentagon centers on the cartoon soccer ball
  const pentagons = [
    [ballCx, ballCy - ballR * 0.05, ballR * 0.28],
    [ballCx - ballR * 0.62, ballCy - ballR * 0.42, ballR * 0.22],
    [ballCx + ballR * 0.62, ballCy - ballR * 0.36, ballR * 0.22],
    [ballCx - ballR * 0.46, ballCy + ballR * 0.62, ballR * 0.22],
    [ballCx + ballR * 0.52, ballCy + ballR * 0.58, ballR * 0.22],
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;

      const dBox = sdRoundedBox(px, py, cx, cy, half, half, radius);
      if (dBox > 1.0) continue; // transparent outside rounded square

      const boxAlpha = dBox <= 0 ? 255 : Math.round(255 * Math.max(0, 1.0 - dBox));

      // Normalized coords inside icon (-1..+1)
      const nx = (px - cx) / half;
      const ny = (py - cy) / half;

      // Base mowed turf stripes + diagonal Gameloft orange/white corner stripe
      let r = 64, g = 148, b = 22;
      const stripe = Math.floor((nx * 0.8 + ny * 0.5 + 2.0) * 3.5) % 2;
      if (stripe === 0) {
        r = 76; g = 168; b = 28;
      }

      // Top-left dark sports header band + diagonal orange/white racing stripes
      const diag = nx + ny;
      if (diag < -0.62) {
        r = 255; g = 90; b = 31; // vibrant orange
      } else if (diag >= -0.62 && diag < -0.48) {
        r = 248; g = 250; b = 252; // white racing stripe
      } else if (diag > 0.72 && diag < 0.88) {
        r = 255; g = 90; b = 31;
      }

      // Subtle top gloss highlight
      if (ny < -0.15) {
        const gloss = Math.min(24, Math.round((-0.15 - ny) * 28));
        r = Math.min(255, r + gloss);
        g = Math.min(255, g + gloss);
        b = Math.min(255, b + gloss);
      }

      // Inner crisp dark border frame inside rounded square
      if (dBox > -borderW) {
        r = 16; g = 22; b = 31;
      } else if (dBox > -borderW - Math.max(1.0, size * 0.018)) {
        r = 245; g = 248; b = 252;
      }

      blend(buf, size, x, y, r, g, b, boxAlpha);

      // Soft ground shadow under ball
      const shX = (px - (ballCx + ballR * 0.06)) / (ballR * 0.92);
      const shY = (py - (ballCy + ballR * 0.96)) / (ballR * 0.25);
      if (shX * shX + shY * shY <= 1.0) {
        blend(buf, size, x, y, 8, 24, 8, 120);
      }

      // Cartoon-toy soccer ball in center
      const dBall = Math.hypot(px - ballCx, py - ballCy);
      if (dBall <= ballR + outlineW) {
        if (dBall > ballR) {
          const oa = dBall <= ballR + outlineW * 0.6 ? 255 : Math.round(255 * Math.max(0, (ballR + outlineW - dBall) / (outlineW * 0.4)));
          blend(buf, size, x, y, 14, 18, 24, oa);
        } else {
          // Sphere cel shading
          const lightDist = Math.hypot(px - (ballCx - ballR * 0.32), py - (ballCy - ballR * 0.34));
          let br = 248, bg = 250, bb = 252;
          if (lightDist > ballR * 1.15) {
            br = 152; bg = 166; bb = 184;
          } else if (lightDist > ballR * 0.72) {
            br = 216; bg = 224; bb = 235;
          }

          // Pentagons
          let isPatch = false;
          for (const [ptx, pty, ptr] of pentagons) {
            if (Math.hypot(px - ptx, py - pty) <= ptr) {
              isPatch = true;
              break;
            }
          }
          if (isPatch) {
            br = 22; bg = 27; bb = 36;
          }
          blend(buf, size, x, y, br, bg, bb, 255);
        }
      }
    }
  }

  return encodePNG(buf, size, size);
}

const SIZES = [56, 112, 128, 512];
for (const sz of SIZES) {
  const png = renderLauncherIcon(sz);
  const out = path.join(ICON_DIR, `icon-${sz}.png`);
  fs.writeFileSync(out, png);
  console.log(`Generated ${out} (${png.length} bytes)`);
}
