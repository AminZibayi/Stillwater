import type { BoatSkin, RowerCostume } from '@/content/cosmetics';
import { type PondPalette, rgbToHex } from '@/content/palettes';
import { clamp, lerp } from '@/core/math';
import { drawWishLanternGeometry } from '@/render/world/wishLanternArt';
import { type Vec2, solveTwoBoneIK } from '@/sim/physics/rowingSim';
import type { Graphics } from 'pixi.js';
import { type BoatRenderScene, CREAM, INK, type LaunchBoatState } from './boatScene';
import {
  type WristStyle,
  computeBowCompanionGlance,
  computeTorsoSpine,
  drawArmAndHand,
  drawBowMooringCleat,
  drawCostumeHead,
  drawCostumeTorso,
  drawSeatedLegs,
} from './costumeRenderer';
import {
  HELM_WHEEL_RADIUS,
  QUIET_LAUNCH_FOREARM,
  QUIET_LAUNCH_UPPER_ARM,
  computeQuietLaunchArmRig,
  projectHelmWheelPoint,
} from './quietLaunchIk';

interface KarakuriLaunchTheme {
  hi: number;
  mid: number;
  lo: number;
  foredeck: number;
  foredeckHi: number;
  interior: number;
  bench: number;
  rim: number;
  wheelhouse: number;
  wheelhouseHi: number;
  metal: number;
  metalHi: number;
  metalLo: number;
  iron: number;
  seam: number;
  accent: number;
  oar: number;
  kintsugi: boolean;
  urushi: boolean;
}

/** Resolves the 4 shared hull skins onto the Karakuri Clockwork Launch (sculptural skiff exclusives fall back cleanly to Hinoki Karakuri). */
function getKarakuriTheme(skin: BoatSkin): KarakuriLaunchTheme {
  switch (skin.id) {
    case 'cedar_brass_skiff':
      return {
        hi: 0xc88d48,
        mid: 0x3b3d40,
        lo: 0x1c2024,
        foredeck: 0x4a3b2e,
        foredeckHi: 0x8a6540,
        interior: 0x3b3530,
        bench: 0x7c5a3c,
        rim: 0xd8a85e,
        wheelhouse: 0x302e2c,
        wheelhouseHi: 0x6b5038,
        metal: 0xd8a852,
        metalHi: 0xf4d88c,
        metalLo: 0x8c6326,
        iron: 0x241d1a,
        seam: 0x14171a,
        accent: 0xb84635,
        oar: 0xc9b46e,
        kintsugi: false,
        urushi: false,
      };
    case 'birchbark_canoe':
      return {
        hi: 0xe2dac8,
        mid: 0xc2b6a2,
        lo: 0x807464,
        foredeck: 0x635649,
        foredeckHi: 0x948372,
        interior: 0x6e6356,
        bench: 0x8a7b69,
        rim: 0xe8c468,
        wheelhouse: 0x5e5246,
        wheelhouseHi: 0x8a7968,
        metal: 0xe8c468,
        metalHi: 0xfff0b0,
        metalLo: 0x9e7d32,
        iron: 0x473d33,
        seam: 0x473d33,
        accent: 0xe8c468,
        oar: 0xd6cbb6,
        kintsugi: true,
        urushi: false,
      };
    case 'midnight_lacquer':
      return {
        hi: 0x2d3e5c,
        mid: 0x1b263b,
        lo: 0x0f1624,
        foredeck: 0x172033,
        foredeckHi: 0x2d3f5e,
        interior: 0x151d2b,
        bench: 0x2b374d,
        rim: 0xd2e2f5,
        wheelhouse: 0x162033,
        wheelhouseHi: 0x2c3f60,
        metal: 0xc8d8eb,
        metalHi: 0xf0f7ff,
        metalLo: 0x6f85a3,
        iron: 0x0f1521,
        seam: 0x546e94,
        accent: 0xf2d072,
        oar: 0x2a354a,
        kintsugi: false,
        urushi: true,
      };
    default:
      return {
        hi: 0xd8a873,
        mid: 0xb8814f,
        lo: 0x6e4326,
        foredeck: 0x8f5936,
        foredeckHi: 0xc48b58,
        interior: 0x593924,
        bench: 0x96633d,
        rim: 0xebd8b4,
        wheelhouse: 0x6e4226,
        wheelhouseHi: 0x9c653e,
        metal: 0xd8a852,
        metalHi: 0xf4d88c,
        metalLo: 0x8c6326,
        iron: 0x2c3b40,
        seam: 0x3b2214,
        accent: 0xb84635,
        oar: 0xd4a46a,
        kintsugi: false,
        urushi: false,
      };
  }
}

