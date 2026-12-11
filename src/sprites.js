// Preloaded PNG Sprite Atlas Loader & Zero-Bake 60FPS Renderer
// Loads 22 pre-rendered PNG files containing 25,016+ cartoon-toy animation frames

export const FRAME_W = 42;
export const FRAME_H = 50;
export const ANCHOR_X = 21;
export const ANCHOR_Y = 41;
export const DIRS = 8;
export const ATLAS_COLS = 36;

export const ANIMS = {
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
const ANIM_OFFSETS = {};
{
  let offset = 0;
  for (const name of ANIM_NAMES) {
    ANIM_OFFSETS[name] = offset;
    offset += ANIMS[name].frames * DIRS;
  }
}

const TEAM_IDS = ['lon', 'liv', 'mad', 'mil', 'mun', 'par'];

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      if (typeof createImageBitmap === 'function') {
        try {
          const bmp = await createImageBitmap(img);
          resolve(bmp);
          return;
        } catch {
          // Fallback to HTMLImageElement
        }
      }
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Ignore
        }
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

export class SpriteManager {
  constructor() {
    this.images = new Map();
    this.atlases = new Map();
    this.ballImg = null;
    this.crowdImg = null;
    this.grassTileImg = null;
    this.totalPreloadedFrames = 0;
  }

  getAssetList() {
    const list = [
      { key: 'ball', url: '/assets/sprites/ball.png', frames: 24 },
      { key: 'crowd', url: '/assets/sprites/crowd.png', frames: 64 },
      { key: 'grass_tile', url: '/assets/sprites/grass_tile.png', frames: 1 },
      { key: 'ref', url: '/assets/sprites/ref.png', frames: 1312 },
    ];
    for (const id of TEAM_IDS) {
      list.push({ key: `${id}_0`, url: `/assets/sprites/${id}_0.png`, frames: 1312 });
      list.push({ key: `${id}_1`, url: `/assets/sprites/${id}_1.png`, frames: 1312 });
      list.push({ key: `${id}_gk`, url: `/assets/sprites/${id}_gk.png`, frames: 1312 });
    }
    return list;
  }

  async preloadAll(onProgress) {
    const list = this.getAssetList();
    let loaded = 0;
    const total = list.length;

    // Parallel download in batches of 6 for reliable mobile/KaiOS throughput
    const batchSize = 6;
    for (let i = 0; i < list.length; i += batchSize) {
      const batch = list.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (item) => {
          const img = await loadImage(item.url);
          this.images.set(item.key, img);
          this.totalPreloadedFrames += item.frames;
          loaded++;
          if (onProgress) onProgress(loaded, total, this.totalPreloadedFrames);
        })
      );
    }

    this.ballImg = this.images.get('ball');
    this.crowdImg = this.images.get('crowd');
    this.grassTileImg = this.images.get('grass_tile');
    return this.totalPreloadedFrames;
  }

  // Instant 0ms binding to preloaded PNG sprite atlases!
  bakeMatchSprites(homeTeam, awayTeam) {
    const h = homeTeam.id.toLowerCase();
    const a = awayTeam.id.toLowerCase();

    this.atlases.set('home_0', this.images.get(`${h}_0`));
    this.atlases.set('home_1', this.images.get(`${h}_1`));
    this.atlases.set('home_gk', this.images.get(`${h}_gk`));
    this.atlases.set('away_0', this.images.get(`${a}_0`));
    this.atlases.set('away_1', this.images.get(`${a}_1`));
    this.atlases.set('away_gk', this.images.get(`${a}_gk`));
    this.atlases.set('ref', this.images.get('ref'));
    return this.totalPreloadedFrames;
  }

  drawPlayer(ctx, atlasKey, anim, frameIdx, dirIdx, screenX, screenY, scale = 1.0) {
    const img = this.atlases.get(atlasKey);
    if (!img) return;
    const animMeta = ANIMS[anim] || ANIMS.idle;
    const f = Math.max(0, Math.min(animMeta.frames - 1, frameIdx | 0));
    const d = ((dirIdx % DIRS) + DIRS) % DIRS;
    const base = ANIM_OFFSETS[anim] ?? 0;
    const idx = base + d * animMeta.frames + f;

    const sx = (idx % ATLAS_COLS) * FRAME_W;
    const sy = ((idx / ATLAS_COLS) | 0) * FRAME_H;
    const dw = Math.round(FRAME_W * scale);
    const dh = Math.round(FRAME_H * scale);

    ctx.drawImage(
      img,
      sx,
      sy,
      FRAME_W,
      FRAME_H,
      Math.round(screenX - ANCHOR_X * scale),
      Math.round(screenY - ANCHOR_Y * scale),
      dw,
      dh
    );
  }

  drawBall(ctx, screenX, screenY, spinPhase, scale = 1.0) {
    if (!this.ballImg) return;
    const count = 24;
    const sz = 14;
    const idx = ((Math.floor(spinPhase) % count) + count) % count;
    ctx.drawImage(
      this.ballImg,
      idx * sz,
      0,
      sz,
      sz,
      Math.round(screenX - (sz * scale) / 2),
      Math.round(screenY - (sz * scale) / 2),
      sz * scale,
      sz * scale
    );
  }

  drawCrowdFan(ctx, variant, frame, x, y, scale = 1.0) {
    if (!this.crowdImg) return;
    const w = 14;
    const h = 18;
    const v = variant % 16;
    const f = frame % 4;
    ctx.drawImage(
      this.crowdImg,
      f * w,
      v * h,
      w,
      h,
      Math.round(x - (w * scale) / 2),
      Math.round(y - h * scale),
      w * scale,
      h * scale
    );
  }
}

export function angleToDirIndex(vx, vy, cam) {
  const scr = cam.worldDeltaToScreen(vx, vy);
  if (Math.hypot(scr.dx, scr.dy) < 0.001) return 0;
  let ang = Math.atan2(-scr.dx, scr.dy);
  if (ang < 0) ang += Math.PI * 2;
  return Math.round((ang / (Math.PI * 2)) * DIRS) % DIRS;
}
