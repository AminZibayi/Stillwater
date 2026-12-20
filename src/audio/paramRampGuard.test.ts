import { describe, expect, it, vi } from 'vitest';
import { ParamRampGuard } from './paramRampGuard';

describe('src/audio/ParamRampGuard', () => {
  it('skips redundant rampTo calls within epsilon or minIntervalMs', () => {
    const param = { rampTo: vi.fn() };
    const guard = new ParamRampGuard(0.005, 50);

    expect(guard.update(param, 0.1, 0.15, 0)).toBe(true);
    // Within epsilon -> skipped
    expect(guard.update(param, 0.102, 0.15, 100)).toBe(false);
    // Outside epsilon but within 50ms -> skipped
    expect(guard.update(param, 0.2, 0.15, 30)).toBe(false);
    // Outside epsilon and >= 50ms -> applied
    expect(guard.update(param, 0.2, 0.15, 60)).toBe(true);
    expect(param.rampTo).toHaveBeenCalledTimes(2);
  });
});
