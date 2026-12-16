import alea from 'alea';
import { CHUNK_SIZE } from './theme';

export const WORLD_CHUNKS_X = 12;
export const WORLD_CHUNKS_Z = 6;
export const WORLD_MIN_CHUNK_X = -6;
export const WORLD_MAX_CHUNK_X = 5;
export const WORLD_MIN_CHUNK_Z = -3;
export const WORLD_MAX_CHUNK_Z = 2;
export const WORLD_SIZE_X = WORLD_CHUNKS_X * CHUNK_SIZE;
export const WORLD_SIZE_Z = WORLD_CHUNKS_Z * CHUNK_SIZE;
export const WORLD_HALF_X = WORLD_SIZE_X / 2;
export const WORLD_HALF_Z = WORLD_SIZE_Z / 2;

const TORUS_TAU = Math.PI * 2;
const TORUS_WORLD_FREQ_X = TORUS_TAU / WORLD_SIZE_X;
const TORUS_WORLD_FREQ_Z = TORUS_TAU / WORLD_SIZE_Z;
const TORUS_CHUNK_FREQ_X = TORUS_TAU / WORLD_CHUNKS_X;
const TORUS_CHUNK_FREQ_Z = TORUS_TAU / WORLD_CHUNKS_Z;

/** Maps any chunk X index into the canonical 12x6 closed-loop range [-6..5]. */
export function wrapChunkX(c: number): number {
  const wrapped = ((((Math.floor(c) + 6) % WORLD_CHUNKS_X) + WORLD_CHUNKS_X) % WORLD_CHUNKS_X) - 6;
  return wrapped === 0 ? 0 : wrapped;
}

/** Maps any chunk Z index into the canonical 12x6 closed-loop range [-3..2]. */
export function wrapChunkZ(c: number): number {
  const wrapped = ((((Math.floor(c) + 3) % WORLD_CHUNKS_Z) + WORLD_CHUNKS_Z) % WORLD_CHUNKS_Z) - 3;
  return wrapped === 0 ? 0 : wrapped;
}

/** Maps any world X coordinate into [-WORLD_HALF_X, WORLD_HALF_X). */
export function wrapWorldX(v: number): number {
  const wrapped =
    ((((v + WORLD_HALF_X) % WORLD_SIZE_X) + WORLD_SIZE_X) % WORLD_SIZE_X) - WORLD_HALF_X;
  return wrapped === 0 ? 0 : wrapped;
}

/** Maps any world Z coordinate into [-WORLD_HALF_Z, WORLD_HALF_Z). */
export function wrapWorldZ(v: number): number {
  const wrapped =
    ((((v + WORLD_HALF_Z) % WORLD_SIZE_Z) + WORLD_SIZE_Z) % WORLD_SIZE_Z) - WORLD_HALF_Z;
  return wrapped === 0 ? 0 : wrapped;
}

/** Shortest signed toroidal delta along X on period WORLD_SIZE_X. */
export function toroidalDeltaX(from: number, to: number): number {
  let d = (to - from) % WORLD_SIZE_X;
  if (d > WORLD_HALF_X) d -= WORLD_SIZE_X;
  if (d < -WORLD_HALF_X) d += WORLD_SIZE_X;
  return d === 0 ? 0 : d;
}

/** Shortest signed toroidal delta along Z on period WORLD_SIZE_Z. */
export function toroidalDeltaZ(from: number, to: number): number {
  let d = (to - from) % WORLD_SIZE_Z;
  if (d > WORLD_HALF_Z) d -= WORLD_SIZE_Z;
  if (d < -WORLD_HALF_Z) d += WORLD_SIZE_Z;
  return d === 0 ? 0 : d;
}

