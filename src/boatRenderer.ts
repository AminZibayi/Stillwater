import { Container, Graphics } from 'pixi.js';
import {
  type BoatSimulation,
  type PaddleRig3D,
  type Vec2,
  clamp,
  lerp,
  projBoat3D,
  solveTwoBoneIK,
} from './rowing';
import { type PondPalette, rgbToHex, worldToIso } from './theme';

const INK = 0x0d1216;
const HULL_TERRACOTTA = 0xcf7450;
const HULL_SHADE = 0xa95638;
const HULL_INTERIOR = 0x7e4a2e;
const HULL_INTERIOR_DEEP = 0x5c341f;
const HULL_RIM = 0xefb89c;
const BENCH_WOOD = 0xaa6d47;
const OAR_WOOD = 0xd79e68;
const OAR_SHADE = 0xb17b49;
const SWEATER = 0x4c78a8;
const SWEATER_HI = 0x6794c4;
const SWEATER_SHADE = 0x385c84;
const CREAM = 0xf0ede4;
const CREAM_SHADE = 0xd7d2c6;

/**
 * Strict Z=0..5 PixiJS v8 vector renderer for the welded manifold boat hull,
 * articulated leaning/twisting anatomical doodle rower, oarlock sockets,
 * above-water paddle shadow, underwater blade silhouette, waterline meniscus,
 * active-drive foam flecks, and warm lantern reflection glint.
 */
export class BoatRenderer {
  public readonly container = new Container();
  private readonly gUnder = new Graphics();
  private readonly torsoGroup = new Container();
  private readonly torsoGfx = new Graphics();
  private readonly headGroup = new Container();
  private readonly headGfx = new Graphics();
  private readonly gOver = new Graphics();

  constructor() {
    this.torsoGroup.addChild(this.torsoGfx);
    this.torsoGroup.addChild(this.headGroup);
    this.headGroup.addChild(this.headGfx);

    this.container.addChild(this.gUnder);
    this.container.addChild(this.torsoGroup);
    this.container.addChild(this.gOver);
  }

