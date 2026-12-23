import type { BiomeId } from '@/content/biomes';
import type { TimeOfDay, WeatherMode } from '@/content/palettes';
import type { DiurnalPace } from '@/content/scenarios';
import type { CraftType, StillwaterSaveV1, UnlockedTools } from '@/platform/persistence';

/** Structural mirror of the audio engine's channel/timbre IDs so `src/ui/` stays isolated. */
export type HudVolumeChannel = 'master' | 'water' | 'nature' | 'music';
export type HudChimeTimbre = 'default_bell' | 'bamboo_chime' | 'singing_bowl' | 'warm_kalimba';

export interface HudCallbacks {
  onToggleAutoDrift: () => boolean;
  onToggleAudio: () => Promise<boolean>;
  onChangeTime: (time: TimeOfDay) => void;
  onToggleDayCycle: (enabled: boolean) => void;
  onChangeDiurnalPace?: (pace: DiurnalPace) => void;
  onChangeWeather: (weather: WeatherMode) => void;
  onEquipChime?: (chimeId: HudChimeTimbre) => void;
  onSelectActiveBottle?: (bottleId: string | null) => void;
  onChangeVolume: (channel: HudVolumeChannel, value: number) => void;
  onRingChime: () => void;
  onReleaseWishLantern: () => void;
  onResetJourney?: () => void;
  onPreviewCosmetics?: (costumeId: string | null, skinId: string | null) => void;
  onClearPreviewCosmetics?: () => void;
  onEquipCostume?: (costumeId: string) => void;
  onEquipBoatSkin?: (skinId: string) => void;
  onPreviewCraft?: (craft: CraftType | null) => void;
  onSelectCraft?: (craft: CraftType) => void;
  onOpenBottleLetter?: () => void;
  onCloseBottleLetter?: () => void;
  onJournalReceipt?: () => void;
  onInteractWorldInstrument?: () => void;
}

export interface PondJournalStats {
  frogsLeaped: number;
  fishBreached: number;
  dragonfliesPerched: number;
  wishLanterns: number;
}

export interface MooringPierStatus {
  kind: 'boathouse' | 'outpost';
  biomeId: BiomeId;
}

export interface WorldInstrumentStatus {
  kind: 'sundial' | 'weather_vane';
  biomeId: BiomeId;
}

export type UnlockRitualStyle = 'water-reflection';

export interface UnlockRitualPayload {
  id: string;
  dedupeKey?: string;
  style: UnlockRitualStyle;
  title: string;
  subtitle?: string;
  stampAssetPath?: string | null;
  worldAnchor?: { x: number; z: number };
  journalTab?: 'sightings' | 'stamps' | 'wardrobe';
}

/** Mutable HUD state shared by the thin coordinator and extracted UI controllers. */
export interface HudState {
  hintDismissed: boolean;
  journalDirty: boolean;
  journalRenderedOnce: boolean;
  latestSave: StillwaterSaveV1 | null;
  currentTools: UnlockedTools;
  mooredPier: MooringPierStatus | null;
  nearbyWorldInstrument: WorldInstrumentStatus | null;
  selectedBottleIdx: number;
  chartParchmentMode: boolean;
  audioOn: boolean;
  isTouchDevice: boolean;
}

export function createHudState(): HudState {
  return {
    hintDismissed: false,
    journalDirty: false,
    journalRenderedOnce: false,
    latestSave: null,
    currentTools: {
      waterBell: false,
      wishLanterns: false,
      journalCompass: false,
      compass: false,
      fixedSundials: false,
      fixedWeatherVanes: false,
      portableClock: false,
      portableWeatherGlass: false,
    },
    mooredPier: null,
    nearbyWorldInstrument: null,
    selectedBottleIdx: 0,
    chartParchmentMode: false,
    audioOn: true,
    isTouchDevice: false,
  };
}
