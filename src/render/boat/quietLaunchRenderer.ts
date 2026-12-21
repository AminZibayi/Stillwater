import type { RowerCostume } from '@/content/cosmetics';
import { type PondPalette, rgbToHex } from '@/content/palettes';
import { clamp, lerp } from '@/core/math';
import { drawWishLanternGeometry } from '@/render/world/wishLanternArt';
import type { Vec2 } from '@/sim/physics/rowingSim';
import type { Graphics } from 'pixi.js';
import { type BoatRenderScene, CREAM, INK, type LaunchBoatState } from './boatScene';
import { drawArmAndHand, drawCostumeHead, drawCostumeTorso } from './costumeRenderer';
import { computeQuietLaunchArmRig } from './quietLaunchIk';

const LAUNCH_HULL = 0x5c2b20;
const LAUNCH_FOREDECK = 0x6b3326;
const LAUNCH_INTERIOR = 0x7d452e;
const LAUNCH_BENCH = 0x8e5237;
const LAUNCH_SEAM = 0x341711;
const LAUNCH_BRASS = 0xd8a852;
const LAUNCH_BRASS_DARK = 0x9e742d;
const LAUNCH_BRASS_LIGHT = 0xedd085;
const LAUNCH_OAR = 0xc8935d;

/** Evaluates a quadratic Bezier curve at parameter t in [0, 1]. */
function evalQuad(p0: number, cp: number, p2: number, t: number): number {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * cp + t * t * p2;
}

