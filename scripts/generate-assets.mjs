// Programmatic Asset Pipeline:
// 1. Synthesizes all game sound effects as .ogg (Vorbis) files using FFmpeg
// 2. Renders & extracts 25,016+ 3D-projected cartoon-toy sprite frames into compressed PNG atlases

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { FORMATIONS, TEAMS } from '../src/teams.js';

const ROOT = process.cwd();
const AUDIO_DIR = path.join(ROOT, 'public', 'assets', 'audio');
const SPRITE_DIR = path.join(ROOT, 'public', 'assets', 'sprites');

fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(SPRITE_DIR, { recursive: true });

// ============================================================================
// PART 1: PROGRAMMATIC OGG SOUND GENERATION VIA FFMPEG
// ============================================================================
function runFfmpeg(args, outFile) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args, '-c:a', 'libvorbis', '-q:a', '3', outFile], {
    stdio: 'inherit',
  });
}

function generateAllAudio() {
  console.log('Generating OGG audio files with ffmpeg...');

  // 1. Menu blip
  runFfmpeg(
    ['-f', 'lavfi', '-i', "aevalsrc='0.22*sin(2*PI*(660+180*t/0.05)*t)*exp(-28*t)':s=22050:d=0.055"],
    path.join(AUDIO_DIR, 'blip.ogg')
  );

  // 2. Menu confirm (two-tone chime)
  runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='0.24*(if(lt(t,0.055),sin(2*PI*520*t)*exp(-14*t),sin(2*PI*780*(t-0.055))*exp(-18*(t-0.055))))':s=22050:d=0.15",
    ],
    path.join(AUDIO_DIR, 'confirm.ogg')
  );

  // 3. Menu back
  runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='0.22*(if(lt(t,0.05),sin(2*PI*440*t)*exp(-14*t),sin(2*PI*300*(t-0.05))*exp(-20*(t-0.05))))':s=22050:d=0.14",
    ],
    path.join(AUDIO_DIR, 'back.ogg')
  );

  // 4. Short pass leather thump
  runFfmpeg(
    ['-f', 'lavfi', '-i', "aevalsrc='0.55*sin(2*PI*(155*exp(-18*t)+40)*t)*exp(-24*t)':s=22050:d=0.14"],
    path.join(AUDIO_DIR, 'pass.ogg')
  );

  // 5. Long lofted kick
  runFfmpeg(
    ['-f', 'lavfi', '-i', "aevalsrc='0.65*sin(2*PI*(185*exp(-15*t)+42)*t)*exp(-18*t)':s=22050:d=0.19"],
    path.join(AUDIO_DIR, 'kick_long.ogg')
  );

  // 6. Power shot (heavy sub thump + crisp leather snap)
  runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='0.7*sin(2*PI*(210*exp(-16*t)+38)*t)*exp(-15*t)':s=22050:d=0.22",
      '-f',
      'lavfi',
      '-i',
      'anoisesrc=d=0.14:c=pink:r=22050:a=0.45',
      '-filter_complex',
      '[1:a]bandpass=f=950:w=500,afade=t=out:st=0.01:d=0.12[n];[0:a][n]amix=inputs=2:normalize=0',
    ],
    path.join(AUDIO_DIR, 'shoot.ogg')
  );

  // 7. Metallic goalpost clang
  runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='0.35*(sin(2*PI*540*t)+0.65*sin(2*PI*815*t)+0.4*sin(2*PI*1180*t))*exp(-9.5*t)':s=22050:d=0.40",
    ],
    path.join(AUDIO_DIR, 'post.ogg')
  );

  // 8. Nylon net swish
  runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      'anoisesrc=d=0.26:c=white:r=22050:a=0.35',
      '-af',
      'highpass=f=1700,lowpass=f=5200,afade=t=in:st=0:d=0.02,afade=t=out:st=0.06:d=0.20',
    ],
    path.join(AUDIO_DIR, 'net.ogg')
  );

  // 9. Referee pea whistle helper (36Hz trill modulation)
  const whistleExpr = (dur) =>
    `0.28*(sin(2*PI*(2660+88*sin(2*PI*36*t))*t)+0.45*sin(2*PI*(2755+88*sin(2*PI*36*t))*t))*min(1,t/0.018)*min(1,(${dur}-t)/0.03)`;

  // Short whistle
  runFfmpeg(
    ['-f', 'lavfi', '-i', `aevalsrc='${whistleExpr(0.24)}':s=22050:d=0.24`],
    path.join(AUDIO_DIR, 'whistle_short.ogg')
  );

  // Foul whistle (longer & higher pitch)
  runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      `aevalsrc='0.3*(sin(2*PI*(2790+95*sin(2*PI*38*t))*t)+0.45*sin(2*PI*(2890+95*sin(2*PI*38*t))*t))*min(1,t/0.018)*min(1,(0.44-t)/0.04)':s=22050:d=0.44`,
    ],
    path.join(AUDIO_DIR, 'whistle_foul.ogg')
  );

  // Halftime double whistle
  runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      `aevalsrc='if(lt(t,0.18),${whistleExpr(0.18)},if(gt(t,0.26),0.28*(sin(2*PI*(2660+88*sin(2*PI*36*(t-0.26)))*(t-0.26))+0.45*sin(2*PI*(2755+88*sin(2*PI*36*(t-0.26)))*(t-0.26)))*min(1,(t-0.26)/0.018)*min(1,(0.62-t)/0.04),0))':s=22050:d=0.62`,
    ],
    path.join(AUDIO_DIR, 'whistle_half.ogg')
  );

  // Fulltime triple whistle
  runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='0.28*(sin(2*PI*(2660+88*sin(2*PI*36*t))*t)+0.45*sin(2*PI*(2755+88*sin(2*PI*36*t))*t))*(if(lt(t,0.16),1,if(between(t,0.23,0.39),1,if(gt(t,0.46),min(1,(0.98-t)/0.05),0))))':s=22050:d=0.98",
    ],
    path.join(AUDIO_DIR, 'whistle_full.ogg')
  );

  // 13. Stadium crowd roar
  runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      'anoisesrc=d=1.65:c=pink:r=22050:a=0.55',
      '-af',
      'bandpass=f=760:w=700,aecho=0.8:0.7:65:0.35,afade=t=in:st=0:d=0.18,afade=t=out:st=0.75:d=0.9',
    ],
    path.join(AUDIO_DIR, 'crowd_cheer.ogg')
  );

  console.log('Generated 13 OGG audio files in public/assets/audio/');
}

