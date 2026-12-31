import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { TimeOfDay, WeatherMode } from '@/content/palettes';
import { HORIZON_CREST, sampleHorizonY } from '@/render/shaders/horizonCurve';
import { resolveSkyState, type SkyMoodState, stepSkyMoodState } from '@/render/shaders/skyMood';
import { SkyCanopyFilter } from '@/render/shaders/skyShader';
import skySrc from '@/render/shaders/skyShader.ts?raw';

const TIMES = ['dawn', 'jade', 'dusk', 'midnight'] as const;
const WEATHERS = ['still', 'breeze', 'mist', 'rain'] as const;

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

describe('horizonCurve thin sky rim', () => {
  it('pins the original 22px horizon baseline and 38px sky sprite height', () => {
    expect(HORIZON_CREST.baseY).toBe(22);
    expect(HORIZON_CREST.spriteHeightPx).toBe(38);
  });

  it('always reserves full crest amplitude + AA headroom inside the sky sprite', () => {
    const maxAmp = HORIZON_CREST.amp1 + HORIZON_CREST.amp2 + HORIZON_CREST.amp3;
    expect(HORIZON_CREST.baseY - maxAmp).toBeGreaterThan(0);
    expect(HORIZON_CREST.baseY + maxAmp).toBeLessThan(HORIZON_CREST.spriteHeightPx);
    for (let x = 0; x <= 1600; x += 40) {
      const y = sampleHorizonY(x, 420);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(HORIZON_CREST.spriteHeightPx);
    }
  });
});

describe('resolveSkyState strict presence matrix', () => {
  it('shows only the sun in dawn, jade, and dusk clear skies', () => {
    for (const time of ['dawn', 'jade', 'dusk'] as const) {
      const state = resolveSkyState(time, 'still');
      expect(state.sunVisibility).toBe(1);
      expect(state.moonVisibility).toBe(0);
      expect(state.starIntensity).toBe(0);
      expect(state.cloudCover).toBe(0);
    }
    expect(resolveSkyState('midnight', 'still').sunVisibility).toBe(0);
  });

  it('shows only the moon and stars in a clear midnight sky', () => {
    const midnight = resolveSkyState('midnight', 'still');
    expect(midnight.sunVisibility).toBe(0);
    expect(midnight.moonVisibility).toBe(1);
    expect(midnight.starIntensity).toBeGreaterThan(0.9);
    expect(midnight.cloudCover).toBe(0);
  });

  it('never stacks sun and moon or shows stars/celestials in forbidden hours/weather', () => {
    for (const time of TIMES) {
      for (const weather of WEATHERS) {
        const state = resolveSkyState(time, weather);
        expect(state.sunVisibility > 0 && state.moonVisibility > 0).toBe(false);
        if (time !== 'midnight') expect(state.starIntensity).toBe(0);
        if (weather === 'mist') expect(state.starIntensity).toBe(0);
        if (weather === 'rain') {
          expect(state.sunVisibility).toBe(0);
          expect(state.moonVisibility).toBe(0);
          expect(state.starIntensity).toBe(0);
        }
      }
    }
  });

  it('gates cloud cover strictly by weather: still 0, breeze 0.44, mist 0.74, rain 0.92', () => {
    expect(resolveSkyState('jade', 'still').cloudCover).toBe(0);
    expect(resolveSkyState('jade', 'breeze').cloudCover).toBeGreaterThan(0.4);
    expect(resolveSkyState('jade', 'mist').cloudCover).toBeGreaterThan(0.65);
    expect(resolveSkyState('jade', 'rain').cloudCover).toBeGreaterThan(0.85);
  });

  it('keeps eligible celestials visible through breeze and softens them in mist', () => {
    expect(resolveSkyState('dusk', 'breeze').sunVisibility).toBeGreaterThan(0.9);
    expect(resolveSkyState('dusk', 'breeze').starIntensity).toBe(0);
    expect(resolveSkyState('midnight', 'breeze').moonVisibility).toBeGreaterThan(0.9);
    expect(resolveSkyState('midnight', 'breeze').starIntensity).toBeGreaterThan(0.8);
    expect(resolveSkyState('midnight', 'mist').moonVisibility).toBeCloseTo(0.35);
    expect(resolveSkyState('dusk', 'mist').sunVisibility).toBeCloseTo(0.35);
  });

  it('pins fixed pixel radii and celestial anchors calibrated to the 22px rim', () => {
    expect(resolveSkyState('dawn', 'still')).toMatchObject({
      sunNx: 0.72,
      sunRelY: 0.92,
      sunRadiusPx: 7.5,
      moonRadiusPx: 5.5,
    });
    expect(resolveSkyState('jade', 'still')).toMatchObject({
      sunNx: 0.56,
      sunRelY: 0.36,
      sunRadiusPx: 5.5,
    });
    expect(resolveSkyState('dusk', 'still')).toMatchObject({
      sunNx: 0.28,
      sunRelY: 0.94,
      sunRadiusPx: 8.0,
    });
    expect(resolveSkyState('midnight', 'still')).toMatchObject({
      moonNx: 0.66,
      moonRelY: 0.42,
      moonRadiusPx: 5.5,
    });
  });
});

