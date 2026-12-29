import { type BoatTuningOverrides, DEFAULT_BOAT_TUNING } from '@/core/devTypes';
import { clamp, easeInOutCubic, lerp } from '@/core/math';
import type { CraftType } from '@/core/saveTypes';
import { toroidalDeltaX, toroidalDeltaZ } from '@/core/torus';
import type RAPIER from '@dimforge/rapier2d-compat';

export type StrokePhase = 'rest' | 'catch' | 'drive' | 'release' | 'recovery' | 'switch';
type LanternChoreoStage = 'idle' | 'retrieve' | 'kindle' | 'lower' | 'reclaim';
export type LanternReleaseSource = 'manual' | 'stillness';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface IslandObstacle {
  x: number;
  z: number;
  r: number;
  rx?: number;
  rz?: number;
}

interface BoatEnvironment {
  currentVx: number;
  currentVz: number;
  windVx?: number;
  windVz?: number;
  dragMul?: number;
  moored?: boolean;
  /** When set, Auto-Drift gently follows the active quest/firefly objective. */
  guidanceTarget?: { x: number; z: number } | null;
}

interface LanternChoreoState {
  stage: LanternChoreoStage;
  source: LanternReleaseSource;
  t: number;
  /** 0..1 flame warmth intensity */
  warmth: number;
  /** Boat-local 3D position of held/lowering lantern */
  localPos: Vec3;
  /** World release/reclaim coordinate */
  worldX: number;
  worldZ: number;
}

export interface PaddleRig3D {
  phase: StrokePhase;
  inWater: boolean;
  feather: number;
  activeSide: number;
  blade: Vec3;
  fulcrum: Vec3;
  h1: Vec3;
  h2: Vec3;
  waterHit: Vec3 | null;
  worldBladeX: number;
  worldBladeZ: number;
}

interface BladeEventCallbacks {
  onCatch: (wx: number, wz: number, side: number, dirX: number, dirZ: number) => void;
  onExit: (wx: number, wz: number, side: number, dirX: number, dirZ: number) => void;
  onDriveEddy: (wx: number, wz: number, spin: number) => void;
  onPropWash?: (wx: number, wz: number, dirX: number, dirZ: number, throttle: number) => void;
  onLanternTouchWater?: (wx: number, wz: number, source: LanternReleaseSource) => void;
  onLanternReclaimed?: () => void;
  onBottleApproachArrived?: (bottleId: string, side: 'port' | 'starboard') => void;
}

/** Projects boat-local 3D coordinates (lx forward, ly lateral, lz up) into 2.5D canvas offsets (Y down). */
export function projBoat3D(p: Vec3, roll: number): Vec2 {
  const cy = Math.cos(roll);
  const sy = Math.sin(roll);
  const ry = p.y * cy - p.z * sy;
  const rz = p.y * sy + p.z * cy;
  return { x: p.x, y: ry * 0.52 - rz };
}

/** Analytical 2-bone IK keeping upper-arm + forearm locked to the oar handle or held lantern. */
export function solveTwoBoneIK(sh: Vec2, hand: Vec2, l1: number, l2: number, bendDir = 1): Vec2 {
  const dx = hand.x - sh.x;
  const dy = hand.y - sh.y;
  const dist = clamp(Math.hypot(dx, dy), 0.5, l1 + l2 - 0.15);
  const baseAngle = Math.atan2(dy, dx);
  const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const elbowAngle = baseAngle + bendDir * Math.acos(cosA);
  return { x: sh.x + Math.cos(elbowAngle) * l1, y: sh.y + Math.sin(elbowAngle) * l1 };
}

const BOAT_HALF_X = 32;
const BOAT_HALF_Z = 11;
const BOAT_COLLIDER_BORDER = 6;
const SHORE_STEER_PAD = 6;

interface EllipseMetrics {
  norm: number;
  signedBorderDist: number;
  dirRadius: number;
}

function computeEllipseMetrics(dx: number, dz: number, rx: number, rz: number): EllipseMetrics {
  const safeRx = Math.max(1, rx);
  const safeRz = Math.max(1, rz);
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) {
    const minR = Math.min(safeRx, safeRz);
    return { norm: 0, signedBorderDist: -minR, dirRadius: minR };
  }
  const norm = Math.sqrt((dx * dx) / (safeRx * safeRx) + (dz * dz) / (safeRz * safeRz));
  const dirRadius = dist / norm;
  return { norm, signedBorderDist: dist - dirRadius, dirRadius };
}

/** Projects a click target outside an obstacle plus explicit or directional boat clearance. */
export function projectTargetOutOfIslands(
  tx: number,
  tz: number,
  islands: IslandObstacle[],
  margin?: number,
): { x: number; z: number } {
  let x = tx;
  let z = tz;
  const padX = margin ?? BOAT_HALF_X + SHORE_STEER_PAD;
  const padZ = margin ?? BOAT_HALF_Z + SHORE_STEER_PAD;
  for (const isl of islands) {
    const rx = (isl.rx ?? isl.r) + padX;
    const rz = (isl.rz ?? isl.r) + padZ;
    const dx = x - isl.x;
    const dz = z - isl.z;
    const metrics = computeEllipseMetrics(dx, dz, rx, rz);
    if (metrics.norm < 1) {
      const angle = dx !== 0 || dz !== 0 ? Math.atan2(dz / rz, dx / rx) : 0;
      x = isl.x + Math.cos(angle) * rx;
      z = isl.z + Math.sin(angle) * rz;
    }
  }
  return { x, z };
}

/**
 * Computes tangential obstacle-avoidant steering vector so both Auto-Drift and
 * Click-to-Steer glide smoothly around mossy islands instead of pinning head-on.
 */
