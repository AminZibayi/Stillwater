import type { BiomeId } from './biomes';
import type { TimeOfDay, WeatherMode } from './palettes';

export const DIURNAL_INTERVALS = {
  swift: 45,
  standard: 90,
  deep: 180,
} as const;

export type DiurnalPace = keyof typeof DIURNAL_INTERVALS;

export type GlobalPhenomenonId =
  | 'breeze_reeds'
  | 'morning_chorus'
  | 'lantern_tide'
  | 'raindrop_sanctuary'
  | 'starlight_mirror'
  | 'silver_mist_veil';

export type BiomeMomentId =
  | 'reed_pipe_breeze'
  | 'echoing_ring'
  | 'stepping_stone_congregation'
  | 'curtain_of_leaves'
  | 'the_unfurling'
  | 'silver_run'
  | 'patient_heron'
  | 'iridescent_halo'
  | 'tidal_resonance'
  | 'seed_fluff_drift';

export type ScenarioId = GlobalPhenomenonId | BiomeMomentId;
export type ScenarioKind = 'phenomenon' | 'biome_moment';
export type SpotlightPhase = 'IDLE' | 'PRIMING' | 'ACTIVE' | 'RESOLVING' | 'COOLDOWN';

export type StillnessEncounterType =
  | 'resting_dragonfly'
  | 'golden_koi'
  | 'gunwale_frog'
  | 'drifting_wish';

interface GlobalPhenomenonDef {
  id: GlobalPhenomenonId;
  specificity: 1 | 2;
  isEligible: (time: TimeOfDay, weather: WeatherMode) => boolean;
}

interface BiomeMomentDef {
  id: BiomeMomentId;
  biomeId: BiomeId;
  resonanceMatch: (time: TimeOfDay, weather: WeatherMode) => boolean;
}

interface LensModifiers {
  lanternRadiusMul: number;
  fishVisibilityMul: number;
  fishBreachFreqMul: number;
  chimeEchoRangeMul: number;
  willowRainBaffle: boolean;
  jadeClarity: number;
  breezeActive: boolean;
  mistActive: boolean;
  fireflyAmbientActive: boolean;
}

export interface ActiveSpotlight {
  id: ScenarioId;
  kind: ScenarioKind;
  biomeId: BiomeId | null;
  resonant: boolean;
}

interface ScoredScenarioCandidate {
  id: ScenarioId;
  kind: ScenarioKind;
  biomeId: BiomeId | null;
  resonant: boolean;
  score: number;
}

interface ScenarioTickInput {
  time: TimeOfDay;
  weather: WeatherMode;
  biomeId: BiomeId;
  speed: number;
  motorActive: boolean;
  steeringActive?: boolean;
}

interface ScenarioDirectorOptions {
  evalIntervalSec?: number;
  primingDurationSec?: number;
  activeDurationSec?: number;
  resolvingDurationSec?: number;
  cooldownDurationSec?: number;
  stillnessCalmSec?: number;
  stillnessRainSec?: number;
  stillnessCooldownSec?: number;
  rng?: () => number;
  onSpotlightPhaseChange?: (phase: SpotlightPhase, spotlight: ActiveSpotlight | null) => void;
  onStillnessEncounter?: (encounter: StillnessEncounterType, biomeId: BiomeId) => void;
  onStillnessReset?: (previousEncounter: StillnessEncounterType, biomeId: BiomeId) => void;
  onPhenomenonWitnessed?: (phenomenonId: GlobalPhenomenonId) => void;
}

const EPSILON = 1e-9;

export const GLOBAL_PHENOMENA: readonly GlobalPhenomenonDef[] = [
  {
    id: 'breeze_reeds',
    specificity: 1,
    isEligible: (_time, weather) => weather === 'breeze',
  },
  {
    id: 'morning_chorus',
    specificity: 2,
    isEligible: (time, weather) => time === 'dawn' && weather === 'still',
  },
  {
    id: 'lantern_tide',
    specificity: 2,
    isEligible: (time, weather) => time === 'dusk' && weather === 'still',
  },
  {
    id: 'raindrop_sanctuary',
    specificity: 1,
    isEligible: (_time, weather) => weather === 'rain',
  },
  {
    id: 'starlight_mirror',
    specificity: 2,
    isEligible: (time, weather) => time === 'midnight' && weather === 'still',
  },
  {
    id: 'silver_mist_veil',
    specificity: 1,
    isEligible: (_time, weather) => weather === 'mist',
  },
];