  public render(
    boat: BoatSimulation,
    palette: PondPalette,
    nowSec: number,
    lanternWarmth = 0,
  ): void {
    const iso = worldToIso(boat.x, boat.z);
    const waveBob = Math.sin(boat.bobPhase) * 1.55 + Math.sin(boat.bobPhase * 0.61 + 1.2) * 0.65;

    this.container.position.set(iso.x, iso.y + waveBob + boat.heave * 0.42);
    this.container.scale.set(boat.facingVisual, 1);
    this.container.rotation = boat.pitch + boat.yawOffset * 0.14;
    this.container.zIndex = Math.round(boat.z);

    const gUnder = this.gUnder;
    const gTorso = this.torsoGfx;
    const gHead = this.headGfx;
    const gOver = this.gOver;
    gUnder.clear();
    gTorso.clear();
    gHead.clear();
    gOver.clear();

    const rig = boat.rig;
    const roll = boat.roll;
    const midRollY = roll * 42;
    const sternX = -42;
    const sternY = -11.5;
    const bowX = 44;
    const bowY = -10.5;
    const farMidY = -19.2 - midRollY;
    const nearMidY = -2.2 + midRollY;
    const wakeHex = rgbToHex(palette.wake);
    const lanHex = rgbToHex(palette.lanternGlow);

    // [Z=0] Hull water shadow, subtle terracotta/lantern reflection glint, & waterline sheen
    gUnder.ellipse(1, 13.5, 40, 6.8).fill({ color: 0x060b10, alpha: 0.36 });
    const glintColor = lanternWarmth > 0.08 ? lanHex : HULL_TERRACOTTA;
    const glintAlpha = 0.09 + lanternWarmth * 0.24 + Math.sin(nowSec * 3.1) * 0.025;
    gUnder.ellipse(2, 16.2, 31, 4.2).fill({ color: glintColor, alpha: clamp(glintAlpha, 0, 0.38) });

    gUnder
      .moveTo(-37, 11.5 + midRollY * 0.15)
      .quadraticCurveTo(0, 17.4 + midRollY * 0.2, 39, 10.5 + midRollY * 0.15)
      .stroke({ width: 1.4, color: wakeHex, alpha: 0.56 });

    // Above-water paddle shadow projected onto pond surface
    if (!rig.inWater) {
      const pBladeShadow = projBoat3D({ x: rig.blade.x, y: rig.blade.y, z: -2 }, roll);
      const pLockShadow = projBoat3D({ x: rig.fulcrum.x, y: rig.fulcrum.y, z: -2 }, roll);
      const shadowAlpha = clamp(0.24 - rig.blade.z * 0.006, 0.07, 0.24);
      gUnder
        .moveTo(pLockShadow.x, pLockShadow.y + 4)
        .lineTo(pBladeShadow.x, pBladeShadow.y + 4)
        .stroke({ width: 3.0, color: 0x060b10, alpha: shadowAlpha, cap: 'round' });
      gUnder
        .ellipse(pBladeShadow.x, pBladeShadow.y + 4, 10.2, lerp(4.6, 1.8, rig.feather))
        .fill({ color: 0x060b10, alpha: shadowAlpha });
    }

    if (rig.inWater) this.drawPaddleUnderwater(gUnder, rig, roll);
    if (rig.activeSide < 0) this.drawPaddleAboveWater(gUnder, rig, roll);

    // [Z=1] Welded manifold boat interior with inner shadow depth, wooden ribs, bench & far oarlock
    gUnder
      .moveTo(sternX, sternY)
      .quadraticCurveTo(0, farMidY, bowX, bowY)
      .quadraticCurveTo(0, nearMidY + 6, sternX, sternY)
      .closePath()
      .fill(HULL_INTERIOR)
      .stroke({ width: 2.0, color: INK });

    // Inner depth shadow band along far interior curve
    gUnder
      .moveTo(sternX + 4, sternY - 0.5)
      .quadraticCurveTo(0, farMidY + 3.5, bowX - 4, bowY - 0.5)
      .quadraticCurveTo(0, farMidY + 11.5, sternX + 4, sternY - 0.5)
      .closePath()
      .fill({ color: HULL_INTERIOR_DEEP, alpha: 0.58 });

    // Curved interior hull ribs
    for (const rx of [-24, -12, 0, 12, 24]) {
      const topY = lerp(farMidY + 2, sternY, (Math.abs(rx) / 42) ** 1.6);
      const botY = lerp(nearMidY + 2, sternY + 2, (Math.abs(rx) / 42) ** 1.6);
      gUnder
        .moveTo(rx, topY)
        .quadraticCurveTo(rx - 1.5, (topY + botY) * 0.5, rx, botY)
        .stroke({ width: 1.35, color: 0x522d1a, alpha: 0.72 });
    }

    // Far gunwale thick bevel rim
    gUnder
      .moveTo(sternX + 1.5, sternY - 0.2)
      .quadraticCurveTo(0, farMidY + 0.4, bowX - 1.5, bowY - 0.2)
      .stroke({ width: 2.5, color: HULL_RIM, alpha: 0.78, cap: 'round' });

    // Inner wooden rowing bench
    gUnder
      .roundRect(-13, -8.8 + midRollY * 0.15, 17, 9.8, 2.2)
      .fill(BENCH_WOOD)
      .stroke({ width: 1.5, color: INK });
    gUnder
      .moveTo(-11.5, -7.2 + midRollY * 0.15)
      .lineTo(2.5, -7.2 + midRollY * 0.15)
      .stroke({ width: 1.1, color: 0xc98c63, alpha: 0.65 });

    // Far oarlock socket
    const pFarLock = projBoat3D({ x: 3, y: -11.2, z: 9.2 }, roll);
    gUnder.circle(pFarLock.x, pFarLock.y, 2.6).fill(0x3c2519).stroke({ width: 1.25, color: INK });

    // [Z=2] Character seated legs & far arm (behind torso)
    const hip = { x: -4, y: 0, z: 4.5 };
    const pHip = projBoat3D(hip, roll);
    gUnder
      .ellipse(pHip.x + 7.5, pHip.y + 1.8, 11, 5.0)
      .fill(0x2a4058)
      .stroke({ width: 1.65, color: INK });

    const lean = boat.torsoLean;
    const twist = boat.torsoTwist;
    const chest = {
      x: hip.x + Math.sin(lean) * 21.5,
      y: hip.y + Math.sin(twist) * 3.4,
      z: hip.z + Math.cos(lean) * 21.5 - boat.shoulderDrop,
    };
    const shHalf = 7.4;
    const pNearSh = projBoat3D(
      { x: chest.x - Math.sin(twist) * shHalf, y: chest.y + Math.cos(twist) * shHalf, z: chest.z },
      roll,
    );
    const pFarSh = projBoat3D(
      { x: chest.x + Math.sin(twist) * shHalf, y: chest.y - Math.cos(twist) * shHalf, z: chest.z },
      roll,
    );
    const pH1 = projBoat3D(rig.h1, roll);
    const pH2 = projBoat3D(rig.h2, roll);
    const nearHand = rig.activeSide >= 0 ? pH1 : pH2;
    const farHand = rig.activeSide >= 0 ? pH2 : pH1;

    const farElbow = solveTwoBoneIK(pFarSh, farHand, 14.2, 13.8, 1);
    this.drawArmAndHand(gUnder, pFarSh, farElbow, farHand, false);

    // Articulated leaning torso container pivoting cleanly from pelvis
    this.torsoGroup.position.set(pHip.x, pHip.y);
    this.torsoGroup.rotation = lean * 0.88;

    const torsoW = 10.6 - Math.abs(Math.sin(twist)) * 1.4;
    const dropOffset = boat.shoulderDrop * 0.65;
    // Tapered bezier sweater silhouette
    gTorso
      .moveTo(-torsoW * 0.92, 2)
      .quadraticCurveTo(-torsoW * 1.12, -13 + dropOffset * 0.4, -torsoW * 0.72, -24 + dropOffset)
      .quadraticCurveTo(0, -27.5 + dropOffset, torsoW * 0.78, -24 + dropOffset)
      .quadraticCurveTo(torsoW * 1.14, -13 + dropOffset * 0.4, torsoW * 0.88, 2)
      .closePath()
      .fill(SWEATER)
      .stroke({ width: 2.0, color: INK });

    // Dynamic sweater side highlight & shadow fold
    gTorso
      .moveTo(torsoW * 0.25, -23 + dropOffset)
      .quadraticCurveTo(torsoW * 0.82, -13 + dropOffset * 0.4, torsoW * 0.56, -2)
      .stroke({ width: 2.4, color: SWEATER_HI, alpha: 0.65, cap: 'round' });
    gTorso
      .moveTo(-torsoW * 0.52, -21 + dropOffset)
      .quadraticCurveTo(-torsoW * 0.75, -11, -torsoW * 0.48, -1)
      .stroke({ width: 2.2, color: SWEATER_SHADE, alpha: 0.55, cap: 'round' });

    // Ribbed collar / neck block
    gTorso
      .roundRect(-4.2, -28 + dropOffset, 8.8, 5.2, 2.2)
      .fill(CREAM_SHADE)
      .stroke({ width: 1.5, color: INK });

    // Articulated head pivoting at neck with independent gaze tilt & visor
    this.headGroup.position.set(
      1.5 + boat.headGaze * 3.8,
      -33.5 + dropOffset + boat.headBob * 0.42,
    );
    this.headGroup.rotation = -lean * 0.32 + boat.headGaze * 0.42;

    gHead.circle(0, 0, 8.7).fill(CREAM).stroke({ width: 1.95, color: INK });
    // Subtle cheek/brim shadow
    gHead.arc(0, 0, 7.6, Math.PI * 0.65, Math.PI * 1.3).stroke({
      width: 1.8,
      color: CREAM_SHADE,
      alpha: 0.75,
    });
    // Hand-inked cap crown + visor
    gHead
      .moveTo(-6.8, -4.4)
      .quadraticCurveTo(0, -10.8, 7.2, -3.4)
      .stroke({ width: 1.7, color: INK, cap: 'round' });
    const visorLen = 12.2 - Math.abs(boat.headGaze) * 5.2;
    gHead
      .moveTo(5.6, -1.5)
      .quadraticCurveTo(8.8, -1.2, visorLen, 0.7 + boat.headGaze * 4.2)
      .stroke({ width: 2.5, color: INK, cap: 'round' });

    // [Z=3] Welded outer terracotta hull, plank seam line, shaded belly, dark ink lip & thick highlight rim
    gOver
      .moveTo(sternX, sternY)
      .quadraticCurveTo(0, nearMidY, bowX, bowY)
      .quadraticCurveTo(38, 9.6 + midRollY * 0.25, 14, 12.6 + midRollY * 0.2)
      .lineTo(-18, 12.6 + midRollY * 0.2)
      .quadraticCurveTo(-38, 8.6 + midRollY * 0.25, sternX, sternY)
      .closePath()
      .fill(HULL_TERRACOTTA)
      .stroke({ width: 2.15, color: INK });

    // Shaded lower hull curve
    gOver
      .moveTo(-36, 4.2 + midRollY * 0.2)
      .quadraticCurveTo(0, 10.8 + midRollY * 0.24, 37, 4.4 + midRollY * 0.2)
      .quadraticCurveTo(33, 10.2 + midRollY * 0.24, 14, 12.2 + midRollY * 0.2)
      .lineTo(-18, 12.2 + midRollY * 0.2)
      .quadraticCurveTo(-33, 9.2 + midRollY * 0.24, -36, 4.2 + midRollY * 0.2)
      .closePath()
      .fill({ color: HULL_SHADE, alpha: 0.62 });

    // Hand-drawn horizontal plank seam line
    gOver
      .moveTo(-36.5, -2.5 + midRollY * 0.5)
      .quadraticCurveTo(0, 5.2 + midRollY * 0.55, 38.5, -2.0 + midRollY * 0.5)
      .stroke({ width: 1.25, color: 0x6c331e, alpha: 0.65 });

    // Dark ink lip under the thick highlight gunwale rim
    gOver
      .moveTo(sternX + 1.5, sternY + 2.4)
      .quadraticCurveTo(0, nearMidY + 2.5, bowX - 1.5, bowY + 2.4)
      .stroke({ width: 1.45, color: INK, alpha: 0.72, cap: 'round' });

    // Thick warm highlight gunwale rim
    gOver
      .moveTo(sternX + 1.2, sternY + 0.5)
      .quadraticCurveTo(0, nearMidY + 0.6, bowX - 1.2, bowY + 0.5)
      .stroke({ width: 3.1, color: HULL_RIM, cap: 'round' });

    // Near oarlock socket
    const pNearLock = projBoat3D({ x: 3, y: 11.2, z: 9.2 }, roll);
    gOver.circle(pNearLock.x, pNearLock.y, 2.9).fill(0x5c3824).stroke({ width: 1.4, color: INK });

    // [Z=4] Near-side above-water paddle shaft, near shoulder cap, 2-bone IK arm & mitt
    if (rig.activeSide >= 0) this.drawPaddleAboveWater(gOver, rig, roll);

    gOver.circle(pNearSh.x, pNearSh.y, 3.8).fill(SWEATER_HI).stroke({ width: 1.65, color: INK });
    const nearElbow = solveTwoBoneIK(pNearSh, nearHand, 14.2, 13.8, 1);
    this.drawArmAndHand(gOver, pNearSh, nearElbow, nearHand, true);

    // [Z=5] Crisp waterline meniscus & active-drive micro-foam flecks
    if (rig.inWater && rig.waterHit) {
      const pw = projBoat3D(rig.waterHit, roll);
      gOver.ellipse(pw.x, pw.y, 7.4, 3.1).stroke({ width: 1.6, color: wakeHex, alpha: 0.9 });
      if (rig.phase === 'drive') {
        for (let i = 0; i < 4; i++) {
          const ang = nowSec * 5 + i * 1.7;
          const fx = pw.x + Math.cos(ang) * (5.5 + i * 1.4);
          const fy = pw.y + Math.sin(ang) * 2.4;
          gOver.circle(fx, fy, 1.3).fill({ color: 0xeaf4fa, alpha: 0.75 });
        }
      }
    }
  }

