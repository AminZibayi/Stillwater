import { Container, Graphics } from 'pixi.js';
import { type BoatSkin, type RowerCostume, getBoatSkin, getCostume } from './cosmetics';
import type { CraftType } from './persistence';
import {
  type BoatSimulation,
  type PaddleRig3D,
  type Vec2,
  clamp,
  easeInOutCubic,
  lerp,
  projBoat3D,
  solveTwoBoneIK,
} from './rowing';
import { type PondPalette, rgbToHex, worldToIso } from './theme';

const INK = 0x10161b;
const CREAM = 0xeeece2;
const CREAM_FAR = 0xd9d6ca;

const LAUNCH_HULL = 0x5c2b20;
const LAUNCH_FOREDECK = 0x6b3326;
const LAUNCH_INTERIOR = 0x7d452e;
const LAUNCH_BENCH = 0x8e5237;
const LAUNCH_SEAM = 0x341711;
const LAUNCH_BRASS = 0xd8a852;
const LAUNCH_BRASS_DARK = 0x9e742d;
const LAUNCH_BRASS_LIGHT = 0xedd085;
const LAUNCH_OAR = 0xc8935d;

export interface PickupPoseState {
  active: boolean;
  side: 'port' | 'starboard';
  progress: number;
}

export type GunwaleFrogState = 'hidden' | 'leaping_in' | 'perched' | 'leaping_out';

type LaunchBoatState = BoatSimulation & {
  motorThrottle?: number;
  rudderAngle?: number;
};

/** Evaluates a quadratic Bezier curve at parameter t in [0, 1]. */
function evalQuad(p0: number, cp: number, p2: number, t: number): number {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * cp + t * t * p2;
}

/**
 * Hand-inked editorial boat & rower renderer supporting 7 unlockable Character Costumes,
 * 7 Rowboat Skiff Skins, velocity-trailing scarves/sprigs, and live Pier Wardrobe previews.
 */
export class BoatRenderer {
  public readonly container = new Container();
  private readonly gUnder = new Graphics();
  private readonly torsoGroup = new Container();
  private readonly torsoGfx = new Graphics();
  private readonly headGroup = new Container();
  private readonly headGfx = new Graphics();
  private readonly gOver = new Graphics();
  private readonly bowOverlay = new Container();
  private readonly frogGroup = new Container();
  private readonly frogFallbackGfx = new Graphics();
  private readonly bowDragonflyGfx = new Graphics();

  private equippedCostumeId = 'classic_rower';
  private equippedSkinId = 'terracotta_skiff';
  private previewCostumeId: string | null = null;
  private previewSkinId: string | null = null;
  private activeCraft: CraftType = 'skiff';
  private previewCraft: CraftType | null = null;
  private scarfWave = 0;
  private propAngle = 0.45;
  private lastRenderSec = -1;
  private pickupPose: PickupPoseState = { active: false, side: 'starboard', progress: 0 };
  private bowDragonflyActive = false;
  private gunwaleFrogState: GunwaleFrogState = 'hidden';
  private gunwaleFrogT = 0;

  constructor() {
    this.torsoGroup.addChild(this.torsoGfx);
    this.torsoGroup.addChild(this.headGroup);
    this.headGroup.addChild(this.headGfx);

    this.frogGroup.visible = false;
    this.frogGroup.addChild(this.frogFallbackGfx);
    this.bowOverlay.addChild(this.frogGroup);
    this.bowOverlay.addChild(this.bowDragonflyGfx);

    this.container.addChild(this.gUnder);
    this.container.addChild(this.torsoGroup);
    this.container.addChild(this.gOver);
    this.container.addChild(this.bowOverlay);
  }

  public setCosmetics(costumeId: string, skinId: string): void {
    this.equippedCostumeId = costumeId;
    this.equippedSkinId = skinId;
  }

