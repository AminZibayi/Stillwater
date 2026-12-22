import { rgbToHex } from '@/content/palettes';
import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import { getBottleTexture } from '@/render/textures';
import type { WorldSim } from '@/sim/world/worldSim';
import type { WorldPassContext } from './passes/passContext';
import { computeBottleHeave, mixColor, resolveBottleVisualVariant } from './proceduralArt';
import type { DriftBottleActor, PondChunk } from './worldTypes';

/** WorldView-owned hooks the drift-bottle frame renderer calls back into. */
export interface DriftBottleViewHooks {
  chunks: Map<string, PondChunk>;
  syncVisual: (db: DriftBottleActor) => void;
  collect: (ch: PondChunk) => void;
}

/**
 * Drift-bottle story relic frame block: pickup lift choreography, coupled
 * spring-pocket drift with boat-wake impulse, waterline masks, meniscus,
 * caustic glints, and the soft radial surface aura.
 */
export function renderDriftBottle(
  ctx: WorldPassContext,
  ch: PondChunk,
  hooks: DriftBottleViewHooks,
): void {
  const db = ch.driftBottle;
  if (!db) return;
  const { dt, nowSec, boatX, boatZ, boatVx, boatVz, palette, hex, isVisible, cb, sim } = ctx;
  if (db.pickupState === 'collected') {
    db.container.visible = false;
    db.glow.visible = false;
    return;
  }
  if (db.pickupState === 'lifting') {
    db.pickupProgress = Math.min(1, db.pickupProgress + dt / 0.85);
    if (db.pickupProgress >= 1) {
      hooks.collect(ch);
      return;
    }
  }

  const amber = resolveBottleVisualVariant(palette.name, ch.biomeId) === 'amber-glass';
  if ((db.variant === 'amber-glass') !== amber) {
    db.variant = amber ? 'amber-glass' : 'sea-glass';
  }
  hooks.syncVisual(db);

  // Coupled spring-pocket drift + boat-wake impulse coupling
  if (db.pickupState === 'floating') {
    const curBottleX = db.x + db.driftOx;
    const curBottleZ = db.z + db.driftOz;
    const relX = curBottleX - boatX;
    const relZ = curBottleZ - boatZ;
    const dist = Math.hypot(relX, relZ);
    const boatSpd = Math.hypot(boatVx, boatVz);
    if (dist > 0.5 && dist < 150 && boatSpd > 0.5) {
      const w = Math.max(0, 1 - dist / 150);
      const nx = relX / dist;
      const nz = relZ / dist;
      db.vx += nx * w * boatSpd * 0.18 * dt;
      db.vz += nz * w * boatSpd * 0.18 * dt;
      const cross = boatVx * relZ - boatVz * relX;
      const crossSign = cross >= 0 ? 1 : -1;
      db.angularVel += crossSign * w * boatSpd * 0.02 * dt;
    }
    // Soft spring-back toward its quiet pocket of water (k = 0.45)
    db.vx += -db.driftOx * 0.45 * dt;
    db.vz += -db.driftOz * 0.45 * dt;
    db.angularVel += -db.extraTilt * 0.9 * dt;
    const damping = 0.92 ** (Math.min(dt, 0.05) * 60);
    db.vx *= damping;
    db.vz *= damping;
    db.angularVel *= damping;
    db.driftOx += db.vx * dt;
    db.driftOz += db.vz * dt;
    db.extraTilt = clamp(db.extraTilt + db.angularVel * dt, -0.3, 0.3);

    // Clamp to a calm drift pocket and keep clear of solid shoals
    const driftLen = Math.hypot(db.driftOx, db.driftOz);
    if (driftLen > 44) {
      const k = 44 / driftLen;
      db.driftOx *= k;
      db.driftOz *= k;
      db.vx *= 0.5;
      db.vz *= 0.5;
    }
    if (driftLen > 0.01 || Math.abs(db.vx) > 0.01 || Math.abs(db.vz) > 0.01) {
      const bxNow = db.x + db.driftOx;
      const bzNow = db.z + db.driftOz;
      for (const otherChunk of hooks.chunks.values()) {
        for (const isl of otherChunk.islands) {
          const diX = bxNow - isl.x;
          const diZ = bzNow - isl.z;
          const di = Math.hypot(diX, diZ);
          const minClear = isl.r + 16;
          if (di < minClear && di > 0.01) {
            const push = minClear - di;
            db.driftOx += (diX / di) * push;
            db.driftOz += (diZ / di) * push;
            db.vx *= 0.5;
            db.vz *= 0.5;
          }
        }
      }
    }
  }

  const { heave, bobDeriv } = computeBottleHeave(nowSec, db.phase);
  const pickup = db.pickupState === 'lifting';
  // Sync bottle lift directly to the rower's 3-beat grasp (0.38..0.56) and cradle (0.56..1.00)
  const liftRaw = pickup ? clamp((db.pickupProgress - 0.38) / 0.22, 0, 1) : 0;
  const liftProgress = liftRaw < 0.5 ? 4 * liftRaw ** 3 : 1 - (-2 * liftRaw + 2) ** 3 / 2;
  const moveProgress = pickup ? clamp((db.pickupProgress - 0.38) / 0.62, 0, 1) : 0;
  const moveEase = 1 - (1 - moveProgress) ** 3;
  const curX = pickup ? lerp(db.pickupStartX, db.pickupTargetX, moveEase) : db.x + db.driftOx;
  const curZ = pickup ? lerp(db.pickupStartZ, db.pickupTargetZ, moveEase) : db.z + db.driftOz;
  const pickupAlpha = pickup ? clamp(1 - Math.max(0, db.pickupProgress - 0.72) / 0.28, 0, 1) : 1;
  db.container.alpha = pickupAlpha;
  const vis = isVisible(curX, curZ);
  db.container.visible = vis;
  db.glow.visible = vis;
  if (!vis) {
    db.prevBobDeriv = bobDeriv;
    return;
  }

  if (db.pickupState === 'floating' && db.prevBobDeriv < 0 && bobDeriv >= 0) {
    cb.onBottleTroughRipple?.(curX, curZ);
  }
  db.prevBobDeriv = bobDeriv;

  const iso = worldToIso(curX, curZ);
  db.container.position.set(iso.x, iso.y);
  db.container.zIndex = Math.round(curZ) + (pickup ? 1 : 0);

  const waterFade = pickup ? clamp(1 - liftProgress * 1.4, 0, 1) : 1;

  // 1. Submerged shadow + refraction tint swaying out-of-phase with the bob (fades on lift)
  const shadowGfx = db.shadowGfx;
  shadowGfx.clear();
  if (waterFade > 0.01) {
    const shadowSway = Math.sin(nowSec * 1.35 + db.phase + 0.65) * 1.5;
    shadowGfx
      .ellipse(
        4 + shadowSway * 0.65,
        6 + Math.cos(nowSec * 1.05 + db.phase + 0.65) * 1.1,
        15.5,
        15.5 * 0.44,
      )
      .fill({ color: mixColor(0x0b181d, palette.water, 0.35), alpha: 0.2 * waterFade });
    shadowGfx
      .ellipse(4.4 + shadowSway * 0.3, 5.2, 10.5, 10.5 * 0.37)
      .fill({ color: rgbToHex(palette.patchDark), alpha: 0.18 * waterFade });
  }

  // Hover cue: slow-breathing warm ripple ring
  const hoverGfx = db.hoverRingGfx;
  hoverGfx.clear();
  if (db.hovered && db.pickupState === 'floating') {
    const ringR = 20 + Math.sin(nowSec * 2.4) * 2.2;
    const ringColor = mixColor(hex.lanHex, [244, 234, 212], 0.4);
    hoverGfx.ellipse(0, 3.5, ringR, ringR * ISO_SQUASH).stroke({
      width: 1.15,
      color: ringColor,
      alpha: 0.38,
      cap: 'round',
    });
  }

  // Release waterline clipping masks as soon as the bottle lifts out of the pond
  const upperWrap = db.bottleSprite.parent;
  const lowerWrap = db.submergedSprite.parent;
  if (pickup && liftProgress > 0.02) {
    if (upperWrap && upperWrap.mask !== null) {
      upperWrap.mask = null;
      // An unassigned mask Graphics becomes a normal child and would flash as a white rectangle.
      db.upperMaskGfx.visible = false;
    }
    if (lowerWrap) {
      if (lowerWrap.mask !== null) {
        lowerWrap.mask = null;
        db.lowerMaskGfx.visible = false;
      }
      lowerWrap.visible = false;
    }
  } else if (!pickup && Boolean(getBottleTexture(db.variant))) {
    if (upperWrap && upperWrap.mask === null) {
      db.upperMaskGfx.visible = true;
      upperWrap.mask = db.upperMaskGfx;
    }
    if (lowerWrap) {
      if (lowerWrap.mask === null) {
        db.lowerMaskGfx.visible = true;
        lowerWrap.mask = db.lowerMaskGfx;
      }
      lowerWrap.visible = true;
    }
  }

  // 2/3/5. Bottle rig: illustrated PNGs already sit at ~30deg tilt, so only add subtle wave pitch
  db.rig.position.set(0, lerp(heave, 0, moveProgress) - liftProgress * 16);
  const baseTilt = Math.sin(db.phase * 0.7) * 0.04;
  const liftUpright = liftProgress * 0.42;
  db.rig.rotation =
    baseTilt * (1 - liftProgress) +
    (bobDeriv * 0.045 + db.extraTilt) * (1 - liftProgress) +
    liftUpright;
  const bottleScale = lerp(1, 0.86, liftProgress);
  db.rig.scale.set(bottleScale);
  const lightTint = mixColor(0xffffff, palette.lanternGlow, 0.14);
  db.bottleSprite.tint = lightTint;
  db.submergedSprite.tint = mixColor(0xffffff, palette.water, 0.66);
  db.submergedSprite.alpha = 0.55 * waterFade;

  // 4. Delicate foam meniscus arc lapping the glass-water intersection (fades on lift)
  const mg = db.meniscusGfx;
  mg.clear();
  if (waterFade > 0.01) {
    const waterlineY = 4.5 + Math.sin(nowSec * 1.8 + db.phase) * 0.45;
    const meniscusColor = mixColor(hex.rippleHex, [244, 239, 226], 0.5);
    mg.moveTo(-14.5, waterlineY)
      .quadraticCurveTo(0, waterlineY + 4.2, 14.5, waterlineY)
      .stroke({ width: 1.05, color: meniscusColor, alpha: 0.48 * waterFade, cap: 'round' });
    mg.moveTo(-9.5, waterlineY + 0.35)
      .quadraticCurveTo(-4.5, waterlineY + 2.4, -0.5, waterlineY + 2.85)
      .stroke({ width: 0.68, color: 0xf4efe2, alpha: 0.28 * waterFade, cap: 'round' });
  }

  // 5b. Quiet caustic sparkle breathing on the upper glass shoulder
  const glintWrap = db.glintGfx.parent;
  if (db.glintPlay >= 0 && !pickup) {
    db.glintPlay += dt;
    const gp = db.glintPlay / 1.15;
    if (gp >= 1) {
      db.glintPlay = -1;
      db.glintTimer = 5.2 + sim.rng.next() * 2.4;
      db.glintGfx.clear();
      if (glintWrap) glintWrap.visible = false;
    } else {
      if (glintWrap) glintWrap.visible = true;
      const ga = Math.sin(gp * Math.PI) ** 1.6 * 0.55;
      const gr = 1.6 + Math.sin(gp * Math.PI) * 2.2;
      const gx = -4.5 + gp * 5.0;
      const gy = -9.5 + gp * 1.8;
      db.glintGfx.clear();
      db.glintGfx
        .circle(gx, gy, gr * 1.8)
        .fill({ color: 0xfff8e6, alpha: ga * 0.28 })
        .moveTo(gx - gr * 1.5, gy)
        .lineTo(gx + gr * 1.5, gy)
        .moveTo(gx, gy - gr * 1.5)
        .lineTo(gx, gy + gr * 1.5)
        .stroke({ width: 0.85, color: 0xfffcf2, alpha: ga, cap: 'round' });
    }
  } else if (pickup) {
    db.glintGfx.clear();
    if (glintWrap) glintWrap.visible = false;
  } else {
    db.glintTimer -= dt;
    if (db.glintTimer <= 0) {
      db.glintPlay = 0;
    }
  }

  // Soft radial aura following the water surface (fades cleanly on lift)
  db.glow.position.set(iso.x, iso.y - 1 + heave * 0.22);
  db.glow.tint = hex.lanHex;
  db.glow.alpha =
    ((db.hovered ? 0.22 : 0.14) + Math.sin(nowSec * 2.2 + db.phase) * 0.04) *
    ctx.lanternGlowMul *
    pickupAlpha;
}

