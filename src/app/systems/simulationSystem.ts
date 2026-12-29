import {
  getBiomeAtWorld,
  getBiomeCurrentAt,
  getBiomeDragAt,
  getChunkPierWorldPos,
  getNearestSundialPierWorldPos,
  toroidalDistance,
} from '@/content/biomes';
import { CHUNK_SIZE, rgbToHex } from '@/content/palettes';
import { addUnique } from '@/core/math';
import { getBiomeName, m } from '@/platform/i18n';
import { unlockJournalTab } from './journalUnlocks';
import type { MissionSystem } from './missionSystem';
import { collectOutpostPierCandidates, collectUnlitShrineCandidates } from './renderSystem';
import type {
  InputSlice,
  PersistenceSlice,
  RenderSlice,
  ServicesSlice,
  SimSlice,
  UiSlice,
} from './slices';
import { handleSimEvent } from './worldCallbacks';
import { isWellInsideChunk, resolveSmartGuidanceTarget } from './worldQueries';

const TUTORIAL_ROW_DISTANCE_M = 15;

/**
 * Fixed-step gameplay simulation: boating physics, bottle collection beat,
 * biome/mooring/wish-lantern rules, scenario direction, mission stepping and stats.
 */
export class SimulationSystem {
  private prevHeading: number;
  private prevHeronFlushed = false;
  private tutorialRowed: boolean;
  private lastReedPostStage = 0;
  private lanternUnlockPos: { x: number; z: number } | null = null;
  private readonly passedBoardwalkSpans = new Set<number>();
  private readonly wishLanternScratch: Array<{
    id: string;
    x: number;
    z: number;
    releasedX: number | undefined;
    releasedZ: number | undefined;
    hullTouched: boolean | undefined;
  }> = [];

  constructor(
    private readonly sim: SimSlice,
    private readonly input: InputSlice,
    private readonly ui: UiSlice,
    private readonly render: RenderSlice,
    private readonly services: ServicesSlice,
    private readonly persistence: PersistenceSlice,
    private readonly mission: MissionSystem,
  ) {
    this.prevHeading = sim.boat.heading;
    const save = persistence.save;
    this.tutorialRowed =
      save.stats.totalDistanceM >= TUTORIAL_ROW_DISTANCE_M ||
      save.tools.autoDrift ||
      save.tools.waterBell ||
      save.litSanctuaries.length > 0 ||
      save.onboardingReleased ||
      save.discoveredBiomes.length > 1;
  }

