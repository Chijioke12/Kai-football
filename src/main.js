import './index.css';
import { sound } from './audio.js';
import { FootballEngine } from './engine.js';
import { CANVAS_H, CANVAS_W } from './pitch.js';
import { SpriteManager } from './sprites.js';
import { FORMATIONS, TEAMS } from './teams.js';
import {
  drawControlsScreen,
  drawMatchHUD,
  drawPauseOrSummaryOverlay,
  drawPreloadScreen,
  drawTeamSelectScreen,
  drawTitleScreen,
} from './ui.js';

const appEl = document.getElementById('app');

appEl.innerHTML = `
  <div class="kai-shell" id="kai-shell">
    <div class="kai-top-strip">
      <div class="kai-brand">
        <span class="kai-speaker"></span>
        <span>KAI PRO 11</span>
      </div>
      <div class="kai-top-actions">
        <button class="kai-mini-btn" id="btn-sound" type="button">SFX: ON</button>
        <button class="kai-mini-btn" id="btn-view" type="button">FULL</button>
      </div>
    </div>

    <div class="screen-bezel">
      <div class="game-canvas-wrap">
        <canvas id="game-canvas" width="${CANVAS_W}" height="${CANVAS_H}"></canvas>
      </div>
    </div>

    <div class="kai-softkeys">
      <button class="soft-btn" id="soft-left" type="button">SOUND</button>
      <button class="soft-btn soft-center" id="soft-center" type="button">OK</button>
      <button class="soft-btn" id="soft-right" type="button">BACK</button>
    </div>

    <div class="kai-keypad">
      <div class="dpad" id="dpad">
        <button class="dpad-btn dpad-up" data-dir="up" type="button">&#9650;</button>
        <button class="dpad-btn dpad-down" data-dir="down" type="button">&#9660;</button>
        <button class="dpad-btn dpad-left" data-dir="left" type="button">&#9664;</button>
        <button class="dpad-btn dpad-right" data-dir="right" type="button">&#9654;</button>
        <button class="dpad-btn dpad-ok" data-key="5" type="button">OK</button>
      </div>

      <div class="numgrid">
        <button class="num-btn" data-key="1" type="button"><span class="k-main">1</span><span class="k-sub">NW</span></button>
        <button class="num-btn" data-key="2" type="button"><span class="k-main">2</span><span class="k-sub">UP</span></button>
        <button class="num-btn" data-key="3" type="button"><span class="k-main">3</span><span class="k-sub">NE</span></button>

        <button class="num-btn" data-key="4" type="button"><span class="k-main">4</span><span class="k-sub">GK L</span></button>
        <button class="num-btn k-pass k-action" data-key="5" type="button"><span class="k-main">5</span><span class="k-sub">PASS</span></button>
        <button class="num-btn" data-key="6" type="button"><span class="k-main">6</span><span class="k-sub">GK R</span></button>

        <button class="num-btn" data-key="7" type="button"><span class="k-main">7</span><span class="k-sub">SW</span></button>
        <button class="num-btn" data-key="8" type="button"><span class="k-main">8</span><span class="k-sub">DN</span></button>
        <button class="num-btn" data-key="9" type="button"><span class="k-main">9</span><span class="k-sub">SE</span></button>

        <button class="num-btn k-action" data-key="*" type="button"><span class="k-main">*</span><span class="k-sub">FEINT</span></button>
        <button class="num-btn k-shoot k-action" data-key="0" type="button"><span class="k-main">0</span><span class="k-sub">SHOOT</span></button>
        <button class="num-btn k-action" data-key="#" type="button"><span class="k-main">#</span><span class="k-sub">LONG</span></button>
      </div>
    </div>

    <div class="key-hint-bar">
      Arrows/WASD/2468: Move &middot; Shift: Sprint &middot; 5/Space: Pass (x2 1-2) &middot; 0/F: Shoot/Tackle &middot; *: Feint &middot; #: Long/Switch
    </div>
  </div>
`;

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const shellEl = document.getElementById('kai-shell');
const btnSound = document.getElementById('btn-sound');
const btnView = document.getElementById('btn-view');
const softLeft = document.getElementById('soft-left');
const softCenter = document.getElementById('soft-center');
const softRight = document.getElementById('soft-right');

// Initialize SpriteManager for preloaded PNG atlases
const sprites = new SpriteManager();
let spritesReady = false;

