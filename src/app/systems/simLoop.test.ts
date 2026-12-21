import { describe, expect, it } from 'vitest';
import { FIXED_STEP_SEC, FixedStepLoop, isFixedStepFlagEnabled } from './simLoop';

function runAtHz(hz: number, totalSec: number): { steps: number; x: number } {
  const loop = new FixedStepLoop(FIXED_STEP_SEC);
  const dt = 1 / hz;
  const frames = Math.round(totalSec * hz);
  let x = 0;
  let v = 12;
  let steps = 0;
  for (let i = 0; i < frames; i++) {
    const res = loop.advance(dt, (stepDt) => {
      v *= 0.99;
      x += v * stepDt;
    });
    steps += res.steps;
  }
  return { steps, x };
}

describe('src/app/systems/FixedStepLoop', () => {
  it('produces identical simulation displacement at 30 Hz, 60 Hz, and 144 Hz', () => {
    const r30 = runAtHz(30, 5);
    const r60 = runAtHz(60, 5);
    const r144 = runAtHz(144, 5);

    expect(r30.steps).toBe(300);
    expect(r60.steps).toBe(300);
    expect(r144.steps).toBe(300);
    expect(Math.abs(r30.x - r60.x)).toBeLessThan(1e-6);
    expect(Math.abs(r144.x - r60.x)).toBeLessThan(1e-6);
  });

  it('clamps huge frame spikes to MAX_SUBSTEPS_PER_FRAME without spiraling', () => {
    const loop = new FixedStepLoop(FIXED_STEP_SEC, 0.1, 5);
    let calls = 0;
    const res = loop.advance(2.5, () => {
      calls++;
    });
    expect(calls).toBe(5);
    expect(res.steps).toBe(5);
    expect(res.alpha).toBeGreaterThanOrEqual(0);
    expect(res.alpha).toBeLessThan(1);
  });

  it('defaults fixed stepping on and parses ?fixedStep=0 opt-out safely', () => {
    expect(isFixedStepFlagEnabled('?fixedStep=1')).toBe(true);
    expect(isFixedStepFlagEnabled('?fixedStep=0')).toBe(false);
    expect(isFixedStepFlagEnabled('?fixedStep=false')).toBe(false);
    expect(isFixedStepFlagEnabled('')).toBe(true);
  });

  it('keeps alpha strictly in [0, 1) on exact cap boundary and ignores non-positive dt', () => {
    const loop = new FixedStepLoop(FIXED_STEP_SEC, 0.1, 5);
    const nonPos = loop.advance(Number.NaN, () => {});
    expect(nonPos).toEqual({ steps: 0, alpha: 0 });

    const exactCap = loop.advance(6 * FIXED_STEP_SEC, () => {});
    expect(exactCap.steps).toBe(5);
    expect(exactCap.alpha).toBeGreaterThanOrEqual(0);
    expect(exactCap.alpha).toBeLessThan(1);
  });
});
