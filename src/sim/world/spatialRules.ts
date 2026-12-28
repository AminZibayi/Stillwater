import {
  type BiomeId,
  getBiomeAt,
  getChunkLanternWorldPos,
  getChunkPierWorldPos,
  getChunkSignaturePropWorldPos,
  hasOutpostPier,
} from '@/content/biomes';
import { CHUNK_SIZE } from '@/core/iso';
import { wrapChunkX, wrapChunkZ } from '@/core/torus';
import type { IslandObstacle } from '@/sim/physics/rowingSim';

export type SpatialEntityClass =
  | 'terrain'
  | 'shrine'
  | 'pier'
  | 'solid_prop'
  | 'soft_prop'
  | 'pad_lotus'
  | 'reeds'
  | 'boat'
  | 'floating_actor'
  | 'surface_debris'
  | 'subsurface'
  | 'airborne';

export type SpatialRelation =
  | 'mount'
  | 'forbid'
  | 'underpass'
  | 'overlap'
  | 'separate_zsort'
  | 'overpass';

export type RenderTier =
  | 'water'
  | 'subsurface'
  | 'water_surface'
  | 'terrain'
  | 'entity'
  | 'light'
  | 'air';

export const ENTITY_RENDER_TIER: Record<SpatialEntityClass, RenderTier> = {
  terrain: 'terrain',
  shrine: 'entity',
  pier: 'entity',
  solid_prop: 'entity',
  soft_prop: 'water_surface',
  pad_lotus: 'water_surface',
  reeds: 'entity',
  boat: 'entity',
  floating_actor: 'entity',
  surface_debris: 'water_surface',
  subsurface: 'subsurface',
  airborne: 'air',
};

/**
 * Canonical entity-vs-entity interaction matrix.
 * Read as `SPATIAL_INTERACTION_MATRIX[rowEntity][colEntity]`.
 */
export const SPATIAL_INTERACTION_MATRIX: Record<
  SpatialEntityClass,
  Record<SpatialEntityClass, SpatialRelation>
