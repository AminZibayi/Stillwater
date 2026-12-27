import type { RowerCostume } from '@/content/cosmetics';
import { clamp, easeInOutCubic, lerp } from '@/core/math';
import { mixColor } from '@/render/world/proceduralArt';
import type { BoatSimulation, Vec2 } from '@/sim/physics/rowingSim';
import type { Graphics } from 'pixi.js';
import { type BoatRenderScene, CREAM, CREAM_FAR, INK } from './boatScene';

/**
 * Pure Concept B (Sumi-e Boatman) + Rig 2:
 * Sculpted seated knees & braced lower legs inside the cockpit, subtly flexing
 * with the rower's torso lean during each stroke.
 */
export function drawSeatedLegs(
  gUnder: Graphics,
  pHip: Vec2,
  lean: number,
  costume: RowerCostume,
): void {
  const trouserHex = costume.id === 'moonlit_robe' ? 0x2c3650 : 0x26384a;
  const kneeX = pHip.x + 11.4 + lean * 1.8;
  const kneeY = pHip.y - 1.8 - lean * 0.6;
  const footX = pHip.x + 18.4;
  const footY = pHip.y + 4.0;

  gUnder
    .moveTo(pHip.x - 3.5, pHip.y + 2.0)
    .bezierCurveTo(pHip.x + 3.0, pHip.y - 2.8, kneeX - 2.0, kneeY - 2.0, kneeX + 1.8, kneeY + 0.5)
    .lineTo(footX, footY)
    .lineTo(footX - 4.2, footY + 2.1)
    .lineTo(kneeX - 2.2, kneeY + 3.4)
    .bezierCurveTo(
      pHip.x + 3.5,
      pHip.y + 5.8,
      pHip.x - 1.2,
      pHip.y + 5.2,
      pHip.x - 3.5,
      pHip.y + 4.0,
    )
    .closePath()
    .fill(trouserHex)
    .stroke({ width: 1.25, color: INK, join: 'round' });

  // Soft sunlit thigh ridge
  gUnder
    .moveTo(pHip.x + 0.8, pHip.y - 0.1)
    .lineTo(kneeX - 0.6, kneeY - 0.4)
    .stroke({ width: 1.5, color: 0x5c748c, alpha: 0.34, cap: 'round' });
}

/**
 * Pure Concept B (Sumi-e Boatman) + Rig 2 Torso:
 * 2-segment curved spine (pelvis -> waist -> chest), stillness ribcage breath,
 * 3-node spring cloth/ribbon secondary motion, and 7 story-grounded garments.
 */
