import type { BiomeId } from '@/content/biomes';
import type { TimeOfDay, WeatherMode } from '@/content/palettes';
import { addUnique } from '@/core/math';
import type {
  CraftType,
  JournalTabId,
  StillwaterSaveV1,
  StillwaterStats,
  UnlockedJournalTabs,
  UnlockedTools,
} from '@/core/saveTypes';
import { z } from 'zod';

export type { CraftType, JournalTabId, StillwaterSaveV1, UnlockedJournalTabs, UnlockedTools };
export { addUnique };

export const SAVE_STORAGE_KEY = 'stillwater_save_v1';
export const SAVE_BACKUP_KEY = 'stillwater_save_backup';
export const SAVE_SHADOW_KEY = 'stillwater_save_shadow';

/** Storages whose primary or backup slot holds a save from a newer build; never write those slots. */
const futureLockedStorages = new WeakSet<object>();

const SaveEnvelopeSchema = z
  .object({
    version: z.number().int().optional(),
  })
  .passthrough();

function backupRawSave(storage: Partial<Storage>, raw: string): void {
  if (typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(SAVE_BACKUP_KEY, raw);
  } catch {
    // Ignore storage quota/access errors during backup preservation.
  }
}

/** Repairs the primary save slot from a recovered backup when storage is writable. */
function restorePrimaryRaw(storage: Partial<Storage>, raw: string): void {
  if (typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(SAVE_STORAGE_KEY, raw);
  } catch {
    // Ignore storage quota/access errors; the in-memory recovered save is still valid.
  }
}

/** Reads and validates the shadow save slot used when a newer build owns primary/backup. */
function readShadowRecord(storage: Pick<Storage, 'getItem'>): Record<string, unknown> | null {
  let raw: string | null = null;
  try {
    raw = storage.getItem(SAVE_SHADOW_KEY);
  } catch {
    return null;
  }
  const shadow = raw ? parseSaveRaw(raw) : null;
  return shadow?.ok ? shadow.record : null;
}

export function readBackupSaveRaw(storage?: Pick<Storage, 'getItem'>): string | null {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return null;
  try {
    return targetStorage.getItem(SAVE_BACKUP_KEY);
  } catch {
    return null;
  }
}

type SaveRecordParse =
  | { ok: true; record: Record<string, unknown> }
  | { ok: false; reason: 'parse' | 'shape' | 'future' };

/** Parses, validates, and migrates one raw save payload without touching storage. */
function parseSaveRaw(raw: string): SaveRecordParse {
  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'parse' };
  }
  const envelope = SaveEnvelopeSchema.safeParse(parsedUnknown);
  if (!envelope.success) {
    return { ok: false, reason: 'shape' };
  }
  const migrated = migrateSaveRecord(envelope.data as Record<string, unknown>);
  if (!migrated) {
    return { ok: false, reason: 'future' };
  }
  return { ok: true, record: migrated };
}

/**
 * Migrates parsed save objects to the v1 schema shape.
 * Returns null for unrecognized future versions so callers preserve a backup instead of wiping silently.
 */
function migrateSaveRecord(raw: Record<string, unknown>): Record<string, unknown> | null {
  const version = typeof raw.version === 'number' ? raw.version : 0;
  if (version === 1) return raw;
  if (version === 0) {
    return { ...raw, version: 1 };
  }
  return null;
}

