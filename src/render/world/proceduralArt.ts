import type { Graphics, GraphicsContext } from 'pixi.js';
import type { BiomeId } from '../../content/biomes';
import {
  type PondPalette,
  type RGB,
  type TimeOfDay,
  type WeatherMode,
  lerpRgb,
  rgbToHex,
} from '../../content/palettes';
import { ISO_SQUASH } from '../../core/iso';
import { clamp, lerp } from '../../core/math';
import type { BottleVisualVariant } from '../textures';
import type { HeronPuzzlePhase } from './worldTypes';

const INK = 0x10161b;

export function mixColor(baseHex: number, tintRgb: RGB, t: number): number {
  const r = (baseHex >> 16) & 255;
  const g = (baseHex >> 8) & 255;
  const b = baseHex & 255;
  return rgbToHex(lerpRgb([r, g, b], tintRgb, t));
}

/** Maps the active pond mood/biome to sea-green daytime glass or warm lantern amber. */
export function resolveBottleVisualVariant(
  paletteName: string,
  biomeId?: BiomeId,
): BottleVisualVariant {
  if (
    biomeId === 'lantern_cove' ||
    paletteName === 'Amber Dusk' ||
    paletteName === 'Midnight Pond'
  ) {
    return 'amber-glass';
  }
  return 'sea-glass';
}

/** Coupled dual-frequency heave and its analytic derivative (rad/s amplitude units). */
export function computeBottleHeave(
  nowSec: number,
  phase: number,
): { heave: number; bobDeriv: number } {
  return {
    heave: Math.sin(nowSec * 1.35 + phase) * 2.1 + Math.sin(nowSec * 0.62 + phase * 1.7) * 1.05,
    bobDeriv:
      Math.cos(nowSec * 1.35 + phase) * 1.35 * 2.1 +
      Math.cos(nowSec * 0.62 + phase * 1.7) * 0.62 * 1.05,
  };
}

export interface ArticulatedFishStyle {
  bodyColor: number;
  bellyColor?: number;
  finColor: number;
  outlineColor: number;
  outlineAlpha: number;
  bodyAlpha: number;
  finAlpha: number;
  isKoi?: boolean;
  rippleColor: number;
}

/**
 * Renders an editorial hand-inked 6-node S-curve articulated fish (used for both
 * Golden Koi visitors and underwater PondFish) with traveling-wave spine motion,
 * feathering pectoral & pelvic fins, a silk-lagged forked veil tail, dorsal ridge,
 * and Kohaku/Yamabuki koi markings.
 */
export function drawArticulatedFish(
  g: Graphics,
  cx: number,
  cy: number,
  ang: number,
  size: number,
  phase: number,
  style: ArticulatedFishStyle,
): void {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const nx = -sa;
  const ny = ca;

  // 6 spine nodes from snout (0) to tail peduncle (5) with progressive S-curve undulation
  const totalLen = size * 2.1;
  // Koi carry a rounder, fuller profile; pond fish keep the slimmer teardrop
  const widths = style.isKoi
    ? [0.14, 0.4, 0.42, 0.32, 0.18, 0.08]
    : [0.06, 0.34, 0.37, 0.25, 0.12, 0.05];
  const waveAmp = style.isKoi ? size * 0.24 : size * 0.2;
  const spineX: number[] = [];
  const spineY: number[] = [];
  const leftX: number[] = [];
  const leftY: number[] = [];
  const rightX: number[] = [];
  const rightY: number[] = [];

  for (let i = 0; i < 6; i++) {
    const s = i / 5;
    const along = size * 0.92 - s * totalLen;
    // Snout stays poised; mid-body and peduncle carry the traveling S-wave
    const lat = Math.sin(phase - s * 3.1) * (s * s) * waveAmp;
    const px = cx + ca * along + nx * lat;
    const py = cy + sa * along + ny * lat;
    spineX.push(px);
    spineY.push(py);
    const halfW = size * widths[i];
    leftX.push(px + nx * halfW);
    leftY.push(py + ny * halfW);
    rightX.push(px - nx * halfW);
    rightY.push(py - ny * halfW);
  }

  // Soft underwater cast shadow offset below the swimming fish
  const shOffX = 2.6;
  const shOffY = 4.2;
  g.moveTo(spineX[0] + shOffX, spineY[0] + shOffY);
  for (let i = 1; i < 6; i++) {
    g.lineTo(leftX[i] + shOffX, leftY[i] + shOffY);
  }
  for (let i = 5; i >= 1; i--) {
    g.lineTo(rightX[i] + shOffX, rightY[i] + shOffY);
  }
  g.closePath().fill({ color: 0x060b10, alpha: style.bodyAlpha * 0.22 });

  // Silk-lagged flowing veil tail extending from peduncle (node 5)
  const tailLag = Math.sin(phase - 3.9) * waveAmp * 1.35;
  const tailLen = size * (style.isKoi ? 0.8 : 0.64);
  const tailSpread = size * (style.isKoi ? 0.36 : 0.3);
  const tBaseX = spineX[5];
  const tBaseY = spineY[5];
  const tMidX = tBaseX - ca * tailLen * 0.52 + nx * tailLag * 0.55;
  const tMidY = tBaseY - sa * tailLen * 0.52 + ny * tailLag * 0.55;
  const tForkX = tBaseX - ca * tailLen * 0.62 + nx * tailLag * 0.75;
  const tForkY = tBaseY - sa * tailLen * 0.62 + ny * tailLag * 0.75;
  let tTipX: number;
  let tTipY: number;
  if (style.isKoi) {
    // Koi: single soft rounded silk-veil lobe (no sharp fork)
    tTipX = tBaseX - ca * tailLen * 0.92 + nx * tailLag * 0.9;
    tTipY = tBaseY - sa * tailLen * 0.92 + ny * tailLag * 0.9;
    g.moveTo(tBaseX, tBaseY)
      .quadraticCurveTo(tMidX + nx * tailSpread * 0.8, tMidY + ny * tailSpread * 0.8, tTipX, tTipY)
      .quadraticCurveTo(
        tMidX - nx * tailSpread * 0.8,
        tMidY - ny * tailSpread * 0.8,
        tBaseX,
        tBaseY,
      )
      .closePath()
      .fill({ color: style.finColor, alpha: style.finAlpha * 0.85 })
      .stroke({ width: 0.8, color: style.outlineColor, alpha: style.outlineAlpha * 0.55 });
  } else {
    // Pond fish: forked veil tail with crisp notches
    const tLeftX = tBaseX - ca * tailLen + nx * (tailLag + tailSpread);
    const tLeftY = tBaseY - sa * tailLen + ny * (tailLag + tailSpread);
    const tRightX = tBaseX - ca * tailLen + nx * (tailLag - tailSpread);
    const tRightY = tBaseY - sa * tailLen + ny * (tailLag - tailSpread);
    tTipX = tForkX;
    tTipY = tForkY;
    g.moveTo(tBaseX, tBaseY)
      .quadraticCurveTo(
        tMidX + nx * tailSpread * 0.5,
        tMidY + ny * tailSpread * 0.5,
        tLeftX,
        tLeftY,
      )
      .quadraticCurveTo(tForkX, tForkY, tRightX, tRightY)
      .quadraticCurveTo(
        tMidX - nx * tailSpread * 0.5,
        tMidY - ny * tailSpread * 0.5,
        tBaseX,
        tBaseY,
      )
      .closePath()
      .fill({ color: style.finColor, alpha: style.finAlpha })
      .stroke({ width: 0.8, color: style.outlineColor, alpha: style.outlineAlpha * 0.7 });
  }

  // Sculpted smooth fish body contour tracing left & right spine walls
  g.moveTo(spineX[0], spineY[0])
    .quadraticCurveTo(leftX[1], leftY[1], leftX[2], leftY[2])
    .quadraticCurveTo(leftX[3], leftY[3], leftX[4], leftY[4])
    .lineTo(spineX[5], spineY[5])
    .lineTo(rightX[4], rightY[4])
    .quadraticCurveTo(rightX[3], rightY[3], rightX[2], rightY[2])
    .quadraticCurveTo(rightX[1], rightY[1], spineX[0], spineY[0])
    .closePath()
    .fill({ color: style.bodyColor, alpha: style.bodyAlpha })
    .stroke({
      width: style.isKoi ? 1.15 : 0.9,
      color: style.outlineColor,
      alpha: style.outlineAlpha,
    });

  if (style.isKoi) {
    // Luminous cream belly shimmer + vermilion Kohaku saddle patches along the spine
    if (style.bellyColor !== undefined) {
      g.moveTo(spineX[0] - ca * size * 0.12, spineY[0] - sa * size * 0.12)
        .quadraticCurveTo(
          (spineX[1] + leftX[1]) * 0.5,
          (spineY[1] + leftY[1]) * 0.5,
          spineX[3],
          spineY[3],
        )
        .quadraticCurveTo(
          (spineX[1] + rightX[1]) * 0.5,
          (spineY[1] + rightY[1]) * 0.5,
          spineX[0] - ca * size * 0.12,
          spineY[0] - sa * size * 0.12,
        )
        .closePath()
        .fill({ color: style.bellyColor, alpha: style.bodyAlpha * 0.55 });
    }

    // Two organic vermilion-red Nishikigoi markings
    g.circle(spineX[1] - ca * size * 0.08, spineY[1] - sa * size * 0.08, size * 0.24).fill({
      color: 0xd95638,
      alpha: style.bodyAlpha * 0.85,
    });
    g.circle(spineX[3], spineY[3], size * 0.16).fill({
      color: 0xd95638,
      alpha: style.bodyAlpha * 0.78,
    });

    // Translucent undulating dorsal fin ridge along spine nodes 1 -> 4
    g.moveTo(spineX[1], spineY[1])
      .quadraticCurveTo(
        spineX[2] + nx * Math.sin(phase - 1.5) * 1.4,
        spineY[2] + ny * Math.sin(phase - 1.5) * 1.4,
        spineX[4],
        spineY[4],
      )
      .stroke({ width: 1.45, color: 0xfbf1d8, alpha: style.bodyAlpha * 0.72, cap: 'round' });
  } else {
    // Subtle dorsal spine line on regular pond fish
    g.moveTo(spineX[1], spineY[1])
      .quadraticCurveTo(spineX[2], spineY[2], spineX[4], spineY[4])
      .stroke({
        width: 0.9,
        color: style.outlineColor,
        alpha: style.outlineAlpha * 0.45,
        cap: 'round',
      });
  }

  // Delicate trailing wake shimmer behind the tail tip
  g.moveTo(tTipX - ca * 2.5, tTipY - sa * 2.5)
    .quadraticCurveTo(
      tTipX - ca * 7.5 + nx * tailLag * 0.3,
      tTipY - sa * 7.5 + ny * tailLag * 0.3,
      tTipX - ca * 13,
      tTipY - sa * 13,
    )
    .stroke({ width: 0.85, color: style.rippleColor, alpha: style.bodyAlpha * 0.3, cap: 'round' });
}

