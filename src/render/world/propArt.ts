import { type PondPalette, rgbToHex } from '@/content/palettes';
import { ISO_SQUASH } from '@/core/iso';
import { clamp } from '@/core/math';
import type { Graphics } from 'pixi.js';
import { mixColor } from './proceduralArt';

const INK = 0x10161b;

/**
 * Draws a crafted timber-bracketed hanging washi lantern post matching
 * Stillwater's hand-inked shrine and wish-lantern visual grammar.
 * Keeps glowing paper/flame strictly on `bg` (GlowFilter target) while
 * timber, mini pagoda eave, and ink lattice stay razor sharp on `g`.
 */
export function drawPierHangingLantern(
  g: Graphics,
  bg: Graphics,
  x: number,
  y: number,
  nowSec: number,
  phase: number,
  lanHex: number,
  lanRefHex: number,
  cedarMain: number,
  cedarDark: number,
  slateTrim: number,
  dir: 1 | -1 = 1,
): void {
  const flicker =
    0.92 + Math.sin(nowSec * 5.8 + phase) * 0.05 + Math.sin(nowSec * 11.3 + phase * 1.7) * 0.03;
  const sway = Math.sin(nowSec * 1.9 + phase) * 0.9;
  const armTipX = x + dir * 15;
  const postTopY = y - 34;
  const lanX = armTipX + sway * 0.45;
  const lanTopY = postTopY + 6;

  // Live 3-band shimmering water reflection below the overhanging lantern
  const refY = y + 30;
  const refSway1 = Math.sin(nowSec * 2.4 + phase) * 1.5;
  const refSway2 = Math.sin(nowSec * 3.1 + phase + 1.2) * 1.9;
  g.ellipse(lanX + refSway1 * 0.4, refY, 13.5, 4.6).fill({
    color: lanRefHex,
    alpha: 0.24 * flicker,
  });
  g.ellipse(lanX + refSway1, refY + 4.8, 9.2 * flicker, 2.7).fill({
    color: 0xffdf94,
    alpha: 0.18 * flicker,
  });
  g.ellipse(lanX + refSway2, refY + 9.0, 5.4, 1.7).fill({
    color: lanRefHex,
    alpha: 0.11 * flicker,
  });

  // Sturdy mortised cedar post with sunlit left edge & dark ink outline
  g.roundRect(x - 2.3, postTopY, 4.6, 36, 1.1)
    .fill(cedarDark)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  g.rect(x - 1.6, postTopY + 1, 1.6, 33.5).fill({ color: cedarMain, alpha: 0.85 });

  // Horizontal overhanging timber arm + diagonal knee brace
  g.moveTo(x + dir * 1.5, postTopY + 10)
    .lineTo(x + dir * 9.5, postTopY + 2.5)
    .stroke({ width: 2.6, color: INK, cap: 'round' });
  g.moveTo(x + dir * 1.5, postTopY + 10)
    .lineTo(x + dir * 9.5, postTopY + 2.5)
    .stroke({ width: 1.35, color: cedarMain, cap: 'round' });

  const armLeft = Math.min(x - 3, armTipX - dir * 1);
  const armRight = Math.max(x + 3, armTipX + dir * 2.5);
  g.roundRect(armLeft, postTopY - 0.5, armRight - armLeft, 3.4, 1.0)
    .fill(cedarMain)
    .stroke({ width: 1.15, color: INK, join: 'round' });

  // Small upturned wooden post finial cap
  g.poly([x - 4.4, postTopY - 0.5, x, postTopY - 4.2, x + 4.4, postTopY - 0.5], true)
    .fill(slateTrim)
    .stroke({ width: 1.0, color: INK, join: 'round' });

  // Hanging iron hook & curved mini-pagoda lantern rain-cap (kasa)
  g.moveTo(armTipX, postTopY + 2.5)
    .lineTo(lanX, lanTopY)
    .stroke({ width: 1.05, color: INK, cap: 'round' });
  g.moveTo(lanX - 6.8, lanTopY + 2.2)
    .quadraticCurveTo(lanX, lanTopY - 2.6, lanX + 6.8, lanTopY + 2.2)
    .quadraticCurveTo(lanX, lanTopY + 1.1, lanX - 6.8, lanTopY + 2.2)
    .closePath()
    .fill(slateTrim)
    .stroke({ width: 1.1, color: INK, join: 'round' });

  // Lantern housing dark backing & base sill
  g.poly(
    [
      lanX - 4.4,
      lanTopY + 2.2,
      lanX + 4.4,
      lanTopY + 2.2,
      lanX + 3.6,
      lanTopY + 11.4,
      lanX - 3.6,
      lanTopY + 11.4,
    ],
    true,
  )
    .fill(0x232a30)
    .stroke({ width: 1.1, color: INK, join: 'round' });
  g.roundRect(lanX - 4.2, lanTopY + 11.2, 8.4, 2.0, 0.7)
    .fill(slateTrim)
    .stroke({ width: 0.95, color: INK });

  // Glowing washi paper panes + warm flame core strictly on `bg` (GlowFilter layer)
  bg.poly(
    [
      lanX - 3.4,
      lanTopY + 3.0,
      lanX + 3.4,
      lanTopY + 3.0,
      lanX + 2.8,
      lanTopY + 10.6,
      lanX - 2.8,
      lanTopY + 10.6,
    ],
    true,
  ).fill({ color: lanHex, alpha: 0.92 * flicker });
  bg.ellipse(lanX, lanTopY + 6.9, 1.8 * flicker, 2.6 * flicker).fill({
    color: 0xfff8df,
    alpha: 0.95,
  });

  // Crisp vertical corner mullion lines on `g` (drawn before bg, framing the lantern)
  g.moveTo(lanX - 1.5, lanTopY + 2.4)
    .lineTo(lanX - 1.2, lanTopY + 11.2)
    .moveTo(lanX + 1.5, lanTopY + 2.4)
    .lineTo(lanX + 1.2, lanTopY + 11.2)
    .stroke({ width: 0.75, color: INK, alpha: 0.6 });
}

/**
 * Draws a sculpted, hand-inked Ancient Sun-Ring Menhir Cairn for Dragonfly Reach
 * (`sun_cairn`): broad mossy river-boulder base, organically faceted balancing
 * stones, and a carved circular granite Sun-Oculus crown that catches a warm
 * jade-gold glint scaling with `jadeClarity`.
 */
