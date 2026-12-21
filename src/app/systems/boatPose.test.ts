import type { BoatSimulation } from '@/sim/physics/rowingSim';
import { describe, expect, it } from 'vitest';
import { BoatPoseInterpolator } from './boatPose';

function createBoat(x: number, z: number, heading: number): BoatSimulation {
  return { x, z, heading } as BoatSimulation;
}

describe('src/app/systems/BoatPoseInterpolator', () => {
  it('interpolates x, z, and heading at alpha 0, 0.5, and 1', () => {
    const boat = createBoat(100, 200, 0.5);
    const interpolator = new BoatPoseInterpolator();
    interpolator.reset(boat);
    interpolator.capture(boat);
    boat.x = 140;
    boat.z = 180;
    boat.heading = 1.5;

    const at0 = interpolator.sample(boat, 0);
    expect(at0).toEqual({ x: 100, z: 200, heading: 0.5 });

    const atHalf = interpolator.sample(boat, 0.5);
    expect(atHalf.x).toBeCloseTo(120, 6);
    expect(atHalf.z).toBeCloseTo(190, 6);
    expect(atHalf.heading).toBeCloseTo(1.0, 6);

    const at1 = interpolator.sample(boat, 1);
    expect(at1.x).toBeCloseTo(140, 6);
    expect(at1.z).toBeCloseTo(180, 6);
    expect(at1.heading).toBeCloseTo(1.5, 6);
  });

  it('interpolates heading across the +/-PI wrap using the shortest arc', () => {
    const boat = createBoat(0, 0, 3.0);
    const interpolator = new BoatPoseInterpolator();
    interpolator.reset(boat);
    boat.heading = -2.8;

    const atHalf = interpolator.sample(boat, 0.5).heading;
    expect(atHalf).toBeCloseTo(-3.04159265, 6);
    expect(Math.abs(interpolator.sample(boat, 1).heading - -2.8)).toBeLessThan(1e-6);
    expect(interpolator.sample(boat, 0).heading).toBeCloseTo(3.0, 6);
  });

  it('shifts the previous pose with the world seam wrap', () => {
    const boat = createBoat(7500, 100, 0.25);
    const interpolator = new BoatPoseInterpolator();
    interpolator.reset(boat);
    interpolator.capture(boat);
    boat.x -= 15040;
    boat.z += 7520;
    interpolator.shift(-15040, 7520);

    const at0 = interpolator.sample(boat, 0);
    expect(at0.x).toBe(7500 - 15040);
    expect(at0.z).toBe(100 + 7520);

    boat.x += 30;
    boat.z += 10;
    const atHalf = interpolator.sample(boat, 0.5);
    expect(atHalf.x).toBe(7500 - 15040 + 15);
    expect(atHalf.z).toBe(100 + 7520 + 5);
  });

  it('reset re-anchors the previous pose and sample reuses one result object', () => {
    const boat = createBoat(10, 20, 0.3);
    const interpolator = new BoatPoseInterpolator();
    interpolator.reset(boat);
    boat.x = 50;
    boat.z = 60;
    boat.heading = 1.1;
    interpolator.reset(boat);
    boat.x = 70;
    boat.z = 80;
    boat.heading = 1.5;

    const first = interpolator.sample(boat, 0.5);
    const second = interpolator.sample(boat, 0.5);
    expect(second).toBe(first);
    expect(first).toEqual({ x: 60, z: 70, heading: 1.3 });
  });
});