const engine = new FootballEngine(sprites, () => {
  // Match finished callback
  summaryCursor = 0;
});

function ensureSpritesBaked() {
  if (!spritesReady && sprites.images.size > 0) {
    sprites.bakeMatchSprites(TEAMS[setupState.homeIdx], TEAMS[setupState.awayIdx]);
    spritesReady = true;
  }
}

// Top-level Screen State Machine
let screen = 'LOADING'; // LOADING | TITLE | SETUP | CONTROLS | MATCH | PAUSE
const preloadProgress = {
  spritesLoaded: 0,
  spritesTotal: sprites.getAssetList().length,
  framesLoaded: 0,
  audioLoaded: 0,
  audioTotal: 13,
};
let controlsReturnTo = 'TITLE';
let controlsPage = 0;
let pauseCursor = 0;
let summaryCursor = 0;
let soundMuted = false;

const setupState = {
  homeIdx: 0, // LON
  awayIdx: 1, // LIV
  formation: '4-4-2',
  durationMin: 3,
  difficulty: 'PRO',
  cursor: 0,
};

const menuState = {
  titleIndex: 0,
  titleItems: [
    { id: 'KICKOFF', label: 'KICK OFF (11v11)' },
    { id: 'PENALTY', label: 'PENALTY SHOOTOUT' },
    { id: 'SETUP', label: 'TEAMS & TACTICS' },
    { id: 'CONTROLS', label: 'CONTROLS' },
    { id: 'SOUND', label: 'SOUND: ON' },
  ],
};

function updateSoftkeyLabels() {
  if (screen === 'MATCH') {
    if (engine.state === 'HALFTIME' || engine.state === 'FULLTIME') {
      softLeft.textContent = 'MENU';
      softCenter.textContent = 'SELECT';
      softRight.textContent = 'MAIN';
    } else {
      softLeft.textContent = 'PAUSE';
      softCenter.textContent = 'PASS (5)';
      softRight.textContent = 'SHOOT (0)';
    }
  } else if (screen === 'PAUSE') {
    softLeft.textContent = 'RESUME';
    softCenter.textContent = 'OK';
    softRight.textContent = 'BACK';
  } else if (screen === 'CONTROLS') {
    softLeft.textContent = 'PREV';
    softCenter.textContent = 'NEXT';
    softRight.textContent = 'BACK';
  } else if (screen === 'SETUP') {
    softLeft.textContent = 'PLAY';
    softCenter.textContent = 'CHANGE';
    softRight.textContent = 'BACK';
  } else {
    softLeft.textContent = soundMuted ? 'SFX OFF' : 'SFX ON';
    softCenter.textContent = 'SELECT';
    softRight.textContent = 'HELP';
  }
}

function toggleSound() {
  soundMuted = !soundMuted;
  sound.setMuted(soundMuted);
  btnSound.textContent = soundMuted ? 'SFX: OFF' : 'SFX: ON';
  menuState.titleItems[4].label = soundMuted ? 'SOUND: OFF' : 'SOUND: ON';
  if (!soundMuted) sound.playConfirm();
  updateSoftkeyLabels();
}

btnSound.addEventListener('click', toggleSound);
btnView.addEventListener('click', () => {
  const isFull = shellEl.classList.toggle('fullscreen-mode');
  btnView.textContent = isFull ? 'PHONE' : 'FULL';
});

function launchMatch(mode = 'MATCH') {
  const home = TEAMS[setupState.homeIdx];
  const away = TEAMS[setupState.awayIdx === setupState.homeIdx ? (setupState.awayIdx + 1) % TEAMS.length : setupState.awayIdx];
  engine.startMatch(home, away, {
    durationSec: setupState.durationMin * 60,
    difficulty: setupState.difficulty,
    homeFormation: setupState.formation,
    awayFormation: away.formation,
    mode,
  });
  screen = 'MATCH';
  updateSoftkeyLabels();
}

