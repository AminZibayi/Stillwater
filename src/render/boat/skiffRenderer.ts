import type { Graphics } from 'pixi.js';
import type { BoatSkin, RowerCostume } from '@/content/cosmetics';
import { type PondPalette, rgbToHex } from '@/content/palettes';
import { clamp, easeInOutCubic, lerp } from '@/core/math';
import {
  type BoatSimulation,
  type PaddleRig3D,
  projBoat3D,
  solveTwoBoneIK,
  type Vec2,
  type Vec3,
} from '@/sim/physics/rowingSim';
import { type BoatRenderScene, INK } from './boatScene';
import {
  computeBowCompanionGlance,
  computeTorsoSpine,
  drawArmAndHand,
  drawBowMooringCleat,
  drawCostumeHead,
  drawCostumeTorso,
  drawSeatedLegs,
  type WristStyle,
} from './costumeRenderer';
import { getPickupKinematics } from './quietLaunchIk';
import { drawHeldLantern } from './quietLaunchRenderer';

export const SKIFF_UPPER_ARM = 11.6;
export const SKIFF_FOREARM = 11.2;

export interface SkiffKaiPaddlePose {
  blade3D: Vec3;
  lowerGrip3D: Vec3;
  upperGrip3D: Vec3;
  pommel3D: Vec3;
  waterHit3D: Vec3 | null;
  pBlade: Vec2;
  pLower: Vec2;
  pUpper: Vec2;
  pPommel: Vec2;
  pWaterHit: Vec2 | null;
  nearHand: Vec2;
  farHand: Vec2;
  oarShaftAng: number;
}

/**
 * Computes a physically natural forward-facing Kai paddle pose whose straight
 * shaft connects the simulation blade to both hands cleanly in front of the
 * rower's chest/lap (never behind her back), synced to stroke phase & roll.
 */
export function computeSkiffKaiPaddlePose(
  rig: PaddleRig3D,
  strokeT: number,
  strokeWeight: number,
  roll: number,
): SkiffKaiPaddlePose {
  const w = clamp(strokeWeight, 0, 1);
  const t = strokeT;
  const s = rig.activeSide;

  let fwd = 0.52;
  let lift = 0.2;
  if (w >= 0.05) {
    if (t < 0.13) {
      const p = easeInOutCubic(t / 0.13);
      fwd = 0.92;
      lift = lerp(0.45, 0.0, p);
    } else if (t < 0.52) {
      const p = easeInOutCubic((t - 0.13) / 0.39);
      fwd = lerp(0.92, 0.14, p);
      lift = 0.0;
    } else if (t < 0.64) {
      const p = easeInOutCubic((t - 0.52) / 0.12);
      fwd = lerp(0.14, 0.3, p);
      lift = lerp(0.0, 0.6, p);
    } else if (t < 0.88) {
      const p = easeInOutCubic((t - 0.64) / 0.24);
      fwd = lerp(0.3, 0.92, p);
      lift = 0.6;
    } else {
      const p = easeInOutCubic((t - 0.88) / 0.12);
      fwd = 0.85;
      lift = 0.72 + Math.sin(p * Math.PI) * 0.22;
    }
  }

  // Blend smoothly from a poised resting Kai blade angle onto the sim blade;
  // during above-water release/recovery, keep the blade skimming low beside the hull
  // so the shaft never slashes horizontally behind the rower's neck/shoulders.
  const simBladeX = rig.inWater ? rig.blade.x : clamp(rig.blade.x, -15.5, 25.0);
  const simBladeZ = rig.inWater ? rig.blade.z : Math.min(rig.blade.z, 4.2);
  const blade3D: Vec3 = {
    x: lerp(19.0, simBladeX, w),
    y: lerp(s * 17.0, rig.blade.y, w),
    z: lerp(2.0, simBladeZ, w),
  };

  const lowerTarget: Vec3 = {
    x: lerp(10.0, lerp(5.4, 12.6, fwd), w),
    y: s * lerp(8.2, 10.6, w),
    z: lerp(13.0, lerp(12.2, 14.2, lift), w),
  };

  const vx = lowerTarget.x - blade3D.x;
  const vy = lowerTarget.y - blade3D.y;
  const vz = lowerTarget.z - blade3D.z;
  const vLen = Math.hypot(vx, vy, vz) || 1;
  const upperGrip3D: Vec3 = {
    x: clamp(lowerTarget.x + (vx / vLen) * 8.4, 5.2, 12.8),
    y: lowerTarget.y + (vy / vLen) * 8.4,
    z: clamp(lowerTarget.z + Math.max(0.54, vz / vLen) * 8.4, 15.8, 19.2),
  };

  // Collinear straight shaft from blade3D -> lowerGrip3D -> upperGrip3D -> pommel3D
  const px = upperGrip3D.x - blade3D.x;
  const py = upperGrip3D.y - blade3D.y;
  const pz = upperGrip3D.z - blade3D.z;
  const poleLen = Math.hypot(px, py, pz) || 1;
  const ux = px / poleLen;
  const uy = py / poleLen;
  const uz = pz / poleLen;

  const gripSpan = Math.min(9.0, poleLen * 0.42);
  const lowerGrip3D: Vec3 = {
    x: upperGrip3D.x - ux * gripSpan,
    y: upperGrip3D.y - uy * gripSpan,
    z: upperGrip3D.z - uz * gripSpan,
  };
  const pommel3D: Vec3 = {
    x: upperGrip3D.x + ux * 3.4,
    y: upperGrip3D.y + uy * 3.4,
    z: upperGrip3D.z + uz * 3.4,
  };

  let waterHit3D: Vec3 | null = null;
  if (rig.inWater && blade3D.z < 0 && lowerGrip3D.z > 0) {
    const frac = -blade3D.z / (lowerGrip3D.z - blade3D.z);
    waterHit3D = {
      x: lerp(blade3D.x, lowerGrip3D.x, frac),
      y: lerp(blade3D.y, lowerGrip3D.y, frac),
      z: 0,
    };
  }

  const pBlade = projBoat3D(blade3D, roll);
  const pLower = projBoat3D(lowerGrip3D, roll);
  const pUpper = projBoat3D(upperGrip3D, roll);
  const pPommel = projBoat3D(pommel3D, roll);
  const pWaterHit = waterHit3D ? projBoat3D(waterHit3D, roll) : null;

  // Paddle-side arm takes the lower shaft grip; opposite-side arm drives the upper grip
  const nearHand = s >= 0 ? pLower : pUpper;
  const farHand = s >= 0 ? pUpper : pLower;
  const oarShaftAng =
    Math.atan2(pUpper.y - pLower.y, pUpper.x - pLower.x) + (rig.feather - 0.5) * 0.16;

  return {
    blade3D,
    lowerGrip3D,
    upperGrip3D,
    pommel3D,
    waterHit3D,
    pBlade,
    pLower,
    pUpper,
    pPommel,
    pWaterHit,
    nearHand,
    farHand,
    oarShaftAng,
  };
}