/**
 * Draws a properly proportioned editorial Wading Heron (~44px tall) perched on a
 * boardwalk plank with bent tarsus joints, layered folded wing coverts, graceful
 * S-curved neck, crown crest plume, golden dagger beak, live inverted water
 * reflection, and distinct watch posture telegraph (erect neck, golden eye glint, alert ripple).
 */
export function drawPerchedHeron(
  g: Graphics,
  ox: number,
  oy: number,
  nowSec: number,
  phase: number,
  hState: HeronPuzzlePhase = 'idle',
  palette?: PondPalette,
): void {
  const isWatching = hState === 'watch';
  const breath = Math.sin(nowSec * (isWatching ? 2.4 : 1.45) + phase) * 0.55;
  // Occasional gentle peer downward when idle; attentive erect poise when watching
  const scanCycle = Math.sin(nowSec * 0.55 + phase * 1.3);
  const peer = isWatching ? 0 : clamp((scanCycle - 0.55) / 0.45, 0, 1);
  const watchLift = isWatching ? 1 : 0;
  const plumeSway = Math.sin(nowSec * (isWatching ? 3.8 : 2.1) + phase) * (isWatching ? 1.8 : 1.3);

  // Live inverted shimmering water reflection directly beneath the boardwalk plank
  const refColor = palette ? mixColor(0x8ea3b2, palette.waveStroke, 0.35) : 0x7b93a2;
  const refY = oy + 12;
  const refShimmer1 = Math.sin(nowSec * 2.8 + phase) * 1.6;
  const refShimmer2 = Math.sin(nowSec * 3.4 + phase + 1.3) * 1.9;
  const refShimmer3 = Math.sin(nowSec * 2.3 + phase + 2.5) * 1.4;
  // Reflected slender legs
  g.moveTo(ox - 2.2 + refShimmer1 * 0.4, refY)
    .lineTo(ox - 3.6 + refShimmer1 * 0.6, refY + 6.5)
    .moveTo(ox + 2.2 + refShimmer1 * 0.4, refY)
    .lineTo(ox + 0.8 + refShimmer1 * 0.6, refY + 6.8)
    .stroke({ width: 1.0, color: refColor, alpha: 0.18, cap: 'round' });
  // Reflected slate torso shimmer bands
  g.ellipse(ox - 0.5 + refShimmer2, refY + 11.5, 9.2, 3.6).fill({
    color: refColor,
    alpha: 0.19,
  });
  g.ellipse(ox + 1.2 - refShimmer2 * 0.7, refY + 15.2, 6.8, 2.2).fill({
    color: 0xcbd8e0,
    alpha: 0.14,
  });
  // Reflected inverted S-neck & head shimmer
  const refHeadX = ox + 8.5 + peer * 3.2 - watchLift * 1.6 + refShimmer3;
  const refHeadY = refY + 22.5 + watchLift * 4.0 - peer * 2.5;
  g.moveTo(ox + 5.2 + refShimmer2 * 0.6, refY + 12.5)
    .quadraticCurveTo(ox + 10.2 + refShimmer3 * 0.8, refY + 17.5, refHeadX, refHeadY)
    .stroke({ width: 2.2, color: 0xd6e1e7, alpha: 0.17, cap: 'round' });
  g.ellipse(refHeadX + 1.8, refHeadY + 0.8, 4.6, 1.5).fill({
    color: refColor,
    alpha: 0.14,
  });

  // Alert water ripple ring beneath the heron while watching
  if (isWatching) {
    const alertPhase = (nowSec * 1.35 + phase) % 1;
    const alertR = 14 + alertPhase * 18;
    const alertA = (1 - alertPhase) * 0.58;
    g.ellipse(ox + 1, oy + 9.5, alertR, alertR * ISO_SQUASH).stroke({
      width: 1.25,
      color: 0xf4cf76,
      alpha: alertA,
    });
    const alertPhase2 = (nowSec * 1.35 + phase + 0.5) % 1;
    const alertR2 = 14 + alertPhase2 * 18;
    g.ellipse(ox + 1, oy + 9.5, alertR2, alertR2 * ISO_SQUASH).stroke({
      width: 0.9,
      color: 0xffe8a8,
      alpha: (1 - alertPhase2) * 0.36,
    });
  }

  // Soft cast shadow on the boardwalk plank
  g.ellipse(ox + 1.5, oy + 0.8, 10.5, 3.2).fill({ color: 0x060b10, alpha: 0.25 });

  // Slender wading legs with realistic backward-bending ankle ("knee") joints & splayed toes
  const legColor = 0x5c5b4e;
  // Back leg (slightly stepped aft)
  g.moveTo(ox - 1.5, oy - 16.5)
    .lineTo(ox - 4.2, oy - 8.5)
    .lineTo(ox - 2.6, oy)
    .stroke({ width: 1.3, color: INK, cap: 'round', join: 'round' });
  g.moveTo(ox - 1.5, oy - 16.5)
    .lineTo(ox - 4.2, oy - 8.5)
    .lineTo(ox - 2.6, oy)
    .stroke({ width: 0.85, color: legColor, cap: 'round', join: 'round' });
  // Front leg (poised weight-bearing)
  g.moveTo(ox + 2.2, oy - 16.5)
    .lineTo(ox + 0.2, oy - 8.2)
    .lineTo(ox + 2.4, oy)
    .stroke({ width: 1.35, color: INK, cap: 'round', join: 'round' });
  g.moveTo(ox + 2.2, oy - 16.5)
    .lineTo(ox + 0.2, oy - 8.2)
    .lineTo(ox + 2.4, oy)
    .stroke({ width: 0.9, color: legColor, cap: 'round', join: 'round' });
  // Delicate splayed toes gripping the timber
  g.moveTo(ox - 5.2, oy + 0.2)
    .lineTo(ox - 0.4, oy + 0.2)
    .moveTo(ox + 0.2, oy + 0.3)
    .lineTo(ox + 5.8, oy + 0.3)
    .stroke({ width: 1.0, color: INK, cap: 'round' });

  // Tapered tail feathers extending down-left
  g.moveTo(ox - 7.5, oy - 17.5)
    .lineTo(ox - 15.2, oy - 11.8)
    .lineTo(ox - 11.4, oy - 11.1)
    .lineTo(ox - 5.5, oy - 15.2)
    .closePath()
    .fill(0x4e5d6a)
    .stroke({ width: 1.05, color: INK, join: 'round' });

  // Sculpted teardrop torso (pale slate-grey & cream breast plumage)
  const wingLift = watchLift * 1.4;
  g.moveTo(ox - 9.5, oy - 16.2)
    .quadraticCurveTo(ox - 3.5, oy - 25.8 - breath - wingLift, ox + 6.8, oy - 23.0 - breath)
    .quadraticCurveTo(ox + 10.6, oy - 18.8 - breath * 0.5, ox + 5.2, oy - 14.8)
    .quadraticCurveTo(ox - 2.8, oy - 13.4, ox - 9.5, oy - 16.2)
    .closePath()
    .fill(0xa9bac7)
    .stroke({ width: 1.25, color: INK, join: 'round' });
  // Warm cream breast feather sheen
  g.ellipse(ox + 3.4, oy - 17.6 - breath * 0.3, 4.4, 2.5).fill({
    color: 0xe6e8e4,
    alpha: 0.62,
  });

  // Layered folded wing coverts (deep blue-slate + mid-slate + pale primary feather highlight)
  g.moveTo(ox - 9.4, oy - 16.2)
    .quadraticCurveTo(
      ox - 2.4,
      oy - 24.0 - breath - wingLift,
      ox + 5.0,
      oy - 20.8 - breath - wingLift * 0.5,
    )
    .quadraticCurveTo(ox + 0.6, oy - 15.4, ox - 9.4, oy - 16.2)
    .closePath()
    .fill(0x6b7e8e)
    .stroke({ width: 1.15, color: INK, join: 'round' });
  // Secondary feather scalloped layering lines
  g.moveTo(ox - 6.8, oy - 17.4)
    .quadraticCurveTo(ox - 1.5, oy - 21.0 - breath - wingLift * 0.7, ox + 2.8, oy - 19.6 - breath)
    .stroke({ width: 0.95, color: 0xc9d6df, alpha: 0.78, cap: 'round' });
  g.moveTo(ox - 8.2, oy - 15.8)
    .lineTo(ox - 4.2, oy - 16.5)
    .moveTo(ox - 5.2, oy - 15.6)
    .lineTo(ox - 1.4, oy - 16.6)
    .stroke({ width: 0.85, color: 0x394754, alpha: 0.7, cap: 'round' });

  // Graceful S-curved neck (tilts & stretches visibly taller during `watch`)
  const watchTurn = isWatching ? Math.sin(nowSec * 3.2 + phase) * 1.4 : 0;
  const headX = ox + 8.5 + peer * 3.8 - watchLift * 2.4 + watchTurn;
  const headY = oy - 38.2 - breath * 0.6 + peer * 5.2 - watchLift * 6.4;
  const neckCtrl1X = ox + 12.2 + peer * 1.4 - watchLift * 2.2;
  const neckCtrl1Y = oy - 26.5 - watchLift * 2.8;
  const neckCtrl2X = ox + 4.8 + peer * 2.4 - watchLift * 0.8;
  const neckCtrl2Y = oy - 34.5 + peer * 2.5 - watchLift * 4.5;
  g.moveTo(ox + 5.6, oy - 21.8 - breath)
    .bezierCurveTo(neckCtrl1X, neckCtrl1Y, neckCtrl2X, neckCtrl2Y, headX, headY)
    .stroke({ width: 4.6, color: INK, cap: 'round' });
  g.moveTo(ox + 5.6, oy - 21.8 - breath)
    .bezierCurveTo(neckCtrl1X, neckCtrl1Y, neckCtrl2X, neckCtrl2Y, headX, headY)
    .stroke({ width: 2.8, color: 0xd9e1e6, cap: 'round' });
  // Subtle dark neck-plume streak
  g.moveTo(ox + 6.4, oy - 22.8 - breath)
    .quadraticCurveTo(neckCtrl1X - 1.2, neckCtrl1Y + 0.5, headX - 0.6, headY + 2.4)
    .stroke({ width: 0.85, color: 0x4b5b69, alpha: 0.55, cap: 'round' });

  // Sculpted head + trailing dark slate crown crest plumes (bristled upright in `watch`)
  const plumeLift = watchLift * 3.2;
  g.moveTo(headX - 1.5, headY - 1.5)
    .quadraticCurveTo(
      headX - 6.4,
      headY - 2.8 - plumeLift + plumeSway * 0.4,
      headX - 10.4,
      headY + 0.2 - plumeLift + plumeSway,
    )
    .stroke({ width: 1.4, color: 0x222e38, cap: 'round' });
  g.moveTo(headX - 1.8, headY - 0.6)
    .quadraticCurveTo(
      headX - 5.2,
      headY - 1.4 - plumeLift * 0.7 + plumeSway * 0.3,
      headX - 8.2,
      headY + 1.3 - plumeLift * 0.6 + plumeSway * 0.8,
    )
    .stroke({ width: 0.95, color: 0x3b4956, cap: 'round' });

  g.ellipse(headX + 0.6, headY, 3.9, 2.8)
    .fill(0xe8ecee)
    .stroke({ width: 1.15, color: INK });
  // Dark crown stripe
  g.arc(headX + 0.2, headY - 0.4, 3.1, Math.PI * 1.05, Math.PI * 1.92).stroke({
    width: 1.4,
    color: 0x222e38,
    cap: 'round',
  });

  // Sharp golden-ochre dagger beak (angled level/alert during watch, downward when scanning)
  const beakTipX = headX + 12.6 - watchLift * 0.6;
  const beakTipY = headY + 0.8 + peer * 4.4 - watchLift * 2.6;
  g.moveTo(headX + 3.4, headY - 1.2)
    .lineTo(beakTipX, beakTipY)
    .lineTo(headX + 3.4, headY + 1.1)
    .closePath()
    .fill(0xdba752)
    .stroke({ width: 1.0, color: INK, join: 'round' });

  // Bright amber eye with dark pupil + luminous golden eye glint when watching
  const eyeX = headX + 1.9;
  const eyeY = headY - 0.4;
  g.circle(eyeX, eyeY, isWatching ? 1.3 : 1.05).fill(isWatching ? 0xffe47a : 0xf2cf68);
  g.circle(eyeX + 0.1, eyeY, 0.55).fill(INK);
  if (isWatching) {
    const glint = 0.65 + Math.sin(nowSec * 8.5) * 0.35;
    const arm = 3.2 + glint * 2.4;
    g.circle(eyeX, eyeY, 2.8 + glint * 1.2).fill({ color: 0xffe68a, alpha: 0.34 * glint });
    g.moveTo(eyeX - arm, eyeY)
      .lineTo(eyeX + arm, eyeY)
      .moveTo(eyeX, eyeY - arm)
      .lineTo(eyeX, eyeY + arm)
      .stroke({ width: 1.0, color: 0xfff8dc, alpha: 0.88 * glint, cap: 'round' });
  }
}

