import type { PondAudioEngine } from '@/audio';
import type { BiomeId } from '@/content/biomes';
import {
  type PondPalette,
  TIME_ORDER,
  type ThemeSpec,
  type TimeOfDay,
  type WeatherMode,
} from '@/content/palettes';
import { DIURNAL_INTERVALS, type DiurnalPace, type ScenarioDirector } from '@/content/scenarios';
import type { InputState, SteeringVector } from '@/platform/input';
import type { StillwaterSaveV1 } from '@/platform/persistence';
import type { BoatRenderer } from '@/render/boat/boatRenderer';
import type { SkyCanopyFilter } from '@/render/shaders/skyShader';
import type { WaterSurfaceFilter } from '@/render/shaders/waterShader';
import type { PondVfx } from '@/render/vfx/pondVfx';
import type { PondAtmosphere } from '@/render/world/atmosphere';
import type { WorldCallbacks } from '@/render/world/worldTypes';
import type { WorldView } from '@/render/world/worldView';
import type { DriftBottlePlacement, MissionController } from '@/sim/missions/missionController';
import type { BoatSimulation } from '@/sim/physics/rowingSim';
import type { StaticColliderRegistry } from '@/sim/physics/staticColliders';
import type { HudController, PondJournalStats } from '@/ui/hudController';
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
 * Single-writer state slices replacing the former flat `GameContext`.
 *
 * Each slice owns one cohesive concern: exactly one system/module mutates its
 * scalar state (through the slice methods below), while every other system
 * only reads the readonly fields or calls the owning methods. Subsystem
 * references (`world`, `boat`, `vfx`, `audio`, `hud`, ...) are exposed as
 * readonly handles whose own APIs remain the mutation path, preserving the
 * existing frame behavior. `createGameRuntime` is the only place that sees
 * all slices at once.
 *
 * Transitional exception: `PersistenceSlice.save` stays a shared mutable
 * document reference — only the `PersistenceCoordinator` serializes it, while
 * mission/sim/event writes remain in place until all save writes become
 * command-based.
 */

// ---------------------------------------------------------------------------
// InputSlice — owned by InputSystem
// ---------------------------------------------------------------------------

export interface InputSlice {
  readonly inputState: InputState;
  /** Per-frame sampled steering vector; written only by `InputSystem.sampleSteering`. */
  readonly steering: SteeringVector;
  readonly clickTarget: { x: number; z: number } | null;
  readonly hoverWorld: { x: number; z: number } | null;
  readonly playerHasRowed: boolean;
  setClickTarget(target: { x: number; z: number } | null): void;
  setHoverWorld(target: { x: number; z: number } | null): void;
  /** Translates the active click/hover targets together on a toroidal seam crossing. */
  shiftOrigin(dx: number, dz: number): void;
  markRowed(): void;
}

export function createInputSlice(deps: { inputState: InputState }): InputSlice {
  const state = {
    clickTarget: null as { x: number; z: number } | null,
    hoverWorld: null as { x: number; z: number } | null,
    playerHasRowed: false,
  };
  return {
    inputState: deps.inputState,
    steering: { mx: 0, mz: 0, mag: 0 },
    get clickTarget(): { x: number; z: number } | null {
      return state.clickTarget;
    },
    get hoverWorld(): { x: number; z: number } | null {
      return state.hoverWorld;
    },
    get playerHasRowed(): boolean {
      return state.playerHasRowed;
    },
    setClickTarget(target) {
      state.clickTarget = target;
    },
    setHoverWorld(target) {
      state.hoverWorld = target;
    },
    shiftOrigin(dx, dz) {
      if (state.clickTarget) {
        state.clickTarget.x += dx;
        state.clickTarget.z += dz;
      }
      if (state.hoverWorld) {
        state.hoverWorld.x += dx;
        state.hoverWorld.z += dz;
      }
    },
    markRowed() {
      state.playerHasRowed = true;
    },
  };
}