// Menu & Navigation Handler
function handleMenuNav(dir) {
  sound.ensureCtx();
  if (screen === 'TITLE') {
    if (dir === 'up') {
      menuState.titleIndex = (menuState.titleIndex - 1 + menuState.titleItems.length) % menuState.titleItems.length;
      sound.playBlip();
    } else if (dir === 'down') {
      menuState.titleIndex = (menuState.titleIndex + 1) % menuState.titleItems.length;
      sound.playBlip();
    } else if (dir === 'ok') {
      const item = menuState.titleItems[menuState.titleIndex];
      sound.playConfirm();
      if (item.id === 'KICKOFF') launchMatch('MATCH');
      else if (item.id === 'PENALTY') launchMatch('PENALTY');
      else if (item.id === 'SETUP') {
        setupState.cursor = 0;
        screen = 'SETUP';
      } else if (item.id === 'CONTROLS') {
        controlsReturnTo = 'TITLE';
        controlsPage = 0;
        screen = 'CONTROLS';
      } else if (item.id === 'SOUND') {
        toggleSound();
      }
    }
  } else if (screen === 'CONTROLS') {
    if (dir === 'left') {
      controlsPage = (controlsPage + 2) % 3;
      sound.playBlip();
    } else if (dir === 'right' || dir === 'ok') {
      controlsPage = (controlsPage + 1) % 3;
      sound.playBlip();
    } else if (dir === 'back') {
      sound.playBack();
      screen = controlsReturnTo;
    }
  } else if (screen === 'SETUP') {
    const formKeys = Object.keys(FORMATIONS);
    const diffs = ['AMATEUR', 'PRO', 'WORLD'];
    const durs = [2, 3, 5];

    if (dir === 'up') {
      setupState.cursor = (setupState.cursor + 5) % 6;
      sound.playBlip();
    } else if (dir === 'down') {
      setupState.cursor = (setupState.cursor + 1) % 6;
      sound.playBlip();
    } else if (dir === 'left' || dir === 'right') {
      const step = dir === 'right' ? 1 : -1;
      sound.playBlip();
      if (setupState.cursor === 0) {
        setupState.homeIdx = (setupState.homeIdx + step + TEAMS.length) % TEAMS.length;
        sprites.bakeMatchSprites(TEAMS[setupState.homeIdx], TEAMS[setupState.awayIdx]);
      } else if (setupState.cursor === 1) {
        setupState.awayIdx = (setupState.awayIdx + step + TEAMS.length) % TEAMS.length;
        sprites.bakeMatchSprites(TEAMS[setupState.homeIdx], TEAMS[setupState.awayIdx]);
      } else if (setupState.cursor === 2) {
        const fi = formKeys.indexOf(setupState.formation);
        setupState.formation = formKeys[(fi + step + formKeys.length) % formKeys.length];
      } else if (setupState.cursor === 3) {
        const di = durs.indexOf(setupState.durationMin);
        setupState.durationMin = durs[(di + step + durs.length) % durs.length];
      } else if (setupState.cursor === 4) {
        const dfi = diffs.indexOf(setupState.difficulty);
        setupState.difficulty = diffs[(dfi + step + diffs.length) % diffs.length];
      }
    } else if (dir === 'ok') {
      if (setupState.cursor === 5) {
        sound.playConfirm();
        launchMatch('MATCH');
      } else {
        handleMenuNav('right');
      }
    } else if (dir === 'back') {
      sound.playBack();
      screen = 'TITLE';
    }
  } else if (screen === 'PAUSE') {
    if (dir === 'up') {
      pauseCursor = (pauseCursor + 3) % 4;
      sound.playBlip();
    } else if (dir === 'down') {
      pauseCursor = (pauseCursor + 1) % 4;
      sound.playBlip();
    } else if (dir === 'ok') {
      sound.playConfirm();
      if (pauseCursor === 0) screen = 'MATCH';
      else if (pauseCursor === 1) {
        controlsReturnTo = 'PAUSE';
        controlsPage = 0;
        screen = 'CONTROLS';
      } else if (pauseCursor === 2) {
        launchMatch(engine.subMode === 'PENALTY_SHOOTOUT' ? 'PENALTY' : 'MATCH');
      } else if (pauseCursor === 3) {
        screen = 'TITLE';
      }
    } else if (dir === 'back') {
      sound.playBack();
      screen = 'MATCH';
    }
  } else if (screen === 'MATCH' && (engine.state === 'HALFTIME' || engine.state === 'FULLTIME')) {
    const count = engine.state === 'HALFTIME' ? 1 : 2;
    if (dir === 'up' || dir === 'down') {
      summaryCursor = (summaryCursor + 1) % count;
      sound.playBlip();
    } else if (dir === 'ok') {
      sound.playConfirm();
      if (engine.state === 'HALFTIME') {
        engine.resumeSecondHalf();
      } else if (summaryCursor === 0) {
        launchMatch(engine.subMode === 'PENALTY_SHOOTOUT' ? 'PENALTY' : 'MATCH');
      } else {
        screen = 'TITLE';
      }
    } else if (dir === 'back') {
      sound.playBack();
      screen = 'TITLE';
    }
  }
  updateSoftkeyLabels();
}

