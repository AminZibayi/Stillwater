import { getCostume } from '@/content/cosmetics';
import { BoatSimulation, projBoat3D, solveTwoBoneIK } from '@/sim/physics/rowingSim';
import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { computeTorsoSpine, drawBowMooringCleat } from './boat/costumeRenderer';
import {
  QUIET_LAUNCH_FOREARM,
  QUIET_LAUNCH_UPPER_ARM,
  type QuietLaunchArmInput,
  computeQuietLaunchArmRig,
  getPickupKinematics,
} from './boat/quietLaunchIk';
import {
  SKIFF_FOREARM,
  SKIFF_UPPER_ARM,
  computeSkiffKaiPaddlePose,
  solveSkiffElbow,
} from './boat/skiffRenderer';

const UPPER_ARM = 14.2;
const FOREARM = 13.8;

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function finitePoint(p: { x: number; y: number }): void {
  expect(Number.isFinite(p.x)).toBe(true);
  expect(Number.isFinite(p.y)).toBe(true);
}

function crossFromShoulder(
  shoulder: { x: number; y: number },
  hand: { x: number; y: number },
  elbow: { x: number; y: number },
): number {
  return (
    (hand.x - shoulder.x) * (elbow.y - shoulder.y) - (hand.y - shoulder.y) * (elbow.x - shoulder.x)
  );
}

function makeArmInput(overrides: Partial<QuietLaunchArmInput> = {}): QuietLaunchArmInput {
  return {
    torsoLean: 0.08,
    torsoTwist: 0.42,
    shoulderDrop: 0,
    roll: 0,
    rudderAngle: 0,
    holdingLantern: false,
    lanternLocalPos: { x: 8, y: 4, z: 16 },
    pickup: { active: false, side: 'starboard', progress: 0 },
    ...overrides,
  };
}

describe('Quiet Launch & rowing two-bone elbow IK bounds', () => {
  it('preserves arm bone lengths and avoids NaN across reachable hand sweeps', () => {
    const sh = { x: 0, y: 0 };
    for (const bendDir of [1, -1]) {
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 12) {
        for (const reach of [4, 12, 20, 26]) {
          const hand = { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach };
          const elbow = solveTwoBoneIK(sh, hand, UPPER_ARM, FOREARM, bendDir);
          expect(Number.isFinite(elbow.x)).toBe(true);
          expect(Number.isFinite(elbow.y)).toBe(true);
          expect(Math.abs(dist(sh, elbow) - UPPER_ARM)).toBeLessThan(1e-3);
          expect(Math.abs(dist(elbow, hand) - FOREARM)).toBeLessThan(1e-3);
        }
      }
    }
  });

  it('clamps cleanly without NaN for coincident and over-extended targets', () => {
    const sh = { x: 10, y: -5 };
    const coincident = solveTwoBoneIK(sh, { x: 10, y: -5 }, UPPER_ARM, FOREARM, 1);
    expect(Number.isFinite(coincident.x)).toBe(true);
    expect(Number.isFinite(coincident.y)).toBe(true);

    const overExtended = solveTwoBoneIK(sh, { x: 200, y: -5 }, UPPER_ARM, FOREARM, -1);
    expect(Number.isFinite(overExtended.x)).toBe(true);
    expect(Number.isFinite(overExtended.y)).toBe(true);
    expect(Math.abs(dist(sh, overExtended) - UPPER_ARM)).toBeLessThan(0.05);
  });

  it('flips near-elbow bend side cleanly when bendDir toggles (lantern pickup/release)', () => {
    const sh = { x: 0, y: 0 };
    const hand = { x: 18, y: 0 };
    const elbowPos = solveTwoBoneIK(sh, hand, UPPER_ARM, FOREARM, 1);
    const elbowNeg = solveTwoBoneIK(sh, hand, UPPER_ARM, FOREARM, -1);

    expect(elbowPos.x).toBeCloseTo(elbowNeg.x, 4);
    expect(elbowPos.y).toBeCloseTo(-elbowNeg.y, 4);
    expect(Math.abs(elbowPos.y)).toBeGreaterThan(1);
  });
});