/** Keeps skiff rowing elbows hanging naturally downward below the shoulder-to-hand line. */
export function solveSkiffElbow(sh: Vec2, hand: Vec2, upperLen: number, forearmLen: number): Vec2 {
  const a = solveTwoBoneIK(sh, hand, upperLen, forearmLen, 1);
  const b = solveTwoBoneIK(sh, hand, upperLen, forearmLen, -1);
  return a.y >= b.y ? a : b;
}

interface SkiffStyleColors {
  hi: number;
  mid: number;
  lo: number;
  slat: number;
  benchHi: number;
  bowCap: number;
  rivet: number;
  oarBladeHi: number;
  oarBladeLo: number;
  oarWrap: number;
  oarTip: number;
  oarStyle: 'kai' | 'bamboo' | 'origami';
}

function getSkiffStyleColors(skin: BoatSkin): SkiffStyleColors {
  switch (skin.hullStyle) {
    case 'brass_trim':
      return {
        hi: 0xc88d48,
        mid: 0x3b3d40,
        lo: 0x1e2226,
        slat: 0x9c8858,
        benchHi: 0x9e7752,
        bowCap: 0x241d1a,
        rivet: 0xe2b659,
        oarBladeHi: 0xc59a5c,
        oarBladeLo: 0x4b433b,
        oarWrap: 0x9e3b2e,
        oarTip: 0x3b3530,
        oarStyle: 'bamboo',
      };
    case 'birchbark':
      return {
        hi: 0xe2dac8,
        mid: 0xc4b9a6,
        lo: 0x877b6a,
        slat: 0x8d8172,
        benchHi: 0xb3a38f,
        bowCap: 0x4a4035,
        rivet: 0xf2d072,
        oarBladeHi: 0xebe3d3,
        oarBladeLo: 0xbdb09c,
        oarWrap: 0x4a4035,
        oarTip: 0xe8c058,
        oarStyle: 'kai',
      };
    case 'lotus_barge':
      return {
        hi: 0x568c80,
        mid: 0x3b6960,
        lo: 0x22403a,
        slat: 0x365c54,
        benchHi: 0xd88fa0,
        bowCap: 0xedd082,
        rivet: 0xffe49e,
        oarBladeHi: 0xf2c2cb,
        oarBladeLo: 0xd88fa0,
        oarWrap: 0x2b4b44,
        oarTip: 0xedd082,
        oarStyle: 'kai',
      };
    case 'origami':
      return {
        hi: 0xf5f0e4,
        mid: 0xe8e1d2,
        lo: 0xbab4a8,
        slat: 0xc4bcb0,
        benchHi: 0xe2dbd0,
        bowCap: 0xb83c32,
        rivet: 0xb83c32,
        oarBladeHi: 0xf5f0e4,
        oarBladeLo: 0xd4ccbc,
        oarWrap: 0xb83c32,
        oarTip: 0xb83c32,
        oarStyle: 'origami',
      };
    case 'willow_sprigs':
      return {
        hi: 0xa8d49c,
        mid: 0x6ea374,
        lo: 0x3b634a,
        slat: 0x739c78,
        benchHi: 0xb0946e,
        bowCap: 0x99bf82,
        rivet: 0xdbf7f5,
        oarBladeHi: 0xb8e0a8,
        oarBladeLo: 0x5c8c62,
        oarWrap: 0xe8d9b4,
        oarTip: 0xdbf7f5,
        oarStyle: 'kai',
      };
    case 'midnight_lacquer':
      return {
        hi: 0x2c3b57,
        mid: 0x1b263b,
        lo: 0x101724,
        slat: 0x263247,
        benchHi: 0x445573,
        bowCap: 0x0f1521,
        rivet: 0xf2d072,
        oarBladeHi: 0x3b4d6e,
        oarBladeLo: 0x1b263b,
        oarWrap: 0xc7d7eb,
        oarTip: 0xf2d072,
        oarStyle: 'kai',
      };
    default:
      return {
        hi: 0xd8a873,
        mid: 0xb98554,
        lo: 0x764c2e,
        slat: 0x7c573c,
        benchHi: 0xc79563,
        bowCap: 0x2c3b40,
        rivet: 0xd8b46a,
        oarBladeHi: 0xe4ba80,
        oarBladeLo: 0xc78f54,
        oarWrap: 0x354856,
        oarTip: 0xb84635,
        oarStyle: 'kai',
      };
  }
}