// Track live movement keys
const heldKeys = new Set();

function syncMovementFromKeys() {
  let dx = 0;
  let dy = 0;
  let dirTag = '';

  if (heldKeys.has('ArrowUp') || heldKeys.has('w') || heldKeys.has('W') || heldKeys.has('2')) {
    dy -= 1;
    dirTag += 'U';
  }
  if (heldKeys.has('ArrowDown') || heldKeys.has('s') || heldKeys.has('S') || heldKeys.has('8')) {
    dy += 1;
    dirTag += 'D';
  }
  if (heldKeys.has('ArrowLeft') || heldKeys.has('a') || heldKeys.has('A') || heldKeys.has('4')) {
    dx -= 1;
    dirTag += 'L';
  }
  if (heldKeys.has('ArrowRight') || heldKeys.has('d') || heldKeys.has('D') || heldKeys.has('6')) {
    dx += 1;
    dirTag += 'R';
  }
  if (heldKeys.has('1')) {
    dx -= 1;
    dy -= 1;
    dirTag += '1';
  }
  if (heldKeys.has('3')) {
    dx += 1;
    dy -= 1;
    dirTag += '3';
  }
  if (heldKeys.has('7')) {
    dx -= 1;
    dy += 1;
    dirTag += '7';
  }
  if (heldKeys.has('9')) {
    dx += 1;
    dy += 1;
    dirTag += '9';
  }

  const sprint = heldKeys.has('Shift');
  engine.setMoveVector(dx, dy, sprint, dirTag);
}

function handleLogicalKeyDown(key, repeat = false) {
  sound.ensureCtx();
  if (repeat && screen !== 'MATCH') return;

  // Global Pause / Softkeys
  if (key === 'Escape' || key === 'SoftLeft' || key === 'p' || key === 'P') {
    if (screen === 'MATCH' && engine.state !== 'HALFTIME' && engine.state !== 'FULLTIME') {
      pauseCursor = 0;
      screen = 'PAUSE';
      sound.playConfirm();
      updateSoftkeyLabels();
      return;
    }
    if (screen === 'PAUSE') {
      screen = 'MATCH';
      sound.playBack();
      updateSoftkeyLabels();
      return;
    }
  }

  if (key === 'SoftRight' || key === 'Backspace') {
    if (screen === 'TITLE') {
      controlsReturnTo = 'TITLE';
      controlsPage = 0;
      screen = 'CONTROLS';
      sound.playConfirm();
      updateSoftkeyLabels();
      return;
    }
    if (screen !== 'MATCH') {
      handleMenuNav('back');
      return;
    }
  }

  // Menus & Summary screens
  if (screen !== 'MATCH' || engine.state === 'HALFTIME' || engine.state === 'FULLTIME') {
    if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === '2') handleMenuNav('up');
    else if (key === 'ArrowDown' || key === 's' || key === 'S' || key === '8') handleMenuNav('down');
    else if (key === 'ArrowLeft' || key === 'a' || key === 'A' || key === '4') handleMenuNav('left');
    else if (key === 'ArrowRight' || key === 'd' || key === 'D' || key === '6') handleMenuNav('right');
    else if (key === 'Enter' || key === '5' || key === ' ') handleMenuNav('ok');
    return;
  }

  // Match Gameplay Controls
  if (repeat) return;

  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'W', 'a', 'A', 's', 'S', 'd', 'D', '1', '2', '3', '4', '6', '7', '8', '9', 'Shift'].includes(key)) {
    heldKeys.add(key);
    syncMovementFromKeys();

    // Penalty GK Dive via 4/6 or Left/Right
    if (key === '4' || key === 'ArrowLeft') engine.onActionPress('GK_LEFT');
    if (key === '6' || key === 'ArrowRight') engine.onActionPress('GK_RIGHT');
    return;
  }

  if (key === '5' || key === ' ' || key === 'z' || key === 'Z') {
    engine.onActionPress('PASS');
  } else if (key === '#' || key === 'x' || key === 'X' || key === 'e' || key === 'E') {
    engine.onActionPress('LONG');
  } else if (key === '*' || key === 'c' || key === 'C' || key === 'q' || key === 'Q') {
    engine.onActionPress('FEINT');
  } else if (key === '0' || key === 'Enter' || key === 'f' || key === 'F' || key === 'j' || key === 'J') {
    engine.onActionPress('SHOOT_DOWN');
  }
}