  public setPreviewCosmetics(costumeId: string | null, skinId: string | null): void {
    if (costumeId !== null) this.previewCostumeId = costumeId;
    if (skinId !== null) this.previewSkinId = skinId;
  }

  public clearPreviewCosmetics(): void {
    this.previewCostumeId = null;
    this.previewSkinId = null;
    this.previewCraft = null;
  }

  public setCraft(craft: CraftType): void {
    this.activeCraft = craft;
  }

  public setPreviewCraft(craft: CraftType | null): void {
    this.previewCraft = craft;
  }

  public setPickupPose(pose: PickupPoseState): void {
    this.pickupPose = { ...pose, progress: clamp(pose.progress, 0, 1) };
  }

  /** Triggers the stillness encounter: a mossy frog leaps in an arc onto the bow gunwale. */
  public triggerGunwaleFrog(): void {
    if (this.gunwaleFrogState === 'hidden') {
      this.gunwaleFrogState = 'leaping_in';
      this.gunwaleFrogT = 0;
    } else if (this.gunwaleFrogState === 'leaping_out') {
      this.gunwaleFrogState = 'leaping_in';
      this.gunwaleFrogT = clamp(1 - this.gunwaleFrogT, 0, 1);
    }
  }

  /** Dismisses the perched gunwale frog, leaping gracefully back into the pond. */
  public dismissGunwaleFrog(): void {
    if (this.gunwaleFrogState === 'perched') {
      this.gunwaleFrogState = 'leaping_out';
      this.gunwaleFrogT = 0;
    } else if (this.gunwaleFrogState === 'leaping_in') {
      this.gunwaleFrogState = 'leaping_out';
      this.gunwaleFrogT = clamp(1 - this.gunwaleFrogT, 0, 1);
    }
  }

  public getGunwaleFrogState(): GunwaleFrogState {
    return this.gunwaleFrogState;
  }

  /** Toggles the shimmering azure dragonfly perched on the bow (Stamp 08 reward). */
  public setBowDragonfly(active: boolean): void {
    this.bowDragonflyActive = active;
  }

  /**
   * Three-beat organic gunwale pickup kinematics:
   *  - 0.00..0.38: gentle lean & dip down to the waterline
   *  - 0.38..0.56: soft grasp & vertical lift with the bottle
   *  - 0.56..1.00: cradle softly toward the rower's lap/chest and settle back
   */
  private getPickupKinematics(): {
    reachWeight: number;
    handTarget: { x: number; y: number; z: number };
    leanBias: number;
    twistBias: number;
    rollBias: number;
    headBias: number;
    hipShiftY: number;
  } {
    if (!this.pickupPose.active) {
      return {
        reachWeight: 0,
        handTarget: { x: 10, y: 0, z: 10 },
        leanBias: 0,
        twistBias: 0,
        rollBias: 0,
        headBias: 0,
        hipShiftY: 0,
      };
    }
    const p = clamp(this.pickupPose.progress, 0, 1);
    const s = this.pickupPose.side === 'starboard' ? 1 : -1;

    let reachWeight: number;
    let handTarget: { x: number; y: number; z: number };

    if (p < 0.38) {
      const u = easeInOutCubic(p / 0.38);
      reachWeight = u;
      // Dip smoothly outward and down toward the waterline
      handTarget = {
        x: lerp(10, 14, u),
        y: s * lerp(9, 17.5, u),
        z: lerp(10, -1.5, u),
      };
    } else if (p < 0.56) {
      const u = easeInOutCubic((p - 0.38) / 0.18);
      reachWeight = 1;
      // Soft grasp & lift bottle clear of the surface
      handTarget = {
        x: lerp(14, 12, u),
        y: s * lerp(17.5, 13.5, u),
        z: lerp(-1.5, 6.5, u),
      };
    } else {
      const u = easeInOutCubic((p - 0.56) / 0.44);
      reachWeight = 1 - u;
      // Cradle gently inward toward chest/lap while returning to neutral posture
      handTarget = {
        x: lerp(12, 8, u),
        y: s * lerp(13.5, 5, u),
        z: lerp(6.5, 13.5, u),
      };
    }

    return {
      reachWeight,
      handTarget,
      leanBias: 0.22 * reachWeight,
      twistBias: s * 0.2 * reachWeight,
      rollBias: s * 0.042 * reachWeight,
      headBias: s * 0.14 * reachWeight,
      hipShiftY: s * 1.9 * reachWeight,
    };
  }