/** Shortest Euclidean distance between two world points on the 12x6 closed-loop torus. */
export function toroidalDistance(x1: number, z1: number, x2: number, z2: number): number {
  return Math.hypot(toroidalDeltaX(x1, x2), toroidalDeltaZ(z1, z2));
}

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
      // Braided directional stream (~12-18 u/s), periodic across 12x6 torus
      const speed = 15 + Math.sin(wx * TORUS_WORLD_FREQ_X * 3 + wz * TORUS_WORLD_FREQ_Z * 2) * 2.6;
      const angle =
        0.42 + Math.sin(wx * TORUS_WORLD_FREQ_X * 2 - wz * TORUS_WORLD_FREQ_Z * 2) * 0.24;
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
      // Sheltered near-zero basin drift (~1-3 u/s), periodic across 12x6 torus
      const angle = wx * TORUS_WORLD_FREQ_X * 3 + wz * TORUS_WORLD_FREQ_Z + elapsed * 0.03;
      const speed = 1.8 + Math.sin(wx * TORUS_WORLD_FREQ_X * 3 - wz * TORUS_WORLD_FREQ_Z * 2) * 0.7;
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
      // Gentle meandering shallows (~4-7 u/s), periodic across 12x6 torus
      const angle =
        Math.sin(wx * TORUS_WORLD_FREQ_X * 3) * 1.1 + Math.cos(wz * TORUS_WORLD_FREQ_Z * 2) * 0.9;
      const speed = 5.5 + Math.sin(wx * TORUS_WORLD_FREQ_X * 3 + wz * TORUS_WORLD_FREQ_Z * 2) * 1.3;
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
      // Broad circular gyre (~8-12 u/s), periodic across 12x6 torus
      const angle =
        wx * TORUS_WORLD_FREQ_X * 2 -
        wz * TORUS_WORLD_FREQ_Z +
        Math.sin(wx * TORUS_WORLD_FREQ_X * 3) * 0.75;
      const speed =
        10.0 + Math.sin(wx * TORUS_WORLD_FREQ_X * 3 + wz * TORUS_WORLD_FREQ_Z * 2) * 1.6;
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
      // Near-stagnant bloom basin (~0-2 u/s), periodic across 12x6 torus
      const angle = wx * TORUS_WORLD_FREQ_X * 2 + wz * TORUS_WORLD_FREQ_Z * 2;
      const speed = 1.0 + Math.sin(wx * TORUS_WORLD_FREQ_X * 3 + wz * TORUS_WORLD_FREQ_Z * 2) * 0.8;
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
      // Swift S-curve river flow (~18-25 u/s), periodic across 12x6 torus
      const angle = Math.sin(wx * TORUS_WORLD_FREQ_X * 3) * 0.62 + 0.28;
      const speed = 21.5 + Math.cos(wx * TORUS_WORLD_FREQ_X * 3 + wz * TORUS_WORLD_FREQ_Z) * 3.0;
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
      // Heavy peat stagnant water (~0-1.5 u/s), periodic across 12x6 torus
      const angle = wx * TORUS_WORLD_FREQ_X * 3 - wz * TORUS_WORLD_FREQ_Z;
      const speed =
        0.75 + Math.sin(wx * TORUS_WORLD_FREQ_X * 3 + wz * TORUS_WORLD_FREQ_Z * 2) * 0.6;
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
      // Steady sunlit wind-drift (~6-10 u/s), periodic across 12x6 torus
      const angle = -0.52 + Math.sin(elapsed * 0.03) * 0.12;
      const speed = 8.0 + Math.sin(wx * TORUS_WORLD_FREQ_X * 2 + wz * TORUS_WORLD_FREQ_Z * 2) * 1.6;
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

interface ToroidalBiomeSeed {
  biome: BiomeDefinition;
  x: number;
  z: number;
}

/**
 * 10 well-spaced toroidal seeds partitioning the 12x6 landscape pond [-6..5] x [-3..2].
 * Every biome forms a cohesive 5..9 chunk territory wrapping seamlessly across +/-WORLD_HALF_X/Z.
 */
const TOROIDAL_BIOME_SEEDS: readonly ToroidalBiomeSeed[] = [
  { biome: BIOMES.lantern_cove, x: 0.2, z: 0.1 },
  { biome: BIOMES.whispering_reeds, x: 3.1, z: 0.2 },
  { biome: BIOMES.mossy_shallows, x: -2.9, z: -0.1 },
  { biome: BIOMES.cattail_hollow, x: -5.8, z: 0.1 },
  { biome: BIOMES.lotus_basin, x: 0.0, z: -2.1 },
  { biome: BIOMES.dragonfly_reach, x: 4.1, z: -2.0 },
  { biome: BIOMES.moonlit_inlet, x: -4.0, z: -2.0 },
  { biome: BIOMES.willow_drift, x: -0.2, z: 2.0 },
  { biome: BIOMES.silver_bend, x: 3.9, z: 2.0 },
  { biome: BIOMES.quiet_marsh, x: -4.1, z: 1.9 },
];

