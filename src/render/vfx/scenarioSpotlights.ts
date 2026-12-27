import { ISO_SQUASH, worldToIsoInto } from '@/content/palettes';
import type { ActiveSpotlight, ScenarioId, SpotlightPhase } from '@/content/scenarios';
import { clamp, lerp } from '@/core/math';
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';

export interface SpotlightRenderInput {
  spotlight: ActiveSpotlight | null;
  phase: SpotlightPhase;
  phaseElapsed: number;
}

export interface SpotlightPhaseDurations {
  primingDurationSec?: number;
  resolvingDurationSec?: number;
}

type RingPattern = 'none' | 'echo' | 'bloom' | 'tidal' | 'sanctuary' | 'stillness' | 'pulse';
type MotePattern =
  | 'none'
  | 'pollen_rise'
  | 'ember_drift'
  | 'shimmer'
  | 'star_mirror'
  | 'bokeh_opal'
  | 'jade_glint'
  | 'seed_fluff'
  | 'willow_leaf'
  | 'marsh_wisp';
type StreakPattern = 'none' | 'wind_ribbon' | 'breeze_horizontal' | 'current_silver';

export interface ScenarioVisualProfile {
  readonly id: ScenarioId;
  readonly primaryColor: number;
  readonly secondaryColor: number;
  readonly accentColor: number;
  readonly ringPattern: RingPattern;
  readonly ringIntervalSec: number;
  readonly ringMaxRadius: number;
  readonly ringDurationSec: number;
  readonly ringAlpha: number;
  readonly ringWidth: number;
  readonly ringAnchorToBoat: boolean;
  readonly motePattern: MotePattern;
  readonly moteCap: number;
  readonly moteIntervalSec: number;
  readonly moteBaseAlpha: number;
  readonly streakPattern: StreakPattern;
  readonly streakCap: number;
  readonly streakIntervalSec: number;
  readonly streakAlpha: number;
  readonly mistBankAlpha: number;
  readonly mistBankCount: number;
  readonly starGlintCount: number;
}

/**
 * Distinct, calm watercolor-soft visual signatures for all 6 global phenomena
 * and all 10 biome moments. Pure data table (zero DOM/Pixi dependencies).
 */