export const BIOME_MOMENTS: Record<BiomeId, BiomeMomentDef> = {
  whispering_reeds: {
    id: 'reed_pipe_breeze',
    biomeId: 'whispering_reeds',
    resonanceMatch: (time, weather) => time === 'dawn' || time === 'dusk' || weather === 'breeze',
  },
  lantern_cove: {
    id: 'echoing_ring',
    biomeId: 'lantern_cove',
    resonanceMatch: (time, weather) => time === 'midnight' || weather === 'mist',
  },
  mossy_shallows: {
    id: 'stepping_stone_congregation',
    biomeId: 'mossy_shallows',
    resonanceMatch: (time, weather) => time === 'dawn' || weather === 'rain',
  },
  willow_drift: {
    id: 'curtain_of_leaves',
    biomeId: 'willow_drift',
    resonanceMatch: (time, weather) => time === 'dusk' || weather === 'rain',
  },
  lotus_basin: {
    id: 'the_unfurling',
    biomeId: 'lotus_basin',
    resonanceMatch: (time, weather) => time === 'dawn' || weather === 'mist',
  },
  silver_bend: {
    id: 'silver_run',
    biomeId: 'silver_bend',
    resonanceMatch: (time, weather) => time === 'jade' || weather === 'rain',
  },
  quiet_marsh: {
    id: 'patient_heron',
    biomeId: 'quiet_marsh',
    resonanceMatch: (time, weather) => time === 'dawn' || weather === 'still',
  },
  dragonfly_reach: {
    id: 'iridescent_halo',
    biomeId: 'dragonfly_reach',
    resonanceMatch: (time, weather) => time === 'jade' || weather === 'still',
  },
  moonlit_inlet: {
    id: 'tidal_resonance',
    biomeId: 'moonlit_inlet',
    resonanceMatch: (time, weather) => time === 'midnight' || weather === 'still',
  },
  cattail_hollow: {
    id: 'seed_fluff_drift',
    biomeId: 'cattail_hollow',
    resonanceMatch: (time, weather) => time === 'dusk' || weather === 'breeze',
  },
};

interface ScenarioConditions {
  time: TimeOfDay;
  weather: WeatherMode;
}

interface ResolvedBiomeMoment {
  biomeId: BiomeId;
  conditions: ScenarioConditions;
}

/**
 * Canonical weather/time requirements for each global phenomenon. Weather-only phenomena
 * leave `time` undefined so forcing them preserves the current time of day.
 */
const PHENOMENON_CONDITIONS: Record<
  GlobalPhenomenonId,
  { time?: TimeOfDay; weather: WeatherMode }
> = {
  breeze_reeds: { weather: 'breeze' },
  morning_chorus: { time: 'dawn', weather: 'still' },
  lantern_tide: { time: 'dusk', weather: 'still' },
  raindrop_sanctuary: { weather: 'rain' },
  starlight_mirror: { time: 'midnight', weather: 'still' },
  silver_mist_veil: { weather: 'mist' },
};

/** Representative resonant time/weather pairing for each biome's signature moment. */
const BIOME_MOMENT_PRESETS: Record<BiomeMomentId, ScenarioConditions> = {
  reed_pipe_breeze: { time: 'dawn', weather: 'breeze' },
  echoing_ring: { time: 'midnight', weather: 'mist' },
  stepping_stone_congregation: { time: 'dawn', weather: 'rain' },
  curtain_of_leaves: { time: 'dusk', weather: 'rain' },
  the_unfurling: { time: 'dawn', weather: 'mist' },
  silver_run: { time: 'jade', weather: 'rain' },
  patient_heron: { time: 'dawn', weather: 'still' },
  iridescent_halo: { time: 'jade', weather: 'still' },
  tidal_resonance: { time: 'midnight', weather: 'still' },
  seed_fluff_drift: { time: 'dusk', weather: 'breeze' },
};

/**
 * Resolves the time/weather needed to realize a global phenomenon. Current conditions are
 * preserved when they already satisfy the phenomenon; unknown ids return null.
 */
export function resolvePhenomenonConditions(
  id: GlobalPhenomenonId,
  currentTime: TimeOfDay,
  currentWeather: WeatherMode,
): ScenarioConditions | null {
  const def = GLOBAL_PHENOMENA.find((p) => p.id === id);
  if (!def) return null;
  if (def.isEligible(currentTime, currentWeather)) {
    return { time: currentTime, weather: currentWeather };
  }
  const required = PHENOMENON_CONDITIONS[id];
  return {
    time: required.time ?? currentTime,
    weather: required.weather,
  };
}

