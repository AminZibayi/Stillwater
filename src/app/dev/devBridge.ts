import type { CameraSystem } from '@/app/systems/cameraSystem';
import type { FramePipeline } from '@/app/systems/framePipeline';
import type { MissionSystem } from '@/app/systems/missionSystem';
import type {
  InputSlice,
  PersistenceSlice,
  RenderSlice,
  ServicesSlice,
  SimSlice,
  UiSlice,
} from '@/app/systems/slices';
import {
  BIOMES,
  type BiomeId,
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
  getBiomeAt,
  getBiomeAtWorld,
  getChunkLanternWorldPos,
  getChunkPierWorldPos,
  getChunkSignaturePropWorldPos,
  getWaterChunks,
  hasFixedWeatherVane,
  hasOutpostPier,
  hasPierSundial,
  toroidalDistance,
  wrapWorldX,
  wrapWorldZ,
} from '@/content/biomes';
import {
  TIME_ORDER,
  type TimeOfDay,
  type WeatherMode,
  cloneThemeSpec,
  getThemeSpec,
} from '@/content/palettes';
import {
  type BiomeMomentId,
  type GlobalPhenomenonId,
  resolveBiomeMomentConditions,
  resolvePhenomenonConditions,
} from '@/content/scenarios';
import type {
  AtmosphereTuningOverrides,
  DevBridge,
  DevOverlayFlags,
  DevTelemetrySnapshot,
  DevTeleportTarget,
} from '@/core/devTypes';
import { CHUNK_SIZE } from '@/core/iso';
import { getBiomeName } from '@/platform/i18n';
import { parseSaveJson, resetSave, saveState } from '@/platform/persistence';
import type { DebugOverlayLayer } from '@/render/debug/debugOverlayLayer';
import { getDriftBottleSpawnPlan } from '@/sim/missions/missionController';
import { projectTargetOutOfIslands } from '@/sim/physics/rowingSim';
import { RendererType } from 'pixi.js';
import { createDevVarRegistry } from './devVarRegistry';

interface DevBridgeDeps {
  sim: SimSlice;
  input: InputSlice;
  render: RenderSlice;
  services: ServicesSlice;
  ui: UiSlice;
  persistence: PersistenceSlice;
  camera: CameraSystem;
  mission: MissionSystem;
  pipeline: FramePipeline;
  debugOverlay: DebugOverlayLayer;
  atmosphereTuning: AtmosphereTuningOverrides;
  onTogglePanel: () => void;
}

const QUICK_SLOT_PREFIX = 'stillwater:dev:slot:';
const FRAME_SAMPLE_LIMIT = 60;

function lanternKey(cx: number, cz: number): string {
  return `lan:${cx},${cz}`;
}

function buildTeleportCatalog(): DevTeleportTarget[] {
  const targets: DevTeleportTarget[] = [];

  // 1. All 10 Biomes — frame each biome's signature prop from south of it
  // (teleportTo projects clear of any island/prop collider).
  for (const biomeId of Object.keys(BIOMES) as BiomeId[]) {
    const chunks = getWaterChunks(biomeId);
    const mid = chunks[Math.floor(chunks.length / 2)] ?? { cx: 0, cz: 0 };
    const sigPos = getChunkSignaturePropWorldPos(mid.cx, mid.cz);
    targets.push({
      id: `biome:${biomeId}`,
      label: getBiomeName(biomeId),
      category: 'biome',
      x: sigPos.x,
      z: sigPos.z + 115,
      cx: mid.cx,
      cz: mid.cz,
      meta: biomeId,
    });
  }

  // 2. Boathouse + 8 Outpost Piers + 3 Fixed Weather Vanes
  const boathouse = getChunkPierWorldPos(0, 0);
  targets.push({
    id: 'pier:boathouse',
    label: 'Boathouse Pier (0, 0)',
    category: 'pier',
    x: boathouse.x,
    z: boathouse.z + 90,
    cx: 0,
    cz: 0,
    meta: 'Home',
  });

  for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
    for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
      if ((cx !== 0 || cz !== 0) && hasOutpostPier(cx, cz)) {
        const pos = getChunkPierWorldPos(cx, cz);
        targets.push({
          id: `pier:${cx},${cz}`,
          label: `Outpost Pier (${cx}, ${cz})`,
          category: 'pier',
          x: pos.x,
          z: pos.z + 90,
          cx,
          cz,
          meta: hasPierSundial(cx, cz) ? 'Sundial' : undefined,
        });
      }
      if (hasFixedWeatherVane(cx, cz)) {
        const pos = getChunkLanternWorldPos(cx, cz);
        targets.push({
          id: `vane:${cx},${cz}`,
          label: `Weather Vane (${cx}, ${cz})`,
          category: 'weather_vane',
          x: pos.x,
          z: pos.z + 90,
          cx,
          cz,
        });
      }
    }
  }

  // 3. All 10 Drift Bottles
  for (const b of getDriftBottleSpawnPlan()) {
    targets.push({
      id: `bottle:${b.bottleId}`,
      label: `Bottle: ${b.bottleId}`,
      category: 'bottle',
      x: b.x,
      z: b.z + 60,
      cx: Math.floor(b.x / CHUNK_SIZE),
      cz: Math.floor(b.z / CHUNK_SIZE),
    });
  }

  return targets;
}

