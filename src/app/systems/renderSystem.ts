import {
  type BiomeId,
  getBiomeCurrentAt,
  getChunkPierWorldPos,
  getNearestSundialPierWorldPos,
  hasPierSundial,
  toroidalDeltaX,
  toroidalDeltaZ,
  toroidalDistance,
} from '@/content/biomes';
import {
  ISO_SQUASH,
  blendTheme,
  getDaylightFactor,
  rgbToHex,
  worldToIso,
} from '@/content/palettes';
import { type AtmosphereTuningOverrides, DEFAULT_ATMOSPHERE_TUNING } from '@/core/devTypes';
import { addUnique } from '@/core/math';
import { m } from '@/platform/i18n';
import { BOTTLE_HIT_RADIUS } from '@/platform/input';
import type {
  DebugColliderCircle,
  DebugOverlayLayer,
  DebugRadiusCircle,
} from '@/render/debug/debugOverlayLayer';
import type { WorldFrameInput } from '@/render/world/frameInput';
import type { WorldSim } from '@/sim/world/worldSim';
import type { CameraSystem } from './cameraSystem';
import type { MissionSystem } from './missionSystem';
import type {
  InputSlice,
  PersistenceSlice,
  RenderSlice,
  ServicesSlice,
  SimSlice,
  UiSlice,
} from './slices';
import { isSlackTideNow, resolveSmartGuidanceTarget } from './worldQueries';

/** Loads currently-streamed unlit shrines with their biome for guidance targeting. */
export function collectUnlitShrineCandidates(
  worldSim: WorldSim,
): { x: number; z: number; biomeId: BiomeId }[] {
  const out: { x: number; z: number; biomeId: BiomeId }[] = [];
  for (const ch of worldSim.chunkGameplay.values()) {
    if (!ch.lantern.lit) {
      out.push({ x: ch.lantern.x, z: ch.lantern.z, biomeId: ch.biomeId });
    }
  }
  return out;
}

/** Loads currently-streamed Outpost Pier positions that host a Stone Sundial. */
export function collectOutpostPierCandidates(worldSim: WorldSim): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (const ch of worldSim.chunkGameplay.values()) {
    if (ch.pier?.kind === 'outpost' && ch.pier.hasSundial) {
      out.push({ x: ch.pier.x, z: ch.pier.z });
    }
  }
  return out;
}

const SUNDIAL_UNLOCK_RADIUS = 460;

/**
 * Per-frame world/boat/VFX rendering stage: streams viewport chunks, blends themes,
 * draws world, boat, atmosphere, shaders and wakes, and moves the smooth camera.
 */
export class RenderSystem {
  private openingWhisperShown: boolean;
  private openingElapsedSec = 0;
  private debugOverlay?: DebugOverlayLayer;
  private atmosphereTuning?: AtmosphereTuningOverrides;

  constructor(
    private readonly renderSlice: RenderSlice,
    private readonly sim: SimSlice,
    private readonly services: ServicesSlice,
    private readonly ui: UiSlice,
    private readonly input: InputSlice,
    private readonly persistence: PersistenceSlice,
    private readonly camera: CameraSystem,
    private readonly mission: MissionSystem,
  ) {
    this.openingWhisperShown =
      persistence.save.tools.waterBell || persistence.save.litSanctuaries.length > 0;
  }

  /** Streams viewport-covered chunks and records discovered chunks. */
  public streamChunks(): void {
    const { world, boat, save, app, colliders } = {
      world: this.sim.world,
      boat: this.sim.boat,
      save: this.persistence.save,
      app: this.renderSlice.app,
      colliders: this.sim.colliders,
    };
    const camera = this.camera;
    world.ensureChunks(
      boat.x,
      boat.z,
      colliders,
      () => {
        for (const k of world.discovered) {
          addUnique(save.discoveredChunks, k);
        }
        this.persistence.persistNow();
      },
      {
        camX: camera.camXValue,
        camZ: camera.camZValue,
        viewW: app.screen.width,
        viewH: app.screen.height,
        zoom: Math.min(camera.zoom, camera.targetZoom),
      },
    );
  }

  /** Unlocks `tools.fixedSundials` only when the player approaches an actual Sundial pier. */
  private checkSundialPierDiscovery(): void {
    const save = this.persistence.save;
    if (save.tools.fixedSundials) return;
    const { boat, world } = this.sim;
    for (const ch of world.sim.chunkGameplay.values()) {
      if (
        ch.pier?.kind === 'outpost' &&
        ch.pier.hasSundial &&
        hasPierSundial(ch.cx, ch.cz) &&
        toroidalDistance(boat.x, boat.z, ch.pier.x, ch.pier.z) <= SUNDIAL_UNLOCK_RADIUS
      ) {
        this.mission.unlockTool('fixedSundials', m.unlock_sundial());
        return;
      }
    }
  }

