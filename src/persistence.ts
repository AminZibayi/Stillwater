import type { BiomeId } from './biomes';

export const SAVE_STORAGE_KEY = 'stillwater_save_v1';

export const LEGACY_BIOME_NAME_TO_ID: Readonly<Record<string, BiomeId>> = {
  'Whispering Reeds': 'whispering_reeds',
  'Lantern Cove': 'lantern_cove',
  'Mossy Shallows': 'mossy_shallows',
  'Willow Drift': 'willow_drift',
  'Lotus Basin': 'lotus_basin',
  'Silver Bend': 'silver_bend',
  'Quiet Marsh': 'quiet_marsh',
  'Dragonfly Reach': 'dragonfly_reach',
  'Moonlit Inlet': 'moonlit_inlet',
  'Cattail Hollow': 'cattail_hollow',
};

const KNOWN_BIOME_IDS: ReadonlySet<string> = new Set(Object.values(LEGACY_BIOME_NAME_TO_ID));

export type CraftType = 'skiff' | 'quiet_launch';

export interface StillwaterStats {
  totalDistanceM: number;
  totalStillnessSec: number;
  wishLanternsReleased: number;
  frogsLeaped: number;
  fishBreached: number;
  dragonfliesPerched: number;
  rainRowingSec: number;
  rainFishBreached: number;
  silverBendDistanceM: number;
}

export interface StillwaterSaveV1 {
  version: 1;
  timestamp: number;
  litSanctuaries: string[];
  discoveredBiomes: BiomeId[];
  discoveredChunks: string[];
  completedRituals: string[];
  bottlesFound: string[];
  bottlesCompleted: string[];
  activeBottleId: string | null;
  journalStamps: string[];
  journalSightings: string[];
  unlockedCostumes: string[];
  equippedCostume: string;
  unlockedBoatSkins: string[];
  equippedBoatSkin: string;
  boathouseRestored: boolean;
  quietLaunchUnlocked: boolean;
  activeCraft: CraftType;
  unlockedChimes: string[];
  equippedChime: string;
  stats: StillwaterStats;
}

const DEFAULT_SANCTUARY = 'lan:0,0';
const DEFAULT_BIOME: BiomeId = 'lantern_cove';
const DEFAULT_CHUNK = '0,0';
const DEFAULT_COSTUME = 'classic_rower';
const DEFAULT_BOAT_SKIN = 'terracotta_skiff';
const DEFAULT_CHIME = 'default_bell';

const STAT_KEYS: readonly (keyof StillwaterStats)[] = [
  'totalDistanceM',
  'totalStillnessSec',
  'wishLanternsReleased',
  'frogsLeaped',
  'fishBreached',
  'dragonfliesPerched',
  'rainRowingSec',
  'rainFishBreached',
  'silverBendDistanceM',
];

function createDefaultStats(): StillwaterStats {
  return {
    totalDistanceM: 0,
    totalStillnessSec: 0,
    wishLanternsReleased: 0,
    frogsLeaped: 0,
    fishBreached: 0,
    dragonfliesPerched: 0,
    rainRowingSec: 0,
    rainFishBreached: 0,
    silverBendDistanceM: 0,
  };
}

/**
 * Creates a fresh Run-1 save state with baseline unlocks and zeroed metrics.
 */
export function createDefaultSave(): StillwaterSaveV1 {
  return {
    version: 1,
    timestamp: Date.now(),
    litSanctuaries: [DEFAULT_SANCTUARY],
    discoveredBiomes: [DEFAULT_BIOME],
    discoveredChunks: [DEFAULT_CHUNK],
    completedRituals: [],
    bottlesFound: [],
    bottlesCompleted: [],
    activeBottleId: null,
    journalStamps: [],
    journalSightings: [],
    unlockedCostumes: [DEFAULT_COSTUME],
    equippedCostume: DEFAULT_COSTUME,
    unlockedBoatSkins: [DEFAULT_BOAT_SKIN],
    equippedBoatSkin: DEFAULT_BOAT_SKIN,
    boathouseRestored: false,
    quietLaunchUnlocked: false,
    activeCraft: 'skiff',
    unlockedChimes: [DEFAULT_CHIME],
    equippedChime: DEFAULT_CHIME,
    stats: createDefaultStats(),
  };
}

function getBrowserStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveStorage<K extends keyof Storage>(
  storage?: Pick<Storage, K>,
): Pick<Storage, K> | null {
  if (storage) return storage;
  return getBrowserStorage();
}

function dedupeStrings(values: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of values) {
    if (typeof item === 'string' && !seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

function resolveStringArray(
  raw: unknown,
  fallback: readonly string[],
  required: readonly string[] = [],
): string[] {
  const base = Array.isArray(raw) ? raw : fallback;
  return dedupeStrings([...required, ...base]);
}

function resolveDiscoveredBiomes(raw: unknown, fallback: readonly BiomeId[]): BiomeId[] {
  const base = Array.isArray(raw) ? raw : fallback;
  const result: BiomeId[] = [];
  for (const item of base) {
    if (typeof item !== 'string') continue;
    const normalized = LEGACY_BIOME_NAME_TO_ID[item] ?? item;
    if (KNOWN_BIOME_IDS.has(normalized) && !result.includes(normalized as BiomeId)) {
      result.push(normalized as BiomeId);
    }
  }
  return result.length > 0 ? result : [...fallback];
}

function resolveEquipped(raw: unknown, unlocked: readonly string[], fallback: string): string {
  return typeof raw === 'string' && unlocked.includes(raw) ? raw : fallback;
}

function resolveStats(raw: unknown): StillwaterStats {
  const stats = createDefaultStats();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return stats;
  }
  const record = raw as Record<string, unknown>;
  for (const key of STAT_KEYS) {
    const val = record[key];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      stats[key] = val;
    }
  }
  return stats;
}

