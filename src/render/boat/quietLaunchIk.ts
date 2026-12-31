import { clamp, easeInOutCubic, lerp } from '@/core/math';
import { projBoat3D, solveTwoBoneIK, type Vec2, type Vec3 } from '@/sim/physics/rowingSim';
import type { PickupPoseState } from './boatScene';

export const QUIET_LAUNCH_UPPER_ARM = 14.2;
export const QUIET_LAUNCH_FOREARM = 13.8;
export const HELM_WHEEL_RADIUS = 6.6;
const HELM_WHEEL_CENTER: Vec3 = { x: 14.2, y: 0, z: 16.0 };
const HELM_PEDESTAL_BASE: Vec3 = { x: 15.8, y: 0, z: 2.0 };

/** Projects a point on the 3/4-angled forward brass helm wheel into boat-local screen space. */
export function projectHelmWheelPoint(theta: number, radius: number, roll: number): Vec2 {
  return projBoat3D(
    {
      x: HELM_WHEEL_CENTER.x + Math.sin(theta) * radius * 0.56 + Math.cos(theta) * radius * 0.16,
      y: HELM_WHEEL_CENTER.y + Math.cos(theta) * radius,
      z: HELM_WHEEL_CENTER.z + Math.sin(theta) * radius,
    },
    roll,
  );
}

interface PickupKinematics {
  reachWeight: number;
  handTarget: { x: number; y: number; z: number };
  leanBias: number;
  twistBias: number;
  rollBias: number;
  headBias: number;
  hipShiftY: number;
}

/**
 * Three-beat organic gunwale pickup kinematics:
 *  - 0.00..0.38: gentle lean & dip down to the waterline
 *  - 0.38..0.56: soft grasp & vertical lift with the bottle
 *  - 0.56..1.00: cradle softly toward the rower's lap/chest and settle back
 */
export function getPickupKinematics(pose: PickupPoseState, suppressed = false): PickupKinematics {
  if (suppressed || !pose.active) {
    return {
      reachWeight: 0,
      handTarget: { x: 10, y: 0, z: 10 },
      leanBias: 0,
      twistBias: 0,
      rollBias: 0,
      headBias: 0,
      hipShiftY: 0,
    };
  }
  const p = clamp(pose.progress, 0, 1);
  const s = pose.side === 'starboard' ? 1 : -1;

  let reachWeight: number;
  let handTarget: { x: number; y: number; z: number };

  if (p < 0.38) {
    const u = easeInOutCubic(p / 0.38);
    reachWeight = u;
    // Dip smoothly outward and down toward the waterline
    handTarget = {
      x: lerp(10, 14, u),
      y: s * lerp(9, 17.5, u),
      z: lerp(10, -1.5, u),
    };
  } else if (p < 0.56) {
    const u = easeInOutCubic((p - 0.38) / 0.18);
    reachWeight = 1;
    // Soft grasp & lift bottle clear of the surface
    handTarget = {
      x: lerp(14, 12, u),
      y: s * lerp(17.5, 13.5, u),
      z: lerp(-1.5, 6.5, u),
    };
  } else {
    const u = easeInOutCubic((p - 0.56) / 0.44);
    reachWeight = 1 - u;
    // Cradle gently inward toward chest/lap while returning to neutral posture
    handTarget = {
      x: lerp(12, 8, u),
      y: s * lerp(13.5, 5, u),
      z: lerp(6.5, 13.5, u),
    };
  }

  return {
    reachWeight,
    handTarget,
    leanBias: 0.22 * reachWeight,
    twistBias: s * 0.2 * reachWeight,
    rollBias: s * 0.042 * reachWeight,
    headBias: s * 0.14 * reachWeight,
    hipShiftY: s * 1.9 * reachWeight,
  };
}

export interface QuietLaunchArmInput {
  torsoLean: number;
  torsoTwist: number;
  shoulderDrop: number;
  roll: number;
  rudderAngle: number;
  holdingLantern: boolean;
  lanternLocalPos: Vec3;
  pickup: PickupPoseState;
}

