// Authentic J2ME / KaiOS Portrait HUD, Menus, Controls Pages & Match Overlays
import { CANVAS_H, CANVAS_W, PITCH_HALF_L, PITCH_HALF_W } from './pitch.js';
import { FORMATIONS, TEAMS } from './teams.js';

// Crisp outlined bitmap-style text helper matching Screenshots 1-6
export function drawOutlinedText(ctx, text, x, y, size = 11, fill = '#ffffff', outline = '#090b0f', align = 'left', lw = 2.4) {
  ctx.font = `900 ${size}px "Courier New", monospace, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lw;
  ctx.strokeStyle = outline;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

const hudCache = {
  topKey: '',
  topCanvas: null,
  nameKey: '',
  nameCanvas: null,
};

function getTopBarCache(engine, clockStr, tag) {
  const hCode = engine.homeTeam.code;
  const aCode = engine.awayTeam.code;
  const scoreStr = `${engine.score[0]} - ${engine.score[1]}`;
  const key = `${hCode}|${scoreStr}|${aCode}|${clockStr}|${tag}|${engine.homeTeam.kit.primary}|${engine.awayTeam.kit.primary}`;
  if (hudCache.topKey === key && hudCache.topCanvas) return hudCache.topCanvas;

  const c = hudCache.topCanvas || document.createElement('canvas');
  c.width = CANVAS_W;
  c.height = 22;
  const g = c.getContext('2d');

  g.fillStyle = '#07090d';
  g.fillRect(0, 0, CANVAS_W, 22);

  g.fillStyle = '#f3f5f8';
  g.fillRect(0, 0, 50, 21);
  drawOutlinedText(g, hCode, 25, 11, 13, '#ffffff', '#090b0f', 'center', 2.8);

  g.fillStyle = '#0a0c10';
  g.fillRect(50, 0, 54, 21);
  drawOutlinedText(g, scoreStr, 77, 11, 13, '#ffffff', '#000000', 'center', 2.2);

  g.fillStyle = '#f3f5f8';
  g.fillRect(104, 0, 50, 21);
  drawOutlinedText(g, aCode, 129, 11, 13, '#ffffff', '#090b0f', 'center', 2.8);

  const redGrad = g.createLinearGradient(154, 0, 154, 21);
  redGrad.addColorStop(0, '#ef232a');
  redGrad.addColorStop(1, '#9e0f15');
  g.fillStyle = redGrad;
  g.fillRect(154, 0, 66, 21);
  drawOutlinedText(g, clockStr, 187, 11, 12, '#ffffff', '#090b0f', 'center', 2.5);

  g.fillStyle = engine.homeTeam.kit.primary;
  g.fillRect(228, 5, 10, 11);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1;
  g.strokeRect(228, 5, 10, 11);

  g.fillStyle = engine.awayTeam.kit.primary;
  g.fillRect(243, 5, 10, 11);
  g.strokeRect(243, 5, 10, 11);

  drawOutlinedText(g, tag, 278, 11, 10, '#cbd5e1', '#000000', 'center', 2.0);

  hudCache.topKey = key;
  hudCache.topCanvas = c;
  return c;
}

function getNameplateCache(name) {
  if (hudCache.nameKey === name && hudCache.nameCanvas) return hudCache.nameCanvas;

  const c = hudCache.nameCanvas || document.createElement('canvas');
  c.width = 138;
  c.height = 20;
  const g = c.getContext('2d');

  const barGrad = g.createLinearGradient(0, 1, 0, 18);
  barGrad.addColorStop(0, '#49c5ff');
  barGrad.addColorStop(1, '#1d8cd8');
  g.fillStyle = barGrad;
  g.fillRect(1, 1, 134, 17);
  g.strokeStyle = '#090b0f';
  g.lineWidth = 1.6;
  g.strokeRect(1, 1, 134, 17);
  drawOutlinedText(g, name, 68, 10, 11, '#ffffff', '#090b0f', 'center', 2.5);

  hudCache.nameKey = name;
  hudCache.nameCanvas = c;
  return c;
}

export function drawMatchHUD(ctx, engine) {
  // 1. Top Scoreboard Bar (cached — only re-rasterized when clock second or score changes!)
  const mins = Math.floor(engine.matchTimeSec / 60);
  const secs = Math.floor(engine.matchTimeSec % 60);
  const clockStr =
    engine.subMode === 'PENALTY_SHOOTOUT'
      ? `PEN ${engine.shootout.round}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const tag = engine.subMode === 'PENALTY_SHOOTOUT' ? 'PK' : `${engine.half}H`;

  ctx.drawImage(getTopBarCache(engine, clockStr, tag), 0, 0);

  // Penalty Shootout pips if in shootout mode
  if (engine.subMode === 'PENALTY_SHOOTOUT') {
    drawShootoutPips(ctx, engine);
  }

  // 2. Bottom-left Pause Icon + Blue Active Player Name Bar (cached!)
  ctx.fillStyle = '#090b0f';
  ctx.fillRect(5, 377, 5, 16);
  ctx.fillRect(12, 377, 5, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(6, 378, 3, 14);
  ctx.fillRect(13, 378, 3, 14);

  if (engine.controlled) {
    const p = engine.controlled;
    ctx.drawImage(getNameplateCache(p.name), 21, 376);

    // Thin stamina bar above nameplate
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(22, 372, 134, 4);
    ctx.fillStyle = p.stamina > 0.35 ? '#22c55e' : '#f59e0b';
    ctx.fillRect(23, 373, Math.round(132 * p.stamina), 2);
  }

  // Shot Power Gauge when charging 0 / Shoot
  if (engine.input.chargingShot) {
    const pw = engine.input.shotPower;
    ctx.fillStyle = 'rgba(9, 12, 18, 0.85)';
    ctx.fillRect(22, 358, 134, 10);
    const pGrad = ctx.createLinearGradient(23, 0, 155, 0);
    pGrad.addColorStop(0, '#22c55e');
    pGrad.addColorStop(0.6, '#facc15');
    pGrad.addColorStop(1, '#ef4444');
    ctx.fillStyle = pGrad;
    ctx.fillRect(23, 359, Math.round(132 * pw), 8);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(22, 358, 134, 10);
    drawOutlinedText(ctx, 'POWER', 89, 363, 8, '#ffffff', '#000000', 'center', 2.0);
  }

  // 3. Compact Mini-Radar (bottom-right)
  drawMiniRadar(ctx, engine);

  // 4. Match Event Banner (GOAL!, KICK OFF, FOUL, etc.)
  if (engine.bannerTimer > 0 && engine.bannerText) {
    const cy = 94;
    ctx.fillStyle = 'rgba(10, 14, 22, 0.84)';
    ctx.fillRect(24, cy - 22, CANVAS_W - 48, engine.bannerSub ? 46 : 32);
    ctx.strokeStyle = '#ff6a00';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, cy - 22, CANVAS_W - 48, engine.bannerSub ? 46 : 32);
    drawOutlinedText(ctx, engine.bannerText, CANVAS_W / 2, cy - 5, 18, '#fde047', '#090b0f', 'center', 3.4);
    if (engine.bannerSub) {
      drawOutlinedText(ctx, engine.bannerSub, CANVAS_W / 2, cy + 13, 10, '#ffffff', '#090b0f', 'center', 2.2);
    }
  }
}

