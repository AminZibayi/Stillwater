import RAPIER from '@dimforge/rapier2d-compat';
import { Application, Container, Sprite, Texture } from 'pixi.js';
import { PondAtmosphere } from './atmosphere';
import { type ChimeTimbre as AudioChimeTimbre, PondAudioEngine } from './audio';
import {
  WORLD_HALF_X,
  WORLD_HALF_Z,
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
  getBiomeAtWorld,
  getBiomeCurrentAt,
  getBiomeDragAt,
  getChunkLanternWorldPos,
  getChunkPierWorldPos,
  hasOutpostPier,
  toroidalDeltaX,
  toroidalDeltaZ,
  toroidalDistance,
} from './biomes';
import { BoatRenderer } from './boatRenderer';
import {
  DRIFT_BOTTLE_CATALOG,
  JOURNAL_NOTES,
  evaluateCosmeticUnlocks,
  evaluateQuietLaunchUnlock,
} from './cosmetics';
import {
  getBiomeName,
  getBoatSkinCopy,
  getBottleCopy,
  getChimeCopy,
  getCostumeCopy,
  getJournalNoteCopy,
  getRitualTitle,
  getSplashStrings,
  hydrateStaticDom,
  m,
} from './i18n';
import {
  BOTTLE_HIT_RADIUS,
  DEFAULT_CAMERA_ZOOM,
  InputState,
  KEYBOARD_ZOOM_STEP,
  WheelGestureArbiter,
  clampCameraZoom,
  computeWheelZoom,
  getPointerHitScale,
  isButtonActivationTarget,
  isTextInputOrSliderTarget,
  resolveOverlayShortcutAction,
  resolveOverlayWheelAction,
  stepCameraZoom,
} from './input';
import {
  MissionController,
  type MissionEventResult,
  computeCompassBearing,
  evaluateChimeUnlocks,
  getChimeTimbre,
  getDriftBottleSpawnPlan,
  isFinaleBottleAvailable,
  isWithinSpatialBeaconRange,
} from './missions';
import { addUnique, loadSave, resetSave, saveState } from './persistence';
import { BoatSimulation, computeSteerVector, lerp, projectTargetOutOfIslands } from './rowing';
import { DIURNAL_INTERVALS, type DiurnalPace, ScenarioDirector } from './scenarios';
import { mountSplashScreen } from './splashScreen';
import { preloadBottleTextures } from './textures';
import {
  CHUNK_SIZE,
  THEMES,
  TIME_ORDER,
  type TimeOfDay,
  type WeatherMode,
  blendTheme,
  cloneThemeSpec,
  getDaylightFactor,
  getThemeSpec,
  isoToWorld,
  rgbToHex,
  worldToIso,
} from './theme';
import {
  HudController,
  type PondJournalStats,
  type UnlockRitualPayload,
  type WorldInstrumentStatus,
} from './ui';
import { PondVfx } from './vfx';
import { HORIZON_CREST } from './horizonCurve';
import { SkyCanopyFilter } from './skyShader';
import { WaterSurfaceFilter } from './waterShader';
import { PondWorld, type WorldCallbacks } from './world';

