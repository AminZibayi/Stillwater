import { HORIZON_CREST, sampleHorizonY } from '@/render/shaders/horizonCurve';
import { resolveSkyState } from '@/render/shaders/skyShader';
import skySrc from '@/render/shaders/skyShader.ts?raw';
import { describe, expect, it } from 'vitest';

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
});
