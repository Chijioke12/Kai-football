// Isometric Camera, Pre-Baked Stadium & Pitch Cache, and 3D Goal Renderer
export const CANVAS_W = 300;
export const CANVAS_H = 400;

export const PITCH_HALF_L = 52; // 104m total length (x: -52..+52)
export const PITCH_HALF_W = 34; // 68m total width  (y: -34..+34)
export const GOAL_HALF_W = 4.1;
export const GOAL_HEIGHT = 2.65;
export const GOAL_DEPTH = 2.2;
export const PENALTY_L = 16.5;
export const PENALTY_HALF_W = 19.5;
export const SIX_YARD_L = 5.5;
export const SIX_YARD_HALF_W = 9.2;
export const PENALTY_SPOT_DIST = 11;

const CACHE_W = 1440;
const CACHE_H = 900;
const CACHE_CX = 720;
const CACHE_CY = 460;
const CACHE_SCALE = 0.5; // Render pitch cache at 0.5x (1440x900 max) and upscale 2x for KaiOS RAM safety & J2ME crisp turf

export class IsometricCamera {
  constructor() {
    this.wx = 0;
    this.wy = 0;
    this.ppm = 16.0;
    this.theta = -0.44;
    this.cosT = Math.cos(this.theta);
    this.sinT = Math.sin(this.theta);
    this.squash = 0.55;
    this.zScale = 14.2;
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.shakeOx = 0;
    this.shakeOy = 0;
  }

  shake(mag = 3.5, dur = 0.25) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTime = Math.max(this.shakeTime, dur);
  }

  update(targetX, targetY, dt, snap = false) {
    const clampX = Math.max(-PITCH_HALF_L - 2, Math.min(PITCH_HALF_L + 2, targetX));
    const clampY = Math.max(-PITCH_HALF_W - 2, Math.min(PITCH_HALF_W + 2, targetY));
    if (snap) {
      this.wx = clampX;
      this.wy = clampY;
    } else {
      const k = 1 - Math.exp(-5.8 * dt);
      this.wx += (clampX - this.wx) * k;
      this.wy += (clampY - this.wy) * k;
    }
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.shakeOx = (Math.random() * 2 - 1) * this.shakeMag;
      this.shakeOy = (Math.random() * 2 - 1) * this.shakeMag;
      if (this.shakeTime === 0) {
        this.shakeMag = 0;
        this.shakeOx = 0;
        this.shakeOy = 0;
      }
    }
  }

  worldDeltaToScreen(dx, dy) {
    const rx = dx * this.cosT - dy * this.sinT;
    const ry = dx * this.sinT + dy * this.cosT;
    return {
      dx: rx * this.ppm,
      dy: ry * this.squash * this.ppm,
    };
  }

  worldToScreen(wx, wy, wz = 0) {
    const rx = (wx - this.wx) * this.cosT - (wy - this.wy) * this.sinT;
    const ry = (wx - this.wx) * this.sinT + (wy - this.wy) * this.cosT;
    return {
      x: CANVAS_W * 0.5 + rx * this.ppm + this.shakeOx,
      y: CANVAS_H * 0.52 + ry * this.squash * this.ppm - wz * this.zScale + this.shakeOy,
    };
  }

  depthOf(wx, wy) {
    return (wx - this.wx) * this.sinT + (wy - this.wy) * this.cosT;
  }
}

export class StadiumRenderer {
  constructor(sprites) {
    this.sprites = sprites;
    this.pitchCache = null;
    this.pitchCacheCrowdBaked = false;
    this.goalCaches = { left: null, right: null };
    this.crowdTime = 0;
    this.crowdExcitement = 0.25;
    this.netRipple = {
      left: { time: 0, wy: 0, wz: 1 },
      right: { time: 0, wy: 0, wz: 1 },
    };
    this.standAnchors = [];
  }

  triggerCrowdRoar(amount = 1.0) {
    this.crowdExcitement = Math.min(1.0, Math.max(this.crowdExcitement, amount));
  }

  triggerNetRipple(side, wy, wz) {
    this.netRipple[side] = { time: 0.75, wy, wz };
  }

  update(dt) {
    this.crowdTime += dt * (2.5 + this.crowdExcitement * 7.5);
    this.crowdExcitement = Math.max(0.22, this.crowdExcitement - dt * 0.28);
    if (this.netRipple.left.time > 0) this.netRipple.left.time = Math.max(0, this.netRipple.left.time - dt);
    if (this.netRipple.right.time > 0) this.netRipple.right.time = Math.max(0, this.netRipple.right.time - dt);
  }

