import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { WORLD_SIZE_X, WORLD_SIZE_Z, toroidalDeltaX, toroidalDeltaZ } from './content/biomes';
import {
  ISO_SQUASH,
  type PondPalette,
  type TimeOfDay,
  type WeatherMode,
  rgbToHex,
  worldToIso,
  worldToIsoInto,
} from './content/palettes';
import { createRadialGlowTexture, loadGoldenLineArtStampTexture } from './render/textures';
import { clamp, lerp } from './sim/physics/rowingSim';

import type { WakeSample } from './render/world/worldTypes';

export interface FireflyAnchor {
  x: number;
  z: number;
  kind: 'shrine' | 'reed' | 'willow' | 'bank';
}

export type { WakeSample };

interface Ripple {
  x: number;
  z: number;
  r: number;
  maxR: number;
  age: number;
  maxAge: number;
  width: number;
  alpha: number;
  colorOverride?: number;
}

export interface SoftWaterRingOptions {
  startRadius?: number;
  endRadius?: number;
  duration?: number;
  maxAlpha?: number;
  color?: number;
  delay?: number;
  width?: number;
}

interface SoftWaterRing {
  x: number;
  z: number;
  age: number;
  duration: number;
  startRadius: number;
  endRadius: number;
  maxAlpha: number;
  color?: number;
  delay: number;
  width: number;
}

interface Droplet {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  age: number;
  maxAge: number;
  size: number;
  tint?: number;
}

interface Eddy {
  x: number;
  z: number;
  r: number;
  age: number;
  maxAge: number;
  spin: number;
}

interface FloatingPetal {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  age: number;
  maxAge: number;
  rot: number;
  tint: number;
}

interface PropBubble {
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  age: number;
  maxAge: number;
}

interface ScreenRainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface FireflyTrailPoint {
  x: number;
  z: number;
  h: number;
}

type FireflyFlashState = 'rest' | 'rise' | 'decay';

interface AutonomousFirefly {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  anchorX: number;
  anchorZ: number;
  anchorKind: FireflyAnchor['kind'];
  wanderAngle: number;
  wanderTimer: number;
  flashState: FireflyFlashState;
  flashAge: number;
  flashDuration: number;
  restDuration: number;
  prev1: FireflyTrailPoint;
  prev2: FireflyTrailPoint;
  hueVariant: number;
  orbitDir: number;
  phase: number;
  haloSprite: Sprite;
}

interface AwakeningMote {
  sprite: Sprite;
  startX: number;
  startZ: number;
  ctrlX: number;
  ctrlZ: number;
  targetX: number;
  targetZ: number;
  delay: number;
  age: number;
  duration: number;
  baseScale: number;
  swayAmp: number;
  swayPhase: number;
  peakHeight: number;
  tint: number;
}

interface BreezeWisp {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  age: number;
  maxAge: number;
  phase: number;
  size: number;
  tailLen: number;
  isFluff: boolean;
}

interface MistPool {
  sprite: Sprite;
  x: number;
  z: number;
  driftX: number;
  driftZ: number;
  scaleX: number;
  scaleY: number;
  baseAlpha: number;
  phase: number;
  isOver: boolean;
}

interface ConvergenceMote {
  sprite: Sprite;
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  age: number;
  maxAge: number;
  baseScale: number;
  phase: number;
  swirl: number;
}

interface WaterStampReflection {
  id: string;
  wx: number;
  wz: number;
  age: number;
  duration: number;
  sprite: Sprite;
  glowSprite: Sprite;
  baseScaleX: number;
  baseScaleY: number;
  sized: boolean;
  handoffFired: boolean;
  onHandoff: (wx: number, wz: number) => void;
}

interface WaterHeadphoneCue {
  wx: number;
  wz: number;
  age: number;
  delay: number;
  fadeIn: number;
  hold: number;
  fadeOut: number;
  tint: number;
  reducedMotion: boolean;
  container: Container;
  glowSprite: Sprite;
  iconGfx: Graphics;
  labelText: Text;
}

interface ScreenJournalMote {
  sprite: Sprite;
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  targetX: number;
  targetY: number;
  delay: number;
  age: number;
  duration: number;
  baseScale: number;
  swayAmp: number;
  swayPhase: number;
  onArrived?: () => void;
}

const SILENT_OAR_SILVER = 0xd8e8f2;
const FIREFLY_COUNT = 34;
const FIREFLY_RECYCLE_DIST = 980;
const FIREFLY_RISE_SEC = 0.18;
const FIREFLY_PEAK_CHARTREUSE = 0xe8f078;
const FIREFLY_WARM_GOLD = 0xf4cf76;
const FIREFLY_SUMI_CORE = 0x10161b;

