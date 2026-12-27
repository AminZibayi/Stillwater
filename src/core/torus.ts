import { CHUNK_SIZE } from './iso';

export const WORLD_CHUNKS_X = 24;
export const WORLD_CHUNKS_Z = 12;
export const WORLD_MIN_CHUNK_X = -WORLD_CHUNKS_X / 2;
export const WORLD_MAX_CHUNK_X = WORLD_CHUNKS_X / 2 - 1;
export const WORLD_MIN_CHUNK_Z = -WORLD_CHUNKS_Z / 2;
export const WORLD_MAX_CHUNK_Z = WORLD_CHUNKS_Z / 2 - 1;
export const WORLD_SIZE_X = WORLD_CHUNKS_X * CHUNK_SIZE;
export const WORLD_SIZE_Z = WORLD_CHUNKS_Z * CHUNK_SIZE;
export const WORLD_HALF_X = WORLD_SIZE_X / 2;
export const WORLD_HALF_Z = WORLD_SIZE_Z / 2;

/** Maps any chunk X index into the canonical 24x12 closed-loop range [-12..11]. */
export function wrapChunkX(c: number): number {
  const shifted = Math.floor(c) - WORLD_MIN_CHUNK_X;
  const wrapped =
    (((shifted % WORLD_CHUNKS_X) + WORLD_CHUNKS_X) % WORLD_CHUNKS_X) + WORLD_MIN_CHUNK_X;
  return wrapped === 0 ? 0 : wrapped;
}

/** Maps any chunk Z index into the canonical 24x12 closed-loop range [-6..5]. */
export function wrapChunkZ(c: number): number {
  const shifted = Math.floor(c) - WORLD_MIN_CHUNK_Z;
  const wrapped =
    (((shifted % WORLD_CHUNKS_Z) + WORLD_CHUNKS_Z) % WORLD_CHUNKS_Z) + WORLD_MIN_CHUNK_Z;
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

/** Shortest Euclidean distance between two world points on the 24x12 closed-loop torus. */
export function toroidalDistance(x1: number, z1: number, x2: number, z2: number): number {
  return Math.hypot(toroidalDeltaX(x1, x2), toroidalDeltaZ(z1, z2));
}