  private drawPaddleUnderwater(g: Graphics, rig: PaddleRig3D, roll: number): void {
    if (!rig.waterHit) return;
    const pw = projBoat3D(rig.waterHit, roll);
    const pb = projBoat3D(rig.blade, roll);
    const bladeH = lerp(5.2, 1.6, rig.feather);
    g.moveTo(pw.x, pw.y).lineTo(pb.x, pb.y).stroke({ width: 3.3, color: 0x537b92, alpha: 0.42 });
    g.ellipse(pb.x, pb.y, 11.0, bladeH).fill({ color: 0x6c8777, alpha: 0.44 });
  }

  private drawPaddleAboveWater(g: Graphics, rig: PaddleRig3D, roll: number): void {
    const pTop = projBoat3D(rig.h2, roll);
    const pEnd =
      rig.inWater && rig.waterHit ? projBoat3D(rig.waterHit, roll) : projBoat3D(rig.blade, roll);
    g.moveTo(pTop.x, pTop.y)
      .lineTo(pEnd.x, pEnd.y)
      .stroke({ width: 5.0, color: INK, cap: 'round' });
    g.moveTo(pTop.x, pTop.y)
      .lineTo(pEnd.x, pEnd.y)
      .stroke({ width: 2.7, color: OAR_WOOD, cap: 'round' });

    if (!rig.inWater) {
      const bladeH = lerp(5.2, 1.6, rig.feather);
      const ang = Math.atan2(pEnd.y - pTop.y, pEnd.x - pTop.x);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const pts: number[] = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const lx = Math.cos(a) * 11.2;
        const ly = Math.sin(a) * bladeH;
        pts.push(pEnd.x + lx * ca - ly * sa, pEnd.y + lx * sa + ly * ca);
      }
      g.poly(pts, true).fill(OAR_WOOD).stroke({ width: 1.55, color: INK });
      g.moveTo(pEnd.x - ca * 7, pEnd.y - sa * 7)
        .lineTo(pEnd.x + ca * 7, pEnd.y + sa * 7)
        .stroke({ width: 1.1, color: OAR_SHADE, alpha: 0.7 });
    }
  }

  private drawArmAndHand(g: Graphics, sh: Vec2, el: Vec2, hand: Vec2, isNear: boolean): void {
    g.moveTo(sh.x, sh.y)
      .lineTo(el.x, el.y)
      .lineTo(hand.x, hand.y)
      .stroke({ width: isNear ? 6.1 : 5.2, color: INK, cap: 'round', join: 'round' });
    g.moveTo(sh.x, sh.y)
      .lineTo(el.x, el.y)
      .stroke({
        width: isNear ? 3.5 : 2.9,
        color: isNear ? SWEATER_HI : SWEATER_SHADE,
        cap: 'round',
      });
    g.moveTo(el.x, el.y)
      .lineTo(hand.x, hand.y)
      .stroke({ width: isNear ? 3.1 : 2.6, color: isNear ? CREAM : CREAM_SHADE, cap: 'round' });
    g.ellipse(hand.x, hand.y, isNear ? 3.2 : 2.7, isNear ? 2.5 : 2.1)
      .fill(isNear ? CREAM : CREAM_SHADE)
      .stroke({ width: 1.4, color: INK });
  }
}
