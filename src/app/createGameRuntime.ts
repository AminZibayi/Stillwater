import { type ChimeTimbre as AudioChimeTimbre, PondAudioEngine } from '@/audio';
import { getBiomeAtWorld, getChunkLanternWorldPos } from '@/content/biomes';
import {
  JOURNAL_NOTES,
  evaluateCosmeticUnlocks,
  evaluateQuietLaunchUnlock,
} from '@/content/cosmetics';
import {
  THEMES,
  type TimeOfDay,
  type WeatherMode,
  cloneThemeSpec,
  getThemeSpec,
  rgbToHex,
} from '@/content/palettes';
import { type DiurnalPace, ScenarioDirector } from '@/content/scenarios';
import {
  applyDocumentLocale,
  getBiomeName,
  getJournalNoteCopy,
  getSplashStrings,
  hydrateStaticDom,
  m,
} from '@/platform/i18n';
import { InputState } from '@/platform/input';
import { addUnique, loadSave, resetSave } from '@/platform/persistence';
import { BoatRenderer } from '@/render/boat/boatRenderer';
import { SkyCanopyFilter } from '@/render/shaders/skyShader';
import { WaterSurfaceFilter } from '@/render/shaders/waterShader';
import { preloadBottleTextures } from '@/render/textures';
import { PondVfx } from '@/render/vfx/pondVfx';
import { PondAtmosphere } from '@/render/world/atmosphere';
import type { WorldCallbacks } from '@/render/world/worldTypes';
import { WorldView } from '@/render/world/worldView';
import {
  MissionController,
  evaluateChimeUnlocks,
  getDriftBottleSpawnPlan,
  isFinaleBottleAvailable,
} from '@/sim/missions/missionController';
import { BoatSimulation } from '@/sim/physics/rowingSim';
import { RapierStaticColliders } from '@/sim/physics/staticColliders';
import { HudController, type PondJournalStats } from '@/ui/hudController';
import { mountSplashScreen } from '@/ui/splash/splashScreen';
import RAPIER from '@dimforge/rapier2d-compat';
import { Application } from 'pixi.js';
import { AudioSystem } from './systems/audioSystem';
import { BoatPoseInterpolator } from './systems/boatPose';
import { CameraSystem } from './systems/cameraSystem';
import { FramePipeline } from './systems/framePipeline';
import type { GameContext } from './systems/gameContext';
import { InputSystem } from './systems/inputSystem';
import { MissionSystem } from './systems/missionSystem';
import { OriginShiftSystem } from './systems/originShiftSystem';
import { PersistenceCoordinator } from './systems/persistenceCoordinator';
import { RenderSystem } from './systems/renderSystem';
import { setupScene } from './systems/sceneSetup';
import { isFixedStepFlagEnabled } from './systems/simLoop';
import { SimulationSystem } from './systems/simulationSystem';
import { TelemetrySystem } from './systems/telemetrySystem';
import { UnlockRitualSystem } from './systems/unlockRitualSystem';
import { createWorldCallbacks } from './systems/worldCallbacks';

/**
 * Boots the saved Stillwater session, mounts the adaptive splash synchronously, builds the
 * layered scene graph and extracted frame systems, then drives them through `FramePipeline`.
 */
