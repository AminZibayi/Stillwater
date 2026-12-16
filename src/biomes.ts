import alea from 'alea';
import { createNoise2D } from 'simplex-noise';
import { CHUNK_SIZE } from './theme';

export type BiomeId =
  | 'whispering_reeds'
  | 'lantern_cove'
  | 'mossy_shallows'
  | 'willow_drift'
  | 'lotus_basin'
  | 'silver_bend'
  | 'quiet_marsh'
  | 'dragonfly_reach'
  | 'moonlit_inlet'
  | 'cattail_hollow';

export type SignaturePropType =
  | 'wind_chime_post'
  | 'shrine_plinth'
  | 'offering_rock'
  | 'willow_canopy'
  | 'giant_lotus_altar'
  | 'bell_buoy'
  | 'ruined_boardwalk'
  | 'sun_cairn'
  | 'mirror_torii'
  | 'hollow_stump';

export interface BiomeEntityWeights {
  islands: number;
  reeds: number;
  cattailRatio: number;
  lilyPads: number;
  lotusChance: number;
  frogs: number;
  dragonflies: number;
  fish: number;
  leaves: number;
}

export interface BiomeDefinition {
  id: BiomeId;
  name: string;
  signatureProp: SignaturePropType;
  dragMul: number;
  currentVector: (wx: number, wz: number, elapsed: number) => { vx: number; vz: number };
  entityWeights: BiomeEntityWeights;
  waterTint: [number, number, number];
  tintStrength: number;
}