// ============================================================================
// PART 2: PURE-NODE ZLIB PNG ENCODER & SOFTWARE RASTERIZER
// ============================================================================
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, crcInput, crcBuf]);
}

function encodePNG(rgba, width, height) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Sub-filter (filter=1) improves PNG compression ratio significantly on sprite sheets
  const stride = width * 4;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOut = y * (stride + 1);
    const rowIn = y * stride;
    raw[rowOut] = 1; // Sub filter
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? rgba[rowIn + x - 4] : 0;
      raw[rowOut + 1 + x] = (rgba[rowIn + x] - left) & 0xff;
    }
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))]);
}

// Color helpers
function hexToRgba(hex, factor = 1.0, a = 255) {
  const clean = hex.replace('#', '');
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return [r, g, b, a];
}

const INK = [17, 22, 29, 255];

function blendPixel(buf, bw, bh, x, y, col, alphaOverride = null) {
  if (x < 0 || x >= bw || y < 0 || y >= bh) return;
  const a = alphaOverride !== null ? alphaOverride : col[3];
  if (a <= 0) return;
  const idx = (y * bw + x) * 4;
  if (a >= 255) {
    buf[idx] = col[0];
    buf[idx + 1] = col[1];
    buf[idx + 2] = col[2];
    buf[idx + 3] = 255;
    return;
  }
  const sa = a / 255;
  const da = buf[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  buf[idx] = Math.round((col[0] * sa + buf[idx] * da * (1 - sa)) / outA);
  buf[idx + 1] = Math.round((col[1] * sa + buf[idx + 1] * da * (1 - sa)) / outA);
  buf[idx + 2] = Math.round((col[2] * sa + buf[idx + 2] * da * (1 - sa)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function drawCapsuleSoft(buf, bw, bh, ox, oy, p1, p2, r1, r2, fill, stroke = INK, highlight = null) {
  const minX = Math.max(0, Math.floor(Math.min(p1.x - r1, p2.x - r2) - 2));
  const maxX = Math.min(FRAME_W - 1, Math.ceil(Math.max(p1.x + r1, p2.x + r2) + 2));
  const minY = Math.max(0, Math.floor(Math.min(p1.y - r1, p2.y - r2) - 2));
  const maxY = Math.min(FRAME_H - 1, Math.ceil(Math.max(p1.y + r1, p2.y + r2) + 2));

  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len2 = dx * dx + dy * dy || 0.0001;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let t = ((px - p1.x) * dx + (py - p1.y) * dy) / len2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const cx = p1.x + dx * t;
      const cy = p1.y + dy * t;
      const dist = Math.hypot(px - cx, py - cy);
      const rad = r1 + (r2 - r1) * t;

      if (dist <= rad) {
        let col = fill;
        if (highlight) {
          // Cross-product side highlight
          const side = (px - p1.x) * dy - (py - p1.y) * dx;
          if (side > 0 && dist < rad * 0.65) col = highlight;
        }
        blendPixel(buf, bw, bh, ox + x, oy + y, col);
      } else if (stroke && dist <= rad + 1.15) {
        const edgeA = dist <= rad + 0.65 ? 255 : Math.round(255 * Math.max(0, (rad + 1.15 - dist) / 0.5));
        blendPixel(buf, bw, bh, ox + x, oy + y, stroke, edgeA);
      }
    }
  }
}

function drawCircleSoft(buf, bw, bh, ox, oy, cx, cy, r, fill, stroke = INK, hiCol = null) {
  const minX = Math.max(0, Math.floor(cx - r - 2));
  const maxX = Math.min(FRAME_W - 1, Math.ceil(cx + r + 2));
  const minY = Math.max(0, Math.floor(cy - r - 2));
  const maxY = Math.min(FRAME_H - 1, Math.ceil(cy + r + 2));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d <= r) {
        let col = fill;
        if (hiCol && Math.hypot(x + 0.5 - (cx - r * 0.25), y + 0.5 - (cy - r * 0.25)) <= r * 0.55) {
          col = hiCol;
        }
        blendPixel(buf, bw, bh, ox + x, oy + y, col);
      } else if (stroke && d <= r + 1.1) {
        const a = d <= r + 0.6 ? 255 : Math.round(255 * Math.max(0, (r + 1.1 - d) / 0.5));
        blendPixel(buf, bw, bh, ox + x, oy + y, stroke, a);
      }
    }
  }
}

// ============================================================================
// PART 3: SHARED KINEMATICS & ANIMATION DEFINITIONS
// ============================================================================
const FRAME_W = 38;
const FRAME_H = 48;
const ANCHOR_X = 19;
const ANCHOR_Y = 39;
const DIRS = 8;
const ATLAS_COLS = 20;

const CHUNKS = [
  { id: 'c0', anims: ['idle', 'walk', 'run'] },
  { id: 'c1', anims: ['sprint', 'dribble', 'pass'] },
  { id: 'c2', anims: ['long_pass', 'shoot', 'tackle'] },
  { id: 'c3', anims: ['feint', 'header', 'stumble', 'celebrate'] },
  { id: 'c4', anims: ['gk_ready', 'gk_catch', 'gk_dive_left', 'gk_dive_right'] },
];