/** Finds the nearest visible, floating drift bottle within `hitRadius` world units. */
export function findDriftBottleAt(
  chunks: Map<string, PondChunk>,
  worldX: number,
  worldZ: number,
  hitRadius: number,
): { id: string; x: number; z: number } | null {
  if (!Number.isFinite(hitRadius) || hitRadius <= 0) return null;
  let best: { id: string; x: number; z: number; dist: number } | null = null;
  for (const ch of chunks.values()) {
    const db = ch.driftBottle;
    if (!db || db.pickupState !== 'floating' || !db.container.visible) continue;
    const bx = db.x + db.driftOx;
    const bz = db.z + db.driftOz;
    const dist = Math.hypot(bx - worldX, bz - worldZ);
    if (dist <= hitRadius && (!best || dist < best.dist)) {
      best = { id: db.id, x: bx, z: bz, dist };
    }
  }
  return best ? { id: best.id, x: best.x, z: best.z } : null;
}

/** Marks one bottle id as hovered (or clears hover with null) across wrapped chunk copies. */
export function setHoveredBottle(chunks: Map<string, PondChunk>, bottleId: string | null): void {
  for (const ch of chunks.values()) {
    const db = ch.driftBottle;
    if (!db) continue;
    db.hovered =
      bottleId !== null &&
      db.id === bottleId &&
      db.pickupState === 'floating' &&
      db.container.visible;
  }
}

