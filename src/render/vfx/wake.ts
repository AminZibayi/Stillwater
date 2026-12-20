import type { Graphics } from 'pixi.js';
import { worldToIso } from '../../content/palettes';
import { clamp } from '../../sim/physics/rowingSim';

export interface WakeSample {
  x: number;
  z: number;
  nx: number;
  nz: number;
  age: number;
  maxAge: number;
  speed: number;
}

/**
 * Stride used when prop-less skiff visual coupling loops sample the dense wake ring buffer.
 * Kept at 3 during structural refactoring; the fixed-step feel retune lowers it to 1.
 */
export const wakeSampleStride = 3;

/** Ring buffer of wake samples plus the soft crescent ribbon renderer. */
export class WakeSystem {
  public readonly samples: WakeSample[] = [];
  private wakeTimer = 0;

  constructor() {
    // Pre-seed whisper-quiet crescent wake on frame 1
    for (let i = 0; i < 12; i++) {
      const age = (11 - i) * 0.14;
      this.samples.push({
        x: -36 - (11 - i) * 9,
        z: 0,
        nx: 0,
        nz: 1,
        age,
        maxAge: 2.2,
        speed: 42,
      });
    }
  }

  public update(
    dt: number,
    boatX: number,
    boatZ: number,
    boatVx: number,
    boatVz: number,
    boatHeading: number,
    boatSurge: number,
  ): void {
    const speed = Math.hypot(boatVx, boatVz);
    this.wakeTimer -= dt;
    if (speed > 7 && this.wakeTimer <= 0) {
      const sternX = boatX - Math.cos(boatHeading) * 35;
      const sternZ = boatZ - Math.sin(boatHeading) * 24;
      this.samples.push({
        x: sternX,
        z: sternZ,
        nx: -Math.sin(boatHeading),
        nz: Math.cos(boatHeading),
        age: 0,
        maxAge: 2.15 + boatSurge * 0.55,
        speed: speed + boatSurge * 24,
      });
      if (this.samples.length > 42) this.samples.shift();
      this.wakeTimer = 0.11;
    }

    for (let i = this.samples.length - 1; i >= 0; i--) {
      this.samples[i].age += dt;
      if (this.samples[i].age >= this.samples[i].maxAge) this.samples.splice(i, 1);
    }
  }

  public render(ug: Graphics, wakeStrokeHex: number, silentGlideAlpha: number): void {
    for (let i = 0; i < this.samples.length; i++) {
      const w = this.samples[i];
      const life = 1 - w.age / w.maxAge;
      const sp = 9 + w.age * (22 + w.speed * 0.21);
      const pL = worldToIso(w.x - w.nx * sp, w.z - w.nz * sp);
      const pR = worldToIso(w.x + w.nx * sp, w.z + w.nz * sp);
      // Softly bowed crescent ripple behind stern
      const backX = -w.nz * (4 + w.age * 5);
      const backZ = w.nx * (4 + w.age * 5);
      const pMid = worldToIso(w.x + backX, w.z + backZ);
      ug.moveTo(pL.x, pL.y)
        .quadraticCurveTo(pMid.x, pMid.y, pR.x, pR.y)
        .stroke({
          width: 0.85 + life * 0.65,
          color: wakeStrokeHex,
          alpha: clamp(life * (0.32 + silentGlideAlpha * 0.08), 0, 0.4),
          cap: 'round',
        });
    }
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const w of this.samples) {
      w.x += shiftX;
      w.z += shiftZ;
    }
  }
}
