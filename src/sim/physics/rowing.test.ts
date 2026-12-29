import { TIME_ORDER, blendTheme, getThemeSpec, isoToWorld, worldToIso } from '@/content/palettes';
import { easeInOutCubic } from '@/core/math';
import alea from 'alea';
import { describe, expect, it } from 'vitest';
import {
  BOTTLE_APPROACH_SIDE_OFFSET,
  BoatSimulation,
  type IslandObstacle,
  applyIslandAvoidance,
  computeBottleApproachTarget,
  computeSteerVector,
  projBoat3D,
  projectTargetOutOfIslands,
  solveTwoBoneIK,
} from './rowingSim';

const noopCallbacks = {
  onCatch: () => {},
  onExit: () => {},
  onDriveEddy: () => {},
};

describe('Stillwater Rowing Kinematics, Projection, Avoidance & Rituals', () => {
  it('easeInOutCubic respects boundaries and symmetry', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(-0.4)).toBe(0);
    expect(easeInOutCubic(1.5)).toBe(1);
  });

  it('projBoat3D uses 0.52 lateral squash matching original 2.5D silhouette', () => {
    const p = projBoat3D({ x: 10, y: 20, z: 0 }, 0);
    expect(p.x).toBe(10);
    expect(p.y).toBeCloseTo(20 * 0.52, 5);
  });

  it('worldToIso and isoToWorld round-trip accurately', () => {
    const iso = worldToIso(340, -210);
    const back = isoToWorld(iso.x, iso.y);
    expect(back.x).toBeCloseTo(340, 5);
    expect(back.z).toBeCloseTo(-210, 5);
  });

  it('computeSteerVector handles persistent click-to-steer arrival and direction', () => {
    const moving = computeSteerVector(0, 0, 100, 0, 28);
    expect(moving.arrived).toBe(false);
    expect(moving.mx).toBeCloseTo(1, 5);
    expect(moving.mz).toBeCloseTo(0, 5);
    expect(moving.mag).toBeGreaterThan(0.5);

    const arrived = computeSteerVector(90, 0, 100, 0, 28);
    expect(arrived.arrived).toBe(true);
    expect(arrived.mag).toBe(0);
  });

  it('alea PRNG produces deterministic chunk sequences', () => {
    const a = alea('chunk:1,-2');
    const b = alea('chunk:1,-2');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('solveTwoBoneIK preserves upper-arm and forearm bone lengths', () => {
    const sh = { x: 0, y: 0 };
    const hand = { x: 18, y: 6 };
    const l1 = 14.2;
    const l2 = 13.8;
    const elbow = solveTwoBoneIK(sh, hand, l1, l2, 1);

    expect(Math.hypot(elbow.x - sh.x, elbow.y - sh.y)).toBeCloseTo(l1, 3);
    expect(Math.hypot(hand.x - elbow.x, hand.y - elbow.y)).toBeCloseTo(l2, 3);
  });

  it('anchors the oar fulcrum to the gunwale oarlock and computes waterline hit', () => {
    const boat = new BoatSimulation();
    boat.strokeWeight = 1;
    boat.strokeSide = 1;

    boat.strokeT = 0.32;
    const driveRig = boat.computePaddleRig3D();
    expect(driveRig.phase).toBe('drive');
    expect(driveRig.inWater).toBe(true);
    expect(driveRig.fulcrum.x).toBeCloseTo(3, 5);
    expect(driveRig.fulcrum.y).toBeCloseTo(11.2, 5);
    expect(driveRig.waterHit).not.toBeNull();
    expect(driveRig.waterHit?.z).toBe(0);

    boat.strokeT = 0.76;
    const recRig = boat.computePaddleRig3D();
    expect(recRig.phase).toBe('recovery');
    expect(recRig.inWater).toBe(false);
    expect(recRig.feather).toBe(1);
    expect(recRig.waterHit).toBeNull();
  });

  it('accelerates during drive impulses, decelerates via drag during recovery, and alternates sides', () => {
    const boat = new BoatSimulation();
    boat.vx = 10;
    boat.vz = 0;
    boat.strokeT = 0.25;
    boat.strokeSide = 1;

    const speedBeforeDrive = Math.hypot(boat.vx, boat.vz);
    for (let i = 0; i < 8; i++) {
      boat.step(0.02, i * 0.02, 1, 0, 1, noopCallbacks);
    }
    const speedAfterDrive = Math.hypot(boat.vx, boat.vz);
    expect(speedAfterDrive).toBeGreaterThan(speedBeforeDrive);

    boat.strokeT = 0.72;
    const speedBeforeGlide = Math.hypot(boat.vx, boat.vz);
    for (let i = 0; i < 8; i++) {
      boat.step(0.02, 0.5 + i * 0.02, 1, 0, 1, noopCallbacks);
    }
    const speedAfterGlide = Math.hypot(boat.vx, boat.vz);
    expect(speedAfterGlide).toBeLessThan(speedBeforeGlide);

    const initialSide = boat.strokeSide;
    boat.strokeT = 0.98;
    boat.step(0.05, 1.0, 1, 0, 1, noopCallbacks);
    expect(boat.strokeSide).toBe(-initialSide);
  });

  it('projects click targets out of islands onto safe nearby water', () => {
    const islands: IslandObstacle[] = [{ x: 200, z: 100, r: 55 }];
    const projected = projectTargetOutOfIslands(210, 105, islands, 52);
    expect(Math.hypot(projected.x - 200, projected.z - 100)).toBeGreaterThanOrEqual(55 + 52 - 0.1);

    const openWater = projectTargetOutOfIslands(500, 500, islands, 52);
    expect(openWater).toEqual({ x: 500, z: 500 });
  });

  it('supports independent boat tuning overrides and finite noclip state', () => {
    const boat = new BoatSimulation();
    boat.tuning = { ...boat.tuning, maxSpeedMul: 2.5, turnMul: 0.25, noclip: true };
    expect(boat.tuning.maxSpeedMul).toBe(2.5);
    expect(boat.tuning.turnMul).toBe(0.25);
    expect(boat.tuning.noclip).toBe(true);

    boat.teleport(200, 100);
    boat.step(0.016, 1, 0, 0, 0, noopCallbacks, [{ x: 200, z: 100, r: 55 }]);
    boat.teleport(200, 100);

    boat.tuning.noclip = false;
    boat.step(0.016, 2, 0, 0, 0, noopCallbacks, [{ x: 200, z: 100, r: 55 }]);
    expect(Math.hypot(boat.x - 200, boat.z - 100)).toBeGreaterThanOrEqual(55 + 52 - 0.1);
    expect(Number.isFinite(boat.x)).toBe(true);
    expect(Number.isFinite(boat.z)).toBe(true);
  });

  it('allows close north/south shrine clearance and avoids stretching only in its contour', () => {
    const shrine: IslandObstacle[] = [{ x: 0, z: 0, r: 11, rx: 12, rz: 9.5 }];
    const northTarget = projectTargetOutOfIslands(0, -28, shrine);
    expect(northTarget).toEqual({ x: 0, z: -28 });

    const clamped = projectTargetOutOfIslands(0, -5, shrine);
    expect(Math.abs(clamped.z)).toBeCloseTo(9.5 + 11 + 6, 1);

    const reedIsland: IslandObstacle[] = [{ x: 100, z: 0, r: 70, rx: 100, rz: 48 }];
    const steered = applyIslandAvoidance(0, -72, 1, 0, reedIsland);
    expect(steered.mx).toBeGreaterThan(0.98);
  });

  it('smoothly deflects steering tangentially around approaching islands', () => {
    const islands: IslandObstacle[] = [{ x: 100, z: 0, r: 50 }];
    // Boat heading straight east toward the island center with slight +z offset
    const steered = applyIslandAvoidance(10, 6, 1, 0, islands);
    expect(Math.hypot(steered.mx, steered.mz)).toBeCloseTo(1, 3);
    // Should deflect laterally (+z) around the obstacle instead of ramming straight into it
    expect(steered.mz).toBeGreaterThan(0.15);
  });

  it('executes choreographed wish lantern retrieve -> kindle -> lower -> water release and reclaim', () => {
    const boat = new BoatSimulation();
    let releasedAt: { x: number; z: number } | null = null;
    let releasedSource: string | null = null;
    let reclaimed = false;

    expect(boat.startLanternRelease()).toBe(true);
    expect(boat.lanternChoreo.stage).toBe('retrieve');
    expect(boat.lanternChoreo.source).toBe('manual');

    // Step through retrieve -> kindle -> lower -> idle
    for (let i = 0; i < 90; i++) {
      boat.step(0.02, i * 0.02, 0, 0, 0, {
        ...noopCallbacks,
        onLanternTouchWater: (wx, wz, source) => {
          releasedAt = { x: wx, z: wz };
          releasedSource = source;
        },
        onLanternReclaimed: () => {
          reclaimed = true;
        },
      });
    }

    expect(releasedAt).not.toBeNull();
    expect(releasedSource).toBe('manual');
    expect(boat.lanternChoreo.stage).toBe('idle');

    // Stillness encounter release propagates 'stillness' source and resets to 'manual'
    releasedAt = null;
    releasedSource = null;
    expect(boat.startLanternRelease('stillness')).toBe(true);
    expect(boat.lanternChoreo.source).toBe('stillness');
    for (let i = 0; i < 90; i++) {
      boat.step(0.02, 2 + i * 0.02, 0, 0, 0, {
        ...noopCallbacks,
        onLanternTouchWater: (wx, wz, source) => {
          releasedAt = { x: wx, z: wz };
          releasedSource = source;
        },
      });
    }
    expect(releasedAt).not.toBeNull();
    expect(releasedSource).toBe('stillness');
    expect(boat.lanternChoreo.stage).toBe('idle');
    expect(boat.lanternChoreo.source).toBe('manual');

    // Now test reclaim choreography
    expect(boat.startLanternReclaim(30, 10)).toBe(true);
    expect(boat.lanternChoreo.stage).toBe('reclaim');

    for (let i = 0; i < 50; i++) {
      boat.step(0.02, 4 + i * 0.02, 0, 0, 0, {
        ...noopCallbacks,
        onLanternReclaimed: () => {
          reclaimed = true;
        },
      });
    }

    expect(reclaimed).toBe(true);
    expect(boat.lanternChoreo.stage).toBe('idle');
  });

  it('keeps all 4 themes and blends shader/atmosphere floats smoothly', () => {
    expect(TIME_ORDER).toEqual(['dawn', 'jade', 'dusk', 'midnight']);

    const midnight = getThemeSpec('midnight');
    const dawn = getThemeSpec('dawn');

    const blended = getThemeSpec('midnight');
    blendTheme(blended, dawn, 0.5);
    expect(blended.water.waveSpeed).toBeGreaterThan(midnight.water.waveSpeed);
    expect(blended.atmosphere.mistAlpha).toBeGreaterThan(midnight.atmosphere.mistAlpha);
    expect(blended.atmosphere.starAlpha).toBeLessThan(midnight.atmosphere.starAlpha);
  });

  it('applies biome water current drift when unmoored', () => {
    const boat = new BoatSimulation();
    boat.autoDrift = false;
    boat.vx = 0;
    boat.vz = 0;

    for (let i = 0; i < 20; i++) {
      boat.step(0.05, i * 0.05, 0, 0, 0, noopCallbacks, [], {
        currentVx: 20,
        currentVz: -10,
      });
    }

    expect(boat.vx).toBeGreaterThan(2);
    expect(boat.vz).toBeLessThan(-1);
    expect(boat.x).toBeGreaterThan(0);
    expect(boat.z).toBeLessThan(0);
  });

  it('applies Quiet Marsh dragMul (1.20) to decelerate faster than standard water', () => {
    const normalBoat = new BoatSimulation();
    normalBoat.autoDrift = false;
    normalBoat.vx = 60;
    normalBoat.vz = 0;

    const marshBoat = new BoatSimulation();
    marshBoat.autoDrift = false;
    marshBoat.vx = 60;
    marshBoat.vz = 0;

    for (let i = 0; i < 15; i++) {
      normalBoat.step(0.03, i * 0.03, 0, 0, 0, noopCallbacks, [], {
        currentVx: 0,
        currentVz: 0,
        dragMul: 1.0,
      });
      marshBoat.step(0.03, i * 0.03, 0, 0, 0, noopCallbacks, [], {
        currentVx: 0,
        currentVz: 0,
        dragMul: 1.2,
      });
    }

    expect(marshBoat.vx).toBeLessThan(normalBoat.vx);
  });

  it('damps slip velocity, heave, and roll when moored while allowing immediate row-out', () => {
    const boat = new BoatSimulation();
    boat.autoDrift = true;
    boat.vx = 25;
    boat.vz = 10;
    boat.heave = 4;
    boat.roll = 0.08;

    for (let i = 0; i < 25; i++) {
      boat.step(0.04, i * 0.04, 0, 0, 0, noopCallbacks, [], {
        currentVx: 22,
        currentVz: 15,
        moored: true,
      });
    }

    expect(Math.hypot(boat.vx, boat.vz)).toBeLessThan(0.5);
    expect(Math.abs(boat.heave)).toBeLessThan(0.2);
    expect(Math.abs(boat.roll)).toBeLessThan(0.01);

    // Any key/click input immediately rows out even if moored flag was still true on that tick
    boat.strokeT = 0.25;
    for (let i = 0; i < 10; i++) {
      boat.step(0.02, 1 + i * 0.02, 1, 0, 1, noopCallbacks, [], {
        currentVx: 0,
        currentVz: 0,
        moored: true,
      });
    }
    expect(boat.vx).toBeGreaterThan(5);
  });

  it('Quiet Launch reaches 1.6x-1.95x manual skiff speed after ~4s and overcomes 25 u/s head-current', () => {
    const skiff = new BoatSimulation();
    skiff.autoDrift = false;
    skiff.activeCraft = 'skiff';

    const launch = new BoatSimulation();
    launch.autoDrift = false;
    launch.activeCraft = 'quiet_launch';

    const dt = 0.02;
    // Step ~3.9s (end of manual skiff drive stroke) to compare steady Quiet Launch vs manual skiff
    for (let i = 0; i < 195; i++) {
      skiff.step(dt, i * dt, 1, 0, 1, noopCallbacks);
      launch.step(dt, i * dt, 1, 0, 1, noopCallbacks);
    }

    const skiffSpeed = Math.hypot(skiff.vx, skiff.vz);
    const launchSpeed = Math.hypot(launch.vx, launch.vz);
    const ratio = launchSpeed / skiffSpeed;
    expect(ratio).toBeGreaterThanOrEqual(1.6);
    expect(ratio).toBeLessThanOrEqual(1.95);
    expect(launch.motorActive).toBe(true);

    // Confirm Quiet Launch comfortably overcomes a 25 u/s opposing river current
    const againstCurrent = new BoatSimulation();
    againstCurrent.autoDrift = false;
    againstCurrent.activeCraft = 'quiet_launch';
    for (let i = 0; i < 150; i++) {
      againstCurrent.step(dt, i * dt, 1, 0, 1, noopCallbacks, [], {
        currentVx: -25,
        currentVz: 0,
      });
    }
    expect(againstCurrent.vx).toBeGreaterThan(130);
  });

  it('drops motorActive quickly on throttle release and coasts farther/faster than skiff', () => {
    const launch = new BoatSimulation();
    launch.autoDrift = false;
    launch.activeCraft = 'quiet_launch';

    const dt = 0.02;
    for (let i = 0; i < 80; i++) {
      launch.step(dt, i * dt, 1, 0, 1, noopCallbacks);
    }
    expect(launch.motorActive).toBe(true);
    expect(launch.motorThrottle).toBeGreaterThan(0.9);

    // Release throttle and verify motorActive drops off quickly
    for (let i = 0; i < 25; i++) {
      launch.step(dt, 2 + i * dt, 0, 0, 0, noopCallbacks);
    }
    expect(launch.motorActive).toBe(false);

    // Compare pure glassy coasting from identical initial speed with throttle already off
    const coastLaunch = new BoatSimulation();
    coastLaunch.autoDrift = false;
    coastLaunch.activeCraft = 'quiet_launch';
    coastLaunch.motorThrottle = 0;
    coastLaunch.vx = 120;
    coastLaunch.vz = 0;

    const coastSkiff = new BoatSimulation();
    coastSkiff.autoDrift = false;
    coastSkiff.activeCraft = 'skiff';
    coastSkiff.vx = 120;
    coastSkiff.vz = 0;

    for (let i = 0; i < 75; i++) {
      coastLaunch.step(dt, i * dt, 0, 0, 0, noopCallbacks);
      coastSkiff.step(dt, i * dt, 0, 0, 0, noopCallbacks);
    }

    expect(coastLaunch.x).toBeGreaterThan(coastSkiff.x);
    expect(Math.hypot(coastLaunch.vx, coastLaunch.vz)).toBeGreaterThan(
      Math.hypot(coastSkiff.vx, coastSkiff.vz),
    );
  });

  it('fires zero oar catch/exit/eddy callbacks in quiet_launch while emitting onPropWash under throttle', () => {
    const boat = new BoatSimulation();
    boat.autoDrift = false;
    boat.activeCraft = 'quiet_launch';

    let catches = 0;
    let exits = 0;
    let eddies = 0;
    const propWashes: Array<{
      wx: number;
      wz: number;
      dirX: number;
      dirZ: number;
      throttle: number;
    }> = [];

    const callbacks = {
      onCatch: () => {
        catches++;
      },
      onExit: () => {
        exits++;
      },
      onDriveEddy: () => {
        eddies++;
      },
      onPropWash: (wx: number, wz: number, dirX: number, dirZ: number, throttle: number) => {
        propWashes.push({ wx, wz, dirX, dirZ, throttle });
      },
    };

    const dt = 0.02;
    for (let i = 0; i < 100; i++) {
      boat.step(dt, i * dt, 1, 0, 1, callbacks);
    }

    expect(catches).toBe(0);
    expect(exits).toBe(0);
    expect(eddies).toBe(0);
    expect(propWashes.length).toBeGreaterThan(10);
    expect(propWashes[0].dirX).toBeCloseTo(-1, 3);
    expect(propWashes[0].dirZ).toBeCloseTo(0, 3);
    expect(propWashes[0].throttle).toBeGreaterThan(0.15);

    // Steering deflects rudderAngle and coasting relaxes it back toward 0
    boat.step(dt, 2.02, 0, 1, 1, callbacks);
    expect(boat.rudderAngle).toBeGreaterThan(0.05);
    for (let i = 0; i < 60; i++) {
      boat.step(dt, 2.1 + i * dt, 0, 0, 0, callbacks);
    }
    expect(Math.abs(boat.rudderAngle)).toBeLessThan(0.05);
  });

  it('damps Quiet Launch motorThrottle cleanly to 0 when moored', () => {
    const boat = new BoatSimulation();
    boat.autoDrift = false;
    boat.activeCraft = 'quiet_launch';
    boat.motorThrottle = 0.9;
    boat.vx = 80;
    boat.vz = 0;

    const dt = 0.02;
    for (let i = 0; i < 75; i++) {
      boat.step(dt, i * dt, 1, 0, 1, noopCallbacks, [], {
        currentVx: 0,
        currentVz: 0,
        moored: true,
      });
    }

    expect(boat.motorThrottle).toBe(0);
    expect(boat.motorActive).toBe(false);

    // Idle while moored also damps slip velocity cleanly
    for (let i = 0; i < 50; i++) {
      boat.step(dt, 2 + i * dt, 0, 0, 0, noopCallbacks, [], {
        currentVx: 10,
        currentVz: 10,
        moored: true,
      });
    }
    expect(Math.hypot(boat.vx, boat.vz)).toBeLessThan(0.5);
  });

  it('places a drift-bottle dock point on the nearer gunwale 32px beside the bottle', () => {
    const starboard = computeBottleApproachTarget(0, 0, 1, 300, 80);
    expect(starboard.side).toBe('starboard');
    expect(Math.hypot(starboard.targetX - 300, starboard.targetZ - 80)).toBeCloseTo(
      BOTTLE_APPROACH_SIDE_OFFSET,
      4,
    );
    // Starboard stop point sits north of the bottle so the bottle ends up south (right) of an eastbound boat
    expect(starboard.targetZ).toBeLessThan(80);

    const port = computeBottleApproachTarget(0, 0, 1, 300, -80);
    expect(port.side).toBe('port');
    expect(port.targetZ).toBeGreaterThan(-80);

    // Facing west mirrors port/starboard so the bottle stays on the nearer gunwale
    expect(computeBottleApproachTarget(0, 0, -1, -300, 80).side).toBe('port');
    expect(computeBottleApproachTarget(0, 0, -1, -300, -80).side).toBe('starboard');
  });

  it('flips the bottle dock point to the opposite gunwale when an island blocks it', () => {
    const base = computeBottleApproachTarget(0, 0, 1, 300, 60);
    expect(base.side).toBe('starboard');
    const blockingIsland: IslandObstacle[] = [{ x: base.targetX, z: base.targetZ, r: 18 }];
    const flipped = computeBottleApproachTarget(0, 0, 1, 300, 60, blockingIsland);
    expect(flipped.side).toBe('port');
    expect(flipped.targetZ).toBeGreaterThan(60);
    expect(Math.hypot(flipped.targetX - 300, flipped.targetZ - 60)).toBeCloseTo(
      BOTTLE_APPROACH_SIDE_OFFSET,
      4,
    );
  });

  it('rows with real alternating stroke phases, glides and fires arrival once at the side offset', () => {
    const boat = new BoatSimulation();
    boat.autoDrift = false;
    boat.x = 0;
    boat.z = 0;
    boat.vx = 0;
    boat.vz = 0;
    boat.facing = 1;

    let arrivals = 0;
    let arrivedId = '';
    let driveFrames = 0;
    let sawGliding = false;
    const bottle = { id: 'bottle_test', x: 240, z: 60 };
    expect(boat.startBottleApproach(bottle)).toBe(true);
    expect(boat.bottleApproach.phase).toBe('rowing');

    const dt = 0.02;
    for (let i = 0; i < 700 && boat.bottleApproach.phase !== 'arrived'; i++) {
      if (boat.bottleApproach.phase === 'gliding') sawGliding = true;
      boat.step(dt, i * dt, 0, 0, 0, {
        ...noopCallbacks,
        onBottleApproachArrived: (id, side) => {
          arrivals++;
          arrivedId = id;
          expect(side).toBe('starboard');
        },
      });
      if (boat.rig.phase === 'drive') driveFrames++;
    }

    expect(boat.bottleApproach.phase).toBe('arrived');
    expect(sawGliding).toBe(true);
    expect(driveFrames).toBeGreaterThan(10);
    expect(arrivals).toBe(1);
    expect(arrivedId).toBe('bottle_test');
    expect(
      Math.hypot(boat.x - boat.bottleApproach.targetX, boat.z - boat.bottleApproach.targetZ),
    ).toBeLessThanOrEqual(26);
    expect(Math.hypot(boat.vx, boat.vz)).toBeLessThan(18);

    // Arrival callback never repeats on subsequent frames
    boat.step(dt, 20, 0, 0, 0, {
      ...noopCallbacks,
      onBottleApproachArrived: () => {
        arrivals++;
      },
    });
    expect(arrivals).toBe(1);
  });

  it('cancels approach instantly on manual override and bails out after timeout', () => {
    const boat = new BoatSimulation();
    boat.autoDrift = false;
    boat.vx = 0;
    boat.vz = 0;
    expect(boat.startBottleApproach({ id: 'x', x: 200, z: 80 })).toBe(true);
    boat.step(0.02, 0, 0, 0, 0, noopCallbacks);
    const vxBefore = boat.vx;
    const vzBefore = boat.vz;
    boat.cancelBottleApproach();
    expect(boat.bottleApproach.phase).toBe('idle');
    expect(boat.vx).toBe(vxBefore);
    expect(boat.vz).toBe(vzBefore);

    // Manual steering immediately takes over on the next frame
    for (let i = 0; i < 10; i++) {
      boat.step(0.02, 0.02 + i * 0.02, 0, 1, 1, noopCallbacks);
    }
    expect(boat.vz).toBeGreaterThan(vzBefore);

    expect(boat.startBottleApproach({ id: 'y', x: 200, z: 80 })).toBe(true);
    boat.bottleApproach.timeoutSec = 0.01;
    boat.step(0.02, 1, 0, 0, 0, noopCallbacks);
    expect(boat.bottleApproach.phase).toBe('idle');
  });

  it('triggers immediate arrival for proximity-assist clicks beside a slow bottle', () => {
    const boat = new BoatSimulation();
    boat.autoDrift = false;
    boat.x = 0;
    boat.z = 0;
    boat.vx = 5;
    boat.vz = 0;
    const arrivals: string[] = [];
    expect(boat.startBottleApproach({ id: 'near', x: 30, z: 0 })).toBe(true);
    expect(boat.bottleApproach.phase).toBe('arrived');
    boat.step(0.02, 0, 0, 0, 0, {
      ...noopCallbacks,
      onBottleApproachArrived: (id) => arrivals.push(id),
    });
    expect(arrivals).toEqual(['near']);
  });

  it('scales down current and wind drift under Quiet Launch motor thrust vs Skiff', () => {
    const skiff = new BoatSimulation();
    skiff.autoDrift = false;
    skiff.activeCraft = 'skiff';
    skiff.vx = 0;
    skiff.vz = 0;

    const launch = new BoatSimulation();
    launch.autoDrift = false;
    launch.activeCraft = 'quiet_launch';
    launch.motorThrottle = 0.8;
    launch.vx = 0;
    launch.vz = 0;

    // Cross-current and cross-wind so we isolate lateral drift independently of forward thrust
    const env = { currentVx: 0, currentVz: 25, windVx: 0, windVz: 20 };
    const dt = 0.02;
    for (let i = 0; i < 20; i++) {
      skiff.step(dt, i * dt, 1, 0, 1, noopCallbacks, [], env);
      launch.step(dt, i * dt, 1, 0, 1, noopCallbacks, [], env);
    }

    expect(launch.vz).toBeGreaterThan(0);
    expect(skiff.vz).toBeGreaterThan(launch.vz * 3);
  });

  it('exposes lastSteeringInputMag, smoothed lastTurnRate, and isActivelyThrusting telemetry', () => {
    const skiff = new BoatSimulation();
    skiff.autoDrift = false;
    skiff.activeCraft = 'skiff';
    skiff.strokeT = 0.25; // drive phase

    skiff.step(0.02, 0, 0, 1, 0.75, noopCallbacks);
    expect(skiff.lastSteeringInputMag).toBeCloseTo(0.75, 4);
    expect(skiff.lastTurnRate).toBeGreaterThan(0);
    expect(skiff.isActivelyThrusting).toBe(true);

    // Recovery phase -> not actively thrusting
    skiff.strokeT = 0.72;
    skiff.step(0.02, 0.02, 0, 1, 0.5, noopCallbacks);
    expect(skiff.isActivelyThrusting).toBe(false);
    expect(skiff.lastSteeringInputMag).toBeCloseTo(0.5, 4);

    // Quiet Launch under throttle -> actively thrusting
    const launch = new BoatSimulation();
    launch.autoDrift = false;
    launch.activeCraft = 'quiet_launch';
    for (let i = 0; i < 15; i++) {
      launch.step(0.02, i * 0.02, 1, 0, 1, noopCallbacks);
    }
    expect(launch.isActivelyThrusting).toBe(true);
    expect(launch.lastSteeringInputMag).toBeCloseTo(1, 4);

    // Moored or idle -> not thrusting
    launch.step(0.02, 1, 0, 0, 0, noopCallbacks, [], {
      currentVx: 0,
      currentVz: 0,
      moored: true,
    });
    expect(launch.lastSteeringInputMag).toBe(0);
    expect(launch.isActivelyThrusting).toBe(false);
  });

  it('teleports atomically and resets velocity and active bottle approach', () => {
    const boat = new BoatSimulation();
    boat.vx = 95;
    boat.vz = -40;
    boat.startBottleApproach({ id: 'b1', x: 200, z: 100 });
    boat.teleport(640, -320, 1.25);

    expect(boat.x).toBe(640);
    expect(boat.z).toBe(-320);
    expect(boat.vx).toBe(0);
    expect(boat.vz).toBe(0);
    expect(boat.heading).toBe(1.25);
    expect(boat.bottleApproach.phase).toBe('idle');
  });
});