describe('Quiet Launch arm rig pickup, steering & lantern sweeps', () => {
  it('keeps pickup kinematics finite, bounded and side-symmetric across both sides', () => {
    const rest = getPickupKinematics({ active: false, side: 'starboard', progress: 0.5 });
    expect(rest.reachWeight).toBe(0);
    expect(rest.handTarget).toEqual({ x: 10, y: 0, z: 10 });

    for (let p = 0; p <= 1.0001; p += 0.025) {
      const progress = Math.min(1, p);
      const starboard = getPickupKinematics({ active: true, side: 'starboard', progress });
      const port = getPickupKinematics({ active: true, side: 'port', progress });

      expect(starboard.reachWeight).toBeGreaterThanOrEqual(0);
      expect(starboard.reachWeight).toBeLessThanOrEqual(1);
      expect(starboard.handTarget.x).toBeCloseTo(port.handTarget.x, 8);
      expect(starboard.handTarget.y).toBeCloseTo(-port.handTarget.y, 8);
      expect(starboard.handTarget.z).toBeCloseTo(port.handTarget.z, 8);
      expect(starboard.leanBias).toBeCloseTo(port.leanBias, 8);
      expect(starboard.twistBias).toBeCloseTo(-port.twistBias, 8);
      expect(starboard.rollBias).toBeCloseTo(-port.rollBias, 8);
      expect(starboard.headBias).toBeCloseTo(-port.headBias, 8);
      expect(starboard.hipShiftY).toBeCloseTo(-port.hipShiftY, 8);
      expect(Number.isFinite(starboard.handTarget.x)).toBe(true);
      expect(Number.isFinite(starboard.handTarget.y)).toBe(true);
      expect(Number.isFinite(starboard.handTarget.z)).toBe(true);
    }

    const end = getPickupKinematics({ active: true, side: 'port', progress: 1 });
    expect(end.reachWeight).toBeCloseTo(0, 6);

    const suppressed = getPickupKinematics(
      { active: true, side: 'starboard', progress: 0.45 },
      true,
    );
    expect(suppressed).toEqual({
      reachWeight: 0,
      handTarget: { x: 10, y: 0, z: 10 },
      leanBias: 0,
      twistBias: 0,
      rollBias: 0,
      headBias: 0,
      hipShiftY: 0,
    });

    const lanternRig = computeQuietLaunchArmRig(
      makeArmInput({
        holdingLantern: true,
        pickup: { active: true, side: 'starboard', progress: 0.45 },
      }),
    );
    expect(lanternRig.pickupKin.rollBias).toBe(0);
    expect(lanternRig.pickupKin.leanBias).toBe(0);
    expect(lanternRig.pickupKin.twistBias).toBe(0);
    expect(lanternRig.pickupKin.headBias).toBe(0);
    expect(lanternRig.pickupKin.hipShiftY).toBe(0);
  });

  it('produces finite, bone-length-consistent arm rigs across pickup, steering, roll and lantern sweeps', () => {
    let reachableChecks = 0;
    for (const side of ['port', 'starboard'] as const) {
      for (const holdingLantern of [false, true]) {
        for (let p = 0; p <= 1.0001; p += 0.05) {
          const progress = Math.min(1, p);
          for (const rudderAngle of [-0.75, -0.35, 0, 0.35, 0.75]) {
            for (const roll of [-0.08, 0, 0.08]) {
              const rig = computeQuietLaunchArmRig(
                makeArmInput({
                  roll,
                  rudderAngle,
                  holdingLantern,
                  pickup: { active: true, side, progress },
                }),
              );
              for (const point of [
                rig.pHip,
                rig.pNearSh,
                rig.pFarSh,
                rig.pLantern,
                rig.pWheelBase,
                rig.pWheelCenter,
                rig.pWheelNearGrip,
                rig.pWheelFarGrip,
                rig.nearHand,
                rig.farHand,
                rig.nearElbow,
                rig.farElbow,
              ]) {
                finitePoint(point);
              }
              expect(Number.isFinite(rig.roll)).toBe(true);
              expect(Number.isFinite(rig.lean)).toBe(true);
              expect(Number.isFinite(rig.twist)).toBe(true);

              // Upper-arm length is invariant even when the visual hand target is beyond reach.
              expect(
                Math.abs(dist(rig.pNearSh, rig.nearElbow) - QUIET_LAUNCH_UPPER_ARM),
              ).toBeLessThan(1e-6);
              expect(
                Math.abs(dist(rig.pFarSh, rig.farElbow) - QUIET_LAUNCH_UPPER_ARM),
              ).toBeLessThan(1e-6);

              // Whenever the target lies inside the two-bone reach, the forearm locks to the hand.
              if (
                dist(rig.pFarSh, rig.farHand) <=
                QUIET_LAUNCH_UPPER_ARM + QUIET_LAUNCH_FOREARM - 0.16
              ) {
                expect(
                  Math.abs(dist(rig.farElbow, rig.farHand) - QUIET_LAUNCH_FOREARM),
                ).toBeLessThan(1e-3);
                reachableChecks++;
              }
              if (
                dist(rig.pNearSh, rig.nearHand) <=
                QUIET_LAUNCH_UPPER_ARM + QUIET_LAUNCH_FOREARM - 0.16
              ) {
                expect(
                  Math.abs(dist(rig.nearElbow, rig.nearHand) - QUIET_LAUNCH_FOREARM),
                ).toBeLessThan(1e-3);
                reachableChecks++;
              }
            }
          }
        }
      }
    }
    expect(reachableChecks).toBeGreaterThan(100);
  });

  it('keeps the elbow on a continuous bend branch without flips during pickup/release sweeps', () => {
    for (const side of ['port', 'starboard'] as const) {
      let prevAngle: number | null = null;
      let maxStep = 0;
      for (let p = 0; p <= 1.0001; p += 0.02) {
        const progress = Math.min(1, p);
        const rig = computeQuietLaunchArmRig(
          makeArmInput({
            rudderAngle: 0.35,
            pickup: { active: true, side, progress },
          }),
        );

        // Helm steering, pickup, and lantern poses share bendDir +1 (positive cross side).
        const cross = crossFromShoulder(rig.pNearSh, rig.nearHand, rig.nearElbow);
        expect(cross).toBeGreaterThan(0);

        const elbowAngle = Math.atan2(
          rig.nearElbow.y - rig.pNearSh.y,
          rig.nearElbow.x - rig.pNearSh.x,
        );
        if (prevAngle !== null) {
          let delta = elbowAngle - prevAngle;
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          maxStep = Math.max(maxStep, Math.abs(delta));
        }
        prevAngle = elbowAngle;
      }
      // The hand glides close past the shoulder mid-pickup, so the elbow sweeps briskly but
      // continuously; a real branch flip would break the constant cross-product sign above.
      expect(maxStep).toBeLessThan(0.75);
    }
  });

  it('keeps both hands locked onto the brass helm wheel with natural downward elbows', () => {
    let prevSteerAngle: number | null = null;
    for (let rudder = -0.75; rudder <= 0.7501; rudder += 0.05) {
      const rig = computeQuietLaunchArmRig(makeArmInput({ rudderAngle: rudder }));
      finitePoint(rig.nearElbow);
      finitePoint(rig.farElbow);
      expect(Math.abs(dist(rig.pNearSh, rig.nearElbow) - QUIET_LAUNCH_UPPER_ARM)).toBeLessThan(
        1e-6,
      );
      expect(Math.abs(dist(rig.pFarSh, rig.farElbow) - QUIET_LAUNCH_UPPER_ARM)).toBeLessThan(1e-6);
      expect(rig.nearHand).toEqual(rig.pWheelNearGrip);
      expect(rig.farHand).toEqual(rig.pWheelFarGrip);
      expect(crossFromShoulder(rig.pNearSh, rig.nearHand, rig.nearElbow)).toBeGreaterThan(0);
      expect(crossFromShoulder(rig.pFarSh, rig.farHand, rig.farElbow)).toBeGreaterThan(0);
      const angle = Math.atan2(rig.nearElbow.y - rig.pNearSh.y, rig.nearElbow.x - rig.pNearSh.x);
      if (prevSteerAngle !== null) {
        let delta = angle - prevSteerAngle;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        expect(Math.abs(delta)).toBeLessThan(0.2);
      }
      prevSteerAngle = angle;
    }

    const holding = computeQuietLaunchArmRig(makeArmInput({ holdingLantern: true }));
    finitePoint(holding.nearElbow);
    expect(
      Math.abs(dist(holding.pNearSh, holding.nearElbow) - QUIET_LAUNCH_UPPER_ARM),
    ).toBeLessThan(1e-6);
    expect(crossFromShoulder(holding.pNearSh, holding.nearHand, holding.nearElbow)).toBeGreaterThan(
      0,
    );
  });
});