// ---------------------------------------------------------------------------
// SimSlice — owned by SimulationSystem
// ---------------------------------------------------------------------------

export interface SimSlice {
  readonly physicsWorld: RAPIER.World;
  readonly colliders: StaticColliderRegistry;
  readonly world: WorldView;
  readonly boat: BoatSimulation;
  readonly boatPose: BoatPoseInterpolator;
  readonly firstShrine: { x: number; z: number };
  readonly bottlePlacementMap: Map<string, DriftBottlePlacement>;
  readonly bottlePickup: BottlePickupState | null;
  readonly nearbyWorldInstrument: NearbyWorldInstrument | null;
  readonly simElapsed: number;
  readonly activeBiomeId: BiomeId;
  readonly wasMoored: boolean;
  readonly moored: boolean;
  readonly bumpCooldown: number;
  advanceClock(dt: number): number;
  /** Sets both the current and previous mooring flags in one owner-scoped write. */
  setMoored(moored: boolean): void;
  setBottlePickup(pickup: BottlePickupState | null): void;
  setNearbyWorldInstrument(info: NearbyWorldInstrument | null): void;
  setActiveBiome(id: BiomeId): void;
  setBumpCooldown(value: number): void;
  /** Translates boat, pose history, Rapier body, lantern choreo and the bottle pickup together. */
  shiftOrigin(dx: number, dz: number): void;
}