export function renderSkiff(
  scene: BoatRenderScene,
  boat: BoatSimulation,
  costume: RowerCostume,
  palette: PondPalette,
  nowSec: number,
  lanternWarmth: number,
): void {
  const skin = scene.getActiveBoatSkin();
  const sc = getSkiffStyleColors(skin);
  const gUnder = scene.gUnder;
  const gTorso = scene.torsoGfx;
  const gHead = scene.headGfx;
  const gOver = scene.gOver;

  const rig = boat.rig;
  const choreo = boat.lanternChoreo;
  const holdingLantern = choreo.stage !== 'idle';
  const pickupKin = getPickupKinematics(scene.pickupPose, holdingLantern);
  const roll = boat.roll + pickupKin.rollBias;
  const midRollY = roll * 40;

  const isOrigami = skin.hullStyle === 'origami';
  const isPunt = skin.hullStyle === 'brass_trim';
  const isWillowLeaf = skin.hullStyle === 'willow_sprigs';

  const sternX = isWillowLeaf ? -43.0 : isOrigami ? -42.0 : -41.5;
  const sternY = isWillowLeaf ? -13.8 : isPunt ? -11.5 : -13.0;
  const bowX = isWillowLeaf ? 45.0 : isPunt ? 44.5 : 44.0;
  const bowY = isWillowLeaf ? -14.5 : isPunt ? -14.2 : -13.4;
  const farMidY = (isPunt ? -17.8 : -18.6) - midRollY;
  const nearMidY = (isPunt ? -2.0 : -2.5) + midRollY;

  const wakeHex = rgbToHex(palette.wake);
  const lanHex = rgbToHex(palette.lanternGlow);
  const totalWarmth = clamp(
    Math.max(lanternWarmth, skin.ambientWarmth ?? 0) + choreo.warmth * 0.65,
    0,
    1,
  );

  const paddlePose = computeSkiffKaiPaddlePose(rig, boat.strokeT, boat.strokeWeight, roll);

  // [Z=0] Soft hull water shadow, lantern reflection pool & waterline sheen
  gUnder.ellipse(1, 13.4, 41, 6.4).fill({ color: 0x070c11, alpha: 0.32 });
  if (totalWarmth > 0.08) {
    gUnder.ellipse(4, 15.8, 31, 4.6).fill({
      color: lanHex,
      alpha: clamp(totalWarmth * 0.24 + Math.sin(nowSec * 3) * 0.02, 0, 0.32),
    });
  }
  gUnder
    .moveTo(sternX + 5, 11.4 + midRollY * 0.14)
    .quadraticCurveTo(0, 17.0 + midRollY * 0.18, bowX - 5, 10.6 + midRollY * 0.14)
    .stroke({ width: 1.2, color: wakeHex, alpha: 0.46, cap: 'round' });

  // Underwater blade silhouette & far-side lower paddle (occluded behind boat hull)
  const restBlend = holdingLantern ? 0 : scene.mooredBlend;
  const paddleRest = restBlend > 0.35;
  if (!holdingLantern && !paddleRest && rig.inWater) drawPaddleUnderwater(gUnder, rig, paddlePose);
  if (!holdingLantern && !paddleRest && rig.activeSide < 0) {
    drawPaddleAboveWater(gUnder, rig, paddlePose, skin, sc, 'lower');
  }

  // [Z=1] Boat interior, floorboards/mat, ribs & beveled bench
  if (isOrigami) {
    // Folded paper crane tailfin at stern
    gUnder
      .poly([sternX + 4, sternY + 2, sternX - 6.5, sternY - 9.2, sternX + 1.5, sternY - 2.8], true)
      .fill(0xf4efe3)
      .stroke({ width: 1.3, color: INK, join: 'round' });
    gUnder
      .poly(
        [
          sternX,
          sternY,
          -14,
          farMidY + 0.8,
          14,
          farMidY + 0.8,
          bowX,
          bowY,
          14,
          nearMidY + 4.5,
          -14,
          nearMidY + 4.5,
        ],
        true,
      )
      .fill(skin.palette.interior)
      .stroke({ width: 1.5, color: INK, join: 'round' });
    // Faint sumi-ink letter strokes inside paper fold
    for (const lx of [-18, -11, 14, 21]) {
      gUnder
        .moveTo(lx, farMidY + 4)
        .lineTo(lx - 1.5, nearMidY - 2)
        .stroke({ width: 0.85, color: 0x6f685c, alpha: 0.35 });
    }
  } else {
    if (isWillowLeaf) {
      // Curled willow stem tail at stern
      gUnder
        .moveTo(sternX + 1.2, sternY + 1.0)
        .quadraticCurveTo(sternX - 6.8, sternY - 4.2, sternX - 4.4, sternY - 8.8)
        .stroke({ width: 3.1, color: INK, cap: 'round' });
      gUnder
        .moveTo(sternX + 1.2, sternY + 1.0)
        .quadraticCurveTo(sternX - 6.8, sternY - 4.2, sternX - 4.4, sternY - 8.8)
        .stroke({ width: 1.6, color: 0x99bf82, cap: 'round' });
    }

    gUnder
      .moveTo(sternX, sternY)
      .quadraticCurveTo(0, farMidY, bowX, bowY)
      .quadraticCurveTo(0, nearMidY + 5.2, sternX, sternY)
      .closePath()
      .fill(skin.palette.interior)
      .stroke({ width: 1.55, color: INK });

    if (isPunt) {
      // Woven rush mat floor inside Yakisugi Punt
      gUnder
        .roundRect(-21, -12.2 + midRollY * 0.12, 40, 9.6, 3.0)
        .fill({ color: sc.slat, alpha: 0.86 })
        .stroke({ width: 0.9, color: 0x594a2d, alpha: 0.72 });
      for (let mx = -16; mx <= 16; mx += 6) {
        gUnder
          .moveTo(mx, -11.8 + midRollY * 0.12)
          .lineTo(mx, -3.0 + midRollY * 0.12)
          .stroke({ width: 0.75, color: 0x594a2d, alpha: 0.45 });
      }
    } else if (!isWillowLeaf) {
      // Slatted cypress floorboards & cross-ribs
      for (const fy of [-10.4, -7.8, -5.2]) {
        gUnder
          .moveTo(-25, fy + midRollY * 0.14)
          .lineTo(26, fy + midRollY * 0.14)
          .stroke({ width: 1.2, color: sc.slat, alpha: 0.58 });
      }
      for (const rx of [-24, -12, 8, 22]) {
        const topY = lerp(farMidY + 2, sternY, (Math.abs(rx) / 42) ** 1.55);
        const botY = lerp(nearMidY + 2.5, sternY + 2, (Math.abs(rx) / 42) ** 1.55);
        gUnder
          .moveTo(rx, topY)
          .lineTo(rx, botY)
          .stroke({ width: 1.15, color: skin.palette.seam, alpha: 0.52 });
      }
    }
  }

  // Far gunwale rail
  if (!isOrigami) {
    gUnder
      .moveTo(sternX + 1.4, sternY - 0.2)
      .quadraticCurveTo(0, farMidY + 0.5, bowX - 1.8, bowY - 0.2)
      .stroke({ width: 2.35, color: skin.palette.rim, alpha: 0.85, cap: 'round' });
  }

  if (choreo.warmth > 0.05) {
    gUnder.ellipse(4, -5, 22, 7).fill({ color: lanHex, alpha: choreo.warmth * 0.2 });
  }

  // Beveled cedar rowing thwart (with silk cushion on Lotus Barge)
  const benchY = -8.6 + midRollY * 0.14;
  gUnder
    .roundRect(-12.5, benchY, 16.5, 9.2, 1.9)
    .fill(skin.palette.bench)
    .stroke({ width: 1.2, color: INK });
  if (skin.hullStyle === 'lotus_barge') {
    gUnder
      .roundRect(-10.5, benchY + 1.2, 12.5, 6.2, 1.7)
      .fill(sc.benchHi)
      .stroke({ width: 0.9, color: INK });
  } else {
    gUnder.roundRect(-11.4, benchY + 0.7, 14.3, 2.8, 0.9).fill({ color: sc.benchHi, alpha: 0.7 });
  }

  // [Z=2] Rig 2 articulated seated legs & shared 2-segment curved spine shoulders
  const hip = { x: -4, y: 0, z: 4.5 };
  const pHip = projBoat3D(hip, roll);
  const hipWorld = { x: pHip.x, y: pHip.y + pickupKin.hipShiftY };
  const isPickingUp = !holdingLantern && pickupKin.reachWeight > 0.15;
  const activeRest = !holdingLantern && !isPickingUp ? restBlend : 0;
  const calmBreath = Math.sin(nowSec * 1.65);
  const lean = lerp(
    boat.torsoLean + pickupKin.leanBias,
    -0.07 + Math.sin(nowSec * 1.2) * 0.02,
    activeRest,
  );
  const twist = lerp(boat.torsoTwist + pickupKin.twistBias, 0.08, activeRest);
  const shoulderDrop = lerp(boat.shoulderDrop, 1.35, activeRest);
  const headGaze = lerp(boat.headGaze, 0.08 + Math.sin(nowSec * 0.85) * 0.035, activeRest);
  drawSeatedLegs(gUnder, hipWorld, lean, costume);

  const spine = computeTorsoSpine(
    hipWorld,
    costume,
    lean,
    twist,
    shoulderDrop,
    nowSec,
    headGaze,
    boat.headBob,
  );
  const { pNearSh, pFarSh } = spine;

  const pLantern = projBoat3D(choreo.localPos, roll);
  const restNearHand = { x: hipWorld.x + 8.8, y: hipWorld.y - 3.6 + calmBreath * 0.35 };
  const restFarHand = { x: hipWorld.x + 12.6, y: hipWorld.y - 4.4 + calmBreath * 0.3 };
  const baseNearHand = holdingLantern
    ? { x: pLantern.x - 4, y: pLantern.y + 2 }
    : paddlePose.nearHand;
  const reachHand = projBoat3D(pickupKin.handTarget, roll);
  const nearHand = holdingLantern
    ? baseNearHand
    : {
        x: lerp(
          lerp(baseNearHand.x, reachHand.x, pickupKin.reachWeight),
          restNearHand.x,
          activeRest,
        ),
        y: lerp(
          lerp(baseNearHand.y, reachHand.y, pickupKin.reachWeight),
          restNearHand.y,
          activeRest,
        ),
      };
  const farHand = holdingLantern
    ? { x: pLantern.x + 4, y: pLantern.y + 1 }
    : {
        x: lerp(paddlePose.farHand.x, restFarHand.x, activeRest),
        y: lerp(paddlePose.farHand.y, restFarHand.y, activeRest),
      };

  // Pose-aware wrist flexion (feathered oar grip vs cupped lantern cradle vs bottle reach vs moored rest)
  const nearWristStyle: WristStyle =
    holdingLantern || activeRest > 0.45 ? 'lantern' : isPickingUp ? 'pickup' : 'oar';
  const farWristStyle: WristStyle = holdingLantern || activeRest > 0.45 ? 'lantern' : 'oar';
  const nearGripAngle = holdingLantern
    ? -0.18
    : activeRest > 0.45
      ? 0.08
      : isPickingUp
        ? undefined
        : paddlePose.oarShaftAng;
  const farGripAngle = holdingLantern ? -0.12 : activeRest > 0.45 ? 0.04 : paddlePose.oarShaftAng;

  const armStretch = 1 + 0.2 * pickupKin.reachWeight;
  const farElbow = solveSkiffElbow(pFarSh, farHand, SKIFF_UPPER_ARM, SKIFF_FOREARM);
  drawArmAndHand(
    gUnder,
    pFarSh,
    farElbow,
    farHand,
    false,
    costume,
    farGripAngle,
    choreo.warmth,
    farWristStyle,
  );

  // Rower 2-segment curved spine torso & story-grounded costume details
  scene.torsoGroup.position.set(hipWorld.x, hipWorld.y);
  scene.torsoGroup.rotation = spine.torsoRot;
  drawCostumeTorso(
    scene,
    gTorso,
    costume,
    twist,
    spine.dropOffset,
    nowSec,
    choreo.warmth,
    lanHex,
    lean,
    spine.headLocal,
  );

  // Head & costume headwear (tracking curved spine top + subtle companion glance)
  const companionGlance = holdingLantern ? 0 : computeBowCompanionGlance(scene, boat);
  scene.headGroup.position.set(spine.headLocal.x, spine.headLocal.y);
  scene.headGroup.rotation = -lean * 0.24 + headGaze * 0.36 + pickupKin.headBias + companionGlance;
  drawCostumeHead(gHead, costume, nowSec, scene.clothLag);

  // [Z=3] Outer skiff hull (3-value water-ink craft + skin details + bow mooring cleat)
  drawBoatOuterHull(
    gOver,
    skin,
    sc,
    sternX,
    sternY,
    bowX,
    bowY,
    nearMidY,
    midRollY,
    nowSec,
    scene.mooredBlend < 0.15,
  );

  // [Z=4] Paddle handle/shaft (stowed across gunwale when holding lantern or moored) + IK near arm
  if (holdingLantern || paddleRest) {
    const stowAlpha = holdingLantern ? 1 : clamp((restBlend - 0.35) / 0.3, 0, 1);
    const stowX0 = -20;
    const stowY0 = -8.2;
    const stowX1 = 26;
    const stowY1 = -3.4;
    if (stowAlpha > 0.05) {
      // Compact hand-inked Kai paddle blade resting cleanly at the aft end of the stowed shaft
      gOver
        .moveTo(stowX0 + 3.5, stowY0 - 0.8)
        .quadraticCurveTo(stowX0 - 4.0, stowY0 - 4.2, stowX0 - 11.0, stowY0 - 1.2)
        .quadraticCurveTo(stowX0 - 4.4, stowY0 + 3.2, stowX0 + 3.5, stowY0 + 1.2)
        .closePath()
        .fill({ color: sc.oarBladeHi, alpha: stowAlpha })
        .stroke({ width: 1.25, color: INK, alpha: stowAlpha, join: 'round' });
      gOver
        .moveTo(stowX0 + 1.0, stowY0 - 0.1)
        .lineTo(stowX1, stowY1)
        .stroke({ width: 3.6, color: INK, alpha: stowAlpha, cap: 'round' });
      gOver
        .moveTo(stowX0 + 1.0, stowY0 - 0.1)
        .lineTo(stowX1, stowY1)
        .stroke({ width: 2.0, color: skin.palette.oar, alpha: stowAlpha, cap: 'round' });
      // Subtle grip wrap band near the forward end
      gOver
        .moveTo(stowX1 - 6.8, stowY1 - 0.7)
        .lineTo(stowX1 - 2.4, stowY1 - 0.2)
        .stroke({ width: 2.2, color: sc.oarWrap, alpha: stowAlpha, cap: 'round' });
    }
  } else if (rig.activeSide >= 0) {
    drawPaddleAboveWater(gOver, rig, paddlePose, skin, sc, 'full');
  } else {
    drawPaddleAboveWater(gOver, rig, paddlePose, skin, sc, 'upper');
  }

  const nearElbow = solveSkiffElbow(
    pNearSh,
    nearHand,
    SKIFF_UPPER_ARM * armStretch,
    SKIFF_FOREARM * armStretch,
  );
  drawArmAndHand(
    gOver,
    pNearSh,
    nearElbow,
    nearHand,
    true,
    costume,
    nearGripAngle,
    choreo.warmth,
    nearWristStyle,
  );

  // Choreographed held / kindling / lowering wish lantern
  if (holdingLantern) {
    drawHeldLantern(gOver, pLantern, choreo.warmth, lanHex, nowSec);
  }

  // [Z=5] Crisp waterline meniscus at oar entry
  if (!holdingLantern && !paddleRest && rig.inWater && paddlePose.pWaterHit) {
    const pw = paddlePose.pWaterHit;
    gOver.ellipse(pw.x, pw.y, 6.6, 2.7).stroke({ width: 1.25, color: wakeHex, alpha: 0.78 });
  }
}