/**
 * Resolves the biome and time/weather needed to realize a biome moment. When `exactPreset`
 * is false (default), current conditions are preserved when they already resonate with the
 * moment; when `exactPreset` is true, the canonical preset pair is always returned. Unknown
 * ids return null.
 */
export function resolveBiomeMomentConditions(
  id: BiomeMomentId,
  currentTime: TimeOfDay,
  currentWeather: WeatherMode,
  exactPreset = false,
): ResolvedBiomeMoment | null {
  const moment = Object.values(BIOME_MOMENTS).find((m) => m.id === id);
  if (!moment) return null;
  const conditions =
    !exactPreset && moment.resonanceMatch(currentTime, currentWeather)
      ? { time: currentTime, weather: currentWeather }
      : { ...BIOME_MOMENT_PRESETS[id] };
  return { biomeId: moment.biomeId, conditions };
}

const BIOME_STILLNESS_POOLS: Record<BiomeId, readonly StillnessEncounterType[]> = {
  whispering_reeds: ['resting_dragonfly', 'golden_koi'],
  lantern_cove: ['drifting_wish', 'golden_koi'],
  mossy_shallows: ['gunwale_frog', 'resting_dragonfly'],
  willow_drift: ['golden_koi', 'resting_dragonfly'],
  lotus_basin: ['resting_dragonfly', 'gunwale_frog', 'drifting_wish'],
  silver_bend: ['golden_koi', 'resting_dragonfly'],
  quiet_marsh: ['gunwale_frog', 'golden_koi'],
  dragonfly_reach: ['resting_dragonfly', 'drifting_wish'],
  moonlit_inlet: ['drifting_wish', 'golden_koi'],
  cattail_hollow: ['drifting_wish', 'gunwale_frog'],
};

const PASSIVE_SPOTLIGHT_PHENOMENA: ReadonlySet<GlobalPhenomenonId> = new Set([
  'breeze_reeds',
  'morning_chorus',
  'raindrop_sanctuary',
  'silver_mist_veil',
]);

/**
 * Orthogonal Stage-vs-Light ScenarioDirector and Stillness Encounters coordinator.
 * Pure TypeScript simulation layer with zero rendering, DOM, or audio dependencies.
 */
export class ScenarioDirector {
  private readonly evalIntervalSec: number;
  private readonly primingDurationSec: number;
  private readonly activeDurationSec: number;
  private readonly resolvingDurationSec: number;
  private readonly cooldownDurationSec: number;
  private readonly stillnessCalmSec: number;
  private readonly stillnessRainSec: number;
  private readonly stillnessCooldownSec: number;
  private readonly rng: () => number;

  private readonly onSpotlightPhaseChange?: (
    phase: SpotlightPhase,
    spotlight: ActiveSpotlight | null,
  ) => void;
  private readonly onStillnessEncounter?: (
    encounter: StillnessEncounterType,
    biomeId: BiomeId,
  ) => void;
  private readonly onStillnessReset?: (
    previousEncounter: StillnessEncounterType,
    biomeId: BiomeId,
  ) => void;
  private readonly onPhenomenonWitnessed?: (phenomenonId: GlobalPhenomenonId) => void;

  private phase: SpotlightPhase = 'IDLE';
  private activeSpotlight: ActiveSpotlight | null = null;
  private phaseElapsed = 0;
  private evalAccum = 0;
  private totalElapsed = 0;

  private lastSpotlightId: ScenarioId | null = null;
  private readonly triggerCounts = new Map<ScenarioId, number>();
  private readonly lastTriggeredAt = new Map<ScenarioId, number>();

  private stillnessElapsed = 0;
  private stillnessCooldown = 0;
  private activeStillnessEncounter: StillnessEncounterType | null = null;
  private lastStillnessEncounter: StillnessEncounterType | null = null;

  constructor(options: ScenarioDirectorOptions = {}) {
    this.evalIntervalSec = options.evalIntervalSec ?? 0.5;
    this.primingDurationSec = options.primingDurationSec ?? 4;
    this.activeDurationSec = options.activeDurationSec ?? 28;
    this.resolvingDurationSec = options.resolvingDurationSec ?? 2.5;
    this.cooldownDurationSec = options.cooldownDurationSec ?? 65;
    this.stillnessCalmSec = options.stillnessCalmSec ?? 8.0;
    this.stillnessRainSec = options.stillnessRainSec ?? 12.0;
    this.stillnessCooldownSec = options.stillnessCooldownSec ?? 45.0;
    this.rng = options.rng ?? Math.random;
    this.onSpotlightPhaseChange = options.onSpotlightPhaseChange;
    this.onStillnessEncounter = options.onStillnessEncounter;
    this.onStillnessReset = options.onStillnessReset;
    this.onPhenomenonWitnessed = options.onPhenomenonWitnessed;
  }