export function createSimSlice(deps: {
  physicsWorld: RAPIER.World;
  colliders: StaticColliderRegistry;
  world: WorldView;
  boat: BoatSimulation;
  boatPose: BoatPoseInterpolator;
  firstShrine: { x: number; z: number };
  bottlePlacementMap: Map<string, DriftBottlePlacement>;
  activeBiomeId: BiomeId;
}): SimSlice {
  const state = {
    simElapsed: 0,
    activeBiomeId: deps.activeBiomeId,
    wasMoored: false,
    moored: false,
    bumpCooldown: 0,
    bottlePickup: null as BottlePickupState | null,
    nearbyWorldInstrument: null as NearbyWorldInstrument | null,
  };
  return {
    physicsWorld: deps.physicsWorld,
    colliders: deps.colliders,
    world: deps.world,
    boat: deps.boat,
    boatPose: deps.boatPose,
    firstShrine: deps.firstShrine,
    bottlePlacementMap: deps.bottlePlacementMap,
    get simElapsed(): number {
      return state.simElapsed;
    },
    get activeBiomeId(): BiomeId {
      return state.activeBiomeId;
    },
    get wasMoored(): boolean {
      return state.wasMoored;
    },
    get moored(): boolean {
      return state.moored;
    },
    get bumpCooldown(): number {
      return state.bumpCooldown;
    },
    get bottlePickup(): BottlePickupState | null {
      return state.bottlePickup;
    },
    get nearbyWorldInstrument(): NearbyWorldInstrument | null {
      return state.nearbyWorldInstrument;
    },
    advanceClock(dt) {
      state.simElapsed += dt;
      return state.simElapsed;
    },
    setMoored(moored) {
      state.moored = moored;
      state.wasMoored = moored;
    },
    setBottlePickup(pickup) {
      state.bottlePickup = pickup;
    },
    setNearbyWorldInstrument(info) {
      state.nearbyWorldInstrument = info;
    },
    setActiveBiome(id) {
      state.activeBiomeId = id;
    },
    setBumpCooldown(value) {
      state.bumpCooldown = value;
    },
    shiftOrigin(dx, dz) {
      const { boat, boatPose } = deps;
      boat.x += dx;
      boat.z += dz;
      boatPose.shift(dx, dz);
      boat.body?.setTranslation({ x: boat.x, y: boat.z }, true);
      if (boat.lanternChoreo.stage === 'reclaim') {
        boat.lanternChoreo.worldX += dx;
        boat.lanternChoreo.worldZ += dz;
      }
      boat.shiftBottleApproach(dx, dz);
      if (state.bottlePickup) {
        state.bottlePickup.x += dx;
        state.bottlePickup.z += dz;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// RenderSlice — owned by RenderSystem
// ---------------------------------------------------------------------------

export interface RenderSlice {
  readonly app: Application;
  readonly worldRoot: Container;
  readonly waterBackdrop: Sprite;
  readonly skyBackdrop: Sprite;
  readonly skyHeightPx: number;
  readonly atmosphere: PondAtmosphere;
  readonly waterFilter: WaterSurfaceFilter;
  readonly skyFilter: SkyCanopyFilter;
  readonly vfx: PondVfx;
  readonly boatRenderer: BoatRenderer;
  readonly palette: PondPalette;
  readonly targetTheme: ThemeSpec;
  readonly currentTheme: ThemeSpec;
  /** Cosmetic world reactions handed to `WorldView` during the render pass. */
  readonly worldCallbacks: WorldCallbacks;
  readonly renderElapsed: number;
  advanceElapsed(dt: number): number;
  /** Translates screen-space VFX together on a toroidal seam crossing. */
  shiftOrigin(dx: number, dz: number): void;
  setCursor(style: string): void;
  setTargetTheme(theme: ThemeSpec): void;
}

export function createRenderSlice(deps: {
  app: Application;
  worldRoot: Container;
  waterBackdrop: Sprite;
  skyBackdrop: Sprite;
  skyHeightPx: number;
  atmosphere: PondAtmosphere;
  waterFilter: WaterSurfaceFilter;
  skyFilter: SkyCanopyFilter;
  vfx: PondVfx;
  boatRenderer: BoatRenderer;
  palette: PondPalette;
  targetTheme: ThemeSpec;
  currentTheme: ThemeSpec;
  worldCallbacks: WorldCallbacks;
}): RenderSlice {
  const state = {
    renderElapsed: 0,
    targetTheme: deps.targetTheme,
  };
  return {
    app: deps.app,
    worldRoot: deps.worldRoot,
    waterBackdrop: deps.waterBackdrop,
    skyBackdrop: deps.skyBackdrop,
    skyHeightPx: deps.skyHeightPx,
    atmosphere: deps.atmosphere,
    waterFilter: deps.waterFilter,
    skyFilter: deps.skyFilter,
    vfx: deps.vfx,
    boatRenderer: deps.boatRenderer,
    palette: deps.palette,
    currentTheme: deps.currentTheme,
    worldCallbacks: deps.worldCallbacks,
    get renderElapsed(): number {
      return state.renderElapsed;
    },
    get targetTheme(): ThemeSpec {
      return state.targetTheme;
    },
    advanceElapsed(dt) {
      state.renderElapsed += dt;
      return state.renderElapsed;
    },
    shiftOrigin(dx, dz) {
      deps.vfx.shiftOrigin(dx, dz);
    },
    setCursor(style) {
      deps.app.canvas.style.cursor = style;
    },
    setTargetTheme(theme) {
      state.targetTheme = theme;
    },
  };
}

// ---------------------------------------------------------------------------
// UiSlice — owned by the HUD/splash composition in createGameRuntime
// ---------------------------------------------------------------------------

export interface UiSlice {
  readonly hud: HudController;
  readonly journal: PondJournalStats;
  readonly splashActive: boolean;
  setSplashActive(active: boolean): void;
  /** Increments one journal counter and pushes the refreshed stats to the HUD. */
  incrementJournal(kind: keyof PondJournalStats): void;
}

export function createUiSlice(deps: {
  hud: HudController;
  journal: PondJournalStats;
  splashActive: boolean;
}): UiSlice {
  const state = { splashActive: deps.splashActive };
  return {
    hud: deps.hud,
    journal: deps.journal,
    get splashActive(): boolean {
      return state.splashActive;
    },
    setSplashActive(active) {
      state.splashActive = active;
    },
    incrementJournal(kind) {
      deps.journal[kind] += 1;
      deps.hud.updateJournal(deps.journal);
    },
  };
}

// ---------------------------------------------------------------------------
// PersistenceSlice — owned by PersistenceCoordinator
// ---------------------------------------------------------------------------

export interface PersistenceSlice {
  /**
   * Shared save document. Only the coordinator serializes it; direct field
   * writes by mission/sim/event systems remain until save writes are
   * command-based.
   */
  readonly save: StillwaterSaveV1;
  persistNow(): boolean;
  schedulePersist(): void;
  cancelAndDispose(): void;
}

export function createPersistenceSlice(deps: {
  save: StillwaterSaveV1;
  coordinator: PersistenceCoordinator;
}): PersistenceSlice {
  return {
    save: deps.save,
    persistNow() {
      return deps.coordinator.persistNow();
    },
    schedulePersist() {
      deps.coordinator.schedulePersist();
    },
    cancelAndDispose() {
      deps.coordinator.cancelAndDispose();
    },
  };
}

// ---------------------------------------------------------------------------
// ServicesSlice — runtime services; time/weather writes owned by MissionSystem
// ---------------------------------------------------------------------------

export interface ServicesSlice {
  readonly audio: PondAudioEngine;
  readonly missionController: MissionController;
  readonly scenarioDirector: ScenarioDirector;
  readonly targetTime: TimeOfDay;
  readonly weather: WeatherMode;
  readonly dayCycleEnabled: boolean;
  readonly diurnalPace: DiurnalPace;
  readonly dayCycleClock: number;
  setTargetTime(t: TimeOfDay): void;
  setWeather(w: WeatherMode): void;
  setDayCycleEnabled(enabled: boolean): void;
  /** Switches the diurnal pace and resets the day-cycle clock (legacy HUD behavior). */
  setDiurnalPace(pace: DiurnalPace): void;
  /** Advances the day-cycle clock; returns the next `TimeOfDay` when the mood interval elapses. */
  tickDayCycle(dt: number): TimeOfDay | null;
}

export function createServicesSlice(deps: {
  audio: PondAudioEngine;
  missionController: MissionController;
  scenarioDirector: ScenarioDirector;
  targetTime: TimeOfDay;
  weather: WeatherMode;
  dayCycleEnabled: boolean;
  diurnalPace: DiurnalPace;
  dayCycleClock: number;
}): ServicesSlice {
  const state = {
    targetTime: deps.targetTime,
    weather: deps.weather,
    dayCycleEnabled: deps.dayCycleEnabled,
    diurnalPace: deps.diurnalPace,
    dayCycleClock: deps.dayCycleClock,
  };
  return {
    audio: deps.audio,
    missionController: deps.missionController,
    scenarioDirector: deps.scenarioDirector,
    get targetTime(): TimeOfDay {
      return state.targetTime;
    },
    get weather(): WeatherMode {
      return state.weather;
    },
    get dayCycleEnabled(): boolean {
      return state.dayCycleEnabled;
    },
    get diurnalPace(): DiurnalPace {
      return state.diurnalPace;
    },
    get dayCycleClock(): number {
      return state.dayCycleClock;
    },
    setTargetTime(t) {
      state.targetTime = t;
    },
    setWeather(w) {
      state.weather = w;
    },
    setDayCycleEnabled(enabled) {
      state.dayCycleEnabled = enabled;
    },
    setDiurnalPace(pace) {
      state.diurnalPace = pace;
      state.dayCycleClock = 0;
    },
    tickDayCycle(dt) {
      if (!state.dayCycleEnabled) return null;
      state.dayCycleClock += dt;
      if (state.dayCycleClock >= DIURNAL_INTERVALS[state.diurnalPace]) {
        state.dayCycleClock = 0;
        const nextIdx = (TIME_ORDER.indexOf(state.targetTime) + 1) % TIME_ORDER.length;
        return TIME_ORDER[nextIdx];
      }
      return null;
    },
  };
}