export function applyIslandAvoidance(
  boatX: number,
  boatZ: number,
  desiredX: number,
  desiredZ: number,
  islands: IslandObstacle[],
  lookAhead = 80,
  shorePad = SHORE_STEER_PAD,
): { mx: number; mz: number } {
  const len = Math.hypot(desiredX, desiredZ);
  if (len < 0.001) return { mx: 0, mz: 0 };
  const ux = desiredX / len;
  const uz = desiredZ / len;

  let steerX = ux;
  let steerZ = uz;

  for (const isl of islands) {
    const toX = isl.x - boatX;
    const toZ = isl.z - boatZ;
    const rx = (isl.rx ?? isl.r) + BOAT_HALF_X + shorePad;
    const rz = (isl.rz ?? isl.r) + BOAT_HALF_Z + shorePad;
    const metrics = computeEllipseMetrics(toX, toZ, rx, rz);
    if (metrics.signedBorderDist > lookAhead || metrics.norm < 0.01) continue;

    const perpExtent = Math.hypot(rx * -uz, rz * ux);
    const aheadExtent = Math.hypot(rx * ux, rz * uz);
    const ahead = toX * ux + toZ * uz;
    if (ahead < -aheadExtent * 0.35) continue;

    const perp = toX * -uz + toZ * ux;
    if (Math.abs(perp) < perpExtent * 1.08) {
      const side = perp >= 0 ? -1 : 1;
      const tangX = -uz * side;
      const tangZ = ux * side;
      const proximity = clamp(1 - Math.max(0, metrics.signedBorderDist) / lookAhead, 0, 1);
      const urgency = proximity * proximity * 2;
      steerX += tangX * urgency;
      steerZ += tangZ * urgency;

      if (metrics.signedBorderDist < 8) {
        const push = clamp(1 - Math.max(0, metrics.signedBorderDist) / 8, 0, 1) * 1.4;
        const dist = Math.max(0.01, Math.hypot(toX, toZ));
        steerX -= (toX / dist) * push;
        steerZ -= (toZ / dist) * push;
      }
    }
  }

  const outLen = Math.hypot(steerX, steerZ) || 1;
  return { mx: steerX / outLen, mz: steerZ / outLen };
}

type ApproachPhase = 'idle' | 'rowing' | 'gliding' | 'arrived';
type ApproachSide = 'port' | 'starboard';

interface BottleApproachState {
  phase: ApproachPhase;
  bottleId: string;
  bottleX: number;
  bottleZ: number;
  side: ApproachSide;
  targetX: number;
  targetZ: number;
  timeoutSec: number;
}

export const BOTTLE_APPROACH_SIDE_OFFSET = 32;
const BOTTLE_APPROACH_ROW_DIST = 46;
const BOTTLE_APPROACH_ARRIVE_DIST = 26;
const BOTTLE_APPROACH_ARRIVE_SPEED = 18;
const BOTTLE_APPROACH_TIMEOUT_SEC = 10;
const BOTTLE_APPROACH_STUCK_SEC = 2.5;
const BOTTLE_APPROACH_PROXIMITY_DIST = 42;
const BOTTLE_APPROACH_PROXIMITY_SPEED = 16;
const BOTTLE_APPROACH_CLEARANCE = 24;

function worstTargetClearance(x: number, z: number, islands: readonly IslandObstacle[]): number {
  let worst = Number.POSITIVE_INFINITY;
  for (const isl of islands) {
    const rx = (isl.rx ?? isl.r) + BOAT_HALF_X;
    const rz = (isl.rz ?? isl.r) + BOAT_HALF_Z;
    const { signedBorderDist } = computeEllipseMetrics(x - isl.x, z - isl.z, rx, rz);
    if (signedBorderDist < worst) worst = signedBorderDist;
  }
  return worst;
}

/**
 * Computes the side-offset dock point beside a floating bottle: places the bottle on the
 * nearer gunwale (port = left, starboard = right of the boat's facing) and flips to the
 * opposite side when the primary stop point is blocked by an island/obstacle shoreline.
 */
export function computeBottleApproachTarget(
  boatX: number,
  boatZ: number,
  facing: number,
  bottleX: number,
  bottleZ: number,
  islands: readonly IslandObstacle[] = [],
  forcedSide?: ApproachSide,
): {
  side: ApproachSide;
  targetX: number;
  targetZ: number;
  approachAngle: number;
  offsetX: number;
  offsetZ: number;
} {
  const dx = bottleX - boatX;
  const dz = bottleZ - boatZ;
  const approachAngle = Math.atan2(dz, dx);
  const cross = facing * dz;
  let side: ApproachSide = forcedSide ?? (cross >= 0 ? 'starboard' : 'port');

  const targetFor = (s: ApproachSide): { x: number; z: number } => {
    const perpAngle = approachAngle + (s === 'starboard' ? -Math.PI / 2 : Math.PI / 2);
    return {
      x: bottleX + Math.cos(perpAngle) * BOTTLE_APPROACH_SIDE_OFFSET,
      z: bottleZ + Math.sin(perpAngle) * BOTTLE_APPROACH_SIDE_OFFSET,
    };
  };

  let target = targetFor(side);
  let clearance = worstTargetClearance(target.x, target.z, islands);
  if (clearance < BOTTLE_APPROACH_CLEARANCE && !forcedSide) {
    const other: ApproachSide = side === 'starboard' ? 'port' : 'starboard';
    const otherTarget = targetFor(other);
    const otherClearance = worstTargetClearance(otherTarget.x, otherTarget.z, islands);
    if (otherClearance > clearance) {
      side = other;
      target = otherTarget;
      clearance = otherClearance;
    }
  }
  return {
    side,
    targetX: target.x,
    targetZ: target.z,
    approachAngle,
    offsetX: target.x - bottleX,
    offsetZ: target.z - bottleZ,
  };
}

function turnAngleToward(current: number, target: number, dt: number, rate: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, dt * rate);
}