  /**
   * Advances both the Spotlight state machine and the Stillness Encounters system.
   */
  tick(dt: number, input: ScenarioTickInput): void {
    if (!Number.isFinite(dt) || dt <= 0) return;

    this.totalElapsed += dt;
    this.tickSpotlight(dt, input.time, input.weather, input.biomeId);
    this.tickStillness(dt, input);
  }

  /**
   * Computes continuous orthogonal Layer-2 Time/Weather + active Spotlight modifiers.
   */
  getLensModifiers(time: TimeOfDay, weather: WeatherMode, biomeId: BiomeId): LensModifiers {
    const activeId =
      this.phase === 'ACTIVE' && this.activeSpotlight ? this.activeSpotlight.id : null;

    let fishBreachFreqMul = 1.0;
    if (activeId === 'raindrop_sanctuary') {
      fishBreachFreqMul = 2.0;
    } else if (weather === 'rain') {
      fishBreachFreqMul = 1.6;
    }

    let chimeEchoRangeMul = 1.0;
    if (activeId === 'tidal_resonance') {
      chimeEchoRangeMul = 2.0;
    } else if (time === 'midnight') {
      chimeEchoRangeMul = 1.4;
    } else if (weather === 'mist') {
      chimeEchoRangeMul = 1.2;
    }

    return {
      lanternRadiusMul: time === 'midnight' ? 1.2 : 1.0,
      fishVisibilityMul: time === 'jade' ? 1.3 : 1.0,
      fishBreachFreqMul,
      chimeEchoRangeMul,
      willowRainBaffle: biomeId === 'willow_drift' && weather === 'rain',
      jadeClarity: time === 'jade' ? 1.0 : 0.15,
      breezeActive: weather === 'breeze',
      mistActive: weather === 'mist',
      fireflyAmbientActive: time === 'dusk' || time === 'midnight',
    };
  }

  /**
   * Notifies the director that the player rang the chime; witnesses Starlight Mirror at midnight+still.
   */
  notifyChime(time: TimeOfDay, weather: WeatherMode): boolean {
    if (time === 'midnight' && weather === 'still') {
      this.onPhenomenonWitnessed?.('starlight_mirror');
      return true;
    }
    return false;
  }

  /**
   * Notifies the director that the player released a wish lantern; witnesses Lantern Tide at dusk+still.
   */
  notifyWishLanternReleased(time: TimeOfDay, weather: WeatherMode): boolean {
    if (time === 'dusk' && weather === 'still') {
      this.onPhenomenonWitnessed?.('lantern_tide');
      return true;
    }
    return false;
  }

  getPhase(): SpotlightPhase {
    return this.phase;
  }

  getActiveSpotlight(): ActiveSpotlight | null {
    return this.activeSpotlight ? { ...this.activeSpotlight } : null;
  }

  getPhaseElapsed(): number {
    return this.phaseElapsed;
  }

  /**
   * DEV-only trigger: immediately spotlights a known phenomenon or biome moment
   * regardless of current time/weather eligibility. Starts in 'PRIMING' by default,
   * or jumps directly to 'ACTIVE' (elapsed 0) when `options.startActive` is true.
   */
  forceTrigger(id: ScenarioId, options?: { startActive?: boolean }): boolean {
    const phenomenon = GLOBAL_PHENOMENA.find((p) => p.id === id);
    const biomeMoment = phenomenon
      ? null
      : (Object.values(BIOME_MOMENTS).find((moment) => moment.id === id) ?? null);
    if (phenomenon) {
      this.activeSpotlight = {
        id: phenomenon.id,
        kind: 'phenomenon',
        biomeId: null,
        resonant: true,
      };
    } else if (biomeMoment) {
      this.activeSpotlight = {
        id: biomeMoment.id,
        kind: 'biome_moment',
        biomeId: biomeMoment.biomeId,
        resonant: true,
      };
    } else {
      return false;
    }
    this.lastSpotlightId = id;
    this.triggerCounts.set(id, (this.triggerCounts.get(id) ?? 0) + 1);
    this.lastTriggeredAt.set(id, this.totalElapsed);
    this.transitionSpotlightPhase(options?.startActive ? 'ACTIVE' : 'PRIMING', 0);
    return true;
  }

