import { type BiomeId, getNearestSundialPierWorldPos } from '@/content/biomes';
import { CHUNK_SIZE } from '@/core/iso';
import type { StillwaterSaveV1 } from '@/core/saveTypes';
import { toroidalDistance } from '@/core/torus';
import type { SmartGuidanceTarget } from '@/render/vfx/fireflies';
import type { NearbySignaturePropInfo } from '@/sim/missions/missionController';
import type { WorldSim } from '@/sim/world/worldSim';

export interface SmartGuidanceInput {
  save: Pick<
    StillwaterSaveV1,
    | 'onboardingReleased'
    | 'tools'
    | 'litSanctuaries'
    | 'awakenedWaters'
    | 'bottlesFound'
    | 'activeBottleId'
  >;
  boatX: number;
  boatZ: number;
  /** Lantern Cove's first Stone Shrine (canonical chunk 0,0). */
  firstShrine: { x: number; z: number };
  /** Currently loaded unlit shrine candidates with their biome. */
  unlitShrines: readonly { x: number; z: number; biomeId: BiomeId }[];
  /**
   * Drift bottle placements keyed by bottle id. `x`/`z` is the floating bottle's
   * pickup spot; `targetX`/`targetZ` is its Signature Prop puzzle location (where the
   * compass clue star and spatial beacon point once the bottle is tracked).
   */
  bottleTargets: ReadonlyMap<string, { x: number; z: number; targetX: number; targetZ: number }>;
  /** Currently loaded Outpost Pier positions that host a Stone Sundial. */
  outpostPiers: readonly { x: number; z: number }[];
  /** Deterministic global fallback Sundial pier when none are currently streamed. */
  fallbackSundialPier?: { x: number; z: number };
}

function nearestOf(
  boatX: number,
  boatZ: number,
  candidates: readonly { x: number; z: number }[],
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const c of candidates) {
    const d = toroidalDistance(boatX, boatZ, c.x, c.z);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

/**
 * Resolves the single prioritized environmental guidance objective for smart
 * sparse fireflies / daytime petals. While onboarding is unreleased the target
 * follows the continuous 5–10 minute arc; after release it stays gentle and
 * local (tracked bottle or nearby unlit shrine). Returns null when no
 * meaningful objective exists.
 */
export function resolveSmartGuidanceTarget(input: SmartGuidanceInput): SmartGuidanceTarget | null {
  const { save, boatX, boatZ } = input;

  if (!save.onboardingReleased) {
    if (!save.tools.waterBell) {
      return { ...input.firstShrine, passiveStrength: 0.75 };
    }
    if (!save.awakenedWaters.includes('lantern_cove')) {
      const coveShrine = nearestOf(
        boatX,
        boatZ,
        input.unlitShrines.filter((s) => s.biomeId === 'lantern_cove'),
      );
      if (coveShrine) return { ...coveShrine, passiveStrength: 0.65 };
    }
    if (save.bottlesFound.length === 0) {
      const bottle = input.bottleTargets.get('bottle_01_flute');
      // Not collected yet: guide to the bottle's floating pickup spot, not its puzzle target.
      if (bottle) return { x: bottle.x, z: bottle.z, passiveStrength: 0.6 };
    }
    if (save.activeBottleId !== null) {
      const tracked = input.bottleTargets.get(save.activeBottleId);
      // Tracked: guide to the Signature Prop puzzle target so fireflies agree with the
      // compass clue star and spatial beacon instead of pulling back to empty pickup water.
      if (tracked) return { x: tracked.targetX, z: tracked.targetZ, passiveStrength: 0.55 };
    }
    const pier = nearestOf(boatX, boatZ, input.outpostPiers) ?? input.fallbackSundialPier ?? null;
    if (pier) return { ...pier, passiveStrength: 0.55 };
    return null;
  }

  // Post-release: gentle, local, opt-in guidance only
  if (save.activeBottleId !== null) {
    const tracked = input.bottleTargets.get(save.activeBottleId);
    if (
      tracked &&
      toroidalDistance(boatX, boatZ, tracked.targetX, tracked.targetZ) <= 1.6 * CHUNK_SIZE
    ) {
      return { x: tracked.targetX, z: tracked.targetZ, passiveStrength: 0.35 };
    }
  }
  const nearbyShrine = nearestOf(
    boatX,
    boatZ,
    input.unlitShrines.filter((s) => toroidalDistance(boatX, boatZ, s.x, s.z) <= 1.4 * CHUNK_SIZE),
  );
  if (nearbyShrine) return { ...nearbyShrine, passiveStrength: 0.3 };
  return null;
}

/** Loads currently-streamed unlit shrines with their biome for guidance targeting. */
export function collectUnlitShrineCandidates(
  worldSim: WorldSim,
): { x: number; z: number; biomeId: BiomeId }[] {
  const out: { x: number; z: number; biomeId: BiomeId }[] = [];
  for (const ch of worldSim.chunkGameplay.values()) {
    if (!ch.lantern.lit) {
      out.push({ x: ch.lantern.x, z: ch.lantern.z, biomeId: ch.biomeId });
    }
  }
  return out;
}

/** Loads currently-streamed Outpost Pier positions that host a Stone Sundial. */
export function collectOutpostPierCandidates(worldSim: WorldSim): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (const ch of worldSim.chunkGameplay.values()) {
    if (ch.pier?.kind === 'outpost' && ch.pier.hasSundial) {
      out.push({ x: ch.pier.x, z: ch.pier.z });
    }
  }
  return out;
}

