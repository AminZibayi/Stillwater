import alea from 'alea';
import { describe, expect, it } from 'vitest';
import {
  BoatSimulation,
  computeSteerVector,
  easeInOutCubic,
  projBoat3D,
  solveTwoBoneIK,
} from './rowing';
import { isoToWorld, worldToIso } from './theme';

const noopCallbacks = {
  onCatch: () => {},
  onExit: () => {},
  onDriveEddy: () => {},
};

describe('Stillwater Rowing Kinematics, Projection & Interactivity', () => {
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
});