const ANIMS = {
  idle: { frames: 6, speed: 6, loop: true },
  walk: { frames: 10, speed: 12, loop: true },
  run: { frames: 12, speed: 18, loop: true },
  sprint: { frames: 12, speed: 24, loop: true },
  dribble: { frames: 10, speed: 18, loop: true },
  pass: { frames: 8, speed: 20, loop: false },
  long_pass: { frames: 10, speed: 18, loop: false },
  shoot: { frames: 12, speed: 22, loop: false },
  tackle: { frames: 10, speed: 18, loop: false },
  feint: { frames: 10, speed: 20, loop: false },
  header: { frames: 10, speed: 18, loop: false },
  gk_ready: { frames: 6, speed: 8, loop: true },
  gk_dive_left: { frames: 10, speed: 20, loop: false },
  gk_dive_right: { frames: 10, speed: 20, loop: false },
  gk_catch: { frames: 8, speed: 16, loop: false },
  celebrate: { frames: 12, speed: 15, loop: true },
  stumble: { frames: 8, speed: 16, loop: false },
};
const ANIM_NAMES = Object.keys(ANIMS);

function evaluatePose(anim, t) {
  const tau = Math.PI * 2;
  const pose = {
    pelvis: [0, 0, 11.5],
    leanX: 0,
    leanY: 0,
    twist: 0,
    yawSpin: 0,
    roll: 0,
    headNod: 0,
    lShoulder: [-3.6, 0, 19.8],
    rShoulder: [3.6, 0, 19.8],
    lElbow: [-4.5, 0.5, 15.2],
    rElbow: [4.5, 0.5, 15.2],
    lHand: [-4.2, 1.8, 11.5],
    rHand: [4.2, 1.8, 11.5],
    lHip: [-2.1, 0, 11.0],
    rHip: [2.1, 0, 11.0],
    lKnee: [-2.2, 0.4, 5.8],
    rKnee: [2.2, 0.4, 5.8],
    lFoot: [-2.2, 0.0, 0.8],
    rFoot: [2.2, 0.0, 0.8],
  };

  if (anim === 'idle') {
    const b = Math.sin(t * tau);
    pose.pelvis[2] = 11.4 + b * 0.3;
    pose.lHand = [-4.3, 1.2 + b * 0.4, 11.2];
    pose.rHand = [4.3, 1.2 - b * 0.4, 11.2];
    pose.lFoot = [-2.4, 0.4, 0.8];
    pose.rFoot = [2.4, -0.4, 0.8];
  } else if (anim === 'walk' || anim === 'run' || anim === 'sprint' || anim === 'dribble') {
    const a = t * tau;
    const isSprint = anim === 'sprint';
    const isWalk = anim === 'walk';
    const isDrib = anim === 'dribble';
    const stride = isWalk ? 3.6 : isSprint ? 7.6 : isDrib ? 4.8 : 6.2;
    const lift = isWalk ? 1.8 : isSprint ? 4.6 : isDrib ? 2.8 : 3.6;
    const bounce = isWalk ? 0.5 : isSprint ? 1.3 : 1.0;

    pose.leanY = isWalk ? 0.08 : isSprint ? 0.34 : isDrib ? 0.24 : 0.22;
    pose.pelvis[2] = 11.2 + Math.abs(Math.sin(a)) * bounce;
    pose.twist = Math.sin(a) * (isSprint ? 0.28 : 0.16);

    const sL = Math.sin(a);
    const sR = Math.sin(a + Math.PI);
    const cL = Math.max(0, Math.cos(a));
    const cR = Math.max(0, Math.cos(a + Math.PI));

    pose.lFoot = [-2.1, sL * stride, 0.8 + cL * lift];
    pose.rFoot = [2.1, sR * stride, 0.8 + cR * lift];
    pose.lKnee = [-2.1, sL * stride * 0.5 + 1.8 + cL * 1.4, 5.8 + cL * lift * 0.55];
    pose.rKnee = [2.1, sR * stride * 0.5 + 1.8 + cR * 1.4, 5.8 + cR * lift * 0.55];

    const armSwing = isWalk ? 2.2 : isSprint ? 5.8 : 4.2;
    pose.lElbow = [-4.4, sR * armSwing * 0.55, 15.0 + Math.abs(sR) * 0.8];
    pose.rElbow = [4.4, sL * armSwing * 0.55, 15.0 + Math.abs(sL) * 0.8];
    pose.lHand = [-4.0, sR * armSwing + 1.8, 12.2 + (sR > 0 ? sR * 2.5 : 0.5)];
    pose.rHand = [4.0, sL * armSwing + 1.8, 12.2 + (sL > 0 ? sL * 2.5 : 0.5)];

    if (isDrib) {
      pose.rFoot[1] += Math.max(0, Math.sin(a * 2)) * 1.6;
    }
  } else if (anim === 'pass' || anim === 'long_pass' || anim === 'shoot') {
    const power = anim === 'shoot' ? 1.35 : anim === 'long_pass' ? 1.15 : 0.85;
    if (t < 0.35) {
      const k = t / 0.35;
      pose.leanY = -0.18 * k * power;
      pose.twist = -0.35 * k;
      pose.lFoot = [-2.3, 2.2 * k, 0.8];
      pose.lKnee = [-2.3, 2.5 * k, 5.6];
      pose.rFoot = [2.4, -5.2 * k * power, 0.8 + 3.2 * k * power];
      pose.rKnee = [2.4, -1.8 * k, 5.8 + 1.1 * k];
      pose.lHand = [-5.8 * k - 2.0, 2.8 * k, 14.5 + 2.5 * k];
      pose.rHand = [4.5, -2.5 * k, 12.8];
    } else if (t < 0.65) {
      const k = (t - 0.35) / 0.3;
      pose.leanY = (-0.18 + 0.45 * k) * power;
      pose.leanX = -0.22 * k * power;
      pose.twist = -0.35 + 0.8 * k;
      pose.lFoot = [-2.4, 2.2, 0.8];
      pose.lKnee = [-2.4, 2.6, 5.5];
      pose.rFoot = [1.4 - k * 1.8, (-5.2 + 12.2 * k) * power, 1.0 + Math.sin(k * Math.PI) * 3.2 * power];
      pose.rKnee = [1.8, (-1.8 + 6.4 * k) * power, 5.8 + k * 1.6];
      pose.lHand = [-6.8, 2.0 - k * 2.5, 16.0];
      pose.rHand = [4.6, -2.0 + k * 5.2, 13.0 + k * 2.5];
    } else {
      const k = (t - 0.65) / 0.35;
      pose.leanY = 0.27 * (1 - k * 0.6) * power;
      pose.leanX = -0.22 * (1 - k * 0.5) * power;
      pose.twist = 0.45 * (1 - k * 0.7);
      pose.lFoot = [-2.4, 2.2 * (1 - k * 0.5), 0.8 + (anim === 'shoot' ? Math.sin(k * Math.PI) * 1.4 : 0)];
      pose.rFoot = [-0.4 + k * 2.4, 7.0 * (1 - k * 0.75) * power, 3.2 * (1 - k * 0.75) + 0.8];
      pose.rKnee = [1.8, 4.6 * (1 - k * 0.7), 6.8 - k * 1.0];
      pose.lHand = [-6.2 + k * 2.0, -0.5 + k * 1.8, 15.5 - k * 3.5];
      pose.rHand = [4.4, 3.2 - k * 2.0, 15.0 - k * 3.0];
    }
  } else if (anim === 'tackle') {
    const slideCurve = Math.sin(Math.min(1, t * 1.15) * Math.PI);
    pose.pelvis[2] = 11.2 - slideCurve * 7.8;
    pose.leanY = -0.65 * slideCurve;
    pose.leanX = -0.25 * slideCurve;
    pose.lFoot = [-2.5, 1.0 - slideCurve * 2.0, 0.8];
    pose.lKnee = [-3.2, 1.5, 3.5 * (1 - slideCurve * 0.6)];
    pose.rFoot = [1.5, 2.0 + slideCurve * 9.5, 1.0 + slideCurve * 0.9];
    pose.rKnee = [1.7, 1.2 + slideCurve * 4.8, 3.2];
    pose.lHand = [-5.5, -3.5 * slideCurve, 11.2 - slideCurve * 7.2];
    pose.rHand = [4.8, 2.5 * slideCurve, 13.0 - slideCurve * 5.0];
  } else if (anim === 'feint') {
    pose.yawSpin = t * Math.PI * 2;
    const dip = Math.sin(t * Math.PI);
    pose.pelvis[2] = 11.2 - dip * 1.4;
    pose.leanY = 0.25;
    pose.lFoot = [-2.5 - dip * 1.5, Math.sin(t * tau) * 3.5, 0.8 + dip * 2.2];
    pose.rFoot = [2.5 + dip * 1.5, -Math.sin(t * tau) * 3.5, 0.8 + (1 - dip) * 1.5];
    pose.lHand = [-5.5, 1.5, 13.5];
    pose.rHand = [5.5, 1.5, 13.5];
  } else if (anim === 'header') {
    const jump = Math.sin(t * Math.PI);
    const snap = t > 0.45 ? Math.sin(((t - 0.45) / 0.55) * Math.PI) : -Math.sin((t / 0.45) * Math.PI * 0.5);
    pose.pelvis[2] = 11.2 + jump * 7.5;
    pose.leanY = snap * 0.42;
    pose.headNod = snap * 0.45;
    pose.lFoot = [-2.4, -jump * 2.0, 0.8 + jump * 6.5];
    pose.rFoot = [2.4, -jump * 1.5, 0.8 + jump * 6.0];
    pose.lKnee = [-2.4, 1.2, 5.8 + jump * 7.0];
    pose.rKnee = [2.4, 1.5, 5.8 + jump * 6.5];
    pose.lHand = [-5.8, 2.0, 14.5 + jump * 7.5];
    pose.rHand = [5.8, 2.0, 14.5 + jump * 7.5];
  } else if (anim === 'gk_ready') {
    const b = Math.sin(t * tau);
    pose.pelvis[2] = 9.4 + b * 0.35;
    pose.leanY = 0.28;
    pose.lFoot = [-3.6, 0.2, 0.8];
    pose.rFoot = [3.6, 0.2, 0.8];
    pose.lKnee = [-3.8, 2.2, 5.2];
    pose.rKnee = [3.8, 2.2, 5.2];
    pose.lElbow = [-5.2, 2.0, 13.0];
    pose.rElbow = [5.2, 2.0, 13.0];
    pose.lHand = [-4.2, 4.6, 13.6 + b * 0.4];
    pose.rHand = [4.2, 4.6, 13.6 + b * 0.4];
  } else if (anim === 'gk_dive_left' || anim === 'gk_dive_right') {
    const dir = anim === 'gk_dive_left' ? -1 : 1;
    const arc = Math.sin(t * Math.PI);
    pose.pelvis[2] = 9.5 - arc * 3.8 + Math.sin(t * Math.PI) * 3.2;
    pose.roll = dir * arc * 1.38;
    pose.leanY = 0.1;
    pose.lHand = [-4.5 + dir * 2.0 * arc, 3.0, 15.5 + arc * 6.5];
    pose.rHand = [4.5 + dir * 2.0 * arc, 3.0, 15.5 + arc * 6.5];
    pose.lElbow = [-4.2, 1.5, 14.5 + arc * 4.5];
    pose.rElbow = [4.2, 1.5, 14.5 + arc * 4.5];
    pose.lFoot = [-2.2, -arc * 1.8, 0.8 + arc * 2.5];
    pose.rFoot = [2.2, -arc * 1.8, 0.8 + arc * 2.0];
  } else if (anim === 'gk_catch') {
    const k = Math.sin(t * Math.PI);
    pose.pelvis[2] = 9.8 - k * 2.2;
    pose.leanY = 0.35 * k;
    pose.lFoot = [-3.0, 0.5, 0.8];
    pose.rFoot = [3.0, -0.5, 0.8];
    pose.lHand = [-1.8, 4.2, 14.5 - k * 1.5];
    pose.rHand = [1.8, 4.2, 14.5 - k * 1.5];
  } else if (anim === 'celebrate') {
    const a = t * tau;
    const hop = Math.abs(Math.sin(a));
    pose.pelvis[2] = 11.4 + hop * 3.2;
    pose.leanY = 0.12;
    pose.lFoot = [-2.4, Math.sin(a) * 4.2, 0.8 + hop * 2.8];
    pose.rFoot = [2.4, -Math.sin(a) * 4.2, 0.8 + (1 - hop) * 2.4];
    pose.lElbow = [-6.5, 0.8, 19.5 + hop * 2.0];
    pose.rElbow = [6.5, 0.8, 19.5 + hop * 2.0];
    pose.lHand = [-8.2, 1.6, 22.8 + Math.sin(a * 2) * 1.5];
    pose.rHand = [8.2, 1.6, 22.8 + Math.cos(a * 2) * 1.5];
  } else if (anim === 'stumble') {
    const k = Math.sin(t * Math.PI);
    pose.pelvis[2] = 11.0 - k * 4.0;
    pose.leanY = 0.55 * k;
    pose.leanX = 0.25 * Math.sin(t * tau);
    pose.lHand = [-6.2, 3.0 * k, 15.0];
    pose.rHand = [6.2, -2.0 * k, 15.0];
    pose.lFoot = [-2.5, -2.5 * k, 0.8 + k * 2.0];
    pose.rFoot = [2.5, 3.0 * k, 0.8];
  }

  const px = pose.pelvis[0];
  const py = pose.pelvis[1];
  const pz = pose.pelvis[2];

  const transformUpper = (pt) => {
    let x = pt[0];
    let y = pt[1];
    let z = pt[2] - 11.2;
    if (pose.twist !== 0) {
      const ct = Math.cos(pose.twist);
      const st = Math.sin(pose.twist);
      const nx = x * ct - y * st;
      const ny = x * st + y * ct;
      x = nx;
      y = ny;
    }
    if (pose.leanY !== 0) {
      const cl = Math.cos(pose.leanY);
      const sl = Math.sin(pose.leanY);
      const ny = y * cl + z * sl;
      const nz = -y * sl + z * cl;
      y = ny;
      z = nz;
    }
    const totalRoll = pose.leanX + pose.roll;
    if (totalRoll !== 0) {
      const cr = Math.cos(totalRoll);
      const sr = Math.sin(totalRoll);
      const nx = x * cr + z * sr;
      const nz = -x * sr + z * cr;
      x = nx;
      z = nz;
    }
    return [px + x, py + y, pz + z];
  };

  const transformLower = (pt) => {
    if (pose.roll === 0) return [pt[0], pt[1], pt[2]];
    const cr = Math.cos(pose.roll);
    const sr = Math.sin(pose.roll);
    const x = pt[0];
    const z = pt[2] - 11.2;
    return [px + x * cr + z * sr, pt[1], pz - x * sr + z * cr];
  };

  return {
    yawSpin: pose.yawSpin,
    pelvis: [px, py, pz],
    chest: transformUpper([0, 0, 19.6]),
    head: transformUpper([0, pose.headNod * 2.2, 23.6]),
    lShoulder: transformUpper(pose.lShoulder),
    rShoulder: transformUpper(pose.rShoulder),
    lElbow: transformUpper(pose.lElbow),
    rElbow: transformUpper(pose.rElbow),
    lHand: transformUpper(pose.lHand),
    rHand: transformUpper(pose.rHand),
    lHip: transformUpper(pose.lHip),
    rHip: transformUpper(pose.rHip),
    lKnee: transformLower(pose.lKnee),
    rKnee: transformLower(pose.rKnee),
    lFoot: transformLower(pose.lFoot),
    rFoot: transformLower(pose.rFoot),
  };
}

