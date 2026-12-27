import { describe, expect, it, vi } from 'vitest';
import { BIOME_LIST, type BiomeId } from './biomes';
import { JOURNAL_NOTES } from './cosmetics';
import { TIME_ORDER, type TimeOfDay, type WeatherMode } from './palettes';
import {
  type ActiveSpotlight,
  BIOME_MOMENTS,
  type BiomeMomentId,
  DIURNAL_INTERVALS,
  type DiurnalPace,
  GLOBAL_PHENOMENA,
  type GlobalPhenomenonId,
  ScenarioDirector,
  type SpotlightPhase,
  type StillnessEncounterType,
  resolveBiomeMomentConditions,
  resolvePhenomenonConditions,
} from './scenarios';

const WEATHERS: WeatherMode[] = ['still', 'breeze', 'mist', 'rain'];

describe('Scenarios & Living World Matrix', () => {
  it('exports DIURNAL_INTERVALS with swift, standard, and deep intervals', () => {
    const paces: DiurnalPace[] = ['swift', 'standard', 'deep'];
    expect(paces).toEqual(['swift', 'standard', 'deep']);
    expect(DIURNAL_INTERVALS).toEqual({
      swift: 45,
      standard: 90,
      deep: 180,
    });
  });

  it('aligns all 6 Global Atmospheric Phenomena IDs with JOURNAL_NOTES', () => {
    const journalPhenomena = JOURNAL_NOTES.filter((n) => n.kind === 'phenomenon').map((n) => n.id);
    const scenarioPhenomena = GLOBAL_PHENOMENA.map((p) => p.id);

    expect(scenarioPhenomena).toHaveLength(6);
    expect(new Set(scenarioPhenomena)).toEqual(new Set(journalPhenomena));
  });

  it('evaluates Global Phenomenon eligibility predicates accurately across all time/weather pairs', () => {
    const director = new ScenarioDirector();
    const expectedMap: Record<GlobalPhenomenonId, (t: TimeOfDay, w: WeatherMode) => boolean> = {
      breeze_reeds: (_t, w) => w === 'breeze',
      morning_chorus: (t, w) => t === 'dawn' && w === 'still',
      lantern_tide: (t, w) => t === 'dusk' && w === 'still',
      raindrop_sanctuary: (_t, w) => w === 'rain',
      starlight_mirror: (t, w) => t === 'midnight' && w === 'still',
      silver_mist_veil: (_t, w) => w === 'mist',
    };

    for (const time of TIME_ORDER) {
      for (const weather of WEATHERS) {
        const eligibleIds = director.getEligibleGlobalPhenomena(time, weather).map((p) => p.id);
        for (const [id, predicate] of Object.entries(expectedMap)) {
          expect(eligibleIds.includes(id as GlobalPhenomenonId)).toBe(predicate(time, weather));
        }
      }
    }
  });

  it('defines all 10 Biome Signature Moments as always eligible with exact resonanceMatch rules', () => {
    expect(Object.keys(BIOME_MOMENTS)).toHaveLength(10);

    const expectedMomentAndResonance: Record<
      BiomeId,
      { id: string; match: (t: TimeOfDay, w: WeatherMode) => boolean }
    > = {
      whispering_reeds: {
        id: 'reed_pipe_breeze',
        match: (t, w) => t === 'dawn' || t === 'dusk' || w === 'breeze',
      },
      lantern_cove: {
        id: 'echoing_ring',
        match: (t, w) => t === 'midnight' || w === 'mist',
      },
      mossy_shallows: {
        id: 'stepping_stone_congregation',
        match: (t, w) => t === 'dawn' || w === 'rain',
      },
      willow_drift: {
        id: 'curtain_of_leaves',
        match: (t, w) => t === 'dusk' || w === 'rain',
      },
      lotus_basin: {
        id: 'the_unfurling',
        match: (t, w) => t === 'dawn' || w === 'mist',
      },
      silver_bend: {
        id: 'silver_run',
        match: (t, w) => t === 'jade' || w === 'rain',
      },
      quiet_marsh: {
        id: 'patient_heron',
        match: (t, w) => t === 'dawn' || w === 'still',
      },
      dragonfly_reach: {
        id: 'iridescent_halo',
        match: (t, w) => t === 'jade' || w === 'still',
      },
      moonlit_inlet: {
        id: 'tidal_resonance',
        match: (t, w) => t === 'midnight' || w === 'still',
      },
      cattail_hollow: {
        id: 'seed_fluff_drift',
        match: (t, w) => t === 'dusk' || w === 'breeze',
      },
    };

    const director = new ScenarioDirector();

    for (const biome of BIOME_LIST) {
      const def = BIOME_MOMENTS[biome.id];
      const expected = expectedMomentAndResonance[biome.id];
      expect(def.id).toBe(expected.id);

      for (const time of TIME_ORDER) {
        for (const weather of WEATHERS) {
          expect(def.resonanceMatch(time, weather)).toBe(expected.match(time, weather));
          const candidates = director.scoreCandidates(time, weather, biome.id);
          expect(candidates.some((c) => c.id === def.id && c.kind === 'biome_moment')).toBe(true);
        }
      }
    }
  });

  describe('Spotlight State Machine', () => {
    it('evaluates every 0.5s in IDLE and transitions through default phase durations', () => {
      const transitions: Array<{ phase: SpotlightPhase; id: string | null }> = [];
      const director = new ScenarioDirector({
        onSpotlightPhaseChange: (phase, spotlight) => {
          transitions.push({ phase, id: spotlight?.id ?? null });
        },
      });

      const input = {
        time: 'jade' as TimeOfDay,
        weather: 'still' as WeatherMode,
        biomeId: 'dragonfly_reach' as BiomeId,
        speed: 15,
        motorActive: false,
      };

      // Before 0.5s: remains IDLE
      director.tick(0.2, input);
      director.tick(0.2, input);
      expect(director.getPhase()).toBe('IDLE');
      expect(director.getActiveSpotlight()).toBeNull();

      // Reaches 0.5s -> PRIMING
      director.tick(0.1, input);
      expect(director.getPhase()).toBe('PRIMING');
      expect(director.getActiveSpotlight()?.id).toBe('iridescent_halo');
      expect(director.getActiveSpotlight()?.resonant).toBe(true);

      // Priming default: 4s
      director.tick(3.5, input);
      expect(director.getPhase()).toBe('PRIMING');
      director.tick(0.5, input);
      expect(director.getPhase()).toBe('ACTIVE');

      // Active default: 28s
      director.tick(27.5, input);
      expect(director.getPhase()).toBe('ACTIVE');
      director.tick(0.5, input);
      expect(director.getPhase()).toBe('RESOLVING');

      // Resolving default: 2.5s
      director.tick(2.0, input);
      expect(director.getPhase()).toBe('RESOLVING');
      director.tick(0.5, input);
      expect(director.getPhase()).toBe('COOLDOWN');

      // Cooldown default: 65s
      director.tick(64.5, input);
      expect(director.getPhase()).toBe('COOLDOWN');
      director.tick(0.5, input);
      expect(director.getPhase()).toBe('IDLE');
      expect(director.getActiveSpotlight()).toBeNull();

      expect(transitions).toEqual([
        { phase: 'PRIMING', id: 'iridescent_halo' },
        { phase: 'ACTIVE', id: 'iridescent_halo' },
        { phase: 'RESOLVING', id: 'iridescent_halo' },
        { phase: 'COOLDOWN', id: 'iridescent_halo' },
        { phase: 'IDLE', id: null },
      ]);
    });

    it('rotates scenarios via novelty + resonance scoring and runs at most 1 spotlight at a time', () => {
      const started: ActiveSpotlight[] = [];
      const witnessed: GlobalPhenomenonId[] = [];
      const director = new ScenarioDirector({
        evalIntervalSec: 0.5,
        primingDurationSec: 1,
        activeDurationSec: 2,
        resolvingDurationSec: 1,
        cooldownDurationSec: 1,
        onSpotlightPhaseChange: (phase, spotlight) => {
          if (phase === 'PRIMING' && spotlight) {
            started.push(spotlight);
          }
        },
        onPhenomenonWitnessed: (id) => witnessed.push(id),
      });

      // Dawn + Still in Quiet Marsh -> both 'patient_heron' (resonant) and 'morning_chorus' are eligible
      const input = {
        time: 'dawn' as TimeOfDay,
        weather: 'still' as WeatherMode,
        biomeId: 'quiet_marsh' as BiomeId,
        speed: 12,
        motorActive: false,
      };

      const initialScores = director.scoreCandidates('dawn', 'still', 'quiet_marsh');
      expect(initialScores).toHaveLength(2);
      expect(initialScores.every((c) => c.resonant)).toBe(true);

      // Cycle 1: 0.5s eval -> 1s prime -> 2s active -> 1s resolve -> 1s cooldown
      director.tick(0.5, input);
      expect(started).toHaveLength(1);
      const firstId = started[0].id;

      // Advance past priming + active + resolving + cooldown
      director.tick(1, input);
      director.tick(2, input);
      director.tick(1, input);
      director.tick(1, input);
      expect(director.getPhase()).toBe('IDLE');

      // Cycle 2: novelty penalty on firstId should cause the other candidate to win
      director.tick(0.5, input);
      expect(started).toHaveLength(2);
      const secondId = started[1].id;
      expect(secondId).not.toBe(firstId);
      expect(new Set([firstId, secondId])).toEqual(new Set(['patient_heron', 'morning_chorus']));

      // Complete Cycle 2 active phase so 'morning_chorus' is witnessed
      director.tick(1, input);
      director.tick(2, input);
      expect(witnessed).toContain('morning_chorus');
    });

    it('witnesses breeze_reeds and silver_mist_veil passively on spotlight completion', () => {
      const witnessed: GlobalPhenomenonId[] = [];
      const breezeDirector = new ScenarioDirector({
        primingDurationSec: 1,
        activeDurationSec: 2,
        onPhenomenonWitnessed: (id) => witnessed.push(id),
      });
      const breezeInput = {
        time: 'jade' as TimeOfDay,
        weather: 'breeze' as WeatherMode,
        biomeId: 'lantern_cove' as BiomeId,
        speed: 12,
        motorActive: false,
      };
      breezeDirector.tick(0.5, breezeInput);
      expect(breezeDirector.getActiveSpotlight()?.id).toBe('breeze_reeds');
      breezeDirector.tick(1, breezeInput);
      breezeDirector.tick(2, breezeInput);
      expect(witnessed).toContain('breeze_reeds');

      const mistDirector = new ScenarioDirector({
        primingDurationSec: 1,
        activeDurationSec: 2,
        onPhenomenonWitnessed: (id) => witnessed.push(id),
      });
      const mistInput = {
        time: 'jade' as TimeOfDay,
        weather: 'mist' as WeatherMode,
        biomeId: 'mossy_shallows' as BiomeId,
        speed: 12,
        motorActive: false,
      };
      mistDirector.tick(0.5, mistInput);
      expect(mistDirector.getActiveSpotlight()?.id).toBe('silver_mist_veil');
      mistDirector.tick(1, mistInput);
      mistDirector.tick(2, mistInput);
      expect(witnessed).toContain('silver_mist_veil');
    });

    it('ranks resonant biome moments above non-resonant ones', () => {
      const director = new ScenarioDirector();
      const resonant = director.scoreCandidates('dusk', 'rain', 'willow_drift');
      const nonResonant = director.scoreCandidates('jade', 'still', 'willow_drift');
      expect(resonant[0].id).toBe('curtain_of_leaves');
      expect(resonant[0].resonant).toBe(true);
      expect(nonResonant[0].id).toBe('curtain_of_leaves');
      expect(nonResonant[0].resonant).toBe(false);
      expect(resonant[0].score).toBeGreaterThan(nonResonant[0].score);
    });
  });

  describe('getLensModifiers', () => {
    it('computes base time, weather, and biome modifiers accurately', () => {
      const director = new ScenarioDirector();

      expect(director.getLensModifiers('jade', 'still', 'lantern_cove')).toEqual({
        lanternRadiusMul: 1.0,
        fishVisibilityMul: 1.3,
        fishBreachFreqMul: 1.0,
        chimeEchoRangeMul: 1.0,
        willowRainBaffle: false,
        jadeClarity: 1.0,
        breezeActive: false,
        mistActive: false,
        fireflyAmbientActive: false,
      });

      expect(director.getLensModifiers('midnight', 'rain', 'willow_drift')).toEqual({
        lanternRadiusMul: 1.2,
        fishVisibilityMul: 1.0,
        fishBreachFreqMul: 1.6,
        chimeEchoRangeMul: 1.4,
        willowRainBaffle: true,
        jadeClarity: 0.15,
        breezeActive: false,
        mistActive: false,
        fireflyAmbientActive: true,
      });

      expect(director.getLensModifiers('dusk', 'breeze', 'cattail_hollow')).toEqual({
        lanternRadiusMul: 1.0,
        fishVisibilityMul: 1.0,
        fishBreachFreqMul: 1.0,
        chimeEchoRangeMul: 1.0,
        willowRainBaffle: false,
        jadeClarity: 0.15,
        breezeActive: true,
        mistActive: false,
        fireflyAmbientActive: true,
      });

      expect(director.getLensModifiers('dawn', 'mist', 'lotus_basin')).toEqual({
        lanternRadiusMul: 1.0,
        fishVisibilityMul: 1.0,
        fishBreachFreqMul: 1.0,
        chimeEchoRangeMul: 1.2,
        willowRainBaffle: false,
        jadeClarity: 0.15,
        breezeActive: false,
        mistActive: true,
        fireflyAmbientActive: false,
      });
    });

    it('elevates modifiers when raindrop_sanctuary or tidal_resonance is ACTIVE', () => {
      // 1. Active raindrop_sanctuary -> fishBreachFreqMul = 2.0
      const rainDirector = new ScenarioDirector({
        primingDurationSec: 1,
        activeDurationSec: 5,
      });
      const rainInput = {
        time: 'jade' as TimeOfDay,
        weather: 'rain' as WeatherMode,
        biomeId: 'lantern_cove' as BiomeId,
        speed: 12,
        motorActive: false,
      };
      rainDirector.tick(0.5, rainInput); // PRIMING raindrop_sanctuary
      expect(rainDirector.getActiveSpotlight()?.id).toBe('raindrop_sanctuary');
      expect(rainDirector.getLensModifiers('jade', 'rain', 'lantern_cove').fishBreachFreqMul).toBe(
        1.6,
      );
      rainDirector.tick(1, rainInput); // ACTIVE raindrop_sanctuary
      expect(rainDirector.getLensModifiers('jade', 'rain', 'lantern_cove').fishBreachFreqMul).toBe(
        2.0,
      );

      // 2. Active tidal_resonance -> chimeEchoRangeMul = 2.0
      const tidalDirector = new ScenarioDirector({
        primingDurationSec: 1,
        activeDurationSec: 5,
      });
      const tidalInput = {
        time: 'midnight' as TimeOfDay,
        weather: 'mist' as WeatherMode,
        biomeId: 'moonlit_inlet' as BiomeId,
        speed: 12,
        motorActive: false,
      };
      tidalDirector.tick(0.5, tidalInput); // PRIMING tidal_resonance
      expect(tidalDirector.getActiveSpotlight()?.id).toBe('tidal_resonance');
      tidalDirector.tick(1, tidalInput); // ACTIVE tidal_resonance
      expect(
        tidalDirector.getLensModifiers('midnight', 'mist', 'moonlit_inlet').chimeEchoRangeMul,
      ).toBe(2.0);
    });
  });

  describe('Stillness Encounters & Action Witnessing', () => {
    it('triggers after 8.0s continuous stillness in Still/Breeze/Mist and 12.0s in Rain', () => {
      const encounters: Array<{ encounter: StillnessEncounterType; biomeId: BiomeId }> = [];
      const resets: Array<{ encounter: StillnessEncounterType; biomeId: BiomeId }> = [];
      const witnessed: GlobalPhenomenonId[] = [];

      const director = new ScenarioDirector({
        rng: () => 0,
        onStillnessEncounter: (encounter, biomeId) => encounters.push({ encounter, biomeId }),
        onStillnessReset: (encounter, biomeId) => resets.push({ encounter, biomeId }),
        onPhenomenonWitnessed: (id) => witnessed.push(id),
      });

      const stillInput = {
        time: 'dawn' as TimeOfDay,
        weather: 'still' as WeatherMode,
        biomeId: 'dragonfly_reach' as BiomeId,
        speed: 4,
        motorActive: false,
        steeringActive: false,
      };

      // 7.5s is not enough
      director.tick(7.5, stillInput);
      expect(encounters).toHaveLength(0);

      // +0.5s reaches 8.0s -> triggers resting_dragonfly and morning_chorus (dawn+still)
      director.tick(0.5, stillInput);
      expect(encounters).toEqual([{ encounter: 'resting_dragonfly', biomeId: 'dragonfly_reach' }]);
      expect(witnessed).toContain('morning_chorus');
      expect(director.getStillnessCooldown()).toBe(45);

      // Moving resets active encounter and resets cooldown to 45s
      director.tick(5, stillInput); // cooldown at 40s
      expect(director.getStillnessCooldown()).toBe(40);
      director.tick(0.5, { ...stillInput, speed: 12 });
      expect(resets).toEqual([{ encounter: 'resting_dragonfly', biomeId: 'dragonfly_reach' }]);
      expect(director.getActiveStillnessEncounter()).toBeNull();
      expect(director.getStillnessCooldown()).toBe(45);

      // Wait out 45s cooldown while sailing
      director.tick(45, { ...stillInput, speed: 15 });
      expect(director.getStillnessCooldown()).toBe(0);

      // Rain requires 12.0s continuous stillness
      const rainStill = {
        time: 'dawn' as TimeOfDay,
        weather: 'rain' as WeatherMode,
        biomeId: 'silver_bend' as BiomeId,
        speed: 0,
        motorActive: false,
        steeringActive: false,
      };
      director.tick(8.0, rainStill);
      expect(encounters).toHaveLength(1);
      director.tick(4.0, rainStill);
      expect(encounters).toHaveLength(2);
      expect(encounters[1]).toEqual({ encounter: 'golden_koi', biomeId: 'silver_bend' });
      expect(witnessed).toContain('raindrop_sanctuary');

      // Mist stillness emits silver_mist_veil
      director.tick(0.5, { ...stillInput, speed: 15 });
      director.tick(45, { ...stillInput, speed: 15 });
      director.tick(8.0, { ...stillInput, weather: 'mist' });
      expect(witnessed).toContain('silver_mist_veil');

      // Breeze stillness emits breeze_reeds
      director.tick(0.5, { ...stillInput, speed: 15 });
      director.tick(45, { ...stillInput, speed: 15 });
      director.tick(8.0, { ...stillInput, weather: 'breeze' });
      expect(witnessed).toContain('breeze_reeds');
    });

    it('breaks stillness accumulation on speed >= 10, motorActive, or steeringActive', () => {
      const onStillness = vi.fn();
      const director = new ScenarioDirector({
        rng: () => 0,
        onStillnessEncounter: onStillness,
      });

      const base = {
        time: 'jade' as TimeOfDay,
        weather: 'still' as WeatherMode,
        biomeId: 'mossy_shallows' as BiomeId,
        speed: 0,
        motorActive: false,
        steeringActive: false,
      };

      director.tick(6.0, base);
      expect(director.getStillnessElapsed()).toBe(6.0);

      // Motor active resets timer without entering 45s cooldown
      director.tick(0.5, { ...base, motorActive: true });
      expect(director.getStillnessElapsed()).toBe(0);
      expect(director.getStillnessCooldown()).toBe(0);

      // Steering active resets timer
      director.tick(6.0, base);
      director.tick(0.5, { ...base, steeringActive: true });
      expect(director.getStillnessElapsed()).toBe(0);

      // Speed >= 10 resets timer
      director.tick(6.0, base);
      director.tick(0.5, { ...base, speed: 10 });
      expect(director.getStillnessElapsed()).toBe(0);

      // Full 8s uninterrupted stillness succeeds
      director.tick(8.0, base);
      expect(onStillness).toHaveBeenCalledTimes(1);
      expect(onStillness).toHaveBeenCalledWith('gunwale_frog', 'mossy_shallows');
    });

    it('witnesses starlight_mirror on chime in midnight+still and lantern_tide on wish lantern in dusk+still', () => {
      const witnessed: GlobalPhenomenonId[] = [];
      const director = new ScenarioDirector({
        onPhenomenonWitnessed: (id) => witnessed.push(id),
      });

      expect(director.notifyChime('dawn', 'still')).toBe(false);
      expect(director.notifyChime('midnight', 'rain')).toBe(false);
      expect(director.notifyChime('midnight', 'still')).toBe(true);

      expect(director.notifyWishLanternReleased('jade', 'still')).toBe(false);
      expect(director.notifyWishLanternReleased('dusk', 'breeze')).toBe(false);
      expect(director.notifyWishLanternReleased('dusk', 'still')).toBe(true);

      expect(witnessed).toEqual(['starlight_mirror', 'lantern_tide']);
    });

    it('handles floating-point accumulation across 80 x 0.1s ticks cleanly', () => {
      const onStillness = vi.fn();
      const director = new ScenarioDirector({ onStillnessEncounter: onStillness });
      const input = {
        time: 'jade' as TimeOfDay,
        weather: 'breeze' as WeatherMode,
        biomeId: 'lantern_cove' as BiomeId,
        speed: 2,
        motorActive: false,
      };

      for (let i = 0; i < 80; i++) {
        director.tick(0.1, input);
      }

      expect(onStillness).toHaveBeenCalledTimes(1);
    });

    it('forceTrigger spotlights known scenarios and rejects unknown ids', () => {
      const phaseChange = vi.fn();
      const director = new ScenarioDirector({ onSpotlightPhaseChange: phaseChange });
      expect(director.forceTrigger('lantern_tide')).toBe(true);
      expect(director.getPhase()).toBe('PRIMING');
      expect(director.getPhaseElapsed()).toBe(0);
      expect(director.getActiveSpotlight()?.id).toBe('lantern_tide');
      expect(director.forceTrigger('raindrop_sanctuary', { startActive: false })).toBe(true);
      expect(director.getPhase()).toBe('PRIMING');
      expect(director.getLensModifiers('jade', 'rain', 'lantern_cove').fishBreachFreqMul).toBe(1.6);
      expect(director.forceTrigger('not_a_scenario' as never)).toBe(false);
      expect(director.forceTrigger('not_a_scenario' as never, { startActive: true })).toBe(false);
    });

    it('forceTrigger with startActive transitions straight to ACTIVE and enables lens modifiers', () => {
      const phaseChange = vi.fn();
      const director = new ScenarioDirector({ onSpotlightPhaseChange: phaseChange });

      expect(director.forceTrigger('raindrop_sanctuary', { startActive: true })).toBe(true);
      expect(director.getPhase()).toBe('ACTIVE');
      expect(director.getPhaseElapsed()).toBe(0);
      expect(director.getActiveSpotlight()).toEqual({
        id: 'raindrop_sanctuary',
        kind: 'phenomenon',
        biomeId: null,
        resonant: true,
      });
      expect(director.getLensModifiers('jade', 'rain', 'lantern_cove').fishBreachFreqMul).toBe(2.0);
      expect(phaseChange).toHaveBeenLastCalledWith('ACTIVE', {
        id: 'raindrop_sanctuary',
        kind: 'phenomenon',
        biomeId: null,
        resonant: true,
      });

      expect(director.forceTrigger('tidal_resonance', { startActive: true })).toBe(true);
      expect(director.getPhase()).toBe('ACTIVE');
      expect(director.getPhaseElapsed()).toBe(0);
      expect(director.getActiveSpotlight()).toEqual({
        id: 'tidal_resonance',
        kind: 'biome_moment',
        biomeId: 'moonlit_inlet',
        resonant: true,
      });
      expect(
        director.getLensModifiers('midnight', 'still', 'moonlit_inlet').chimeEchoRangeMul,
      ).toBe(2.0);
    });
  });

  describe('dev scenario condition resolution', () => {
    it('resolves eligible time/weather for every global phenomenon', () => {
      for (const def of GLOBAL_PHENOMENA) {
        const conditions = resolvePhenomenonConditions(def.id, 'jade', 'still');
        expect(conditions).not.toBeNull();
        if (!conditions) continue;
        expect(def.isEligible(conditions.time, conditions.weather)).toBe(true);
      }
      expect(resolvePhenomenonConditions('not_a_scenario' as never, 'jade', 'still')).toBeNull();
    });

    it('preserves current conditions when eligible and switches weather-only phenomena minimally', () => {
      expect(resolvePhenomenonConditions('breeze_reeds', 'dusk', 'breeze')).toEqual({
        time: 'dusk',
        weather: 'breeze',
      });
      expect(resolvePhenomenonConditions('breeze_reeds', 'dusk', 'still')).toEqual({
        time: 'dusk',
        weather: 'breeze',
      });
      expect(resolvePhenomenonConditions('lantern_tide', 'jade', 'rain')).toEqual({
        time: 'dusk',
        weather: 'still',
      });
      expect(resolvePhenomenonConditions('starlight_mirror', 'midnight', 'still')).toEqual({
        time: 'midnight',
        weather: 'still',
      });
    });

    it('resolves the owning biome and resonant conditions for every biome moment', () => {
      for (const def of Object.values(BIOME_MOMENTS)) {
        const resolved = resolveBiomeMomentConditions(def.id as BiomeMomentId, 'jade', 'still');
        expect(resolved).not.toBeNull();
        if (!resolved) continue;
        expect(resolved.biomeId).toBe(def.biomeId);
        expect(def.resonanceMatch(resolved.conditions.time, resolved.conditions.weather)).toBe(
          true,
        );
      }
      expect(resolveBiomeMomentConditions('not_a_moment' as never, 'jade', 'still')).toBeNull();
      // Already-resonant conditions stay untouched when exactPreset is omitted/false.
      expect(resolveBiomeMomentConditions('tidal_resonance', 'jade', 'still')).toEqual({
        biomeId: 'moonlit_inlet',
        conditions: { time: 'jade', weather: 'still' },
      });
      expect(resolveBiomeMomentConditions('tidal_resonance', 'midnight', 'still')).toEqual({
        biomeId: 'moonlit_inlet',
        conditions: { time: 'midnight', weather: 'still' },
      });
    });

    it('returns the canonical preset pair when exactPreset is true even on partial OR matches', () => {
      expect(resolveBiomeMomentConditions('tidal_resonance', 'jade', 'still', true)).toEqual({
        biomeId: 'moonlit_inlet',
        conditions: { time: 'midnight', weather: 'still' },
      });
      expect(resolveBiomeMomentConditions('the_unfurling', 'dawn', 'rain', true)).toEqual({
        biomeId: 'lotus_basin',
        conditions: { time: 'dawn', weather: 'mist' },
      });
      expect(resolveBiomeMomentConditions('curtain_of_leaves', 'dusk', 'breeze', true)).toEqual({
        biomeId: 'willow_drift',
        conditions: { time: 'dusk', weather: 'rain' },
      });
      expect(resolveBiomeMomentConditions('silver_run', 'jade', 'still', true)).toEqual({
        biomeId: 'silver_bend',
        conditions: { time: 'jade', weather: 'rain' },
      });
      expect(resolveBiomeMomentConditions('patient_heron', 'dusk', 'still', true)).toEqual({
        biomeId: 'quiet_marsh',
        conditions: { time: 'dawn', weather: 'still' },
      });
      expect(
        resolveBiomeMomentConditions('not_a_moment' as never, 'jade', 'still', true),
      ).toBeNull();
    });
  });
});