> = {
  terrain: {
    terrain: 'forbid',
    shrine: 'mount',
    pier: 'forbid',
    solid_prop: 'forbid',
    soft_prop: 'forbid',
    pad_lotus: 'forbid',
    reeds: 'forbid',
    boat: 'forbid',
    floating_actor: 'forbid',
    surface_debris: 'forbid',
    subsurface: 'forbid',
    airborne: 'underpass',
  },
  shrine: {
    terrain: 'mount',
    shrine: 'forbid',
    pier: 'forbid',
    solid_prop: 'forbid',
    soft_prop: 'forbid',
    pad_lotus: 'forbid',
    reeds: 'forbid',
    boat: 'separate_zsort',
    floating_actor: 'separate_zsort',
    surface_debris: 'forbid',
    subsurface: 'forbid',
    airborne: 'underpass',
  },
  pier: {
    terrain: 'forbid',
    shrine: 'forbid',
    pier: 'forbid',
    solid_prop: 'forbid',
    soft_prop: 'forbid',
    pad_lotus: 'forbid',
    reeds: 'forbid',
    boat: 'separate_zsort',
    floating_actor: 'separate_zsort',
    surface_debris: 'forbid',
    subsurface: 'forbid',
    airborne: 'underpass',
  },
  solid_prop: {
    terrain: 'forbid',
    shrine: 'forbid',
    pier: 'forbid',
    solid_prop: 'forbid',
    soft_prop: 'forbid',
    pad_lotus: 'forbid',
    reeds: 'forbid',
    boat: 'separate_zsort',
    floating_actor: 'separate_zsort',
    surface_debris: 'forbid',
    subsurface: 'forbid',
    airborne: 'underpass',
  },
  soft_prop: {
    terrain: 'forbid',
    shrine: 'forbid',
    pier: 'forbid',
    solid_prop: 'forbid',
    soft_prop: 'forbid',
    pad_lotus: 'forbid',
    reeds: 'overlap',
    boat: 'overlap',
    floating_actor: 'overlap',
    surface_debris: 'overlap',
    subsurface: 'overlap',
    airborne: 'underpass',
  },
  pad_lotus: {
    terrain: 'forbid',
    shrine: 'forbid',
    pier: 'forbid',
    solid_prop: 'forbid',
    soft_prop: 'forbid',
    pad_lotus: 'overlap',
    reeds: 'overlap',
    boat: 'overlap',
    floating_actor: 'overlap',
    surface_debris: 'overlap',
    subsurface: 'overlap',
    airborne: 'underpass',
  },
  reeds: {
    terrain: 'forbid',
    shrine: 'forbid',
    pier: 'forbid',
    solid_prop: 'forbid',
    soft_prop: 'overlap',
    pad_lotus: 'overlap',
    reeds: 'overlap',
    boat: 'overlap',
    floating_actor: 'overlap',
    surface_debris: 'overlap',
    subsurface: 'overlap',
    airborne: 'underpass',
  },
  boat: {
    terrain: 'forbid',
    shrine: 'separate_zsort',
    pier: 'separate_zsort',
    solid_prop: 'separate_zsort',
    soft_prop: 'overlap',
    pad_lotus: 'overlap',
    reeds: 'overlap',
    boat: 'forbid',
    floating_actor: 'overlap',
    surface_debris: 'overlap',
    subsurface: 'overlap',
    airborne: 'underpass',
  },
  floating_actor: {
    terrain: 'forbid',
    shrine: 'separate_zsort',
    pier: 'separate_zsort',
    solid_prop: 'separate_zsort',
    soft_prop: 'overlap',
    pad_lotus: 'overlap',
    reeds: 'overlap',
    boat: 'overlap',
    floating_actor: 'overlap',
    surface_debris: 'overlap',
    subsurface: 'overlap',
    airborne: 'underpass',
  },
  surface_debris: {
    terrain: 'forbid',
    shrine: 'forbid',
    pier: 'forbid',
    solid_prop: 'forbid',
    soft_prop: 'overlap',
    pad_lotus: 'underpass',
    reeds: 'underpass',
    boat: 'underpass',
    floating_actor: 'underpass',
    surface_debris: 'overlap',
    subsurface: 'overlap',
    airborne: 'underpass',
  },
  subsurface: {
    terrain: 'forbid',
    shrine: 'forbid',
    pier: 'forbid',
    solid_prop: 'forbid',
    soft_prop: 'underpass',
    pad_lotus: 'underpass',
    reeds: 'underpass',
    boat: 'underpass',
    floating_actor: 'underpass',
    surface_debris: 'underpass',
    subsurface: 'overlap',
    airborne: 'underpass',
  },
  airborne: {
    terrain: 'overpass',
    shrine: 'overpass',
    pier: 'overpass',
    solid_prop: 'overpass',
    soft_prop: 'overpass',
    pad_lotus: 'overpass',
    reeds: 'overpass',
    boat: 'overpass',
    floating_actor: 'overpass',
    surface_debris: 'overpass',
    subsurface: 'overpass',
    airborne: 'overlap',
  },
};

export interface IslandExtents {
  rx: number;
  rz: number;
  maxVisualR: number;
  safePlateauRx: number;
  safePlateauRz: number;
  safePlateauR: number;
}

/**
 * Computes conservative outer visual and inner safe-mounting ellipse radii for an island,
 * accounting for biome stretch (`whispering_reeds`) and contour wobble (`moonlit_inlet`).
 */