export function drawCostumeTorso(
  scene: BoatRenderScene,
  gTorso: Graphics,
  costume: RowerCostume,
  twist: number,
  dropOffset: number,
  nowSec: number,
  warmth: number,
  lanHex: number,
  lean = 0,
): void {
  const breath = Math.sin(nowSec * 2.1) * 0.38;
  const torsoW =
    (costume.torsoStyle === 'wide_mantle' ? 10.6 : 9.6) - Math.abs(Math.sin(twist)) * 1.05 + breath;
  const spineArch = clamp(lean * 4.8, -3.2, 3.8);
  const waistX = spineArch * 0.42;
  const waistY = -11.2 + dropOffset * 0.45;
  const chestX = spineArch * 0.85;
  const chestY = -22.8 + dropOffset;

  const wave = scene.scarfWave;
  const lag = scene.clothLag;
  const flutter = Math.sin(nowSec * 4.2) * (1.5 + wave * 1.1);
  const torsoCol = costume.palette.torso;
  const torsoSh = mixColor(torsoCol, [14, 22, 34], 0.38);
  const torsoHi = mixColor(torsoCol, [252, 246, 232], 0.28);
  const accent = costume.palette.accent;

  // --- Back Rig-2 Spring Cloth Elements (rendered behind torso silhouette) ---
  if (costume.torsoStyle === 'capelet_scarf') {
    // Keeper of Three Flames: 3-node spring-animated amber silk scarf
    const tailLen = 13.5 + 8.5 * wave + lag * 3.5;
    const midX = chestX - torsoW * 0.52 - tailLen * 0.52;
    const midY = chestY + 2.2 + flutter * 0.65;
    const endX = chestX - torsoW * 0.52 - tailLen;
    const endY = chestY + 5.8 - flutter * 0.55 + lag * 1.4;
    gTorso
      .moveTo(chestX - torsoW * 0.52, chestY + 1.0)
      .quadraticCurveTo(midX, midY, endX, endY)
      .stroke({ width: 5.0, color: INK, cap: 'round' });
    gTorso
      .moveTo(chestX - torsoW * 0.52, chestY + 1.0)
      .quadraticCurveTo(midX, midY, endX, endY)
      .stroke({ width: 2.9, color: accent, cap: 'round' });
  } else if (costume.torsoStyle === 'field_vest') {
    // Nora's Reed-Chime Coat: dangling collar furin bell & fluttering vermilion tanzaku strip
    const bx = chestX - torsoW * 0.62;
    const by = chestY + 1.2;
    const tx = bx - 7.8 - wave * 3.2 - lag * 2.0;
    const ty = by + 7.5 + flutter * 0.5;
    gTorso
      .moveTo(bx, by)
      .quadraticCurveTo(bx - 4.8, by + 2.2 + flutter * 0.3, tx, ty)
      .stroke({ width: 2.7, color: INK, cap: 'round' });
    gTorso
      .moveTo(bx, by)
      .quadraticCurveTo(bx - 4.8, by + 2.2 + flutter * 0.3, tx, ty)
      .stroke({ width: 1.45, color: 0xe86452, cap: 'round' });
    gTorso
      .circle(bx - 4.2, by + 1.6, 2.0)
      .fill(0xe8bd5c)
      .stroke({ width: 0.85, color: INK });
  } else if (costume.torsoStyle === 'knit_cowl') {
    // Idris's Heron Mantle: crimson inner-lining wing-cape back edge
    const swayX = -wave * 2.2 - lag * 1.6;
    gTorso
      .moveTo(chestX - torsoW * 0.62, chestY - 0.5)
      .bezierCurveTo(
        waistX - torsoW * 1.45 + swayX,
        waistY - 4.5,
        waistX - torsoW * 1.55 + swayX,
        waistY + 4.0,
        -torsoW * 1.15 + swayX * 0.7,
        -1.2,
      )
      .lineTo(-torsoW * 0.65, -2.2)
      .closePath()
      .fill(accent)
      .stroke({ width: 1.15, color: INK, join: 'round' });
  } else if (costume.torsoStyle === 'open_vest') {
    // Altar Lotus Kosode: dual trailing blush-pink silk waist ribbons
    const rLen = 12.0 + wave * 6.5 + lag * 3.0;
    for (const [dy, fMul] of [
      [0, 0.55],
      [2.4, -0.45],
    ] as const) {
      const sx = waistX - torsoW * 0.88;
      const sy = waistY + 5.2 + dy;
      gTorso
        .moveTo(sx, sy)
        .quadraticCurveTo(
          sx - rLen * 0.55,
          sy + 1.4 + flutter * fMul,
          sx - rLen,
          sy + 2.2 - flutter * fMul * 0.8,
        )
        .stroke({ width: 3.3, color: INK, cap: 'round' });
      gTorso
        .moveTo(sx, sy)
        .quadraticCurveTo(
          sx - rLen * 0.55,
          sy + 1.4 + flutter * fMul,
          sx - rLen,
          sy + 2.2 - flutter * fMul * 0.8,
        )
        .stroke({ width: 1.85, color: accent, cap: 'round' });
    }
  } else if (costume.torsoStyle === 'wide_mantle') {
    // Crescent Torii Shroud: delicate tapered translucent hagoromo moon-veil ribbon
    const vLen = 15.5 + wave * 8.0 + lag * 3.8;
    const ax = chestX - torsoW * 0.58;
    const ay = chestY + 1.6;
    const c1x = ax - vLen * 0.48;
    const c1y = ay - 4.2 + flutter * 0.6;
    const tipX = ax - vLen;
    const tipY = ay + 1.8 - flutter * 0.7 + lag * 1.2;

    // Tapered billowing silk ribbon (wide at shoulder, feathered point at tip)
    gTorso
      .moveTo(ax, ay - 1.6)
      .quadraticCurveTo(c1x, c1y - 2.4, tipX, tipY)
      .quadraticCurveTo(c1x - 1.0, c1y + 1.8, ax, ay + 2.2)
      .closePath()
      .fill({ color: 0xf4e4be, alpha: 0.52 })
      .stroke({ width: 0.9, color: 0xfff8e6, alpha: 0.78, join: 'round' });

    // Soft secondary lower silk streamer
    const tip2X = ax - vLen * 0.76;
    const tip2Y = ay + 8.4 + flutter * 0.55;
    gTorso
      .moveTo(ax - 0.5, ay + 1.2)
      .quadraticCurveTo(ax - vLen * 0.36, ay + 5.4 - flutter * 0.3, tip2X, tip2Y)
      .quadraticCurveTo(ax - vLen * 0.38, ay + 7.4 - flutter * 0.3, ax - 0.5, ay + 3.4)
      .closePath()
      .fill({ color: 0xdcdfe6, alpha: 0.42 })
      .stroke({ width: 0.75, color: 0xfff8e6, alpha: 0.62, join: 'round' });
  }

  // --- Main 2-Segment Curved Spine Torso Silhouette ---
  const hipL = -torsoW * 0.92;
  const hipR = torsoW * 0.88;
  const shL = chestX - torsoW * 0.74;
  const shR = chestX + torsoW * 0.74;
  const wL = waistX - torsoW * 0.96;
  const wR = waistX + torsoW * 0.92;

  gTorso
    .moveTo(hipL, 2.4)
    .bezierCurveTo(wL - 1.0, waistY + 3.5, wL - 0.8, waistY - 4.2, shL, chestY - 1.8)
    .bezierCurveTo(chestX - 2.0, chestY - 4.8, chestX + 2.4, chestY - 4.8, shR, chestY - 1.6)
    .bezierCurveTo(wR + 0.8, waistY - 4.2, wR + 1.0, waistY + 3.5, hipR, 2.4)
    .bezierCurveTo(2.4, 4.2, -2.4, 4.2, hipL, 2.4)
    .closePath()
    .fill(torsoCol)
    .stroke({ width: 1.48, color: INK, join: 'round' });

  // Soft directional watercolor shading (sunlit left wash + cool shadow right fold)
  gTorso
    .moveTo(hipL + 0.6, 2.0)
    .bezierCurveTo(wL - 0.4, waistY + 3.0, wL - 0.3, waistY - 3.8, shL + 0.5, chestY - 1.2)
    .lineTo(chestX - 0.6, chestY - 3.2)
    .bezierCurveTo(waistX - 1.2, waistY, -1.2, 2.0, -1.2, 2.6)
    .closePath()
    .fill({ color: torsoHi, alpha: 0.24 });

  gTorso
    .moveTo(chestX + 1.8, chestY - 3.2)
    .lineTo(shR - 0.4, chestY - 1.2)
    .bezierCurveTo(wR + 0.4, waistY - 3.8, wR + 0.5, waistY + 3.0, hipR - 0.5, 2.0)
    .lineTo(2.4, 2.6)
    .bezierCurveTo(waistX + 2.8, waistY, chestX + 2.2, chestY - 1.0, chestX + 1.8, chestY - 3.2)
    .closePath()
    .fill({ color: torsoSh, alpha: 0.36 });

  // --- 7 Story-Grounded Garment Details ---
  if (costume.torsoStyle === 'sweater') {
    // 1. Ferryman's Haori: cream-linen diagonal lapel & woven hemp obi sash
    gTorso
      .moveTo(chestX - 3.8, chestY - 2.2)
      .lineTo(waistX + 3.8, waistY - 1.2)
      .lineTo(chestX + 5.8, chestY - 1.8)
      .closePath()
      .fill(accent)
      .stroke({ width: 1.0, color: INK, join: 'round' });
    gTorso
      .moveTo(wL + 0.3, waistY + 5.0)
      .bezierCurveTo(waistX, waistY + 6.8, waistX + 3.8, waistY + 6.4, wR - 0.3, waistY + 5.0)
      .lineTo(wR - 0.2, waistY + 8.2)
      .bezierCurveTo(waistX + 3.8, waistY + 9.4, waistX, waistY + 9.6, wL + 0.2, waistY + 8.2)
      .closePath()
      .fill(mixColor(accent, [36, 48, 60], 0.22))
      .stroke({ width: 0.95, color: INK, join: 'round' });
  } else if (costume.torsoStyle === 'storm_collar') {
    // 2. Willow-Rain Mino: layered golden thatched straw rain-cape tiers
    const tiers: readonly [number, number, number][] = [
      [chestY + 4.4, torsoW * 1.15, 0xd8b25c],
      [chestY + 10.2, torsoW * 1.24, 0xc29844],
    ];
    for (const [ty, tw, col] of tiers) {
      gTorso.moveTo(chestX - tw, ty + 4.2);
      for (let s = -4; s <= 4; s++) {
        const sx = chestX + (s / 4) * tw;
        const sy = ty + 4.2 + (s % 2 === 0 ? 1.7 : -0.4);
        gTorso.lineTo(sx, sy);
      }
      gTorso
        .lineTo(chestX + tw * 0.78, ty - 5.0)
        .lineTo(chestX - tw * 0.78, ty - 5.0)
        .closePath()
        .fill(col)
        .stroke({ width: 1.1, color: INK, join: 'round' });
      for (const sx of [-7.0, -3.5, 0.2, 3.8, 7.2]) {
        gTorso
          .moveTo(chestX + sx * 0.78, ty - 3.8)
          .lineTo(chestX + sx, ty + 3.8)
          .stroke({ width: 0.75, color: INK, alpha: 0.42 });
      }
    }
  } else if (costume.torsoStyle === 'field_vest') {
    // 3. Nora's Reed-Chime Coat: linen lapel, diagonal hemp bell cord & scroll satchel
    gTorso
      .moveTo(chestX - 3.5, chestY - 2.0)
      .lineTo(waistX + 3.6, waistY - 1.8)
      .lineTo(chestX + 5.6, chestY - 1.6)
      .closePath()
      .fill(accent)
      .stroke({ width: 0.95, color: INK, join: 'round' });
    gTorso
      .moveTo(shL + 1.0, chestY - 0.8)
      .lineTo(wR - 1.2, waistY + 7.5)
      .stroke({ width: 1.9, color: 0xc8a468, cap: 'round' });
    gTorso
      .circle(waistX + 1.2, waistY - 1.2, 2.1)
      .fill(0xe8bd5c)
      .stroke({ width: 0.85, color: INK });
    gTorso
      .roundRect(wL + 1.4, waistY + 4.6, 5.2, 5.8, 1.2)
      .fill(0x8c623c)
      .stroke({ width: 0.95, color: INK });
  } else if (costume.torsoStyle === 'capelet_scarf') {
    // 4. Keeper of Three Flames: gold-edged shrine mantle & shimenawa cord with white paper shide
    gTorso
      .moveTo(wL + 0.4, waistY - 3.2)
      .bezierCurveTo(waistX, waistY - 0.4, waistX + 3.6, waistY - 0.8, wR - 0.4, waistY - 3.2)
      .lineTo(shR - 0.2, chestY - 1.5)
      .lineTo(shL + 0.2, chestY - 1.6)
      .closePath()
      .fill(0x36416c)
      .stroke({ width: 1.1, color: INK, join: 'round' });
    gTorso
      .moveTo(wL + 0.6, waistY - 3.2)
      .bezierCurveTo(waistX, waistY - 0.4, waistX + 3.6, waistY - 0.8, wR - 0.6, waistY - 3.2)
      .stroke({ width: 1.65, color: accent, cap: 'round' });
    // Shimenawa waist rope + twin white paper shide zigzags
    gTorso
      .moveTo(wL + 0.2, waistY + 5.8)
      .bezierCurveTo(waistX, waistY + 7.6, waistX + 3.6, waistY + 7.4, wR - 0.2, waistY + 5.8)
      .stroke({ width: 2.3, color: 0xd8b878, cap: 'round' });
    for (const sx of [-3.6, 2.4]) {
      const px = waistX + sx;
      const py = waistY + 6.8;
      gTorso
        .moveTo(px, py)
        .lineTo(px + 1.6, py + 2.0)
        .lineTo(px + 0.3, py + 3.2)
        .lineTo(px + 1.9, py + 5.2)
        .lineTo(px + 0.1, py + 5.4)
        .lineTo(px - 1.2, py + 3.4)
        .lineTo(px + 0.1, py + 2.1)
        .closePath()
        .fill(CREAM)
        .stroke({ width: 0.7, color: INK, join: 'round' });
    }
  } else if (costume.torsoStyle === 'knit_cowl') {
    // 5. Idris's Heron Mantle: crimson lapel & layered mist-grey feathered wing capelet
    gTorso
      .moveTo(chestX - 3.6, chestY - 2.0)
      .lineTo(waistX + 4.0, waistY - 1.5)
      .lineTo(chestX + 5.8, chestY - 1.8)
      .closePath()
      .fill(accent)
      .stroke({ width: 0.95, color: INK, join: 'round' });
    gTorso
      .moveTo(wL - 1.0, waistY - 1.8)
      .bezierCurveTo(waistX - 4.0, waistY + 0.8, waistX + 2.0, waistY + 0.2, wR + 0.4, waistY - 2.4)
      .lineTo(shR, chestY - 1.4)
      .lineTo(shL, chestY - 1.6)
      .closePath()
      .fill(0xbcc2c4)
      .stroke({ width: 1.15, color: INK, join: 'round' });
    for (const sx of [-6.0, -2.2, 1.8, 5.2]) {
      gTorso
        .moveTo(chestX + sx, chestY + 4.2)
        .lineTo(waistX + sx - 0.7, waistY - 1.2)
        .stroke({ width: 0.8, color: INK, alpha: 0.44, cap: 'round' });
    }
  } else if (costume.torsoStyle === 'open_vest') {
    // 6. Altar Lotus Kosode: blush-pink petal lapel & wide silk obi
    gTorso
      .moveTo(chestX - 3.8, chestY - 2.0)
      .lineTo(waistX + 4.0, waistY - 1.4)
      .lineTo(chestX + 6.0, chestY - 1.8)
      .closePath()
      .fill(accent)
      .stroke({ width: 1.0, color: INK, join: 'round' });
    gTorso
      .moveTo(wL + 0.2, waistY + 4.8)
      .bezierCurveTo(waistX, waistY + 6.8, waistX + 3.8, waistY + 6.4, wR - 0.2, waistY + 4.8)
      .lineTo(wR - 0.1, waistY + 8.6)
      .bezierCurveTo(waistX + 3.8, waistY + 10.0, waistX, waistY + 10.2, wL + 0.1, waistY + 8.6)
      .closePath()
      .fill(accent)
      .stroke({ width: 1.0, color: INK, join: 'round' });
  } else if (costume.torsoStyle === 'wide_mantle') {
    // 7. Crescent Torii Shroud: indigo celestial hem, lapel, shoulder shawl & gold crescent crest
    gTorso
      .moveTo(wL + 0.1, waistY + 7.4)
      .bezierCurveTo(waistX, waistY + 9.0, waistX + 3.8, waistY + 8.8, wR - 0.1, waistY + 7.4)
      .lineTo(hipR, 2.4)
      .bezierCurveTo(2.4, 4.2, -2.4, 4.2, hipL, 2.4)
      .closePath()
      .fill(0x2f3b58)
      .stroke({ width: 1.0, color: INK, join: 'round' });
    gTorso
      .moveTo(chestX - 3.8, chestY - 2.0)
      .lineTo(waistX + 4.0, waistY - 1.2)
      .lineTo(chestX + 6.0, chestY - 1.8)
      .closePath()
      .fill(0x2f3b58)
      .stroke({ width: 0.95, color: INK, join: 'round' });
    // Delicate silver-gold crescent crest on chest
    gTorso
      .arc(waistX + 1.4, waistY + 0.8, 2.6, 0.5, 5.2)
      .stroke({ width: 1.25, color: accent, cap: 'round' });
    if (costume.nightRimBoost) {
      gTorso
        .moveTo(shR - 0.6, chestY + 0.5)
        .bezierCurveTo(wR + 0.6, waistY, hipR - 0.4, 1.4, hipR - 1.2, 1.8)
        .stroke({ width: 1.75, color: accent, alpha: 0.72, cap: 'round' });
    }
  }

  // Warm lantern rim-light on torso front edge
  if (warmth > 0.08) {
    gTorso
      .moveTo(shR - 1.2, chestY + 1.4)
      .bezierCurveTo(wR + 0.2, waistY, hipR - 0.8, 1.0, hipR - 1.6, 1.2)
      .stroke({ width: 2.0, color: lanHex, alpha: warmth * 0.48, cap: 'round' });
  }
}