  /** Runs one deterministic `1/60 s` simulation step. */
  public step(dt: number): void {
    const { sim, input, ui, render, services, persistence, mission } = this;
    const save = persistence.save;
    const world = sim.world;
    const boat = sim.boat;
    const boatRenderer = render.boatRenderer;
    const vfx = render.vfx;
    const audio = services.audio;
    const hud = ui.hud;
    const scenarioDirector = services.scenarioDirector;
    const missionController = services.missionController;
    const physicsWorld = sim.physicsWorld;
    const palette = render.palette;

    const drainSimEvents = (): void => {
      world.sim.events.drain((event) =>
        handleSimEvent(services, sim, render, ui, persistence, mission, event),
      );
    };
    drainSimEvents();

    const simElapsed = sim.advanceClock(dt);
    sim.boatPose.capture(boat);
    world.advanceSimClock(simElapsed);
    drainSimEvents();
    sim.setBumpCooldown(Math.max(0, sim.bumpCooldown - dt));

    const bottlePickup = sim.bottlePickup;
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
    const nextTime = services.tickDayCycle(dt);
    if (nextTime) {
      mission.applyTimeOfDay(nextTime, true);
    }

    const { mx, mz, mag } = input.steering;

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
    const biomeCurrent = getBiomeCurrentAt(boat.x, boat.z, simElapsed);
    const biomeDrag = getBiomeDragAt(boat.x, boat.z);
    const nearestPier = world.getNearestMooringPier(boat.x, boat.z);
    const preSpeed = Math.hypot(boat.vx, boat.vz);
    const moored = Boolean(nearestPier?.inSlip && mag < 0.08 && !boat.autoDrift && preSpeed < 42);
    const wasMoored = sim.wasMoored;
    sim.setMoored(moored);

    if (moored && !wasMoored && nearestPier) {
      hud.setMooringStatus(nearestPier);
      persistence.persistNow();
    } else if (!moored && wasMoored) {
      hud.setMooringStatus(null);
      boatRenderer.clearPreviewCosmetics();
    }

    // Prevent instant 1 -> 3 refill when the first stillness lantern is collected beside a shrine/pier
    if (this.lanternUnlockPos) {
      if (
        save.carriedWishLanterns === 0 ||
        toroidalDistance(boat.x, boat.z, this.lanternUnlockPos.x, this.lanternUnlockPos.z) >= 160
      ) {
        this.lanternUnlockPos = null;
      }
    }

    // Finite Wish Lantern replenishment near any lit Shrine or Mooring Pier
    if (
      save.tools.wishLanterns &&
      save.carriedWishLanterns < 3 &&
      !this.lanternUnlockPos &&
      world.isNearLanternRefillPoint(boat.x, boat.z)
    ) {
      save.carriedWishLanterns = 3;
      hud.syncUnlockedTools(save.tools, 3);
      hud.pulseWishLanternRefill();
      audio.playLanternRefill(boat.x, boat.z);
      vfx.spawnRipple(boat.x, boat.z, 46, 1.4, 1.25, 0.72, rgbToHex(palette.lanternGlow));
      hud.showToolUnlockWhisper(m.hud_lanterns_refilled());
      persistence.persistNow();
    }

    // Fixed world instruments (sundial at Outpost Piers, weather-vane beside key Shrines)
    const nearbyWorldInstrument = world.getNearbyWorldInstrument(boat.x, boat.z);
    sim.setNearbyWorldInstrument(nearbyWorldInstrument);
    hud.setWorldInstrumentStatus(
      moored || !nearbyWorldInstrument
        ? null
        : {
            kind: nearbyWorldInstrument.kind,
            biomeId: nearbyWorldInstrument.biomeId,
          },
    );

    if (biome.id !== sim.activeBiomeId && isWellInsideChunk(boat.x, boat.z, 18)) {
      sim.setActiveBiome(biome.id);
      hud.showDiscovery(getBiomeName(biome.id));
      addUnique(save.discoveredBiomes, biome.id);
      // Crossing out of Lantern Cove for the first time earns the Sanctuary Chart
      // (fold-in ceremony), unless awakening the cove already granted it.
      let chartUnlocked = false;
      if (biome.id !== 'lantern_cove') {
        chartUnlocked = unlockJournalTab(save, 'chart');
        if (chartUnlocked) hud.markJournalTabUnlocked('chart');
      }
      mission.checkUnlocks();
      persistence.persistNow();
      if (chartUnlocked) {
        hud.syncSaveView(save);
        hud.openJournalReveal('chart', save);
      }
    }

    const windAngle = simElapsed * 0.11 + 0.35;
    const windVx = services.weather === 'breeze' ? Math.cos(windAngle) * 28 : 0;
    const windVz = services.weather === 'breeze' ? Math.sin(windAngle) * 18 : 0;

    // When Auto-Drift is active with no manual input, gently follow the active quest/firefly target.
    const guidanceTarget =
      boat.autoDrift && mag < 0.08 && !moored && !sim.bottlePickup
        ? resolveSmartGuidanceTarget({
            save,
            boatX: boat.x,
            boatZ: boat.z,
            firstShrine: sim.firstShrine,
            boathouse: getChunkPierWorldPos(0, 0),
            unlitShrines: collectUnlitShrineCandidates(world.sim),
            bottleTargets: sim.bottlePlacementMap,
            outpostPiers: collectOutpostPierCandidates(world.sim),
            fallbackSundialPier: getNearestSundialPierWorldPos(boat.x, boat.z),
          })
        : null;

    // Step boat biomechanics + tangential island avoidance + Rapier2D physics & lantern ritual
    boat.step(
      dt,
      simElapsed,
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
        onLanternTouchWater: (wx, wz, source) => {
          world.spawnWishLantern(wx, wz);
          vfx.spawnRipple(wx, wz, 48, 1.8, 1.4, 0.78, rgbToHex(palette.lanternGlow));
          if (source === 'manual') {
            save.carriedWishLanterns = Math.max(0, save.carriedWishLanterns - 1);
            hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
            audio.playChime(wx, wz, 5 + (ui.journal.wishLanterns % 4));
            scenarioDirector.notifyWishLanternReleased(services.targetTime, services.weather);
            ui.incrementJournal('wishLanterns');
            persistence.persistNow();
          } else {
            audio.playChime(wx, wz, 5);
          }
        },
        onLanternReclaimed: () => {
          if (!save.tools.wishLanterns) {
            save.tools.wishLanterns = true;
            save.carriedWishLanterns = 1;
            this.lanternUnlockPos = { x: boat.x, z: boat.z };
            hud.showToolUnlockWhisper(m.unlock_wish_lanterns());
          } else {
            save.carriedWishLanterns = Math.min(3, save.carriedWishLanterns + 1);
          }
          hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
          audio.playChime(boat.x, boat.z, 7);
          persistence.persistNow();
        },
        onBottleApproachArrived: (bottleId, side) => {
          boat.cancelBottleApproach();
          world.setHoveredBottle(null);
          render.setCursor('default');
          const anchor = world.beginDriftBottlePickupById(
            bottleId,
            boat.x,
            boat.z,
            boat.facingVisual,
          );
          if (!anchor) return;
          sim.setBottlePickup({
            id: bottleId,
            side,
            x: anchor.x,
            z: anchor.z,
            elapsed: 0,
            lifted: false,
            clinked: false,
            corked: false,
          });
          boat.vx *= 0.55;
          boat.vz *= 0.55;
          boat.body?.setLinvel({ x: boat.vx, y: boat.vz }, true);
          input.setClickTarget(null);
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
        moored: moored || sim.bottlePickup !== null,
        guidanceTarget,
      },
    );
    physicsWorld.timestep = dt;
    physicsWorld.step();

    const contact = boat.syncFromRapier();
    if (contact.bumped && sim.bumpCooldown <= 0) {
      vfx.spawnBladeSplash(
        boat.x,
        boat.z,
        -Math.cos(boat.heading),
        -Math.sin(boat.heading),
        7,
        1.1,
      );
      audio.playWoodBump(boat.x, boat.z, contact.impactSpeed / 90);
      sim.setBumpCooldown(0.45);
    }

    const speed = Math.hypot(boat.vx, boat.vz);
    scenarioDirector.tick(dt, {
      time: services.targetTime,
      weather: services.weather,
      biomeId: biome.id,
      speed,
      motorActive: boat.motorActive,
      steeringActive: mag > 0.08,
    });

    let headingDelta = boat.heading - this.prevHeading;
    while (headingDelta > Math.PI) headingDelta -= Math.PI * 2;
    while (headingDelta < -Math.PI) headingDelta += Math.PI * 2;
    this.prevHeading = boat.heading;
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
      if (heron.flushed && !this.prevHeronFlushed) {
        this.passedBoardwalkSpans.clear();
      }
      this.prevHeronFlushed = heron.flushed;
      for (let si = 0; si < heron.spans.length; si++) {
        if (this.passedBoardwalkSpans.has(si)) continue;
        const sp = heron.spans[si];
        if (toroidalDistance(boat.x, boat.z, sp.x, sp.z) <= 58) {
          this.passedBoardwalkSpans.add(si);
          const spanRes = missionController.onBoardwalkSpanPassed(save, si as 0 | 1 | 2, {
            activeCraft: boat.activeCraft,
            speed,
            heronWatching: heron.heronWatching,
          });
          mission.handleMissionResult(spanRes, boat.x, boat.z);
        }
      }
    } else {
      this.passedBoardwalkSpans.clear();
      this.prevHeronFlushed = false;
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
        time: services.targetTime,
        weather: services.weather,
        totalFrogsLeaped: ui.journal.frogsLeaped,
        nearbyProps,
        signatureProp: nearbyProps[0] ?? null,
        wishLanterns: this.fillWishLanternScratch(world.sim.wishLanterns.lanterns),
        targetLilyCluster,
      },
      dt,
    );
    world.setLotusTriangleLit(missionController.getLotusTriangleLit());
    const reedStage = missionController.getReedPostStage();
    if (reedStage !== this.lastReedPostStage) {
      this.lastReedPostStage = reedStage;
      hud.setReedPostStage(reedStage);
    }
    mission.handleMissionResult(stepRes, boat.x, boat.z);

    const stepDistM = (speed * dt) / 10;
    save.stats.totalDistanceM += stepDistM;
    if (
      !this.tutorialRowed &&
      (save.stats.totalDistanceM >= TUTORIAL_ROW_DISTANCE_M ||
        save.tools.autoDrift ||
        save.tools.waterBell ||
        save.litSanctuaries.length > 0 ||
        save.onboardingReleased)
    ) {
      this.tutorialRowed = true;
      hud.setTutorialRowed(true);
      hud.dismissFirstHint();
    }
    if (biome.id === 'silver_bend') {
      save.stats.silverBendDistanceM += stepDistM;
    }
    if (speed < 10 && !boat.motorActive) {
      save.stats.totalStillnessSec += dt;
    }
    if (services.weather === 'rain') {
      save.stats.rainRowingSec += dt;
    }

    drainSimEvents();
  }

  private fillWishLanternScratch(
    lanterns: readonly {
      id: number;
      x: number;
      z: number;
      releasedX?: number;
      releasedZ?: number;
      hullTouched?: boolean;
    }[],
  ) {
    this.wishLanternScratch.length = lanterns.length;
    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      let slot = this.wishLanternScratch[i];
      if (!slot) {
        slot = {
          id: '',
          x: 0,
          z: 0,
          releasedX: undefined,
          releasedZ: undefined,
          hullTouched: undefined,
        };
        this.wishLanternScratch[i] = slot;
      }
      slot.id = String(l.id);
      slot.x = l.x;
      slot.z = l.z;
      slot.releasedX = l.releasedX;
      slot.releasedZ = l.releasedZ;
      slot.hullTouched = l.hullTouched;
    }
    return this.wishLanternScratch;
  }
}