describe('stepSkyMoodState smooth transitions', () => {
  const tick = (
    state: SkyMoodState,
    dt: number,
    time: TimeOfDay,
    weather: WeatherMode = 'still',
  ) => {
    stepSkyMoodState(state, resolveSkyState(time, weather), dt);
  };

  it('cross-fades sun and moon across dusk -> midnight instead of snapping', () => {
    const state = resolveSkyState('dusk', 'still');
    expect(state.sunVisibility).toBe(1);
    expect(state.moonVisibility).toBe(0);

    // One frame after the hour change both bodies remain partially visible.
    tick(state, 1 / 60, 'midnight');
    expect(state.sunVisibility).toBeGreaterThan(0.95);
    expect(state.moonVisibility).toBeGreaterThan(0);
    expect(state.moonVisibility).toBeLessThan(0.1);
    expect(state.starIntensity).toBeGreaterThan(0);
    expect(state.starIntensity).toBeLessThan(0.1);

    for (let i = 0; i < 600; i++) tick(state, 1 / 60, 'midnight');
    expect(state.sunVisibility).toBeLessThan(0.001);
    expect(state.moonVisibility).toBeGreaterThan(0.999);
    expect(state.starIntensity).toBeGreaterThan(0.95);
  });

  it('fades celestials smoothly on weather-only changes (still -> rain)', () => {
    const state = resolveSkyState('dusk', 'still');
    tick(state, 1 / 60, 'dusk', 'rain');

    expect(state.sunVisibility).toBeGreaterThan(0.95);
    expect(state.cloudCover).toBeGreaterThan(0);
    expect(state.cloudCover).toBeLessThan(0.05);

    for (let i = 0; i < 600; i++) tick(state, 1 / 60, 'dusk', 'rain');
    expect(state.sunVisibility).toBeLessThan(0.001);
    expect(state.cloudCover).toBeGreaterThan(0.9);
  });
});

