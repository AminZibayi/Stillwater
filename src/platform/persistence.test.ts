import { describe, expect, it } from 'vitest';
import {
  addUnique,
  createDefaultSave,
  loadSave,
  parseSaveJson,
  readBackupSaveRaw,
  resetSave,
  SAVE_BACKUP_KEY,
  SAVE_SHADOW_KEY,
  SAVE_STORAGE_KEY,
  type StillwaterSaveV1,
  saveState,
} from './persistence';

function createMockStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('Stillwater Save Persistence (StillwaterSaveV1)', () => {
  it('createDefaultSave returns strict Run-1 defaults with no alternate unlocks', () => {
    const save = createDefaultSave();
    expect(save.version).toBe(1);
    expect(typeof save.timestamp).toBe('number');
    expect(save.litSanctuaries).toEqual([]);
    expect(save.discoveredBiomes).toEqual(['lantern_cove']);
    expect(save.discoveredChunks).toEqual(['0,0']);
    expect(save.completedRituals).toEqual([]);
    expect(save.bottlesFound).toEqual([]);
    expect(save.bottlesCompleted).toEqual([]);
    expect(save.activeBottleId).toBeNull();
    expect(save.journalStamps).toEqual([]);
    expect(save.journalSightings).toEqual([]);
    expect(save.unlockedCostumes).toEqual(['classic_rower']);
    expect(save.equippedCostume).toBe('classic_rower');
    expect(save.unlockedBoatSkins).toEqual(['terracotta_skiff']);
    expect(save.equippedBoatSkin).toBe('terracotta_skiff');
    expect(save.boathouseRestored).toBe(false);
    expect(save.quietLaunchUnlocked).toBe(false);
    expect(save.activeCraft).toBe('skiff');
    expect(save.unlockedChimes).toEqual(['default_bell']);
    expect(save.equippedChime).toBe('default_bell');
    expect(save.tools).toEqual({
      autoDrift: false,
      waterBell: false,
      wishLanterns: false,
      journalCompass: false,
      compass: false,
      fixedSundials: false,
      fixedWeatherVanes: false,
      portableClock: false,
      portableWeatherGlass: false,
    });
    expect(save.unlockedJournalTabs).toEqual({
      notes: false,
      postcards: false,
      arts: false,
      chart: false,
    });
    expect(save.onboardingReleased).toBe(false);
    expect(save.carriedWishLanterns).toBe(0);
    expect(save.awakenedWaters).toEqual([]);
    expect(save.bloomedLotusAltars).toEqual([]);
    expect(save.currentTime).toBe('dusk');
    expect(save.currentWeather).toBe('still');
    expect(save.stats).toEqual({
      totalDistanceM: 0,
      totalStillnessSec: 0,
      wishLanternsReleased: 0,
      frogsLeaped: 0,
      fishBreached: 0,
      dragonfliesPerched: 0,
      rainRowingSec: 0,
      rainFishBreached: 0,
      silverBendDistanceM: 0,
    });

    // Mutating one instance must not affect subsequent defaults.
    save.unlockedCostumes.push('rain_cloak');
    expect(createDefaultSave().unlockedCostumes).toEqual(['classic_rower']);
  });

  it('migrates legacy v1 saves by inferring Journal tabs, Compass, and onboarding release', () => {
    const storage = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({
        version: 1,
        timestamp: 7,
        litSanctuaries: ['lan:0,0'],
        discoveredBiomes: ['lantern_cove', 'whispering_reeds'],
        bottlesFound: ['bottle_01_flute'],
        journalSightings: ['azure_dragonfly'],
        completedRituals: ['still_water'],
        tools: {
          waterBell: false,
          wishLanterns: false,
          journalCompass: true,
          fixedSundials: false,
          fixedWeatherVanes: false,
          portableClock: false,
          portableWeatherGlass: false,
        },
      }),
    });
    const save = loadSave(storage);

    expect(save.unlockedJournalTabs).toEqual({
      chart: true,
      postcards: true,
      notes: true,
      arts: true,
    });
    expect(save.tools.compass).toBe(true);
    // No fixed sundials and no completed bottles yet: onboarding has not released.
    expect(save.onboardingReleased).toBe(false);
  });

  it('marks onboarding released for legacy saves with sundials or completed bottles', () => {
    const storage = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({
        version: 1,
        bottlesFound: ['bottle_01_flute'],
        bottlesCompleted: ['bottle_01_flute'],
        tools: {
          waterBell: false,
          wishLanterns: false,
          journalCompass: false,
          fixedSundials: false,
          fixedWeatherVanes: false,
          portableClock: false,
          portableWeatherGlass: false,
        },
      }),
    });
    const save = loadSave(storage);

    expect(save.onboardingReleased).toBe(true);
    expect(save.tools.autoDrift).toBe(true);
    expect(save.tools.compass).toBe(true);
    expect(save.unlockedJournalTabs.postcards).toBe(true);
  });

  it('migrates legacy autoDrift for any save with progress while keeping fresh saves locked', () => {
    const withBell = loadSave(
      createMockStorage({
        [SAVE_STORAGE_KEY]: JSON.stringify({
          version: 1,
          tools: { waterBell: true },
        }),
      }),
    );
    expect(withBell.tools.autoDrift).toBe(true);

    const withShrine = loadSave(
      createMockStorage({
        [SAVE_STORAGE_KEY]: JSON.stringify({
          version: 1,
          litSanctuaries: ['lan:0,0'],
          tools: { waterBell: false },
        }),
      }),
    );
    expect(withShrine.tools.autoDrift).toBe(true);

    const withRelease = loadSave(
      createMockStorage({
        [SAVE_STORAGE_KEY]: JSON.stringify({
          version: 1,
          onboardingReleased: true,
          tools: { waterBell: false },
        }),
      }),
    );
    expect(withRelease.tools.autoDrift).toBe(true);

    const withBiome = loadSave(
      createMockStorage({
        [SAVE_STORAGE_KEY]: JSON.stringify({
          version: 1,
          discoveredBiomes: ['lantern_cove', 'whispering_reeds'],
          tools: { waterBell: false },
        }),
      }),
    );
    expect(withBiome.tools.autoDrift).toBe(true);

    const freshLocked = loadSave(
      createMockStorage({
        [SAVE_STORAGE_KEY]: JSON.stringify({
          version: 1,
          tools: { autoDrift: false, waterBell: false },
        }),
      }),
    );
    expect(freshLocked.tools.autoDrift).toBe(false);
  });

  it('round-trips full save state through mock Storage and updates timestamp', () => {
    const storage = createMockStorage();
    const save: StillwaterSaveV1 = {
      ...createDefaultSave(),
      timestamp: 1000,
      litSanctuaries: ['lan:0,0', 'lan:1,0'],
      discoveredBiomes: ['lantern_cove', 'lotus_basin'],
      discoveredChunks: ['0,0', '1,0'],
      completedRituals: ['harmonic_chain_0'],
      bottlesFound: ['bottle_01'],
      bottlesCompleted: ['bottle_01'],
      activeBottleId: 'bottle_02',
      journalStamps: ['tied_reed_flute'],
      journalSightings: ['azure_dragonfly'],
      unlockedCostumes: ['classic_rower', 'marsh_poncho'],
      equippedCostume: 'marsh_poncho',
      unlockedBoatSkins: ['terracotta_skiff', 'cedar_varnish'],
      equippedBoatSkin: 'cedar_varnish',
      boathouseRestored: true,
      quietLaunchUnlocked: true,
      activeCraft: 'quiet_launch',
      unlockedChimes: ['default_bell', 'bamboo_chime'],
      equippedChime: 'bamboo_chime',
      tools: {
        autoDrift: true,
        waterBell: true,
        wishLanterns: true,
        journalCompass: true,
        compass: true,
        fixedSundials: true,
        fixedWeatherVanes: false,
        portableClock: true,
        portableWeatherGlass: false,
      },
      carriedWishLanterns: 2,
      awakenedWaters: ['lantern_cove'],
      bloomedLotusAltars: ['lotus:0,-2'],
      currentTime: 'dawn',
      currentWeather: 'mist',
      stats: {
        totalDistanceM: 1240.5,
        totalStillnessSec: 45,
        wishLanternsReleased: 3,
        frogsLeaped: 2,
        fishBreached: 4,
        dragonfliesPerched: 1,
        rainRowingSec: 18.5,
        rainFishBreached: 2,
        silverBendDistanceM: 310,
      },
    };

    const ok = saveState(save, storage);
    expect(ok).toBe(true);
    expect(save.timestamp).toBeGreaterThan(1000);

    const loaded = loadSave(storage);
    expect(loaded).toEqual(save);
  });

  it('handles missing window/storage and throwing storage safely', () => {
    const fallback = loadSave();
    expect(fallback.version).toBe(1);
    expect(fallback.equippedCostume).toBe('classic_rower');

    expect(saveState(createDefaultSave())).toBe(false);

    const throwingStorage: Storage = {
      length: 0,
      clear: () => {},
      key: () => null,
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };

    expect(loadSave(throwingStorage).equippedBoatSkin).toBe('terracotta_skiff');
    expect(saveState(createDefaultSave(), throwingStorage)).toBe(false);
    expect(resetSave(throwingStorage).activeCraft).toBe('skiff');
  });

  it('falls back to defaults on corrupt JSON or wrong version', () => {
    const corrupt = createMockStorage({ [SAVE_STORAGE_KEY]: '{not-valid-json' });
    expect(loadSave(corrupt).discoveredBiomes).toEqual(['lantern_cove']);

    const primitive = createMockStorage({ [SAVE_STORAGE_KEY]: '"hello"' });
    expect(loadSave(primitive).litSanctuaries).toEqual([]);

    const wrongVersion = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({ version: 2, equippedCostume: 'marsh_poncho' }),
    });
    const loaded = loadSave(wrongVersion);
    expect(loaded.version).toBe(1);
    expect(loaded.equippedCostume).toBe('classic_rower');
  });

  it('hydrates partial objects and resets invalid or locked equipped selections', () => {
    const partial = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({
        version: 1,
        boathouseRestored: true,
        quietLaunchUnlocked: false,
        activeCraft: 'quiet_launch',
        unlockedCostumes: ['marsh_poncho'],
        equippedCostume: 'locked_costume',
        unlockedBoatSkins: [],
        equippedBoatSkin: 'cedar_varnish',
        unlockedChimes: ['bamboo_chime'],
        equippedChime: 'singing_bowl',
        carriedWishLanterns: 9,
        stats: {
          totalDistanceM: 420,
          rainRowingSec: -5,
          fishBreached: Number.NaN,
        },
      }),
    });

    const loaded = loadSave(partial);
    expect(loaded.boathouseRestored).toBe(true);
    expect(loaded.litSanctuaries).toEqual([]);
    expect(loaded.discoveredBiomes).toEqual(['lantern_cove']);
    expect(loaded.discoveredChunks).toEqual(['0,0']);
    expect(loaded.unlockedCostumes).toEqual(['classic_rower', 'marsh_poncho']);
    expect(loaded.equippedCostume).toBe('classic_rower');
    expect(loaded.unlockedBoatSkins).toEqual(['terracotta_skiff']);
    expect(loaded.equippedBoatSkin).toBe('terracotta_skiff');
    expect(loaded.unlockedChimes).toEqual(['default_bell', 'bamboo_chime']);
    expect(loaded.equippedChime).toBe('default_bell');
    expect(loaded.quietLaunchUnlocked).toBe(false);
    expect(loaded.activeCraft).toBe('skiff');
    expect(loaded.carriedWishLanterns).toBe(3);
    expect(loaded.stats.totalDistanceM).toBe(420);
    expect(loaded.stats.rainRowingSec).toBe(0);
    expect(loaded.stats.fishBreached).toBe(0);
    expect(loaded.stats.silverBendDistanceM).toBe(0);
  });

  it('migrates legacy weather, rituals, sightings, and infers tools on older saves', () => {
    const legacy = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({
        version: 1,
        litSanctuaries: ['lan:0,0'],
        discoveredBiomes: ['lantern_cove', 'whispering_reeds'],
        discoveredChunks: ['0,0', '1,0', '2,0', '3,0', '4,0', '5,0'],
        awakenedWaters: ['lantern_cove', 'whispering_reeds'],
        bottlesCompleted: [
          'bottle_01_flute',
          'bottle_06_downstream',
          'bottle_09_echo',
          'bottle_03_stones',
          'bottle_10_nest',
          'bottle_04_curtain',
        ],
        completedRituals: ['lantern_escort', 'silent_oar', 'current_dance'],
        journalSightings: ['firefly_drift', 'morning_chorus'],
        currentWeather: 'fireflies',
        carriedWishLanterns: -2,
      }),
    });

    const loaded = loadSave(legacy);
    expect(loaded.currentWeather).toBe('still');
    expect(loaded.currentTime).toBe('dusk');
    expect(loaded.carriedWishLanterns).toBe(0);
    expect(loaded.completedRituals).toEqual(['current_dance', 'silent_oar']);
    expect(loaded.journalSightings).toEqual(['morning_chorus']);
    expect(loaded.tools).toEqual({
      autoDrift: true,
      waterBell: true,
      wishLanterns: true,
      journalCompass: true,
      compass: true,
      fixedSundials: true,
      fixedWeatherVanes: true,
      portableClock: true,
      portableWeatherGlass: true,
    });

    const legacyCalm = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({ version: 1, currentWeather: 'calm' }),
    });
    expect(loadSave(legacyCalm).currentWeather).toBe('still');
  });

  it('deduplicates string arrays on load and addUnique appends only new values', () => {
    const dupStorage = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({
        version: 1,
        litSanctuaries: ['lan:0,0', 'lan:1,0', 'lan:0,0', 42, null],
        discoveredBiomes: ['Lantern Cove', 'lantern_cove', 'Silver Bend'],
        unlockedCostumes: ['classic_rower', 'classic_rower', 'rain_cloak', 'rain_cloak'],
      }),
    });

    const loaded = loadSave(dupStorage);
    expect(loaded.litSanctuaries).toEqual(['lan:0,0', 'lan:1,0']);
    expect(loaded.discoveredBiomes).toEqual(['lantern_cove', 'silver_bend']);
    expect(loaded.unlockedCostumes).toEqual(['classic_rower', 'rain_cloak']);

    const list = ['a', 'b'];
    expect(addUnique(list, 'b')).toBe(false);
    expect(addUnique(list, 'c')).toBe(true);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('restores the origin biome when discoveredBiomes is empty or unrecognized', () => {
    const empty = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({ version: 1, discoveredBiomes: [] }),
    });
    expect(loadSave(empty).discoveredBiomes).toEqual(['lantern_cove']);

    const unrecognized = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({
        version: 1,
        discoveredBiomes: ['Lost Lagoon', 'Nowhere', 42, null],
      }),
    });
    expect(loadSave(unrecognized).discoveredBiomes).toEqual(['lantern_cove']);
  });

  it('resetSave removes the stored key and returns fresh Run-1 defaults', () => {
    const storage = createMockStorage();
    const custom = createDefaultSave();
    custom.boathouseRestored = true;
    custom.stats.totalDistanceM = 999;
    saveState(custom, storage);
    expect(storage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();

    const reset = resetSave(storage);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(reset.boathouseRestored).toBe(false);
    expect(reset.stats.totalDistanceM).toBe(0);
    expect(reset.equippedCostume).toBe('classic_rower');
  });
});