/**
 * Draws a majestic, two-jointed articulated Heron in flight (rendered on airLayer):
 * - True S-tucked neck & long straight trailing legs behind the tail
 * - Layered unfolding wing strokes (coverts + secondary + splayed primary tips)
 *   with realistic wrist phase lag and alternating slow beats + soaring glides.
 */
export function drawFlyingHeron(
  g: Graphics,
  fx: number,
  fy: number,
  dir: number,
  ft: number,
  alpha: number,
): void {
  if (alpha <= 0.01) return;

  // Alternate between 3 slow, powerful beats (~2.3 Hz) and serene soaring glides
  const cycle = ft % 2.4;
  const isGliding = ft > 0.95 && cycle > 1.55;
  const flapPhase = ft * 14.2;
  const glideBlend = isGliding
    ? clamp((cycle - 1.55) / 0.25, 0, 1) * clamp((2.4 - cycle) / 0.25, 0, 1)
    : 0;

  // Inner wing angle & phase-lagged outer primary wing angle (heavy downstroke, folded upstroke)
  const innerFlap = lerp(Math.sin(flapPhase) * 0.92, -0.18, glideBlend);
  const outerFlap = lerp(Math.sin(flapPhase - 0.65) * 1.24, 0.14, glideBlend);
  const bodyBob = lerp(-Math.sin(flapPhase) * 2.2, 0, glideBlend);

  const bx = fx;
  const by = fy + bodyBob;
  const legTuck = clamp((ft - 0.12) / 0.48, 0, 1);

  const drawWing = (isNear: boolean): void => {
    const shX = bx + dir * (isNear ? 1.5 : 3.2);
    const shY = by - (isNear ? 1.0 : 2.6);
    const scale = isNear ? 1.0 : 0.86;
    const innerY = shY + innerFlap * 15 * scale - (isNear ? 0 : 2);
    const wristX = shX - dir * 10.5 * scale;
    const tipX = wristX - dir * 16.5 * scale;
    const tipY = innerY + outerFlap * 17.5 * scale;
    const trailX = shX - dir * 9.5 * scale;
    const trailY = by + 2.8 + innerFlap * 5.2 * scale;

    const fillCol = isNear ? 0x9ab0bf : 0x677989;
    const midCol = isNear ? 0x6f8394 : 0x4f6170;
    const primaryCol = isNear ? 0x354452 : 0x293540;

    // Full wing silhouette
    g.moveTo(shX + dir * 2.5, shY)
      .quadraticCurveTo((shX + wristX) * 0.5, (shY + innerY) * 0.5 - 2.6, wristX, innerY)
      .lineTo(tipX, tipY)
      .quadraticCurveTo((tipX + trailX) * 0.5, (tipY + trailY) * 0.5 + 3.4, trailX, trailY)
      .closePath()
      .fill({ color: fillCol, alpha })
      .stroke({ width: 1.15, color: INK, alpha: alpha * 0.92, join: 'round' });

    // Layered secondary covert band across mid-wing
    g.moveTo(shX + dir * 0.8, shY + 0.6)
      .quadraticCurveTo(
        (shX + wristX) * 0.5,
        (shY + innerY) * 0.5,
        wristX + dir * 1.2,
        innerY + 1.4,
      )
      .lineTo(lerp(wristX, trailX, 0.55), lerp(innerY, trailY, 0.55) + 1.2)
      .lineTo(trailX + dir * 2.2, trailY - 0.8)
      .closePath()
      .fill({ color: midCol, alpha: alpha * 0.72 });

    // Darker outer primary feathers + splayed individual primary tip strokes
    g.moveTo(wristX, innerY)
      .lineTo(tipX, tipY)
      .lineTo(tipX + dir * 4.2, tipY + (outerFlap >= 0 ? -2.4 : 2.4))
      .lineTo(wristX + dir * 2.4, innerY + 3.4)
      .closePath()
      .fill({ color: primaryCol, alpha: alpha * 0.88 });
    for (let f = 0; f < 3; f++) {
      const ff = 0.72 + f * 0.14;
      const fx0 = lerp(wristX, tipX, ff);
      const fy0 = lerp(innerY, tipY, ff);
      const splayY = (outerFlap >= 0 ? -1 : 1) * (1.2 + f * 1.1);
      g.moveTo(fx0, fy0)
        .lineTo(fx0 - dir * (3.2 + f * 0.9), fy0 + splayY)
        .stroke({ width: 1.0, color: primaryCol, alpha: alpha * 0.86, cap: 'round' });
    }
  };

  drawWing(false);

  // Long slender trailing legs (dangle briefly during push-off, then stream straight aft)
  const legDrop = (1 - legTuck) * 14;
  const legBack = lerp(8, 22, legTuck);
  g.moveTo(bx - dir * 6, by + 1.5)
    .lineTo(bx - dir * (legBack + 1), by + 2.2 + legDrop)
    .moveTo(bx - dir * 5, by + 2.4)
    .lineTo(bx - dir * (legBack - 1.5), by + 3.6 + legDrop)
    .stroke({ width: 1.15, color: INK, alpha: alpha * 0.85, cap: 'round' });

  // Streamlined flying torso with cream under-breast highlight
  g.ellipse(bx, by, 10.8, 4.3)
    .fill({ color: 0xa6b6c2, alpha })
    .stroke({ width: 1.2, color: INK, alpha });
  g.ellipse(bx + dir * 1.8, by + 1.1, 6.2, 1.8).fill({ color: 0xe3e8ea, alpha: alpha * 0.55 });

  // Characteristic S-tucked heron neck + head + trailing crest plume + golden dagger beak
  const headX = bx + dir * 12.2;
  const headY = by - 2.2;
  g.moveTo(bx + dir * 7.5, by - 0.5)
    .quadraticCurveTo(bx + dir * 5.2, by - 5.2, headX, headY)
    .stroke({ width: 3.8, color: INK, alpha, cap: 'round' });
  g.moveTo(bx + dir * 7.5, by - 0.5)
    .quadraticCurveTo(bx + dir * 5.2, by - 5.2, headX, headY)
    .stroke({ width: 2.3, color: 0xd8e0e6, alpha, cap: 'round' });

  g.ellipse(headX, headY, 3.4, 2.3)
    .fill({ color: 0xe6ebee, alpha })
    .stroke({ width: 1.1, color: INK, alpha });
  g.moveTo(headX - dir * 2.2, headY - 1.2)
    .lineTo(headX - dir * 8.4, headY - 1.6)
    .stroke({ width: 1.15, color: 0x26323d, alpha, cap: 'round' });
  g.moveTo(headX + dir * 2.8, headY - 1.0)
    .lineTo(headX + dir * 11.8, headY + 0.2)
    .lineTo(headX + dir * 2.8, headY + 1.0)
    .closePath()
    .fill({ color: 0xdba752, alpha })
    .stroke({ width: 0.95, color: INK, alpha, join: 'round' });

  drawWing(true);
}

