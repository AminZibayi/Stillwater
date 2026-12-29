import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WaterSurfaceFilter } from './waterShader';
import waterSrc from './waterShader.ts?raw';

function extractShader(source: string, binding: string): string {
  return source.split(`const ${binding} = \``)[1]?.split('`;')[0] ?? '';
}

function invertedConstantSmoothsteps(source: string): string[] {
  const bad: string[] = [];
  for (const match of source.matchAll(
    /smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g,
  )) {
    if (Number(match[1]) >= Number(match[2])) {
      bad.push(match[0]);
    }
  }
  return bad;
}

const BASE_PARAMS = {
  waveSpeed: 0.28,
  waveScale: 1.0,
  causticStrength: 0.08,
  horizonBandY: 0.08,
  sheenColor: [170, 204, 224] as [number, number, number],
  sheenIntensity: 0.14,
};

describe('WaterSurfaceFilter', () => {
  beforeAll(() => {
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => null,
      }),
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('never emits inverted constant smoothstep edges (undefined in WGSL)', () => {
    expect(invertedConstantSmoothsteps(extractShader(waterSrc, 'GL_FRAG'))).toEqual([]);
    expect(invertedConstantSmoothsteps(extractShader(waterSrc, 'WGSL_SRC'))).toEqual([]);
  });

  it('keeps water currents off by default and activates only when WaterCurrentInput is passed', () => {
    const filter = new WaterSurfaceFilter();
    filter.update(
      1,
      0,
      0,
      1280,
      720,
      [24, 34, 42],
      [18, 26, 33],
      BASE_PARAMS,
      1,
      undefined,
      1,
      'still',
      1,
      {
        boatIsoRelCamX: 0,
        boatIsoRelCamY: 0,
        dirX: 1,
        dirZ: 0,
        targetDist: 280,
      },
    );
    const u = filter.resources.waterUniforms.uniforms;
    expect((u.uCurrentDir as Float32Array)[2]).toBe(0);

    filter.update(
      2,
      0,
      0,
      1280,
      720,
      [24, 34, 42],
      [18, 26, 33],
      BASE_PARAMS,
      1,
      undefined,
      1,
      'still',
      1,
      null,
      { originIsoRelCamX: 10, originIsoRelCamY: -5, dirX: 0, dirZ: 1, length: 320, strength: 0.8 },
    );
    expect((u.uCurrentDir as Float32Array)[2]).toBeGreaterThan(0);
  });

  it('supports overlapping GPU bell waves and close-range non-directional fallback', () => {
    const filter = new WaterSurfaceFilter();
    filter.update(
      0,
      0,
      0,
      1280,
      720,
      [24, 34, 42],
      [18, 26, 33],
      BASE_PARAMS,
      1,
      undefined,
      1,
      'still',
      1,
      {
        boatIsoRelCamX: 0,
        boatIsoRelCamY: 0,
        dirX: 1,
        dirZ: 0,
        targetDist: 240,
      },
    );
    filter.triggerBellWave();
    filter.update(
      0.4,
      0,
      0,
      1280,
      720,
      [24, 34, 42],
      [18, 26, 33],
      BASE_PARAMS,
      1,
      undefined,
      1,
      'still',
      1,
      null,
    );
    filter.triggerBellWave();
    filter.update(
      0.8,
      0,
      0,
      1280,
      720,
      [24, 34, 42],
      [18, 26, 33],
      BASE_PARAMS,
      1,
      undefined,
      1,
      'still',
      1,
      null,
    );

    const u = filter.resources.waterUniforms.uniforms;
    const d0 = u.uBellDir0 as Float32Array;
    const d1 = u.uBellDir1 as Float32Array;
    // Slot 0: directional arc; Slot 1: close-range / no-target fallback pulse
    expect(d0[2]).toBe(1);
    expect(d0[3]).toBeGreaterThan(0);
    expect(d1[2]).toBe(0);
    expect(d1[3]).toBeGreaterThan(0);
  });
});