function drawShootoutPips(ctx, engine) {
  const bx = 24;
  const by = 27;
  ctx.fillStyle = 'rgba(9, 12, 18, 0.78)';
  ctx.fillRect(bx, by, CANVAS_W - 48, 22);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1;
  ctx.strokeRect(bx, by, CANVAS_W - 48, 22);

  [0, 1].forEach((teamIdx) => {
    const code = teamIdx === 0 ? engine.homeTeam.code : engine.awayTeam.code;
    const xStart = teamIdx === 0 ? bx + 8 : CANVAS_W / 2 + 12;
    drawOutlinedText(ctx, code, xStart, by + 11, 9, '#ffffff', '#000000', 'left', 1.8);
    const res = engine.shootout.results[teamIdx];
    for (let i = 0; i < 5; i++) {
      const px = xStart + 34 + i * 13;
      const py = by + 11;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      if (i < res.length) {
        ctx.fillStyle = res[i] === 'O' ? '#22c55e' : '#ef4444';
      } else {
        ctx.fillStyle = '#334155';
      }
      ctx.fill();
      ctx.strokeStyle = '#090b0f';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  });
}

function drawMiniRadar(ctx, engine) {
  const rw = 64;
  const rh = 38;
  const rx = CANVAS_W - rw - 6;
  const ry = CANVAS_H - rh - 6;

  ctx.fillStyle = 'rgba(18, 52, 16, 0.74)';
  ctx.fillRect(rx, ry, rw, rh);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 1;
  ctx.strokeRect(rx, ry, rw, rh);

  // Center line
  ctx.beginPath();
  ctx.moveTo(rx + rw / 2, ry);
  ctx.lineTo(rx + rw / 2, ry + rh);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.stroke();

  const mapX = (wx) => rx + ((wx + PITCH_HALF_L) / (PITCH_HALF_L * 2)) * rw;
  const mapY = (wy) => ry + ((wy + PITCH_HALF_W) / (PITCH_HALF_W * 2)) * rh;

  for (const p of engine.players) {
    if (p.redCard) continue;
    const px = mapX(p.x);
    const py = mapY(p.y);
    ctx.fillStyle = p.team === 0 ? engine.homeTeam.kit.primary : engine.awayTeam.kit.primary;
    ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
    if (p === engine.controlled) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1;
      ctx.strokeRect(px - 2.5, py - 2.5, 5, 5);
    }
  }

  // Ball dot
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mapX(engine.ball.x) - 1.5, mapY(engine.ball.y) - 1.5, 3, 3);
}

