import { CHUNK_SIZE } from '@/core/iso';
import { clamp } from '@/core/math';
import type {
  NearbySanctuaryInfo,
  NearbySignaturePropInfo,
} from '@/sim/missions/missionController';
import type { IslandObstacle } from '@/sim/physics/rowingSim';
import { BOATHOUSE_LAYOUT } from '@/sim/world/chunkTopology';
import type { SimPadLeapState } from '@/sim/world/simChunkGameplay';
import type { WorldSim } from '@/sim/world/worldSim';
import type {
  DriftBottleActor,
  FireflyAnchor,
  LotusBudBloomInfo,
  NearbySignaturePropHit,
  PondChunk,
  WorldCallbacks,
} from './worldTypes';

/** Collects every solid island, stone lantern, prop, and pier collider into the steering cache. */
export function computeActiveIslands(chunks: Map<string, PondChunk>): IslandObstacle[] {
  const out: IslandObstacle[] = [];
  for (const ch of chunks.values()) {
    for (const isl of ch.islands) {
      out.push({
        x: isl.x,
        z: isl.z,
        r: isl.r,
        rx: isl.steerRx,
        rz: isl.steerRz,
      });
    }
    // Water-anchored stone lanterns are standalone solid obstacles; island-mounted shrines
    // are already enclosed by their host island obstacle.
    if (!ch.lantern.mountedOnIsland) {
      out.push({
        x: ch.lantern.x,
        z: ch.lantern.z,
        r: ch.lantern.r,
        rx: ch.lantern.rx,
        rz: ch.lantern.rz,
      });
    }
    if (ch.signatureProp) {
      for (const col of ch.signatureProp.colliders) {
        out.push({
          x: col.x,
          z: col.z,
          r: col.r,
          rx: col.rx ?? col.r,
          rz: col.rz ?? col.r,
        });
      }
    }
    if (ch.pier) {
      for (const col of ch.pier.colliders) {
        out.push({
          x: col.x,
          z: col.z,
          r: col.r,
          rx: col.rx ?? col.r,
          rz: col.rz ?? col.r,
        });
      }
    }
  }
  return out;
}

export function getNearestUnlitLantern(
  chunks: Map<string, PondChunk>,
  wx: number,
  wz: number,
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const ch of chunks.values()) {
    if (ch.lantern.lit) continue;
    const d = Math.hypot(ch.lantern.x - wx, ch.lantern.z - wz);
    if (d < bestDist) {
      bestDist = d;
      best = { x: ch.lantern.x, z: ch.lantern.z };
    }
  }
  return best;
}

export function getNearbySignatureProp(
  chunks: Map<string, PondChunk>,
  wx: number,
  wz: number,
  maxDist = 175,
): NearbySignaturePropHit | null {
  let best: NearbySignaturePropHit | null = null;
  for (const ch of chunks.values()) {
    const prop = ch.signatureProp;
    if (!prop) continue;
    const dist = Math.hypot(prop.x - wx, prop.z - wz);
    if (dist <= maxDist && (!best || dist < best.dist)) {
      best = { type: prop.type, canonKey: ch.canonKey, x: prop.x, z: prop.z, dist };
    }
  }
  return best;
}

export function getNearbySignatureProps(
  chunks: Map<string, PondChunk>,
  wx: number,
  wz: number,
  maxDist = 260,
): NearbySignaturePropInfo[] {
  const out: NearbySignaturePropInfo[] = [];
  for (const ch of chunks.values()) {
    const prop = ch.signatureProp;
    if (!prop) continue;
    if (Math.hypot(prop.x - wx, prop.z - wz) <= maxDist) {
      out.push({
        type: prop.type,
        x: prop.x,
        z: prop.z,
        biomeId: ch.biome.id,
        chunkKey: ch.canonKey,
      });
    }
  }
  return out;
}

export function getNearestSanctuaryInfo(
  chunks: Map<string, PondChunk>,
  wx: number,
  wz: number,
  maxDist = 480,
): NearbySanctuaryInfo | null {
  let best: NearbySanctuaryInfo | null = null;
  let bestDist = maxDist;
  for (const ch of chunks.values()) {
    const d = Math.hypot(ch.lantern.x - wx, ch.lantern.z - wz);
    if (d <= bestDist) {
      bestDist = d;
      best = {
        id: ch.lantern.id,
        x: ch.lantern.x,
        z: ch.lantern.z,
        biomeId: ch.biome.id,
      };
    }
  }
  return best;
}

/** True when the boat is within 145u of any lit Shrine or any Mooring Pier. */
export function isNearLanternRefillPoint(
  chunks: Map<string, PondChunk>,
  boatX: number,
  boatZ: number,
): boolean {
  for (const ch of chunks.values()) {
    if (ch.lantern.lit && Math.hypot(ch.lantern.x - boatX, ch.lantern.z - boatZ) <= 145) {
      return true;
    }
    if (ch.pier && Math.hypot(ch.pier.x - boatX, ch.pier.z - boatZ) <= 145) {
      return true;
    }
  }
  return false;
}