export function computeIslandExtents(biomeId: BiomeId, r: number): IslandExtents {
  const xStretch = biomeId === 'whispering_reeds' ? 1.42 : 1.0;
  const zStretch = biomeId === 'whispering_reeds' ? 0.68 : 1.0;
  const minWob = biomeId === 'moonlit_inlet' ? 0.74 : 0.84;
  const maxWob = biomeId === 'moonlit_inlet' ? 1.04 : 1.14;
  const rx = r * xStretch * maxWob;
  const rz = r * zStretch * maxWob;
  const safePlateauRx = r * xStretch * minWob * 0.72;
  const safePlateauRz = r * zStretch * minWob * 0.72;
  return {
    rx,
    rz,
    maxVisualR: Math.max(rx, rz),
    safePlateauRx,
    safePlateauRz,
    safePlateauR: Math.min(safePlateauRx, safePlateauRz),
  };
}

export type ShrineIslandRelation = 'mounted' | 'rim_conflict' | 'clear';

export interface IslandFootprintLike {
  x: number;
  z: number;
  r: number;
  rx: number;
  rz: number;
  safePlateauRx?: number;
  safePlateauRz?: number;
}

const SHRINE_WATER_CLEARANCE_MARGIN = 28;

/**
 * Classifies a shrine position relative to an island.
 * Shrines are only valid when strictly interior-mounted (`mounted`) or strictly clear in open
 * water (`clear`). Any position in the shoreline/rim band returns `rim_conflict`.
 */
export function evaluateShrineIslandRelation(
  shrineX: number,
  shrineZ: number,
  shrineR: number,
  island: IslandFootprintLike,
): ShrineIslandRelation {
  const dx = shrineX - island.x;
  const dz = shrineZ - island.z;

  const safeRx = (island.safePlateauRx ?? island.rx * 0.52) - shrineR;
  const safeRz = (island.safePlateauRz ?? island.rz * 0.52) - shrineR;
  if (safeRx > 0 && safeRz > 0) {
    const innerNorm = (dx * dx) / (safeRx * safeRx) + (dz * dz) / (safeRz * safeRz);
    if (innerNorm <= 1) return 'mounted';
  }

  const clearRx = island.rx + shrineR + SHRINE_WATER_CLEARANCE_MARGIN;
  const clearRz = island.rz + shrineR + SHRINE_WATER_CLEARANCE_MARGIN;
  const outerNorm = (dx * dx) / (clearRx * clearRx) + (dz * dz) / (clearRz * clearRz);
  if (outerNorm >= 1) return 'clear';

  return 'rim_conflict';
}

/**
 * Deterministically decides whether a canonical chunk's Stone Lantern Shrine is mounted on a
 * dedicated sanctuary island (`true`) or stands on its own water-anchored stone base (`false`).
 */
export function shouldMountShrineOnIsland(
  canonicalCx: number,
  canonicalCz: number,
  biomeId: BiomeId,
): boolean {
  if (canonicalCx === 0 && canonicalCz === 0) return true;
  if (biomeId === 'whispering_reeds') {
    // Stretched narrow reed-bank islands have a narrow Z plateau; keep most shrines water-anchored
    return Math.abs(canonicalCx * 7 + canonicalCz * 11) % 5 === 0;
  }
  return Math.abs(canonicalCx * 5 + canonicalCz * 3) % 3 === 0;
}

export type FootprintKind =
  | 'island'
  | 'shrine'
  | 'pier'
  | 'slip'
  | 'solid_prop'
  | 'soft_prop'
  | 'neighbor_landmark';

export interface SpatialFootprint {
  x: number;
  z: number;
  rx: number;
  rz: number;
  kind: FootprintKind;
  solid: boolean;
}

/** Tests whether an elliptical footprint overlaps a point + radial margin. */
export function overlapsFootprint(
  x: number,
  z: number,
  radius: number,
  fp: SpatialFootprint,
): boolean {
  const erx = fp.rx + radius;
  const erz = fp.rz + radius;
  if (erx <= 0 || erz <= 0) return false;
  const dx = x - fp.x;
  const dz = z - fp.z;
  return (dx * dx) / (erx * erx) + (dz * dz) / (erz * erz) < 1;
}