  /** DEV-only hook: enables world-space debug overlay drawing and live atmosphere multipliers. */
  public attachDevTools(
    debugOverlay: DebugOverlayLayer,
    atmosphereTuning: AtmosphereTuningOverrides,
  ): void {
    this.debugOverlay = debugOverlay;
    this.atmosphereTuning = atmosphereTuning;
  }

  /** Runs one render frame; `alpha` is the fixed-step interpolation remainder. */
  public render(dt: number, alpha: number): void {
    const { renderSlice: render, sim, services, ui, input, persistence, camera } = this;
    const atmoTune = this.atmosphereTuning ?? DEFAULT_ATMOSPHERE_TUNING;
    const {
      app,
      save,
      world,
      boat,
      boatRenderer,
      vfx,
      atmosphere,
      waterFilter,
      skyFilter,
      audio,
      scenarioDirector,
      missionController,
      hud,
      palette,
      currentTheme,
      targetTheme,
      waterBackdrop,
      skyBackdrop,
      skyHeightPx,
      worldCallbacks,
    } = {
      app: render.app,
      save: persistence.save,
      world: sim.world,
      boat: sim.boat,
      boatRenderer: render.boatRenderer,
      vfx: render.vfx,
      atmosphere: render.atmosphere,
      waterFilter: render.waterFilter,
      skyFilter: render.skyFilter,
      audio: services.audio,
      scenarioDirector: services.scenarioDirector,
      missionController: services.missionController,
      hud: ui.hud,
      palette: render.palette,
      currentTheme: render.currentTheme,
      targetTheme: render.targetTheme,
      waterBackdrop: render.waterBackdrop,
      skyBackdrop: render.skyBackdrop,
      skyHeightPx: render.skyHeightPx,
      worldCallbacks: render.worldCallbacks,
    };
    const elapsed = render.advanceElapsed(dt);
    const pose = sim.boatPose.sample(boat, alpha);

    // Smooth atmospheric theme, water shader & vignette blend
    blendTheme(currentTheme, targetTheme, Math.min(1, dt * 2.2));
    app.renderer.background.color = rgbToHex(palette.water);
    // Only rewrite backdrop dimensions when the viewport actually changed; repeated identical
    // writes can churn pooled filter textures in PixiJS v8.
    if (waterBackdrop.width !== app.screen.width) waterBackdrop.width = app.screen.width;
    if (waterBackdrop.height !== app.screen.height) waterBackdrop.height = app.screen.height;
    // Legacy horizon sits at y = 22 +-12.8px; +3px headroom keeps the crest clip off the band edge.
    if (skyBackdrop.width !== app.screen.width) skyBackdrop.width = app.screen.width;
    if (skyBackdrop.height !== skyHeightPx) skyBackdrop.height = skyHeightPx;
    hud.updateVignette(
      currentTheme.atmosphere.vignetteTint,
      currentTheme.atmosphere.vignetteStrength * atmoTune.vignetteMul,
    );

    const biome = world.getBiomeAtBoat(boat.x, boat.z);
    const lens = scenarioDirector.getLensModifiers(services.targetTime, services.weather, biome.id);
    const waterAwakening = world.getWaterAwakeningRatio(biome.id);
    const daylight = getDaylightFactor(services.targetTime);

    // Stream viewport-aware toroidal pond chunks & update per-entity Z-sorted world + horizon line
    this.streamChunks();
    this.checkSundialPierDiscovery();

    const isSlackTide = isSlackTideNow(sim.simElapsed);
    const pulseBeatPhase = audio.getPulseBeatPhase();
    world.renderHorizonLine(
      elapsed,
      camera.unwrappedX,
      app.screen.width,
      palette,
      services.weather,
    );
    const worldFrameInput: WorldFrameInput = {
      time: { dt, nowSec: elapsed },
      boat: {
        x: pose.x,
        z: pose.z,
        vx: boat.vx,
        vz: boat.vz,
        facing: boat.facingVisual,
      },
      camera: {
        x: camera.camXValue,
        z: camera.camZValue,
        width: app.screen.width,
        height: app.screen.height,
        zoom: camera.zoom,
      },
      environment: {
        hoverWorld: input.hoverWorld,
        wake: vfx.wake,
        palette,
        lanternGlowMul:
          currentTheme.atmosphere.lanternGlowMul * lens.lanternRadiusMul * atmoTune.lanternGlowMul,
        fishVisibilityMul: lens.fishVisibilityMul,
        fishBreachFreqMul: lens.fishBreachFreqMul,
        motorActive: boat.motorActive,
      },
      options: {
        weather: services.weather,
        timeOfDay: services.targetTime,
        awakenedWaters: save.awakenedWaters,
        awakeningRatio: waterAwakening,
        showWeatherVanes: save.tools.fixedWeatherVanes,
        mooredPierActive: sim.moored,
        boathouseRestored: save.boathouseRestored,
        jadeClarity: lens.jadeClarity,
        isSlackTide,
        pulseBeatPhase,
        playerHull: boat.activeCraft === 'quiet_launch' ? 'launch' : 'skiff',
      },
    };
    world.updateAndRender(worldFrameInput, worldCallbacks);

    // Render editorial hand-inked skiff / Quiet Launch + rower + choreographed wish lantern
    const skinWarmth =
      boatRenderer.getActiveCraft() === 'skiff'
        ? (boatRenderer.getActiveBoatSkin().ambientWarmth ?? 0)
        : 0;
    const lanternWarmth = Math.max(world.getNearestLanternWarmth(pose.x, pose.z), skinWarmth);
    boatRenderer.setBowDragonfly(missionController.isBowDragonflyPerched());
    boatRenderer.render(boat, palette, elapsed, lanternWarmth, pose);

    // Update theme-specific atmospheric details & GPU water shader (using continuous unwrapped camera)
    // Dev tuning multipliers clone the live theme so base theme blending stays untouched.
    const tunedAtmosphere = this.atmosphereTuning
      ? {
          ...currentTheme.atmosphere,
          mistAlpha: currentTheme.atmosphere.mistAlpha * atmoTune.mistAlphaMul,
          starAlpha: currentTheme.atmosphere.starAlpha * atmoTune.starAlphaMul,
          lanternGlowMul: currentTheme.atmosphere.lanternGlowMul * atmoTune.lanternGlowMul,
        }
      : currentTheme.atmosphere;
    atmosphere.update(
      dt,
      elapsed,
      app.screen.width,
      app.screen.height,
      tunedAtmosphere,
      palette,
      services.weather,
      services.targetTime,
    );
    const tunedWater = this.atmosphereTuning
      ? {
          ...currentTheme.water,
          waveSpeed: currentTheme.water.waveSpeed * atmoTune.waveSpeedMul,
          waveScale: currentTheme.water.waveScale * atmoTune.waveScaleMul,
          causticStrength: currentTheme.water.causticStrength * atmoTune.causticMul,
          sheenIntensity: currentTheme.water.sheenIntensity * atmoTune.sheenMul,
        }
      : currentTheme.water;
    const guidanceTarget = resolveSmartGuidanceTarget({
      save,
      boatX: boat.x,
      boatZ: boat.z,
      firstShrine: sim.firstShrine,
      boathouse: getChunkPierWorldPos(0, 0),
      unlitShrines: collectUnlitShrineCandidates(sim.world.sim),
      bottleTargets: sim.bottlePlacementMap,
      outpostPiers: collectOutpostPierCandidates(sim.world.sim),
      fallbackSundialPier: getNearestSundialPierWorldPos(boat.x, boat.z),
    });
    const boatIsoRelCamX = pose.x - camera.camXValue;
    const boatIsoRelCamY = (pose.z - camera.camZValue) * ISO_SQUASH;
    let waterGuidance = {
      boatIsoRelCamX,
      boatIsoRelCamY,
      dirX: 1,
      dirZ: 0,
      targetDist: 0,
    };
    if (guidanceTarget) {
      const gdx = toroidalDeltaX(pose.x, guidanceTarget.x);
      const gdz = toroidalDeltaZ(pose.z, guidanceTarget.z);
      const gdist = Math.hypot(gdx, gdz);
      if (gdist > 1) {
        waterGuidance = {
          boatIsoRelCamX,
          boatIsoRelCamY,
          dirX: gdx / gdist,
          dirZ: gdz / gdist,
          targetDist: gdist,
        };
      }
    }
    const camIsoForShader = worldToIso(camera.unwrappedX, camera.unwrappedZ);
    waterFilter.update(
      elapsed,
      camIsoForShader.x,
      camIsoForShader.y,
      app.screen.width,
      app.screen.height,
      palette.water,
      palette.patchDark,
      tunedWater,
      camera.zoom,
      palette.skyHorizon,
      waterAwakening,
      services.weather,
      daylight,
      waterGuidance,
    );
    skyFilter.update(
      dt,
      elapsed,
      camera.unwrappedX,
      app.screen.width,
      skyHeightPx,
      services.targetTime,
      services.weather,
      waterAwakening,
      atmoTune.starAlphaMul,
    );

    // Calm Beat 1: Wait until the player has taken a stroke (+2.4s settle) or drifted 7.5s
    if (
      !this.openingWhisperShown &&
      !ui.splashActive &&
      !save.tools.waterBell &&
      save.litSanctuaries.length === 0
    ) {
      this.openingElapsedSec += dt;
      if (
        (input.playerHasRowed && this.openingElapsedSec >= 2.4) ||
        this.openingElapsedSec >= 7.5
      ) {
        this.openingWhisperShown = true;
        hud.showToolUnlockWhisper(m.hud_opening_pull_whisper(), 600);
      }
    }

    // guidanceTarget resolved above so the Water Bell arc, fireflies, and petals share one bearing.
    const fireflyAnchors = world.getFireflyAnchors(boat.x, boat.z);
    const speed = Math.hypot(boat.vx, boat.vz);
    const mag = input.steering.mag;
    const silentGlideAlpha = !boat.motorActive && mag < 0.08 && speed >= 6 && speed <= 48 ? 1 : 0;

    // Update crescent wake, ripples, spiral eddies, droplets, screen-space rain, fireflies & scenario spotlights
    vfx.updateAndRender(
      dt,
      elapsed,
      pose.x,
      pose.z,
      boat.vx,
      boat.vz,
      pose.heading,
      boat.surge,
      camera.camXValue,
      camera.camZValue,
      app.screen.width,
      app.screen.height,
      input.clickTarget,
      services.weather,
      palette,
      (rx, rz) => audio.playRaindropPlink(rx, rz),
      guidanceTarget,
      camera.zoom,
      services.targetTime,
      silentGlideAlpha,
      fireflyAnchors,
      {
        spotlight: scenarioDirector.getActiveSpotlight(),
        phase: scenarioDirector.getPhase(),
        phaseElapsed: scenarioDirector.getPhaseElapsed(),
      },
      world.getActiveIslands(),
    );

    // Smooth camera follow + continuous unwrapped delta tracking + smooth zoom (75%-200%)
    camera.update(dt, boat, pose);

    if (this.debugOverlay) {
      const overlayEnabled = this.debugOverlay.hasAnyEnabled();
      const activeChunks: { cx: number; cz: number; biomeId: string }[] = [];
      const colliders: DebugColliderCircle[] = [];
      const bottles: DebugRadiusCircle[] = [];
      const slips: DebugRadiusCircle[] = [];
      // Skip per-frame chunk/collider collection entirely while every overlay flag is off.
      if (overlayEnabled) {
        for (const ch of world.chunks.values()) {
          activeChunks.push({ cx: ch.cx, cz: ch.cz, biomeId: ch.biomeId });
          for (const isl of ch.islands) {
            colliders.push({ x: isl.x, z: isl.z, r: isl.r, kind: 'island' });
          }
          for (const col of ch.signatureProp?.colliders ?? []) {
            colliders.push({ x: col.x, z: col.z, r: col.r, kind: 'prop' });
          }
          colliders.push({ x: ch.lantern.x, z: ch.lantern.z, r: ch.lantern.r, kind: 'lantern' });
          if (ch.pier) {
            for (const col of ch.pier.colliders) {
              colliders.push({ x: col.x, z: col.z, r: col.r, kind: 'pier' });
            }
            slips.push({ x: ch.pier.slipX, z: ch.pier.slipZ, r: ch.pier.slipRadius });
          }
          if (ch.driftBottle) {
            bottles.push({ x: ch.driftBottle.x, z: ch.driftBottle.z, r: BOTTLE_HIT_RADIUS });
          }
        }
      }
      this.debugOverlay.draw({
        boatX: pose.x,
        boatZ: pose.z,
        boatVx: boat.vx,
        boatVz: boat.vz,
        heading: pose.heading,
        bladeX: boat.rig.worldBladeX,
        bladeZ: boat.rig.worldBladeZ,
        clickTarget: input.clickTarget,
        activeChunks,
        colliders,
        bottles,
        slips,
        sampleCurrent: (wx, wz) => getBiomeCurrentAt(wx, wz, sim.simElapsed),
      });
    }
  }
}