/**
 * Pure Concept B (Sumi-e Boatman) Head:
 * Tapered neck, serene faceless porcelain-cream contour, calligraphic ink hair
 * with low knot, and 7 story-grounded headwear / hair-ornament silhouettes.
 */
export function drawCostumeHead(
  gHead: Graphics,
  costume: RowerCostume,
  nowSec: number,
  clothLag = 0,
): void {
  // Subtle tapered neck
  gHead.roundRect(-2.0, 5.2, 3.6, 4.4, 1.2).fill(CREAM_FAR).stroke({ width: 0.95, color: INK });

  // Serene faceless porcelain-cream head contour
  gHead
    .moveTo(0.4, 7.2)
    .bezierCurveTo(6.6, 6.8, 7.8, 1.8, 6.6, -3.2)
    .bezierCurveTo(4.8, -7.8, -3.2, -7.8, -6.0, -3.2)
    .bezierCurveTo(-7.6, 1.2, -5.0, 6.8, 0.4, 7.2)
    .closePath()
    .fill(CREAM)
    .stroke({ width: 1.45, color: INK, join: 'round' });

  // Calligraphic sumi-e ink hair & low knot
  gHead
    .arc(-0.6, -1.0, 7.6, Math.PI * 0.72, Math.PI * 1.94)
    .bezierCurveTo(3.6, -3.4, -1.2, -2.5, -3.8, 1.5)
    .bezierCurveTo(-5.8, 3.2, -7.0, 4.5, -6.5, 4.8)
    .closePath()
    .fill(INK)
    .stroke({ width: 1.05, color: INK, join: 'round' });
  gHead.circle(-7.9, 2.2, 2.55).fill(INK).stroke({ width: 0.95, color: INK });

  // Story-grounded headwear & hair ornaments
  if (costume.headStyle === 'rain_hood') {
    // 2. Willow-Rain Mino: iconic wide conical sugegasa sedge hat
    gHead
      .moveTo(-16.2, -3.6)
      .quadraticCurveTo(-5.8, -9.0, -0.4, -14.4)
      .quadraticCurveTo(5.8, -9.0, 16.2, -3.6)
      .quadraticCurveTo(0, -0.6, -16.2, -3.6)
      .closePath()
      .fill(costume.palette.hat ?? 0xe2c478)
      .stroke({ width: 1.35, color: INK, join: 'round' });
    gHead
      .moveTo(-0.4, -14.0)
      .lineTo(-10.2, -4.0)
      .moveTo(-0.4, -14.0)
      .lineTo(9.4, -4.0)
      .stroke({ width: 0.8, color: INK, alpha: 0.36 });
  } else if (costume.headStyle === 'straw_hat') {
    // 3. Nora's Reed-Chime Coat: bamboo leaf-crest hair comb tucked into knot
    const sway = Math.sin(nowSec * 2.4) * 0.06 - clothLag * 0.08;
    for (const baseAng of [-2.3, -1.85]) {
      const ang = baseAng + sway;
      const lx = -7.0;
      const ly = 0.5;
      const tx = lx + Math.cos(ang) * 8.4;
      const ty = ly + Math.sin(ang) * 8.4;
      gHead
        .moveTo(lx, ly)
        .quadraticCurveTo((lx + tx) * 0.5 - 2.0, (ly + ty) * 0.5 - 1.4, tx, ty)
        .quadraticCurveTo((lx + tx) * 0.5 + 1.4, (ly + ty) * 0.5 + 1.4, lx, ly)
        .closePath()
        .fill(0x88b074)
        .stroke({ width: 0.85, color: INK, join: 'round' });
    }
  } else if (costume.id === 'lantern_keeper') {
    // 4. Keeper of Three Flames: gilded lantern hairpin
    gHead
      .moveTo(-11.4, -0.2)
      .lineTo(-4.2, 3.8)
      .stroke({ width: 1.6, color: costume.palette.accent, cap: 'round' });
    gHead.circle(-11.4, -0.2, 1.8).fill(0xf8de8c).stroke({ width: 0.8, color: INK });
  } else if (costume.headStyle === 'ribbed_beanie') {
    // 5. Idris's Heron Mantle: tall curved white heron plume + jade bead
    const bob = Math.sin(nowSec * 2.8) * 0.8 - clothLag * 1.6;
    gHead
      .moveTo(-6.4, 1.2)
      .bezierCurveTo(-11.4 + bob, -5.5, -10.4 + bob * 1.4, -13.4, -4.4 + bob * 1.6, -16.4)
      .bezierCurveTo(-7.2 + bob, -11.4, -7.4 + bob * 0.5, -4.8, -4.8, 0.8)
      .closePath()
      .fill(CREAM)
      .stroke({ width: 0.95, color: INK, join: 'round' });
    gHead.circle(-6.3, 1.4, 1.85).fill(0x6ea896).stroke({ width: 0.85, color: INK });
  } else if (costume.headStyle === 'lotus_blossom') {
    // 6. Altar Lotus Kosode: sculpted pointed lotus blossom tucked above ear
    const pulse = 1 + Math.sin(nowSec * 2.2) * 0.04;
    const bx = -5.6;
    const by = -2.6;
    for (const ang of [-2.6, -2.0, -1.35, -0.75]) {
      const tx = bx + Math.cos(ang) * 6.4 * pulse;
      const ty = by + Math.sin(ang) * 5.1 * pulse;
      gHead
        .moveTo(bx, by)
        .quadraticCurveTo(
          (bx + tx) * 0.5 - Math.sin(ang) * 2.1,
          (by + ty) * 0.5 + Math.cos(ang) * 2.1,
          tx,
          ty,
        )
        .quadraticCurveTo(
          (bx + tx) * 0.5 + Math.sin(ang) * 2.1,
          (by + ty) * 0.5 - Math.cos(ang) * 2.1,
          bx,
          by,
        )
        .closePath()
        .fill(costume.palette.hat ?? 0xebadb8)
        .stroke({ width: 0.85, color: INK, join: 'round' });
    }
    gHead
      .circle(bx, by, 1.75)
      .fill(costume.palette.hatAccent ?? 0xf2cb68)
      .stroke({ width: 0.75, color: INK });
  } else if (costume.id === 'moonlit_robe') {
    // 7. Crescent Torii Shroud: refined delicate silver crescent-moon hairpin nestled in hair knot
    gHead.arc(-7.6, -0.4, 3.4, 0.65, 4.95).stroke({ width: 2.4, color: INK, cap: 'round' });
    gHead.arc(-7.6, -0.4, 3.4, 0.65, 4.95).stroke({ width: 1.3, color: 0xf4e4be, cap: 'round' });
  }
}