export function renderQuietLaunch(
  scene: BoatRenderScene,
  boat: LaunchBoatState,
  costume: RowerCostume,
  palette: PondPalette,
  nowSec: number,
  dt: number,
  lanternWarmth: number,
): void {
  const gUnder = scene.gUnder;
  const gTorso = scene.torsoGfx;
  const gHead = scene.headGfx;
  const gOver = scene.gOver;

  const choreo = boat.lanternChoreo;
  const holdingLantern = choreo.stage !== 'idle';
  const motorThrottle = boat.motorThrottle ?? 0;
  const rudderAngle = boat.rudderAngle ?? 0;
  const armRig = computeQuietLaunchArmRig({
    torsoLean: boat.torsoLean,
    torsoTwist: boat.torsoTwist,
    shoulderDrop: boat.shoulderDrop,
    roll: boat.roll,
    rudderAngle,
    holdingLantern,
    lanternLocalPos: choreo.localPos,
    pickup: scene.pickupPose,
  });
  const { pickupKin, roll, pHip, lean, twist, pNearSh, pFarSh, pLantern } = armRig;
  const { pTillerBase, pTillerGrip, nearHand, farHand, nearElbow, farElbow } = armRig;
  const midRollY = roll * 40;
  const speed = Math.hypot(boat.vx, boat.vz);

  if (motorThrottle > 0.08) {
    scene.propAngle += dt * (6 + motorThrottle * 24);
  }

  const sternX = -43;
  const sternFarY = -11.5 - midRollY * 0.1;
  const sternNearY = -5.6 + midRollY * 0.2;
  const sternBotY = 9.5 + midRollY * 0.22;
  const bowX = 47;
  const bowY = -10.5;
  const farMidY = -17.6 - midRollY;
  const nearMidY = -2.8 + midRollY;

  const lanHex = rgbToHex(palette.lanternGlow);
  const totalWarmth = clamp(lanternWarmth + choreo.warmth * 0.65, 0, 1);

  // [Z=0] Soft hull water shadow & subtle ivory/cream V-wake sheen when moving
  gUnder.ellipse(2, 13.2, 42, 6.2).fill({ color: 0x070c11, alpha: 0.3 });
  if (totalWarmth > 0.08) {
    gUnder.ellipse(2, 16, 32, 4.2).fill({
      color: lanHex,
      alpha: clamp(totalWarmth * 0.22 + Math.sin(nowSec * 3) * 0.02, 0, 0.3),
    });
  }

  const wakeAlpha = clamp(speed / 90, 0, 1);
  if (wakeAlpha > 0.04) {
    const wakeTrail = 10 + wakeAlpha * 14;
    gUnder
      .moveTo(bowX - 3, 9.6 + midRollY * 0.14)
      .quadraticCurveTo(
        10,
        15.4 + midRollY * 0.18 + wakeAlpha * 1.4,
        sternX - wakeTrail,
        12.8 + wakeAlpha * 3.8,
      )
      .stroke({ width: 1.45, color: CREAM, alpha: 0.2 + wakeAlpha * 0.28, cap: 'round' });
    gUnder
      .moveTo(bowX - 4, 8.8)
      .quadraticCurveTo(12, 5.2 - wakeAlpha * 1.2, sternX - wakeTrail * 0.85, 3.8 - wakeAlpha * 2.4)
      .stroke({ width: 1.1, color: CREAM, alpha: 0.12 + wakeAlpha * 0.18, cap: 'round' });
  } else {
    gUnder
      .moveTo(sternX + 4, 10.6 + midRollY * 0.14)
      .quadraticCurveTo(0, 15.6 + midRollY * 0.18, bowX - 4, 10.2 + midRollY * 0.14)
      .stroke({ width: 1.1, color: CREAM, alpha: 0.32, cap: 'round' });
  }

  // Submerged brass lower motor shaft & twin-blade propeller at stern bottom
  const motorX = sternX - 3;
  const propX = motorX + 0.5;
  const propY = 10.8 + midRollY * 0.18;
  gUnder
    .moveTo(motorX, 4.5 + midRollY * 0.14)
    .lineTo(propX, propY)
    .stroke({ width: 2.2, color: LAUNCH_BRASS_DARK, alpha: 0.72, cap: 'round' });
  for (const offset of [0, Math.PI]) {
    const a = scene.propAngle + offset;
    const dx = Math.cos(a) * 1.15;
    const dy = Math.sin(a) * 4.0;
    gUnder
      .moveTo(propX, propY)
      .quadraticCurveTo(propX + dx * 0.6 + 1.4, propY + dy * 0.5, propX + dx, propY + dy)
      .quadraticCurveTo(propX + dx * 0.6 - 1.4, propY + dy * 0.5, propX, propY)
      .closePath()
      .fill({ color: LAUNCH_BRASS, alpha: 0.78 })
      .stroke({ width: 0.85, color: INK, alpha: 0.6 });
  }
  gUnder
    .circle(propX, propY, 1.5)
    .fill({ color: LAUNCH_BRASS_LIGHT, alpha: 0.85 })
    .stroke({ width: 0.85, color: INK, alpha: 0.65 });
  if (motorThrottle > 0.08) {
    const pulse = 0.85 + Math.sin(nowSec * 14) * 0.15;
    gUnder
      .ellipse(propX - 5, propY + 0.5, 4.5 * pulse, 1.8)
      .stroke({ width: 1.0, color: CREAM, alpha: 0.25 * motorThrottle });
  }

  // [Z=1] Warm teak cockpit interior, plank seams, far brass gunwale & stowed oar
  gUnder
    .moveTo(sternX, sternFarY)
    .quadraticCurveTo(0, farMidY, bowX, bowY)
    .quadraticCurveTo(0, nearMidY + 4.5, -40.5, sternNearY)
    .lineTo(sternX, sternFarY)
    .closePath()
    .fill(LAUNCH_INTERIOR)
    .stroke({ width: 1.5, color: INK, join: 'round' });

  for (const rx of [-28, -16, -4, 8]) {
    const t = (rx - sternX) / (bowX - sternX);
    const topY = evalQuad(sternFarY, farMidY, bowY, t) + 1.5;
    const botY = evalQuad(sternNearY, nearMidY + 2, bowY, t);
    gUnder
      .moveTo(rx, topY)
      .lineTo(rx, botY)
      .stroke({ width: 1.0, color: LAUNCH_SEAM, alpha: 0.45 });
  }

  // Far gunwale rim in burnished brass
  gUnder
    .moveTo(sternX + 1.2, sternFarY - 0.1)
    .quadraticCurveTo(0, farMidY + 0.4, bowX - 1.2, bowY - 0.2)
    .stroke({ width: 3.4, color: INK, cap: 'round' });
  gUnder
    .moveTo(sternX + 1.2, sternFarY - 0.1)
    .quadraticCurveTo(0, farMidY + 0.4, bowX - 1.2, bowY - 0.2)
    .stroke({ width: 2.1, color: LAUNCH_BRASS, alpha: 0.9, cap: 'round' });

  // Stowed wooden oar resting peacefully lengthwise along the far gunwale rim
  const oarAftY = evalQuad(sternFarY, farMidY, bowY, (-33 - sternX) / (bowX - sternX)) + 1.2;
  const oarFwdY = evalQuad(sternFarY, farMidY, bowY, (15 - sternX) / (bowX - sternX)) + 1.1;
  gUnder.moveTo(-24, oarAftY).lineTo(15, oarFwdY).stroke({ width: 3.4, color: INK, cap: 'round' });
  gUnder
    .moveTo(-24, oarAftY)
    .lineTo(15, oarFwdY)
    .stroke({ width: 1.8, color: LAUNCH_OAR, cap: 'round' });
  gUnder
    .ellipse(-30, oarAftY + 0.2, 7.2, 2.3)
    .fill(LAUNCH_OAR)
    .stroke({ width: 1.15, color: INK });

  if (choreo.warmth > 0.05) {
    gUnder.ellipse(4, -5, 22, 7).fill({ color: lanHex, alpha: choreo.warmth * 0.2 });
  }

  // Cockpit teak bench
  gUnder
    .roundRect(-12, -8.5 + midRollY * 0.14, 16, 9.2, 2)
    .fill(LAUNCH_BENCH)
    .stroke({ width: 1.2, color: INK });

  // [Z=2] Seated legs & far arm
  gUnder
    .ellipse(pHip.x + 7, pHip.y + 1.5, 10.5, 4.6)
    .fill(0x2f4863)
    .stroke({ width: 1.3, color: INK });

  drawArmAndHand(gUnder, pFarSh, farElbow, farHand, false, costume);

  // Rower torso & costume details (all 7 Character Costumes supported identically)
  scene.torsoGroup.position.set(pHip.x, pHip.y + pickupKin.hipShiftY);
  scene.torsoGroup.rotation = lean * 0.86;
  const dropOffset = boat.shoulderDrop * 0.6;
  drawCostumeTorso(scene, gTorso, costume, twist, dropOffset, nowSec, choreo.warmth, lanHex);

  // Head & costume headwear
  scene.headGroup.position.set(1.4 + boat.headGaze * 3.4, -32.2 + dropOffset + boat.headBob * 0.4);
  scene.headGroup.rotation = -lean * 0.28 + boat.headGaze * 0.36 + pickupKin.headBias;
  drawCostumeHead(gHead, costume, nowSec);

  // [Z=3] Outer mahogany hull, squared transom, varnished foredeck & brass trim
  drawQuietLaunchHull(
    gOver,
    sternX,
    sternFarY,
    sternNearY,
    sternBotY,
    bowX,
    bowY,
    farMidY,
    nearMidY,
    midRollY,
  );

  // [Z=4] Stern burnished brass electric motor & articulated tiller arm + IK near arm
  gOver
    .moveTo(-41.8, -8.5 + midRollY * 0.14)
    .lineTo(motorX, -8.5 + midRollY * 0.14)
    .stroke({ width: 3.4, color: INK, cap: 'round' });
  gOver
    .moveTo(-41.8, -8.5 + midRollY * 0.14)
    .lineTo(motorX, -8.5 + midRollY * 0.14)
    .stroke({ width: 2.0, color: LAUNCH_BRASS, cap: 'round' });
  gOver
    .moveTo(motorX, -7.5 + midRollY * 0.14)
    .lineTo(motorX, 5.2 + midRollY * 0.14)
    .stroke({ width: 3.4, color: INK, cap: 'round' });
  gOver
    .moveTo(motorX, -7.5 + midRollY * 0.14)
    .lineTo(motorX, 5.2 + midRollY * 0.14)
    .stroke({ width: 2.0, color: LAUNCH_BRASS_DARK, cap: 'round' });

  // Cylindrical brass electric motor housing at sternX - 3
  gOver
    .roundRect(motorX - 3.0, -16.0 + midRollY * 0.12, 6.0, 9.0, 2.3)
    .fill(LAUNCH_BRASS)
    .stroke({ width: 1.35, color: INK });
  gOver
    .rect(motorX - 2.2, -10.8 + midRollY * 0.12, 4.4, 2.8)
    .fill({ color: LAUNCH_BRASS_DARK, alpha: 0.7 });
  gOver
    .ellipse(motorX, -15.6 + midRollY * 0.12, 2.6, 1.1)
    .fill(LAUNCH_BRASS_LIGHT)
    .stroke({ width: 0.9, color: INK });

  // Articulated brass tiller arm & mahogany grip
  gOver
    .moveTo(pTillerBase.x, pTillerBase.y)
    .lineTo(pTillerGrip.x, pTillerGrip.y)
    .stroke({ width: 3.4, color: INK, cap: 'round' });
  gOver
    .moveTo(pTillerBase.x, pTillerBase.y)
    .lineTo(pTillerGrip.x, pTillerGrip.y)
    .stroke({ width: 1.9, color: LAUNCH_BRASS, cap: 'round' });
  const gripDx = pTillerGrip.x - pTillerBase.x;
  const gripDy = pTillerGrip.y - pTillerBase.y;
  const gripLen = Math.hypot(gripDx, gripDy) || 1;
  const gripStartX = pTillerGrip.x - (gripDx / gripLen) * 5.2;
  const gripStartY = pTillerGrip.y - (gripDy / gripLen) * 5.2;
  gOver
    .moveTo(gripStartX, gripStartY)
    .lineTo(pTillerGrip.x, pTillerGrip.y)
    .stroke({ width: 4.0, color: INK, cap: 'round' });
  gOver
    .moveTo(gripStartX, gripStartY)
    .lineTo(pTillerGrip.x, pTillerGrip.y)
    .stroke({ width: 2.3, color: LAUNCH_HULL, cap: 'round' });
  gOver
    .circle(pTillerBase.x, pTillerBase.y, 2.0)
    .fill(LAUNCH_BRASS_LIGHT)
    .stroke({ width: 1.0, color: INK });

  drawArmAndHand(gOver, pNearSh, nearElbow, nearHand, true, costume);

  if (holdingLantern) {
    drawHeldLantern(gOver, pLantern, choreo.warmth, lanHex, nowSec);
  }
}

