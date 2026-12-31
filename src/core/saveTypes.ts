export type CraftType = 'skiff' | 'quiet_launch';

export interface UnlockedTools {
  autoDrift: boolean;
  waterBell: boolean;
  wishLanterns: boolean;
  /** True once the Field Journal has at least one unlocked section. */
  journalCompass: boolean;
  /** True once the nautical Compass unlocks (paired with the first Drift Bottle). */
  compass: boolean;
  fixedSundials: boolean;
  fixedWeatherVanes: boolean;
  portableClock: boolean;
  portableWeatherGlass: boolean;
}

export type JournalTabId = 'notes' | 'postcards' | 'arts' | 'chart';

export interface UnlockedJournalTabs {
  notes: boolean;
  postcards: boolean;
  arts: boolean;
  chart: boolean;
}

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
  discoveredBiomes: (
    | 'whispering_reeds'
    | 'lantern_cove'
    | 'mossy_shallows'
    | 'willow_drift'
    | 'lotus_basin'
    | 'silver_bend'
    | 'quiet_marsh'
    | 'dragonfly_reach'
    | 'moonlit_inlet'
    | 'cattail_hollow'
  )[];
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
  tools: UnlockedTools;
  unlockedJournalTabs: UnlockedJournalTabs;
  /** Set true once the player turns the Hour at their first Outpost Pier Sundial. */
  onboardingReleased: boolean;
  carriedWishLanterns: number;
  awakenedWaters: (
    | 'whispering_reeds'
    | 'lantern_cove'
    | 'mossy_shallows'
    | 'willow_drift'
    | 'lotus_basin'
    | 'silver_bend'
    | 'quiet_marsh'
    | 'dragonfly_reach'
    | 'moonlit_inlet'
    | 'cattail_hollow'
  )[];
  bloomedLotusAltars: string[];
  currentTime: 'midnight' | 'dawn' | 'jade' | 'dusk';
  currentWeather: 'still' | 'breeze' | 'mist' | 'rain';
  stats: StillwaterStats;
}