function projectPoint(pt, yaw, scale = 1.05) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const rx = pt[0] * cy - pt[1] * sy;
  const ry = pt[0] * sy + pt[1] * cy;
  return {
    x: ANCHOR_X + rx * scale,
    y: ANCHOR_Y - pt[2] * 1.02 * scale + ry * 0.42 * scale,
    depth: ry + pt[2] * 0.04,
  };
}

function drawTorsoSoft(buf, bw, bh, ox, oy, p, kit, cols) {
  const shDist = Math.hypot(p.rShoulder.x - p.lShoulder.x, p.rShoulder.y - p.lShoulder.y);
  const topW = Math.max(3.6, shDist * 0.52);
  const hipW = Math.max(2.9, topW * 0.78);
  const cxTop = (p.lShoulder.x + p.rShoulder.x) * 0.5;
  const cyTop = (p.lShoulder.y + p.rShoulder.y) * 0.5 - 0.6;
  const cxBot = p.pelvis.x;
  const cyBot = p.pelvis.y + 0.5;

  const h = Math.max(1, cyBot - cyTop);
  const minX = Math.max(0, Math.floor(Math.min(cxTop - topW, cxBot - hipW) - 2));
  const maxX = Math.min(FRAME_W - 1, Math.ceil(Math.max(cxTop + topW, cxBot + hipW) + 2));
  const minY = Math.max(0, Math.floor(cyTop - 2));
  const maxY = Math.min(FRAME_H - 1, Math.ceil(cyBot + 2));

  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    const v = (py - cyTop) / h;
    const halfW = topW + (hipW - topW) * Math.min(1, Math.max(0, v));
    const cx = cxTop + (cxBot - cxTop) * Math.min(1, Math.max(0, v));

    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const dx = Math.abs(px - cx);
      const distOut = Math.max(dx - halfW, Math.max(cyTop - py, py - cyBot));

      if (distOut <= 0) {
        let col = px < cx ? cols.jerseyHi : cols.jerseyMain;
        if (kit.pattern === 'stripes') {
          if (Math.floor((px - (cxTop - topW)) / 1.6) % 2 === 1) col = cols.secMain;
        } else if (kit.pattern === 'sash') {
          if (Math.abs((px - cx) - (v - 0.5) * halfW * 1.4) < 1.3) col = cols.secMain;
        } else if (kit.pattern === 'centerband') {
          if (dx < 1.8) col = cols.secMain;
        } else if (kit.pattern === 'trim') {
          if (v < 0.16) col = cols.secMain;
        }
        // Collar detail
        if (v < 0.18 && dx < 1.9) col = cols.secMain;

        blendPixel(buf, bw, bh, ox + x, oy + y, col);
      } else if (distOut <= 1.15) {
        const a = distOut <= 0.6 ? 255 : Math.round(255 * Math.max(0, (1.15 - distOut) / 0.55));
        blendPixel(buf, bw, bh, ox + x, oy + y, INK, a);
      }
    }
  }
}

