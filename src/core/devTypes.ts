import type { CraftType } from '@/core/saveTypes';

export type DevTimeOfDay = 'midnight' | 'dawn' | 'jade' | 'dusk';
export type DevWeatherMode = 'still' | 'breeze' | 'mist' | 'rain';
export type DevDiurnalPace = 'swift' | 'standard' | 'deep';
export type DevTeleportCategory =
  | 'biome'
  | 'pier'
  | 'shrine'
  | 'weather_vane'
  | 'bottle'
  | 'custom';
export type DevTabId = 'world' | 'teleport' | 'vars' | 'debug' | 'state';

export interface BoatTuningOverrides {
  thrustMul: number;
  dragMul: number;
  turnMul: number;
  maxSpeedMul: number;
  currentMul: number;
  noclip: boolean;
}

export const DEFAULT_BOAT_TUNING: Readonly<BoatTuningOverrides> = {
  thrustMul: 1,
  dragMul: 1,
  turnMul: 1,
  maxSpeedMul: 1,
  currentMul: 1,
  noclip: false,
};

export interface AtmosphereTuningOverrides {
  waveSpeedMul: number;
  waveScaleMul: number;
  causticMul: number;
  sheenMul: number;
  mistAlphaMul: number;
  starAlphaMul: number;
  lanternGlowMul: number;
  vignetteMul: number;
}

export const DEFAULT_ATMOSPHERE_TUNING: Readonly<AtmosphereTuningOverrides> = {
  waveSpeedMul: 1,
  waveScaleMul: 1,
  causticMul: 1,
  sheenMul: 1,
  mistAlphaMul: 1,
  starAlphaMul: 1,
  lanternGlowMul: 1,
  vignetteMul: 1,
};

export interface DevOverlayFlags {
  chunkGrid: boolean;
  biomeBorders: boolean;
  colliders: boolean;
  avoidanceRings: boolean;
  boatVectors: boolean;
  currentField: boolean;
  bottleAndSlipRadii: boolean;
}

export const DEFAULT_DEV_OVERLAY_FLAGS: Readonly<DevOverlayFlags> = {
  chunkGrid: false,
  biomeBorders: false,
  colliders: false,
  avoidanceRings: false,
  boatVectors: false,
  currentField: false,
  bottleAndSlipRadii: false,
};

export interface DevTeleportTarget {
  id: string;
  label: string;
  category: DevTeleportCategory;
  x: number;
  z: number;
  cx: number;
  cz: number;
  meta?: string;
}

export interface DevNumberVar {
  kind: 'number';
  id: string;
  group: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  get: () => number;
  set: (value: number) => void;
}

export interface DevBooleanVar {
  kind: 'boolean';
  id: string;
  group: string;
  label: string;
  defaultValue: boolean;
  get: () => boolean;
  set: (value: boolean) => void;
}

export interface DevSelectVar {
  kind: 'select';
  id: string;
  group: string;
  label: string;
  options: readonly string[];
  defaultValue: string;
  get: () => string;
  set: (value: string) => void;
}

export type DevVarDescriptor = DevNumberVar | DevBooleanVar | DevSelectVar;

export interface DevTelemetrySnapshot {
  fps: number;
  frameMsAvg: number;
  frameMsP95: number;
  simSteps: number;
  rendererType: 'WebGPU' | 'WebGL2' | 'Unknown';
  boatX: number;
  boatZ: number;
  chunkX: number;
  chunkZ: number;
  speed: number;
  headingDeg: number;
  craft: CraftType;
  activeBiomeId: string;
  cameraZoom: number;
  activeChunks: number;
  colliderCount: number;
  timeOfDay: DevTimeOfDay;
  weather: DevWeatherMode;
  dayCycleEnabled: boolean;
  diurnalPace: DevDiurnalPace;
  paused: boolean;
  timeScale: number;
  scenarioPhase: string;
  activeSpotlight: string | null;
}

export interface DevBridge {
  // Panel lifecycle
  togglePanel: () => void;
  setPickTeleportMode: (enabled: boolean) => void;
  isPickTeleportMode: () => boolean;

  // World & Environment
  setTime: (t: DevTimeOfDay, instant?: boolean) => void;
  setWeather: (w: DevWeatherMode) => void;
  setDayCycle: (enabled: boolean, pace?: DevDiurnalPace) => void;
  advanceTimePhase: () => void;
  triggerPhenomenon: (id: string) => void;
  triggerBiomeMoment: (id: string) => void;
  triggerStillnessEncounter: (
    kind: 'resting_dragonfly' | 'golden_koi' | 'gunwale_frog' | 'drifting_wish',
  ) => void;

  // Teleport
  getTeleportTargets: () => readonly DevTeleportTarget[];
  teleportTo: (x: number, z: number, opts?: { exact?: boolean }) => void;
  teleportToChunk: (cx: number, cz: number) => void;
  teleportToNearestUnlitShrine: () => boolean;

  // Variables
  getVars: () => readonly DevVarDescriptor[];
  resetVarGroup: (group: string) => void;
  resetAllVars: () => void;
  exportOverridesJson: () => string;

  // Simulation & Debug Overlays
  setPaused: (paused: boolean) => void;
  stepOnce: () => void;
  setTimeScale: (scale: number) => void;
  getOverlayFlags: () => DevOverlayFlags;
  setOverlayFlag: <K extends keyof DevOverlayFlags>(key: K, enabled: boolean) => void;
  getTelemetry: () => DevTelemetrySnapshot;

  // State & Save Utilities
  getToolFlags: () => Record<string, boolean>;
  setToolUnlocked: (toolKey: string, unlocked: boolean) => void;
  unlockAllTools: () => void;
  refillWishLanterns: () => void;
  lightNearestShrine: () => boolean;
  lightBiomeShrines: () => void;
  lightAllSanctuaries: () => void;
  revealFullChart: () => void;
  toggleQuietLaunchUnlock: () => void;
  setCraft: (craft: CraftType) => void;
  exportSaveJson: () => string;
  importSaveJson: (json: string) => { ok: boolean; error?: string };
  saveQuickSlot: (slot: 1 | 2 | 3) => void;
  loadQuickSlot: (slot: 1 | 2 | 3) => boolean;
  resetToFreshRun1: () => void;
}
