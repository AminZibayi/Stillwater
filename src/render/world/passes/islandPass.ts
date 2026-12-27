import { worldToIso } from '@/core/iso';
import { traceSmoothClosedLoop } from '@/render/world/geometryHelpers';
import { mixColor } from '@/render/world/proceduralArt';
import type { PondChunk } from '@/render/world/worldTypes';
import type { ChunkFloraState, WorldPassContext } from './passContext';

const INK = 0x10161b;
const SHADOW = 0x060b10;

/** Organic mossy islands with pulsing shoreline rims, 2-tone river stones, and swaying tufts. */
export function renderIslands(ctx: WorldPassContext, ch: PondChunk, flora: ChunkFloraState): void {
  const { nowSec, isVisible, hex } = ctx;
  const mossHi = mixColor(flora.chMossHex, [214, 228, 178], 0.34);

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

    // Subtle sunlit upper-left moss wash
    traceSmoothClosedLoop(
      g,
      isl.pts.map((p) => ({ x: p.x * 0.46 - 3.0, y: p.y * 0.42 - 3.6 })),
    );
    g.fill({ color: mossHi, alpha: 0.28 });

    // Lightly faceted 2-tone river stones with soft base shadows
    for (const rk of isl.rocks) {
      g.ellipse(rk.dx + 0.8, rk.dy - 0.6, rk.rx * 1.05, rk.ry * 0.92).fill({
        color: SHADOW,
        alpha: 0.24,
      });
      g.ellipse(rk.dx, rk.dy - 2, rk.rx, rk.ry)
        .fill(0x4c5860)
        .stroke({ width: 1.05, color: INK });
      g.ellipse(rk.dx - rk.rx * 0.22, rk.dy - 2 - rk.ry * 0.24, rk.rx * 0.52, rk.ry * 0.44).fill({
        color: 0x6f7d86,
        alpha: 0.55,
      });
    }

    // Ink-anchored 2-blade swaying grass tufts
    const wind = Math.sin(nowSec * 1.6 + isl.x * 0.01) * 2.2;
    for (const tf of isl.tufts) {
      const sway = wind + Math.sin(nowSec * 1.9 + tf.phase) * 1.2;
      const tipX = tf.dx + sway;
      const tipY = tf.dy - tf.h;
      g.moveTo(tf.dx, tf.dy)
        .quadraticCurveTo(tf.dx + sway * 0.4, tf.dy - tf.h * 0.55, tipX, tipY)
        .stroke({ width: 2.0, color: INK, alpha: 0.65, cap: 'round' });
      g.moveTo(tf.dx, tf.dy)
        .quadraticCurveTo(tf.dx + sway * 0.4, tf.dy - tf.h * 0.55, tipX, tipY)
        .stroke({ width: 1.2, color: flora.chReedHiHex, cap: 'round' });
      // Shorter companion blade
      const subX = tf.dx + sway * 0.7 - 2.4;
      const subY = tf.dy - tf.h * 0.68;
      g.moveTo(tf.dx - 0.8, tf.dy + 0.4)
        .quadraticCurveTo(tf.dx - 1.8 + sway * 0.25, tf.dy - tf.h * 0.36, subX, subY)
        .stroke({ width: 1.0, color: flora.chReedHex, alpha: 0.88, cap: 'round' });
    }
  }
}