/**
 * Pure Concept B Crisp Articulated Arm:
 * Deltoid shoulder-cap seam, structured planar 2-tone upper sleeve (tailored or
 * wide haori drape), folded cuff band + elbow crease, tapered forearm, and a
 * sculpted thumb-wrap gripping hand aligned to the oar, tiller, or lantern.
 */
export function drawArmAndHand(
  g: Graphics,
  sh: Vec2,
  el: Vec2,
  hand: Vec2,
  isNear: boolean,
  costume: RowerCostume,
  gripAngle?: number,
  warmth = 0,
): void {
  const sleeveCol = isNear ? costume.palette.torso : costume.palette.torsoFar;
  const sleeveHi = mixColor(sleeveCol, [252, 246, 232], 0.3);
  const sleeveSh = mixColor(sleeveCol, [14, 22, 34], 0.38);
  const skinCol = isNear ? CREAM : CREAM_FAR;
  const cuffBase = costume.palette.trim;
  const cuffCol = isNear ? cuffBase : mixColor(cuffBase, [20, 28, 36], 0.24);
  const isWide =
    costume.torsoStyle === 'capelet_scarf' ||
    costume.torsoStyle === 'open_vest' ||
    costume.torsoStyle === 'wide_mantle' ||
    costume.torsoStyle === 'knit_cowl';

  // 1. Structured upper sleeve (shoulder -> elbow)
  const dx1 = el.x - sh.x;
  const dy1 = el.y - sh.y;
  const l1 = Math.hypot(dx1, dy1) || 1;
  const ux1 = dx1 / l1;
  const uy1 = dy1 / l1;
  const nx1 = -uy1;
  const ny1 = ux1;
  const wSh = isNear ? 3.3 : 2.75;
  const wEl = isNear ? (isWide ? 4.0 : 3.1) : isWide ? 3.0 : 2.35;

  g.moveTo(sh.x + nx1 * wSh, sh.y + ny1 * wSh)
    .lineTo(el.x + nx1 * (wEl * 0.84), el.y + ny1 * (wEl * 0.84))
    .lineTo(el.x - nx1 * (wEl * 1.12), el.y - ny1 * (wEl * 1.12));
  if (isWide) {
    const mx = (sh.x + el.x) * 0.5 - nx1 * (wEl * 0.82);
    const my = (sh.y + el.y) * 0.5 - ny1 * (wEl * 0.82);
    g.quadraticCurveTo(mx, my, sh.x - nx1 * wSh, sh.y - ny1 * wSh);
  } else {
    g.lineTo(sh.x - nx1 * wSh, sh.y - ny1 * wSh);
  }
  g.quadraticCurveTo(
    sh.x - ux1 * wSh * 0.85,
    sh.y - uy1 * wSh * 0.85,
    sh.x + nx1 * wSh,
    sh.y + ny1 * wSh,
  )
    .closePath()
    .fill(sleeveCol)
    .stroke({ width: isNear ? 1.3 : 1.05, color: INK, join: 'round' });

  // Sunlit top wash & shadow underside on upper sleeve
  g.moveTo(sh.x + nx1 * wSh * 0.8, sh.y + ny1 * wSh * 0.8)
    .lineTo(el.x + nx1 * wEl * 0.7, el.y + ny1 * wEl * 0.7)
    .lineTo(el.x, el.y)
    .lineTo(sh.x, sh.y)
    .closePath()
    .fill({ color: sleeveHi, alpha: isNear ? 0.34 : 0.18 });

  g.moveTo(sh.x, sh.y)
    .lineTo(el.x, el.y)
    .lineTo(el.x - nx1 * wEl * 0.92, el.y - ny1 * wEl * 0.92)
    .lineTo(sh.x - nx1 * wSh * 0.82, sh.y - ny1 * wSh * 0.82)
    .closePath()
    .fill({ color: sleeveSh, alpha: isNear ? 0.38 : 0.24 });

  // 2. Tapered forearm (elbow -> wrist)
  const dx2 = hand.x - el.x;
  const dy2 = hand.y - el.y;
  const l2 = Math.hypot(dx2, dy2) || 1;
  const nx2 = -dy2 / l2;
  const ny2 = dx2 / l2;
  const wF0 = isNear ? 2.2 : 1.8;
  const wF1 = isNear ? 1.45 : 1.2;

  g.moveTo(el.x + nx2 * wF0, el.y + ny2 * wF0)
    .lineTo(hand.x + nx2 * wF1, hand.y + ny2 * wF1)
    .lineTo(hand.x - nx2 * wF1, hand.y - ny2 * wF1)
    .lineTo(el.x - nx2 * wF0, el.y - ny2 * wF0)
    .closePath()
    .fill(skinCol)
    .stroke({ width: isNear ? 1.15 : 0.95, color: INK, join: 'round' });

  // 3. Crisp folded cuff band at elbow transition
  const cuffLen = isNear ? 2.35 : 1.85;
  const cuffW = wEl * 0.96;
  g.moveTo(el.x - ux1 * cuffLen + nx1 * cuffW, el.y - uy1 * cuffLen + ny1 * cuffW)
    .lineTo(el.x + ux1 * 0.75 + nx1 * cuffW, el.y + uy1 * 0.75 + ny1 * cuffW)
    .lineTo(el.x + ux1 * 0.75 - nx1 * cuffW * 1.08, el.y + uy1 * 0.75 - ny1 * cuffW * 1.08)
    .lineTo(el.x - ux1 * cuffLen - nx1 * cuffW * 1.08, el.y - uy1 * cuffLen - ny1 * cuffW * 1.08)
    .closePath()
    .fill(cuffCol)
    .stroke({ width: isNear ? 1.0 : 0.85, color: INK, join: 'round' });

  // Inner elbow crease tick & deltoid shoulder-cap seam on near arm
  if (isNear) {
    g.moveTo(el.x + nx1 * 0.45, el.y + ny1 * 0.45)
      .lineTo(el.x - ux1 * 2.1 + nx1 * 1.4, el.y - uy1 * 2.1 + ny1 * 1.4)
      .stroke({ width: 0.8, color: INK, alpha: 0.62, cap: 'round' });

    const sa = Math.atan2(ny1, nx1);
    g.arc(sh.x, sh.y, wSh * 0.96, sa + 0.4, sa + Math.PI - 0.4).stroke({
      width: 0.95,
      color: INK,
      alpha: 0.58,
      cap: 'round',
    });
  }

  // 4. Sculpted gripping hand (oval palm + thumb wrap aligned to gripAngle)
  const ga = gripAngle ?? Math.atan2(dy2, dx2);
  const gca = Math.cos(ga);
  const gsa = Math.sin(ga);
  const hrx = isNear ? 2.5 : 2.05;
  const hry = isNear ? 1.9 : 1.6;
  const hx = hand.x + gca * 0.35;
  const hy = hand.y + gsa * 0.35;

  const hPts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * Math.PI * 2;
    const lx = Math.cos(t) * hrx;
    const ly = Math.sin(t) * hry;
    hPts.push(hx + lx * gca - ly * gsa, hy + lx * gsa + ly * gca);
  }
  g.poly(hPts, true)
    .fill(skinCol)
    .stroke({ width: isNear ? 1.1 : 0.95, color: INK, join: 'round' });

  // Thumb wrap contour
  const tx0 = hx - gca * 0.7 + gsa * (hry * 0.62);
  const ty0 = hy - gsa * 0.7 - gca * (hry * 0.62);
  const tx1 = hx + gca * 1.35 - gsa * 0.2;
  const ty1 = hy + gsa * 1.35 + gca * 0.2;
  g.moveTo(tx0, ty0)
    .quadraticCurveTo(
      hx + gca * 0.8 + gsa * (hry * 0.85),
      hy + gsa * 0.8 - gca * (hry * 0.85),
      tx1,
      ty1,
    )
    .stroke({ width: 0.8, color: INK, alpha: 0.72, cap: 'round' });

  if (warmth > 0.1) {
    g.circle(hx + gca * 0.4, hy + gsa * 0.4, 1.5).fill({ color: 0xf4c67c, alpha: warmth * 0.42 });
  }
}