  public getActiveCraft(): CraftType {
    return this.previewCraft ?? this.activeCraft;
  }

  public getActiveBoatSkin(): BoatSkin {
    return getBoatSkin(this.previewSkinId ?? this.equippedSkinId);
  }

  public getActiveCostume(): RowerCostume {
    return getCostume(this.previewCostumeId ?? this.equippedCostumeId);
  }

  public render(
    boat: BoatSimulation,
    palette: PondPalette,
    nowSec: number,
    lanternWarmth = 0,
  ): void {
    const dt = this.lastRenderSec >= 0 ? clamp(nowSec - this.lastRenderSec, 0, 0.1) : 0;
    this.lastRenderSec = nowSec;

    const costume = this.getActiveCostume();
    const iso = worldToIso(boat.x, boat.z);
    const waveBob = Math.sin(boat.bobPhase) * 1.45 + Math.sin(boat.bobPhase * 0.61 + 1.2) * 0.55;

    this.container.position.set(iso.x, iso.y + waveBob + boat.heave * 0.42);
    this.container.scale.set(boat.facingVisual, 1);
    this.container.rotation = boat.pitch + boat.yawOffset * 0.13;
    this.container.zIndex = Math.round(boat.z);

    this.gUnder.clear();
    this.torsoGfx.clear();
    this.headGfx.clear();
    this.gOver.clear();

    const speed = Math.hypot(boat.vx, boat.vz);
    this.scarfWave = lerp(this.scarfWave, clamp(speed / 65, 0.15, 1.35), 0.12);

    if (this.getActiveCraft() === 'quiet_launch') {
      this.renderQuietLaunch(boat as LaunchBoatState, costume, palette, nowSec, dt, lanternWarmth);
    } else {
      this.renderSkiff(boat, costume, palette, nowSec, lanternWarmth);
    }
    this.renderBowOverlays(boat, nowSec, dt);
  }

