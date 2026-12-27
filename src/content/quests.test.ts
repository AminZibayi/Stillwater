import { getWaterAwakeningThreshold } from '@/content/biomes';
import { createDefaultSave } from '@/platform/persistence';
import { describe, expect, it } from 'vitest';
import {
  WISH_LANTERN_UNLOCK_LIT_THRESHOLD,
  countLitSanctuariesInBiome,
  resolveAmbientQuest,
} from './quests';

describe('ambient quests resolver', () => {
  it('guides fresh onboarding step by step until release', () => {
    const save = createDefaultSave();

    // 0. Fresh start: row manually until ~150u
    expect(resolveAmbientQuest({ save })).toEqual({
      id: 'onboard_row',
      kind: 'onboarding',
      hasTouchCopy: true,
    });
    expect(resolveAmbientQuest({ save, rowedEnough: false })).toEqual({
      id: 'onboard_row',
      kind: 'onboarding',
      hasTouchCopy: true,
    });

    // 1. After manual rowing threshold, before Water Bell
    expect(resolveAmbientQuest({ save, rowedEnough: true })).toEqual({
      id: 'onboard_first_shrine',
      kind: 'onboarding',
      biomeId: 'lantern_cove',
    });

    // Legacy save with autoDrift already unlocked skips Stage 0
    const legacySave = createDefaultSave();
    (legacySave.tools as { autoDrift?: boolean }).autoDrift = true;
    expect(resolveAmbientQuest({ save: legacySave })).toEqual({
      id: 'onboard_first_shrine',
      kind: 'onboarding',
      biomeId: 'lantern_cove',
    });

    // 2. Water Bell unlocked, no shrines lit
    save.tools.waterBell = true;
    expect(resolveAmbientQuest({ save })).toEqual({
      id: 'onboard_ring_bell',
      kind: 'onboarding',
      biomeId: 'lantern_cove',
      shrineAct: 'acoustic',
      hasTouchCopy: true,
    });

    // 3. Lighting shrines toward Wish Lantern threshold
    save.litSanctuaries.push('lan:0,0');
    expect(resolveAmbientQuest({ save })).toEqual({
      id: 'onboard_light_cove',
      kind: 'onboarding',
      biomeId: 'lantern_cove',
      progress: 1,
      total: WISH_LANTERN_UNLOCK_LIT_THRESHOLD,
    });

    for (let i = 1; i < WISH_LANTERN_UNLOCK_LIT_THRESHOLD; i++) {
      save.litSanctuaries.push(`lan:${i},0`);
    }
    expect(resolveAmbientQuest({ save })).toEqual({
      id: 'onboard_return_boathouse',
      kind: 'onboarding',
      biomeId: 'lantern_cove',
    });

    // 4. Wish Lanterns unlocked, Lantern Cove not yet awakened
    save.tools.wishLanterns = true;
    const coveThreshold = getWaterAwakeningThreshold('lantern_cove');
    expect(resolveAmbientQuest({ save, lanternCoveLitCount: 1 })).toEqual({
      id: 'onboard_awaken_cove',
      kind: 'onboarding',
      biomeId: 'lantern_cove',
      progress: Math.min(coveThreshold, 1),
      total: coveThreshold,
    });

    // 5. Lantern Cove awakened, no Drift Bottles found
    save.awakenedWaters.push('lantern_cove');
    expect(resolveAmbientQuest({ save })).toEqual({
      id: 'onboard_find_first_bottle',
      kind: 'onboarding',
      biomeId: 'whispering_reeds',
      bottleId: 'bottle_01_flute',
    });

    // 6. Active tracked bottle
    save.bottlesFound.push('bottle_01_flute');
    save.activeBottleId = 'bottle_01_flute';
    expect(resolveAmbientQuest({ save })).toEqual({
      id: 'onboard_follow_bottle',
      kind: 'onboarding',
      bottleId: 'bottle_01_flute',
    });

    // 7. No tracked bottle -> visit Outpost Pier sundial (unless already beside it)
    save.activeBottleId = null;
    expect(resolveAmbientQuest({ save })).toEqual({
      id: 'onboard_visit_sundial',
      kind: 'onboarding',
    });
    expect(resolveAmbientQuest({ save, worldInstrumentNearby: true })).toBeNull();
  });

  it('ignores unknown bottle ids and keeps onboarding coherent', () => {
    const save = createDefaultSave();
    save.tools.waterBell = true;
    save.tools.wishLanterns = true;
    save.litSanctuaries.push('lan:0,0', 'lan:1,0', 'lan:2,0');
    save.awakenedWaters.push('lantern_cove');
    save.bottlesFound.push('bottle_01_flute');
    save.activeBottleId = 'unknown_bottle';

    expect(resolveAmbientQuest({ save })).toEqual({
      id: 'onboard_visit_sundial',
      kind: 'onboarding',
    });
  });

  it('collapses completely to null when idle after onboarding and fills during encounters', () => {
    const save = createDefaultSave();
    save.onboardingReleased = true;
    save.awakenedWaters.push('lantern_cove');

    // Idle in an awakened water or with no biome
    expect(resolveAmbientQuest({ save })).toBeNull();
    expect(resolveAmbientQuest({ save, currentBiomeId: 'lantern_cove' })).toBeNull();

    // Near a world instrument with no tracked bottle -> no duplicate prompt
    expect(
      resolveAmbientQuest({
        save,
        currentBiomeId: 'mossy_shallows',
        worldInstrumentNearby: true,
      }),
    ).toBeNull();

    // Entering an unawakened water shows biome awakening progress and shrine act hint
    const mossyThreshold = getWaterAwakeningThreshold('mossy_shallows');
    expect(
      resolveAmbientQuest({
        save,
        currentBiomeId: 'mossy_shallows',
        currentBiomeLitCount: 1,
      }),
    ).toEqual({
      id: 'encounter_awaken_water',
      kind: 'encounter',
      biomeId: 'mossy_shallows',
      shrineAct: 'offering',
      progress: 1,
      total: mossyThreshold,
    });

    // Tracked bottle takes priority during post-onboarding encounters
    save.activeBottleId = 'bottle_06_downstream';
    expect(resolveAmbientQuest({ save, currentBiomeId: 'mossy_shallows' })).toEqual({
      id: 'encounter_track_bottle',
      kind: 'encounter',
      bottleId: 'bottle_06_downstream',
    });
  });

  it('counts deduplicated lit sanctuaries per biome using wrapped chunk keys', () => {
    const lit = ['lan:0,0', 'lan:0,0', 'invalid', 'lan:999,abc'];
    expect(countLitSanctuariesInBiome(lit, 'lantern_cove')).toBe(1);
    expect(countLitSanctuariesInBiome(lit, 'mossy_shallows')).toBe(0);
  });
});
