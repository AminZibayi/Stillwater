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
      lan.lightPool.tint = isOpeningShrine ? 0xffdf94 : hex.lanHex;
      const baseAlpha = lan.lit
        ? clamp((0.34 + lan.glowBoost * 0.22) * breath * lanternGlowMul, 0, 0.78)
        : beckon * 0.18 * lanternGlowMul;
      lan.lightPool.alpha = isOpeningShrine
        ? Math.max(baseAlpha, (0.2 + invitePulse * 0.16) * Math.max(0.85, lanternGlowMul))
        : baseAlpha;
    }

    lan.glow.color = isOpeningShrine ? 0xffdf94 : hex.lanHex;
    const baseGlow = lan.lit
      ? (2.1 + lan.glowBoost * 1.2) * breath * lanternGlowMul
      : beckon * 1.5 * lanternGlowMul;
    lan.glow.outerStrength = isOpeningShrine
      ? Math.max(baseGlow, (1.15 + invitePulse * 0.85) * Math.max(0.85, lanternGlowMul))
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

    // Opening First Shrine Pulse (Lantern Cove (0, 0) while unlit): warm golden invitation halo
    if (isOpeningShrine) {
      const haloR = 28 + invitePulse * 7.5;
      g.ellipse(0, 8, 22 + invitePulse * 3, 9.5).fill({
        color: 0xf8d786,
        alpha: 0.13 + invitePulse * 0.1,
      });
      g.ellipse(0, 6, haloR, haloR * ISO_SQUASH).stroke({
        width: 1.45,
        color: 0xf6d478,
        alpha: 0.28 + invitePulse * 0.36,
      });
      const outerP = (nowSec * 0.55) % 1;
      const outerR = 26 + outerP * 22;
      g.ellipse(0, 6, outerR, outerR * ISO_SQUASH).stroke({
        width: 1.0,
        color: 0xffe8a6,
        alpha: (1 - outerP) * 0.42,
      });
    }

    // Diegetic unlit Shrine act halo cues (Acoustic / Offering / Stillness)
    if (!lan.lit) {
      const pulse = 0.5 + Math.sin(nowSec * 2.1 + lan.x * 0.02) * 0.5;
      if (lan.shrineAct === 'acoustic') {
        // Pale teal expanding chime arc hint
        const r = 22 + ((nowSec * 14) % 18);
        const a = clamp(1 - (r - 22) / 18, 0, 1) * (0.28 + beckon * 0.28);
        g.ellipse(0, 6, r, r * ISO_SQUASH).stroke({
          width: 1.05,
          color: 0xaad8d8,
          alpha: a,
        });
      } else if (lan.shrineAct === 'offering') {
        // Soft amber drifting ember ring hint
        g.ellipse(0, 6, 26 + pulse * 3, (26 + pulse * 3) * ISO_SQUASH).stroke({
          width: 1.0,
          color: hex.lanHex,
          alpha: 0.22 + beckon * 0.24,
        });
        for (let k = 0; k < 3; k++) {
          const ang = nowSec * 0.65 + (k * Math.PI * 2) / 3;
          g.circle(Math.cos(ang) * 26, 6 + Math.sin(ang) * 26 * ISO_SQUASH, 1.8).fill({
            color: 0xffe4ad,
            alpha: 0.45 + pulse * 0.25,
          });
        }
      } else {
        // Stillness Shrine: calm concentric water ring + filling golden arc while holding still
        g.ellipse(0, 6, 24, 24 * ISO_SQUASH).stroke({
          width: 1.0,
          color: hex.rippleHex,
          alpha: 0.22 + beckon * 0.22,
        });
        const pct = clamp(lan.stillnessT / 2.5, 0, 1);
        if (pct > 0.01) {
          const segs = Math.max(2, Math.round(pct * 24));
          g.moveTo(28, 6);
          for (let s = 1; s <= segs; s++) {
            const a = (s / 24) * Math.PI * 2 * (pct / (segs / 24));
            g.lineTo(Math.cos(a) * 28, 6 + Math.sin(a) * 28 * ISO_SQUASH);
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
