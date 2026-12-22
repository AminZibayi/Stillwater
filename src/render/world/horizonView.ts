import { type PondPalette, type WeatherMode, rgbToHex } from '@/content/palettes';
import { HORIZON_CREST, sampleHorizonY } from '@/render/shaders/horizonCurve';
import type { Graphics } from 'pixi.js';

export function renderHorizonLineView(
  g: Graphics,
  nowSec: number,
  camX: number,
  viewW: number,
  palette: PondPalette,
  weather: WeatherMode = 'still',
  baseY: number = HORIZON_CREST.baseY,
): void {
  g.clear();
  const safeW = Math.max(1, viewW);
  const rimHex = rgbToHex(palette.horizonRim);
  const bankHex = rgbToHex(palette.horizonBank);
  const parallaxX = camX * HORIZON_CREST.parallax;

  // Soft distant atmospheric shoreline ridge directly along the curved crest
  g.moveTo(0, sampleHorizonY(0, camX, baseY));
  for (let sx = 10; sx <= safeW + 10; sx += 10) {
    g.lineTo(sx, sampleHorizonY(sx, camX, baseY));
  }
  g.stroke({ width: 3.2, color: bankHex, alpha: 0.34 });

  // Single crisp pale-cream hand-inked horizon line (10px step hugs the GPU clip tightly)
  g.moveTo(0, sampleHorizonY(0, camX, baseY));
  for (let sx = 10; sx <= safeW + 10; sx += 10) {
    g.lineTo(sx, sampleHorizonY(sx, camX, baseY));
  }
  g.stroke({ width: 1.45, color: rimHex, alpha: 0.8 });

  // Sparse delicate 3-blade grass tufts & occasional distant reed stalks along the upper bank
  const swayFreq = weather === 'breeze' ? 3.2 : weather === 'rain' ? 2.6 : 1.4;
  const swayAmp = weather === 'breeze' ? 3.8 : weather === 'rain' ? 2.6 : 1.6;
  const step = 176;
  const firstIdx = Math.floor(parallaxX / step) - 1;
  const lastIdx = Math.ceil((parallaxX + safeW) / step) + 1;
  for (let idx = firstIdx; idx <= lastIdx; idx++) {
    const hash = Math.sin(idx * 91.7) * 43758.5453;
    const frac = hash - Math.floor(hash);
    if (frac < 0.34) continue;
    const sx = idx * step + frac * 110 - parallaxX;
    if (sx < -24 || sx > safeW + 24) continue;
    const sy = sampleHorizonY(sx, camX, baseY) - 1;
    const sway = Math.sin(nowSec * swayFreq + idx) * swayAmp;
    for (let b = -1; b <= 1; b++) {
      const bladeH = 7 + (b === 0 ? 4 : 0) + frac * 2.2;
      g.moveTo(sx + b * 2.5, sy)
        .lineTo(sx + b * 4.4 + sway, sy - bladeH)
        .stroke({ width: 1.05, color: rimHex, alpha: 0.66, cap: 'round' });
    }
    // Occasional taller distant reed silhouette to frame the wider sky canopy
    if (frac > 0.78) {
      const reedH = 14 + (frac - 0.78) * 26;
      const tipX = sx + 7 + sway * 1.35;
      const tipY = sy - reedH;
      g.moveTo(sx + 5.5, sy)
        .quadraticCurveTo(sx + 6.2 + sway * 0.55, sy - reedH * 0.55, tipX, tipY)
        .stroke({ width: 1.0, color: rimHex, alpha: 0.52, cap: 'round' });
    }
  }
}