describe('Phase 0 persistence migration & backup recovery', () => {
  it('preserves corrupted JSON in SAVE_BACKUP_KEY instead of silently discarding it', () => {
    const storage = createMockStorage({ [SAVE_STORAGE_KEY]: '{not valid json' });
    const loaded = loadSave(storage);
    expect(loaded.version).toBe(1);
    expect(storage.getItem(SAVE_BACKUP_KEY)).toBe('{not valid json');
  });

  it('leaves a future-version primary save untouched and plays on defaults', () => {
    const futureRaw = JSON.stringify({ version: 99, litSanctuaries: ['s_01'] });
    const storage = createMockStorage({ [SAVE_STORAGE_KEY]: futureRaw });
    const loaded = loadSave(storage);
    expect(loaded.version).toBe(1);
    expect(loaded.litSanctuaries).toEqual([]);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(futureRaw);
    expect(storage.getItem(SAVE_BACKUP_KEY)).toBeNull();
  });

  it('migrates legacy version-0 save objects to v1 without data loss', () => {
    const legacyRaw = JSON.stringify({
      version: 0,
      litSanctuaries: ['s_lantern_cove'],
      discoveredBiomes: ['Lantern Cove', 'Lotus Basin'],
    });
    const storage = createMockStorage({ [SAVE_STORAGE_KEY]: legacyRaw });
    const loaded = loadSave(storage);
    expect(loaded.version).toBe(1);
    expect(loaded.litSanctuaries).toEqual(['s_lantern_cove']);
    expect(loaded.discoveredBiomes).toContain('lotus_basin');
    expect(storage.getItem(SAVE_BACKUP_KEY)).toBeNull();
  });

  it('mirrors saves into the backup slot and recovers the latest good snapshot after primary corruption', () => {
    const storage = createMockStorage();
    const first: StillwaterSaveV1 = {
      ...createDefaultSave(),
      boathouseRestored: true,
      litSanctuaries: ['lan:0,0'],
    };
    expect(saveState(first, storage)).toBe(true);
    const firstRaw = storage.getItem(SAVE_STORAGE_KEY);
    expect(readBackupSaveRaw(storage)).toBe(firstRaw);

    const second: StillwaterSaveV1 = {
      ...first,
      discoveredBiomes: ['lantern_cove', 'lotus_basin'],
      stats: { ...first.stats, totalDistanceM: 913.5 },
    };
    expect(saveState(second, storage)).toBe(true);
    const secondRaw = storage.getItem(SAVE_STORAGE_KEY);
    expect(readBackupSaveRaw(storage)).toBe(secondRaw);

    storage.setItem(SAVE_STORAGE_KEY, '{corrupted-mid-write');
    const loaded = loadSave(storage);
    expect(loaded.boathouseRestored).toBe(true);
    expect(loaded.litSanctuaries).toEqual(['lan:0,0']);
    expect(loaded.discoveredBiomes).toEqual(['lantern_cove', 'lotus_basin']);
    expect(loaded.stats.totalDistanceM).toBe(913.5);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(secondRaw);
    expect(readBackupSaveRaw(storage)).toBe(secondRaw);
  });

  it('recovers a valid backup even when storage is read-only', () => {
    const backupRaw = JSON.stringify({
      version: 1,
      litSanctuaries: ['lan:2,0'],
      stats: { totalDistanceM: 240 },
    });
    const readOnlyStorage: Pick<Storage, 'getItem'> = {
      getItem: (key) =>
        key === SAVE_STORAGE_KEY ? '{broken' : key === SAVE_BACKUP_KEY ? backupRaw : null,
    };
    const loaded = loadSave(readOnlyStorage);
    expect(loaded.litSanctuaries).toEqual(['lan:2,0']);
    expect(loaded.stats.totalDistanceM).toBe(240);
  });

  it('auto-restores a valid backup when the primary save is corrupt JSON or invalid shape', () => {
    const backupRaw = JSON.stringify({
      version: 1,
      litSanctuaries: ['lan:0,0', 'lan:1,0'],
      discoveredBiomes: ['Lantern Cove', 'Lotus Basin'],
      equippedCostume: 'rain_cloak',
      unlockedCostumes: ['classic_rower', 'rain_cloak'],
      stats: { totalDistanceM: 612 },
    });
    for (const corruptPrimary of ['{not valid json', '"hello"', '[1,2,3]']) {
      const storage = createMockStorage({
        [SAVE_STORAGE_KEY]: corruptPrimary,
        [SAVE_BACKUP_KEY]: backupRaw,
      });
      const loaded = loadSave(storage);
      expect(loaded.version).toBe(1);
      expect(loaded.litSanctuaries).toEqual(['lan:0,0', 'lan:1,0']);
      expect(loaded.discoveredBiomes).toContain('lotus_basin');
      expect(loaded.equippedCostume).toBe('rain_cloak');
      expect(loaded.stats.totalDistanceM).toBe(612);
      // Primary slot is repaired from the backup; the valid backup is preserved.
      expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(backupRaw);
      expect(readBackupSaveRaw(storage)).toBe(backupRaw);
    }
  });

  it('does not overwrite a future-version save or its backup on load', () => {
    const futureRaw = JSON.stringify({ version: 99, litSanctuaries: ['s_future'] });
    const backupRaw = JSON.stringify({ version: 1, litSanctuaries: ['lan:0,0'] });
    const storage = createMockStorage({
      [SAVE_STORAGE_KEY]: futureRaw,
      [SAVE_BACKUP_KEY]: backupRaw,
    });
    const loaded = loadSave(storage);
    expect(loaded.version).toBe(1);
    expect(loaded.litSanctuaries).toEqual([]);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(futureRaw);
    expect(storage.getItem(SAVE_BACKUP_KEY)).toBe(backupRaw);
  });

  it('routes autosaves to SAVE_SHADOW_KEY when primary is future-version locked', () => {
    const futureRaw = JSON.stringify({ version: 99, litSanctuaries: ['s_future'] });
    const storage = createMockStorage({ [SAVE_STORAGE_KEY]: futureRaw });
    const loaded = loadSave(storage);
    loaded.litSanctuaries.push('lan:0,0');
    expect(saveState(loaded, storage)).toBe(true);

    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(futureRaw);
    expect(storage.getItem(SAVE_BACKUP_KEY)).toBeNull();
    const shadowRaw = storage.getItem(SAVE_SHADOW_KEY);
    expect(shadowRaw).not.toBeNull();
    expect(JSON.parse(shadowRaw as string).version).toBe(1);

    const reloaded = loadSave(storage);
    expect(reloaded.litSanctuaries).toEqual(['lan:0,0']);
  });

  it('locks and preserves a future-version backup when primary is corrupt', () => {
    const futureBackup = JSON.stringify({ version: 99, litSanctuaries: ['s_future_bk'] });
    const storage = createMockStorage({
      [SAVE_STORAGE_KEY]: '{corrupt',
      [SAVE_BACKUP_KEY]: futureBackup,
    });
    const loaded = loadSave(storage);
    loaded.litSanctuaries.push('lan:1,0');
    expect(saveState(loaded, storage)).toBe(true);
    expect(storage.getItem(SAVE_BACKUP_KEY)).toBe(futureBackup);
    expect(storage.getItem(SAVE_SHADOW_KEY)).not.toBeNull();
  });

  it('clears only the shadow slot on resetSave when future-version locked', () => {
    const futureRaw = JSON.stringify({ version: 99, litSanctuaries: ['s_future'] });
    const storage = createMockStorage({ [SAVE_STORAGE_KEY]: futureRaw });
    const loaded = loadSave(storage);
    saveState(loaded, storage);
    expect(storage.getItem(SAVE_SHADOW_KEY)).not.toBeNull();

    resetSave(storage);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(futureRaw);
    expect(storage.getItem(SAVE_SHADOW_KEY)).toBeNull();
  });

  it('never writes SAVE_SHADOW_KEY for unlocked v1 saves', () => {
    const storage = createMockStorage();
    expect(saveState(createDefaultSave(), storage)).toBe(true);
    expect(storage.getItem(SAVE_SHADOW_KEY)).toBeNull();
  });

  it('returns false when setItem throws while future-version locked', () => {
    const futureRaw = JSON.stringify({ version: 99, litSanctuaries: ['s_future'] });
    const throwingStorage: Pick<Storage, 'getItem' | 'setItem'> = {
      getItem: (key) => (key === SAVE_STORAGE_KEY ? futureRaw : null),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const loaded = loadSave(throwingStorage);
    expect(saveState(loaded, throwingStorage)).toBe(false);
  });

  it('falls back to defaults and preserves corrupt primary when no valid backup exists', () => {
    const storage = createMockStorage({
      [SAVE_STORAGE_KEY]: '{still broken',
      [SAVE_BACKUP_KEY]: '{also broken',
    });
    const loaded = loadSave(storage);
    expect(loaded.litSanctuaries).toEqual([]);
    expect(storage.getItem(SAVE_BACKUP_KEY)).toBe('{still broken');
  });

  it('clears the backup slot on resetSave so an explicit reset cannot be resurrected', () => {
    const storage = createMockStorage({
      [SAVE_STORAGE_KEY]: JSON.stringify({ version: 1, boathouseRestored: true }),
      [SAVE_BACKUP_KEY]: JSON.stringify({ version: 1, boathouseRestored: true }),
    });
    resetSave(storage);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(SAVE_BACKUP_KEY)).toBeNull();
  });

  it('parseSaveJson rejects malformed, non-object, and future-version payloads', () => {
    expect(parseSaveJson('').ok).toBe(false);
    expect(parseSaveJson('{broken').ok).toBe(false);
    expect(parseSaveJson('[]').ok).toBe(false);
    expect(parseSaveJson('42').ok).toBe(false);
    expect(parseSaveJson(JSON.stringify({ version: 99 })).ok).toBe(false);
  });

  it('parseSaveJson returns a sanitized save for valid payloads', () => {
    const parsed = parseSaveJson(
      JSON.stringify({ version: 1, litSanctuaries: ['lan:0,0'], boathouseRestored: true }),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.save.litSanctuaries).toEqual(['lan:0,0']);
      expect(parsed.save.boathouseRestored).toBe(true);
    }
  });
});
