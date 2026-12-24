import { toroidalDeltaX, toroidalDeltaZ } from '@/content/biomes';
import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import type { Graphics } from 'pixi.js';
import { lerpHexColor } from './color';
import type { SmartGuidanceTarget } from './fireflies';

interface DaytimeGuideParticle {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  yawSpeed: number;
  kind: 'petal' | 'glint';
  phase: number;
  glintPeriod: number;
}

const PETAL_COUNT = 10;
const GLINT_COUNT = 6;
const DAYTIME_PARTICLE_COUNT = PETAL_COUNT + GLINT_COUNT;
const DAYTIME_RECYCLE_DIST = 940;
const DAWN_PETAL_BLUSH = 0xf4c8c0;
const JADE_PETAL_CREAM = 0xf2ebd4;
const GLINT_GOLD = 0xfff3cf;

/**
 * Daytime counterpart to the smart sparse fireflies: lightweight wind-borne
 * watercolor petals and delicate sunlit surface glints that skim low across
 * the pond during `dawn`/`jade`. Consumes the exact same passive smart-drift
 * target and Water Bell call-and-response nudge as `FireflySystem`, with a
 * smooth daylight crossfade so guidance never vanishes when the Hour shifts.
 */
export class DaytimePetalsLayer {
  private readonly particles: DaytimeGuideParticle[] = [];
  private seeded = false;
  private dayWeight = 0;
  private bellNudgeTimer = 0;
  private bellNudgeX = 0;
  private bellNudgeZ = 0;

  constructor() {
    for (let i = 0; i < DAYTIME_PARTICLE_COUNT; i++) {
      this.particles.push({
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        yaw: Math.random() * Math.PI * 2,
        yawSpeed: (Math.random() - 0.5) * 0.9,
        kind: i < PETAL_COUNT ? 'petal' : 'glint',
        phase: Math.random() * Math.PI * 2,
        glintPeriod: 2.4 + Math.random() * 2.8,
      });
    }
  }

  /** Water Bell call-and-response for the daytime layer (same 3.0s window as fireflies). */
  public triggerBellNudge(boatX: number, boatZ: number): void {
    this.bellNudgeTimer = 3.0;
    this.bellNudgeX = boatX;
    this.bellNudgeZ = boatZ;
  }