  // Project relative to static cache center (cam at 0,0) scaled by CACHE_SCALE
  staticToCache(cam, wx, wy, wz = 0) {
    const rx = wx * cam.cosT - wy * cam.sinT;
    const ry = wx * cam.sinT + wy * cam.cosT;
    return {
      x: CACHE_CX + rx * cam.ppm * CACHE_SCALE,
      y: CACHE_CY + (ry * cam.squash * cam.ppm - wz * cam.zScale) * CACHE_SCALE,
    };
  }

  drawPolyStatic(ctx, cam, pts, fill, stroke = null, lw = 1) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = this.staticToCache(cam, pts[i][0], pts[i][1], pts[i][2] || 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  }

  drawLineStatic(ctx, cam, x1, y1, x2, y2, z1 = 0, z2 = 0, color = '#f1f6f1', lw = 1.6) {
    const p1 = this.staticToCache(cam, x1, y1, z1);
    const p2 = this.staticToCache(cam, x2, y2, z2);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  ensurePitchCache(cam) {
    if (this.pitchCache && (this.pitchCacheCrowdBaked || !this.sprites.crowdImg)) {
      return this.pitchCache;
    }

    const c = this.pitchCache || document.createElement('canvas');
    c.width = CACHE_W;
    c.height = CACHE_H;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = '#2d6812';
    ctx.fillRect(0, 0, CACHE_W, CACHE_H);

    const apronX = PITCH_HALF_L + 5.5;
    const apronY = PITCH_HALF_W + 4.8;

    this.drawPolyStatic(
      ctx,
      cam,
      [
        [-apronX, -apronY],
        [apronX, -apronY],
        [apronX, apronY],
        [-apronX, apronY],
      ],
      '#347714'
    );

    // 16 mowed turf bands
    const numStripes = 16;
    const stripeW = (PITCH_HALF_L * 2) / numStripes;
    for (let i = 0; i < numStripes; i++) {
      const x0 = -PITCH_HALF_L + i * stripeW;
      const x1 = x0 + stripeW;
      this.drawPolyStatic(
        ctx,
        cam,
        [
          [x0, -PITCH_HALF_W],
          [x1, -PITCH_HALF_W],
          [x1, PITCH_HALF_W],
          [x0, PITCH_HALF_W],
        ],
        i % 2 === 0 ? '#4aa31c' : '#3d8b15'
      );
    }

    // Grass grain tile baked ONCE into pitchCache!
    if (this.sprites.grassTileImg) {
      const pat = ctx.createPattern(this.sprites.grassTileImg, 'repeat');
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, CACHE_W, CACHE_H);
      }
    }

    // Stadium Perimeter Walls, Ad Boards & 3-Tier Crowd baked ONCE!
    this.standAnchors = [];
    const bakeStand = (x1, y1, x2, y2, nx, ny, adColors) => {
      this.drawPolyStatic(
        ctx,
        cam,
        [
          [x1, y1, 0],
          [x2, y2, 0],
          [x2 + nx * 13, y2 + ny * 13, 6.2],
          [x1 + nx * 13, y1 + ny * 13, 6.2],
        ],
        '#475569'
      );
      for (let tier = 1; tier <= 3; tier++) {
        const d = tier * 3.4;
        const z = tier * 1.65;
        this.drawLineStatic(ctx, cam, x1 + nx * d, y1 + ny * d, x2 + nx * d, y2 + ny * d, z, z, '#334155', 1.2);
      }

      const len = Math.hypot(x2 - x1, y2 - y1);
      const segs = Math.max(4, Math.round(len / 8));
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const sx0 = x1 + (x2 - x1) * t0;
        const sy0 = y1 + (y2 - y1) * t0;
        const sx1 = x1 + (x2 - x1) * t1;
        const sy1 = y1 + (y2 - y1) * t1;
        this.drawPolyStatic(
          ctx,
          cam,
          [
            [sx0, sy0, 0],
            [sx1, sy1, 0],
            [sx1, sy1, 1.45],
            [sx0, sy0, 1.45],
          ],
          adColors[s % adColors.length],
          '#0f172a',
          0.7
        );
      }