/**
 * Returns up to 48 nearby world-space anchors (lit Shrines, reed beds, willow canopies,
 * and island banks) within 900u of the boat so world-space fireflies drift around living landmarks.
 */
export function getFireflyAnchors(
  chunks: Map<string, PondChunk>,
  boatX: number,
  boatZ: number,
): FireflyAnchor[] {
  const maxDist = 900;
  const candidates: { anchor: FireflyAnchor; score: number }[] = [];

  const consider = (
    x: number,
    z: number,
    kind: FireflyAnchor['kind'],
    priorityBias: number,
  ): void => {
    const dist = Math.hypot(x - boatX, z - boatZ);
    if (dist <= maxDist) {
      candidates.push({
        anchor: { x, z, kind },
        score: dist - priorityBias,
      });
    }
  };

  for (const ch of chunks.values()) {
    if (ch.lantern.lit) {
      consider(ch.lantern.x, ch.lantern.z, 'shrine', 260);
    }
    if (ch.signatureProp?.type === 'willow_canopy') {
      consider(ch.signatureProp.x, ch.signatureProp.z, 'willow', 210);
    }
    for (const reed of ch.reeds) {
      consider(reed.x, reed.z, 'reed', 20);
    }
    for (const isl of ch.islands) {
      consider(isl.x, isl.z, 'bank', 45);
    }
    if (ch.pier?.kind === 'boathouse') {
      const ox = ch.pier.x - BOATHOUSE_LAYOUT.pierX;
      const oz = ch.pier.z - BOATHOUSE_LAYOUT.pierZ;
      consider(BOATHOUSE_LAYOUT.isletX + ox, BOATHOUSE_LAYOUT.isletZ + oz, 'bank', 60);
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  const limit = Math.min(48, candidates.length);
  const out: FireflyAnchor[] = new Array(limit);
  for (let i = 0; i < limit; i++) {
    out[i] = candidates[i].anchor;
  }
  return out;
}

export function getNearestLanternWarmth(
  chunks: Map<string, PondChunk>,
  sim: WorldSim,
  boatX: number,
  boatZ: number,
): number {
  let best = 0;
  for (const ch of chunks.values()) {
    if (!ch.lantern.lit) continue;
    const d = Math.hypot(ch.lantern.x - boatX, ch.lantern.z - boatZ);
    best = Math.max(best, clamp(1 - d / 260, 0, 1));
  }
  for (const wl of sim.wishLanterns.lanterns) {
    const d = Math.hypot(wl.x - boatX, wl.z - boatZ);
    best = Math.max(best, clamp(1 - d / 190, 0, 0.8));
  }
  return best;
}

export function countNearbySources(
  chunks: Map<string, PondChunk>,
  sim: WorldSim,
  boatX: number,
  boatZ: number,
): number {
  let count = 0;
  for (const ch of chunks.values()) {
    if (ch.lantern.lit && Math.hypot(ch.lantern.x - boatX, ch.lantern.z - boatZ) < 520) count++;
    for (const p of ch.pads) {
      if (p.frog?.present && Math.hypot(p.x - boatX, p.z - boatZ) < 420) count++;
    }
    for (const f of ch.fish) {
      if (Math.hypot(f.x - boatX, f.z - boatZ) < 380) count++;
    }
  }
  return count + sim.wishLanterns.lanterns.length;
}

/** WorldView-owned hooks the pointer-interaction resolver calls back into. */
interface WorldInteractionHooks {
  disposeWishLanternView: (id: number) => void;
  triggerFrogLeap: (pad: SimPadLeapState, dx: number, dz: number, cb?: WorldCallbacks) => void;
}

const WISH_LANTERN_HIT_RADIUS = 34;
const WISH_LANTERN_RECLAIM_RANGE = 135;

/** Finds a collectible drifting wish lantern under the pointer within reclaim range of the boat. */
export function findWishLanternAt(
  sim: WorldSim,
  wx: number,
  wz: number,
  boatX: number,
  boatZ: number,
  hitScale = 1,
): { id: number; x: number; z: number } | null {
  const scale = Number.isFinite(hitScale) && hitScale > 0 ? hitScale : 1;
  const lanterns = sim.wishLanterns.lanterns;
  for (let i = lanterns.length - 1; i >= 0; i--) {
    const wl = lanterns[i];
    if (
      Math.hypot(wx - wl.x, wz - wl.z) < WISH_LANTERN_HIT_RADIUS * scale &&
      Math.hypot(boatX - wl.x, boatZ - wl.z) < WISH_LANTERN_RECLAIM_RANGE
    ) {
      return wl;
    }
  }
  return null;
}

/** Direct click hit-testing against nearby wish lanterns (reclaim), stone lanterns, frogs, and fish. */
export function tryWorldInteraction(
  sim: WorldSim,
  wx: number,
  wz: number,
  boatX: number,
  boatZ: number,
  cb: WorldCallbacks | undefined,
  hitScale: number,
  hooks: WorldInteractionHooks,
): boolean {
  const scale = Number.isFinite(hitScale) && hitScale > 0 ? hitScale : 1;

  // 0. Nearby drifting wish lantern click -> reclaim back into boat!
  const hitLantern = findWishLanternAt(sim, wx, wz, boatX, boatZ, scale);
  if (hitLantern) {
    hooks.disposeWishLanternView(hitLantern.id);
    sim.reclaimWishLantern(hitLantern.id);
    return true;
  }

  for (const ch of sim.chunkGameplay.values()) {
    // 1. Stone lantern click
    const lan = ch.lantern;
    if (Math.hypot(wx - lan.x, wz - lan.z) < 52 * scale) {
      if (!lan.lit) {
        sim.inspectShrine(lan.id, 'click');
      }
      return true;
    }

    // 2. Frog click -> leap & croak
    for (const pad of ch.pads) {
      if (pad.frog?.present && !pad.frog.leaping) {
        const fx = pad.x + pad.ox;
        const fz = pad.z + pad.oz;
        if (Math.hypot(wx - fx, wz - fz) < (pad.r + 18) * scale) {
          hooks.triggerFrogLeap(pad, fx - wx, fz - wz, cb);
          return true;
        }
      }
    }

    // 3. Swimming fish click -> breach & splash
    for (const f of ch.fish) {
      if (!f.breaching && Math.hypot(wx - f.x, wz - f.z) < 42 * scale) {
        sim.triggerFishBreach(f);
        return true;
      }
    }
  }
  return false;
}

/** Water chime echoes off acoustic Shrines (within 220 * rangeMul) & startles fish into leaping. */
export function triggerChimeWave(
  chunks: Map<string, PondChunk>,
  sim: WorldSim,
  wx: number,
  wz: number,
  rangeMul = 1.0,
): void {
  const echoRadius = 220 * rangeMul;
  for (const ch of chunks.values()) {
    const lan = ch.lantern;
    const dist = Math.hypot(lan.x - wx, lan.z - wz);
    if (lan.shrineAct === 'acoustic' && dist < echoRadius) {
      const delaySec = clamp(dist * 1.4, 140, 720) / 1000;
      sim.timers.schedule(sim.timeSec + delaySec, ch.key, lan.id);
    } else if (!lan.lit && dist < echoRadius) {
      sim.inspectShrine(lan.id, 'wrong_chime');
    }

    for (const f of ch.fish) {
      const fd = Math.hypot(f.x - wx, f.z - wz);
      if (!f.breaching && fd < 280) {
        sim.triggerFishBreach(f);
      }
    }
  }
}

/** Awakens one concentric lotus bud near (wx, wz) inside Lotus Basin; returns bloom info. */
export function awakenLotusBudNear(
  chunks: Map<string, PondChunk>,
  sim: WorldSim,
  wx: number,
  wz: number,
  radius = 165,
): LotusBudBloomInfo | null {
  for (const ch of chunks.values()) {
    const prop = ch.signatureProp;
    if (!prop || prop.type !== 'giant_lotus_altar') continue;
    if (Math.hypot(prop.x - wx, prop.z - wz) <= radius) {
      const prev = prop.lotusAwakenedCount ?? 0;
      if (prev < 5) {
        prop.lotusAwakenedCount = prev + 1;
        const newlyBloomed = prop.lotusAwakenedCount === 5;
        if (newlyBloomed) {
          sim.bloomedLotusIds.add(ch.canonKey);
        }
        return {
          id: ch.canonKey,
          canonKey: ch.canonKey,
          count: prop.lotusAwakenedCount,
          newlyBloomed,
          x: prop.x,
          z: prop.z,
        };
      }
      return {
        id: ch.canonKey,
        canonKey: ch.canonKey,
        count: 5,
        newlyBloomed: false,
        x: prop.x,
        z: prop.z,
      };
    }
  }
  return null;
}

/** WorldView-owned hooks for spawning/disposing the gated finale bottle actor. */
interface FinaleBottleHooks {
  disposeDriftBottle: (db: DriftBottleActor) => void;
  createFinaleBottle: (ch: PondChunk, ox: number, oz: number) => DriftBottleActor;
}

/** Gates spawning of Finale Bottle #10 (`bottle_02_bells`) beside the restored Boathouse slip. */
export function applyFinaleBottleUnlock(
  chunks: Map<string, PondChunk>,
  sim: WorldSim,
  unlocked: boolean,
  hooks: FinaleBottleHooks,
): void {
  sim.setFinaleBottleUnlocked(unlocked);
  if (!unlocked) {
    for (const ch of chunks.values()) {
      if (ch.driftBottle?.id === 'bottle_02_bells') {
        hooks.disposeDriftBottle(ch.driftBottle);
        ch.driftBottle = undefined;
      }
    }
    return;
  }
  if (sim.collectedBottles.has('bottle_02_bells')) return;
  for (const ch of chunks.values()) {
    if (ch.canonicalCx === 0 && ch.canonicalCz === 0 && !ch.driftBottle) {
      const ox = ch.cx * CHUNK_SIZE;
      const oz = ch.cz * CHUNK_SIZE;
      ch.driftBottle = hooks.createFinaleBottle(ch, ox, oz);
    }
  }
}