function drawHeadSoft(buf, bw, bh, ox, oy, p, normYaw, cols) {
  const hx = p.head.x;
  const hy = p.head.y;
  const hr = 4.3;

  // Neck
  for (let y = Math.floor(hy + 2); y <= Math.ceil(hy + 4); y++) {
    for (let x = Math.floor(hx - 1.3); x <= Math.ceil(hx + 1.3); x++) {
      blendPixel(buf, bw, bh, ox + x, oy + y, cols.skinDark);
    }
  }

  drawCircleSoft(buf, bw, bh, ox, oy, hx, hy, hr, cols.skin, INK, cols.skinHi);

  const facingFront = Math.cos(normYaw);
  const facingSide = -Math.sin(normYaw);

  const minX = Math.max(0, Math.floor(hx - hr));
  const maxX = Math.min(FRAME_W - 1, Math.ceil(hx + hr));
  const minY = Math.max(0, Math.floor(hy - hr));
  const maxY = Math.min(FRAME_H - 1, Math.ceil(hy + hr));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      if (Math.hypot(px - hx, py - hy) > hr - 0.35) continue;

      if (facingFront < -0.25) {
        if (py < hy + 2.2) blendPixel(buf, bw, bh, ox + x, oy + y, cols.hair);
      } else {
        // Hair crown ellipse
        const ex = (px - (hx - facingSide * 0.7)) / (hr * 1.05);
        const ey = (py - (hy - 2.3)) / 2.4;
        if (ex * ex + ey * ey <= 1.0) {
          blendPixel(buf, bw, bh, ox + x, oy + y, cols.hair);
        } else if (facingFront > 0.05) {
          // Crisp eyes
          const exPos = hx + facingSide * 1.5;
          const eyPos = hy + 0.4;
          if (Math.abs(py - eyPos) < 0.7 && (Math.abs(px - (exPos - 1.2)) < 0.65 || Math.abs(px - (exPos + 1.2)) < 0.65)) {
            blendPixel(buf, bw, bh, ox + x, oy + y, INK);
          }
        }
      }
    }
  }
}

