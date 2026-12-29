import { toroidalDeltaX, toroidalDeltaZ } from '@/content/biomes';
import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import type { IslandObstacle } from '@/sim/physics/rowingSim';
import { pushPointOutsideSolids, steerVelocityAroundSolids } from '@/sim/world/spatialRules';
import type { Graphics } from 'pixi.js';
import { lerpHexColor } from './color';
import { type SmartGuidanceTarget, selectGuidedCorridorIndices } from './fireflies';

interface DaytimePetal {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  yawSpeed: number;
  phase: number;
  scale: number;
}

const PETAL_COUNT = 12;
const DAYTIME_RECYCLE_DIST = 940;
const DAWN_PETAL_FILL = 0xe6cfc6;
const DAWN_PETAL_SHADE = 0xcdaaa4;
const JADE_PETAL_FILL = 0xece5d2;
const JADE_PETAL_SHADE = 0xd5cbb5;
const PETAL_SHADOW = 0x080e12;
const PETAL_INK = 0x10161b;
const BELL_NUDGE_SEC = 4.0;
const GUIDED_BELL_NEAR_BOAT = 640;
const GUIDED_BELL_COUNT = 7;
const DAYTIME_SEPARATION_DIST = 62;
const DAYTIME_ARRIVAL_SOFT_DIST = 165;
const DAYTIME_ARRIVAL_INNER_DIST = 72;
const PETAL_SOLID_PAD = 8;
const BOAT_HULL_RX = 36;
const BOAT_HULL_RZ = 20;

/**
 * Daytime counterpart to the smart sparse fireflies: quiet flat-ink picture-book
 * petals drifting along the water surface (below islands and the boat) during
 * `dawn`/`jade`, deflecting around island colliders and the boat hull.
 * Sunlit shimmer ticks live in `WaterSurfaceFilter` on the GPU.
 */
export class DaytimePetalsLayer {
  private readonly particles: DaytimePetal[] = [];
  private seeded = false;
  private dayWeight = 0;
  private bellNudgeTimer = 0;
  private bellNudgeX = 0;
  private bellNudgeZ = 0;

  constructor() {
    for (let i = 0; i < PETAL_COUNT; i++) {
      this.particles.push({
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        yaw: Math.random() * Math.PI * 2,
        yawSpeed: (Math.random() - 0.5) * 0.45,
        phase: Math.random() * Math.PI * 2,
        scale: 0.86 + (i % 3) * 0.14,
      });
    }
  }

  /** Water Bell call-and-response for the daytime layer (same 4.0s window as fireflies). */
  public triggerBellNudge(boatX: number, boatZ: number): void {
    this.bellNudgeTimer = BELL_NUDGE_SEC;
    this.bellNudgeX = boatX;
    this.bellNudgeZ = boatZ;
  }

  private pushOutsideBoatHull(
    p: DaytimePetal,
    boatX: number,
    boatZ: number,
    boatVx: number,
    boatVz: number,
  ): void {
    const dx = toroidalDeltaX(boatX, p.x);
    const dz = toroidalDeltaZ(boatZ, p.z);
    const nx = dx / BOAT_HULL_RX;
    const nz = dz / BOAT_HULL_RZ;
    const normSq = nx * nx + nz * nz;
    if (normSq >= 1) return;

    const norm = Math.sqrt(Math.max(normSq, 1e-6));
    const dirX = normSq > 1e-6 ? nx / norm : 1;
    const dirZ = normSq > 1e-6 ? nz / norm : 0;
    p.x = boatX + dirX * (BOAT_HULL_RX + 2);
    p.z = boatZ + dirZ * (BOAT_HULL_RZ + 2);
    const boatSpd = Math.hypot(boatVx, boatVz);
    const wakePush = 14 + Math.min(36, boatSpd * 0.45);
    p.vx += dirX * wakePush;
    p.vz += dirZ * wakePush;
  }

