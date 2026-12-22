import { getBiomeCurrentAt } from '@/content/biomes';
import type { WeatherMode } from '@/content/palettes';
import { clamp, lerp } from '@/core/math';
import type { SimEvent } from './worldEvents';

interface SimWishLanternOrbit {
  x: number;
  z: number;
  angle: number;
}

interface SimWishLantern {
  id: number;
  x: number;
  z: number;
  releasedX: number;
  releasedZ: number;
  hullTouched: boolean;
  vx: number;
  vz: number;
  age: number;
  phase: number;
  orbitTarget?: SimWishLanternOrbit;
}

export interface SimWishLanternWakeSample {
  x: number;
  z: number;
  age: number;
  maxAge: number;
  speed: number;
}

export interface SimWishLanternSolid {
  x: number;
  z: number;
  r: number;
}

export interface WishLanternStepInput {
  dt: number;
  nowSec: number;
  boatX: number;
  boatZ: number;
  boatVx: number;
  boatVz: number;
  boatFacing: number;
  weather: WeatherMode;
  wake: readonly SimWishLanternWakeSample[];
  wakeStride: number;
  solids: readonly SimWishLanternSolid[];
}

export interface WishLanternStepHooks {
  emit(event: SimEvent): void;
  /** Lights the first unlit Offering Shrine within 115u and emits `lanternLit`. */
  tryLightOfferingLantern(
    x: number,
    z: number,
  ): { id: string; x: number; z: number; pitchIdx: number } | null;
  /** Checks the 3 Origin finale plinths; lights/fires a plinth and emits when first touched. */
  checkFinalePlinth(x: number, z: number): { plinthIdx: 0 | 1 | 2; x: number; z: number } | null;
  /** Finds an Offering Rock / Hollow Stump that softly sucks nearby lanterns into orbit. */
  findOrbitProp(x: number, z: number): { x: number; z: number } | null;
}

interface WishLanternSpawnResult {
  id: number;
  evictedId: number | null;
}

const WISH_LANTERN_CAP = 16;

/**
 * Pixi-free deterministic wish-lantern drift, hull sweep, solid separation,
 * and lantern-lantern separation. Spawn randomness is injected as `rng: () => number`
 * so `WorldSim` can route it through its seeded stream.
 */
export class WishLanternSim {
  public readonly lanterns: SimWishLantern[] = [];
  private nextId = 1;

  public spawn(wx: number, wz: number, rng: () => number): WishLanternSpawnResult {
    const id = this.nextId++;
    this.lanterns.push({
      id,
      x: wx,
      z: wz,
      releasedX: wx,
      releasedZ: wz,
      hullTouched: false,
      vx: 6.5 + (rng() - 0.5) * 4,
      vz: -3.5 + (rng() - 0.5) * 4,
      age: 0,
      phase: rng() * Math.PI * 2,
    });

    let evictedId: number | null = null;
    if (this.lanterns.length > WISH_LANTERN_CAP) {
      const old = this.lanterns.shift();
      if (old) evictedId = old.id;
    }
    return { id, evictedId };
  }

  public remove(id: number): boolean {
    const idx = this.lanterns.findIndex((lantern) => lantern.id === id);
    if (idx < 0) return false;
    this.lanterns.splice(idx, 1);
    return true;
  }

