import type { ShrineActType } from '@/content/biomes';
import {
  ISO_SQUASH,
  type PondPalette,
  type TimeOfDay,
  type WeatherMode,
  getDaylightFactor,
  rgbToHex,
  worldToIso,
} from '@/content/palettes';
import { clamp } from '@/core/math';
import { createRadialGlowTexture } from '@/render/textures';
import { SILENT_OAR_SILVER, lerpHexColor } from '@/render/vfx/color';
import { DaytimePetalsLayer } from '@/render/vfx/daytimePetals';
import { EddySystem } from '@/render/vfx/eddies';
import {
  type FireflyAnchor,
  FireflySystem,
  type SmartGuidanceTarget,
} from '@/render/vfx/fireflies';
import { LanternGlowSystem } from '@/render/vfx/lanternGlow';
import { RippleSystem, type SoftWaterRingOptions } from '@/render/vfx/ripples';
import {
  ScenarioSpotlightSystem,
  type SpotlightRenderInput,
} from '@/render/vfx/scenarioSpotlights';
import { StampReflectionSystem } from '@/render/vfx/stampReflection';
import { type WakeSample, WakeSystem } from '@/render/vfx/wake';
import { WeatherSystem } from '@/render/vfx/weather';
import type { IslandObstacle } from '@/sim/physics/rowingSim';
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';

interface WaterBloom {
  sprite: Sprite;
  x: number;
  z: number;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  maxAlpha: number;
}

/**
 * Quiet, editorial fluid VFX engine orchestrating the modular render/vfx systems:
 * - Delicate tapering curved crescent wake ripples (WakeSystem)
 * - Tiny logarithmic spiral vortex right at oar entry (EddySystem)
 * - 34 autonomous world-space fireflies anchored to shrines, reeds, willows, and banks (FireflySystem)
 * - Two-layer rain, breeze and mist atmosphere (WeatherSystem)
 * - Ritual ribbons, glows and the diegetic headphone cue (LanternGlowSystem)
 */
export class PondVfx {
  public readonly shimmerLayer = new Container();
  public readonly underLayer = new Container();
  public readonly overLayer = new Container();
  public readonly screenRainLayer = new Container();
  public readonly screenMoteLayer = new Container();
  public readonly wake: WakeSample[];

  private readonly shimmerGfx = new Graphics();
  private readonly underGfx = new Graphics();
  private readonly underMistLayer = new Container();
  private readonly fireflyReflectGfx = new Graphics();
  private readonly waterStampGfx = new Graphics();
  private readonly waterStampLayer = new Container();
  private readonly overGfx = new Graphics();
  private readonly overMistLayer = new Container();
  private readonly convergenceLayer = new Container();
  private readonly fireflyHaloLayer = new Container();
  private readonly fireflyBodyGfx = new Graphics();
  private readonly glowTex: Texture;

  private readonly ripples = new RippleSystem();
  private readonly eddies = new EddySystem();
  private readonly daytimePetals = new DaytimePetalsLayer();
  private readonly wakeSystem = new WakeSystem();
  private readonly stamps: StampReflectionSystem;
  private readonly fireflies: FireflySystem;
  private readonly lanternGlow: LanternGlowSystem;
  private readonly weather: WeatherSystem;
  private readonly spotlight: ScenarioSpotlightSystem;
  private readonly blooms: WaterBloom[] = [];
  private currentSilentGlideAlpha = 0;
  private pendingBellMotes: { x: number; z: number } | null = null;

