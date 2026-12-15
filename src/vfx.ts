import {
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  type Renderer,
  type Texture,
} from 'pixi.js';
import { clamp, lerp } from './rowing';
import { ISO_SQUASH, type PondPalette, type WeatherMode, rgbToHex, worldToIso } from './theme';

export interface WakeSample {
  x: number;
  z: number;
  nx: number;
  nz: number;
  age: number;
  maxAge: number;
  speed: number;
}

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
}

interface Eddy {
  x: number;
  z: number;
  r: number;
  age: number;
  maxAge: number;
  spin: number;
}

interface RainStreak {
  wx: number;
  wz: number;
  len: number;
  speed: number;
}

interface FireflySlot {
  particle: Particle;
  wx: number;
  wz: number;
  vx: number;
  vz: number;
  phase: number;
}

export class PondVfx {
  public readonly shimmerLayer = new Container();
  public readonly underLayer = new Container();
  public readonly overLayer = new Container();
  public readonly wake: WakeSample[] = [];

  private readonly shimmerGfx = new Graphics();
  private readonly underGfx = new Graphics();
  private readonly overGfx = new Graphics();
  private readonly fireflyLayer: ParticleContainer;
  private readonly glowTex: Texture;

  private readonly ripples: Ripple[] = [];
  private readonly droplets: Droplet[] = [];
  private readonly eddies: Eddy[] = [];
  private readonly rainStreaks: RainStreak[] = [];
  private readonly fireflies: FireflySlot[] = [];

  private wakeTimer = 0;
  private rainPlinkTimer = 0;

  constructor(renderer: Renderer) {
    this.shimmerLayer.addChild(this.shimmerGfx);
    this.underLayer.addChild(this.underGfx);
    this.overLayer.addChild(this.overGfx);

    // Pre-bake soft radial glow texture for PixiJS v8 native ParticleContainer fireflies
    const glowGfx = new Graphics();
    glowGfx.circle(16, 16, 14).fill({ color: 0xffffff, alpha: 0.14 });
    glowGfx.circle(16, 16, 9).fill({ color: 0xffffff, alpha: 0.34 });
    glowGfx.circle(16, 16, 4.5).fill({ color: 0xffffff, alpha: 0.95 });
    this.glowTex = renderer.generateTexture(glowGfx);
    glowGfx.destroy();

    this.fireflyLayer = new ParticleContainer({
      dynamicProperties: {
        position: true,
        scale: true,
        rotation: false,
        color: true,
      },
    });
    this.overLayer.addChild(this.fireflyLayer);

    for (let i = 0; i < 36; i++) {
      const p = new Particle({
        texture: this.glowTex,
        x: 0,
        y: 0,
        anchorX: 0.5,
        anchorY: 0.5,
        scaleX: 0.55,
        scaleY: 0.55,
        alpha: 0,
      });
      this.fireflyLayer.addParticle(p);
      this.fireflies.push({
        particle: p,
        wx: (Math.random() - 0.5) * 1400,
        wz: (Math.random() - 0.5) * 1100,
        vx: (Math.random() - 0.5) * 18,
        vz: (Math.random() - 0.5) * 14,
        phase: Math.random() * Math.PI * 2,
      });
    }

    for (let i = 0; i < 42; i++) {
      this.rainStreaks.push({
        wx: (Math.random() - 0.5) * 1500,
        wz: (Math.random() - 0.5) * 1100,
        len: 14 + Math.random() * 12,
        speed: 480 + Math.random() * 140,
      });
    }

    // Pre-seed initial wake on frame 1 so the scene opens alive
    for (let i = 0; i < 16; i++) {
      const age = (15 - i) * 0.1;
      this.wake.push({
        x: -38 - (15 - i) * 6.5,
        z: 0,
        nx: 0,
        nz: 1,
        age,
        maxAge: 2.4,
        speed: 46,
      });
    }
  }

