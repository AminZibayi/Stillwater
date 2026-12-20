import { describe, expect, it } from 'vitest';
import { OriginShiftRegistry } from './originShift';

describe('src/core/OriginShiftRegistry', () => {
  it('pins: applies shift vector synchronously in registration order', () => {
    const reg = new OriginShiftRegistry();
    const log: Array<[string, number, number]> = [];

    reg.register({ shiftOrigin: (dx, dz) => log.push(['boat', dx, dz]) });
    reg.register({ shiftOrigin: (dx, dz) => log.push(['camera', dx, dz]) });
    reg.register({ shiftOrigin: (dx, dz) => log.push(['world', dx, dz]) });
    reg.register({ shiftOrigin: (dx, dz) => log.push(['audio', dx, dz]) });

    reg.shiftAll(-4000, 2000);

    expect(log).toEqual([
      ['boat', -4000, 2000],
      ['camera', -4000, 2000],
      ['world', -4000, 2000],
      ['audio', -4000, 2000],
    ]);
  });
});
