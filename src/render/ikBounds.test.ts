import { describe, expect, it } from 'vitest';
import { solveTwoBoneIK } from '../sim/physics/rowingSim';

const UPPER_ARM = 14.2;
const FOREARM = 13.8;

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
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