/** Pure helper for click-to-steer arrival & chime interaction radii. */
export function computeSteerVector(
  boatX: number,
  boatZ: number,
  targetX: number,
  targetZ: number,
  arrivalRadius = 28,
): { mx: number; mz: number; mag: number; arrived: boolean } {
  const dx = targetX - boatX;
  const dz = targetZ - boatZ;
  const dist = Math.hypot(dx, dz);
  if (dist <= arrivalRadius) {
    return { mx: 0, mz: 0, mag: 0, arrived: true };
  }
  return {
    mx: dx / dist,
    mz: dz / dist,
    mag: clamp((dist - arrivalRadius) / 140 + 0.25, 0.25, 1),
    arrived: false,
  };
}

export class BoatSimulation {
  public x = 0;
  public z = 0;
  public vx = 42;
  public vz = 0;
  public heading = 0;
  public facing = 1;
  public facingVisual = 1;
  public autoDrift = true;
  public activeCraft: CraftType = 'skiff';
  public motorThrottle = 0;
  public rudderAngle = 0;
  public lastSteeringInputMag = 0;
  public lastTurnRate = 0;
  public isActivelyThrusting = false;
  public tuning: BoatTuningOverrides = { ...DEFAULT_BOAT_TUNING };
  private boatCollider: RAPIER.Collider | null = null;
  private lastNoclip = false;

  public strokeT = 0.24;
  public strokeSide = 1;
  public strokeWeight = 1;
  public bladeWasInWater = true;

  public torsoLean = 0.08;
  public torsoTwist = 0.42;
  public shoulderDrop = 0;
  public headGaze = 0.11;
  public headBob = 0;
  public headVel = 0;

  public roll = 0.04;
  public pitch = -0.02;
  public yawOffset = 0;
  public yawVel = 0;
  public heave = 0;
  public heaveVel = 0;
  public surge = 0.65;
  public bobPhase = 0;

  public lanternChoreo: LanternChoreoState = {
    stage: 'idle',
    source: 'manual',
    t: 0,
    warmth: 0,
    localPos: { x: 8, y: 4, z: 16 },
    worldX: 0,
    worldZ: 0,
  };

  private eddyTimer = 0;
  private propWashTimer = 0;
  private stuckTimer = 0;
  private targetDetourTimer = 0;
  private targetDetourSign = 1;
  private driftBiasAngle = 0;
  private prevStepVx = 42;
  private prevStepVz = 0;
  private approachAlignHeading = 0;
  private approachOffsetX = 0;
  private approachOffsetZ = 0;
  private approachStuckSec = 0;
  private approachGlideStallSec = 0;
  private approachBestDist = Number.POSITIVE_INFINITY;
  private approachNotified = false;
  public bottleApproach: BottleApproachState = {
    phase: 'idle',
    bottleId: '',
    bottleX: 0,
    bottleZ: 0,
    side: 'port',
    targetX: 0,
    targetZ: 0,
    timeoutSec: 0,
  };
  public body: RAPIER.RigidBody | null = null;
  public rig: PaddleRig3D;

  constructor() {
    this.rig = this.computePaddleRig3D();
  }

  public get motorActive(): boolean {
    return this.activeCraft === 'quiet_launch' && this.motorThrottle > 0.15;
  }

  public attachRapierBody(rapier: typeof RAPIER, world: RAPIER.World): void {
    const desc = rapier.RigidBodyDesc.dynamic()
      .setTranslation(this.x, this.z)
      .setLinvel(this.vx, this.vz)
      .lockRotations();
    this.body = world.createRigidBody(desc);
    const col = rapier.ColliderDesc.roundCuboid(
      BOAT_HALF_X - BOAT_COLLIDER_BORDER,
      BOAT_HALF_Z - BOAT_COLLIDER_BORDER,
      BOAT_COLLIDER_BORDER,
    ).setRestitution(0.42);
    this.boatCollider = world.createCollider(col, this.body);
    this.boatCollider.setSensor(this.tuning.noclip);
    this.lastNoclip = this.tuning.noclip;
  }

  public startLanternRelease(source: LanternReleaseSource = 'manual'): boolean {
    if (this.lanternChoreo.stage !== 'idle') return false;
    this.lanternChoreo.stage = 'retrieve';
    this.lanternChoreo.source = source;
    this.lanternChoreo.t = 0;
    this.lanternChoreo.warmth = 0.08;
    return true;
  }

  public startLanternReclaim(wx: number, wz: number): boolean {
    if (this.lanternChoreo.stage !== 'idle') return false;
    this.lanternChoreo.stage = 'reclaim';
    this.lanternChoreo.t = 0;
    this.lanternChoreo.warmth = 1;
    this.lanternChoreo.worldX = wx;
    this.lanternChoreo.worldZ = wz;
    return true;
  }

  /** Begins a gentle side-offset auto-approach toward a clicked floating drift bottle. */
  public startBottleApproach(
    bottle: { id: string; x: number; z: number },
    islands: readonly IslandObstacle[] = [],
  ): boolean {
    if (this.lanternChoreo.stage !== 'idle') return false;
    const solved = computeBottleApproachTarget(
      this.x,
      this.z,
      this.facing,
      bottle.x,
      bottle.z,
      islands,
    );
    const distToBottle = Math.hypot(bottle.x - this.x, bottle.z - this.z);
    const speed = Math.hypot(this.vx, this.vz);
    const proximityAssist =
      distToBottle < BOTTLE_APPROACH_PROXIMITY_DIST && speed < BOTTLE_APPROACH_PROXIMITY_SPEED;
    this.approachAlignHeading = solved.approachAngle;
    this.approachOffsetX = solved.offsetX;
    this.approachOffsetZ = solved.offsetZ;
    this.approachStuckSec = 0;
    this.approachGlideStallSec = 0;
    this.approachBestDist = Math.hypot(solved.targetX - this.x, solved.targetZ - this.z);
    this.approachNotified = false;
    this.bottleApproach = {
      phase: proximityAssist ? 'arrived' : 'rowing',
      bottleId: bottle.id,
      bottleX: bottle.x,
      bottleZ: bottle.z,
      side: solved.side,
      targetX: solved.targetX,
      targetZ: solved.targetZ,
      timeoutSec: BOTTLE_APPROACH_TIMEOUT_SEC,
    };
    return true;
  }

