import { rgbToHex } from '@/content/palettes';
import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import { drawArticulatedFish, mixColor } from '@/render/world/proceduralArt';
import type { PondChunk } from '@/render/world/worldTypes';
import type { ChunkFloraState, WorldPassContext } from './passContext';

const INK = 0x10161b;

/**
 * Readable silhouetted underwater pond fish & breaching arcs (scaled 35%->100%
 * by Water awakening): swim simulation, breach event pushes, and articulated
 * S-curve rendering with wake shimmer.
 */
export function renderFish(ctx: WorldPassContext, ch: PondChunk, flora: ChunkFloraState): void {
  const {
    dt,
    nowSec,
    boatX,
    boatZ,
    alertMul,
    fishBreachFreqMul,
    fishVisibilityMul,
    cb,
    sim,
    isVisible,
    hex,
    palette,
    subsurfaceGfx: sg,
    solids,
  } = ctx;
  const waterWildlifeScale = lerp(0.35, 1.0, flora.chunkAwakeRatio);
  const breachBelly = mixColor(hex.fishBreachHex, [252, 238, 212], 0.55);

  for (const f of ch.fish) {
    const wasBreaching = f.breaching;
    const fishEvents = sim.stepFish(f, {
      dt,
      nowSec,
      boatX,
      boatZ,
      alertMul,
      fishBreachFreqMul,
      waterWildlifeScale,
      visible: isVisible(f.x, f.z),
      solids,
    });
    if (fishEvents.breachStarted) {
      sim.events.push({ kind: 'fishBreached', x: f.x, z: f.z });
    }
    if (wasBreaching) {
      if (fishEvents.splash) {
        f.container.visible = false;
        cb.onFishSplash?.(f.x, f.z);
      } else if (isVisible(f.x, f.z)) {
        f.container.visible = true;
        const iso = worldToIso(f.x, f.z);
        const p = f.breachT / f.breachDur;
        const h = Math.sin(p * Math.PI) * f.arcH;
        f.container.position.set(iso.x, iso.y);
        f.container.zIndex = Math.round(f.z);
        const fg = f.gfx;
        fg.clear();
        const dir = f.vx >= 0 ? 1 : -1;
        // Pitch naturally along the parabolic leap arc (nose up on ascent, nose down on dive)
        const arcPitch = (0.5 - p) * 1.15;
        const bAng = dir === 1 ? -arcPitch : Math.PI + arcPitch;
        const bca = Math.cos(bAng);
        const bsa = Math.sin(bAng);
        const bnx = -bsa * dir;
        const bny = bca * dir;
        const wag = Math.sin(p * Math.PI * 7) * 2.8;
        const sz = f.size * 1.08;

        // Shrinking water shadow directly beneath the leaping fish
        fg.ellipse(0, 2, sz * (1 - h / 82), sz * 0.32).fill({
          color: 0x060b10,
          alpha: 0.26 * (1 - h / 90),
        });

        // Forked vermilion tail fin flexing in mid-air
        const tBaseX = -bca * sz * 0.78;
        const tBaseY = -h - bsa * sz * 0.78;
        const tTipX = -bca * sz * 1.52 + bnx * wag * 0.45;
        const tTipY = -h - bsa * sz * 1.52 + bny * wag * 0.45;
        fg.moveTo(tBaseX, tBaseY)
          .lineTo(tTipX + bnx * 3.8, tTipY + bny * 3.8)
          .lineTo(tBaseX - bca * sz * 0.42, tBaseY - bsa * sz * 0.42)
          .lineTo(tTipX - bnx * 3.8, tTipY - bny * 3.8)
          .closePath()
          .fill(0xd96b48)
          .stroke({ width: 0.95, color: INK, join: 'round' });

        // Curved arched body silhouette with sunlit belly highlight & side fin
        const noseX = bca * sz * 0.92;
        const noseY = -h + bsa * sz * 0.92;
        const backX = bnx * sz * 0.44;
        const backY = -h + bny * sz * 0.44;
        const bellyX = -bnx * sz * 0.38;
        const bellyY = -h - bny * sz * 0.38;
        fg.moveTo(noseX, noseY)
          .quadraticCurveTo(backX, backY, tBaseX, tBaseY)
          .quadraticCurveTo(bellyX, bellyY, noseX, noseY)
          .closePath()
          .fill(hex.fishBreachHex)
          .stroke({ width: 1.2, color: INK, join: 'round' });

        // Sunlit belly sheen & delicate pectoral fin
        fg.moveTo(noseX * 0.55 - bnx * 0.6, -h + bsa * sz * 0.5 - bny * 0.6)
          .quadraticCurveTo(bellyX * 0.72, -h - bny * sz * 0.25, tBaseX * 0.65, -h - bsa * sz * 0.5)
          .stroke({ width: 1.15, color: breachBelly, alpha: 0.65, cap: 'round' });
        fg.moveTo(bca * sz * 0.12, -h + bsa * sz * 0.12)
          .quadraticCurveTo(
            -bca * sz * 0.1 - bnx * sz * 0.34,
            -h - bsa * sz * 0.1 - bny * sz * 0.34,
            -bca * sz * 0.26 - bnx * sz * 0.1,
            -h - bsa * sz * 0.26 - bny * sz * 0.1,
          )
          .closePath()
          .fill({ color: 0xd96b48, alpha: 0.8 })
          .stroke({ width: 0.7, color: INK, join: 'round' });

        // Eye
        fg.circle(
          bca * sz * 0.5 + bnx * sz * 0.08,
          -h + bsa * sz * 0.5 + bny * sz * 0.08,
          1.05,
        ).fill(INK);
      }
    } else {
      f.container.visible = false;

      // Draw articulated S-curve pond fish with pectoral fins, forked tail & wake shimmer
      if (isVisible(f.x, f.z)) {
        const iso = worldToIso(f.x, f.z);
        const ang = Math.atan2(f.vz * ISO_SQUASH, f.vx);
        const bodyAlpha = clamp(0.78 * fishVisibilityMul * waterWildlifeScale, 0.24, 0.94);
        drawArticulatedFish(sg, iso.x, iso.y, ang, f.size, f.phase * 1.35, {
          bodyColor: hex.fishBodyHex,
          finColor: mixColor(hex.fishBodyHex, palette.waveStroke, 0.28),
          outlineColor: rgbToHex(palette.waveStroke),
          outlineAlpha: 0.52 * waterWildlifeScale,
          bodyAlpha,
          finAlpha: bodyAlpha * 0.72,
          isKoi: false,
          rippleColor: hex.rippleHex,
        });
      }
    }
  }
}
