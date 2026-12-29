import { type PondPalette, type TimeOfDay, rgbToHex } from '@/content/palettes';
import { isoToWorld, worldToIso } from '@/core/iso';
import { clamp } from '@/core/math';
import { BOATHOUSE_LAYOUT } from '@/sim/world/chunkTopology';
import { traceSmoothClosedLoop } from './geometryHelpers';
import type { PilingTarget } from './mooringRopeView';
import { drawProceduralSundial, mixColor } from './proceduralArt';
import { drawPierHangingLantern } from './propArt';
import type { MooringPier } from './worldTypes';

const INK = 0x10161b;

export const BOATHOUSE_BOLLARDS: readonly [number, number][] = [
  [-14, 5],
  [14, 6],
  [41, 6],
];

export const OUTPOST_BOLLARDS: readonly [number, number][] = [
  [-39, 5],
  [39, 5],
];

export function getPierPilingTargets(pier: Pick<MooringPier, 'id' | 'kind'>): PilingTarget[] {
  const coords = pier.kind === 'boathouse' ? BOATHOUSE_BOLLARDS : OUTPOST_BOLLARDS;
  const waterY = 19.5;
  return coords.map(([bx, by], idx) => ({
    id: `${pier.id}:piling:${idx}`,
    x: bx,
    y: by,
    radius: 3.1,
    waterY,
  }));
}

