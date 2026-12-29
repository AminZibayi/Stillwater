import { type BoatSkin, type RowerCostume, getBoatSkin, getCostume } from '@/content/cosmetics';
import { type PondPalette, worldToIso } from '@/content/palettes';
import { clamp, lerp } from '@/core/math';
import type { CraftType } from '@/platform/persistence';
import type {
  BoatRenderScene,
  GunwaleFrogState,
  LaunchBoatState,
  PickupPoseState,
} from '@/render/boat/boatScene';
import { renderBowOverlays } from '@/render/boat/costumeRenderer';
import { renderQuietLaunch } from '@/render/boat/quietLaunchRenderer';
import { renderSkiff } from '@/render/boat/skiffRenderer';
import type { BoatSimulation } from '@/sim/physics/rowingSim';
import { Container, Graphics } from 'pixi.js';

/**
 * Hand-inked editorial boat & rower renderer supporting 7 unlockable Character Costumes,
 * 7 Rowboat Skiff Skins, Rig 2 spring cloth/hair secondary motion, and live Pier Wardrobe previews.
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

  private readonly scene: BoatRenderScene = {
    gUnder: this.gUnder,
    torsoGroup: this.torsoGroup,
    torsoGfx: this.torsoGfx,
    headGroup: this.headGroup,
    headGfx: this.headGfx,
    gOver: this.gOver,
    bowOverlay: this.bowOverlay,
    frogGroup: this.frogGroup,
    frogFallbackGfx: this.frogFallbackGfx,
    bowDragonflyGfx: this.bowDragonflyGfx,
    scarfWave: 0,
    clothLag: 0,
    clothVel: 0,
    clothNodes: [0, 0, 0],
    clothNodeVels: [0, 0, 0],
    prevLean: 0,
    propAngle: 0.45,
    pickupPose: { active: false, side: 'starboard', progress: 0 },
    bowDragonflyActive: false,
    gunwaleFrogState: 'hidden',
    gunwaleFrogT: 0,
    mooredBlend: 0,
    getActiveCraft: () => this.getActiveCraft(),
    getActiveBoatSkin: () => this.getActiveBoatSkin(),
  };

  private equippedCostumeId = 'classic_rower';
  private equippedSkinId = 'terracotta_skiff';
  private previewCostumeId: string | null = null;
  private previewSkinId: string | null = null;
  private activeCraft: CraftType = 'skiff';
  private previewCraft: CraftType | null = null;
  private lastRenderSec = -1;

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
    this.scene.pickupPose = { ...pose, progress: clamp(pose.progress, 0, 1) };
  }

  /** Triggers the stillness encounter: a mossy frog leaps in an arc onto the bow gunwale. */
  public triggerGunwaleFrog(): void {
    if (this.scene.gunwaleFrogState === 'hidden') {
      this.scene.gunwaleFrogState = 'leaping_in';
      this.scene.gunwaleFrogT = 0;
    } else if (this.scene.gunwaleFrogState === 'leaping_out') {
      this.scene.gunwaleFrogState = 'leaping_in';
      this.scene.gunwaleFrogT = clamp(1 - this.scene.gunwaleFrogT, 0, 1);
    }
  }

  /** Dismisses the perched gunwale frog, leaping gracefully back into the pond. */
  public dismissGunwaleFrog(): void {
    if (this.scene.gunwaleFrogState === 'perched') {
      this.scene.gunwaleFrogState = 'leaping_out';
      this.scene.gunwaleFrogT = 0;
    } else if (this.scene.gunwaleFrogState === 'leaping_in') {
      this.scene.gunwaleFrogState = 'leaping_out';
      this.scene.gunwaleFrogT = clamp(1 - this.scene.gunwaleFrogT, 0, 1);
    }
  }

  public getGunwaleFrogState(): GunwaleFrogState {
    return this.scene.gunwaleFrogState;
  }

  /** Toggles the shimmering azure dragonfly perched on the bow (Stamp 08 reward). */
  public setBowDragonfly(active: boolean): void {
    this.scene.bowDragonflyActive = active;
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

  /** Computes the accurate bow mooring attachment point in world-isometric coordinates. */
  public getBowAttachmentIsoPos(
    boat: BoatSimulation,
    pose?: { x: number; z: number },
  ): { x: number; y: number } {
    const rx = pose?.x ?? boat.x;
    const rz = pose?.z ?? boat.z;
    const iso = worldToIso(rx, rz);
    const waveBob = Math.sin(boat.bobPhase) * 1.45 + Math.sin(boat.bobPhase * 0.61 + 1.2) * 0.55;
    const originY = iso.y + waveBob + boat.heave * 0.42;

    // Bow stem tips mirror skiffRenderer / quietLaunchRenderer; the mooring ring sits just
    // inboard of and below the tip (the braided hemp loop on the default skiff).
    const hull = this.getActiveBoatSkin().hullStyle;
    let tipX = 44.0;
    let tipY = -13.4;
    if (this.getActiveCraft() === 'quiet_launch') {
      tipX = 48.5;
      tipY = -13.8;
    } else if (hull === 'willow_sprigs') {
      tipX = 45.0;
      tipY = -14.5;
    } else if (hull === 'brass_trim') {
      tipX = 44.5;
      tipY = -14.2;
    }
    const localBowX = tipX - 5.5;
    const localBowY = tipY + 5.2;

    const sx = localBowX * boat.facingVisual;
    const sy = localBowY;
    const rot = boat.pitch + boat.yawOffset * 0.13;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    return {
      x: iso.x + sx * cos - sy * sin,
      y: originY + sx * sin + sy * cos,
    };
  }

  public render(
    boat: BoatSimulation,
    palette: PondPalette,
    nowSec: number,
    lanternWarmth = 0,
    pose?: { x: number; z: number },
    moored = false,
  ): void {
    const dt = this.lastRenderSec >= 0 ? clamp(nowSec - this.lastRenderSec, 0, 0.1) : 0;
    this.lastRenderSec = nowSec;

    const targetMoored = moored ? 1 : 0;
    const moorRate = moored ? 2.4 : 4.5;
    this.scene.mooredBlend = lerp(
      this.scene.mooredBlend,
      targetMoored,
      dt > 0 ? Math.min(1, dt * moorRate) : 1,
    );
    if (this.scene.mooredBlend < 0.004) this.scene.mooredBlend = 0;
    else if (this.scene.mooredBlend > 0.996) this.scene.mooredBlend = 1;

    const costume = this.getActiveCostume();
    const rx = pose?.x ?? boat.x;
    const rz = pose?.z ?? boat.z;
    const iso = worldToIso(rx, rz);
    const waveBob = Math.sin(boat.bobPhase) * 1.45 + Math.sin(boat.bobPhase * 0.61 + 1.2) * 0.55;

    this.container.position.set(iso.x, iso.y + waveBob + boat.heave * 0.42);
    this.container.scale.set(boat.facingVisual, 1);
    this.container.rotation = boat.pitch + boat.yawOffset * 0.13;
    this.container.zIndex = Math.round(rz);

    this.gUnder.clear();
    this.torsoGfx.clear();
    this.headGfx.clear();
    this.gOver.clear();

    const speed = Math.hypot(boat.vx, boat.vz);
    this.scene.scarfWave = lerp(this.scene.scarfWave, clamp(speed / 65, 0.18, 1.35), 0.12);

    // Rig 2 3-node spring-damped secondary cloth & hair chain driven by velocity & stroke accel
    const leanRate = dt > 0.001 ? clamp((boat.torsoLean - this.scene.prevLean) / dt, -4, 4) : 0;
    this.scene.prevLean = boat.torsoLean;
    const targetLag = clamp(speed / 72 - leanRate * 0.22, -0.65, 1.45);
    const nodes = this.scene.clothNodes;
    const vels = this.scene.clothNodeVels;
    const springs: readonly [number, number][] = [
      [30, 6.2],
      [24, 5.4],
      [18, 4.6],
    ];
    for (let i = 0; i < 3; i++) {
      const target = i === 0 ? targetLag : nodes[i - 1];
      const [k, d] = springs[i];
      vels[i] += ((target - nodes[i]) * k - vels[i] * d) * dt;
      nodes[i] = clamp(nodes[i] + vels[i] * dt, -0.95, 1.85);
    }
    this.scene.clothLag = nodes[0];
    this.scene.clothVel = vels[0];

    if (this.getActiveCraft() === 'quiet_launch') {
      renderQuietLaunch(
        this.scene,
        boat as LaunchBoatState,
        costume,
        palette,
        nowSec,
        dt,
        lanternWarmth,
      );
    } else {
      renderSkiff(this.scene, boat, costume, palette, nowSec, lanternWarmth);
    }
    renderBowOverlays(this.scene, boat, nowSec, dt);
  }
}