/** Evaluates a quadratic Bezier curve at parameter t in [0, 1]. */
function evalQuad(p0: number, cp: number, p2: number, t: number): number {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * cp + t * t * p2;
}

function drawClockworkGear(
  g: Graphics,
  gx: number,
  gy: number,
  r: number,
  teeth: number,
  col: number,
  angle: number,
): void {
  for (let i = 0; i < teeth; i++) {
    const a = angle + (i * Math.PI * 2) / teeth;
    const x0 = gx + Math.cos(a) * (r * 0.55);
    const y0 = gy + Math.sin(a) * (r * 0.55);
    const x1 = gx + Math.cos(a) * (r * 1.25);
    const y1 = gy + Math.sin(a) * (r * 1.25);
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 2.1, color: INK, cap: 'round' });
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 1.05, color: col, cap: 'round' });
  }
  g.circle(gx, gy, r * 0.85)
    .fill(col)
    .stroke({ width: 1.05, color: INK });
  g.circle(gx, gy, r * 0.3).fill(0x2c241e);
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
  const theme = getKarakuriTheme(scene.getActiveBoatSkin());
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
  const { pickupKin, roll, pHip, lean, twist, pLantern } = armRig;
  const { pWheelBase, pWheelCenter, wheelAngle, nearHand, farHand } = armRig;
  const midRollY = roll * 40;
  const speed = Math.hypot(boat.vx, boat.vz);

  // Wind-up clockwork spins gently even at low idle, accelerating cleanly with throttle
  scene.propAngle += dt * (0.85 + motorThrottle * 9.5);

  const sternX = -44.0;
  const sternFarY = -12.4 - midRollY * 0.1;
  const sternNearY = -11.4 + midRollY * 0.16;
  const bowX = 48.5;
  const bowY = -13.8;
  const farMidY = -18.2 - midRollY;
  const nearMidY = -2.2 + midRollY;

  const lanHex = rgbToHex(palette.lanternGlow);
  const totalWarmth = clamp(Math.max(lanternWarmth, 0.22) + choreo.warmth * 0.65, 0, 1);

  // [Z=0] Hull water shadow, gooseneck bow lantern reflection & V-wake
  gUnder.ellipse(2, 14.0, 46, 6.6).fill({ color: 0x070c11, alpha: 0.34 });
  gUnder.ellipse(41, 12.2, 13, 3.8).fill({
    color: lanHex,
    alpha: clamp(0.2 + Math.sin(nowSec * 3.2) * 0.03, 0.14, 0.3),
  });
  if (totalWarmth > 0.25) {
    gUnder.ellipse(4, 16.0, 34, 4.5).fill({
      color: lanHex,
      alpha: clamp(totalWarmth * 0.22, 0, 0.3),
    });
  }

  const wakeAlpha = clamp(speed / 85, 0, 1);
  if (wakeAlpha > 0.04) {
    const wakeTrail = 12 + wakeAlpha * 16;
    gUnder
      .moveTo(bowX - 3, 10.0 + midRollY * 0.14)
      .quadraticCurveTo(
        8,
        16.8 + midRollY * 0.18 + wakeAlpha * 1.4,
        sternX - wakeTrail,
        14.0 + wakeAlpha * 3.8,
      )
      .stroke({ width: 1.5, color: CREAM, alpha: 0.22 + wakeAlpha * 0.3, cap: 'round' });
    gUnder
      .moveTo(bowX - 4, 9.0)
      .quadraticCurveTo(10, 5.4 - wakeAlpha * 1.2, sternX - wakeTrail * 0.85, 4.0 - wakeAlpha * 2.2)
      .stroke({ width: 1.1, color: CREAM, alpha: 0.14 + wakeAlpha * 0.18, cap: 'round' });
  } else {
    gUnder
      .moveTo(sternX + 4, 11.0 + midRollY * 0.14)
      .quadraticCurveTo(0, 16.4 + midRollY * 0.18, bowX - 4, 10.4 + midRollY * 0.14)
      .stroke({ width: 1.15, color: CREAM, alpha: 0.34, cap: 'round' });
  }

  // [Z=0.5] Stern Karakuri Clockwork Gearbox, Meshing Gear & Rotating Clover-Bow Wind-Up Key!
  const boxY = -13.2 + midRollY * 0.12;
  gUnder
    .roundRect(sternX - 6.6, boxY, 9.2, 12.8, 2.4)
    .fill(theme.iron)
    .stroke({ width: 1.4, color: INK });
  gUnder
    .roundRect(sternX - 5.1, boxY + 2.0, 4.8, 8.8, 1.4)
    .fill(theme.metal)
    .stroke({ width: 0.95, color: INK });
  drawClockworkGear(gUnder, sternX - 1.5, boxY - 1.4, 3.3, 8, theme.metalHi, scene.propAngle * 1.4);

  // Rotating Antique Clover-Bow Wind-Up Key (key loops foreshorten smoothly in 2.5D as key turns)
  const kx = sternX - 5.0;
  const ky = boxY + 6.4;
  const keySpinCos = Math.cos(scene.propAngle);
  const loopScaleY = 0.28 + Math.abs(keySpinCos) * 0.72;
  gUnder
    .moveTo(kx, ky)
    .lineTo(kx - 9.4, ky - 2.0)
    .stroke({ width: 4.1, color: INK, cap: 'round' });
  gUnder
    .moveTo(kx, ky)
    .lineTo(kx - 9.4, ky - 2.0)
    .stroke({ width: 2.1, color: theme.metal, cap: 'round' });
  gUnder
    .circle(kx - 4.4, ky - 0.9, 1.9)
    .fill(theme.metalHi)
    .stroke({ width: 0.9, color: INK });

  const bowCenterX = kx - 11.4;
  const bowCenterY = ky - 2.4;
  for (const dir of [-1, 1] as const) {
    const ly = bowCenterY + dir * 6.0 * loopScaleY;
    const rx = 4.6;
    const ry = Math.max(1.8, 5.4 * loopScaleY);
    gUnder.ellipse(bowCenterX - 1.2, ly, rx, ry).stroke({ width: 3.6, color: INK });
    gUnder.ellipse(bowCenterX - 1.2, ly, rx, ry).stroke({ width: 1.95, color: theme.metalHi });
  }
  gUnder
    .circle(bowCenterX - 0.3, bowCenterY, 2.3)
    .fill(theme.metal)
    .stroke({ width: 1.0, color: INK });

  // [Z=1] Cockpit interior, far gunwale rail, stowed Kai oar & bench
  gUnder
    .moveTo(sternX, sternFarY)
    .quadraticCurveTo(2, farMidY, bowX, bowY)
    .quadraticCurveTo(2, nearMidY + 5.2, sternX, sternNearY)
    .closePath()
    .fill(theme.interior)
    .stroke({ width: 1.5, color: INK, join: 'round' });

  for (const rx of [-26, -14, -2, 10]) {
    const t = (rx - sternX) / (bowX - sternX);
    const topY = evalQuad(sternFarY, farMidY, bowY, t) + 1.5;
    const botY = evalQuad(sternNearY, nearMidY + 2, bowY, t);
    gUnder
      .moveTo(rx, topY)
      .lineTo(rx, botY)
      .stroke({ width: 1.05, color: theme.seam, alpha: 0.48 });
  }

  gUnder
    .moveTo(sternX + 1.0, sternFarY - 0.2)
    .quadraticCurveTo(2, farMidY + 0.5, bowX - 2.0, bowY - 0.2)
    .stroke({ width: 2.4, color: theme.rim, alpha: 0.88, cap: 'round' });

  // Stowed sculpted Kai oar resting peacefully along far gunwale
  const oarAftY = evalQuad(sternFarY, farMidY, bowY, (-30 - sternX) / (bowX - sternX)) + 1.2;
  const oarFwdY = evalQuad(sternFarY, farMidY, bowY, (12 - sternX) / (bowX - sternX)) + 1.1;
  gUnder.moveTo(-24, oarAftY).lineTo(12, oarFwdY).stroke({ width: 3.1, color: INK, cap: 'round' });
  gUnder
    .moveTo(-24, oarAftY)
    .lineTo(12, oarFwdY)
    .stroke({ width: 1.65, color: theme.oar, cap: 'round' });
  gUnder
    .moveTo(-24, oarAftY - 0.8)
    .quadraticCurveTo(-30, oarAftY - 3.2, -35.5, oarAftY)
    .quadraticCurveTo(-30, oarAftY + 3.2, -24, oarAftY + 0.8)
    .closePath()
    .fill(theme.oar)
    .stroke({ width: 1.05, color: INK });

  if (choreo.warmth > 0.05) {
    gUnder.ellipse(4, -5, 22, 7).fill({ color: lanHex, alpha: choreo.warmth * 0.2 });
  }

  gUnder
    .roundRect(-12, -8.8 + midRollY * 0.14, 16, 9.2, 1.9)
    .fill(theme.bench)
    .stroke({ width: 1.2, color: INK });

  // [Z=2] Rig 2 seated legs, shared 2-segment curved spine shoulders, far arm & head
  const hipWorld = { x: pHip.x, y: pHip.y + pickupKin.hipShiftY };
  const isPickingUp = !holdingLantern && pickupKin.reachWeight > 0.15;
  const activeRest = !holdingLantern && !isPickingUp ? scene.mooredBlend : 0;
  const calmBreath = Math.sin(nowSec * 1.65);
  const restLean = lerp(lean, -0.07 + Math.sin(nowSec * 1.2) * 0.02, activeRest);
  const restTwist = lerp(twist, 0.08, activeRest);
  const restDrop = lerp(boat.shoulderDrop, 1.35, activeRest);
  const restGaze = lerp(boat.headGaze, 0.08 + Math.sin(nowSec * 0.85) * 0.035, activeRest);
  const restNearHand = { x: hipWorld.x + 8.6, y: hipWorld.y - 3.2 + calmBreath * 0.35 };
  const restFarHand = { x: hipWorld.x + 12.2, y: hipWorld.y - 4.5 + calmBreath * 0.3 };
  const blendedNearHand = holdingLantern
    ? nearHand
    : {
        x: lerp(nearHand.x, restNearHand.x, activeRest),
        y: lerp(nearHand.y, restNearHand.y, activeRest),
      };
  const blendedFarHand = holdingLantern
    ? farHand
    : {
        x: lerp(farHand.x, restFarHand.x, activeRest),
        y: lerp(farHand.y, restFarHand.y, activeRest),
      };

  drawSeatedLegs(gUnder, hipWorld, restLean, costume);

  const spine = computeTorsoSpine(
    hipWorld,
    costume,
    restLean,
    restTwist,
    restDrop,
    nowSec,
    restGaze,
    boat.headBob,
  );
  const { pNearSh, pFarSh } = spine;
  const farElbow = solveTwoBoneIK(
    pFarSh,
    blendedFarHand,
    QUIET_LAUNCH_UPPER_ARM,
    QUIET_LAUNCH_FOREARM,
    1,
  );
  const nearElbow = solveTwoBoneIK(
    pNearSh,
    blendedNearHand,
    QUIET_LAUNCH_UPPER_ARM,
    QUIET_LAUNCH_FOREARM,
    1,
  );

  const nearRimNext = projectHelmWheelPoint(wheelAngle + 0.08, HELM_WHEEL_RADIUS, roll);
  const farRimNext = projectHelmWheelPoint(Math.PI + wheelAngle + 0.08, HELM_WHEEL_RADIUS, roll);
  const nearRimAng = Math.atan2(
    nearRimNext.y - armRig.pWheelNearGrip.y,
    nearRimNext.x - armRig.pWheelNearGrip.x,
  );
  const farRimAng = Math.atan2(
    farRimNext.y - armRig.pWheelFarGrip.y,
    farRimNext.x - armRig.pWheelFarGrip.x,
  );
  const nearWristStyle: WristStyle =
    holdingLantern || activeRest > 0.45 ? 'lantern' : isPickingUp ? 'pickup' : 'tiller';
  const farWristStyle: WristStyle = holdingLantern || activeRest > 0.45 ? 'lantern' : 'tiller';
  const nearGripAngle = holdingLantern
    ? -0.18
    : activeRest > 0.45
      ? 0.08
      : isPickingUp
        ? undefined
        : nearRimAng;
  const farGripAngle = holdingLantern ? -0.12 : activeRest > 0.45 ? 0.04 : farRimAng;

  drawArmAndHand(
    gUnder,
    pFarSh,
    farElbow,
    blendedFarHand,
    false,
    costume,
    farGripAngle,
    choreo.warmth,
    farWristStyle,
  );

  // Helm pedestal rises from inside the cockpit behind the near gunwale
  drawHelmPedestal(gUnder, theme, pWheelBase, pWheelCenter);

  scene.torsoGroup.position.set(hipWorld.x, hipWorld.y);
  scene.torsoGroup.rotation = spine.torsoRot;
  drawCostumeTorso(
    scene,
    gTorso,
    costume,
    restTwist,
    spine.dropOffset,
    nowSec,
    choreo.warmth,
    lanHex,
    restLean,
    spine.headLocal,
  );

  const companionGlance = holdingLantern ? 0 : computeBowCompanionGlance(scene, boat);
  scene.headGroup.position.set(spine.headLocal.x, spine.headLocal.y);
  scene.headGroup.rotation =
    -restLean * 0.24 + restGaze * 0.36 + pickupKin.headBias + companionGlance;
  drawCostumeHead(gHead, costume, nowSec, scene.clothLag);

  // [Z=3] Stepped curved foredeck, gooseneck bow lantern & swallowtail pennon + 3-value outer hull
  drawKarakuriForedeckAndLantern(
    gOver,
    theme,
    sternX,
    sternFarY,
    sternNearY,
    bowX,
    bowY,
    farMidY,
    nearMidY,
    nowSec,
    scene.scarfWave,
    lanHex,
  );
  drawKarakuriOuterHull(
    gOver,
    theme,
    sternX,
    sternNearY,
    bowX,
    bowY,
    nearMidY,
    midRollY,
    scene.mooredBlend < 0.15,
  );

  // [Z=4] Sunburst Karakuri Side Paddlebox + Spinning 8-Blade Brass Wheel + Foam Droplets!
  drawSidePaddlebox(gOver, theme, midRollY, scene.propAngle, motorThrottle, nowSec);

  // Forward spoked brass helm wheel + near IK arm gripping its rim
  drawHelmWheel(gOver, theme, pWheelCenter, wheelAngle, roll);

  drawArmAndHand(
    gOver,
    pNearSh,
    nearElbow,
    blendedNearHand,
    true,
    costume,
    nearGripAngle,
    choreo.warmth,
    nearWristStyle,
  );

  if (holdingLantern) {
    drawHeldLantern(gOver, pLantern, choreo.warmth, lanHex, nowSec);
  }
}

