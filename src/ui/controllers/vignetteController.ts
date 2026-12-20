import type { RGB } from '../../content/palettes';
import type { UiController } from './types';

/** Dirty-checked CSS custom property updater for the viewport vignette tint and alpha. */
export class VignetteController implements UiController {
  private lastRgb = '';
  private lastAlpha = '';

  public update(rgb: RGB, strength: number): void {
    const rgbStr = `${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}`;
    const alphaStr = strength.toFixed(3);
    const root = document.documentElement.style;
    if (rgbStr !== this.lastRgb) {
      this.lastRgb = rgbStr;
      root.setProperty('--vignette-rgb', rgbStr);
    }
    if (alphaStr !== this.lastAlpha) {
      this.lastAlpha = alphaStr;
      root.setProperty('--vignette-alpha', alphaStr);
    }
  }

  public dispose(): void {
    this.lastRgb = '';
    this.lastAlpha = '';
  }
}