function drawBoatOuterHull(
  gOver: Graphics,
  skin: BoatSkin,
  sc: SkiffStyleColors,
  sternX: number,
  sternY: number,
  bowX: number,
  bowY: number,
  nearMidY: number,
  midRollY: number,
  nowSec: number,
  showRestingLoop: boolean,
): void {
  const keelY = 12.5 + midRollY * 0.18;

  if (skin.hullStyle === 'origami') {
    // 3-value faceted hand-folded washi planes
    gOver
      .poly([sternX, sternY, -14, nearMidY, -18, keelY, sternX + 6, 6.4 + midRollY * 0.22], true)
      .fill(0xd8d3c8);
    gOver.poly([-14, nearMidY, 14, nearMidY, 16, keelY, -18, keelY], true).fill(sc.hi);
    gOver
      .poly([14, nearMidY, bowX, bowY, bowX - 7, 6.4 + midRollY * 0.22, 16, keelY], true)
      .fill(sc.mid);
    // Lower waterline crease shadow
    gOver
      .poly(
        [
          sternX + 6,
          6.4 + midRollY * 0.22,
          -16,
          7.2 + midRollY * 0.2,
          14,
          7.2 + midRollY * 0.2,
          bowX - 7,
          6.4 + midRollY * 0.22,
          16,
          keelY,
          -18,
          keelY,
        ],
        true,
      )
      .fill({ color: sc.lo, alpha: 0.72 });
    // Fold creases
    gOver
      .moveTo(-14, nearMidY)
      .lineTo(-18, keelY)
      .moveTo(14, nearMidY)
      .lineTo(16, keelY)
      .moveTo(-14, nearMidY)
      .lineTo(16, keelY)
      .stroke({ width: 1.0, color: skin.palette.seam, alpha: 0.6 });
    // Crimson hanko wax-seal stamp on bow facet
    gOver
      .roundRect(25.0, -5.0 + midRollY * 0.25, 4.6, 4.6, 0.7)
      .fill({ color: sc.bowCap, alpha: 0.9 });
    // Outer silhouette stroke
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
          bowX - 7,
          6.4 + midRollY * 0.22,
          16,
          keelY,
          -18,
          keelY,
          sternX + 6,
          6.4 + midRollY * 0.22,
        ],
        true,
      )
      .stroke({ width: 1.95, color: INK, join: 'round' });
    drawBowMooringCleat(gOver, bowX - 5.5, bowY + 5.2, sc.rivet, sc.bowCap, showRestingLoop);
    return;
  }

  if (skin.hullStyle === 'brass_trim') {
    // Concept 3: Yakisugi Lantern Punt (charred yakisugi + honey-amber upper sheer + upturned prow finial)
    const prowTipX = bowX + 1.6;
    const prowTipY = bowY - 2.6;
    // Lower charred yakisugi hull base
    gOver
      .moveTo(sternX, sternY)
      .quadraticCurveTo(-2, nearMidY + 0.8, bowX - 4.0, bowY + 3.0)
      .quadraticCurveTo(bowX + 1.4, bowY + 1.0, prowTipX, prowTipY)
      .quadraticCurveTo(bowX + 2.8, bowY + 3.6, bowX - 4.0, 6.2 + midRollY * 0.22)
      .quadraticCurveTo(26, 11.8 + midRollY * 0.2, 12, keelY)
      .lineTo(-20, keelY - 0.2)
      .quadraticCurveTo(-37, 9.6 + midRollY * 0.22, sternX, sternY)
      .closePath()
      .fill(sc.mid);
    // Warm honey-amber upper sheer strake
    gOver
      .moveTo(sternX + 0.6, sternY + 0.2)
      .quadraticCurveTo(-2, nearMidY + 0.8, bowX - 4.0, bowY + 3.0)
      .quadraticCurveTo(bowX + 0.5, bowY + 1.5, bowX - 1.0, -4.2 + midRollY * 0.35)
      .quadraticCurveTo(0, 4.6 + midRollY * 0.45, sternX + 2.4, -5.0 + midRollY * 0.35)
      .closePath()
      .fill(sc.hi);
    // Waterline shadow chine
    gOver
      .moveTo(-34, 6.6 + midRollY * 0.2)
      .quadraticCurveTo(0, 10.6 + midRollY * 0.22, 33, 6.4 + midRollY * 0.2)
      .quadraticCurveTo(24, 11.8 + midRollY * 0.18, 12, keelY)
      .lineTo(-20, keelY - 0.2)
      .closePath()
      .fill({ color: sc.lo, alpha: 0.88 });
    // Crisp seam between amber strake and charred cedar
    gOver
      .moveTo(sternX + 2.4, -5.0 + midRollY * 0.35)
      .quadraticCurveTo(0, 4.6 + midRollY * 0.45, bowX - 2.0, -4.2 + midRollY * 0.35)
      .stroke({ width: 1.25, color: INK, alpha: 0.85 });
    // Outer ink outline
    gOver
      .moveTo(sternX, sternY)
      .quadraticCurveTo(-2, nearMidY + 0.8, bowX - 4.0, bowY + 3.0)
      .quadraticCurveTo(bowX + 1.4, bowY + 1.0, prowTipX, prowTipY)
      .quadraticCurveTo(bowX + 2.8, bowY + 3.6, bowX - 4.0, 6.2 + midRollY * 0.22)
      .quadraticCurveTo(26, 11.8 + midRollY * 0.2, 12, keelY)
      .lineTo(-20, keelY - 0.2)
      .quadraticCurveTo(-37, 9.6 + midRollY * 0.22, sternX, sternY)
      .closePath()
      .stroke({ width: 2.0, color: INK, join: 'round' });
    // Dark-lacquered rub-rail + brass lantern ring & vermilion cord tassel
    gOver
      .moveTo(sternX + 1.0, sternY + 0.3)
      .quadraticCurveTo(-2, nearMidY + 1.0, bowX - 4.2, bowY + 3.2)
      .stroke({ width: 2.5, color: sc.bowCap, cap: 'round' });
    const sway = Math.sin(nowSec * 3.1) * 1.1;
    gOver.circle(bowX - 0.6, bowY + 2.4, 1.6).stroke({ width: 1.1, color: sc.rivet });
    gOver
      .moveTo(bowX - 0.6, bowY + 4.0)
      .quadraticCurveTo(bowX + 0.4 + sway * 0.5, bowY + 7.2, bowX - 1.2 + sway, bowY + 9.2)
      .stroke({ width: 1.4, color: 0xb84635, cap: 'round' });
    drawBowMooringCleat(gOver, bowX - 5.5, bowY + 5.2, sc.rivet, sc.bowCap, showRestingLoop);
    return;
  }

  if (skin.hullStyle === 'willow_sprigs') {
    // Option 6B: Weeping-Willow Leaf Skiff (curled jade leaf dugout + midrib & veins + dewdrop pearl)
    gOver
      .moveTo(sternX, sternY)
      .quadraticCurveTo(0, nearMidY, bowX, bowY)
      .quadraticCurveTo(36, 11.5 + midRollY * 0.22, 12, keelY + 0.4)
      .quadraticCurveTo(-12, keelY + 0.8, -24, 11.2 + midRollY * 0.2)
      .quadraticCurveTo(-38, 6.5 + midRollY * 0.22, sternX, sternY)
      .closePath()
      .fill(sc.mid);
    // Sunlit pale-celadon upper curl
    gOver
      .moveTo(sternX + 1, sternY + 0.2)
      .quadraticCurveTo(0, nearMidY, bowX - 1, bowY + 0.2)
      .quadraticCurveTo(bowX - 3, -5.2 + midRollY * 0.35, bowX - 6, -5.8 + midRollY * 0.35)
      .quadraticCurveTo(0, 4.6 + midRollY * 0.45, sternX + 5, -6.2 + midRollY * 0.35)
      .closePath()
      .fill(sc.hi);
    // Deep forest-jade shadow keel
    gOver
      .moveTo(-32, 6.2 + midRollY * 0.2)
      .quadraticCurveTo(0, 10.2 + midRollY * 0.22, 30, 5.8 + midRollY * 0.2)
      .quadraticCurveTo(22, 11.8 + midRollY * 0.18, 12, keelY + 0.4)
      .quadraticCurveTo(-12, keelY + 0.8, -24, 11.2 + midRollY * 0.2)
      .closePath()
      .fill({ color: sc.lo, alpha: 0.9 });
    // Botanical midrib & side veins
    gOver
      .moveTo(sternX + 5, -5.0 + midRollY * 0.35)
      .quadraticCurveTo(0, 5.4 + midRollY * 0.45, bowX - 5, -6.2 + midRollY * 0.35)
      .stroke({ width: 1.3, color: 0xd8f0c8, alpha: 0.72, cap: 'round' });
    for (const vx of [-24, -12, 0, 12, 24]) {
      gOver
        .moveTo(vx, 3.6 + midRollY * 0.38)
        .quadraticCurveTo(vx + 4, -1.0 + midRollY * 0.38, vx + 7, -4.8 + midRollY * 0.38)
        .stroke({ width: 0.85, color: 0xd8f0c8, alpha: 0.42, cap: 'round' });
    }
    // Crisp outer leaf outline
    gOver
      .moveTo(sternX, sternY)
      .quadraticCurveTo(0, nearMidY, bowX, bowY)
      .quadraticCurveTo(36, 11.5 + midRollY * 0.22, 12, keelY + 0.4)
      .quadraticCurveTo(-12, keelY + 0.8, -24, 11.2 + midRollY * 0.2)
      .quadraticCurveTo(-38, 6.5 + midRollY * 0.22, sternX, sternY)
      .closePath()
      .stroke({ width: 2.0, color: INK, join: 'round' });
    // Glowing morning dewdrop pearl clinging to upturned leaf tip
    gOver
      .circle(bowX - 1.8, bowY + 3.2, 2.3)
      .fill(sc.rivet)
      .stroke({ width: 0.95, color: INK });
    drawBowMooringCleat(gOver, bowX - 5.5, bowY + 5.2, sc.rivet, sc.bowCap, showRestingLoop);
    return;
  }

  // Shared Concept 1 Wasen River Skiff 3-value lapstrake hull
  // (used by Hinoki Wasen, Kintsugi Driftwood, Petal-Prow Lotus Barge, and Starlight Urushi)
  gOver
    .moveTo(sternX, sternY)
    .quadraticCurveTo(0, nearMidY, bowX, bowY)
    .lineTo(bowX - 1.2, bowY + 3.2)
    .quadraticCurveTo(34, 11.4 + midRollY * 0.22, 18, keelY)
    .lineTo(-20, keelY)
    .quadraticCurveTo(-36, 10.6 + midRollY * 0.22, sternX + 0.8, sternY + 3.5)
    .closePath()
    .fill(sc.mid);

  // Upper sunlit sheer strake
  gOver
    .moveTo(sternX + 0.6, sternY + 0.2)
    .quadraticCurveTo(0, nearMidY, bowX - 0.8, bowY + 0.2)
    .lineTo(bowX - 2.6, -5.0 + midRollY * 0.36)
    .quadraticCurveTo(0, 3.8 + midRollY * 0.48, sternX + 2.4, -5.8 + midRollY * 0.36)
    .closePath()
    .fill(sc.hi);

  // Lower waterline shadow chine
  gOver
    .moveTo(-34.5, 4.8 + midRollY * 0.22)
    .quadraticCurveTo(0, 9.6 + midRollY * 0.26, 33.5, 4.4 + midRollY * 0.22)
    .quadraticCurveTo(28, 11.2 + midRollY * 0.2, 18, keelY)
    .lineTo(-20, keelY)
    .quadraticCurveTo(-31, 10.8 + midRollY * 0.2, -34.5, 4.8 + midRollY * 0.22)
    .closePath()
    .fill({ color: sc.lo, alpha: 0.9 });

  // Two crisp lapstrake plank seams
  gOver
    .moveTo(sternX + 2.4, -5.8 + midRollY * 0.36)
    .quadraticCurveTo(0, 3.8 + midRollY * 0.48, bowX - 2.8, -5.0 + midRollY * 0.36)
    .stroke({
      width: skin.hullStyle === 'lotus_barge' ? 1.3 : 1.1,
      color: skin.hullStyle === 'lotus_barge' ? 0xe8c470 : skin.palette.seam,
      alpha: skin.hullStyle === 'lotus_barge' ? 0.78 : 0.62,
    });
  gOver
    .moveTo(sternX + 5.0, -0.4 + midRollY * 0.32)
    .quadraticCurveTo(0, 8.2 + midRollY * 0.34, bowX - 5.2, -0.2 + midRollY * 0.32)
    .stroke({ width: 1.05, color: skin.palette.seam, alpha: 0.56 });

  // Skin-specific surface craft
  if (skin.hullStyle === 'birchbark') {
    // Kintsugi Driftwood: gleaming gold lacquer repair veins
    const cracks: ReadonlyArray<readonly [number, number][]> = [
      [
        [-26, -6.5],
        [-21, 0.2],
        [-24, 6.2],
        [-19, 11.8],
      ],
      [
        [10, -2.8],
        [15, 2.2],
        [12, 7.8],
        [18, 11.8],
      ],
      [
        [28, -8.5],
        [25, -2.0],
        [31, 3.0],
      ],
    ];
    for (const pts of cracks) {
      gOver.moveTo(pts[0][0], pts[0][1] + midRollY * 0.25);
      for (let i = 1; i < pts.length; i++) {
        gOver.lineTo(pts[i][0], pts[i][1] + midRollY * 0.25);
      }
      gOver.stroke({ width: 1.65, color: 0xf0c75e, cap: 'round', join: 'round' });
    }
  } else if (skin.hullStyle === 'midnight_lacquer') {
    // Starlight Urushi: moonlight sheen ribbon + maki-e gold star-dust + golden crescent inlay
    gOver
      .moveTo(-26, -3.2 + midRollY * 0.3)
      .quadraticCurveTo(0, 5.2 + midRollY * 0.36, 25, -3.2 + midRollY * 0.3)
      .stroke({ width: 1.8, color: 0xc7dff5, alpha: 0.34, cap: 'round' });
    for (const [sx, sy, sr] of [
      [-24, 2.0, 0.75],
      [-14, 6.0, 0.9],
      [-3, 4.0, 0.65],
      [9, 6.8, 0.8],
      [19, 3.0, 0.75],
      [27, -2.0, 0.65],
    ] as const) {
      gOver.circle(sx, sy + midRollY * 0.24, sr).fill({ color: 0xf2d072, alpha: 0.88 });
    }
    gOver.circle(32.0, -4.0 + midRollY * 0.26, 3.1).fill(0xf4d47c);
    gOver.circle(33.3, -4.6 + midRollY * 0.26, 2.6).fill(sc.hi);
  }

  // Miyoshi iron/metal bow stempost cap (omitted on Lotus Barge which gets sculpted lotus petals)
  if (skin.hullStyle !== 'lotus_barge') {
    gOver
      .poly(
        [
          bowX - 5.2,
          bowY + 0.5,
          bowX + 0.4,
          bowY - 0.4,
          bowX - 1.0,
          bowY + 6.8,
          bowX - 4.4,
          bowY + 5.8,
        ],
        true,
      )
      .fill(sc.bowCap);
    gOver.circle(bowX - 2.6, bowY + 2.2, 0.75).fill(sc.rivet);
    gOver.circle(bowX - 2.6, bowY + 4.4, 0.75).fill(sc.rivet);
  }

  // Crisp outer ink hull outline
  gOver
    .moveTo(sternX, sternY)
    .quadraticCurveTo(0, nearMidY, bowX, bowY)
    .lineTo(bowX - 1.2, bowY + 3.2)
    .quadraticCurveTo(34, 11.4 + midRollY * 0.22, 18, keelY)
    .lineTo(-20, keelY)
    .quadraticCurveTo(-36, 10.6 + midRollY * 0.22, sternX + 0.8, sternY + 3.5)
    .closePath()
    .stroke({ width: 2.0, color: INK, join: 'round' });

  // Two-tone near gunwale timber rail
  gOver
    .moveTo(sternX + 1.0, sternY + 0.2)
    .quadraticCurveTo(0, nearMidY + 0.6, bowX - 2.6, bowY + 0.2)
    .stroke({ width: 3.4, color: INK, cap: 'round' });
  gOver
    .moveTo(sternX + 1.0, sternY + 0.2)
    .quadraticCurveTo(0, nearMidY + 0.6, bowX - 2.6, bowY + 0.2)
    .stroke({ width: 1.95, color: skin.palette.rim, cap: 'round' });

  // Minimal bow mooring cleat & braided ring at the exact MooringRopeView anchor
  drawBowMooringCleat(
    gOver,
    bowX - 5.5,
    bowY + 5.2,
    skin.hullStyle === 'classic' ? 0xd6bd8d : sc.rivet,
    skin.hullStyle === 'lotus_barge' ? 0x8a6d48 : sc.bowCap,
    showRestingLoop,
  );

  // Sculpted layered lotus-petal prow cradling warm amber ember on Lotus Barge
  if (skin.hullStyle === 'lotus_barge') {
    const pulse = 0.88 + Math.sin(nowSec * 3.0) * 0.12;
    const petals: readonly [number, number, number, number, number, number][] = [
      [0xd98fa0, bowX - 1.6, bowY - 2.0, 6.8, 3.2, -0.52],
      [0xf0bac4, bowX + 0.2, bowY - 0.3, 6.4, 2.9, -0.22],
      [0xf7dce0, bowX - 2.4, bowY + 1.2, 5.4, 2.6, 0.15],
    ];
    for (const [col, dx, dy, rx, ry, rot] of petals) {
      const ca = Math.cos(rot);
      const sa = Math.sin(rot);
      const pt = (lx: number, ly: number): [number, number] => [
        dx + lx * ca - ly * sa,
        dy + lx * sa + ly * ca,
      ];
      const [x0, y0] = pt(-rx, 0);
      const [xc1, yc1] = pt(0, -ry * 1.4);
      const [x1, y1] = pt(rx, 0);
      const [xc2, yc2] = pt(0, ry * 1.4);
      gOver
        .moveTo(x0, y0)
        .quadraticCurveTo(xc1, yc1, x1, y1)
        .quadraticCurveTo(xc2, yc2, x0, y0)
        .closePath()
        .fill(col)
        .stroke({ width: 1.1, color: INK });
    }
    gOver.circle(bowX - 1.8, bowY - 0.5, 2.2 * pulse).fill(0xffe49e);
  }
}