export const SCENARIO_VISUAL_PROFILES: Record<ScenarioId, ScenarioVisualProfile> = {
  // --- 6 Global Phenomena ---
  breeze_reeds: {
    id: 'breeze_reeds',
    primaryColor: 0xdceae0,
    secondaryColor: 0xf4ecc4,
    accentColor: 0xc2d8c8,
    ringPattern: 'none',
    ringIntervalSec: 0,
    ringMaxRadius: 0,
    ringDurationSec: 0,
    ringAlpha: 0,
    ringWidth: 0,
    ringAnchorToBoat: false,
    motePattern: 'pollen_rise',
    moteCap: 18,
    moteIntervalSec: 0.24,
    moteBaseAlpha: 0.56,
    streakPattern: 'wind_ribbon',
    streakCap: 10,
    streakIntervalSec: 0.36,
    streakAlpha: 0.32,
    mistBankAlpha: 0,
    mistBankCount: 0,
    starGlintCount: 0,
  },
  morning_chorus: {
    id: 'morning_chorus',
    primaryColor: 0xffd9a8,
    secondaryColor: 0xfff3d6,
    accentColor: 0xf4be8c,
    ringPattern: 'pulse',
    ringIntervalSec: 1.05,
    ringMaxRadius: 56,
    ringDurationSec: 2.8,
    ringAlpha: 0.34,
    ringWidth: 1.1,
    ringAnchorToBoat: false,
    motePattern: 'shimmer',
    moteCap: 22,
    moteIntervalSec: 0.18,
    moteBaseAlpha: 0.62,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0.08,
    mistBankCount: 4,
    starGlintCount: 0,
  },
  lantern_tide: {
    id: 'lantern_tide',
    primaryColor: 0xf7be6d,
    secondaryColor: 0xffe0a3,
    accentColor: 0xe39448,
    ringPattern: 'pulse',
    ringIntervalSec: 1.15,
    ringMaxRadius: 62,
    ringDurationSec: 3.1,
    ringAlpha: 0.36,
    ringWidth: 1.2,
    ringAnchorToBoat: false,
    motePattern: 'ember_drift',
    moteCap: 24,
    moteIntervalSec: 0.2,
    moteBaseAlpha: 0.72,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0.06,
    mistBankCount: 3,
    starGlintCount: 0,
  },
  raindrop_sanctuary: {
    id: 'raindrop_sanctuary',
    primaryColor: 0xc6dff0,
    secondaryColor: 0xe4f1f8,
    accentColor: 0x8fb8d6,
    ringPattern: 'sanctuary',
    ringIntervalSec: 0.55,
    ringMaxRadius: 48,
    ringDurationSec: 2.1,
    ringAlpha: 0.42,
    ringWidth: 1.1,
    ringAnchorToBoat: false,
    motePattern: 'shimmer',
    moteCap: 16,
    moteIntervalSec: 0.26,
    moteBaseAlpha: 0.44,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0.07,
    mistBankCount: 4,
    starGlintCount: 0,
  },
  starlight_mirror: {
    id: 'starlight_mirror',
    primaryColor: 0xe4eefc,
    secondaryColor: 0xbcccf4,
    accentColor: 0xffffff,
    ringPattern: 'none',
    ringIntervalSec: 0,
    ringMaxRadius: 0,
    ringDurationSec: 0,
    ringAlpha: 0,
    ringWidth: 0,
    ringAnchorToBoat: false,
    motePattern: 'star_mirror',
    moteCap: 24,
    moteIntervalSec: 0.16,
    moteBaseAlpha: 0.74,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0,
    mistBankCount: 0,
    starGlintCount: 16,
  },
  silver_mist_veil: {
    id: 'silver_mist_veil',
    primaryColor: 0xd6e4ec,
    secondaryColor: 0xedf4f8,
    accentColor: 0xb4cad6,
    ringPattern: 'none',
    ringIntervalSec: 0,
    ringMaxRadius: 0,
    ringDurationSec: 0,
    ringAlpha: 0,
    ringWidth: 0,
    ringAnchorToBoat: false,
    motePattern: 'marsh_wisp',
    moteCap: 10,
    moteIntervalSec: 0.55,
    moteBaseAlpha: 0.28,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0.2,
    mistBankCount: 10,
    starGlintCount: 0,
  },

  // --- 10 Biome Moments ---
  reed_pipe_breeze: {
    id: 'reed_pipe_breeze',
    primaryColor: 0xcfe5d2,
    secondaryColor: 0xe9f0df,
    accentColor: 0x9fc4aa,
    ringPattern: 'pulse',
    ringIntervalSec: 1.25,
    ringMaxRadius: 72,
    ringDurationSec: 2.9,
    ringAlpha: 0.36,
    ringWidth: 1.15,
    ringAnchorToBoat: true,
    motePattern: 'pollen_rise',
    moteCap: 12,
    moteIntervalSec: 0.36,
    moteBaseAlpha: 0.44,
    streakPattern: 'breeze_horizontal',
    streakCap: 14,
    streakIntervalSec: 0.26,
    streakAlpha: 0.34,
    mistBankAlpha: 0,
    mistBankCount: 0,
    starGlintCount: 0,
  },
  echoing_ring: {
    id: 'echoing_ring',
    primaryColor: 0xf5c678,
    secondaryColor: 0xfce6b8,
    accentColor: 0xdba04c,
    ringPattern: 'echo',
    ringIntervalSec: 1.45,
    ringMaxRadius: 145,
    ringDurationSec: 4.2,
    ringAlpha: 0.46,
    ringWidth: 1.45,
    ringAnchorToBoat: true,
    motePattern: 'ember_drift',
    moteCap: 12,
    moteIntervalSec: 0.38,
    moteBaseAlpha: 0.48,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0,
    mistBankCount: 0,
    starGlintCount: 0,
  },
  stepping_stone_congregation: {
    id: 'stepping_stone_congregation',
    primaryColor: 0x7fd1a8,
    secondaryColor: 0xb9eed2,
    accentColor: 0x57a882,
    ringPattern: 'sanctuary',
    ringIntervalSec: 0.85,
    ringMaxRadius: 52,
    ringDurationSec: 2.5,
    ringAlpha: 0.4,
    ringWidth: 1.15,
    ringAnchorToBoat: false,
    motePattern: 'jade_glint',
    moteCap: 18,
    moteIntervalSec: 0.22,
    moteBaseAlpha: 0.58,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0,
    mistBankCount: 0,
    starGlintCount: 0,
  },
  curtain_of_leaves: {
    id: 'curtain_of_leaves',
    primaryColor: 0xa8cc8c,
    secondaryColor: 0xe6cb7a,
    accentColor: 0x7fa668,
    ringPattern: 'pulse',
    ringIntervalSec: 1.4,
    ringMaxRadius: 28,
    ringDurationSec: 1.8,
    ringAlpha: 0.26,
    ringWidth: 0.85,
    ringAnchorToBoat: false,
    motePattern: 'willow_leaf',
    moteCap: 26,
    moteIntervalSec: 0.16,
    moteBaseAlpha: 0.72,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0,
    mistBankCount: 0,
    starGlintCount: 0,
  },
  the_unfurling: {
    id: 'the_unfurling',
    primaryColor: 0xf2b6c8,
    secondaryColor: 0xfde4ec,
    accentColor: 0xe494b0,
    ringPattern: 'bloom',
    ringIntervalSec: 1.35,
    ringMaxRadius: 96,
    ringDurationSec: 3.6,
    ringAlpha: 0.42,
    ringWidth: 1.35,
    ringAnchorToBoat: true,
    motePattern: 'pollen_rise',
    moteCap: 24,
    moteIntervalSec: 0.18,
    moteBaseAlpha: 0.64,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0.08,
    mistBankCount: 4,
    starGlintCount: 0,
  },
  silver_run: {
    id: 'silver_run',
    primaryColor: 0xa6e0ea,
    secondaryColor: 0xe2f7fa,
    accentColor: 0x76c2d2,
    ringPattern: 'none',
    ringIntervalSec: 0,
    ringMaxRadius: 0,
    ringDurationSec: 0,
    ringAlpha: 0,
    ringWidth: 0,
    ringAnchorToBoat: false,
    motePattern: 'shimmer',
    moteCap: 18,
    moteIntervalSec: 0.2,
    moteBaseAlpha: 0.6,
    streakPattern: 'current_silver',
    streakCap: 18,
    streakIntervalSec: 0.18,
    streakAlpha: 0.38,
    mistBankAlpha: 0,
    mistBankCount: 0,
    starGlintCount: 0,
  },
  patient_heron: {
    id: 'patient_heron',
    primaryColor: 0xc8d6cf,
    secondaryColor: 0xe4ece8,
    accentColor: 0x9fb4aa,
    ringPattern: 'stillness',
    ringIntervalSec: 2.2,
    ringMaxRadius: 118,
    ringDurationSec: 4.8,
    ringAlpha: 0.28,
    ringWidth: 1.0,
    ringAnchorToBoat: true,
    motePattern: 'marsh_wisp',
    moteCap: 8,
    moteIntervalSec: 0.65,
    moteBaseAlpha: 0.24,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0.11,
    mistBankCount: 5,
    starGlintCount: 0,
  },
  iridescent_halo: {
    id: 'iridescent_halo',
    primaryColor: 0x9be8ec,
    secondaryColor: 0xd3b6f4,
    accentColor: 0xf0e4ff,
    ringPattern: 'bloom',
    ringIntervalSec: 1.2,
    ringMaxRadius: 84,
    ringDurationSec: 3.1,
    ringAlpha: 0.36,
    ringWidth: 1.2,
    ringAnchorToBoat: false,
    motePattern: 'bokeh_opal',
    moteCap: 24,
    moteIntervalSec: 0.17,
    moteBaseAlpha: 0.64,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0,
    mistBankCount: 0,
    starGlintCount: 0,
  },
  tidal_resonance: {
    id: 'tidal_resonance',
    primaryColor: 0x9ab4e8,
    secondaryColor: 0xd6e6ff,
    accentColor: 0x6b88c8,
    ringPattern: 'tidal',
    ringIntervalSec: 1.7,
    ringMaxRadius: 185,
    ringDurationSec: 4.6,
    ringAlpha: 0.44,
    ringWidth: 1.6,
    ringAnchorToBoat: true,
    motePattern: 'shimmer',
    moteCap: 20,
    moteIntervalSec: 0.22,
    moteBaseAlpha: 0.58,
    streakPattern: 'none',
    streakCap: 0,
    streakIntervalSec: 0,
    streakAlpha: 0,
    mistBankAlpha: 0.06,
    mistBankCount: 4,
    starGlintCount: 0,
  },
  seed_fluff_drift: {
    id: 'seed_fluff_drift',
    primaryColor: 0xf7f0dd,
    secondaryColor: 0xe9dcc0,
    accentColor: 0xffffff,
    ringPattern: 'none',
    ringIntervalSec: 0,
    ringMaxRadius: 0,
    ringDurationSec: 0,
    ringAlpha: 0,
    ringWidth: 0,
    ringAnchorToBoat: false,
    motePattern: 'seed_fluff',
    moteCap: 24,
    moteIntervalSec: 0.2,
    moteBaseAlpha: 0.72,
    streakPattern: 'breeze_horizontal',
    streakCap: 5,
    streakIntervalSec: 0.68,
    streakAlpha: 0.18,
    mistBankAlpha: 0,
    mistBankCount: 0,
    starGlintCount: 0,
  },
};

