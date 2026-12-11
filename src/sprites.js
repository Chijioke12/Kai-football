// Preloaded PNG Sprite Atlas Loader & Low-Memory KaiOS Renderer
// Downloads & preloads all 98 PNG files (25,016 frames) while keeping decoded
// RGBA surfaces strictly capped (<= 760x768 per PNG, <= ~25MB active on KaiOS).

export const FRAME_W = 38;
export const FRAME_H = 48;
export const ANCHOR_X = 19;
export const ANCHOR_Y = 39;
export const DIRS = 8;
export const ATLAS_COLS = 20;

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

export const CHUNKS = [
  { id: 'c0', anims: ['idle', 'walk', 'run'] },
  { id: 'c1', anims: ['sprint', 'dribble', 'pass'] },
  { id: 'c2', anims: ['long_pass', 'shoot', 'tackle'] },
  { id: 'c3', anims: ['feint', 'header', 'stumble', 'celebrate'] },
  { id: 'c4', anims: ['gk_ready', 'gk_catch', 'gk_dive_left', 'gk_dive_right'] },
];

const CHUNK_FRAME_COUNT = {};
const ANIM_LOC = {};
for (const ch of CHUNKS) {
  let off = 0;
  for (const name of ch.anims) {
    ANIM_LOC[name] = { chunkId: ch.id, offset: off, frames: ANIMS[name].frames };
    off += ANIMS[name].frames * DIRS;
  }
  CHUNK_FRAME_COUNT[ch.id] = off;
}

const TEAM_IDS = ['lon', 'liv', 'mad', 'mil', 'mun', 'par'];

function detectLowMemDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/kaios/i.test(ua)) return true;
  if ('mozApps' in navigator || 'MozActivity' in window) return true;
  if (/firefox\/(3\d|4\d|5\d)\./i.test(ua)) return true;
  if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 1) return true;
  return false;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = async () => {
      // Only use createImageBitmap on modern browsers; KaiOS Gecko 48 uses HTMLImageElement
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
          // Ignore decode rejections
        }
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

function fetchBlob(url) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'blob';
    xhr.onload = () => {
      if (xhr.status === 200 || xhr.status === 0) {
        resolve(xhr.response);
      } else {
        resolve(null);
      }
    };
    xhr.onerror = () => resolve(null);
    xhr.send();
  });
}

async function loadImageFromBlobOrUrl(blob, url) {
  if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objUrl = URL.createObjectURL(blob);
    try {
      return await loadImage(objUrl);
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }
  return loadImage(url);
}

function releaseImage(img) {
  if (!img) return;
  if (typeof img.close === 'function') {
    try {
      img.close();
    } catch {
      // Ignore
    }
  }
  if ('src' in img) {
    try {
      img.src = '';
    } catch {
      // Ignore
    }
  }
}

export class SpriteManager {
  constructor() {
    this.lowMem = detectLowMemDevice();
    this.images = new Map(); // decoded active images: key -> Image / ImageBitmap
    this.blobs = new Map(); // compressed PNG blobs for instant zero-network team switching
    this.atlasPrefix = new Map(); // runtime role key ('home_0', 'away_gk', 'ref') -> kit prefix ('lon_0')
    this.activeTeams = new Set();
    this.loadingTeamPromises = new Map();
    this.ballImg = null;
    this.crowdImg = null;
    this.grassTileImg = null;
    this.totalPreloadedFrames = 0;
  }

  getAssetList() {
    const list = [
      { key: 'ball', url: './assets/sprites/ball.png', frames: 24, shared: true, team: null },
      { key: 'crowd', url: './assets/sprites/crowd.png', frames: 64, shared: true, team: null },
      { key: 'grass_tile', url: './assets/sprites/grass_tile.png', frames: 1, shared: true, team: null },
    ];

    for (const ch of CHUNKS) {
      list.push({
        key: `ref_${ch.id}`,
        url: `./assets/sprites/ref_${ch.id}.png`,
        frames: CHUNK_FRAME_COUNT[ch.id],
        shared: ch.id === 'c0',
        team: null,
      });
    }

    for (const id of TEAM_IDS) {
      for (const variant of ['0', '1', 'gk']) {
        const kit = `${id}_${variant}`;
        for (const ch of CHUNKS) {
          list.push({
            key: `${kit}_${ch.id}`,
            url: `./assets/sprites/${kit}_${ch.id}.png`,
            frames: CHUNK_FRAME_COUNT[ch.id],
            shared: false,
            team: id,
            variant,
            chunkId: ch.id,
          });
        }
      }
    }
    return list;
  }

  shouldKeepDecodedAtBoot(item) {
    if (item.shared) return true;
    // Decode default Home (lon) + Away (liv) chunks needed in gameplay immediately
    if (item.team !== 'lon' && item.team !== 'liv') return false;
    return this.isChunkNeededForRole(item.variant, item.chunkId);
  }

  isChunkNeededForRole(variant, chunkId) {
    if (variant === 'gk') {
      return this.lowMem ? chunkId === 'c0' || chunkId === 'c4' : chunkId === 'c0' || chunkId === 'c1' || chunkId === 'c2' || chunkId === 'c4';
    }
    if (variant === '1' && this.lowMem) {
      return false; // Alias *_1 -> *_0 on 256MB KaiOS devices to stay well under SurfaceCache limits
    }
    return chunkId !== 'c4';
  }