function renderSpriteFrameToAtlas(buf, bw, bh, ox, oy, kit, anim, frameIndex, dirIndex, cols) {
  const animMeta = ANIMS[anim];
  const t = animMeta.loop ? frameIndex / animMeta.frames : frameIndex / Math.max(1, animMeta.frames - 1);
  const pose = evaluatePose(anim, t);
  const yaw = (dirIndex / DIRS) * Math.PI * 2 + pose.yawSpin;
  const normYaw = ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

  const p = {};
  for (const k of Object.keys(pose)) {
    if (Array.isArray(pose[k])) p[k] = projectPoint(pose[k], normYaw);
  }

  const mid = (a, b) => ({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, depth: (a.depth + b.depth) * 0.5 });
  const lThighMid = mid(p.lHip, p.lKnee);
  const rThighMid = mid(p.rHip, p.rKnee);
  const lShinMid = mid(p.lKnee, p.lFoot);
  const rShinMid = mid(p.rKnee, p.rFoot);
  const lArmDepth = (p.lShoulder.depth + p.lElbow.depth + p.lHand.depth) / 3;
  const rArmDepth = (p.rShoulder.depth + p.rElbow.depth + p.rHand.depth) / 3;

  const isGK = !!kit.gloves;
  const drawables = [];

  drawables.push({
    depth: lThighMid.depth - 0.1,
    draw: () => {
      drawCapsuleSoft(buf, bw, bh, ox, oy, p.lHip, lThighMid, 2.5, 2.2, cols.shortsMain, INK, cols.shortsDark);
      drawCapsuleSoft(buf, bw, bh, ox, oy, lThighMid, p.lKnee, 1.9, 1.6, cols.skin, INK);
    },
  });
  drawables.push({
    depth: rThighMid.depth - 0.1,
    draw: () => {
      drawCapsuleSoft(buf, bw, bh, ox, oy, p.rHip, rThighMid, 2.5, 2.2, cols.shortsMain, INK, cols.shortsDark);
      drawCapsuleSoft(buf, bw, bh, ox, oy, rThighMid, p.rKnee, 1.9, 1.6, cols.skin, INK);
    },
  });

  const drawShinAndBoot = (knee, foot) => {
    const sockTop = { x: knee.x + (foot.x - knee.x) * 0.22, y: knee.y + (foot.y - knee.y) * 0.22 };
    drawCapsuleSoft(buf, bw, bh, ox, oy, knee, sockTop, 1.65, 1.55, cols.skin, INK);
    drawCapsuleSoft(buf, bw, bh, ox, oy, sockTop, foot, 1.75, 1.4, cols.sockMain, INK, cols.sockTrim);
    const toe = { x: foot.x + Math.sin(normYaw) * -1.8, y: foot.y + Math.cos(normYaw) * 0.9 };
    drawCapsuleSoft(buf, bw, bh, ox, oy, foot, toe, 1.6, 1.35, cols.bootMain, INK, [229, 231, 235, 255]);
  };

  drawables.push({ depth: lShinMid.depth, draw: () => drawShinAndBoot(p.lKnee, p.lFoot) });
  drawables.push({ depth: rShinMid.depth, draw: () => drawShinAndBoot(p.rKnee, p.rFoot) });
  drawables.push({ depth: (p.pelvis.depth + p.chest.depth) * 0.5, draw: () => drawTorsoSoft(buf, bw, bh, ox, oy, p, kit, cols) });

  const armSleeve = isGK ? cols.jerseyMain : kit.pattern === 'sleeves' ? cols.secMain : cols.jerseyMain;
  const drawArm = (sh, el, ha) => {
    drawCapsuleSoft(buf, bw, bh, ox, oy, sh, el, 1.8, 1.5, armSleeve, INK, isGK ? cols.jerseyHi : null);
    drawCapsuleSoft(buf, bw, bh, ox, oy, el, ha, 1.4, 1.15, isGK ? cols.jerseyShadow : cols.skin, INK);
    drawCircleSoft(buf, bw, bh, ox, oy, ha.x, ha.y, isGK ? 2.0 : 1.45, isGK ? cols.gloveCol : cols.skin, INK);
  };

  drawables.push({ depth: lArmDepth, draw: () => drawArm(p.lShoulder, p.lElbow, p.lHand) });
  drawables.push({ depth: rArmDepth, draw: () => drawArm(p.rShoulder, p.rElbow, p.rHand) });
  drawables.push({ depth: p.head.depth + 0.3, draw: () => drawHeadSoft(buf, bw, bh, ox, oy, p, normYaw, cols) });

  drawables.sort((a, b) => a.depth - b.depth);
  for (let i = 0; i < drawables.length; i++) drawables[i].draw();
}