function drawPaddleUnderwater(g: Graphics, rig: PaddleRig3D, pose: SkiffKaiPaddlePose): void {
  if (!pose.pWaterHit) return;
  const pw = pose.pWaterHit;
  const pb = pose.pBlade;
  const bladeH = lerp(4.8, 1.5, rig.feather);
  g.moveTo(pw.x, pw.y).lineTo(pb.x, pb.y).stroke({ width: 2.8, color: 0x5c849a, alpha: 0.36 });
  g.ellipse(pb.x, pb.y, 10.2, bladeH).fill({ color: 0x6f8d9c, alpha: 0.36 });
}

function drawPaddleAboveWater(
  g: Graphics,
  rig: PaddleRig3D,
  pose: SkiffKaiPaddlePose,
  skin: BoatSkin,
  sc: SkiffStyleColors,
  segment: 'full' | 'lower' | 'upper',
): void {
  const pTop = pose.pPommel;
  const pEnd = rig.inWater && pose.pWaterHit ? pose.pWaterHit : pose.pBlade;
  const dx = pEnd.x - pTop.x;
  const dy = pEnd.y - pTop.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  // For far-side strokes, split at the lower-hand crossing so the blade & lower shaft
  // stay behind the far gunwale while the upper handle sits cleanly in front of her chest
  const pSplit = pose.pLower;
  const segStart = segment === 'lower' ? pSplit : pTop;
  const segEnd = segment === 'upper' ? pSplit : pEnd;

  // Tapered shaft ink outline + sunlit wood body
  g.moveTo(segStart.x, segStart.y)
    .lineTo(segEnd.x, segEnd.y)
    .stroke({ width: 4.1, color: INK, cap: 'round' });
  g.moveTo(segStart.x, segStart.y)
    .lineTo(segEnd.x, segEnd.y)
    .stroke({ width: 2.2, color: skin.palette.oar, cap: 'round' });

  // Sculpted grip pommel or bamboo internode rings
  if (segment !== 'lower') {
    if (sc.oarStyle === 'bamboo') {
      for (const nt of [0.18, 0.38]) {
        const rx = pTop.x + dx * nt;
        const ry = pTop.y + dy * nt;
        g.moveTo(rx - nx * 1.6, ry - ny * 1.6)
          .lineTo(rx + nx * 1.6, ry + ny * 1.6)
          .stroke({ width: 1.35, color: 0x5c4c24 });
      }
    } else {
      g.circle(pTop.x, pTop.y, 2.0).fill(sc.oarWrap).stroke({ width: 1.0, color: INK });
    }
  }

  // Hand-wrap / crimson cord collar around lower grip
  if (segment !== 'upper') {
    const wx0 = pSplit.x - ux * 3.0;
    const wy0 = pSplit.y - uy * 3.0;
    const wx1 = pSplit.x + ux * 3.0;
    const wy1 = pSplit.y + uy * 3.0;
    g.moveTo(wx0, wy0).lineTo(wx1, wy1).stroke({ width: 4.5, color: INK, cap: 'butt' });
    g.moveTo(wx0, wy0).lineTo(wx1, wy1).stroke({ width: 2.7, color: sc.oarWrap, cap: 'butt' });
  }

  if (segment !== 'upper' && !rig.inWater) {
    // Sculpted Kai leaf-blade (or faceted origami diamond blade) respecting feather angle
    const bladeH = lerp(4.6, 1.5, rig.feather);
    const bladeLen = 14.5;
    const bx0 = pEnd.x - ux * 4.5;
    const by0 = pEnd.y - uy * 4.5;
    const tipX = bx0 + ux * bladeLen;
    const tipY = by0 + uy * bladeLen;
    const midX = bx0 + ux * (bladeLen * 0.52);
    const midY = by0 + uy * (bladeLen * 0.52);

    if (sc.oarStyle === 'origami') {
      const pts = [
        bx0 - nx * 0.9,
        by0 - ny * 0.9,
        midX - nx * bladeH,
        midY - ny * bladeH,
        tipX,
        tipY,
        midX + nx * bladeH,
        midY + ny * bladeH,
        bx0 + nx * 0.9,
        by0 + ny * 0.9,
      ];
      g.poly(pts, true).fill(sc.oarBladeLo);
      g.poly(
        [bx0 - nx * 0.9, by0 - ny * 0.9, midX - nx * bladeH, midY - ny * bladeH, tipX, tipY],
        true,
      ).fill(sc.oarBladeHi);
      g.poly(pts, true).stroke({ width: 1.25, color: INK, join: 'round' });
    } else {
      // Lower shaded blade half
      g.moveTo(bx0 - nx * 0.9, by0 - ny * 0.9)
        .quadraticCurveTo(midX - nx * bladeH * 1.25, midY - ny * bladeH * 1.25, tipX, tipY)
        .quadraticCurveTo(
          midX + nx * bladeH * 1.25,
          midY + ny * bladeH * 1.25,
          bx0 + nx * 0.9,
          by0 + ny * 0.9,
        )
        .closePath()
        .fill(sc.oarBladeLo);
      // Sunlit upper blade face
      g.moveTo(bx0 - nx * 0.9, by0 - ny * 0.9)
        .quadraticCurveTo(midX - nx * bladeH * 1.2, midY - ny * bladeH * 1.2, tipX, tipY)
        .lineTo(bx0, by0)
        .closePath()
        .fill({ color: sc.oarBladeHi, alpha: 0.9 });
      // Painted / metallic tip accent
      const tipBaseX = bx0 + ux * (bladeLen * 0.76);
      const tipBaseY = by0 + uy * (bladeLen * 0.76);
      const tipW = bladeH * 0.55;
      g.poly(
        [
          tipBaseX - nx * tipW,
          tipBaseY - ny * tipW,
          tipX,
          tipY,
          tipBaseX + nx * tipW,
          tipBaseY + ny * tipW,
        ],
        true,
      ).fill({ color: sc.oarTip, alpha: 0.92 });
      // Raised centerline spine + crisp ink outline
      g.moveTo(bx0 + ux * 1.5, by0 + uy * 1.5)
        .lineTo(tipX - ux * 1.5, tipY - uy * 1.5)
        .stroke({ width: 0.8, color: INK, alpha: 0.45 });
      g.moveTo(bx0 - nx * 0.9, by0 - ny * 0.9)
        .quadraticCurveTo(midX - nx * bladeH * 1.25, midY - ny * bladeH * 1.25, tipX, tipY)
        .quadraticCurveTo(
          midX + nx * bladeH * 1.25,
          midY + ny * bladeH * 1.25,
          bx0 + nx * 0.9,
          by0 + ny * 0.9,
        )
        .closePath()
        .stroke({ width: 1.25, color: INK, join: 'round' });
    }
  }
}
