/**
 * Stillwater Adaptive Loading Splash Screen Controller
 *
 * Variable-duration, milestone-driven splash screen with 3 rotating watercolor
 * centerpieces (lotus, lantern, boat). Never uses a fixed timer:
 * - Fast cached boots still respect `minGraceMs` (default 950ms) to prevent a jarring flash.
 * - Normal & slow boots advance smoothly via real milestones (`setProgress`) plus gentle asymptotic creep.
 * - Stalled boots (>5.5s) cycle calm reassurance whispers while keeping water motion alive.
 * - Supports both `auto` handoff and `tap` handoff (recommended on mobile/Safari to unlock Tone.js audio).
 */

import './splashScreen.css';

export type SplashVariant = 'lotus' | 'lantern' | 'boat';
export type SplashPaletteId = 'midnight' | 'dawn' | 'jade' | 'dusk';
export type SplashEntryMode = 'auto' | 'tap';

export interface SplashStrings {
  title: string;
  enterCue: string;
  ready: string;
  stages: Record<SplashVariant, [string, string, string]>;
  slowWhispers: string[];
}

export interface SplashOptions {
  /** Base path where lotus.webp, lantern.webp, boat.webp are served (default: relative to vite base) */
  assetBaseUrl?: string;
  /** Initial TimeOfDay palette matching saved game state (default: 'midnight') */
  palette?: SplashPaletteId;
  /** Force a specific centerpiece or omit to rotate automatically via localStorage */
  variant?: SplashVariant;
  /** Minimum display duration in ms to avoid sub-second flashes on fast cached loads (default: 950) */
  minGraceMs?: number;
  /** 'auto' dissolves immediately when ready; 'tap' waits for first gesture to unlock audio */
  entryMode?: SplashEntryMode;
  /** Localized strings (wire from Paraglide JS messages) */
  strings?: Partial<SplashStrings>;
  /** Fired right when the user taps to enter (ideal place to call Tone.start() / AudioContext.resume()) */
  onUserGesture?: () => void;
  /** Fired once the dissolve transition finishes and the splash DOM has been removed */
  onComplete?: () => void;
}

export interface SplashController {
  readonly variant: SplashVariant;
  /** Report real loading progress in [0, 1] and optional stage index (0..2) */
  setProgress(progress: number, stageIndex?: number): void;
  /** Smoothly transition the splash water palette if saved TimeOfDay is loaded asynchronously */
  setPalette(palette: SplashPaletteId): void;
  /** Signal that Renderer, Rapier2D WASM, Audio, and initial Pond Chunks are ready */
  markReady(): void;
  /** Immediately tear down DOM, listeners, and requestAnimationFrame loop */
  destroy(): void;
}

type Rgb = [number, number, number];

interface PaletteDef {
  water: Rgb;
  patchDark: Rgb;
  wake: Rgb;
  amber: Rgb;
  amberCore: Rgb;
  mote: Rgb;
}

const PALETTES: Record<SplashPaletteId, PaletteDef> = {
  midnight: {
    water: [21, 31, 40],
    patchDark: [15, 23, 31],
    wake: [150, 182, 196],
    amber: [240, 184, 90],
    amberCore: [255, 246, 214],
    mote: [244, 212, 130],
  },
  dawn: {
    water: [43, 59, 73],
    patchDark: [33, 47, 60],
    wake: [224, 206, 196],
    amber: [244, 194, 122],
    amberCore: [255, 248, 224],
    mote: [246, 226, 202],
  },
  jade: {
    water: [23, 51, 53],
    patchDark: [16, 38, 40],
    wake: [164, 208, 196],
    amber: [242, 202, 112],
    amberCore: [255, 250, 224],
    mote: [182, 236, 206],
  },
  dusk: {
    water: [35, 31, 42],
    patchDark: [25, 22, 31],
    wake: [218, 182, 152],
    amber: [246, 176, 86],
    amberCore: [255, 242, 204],
    mote: [238, 168, 112],
  },
};