/**
 * High-craft procedural Japanese stone tōrō Shrine matching Stillwater's
 * hand-inked botanical watercolor style. Splits stone architecture (`g`)
 * from the GlowFilter-lit firebox core (`bg`) so stone ink stays razor sharp.
 */
export function drawProceduralStoneShrine(
  g: Graphics,
  bg: Graphics,
  nowSec: number,
  seed: number,
  lit: boolean,
  beckon: number,
  breath: number,
  isOpeningShrine: boolean,
  invitePulse: number,
  lanHex: number,
  lanRefHex: number,
): void {
  const sway = Math.sin(nowSec * 2.2 + seed) * 1.5;
  const activeGlow = lit || beckon > 0.1 || isOpeningShrine;

  // 1. Water contact shadow & multi-band shimmering reflection
  g.ellipse(0, 3.4, 14.5, 5.6).fill({ color: 0x162229, alpha: 0.34 });
  if (lit || beckon > 0.1) {
    const refA = lit ? 0.3 * breath : beckon * 0.15;
    g.ellipse(sway * 0.3, 9.6, 18.5 + Math.sin(nowSec * 2.2) * 1.4, 6.2).fill({
      color: lanRefHex,
      alpha: refA,
    });
    g.ellipse(sway * 0.75, 14.6, 12.2 * breath, 3.4).fill({
      color: 0xffdf94,
      alpha: refA * 0.72,
    });
    g.ellipse(sway * 1.15, 18.6, 7.2, 2.0).fill({
      color: lanRefHex,
      alpha: refA * 0.45,
    });
  }

  // Palette: weathered granite with warm sunlit left facet & cool shadow right facet
  const stoneDark = 0x3b464f;
  const stoneMid = 0x525f6a;
  const stoneLight = 0x697782;
  const stoneHighlight = 0x7e8c96;
  const mossDark = 0x4b634b;
  const mossLight = 0x67835f;

  // 2. Stepped chamfered hexagonal plinth (kiso)
  g.poly([-12.5, 2.0, -8.5, -1.8, 8.5, -1.8, 12.5, 2.0, 8.5, 5.2, -8.5, 5.2], true)
    .fill(stoneDark)
    .stroke({ width: 1.25, color: INK, join: 'round' });
  g.poly([-10.2, 1.2, -7.0, -1.6, 7.0, -1.6, 10.2, 1.2, 7.0, 3.6, -7.0, 3.6], true)
    .fill(stoneMid)
    .stroke({ width: 1.0, color: INK, alpha: 0.75, join: 'round' });
  // Sunlit left plinth bevel
  g.poly([-10.2, 1.2, -7.0, -1.6, -1.0, -1.6, -1.0, 3.6, -7.0, 3.6], true).fill({
    color: stoneLight,
    alpha: 0.42,
  });

  // 3. Tapered faceted stone pillar (sao) with carved collar band
  g.poly([-4.8, 0.8, -3.9, -13.6, 3.9, -13.6, 4.8, 0.8], true)
    .fill(stoneMid)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  // Left sunlit facet + subtle vertical chisel edge
  g.poly([-4.6, 0.6, -3.7, -13.4, -0.4, -13.4, -0.6, 0.6], true).fill({
    color: stoneLight,
    alpha: 0.55,
  });
  g.moveTo(-0.5, 0.5).lineTo(-0.4, -13.2).stroke({ width: 0.8, color: INK, alpha: 0.45 });
  // Carved horizontal collar ring mid-pillar
  g.roundRect(-4.9, -7.6, 9.8, 2.2, 0.9).fill(stoneHighlight).stroke({ width: 0.95, color: INK });

  // Moss tufts nestled along plinth & pillar base
  g.ellipse(-6.8, 1.6, 3.2, 1.4).fill(mossDark);
  g.ellipse(-6.2, 1.2, 2.0, 0.9).fill(mossLight);
  g.ellipse(5.8, 2.4, 2.4, 1.1).fill(mossDark);

  // 4. Flared lotus-petal platform (chūdai)
  g.poly([-4.4, -13.2, -9.2, -16.6, -7.4, -18.2, 7.4, -18.2, 9.2, -16.6, 4.4, -13.2], true)
    .fill(stoneLight)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  // Carved lotus-petal scallops on chūdai
  g.moveTo(-6.2, -16.2)
    .quadraticCurveTo(-4.0, -14.2, -2.0, -16.2)
    .quadraticCurveTo(0, -14.0, 2.0, -16.2)
    .quadraticCurveTo(4.0, -14.2, 6.2, -16.2)
    .stroke({ width: 0.85, color: INK, alpha: 0.55 });
  // Top ledge rim
  g.roundRect(-8.8, -19.0, 17.6, 2.4, 1.0).fill(stoneHighlight).stroke({ width: 1.1, color: INK });

  // 5. Open mullioned firebox (hibukuro)
  // Recessed dark interior backing
  g.rect(-6.4, -29.2, 12.8, 10.4).fill(0x212930).stroke({ width: 1.2, color: INK });

  // Glowing inner bulb & flame ONLY on `bg` (GlowFilter layer)
  if (activeGlow) {
    const bulbAlpha = lit
      ? 0.92
      : Math.max(beckon * 0.5, isOpeningShrine ? 0.36 + invitePulse * 0.24 : 0);
    const coreColor = isOpeningShrine ? 0xffdfa0 : lanHex;

    // Warm paper/stone interior wash
    bg.roundRect(-4.6, -27.8, 9.2, 8.2, 1.8).fill({
      color: coreColor,
      alpha: bulbAlpha * 0.88,
    });
    if (lit || isOpeningShrine) {
      const fScale = lit ? breath : 0.72 + invitePulse * 0.18;
      bg.ellipse(0, -23.6, 2.6 * fScale, 3.5 * fScale).fill({
        color: 0xfff8df,
        alpha: lit ? 0.96 : 0.72,
      });
    }
  }

  // Carved stone corner posts & subtle mullion lattice framing the firebox
  g.rect(-6.6, -29.2, 2.1, 10.4).fill(stoneLight).stroke({ width: 0.95, color: INK });
  g.rect(4.5, -29.2, 2.1, 10.4).fill(stoneDark).stroke({ width: 0.95, color: INK });
  // Lattice window bars are drawn on lanFrameGfx in the render loop,
  // above lanBulbGfx, so they remain crisp while the flame shines behind stone.

  // 6. Swept upturned pagoda roof (kasa) with shaded eaves & ridge ribs
  // Underside eave shadow
  g.poly([-14.6, -28.4, -12.6, -27.0, 12.6, -27.0, 14.6, -28.4], true)
    .fill(0x2b343c)
    .stroke({ width: 1.0, color: INK, join: 'round' });

  // Main curved pagoda roof silhouette
  g.moveTo(-14.6, -28.4)
    .quadraticCurveTo(-7.2, -31.8, -2.6, -37.2)
    .lineTo(2.6, -37.2)
    .quadraticCurveTo(7.2, -31.8, 14.6, -28.4)
    .quadraticCurveTo(0, -29.6, -14.6, -28.4)
    .closePath()
    .fill(stoneMid)
    .stroke({ width: 1.35, color: INK, join: 'round' });

  // Left sunlit roof slope highlight
  g.moveTo(-13.6, -28.6)
    .quadraticCurveTo(-6.8, -31.8, -2.2, -36.8)
    .lineTo(0, -36.8)
    .lineTo(-1.2, -29.2)
    .closePath()
    .fill({ color: stoneLight, alpha: 0.52 });

  // Crisp pagoda ridge ribs
  g.moveTo(-2.0, -36.8)
    .quadraticCurveTo(-5.8, -31.8, -11.4, -28.8)
    .moveTo(2.0, -36.8)
    .quadraticCurveTo(5.8, -31.8, 11.4, -28.8)
    .moveTo(0, -36.8)
    .lineTo(0, -29.2)
    .stroke({ width: 0.9, color: INK, alpha: 0.62, cap: 'round' });

  // Touch of moss on the left roof slope
  g.ellipse(-6.8, -31.6, 2.8, 1.1).fill({ color: mossDark, alpha: 0.85 });
  g.ellipse(-6.4, -31.9, 1.6, 0.65).fill({ color: mossLight, alpha: 0.85 });

  // 7. Carved lotus-bud finial (hōju)
  g.roundRect(-3.2, -38.4, 6.4, 1.8, 0.8).fill(stoneHighlight).stroke({ width: 0.95, color: INK });
  g.moveTo(0, -43.0)
    .quadraticCurveTo(2.6, -40.4, 2.0, -38.4)
    .lineTo(-2.0, -38.4)
    .quadraticCurveTo(-2.6, -40.4, 0, -43.0)
    .closePath()
    .fill(stoneHighlight)
    .stroke({ width: 1.1, color: INK, join: 'round' });
}

