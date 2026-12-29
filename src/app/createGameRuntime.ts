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
import { type SplashController, mountSplashScreen } from '@/ui/splash/splashScreen';
import RAPIER from '@dimforge/rapier2d-compat';
import { Application } from 'pixi.js';
import { AudioSystem } from './systems/audioSystem';
import { BoatPoseInterpolator } from './systems/boatPose';
import { CameraSystem } from './systems/cameraSystem';
import { FramePipeline } from './systems/framePipeline';
import { InputSystem } from './systems/inputSystem';
import { unlockJournalTab } from './systems/journalUnlocks';
import { MissionSystem } from './systems/missionSystem';
import { OriginShiftSystem } from './systems/originShiftSystem';
import { PersistenceCoordinator } from './systems/persistenceCoordinator';
import { RenderSystem } from './systems/renderSystem';
import { setupScene } from './systems/sceneSetup';
import { isFixedStepFlagEnabled } from './systems/simLoop';
import { SimulationSystem } from './systems/simulationSystem';
import {
  createInputSlice,
  createPersistenceSlice,
  createRenderSlice,
  createServicesSlice,
  createSimSlice,
  createUiSlice,
} from './systems/slices';
import { TelemetrySystem } from './systems/telemetrySystem';
import { UnlockRitualSystem } from './systems/unlockRitualSystem';
import { createWorldCallbacks } from './systems/worldCallbacks';

/**
 * Boots the saved Stillwater session, mounts the adaptive splash synchronously, builds the
 * layered scene graph, assembles the single-writer state slices and extracted frame systems,
 * then drives them through `FramePipeline`. This is the only place that sees the full
 * slice composition; every system receives just the slices it owns or reads.
 */
