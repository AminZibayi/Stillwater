import {
  getBiomeAtWorld,
  getBiomeCurrentAt,
  getBiomeDragAt,
  getChunkPierWorldPos,
  toroidalDistance,
} from '@/content/biomes';
import { CHUNK_SIZE, TIME_ORDER, rgbToHex } from '@/content/palettes';
import { DIURNAL_INTERVALS } from '@/content/scenarios';
import { addUnique } from '@/core/math';
import { getBiomeName, m } from '@/platform/i18n';
import type { GameContext } from './gameContext';
import type { InputSystem } from './inputSystem';
import type { MissionSystem } from './missionSystem';
import { handleSimEvent } from './worldCallbacks';
import { isWellInsideChunk } from './worldQueries';

/**
 * Fixed-step gameplay simulation: boating physics, bottle collection beat,
 * biome/mooring/wish-lantern rules, scenario direction, mission stepping and stats.
 */
export class SimulationSystem {
  private prevHeading: number;
  private prevHeronFlushed = false;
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
    private readonly ctx: GameContext,
    private readonly input: InputSystem,
    private readonly mission: MissionSystem,
  ) {
    this.prevHeading = ctx.boat.heading;
  }

  /** Runs one deterministic `1/60 s` simulation step. */
  public step(dt: number): void {
    const { ctx, mission } = this;
    const {
      save,
      world,
      boat,
      boatRenderer,
      vfx,
      audio,
      hud,
      scenarioDirector,
      missionController,
      physicsWorld,
      journal,
      palette,
    } = ctx;

    const drainSimEvents = (): void => {
      world.sim.events.drain((event) => handleSimEvent(ctx, mission, event));
    };
    drainSimEvents();

    ctx.simElapsed += dt;
    ctx.boatPose.capture(boat);
    world.advanceSimClock(ctx.simElapsed);
    drainSimEvents();
    ctx.bumpCooldown = Math.max(0, ctx.bumpCooldown - dt);

    if (ctx.bottlePickup) {
      // Gently damp residual boat drift during the pickup beat instead of hard-freezing velocity
      const pickup = ctx.bottlePickup;
      const damp = 0.86 ** (Math.min(dt, 0.05) * 60);
      boat.vx *= damp;
      boat.vz *= damp;
      boat.body?.setLinvel({ x: boat.vx, y: boat.vz }, true);
      pickup.elapsed = Math.min(0.85, pickup.elapsed + dt);
      boatRenderer.setPickupPose({
        active: true,
        side: pickup.side,
        progress: pickup.elapsed / 0.85,
      });
      if (pickup.elapsed >= 0.35 && !pickup.lifted) {
        pickup.lifted = true;
        vfx.spawnBottlePickupSplash(pickup.x, pickup.z);
        audio.playBottlePickupSequence(pickup.x, pickup.z, 'lift');
      }
      if (pickup.elapsed >= 0.48 && !pickup.clinked) {
        pickup.clinked = true;
        audio.playBottlePickupSequence(pickup.x, pickup.z, 'clink');
      }
      if (pickup.elapsed >= 0.72 && !pickup.corked) {
        pickup.corked = true;
        audio.playBottlePickupSequence(pickup.x, pickup.z, 'cork');
      }
    } else {
      boatRenderer.setPickupPose({ active: false, side: 'starboard', progress: 0 });
    }

    // Optional configurable natural day cycle (45s / 90s / 180s per mood)
    if (ctx.dayCycleEnabled) {
      ctx.dayCycleClock += dt;
      if (ctx.dayCycleClock >= DIURNAL_INTERVALS[ctx.diurnalPace]) {
        ctx.dayCycleClock = 0;
        const nextIdx = (TIME_ORDER.indexOf(ctx.targetTime) + 1) % TIME_ORDER.length;
        mission.applyTimeOfDay(TIME_ORDER[nextIdx], true);
      }
    }

    const { mx, mz, mag } = this.input.steering;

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
    const biomeCurrent = getBiomeCurrentAt(boat.x, boat.z, ctx.simElapsed);
    const biomeDrag = getBiomeDragAt(boat.x, boat.z);
    const nearestPier = world.getNearestMooringPier(boat.x, boat.z);
    const preSpeed = Math.hypot(boat.vx, boat.vz);
    const moored = Boolean(nearestPier?.inSlip && mag < 0.08 && !boat.autoDrift && preSpeed < 42);
    ctx.moored = moored;

    if (moored && !ctx.wasMoored && nearestPier) {
      hud.setMooringStatus(nearestPier);
      ctx.persistenceCoordinator.persistNow();
    } else if (!moored && ctx.wasMoored) {
      hud.setMooringStatus(null);
      boatRenderer.clearPreviewCosmetics();
    }
    ctx.wasMoored = moored;

    // Stage 3: Unlock Wish Lanterns when gliding back near Origin Boathouse after lighting a Shrine
    if (!save.tools.wishLanterns && save.litSanctuaries.length > 0) {
      const originPier = getChunkPierWorldPos(0, 0);
      if (toroidalDistance(boat.x, boat.z, originPier.x, originPier.z) <= 210) {
        mission.unlockTool('wishLanterns', m.unlock_wish_lanterns());
        if (save.bottlesFound.length === 0) {
          let targetBottle = ctx.bottlePlacementMap.get('bottle_01_flute');
          if (!targetBottle) {
            let bestDist = Number.POSITIVE_INFINITY;
            for (const candidate of ctx.bottlePlacementMap.values()) {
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
      ctx.persistenceCoordinator.persistNow();
    }

    // Fixed world instruments (sundial at Outpost Piers, weather-vane beside key Shrines)
    ctx.nearbyWorldInstrument = world.getNearbyWorldInstrument(boat.x, boat.z);
    hud.setWorldInstrumentStatus(
      moored || !ctx.nearbyWorldInstrument
        ? null
        : {
            kind: ctx.nearbyWorldInstrument.kind,
            biomeId: ctx.nearbyWorldInstrument.biomeId,
          },
    );

    if (biome.id !== ctx.activeBiomeId && isWellInsideChunk(boat.x, boat.z, 18)) {
      ctx.activeBiomeId = biome.id;
      hud.showDiscovery(getBiomeName(biome.id));
      addUnique(save.discoveredBiomes, biome.id);
      if (biome.id !== 'lantern_cove' && !save.tools.journalCompass) {
        mission.unlockTool('journalCompass', m.unlock_journal_compass());
      }
      mission.checkUnlocks();
      ctx.persistenceCoordinator.persistNow();
    }

    const windAngle = ctx.simElapsed * 0.11 + 0.35;
    const windVx = ctx.weather === 'breeze' ? Math.cos(windAngle) * 28 : 0;
    const windVz = ctx.weather === 'breeze' ? Math.sin(windAngle) * 18 : 0;

    // Step boat biomechanics + tangential island avoidance + Rapier2D physics & lantern ritual
    boat.step(
      dt,
      ctx.simElapsed,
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
          scenarioDirector.notifyWishLanternReleased(ctx.targetTime, ctx.weather);
          journal.wishLanterns++;
          hud.updateJournal(journal);
          ctx.persistenceCoordinator.persistNow();
        },
        onLanternReclaimed: () => {
          save.carriedWishLanterns = Math.min(3, save.carriedWishLanterns + 1);
          hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
          audio.playChime(boat.x, boat.z, 7);
          ctx.persistenceCoordinator.persistNow();
        },
        onBottleApproachArrived: (bottleId, side) => {
          boat.cancelBottleApproach();
          world.setHoveredBottle(null);
          ctx.app.canvas.style.cursor = 'default';
          const anchor = world.beginDriftBottlePickupById(
            bottleId,
            boat.x,
            boat.z,
            boat.facingVisual,
          );
          if (!anchor) return;
          ctx.bottlePickup = {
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
          ctx.clickTarget = null;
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
        moored: moored || ctx.bottlePickup !== null,
      },
    );
    physicsWorld.timestep = dt;
    physicsWorld.step();

    const contact = boat.syncFromRapier();
    if (contact.bumped && ctx.bumpCooldown <= 0) {
      vfx.spawnBladeSplash(
        boat.x,
        boat.z,
        -Math.cos(boat.heading),
        -Math.sin(boat.heading),
        7,
        1.1,
      );
      audio.playWoodBump(boat.x, boat.z, contact.impactSpeed / 90);
      ctx.bumpCooldown = 0.45;
    }

    const speed = Math.hypot(boat.vx, boat.vz);
    scenarioDirector.tick(dt, {
      time: ctx.targetTime,
      weather: ctx.weather,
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
        time: ctx.targetTime,
        weather: ctx.weather,
        totalFrogsLeaped: journal.frogsLeaped,
        nearbyProps,
        signatureProp: nearbyProps[0] ?? null,
        wishLanterns: this.fillWishLanternScratch(world.sim.wishLanterns.lanterns),
        targetLilyCluster,
      },
      dt,
    );
    world.setLotusTriangleLit(missionController.getLotusTriangleLit());
    mission.handleMissionResult(stepRes, boat.x, boat.z);

    const stepDistM = (speed * dt) / 10;
    save.stats.totalDistanceM += stepDistM;
    if (biome.id === 'silver_bend') {
      save.stats.silverBendDistanceM += stepDistM;
    }
    if (speed < 10 && !boat.motorActive) {
      save.stats.totalStillnessSec += dt;
    }
    if (ctx.weather === 'rain') {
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