export function getScenarioVisualProfile(id: ScenarioId): ScenarioVisualProfile {
  return SCENARIO_VISUAL_PROFILES[id];
}

const DEFAULT_PRIMING_SEC = 4.0;
const DEFAULT_RESOLVING_SEC = 2.5;
const PRIMING_PEAK_INTENSITY = 0.55;

function smoothstep01(t: number): number {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
}

/**
 * Pure phase-intensity curve:
 * - IDLE / COOLDOWN (or no active spotlight): 0
 * - PRIMING: smoothly ramps 0 -> 0.55
 * - ACTIVE: holds calm peak 1.0
 * - RESOLVING: smoothly fades 1.0 -> 0
 */
export function computeSpotlightIntensity(
  spotlight: ActiveSpotlight | null,
  phase: SpotlightPhase,
  phaseElapsed: number,
  durations: SpotlightPhaseDurations = {},
): number {
  if (!spotlight) return 0;
  const safeElapsed = Number.isFinite(phaseElapsed) ? Math.max(0, phaseElapsed) : 0;
  switch (phase) {
    case 'IDLE':
    case 'COOLDOWN':
      return 0;
    case 'PRIMING': {
      const dur = Math.max(0.001, durations.primingDurationSec ?? DEFAULT_PRIMING_SEC);
      return smoothstep01(safeElapsed / dur) * PRIMING_PEAK_INTENSITY;
    }
    case 'ACTIVE':
      return 1.0;
    case 'RESOLVING': {
      const dur = Math.max(0.001, durations.resolvingDurationSec ?? DEFAULT_RESOLVING_SEC);
      return (1 - smoothstep01(safeElapsed / dur)) * 1.0;
    }
  }
}

interface SpotlightRing {
  x: number;
  z: number;
  startR: number;
  maxR: number;
  age: number;
  maxAge: number;
  width: number;
  alpha: number;
  color: number;
  isDouble: boolean;
}

interface SpotlightMote {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  age: number;
  maxAge: number;
  size: number;
  phase: number;
  rot: number;
  rotSpeed: number;
  tint: number;
  spriteIdx: number;
  onWater: boolean;
}

interface SpotlightStreak {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  len: number;
  curveAmp: number;
  age: number;
  maxAge: number;
  phase: number;
  width: number;
  color: number;
}

interface MistBank {
  sprite: Sprite;
  x: number;
  z: number;
  driftX: number;
  driftZ: number;
  scaleX: number;
  scaleY: number;
  baseAlpha: number;
  phase: number;
}

interface StarGlint {
  sprite: Sprite;
  x: number;
  z: number;
  phase: number;
  speed: number;
  size: number;
  color: number;
}

export interface SpotlightUpdateArgs {
  dt: number;
  nowSec: number;
  boatX: number;
  boatZ: number;
  camX: number;
  camZ: number;
  worldViewW: number;
  worldViewH: number;
  input?: SpotlightRenderInput;
}

const MAX_HALO_SPRITES = 28;
const MAX_MIST_BANKS = 10;
const MAX_STAR_GLINTS = 16;

