import { describe, expect, it } from 'vitest';
import {
  BOAT_SKINS,
  COSTUMES,
  DRIFT_BOTTLE_CATALOG,
  JOURNAL_NOTES,
  evaluateCosmeticUnlocks,
  getBoatSkin,
  getCostume,
} from './cosmetics';
import { createDefaultSave } from './persistence';

describe('Cosmetics, Journal Notes & Drift-Bottle Catalog', () => {
  it('defines exactly 7 costumes, 7 boat skins, 16 journal notes, and 10 drift bottles', () => {
    expect(COSTUMES).toHaveLength(7);
    expect(BOAT_SKINS).toHaveLength(7);
    expect(JOURNAL_NOTES).toHaveLength(16);
    expect(DRIFT_BOTTLE_CATALOG).toHaveLength(10);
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
});
