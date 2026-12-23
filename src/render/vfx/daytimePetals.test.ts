import type { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { DaytimePetalsLayer } from './daytimePetals';

interface FakeGfx {
  calls: string[];
  moveTo: () => FakeGfx;
  lineTo: () => FakeGfx;
  closePath: () => FakeGfx;
  fill: () => FakeGfx;
  stroke: () => FakeGfx;
}

function createFakeGfx(): FakeGfx {
  const calls: string[] = [];
  const gfx: FakeGfx = {
    calls,
    moveTo: () => {
      calls.push('moveTo');
      return gfx;
    },
    lineTo: () => {
      calls.push('lineTo');
      return gfx;
    },
    closePath: () => {
      calls.push('closePath');
      return gfx;
    },
    fill: () => {
      calls.push('fill');
      return gfx;
    },
    stroke: () => {
      calls.push('stroke');
      return gfx;
    },
  };
  return gfx;
}

function runFrames(
  layer: DaytimePetalsLayer,
  gfx: FakeGfx,
  daylightFactor: number,
  frames: number,
): void {
  for (let i = 0; i < frames; i++) {
    layer.updateAndRender(
      1 / 30,
      i / 30,
      0,
      0,
      0,
      0,
      1280,
      720,
      daylightFactor,
      { x: 400, z: 0, passiveStrength: 0.75 },
      gfx as unknown as Graphics,
    );
  }
}

describe('DaytimePetalsLayer', () => {
  it('stays invisible through midnight (no draw calls)', () => {
    const layer = new DaytimePetalsLayer();
    const gfx = createFakeGfx();
    runFrames(layer, gfx, 0, 40);
    expect(gfx.calls).toEqual([]);
  });

  it('draws floating petals and sunlit glints at jade daylight', () => {
    const layer = new DaytimePetalsLayer();
    const gfx = createFakeGfx();
    // 2.5s at 30fps: crossfade reaches full weight, particles seed, glints shimmer
    runFrames(layer, gfx, 1, 75);
    expect(gfx.calls.filter((c) => c === 'fill').length).toBeGreaterThan(0);
    expect(gfx.calls.filter((c) => c === 'stroke').length).toBeGreaterThan(0);
  });

  it('crossfades back out and stops drawing when the Hour turns to midnight', () => {
    const layer = new DaytimePetalsLayer();
    const gfx = createFakeGfx();
    runFrames(layer, gfx, 1, 60);
    // ~4s of midnight frames lets dayWeight decay below the visibility threshold
    runFrames(layer, gfx, 0, 125);
    gfx.calls.length = 0;
    runFrames(layer, gfx, 0, 40);
    expect(gfx.calls).toEqual([]);
  });
});
