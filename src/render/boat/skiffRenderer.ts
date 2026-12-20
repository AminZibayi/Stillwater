import type { Graphics } from 'pixi.js';
import type { BoatSkin, RowerCostume } from '../../content/cosmetics';
import { type PondPalette, rgbToHex } from '../../content/palettes';
import {
  type BoatSimulation,
  type PaddleRig3D,
  clamp,
  lerp,
  projBoat3D,
  solveTwoBoneIK,
} from '../../sim/physics/rowingSim';
import { type BoatRenderScene, INK } from './boatScene';
import { drawArmAndHand, drawCostumeHead, drawCostumeTorso } from './costumeRenderer';
import { getPickupKinematics } from './quietLaunchIk';
import { drawHeldLantern } from './quietLaunchRenderer';

export function renderSkiff(
  scene: BoatRenderScene,
  boat: BoatSimulation,
  costume: RowerCostume,
  palette: PondPalette,
  nowSec: number,
  lanternWarmth: number,
): void {
  const skin = scene.getActiveBoatSkin();
  const gUnder = scene.gUnder;
  const gTorso = scene.torsoGfx;
  const gHead = scene.headGfx;
  const gOver = scene.gOver;

  const rig = boat.rig;
  const choreo = boat.lanternChoreo;
  const holdingLantern = choreo.stage !== 'idle';
  const pickupKin = getPickupKinematics(scene.pickupPose);
  const roll = boat.roll + pickupKin.rollBias;
  const midRollY = roll * 40;

  const isBirch = skin.hullStyle === 'birchbark';
  const isBarge = skin.hullStyle === 'lotus_barge';
  const isOrigami = skin.hullStyle === 'origami';

  const sternX = isBirch ? -44 : -41;
  const sternY = isBirch ? -15.5 : -11.5;
  const bowX = isBirch ? 46 : 43;
  const bowY = isBirch ? -14.5 : isBarge ? -11.5 : -10.5;
  const farMidY = (isBarge ? -20.5 : -18.8) - midRollY;
  const nearMidY = (isBarge ? -1.0 : -2.4) + midRollY;
  const wakeHex = isOrigami ? 0xe6edf2 : rgbToHex(palette.wake);
  const lanHex = rgbToHex(palette.lanternGlow);
  const totalWarmth = clamp(
    Math.max(lanternWarmth, skin.ambientWarmth ?? 0) + choreo.warmth * 0.65,
    0,
    1,
  );

  // [Z=0] Soft hull water shadow & subtle waterline sheen
  gUnder.ellipse(1, 13, 39, 6.2).fill({ color: 0x070c11, alpha: 0.3 });
  if (totalWarmth > 0.08) {
    gUnder.ellipse(2, 15.8, 30, 4.2).fill({
      color: lanHex,
      alpha: clamp(totalWarmth * 0.22 + Math.sin(nowSec * 3) * 0.02, 0, 0.3),
    });
  }
  gUnder
    .moveTo(sternX + 5, 11.4 + midRollY * 0.14)
    .quadraticCurveTo(0, 16.8 + midRollY * 0.18, bowX - 5, 10.6 + midRollY * 0.14)
    .stroke({ width: 1.15, color: wakeHex, alpha: 0.44 });

  // Willow Drift-Skiff trailing stern sprigs
  if (skin.hullStyle === 'willow_sprigs') {
    const sway = Math.sin(nowSec * 2.6) * 2.2 * scene.scarfWave;
    for (const [sy, len] of [
      [-4, 15],
      [2, 12],
    ] as const) {
      gUnder
        .moveTo(sternX + 4, sternY + 6 + sy)
        .quadraticCurveTo(
          sternX - len * 0.5,
          sternY + 8 + sy + sway * 0.5,
          sternX - len,
          sternY + 11 + sy + sway,
        )
        .stroke({ width: 1.3, color: skin.palette.accent, cap: 'round' });
      gUnder.ellipse(sternX - len * 0.7, sternY + 9 + sy + sway * 0.6, 2.4, 1.2).fill({
        color: skin.palette.accent,
      });
    }
  }

  // Subtle underwater blade silhouette & far-side paddle
  if (!holdingLantern && rig.inWater) drawPaddleUnderwater(gUnder, rig, roll);
  if (!holdingLantern && rig.activeSide < 0) {
    drawPaddleAboveWater(gUnder, rig, roll, skin.palette.oar);
  }

  // [Z=1] Boat interior, ribs & bench
  if (isOrigami) {
    gUnder
      .poly(
        [
          sternX,
          sternY,
          -14,
          farMidY + 1,
          14,
          farMidY + 1,
          bowX,
          bowY,
          14,
          nearMidY + 4,
          -14,
          nearMidY + 4,
        ],
        true,
      )
      .fill(skin.palette.interior)
      .stroke({ width: 1.5, color: INK, join: 'round' });
  } else {
    gUnder
      .moveTo(sternX, sternY)
      .quadraticCurveTo(0, farMidY, bowX, bowY)
      .quadraticCurveTo(0, nearMidY + 5, sternX, sternY)
      .closePath()
      .fill(skin.palette.interior)
      .stroke({ width: 1.5, color: INK });
  }

  for (const rx of [-22, -10, 4, 18]) {
    const topY = lerp(farMidY + 2, sternY, (Math.abs(rx) / 41) ** 1.6);
    const botY = lerp(nearMidY + 2, sternY + 2, (Math.abs(rx) / 41) ** 1.6);
    gUnder
      .moveTo(rx, topY)
      .lineTo(rx, botY)
      .stroke({ width: 1.0, color: skin.palette.seam, alpha: 0.48 });
  }

  // Far gunwale rim
  gUnder
    .moveTo(sternX + 1.5, sternY - 0.2)
    .quadraticCurveTo(0, farMidY + 0.4, bowX - 1.5, bowY - 0.2)
    .stroke({ width: 2.3, color: skin.palette.rim, alpha: 0.78, cap: 'round' });

  if (choreo.warmth > 0.05) {
    gUnder.ellipse(4, -5, 22, 7).fill({ color: lanHex, alpha: choreo.warmth * 0.2 });
  }

  gUnder
    .roundRect(-12, -8.5 + midRollY * 0.14, 16, 9.2, 2)
    .fill(skin.palette.bench)
    .stroke({ width: 1.2, color: INK });

  // [Z=2] Seated legs & far arm
  const hip = { x: -4, y: 0, z: 4.5 };
  const pHip = projBoat3D(hip, roll);
  gUnder
    .ellipse(pHip.x + 7, pHip.y + 1.5, 10.5, 4.6)
    .fill(0x2f4863)
    .stroke({ width: 1.3, color: INK });

  const lean = boat.torsoLean + pickupKin.leanBias;
  const twist = boat.torsoTwist + pickupKin.twistBias;
  const chest = {
    x: hip.x + Math.sin(lean) * 21,
    y: hip.y + Math.sin(twist) * 3.2,
    z: hip.z + Math.cos(lean) * 21 - boat.shoulderDrop,
  };
  const shHalf = 7.0;
  const pNearSh = projBoat3D(
    { x: chest.x - Math.sin(twist) * shHalf, y: chest.y + Math.cos(twist) * shHalf, z: chest.z },
    roll,
  );
  const pFarSh = projBoat3D(
    { x: chest.x + Math.sin(twist) * shHalf, y: chest.y - Math.cos(twist) * shHalf, z: chest.z },
    roll,
  );

  const pLantern = projBoat3D(choreo.localPos, roll);
  const pH1 = holdingLantern ? { x: pLantern.x - 4, y: pLantern.y + 2 } : projBoat3D(rig.h1, roll);
  const pH2 = holdingLantern ? { x: pLantern.x + 4, y: pLantern.y + 1 } : projBoat3D(rig.h2, roll);
  const baseNearHand = holdingLantern || rig.activeSide >= 0 ? pH1 : pH2;
  const reachHand = projBoat3D(pickupKin.handTarget, roll);
  const nearHand = holdingLantern
    ? baseNearHand
    : {
        x: lerp(baseNearHand.x, reachHand.x, pickupKin.reachWeight),
        y: lerp(baseNearHand.y, reachHand.y, pickupKin.reachWeight),
      };
  const farHand = holdingLantern || rig.activeSide >= 0 ? pH2 : pH1;

  const farElbow = solveTwoBoneIK(pFarSh, farHand, 14.2, 13.8, 1);
  drawArmAndHand(gUnder, pFarSh, farElbow, farHand, false, costume);

  // Rower torso & costume details
  scene.torsoGroup.position.set(pHip.x, pHip.y + pickupKin.hipShiftY);
  scene.torsoGroup.rotation = lean * 0.86;
  const dropOffset = boat.shoulderDrop * 0.6;
  drawCostumeTorso(scene, gTorso, costume, twist, dropOffset, nowSec, choreo.warmth, lanHex);

  // Head & costume headwear
  scene.headGroup.position.set(1.4 + boat.headGaze * 3.4, -32.2 + dropOffset + boat.headBob * 0.4);
  scene.headGroup.rotation = -lean * 0.28 + boat.headGaze * 0.36 + pickupKin.headBias;
  drawCostumeHead(gHead, costume, nowSec);

  // [Z=3] Outer skiff hull + skin geometry details
  drawBoatOuterHull(gOver, skin, sternX, sternY, bowX, bowY, nearMidY, midRollY, nowSec, lanHex);

  // [Z=4] Near-side paddle (or resting oar during lantern ritual) + IK near arm
  if (holdingLantern) {
    gOver.moveTo(-18, -8).lineTo(26, -3).stroke({ width: 3.6, color: INK, cap: 'round' });
    gOver
      .moveTo(-18, -8)
      .lineTo(26, -3)
      .stroke({ width: 2.0, color: skin.palette.oar, cap: 'round' });
  } else if (rig.activeSide >= 0) {
    drawPaddleAboveWater(gOver, rig, roll, skin.palette.oar);
  }

  const nearElbow = solveTwoBoneIK(pNearSh, nearHand, 14.2, 13.8, 1);
  drawArmAndHand(gOver, pNearSh, nearElbow, nearHand, true, costume);

  // Choreographed held / kindling / lowering wish lantern
  if (holdingLantern) {
    drawHeldLantern(gOver, pLantern, choreo.warmth, lanHex, nowSec);
  }

  // [Z=5] Crisp waterline meniscus at oar entry
  if (!holdingLantern && rig.inWater && rig.waterHit) {
    const pw = projBoat3D(rig.waterHit, roll);
    gOver.ellipse(pw.x, pw.y, 6.4, 2.6).stroke({ width: 1.2, color: wakeHex, alpha: 0.78 });
  }
}