/**
 * Draws a mossy carved Stone Sundial with a bronze gnomon casting a live shadow
 * that rotates dynamically with `timeOfDay` (Dawn west, Jade short north, Dusk east, Midnight pale moon-shadow).
 */
export function drawProceduralSundial(
  g: Graphics,
  nowSec: number,
  timeOfDay: TimeOfDay,
  palette: PondPalette,
): void {
  g.clear();
  const stoneDark = mixColor(0x424d56, palette.bank, 0.28);
  const stoneMid = mixColor(0x5d6a74, palette.bank, 0.22);
  const stoneHi = mixColor(0x7c8a92, palette.bankRim, 0.18);
  const mossHex = rgbToHex(palette.bankMoss);

  // Carved octagonal plinth shadow & base
  g.ellipse(0, 2.2, 9.6, 4.6).fill({ color: 0x060b10, alpha: 0.26 });
  g.ellipse(0, 0.8, 8.6, 4.2).fill(stoneDark).stroke({ width: 1.15, color: INK });
  g.ellipse(0, -0.4, 6.8, 3.2).fill(stoneMid).stroke({ width: 0.95, color: INK });

  // Fluted stone pedestal column + moss patches
  g.roundRect(-4.4, -11.5, 8.8, 11.4, 1.3).fill(stoneMid).stroke({ width: 1.15, color: INK });
  g.moveTo(-1.6, -10.5)
    .lineTo(-1.6, -1.2)
    .moveTo(1.6, -10.5)
    .lineTo(1.6, -1.2)
    .stroke({ width: 0.75, color: stoneDark, alpha: 0.65 });
  // Moss cushions nestled on the pedestal base & shoulder
  g.ellipse(-4.6, 0.2, 2.8, 1.3).fill(mossHex).stroke({ width: 0.7, color: INK, alpha: 0.6 });
  g.ellipse(3.6, -9.8, 2.2, 1.0).fill(mossHex);

  // Stone dial table cap & engraved bronze dial plate
  g.ellipse(0, -12.4, 9.4, 4.9).fill(stoneHi).stroke({ width: 1.2, color: INK });
  g.ellipse(0, -12.9, 7.6, 3.8).fill(0xc9a45b).stroke({ width: 0.95, color: INK });
  // Delicate radial hour engravings along the upper arc
  for (let t = -3; t <= 3; t++) {
    const a = -Math.PI * 0.5 + t * 0.36;
    g.moveTo(Math.cos(a) * 4.8, -12.9 + Math.sin(a) * 2.4)
      .lineTo(Math.cos(a) * 6.8, -12.9 + Math.sin(a) * 3.4)
      .stroke({ width: 0.7, color: 0x5c4620, alpha: 0.65 });
  }

  // Live dynamic shadow cast by the gnomon according to TimeOfDay
  const shadowSpec: Record<
    TimeOfDay,
    { angle: number; len: number; color: number; alpha: number }
  > = {
    dawn: { angle: Math.PI * 0.94, len: 7.4, color: 0x1a222e, alpha: 0.58 },
    jade: { angle: -Math.PI * 0.48, len: 4.1, color: 0x152528, alpha: 0.64 },
    dusk: { angle: 0.06, len: 7.5, color: 0x201726, alpha: 0.6 },
    midnight: { angle: -Math.PI * 0.74, len: 6.1, color: 0xa2c0dc, alpha: 0.38 },
  };
  const sh = shadowSpec[timeOfDay];
  const tipX = Math.cos(sh.angle) * sh.len;
  const tipY = -12.9 + Math.sin(sh.angle) * sh.len * 0.52;
  const perpX = -Math.sin(sh.angle) * 1.15;
  const perpY = Math.cos(sh.angle) * 0.6;
  g.poly([perpX, -12.9 + perpY, tipX, tipY, -perpX, -12.9 - perpY], true).fill({
    color: sh.color,
    alpha: sh.alpha,
  });

  // Subtle moonlight rim glint at midnight
  if (timeOfDay === 'midnight') {
    const glint = 0.35 + Math.sin(nowSec * 1.8) * 0.15;
    g.arc(0, -12.9, 7.2, -Math.PI * 0.85, -Math.PI * 0.25).stroke({
      width: 0.95,
      color: 0xdceeff,
      alpha: glint,
    });
  }

  // Sculpted triangular bronze gnomon fin
  g.poly([-1.0, -12.6, 0.2, -19.6, 3.2, -12.4], true)
    .fill(0x9a7538)
    .stroke({ width: 1.0, color: INK, join: 'round' });
  g.moveTo(0.2, -19.4)
    .lineTo(2.7, -12.7)
    .stroke({ width: 0.9, color: 0xf0cc7d, alpha: 0.85, cap: 'round' });
}

