import { hasFixedWeatherVane } from '@/content/biomes';
import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp } from '@/core/math';
import { drawProceduralStoneShrine, drawProceduralWeatherVane } from '@/render/world/proceduralArt';
import type { PondChunk } from '@/render/world/worldTypes';
import type { ChunkFloraState, WorldPassContext } from './passContext';

const INK = 0x10161b;

/**
 * Multi-tier stone tōrō lantern sanctuary: Stillness/Opening Shrine acts,
 * smooth continuous radial glow halo, diegetic act cues, and the procedural
 * weather vane on the 3 landmark Shrines.
 */
export function renderStoneLantern(
  ctx: WorldPassContext,
  ch: PondChunk,
  flora: ChunkFloraState,
): void {
  const { dt, nowSec, boatX, boatZ, boatSpeed, hoverWorld, lanternGlowMul, timeOfDay, isDaylight } =
    ctx;
  const { showWeatherVanes, weather, sim, isVisible, hex } = ctx;
  // Multi-tier stone tōrō lantern sanctuary + smooth continuous radial glow halo
  const lan = ch.lantern;
  if (lan.glowBoost > 0) lan.glowBoost = Math.max(0, lan.glowBoost - dt * 0.45);
  const dLan = Math.hypot(boatX - lan.x, boatZ - lan.z);
  const isOpeningShrine = !lan.lit && ch.canonicalCx === 0 && ch.canonicalCz === 0;

  // Stage 2 Water Bell unlock callback when approaching Lantern Cove's canonical Shrine while unlit
  if (!sim.firstShrineApproached && isOpeningShrine && dLan < 150) {
    sim.markFirstShrineApproached(lan.x, lan.z);
  }

  // Earned Stillness Shrine act: hold still (<12 u/s) within 145u for 2.5s
  sim.updateStillnessShrine(lan, dLan, boatSpeed, dt);

  // Curated Scarcity: Weather-Vane only exists on the 3 landmark Shrines
  const vaneVisible =
    lan.hasWeatherVane &&
    hasFixedWeatherVane(ch.cx, ch.cz) &&
    (showWeatherVanes || flora.isWaterAwakened);
  if (lan.weatherVaneGfx) {
    lan.weatherVaneGfx.visible = vaneVisible;
  }

  const prox = clamp(1 - dLan / 340, 0, 1);
  const hover =
    hoverWorld && Math.hypot(hoverWorld.x - lan.x, hoverWorld.z - lan.z) < 58 ? 0.58 : 0;
  const beckon = Math.max(prox * 0.52, hover);
  // Smooth, jitter-free breathing flicker
  const breath = 0.94 + Math.sin(nowSec * 2.1 + lan.x * 0.01) * 0.06;
  const invitePulse = 0.5 + Math.sin(nowSec * 1.9) * 0.5;
  const sunBreakActive = isDaylight && lan.lit;

  const lanVis = isVisible(lan.x, lan.z);
  lan.container.visible = lanVis;
  lan.lightPool.visible = lanVis && (lan.lit || beckon > 0.12 || isOpeningShrine);
  if (lanVis) {
    const iso = worldToIso(lan.x, lan.z);
    lan.container.position.set(iso.x, iso.y);
    lan.lightPool.position.set(iso.x, iso.y - 14);
    // Daylight golden sun-break pools part the overcast veil around lit Shrines
    if (sunBreakActive) {
      lan.lightPool.scale.set(2.85, 1.85);
      lan.lightPool.tint = timeOfDay === 'jade' ? 0xfff0b8 : 0xffe49e;
      const baseLitA = clamp((0.36 + lan.glowBoost * 0.22) * breath * lanternGlowMul, 0, 0.8);
      lan.lightPool.alpha = Math.max(baseLitA, 0.38 * breath);
    } else {
      lan.lightPool.scale.set(2.2, 1.45);
      lan.lightPool.tint = isOpeningShrine ? 0xf2d18c : hex.lanHex;
      const baseAlpha = lan.lit
        ? clamp((0.34 + lan.glowBoost * 0.22) * breath * lanternGlowMul, 0, 0.78)
        : beckon * 0.18 * lanternGlowMul;
      lan.lightPool.alpha = isOpeningShrine
        ? Math.max(baseAlpha, (0.17 + invitePulse * 0.09) * Math.max(0.85, lanternGlowMul))
        : baseAlpha;
    }

    lan.glow.color = isOpeningShrine ? 0xf2d18c : hex.lanHex;
    const baseGlow = lan.lit
      ? (2.1 + lan.glowBoost * 1.2) * breath * lanternGlowMul
      : beckon * 1.5 * lanternGlowMul;
    lan.glow.outerStrength = isOpeningShrine
      ? Math.max(baseGlow, (0.72 + invitePulse * 0.46) * Math.max(0.85, lanternGlowMul))
      : baseGlow;

    const g = lan.gfx;
    const bg = lan.bulbGfx;
    const fg = lan.frameGfx;
    g.clear();
    bg.clear();
    fg.clear();

    // Warm golden sun-break surface shimmer around lit Shrines during Dawn / Jade
    if (sunBreakActive) {
      const sunR = 32 + Math.sin(nowSec * 1.6 + lan.x * 0.02) * 2.5;
      g.ellipse(0, 9, sunR, sunR * ISO_SQUASH).fill({
        color: 0xffe8a6,
        alpha: 0.14 * breath,
      });
      g.ellipse(0, 9, sunR * 0.65, sunR * 0.65 * ISO_SQUASH).stroke({
        width: 0.9,
        color: 0xfff2c2,
        alpha: 0.24 * breath,
      });
    }

    // Opening First Shrine (Lantern Cove (0, 0) while unlit): calmed warm-bronze acoustic cue
    // paired with the hanging bronze bell (no conflicting pale-teal ring or loud double-gold halo).
    if (isOpeningShrine) {
      g.ellipse(0, 7, 20 + invitePulse * 2, 8.2).fill({
        color: 0xe6c37a,
        alpha: 0.06 + invitePulse * 0.045,
      });
      const outerP = (nowSec * 0.42) % 1;
      const outerR = 22 + outerP * 30;
      g.ellipse(0, 6, outerR, outerR * ISO_SQUASH).stroke({
        width: 1.1,
        color: 0xd9b87a,
        alpha: (1 - outerP) * (0.34 + beckon * 0.14),
      });
    }

    // Diegetic unlit Shrine act halo cues (Acoustic / Offering / Stillness)
    const showOfferingBasin = !lan.lit && lan.shrineAct === 'offering';
    if (!lan.lit) {
      const pulse = 0.5 + Math.sin(nowSec * 2.1 + lan.x * 0.02) * 0.5;
      if (lan.shrineAct === 'acoustic') {
        // Non-opening acoustic shrines keep the pale teal expanding chime arc hint
        if (!isOpeningShrine) {
          const r = 22 + ((nowSec * 14) % 18);
          const a = clamp(1 - (r - 22) / 18, 0, 1) * (0.28 + beckon * 0.28);
          g.ellipse(0, 6, r, r * ISO_SQUASH).stroke({
            width: 1.05,
            color: 0xaad8d8,
            alpha: a,
          });
        }
      } else if (lan.shrineAct === 'offering') {
        // Warm recessed amber water halo under the plinth & floating-lantern basin
        g.ellipse(19.5, 5.5, 13 + pulse * 1.6, 5.8 + pulse * 0.7).fill({
          color: 0xe8a85c,
          alpha: 0.14 + pulse * 0.08 + beckon * 0.1,
        });
        g.ellipse(19.5, 5.5, 14.5 + pulse * 2.4, (14.5 + pulse * 2.4) * ISO_SQUASH).stroke({
          width: 0.95,
          color: hex.lanHex,
          alpha: 0.24 + beckon * 0.22,
        });
      } else {
        // Stillness Shrine: pre-stop glass-calm concentric mirror rings that visibly
        // steady and brighten as boatSpeed drops below 30 u/s, and shimmer faintly when disturbed.
        const calmness = clamp(1 - boatSpeed / 30, 0, 1);
        const disturb = clamp(boatSpeed / 35, 0, 1) * prox;
        const mirrorAlpha = 0.14 + calmness * (0.14 + prox * 0.18) + beckon * 0.08;
        g.ellipse(0, 6, 36, 36 * ISO_SQUASH).fill({
          color: 0xcfe4e0,
          alpha: 0.05 + calmness * (0.04 + prox * 0.06),
        });
        const ringRadii = [21, 29, 36] as const;
        for (let rIdx = 0; rIdx < ringRadii.length; rIdx++) {
          const wobble =
            disturb > 0.02
              ? Math.sin(nowSec * 3.8 + rIdx * 1.9 + lan.x * 0.02) * (1.2 + disturb * 1.8)
              : 0;
          const r = ringRadii[rIdx] + wobble;
          const ringAlpha = mirrorAlpha * (rIdx === 1 ? 1.15 : 0.78);
          g.ellipse(0, 6, r, r * ISO_SQUASH).stroke({
            width: rIdx === 1 ? 1.15 : 0.9,
            color: rIdx === 1 ? 0xd9ece8 : 0xc0dad6,
            alpha: clamp(ringAlpha - disturb * 0.08, 0.08, 0.62),
          });
        }
        const pct = clamp(lan.stillnessT / 2.5, 0, 1);
        if (pct > 0.01) {
          const segs = Math.max(2, Math.round(pct * 24));
          g.moveTo(29, 6);
          for (let s = 1; s <= segs; s++) {
            const a = (s / 24) * Math.PI * 2 * (pct / (segs / 24));
            g.lineTo(Math.cos(a) * 29, 6 + Math.sin(a) * 29 * ISO_SQUASH);
          }
          g.stroke({ width: 2.0, color: 0xf4cf76, alpha: 0.85, cap: 'round' });
        }
      }
    }

    // High-craft procedural stone tōrō Shrine (stone on `g`, GlowFilter core on `bg`)
    drawProceduralStoneShrine(
      g,
      bg,
      nowSec,
      lan.x * 0.013 + lan.z * 0.017,
      lan.lit,
      beckon,
      breath,
      isOpeningShrine,
      invitePulse,
      hex.lanHex,
      hex.lanRefHex,
    );

    // Crisp carved lattice sits above the GlowFilter bulb, so lit fire shines behind it.
    fg.moveTo(-4.4, -24.0)
      .lineTo(4.4, -24.0)
      .moveTo(0, -28.8)
      .lineTo(0, -19.0)
      .stroke({ width: 0.75, color: INK, alpha: lan.lit ? 0.38 : 0.65 });

    // Offering Shrine signifier: hand-inked unlit stone floating-lantern basin beside the plinth
    // (drawn strictly on `g`, never on the GlowFilter bulb layer).
    if (showOfferingBasin) {
      const bx = 19.5;
      const by = 3.5;
      const wickPulse = 0.5 + Math.sin(nowSec * 2.1 + lan.x * 0.02) * 0.5;
      // Water contact shadow
      g.ellipse(bx, by + 2.6, 8.2, 3.2).fill({ color: 0x162229, alpha: 0.32 });
      // Shallow carved stone basin rim
      g.ellipse(bx, by + 1.1, 7.6, 3.3)
        .fill(0x3b464f)
        .stroke({ width: 0.95, color: INK });
      g.ellipse(bx, by - 0.1, 7.4, 3.1)
        .fill(0x525f6a)
        .stroke({ width: 0.95, color: INK });
      // Recessed dark-amber basin water
      g.ellipse(bx, by - 0.1, 5.4, 2.2).fill({ color: 0x2b2824, alpha: 0.92 });
      g.ellipse(bx, by - 0.1, 4.3, 1.7).fill({
        color: 0xd99b52,
        alpha: 0.22 + wickPulse * 0.14 + beckon * 0.12,
      });
      // Unlit folded paper floating lantern resting inside the basin
      g.poly([bx - 2.6, by - 0.5, bx - 1.9, by - 4.0, bx + 1.9, by - 4.0, bx + 2.6, by - 0.5], true)
        .fill(0xcab590)
        .stroke({ width: 0.8, color: INK, join: 'round' });
      g.moveTo(bx, by - 4.0)
        .lineTo(bx, by - 0.5)
        .stroke({ width: 0.6, color: 0x7c6848, alpha: 0.7 });
      g.ellipse(bx, by - 0.5, 2.8, 1.0)
        .fill(0x6e5438)
        .stroke({ width: 0.7, color: INK });
      // Subtle warm unlit ember invitation dot at wick
      g.circle(bx, by - 2.2, 1.1).fill({
        color: 0xffe4ad,
        alpha: 0.35 + wickPulse * 0.28 + beckon * 0.2,
      });
    }

    // Subtle hanging bronze bell & sparkling golden glint on the unlit Opening Shrine
    if (isOpeningShrine) {
      const bellX = 11.6;
      const bellY = -24.4;
      const bellSway = Math.sin(nowSec * 2.2) * 0.7;
      g.moveTo(11.8, -28.2)
        .lineTo(bellX + bellSway, bellY - 2.2)
        .stroke({ width: 0.9, color: INK });
      g.poly(
        [
          bellX - 1.6 + bellSway,
          bellY - 2.0,
          bellX + 1.6 + bellSway,
          bellY - 2.0,
          bellX + 2.5 + bellSway,
          bellY + 1.4,
          bellX - 2.5 + bellSway,
          bellY + 1.4,
        ],
        true,
      )
        .fill(0xd9ab54)
        .stroke({ width: 0.9, color: INK, join: 'round' });
      const glintSpark = (0.5 + Math.sin(nowSec * 2.7) * 0.5) ** 2.4;
      if (glintSpark > 0.08) {
        const gx = bellX + 0.6 + bellSway;
        const gy = bellY - 0.8;
        const arm = 2.6 + glintSpark * 4.2;
        g.circle(gx, gy, 2.2 + glintSpark * 1.8).fill({
          color: 0xffe9a3,
          alpha: 0.34 * glintSpark,
        });
        g.moveTo(gx - arm, gy)
          .lineTo(gx + arm, gy)
          .moveTo(gx, gy - arm)
          .lineTo(gx, gy + arm)
          .stroke({ width: 1.0, color: 0xfff8dc, alpha: 0.9 * glintSpark, cap: 'round' });
      }
    }

    // Fixed World Instrument: procedural oxidized-brass Shrine Weather-Vane
    if (lan.weatherVaneGfx && vaneVisible) {
      drawProceduralWeatherVane(lan.weatherVaneGfx, nowSec, lan.x, weather);
    }
  }
}
