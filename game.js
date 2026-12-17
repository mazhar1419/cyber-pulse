/**
 * Cyber Pulse — Modular ES6 Canvas 2D Arcade Engine
 * Zero external build dependencies. Works directly on GitHub Pages / cPanel.
 */

const STORAGE_KEYS = Object.freeze({
  bestScore: 'cyberPulse_bestScore',
  muted: 'cyberPulse_muted',
});

const ASSET_PATHS = Object.freeze({
  player: './assets/player.png',
  enemy: './assets/enemy.png',
  bg: './assets/bg.png',
  bgm: './assets/bgm.mp3',
});

const CONFIG = Object.freeze({
  fixedDt: 1 / 120,
  maxFrameDt: 0.05,
  maxDpr: 2,
  baseOrbPoints: 10,
  maxMultiplier: 5,
  comboDecayBase: 3.6,
  comboDecayMin: 2.35,
  trailLength: 24,
  hitstopDuration: 0.055,
  deathDuration: 0.55,
  replayLockDuration: 0.35,

  // Normalized radii relative to orbitRadius (r = 1.0 on the circular track)
  playerVisualR: 0.082,
  playerHitR: 0.054,
  orbVisualR: 0.068,
  orbPickupR: 0.135,
  hazardVisualR: 0.072,
  hazardHitR: 0.05,
  hazardSpawnR: 1.95,
  hubR: 0.155,
  minAngularGap: 0.62,
});

// =============================================================================
// Utility Helpers
// =============================================================================

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const rand = (min, max) => min + Math.random() * (max - min);
const TWO_PI = Math.PI * 2;

function normalizeAngle(angle) {
  let a = angle % TWO_PI;
  if (a > Math.PI) a -= TWO_PI;
  if (a < -Math.PI) a += TWO_PI;
  return a;
}

function angularDistance(a, b) {
  return Math.abs(normalizeAngle(a - b));
}

function distSqPointToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ox = px - x1;
    const oy = py - y1;
    return ox * ox + oy * oy;
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  const ox = px - cx;
  const oy = py - cy;
  return ox * ox + oy * oy;
}

function safeStorageGet(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

function safeStorageSet(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function createGlowSprite(innerColor, midColor, size = 128) {
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const c = off.getContext('2d');
  const half = size / 2;
  const grad = c.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.28, midColor);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  c.fillStyle = grad;
  c.fillRect(0, 0, size, size);
  return off;
}

// =============================================================================
// Asset Manager (Non-blocking with graceful procedural fallback)
// =============================================================================

class AssetManager {
  constructor(paths) {
    this.images = {
      player: this.loadImage(paths.player),
      enemy: this.loadImage(paths.enemy),
      bg: this.loadImage(paths.bg),
    };
    this.bgm = this.loadAudio(paths.bgm);
  }

  loadImage(src) {
    const entry = { img: new Image(), ready: false };
    entry.img.decoding = 'async';
    entry.img.addEventListener('load', () => {
      if (entry.img.naturalWidth > 0) entry.ready = true;
    });
    entry.img.addEventListener('error', () => {
      entry.ready = false;
    });
    entry.img.src = src;
    return entry;
  }

  loadAudio(src) {
    const entry = { el: new Audio(), available: true };
    entry.el.preload = 'auto';
    entry.el.loop = true;
    entry.el.volume = 0.32;
    entry.el.addEventListener('error', () => {
      entry.available = false;
    });
    entry.el.src = src;
    return entry;
  }

  getImage(key) {
    const entry = this.images[key];
    return entry && entry.ready ? entry.img : null;
  }
}

// =============================================================================
// Audio Engine (Web Audio API Retro Synth + Optional BGM)
// =============================================================================

class AudioEngine {
  constructor(bgmEntry) {
    this.bgm = bgmEntry;
    this.ctx = null;
    this.muted = safeStorageGet(STORAGE_KEYS.muted, 'false') === 'true';
    this.noiseBuffer = null;
    this.bgmWanted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.noiseBuffer = this.buildNoiseBuffer(0.6);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  buildNoiseBuffer(durationSec) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    safeStorageSet(STORAGE_KEYS.muted, this.muted);
    if (this.muted) {
      this.pauseBgm();
    } else {
      this.unlock();
      if (this.bgmWanted) this.playBgm();
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  playBgm() {
    this.bgmWanted = true;
    if (this.muted || !this.bgm || !this.bgm.available) return;
    this.bgm.el.play().catch(() => {});
  }

  pauseBgm() {
    if (!this.bgm || !this.bgm.el) return;
    try {
      this.bgm.el.pause();
    } catch {}
  }

  stopBgm() {
    this.bgmWanted = false;
    this.pauseBgm();
    if (this.bgm && this.bgm.el && this.bgm.available) {
      try {
        this.bgm.el.currentTime = 0;
      } catch {}
    }
  }

  playFlip() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.065);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playOrb(combo) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const base = scale[clamp(combo - 1, 0, scale.length - 1)];

    const playTone = (freq, offset, dur, vol, type) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(vol, now + offset + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.01);
    };

    playTone(base, 0, 0.14, 0.16, 'sine');
    playTone(base * 1.5, 0.04, 0.18, 0.1, 'triangle');
  }

  playSpeedUp() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = now + idx * 0.05;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  playGameOver() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.52);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.52);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.58);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(900, now);
      nFilter.Q.setValueAtTime(0.9, now);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.18, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.36);
    }
  }
}