interface QuietLaunchArmRig {
  pickupKin: PickupKinematics;
  roll: number;
  pHip: Vec2;
  lean: number;
  twist: number;
  pNearSh: Vec2;
  pFarSh: Vec2;
  pLantern: Vec2;
  pWheelBase: Vec2;
  pWheelCenter: Vec2;
  pWheelNearGrip: Vec2;
  pWheelFarGrip: Vec2;
  wheelAngle: number;
  nearHand: Vec2;
  farHand: Vec2;
  nearElbow: Vec2;
  farElbow: Vec2;
}

/**
 * Pure Quiet Launch shoulder/hand/elbow target solver shared by the renderer and the
 * IK bounds tests. Handles forward brass helm wheel steering, pickup/release sweeps,
 * and the held lantern.
 */
export function computeQuietLaunchArmRig(input: QuietLaunchArmInput): QuietLaunchArmRig {
  const pickupKin = getPickupKinematics(input.pickup, input.holdingLantern);
  const roll = input.roll + pickupKin.rollBias;
  const hip = { x: -4, y: 0, z: 4.5 };
  const pHip = projBoat3D(hip, roll);

  const lean = input.torsoLean + pickupKin.leanBias;
  const twist = input.torsoTwist + pickupKin.twistBias;
  const chest = {
    x: hip.x + Math.sin(lean) * 21,
    y: hip.y + Math.sin(twist) * 3.2,
    z: hip.z + Math.cos(lean) * 21 - input.shoulderDrop,
  };
  const shHalf = 7.0;
  const pNearSh = projBoat3D(
    {
      x: chest.x - Math.sin(twist) * shHalf,
      y: chest.y + Math.cos(twist) * shHalf,
      z: chest.z,
    },
    roll,
  );
  const pFarSh = projBoat3D(
    {
      x: chest.x + Math.sin(twist) * shHalf,
      y: chest.y - Math.cos(twist) * shHalf,
      z: chest.z,
    },
    roll,
  );

  // Forward spoked brass helm wheel mounted on a low cypress pedestal inside the cockpit.
  const wheelAngle = input.rudderAngle * 0.9;
  const pWheelBase = projBoat3D(HELM_PEDESTAL_BASE, roll);
  const pWheelCenter = projBoat3D(HELM_WHEEL_CENTER, roll);
  const pWheelNearGrip = projectHelmWheelPoint(wheelAngle, HELM_WHEEL_RADIUS, roll);
  const pWheelFarGrip = projectHelmWheelPoint(Math.PI + wheelAngle, HELM_WHEEL_RADIUS, roll);

  const pLantern = projBoat3D(input.lanternLocalPos, roll);
  const baseNearHand = input.holdingLantern
    ? { x: pLantern.x - 4, y: pLantern.y + 2 }
    : pWheelNearGrip;
  const reachHand = projBoat3D(pickupKin.handTarget, roll);
  const nearHand = input.holdingLantern
    ? baseNearHand
    : {
        x: lerp(baseNearHand.x, reachHand.x, pickupKin.reachWeight),
        y: lerp(baseNearHand.y, reachHand.y, pickupKin.reachWeight),
      };
  const farHand = input.holdingLantern ? { x: pLantern.x + 4, y: pLantern.y + 1 } : pWheelFarGrip;

  // Keep both elbows on the natural downward bend branch across steering, pickup, and lantern poses.
  const farElbow = solveTwoBoneIK(pFarSh, farHand, QUIET_LAUNCH_UPPER_ARM, QUIET_LAUNCH_FOREARM, 1);
  const nearElbow = solveTwoBoneIK(
    pNearSh,
    nearHand,
    QUIET_LAUNCH_UPPER_ARM,
    QUIET_LAUNCH_FOREARM,
    1,
  );

  return {
    pickupKin,
    roll,
    pHip,
    lean,
    twist,
    pNearSh,
    pFarSh,
    pLantern,
    pWheelBase,
    pWheelCenter,
    pWheelNearGrip,
    pWheelFarGrip,
    wheelAngle,
    nearHand,
    farHand,
    nearElbow,
    farElbow,
  };
}