function drawKarakuriForedeckAndLantern(
  gOver: Graphics,
  theme: KarakuriLaunchTheme,
  sternX: number,
  sternFarY: number,
  sternNearY: number,
  bowX: number,
  bowY: number,
  farMidY: number,
  nearMidY: number,
  nowSec: number,
  windWave: number,
  lanHex: number,
): void {
  const deckStartX = 18.0;
  const tStart = (deckStartX - sternX) / (bowX - sternX);
  const deckFarY = evalQuad(sternFarY, farMidY, bowY, tStart);
  const deckNearY = evalQuad(sternNearY, nearMidY, bowY, tStart);
  const deckMidY = (deckFarY + deckNearY) * 0.5;

  // Curved stepped foredeck
  gOver
    .moveTo(deckStartX, deckFarY)
    .quadraticCurveTo(34, (farMidY + bowY) * 0.5 - 1.2, bowX, bowY)
    .quadraticCurveTo(34, (nearMidY + bowY) * 0.5 - 0.5, deckStartX, deckNearY)
    .quadraticCurveTo(21.5, deckMidY, deckStartX, deckFarY)
    .closePath()
    .fill(theme.foredeck);
  for (const frac of [0.28, 0.5, 0.72]) {
    const sy = lerp(deckFarY, deckNearY, frac);
    gOver
      .moveTo(deckStartX + 2.0, sy)
      .lineTo(bowX - 4.5, lerp(bowY - 1.2, bowY + 1.2, frac))
      .stroke({ width: 0.95, color: theme.foredeckHi, alpha: 0.62 });
  }
  gOver
    .moveTo(deckStartX, deckFarY)
    .quadraticCurveTo(34, (farMidY + bowY) * 0.5 - 1.2, bowX, bowY)
    .quadraticCurveTo(34, (nearMidY + bowY) * 0.5 - 0.5, deckStartX, deckNearY)
    .quadraticCurveTo(21.5, deckMidY, deckStartX, deckFarY)
    .closePath()
    .stroke({ width: 1.4, color: INK, join: 'round' });

  // Curved bronze gooseneck bow lantern + fluttering swallowtail silk pennon
  const baseX = bowX - 9.5;
  const baseY = bowY + 1.2;
  const tipX = bowX - 2.0;
  const tipY = bowY - 9.5;
  gOver
    .moveTo(baseX, baseY)
    .quadraticCurveTo(baseX + 2.5, tipY - 1.2, tipX, tipY)
    .stroke({ width: 2.8, color: INK, cap: 'round' });
  gOver
    .moveTo(baseX, baseY)
    .quadraticCurveTo(baseX + 2.5, tipY - 1.2, tipX, tipY)
    .stroke({ width: 1.4, color: theme.metal, cap: 'round' });

  // Gently waving swallowtail pennon
  const flutter = Math.sin(nowSec * 4.2) * (1.2 + windWave * 1.4);
  gOver
    .moveTo(baseX + 2.2, tipY + 2.0)
    .quadraticCurveTo(baseX - 5.5, tipY + flutter * 0.5, baseX - 12.0, tipY + 3.6 + flutter)
    .lineTo(baseX - 9.0, tipY + 5.2 + flutter * 0.8)
    .lineTo(baseX - 11.5, tipY + 7.2 + flutter)
    .quadraticCurveTo(baseX - 4.5, tipY + 5.8 + flutter * 0.4, baseX + 2.2, tipY + 5.6)
    .closePath()
    .fill(theme.accent)
    .stroke({ width: 0.95, color: INK, join: 'round' });

  // Softly bobbing glowing paper bow lantern
  const lanBob = Math.sin(nowSec * 3.0) * 0.6;
  gOver.circle(tipX, tipY + 4.0 + lanBob, 5.4).fill({ color: lanHex, alpha: 0.25 });
  gOver
    .ellipse(tipX, tipY + 4.0 + lanBob, 2.4, 3.2)
    .fill(0xfff0b8)
    .stroke({ width: 0.95, color: INK });
}

