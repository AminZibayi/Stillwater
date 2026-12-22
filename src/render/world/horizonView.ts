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
): void {
  g.clear();
  const safeW = Math.max(1, viewW);
  const rimHex = rgbToHex(palette.horizonRim);
  const parallaxX = camX * HORIZON_CREST.parallax;

  // Single crisp pale-cream hand-inked horizon line (10px step hugs the GPU clip tightly)
  g.moveTo(0, sampleHorizonY(0, camX));
  for (let sx = 10; sx <= safeW + 10; sx += 10) {
    g.lineTo(sx, sampleHorizonY(sx, camX));
  }
  g.stroke({ width: 1.45, color: rimHex, alpha: 0.78 });

  // Sparse delicate 3-blade grass tufts along the upper bank (reacting to wind/weather)
  const swayFreq = weather === 'breeze' ? 3.2 : weather === 'rain' ? 2.6 : 1.4;
  const swayAmp = weather === 'breeze' ? 3.4 : weather === 'rain' ? 2.4 : 1.6;
  const step = 190;
  const firstIdx = Math.floor(parallaxX / step) - 1;
  const lastIdx = Math.ceil((parallaxX + safeW) / step) + 1;
  for (let idx = firstIdx; idx <= lastIdx; idx++) {
    const hash = Math.sin(idx * 91.7) * 43758.5453;
    const frac = hash - Math.floor(hash);
    if (frac < 0.38) continue;
    const sx = idx * step + frac * 110 - parallaxX;
    if (sx < -20 || sx > safeW + 20) continue;
    const sy = sampleHorizonY(sx, camX) - 1;
    const sway = Math.sin(nowSec * swayFreq + idx) * swayAmp;
    for (let b = -1; b <= 1; b++) {
      g.moveTo(sx + b * 2.4, sy)
        .lineTo(sx + b * 4.2 + sway, sy - (6.5 + (b === 0 ? 3.5 : 0)))
        .stroke({ width: 1.05, color: rimHex, alpha: 0.68, cap: 'round' });
    }
  }
}
