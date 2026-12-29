import { ISO_SQUASH, worldToIso, worldToIsoInto } from '@/content/palettes';
import { clamp } from '@/core/math';
import type { Graphics } from 'pixi.js';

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

interface GoldenPollen {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  age: number;
  maxAge: number;
  phase: number;
  size: number;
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

/** Spiral oar-entry eddies, drifting petals, golden bloom pollen and Quiet Launch propeller bubbles. */
export class EddySystem {
  private readonly eddies: Eddy[] = [];
  private readonly petals: FloatingPetal[] = [];
  private readonly pollen: GoldenPollen[] = [];
  private readonly propBubbles: PropBubble[] = [];

  public spawnDriveEddy(wx: number, wz: number, spin: number): void {
    this.eddies.push({ x: wx, z: wz, r: 4, age: 0, maxAge: 1.2, spin });
    if (this.eddies.length > 26) this.eddies.shift();
  }

  /** Emits slow curved petals and rising golden pollen motes (replaces giant concentric gold rings). */
  public spawnGoldenPetals(wx: number, wz: number, _spawnRipple?: SpawnRippleFn): void {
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
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const r = 10 + Math.random() * 26;
      const spd = 8 + Math.random() * 18;
      this.pollen.push({
        x: wx + Math.cos(a) * r,
        z: wz + Math.sin(a) * r * ISO_SQUASH,
        h: 2 + Math.random() * 8,
        vx: Math.cos(a) * spd,
        vz: Math.sin(a) * spd * 0.65,
        vh: 12 + Math.random() * 16,
        age: 0,
        maxAge: 1.8 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        size: 1.1 + Math.random() * 1.1,
        tint: i % 3 === 0 ? 0xfae6a8 : 0xf4cc7a,
      });
    }
    while (this.petals.length > 48) this.petals.shift();
    while (this.pollen.length > 56) this.pollen.shift();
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
      const yaw = pt.rot + pt.age * 1.3;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const L = 5.4;
      const W = 2.6;
      const px = (lx: number, ly: number) => iso.x + lx * c - ly * s;
      const py = (lx: number, ly: number) => iso.y - pt.h + (lx * s + ly * c) * 0.7;
      og.moveTo(px(-L, 0), py(-L, 0))
        .bezierCurveTo(
          px(-L * 0.3, -W * 1.1),
          py(-L * 0.3, -W * 1.1),
          px(L * 0.45, -W * 0.9),
          py(L * 0.45, -W * 0.9),
          px(L, 0),
          py(L, 0),
        )
        .bezierCurveTo(
          px(L * 0.45, W * 0.9),
          py(L * 0.45, W * 0.9),
          px(-L * 0.3, W * 1.1),
          py(-L * 0.3, W * 1.1),
          px(-L, 0),
          py(-L, 0),
        )
        .closePath()
        .fill({ color: pt.tint, alpha: clamp(life * 1.3, 0, 0.9) })
        .stroke({ width: 0.7, color: 0x10161b, alpha: clamp(life * 0.7, 0, 0.58), join: 'round' });
    }

    for (let i = this.pollen.length - 1; i >= 0; i--) {
      const m = this.pollen[i];
      m.age += dt;
      if (m.age >= m.maxAge) {
        this.pollen.splice(i, 1);
        continue;
      }
      const p = m.age / m.maxAge;
      m.x += (m.vx + Math.sin(nowSec * 2.1 + m.phase) * 7) * dt;
      m.z += m.vz * dt;
      m.vx *= Math.exp(-1.2 * dt);
      m.vz *= Math.exp(-1.2 * dt);
      m.h += m.vh * dt;
      const fade = Math.sin(p * Math.PI) * (0.72 + 0.28 * Math.sin(nowSec * 5.2 + m.phase));
      const iso = worldToIso(m.x, m.z);
      og.circle(iso.x, iso.y - m.h, m.size * (0.7 + 0.3 * (1 - p))).fill({
        color: m.tint,
        alpha: clamp(fade * 0.82, 0, 0.85),
      });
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
    for (const m of this.pollen) {
      m.x += shiftX;
      m.z += shiftZ;
    }
    for (const pb of this.propBubbles) {
      pb.x += shiftX;
      pb.z += shiftZ;
    }
  }
}