// Shared Gameloft-inspired Menu Backdrop (matching Screenshots 2, 3, 6!)
function drawMenuBackdrop(ctx, title) {
  // Sage stone background
  ctx.fillStyle = '#ced2c2';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Diagonal white & orange racing stripes (exact aesthetic of Screenshots 2, 3, 6)
  ctx.fillStyle = '#ff6600';
  ctx.beginPath();
  ctx.moveTo(0, 145);
  ctx.lineTo(75, 0);
  ctx.lineTo(95, 0);
  ctx.lineTo(0, 185);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, 82);
  ctx.lineTo(42, 0);
  ctx.lineTo(66, 0);
  ctx.lineTo(0, 128);
  ctx.closePath();
  ctx.fill();

  // Bottom diagonal stripes
  ctx.fillStyle = '#ff6600';
  ctx.beginPath();
  ctx.moveTo(15, CANVAS_H);
  ctx.lineTo(62, 305);
  ctx.lineTo(78, 305);
  ctx.lineTo(31, CANVAS_H);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(212, CANVAS_H);
  ctx.lineTo(246, 330);
  ctx.lineTo(266, 330);
  ctx.lineTo(232, CANVAS_H);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ff6600';
  ctx.beginPath();
  ctx.moveTo(255, CANVAS_H);
  ctx.lineTo(278, 355);
  ctx.lineTo(290, 355);
  ctx.lineTo(267, CANVAS_H);
  ctx.closePath();
  ctx.fill();

  // Top metallic slate header bar
  const topGrad = ctx.createLinearGradient(0, 0, 0, 28);
  topGrad.addColorStop(0, '#5a636e');
  topGrad.addColorStop(0.5, '#434b54');
  topGrad.addColorStop(1, '#313840');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, CANVAS_W, 28);
  ctx.fillStyle = '#181c20';
  ctx.fillRect(0, 28, CANVAS_W, 2);
  drawOutlinedText(ctx, title, CANVAS_W / 2, 15, 13, '#ffffff', '#090b0f', 'center', 2.6);

  // Bottom dark grey bar
  ctx.fillStyle = '#4c4f52';
  ctx.fillRect(0, CANVAS_H - 26, CANVAS_W, 26);
}