const LEGACY_BIOME_NAME_TO_ID: Readonly<Record<string, BiomeId>> = {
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
const VALID_TIMES: ReadonlySet<string> = new Set<TimeOfDay>(['midnight', 'dawn', 'jade', 'dusk']);
const VALID_WEATHERS: ReadonlySet<string> = new Set<WeatherMode>([
  'still',
  'breeze',
  'mist',
  'rain',
]);
const ARC_1_BOTTLES: readonly string[] = [
  'bottle_01_flute',
  'bottle_06_downstream',
  'bottle_09_echo',
];
const ARC_2_BOTTLES: readonly string[] = [
  'bottle_03_stones',
  'bottle_10_nest',
  'bottle_04_curtain',
];

const DEFAULT_BIOME: BiomeId = 'lantern_cove';
const DEFAULT_CHUNK = '0,0';
const DEFAULT_COSTUME = 'classic_rower';
const DEFAULT_BOAT_SKIN = 'terracotta_skiff';
const DEFAULT_CHIME = 'default_bell';
const DEFAULT_TIME: TimeOfDay = 'dusk';
const DEFAULT_WEATHER: WeatherMode = 'still';

const TOOL_KEYS: readonly (keyof UnlockedTools)[] = [
  'autoDrift',
  'waterBell',
  'wishLanterns',
  'journalCompass',
  'compass',
  'fixedSundials',
  'fixedWeatherVanes',
  'portableClock',
  'portableWeatherGlass',
];

const JOURNAL_TAB_KEYS: readonly JournalTabId[] = ['notes', 'postcards', 'arts', 'chart'];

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

function createDefaultTools(): UnlockedTools {
  return {
    autoDrift: false,
    waterBell: false,
    wishLanterns: false,
    journalCompass: false,
    compass: false,
    fixedSundials: false,
    fixedWeatherVanes: false,
    portableClock: false,
    portableWeatherGlass: false,
  };
}

function createDefaultJournalTabs(): UnlockedJournalTabs {
  return { notes: false, postcards: false, arts: false, chart: false };
}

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
    litSanctuaries: [],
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
    tools: createDefaultTools(),
    unlockedJournalTabs: createDefaultJournalTabs(),
    onboardingReleased: false,
    carriedWishLanterns: 0,
    awakenedWaters: [],
    bloomedLotusAltars: [],
    currentTime: DEFAULT_TIME,
    currentWeather: DEFAULT_WEATHER,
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

function resolveBiomeList(raw: unknown, fallback: readonly BiomeId[]): BiomeId[] {
  const base = Array.isArray(raw) ? raw : fallback;
  const result: BiomeId[] = [];
  for (const item of base) {
    if (typeof item !== 'string') continue;
    const normalized = LEGACY_BIOME_NAME_TO_ID[item] ?? item;
    if (KNOWN_BIOME_IDS.has(normalized) && !result.includes(normalized as BiomeId)) {
      result.push(normalized as BiomeId);
    }
  }
  return result;
}

function resolveDiscoveredBiomes(raw: unknown, fallback: readonly BiomeId[]): BiomeId[] {
  const result = resolveBiomeList(raw, fallback);
  return result.length > 0 ? result : [...fallback];
}

function resolveTimeOfDay(raw: unknown): TimeOfDay {
  return typeof raw === 'string' && VALID_TIMES.has(raw) ? (raw as TimeOfDay) : DEFAULT_TIME;
}

function resolveWeatherMode(raw: unknown): WeatherMode {
  if (raw === 'calm' || raw === 'fireflies') return 'still';
  return typeof raw === 'string' && VALID_WEATHERS.has(raw)
    ? (raw as WeatherMode)
    : DEFAULT_WEATHER;
}

function resolveCarriedWishLanterns(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(3, Math.floor(raw)));
}

function resolveCompletedRituals(raw: unknown, fallback: readonly string[]): string[] {
  const list = resolveStringArray(raw, fallback);
  const migrated = list.map((id) => (id === 'lantern_escort' ? 'current_dance' : id));
  return dedupeStrings(migrated);
}

function resolveJournalSightings(raw: unknown, fallback: readonly string[]): string[] {
  return resolveStringArray(raw, fallback).filter((id) => id !== 'firefly_drift');
}

function resolveTools(
  raw: unknown,
  inferredContext: {
    litSanctuaries: readonly string[];
    discoveredBiomes: readonly BiomeId[];
    discoveredChunks: readonly string[];
    bottlesFound: readonly string[];
    bottlesCompleted: readonly string[];
    awakenedWaters: readonly BiomeId[];
    stats: StillwaterStats;
    onboardingReleased: boolean;
  },
): UnlockedTools {
  const inferredJournalCompass =
    inferredContext.discoveredBiomes.length > 1 || inferredContext.bottlesFound.length > 0;
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const record = raw as Record<string, unknown>;
    const tools = createDefaultTools();
    for (const key of TOOL_KEYS) {
      tools[key] = record[key] === true;
    }
    // Legacy v1 saves predate the decoupled Compass: infer it from Journal/Drift-Bottle progress.
    if (typeof record.compass !== 'boolean') {
      tools.compass = tools.journalCompass || inferredContext.bottlesFound.length > 0;
    }
    // Legacy v1 saves predate locked Auto-Drift: preserve it for any player with prior progress.
    if (typeof record.autoDrift !== 'boolean') {
      tools.autoDrift =
        inferredContext.litSanctuaries.length > 0 ||
        tools.waterBell ||
        inferredContext.onboardingReleased ||
        inferredContext.discoveredBiomes.length > 1;
    }
    return tools;
  }

  return {
    autoDrift:
      inferredContext.litSanctuaries.length > 0 ||
      inferredContext.onboardingReleased ||
      inferredContext.discoveredBiomes.length > 1,
    waterBell: inferredContext.litSanctuaries.length > 0,
    wishLanterns:
      inferredContext.stats.wishLanternsReleased > 0 || inferredContext.litSanctuaries.length > 0,
    journalCompass: inferredJournalCompass,
    compass: inferredJournalCompass || inferredContext.bottlesFound.length > 0,
    fixedSundials: inferredContext.discoveredChunks.length >= 6,
    fixedWeatherVanes: inferredContext.awakenedWaters.length >= 2,
    portableClock: ARC_1_BOTTLES.every((id) => inferredContext.bottlesCompleted.includes(id)),
    portableWeatherGlass: ARC_2_BOTTLES.every((id) =>
      inferredContext.bottlesCompleted.includes(id),
    ),
  };
}

