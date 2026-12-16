import type { BiomeId } from './biomes';
import type { TimeOfDay, WeatherMode } from './theme';

export const DIURNAL_INTERVALS = {
  swift: 45,
  standard: 90,
  deep: 180,
} as const;

export type DiurnalPace = keyof typeof DIURNAL_INTERVALS;

export type GlobalPhenomenonId =
  | 'firefly_drift'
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

export interface GlobalPhenomenonDef {
  id: GlobalPhenomenonId;
  name: string;
  specificity: 1 | 2;
  isEligible: (time: TimeOfDay, weather: WeatherMode) => boolean;
}

export interface BiomeMomentDef {
  id: BiomeMomentId;
  biomeId: BiomeId;
  name: string;
  resonanceMatch: (time: TimeOfDay, weather: WeatherMode) => boolean;
}

export interface LensModifiers {
  lanternRadiusMul: number;
  fishVisibilityMul: number;
  fishBreachFreqMul: number;
  chimeEchoRangeMul: number;
  willowRainBaffle: boolean;
  fireflyGuideActive: boolean;
}

export interface ActiveSpotlight {
  id: ScenarioId;
  kind: ScenarioKind;
  name: string;
  biomeId: BiomeId | null;
  resonant: boolean;
}

export interface ScoredScenarioCandidate {
  id: ScenarioId;
  kind: ScenarioKind;
  name: string;
  biomeId: BiomeId | null;
  resonant: boolean;
  score: number;
}

export interface ScenarioTickInput {
  time: TimeOfDay;
  weather: WeatherMode;
  biomeId: BiomeId;
  speed: number;
  motorActive: boolean;
  steeringActive?: boolean;
}

export interface ScenarioDirectorOptions {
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
    id: 'firefly_drift',
    name: 'The Firefly Drift',
    specificity: 1,
    isEligible: (_time, weather) => weather === 'fireflies',
  },
  {
    id: 'morning_chorus',
    name: 'Morning Chorus',
    specificity: 2,
    isEligible: (time, weather) => time === 'dawn' && weather === 'calm',
  },
  {
    id: 'lantern_tide',
    name: 'Lantern Tide',
    specificity: 2,
    isEligible: (time, weather) => time === 'dusk' && weather === 'calm',
  },
  {
    id: 'raindrop_sanctuary',
    name: 'Raindrop Sanctuary',
    specificity: 1,
    isEligible: (_time, weather) => weather === 'rain',
  },
  {
    id: 'starlight_mirror',
    name: 'Starlight Mirror',
    specificity: 2,
    isEligible: (time, weather) => time === 'midnight' && weather === 'calm',
  },
  {
    id: 'silver_mist_veil',
    name: 'Silver Mist Veil',
    specificity: 2,
    isEligible: (time, weather) => time === 'dawn' && weather === 'rain',
  },
];

export const BIOME_MOMENTS: Record<BiomeId, BiomeMomentDef> = {
  whispering_reeds: {
    id: 'reed_pipe_breeze',
    biomeId: 'whispering_reeds',
    name: 'The Reed Pipe Breeze',
    resonanceMatch: (time, _weather) => time === 'dawn' || time === 'dusk',
  },
  lantern_cove: {
    id: 'echoing_ring',
    biomeId: 'lantern_cove',
    name: 'The Echoing Ring',
    resonanceMatch: (time, weather) => time === 'midnight' || weather === 'fireflies',
  },
  mossy_shallows: {
    id: 'stepping_stone_congregation',
    biomeId: 'mossy_shallows',
    name: 'Stepping-Stone Congregation',
    resonanceMatch: (time, weather) => time === 'dawn' || weather === 'rain',
  },
  willow_drift: {
    id: 'curtain_of_leaves',
    biomeId: 'willow_drift',
    name: 'Curtain of Leaves',
    resonanceMatch: (time, weather) => time === 'dusk' || weather === 'rain',
  },
  lotus_basin: {
    id: 'the_unfurling',
    biomeId: 'lotus_basin',
    name: 'The Unfurling',
    resonanceMatch: (time, weather) => time === 'dawn' || weather === 'fireflies',
  },
  silver_bend: {
    id: 'silver_run',
    biomeId: 'silver_bend',
    name: 'Silver Run',
    resonanceMatch: (time, weather) => time === 'jade' || weather === 'rain',
  },
  quiet_marsh: {
    id: 'patient_heron',
    biomeId: 'quiet_marsh',
    name: 'The Patient Heron',
    resonanceMatch: (time, weather) => time === 'dawn' || weather === 'calm',
  },
  dragonfly_reach: {
    id: 'iridescent_halo',
    biomeId: 'dragonfly_reach',
    name: 'Iridescent Halo',
    resonanceMatch: (time, weather) => time === 'jade' || weather === 'calm',
  },
  moonlit_inlet: {
    id: 'tidal_resonance',
    biomeId: 'moonlit_inlet',
    name: 'Tidal Resonance',
    resonanceMatch: (time, weather) => time === 'midnight' || weather === 'calm',
  },
  cattail_hollow: {
    id: 'seed_fluff_drift',
    biomeId: 'cattail_hollow',
    name: 'Seed-Fluff Drift',
    resonanceMatch: (time, weather) => time === 'dusk' || weather === 'fireflies',
  },
};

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
  'firefly_drift',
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
    }

    return {
      lanternRadiusMul: time === 'midnight' ? 1.2 : 1.0,
      fishVisibilityMul: time === 'jade' ? 1.3 : 1.0,
      fishBreachFreqMul,
      chimeEchoRangeMul,
      willowRainBaffle: biomeId === 'willow_drift' && weather === 'rain',
      fireflyGuideActive: weather === 'fireflies' || activeId === 'firefly_drift',
    };
  }

  /**
   * Notifies the director that the player rang the chime; witnesses Starlight Mirror at midnight+calm.
   */
  notifyChime(time: TimeOfDay, weather: WeatherMode): boolean {
    if (time === 'midnight' && weather === 'calm') {
      this.onPhenomenonWitnessed?.('starlight_mirror');
      return true;
    }
    return false;
  }

  /**
   * Notifies the director that the player released a wish lantern; witnesses Lantern Tide at dusk+calm.
   */
  notifyWishLanternReleased(time: TimeOfDay, weather: WeatherMode): boolean {
    if (time === 'dusk' && weather === 'calm') {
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
      name: biomeMoment.name,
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
        name: phenomenon.name,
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
        name: top.name,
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
    if (weather === 'fireflies') {
      this.onPhenomenonWitnessed?.('firefly_drift');
    } else if (time === 'dawn' && weather === 'calm') {
      this.onPhenomenonWitnessed?.('morning_chorus');
    } else if (weather === 'rain') {
      this.onPhenomenonWitnessed?.('raindrop_sanctuary');
      if (time === 'dawn') {
        this.onPhenomenonWitnessed?.('silver_mist_veil');
      }
    }
  }
}
