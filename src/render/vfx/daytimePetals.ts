import { toroidalDeltaX, toroidalDeltaZ } from '@/content/biomes';
import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import type { Graphics } from 'pixi.js';
import { lerpHexColor } from './color';
import { type SmartGuidanceTarget, selectGuidedCorridorIndices } from './fireflies';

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

const PETAL_COUNT = 15;
const GLINT_COUNT = 9;
const DAYTIME_PARTICLE_COUNT = PETAL_COUNT + GLINT_COUNT;
const DAYTIME_RECYCLE_DIST = 940;
const DAWN_PETAL_BLUSH = 0xf7cfc6;
const JADE_PETAL_CREAM = 0xfaf2dc;
const GLINT_GOLD = 0xfff3cf;
const GLINT_GUIDED_GOLD = 0xffe9a6;
const BELL_NUDGE_SEC = 4.0;
const GUIDED_BELL_NEAR_BOAT = 640;
const GUIDED_BELL_COUNT = 8;
const DAYTIME_SEPARATION_DIST = 62;
const DAYTIME_ARRIVAL_SOFT_DIST = 165;
const DAYTIME_ARRIVAL_INNER_DIST = 72;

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

  /** Water Bell call-and-response for the daytime layer (same 4.0s window as fireflies). */
  public triggerBellNudge(boatX: number, boatZ: number): void {
    this.bellNudgeTimer = BELL_NUDGE_SEC;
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
    const bellFactor = bellActive ? clamp(this.bellNudgeTimer / BELL_NUDGE_SEC, 0, 1) : 0;

    // Legible daytime drift: 5–7 petals/glints along the boat→target corridor
    // (8 during Water Bell resonance), kept airy and dispersed.
    const guidedCount = guidanceTarget
      ? bellActive
        ? GUIDED_BELL_COUNT
        : clamp(Math.round(5 + guidanceTarget.passiveStrength * 2), 5, 7)
      : 0;
    const guidedIdx = guidanceTarget
      ? selectGuidedCorridorIndices(
          this.particles,
          boatX,
          boatZ,
          guidanceTarget.x,
          guidanceTarget.z,
          guidedCount,
        )
      : null;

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

      const isGuided = Boolean(guidedIdx?.has(idx) && guidanceTarget);
      const nearBellBoat =
        bellActive &&
        Math.hypot(toroidalDeltaX(this.bellNudgeX, p.x), toroidalDeltaZ(this.bellNudgeZ, p.z)) <=
          GUIDED_BELL_NEAR_BOAT;
      const isBellGuided = isGuided && nearBellBoat;

      // Gentle wind-borne drift with sinusoidal yaw; petals ride lower & slower than glints
      const wanderMul = isBellGuided ? 0.36 : isGuided ? 0.65 : 1;
      p.yaw += p.yawSpeed * dt * (isGuided ? 0.5 : 1);
      const weave = Math.sin(nowSec * 0.9 + p.phase) * 0.5;
      const drift = (p.kind === 'petal' ? 1 : 0.65) * wanderMul;
      let ax = (Math.cos(p.yaw + weave) * 7 - p.vx * 0.4) * drift;
      let az = (Math.sin(p.yaw + weave) * 5 - p.vz * 0.4) * drift;

      if (isGuided && guidanceTarget) {
        const gdx = toroidalDeltaX(p.x, guidanceTarget.x);
        const gdz = toroidalDeltaZ(p.z, guidanceTarget.z);
        const gdist = Math.hypot(gdx, gdz);
        if (gdist > 1) {
          const nX = gdx / gdist;
          const nZ = gdz / gdist;
          const baseAccel = isBellGuided
            ? 66 + 24 * bellFactor
            : 32 + 22 * guidanceTarget.passiveStrength;
          // Taper inward pull smoothly near the landmark and eddy around it instead of clumping.
          const arrivalPull = clamp(
            (gdist - DAYTIME_ARRIVAL_INNER_DIST) /
              (DAYTIME_ARRIVAL_SOFT_DIST - DAYTIME_ARRIVAL_INNER_DIST),
            0,
            1,
          );
          const sway = Math.sin(nowSec * 0.8 + p.phase) * (isBellGuided ? 11 : 14);
          ax += nX * baseAccel * arrivalPull - nZ * sway;
          az += nZ * baseAccel * arrivalPull + nX * sway;
          if (gdist < DAYTIME_ARRIVAL_SOFT_DIST) {
            const swirlDir = idx % 2 === 0 ? 1 : -1;
            const swirlStrength = (1 - arrivalPull) * 18;
            ax += -nZ * swirlDir * swirlStrength;
            az += nX * swirlDir * swirlStrength;
          }
        }
      }

      // Soft personal separation so guided petals & glints stay airy and never pile into one spot.
      for (let j = 0; j < this.particles.length; j++) {
        if (j === idx) continue;
        const other = this.particles[j];
        const sdx = toroidalDeltaX(other.x, p.x);
        const sdz = toroidalDeltaZ(other.z, p.z);
        const sdist = Math.hypot(sdx, sdz);
        if (sdist > 0.5 && sdist < DAYTIME_SEPARATION_DIST) {
          const push = (1 - sdist / DAYTIME_SEPARATION_DIST) * 34;
          ax += (sdx / sdist) * push;
          az += (sdz / sdist) * push;
        }
      }

      p.vx += ax * dt;
      p.vz += az * dt;
      const drag = Math.exp((isGuided ? -0.72 : -0.9) * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.z += p.vz * dt;

      // Gently align guided petals & streaks with their drift velocity for a readable flow
      const spd = Math.hypot(p.vx, p.vz);
      if (isGuided && spd > 4) {
        const targetYaw = Math.atan2(p.vz, p.vx);
        const diff = Math.atan2(Math.sin(targetYaw - p.yaw), Math.cos(targetYaw - p.yaw));
        p.yaw += diff * Math.min(1, dt * (isBellGuided ? 4.2 : 2.2));
      }

      if (Math.abs(camDx) >= cullHalfW || Math.abs(camDz) >= cullHalfH) continue;

      const iso = worldToIso(p.x, p.z);
      if (p.kind === 'petal') {
        // Hand-inked watercolor petal: yaw-rotated four-point leaf sized for dawn/jade clarity
        const c = Math.cos(p.yaw);
        const s = Math.sin(p.yaw);
        const rx = isBellGuided ? 8.4 : isGuided ? 7.8 : 7.0;
        const ry = isBellGuided ? 3.8 : isGuided ? 3.5 : 3.2;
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
        const fillAlpha = this.dayWeight * (isBellGuided ? 0.9 : isGuided ? 0.84 : 0.74);
        gfx.closePath().fill({ color: petalHex, alpha: fillAlpha });
        // Hairline ink rim keeps the watercolor petal legible against dawn blush & jade water.
        gfx.stroke({
          width: 0.75,
          color: 0x5c4a3a,
          alpha: this.dayWeight * (isGuided ? 0.45 : 0.38),
        });
      } else {
        // Elongated sunlit surface glint/streak skimming smoothly on the water plane
        const shimmer = Math.sin((nowSec / p.glintPeriod) * Math.PI * 2 + p.phase);
        const baseGlow = clamp(shimmer, 0, 1) ** 2;
        const glow = isBellGuided
          ? Math.max(baseGlow, 0.58 + 0.22 * bellFactor)
          : isGuided
            ? Math.max(baseGlow, 0.34)
            : baseGlow;
        if (glow > 0.06) {
          const len = (isGuided ? 11 : 9) + glow * (isBellGuided ? 15 : 12);
          const c = Math.cos(p.yaw);
          const s = Math.sin(p.yaw);
          gfx
            .moveTo(iso.x - c * len, iso.y - s * len * ISO_SQUASH)
            .lineTo(iso.x + c * len, iso.y + s * len * ISO_SQUASH)
            .stroke({
              width: 1.3 + glow * (isGuided ? 1.0 : 0.8),
              color: isGuided ? GLINT_GUIDED_GOLD : GLINT_GOLD,
              alpha: clamp(
                glow * this.dayWeight * (isBellGuided ? 0.82 : isGuided ? 0.74 : 0.64),
                0,
                0.9,
              ),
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