export async function createGameRuntime(): Promise<void> {
  document.documentElement.dataset.stillwaterState = 'title';
  // Load save synchronously before mounting splash so Run-1 opens in Dusk + Still (or saved mood).
  const save = loadSave();

  let splashEnterHandler: (() => void) | null = null;
  // Mount the adaptive splash synchronously before any async boot awaits so Frame 0
  // never flashes the empty pond while WebGPU/WASM/audio initialize.
  const splash = mountSplashScreen({
    assetBaseUrl: `${import.meta.env.BASE_URL}assets/splash`,
    palette: save.currentTime,
    entryMode: 'tap',
    minGraceMs: 950,
    strings: getSplashStrings(),
    onUserGesture: () => {
      splashEnterHandler?.();
    },
  });

  // Fade the pre-JS boot veil on the same 1.1s curve as the splash title's entrance.
  document.getElementById('bootVeil')?.classList.add('is-gone');
  window.setTimeout(() => document.getElementById('bootVeil')?.remove(), 1450);

  applyDocumentLocale();
  hydrateStaticDom();
  const host = document.getElementById('canvasHost') as HTMLElement;

  const app = new Application();
  await app.init({
    preference: 'webgpu',
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    resizeTo: host,
    backgroundColor: rgbToHex(THEMES[save.currentTime].water),
  });
  host.appendChild(app.canvas);
  splash.setProgress(0.28, 0);

  // Initialize Rust-compiled Rapier2D WASM physics & preload bottle art (falls back to procedural)
  await RAPIER.init();
  await preloadBottleTextures();
  splash.setProgress(0.58, 1);
  const physicsWorld = new RAPIER.World({ x: 0, y: 0 });
  const colliders = new RapierStaticColliders(RAPIER, physicsWorld);

  // Core game systems & persisted journey state
  const world = new WorldView();
  world.hydrateSavedState(save.litSanctuaries, save.discoveredChunks, save.boathouseRestored);
  world.hydrateBloomedLotuses(save.bloomedLotusAltars);
  world.setCollectedBottles([...save.bottlesFound, ...save.bottlesCompleted]);
  world.setFinaleBottleUnlocked(isFinaleBottleAvailable(save));
  const boat = new BoatSimulation();
  boat.attachRapierBody(RAPIER, physicsWorld);
  const boatPose = new BoatPoseInterpolator();
  boat.activeCraft = save.quietLaunchUnlocked ? save.activeCraft : 'skiff';
  const firstShrine = getChunkLanternWorldPos(0, 0);
  if (save.litSanctuaries.length === 0 && !save.tools.waterBell) {
    boat.heading = Math.atan2(firstShrine.z - boat.z, firstShrine.x - boat.x);
    boat.facing = firstShrine.x >= boat.x ? 1 : -1;
    boat.facingVisual = boat.facing;
  }
  boatPose.reset(boat);

  const boatRenderer = new BoatRenderer();
  boatRenderer.setCosmetics(save.equippedCostume, save.equippedBoatSkin);
  boatRenderer.setCraft(boat.activeCraft);
  const vfx = new PondVfx();
  const atmosphere = new PondAtmosphere();
  const filterResolution = Math.min(window.devicePixelRatio || 1, 2);
  const waterFilter = new WaterSurfaceFilter();
  waterFilter.resolution = filterResolution;
  const skyFilter = new SkyCanopyFilter();
  skyFilter.resolution = filterResolution;
  const audio = new PondAudioEngine();
  audio.setChimeTimbre(save.equippedChime as AudioChimeTimbre);
  const missionController = new MissionController();
  const bottlePlacementMap = new Map(getDriftBottleSpawnPlan().map((p) => [p.bottleId, p]));
  const scene = setupScene(
    app,
    world,
    vfx,
    atmosphere,
    waterFilter,
    skyFilter,
    boatRenderer.container,
  );

  const targetTime: TimeOfDay = save.currentTime;
  const weather: WeatherMode = save.currentWeather;
  const diurnalPace: DiurnalPace = 'standard';
  const targetTheme = getThemeSpec(targetTime);
  const currentTheme = cloneThemeSpec(targetTheme);
  const palette = currentTheme.palette;
  const journal: PondJournalStats = {
    frogsLeaped: save.stats.frogsLeaped,
    fishBreached: save.stats.fishBreached,
    dragonfliesPerched: save.stats.dragonfliesPerched,
    wishLanterns: save.stats.wishLanternsReleased,
  };

  const ctx: GameContext = {
    save,
    app,
    splash,
    physicsWorld,
    colliders,
    world,
    boat,
    boatPose,
    boatRenderer,
    vfx,
    atmosphere,
    waterFilter,
    skyFilter,
    audio,
    missionController,
    scenarioDirector: null as unknown as ScenarioDirector,
    persistenceCoordinator: null as unknown as PersistenceCoordinator,
    hud: null as unknown as HudController,
    inputState: new InputState(),
    worldRoot: scene.worldRoot,
    waterBackdrop: scene.waterBackdrop,
    skyBackdrop: scene.skyBackdrop,
    skyHeightPx: scene.skyHeightPx,
    firstShrine,
    bottlePlacementMap,
    worldCallbacks: {} as WorldCallbacks,
    journal,
    targetTime,
    weather,
    dayCycleEnabled: false,
    diurnalPace,
    dayCycleClock: 0,
    targetTheme,
    currentTheme,
    palette,
    clickTarget: null,
    hoverWorld: null,
    bottlePickup: null,
    wasMoored: false,
    moored: false,
    activeBiomeId: getBiomeAtWorld(boat.x, boat.z).id,
    bumpCooldown: 0,
    nearbyWorldInstrument: null,
    playerHasRowed: false,
    splashActive: true,
    simElapsed: 0,
    renderElapsed: 0,
  };

  const camera = new CameraSystem(ctx);
  const originShiftSystem = new OriginShiftSystem(ctx, camera);
  const unlockRituals = new UnlockRitualSystem(ctx, camera);
  const mission = new MissionSystem(ctx, unlockRituals);
  const audioSystem = new AudioSystem(ctx);

  const persistNow = (): boolean => persistenceCoordinator.persistNow();

  const hud = new HudController({
    onToggleAutoDrift: () => {
      boat.autoDrift = !boat.autoDrift;
      if (boat.autoDrift) ctx.clickTarget = null;
      return boat.autoDrift;
    },
    onToggleAudio: () => audio.toggle(),
    onChangeTime: (t) => mission.applyTimeOfDay(t, true),
    onToggleDayCycle: (enabled) => {
      ctx.dayCycleEnabled = enabled;
    },
    onChangeDiurnalPace: (pace) => {
      ctx.diurnalPace = pace;
      ctx.dayCycleClock = 0;
    },
    onChangeWeather: (w) => mission.applyWeather(w, true),
    onEquipChime: (chimeId) => {
      if (!save.unlockedChimes.includes(chimeId)) return;
      save.equippedChime = chimeId;
      audio.setChimeTimbre(chimeId);
      audio.playChime(boat.x, boat.z, 4);
      hud.syncSaveView(save);
      persistNow();
    },
    onSelectActiveBottle: (bottleId) => {
      if (missionController.setActiveBottle(save, bottleId)) {
        hud.syncSaveView(save);
        persistNow();
      }
    },
    onChangeVolume: (ch, val) => audio.setVolume(ch, val),
    onRingChime: () => mission.triggerChime(),
    onReleaseWishLantern: () => mission.releaseWishLantern(),
    onResetJourney: () => {
      resetSave();
      window.location.reload();
    },
    onPreviewCosmetics: (costumeId, skinId) => {
      boatRenderer.setPreviewCosmetics(costumeId, skinId);
    },
    onClearPreviewCosmetics: () => {
      boatRenderer.clearPreviewCosmetics();
    },
    onEquipCostume: (costumeId) => {
      if (!save.unlockedCostumes.includes(costumeId)) return;
      save.equippedCostume = costumeId;
      boatRenderer.clearPreviewCosmetics();
      boatRenderer.setCosmetics(save.equippedCostume, save.equippedBoatSkin);
      hud.syncSaveView(save);
      persistNow();
    },
    onEquipBoatSkin: (skinId) => {
      if (!save.unlockedBoatSkins.includes(skinId)) return;
      save.equippedBoatSkin = skinId;
      boatRenderer.clearPreviewCosmetics();
      boatRenderer.setCosmetics(save.equippedCostume, save.equippedBoatSkin);
      hud.syncSaveView(save);
      persistNow();
    },
    onPreviewCraft: (craft) => {
      boatRenderer.setPreviewCraft(craft);
    },
    onSelectCraft: (craft) => {
      if (craft === 'quiet_launch' && !save.quietLaunchUnlocked) return;
      save.activeCraft = craft;
      boat.activeCraft = craft;
      boatRenderer.clearPreviewCosmetics();
      boatRenderer.setCraft(craft);
      hud.syncSaveView(save);
      persistNow();
    },
    onOpenBottleLetter: () => audio.playPaperUnfold(boat.x, boat.z),
    onCloseBottleLetter: () => audio.playPaperFold(boat.x, boat.z),
    onJournalReceipt: () => audio.playJournalTuck(boat.x, boat.z),
    onInteractWorldInstrument: () => {
      if (!ctx.nearbyWorldInstrument) return;
      if (ctx.nearbyWorldInstrument.kind === 'sundial') {
        hud.openLocalClockPopover();
      } else {
        hud.openLocalWeatherPopover();
      }
    },
  });
  ctx.hud = hud;

  const persistenceCoordinator = new PersistenceCoordinator({
    save,
    syncStatsBeforeSave: () => {
      save.stats.frogsLeaped = journal.frogsLeaped;
      save.stats.fishBreached = journal.fishBreached;
      save.stats.dragonfliesPerched = journal.dragonfliesPerched;
      save.stats.wishLanternsReleased = journal.wishLanterns;
    },
    evaluateUnlocks: () => {
      evaluateCosmeticUnlocks(save);
      if (evaluateQuietLaunchUnlock(save)) {
        world.setBoathouseRestored(true);
      }
      evaluateChimeUnlocks(save);
    },
    onPostSave: () => {
      if (hud.isOverlayOpen()) {
        hud.syncSaveView(save);
      }
    },
  });
  ctx.persistenceCoordinator = persistenceCoordinator;

  ctx.worldCallbacks = createWorldCallbacks(ctx, mission);

  ctx.scenarioDirector = new ScenarioDirector({
    onPhenomenonWitnessed: (id) => {
      if (addUnique(save.journalSightings, id)) {
        const entry = JOURNAL_NOTES.find((n) => n.id === id);
        if (entry) {
          audio.playSketchbookRustle(boat.x, boat.z);
          hud.showPhenomenonNote(getJournalNoteCopy(entry.id).title);
        }
        mission.checkUnlocks();
        persistNow();
      }
    },
    onStillnessEncounter: (encounter) => {
      if (encounter === 'gunwale_frog') {
        boatRenderer.triggerGunwaleFrog();
        audio.playFrogCroak(boat.x, boat.z);
      } else if (encounter === 'golden_koi') {
        world.spawnGoldenKoi(boat.x, boat.z);
      } else if (encounter === 'resting_dragonfly') {
        world.triggerStillnessDragonfly(boat.x, boat.z, boat.facingVisual);
      } else if (encounter === 'drifting_wish') {
        world.spawnWishLantern(boat.x + 70, boat.z - 28);
      }
      const res = missionController.onStillnessEncounter(save);
      mission.handleMissionResult(res, boat.x, boat.z);
    },
    onStillnessReset: (previousEncounter) => {
      if (previousEncounter === 'gunwale_frog') {
        boatRenderer.dismissGunwaleFrog();
        vfx.spawnBladeSplash(boat.x, boat.z, 0, -1, 4, 0.7);
      }
    },
  });

  const inputSystem = new InputSystem(ctx, camera, mission, audioSystem);

  hud.updateSanctuaries(world.litSanctuaries.size);
  hud.updateJournal(journal);
  hud.updateBiomeLabel(getBiomeName(getBiomeAtWorld(boat.x, boat.z).id));
  hud.setTimeButton(ctx.targetTime);
  hud.setWeatherButton(ctx.weather);
  hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
  hud.syncSaveView(save);
  // Hold auto-drift & ambience until the player enters through the splash curtain
  boat.autoDrift = false;
  hud.setAutoDriftActive(false);
  vfx.spawnWaterHeadphoneCue(
    boat.x,
    boat.z + 175,
    m.hud_headphone_water_hint(),
    rgbToHex(palette.lanternGlow),
  );

  const simulation = new SimulationSystem(ctx, inputSystem, mission);
  const renderer = new RenderSystem(ctx, camera, inputSystem, mission);
  const telemetry = new TelemetrySystem(ctx);

  if (import.meta.env.DEV) {
    (
      window as unknown as {
        __stillwater?: Record<string, unknown>;
      }
    ).__stillwater = {
      boat,
      world,
      vfx,
      audio,
      hud,
      boatRenderer,
      inputState: ctx.inputState,
      save,
      missionController,
      scenarioDirector: ctx.scenarioDirector,
      screenToWorld: (clientX: number, clientY: number) => camera.screenToWorld(clientX, clientY),
      setTime: (t: TimeOfDay) => mission.applyTimeOfDay(t, true),
      setWeather: (w: WeatherMode) => mission.applyWeather(w, true),
      unlockAllTools: () => {
        save.tools.waterBell = true;
        save.tools.wishLanterns = true;
        save.tools.journalCompass = true;
        save.tools.fixedSundials = true;
        save.tools.fixedWeatherVanes = true;
        save.tools.portableClock = true;
        save.tools.portableWeatherGlass = true;
        save.carriedWishLanterns = 3;
        hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
        hud.syncSaveView(save);
        persistNow();
      },
      getCamera: () => ({
        ...camera.getDebugState(),
        rect: app.canvas.getBoundingClientRect().toJSON(),
      }),
      setZoom: (z: number) => camera.setDebugZoom(z),
    };
  }

  let autosaveTimer = 10;
  const pipeline = new FramePipeline(
    {
      input: () => inputSystem.sampleSteering(),
      simulation: (dt) => simulation.step(dt),
      originShift: () => originShiftSystem.update(),
      render: (dt, alpha) => renderer.render(dt, alpha),
      audio: (dt) => audioSystem.update(dt),
      hud: (dt) => telemetry.update(dt),
      persistence: (dt) => {
        autosaveTimer -= dt;
        if (autosaveTimer <= 0) {
          autosaveTimer = 10;
          mission.checkUnlocks();
          persistNow();
        }
      },
    },
    isFixedStepFlagEnabled(),
  );

  let splashReadySignaled = false;
  const enterFromSplash = (): void => {
    if (!ctx.splashActive) return;
    ctx.splashActive = false;
    document.documentElement.dataset.stillwaterState = 'playing';
    boat.autoDrift = true;
    hud.setAutoDriftActive(true);
    audioSystem.ensureUnlocked();
  };
  splashEnterHandler = enterFromSplash;

  app.ticker.add((ticker) => {
    if (ctx.splashActive) {
      // Curtain up: stream the starting chunks and signal readiness, but hold
      // the whole simulation (auto-drift, wildlife, physics, audio) frozen so
      // the game truly begins only after the player enters.
      renderer.streamChunks();
      if (!splashReadySignaled) {
        splashReadySignaled = true;
        splash.setProgress(0.84, 2);
        splash.markReady();
      }
      return;
    }
    pipeline.tick(Math.max(0, ticker.deltaMS / 1000));
  });
}