export function drawProceduralSunCairn(
  g: Graphics,
  nowSec: number,
  phase: number,
  jadeClarity: number,
  palette: PondPalette,
): void {
  const rippleHex = rgbToHex(palette.ripple);
  const mossHex = rgbToHex(palette.bankMoss);
  const mossHiHex = mixColor(0x6e8c64, palette.lilyHi, 0.35);
  const reedHiHex = rgbToHex(palette.reedHi);
  const stoneDark = mixColor(0x36414a, palette.bank, 0.3);
  const stoneMid = mixColor(0x52606b, palette.bank, 0.24);
  const stoneLight = mixColor(0x6e7e89, palette.waveStroke, 0.26);
  const stoneHi = mixColor(0x8899a2, palette.bankRim, 0.22);
  const sunGold = mixColor(0xf4d482, palette.lanternGlow, 0.45);
  const clarity = clamp(jadeClarity, 0, 1);
  const pulse = 0.88 + Math.sin(nowSec * 2.1 + phase) * 0.12;

  // 1. Water contact shadow, animated gentle surface ripple & soft solar reflection
  const rp = (nowSec * 0.38 + phase) % 1;
  const rr = 24 + rp * 14;
  g.ellipse(0, 3.2, rr, rr * ISO_SQUASH).stroke({
    width: 0.95,
    color: clarity > 0.25 ? 0xb4ebd8 : rippleHex,
    alpha: (1 - rp) * (0.28 + clarity * 0.24),
  });
  g.ellipse(0, 3.0, 26, 13.5).stroke({ width: 0.95, color: rippleHex, alpha: 0.34 });
  g.ellipse(0, 4.2, 24.5, 11.2).fill({ color: 0x0b151b, alpha: 0.32 });

  // Soft reflected shimmer of the sun oculus in the water below
  const refAlpha = (0.14 + clarity * 0.34) * pulse;
  const refSway = Math.sin(nowSec * 2.4 + phase) * 1.4;
  g.ellipse(refSway * 0.5, 13.5, 11.5, 4.0).fill({ color: sunGold, alpha: refAlpha * 0.72 });
  g.ellipse(refSway, 17.8, 6.8, 2.2).fill({ color: 0xc2f2e2, alpha: refAlpha * 0.52 });

  // 2. Broad faceted river-boulder base pedestal with wet dark waterline collar
  g.poly([-22, 2.5, -17, -5.5, -6, -9.2, 10, -8.4, 20.5, -3.2, 22.5, 3.0, 12, 8.8, -11, 8.6], true)
    .fill(stoneDark)
    .stroke({ width: 1.4, color: INK, join: 'round' });
  // Upper faceted granite plateau
  g.poly(
    [-19.5, 0.2, -15, -6.2, -5, -9.2, 9.5, -8.4, 18.5, -3.4, 16.5, 3.4, 6, 5.8, -12, 5.2],
    true,
  )
    .fill(stoneMid)
    .stroke({ width: 1.1, color: INK, alpha: 0.78, join: 'round' });
  // Sunlit left bevel facet
  g.poly([-19.5, 0.2, -15, -6.2, -5, -9.2, 1, -8.8, -3, 4.8, -12, 5.2], true).fill({
    color: stoneLight,
    alpha: 0.54,
  });
  // Subtle chiseled fracture line
  g.moveTo(-2, -8.5)
    .lineTo(-4.5, -2.0)
    .lineTo(-1.5, 3.8)
    .stroke({ width: 0.85, color: INK, alpha: 0.45, cap: 'round' });

  // Moss cushions & 2 tiny swaying marsh blades on the base shoulder
  g.ellipse(-13.5, -2.4, 5.8, 2.6).fill(mossHex).stroke({ width: 0.85, color: INK, alpha: 0.7 });
  g.ellipse(-14.2, -3.2, 3.6, 1.5).fill(mossHiHex);
  g.ellipse(13.8, 1.2, 4.4, 2.0).fill(mossHex).stroke({ width: 0.8, color: INK, alpha: 0.65 });
  const bladeSway = Math.sin(nowSec * 1.8 + phase) * 1.6;
  g.moveTo(-16.5, -3.2)
    .quadraticCurveTo(-18.5 + bladeSway * 0.5, -9.5, -17.5 + bladeSway, -14.5)
    .moveTo(-14.2, -3.6)
    .quadraticCurveTo(-14.8 + bladeSway * 0.4, -8.5, -13.0 + bladeSway, -12.2)
    .stroke({ width: 1.1, color: reedHiHex, cap: 'round' });

  // 3. Lower balancing river stone (chamfered organic slab)
  g.poly(
    [-14.5, -5.5, -11.2, -11.4, 2.5, -12.6, 13.8, -10.2, 14.2, -5.0, 3.5, -3.0, -10.5, -3.4],
    true,
  )
    .fill(stoneMid)
    .stroke({ width: 1.25, color: INK, join: 'round' });
  g.poly([-14.5, -5.5, -11.2, -11.4, -0.5, -12.3, -2.5, -3.3, -10.5, -3.4], true).fill({
    color: stoneLight,
    alpha: 0.58,
  });
  g.poly([4.5, -12.0, 13.8, -10.2, 14.2, -5.0, 3.5, -3.0], true).fill({
    color: stoneDark,
    alpha: 0.52,
  });

  // 4. Mid balancing river stone (slight natural offset for authentic cairn poise)
  g.poly([-10.2, -12.2, -7.8, -17.4, 3.4, -18.2, 10.6, -15.8, 9.8, -11.4, -2.2, -10.4], true)
    .fill(stoneLight)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  g.poly([-10.2, -12.2, -7.8, -17.4, -0.5, -17.9, -2.2, -10.4], true).fill({
    color: stoneHi,
    alpha: 0.55,
  });
  g.ellipse(6.5, -12.2, 3.1, 1.3).fill(mossHex);

  // 5. Carved Granite Sun-Ring Crown (Oculus / Solar Disc)
  const ringY = -28.8;
  const outerR = 11.8;
  const innerR = 5.4;

  // Stone socket collar anchoring the Sun-Ring to the cairn
  g.poly([-6.4, -17.4, -4.8, -20.8, 4.8, -20.8, 6.4, -17.4], true)
    .fill(stoneDark)
    .stroke({ width: 1.1, color: INK, join: 'round' });

  // Outer carved circular granite ring (3D side depth rim + front face)
  g.circle(1.4, ringY + 0.6, outerR)
    .fill(stoneDark)
    .stroke({ width: 1.25, color: INK });
  g.circle(0, ringY, outerR).fill(stoneMid).stroke({ width: 1.35, color: INK });

  // Sunlit left crescent bevel on the granite ring
  g.arc(0, ringY, outerR - 1.2, Math.PI * 0.62, Math.PI * 1.48).stroke({
    width: 3.0,
    color: stoneHi,
    alpha: 0.65,
    cap: 'round',
  });

  // Carved concentric inner bevel & delicate weathered cardinal sun-chisel marks
  g.circle(0, ringY, innerR + 2.6).stroke({
    width: 0.75,
    color: INK,
    alpha: 0.36,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const x0 = Math.cos(a) * (innerR + 2.8);
    const y0 = ringY + Math.sin(a) * (innerR + 2.8);
    const x1 = Math.cos(a) * (outerR - 2.0);
    const y1 = ringY + Math.sin(a) * (outerR - 2.0);
    g.moveTo(x0, y0)
      .lineTo(x1, y1)
      .stroke({
        width: 0.9,
        color: clarity > 0.25 ? 0xe8f7e4 : INK,
        alpha: clarity > 0.25 ? 0.38 + clarity * 0.28 : 0.34,
        cap: 'round',
      });
  }

  // Open circular Oculus aperture (shows deep pond sky / luminous jade-gold solar glint)
  g.circle(0, ringY, innerR + 0.6)
    .fill(0x1b2d34)
    .stroke({ width: 1.15, color: INK });
  // Luminous solar/jade halo inside the aperture
  g.circle(0, ringY, innerR - 0.4).fill({
    color: clarity > 0.25 ? 0x9de6cf : sunGold,
    alpha: (0.28 + clarity * 0.55) * pulse,
  });
  g.circle(0, ringY, (2.2 + clarity * 1.4) * pulse).fill({
    color: 0xfff6d8,
    alpha: 0.45 + clarity * 0.5,
  });

  // Tiny moss cap resting on the upper-left rim of the Sun-Ring
  g.ellipse(-6.8, ringY - 8.4, 3.4, 1.5)
    .fill(mossHex)
    .stroke({ width: 0.8, color: INK, alpha: 0.65 });
  g.ellipse(-7.2, ringY - 8.9, 2.0, 0.85).fill(mossHiHex);
}

/**
 * Draws a sacred mossy Tsukubai Offering Basin Stone for Mossy Shallows
 * (`offering_rock`): sculpted multi-tiered granite boulder, chiseled rainwater
 * offering basin with a floating lotus petal, draped hemp shimenawa cord with
 * fluttering white paper shide charms, and lush moss drapery.
 */
export function drawProceduralOfferingRock(
  g: Graphics,
  nowSec: number,
  phase: number,
  palette: PondPalette,
): void {
  const rippleHex = rgbToHex(palette.ripple);
  const mossHex = rgbToHex(palette.bankMoss);
  const mossHiHex = mixColor(0x6e8c64, palette.lilyHi, 0.38);
  const reedHiHex = rgbToHex(palette.reedHi);
  const lotusInnerHex = rgbToHex(palette.lotusInner);
  const stoneDark = mixColor(0x36414a, palette.bank, 0.3);
  const stoneMid = mixColor(0x505e68, palette.bank, 0.24);
  const stoneLight = mixColor(0x6c7c86, palette.waveStroke, 0.26);
  const stoneHi = mixColor(0x84959e, palette.bankRim, 0.22);
  const poolColor = mixColor(0x6f98a6, palette.waveStroke, 0.45);
  const ropeColor = mixColor(0xcab68a, palette.bankRim, 0.25);

  // 1. Water contact shadow & animated gentle lapping ripples
  const rp = (nowSec * 0.34 + phase) % 1;
  const rr = 29 + rp * 13;
  g.ellipse(0, 3.2, rr, rr * ISO_SQUASH).stroke({
    width: 0.9,
    color: rippleHex,
    alpha: (1 - rp) * 0.32,
  });
  g.ellipse(0, 3.0, 32, 16.8).stroke({ width: 0.95, color: rippleHex, alpha: 0.34 });
  g.ellipse(0, 4.4, 30.5, 14.5).fill({ color: 0x091318, alpha: 0.32 });

  // 2. Submerged wet-stone apron & stepped side offering shelf
  g.poly(
    [-29, 2.5, -24, -7.2, -10, -13.5, 11, -13.0, 26, -6.2, 29.5, 2.8, 19, 10.5, -16, 10.8],
    true,
  )
    .fill(stoneDark)
    .stroke({ width: 1.45, color: INK, join: 'round' });

  // Secondary lower river-stone step tucked on the right flank (for floating lanterns to rest beside)
  g.poly([12, -2.0, 25, -4.2, 30.5, 2.4, 24, 8.6, 12.5, 7.6], true)
    .fill(stoneMid)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  g.poly([14, -1.6, 24.5, -3.5, 26.5, 0.6, 15.5, 2.0], true).fill({
    color: stoneLight,
    alpha: 0.55,
  });

  // 3. Main sculpted granite altar boulder body (3-value directional faceting)
  g.poly(
    [-25, 0.5, -21, -12.5, -10, -19.2, 9.5, -18.8, 21.5, -11.2, 22.5, 1.2, 10, 7.6, -13, 7.2],
    true,
  )
    .fill(stoneMid)
    .stroke({ width: 1.4, color: INK, join: 'round' });

  // Sunlit left granite facet
  g.poly([-25, 0.5, -21, -12.5, -10, -19.2, -1.5, -19.0, -4.5, 7.2, -13, 7.2], true).fill({
    color: stoneLight,
    alpha: 0.55,
  });
  // Deep shaded right granite flank
  g.poly([10, -18.5, 21.5, -11.2, 22.5, 1.2, 10, 7.6, 8.5, -6.0], true).fill({
    color: stoneDark,
    alpha: 0.45,
  });

  // Hand-inked natural stone fissure seams
  g.moveTo(-14.5, 4.5)
    .lineTo(-11.8, -3.5)
    .lineTo(-14.0, -9.5)
    .moveTo(9.5, 5.2)
    .lineTo(11.8, -1.8)
    .stroke({ width: 0.85, color: INK, alpha: 0.48, cap: 'round' });

  // 4. Flat chiseled upper stone cap & recessed rainwater offering basin (tsukubai)
  g.poly([-18.5, -12.2, -9.5, -18.8, 9.0, -18.4, 18.2, -11.6, 11.5, -6.0, -11.2, -6.2], true)
    .fill(stoneHi)
    .stroke({ width: 1.15, color: INK, alpha: 0.85, join: 'round' });

  // Recessed shallow rainwater mirror basin
  g.ellipse(-0.5, -12.4, 11.4, 4.9).fill(0x27353d).stroke({ width: 1.1, color: INK });
  g.ellipse(-0.5, -12.1, 9.8, 4.0).fill({ color: poolColor, alpha: 0.88 });
  // Soft sky reflection sheen inside the rainwater basin
  const sheenShift = Math.sin(nowSec * 1.6 + phase) * 1.1;
  g.ellipse(-3.2 + sheenShift, -13.1, 4.8, 1.4).fill({ color: 0xe6f2f5, alpha: 0.42 });

  // Single delicate lotus petal floating on the still offering water
  const petalBob = Math.sin(nowSec * 1.9 + phase) * 0.7;
  g.ellipse(2.6 + petalBob, -11.8, 2.7, 1.2)
    .fill(lotusInnerHex)
    .stroke({ width: 0.65, color: INK, alpha: 0.65 });

  // Two tiny smooth river pebbles stacked beside the basin rim
  g.ellipse(12.2, -13.2, 3.2, 1.6).fill(stoneMid).stroke({ width: 0.85, color: INK });
  g.ellipse(12.0, -14.8, 2.0, 1.1).fill(stoneHi).stroke({ width: 0.8, color: INK });

  // 5. Sacred braided hemp shimenawa cord + 2 fluttering white paper shide charms
  g.moveTo(-19.2, -6.2)
    .quadraticCurveTo(-1.0, -0.4, 18.6, -5.8)
    .stroke({ width: 3.1, color: INK, cap: 'round' });
  g.moveTo(-19.2, -6.2)
    .quadraticCurveTo(-1.0, -0.4, 18.6, -5.8)
    .stroke({ width: 1.85, color: ropeColor, cap: 'round' });

  // Two crisp folded white paper shide hanging from the cord
  const flutter = Math.sin(nowSec * 2.2 + phase) * 1.2;
  for (const [sx, sy, dir] of [
    [-7.5, -3.1, -1],
    [6.8, -3.0, 1],
  ] as const) {
    const fx = sx + flutter * 0.55;
    g.poly(
      [
        sx - 1.5,
        sy,
        sx + 1.5,
        sy,
        fx + dir * 2.2,
        sy + 3.6,
        fx - dir * 0.6,
        sy + 4.4,
        fx + dir * 1.8,
        sy + 8.0,
        fx - dir * 1.4,
        sy + 7.4,
        sx - dir * 1.2,
        sy + 3.8,
      ],
      true,
    )
      .fill(0xf2ece0)
      .stroke({ width: 0.85, color: INK, join: 'round' });
  }

  // 6. Lush layered moss drapery & marsh-grass shoots on the left shoulder
  g.ellipse(-18.2, -4.0, 6.2, 3.0).fill(mossHex).stroke({ width: 0.9, color: INK, alpha: 0.72 });
  g.ellipse(-18.8, -4.8, 3.9, 1.8).fill(mossHiHex);
  g.ellipse(-12.5, -16.8, 4.4, 1.9).fill(mossHex).stroke({ width: 0.8, color: INK, alpha: 0.68 });
  g.ellipse(-13.0, -17.3, 2.5, 1.0).fill(mossHiHex);

  const grassSway = Math.sin(nowSec * 1.7 + phase) * 1.8;
  g.moveTo(-22.2, -2.5)
    .quadraticCurveTo(-24.8 + grassSway * 0.5, -9.8, -23.5 + grassSway, -15.5)
    .moveTo(-20.0, -3.5)
    .quadraticCurveTo(-21.2 + grassSway * 0.4, -8.8, -19.2 + grassSway, -13.0)
    .stroke({ width: 1.15, color: reedHiHex, cap: 'round' });
}

/**
 * Draws an ancient gnarled Marsh-Cypress Hollow Stump for Cattail Hollow
 * (`hollow_stump`): splayed buttress roots entering the pond, tapered fissured
 * bark trunk, jagged split-timber crown, arched lantern-hearth alcove with live
 * breathing glow & water reflection, shelf mushrooms, and moss cushions.
 */
export function drawProceduralHollowStump(
  g: Graphics,
  nowSec: number,
  phase: number,
  palette: PondPalette,
): void {
  const rippleHex = rgbToHex(palette.ripple);
  const mossHex = rgbToHex(palette.bankMoss);
  const mossHiHex = mixColor(0x6e8c64, palette.lilyHi, 0.36);
  const reedHex = rgbToHex(palette.reedStem);
  const reedHiHex = rgbToHex(palette.reedHi);
  const lanHex = rgbToHex(palette.lanternGlow);
  const lanRefHex = rgbToHex(palette.lanternReflect);
  const barkDark = mixColor(0x3a281c, palette.bank, 0.34);
  const barkMid = mixColor(0x5e432f, palette.bank, 0.25);
  const barkLight = mixColor(0x7c5a40, palette.bankRim, 0.16);
  const heartwood = mixColor(0x9b7958, palette.bankRim, 0.2);
  const fungiTop = mixColor(0xdac5a0, palette.bankRim, 0.2);
  const fungiUnder = mixColor(0x8c6d4c, palette.bank, 0.26);

  const breath = 0.88 + Math.sin(nowSec * 2.4 + phase) * 0.12;
  const flicker = 0.94 + Math.sin(nowSec * 6.2 + phase) * 0.06;

  // 1. Waterline ripples, root shadow & warm amber glow reflection spilling from the hollow cleft
  const rp = (nowSec * 0.36 + phase) % 1;
  const rr = 26 + rp * 13;
  g.ellipse(0, 3.4, rr, rr * ISO_SQUASH).stroke({
    width: 0.9,
    color: rippleHex,
    alpha: (1 - rp) * 0.3,
  });
  g.ellipse(0, 3.2, 29, 15.2).stroke({ width: 0.95, color: rippleHex, alpha: 0.34 });
  g.ellipse(0, 4.5, 28, 13.5).fill({ color: 0x091217, alpha: 0.32 });

  const refSway = Math.sin(nowSec * 2.6 + phase) * 1.4;
  g.ellipse(refSway * 0.4, 12.6, 12.5, 4.2).fill({
    color: lanRefHex,
    alpha: 0.26 * breath * flicker,
  });
  g.ellipse(refSway, 16.8, 7.6 * breath, 2.3).fill({
    color: 0xffdf94,
    alpha: 0.18 * breath * flicker,
  });

  // 2. Splayed gnarled cypress buttress roots descending into the water
  // Left-front buttress root
  g.moveTo(-12, -8)
    .quadraticCurveTo(-22, -2, -27, 4.2)
    .quadraticCurveTo(-22, 8.2, -13, 6.2)
    .lineTo(-8, 1.5)
    .closePath()
    .fill(barkLight)
    .stroke({ width: 1.3, color: INK, join: 'round' });
  // Right-front buttress root
  g.moveTo(11, -8)
    .quadraticCurveTo(22, -2.5, 26.5, 3.6)
    .quadraticCurveTo(21.5, 7.8, 12.5, 6.2)
    .lineTo(8, 1.8)
    .closePath()
    .fill(barkDark)
    .stroke({ width: 1.3, color: INK, join: 'round' });
  // Center-front root knees framing the arched alcove
  g.moveTo(-10, -2)
    .quadraticCurveTo(-13.5, 5.5, -11.5, 9.2)
    .quadraticCurveTo(-6.5, 10.2, -4.8, 5.4)
    .lineTo(-4.5, 0)
    .closePath()
    .fill(barkMid)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  g.moveTo(10, -2)
    .quadraticCurveTo(13.8, 5.2, 11.2, 9.0)
    .quadraticCurveTo(6.4, 10.0, 5.0, 5.2)
    .lineTo(4.8, 0)
    .closePath()
    .fill(barkDark)
    .stroke({ width: 1.2, color: INK, join: 'round' });

  // 3. Tapered gnarled trunk with jagged asymmetric broken-timber crown
  g.moveTo(-19, 2.4)
    .quadraticCurveTo(-17.5, -11, -16.2, -25.5)
    .lineTo(-11.8, -29.8)
    .lineTo(-6.5, -26.8)
    .lineTo(3.5, -25.2)
    .lineTo(11.5, -27.4)
    .lineTo(15.8, -22.5)
    .quadraticCurveTo(17.5, -9.5, 19.2, 2.2)
    .quadraticCurveTo(0, 8.2, -19, 2.4)
    .closePath()
    .fill(barkMid)
    .stroke({ width: 1.4, color: INK, join: 'round' });

  // Sunlit left bark facet & shaded right bark flank
  g.moveTo(-18.4, 2.0)
    .quadraticCurveTo(-16.8, -11, -15.6, -25.0)
    .lineTo(-11.6, -29.0)
    .lineTo(-5.8, -25.8)
    .quadraticCurveTo(-7.2, -11, -7.8, 4.2)
    .closePath()
    .fill({ color: barkLight, alpha: 0.65 });
  g.moveTo(7.0, -25.6)
    .lineTo(11.5, -27.0)
    .lineTo(15.4, -22.2)
    .quadraticCurveTo(17.0, -9.5, 18.6, 2.0)
    .quadraticCurveTo(12.5, 5.2, 7.2, 4.6)
    .closePath()
    .fill({ color: barkDark, alpha: 0.62 });

  // Hand-inked curving vertical bark fissure lines
  for (const [bx0, bx1, by0, by1] of [
    [-13.5, -12.2, -23, -1],
    [-9.2, -8.5, -25, 2],
    [9.4, 10.6, -23, 1],
    [13.2, 14.8, -19, 0],
  ] as const) {
    g.moveTo(bx0, by0)
      .quadraticCurveTo((bx0 + bx1) * 0.5 - 0.8, (by0 + by1) * 0.5, bx1, by1)
      .stroke({ width: 0.85, color: INK, alpha: 0.52, cap: 'round' });
  }

  // 4. Split-timber crown rim & hollow interior bowl
  g.ellipse(-0.4, -23.5, 13.8, 5.6).fill(heartwood).stroke({ width: 1.2, color: INK });
  g.ellipse(-0.4, -23.2, 10.8, 4.2).fill(0x231812).stroke({ width: 1.0, color: INK });
  // Subtle warm inner lantern glow rising softly from inside the hollow
  g.ellipse(-0.4, -22.6, 7.4 * breath, 2.8 * breath).fill({
    color: lanHex,
    alpha: 0.45 * flicker,
  });

  // 5. Natural arched front root-hollow alcove glowing warmly within
  g.moveTo(-6.2, 4.8)
    .quadraticCurveTo(-7.2, -10.5, 0, -13.2)
    .quadraticCurveTo(7.2, -10.5, 6.2, 4.8)
    .quadraticCurveTo(0, 6.4, -6.2, 4.8)
    .closePath()
    .fill(0x1b130e)
    .stroke({ width: 1.2, color: INK, join: 'round' });

  // Warm breathing amber hearth glow inside the front hollow
  g.ellipse(0, -3.5, 5.2 * breath, 6.8 * breath).fill({
    color: lanHex,
    alpha: 0.38 * flicker,
  });
  g.ellipse(0, -2.5, 3.0 * breath, 3.8 * breath).fill({
    color: 0xffdf94,
    alpha: 0.78 * flicker,
  });
  g.circle(0, -2.0, 1.5 * flicker).fill({ color: 0xfff8df, alpha: 0.92 });

  // Tiny drifting golden spore rising out of the hollow crown
  const sporeP = (nowSec * 0.45 + phase) % 1;
  const spX = Math.sin(nowSec * 2.1 + phase) * 3.8;
  const spY = -24 - sporeP * 14;
  g.circle(spX, spY, 1.25 * (1 - sporeP * 0.4)).fill({
    color: 0xffe8a6,
    alpha: Math.sin(sporeP * Math.PI) * 0.85,
  });

  // 6. Sculpted bracket shelf mushrooms stepped up the shaded right bark
  for (const [mx, my, rx, ry] of [
    [13.4, -14.2, 4.6, 2.0],
    [15.6, -10.2, 3.8, 1.7],
    [11.8, -6.8, 3.2, 1.5],
  ] as const) {
    g.ellipse(mx, my + 0.9, rx * 0.92, ry * 0.8).fill(fungiUnder);
    g.ellipse(mx, my, rx, ry).fill(fungiTop).stroke({ width: 0.9, color: INK });
  }

  // 7. Velvet moss cushions & marsh grass tucked into the left root pocket
  g.ellipse(-16.5, 1.8, 6.8, 3.0).fill(mossHex).stroke({ width: 0.9, color: INK, alpha: 0.72 });
  g.ellipse(-17.4, 1.0, 4.2, 1.7).fill(mossHiHex);
  g.ellipse(-12.2, -25.8, 3.8, 1.5).fill(mossHex).stroke({ width: 0.75, color: INK, alpha: 0.65 });

  const sway = Math.sin(nowSec * 1.65 + phase) * 2.0;
  g.moveTo(-22.5, 2.2)
    .quadraticCurveTo(-24.8 + sway * 0.5, -7.5, -23.0 + sway, -15.5)
    .stroke({ width: 1.35, color: reedHex, cap: 'round' });
  g.moveTo(-19.8, 1.5)
    .quadraticCurveTo(-20.8 + sway * 0.4, -6.5, -18.5 + sway, -12.5)
    .stroke({ width: 1.15, color: reedHiHex, cap: 'round' });
}

/**
 * Draws one weathered 2.5D timber span of the Ruined Marsh Boardwalk
 * (`ruined_boardwalk`). Each of the 3 spans (`spanIdx` 0, 1, 2) has organic
 * age variation (missing planks, broken pilings, submerged remnants, moss,
 * poking reeds), while preserving a clean, intact perch plank on the center
 * span (`spanIdx === 1`) at `(9, -7)` for `drawPerchedHeron`.
 */
export function drawProceduralRuinedBoardwalkSpan(
  g: Graphics,
  rx: number,
  ry: number,
  spanIdx: number,
  nowSec: number,
  phase: number,
  palette: PondPalette,
): void {
  const rippleHex = rgbToHex(palette.ripple);
  const mossHex = rgbToHex(palette.bankMoss);
  const mossHiHex = mixColor(0x6e8c64, palette.lilyHi, 0.35);
  const reedHex = rgbToHex(palette.reedStem);
  const reedHiHex = rgbToHex(palette.reedHi);
  const cedarLight = mixColor(0x8e6648, palette.bankRim, 0.16);
  const cedarMain = mixColor(0x705039, palette.bank, 0.26);
  const cedarDark = mixColor(0x473325, palette.bank, 0.35);
  const wetWood = mixColor(0x2d2118, palette.water, 0.35);

  // 1. Soft water cast shadow & lapping surface rings
  g.ellipse(rx, ry + 5.5, 36, 13.5).fill({ color: 0x071015, alpha: 0.25 });
  g.ellipse(rx, ry + 4.5, 38, 15.5).stroke({ width: 0.9, color: rippleHex, alpha: 0.28 });

  // Faint submerged broken plank ghost off the outer ends (ties the 3 spans visually)
  if (spanIdx === 0 || spanIdx === 2) {
    const dir = spanIdx === 0 ? 1 : -1;
    g.roundRect(rx + dir * 32 - 6, ry + 2, 12, 4.5, 1.0).fill({
      color: wetWood,
      alpha: 0.38,
    });
  }

  // 2. Rear timber pilings (behind the deck)
  const rearPilings: readonly [number, number, number][] = [
    [-25, -9, spanIdx === 0 ? 18 : 13],
    [0, -9, spanIdx === 2 ? 17 : 12],
    [25, -9, spanIdx === 1 ? 15 : 19],
  ];
  for (const [px, py, h] of rearPilings) {
    g.roundRect(rx + px - 2.4, ry + py - h + 6, 4.8, h, 1.1)
      .fill(cedarDark)
      .stroke({ width: 1.05, color: INK });
    // Moss cap on taller weathered rear posts
    if (h >= 17) {
      g.ellipse(rx + px, ry + py - h + 6.4, 2.8, 1.2).fill(mossHex);
    }
  }

  // 3. Front submerged pilings with waterline dark wet bands & individual ripples
  const frontPilings: readonly [number, number][] = [
    [-26, 4.5],
    [-8, 5.5],
    [10, 5.5],
    [26, 4.5],
  ];
  for (const [px, py] of frontPilings) {
    g.ellipse(rx + px, ry + py + 5.5, 6.2, 2.8).stroke({
      width: 0.85,
      color: rippleHex,
      alpha: 0.34,
    });
    g.roundRect(rx + px - 2.5, ry + py - 7, 5.0, 12.5, 1.1)
      .fill(cedarDark)
      .stroke({ width: 1.1, color: INK });
    // Wet waterline staining band
    g.rect(rx + px - 2.0, ry + py + 2.0, 4.0, 3.2).fill({ color: wetWood, alpha: 0.72 });
  }

  // 4. Longitudinal timber stringer beam visible beneath planks
  g.roundRect(rx - 30, ry - 0.5, 60, 4.0, 1.0)
    .fill(cedarDark)
    .stroke({ width: 1.15, color: INK });

  // 5. Individual 2.5D cedar deck planks (with gaps/missing planks on outer spans)
  // 8 plank slots across [-29..+29], each ~6.8px wide, aligned cleanly in 2.5D perspective
  const plankCount = 8;
  const plankW = 6.6;
  const startX = rx - 29.5;
  const sway = Math.sin(nowSec * 1.55 + phase + spanIdx * 1.4) * 1.8;

  for (let i = 0; i < plankCount; i++) {
    // Authentic ruin gaps on outer spans (keep center span intact around x=9 for the heron!)
    const isMissing =
      (spanIdx === 0 && (i === 1 || i === 6)) ||
      (spanIdx === 2 && (i === 2 || i === 5)) ||
      (spanIdx === 1 && i === 0);

    const px = startX + i * 7.5;
    if (isMissing) {
      // Slender marsh reeds poking up through the missing plank gap
      const reedX = px + 3.2;
      g.moveTo(reedX, ry + 2)
        .quadraticCurveTo(reedX + sway * 0.45, ry - 7, reedX + sway, ry - 14.5)
        .stroke({ width: 1.15, color: reedHex, cap: 'round' });
      g.moveTo(reedX + 2.0, ry + 1.5)
        .quadraticCurveTo(reedX + 2.2 + sway * 0.35, ry - 5.5, reedX + 3.0 + sway, ry - 11.2)
        .stroke({ width: 0.95, color: reedHiHex, cap: 'round' });
      continue;
    }

    // Subtle organic vertical wear/settling (center heron perch planks i=4,5,6 stay flat & level)
    const isHeronPlank = spanIdx === 1 && i >= 4 && i <= 6;
    const drop = isHeronPlank ? 0 : (i * 7 + spanIdx * 3) % 3 === 0 ? 0.9 : 0;
    const tilt = isHeronPlank ? 0 : i === 7 && spanIdx === 2 ? 2.2 : 0;
    const topY = ry - 11.2 + drop;
    const botY = ry - 1.2 + drop;
    const plankFill = (i + spanIdx) % 2 === 0 ? cedarLight : cedarMain;

    // Front vertical thickness/fascia edge of the plank
    g.poly(
      [px, botY, px + plankW, botY + tilt, px + plankW, botY + 3.0 + tilt, px, botY + 3.0],
      true,
    )
      .fill(cedarDark)
      .stroke({ width: 0.95, color: INK, join: 'round' });

    // Top weathered cedar plank surface
    g.poly([px, topY, px + plankW, topY + tilt, px + plankW, botY + tilt, px, botY], true)
      .fill(plankFill)
      .stroke({ width: 1.05, color: INK, join: 'round' });

    // Subtle wood grain streak & iron nail dots
    g.moveTo(px + plankW * 0.5, topY + 1.6)
      .lineTo(px + plankW * 0.5, botY - 1.4)
      .stroke({ width: 0.65, color: cedarDark, alpha: 0.45 });
    g.circle(px + 2.0, topY + 2.2, 0.65).fill({ color: INK, alpha: 0.55 });
    g.circle(px + plankW - 2.0, botY - 2.2 + tilt * 0.5, 0.65).fill({ color: INK, alpha: 0.55 });
  }

  // 6. Moss cushions clinging to damp plank corners (avoiding heron perch at x=9)
  const mossX = spanIdx === 1 ? rx - 18 : rx + (spanIdx === 0 ? -14 : 16);
  g.ellipse(mossX, ry - 9.8, 4.8, 2.0)
    .fill(mossHex)
    .stroke({ width: 0.8, color: INK, alpha: 0.65 });
  g.ellipse(mossX - 0.8, ry - 10.3, 2.8, 1.1).fill(mossHiHex);
}

/**
 * Draws one carved hexagonal-pedestal column of the Mirror Torii gate
 * (`mirror_torii`) with stepped granite `kamebara` base, wet waterline collar,
 * tapered 3-value faceted column, top `daiwa` collar ring, and moss tufts.
 */
export function drawProceduralMirrorToriiPillar(
  g: Graphics,
  side: -1 | 1,
  nowSec: number,
  phase: number,
  palette: PondPalette,
): void {
  const rippleHex = rgbToHex(palette.ripple);
  const mossHex = rgbToHex(palette.bankMoss);
  const mossHiHex = mixColor(0x6e8c64, palette.lilyHi, 0.36);
  const stoneDark = mixColor(0x313b44, palette.bank, 0.32);
  const stoneMid = mixColor(0x4c5a65, palette.bank, 0.24);
  const stoneLight = mixColor(0x6a7a86, palette.waveStroke, 0.24);
  const stoneHi = mixColor(0x8395a0, palette.bankRim, 0.2);

  // Subtle lapping water ring + cast shadow at waterline
  const rp = (nowSec * 0.35 + phase + (side === 1 ? 0.5 : 0)) % 1;
  g.ellipse(0, 2.8, 12.5 + rp * 8.5, (12.5 + rp * 8.5) * 0.45).stroke({
    width: 0.85,
    color: rippleHex,
    alpha: (1 - rp) * 0.34,
  });
  g.ellipse(0, 2.5, 13, 5.8).stroke({ width: 0.95, color: rippleHex, alpha: 0.36 });
  g.ellipse(0, 3.4, 12.2, 5.2).fill({ color: 0x071016, alpha: 0.32 });

  // Stepped chamfered hexagonal stone plinth (kamebara)
  g.poly([-11.5, 1.4, -7.8, -2.0, 7.8, -2.0, 11.5, 1.4, 7.8, 4.4, -7.8, 4.4], true)
    .fill(stoneDark)
    .stroke({ width: 1.25, color: INK, join: 'round' });
  g.poly([-8.8, -0.4, -6.0, -3.2, 6.0, -3.2, 8.8, -0.4, 6.0, 2.0, -6.0, 2.0], true)
    .fill(stoneMid)
    .stroke({ width: 1.05, color: INK, join: 'round' });
  g.poly([-8.8, -0.4, -6.0, -3.2, -0.5, -3.2, -0.5, 2.0, -6.0, 2.0], true).fill({
    color: stoneLight,
    alpha: 0.5,
  });

  // Tapered weathered stone torii column (hashira) leaning subtly inward like traditional Myōjin torii
  const lean = -side * 1.4;
  g.poly([-5.2, -1.6, -4.1 + lean, -44.5, 4.1 + lean, -44.5, 5.2, -1.6], true)
    .fill(stoneMid)
    .stroke({ width: 1.35, color: INK, join: 'round' });
  // Sunlit left bevel + shaded right flank
  g.poly([-4.8, -1.8, -3.8 + lean, -44.2, -0.3 + lean, -44.2, -0.6, -1.8], true).fill({
    color: stoneLight,
    alpha: 0.56,
  });
  g.poly([1.4 + lean, -44.2, 3.9 + lean, -44.2, 4.8, -1.8, 1.8, -1.8], true).fill({
    color: stoneDark,
    alpha: 0.5,
  });

  // Subtle weathered chisel seam & top collar ring (daiwa)
  g.moveTo(-0.5, -3.0)
    .lineTo(-0.4 + lean * 0.85, -38.0)
    .stroke({ width: 0.75, color: INK, alpha: 0.38 });
  g.roundRect(-5.0 + lean, -43.0, 10.0, 3.0, 1.0)
    .fill(stoneHi)
    .stroke({ width: 1.0, color: INK });

  // Moss cushion tucked at the plinth base
  const mx = side === -1 ? -6.2 : 5.6;
  g.ellipse(mx, 1.4, 3.5, 1.5).fill(mossHex).stroke({ width: 0.75, color: INK, alpha: 0.65 });
  g.ellipse(mx - 0.4, 1.0, 2.0, 0.85).fill(mossHiHex);
}

/**
 * Draws the swept upturned Japanese Myōjin Mirror Torii overhead lintel (`airGfx`):
 * lower `nuki` tie-beam with protruding wedge keys (`kusabi`), central carved
 * `gakuzuka` tablet with moon-crescent glyph, and swept upturned double-tiered
 * `kasagi` / `shimaki` top lintel with moss accent.
 */
export function drawProceduralMirrorToriiLintel(
  ag: Graphics,
  offset: number,
  mirrorLocked: boolean,
  palette: PondPalette,
): void {
  const mossHex = rgbToHex(palette.bankMoss);
  const mossHiHex = mixColor(0x6e8c64, palette.lilyHi, 0.36);
  const stoneDark = mixColor(0x28313a, palette.bank, 0.32);
  const stoneMid = mixColor(0x4b5964, palette.bank, 0.24);
  const stoneLight = mixColor(0x6c7c88, palette.waveStroke, 0.25);
  const stoneHi = mixColor(0x8899a4, palette.bankRim, 0.22);

  const span = offset + 15;

  // 1. Lower tie-beam (nuki) with protruding end tenons & wedge keys (kusabi)
  ag.roundRect(-span + 5, -37.2, (span - 5) * 2, 5.6, 1.2)
    .fill(stoneMid)
    .stroke({ width: 1.3, color: INK, join: 'round' });
  // Sunlit top bevel strip along nuki
  ag.rect(-span + 6, -36.6, (span - 6) * 2, 1.8).fill({ color: stoneHi, alpha: 0.55 });
  // Carved wedge keys flanking each pillar joint
  for (const px of [-offset + 1.4, offset - 1.4]) {
    ag.roundRect(px - 6.6, -38.4, 13.2, 2.2, 0.7)
      .fill(stoneDark)
      .stroke({ width: 0.9, color: INK });
  }

  // 2. Central carved nameplate tablet (gakuzuka) with moon-crescent engraving
  ag.roundRect(-7.2, -45.5, 14.4, 10.2, 1.4)
    .fill(stoneDark)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  ag.roundRect(-5.4, -44.0, 10.8, 7.2, 0.9)
    .fill(0x202930)
    .stroke({ width: 0.8, color: stoneHi, alpha: 0.65 });
  // Engraved crescent glyph (glows silver-blue when mirrorLocked)
  ag.circle(-0.5, -40.4, 2.4).fill({
    color: mirrorLocked ? 0xeef6ff : 0xa9bec8,
    alpha: mirrorLocked ? 0.95 : 0.75,
  });
  ag.circle(0.6, -40.7, 2.0).fill(0x202930);

  // 3. Swept upturned double-tiered top beam (shimaki under-beam + kasagi cap)
  // Lower stone shimaki curving upward at both tips
  ag.moveTo(-span - 4, -46.8)
    .quadraticCurveTo(0, -43.2, span + 4, -46.8)
    .lineTo(span + 1.5, -42.2)
    .quadraticCurveTo(0, -39.6, -span - 1.5, -42.2)
    .closePath()
    .fill(stoneLight)
    .stroke({ width: 1.25, color: INK, join: 'round' });

  // Upper dark-slate kasagi cap with upturned flared eaves (matching shrine pagoda eaves!)
  ag.moveTo(-span - 9, -51.6)
    .quadraticCurveTo(0, -46.8, span + 9, -51.6)
    .lineTo(span + 4.5, -45.6)
    .quadraticCurveTo(0, -42.6, -span - 4.5, -45.6)
    .closePath()
    .fill(stoneDark)
    .stroke({ width: 1.45, color: INK, join: 'round' });

  // Sunlit upper ridge sheen along the kasagi crest
  ag.moveTo(-span - 6.5, -50.2)
    .quadraticCurveTo(0, -45.8, span + 6.5, -50.2)
    .stroke({ width: 1.25, color: stoneHi, alpha: 0.58, cap: 'round' });

  // Touch of moss resting on the left-center eave shoulder
  ag.ellipse(-28, -46.6, 5.4, 1.8).fill(mossHex).stroke({ width: 0.75, color: INK, alpha: 0.65 });
  ag.ellipse(-28.8, -47.1, 3.0, 0.95).fill(mossHiHex);
}

/**
 * Draws a hand-inked Floating Cedar Bell-Buoy Shrine (`bell_buoy`): chamfered
 * octagonal planked cedar pontoon raft, timber A-frame belfry with curved mini
 * rain-eave cap, and sculpted hanging bronze temple bell (`bonshō`) that rings
 * with a warm golden chime aura on the 4th beat.
 */
export function drawProceduralBellBuoy(
  g: Graphics,
  rx: number,
  ry: number,
  tilt: number,
  bob: number,
  isFourthBeat: boolean,
  beatFrac: number,
  nowSec: number,
  phase: number,
  palette: PondPalette,
): void {
  const rippleHex = rgbToHex(palette.ripple);
  const lanHex = rgbToHex(palette.lanternGlow);
  const lanRefHex = rgbToHex(palette.lanternReflect);
  const cedarLight = mixColor(0x956c4e, palette.bankRim, 0.16);
  const cedarMain = mixColor(0x74523a, palette.bank, 0.25);
  const cedarDark = mixColor(0x473324, palette.bank, 0.34);
  const slateCap = mixColor(0x2e3740, palette.water, 0.26);
  const bronzeDark = mixColor(0x6e542a, palette.bank, 0.24);
  const bronzeMid = mixColor(0xc29648, palette.lanternGlow, 0.28);
  const bronzeHi = isFourthBeat ? 0xfff0b4 : 0xe8c474;

  const y = ry + bob;
  const beatGlow = isFourthBeat ? Math.sin(beatFrac * Math.PI) : 0;

  // 1. Expanding surface water ripple + cast shadow + golden chime reflection on 4th beat
  const ringR = 20 + (isFourthBeat ? beatFrac * 14 : 0);
  g.ellipse(rx, ry + 3.2, ringR, ringR * 0.48).stroke({
    width: isFourthBeat ? 1.45 : 0.95,
    color: isFourthBeat ? 0xf6d982 : rippleHex,
    alpha: isFourthBeat ? 0.35 + beatGlow * 0.48 : 0.34,
  });
  g.ellipse(rx, ry + 4.4, 18.5, 8.6).fill({ color: 0x071015, alpha: 0.28 });

  if (isFourthBeat) {
    const refSway = Math.sin(nowSec * 3.0 + phase) * 1.4;
    g.ellipse(rx + refSway * 0.5, ry + 11.5, 13.5, 4.4).fill({
      color: lanRefHex,
      alpha: 0.24 + beatGlow * 0.26,
    });
    g.ellipse(rx + refSway, ry + 15.6, 8.2, 2.4).fill({
      color: 0xffe49e,
      alpha: 0.18 + beatGlow * 0.22,
    });
  }

  // 2. Chamfered octagonal planked cedar pontoon raft (matching Wish Lantern craft!)
  g.poly(
    [
      rx - 16.5,
      y + 1.5,
      rx - 11.2,
      y - 5.2,
      rx + 11.2,
      y - 5.2,
      rx + 16.5,
      y + 1.5,
      rx + 11.2,
      y + 7.4,
      rx - 11.2,
      y + 7.4,
    ],
    true,
  )
    .fill(cedarDark)
    .stroke({ width: 1.35, color: INK, join: 'round' });

  // Upper beveled raft deck surface + plank seams
  g.poly(
    [
      rx - 13.8,
      y + 0.4,
      rx - 9.2,
      y - 4.4,
      rx + 9.2,
      y - 4.4,
      rx + 13.8,
      y + 0.4,
      rx + 9.2,
      y + 4.8,
      rx - 9.2,
      y + 4.8,
    ],
    true,
  )
    .fill(cedarMain)
    .stroke({ width: 1.0, color: INK, alpha: 0.78, join: 'round' });
  g.poly(
    [rx - 13.4, y + 0.4, rx - 9.0, y - 4.2, rx, y - 4.2, rx - 1.5, y + 4.6, rx - 9.0, y + 4.6],
    true,
  ).fill({
    color: cedarLight,
    alpha: 0.45,
  });
  for (const px of [-5.2, 0, 5.2]) {
    g.moveTo(rx + px, y - 4.0)
      .lineTo(rx + px, y + 4.4)
      .stroke({ width: 0.75, color: cedarDark, alpha: 0.65 });
  }

  // 3. Sculpted timber A-frame belfry posts + crossbeam + curved mini rain-eave cap
  const topX = rx + tilt;
  const topY = y - 28.5;
  // Left & right sloped cedar struts
  g.moveTo(rx - 9.2, y + 0.5)
    .lineTo(topX - 2.6, topY + 2.5)
    .stroke({ width: 3.4, color: INK, cap: 'round' });
  g.moveTo(rx - 9.2, y + 0.5)
    .lineTo(topX - 2.6, topY + 2.5)
    .stroke({ width: 1.85, color: cedarLight, cap: 'round' });
  g.moveTo(rx + 9.2, y + 0.5)
    .lineTo(topX + 2.6, topY + 2.5)
    .stroke({ width: 3.4, color: INK, cap: 'round' });
  g.moveTo(rx + 9.2, y + 0.5)
    .lineTo(topX + 2.6, topY + 2.5)
    .stroke({ width: 1.85, color: cedarDark, cap: 'round' });

  // Horizontal mortised crossbeam near top
  g.moveTo(topX - 7.5, topY + 6.0)
    .lineTo(topX + 7.5, topY + 6.0)
    .stroke({ width: 2.8, color: INK, cap: 'round' });
  g.moveTo(topX - 7.5, topY + 6.0)
    .lineTo(topX + 7.5, topY + 6.0)
    .stroke({ width: 1.4, color: cedarMain, cap: 'round' });

  // Curved upturned mini pagoda rain-cap crowning the belfry
  g.moveTo(topX - 9.5, topY + 2.5)
    .quadraticCurveTo(topX, topY - 4.2, topX + 9.5, topY + 2.5)
    .quadraticCurveTo(topX, topY + 1.0, topX - 9.5, topY + 2.5)
    .closePath()
    .fill(slateCap)
    .stroke({ width: 1.15, color: INK, join: 'round' });
  g.circle(topX, topY - 2.2, 1.5)
    .fill(bronzeMid)
    .stroke({ width: 0.8, color: INK });

  // 4. Sculpted hanging bronze temple bell (bonshō) with flared lip & swinging clapper
  const bellX = topX + tilt * 0.25;
  const bellTopY = topY + 7.5;
  const bellBotY = topY + 17.5;
  if (isFourthBeat) {
    g.circle(bellX, bellTopY + 5.5, 7.8 + beatGlow * 3.2).fill({
      color: lanHex,
      alpha: 0.26 + beatGlow * 0.34,
    });
  }
  // Hanging hook
  g.moveTo(topX, topY + 6.0)
    .lineTo(bellX, bellTopY)
    .stroke({ width: 1.0, color: INK });
  // Flared bronze temple bell silhouette
  g.moveTo(bellX - 3.0, bellTopY + 1.2)
    .quadraticCurveTo(bellX, bellTopY - 1.2, bellX + 3.0, bellTopY + 1.2)
    .quadraticCurveTo(bellX + 3.6, bellTopY + 6.5, bellX + 5.2, bellBotY)
    .quadraticCurveTo(bellX, bellBotY + 1.8, bellX - 5.2, bellBotY)
    .quadraticCurveTo(bellX - 3.6, bellTopY + 6.5, bellX - 3.0, bellTopY + 1.2)
    .closePath()
    .fill(isFourthBeat ? 0xf0c96e : bronzeMid)
    .stroke({ width: 1.15, color: INK, join: 'round' });
  // Sunlit left bell highlight & decorative horizontal bronze collar band
  g.moveTo(bellX - 2.4, bellTopY + 2.2)
    .quadraticCurveTo(bellX - 2.8, bellTopY + 6.5, bellX - 3.5, bellBotY - 0.8)
    .stroke({ width: 1.2, color: bronzeHi, alpha: 0.78, cap: 'round' });
  g.moveTo(bellX - 3.8, bellTopY + 6.5)
    .lineTo(bellX + 3.8, bellTopY + 6.5)
    .stroke({ width: 0.85, color: bronzeDark, alpha: 0.72 });
  // Swinging bronze clapper bead peeking beneath the rim
  g.circle(bellX + tilt * 0.3, bellBotY + 1.2, 1.55)
    .fill(bronzeHi)
    .stroke({ width: 0.8, color: INK });
}

/**
 * Draws the grounded mossy islet and gnarled leaning trunk for `willow_canopy`
 * (`extraContainers[0]`), replacing flat circles and straight trapezoid trunks
 * with splayed roots, fissured bark, and organic shoreline boulders.
 */
export function drawProceduralWillowTrunk(tg: Graphics, palette: PondPalette): void {
  const rippleHex = rgbToHex(palette.ripple);
  const bankHex = rgbToHex(palette.bank);
  const mossHex = rgbToHex(palette.bankMoss);
  const mossHiHex = mixColor(0x6e8c64, palette.lilyHi, 0.36);
  const rimHex = rgbToHex(palette.bankRim);
  const barkDark = mixColor(0x3a281c, palette.bank, 0.34);
  const barkMid = mixColor(0x5d422f, palette.bank, 0.25);
  const barkLight = mixColor(0x7c5a40, palette.bankRim, 0.16);
  const rockMid = mixColor(0x4c5862, palette.bank, 0.26);

  // Soft waterline ripple & organic scalloped shore mound (never concentric circles)
  tg.ellipse(0, 3.0, 29, 15.5).stroke({ width: 0.95, color: rippleHex, alpha: 0.34 });
  tg.ellipse(0, 4.2, 27, 13.8).fill({ color: 0x081116, alpha: 0.28 });
  tg.poly(
    [-25, 1.5, -20, -7.8, -6, -12.6, 12, -11.4, 24, -4.8, 25.5, 2.5, 14, 10.2, -12, 10.6],
    true,
  )
    .fill(bankHex)
    .stroke({ width: 1.45, color: rimHex, alpha: 0.72, join: 'round' });
  tg.poly([-20, -0.5, -15, -7.4, -4, -10.5, 10, -9.2, 18.5, -3.6, 17, 4.2, 5, 6.8, -12, 6.4], true)
    .fill(mossHex)
    .stroke({ width: 1.0, color: INK, alpha: 0.52, join: 'round' });
  tg.ellipse(-7, -4.5, 8.5, 4.0).fill({ color: mossHiHex, alpha: 0.48 });

  // Small faceted shore stone nestled beside the roots
  tg.poly([10, 1.5, 15, -2.5, 21, -0.8, 22, 4.2, 14, 6.0], true)
    .fill(rockMid)
    .stroke({ width: 1.0, color: INK, join: 'round' });

  // Splayed gnarled willow roots gripping the mossy bank
  tg.moveTo(-6, -3)
    .quadraticCurveTo(-14, 1, -18, 4.8)
    .quadraticCurveTo(-11, 7.2, -4, 3.2)
    .closePath()
    .fill(barkLight)
    .stroke({ width: 1.15, color: INK, join: 'round' });
  tg.moveTo(4, -2)
    .quadraticCurveTo(10, 2, 14, 5.2)
    .quadraticCurveTo(8, 7.4, 2, 3.5)
    .closePath()
    .fill(barkDark)
    .stroke({ width: 1.15, color: INK, join: 'round' });

  // Sculpted leaning gnarled willow trunk rising smoothly toward the overhead bough
  tg.moveTo(-8.5, 1.8)
    .quadraticCurveTo(-2, -19, 15.5, -43.5)
    .lineTo(24.5, -40.5)
    .quadraticCurveTo(10.5, -18.5, 6.5, 2.2)
    .quadraticCurveTo(-1, 5.2, -8.5, 1.8)
    .closePath()
    .fill(barkMid)
    .stroke({ width: 1.4, color: INK, join: 'round' });
  // Sunlit left bark bevel + fissured bark lines
  tg.moveTo(-7.8, 1.2)
    .quadraticCurveTo(-1.6, -18.5, 15.8, -42.8)
    .lineTo(19.6, -41.6)
    .quadraticCurveTo(4.2, -18.5, -1.2, 2.5)
    .closePath()
    .fill({ color: barkLight, alpha: 0.58 });
  tg.moveTo(-2.5, 0.5)
    .quadraticCurveTo(3.5, -17, 17.5, -39)
    .moveTo(2.5, 1.0)
    .quadraticCurveTo(7.5, -15, 21.0, -37)
    .stroke({ width: 0.85, color: INK, alpha: 0.5, cap: 'round' });
}

/**
 * Draws the overhead sumi-e weeping willow canopy (`willow_canopy` on `airLayer`):
 * forked arching timber boughs, soft multi-lobed watercolor foliage clouds (no
 * hard geometric ovals!), and gracefully curving weeping curtains with angled,
 * tapered lance-shaped willow leaves.
 */
export function drawProceduralWillowCanopy(
  g: Graphics,
  trunkRelX: number,
  trunkRelY: number,
  breeze: number,
  nowSec: number,
  phase: number,
  palette: PondPalette,
): void {
  const mossHex = rgbToHex(palette.bankMoss);
  const lilyHex = rgbToHex(palette.lily);
  const lilyHiHex = rgbToHex(palette.lilyHi);
  const lilyDarkHex = rgbToHex(palette.lilyDark);
  const reedHiHex = rgbToHex(palette.reedHi);
  const barkMid = mixColor(0x5d422f, palette.bank, 0.25);
  const barkLight = mixColor(0x7c5a40, palette.bankRim, 0.16);

  // 1. Arching main bough + secondary forked limb reaching across the water
  const bx0 = trunkRelX + 18;
  const by0 = trunkRelY - 40;
  g.moveTo(bx0, by0)
    .quadraticCurveTo(trunkRelX * 0.32, -66, 26, -52)
    .stroke({ width: 5.8, color: INK, cap: 'round' });
  g.moveTo(bx0, by0)
    .quadraticCurveTo(trunkRelX * 0.32, -66, 26, -52)
    .stroke({ width: 3.4, color: barkMid, cap: 'round' });
  g.moveTo(bx0 + 2, by0 - 1.2)
    .quadraticCurveTo(trunkRelX * 0.32, -67.2, 24, -53)
    .stroke({ width: 1.1, color: barkLight, alpha: 0.65, cap: 'round' });

  // Secondary upper fork branch
  g.moveTo(trunkRelX * 0.45, -56)
    .quadraticCurveTo(-8, -68, 12, -63)
    .stroke({ width: 3.2, color: INK, cap: 'round' });
  g.moveTo(trunkRelX * 0.45, -56)
    .quadraticCurveTo(-8, -68, 12, -63)
    .stroke({ width: 1.7, color: barkMid, cap: 'round' });

  // Helper to draw an organic scalloped watercolor foliage cloud (instead of a rigid ellipse)
  const drawLeafCloud = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    fillCol: number,
    alpha: number,
    seed: number,
  ): void => {
    const pts: [number, number][] = [];
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const lobe = 1 + Math.sin(a * 3 + seed) * 0.12 + Math.cos(a * 5 - seed) * 0.07;
      pts.push([cx + Math.cos(a) * rx * lobe, cy + Math.sin(a) * ry * lobe]);
    }
    const startX = (pts[steps - 1][0] + pts[0][0]) * 0.5;
    const startY = (pts[steps - 1][1] + pts[0][1]) * 0.5;
    g.moveTo(startX, startY);
    for (let i = 0; i < steps; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % steps];
      g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5);
    }
    g.closePath().fill({ color: fillCol, alpha }).stroke({ width: 1.15, color: INK, alpha: 0.62 });
  };

  // 2. Layered watercolor foliage crown (deep shadow underside -> mid -> sunlit upper tufts)
  const drift = breeze * 0.22;
  drawLeafCloud(-26 + drift, -54, 24, 12.5, lilyDarkHex, 0.9, 0.4);
  drawLeafCloud(24 + drift, -51, 22, 11.5, lilyDarkHex, 0.9, 1.8);
  drawLeafCloud(0 + drift, -62, 32, 15.5, mossHex, 0.92, 2.5);
  drawLeafCloud(-16 + drift, -59, 21, 11.0, lilyHex, 0.88, 3.2);
  drawLeafCloud(14 + drift, -57, 22, 11.5, lilyHex, 0.88, 4.1);
  // Soft sunlit upper-left crown highlights (no heavy ink outline so it feels airy & painted)
  g.ellipse(-12 + drift, -64, 14, 6.2).fill({ color: lilyHiHex, alpha: 0.52 });
  g.ellipse(8 + drift, -62, 11, 5.2).fill({ color: reedHiHex, alpha: 0.42 });

  // 3. Graceful weeping willow curtains with angled, tapered lance-shaped leaves
  const strands: readonly [number, number, number, number][] = [
    [-40, -52, 26, -0.32],
    [-31, -55, 38, -0.18],
    [-21, -57, 33, -0.05],
    [-11, -59, 44, 0.08],
    [-1, -60, 35, 0.14],
    [10, -58, 42, 0.18],
    [21, -54, 34, 0.25],
    [31, -51, 28, 0.34],
    [39, -49, 21, 0.42],
  ];

  for (const [idx, [sx, sy, len, curve]] of strands.entries()) {
    const localSway =
      breeze * (0.68 + (idx % 3) * 0.18) + Math.sin(nowSec * 1.55 + phase + idx * 0.9) * 1.6;
    const midX = sx + localSway * 0.45 + curve * 7;
    const midY = sy + len * 0.52;
    const tipX = sx + localSway + curve * 13;
    const tipY = sy + len;

    // Slender curving willow stem
    g.moveTo(sx, sy)
      .quadraticCurveTo(midX, midY, tipX, tipY)
      .stroke({ width: 1.05, color: lilyDarkHex, alpha: 0.72, cap: 'round' });

    // Angled, tapered lance-shaped willow leaf pairs alternating along the stem
    const leafSteps = len > 35 ? [0.22, 0.42, 0.62, 0.8, 0.95] : [0.28, 0.55, 0.82];
    for (const [li, frac] of leafSteps.entries()) {
      const inv = 1 - frac;
      const lx = inv * inv * sx + 2 * inv * frac * midX + frac * frac * tipX;
      const ly = inv * inv * sy + 2 * inv * frac * midY + frac * frac * tipY;
      const side = (idx + li) % 2 === 0 ? 1 : -1;
      const leafLen = 5.4 * (1 - frac * 0.32);
      const leafCol = frac > 0.7 ? reedHiHex : li % 2 === 0 ? lilyHiHex : lilyHex;
      const lTipX = lx + side * (leafLen * 0.65) + localSway * 0.12;
      const lTipY = ly + leafLen * 0.88;
      const lMidX = (lx + lTipX) * 0.5;
      const lMidY = (ly + lTipY) * 0.5;

      g.moveTo(lx, ly)
        .quadraticCurveTo(lMidX + side * 1.6, lMidY - 0.8, lTipX, lTipY)
        .quadraticCurveTo(lMidX - side * 1.2, lMidY + 0.9, lx, ly)
        .closePath()
        .fill({ color: leafCol, alpha: 0.86 })
        .stroke({ width: 0.55, color: INK, alpha: 0.42 });
    }
  }
}

