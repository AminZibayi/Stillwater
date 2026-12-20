import { type PondPalette, type TimeOfDay, rgbToHex } from '../../content/palettes';
import { ISO_SQUASH, worldToIso } from '../../core/iso';
import { clamp, lerp } from '../../core/math';
import { BOATHOUSE_LAYOUT } from '../../sim/world/chunkTopology';
import { traceSmoothClosedLoop } from './geometryHelpers';
import { drawProceduralSundial, mixColor } from './proceduralArt';
import type { MooringPier } from './worldTypes';

const INK = 0x10161b;

export function renderMooringPierView(
  boathouseRestored: boolean,
  pier: MooringPier,
  nowSec: number,
  boatX: number,
  boatZ: number,
  vis: boolean,
  palette: PondPalette,
  lanternGlowMul: number,
  mooredPierActive = false,
  playerHull: 'skiff' | 'launch' = 'skiff',
  timeOfDay: TimeOfDay = 'dusk',
): void {
  pier.container.visible = vis;
  pier.lightPool.visible = vis;
  pier.slipGfx.visible = vis;
  if (pier.isletContainer) pier.isletContainer.visible = vis;
  if (pier.cabinContainer) pier.cabinContainer.visible = vis;
  if (!vis) return;

  const iso = worldToIso(pier.x, pier.z);
  const slipIso = worldToIso(pier.slipX, pier.slipZ);
  pier.container.position.set(iso.x, iso.y);
  pier.container.zIndex = Math.round(
    pier.kind === 'boathouse' ? BOATHOUSE_LAYOUT.pierZ + 12 : pier.z + 4,
  );

  const lanHex = rgbToHex(palette.lanternGlow);
  const bankHex = rgbToHex(palette.bank);
  const mossHex = rgbToHex(palette.bankMoss);
  const rimHex = rgbToHex(palette.bankRim);
  const reedHiHex = rgbToHex(palette.reedHi);
  const rippleHex = rgbToHex(palette.ripple);
  const breath = 0.94 + Math.sin(nowSec * 2.0 + pier.x * 0.02) * 0.06;

  // Theme-harmonized architectural tones (warmer repaired cedar when boathouse is restored)
  const isRestored = pier.restored || (pier.kind === 'boathouse' && boathouseRestored);
  const cedarMain = mixColor(isRestored ? 0x8f6342 : 0x7d583e, palette.bank, 0.24);
  const cedarLight = mixColor(isRestored ? 0xa67752 : 0x956c4d, palette.bankRim, 0.16);
  const cedarDark = mixColor(0x523927, palette.bank, 0.34);
  const shingleRoof = mixColor(isRestored ? 0x6b4735 : 0x3f4954, palette.bank, 0.32);
  const slateTrim = mixColor(0x2d3640, palette.water, 0.28);
  const awningColor = mixColor(isRestored ? 0xe6dac0 : 0x9c927d, palette.bankRim, 0.22);

  const slipDist = Math.hypot(boatX - pier.slipX, boatZ - pier.slipZ);
  const mooredHere = mooredPierActive && slipDist <= pier.slipRadius + 40;
  const haloBoost = mooredHere ? 1.45 : isRestored ? 1.18 : 1.0;

  pier.glow.color = lanHex;
  pier.glow.outerStrength =
    (pier.kind === 'boathouse' ? 1.85 : 1.55) * breath * lanternGlowMul * haloBoost;
  pier.lightPool.position.set(iso.x + 12, iso.y - 6);
  pier.lightPool.tint = lanHex;
  pier.lightPool.alpha =
    (pier.kind === 'boathouse' ? 0.34 : 0.26) * breath * lanternGlowMul * haloBoost;

  // Docking slip indicator stays flat on surfaceLayer underneath the boat hull
  const sg = pier.slipGfx;
  sg.clear();
  if (slipDist < 260) {
    const pulse = 1 + Math.sin(nowSec * 2.2) * 0.06;
    const slipAlpha = mooredHere ? 0.68 : clamp(1 - slipDist / 260, 0.18, 0.56);
    sg.ellipse(slipIso.x, slipIso.y, 24 * pulse, 13.5 * pulse).stroke({
      width: mooredHere ? 1.6 : 1.15,
      color: slipDist <= pier.slipRadius || mooredHere ? lanHex : rippleHex,
      alpha: slipAlpha,
    });
    if (mooredHere) {
      const outerP = 1 + Math.sin(nowSec * 1.4) * 0.09;
      sg.ellipse(slipIso.x, slipIso.y, 34 * outerP, 19 * outerP).stroke({
        width: 1.0,
        color: lanHex,
        alpha: 0.36,
      });
    }
  }

  const g = pier.gfx;
  const bg = pier.bulbGfx;
  g.clear();
  bg.clear();

  if (pier.kind === 'boathouse') {
    // 1. Organic crescent islet matching pond island language (zIndex behind cabin & boat)
    if (pier.isletContainer && pier.isletGfx && pier.isletPts) {
      const iIso = worldToIso(BOATHOUSE_LAYOUT.isletX, BOATHOUSE_LAYOUT.isletZ);
      pier.isletContainer.position.set(iIso.x, iIso.y);
      pier.isletContainer.zIndex = Math.round(BOATHOUSE_LAYOUT.isletZ - 24);
      const ig = pier.isletGfx;
      ig.clear();
      const rimPulse = 1.07 + Math.sin(nowSec * 1.3 + BOATHOUSE_LAYOUT.isletX * 0.02) * 0.016;
      traceSmoothClosedLoop(
        ig,
        pier.isletPts.map((p) => ({ x: p.x * rimPulse, y: p.y * rimPulse + 2 })),
      );
      ig.stroke({ width: 1.15, color: rippleHex, alpha: 0.34 });
      traceSmoothClosedLoop(ig, pier.isletPts);
      ig.fill(bankHex).stroke({ width: 1.65, color: rimHex, alpha: 0.82 });
      traceSmoothClosedLoop(
        ig,
        pier.isletPts.map((p) => ({ x: p.x * 0.76, y: p.y * 0.74 - 2.2 })),
      );
      ig.fill(mossHex).stroke({ width: 1.1, color: INK, alpha: 0.55 });
      for (const rk of pier.isletRocks ?? []) {
        ig.ellipse(rk.dx, rk.dy - 2, rk.rx, rk.ry)
          .fill(mixColor(0x4c5860, palette.bank, 0.25))
          .stroke({ width: 1.05, color: INK });
      }
      const wind = Math.sin(nowSec * 1.5) * 2.1;
      for (const tf of pier.isletTufts ?? []) {
        const tipX = tf.dx + wind + Math.sin(nowSec * 1.9 + tf.phase) * 1.1;
        ig.moveTo(tf.dx, tf.dy)
          .quadraticCurveTo(tf.dx + wind * 0.4, tf.dy - tf.h * 0.55, tipX, tf.dy - tf.h)
          .stroke({ width: 1.25, color: reedHiHex, cap: 'round' });
      }
    }

    // 2. Proportioned timber Boathouse Cabin (68px wide, pitched roof -54px)
    if (pier.cabinContainer && pier.cabinGfx) {
      const cIso = worldToIso(BOATHOUSE_LAYOUT.cabinX, BOATHOUSE_LAYOUT.cabinZ);
      pier.cabinContainer.position.set(cIso.x, cIso.y);
      pier.cabinContainer.zIndex = Math.round(BOATHOUSE_LAYOUT.cabinZ + 6);
      const cg = pier.cabinGfx;
      cg.clear();

      // Foundation shadow & timber sills
      cg.ellipse(0, 3, 38, 12).fill({ color: 0x060b10, alpha: 0.26 });
      cg.roundRect(-34, -34, 68, 34, 2.5)
        .fill(cedarMain)
        .stroke({ width: 1.5, color: INK, join: 'round' });
      for (const sy of [-25, -16, -7]) {
        cg.moveTo(-33, sy).lineTo(33, sy).stroke({ width: 0.9, color: cedarDark, alpha: 0.65 });
      }
      // Open boat-slip doorway & warm lantern-lit window
      cg.roundRect(-6, -26, 20, 25, 2).fill(0x1f1916).stroke({ width: 1.25, color: INK });
      cg.roundRect(-26, -24, 12, 10, 1.5).fill(slateTrim).stroke({ width: 1.15, color: INK });
      cg.roundRect(-24, -22, 8, 6, 1).fill({ color: lanHex, alpha: 0.78 });

      // Sloped canvas porch awning
      cg.poly([-38, -33, 38, -33, 44, -23, -32, -23], true)
        .fill(awningColor)
        .stroke({ width: 1.3, color: INK, join: 'round' });

      // Pitched shingle roof with ridge beam
      cg.poly([-40, -34, 0, -56, 40, -34], true)
        .fill(shingleRoof)
        .stroke({ width: 1.55, color: INK, join: 'round' });
      cg.moveTo(-18, -44)
        .lineTo(18, -44)
        .stroke({ width: 1.0, color: rimHex, alpha: 0.35, cap: 'round' });

      if (isRestored) {
        // Brass roof pennant, second warm glowing window & porch eave lantern celebrating the restored Boathouse
        const wave = Math.sin(nowSec * 3.1) * 1.4;
        cg.roundRect(-24, -22, 8, 6, 1).fill({ color: 0xffe49e, alpha: 0.94 });
        cg.roundRect(14, -24, 10, 8, 1.5).fill(slateTrim).stroke({ width: 1.1, color: INK });
        cg.roundRect(16, -22, 6, 4.5, 1).fill({ color: 0xffe49e, alpha: 0.88 });
        cg.moveTo(0, -56).lineTo(0, -70).stroke({ width: 1.35, color: 0xd8a852, cap: 'round' });
        cg.poly([0, -70, 12, -67 + wave, 0, -64], true)
          .fill(0xe4b862)
          .stroke({ width: 1.0, color: INK, join: 'round' });
        cg.circle(26, -21, 3.1).fill(lanHex).stroke({ width: 1.0, color: INK });
        cg.circle(26, -21, 1.5).fill({ color: 0xfff8df, alpha: 0.92 });
      }
    }

    // 3. Sturdy L-shaped Cedar Pier Decking (~24px wide, 4 pilings, 3 bollards, 2 lanterns)
    const relX = (wx: number): number => wx - BOATHOUSE_LAYOUT.pierX;
    const relY = (wz: number): number => (wz - BOATHOUSE_LAYOUT.pierZ) * ISO_SQUASH;
    const neckX = relX(-146);
    const neckY = relY(-144);
    const elbowX = relX(-124);
    const elbowY = relY(-122);
    const headX = relX(-106);
    const headY = relY(-112);

    // Submerged pilings & lapping water rings
    for (const [px, py] of [
      [neckX - 6, neckY + 9],
      [elbowX - 8, elbowY + 11],
      [headX - 6, headY + 11],
      [headX + 12, headY + 6],
    ]) {
      g.ellipse(px, py + 4, 7.5, 3.4).stroke({ width: 0.9, color: rippleHex, alpha: 0.38 });
      g.roundRect(px - 2.4, py - 6, 4.8, 10, 1.2)
        .fill(cedarDark)
        .stroke({ width: 1.1, color: INK });
    }

    // Pier deck polygons
    g.poly(
      [
        neckX - 10,
        neckY - 8,
        elbowX + 8,
        elbowY - 12,
        elbowX + 12,
        elbowY + 8,
        neckX - 6,
        neckY + 10,
      ],
      true,
    )
      .fill(cedarMain)
      .stroke({ width: 1.45, color: INK, join: 'round' });
    g.poly(
      [
        elbowX - 6,
        elbowY - 8,
        headX + 14,
        headY - 8,
        headX + 16,
        headY + 10,
        elbowX - 4,
        elbowY + 10,
      ],
      true,
    )
      .fill(cedarLight)
      .stroke({ width: 1.45, color: INK, join: 'round' });

    // Individual deck plank lines
    for (let t = 0.2; t <= 0.85; t += 0.22) {
      const px = lerp(elbowX - 2, headX + 12, t);
      const py = lerp(elbowY - 8, headY - 8, t);
      g.moveTo(px, py)
        .lineTo(px + 2, py + 17)
        .stroke({ width: 0.9, color: cedarDark, alpha: 0.65 });
    }

    // 3 Cedar mooring bollards
    for (const [bx, by] of [
      [elbowX - 2, elbowY - 5],
      [headX + 2, headY - 4],
      [headX + 12, headY + 4],
    ]) {
      g.roundRect(bx - 2.4, by - 7, 4.8, 7.5, 1.4)
        .fill(cedarDark)
        .stroke({ width: 1.05, color: INK });
      if (mooredHere) {
        const ringP = 6.5 + Math.sin(nowSec * 2.1) * 1.1;
        g.ellipse(bx, by + 1, ringP, ringP * 0.5).stroke({
          width: 0.95,
          color: lanHex,
          alpha: 0.48,
        });
      }
    }

    // Moored Quiet Launch silhouette in the side slip when boathouse is restored & player is in skiff
    if (isRestored && playerHull === 'skiff') {
      const lBob = Math.sin(nowSec * 1.7 + 0.8) * 1.1;
      const lx = headX + 34;
      const ly = headY - 10 + lBob;
      g.ellipse(lx, ly + 4, 24, 9).fill({ color: 0x060b10, alpha: 0.22 });
      g.poly(
        [lx - 22, ly, lx + 16, ly - 2, lx + 25, ly + 2, lx + 14, ly + 7, lx - 20, ly + 6],
        true,
      )
        .fill(mixColor(0x6b7c88, palette.bank, 0.22))
        .stroke({ width: 1.25, color: INK, join: 'round' });
      g.roundRect(lx - 12, ly - 7, 16, 7.5, 2)
        .fill(mixColor(0xdccbb0, palette.bankRim, 0.22))
        .stroke({ width: 1.05, color: INK });
      // Mooring line to pier bollard
      g.moveTo(headX + 12, headY + 2)
        .quadraticCurveTo(lx - 16, ly + 2, lx - 20, ly + 1)
        .stroke({ width: 0.9, color: 0xc5b293, alpha: 0.72 });
    }

    // 2 Iron lantern posts (GlowFilter strictly on bulbGfx!)
    for (const [lx, ly] of [
      [neckX + 4, neckY - 4],
      [headX + 11, headY - 5],
    ]) {
      g.moveTo(lx, ly + 4)
        .lineTo(lx, ly - 18)
        .stroke({ width: 1.5, color: INK, cap: 'round' });
      g.rect(lx - 3.2, ly - 22, 6.4, 5.2)
        .fill(slateTrim)
        .stroke({ width: 1.05, color: INK });
      bg.roundRect(lx - 2.1, ly - 21, 4.2, 3.6, 1).fill({ color: lanHex, alpha: 0.95 });
    }
  } else {
    // Outpost Mooring Pier: proportional 60px wide x 22px deep deck on 4 pilings
    g.ellipse(0, 7, 36, 15).stroke({ width: 0.95, color: rippleHex, alpha: 0.34 });
    for (const [px, py] of [
      [-22, 8],
      [-6, 12],
      [10, 10],
      [24, 6],
    ]) {
      g.ellipse(px, py + 4, 6.5, 3).stroke({ width: 0.85, color: rippleHex, alpha: 0.34 });
      g.roundRect(px - 2.4, py - 5, 4.8, 10, 1.2)
        .fill(cedarDark)
        .stroke({ width: 1.05, color: INK });
    }
    g.poly([-30, -5, 26, -10, 32, 7, -24, 12], true)
      .fill(cedarMain)
      .stroke({ width: 1.45, color: INK, join: 'round' });
    g.poly([-28, -5, 26, -10, 27, -6, -27, -1], true)
      .fill(cedarLight)
      .stroke({ width: 1.0, color: INK, alpha: 0.65 });
    for (const ox of [-18, -8, 2, 12, 21]) {
      g.moveTo(ox, -7)
        .lineTo(ox + 4, 9)
        .stroke({ width: 0.9, color: cedarDark, alpha: 0.6 });
    }
    // 2 Bollards + overhanging iron lantern post (bulb-only glow!)
    for (const [bx, by] of [
      [-20, -4],
      [22, 2],
    ]) {
      g.roundRect(bx - 2.4, by - 7, 4.8, 7.5, 1.4)
        .fill(cedarDark)
        .stroke({ width: 1.05, color: INK });
      if (mooredHere) {
        const ringP = 6.2 + Math.sin(nowSec * 2.1) * 1.1;
        g.ellipse(bx, by + 1, ringP, ringP * 0.5).stroke({
          width: 0.95,
          color: lanHex,
          alpha: 0.48,
        });
      }
    }
    // Fixed World Instrument: mossy carved Stone Sundial (only on curated hasPierSundial piers)
    if (pier.sundialGfx) {
      pier.sundialGfx.visible = Boolean(pier.hasSundial);
      if (pier.hasSundial) {
        drawProceduralSundial(pier.sundialGfx, nowSec, timeOfDay, palette);
      }
    }
    g.moveTo(18, -6)
      .lineTo(18, -26)
      .lineTo(25, -26)
      .stroke({ width: 1.45, color: INK, join: 'round', cap: 'round' });
    g.rect(22, -25, 6, 5.2).fill(slateTrim).stroke({ width: 1.05, color: INK });
    bg.roundRect(23, -24, 4, 3.5, 1).fill({ color: lanHex, alpha: 0.94 });
  }
}