export function createDevBridge(deps: DevBridgeDeps): DevBridge {
  const {
    sim,
    input,
    render,
    services,
    ui,
    persistence,
    camera,
    mission,
    pipeline,
    debugOverlay,
    atmosphereTuning,
  } = deps;

  let pickTeleportMode = false;
  const targets = buildTeleportCatalog();
  const recentFrameMs: number[] = [];
  const varRegistry = createDevVarRegistry({
    boatTuning: sim.boat.tuning,
    atmosphereTuning,
    camera,
    audio: services.audio,
  });

  const reloadPage = (): void => {
    window.location.reload();
  };

  const teleportTo = (rawX: number, rawZ: number, opts?: { exact?: boolean }): void => {
    if (!Number.isFinite(rawX) || !Number.isFinite(rawZ)) return;
    const wx = wrapWorldX(rawX);
    const wz = wrapWorldZ(rawZ);

    input.setClickTarget(null);
    sim.setBottlePickup(null);
    sim.boat.autoDrift = false;
    ui.hud.setAutoDriftActive(false);

    // Ensure target chunk colliders are loaded BEFORE projecting out of islands
    sim.world.ensureChunks(wx, wz, sim.colliders, () => {}, {
      camX: wx,
      camZ: wz,
      viewW: render.app.screen.width,
      viewH: render.app.screen.height,
      zoom: camera.zoom,
    });

    const dest = opts?.exact
      ? { x: wx, z: wz }
      : projectTargetOutOfIslands(wx, wz, sim.world.getActiveIslands(), 60);

    sim.boat.teleport(dest.x, dest.z);
    sim.boatPose.reset(sim.boat);
    camera.snapTo(dest.x, dest.z);

    const biome = getBiomeAtWorld(dest.x, dest.z);
    sim.setActiveBiome(biome.id);
    ui.hud.updateBiomeLabel(getBiomeName(biome.id));
    ui.hud.setMooringStatus(null);
  };

  /**
   * Marks one canonical shrine as lit in both sim/save state, mirrors the flag onto
   * any loaded render-space copies, and refreshes HUD. Caller persists once after batching.
   */
  const lightShrineCanonical = (cx: number, cz: number): void => {
    const lanternId = lanternKey(cx, cz);
    const save = persistence.save;
    sim.world.litSanctuaries.add(lanternId);
    if (!save.litSanctuaries.includes(lanternId)) {
      save.litSanctuaries.push(lanternId);
    }
    for (const ch of sim.world.chunks.values()) {
      if (ch.lantern.id === lanternId) {
        ch.lantern.lit = true;
        ch.lantern.glowBoost = Math.max(ch.lantern.glowBoost, 1.15);
      }
    }
  };

  const refreshSanctuaryHud = (): void => {
    ui.hud.updateSanctuaries(sim.world.litSanctuaries.size);
    ui.hud.syncSaveView(persistence.save);
    persistence.persistNow();
  };

  const snapSkyFilter = (time: TimeOfDay, weather: WeatherMode): void => {
    const awakenedRatio = sim.world.getWaterAwakeningRatio(
      sim.world.getBiomeAtBoat(sim.boat.x, sim.boat.z).id,
    );
    render.skyFilter.snapTo(time, weather, awakenedRatio, atmosphereTuning.starAlphaMul);
  };

  const applyTimeInternal = (t: TimeOfDay, instant: boolean): void => {
    mission.applyTimeOfDay(t, true);
    if (instant) {
      const spec = cloneThemeSpec(getThemeSpec(t));
      Object.assign(render.currentTheme.palette, spec.palette);
      Object.assign(render.currentTheme.water, spec.water);
      Object.assign(render.currentTheme.atmosphere, spec.atmosphere);
      snapSkyFilter(t, services.weather);
    }
  };

  /**
   * Applies the minimal time/weather change needed to realize a forced scenario so its
   * ambient effects manifest immediately (and snap the palette + sky canopy immediately).
   */
  const applyScenarioConditions = (conditions: { time: TimeOfDay; weather: WeatherMode }): void => {
    const weatherChanged = conditions.weather !== services.weather;
    const timeChanged = conditions.time !== services.targetTime;
    if (weatherChanged) mission.applyWeather(conditions.weather, true);
    if (timeChanged) applyTimeInternal(conditions.time, true);
    else if (weatherChanged) snapSkyFilter(conditions.time, conditions.weather);
  };

  const setCraftInternal = (craft: 'skiff' | 'quiet_launch'): void => {
    const save = persistence.save;
    if (craft === 'quiet_launch') save.quietLaunchUnlocked = true;
    save.activeCraft = craft;
    sim.boat.activeCraft = craft;
    render.boatRenderer.clearPreviewCosmetics();
    render.boatRenderer.setCraft(craft);
    ui.hud.syncSaveView(save);
    persistence.persistNow();
  };

  const applyImportedSave = (raw: string): { ok: boolean; error?: string } => {
    const parsed = parseSaveJson(raw);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!saveState(parsed.save)) {
      return { ok: false, error: 'Failed to persist save' };
    }
    persistence.cancelAndDispose();
    reloadPage();
    return { ok: true };
  };

  return {
    togglePanel: deps.onTogglePanel,
    setPickTeleportMode(enabled) {
      pickTeleportMode = enabled;
    },
    isPickTeleportMode: () => pickTeleportMode,

    setTime(t, instant = false) {
      applyTimeInternal(t, instant);
    },
    setWeather(w) {
      mission.applyWeather(w, true);
    },
    setDayCycle(enabled, pace) {
      services.setDayCycleEnabled(enabled);
      if (pace) services.setDiurnalPace(pace);
      ui.hud.syncSaveView(persistence.save);
    },
    advanceTimePhase() {
      const idx = TIME_ORDER.indexOf(services.targetTime);
      const next = TIME_ORDER[(idx + 1) % TIME_ORDER.length];
      mission.applyTimeOfDay(next, true);
    },
    triggerPhenomenon(id) {
      const resolved = resolvePhenomenonConditions(
        id as GlobalPhenomenonId,
        services.targetTime,
        services.weather,
      );
      if (!resolved) return;
      applyScenarioConditions(resolved);
      services.scenarioDirector.forceTrigger(id as GlobalPhenomenonId, { startActive: true });
    },
    triggerBiomeMoment(id) {
      const resolved = resolveBiomeMomentConditions(
        id as BiomeMomentId,
        services.targetTime,
        services.weather,
        true,
      );
      if (!resolved) return;
      // A biome moment belongs to its biome: travel there when the boat is elsewhere so the
      // forced moment is visible in the world instead of only updating director state.
      if (getBiomeAtWorld(sim.boat.x, sim.boat.z).id !== resolved.biomeId) {
        const target = targets.find((t) => t.id === `biome:${resolved.biomeId}`);
        if (target) teleportTo(target.x, target.z);
      }
      applyScenarioConditions(resolved.conditions);
      services.scenarioDirector.forceTrigger(id as BiomeMomentId, { startActive: true });
    },
    triggerStillnessEncounter(kind) {
      if (kind === 'golden_koi') sim.world.spawnGoldenKoi(sim.boat.x, sim.boat.z);
      else if (kind === 'drifting_wish')
        sim.world.spawnWishLantern(sim.boat.x + 70, sim.boat.z - 28);
      else if (kind === 'resting_dragonfly') {
        sim.world.triggerStillnessDragonfly(sim.boat.x, sim.boat.z, sim.boat.facingVisual);
      } else {
        render.boatRenderer.triggerGunwaleFrog();
      }
    },

    getTeleportTargets: () => targets,
    teleportTo,
    teleportToChunk(cx, cz) {
      if (!Number.isFinite(cx) || !Number.isFinite(cz)) return;
      teleportTo((Math.floor(cx) + 0.5) * CHUNK_SIZE, (Math.floor(cz) + 0.5) * CHUNK_SIZE);
    },
    teleportToNearestUnlitShrine() {
      let best: { x: number; z: number; dist: number } | null = null;
      for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
        for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
          if (sim.world.litSanctuaries.has(lanternKey(cx, cz))) continue;
          const pos = getChunkLanternWorldPos(cx, cz);
          const dist = toroidalDistance(sim.boat.x, sim.boat.z, pos.x, pos.z);
          if (!best || dist < best.dist) best = { x: pos.x, z: pos.z + 90, dist };
        }
      }
      if (!best) return false;
      teleportTo(best.x, best.z);
      return true;
    },

    getVars: () => varRegistry.vars,
    resetVarGroup: (g) => varRegistry.resetGroup(g),
    resetAllVars: () => varRegistry.resetAll(),
    exportOverridesJson: () => varRegistry.exportOverridesJson(),

    setPaused: (p) => pipeline.setPaused(p),
    stepOnce: () => pipeline.stepOnce(),
    setTimeScale: (s) => pipeline.setTimeScale(s),
    getOverlayFlags: () => ({ ...debugOverlay.flags }),
    setOverlayFlag<K extends keyof DevOverlayFlags>(key: K, enabled: boolean) {
      debugOverlay.flags[key] = enabled;
    },
    getTelemetry(): DevTelemetrySnapshot {
      const rawFps = render.app.ticker.FPS;
      const fps = Number.isFinite(rawFps) ? Math.round(rawFps) : 0;
      const rawFrameMs = render.app.ticker.deltaMS;
      const frameMs = Number.isFinite(rawFrameMs) && rawFrameMs > 0 ? rawFrameMs : 0;
      if (frameMs > 0) {
        recentFrameMs.push(frameMs);
        if (recentFrameMs.length > FRAME_SAMPLE_LIMIT) recentFrameMs.shift();
      }
      const sampleCount = recentFrameMs.length;
      const frameMsAvg =
        sampleCount > 0 ? recentFrameMs.reduce((a, b) => a + b, 0) / sampleCount : frameMs;
      const sorted = sampleCount > 0 ? [...recentFrameMs].sort((a, b) => a - b) : [frameMs];
      const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
      const frameMsP95 = sorted[p95Idx] ?? frameMs;
      const rendererType =
        render.app.renderer.type === RendererType.WEBGPU
          ? 'WebGPU'
          : render.app.renderer.type === RendererType.WEBGL
            ? 'WebGL2'
            : 'Unknown';
      const spotlight = services.scenarioDirector.getActiveSpotlight();
      return {
        fps,
        frameMsAvg: Number(frameMsAvg.toFixed(1)),
        frameMsP95: Number(frameMsP95.toFixed(1)),
        simSteps: pipeline.isPaused() ? 0 : 1,
        rendererType,
        boatX: Math.round(sim.boat.x),
        boatZ: Math.round(sim.boat.z),
        chunkX: Math.floor(sim.boat.x / CHUNK_SIZE),
        chunkZ: Math.floor(sim.boat.z / CHUNK_SIZE),
        speed: Number(Math.hypot(sim.boat.vx, sim.boat.vz).toFixed(1)),
        headingDeg: Math.round(((((sim.boat.heading * 180) / Math.PI) % 360) + 360) % 360),
        craft: sim.boat.activeCraft,
        activeBiomeId: sim.activeBiomeId,
        cameraZoom: Number(camera.zoom.toFixed(2)),
        activeChunks: sim.world.chunks.size,
        colliderCount: sim.world.getActiveIslands().length,
        timeOfDay: services.targetTime,
        weather: services.weather,
        dayCycleEnabled: services.dayCycleEnabled,
        diurnalPace: services.diurnalPace,
        paused: pipeline.isPaused(),
        timeScale: pipeline.getTimeScale(),
        scenarioPhase: services.scenarioDirector.getPhase(),
        activeSpotlight: spotlight ? spotlight.id : null,
      };
    },

    getToolFlags: () => ({ ...persistence.save.tools }),
    setToolUnlocked(toolKey, unlocked) {
      const tools = persistence.save.tools as unknown as Record<string, boolean>;
      if (Object.prototype.hasOwnProperty.call(tools, toolKey)) {
        tools[toolKey] = unlocked;
        ui.hud.syncUnlockedTools(persistence.save.tools, persistence.save.carriedWishLanterns);
        ui.hud.syncSaveView(persistence.save);
        persistence.persistNow();
      }
    },
    unlockAllTools() {
      const t = persistence.save.tools;
      t.waterBell = true;
      t.wishLanterns = true;
      t.journalCompass = true;
      t.fixedSundials = true;
      t.fixedWeatherVanes = true;
      t.portableClock = true;
      t.portableWeatherGlass = true;
      persistence.save.carriedWishLanterns = 3;
      ui.hud.syncUnlockedTools(t, 3);
      ui.hud.syncSaveView(persistence.save);
      persistence.persistNow();
    },
    refillWishLanterns() {
      persistence.save.carriedWishLanterns = 3;
      ui.hud.syncUnlockedTools(persistence.save.tools, 3);
      ui.hud.syncSaveView(persistence.save);
      persistence.persistNow();
    },
    lightNearestShrine() {
      let best: { cx: number; cz: number; dist: number } | null = null;
      for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
        for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
          if (sim.world.litSanctuaries.has(lanternKey(cx, cz))) continue;
          const pos = getChunkLanternWorldPos(cx, cz);
          const dist = toroidalDistance(sim.boat.x, sim.boat.z, pos.x, pos.z);
          if (!best || dist < best.dist) best = { cx, cz, dist };
        }
      }
      if (!best) return false;
      lightShrineCanonical(best.cx, best.cz);
      refreshSanctuaryHud();
      return true;
    },
    lightBiomeShrines() {
      const biome = getBiomeAtWorld(sim.boat.x, sim.boat.z);
      for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
        for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
          if (getBiomeAt(cx, cz).id !== biome.id) continue;
          lightShrineCanonical(cx, cz);
        }
      }
      refreshSanctuaryHud();
    },
    lightAllSanctuaries() {
      for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
        for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
          lightShrineCanonical(cx, cz);
        }
      }
      refreshSanctuaryHud();
    },
    revealFullChart() {
      const save = persistence.save;
      for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
        for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
          const key = `${cx},${cz}`;
          sim.world.discovered.add(key);
          if (!save.discoveredChunks.includes(key)) {
            save.discoveredChunks.push(key);
          }
          const biomeId = getBiomeAt(cx, cz).id;
          if (!save.discoveredBiomes.includes(biomeId)) {
            save.discoveredBiomes.push(biomeId);
          }
        }
      }
      ui.hud.syncSaveView(save);
      persistence.persistNow();
    },
    toggleQuietLaunchUnlock() {
      const save = persistence.save;
      const next = !save.quietLaunchUnlocked;
      save.quietLaunchUnlocked = next;
      if (
        !next &&
        (save.activeCraft === 'quiet_launch' || sim.boat.activeCraft === 'quiet_launch')
      ) {
        setCraftInternal('skiff');
        return;
      }
      ui.hud.syncSaveView(save);
      persistence.persistNow();
    },
    setCraft(craft) {
      if (craft !== 'skiff' && craft !== 'quiet_launch') return;
      setCraftInternal(craft);
    },
    exportSaveJson: () => {
      persistence.persistNow();
      return JSON.stringify(persistence.save, null, 2);
    },
    importSaveJson: applyImportedSave,
    saveQuickSlot(slot) {
      try {
        persistence.persistNow();
        window.sessionStorage.setItem(
          `${QUICK_SLOT_PREFIX}${slot}`,
          JSON.stringify(persistence.save),
        );
      } catch {
        // Ignore storage quota/access errors; quick slots are best-effort dev utilities.
      }
    },
    loadQuickSlot(slot) {
      let raw: string | null = null;
      try {
        raw = window.sessionStorage.getItem(`${QUICK_SLOT_PREFIX}${slot}`);
      } catch {
        return false;
      }
      if (!raw) return false;
      const parsed = parseSaveJson(raw);
      if (!parsed.ok) return false;
      if (!saveState(parsed.save)) return false;
      persistence.cancelAndDispose();
      reloadPage();
      return true;
    },
    resetToFreshRun1() {
      persistence.cancelAndDispose();
      resetSave();
      reloadPage();
    },
  };
}
