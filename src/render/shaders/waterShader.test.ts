import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WaterSurfaceFilter } from './waterShader';
import waterSrc from './waterShader.ts?raw';

const BASE_PARAMS = {
  waveSpeed: 0.28,
  waveScale: 1.0,
  causticStrength: 0.08,
  horizonBandY: 0.08,
  sheenColor: [170, 204, 224] as [number, number, number],
  sheenIntensity: 0.14,
};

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
      { originIsoRelCamX: 10, originIsoRelCamY: -5, dirX: 0, dirZ: 1, length: 320, strength: 0.8 },
    );
    expect((u.uCurrentDir as Float32Array)[2]).toBeGreaterThan(0);
  });
});
