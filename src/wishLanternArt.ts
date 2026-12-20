import type { Graphics } from 'pixi.js';
import { ISO_SQUASH } from './content/palettes';

const INK = 0x10161b;

function mixHex(baseHex: number, targetRgb: readonly [number, number, number], t: number): number {
  const br = (baseHex >> 16) & 0xff;
  const bg = (baseHex >> 8) & 0xff;
  const bb = baseHex & 0xff;
  const r = Math.round(br + (targetRgb[0] - br) * t);
  const g = Math.round(bg + (targetRgb[1] - bg) * t);
  const b = Math.round(bb + (targetRgb[2] - bb) * t);
  return (r << 16) | (g << 8) | b;
}

export interface WishLanternDrawOptions {
  mode: 'water' | 'held';
  x?: number;
  y?: number;
  scale?: number;
  warmth?: number; // 0..1 (1 = fully lit on water; ramps 0->1 while held/lit)
  nowSec: number;
  phase: number;
  lanHex: number;
  lanRefHex?: number;
  rippleHex?: number;
  isDaylightSunBreak?: boolean;
}

/**
 * Single source of truth for Wish Lantern geometry — used both when held in
 * the rower's hands (`boatRenderer.ts`) and when floating on the pond (`world.ts`).
 */
export function drawWishLanternGeometry(g: Graphics, opts: WishLanternDrawOptions): void {
  const {
    mode,
    x = 0,
    y = 0,
    scale = 1,
    warmth = 1,
    nowSec,
    phase,
    lanHex,
    lanRefHex = lanHex,
    rippleHex = 0xdbe7e1,
    isDaylightSunBreak = false,
  } = opts;

  const flicker =
    0.9 + Math.sin(nowSec * 7.2 + phase) * 0.06 + Math.sin(nowSec * 13.7 + phase * 1.9) * 0.04;

  const px = (lx: number) => x + lx * scale;
  const py = (ly: number) => y + ly * scale;
  const poly = (pts: number[]) => {
    const out = new Array<number>(pts.length);
    for (let i = 0; i < pts.length; i += 2) {
      out[i] = px(pts[i]);
      out[i + 1] = py(pts[i + 1]);
    }
    return out;
  };

  if (mode === 'water') {
    const refSway1 = Math.sin(nowSec * 3.1 + phase) * 1.4;
    const refSway2 = Math.sin(nowSec * 3.9 + phase + 1.4) * 1.9;

    // Delicate expanding surface ripple around the cedar raft
    const ringP = (nowSec * 0.48 + phase) % 1;
    const r = (9.5 + ringP * 11) * scale;
    g.ellipse(px(0), py(3.2), r, r * ISO_SQUASH).stroke({
      width: 0.85,
      color: isDaylightSunBreak ? 0xf6de9a : rippleHex,
      alpha: (1 - ringP) * 0.34,
    });

    // Live shimmering inverted water reflection below the raft
    g.ellipse(px(refSway1 * 0.4), py(7.2), 10.5 * scale, 4.2 * scale).fill({
      color: lanRefHex,
      alpha: 0.3 * flicker * warmth,
    });
    g.ellipse(px(refSway1), py(11.2), 7.2 * flicker * scale, 2.4 * scale).fill({
      color: 0xffdf94,
      alpha: 0.22 * flicker * warmth,
    });
    g.ellipse(px(refSway2), py(14.8), 4.6 * scale, 1.5 * scale).fill({
      color: lanRefHex,
      alpha: 0.14 * flicker * warmth,
    });
  } else if (warmth > 0.05) {
    // Soft hand-held warm halo while lighting/releasing
    g.circle(px(0), py(-5.0), 15.5 * scale * warmth).fill({
      color: lanHex,
      alpha: warmth * 0.22 * flicker,
    });
  }

  // Chamfered hexagonal cedar raft base with plank seam line
  g.poly(poly([-8.5, 2.2, -5.8, -0.8, 5.8, -0.8, 8.5, 2.2, 5.8, 4.8, -5.8, 4.8]), true)
    .fill(0x6e472c)
    .stroke({ width: 1.15, color: INK, join: 'round' });
  g.poly(poly([-7.0, 1.8, -4.8, -0.2, 4.8, -0.2, 7.0, 1.8, 4.8, 3.6, -4.8, 3.6]), true).fill(
    0x8e603d,
  );
  g.moveTo(px(-6.2), py(1.8))
    .lineTo(px(6.2), py(1.8))
    .stroke({ width: 0.75, color: 0x4d311e, alpha: 0.7 });

  // Folded translucent washi paper body (slightly flared upper mouth, 3 faceted panels)
  const unlitPaper = 0xdccbb0;
  const paperOuter = mixHex(
    mode === 'held'
      ? mixHex(
          unlitPaper,
          [(lanHex >> 16) & 0xff, (lanHex >> 8) & 0xff, lanHex & 0xff],
          0.35 + warmth * 0.65,
        )
      : lanHex,
    [242, 206, 148],
    0.25,
  );
  const paperCenter = mixHex(lanHex, [255, 240, 198], 0.42);

  g.poly(poly([-5.6, 1.2, -6.8, -11.4, 6.8, -11.4, 5.6, 1.2]), true)
    .fill(paperOuter)
    .stroke({ width: 1.2, color: INK, join: 'round' });

  // Brighter lit front center facet
  g.poly(poly([-2.8, 1.4, -3.4, -11.0, 3.4, -11.0, 2.8, 1.4]), true).fill({
    color: paperCenter,
    alpha: (0.28 + warmth * 0.54) * flicker,
  });

  // Crisp folded paper corner creases & top rim lip
  g.moveTo(px(-2.8), py(1.4))
    .lineTo(px(-3.4), py(-11.4))
    .moveTo(px(2.8), py(1.4))
    .lineTo(px(3.4), py(-11.4))
    .stroke({ width: 0.9, color: INK, alpha: 0.72, cap: 'round' });

  g.poly(poly([-6.8, -11.4, -3.4, -13.0, 3.4, -13.0, 6.8, -11.4, 3.4, -10.2, -3.4, -10.2]), true)
    .fill({ color: 0xf7e4ba, alpha: 0.65 + warmth * 0.2 })
    .stroke({ width: 1.0, color: INK, join: 'round' });

  // Flickering inner teardrop flame core shining through paper
  if (warmth > 0.12) {
    const flameH = 3.8 * flicker * (0.45 + warmth * 0.55);
    g.ellipse(px(0), py(-5.2), 3.4 * flicker * scale * warmth, 4.2 * flicker * scale * warmth).fill(
      {
        color: 0xffd77c,
        alpha: 0.52 * flicker * warmth,
      },
    );
    g.moveTo(px(0), py(-5.2 - flameH))
      .quadraticCurveTo(px(2.1), py(-5.2), px(0), py(-2.6))
      .quadraticCurveTo(px(-2.1), py(-5.2), px(0), py(-5.2 - flameH))
      .closePath()
      .fill({ color: 0xfff9e4, alpha: 0.96 * warmth });
  }
}