export async function createGameRuntime(): Promise<void> {
  document.documentElement.dataset.stillwaterState = 'title';
  // Load save synchronously before mounting splash so Run-1 opens in Dusk + Still (or saved mood).
  const save = loadSave();

  let splashEnterHandler: (() => void) | null = null;
  // Mount the adaptive splash synchronously before any async boot awaits so Frame 0
  // never flashes the empty pond while WebGPU/WASM/audio initialize.
  const splash: SplashController = mountSplashScreen({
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

  // Cosmetic world reactions are built first so the render slice can own the stable handle.
  const worldCallbacks = createWorldCallbacks({ vfx, audio });

  // Scenario direction callbacks reach mission/HUD/persistence through closures because the
  // HUD and MissionSystem are assembled from the slices below.
  const scenarioDirector = new ScenarioDirector({
    onPhenomenonWitnessed: (id) => {
      if (addUnique(save.journalSightings, id)) {
        const entry = JOURNAL_NOTES.find((n) => n.id === id);
        if (entry) {
          audio.playSketchbookRustle(boat.x, boat.z);
          hud.showPhenomenonNote(getJournalNoteCopy(entry.id).title);
        }
        // The first recorded sighting earns the Field Notes tab with its fold-in ceremony.
        if (unlockJournalTab(save, 'notes')) {
          hud.markJournalTabUnlocked('notes');
          hud.syncSaveView(save);
          hud.openJournalReveal('notes', save);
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
        if (save.tools.wishLanterns) {
          boat.startLanternRelease('stillness');
        } else {
          // Spawn a drifting wish lantern beside the boat so the player clicks to collect & unlock it
          const lx = boat.x + boat.facingVisual * 46;
          const lz = boat.z + 24;
          world.spawnWishLantern(lx, lz);
          vfx.spawnRipple(lx, lz, 48, 1.6, 1.35, 0.78, rgbToHex(palette.lanternGlow));
          audio.playChime(lx, lz, 5);
        }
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
  const persistNow = (): boolean => persistenceCoordinator.persistNow();

  // Single-writer state slices — this composition root is the only full-composition viewer.
  const renderSlice = createRenderSlice({
    app,
    worldRoot: scene.worldRoot,
    waterBackdrop: scene.waterBackdrop,
    skyBackdrop: scene.skyBackdrop,
    skyHeightPx: scene.skyHeightPx,
    atmosphere,
    waterFilter,
    skyFilter,
    vfx,
    boatRenderer,
    palette,
    targetTheme,
    currentTheme,
    worldCallbacks,
  });
  const servicesSlice = createServicesSlice({
    audio,
    missionController,
    scenarioDirector,
    targetTime,
    weather,
    dayCycleEnabled: false,
    diurnalPace,
    dayCycleClock: 0,
  });
  const inputSlice = createInputSlice({ inputState: new InputState() });
  const persistenceSlice = createPersistenceSlice({ save, coordinator: persistenceCoordinator });

  const hud = new HudController({
    onToggleAutoDrift: () => {
      if (!save.tools.autoDrift) return false;
      boat.autoDrift = !boat.autoDrift;
      if (boat.autoDrift) {
        inputSlice.setClickTarget(null);
        hud.markToolTried('autoDrift');
      }
      return boat.autoDrift;
    },
    onToggleAudio: () => audio.toggle(),
    onChangeTime: (t, origin) => {
      // Only an Outpost Pier Stone Sundial dial turn releases the onboarding arc; the HUD
      // Ink Clock popover and the natural day cycle never carry `fromWorldInstrument`. Trust
      // that flag directly: `fromWorldInstrument` is only set when the dial was opened from a
      // Sundial, and the boat can drift out of the sundial radius while the player is choosing
      // an Hour — re-checking live proximity here would silently block the release.
      const fromSundial = Boolean(origin?.fromWorldInstrument);
      mission.applyTimeOfDay(t, true, { fromSundial });
    },
    onToggleDayCycle: (enabled) => {
      servicesSlice.setDayCycleEnabled(enabled);
    },
    onChangeDiurnalPace: (pace) => {
      servicesSlice.setDiurnalPace(pace);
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
        hud.triggerCompassClueStarBirthIfDue();
        persistNow();
      }
    },
    onChangeVolume: (ch, val) => audio.setVolume(ch, val),
    onRingChime: () => mission.triggerChime(),
    onReleaseWishLantern: () => mission.releaseWishLantern(),
    onResetJourney: () => {
      persistenceCoordinator.cancelAndDispose();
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
    onPaperMotionCue: (mode, direction) =>
      audio.playPaperMotionCue(mode, direction, boat.x, boat.z),
    onJournalReceipt: () => audio.playJournalTuck(boat.x, boat.z),
    onInteractWorldInstrument: () => {
      const nearby = simSlice.nearbyWorldInstrument;
      if (!nearby) return;
      if (nearby.kind === 'sundial') {
        hud.openLocalClockPopover();
      } else {
        hud.openLocalWeatherPopover();
      }
    },
    onCompassClueStarBirth: (from, to, onArrived) => {
      vfx.spawnJournalMoteRibbon(from.x, from.y, to.x, to.y, onArrived);
    },
  });
  const uiSlice = createUiSlice({ hud, journal, splashActive: true });
  const simSlice = createSimSlice({
    physicsWorld,
    colliders,
    world,
    boat,
    boatPose,
    firstShrine,
    bottlePlacementMap,
    activeBiomeId: getBiomeAtWorld(boat.x, boat.z).id,
  });

  const camera = new CameraSystem(renderSlice, uiSlice);
  const originShiftSystem = new OriginShiftSystem(
    simSlice,
    inputSlice,
    renderSlice,
    servicesSlice,
    camera,
  );
  const unlockRituals = new UnlockRitualSystem(
    renderSlice,
    simSlice,
    servicesSlice,
    uiSlice,
    camera,
  );
  const mission = new MissionSystem(
    servicesSlice,
    renderSlice,
    simSlice,
    uiSlice,
    persistenceSlice,
    inputSlice,
    unlockRituals,
  );
  const audioSystem = new AudioSystem(servicesSlice, simSlice, uiSlice);
  const inputSystem = new InputSystem(
    inputSlice,
    simSlice,
    uiSlice,
    servicesSlice,
    renderSlice,
    persistenceSlice,
    camera,
    mission,
    audioSystem,
  );
  const simulation = new SimulationSystem(
    simSlice,
    inputSlice,
    uiSlice,
    renderSlice,
    servicesSlice,
    persistenceSlice,
    mission,
  );
  const renderer = new RenderSystem(
    renderSlice,
    simSlice,
    servicesSlice,
    uiSlice,
    inputSlice,
    persistenceSlice,
    camera,
    mission,
  );
  const telemetry = new TelemetrySystem(simSlice, uiSlice, persistenceSlice, servicesSlice);

  hud.updateSanctuaries(world.litSanctuaries.size);
  hud.updateJournal(journal);
  hud.updateBiomeLabel(getBiomeName(getBiomeAtWorld(boat.x, boat.z).id));
  hud.setTimeButton(servicesSlice.targetTime);
  hud.setWeatherButton(servicesSlice.weather);
  hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
  hud.syncSaveView(save);
  const initialTutorialRowed =
    save.stats.totalDistanceM >= 15 ||
    save.tools.autoDrift ||
    save.tools.waterBell ||
    save.litSanctuaries.length > 0 ||
    save.onboardingReleased ||
    save.discoveredBiomes.length > 1;
  hud.setTutorialRowed(initialTutorialRowed);
  if (initialTutorialRowed) {
    hud.dismissFirstHint();
  }
  // Hold auto-drift & ambience until the player enters through the splash curtain
  boat.autoDrift = false;
  hud.setAutoDriftActive(false);
  vfx.spawnWaterHeadphoneCue(
    boat.x,
    boat.z + 175,
    m.hud_headphone_water_hint(),
    rgbToHex(palette.lanternGlow),
  );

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
      inputState: inputSlice.inputState,
      save,
      missionController,
      scenarioDirector: servicesSlice.scenarioDirector,
      screenToWorld: (clientX: number, clientY: number) => camera.screenToWorld(clientX, clientY),
      setTime: (t: TimeOfDay) => mission.applyTimeOfDay(t, true),
      setWeather: (w: WeatherMode) => mission.applyWeather(w, true),
      unlockAllTools: () => {
        save.tools.autoDrift = true;
        save.tools.waterBell = true;
        save.tools.wishLanterns = true;
        save.tools.journalCompass = true;
        save.tools.compass = true;
        save.tools.fixedSundials = true;
        save.tools.fixedWeatherVanes = true;
        save.tools.portableClock = true;
        save.tools.portableWeatherGlass = true;
        save.unlockedJournalTabs.notes = true;
        save.unlockedJournalTabs.postcards = true;
        save.unlockedJournalTabs.arts = true;
        save.unlockedJournalTabs.chart = true;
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

  // Dev control panel is tree-shaken from default production builds; opt-in staging via VITE_DEV_PANEL=1.
  const DEV_PANEL_ENABLED = import.meta.env.DEV || import.meta.env.VITE_DEV_PANEL === '1';
  if (DEV_PANEL_ENABLED) {
    void import('./dev/mountDevPanel').then(({ mountDevPanel }) => {
      const devPanel = mountDevPanel({
        sim: simSlice,
        input: inputSlice,
        render: renderSlice,
        services: servicesSlice,
        ui: uiSlice,
        persistence: persistenceSlice,
        camera,
        mission,
        pipeline,
      });
      renderer.attachDevTools(devPanel.debugOverlay, devPanel.atmosphereTuning);
      const stillwaterWindow = window as unknown as {
        __stillwater?: Record<string, unknown>;
      };
      if (!stillwaterWindow.__stillwater) stillwaterWindow.__stillwater = {};
      stillwaterWindow.__stillwater.dev = devPanel.bridge;
      stillwaterWindow.__stillwater.getSimElapsed = () => simSlice.simElapsed;
    });
  }

  let splashReadySignaled = false;
  const enterFromSplash = (): void => {
    if (!uiSlice.splashActive) return;
    uiSlice.setSplashActive(false);
    document.documentElement.dataset.stillwaterState = 'playing';
    const shouldAutoDrift = save.tools.autoDrift;
    boat.autoDrift = shouldAutoDrift;
    hud.setAutoDriftActive(shouldAutoDrift);
    audioSystem.ensureUnlocked();
  };
  splashEnterHandler = enterFromSplash;

  app.ticker.add((ticker) => {
    if (uiSlice.splashActive) {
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