describe('Skiff Concept B + Rig 2 Kai paddle & skeleton anatomy bounds', () => {
  it('keeps both hands forward of the torso, elbows downward, and shaft collinear across all stroke phases', () => {
    const costume = getCostume('classic_rower');
    const boat = new BoatSimulation();
    const hip = { x: -4, y: 0, z: 4.5 };

    for (const side of [1, -1] as const) {
      for (const strokeWeight of [0, 0.5, 1]) {
        for (let t = 0; t <= 0.99; t += 0.05) {
          boat.strokeSide = side;
          boat.strokeWeight = strokeWeight;
          boat.strokeT = t;
          const rig = boat.computePaddleRig3D();
          const roll = side * 0.03 * strokeWeight;
          const lean = strokeWeight === 0 ? 0.08 : t < 0.2 ? 0.34 : t < 0.55 ? -0.2 : 0.15;
          const pHip = projBoat3D(hip, roll);
          const spine = computeTorsoSpine(pHip, costume, lean, side * 0.35, 1.0, 2.0);
          const pose = computeSkiffKaiPaddlePose(rig, t, strokeWeight, roll);

          // Both hands stay cleanly in front of the rower (never behind her back)
          expect(pose.nearHand.x).toBeGreaterThan(pHip.x + 4);
          expect(pose.farHand.x).toBeGreaterThan(pHip.x + 4);

          // Upper grip, lower grip, and pommel lie collinearly on the rigid paddle shaft
          const v1x = pose.pUpper.x - pose.pBlade.x;
          const v1y = pose.pUpper.y - pose.pBlade.y;
          const v2x = pose.pLower.x - pose.pBlade.x;
          const v2y = pose.pLower.y - pose.pBlade.y;
          const cross = Math.abs(v1x * v2y - v1y * v2x);
          expect(cross).toBeLessThan(1e-3);

          // Both elbows stay finite, preserve bone lengths, and hang cleanly below shoulders
          const nearElbow = solveSkiffElbow(
            spine.pNearSh,
            pose.nearHand,
            SKIFF_UPPER_ARM,
            SKIFF_FOREARM,
          );
          const farElbow = solveSkiffElbow(
            spine.pFarSh,
            pose.farHand,
            SKIFF_UPPER_ARM,
            SKIFF_FOREARM,
          );
          for (const pt of [nearElbow, farElbow]) finitePoint(pt);
          expect(Math.abs(dist(spine.pNearSh, nearElbow) - SKIFF_UPPER_ARM)).toBeLessThan(1e-3);
          expect(Math.abs(dist(spine.pFarSh, farElbow) - SKIFF_UPPER_ARM)).toBeLessThan(1e-3);
          expect(nearElbow.y).toBeGreaterThan(spine.pNearSh.y);
          expect(farElbow.y).toBeGreaterThan(spine.pFarSh.y);
          // Upper grip never locks the arm out horizontally far from the body
          expect(pose.upperGrip3D.x).toBeLessThanOrEqual(12.85);
        }
      }
    }
  });

  it('keeps moored resting hands comfortably reachable with natural downward elbows on both craft', () => {
    const costume = getCostume('classic_rower');
    const hip = { x: -4, y: 0, z: 4.5 };
    const pHip = projBoat3D(hip, 0);
    const spine = computeTorsoSpine(pHip, costume, -0.07, 0.08, 1.35, 1.0, 0.08, 0);

    for (const [nearHand, farHand, upper, fore] of [
      [
        { x: pHip.x + 8.8, y: pHip.y - 3.6 },
        { x: pHip.x + 12.6, y: pHip.y - 4.4 },
        SKIFF_UPPER_ARM,
        SKIFF_FOREARM,
      ],
      [
        { x: pHip.x + 8.6, y: pHip.y - 3.2 },
        { x: pHip.x + 12.2, y: pHip.y - 4.5 },
        QUIET_LAUNCH_UPPER_ARM,
        QUIET_LAUNCH_FOREARM,
      ],
    ] as const) {
      const nearEl = solveSkiffElbow(spine.pNearSh, nearHand, upper, fore);
      const farEl = solveSkiffElbow(spine.pFarSh, farHand, upper, fore);
      finitePoint(nearEl);
      finitePoint(farEl);
      expect(dist(spine.pNearSh, nearHand)).toBeLessThan(upper + fore);
      expect(dist(spine.pFarSh, farHand)).toBeLessThan(upper + fore);
      expect(nearEl.y).toBeGreaterThan(spine.pNearSh.y);
      expect(farEl.y).toBeGreaterThan(spine.pFarSh.y);
    }
  });

  it('keeps bow mooring cleat resting-loop arcs detached from prior path points', () => {
    const g = new Graphics();
    drawBowMooringCleat(g, 33.5, -1.3, 0xd6bd8d, 0x3b302a, true);
    const strokeInstructions = g.context.instructions.filter((inst) => inst.action === 'stroke');
    // 1 plate + 2 ring strokes + 2 resting-loop arc strokes
    expect(strokeInstructions).toHaveLength(5);
    for (const inst of strokeInstructions.slice(3)) {
      const subActions = inst.data.path.instructions.map((p: { action: string }) => p.action);
      expect(subActions).toEqual(['arc']);
    }
  });
});
