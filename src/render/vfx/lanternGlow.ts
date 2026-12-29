import { toroidalDeltaX, toroidalDeltaZ } from '@/content/biomes';
import { ISO_SQUASH, worldToIso } from '@/content/palettes';
import { clamp } from '@/core/math';
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type { EddySystem } from './eddies';
import type { RippleSystem, SoftWaterRingOptions } from './ripples';

interface DirectionalBellMote {
  sprite: Sprite;
  startX: number;
  startZ: number;
  ctrlX: number;
  ctrlZ: number;
  targetX: number;
  targetZ: number;
  delay: number;
  age: number;
  duration: number;
  baseScale: number;
  swayAmp: number;
  swayPhase: number;
  peakHeight: number;
}

interface ConvergenceMote {
  sprite: Sprite;
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  age: number;
  maxAge: number;
  baseScale: number;
  phase: number;
  swirl: number;
}

interface WaterHeadphoneCue {
  wx: number;
  wz: number;
  age: number;
  delay: number;
  fadeIn: number;
  hold: number;
  fadeOut: number;
  tint: number;
  reducedMotion: boolean;
  container: Container;
  glowSprite: Sprite;
  iconGfx: Graphics;
  labelText: Text;
}

interface ScreenJournalMote {
  sprite: Sprite;
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  targetX: number;
  targetY: number;
  delay: number;
  age: number;
  duration: number;
  baseScale: number;
  swayAmp: number;
  swayPhase: number;
  onArrived?: () => void;
}

interface LanternGlowDeps {
  glowTex: Texture;
  convergenceLayer: Container;
  screenMoteLayer: Container;
  waterStampLayer: Container;
  ripples: RippleSystem;
  eddies: EddySystem;
}

/** Luminous ritual ribbons, chime pulses, convergence bursts, journal motes, bell motes and the water headphone cue. */
export class LanternGlowSystem {
  private readonly bellMotes: DirectionalBellMote[] = [];
  private readonly convergenceMotes: ConvergenceMote[] = [];
  private readonly screenMotes: ScreenJournalMote[] = [];
  private waterHeadphoneCue: WaterHeadphoneCue | null = null;
  private bellMoteCooldown = 0;
  private isDaylight = false;

  constructor(private readonly deps: LanternGlowDeps) {}

  /** Updates daylight gating so firefly-like world motes stay hidden in dawn/jade. */
  public setDaylight(isDaylight: boolean): void {
    this.isDaylight = isDaylight;
  }

  public spawnChimePulse(wx: number, wz: number, colorHex: number): void {
    this.deps.ripples.spawnRipple(wx, wz, 160, 2.7, 1.7, 0.78, colorHex);
    this.deps.ripples.spawnRipple(wx, wz, 102, 2.1, 1.15, 0.55, colorHex);
  }

