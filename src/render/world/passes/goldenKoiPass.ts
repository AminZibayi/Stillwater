import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import { drawArticulatedFish } from '@/render/world/proceduralArt';
import type { GoldenKoiVisitor } from '@/render/world/worldTypes';
import { pushPointOutsideSolids, steerVelocityAroundSolids } from '@/sim/world/spatialRules';
import type { WorldSim } from '@/sim/world/worldSim';
import { type Container, Sprite, type Texture } from 'pixi.js';
import type { WorldPassContext } from './passContext';

const INK = 0x10161b;

/** Spawns a serene golden koi gliding alongside the skiff for stillness/rain encounters. */
export function spawnGoldenKoiVisitor(
  koi: GoldenKoiVisitor[],
  sim: WorldSim,
  glowPoolTex: Texture,
  subsurfaceLayer: Container,
  boatX: number,
  boatZ: number,
): void {
  if (koi.length >= 2) {
    const oldest = koi.shift();
    oldest?.glow.destroy();
  }
  const angle = sim.rng.next() * Math.PI * 2;
  // Soft additive golden aura riding just beneath the koi on the water surface
  const glow = new Sprite(glowPoolTex);
  glow.anchor.set(0.5);
  glow.blendMode = 'add';
  glow.tint = 0xffc46a;
  glow.scale.set(0.68, 0.4);
  glow.alpha = 0;
  subsurfaceLayer.addChildAt(glow, 0);
  koi.push({
    x: boatX + Math.cos(angle) * 58,
    z: boatZ + Math.sin(angle) * 44,
    vx: Math.cos(angle + 1.4) * 18,
    vz: Math.sin(angle + 1.4) * 14,
    age: 0,
    maxAge: 11,
    phase: sim.rng.next() * Math.PI * 2,
    glow,
  });
}

/** Transient Golden Koi visitors (from Stillness / Raindrop Sanctuary encounters). */
export function renderGoldenKoiPass(ctx: WorldPassContext, koi: GoldenKoiVisitor[]): void {
  const { dt, boatX, boatZ, isVisible, subsurfaceGfx: sg, solids } = ctx;
  for (let i = koi.length - 1; i >= 0; i--) {
    const visitor = koi[i];
    visitor.age += dt;
    if (visitor.age >= visitor.maxAge) {
      visitor.glow.destroy();
      koi.splice(i, 1);
      continue;
    }
    // Graceful slow orbit around the skiff
    const relX = visitor.x - boatX;
    const relZ = visitor.z - boatZ;
    const rDist = Math.hypot(relX, relZ) || 1;
    const tangX = -relZ / rDist;
    const tangZ = relX / rDist;
    const radPull = (64 - rDist) * 0.35;
    visitor.vx = lerp(visitor.vx, tangX * 24 + (relX / rDist) * radPull, Math.min(1, dt * 2.4));
    visitor.vz = lerp(visitor.vz, tangZ * 18 + (relZ / rDist) * radPull, Math.min(1, dt * 2.4));
    if (solids.length > 0) {
      const steered = steerVelocityAroundSolids(
        visitor.x,
        visitor.z,
        visitor.vx,
        visitor.vz,
        16,
        36,
        solids,
        dt,
        130,
      );
      visitor.vx = steered.vx;
      visitor.vz = steered.vz;
    }
    visitor.x += visitor.vx * dt;
    visitor.z += visitor.vz * dt;
    if (solids.length > 0) {
      const clamped = pushPointOutsideSolids(visitor.x, visitor.z, 14, solids);
      if (clamped.pushed) {
        visitor.x = clamped.x;
        visitor.z = clamped.z;
      }
    }
    visitor.phase += dt * 4.2;

    const life = Math.min(1, visitor.age * 1.2) * clamp((visitor.maxAge - visitor.age) / 1.8, 0, 1);
    const iso = worldToIso(visitor.x, visitor.z);
    const koiVisible = isVisible(visitor.x, visitor.z);
    visitor.glow.position.set(iso.x, iso.y);
    visitor.glow.alpha = koiVisible
      ? 0.3 * life * (0.85 + Math.sin(visitor.phase * 0.55) * 0.15)
      : 0;
    if (koiVisible) {
      const ang = Math.atan2(visitor.vz * ISO_SQUASH, visitor.vx);
      drawArticulatedFish(sg, iso.x, iso.y, ang, 18.5, visitor.phase * 1.45, {
        bodyColor: 0xeca844,
        bellyColor: 0xf9ebd0,
        finColor: 0xf7e2b2,
        outlineColor: INK,
        outlineAlpha: 0.78 * life,
        bodyAlpha: 0.94 * life,
        finAlpha: 0.78 * life,
        isKoi: true,
        rippleColor: 0xf6deaa,
      });
    }
  }
}