function drawKarakuriOuterHull(
  gOver: Graphics,
  theme: KarakuriLaunchTheme,
  sternX: number,
  sternNearY: number,
  bowX: number,
  bowY: number,
  nearMidY: number,
  midRollY: number,
  showRestingLoop: boolean,
): void {
  const keelY = 12.6 + midRollY * 0.18;

  // Mid hull fill
  gOver
    .moveTo(sternX, sternNearY)
    .quadraticCurveTo(2, nearMidY, bowX, bowY)
    .lineTo(bowX - 1.2, bowY + 3.6)
    .quadraticCurveTo(38, 11.4 + midRollY * 0.22, 20, keelY)
    .lineTo(-22, keelY)
    .quadraticCurveTo(-38, 10.8 + midRollY * 0.22, sternX, 6.2 + midRollY * 0.2)
    .closePath()
    .fill(theme.mid);

  // Upper sunlit sheer strake
  gOver
    .moveTo(sternX + 0.5, sternNearY + 0.2)
    .quadraticCurveTo(2, nearMidY, bowX - 0.8, bowY + 0.2)
    .lineTo(bowX - 2.6, -4.8 + midRollY * 0.36)
    .quadraticCurveTo(2, 4.2 + midRollY * 0.46, sternX + 0.8, -4.8 + midRollY * 0.34)
    .closePath()
    .fill(theme.hi);

  // Lower waterline shadow chine
  gOver
    .moveTo(sternX + 1.5, 4.4 + midRollY * 0.22)
    .quadraticCurveTo(2, 9.6 + midRollY * 0.26, 36.5, 4.0 + midRollY * 0.22)
    .quadraticCurveTo(30, 11.2 + midRollY * 0.2, 20, keelY)
    .lineTo(-22, keelY)
    .quadraticCurveTo(-35, 10.8 + midRollY * 0.2, sternX + 1.5, 4.4 + midRollY * 0.22)
    .closePath()
    .fill({ color: theme.lo, alpha: 0.92 });

  // Lapstrake plank seams
  gOver
    .moveTo(sternX + 0.8, -4.8 + midRollY * 0.34)
    .quadraticCurveTo(2, 4.2 + midRollY * 0.46, bowX - 2.6, -4.8 + midRollY * 0.36)
    .stroke({ width: 1.1, color: theme.seam, alpha: 0.62 });
  gOver
    .moveTo(sternX + 1.2, 0.2 + midRollY * 0.28)
    .quadraticCurveTo(2, 8.6 + midRollY * 0.32, bowX - 5.0, 0.0 + midRollY * 0.28)
    .stroke({ width: 1.05, color: theme.seam, alpha: 0.56 });

  // Kintsugi gold seams or Urushi maki-e stars & crescent
  if (theme.kintsugi) {
    for (const pts of [
      [
        [-26, -4.0],
        [-20, 3.0],
        [-24, 11.2],
      ],
      [
        [22, -2.0],
        [27, 4.0],
        [24, 11.2],
      ],
    ] as const) {
      gOver.moveTo(pts[0][0], pts[0][1] + midRollY * 0.25);
      for (let i = 1; i < pts.length; i++) {
        gOver.lineTo(pts[i][0], pts[i][1] + midRollY * 0.25);
      }
      gOver.stroke({ width: 1.6, color: 0xf2cd66, cap: 'round', join: 'round' });
    }
  } else if (theme.urushi) {
    for (const [sx, sy] of [
      [-26, 2.0],
      [-14, 5.0],
      [20, 4.0],
      [32, -2.0],
    ] as const) {
      gOver.circle(sx, sy + midRollY * 0.24, 0.85).fill({ color: 0xf2d072, alpha: 0.9 });
    }
    gOver.circle(38.0, -3.5 + midRollY * 0.26, 2.9).fill(0xf4d47c);
    gOver.circle(39.3, -4.1 + midRollY * 0.26, 2.4).fill(theme.hi);
  }

  // Iron/dark bow stempost cap
  gOver
    .poly(
      [
        bowX - 5.2,
        bowY + 0.5,
        bowX + 0.5,
        bowY - 0.5,
        bowX - 0.8,
        bowY + 7.2,
        bowX - 4.4,
        bowY + 6.0,
      ],
      true,
    )
    .fill(theme.iron);

  // Outer hull ink outline
  gOver
    .moveTo(sternX, sternNearY)
    .quadraticCurveTo(2, nearMidY, bowX, bowY)
    .lineTo(bowX - 1.2, bowY + 3.6)
    .quadraticCurveTo(38, 11.4 + midRollY * 0.22, 20, keelY)
    .lineTo(-22, keelY)
    .quadraticCurveTo(-38, 10.8 + midRollY * 0.22, sternX, 6.2 + midRollY * 0.2)
    .closePath()
    .stroke({ width: 2.05, color: INK, join: 'round' });

  // Near gunwale rail
  gOver
    .moveTo(sternX + 0.8, sternNearY + 0.2)
    .quadraticCurveTo(2, nearMidY + 0.5, bowX - 2.2, bowY + 0.2)
    .stroke({ width: 3.5, color: INK, cap: 'round' });
  gOver
    .moveTo(sternX + 0.8, sternNearY + 0.2)
    .quadraticCurveTo(2, nearMidY + 0.5, bowX - 2.2, bowY + 0.2)
    .stroke({ width: 1.95, color: theme.rim, cap: 'round' });

  drawBowMooringCleat(gOver, bowX - 5.5, bowY + 5.2, theme.metalHi, theme.iron, showRestingLoop);
}

