import type { Graphics } from 'pixi.js';
import type { RowerCostume } from '@/content/cosmetics';
import { clamp, easeInOutCubic, lerp } from '@/core/math';
import { mixColor } from '@/render/world/proceduralArt';
import type { BoatSimulation, Vec2 } from '@/sim/physics/rowingSim';
import { type BoatRenderScene, CREAM, CREAM_FAR, INK } from './boatScene';

/**
 * Minimal hand-inked bow mooring cleat & iron/brass ring matching Stillwater's linework.
 * Tucked flush against the bow sheer at the `BoatRenderer.getBowAttachmentIsoPos` anchor.
 */
export function drawBowMooringCleat(
  g: Graphics,
  x: number,
  y: number,
  ringColor: number,
  cleatColor: number,
  showRestingLoop: boolean,
): void {
  // Compact recessed backing plate tucked neatly inboard of the stem line
  g.roundRect(x - 2.3, y - 1.15, 4.6, 2.0, 0.7)
    .fill(cleatColor)
    .stroke({ width: 0.85, color: INK, join: 'round' });
  // Hanging mooring eye-ring
  g.circle(x, y + 0.9, 1.35).stroke({ width: 1.75, color: INK });
  g.circle(x, y + 0.9, 1.35).stroke({ width: 0.9, color: ringColor });
  // Short braided hemp tie loop resting neatly beneath the bow when unmoored
  if (showRestingLoop) {
    // Call beginPath() before each arc() so PixiJS v8 does not chain from the prior path's last point
    g.beginPath()
      .arc(x - 1.0, y + 2.2, 1.85, 0.2, Math.PI * 1.12)
      .stroke({
        width: 1.85,
        color: INK,
        cap: 'round',
      });
    g.beginPath()
      .arc(x - 1.0, y + 2.2, 1.85, 0.2, Math.PI * 1.12)
      .stroke({
        width: 0.95,
        color: 0xc2ab82,
        cap: 'round',
      });
  }
}

export type WristStyle = 'oar' | 'tiller' | 'lantern' | 'pickup';

export interface TorsoSpineRig {
  torsoRot: number;
  waistX: number;
  waistY: number;
  chestX: number;
  chestY: number;
  spineArch: number;
  dropOffset: number;
  breath: number;
  torsoW: number;
  scapularReach: number;
  pNearSh: Vec2;
  pFarSh: Vec2;
  headLocal: Vec2;
}

/**
 * Shared 2-segment curved spine solver (Pelvis -> Waist -> Chest) used by both
 * the torso renderer and shoulder IK sockets so arms stay locked to the shoulders
 * across every lean, twist, reach, pickup, and lantern cradle pose.
 */
export function computeTorsoSpine(
  hipPos: Vec2,
  costume: RowerCostume,
  lean: number,
  twist: number,
  shoulderDrop: number,
  nowSec: number,
  headGaze = 0,
  headBob = 0,
): TorsoSpineRig {
  const breath = Math.sin(nowSec * 2.1) * 0.36;
  const torsoW =
    (costume.torsoStyle === 'wide_mantle' ? 10.4 : 9.4) - Math.abs(Math.sin(twist)) * 0.85 + breath;
  const dropOffset = shoulderDrop * 0.58;
  const torsoRot = lean * 0.48;
  const spineArch = clamp(lean * 5.2, -3.4, 4.2);
  const waistX = spineArch * 0.44;
  const waistY = -10.4 + dropOffset * 0.45;
  const chestX = spineArch * 0.92;
  const chestY = -20.2 + dropOffset;
  const scapularReach = clamp(lean * 2.8, -1.5, 2.2);

  // Anchor near shoulder so its outer deltoid contour forms the single clean back-shoulder
  // silhouette (covering shL with zero double outline), and far shoulder behind the chest.
  const nearLocalX = chestX - torsoW * 0.3 + scapularReach + Math.sin(twist) * 0.45;
  const nearLocalY = chestY + 2.0;
  const farLocalX = chestX + torsoW * 0.46 + scapularReach - Math.sin(twist) * 0.45;
  const farLocalY = chestY + 2.0;

  const cr = Math.cos(torsoRot);
  const sr = Math.sin(torsoRot);
  const toWorld = (lx: number, ly: number): Vec2 => ({
    x: hipPos.x + lx * cr - ly * sr,
    y: hipPos.y + lx * sr + ly * cr,
  });

  return {
    torsoRot,
    waistX,
    waistY,
    chestX,
    chestY,
    spineArch,
    dropOffset,
    breath,
    torsoW,
    scapularReach,
    pNearSh: toWorld(nearLocalX, nearLocalY),
    pFarSh: toWorld(farLocalX, farLocalY),
    headLocal: {
      x: 0.8 + chestX + headGaze * 1.4,
      y: -28.8 + dropOffset + clamp(headBob * 0.22, -1.2, 1.2),
    },
  };
}

