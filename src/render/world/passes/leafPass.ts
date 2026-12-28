import { worldToIso } from '@/core/iso';
import type { PondChunk } from '@/render/world/worldTypes';
import type { WorldPassContext } from './passContext';

const INK = 0x10161b;

/** Drifting leaves carried gently by the biome current. */
export function renderDriftingLeaves(ctx: WorldPassContext, ch: PondChunk): void {
  const { dt, nowSec, isVisible, surfaceGfx: sg, hex, sim, solids } = ctx;
  for (const lf of ch.leaves) {
    sim.stepLeaf(lf, dt, nowSec, solids);
    if (!isVisible(lf.x, lf.z)) continue;
    const iso = worldToIso(lf.x, lf.z);
    const ca = Math.cos(lf.rot);
    const sa = Math.sin(lf.rot);
    sg.moveTo(iso.x - ca * lf.size, iso.y - sa * lf.size * 0.6)
      .quadraticCurveTo(
        iso.x - sa * lf.size * 0.7,
        iso.y + ca * lf.size * 0.5,
        iso.x + ca * lf.size,
        iso.y + sa * lf.size * 0.6,
      )
      .quadraticCurveTo(
        iso.x + sa * lf.size * 0.7,
        iso.y - ca * lf.size * 0.5,
        iso.x - ca * lf.size,
        iso.y - sa * lf.size * 0.6,
      )
      .closePath()
      .fill({ color: hex.leafHex, alpha: 0.78 })
      .stroke({ width: 0.8, color: INK, alpha: 0.65 });
  }
}
