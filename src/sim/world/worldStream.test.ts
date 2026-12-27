import { describe, expect, it, vi } from 'vitest';
import {
  computeChunkCoverage,
  computeChunkStreamWindow,
  resolveChunkTopology,
} from './chunkTopology';
import { SimTimerQueue } from './simTimerQueue';

describe('src/sim/world headless streaming & timers', () => {
  it('resolveChunkTopology wraps render coordinates onto canonical 24x12 torus', () => {
    const origin = resolveChunkTopology(0, 0);
    const wrapped = resolveChunkTopology(24, 12);
    expect(origin.isOrigin).toBe(true);
    expect(wrapped.canonKey).toBe(origin.canonKey);
    expect(wrapped.biome.id).toBe(origin.biome.id);
    expect(wrapped.renderKey).toBe('24,12');
  });

  it('computeChunkCoverage keeps load window strictly inside keep hysteresis window', () => {
    const win = computeChunkStreamWindow(0, 0, 1280, 720, 1.0);
    expect(win.load.maxCx).toBeGreaterThanOrEqual(win.load.minCx);
    expect(win.keep.minCx).toBeLessThanOrEqual(win.load.minCx);
    expect(win.keep.maxCx).toBeGreaterThanOrEqual(win.load.maxCx);

    const cov = computeChunkCoverage(0, 0, {
      camX: 0,
      camZ: 0,
      viewW: 1280,
      viewH: 720,
      zoom: 1.0,
    });
    expect(cov.keep.minCx).toBeLessThanOrEqual(cov.load.minCx);
    expect(cov.keep.maxCx).toBeGreaterThanOrEqual(cov.load.maxCx);
    expect(cov.keep.minCz).toBeLessThanOrEqual(cov.load.minCz);
    expect(cov.keep.maxCz).toBeGreaterThanOrEqual(cov.load.maxCz);
  });

  it('SimTimerQueue fires acoustic chime events deterministically on sim clock', () => {
    const q = new SimTimerQueue();
    const fired = vi.fn();
    q.schedule(10.5, '0,0', 's_origin');
    q.schedule(10.2, '1,0', 's_east');

    q.drainDue(10.1, fired);
    expect(fired).not.toHaveBeenCalled();

    q.drainDue(10.25, fired);
    expect(fired).toHaveBeenCalledTimes(1);
    expect(fired).toHaveBeenCalledWith({ dueAtSec: 10.2, chunkKey: '1,0', lanternId: 's_east' });

    q.drainDue(10.6, fired);
    expect(fired).toHaveBeenCalledTimes(2);
    expect(q.size).toBe(0);
  });
});
