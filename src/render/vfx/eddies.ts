import type { Graphics } from 'pixi.js';
import { ISO_SQUASH, worldToIso, worldToIsoInto } from '../../content/palettes';
import { clamp } from '../../sim/physics/rowingSim';

interface Eddy {
  x: number;
  z: number;
  r: number;
  age: number;
  maxAge: number;
  spin: number;
}

interface FloatingPetal {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  age: number;
  maxAge: number;
  rot: number;
  tint: number;
}

interface PropBubble {
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  age: number;
  maxAge: number;
}

type SpawnRippleFn = (
  x: number,
  z: number,
  maxR?: number,
  maxAge?: number,
  width?: number,
  alpha?: number,
  colorOverride?: number,
) => void;

/** Spiral oar-entry eddies, drifting petals and Quiet Launch propeller bubbles. */
export class EddySystem {
  private readonly eddies: Eddy[] = [];
  private readonly petals: FloatingPetal[] = [];
  private readonly propBubbles: PropBubble[] = [];

  public spawnDriveEddy(wx: number, wz: number, spin: number): void {
    this.eddies.push({ x: wx, z: wz, r: 4, age: 0, maxAge: 1.2, spin });
    if (this.eddies.length > 26) this.eddies.shift();
  }

  /** Emits celebratory golden ripples and slow drifting petals for rituals & blooms. */
  public spawnGoldenPetals(wx: number, wz: number, spawnRipple: SpawnRippleFn): void {
    spawnRipple(wx, wz, 195, 3.0, 1.9, 0.82, 0xf2c27c);
    spawnRipple(wx, wz, 128, 2.3, 1.3, 0.64, 0xf5dcb0);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 16 + Math.random() * 24;
      this.petals.push({
        x: wx + Math.cos(a) * 8,
        z: wz + Math.sin(a) * 6,
        h: 6 + Math.random() * 10,
        vx: Math.cos(a) * spd,
        vz: Math.sin(a) * spd * 0.75,
        vh: 26 + Math.random() * 22,
        age: 0,
        maxAge: 2.2 + Math.random() * 1.1,
        rot: Math.random() * Math.PI * 2,
        tint: i % 3 === 0 ? 0xf6cf7c : 0xeebcc4,
      });
    }
    while (this.petals.length > 48) this.petals.shift();
  }

  /** Lush shower of golden and pale-silver petals for the Stamp 10 finale. */
  public spawnConvergencePetals(wx: number, wz: number): void {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const spd = 22 + Math.random() * 38;
      this.petals.push({
        x: wx + Math.cos(a) * 10,
        z: wz + Math.sin(a) * 7,
        h: 8 + Math.random() * 14,
        vx: Math.cos(a) * spd,
        vz: Math.sin(a) * spd * 0.75,
        vh: 34 + Math.random() * 28,
        age: 0,
        maxAge: 2.8 + Math.random() * 1.4,
        rot: Math.random() * Math.PI * 2,
        tint: i % 3 === 0 ? 0xf6cf7c : i % 3 === 1 ? 0xdce8f2 : 0xf4e4b8,
      });
    }
    while (this.petals.length > 72) this.petals.shift();
  }

  /** Emits fine cream cavitation bubbles behind the Quiet Launch brass prop (zero exhaust smoke). */
  public spawnPropBubbles(
    wx: number,
    wz: number,
    dirX: number,
    dirZ: number,
    throttle: number,
  ): void {
    const count = throttle > 0.55 ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 0.7;
      const ca = Math.cos(spread);
      const sa = Math.sin(spread);
      const spd = 12 + Math.random() * 18 * throttle;
      this.propBubbles.push({
        x: wx + (Math.random() - 0.5) * 6,
        z: wz + (Math.random() - 0.5) * 5,
        vx: (dirX * ca - dirZ * sa) * spd,
        vz: (dirX * sa + dirZ * ca) * spd,
        r: 1.1 + Math.random() * 1.1,
        age: 0,
        maxAge: 0.75 + Math.random() * 0.55,
      });
    }
    while (this.propBubbles.length > 56) this.propBubbles.shift();
  }

  public updateUnder(dt: number, ug: Graphics, wakeStrokeHex: number, wakeHex: number): void {
    // Delicate spiral vortex right at oar entry (1 batched polyline stroke per eddy, zero-alloc)
    const eddyIso = { x: 0, y: 0 };
    for (let i = this.eddies.length - 1; i >= 0; i--) {
      const ed = this.eddies[i];
      ed.age += dt;
      if (ed.age >= ed.maxAge) {
        this.eddies.splice(i, 1);
        continue;
      }
      const p = ed.age / ed.maxAge;
      worldToIsoInto(ed.x, ed.z, eddyIso);
      const baseA = ed.age * 4.2 * ed.spin;
      const turns = 10;
      const rStart = (ed.r + p * 11) * 0.22;
      ug.moveTo(
        eddyIso.x + Math.cos(baseA) * rStart,
        eddyIso.y + Math.sin(baseA) * rStart * ISO_SQUASH,
      );
      for (let s = 1; s <= turns; s++) {
        const t1 = s / turns;
        const r1 = (ed.r + p * 11) * (0.22 + t1 * 0.82);
        const a1 = baseA + t1 * Math.PI * 2.4 * ed.spin;
        ug.lineTo(eddyIso.x + Math.cos(a1) * r1, eddyIso.y + Math.sin(a1) * r1 * ISO_SQUASH);
      }
      ug.stroke({
        width: 0.95 * (1 - p * 0.5),
        color: wakeStrokeHex,
        alpha: (1 - p) * 0.36,
        cap: 'round',
      });
    }

    // Quiet Launch delicate stern prop cavitation bubbles
    for (let i = this.propBubbles.length - 1; i >= 0; i--) {
      const pb = this.propBubbles[i];
      pb.age += dt;
      if (pb.age >= pb.maxAge) {
        this.propBubbles.splice(i, 1);
        continue;
      }
      pb.x += pb.vx * dt;
      pb.z += pb.vz * dt;
      pb.vx *= Math.exp(-2.8 * dt);
      pb.vz *= Math.exp(-2.8 * dt);
      const life = 1 - pb.age / pb.maxAge;
      const iso = worldToIso(pb.x, pb.z);
      ug.circle(iso.x, iso.y, pb.r * (0.85 + (1 - life) * 0.45))
        .fill({ color: 0xf4efe2, alpha: life * 0.48 })
        .stroke({ width: 0.65, color: wakeHex, alpha: life * 0.42 });
    }
  }

  public updatePetals(dt: number, og: Graphics, nowSec: number): void {
    for (let i = this.petals.length - 1; i >= 0; i--) {
      const pt = this.petals[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.petals.splice(i, 1);
        continue;
      }
      pt.x += (pt.vx + Math.sin(nowSec * 2.4 + pt.rot) * 9) * dt;
      pt.z += pt.vz * dt;
      pt.vx *= Math.exp(-1.1 * dt);
      pt.vz *= Math.exp(-1.1 * dt);
      pt.vh = Math.max(-12, pt.vh - 36 * dt);
      pt.h = Math.max(0, pt.h + pt.vh * dt);
      const life = 1 - pt.age / pt.maxAge;
      const iso = worldToIso(pt.x, pt.z);
      og.ellipse(iso.x, iso.y - pt.h, 3.1, 1.7)
        .fill({ color: pt.tint, alpha: clamp(life * 1.3, 0, 0.92) })
        .stroke({ width: 0.7, color: 0x10161b, alpha: clamp(life * 0.8, 0, 0.65) });
    }
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const ed of this.eddies) {
      ed.x += shiftX;
      ed.z += shiftZ;
    }
    for (const pt of this.petals) {
      pt.x += shiftX;
      pt.z += shiftZ;
    }
    for (const pb of this.propBubbles) {
      pb.x += shiftX;
      pb.z += shiftZ;
    }
  }
}
