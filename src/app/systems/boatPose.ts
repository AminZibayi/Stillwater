import type { BoatSimulation } from '@/sim/physics/rowingSim';

const TAU = Math.PI * 2;

function shortestAngleDelta(from: number, to: number): number {
  let delta = (to - from) % TAU;
  if (delta > Math.PI) delta -= TAU;
  else if (delta < -Math.PI) delta += TAU;
  return delta;
}

function wrapAngle(angle: number): number {
  let wrapped = angle % TAU;
  if (wrapped > Math.PI) wrapped -= TAU;
  else if (wrapped < -Math.PI) wrapped += TAU;
  return wrapped;
}

/** Interpolates boat pose between fixed simulation steps for smooth rendering at any display rate. */
export class BoatPoseInterpolator {
  private prevX = 0;
  private prevZ = 0;
  private prevHeading = 0;
  private readonly pose = { x: 0, z: 0, heading: 0 };

  public reset(boat: BoatSimulation): void {
    this.prevX = boat.x;
    this.prevZ = boat.z;
    this.prevHeading = boat.heading;
  }

  /** Captures the pre-step pose; call at the start of each fixed simulation step before movement. */
  public capture(boat: BoatSimulation): void {
    this.prevX = boat.x;
    this.prevZ = boat.z;
    this.prevHeading = boat.heading;
  }

  public shift(dx: number, dz: number): void {
    this.prevX += dx;
    this.prevZ += dz;
  }

  /** Returns a reused pose sample; do not retain the returned object across frames. */
  public sample(boat: BoatSimulation, alpha: number): { x: number; z: number; heading: number } {
    const pose = this.pose;
    pose.x = this.prevX + (boat.x - this.prevX) * alpha;
    pose.z = this.prevZ + (boat.z - this.prevZ) * alpha;
    const delta = shortestAngleDelta(this.prevHeading, boat.heading);
    pose.heading = wrapAngle(this.prevHeading + delta * alpha);
    return pose;
  }
}