function drawBackBadge(ctx) {
  // Red curved back arrow button at bottom-right (matching Screenshots 2, 3, 6)
  const bx = CANVAS_W - 36;
  const by = CANVAS_H - 29;
  const bw = 32;
  const bh = 25;
  const r = 5;
  ctx.fillStyle = '#ef1c24';
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(bx + r, by);
  ctx.lineTo(bx + bw - r, by);
  ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
  ctx.lineTo(bx + bw, by + bh - r);
  ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
  ctx.lineTo(bx + r, by + bh);
  ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
  ctx.lineTo(bx, by + r);
  ctx.quadraticCurveTo(bx, by, bx + r, by);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp white U-turn arrow
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#090b0f';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(bx + 7, by + 11);
  ctx.lineTo(bx + 15, by + 5);
  ctx.lineTo(bx + 15, by + 9);
  ctx.lineTo(bx + 22, by + 9);
  ctx.arc(bx + 22, by + 14, 5, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(bx + 14, by + 19);
  ctx.lineTo(bx + 14, by + 15);
  ctx.lineTo(bx + 21, by + 15);
  ctx.arc(bx + 21, by + 13.5, 1.5, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(bx + 15, by + 13);
  ctx.lineTo(bx + 15, by + 17);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

export function drawPreloadScreen(ctx, prog) {
  drawMenuBackdrop(ctx, 'LOADING ASSETS');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(18, 118, CANVAS_W - 36, 174);
  ctx.strokeStyle = '#090b0f';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(18, 118, CANVAS_W - 36, 174);

  drawOutlinedText(ctx, 'REAL PRO FOOTBALL 11', CANVAS_W / 2, 146, 14, '#ff6a00', '#090b0f', 'center', 2.8);
  drawOutlinedText(ctx, 'PRELOADING PNG & OGG...', CANVAS_W / 2, 174, 10, '#ffffff', '#090b0f', 'center', 2.2);

  const totalItems = Math.max(1, prog.spritesTotal + prog.audioTotal);
  const loadedItems = prog.spritesLoaded + prog.audioLoaded;
  const pct = Math.min(1, loadedItems / totalItems);

  // Progress Bar
  const bx = 36;
  const by = 196;
  const bw = CANVAS_W - 72;
  const bh = 18;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(bx + 2, by + 2, Math.round((bw - 4) * pct), bh - 4);
  ctx.strokeStyle = '#090b0f';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bx, by, bw, bh);
  drawOutlinedText(ctx, `${Math.round(pct * 100)}%`, CANVAS_W / 2, by + 9, 10, '#ffffff', '#090b0f', 'center', 2.2);

  drawOutlinedText(
    ctx,
    `SPRITES: ${prog.spritesLoaded}/${prog.spritesTotal} PNG`,
    CANVAS_W / 2,
    234,
    10,
    '#ffffff',
    '#090b0f',
    'center',
    2.0
  );
  drawOutlinedText(
    ctx,
    `${prog.framesLoaded.toLocaleString()} FRAMES · AUDIO ${prog.audioLoaded}/${prog.audioTotal} OGG`,
    CANVAS_W / 2,
    254,
    9,
    '#fde047',
    '#090b0f',
    'center',
    2.0
  );
}

export function drawTitleScreen(ctx, menuState, sprites, animClock) {
  // Dynamic green turf + stadium splash top
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Mowed pitch stripes backdrop
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3e8d14' : '#489f19';
    ctx.fillRect(0, i * 40, CANVAS_W, 40);
  }

  // Diagonal dark sports overlay
  ctx.fillStyle = 'rgba(11, 17, 26, 0.76)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Diagonal orange & white stripes across top-left
  ctx.fillStyle = '#ff5a1f';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(130, 0);
  ctx.lineTo(0, 125);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(140, 0);
  ctx.lineTo(162, 0);
  ctx.lineTo(0, 155);
  ctx.lineTo(0, 134);
  ctx.closePath();
  ctx.fill();

  // Animated toy players sparring on title screen!
  const fIdx = Math.floor(animClock * 16) % 12;
  sprites.drawPlayer(ctx, 'home_0', 'sprint', fIdx, 7, 102, 146, 1.45);
  sprites.drawPlayer(ctx, 'away_0', 'run', fIdx, 1, 200, 146, 1.45);
  sprites.drawBall(ctx, 150, 144 + Math.abs(Math.sin(animClock * 5)) * -6, animClock * 18, 1.15);

  // Bold Title Lockup
  drawOutlinedText(ctx, 'REAL PRO', CANVAS_W / 2, 46, 26, '#ffffff', '#090b0f', 'center', 4.0);
  drawOutlinedText(ctx, 'FOOTBALL 11', CANVAS_W / 2, 74, 24, '#ff6a00', '#090b0f', 'center', 4.0);
  drawOutlinedText(ctx, 'KAI EDITION · 11v11', CANVAS_W / 2, 95, 10, '#e2e8f0', '#090b0f', 'center', 2.2);

  // Menu Buttons
  const items = menuState.titleItems;
  const startY = 186;
  const rowH = 34;

  items.forEach((item, idx) => {
    const sel = idx === menuState.titleIndex;
    const y = startY + idx * rowH;
    const bx = 34;
    const bw = CANVAS_W - 68;

    ctx.fillStyle = sel ? '#ff5a1f' : '#1e293b';
    ctx.fillRect(bx, y, bw, 28);
    ctx.strokeStyle = sel ? '#ffffff' : '#475569';
    ctx.lineWidth = sel ? 2 : 1.2;
    ctx.strokeRect(bx, y, bw, 28);

    drawOutlinedText(
      ctx,
      item.label,
      CANVAS_W / 2,
      y + 14,
      12,
      '#ffffff',
      '#090b0f',
      'center',
      2.4
    );
  });

  // Footer navigation hint
  drawOutlinedText(ctx, 'D-PAD: SELECT   5/OK: START', CANVAS_W / 2, 382, 9, '#cbd5e1', '#090b0f', 'center', 2.0);
}

export function drawControlsScreen(ctx, pageIndex) {
  drawMenuBackdrop(ctx, 'CONTROLS');

  // Crisp White Centered Box (exact match to Screenshots 2, 3, 6)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(14, 100, CANVAS_W - 28, 212);
  ctx.strokeStyle = '#090b0f';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(14, 100, CANVAS_W - 28, 212);

  const pages = [
    [
      ['PRESS RUN KEY TWICE: SPRINT'],
      ['PRESS 5: PASS/PRESS THE BALL', 'HANDLER'],
      ['QUICKLY PRESS 5 TWICE FOR A', 'ONE-TWO.'],
    ],
    [
      ['PRESS #: LONG PASS/SWITCH', 'PLAYERS'],
      ['PRESS *: FEINT/PRESS SUPPORT'],
      ['PRESS 0: SHOOT/TACKLE/SHOOT', 'PENALTY KICK'],
      ['PRESS 4/6: GK SAVE PENALTY.'],
    ],
    [
      ['PENALTY KICK'],
      ['PRESS 4/6: GK SAVE PENALTY.'],
      ['YOU CAN ALSO USE THE D-PAD', 'TO PLAY.'],
    ],
  ];

  const blocks = pages[pageIndex % pages.length];
  let curY = blocks.length === 4 ? 132 : 148;
  const blockGap = blocks.length === 4 ? 46 : 56;

  blocks.forEach((lines) => {
    lines.forEach((line, li) => {
      drawOutlinedText(ctx, line, CANVAS_W / 2, curY + li * 15, 11, '#ffffff', '#090b0f', 'center', 2.6);
    });
    curY += blockGap;
  });

  // Page dots & Left/Right prompt
  drawOutlinedText(ctx, `< PAGE ${pageIndex + 1}/3 >`, CANVAS_W / 2, 336, 10, '#1e293b', '#ffffff', 'center', 2.0);
  drawOutlinedText(ctx, 'LEFT/RIGHT: PAGE   BACK: MENU', 12, CANVAS_H - 13, 9, '#ffffff', '#090b0f', 'left', 2.0);
  drawBackBadge(ctx);
}

export function drawTeamSelectScreen(ctx, setup, sprites, animClock) {
  drawMenuBackdrop(ctx, 'MATCH SETUP');

  const home = TEAMS[setup.homeIdx];
  const away = TEAMS[setup.awayIdx];

  // Main white panel
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(14, 42, CANVAS_W - 28, 306);
  ctx.strokeStyle = '#090b0f';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(14, 42, CANVAS_W - 28, 306);

  // Live preview sprites of Home & Away
  const f = Math.floor(animClock * 10) % 6;
  sprites.drawPlayer(ctx, 'home_0', 'idle', f, 7, 82, 118, 1.15);
  sprites.drawPlayer(ctx, 'away_0', 'idle', f, 1, 218, 118, 1.15);
  drawOutlinedText(ctx, 'VS', CANVAS_W / 2, 92, 14, '#ff5a1f', '#090b0f', 'center', 2.8);

  const formKeys = Object.keys(FORMATIONS);
  const rows = [
    { label: 'HOME TEAM', val: `< ${home.code} (${home.rating}) >` },
    { label: 'AWAY TEAM', val: `< ${away.code} (${away.rating}) >` },
    { label: 'FORMATION', val: `< ${setup.formation} >` },
    { label: 'DURATION', val: `< ${setup.durationMin} MIN >` },
    { label: 'DIFFICULTY', val: `< ${setup.difficulty} >` },
    { label: 'KICK OFF!', val: 'START MATCH', isAction: true },
  ];

  rows.forEach((r, idx) => {
    const sel = idx === setup.cursor;
    const y = 136 + idx * 33;
    ctx.fillStyle = r.isAction ? (sel ? '#ff5a1f' : '#15803d') : sel ? '#e0f2fe' : '#f1f5f9';
    ctx.fillRect(24, y, CANVAS_W - 48, 27);
    ctx.strokeStyle = sel ? '#0284c7' : '#cbd5e1';
    ctx.lineWidth = sel ? 2 : 1;
    ctx.strokeRect(24, y, CANVAS_W - 48, 27);

    if (r.isAction) {
      drawOutlinedText(ctx, r.val, CANVAS_W / 2, y + 14, 12, '#ffffff', '#090b0f', 'center', 2.5);
    } else {
      drawOutlinedText(ctx, r.label, 32, y + 14, 10, '#ffffff', '#090b0f', 'left', 2.2);
      drawOutlinedText(ctx, r.val, CANVAS_W - 32, y + 14, 10, '#fde047', '#090b0f', 'right', 2.2);
    }
  });

  // Note: formKeys used by main.js
  void formKeys;
  drawOutlinedText(ctx, 'UP/DOWN: ROW   LEFT/RIGHT: CHANGE', 12, CANVAS_H - 13, 9, '#ffffff', '#090b0f', 'left', 2.0);
  drawBackBadge(ctx);
}

export function drawPauseOrSummaryOverlay(ctx, engine, mode, cursor) {
  ctx.fillStyle = 'rgba(8, 12, 18, 0.82)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const boxW = CANVAS_W - 36;
  const boxX = 18;

  if (mode === 'PAUSE') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(boxX, 82, boxW, 224);
    ctx.strokeStyle = '#090b0f';
    ctx.lineWidth = 2;
    ctx.strokeRect(boxX, 82, boxW, 224);

    ctx.fillStyle = '#334155';
    ctx.fillRect(boxX, 82, boxW, 30);
    drawOutlinedText(ctx, 'MATCH PAUSED', CANVAS_W / 2, 97, 13, '#ffffff', '#090b0f', 'center', 2.5);

    const opts = ['RESUME', 'CONTROLS', 'RESTART MATCH', 'MAIN MENU'];
    opts.forEach((lbl, idx) => {
      const sel = idx === cursor;
      const y = 126 + idx * 42;
      ctx.fillStyle = sel ? '#ff5a1f' : '#e2e8f0';
      ctx.fillRect(boxX + 18, y, boxW - 36, 32);
      ctx.strokeStyle = '#090b0f';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(boxX + 18, y, boxW - 36, 32);
      drawOutlinedText(ctx, lbl, CANVAS_W / 2, y + 16, 11, '#ffffff', '#090b0f', 'center', 2.4);
    });
  } else {
    // HALFTIME or FULLTIME summary
    const isHalf = mode === 'HALFTIME';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(boxX, 46, boxW, 298);
    ctx.strokeStyle = '#090b0f';
    ctx.lineWidth = 2;
    ctx.strokeRect(boxX, 46, boxW, 298);

    ctx.fillStyle = isHalf ? '#0284c7' : '#dc2626';
    ctx.fillRect(boxX, 46, boxW, 32);
    drawOutlinedText(ctx, isHalf ? 'HALF TIME' : 'FULL TIME', CANVAS_W / 2, 62, 14, '#ffffff', '#090b0f', 'center', 2.8);

    // Big Scoreline
    drawOutlinedText(
      ctx,
      `${engine.homeTeam.code}  ${engine.score[0]} - ${engine.score[1]}  ${engine.awayTeam.code}`,
      CANVAS_W / 2,
      102,
      16,
      '#fde047',
      '#090b0f',
      'center',
      3.0
    );

    const totPoss = engine.stats.possessionTicks[0] + engine.stats.possessionTicks[1];
    const p0 = Math.round((engine.stats.possessionTicks[0] / totPoss) * 100);
    const p1 = 100 - p0;

    const statRows = [
      ['POSSESSION', `${p0}%`, `${p1}%`],
      ['SHOTS', `${engine.stats.shots[0]}`, `${engine.stats.shots[1]}`],
      ['ON TARGET', `${engine.stats.onTarget[0]}`, `${engine.stats.onTarget[1]}`],
      ['CORNERS', `${engine.stats.corners[0]}`, `${engine.stats.corners[1]}`],
      ['FOULS', `${engine.stats.fouls[0]}`, `${engine.stats.fouls[1]}`],
    ];

    statRows.forEach((row, i) => {
      const y = 134 + i * 24;
      ctx.fillStyle = i % 2 === 0 ? '#f1f5f9' : '#e2e8f0';
      ctx.fillRect(boxX + 12, y, boxW - 24, 21);
      drawOutlinedText(ctx, row[1], boxX + 26, y + 11, 10, '#ffffff', '#090b0f', 'left', 2.0);
      drawOutlinedText(ctx, row[0], CANVAS_W / 2, y + 11, 10, '#1e293b', '#ffffff', 'center', 2.0);
      drawOutlinedText(ctx, row[2], boxX + boxW - 26, y + 11, 10, '#ffffff', '#090b0f', 'right', 2.0);
    });

    const btnLabel = isHalf ? 'START 2ND HALF' : 'PLAY AGAIN';
    const btns = isHalf ? [btnLabel] : [btnLabel, 'MAIN MENU'];
    btns.forEach((lbl, idx) => {
      const sel = idx === cursor;
      const y = 264 + idx * 36;
      ctx.fillStyle = sel ? '#ff5a1f' : '#334155';
      ctx.fillRect(boxX + 22, y, boxW - 44, 30);
      ctx.strokeStyle = '#090b0f';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(boxX + 22, y, boxW - 44, 30);
      drawOutlinedText(ctx, lbl, CANVAS_W / 2, y + 15, 11, '#ffffff', '#090b0f', 'center', 2.4);
    });
  }
}