/**
 * Rig 2 subtle head glance toward the perched gunwale frog or bow dragonfly
 * when the rower is calm or drifting gently.
 */
export function computeBowCompanionGlance(scene: BoatRenderScene, boat: BoatSimulation): number {
  const hasCompanion = scene.gunwaleFrogState === 'perched' || scene.bowDragonflyActive;
  if (!hasCompanion) return 0;
  const speed = Math.hypot(boat.vx, boat.vz);
  const calm = clamp(1 - speed / 65, 0, 1);
  return calm * (scene.gunwaleFrogState === 'perched' ? 0.14 : 0.08);
}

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
  headLocal?: Vec2,
): void {
  const breath = Math.sin(nowSec * 2.1) * 0.36;
  const torsoW =
    (costume.torsoStyle === 'wide_mantle' ? 10.4 : 9.4) - Math.abs(Math.sin(twist)) * 0.85 + breath;
  const spineArch = clamp(lean * 5.2, -3.4, 4.2);
  const waistX = spineArch * 0.44;
  const waistY = -10.4 + dropOffset * 0.45;
  const chestX = spineArch * 0.92;
  const chestY = -20.2 + dropOffset;

  const wave = scene.scarfWave;
  const [n0, n1, n2] = scene.clothNodes;
  const flutter = Math.sin(nowSec * 4.2) * (1.5 + wave * 1.1);
  const torsoCol = costume.palette.torso;
  const torsoSh = mixColor(torsoCol, [14, 22, 34], 0.38);
  const torsoHi = mixColor(torsoCol, [252, 246, 232], 0.28);
  const accent = costume.palette.accent;

  // --- Back Rig-2 3-Node Spring Cloth Elements (rendered behind torso silhouette) ---
  if (costume.torsoStyle === 'capelet_scarf') {
    // Keeper of Three Flames: 3-node spring-animated amber silk scarf
    const tailLen = 13.5 + 8.5 * wave + n0 * 2.0 + n2 * 2.2;
    const midX = chestX - torsoW * 0.52 - tailLen * 0.52;
    const midY = chestY + 2.2 + flutter * 0.65 + n1 * 0.9;
    const endX = chestX - torsoW * 0.52 - tailLen;
    const endY = chestY + 5.8 - flutter * 0.55 + n2 * 1.8;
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
    const tx = bx - 7.8 - wave * 3.2 - n2 * 2.4;
    const ty = by + 7.5 + flutter * 0.5 + (n2 - n0) * 1.4;
    gTorso
      .moveTo(bx, by)
      .quadraticCurveTo(bx - 4.8 - n1 * 0.8, by + 2.2 + flutter * 0.3, tx, ty)
      .stroke({ width: 2.7, color: INK, cap: 'round' });
    gTorso
      .moveTo(bx, by)
      .quadraticCurveTo(bx - 4.8 - n1 * 0.8, by + 2.2 + flutter * 0.3, tx, ty)
      .stroke({ width: 1.45, color: 0xe86452, cap: 'round' });
    gTorso
      .circle(bx - 4.2 - n0 * 0.5, by + 1.6, 2.0)
      .fill(0xe8bd5c)
      .stroke({ width: 0.85, color: INK });
  } else if (costume.torsoStyle === 'knit_cowl') {
    // Idris's Heron Mantle: crimson inner-lining wing-cape back edge
    const swayX = -wave * 2.2 - n1 * 1.6;
    const tipSway = -wave * 2.2 - n2 * 2.2;
    gTorso
      .moveTo(chestX - torsoW * 0.62, chestY - 0.5)
      .bezierCurveTo(
        waistX - torsoW * 1.45 + swayX,
        waistY - 4.5,
        waistX - torsoW * 1.55 + tipSway,
        waistY + 4.0,
        -torsoW * 1.15 + tipSway * 0.7,
        -1.2,
      )
      .lineTo(-torsoW * 0.65, -2.2)
      .closePath()
      .fill(accent)
      .stroke({ width: 1.15, color: INK, join: 'round' });
  } else if (costume.torsoStyle === 'open_vest') {
    // Altar Lotus Kosode: dual trailing blush-pink silk waist ribbons
    const rLen = 12.0 + wave * 6.5 + n2 * 3.4;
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
          sy + 1.4 + flutter * fMul + n1 * 0.8 * fMul,
          sx - rLen,
          sy + 2.2 - flutter * fMul * 0.8 + (n2 - n0) * 1.6 * fMul,
        )
        .stroke({ width: 3.3, color: INK, cap: 'round' });
      gTorso
        .moveTo(sx, sy)
        .quadraticCurveTo(
          sx - rLen * 0.55,
          sy + 1.4 + flutter * fMul + n1 * 0.8 * fMul,
          sx - rLen,
          sy + 2.2 - flutter * fMul * 0.8 + (n2 - n0) * 1.6 * fMul,
        )
        .stroke({ width: 1.85, color: accent, cap: 'round' });
    }
  } else if (costume.torsoStyle === 'wide_mantle') {
    // Crescent Torii Shroud: delicate tapered translucent hagoromo moon-veil ribbon
    const vLen = 15.5 + wave * 8.0 + n2 * 4.2;
    const ax = chestX - torsoW * 0.58;
    const ay = chestY + 1.6;
    const c1x = ax - vLen * 0.48;
    const c1y = ay - 4.2 + flutter * 0.6 + n1 * 0.8;
    const tipX = ax - vLen;
    const tipY = ay + 1.8 - flutter * 0.7 + n2 * 1.6;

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
  const hipL = -torsoW * 0.84;
  const hipR = torsoW * 0.8;
  const shL = chestX - torsoW * 0.62;
  const shR = chestX + torsoW * 0.66;
  const wL = waistX - torsoW * 0.8;
  const wR = waistX + torsoW * 0.76;

  gTorso
    .moveTo(hipL, 2.4)
    .bezierCurveTo(wL - 0.8, waistY + 3.2, wL - 0.5, waistY - 3.6, shL, chestY + 1.0)
    .bezierCurveTo(chestX - 3.2, chestY - 2.4, chestX + 2.4, chestY - 2.4, shR, chestY + 0.8)
    .bezierCurveTo(wR + 0.5, waistY - 3.4, wR + 0.8, waistY + 3.2, hipR, 2.4)
    .bezierCurveTo(2.4, 4.2, -2.4, 4.2, hipL, 2.4)
    .closePath()
    .fill(torsoCol)
    .stroke({ width: 1.48, color: INK, join: 'round' });

  // Soft directional watercolor shading (sunlit back-left wash + cool shadow front-right fold)
  gTorso
    .moveTo(hipL + 0.6, 2.0)
    .bezierCurveTo(wL - 0.2, waistY + 2.8, wL - 0.2, waistY - 3.2, shL + 0.5, chestY + 1.2)
    .lineTo(chestX - 0.8, chestY - 1.6)
    .bezierCurveTo(waistX - 1.2, waistY, -1.2, 2.0, -1.2, 2.6)
    .closePath()
    .fill({ color: torsoHi, alpha: 0.24 });

  gTorso
    .moveTo(chestX + 1.4, chestY - 1.6)
    .lineTo(shR - 0.4, chestY + 1.0)
    .bezierCurveTo(wR + 0.3, waistY - 3.2, wR + 0.4, waistY + 2.8, hipR - 0.5, 2.0)
    .lineTo(2.2, 2.6)
    .bezierCurveTo(waistX + 2.4, waistY, chestX + 1.8, chestY - 0.2, chestX + 1.4, chestY - 1.6)
    .closePath()
    .fill({ color: torsoSh, alpha: 0.36 });

  // --- 7 Story-Grounded Garment Details ---
  if (costume.torsoStyle === 'sweater') {
    // 1. Ferryman's Haori: proportional cream-linen collar lapel & visible woven hemp obi sash
    gTorso
      .moveTo(chestX - 1.4, chestY - 1.6)
      .lineTo(chestX + 2.8, chestY + 6.4)
      .lineTo(shR - 0.8, chestY + 0.4)
      .closePath()
      .fill(accent)
      .stroke({ width: 0.95, color: INK, join: 'round' });
    gTorso
      .moveTo(wL + 0.2, waistY + 2.2)
      .bezierCurveTo(waistX, waistY + 3.8, waistX + 3.2, waistY + 3.5, wR - 0.2, waistY + 2.2)
      .lineTo(wR - 0.1, waistY + 5.6)
      .bezierCurveTo(waistX + 3.2, waistY + 6.8, waistX, waistY + 7.0, wL + 0.1, waistY + 5.6)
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

  // Dynamic neck anchored directly between the torso collar and live animated head center
  // so it stays solidly connected to both body and head across all rowing/bob/gaze motion.
  const neckBaseX = chestX + 0.4;
  const neckBaseY = chestY - 0.4;
  const neckTopX = (headLocal?.x ?? chestX + 0.8) - 0.1;
  const neckTopY = (headLocal?.y ?? -28.8 + dropOffset) + 3.2;
  const halfBase = 2.35;
  const halfTop = 2.05;
  gTorso
    .moveTo(neckBaseX - halfBase, neckBaseY)
    .quadraticCurveTo(
      (neckBaseX + neckTopX) * 0.5 - halfTop,
      (neckBaseY + neckTopY) * 0.5,
      neckTopX - halfTop,
      neckTopY,
    )
    .lineTo(neckTopX + halfTop, neckTopY)
    .quadraticCurveTo(
      (neckBaseX + neckTopX) * 0.5 + halfTop,
      (neckBaseY + neckTopY) * 0.5,
      neckBaseX + halfBase,
      neckBaseY,
    )
    .quadraticCurveTo(neckBaseX, neckBaseY + 1.1, neckBaseX - halfBase, neckBaseY)
    .closePath()
    .fill(CREAM_FAR);
  gTorso
    .moveTo(neckBaseX - halfBase, neckBaseY - 0.2)
    .quadraticCurveTo(
      (neckBaseX + neckTopX) * 0.5 - halfTop,
      (neckBaseY + neckTopY) * 0.5,
      neckTopX - halfTop,
      neckTopY,
    )
    .moveTo(neckBaseX + halfBase, neckBaseY - 0.2)
    .quadraticCurveTo(
      (neckBaseX + neckTopX) * 0.5 + halfTop,
      (neckBaseY + neckTopY) * 0.5,
      neckTopX + halfTop,
      neckTopY,
    )
    .stroke({ width: 1.15, color: INK, cap: 'round' });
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
  // Serene faceless porcelain-cream head contour (neck is bridged dynamically from torso collar)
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
 * Pure Concept B Crisp Articulated Arm + Rig 2 Wrist Flexion:
 * Smooth rounded shoulder cap, planar 2-tone upper sleeve (tailored or gentle
 * haori drape), fitted folded cuff band aligned to the elbow joint, tapered
 * forearm tucked inside the sleeve (no gap), and pose-aware gripping hand.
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
  wristStyle: WristStyle = 'oar',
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

  const dx1 = el.x - sh.x;
  const dy1 = el.y - sh.y;
  const l1 = Math.hypot(dx1, dy1) || 1;
  const ux1 = dx1 / l1;
  const uy1 = dy1 / l1;
  const nx1 = -uy1;
  const ny1 = ux1;

  const dx2 = hand.x - el.x;
  const dy2 = hand.y - el.y;
  const l2 = Math.hypot(dx2, dy2) || 1;
  const ux2 = dx2 / l2;
  const uy2 = dy2 / l2;
  const nx2 = -uy2;
  const ny2 = ux2;

  const wSh = isNear ? 3.25 : 2.55;
  const wEl = isNear ? (isWide ? 3.2 : 2.55) : isWide ? 2.55 : 2.1;
  const wF0 = isNear ? 2.0 : 1.65;
  const wF1 = isNear ? 1.38 : 1.15;

  // 1. Tapered forearm drawn first so it tucks seamlessly beneath the sleeve cuff
  const elInX = el.x - ux2 * 1.1;
  const elInY = el.y - uy2 * 1.1;
  g.moveTo(elInX + nx2 * wF0, elInY + ny2 * wF0)
    .lineTo(hand.x + nx2 * wF1, hand.y + ny2 * wF1)
    .lineTo(hand.x - nx2 * wF1, hand.y - ny2 * wF1)
    .lineTo(elInX - nx2 * wF0, elInY - ny2 * wF0)
    .closePath()
    .fill(skinCol)
    .stroke({ width: isNear ? 1.15 : 0.95, color: INK, join: 'round' });

  // 2. Structured Concept B upper sleeve (smooth deltoid shoulder dome -> snug elbow cuff)
  // +n is the outer/deltoid side; -n is the inner/armpit side.
  const capTipX = sh.x - ux1 * (wSh * 0.85);
  const capTipY = sh.y - uy1 * (wSh * 0.85);
  const elBackX = el.x - ux1 * 0.35;
  const elBackY = el.y - uy1 * 0.35;
  const shOutX = sh.x + nx1 * wSh;
  const shOutY = sh.y + ny1 * wSh;
  const shInX = sh.x - nx1 * (wSh * 0.88);
  const shInY = sh.y - ny1 * (wSh * 0.88);
  const pitX = sh.x + ux1 * 2.8 - nx1 * (wSh * 0.86);
  const pitY = sh.y + uy1 * 2.8 - ny1 * (wSh * 0.86);
  const elOutX = elBackX + nx1 * (wEl * 0.92);
  const elOutY = elBackY + ny1 * (wEl * 0.92);
  const elInS = elBackX - nx1 * (wEl * 0.94);
  const elInSY = elBackY - ny1 * (wEl * 0.94);

  // Fill complete rounded sleeve silhouette seamlessly into the tunic shoulder
  g.moveTo(capTipX, capTipY)
    .quadraticCurveTo(capTipX + nx1 * wSh, capTipY + ny1 * wSh, shOutX, shOutY)
    .lineTo(elOutX, elOutY)
    .quadraticCurveTo(el.x + ux1 * 0.85, el.y + uy1 * 0.85, elInS, elInSY);
  if (isWide) {
    const mx = (pitX + elInS) * 0.5 - nx1 * (wEl * 0.55);
    const my = (pitY + elInSY) * 0.5 - ny1 * (wEl * 0.55);
    g.quadraticCurveTo(mx, my, pitX, pitY);
  } else {
    g.lineTo(pitX, pitY);
  }
  g.quadraticCurveTo(shInX, shInY, capTipX, capTipY).closePath().fill(sleeveCol);

  // Sunlit outer deltoid wash & soft armpit/underside shadow
  g.moveTo(capTipX, capTipY)
    .quadraticCurveTo(capTipX + nx1 * (wSh * 0.85), capTipY + ny1 * (wSh * 0.85), shOutX, shOutY)
    .lineTo(elOutX, elOutY)
    .lineTo(elBackX, elBackY)
    .lineTo(sh.x, sh.y)
    .closePath()
    .fill({ color: sleeveHi, alpha: isNear ? 0.28 : 0.14 });

  g.moveTo(sh.x + ux1 * 1.4, sh.y + uy1 * 1.4)
    .lineTo(elBackX, elBackY)
    .lineTo(elInS, elInSY)
    .lineTo(pitX, pitY)
    .closePath()
    .fill({ color: sleeveSh, alpha: isNear ? 0.32 : 0.22 });

  // Ink outer deltoid contour continuously from shoulder crown down to elbow,
  // and stop the inner sleeve stroke cleanly at the armpit crease (never stabbing into the collar)
  const inkW = isNear ? 1.25 : 1.0;
  g.moveTo(capTipX + nx1 * (wSh * 0.28), capTipY + ny1 * (wSh * 0.28))
    .quadraticCurveTo(capTipX + nx1 * wSh, capTipY + ny1 * wSh, shOutX, shOutY)
    .lineTo(elOutX, elOutY)
    .quadraticCurveTo(el.x + ux1 * 0.85, el.y + uy1 * 0.85, elInS, elInSY);
  if (isWide) {
    const mx = (pitX + elInS) * 0.5 - nx1 * (wEl * 0.55);
    const my = (pitY + elInSY) * 0.5 - ny1 * (wEl * 0.55);
    g.quadraticCurveTo(mx, my, pitX, pitY);
  } else {
    g.lineTo(pitX, pitY);
  }
  g.stroke({ width: inkW, color: INK, cap: 'round', join: 'round' });

  // 3. Fitted folded cuff band inset cleanly on the sleeve end (never juts out past elbow)
  const cuffStart = 2.55;
  const cuffEnd = 0.45;
  const cW0 = wEl * 0.9;
  const cW1 = wEl * 0.86;
  const c0x = el.x - ux1 * cuffStart;
  const c0y = el.y - uy1 * cuffStart;
  const c1x = el.x - ux1 * cuffEnd;
  const c1y = el.y - uy1 * cuffEnd;

  g.moveTo(c0x + nx1 * cW0, c0y + ny1 * cW0)
    .lineTo(c1x + nx1 * cW1, c1y + ny1 * cW1)
    .lineTo(c1x - nx1 * cW1, c1y - ny1 * cW1)
    .lineTo(c0x - nx1 * cW0, c0y - ny1 * cW0)
    .closePath()
    .fill(cuffCol)
    .stroke({ width: isNear ? 0.95 : 0.8, color: INK, join: 'round' });

  // Subtle inner elbow crease tick when the arm is bent
  if (isNear && ux1 * ux2 + uy1 * uy2 < 0.88) {
    g.moveTo(el.x - ux1 * 2.1 + nx1 * 0.7, el.y - uy1 * 2.1 + ny1 * 0.7)
      .lineTo(el.x - ux1 * 0.9 - nx1 * 0.3, el.y - uy1 * 0.9 - ny1 * 0.3)
      .stroke({ width: 0.75, color: INK, alpha: 0.52, cap: 'round' });
  }

  // 4. Sculpted pose-aware gripping hand (oar / tiller / cupped lantern / pickup)
  const ga = gripAngle ?? Math.atan2(dy2, dx2);
  const gca = Math.cos(ga);
  const gsa = Math.sin(ga);
  const hrx =
    wristStyle === 'pickup'
      ? isNear
        ? 2.85
        : 2.3
      : wristStyle === 'tiller'
        ? isNear
          ? 2.65
          : 2.15
        : isNear
          ? 2.45
          : 2.0;
  const hry = wristStyle === 'lantern' ? (isNear ? 2.1 : 1.75) : isNear ? 1.85 : 1.55;
  const hx = hand.x + gca * 0.3;
  const hy = hand.y + gsa * 0.3;

  const hPts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * Math.PI * 2;
    const lx = Math.cos(t) * hrx;
    const cup = wristStyle === 'lantern' ? Math.sin(t) * Math.sin(t) * -0.45 : 0;
    const ly = Math.sin(t) * hry + cup;
    hPts.push(hx + lx * gca - ly * gsa, hy + lx * gsa + ly * gca);
  }
  g.poly(hPts, true)
    .fill(skinCol)
    .stroke({ width: isNear ? 1.05 : 0.9, color: INK, join: 'round' });

  // Thumb wrap contour (omitted for open lantern cradle)
  if (wristStyle !== 'lantern') {
    const tx0 = hx - gca * 0.65 + gsa * (hry * 0.6);
    const ty0 = hy - gsa * 0.65 - gca * (hry * 0.6);
    const tx1 = hx + gca * 1.25 - gsa * 0.15;
    const ty1 = hy + gsa * 1.25 + gca * 0.15;
    g.moveTo(tx0, ty0)
      .quadraticCurveTo(
        hx + gca * 0.75 + gsa * (hry * 0.8),
        hy + gsa * 0.75 - gca * (hry * 0.8),
        tx1,
        ty1,
      )
      .stroke({ width: 0.75, color: INK, alpha: 0.68, cap: 'round' });
  }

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
