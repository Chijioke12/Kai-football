// Preloaded OGG Audio Engine using Web Audio API + HTMLAudioElement fallback

const SOUND_FILES = {
  blip: './assets/audio/blip.ogg',
  confirm: './assets/audio/confirm.ogg',
  back: './assets/audio/back.ogg',
  pass: './assets/audio/pass.ogg',
  kick_long: './assets/audio/kick_long.ogg',
  shoot: './assets/audio/shoot.ogg',
  post: './assets/audio/post.ogg',
  net: './assets/audio/net.ogg',
  whistle_short: './assets/audio/whistle_short.ogg',
  whistle_foul: './assets/audio/whistle_foul.ogg',
  whistle_half: './assets/audio/whistle_half.ogg',
  whistle_full: './assets/audio/whistle_full.ogg',
  crowd_cheer: './assets/audio/crowd_cheer.ogg',
};

function loadArrayBuffer(url) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    xhr.onload = () => {
      if (xhr.status === 200 || xhr.status === 0) {
        resolve(xhr.response);
      } else {
        reject(new Error(`HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error(`Failed ${url}`));
    xhr.send();
  });
}

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.rawBuffers = new Map();
    this.decodedBuffers = new Map();
    this.decoding = false;
  }

  async preloadAll(onProgress) {
    const entries = Object.entries(SOUND_FILES);
    let loaded = 0;
    const total = entries.length;

    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const buf = await loadArrayBuffer(url);
          if (buf) this.rawBuffers.set(key, buf);
        } catch {
          // Non-fatal if blocked
        } finally {
          loaded++;
          if (onProgress) onProgress(loaded, total);
        }
      })
    );
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.decoding && this.decodedBuffers.size < this.rawBuffers.size) {
      this.decodeAllBuffers();
    }
    return this.ctx;
  }

  decodeAllBuffers() {
    if (!this.ctx || this.decoding) return;
    this.decoding = true;
    for (const [key, ab] of this.rawBuffers.entries()) {
      if (this.decodedBuffers.has(key)) continue;
      const copy = ab.slice(0);
      this.ctx
        .decodeAudioData(copy)
        .then((audioBuf) => {
          this.decodedBuffers.set(key, audioBuf);
        })
        .catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = !!m;
  }

  playClip(key, volume = 0.85, rate = 1.0) {
    if (this.muted) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const decoded = this.decodedBuffers.get(key);
    if (decoded) {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = decoded;
      src.playbackRate.value = rate;
      gain.gain.value = volume;
      src.connect(gain).connect(ctx.destination);
      src.start();
      return;
    }

    // Immediate fallback via HTMLAudio while decodeAudioData completes on first gesture
    const url = SOUND_FILES[key];
    if (url) {
      try {
        const a = new Audio(url);
        a.volume = Math.min(1, volume);
        a.play().catch(() => {});
      } catch {
        // Ignore autoplay restrictions
      }
    }
  }

  playBlip() {
    this.playClip('blip', 0.45);
  }

  playConfirm() {
    this.playClip('confirm', 0.55);
  }

  playBack() {
    this.playClip('back', 0.5);
  }

  playKick(power = 0.5) {
    if (power > 0.65) {
      this.playClip('kick_long', 0.8);
    } else {
      this.playClip('pass', 0.55 + power * 0.35, 0.94 + Math.random() * 0.12);
    }
  }

  playPass() {
    this.playClip('pass', 0.72, 0.96 + Math.random() * 0.08);
  }

  playShoot(power = 0.85) {
    this.playClip('shoot', Math.min(1, 0.72 + power * 0.28));
  }

  playPost() {
    this.playClip('post', 0.85);
  }

  playNet() {
    this.playClip('net', 0.85);
  }

  playWhistle(pattern = 'short') {
    if (pattern === 'foul') this.playClip('whistle_foul', 0.75);
    else if (pattern === 'half') this.playClip('whistle_half', 0.75);
    else if (pattern === 'full') this.playClip('whistle_full', 0.8);
    else this.playClip('whistle_short', 0.72);
  }

  playCrowdCheer(intensity = 1.0) {
    this.playClip('crowd_cheer', Math.min(1.0, 0.6 + intensity * 0.35));
  }
}

export const sound = new SoundEngine();