  constructor() {
    this.shimmerLayer.addChild(this.shimmerGfx);
    this.underLayer.addChild(this.underMistLayer, this.underGfx, this.fireflyReflectGfx);
    this.underLayer.addChild(this.waterStampGfx, this.waterStampLayer);
    this.overLayer.addChild(
      this.overMistLayer,
      this.overGfx,
      this.convergenceLayer,
      this.fireflyHaloLayer,
      this.fireflyBodyGfx,
    );

    // True continuous exponential-falloff radial glow texture (zero banding!)
    this.glowTex = createRadialGlowTexture(48);
    this.wake = this.wakeSystem.samples;

    this.spotlight = new ScenarioSpotlightSystem(this.glowTex);
    this.underLayer.addChild(this.spotlight.underLayer);
    this.overLayer.addChild(this.spotlight.overLayer);

    this.stamps = new StampReflectionSystem(this.glowTex, this.waterStampLayer, this.waterStampGfx);
    this.fireflies = new FireflySystem(
      this.glowTex,
      this.fireflyHaloLayer,
      this.fireflyBodyGfx,
      this.fireflyReflectGfx,
    );
    this.weather = new WeatherSystem({
      glowTex: this.glowTex,
      underMistLayer: this.underMistLayer,
      overMistLayer: this.overMistLayer,
      screenRainLayer: this.screenRainLayer,
    });
    this.lanternGlow = new LanternGlowSystem({
      glowTex: this.glowTex,
      convergenceLayer: this.convergenceLayer,
      screenMoteLayer: this.screenMoteLayer,
      waterStampLayer: this.waterStampLayer,
      ripples: this.ripples,
      eddies: this.eddies,
    });
  }

  public spawnRipple(
    x: number,
    z: number,
    maxR = 42,
    maxAge = 1.6,
    width = 1.15,
    alpha = 0.62,
    colorOverride?: number,
  ): void {
    this.ripples.spawnRipple(x, z, maxR, maxAge, width, alpha, colorOverride);
  }

  /**
   * Purely non-verbal shrine inspection feedback (zero text): a crisp hollow
   * silver-gold ripple pair for `acoustic`, a warm amber ember flicker for
   * `offering`, and a slow glass-calm settling mirror ring for `stillness`.
   */
  public spawnShrineInspectionCue(
    shrineAct: ShrineActType,
    x: number,
    z: number,
    _glowHex: number,
  ): void {
    if (shrineAct === 'acoustic') {
      this.ripples.spawnSoftWaterRing(x, z, {
        startRadius: 14,
        endRadius: 64,
        duration: 1.1,
        maxAlpha: 0.4,
        color: 0xd8cdb2,
        width: 1.1,
      });
      this.ripples.spawnSoftWaterRing(x, z, {
        startRadius: 14,
        endRadius: 48,
        duration: 0.9,
        maxAlpha: 0.28,
        color: 0xd8cdb2,
        width: 0.9,
        delay: 0.18,
      });
    } else if (shrineAct === 'offering') {
      this.ripples.spawnRipple(x, z, 30, 1.05, 1.0, 0.5, 0xe8b070);
      this.ripples.spawnSoftWaterRing(x, z, {
        startRadius: 10,
        endRadius: 34,
        duration: 1.0,
        maxAlpha: 0.34,
        color: 0xe8b070,
        width: 0.9,
      });
    } else {
      this.ripples.spawnSoftWaterRing(x, z, {
        startRadius: 16,
        endRadius: 52,
        duration: 1.6,
        maxAlpha: 0.42,
        color: 0xcfe0dc,
        width: 1.2,
      });
    }
  }

  /** Adds a stamp-shaped golden reflection beneath the boat, then hands it to the HUD. */
  public spawnWaterStampReflection(
    id: string,
    assetPath: string | null | undefined,
    wx: number,
    wz: number,
    tint: number,
    onHandoff: (wx: number, wz: number) => void,
  ): void {
    this.stamps.spawn(id, assetPath, wx, wz, tint, onHandoff);
  }

  public spawnWaterHeadphoneCue(wx: number, wz: number, label: string, tint = 0xf4d896): void {
    this.lanternGlow.spawnWaterHeadphoneCue(wx, wz, label, tint);
  }

  /** Gently nudges the water headphone cue toward its dissolve once it has been seen. */
  public dismissWaterHeadphoneCue(): void {
    this.lanternGlow.dismissWaterHeadphoneCue();
  }