describe('SkyCanopyFilter.snapTo', () => {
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

  it('immediately snaps dusk -> dawn colors, celestials, clouds, and weather in one call', () => {
    const filter = new SkyCanopyFilter();
    filter.update(1 / 60, 1.5, 240, 1280, 38, 'dusk', 'rain', 0.4, 1);

    const dawn = resolveSkyState('dawn', 'mist');
    filter.snapTo('dawn', 'mist', 0.85, 0.5);

    const u = filter.resources.skyUniforms.uniforms;
    const zc = u.uZenithColor as Float32Array;
    const mc = u.uMidColor as Float32Array;
    const hc = u.uHorizonColor as Float32Array;
    const sp = u.uSunParams as Float32Array;
    const mp = u.uMoonParams as Float32Array;
    const w = u.uWeather as Float32Array;
    const res = u.uResolution as Float32Array;

    expect(zc[0]).toBeCloseTo(dawn.zenith[0] / 255, 5);
    expect(zc[1]).toBeCloseTo(dawn.zenith[1] / 255, 5);
    expect(zc[2]).toBeCloseTo(dawn.zenith[2] / 255, 5);
    expect(mc[0]).toBeCloseTo(dawn.mid[0] / 255, 5);
    expect(mc[3]).toBeCloseTo(dawn.cloudCover, 5);
    expect(hc[0]).toBeCloseTo(dawn.horizon[0] / 255, 5);
    expect(hc[1]).toBeCloseTo(dawn.horizon[1] / 255, 5);
    expect(hc[2]).toBeCloseTo(dawn.horizon[2] / 255, 5);
    expect(sp[0]).toBeCloseTo(dawn.sunNx, 5);
    expect(sp[3]).toBeCloseTo(dawn.sunVisibility, 5);
    expect(mp[3]).toBeCloseTo(dawn.moonVisibility, 5);
    expect(w[0]).toBe(1);
    expect(w[1]).toBe(0);
    expect(w[2]).toBe(0);
    expect(w[3]).toBeCloseTo(0.85, 5);
    // Preserves previously synced resolution/camera uniforms.
    expect(res[0]).toBe(1280);
    expect(res[2]).toBe(240);
    expect(res[3]).toBeCloseTo(1.5, 5);
  });

  it('snaps stars and moon immediately for midnight still and respects starAlphaMul', () => {
    const filter = new SkyCanopyFilter();
    filter.snapTo('dusk', 'still');
    filter.snapTo('midnight', 'still', 1, 0.5);

    const midnight = resolveSkyState('midnight', 'still');
    const u = filter.resources.skyUniforms.uniforms;
    const zc = u.uZenithColor as Float32Array;
    const sp = u.uSunParams as Float32Array;
    const mp = u.uMoonParams as Float32Array;
    const w = u.uWeather as Float32Array;

    expect(sp[3]).toBe(0);
    expect(mp[3]).toBe(1);
    expect(zc[3]).toBeCloseTo(midnight.starIntensity * 0.5, 5);
    expect(w[0]).toBe(0);
    expect(w[1]).toBe(0);
    expect(w[2]).toBe(0);
    expect(w[3]).toBe(1);
  });
});

describe('SkyCanopyFilter shader hygiene', () => {
  const glsl = extractShader(skySrc, 'GL_FRAG');
  const wgsl = extractShader(skySrc, 'WGSL_SRC');

  it('keeps GLSL and WGSL crest clipping tight and identical', () => {
    expect(glsl).toContain('smoothstep(shorePxY - 0.65, shorePxY + 0.65, fragPx.y)');
    expect(wgsl).toContain('smoothstep(shorePxY - 0.65, shorePxY + 0.65, fragPx.y)');
  });

  it('never emits inverted constant smoothstep edges (undefined in WGSL)', () => {
    expect(invertedConstantSmoothsteps(glsl)).toEqual([]);
    expect(invertedConstantSmoothsteps(wgsl)).toEqual([]);
  });

  it('avoids pow() of a possibly negative moon-ring distance (NaN in WGSL)', () => {
    expect(glsl).not.toMatch(/pow\(\s*\(\s*dMoon/);
    expect(wgsl).not.toMatch(/pow\(\s*\(\s*dMoon/);
    expect(glsl).toContain('exp(-(ringD * ringD))');
    expect(wgsl).toContain('exp(-(ringD * ringD))');
  });

  it('early-outs disabled clouds, stars, sun, and moon below visibility epsilon', () => {
    for (const source of [glsl, wgsl]) {
      expect(source).toContain('if (cloudCover > 0.005)');
      expect(source).toContain('if (starVis > 0.005');
      expect(source).toContain('if (sunHaloVis > 0.005)');
      expect(source).toContain('if (moonHaloVis > 0.005)');
    }
  });

  it('fades cloud alpha across the cloudCover early-out threshold', () => {
    for (const source of [glsl, wgsl]) {
      expect(source).toContain('cloudFade = smoothstep(0.005, 0.08, cloudCover)');
      expect(source).toContain('cloudDensity * maxOpacity * cloudFade');
    }
  });
});