  /** Immediately aborts the current bottle approach while preserving boat momentum for seamless control. */
  public cancelBottleApproach(): void {
    this.bottleApproach.phase = 'idle';
    this.approachStuckSec = 0;
    this.approachGlideStallSec = 0;
    this.approachBestDist = Number.POSITIVE_INFINITY;
    this.approachNotified = false;
  }

  /** Moves the boat and its Rapier rigid body atomically with zero residual velocity. */
  public teleport(x: number, z: number, heading?: number): void {
    this.x = x;
    this.z = z;
    this.vx = 0;
    this.vz = 0;
    this.prevStepVx = 0;
    this.prevStepVz = 0;
    this.yawVel = 0;
    this.yawOffset = 0;
    this.motorThrottle = 0;
    this.isActivelyThrusting = false;
    if (typeof heading === 'number' && Number.isFinite(heading)) {
      this.heading = heading;
    }
    this.cancelBottleApproach();
    this.lanternChoreo.stage = 'idle';
    this.lanternChoreo.t = 0;
    this.body?.setTranslation({ x, y: z }, true);
    this.body?.setLinvel({ x: 0, y: 0 }, true);
  }

  /** Keeps the side-offset dock point aligned with gentle live drift of the target bottle. */
  public trackBottleApproachTarget(bottleX: number, bottleZ: number): void {
    const ap = this.bottleApproach;
    if (ap.phase !== 'rowing' && ap.phase !== 'gliding') return;
    ap.bottleX = bottleX;
    ap.bottleZ = bottleZ;
    ap.targetX = bottleX + this.approachOffsetX;
    ap.targetZ = bottleZ + this.approachOffsetZ;
  }

  /** Shifts the approach geometry across a toroidal pond wrap. */
  public shiftBottleApproach(dx: number, dz: number): void {
    const ap = this.bottleApproach;
    if (ap.phase === 'idle') return;
    ap.bottleX += dx;
    ap.bottleZ += dz;
    ap.targetX += dx;
    ap.targetZ += dz;
  }

  /** Returns velocity impulse delta detected after Rapier2D physics step (for wood bump feedback). */
  public syncFromRapier(): { bumped: boolean; impactSpeed: number } {
    if (!this.body) return { bumped: false, impactSpeed: 0 };
    const t = this.body.translation();
    const v = this.body.linvel();
    const dvx = v.x - this.prevStepVx;
    const dvz = v.y - this.prevStepVz;
    const impactSpeed = Math.hypot(dvx, dvz);
    this.x = t.x;
    this.z = t.y;
    this.vx = v.x;
    this.vz = v.y;
    if (impactSpeed > 22) {
      this.heaveVel += clamp(impactSpeed * 0.28, 6, 22);
      return { bumped: true, impactSpeed };
    }
    return { bumped: false, impactSpeed: 0 };
  }

  public computePaddleRig3D(): PaddleRig3D {
    const t = this.strokeT;
    const s = this.strokeSide;
    const w = this.strokeWeight;
    const lockX = 3;
    const lockY = 11.2;
    const lockZ = 9.2;

    let bx = 16;
    let by = s * 22;
    let bz = 8;
    const fx = lockX;
    let fy = s * lockY;
    let fz = lockZ;
    let feather = 1;
    let activeSide = s;
    let phase: StrokePhase = 'rest';

    if (w >= 0.05) {
      if (t < 0.13) {
        phase = 'catch';
        const p = easeInOutCubic(t / 0.13);
        bx = 27;
        by = s * 25;
        bz = lerp(9, -11, p);
        feather = 1 - p;
      } else if (t < 0.52) {
        phase = 'drive';
        const p = easeInOutCubic((t - 0.13) / 0.39);
        const arch = Math.sin(p * Math.PI);
        bx = lerp(27, -27, p);
        by = s * (25 + arch * 3.5);
        bz = -11 - arch * 2.2;
        feather = 0;
      } else if (t < 0.64) {
        phase = 'release';
        const p = easeInOutCubic((t - 0.52) / 0.12);
        bx = -27;
        by = s * 25;
        bz = lerp(-11, 12, p);
        fz = lockZ + 0.4 * p;
        feather = p;
      } else if (t < 0.88) {
        phase = 'recovery';
        const p = easeInOutCubic((t - 0.64) / 0.24);
        bx = lerp(-27, 27, p);
        by = s * 25;
        bz = 12 - Math.sin(p * Math.PI) * 1.4;
        fz = lockZ + 0.4;
        feather = 1;
      } else {
        phase = 'switch';
        const p = easeInOutCubic((t - 0.88) / 0.12);
        activeSide = lerp(s, -s, p);
        bx = 27;
        by = activeSide * 25;
        bz = 10 + Math.sin(p * Math.PI) * 11;
        fy = activeSide * lockY;
        fz = lockZ + 1 + Math.sin(p * Math.PI) * 5.5;
        feather = 1;
      }
    }

    const vx = fx - bx;
    const vy = fy - by;
    const vz = fz - bz;
    const len = Math.hypot(vx, vy, vz) || 1;
    const ux = vx / len;
    const uy = vy / len;
    const uz = vz / len;

    const h1: Vec3 = { x: fx + ux * 11.5, y: fy + uy * 11.5, z: fz + uz * 11.5 };
    const h2: Vec3 = { x: fx + ux * 20.5, y: fy + uy * 20.5, z: fz + uz * 20.5 };

    let waterHit: Vec3 | null = null;
    if (bz < 0 && fz > 0) {
      const frac = -bz / (fz - bz);
      waterHit = { x: bx + (fx - bx) * frac, y: by + (fy - by) * frac, z: 0 };
    }

    return {
      phase,
      inWater: bz < 0 && w > 0.1,
      feather,
      activeSide,
      blade: { x: bx, y: by, z: bz },
      fulcrum: { x: fx, y: fy, z: fz },
      h1,
      h2,
      waterHit,
      worldBladeX: this.x + bx * this.facingVisual,
      worldBladeZ: this.z + by * 0.85,
    };
  }