const DEFAULT_STRINGS: SplashStrings = {
  title: 'STILLWATER',
  enterCue: 'Tap anywhere to enter',
  ready: 'Stillwater awaits',
  stages: {
    lotus: [
      'Listening to the shallows...',
      'Parting the quiet mist...',
      'Opening the first petal...',
    ],
    lantern: ['Folding the paper...', 'Kindling the wick...', 'Setting the light adrift...'],
    boat: ['Untying the mooring...', 'Dipping the oar...', 'Finding the quiet current...'],
  },
  slowWhispers: [
    'Still gathering the quiet...',
    'Almost ready on the water...',
    'Taking a gentle moment longer...',
  ],
};

const VARIANT_ORDER: SplashVariant[] = ['lotus', 'lantern', 'boat'];
const STORAGE_KEY = 'stillwater_splash_variant_idx';

function pickNextVariant(): SplashVariant {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const prev = raw === null ? -1 : Number(raw);
    const next = (Number.isFinite(prev) ? prev + 1 : 0) % VARIANT_ORDER.length;
    window.localStorage.setItem(STORAGE_KEY, String(next));
    return VARIANT_ORDER[next];
  } catch {
    return VARIANT_ORDER[Math.floor(Math.random() * VARIANT_ORDER.length)];
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t: number): number {
  return 1 - (1 - clamp(t, 0, 1)) ** 3;
}

function blendRgb(cur: Rgb, tgt: Rgb, t: number): void {
  cur[0] = lerp(cur[0], tgt[0], t);
  cur[1] = lerp(cur[1], tgt[1], t);
  cur[2] = lerp(cur[2], tgt[2], t);
}

function rgbStr(c: Rgb, a = 1): string {
  return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;
}