function drawSidePaddlebox(
  gOver: Graphics,
  theme: KarakuriLaunchTheme,
  midRollY: number,
  wheelAngle: number,
  motorThrottle: number,
  nowSec: number,
): void {
  const px = 3.5;
  const py = 5.2 + midRollY * 0.28;

  // Recessed dark wheel well + lower exposed spinning 8-blade brass paddlewheel
  gOver.beginPath().arc(px, py, 9.8, 0, Math.PI).closePath().fill({ color: 0x16262b, alpha: 0.72 });
  for (let i = 0; i < 8; i++) {
    const a = wheelAngle + (i * Math.PI) / 4;
    if (Math.sin(a) >= -0.15) {
      gOver
        .moveTo(px, py)
        .lineTo(px + Math.cos(a) * 10.1, py + Math.sin(a) * 10.1)
        .stroke({ width: 1.85, color: theme.metal, cap: 'round' });
    }
  }
  gOver.beginPath().arc(px, py, 9.8, 0, Math.PI).stroke({ width: 1.4, color: INK });

  // Arched sunburst cypress wheelhouse cover
  gOver.beginPath().arc(px, py, 11.6, Math.PI, 0).closePath().fill(theme.wheelhouse);
  for (let i = 1; i <= 5; i++) {
    const a = Math.PI + i * (Math.PI / 6);
    gOver
      .moveTo(px, py)
      .lineTo(px + Math.cos(a) * 11.0, py + Math.sin(a) * 11.0)
      .stroke({ width: 1.15, color: theme.wheelhouseHi, alpha: 0.85 });
  }
  gOver.beginPath().arc(px, py, 11.6, Math.PI, 0).stroke({ width: 2.1, color: theme.metal });
  gOver.beginPath().arc(px, py, 11.6, Math.PI, 0).closePath().stroke({ width: 1.5, color: INK });

  // Center brass hub medallion
  gOver
    .circle(px, py - 0.5, 3.1)
    .fill(theme.metalHi)
    .stroke({ width: 1.1, color: INK });

  // Foam ripple arc & lively splash droplets scaling with throttle
  const splashPulse = 0.9 + Math.sin(nowSec * 12) * 0.1;
  gOver
    .ellipse(px, py + 7.9, 12.2 * splashPulse, 2.7)
    .stroke({ width: 1.25, color: 0xb2ebe6, alpha: 0.45 + motorThrottle * 0.3 });
  if (motorThrottle > 0.05) {
    const dOff = Math.sin(nowSec * 16) * 1.4;
    for (const [fx, fy, fr] of [
      [px - 11, py + 5.0 + dOff, 1.1],
      [px - 14.5, py + 7.4 - dOff, 1.3],
      [px + 10.5, py + 5.8 + dOff * 0.7, 1.0],
    ] as const) {
      gOver
        .circle(fx, fy, fr)
        .fill({ color: 0xe4faf8, alpha: 0.72 * clamp(motorThrottle * 1.5, 0.35, 1) });
    }
  }
}