export const BIOMES: Record<BiomeId, BiomeDefinition> = {
  whispering_reeds: {
    id: 'whispering_reeds',
    name: 'Whispering Reeds',
    signatureProp: 'wind_chime_post',
    dragMul: 1.0,
    currentVector: (wx, wz, _elapsed) => {
      // Braided directional stream (~12-18 u/s)
      const speed = 15 + Math.sin(wx * 0.0018 + wz * 0.0014) * 2.6;
      const angle = 0.42 + Math.sin(wx * 0.0011 - wz * 0.0016) * 0.24;
      return { vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed };
    },
    entityWeights: {
      islands: 1.25,
      reeds: 2.2,
      cattailRatio: 0.25,
      lilyPads: 0.45,
      lotusChance: 0.15,
      frogs: 0.6,
      dragonflies: 0.8,
      fish: 1.1,
      leaves: 0.6,
    },
    waterTint: [76, 108, 92],
    tintStrength: 0.16,
  },
  lantern_cove: {
    id: 'lantern_cove',
    name: 'Lantern Cove',
    signatureProp: 'shrine_plinth',
    dragMul: 1.0,
    currentVector: (wx, wz, elapsed) => {
      // Sheltered near-zero basin drift (~1-3 u/s)
      const angle = wx * 0.0014 + wz * 0.0011 + elapsed * 0.03;
      const speed = 1.8 + Math.sin(wx * 0.002 - wz * 0.0018) * 0.7;
      return { vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed };
    },
    entityWeights: {
      islands: 1.0,
      reeds: 0.8,
      cattailRatio: 0.2,
      lilyPads: 1.0,
      lotusChance: 0.3,
      frogs: 0.9,
      dragonflies: 1.0,
      fish: 1.0,
      leaves: 0.8,
    },
    waterTint: [30, 52, 68],
    tintStrength: 0.12,
  },
  mossy_shallows: {
    id: 'mossy_shallows',
    name: 'Mossy Shallows',
    signatureProp: 'offering_rock',
    dragMul: 1.0,
    currentVector: (wx, wz, _elapsed) => {
      // Gentle meandering shallows (~4-7 u/s)
      const angle = Math.sin(wx * 0.0018) * 1.1 + Math.cos(wz * 0.0016) * 0.9;
      const speed = 5.5 + Math.sin((wx + wz) * 0.0021) * 1.3;
      return { vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed };
    },
    entityWeights: {
      islands: 1.3,
      reeds: 0.7,
      cattailRatio: 0.15,
      lilyPads: 1.5,
      lotusChance: 0.2,
      frogs: 2.1,
      dragonflies: 0.8,
      fish: 1.1,
      leaves: 0.7,
    },
    waterTint: [42, 92, 80],
    tintStrength: 0.2,
  },
  willow_drift: {
    id: 'willow_drift',
    name: 'Willow Drift',
    signatureProp: 'willow_canopy',
    dragMul: 1.0,
    currentVector: (wx, wz, _elapsed) => {
      // Broad circular gyre (~8-12 u/s)
      const angle = wx * 0.0012 - wz * 0.0012 + Math.sin(wx * 0.0017) * 0.75;
      const speed = 10.0 + Math.sin(wx * 0.0019 + wz * 0.0017) * 1.6;
      return { vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed };
    },
    entityWeights: {
      islands: 1.0,
      reeds: 0.6,
      cattailRatio: 0.1,
      lilyPads: 0.9,
      lotusChance: 0.25,
      frogs: 0.7,
      dragonflies: 1.1,
      fish: 1.1,
      leaves: 2.5,
    },
    waterTint: [68, 96, 72],
    tintStrength: 0.17,
  },
  lotus_basin: {
    id: 'lotus_basin',
    name: 'Lotus Basin',
    signatureProp: 'giant_lotus_altar',
    dragMul: 1.0,
    currentVector: (wx, wz, _elapsed) => {
      // Near-stagnant bloom basin (~0-2 u/s)
      const angle = wx * 0.001 + wz * 0.0013;
      const speed = 1.0 + Math.sin(wx * 0.002 + wz * 0.0015) * 0.8;
      return { vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed };
    },
    entityWeights: {
      islands: 0.5,
      reeds: 0.1,
      cattailRatio: 0.05,
      lilyPads: 2.3,
      lotusChance: 0.65,
      frogs: 0.8,
      dragonflies: 1.2,
      fish: 0.9,
      leaves: 0.7,
    },
    waterTint: [48, 86, 88],
    tintStrength: 0.16,
  },
  silver_bend: {
    id: 'silver_bend',
    name: 'Silver Bend',
    signatureProp: 'bell_buoy',
    dragMul: 1.0,
    currentVector: (wx, wz, _elapsed) => {
      // Swift S-curve river flow (~18-25 u/s)
      const angle = Math.sin(wx * 0.0014) * 0.62 + 0.28;
      const speed = 21.5 + Math.cos(wx * 0.0018 + wz * 0.0012) * 3.0;
      return { vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed };
    },
    entityWeights: {
      islands: 0.8,
      reeds: 0.25,
      cattailRatio: 0.05,
      lilyPads: 0.4,
      lotusChance: 0.1,
      frogs: 0.35,
      dragonflies: 0.9,
      fish: 2.2,
      leaves: 0.8,
    },
    waterTint: [78, 112, 134],
    tintStrength: 0.2,
  },
  quiet_marsh: {
    id: 'quiet_marsh',
    name: 'Quiet Marsh',
    signatureProp: 'ruined_boardwalk',
    dragMul: 1.2,
    currentVector: (wx, wz, _elapsed) => {
      // Heavy peat stagnant water (~0-1.5 u/s)
      const angle = wx * 0.0015 - wz * 0.0012;
      const speed = 0.75 + Math.sin(wx * 0.0021 + wz * 0.0019) * 0.6;
      return { vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed };
    },
    entityWeights: {
      islands: 1.4,
      reeds: 1.3,
      cattailRatio: 0.45,
      lilyPads: 0.8,
      lotusChance: 0.1,
      frogs: 2.2,
      dragonflies: 0.6,
      fish: 0.6,
      leaves: 1.1,
    },
    waterTint: [46, 56, 44],
    tintStrength: 0.22,
  },
  dragonfly_reach: {
    id: 'dragonfly_reach',
    name: 'Dragonfly Reach',
    signatureProp: 'sun_cairn',
    dragMul: 1.0,
    currentVector: (wx, wz, elapsed) => {
      // Steady sunlit wind-drift (~6-10 u/s)
      const angle = -0.52 + Math.sin(elapsed * 0.03) * 0.12;
      const speed = 8.0 + Math.sin(wx * 0.0012 + wz * 0.0014) * 1.6;
      return { vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed };
    },
    entityWeights: {
      islands: 0.9,
      reeds: 0.9,
      cattailRatio: 0.15,
      lilyPads: 1.6,
      lotusChance: 0.25,
      frogs: 0.25,
      dragonflies: 2.5,
      fish: 1.0,
      leaves: 0.9,
    },
    waterTint: [62, 108, 116],
    tintStrength: 0.15,
  },
  moonlit_inlet: {
    id: 'moonlit_inlet',
    name: 'Moonlit Inlet',
    signatureProp: 'mirror_torii',
    dragMul: 1.0,
    currentVector: (_wx, _wz, elapsed) => {
      // 90s tidal oscillation between -8 and +8 u/s
      const tidal = Math.sin(elapsed * ((Math.PI * 2) / 90)) * 8;
      return { vx: tidal * 0.8, vz: tidal * 0.6 };
    },
    entityWeights: {
      islands: 1.35,
      reeds: 0.45,
      cattailRatio: 0.1,
      lilyPads: 0.4,
      lotusChance: 0.15,
      frogs: 0.4,
      dragonflies: 0.7,
      fish: 1.4,
      leaves: 0.5,
    },
    waterTint: [26, 40, 68],
    tintStrength: 0.22,
  },
  cattail_hollow: {
    id: 'cattail_hollow',
    name: 'Cattail Hollow',
    signatureProp: 'hollow_stump',
    dragMul: 1.0,
    currentVector: (_wx, _wz, _elapsed) => ({ vx: 0, vz: 0 }),
    entityWeights: {
      islands: 1.2,
      reeds: 2.4,
      cattailRatio: 0.9,
      lilyPads: 1.4,
      lotusChance: 0.2,
      frogs: 1.5,
      dragonflies: 0.9,
      fish: 0.8,
      leaves: 0.9,
    },
    waterTint: [58, 72, 52],
    tintStrength: 0.18,
  },
};