/**
 * Draws a slender oxidized-brass Shrine Weather-Vane with a spinning directional
 * brass arrow and fluttering silk ribbon driven live by `weather`.
 */
export function drawProceduralWeatherVane(
  g: Graphics,
  nowSec: number,
  seedX: number,
  weather: WeatherMode,
): void {
  g.clear();

  // Weather-driven heading & ribbon aerodynamics
  let vaneAngle = Math.sin(nowSec * 0.45 + seedX * 0.01) * 0.28;
  let ribbonLen = 13;
  let ribbonDroop = 10.5;
  let flutterFreq = 1.6;
  let flutterAmp = 1.1;
  let ribbonColor = 0xc96b54;

  if (weather === 'breeze') {
    vaneAngle =
      -0.22 + Math.sin(nowSec * 2.8 + seedX * 0.01) * 0.34 + Math.sin(nowSec * 6.4) * 0.08;
    ribbonLen = 17.5;
    ribbonDroop = 1.4;
    flutterFreq = 7.4;
    flutterAmp = 2.6;
    ribbonColor = 0xd96e52;
  } else if (weather === 'mist') {
    vaneAngle = Math.sin(nowSec * 0.72 + seedX * 0.015) * 0.82;
    ribbonLen = 14.5;
    ribbonDroop = 7.8;
    flutterFreq = 2.1;
    flutterAmp = 1.4;
    ribbonColor = 0xc8cfc9;
  } else if (weather === 'rain') {
    vaneAngle = nowSec * 1.75 + Math.sin(nowSec * 4.2 + seedX * 0.01) * 0.42;
    ribbonLen = 15.5;
    ribbonDroop = 4.2;
    flutterFreq = 11.2;
    flutterAmp = 2.9;
    ribbonColor = 0xb54f40;
  }

  // Stone socket & slender oxidized-brass vertical post
  g.ellipse(0, 1.4, 5.8, 2.7).fill(0x3a444d).stroke({ width: 1.05, color: INK });
  g.moveTo(0, 0.5).lineTo(0, -30).stroke({ width: 2.6, color: INK, cap: 'round' });
  g.moveTo(0, 0.5).lineTo(0, -30).stroke({ width: 1.45, color: 0x628076, cap: 'round' });
  // Warm brass collars & cardinal crossbars
  g.ellipse(0, -14, 2.2, 1.1).fill(0xb8934b).stroke({ width: 0.75, color: INK });
  g.moveTo(-5.5, -21.2)
    .lineTo(5.5, -21.2)
    .moveTo(-3.4, -22.8)
    .lineTo(3.4, -19.6)
    .stroke({ width: 0.95, color: 0x7e948a, cap: 'round' });

  // Fluttering silk ribbon tied just below the arrow pivot
  const ribDir = Math.cos(vaneAngle) >= 0 ? -1 : 1;
  const rx0 = 0;
  const ry0 = -22.2;
  const w1 = Math.sin(nowSec * flutterFreq + seedX * 0.02) * flutterAmp;
  const w2 = Math.sin(nowSec * flutterFreq - 1.5 + seedX * 0.02) * flutterAmp * 1.35;
  const rx1 = rx0 + ribDir * ribbonLen * 0.52;
  const ry1 = ry0 + ribbonDroop * 0.45 + w1;
  const rx2 = rx0 + ribDir * ribbonLen;
  const ry2 = ry0 + ribbonDroop + w2;
  g.moveTo(rx0, ry0)
    .quadraticCurveTo(rx1, ry1, rx2, ry2)
    .stroke({ width: 2.9, color: INK, cap: 'round' });
  g.moveTo(rx0, ry0)
    .quadraticCurveTo(rx1, ry1, rx2, ry2)
    .stroke({ width: 1.85, color: ribbonColor, cap: 'round' });
  g.moveTo(rx0, ry0 - 0.3)
    .quadraticCurveTo(rx1, ry1 - 0.5, rx2, ry2 - 0.4)
    .stroke({ width: 0.65, color: 0xf4dfba, alpha: 0.55, cap: 'round' });

  // Spinning directional brass arrow projected into 2.5D isometric horizontal plane
  const pivotY = -26.5;
  const ax = Math.cos(vaneAngle) * 11.5;
  const ay = Math.sin(vaneAngle) * 3.8;
  const tailX = -ax * 0.85;
  const tailY = pivotY - ay * 0.85;
  const headX = ax;
  const headY = pivotY + ay;

  // Tail vane fin (trapezoid fletching)
  g.poly(
    [
      tailX,
      tailY - 3.2,
      tailX + ax * 0.38,
      tailY + ay * 0.38 - 1.5,
      tailX + ax * 0.38,
      tailY + ay * 0.38 + 1.6,
      tailX,
      tailY + 3.0,
    ],
    true,
  )
    .fill(0xc49a4c)
    .stroke({ width: 0.9, color: INK, join: 'round' });

  // Arrow shaft
  g.moveTo(tailX, tailY).lineTo(headX, headY).stroke({ width: 2.3, color: INK, cap: 'round' });
  g.moveTo(tailX, tailY)
    .lineTo(headX, headY)
    .stroke({ width: 1.35, color: 0xe3b962, cap: 'round' });

  // Directional brass arrowhead
  const tipSign = ax >= 0 ? 1 : -1;
  const nx = -ay * 0.22;
  const ny = ax * 0.22;
  const lenNorm = Math.hypot(nx, ny) || 1;
  const px = (nx / lenNorm) * 2.4;
  const py = (ny / lenNorm) * 2.4;
  g.poly(
    [
      headX + tipSign * 4.2,
      headY + ay * 0.25,
      headX - tipSign * 1.2 + px,
      headY - ay * 0.1 + py,
      headX - tipSign * 1.2 - px,
      headY - ay * 0.1 - py,
    ],
    true,
  )
    .fill(0xf0cb76)
    .stroke({ width: 0.95, color: INK, join: 'round' });

  // Top brass finial sphere
  g.circle(0, -30.5, 2.0).fill(0xe4b862).stroke({ width: 0.95, color: INK });
}

