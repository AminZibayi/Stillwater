import type RAPIER from '@dimforge/rapier2d-compat';

export type StrokePhase = 'rest' | 'catch' | 'drive' | 'release' | 'recovery' | 'switch';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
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

export interface BladeEventCallbacks {
  onCatch: (wx: number, wz: number, side: number, dirX: number, dirZ: number) => void;
  onExit: (wx: number, wz: number, side: number, dirX: number, dirZ: number) => void;
  onDriveEddy: (wx: number, wz: number, spin: number) => void;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

/** Projects boat-local 3D coordinates (lx forward, ly lateral, lz up) into 2.5D canvas offsets (Y down). */
export function projBoat3D(p: Vec3, roll: number): Vec2 {
  const cy = Math.cos(roll);
  const sy = Math.sin(roll);
  const ry = p.y * cy - p.z * sy;
  const rz = p.y * sy + p.z * cy;
  return { x: p.x, y: ry * 0.52 - rz };
}

/** Analytical 2-bone IK keeping upper-arm + forearm locked to the oar handle. */
export function solveTwoBoneIK(sh: Vec2, hand: Vec2, l1: number, l2: number, bendDir = 1): Vec2 {
  const dx = hand.x - sh.x;
  const dy = hand.y - sh.y;
  const dist = clamp(Math.hypot(dx, dy), 0.5, l1 + l2 - 0.15);
  const baseAngle = Math.atan2(dy, dx);
  const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const elbowAngle = baseAngle + bendDir * Math.acos(cosA);
  return { x: sh.x + Math.cos(elbowAngle) * l1, y: sh.y + Math.sin(elbowAngle) * l1 };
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
  public vx = 44;
  public vz = 0;
  public heading = 0;
  public facing = 1;
  public facingVisual = 1;
  public autoDrift = true;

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

  public roll = 0.045;
  public pitch = -0.025;
  public yawOffset = 0;
  public yawVel = 0;
  public heave = 0;
  public heaveVel = 0;
  public surge = 0.65;
  public bobPhase = 0;

  private eddyTimer = 0;
  private prevStepVx = 44;
  private prevStepVz = 0;
  public body: RAPIER.RigidBody | null = null;
  public rig: PaddleRig3D;

  constructor() {
    this.rig = this.computePaddleRig3D();
  }

  public attachRapierBody(rapier: typeof RAPIER, world: RAPIER.World): void {
    const desc = rapier.RigidBodyDesc.dynamic()
      .setTranslation(this.x, this.z)
      .setLinvel(this.vx, this.vz)
      .lockRotations();
    this.body = world.createRigidBody(desc);
    const col = rapier.ColliderDesc.ball(34).setRestitution(0.42);
    world.createCollider(col, this.body);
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
  ): void {
    let dirX = moveX;
    let dirZ = moveZ;
    let mag = desiredMag;
    if (mag < 0.08 && this.autoDrift) {
      const wander = Math.sin(nowSec * 0.18) * 0.34;
      dirX = Math.cos(wander);
      dirZ = Math.sin(wander);
      mag = 0.72;
    }

    const isRowing = mag > 0.08;
    if (isRowing) {
      const targetHeading = Math.atan2(dirZ, dirX);
      let diff = targetHeading - this.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.heading += diff * Math.min(1, dt * 4.2);
      if (Math.abs(dirX) > 0.12) this.facing = dirX >= 0 ? 1 : -1;

      this.strokeWeight = lerp(this.strokeWeight, 1, Math.min(1, dt * 5));
      this.strokeT += dt * (0.44 + mag * 0.18);
      if (this.strokeT >= 1) {
        this.strokeT -= 1;
        this.strokeSide *= -1;
      }
    } else {
      this.strokeWeight = lerp(this.strokeWeight, 0, Math.min(1, dt * 2.5));
      this.surge = lerp(this.surge, 0, Math.min(1, dt * 5));
    }
    this.facingVisual = lerp(this.facingVisual, this.facing, Math.min(1, dt * 6.5));

    const rig = this.computePaddleRig3D();
    this.rig = rig;

    if (rig.inWater && !this.bladeWasInWater) {
      this.heaveVel += 12;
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

      const accel = (265 + mag * 185) * power;
      this.yawVel += -this.strokeSide * 0.62 * power * dt;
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

    // Keel tracking restores asymmetrical yaw smoothly
    this.yawVel += (-this.yawOffset * 14 - this.yawVel * 5.2) * dt;
    this.yawOffset = clamp(this.yawOffset + this.yawVel * dt, -0.16, 0.16);

    // Exponential hydrodynamic drag deceleration
    const speed = Math.hypot(this.vx, this.vz);
    if (speed > 0.01) {
      const decay = Math.exp(-(1.42 + speed * 0.0042) * dt);
      this.vx *= decay;
      this.vz *= decay;
      if (speed * decay < 0.15) {
        this.vx = 0;
        this.vz = 0;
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
    if (isRowing) {
      if (rig.phase === 'catch') {
        const p = easeInOutCubic(this.strokeT / 0.13);
        tLean = 0.36;
        tTwist = this.strokeSide * 0.38;
        tDrop = 2.8 * p;
        tGaze = this.strokeSide * 0.14 * p;
        tRoll = this.strokeSide * 0.032 * p;
        tPitch = 0.022 * p;
      } else if (rig.phase === 'drive') {
        const p = easeInOutCubic((this.strokeT - 0.13) / 0.39);
        const bell = Math.sin(p * Math.PI);
        tLean = lerp(0.36, -0.26, p);
        tTwist = this.strokeSide * lerp(0.38, 0.66, p);
        tDrop = lerp(2.8, -0.8, p);
        tGaze = this.strokeSide * lerp(0.14, 0.04, p);
        tRoll = this.strokeSide * 0.068 * bell;
        tPitch = -0.052 * bell;
      } else if (rig.phase === 'release') {
        const p = easeInOutCubic((this.strokeT - 0.52) / 0.12);
        tLean = lerp(-0.26, -0.1, p);
        tTwist = this.strokeSide * lerp(0.66, 0.22, p);
        tGaze = this.strokeSide * lerp(0.04, 0, p);
      } else if (rig.phase === 'recovery') {
        const p = easeInOutCubic((this.strokeT - 0.64) / 0.24);
        tLean = lerp(-0.1, 0.32, p);
        tTwist = this.strokeSide * lerp(0.22, 0.1, p);
        tDrop = lerp(0, 2.2, p);
        tPitch = 0.012 * Math.sin(p * Math.PI);
      } else {
        const p = easeInOutCubic((this.strokeT - 0.88) / 0.12);
        tLean = lerp(0.32, 0.36, p);
        tTwist = lerp(this.strokeSide * 0.1, -this.strokeSide * 0.38, p);
        tDrop = 2.4;
        tGaze = lerp(0, -this.strokeSide * 0.12, p);
      }
    }

    const sw = this.strokeWeight;
    this.torsoLean = lerp(this.torsoLean, tLean * sw, Math.min(1, dt * 8.5));
    this.torsoTwist = lerp(this.torsoTwist, tTwist * sw, Math.min(1, dt * 8.5));
    this.shoulderDrop = lerp(this.shoulderDrop, tDrop * sw, Math.min(1, dt * 8.5));
    this.headGaze = lerp(this.headGaze, tGaze * sw, Math.min(1, dt * 7.5));
    this.roll = lerp(this.roll, tRoll * sw, Math.min(1, dt * 7.5));
    this.pitch = lerp(this.pitch, tPitch * sw, Math.min(1, dt * 7.0));

    this.headVel += ((-this.torsoLean * 6 - this.headBob) * 34 - this.headVel * 6.2) * dt;
    this.headBob += this.headVel * dt;
    this.heaveVel += (-this.heave * 28 - this.heaveVel * 5) * dt;
    this.heave += this.heaveVel * dt;
    this.bobPhase += dt * 1.85;
  }
}
