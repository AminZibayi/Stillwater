import type { Graphics } from 'pixi.js';
import { ISO_SQUASH, worldToIso } from '../../content/palettes';
import { clamp, lerp } from '../../sim/physics/rowingSim';
import { SILENT_OAR_SILVER, lerpHexColor } from './color';

interface Ripple {
  x: number;
  z: number;
  r: number;
  maxR: number;
  age: number;
  maxAge: number;
  width: number;
  alpha: number;
  colorOverride?: number;
}

export interface SoftWaterRingOptions {
  startRadius?: number;
  endRadius?: number;
  duration?: number;
  maxAlpha?: number;
  color?: number;
  delay?: number;
  width?: number;
}

interface SoftWaterRing {
  x: number;
  z: number;
  age: number;
  duration: number;
  startRadius: number;
  endRadius: number;
  maxAlpha: number;
  color?: number;
  delay: number;
  width: number;
}

interface Droplet {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  age: number;
  maxAge: number;
  size: number;
  tint?: number;
}

/** Concentric ripples, soft water rings and parabolic blade/pickup droplets. */
export class RippleSystem {
  private readonly ripples: Ripple[] = [];
  private readonly softRings: SoftWaterRing[] = [];
  private readonly droplets: Droplet[] = [];

  public spawnRipple(
    x: number,
    z: number,
    maxR = 42,
    maxAge = 1.6,
    width = 1.15,
    alpha = 0.62,
    colorOverride?: number,
  ): void {
    this.ripples.push({ x, z, r: 4, maxR, age: 0, maxAge, width, alpha, colorOverride });
    if (this.ripples.length > 120) this.ripples.shift();
  }

  /** Single soft-stroked isometric water ring (trough ripples, hover confirmations, pickup splashes). */
  public spawnSoftWaterRing(x: number, z: number, options: SoftWaterRingOptions = {}): void {
    this.softRings.push({
      x,
      z,
      age: 0,
      duration: Math.max(0.1, options.duration ?? 2.2),
      startRadius: Math.max(0.5, options.startRadius ?? 10),
      endRadius: Math.max(1, options.endRadius ?? 32),
      maxAlpha: clamp(options.maxAlpha ?? 0.28, 0, 1),
      color: options.color,
      delay: Math.max(0, options.delay ?? 0),
      width: options.width ?? 1.0,
    });
    if (this.softRings.length > 72) this.softRings.shift();
  }