  private renderSkiff(
    boat: BoatSimulation,
    costume: RowerCostume,
    palette: PondPalette,
    nowSec: number,
    lanternWarmth: number,
  ): void {
    const skin = this.getActiveBoatSkin();
    const gUnder = this.gUnder;
    const gTorso = this.torsoGfx;
    const gHead = this.headGfx;
    const gOver = this.gOver;

    const rig = boat.rig;
    const choreo = boat.lanternChoreo;
    const holdingLantern = choreo.stage !== 'idle';
    const pickupKin = this.getPickupKinematics();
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
      const sway = Math.sin(nowSec * 2.6) * 2.2 * this.scarfWave;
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
    if (!holdingLantern && rig.inWater) this.drawPaddleUnderwater(gUnder, rig, roll);
    if (!holdingLantern && rig.activeSide < 0) {
      this.drawPaddleAboveWater(gUnder, rig, roll, skin.palette.oar);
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
    const pH1 = holdingLantern
      ? { x: pLantern.x - 4, y: pLantern.y + 2 }
      : projBoat3D(rig.h1, roll);
    const pH2 = holdingLantern
      ? { x: pLantern.x + 4, y: pLantern.y + 1 }
      : projBoat3D(rig.h2, roll);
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
    this.drawArmAndHand(gUnder, pFarSh, farElbow, farHand, false, costume);

    // Rower torso & costume details
    this.torsoGroup.position.set(pHip.x, pHip.y + pickupKin.hipShiftY);
    this.torsoGroup.rotation = lean * 0.86;
    const dropOffset = boat.shoulderDrop * 0.6;
    this.drawCostumeTorso(gTorso, costume, twist, dropOffset, nowSec, choreo.warmth, lanHex);

    // Head & costume headwear
    this.headGroup.position.set(1.4 + boat.headGaze * 3.4, -32.2 + dropOffset + boat.headBob * 0.4);
    this.headGroup.rotation = -lean * 0.28 + boat.headGaze * 0.36 + pickupKin.headBias;
    this.drawCostumeHead(gHead, costume, nowSec);

    // [Z=3] Outer skiff hull + skin geometry details
    this.drawBoatOuterHull(
      gOver,
      skin,
      sternX,
      sternY,
      bowX,
      bowY,
      nearMidY,
      midRollY,
      nowSec,
      lanHex,
    );

    // [Z=4] Near-side paddle (or resting oar during lantern ritual) + IK near arm
    if (holdingLantern) {
      gOver.moveTo(-18, -8).lineTo(26, -3).stroke({ width: 3.6, color: INK, cap: 'round' });
      gOver
        .moveTo(-18, -8)
        .lineTo(26, -3)
        .stroke({ width: 2.0, color: skin.palette.oar, cap: 'round' });
    } else if (rig.activeSide >= 0) {
      this.drawPaddleAboveWater(gOver, rig, roll, skin.palette.oar);
    }

    const nearElbow = solveTwoBoneIK(pNearSh, nearHand, 14.2, 13.8, 1);
    this.drawArmAndHand(gOver, pNearSh, nearElbow, nearHand, true, costume);

    // Choreographed held / kindling / lowering wish lantern
    if (holdingLantern) {
      this.drawHeldLantern(gOver, pLantern, choreo.warmth, lanHex, nowSec);
    }

    // [Z=5] Crisp waterline meniscus at oar entry
    if (!holdingLantern && rig.inWater && rig.waterHit) {
      const pw = projBoat3D(rig.waterHit, roll);
      gOver.ellipse(pw.x, pw.y, 6.4, 2.6).stroke({ width: 1.2, color: wakeHex, alpha: 0.78 });
    }
  }

  private renderQuietLaunch(
    boat: LaunchBoatState,
    costume: RowerCostume,
    palette: PondPalette,
    nowSec: number,
    dt: number,
    lanternWarmth: number,
  ): void {
    const gUnder = this.gUnder;
    const gTorso = this.torsoGfx;
    const gHead = this.headGfx;
    const gOver = this.gOver;

    const choreo = boat.lanternChoreo;
    const holdingLantern = choreo.stage !== 'idle';
    const pickupKin = this.getPickupKinematics();
    const roll = boat.roll + pickupKin.rollBias;
    const midRollY = roll * 40;
    const speed = Math.hypot(boat.vx, boat.vz);
    const motorThrottle = boat.motorThrottle ?? 0;
    const rudderAngle = boat.rudderAngle ?? 0;

    if (motorThrottle > 0.08) {
      this.propAngle += dt * (6 + motorThrottle * 24);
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
        .quadraticCurveTo(
          12,
          5.2 - wakeAlpha * 1.2,
          sternX - wakeTrail * 0.85,
          3.8 - wakeAlpha * 2.4,
        )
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
      const a = this.propAngle + offset;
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
    gUnder
      .moveTo(-24, oarAftY)
      .lineTo(15, oarFwdY)
      .stroke({ width: 3.4, color: INK, cap: 'round' });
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

    const pTillerBase = projBoat3D({ x: motorX + 1.8, y: 0, z: 13.2 }, roll);
    const pTillerGrip = projBoat3D(
      {
        x: -25 + Math.abs(rudderAngle) * 1.2,
        y: 5.0 + rudderAngle * 6.5,
        z: 15.2,
      },
      roll,
    );
    const pFwdRest = projBoat3D({ x: 10.5, y: -3.0, z: 9.5 }, roll);

    const pLantern = projBoat3D(choreo.localPos, roll);
    const baseNearHand = holdingLantern ? { x: pLantern.x - 4, y: pLantern.y + 2 } : pTillerGrip;
    const reachHand = projBoat3D(pickupKin.handTarget, roll);
    const nearHand = holdingLantern
      ? baseNearHand
      : {
          x: lerp(baseNearHand.x, reachHand.x, pickupKin.reachWeight),
          y: lerp(baseNearHand.y, reachHand.y, pickupKin.reachWeight),
        };
    const farHand = holdingLantern ? { x: pLantern.x + 4, y: pLantern.y + 1 } : pFwdRest;

    const farElbow = solveTwoBoneIK(pFarSh, farHand, 14.2, 13.8, 1);
    this.drawArmAndHand(gUnder, pFarSh, farElbow, farHand, false, costume);

    // Rower torso & costume details (all 7 Character Costumes supported identically)
    this.torsoGroup.position.set(pHip.x, pHip.y + pickupKin.hipShiftY);
    this.torsoGroup.rotation = lean * 0.86;
    const dropOffset = boat.shoulderDrop * 0.6;
    this.drawCostumeTorso(gTorso, costume, twist, dropOffset, nowSec, choreo.warmth, lanHex);

    // Head & costume headwear
    this.headGroup.position.set(1.4 + boat.headGaze * 3.4, -32.2 + dropOffset + boat.headBob * 0.4);
    this.headGroup.rotation = -lean * 0.28 + boat.headGaze * 0.36 + pickupKin.headBias;
    this.drawCostumeHead(gHead, costume, nowSec);

    // [Z=3] Outer mahogany hull, squared transom, varnished foredeck & brass trim
    this.drawQuietLaunchHull(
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

    const nearElbow = solveTwoBoneIK(pNearSh, nearHand, 14.2, 13.8, holdingLantern ? 1 : -1);
    this.drawArmAndHand(gOver, pNearSh, nearElbow, nearHand, true, costume);

    if (holdingLantern) {
      this.drawHeldLantern(gOver, pLantern, choreo.warmth, lanHex, nowSec);
    }
  }

  private drawQuietLaunchHull(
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

  private drawHeldLantern(
    gOver: Graphics,
    pLantern: Vec2,
    warmth: number,
    lanHex: number,
    nowSec: number,
  ): void {
    const flicker = 0.92 + Math.sin(nowSec * 8) * 0.08;
    if (warmth > 0.05) {
      gOver.circle(pLantern.x, pLantern.y - 4, 16 * warmth).fill({
        color: lanHex,
        alpha: warmth * 0.22 * flicker,
      });
    }
    gOver
      .ellipse(pLantern.x, pLantern.y + 1.5, 6.8, 3.0)
      .fill(0x8a5b3b)
      .stroke({ width: 1.1, color: INK });
    gOver
      .roundRect(pLantern.x - 4.8, pLantern.y - 9.5, 9.6, 10.5, 2.2)
      .fill({ color: lanHex, alpha: 0.45 + warmth * 0.55 })
      .stroke({ width: 1.2, color: INK });
    if (warmth > 0.15) {
      gOver
        .circle(pLantern.x, pLantern.y - 4.2, 2.5 * warmth * flicker)
        .fill({ color: 0xfff8df, alpha: warmth * 0.95 });
    }
  }

  private drawCostumeTorso(
    gTorso: Graphics,
    costume: RowerCostume,
    twist: number,
    dropOffset: number,
    nowSec: number,
    warmth: number,
    lanHex: number,
  ): void {
    const torsoW =
      (costume.torsoStyle === 'wide_mantle' ? 11.4 : 10.2) - Math.abs(Math.sin(twist)) * 1.2;

    // Velocity-trailing scarf behind Lantern Keeper
    if (costume.torsoStyle === 'capelet_scarf') {
      const flutter = Math.sin(nowSec * 4.5) * 1.8 * this.scarfWave;
      const tailLen = 11 + 8 * this.scarfWave;
      gTorso
        .moveTo(-torsoW * 0.55, -21 + dropOffset)
        .quadraticCurveTo(
          -torsoW * 0.55 - tailLen * 0.55,
          -18 + dropOffset + flutter,
          -torsoW * 0.55 - tailLen,
          -14 + dropOffset - flutter * 0.6,
        )
        .stroke({ width: 4.0, color: INK, cap: 'round' });
      gTorso
        .moveTo(-torsoW * 0.55, -21 + dropOffset)
        .quadraticCurveTo(
          -torsoW * 0.55 - tailLen * 0.55,
          -18 + dropOffset + flutter,
          -torsoW * 0.55 - tailLen,
          -14 + dropOffset - flutter * 0.6,
        )
        .stroke({ width: 2.3, color: costume.palette.accent, cap: 'round' });
    }

    // Main torso silhouette
    gTorso
      .moveTo(-torsoW * 0.88, 2)
      .quadraticCurveTo(-torsoW * 1.08, -12 + dropOffset * 0.4, -torsoW * 0.68, -23.5 + dropOffset)
      .quadraticCurveTo(0, -27 + dropOffset, torsoW * 0.74, -23.5 + dropOffset)
      .quadraticCurveTo(torsoW * 1.08, -12 + dropOffset * 0.4, torsoW * 0.84, 2)
      .closePath()
      .fill(costume.palette.torso)
      .stroke({ width: 1.55, color: INK });

    if (costume.torsoStyle === 'storm_collar') {
      gTorso
        .roundRect(-torsoW * 0.72, -25.5 + dropOffset, torsoW * 1.44, 5.5, 2)
        .fill(costume.palette.accent)
        .stroke({ width: 1.2, color: INK });
    } else if (costume.torsoStyle === 'field_vest' || costume.torsoStyle === 'open_vest') {
      gTorso
        .moveTo(0, -24 + dropOffset)
        .lineTo(0, 1)
        .stroke({ width: 1.1, color: INK, alpha: 0.65 });
      if (costume.torsoStyle === 'field_vest') {
        gTorso
          .roundRect(-torsoW * 0.62, -10 + dropOffset * 0.3, 4.8, 5, 1)
          .fill(costume.palette.accent)
          .stroke({ width: 0.9, color: INK });
      }
    } else if (costume.torsoStyle === 'capelet_scarf') {
      gTorso
        .moveTo(-torsoW * 0.95, -13 + dropOffset * 0.4)
        .quadraticCurveTo(0, -10 + dropOffset * 0.4, torsoW * 0.95, -13 + dropOffset * 0.4)
        .stroke({ width: 1.8, color: costume.palette.accent, cap: 'round' });
    } else if (costume.torsoStyle === 'knit_cowl') {
      gTorso
        .ellipse(0, -22.5 + dropOffset, torsoW * 0.76, 4.2)
        .fill(costume.palette.accent)
        .stroke({ width: 1.2, color: INK });
    } else if (costume.torsoStyle === 'wide_mantle' && costume.nightRimBoost) {
      gTorso
        .moveTo(torsoW * 0.68, -22 + dropOffset)
        .quadraticCurveTo(torsoW * 1.02, -11 + dropOffset * 0.4, torsoW * 0.78, 1)
        .stroke({ width: 1.8, color: costume.palette.accent, alpha: 0.7, cap: 'round' });
    }

    if (warmth > 0.08) {
      gTorso
        .moveTo(torsoW * 0.42, -22 + dropOffset)
        .quadraticCurveTo(torsoW * 0.92, -12 + dropOffset * 0.4, torsoW * 0.64, -1)
        .stroke({ width: 2.0, color: lanHex, alpha: warmth * 0.45, cap: 'round' });
    }
  }

  private drawCostumeHead(gHead: Graphics, costume: RowerCostume, nowSec: number): void {
    gHead.circle(0, 0, 8.3).fill(CREAM).stroke({ width: 1.55, color: INK });

    switch (costume.headStyle) {
      case 'rain_hood': {
        gHead
          .arc(0, 0, 9.2, Math.PI * 0.72, Math.PI * 2.08)
          .lineTo(10.5, -3.5)
          .quadraticCurveTo(0, -11.5, -9.2, 2.5)
          .closePath()
          .fill(costume.palette.hat ?? costume.palette.torso)
          .stroke({ width: 1.4, color: INK, join: 'round' });
        break;
      }
      case 'straw_hat': {
        gHead
          .ellipse(0, -5.2, 14.5, 4.2)
          .fill(costume.palette.hat ?? 0xe6d3a3)
          .stroke({ width: 1.35, color: INK });
        gHead
          .arc(0, -5.4, 7.6, Math.PI, 0)
          .closePath()
          .fill(costume.palette.hat ?? 0xe6d3a3)
          .stroke({ width: 1.25, color: INK });
        gHead
          .rect(-7.4, -7.2, 14.8, 2.2)
          .fill(costume.palette.hatAccent ?? 0x5a7d5e)
          .stroke({ width: 0.9, color: INK });
        break;
      }
      case 'ribbed_beanie': {
        gHead
          .arc(0, -2.5, 8.6, Math.PI, 0)
          .closePath()
          .fill(costume.palette.hat ?? 0xb5583b)
          .stroke({ width: 1.3, color: INK });
        gHead
          .roundRect(-8.8, -4.6, 17.6, 3.8, 1.8)
          .fill(costume.palette.hatAccent ?? 0xe8dfce)
          .stroke({ width: 1.1, color: INK });
        gHead
          .circle(-0.5, -11.2, 2.4)
          .fill(costume.palette.hatAccent ?? 0xe8dfce)
          .stroke({ width: 1.0, color: INK });
        break;
      }
      case 'lotus_blossom': {
        const pulse = 1 + Math.sin(nowSec * 2.2) * 0.05;
        const bx = -5.8;
        const by = -4.2;
        for (const a of [-0.6, 0, 0.6]) {
          gHead
            .ellipse(bx + Math.cos(a - 1.2) * 2.6 * pulse, by + Math.sin(a - 1.2) * 2.6, 2.6, 1.5)
            .fill(costume.palette.hat ?? 0xe8b4bc)
            .stroke({ width: 0.85, color: INK });
        }
        gHead.circle(bx, by, 1.4).fill(costume.palette.hatAccent ?? 0xf0cb68);
        break;
      }
      default:
        break;
    }
  }

  private drawBoatOuterHull(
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

  private drawPaddleUnderwater(g: Graphics, rig: PaddleRig3D, roll: number): void {
    if (!rig.waterHit) return;
    const pw = projBoat3D(rig.waterHit, roll);
    const pb = projBoat3D(rig.blade, roll);
    const bladeH = lerp(4.8, 1.5, rig.feather);
    g.moveTo(pw.x, pw.y).lineTo(pb.x, pb.y).stroke({ width: 2.8, color: 0x5c849a, alpha: 0.36 });
    g.ellipse(pb.x, pb.y, 10.2, bladeH).fill({ color: 0x6f8d9c, alpha: 0.36 });
  }

  private drawPaddleAboveWater(
    g: Graphics,
    rig: PaddleRig3D,
    roll: number,
    oarColor: number,
  ): void {
    const pTop = projBoat3D(rig.h2, roll);
    const pEnd =
      rig.inWater && rig.waterHit ? projBoat3D(rig.waterHit, roll) : projBoat3D(rig.blade, roll);
    g.moveTo(pTop.x, pTop.y)
      .lineTo(pEnd.x, pEnd.y)
      .stroke({ width: 4.1, color: INK, cap: 'round' });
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

  private drawArmAndHand(
    g: Graphics,
    sh: Vec2,
    el: Vec2,
    hand: Vec2,
    isNear: boolean,
    costume: RowerCostume,
  ): void {
    const sleeveColor = isNear ? costume.palette.torso : costume.palette.torsoFar;
    const cuffColor = isNear ? CREAM : CREAM_FAR;
    g.moveTo(sh.x, sh.y)
      .lineTo(el.x, el.y)
      .lineTo(hand.x, hand.y)
      .stroke({ width: isNear ? 5.0 : 4.3, color: INK, cap: 'round', join: 'round' });
    g.moveTo(sh.x, sh.y)
      .lineTo(el.x, el.y)
      .stroke({ width: isNear ? 2.8 : 2.3, color: sleeveColor, cap: 'round' });
    g.moveTo(el.x, el.y)
      .lineTo(hand.x, hand.y)
      .stroke({ width: isNear ? 2.5 : 2.1, color: cuffColor, cap: 'round' });
    g.circle(hand.x, hand.y, isNear ? 2.5 : 2.1)
      .fill(cuffColor)
      .stroke({ width: 1.15, color: INK });
  }

  private renderBowOverlays(boat: BoatSimulation, nowSec: number, dt: number): void {
    const isLaunch = this.getActiveCraft() === 'quiet_launch';
    const skin = this.getActiveBoatSkin();
    const isBirch = !isLaunch && skin.hullStyle === 'birchbark';
    const isBarge = !isLaunch && skin.hullStyle === 'lotus_barge';
    const rollShift = boat.roll * 14;

    const bowX = isLaunch ? 46 : isBirch ? 46 : 43;
    const bowY = (isLaunch ? -10.2 : isBirch ? -14.2 : isBarge ? -11.2 : -10.2) + rollShift * 0.35;

    // 1. Gunwale frog stillness encounter (leaping arc in/out + breathing/blinking perch)
    if (this.gunwaleFrogState === 'leaping_in') {
      this.gunwaleFrogT = Math.min(1, this.gunwaleFrogT + dt / 0.55);
      if (this.gunwaleFrogT >= 1) {
        this.gunwaleFrogState = 'perched';
        this.gunwaleFrogT = 0;
      }
    } else if (this.gunwaleFrogState === 'leaping_out') {
      this.gunwaleFrogT = Math.min(1, this.gunwaleFrogT + dt / 0.55);
      if (this.gunwaleFrogT >= 1) {
        this.gunwaleFrogState = 'hidden';
        this.gunwaleFrogT = 0;
      }
    }

    const gFrog = this.frogFallbackGfx;
    gFrog.clear();
    if (this.gunwaleFrogState === 'hidden') {
      this.frogGroup.visible = false;
    } else {
      this.frogGroup.visible = true;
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

      if (this.gunwaleFrogState === 'leaping_in') {
        const p = easeInOutCubic(this.gunwaleFrogT);
        const air = Math.sin(p * Math.PI);
        fx = lerp(waterX, perchX, p);
        fy = lerp(waterY, perchY, p) - air * 24;
        rot = -0.35 * Math.cos(p * Math.PI);
        stretchX = 1 + air * 0.16;
        stretchY = 1 - air * 0.12;
        frogAlpha = clamp(p * 3, 0, 1);
        leapExtend = air;
      } else if (this.gunwaleFrogState === 'leaping_out') {
        const p = easeInOutCubic(this.gunwaleFrogT);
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

      this.frogGroup.position.set(fx, fy);
      this.frogGroup.rotation = rot;
      this.frogGroup.scale.set(stretchX, stretchY);
      this.frogGroup.alpha = frogAlpha;

      const isPerched = this.gunwaleFrogState === 'perched';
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
    const gFly = this.bowDragonflyGfx;
    gFly.clear();
    if (this.bowDragonflyActive) {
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
}