      if (this.sprites.crowdImg) {
        const fanStep = 2.4;
        const fanCount = Math.floor(len / fanStep);
        for (let tier = 0; tier < 3; tier++) {
          const dist = 2.3 + tier * 3.4;
          const z = 1.7 + tier * 1.65;
          for (let i = 0; i < fanCount; i++) {
            const frac = (i + 0.5) / fanCount;
            const fx = x1 + (x2 - x1) * frac + nx * dist;
            const fy = y1 + (y2 - y1) * frac + ny * dist;
            const sp = this.staticToCache(cam, fx, fy, z);
            const seed = (i * 17 + tier * 31) & 15;
            this.sprites.drawCrowdFan(ctx, seed, (i + tier) % 2 === 0 ? 0 : 1, sp.x, sp.y, 0.72);
            if ((i + tier) % 5 === 0) {
              this.standAnchors.push({ wx: fx, wy: fy, wz: z, seed });
            }
          }
        }
      }
    };

    const adA = ['#1e3a8a', '#2563eb', '#1e40af', '#0284c7'];
    const adB = ['#1e3a8a', '#0ea5e9', '#1d4ed8', '#334155'];
    bakeStand(-apronX, -apronY, apronX, -apronY, 0, -1, adA);
    bakeStand(apronX, -apronY, apronX, apronY, 1, 0, adB);
    bakeStand(-apronX, -apronY, -apronX, apronY, -1, 0, adB);

    // Pitch Lines
    const lineCol = '#f2f7f2';
    const lw = 1.25;

    this.drawPolyStatic(
      ctx,
      cam,
      [
        [-PITCH_HALF_L, -PITCH_HALF_W],
        [PITCH_HALF_L, -PITCH_HALF_W],
        [PITCH_HALF_L, PITCH_HALF_W],
        [-PITCH_HALF_L, PITCH_HALF_W],
      ],
      null,
      lineCol,
      lw
    );
    this.drawLineStatic(ctx, cam, 0, -PITCH_HALF_W, 0, PITCH_HALF_W, 0, 0, lineCol, lw);

    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const p = this.staticToCache(cam, Math.cos(a) * 9.15, Math.sin(a) * 9.15, 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = lw;
    ctx.stroke();

    const cs = this.staticToCache(cam, 0, 0, 0);
    ctx.fillStyle = lineCol;
    ctx.beginPath();
    ctx.ellipse(cs.x, cs.y, 2.5, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();

    [-1, 1].forEach((side) => {
      const gx = side * PITCH_HALF_L;
      const px = gx - side * PENALTY_L;
      const sx = gx - side * SIX_YARD_L;

      this.drawPolyStatic(
        ctx,
        cam,
        [
          [gx, -PENALTY_HALF_W],
          [px, -PENALTY_HALF_W],
          [px, PENALTY_HALF_W],
          [gx, PENALTY_HALF_W],
        ],
        null,
        lineCol,
        lw
      );
      this.drawPolyStatic(
        ctx,
        cam,
        [
          [gx, -SIX_YARD_HALF_W],
          [sx, -SIX_YARD_HALF_W],
          [sx, SIX_YARD_HALF_W],
          [gx, SIX_YARD_HALF_W],
        ],
        null,
        lineCol,
        lw
      );

      const spotX = gx - side * PENALTY_SPOT_DIST;
      const sp = this.staticToCache(cam, spotX, 0, 0);
      ctx.fillStyle = lineCol;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, 2.0, 1.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 14; i++) {
        const a = -0.95 + (i / 14) * 1.9;
        const ax = spotX - side * Math.cos(a) * 9.15;
        const ay = Math.sin(a) * 9.15;
        if ((side > 0 && ax <= px) || (side < 0 && ax >= px)) {
          const p = this.staticToCache(cam, ax, ay, 0);
          if (!started) {
            ctx.moveTo(p.x, p.y);
            started = true;
          } else ctx.lineTo(p.x, p.y);
        }
      }
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = lw;
      ctx.stroke();

      [-1, 1].forEach((cy) => {
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * (Math.PI / 2);
          const cx = gx - side * Math.cos(a) * 1.6;
          const wy = cy * PITCH_HALF_W - cy * Math.sin(a) * 1.6;
          const p = this.staticToCache(cam, cx, wy, 0);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      });
    });

    this.pitchCache = c;
    this.pitchCacheCrowdBaked = !!this.sprites.crowdImg;
    return c;
  }

  drawPitchAndStadium(ctx, cam) {
    const cache = this.ensurePitchCache(cam);

    const viewW = CANVAS_W * CACHE_SCALE;
    const viewH = CANVAS_H * CACHE_SCALE;
    const camCacheX = CACHE_CX + (cam.wx * cam.cosT - cam.wy * cam.sinT) * cam.ppm * CACHE_SCALE;
    const camCacheY = CACHE_CY + (cam.wx * cam.sinT + cam.wy * cam.cosT) * cam.squash * cam.ppm * CACHE_SCALE;
    const srcX = Math.round(camCacheX - viewW * 0.5 - cam.shakeOx * CACHE_SCALE);
    const srcY = Math.round(camCacheY - viewH * 0.52 - cam.shakeOy * CACHE_SCALE);

    // Draw 0.5x pitchCache scaled 2x to screen for zero extra KaiOS RAM & authentic J2ME turf pixels
    if (srcX >= 0 && srcY >= 0 && srcX + viewW <= CACHE_W && srcY + viewH <= CACHE_H) {
      ctx.drawImage(cache, srcX, srcY, viewW, viewH, 0, 0, CANVAS_W, CANVAS_H);
    } else {
      ctx.fillStyle = '#2d6812';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      const sx = Math.max(0, srcX);
      const sy = Math.max(0, srcY);
      const sw = Math.min(CACHE_W - sx, viewW - (sx - srcX));
      const sh = Math.min(CACHE_H - sy, viewH - (sy - srcY));
      if (sw > 0 && sh > 0) {
        ctx.drawImage(
          cache,
          sx,
          sy,
          sw,
          sh,
          Math.round((sx - srcX) / CACHE_SCALE),
          Math.round((sy - srcY) / CACHE_SCALE),
          Math.round(sw / CACHE_SCALE),
          Math.round(sh / CACHE_SCALE)
        );
      }
    }

    // Animated crowd excitement wave only during big moments
    if (this.crowdExcitement > 0.35 && this.sprites.crowdImg) {
      for (let i = 0; i < this.standAnchors.length; i++) {
        const a = this.standAnchors[i];
        const sp = cam.worldToScreen(a.wx, a.wy, a.wz);
        if (sp.x < -16 || sp.x > CANVAS_W + 16 || sp.y < -20 || sp.y > CANVAS_H + 22) continue;
        const frame = Math.floor(this.crowdTime + a.seed * 0.7) % 4;
        this.sprites.drawCrowdFan(ctx, a.seed, frame, sp.x, sp.y, 1.44);
      }
    }

    // 4 Corner Flags (only drawn if visible)
    const flagWaving = Math.sin(this.crowdTime * 1.4) * 2.2;
    const corners = [
      [-PITCH_HALF_L, -PITCH_HALF_W],
      [PITCH_HALF_L, -PITCH_HALF_W],
      [-PITCH_HALF_L, PITCH_HALF_W],
      [PITCH_HALF_L, PITCH_HALF_W],
    ];
    for (let i = 0; i < 4; i++) {
      const [fx, fy] = corners[i];
      const b = cam.worldToScreen(fx, fy, 0);
      if (b.x < -18 || b.x > CANVAS_W + 18 || b.y < -32 || b.y > CANVAS_H + 18) continue;
      const t = cam.worldToScreen(fx, fy, 1.3);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x + 9, t.y + 3 + flagWaving * 0.5);
      ctx.lineTo(t.x, t.y + 7);
      ctx.closePath();
      ctx.fill();
    }
  }

  ensureGoalCache(cam, side) {
    if (this.goalCaches[side]) return this.goalCaches[side];

    const isRight = side === 'right';
    const gx = isRight ? PITCH_HALF_L : -PITCH_HALF_L;
    const gw = 204;
    const gh = 148;
    const c = document.createElement('canvas');
    c.width = gw;
    c.height = gh;
    const gctx = c.getContext('2d');

    const anchorWorld = cam.worldToScreen(gx, 0, 0);
    const localCam = {
      worldToScreen: (wx, wy, wz = 0) => {
        const p = cam.worldToScreen(wx, wy, wz);
        return { x: p.x - anchorWorld.x + gw * 0.5, y: p.y - anchorWorld.y + gh * 0.65 };
      },
    };

    this.renderGoalGeometry(gctx, localCam, side, 0, 0, 0);
    const entry = { canvas: c, ox: gw * 0.5, oy: gh * 0.65 };
    this.goalCaches[side] = entry;
    return entry;
  }

  renderGoalGeometry(ctx, proj, side, ripAmp, ripWy, ripWz) {
    const isRight = side === 'right';
    const gx = isRight ? PITCH_HALF_L : -PITCH_HALF_L;
    const bx = gx + (isRight ? GOAL_DEPTH : -GOAL_DEPTH);
    const yTop = -GOAL_HALF_W;
    const yBot = GOAL_HALF_W;
    const h = GOAL_HEIGHT;

    const netPt = (wx, wy, wz) => {
      let rx = wx;
      if (ripAmp !== 0 && Math.abs(wx - bx) < 1.2) {
        const d = Math.hypot(wy - ripWy, wz - ripWz);
        const falloff = Math.max(0, 1 - d / 4.2);
        rx += (isRight ? 1 : -1) * ripAmp * falloff;
      }
      return proj.worldToScreen(rx, wy, wz);
    };

    const drawNetPanel = (p00, p10, p11, p01, cols, rows) => {
      const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      ctx.strokeStyle = 'rgba(240, 246, 252, 0.78)';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const top = lerp3(p00, p10, u);
        const bot = lerp3(p01, p11, u);
        const sTop = netPt(top[0], top[1], top[2]);
        const sBot = netPt(bot[0], bot[1], bot[2]);
        ctx.moveTo(sTop.x, sTop.y);
        ctx.lineTo(sBot.x, sBot.y);
      }
      for (let j = 0; j <= rows; j++) {
        const v = j / rows;
        const left = lerp3(p00, p01, v);
        const right = lerp3(p10, p11, v);
        const sLeft = netPt(left[0], left[1], left[2]);
        const sRight = netPt(right[0], right[1], right[2]);
        ctx.moveTo(sLeft.x, sLeft.y);
        ctx.lineTo(sRight.x, sRight.y);
      }
      ctx.stroke();
    };

    const backTopY = yTop + 0.3;
    const backBotY = yBot - 0.3;
    const backH = h * 0.92;

    drawNetPanel([bx, backTopY, backH], [bx, backBotY, backH], [bx, backBotY, 0], [bx, backTopY, 0], 16, 7);
    drawNetPanel([gx, yTop, h], [gx, yBot, h], [bx, backBotY, backH], [bx, backTopY, backH], 16, 6);
    drawNetPanel([gx, yTop, h], [bx, backTopY, backH], [bx, backTopY, 0], [gx, yTop, 0], 6, 7);
    drawNetPanel([gx, yBot, h], [bx, backBotY, backH], [bx, backBotY, 0], [gx, yBot, 0], 6, 7);

    const drawSeg = (x1, y1, z1, x2, y2, z2, col, lw) => {
      const p1 = proj.worldToScreen(x1, y1, z1);
      const p2 = proj.worldToScreen(x2, y2, z2);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.stroke();
    };

    drawSeg(bx, backTopY, 0, bx, backTopY, backH, '#cbd5e1', 2.2);
    drawSeg(bx, backBotY, 0, bx, backBotY, backH, '#cbd5e1', 2.2);
    drawSeg(bx, backTopY, backH, bx, backBotY, backH, '#cbd5e1', 2.2);
    drawSeg(gx, yTop, h, bx, backTopY, backH, '#cbd5e1', 2.2);
    drawSeg(gx, yBot, h, bx, backBotY, backH, '#cbd5e1', 2.2);

    const drawPost = (x1, y1, z1, x2, y2, z2) => {
      drawSeg(x1, y1, z1, x2, y2, z2, '#1e293b', 5.2);
      drawSeg(x1, y1, z1, x2, y2, z2, '#ffffff', 3.2);
    };
    drawPost(gx, yTop, 0, gx, yTop, h);
    drawPost(gx, yBot, 0, gx, yBot, h);
    drawPost(gx, yTop, h, gx, yBot, h);
  }

  drawGoal(ctx, cam, side) {
    const isRight = side === 'right';
    const gx = isRight ? PITCH_HALF_L : -PITCH_HALF_L;
    const pCheck = cam.worldToScreen(gx, 0, 0);
    if (pCheck.x < -150 || pCheck.x > CANVAS_W + 150 || pCheck.y < -120 || pCheck.y > CANVAS_H + 120) {
      return;
    }

    const ripple = this.netRipple[side];
    if (ripple.time > 0) {
      const ripAmp = Math.sin(ripple.time * 24) * ripple.time * 0.85;
      this.renderGoalGeometry(ctx, cam, side, ripAmp, ripple.wy, ripple.wz);
      return;
    }

    const cached = this.ensureGoalCache(cam, side);
    ctx.drawImage(cached.canvas, Math.round(pCheck.x - cached.ox), Math.round(pCheck.y - cached.oy));
  }
}