// =============================================================================
// Main Game Class
// =============================================================================

class CyberPulseGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false });

    this.ui = {
      score: document.getElementById('hud-score'),
      best: document.getElementById('hud-best'),
      combo: document.getElementById('hud-combo'),
      comboPill: document.getElementById('hud-combo-pill'),
      level: document.getElementById('hud-level'),
      levelPill: document.getElementById('hud-level-pill'),
      muteBtn: document.getElementById('mute-btn'),
      iconSoundOn: document.getElementById('icon-sound-on'),
      iconSoundOff: document.getElementById('icon-sound-off'),
      pauseBtn: document.getElementById('pause-btn'),
      iconPause: document.getElementById('icon-pause'),
      iconPlay: document.getElementById('icon-play'),
      startScreen: document.getElementById('start-screen'),
      startBest: document.getElementById('start-best'),
      startBtn: document.getElementById('start-btn'),
      pauseScreen: document.getElementById('pause-screen'),
      resumeBtn: document.getElementById('resume-btn'),
      restartBtn: document.getElementById('restart-btn'),
      gameoverScreen: document.getElementById('gameover-screen'),
      newBestBadge: document.getElementById('new-best-badge'),
      finalScore: document.getElementById('final-score'),
      finalBest: document.getElementById('final-best'),
      finalCombo: document.getElementById('final-combo'),
      finalLevel: document.getElementById('final-level'),
      replayBtn: document.getElementById('replay-btn'),
    };

    this.assets = new AssetManager(ASSET_PATHS);
    this.audio = new AudioEngine(this.assets.bgm);

    this.glows = {
      cyan: createGlowSprite('rgba(205, 252, 255, 1)', 'rgba(56, 226, 255, 0.42)', 128),
      gold: createGlowSprite('rgba(255, 250, 210, 1)', 'rgba(255, 198, 45, 0.48)', 128),
      red: createGlowSprite('rgba(255, 200, 212, 1)', 'rgba(255, 42, 92, 0.46)', 128),
      white: createGlowSprite('rgba(255, 255, 255, 1)', 'rgba(180, 240, 255, 0.35)', 96),
    };

    this.width = 0;
    this.height = 0;
    this.cx = 0;
    this.cy = 0;
    this.orbitR = 140;

    this.stars = Array.from({ length: 48 }, () => ({
      angle: Math.random() * TWO_PI,
      dist: rand(0.28, 1.95),
      size: rand(0.8, 2.2),
      speed: rand(0.03, 0.14) * (Math.random() < 0.5 ? 1 : -1),
      alpha: rand(0.16, 0.55),
    }));

    this.bestScore = Number.parseInt(safeStorageGet(STORAGE_KEYS.bestScore, '0'), 10) || 0;

    this.state = 'TITLE';
    this.score = 0;
    this.combo = 0;
    this.multiplier = 1;
    this.maxCombo = 0;
    this.maxMultiplier = 1;
    this.comboTimer = 0;
    this.comboDuration = CONFIG.comboDecayBase;
    this.speedTier = 0;
    this.isNewBest = false;
    this.elapsed = 0;
    this.visualTime = 0;

    this.player = {
      angle: -Math.PI / 2,
      dir: 1,
      squash: 0,
      flash: 0,
      trail: [],
    };

    this.orbs = [];
    this.hazards = [];
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.spawnTimer = 0.85;
    this.orbRespawnTimer = 0;

    this.hitstopTimer = 0;
    this.deathTimer = 0;
    this.shakeAmount = 0;
    this.hubPulse = 0;
    this.screenFlash = 0;
    this.lastTime = 0;
    this.accumulator = 0;
    this.bumpTimers = { combo: 0, level: 0 };

    this.resize();
    this.syncMuteUI();
    this.syncHudUI();
    this.ui.startBest.textContent = this.bestScore.toLocaleString();
    this.setBodyState('TITLE');

    this.bindEvents();
    this.startLoop();
  }

  getParams() {
    const tier = Math.floor(this.score / 100);
    const curve = 1 - Math.exp(-tier * 0.22);
    return {
      tier,
      level: tier + 1,
      playerOmega: 2.05 + 1.85 * curve,
      hazardSpeed: 0.72 + 1.05 * (1 - Math.exp(-tier * 0.2)),
      spawnInterval: 1.24 - 0.74 * curve,
      telegraphTime: 0.65 - 0.27 * curve,
      comboDuration: Math.max(CONFIG.comboDecayMin, CONFIG.comboDecayBase - tier * 0.14),
    };
  }

  bindEvents() {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.resize(), 80);
    });

    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.target.closest('button')) return;
        this.audio.unlock();
        if (this.state === 'PLAYING') {
          e.preventDefault();
          this.reverseDirection();
        }
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        this.audio.unlock();
        if (this.state === 'PLAYING') {
          this.reverseDirection();
        } else if (this.state === 'TITLE') {
          this.beginRun();
        } else if (this.state === 'GAMEOVER' && this.deathTimer >= CONFIG.replayLockDuration) {
          this.beginRun();
        } else if (this.state === 'PAUSED') {
          this.resumeRun();
        }
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        if (this.state === 'PLAYING') this.pauseRun();
        else if (this.state === 'PAUSED') this.resumeRun();
      } else if (e.code === 'KeyM') {
        this.handleMuteToggle();
      }
    });

    this.ui.startBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.beginRun();
    });

    this.ui.replayBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.beginRun();
    });

    this.ui.resumeBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.resumeRun();
    });

    this.ui.restartBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.beginRun();
    });

    this.ui.pauseBtn.addEventListener('click', () => {
      this.audio.unlock();
      if (this.state === 'PLAYING') this.pauseRun();
      else if (this.state === 'PAUSED') this.resumeRun();
    });

    this.ui.muteBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.handleMuteToggle();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.audio.pauseBgm();
        if (this.state === 'PLAYING') this.pauseRun();
      } else if (this.state === 'PLAYING') {
        this.audio.playBgm();
      }
    });
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(1, Math.floor(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);

    this.width = w;
    this.height = h;
    this.cx = w * 0.5;
    this.cy = h * 0.5;
    this.orbitR = Math.max(66, Math.min(w, h) * 0.285);

    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  handleMuteToggle() {
    this.audio.toggleMute();
    this.syncMuteUI();
  }

  syncMuteUI() {
    const muted = this.audio.muted;
    this.ui.muteBtn.setAttribute('aria-pressed', String(muted));
    this.ui.muteBtn.setAttribute('aria-label', muted ? 'Unmute audio' : 'Mute audio');
    this.ui.iconSoundOn.classList.toggle('is-hidden', muted);
    this.ui.iconSoundOff.classList.toggle('is-hidden', !muted);
  }

  setBodyState(state) {
    document.body.classList.remove('state-title', 'state-playing', 'state-paused', 'state-gameover');
    if (state === 'TITLE') document.body.classList.add('state-title');
    else if (state === 'PAUSED') document.body.classList.add('state-paused');
    else if (state === 'GAMEOVER') document.body.classList.add('state-gameover');
    else document.body.classList.add('state-playing');
  }

  beginRun() {
    this.score = 0;
    this.combo = 0;
    this.multiplier = 1;
    this.maxCombo = 0;
    this.maxMultiplier = 1;
    this.comboTimer = 0;
    this.comboDuration = CONFIG.comboDecayBase;
    this.speedTier = 0;
    this.isNewBest = false;
    this.elapsed = 0;

    this.player.angle = -Math.PI / 2;
    this.player.dir = 1;
    this.player.squash = 0;
    this.player.flash = 0;
    this.player.trail = [];

    this.orbs = [];
    this.hazards = [];
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.spawnTimer = 0.78;
    this.orbRespawnTimer = 0;
    this.hitstopTimer = 0;
    this.deathTimer = 0;
    this.shakeAmount = 0;
    this.hubPulse = 0.6;
    this.screenFlash = 0.14;

    this.spawnOrb(true);

    this.state = 'PLAYING';
    this.setBodyState('PLAYING');
    this.ui.startScreen.classList.remove('is-active');
    this.ui.pauseScreen.classList.remove('is-active');
    this.ui.gameoverScreen.classList.remove('is-active');
    this.ui.pauseBtn.classList.remove('is-hidden');
    this.ui.iconPause.classList.remove('is-hidden');
    this.ui.iconPlay.classList.add('is-hidden');

    this.syncHudUI();
    this.audio.playBgm();
    this.audio.playFlip();
  }

  pauseRun() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    this.setBodyState('PAUSED');
    this.ui.pauseScreen.classList.add('is-active');
    this.ui.iconPause.classList.add('is-hidden');
    this.ui.iconPlay.classList.remove('is-hidden');
    this.audio.pauseBgm();
  }

  resumeRun() {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    this.lastTime = performance.now();
    this.setBodyState('PLAYING');
    this.ui.pauseScreen.classList.remove('is-active');
    this.ui.iconPause.classList.remove('is-hidden');
    this.ui.iconPlay.classList.add('is-hidden');
    this.audio.playBgm();
  }

  triggerGameOver() {
    this.state = 'HITSTOP';
    this.hitstopTimer = CONFIG.hitstopDuration;
    this.deathTimer = 0;
    this.shakeAmount = 16;
    this.screenFlash = 0.42;
    this.hubPulse = 1;

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      this.isNewBest = true;
      safeStorageSet(STORAGE_KEYS.bestScore, this.bestScore);
    }

    const px = Math.cos(this.player.angle);
    const py = Math.sin(this.player.angle);
    this.spawnBurst(px, py, 38, 'red', 1.8);
    this.spawnBurst(px, py, 20, 'cyan', 1.5);
    this.rings.push({ x: px, y: py, r: 0.05, maxR: 0.72, life: 0.5, maxLife: 0.5, color: '255, 51, 92', width: 4 });
    this.rings.push({ x: 0, y: 0, r: CONFIG.hubR, maxR: 1.55, life: 0.58, maxLife: 0.58, color: '56, 226, 255', width: 2.5 });

    this.ui.pauseBtn.classList.add('is-hidden');
    this.audio.stopBgm();
    this.audio.playGameOver();
    this.syncHudUI();
  }

  showGameOverOverlay() {
    this.state = 'GAMEOVER';
    this.setBodyState('GAMEOVER');

    const params = this.getParams();
    this.ui.finalScore.textContent = this.score.toLocaleString();
    this.ui.finalBest.textContent = this.bestScore.toLocaleString();
    this.ui.finalCombo.textContent = `×${this.maxMultiplier}`;
    this.ui.finalLevel.textContent = String(params.level);
    this.ui.newBestBadge.classList.toggle('is-hidden', !this.isNewBest);
    this.ui.startBest.textContent = this.bestScore.toLocaleString();
    this.ui.gameoverScreen.classList.add('is-active');
  }

  reverseDirection() {
    this.player.dir *= -1;
    this.player.squash = 1;
    this.player.flash = 0.7;

    const px = Math.cos(this.player.angle);
    const py = Math.sin(this.player.angle);
    const tangentAngle = this.player.angle - this.player.dir * (Math.PI / 2);

    for (let i = 0; i < 6; i++) {
      const spread = tangentAngle + rand(-0.65, 0.65);
      const speed = rand(0.32, 0.92);
      this.particles.push({
        x: px,
        y: py,
        vx: Math.cos(spread) * speed,
        vy: Math.sin(spread) * speed,
        life: rand(0.18, 0.34),
        maxLife: 0.34,
        size: rand(2, 4),
        color: 'cyan',
      });
    }

    this.rings.push({
      x: px,
      y: py,
      r: 0.04,
      maxR: 0.2,
      life: 0.22,
      maxLife: 0.22,
      color: '56, 226, 255',
      width: 2.2,
    });

    this.audio.playFlip();
  }

  spawnOrb(firstOrb = false) {
    let angle = this.player.angle + this.player.dir * rand(1.15, 2.35);

    if (!firstOrb) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const candidate = this.player.angle + (Math.random() < 0.72 ? this.player.dir : -this.player.dir) * rand(0.9, 2.75);
        const safe = this.orbs.every((o) => angularDistance(o.angle, candidate) > 0.65) &&
          this.hazards.every((h) => h.r < 0.75 || h.r > 1.45 || angularDistance(h.angle, candidate) > 0.45);
        if (safe) {
          angle = candidate;
          break;
        }
      }
    }

    this.orbs.push({
      angle: normalizeAngle(angle),
      pulse: rand(0, TWO_PI),
      scale: 0,
    });
  }

  spawnHazard(params) {
    const spawnR = CONFIG.hazardSpawnR;
    const eta = params.telegraphTime + (spawnR - 1) / params.hazardSpeed;

    let chosenAngle = null;
    for (let attempt = 0; attempt < 16; attempt++) {
      const bias = Math.random() < 0.65 ? this.player.dir * rand(0.55, 2.4) : rand(-Math.PI, Math.PI);
      const candidate = normalizeAngle(this.player.angle + bias);

      const hasConflict = this.hazards.some((h) => {
        const hEta = h.telegraph > 0
          ? h.telegraph + (h.r - 1) / h.speed
          : (h.r - 1) / h.speed;
        return Math.abs(hEta - eta) < 0.25 && angularDistance(h.angle, candidate) < CONFIG.minAngularGap;
      });

      if (!hasConflict) {
        chosenAngle = candidate;
        break;
      }
    }

    if (chosenAngle === null) return;

    this.hazards.push({
      angle: chosenAngle,
      r: spawnR,
      prevR: spawnR,
      speed: params.hazardSpeed,
      telegraph: params.telegraphTime,
      maxTelegraph: params.telegraphTime,
    });
  }

  spawnBurst(x, y, count, color, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TWO_PI);
      const speed = rand(0.35, 1.85) * speedScale;
      const life = rand(0.28, 0.62);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life,
        maxLife: life,
        size: rand(2.2, 5.4),
        color,
      });
    }
  }

  spawnPopup(x, y, text, color, scale = 1) {
    this.popups.push({
      x,
      y,
      vx: x * 0.22 + rand(-0.08, 0.08),
      vy: -0.58,
      text,
      color,
      scale,
      life: 0.78,
      maxLife: 0.78,
    });
  }

  startLoop() {
    this.lastTime = performance.now();
    const tick = (now) => {
      const rawDt = Math.min((now - this.lastTime) / 1000, CONFIG.maxFrameDt);
      this.lastTime = now;

      this.accumulator += rawDt;
      while (this.accumulator >= CONFIG.fixedDt) {
        this.update(CONFIG.fixedDt);
        this.accumulator -= CONFIG.fixedDt;
      }

      this.render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  update(dt) {
    this.visualTime += dt;

    if (this.state !== 'PAUSED') {
      for (const s of this.stars) {
        s.angle += s.speed * dt;
      }
    }

    this.bumpTimers.combo = Math.max(0, this.bumpTimers.combo - dt);
    this.bumpTimers.level = Math.max(0, this.bumpTimers.level - dt);
    this.ui.comboPill.classList.toggle('is-bump', this.bumpTimers.combo > 0);
    this.ui.levelPill.classList.toggle('is-bump', this.bumpTimers.level > 0);

    this.shakeAmount *= Math.exp(-9.5 * dt);
    if (this.shakeAmount < 0.05) this.shakeAmount = 0;
    this.hubPulse = Math.max(0, this.hubPulse - dt * 2.2);
    this.screenFlash = Math.max(0, this.screenFlash - dt * 2.4);

    if (this.state === 'TITLE') {
      this.player.angle = normalizeAngle(this.player.angle + 1.35 * dt);
      this.pushTrail();
      return;
    }

    if (this.state === 'PAUSED') return;

    if (this.state === 'HITSTOP') {
      this.hitstopTimer -= dt;
      if (this.hitstopTimer <= 0) this.state = 'DYING';
      return;
    }

    if (this.state === 'DYING') {
      this.deathTimer += dt;
      this.updateEffects(dt);
      if (this.deathTimer >= CONFIG.deathDuration) {
        this.showGameOverOverlay();
      }
      return;
    }

    if (this.state === 'GAMEOVER') {
      this.deathTimer += dt;
      this.updateEffects(dt);
      return;
    }

    this.elapsed += dt;
    const params = this.getParams();

    this.player.angle = normalizeAngle(this.player.angle + this.player.dir * params.playerOmega * dt);
    this.player.squash = Math.max(0, this.player.squash - dt * 7);
    this.player.flash = Math.max(0, this.player.flash - dt * 6);
    this.pushTrail();

    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.multiplier = 1;
        this.comboTimer = 0;
        this.syncHudUI();
      }
    }

    if (this.orbs.length === 0) {
      this.orbRespawnTimer -= dt;
      if (this.orbRespawnTimer <= 0) {
        this.spawnOrb(false);
        this.orbRespawnTimer = 0.14;
      }
    } else if (this.orbs.length === 1 && params.tier >= 2 && Math.random() < dt * 0.24) {
      this.spawnOrb(false);
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnHazard(params);
      if (params.tier >= 2 && Math.random() < 0.22) {
        this.spawnHazard(params);
      }
      this.spawnTimer = params.spawnInterval * rand(0.86, 1.14);
    }

    const px = Math.cos(this.player.angle);
    const py = Math.sin(this.player.angle);
    const pickupSq = CONFIG.orbPickupR ** 2;

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.pulse += dt * 5.2;
      o.scale = Math.min(1, o.scale + dt * 5.8);

      const ox = Math.cos(o.angle);
      const oy = Math.sin(o.angle);
      const dx = px - ox;
      const dy = py - oy;

      if (dx * dx + dy * dy <= pickupSq) {
        this.collectOrb(o, ox, oy, params);
        this.orbs.splice(i, 1);
      }
    }

    const lethalDist = CONFIG.playerHitR + CONFIG.hazardHitR;
    const lethalDistSq = lethalDist * lethalDist;

    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (h.telegraph > 0) {
        h.telegraph -= dt;
        continue;
      }

      h.prevR = h.r;
      h.r -= h.speed * dt;

      const cosA = Math.cos(h.angle);
      const sinA = Math.sin(h.angle);
      const x1 = cosA * h.r;
      const y1 = sinA * h.r;
      const x2 = cosA * (Math.max(h.r, h.prevR) + 0.045);
      const y2 = sinA * (Math.max(h.r, h.prevR) + 0.045);

      if (distSqPointToSegment(px, py, x1, y1, x2, y2) <= lethalDistSq) {
        this.triggerGameOver();
        return;
      }

      if (h.r <= CONFIG.hubR) {
        this.spawnBurst(cosA * CONFIG.hubR, sinA * CONFIG.hubR, 4, 'red', 0.45);
        this.hazards.splice(i, 1);
      }
    }

    this.updateEffects(dt);
  }

  collectOrb(orb, ox, oy, params) {
    this.combo += 1;
    this.comboDuration = params.comboDuration;
    this.comboTimer = params.comboDuration;
    this.multiplier = Math.min(CONFIG.maxMultiplier, 1 + Math.floor((this.combo - 1) / 2));

    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    if (this.multiplier > this.maxMultiplier) this.maxMultiplier = this.multiplier;

    const gained = CONFIG.baseOrbPoints * this.multiplier;
    this.score += gained;
    this.hubPulse = Math.max(this.hubPulse, 0.55);
    this.shakeAmount = Math.max(this.shakeAmount, 2.2);
    this.bumpTimers.combo = 0.2;

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      this.isNewBest = true;
      safeStorageSet(STORAGE_KEYS.bestScore, this.bestScore);
    }

    const label = this.multiplier > 1 ? `+${gained} ×${this.multiplier}` : `+${gained}`;
    this.spawnPopup(ox, oy, label, this.multiplier >= 3 ? '#fff3a8' : '#ffd147', 1 + (this.multiplier - 1) * 0.08);
    this.spawnBurst(ox, oy, 18, 'gold', 1.25);
    this.rings.push({ x: ox, y: oy, r: 0.05, maxR: 0.34, life: 0.34, maxLife: 0.34, color: '255, 209, 71', width: 2.6 });
    this.audio.playOrb(this.combo);

    const newTier = Math.floor(this.score / 100);
    if (newTier > this.speedTier) {
      this.speedTier = newTier;
      this.bumpTimers.level = 0.5;
      this.hubPulse = 1;
      this.screenFlash = Math.max(this.screenFlash, 0.22);
      this.shakeAmount = Math.max(this.shakeAmount, 4.5);
      this.rings.push({ x: 0, y: 0, r: CONFIG.hubR, maxR: 1.48, life: 0.55, maxLife: 0.55, color: '56, 226, 255', width: 3 });
      this.spawnPopup(0, -0.34, `SPEED UP! LVL ${newTier + 1}`, '#7af0ff', 1.18);
      this.audio.playSpeedUp();
    }

    this.syncHudUI();
  }

  pushTrail() {
    this.player.trail.push({ angle: this.player.angle });
    if (this.player.trail.length > CONFIG.trailLength) {
      this.player.trail.shift();
    }
  }

  updateEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.exp(-3.4 * dt);
      p.vx *= drag;
      p.vy *= drag;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.life -= dt;
      if (ring.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const progress = 1 - ring.life / ring.maxLife;
      const eased = 1 - (1 - progress) ** 3;
      ring.r = ring.maxR * eased;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.x += pop.vx * dt;
      pop.y += pop.vy * dt;
      pop.vx *= Math.exp(-3 * dt);
      pop.vy *= Math.exp(-1.8 * dt);
    }
  }

  syncHudUI() {
    this.ui.score.textContent = this.score.toLocaleString();
    this.ui.best.textContent = this.bestScore.toLocaleString();
    this.ui.combo.textContent = `×${this.multiplier}`;
    this.ui.comboPill.classList.toggle('is-idle', this.combo === 0);
    this.ui.level.textContent = String(Math.floor(this.score / 100) + 1);
  }

  render() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const R = this.orbitR;

    this.drawBackground(ctx, w, h, R);

    ctx.save();
    if (this.shakeAmount > 0.1) {
      const sx = (Math.random() * 2 - 1) * this.shakeAmount;
      const sy = (Math.random() * 2 - 1) * this.shakeAmount;
      ctx.translate(sx, sy);
    }
    ctx.translate(this.cx, this.cy);

    this.drawArena(ctx, R);

    for (const ring of this.rings) {
      const alpha = clamp(ring.life / ring.maxLife, 0, 1);
      ctx.beginPath();
      ctx.arc(ring.x * R, ring.y * R, ring.r * R, 0, TWO_PI);
      ctx.strokeStyle = `rgba(${ring.color}, ${alpha * 0.85})`;
      ctx.lineWidth = ring.width * alpha;
      ctx.stroke();
    }

    for (const orb of this.orbs) {
      this.drawOrb(ctx, orb, R);
    }

    for (const hObj of this.hazards) {
      this.drawHazard(ctx, hObj, R);
    }

    if (this.state !== 'DYING' && this.state !== 'GAMEOVER') {
      this.drawTrail(ctx, R);
      this.drawPlayer(ctx, R);
    }

    this.drawParticles(ctx, R);
    this.drawPopups(ctx, R);

    ctx.restore();

    if (this.screenFlash > 0.01) {
      const isDanger = this.state === 'HITSTOP' || this.state === 'DYING' || this.state === 'GAMEOVER';
      ctx.fillStyle = isDanger
        ? `rgba(255, 51, 92, ${this.screenFlash * 0.45})`
        : `rgba(110, 240, 255, ${this.screenFlash * 0.25})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  drawBackground(ctx, w, h, R) {
    const bgImg = this.assets.getImage('bg');
    if (bgImg) {
      const scale = Math.max(w / bgImg.naturalWidth, h / bgImg.naturalHeight);
      const dw = bgImg.naturalWidth * scale;
      const dh = bgImg.naturalHeight * scale;
      ctx.drawImage(bgImg, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
      ctx.fillStyle = 'rgba(4, 7, 18, 0.56)';
      ctx.fillRect(0, 0, w, h);
      return;
    }

    const grad = ctx.createRadialGradient(this.cx, this.cy, R * 0.1, this.cx, this.cy, Math.max(w, h) * 0.72);
    grad.addColorStop(0, '#0d1a38');
    grad.addColorStop(0.45, '#070d1f');
    grad.addColorStop(1, '#03050c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(this.cx, this.cy);
    ctx.strokeStyle = 'rgba(56, 226, 255, 0.06)';
    ctx.lineWidth = 1;

    const ringMultipliers = [0.55, 1.0, 1.48, 1.98];
    for (const m of ringMultipliers) {
      ctx.beginPath();
      ctx.arc(0, 0, R * m, 0, TWO_PI);
      ctx.stroke();
    }

    const spokeCount = 12;
    const rot = this.visualTime * 0.035;
    for (let i = 0; i < spokeCount; i++) {
      const a = rot + (i * TWO_PI) / spokeCount;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2);
      ctx.lineTo(Math.cos(a) * R * 2.15, Math.sin(a) * R * 2.15);
      ctx.stroke();
    }

    for (const s of this.stars) {
      const sx = Math.cos(s.angle) * s.dist * R;
      const sy = Math.sin(s.angle) * s.dist * R;
      ctx.fillStyle = `rgba(140, 225, 255, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.size, 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }

  drawArena(ctx, R) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TWO_PI);
    ctx.strokeStyle = 'rgba(56, 226, 255, 0.14)';
    ctx.lineWidth = Math.max(8, R * 0.08);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TWO_PI);
    ctx.strokeStyle = 'rgba(110, 238, 255, 0.62)';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    if (this.state === 'PLAYING') {
      ctx.strokeStyle = 'rgba(56, 226, 255, 0.22)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 4; i++) {
        const a = this.visualTime * this.player.dir * 0.6 + (i * Math.PI) / 2;
        const x = Math.cos(a) * R;
        const y = Math.sin(a) * R;
        const tAngle = a + this.player.dir * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(tAngle - 0.5) * 6, y - Math.sin(tAngle - 0.5) * 6);
        ctx.lineTo(x, y);
        ctx.lineTo(x - Math.cos(tAngle + 0.5) * 6, y - Math.sin(tAngle + 0.5) * 6);
        ctx.stroke();
      }
    }

    const hubRadius = CONFIG.hubR * R * (1 + this.hubPulse * 0.22 + Math.sin(this.visualTime * 4) * 0.035);
    const glowSize = hubRadius * 4.2;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.45 + this.hubPulse * 0.35;
    ctx.drawImage(this.glows.cyan, -glowSize * 0.5, -glowSize * 0.5, glowSize, glowSize);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    ctx.beginPath();
    ctx.arc(0, 0, hubRadius, 0, TWO_PI);
    ctx.fillStyle = '#08172f';
    ctx.fill();
    ctx.strokeStyle = 'rgba(85, 232, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, hubRadius * 0.4, 0, TWO_PI);
    ctx.fillStyle = this.multiplier >= 3 ? '#ffd147' : '#56e8ff';
    ctx.fill();

    if (this.combo > 0 && this.comboTimer > 0 && this.state === 'PLAYING') {
      const ratio = clamp(this.comboTimer / this.comboDuration, 0, 1);
      ctx.beginPath();
      ctx.arc(0, 0, CONFIG.hubR * R + 9, -Math.PI / 2, -Math.PI / 2 + TWO_PI * ratio);
      ctx.strokeStyle = this.multiplier >= 3 ? '#ffe078' : '#ffd147';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
  }

  drawTrail(ctx, R) {
    const trail = this.player.trail;
    if (trail.length < 2) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 1; i < trail.length; i++) {
      const t = i / (trail.length - 1);
      const p0 = trail[i - 1];
      const p1 = trail[i];
      ctx.beginPath();
      ctx.moveTo(Math.cos(p0.angle) * R, Math.sin(p0.angle) * R);
      ctx.lineTo(Math.cos(p1.angle) * R, Math.sin(p1.angle) * R);
      ctx.strokeStyle = `rgba(56, 226, 255, ${t * 0.65})`;
      ctx.lineWidth = Math.max(1.2, t * CONFIG.playerVisualR * R * 1.15);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPlayer(ctx, R) {
    const x = Math.cos(this.player.angle) * R;
    const y = Math.sin(this.player.angle) * R;
    const radius = CONFIG.playerVisualR * R;
    const scaleBoost = 1 + this.player.squash * 0.28;
    const playerImg = this.assets.getImage('player');

    ctx.save();
    ctx.translate(x, y);

    ctx.globalCompositeOperation = 'lighter';
    const gSize = radius * 4.4;
    ctx.drawImage(this.glows.cyan, -gSize * 0.5, -gSize * 0.5, gSize, gSize);
    ctx.globalCompositeOperation = 'source-over';

    ctx.rotate(this.player.angle + (this.player.dir > 0 ? Math.PI / 2 : -Math.PI / 2));
    ctx.scale(scaleBoost, 1 - this.player.squash * 0.14);

    if (playerImg) {
      const aspect = playerImg.naturalWidth / playerImg.naturalHeight;
      const box = radius * 2.35;
      const dw = aspect >= 1 ? box : box * aspect;
      const dh = aspect >= 1 ? box / aspect : box;
      ctx.drawImage(playerImg, -dw * 0.5, -dh * 0.5, dw, dh);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TWO_PI);
      ctx.fillStyle = this.player.flash > 0.25 ? '#ffffff' : '#082740';
      ctx.fill();
      ctx.lineWidth = Math.max(2.4, radius * 0.24);
      ctx.strokeStyle = this.player.flash > 0.2 ? '#ffffff' : '#6df2ff';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(radius * 0.52, 0);
      ctx.lineTo(-radius * 0.26, -radius * 0.44);
      ctx.lineTo(-radius * 0.1, 0);
      ctx.lineTo(-radius * 0.26, radius * 0.44);
      ctx.closePath();
      ctx.fillStyle = '#eaffff';
      ctx.fill();
    }

    ctx.restore();
  }

  drawOrb(ctx, orb, R) {
    const x = Math.cos(orb.angle) * R;
    const y = Math.sin(orb.angle) * R;
    const pulse = 1 + Math.sin(orb.pulse) * 0.12;
    const radius = CONFIG.orbVisualR * R * orb.scale * pulse;

    ctx.save();
    ctx.translate(x, y);

    ctx.globalCompositeOperation = 'lighter';
    const gSize = radius * 4.5;
    ctx.drawImage(this.glows.gold, -gSize * 0.5, -gSize * 0.5, gSize, gSize);
    ctx.globalCompositeOperation = 'source-over';

    ctx.rotate(orb.pulse * 0.45);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TWO_PI);
    ctx.fillStyle = '#ffbe2e';
    ctx.fill();
    ctx.strokeStyle = '#fff5c2';
    ctx.lineWidth = Math.max(1.8, radius * 0.2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.58);
    ctx.lineTo(radius * 0.42, 0);
    ctx.lineTo(0, radius * 0.58);
    ctx.lineTo(-radius * 0.42, 0);
    ctx.closePath();
    ctx.fillStyle = '#fffbe0';
    ctx.fill();

    ctx.restore();
  }

  drawHazard(ctx, h, R) {
    const cosA = Math.cos(h.angle);
    const sinA = Math.sin(h.angle);
    const enemyImg = this.assets.getImage('enemy');

    if (h.telegraph > 0) {
      const progress = 1 - h.telegraph / h.maxTelegraph;
      const blink = 0.5 + 0.5 * Math.sin(this.visualTime * 28);
      const alpha = (0.28 + progress * 0.52) * (0.65 + blink * 0.35);

      ctx.save();
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(cosA * CONFIG.hubR * R, sinA * CONFIG.hubR * R);
      ctx.lineTo(cosA * Math.min(1.62, CONFIG.hazardSpawnR) * R, sinA * Math.min(1.62, CONFIG.hazardSpawnR) * R);
      ctx.strokeStyle = `rgba(255, 51, 92, ${alpha})`;
      ctx.lineWidth = 1.6 + progress * 1.4;
      ctx.stroke();
      ctx.setLineDash([]);

      const markerR = Math.min(R * 1.48, Math.min(this.cx, this.cy) - 22);
      const mx = cosA * markerR;
      const my = sinA * markerR;
      ctx.translate(mx, my);
      ctx.rotate(h.angle + Math.PI);
      const sz = 8 + progress * 5;
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz * 0.7, -sz * 0.75);
      ctx.lineTo(-sz * 0.2, 0);
      ctx.lineTo(-sz * 0.7, sz * 0.75);
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 62, 102, ${alpha})`;
      ctx.fill();
      ctx.restore();
      return;
    }

    const x = cosA * h.r * R;
    const y = sinA * h.r * R;
    const radius = CONFIG.hazardVisualR * R;

    ctx.save();
    ctx.translate(x, y);

    ctx.globalCompositeOperation = 'lighter';
    const gSize = radius * 4.2;
    ctx.drawImage(this.glows.red, -gSize * 0.5, -gSize * 0.5, gSize, gSize);
    ctx.globalCompositeOperation = 'source-over';

    ctx.rotate(h.angle + Math.PI);

    if (enemyImg) {
      const aspect = enemyImg.naturalWidth / enemyImg.naturalHeight;
      const box = radius * 2.4;
      const dw = aspect >= 1 ? box : box * aspect;
      const dh = aspect >= 1 ? box / aspect : box;
      ctx.drawImage(enemyImg, -dw * 0.5, -dh * 0.5, dw, dh);
    } else {
      ctx.beginPath();
      ctx.moveTo(radius * 1.35, 0);
      ctx.lineTo(-radius * 0.9, -radius * 0.85);
      ctx.lineTo(-radius * 0.42, 0);
      ctx.lineTo(-radius * 0.9, radius * 0.85);
      ctx.closePath();
      ctx.fillStyle = '#ff2252';
      ctx.fill();
      ctx.strokeStyle = '#ffd1dc';
      ctx.lineWidth = Math.max(1.6, radius * 0.16);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-radius * 0.42, 0);
      ctx.lineTo(-radius * 2.1, 0);
      ctx.strokeStyle = 'rgba(255, 51, 92, 0.55)';
      ctx.lineWidth = Math.max(2, radius * 0.34);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawParticles(ctx, R) {
    if (this.particles.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const px = p.x * R;
      const py = p.y * R;
      const sz = p.size * (0.4 + alpha * 0.9);
      const sprite = this.glows[p.color] || this.glows.white;

      ctx.globalAlpha = alpha;
      const gSize = sz * 4.2;
      ctx.drawImage(sprite, px - gSize * 0.5, py - gSize * 0.5, gSize, gSize);

      ctx.fillStyle = p.color === 'gold' ? '#fff8cc' : p.color === 'red' ? '#ffd0dc' : '#e6fdff';
      ctx.beginPath();
      ctx.arc(px, py, sz * 0.55, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();
  }

  drawPopups(ctx, R) {
    if (this.popups.length === 0) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const pop of this.popups) {
      const progress = 1 - pop.life / pop.maxLife;
      const alpha = progress < 0.7 ? 1 : (1 - progress) / 0.3;
      const popEase = progress < 0.16 ? 0.65 + (progress / 0.16) * 0.5 : 1.15 - (progress - 0.16) * 0.2;
      const fontSize = Math.round(clamp(R * 0.125, 14, 22) * pop.scale * popEase);

      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = `900 ${fontSize}px "SF Mono", Consolas, monospace`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(4, 7, 18, 0.85)';
      ctx.strokeText(pop.text, pop.x * R, pop.y * R);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x * R, pop.y * R);
    }
    ctx.restore();
  }
}

new CyberPulseGame();