/**
 * Draws a weathered hexagonal carved stone harbor plinth with a stone offering basin,
 * mossy cracks, and layered warm flickering flames when lit.
 */
export function drawProceduralPlinth(
  g: Graphics,
  rx: number,
  ry: number,
  lit: boolean,
  nowSec: number,
  idx: number,
  stoneTone: number,
  stoneHiTone: number,
  slateDarkTone: number,
  mossHex: number,
  lanHex: number,
): void {
  const hexPts = (cx: number, cy: number, r: number): number[] => {
    const out: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r * ISO_SQUASH);
    }
    return out;
  };

  // Wide weathered hexagonal stone apron at waterline
  g.poly(hexPts(rx, ry + 1, 18.5), true)
    .fill(slateDarkTone)
    .stroke({ width: 1.3, color: INK, join: 'round' });
  g.poly(hexPts(rx, ry - 1.5, 16.0), true)
    .fill(stoneTone)
    .stroke({ width: 1.15, color: INK, join: 'round' });

  // Three visible carved hexagonal column facets (left lit, center mid, right shaded)
  const topY = ry - 15.5;
  const baseY = ry - 1.5;
  const colR = 11.4;
  const c0x = rx - colR;
  const c0y = baseY;
  const c1x = rx - colR * 0.5;
  const c1y = baseY + colR * 0.866 * ISO_SQUASH;
  const c2x = rx + colR * 0.5;
  const c2y = baseY + colR * 0.866 * ISO_SQUASH;
  const c3x = rx + colR;
  const c3y = baseY;

  g.poly([c0x, c0y, c1x, c1y, c1x, c1y - 14, c0x, c0y - 14], true)
    .fill(stoneHiTone)
    .stroke({ width: 1.05, color: INK, join: 'round' });
  g.poly([c1x, c1y, c2x, c2y, c2x, c2y - 14, c1x, c1y - 14], true)
    .fill(stoneTone)
    .stroke({ width: 1.05, color: INK, join: 'round' });
  g.poly([c2x, c2y, c3x, c3y, c3x, c3y - 14, c2x, c2y - 14], true)
    .fill(slateDarkTone)
    .stroke({ width: 1.05, color: INK, join: 'round' });

  // Weathered cracks & moss patches tucked along seams
  g.moveTo(rx - 2.2, baseY - 2)
    .lineTo(rx - 0.6, baseY - 7.5)
    .lineTo(rx + 1.6, baseY - 10.5)
    .moveTo(rx + 5.4, baseY - 3)
    .lineTo(rx + 7.2, baseY - 8.2)
    .stroke({ width: 0.85, color: 0x1a2229, alpha: 0.72, cap: 'round' });
  g.ellipse(rx - 9.5, baseY + 1.4, 4.2, 1.9)
    .fill(mossHex)
    .stroke({ width: 0.8, color: INK, alpha: 0.65 });
  g.ellipse(rx + 8.2, baseY + 0.8, 3.6, 1.6).fill(mossHex);
  g.ellipse(rx - 3.6, topY + 2.8, 2.8, 1.2).fill({ color: mossHex, alpha: 0.85 });

  // Carved hexagonal crown & recessed stone offering basin
  g.poly(hexPts(rx, topY, 12.6), true)
    .fill(stoneHiTone)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  g.ellipse(rx, topY, 8.2, 4.4)
    .fill(lit ? 0xc46b28 : 0x252d34)
    .stroke({ width: 1.0, color: INK });

  if (lit) {
    const fl = 0.88 + Math.sin(nowSec * 5.2 + idx * 1.9) * 0.12;
    const sway = Math.sin(nowSec * 3.8 + idx * 2.3) * 1.4;
    // Warm basin ember bed
    g.ellipse(rx, topY, 6.2, 3.2).fill({ color: lanHex, alpha: 0.85 });
    // Outer warm flame aura
    g.ellipse(rx + sway * 0.4, topY - 5.2, 6.8 * fl, 7.6 * fl).fill({
      color: lanHex,
      alpha: 0.34,
    });
    // Mid golden teardrop flame
    g.moveTo(rx + sway, topY - 14.5 * fl)
      .quadraticCurveTo(rx + 5.2, topY - 4.5, rx, topY + 0.5)
      .quadraticCurveTo(rx - 5.2, topY - 4.5, rx + sway, topY - 14.5 * fl)
      .closePath()
      .fill({ color: 0xffc656, alpha: 0.94 });
    // Bright white-gold core
    g.moveTo(rx + sway * 0.7, topY - 9.8 * fl)
      .quadraticCurveTo(rx + 2.5, topY - 3.6, rx, topY - 0.5)
      .quadraticCurveTo(rx - 2.5, topY - 3.6, rx + sway * 0.7, topY - 9.8 * fl)
      .closePath()
      .fill({ color: 0xfff8de, alpha: 0.96 });
    // Rising golden ember sparks
    for (let e = 0; e < 2; e++) {
      const ep = (nowSec * 0.75 + idx * 0.37 + e * 0.5) % 1;
      const ex = rx + Math.sin(nowSec * 2.5 + e * 3 + idx) * 3.5;
      const ey = topY - 8 - ep * 16;
      g.circle(ex, ey, 1.15 * (1 - ep * 0.5)).fill({
        color: 0xffe8a6,
        alpha: (1 - ep) * 0.82,
      });
    }
  }
}