function resolveJournalTabs(
  raw: unknown,
  context: {
    tools: UnlockedTools;
    discoveredBiomes: readonly BiomeId[];
    bottlesFound: readonly string[];
    bottlesCompleted: readonly string[];
    journalSightings: readonly string[];
    completedRituals: readonly string[];
  },
): UnlockedJournalTabs {
  const tabs = createDefaultJournalTabs();
  const record =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  for (const key of JOURNAL_TAB_KEYS) {
    if (record && typeof record[key] === 'boolean') {
      tabs[key] = record[key] === true;
    }
  }
  const hasExplicitTabs =
    record !== null && JOURNAL_TAB_KEYS.some((key) => typeof record[key] === 'boolean');
  if (!hasExplicitTabs) {
    // Legacy v1 saves: infer applicable tabs so veteran players never lose access.
    const legacyOpen = context.tools.journalCompass;
    tabs.chart = legacyOpen || context.discoveredBiomes.length > 1;
    tabs.postcards = context.bottlesFound.length > 0 || context.bottlesCompleted.length > 0;
    tabs.notes = legacyOpen || context.journalSightings.length > 0;
    tabs.arts = context.completedRituals.length > 0;
  }
  return tabs;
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

  let parsed: Record<string, unknown>;
  const primary = parseSaveRaw(raw);
  if (primary.ok) {
    parsed = primary.record;
  } else if (primary.reason === 'future') {
    // Newer build owns the primary and backup slots: never write to either.
    futureLockedStorages.add(targetStorage);
    const shadow = readShadowRecord(targetStorage);
    if (!shadow) return defaults;
    parsed = shadow;
  } else {
    const backupRaw = readBackupSaveRaw(targetStorage);
    const backup = backupRaw ? parseSaveRaw(backupRaw) : null;
    if (backupRaw && backup?.ok) {
      restorePrimaryRaw(targetStorage, backupRaw);
      parsed = backup.record;
    } else if (backup && !backup.ok && backup.reason === 'future') {
      // Corrupt primary but the backup is from a newer build: keep it intact.
      futureLockedStorages.add(targetStorage);
      const shadow = readShadowRecord(targetStorage);
      if (!shadow) return defaults;
      parsed = shadow;
    } else {
      backupRawSave(targetStorage, raw);
      return defaults;
    }
  }

  const litSanctuaries = resolveStringArray(parsed.litSanctuaries, defaults.litSanctuaries);
  const discoveredBiomes = resolveDiscoveredBiomes(
    parsed.discoveredBiomes,
    defaults.discoveredBiomes,
  );
  const discoveredChunks = resolveStringArray(parsed.discoveredChunks, defaults.discoveredChunks);
  const bottlesFound = resolveStringArray(parsed.bottlesFound, defaults.bottlesFound);
  const bottlesCompleted = resolveStringArray(parsed.bottlesCompleted, defaults.bottlesCompleted);
  const awakenedWaters = resolveBiomeList(parsed.awakenedWaters, defaults.awakenedWaters);
  const stats = resolveStats(parsed.stats);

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

  const rawOnboardingReleased =
    typeof parsed.onboardingReleased === 'boolean' ? parsed.onboardingReleased : false;
  const tools = resolveTools(parsed.tools, {
    litSanctuaries,
    discoveredBiomes,
    discoveredChunks,
    bottlesFound,
    bottlesCompleted,
    awakenedWaters,
    stats,
    onboardingReleased: rawOnboardingReleased,
  });
  const journalSightings = resolveJournalSightings(
    parsed.journalSightings,
    defaults.journalSightings,
  );
  const completedRituals = resolveCompletedRituals(
    parsed.completedRituals,
    defaults.completedRituals,
  );
  const onboardingReleased =
    typeof parsed.onboardingReleased === 'boolean'
      ? parsed.onboardingReleased
      : Boolean(tools.fixedSundials) || bottlesCompleted.length > 0;
  const hasExplicitAutoDrift =
    typeof parsed.tools === 'object' &&
    parsed.tools !== null &&
    !Array.isArray(parsed.tools) &&
    typeof (parsed.tools as Record<string, unknown>).autoDrift === 'boolean';
  if (onboardingReleased && !hasExplicitAutoDrift) {
    tools.autoDrift = true;
  }

  return {
    version: 1,
    timestamp:
      typeof parsed.timestamp === 'number' && Number.isFinite(parsed.timestamp)
        ? parsed.timestamp
        : defaults.timestamp,
    litSanctuaries,
    discoveredBiomes,
    discoveredChunks,
    completedRituals,
    bottlesFound,
    bottlesCompleted,
    activeBottleId: typeof parsed.activeBottleId === 'string' ? parsed.activeBottleId : null,
    journalStamps: resolveStringArray(parsed.journalStamps, defaults.journalStamps),
    journalSightings,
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
    tools,
    unlockedJournalTabs: resolveJournalTabs(parsed.unlockedJournalTabs, {
      tools,
      discoveredBiomes,
      bottlesFound,
      bottlesCompleted,
      journalSightings,
      completedRituals,
    }),
    onboardingReleased,
    carriedWishLanterns: resolveCarriedWishLanterns(parsed.carriedWishLanterns),
    awakenedWaters,
    bloomedLotusAltars: resolveStringArray(parsed.bloomedLotusAltars, defaults.bloomedLotusAltars),
    currentTime: resolveTimeOfDay(parsed.currentTime),
    currentWeather: resolveWeatherMode(parsed.currentWeather),
    stats,
  };
}