  public isWaterHeadphoneCueActive(): boolean {
    return this.lanternGlow.isWaterHeadphoneCueActive();
  }

  public spawnJournalMoteRibbon(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    onArrived: () => void,
  ): void {
    this.lanternGlow.spawnJournalMoteRibbon(startX, startY, targetX, targetY, onArrived);
  }

  /** Single soft-stroked isometric water ring (trough ripples, hover confirmations, pickup splashes). */
  public spawnSoftWaterRing(x: number, z: number, options: SoftWaterRingOptions = {}): void {
    this.ripples.spawnSoftWaterRing(x, z, options);
  }

  public spawnBladeSplash(
    wx: number,
    wz: number,
    dirX: number,
    dirZ: number,
    count = 5,
    energy = 1,
  ): void {
    const silentGlide = this.currentSilentGlideAlpha > 0.05;
    this.ripples.spawnBladeSplash(wx, wz, dirX, dirZ, count, energy, silentGlide, () => {
      this.fireflies.scatterFirefliesNear(wx, wz);
    });
  }

  /** Scatters nearby world-space fireflies upward and outward when oars splash or disturb the water. */
  public scatterFirefliesNear(wx: number, wz: number, radius = 120): void {
    this.fireflies.scatterFirefliesNear(wx, wz, radius);
  }

  /** Five soft gravity-arc droplets and one widening ring for the bottle's water lift. */
  public spawnBottlePickupSplash(wx: number, wz: number): void {
    this.ripples.spawnBottlePickupSplash(wx, wz);
  }

  public spawnDriveEddy(wx: number, wz: number, spin: number): void {
    this.eddies.spawnDriveEddy(wx, wz, spin);
  }

  public spawnChimePulse(wx: number, wz: number, colorHex: number): void {
    this.lanternGlow.spawnChimePulse(wx, wz, colorHex);
  }

  /** Water Bell call-and-response: nearby sparse guides brighten and drift toward the guidance target. */
  public triggerGuidanceBellNudge(boatX: number, boatZ: number): void {
    this.fireflies.triggerBellNudge(boatX, boatZ);
    this.daytimePetals.triggerBellNudge(boatX, boatZ);
    this.pendingBellMotes = { x: boatX, z: boatZ };
  }

  public spawnConvergenceWave(wx: number, wz: number): void {
    this.lanternGlow.spawnConvergenceWave(wx, wz);
  }

  /** Emits a soft radial golden watercolor wash, rising pollen motes, and curved petals (no giant rings). */
  public spawnGoldenPetals(wx: number, wz: number): void {
    this.eddies.spawnGoldenPetals(wx, wz);
    const sprite = new Sprite(this.glowTex);
    sprite.anchor.set(0.5);
    sprite.blendMode = 'screen';
    sprite.tint = 0xf4cf84;
    sprite.alpha = 0;
    const iso = worldToIso(wx, wz);
    sprite.position.set(iso.x, iso.y);
    this.underMistLayer.addChild(sprite);
    this.blooms.push({
      sprite,
      x: wx,
      z: wz,
      age: 0,
      maxAge: 2.35,
      startScale: 0.75,
      endScale: 3.15,
      maxAlpha: 0.34,
    });
    while (this.blooms.length > 6) {
      const oldest = this.blooms.shift();
      oldest?.sprite.destroy();
    }
  }

  /** Emits fine cream cavitation bubbles behind the Quiet Launch brass prop (zero exhaust smoke). */
  public spawnPropBubbles(
    wx: number,
    wz: number,
    dirX: number,
    dirZ: number,
    throttle: number,
  ): void {
    this.eddies.spawnPropBubbles(wx, wz, dirX, dirZ, throttle);
  }