/** Returns the current drifted position of a bottle nearest to `(nearX, nearZ)` for live approach tracking. */
export function getDriftBottlePositionNear(
  chunks: Map<string, PondChunk>,
  bottleId: string,
  nearX: number,
  nearZ: number,
): { x: number; z: number } | null {
  let best: { x: number; z: number; d: number } | null = null;
  for (const ch of chunks.values()) {
    const db = ch.driftBottle;
    if (!db || db.id !== bottleId || db.pickupState !== 'floating') continue;
    const bx = db.x + db.driftOx;
    const bz = db.z + db.driftOz;
    const d = Math.hypot(bx - nearX, bz - nearZ);
    if (!best || d < best.d) best = { x: bx, z: bz, d };
  }
  return best ? { x: best.x, z: best.z } : null;
}

/** Finalizes collection of one bottle in its chunk, queueing the `bottleCollected` event. */
export function collectDriftBottleActor(
  chunks: Map<string, PondChunk>,
  ch: PondChunk,
  sim: WorldSim,
  dispose: (db: DriftBottleActor) => void,
): void {
  const db = ch.driftBottle;
  if (!db) return;
  const { id } = db;
  const x = db.x + db.driftOx;
  const z = db.z + db.driftOz;
  sim.collectedBottles.add(id);
  dispose(db);
  ch.driftBottle = undefined;
  for (const other of chunks.values()) {
    if (other.driftBottle?.id === id) {
      dispose(other.driftBottle);
      other.driftBottle = undefined;
    }
  }
  sim.events.push({ kind: 'bottleCollected', bottleId: id, x, z });
}

