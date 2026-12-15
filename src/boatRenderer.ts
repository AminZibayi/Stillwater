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

const INK = 0x10161b;
const HULL_TERRACOTTA = 0xc97250;
const HULL_INTERIOR = 0x895639;
const HULL_RIM = 0xe8b59a;
const BENCH_WOOD = 0xa26b48;
const OAR_WOOD = 0xcf9a66;
const SWEATER = 0x4f769d;
const SWEATER_FAR = 0x416385;
const CREAM = 0xeeece2;
const CREAM_FAR = 0xd9d6ca;

/**
 * Quiet, hand-inked editorial boat & rower renderer matching the reference video:
 * clean curved terracotta skiff, solid muted-blue rounded rower silhouette, smooth
 * cream head (no busy visor/stripes), articulated 2-bone IK arms, delicate oar with
 * translucent submerged blade, and choreographed held/kindling/lowering wish lantern.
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
    const waveBob = Math.sin(boat.bobPhase) * 1.45 + Math.sin(boat.bobPhase * 0.61 + 1.2) * 0.55;

    this.container.position.set(iso.x, iso.y + waveBob + boat.heave * 0.42);
    this.container.scale.set(boat.facingVisual, 1);
    this.container.rotation = boat.pitch + boat.yawOffset * 0.13;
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
    const choreo = boat.lanternChoreo;
    const holdingLantern = choreo.stage !== 'idle';
    const roll = boat.roll;
    const midRollY = roll * 40;
    const sternX = -41;
    const sternY = -11.5;
    const bowX = 43;
    const bowY = -10.5;
    const farMidY = -18.8 - midRollY;
    const nearMidY = -2.4 + midRollY;
    const wakeHex = rgbToHex(palette.wake);
    const lanHex = rgbToHex(palette.lanternGlow);
    const totalWarmth = clamp(lanternWarmth + choreo.warmth * 0.65, 0, 1);

    // [Z=0] Soft hull water shadow & subtle waterline sheen
    gUnder.ellipse(1, 13, 39, 6.2).fill({ color: 0x070c11, alpha: 0.3 });
    if (totalWarmth > 0.08) {
      gUnder.ellipse(2, 15.8, 30, 4.2).fill({
        color: lanHex,
        alpha: clamp(totalWarmth * 0.22 + Math.sin(nowSec * 3) * 0.02, 0, 0.3),
      });
    }
    gUnder
      .moveTo(-36, 11.4 + midRollY * 0.14)
      .quadraticCurveTo(0, 16.8 + midRollY * 0.18, 38, 10.6 + midRollY * 0.14)
      .stroke({ width: 1.15, color: wakeHex, alpha: 0.44 });

    // Subtle underwater blade silhouette & far-side paddle
    if (!holdingLantern && rig.inWater) this.drawPaddleUnderwater(gUnder, rig, roll);
    if (!holdingLantern && rig.activeSide < 0) this.drawPaddleAboveWater(gUnder, rig, roll);

    // [Z=1] Clean welded manifold boat interior, subtle wood ribs & bench
    gUnder
      .moveTo(sternX, sternY)
      .quadraticCurveTo(0, farMidY, bowX, bowY)
      .quadraticCurveTo(0, nearMidY + 5, sternX, sternY)
      .closePath()
      .fill(HULL_INTERIOR)
      .stroke({ width: 1.5, color: INK });

    // Subtle inner wooden ribs (quiet editorial linework)
    for (const rx of [-22, -10, 4, 18]) {
      const topY = lerp(farMidY + 2, sternY, (Math.abs(rx) / 41) ** 1.6);
      const botY = lerp(nearMidY + 2, sternY + 2, (Math.abs(rx) / 41) ** 1.6);
      gUnder.moveTo(rx, topY).lineTo(rx, botY).stroke({ width: 1.0, color: 0x5c3722, alpha: 0.48 });
    }

    // Far gunwale thick bevel rim
    gUnder
      .moveTo(sternX + 1.5, sternY - 0.2)
      .quadraticCurveTo(0, farMidY + 0.4, bowX - 1.5, bowY - 0.2)
      .stroke({ width: 2.3, color: HULL_RIM, alpha: 0.78, cap: 'round' });

    // Warm interior bounce glow when kindling a wish lantern
    if (choreo.warmth > 0.05) {
      gUnder.ellipse(4, -5, 22, 7).fill({ color: lanHex, alpha: choreo.warmth * 0.2 });
    }

    gUnder
      .roundRect(-12, -8.5 + midRollY * 0.14, 16, 9.2, 2)
      .fill(BENCH_WOOD)
      .stroke({ width: 1.2, color: INK });

    // [Z=2] Seated legs & far arm
    const hip = { x: -4, y: 0, z: 4.5 };
    const pHip = projBoat3D(hip, roll);
    gUnder
      .ellipse(pHip.x + 7, pHip.y + 1.5, 10.5, 4.6)
      .fill(0x2f4863)
      .stroke({ width: 1.3, color: INK });

    const lean = boat.torsoLean;
    const twist = boat.torsoTwist;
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
    const pH1 = holdingLantern
      ? { x: pLantern.x - 4, y: pLantern.y + 2 }
      : projBoat3D(rig.h1, roll);
    const pH2 = holdingLantern
      ? { x: pLantern.x + 4, y: pLantern.y + 1 }
      : projBoat3D(rig.h2, roll);
    const nearHand = holdingLantern || rig.activeSide >= 0 ? pH1 : pH2;
    const farHand = holdingLantern || rig.activeSide >= 0 ? pH2 : pH1;

    const farElbow = solveTwoBoneIK(pFarSh, farHand, 14.2, 13.8, 1);
    this.drawArmAndHand(gUnder, pFarSh, farElbow, farHand, false);

    // Clean, minimal rounded slate-blue rower torso pivoting smoothly from pelvis
    this.torsoGroup.position.set(pHip.x, pHip.y);
    this.torsoGroup.rotation = lean * 0.86;

    const torsoW = 10.2 - Math.abs(Math.sin(twist)) * 1.2;
    const dropOffset = boat.shoulderDrop * 0.6;
    gTorso
      .moveTo(-torsoW * 0.88, 2)
      .quadraticCurveTo(-torsoW * 1.08, -12 + dropOffset * 0.4, -torsoW * 0.68, -23.5 + dropOffset)
      .quadraticCurveTo(0, -27 + dropOffset, torsoW * 0.74, -23.5 + dropOffset)
      .quadraticCurveTo(torsoW * 1.08, -12 + dropOffset * 0.4, torsoW * 0.84, 2)
      .closePath()
      .fill(SWEATER)
      .stroke({ width: 1.55, color: INK });

    // Gentle amber rim tint on rower when kindling a wish lantern
    if (choreo.warmth > 0.08) {
      gTorso
        .moveTo(torsoW * 0.42, -22 + dropOffset)
        .quadraticCurveTo(torsoW * 0.92, -12 + dropOffset * 0.4, torsoW * 0.64, -1)
        .stroke({ width: 2.0, color: lanHex, alpha: choreo.warmth * 0.45, cap: 'round' });
    }

    // Smooth cream round head (faithful to the minimal editorial reference video!)
    this.headGroup.position.set(1.4 + boat.headGaze * 3.4, -32.2 + dropOffset + boat.headBob * 0.4);
    this.headGroup.rotation = -lean * 0.28 + boat.headGaze * 0.36;
    gHead.circle(0, 0, 8.3).fill(CREAM).stroke({ width: 1.55, color: INK });

    // [Z=3] Clean curved terracotta outer skiff hull, horizontal plank seam & warm rim
    gOver
      .moveTo(sternX, sternY)
      .quadraticCurveTo(0, nearMidY, bowX, bowY)
      .quadraticCurveTo(37, 9.2 + midRollY * 0.24, 14, 12.2 + midRollY * 0.18)
      .lineTo(-18, 12.2 + midRollY * 0.18)
      .quadraticCurveTo(-37, 8.2 + midRollY * 0.24, sternX, sternY)
      .closePath()
      .fill(HULL_TERRACOTTA)
      .stroke({ width: 1.65, color: INK });

    // Hand-drawn horizontal plank seam line
    gOver
      .moveTo(-36.5, -2.5 + midRollY * 0.5)
      .quadraticCurveTo(0, 5.2 + midRollY * 0.55, 38.5, -2.0 + midRollY * 0.5)
      .stroke({ width: 1.2, color: 0x6c331e, alpha: 0.65 });

    // Clean warm highlight gunwale rim
    gOver
      .moveTo(sternX + 1.4, sternY + 0.5)
      .quadraticCurveTo(0, nearMidY + 0.5, bowX - 1.4, bowY + 0.5)
      .stroke({ width: 2.4, color: HULL_RIM, cap: 'round' });

    // [Z=4] Near-side paddle (or resting oar during lantern ritual) + IK near arm
    if (holdingLantern) {
      // Rest oar gently along gunwale during wish-lantern ritual
      gOver.moveTo(-18, -8).lineTo(26, -3).stroke({ width: 3.6, color: INK, cap: 'round' });
      gOver.moveTo(-18, -8).lineTo(26, -3).stroke({ width: 2.0, color: OAR_WOOD, cap: 'round' });
    } else if (rig.activeSide >= 0) {
      this.drawPaddleAboveWater(gOver, rig, roll);
    }

    const nearElbow = solveTwoBoneIK(pNearSh, nearHand, 14.2, 13.8, 1);
    this.drawArmAndHand(gOver, pNearSh, nearElbow, nearHand, true);

    // Choreographed held / kindling / lowering wish lantern
    if (holdingLantern) {
      const flicker = 0.92 + Math.sin(nowSec * 8) * 0.08;
      if (choreo.warmth > 0.05) {
        gOver.circle(pLantern.x, pLantern.y - 4, 16 * choreo.warmth).fill({
          color: lanHex,
          alpha: choreo.warmth * 0.22 * flicker,
        });
      }
      gOver
        .ellipse(pLantern.x, pLantern.y + 1.5, 6.8, 3.0)
        .fill(0x8a5b3b)
        .stroke({ width: 1.1, color: INK });
      gOver
        .roundRect(pLantern.x - 4.8, pLantern.y - 9.5, 9.6, 10.5, 2.2)
        .fill({ color: lanHex, alpha: 0.45 + choreo.warmth * 0.55 })
        .stroke({ width: 1.2, color: INK });
      if (choreo.warmth > 0.15) {
        gOver
          .circle(pLantern.x, pLantern.y - 4.2, 2.5 * choreo.warmth * flicker)
          .fill({ color: 0xfff8df, alpha: choreo.warmth * 0.95 });
      }
    }

    // [Z=5] Crisp waterline meniscus at oar entry
    if (!holdingLantern && rig.inWater && rig.waterHit) {
      const pw = projBoat3D(rig.waterHit, roll);
      gOver.ellipse(pw.x, pw.y, 6.4, 2.6).stroke({ width: 1.2, color: wakeHex, alpha: 0.78 });
    }
  }

  private drawPaddleUnderwater(g: Graphics, rig: PaddleRig3D, roll: number): void {
    if (!rig.waterHit) return;
    const pw = projBoat3D(rig.waterHit, roll);
    const pb = projBoat3D(rig.blade, roll);
    const bladeH = lerp(4.8, 1.5, rig.feather);
    g.moveTo(pw.x, pw.y).lineTo(pb.x, pb.y).stroke({ width: 2.8, color: 0x5c849a, alpha: 0.36 });
    g.ellipse(pb.x, pb.y, 10.2, bladeH).fill({ color: 0x6f8d9c, alpha: 0.36 });
  }

  private drawPaddleAboveWater(g: Graphics, rig: PaddleRig3D, roll: number): void {
    const pTop = projBoat3D(rig.h2, roll);
    const pEnd =
      rig.inWater && rig.waterHit ? projBoat3D(rig.waterHit, roll) : projBoat3D(rig.blade, roll);
    g.moveTo(pTop.x, pTop.y)
      .lineTo(pEnd.x, pEnd.y)
      .stroke({ width: 4.1, color: INK, cap: 'round' });
    g.moveTo(pTop.x, pTop.y)
      .lineTo(pEnd.x, pEnd.y)
      .stroke({ width: 2.2, color: OAR_WOOD, cap: 'round' });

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
      g.poly(pts, true).fill(OAR_WOOD).stroke({ width: 1.3, color: INK });
    }
  }

  private drawArmAndHand(g: Graphics, sh: Vec2, el: Vec2, hand: Vec2, isNear: boolean): void {
    g.moveTo(sh.x, sh.y)
      .lineTo(el.x, el.y)
      .lineTo(hand.x, hand.y)
      .stroke({ width: isNear ? 5.0 : 4.3, color: INK, cap: 'round', join: 'round' });
    g.moveTo(sh.x, sh.y)
      .lineTo(el.x, el.y)
      .stroke({ width: isNear ? 2.8 : 2.3, color: isNear ? SWEATER : SWEATER_FAR, cap: 'round' });
    g.moveTo(el.x, el.y)
      .lineTo(hand.x, hand.y)
      .stroke({ width: isNear ? 2.5 : 2.1, color: isNear ? CREAM : CREAM_FAR, cap: 'round' });
    g.circle(hand.x, hand.y, isNear ? 2.5 : 2.1)
      .fill(isNear ? CREAM : CREAM_FAR)
      .stroke({ width: 1.15, color: INK });
  }
}
