import { describe, expect, it, vi } from 'vitest';
import { BIOME_LIST, type BiomeId } from './biomes';
import { JOURNAL_NOTES } from './cosmetics';
import {
  type ActiveSpotlight,
  BIOME_MOMENTS,
  DIURNAL_INTERVALS,
  type DiurnalPace,
  GLOBAL_PHENOMENA,
  type GlobalPhenomenonId,
  ScenarioDirector,
  type SpotlightPhase,
  type StillnessEncounterType,
} from './scenarios';
import { TIME_ORDER, type TimeOfDay, type WeatherMode } from './theme';

const WEATHERS: WeatherMode[] = ['calm', 'rain', 'fireflies'];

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
      firefly_drift: (_t, w) => w === 'fireflies',
      morning_chorus: (t, w) => t === 'dawn' && w === 'calm',
      lantern_tide: (t, w) => t === 'dusk' && w === 'calm',
      raindrop_sanctuary: (_t, w) => w === 'rain',
      starlight_mirror: (t, w) => t === 'midnight' && w === 'calm',
      silver_mist_veil: (t, w) => t === 'dawn' && w === 'rain',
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
        match: (t) => t === 'dawn' || t === 'dusk',
      },
      lantern_cove: {
        id: 'echoing_ring',
        match: (t, w) => t === 'midnight' || w === 'fireflies',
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
        match: (t, w) => t === 'dawn' || w === 'fireflies',
      },
      silver_bend: {
        id: 'silver_run',
        match: (t, w) => t === 'jade' || w === 'rain',
      },
      quiet_marsh: {
        id: 'patient_heron',
        match: (t, w) => t === 'dawn' || w === 'calm',
      },
      dragonfly_reach: {
        id: 'iridescent_halo',
        match: (t, w) => t === 'jade' || w === 'calm',
      },
      moonlit_inlet: {
        id: 'tidal_resonance',
        match: (t, w) => t === 'midnight' || w === 'calm',
      },
      cattail_hollow: {
        id: 'seed_fluff_drift',
        match: (t, w) => t === 'dusk' || w === 'fireflies',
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
        weather: 'calm' as WeatherMode,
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

      // Dawn + Calm in Quiet Marsh -> both 'patient_heron' (resonant) and 'morning_chorus' are eligible
      const input = {
        time: 'dawn' as TimeOfDay,
        weather: 'calm' as WeatherMode,
        biomeId: 'quiet_marsh' as BiomeId,
        speed: 12,
        motorActive: false,
      };

      const initialScores = director.scoreCandidates('dawn', 'calm', 'quiet_marsh');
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

    it('ranks resonant biome moments above non-resonant ones', () => {
      const director = new ScenarioDirector();
      const resonant = director.scoreCandidates('dusk', 'rain', 'willow_drift');
      const nonResonant = director.scoreCandidates('jade', 'calm', 'willow_drift');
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

      expect(director.getLensModifiers('jade', 'calm', 'lantern_cove')).toEqual({
        lanternRadiusMul: 1.0,
        fishVisibilityMul: 1.3,
        fishBreachFreqMul: 1.0,
        chimeEchoRangeMul: 1.0,
        willowRainBaffle: false,
        fireflyGuideActive: false,
      });

      expect(director.getLensModifiers('midnight', 'rain', 'willow_drift')).toEqual({
        lanternRadiusMul: 1.2,
        fishVisibilityMul: 1.0,
        fishBreachFreqMul: 1.6,
        chimeEchoRangeMul: 1.4,
        willowRainBaffle: true,
        fireflyGuideActive: false,
      });

      expect(director.getLensModifiers('dusk', 'fireflies', 'cattail_hollow')).toEqual({
        lanternRadiusMul: 1.0,
        fishVisibilityMul: 1.0,
        fishBreachFreqMul: 1.0,
        chimeEchoRangeMul: 1.0,
        willowRainBaffle: false,
        fireflyGuideActive: true,
      });
    });

    it('elevates modifiers when raindrop_sanctuary, tidal_resonance, or firefly_drift is ACTIVE', () => {
      // 1. Active raindrop_sanctuary -> fishBreachFreqMul = 2.0
      const rainDirector = new ScenarioDirector({
        primingDurationSec: 1,
        activeDurationSec: 5,
      });
      // In willow_drift at jade + rain, raindrop_sanctuary and curtain_of_leaves compete;
      // use a biome without rain resonance (lantern_cove) so raindrop_sanctuary wins immediately.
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
        weather: 'fireflies' as WeatherMode,
        biomeId: 'moonlit_inlet' as BiomeId,
        speed: 12,
        motorActive: false,
      };
      // In moonlit_inlet at midnight+fireflies: tidal_resonance has +0.6 resonance, firefly_drift has +0.4
      tidalDirector.tick(0.5, tidalInput); // PRIMING tidal_resonance
      expect(tidalDirector.getActiveSpotlight()?.id).toBe('tidal_resonance');
      tidalDirector.tick(1, tidalInput); // ACTIVE tidal_resonance
      expect(
        tidalDirector.getLensModifiers('midnight', 'fireflies', 'moonlit_inlet').chimeEchoRangeMul,
      ).toBe(2.0);

      // 3. Active firefly_drift -> fireflyGuideActive = true even if weather switches to calm
      const fireflyDirector = new ScenarioDirector({
        primingDurationSec: 1,
        activeDurationSec: 5,
      });
      const fireflyInput = {
        time: 'jade' as TimeOfDay,
        weather: 'fireflies' as WeatherMode,
        biomeId: 'whispering_reeds' as BiomeId,
        speed: 12,
        motorActive: false,
      };
      fireflyDirector.tick(0.5, fireflyInput); // PRIMING firefly_drift
      expect(fireflyDirector.getActiveSpotlight()?.id).toBe('firefly_drift');
      fireflyDirector.tick(1, fireflyInput); // ACTIVE firefly_drift
      expect(
        fireflyDirector.getLensModifiers('jade', 'calm', 'whispering_reeds').fireflyGuideActive,
      ).toBe(true);
    });
  });

  describe('Stillness Encounters & Action Witnessing', () => {
    it('triggers after 8.0s continuous stillness in Calm/Fireflies and 12.0s in Rain', () => {
      const encounters: Array<{ encounter: StillnessEncounterType; biomeId: BiomeId }> = [];
      const resets: Array<{ encounter: StillnessEncounterType; biomeId: BiomeId }> = [];
      const witnessed: GlobalPhenomenonId[] = [];

      const director = new ScenarioDirector({
        rng: () => 0,
        onStillnessEncounter: (encounter, biomeId) => encounters.push({ encounter, biomeId }),
        onStillnessReset: (encounter, biomeId) => resets.push({ encounter, biomeId }),
        onPhenomenonWitnessed: (id) => witnessed.push(id),
      });

      const calmStill = {
        time: 'dawn' as TimeOfDay,
        weather: 'calm' as WeatherMode,
        biomeId: 'dragonfly_reach' as BiomeId,
        speed: 4,
        motorActive: false,
        steeringActive: false,
      };

      // 7.5s is not enough
      director.tick(7.5, calmStill);
      expect(encounters).toHaveLength(0);

      // +0.5s reaches 8.0s -> triggers resting_dragonfly and morning_chorus (dawn+calm)
      director.tick(0.5, calmStill);
      expect(encounters).toEqual([{ encounter: 'resting_dragonfly', biomeId: 'dragonfly_reach' }]);
      expect(witnessed).toContain('morning_chorus');
      expect(director.getStillnessCooldown()).toBe(45);

      // Moving resets active encounter and resets cooldown to 45s
      director.tick(5, calmStill); // cooldown at 40s
      expect(director.getStillnessCooldown()).toBe(40);
      director.tick(0.5, { ...calmStill, speed: 12 });
      expect(resets).toEqual([{ encounter: 'resting_dragonfly', biomeId: 'dragonfly_reach' }]);
      expect(director.getActiveStillnessEncounter()).toBeNull();
      expect(director.getStillnessCooldown()).toBe(45);

      // Wait out 45s cooldown while sailing
      director.tick(45, { ...calmStill, speed: 15 });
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
      expect(witnessed).toContain('silver_mist_veil');
    });

    it('breaks stillness accumulation on speed >= 10, motorActive, or steeringActive', () => {
      const onStillness = vi.fn();
      const director = new ScenarioDirector({
        rng: () => 0,
        onStillnessEncounter: onStillness,
      });

      const base = {
        time: 'jade' as TimeOfDay,
        weather: 'calm' as WeatherMode,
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

    it('witnesses starlight_mirror on chime in midnight+calm and lantern_tide on wish lantern in dusk+calm', () => {
      const witnessed: GlobalPhenomenonId[] = [];
      const director = new ScenarioDirector({
        onPhenomenonWitnessed: (id) => witnessed.push(id),
      });

      expect(director.notifyChime('dawn', 'calm')).toBe(false);
      expect(director.notifyChime('midnight', 'rain')).toBe(false);
      expect(director.notifyChime('midnight', 'calm')).toBe(true);

      expect(director.notifyWishLanternReleased('jade', 'calm')).toBe(false);
      expect(director.notifyWishLanternReleased('dusk', 'fireflies')).toBe(false);
      expect(director.notifyWishLanternReleased('dusk', 'calm')).toBe(true);

      expect(witnessed).toEqual(['starlight_mirror', 'lantern_tide']);
    });

    it('handles floating-point accumulation across 80 x 0.1s ticks cleanly', () => {
      const onStillness = vi.fn();
      const director = new ScenarioDirector({ onStillnessEncounter: onStillness });
      const input = {
        time: 'jade' as TimeOfDay,
        weather: 'fireflies' as WeatherMode,
        biomeId: 'lantern_cove' as BiomeId,
        speed: 2,
        motorActive: false,
      };

      for (let i = 0; i < 80; i++) {
        director.tick(0.1, input);
      }

      expect(onStillness).toHaveBeenCalledTimes(1);
    });
  });
});