export function drawBoatOuterHull(
  gOver: Graphics,
  skin: BoatSkin,
  sternX: number,
  sternY: number,
  bowX: number,
  bowY: number,
  nearMidY: number,
  midRollY: number,
  nowSec: number,
  lanHex: number,
): void {
  if (skin.hullStyle === 'origami') {
    gOver
      .poly(
        [
          sternX,
          sternY,
          -14,
          nearMidY,
          14,
          nearMidY,
          bowX,
          bowY,
          34,
          9.5 + midRollY * 0.24,
          14,
          12.2 + midRollY * 0.18,
          -18,
          12.2 + midRollY * 0.18,
          -35,
          8.5 + midRollY * 0.24,
        ],
        true,
      )
      .fill(skin.palette.hull)
      .stroke({ width: 1.6, color: INK, join: 'round' });
    gOver
      .moveTo(sternX, sternY)
      .lineTo(-18, 12.2 + midRollY * 0.18)
      .lineTo(0, nearMidY)
      .lineTo(14, 12.2 + midRollY * 0.18)
      .lineTo(bowX, bowY)
      .stroke({ width: 1.05, color: skin.palette.seam, alpha: 0.72 });
  } else {
    gOver
      .moveTo(sternX, sternY)
      .quadraticCurveTo(0, nearMidY, bowX, bowY)
      .quadraticCurveTo(bowX - 6, 9.2 + midRollY * 0.24, 14, 12.2 + midRollY * 0.18)
      .lineTo(-18, 12.2 + midRollY * 0.18)
      .quadraticCurveTo(sternX + 4, 8.2 + midRollY * 0.24, sternX, sternY)
      .closePath()
      .fill(skin.palette.hull)
      .stroke({ width: 1.65, color: INK });

    // Plank seam line
    gOver
      .moveTo(sternX + 4.5, -2.5 + midRollY * 0.5)
      .quadraticCurveTo(0, 5.2 + midRollY * 0.55, bowX - 4.5, -2.0 + midRollY * 0.5)
      .stroke({ width: 1.2, color: skin.palette.seam, alpha: 0.68 });
  }

  // Gunwale rim
  gOver
    .moveTo(sternX + 1.4, sternY + 0.5)
    .quadraticCurveTo(0, nearMidY + 0.5, bowX - 1.4, bowY + 0.5)
    .stroke({ width: 2.4, color: skin.palette.rim, cap: 'round' });

  if (skin.hullStyle === 'brass_trim') {
    gOver
      .circle(bowX - 4, bowY + 1.5, 2.2)
      .fill(skin.palette.accent)
      .stroke({ width: 0.9, color: INK });
  } else if (skin.hullStyle === 'birchbark') {
    for (let lx = -32; lx <= 32; lx += 8) {
      const yOff = (1 - (lx / 44) ** 2) * 3.8;
      gOver
        .moveTo(lx, -5 + yOff)
        .lineTo(lx, -1 + yOff)
        .stroke({ width: 1.1, color: skin.palette.accent });
    }
  } else if (skin.hullStyle === 'lotus_barge') {
    const lx = bowX + 5;
    const ly = bowY - 4 + Math.sin(nowSec * 3.2) * 0.8;
    gOver
      .moveTo(bowX - 3, bowY - 1)
      .quadraticCurveTo(bowX + 5, bowY - 11, lx, ly - 5)
      .stroke({ width: 1.4, color: skin.palette.rim, cap: 'round' });
    gOver
      .roundRect(lx - 3.2, ly - 5, 6.4, 7.2, 1.6)
      .fill({ color: lanHex, alpha: 0.92 })
      .stroke({ width: 1.0, color: INK });
    gOver.circle(lx, ly - 1.5, 1.8).fill(0xfff8df);
  } else if (skin.hullStyle === 'midnight_lacquer') {
    gOver
      .moveTo(-24, 9.8 + midRollY * 0.2)
      .quadraticCurveTo(0, 12.2 + midRollY * 0.22, 26, 9.5 + midRollY * 0.2)
      .stroke({ width: 1.1, color: skin.palette.accent, alpha: 0.72, cap: 'round' });
  }
}