function drawQuietLaunchHull(
  gOver: Graphics,
  sternX: number,
  sternFarY: number,
  sternNearY: number,
  sternBotY: number,
  bowX: number,
  bowY: number,
  farMidY: number,
  nearMidY: number,
  midRollY: number,
): void {
  // Deep glossy mahogany outer hull with squared transom stern
  gOver
    .moveTo(-40.5, sternNearY)
    .quadraticCurveTo(0, nearMidY, bowX, bowY)
    .quadraticCurveTo(bowX - 4.5, 8.8 + midRollY * 0.24, 16, 11.8 + midRollY * 0.18)
    .lineTo(-22, 11.4 + midRollY * 0.18)
    .quadraticCurveTo(-33, 10.6 + midRollY * 0.2, -39, sternBotY)
    .lineTo(sternX, sternFarY)
    .lineTo(-40.5, sternNearY)
    .closePath()
    .fill(LAUNCH_HULL)
    .stroke({ width: 1.65, color: INK, join: 'round' });

  // Squared transom corner edge & dark plank seams
  gOver
    .moveTo(-40.5, sternNearY)
    .lineTo(-39, sternBotY)
    .stroke({ width: 1.25, color: INK, alpha: 0.85 });
  gOver
    .moveTo(-39.6, lerp(sternNearY, sternBotY, 0.4))
    .quadraticCurveTo(0, 3.8 + midRollY * 0.5, bowX - 5.5, -2.5 + midRollY * 0.42)
    .stroke({ width: 1.15, color: LAUNCH_SEAM, alpha: 0.72 });
  gOver
    .moveTo(-39.2, lerp(sternNearY, sternBotY, 0.72))
    .quadraticCurveTo(0, 8.4 + midRollY * 0.3, bowX - 8, 3.6 + midRollY * 0.3)
    .stroke({ width: 1.05, color: LAUNCH_SEAM, alpha: 0.65 });

  // Curved varnished mahogany foredeck over the bow (+17..+46)
  const deckStartX = 17;
  const deckEndX = 46;
  const tDeckStart = (deckStartX - sternX) / (bowX - sternX);
  const tDeckEnd = (deckEndX - sternX) / (bowX - sternX);
  const deckFarY = evalQuad(sternFarY, farMidY, bowY, tDeckStart);
  const deckNearY = evalQuad(sternNearY, nearMidY, bowY, tDeckStart);
  const deckTipFarY = evalQuad(sternFarY, farMidY, bowY, tDeckEnd);
  const deckTipNearY = evalQuad(sternNearY, nearMidY, bowY, tDeckEnd);
  const deckTipY = (deckTipFarY + deckTipNearY) * 0.5;
  const deckMidY = (deckFarY + deckNearY) * 0.5;

  gOver
    .moveTo(deckStartX, deckFarY)
    .quadraticCurveTo(32, (farMidY + bowY) * 0.5 - 1.2, deckEndX, deckTipY)
    .quadraticCurveTo(32, (nearMidY + bowY) * 0.5 - 0.6, deckStartX, deckNearY)
    .quadraticCurveTo(20.5, deckMidY, deckStartX, deckFarY)
    .closePath()
    .fill(LAUNCH_FOREDECK)
    .stroke({ width: 1.35, color: INK, join: 'round' });

  // Foredeck plank seams & brass aft coaming trim
  gOver
    .moveTo(19.2, deckMidY)
    .lineTo(44.5, deckTipY)
    .stroke({ width: 1.0, color: LAUNCH_SEAM, alpha: 0.65 });
  gOver
    .moveTo(deckStartX, deckFarY + 0.4)
    .quadraticCurveTo(20.5, deckMidY, deckStartX, deckNearY - 0.4)
    .stroke({ width: 1.6, color: LAUNCH_BRASS, cap: 'round' });

  // Burnished brass gunwale rim & transom top trim
  gOver
    .moveTo(sternX + 0.5, sternFarY)
    .lineTo(-40.5, sternNearY)
    .quadraticCurveTo(0, nearMidY + 0.4, bowX - 1.2, bowY + 0.4)
    .stroke({ width: 3.4, color: INK, cap: 'round', join: 'round' });
  gOver
    .moveTo(sternX + 0.5, sternFarY)
    .lineTo(-40.5, sternNearY)
    .quadraticCurveTo(0, nearMidY + 0.4, bowX - 1.2, bowY + 0.4)
    .stroke({ width: 2.15, color: LAUNCH_BRASS, cap: 'round', join: 'round' });

  // Burnished brass bow stemplate
  gOver
    .moveTo(bowX - 3.5, bowY - 0.4)
    .lineTo(bowX + 0.4, bowY)
    .quadraticCurveTo(bowX - 0.6, -3.5 + midRollY * 0.14, bowX - 2.6, 2.2 + midRollY * 0.18)
    .lineTo(bowX - 4.4, 1.4 + midRollY * 0.18)
    .quadraticCurveTo(bowX - 2.4, -3.4 + midRollY * 0.14, bowX - 3.5, bowY - 0.4)
    .closePath()
    .fill(LAUNCH_BRASS)
    .stroke({ width: 1.1, color: INK, join: 'round' });
}

export function drawHeldLantern(
  gOver: Graphics,
  pLantern: Vec2,
  warmth: number,
  lanHex: number,
  nowSec: number,
): void {
  drawWishLanternGeometry(gOver, {
    mode: 'held',
    x: pLantern.x,
    y: pLantern.y,
    scale: 0.84,
    warmth,
    nowSec,
    phase: 0.6,
    lanHex,
  });
}