function drawHelmPedestal(
  gUnder: Graphics,
  theme: KarakuriLaunchTheme,
  pBase: Vec2,
  pCenter: Vec2,
): void {
  gUnder
    .moveTo(pBase.x, pBase.y)
    .lineTo(pCenter.x, pCenter.y)
    .stroke({ width: 5.0, color: INK, cap: 'round' });
  gUnder
    .moveTo(pBase.x, pBase.y)
    .lineTo(pCenter.x, pCenter.y)
    .stroke({ width: 2.8, color: theme.wheelhouse, cap: 'round' });
  // Brass collar midway down the helm post
  const mx = lerp(pBase.x, pCenter.x, 0.72);
  const my = lerp(pBase.y, pCenter.y, 0.72);
  gUnder.circle(mx, my, 1.9).fill(theme.metal).stroke({ width: 0.9, color: INK });
}

function drawHelmWheel(
  gOver: Graphics,
  theme: KarakuriLaunchTheme,
  pCenter: Vec2,
  wheelAngle: number,
  roll: number,
): void {
  const segs = 20;
  // 6 spokes + projecting turned brass handle pegs
  for (let i = 0; i < 6; i++) {
    const a = wheelAngle + (i * Math.PI) / 3;
    const pRim = projectHelmWheelPoint(a, HELM_WHEEL_RADIUS, roll);
    const pPeg = projectHelmWheelPoint(a, HELM_WHEEL_RADIUS + 2.0, roll);
    gOver
      .moveTo(pCenter.x, pCenter.y)
      .lineTo(pPeg.x, pPeg.y)
      .stroke({ width: 2.4, color: INK, cap: 'round' });
    gOver
      .moveTo(pCenter.x, pCenter.y)
      .lineTo(pRim.x, pRim.y)
      .stroke({ width: 1.15, color: theme.metal, cap: 'round' });
    gOver
      .moveTo(pRim.x, pRim.y)
      .lineTo(pPeg.x, pPeg.y)
      .stroke({ width: 1.3, color: theme.wheelhouseHi, cap: 'round' });
  }

  // Outer inked brass wheel rim traced in the exact same 3D plane as the hand grips
  const drawRim = (): void => {
    const p0 = projectHelmWheelPoint(0, HELM_WHEEL_RADIUS, roll);
    gOver.beginPath().moveTo(p0.x, p0.y);
    for (let i = 1; i <= segs; i++) {
      const p = projectHelmWheelPoint((i / segs) * Math.PI * 2, HELM_WHEEL_RADIUS, roll);
      gOver.lineTo(p.x, p.y);
    }
    gOver.closePath();
  };
  drawRim();
  gOver.stroke({ width: 3.1, color: INK, join: 'round' });
  drawRim();
  gOver.stroke({ width: 1.55, color: theme.metalHi, join: 'round' });

  // Center brass boss hub
  gOver.circle(pCenter.x, pCenter.y, 2.2).fill(theme.metalHi).stroke({ width: 1.0, color: INK });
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
