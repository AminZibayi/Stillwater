import { describe, expect, it } from 'vitest';
import {
  ARC_BOTTLE_IDS,
  BOAT_SKINS,
  COSTUMES,
  DRIFT_BOTTLE_CATALOG,
  JOURNAL_NOTES,
  POND_ARTS_CATALOG,
  QUIET_LAUNCH_MILESTONES,
  canUnlockQuietLaunch,
  evaluateCosmeticUnlocks,
  evaluateQuietLaunchUnlock,
  getBoatSkin,
  getCostume,
} from './content/cosmetics';
import { createDefaultSave } from './platform/persistence';

describe('Cosmetics, Journal Notes & Drift-Bottle Catalog', () => {
  it('defines exactly 7 costumes, 7 boat skins, 16 journal notes, 10 drift bottles, and 5 pond arts', () => {
    expect(COSTUMES).toHaveLength(7);
    expect(BOAT_SKINS).toHaveLength(7);
    expect(JOURNAL_NOTES).toHaveLength(16);
    expect(DRIFT_BOTTLE_CATALOG).toHaveLength(10);
    expect(POND_ARTS_CATALOG).toHaveLength(5);

    expect(JOURNAL_NOTES.some((n) => n.id === 'breeze_reeds')).toBe(true);
    expect(JOURNAL_NOTES.find((n) => n.id === 'silver_mist_veil')?.image).toBe(
      '/assets/journal/14_silver_mist.png',
    );
    expect(DRIFT_BOTTLE_CATALOG.map((b) => b.number)).toEqual([
      '01',
      '02',
      '03',
      '04',
      '05',
      '06',
      '07',
      '08',
      '09',
      '10',
    ]);
    expect(ARC_BOTTLE_IDS.arc_1).toEqual([
      'bottle_01_flute',
      'bottle_06_downstream',
      'bottle_09_echo',
    ]);
    expect(ARC_BOTTLE_IDS.arc_2).toEqual([
      'bottle_03_stones',
      'bottle_10_nest',
      'bottle_04_curtain',
    ]);
    expect(ARC_BOTTLE_IDS.arc_3).toEqual([
      'bottle_07_watcher',
      'bottle_08_cairn',
      'bottle_05_sunrise',
    ]);
    expect(ARC_BOTTLE_IDS.finale).toEqual(['bottle_02_bells']);
    expect(POND_ARTS_CATALOG.find((a) => a.id === 'lotus_awakening')?.finite).toBe(true);
  });

  it('strictly enforces zero Run-1 unlocks beyond Classic Rower and Terracotta Skiff', () => {
    const save = createDefaultSave();
    const result = evaluateCosmeticUnlocks(save);
    expect(result.newCostumes).toEqual([]);
    expect(result.newSkins).toEqual([]);
    expect(save.unlockedCostumes).toEqual(['classic_rower']);
    expect(save.unlockedBoatSkins).toEqual(['terracotta_skiff']);
  });

  it('unlocks costumes and boat skins deterministically when milestones are reached', () => {
    const save = createDefaultSave();
    save.stats.rainRowingSec = 305;
    save.stats.rainFishBreached = 3;
    save.stats.wishLanternsReleased = 10;
    for (let i = 1; i <= 10; i++) {
      save.litSanctuaries.push(`lan:${i},0`);
    }

    const result = evaluateCosmeticUnlocks(save);
    expect(result.newCostumes.map((c) => c.id)).toContain('rainfarer_slicker');
    expect(result.newSkins.map((s) => s.id)).toContain('cedar_brass_skiff');
    expect(result.newSkins.map((s) => s.id)).toContain('lotus_barge');
    expect(save.unlockedCostumes).toContain('rainfarer_slicker');
    expect(save.unlockedBoatSkins).toContain('cedar_brass_skiff');
  });

  it('falls back safely to Classic Rower and Terracotta Skiff for unknown IDs', () => {
    expect(getCostume('nonexistent').id).toBe('classic_rower');
    expect(getBoatSkin('nonexistent').id).toBe('terracotta_skiff');
  });

  it('locks Quiet Launch strictly until 15 Stone Sanctuaries and 3 completed Drift-Bottle stories', () => {
    const save = createDefaultSave();
    expect(canUnlockQuietLaunch(save)).toBe(false);
    expect(evaluateQuietLaunchUnlock(save)).toBe(false);
    expect(save.quietLaunchUnlocked).toBe(false);
    expect(save.boathouseRestored).toBe(false);

    for (let i = 0; i < QUIET_LAUNCH_MILESTONES.sanctuaries; i++) {
      save.litSanctuaries.push(`lan:${i},0`);
    }
    expect(save.litSanctuaries.length).toBe(15);
    expect(canUnlockQuietLaunch(save)).toBe(false);

    save.bottlesCompleted.push('bottle_01_flute', 'bottle_02_bells');
    expect(evaluateQuietLaunchUnlock(save)).toBe(false);

    save.bottlesCompleted.push('bottle_03_stones');
    expect(canUnlockQuietLaunch(save)).toBe(true);
    expect(evaluateQuietLaunchUnlock(save)).toBe(true);
    expect(save.quietLaunchUnlocked).toBe(true);
    expect(save.boathouseRestored).toBe(true);

    // Calling again once restored returns false (no duplicate celebration)
    expect(evaluateQuietLaunchUnlock(save)).toBe(false);
  });
});