/** Finalizes collection of a drift bottle id in any chunk, queuing a `bottleCollected` event. */
export function collectDriftBottleById(
  chunks: Map<string, PondChunk>,
  sim: WorldSim,
  bottleId: string,
  dispose: (db: DriftBottleActor) => void,
): boolean {
  for (const ch of chunks.values()) {
    if (ch.driftBottle?.id === bottleId) {
      collectDriftBottleActor(chunks, ch, sim, dispose);
      return true;
    }
  }
  return false;
}

/** Starts the shared 0.85s visual pickup lift and returns the bottle's current world anchor. */
export function beginDriftBottlePickupById(
  chunks: Map<string, PondChunk>,
  bottleId: string,
  boatX: number,
  boatZ: number,
  boatFacing: number,
): { x: number; z: number } | null {
  for (const ch of chunks.values()) {
    const db = ch.driftBottle;
    if (!db || db.id !== bottleId || db.pickupState !== 'floating') continue;
    const x = db.x + db.driftOx;
    const z = db.z + db.driftOz;
    db.pickupState = 'lifting';
    db.pickupProgress = 0;
    db.pickupStartX = x;
    db.pickupStartZ = z;
    db.pickupTargetX = boatX + boatFacing * 9;
    db.pickupTargetZ = boatZ + 3;
    db.hovered = false;
    return { x, z };
  }
  return null;
}
