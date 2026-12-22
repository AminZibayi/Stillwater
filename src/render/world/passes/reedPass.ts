import { worldToIso } from '@/core/iso';
import { clamp } from '@/core/math';
import { wakeSampleStride } from '@/render/vfx/wake';
import type { PondChunk } from '@/render/world/worldTypes';
import type { ChunkFloraState, WorldPassContext } from './passContext';

const INK = 0x10161b;

/**
 * Wispy ultra-thin swaying cattail reed clusters with boat-hull bend and
 * wake-ripple coupling plus a soft surface oval at each base.
 */
export function renderReeds(ctx: WorldPassContext, ch: PondChunk, flora: ChunkFloraState): void {
  const { dt, nowSec, boatX, boatZ, boatSpeed, wake, cb, isVisible, hex } = ctx;
  for (const reed of ch.reeds) {
    const d = Math.hypot(boatX - reed.x, boatZ - reed.z);
    reed.rustleCooldown = Math.max(0, reed.rustleCooldown - dt);
    let targetBend = 0;
    if (d < 96) {
      targetBend = (boatX < reed.x ? 1 : -1) * (96 - d) * 0.28;
      if (reed.rustleCooldown <= 0 && boatSpeed > 16) {
        cb.onReedRustle?.(reed.x, reed.z);
        reed.rustleCooldown = 1.4;
      }
    } else if (d < 240 && wake.length > 0) {
      for (let wi = 0; wi < wake.length; wi += wakeSampleStride) {
        const wk = wake[wi];
        const spread = 10 + wk.age * (26 + wk.speed * 0.25);
        const wDist = Math.hypot(reed.x - wk.x, reed.z - wk.z);
        if (Math.abs(wDist - spread) < 24) {
          const dir = wk.x < reed.x ? 1 : -1;
          targetBend = dir * (1 - wk.age / wk.maxAge) * clamp(wk.speed / 50, 0.2, 1.0) * 6.5;
          break;
        }
      }
    }
    reed.bendVel += ((targetBend - reed.bend) * 24 - reed.bendVel * 4.2) * dt;
    reed.bend += reed.bendVel * dt;

    const vis = isVisible(reed.x, reed.z);
    reed.container.visible = vis;
    if (!vis) continue;

    const iso = worldToIso(reed.x, reed.z);
    reed.container.position.set(iso.x, iso.y);
    reed.container.zIndex = Math.round(reed.z);
    const g = reed.gfx;
    g.clear();

    // Soft concentric surface ovals at reed base
    g.ellipse(0, 1.5, 14, 6.2).stroke({ width: 0.9, color: hex.rippleHex, alpha: 0.34 });
    g.ellipse(0, 1.5, 8.5, 3.8).stroke({ width: 0.8, color: hex.rippleHex, alpha: 0.26 });

    const wind = Math.sin(nowSec * 1.55 + reed.x * 0.03) * 2.8;
    for (const st of reed.stalks) {
      const tipX = st.dx + st.lean + reed.bend + wind;
      const tipY = -st.h;
      const ctrlX = st.dx + (st.lean + reed.bend + wind) * 0.38;
      const ctrlY = -st.h * 0.52;
      g.moveTo(st.dx, 0)
        .quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
        .stroke({ width: 1.45, color: flora.chReedHex, cap: 'round' });
      if (st.hasCattail) {
        g.moveTo(tipX, tipY - 2)
          .lineTo(tipX + (reed.bend + wind) * 0.05, tipY - 8)
          .stroke({ width: 0.95, color: flora.chReedHiHex, cap: 'round' });
        g.ellipse(tipX, tipY + 2, 2.2, 5.0)
          .fill(hex.catHex)
          .stroke({ width: 1.0, color: INK });
      }
    }
  }
}