function lerpHexColor(a: number, b: number, t: number): number {
  const k = clamp(t, 0, 1);
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

/**
 * Quiet, editorial fluid VFX engine:
 * - Delicate tapering curved crescent wake ripples (no harsh continuous rails)
 * - Tiny logarithmic spiral vortex right at oar entry
 * - 34 autonomous world-space fireflies anchored to shrines, reeds, willows, and banks
 * - Two-layer rain overhaul: screen-space diagonal falling streaks + overcast wash + world-space surface rings
 */
export class PondVfx {
  public readonly shimmerLayer = new Container();
  public readonly underLayer = new Container();
  public readonly overLayer = new Container();
  public readonly screenRainLayer = new Container();
  public readonly screenMoteLayer = new Container();
  public readonly wake: WakeSample[] = [];

  private readonly shimmerGfx = new Graphics();
  private readonly underGfx = new Graphics();
  private readonly underMistLayer = new Container();
  private readonly fireflyReflectGfx = new Graphics();
  private readonly waterStampGfx = new Graphics();
  private readonly waterStampLayer = new Container();
  private readonly overGfx = new Graphics();
  private readonly overMistLayer = new Container();
  private readonly awakeningLayer = new Container();
  private readonly convergenceLayer = new Container();
  private readonly fireflyHaloLayer = new Container();
  private readonly fireflyBodyGfx = new Graphics();
  private readonly screenRainGfx = new Graphics();
  private readonly glowTex: Texture;

  private readonly ripples: Ripple[] = [];
  private readonly softRings: SoftWaterRing[] = [];
  private readonly waterStampReflections: WaterStampReflection[] = [];
  private waterHeadphoneCue: WaterHeadphoneCue | null = null;
  private readonly screenMotes: ScreenJournalMote[] = [];
  private readonly droplets: Droplet[] = [];
  private readonly eddies: Eddy[] = [];
  private readonly petals: FloatingPetal[] = [];
  private readonly propBubbles: PropBubble[] = [];
  private readonly screenRain: ScreenRainDrop[] = [];
  private readonly fireflies: AutonomousFirefly[] = [];
  private readonly awakeningMotes: AwakeningMote[] = [];
  private readonly breezeWisps: BreezeWisp[] = [];
  private readonly mistPools: MistPool[] = [];
  private readonly convergenceMotes: ConvergenceMote[] = [];

  private wakeTimer = 0;
  private rainRingTimer = 0;
  private rainPlinkTimer = 0;
  private rainOvercastAlpha = 0;
  private breezeWispTimer = 0;
  private breezeAlpha = 0;
  private mistAlpha = 0;
  private fireflyAmbientAlpha = 0;
  private firefliesSeeded = false;
  private firefliesSeededWithAnchors = false;
  private fireflyTrailTimer = 0;
  private currentSilentGlideAlpha = 0;
  private readonly shrineFireflyCharge = new Map<string, number>();
  private lastShrineAnchors: readonly FireflyAnchor[] = [];

  constructor() {
    this.shimmerLayer.addChild(this.shimmerGfx);
    this.underLayer.addChild(this.underMistLayer, this.underGfx, this.fireflyReflectGfx);
    this.underLayer.addChild(this.waterStampGfx, this.waterStampLayer);
    this.overLayer.addChild(
      this.overMistLayer,
      this.overGfx,
      this.awakeningLayer,
      this.convergenceLayer,
      this.fireflyHaloLayer,
      this.fireflyBodyGfx,
    );
    this.screenRainLayer.addChild(this.screenRainGfx);

    // True continuous exponential-falloff radial glow texture (zero banding!)
    this.glowTex = createRadialGlowTexture(48);

    // 34 autonomous world-space fireflies with radial glow halos and staggered natural flash cycles
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const haloSprite = new Sprite(this.glowTex);
      haloSprite.anchor.set(0.5);
      haloSprite.blendMode = 'screen';
      haloSprite.alpha = 0;
      haloSprite.visible = false;
      this.fireflyHaloLayer.addChild(haloSprite);

      const flashDuration = 0.57 + Math.random() * 0.16;
      const restDuration = 1.5 + Math.random() * 3.0;
      const roll = Math.random();
      let flashState: FireflyFlashState = 'rest';
      let flashAge = Math.random() * restDuration;
      if (roll < 0.08) {
        flashState = 'rise';
        flashAge = Math.random() * FIREFLY_RISE_SEC;
      } else if (roll < 0.28) {
        flashState = 'decay';
        flashAge = Math.random() * flashDuration;
      }

      this.fireflies.push({
        x: 0,
        z: 0,
        h: 16 + Math.random() * 24,
        vx: 0,
        vz: 0,
        vh: 0,
        anchorX: 0,
        anchorZ: 0,
        anchorKind: 'reed',
        wanderAngle: Math.random() * Math.PI * 2,
        wanderTimer: 0.4 + Math.random() * 1.8,
        flashState,
        flashAge,
        flashDuration,
        restDuration,
        prev1: { x: 0, z: 0, h: 16 },
        prev2: { x: 0, z: 0, h: 16 },
        hueVariant: Math.random(),
        orbitDir: i % 2 === 0 ? 1 : -1,
        phase: Math.random() * Math.PI * 2,
        haloSprite,
      });
    }

    // Soft low silver mist pools (radial-gradient textures, never hard-edged stacked circles)
    for (let i = 0; i < 12; i++) {
      const isOver = i >= 8;
      const sprite = new Sprite(this.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      sprite.tint = isOver ? 0xd2e0ea : 0xbdcdd9;
      sprite.alpha = 0;
      if (isOver) {
        this.overMistLayer.addChild(sprite);
      } else {
        this.underMistLayer.addChild(sprite);
      }
      const scaleX = isOver ? 6.5 + Math.random() * 4.5 : 8.5 + Math.random() * 6.0;
      this.mistPools.push({
        sprite,
        x: (Math.random() - 0.5) * 1500,
        z: (Math.random() - 0.5) * 1200,
        driftX: (isOver ? 16 : 11) + Math.random() * 10,
        driftZ: (Math.random() - 0.5) * 4,
        scaleX,
        scaleY: scaleX * ISO_SQUASH * (0.72 + Math.random() * 0.25),
        baseAlpha: isOver ? 0.08 + Math.random() * 0.05 : 0.11 + Math.random() * 0.06,
        phase: Math.random() * Math.PI * 2,
        isOver,
      });
    }

    // 115 ultra-fine screen-space diagonal rain streaks
    for (let i = 0; i < 115; i++) {
      this.screenRain.push({
        x: Math.random() * 1920,
        y: Math.random() * 1080,
        len: 14 + Math.random() * 14,
        speed: 620 + Math.random() * 220,
        alpha: 0.14 + Math.random() * 0.16,
      });
    }

    // Pre-seed whisper-quiet crescent wake on frame 1
    for (let i = 0; i < 12; i++) {
      const age = (11 - i) * 0.14;
      this.wake.push({
        x: -36 - (11 - i) * 9,
        z: 0,
        nx: 0,
        nz: 1,
        age,
        maxAge: 2.2,
        speed: 42,
      });
    }
  }

  public spawnRipple(
    x: number,
    z: number,
    maxR = 42,
    maxAge = 1.6,
    width = 1.15,
    alpha = 0.62,
    colorOverride?: number,
  ): void {
    this.ripples.push({ x, z, r: 4, maxR, age: 0, maxAge, width, alpha, colorOverride });
    if (this.ripples.length > 120) this.ripples.shift();
  }

  /** Adds a stamp-shaped golden reflection beneath the boat, then hands it to the HUD. */
  public spawnWaterStampReflection(
    id: string,
    assetPath: string | null | undefined,
    wx: number,
    wz: number,
    tint: number,
    onHandoff: (wx: number, wz: number) => void,
  ): void {
    const glowSprite = new Sprite(this.glowTex);
    glowSprite.anchor.set(0.5);
    glowSprite.blendMode = 'screen';
    glowSprite.tint = tint;
    glowSprite.alpha = 0;

    const sprite = new Sprite();
    sprite.anchor.set(0.5);
    sprite.blendMode = 'screen';
    sprite.alpha = 0;
    sprite.tint = tint;
    this.waterStampLayer.addChild(glowSprite, sprite);
    const reflection: WaterStampReflection = {
      id,
      wx,
      wz,
      age: 0,
      duration: 3.35,
      sprite,
      glowSprite,
      // Stamp art loads asynchronously; base scales resolve once the texture arrives.
      baseScaleX: 0,
      baseScaleY: 0,
      sized: false,
      handoffFired: false,
      onHandoff,
    };
    if (assetPath) {
      void loadGoldenLineArtStampTexture(assetPath)
        .then((tex) => {
          if (tex && this.waterStampReflections.includes(reflection)) {
            sprite.texture = tex;
            sprite.tint = 0xffffff;
            reflection.sized = false;
          }
        })
        .catch(() => {
          // Missing stamp art degrades to the golden ring alone; ritual timing is unaffected.
        });
    }
    this.waterStampReflections.push(reflection);
    while (this.waterStampReflections.length > 4) {
      const oldest = this.waterStampReflections.shift();
      if (oldest) {
        if (!oldest.handoffFired) {
          oldest.handoffFired = true;
          oldest.onHandoff(oldest.wx, oldest.wz);
        }
        this.waterStampLayer.removeChild(oldest.glowSprite, oldest.sprite);
        oldest.glowSprite.destroy();
        oldest.sprite.destroy();
      }
    }
  }

  /**
   * Blooms an animated diegetic headphone suggestion directly on the pond surface at game start:
   * luminous hand-drawn headphones, pulsing spatial sound-wave arcs, concentric water ripples,
   * and italic serif water-light text that dissolves peacefully into the pond.
   */
  public spawnWaterHeadphoneCue(wx: number, wz: number, label: string, tint = 0xf4d896): void {
    this.destroyWaterHeadphoneCue();
    const container = new Container();
    const glowSprite = new Sprite(this.glowTex);
    glowSprite.anchor.set(0.5);
    glowSprite.blendMode = 'screen';
    glowSprite.tint = tint;
    glowSprite.alpha = 0;

    const iconGfx = new Graphics();
    iconGfx.blendMode = 'screen';

    const labelText = new Text({
      text: label,
      style: {
        fontFamily: 'Newsreader, Georgia, serif',
        fontStyle: 'italic',
        fontSize: 15,
        fill: 0xf4e7c6,
        letterSpacing: 0.7,
        dropShadow: {
          alpha: 0.55,
          angle: Math.PI / 2,
          blur: 6,
          color: 0x0b131a,
          distance: 1,
        },
      },
    });
    labelText.anchor.set(0.5);
    labelText.position.set(0, 34);
    labelText.alpha = 0;

    container.addChild(glowSprite, iconGfx, labelText);
    this.waterStampLayer.addChild(container);

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.waterHeadphoneCue = {
      wx,
      wz,
      age: 0,
      delay: 0.4,
      fadeIn: 0.95,
      hold: 7.6,
      fadeOut: 1.6,
      tint,
      reducedMotion,
      container,
      glowSprite,
      iconGfx,
      labelText,
    };
  }

  /** Gently nudges the water headphone cue toward its dissolve once it has been seen. */
  public dismissWaterHeadphoneCue(): void {
    const cue = this.waterHeadphoneCue;
    if (!cue) return;
    const minVisibleAge = cue.delay + cue.fadeIn + 2.2;
    const fadeStart = cue.delay + cue.fadeIn + cue.hold;
    if (cue.age < fadeStart) {
      cue.hold = Math.max(2.2, cue.age - cue.delay - cue.fadeIn + 0.6);
      if (cue.age < minVisibleAge) {
        cue.hold = 2.2;
      }
    }
  }

  public isWaterHeadphoneCueActive(): boolean {
    return this.waterHeadphoneCue !== null;
  }

  private destroyWaterHeadphoneCue(): void {
    const cue = this.waterHeadphoneCue;
    if (!cue) return;
    this.waterStampLayer.removeChild(cue.container);
    cue.container.destroy({ children: true });
    this.waterHeadphoneCue = null;
  }

  /**
   * Releases a serene ribbon of luminous golden water-light motes directly in PixiJS
   * screen space, drifting along a gentle S-curve to the Journal HUD icon.
   */
  public spawnJournalMoteRibbon(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    onArrived: () => void,
  ): void {
    const moteCount = 7;
    const midX = (startX + targetX) * 0.5;
    const midY = Math.min(startY, targetY) - 96;
    let notified = false;
    const notifyOnce = (): void => {
      if (notified) return;
      notified = true;
      onArrived();
    };

    for (let i = 0; i < moteCount; i++) {
      const sprite = new Sprite(this.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      sprite.tint = i === 0 ? 0xfff3cf : i % 2 === 0 ? 0xf6d992 : 0xe8c474;
      sprite.alpha = 0;
      sprite.position.set(startX, startY);
      this.screenMoteLayer.addChild(sprite);

      const spread = (i - (moteCount - 1) * 0.5) * 9;
      this.screenMotes.push({
        sprite,
        startX: startX + (Math.random() - 0.5) * 14,
        startY: startY + (Math.random() - 0.5) * 8,
        ctrlX: midX + spread * 1.4,
        ctrlY: midY + (i % 2 === 0 ? -10 : 12),
        targetX,
        targetY,
        delay: i * 0.055,
        age: 0,
        duration: 0.92 + i * 0.045,
        baseScale: i === 0 ? 0.62 : 0.44 - i * 0.032,
        swayAmp: 6 + (i % 3) * 3.5,
        swayPhase: i * 1.15,
        onArrived: i === 0 ? notifyOnce : undefined,
      });
    }
  }

  /** Single soft-stroked isometric water ring (trough ripples, hover confirmations, pickup splashes). */
  public spawnSoftWaterRing(x: number, z: number, options: SoftWaterRingOptions = {}): void {
    this.softRings.push({
      x,
      z,
      age: 0,
      duration: Math.max(0.1, options.duration ?? 2.2),
      startRadius: Math.max(0.5, options.startRadius ?? 10),
      endRadius: Math.max(1, options.endRadius ?? 32),
      maxAlpha: clamp(options.maxAlpha ?? 0.28, 0, 1),
      color: options.color,
      delay: Math.max(0, options.delay ?? 0),
      width: options.width ?? 1.0,
    });
    if (this.softRings.length > 72) this.softRings.shift();
  }

  public spawnBladeSplash(
    wx: number,
    wz: number,
    dirX: number,
    dirZ: number,
    count = 5,
    energy = 1,
  ): void {
    this.scatterFirefliesNear(wx, wz);
    const silverTint = this.currentSilentGlideAlpha > 0.05 ? SILENT_OAR_SILVER : undefined;
    this.spawnRipple(wx, wz, 32 + energy * 14, 1.4, 1.2, 0.68, silverTint);
    this.spawnRipple(wx, wz, 19 + energy * 8, 0.95, 0.9, 0.46, silverTint);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.45;
      const ca = Math.cos(spread);
      const sa = Math.sin(spread);
      const spd = (22 + Math.random() * 32) * energy;
      const vh = (40 + Math.random() * 34) * energy;
      this.droplets.push({
        x: wx + (Math.random() - 0.5) * 5,
        z: wz + (Math.random() - 0.5) * 5,
        h: 3 + Math.random() * 4,
        vx: (dirX * ca - dirZ * sa) * spd,
        vz: (dirX * sa + dirZ * ca) * spd,
        vh,
        age: 0,
        maxAge: (vh * 2) / 195 + 0.1,
        size: 1.2 + Math.random() * 1.1,
        tint: silverTint,
      });
    }
  }

  private shrinePoolKey(x: number, z: number): string {
    const wx = ((x % WORLD_SIZE_X) + WORLD_SIZE_X) % WORLD_SIZE_X;
    const wz = ((z % WORLD_SIZE_Z) + WORLD_SIZE_Z) % WORLD_SIZE_Z;
    return `${Math.round(wx / 32)},${Math.round(wz / 32)}`;
  }

  private getShrineCharge(x: number, z: number): number {
    return this.shrineFireflyCharge.get(this.shrinePoolKey(x, z)) ?? 1;
  }

  /** Drains nearby shrine firefly charge pools when oars splash, a bell chimes, or a lantern is released. */
  private drainShrinePoolsNear(wx: number, wz: number, radius: number, amount: number): void {
    const reach = radius + 45;
    for (const a of this.lastShrineAnchors) {
      if (a.kind !== 'shrine') continue;
      const d = Math.hypot(toroidalDeltaX(wx, a.x), toroidalDeltaZ(wz, a.z));
      if (d <= reach) {
        const key = this.shrinePoolKey(a.x, a.z);
        const cur = this.shrineFireflyCharge.get(key) ?? 1;
        const falloff = clamp(1 - d / reach, 0.35, 1);
        this.shrineFireflyCharge.set(key, clamp(cur - amount * falloff, 0, 1));
      }
    }
  }

  /** Depletes a shrine's firefly pool while the boat lingers beside it, then slowly refills it when undisturbed. */
  private updateShrineFireflyPools(
    dt: number,
    boatX: number,
    boatZ: number,
    anchors: readonly FireflyAnchor[] | undefined,
  ): void {
    if (anchors) {
      this.lastShrineAnchors = anchors;
      for (const a of anchors) {
        if (a.kind !== 'shrine') continue;
        const key = this.shrinePoolKey(a.x, a.z);
        if (!this.shrineFireflyCharge.has(key)) {
          this.shrineFireflyCharge.set(key, 1);
        }
        const d = Math.hypot(toroidalDeltaX(boatX, a.x), toroidalDeltaZ(boatZ, a.z));
        const cur = this.shrineFireflyCharge.get(key) ?? 1;
        if (d < 155) {
          // Gentle depletion while the boat lingers right beside the stone shrine
          this.shrineFireflyCharge.set(key, clamp(cur - 0.075 * dt, 0, 1));
        } else if (cur < 1) {
          // Slow natural refill (~42s from 0 -> 1) once undisturbed
          this.shrineFireflyCharge.set(key, clamp(cur + 0.024 * dt, 0, 1));
        }
      }
    }
  }

  /** Scatters nearby world-space fireflies upward and outward when oars splash or disturb the water. */
  public scatterFirefliesNear(wx: number, wz: number, radius = 120): void {
    this.drainShrinePoolsNear(wx, wz, radius, 0.26);
    if (!this.firefliesSeeded || radius <= 0) return;
    for (const ff of this.fireflies) {
      const dx = toroidalDeltaX(wx, ff.x);
      const dz = toroidalDeltaZ(wz, ff.z);
      const dist = Math.hypot(dx, dz);
      if (dist >= radius) continue;

      const strength = clamp(1 - dist / radius, 0.2, 1);
      let ox: number;
      let oz: number;
      if (dist > 0.001) {
        ox = dx / dist;
        oz = dz / dist;
      } else {
        const a = Math.random() * Math.PI * 2;
        ox = Math.cos(a);
        oz = Math.sin(a);
      }
      const impulse = (60 + Math.random() * 56) * strength;
      ff.vx += ox * impulse + (Math.random() - 0.5) * 18;
      ff.vz += oz * impulse + (Math.random() - 0.5) * 14;
      ff.vh += (28 + Math.random() * 28) * strength;
      ff.wanderAngle = Math.atan2(oz, ox) + (Math.random() - 0.5) * 0.55;
      ff.wanderTimer = 0.65 + Math.random() * 0.65;
      if (ff.flashState === 'rest' && Math.random() < 0.65) {
        ff.flashState = 'rise';
        ff.flashAge = 0;
      }
    }
  }

  /**
   * Spawns 1–2 gentle golden drifting motes + a soft guiding water ripple
   * drifting from the boat toward Lantern Cove's first unlit Shrine.
   */
  public spawnOpeningPullMote(fromX: number, fromZ: number, toX: number, toZ: number): void {
    const dx = toroidalDeltaX(fromX, toX);
    const dz = toroidalDeltaZ(fromZ, toZ);
    const dist = Math.hypot(dx, dz);
    const dirX = dist > 0.001 ? dx / dist : 1;
    const dirZ = dist > 0.001 ? dz / dist : 0;
    const perpX = -dirZ;
    const perpZ = dirX;
    const travelDist = clamp(dist * 0.58, 120, 360);
    const endX = fromX + dirX * travelDist;
    const endZ = fromZ + dirZ * travelDist;

    this.spawnSoftWaterRing(fromX + dirX * 26, fromZ + dirZ * 26, {
      startRadius: 10,
      endRadius: 58,
      duration: 2.3,
      maxAlpha: 0.36,
      color: 0xf4d88c,
      width: 1.15,
    });

    const bowSign = Math.random() < 0.5 ? 1 : -1;
    const moteCount = 2;
    for (let i = 0; i < moteCount; i++) {
      const sprite = new Sprite(this.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      const tint = i === 0 ? 0xf8e29c : FIREFLY_PEAK_CHARTREUSE;
      sprite.tint = tint;
      sprite.alpha = 0;
      this.awakeningLayer.addChild(sprite);

      const bow = (24 + i * 16) * (i === 0 ? bowSign : -bowSign * 0.65);
      this.awakeningMotes.push({
        sprite,
        startX: fromX + dirX * (10 + i * 8) + perpX * (i === 0 ? -5 : 7),
        startZ: fromZ + dirZ * (10 + i * 8) + perpZ * (i === 0 ? -4 : 6),
        ctrlX: fromX + dirX * travelDist * 0.52 + perpX * bow,
        ctrlZ: fromZ + dirZ * travelDist * 0.52 + perpZ * bow,
        targetX: endX + perpX * (i === 0 ? 0 : bow * 0.35),
        targetZ: endZ + perpZ * (i === 0 ? 0 : bow * 0.35),
        delay: i * 0.24,
        age: 0,
        duration: 3.4 + i * 0.45,
        baseScale: i === 0 ? 0.56 : 0.4,
        swayAmp: 9 + i * 5,
        swayPhase: i * 1.45,
        peakHeight: 24 - i * 4,
        tint,
      });
    }
  }

  /** Five soft gravity-arc droplets and one widening ring for the bottle's water lift. */
  public spawnBottlePickupSplash(wx: number, wz: number): void {
    this.spawnSoftWaterRing(wx, wz, {
      startRadius: 14,
      endRadius: 44,
      duration: 0.9,
      maxAlpha: 0.38,
      color: 0xe9dfca,
    });
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2 + (Math.random() - 0.5) * 0.32;
      const speed = 14 + Math.random() * 18;
      const vh = 58 + Math.random() * 24;
      this.droplets.push({
        x: wx + Math.cos(angle) * 2,
        z: wz + Math.sin(angle) * 1.5,
        h: 2 + Math.random() * 2,
        vx: Math.cos(angle) * speed,
        vz: Math.sin(angle) * speed * 0.72,
        vh,
        age: 0,
        maxAge: (vh * 2) / 195 + 0.1,
        size: 1.5 + Math.random(),
        tint: 0xf2e5ca,
      });
    }
  }

  public spawnDriveEddy(wx: number, wz: number, spin: number): void {
    this.eddies.push({ x: wx, z: wz, r: 4, age: 0, maxAge: 1.2, spin });
    if (this.eddies.length > 26) this.eddies.shift();
  }

  public spawnChimePulse(wx: number, wz: number, colorHex: number): void {
    this.spawnRipple(wx, wz, 160, 2.7, 1.7, 0.78, colorHex);
    this.spawnRipple(wx, wz, 102, 2.1, 1.15, 0.55, colorHex);
  }

  /**
   * Spawns a luminous curved ribbon of 20 golden fireflies & water motes flowing
   * gracefully toward the nearest darkened neighboring Water over ~5.0 seconds.
   */
  public spawnAwakeningThread(
    fromX: number,
    fromZ: number,
    targetX: number,
    targetZ: number,
  ): void {
    const dx = toroidalDeltaX(fromX, targetX);
    const dz = toroidalDeltaZ(fromZ, targetZ);
    const dist = Math.hypot(dx, dz);
    const cappedDist = Math.min(Math.max(dist, 160), 1180);
    const dirX = dist > 0.001 ? dx / dist : 1;
    const dirZ = dist > 0.001 ? dz / dist : 0;
    const perpX = -dirZ;
    const perpZ = dirX;
    const endX = fromX + dirX * cappedDist;
    const endZ = fromZ + dirZ * cappedDist;
    const bow = Math.min(220, cappedDist * 0.24) * (Math.random() < 0.5 ? 1 : -1);
    const ctrlX = fromX + dirX * cappedDist * 0.48 + perpX * bow;
    const ctrlZ = fromZ + dirZ * cappedDist * 0.48 + perpZ * bow;

    this.spawnSoftWaterRing(fromX, fromZ, {
      startRadius: 16,
      endRadius: 118,
      duration: 2.2,
      maxAlpha: 0.46,
      color: 0xf6d992,
      width: 1.5,
    });

    const moteCount = 20;
    for (let i = 0; i < moteCount; i++) {
      const sprite = new Sprite(this.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      const tint = i === 0 ? 0xfff5d4 : i % 3 === 0 ? 0xf6d992 : i % 3 === 1 ? 0xeec46c : 0xe4eef4;
      sprite.tint = tint;
      sprite.alpha = 0;
      this.awakeningLayer.addChild(sprite);

      const jitter = (Math.random() - 0.5) * 18;
      this.awakeningMotes.push({
        sprite,
        startX: fromX + (Math.random() - 0.5) * 20,
        startZ: fromZ + (Math.random() - 0.5) * 14,
        ctrlX: ctrlX + perpX * jitter * 2.2,
        ctrlZ: ctrlZ + perpZ * jitter * 1.6,
        targetX: endX + perpX * jitter * 1.4,
        targetZ: endZ + perpZ * jitter,
        delay: i * 0.082,
        age: 0,
        duration: 3.35 + (i % 5) * 0.08,
        baseScale: i === 0 ? 0.85 : 0.42 + (i % 4) * 0.08,
        swayAmp: 12 + (i % 3) * 8,
        swayPhase: i * 0.92,
        peakHeight: 28 + (i % 5) * 8,
        tint,
      });
    }
  }

  /**
   * Stamp 10 Harmonic Convergence finale wave: grand concentric golden-silver
   * harmonic rings + rising firefly burst + drifting golden & silver petals.
   */
  public spawnConvergenceWave(wx: number, wz: number): void {
    const ringSpecs: SoftWaterRingOptions[] = [
      {
        startRadius: 12,
        endRadius: 210,
        duration: 2.8,
        maxAlpha: 0.72,
        color: 0xf6dc98,
        delay: 0,
        width: 2.2,
      },
      {
        startRadius: 16,
        endRadius: 295,
        duration: 3.4,
        maxAlpha: 0.62,
        color: 0xd8e8f2,
        delay: 0.24,
        width: 1.9,
      },
      {
        startRadius: 20,
        endRadius: 380,
        duration: 4.0,
        maxAlpha: 0.56,
        color: 0xf2c872,
        delay: 0.5,
        width: 1.7,
      },
      {
        startRadius: 24,
        endRadius: 455,
        duration: 4.5,
        maxAlpha: 0.48,
        color: 0xe6eff6,
        delay: 0.78,
        width: 1.5,
      },
      {
        startRadius: 28,
        endRadius: 520,
        duration: 5.0,
        maxAlpha: 0.42,
        color: 0xfae4a8,
        delay: 1.08,
        width: 1.3,
      },
    ];
    for (const spec of ringSpecs) {
      this.spawnSoftWaterRing(wx, wz, spec);
    }

    // Rising golden-silver harmonic firefly burst
    const moteCount = 28;
    for (let i = 0; i < moteCount; i++) {
      const sprite = new Sprite(this.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      sprite.tint = i % 2 === 0 ? 0xf8df9e : 0xdcebf6;
      sprite.alpha = 0;
      this.convergenceLayer.addChild(sprite);

      const angle = (i / moteCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const radialSpeed = 24 + Math.random() * 58;
      this.convergenceMotes.push({
        sprite,
        x: wx + Math.cos(angle) * (8 + Math.random() * 14),
        z: wz + Math.sin(angle) * (6 + Math.random() * 10),
        h: 4 + Math.random() * 12,
        vx: Math.cos(angle) * radialSpeed,
        vz: Math.sin(angle) * radialSpeed * 0.76,
        vh: 26 + Math.random() * 34,
        age: 0,
        maxAge: 2.6 + Math.random() * 1.6,
        baseScale: 0.42 + Math.random() * 0.36,
        phase: Math.random() * Math.PI * 2,
        swirl: (i % 2 === 0 ? 1 : -1) * (0.6 + Math.random() * 0.6),
      });
    }

    // Lush shower of golden and pale-silver petals
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const spd = 22 + Math.random() * 38;
      this.petals.push({
        x: wx + Math.cos(a) * 10,
        z: wz + Math.sin(a) * 7,
        h: 8 + Math.random() * 14,
        vx: Math.cos(a) * spd,
        vz: Math.sin(a) * spd * 0.75,
        vh: 34 + Math.random() * 28,
        age: 0,
        maxAge: 2.8 + Math.random() * 1.4,
        rot: Math.random() * Math.PI * 2,
        tint: i % 3 === 0 ? 0xf6cf7c : i % 3 === 1 ? 0xdce8f2 : 0xf4e4b8,
      });
    }
    while (this.petals.length > 72) this.petals.shift();
  }

  /** Emits celebratory golden ripples and slow drifting petals for rituals & blooms. */
  public spawnGoldenPetals(wx: number, wz: number): void {
    this.spawnRipple(wx, wz, 195, 3.0, 1.9, 0.82, 0xf2c27c);
    this.spawnRipple(wx, wz, 128, 2.3, 1.3, 0.64, 0xf5dcb0);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 16 + Math.random() * 24;
      this.petals.push({
        x: wx + Math.cos(a) * 8,
        z: wz + Math.sin(a) * 6,
        h: 6 + Math.random() * 10,
        vx: Math.cos(a) * spd,
        vz: Math.sin(a) * spd * 0.75,
        vh: 26 + Math.random() * 22,
        age: 0,
        maxAge: 2.2 + Math.random() * 1.1,
        rot: Math.random() * Math.PI * 2,
        tint: i % 3 === 0 ? 0xf6cf7c : 0xeebcc4,
      });
    }
    while (this.petals.length > 48) this.petals.shift();
  }

  /** Emits fine cream cavitation bubbles behind the Quiet Launch brass prop (zero exhaust smoke). */
  public spawnPropBubbles(
    wx: number,
    wz: number,
    dirX: number,
    dirZ: number,
    throttle: number,
  ): void {
    const count = throttle > 0.55 ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 0.7;
      const ca = Math.cos(spread);
      const sa = Math.sin(spread);
      const spd = 12 + Math.random() * 18 * throttle;
      this.propBubbles.push({
        x: wx + (Math.random() - 0.5) * 6,
        z: wz + (Math.random() - 0.5) * 5,
        vx: (dirX * ca - dirZ * sa) * spd,
        vz: (dirX * sa + dirZ * ca) * spd,
        r: 1.1 + Math.random() * 1.1,
        age: 0,
        maxAge: 0.75 + Math.random() * 0.55,
      });
    }
    while (this.propBubbles.length > 56) this.propBubbles.shift();
  }

  /** Shifts all world-space trails, ripples, eddies, petals, bubbles, motes, mist, wisps, and droplets across wrap. */
  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const w of this.wake) {
      w.x += shiftX;
      w.z += shiftZ;
    }
    for (const rp of this.ripples) {
      rp.x += shiftX;
      rp.z += shiftZ;
    }
    for (const stamp of this.waterStampReflections) {
      stamp.wx += shiftX;
      stamp.wz += shiftZ;
    }
    if (this.waterHeadphoneCue) {
      this.waterHeadphoneCue.wx += shiftX;
      this.waterHeadphoneCue.wz += shiftZ;
    }
    for (const sr of this.softRings) {
      sr.x += shiftX;
      sr.z += shiftZ;
    }
    for (const dr of this.droplets) {
      dr.x += shiftX;
      dr.z += shiftZ;
    }
    for (const ed of this.eddies) {
      ed.x += shiftX;
      ed.z += shiftZ;
    }
    for (const pt of this.petals) {
      pt.x += shiftX;
      pt.z += shiftZ;
    }
    for (const pb of this.propBubbles) {
      pb.x += shiftX;
      pb.z += shiftZ;
    }
    for (const am of this.awakeningMotes) {
      am.startX += shiftX;
      am.startZ += shiftZ;
      am.ctrlX += shiftX;
      am.ctrlZ += shiftZ;
      am.targetX += shiftX;
      am.targetZ += shiftZ;
    }
    for (const bw of this.breezeWisps) {
      bw.x += shiftX;
      bw.z += shiftZ;
    }
    for (const mp of this.mistPools) {
      mp.x += shiftX;
      mp.z += shiftZ;
    }
    for (const cm of this.convergenceMotes) {
      cm.x += shiftX;
      cm.z += shiftZ;
    }
    for (const ff of this.fireflies) {
      ff.x += shiftX;
      ff.z += shiftZ;
      ff.anchorX += shiftX;
      ff.anchorZ += shiftZ;
      ff.prev1.x += shiftX;
      ff.prev1.z += shiftZ;
      ff.prev2.x += shiftX;
      ff.prev2.z += shiftZ;
    }
  }

  private pickFireflyAnchor(
    camX: number,
    camZ: number,
    anchors: readonly FireflyAnchor[] | undefined,
    idx: number,
    preferEdge: boolean,
  ): { x: number; z: number; kind: FireflyAnchor['kind'] } {
    if (anchors && anchors.length > 0) {
      const nearby: { x: number; z: number; kind: FireflyAnchor['kind']; weight: number }[] = [];
      let totalWeight = 0;
      for (const a of anchors) {
        const dx = toroidalDeltaX(camX, a.x);
        const dz = toroidalDeltaZ(camZ, a.z);
        const d = Math.hypot(dx, dz);
        if (d > 920) continue;
        if (preferEdge && d < 280) continue;
        const shrineCharge = a.kind === 'shrine' ? this.getShrineCharge(a.x, a.z) : 1;
        if (a.kind === 'shrine' && shrineCharge < 0.14) continue;
        const weight =
          a.kind === 'shrine'
            ? 2.2 * shrineCharge
            : a.kind === 'willow'
              ? 1.5
              : a.kind === 'reed'
                ? 1.35
                : 1.0;
        nearby.push({ x: camX + dx, z: camZ + dz, kind: a.kind, weight });
        totalWeight += weight;
      }
      if (nearby.length === 0) {
        for (const a of anchors) {
          const dx = toroidalDeltaX(camX, a.x);
          const dz = toroidalDeltaZ(camZ, a.z);
          if (Math.hypot(dx, dz) > 940) continue;
          const shrineCharge = a.kind === 'shrine' ? this.getShrineCharge(a.x, a.z) : 1;
          if (a.kind === 'shrine' && shrineCharge < 0.14) continue;
          const weight =
            a.kind === 'shrine'
              ? 2.2 * shrineCharge
              : a.kind === 'willow'
                ? 1.5
                : a.kind === 'reed'
                  ? 1.35
                  : 1.0;
          nearby.push({ x: camX + dx, z: camZ + dz, kind: a.kind, weight });
          totalWeight += weight;
        }
      }
      if (nearby.length > 0) {
        let r = Math.random() * totalWeight;
        for (const item of nearby) {
          r -= item.weight;
          if (r <= 0) {
            return { x: item.x, z: item.z, kind: item.kind };
          }
        }
        const last = nearby[nearby.length - 1];
        return { x: last.x, z: last.z, kind: last.kind };
      }
    }

    // World-space fallback distribution when no anchors are currently nearby
    const angle = preferEdge
      ? Math.random() * Math.PI * 2
      : ((idx + 0.5) / FIREFLY_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const radius = preferEdge
      ? 560 + Math.random() * 280
      : 110 + Math.sqrt(((idx + Math.random()) % FIREFLY_COUNT) / FIREFLY_COUNT) * 690;
    const kind: FireflyAnchor['kind'] = idx % 4 === 0 ? 'willow' : idx % 3 === 0 ? 'bank' : 'reed';
    return {
      x: camX + Math.cos(angle) * radius,
      z: camZ + Math.sin(angle) * radius * 0.88,
      kind,
    };
  }

  private placeFireflyAtAnchor(
    ff: AutonomousFirefly,
    anchorX: number,
    anchorZ: number,
    kind: FireflyAnchor['kind'],
  ): void {
    const angle = Math.random() * Math.PI * 2;
    const spread =
      kind === 'shrine'
        ? 30 + Math.random() * 52
        : kind === 'willow'
          ? 18 + Math.random() * 70
          : 16 + Math.random() * 82;
    const h =
      kind === 'shrine'
        ? 18 + Math.random() * 24
        : kind === 'willow'
          ? 16 + Math.random() * 26
          : 10 + Math.random() * 22;

    ff.anchorX = anchorX;
    ff.anchorZ = anchorZ;
    ff.anchorKind = kind;
    ff.x = anchorX + Math.cos(angle) * spread;
    ff.z = anchorZ + Math.sin(angle) * spread * 0.85;
    ff.h = h;
    ff.vx = (Math.random() - 0.5) * 14;
    ff.vz = (Math.random() - 0.5) * 12;
    ff.vh = (Math.random() - 0.5) * 4;
    ff.wanderAngle = Math.random() * Math.PI * 2;
    ff.wanderTimer = 0.5 + Math.random() * 1.6;
    ff.prev1.x = ff.x;
    ff.prev1.z = ff.z;
    ff.prev1.h = ff.h;
    ff.prev2.x = ff.x;
    ff.prev2.z = ff.z;
    ff.prev2.h = ff.h;
  }

  public updateAndRender(
    dt: number,
    nowSec: number,
    boatX: number,
    boatZ: number,
    boatVx: number,
    boatVz: number,
    boatHeading: number,
    boatSurge: number,
    camX: number,
    camZ: number,
    viewW: number,
    viewH: number,
    clickTarget: { x: number; z: number } | null,
    weather: WeatherMode,
    palette: PondPalette,
    onRaindropPlink?: (wx: number, wz: number) => void,
    fireflyTarget?: { x: number; z: number } | null,
    cameraZoom = 1.0,
    timeOfDay: TimeOfDay = 'dusk',
    silentGlideAlpha = 0,
    fireflyAnchors?: readonly FireflyAnchor[],
  ): void {
    this.currentSilentGlideAlpha = clamp(silentGlideAlpha, 0, 1);
    const safeZoom = Math.max(0.25, cameraZoom);
    const worldViewW = viewW / safeZoom;
    const worldViewH = viewH / safeZoom;
    const speed = Math.hypot(boatVx, boatVz);
    const wakeHex = rgbToHex(palette.wake);
    const rippleHex = rgbToHex(palette.ripple);
    const fireflyHex = rgbToHex(palette.firefly);
    const lanHex = rgbToHex(palette.lanternGlow);

    // 1. Animated water shimmer is now rendered by the GPU WaterSurfaceFilter behind worldRoot
    this.shimmerGfx.clear();

    // 2. Whisper-quiet tapering curved crescent wake ripples (no heavy continuous rails)
    this.wakeTimer -= dt;
    if (speed > 7 && this.wakeTimer <= 0) {
      const sternX = boatX - Math.cos(boatHeading) * 35;
      const sternZ = boatZ - Math.sin(boatHeading) * 24;
      this.wake.push({
        x: sternX,
        z: sternZ,
        nx: -Math.sin(boatHeading),
        nz: Math.cos(boatHeading),
        age: 0,
        maxAge: 2.15 + boatSurge * 0.55,
        speed: speed + boatSurge * 24,
      });
      if (this.wake.length > 42) this.wake.shift();
      this.wakeTimer = 0.11;
    }

    for (let i = this.wake.length - 1; i >= 0; i--) {
      this.wake[i].age += dt;
      if (this.wake[i].age >= this.wake[i].maxAge) this.wake.splice(i, 1);
    }

    const ug = this.underGfx;
    ug.clear();
    this.waterStampGfx.clear();
    for (let i = this.waterStampReflections.length - 1; i >= 0; i--) {
      const stamp = this.waterStampReflections[i];
      stamp.age = Math.min(stamp.duration, stamp.age + dt);
      if (stamp.age >= stamp.duration) {
        this.waterStampLayer.removeChild(stamp.glowSprite, stamp.sprite);
        stamp.glowSprite.destroy();
        stamp.sprite.destroy();
        this.waterStampReflections.splice(i, 1);
        continue;
      }

      const iso = worldToIso(stamp.wx, stamp.wz);
      const tex = stamp.sprite.texture;
      if (!stamp.sized && tex.width > 4) {
        stamp.baseScaleX = 156 / tex.width;
        stamp.baseScaleY = (156 * ISO_SQUASH) / tex.height;
        stamp.sized = true;
      }
      const bloom = clamp(stamp.age / 0.65, 0, 1);
      const bloomEase = 1 - (1 - bloom) ** 3;
      const lift = clamp((stamp.age - 2.8) / 0.55, 0, 1);
      const liftEase = lift * lift;
      const shimmer = 0.88 + Math.sin(stamp.age * 3.2) * 0.12;
      const envelope = Math.min(bloomEase, 1 - liftEase);

      // Soft warm light wash beneath the water-surface watermark
      stamp.glowSprite.position.set(iso.x, iso.y);
      stamp.glowSprite.scale.set(
        (3.8 + Math.sin(stamp.age * 2.0) * 0.18) * (1 - liftEase * 0.6),
        (3.8 * ISO_SQUASH + Math.cos(stamp.age * 2.0) * 0.1) * (1 - liftEase * 0.6),
      );
      stamp.glowSprite.alpha = 0.38 * envelope * shimmer;

      stamp.sprite.position.set(iso.x, iso.y - liftEase * 12);
      stamp.sprite.alpha = 0.78 * envelope * shimmer;
      stamp.sprite.scale.set(
        stamp.baseScaleX * (1 + Math.sin(stamp.age * 2.4) * 0.03) * (1 - liftEase * 0.74),
        stamp.baseScaleY * (1 + Math.cos(stamp.age * 2.1) * 0.036) * (1 - liftEase * 0.74),
      );
      stamp.sprite.skew.x = Math.sin(stamp.age * 1.9) * 0.032;

      const ringAge = stamp.age - 0.35;
      for (let ring = 0; ring < 2; ring++) {
        const p = clamp((ringAge - ring * 0.38) / 1.75, 0, 1);
        if (ringAge < ring * 0.38 || p >= 1) continue;
        const pEase = 1 - (1 - p) ** 2;
        const radius = 26 + pEase * 86;
        this.waterStampGfx.ellipse(iso.x, iso.y, radius, radius * ISO_SQUASH).stroke({
          width: 1.25 - p * 0.65,
          color: 0xf4d896,
          alpha: 0.4 * (1 - p),
        });
      }

      if (!stamp.handoffFired && stamp.age >= 2.8) {
        stamp.handoffFired = true;
        stamp.onHandoff(stamp.wx, stamp.wz);
      }
    }

    if (this.waterHeadphoneCue) {
      const cue = this.waterHeadphoneCue;
      cue.age += dt;
      const totalLife = cue.delay + cue.fadeIn + cue.hold + cue.fadeOut;
      if (cue.age >= totalLife) {
        this.destroyWaterHeadphoneCue();
      } else {
        const activeAge = Math.max(0, cue.age - cue.delay);
        const fadeInP = clamp(activeAge / cue.fadeIn, 0, 1);
        const bloom = 1 - (1 - fadeInP) ** 3;
        const fadeOutStart = cue.fadeIn + cue.hold;
        const fadeOutP = clamp((activeAge - fadeOutStart) / cue.fadeOut, 0, 1);
        const dissolve = 1 - fadeOutP * fadeOutP;
        const envelope = activeAge > 0 ? Math.min(bloom, dissolve) : 0;

        const iso = worldToIso(cue.wx, cue.wz);
        const shimmer = cue.reducedMotion ? 0.94 : 0.86 + Math.sin(activeAge * 2.5) * 0.14;
        const bobY = cue.reducedMotion ? 0 : Math.sin(activeAge * 1.45) * 1.8;
        const waveSkew = cue.reducedMotion ? 0 : Math.sin(activeAge * 1.75) * 0.03;

        cue.container.position.set(iso.x, iso.y + bobY);

        // Soft warm water-surface lantern glow beneath the emblem
        cue.glowSprite.position.set(0, 4);
        const glowPulse = cue.reducedMotion ? 1 : 1 + Math.sin(activeAge * 1.9) * 0.07;
        cue.glowSprite.scale.set(
          3.4 * glowPulse * (0.85 + 0.15 * bloom),
          3.4 * ISO_SQUASH * glowPulse * (0.85 + 0.15 * bloom),
        );
        cue.glowSprite.alpha = 0.28 * envelope * shimmer;

        // Procedural luminous golden headphones + animated spatial sound-wave arcs on the water
        const ig = cue.iconGfx;
        ig.clear();
        ig.scale.set(1, ISO_SQUASH * 1.18);
        ig.skew.x = waveSkew;

        if (envelope > 0.005) {
          const strokeAlpha = 0.82 * envelope * shimmer;
          const haloAlpha = 0.2 * envelope * shimmer;

          // Soft outer bloom on arched headband
          // (beginPath isolates each arc: PixiJS v8 stroke() leaves an implicit moveTo at the
          // previous end point, which would otherwise draw a straight bridge to the next arc.)
          ig.beginPath();
          ig.arc(0, 3, 21, Math.PI * 1.06, Math.PI * 1.94).stroke({
            width: 4.8,
            color: cue.tint,
            alpha: haloAlpha,
            cap: 'round',
          });
          // Crisp luminous headband arch
          ig.beginPath();
          ig.arc(0, 3, 21, Math.PI * 1.06, Math.PI * 1.94).stroke({
            width: 2.1,
            color: 0xf7e8c4,
            alpha: strokeAlpha,
            cap: 'round',
          });
          // Delicate inner headband highlight
          ig.beginPath();
          ig.arc(0, 3, 17.5, Math.PI * 1.18, Math.PI * 1.82).stroke({
            width: 1.05,
            color: cue.tint,
            alpha: strokeAlpha * 0.55,
            cap: 'round',
          });

          // Left & right cushioned earcups
          ig.roundRect(-25.5, 0, 8.2, 16.5, 4.1)
            .fill({ color: cue.tint, alpha: 0.14 * envelope * shimmer })
            .stroke({ width: 1.85, color: 0xf7e8c4, alpha: strokeAlpha });
          ig.roundRect(17.3, 0, 8.2, 16.5, 4.1)
            .fill({ color: cue.tint, alpha: 0.14 * envelope * shimmer })
            .stroke({ width: 1.85, color: 0xf7e8c4, alpha: strokeAlpha });

          // Inner earcup cushion seams (separate strokes so no bridge is drawn between them)
          ig.moveTo(-19.5, 3.2)
            .lineTo(-19.5, 13.3)
            .stroke({ width: 1.1, color: cue.tint, alpha: strokeAlpha * 0.6, cap: 'round' });
          ig.moveTo(19.5, 3.2)
            .lineTo(19.5, 13.3)
            .stroke({ width: 1.1, color: cue.tint, alpha: strokeAlpha * 0.6, cap: 'round' });

          // Animated spatial audio wave arcs radiating softly from both earcups
          for (let w = 0; w < 2; w++) {
            const wavePhase = cue.reducedMotion ? 0.4 + w * 0.35 : (activeAge * 0.52 + w * 0.5) % 1;
            const waveAlpha = Math.sin(wavePhase * Math.PI) * 0.62 * envelope;
            const waveR = 11 + wavePhase * 18;
            if (waveAlpha > 0.01) {
              // Left radiating arc
              ig.beginPath();
              ig.arc(-22, 8.2, waveR, Math.PI * 0.74, Math.PI * 1.26).stroke({
                width: 1.35 - wavePhase * 0.5,
                color: cue.tint,
                alpha: waveAlpha,
                cap: 'round',
              });
              // Right radiating arc
              ig.beginPath();
              ig.arc(22, 8.2, waveR, -Math.PI * 0.26, Math.PI * 0.26).stroke({
                width: 1.35 - wavePhase * 0.5,
                color: cue.tint,
                alpha: waveAlpha,
                cap: 'round',
              });
            }
          }

          // Concentric soft water ripples expanding around the cue on the pond surface
          for (let ring = 0; ring < 2; ring++) {
            const rp = cue.reducedMotion ? 0.45 : (activeAge * 0.38 + ring * 0.5) % 1;
            const rEase = 1 - (1 - rp) ** 2;
            const radius = 30 + rEase * 72;
            const rAlpha = (1 - rp) * 0.28 * envelope;
            if (rAlpha > 0.008) {
              this.waterStampGfx.ellipse(iso.x, iso.y + 4, radius, radius * ISO_SQUASH).stroke({
                width: 1.15 - rp * 0.55,
                color: cue.tint,
                alpha: rAlpha,
              });
            }
          }
        }

        // Delicate italic serif suggestion text resting on the water below the emblem
        cue.labelText.skew.x = waveSkew * 0.65;
        cue.labelText.alpha = 0.78 * envelope * shimmer;
      }
    }

    const wakeStrokeHex =
      this.currentSilentGlideAlpha > 0.05
        ? lerpHexColor(wakeHex, SILENT_OAR_SILVER, this.currentSilentGlideAlpha)
        : wakeHex;
    for (let i = 0; i < this.wake.length; i++) {
      const w = this.wake[i];
      const life = 1 - w.age / w.maxAge;
      const sp = 9 + w.age * (22 + w.speed * 0.21);
      const pL = worldToIso(w.x - w.nx * sp, w.z - w.nz * sp);
      const pR = worldToIso(w.x + w.nx * sp, w.z + w.nz * sp);
      // Softly bowed crescent ripple behind stern
      const backX = -w.nz * (4 + w.age * 5);
      const backZ = w.nx * (4 + w.age * 5);
      const pMid = worldToIso(w.x + backX, w.z + backZ);
      ug.moveTo(pL.x, pL.y)
        .quadraticCurveTo(pMid.x, pMid.y, pR.x, pR.y)
        .stroke({
          width: 0.85 + life * 0.65,
          color: wakeStrokeHex,
          alpha: clamp(life * (0.32 + this.currentSilentGlideAlpha * 0.08), 0, 0.4),
          cap: 'round',
        });
    }

    // 3. Concentric water ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.maxAge) {
        this.ripples.splice(i, 1);
        continue;
      }
      const p = rp.age / rp.maxAge;
      rp.r = lerp(4, rp.maxR, 1 - (1 - p) ** 2);
      const iso = worldToIso(rp.x, rp.z);
      ug.ellipse(iso.x, iso.y, rp.r, rp.r * ISO_SQUASH).stroke({
        width: rp.width * (1 - p * 0.45),
        color: rp.colorOverride ?? rippleHex,
        alpha: rp.alpha * (1 - p),
      });
    }

    // 3.5 Soft single-stroke water rings (cubic ease-out expansion, gentle alpha decay)
    for (let i = this.softRings.length - 1; i >= 0; i--) {
      const ring = this.softRings[i];
      if (ring.delay > 0) {
        ring.delay -= dt;
        continue;
      }
      ring.age += dt;
      if (ring.age >= ring.duration) {
        this.softRings.splice(i, 1);
        continue;
      }
      const p = clamp(ring.age / ring.duration, 0, 1);
      const ease = 1 - (1 - p) ** 3;
      const radius = lerp(ring.startRadius, ring.endRadius, ease);
      const iso = worldToIso(ring.x, ring.z);
      const fade = (1 - p) ** 1.6;
      ug.ellipse(iso.x, iso.y, radius, radius * ISO_SQUASH).stroke({
        width: lerp(ring.width, Math.max(0.4, ring.width * 0.4), p),
        color: ring.color ?? rippleHex,
        alpha: ring.maxAlpha * fade,
      });
    }

    // 4. Delicate spiral vortex right at oar entry (1 batched polyline stroke per eddy, zero-alloc)
    const eddyIso = { x: 0, y: 0 };
    for (let i = this.eddies.length - 1; i >= 0; i--) {
      const ed = this.eddies[i];
      ed.age += dt;
      if (ed.age >= ed.maxAge) {
        this.eddies.splice(i, 1);
        continue;
      }
      const p = ed.age / ed.maxAge;
      worldToIsoInto(ed.x, ed.z, eddyIso);
      const baseA = ed.age * 4.2 * ed.spin;
      const turns = 10;
      const rStart = (ed.r + p * 11) * 0.22;
      ug.moveTo(
        eddyIso.x + Math.cos(baseA) * rStart,
        eddyIso.y + Math.sin(baseA) * rStart * ISO_SQUASH,
      );
      for (let s = 1; s <= turns; s++) {
        const t1 = s / turns;
        const r1 = (ed.r + p * 11) * (0.22 + t1 * 0.82);
        const a1 = baseA + t1 * Math.PI * 2.4 * ed.spin;
        ug.lineTo(eddyIso.x + Math.cos(a1) * r1, eddyIso.y + Math.sin(a1) * r1 * ISO_SQUASH);
      }
      ug.stroke({
        width: 0.95 * (1 - p * 0.5),
        color: wakeStrokeHex,
        alpha: (1 - p) * 0.36,
        cap: 'round',
      });
    }

    // 4.5 Quiet Launch delicate stern prop cavitation bubbles
    for (let i = this.propBubbles.length - 1; i >= 0; i--) {
      const pb = this.propBubbles[i];
      pb.age += dt;
      if (pb.age >= pb.maxAge) {
        this.propBubbles.splice(i, 1);
        continue;
      }
      pb.x += pb.vx * dt;
      pb.z += pb.vz * dt;
      pb.vx *= Math.exp(-2.8 * dt);
      pb.vz *= Math.exp(-2.8 * dt);
      const life = 1 - pb.age / pb.maxAge;
      const iso = worldToIso(pb.x, pb.z);
      ug.circle(iso.x, iso.y, pb.r * (0.85 + (1 - life) * 0.45))
        .fill({ color: 0xf4efe2, alpha: life * 0.48 })
        .stroke({ width: 0.65, color: wakeHex, alpha: life * 0.42 });
    }

    // 5. Persistent pulsing amber click-to-steer target indicator
    if (clickTarget) {
      const iso = worldToIso(clickTarget.x, clickTarget.z);
      const pulse = 1 + Math.sin(nowSec * 3.6) * 0.12;
      ug.ellipse(iso.x, iso.y, 14 * pulse, 14 * ISO_SQUASH * pulse).stroke({
        width: 1.15,
        color: lanHex,
        alpha: 0.56,
      });
      ug.ellipse(iso.x, iso.y, 4.5, 4.5 * ISO_SQUASH).fill({ color: lanHex, alpha: 0.3 });
    }

    // 6. Over-boat layer: smooth sin-faded parabolic droplets
    const og = this.overGfx;
    og.clear();

    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const dr = this.droplets[i];
      dr.age += dt;
      dr.x += dr.vx * dt;
      dr.z += dr.vz * dt;
      dr.vh -= 195 * dt;
      dr.h += dr.vh * dt;
      if (dr.h <= 0) {
        const landTint =
          dr.tint ?? (this.currentSilentGlideAlpha > 0.05 ? SILENT_OAR_SILVER : undefined);
        this.spawnRipple(dr.x, dr.z, 11, 0.65, 0.8, 0.42, landTint);
        this.droplets.splice(i, 1);
        continue;
      }
      const lifeFrac = clamp(dr.age / Math.max(0.15, dr.maxAge), 0, 1);
      const alpha = Math.sin(lifeFrac * Math.PI) * 0.85;
      const iso = worldToIso(dr.x, dr.z);
      const dropColor =
        dr.tint !== undefined
          ? dr.tint
          : this.currentSilentGlideAlpha > 0.05
            ? lerpHexColor(wakeHex, SILENT_OAR_SILVER, this.currentSilentGlideAlpha)
            : wakeHex;
      og.circle(iso.x, iso.y - dr.h, dr.size).fill({ color: dropColor, alpha });
    }

    for (let i = this.petals.length - 1; i >= 0; i--) {
      const pt = this.petals[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.petals.splice(i, 1);
        continue;
      }
      pt.x += (pt.vx + Math.sin(nowSec * 2.4 + pt.rot) * 9) * dt;
      pt.z += pt.vz * dt;
      pt.vx *= Math.exp(-1.1 * dt);
      pt.vz *= Math.exp(-1.1 * dt);
      pt.vh = Math.max(-12, pt.vh - 36 * dt);
      pt.h = Math.max(0, pt.h + pt.vh * dt);
      const life = 1 - pt.age / pt.maxAge;
      const iso = worldToIso(pt.x, pt.z);
      og.ellipse(iso.x, iso.y - pt.h, 3.1, 1.7)
        .fill({ color: pt.tint, alpha: clamp(life * 1.3, 0, 0.92) })
        .stroke({ width: 0.7, color: 0x10161b, alpha: clamp(life * 0.8, 0, 0.65) });
    }

    // 7. Weather effects: Rain, Breeze cottony seed-fluff wisps, and Mist silver pools
    const isRaining = weather === 'rain';
    this.rainOvercastAlpha = lerp(
      this.rainOvercastAlpha,
      isRaining ? 0.16 : 0,
      Math.min(1, dt * 2.5),
    );
    const srg = this.screenRainGfx;
    srg.clear();

    if (this.rainOvercastAlpha > 0.005) {
      srg.rect(0, 0, viewW, viewH).fill({ color: 0x0d161e, alpha: this.rainOvercastAlpha });
    }

    if (isRaining) {
      for (const drop of this.screenRain) {
        drop.x -= drop.speed * 0.18 * dt;
        drop.y += drop.speed * dt;
        if (drop.y > viewH + 24 || drop.x < -24) {
          drop.x = Math.random() * (viewW + 180);
          drop.y = -20 - Math.random() * 80;
        }
        srg
          .moveTo(drop.x, drop.y)
          .lineTo(drop.x + drop.len * 0.18, drop.y - drop.len)
          .stroke({ width: 0.9, color: wakeHex, alpha: drop.alpha, cap: 'round' });
      }

      // World-space concentric surface impact rings across visible pond
      this.rainRingTimer -= dt;
      if (this.rainRingTimer <= 0) {
        const rx = camX + (Math.random() - 0.5) * worldViewW * 0.95;
        const rz = camZ + (Math.random() - 0.5) * (worldViewH / ISO_SQUASH) * 0.9;
        this.spawnRipple(rx, rz, 14 + Math.random() * 10, 0.72 + Math.random() * 0.35, 0.85, 0.34);
        this.rainRingTimer = 0.055;
      }

      this.rainPlinkTimer -= dt;
      if (this.rainPlinkTimer <= 0) {
        const px = camX + (Math.random() - 0.5) * worldViewW * 0.7;
        const pz = camZ + (Math.random() - 0.5) * (worldViewH / ISO_SQUASH) * 0.7;
        onRaindropPlink?.(px, pz);
        this.rainPlinkTimer = 0.28 + Math.random() * 0.34;
      }
    }

    // 7.2 Breeze: pale cottony seed-fluff & drifting wisp particles gliding across the pond
    const isBreezing = weather === 'breeze';
    this.breezeAlpha = lerp(this.breezeAlpha, isBreezing ? 1 : 0, Math.min(1, dt * 1.8));
    if (isBreezing) {
      this.breezeWispTimer -= dt;
      if (this.breezeWispTimer <= 0 && this.breezeWisps.length < 28) {
        const isFluff = Math.random() < 0.62;
        this.breezeWisps.push({
          x: camX - worldViewW * 0.6 - Math.random() * 140,
          z: camZ + (Math.random() - 0.5) * (worldViewH / ISO_SQUASH) * 1.15,
          h: 18 + Math.random() * 42,
          vx: (isFluff ? 56 : 118) + Math.random() * (isFluff ? 28 : 48),
          vz: 8 + Math.random() * 16,
          age: 0,
          maxAge: isFluff ? 7.5 + Math.random() * 3.5 : 3.2 + Math.random() * 1.8,
          phase: Math.random() * Math.PI * 2,
          size: isFluff ? 1.5 + Math.random() * 1.3 : 1.0,
          tailLen: isFluff ? 6 + Math.random() * 5 : 34 + Math.random() * 28,
          isFluff,
        });
        this.breezeWispTimer = 0.22 + Math.random() * 0.24;
      }
    }
    for (let i = this.breezeWisps.length - 1; i >= 0; i--) {
      const bw = this.breezeWisps[i];
      bw.age += dt;
      if (bw.age >= bw.maxAge) {
        this.breezeWisps.splice(i, 1);
        continue;
      }
      const gust = Math.sin(nowSec * 1.35 + bw.phase);
      bw.x += (bw.vx + gust * 14) * dt;
      bw.z += (bw.vz + Math.cos(nowSec * 1.1 + bw.phase) * 9) * dt;
      const lifeFrac = clamp(bw.age / bw.maxAge, 0, 1);
      const env = Math.sin(lifeFrac * Math.PI) * this.breezeAlpha;
      if (env <= 0.005) continue;
      const bobY = Math.sin(nowSec * 2.1 + bw.phase) * (bw.isFluff ? 6 : 2.5);
      const iso = worldToIso(bw.x, bw.z);
      const py = iso.y - bw.h + bobY;
      if (bw.isFluff) {
        // Delicate drifting cotton seed-fluff with a faint trailing filament
        og.moveTo(iso.x, py)
          .lineTo(iso.x - bw.tailLen, py - 1.5 + gust * 1.8)
          .stroke({ width: 0.7, color: 0xe6ece2, alpha: env * 0.36, cap: 'round' });
        og.circle(iso.x, py, bw.size).fill({ color: 0xf4f5ec, alpha: env * 0.62 });
      } else {
        // Fine sweeping breeze wisp gliding across the pond
        og.moveTo(iso.x - bw.tailLen, py - gust * 3)
          .quadraticCurveTo(iso.x - bw.tailLen * 0.45, py + gust * 4, iso.x, py)
          .stroke({ width: 0.9, color: 0xdce6e0, alpha: env * 0.24, cap: 'round' });
      }
    }

    // 7.4 Mist: gentle drifting low silver mist pools on underLayer & overLayer
    const isMisty = weather === 'mist';
    this.mistAlpha = lerp(this.mistAlpha, isMisty ? 1 : 0, Math.min(1, dt * 1.2));
    const mistWrapW = Math.max(1520, worldViewW * 1.45);
    const mistWrapH = Math.max(1120, (worldViewH / ISO_SQUASH) * 1.45);
    for (const mp of this.mistPools) {
      if (this.mistAlpha <= 0.004) {
        mp.sprite.alpha = 0;
        continue;
      }
      mp.x += mp.driftX * dt;
      mp.z += (mp.driftZ + Math.sin(nowSec * 0.28 + mp.phase) * 3.5) * dt;
      // Keep mist pools smoothly wrapped around the active camera view
      while (mp.x - camX > mistWrapW * 0.5) mp.x -= mistWrapW;
      while (mp.x - camX < -mistWrapW * 0.5) mp.x += mistWrapW;
      while (mp.z - camZ > mistWrapH * 0.5) mp.z -= mistWrapH;
      while (mp.z - camZ < -mistWrapH * 0.5) mp.z += mistWrapH;
      const iso = worldToIso(mp.x, mp.z);
      const breathe = 0.86 + Math.sin(nowSec * 0.42 + mp.phase) * 0.14;
      mp.sprite.position.set(iso.x, iso.y - (mp.isOver ? 16 : 2));
      mp.sprite.scale.set(
        mp.scaleX * (0.95 + Math.sin(nowSec * 0.22 + mp.phase) * 0.08),
        mp.scaleY * (0.95 + Math.cos(nowSec * 0.2 + mp.phase) * 0.06),
      );
      mp.sprite.alpha = mp.baseAlpha * breathe * this.mistAlpha;
    }

    // Deplete/refill per-shrine firefly charge pools based on boat proximity & disturbance
    this.updateShrineFireflyPools(dt, boatX, boatZ, fireflyAnchors);

    // 8. World-space autonomous fireflies: anchored to shrines, reeds, willows & banks (zero camera lock)
    const targetFireflyAlpha =
      (timeOfDay === 'midnight' ? 0.92 : timeOfDay === 'dusk' ? 0.68 : 0) *
      (weather === 'rain' ? 0.48 : 1.0);
    const hasAnchors = Boolean(fireflyAnchors && fireflyAnchors.length > 0);
    if (!this.firefliesSeeded || (hasAnchors && !this.firefliesSeededWithAnchors)) {
      for (let idx = 0; idx < this.fireflies.length; idx++) {
        const picked = this.pickFireflyAnchor(camX, camZ, fireflyAnchors, idx, false);
        this.placeFireflyAtAnchor(this.fireflies[idx], picked.x, picked.z, picked.kind);
      }
      if (!this.firefliesSeeded) {
        this.fireflyAmbientAlpha = targetFireflyAlpha;
      }
      this.firefliesSeeded = true;
      if (hasAnchors) {
        this.firefliesSeededWithAnchors = true;
      }
    } else {
      this.fireflyAmbientAlpha = lerp(
        this.fireflyAmbientAlpha,
        targetFireflyAlpha,
        Math.min(1, dt * 1.4),
      );
    }

    this.fireflyReflectGfx.clear();
    this.fireflyBodyGfx.clear();

    this.fireflyTrailTimer += dt;
    const captureTrail = this.fireflyTrailTimer >= 0.045;
    if (captureTrail) {
      this.fireflyTrailTimer %= 0.045;
    }

    const boatIsStill = speed < 10;
    const stillnessFactor = boatIsStill ? clamp(1 - speed / 10, 0, 1) : 0;
    const cullHalfW = worldViewW * 0.72;
    const cullHalfH = (worldViewH / ISO_SQUASH) * 0.72;
    const fbg = this.fireflyBodyGfx;
    const frg = this.fireflyReflectGfx;

    for (let idx = 0; idx < this.fireflies.length; idx++) {
      const ff = this.fireflies[idx];

      // Recycle fireflies strictly in world space once beyond 980u toroidal distance from camera
      let camDx = toroidalDeltaX(camX, ff.x);
      let camDz = toroidalDeltaZ(camZ, ff.z);
      if (Math.hypot(camDx, camDz) > FIREFLY_RECYCLE_DIST) {
        const picked = this.pickFireflyAnchor(camX, camZ, fireflyAnchors, idx, true);
        this.placeFireflyAtAnchor(ff, picked.x, picked.z, picked.kind);
        camDx = toroidalDeltaX(camX, ff.x);
        camDz = toroidalDeltaZ(camZ, ff.z);
      }

      if (captureTrail) {
        ff.prev2.x = ff.prev1.x;
        ff.prev2.z = ff.prev1.z;
        ff.prev2.h = ff.prev1.h;
        ff.prev1.x = ff.x;
        ff.prev1.z = ff.z;
        ff.prev1.h = ff.h;
      }

      // Natural bioluminescent flash curve: 0.18s chartreuse rise -> ~0.65s warm golden decay -> 1.5-4.5s dark rest
      ff.flashAge += dt;
      let flashIntensity = 0;
      let flashWarmth = 0;
      if (ff.flashState === 'rest') {
        if (ff.flashAge >= ff.restDuration) {
          ff.flashState = 'rise';
          ff.flashAge = 0;
          ff.flashDuration = 0.57 + Math.random() * 0.16;
        }
      } else if (ff.flashState === 'rise') {
        const p = clamp(ff.flashAge / FIREFLY_RISE_SEC, 0, 1);
        flashIntensity = 1 - (1 - p) ** 2;
        flashWarmth = p * 0.22;
        if (ff.flashAge >= FIREFLY_RISE_SEC) {
          ff.flashState = 'decay';
          ff.flashAge = 0;
        }
      } else {
        const p = clamp(ff.flashAge / Math.max(0.25, ff.flashDuration), 0, 1);
        flashIntensity = (1 - p) ** 1.85;
        flashWarmth = 0.22 + p * 0.78;
        if (ff.flashAge >= ff.flashDuration) {
          ff.flashState = 'rest';
          ff.flashAge = 0;
          ff.restDuration = 1.5 + Math.random() * 3.0;
          flashIntensity = 0;
        }
      }

      // While a shrine's firefly charge is depleted, gently release its fireflies to nearby reeds/willows/banks
      if (ff.anchorKind === 'shrine') {
        const charge = this.getShrineCharge(ff.anchorX, ff.anchorZ);
        if (charge < 0.22 && ff.flashState === 'rest' && Math.random() < dt * 0.45) {
          const picked = this.pickFireflyAnchor(camX, camZ, fireflyAnchors, idx, false);
          ff.anchorX = picked.x;
          ff.anchorZ = picked.z;
          ff.anchorKind = picked.kind;
        }
      }

      // Independent wander steering
      ff.wanderTimer -= dt;
      if (ff.wanderTimer <= 0) {
        ff.wanderAngle += (Math.random() - 0.5) * 1.95;
        ff.wanderTimer = 0.75 + Math.random() * 1.75;
      }
      const weave = Math.sin(nowSec * 1.45 + ff.phase) * 0.45;
      let ax = Math.cos(ff.wanderAngle + weave) * 18;
      let az = Math.sin(ff.wanderAngle + weave) * 15;

      // Ecological anchoring: softly orbit shrines or weave around reeds, willows & banks
      const adx = toroidalDeltaX(ff.x, ff.anchorX);
      const adz = toroidalDeltaZ(ff.z, ff.anchorZ);
      const adist = Math.hypot(adx, adz);
      if (ff.anchorKind === 'shrine') {
        const orbitR = 52;
        if (adist > 1) {
          const nx = adx / adist;
          const nz = adz / adist;
          const radialErr = clamp((adist - orbitR) * 0.42, -16, 26);
          ax += nx * radialErr - nz * ff.orbitDir * 15;
          az += nz * radialErr + nx * ff.orbitDir * 13;
        }
      } else if (adist > 118) {
        const pull = clamp((adist - 118) * 0.3, 0, 32);
        ax += (adx / adist) * pull;
        az += (adz / adist) * pull;
      }

      // Gentle curiosity toward the boat hull when resting still (speed < 10) within 220u
      let prefH =
        ff.anchorKind === 'shrine'
          ? 28 + Math.sin(nowSec * 1.05 + ff.phase) * 9
          : 18 + Math.sin(nowSec * 1.35 + ff.phase) * 7;
      if (boatIsStill) {
        const bdx = toroidalDeltaX(ff.x, boatX);
        const bdz = toroidalDeltaZ(ff.z, boatZ);
        const bdist = Math.hypot(bdx, bdz);
        if (bdist < 220 && bdist > 1) {
          const proximity = (1 - bdist / 220) * stillnessFactor;
          const bnx = bdx / bdist;
          const bnz = bdz / bdist;
          if (bdist > 48) {
            ax += bnx * 24 * proximity;
            az += bnz * 20 * proximity;
          } else if (bdist < 26) {
            ax -= bnx * 18 * proximity;
            az -= bnz * 15 * proximity;
          }
          // Soft tangential hover around the lantern-lit hull
          ax += -bnz * ff.orbitDir * 11 * proximity;
          az += bnx * ff.orbitDir * 9 * proximity;
          prefH = lerp(prefH, 16 + Math.sin(nowSec * 1.6 + ff.phase) * 5, proximity * 0.65);
        }
      }

      // Subtle world-space curiosity toward fireflyTarget when already nearby (never camera-locked)
      if (fireflyTarget) {
        const tdx = toroidalDeltaX(ff.x, fireflyTarget.x);
        const tdz = toroidalDeltaZ(ff.z, fireflyTarget.z);
        const tdist = Math.hypot(tdx, tdz);
        if (tdist > 36 && tdist < 320) {
          const tWeight = (1 - tdist / 320) * 9;
          ax += (tdx / tdist) * tWeight;
          az += (tdz / tdist) * tWeight;
        }
      }

      ff.vx += ax * dt;
      ff.vz += az * dt;
      ff.vh += (prefH - ff.h) * 2.2 * dt;

      const drag = Math.exp(-1.75 * dt);
      ff.vx *= drag;
      ff.vz *= drag;
      ff.vh *= Math.exp(-2.6 * dt);

      const spd = Math.hypot(ff.vx, ff.vz);
      if (spd > 145) {
        const scale = 145 / spd;
        ff.vx *= scale;
        ff.vz *= scale;
      }

      ff.x += ff.vx * dt;
      ff.z += ff.vz * dt;
      ff.h = clamp(ff.h + ff.vh * dt, 6, 74);

      // Hide and skip drawing when fireflies are dormant in full daylight
      if (this.fireflyAmbientAlpha <= 0.005) {
        ff.haloSprite.visible = false;
        ff.haloSprite.alpha = 0;
        continue;
      }

      const onScreen = Math.abs(camDx) < cullHalfW && Math.abs(camDz) < cullHalfH;
      if (!onScreen) {
        ff.haloSprite.visible = false;
        ff.haloSprite.alpha = 0;
        continue;
      }

      const iso = worldToIso(ff.x, ff.z);
      const py = iso.y - ff.h;
      const peakColor = lerpHexColor(FIREFLY_PEAK_CHARTREUSE, fireflyHex, ff.hueVariant * 0.25);
      const glowColor = lerpHexColor(peakColor, FIREFLY_WARM_GOLD, flashWarmth);

      // Soft radial halo Sprite on overLayer
      const haloAlpha = flashIntensity * this.fireflyAmbientAlpha * 0.84;
      if (haloAlpha > 0.006) {
        ff.haloSprite.visible = true;
        ff.haloSprite.position.set(iso.x, py);
        const sc = 0.24 + flashIntensity * 0.44;
        ff.haloSprite.scale.set(sc, sc);
        ff.haloSprite.tint = glowColor;
        ff.haloSprite.alpha = haloAlpha;
      } else {
        ff.haloSprite.visible = false;
        ff.haloSprite.alpha = 0;
      }

      // Faint 2-step motion trail while bioluminescent
      if (flashIntensity > 0.05) {
        const d1 = Math.hypot(ff.x - ff.prev1.x, ff.z - ff.prev1.z);
        const d2 = Math.hypot(ff.prev1.x - ff.prev2.x, ff.prev1.z - ff.prev2.z);
        if (d1 < 60 && d2 < 60 && d1 + d2 > 0.4) {
          const p1 = worldToIso(ff.prev1.x, ff.prev1.z);
          const p2 = worldToIso(ff.prev2.x, ff.prev2.z);
          const p1y = p1.y - ff.prev1.h;
          const p2y = p2.y - ff.prev2.h;
          fbg
            .moveTo(p2.x, p2y)
            .lineTo(p1.x, p1y)
            .stroke({
              width: 0.85,
              color: glowColor,
              alpha: flashIntensity * this.fireflyAmbientAlpha * 0.16,
              cap: 'round',
            });
          fbg
            .moveTo(p1.x, p1y)
            .lineTo(iso.x, py)
            .stroke({
              width: 1.15,
              color: glowColor,
              alpha: flashIntensity * this.fireflyAmbientAlpha * 0.3,
              cap: 'round',
            });
        }
      }

      // Tiny dark sumi-ink insect core (#10161b) + luminous abdomen pinpoint
      const bodyAlpha = clamp(this.fireflyAmbientAlpha * (0.3 + flashIntensity * 0.55), 0, 0.82);
      if (bodyAlpha > 0.04) {
        fbg
          .ellipse(iso.x, py - 0.6, 1.35, 0.95)
          .fill({ color: FIREFLY_SUMI_CORE, alpha: bodyAlpha });
      }
      if (flashIntensity > 0.04) {
        fbg.circle(iso.x, py + 0.5, 0.85 + flashIntensity * 0.8).fill({
          color: glowColor,
          alpha: clamp(flashIntensity * this.fireflyAmbientAlpha * 0.95, 0, 0.95),
        });
      }

      // Subtle dim water reflection glint directly on the water surface below low-flying fireflies
      if (flashIntensity > 0.05 && ff.h < 42) {
        const lowFactor = clamp(1 - (ff.h - 6) / 36, 0, 1);
        const reflAlpha = flashIntensity * this.fireflyAmbientAlpha * lowFactor * 0.24;
        if (reflAlpha > 0.008) {
          const rx = 3.0 + flashIntensity * 4.6 * lowFactor;
          const ry = Math.max(1.1, rx * ISO_SQUASH * 0.52);
          frg.ellipse(iso.x, iso.y, rx, ry).fill({ color: glowColor, alpha: reflAlpha });
          frg
            .ellipse(iso.x, iso.y, rx * 0.45, ry * 0.48)
            .fill({ color: 0xfff8d6, alpha: reflAlpha * 0.65 });
        }
      }
    }

    // 8.5 Region Awakening Firefly Thread (D-06): curved golden ribbon across world space
    for (let i = this.awakeningMotes.length - 1; i >= 0; i--) {
      const am = this.awakeningMotes[i];
      if (am.delay > 0) {
        am.delay -= dt;
        continue;
      }
      am.age += dt;
      const t = clamp(am.age / am.duration, 0, 1);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const u = 1 - eased;
      const sway = Math.sin(t * Math.PI * 2.5 + am.swayPhase) * am.swayAmp * Math.sin(t * Math.PI);
      const wx = u * u * am.startX + 2 * u * eased * am.ctrlX + eased * eased * am.targetX + sway;
      const wz = u * u * am.startZ + 2 * u * eased * am.ctrlZ + eased * eased * am.targetZ;
      const height =
        8 + Math.sin(t * Math.PI) * am.peakHeight + Math.sin(nowSec * 3.1 + am.swayPhase) * 4;
      const fadeIn = clamp(t * 5.0, 0, 1);
      const fadeOut = clamp((1 - t) * 3.0, 0, 1);
      const twinkle = 0.78 + 0.22 * Math.sin(nowSec * 6.0 + am.swayPhase);
      const sc = am.baseScale * (0.85 + Math.sin(t * Math.PI) * 0.35);
      const iso = worldToIso(wx, wz);
      am.sprite.position.set(iso.x, iso.y - height);
      am.sprite.scale.set(sc, sc);
      am.sprite.alpha = Math.min(fadeIn, fadeOut) * twinkle * 0.92;

      if (t >= 1) {
        this.awakeningLayer.removeChild(am.sprite);
        am.sprite.destroy();
        this.awakeningMotes.splice(i, 1);
      }
    }

    // 8.8 Stamp 10 Harmonic Convergence rising firefly burst
    for (let i = this.convergenceMotes.length - 1; i >= 0; i--) {
      const cm = this.convergenceMotes[i];
      cm.age += dt;
      if (cm.age >= cm.maxAge) {
        this.convergenceLayer.removeChild(cm.sprite);
        cm.sprite.destroy();
        this.convergenceMotes.splice(i, 1);
        continue;
      }
      const p = clamp(cm.age / cm.maxAge, 0, 1);
      const rot = cm.swirl * dt;
      const ca = Math.cos(rot);
      const sa = Math.sin(rot);
      const nvx = cm.vx * ca - cm.vz * sa;
      const nvz = cm.vx * sa + cm.vz * ca;
      cm.vx = nvx * Math.exp(-0.55 * dt);
      cm.vz = nvz * Math.exp(-0.55 * dt);
      cm.x += cm.vx * dt;
      cm.z += cm.vz * dt;
      cm.h += cm.vh * dt * (1 - p * 0.35);
      const fadeIn = clamp(p * 6.0, 0, 1);
      const fadeOut = clamp((1 - p) * 2.2, 0, 1);
      const twinkle = 0.72 + 0.28 * Math.sin(nowSec * 5.2 + cm.phase);
      const sc = cm.baseScale * (1 - p * 0.38);
      const iso = worldToIso(cm.x, cm.z);
      cm.sprite.position.set(iso.x, iso.y - cm.h);
      cm.sprite.scale.set(sc, sc);
      cm.sprite.alpha = Math.min(fadeIn, fadeOut) * twinkle * 0.94;
    }

    // 9. Screen-space PixiJS luminous water-light mote ribbon gliding to the Journal button
    for (let i = this.screenMotes.length - 1; i >= 0; i--) {
      const m = this.screenMotes[i];
      if (m.delay > 0) {
        m.delay -= dt;
        continue;
      }
      m.age += dt;
      const t = clamp(m.age / m.duration, 0, 1);
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      const u = 1 - eased;
      const sway = Math.sin(t * Math.PI * 2 + m.swayPhase) * m.swayAmp * (1 - t);
      const x = u * u * m.startX + 2 * u * eased * m.ctrlX + eased * eased * m.targetX + sway;
      const y = u * u * m.startY + 2 * u * eased * m.ctrlY + eased * eased * m.targetY;
      const fadeIn = clamp(t * 4.5, 0, 1);
      const fadeOut = clamp((1 - t) * 4.2, 0, 1);
      const sc = m.baseScale * (1 - eased * 0.45);
      m.sprite.position.set(x, y);
      m.sprite.scale.set(sc, sc);
      m.sprite.alpha = Math.min(fadeIn, fadeOut) * 0.88;

      if (t >= 1) {
        const arrivedCb = m.onArrived;
        this.screenMoteLayer.removeChild(m.sprite);
        m.sprite.destroy();
        this.screenMotes.splice(i, 1);
        arrivedCb?.();
      }
    }
  }
}
