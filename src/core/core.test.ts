import { describe, expect, it, vi } from 'vitest';
import {
  CHUNK_SIZE,
  ISO_SQUASH,
  isoToWorld,
  isoToWorldInto,
  worldToIso,
  worldToIsoInto,
} from './iso';
import { addUnique, clamp, lerp } from './math';
import { OriginShiftRegistry } from './originShift';
import { SeededRng } from './prng';
import {
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Z,
  toroidalDeltaX,
  toroidalDeltaZ,
  wrapChunkX,
  wrapChunkZ,
} from './torus';

describe('src/core primitives', () => {
  it('zero-alloc worldToIsoInto and isoToWorldInto match allocating helpers', () => {
    const iso = { x: 0, y: 0 };
    const world = { x: 0, z: 0 };
    worldToIsoInto(120, -250, iso);
    expect(iso).toEqual(worldToIso(120, -250));
    expect(iso.y).toBeCloseTo(-250 * ISO_SQUASH);

    isoToWorldInto(iso.x, iso.y, world);
    expect(world).toEqual(isoToWorld(iso.x, iso.y));
    expect(world.z).toBeCloseTo(-250);
  });

  it('OriginShiftRegistry dispatches shifts to all registered targets', () => {
    const reg = new OriginShiftRegistry();
    const a = { shiftOrigin: vi.fn() };
    const b = { shiftOrigin: vi.fn() };
    const offA = reg.register(a);
    reg.register(b);
    reg.shiftAll(100, -50);
    expect(a.shiftOrigin).toHaveBeenCalledWith(100, -50);
    expect(b.shiftOrigin).toHaveBeenCalledWith(100, -50);
    offA();
    reg.shiftAll(5, 5);
    expect(a.shiftOrigin).toHaveBeenCalledTimes(1);
    expect(b.shiftOrigin).toHaveBeenCalledTimes(2);
  });

  it('SeededRng is deterministic for identical seeds', () => {
    const r1 = new SeededRng('stillwater-seed');
    const r2 = new SeededRng('stillwater-seed');
    expect([r1.next(), r1.range(1, 5), r1.int(0, 10)]).toEqual([
      r2.next(),
      r2.range(1, 5),
      r2.int(0, 10),
    ]);
  });

  it('math and 24x12 torus helpers behave consistently', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    const arr = ['a'];
    expect(addUnique(arr, 'a')).toBe(false);
    expect(addUnique(arr, 'b')).toBe(true);
    expect(WORLD_CHUNKS_X).toBe(24);
    expect(WORLD_CHUNKS_Z).toBe(12);
    expect(CHUNK_SIZE).toBe(940);
    expect(wrapChunkX(12)).toBe(-12);
    expect(wrapChunkX(-13)).toBe(11);
    expect(wrapChunkZ(6)).toBe(-6);
    expect(wrapChunkZ(-7)).toBe(5);
    expect(toroidalDeltaX(-11000, 11000)).toBeCloseTo(-(24 * 940 - 22000));
    expect(toroidalDeltaZ(0, 0)).toBe(0);
  });
});