  async preloadAll(onProgress) {
    const list = this.getAssetList();
    let loaded = 0;
    const total = list.length;

    const batchSize = 6;
    for (let i = 0; i < list.length; i += batchSize) {
      const batch = list.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (item) => {
          if (this.shouldKeepDecodedAtBoot(item)) {
            const img = await loadImage(item.url);
            this.images.set(item.key, img);
          } else {
            // Download & keep compressed PNG blob (~40-60KB) so all 25,016 frames are preloaded
            // without bloating Gecko SurfaceCache with 200+ MB of uncompressed bitmaps!
            const blob = await fetchBlob(item.url);
            if (blob) this.blobs.set(item.key, blob);
          }
          this.totalPreloadedFrames += item.frames;
          loaded++;
          if (onProgress) onProgress(loaded, total, this.totalPreloadedFrames);
        })
      );
    }

    this.activeTeams.add('lon');
    this.activeTeams.add('liv');
    this.ballImg = this.images.get('ball');
    this.crowdImg = this.images.get('crowd');
    this.grassTileImg = this.images.get('grass_tile');
    return this.totalPreloadedFrames;
  }

  async ensureTeamDecoded(teamId) {
    const id = teamId.toLowerCase();
    if (this.activeTeams.has(id)) return;
    if (this.loadingTeamPromises.has(id)) return this.loadingTeamPromises.get(id);

    const p = (async () => {
      const tasks = [];
      for (const variant of ['0', '1', 'gk']) {
        for (const ch of CHUNKS) {
          if (!this.isChunkNeededForRole(variant, ch.id)) continue;
          const key = `${id}_${variant}_${ch.id}`;
          if (this.images.has(key)) continue;
          const blob = this.blobs.get(key) || null;
          const url = `./assets/sprites/${key}.png`;
          tasks.push(
            loadImageFromBlobOrUrl(blob, url).then((img) => {
              this.images.set(key, img);
            })
          );
        }
      }
      await Promise.all(tasks);
      this.activeTeams.add(id);
      this.loadingTeamPromises.delete(id);
    })();

    this.loadingTeamPromises.set(id, p);
    return p;
  }

  releaseUnusedTeams(keepIds) {
    const keep = new Set(keepIds.map((x) => x.toLowerCase()));
    for (const id of Array.from(this.activeTeams)) {
      if (keep.has(id)) continue;
      for (const variant of ['0', '1', 'gk']) {
        for (const ch of CHUNKS) {
          const key = `${id}_${variant}_${ch.id}`;
          const img = this.images.get(key);
          if (img) {
            releaseImage(img);
            this.images.delete(key);
          }
        }
      }
      this.activeTeams.delete(id);
    }
  }

  // Bind active teams immediately & release stale team bitmaps from KaiOS SurfaceCache
  async bakeMatchSprites(homeTeam, awayTeam) {
    const h = homeTeam.id.toLowerCase();
    const a = awayTeam.id.toLowerCase();

    this.atlasPrefix.set('home_0', `${h}_0`);
    this.atlasPrefix.set('home_1', this.lowMem ? `${h}_0` : `${h}_1`);
    this.atlasPrefix.set('home_gk', `${h}_gk`);
    this.atlasPrefix.set('away_0', `${a}_0`);
    this.atlasPrefix.set('away_1', this.lowMem ? `${a}_0` : `${a}_1`);
    this.atlasPrefix.set('away_gk', `${a}_gk`);
    this.atlasPrefix.set('ref', 'ref');

    this.releaseUnusedTeams([h, a]);
    await Promise.all([this.ensureTeamDecoded(h), this.ensureTeamDecoded(a)]);
    return this.totalPreloadedFrames;
  }

  resolveDrawableFrame(kitPrefix, anim, frameIdx, dirIdx) {
    let targetAnim = anim;
    let loc = ANIM_LOC[targetAnim] || ANIM_LOC.idle;
    let img = this.images.get(`${kitPrefix}_${loc.chunkId}`);

    // Fallback to loaded c0 animation if a specialized role chunk (e.g. GK pass on lowMem) isn't needed
    if (!img) {
      targetAnim = targetAnim === 'pass' || targetAnim === 'long_pass' || targetAnim === 'sprint' || targetAnim === 'dribble' ? 'run' : 'idle';
      loc = ANIM_LOC[targetAnim];
      img = this.images.get(`${kitPrefix}_${loc.chunkId}`);
    }
    if (!img) return null;
    if ('complete' in img && (!img.complete || img.naturalWidth === 0)) return null;

    const animMeta = ANIMS[targetAnim] || ANIMS.idle;
    const f = Math.max(0, Math.min(animMeta.frames - 1, frameIdx | 0));
    const d = ((dirIdx % DIRS) + DIRS) % DIRS;
    const idx = loc.offset + d * animMeta.frames + f;

    return { img, idx };
  }

  drawPlayer(ctx, atlasKey, anim, frameIdx, dirIdx, screenX, screenY, scale = 1.0) {
    const kitPrefix = this.atlasPrefix.get(atlasKey);
    if (!kitPrefix) return;

    const resolved = this.resolveDrawableFrame(kitPrefix, anim, frameIdx, dirIdx);
    if (!resolved) return;

    const { img, idx } = resolved;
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
