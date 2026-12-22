import { worldToIso } from '@/core/iso';
import { traceSmoothClosedLoop } from '@/render/world/geometryHelpers';
import type { PondChunk } from '@/render/world/worldTypes';
import type { ChunkFloraState, WorldPassContext } from './passContext';

const INK = 0x10161b;

/** Organic mossy islands with pulsing shoreline rims, rocks, and wind-swayed tufts. */
export function renderIslands(ctx: WorldPassContext, ch: PondChunk, flora: ChunkFloraState): void {
  const { nowSec, isVisible, hex } = ctx;
  for (const isl of ch.islands) {
    const vis = isVisible(isl.x, isl.z);
    isl.container.visible = vis;
    if (!vis) continue;
    const iso = worldToIso(isl.x, isl.z);
    isl.container.position.set(iso.x, iso.y);
    const g = isl.gfx;
    g.clear();

    const rimPulse = 1.07 + Math.sin(nowSec * 1.3 + isl.x * 0.02) * 0.018;
    traceSmoothClosedLoop(
      g,
      isl.pts.map((p) => ({ x: p.x * rimPulse, y: p.y * rimPulse + 2 })),
    );
    g.stroke({ width: 1.15, color: hex.rippleHex, alpha: 0.34 });

    traceSmoothClosedLoop(g, isl.pts);
    g.fill(hex.bankHex).stroke({ width: 1.65, color: hex.rimHex, alpha: 0.82 });

    traceSmoothClosedLoop(
      g,
      isl.pts.map((p) => ({ x: p.x * 0.75, y: p.y * 0.72 - 2.2 })),
    );
    g.fill(flora.chMossHex).stroke({ width: 1.1, color: INK, alpha: 0.55 });

    for (const rk of isl.rocks) {
      g.ellipse(rk.dx, rk.dy - 2, rk.rx, rk.ry)
        .fill(0x4c5860)
        .stroke({ width: 1.05, color: INK });
    }

    const wind = Math.sin(nowSec * 1.6 + isl.x * 0.01) * 2.2;
    for (const tf of isl.tufts) {
      const tipX = tf.dx + wind + Math.sin(nowSec * 1.9 + tf.phase) * 1.2;
      const tipY = tf.dy - tf.h;
      g.moveTo(tf.dx, tf.dy)
        .quadraticCurveTo(tf.dx + wind * 0.4, tf.dy - tf.h * 0.55, tipX, tipY)
        .stroke({ width: 1.25, color: flora.chReedHiHex, cap: 'round' });
    }
  }
}