  /**
   * Subtle non-spammy Water Bell response: releases 3 delicate golden radial motes
   * (reusing `glowTex`) and 1 soft water ripple drifting partway from the boat along
   * the current guidance bearing.
   */
  public spawnDirectionalBellMotes(fromX: number, fromZ: number, toX: number, toZ: number): void {
    if (this.bellMoteCooldown > 0) return;
    const dx = toroidalDeltaX(fromX, toX);
    const dz = toroidalDeltaZ(fromZ, toZ);
    const dist = Math.hypot(dx, dz);
    if (dist <= 70) return;

    this.bellMoteCooldown = 1.2;
    const dirX = dx / dist;
    const dirZ = dz / dist;
    const perpX = -dirZ;
    const perpZ = dirX;
    const travelDist = clamp(dist * 0.42, 130, 320);
    const endX = fromX + dirX * travelDist;
    const endZ = fromZ + dirZ * travelDist;

    this.deps.ripples.spawnSoftWaterRing(fromX + dirX * 28, fromZ + dirZ * 28, {
      startRadius: 10,
      endRadius: 56,
      duration: 2.0,
      maxAlpha: 0.34,
      color: 0xf4d88c,
      width: 1.15,
    });

    if (this.isDaylight) return;

    const bowSign = Math.random() < 0.5 ? 1 : -1;
    const tints = [0xfae29c, 0xf4cf76, 0xe8f078] as const;
    for (let i = 0; i < 3; i++) {
      const sprite = new Sprite(this.deps.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      sprite.tint = tints[i % tints.length];
      sprite.alpha = 0;
      this.deps.convergenceLayer.addChild(sprite);

      const spread = (i - 1) * 14;
      const bow = (18 + i * 9) * (i % 2 === 0 ? bowSign : -bowSign * 0.65);
      this.bellMotes.push({
        sprite,
        startX: fromX + dirX * (16 + i * 10) + perpX * spread * 0.5,
        startZ: fromZ + dirZ * (16 + i * 10) + perpZ * spread * 0.5,
        ctrlX: fromX + dirX * travelDist * 0.52 + perpX * bow,
        ctrlZ: fromZ + dirZ * travelDist * 0.52 + perpZ * bow,
        targetX: endX + perpX * spread * 0.8,
        targetZ: endZ + perpZ * spread * 0.6,
        delay: i * 0.18,
        age: 0,
        duration: 2.4 + i * 0.25,
        baseScale: i === 0 ? 0.56 : 0.44,
        swayAmp: 7 + i * 3,
        swayPhase: i * 1.4,
        peakHeight: 22 - i * 3,
      });
    }
  }

  /**
   * Stamp 10 Harmonic Convergence finale wave: grand concentric golden-silver
   * harmonic rings + rising firefly burst + drifting golden & silver petals.
   */
  public spawnConvergenceWave(wx: number, wz: number): void {
    const ringSpecs: SoftWaterRingOptions[] = [
      {
        startRadius: 12,
        endRadius: 210,
        duration: 2.8,
        maxAlpha: 0.72,
        color: 0xf6dc98,
        delay: 0,
        width: 2.2,
      },
      {
        startRadius: 16,
        endRadius: 295,
        duration: 3.4,
        maxAlpha: 0.62,
        color: 0xd8e8f2,
        delay: 0.24,
        width: 1.9,
      },
      {
        startRadius: 20,
        endRadius: 380,
        duration: 4.0,
        maxAlpha: 0.56,
        color: 0xf2c872,
        delay: 0.5,
        width: 1.7,
      },
      {
        startRadius: 24,
        endRadius: 455,
        duration: 4.5,
        maxAlpha: 0.48,
        color: 0xe6eff6,
        delay: 0.78,
        width: 1.5,
      },
      {
        startRadius: 28,
        endRadius: 520,
        duration: 5.0,
        maxAlpha: 0.42,
        color: 0xfae4a8,
        delay: 1.08,
        width: 1.3,
      },
    ];
    for (const spec of ringSpecs) {
      this.deps.ripples.spawnSoftWaterRing(wx, wz, spec);
    }

    if (!this.isDaylight) {
      // Rising golden-silver harmonic firefly burst
      const moteCount = 28;
      for (let i = 0; i < moteCount; i++) {
        const sprite = new Sprite(this.deps.glowTex);
        sprite.anchor.set(0.5);
        sprite.blendMode = 'screen';
        sprite.tint = i % 2 === 0 ? 0xf8df9e : 0xdcebf6;
        sprite.alpha = 0;
        this.deps.convergenceLayer.addChild(sprite);

        const angle = (i / moteCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
        const radialSpeed = 24 + Math.random() * 58;
        this.convergenceMotes.push({
          sprite,
          x: wx + Math.cos(angle) * (8 + Math.random() * 14),
          z: wz + Math.sin(angle) * (6 + Math.random() * 10),
          h: 4 + Math.random() * 12,
          vx: Math.cos(angle) * radialSpeed,
          vz: Math.sin(angle) * radialSpeed * 0.76,
          vh: 26 + Math.random() * 34,
          age: 0,
          maxAge: 2.6 + Math.random() * 1.6,
          baseScale: 0.42 + Math.random() * 0.36,
          phase: Math.random() * Math.PI * 2,
          swirl: (i % 2 === 0 ? 1 : -1) * (0.6 + Math.random() * 0.6),
        });
      }
    }

    // Lush shower of golden and pale-silver petals
    this.deps.eddies.spawnConvergencePetals(wx, wz);
  }

  /**
   * Releases a serene ribbon of luminous golden water-light motes directly in PixiJS
   * screen space, drifting along a gentle S-curve to the Journal HUD icon.
   */
  public spawnJournalMoteRibbon(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    onArrived: () => void,
  ): void {
    const moteCount = 7;
    const midX = (startX + targetX) * 0.5;
    const midY = Math.min(startY, targetY) - 96;
    let notified = false;
    const notifyOnce = (): void => {
      if (notified) return;
      notified = true;
      onArrived();
    };

    for (let i = 0; i < moteCount; i++) {
      const sprite = new Sprite(this.deps.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      sprite.tint = i === 0 ? 0xfff3cf : i % 2 === 0 ? 0xf6d992 : 0xe8c474;
      sprite.alpha = 0;
      sprite.position.set(startX, startY);
      this.deps.screenMoteLayer.addChild(sprite);

      const spread = (i - (moteCount - 1) * 0.5) * 9;
      this.screenMotes.push({
        sprite,
        startX: startX + (Math.random() - 0.5) * 14,
        startY: startY + (Math.random() - 0.5) * 8,
        ctrlX: midX + spread * 1.4,
        ctrlY: midY + (i % 2 === 0 ? -10 : 12),
        targetX,
        targetY,
        delay: i * 0.055,
        age: 0,
        duration: 0.92 + i * 0.045,
        baseScale: i === 0 ? 0.62 : 0.44 - i * 0.032,
        swayAmp: 6 + (i % 3) * 3.5,
        swayPhase: i * 1.15,
        onArrived: i === 0 ? notifyOnce : undefined,
      });
    }
  }

  /**
   * Blooms an animated diegetic headphone suggestion directly on the pond surface at game start:
   * luminous hand-drawn headphones, pulsing spatial sound-wave arcs, concentric water ripples,
   * and italic serif water-light text that dissolves peacefully into the pond.
   */
  public spawnWaterHeadphoneCue(wx: number, wz: number, label: string, tint = 0xf4d896): void {
    this.destroyWaterHeadphoneCue();
    const container = new Container();
    const glowSprite = new Sprite(this.deps.glowTex);
    glowSprite.anchor.set(0.5);
    glowSprite.blendMode = 'screen';
    glowSprite.tint = tint;
    glowSprite.alpha = 0;

    const iconGfx = new Graphics();
    iconGfx.blendMode = 'screen';

    const labelText = new Text({
      text: label,
      style: {
        fontFamily: 'Newsreader, Georgia, serif',
        fontStyle: 'italic',
        fontSize: 15,
        fill: 0xf4e7c6,
        letterSpacing: 0.7,
        dropShadow: {
          alpha: 0.55,
          angle: Math.PI / 2,
          blur: 6,
          color: 0x0b131a,
          distance: 1,
        },
      },
    });
    labelText.anchor.set(0.5);
    labelText.position.set(0, 34);
    labelText.alpha = 0;

    container.addChild(glowSprite, iconGfx, labelText);
    this.deps.waterStampLayer.addChild(container);

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.waterHeadphoneCue = {
      wx,
      wz,
      age: 0,
      delay: 0.4,
      fadeIn: 0.95,
      hold: 7.6,
      fadeOut: 1.6,
      tint,
      reducedMotion,
      container,
      glowSprite,
      iconGfx,
      labelText,
    };
  }

  /** Gently nudges the water headphone cue toward its dissolve once it has been seen. */
  public dismissWaterHeadphoneCue(): void {
    const cue = this.waterHeadphoneCue;
    if (!cue) return;
    const minVisibleAge = cue.delay + cue.fadeIn + 2.2;
    const fadeStart = cue.delay + cue.fadeIn + cue.hold;
    if (cue.age < fadeStart) {
      cue.hold = Math.max(2.2, cue.age - cue.delay - cue.fadeIn + 0.6);
      if (cue.age < minVisibleAge) {
        cue.hold = 2.2;
      }
    }
  }

  public isWaterHeadphoneCueActive(): boolean {
    return this.waterHeadphoneCue !== null;
  }

  private destroyWaterHeadphoneCue(): void {
    const cue = this.waterHeadphoneCue;
    if (!cue) return;
    this.deps.waterStampLayer.removeChild(cue.container);
    cue.container.destroy({ children: true });
    this.waterHeadphoneCue = null;
  }

  public updateWaterHeadphoneCue(dt: number, waterStampGfx: Graphics): void {
    if (!this.waterHeadphoneCue) return;
    const cue = this.waterHeadphoneCue;
    cue.age += dt;
    const totalLife = cue.delay + cue.fadeIn + cue.hold + cue.fadeOut;
    if (cue.age >= totalLife) {
      this.destroyWaterHeadphoneCue();
      return;
    }

    const activeAge = Math.max(0, cue.age - cue.delay);
    const fadeInP = clamp(activeAge / cue.fadeIn, 0, 1);
    const bloom = 1 - (1 - fadeInP) ** 3;
    const fadeOutStart = cue.fadeIn + cue.hold;
    const fadeOutP = clamp((activeAge - fadeOutStart) / cue.fadeOut, 0, 1);
    const dissolve = 1 - fadeOutP * fadeOutP;
    const envelope = activeAge > 0 ? Math.min(bloom, dissolve) : 0;

    const iso = worldToIso(cue.wx, cue.wz);
    const shimmer = cue.reducedMotion ? 0.94 : 0.86 + Math.sin(activeAge * 2.5) * 0.14;
    const bobY = cue.reducedMotion ? 0 : Math.sin(activeAge * 1.45) * 1.8;
    const waveSkew = cue.reducedMotion ? 0 : Math.sin(activeAge * 1.75) * 0.03;

    cue.container.position.set(iso.x, iso.y + bobY);

    // Soft warm water-surface lantern glow beneath the emblem
    cue.glowSprite.position.set(0, 4);
    const glowPulse = cue.reducedMotion ? 1 : 1 + Math.sin(activeAge * 1.9) * 0.07;
    cue.glowSprite.scale.set(
      3.4 * glowPulse * (0.85 + 0.15 * bloom),
      3.4 * ISO_SQUASH * glowPulse * (0.85 + 0.15 * bloom),
    );
    cue.glowSprite.alpha = 0.28 * envelope * shimmer;

    // Procedural luminous golden headphones + animated spatial sound-wave arcs on the water
    const ig = cue.iconGfx;
    ig.clear();
    ig.scale.set(1, ISO_SQUASH * 1.18);
    ig.skew.x = waveSkew;

    if (envelope > 0.005) {
      const strokeAlpha = 0.82 * envelope * shimmer;
      const haloAlpha = 0.2 * envelope * shimmer;

      // Soft outer bloom on arched headband
      // (beginPath isolates each arc: PixiJS v8 stroke() leaves an implicit moveTo at the
      // previous end point, which would otherwise draw a straight bridge to the next arc.)
      ig.beginPath();
      ig.arc(0, 3, 21, Math.PI * 1.06, Math.PI * 1.94).stroke({
        width: 4.8,
        color: cue.tint,
        alpha: haloAlpha,
        cap: 'round',
      });
      // Crisp luminous headband arch
      ig.beginPath();
      ig.arc(0, 3, 21, Math.PI * 1.06, Math.PI * 1.94).stroke({
        width: 2.1,
        color: 0xf7e8c4,
        alpha: strokeAlpha,
        cap: 'round',
      });
      // Delicate inner headband highlight
      ig.beginPath();
      ig.arc(0, 3, 17.5, Math.PI * 1.18, Math.PI * 1.82).stroke({
        width: 1.05,
        color: cue.tint,
        alpha: strokeAlpha * 0.55,
        cap: 'round',
      });

      // Left & right cushioned earcups
      ig.roundRect(-25.5, 0, 8.2, 16.5, 4.1)
        .fill({ color: cue.tint, alpha: 0.14 * envelope * shimmer })
        .stroke({ width: 1.85, color: 0xf7e8c4, alpha: strokeAlpha });
      ig.roundRect(17.3, 0, 8.2, 16.5, 4.1)
        .fill({ color: cue.tint, alpha: 0.14 * envelope * shimmer })
        .stroke({ width: 1.85, color: 0xf7e8c4, alpha: strokeAlpha });

      // Inner earcup cushion seams (separate strokes so no bridge is drawn between them)
      ig.moveTo(-19.5, 3.2)
        .lineTo(-19.5, 13.3)
        .stroke({ width: 1.1, color: cue.tint, alpha: strokeAlpha * 0.6, cap: 'round' });
      ig.moveTo(19.5, 3.2)
        .lineTo(19.5, 13.3)
        .stroke({ width: 1.1, color: cue.tint, alpha: strokeAlpha * 0.6, cap: 'round' });

      // Animated spatial audio wave arcs radiating softly from both earcups
      for (let w = 0; w < 2; w++) {
        const wavePhase = cue.reducedMotion ? 0.4 + w * 0.35 : (activeAge * 0.52 + w * 0.5) % 1;
        const waveAlpha = Math.sin(wavePhase * Math.PI) * 0.62 * envelope;
        const waveR = 11 + wavePhase * 18;
        if (waveAlpha > 0.01) {
          // Left radiating arc
          ig.beginPath();
          ig.arc(-22, 8.2, waveR, Math.PI * 0.74, Math.PI * 1.26).stroke({
            width: 1.35 - wavePhase * 0.5,
            color: cue.tint,
            alpha: waveAlpha,
            cap: 'round',
          });
          // Right radiating arc
          ig.beginPath();
          ig.arc(22, 8.2, waveR, -Math.PI * 0.26, Math.PI * 0.26).stroke({
            width: 1.35 - wavePhase * 0.5,
            color: cue.tint,
            alpha: waveAlpha,
            cap: 'round',
          });
        }
      }

      // Concentric soft water ripples expanding around the cue on the pond surface
      for (let ring = 0; ring < 2; ring++) {
        const rp = cue.reducedMotion ? 0.45 : (activeAge * 0.38 + ring * 0.5) % 1;
        const rEase = 1 - (1 - rp) ** 2;
        const radius = 30 + rEase * 72;
        const rAlpha = (1 - rp) * 0.28 * envelope;
        if (rAlpha > 0.008) {
          waterStampGfx.ellipse(iso.x, iso.y + 4, radius, radius * ISO_SQUASH).stroke({
            width: 1.15 - rp * 0.55,
            color: cue.tint,
            alpha: rAlpha,
          });
        }
      }
    }

    // Delicate italic serif suggestion text resting on the water below the emblem
    cue.labelText.skew.x = waveSkew * 0.65;
    cue.labelText.alpha = 0.78 * envelope * shimmer;
  }

  public updateBellMotes(dt: number, nowSec: number, daylightFactor: number): void {
    if (this.bellMoteCooldown > 0) {
      this.bellMoteCooldown = Math.max(0, this.bellMoteCooldown - dt);
    }
    const hideInDaylight = this.isDaylight || daylightFactor > 0.45;
    const peakAlpha = hideInDaylight ? 0 : 0.84;
    for (let i = this.bellMotes.length - 1; i >= 0; i--) {
      const bm = this.bellMotes[i];
      if (bm.delay > 0) {
        bm.delay -= dt;
        continue;
      }
      bm.age += dt;
      const t = clamp(bm.age / bm.duration, 0, 1);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const u = 1 - eased;
      const sway = Math.sin(t * Math.PI * 2.2 + bm.swayPhase) * bm.swayAmp * Math.sin(t * Math.PI);
      const wx = u * u * bm.startX + 2 * u * eased * bm.ctrlX + eased * eased * bm.targetX + sway;
      const wz = u * u * bm.startZ + 2 * u * eased * bm.ctrlZ + eased * eased * bm.targetZ;
      const height =
        10 + Math.sin(t * Math.PI) * bm.peakHeight + Math.sin(nowSec * 3.0 + bm.swayPhase) * 3;
      const fadeIn = clamp(t * 4.5, 0, 1);
      const fadeOut = clamp((1 - t) * 2.8, 0, 1);
      const twinkle = 0.8 + 0.2 * Math.sin(nowSec * 5.6 + bm.swayPhase);
      const sc = bm.baseScale * (0.85 + Math.sin(t * Math.PI) * 0.3);
      const iso = worldToIso(wx, wz);
      bm.sprite.position.set(iso.x, iso.y - height);
      bm.sprite.scale.set(sc, sc);
      bm.sprite.alpha = Math.min(fadeIn, fadeOut) * twinkle * peakAlpha;
      bm.sprite.visible = bm.sprite.alpha > 0.005;

      if (t >= 1) {
        this.deps.convergenceLayer.removeChild(bm.sprite);
        bm.sprite.destroy();
        this.bellMotes.splice(i, 1);
      }
    }
  }

  public updateConvergenceMotes(dt: number, nowSec: number): void {
    for (let i = this.convergenceMotes.length - 1; i >= 0; i--) {
      const cm = this.convergenceMotes[i];
      cm.age += dt;
      if (cm.age >= cm.maxAge) {
        this.deps.convergenceLayer.removeChild(cm.sprite);
        cm.sprite.destroy();
        this.convergenceMotes.splice(i, 1);
        continue;
      }
      const p = clamp(cm.age / cm.maxAge, 0, 1);
      const rot = cm.swirl * dt;
      const ca = Math.cos(rot);
      const sa = Math.sin(rot);
      const nvx = cm.vx * ca - cm.vz * sa;
      const nvz = cm.vx * sa + cm.vz * ca;
      cm.vx = nvx * Math.exp(-0.55 * dt);
      cm.vz = nvz * Math.exp(-0.55 * dt);
      cm.x += cm.vx * dt;
      cm.z += cm.vz * dt;
      cm.h += cm.vh * dt * (1 - p * 0.35);
      const fadeIn = clamp(p * 6.0, 0, 1);
      const fadeOut = clamp((1 - p) * 2.2, 0, 1);
      const twinkle = 0.72 + 0.28 * Math.sin(nowSec * 5.2 + cm.phase);
      const sc = cm.baseScale * (1 - p * 0.38);
      const iso = worldToIso(cm.x, cm.z);
      cm.sprite.position.set(iso.x, iso.y - cm.h);
      cm.sprite.scale.set(sc, sc);
      cm.sprite.alpha = this.isDaylight ? 0 : Math.min(fadeIn, fadeOut) * twinkle * 0.94;
      cm.sprite.visible = cm.sprite.alpha > 0.005;
    }
  }

  public updateScreenMotes(dt: number): void {
    for (let i = this.screenMotes.length - 1; i >= 0; i--) {
      const m = this.screenMotes[i];
      if (m.delay > 0) {
        m.delay -= dt;
        continue;
      }
      m.age += dt;
      const t = clamp(m.age / m.duration, 0, 1);
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      const u = 1 - eased;
      const sway = Math.sin(t * Math.PI * 2 + m.swayPhase) * m.swayAmp * (1 - t);
      const x = u * u * m.startX + 2 * u * eased * m.ctrlX + eased * eased * m.targetX + sway;
      const y = u * u * m.startY + 2 * u * eased * m.ctrlY + eased * eased * m.targetY;
      const fadeIn = clamp(t * 4.5, 0, 1);
      const fadeOut = clamp((1 - t) * 4.2, 0, 1);
      const sc = m.baseScale * (1 - eased * 0.45);
      m.sprite.position.set(x, y);
      m.sprite.scale.set(sc, sc);
      m.sprite.alpha = Math.min(fadeIn, fadeOut) * 0.88;

      if (t >= 1) {
        const arrivedCb = m.onArrived;
        this.deps.screenMoteLayer.removeChild(m.sprite);
        m.sprite.destroy();
        this.screenMotes.splice(i, 1);
        arrivedCb?.();
      }
    }
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    if (this.waterHeadphoneCue) {
      this.waterHeadphoneCue.wx += shiftX;
      this.waterHeadphoneCue.wz += shiftZ;
    }
    for (const bm of this.bellMotes) {
      bm.startX += shiftX;
      bm.startZ += shiftZ;
      bm.ctrlX += shiftX;
      bm.ctrlZ += shiftZ;
      bm.targetX += shiftX;
      bm.targetZ += shiftZ;
    }
    for (const cm of this.convergenceMotes) {
      cm.x += shiftX;
      cm.z += shiftZ;
    }
  }
}
