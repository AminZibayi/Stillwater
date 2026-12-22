import { CHUNK_SIZE, worldToIso } from '@/core/iso';
import type { PondChunk } from '@/render/world/worldTypes';
import type { ChunkFloraState, WorldPassContext } from './passContext';

/**
 * Subtle cool desaturated mist veil over dormant Waters (parts near lit Shrines /
 * Wish Lanterns are kept clear so sanctuary light reads cleanly).
 */
export function renderDormantMistVeil(
  ctx: WorldPassContext,
  ch: PondChunk,
  flora: ChunkFloraState,
): void {
  if (flora.dormantFactor <= 0.05) return;
  const { nowSec, isVisible, surfaceGfx: sg, isDaylight, sim } = ctx;
  const cxMid = ch.cx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
  const czMid = ch.cz * CHUNK_SIZE + CHUNK_SIZE * 0.5;
  if (!isVisible(cxMid, czMid)) return;
  const veilBase = (isDaylight ? 0.068 : 0.036) * flora.dormantFactor;
  for (let m = 0; m < 2; m++) {
    const mx = cxMid + (m === 0 ? -155 : 165) + Math.sin(nowSec * 0.28 + ch.cx + m * 2.1) * 28;
    const mz = czMid + (m === 0 ? -115 : 125) + Math.cos(nowSec * 0.22 + ch.cz + m * 1.7) * 22;
    const nearLitShrine = ch.lantern.lit && Math.hypot(mx - ch.lantern.x, mz - ch.lantern.z) < 230;
    const nearWishLantern = sim.wishLanterns.lanterns.some(
      (wl) => Math.hypot(mx - wl.x, mz - wl.z) < 165,
    );
    if (nearLitShrine || nearWishLantern) continue;
    const mIso = worldToIso(mx, mz);
    sg.ellipse(mIso.x, mIso.y, 128, 56).fill({
      color: 0x7e95a4,
      alpha: veilBase,
    });
  }
}