/**
 * Draws one hand-inked segmented bamboo Wind-Chime Post (`wind_chime_post`) with
 * jointed bamboo nodes, slender bamboo leaves, a suspended brass/glass fūrin bell,
 * and a fluttering ivory-and-vermilion tanzaku poetry strip that glows warmly
 * when brushed by the skiff's wake.
 */
export function drawProceduralWindChimePost(
  g: Graphics,
  rx: number,
  ry: number,
  postIdx: number,
  bend: number,
  sway: number,
  active: boolean,
  nowSec: number,
  phase: number,
  palette: PondPalette,
): void {
  const rippleHex = rgbToHex(palette.ripple);
  const reedHex = rgbToHex(palette.reedStem);
  const reedHiHex = rgbToHex(palette.reedHi);
  const bambooDark = mixColor(0x5d6e4c, palette.reedStem, 0.35);
  const bambooMid = mixColor(0x8fa36c, palette.reedHi, 0.32);
  const bambooHi = mixColor(0xc5cb94, palette.bankRim, 0.25);

  // Clearly ascending heights left -> right (deepest -> highest pitch)
  const h = 30 + postIdx * 9;
  const lean = bend + sway;
  const midX = rx + lean * 0.42;
  const midY = ry - h * 0.5;
  const tipX = rx + lean;
  const tipY = ry - h;

  // Waterline ripple ring (warms to gold when freshly brushed)
  g.ellipse(rx, ry + 2.4, active ? 20 : 16, active ? 9.2 : 7.4).stroke({
    width: active ? 1.55 : 0.95,
    color: active ? 0xf4cf76 : rippleHex,
    alpha: active ? 0.72 : 0.34,
  });
  g.ellipse(rx, ry + 3.0, 7.5, 3.2).fill({ color: 0x071015, alpha: 0.24 });

  // Segmented curving bamboo culm with dark ink outline + sunlit inner cane
  g.moveTo(rx, ry + 2)
    .quadraticCurveTo(midX, midY, tipX, tipY)
    .stroke({ width: 4.2, color: INK, cap: 'round' });
  g.moveTo(rx, ry + 2)
    .quadraticCurveTo(midX, midY, tipX, tipY)
    .stroke({ width: 2.5, color: bambooMid, cap: 'round' });
  g.moveTo(rx - 0.5, ry + 1.5)
    .quadraticCurveTo(midX - 0.5, midY, tipX - 0.5, tipY)
    .stroke({ width: 0.9, color: bambooHi, alpha: 0.7, cap: 'round' });

  // Crisp horizontal bamboo node rings along the culm
  for (const frac of [0.28, 0.58, 0.84]) {
    const inv = 1 - frac;
    const nx = inv * inv * rx + 2 * inv * frac * midX + frac * frac * tipX;
    const ny = inv * inv * (ry + 2) + 2 * inv * frac * midY + frac * frac * tipY;
    g.moveTo(nx - 2.4, ny)
      .lineTo(nx + 2.4, ny)
      .stroke({ width: 1.15, color: bambooDark, cap: 'round' });
  }

  // Two slender angled bamboo leaves sprouting from the upper node
  const leafBaseX = rx * 0.16 + midX * 0.3 + tipX * 0.54;
  const leafBaseY = ry - h * 0.72;
  g.moveTo(leafBaseX, leafBaseY)
    .quadraticCurveTo(leafBaseX - 6.5, leafBaseY - 4.5, leafBaseX - 11.5, leafBaseY - 2.2)
    .quadraticCurveTo(leafBaseX - 5.5, leafBaseY - 0.8, leafBaseX, leafBaseY)
    .closePath()
    .fill(reedHex)
    .stroke({ width: 0.7, color: INK, alpha: 0.65 });
  g.moveTo(leafBaseX, leafBaseY)
    .quadraticCurveTo(leafBaseX - 4.0, leafBaseY - 7.0, leafBaseX - 7.5, leafBaseY - 9.2)
    .quadraticCurveTo(leafBaseX - 1.8, leafBaseY - 4.8, leafBaseX, leafBaseY)
    .closePath()
    .fill(reedHiHex)
    .stroke({ width: 0.65, color: INK, alpha: 0.6 });

  // Short curved bamboo hanger arm extending right from the tip
  const hookX = tipX + 7.5;
  const hookY = tipY + 1.8;
  g.moveTo(tipX, tipY)
    .quadraticCurveTo(tipX + 4.2, tipY - 2.2, hookX, hookY)
    .stroke({ width: 2.2, color: INK, cap: 'round' });
  g.moveTo(tipX, tipY)
    .quadraticCurveTo(tipX + 4.2, tipY - 2.2, hookX, hookY)
    .stroke({ width: 1.15, color: bambooHi, cap: 'round' });

  // Suspended fūrin wind-bell + fluttering ivory tanzaku poetry strip
  const chimeSway =
    Math.sin(nowSec * (active ? 6.5 : 2.2) + phase + postIdx) * (active ? 3.2 : 1.4);
  const bellX = hookX + chimeSway * 0.35;
  const bellY = hookY + 4.8;
  g.moveTo(hookX, hookY)
    .lineTo(bellX, bellY - 2.5)
    .stroke({ width: 0.8, color: INK });

  if (active) {
    g.circle(bellX, bellY, 6.8).fill({ color: 0xf4cf76, alpha: 0.34 });
  }
  // Domed brass/glass fūrin bell
  g.moveTo(bellX - 3.2, bellY + 2.4)
    .quadraticCurveTo(bellX - 3.0, bellY - 3.0, bellX, bellY - 3.2)
    .quadraticCurveTo(bellX + 3.0, bellY - 3.0, bellX + 3.2, bellY + 2.4)
    .closePath()
    .fill(active ? 0xffe69c : 0xd4b678)
    .stroke({ width: 0.95, color: INK, join: 'round' });

  // Fluttering paper tanzaku poetry slip hanging beneath the bell
  const slipTopY = bellY + 3.2;
  const slipBotX = bellX + chimeSway * 1.15;
  const slipBotY = slipTopY + 10.5;
  g.moveTo(bellX, bellY + 2.0)
    .lineTo(bellX, slipTopY)
    .stroke({ width: 0.7, color: INK });
  g.poly(
    [
      bellX - 1.7,
      slipTopY,
      bellX + 1.7,
      slipTopY,
      slipBotX + 1.8,
      slipBotY,
      slipBotX - 1.8,
      slipBotY,
    ],
    true,
  )
    .fill(active ? 0xfff4d4 : 0xece3cf)
    .stroke({ width: 0.8, color: INK, join: 'round' });
  // Tiny vermilion seal stamp dot at the bottom of the poetry slip
  g.circle(slipBotX, slipBotY - 2.2, 0.85).fill(0xc95a44);
}