export const BIOME_LIST: BiomeDefinition[] = [
  BIOMES.whispering_reeds,
  BIOMES.lantern_cove,
  BIOMES.mossy_shallows,
  BIOMES.willow_drift,
  BIOMES.lotus_basin,
  BIOMES.silver_bend,
  BIOMES.quiet_marsh,
  BIOMES.dragonfly_reach,
  BIOMES.moonlit_inlet,
  BIOMES.cattail_hollow,
];

const MACRO_CELL_SIZE = 2.5;
const macroRng = alea('stillwater-macro-biomes-v1');
const warpNoiseX = createNoise2D(macroRng);
const warpNoiseZ = createNoise2D(macroRng);

const biomeCache = new Map<string, BiomeDefinition>();
const blockPermCache = new Map<string, number[]>();
const seedPosCache = new Map<string, { x: number; z: number }>();

function getSuperBlockPermutation(bx: number, bz: number): number[] {
  const key = `${bx},${bz}`;
  const cached = blockPermCache.get(key);
  if (cached) return cached;

  const perm = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const rng = alea(`stillwater-macro-block:${bx},${bz}`);
  for (let i = perm.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  if (blockPermCache.size > 1024) blockPermCache.clear();
  blockPermCache.set(key, perm);
  return perm;
}

function getVoronoiSeed(ix: number, iz: number): { x: number; z: number } {
  const key = `${ix},${iz}`;
  const cached = seedPosCache.get(key);
  if (cached) return cached;

  const rng = alea(`stillwater-macro-seed:${ix},${iz}`);
  // Relaxed jitter within [0.22, 0.78] of cell to yield cohesive 2x2..3x3 chunk regions
  const pos = {
    x: (ix + 0.22 + rng() * 0.56) * MACRO_CELL_SIZE,
    z: (iz + 0.22 + rng() * 0.56) * MACRO_CELL_SIZE,
  };
  if (seedPosCache.size > 2048) seedPosCache.clear();
  seedPosCache.set(key, pos);
  return pos;
}

function getBiomeForMacroCell(ix: number, iz: number): BiomeDefinition {
  // Partition macro-cells into 5x2 super-blocks of 10 cells so all 10 biomes appear evenly
  const bx = Math.floor(ix / 5);
  const bz = Math.floor(iz / 2);
  const lx = ix - bx * 5;
  const lz = iz - bz * 2;
  const perm = getSuperBlockPermutation(bx, bz);
  return BIOME_LIST[perm[lz * 5 + lx]];
}

/**
 * Deterministic macro-biome clustering.
 * Chunk (0, 0) is permanently anchored to Lantern Cove; surrounding chunks form
 * contiguous 2x2 to 3x3 regions via a domain-warped, Voronoi-relaxed macro-grid.
 */
export function getBiomeAt(cx: number, cz: number): BiomeDefinition {
  const icx = Math.floor(cx) || 0;
  const icz = Math.floor(cz) || 0;
  if (icx === 0 && icz === 0) {
    return BIOMES.lantern_cove;
  }

  const key = `${icx},${icz}`;
  const cached = biomeCache.get(key);
  if (cached) return cached;

  const wx = icx + warpNoiseX(icx * 0.16, icz * 0.16) * 0.52;
  const wz = icz + warpNoiseZ(icx * 0.16 + 31.7, icz * 0.16 - 19.3) * 0.52;

  const gx = Math.floor(wx / MACRO_CELL_SIZE);
  const gz = Math.floor(wz / MACRO_CELL_SIZE);

  let bestDistSq = Number.POSITIVE_INFINITY;
  let bestIx = gx;
  let bestIz = gz;

  for (let oz = -1; oz <= 1; oz++) {
    for (let ox = -1; ox <= 1; ox++) {
      const ix = gx + ox;
      const iz = gz + oz;
      const seed = getVoronoiSeed(ix, iz);
      const dx = wx - seed.x;
      const dz = wz - seed.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIx = ix;
        bestIz = iz;
      }
    }
  }

  const biome = getBiomeForMacroCell(bestIx, bestIz);
  if (biomeCache.size > 4096) biomeCache.clear();
  biomeCache.set(key, biome);
  return biome;
}

