import type { BiomeId } from '@/content/biomes';
import { CHUNK_SIZE } from '@/core/iso';
import type { StillwaterSaveV1 } from '@/core/saveTypes';
import { toroidalDistance } from '@/core/torus';
import type { SmartGuidanceTarget } from '@/render/vfx/fireflies';
import type { NearbySignaturePropInfo } from '@/sim/missions/missionController';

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
  /** Origin Boathouse pier position. */
  boathouse: { x: number; z: number };
  /** Currently loaded unlit shrine candidates with their biome. */
  unlitShrines: readonly { x: number; z: number; biomeId: BiomeId }[];
  /** Drift bottle placement targets keyed by bottle id. */
  bottleTargets: ReadonlyMap<string, { x: number; z: number }>;
  /** Currently loaded Outpost Pier positions (sundial hosts). */
  outpostPiers: readonly { x: number; z: number }[];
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
    if (!save.tools.wishLanterns && save.litSanctuaries.length > 0) {
      return { ...input.boathouse, passiveStrength: 0.7 };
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
      if (bottle) return { ...bottle, passiveStrength: 0.6 };
    }
    if (save.activeBottleId !== null) {
      const tracked = input.bottleTargets.get(save.activeBottleId);
      if (tracked) return { ...tracked, passiveStrength: 0.55 };
    }
    const pier = nearestOf(boatX, boatZ, input.outpostPiers);
    if (pier) return { ...pier, passiveStrength: 0.55 };
    return null;
  }

  // Post-release: gentle, local, opt-in guidance only
  if (save.activeBottleId !== null) {
    const tracked = input.bottleTargets.get(save.activeBottleId);
    if (tracked && toroidalDistance(boatX, boatZ, tracked.x, tracked.z) <= 1.6 * CHUNK_SIZE) {
      return { ...tracked, passiveStrength: 0.35 };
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
