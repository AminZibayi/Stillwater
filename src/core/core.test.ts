import { describe, expect, it, vi } from 'vitest';
import { EventBus } from './eventBus';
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

  it('EventBus subscribes, emits, and unsubscribes cleanly', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    const off = bus.on('wildlife:frogLeaped', fn);
    bus.emit('wildlife:frogLeaped', { wx: 10, wz: 20 });
    expect(fn).toHaveBeenCalledWith({ wx: 10, wz: 20 });
    off();
    bus.emit('wildlife:frogLeaped', { wx: 30, wz: 40 });
    expect(fn).toHaveBeenCalledTimes(1);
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

  it('math and 16x8 torus helpers behave consistently', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    const arr = ['a'];
    expect(addUnique(arr, 'a')).toBe(false);
    expect(addUnique(arr, 'b')).toBe(true);
    expect(WORLD_CHUNKS_X).toBe(16);
    expect(WORLD_CHUNKS_Z).toBe(8);
    expect(CHUNK_SIZE).toBe(940);
    expect(wrapChunkX(8)).toBe(-8);
    expect(wrapChunkZ(4)).toBe(-4);
    expect(toroidalDeltaX(-7500, 7500)).toBeCloseTo(-(16 * 940 - 15000));
    expect(toroidalDeltaZ(0, 0)).toBe(0);
  });
});