function generateAtlasChunks(prefix, kit, skinHex, hairHex) {
  const palette = {
    jerseyMain: hexToRgba(kit.primary, 1.0),
    jerseyShadow: hexToRgba(kit.primary, 0.74),
    jerseyHi: hexToRgba(kit.primary, 1.18),
    secMain: hexToRgba(kit.secondary, 1.0),
    shortsMain: hexToRgba(kit.shorts, 1.0),
    shortsDark: hexToRgba(kit.shorts, 0.76),
    sockMain: hexToRgba(kit.socks, 1.0),
    sockTrim: hexToRgba(kit.sockTrim || '#ffffff', 1.0),
    bootMain: hexToRgba(kit.boots || '#181c22', 1.0),
    skin: hexToRgba(skinHex, 1.0),
    skinDark: hexToRgba(skinHex, 0.8),
    skinHi: hexToRgba(skinHex, 1.09),
    hair: hexToRgba(hairHex, 1.0),
    gloveCol: hexToRgba(kit.gloves || skinHex, 1.0),
  };

  let totalFrames = 0;
  let totalBytes = 0;
  const chunkMeta = {};

  for (const chunk of CHUNKS) {
    let chunkFrames = 0;
    for (const name of chunk.anims) {
      chunkFrames += ANIMS[name].frames * DIRS;
    }
    const cols = ATLAS_COLS;
    const rows = Math.ceil(chunkFrames / cols);
    const w = cols * FRAME_W;
    const h = rows * FRAME_H;
    const buf = new Uint8Array(w * h * 4);

    let idx = 0;
    for (const name of chunk.anims) {
      const fCount = ANIMS[name].frames;
      for (let d = 0; d < DIRS; d++) {
        for (let f = 0; f < fCount; f++) {
          const ox = (idx % cols) * FRAME_W;
          const oy = Math.floor(idx / cols) * FRAME_H;
          renderSpriteFrameToAtlas(buf, w, h, ox, oy, kit, name, f, d, palette);
          idx++;
        }
      }
    }

    const filename = `${prefix}_${chunk.id}.png`;
    const outPath = path.join(SPRITE_DIR, filename);
    const rawPath = outPath + '.raw.png';
    const png = encodePNG(buf, w, h);
    fs.writeFileSync(rawPath, png);
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      rawPath,
      '-vf',
      'split[s0][s1];[s0]palettegen=max_colors=256:reserve_transparent=1[p];[s1][p]paletteuse=dither=none,format=rgba',
      '-compression_level',
      '9',
      outPath,
    ]);
    fs.unlinkSync(rawPath);
    const sizeBytes = fs.statSync(outPath).size;
    totalFrames += chunkFrames;
    totalBytes += sizeBytes;
    chunkMeta[chunk.id] = { filename, frames: chunkFrames, width: w, height: h, sizeBytes };
  }

  return { totalFrames, sizeBytes: totalBytes, chunks: chunkMeta };
}

function generateBallPNG() {
  const count = 24;
  const sz = 14;
  const w = count * sz;
  const h = sz;
  const buf = new Uint8Array(w * h * 4);

  for (let i = 0; i < count; i++) {
    const ox = i * sz;
    const cx = sz / 2;
    const cy = sz / 2;
    const r = 4.5;
    const phase = (i / count) * Math.PI * 2;
    const pPts = [0, 1, 2].map((p) => {
      const a = phase + p * ((Math.PI * 2) / 3);
      return [cx + Math.cos(a) * 2.4, cy + Math.sin(a) * 2.0];
    });

    for (let y = 0; y < sz; y++) {
      for (let x = 0; x < sz; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const d = Math.hypot(px - cx, py - cy);
        if (d <= r) {
          const light = Math.hypot(px - (cx - 1.4), py - (cy - 1.4));
          let col = light < 2.2 ? [255, 255, 255, 255] : d < r * 0.78 ? [226, 232, 240, 255] : [148, 163, 184, 255];
          for (const pt of pPts) {
            if (Math.hypot(px - pt[0], py - pt[1]) <= 1.35) {
              col = [20, 24, 33, 255];
              break;
            }
          }
          blendPixel(buf, w, h, ox + x, y, col);
        } else if (d <= r + 1.0) {
          blendPixel(buf, w, h, ox + x, y, INK, d <= r + 0.5 ? 255 : 140);
        }
      }
    }
  }
  const png = encodePNG(buf, w, h);
  fs.writeFileSync(path.join(SPRITE_DIR, 'ball.png'), png);
  return count;
}