/** Returns true if `(x, z)` with `radius` is clear of every matching footprint. */
export function isPointClearOfFootprints(
  x: number,
  z: number,
  radius: number,
  footprints: readonly SpatialFootprint[],
  predicate?: (fp: SpatialFootprint) => boolean,
): boolean {
  for (const fp of footprints) {
    if (predicate && !predicate(fp)) continue;
    if (overlapsFootprint(x, z, radius, fp)) return false;
  }
  return true;
}

/**
 * Projects deterministic landmarks (shrines, signature props, outpost piers) from adjacent chunks
 * so islands, reeds, and lily pads near chunk seams never collide across chunk borders.
 */
export function computeNeighborLandmarkFootprints(cx: number, cz: number): SpatialFootprint[] {
  const out: SpatialFootprint[] = [];
  const minX = cx * CHUNK_SIZE - 180;
  const maxX = (cx + 1) * CHUNK_SIZE + 180;
  const minZ = cz * CHUNK_SIZE - 180;
  const maxZ = (cz + 1) * CHUNK_SIZE + 180;

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      const ncx = cx + dx;
      const ncz = cz + dz;
      const cnx = wrapChunkX(ncx);
      const cnz = wrapChunkZ(ncz);

      const lan = getChunkLanternWorldPos(ncx, ncz);
      if (lan.x >= minX && lan.x <= maxX && lan.z >= minZ && lan.z <= maxZ) {
        const neighborBiomeId = getBiomeAt(cnx, cnz).id;
        if (shouldMountShrineOnIsland(cnx, cnz, neighborBiomeId)) {
          // Match chunkView's upper-bound mount radius so seam neighbors never clip the island rim.
          const maxMountR =
            cnx === 0 && cnz === 0 ? 58 : neighborBiomeId === 'whispering_reeds' ? 68 : 62;
          const ext = computeIslandExtents(neighborBiomeId, maxMountR);
          out.push({
            x: lan.x,
            z: lan.z,
            rx: ext.rx,
            rz: ext.rz,
            kind: 'neighbor_landmark',
            solid: true,
          });
        } else {
          out.push({
            x: lan.x,
            z: lan.z,
            rx: 46,
            rz: 46,
            kind: 'neighbor_landmark',
            solid: true,
          });
        }
      }

      const sig = getChunkSignaturePropWorldPos(ncx, ncz);
      if (sig.x >= minX && sig.x <= maxX && sig.z >= minZ && sig.z <= maxZ) {
        out.push({ x: sig.x, z: sig.z, rx: 64, rz: 64, kind: 'neighbor_landmark', solid: true });
      }

      if (!(cnx === 0 && cnz === 0) && hasOutpostPier(cnx, cnz)) {
        const pier = getChunkPierWorldPos(ncx, ncz);
        if (pier.x >= minX && pier.x <= maxX && pier.z >= minZ && pier.z <= maxZ) {
          out.push({
            x: pier.x,
            z: pier.z,
            rx: 68,
            rz: 68,
            kind: 'neighbor_landmark',
            solid: true,
          });
        }
      }
    }
  }
  return out;
}

/**
 * Deterministically nudges a point out of any overlapping solid footprints (used to keep fixed
 * story drift bottles or spawned actors in open water).
 */
export function nudgePointToOpenWater(
  x: number,
  z: number,
  radius: number,
  footprints: readonly SpatialFootprint[],
): { x: number; z: number } {
  const isSolid = (fp: SpatialFootprint): boolean => fp.solid;
  if (isPointClearOfFootprints(x, z, radius, footprints, isSolid)) {
    return { x, z };
  }
  for (let ring = 1; ring <= 6; ring++) {
    const dist = ring * 26;
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      const candX = x + Math.cos(ang) * dist;
      const candZ = z + Math.sin(ang) * dist;
      if (isPointClearOfFootprints(candX, candZ, radius, footprints, isSolid)) {
        return { x: candX, z: candZ };
      }
    }
  }
  return { x, z };
}