/**
 * Calm, watercolor-soft ambient VFX layer rendering distinct visual signatures for all
 * 6 global phenomena and all 10 biome moments driven by ScenarioDirector state.
 * Uses Canvas2D radial-gradient sprites (borrowed `glowTex`, never destroyed here) and
 * dedicated cleared Graphics layers. Performs zero simulation/draw work when IDLE or COOLDOWN.
 */
export class ScenarioSpotlightSystem {
  public readonly underLayer = new Container();
  public readonly overLayer = new Container();

  private readonly underGfx = new Graphics();
  private readonly overGfx = new Graphics();
  private readonly underMistLayer = new Container();
  private readonly starLayer = new Container();
  private readonly overMistLayer = new Container();
  private readonly haloLayer = new Container();

  private readonly rings: SpotlightRing[] = [];
  private readonly motes: SpotlightMote[] = [];
  private readonly streaks: SpotlightStreak[] = [];
  private readonly haloSprites: Sprite[] = [];
  private readonly mistBanks: MistBank[] = [];
  private readonly starGlints: StarGlint[] = [];
  private readonly freeHaloIndices: number[] = [];

  private activeId: ScenarioId | null = null;
  private displayIntensity = 0;
  private ringTimer = 0;
  private moteTimer = 0;
  private streakTimer = 0;
  private idleCleaned = true;
  private disposed = false;
  private readonly isoScratch = { x: 0, y: 0 };