  /** Shifts all world-space trails, ripples, eddies, petals, bubbles, motes, mist, wisps, and droplets across wrap. */
  public shiftOrigin(shiftX: number, shiftZ: number): void {
    this.wakeSystem.shiftOrigin(shiftX, shiftZ);
    this.ripples.shiftOrigin(shiftX, shiftZ);
    this.stamps.shiftOrigin(shiftX, shiftZ);
    this.lanternGlow.shiftOrigin(shiftX, shiftZ);
    this.eddies.shiftOrigin(shiftX, shiftZ);
    this.weather.shiftOrigin(shiftX, shiftZ);
    this.fireflies.shiftOrigin(shiftX, shiftZ);
    this.daytimePetals.shiftOrigin(shiftX, shiftZ);
    for (const b of this.blooms) {
      b.x += shiftX;
      b.z += shiftZ;
    }
    if (this.pendingBellMotes) {
      this.pendingBellMotes.x += shiftX;
      this.pendingBellMotes.z += shiftZ;
    }
    this.spotlight.shiftOrigin(shiftX, shiftZ);
  }

  public updateAndRender(
    dt: number,
    nowSec: number,
    boatX: number,
    boatZ: number,
    boatVx: number,
    boatVz: number,
    boatHeading: number,
    boatSurge: number,
    camX: number,
    camZ: number,
    viewW: number,
    viewH: number,
    clickTarget: { x: number; z: number } | null,
    weather: WeatherMode,
    palette: PondPalette,
    onRaindropPlink?: (wx: number, wz: number) => void,
    guidanceTarget?: SmartGuidanceTarget | null,
    cameraZoom = 1.0,
    timeOfDay: TimeOfDay = 'dusk',
    silentGlideAlpha = 0,
    fireflyAnchors?: readonly FireflyAnchor[],
    spotlight?: SpotlightRenderInput,
    solids: readonly IslandObstacle[] = [],
  ): void {
    this.currentSilentGlideAlpha = clamp(silentGlideAlpha, 0, 1);
    const safeZoom = Math.max(0.25, cameraZoom);
    const worldViewW = viewW / safeZoom;
    const worldViewH = viewH / safeZoom;
    const speed = Math.hypot(boatVx, boatVz);
    const wakeHex = rgbToHex(palette.wake);
    const rippleHex = rgbToHex(palette.ripple);
    const fireflyHex = rgbToHex(palette.firefly);
    const lanHex = rgbToHex(palette.lanternGlow);

    // 1. Animated water shimmer is now rendered by the GPU WaterSurfaceFilter behind worldRoot
    this.shimmerGfx.clear();

    // 2. Whisper-quiet tapering curved crescent wake ripples (no heavy continuous rails)
    this.wakeSystem.update(dt, boatX, boatZ, boatVx, boatVz, boatHeading, boatSurge);

    const ug = this.underGfx;
    ug.clear();
    this.waterStampGfx.clear();
    this.stamps.updateAndRender(dt);
    this.lanternGlow.updateWaterHeadphoneCue(dt, this.waterStampGfx);

    const wakeStrokeHex =
      this.currentSilentGlideAlpha > 0.05
        ? lerpHexColor(wakeHex, SILENT_OAR_SILVER, this.currentSilentGlideAlpha)
        : wakeHex;
    this.wakeSystem.render(ug, wakeStrokeHex, this.currentSilentGlideAlpha);

    // 3. Concentric water ripples & soft single-stroke rings
    this.ripples.updateRipplesAndRings(dt, ug, rippleHex);

    // 3.2 Soft radial watercolor blooms (ritual / Pond Art rewards, replacing giant gold rings)
    for (let i = this.blooms.length - 1; i >= 0; i--) {
      const b = this.blooms[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        b.sprite.destroy();
        this.blooms.splice(i, 1);
        continue;
      }
      const p = b.age / b.maxAge;
      const eased = 1 - (1 - p) * (1 - p);
      const scale = b.startScale + (b.endScale - b.startScale) * eased;
      const iso = worldToIso(b.x, b.z);
      b.sprite.position.set(iso.x, iso.y);
      b.sprite.scale.set(scale, scale * ISO_SQUASH);
      b.sprite.alpha = Math.sin(p * Math.PI) * (1 - p * 0.25) * b.maxAlpha;
    }

    // 4. Oar-entry spiral eddies & Quiet Launch stern prop bubbles
    this.eddies.updateUnder(dt, ug, wakeStrokeHex, wakeHex);

    // 5. Persistent pulsing amber click-to-steer target indicator
    if (clickTarget) {
      const iso = worldToIso(clickTarget.x, clickTarget.z);
      const pulse = 1 + Math.sin(nowSec * 3.6) * 0.12;
      ug.ellipse(iso.x, iso.y, 14 * pulse, 14 * ISO_SQUASH * pulse).stroke({
        width: 1.15,
        color: lanHex,
        alpha: 0.56,
      });
      ug.ellipse(iso.x, iso.y, 4.5, 4.5 * ISO_SQUASH).fill({ color: lanHex, alpha: 0.3 });
    }

    // 6. Over-boat layer: smooth sin-faded parabolic droplets & drifting petals
    const og = this.overGfx;
    og.clear();
    this.ripples.updateDroplets(dt, og, wakeHex, this.currentSilentGlideAlpha);
    this.eddies.updatePetals(dt, og, nowSec);

    // 7. Weather: rain, breeze wisps and mist pools
    this.weather.updateAndRender({
      dt,
      nowSec,
      weather,
      camX,
      camZ,
      worldViewW,
      worldViewH,
      viewW,
      viewH,
      wakeHex,
      overGfx: og,
      spawnRipple: (x, z, maxR, maxAge, width, alpha, colorOverride) => {
        this.ripples.spawnRipple(x, z, maxR, maxAge, width, alpha, colorOverride);
      },
      onRaindropPlink,
    });

    // 8. World-space autonomous fireflies anchored to shrines, reeds, willows & banks
    this.fireflies.updateAndRender(
      dt,
      nowSec,
      boatX,
      boatZ,
      speed,
      camX,
      camZ,
      worldViewW,
      worldViewH,
      timeOfDay,
      weather,
      guidanceTarget,
      fireflyAnchors,
      fireflyHex,
    );

    // 8.2 Daytime petals: drawn on underGfx (below islands & boat) with solid/hull deflection
    const daylightFactor = getDaylightFactor(timeOfDay);
    this.daytimePetals.updateAndRender(
      dt,
      nowSec,
      boatX,
      boatZ,
      camX,
      camZ,
      worldViewW,
      worldViewH,
      daylightFactor,
      guidanceTarget,
      ug,
      solids,
      boatVx,
      boatVz,
    );

    // 8.3 Optional delicate golden guiding motes triggered by Water Bell Space (dusk/midnight only)
    const isDaylight = timeOfDay === 'dawn' || timeOfDay === 'jade';
    this.lanternGlow.setDaylight(isDaylight);
    if (this.pendingBellMotes) {
      if (guidanceTarget) {
        this.lanternGlow.spawnDirectionalBellMotes(
          this.pendingBellMotes.x,
          this.pendingBellMotes.z,
          guidanceTarget.x,
          guidanceTarget.z,
        );
      }
      this.pendingBellMotes = null;
    }
    this.lanternGlow.updateBellMotes(dt, nowSec, daylightFactor);

    // 8.5 Stamp 10 convergence burst & screen-space journal mote ribbon
    this.lanternGlow.updateConvergenceMotes(dt, nowSec);
    this.lanternGlow.updateScreenMotes(dt);

    // 9. ScenarioDirector active phenomenon & biome moment spotlight visuals
    this.spotlight.updateAndRender({
      dt,
      nowSec,
      boatX,
      boatZ,
      camX,
      camZ,
      worldViewW,
      worldViewH,
      input: spotlight,
    });
  }
}