function handleLogicalKeyUp(key) {
  if (heldKeys.has(key)) {
    heldKeys.delete(key);
    syncMovementFromKeys();
  }
  if (screen === 'MATCH') {
    if (key === '5' || key === ' ' || key === 'z' || key === 'Z') engine.onActionRelease('PASS');
    if (key === '*' || key === 'c' || key === 'C' || key === 'q' || key === 'Q') engine.onActionRelease('FEINT');
    if (key === '0' || key === 'Enter' || key === 'f' || key === 'F' || key === 'j' || key === 'J') {
      engine.onActionRelease('SHOOT_UP');
    }
  }
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
    e.preventDefault();
  }
  handleLogicalKeyDown(e.key, e.repeat);
});

window.addEventListener('keyup', (e) => {
  handleLogicalKeyUp(e.key);
});

// Wire On-Screen KaiOS D-Pad & Numeric Keypad
const dirToKey = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
};

document.querySelectorAll('.dpad-btn[data-dir]').forEach((btn) => {
  const mappedKey = dirToKey[btn.dataset.dir];
  const press = (ev) => {
    ev.preventDefault();
    btn.classList.add('pressed');
    handleLogicalKeyDown(mappedKey, false);
  };
  const release = (ev) => {
    ev.preventDefault();
    btn.classList.remove('pressed');
    handleLogicalKeyUp(mappedKey);
  };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointerleave', release);
  btn.addEventListener('pointercancel', release);
});

document.querySelectorAll('[data-key]').forEach((btn) => {
  const k = btn.dataset.key;
  const press = (ev) => {
    ev.preventDefault();
    btn.classList.add('pressed');
    handleLogicalKeyDown(k, false);
  };
  const release = (ev) => {
    ev.preventDefault();
    btn.classList.remove('pressed');
    handleLogicalKeyUp(k);
  };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointerleave', release);
  btn.addEventListener('pointercancel', release);
});

// Wire Softkeys
softLeft.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.ensureCtx();
  if (screen === 'MATCH') {
    if (engine.state === 'HALFTIME' || engine.state === 'FULLTIME') screen = 'TITLE';
    else {
      pauseCursor = 0;
      screen = 'PAUSE';
    }
    sound.playConfirm();
  } else if (screen === 'CONTROLS') {
    handleMenuNav('left');
  } else if (screen === 'SETUP') {
    launchMatch('MATCH');
  } else if (screen === 'PAUSE') {
    screen = 'MATCH';
  } else {
    toggleSound();
  }
  updateSoftkeyLabels();
});

softCenter.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  handleLogicalKeyDown('5', false);
});
softCenter.addEventListener('pointerup', (e) => {
  e.preventDefault();
  handleLogicalKeyUp('5');
});

softRight.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (screen === 'MATCH' && engine.state !== 'HALFTIME' && engine.state !== 'FULLTIME') {
    handleLogicalKeyDown('0', false);
  } else {
    handleLogicalKeyDown('SoftRight', false);
  }
});
softRight.addEventListener('pointerup', (e) => {
  e.preventDefault();
  if (screen === 'MATCH') handleLogicalKeyUp('0');
});