  public spawnBladeSplash(
    wx: number,
    wz: number,
    dirX: number,
    dirZ: number,
    count: number,
    energy: number,
    silentGlide: boolean,
    scatterFireflies: () => void,
  ): void {
    scatterFireflies();
    const silverTint = silentGlide ? SILENT_OAR_SILVER : undefined;
    this.spawnRipple(wx, wz, 32 + energy * 14, 1.4, 1.2, 0.68, silverTint);
    this.spawnRipple(wx, wz, 19 + energy * 8, 0.95, 0.9, 0.46, silverTint);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.45;
      const ca = Math.cos(spread);
      const sa = Math.sin(spread);
      const spd = (22 + Math.random() * 32) * energy;
      const vh = (40 + Math.random() * 34) * energy;
      this.droplets.push({
        x: wx + (Math.random() - 0.5) * 5,
        z: wz + (Math.random() - 0.5) * 5,
        h: 3 + Math.random() * 4,
        vx: (dirX * ca - dirZ * sa) * spd,
        vz: (dirX * sa + dirZ * ca) * spd,
        vh,
        age: 0,
        maxAge: (vh * 2) / 195 + 0.1,
        size: 1.2 + Math.random() * 1.1,
        tint: silverTint,
      });
    }
  }

  /** Five soft gravity-arc droplets and one widening ring for the bottle's water lift. */
  public spawnBottlePickupSplash(wx: number, wz: number): void {
    this.spawnSoftWaterRing(wx, wz, {
      startRadius: 14,
      endRadius: 44,
      duration: 0.9,
      maxAlpha: 0.38,
      color: 0xe9dfca,
    });
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2 + (Math.random() - 0.5) * 0.32;
      const speed = 14 + Math.random() * 18;
      const vh = 58 + Math.random() * 24;
      this.droplets.push({
        x: wx + Math.cos(angle) * 2,
        z: wz + Math.sin(angle) * 1.5,
        h: 2 + Math.random() * 2,
        vx: Math.cos(angle) * speed,
        vz: Math.sin(angle) * speed * 0.72,
        vh,
        age: 0,
        maxAge: (vh * 2) / 195 + 0.1,
        size: 1.5 + Math.random(),
        tint: 0xf2e5ca,
      });
    }
  }

  public updateRipplesAndRings(dt: number, ug: Graphics, rippleHex: number): void {
    // Concentric water ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.maxAge) {
        this.ripples.splice(i, 1);
        continue;
      }
      const p = rp.age / rp.maxAge;
      rp.r = lerp(4, rp.maxR, 1 - (1 - p) ** 2);
      const iso = worldToIso(rp.x, rp.z);
      ug.ellipse(iso.x, iso.y, rp.r, rp.r * ISO_SQUASH).stroke({
        width: rp.width * (1 - p * 0.45),
        color: rp.colorOverride ?? rippleHex,
        alpha: rp.alpha * (1 - p),
      });
    }

    // Soft single-stroke water rings (cubic ease-out expansion, gentle alpha decay)
    for (let i = this.softRings.length - 1; i >= 0; i--) {
      const ring = this.softRings[i];
      if (ring.delay > 0) {
        ring.delay -= dt;
        continue;
      }
      ring.age += dt;
      if (ring.age >= ring.duration) {
        this.softRings.splice(i, 1);
        continue;
      }
      const p = clamp(ring.age / ring.duration, 0, 1);
      const ease = 1 - (1 - p) ** 3;
      const radius = lerp(ring.startRadius, ring.endRadius, ease);
      const iso = worldToIso(ring.x, ring.z);
      const fade = (1 - p) ** 1.6;
      ug.ellipse(iso.x, iso.y, radius, radius * ISO_SQUASH).stroke({
        width: lerp(ring.width, Math.max(0.4, ring.width * 0.4), p),
        color: ring.color ?? rippleHex,
        alpha: ring.maxAlpha * fade,
      });
    }
  }

  public updateDroplets(dt: number, og: Graphics, wakeHex: number, silentGlideAlpha: number): void {
    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const dr = this.droplets[i];
      dr.age += dt;
      dr.x += dr.vx * dt;
      dr.z += dr.vz * dt;
      dr.vh -= 195 * dt;
      dr.h += dr.vh * dt;
      if (dr.h <= 0) {
        const landTint = dr.tint ?? (silentGlideAlpha > 0.05 ? SILENT_OAR_SILVER : undefined);
        this.spawnRipple(dr.x, dr.z, 11, 0.65, 0.8, 0.42, landTint);
        this.droplets.splice(i, 1);
        continue;
      }
      const lifeFrac = clamp(dr.age / Math.max(0.15, dr.maxAge), 0, 1);
      const alpha = Math.sin(lifeFrac * Math.PI) * 0.85;
      const iso = worldToIso(dr.x, dr.z);
      const dropColor =
        dr.tint !== undefined
          ? dr.tint
          : silentGlideAlpha > 0.05
            ? lerpHexColor(wakeHex, SILENT_OAR_SILVER, silentGlideAlpha)
            : wakeHex;
      og.circle(iso.x, iso.y - dr.h, dr.size).fill({ color: dropColor, alpha });
    }
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const rp of this.ripples) {
      rp.x += shiftX;
      rp.z += shiftZ;
    }
    for (const sr of this.softRings) {
      sr.x += shiftX;
      sr.z += shiftZ;
    }
    for (const dr of this.droplets) {
      dr.x += shiftX;
      dr.z += shiftZ;
    }
  }
}
