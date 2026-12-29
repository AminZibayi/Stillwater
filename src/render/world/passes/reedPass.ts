import { worldToIso } from '@/core/iso';
import { clamp } from '@/core/math';
import { wakeSampleStride } from '@/render/vfx/wake';
import { mixColor } from '@/render/world/proceduralArt';
import type { PondChunk } from '@/render/world/worldTypes';
import type { ChunkFloraState, WorldPassContext } from './passContext';

const INK = 0x10161b;
const SHADOW = 0x060b10;

/**
 * Hand-inked botanical cattail reed clusters with arching marsh-sedge base
 * blades, tapered ink-outlined stalks, 3-value shaded velvet cattails aligned
 * to stalk sway, and boat-hull / wake-ripple coupling.
 */
export function renderReeds(ctx: WorldPassContext, ch: PondChunk, flora: ChunkFloraState): void {
  const { dt, nowSec, boatX, boatZ, boatSpeed, wake, cb, isVisible, hex } = ctx;
  const reedDark = mixColor(flora.chReedHex, [16, 26, 20], 0.44);
  const catDark = mixColor(hex.catHex, [24, 14, 10], 0.48);
  const catHi = mixColor(hex.catHex, [242, 204, 148], 0.44);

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

    // Soft submerged contact shadow & gently breathing waterline ripples
    const ripplePulse = 1 + Math.sin(nowSec * 1.65 + reed.x * 0.04) * 0.04;
    g.ellipse(0, 2.2, 13.5, 5.6).fill({ color: SHADOW, alpha: 0.24 });
    g.ellipse(0, 1.6, 15.2 * ripplePulse, 6.4 * ripplePulse).stroke({
      width: 0.85,
      color: hex.rippleHex,
      alpha: 0.3,
    });
    g.ellipse(0, 1.6, 9.4 * ripplePulse, 4.0 * ripplePulse).stroke({
      width: 0.75,
      color: hex.rippleHex,
      alpha: 0.22,
    });

    const wind = Math.sin(nowSec * 1.55 + reed.x * 0.03) * 2.8;
    const sway = reed.bend + wind;
    const seed = Math.sin(reed.x * 0.13 + reed.z * 0.09);

    // Back arching marsh-sedge blades (darker foliage framing the cluster)
    const drawSedgeBlade = (
      bx: number,
      by: number,
      reachX: number,
      reachY: number,
      width: number,
      fillCol: number,
    ): void => {
      const tipX = bx + reachX + sway * 0.62;
      const tipY = by - reachY;
      const midX = bx + reachX * 0.44 + sway * 0.28;
      const midY = by - reachY * 0.68;
      g.moveTo(bx - width * 0.5, by)
        .quadraticCurveTo(midX - width * 0.42, midY, tipX, tipY)
        .quadraticCurveTo(midX + width * 0.45, midY + 1.6, bx + width * 0.5, by)
        .closePath()
        .fill(fillCol)
        .stroke({ width: 0.85, color: INK, alpha: 0.85, join: 'round' });
    };

    drawSedgeBlade(-4.5, 0.8, -10.5 - seed * 2.2, 17.5, 2.6, reedDark);
    drawSedgeBlade(4.2, 0.8, 10.8 + seed * 2.0, 16.5, 2.5, reedDark);

    // Main reed stalks with ink contours, wet dark bases, sunlit highlights & sculpted cattails
    for (const st of reed.stalks) {
      const totalLean = st.lean + sway;
      const tipX = st.dx + totalLean;
      const tipY = -st.h;
      const ctrlX = st.dx + totalLean * 0.38;
      const ctrlY = -st.h * 0.52;

      // Ink understroke + core stalk + sunlit edge highlight
      g.moveTo(st.dx, 1.2)
        .quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
        .stroke({ width: 3.1, color: INK, alpha: 0.86, cap: 'round' });
      g.moveTo(st.dx, 1.0)
        .quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
        .stroke({ width: 1.75, color: flora.chReedHex, cap: 'round' });
      g.moveTo(st.dx - 0.35, -3)
        .quadraticCurveTo(ctrlX - 0.35, ctrlY, tipX - 0.3, tipY + 2)
        .stroke({ width: 0.65, color: flora.chReedHiHex, alpha: 0.62, cap: 'round' });

      // Wet dark waterline collar at stalk base
      g.moveTo(st.dx, 1.4)
        .lineTo(st.dx + totalLean * 0.06, -4.2)
        .stroke({ width: 1.85, color: reedDark, alpha: 0.72, cap: 'round' });

      if (st.hasCattail) {
        // Compute stalk tangent at the tip so the cattail aligns naturally with sway
        const tx = tipX - ctrlX;
        const ty = tipY - ctrlY;
        const tLen = Math.hypot(tx, ty) || 1;
        const ux = tx / tLen;
        const uy = ty / tLen;
        const nx = -uy;
        const ny = ux;

        // Delicate dry-awn tip spike extending past the velvet head
        const awnBaseX = tipX + ux * 2.5;
        const awnBaseY = tipY + uy * 2.5;
        const awnTipX = tipX + ux * 9.8;
        const awnTipY = tipY + uy * 9.8;
        g.moveTo(awnBaseX, awnBaseY)
          .lineTo(awnTipX, awnTipY)
          .stroke({ width: 1.5, color: INK, alpha: 0.82, cap: 'round' });
        g.moveTo(awnBaseX, awnBaseY)
          .lineTo(awnTipX, awnTipY)
          .stroke({ width: 0.75, color: 0xd8c392, cap: 'round' });

        // Sculpted velvet cattail head (aligned along tangent)
        const cx = tipX - ux * 1.2;
        const cy = tipY - uy * 1.2;
        const halfL = 5.6;
        const halfW = 2.55;
        const topX = cx + ux * halfL;
        const topY = cy + uy * halfL;
        const botX = cx - ux * halfL;
        const botY = cy - uy * halfL;

        // Base velvet body
        g.moveTo(topX, topY)
          .quadraticCurveTo(cx + nx * halfW * 1.28, cy + ny * halfW * 1.28, botX, botY)
          .quadraticCurveTo(cx - nx * halfW * 1.28, cy - ny * halfW * 1.28, topX, topY)
          .closePath()
          .fill(hex.catHex)
          .stroke({ width: 1.05, color: INK, join: 'round' });

        // Right-side umber velvet shadow crescent
        g.moveTo(topX - ux * 1.0, topY - uy * 1.0)
          .quadraticCurveTo(
            cx + nx * halfW * 0.96,
            cy + ny * halfW * 0.96,
            botX + ux * 1.0,
            botY + uy * 1.0,
          )
          .quadraticCurveTo(
            cx + nx * halfW * 0.2,
            cy + ny * halfW * 0.2,
            topX - ux * 1.0,
            topY - uy * 1.0,
          )
          .closePath()
          .fill({ color: catDark, alpha: 0.52 });

        // Left-side warm sunlit velvet highlight
        g.moveTo(topX - ux * 1.3 - nx * 0.4, topY - uy * 1.3 - ny * 0.4)
          .quadraticCurveTo(
            cx - nx * halfW * 0.78,
            cy - ny * halfW * 0.78,
            botX + ux * 1.8 - nx * 0.4,
            botY + uy * 1.8 - ny * 0.4,
          )
          .stroke({ width: 0.95, color: catHi, alpha: 0.62, cap: 'round' });

        // Tiny dark calyx collar where stalk meets cattail
        g.moveTo(botX - nx * 1.4, botY - ny * 1.4)
          .lineTo(botX + nx * 1.4, botY + ny * 1.4)
          .stroke({ width: 1.1, color: INK, alpha: 0.8, cap: 'round' });
      }
    }

    // Front sunlit marsh-sedge blades framing the waterline
    drawSedgeBlade(-1.8, 1.5, -7.2 + seed * 1.5, 13.5, 2.3, flora.chReedHex);
    drawSedgeBlade(1.4, 1.6, 6.8 - seed * 1.4, 12.2, 2.1, flora.chReedHiHex);
  }
}