export function renderBowOverlays(
  scene: BoatRenderScene,
  boat: BoatSimulation,
  nowSec: number,
  dt: number,
): void {
  const isLaunch = scene.getActiveCraft() === 'quiet_launch';
  const skin = scene.getActiveBoatSkin();
  const isPunt = !isLaunch && skin.hullStyle === 'brass_trim';
  const isWillowLeaf = !isLaunch && skin.hullStyle === 'willow_sprigs';
  const rollShift = boat.roll * 14;

  const bowX = isLaunch ? 48.5 : isWillowLeaf ? 45.0 : isPunt ? 44.5 : 44.0;
  const bowY =
    (isLaunch ? -13.8 : isWillowLeaf ? -14.5 : isPunt ? -14.2 : -13.4) + rollShift * 0.35;

  // 1. Gunwale frog stillness encounter (leaping arc in/out + breathing/blinking perch)
  if (scene.gunwaleFrogState === 'leaping_in') {
    scene.gunwaleFrogT = Math.min(1, scene.gunwaleFrogT + dt / 0.55);
    if (scene.gunwaleFrogT >= 1) {
      scene.gunwaleFrogState = 'perched';
      scene.gunwaleFrogT = 0;
    }
  } else if (scene.gunwaleFrogState === 'leaping_out') {
    scene.gunwaleFrogT = Math.min(1, scene.gunwaleFrogT + dt / 0.55);
    if (scene.gunwaleFrogT >= 1) {
      scene.gunwaleFrogState = 'hidden';
      scene.gunwaleFrogT = 0;
    }
  }

  const gFrog = scene.frogFallbackGfx;
  gFrog.clear();
  if (scene.gunwaleFrogState === 'hidden') {
    scene.frogGroup.visible = false;
  } else {
    scene.frogGroup.visible = true;
    const perchX = bowX - 2.5;
    const perchY = bowY - 2.0;
    const waterX = bowX + 18;
    const waterY = bowY + 17;

    let fx = perchX;
    let fy = perchY;
    let rot = 0;
    let stretchX = 1;
    let stretchY = 1;
    let frogAlpha = 1;
    let leapExtend = 0;

    if (scene.gunwaleFrogState === 'leaping_in') {
      const p = easeInOutCubic(scene.gunwaleFrogT);
      const air = Math.sin(p * Math.PI);
      fx = lerp(waterX, perchX, p);
      fy = lerp(waterY, perchY, p) - air * 24;
      rot = -0.35 * Math.cos(p * Math.PI);
      stretchX = 1 + air * 0.16;
      stretchY = 1 - air * 0.12;
      frogAlpha = clamp(p * 3, 0, 1);
      leapExtend = air;
    } else if (scene.gunwaleFrogState === 'leaping_out') {
      const p = easeInOutCubic(scene.gunwaleFrogT);
      const air = Math.sin(p * Math.PI);
      fx = lerp(perchX, waterX, p);
      fy = lerp(perchY, waterY, p) - air * 20;
      rot = 0.45 * Math.cos(p * Math.PI);
      stretchX = 1 + air * 0.16;
      stretchY = 1 - air * 0.12;
      frogAlpha = clamp((1 - p) * 2.5, 0, 1);
      leapExtend = air;
    } else {
      // Gentle breathing swell while perched
      const breath = Math.sin(nowSec * 3.1) * 0.04;
      stretchX = 1 + breath;
      stretchY = 1 - breath * 0.55;
    }

    scene.frogGroup.position.set(fx, fy);
    scene.frogGroup.rotation = rot;
    scene.frogGroup.scale.set(stretchX, stretchY);
    scene.frogGroup.alpha = frogAlpha;

    const isPerched = scene.gunwaleFrogState === 'perched';
    const blink = isPerched && nowSec % 4.6 > 4.44;
    const throatPulse = isPerched ? 0.5 + Math.sin(nowSec * 3.1) * 0.5 : 0;

    // Subtle contact shadow on the gunwale when perched
    if (leapExtend < 0.35) {
      gFrog
        .ellipse(-0.5, 2.2, 6.2, 1.8)
        .fill({ color: 0x070c11, alpha: 0.28 * (1 - leapExtend / 0.35) });
    }

    // Far hind leg (tucked when perched, trailing back during leap arc)
    const farHipX = -3.4 - leapExtend * 1.4;
    const farKneeX = -6.2 - leapExtend * 3.8;
    const farKneeY = 0.4 + leapExtend * 2.6;
    const farFootX = -4.2 - leapExtend * 6.8;
    const farFootY = 2.0 + leapExtend * 4.2;
    gFrog
      .moveTo(farHipX, -0.8)
      .lineTo(farKneeX, farKneeY)
      .lineTo(farFootX, farFootY)
      .stroke({ width: 2.8, color: INK, cap: 'round', join: 'round' });
    gFrog
      .moveTo(farHipX, -0.8)
      .lineTo(farKneeX, farKneeY)
      .lineTo(farFootX, farFootY)
      .stroke({ width: 1.5, color: 0x455f37, cap: 'round', join: 'round' });

    // Cream throat sac (pulses gently while perched)
    gFrog
      .ellipse(
        3.3 + throatPulse * 0.25,
        -0.9 + throatPulse * 0.45,
        2.2 + throatPulse * 0.7,
        1.4 + throatPulse * 0.65,
      )
      .fill(0xe9e4c9)
      .stroke({ width: 0.8, color: INK, alpha: 0.9 });

    // Layered sage-olive body with cream belly wash
    gFrog.ellipse(-0.4, -1.6, 5.8, 3.8).fill(0x64804a).stroke({ width: 1.05, color: INK });
    // Cream lower belly band
    gFrog.ellipse(0.4, 0.3, 4.1, 1.7).fill({ color: 0xe6e0c2, alpha: 0.92 });
    // Dorsal sage-olive highlight ridge
    gFrog.ellipse(-0.8, -2.9, 4.2, 1.5).fill({ color: 0x7e995f, alpha: 0.85 });
    // Hand-inked moss markings along back
    gFrog.circle(-2.6, -2.8, 0.95).fill({ color: 0x476136, alpha: 0.82 });
    gFrog.circle(-0.2, -3.3, 0.78).fill({ color: 0x476136, alpha: 0.78 });
    gFrog.circle(-1.8, -1.1, 0.65).fill({ color: 0x476136, alpha: 0.72 });

    // Near front leg resting on gunwale
    const frontFootX = 3.2 + leapExtend * 1.1;
    const frontFootY = 2.0 + leapExtend * 0.9;
    gFrog
      .moveTo(2.4, -0.2)
      .lineTo(frontFootX, frontFootY)
      .stroke({ width: 2.3, color: INK, cap: 'round' });
    gFrog
      .moveTo(2.4, -0.2)
      .lineTo(frontFootX, frontFootY)
      .stroke({ width: 1.2, color: 0x6f8b52, cap: 'round' });

    // Near folded/extending hind leg with thigh & webbed foot
    const hipX = -2.2 - leapExtend * 0.8;
    const kneeX = -5.6 - leapExtend * 4.2;
    const kneeY = -0.2 + leapExtend * 2.4;
    const footX = -3.4 - leapExtend * 7.6;
    const footY = 2.2 + leapExtend * 4.4;
    gFrog
      .ellipse(lerp(hipX, -3.6, 0.7) - leapExtend * 1.2, 0.4 + leapExtend * 0.8, 2.9, 1.65)
      .fill(0x55703f)
      .stroke({ width: 0.95, color: INK });
    gFrog
      .moveTo(kneeX, kneeY)
      .lineTo(footX, footY)
      .stroke({ width: 2.8, color: INK, cap: 'round' });
    gFrog
      .moveTo(kneeX, kneeY)
      .lineTo(footX, footY)
      .stroke({ width: 1.5, color: 0x64804a, cap: 'round' });
    // Delicate toe splay
    gFrog
      .moveTo(footX, footY)
      .lineTo(footX + 1.8 - leapExtend * 1.2, footY + 0.35 + leapExtend * 0.8)
      .moveTo(footX, footY)
      .lineTo(footX + 1.2 - leapExtend * 2.0, footY + 0.85 + leapExtend * 1.1)
      .stroke({ width: 0.85, color: INK, cap: 'round' });

    // Far eye bump peeking over snout
    gFrog.circle(4.2, -4.1, 1.55).fill(0x55703f).stroke({ width: 0.8, color: INK });

    // Near eye bump with golden eye glint & periodic blink
    gFrog.circle(2.6, -4.4, 2.05).fill(0x64804a).stroke({ width: 0.9, color: INK });
    if (blink) {
      gFrog
        .moveTo(1.5, -4.4)
        .quadraticCurveTo(2.6, -3.9, 3.7, -4.4)
        .stroke({ width: 0.95, color: INK, cap: 'round' });
    } else {
      gFrog.circle(2.9, -4.45, 1.05).fill(0xf2d16b);
      gFrog.ellipse(3.1, -4.45, 0.52, 0.34).fill(INK);
      gFrog.circle(2.55, -4.85, 0.34).fill(0xfffbe8);
    }

    // Crisp nostril & soft smile contour
    gFrog.circle(5.1, -2.5, 0.32).fill(INK);
    gFrog
      .moveTo(1.8, -1.6)
      .quadraticCurveTo(3.8, -1.0, 5.4, -1.8)
      .stroke({ width: 0.75, color: INK, alpha: 0.78, cap: 'round' });
  }

  // 2. Perched azure dragonfly on bow stem (Stamp 08 reward)
  const gFly = scene.bowDragonflyGfx;
  gFly.clear();
  if (scene.bowDragonflyActive) {
    const dx = bowX + 2.5;
    const dy = bowY - 7.5 + Math.sin(nowSec * 2.2) * 0.55;
    const wingBuzz = Math.sin(nowSec * 14) > 0.72 ? Math.sin(nowSec * 45) * 0.18 : 0;

    // Translucent iridescent wings
    const wingAlpha = 0.42 + Math.sin(nowSec * 6.4) * 0.08;
    gFly
      .ellipse(dx - 3.6, dy - 2.6 + wingBuzz * 4, 4.6, 1.35)
      .fill({ color: 0xbde8ff, alpha: wingAlpha })
      .stroke({ width: 0.6, color: 0x3b6c88, alpha: 0.55 });
    gFly
      .ellipse(dx - 1.2, dy - 3.4 - wingBuzz * 4, 3.8, 1.15)
      .fill({ color: 0xdff4ff, alpha: wingAlpha })
      .stroke({ width: 0.6, color: 0x3b6c88, alpha: 0.5 });

    // Slender shimmering azure abdomen & thorax
    gFly
      .moveTo(dx - 7.5, dy + 0.8)
      .lineTo(dx + 1.5, dy - 0.6)
      .stroke({ width: 1.8, color: 0x1e6087, cap: 'round' });
    gFly
      .moveTo(dx - 7.2, dy + 0.7)
      .lineTo(dx + 1.2, dy - 0.5)
      .stroke({ width: 1.1, color: 0x4fc3f7, cap: 'round' });
    gFly
      .circle(dx + 2.2, dy - 0.8, 1.35)
      .fill(0x2892c9)
      .stroke({ width: 0.6, color: INK });
    gFly.circle(dx + 2.7, dy - 1.1, 0.42).fill(0xd6f6ff);
  }
}