  public get(id: number): SimWishLantern | undefined {
    return this.lanterns.find((lantern) => lantern.id === id);
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const wl of this.lanterns) {
      wl.x += shiftX;
      wl.z += shiftZ;
      if (wl.orbitTarget) {
        wl.orbitTarget.x += shiftX;
        wl.orbitTarget.z += shiftZ;
      }
    }
  }

  public orbit(lantern: SimWishLantern, centerX: number, centerZ: number): void {
    if (lantern.orbitTarget) return;
    lantern.orbitTarget = {
      x: centerX,
      z: centerZ,
      angle: Math.atan2(lantern.z - centerZ, lantern.x - centerX),
    };
  }

  public step(input: WishLanternStepInput, hooks: WishLanternStepHooks): void {
    const {
      dt,
      nowSec,
      boatX,
      boatZ,
      boatVx,
      boatVz,
      boatFacing,
      weather,
      wake,
      wakeStride,
      solids,
    } = input;
    const stride = Number.isFinite(wakeStride) && wakeStride > 0 ? Math.floor(wakeStride) : 1;

    for (let i = 0; i < this.lanterns.length; i++) {
      const wl = this.lanterns[i];
      wl.age += dt;

      if (wl.orbitTarget) {
        // Gentle tranquil spiral orbit around offering rock / hollow stump
        wl.orbitTarget.angle += dt * 0.65;
        const ox = wl.orbitTarget.x + Math.cos(wl.orbitTarget.angle) * 44;
        const oz = wl.orbitTarget.z + Math.sin(wl.orbitTarget.angle) * 36;
        wl.x = lerp(wl.x, ox, Math.min(1, dt * 2.2));
        wl.z = lerp(wl.z, oz, Math.min(1, dt * 2.2));
        wl.vx = 0;
        wl.vz = 0;
      } else {
        // Biome water current + gentle directional Breeze drift + decay of boat-imparted sweep velocity
        const wlCur = getBiomeCurrentAt(wl.x, wl.z, nowSec);
        const breezeVx = weather === 'breeze' ? 14.5 : 0;
        const breezeVz = weather === 'breeze' ? -6.5 : 0;
        const baseVx = 1.8 + breezeVx + wlCur.vx * 0.55 + Math.sin(nowSec * 0.65 + wl.phase) * 2.2;
        const baseVz = -0.8 + breezeVz + wlCur.vz * 0.55 + Math.cos(nowSec * 0.55 + wl.phase) * 1.8;
        wl.vx = lerp(wl.vx, baseVx, Math.min(1, dt * 1.4));
        wl.vz = lerp(wl.vz, baseVz, Math.min(1, dt * 1.4));

        // Boat wake gently nudges nearby wish lanterns
        if (Math.hypot(boatX - wl.x, boatZ - wl.z) < 220) {
          for (let wi = 0; wi < wake.length; wi += stride) {
            const wk = wake[wi];
            const spread = 10 + wk.age * (24 + wk.speed * 0.22);
            const wd = Math.hypot(wl.x - wk.x, wl.z - wk.z);
            if (Math.abs(wd - spread) < 22 && wd > 1) {
              const push = (1 - wk.age / wk.maxAge) * clamp(wk.speed / 55, 0.2, 1.2) * 26;
              wl.vx += ((wl.x - wk.x) / wd) * push * dt;
              wl.vz += ((wl.z - wk.z) / wd) * push * dt;
              break;
            }
          }
        }

        wl.x += wl.vx * dt;
        wl.z += wl.vz * dt;

        // Earned Offering Shrine ignition: floating Wish Lantern drifts within 115u
        const offering = hooks.tryLightOfferingLantern(wl.x, wl.z);
        if (offering) {
          this.orbit(wl, offering.x, offering.z);
        }

        // Stamp 10 Finale: check 3 sunken hexagonal plinths around Origin harbor triangle
        const plinth = hooks.checkFinalePlinth(wl.x, wl.z);
        if (plinth) {
          this.orbit(wl, plinth.x, plinth.z);
        }

        // Smooth suction into tranquil orbit when approaching an offering rock or hollow stump
        const orbitProp = hooks.findOrbitProp(wl.x, wl.z);
        if (orbitProp) {
          this.orbit(wl, orbitProp.x, orbitProp.z);
        }
      }

      // Prevent boat from passing through wish lanterns: smoothly sweep/push them aside
      if (!wl.orbitTarget) {
        const bdx = wl.x - boatX;
        const bdz = wl.z - boatZ;
        const bDist = Math.hypot(bdx, bdz);
        const boatMinDist = 42;
        if (bDist < boatMinDist) {
          wl.hullTouched = true;
          const nx = bDist > 0.01 ? bdx / bDist : boatFacing;
          const nz = bDist > 0.01 ? bdz / bDist : 1;
          const pen = boatMinDist - bDist;
          wl.x += nx * pen;
          wl.z += nz * pen;
          // Impart smooth sweeping momentum from the hull
          wl.vx += nx * (36 + pen * 3.5) + boatVx * 0.35;
          wl.vz += nz * (36 + pen * 3.5) + boatVz * 0.35;
        }
      }

      // Slide wish lanterns cleanly around islands & stone lanterns (never overlap!)
      for (const s of solids) {
        const sdx = wl.x - s.x;
        const sdz = wl.z - s.z;
        const sDist = Math.hypot(sdx, sdz);
        const sMin = s.r + 12;
        if (sDist < sMin && sDist > 0.01) {
          const nx = sdx / sDist;
          const nz = sdz / sDist;
          wl.x = s.x + nx * sMin;
          wl.z = s.z + nz * sMin;
          const vn = wl.vx * nx + wl.vz * nz;
          if (vn < 0) {
            wl.vx -= nx * vn * 1.15;
            wl.vz -= nz * vn * 1.15;
          }
        }
      }

      // Separate wish lanterns from each other so they never stack
      for (let j = i + 1; j < this.lanterns.length; j++) {
        const other = this.lanterns[j];
        const odx = other.x - wl.x;
        const odz = other.z - wl.z;
        const oDist = Math.hypot(odx, odz);
        const oMin = 22;
        if (oDist < oMin && oDist > 0.01) {
          const nx = odx / oDist;
          const nz = odz / oDist;
          const push = (oMin - oDist) * 0.5;
          wl.x -= nx * push;
          wl.z -= nz * push;
          other.x += nx * push;
          other.z += nz * push;
        }
      }
    }
  }

  public clear(): void {
    this.lanterns.length = 0;
  }
}