  public step(
    dt: number,
    nowSec: number,
    moveX: number,
    moveZ: number,
    desiredMag: number,
    callbacks: BladeEventCallbacks,
    islands: IslandObstacle[] = [],
    env?: BoatEnvironment,
  ): void {
    if (this.tuning.noclip !== this.lastNoclip) {
      this.lastNoclip = this.tuning.noclip;
      this.boatCollider?.setSensor(this.tuning.noclip);
      if (!this.tuning.noclip && islands.length > 0) {
        const safe = projectTargetOutOfIslands(this.x, this.z, islands, 52);
        if (safe.x !== this.x || safe.z !== this.z) {
          this.teleport(safe.x, safe.z);
        }
      }
    }
    const approach = this.bottleApproach;
    if (approach.phase === 'arrived' && !this.approachNotified) {
      this.approachNotified = true;
      callbacks.onBottleApproachArrived?.(approach.bottleId, approach.side);
    }

    // Advance choreographed wish-lantern ritual if active
    const choreo = this.lanternChoreo;
    const inLanternRitual = choreo.stage !== 'idle';
    if (inLanternRitual) {
      choreo.t += dt;
      if (choreo.stage === 'retrieve') {
        const p = easeInOutCubic(choreo.t / 0.45);
        choreo.localPos = { x: lerp(2, 11, p), y: lerp(3, 8, p), z: lerp(12, 18, p) };
        choreo.warmth = lerp(0.08, 0.28, p);
        if (choreo.t >= 0.45) {
          choreo.stage = 'kindle';
          choreo.t = 0;
        }
      } else if (choreo.stage === 'kindle') {
        const p = easeInOutCubic(choreo.t / 0.55);
        choreo.localPos = { x: 11, y: 8.5, z: 18 + Math.sin(p * Math.PI) * 1.4 };
        choreo.warmth = lerp(0.28, 1.0, p);
        if (choreo.t >= 0.55) {
          choreo.stage = 'lower';
          choreo.t = 0;
        }
      } else if (choreo.stage === 'lower') {
        const p = easeInOutCubic(choreo.t / 0.65);
        choreo.localPos = {
          x: lerp(11, 20, p),
          y: lerp(8.5, 22, p),
          z: lerp(18, 1.5, p),
        };
        choreo.warmth = 1.0;
        if (choreo.t >= 0.65) {
          const wx = this.x + choreo.localPos.x * this.facingVisual;
          const wz = this.z + choreo.localPos.y * 0.9;
          const releaseSource = choreo.source;
          choreo.stage = 'idle';
          choreo.source = 'manual';
          choreo.t = 0;
          choreo.warmth = 0;
          callbacks.onLanternTouchWater?.(wx, wz, releaseSource);
        }
      } else if (choreo.stage === 'reclaim') {
        const p = easeInOutCubic(choreo.t / 0.65);
        choreo.localPos = {
          x: lerp(20, 4, p),
          y: lerp(22, 4, p),
          z: lerp(1.5, 16, p),
        };
        choreo.warmth = lerp(1.0, 0.1, p);
        if (choreo.t >= 0.65) {
          choreo.stage = 'idle';
          choreo.t = 0;
          choreo.warmth = 0;
          callbacks.onLanternReclaimed?.();
        }
      }
    }

    let dirX = moveX;
    let dirZ = moveZ;
    let mag = inLanternRitual ? 0 : desiredMag;

    // Bottle click-to-approach controller overlay (rowing power taper -> gentle glide -> quiet arrival)
    let approachGliding = false;
    if (!inLanternRitual && (approach.phase === 'rowing' || approach.phase === 'gliding')) {
      approach.timeoutSec -= dt;
      const toTX = approach.targetX - this.x;
      const toTZ = approach.targetZ - this.z;
      const distToTarget = Math.hypot(toTX, toTZ);
      const speedNow = Math.hypot(this.vx, this.vz);

      if (approach.phase === 'rowing' && distToTarget <= BOTTLE_APPROACH_ROW_DIST) {
        approach.phase = 'gliding';
        this.approachGlideStallSec = 0;
      }
      if (
        approach.phase === 'gliding' &&
        distToTarget <= BOTTLE_APPROACH_ARRIVE_DIST &&
        speedNow < BOTTLE_APPROACH_ARRIVE_SPEED
      ) {
        approach.phase = 'arrived';
        this.approachNotified = true;
        callbacks.onBottleApproachArrived?.(approach.bottleId, approach.side);
      }

      if (approach.phase === 'rowing') {
        if (distToTarget > 0.01) {
          dirX = toTX / distToTarget;
          dirZ = toTZ / distToTarget;
          mag = clamp(distToTarget / 95, 0.28, 1);
        } else {
          dirX = 0;
          dirZ = 0;
          mag = 0;
        }
        if (distToTarget < this.approachBestDist - 1.5) {
          this.approachBestDist = distToTarget;
          this.approachStuckSec = 0;
        } else {
          this.approachStuckSec += dt;
        }
        if (this.approachStuckSec > BOTTLE_APPROACH_STUCK_SEC || approach.timeoutSec <= 0) {
          this.cancelBottleApproach();
          dirX = 0;
          dirZ = 0;
          mag = 0;
        }
      } else if (approach.phase === 'gliding') {
        approachGliding = true;
        // If hydrodynamic drag slows the skiff before reaching the dock pocket, apply a quiet feathering nudge
        if (distToTarget > BOTTLE_APPROACH_ARRIVE_DIST && speedNow < 11 && distToTarget > 0.01) {
          dirX = toTX / distToTarget;
          dirZ = toTZ / distToTarget;
          mag = 0.24;
        } else {
          dirX = 0;
          dirZ = 0;
          mag = 0;
        }
        if (distToTarget < this.approachBestDist - 1.5) {
          this.approachBestDist = distToTarget;
          this.approachStuckSec = 0;
        } else {
          this.approachStuckSec += dt;
        }
        if (speedNow < 3.5 && distToTarget > BOTTLE_APPROACH_ARRIVE_DIST) {
          this.approachGlideStallSec += dt;
        } else {
          this.approachGlideStallSec = 0;
        }
        if (
          this.approachStuckSec > BOTTLE_APPROACH_STUCK_SEC ||
          this.approachGlideStallSec > 1.6 ||
          approach.timeoutSec <= 0
        ) {
          this.cancelBottleApproach();
          approachGliding = false;
          dirX = 0;
          dirZ = 0;
          mag = 0;
        }
      } else {
        dirX = 0;
        dirZ = 0;
        mag = 0;
      }
    }

    if (
      !inLanternRitual &&
      !env?.moored &&
      approach.phase === 'idle' &&
      mag < 0.08 &&
      this.autoDrift
    ) {
      const target = env?.guidanceTarget ?? null;
      if (this.targetDetourTimer > 0) {
        this.targetDetourTimer = Math.max(0, this.targetDetourTimer - dt);
      }
      if (target) {
        const tdx = toroidalDeltaX(this.x, target.x);
        const tdz = toroidalDeltaZ(this.z, target.z);
        const tdist = Math.hypot(tdx, tdz);
        if (tdist > 95) {
          const baseAngle = Math.atan2(tdz, tdx);
          const sway = Math.sin(nowSec * 0.4) * 0.12;
          const detour = this.targetDetourTimer > 0 ? this.targetDetourSign * 1.15 : 0;
          const steerAngle = baseAngle + sway + detour;
          dirX = Math.cos(steerAngle);
          dirZ = Math.sin(steerAngle);
          const arrivalEase = clamp((tdist - 95) / 110, 0.35, 1);
          mag = 0.68 * arrivalEase;
          this.driftBiasAngle = baseAngle;
        } else {
          // Arrived beside the guided landmark: let the boat settle peacefully.
          dirX = 0;
          dirZ = 0;
          mag = 0;
          this.targetDetourTimer = 0;
        }
      } else {
        const wander = this.driftBiasAngle + Math.sin(nowSec * 0.16) * 0.36;
        dirX = Math.cos(wander);
        dirZ = Math.sin(wander);
        mag = 0.68;
      }

      // Gentle stuck-recovery safeguard if auto-drift stalls near an island or stone lantern
      const spd = Math.hypot(this.vx, this.vz);
      if (mag > 0.08 && spd < 10) {
        this.stuckTimer += dt;
        if (this.stuckTimer > 1.2) {
          if (target) {
            this.targetDetourSign = -this.targetDetourSign;
            this.targetDetourTimer = 2.0;
          } else {
            this.driftBiasAngle += 1.05;
          }
          this.stuckTimer = 0;
        }
      } else {
        this.stuckTimer = Math.max(0, this.stuckTimer - dt);
      }
    }

    // Apply smooth tangential island avoidance whenever steering is active
    if (!this.tuning.noclip && mag > 0.08 && islands.length > 0) {
      const avoided = applyIslandAvoidance(this.x, this.z, dirX, dirZ, islands);
      dirX = avoided.mx;
      dirZ = avoided.mz;
    }

    const isRowing = mag > 0.08;
    const isQuietLaunch = this.activeCraft === 'quiet_launch';
    const prevHeading = this.heading;
    let rig: PaddleRig3D;

    if (isQuietLaunch) {
      // Keep manual stroke state quiescent; no oar catch/exit/eddy callbacks fire
      this.eddyTimer = 0;
      this.strokeWeight = lerp(this.strokeWeight, 0, Math.min(1, dt * 6));
      this.bladeWasInWater = false;

      const targetThrottle = isRowing && !inLanternRitual && !env?.moored ? clamp(mag, 0, 1) : 0;
      const rampRate = targetThrottle > this.motorThrottle ? 2.4 : 4.5;
      this.motorThrottle = lerp(this.motorThrottle, targetThrottle, Math.min(1, dt * rampRate));
      if (targetThrottle <= 0.005 && this.motorThrottle < 0.005) {
        this.motorThrottle = 0;
      }

      if (isRowing) {
        const targetHeading = Math.atan2(dirZ, dirX);
        let diff = targetHeading - this.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.heading += diff * Math.min(1, dt * 2.75 * this.tuning.turnMul);
        this.rudderAngle = lerp(this.rudderAngle, clamp(diff * 1.4, -1, 1), Math.min(1, dt * 6));
        if (Math.abs(dirX) > 0.12) this.facing = dirX >= 0 ? 1 : -1;
      } else {
        this.rudderAngle = lerp(this.rudderAngle, 0, Math.min(1, dt * 5));
        if (approachGliding) {
          this.heading = turnAngleToward(this.heading, this.approachAlignHeading, dt, 1.8);
          if (Math.abs(Math.cos(this.heading)) > 0.15) {
            this.facing = Math.cos(this.heading) >= 0 ? 1 : -1;
          }
        }
      }
      this.facingVisual = lerp(this.facingVisual, this.facing, Math.min(1, dt * 6.5));

      rig = this.computePaddleRig3D();
      this.rig = rig;

      if (this.motorThrottle > 0.005) {
        const accel = 395 * this.motorThrottle * this.tuning.thrustMul;
        this.vx += Math.cos(this.heading) * accel * dt;
        this.vz += Math.sin(this.heading) * accel * dt;
      }
      this.surge = lerp(this.surge, this.motorThrottle * 0.65, Math.min(1, dt * 6));

      if (this.motorThrottle > 0.15) {
        this.propWashTimer -= dt;
        if (this.propWashTimer <= 0) {
          const sternX = this.x - this.facingVisual * 44;
          const sternZ = this.z + 4;
          callbacks.onPropWash?.(
            sternX,
            sternZ,
            -Math.cos(this.heading),
            -Math.sin(this.heading),
            this.motorThrottle,
          );
          this.propWashTimer = 0.12;
        }
      } else {
        this.propWashTimer = 0;
      }
    } else {
      this.motorThrottle = 0;
      this.rudderAngle = 0;
      this.propWashTimer = 0;

      if (isRowing) {
        const targetHeading = Math.atan2(dirZ, dirX);
        let diff = targetHeading - this.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.heading += diff * Math.min(1, dt * 4.2 * this.tuning.turnMul);
        if (Math.abs(dirX) > 0.12) this.facing = dirX >= 0 ? 1 : -1;

        this.strokeWeight = lerp(this.strokeWeight, 1, Math.min(1, dt * 5));
        this.strokeT += dt * (0.42 + mag * 0.16);
        if (this.strokeT >= 1) {
          this.strokeT -= 1;
          this.strokeSide *= -1;
        }
      } else {
        this.strokeWeight = lerp(this.strokeWeight, 0, Math.min(1, dt * 3.8));
        this.surge = lerp(this.surge, 0, Math.min(1, dt * 5));
        if (approachGliding) {
          this.heading = turnAngleToward(this.heading, this.approachAlignHeading, dt, 1.8);
          if (Math.abs(Math.cos(this.heading)) > 0.15) {
            this.facing = Math.cos(this.heading) >= 0 ? 1 : -1;
          }
        }
      }
      this.facingVisual = lerp(this.facingVisual, this.facing, Math.min(1, dt * 6.5));

      rig = this.computePaddleRig3D();
      this.rig = rig;

      if (rig.inWater && !this.bladeWasInWater) {
        this.heaveVel += 11;
        callbacks.onCatch(
          rig.worldBladeX,
          rig.worldBladeZ,
          this.strokeSide,
          -Math.cos(this.heading),
          -Math.sin(this.heading),
        );
      } else if (!rig.inWater && this.bladeWasInWater) {
        const sx = -Math.cos(this.heading) * 0.85 - Math.sin(this.heading) * this.strokeSide * 0.35;
        const sz = -Math.sin(this.heading) * 0.85 + Math.cos(this.heading) * this.strokeSide * 0.35;
        callbacks.onExit(rig.worldBladeX, rig.worldBladeZ, this.strokeSide, sx, sz);
      }
      this.bladeWasInWater = rig.inWater;

      // Pulse-based propulsion during Drive + Asymmetrical Yaw Torque
      if (isRowing && rig.phase === 'drive') {
        const driveP = clamp((this.strokeT - 0.13) / 0.39, 0, 1);
        const power = Math.sin(driveP * Math.PI) ** 1.25;
        this.surge = power;

        const accel = (255 + mag * 175) * power * this.tuning.thrustMul;
        this.yawVel += -this.strokeSide * 0.58 * power * dt * this.tuning.turnMul;
        const effH = this.heading + this.yawOffset;
        this.vx += Math.cos(effH) * accel * dt;
        this.vz += Math.sin(effH) * accel * dt;

        this.eddyTimer -= dt;
        if (this.eddyTimer <= 0) {
          callbacks.onDriveEddy(rig.worldBladeX, rig.worldBladeZ, this.facing * this.strokeSide);
          this.eddyTimer = 0.14;
        }
      } else {
        this.surge = lerp(this.surge, 0, Math.min(1, dt * 6));
      }
    }

    // Update steering and thrust telemetry
    let dHeading = this.heading - prevHeading;
    while (dHeading > Math.PI) dHeading -= Math.PI * 2;
    while (dHeading < -Math.PI) dHeading += Math.PI * 2;
    const rawTurnRate = dt > 1e-5 ? dHeading / dt : 0;
    this.lastTurnRate = lerp(this.lastTurnRate, rawTurnRate, Math.min(1, dt * 8));
    this.lastSteeringInputMag = clamp(mag, 0, 1);
    this.isActivelyThrusting = isQuietLaunch
      ? this.motorThrottle > 0.1 && !env?.moored
      : isRowing && rig.phase === 'drive';

    // Keel tracking restores asymmetrical yaw smoothly
    this.yawVel += (-this.yawOffset * 14 - this.yawVel * 5.2) * dt;
    this.yawOffset = clamp(this.yawOffset + this.yawVel * dt, -0.16, 0.16);

    // Apply gentle biome water current & wind drift when not moored
    // Quiet Launch cuts through opposing currents (0.22x) and wind (0.2x) under motor thrust
    if (env && !env.moored) {
      const currentScale = isQuietLaunch && this.motorThrottle > 0.1 ? 0.22 : 1.0;
      const windScale = isQuietLaunch && this.motorThrottle > 0.1 ? 0.2 : 1.0;
      const currentMul = this.tuning.currentMul;
      this.vx += env.currentVx * dt * 0.45 * currentScale * currentMul;
      this.vz += env.currentVz * dt * 0.45 * currentScale * currentMul;
      if (env.windVx || env.windVz) {
        this.vx += (env.windVx ?? 0) * dt * 0.35 * windScale * currentMul;
        this.vz += (env.windVz ?? 0) * dt * 0.35 * windScale * currentMul;
      }
    }

    // Exponential hydrodynamic drag deceleration (lower coasting drag for Quiet Launch)
    const baseDragMul = env?.dragMul ?? 1.0;
    const dragMul =
      (isQuietLaunch && this.motorThrottle <= 0.05 && !env?.moored
        ? baseDragMul * 0.68
        : baseDragMul) * this.tuning.dragMul;
    const speed = Math.hypot(this.vx, this.vz);
    if (speed > 0.01) {
      let decay = Math.exp(-((1.42 + speed * 0.0042) * dragMul) * dt);
      if (env?.moored && !isRowing) {
        decay *= Math.exp(-3.8 * dt);
      }
      this.vx *= decay;
      this.vz *= decay;
      const postSpeed = speed * decay;
      if (postSpeed < 0.15) {
        this.vx = 0;
        this.vz = 0;
      } else {
        const maxSpeed = 260 * this.tuning.maxSpeedMul;
        if (Number.isFinite(maxSpeed) && maxSpeed > 0 && postSpeed > maxSpeed) {
          const capScale = maxSpeed / postSpeed;
          this.vx *= capScale;
          this.vz *= capScale;
        }
      }
    }

    this.prevStepVx = this.vx;
    this.prevStepVz = this.vz;
    if (this.body) {
      this.body.setLinvel({ x: this.vx, y: this.vz }, true);
    } else {
      this.x += this.vx * dt;
      this.z += this.vz * dt;
    }

    // Biomechanical joint & hull secondary motion targets
    let tLean = 0;
    let tTwist = 0;
    let tDrop = 0;
    let tGaze = 0;
    let tRoll = 0;
    let tPitch = 0;

    if (inLanternRitual) {
      // Lean gracefully forward over the near gunwale during lantern release/reclaim
      const reaching = choreo.stage === 'lower' || choreo.stage === 'reclaim';
      tLean = reaching ? 0.42 : 0.24;
      tTwist = reaching ? 0.48 : 0.22;
      tDrop = reaching ? 3.2 : 1.2;
      tGaze = 0.14;
      tRoll = reaching ? 0.055 : 0.025;
      tPitch = 0.015;
    } else if (isQuietLaunch) {
      tLean = -0.08;
      tTwist = 0.28 + this.rudderAngle * 0.14;
      tRoll = this.rudderAngle * 0.045 * Math.min(1, speed / 90);
      tPitch = -0.03 * this.motorThrottle;
    } else if (isRowing) {
      if (rig.phase === 'catch') {
        const p = easeInOutCubic(this.strokeT / 0.13);
        tLean = 0.34;
        tTwist = this.strokeSide * 0.36;
        tDrop = 2.6 * p;
        tGaze = this.strokeSide * 0.13 * p;
        tRoll = this.strokeSide * 0.03 * p;
        tPitch = 0.02 * p;
      } else if (rig.phase === 'drive') {
        const p = easeInOutCubic((this.strokeT - 0.13) / 0.39);
        const bell = Math.sin(p * Math.PI);
        tLean = lerp(0.34, -0.24, p);
        tTwist = this.strokeSide * lerp(0.36, 0.62, p);
        tDrop = lerp(2.6, -0.7, p);
        tGaze = this.strokeSide * lerp(0.13, 0.04, p);
        tRoll = this.strokeSide * 0.062 * bell;
        tPitch = -0.046 * bell;
      } else if (rig.phase === 'release') {
        const p = easeInOutCubic((this.strokeT - 0.52) / 0.12);
        tLean = lerp(-0.24, -0.1, p);
        tTwist = this.strokeSide * lerp(0.62, 0.2, p);
        tGaze = this.strokeSide * lerp(0.04, 0, p);
      } else if (rig.phase === 'recovery') {
        const p = easeInOutCubic((this.strokeT - 0.64) / 0.24);
        tLean = lerp(-0.1, 0.3, p);
        tTwist = this.strokeSide * lerp(0.2, 0.1, p);
        tDrop = lerp(0, 2.0, p);
        tPitch = 0.01 * Math.sin(p * Math.PI);
      } else {
        const p = easeInOutCubic((this.strokeT - 0.88) / 0.12);
        tLean = lerp(0.3, 0.34, p);
        tTwist = lerp(this.strokeSide * 0.1, -this.strokeSide * 0.36, p);
        tDrop = 2.2;
        tGaze = lerp(0, -this.strokeSide * 0.11, p);
      }
    }

    const weight = inLanternRitual || isQuietLaunch ? 1 : this.strokeWeight;
    this.torsoLean = lerp(this.torsoLean, tLean * weight, Math.min(1, dt * 8.5));
    this.torsoTwist = lerp(this.torsoTwist, tTwist * weight, Math.min(1, dt * 8.5));
    this.shoulderDrop = lerp(this.shoulderDrop, tDrop * weight, Math.min(1, dt * 8.5));
    this.headGaze = lerp(this.headGaze, tGaze * weight, Math.min(1, dt * 7.5));
    this.roll = lerp(this.roll, tRoll * weight, Math.min(1, dt * 7.5));
    this.pitch = lerp(this.pitch, tPitch * weight, Math.min(1, dt * 7.0));

    this.headVel += ((-this.torsoLean * 5.5 - this.headBob) * 34 - this.headVel * 6.2) * dt;
    this.headBob += this.headVel * dt;
    this.heaveVel += (-this.heave * 28 - this.heaveVel * 5) * dt;
    this.heave += this.heaveVel * dt;
    if (env?.moored && !isRowing) {
      const moorDamp = Math.exp(-4.5 * dt);
      this.heave *= moorDamp;
      this.heaveVel *= moorDamp;
      this.roll *= Math.exp(-3.0 * dt);
    }
    this.bobPhase += dt * 1.85;
  }
}