async function bootstrap(): Promise<void> {
  // Load save synchronously before mounting splash so Run-1 opens in Dusk + Still (or saved mood).
  const save = loadSave();

  // Mount the adaptive splash synchronously before any async boot awaits so Frame 0
  // never flashes the empty pond while WebGPU/WASM/audio initialize. Entry taps that
  // arrive before the audio engine exists are replayed through unlockAudioFromSplash.
  let splashActive = true;
  let unlockAudioFromSplash: (() => void) | null = null;
  // Calm, paced opening onboarding guide state (Beat 0..4) — whispers are queued in the HUD
  let openingWhisperShown = save.tools.waterBell || save.litSanctuaries.length > 0;
  let openingElapsedSec = 0;
  let playerHasRowed = false;
  // Respect vite's relative base (base: './') so splash art resolves on subpath deploys
  const splashAssetBase = `${import.meta.env.BASE_URL}assets/splash`;
  const splash = mountSplashScreen({
    assetBaseUrl: splashAssetBase,
    palette: save.currentTime,
    entryMode: 'tap',
    minGraceMs: 950,
    strings: getSplashStrings(),
    onUserGesture: () => {
      // The entering gesture is the moment the pond wakes: lift the simulation
      // freeze, restore auto-drift, and bring up ambience beneath the curtain.
      // unlockAudioFromSplash starts the audio engine from this gesture.
      splashActive = false;
      boat.autoDrift = true;
      hud.setAutoDriftActive(true);
      unlockAudioFromSplash?.();
      // Beat 0 — Arrival: silence + water + the existing #firstHint controls only.
      // The opening pull whisper is paced by Beat 1 in the per-frame loop below.
    },
  });
  let splashReadySignaled = false;

  // Fade the pre-JS boot veil on the same 1.1s curve as the splash title's
  // entrance (see #bootVeil / .sw-splash-title) so the wordmark crossfades in
  // place and the watercolour reveals beneath it.
  document.getElementById('bootVeil')?.classList.add('is-gone');
  window.setTimeout(() => document.getElementById('bootVeil')?.remove(), 1450);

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

  // Core game systems & persisted journey state
  const world = new PondWorld();
  world.hydrateSavedState(save.litSanctuaries, save.discoveredChunks, save.boathouseRestored);
  world.hydrateBloomedLotuses(save.bloomedLotusAltars);
  world.setCollectedBottles([...save.bottlesFound, ...save.bottlesCompleted]);
  world.setFinaleBottleUnlocked(isFinaleBottleAvailable(save));
  const boat = new BoatSimulation();
  boat.attachRapierBody(RAPIER, physicsWorld);
  boat.activeCraft = save.quietLaunchUnlocked ? save.activeCraft : 'skiff';
  const firstShrine = getChunkLanternWorldPos(0, 0);
  if (save.litSanctuaries.length === 0 && !save.tools.waterBell) {
    boat.heading = Math.atan2(firstShrine.z - boat.z, firstShrine.x - boat.x);
    boat.facing = firstShrine.x >= boat.x ? 1 : -1;
    boat.facingVisual = boat.facing;
  }

  const boatRenderer = new BoatRenderer();
  boatRenderer.setCosmetics(save.equippedCostume, save.equippedBoatSkin);
  boatRenderer.setCraft(boat.activeCraft);
  const vfx = new PondVfx();
  const atmosphere = new PondAtmosphere();
  const waterFilter = new WaterSurfaceFilter();
  const skyFilter = new SkyCanopyFilter();
  const audio = new PondAudioEngine();
  audio.setChimeTimbre(save.equippedChime as AudioChimeTimbre);
  const missionController = new MissionController();
  const bottlePlacementMap = new Map(getDriftBottleSpawnPlan().map((p) => [p.bottleId, p]));

  // Background GPU water shader pass (behind worldRoot so crisp ink strokes stay untouched)
  const waterBackdrop = new Sprite(Texture.WHITE);
  waterBackdrop.filters = [waterFilter];
  app.stage.addChild(waterBackdrop);

  // Explicit 4-tier scene-graph layer contract + screen-space atmosphere & rain overlays
  const worldRoot = new Container();
  app.stage.addChild(worldRoot);
  // 1. Water layer (cached organic depth clouds + parallax wave strokes)
  worldRoot.addChild(vfx.shimmerLayer);
  worldRoot.addChild(world.waterLayer);
  // 2. Surface layer (underwater fish, drifting leaves, crescent wake, eddies, ripples, click target)
  worldRoot.addChild(world.surfaceLayer);
  worldRoot.addChild(vfx.underLayer);
  // 3. Entity layer (per-entity Z-sorted islands, pads, reeds, stone lanterns, breaching fish, boat)
  worldRoot.addChild(world.entityLayer);
  world.entityLayer.addChild(boatRenderer.container);
  // 4. Air & additive light layer (parabolic droplets, world ripples, fireflies, dragonflies, lantern pools)
  worldRoot.addChild(world.lightLayer);
  worldRoot.addChild(vfx.overLayer);
  worldRoot.addChild(world.airLayer);

  // Screen-space theme mist ribbons, GPU sky canopy band & hand-inked horizon line silhouette
  app.stage.addChild(atmosphere.bgLayer);
  // GPU painterly sky canopy band (legacy 22px horizon height + crest headroom) drawn above
  // the world and clipped to the curved shoreline; a single inked horizon line sits on that edge
  const skyBackdrop = new Sprite(Texture.WHITE);
  skyBackdrop.filters = [skyFilter];
  app.stage.addChild(skyBackdrop);
  app.stage.addChild(world.horizonLayer);
  app.stage.addChild(atmosphere.airLayer);
  app.stage.addChild(vfx.screenRainLayer);
  app.stage.addChild(vfx.screenMoteLayer);

  let targetTime: TimeOfDay = save.currentTime;
  let weather: WeatherMode = save.currentWeather;
  let dayCycleEnabled = false;
  let diurnalPace: DiurnalPace = 'standard';
  let dayCycleClock = 0;
  let targetTheme = getThemeSpec(targetTime);
  const currentTheme = cloneThemeSpec(targetTheme);
  const palette = currentTheme.palette;

  const journal: PondJournalStats = {
    frogsLeaped: save.stats.frogsLeaped,
    fishBreached: save.stats.fishBreached,
    dragonfliesPerched: save.stats.dragonfliesPerched,
    wishLanterns: save.stats.wishLanternsReleased,
  };

  const checkUnlocks = (): void => {
    const { newCostumes, newSkins } = evaluateCosmeticUnlocks(save);
    const launchNewlyUnlocked = evaluateQuietLaunchUnlock(save);
    if (launchNewlyUnlocked) {
      world.setBoathouseRestored(true);
      audio.playChordSwell(boat.x, boat.z);
      vfx.spawnGoldenPetals(boat.x, boat.z);
      hud.showDiscovery(m.hud_discovery_boathouse_restored());
    }
    if (newCostumes.length > 0) {
      hud.showCosmeticPierWhisper(getCostumeCopy(newCostumes[0].id).name);
    } else if (newSkins.length > 0) {
      hud.showCosmeticPierWhisper(getBoatSkinCopy(newSkins[0].id).name);
    }
    world.setFinaleBottleUnlocked(isFinaleBottleAvailable(save));
    if (launchNewlyUnlocked || newCostumes.length > 0 || newSkins.length > 0) {
      hud.syncSaveView(save);
      saveState(save);
    }
  };

  let persistDebounceTimer: number | null = null;
  let persistDirty = false;

  const persistNow = (): void => {
    persistDirty = false;
    if (persistDebounceTimer !== null) {
      window.clearTimeout(persistDebounceTimer);
      persistDebounceTimer = null;
    }
    save.stats.frogsLeaped = journal.frogsLeaped;
    save.stats.fishBreached = journal.fishBreached;
    save.stats.dragonfliesPerched = journal.dragonfliesPerched;
    save.stats.wishLanternsReleased = journal.wishLanterns;
    evaluateCosmeticUnlocks(save);
    if (evaluateQuietLaunchUnlock(save)) {
      world.setBoathouseRestored(true);
    }
    evaluateChimeUnlocks(save);
    saveState(save);
    if (hud.isOverlayOpen()) {
      hud.syncSaveView(save);
    }
  };

  const schedulePersist = (): void => {
    persistDirty = true;
    if (persistDebounceTimer !== null) return;
    persistDebounceTimer = window.setTimeout(() => {
      persistDebounceTimer = null;
      if (persistDirty) persistNow();
    }, 3000);
  };

  window.addEventListener('pagehide', () => {
    if (persistDirty) persistNow();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && persistDirty) persistNow();
  });

  let unlockRitualSerial = 0;
  const queueUnlockRitual = (ritual: Omit<UnlockRitualPayload, 'id'>): void => {
    const payload: UnlockRitualPayload = {
      ...ritual,
      id: `unlock-${++unlockRitualSerial}`,
    };
    hud.enqueueUnlockRitual(payload, (complete) => {
      // Always guarantee a valid world anchor so the FIFO unlock queue can never deadlock
      const anchor = payload.worldAnchor ?? {
        x: boat.x + Math.cos(boat.heading) * 108,
        z: boat.z + Math.sin(boat.heading) * 108,
      };
      hud.showDiscovery(payload.title, false);
      audio.playWaterStampShimmer(anchor.x, anchor.z);
      vfx.spawnWaterStampReflection(
        payload.id,
        payload.stampAssetPath,
        anchor.x,
        anchor.z,
        rgbToHex(palette.lanternGlow),
        (wx, wz) => {
          const iso = worldToIso(wx, wz);
          const rect = app.canvas.getBoundingClientRect();
          const startX = worldRoot.position.x + iso.x * camZoom;
          const startY = worldRoot.position.y + iso.y * camZoom;
          const targetClient = hud.getJournalButtonCenter();
          const targetX =
            rect.width > 0
              ? ((targetClient.x - rect.left) * app.screen.width) / rect.width
              : startX;
          const targetY =
            rect.height > 0 ? ((targetClient.y - rect.top) * app.screen.height) / rect.height : 32;
          vfx.spawnJournalMoteRibbon(startX, startY, targetX, targetY, () => {
            hud.receiveUnlockInJournal();
            window.setTimeout(complete, 280);
          });
        },
      );
    });
  };

  const handleMissionResult = (res: MissionEventResult, wx: number, wz: number): void => {
    if (res.hintKey === 'hud_torii_needs_bamboo') {
      hud.showToolUnlockWhisper(m.hud_torii_needs_bamboo());
    }

    const anyProgressed =
      res.completedRituals.length > 0 ||
      res.completedBottles.length > 0 ||
      res.unlockedChimes.length > 0 ||
      res.unlockedTools.length > 0;
    if (!anyProgressed) return;

    const ritualAnchor = {
      x: boat.x + Math.cos(boat.heading) * 108,
      z: boat.z + Math.sin(boat.heading) * 108,
    };

    if (res.completedBottles.length > 0) {
      audio.playChordSwell(wx, wz);
      vfx.spawnGoldenPetals(wx, wz);
    }

    for (const bottleId of res.completedBottles) {
      const b = DRIFT_BOTTLE_CATALOG.find((item) => item.id === bottleId);
      if (b) {
        queueUnlockRitual({
          dedupeKey: `stamp:${b.id}`,
          style: 'water-reflection',
          title: getBottleCopy(b.id).title,
          subtitle: m.hud_discovery_stamp_earned_generic(),
          stampAssetPath: b.stampImage,
          worldAnchor: ritualAnchor,
          journalTab: 'stamps',
        });
      }
      if (bottleId === 'bottle_02_bells') {
        vfx.spawnConvergenceWave(boat.x, boat.z);
        audio.playConvergenceChord(boat.x, boat.z);
      }
    }

    if (res.unlockedChimes.length > 0) {
      const c = getChimeTimbre(res.unlockedChimes[0]);
      queueUnlockRitual({
        dedupeKey: `chime:${res.unlockedChimes[0]}`,
        style: 'water-reflection',
        title: c ? getChimeCopy(c.id).name : res.unlockedChimes[0],
        subtitle: m.hud_discovery_chime_unlocked({
          name: c ? getChimeCopy(c.id).name : res.unlockedChimes[0],
        }),
        stampAssetPath: null,
        worldAnchor: ritualAnchor,
        journalTab: 'wardrobe',
      });
    }

    // Pond Arts stay distinct: quiet whisper + chord swell + petals (never Water-Reflection Stamp or mote)
    for (const ritualId of res.completedRituals) {
      audio.playChordSwell(wx, wz);
      vfx.spawnGoldenPetals(wx, wz);
      hud.showPondArtDiscovery(getRitualTitle(ritualId));
    }

    for (const toolKey of res.unlockedTools) {
      if (toolKey === 'waterBell') {
        hud.showToolUnlockWhisper(m.unlock_water_bell(), 1800);
      } else if (toolKey === 'wishLanterns') {
        hud.showToolUnlockWhisper(m.unlock_wish_lanterns(), 1600);
      } else if (toolKey === 'journalCompass') {
        hud.showToolUnlockWhisper(m.unlock_journal_compass(), 2800);
      } else if (toolKey === 'portableClock') {
        hud.showToolUnlockWhisper(m.unlock_ink_clock(), 1600);
      } else if (toolKey === 'portableWeatherGlass') {
        hud.showToolUnlockWhisper(m.unlock_weather_glass(), 1600);
      } else if (toolKey === 'fixedSundials') {
        hud.showToolUnlockWhisper(m.unlock_sundial(), 1400);
      } else if (toolKey === 'fixedWeatherVanes') {
        hud.showToolUnlockWhisper(m.unlock_weather_vane(), 1400);
      }
    }

    world.setFinaleBottleUnlocked(isFinaleBottleAvailable(save));
    checkUnlocks();
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    hud.syncSaveView(save);
    persistNow();
  };

  const scenarioDirector = new ScenarioDirector({
    onPhenomenonWitnessed: (id) => {
      if (addUnique(save.journalSightings, id)) {
        const entry = JOURNAL_NOTES.find((n) => n.id === id);
        if (entry) {
          audio.playSketchbookRustle(boat.x, boat.z);
          hud.showPhenomenonNote(getJournalNoteCopy(entry.id).title);
        }
        checkUnlocks();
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
      handleMissionResult(res, boat.x, boat.z);
    },
    onStillnessReset: (previousEncounter) => {
      if (previousEncounter === 'gunwale_frog') {
        boatRenderer.dismissGunwaleFrog();
        vfx.spawnBladeSplash(boat.x, boat.z, 0, -1, 4, 0.7);
      }
    },
  });

  let clickTarget: { x: number; z: number } | null = null;
  const inputState = new InputState();
  let hoverWorld: { x: number; z: number } | null = null;
  let camX = 0;
  let camZ = 0;
  let unwrappedCamX = 0;
  let unwrappedCamZ = 0;
  let camZoom = DEFAULT_CAMERA_ZOOM;
  let targetZoom = DEFAULT_CAMERA_ZOOM;
  const setTargetZoom = (next: number): void => {
    const clamped = clampCameraZoom(next);
    if (Math.abs(clamped - targetZoom) < 0.0005) {
      hud.showZoomWhisper(clamped);
      return;
    }
    targetZoom = clamped;
    hud.showZoomWhisper(targetZoom);
  };
  let bumpCooldown = 0;
  let activeBiomeId = getBiomeAtWorld(boat.x, boat.z).id;
  let bottlePickup: {
    id: string;
    side: 'port' | 'starboard';
    x: number;
    z: number;
    elapsed: number;
    lifted: boolean;
    clinked: boolean;
    corked: boolean;
  } | null = null;
  let wasMoored = false;
  let autosaveTimer = 10;

  const isWellInsideChunk = (wx: number, wz: number, margin = 18): boolean => {
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return lx >= margin && lx <= CHUNK_SIZE - margin && lz >= margin && lz <= CHUNK_SIZE - margin;
  };

  let nearbyWorldInstrument: (WorldInstrumentStatus & { x: number; z: number }) | null = null;
  let prevHeading = boat.heading;
  let prevHeronFlushed = false;
  const passedBoardwalkSpans = new Set<number>();

  const unlockTool = (key: keyof typeof save.tools, message: string): void => {
    if (save.tools[key]) return;
    save.tools[key] = true;
    if (key === 'wishLanterns') {
      save.carriedWishLanterns = 3;
    }
    hud.showToolUnlockWhisper(message);
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    persistNow();
  };

  const isSlackTideNow = (nowSec: number): boolean => {
    const tide = Math.sin(nowSec * 0.22);
    return Math.abs(tide) < 0.3;
  };

  const getLotusTriangleCornerIndex = (bx: number, bz: number): 0 | 1 | 2 | undefined => {
    const altars = world.getNearbySignatureProps(bx, bz, 300);
    const altar = altars.find((p) => p.type === 'giant_lotus_altar');
    if (!altar) return undefined;
    const triR = 180;
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      const cx = altar.x + Math.cos(a) * triR;
      const cz = altar.z + Math.sin(a) * triR;
      if (toroidalDistance(bx, bz, cx, cz) <= 68) {
        return i as 0 | 1 | 2;
      }
    }
    return undefined;
  };

  const worldCallbacks: WorldCallbacks = {
    onLanternLit: (lan) => {
      vfx.spawnChimePulse(lan.x, lan.z, rgbToHex(palette.lanternGlow));
      audio.playChime(lan.x, lan.z, lan.pitchIdx);
      hud.updateSanctuaries(world.litSanctuaries.size);
      addUnique(save.litSanctuaries, lan.id);
      if ((lan.id === 'lan:0,0' || save.litSanctuaries.length === 1) && !save.tools.wishLanterns) {
        const boathousePos = getChunkPierWorldPos(0, 0);
        vfx.spawnAwakeningThread(lan.x, lan.z, boathousePos.x, boathousePos.z);
      }
      const lanBiome = getBiomeAtWorld(lan.x, lan.z).id;
      if (world.getWaterAwakeningRatio(lanBiome) >= 1 && addUnique(save.awakenedWaters, lanBiome)) {
        audio.playChordSwell(lan.x, lan.z);
        const nextDark = world.getNearestDarkenedWaterCenter(lan.x, lan.z, save.awakenedWaters);
        if (nextDark) {
          vfx.spawnAwakeningThread(lan.x, lan.z, nextDark.x, nextDark.z);
        }
        if (save.awakenedWaters.length >= 2) {
          unlockTool('fixedWeatherVanes', m.unlock_weather_vane());
        }
      }
      handleMissionResult(missionController.onSanctuaryLit(save, lan.id, lanBiome), lan.x, lan.z);
      persistNow();
    },
    onApproachedFirstShrine: () => {
      unlockTool('waterBell', m.unlock_water_bell());
    },
    onReedPostBrushed: (postIdx, wx, wz) => {
      audio.playChime(wx, wz, postIdx * 2 + 1);
      handleMissionResult(missionController.onReedPostBrushed(save, postIdx), wx, wz);
    },
    onBuoyToll: (wx, wz, beatIdx) => {
      audio.playChime(wx, wz, (beatIdx % 4) + 2);
    },
    onHeronCall: (wx, wz) => {
      audio.playChordSwell(wx, wz);
    },
    onFinalePlinthLit: (idx, px, pz) => {
      audio.playChime(px, pz, idx * 2 + 3);
      missionController.onFinalePlinthLit(idx);
    },
    onFrogLeap: (wx, wz) => {
      vfx.spawnBladeSplash(wx, wz, 0, -1, 4, 0.72);
      audio.playSplash(wx, wz);
      journal.frogsLeaped++;
      hud.updateJournal(journal);
      schedulePersist();
    },
    onFrogCroak: (wx, wz) => {
      vfx.spawnRipple(wx, wz, 22, 0.9, 1.1, 0.55);
      audio.playFrogCroak(wx, wz);
    },
    onFishBreach: (wx, wz) => {
      vfx.spawnRipple(wx, wz, 34, 1.3, 1.35, 0.72);
      audio.playSplash(wx, wz);
      journal.fishBreached++;
      hud.updateJournal(journal);
      if (weather === 'rain') {
        save.stats.rainFishBreached++;
      }
      schedulePersist();
    },
    onFishSplash: (wx, wz) => {
      vfx.spawnBladeSplash(wx, wz, 0, -1, 5, 0.85);
      audio.playSplash(wx, wz);
    },
    onReedRustle: (wx, wz) => {
      audio.playReedRustle(wx, wz);
    },
    onDragonflyPerch: () => {
      journal.dragonfliesPerched++;
      hud.updateJournal(journal);
      schedulePersist();
    },
    onWishLanternReclaim: (lx, lz) => {
      if (boat.startLanternReclaim(lx, lz)) {
        vfx.spawnRipple(lx, lz, 32, 1.1, 1.2, 0.65, rgbToHex(palette.lanternGlow));
      }
    },
    onBottleTroughRipple: (wx, wz) => {
      vfx.spawnSoftWaterRing(wx, wz, {
        startRadius: 10,
        endRadius: 32,
        duration: 2.2,
        maxAlpha: 0.28,
      });
    },
    onBottleCollected: (bottleId, wx, wz) => {
      world.setHoveredBottle(null);
      app.canvas.style.cursor = 'default';
      const col = missionController.collectBottle(save, bottleId);
      vfx.spawnRipple(wx, wz, 48, 1.6, 1.4, 0.78, rgbToHex(palette.lanternGlow));
      audio.playChime(wx, wz, 6);
      if (col.added) {
        const entry = DRIFT_BOTTLE_CATALOG.find((b) => b.id === bottleId);
        if (entry) {
          hud.openBottleLetterModal(entry.id, entry.biomeId, targetTime);
        }
      }
      if (bottlePickup?.id === bottleId) {
        bottlePickup = null;
        boatRenderer.setPickupPose({ active: false, side: 'starboard', progress: 0 });
      }
      hud.syncSaveView(save);
      persistNow();
    },
  };

  const triggerChime = (): void => {
    if (!save.tools.waterBell) return;
    const activeBiome = getBiomeAtWorld(boat.x, boat.z);
    const lens = scenarioDirector.getLensModifiers(targetTime, weather, activeBiome.id);
    hud.pulseChimeButton();
    vfx.spawnChimePulse(boat.x, boat.z, rgbToHex(palette.lanternGlow));
    audio.playChime(boat.x, boat.z);
    if (scenarioDirector.notifyChime(targetTime, weather)) {
      checkUnlocks();
    }
    const echoRange = 480 * lens.chimeEchoRangeMul;
    world.triggerChimeWave(boat.x, boat.z, worldCallbacks, lens.chimeEchoRangeMul);

    const awakened = world.awakenLotusBudNear(boat.x, boat.z, 165);
    if (awakened) {
      if (awakened.newlyBloomed) {
        vfx.spawnGoldenPetals(awakened.x, awakened.z);
        handleMissionResult(
          missionController.onWildLotusBloomed(save, awakened.id),
          awakened.x,
          awakened.z,
        );
        persistNow();
      } else {
        vfx.spawnRipple(awakened.x, awakened.z, 58, 1.7, 1.35, 0.74, 0xf2c27c);
      }
    }

    const nearbyProps = world.getNearbySignatureProps(boat.x, boat.z, 260);
    const biomeCurrent = getBiomeCurrentAt(boat.x, boat.z, elapsed);
    const currentSpeed = Math.hypot(biomeCurrent.vx, biomeCurrent.vz);
    const steeringActive = inputState.getSteeringVector().mag > 0.08 || clickTarget !== null;
    const driftingWithCurrent =
      !boat.motorActive && !steeringActive && (boat.autoDrift || currentSpeed > 2);
    const chimeCornerIndex =
      activeBiome.id === 'lotus_basin' ? getLotusTriangleCornerIndex(boat.x, boat.z) : undefined;
    const finaleProp = nearbyProps.find((p) => p.type === 'shrine_plinth');

    const chimeRes = missionController.onChime(save, {
      boatX: boat.x,
      boatZ: boat.z,
      biomeId: activeBiome.id,
      time: targetTime,
      weather,
      driftingWithCurrent,
      pulseBeatPhase: audio.getPulseBeatPhase(),
      isSlackTide: isSlackTideNow(elapsed),
      chimeCornerIndex,
      litFinalePlinths: missionController.getLitFinalePlinthCount(),
      finaleCenter: finaleProp ? { x: finaleProp.x, z: finaleProp.z } : null,
      sanctuary: world.getNearestSanctuaryInfo(boat.x, boat.z, echoRange),
      sanctuaryRange: echoRange,
      signatureProp: nearbyProps[0] ?? null,
    });
    world.setLotusTriangleLit(missionController.getLotusTriangleLit());
    handleMissionResult(chimeRes, boat.x, boat.z);
  };

  const releaseWishLantern = (): void => {
    if (!save.tools.wishLanterns) return;
    if (save.carriedWishLanterns <= 0) {
      hud.showToolUnlockWhisper(m.hud_lanterns_empty());
      return;
    }
    boat.startLanternRelease();
  };

  const disengageAutoDrift = (): void => {
    if (boat.autoDrift) {
      boat.autoDrift = false;
      hud.setAutoDriftActive(false);
    }
  };

  const applyTimeOfDay = (t: TimeOfDay, persist = true): void => {
    targetTime = t;
    save.currentTime = t;
    targetTheme = getThemeSpec(targetTime);
    audio.setThemeMood(targetTime, targetTheme.atmosphere.breezeFreq);
    hud.setTimeButton(targetTime);
    if (persist) persistNow();
  };

  const applyWeather = (w: WeatherMode, persist = true): void => {
    weather = w;
    save.currentWeather = w;
    hud.setWeatherButton(weather);
    if (persist) persistNow();
  };

  const hud = new HudController({
    onToggleAutoDrift: () => {
      boat.autoDrift = !boat.autoDrift;
      if (boat.autoDrift) clickTarget = null;
      return boat.autoDrift;
    },
    onToggleAudio: () => audio.toggle(),
    onChangeTime: (t) => applyTimeOfDay(t, true),
    onToggleDayCycle: (enabled) => {
      dayCycleEnabled = enabled;
    },
    onChangeDiurnalPace: (pace) => {
      diurnalPace = pace;
      dayCycleClock = 0;
    },
    onChangeWeather: (w) => applyWeather(w, true),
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
    onRingChime: triggerChime,
    onReleaseWishLantern: releaseWishLantern,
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
      if (!nearbyWorldInstrument) return;
      if (nearbyWorldInstrument.kind === 'sundial') {
        hud.openLocalClockPopover();
      } else {
        hud.openLocalWeatherPopover();
      }
    },
  });
  hud.updateSanctuaries(world.litSanctuaries.size);
  hud.updateJournal(journal);
  hud.updateBiomeLabel(getBiomeName(getBiomeAtWorld(boat.x, boat.z).id));
  hud.setTimeButton(targetTime);
  hud.setWeatherButton(weather);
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

  const ensureAudioUnlocked = (): void => {
    void audio.unlockOnFirstGesture().then((on) => {
      if (on) hud.setAudioActive(true);
    });
  };
  unlockAudioFromSplash = ensureAudioUnlocked;

  const dismissOnboardingHints = (): void => {
    hud.dismissFirstHint();
    vfx.dismissWaterHeadphoneCue();
  };

  const handleGlobalUnlock = (e: Event): void => {
    // While the splash curtain is up, taps belong to the splash; audio and
    // gameplay unlock on the actual entry gesture (onUserGesture).
    if (splashActive) return;
    if (e.target instanceof Element && e.target.closest('#muteBtn')) return;
    ensureAudioUnlocked();
  };
  window.addEventListener('pointerdown', handleGlobalUnlock, { capture: true, passive: true });
  window.addEventListener('touchstart', handleGlobalUnlock, { capture: true, passive: true });

  // Keyboard & pointer controls
  const screenToWorld = (clientX: number, clientY: number): { x: number; z: number } => {
    const rect = app.canvas.getBoundingClientRect();
    const sx =
      rect.width > 0
        ? ((clientX - rect.left) * app.screen.width) / rect.width
        : clientX - rect.left;
    const sy =
      rect.height > 0
        ? ((clientY - rect.top) * app.screen.height) / rect.height
        : clientY - rect.top;
    const camIso = worldToIso(camX, camZ);
    const ix = (sx - app.screen.width * 0.5) / camZoom + camIso.x;
    const iy = (sy - app.screen.height * 0.5) / camZoom + camIso.y;
    return isoToWorld(ix, iy);
  };

  window.addEventListener('keydown', (e) => {
    if (splashActive) return;
    if (
      e.code === 'Space' &&
      !isTextInputOrSliderTarget(e.target) &&
      !isButtonActivationTarget(e.target)
    ) {
      e.preventDefault();
    }

    const { movementKey, shortcut: rawShortcut } = inputState.handleKeyDown(e, e.target);
    const shortcut = resolveOverlayShortcutAction(rawShortcut, hud.isOverlayOpen());
    if (!movementKey && !shortcut) return;

    if (shortcut !== 'toggle_audio') {
      ensureAudioUnlocked();
    }
    if (movementKey) {
      playerHasRowed = true;
      if (hud.isBottleLetterOpen()) {
        hud.closeBottleLetter();
      }
      boat.cancelBottleApproach();
      disengageAutoDrift();
      clickTarget = null;
      dismissOnboardingHints();
    }

    switch (shortcut) {
      case 'chime':
        e.preventDefault();
        if (hud.isBottleLetterOpen()) {
          hud.closeBottleLetter();
        } else if (save.tools.waterBell) {
          triggerChime();
        }
        break;
      case 'release_lantern':
        if (save.tools.wishLanterns) {
          releaseWishLantern();
        }
        break;
      case 'toggle_audio':
        void audio.toggle().then((on) => hud.setAudioActive(on));
        break;
      case 'toggle_zen':
        hud.toggleZen();
        break;
      case 'toggle_journal':
        if (save.tools.journalCompass) {
          hud.toggleJournal();
        }
        break;
      case 'toggle_wardrobe':
        if (wasMoored) {
          hud.toggleWardrobe();
        } else if (nearbyWorldInstrument) {
          if (nearbyWorldInstrument.kind === 'sundial') {
            hud.openLocalClockPopover();
          } else {
            hud.openLocalWeatherPopover();
          }
        }
        break;
      case 'toggle_help':
        hud.toggleDrawer('help');
        break;
      case 'close_overlays':
        if (!hud.closeBottleLetter()) hud.closeDrawers();
        break;
      case 'zoom_in':
        setTargetZoom(stepCameraZoom(targetZoom, KEYBOARD_ZOOM_STEP));
        break;
      case 'zoom_out':
        setTargetZoom(stepCameraZoom(targetZoom, 1 / KEYBOARD_ZOOM_STEP));
        break;
      case 'zoom_reset':
        setTargetZoom(DEFAULT_CAMERA_ZOOM);
        break;
    }
  });

  const wheelGestures = new WheelGestureArbiter();
  window.addEventListener(
    'wheel',
    (e) => {
      // Hold the camera while the splash curtain is up
      if (splashActive) return;
      if (hud.isOverlayOpen()) {
        // Keep plain wheel scrolling native, but never let ctrl/meta-wheel pinch zoom leak to the page.
        if (resolveOverlayWheelAction(e) === 'block-browser-zoom' && e.cancelable) {
          e.preventDefault();
        }
        return;
      }
      const gesture = wheelGestures.resolve(e);
      if (gesture === 'ignore') return;
      if (gesture === 'pan') {
        // Swallow horizontal pan so it neither zooms nor triggers browser back/overscroll.
        if (e.cancelable) e.preventDefault();
        return;
      }
      if (e.cancelable) e.preventDefault();
      setTargetZoom(computeWheelZoom(targetZoom, e.deltaY, e.deltaMode));
    },
    { passive: false },
  );

  // Safari reports trackpad pinch through proprietary GestureEvents instead of ctrl+wheel.
  let gestureStartZoom = DEFAULT_CAMERA_ZOOM;
  window.addEventListener(
    'gesturestart',
    (e) => {
      // Hold the camera while the splash curtain is up
      if (splashActive) return;
      if (e.cancelable) e.preventDefault();
      if (hud.isOverlayOpen()) return;
      gestureStartZoom = targetZoom;
    },
    { passive: false },
  );
  window.addEventListener(
    'gesturechange',
    (e) => {
      // Hold the camera while the splash curtain is up
      if (splashActive) return;
      if (e.cancelable) e.preventDefault();
      if (hud.isOverlayOpen()) return;
      const scale = (e as Event & { scale?: number }).scale;
      if (typeof scale === 'number' && Number.isFinite(scale) && scale > 0) {
        setTargetZoom(clampCameraZoom(gestureStartZoom * scale));
      }
    },
    { passive: false },
  );
  window.addEventListener(
    'gestureend',
    (e) => {
      if (e.cancelable) e.preventDefault();
    },
    { passive: false },
  );

  // Two-finger touch pinch-to-zoom state
  const activeTouches = new Map<number, { x: number; y: number }>();
  let pinchStartDist = 0;
  let pinchStartZoom = DEFAULT_CAMERA_ZOOM;
  const getTouchPairDist = (): number => {
    const pts = Array.from(activeTouches.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };
  const resetTouchPinch = (): void => {
    activeTouches.clear();
    pinchStartDist = 0;
    pinchStartZoom = DEFAULT_CAMERA_ZOOM;
  };

  window.addEventListener('keyup', (e) => {
    inputState.handleKeyUp(e);
  });

  window.addEventListener('blur', () => {
    inputState.clearAll();
    resetTouchPinch();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      inputState.clearAll();
      resetTouchPinch();
    }
  });

  app.canvas.addEventListener('pointerdown', (e) => {
    // Hold the audio unlock while the splash curtain is up
    if (splashActive) return;
    ensureAudioUnlocked();
    const overlayOpen = hud.isOverlayOpen();
    if (e.pointerType === 'touch' && !overlayOpen) {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size >= 2) {
        if (inputState.activePointerId !== null) {
          inputState.endPointerDrag(inputState.activePointerId);
        }
        clickTarget = null;
        pinchStartDist = getTouchPairDist();
        pinchStartZoom = targetZoom;
        return;
      }
    }
    if (bottlePickup) return;

    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLElement && activeEl !== document.body) {
      activeEl.blur();
    }

    if (overlayOpen) {
      resetTouchPinch();
      hud.closeDrawers();
      return;
    }

    if (inputState.pointerDown) return;

    dismissOnboardingHints();
    const w = screenToWorld(e.clientX, e.clientY);
    const hitScale = getPointerHitScale(e.pointerType);

    // Drift bottle click priority: row gently alongside the bottle instead of a water stroke
    const bottleHit = world.findDriftBottleAt(w.x, w.z, BOTTLE_HIT_RADIUS * hitScale);
    if (bottleHit) {
      if (boat.startBottleApproach(bottleHit, world.getActiveIslands())) {
        dismissOnboardingHints();
        disengageAutoDrift();
        clickTarget = null;
        world.setHoveredBottle(bottleHit.id);
        app.canvas.style.cursor = 'pointer';
        vfx.spawnSoftWaterRing(bottleHit.x, bottleHit.z, { maxAlpha: 0.48, duration: 1.1 });
        audio.playWaterTap(bottleHit.x, bottleHit.z);
        return;
      }
    }

    // Direct entity clicking on wish lanterns (reclaim), stone lanterns, frogs, or fish first
    if (world.tryInteractAt(w.x, w.z, boat.x, boat.z, worldCallbacks, hitScale)) {
      vfx.spawnRipple(w.x, w.z, 28, 0.95, 1.25, 0.72, rgbToHex(palette.lanternGlow));
      return;
    }

    // Clicking open water cancels an active bottle approach and resumes manual steer
    if (boat.bottleApproach.phase !== 'idle') {
      boat.cancelBottleApproach();
    }

    if (!inputState.beginPointerDrag(e.pointerId)) return;

    // Smart shoreline click projection: never trap the boat aiming inside a rock/island
    const safeTarget = projectTargetOutOfIslands(w.x, w.z, world.getActiveIslands());
    disengageAutoDrift();
    clickTarget = safeTarget;
    vfx.spawnRipple(
      safeTarget.x,
      safeTarget.z,
      40,
      1.25,
      1.45,
      0.78,
      rgbToHex(palette.lanternGlow),
    );
    vfx.spawnRipple(safeTarget.x, safeTarget.z, 22, 0.85, 1.0, 0.52, rgbToHex(palette.lanternGlow));
  });

  window.addEventListener('pointermove', (e) => {
    // Hold all pointer interaction while the splash curtain is up
    if (splashActive) return;
    if (hud.isOverlayOpen()) {
      resetTouchPinch();
      return;
    }
    if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size >= 2) {
        const dist = getTouchPairDist();
        if (pinchStartDist > 8 && dist > 0) {
          setTargetZoom(pinchStartZoom * (dist / pinchStartDist));
        }
        return;
      }
    }
    const isActive = inputState.isActivePointer(e.pointerId);
    if (e.pointerType !== 'touch' || isActive) {
      const w = screenToWorld(e.clientX, e.clientY);
      hoverWorld = w;
      const hit = world.findDriftBottleAt(
        w.x,
        w.z,
        BOTTLE_HIT_RADIUS * getPointerHitScale(e.pointerType),
      );
      world.setHoveredBottle(hit?.id ?? null);
      app.canvas.style.cursor = hit ? 'pointer' : 'default';
      if (isActive) {
        clickTarget = projectTargetOutOfIslands(w.x, w.z, world.getActiveIslands());
      }
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') {
      activeTouches.delete(e.pointerId);
      if (activeTouches.size < 2) pinchStartDist = 0;
    }
    if (inputState.endPointerDrag(e.pointerId) && e.pointerType === 'touch') {
      hoverWorld = null;
      world.setHoveredBottle(null);
      app.canvas.style.cursor = 'default';
    }
  });

  window.addEventListener('pointercancel', (e) => {
    if (e.pointerType === 'touch') {
      activeTouches.delete(e.pointerId);
      if (activeTouches.size < 2) pinchStartDist = 0;
    }
    if (inputState.endPointerDrag(e.pointerId) && e.pointerType === 'touch') {
      hoverWorld = null;
      world.setHoveredBottle(null);
      app.canvas.style.cursor = 'default';
    }
  });

  app.canvas.addEventListener('pointerleave', () => {
    if (!inputState.pointerDown) {
      hoverWorld = null;
      world.setHoveredBottle(null);
      app.canvas.style.cursor = 'default';
    }
  });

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
      inputState,
      save,
      missionController,
      scenarioDirector,
      screenToWorld,
      setTime: (t: TimeOfDay) => applyTimeOfDay(t, true),
      setWeather: (w: WeatherMode) => applyWeather(w, true),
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
        camX,
        camZ,
        zoom: camZoom,
        targetZoom,
        screenW: app.screen.width,
        screenH: app.screen.height,
        rect: app.canvas.getBoundingClientRect().toJSON(),
      }),
      setZoom: (z: number) => {
        targetZoom = clampCameraZoom(z);
        camZoom = targetZoom;
        hud.showZoomWhisper(targetZoom);
        return camZoom;
      },
    };
  }

  let elapsed = 0;
  let hudTimer = 0;
  let spatialBeaconTimer = 3.5;
  // Depleting & slowly refilling opening pull motes toward Lantern Cove's first Stone Shrine
  let openingPullCharge = 3;
  let openingPullCooldown = 3.2; // wait calmly after splash before first mote
  let openingPullRefillTimer = 0;

  // Viewport-aware toroidal chunk streaming, shared by frozen boot frames and
  // live frames so the origin pond is fully composed before the curtain lifts.
  const streamChunks = (): void => {
    world.ensureChunks(
      boat.x,
      boat.z,
      RAPIER,
      physicsWorld,
      () => {
        for (const k of world.discovered) {
          addUnique(save.discoveredChunks, k);
          if (!save.tools.fixedSundials) {
            const [cxStr, czStr] = k.split(',');
            const cx = Number(cxStr);
            const cz = Number(czStr);
            if (Number.isFinite(cx) && Number.isFinite(cz) && hasOutpostPier(cx, cz)) {
              unlockTool('fixedSundials', m.unlock_sundial());
            }
          }
        }
        persistNow();
      },
      {
        camX,
        camZ,
        viewW: app.screen.width,
        viewH: app.screen.height,
        zoom: Math.min(camZoom, targetZoom),
      },
    );
  };

  app.ticker.add((ticker) => {
    const dt = Math.min(0.05, ticker.deltaMS / 1000);
    if (splashActive) {
      // Curtain up: stream the starting chunks and signal readiness, but hold
      // the whole simulation (auto-drift, wildlife, physics, audio) frozen so
      // the game truly begins only after the player enters.
      streamChunks();
      if (!splashReadySignaled) {
        splashReadySignaled = true;
        splash.setProgress(0.84, 2);
        splash.markReady();
      }
      return;
    }
    elapsed += dt;
    bumpCooldown = Math.max(0, bumpCooldown - dt);
    if (bottlePickup) {
      // Gently damp residual boat drift during the pickup beat instead of hard-freezing velocity
      const damp = 0.86 ** (Math.min(dt, 0.05) * 60);
      boat.vx *= damp;
      boat.vz *= damp;
      boat.body?.setLinvel({ x: boat.vx, y: boat.vz }, true);
      bottlePickup.elapsed = Math.min(0.85, bottlePickup.elapsed + dt);
      boatRenderer.setPickupPose({
        active: true,
        side: bottlePickup.side,
        progress: bottlePickup.elapsed / 0.85,
      });
      if (bottlePickup.elapsed >= 0.35 && !bottlePickup.lifted) {
        bottlePickup.lifted = true;
        vfx.spawnBottlePickupSplash(bottlePickup.x, bottlePickup.z);
        audio.playBottlePickupSequence(bottlePickup.x, bottlePickup.z, 'lift');
      }
      if (bottlePickup.elapsed >= 0.48 && !bottlePickup.clinked) {
        bottlePickup.clinked = true;
        audio.playBottlePickupSequence(bottlePickup.x, bottlePickup.z, 'clink');
      }
      if (bottlePickup.elapsed >= 0.72 && !bottlePickup.corked) {
        bottlePickup.corked = true;
        audio.playBottlePickupSequence(bottlePickup.x, bottlePickup.z, 'cork');
      }
    } else {
      boatRenderer.setPickupPose({ active: false, side: 'starboard', progress: 0 });
    }

    // Optional configurable natural day cycle (45s / 90s / 180s per mood)
    if (dayCycleEnabled) {
      dayCycleClock += dt;
      if (dayCycleClock >= DIURNAL_INTERVALS[diurnalPace]) {
        dayCycleClock = 0;
        const nextIdx = (TIME_ORDER.indexOf(targetTime) + 1) % TIME_ORDER.length;
        applyTimeOfDay(TIME_ORDER[nextIdx], true);
      }
    }

    // Smooth atmospheric theme, water shader & vignette blend
    blendTheme(currentTheme, targetTheme, Math.min(1, dt * 2.2));
    app.renderer.background.color = rgbToHex(palette.water);
    waterBackdrop.width = app.screen.width;
    waterBackdrop.height = app.screen.height;
    // Legacy horizon sits at y = 22 +-12.8px; +3px headroom keeps the crest clip off the band edge.
    const skyHeightPx = HORIZON_CREST.spriteHeightPx;
    skyBackdrop.width = app.screen.width;
    skyBackdrop.height = skyHeightPx;
    hud.updateVignette(
      currentTheme.atmosphere.vignetteTint,
      currentTheme.atmosphere.vignetteStrength,
    );

    // Gather player steering vector (WASD / Arrows > Persistent Click-to-Steer > Auto-Drift)
    const kbSteer = inputState.getSteeringVector();
    if (kbSteer.mag > 0.01) {
      boat.cancelBottleApproach();
    }
    let mx = kbSteer.mx;
    let mz = kbSteer.mz;
    let mag = kbSteer.mag;
    if (mag <= 0.01 && clickTarget) {
      const steer = computeSteerVector(boat.x, boat.z, clickTarget.x, clickTarget.z, 28);
      if (steer.arrived) {
        clickTarget = null;
      } else {
        mx = steer.mx;
        mz = steer.mz;
        mag = steer.mag;
      }
    }
    if (bottlePickup) {
      mx = 0;
      mz = 0;
      mag = 0;
      clickTarget = null;
    }

    const activeIslands = world.getActiveIslands();
    if (boat.bottleApproach.phase === 'rowing' || boat.bottleApproach.phase === 'gliding') {
      const liveBottle = world.getDriftBottlePositionNear(
        boat.bottleApproach.bottleId,
        boat.x,
        boat.z,
      );
      if (liveBottle) {
        boat.trackBottleApproachTarget(liveBottle.x, liveBottle.z);
      } else {
        boat.cancelBottleApproach();
      }
    }
    const biome = getBiomeAtWorld(boat.x, boat.z);
    const biomeCurrent = getBiomeCurrentAt(boat.x, boat.z, elapsed);
    const biomeDrag = getBiomeDragAt(boat.x, boat.z);
    const nearestPier = world.getNearestMooringPier(boat.x, boat.z);
    const preSpeed = Math.hypot(boat.vx, boat.vz);
    const moored = Boolean(nearestPier?.inSlip && mag < 0.08 && !boat.autoDrift && preSpeed < 42);

    if (moored && !wasMoored && nearestPier) {
      hud.setMooringStatus(nearestPier);
      persistNow();
    } else if (!moored && wasMoored) {
      hud.setMooringStatus(null);
      boatRenderer.clearPreviewCosmetics();
    }
    wasMoored = moored;

    // Stage 3: Unlock Wish Lanterns when gliding back near Origin Boathouse after lighting a Shrine
    if (!save.tools.wishLanterns && save.litSanctuaries.length > 0) {
      const originPier = getChunkPierWorldPos(0, 0);
      if (toroidalDistance(boat.x, boat.z, originPier.x, originPier.z) <= 210) {
        unlockTool('wishLanterns', m.unlock_wish_lanterns());
        if (save.bottlesFound.length === 0) {
          let targetBottle = bottlePlacementMap.get('bottle_01_flute');
          if (!targetBottle) {
            let bestDist = Number.POSITIVE_INFINITY;
            for (const candidate of bottlePlacementMap.values()) {
              const d = toroidalDistance(originPier.x, originPier.z, candidate.x, candidate.z);
              if (d < bestDist) {
                bestDist = d;
                targetBottle = candidate;
              }
            }
          }
          if (targetBottle) {
            vfx.spawnAwakeningThread(originPier.x, originPier.z, targetBottle.x, targetBottle.z);
          }
        }
      }
    }

    // Finite Wish Lantern replenishment near any lit Shrine or Mooring Pier
    if (
      save.tools.wishLanterns &&
      save.carriedWishLanterns < 3 &&
      world.isNearLanternRefillPoint(boat.x, boat.z)
    ) {
      save.carriedWishLanterns = 3;
      hud.syncUnlockedTools(save.tools, 3);
      hud.pulseWishLanternRefill();
      audio.playLanternRefill(boat.x, boat.z);
      vfx.spawnRipple(boat.x, boat.z, 46, 1.4, 1.25, 0.72, rgbToHex(palette.lanternGlow));
      hud.showToolUnlockWhisper(m.hud_lanterns_refilled());
      persistNow();
    }

    // Fixed world instruments (sundial at Outpost Piers, weather-vane beside key Shrines)
    nearbyWorldInstrument = world.getNearbyWorldInstrument(boat.x, boat.z);
    hud.setWorldInstrumentStatus(
      moored || !nearbyWorldInstrument
        ? null
        : { kind: nearbyWorldInstrument.kind, biomeId: nearbyWorldInstrument.biomeId },
    );

    if (biome.id !== activeBiomeId && isWellInsideChunk(boat.x, boat.z, 18)) {
      activeBiomeId = biome.id;
      hud.showDiscovery(getBiomeName(biome.id));
      addUnique(save.discoveredBiomes, biome.id);
      if (biome.id !== 'lantern_cove' && !save.tools.journalCompass) {
        unlockTool('journalCompass', m.unlock_journal_compass());
      }
      checkUnlocks();
      persistNow();
    }

    const windAngle = elapsed * 0.11 + 0.35;
    const windVx = weather === 'breeze' ? Math.cos(windAngle) * 28 : 0;
    const windVz = weather === 'breeze' ? Math.sin(windAngle) * 18 : 0;

    // Step boat biomechanics + tangential island avoidance + Rapier2D physics & lantern ritual
    boat.step(
      dt,
      elapsed,
      mx,
      mz,
      mag,
      {
        onCatch: (wx, wz, _side, dirX, dirZ) => {
          vfx.spawnBladeSplash(wx, wz, dirX, dirZ, 5, 0.88);
          audio.playOarCatch(wx, wz);
        },
        onExit: (wx, wz, _side, dirX, dirZ) => {
          vfx.spawnBladeSplash(wx, wz, dirX, dirZ, 7, 1.05);
          audio.playOarExit(wx, wz);
        },
        onDriveEddy: (wx, wz, spin) => {
          vfx.spawnDriveEddy(wx, wz, spin);
        },
        onPropWash: (wx, wz, dirX, dirZ, throttle) => {
          vfx.spawnPropBubbles(wx, wz, dirX, dirZ, throttle);
        },
        onLanternTouchWater: (wx, wz) => {
          world.spawnWishLantern(wx, wz);
          save.carriedWishLanterns = Math.max(0, save.carriedWishLanterns - 1);
          hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
          vfx.spawnRipple(wx, wz, 48, 1.8, 1.4, 0.78, rgbToHex(palette.lanternGlow));
          audio.playChime(wx, wz, 5 + (journal.wishLanterns % 4));
          scenarioDirector.notifyWishLanternReleased(targetTime, weather);
          journal.wishLanterns++;
          hud.updateJournal(journal);
          persistNow();
        },
        onLanternReclaimed: () => {
          save.carriedWishLanterns = Math.min(3, save.carriedWishLanterns + 1);
          hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
          audio.playChime(boat.x, boat.z, 7);
          persistNow();
        },
        onBottleApproachArrived: (bottleId, side) => {
          boat.cancelBottleApproach();
          world.setHoveredBottle(null);
          app.canvas.style.cursor = 'default';
          const anchor = world.beginDriftBottlePickupById(
            bottleId,
            boat.x,
            boat.z,
            boat.facingVisual,
          );
          if (!anchor) return;
          bottlePickup = {
            id: bottleId,
            side,
            x: anchor.x,
            z: anchor.z,
            elapsed: 0,
            lifted: false,
            clinked: false,
            corked: false,
          };
          boat.vx *= 0.55;
          boat.vz *= 0.55;
          boat.body?.setLinvel({ x: boat.vx, y: boat.vz }, true);
          clickTarget = null;
          boatRenderer.setPickupPose({ active: true, side, progress: 0 });
          audio.playBottlePickupSequence(anchor.x, anchor.z, 'reach');
        },
      },
      activeIslands,
      {
        currentVx: biomeCurrent.vx,
        currentVz: biomeCurrent.vz,
        windVx,
        windVz,
        dragMul: biomeDrag,
        moored: moored || bottlePickup !== null,
      },
    );
    physicsWorld.timestep = dt;
    physicsWorld.step();

    const contact = boat.syncFromRapier();
    if (contact.bumped && bumpCooldown <= 0) {
      vfx.spawnBladeSplash(
        boat.x,
        boat.z,
        -Math.cos(boat.heading),
        -Math.sin(boat.heading),
        7,
        1.1,
      );
      audio.playWoodBump(boat.x, boat.z, contact.impactSpeed / 90);
      bumpCooldown = 0.45;
    }

    // Closed-loop toroidal wrap across +/-WORLD_HALF_X / +/-WORLD_HALF_Z
    let wrapShiftX = 0;
    let wrapShiftZ = 0;
    if (boat.x >= WORLD_HALF_X) wrapShiftX = -WORLD_SIZE_X;
    else if (boat.x < -WORLD_HALF_X) wrapShiftX = WORLD_SIZE_X;
    if (boat.z >= WORLD_HALF_Z) wrapShiftZ = -WORLD_SIZE_Z;
    else if (boat.z < -WORLD_HALF_Z) wrapShiftZ = WORLD_SIZE_Z;

    if (wrapShiftX !== 0 || wrapShiftZ !== 0) {
      boat.x += wrapShiftX;
      boat.z += wrapShiftZ;
      boat.body?.setTranslation({ x: boat.x, y: boat.z }, true);
      if (boat.lanternChoreo.stage === 'reclaim') {
        boat.lanternChoreo.worldX += wrapShiftX;
        boat.lanternChoreo.worldZ += wrapShiftZ;
      }
      boat.shiftBottleApproach(wrapShiftX, wrapShiftZ);
      camX += wrapShiftX;
      camZ += wrapShiftZ;
      if (clickTarget) {
        clickTarget.x += wrapShiftX;
        clickTarget.z += wrapShiftZ;
      }
      if (hoverWorld) {
        hoverWorld.x += wrapShiftX;
        hoverWorld.z += wrapShiftZ;
      }
      vfx.shiftOrigin(wrapShiftX, wrapShiftZ);
      world.shiftForWrap(wrapShiftX, wrapShiftZ);
      audio.shiftOrigin(wrapShiftX, wrapShiftZ);
    }

    const lens = scenarioDirector.getLensModifiers(targetTime, weather, biome.id);
    const waterAwakening = world.getWaterAwakeningRatio(biome.id);
    const daylight = getDaylightFactor(targetTime);
    audio.setRainBaffle(lens.willowRainBaffle);
    audio.setBiomeAudio(biome.id);
    audio.setRegionAwakeningRatio(waterAwakening);

    // Stream viewport-aware toroidal pond chunks & update per-entity Z-sorted world + horizon line
    streamChunks();

    const isSlackTide = isSlackTideNow(elapsed);
    const pulseBeatPhase = audio.getPulseBeatPhase();
    world.renderHorizonLine(elapsed, unwrappedCamX, app.screen.width, palette, weather);
    world.updateAndRender(
      dt,
      elapsed,
      boat.x,
      boat.z,
      boat.vx,
      boat.vz,
      boat.facingVisual,
      camX,
      camZ,
      app.screen.width,
      app.screen.height,
      hoverWorld,
      vfx.wake,
      palette,
      worldCallbacks,
      currentTheme.atmosphere.lanternGlowMul * lens.lanternRadiusMul,
      lens.fishVisibilityMul,
      lens.fishBreachFreqMul,
      boat.motorActive,
      camZoom,
      {
        weather,
        timeOfDay: targetTime,
        awakenedWaters: save.awakenedWaters,
        awakeningRatio: waterAwakening,
        showWeatherVanes: save.tools.fixedWeatherVanes,
        mooredPierActive: moored,
        boathouseRestored: save.boathouseRestored,
        jadeClarity: lens.jadeClarity,
        isSlackTide,
        pulseBeatPhase,
        playerHull: boat.activeCraft === 'quiet_launch' ? 'launch' : 'skiff',
      },
    );

    // Render editorial hand-inked skiff / Quiet Launch + rower + choreographed wish lantern
    const skinWarmth =
      boatRenderer.getActiveCraft() === 'skiff'
        ? (boatRenderer.getActiveBoatSkin().ambientWarmth ?? 0)
        : 0;
    const lanternWarmth = Math.max(world.getNearestLanternWarmth(boat.x, boat.z), skinWarmth);
    boatRenderer.setBowDragonfly(missionController.isBowDragonflyPerched());
    boatRenderer.render(boat, palette, elapsed, lanternWarmth);

    // Update theme-specific atmospheric details & GPU water shader (using continuous unwrapped camera)
    atmosphere.update(
      dt,
      elapsed,
      app.screen.width,
      app.screen.height,
      currentTheme.atmosphere,
      palette,
      weather,
      targetTime,
    );
    const camIsoForShader = worldToIso(unwrappedCamX, unwrappedCamZ);
    waterFilter.update(
      elapsed,
      camIsoForShader.x,
      camIsoForShader.y,
      app.screen.width,
      app.screen.height,
      palette.water,
      palette.patchDark,
      currentTheme.water,
      camZoom,
      palette.skyHorizon,
      waterAwakening,
      weather,
      daylight,
    );
    skyFilter.update(
      dt,
      elapsed,
      unwrappedCamX,
      app.screen.width,
      skyHeightPx,
      targetTime,
      weather,
      waterAwakening,
    );

    // Diegetic opening pull motes toward Lantern Cove's first Stone Shrine before Water Bell unlocks
    if (!save.tools.waterBell && save.litSanctuaries.length === 0 && !splashActive) {
      const toShrineX = firstShrine.x - boat.x;
      const toShrineZ = firstShrine.z - boat.z;
      const distToShrine = Math.hypot(toShrineX, toShrineZ);
      const boatSpeed = Math.hypot(boat.vx, boat.vz);
      const dotToward =
        distToShrine > 1 && boatSpeed > 8
          ? (boat.vx * toShrineX + boat.vz * toShrineZ) / (distToShrine * boatSpeed)
          : 0;
      const rowingTowardShrine = dotToward > 0.55;

      // Slowly refill 1 charge every 14s when below max
      if (openingPullCharge < 3) {
        openingPullRefillTimer += dt;
        if (openingPullRefillTimer >= 14) {
          openingPullRefillTimer = 0;
          openingPullCharge += 1;
        }
      }

      // Pause emission if player is already close or rowing steadily toward the shrine
      if (!rowingTowardShrine && distToShrine > 130 && openingPullCharge > 0) {
        openingPullCooldown -= dt;
        if (openingPullCooldown <= 0) {
          vfx.spawnOpeningPullMote(boat.x, boat.z, firstShrine.x, firstShrine.z);
          openingPullCharge -= 1;
          // Progressive breathing interval as charges deplete: 3.4s -> 5.2s -> 7.5s
          openingPullCooldown = openingPullCharge === 2 ? 3.4 : openingPullCharge === 1 ? 5.2 : 7.5;
        }
      }
    }

    // Calm Beat 1: Wait until the player has taken a stroke (+2.4s settle) or drifted 7.5s
    if (
      !openingWhisperShown &&
      !splashActive &&
      !save.tools.waterBell &&
      save.litSanctuaries.length === 0
    ) {
      openingElapsedSec += dt;
      if ((playerHasRowed && openingElapsedSec >= 2.4) || openingElapsedSec >= 7.5) {
        openingWhisperShown = true;
        hud.showToolUnlockWhisper(m.hud_opening_pull_whisper(), 600);
      }
    }

    const fireflyTarget = lens.fireflyAmbientActive
      ? world.getNearestUnlitLantern(boat.x, boat.z)
      : null;
    const fireflyAnchors = world.getFireflyAnchors(boat.x, boat.z);
    const speed = Math.hypot(boat.vx, boat.vz);
    const silentGlideAlpha = !boat.motorActive && mag < 0.08 && speed >= 6 && speed <= 48 ? 1 : 0;

    // Update crescent wake, ripples, spiral eddies, droplets, screen-space rain, fireflies
    vfx.updateAndRender(
      dt,
      elapsed,
      boat.x,
      boat.z,
      boat.vx,
      boat.vz,
      boat.heading,
      boat.surge,
      camX,
      camZ,
      app.screen.width,
      app.screen.height,
      clickTarget,
      weather,
      palette,
      (rx, rz) => audio.playRaindropPlink(rx, rz),
      fireflyTarget,
      camZoom,
      targetTime,
      silentGlideAlpha,
      fireflyAnchors,
    );

    // Smooth camera follow + continuous unwrapped delta tracking + smooth zoom (75%-200%)
    camZoom = lerp(camZoom, targetZoom, Math.min(1, dt * 10));
    if (Math.abs(targetZoom - camZoom) < 0.0005) {
      camZoom = targetZoom;
    }
    const nextCamX = lerp(camX, boat.x + boat.vx * 0.35, Math.min(1, dt * 3.8));
    const nextCamZ = lerp(camZ, boat.z + boat.vz * 0.35, Math.min(1, dt * 3.8));
    unwrappedCamX += nextCamX - camX;
    unwrappedCamZ += nextCamZ - camZ;
    camX = nextCamX;
    camZ = nextCamZ;
    const camIso = worldToIso(camX, camZ);
    worldRoot.scale.set(camZoom, camZoom);
    worldRoot.position.set(
      Math.round(app.screen.width * 0.5 - camIso.x * camZoom),
      Math.round(app.screen.height * 0.5 - camIso.y * camZoom),
    );

    // Update 3D spatial audio listener + hull glide + electric motor + HUD telemetry + living world
    audio.update(dt, boat.x, boat.z, speed, weather);
    audio.updateMotor(boat.motorThrottle, boat.activeCraft === 'quiet_launch');
    hud.updateTelemetry(boat.x, boat.z, boat.heading, speed, boat.motorActive);

    scenarioDirector.tick(dt, {
      time: targetTime,
      weather,
      biomeId: biome.id,
      speed,
      motorActive: boat.motorActive,
      steeringActive: mag > 0.08,
    });

    let headingDelta = boat.heading - prevHeading;
    while (headingDelta > Math.PI) headingDelta -= Math.PI * 2;
    while (headingDelta < -Math.PI) headingDelta += Math.PI * 2;
    prevHeading = boat.heading;
    const turnRate = dt > 0.0001 ? Math.abs(headingDelta) / dt : 0;
    const currentSpeed = Math.hypot(biomeCurrent.vx, biomeCurrent.vz);
    const nearbyProps = world.getNearbySignatureProps(boat.x, boat.z, 260);
    const sunCairnProp = nearbyProps.find((p) => p.type === 'sun_cairn');
    const targetLilyCluster = sunCairnProp
      ? world.getSunCairnClusterPos(
          Math.floor(sunCairnProp.x / CHUNK_SIZE),
          Math.floor(sunCairnProp.z / CHUNK_SIZE),
        )
      : null;

    if (biome.id === 'quiet_marsh') {
      const heron = world.getHeronPuzzleState();
      if (heron.flushed && !prevHeronFlushed) {
        passedBoardwalkSpans.clear();
      }
      prevHeronFlushed = heron.flushed;
      for (let si = 0; si < heron.spans.length; si++) {
        if (passedBoardwalkSpans.has(si)) continue;
        const sp = heron.spans[si];
        if (toroidalDistance(boat.x, boat.z, sp.x, sp.z) <= 58) {
          passedBoardwalkSpans.add(si);
          const spanRes = missionController.onBoardwalkSpanPassed(save, si as 0 | 1 | 2, {
            activeCraft: boat.activeCraft,
            speed,
            heronWatching: heron.heronWatching,
          });
          handleMissionResult(spanRes, boat.x, boat.z);
        }
      }
    } else {
      passedBoardwalkSpans.clear();
      prevHeronFlushed = false;
    }

    const stepRes = missionController.step(
      save,
      {
        boatX: boat.x,
        boatZ: boat.z,
        speed,
        turnRate,
        currentSpeed,
        motorActive: boat.motorActive,
        steeringActive: mag > 0.08,
        biomeId: biome.id,
        time: targetTime,
        weather,
        totalFrogsLeaped: journal.frogsLeaped,
        nearbyProps,
        signatureProp: nearbyProps[0] ?? null,
        wishLanterns: world.wishLanterns.map((l) => ({
          id: String(l.id),
          x: l.x,
          z: l.z,
          releasedDistFromRock: l.releasedDistFromRock,
          upstreamQualified: l.upstreamQualified,
          hullTouched: l.hullTouched,
        })),
        targetLilyCluster,
      },
      dt,
    );
    world.setLotusTriangleLit(missionController.getLotusTriangleLit());
    handleMissionResult(stepRes, boat.x, boat.z);

    if (save.activeBottleId) {
      const target = bottlePlacementMap.get(save.activeBottleId);
      if (target) {
        const bearing = computeCompassBearing(
          boat.x,
          boat.z,
          boat.heading,
          target.targetX,
          target.targetZ,
        );
        hud.setCompassTarget(bearing.bearingRad, bearing.intensity);
        spatialBeaconTimer -= dt;
        if (
          spatialBeaconTimer <= 0 &&
          isWithinSpatialBeaconRange(boat.x, boat.z, target.targetX, target.targetZ)
        ) {
          spatialBeaconTimer = 5.5;
          const bx = boat.x + toroidalDeltaX(boat.x, target.targetX);
          const bz = boat.z + toroidalDeltaZ(boat.z, target.targetZ);
          audio.playSpatialBeacon(bx, bz);
        }
      } else {
        hud.setCompassTarget(null, 0);
      }
    } else {
      hud.setCompassTarget(null, 0);
    }

    const stepDistM = (speed * dt) / 10;
    save.stats.totalDistanceM += stepDistM;
    if (biome.id === 'silver_bend') {
      save.stats.silverBendDistanceM += stepDistM;
    }
    if (speed < 10 && !boat.motorActive) {
      save.stats.totalStillnessSec += dt;
    }
    if (weather === 'rain') {
      save.stats.rainRowingSec += dt;
    }
    autosaveTimer -= dt;
    if (autosaveTimer <= 0) {
      autosaveTimer = 10;
      checkUnlocks();
      persistNow();
    }

    hudTimer -= dt;
    if (hudTimer <= 0) {
      hud.updateNearbySources(world.countNearbySources(boat.x, boat.z));
      hudTimer = 0.45;
    }
  });
}

void bootstrap();