/**
 * Loads and validates the saved state from storage, falling back safely to Run-1 defaults.
 */
export function loadSave(storage?: Pick<Storage, 'getItem'>): StillwaterSaveV1 {
  const defaults = createDefaultSave();
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return defaults;

  let raw: string | null = null;
  try {
    raw = targetStorage.getItem(SAVE_STORAGE_KEY);
  } catch {
    return defaults;
  }
  if (!raw) return defaults;

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(raw);
  } catch {
    return defaults;
  }

  if (typeof parsedUnknown !== 'object' || parsedUnknown === null || Array.isArray(parsedUnknown)) {
    return defaults;
  }
  const parsed = parsedUnknown as Record<string, unknown>;
  if (parsed.version !== 1) {
    return defaults;
  }

  const unlockedCostumes = resolveStringArray(parsed.unlockedCostumes, defaults.unlockedCostumes, [
    DEFAULT_COSTUME,
  ]);
  const unlockedBoatSkins = resolveStringArray(
    parsed.unlockedBoatSkins,
    defaults.unlockedBoatSkins,
    [DEFAULT_BOAT_SKIN],
  );
  const unlockedChimes = resolveStringArray(parsed.unlockedChimes, defaults.unlockedChimes, [
    DEFAULT_CHIME,
  ]);

  const quietLaunchUnlocked =
    typeof parsed.quietLaunchUnlocked === 'boolean'
      ? parsed.quietLaunchUnlocked
      : defaults.quietLaunchUnlocked;

  const activeCraft: CraftType =
    quietLaunchUnlocked && parsed.activeCraft === 'quiet_launch' ? 'quiet_launch' : 'skiff';

  return {
    version: 1,
    timestamp:
      typeof parsed.timestamp === 'number' && Number.isFinite(parsed.timestamp)
        ? parsed.timestamp
        : defaults.timestamp,
    litSanctuaries: resolveStringArray(parsed.litSanctuaries, defaults.litSanctuaries),
    discoveredBiomes: resolveDiscoveredBiomes(parsed.discoveredBiomes, defaults.discoveredBiomes),
    discoveredChunks: resolveStringArray(parsed.discoveredChunks, defaults.discoveredChunks),
    completedRituals: resolveStringArray(parsed.completedRituals, defaults.completedRituals),
    bottlesFound: resolveStringArray(parsed.bottlesFound, defaults.bottlesFound),
    bottlesCompleted: resolveStringArray(parsed.bottlesCompleted, defaults.bottlesCompleted),
    activeBottleId: typeof parsed.activeBottleId === 'string' ? parsed.activeBottleId : null,
    journalStamps: resolveStringArray(parsed.journalStamps, defaults.journalStamps),
    journalSightings: resolveStringArray(parsed.journalSightings, defaults.journalSightings),
    unlockedCostumes,
    equippedCostume: resolveEquipped(
      parsed.equippedCostume,
      unlockedCostumes,
      defaults.equippedCostume,
    ),
    unlockedBoatSkins,
    equippedBoatSkin: resolveEquipped(
      parsed.equippedBoatSkin,
      unlockedBoatSkins,
      defaults.equippedBoatSkin,
    ),
    boathouseRestored:
      typeof parsed.boathouseRestored === 'boolean'
        ? parsed.boathouseRestored
        : defaults.boathouseRestored,
    quietLaunchUnlocked,
    activeCraft,
    unlockedChimes,
    equippedChime: resolveEquipped(parsed.equippedChime, unlockedChimes, defaults.equippedChime),
    stats: resolveStats(parsed.stats),
  };
}

/**
 * Updates the save timestamp and persists JSON safely to storage.
 */
export function saveState(save: StillwaterSaveV1, storage?: Pick<Storage, 'setItem'>): boolean {
  save.timestamp = Date.now();
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return false;

  try {
    targetStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears any persisted save entry and returns a fresh Run-1 default save.
 */
export function resetSave(storage?: Pick<Storage, 'removeItem'>): StillwaterSaveV1 {
  const targetStorage = resolveStorage(storage);
  if (targetStorage) {
    try {
      targetStorage.removeItem(SAVE_STORAGE_KEY);
    } catch {
      // Ignore storage access errors during reset so callers still receive clean state.
    }
  }
  return createDefaultSave();
}

/**
 * Appends `value` to `arr` only if not already present; returns true when added.
 */
export function addUnique(arr: string[], value: string): boolean {
  if (arr.includes(value)) return false;
  arr.push(value);
  return true;
}