type SaveJsonParseResult = { ok: true; save: StillwaterSaveV1 } | { ok: false; error: string };

/**
 * Strictly parses and sanitizes imported save JSON without touching real storage.
 * Rejects malformed JSON, non-object payloads, and unsupported future save versions.
 */
export function parseSaveJson(raw: string): SaveJsonParseResult {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, error: 'Save JSON is empty' };
  }
  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON' };
  }
  if (typeof parsedUnknown !== 'object' || parsedUnknown === null || Array.isArray(parsedUnknown)) {
    return { ok: false, error: 'Save JSON must be an object' };
  }
  const parsed = parseSaveRaw(raw);
  if (!parsed.ok) {
    return {
      ok: false,
      error: parsed.reason === 'future' ? 'Unsupported save version' : 'Invalid save payload',
    };
  }
  const save = loadSave({ getItem: (key) => (key === SAVE_STORAGE_KEY ? raw : null) });
  return { ok: true, save };
}

/**
 * Updates the save timestamp and persists JSON safely to storage.
 */
export function saveState(save: StillwaterSaveV1, storage?: Pick<Storage, 'setItem'>): boolean {
  save.timestamp = Date.now();
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return false;

  try {
    const raw = JSON.stringify(save);
    if (futureLockedStorages.has(targetStorage)) {
      targetStorage.setItem(SAVE_SHADOW_KEY, raw);
    } else {
      targetStorage.setItem(SAVE_STORAGE_KEY, raw);
      // Mirror the last good snapshot so a later corrupt primary can be recovered on load.
      backupRawSave(targetStorage, raw);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears any persisted save entry and returns a fresh Run-1 default save.
 * When a storage is future-version locked, clears only the shadow slot so a newer build's save is never deleted.
 */
export function resetSave(storage?: Pick<Storage, 'removeItem'>): StillwaterSaveV1 {
  const targetStorage = resolveStorage(storage);
  if (targetStorage) {
    const keys = futureLockedStorages.has(targetStorage)
      ? [SAVE_SHADOW_KEY]
      : [SAVE_STORAGE_KEY, SAVE_BACKUP_KEY, SAVE_SHADOW_KEY];
    for (const key of keys) {
      try {
        targetStorage.removeItem(key);
      } catch {
        // Ignore storage access errors during reset so callers still receive clean state.
      }
    }
  }
  return createDefaultSave();
}