export interface MooringPierRopeInput {
  dt: number;
  bowIsoX: number;
  bowIsoY: number;
  onMooringRipple?: (wx: number, wz: number) => void;
}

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
  ropeInput?: MooringPierRopeInput,
): void {
  pier.container.visible = vis;
  pier.lightPool.visible = vis;
  pier.slipGfx.visible = vis;
  pier.mooringRope.setVisible(vis);
  if (pier.isletContainer) pier.isletContainer.visible = vis;
  if (pier.cabinContainer) pier.cabinContainer.visible = vis;
  if (!vis) return;

  const iso = worldToIso(pier.x, pier.z);
  const slipIso = worldToIso(pier.slipX, pier.slipZ);
  const boathouseOx = pier.kind === 'boathouse' ? pier.x - BOATHOUSE_LAYOUT.pierX : 0;
  const boathouseOz = pier.kind === 'boathouse' ? pier.z - BOATHOUSE_LAYOUT.pierZ : 0;
  pier.container.position.set(iso.x, iso.y);
  pier.container.zIndex = Math.round(pier.kind === 'boathouse' ? pier.z + 12 : pier.z + 4);

  const lanHex = rgbToHex(palette.lanternGlow);
  const lanRefHex = rgbToHex(palette.lanternReflect);
  const bankHex = rgbToHex(palette.bank);
  const mossHex = rgbToHex(palette.bankMoss);
  const mossHiHex = mixColor(0x6e8c64, palette.lilyHi, 0.36);
  const rimHex = rgbToHex(palette.bankRim);
  const reedHiHex = rgbToHex(palette.reedHi);
  const rippleHex = rgbToHex(palette.ripple);
  const breath = 0.94 + Math.sin(nowSec * 2.0 + pier.x * 0.02) * 0.06;

  // Theme-harmonized architectural tones (warmer repaired cedar when boathouse is restored)
  const isRestored = pier.restored || (pier.kind === 'boathouse' && boathouseRestored);
  const cedarMain = mixColor(isRestored ? 0x906443 : 0x7a573d, palette.bank, 0.24);
  const cedarLight = mixColor(isRestored ? 0xaa7b56 : 0x946c4e, palette.bankRim, 0.16);
  const cedarDark = mixColor(0x4c3525, palette.bank, 0.34);
  const wetWood = mixColor(0x2b2018, palette.water, 0.35);
  const shingleRoof = mixColor(isRestored ? 0x6c4835 : 0x3d4854, palette.bank, 0.3);
  const shingleHi = mixColor(isRestored ? 0x845b44 : 0x52606e, palette.bankRim, 0.18);
  const slateTrim = mixColor(0x2b343d, palette.water, 0.26);
  const ropeColor = mixColor(0xcab68c, palette.bankRim, 0.22);

  const slipDist = Math.hypot(boatX - pier.slipX, boatZ - pier.slipZ);
  const mooredHere = mooredPierActive && slipDist <= pier.slipRadius + 40;
  const haloBoost = mooredHere ? 1.45 : isRestored ? 1.18 : 1.0;

  pier.glow.color = lanHex;
  pier.glow.outerStrength =
    (pier.kind === 'boathouse' ? 1.85 : 1.55) * breath * lanternGlowMul * haloBoost;
  pier.lightPool.position.set(iso.x + 14, iso.y - 8);
  pier.lightPool.tint = lanHex;
  pier.lightPool.alpha =
    (pier.kind === 'boathouse' ? 0.34 : 0.28) * breath * lanternGlowMul * haloBoost;

  // Docking slip indicator stays flat on surfaceLayer underneath the boat hull;
  // hide it completely once moored so the water stays calm around the tied boat.
  const sg = pier.slipGfx;
  sg.clear();
  if (!mooredHere && slipDist < 260) {
    const pulse = 1 + Math.sin(nowSec * 2.2) * 0.06;
    const slipAlpha = clamp(1 - slipDist / 260, 0.18, 0.56);
    sg.ellipse(slipIso.x, slipIso.y, 24 * pulse, 13.5 * pulse).stroke({
      width: 1.15,
      color: slipDist <= pier.slipRadius ? lanHex : rippleHex,
      alpha: slipAlpha,
    });
  }

  const g = pier.gfx;
  const bollardG = pier.bollardGfx;
  const bg = pier.bulbGfx;
  g.clear();
  bollardG.clear();
  bg.clear();

  if (pier.kind === 'boathouse') {
    // 1. Organic crescent islet matching pond island language (zIndex behind cabin & boat)
    if (pier.isletContainer && pier.isletGfx && pier.isletPts) {
      const isletX = BOATHOUSE_LAYOUT.isletX + boathouseOx;
      const isletZ = BOATHOUSE_LAYOUT.isletZ + boathouseOz;
      const iIso = worldToIso(isletX, isletZ);
      pier.isletContainer.position.set(iIso.x, iIso.y);
      pier.isletContainer.zIndex = Math.round(isletZ - 24);
      const ig = pier.isletGfx;
      ig.clear();
      const rimPulse = 1.07 + Math.sin(nowSec * 1.3 + isletX * 0.02) * 0.016;
      traceSmoothClosedLoop(
        ig,
        pier.isletPts.map((p) => ({ x: p.x * rimPulse, y: p.y * rimPulse + 2 })),
      );
      ig.stroke({ width: 1.15, color: rippleHex, alpha: 0.34 });
      traceSmoothClosedLoop(ig, pier.isletPts);
      ig.fill(bankHex).stroke({ width: 1.65, color: rimHex, alpha: 0.82 });
      traceSmoothClosedLoop(
        ig,
        pier.isletPts.map((p) => ({ x: p.x * 0.78, y: p.y * 0.76 - 2.2 })),
      );
      ig.fill(mossHex).stroke({ width: 1.1, color: INK, alpha: 0.55 });
      // Faceted shoreline rocks instead of plain ovals
      const rockMid = mixColor(0x4e5b64, palette.bank, 0.25);
      const rockHi = mixColor(0x697882, palette.waveStroke, 0.24);
      for (const rk of pier.isletRocks ?? []) {
        ig.poly(
          [
            rk.dx - rk.rx,
            rk.dy,
            rk.dx - rk.rx * 0.55,
            rk.dy - rk.ry,
            rk.dx + rk.rx * 0.65,
            rk.dy - rk.ry * 0.85,
            rk.dx + rk.rx,
            rk.dy + 0.5,
            rk.dx + rk.rx * 0.4,
            rk.dy + rk.ry * 0.7,
            rk.dx - rk.rx * 0.6,
            rk.dy + rk.ry * 0.65,
          ],
          true,
        )
          .fill(rockMid)
          .stroke({ width: 1.05, color: INK, join: 'round' });
        ig.poly(
          [
            rk.dx - rk.rx * 0.9,
            rk.dy - 0.2,
            rk.dx - rk.rx * 0.5,
            rk.dy - rk.ry * 0.9,
            rk.dx + rk.rx * 0.1,
            rk.dy - rk.ry * 0.85,
            rk.dx - rk.rx * 0.1,
            rk.dy + rk.ry * 0.5,
          ],
          true,
        ).fill({ color: rockHi, alpha: 0.52 });
      }
      const wind = Math.sin(nowSec * 1.5) * 2.1;
      for (const tf of pier.isletTufts ?? []) {
        const tipX = tf.dx + wind + Math.sin(nowSec * 1.9 + tf.phase) * 1.1;
        ig.moveTo(tf.dx, tf.dy)
          .quadraticCurveTo(tf.dx + wind * 0.4, tf.dy - tf.h * 0.55, tipX, tf.dy - tf.h)
          .stroke({ width: 1.25, color: reedHiHex, cap: 'round' });
      }
    }

    // 2. Architectural 2.5D Timber Boathouse Cabin (swept curved roof, proper porch eave, zero skew)
    if (pier.cabinContainer && pier.cabinGfx) {
      const cabinX = BOATHOUSE_LAYOUT.cabinX + boathouseOx;
      const cabinZ = BOATHOUSE_LAYOUT.cabinZ + boathouseOz;
      const cIso = worldToIso(cabinX, cabinZ);
      pier.cabinContainer.position.set(cIso.x, cIso.y);
      pier.cabinContainer.zIndex = Math.round(cabinZ + 6);
      const cg = pier.cabinGfx;
      cg.clear();

      // Grounding cast shadow & raised stone-and-timber foundation deck
      cg.ellipse(2, 6, 48, 15).fill({ color: 0x060b10, alpha: 0.28 });
      // Foundation timber pilings stepping down onto the islet
      for (const fx of [-38, -14, 14, 38]) {
        cg.roundRect(fx - 2.4, -1, 4.8, 9.5, 1.0)
          .fill(cedarDark)
          .stroke({ width: 1.05, color: INK });
      }
      // Raised cedar veranda platform (clean horizontal 2.5D perspective)
      cg.roundRect(-43, -4, 86, 7.5, 1.5)
        .fill(cedarDark)
        .stroke({ width: 1.35, color: INK, join: 'round' });
      cg.roundRect(-42, -5.5, 84, 4.2, 1.0)
        .fill(cedarLight)
        .stroke({ width: 1.0, color: INK, alpha: 0.7 });

      // Main cabin front timber wall (left-center) + shaded right side flank for 3D depth
      cg.roundRect(-38, -39, 64, 35, 1.5)
        .fill(cedarMain)
        .stroke({ width: 1.45, color: INK, join: 'round' });
      // Sunlit left clapboard bevel
      cg.rect(-37, -38, 22, 33).fill({ color: cedarLight, alpha: 0.34 });
      // Shaded right gable flank wall
      cg.poly([26, -39, 39, -35, 39, -4, 26, -4], true)
        .fill(cedarDark)
        .stroke({ width: 1.4, color: INK, join: 'round' });
      // Horizontal clapboard siding lines
      for (const sy of [-31, -24, -17, -10]) {
        cg.moveTo(-37, sy).lineTo(25, sy).stroke({ width: 0.8, color: cedarDark, alpha: 0.6 });
        cg.moveTo(27, sy + 1.5)
          .lineTo(38, sy + 3.0)
          .stroke({ width: 0.75, color: INK, alpha: 0.35 });
      }
      // Corner timber posts
      cg.rect(-38, -39, 3.6, 35).fill(cedarDark).stroke({ width: 0.9, color: INK });
      cg.rect(23, -39, 3.6, 35).fill(cedarDark).stroke({ width: 0.9, color: INK });

      // Timber-framed boat-slip doorway with recessed warm-dark interior
      cg.roundRect(-4, -30, 21, 26, 1.8).fill(0x1b1613).stroke({ width: 1.25, color: INK });
      cg.roundRect(-2.2, -28.2, 17.4, 23.6, 1.2).stroke({
        width: 0.9,
        color: cedarDark,
        alpha: 0.7,
      });

      // Shoji lattice window (left of doorway) glowing warmly from within
      const drawShojiWindow = (wx: number, wy: number, ww: number, wh: number, bright: boolean) => {
        cg.roundRect(wx, wy, ww, wh, 1.4).fill(slateTrim).stroke({ width: 1.15, color: INK });
        cg.roundRect(wx + 1.5, wy + 1.5, ww - 3, wh - 3, 0.8).fill({
          color: bright ? 0xffe49e : lanHex,
          alpha: bright ? 0.92 : 0.76,
        });
        // Delicate shoji lattice muntins
        cg.moveTo(wx + ww * 0.5, wy + 1.5)
          .lineTo(wx + ww * 0.5, wy + wh - 1.5)
          .moveTo(wx + 1.5, wy + wh * 0.5)
          .lineTo(wx + ww - 1.5, wy + wh * 0.5)
          .stroke({ width: 0.85, color: INK, alpha: 0.72 });
      };
      drawShojiWindow(-30, -28, 17, 13, isRestored);

      // Straight-aligned porch eave overhang + slender veranda support posts (zero skew!)
      for (const px of [-36, 22]) {
        cg.moveTo(px, -31).lineTo(px, -4).stroke({ width: 2.2, color: INK, cap: 'round' });
        cg.moveTo(px, -31).lineTo(px, -4).stroke({ width: 1.15, color: cedarLight, cap: 'round' });
      }
      cg.poly([-42, -32, 30, -32, 33, -27, -39, -27], true)
        .fill(slateTrim)
        .stroke({ width: 1.2, color: INK, join: 'round' });

      // Swept upturned curved hip-and-gable shingle roof (echoing drawProceduralStoneShrine!)
      // Shaded underside eave shadow
      cg.poly([-49, -37, -43, -34, 43, -34, 49, -37], true)
        .fill(0x212930)
        .stroke({ width: 1.0, color: INK, join: 'round' });

      // Main curved roof silhouette
      cg.moveTo(-49, -37)
        .quadraticCurveTo(-24, -46, -12, -62)
        .lineTo(14, -62)
        .quadraticCurveTo(26, -46, 49, -37)
        .quadraticCurveTo(0, -39.5, -49, -37)
        .closePath()
        .fill(shingleRoof)
        .stroke({ width: 1.55, color: INK, join: 'round' });

      // Sunlit left roof slope highlight
      cg.moveTo(-46, -37.5)
        .quadraticCurveTo(-22, -46, -11, -61.2)
        .lineTo(-1, -61.2)
        .lineTo(-4, -38.5)
        .closePath()
        .fill({ color: shingleHi, alpha: 0.56 });

      // Crisp roof shingle rib lines & carved ridge beam with upturned finials
      for (const [rx0, rx1] of [
        [-11, -33],
        [-4, -14],
        [5, 16],
        [12, 35],
      ] as const) {
        cg.moveTo(rx0, -61)
          .quadraticCurveTo((rx0 + rx1) * 0.5, -47, rx1, -38)
          .stroke({ width: 0.9, color: INK, alpha: 0.52, cap: 'round' });
      }
      cg.moveTo(-16, -63.5)
        .quadraticCurveTo(1, -61.2, 18, -63.5)
        .stroke({ width: 3.0, color: INK, cap: 'round' });
      cg.moveTo(-16, -63.5)
        .quadraticCurveTo(1, -61.2, 18, -63.5)
        .stroke({ width: 1.5, color: shingleHi, cap: 'round' });

      // Moss cushion nestled on the cool upper-left roof slope
      cg.ellipse(-22, -45.5, 5.2, 2.0)
        .fill(mossHex)
        .stroke({ width: 0.75, color: INK, alpha: 0.65 });
      cg.ellipse(-22.8, -46.1, 3.0, 1.1).fill(mossHiHex);

      // Warm hanging porch lantern under the eave
      cg.moveTo(19, -27).lineTo(19, -23.5).stroke({ width: 0.9, color: INK });
      cg.circle(19, -21.5, isRestored ? 3.2 : 2.5)
        .fill(isRestored ? 0xffe49e : lanHex)
        .stroke({ width: 0.95, color: INK });
      cg.circle(19, -21.5, 1.3).fill({ color: 0xfff8df, alpha: 0.92 });

      if (isRestored) {
        // Side gable glowing window + brass roof finial mast with fluttering golden silk pennant
        const wave = Math.sin(nowSec * 3.1) * 1.6;
        drawShojiWindow(28, -25, 9, 10, true);
        cg.moveTo(1, -62).lineTo(1, -78).stroke({ width: 1.45, color: 0xd8a852, cap: 'round' });
        cg.circle(1, -78.5, 1.8).fill(0xf0cb76).stroke({ width: 0.85, color: INK });
        cg.moveTo(1, -77)
          .quadraticCurveTo(8, -75.5 + wave * 0.5, 15, -74 + wave)
          .lineTo(1, -70.5)
          .closePath()
          .fill(0xe4b862)
          .stroke({ width: 1.0, color: INK, join: 'round' });
      }
    }

    // 3. Unified, Straight-Aligned Cedar Timber L-Pier (NO crooked overlapping slabs!)
    // Anchored at BOATHOUSE_LAYOUT.pierX (-129), pierZ (-127)
    // Back gangway arm connects from cabin shore (-38, -22) straight down-right into the main horizontal mooring deck (-16..+44, -8..+14)
    const deckLeft = -18;
    const deckRight = 46;
    const deckTop = -10;
    const deckBot = 10;
    const gangLeft = -46;
    const gangRight = -14;
    const gangTop = -24;
    const gangBot = -6;

    // Soft water cast shadow beneath both arms
    g.ellipse(14, 15, 38, 12).fill({ color: 0x071015, alpha: 0.26 });
    g.ellipse(-30, -2, 22, 9).fill({ color: 0x071015, alpha: 0.24 });

    // Heavy submerged pilings with dark wet-wood waterline bands & lapping water rings
    const boathousePilings: readonly [number, number][] = [
      [-40, -1],
      [-22, 0],
      [-14, 13],
      [4, 14],
      [24, 14],
      [42, 13],
    ];
    for (const [px, py] of boathousePilings) {
      g.ellipse(px, py + 5.5, 7.2, 3.2).stroke({ width: 0.9, color: rippleHex, alpha: 0.36 });
      g.roundRect(px - 2.8, py - 8, 5.6, 13.5, 1.2)
        .fill(cedarDark)
        .stroke({ width: 1.15, color: INK });
      g.rect(px - 2.2, py + 2.0, 4.4, 3.2).fill({ color: wetWood, alpha: 0.72 });
    }

    // Gangway arm front timber fascia + flat deck surface
    g.roundRect(gangLeft, gangBot, gangRight - gangLeft + 4, 4.8, 1.0)
      .fill(cedarDark)
      .stroke({ width: 1.25, color: INK, join: 'round' });
    g.roundRect(gangLeft, gangTop, gangRight - gangLeft + 4, gangBot - gangTop, 1.4)
      .fill(cedarMain)
      .stroke({ width: 1.35, color: INK, join: 'round' });
    for (let gx = gangLeft + 6; gx < gangRight; gx += 7.5) {
      g.moveTo(gx, gangTop + 0.8)
        .lineTo(gx, gangBot - 0.8)
        .stroke({ width: 0.85, color: cedarDark, alpha: 0.65 });
    }

    // Main horizontal mooring head: visible front timber fascia board + beveled planks
    g.roundRect(deckLeft, deckBot, deckRight - deckLeft, 5.4, 1.2)
      .fill(cedarDark)
      .stroke({ width: 1.3, color: INK, join: 'round' });
    g.roundRect(deckLeft, deckTop, deckRight - deckLeft, deckBot - deckTop, 1.6)
      .fill(cedarMain)
      .stroke({ width: 1.4, color: INK, join: 'round' });
    // Individual alternating-tone cedar planks along the main mooring deck
    const bhPlankCount = 8;
    const bhPlankW = (deckRight - deckLeft - 2) / bhPlankCount;
    for (let i = 0; i < bhPlankCount; i++) {
      const px = deckLeft + 1 + i * bhPlankW;
      if (i % 2 === 0) {
        g.rect(px + 0.4, deckTop + 0.8, bhPlankW - 0.8, deckBot - deckTop - 1.6).fill({
          color: cedarLight,
          alpha: 0.42,
        });
      }
      if (i > 0) {
        g.moveTo(px, deckTop + 0.8)
          .lineTo(px, deckBot - 0.8)
          .stroke({ width: 0.85, color: cedarDark, alpha: 0.65 });
      }
      // Subtle iron nail-head dots along front & rear stringers
      g.circle(px + bhPlankW * 0.5, deckTop + 2.6, 0.65).fill({ color: INK, alpha: 0.48 });
      g.circle(px + bhPlankW * 0.5, deckBot - 2.6, 0.65).fill({ color: INK, alpha: 0.48 });
    }
    // Sunlit top bevel lip along the rear edge of the deck
    g.moveTo(deckLeft + 2, deckTop + 1.2)
      .lineTo(deckRight - 2, deckTop + 1.2)
      .stroke({ width: 1.0, color: rimHex, alpha: 0.28, cap: 'round' });

    // Coiled braided hemp mooring rope resting neatly on the pier corner
    g.ellipse(-6, 2.2, 5.2, 2.7).fill({ color: 0x070d12, alpha: 0.22 });
    g.ellipse(-6, 1.5, 4.9, 2.55).fill(ropeColor).stroke({ width: 1.0, color: INK });
    g.ellipse(-6, 1.5, 3.2, 1.65).stroke({ width: 0.85, color: cedarDark, alpha: 0.68 });
    g.ellipse(-6, 1.5, 1.6, 0.82).stroke({ width: 0.75, color: cedarDark, alpha: 0.58 });

    // 3 Carved chamfered cedar bollards wrapped with hemp rope (rendered on bollardGfx for rope depth split)
    for (const [bx, by] of BOATHOUSE_BOLLARDS) {
      bollardG.ellipse(bx, by + 0.9, 4.1, 1.8).fill({ color: 0x070d12, alpha: 0.24 });
      bollardG
        .roundRect(bx - 3.0, by - 9.5, 6.0, 10.0, 1.5)
        .fill(cedarDark)
        .stroke({ width: 1.15, color: INK });
      bollardG
        .ellipse(bx, by - 9.2, 2.8, 1.3)
        .fill(cedarLight)
        .stroke({ width: 0.9, color: INK });
      // Subtle top grain notch + permanent hemp lashing bands
      bollardG
        .moveTo(bx - 2.9, by - 4.2)
        .lineTo(bx + 2.9, by - 3.6)
        .moveTo(bx - 2.9, by - 2.3)
        .lineTo(bx + 2.9, by - 1.7)
        .stroke({ width: 2.0, color: INK, cap: 'round' });
      bollardG
        .moveTo(bx - 2.8, by - 4.2)
        .lineTo(bx + 2.8, by - 3.6)
        .moveTo(bx - 2.8, by - 2.3)
        .lineTo(bx + 2.8, by - 1.7)
        .stroke({ width: 1.15, color: ropeColor, cap: 'round' });
    }

    // Moored Quiet Launch silhouette in the side slip when boathouse is restored & player is in skiff
    if (isRestored && playerHull === 'skiff') {
      const lBob = Math.sin(nowSec * 1.7 + 0.8) * 1.1;
      const lx = deckRight + 24;
      const ly = -4 + lBob;
      g.ellipse(lx, ly + 4.5, 25, 9.5).fill({ color: 0x060b10, alpha: 0.24 });
      g.poly(
        [lx - 23, ly, lx + 17, ly - 2, lx + 26, ly + 2, lx + 15, ly + 7.5, lx - 21, ly + 6.5],
        true,
      )
        .fill(mixColor(0x6b7c88, palette.bank, 0.22))
        .stroke({ width: 1.25, color: INK, join: 'round' });
      g.roundRect(lx - 13, ly - 7.5, 17, 8.0, 2)
        .fill(mixColor(0xe0cfb4, palette.bankRim, 0.2))
        .stroke({ width: 1.05, color: INK });
      // Mooring line to pier bollard
      g.moveTo(41, 2)
        .quadraticCurveTo(lx - 18, ly + 3, lx - 21, ly + 1.5)
        .stroke({ width: 0.95, color: ropeColor, alpha: 0.78 });
    }

    // 2 Crafted timber-bracketed hanging washi lantern posts (GlowFilter strictly on bulbGfx!)
    drawPierHangingLantern(
      g,
      bg,
      -42,
      gangTop + 5,
      nowSec,
      0.4,
      lanHex,
      lanRefHex,
      cedarMain,
      cedarDark,
      slateTrim,
      -1,
    );
    drawPierHangingLantern(
      g,
      bg,
      36,
      deckTop + 3,
      nowSec,
      2.1,
      lanHex,
      lanRefHex,
      cedarMain,
      cedarDark,
      slateTrim,
      1,
    );
  } else {
    // Outpost Mooring Pier: generous, straight-aligned 92px x 26px 2.5D timber landing (ZERO skew!)
    const left = -46;
    const right = 46;
    const top = -13;
    const bot = 9;

    // Animated expanding water ring + soft cast shadow beneath the landing
    const rp = (nowSec * 0.35 + pier.x * 0.01) % 1;
    const rxRing = 48 + rp * 14;
    g.ellipse(0, 10, rxRing, rxRing * 0.36).stroke({
      width: 0.9,
      color: rippleHex,
      alpha: (1 - rp) * 0.28,
    });
    g.ellipse(0, 13, 49, 15.5).fill({ color: 0x071015, alpha: 0.26 });

    // Rear corner pilings rising slightly behind the deck
    for (const rpx of [-41, 41]) {
      g.roundRect(rpx - 2.6, top - 6, 5.2, 10, 1.1)
        .fill(cedarDark)
        .stroke({ width: 1.05, color: INK });
    }

    // 4 Heavy front submerged pilings with wet waterline staining & individual ripples
    for (const px of [-38, -13, 13, 38]) {
      g.ellipse(px, bot + 10.5, 7.6, 3.3).stroke({ width: 0.9, color: rippleHex, alpha: 0.36 });
      g.roundRect(px - 2.9, bot - 3, 5.8, 13.5, 1.2)
        .fill(cedarDark)
        .stroke({ width: 1.15, color: INK });
      g.rect(px - 2.3, bot + 7.0, 4.6, 3.2).fill({ color: wetWood, alpha: 0.72 });
    }

    // Front timber fascia board / deck thickness (gives crisp 2.5D architectural weight)
    g.roundRect(left, bot, right - left, 5.6, 1.2)
      .fill(cedarDark)
      .stroke({ width: 1.35, color: INK, join: 'round' });

    // Main straight-aligned cedar deck surface
    g.roundRect(left, top, right - left, bot - top, 1.8)
      .fill(cedarMain)
      .stroke({ width: 1.45, color: INK, join: 'round' });

    // 10 Individual hand-inked cedar planks with subtle alternating warmth & iron nail dots
    const plankCount = 10;
    const plankW = (right - left - 2) / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const px = left + 1 + i * plankW;
      if (i % 2 === 0) {
        g.rect(px + 0.4, top + 0.8, plankW - 0.8, bot - top - 1.6).fill({
          color: cedarLight,
          alpha: 0.44,
        });
      }
      if (i > 0) {
        g.moveTo(px, top + 0.8)
          .lineTo(px, bot - 0.8)
          .stroke({ width: 0.85, color: cedarDark, alpha: 0.65 });
      }
      g.circle(px + plankW * 0.5, top + 2.8, 0.65).fill({ color: INK, alpha: 0.48 });
      g.circle(px + plankW * 0.5, bot - 2.8, 0.65).fill({ color: INK, alpha: 0.48 });
    }

    // Sunlit top bevel highlight & weathered moss cushions tucked at the rear-left corner
    g.moveTo(left + 2, top + 1.2)
      .lineTo(right - 2, top + 1.2)
      .stroke({ width: 1.0, color: rimHex, alpha: 0.3, cap: 'round' });
    g.ellipse(-36, top + 2.0, 5.2, 2.0)
      .fill(mossHex)
      .stroke({ width: 0.8, color: INK, alpha: 0.65 });
    g.ellipse(-37, top + 1.4, 3.0, 1.1).fill(mossHiHex);

    // Coiled braided hemp mooring rope resting neatly on the sunlit deck
    g.ellipse(-28, 2.5, 5.2, 2.7).fill({ color: 0x070d12, alpha: 0.22 });
    g.ellipse(-28, 1.8, 4.9, 2.55).fill(ropeColor).stroke({ width: 1.0, color: INK });
    g.ellipse(-28, 1.8, 3.2, 1.65).stroke({ width: 0.85, color: cedarDark, alpha: 0.68 });
    g.ellipse(-28, 1.8, 1.6, 0.82).stroke({ width: 0.75, color: cedarDark, alpha: 0.58 });

    // 2 Chunky chamfered cedar bollards wrapped with hemp rope (rendered on bollardGfx for rope depth split)
    for (const [bx, by] of OUTPOST_BOLLARDS) {
      bollardG.ellipse(bx, by + 1.0, 4.1, 1.8).fill({ color: 0x070d12, alpha: 0.24 });
      bollardG
        .roundRect(bx - 3.0, by - 9.8, 6.0, 10.2, 1.5)
        .fill(cedarDark)
        .stroke({ width: 1.15, color: INK });
      bollardG
        .ellipse(bx, by - 9.4, 2.8, 1.3)
        .fill(cedarLight)
        .stroke({ width: 0.9, color: INK });
      bollardG
        .moveTo(bx - 2.9, by - 4.4)
        .lineTo(bx + 2.9, by - 3.8)
        .moveTo(bx - 2.9, by - 2.5)
        .lineTo(bx + 2.9, by - 1.9)
        .stroke({ width: 2.0, color: INK, cap: 'round' });
      bollardG
        .moveTo(bx - 2.8, by - 4.4)
        .lineTo(bx + 2.8, by - 3.8)
        .moveTo(bx - 2.8, by - 2.5)
        .lineTo(bx + 2.8, by - 1.9)
        .stroke({ width: 1.15, color: ropeColor, cap: 'round' });
    }

    // Fixed World Instrument: mossy carved Stone Sundial anchored on a neat deck pad
    if (pier.sundialGfx) {
      pier.sundialGfx.visible = Boolean(pier.hasSundial);
      if (pier.hasSundial) {
        pier.sundialGfx.position.set(-10, -2);
        drawProceduralSundial(pier.sundialGfx, nowSec, timeOfDay, palette);
      }
    }

    // Artisan timber-bracketed overhanging washi lantern post (bulb-only glow!)
    drawPierHangingLantern(
      g,
      bg,
      26,
      top + 3,
      nowSec,
      pier.x * 0.03,
      lanHex,
      lanRefHex,
      cedarMain,
      cedarDark,
      slateTrim,
      1,
    );
  }

  pier.mooringRope.frontContainer.position.set(iso.x, iso.y);
  pier.mooringRope.frontContainer.zIndex = Math.max(
    pier.container.zIndex + 1,
    Math.round(boatZ) + 2,
  );
  if (ropeInput) {
    const pilings = getPierPilingTargets(pier);
    const ropePalette = {
      outline: INK,
      body: ropeColor,
      highlight: mixColor(ropeColor, [246, 235, 210], 0.45),
      binding: mixColor(0x523c28, palette.bank, 0.3),
      shadow: 0x070d12,
    };
    pier.mooringRope.update({
      dt: ropeInput.dt,
      nowSec,
      bowX: ropeInput.bowIsoX - iso.x,
      bowY: ropeInput.bowIsoY - iso.y,
      moored: mooredHere,
      pilings,
      palette: ropePalette,
      onWrapLand: (piling) => {
        const w = isoToWorld(iso.x + piling.x, iso.y + piling.waterY);
        ropeInput.onMooringRipple?.(w.x, w.z);
      },
    });
  }
}