  getStillnessElapsed(): number {
    return this.stillnessElapsed;
  }

  getStillnessCooldown(): number {
    return this.stillnessCooldown;
  }

  getActiveStillnessEncounter(): StillnessEncounterType | null {
    return this.activeStillnessEncounter;
  }

  getBiomeMoment(biomeId: BiomeId): BiomeMomentDef {
    return BIOME_MOMENTS[biomeId];
  }

  getEligibleGlobalPhenomena(time: TimeOfDay, weather: WeatherMode): GlobalPhenomenonDef[] {
    return GLOBAL_PHENOMENA.filter((p) => p.isEligible(time, weather));
  }

  /**
   * Scores all currently eligible scenarios (always includes the active biome's signature moment)
   * using novelty + resonance priority scoring, sorted descending by score.
   */
  scoreCandidates(
    time: TimeOfDay,
    weather: WeatherMode,
    biomeId: BiomeId,
  ): ScoredScenarioCandidate[] {
    const candidates: ScoredScenarioCandidate[] = [];

    const biomeMoment = BIOME_MOMENTS[biomeId];
    const biomeResonant = biomeMoment.resonanceMatch(time, weather);
    candidates.push({
      id: biomeMoment.id,
      kind: 'biome_moment',
      biomeId,
      resonant: biomeResonant,
      score: this.computePriorityScore(biomeMoment.id, biomeResonant ? 0.6 : 0),
    });

    for (const phenomenon of GLOBAL_PHENOMENA) {
      if (!phenomenon.isEligible(time, weather)) continue;
      const resonanceBonus = phenomenon.specificity === 2 ? 0.6 : 0.4;
      candidates.push({
        id: phenomenon.id,
        kind: 'phenomenon',
        biomeId: null,
        resonant: true,
        score: this.computePriorityScore(phenomenon.id, resonanceBonus),
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates;
  }

  reset(): void {
    this.phase = 'IDLE';
    this.activeSpotlight = null;
    this.phaseElapsed = 0;
    this.evalAccum = 0;
    this.totalElapsed = 0;
    this.lastSpotlightId = null;
    this.triggerCounts.clear();
    this.lastTriggeredAt.clear();
    this.stillnessElapsed = 0;
    this.stillnessCooldown = 0;
    this.activeStillnessEncounter = null;
    this.lastStillnessEncounter = null;
  }

  private computePriorityScore(id: ScenarioId, resonanceBonus: number): number {
    const count = this.triggerCounts.get(id) ?? 0;
    const lastAt = this.lastTriggeredAt.get(id);

    let noveltyScore: number;
    if (count === 0 || lastAt === undefined) {
      noveltyScore = 1.5;
    } else {
      const elapsedSince = Math.max(0, this.totalElapsed - lastAt);
      noveltyScore = Math.min(1.2, elapsedSince / 120);
    }

    const repeatPenalty = this.lastSpotlightId === id ? -2.0 : 0;
    const countPenalty = count * 0.1;

    return 1.0 + resonanceBonus + noveltyScore + repeatPenalty - countPenalty;
  }

  private tickSpotlight(dt: number, time: TimeOfDay, weather: WeatherMode, biomeId: BiomeId): void {
    if (this.phase === 'IDLE') {
      this.evalAccum += dt;
      if (this.evalAccum + EPSILON < this.evalIntervalSec) {
        return;
      }
      this.evalAccum = Math.max(0, this.evalAccum - this.evalIntervalSec);

      const candidates = this.scoreCandidates(time, weather, biomeId);
      const top = candidates[0];
      if (!top) return;

      this.activeSpotlight = {
        id: top.id,
        kind: top.kind,
        biomeId: top.biomeId,
        resonant: top.resonant,
      };
      this.lastSpotlightId = top.id;
      this.triggerCounts.set(top.id, (this.triggerCounts.get(top.id) ?? 0) + 1);
      this.lastTriggeredAt.set(top.id, this.totalElapsed);
      this.transitionSpotlightPhase('PRIMING', 0);
      return;
    }

    this.phaseElapsed += dt;

    while (this.phase !== ('IDLE' as SpotlightPhase)) {
      const currentPhase = this.phase;
      const duration = this.getPhaseDuration(currentPhase);
      if (this.phaseElapsed + EPSILON < duration) {
        break;
      }
      const excess = Math.max(0, this.phaseElapsed - duration);

      if (currentPhase === 'PRIMING') {
        this.transitionSpotlightPhase('ACTIVE', excess);
      } else if (currentPhase === 'ACTIVE') {
        if (
          this.activeSpotlight?.kind === 'phenomenon' &&
          PASSIVE_SPOTLIGHT_PHENOMENA.has(this.activeSpotlight.id as GlobalPhenomenonId)
        ) {
          this.onPhenomenonWitnessed?.(this.activeSpotlight.id as GlobalPhenomenonId);
        }
        this.transitionSpotlightPhase('RESOLVING', excess);
      } else if (currentPhase === 'RESOLVING') {
        this.transitionSpotlightPhase('COOLDOWN', excess);
      } else if (currentPhase === 'COOLDOWN') {
        this.activeSpotlight = null;
        this.evalAccum = 0;
        this.transitionSpotlightPhase('IDLE', 0);
      }
    }
  }

  private getPhaseDuration(phase: SpotlightPhase): number {
    switch (phase) {
      case 'PRIMING':
        return this.primingDurationSec;
      case 'ACTIVE':
        return this.activeDurationSec;
      case 'RESOLVING':
        return this.resolvingDurationSec;
      case 'COOLDOWN':
        return this.cooldownDurationSec;
      case 'IDLE':
        return this.evalIntervalSec;
    }
  }

  private transitionSpotlightPhase(nextPhase: SpotlightPhase, elapsed: number): void {
    this.phase = nextPhase;
    this.phaseElapsed = elapsed;
    this.onSpotlightPhaseChange?.(nextPhase, this.getActiveSpotlight());
  }

  private tickStillness(dt: number, input: ScenarioTickInput): void {
    const isStill = input.speed < 10 && !input.motorActive && !(input.steeringActive ?? false);

    if (!isStill) {
      this.stillnessElapsed = 0;
      if (this.activeStillnessEncounter !== null) {
        const previous = this.activeStillnessEncounter;
        this.activeStillnessEncounter = null;
        this.stillnessCooldown = this.stillnessCooldownSec;
        this.onStillnessReset?.(previous, input.biomeId);
      } else if (this.stillnessCooldown > 0) {
        this.stillnessCooldown = Math.max(0, this.stillnessCooldown - dt);
      }
      return;
    }

    if (this.stillnessCooldown > 0) {
      this.stillnessCooldown = Math.max(0, this.stillnessCooldown - dt);
      this.stillnessElapsed = 0;
      return;
    }

    this.stillnessElapsed += dt;
    const threshold = input.weather === 'rain' ? this.stillnessRainSec : this.stillnessCalmSec;

    if (this.stillnessElapsed + EPSILON >= threshold) {
      const encounter = this.pickStillnessEncounter(input.biomeId, input.weather);
      this.stillnessElapsed = 0;
      this.stillnessCooldown = this.stillnessCooldownSec;
      this.activeStillnessEncounter = encounter;
      this.lastStillnessEncounter = encounter;

      this.onStillnessEncounter?.(encounter, input.biomeId);
      this.emitStillnessPhenomena(input.time, input.weather);
    }
  }

  private pickStillnessEncounter(biomeId: BiomeId, weather: WeatherMode): StillnessEncounterType {
    const pool = BIOME_STILLNESS_POOLS[biomeId];
    // During Raindrop Sanctuary conditions, prefer golden_koi if the biome supports it
    if (weather === 'rain' && pool.includes('golden_koi')) {
      return 'golden_koi';
    }
    const filtered =
      pool.length > 1 && this.lastStillnessEncounter
        ? pool.filter((e) => e !== this.lastStillnessEncounter)
        : pool;
    const idx = Math.min(filtered.length - 1, Math.floor(this.rng() * filtered.length));
    return filtered[idx];
  }

  private emitStillnessPhenomena(time: TimeOfDay, weather: WeatherMode): void {
    if (weather === 'breeze') {
      this.onPhenomenonWitnessed?.('breeze_reeds');
    } else if (weather === 'mist') {
      this.onPhenomenonWitnessed?.('silver_mist_veil');
    } else if (time === 'dawn' && weather === 'still') {
      this.onPhenomenonWitnessed?.('morning_chorus');
    } else if (weather === 'rain') {
      this.onPhenomenonWitnessed?.('raindrop_sanctuary');
    }
  }
}
