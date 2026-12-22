import {
  HORIZON_CREST,
  getHorizonBaseY,
  getSkySpriteHeightPx,
  sampleHorizonY,
} from '@/render/shaders/horizonCurve';
import { resolveSkyState } from '@/render/shaders/skyShader';
import { describe, expect, it } from 'vitest';

describe('horizonCurve responsive sky canopy', () => {
  it('expands the sky canopy proportionally to viewport height within safe bounds', () => {
    expect(getHorizonBaseY(undefined)).toBe(HORIZON_CREST.baseY);
    expect(getHorizonBaseY(400)).toBe(HORIZON_CREST.minBaseY);
    expect(getHorizonBaseY(800)).toBe(116);
    expect(getHorizonBaseY(1440)).toBe(HORIZON_CREST.maxBaseY);
  });

  it('always reserves full crest amplitude + AA headroom inside sky sprite height', () => {
    const maxAmp = HORIZON_CREST.amp1 + HORIZON_CREST.amp2 + HORIZON_CREST.amp3;
    for (const vh of [500, 720, 1080]) {
      const baseY = getHorizonBaseY(vh);
      const spriteH = getSkySpriteHeightPx(vh);
      expect(spriteH).toBeGreaterThan(baseY + maxAmp);
      for (let x = 0; x <= 1600; x += 80) {
        const y = sampleHorizonY(x, 420, baseY);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(spriteH);
      }
    }
  });
});

describe('resolveSkyState celestial & weather visibility', () => {
  it('shows the sun in dawn, jade, and dusk, and hides it at midnight', () => {
    expect(resolveSkyState('dawn', 'still').sunVisibility).toBeGreaterThan(0.8);
    expect(resolveSkyState('jade', 'still').sunVisibility).toBe(1);
    expect(resolveSkyState('dusk', 'still').sunVisibility).toBeGreaterThan(0.8);
    expect(resolveSkyState('midnight', 'still').sunVisibility).toBe(0);
  });

  it('shows the moon at midnight, dusk, and dawn, and hides it in jade daytime', () => {
    expect(resolveSkyState('midnight', 'still').moonVisibility).toBe(1);
    expect(resolveSkyState('dusk', 'still').moonVisibility).toBeGreaterThan(0.35);
    expect(resolveSkyState('dawn', 'still').moonVisibility).toBeGreaterThan(0.2);
    expect(resolveSkyState('jade', 'still').moonVisibility).toBe(0);
  });

  it('shows stars at midnight and dusk, and suppresses them in jade daytime or rain', () => {
    expect(resolveSkyState('midnight', 'still').starIntensity).toBeGreaterThan(0.9);
    expect(resolveSkyState('dusk', 'still').starIntensity).toBeGreaterThan(0.3);
    expect(resolveSkyState('jade', 'still').starIntensity).toBe(0);
    expect(resolveSkyState('midnight', 'rain').starIntensity).toBe(0);
    expect(resolveSkyState('midnight', 'mist').starIntensity).toBeLessThan(0.25);
  });

  it('scales cloud cover up from still -> breeze -> mist -> rain and dims celestials in storms', () => {
    const still = resolveSkyState('jade', 'still');
    const breeze = resolveSkyState('jade', 'breeze');
    const mist = resolveSkyState('jade', 'mist');
    const rain = resolveSkyState('jade', 'rain');

    expect(breeze.cloudCover).toBeGreaterThan(still.cloudCover);
    expect(mist.cloudCover).toBeGreaterThan(breeze.cloudCover);
    expect(rain.cloudCover).toBeGreaterThan(mist.cloudCover);
    expect(rain.sunVisibility).toBeLessThan(0.2);
    expect(resolveSkyState('midnight', 'rain').moonVisibility).toBeLessThan(0.2);
  });
});