  constructor(private readonly glowTex: Texture) {
    this.underLayer.addChild(this.underMistLayer, this.starLayer, this.underGfx);
    this.overLayer.addChild(this.overMistLayer, this.haloLayer, this.overGfx);

    for (let i = 0; i < MAX_HALO_SPRITES; i++) {
      const sprite = new Sprite(this.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      sprite.visible = false;
      sprite.alpha = 0;
      this.haloLayer.addChild(sprite);
      this.haloSprites.push(sprite);
      this.freeHaloIndices.push(MAX_HALO_SPRITES - 1 - i);
    }

    for (let i = 0; i < MAX_MIST_BANKS; i++) {
      const isUnder = i < 4;
      const sprite = new Sprite(this.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      sprite.visible = false;
      sprite.alpha = 0;
      if (isUnder) {
        this.underMistLayer.addChild(sprite);
      } else {
        this.overMistLayer.addChild(sprite);
      }
      const scaleX = isUnder ? 9.5 + (i % 3) * 2.8 : 7.8 + (i % 4) * 2.6;
      this.mistBanks.push({
        sprite,
        x: ((i * 397) % 1400) - 700,
        z: ((i * 251) % 900) - 450,
        driftX: (isUnder ? 9 : 14) + (i % 3) * 4,
        driftZ: (i % 2 === 0 ? 1 : -1) * 2.5 + (i % 3) * 0.6,
        scaleX,
        scaleY: scaleX * ISO_SQUASH * 0.72,
        baseAlpha: 0.72 + (i % 3) * 0.14,
        phase: i * 1.17,
      });
    }

    for (let i = 0; i < MAX_STAR_GLINTS; i++) {
      const sprite = new Sprite(this.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      sprite.visible = false;
      sprite.alpha = 0;
      this.starLayer.addChild(sprite);
      this.starGlints.push({
        sprite,
        x: ((i * 317 + 71) % 1100) - 550,
        z: ((i * 193 + 43) % 720) - 360,
        phase: i * 0.93,
        speed: 0.9 + (i % 5) * 0.28,
        size: 0.34 + (i % 4) * 0.11,
        color: i % 3 === 0 ? 0xffffff : 0xdceaff,
      });
    }
  }

  public updateAndRender(args: SpotlightUpdateArgs): void {
    if (this.disposed) return;

    const { dt, nowSec, boatX, boatZ, camX, camZ, worldViewW, worldViewH, input } = args;
    const spotlight = input?.spotlight ?? null;
    const phase = input?.phase ?? 'IDLE';
    const phaseElapsed = input?.phaseElapsed ?? 0;
    const targetIntensity = computeSpotlightIntensity(spotlight, phase, phaseElapsed);

    // Zero work / completely invisible while IDLE or COOLDOWN with nothing lingering.
    if (targetIntensity <= 0 && this.displayIntensity <= 0.004) {
      if (!this.idleCleaned) this.clearVisuals();
      return;
    }

    const nextId = spotlight && targetIntensity > 0 ? spotlight.id : this.activeId;
    if (spotlight && targetIntensity > 0 && spotlight.id !== this.activeId) {
      this.resetParticlesForNewScenario(spotlight.id);
      this.activeId = spotlight.id;
      // When jumping directly into ACTIVE (e.g. dev force-trigger), appear immediately calm & clear.
      this.displayIntensity = phase === 'ACTIVE' ? 0.88 : 0.04;
      this.ringTimer = 0.04;
      this.moteTimer = 0.04;
      this.streakTimer = 0.04;
    }

    const profile = nextId ? SCENARIO_VISUAL_PROFILES[nextId] : null;
    if (!profile) {
      this.clearVisuals();
      return;
    }

    this.idleCleaned = false;
    const easeRate = targetIntensity > this.displayIntensity ? 3.8 : 2.6;
    this.displayIntensity = lerp(
      this.displayIntensity,
      targetIntensity,
      Math.min(1, dt * easeRate),
    );
    if (targetIntensity <= 0 && this.displayIntensity <= 0.004) {
      this.clearVisuals();
      return;
    }

    const intensity = this.displayIntensity;
    const halfW = worldViewW * 0.56;
    const halfZ = (worldViewH / ISO_SQUASH) * 0.56;

    // 1. Spawn new ambient elements while spotlight is active/priming
    if (targetIntensity > 0.05) {
      if (profile.ringPattern !== 'none' && profile.ringIntervalSec > 0) {
        this.ringTimer -= dt;
        if (this.ringTimer <= 0 && this.rings.length < 28) {
          this.spawnRing(profile, boatX, boatZ, camX, camZ, halfW, halfZ);
          this.ringTimer = profile.ringIntervalSec;
        }
      }
      if (profile.motePattern !== 'none' && profile.moteIntervalSec > 0) {
        this.moteTimer -= dt;
        if (this.moteTimer <= 0 && this.motes.length < profile.moteCap) {
          this.spawnMote(profile, boatX, boatZ, camX, camZ, halfW, halfZ);
          this.moteTimer = profile.moteIntervalSec;
        }
      }
      if (profile.streakPattern !== 'none' && profile.streakIntervalSec > 0) {
        this.streakTimer -= dt;
        if (this.streakTimer <= 0 && this.streaks.length < profile.streakCap) {
          this.spawnStreak(profile, camX, camZ, halfW, halfZ);
          this.streakTimer = profile.streakIntervalSec;
        }
      }
    }

    const ug = this.underGfx;
    const og = this.overGfx;
    ug.clear();
    og.clear();

    // 2. Render slow-drifting radial mist banks (silver_mist_veil & gentle atmospheric beds)
    this.renderMistBanks(dt, nowSec, camX, camZ, worldViewW, worldViewH, profile, intensity);

    // 3. Render mirrored twinkling star glints (starlight_mirror)
    this.renderStarGlints(nowSec, camX, camZ, worldViewW, worldViewH, profile, intensity, ug);

    // 4. Render expanding watercolor water rings
    this.renderRings(dt, profile, intensity, ug);

    // 5. Render directional wind/breeze/current streaks
    this.renderStreaks(dt, nowSec, intensity, ug, og, profile);

    // 6. Render motes (pollen, embers, leaves, seed fluff, opal bokeh, jade glints, wisps)
    this.renderMotes(dt, nowSec, profile, intensity, ug, og);
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const r of this.rings) {
      r.x += shiftX;
      r.z += shiftZ;
    }
    for (const m of this.motes) {
      m.x += shiftX;
      m.z += shiftZ;
    }
    for (const s of this.streaks) {
      s.x += shiftX;
      s.z += shiftZ;
    }
    for (const mb of this.mistBanks) {
      mb.x += shiftX;
      mb.z += shiftZ;
    }
    for (const sg of this.starGlints) {
      sg.x += shiftX;
      sg.z += shiftZ;
    }
  }

  public isActive(): boolean {
    return !this.idleCleaned;
  }

  public getActiveScenarioId(): ScenarioId | null {
    return this.activeId;
  }

  public getDisplayIntensity(): number {
    return this.displayIntensity;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearVisuals();
    // Destroy child sprites/graphics/sublayers once without destroying borrowed glowTex.
    this.underLayer.destroy({ children: true });
    this.overLayer.destroy({ children: true });
  }

  private clearVisuals(): void {
    this.activeId = null;
    this.displayIntensity = 0;
    this.rings.length = 0;
    this.motes.length = 0;
    this.streaks.length = 0;
    this.freeHaloIndices.length = 0;
    for (let i = MAX_HALO_SPRITES - 1; i >= 0; i--) {
      this.freeHaloIndices.push(i);
      const s = this.haloSprites[i];
      s.visible = false;
      s.alpha = 0;
    }
    for (const mb of this.mistBanks) {
      mb.sprite.visible = false;
      mb.sprite.alpha = 0;
    }
    for (const sg of this.starGlints) {
      sg.sprite.visible = false;
      sg.sprite.alpha = 0;
    }
    this.underGfx.clear();
    this.overGfx.clear();
    this.idleCleaned = true;
  }

  private resetParticlesForNewScenario(_nextId: ScenarioId): void {
    this.rings.length = 0;
    this.motes.length = 0;
    this.streaks.length = 0;
    this.freeHaloIndices.length = 0;
    for (let i = MAX_HALO_SPRITES - 1; i >= 0; i--) {
      this.freeHaloIndices.push(i);
      const s = this.haloSprites[i];
      s.visible = false;
      s.alpha = 0;
    }
  }

  private allocHalo(): number {
    return this.freeHaloIndices.pop() ?? -1;
  }

  private releaseHalo(idx: number): void {
    if (idx < 0 || idx >= MAX_HALO_SPRITES) return;
    const s = this.haloSprites[idx];
    s.visible = false;
    s.alpha = 0;
    this.freeHaloIndices.push(idx);
  }

  private spawnRing(
    p: ScenarioVisualProfile,
    boatX: number,
    boatZ: number,
    camX: number,
    camZ: number,
    halfW: number,
    halfZ: number,
  ): void {
    const x = p.ringAnchorToBoat
      ? boatX + (Math.random() - 0.5) * 44
      : camX + (Math.random() - 0.5) * halfW * 1.55;
    const z = p.ringAnchorToBoat
      ? boatZ + (Math.random() - 0.5) * 32
      : camZ + (Math.random() - 0.5) * halfZ * 1.45;
    const color = Math.random() < 0.65 ? p.primaryColor : p.secondaryColor;
    const isDouble =
      p.ringPattern === 'echo' ||
      p.ringPattern === 'bloom' ||
      p.ringPattern === 'tidal' ||
      p.ringPattern === 'sanctuary';

    this.rings.push({
      x,
      z,
      startR: p.ringPattern === 'tidal' ? 18 : 6,
      maxR: p.ringMaxRadius * (0.86 + Math.random() * 0.28),
      age: 0,
      maxAge: p.ringDurationSec * (0.9 + Math.random() * 0.22),
      width: p.ringWidth,
      alpha: p.ringAlpha,
      color,
      isDouble,
    });
  }

  private spawnMote(
    p: ScenarioVisualProfile,
    boatX: number,
    boatZ: number,
    camX: number,
    camZ: number,
    halfW: number,
    halfZ: number,
  ): void {
    const spriteIdx = this.allocHalo();
    const isLeaf = p.motePattern === 'willow_leaf';
    const isFluff = p.motePattern === 'seed_fluff';
    const isWisp = p.motePattern === 'marsh_wisp';
    const isEmber = p.motePattern === 'ember_drift';
    const isStar = p.motePattern === 'star_mirror';
    const isJade = p.motePattern === 'jade_glint';

    let x = camX + (Math.random() - 0.5) * halfW * 1.65;
    let z = camZ + (Math.random() - 0.5) * halfZ * 1.55;
    if (p.id === 'the_unfurling' || p.id === 'echoing_ring') {
      x = boatX + (Math.random() - 0.5) * halfW * 1.1;
      z = boatZ + (Math.random() - 0.5) * halfZ * 1.0;
    }

    let vx = (Math.random() - 0.5) * 14;
    let vz = (Math.random() - 0.5) * 10;
    let h = 10 + Math.random() * 34;
    let vh = 6 + Math.random() * 10;
    let maxAge = 3.2 + Math.random() * 2.2;
    let size = 2.0 + Math.random() * 2.0;

    if (isLeaf) {
      x = camX + (Math.random() - 0.35) * halfW * 1.8;
      h = 90 + Math.random() * 65;
      vx = -18 - Math.random() * 18;
      vz = 8 + Math.random() * 10;
      vh = -22 - Math.random() * 12;
      maxAge = 4.6 + Math.random() * 2.4;
      size = 4.0 + Math.random() * 2.4;
    } else if (isFluff) {
      x = camX - halfW * 0.95 - Math.random() * 80;
      h = 20 + Math.random() * 48;
      vx = 28 + Math.random() * 22;
      vz = (Math.random() - 0.5) * 8;
      vh = (Math.random() - 0.5) * 6;
      maxAge = 6.2 + Math.random() * 3.0;
      size = 2.8 + Math.random() * 2.0;
    } else if (isWisp) {
      h = 12 + Math.random() * 26;
      vx = 10 + Math.random() * 8;
      vz = (Math.random() - 0.5) * 3;
      vh = 1 + Math.random() * 2;
      maxAge = 6.0 + Math.random() * 2.5;
      size = 18 + Math.random() * 10;
    } else if (isEmber) {
      h = 4 + Math.random() * 18;
      vx = (Math.random() - 0.5) * 10;
      vz = (Math.random() - 0.5) * 8;
      vh = 8 + Math.random() * 9;
      maxAge = 3.8 + Math.random() * 2.2;
      size = 2.2 + Math.random() * 1.6;
    } else if (isStar || isJade) {
      h = isStar ? 0 : 3 + Math.random() * 10;
      vx = 0;
      vz = 0;
      vh = isStar ? 0 : 3 + Math.random() * 4;
      maxAge = 2.4 + Math.random() * 2.2;
      size = isStar ? 2.4 + Math.random() * 1.8 : 2.6 + Math.random() * 1.8;
    }

    const colorPick = Math.random();
    const tint =
      colorPick < 0.45 ? p.primaryColor : colorPick < 0.8 ? p.secondaryColor : p.accentColor;

    this.motes.push({
      x,
      z,
      h,
      vx,
      vz,
      vh,
      age: 0,
      maxAge,
      size,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.6,
      tint,
      spriteIdx,
      onWater: isStar,
    });
  }

  private spawnStreak(
    p: ScenarioVisualProfile,
    camX: number,
    camZ: number,
    halfW: number,
    halfZ: number,
  ): void {
    const isCurrent = p.streakPattern === 'current_silver';
    const isRibbon = p.streakPattern === 'wind_ribbon';
    this.streaks.push({
      x: camX - halfW * 1.05 - Math.random() * 80,
      z: camZ + (Math.random() - 0.5) * halfZ * 1.65,
      h: isCurrent ? 0 : isRibbon ? 22 + Math.random() * 34 : 16 + Math.random() * 28,
      vx: isCurrent
        ? 145 + Math.random() * 65
        : isRibbon
          ? 115 + Math.random() * 55
          : 98 + Math.random() * 36,
      vz: isCurrent
        ? 14 + Math.random() * 12
        : isRibbon
          ? 10 + Math.random() * 14
          : (Math.random() - 0.5) * 8,
      len: isCurrent
        ? 68 + Math.random() * 44
        : isRibbon
          ? 92 + Math.random() * 52
          : 64 + Math.random() * 38,
      curveAmp: isRibbon
        ? 8 + Math.random() * 7
        : isCurrent
          ? 4 + Math.random() * 4
          : 3 + Math.random() * 3,
      age: 0,
      maxAge: isCurrent ? 2.4 + Math.random() * 1.2 : 3.2 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
      width: isCurrent ? 1.4 : isRibbon ? 1.8 : 1.2,
      color: Math.random() < 0.6 ? p.primaryColor : p.secondaryColor,
    });
  }

  private renderMistBanks(
    dt: number,
    nowSec: number,
    camX: number,
    camZ: number,
    worldViewW: number,
    worldViewH: number,
    p: ScenarioVisualProfile,
    intensity: number,
  ): void {
    const wrapW = Math.max(1500, worldViewW * 1.45);
    const wrapH = Math.max(1100, (worldViewH / ISO_SQUASH) * 1.45);
    for (let i = 0; i < this.mistBanks.length; i++) {
      const mb = this.mistBanks[i];
      if (i >= p.mistBankCount || p.mistBankAlpha <= 0.002) {
        mb.sprite.visible = false;
        mb.sprite.alpha = 0;
        continue;
      }
      mb.x += mb.driftX * dt;
      mb.z += (mb.driftZ + Math.sin(nowSec * 0.25 + mb.phase) * 2.8) * dt;
      while (mb.x - camX > wrapW * 0.5) mb.x -= wrapW;
      while (mb.x - camX < -wrapW * 0.5) mb.x += wrapW;
      while (mb.z - camZ > wrapH * 0.5) mb.z -= wrapH;
      while (mb.z - camZ < -wrapH * 0.5) mb.z += wrapH;

      worldToIsoInto(mb.x, mb.z, this.isoScratch);
      const breathe = 0.84 + Math.sin(nowSec * 0.38 + mb.phase) * 0.16;
      mb.sprite.position.set(this.isoScratch.x, this.isoScratch.y - (i >= 4 ? 18 : 2));
      mb.sprite.scale.set(
        mb.scaleX * (0.94 + Math.sin(nowSec * 0.18 + mb.phase) * 0.08),
        mb.scaleY * (0.94 + Math.cos(nowSec * 0.16 + mb.phase) * 0.07),
      );
      mb.sprite.tint = i % 2 === 0 ? p.primaryColor : p.secondaryColor;
      mb.sprite.alpha = p.mistBankAlpha * mb.baseAlpha * breathe * intensity;
      mb.sprite.visible = mb.sprite.alpha > 0.004;
    }
  }

  private renderStarGlints(
    nowSec: number,
    camX: number,
    camZ: number,
    worldViewW: number,
    worldViewH: number,
    p: ScenarioVisualProfile,
    intensity: number,
    ug: Graphics,
  ): void {
    const wrapW = Math.max(1150, worldViewW * 1.15);
    const wrapH = Math.max(760, (worldViewH / ISO_SQUASH) * 1.15);
    for (let i = 0; i < this.starGlints.length; i++) {
      const sg = this.starGlints[i];
      if (i >= p.starGlintCount) {
        sg.sprite.visible = false;
        sg.sprite.alpha = 0;
        continue;
      }
      while (sg.x - camX > wrapW * 0.5) sg.x -= wrapW;
      while (sg.x - camX < -wrapW * 0.5) sg.x += wrapW;
      while (sg.z - camZ > wrapH * 0.5) sg.z -= wrapH;
      while (sg.z - camZ < -wrapH * 0.5) sg.z += wrapH;

      const twinkle = Math.max(0, Math.sin(nowSec * sg.speed + sg.phase)) ** 2;
      const alpha = twinkle * intensity * 0.72;
      if (alpha <= 0.015) {
        sg.sprite.visible = false;
        sg.sprite.alpha = 0;
        continue;
      }
      worldToIsoInto(sg.x, sg.z, this.isoScratch);
      sg.sprite.position.set(this.isoScratch.x, this.isoScratch.y);
      sg.sprite.scale.set(sg.size * (0.75 + twinkle * 0.5));
      sg.sprite.tint = sg.color;
      sg.sprite.alpha = alpha * 0.65;
      sg.sprite.visible = true;

      // Delicate 4-point mirrored starlight glint cross
      const arm = 3.5 + twinkle * 5.2;
      ug.moveTo(this.isoScratch.x - arm, this.isoScratch.y)
        .lineTo(this.isoScratch.x + arm, this.isoScratch.y)
        .moveTo(this.isoScratch.x, this.isoScratch.y - arm * ISO_SQUASH * 1.15)
        .lineTo(this.isoScratch.x, this.isoScratch.y + arm * ISO_SQUASH * 1.15)
        .stroke({ width: 0.85, color: sg.color, alpha: alpha * 0.82, cap: 'round' });
    }
  }

  private renderRings(dt: number, p: ScenarioVisualProfile, intensity: number, ug: Graphics): void {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.rings.splice(i, 1);
        continue;
      }
      const t = clamp(r.age / r.maxAge, 0, 1);
      const ease = 1 - (1 - t) ** 2.6;
      const rad = lerp(r.startR, r.maxR, ease);
      const env = Math.sin(t * Math.PI) ** 0.75 * (1 - t * 0.35);
      const alpha = r.alpha * env * intensity;
      if (alpha <= 0.005) continue;

      worldToIsoInto(r.x, r.z, this.isoScratch);
      ug.ellipse(this.isoScratch.x, this.isoScratch.y, rad, rad * ISO_SQUASH).stroke({
        width: lerp(r.width, Math.max(0.45, r.width * 0.42), t),
        color: r.color,
        alpha,
      });

      if (r.isDouble && t > 0.12) {
        const innerT = clamp((t - 0.12) / 0.88, 0, 1);
        const innerRad = lerp(r.startR * 0.65, r.maxR * 0.68, 1 - (1 - innerT) ** 2.3);
        const innerAlpha = alpha * 0.62;
        ug.ellipse(this.isoScratch.x, this.isoScratch.y, innerRad, innerRad * ISO_SQUASH).stroke({
          width: Math.max(0.4, r.width * 0.62),
          color: p.secondaryColor,
          alpha: innerAlpha,
        });
      }
    }
  }

