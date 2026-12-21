import type { PondAtmosphere } from '@/atmosphere';
import type { PondAudioEngine } from '@/audio';
import type { BoatRenderer } from '@/boatRenderer';
import type { BiomeId } from '@/content/biomes';
import type { PondPalette, ThemeSpec, TimeOfDay, WeatherMode } from '@/content/palettes';
import type { DiurnalPace, ScenarioDirector } from '@/content/scenarios';
import type { InputState } from '@/platform/input';
import type { StillwaterSaveV1 } from '@/platform/persistence';
import type { DriftBottlePlacement, MissionController } from '@/sim/missions/missionController';
import type { BoatSimulation } from '@/sim/physics/rowingSim';
import type { SkyCanopyFilter } from '@/skyShader';
import type { SplashController } from '@/splashScreen';
import type { HudController, PondJournalStats } from '@/ui';
import type { PondVfx } from '@/vfx';
import type { WaterSurfaceFilter } from '@/waterShader';
import type { PondWorld, WorldCallbacks } from '@/world';
import type RAPIER from '@dimforge/rapier2d-compat';
import type { Application, Container, Sprite } from 'pixi.js';
import type { BoatPoseInterpolator } from './boatPose';
import type { PersistenceCoordinator } from './persistenceCoordinator';

export interface BottlePickupState {
  id: string;
  side: 'port' | 'starboard';
  x: number;
  z: number;
  elapsed: number;
  lifted: boolean;
  clinked: boolean;
  corked: boolean;
}

export interface NearbyWorldInstrument {
  kind: 'sundial' | 'weather_vane';
  x: number;
  z: number;
  biomeId: BiomeId;
}

/**
 * Shared live game session state assembled by `createGameRuntime` and consumed by the
 * extracted frame systems. UI (`hud`) and coordinators are attached before listeners start.
 */
export interface GameContext {
  save: StillwaterSaveV1;
  app: Application;
  splash: SplashController;
  physicsWorld: RAPIER.World;
  world: PondWorld;
  boat: BoatSimulation;
  boatPose: BoatPoseInterpolator;
  boatRenderer: BoatRenderer;
  vfx: PondVfx;
  atmosphere: PondAtmosphere;
  waterFilter: WaterSurfaceFilter;
  skyFilter: SkyCanopyFilter;
  audio: PondAudioEngine;
  missionController: MissionController;
  scenarioDirector: ScenarioDirector;
  persistenceCoordinator: PersistenceCoordinator;
  hud: HudController;
  inputState: InputState;
  worldRoot: Container;
  waterBackdrop: Sprite;
  skyBackdrop: Sprite;
  skyHeightPx: number;
  firstShrine: { x: number; z: number };
  bottlePlacementMap: Map<string, DriftBottlePlacement>;
  worldCallbacks: WorldCallbacks;
  journal: PondJournalStats;
  targetTime: TimeOfDay;
  weather: WeatherMode;
  dayCycleEnabled: boolean;
  diurnalPace: DiurnalPace;
  dayCycleClock: number;
  targetTheme: ThemeSpec;
  currentTheme: ThemeSpec;
  palette: PondPalette;
  clickTarget: { x: number; z: number } | null;
  hoverWorld: { x: number; z: number } | null;
  bottlePickup: BottlePickupState | null;
  wasMoored: boolean;
  moored: boolean;
  activeBiomeId: BiomeId;
  bumpCooldown: number;
  nearbyWorldInstrument: NearbyWorldInstrument | null;
  playerHasRowed: boolean;
  splashActive: boolean;
  simElapsed: number;
  renderElapsed: number;
}