  public spawnRipple(
    x: number,
    z: number,
    maxR = 46,
    maxAge = 1.65,
    width = 1.4,
    alpha = 0.72,
    colorOverride?: number,
  ): void {
    this.ripples.push({ x, z, r: 4, maxR, age: 0, maxAge, width, alpha, colorOverride });
    if (this.ripples.length > 110) this.ripples.shift();
  }

  public spawnBladeSplash(
    wx: number,
    wz: number,
    dirX: number,
    dirZ: number,
    count = 6,
    energy = 1,
  ): void {
    this.spawnRipple(wx, wz, 36 + energy * 16, 1.5, 1.5, 0.8);
    this.spawnRipple(wx, wz, 22 + energy * 10, 1.05, 1.1, 0.55);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.45;
      const ca = Math.cos(spread);
      const sa = Math.sin(spread);
      const spd = (24 + Math.random() * 36) * energy;
      const vh = (44 + Math.random() * 38) * energy;
      this.droplets.push({
        x: wx + (Math.random() - 0.5) * 6,
        z: wz + (Math.random() - 0.5) * 6,
        h: 3 + Math.random() * 5,
        vx: (dirX * ca - dirZ * sa) * spd,
        vz: (dirX * sa + dirZ * ca) * spd,
        vh,
        age: 0,
        maxAge: (vh * 2) / 195 + 0.1,
        size: 1.5 + Math.random() * 1.4,
      });
    }
  }

  public spawnDriveEddy(wx: number, wz: number, spin: number): void {
    this.eddies.push({ x: wx, z: wz, r: 5, age: 0, maxAge: 1.35, spin });
    if (this.eddies.length > 32) this.eddies.shift();
  }

  public spawnChimePulse(wx: number, wz: number, colorHex: number): void {
    this.spawnRipple(wx, wz, 165, 2.8, 2.2, 0.88, colorHex);
    this.spawnRipple(wx, wz, 108, 2.2, 1.4, 0.65, colorHex);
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
    clickTarget: { x: number; z: number } | null,
    weather: WeatherMode,
    palette: PondPalette,
    onRaindropPlink?: (wx: number, wz: number) => void,
  ): void {
    const speed = Math.hypot(boatVx, boatVz);
    const wakeHex = rgbToHex(palette.wake);
    const rippleHex = rgbToHex(palette.ripple);
    const fireflyHex = rgbToHex(palette.firefly);
    const lanHex = rgbToHex(palette.lanternGlow);

    // 1. Subtle animated water caustic shimmer tuned per Time-of-Day palette
    const shg = this.shimmerGfx;
    shg.clear();
    const camIso = worldToIso(camX, camZ);
    for (let i = 0; i < 6; i++) {
      const ox = camIso.x + Math.sin(nowSec * 0.28 + i * 1.9) * 320;
      const oy = camIso.y + Math.cos(nowSec * 0.22 + i * 2.3) * 190;
      shg.ellipse(ox, oy, 140 + (i % 3) * 45, 36 + (i % 2) * 18).fill({
        color: wakeHex,
        alpha: 0.026 + Math.sin(nowSec * 0.8 + i) * 0.01,
      });
    }

    // 2. Expanding V-shaped stern wake with inner curved Kelvin foam ribs
    this.wakeTimer -= dt;
    if (speed > 7 && this.wakeTimer <= 0) {
      const sternX = boatX - Math.cos(boatHeading) * 36;
      const sternZ = boatZ - Math.sin(boatHeading) * 26;
      this.wake.push({
        x: sternX,
        z: sternZ,
        nx: -Math.sin(boatHeading),
        nz: Math.cos(boatHeading),
        age: 0,
        maxAge: 2.35 + boatSurge * 0.72,
        speed: speed + boatSurge * 28,
      });
      if (this.wake.length > 68) this.wake.shift();
      this.wakeTimer = 0.062;
    }

    for (let i = this.wake.length - 1; i >= 0; i--) {
      this.wake[i].age += dt;
      if (this.wake[i].age >= this.wake[i].maxAge) this.wake.splice(i, 1);
    }

    const ug = this.underGfx;
    ug.clear();

    if (this.wake.length > 2) {
      for (const side of [-1, 1]) {
        for (let i = 1; i < this.wake.length; i++) {
          const a = this.wake[i - 1];
          const b = this.wake[i];
          const life = 1 - b.age / b.maxAge;
          const spA = 10 + a.age * (26 + a.speed * 0.24);
          const spB = 10 + b.age * (26 + b.speed * 0.24);
          const pA = worldToIso(a.x + a.nx * side * spA, a.z + a.nz * side * spA);
          const pB = worldToIso(b.x + b.nx * side * spB, b.z + b.nz * side * spB);
          ug.moveTo(pA.x, pA.y)
            .lineTo(pB.x, pB.y)
            .stroke({
              width: 1.15 + life * 1.45,
              color: wakeHex,
              alpha: clamp(life * 0.44, 0, 0.5),
              cap: 'round',
            });
        }
      }

      // Inner curved Kelvin foam ribs connecting left & right wake rails
      for (let i = 2; i < this.wake.length; i += 4) {
        const w = this.wake[i];
        const life = 1 - w.age / w.maxAge;
        const sp = 10 + w.age * (26 + w.speed * 0.24);
        const pL = worldToIso(w.x - w.nx * sp * 0.88, w.z - w.nz * sp * 0.88);
        const pR = worldToIso(w.x + w.nx * sp * 0.88, w.z + w.nz * sp * 0.88);
        const pMid = worldToIso(w.x, w.z);
        ug.moveTo(pL.x, pL.y)
          .quadraticCurveTo(pMid.x, pMid.y + 4, pR.x, pR.y)
          .stroke({
            width: 1.0,
            color: wakeHex,
            alpha: clamp(life * 0.22, 0, 0.26),
            cap: 'round',
          });
      }
    }

    // 3. Concentric water ripples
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

    // 4. Logarithmic multi-turn spiral vortex eddies + cavitation bubbles
    for (let i = this.eddies.length - 1; i >= 0; i--) {
      const ed = this.eddies[i];
      ed.age += dt;
      if (ed.age >= ed.maxAge) {
        this.eddies.splice(i, 1);
        continue;
      }
      const p = ed.age / ed.maxAge;
      const iso = worldToIso(ed.x, ed.z);
      const baseA = ed.age * 4.5 * ed.spin;
      const turns = 12;
      for (let s = 0; s < turns; s++) {
        const t0 = s / turns;
        const t1 = (s + 1) / turns;
        const r0 = (ed.r + p * 14) * (0.25 + t0 * 0.85);
        const r1 = (ed.r + p * 14) * (0.25 + t1 * 0.85);
        const a0 = baseA + t0 * Math.PI * 2.6 * ed.spin;
        const a1 = baseA + t1 * Math.PI * 2.6 * ed.spin;
        ug.moveTo(iso.x + Math.cos(a0) * r0, iso.y + Math.sin(a0) * r0 * ISO_SQUASH)
          .lineTo(iso.x + Math.cos(a1) * r1, iso.y + Math.sin(a1) * r1 * ISO_SQUASH)
          .stroke({
            width: 1.2 * (1 - p * 0.5),
            color: wakeHex,
            alpha: (1 - p) * 0.44,
            cap: 'round',
          });
      }
      // Trailing cavitation bubbles
      ug.circle(
        iso.x + Math.cos(baseA + 1.2) * (6 + p * 10),
        iso.y + Math.sin(baseA + 1.2) * (6 + p * 10) * ISO_SQUASH,
        1.4 * (1 - p * 0.4),
      ).fill({ color: 0xeaf4fa, alpha: (1 - p) * 0.55 });
    }

    // 5. Persistent pulsing amber click-to-steer target indicator
    if (clickTarget) {
      const iso = worldToIso(clickTarget.x, clickTarget.z);
      const pulse = 1 + Math.sin(nowSec * 4.2) * 0.14;
      ug.ellipse(iso.x, iso.y, 16 * pulse, 16 * ISO_SQUASH * pulse).stroke({
        width: 1.4,
        color: lanHex,
        alpha: 0.65,
      });
      ug.ellipse(iso.x, iso.y, 6, 6 * ISO_SQUASH).fill({ color: lanHex, alpha: 0.35 });
    }

    // 6. Over-boat layer: smooth sin-faded parabolic droplets & crisp diagonal vector rain streaks
    const og = this.overGfx;
    og.clear();

    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const dr = this.droplets[i];
      dr.age += dt;
      dr.x += dr.vx * dt;
      dr.z += dr.vz * dt;
      dr.vh -= 195 * dt;
      dr.h += dr.vh * dt;
      if (dr.h <= 0) {
        this.spawnRipple(dr.x, dr.z, 13, 0.72, 0.95, 0.5);
        this.droplets.splice(i, 1);
        continue;
      }
      const lifeFrac = clamp(dr.age / Math.max(0.15, dr.maxAge), 0, 1);
      const alpha = Math.sin(lifeFrac * Math.PI) * 0.9;
      const iso = worldToIso(dr.x, dr.z);
      og.circle(iso.x, iso.y - dr.h, dr.size).fill({ color: wakeHex, alpha });
    }

    if (weather === 'rain') {
      this.rainPlinkTimer -= dt;
      for (const rs of this.rainStreaks) {
        rs.wx -= 52 * dt;
        rs.wz += rs.speed * dt;
        if (rs.wz - camZ > 540) {
          this.spawnRipple(rs.wx, rs.wz, 17, 0.78, 0.95, 0.38);
          if (this.rainPlinkTimer <= 0) {
            onRaindropPlink?.(rs.wx, rs.wz);
            this.rainPlinkTimer = 0.24 + Math.random() * 0.28;
          }
          rs.wx = camX + (Math.random() - 0.5) * 1500;
          rs.wz = camZ - 540 - Math.random() * 200;
        }
        const iso = worldToIso(rs.wx, rs.wz);
        og.moveTo(iso.x, iso.y)
          .lineTo(iso.x + 2.8, iso.y - rs.len)
          .stroke({ width: 1.05, color: wakeHex, alpha: 0.42, cap: 'round' });
      }
    }

    // 7. Soft radial-glow PixiJS v8 ParticleContainer fireflies
    const showFireflies = weather === 'fireflies' || weather === 'calm';
    for (const ff of this.fireflies) {
      ff.wx += (ff.vx + Math.sin(nowSec * 0.9 + ff.phase) * 15) * dt;
      ff.wz += (ff.vz + Math.cos(nowSec * 0.7 + ff.phase) * 11) * dt;
      if (Math.abs(ff.wx - camX) > 760) ff.wx = camX + (Math.random() - 0.5) * 1350;
      if (Math.abs(ff.wz - camZ) > 640) ff.wz = camZ + (Math.random() - 0.5) * 1050;
      const iso = worldToIso(ff.wx, ff.wz);
      ff.particle.x = iso.x;
      ff.particle.y = iso.y - 28 - Math.sin(nowSec * 1.45 + ff.phase) * 11;
      ff.particle.tint = fireflyHex;
      const pulse = 0.45 + 0.55 * Math.sin(nowSec * 2.5 + ff.phase);
      const sc = 0.42 + pulse * 0.32;
      ff.particle.scaleX = sc;
      ff.particle.scaleY = sc;
      ff.particle.alpha = showFireflies
        ? weather === 'fireflies'
          ? pulse * 0.95
          : pulse * 0.38
        : 0;
    }
  }
}