function generateCrowdPNG() {
  const variants = 16;
  const frames = 4;
  const fw = 14;
  const fh = 18;
  const w = frames * fw;
  const h = variants * fh;
  const buf = new Uint8Array(w * h * 4);

  const shirtColors = ['#e03131', '#228be6', '#f59f00', '#f1f5f9', '#e03131', '#3b82f6', '#d9480f', '#374151'];
  const skins = ['#f2c29b', '#e2aa7d', '#c58457', '#8a5233'];

  for (let v = 0; v < variants; v++) {
    const shirt = hexToRgba(shirtColors[v % shirtColors.length]);
    const skin = hexToRgba(skins[(v * 3) % skins.length]);
    const hair = hexToRgba(v % 3 === 0 ? '#1e1b18' : v % 3 === 1 ? '#5c3c22' : '#c29242');

    for (let f = 0; f < frames; f++) {
      const ox = f * fw;
      const oy = v * fh;
      const cx = fw / 2;
      const cy = fh - 2;
      const cheer = f === 1 || f === 3;
      const jump = f === 2 ? -1.5 : f === 1 ? -1 : 0;

      // Body
      for (let y = Math.round(cy - 8 + jump); y <= Math.round(cy - 1 + jump); y++) {
        for (let x = Math.round(cx - 3.5); x <= Math.round(cx + 3.5); x++) {
          const isEdge = x === Math.round(cx - 3.5) || x === Math.round(cx + 3.5) || y === Math.round(cy - 8 + jump) || y === Math.round(cy - 1 + jump);
          blendPixel(buf, w, h, ox + x, oy + y, isEdge ? INK : shirt);
        }
      }
      // Arms
      const armTop = cheer ? cy - 12 + jump : cy - 3 + jump;
      const armBot = cy - 7 + jump;
      const yMin = Math.min(armTop, armBot);
      const yMax = Math.max(armTop, armBot);
      for (let y = Math.round(yMin); y <= Math.round(yMax); y++) {
        blendPixel(buf, w, h, ox + Math.round(cx - 5), oy + y, shirt);
        blendPixel(buf, w, h, ox + Math.round(cx + 5), oy + y, shirt);
      }
      // Head + hair
      for (let y = 0; y < fh; y++) {
        for (let x = 0; x < fw; x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - (cy - 10.5 + jump));
          if (d <= 2.7) {
            blendPixel(buf, w, h, ox + x, oy + y, y + 0.5 < cy - 11.4 + jump ? hair : skin);
          } else if (d <= 3.4) {
            blendPixel(buf, w, h, ox + x, oy + y, INK);
          }
        }
      }
    }
  }
  const png = encodePNG(buf, w, h);
  fs.writeFileSync(path.join(SPRITE_DIR, 'crowd.png'), png);
  return variants * frames;
}

function generateGrassTilePNG() {
  const sz = 64;
  const buf = new Uint8Array(sz * sz * 4);
  for (let y = 0; y < sz; y += 2) {
    for (let x = 0; x < sz; x += 2) {
      const n = ((x * 73 + y * 151) % 19) / 19;
      let col = null;
      if (n > 0.65) col = [255, 255, 255, 13];
      else if (n < 0.28) col = [0, 0, 0, 16];
      if (col) {
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = ((y + dy) * sz + (x + dx)) * 4;
            buf[idx] = col[0];
            buf[idx + 1] = col[1];
            buf[idx + 2] = col[2];
            buf[idx + 3] = col[3];
          }
        }
      }
    }
  }
  const png = encodePNG(buf, sz, sz);
  fs.writeFileSync(path.join(SPRITE_DIR, 'grass_tile.png'), png);
}

function generateAllSprites() {
  console.log('Rendering and extracting 25,000+ sprite animation frames into compact KaiOS-safe RGBA PNG chunks...');
  // Remove stale monolithic atlases from earlier builds
  for (const existing of fs.readdirSync(SPRITE_DIR)) {
    if (existing.endsWith('.png')) {
      fs.unlinkSync(path.join(SPRITE_DIR, existing));
    }
  }

  const t0 = Date.now();
  let totalFrames = 0;
  let totalBytes = 0;
  let pngCount = 0;
  const kits = {};

  for (const team of TEAMS) {
    const id = team.id.toLowerCase();
    const r0 = generateAtlasChunks(`${id}_0`, team.kit, '#f0be96', '#3b2618');
    kits[`${id}_0`] = r0;
    totalFrames += r0.totalFrames;
    totalBytes += r0.sizeBytes;
    pngCount += CHUNKS.length;

    const r1 = generateAtlasChunks(`${id}_1`, team.kit, '#9d603b', '#16161a');
    kits[`${id}_1`] = r1;
    totalFrames += r1.totalFrames;
    totalBytes += r1.sizeBytes;
    pngCount += CHUNKS.length;

    const rgk = generateAtlasChunks(`${id}_gk`, team.gkKit, '#efc098', '#332216');
    kits[`${id}_gk`] = rgk;
    totalFrames += rgk.totalFrames;
    totalBytes += rgk.sizeBytes;
    pngCount += CHUNKS.length;
  }

  const refMeta = generateAtlasChunks(
    'ref',
    {
      pattern: 'trim',
      primary: '#facc15',
      secondary: '#18181b',
      shorts: '#18181b',
      socks: '#18181b',
      sockTrim: '#facc15',
      boots: '#111827',
    },
    '#e5b38a',
    '#221c18'
  );
  kits.ref = refMeta;
  totalFrames += refMeta.totalFrames;
  totalBytes += refMeta.sizeBytes;
  pngCount += CHUNKS.length;

  totalFrames += generateBallPNG();
  totalFrames += generateCrowdPNG();
  generateGrassTilePNG();
  pngCount += 3;

  const manifest = {
    frameWidth: FRAME_W,
    frameHeight: FRAME_H,
    anchorX: ANCHOR_X,
    anchorY: ANCHOR_Y,
    directions: DIRS,
    atlasCols: ATLAS_COLS,
    totalFrames,
    pngCount,
    chunks: CHUNKS,
    anims: ANIMS,
    kits,
  };
  fs.writeFileSync(path.join(SPRITE_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`Extracted ${totalFrames} sprite frames across ${pngCount} PNGs (${(totalBytes / 1024).toFixed(1)} KB total) in ${Date.now() - t0}ms`);
}

// Unused import guard
void FORMATIONS;
void ANIM_NAMES;

generateAllAudio();
generateAllSprites();