const biomeCache = new Map<string, BiomeDefinition>();

function periodicChunkDelta(a: number, b: number, period: number): number {
  let d = Math.abs(a - b) % period;
  if (d > period * 0.5) {
    d = period - d;
  }
  return d;
}

/**
 * Deterministic periodic macro-biome layout over a 12x6 toroidal pond [-6..5] x [-3..2].
 * Chunk (0, 0) is permanently anchored to Lantern Cove; surrounding chunks form
 * contiguous multi-chunk biome territories wrapping seamlessly across all pond edges.
 */
export function getBiomeAt(cx: number, cz: number): BiomeDefinition {
  const icx = wrapChunkX(cx);
  const icz = wrapChunkZ(cz);
  if (icx === 0 && icz === 0) {
    return BIOMES.lantern_cove;
  }

  const key = `${icx},${icz}`;
  const cached = biomeCache.get(key);
  if (cached) return cached;

  // Periodic domain warp using exact torus harmonics so opposite seams stay continuous
  const wx =
    icx +
    Math.sin(icx * TORUS_CHUNK_FREQ_X + 0.7) * 0.34 +
    Math.cos(icz * TORUS_CHUNK_FREQ_Z - 1.1) * 0.24;
  const wz =
    icz +
    Math.cos(icx * TORUS_CHUNK_FREQ_X - 0.5) * 0.24 +
    Math.sin(icz * TORUS_CHUNK_FREQ_Z + 1.4) * 0.28;

  let bestDistSq = Number.POSITIVE_INFINITY;
  let bestBiome = BIOMES.lantern_cove;

  for (const seed of TOROIDAL_BIOME_SEEDS) {
    const dx = periodicChunkDelta(wx, seed.x, WORLD_CHUNKS_X);
    const dz = periodicChunkDelta(wz, seed.z, WORLD_CHUNKS_Z);
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestBiome = seed.biome;
    }
  }

  biomeCache.set(key, bestBiome);
  return bestBiome;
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

  const dOrigin = toroidalDistance(wx, wz, 0, 0);
  const dCove = toroidalDistance(wx, wz, -155, -145);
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
 * Deterministic Outpost Pier placement: 1 per 4x3 block across the 12x6 pond (6 piers), never on (0, 0).
 */
export function hasOutpostPier(cx: number, cz: number): boolean {
  const icx = wrapChunkX(cx);
  const icz = wrapChunkZ(cz);
  if (icx === 0 && icz === 0) return false;

  const gx = Math.floor((icx + 6) / 4);
  const gz = Math.floor((icz + 3) / 3);
  const lx = icx + 6 - gx * 4;
  const lz = icz + 3 - gz * 3;

  const rng = alea(`outpost-rect:${gx},${gz}`);
  let targetIdx = Math.floor(rng() * 12);
  // Block (1, 1) contains canonical chunk (0, 0) at lx=2, lz=0 -> idx = 2
  const originIdx = 2;
  if (gx === 1 && gz === 1 && targetIdx === originIdx) {
    targetIdx = (originIdx + 1) % 12;
  }
  return lz * 4 + lx === targetIdx;
}

/**
 * Deterministic world position for a chunk's sanctuary lantern (periodic across the 12x6 torus).
 */
export function getChunkLanternWorldPos(cx: number, cz: number): { x: number; z: number } {
  const icx = Math.floor(cx) || 0;
  const icz = Math.floor(cz) || 0;
  const ccx = wrapChunkX(icx);
  const ccz = wrapChunkZ(icz);
  if (ccx === 0 && ccz === 0) {
    return { x: icx * CHUNK_SIZE + 340, z: icz * CHUNK_SIZE - 210 };
  }
  const rng = alea(`lantern-pos:${ccx},${ccz}`);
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
  const ccx = wrapChunkX(icx);
  const ccz = wrapChunkZ(icz);
  if (ccx === 0 && ccz === 0) {
    return { x: icx * CHUNK_SIZE - 195, z: icz * CHUNK_SIZE - 180 };
  }
  const rng = alea(`pier-pos:${ccx},${ccz}`);
  return {
    x: icx * CHUNK_SIZE + 220 + rng() * (CHUNK_SIZE - 440),
    z: icz * CHUNK_SIZE + 220 + rng() * (CHUNK_SIZE - 440),
  };
}