export function mountSplashScreen(options: SplashOptions = {}): SplashController {
  const assetBaseUrl = (options.assetBaseUrl ?? `${import.meta.env.BASE_URL}assets/splash`).replace(
    /\/+$/,
    '',
  );
  const variant: SplashVariant = options.variant ?? pickNextVariant();
  const minGraceSec = (options.minGraceMs ?? 950) / 1000;
  const entryMode: SplashEntryMode = options.entryMode ?? 'tap';
  const strings: SplashStrings = {
    ...DEFAULT_STRINGS,
    ...options.strings,
    stages: { ...DEFAULT_STRINGS.stages, ...(options.strings?.stages ?? {}) },
  };

  let targetPalette: SplashPaletteId = options.palette ?? 'midnight';
  const curPal: PaletteDef = JSON.parse(JSON.stringify(PALETTES[targetPalette]));

  const reducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  // Build lightweight DOM overlay
  const root = document.createElement('div');
  root.className = 'sw-splash-root';
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');

  const canvas = document.createElement('canvas');
  canvas.className = 'sw-splash-canvas';
  canvas.setAttribute('aria-label', 'Stillwater loading');

  const vignette = document.createElement('div');
  vignette.className = 'sw-splash-vignette';

  const overlay = document.createElement('div');
  overlay.className = 'sw-splash-overlay';

  const spacer = document.createElement('div');
  spacer.className = 'sw-splash-spacer';

  const titleEl = document.createElement('h1');
  titleEl.className = 'sw-splash-title';
  titleEl.textContent = strings.title;

  const whisperEl = document.createElement('p');
  whisperEl.className = 'sw-splash-whisper';
  whisperEl.textContent = strings.stages[variant][0];

  const cueEl = document.createElement('span');
  cueEl.className = 'sw-splash-cue';
  cueEl.textContent = strings.enterCue;

  overlay.append(spacer, titleEl, whisperEl, cueEl);
  root.append(canvas, vignette, overlay);
  document.body.appendChild(root);

  const context = canvas.getContext('2d');
  if (!context) {
    return {
      variant,
      setProgress: () => {},
      setPalette: () => {},
      markReady: () => {
        root.remove();
        options.onComplete?.();
      },
      destroy: () => root.remove(),
    };
  }
  // Narrowed once here so every draw helper below can use `ctx` without assertions.
  const ctx: CanvasRenderingContext2D = context;

  // Load chosen watercolor centerpiece (WebP primary, PNG fallback)
  const artImg = new Image();
  artImg.decoding = 'async';
  artImg.onerror = () => {
    if (!artImg.src.endsWith('.png')) {
      artImg.src = `${assetBaseUrl}/${variant}.png`;
    }
  };
  artImg.src = `${assetBaseUrl}/${variant}.webp`;

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  type State = 'booting' | 'ready_wait' | 'dissolving' | 'done';
  let state: State = 'booting';
  let isReadyFlag = false;
  let artAlpha = 0;
  let bootElapsed = 0;
  let elapsed = 0;
  let dissolveT = 0;
  let targetProgress = 0.06;
  let visualProgress = 0;
  let slowWhisperClock = 0;
  let slowWhisperIdx = 0;
  let lastWhisper = '';
  let whisperTimer: number | null = null;
  let ambientRippleClock = 0.8;
  let lastOarSplashPhase = 0;
  let rafId = 0;
  let destroyed = false;

  const ripples: Array<{
    x: number;
    y: number;
    maxR: number;
    age: number;
    dur: number;
    alpha: number;
    warm: boolean;
  }> = [];
  const motes: Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    phase: number;
    freq: number;
  }> = [];
  const depthClouds = [
    { nx: 0.22, ny: 0.27, rx: 0.24, ry: 0.14, phase: 0.4 },
    { nx: 0.78, ny: 0.62, rx: 0.25, ry: 0.15, phase: 2.1 },
    { nx: 0.28, ny: 0.78, rx: 0.21, ry: 0.13, phase: 4.0 },
    { nx: 0.74, ny: 0.22, rx: 0.2, ry: 0.12, phase: 5.2 },
  ];
  const waveStrokes = Array.from({ length: 16 }, (_, i) => ({
    nx: (((i * 37) % 94) + 3) / 100,
    ny: (((i * 53) % 90) + 5) / 100,
    len: 16 + (i % 4) * 8,
    phase: i * 1.1,
  }));

  function spawnRipple(
    x: number,
    y: number,
    maxR: number,
    dur: number,
    alpha = 0.42,
    warm = false,
  ): void {
    ripples.push({ x, y, maxR, age: 0, dur, alpha, warm });
  }

  function initMotes(): void {
    motes.length = 0;
    const count = width < 600 ? 16 : 24;
    for (let i = 0; i < count; i++) {
      motes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 10,
        vy: -3 - Math.random() * 8,
        r: 1.3 + Math.random() * 2.0,
        phase: Math.random() * Math.PI * 2,
        freq: 1.0 + Math.random() * 1.5,
      });
    }
  }

  function resize(): void {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (motes.length === 0) initMotes();
  }

  function getAnchor() {
    const minDim = Math.min(width, height);
    const scale = clamp(minDim / 620, 0.58, 1.24);
    const centerY = height < 460 ? height * 0.34 : height * 0.37;
    return { x: width * 0.5, y: centerY, waterY: centerY + 58 * scale, scale };
  }

  function setWhisper(text: string): void {
    if (text === lastWhisper || destroyed) return;
    lastWhisper = text;
    whisperEl.classList.remove('is-visible');
    if (whisperTimer !== null) window.clearTimeout(whisperTimer);
    whisperTimer = window.setTimeout(() => {
      if (destroyed || state === 'done') return;
      whisperEl.textContent = text;
      whisperEl.classList.add('is-visible');
    }, 150);
  }

  function triggerDissolve(): void {
    if (state === 'dissolving' || state === 'done') return;
    state = 'dissolving';
    dissolveT = 0;
    overlay.classList.add('is-dissolved');
    root.classList.add('is-dissolved');
    const cp = getAnchor();
    spawnRipple(cp.x, cp.waterY, Math.max(width, height) * 0.48, 2.2, 0.45, true);
  }

  function enterReadyState(): void {
    if (state !== 'booting') return;
    visualProgress = 1;
    targetProgress = 1;
    setWhisper(strings.ready);
    titleEl.classList.add('is-ready');
    if (entryMode === 'tap') {
      state = 'ready_wait';
      cueEl.classList.add('is-visible');
    } else {
      triggerDissolve();
    }
  }

  function drawCenterpiece(cp: ReturnType<typeof getAnchor>, prog: number, alpha: number): void {
    const s = cp.scale;
    const m = reducedMotion ? 0.25 : 1;
    const ready = artImg.complete && artImg.naturalWidth > 0;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (variant === 'lotus') {
      const open = clamp(0.18 + prog * 0.82, 0.18, 1.0);
      const breathe = Math.sin(elapsed * 1.25 * m) * 0.024;
      const bob = Math.sin(elapsed * 1.15 * m) * 3.0 * s;
      const sway = Math.sin(elapsed * 0.72 * m) * 0.018;
      const cx = cp.x;
      const cy = cp.y + 4 * s + bob;
      const size = 216 * s;

      const glowR = lerp(74, 154, open) * s;
      const glow = ctx.createRadialGradient(cx, cy + 8 * s, 6, cx, cy + 8 * s, glowR);
      glow.addColorStop(0, rgbStr(curPal.amber, 0.28 * open));
      glow.addColorStop(0.55, rgbStr(curPal.wake, 0.1 * open));
      glow.addColorStop(1, rgbStr(curPal.amber, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy + 8 * s, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(7, 12, 17, 0.36)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 48 * s, 82 * s * lerp(0.9, 1.02, open), 22 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sway);
      ctx.scale(lerp(0.86, 1.0, open) + breathe, lerp(0.82, 1.0, open) + breathe * 0.7);
      if (ready && artAlpha > 0.001) {
        ctx.globalAlpha = alpha * artAlpha;
        ctx.drawImage(artImg, -size * 0.5, -size * 0.5, size, size);
      }

      ctx.globalCompositeOperation = 'screen';
      const stR = lerp(24, 52, open) * s * (0.78 + 0.22 * Math.sin(elapsed * 2.1 * m));
      const stG = ctx.createRadialGradient(0, -14 * s, 2, 0, -14 * s, stR);
      stG.addColorStop(0, rgbStr(curPal.amberCore, 0.42 * open));
      stG.addColorStop(0.55, rgbStr(curPal.amber, 0.22 * open));
      stG.addColorStop(1, rgbStr(curPal.amber, 0));
      ctx.fillStyle = stG;
      ctx.beginPath();
      ctx.arc(0, -14 * s, stR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (variant === 'lantern') {
      const kindle = clamp(0.24 + prog * 0.76, 0.24, 1.0);
      const bob = Math.sin(elapsed * 1.35 * m) * 3.4 * s;
      const sway = Math.sin(elapsed * 0.8 * m) * 0.026;
      const flicker =
        0.93 + Math.sin(elapsed * 5.0 * m) * 0.045 + Math.sin(elapsed * 8.7 * m) * 0.025;
      const cx = cp.x;
      const cy = cp.y - 2 * s + bob;
      const size = 212 * s;

      const glowR = lerp(82, 185, kindle) * s * flicker;
      const g = ctx.createRadialGradient(cx, cy + 12 * s, 6, cx, cy + 12 * s, glowR);
      g.addColorStop(0, rgbStr(curPal.amber, 0.4 * kindle));
      g.addColorStop(0.45, rgbStr(curPal.amber, 0.14 * kindle));
      g.addColorStop(1, rgbStr(curPal.amber, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy + 12 * s, glowR, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 3; i++) {
        const wBar =
          (46 - i * 11) * s * (0.7 + 0.3 * kindle) + Math.sin(elapsed * 2.2 * m + i * 1.3) * 4 * s;
        const ry = cp.waterY + (14 + i * 9) * s;
        ctx.fillStyle = rgbStr(curPal.amber, (0.36 - i * 0.09) * kindle * flicker);
        ctx.beginPath();
        ctx.roundRect(cx - wBar * 0.5, ry, wBar, 2.6 * s, 1.3 * s);
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(7, 12, 17, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 62 * s, 72 * s, 18 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sway);
      const bScale = 1 + Math.sin(elapsed * 1.4 * m) * 0.012;
      ctx.scale(bScale, bScale);
      if (ready && artAlpha > 0.001) {
        ctx.globalAlpha = alpha * artAlpha;
        ctx.drawImage(artImg, -size * 0.5, -size * 0.5, size, size);
      }

      ctx.globalCompositeOperation = 'screen';
      const flameR = lerp(32, 68, kindle) * s * flicker;
      const fg = ctx.createRadialGradient(-2 * s, 10 * s, 2, -2 * s, 10 * s, flameR);
      fg.addColorStop(0, rgbStr(curPal.amberCore, 0.52 * kindle * flicker));
      fg.addColorStop(0.5, rgbStr(curPal.amber, 0.24 * kindle * flicker));
      fg.addColorStop(1, rgbStr(curPal.amber, 0));
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(-2 * s, 10 * s, flameR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const strokeT = (elapsed * 0.26 * m) % 1;
      const bob = Math.sin(elapsed * 1.25 * m) * 3.0 * s;
      const driftX = Math.sin(elapsed * 0.65 * m) * 4.5 * s;
      const pitch = Math.sin(strokeT * Math.PI * 2) * 0.032;
      const cx = cp.x;
      const cy = cp.y + 8 * s;
      const size = 236 * s;

      if (strokeT > 0.18 && lastOarSplashPhase <= 0.18) {
        spawnRipple(cx + driftX + 74 * s, cy + 44 * s, 72 * s, 2.3, 0.38, false);
      }
      lastOarSplashPhase = strokeT;

      const haloR = 128 * s;
      const halo = ctx.createRadialGradient(cx + driftX, cy, 8, cx + driftX, cy, haloR);
      halo.addColorStop(0, rgbStr(curPal.wake, 0.14));
      halo.addColorStop(1, rgbStr(curPal.wake, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx + driftX, cy, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(7, 12, 17, 0.36)';
      ctx.beginPath();
      ctx.ellipse(cx + driftX - 4 * s, cy + 44 * s, 88 * s, 18 * s, -0.06, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx + driftX, cy + bob);
      ctx.rotate(pitch);
      if (ready && artAlpha > 0.001) {
        ctx.globalAlpha = alpha * artAlpha;
        ctx.drawImage(artImg, -size * 0.5, -size * 0.5, size, size);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  function drawProgressRing(cp: ReturnType<typeof getAnchor>, prog: number, alpha: number): void {
    const s = cp.scale;
    const rx = 104 * s;
    const ry = 34 * s;
    const cy = cp.waterY;

    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.strokeStyle = rgbStr(curPal.wake, 0.14);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(cp.x, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    const sweep = Math.PI * 2 * clamp(prog, 0.04, 1);
    ctx.strokeStyle = rgbStr(curPal.amber, 0.42 + 0.42 * prog);
    ctx.lineWidth = 1.85;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(cp.x, cy, rx, ry, 0, -Math.PI * 0.5, -Math.PI * 0.5 + sweep);
    ctx.stroke();

    if (state === 'booting' && !reducedMotion) {
      const orbA = -Math.PI * 0.5 + sweep;
      const ox = cp.x + Math.cos(orbA) * rx;
      const oy = cy + Math.sin(orbA) * ry;
      const dotG = ctx.createRadialGradient(ox, oy, 0.5, ox, oy, 9.5 * s);
      dotG.addColorStop(0, rgbStr(curPal.amberCore, 0.92));
      dotG.addColorStop(1, rgbStr(curPal.amber, 0));
      ctx.fillStyle = dotG;
      ctx.beginPath();
      ctx.arc(ox, oy, 9.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  let lastTime = performance.now();

  function tick(now: number): void {
    if (destroyed) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    elapsed += dt;

    // Ease the watercolor illustration in once its source has loaded
    // (0 → 1 over ~0.33s) instead of popping in on the first frame.
    if (artImg.complete && artImg.naturalWidth > 0 && artAlpha < 1) {
      artAlpha = Math.min(1, artAlpha + dt * 3.0);
    }

    const tgt = PALETTES[targetPalette];
    const bt = Math.min(1, dt * 3.0);
    blendRgb(curPal.water, tgt.water, bt);
    blendRgb(curPal.patchDark, tgt.patchDark, bt);
    blendRgb(curPal.wake, tgt.wake, bt);
    blendRgb(curPal.amber, tgt.amber, bt);
    blendRgb(curPal.amberCore, tgt.amberCore, bt);
    blendRgb(curPal.mote, tgt.mote, bt);

    const cp = getAnchor();

    if (state === 'booting') {
      bootElapsed += dt;
      // Gentle asymptotic creep up to 0.92 so slow connections never look frozen
      if (!isReadyFlag) {
        const creepCeiling = Math.min(0.92, targetProgress + 0.14);
        targetProgress = lerp(targetProgress, creepCeiling, Math.min(1, dt * 0.18));
      }
      visualProgress = lerp(
        visualProgress,
        isReadyFlag ? 1 : targetProgress,
        Math.min(1, dt * 4.5),
      );

      if (bootElapsed > 5.5 && !isReadyFlag) {
        slowWhisperClock += dt;
        if (slowWhisperClock > 3.6) {
          slowWhisperClock = 0;
          setWhisper(strings.slowWhispers[slowWhisperIdx % strings.slowWhispers.length]);
          slowWhisperIdx++;
        }
      }

      if (isReadyFlag && bootElapsed >= minGraceSec) {
        enterReadyState();
      }

      ambientRippleClock -= dt;
      if (ambientRippleClock <= 0) {
        spawnRipple(cp.x, cp.waterY, cp.scale * 124, 2.5, 0.26, variant === 'lantern');
        ambientRippleClock = 1.65;
      }
    } else if (state === 'dissolving') {
      dissolveT = Math.min(1, dissolveT + dt * 1.05);
      if (dissolveT >= 1) {
        state = 'done';
        cleanup();
        options.onComplete?.();
        return;
      }
    }

    // Draw background water
    ctx.fillStyle = rgbStr(curPal.water, 1);
    ctx.fillRect(0, 0, width, height);

    for (const c of depthClouds) {
      const cx = c.nx * width + Math.sin(elapsed * 0.15 + c.phase) * 16;
      const cy = c.ny * height + Math.cos(elapsed * 0.11 + c.phase) * 11;
      const rad = Math.max(width * c.rx, height * c.ry);
      const grad = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
      grad.addColorStop(0, rgbStr(curPal.patchDark, 0.44));
      grad.addColorStop(1, rgbStr(curPal.patchDark, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, width * c.rx, height * c.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.lineCap = 'round';
    ctx.lineWidth = 1.1;
    for (const st of waveStrokes) {
      const sx = ((st.nx * width + elapsed * 3.2) % (width + 60)) - 30;
      const sy = st.ny * height + Math.sin(elapsed * 0.7 + st.phase) * 2.0;
      const a = 0.09 + 0.05 * Math.sin(elapsed * 0.9 + st.phase);
      ctx.strokeStyle = rgbStr(curPal.wake, a);
      ctx.beginPath();
      ctx.moveTo(sx - st.len * 0.5, sy);
      ctx.quadraticCurveTo(sx, sy + 1.6, sx + st.len * 0.5, sy);
      ctx.stroke();
    }

    // Draw expanding water ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.age += dt;
      if (rp.age >= rp.dur) {
        ripples.splice(i, 1);
        continue;
      }
      const t = rp.age / rp.dur;
      const rx = lerp(14, rp.maxR, easeOutCubic(t));
      const ry = rx * 0.42;
      const a = rp.alpha * (1 - t);
      ctx.strokeStyle = rp.warm ? rgbStr(curPal.amber, a) : rgbStr(curPal.wake, a);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const splashAlpha = state === 'dissolving' ? 1 - easeOutCubic(dissolveT) : 1;
    if (splashAlpha > 0.01) {
      drawProgressRing(cp, visualProgress, splashAlpha);
      drawCenterpiece(cp, visualProgress, splashAlpha);
    }

    // Draw drifting warm firefly motes
    const mScale = reducedMotion ? 0.25 : 1;
    for (const m of motes) {
      m.x += (m.vx + Math.sin(elapsed * 0.55 + m.phase) * 8) * dt * mScale;
      m.y += (m.vy + Math.cos(elapsed * 0.45 + m.phase) * 5) * dt * mScale;
      if (m.x < -25) m.x = width + 25;
      if (m.x > width + 25) m.x = -25;
      if (m.y < -25) m.y = height + 25;
      if (m.y > height + 25) m.y = -25;
      const tw = 0.35 + 0.65 * Math.sin(elapsed * m.freq + m.phase);
      const g = ctx.createRadialGradient(m.x, m.y, 0.2, m.x, m.y, m.r * 4.0);
      g.addColorStop(0, rgbStr(curPal.mote, tw * 0.64));
      g.addColorStop(1, rgbStr(curPal.mote, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 4.0, 0, Math.PI * 2);
      ctx.fill();
    }

    rafId = window.requestAnimationFrame(tick);
  }

  function onPointerDown(e: PointerEvent): void {
    spawnRipple(e.clientX, e.clientY, 110, 2.0, 0.42, true);
    if (state === 'ready_wait') {
      options.onUserGesture?.();
      triggerDissolve();
    }
  }

  function onEnterKey(e: KeyboardEvent): void {
    if (state !== 'ready_wait') return;
    if (e.key !== 'Enter' && e.code !== 'NumpadEnter' && e.key !== ' ') return;
    e.preventDefault();
    options.onUserGesture?.();
    triggerDissolve();
  }

  function cleanup(): void {
    if (destroyed) return;
    destroyed = true;
    window.cancelAnimationFrame(rafId);
    if (whisperTimer !== null) window.clearTimeout(whisperTimer);
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('keydown', onEnterKey);
    root.remove();
  }

  window.addEventListener('resize', resize);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('keydown', onEnterKey);
  resize();
  initMotes();

  window.setTimeout(() => {
    if (!destroyed) {
      titleEl.classList.add('is-visible');
      whisperEl.classList.add('is-visible');
    }
  }, 160);

  rafId = window.requestAnimationFrame(tick);

  return {
    variant,
    setProgress(progress: number, stageIndex?: number) {
      if (destroyed || state !== 'booting') return;
      targetProgress = Math.max(targetProgress, clamp(progress, 0, 0.98));
      if (typeof stageIndex === 'number') {
        const clampedStage = clamp(Math.floor(stageIndex), 0, 2);
        setWhisper(strings.stages[variant][clampedStage]);
        const cp = getAnchor();
        spawnRipple(cp.x, cp.waterY, cp.scale * 135, 2.4, 0.34, true);
      }
    },
    setPalette(palette: SplashPaletteId) {
      if (PALETTES[palette]) targetPalette = palette;
    },
    markReady() {
      isReadyFlag = true;
      targetProgress = 1;
      if (bootElapsed >= minGraceSec && state === 'booting') {
        enterReadyState();
      }
    },
    destroy: cleanup,
  };
}
