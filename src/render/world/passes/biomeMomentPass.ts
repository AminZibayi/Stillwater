import { CHUNK_SIZE, ISO_SQUASH, worldToIso } from '@/core/iso';
import type { PondChunk } from '@/render/world/worldTypes';
import type { ChunkFloraState, WorldPassContext } from './passContext';

/**
 * All 10 Biome Moments (living atmospheric spectacles in awakened Waters):
 * Silver Surge streaks, Seed Drift fluff, sunlit dapple, Petal Tide, and the
 * gentle default shimmer arc for the remaining Waters.
 */
export function renderBiomeMoment(
  ctx: WorldPassContext,
  ch: PondChunk,
  flora: ChunkFloraState,
): void {
  if (
    !flora.isWaterAwakened ||
    !ctx.isVisible(ch.cx * CHUNK_SIZE + CHUNK_SIZE * 0.5, ch.cz * CHUNK_SIZE + CHUNK_SIZE * 0.5)
  ) {
    return;
  }
  const { nowSec, weather, hex, surfaceGfx: sg } = ctx;
  const cxMid = ch.cx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
  const czMid = ch.cz * CHUNK_SIZE + CHUNK_SIZE * 0.5;
  const midIso = worldToIso(cxMid, czMid);
  switch (ch.biome.id) {
    case 'silver_bend': {
      // Silver Surge shimmer streaks
      for (let s = 0; s < 3; s++) {
        const drift = ((nowSec * 36 + s * 160) % 480) - 240;
        sg.moveTo(midIso.x + drift - 28, midIso.y - 40 + s * 44)
          .lineTo(midIso.x + drift + 28, midIso.y - 44 + s * 44)
          .stroke({ width: 1.4, color: 0xd8eef5, alpha: 0.24, cap: 'round' });
      }
      break;
    }
    case 'cattail_hollow': {
      // Seed Drift cattail fluff in Breeze
      if (weather === 'breeze') {
        for (let k = 0; k < 4; k++) {
          const fx = midIso.x + (((nowSec * 28 + k * 140) % 520) - 260);
          const fy = midIso.y + Math.sin(nowSec * 1.4 + k * 2.1) * 48 + (k - 1.5) * 32;
          sg.circle(fx, fy, 2.2).fill({ color: 0xf6efe0, alpha: 0.36 });
        }
      }
      break;
    }
    case 'dragonfly_reach': {
      // Sunlit Glass dappled shafts
      for (let k = 0; k < 3; k++) {
        const sx = midIso.x + (k - 1) * 150 + Math.sin(nowSec * 0.4 + k) * 18;
        const sy = midIso.y + (k % 2 === 0 ? -24 : 34);
        sg.ellipse(sx, sy, 46, 20).fill({ color: 0xf6e6b8, alpha: 0.085 });
      }
      break;
    }
    case 'lotus_basin': {
      // Petal Tide concentric drifting petals
      for (let k = 0; k < 6; k++) {
        const a = nowSec * 0.14 + (k * Math.PI * 2) / 6;
        const rr = 140 + Math.sin(nowSec * 0.5 + k) * 28;
        sg.ellipse(
          midIso.x + Math.cos(a) * rr,
          midIso.y + Math.sin(a) * rr * ISO_SQUASH,
          4.2,
          2.0,
        ).fill({ color: hex.lotusHex, alpha: 0.44 });
      }
      break;
    }
    default: {
      // Gentle awakened shimmer arc for Harbor Wake, Reed Chorus, Tidal Breath, Pebble Chorus, Rain Canopy, Patient Heron
      const rr = 82 + Math.sin(nowSec * 1.2 + ch.cx) * 14;
      sg.ellipse(midIso.x, midIso.y, rr, rr * ISO_SQUASH).stroke({
        width: 0.9,
        color: hex.lanHex,
        alpha: 0.1,
      });
      break;
    }
  }
}