  private seedParticle(
    p: DaytimePetal,
    camX: number,
    camZ: number,
    boatX: number,
    boatZ: number,
    idx: number,
    solids: readonly IslandObstacle[],
  ): void {
    const angle = ((idx + 0.5) / PETAL_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
    const radius = 120 + Math.sqrt(((idx + Math.random()) % PETAL_COUNT) / PETAL_COUNT) * 620;
    p.x = camX + Math.cos(angle) * radius;
    p.z = camZ + Math.sin(angle) * radius * 0.88;
    if (solids.length > 0) {
      const clamped = pushPointOutsideSolids(p.x, p.z, PETAL_SOLID_PAD, solids);
      if (clamped.pushed) {
        p.x = clamped.x;
        p.z = clamped.z;
      }
    }
    this.pushOutsideBoatHull(p, boatX, boatZ, 0, 0);
    p.vx = 5 + Math.random() * 8;
    p.vz = (Math.random() - 0.5) * 5;
    p.yaw = Math.random() * Math.PI * 2;
    p.yawSpeed = (Math.random() - 0.5) * 0.45;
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
    solids: readonly IslandObstacle[] = [],
    boatVx = 0,
    boatVz = 0,
  ): void {
    const targetWeight = clamp((daylightFactor - 0.15) * 1.35, 0, 1);
    this.dayWeight = lerp(this.dayWeight, targetWeight, Math.min(1, dt * 1.4));
    if (this.bellNudgeTimer > 0) {
      this.bellNudgeTimer = Math.max(0, this.bellNudgeTimer - dt);
    }
    if (this.dayWeight <= 0.005) return;

    const bellActive =
      this.bellNudgeTimer > 0 && guidanceTarget !== null && guidanceTarget !== undefined;
    const bellFactor = bellActive ? clamp(this.bellNudgeTimer / BELL_NUDGE_SEC, 0, 1) : 0;

    const guidedCount = guidanceTarget
      ? bellActive
        ? GUIDED_BELL_COUNT
        : clamp(Math.round(4 + guidanceTarget.passiveStrength * 2), 4, 6)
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
    const clampedDay = clamp(daylightFactor, 0, 1);
    const petalFillHex = lerpHexColor(DAWN_PETAL_FILL, JADE_PETAL_FILL, clampedDay);
    const petalShadeHex = lerpHexColor(DAWN_PETAL_SHADE, JADE_PETAL_SHADE, clampedDay);

    for (let idx = 0; idx < this.particles.length; idx++) {
      const p = this.particles[idx];
      const camDx = toroidalDeltaX(camX, p.x);
      const camDz = toroidalDeltaZ(camZ, p.z);
      if (!this.seeded || Math.hypot(camDx, camDz) > DAYTIME_RECYCLE_DIST) {
        this.seedParticle(p, camX, camZ, boatX, boatZ, idx, solids);
        continue;
      }

      const isGuided = Boolean(guidedIdx?.has(idx) && guidanceTarget);
      const nearBellBoat =
        bellActive &&
        Math.hypot(toroidalDeltaX(this.bellNudgeX, p.x), toroidalDeltaZ(this.bellNudgeZ, p.z)) <=
          GUIDED_BELL_NEAR_BOAT;
      const isBellGuided = isGuided && nearBellBoat;

      const wanderMul = isBellGuided ? 0.36 : isGuided ? 0.65 : 1;
      p.yaw += p.yawSpeed * dt * (isGuided ? 0.5 : 1);
      const weave = Math.sin(nowSec * 0.9 + p.phase) * 0.5;
      let ax = (Math.cos(p.yaw + weave) * 7 - p.vx * 0.4) * wanderMul;
      let az = (Math.sin(p.yaw + weave) * 5 - p.vz * 0.4) * wanderMul;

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

      // Steer smoothly around island/shrine/pier colliders before integrating
      if (solids.length > 0) {
        const steered = steerVelocityAroundSolids(
          p.x,
          p.z,
          p.vx,
          p.vz,
          PETAL_SOLID_PAD,
          22,
          solids,
          dt,
          78,
        );
        p.vx = steered.vx;
        p.vz = steered.vz;
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;

      // Hard clamp outside solid shorelines and boat hull so petals never cross onto land or the skiff
      if (solids.length > 0) {
        const clamped = pushPointOutsideSolids(p.x, p.z, PETAL_SOLID_PAD, solids);
        if (clamped.pushed) {
          p.x = clamped.x;
          p.z = clamped.z;
        }
      }
      this.pushOutsideBoatHull(p, boatX, boatZ, boatVx, boatVz);

      const spd = Math.hypot(p.vx, p.vz);
      if (isGuided && spd > 4) {
        const targetYaw = Math.atan2(p.vz, p.vx);
        const diff = Math.atan2(Math.sin(targetYaw - p.yaw), Math.cos(targetYaw - p.yaw));
        p.yaw += diff * Math.min(1, dt * (isBellGuided ? 4.2 : 2.2));
      }

      if (Math.abs(camDx) >= cullHalfW || Math.abs(camDz) >= cullHalfH) continue;

      const iso = worldToIso(p.x, p.z);
      const bobY = Math.sin(nowSec * 1.4 + p.phase) * 0.9;
      const L = 9.2 * p.scale;
      const W = 4.6 * p.scale * (0.86 + 0.14 * Math.sin(nowSec * 1.1 + p.phase));
      const c = Math.cos(p.yaw);
      const s = Math.sin(p.yaw);
      const px = (lx: number, ly: number) => iso.x + lx * c - ly * s;
      const py = (lx: number, ly: number) => iso.y + bobY + (lx * s + ly * c) * ISO_SQUASH;
      const alpha = this.dayWeight * (isBellGuided ? 0.92 : isGuided ? 0.88 : 0.78);

      // Subtle flat water shadow
      gfx
        .ellipse(iso.x + 1.2, iso.y + bobY + 1.8, L * 0.46, W * 0.48 * ISO_SQUASH)
        .fill({ color: PETAL_SHADOW, alpha: alpha * 0.22 });

      // Clean curved teardrop-petal silhouette + muted flat parchment/blush fill + quiet ink rim
      gfx
        .moveTo(px(-L * 0.54, 0), py(-L * 0.54, 0))
        .bezierCurveTo(
          px(-L * 0.18, -W * 1.05),
          py(-L * 0.18, -W * 1.05),
          px(L * 0.26, -W * 0.85),
          py(L * 0.26, -W * 0.85),
          px(L * 0.54, -W * 0.05),
          py(L * 0.54, -W * 0.05),
        )
        .bezierCurveTo(
          px(L * 0.24, W * 0.85),
          py(L * 0.24, W * 0.85),
          px(-L * 0.2, W * 0.98),
          py(-L * 0.2, W * 0.98),
          px(-L * 0.54, 0),
          py(-L * 0.54, 0),
        )
        .closePath()
        .fill({ color: petalFillHex, alpha })
        .stroke({ width: 0.85, color: PETAL_INK, alpha: alpha * 0.62, join: 'round' });

      // Quiet lower-half shade fold (flat 2-tone picture-book shading)
      gfx
        .moveTo(px(-L * 0.5, 0), py(-L * 0.5, 0))
        .quadraticCurveTo(
          px(0, -W * 0.06),
          py(0, -W * 0.06),
          px(L * 0.5, -W * 0.04),
          py(L * 0.5, -W * 0.04),
        )
        .bezierCurveTo(
          px(L * 0.22, W * 0.72),
          py(L * 0.22, W * 0.72),
          px(-L * 0.18, W * 0.82),
          py(-L * 0.18, W * 0.82),
          px(-L * 0.5, 0),
          py(-L * 0.5, 0),
        )
        .closePath()
        .fill({ color: petalShadeHex, alpha: alpha * 0.52 });
    }
    this.seeded = true;
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const p of this.particles) {
      p.x += shiftX;
      p.z += shiftZ;
    }
    this.bellNudgeX += shiftX;
    this.bellNudgeZ += shiftZ;
  }
}