export function getBiomeAtWorld(wx: number, wz: number): BiomeDefinition {
  return getBiomeAt(Math.floor(wx / CHUNK_SIZE), Math.floor(wz / CHUNK_SIZE));
}

function coveCalmFactor(dist: number): number {
  if (dist >= 260) return 1;
  const t = Math.max(0, dist / 260);
  return t * t * (3 - 2 * t);
}

/**
 * Bilinearly blends water currents across the 4 surrounding chunk centers for smooth
 * boundary transitions, and gently damps currents near the Origin Boathouse cove.
 */
export function getBiomeCurrentAt(
  wx: number,
  wz: number,
  elapsed: number,
): { vx: number; vz: number } {
  const fx = wx / CHUNK_SIZE - 0.5;
  const fz = wz / CHUNK_SIZE - 0.5;
  const cx0 = Math.floor(fx);
  const cz0 = Math.floor(fz);
  const tx = fx - cx0;
  const tz = fz - cz0;

  const c00 = getBiomeAt(cx0, cz0).currentVector(wx, wz, elapsed);
  const c10 = getBiomeAt(cx0 + 1, cz0).currentVector(wx, wz, elapsed);
  const c01 = getBiomeAt(cx0, cz0 + 1).currentVector(wx, wz, elapsed);
  const c11 = getBiomeAt(cx0 + 1, cz0 + 1).currentVector(wx, wz, elapsed);

  const vx0 = c00.vx + (c10.vx - c00.vx) * tx;
  const vx1 = c01.vx + (c11.vx - c01.vx) * tx;
  const vx = vx0 + (vx1 - vx0) * tz;

  const vz0 = c00.vz + (c10.vz - c00.vz) * tx;
  const vz1 = c01.vz + (c11.vz - c01.vz) * tx;
  const vz = vz0 + (vz1 - vz0) * tz;

  const dOrigin = Math.hypot(wx, wz);
  const dCove = Math.hypot(wx + 155, wz + 145);
  const calmMul = Math.min(coveCalmFactor(dOrigin), coveCalmFactor(dCove));

  return { vx: vx * calmMul, vz: vz * calmMul };
}