/**
 * Pushes a runtime position cleanly outside every solid obstacle (`islands`, `shrines`, `piers`,
 * solid signature props) with the given radial `margin`.
 */
export function pushPointOutsideSolids(
  x: number,
  z: number,
  margin: number,
  solids: readonly IslandObstacle[],
): { x: number; z: number; pushed: boolean } {
  let outX = x;
  let outZ = z;
  let pushed = false;
  for (const s of solids) {
    const rx = (s.rx ?? s.r) + margin;
    const rz = (s.rz ?? s.r) + margin;
    const dx = outX - s.x;
    const dz = outZ - s.z;
    const norm = (dx * dx) / (rx * rx) + (dz * dz) / (rz * rz);
    if (norm < 1) {
      const angle = dx !== 0 || dz !== 0 ? Math.atan2(dz / rz, dx / rx) : 0;
      const borderX = s.x + Math.cos(angle) * rx;
      const borderZ = s.z + Math.sin(angle) * rz;
      outX = borderX;
      outZ = borderZ;
      pushed = true;
    }
  }
  return { x: outX, z: outZ, pushed };
}

/**
 * Applies smooth radial + tangential deflection to a mobile water actor's velocity (fish, golden
 * koi, drifting leaves) so it glides around solid obstacles instead of tunneling under islands.
 */
export function steerVelocityAroundSolids(
  x: number,
  z: number,
  vx: number,
  vz: number,
  margin: number,
  lookahead: number,
  solids: readonly IslandObstacle[],
  dt: number,
  strength = 110,
): { vx: number; vz: number } {
  let outVx = vx;
  let outVz = vz;
  for (const s of solids) {
    const dx = x - s.x;
    const dz = z - s.z;
    const avoidRx = (s.rx ?? s.r) + margin + lookahead;
    const avoidRz = (s.rz ?? s.r) + margin + lookahead;
    const norm = (dx * dx) / (avoidRx * avoidRx) + (dz * dz) / (avoidRz * avoidRz);
    if (norm >= 1) continue;
    const dist = Math.sqrt((dx * dx) / (avoidRx * avoidRx) + (dz * dz) / (avoidRz * avoidRz));
    const gradX = dx / (avoidRx * avoidRx);
    const gradZ = dz / (avoidRz * avoidRz);
    const gradLen = Math.hypot(gradX, gradZ) || 1;
    const nx = gradX / gradLen;
    const nz = gradZ / gradLen;
    const t = Math.max(0, 1 - dist);
    // Radial push away from solid center
    outVx += nx * strength * t * dt;
    outVz += nz * strength * t * dt;
    // Tangential glide along the shoreline in the actor's current handedness
    const tx = -nz;
    const tz = nx;
    const side = outVx * tx + outVz * tz >= 0 ? 1 : -1;
    outVx += tx * side * strength * 0.45 * t * dt;
    outVz += tz * side * strength * 0.45 * t * dt;
  }
  return { vx: outVx, vz: outVz };
}

/**
 * Checks that a fish breach arc (takeoff, quarter, midpoint, three-quarter, and landing) stays
 * strictly clear of all solid obstacles so fish never leap out of or land onto land/piers.
 */
export function isBreachArcClear(
  x: number,
  z: number,
  vx: number,
  vz: number,
  duration: number,
  solids: readonly IslandObstacle[],
  margin = 14,
): boolean {
  if (solids.length === 0) return true;
  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const sx = x + vx * duration * frac;
    const sz = z + vz * duration * frac;
    for (const s of solids) {
      const rx = (s.rx ?? s.r) + margin;
      const rz = (s.rz ?? s.r) + margin;
      const dx = sx - s.x;
      const dz = sz - s.z;
      if ((dx * dx) / (rx * rx) + (dz * dz) / (rz * rz) < 1) {
        return false;
      }
    }
  }
  return true;
}