  private seedParticle(p: DaytimeGuideParticle, camX: number, camZ: number, idx: number): void {
    const angle =
      ((idx + 0.5) / DAYTIME_PARTICLE_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
    const radius =
      120 +
      Math.sqrt(((idx + Math.random()) % DAYTIME_PARTICLE_COUNT) / DAYTIME_PARTICLE_COUNT) * 620;
    p.x = camX + Math.cos(angle) * radius;
    p.z = camZ + Math.sin(angle) * radius * 0.88;
    p.vx = 5 + Math.random() * 8;
    p.vz = (Math.random() - 0.5) * 5;
    p.yaw = Math.random() * Math.PI * 2;
    p.yawSpeed = (Math.random() - 0.5) * 0.9;
  }

  public updateAndRender(
    dt: number,
    nowSec: number,
    boatX: number,
    boatZ: number,
    camX: number,
    camZ: number,
    worldViewW: number,
    worldViewH: number,
    daylightFactor: number,
    guidanceTarget: SmartGuidanceTarget | null | undefined,
    gfx: Graphics,
  ): void {
    // Smooth crossfade with the firefly night weight (both overlap during transitions)
    const targetWeight = clamp((daylightFactor - 0.15) * 1.35, 0, 1);
    this.dayWeight = lerp(this.dayWeight, targetWeight, Math.min(1, dt * 1.4));
    // Decay the Water Bell nudge window even while the layer is invisible at night, so a
    // dusk/midnight ring cannot freeze at 3.0s and fire later as a phantom nudge from stale
    // coordinates the moment daylight returns.
    if (this.bellNudgeTimer > 0) {
      this.bellNudgeTimer = Math.max(0, this.bellNudgeTimer - dt);
    }
    if (this.dayWeight <= 0.005) return;

    const bellActive =
      this.bellNudgeTimer > 0 && guidanceTarget !== null && guidanceTarget !== undefined;

    // Passive smart drift: 1–3 particles nearest the boat→target corridor bias gently
    let guidedIdx: ReadonlySet<number> | null = null;
    if (guidanceTarget) {
      const tdx = toroidalDeltaX(boatX, guidanceTarget.x);
      const tdz = toroidalDeltaZ(boatZ, guidanceTarget.z);
      const tdist = Math.hypot(tdx, tdz);
      if (tdist > 60) {
        const dirX = tdx / tdist;
        const dirZ = tdz / tdist;
        const candidates: { idx: number; score: number }[] = [];
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          const fdx = toroidalDeltaX(boatX, p.x);
          const fdz = toroidalDeltaZ(boatZ, p.z);
          const d = Math.hypot(fdx, fdz);
          if (d > 520) continue;
          const along = fdx * dirX + fdz * dirZ;
          if (along < -40) continue;
          candidates.push({ idx: i, score: d - along * 0.5 });
        }
        candidates.sort((a, b) => a.score - b.score);
        guidedIdx = new Set(candidates.slice(0, 3).map((c) => c.idx));
      }
    }

    const cullHalfW = worldViewW * 0.72;
    const cullHalfH = (worldViewH / ISO_SQUASH) * 0.72;
    const petalHex = lerpHexColor(DAWN_PETAL_BLUSH, JADE_PETAL_CREAM, clamp(daylightFactor, 0, 1));

    for (let idx = 0; idx < this.particles.length; idx++) {
      const p = this.particles[idx];
      const camDx = toroidalDeltaX(camX, p.x);
      const camDz = toroidalDeltaZ(camZ, p.z);
      if (!this.seeded || Math.hypot(camDx, camDz) > DAYTIME_RECYCLE_DIST) {
        this.seedParticle(p, camX, camZ, idx);
        continue;
      }

      // Gentle wind-borne drift with sinusoidal yaw; petals ride lower & slower than glints
      p.yaw += p.yawSpeed * dt;
      const weave = Math.sin(nowSec * 0.9 + p.phase) * 0.5;
      const drift = p.kind === 'petal' ? 1 : 0.55;
      let ax = (Math.cos(p.yaw + weave) * 7 - p.vx * 0.4) * drift;
      let az = (Math.sin(p.yaw + weave) * 5 - p.vz * 0.4) * drift;

      if (guidedIdx?.has(idx) && guidanceTarget) {
        const gdx = toroidalDeltaX(p.x, guidanceTarget.x);
        const gdz = toroidalDeltaZ(p.z, guidanceTarget.z);
        const gdist = Math.hypot(gdx, gdz);
        if (gdist > 24) {
          const bdx = toroidalDeltaX(this.bellNudgeX, p.x);
          const bdz = toroidalDeltaZ(this.bellNudgeZ, p.z);
          const nudge = bellActive && Math.hypot(bdx, bdz) <= 480;
          const accel = nudge ? 46 : 16 + 14 * guidanceTarget.passiveStrength;
          ax += (gdx / gdist) * accel;
          az += (gdz / gdist) * accel;
        }
      }

      p.vx += ax * dt;
      p.vz += az * dt;
      const drag = Math.exp(-0.9 * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.z += p.vz * dt;

      if (Math.abs(camDx) >= cullHalfW || Math.abs(camDz) >= cullHalfH) continue;

      const iso = worldToIso(p.x, p.z);
      if (p.kind === 'petal') {
        // Tiny hand-inked watercolor petal: yaw-rotated four-point leaf
        const c = Math.cos(p.yaw);
        const s = Math.sin(p.yaw);
        const rx = 5.6;
        const ry = 2.5;
        const pts: [number, number][] = [
          [-rx, 0],
          [0, -ry],
          [rx, 0],
          [0, ry],
        ];
        gfx.moveTo(iso.x + pts[0][0] * c, iso.y + (pts[0][0] * s + pts[0][1]) * ISO_SQUASH);
        for (let k = 1; k < 4; k++) {
          gfx.lineTo(iso.x + pts[k][0] * c, iso.y + (pts[k][0] * s + pts[k][1]) * ISO_SQUASH);
        }
        gfx.closePath().fill({ color: petalHex, alpha: this.dayWeight * 0.68 });
        // Hairline ink rim keeps the watercolor petal legible against dark jade water.
        gfx.stroke({ width: 0.6, color: 0x5c4a3a, alpha: this.dayWeight * 0.35 });
      } else {
        // Delicate sunlit surface glint: brief shimmering skim on the water plane
        const shimmer = Math.sin((nowSec / p.glintPeriod) * Math.PI * 2 + p.phase);
        const glow = clamp(shimmer, 0, 1) ** 2;
        if (glow > 0.06) {
          const len = 7 + glow * 8;
          const c = Math.cos(p.yaw);
          const s = Math.sin(p.yaw);
          gfx
            .moveTo(iso.x - c * len, iso.y - s * len * ISO_SQUASH)
            .lineTo(iso.x + c * len, iso.y + s * len * ISO_SQUASH)
            .stroke({
              width: 1.1 + glow * 0.7,
              color: GLINT_GOLD,
              alpha: glow * this.dayWeight * 0.58,
              cap: 'round',
            });
        }
      }
    }

    if (!this.seeded) this.seeded = true;
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const p of this.particles) {
      p.x += shiftX;
      p.z += shiftZ;
    }
  }
}
