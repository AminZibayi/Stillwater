import type { BiomeId } from '@/content/biomes';
import type { TimeOfDay, WeatherMode } from '@/content/palettes';
import type { DiurnalPace } from '@/content/scenarios';
import type {
  CraftType,
  JournalTabId,
  StillwaterSaveV1,
  UnlockedTools,
} from '@/platform/persistence';

/** Structural mirror of the audio engine's channel/timbre IDs so `src/ui/` stays isolated. */
export type HudVolumeChannel = 'master' | 'water' | 'nature' | 'music';
export type HudChimeTimbre = 'default_bell' | 'bamboo_chime' | 'singing_bowl' | 'warm_kalimba';

/** Which Journal section a fold-in reveal ceremony presents. */
export type JournalRevealKind = 'chart' | 'notes' | 'arts';

/** Payload handed to `JournalRevealController.open` — title plus a section preview renderer. */
export interface JournalRevealPayload {
  kind: JournalRevealKind;
  title: string;
  /** Rendered inside the sheet before folding into #journalBtn. */
  renderPreview: (container: HTMLElement) => void;
}

/** Origin hint for time changes so only Outpost Pier Sundial turns release onboarding. */
export interface TimeChangeOrigin {
  /** True when the turn happened through a world instrument dial (Stone Sundial). */
  fromWorldInstrument?: boolean;
}

/** Brief unboxed keycap/icon callout shown beside a HUD button on unlock. */
export interface ToolCalloutSpec {
  toolKey: keyof UnlockedTools;
  buttonEl: HTMLElement;
  desktopKeycap: string;
  touchGlyph: 'tap' | 'ring' | 'lantern' | 'book';
}

export interface HudCallbacks {
  onToggleAutoDrift: () => boolean;
  onToggleAudio: () => Promise<boolean>;
  onChangeTime: (time: TimeOfDay, origin?: TimeChangeOrigin) => void;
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
  onPaperMotionCue?: (mode: 'crumple' | 'origami', direction: 'close' | 'open') => void;
  onJournalReceipt?: () => void;
  onInteractWorldInstrument?: () => void;
  /** Launches the screen-space golden mote arc from `from` to `to`; invokes `onArrived` on bloom. */
  onCompassClueStarBirth?: (
    from: { x: number; y: number },
    to: { x: number; y: number },
    onArrived: () => void,
  ) => void;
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
  tutorialRowed: boolean;
  reedPostStage: number;
  journalDirty: boolean;
  journalRenderedOnce: boolean;
  latestSave: StillwaterSaveV1 | null;
  currentTools: UnlockedTools;
  /** Tools unlocked this session whose first real invocation has not happened yet. */
  untriedTools: Set<keyof UnlockedTools>;
  /** Journal section unlocked most recently; used to auto-activate a sane tab. */
  recentJournalTab: JournalTabId | null;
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
    tutorialRowed: false,
    reedPostStage: 0,
    journalDirty: false,
    journalRenderedOnce: false,
    latestSave: null,
    recentJournalTab: null,
    currentTools: {
      autoDrift: false,
      waterBell: false,
      wishLanterns: false,
      journalCompass: false,
      compass: false,
      fixedSundials: false,
      fixedWeatherVanes: false,
      portableClock: false,
      portableWeatherGlass: false,
    },
    untriedTools: new Set<keyof UnlockedTools>(),
    mooredPier: null,
    nearbyWorldInstrument: null,
    selectedBottleIdx: 0,
    chartParchmentMode: false,
    audioOn: true,
    isTouchDevice: false,
  };
}
