import { formatNumber, m } from '../../platform/i18n';
import type { HudDom } from './hudDom';
import type { UiController } from './types';

const COMPASS_STAR_RADIUS_PX = 25;

export type TelemetryDom = Pick<
  HudDom,
  'compassNeedle' | 'compassClueStar' | 'coordsText' | 'speedText'
>;

/** Dirty-checked compass/telemetry HUD updates. */
export class TelemetryController implements UiController {
  private lastCompassTransform = '';
  private lastCoordsText = '';
  private lastSpeedText = '';

  constructor(private readonly dom: TelemetryDom) {}

  public setCompassGlint(intensity: number): void {
    const active = intensity > 0.05;
    this.dom.compassNeedle.classList.toggle('glint', active);
    this.dom.compassNeedle.style.filter = active
      ? `drop-shadow(0 0 ${(4 + intensity * 7).toFixed(1)}px rgba(242, 194, 124, ${(0.55 + intensity * 0.45).toFixed(2)}))`
      : '';
  }

  public setCompassTarget(bearingRad: number | null, alignmentIntensity: number): void {
    this.setCompassGlint(alignmentIntensity);
    const star = this.dom.compassClueStar;
    if (!star) return;
    if (bearingRad === null || !Number.isFinite(bearingRad)) {
      star.classList.add('hidden');
      star.classList.remove('aligned');
      return;
    }
    const sx = Math.cos(bearingRad) * COMPASS_STAR_RADIUS_PX;
    const sy = Math.sin(bearingRad) * COMPASS_STAR_RADIUS_PX;
    star.classList.remove('hidden');
    star.classList.toggle('aligned', alignmentIntensity > 0.05);
    star.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
  }

  public updateTelemetry(
    x: number,
    z: number,
    heading: number,
    speed: number,
    motorActive = false,
  ): void {
    const deg = (heading * 180) / Math.PI + 90;
    const transform = `rotate(${deg.toFixed(1)}deg)`;
    if (transform !== this.lastCompassTransform) {
      this.lastCompassTransform = transform;
      this.dom.compassNeedle.style.transform = transform;
    }

    const ns =
      z <= 0
        ? m.compass_coord({
            meters: formatNumber(Math.round(-z / 10)),
            dir: m.compass_north_short(),
          })
        : m.compass_coord({
            meters: formatNumber(Math.round(z / 10)),
            dir: m.compass_south_short(),
          });
    const ew =
      x >= 0
        ? m.compass_coord({
            meters: formatNumber(Math.round(x / 10)),
            dir: m.compass_east_short(),
          })
        : m.compass_coord({
            meters: formatNumber(Math.round(-x / 10)),
            dir: m.compass_west_short(),
          });
    const coordsStr = m.compass_coords({ ns, ew });
    if (coordsStr !== this.lastCoordsText) {
      this.lastCoordsText = coordsStr;
      this.dom.coordsText.textContent = coordsStr;
    }

    const kt = formatNumber(speed / 28, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    const verb = motorActive
      ? m.compass_verb_cruising()
      : speed > 58
        ? m.compass_verb_rowing()
        : speed > 14
          ? m.compass_verb_gliding()
          : m.compass_verb_resting();
    const speedStr = m.compass_speed({ verb, kt });
    if (speedStr !== this.lastSpeedText) {
      this.lastSpeedText = speedStr;
      this.dom.speedText.textContent = speedStr;
    }
  }

  public dispose(): void {
    this.lastCompassTransform = '';
    this.lastCoordsText = '';
    this.lastSpeedText = '';
  }
}
