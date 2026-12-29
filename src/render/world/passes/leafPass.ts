import { worldToIso } from '@/core/iso';
import { mixColor } from '@/render/world/proceduralArt';
import type { PondChunk } from '@/render/world/worldTypes';
import type { WorldPassContext } from './passContext';

const INK = 0x10161b;
const SHADOW = 0x060b10;

/** Hand-inked drifting botanical leaves carried gently by the biome current. */
export function renderDriftingLeaves(ctx: WorldPassContext, ch: PondChunk): void {
  const { dt, nowSec, isVisible, surfaceGfx: sg, hex, sim, solids } = ctx;
  const leafHi = mixColor(hex.leafHex, [246, 228, 184], 0.36);

  for (const lf of ch.leaves) {
    sim.stepLeaf(lf, dt, nowSec, solids);
    if (!isVisible(lf.x, lf.z)) continue;
    const iso = worldToIso(lf.x, lf.z);
    const ca = Math.cos(lf.rot);
    const sa = Math.sin(lf.rot);
    const s = lf.size;

    const bx = iso.x - ca * s * 0.9;
    const by = iso.y - sa * s * 0.56;
    const tx = iso.x + ca * s * 1.08;
    const ty = iso.y + sa * s * 0.66;
    const nx = -sa * s * 0.68;
    const ny = ca * s * 0.44;

    // Soft offset water contact shadow
    sg.moveTo(bx + 1.1, by + 1.7)
      .quadraticCurveTo(iso.x + nx + 1.1, iso.y + ny + 1.7, tx + 1.1, ty + 1.7)
      .quadraticCurveTo(iso.x - nx + 1.1, iso.y - ny + 1.7, bx + 1.1, by + 1.7)
      .closePath()
      .fill({ color: SHADOW, alpha: 0.22 });

    // Delicate curved petiole stem
    sg.moveTo(bx - ca * s * 0.34, by - sa * s * 0.22 + 0.5)
      .quadraticCurveTo(bx - ca * s * 0.14, by - sa * s * 0.08, bx, by)
      .stroke({ width: 0.75, color: INK, alpha: 0.62, cap: 'round' });

    // Sculpted asymmetrical botanical leaf blade
    sg.moveTo(bx, by)
      .quadraticCurveTo(
        iso.x + nx * 1.04 - ca * s * 0.12,
        iso.y + ny * 1.04 - sa * s * 0.08,
        tx,
        ty,
      )
      .quadraticCurveTo(
        iso.x - nx * 0.92 - ca * s * 0.12,
        iso.y - ny * 0.92 - sa * s * 0.08,
        bx,
        by,
      )
      .closePath()
      .fill({ color: hex.leafHex, alpha: 0.86 })
      .stroke({ width: 0.82, color: INK, alpha: 0.72, join: 'round' });

    // Sunlit half-blade wash & fine central midrib vein
    sg.moveTo(bx, by)
      .quadraticCurveTo(iso.x - nx * 0.78 - ca * s * 0.1, iso.y - ny * 0.78 - sa * s * 0.06, tx, ty)
      .lineTo(bx, by)
      .closePath()
      .fill({ color: leafHi, alpha: 0.42 });

    sg.moveTo(bx + ca * s * 0.12, by + sa * s * 0.08)
      .lineTo(tx - ca * s * 0.2, ty - sa * s * 0.12)
      .stroke({ width: 0.55, color: INK, alpha: 0.46, cap: 'round' });
  }
}