// Direct Canvas Click / Touch Navigation for Menus & Pause Button
canvas.addEventListener('pointerdown', (e) => {
  sound.ensureCtx();
  const rect = canvas.getBoundingClientRect();
  const cx = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
  const cy = ((e.clientY - rect.top) / rect.height) * CANVAS_H;

  if (screen === 'TITLE') {
    const startY = 186;
    const rowH = 34;
    menuState.titleItems.forEach((item, idx) => {
      const y = startY + idx * rowH;
      if (cx >= 34 && cx <= CANVAS_W - 34 && cy >= y && cy <= y + 28) {
        menuState.titleIndex = idx;
        handleMenuNav('ok');
      }
    });
  } else if (screen === 'CONTROLS') {
    if (cx >= CANVAS_W - 44 && cy >= CANVAS_H - 34) {
      handleMenuNav('back');
    } else if (cx < CANVAS_W * 0.45) {
      handleMenuNav('left');
    } else {
      handleMenuNav('right');
    }
  } else if (screen === 'SETUP') {
    if (cx >= CANVAS_W - 44 && cy >= CANVAS_H - 34) {
      handleMenuNav('back');
      return;
    }
    for (let idx = 0; idx < 6; idx++) {
      const y = 136 + idx * 33;
      if (cy >= y && cy <= y + 27 && cx >= 24 && cx <= CANVAS_W - 24) {
        setupState.cursor = idx;
        if (idx === 5) handleMenuNav('ok');
        else handleMenuNav(cx < CANVAS_W * 0.65 ? 'left' : 'right');
        break;
      }
    }
  } else if (screen === 'PAUSE') {
    for (let idx = 0; idx < 4; idx++) {
      const y = 126 + idx * 42;
      if (cy >= y && cy <= y + 32 && cx >= 36 && cx <= CANVAS_W - 36) {
        pauseCursor = idx;
        handleMenuNav('ok');
        break;
      }
    }
  } else if (screen === 'MATCH') {
    if (engine.state === 'HALFTIME' || engine.state === 'FULLTIME') {
      const count = engine.state === 'HALFTIME' ? 1 : 2;
      for (let idx = 0; idx < count; idx++) {
        const y = 264 + idx * 36;
        if (cy >= y && cy <= y + 30 && cx >= 40 && cx <= CANVAS_W - 40) {
          summaryCursor = idx;
          handleMenuNav('ok');
          break;
        }
      }
      return;
    }
    // Click bottom-left || pause icon
    if (cx <= 26 && cy >= 370) {
      pauseCursor = 0;
      screen = 'PAUSE';
      sound.playConfirm();
      updateSoftkeyLabels();
    }
  }
});

// Main 60FPS Game Loop with safe error overlay
let lastTs = performance.now();
let animClock = 0;
let fatalErr = null;

window.addEventListener('error', (ev) => {
  fatalErr = ev.message || 'Unknown error';
});

// Download & preload all 98 PNG sprite chunks (25,016 frames) + 13 OGG audio clips
Promise.all([
  sprites.preloadAll((loaded, total, frames) => {
    preloadProgress.spritesLoaded = loaded;
    preloadProgress.spritesTotal = total;
    preloadProgress.framesLoaded = frames;
  }),
  sound.preloadAll((loaded, total) => {
    preloadProgress.audioLoaded = loaded;
    preloadProgress.audioTotal = total;
  }),
])
  .then(() => sprites.bakeMatchSprites(TEAMS[setupState.homeIdx], TEAMS[setupState.awayIdx]))
  .then(() => {
    spritesReady = true;
    screen = 'TITLE';
    updateSoftkeyLabels();
  })
  .catch((err) => {
    fatalErr = err?.message || String(err);
  });

function loop(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  animClock += dt;

  ctx.imageSmoothingEnabled = false;

  try {
    if (fatalErr) {
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.fillStyle = '#f87171';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('Error: ' + String(fatalErr).slice(0, 34), 12, 40);
    } else if (screen === 'LOADING') {
      drawPreloadScreen(ctx, preloadProgress);
    } else if (screen === 'TITLE') {
      drawTitleScreen(ctx, menuState, sprites, animClock);
    } else if (screen === 'CONTROLS') {
      drawControlsScreen(ctx, controlsPage);
    } else if (screen === 'SETUP') {
      drawTeamSelectScreen(ctx, setupState, sprites, animClock);
    } else if (screen === 'MATCH' || screen === 'PAUSE') {
      ensureSpritesBaked();
      if (screen === 'MATCH') {
        engine.update(dt);
        updateSoftkeyLabels();
      }
      engine.render(ctx);
      drawMatchHUD(ctx, engine);

      if (screen === 'PAUSE') {
        drawPauseOrSummaryOverlay(ctx, engine, 'PAUSE', pauseCursor);
      } else if (engine.state === 'HALFTIME') {
        drawPauseOrSummaryOverlay(ctx, engine, 'HALFTIME', summaryCursor);
      } else if (engine.state === 'FULLTIME') {
        drawPauseOrSummaryOverlay(ctx, engine, 'FULLTIME', summaryCursor);
      }
    }
  } catch (err) {
    fatalErr = err?.message || String(err);
  }

  requestAnimationFrame(loop);
}

updateSoftkeyLabels();
requestAnimationFrame(loop);