/**
 * Draws a mossy submerged underwater slate waystone on `surfaceGfx`, with a carved
 * directional arrow pointing cleanly toward `sun_cairn` and depth-softened underwater outline.
 */
export function drawProceduralSubmergedSlate(
  sg: Graphics,
  cx: number,
  cy: number,
  dirX: number,
  dirY: number,
  alpha: number,
  nowSec: number,
  idx: number,
): void {
  const len = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / len;
  const uy = dirY / len;
  const vx = -uy;
  const vy = ux;
  const pt = (f: number, s: number): [number, number] => [
    cx + ux * f + vx * s,
    cy + uy * f + vy * s,
  ];

  // Depth-softened underwater shadow halo
  sg.ellipse(cx + 1.5, cy + 2.2, 16.5, 9.2).fill({
    color: 0x0e2328,
    alpha: alpha * 0.34,
  });

  // Irregular chamfered mossy slate waystone slab oriented toward sun_cairn
  const slab: number[] = [
    ...pt(14.5, 0),
    ...pt(8.5, 7.2),
    ...pt(-10.5, 6.2),
    ...pt(-13.5, 0.6),
    ...pt(-10.0, -6.4),
    ...pt(8.0, -7.0),
  ];
  sg.poly(slab, true)
    .fill({ color: 0x2c5254, alpha: alpha * 0.84 })
    .stroke({ width: 1.35, color: 0x153136, alpha: alpha * 0.72, join: 'round' });

  // Inner beveled slate face
  const bevel: number[] = [
    ...pt(11.2, 0),
    ...pt(6.2, 4.8),
    ...pt(-8.2, 4.2),
    ...pt(-9.8, 0),
    ...pt(-8.0, -4.4),
    ...pt(6.0, -4.8),
  ];
  sg.poly(bevel, true).fill({ color: 0x3f6e6e, alpha: alpha * 0.66 });

  // Soft underwater moss patches on the stone edges
  const [m1x, m1y] = pt(-5.5, 4.4);
  const [m2x, m2y] = pt(3.2, -4.8);
  sg.ellipse(m1x, m1y, 4.2, 2.2).fill({ color: 0x3b6e58, alpha: alpha * 0.65 });
  sg.ellipse(m2x, m2y, 3.4, 1.8).fill({ color: 0x3b6e58, alpha: alpha * 0.58 });

  // Carved directional arrow pointing directly toward sun_cairn
  const [tailX, tailY] = pt(-7.2, 0);
  const [tipX, tipY] = pt(8.6, 0);
  const [wLx, wLy] = pt(2.6, -4.2);
  const [wRx, wRy] = pt(2.6, 4.2);
  // Subtle recessed chisel shadow
  sg.moveTo(tailX, tailY + 1.0)
    .lineTo(tipX, tipY + 1.0)
    .moveTo(wLx, wLy + 1.0)
    .lineTo(tipX, tipY + 1.0)
    .lineTo(wRx, wRy + 1.0)
    .stroke({ width: 1.9, color: 0x142e32, alpha: alpha * 0.58, cap: 'round', join: 'round' });
  // Luminous jade-chalk carved arrow revealed under Jade clarity
  sg.moveTo(tailX, tailY)
    .lineTo(tipX, tipY)
    .moveTo(wLx, wLy)
    .lineTo(tipX, tipY)
    .lineTo(wRx, wRy)
    .stroke({ width: 1.45, color: 0xbaf0e2, alpha: alpha * 0.94, cap: 'round', join: 'round' });

  // Gentle underwater caustic shimmer passing over the slate
  const shim = Math.sin(nowSec * 1.9 + idx * 1.7) * 3.5;
  const [sx1, sy1] = pt(shim - 3, -2.5);
  const [sx2, sy2] = pt(shim + 3, 2.2);
  sg.moveTo(sx1, sy1)
    .lineTo(sx2, sy2)
    .stroke({ width: 0.9, color: 0xd8f8ef, alpha: alpha * 0.34, cap: 'round' });
}

export function drawProceduralBottle(
  g: Graphics | GraphicsContext,
  variant: BottleVisualVariant,
): void {
  g.clear();
  const glass = variant === 'amber-glass' ? 0xb9864f : 0x72a99f;
  const glassHi = variant === 'amber-glass' ? 0xe3b77a : 0xa8d3c8;
  const glassLow = variant === 'amber-glass' ? 0x845a32 : 0x4e7d76;

  // Tilted editorial glass silhouette around the waterline
  g.roundRect(-7.5, -9, 15, 22, 5.5)
    .fill({ color: glass, alpha: 0.92 })
    .stroke({ width: 1.35, color: INK, join: 'round' });
  g.moveTo(-3.2, -9)
    .lineTo(-2.6, -15)
    .lineTo(2.6, -15)
    .lineTo(3.2, -9)
    .fill({ color: glass, alpha: 0.95 })
    .stroke({ width: 1.25, color: INK, join: 'round' });
  // Rolled parchment scroll & twine
  g.roundRect(-4.2, -4.2, 8.4, 13.8, 4.2)
    .fill({ color: 0xf0e4ca, alpha: 0.94 })
    .stroke({ width: 1.05, color: 0x6d5d48, join: 'round' });
  g.moveTo(-4, 1.2).lineTo(4, 1.2).stroke({ width: 1.2, color: 0xb0a080, cap: 'round' });
  // Cork + shoulder glint
  g.roundRect(-2.7, -18.4, 5.4, 3.8, 1.4)
    .fill({ color: 0xba8652 })
    .stroke({ width: 1.05, color: INK });
  g.moveTo(-4.4, -6.5)
    .lineTo(-4.4, 5.5)
    .stroke({ width: 1.35, color: glassHi, alpha: 0.55, cap: 'round' });
  g.ellipse(1.6, 10.5, 5.5, 3.2).fill({ color: glassLow, alpha: 0.45 });
}