export function drawPaddleUnderwater(g: Graphics, rig: PaddleRig3D, roll: number): void {
  if (!rig.waterHit) return;
  const pw = projBoat3D(rig.waterHit, roll);
  const pb = projBoat3D(rig.blade, roll);
  const bladeH = lerp(4.8, 1.5, rig.feather);
  g.moveTo(pw.x, pw.y).lineTo(pb.x, pb.y).stroke({ width: 2.8, color: 0x5c849a, alpha: 0.36 });
  g.ellipse(pb.x, pb.y, 10.2, bladeH).fill({ color: 0x6f8d9c, alpha: 0.36 });
}

export function drawPaddleAboveWater(
  g: Graphics,
  rig: PaddleRig3D,
  roll: number,
  oarColor: number,
): void {
  const pTop = projBoat3D(rig.h2, roll);
  const pEnd =
    rig.inWater && rig.waterHit ? projBoat3D(rig.waterHit, roll) : projBoat3D(rig.blade, roll);
  g.moveTo(pTop.x, pTop.y).lineTo(pEnd.x, pEnd.y).stroke({ width: 4.1, color: INK, cap: 'round' });
  g.moveTo(pTop.x, pTop.y)
    .lineTo(pEnd.x, pEnd.y)
    .stroke({ width: 2.2, color: oarColor, cap: 'round' });

  if (!rig.inWater) {
    const bladeH = lerp(4.8, 1.5, rig.feather);
    const ang = Math.atan2(pEnd.y - pTop.y, pEnd.x - pTop.x);
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const pts: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const lx = Math.cos(a) * 10.5;
      const ly = Math.sin(a) * bladeH;
      pts.push(pEnd.x + lx * ca - ly * sa, pEnd.y + lx * sa + ly * ca);
    }
    g.poly(pts, true).fill(oarColor).stroke({ width: 1.3, color: INK });
  }
}