/** Resolves smart guidance directly from the live simulation state and save snapshot. */
export function resolveGuidanceForWorld(
  save: SmartGuidanceInput['save'],
  sim: {
    boat: { x: number; z: number };
    firstShrine: { x: number; z: number };
    bottlePlacementMap: SmartGuidanceInput['bottleTargets'];
    world: { sim: WorldSim };
  },
): SmartGuidanceTarget | null {
  return resolveSmartGuidanceTarget({
    save,
    boatX: sim.boat.x,
    boatZ: sim.boat.z,
    firstShrine: sim.firstShrine,
    unlitShrines: collectUnlitShrineCandidates(sim.world.sim),
    bottleTargets: sim.bottlePlacementMap,
    outpostPiers: collectOutpostPierCandidates(sim.world.sim),
    fallbackSundialPier: getNearestSundialPierWorldPos(sim.boat.x, sim.boat.z),
  });
}

/** Returns true when `(wx, wz)` lies strictly inside a chunk by at least `margin` world units. */
export function isWellInsideChunk(wx: number, wz: number, margin = 18): boolean {
  const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  return lx >= margin && lx <= CHUNK_SIZE - margin && lz >= margin && lz <= CHUNK_SIZE - margin;
}

/** Returns true during the gentle slack-tide phase of the pond's rhythmic tidal cycle. */
export function isSlackTideNow(nowSec: number): boolean {
  const tide = Math.sin(nowSec * 0.22);
  return Math.abs(tide) < 0.3;
}

/** Resolves which vertex (0 | 1 | 2) of a nearby Giant Lotus Altar triangle the boat occupies. */
export function findLotusTriangleCornerIndex(
  bx: number,
  bz: number,
  nearbyProps: readonly NearbySignaturePropInfo[],
): 0 | 1 | 2 | undefined {
  const altar = nearbyProps.find((p) => p.type === 'giant_lotus_altar');
  if (!altar) return undefined;
  const triR = 180;
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
    const cx = altar.x + Math.cos(a) * triR;
    const cz = altar.z + Math.sin(a) * triR;
    if (toroidalDistance(bx, bz, cx, cz) <= 68) {
      return i as 0 | 1 | 2;
    }
  }
  return undefined;
}