/**
 * Bilinearly blends hydrodynamic drag multipliers across the 4 surrounding chunk centers.
 */
export function getBiomeDragAt(wx: number, wz: number): number {
  const fx = wx / CHUNK_SIZE - 0.5;
  const fz = wz / CHUNK_SIZE - 0.5;
  const cx0 = Math.floor(fx);
  const cz0 = Math.floor(fz);
  const tx = fx - cx0;
  const tz = fz - cz0;

  const d00 = getBiomeAt(cx0, cz0).dragMul;
  const d10 = getBiomeAt(cx0 + 1, cz0).dragMul;
  const d01 = getBiomeAt(cx0, cz0 + 1).dragMul;
  const d11 = getBiomeAt(cx0 + 1, cz0 + 1).dragMul;

  const d0 = d00 + (d10 - d00) * tx;
  const d1 = d01 + (d11 - d01) * tx;
  return d0 + (d1 - d0) * tz;
}

/**
 * Deterministic Outpost Pier placement: ~1 chunk per 4x4 macro-cell, never on (0, 0).
 */
export function hasOutpostPier(cx: number, cz: number): boolean {
  const icx = Math.floor(cx) || 0;
  const icz = Math.floor(cz) || 0;
  if (icx === 0 && icz === 0) return false;

  const gx = Math.floor(icx / 4);
  const gz = Math.floor(icz / 4);
  const lx = icx - gx * 4;
  const lz = icz - gz * 4;

  const rng = alea(`outpost:${gx},${gz}`);
  let targetIdx = Math.floor(rng() * 16);
  if (gx === 0 && gz === 0 && targetIdx === 0) {
    targetIdx = 1 + Math.floor(rng() * 15);
  }
  return lz * 4 + lx === targetIdx;
}

/**
 * Deterministic world position for a chunk's sanctuary lantern.
 */
export function getChunkLanternWorldPos(cx: number, cz: number): { x: number; z: number } {
  const icx = Math.floor(cx) || 0;
  const icz = Math.floor(cz) || 0;
  if (icx === 0 && icz === 0) {
    return { x: 340, z: -210 };
  }
  const rng = alea(`lantern-pos:${icx},${icz}`);
  return {
    x: icx * CHUNK_SIZE + 170 + rng() * (CHUNK_SIZE - 340),
    z: icz * CHUNK_SIZE + 170 + rng() * (CHUNK_SIZE - 340),
  };
}

/**
 * Deterministic world position for a chunk's pier (Origin Boathouse on (0,0), Outpost Pier elsewhere).
 */
export function getChunkPierWorldPos(cx: number, cz: number): { x: number; z: number } {
  const icx = Math.floor(cx) || 0;
  const icz = Math.floor(cz) || 0;
  if (icx === 0 && icz === 0) {
    return { x: -195, z: -180 };
  }
  const rng = alea(`pier-pos:${icx},${icz}`);
  return {
    x: icx * CHUNK_SIZE + 220 + rng() * (CHUNK_SIZE - 440),
    z: icz * CHUNK_SIZE + 220 + rng() * (CHUNK_SIZE - 440),
  };
}