  private renderStreaks(
    dt: number,
    nowSec: number,
    intensity: number,
    ug: Graphics,
    og: Graphics,
    p: ScenarioVisualProfile,
  ): void {
    const isCurrent = p.streakPattern === 'current_silver';
    const g = isCurrent ? ug : og;
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.streaks.splice(i, 1);
        continue;
      }
      const wave = Math.sin(nowSec * 1.6 + s.phase);
      s.x += s.vx * dt;
      s.z += (s.vz + wave * (isCurrent ? 6 : 8)) * dt;
      const t = clamp(s.age / s.maxAge, 0, 1);
      const env = Math.sin(t * Math.PI);
      const alpha = p.streakAlpha * env * intensity;
      if (alpha <= 0.005) continue;

      worldToIsoInto(s.x, s.z, this.isoScratch);
      const px = this.isoScratch.x;
      const py = this.isoScratch.y - s.h + wave * 3;
      const curve = s.curveAmp * wave;
      g.moveTo(px - s.len, py + curve * 0.6)
        .quadraticCurveTo(px - s.len * 0.5, py - curve, px, py)
        .stroke({ width: s.width, color: s.color, alpha, cap: 'round' });

      if (p.streakPattern === 'wind_ribbon') {
        g.moveTo(px - s.len * 0.85, py + 5 - curve * 0.5)
          .quadraticCurveTo(px - s.len * 0.4, py + 5 + curve * 0.8, px - 8, py + 5)
          .stroke({
            width: s.width * 0.55,
            color: p.secondaryColor,
            alpha: alpha * 0.55,
            cap: 'round',
          });
      }
    }
  }

  private renderMotes(
    dt: number,
    nowSec: number,
    p: ScenarioVisualProfile,
    intensity: number,
    ug: Graphics,
    og: Graphics,
  ): void {
    const isLeaf = p.motePattern === 'willow_leaf';
    const isFluff = p.motePattern === 'seed_fluff';
    const isWisp = p.motePattern === 'marsh_wisp';
    const isOpal = p.motePattern === 'bokeh_opal';
    const isStar = p.motePattern === 'star_mirror';

    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i];
      m.age += dt;
      if (m.age >= m.maxAge) {
        this.releaseHalo(m.spriteIdx);
        this.motes.splice(i, 1);
        continue;
      }

      const sway = Math.sin(nowSec * (isLeaf ? 2.1 : 1.5) + m.phase);
      m.x += (m.vx + sway * (isLeaf ? 16 : isFluff ? 12 : 8)) * dt;
      m.z += (m.vz + Math.cos(nowSec * 1.1 + m.phase) * 5) * dt;
      m.h = isStar ? 0 : Math.max(0, m.h + m.vh * dt);
      m.rot += m.rotSpeed * dt;

      const t = clamp(m.age / m.maxAge, 0, 1);
      const env = Math.sin(t * Math.PI);
      const pulse = 0.72 + 0.28 * Math.sin(nowSec * 2.6 + m.phase);
      const alpha = p.moteBaseAlpha * env * pulse * intensity;
      if (alpha <= 0.005) {
        if (m.spriteIdx >= 0) this.haloSprites[m.spriteIdx].visible = false;
        continue;
      }

      worldToIsoInto(m.x, m.z, this.isoScratch);
      const sx = this.isoScratch.x;
      const sy = this.isoScratch.y - m.h;
      const g = m.onWater ? ug : og;

      // Soft radial-gradient glow halo behind glowing/misty/opal motes
      if (m.spriteIdx >= 0 && !isLeaf) {
        const sp = this.haloSprites[m.spriteIdx];
        sp.position.set(sx, sy);
        if (isWisp) {
          sp.scale.set(m.size / 14, (m.size / 14) * 0.48);
          sp.alpha = alpha * 0.55;
        } else if (isOpal) {
          sp.scale.set(0.38 + (m.size - 2) * 0.16);
          sp.alpha = alpha * 0.58;
        } else {
          sp.scale.set(0.24 + (m.size - 1.8) * 0.11);
          sp.alpha = alpha * 0.48;
        }
        sp.tint = m.tint;
        sp.visible = true;
      }

      if (isLeaf) {
        const ca = Math.cos(m.rot);
        const sa = Math.sin(m.rot);
        const len = m.size;
        g.moveTo(sx - ca * len, sy - sa * len * 0.55)
          .quadraticCurveTo(
            sx - sa * len * 0.48,
            sy + ca * len * 0.42,
            sx + ca * len,
            sy + sa * len * 0.55,
          )
          .quadraticCurveTo(
            sx + sa * len * 0.48,
            sy - ca * len * 0.42,
            sx - ca * len,
            sy - sa * len * 0.55,
          )
          .closePath()
          .fill({ color: m.tint, alpha: alpha * 0.92 })
          .stroke({ width: 0.65, color: 0x3b4938, alpha: alpha * 0.45 });
      } else if (isFluff) {
        // Fluffy cattail seed tuft: soft warm-ivory puff + delicate radiating silk filaments
        for (let f = 0; f < 4; f++) {
          const ang = m.rot * 0.35 + (f * Math.PI) / 2;
          g.moveTo(sx, sy)
            .lineTo(sx + Math.cos(ang) * (m.size * 2.2), sy + Math.sin(ang) * (m.size * 1.4))
            .stroke({ width: 0.65, color: p.primaryColor, alpha: alpha * 0.55, cap: 'round' });
        }
        g.circle(sx, sy, m.size * 0.62).fill({ color: m.tint, alpha: alpha * 0.85 });
      } else if (isStar) {
        const arm = m.size * 1.6;
        g.moveTo(sx - arm, sy)
          .lineTo(sx + arm, sy)
          .moveTo(sx, sy - arm * ISO_SQUASH)
          .lineTo(sx, sy + arm * ISO_SQUASH)
          .stroke({ width: 0.8, color: m.tint, alpha: alpha * 0.85, cap: 'round' });
      } else if (!isWisp) {
        g.circle(sx, sy, m.size * 0.55).fill({ color: m.tint, alpha: alpha * 0.82 });
      }
    }
  }
}
