import { CHUNK_SIZE } from '../../core/iso';
import { toroidalDistance } from '../../core/torus';
import type { NearbySignaturePropInfo } from '../../sim/missions/missionController';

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
