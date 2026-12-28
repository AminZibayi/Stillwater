import { type PondPalette, type TimeOfDay, type WeatherMode, rgbToHex } from '@/content/palettes';
import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import { wakeSampleStride } from '@/render/vfx/wake';
import { SIGNATURE_PROP_PHYSICS } from '@/sim/world/chunkTopology';
import type { SimEvent } from '@/sim/world/worldEvents';
import {
  drawFlyingHeron,
  drawPerchedHeron,
  drawProceduralPlinth,
  drawProceduralSubmergedSlate,
  mixColor,
} from './proceduralArt';
import type {
  BiomeSignatureProp,
  HeronPuzzlePhase,
  HeronPuzzleState,
  LilyPad,
  PondChunk,
  WakeSample,
  WorldCallbacks,
} from './worldTypes';

const INK = 0x10161b;

interface SignaturePropViewContext {
  chunks: Map<string, PondChunk>;
  lotusTriangleLit: readonly [boolean, boolean, boolean];
  finalePlinthsLit: readonly [boolean, boolean, boolean];
  setHeronPuzzleState: (state: HeronPuzzleState) => void;
  emit: (event: SimEvent) => void;
  triggerFrogLeap: (pad: LilyPad, dx: number, dz: number, cb?: WorldCallbacks) => void;
}

export function updateAndRenderSignaturePropView(
  ctx: SignaturePropViewContext,
  prop: BiomeSignatureProp,
  dt: number,
  nowSec: number,
  boatX: number,
  boatZ: number,
  boatVx: number,
  boatVz: number,
  wake: WakeSample[],
  vis: boolean,
  palette: PondPalette,
  lanternGlowMul: number,
  motorActive = false,
  cb?: WorldCallbacks,
  weather: WeatherMode = 'still',
  timeOfDay: TimeOfDay = 'dusk',
  jadeClarity = 0,
  isSlackTide = false,
  pulseBeatPhase = nowSec * 1.4,
): void {
  // Non-blocking floating / flexible spring physics
  if (prop.type === 'giant_lotus_altar' || prop.type === 'bell_buoy') {
    const px = prop.x + prop.ox;
    const pz = prop.z + prop.oz;
    const d = Math.hypot(boatX - px, boatZ - pz);
    const pushR = prop.type === 'bell_buoy' ? 54 : 46;
    if (d < pushR && d > 0.1) {
      const nx = (px - boatX) / d;
      const nz = (pz - boatZ) / d;
      const pen = pushR - d;
      const f = prop.type === 'bell_buoy' ? pen * 8.5 : pen * 3.5;
      prop.vx += nx * f * dt + (prop.type === 'bell_buoy' ? boatVx * 0.8 * dt : 0);
      prop.vz += nz * f * dt + (prop.type === 'bell_buoy' ? boatVz * 0.8 * dt : 0);
      if (prop.type === 'bell_buoy') {
        prop.bendVel += (nx >= 0 ? 1 : -1) * pen * 0.45 * dt;
      }
    }
    if (d < 230) {
      for (let i = 0; i < wake.length; i += wakeSampleStride) {
        const wk = wake[i];
        const spread = 10 + wk.age * (24 + wk.speed * 0.22);
        const wd = Math.hypot(px - wk.x, pz - wk.z);
        if (Math.abs(wd - spread) < 24 && wd > 1) {
          const push = (1 - wk.age / wk.maxAge) * clamp(wk.speed / 55, 0.2, 1.2) * 22;
          prop.vx += ((px - wk.x) / wd) * push * dt;
          prop.vz += ((pz - wk.z) / wd) * push * dt;
          prop.bendVel += (wk.x < px ? 1 : -1) * push * 0.12 * dt;
          break;
        }
      }
    }
    const k = prop.type === 'bell_buoy' ? 4.5 : 5.2;
    const damp = prop.type === 'bell_buoy' ? 2.8 : 3.4;
    prop.vx += (-prop.ox * k - prop.vx * damp) * dt;
    prop.vz += (-prop.oz * k - prop.vz * damp) * dt;
    prop.ox += prop.vx * dt;
    prop.oz += prop.vz * dt;
    prop.bendVel += (-prop.bend * 18 - prop.bendVel * 3.8) * dt;
    prop.bend += prop.bendVel * dt;
  } else if (prop.type === 'wind_chime_post' || prop.type === 'willow_canopy') {
    const d = Math.hypot(boatX - prop.x, boatZ - prop.z);
    let targetBend = 0;
    if (d < 92) {
      targetBend = (boatX < prop.x ? 1 : -1) * (92 - d) * 0.24;
    } else if (d < 240 && wake.length > 0) {
      for (let wi = 0; wi < wake.length; wi += wakeSampleStride) {
        const wk = wake[wi];
        const spread = 10 + wk.age * (26 + wk.speed * 0.25);
        if (Math.abs(Math.hypot(prop.x - wk.x, prop.z - wk.z) - spread) < 24) {
          targetBend = (wk.x < prop.x ? 1 : -1) * (1 - wk.age / wk.maxAge) * 6.5;
          break;
        }
      }
    }
    prop.bendVel += ((targetBend - prop.bend) * 24 - prop.bendVel * 4.2) * dt;
    prop.bend += prop.bendVel * dt;
  }

  const curX = prop.x + prop.ox;
  const curZ = prop.z + prop.oz;

  prop.container.visible = vis && prop.type !== 'giant_lotus_altar' && prop.type !== 'mirror_torii';
  if (prop.surfaceGfx) prop.surfaceGfx.visible = vis;
  if (prop.airContainer) prop.airContainer.visible = vis;
  if (prop.extraContainers) {
    for (const extra of prop.extraContainers) {
      extra.container.visible = vis;
    }
  }
  if (prop.lightPool) prop.lightPool.visible = vis;
  if (!vis) return;

  const iso = worldToIso(curX, curZ);
  prop.container.position.set(iso.x, iso.y);
  if (prop.type !== 'willow_canopy') {
    prop.container.zIndex = Math.round(curZ);
  }
  const g = prop.gfx;
  g.clear();

  const rippleHex = rgbToHex(palette.ripple);
  const reedHex = rgbToHex(palette.reedStem);
  const reedHiHex = rgbToHex(palette.reedHi);
  const mossHex = rgbToHex(palette.bankMoss);
  const rimHex = rgbToHex(palette.bankRim);
  const lilyHex = rgbToHex(palette.lily);
  const lilyHiHex = rgbToHex(palette.lilyHi);
  const lotusHex = rgbToHex(palette.lotus);
  const lotusInnerHex = rgbToHex(palette.lotusInner);
  const lanHex = rgbToHex(palette.lanternGlow);

  const woodTone = mixColor(0x6d4f39, palette.bank, 0.25);
  const woodDarkTone = mixColor(0x4a3526, palette.bank, 0.34);
  const stoneTone = mixColor(0x4a5660, palette.bank, 0.28);
  const stoneHiTone = mixColor(0x62707a, palette.waveStroke, 0.25);
  const slateDarkTone = mixColor(0x323b44, palette.bank, 0.32);
  const brassTone = mixColor(0xd8a852, palette.lanternGlow, 0.3);
  const bambooTone = mixColor(0xb8a678, palette.reedHi, 0.32);
  const sway = Math.sin(nowSec * 1.5 + prop.phase) * 2.6;

  if (prop.lightPool) {
    prop.lightPool.position.set(iso.x, iso.y - 8);
    prop.lightPool.tint = prop.type === 'mirror_torii' ? rgbToHex(palette.waveStroke) : lanHex;
    prop.lightPool.alpha = (0.2 + Math.sin(nowSec * 1.8 + prop.phase) * 0.04) * lanternGlowMul;
  }

  switch (prop.type) {
    case 'wind_chime_post': {
      // 3 leaning bamboo posts spaced ~115u apart along the stream; waking past each triggers onReedPostBrushed
      const postOffsets: readonly [number, number][] = [
        [-115, -18],
        [0, 0],
        [115, 18],
      ];
      if (!prop.reedPostCooldowns) prop.reedPostCooldowns = [0, 0, 0];
      for (let pi = 0; pi < 3; pi++) {
        prop.reedPostCooldowns[pi] = Math.max(0, prop.reedPostCooldowns[pi] - dt);
        const wx = prop.x + postOffsets[pi][0];
        const wz = prop.z + postOffsets[pi][1];
        const dBoat = Math.hypot(boatX - wx, boatZ - wz);
        const hit = dBoat < 64;
        if (hit && prop.reedPostCooldowns[pi] <= 0) {
          prop.reedPostCooldowns[pi] = 2.4;
          ctx.emit({ kind: 'reedPostBrushed', postIdx: pi as 0 | 1 | 2, x: wx, z: wz });
        }
        const rx = postOffsets[pi][0];
        const ry = postOffsets[pi][1] * ISO_SQUASH;
        const activeGlow = prop.reedPostCooldowns[pi] > 1.2 ? 0.65 : 0.34;
        g.ellipse(rx, ry + 2, 17, 7.5).stroke({
          width: prop.reedPostCooldowns[pi] > 1.2 ? 1.5 : 0.9,
          color: prop.reedPostCooldowns[pi] > 1.2 ? 0xf4cf76 : rippleHex,
          alpha: activeGlow,
        });
        // Clearly ascending heights left -> right (deepest -> highest pitch)
        const h = 28 + pi * 9;
        const tip = rx + prop.bend + sway;
        g.moveTo(rx, ry + 2)
          .quadraticCurveTo(rx + (prop.bend + sway) * 0.4, ry - h * 0.5, tip, ry - h)
          .stroke({ width: 1.6, color: reedHex, cap: 'round' });
        g.roundRect(tip - 1.8, ry - h + 5, 3.6, 9, 1)
          .fill(bambooTone)
          .stroke({ width: 0.95, color: INK });
        g.moveTo(tip, ry - h + 2)
          .lineTo(tip, ry - h + 5)
          .stroke({ width: 0.8, color: reedHiHex });
      }
      break;
    }
    case 'shrine_plinth': {
      const isOriginPlinth = prop.canonicalCx === 0 && prop.canonicalCz === 0;
      if (isOriginPlinth) {
        // Stamp 10 Finale: 3 weathered hexagonal carved stone harbor plinths around (195, 165)
        const offsets: readonly [number, number][] = [
          [0, -48],
          [-54, 34],
          [54, 34],
        ];
        if (prop.surfaceGfx) {
          const sg = prop.surfaceGfx;
          sg.clear();
          // Subtle connecting triangle watermark
          const pts = offsets.map(([ox, oz]) => worldToIso(prop.x + ox, prop.z + oz));
          sg.moveTo(pts[0].x, pts[0].y)
            .lineTo(pts[1].x, pts[1].y)
            .lineTo(pts[2].x, pts[2].y)
            .closePath()
            .stroke({
              width: 1.15,
              color: ctx.finalePlinthsLit.every(Boolean) ? 0xf6d982 : rippleHex,
              alpha: ctx.finalePlinthsLit.every(Boolean) ? 0.52 : 0.22,
            });
          for (let pi = 0; pi < 3; pi++) {
            const pIso = pts[pi];
            const lit = ctx.finalePlinthsLit[pi];
            // Live animated concentric water rings rippling softly outward from each plinth
            for (let ring = 0; ring < 2; ring++) {
              const rp = (nowSec * 0.42 + pi * 0.31 + ring * 0.5) % 1;
              const rr = 21 + rp * 16;
              sg.ellipse(pIso.x, pIso.y + 2, rr, rr * ISO_SQUASH).stroke({
                width: lit ? 1.35 : 0.95,
                color: lit ? 0xf4cf76 : rippleHex,
                alpha: (1 - rp) * (lit ? 0.62 : 0.34),
              });
            }
            if (lit) {
              sg.ellipse(pIso.x, pIso.y + 1, 22, 11.5).fill({
                color: lanHex,
                alpha: 0.26 + Math.sin(nowSec * 2.4 + pi) * 0.06,
              });
            }
          }
        }
        for (let pi = 0; pi < 3; pi++) {
          const rx = offsets[pi][0];
          const ry = offsets[pi][1] * ISO_SQUASH;
          const lit = ctx.finalePlinthsLit[pi];
          drawProceduralPlinth(
            g,
            rx,
            ry,
            lit,
            nowSec,
            pi,
            stoneTone,
            stoneHiTone,
            slateDarkTone,
            mossHex,
            lanHex,
          );
        }
      } else {
        if (prop.surfaceGfx) {
          const sg = prop.surfaceGfx;
          sg.clear();
          const rp = (nowSec * 0.36 + prop.phase) % 1;
          const rr = 24 + rp * 14;
          sg.ellipse(iso.x, iso.y + 2, rr, rr * ISO_SQUASH).stroke({
            width: 0.95,
            color: rippleHex,
            alpha: (1 - rp) * 0.34,
          });
          sg.ellipse(iso.x, iso.y + 2, 30, 16.5).stroke({
            width: 1.0,
            color: rippleHex,
            alpha: 0.3,
          });
        }
        drawProceduralPlinth(
          g,
          0,
          0,
          false,
          nowSec,
          0,
          stoneTone,
          stoneHiTone,
          slateDarkTone,
          mossHex,
          lanHex,
        );
      }
      break;
    }
    case 'offering_rock': {
      const boatDist = Math.hypot(boatX - prop.x, boatZ - prop.z);
      if (boatDist < 75 && cb) {
        for (const ch of ctx.chunks.values()) {
          for (const pad of ch.pads) {
            if (
              pad.frog?.present &&
              !pad.frog.leaping &&
              Math.hypot(pad.x - prop.x, pad.z - prop.z) < 120
            ) {
              ctx.triggerFrogLeap(pad, pad.x - prop.x, pad.z - prop.z, cb);
            }
          }
        }
      }
      g.ellipse(0, 2, 29, 16).stroke({ width: 1.0, color: rippleHex, alpha: 0.34 });
      g.ellipse(0, 0, 26, 14).fill(stoneTone).stroke({ width: 1.5, color: INK });
      g.ellipse(-2, -5.5, 18, 9.2).fill(mossHex).stroke({ width: 1.2, color: INK });
      g.ellipse(4, -6, 6.5, 3.3).fill(slateDarkTone).stroke({ width: 1.0, color: INK });
      break;
    }
    case 'willow_canopy': {
      // Dry circular eddy rings beneath canopy during Rain
      if (prop.surfaceGfx) {
        const sg = prop.surfaceGfx;
        sg.clear();
        if (weather === 'rain') {
          sg.ellipse(iso.x, iso.y + 4, 52, 52 * ISO_SQUASH).fill({
            color: 0x0b161b,
            alpha: 0.14,
          });
          sg.ellipse(iso.x, iso.y + 4, 54, 54 * ISO_SQUASH).stroke({
            width: 1.25,
            color: rippleHex,
            alpha: 0.48,
          });
          sg.ellipse(iso.x, iso.y + 4, 42, 42 * ISO_SQUASH).stroke({
            width: 0.9,
            color: rippleHex,
            alpha: 0.28,
          });
        }
      }
      // Grounded mossy islet & gnarled trunk anchored to the side so water under (px, pz) stays clear
      const trunkIso = prop.extraContainers?.[0]
        ? worldToIso(prop.extraContainers[0].x, prop.extraContainers[0].z)
        : { x: iso.x - 56, y: iso.y - 10 };
      const trunkRelX = trunkIso.x - iso.x;
      const trunkRelY = trunkIso.y - iso.y;
      if (prop.extraContainers?.[0]) {
        const tc = prop.extraContainers[0];
        tc.container.position.set(trunkIso.x, trunkIso.y);
        tc.container.zIndex = Math.round(tc.z);
        const tg = tc.gfx;
        tg.clear();
        tg.ellipse(0, 2, 26, 14).stroke({ width: 1.0, color: rippleHex, alpha: 0.34 });
        tg.ellipse(0, 0, 22, 12.2)
          .fill(rgbToHex(palette.bank))
          .stroke({ width: 1.5, color: rimHex, alpha: 0.8 });
        tg.ellipse(-1, -2.5, 16, 8.6)
          .fill(mossHex)
          .stroke({ width: 1.05, color: INK, alpha: 0.55 });
        // Leaning gnarled willow trunk rising up to the canopy bough
        tg.moveTo(-6, -2)
          .quadraticCurveTo(3, -24, 18, -42)
          .lineTo(26, -39)
          .quadraticCurveTo(12, -20, 6, -1)
          .closePath()
          .fill(woodDarkTone)
          .stroke({ width: 1.45, color: INK, join: 'round' });
      }

      // Overhead arching bough + layered leafy crown + varied drooping weeping fronds (airLayer)
      const breeze = Math.sin(nowSec * 1.15 + prop.phase) * 4.2 + clamp(prop.bend * 0.25, -4, 4);
      g.moveTo(trunkRelX + 18, trunkRelY - 40)
        .quadraticCurveTo(trunkRelX * 0.35, -62, 18, -50)
        .stroke({ width: 5.5, color: INK, cap: 'round' });
      g.moveTo(trunkRelX + 18, trunkRelY - 40)
        .quadraticCurveTo(trunkRelX * 0.35, -62, 18, -50)
        .stroke({ width: 3.2, color: woodTone, cap: 'round' });

      // Soft layered foliage crown clusters
      for (const [cx, cy, rx, ry, col] of [
        [-24, -54, 22, 11, mossHex],
        [4, -60, 26, 13, lilyHex],
        [24, -52, 18, 10, mossHex],
        [-4, -54, 19, 9.5, lilyHiHex],
      ] as const) {
        g.ellipse(cx + breeze * 0.2, cy, rx, ry)
          .fill({ color: col, alpha: 0.88 })
          .stroke({ width: 1.25, color: INK, alpha: 0.78 });
      }

      // Clustered, varied-length weeping tendrils with angled willow leaves (no rigid grid!)
      const strands: [number, number, number, number][] = [
        [-38, -50, 24, -0.3],
        [-29, -52, 34, -0.15],
        [-18, -54, 29, 0.1],
        [-8, -55, 39, -0.2],
        [2, -55, 31, 0.2],
        [13, -53, 37, 0.15],
        [23, -50, 27, 0.3],
        [32, -48, 21, 0.4],
      ];
      for (const [idx, [sx, sy, len, curve]] of strands.entries()) {
        const localSway = breeze * (0.7 + (idx % 3) * 0.18) + Math.sin(nowSec * 1.6 + idx) * 1.4;
        const midX = sx + localSway * 0.45 + curve * 5;
        const midY = sy + len * 0.52;
        const tipX = sx + localSway + curve * 9;
        const tipY = sy + len;
        g.moveTo(sx, sy)
          .quadraticCurveTo(midX, midY, tipX, tipY)
          .stroke({ width: 1.25, color: mossHex, alpha: 0.78, cap: 'round' });
        for (const frac of [0.35, 0.65, 0.92]) {
          const lx = lerp(sx, tipX, frac);
          const ly = lerp(sy, tipY, frac);
          g.ellipse(lx + (idx % 2 === 0 ? 1.5 : -1.5), ly, 2.8, 1.2).fill({
            color: frac > 0.7 ? reedHiHex : lilyHex,
            alpha: 0.72,
          });
        }
      }
      break;
    }
    case 'giant_lotus_altar': {
      if (prop.surfaceGfx) {
        const sg = prop.surfaceGfx;
        sg.clear();
        const lilyDarkHex = rgbToHex(palette.lilyDark);
        const notchA = 0.4 + (prop.phase % 1.2);
        const gap = 0.22;
        const padR = 36;

        // Stamp 09: 3 equilateral pale breathing rings (r = 180u) during Dawn + (Still or Mist)
        const showTriangle = timeOfDay === 'dawn' && (weather === 'still' || weather === 'mist');
        if (showTriangle || ctx.lotusTriangleLit.some(Boolean)) {
          const triR = 180;
          const corners = [0, 1, 2].map((i) => {
            const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
            return worldToIso(prop.x + Math.cos(a) * triR, prop.z + Math.sin(a) * triR);
          });
          for (let i = 0; i < 3; i++) {
            const next = (i + 1) % 3;
            if (ctx.lotusTriangleLit[i] && ctx.lotusTriangleLit[next]) {
              sg.moveTo(corners[i].x, corners[i].y)
                .lineTo(corners[next].x, corners[next].y)
                .stroke({ width: 2.0, color: 0xf4cf76, alpha: 0.68, cap: 'round' });
            }
          }
          for (let i = 0; i < 3; i++) {
            const c = corners[i];
            const lit = ctx.lotusTriangleLit[i];
            const pulse = 1 + Math.sin(nowSec * 2.1 + i * 2.1) * 0.08;
            sg.ellipse(c.x, c.y, 26 * pulse, 26 * ISO_SQUASH * pulse).stroke({
              width: lit ? 2.0 : 1.15,
              color: lit ? 0xf6d982 : 0xe9eef0,
              alpha: lit ? 0.8 : 0.36,
            });
          }
        }

        // Water shadow
        sg.ellipse(iso.x, iso.y + 3.2, padR * 1.04, padR * ISO_SQUASH * 1.04).fill({
          color: 0x060b10,
          alpha: 0.26,
        });

        // Notched, 8-lobed scalloped giant lotus pad
        sg.moveTo(iso.x, iso.y);
        for (let s = 0; s <= 32; s++) {
          const a = notchA + gap + ((Math.PI * 2 - gap * 2) * s) / 32;
          const lobe = 1 + Math.abs(Math.sin((a - notchA) * 4)) * 0.085;
          sg.lineTo(
            iso.x + Math.cos(a) * padR * lobe,
            iso.y + Math.sin(a) * padR * ISO_SQUASH * lobe,
          );
        }
        sg.closePath().fill(lilyHex).stroke({ width: 1.4, color: INK });

        // Soft sunlit highlight & 7 radial pad veins
        sg.ellipse(iso.x - 5, iso.y - 2, padR * 0.48, padR * ISO_SQUASH * 0.42).fill({
          color: lilyHiHex,
          alpha: 0.34,
        });
        for (let v = 0; v < 7; v++) {
          const va = notchA + 0.75 + v * 0.78;
          sg.moveTo(iso.x, iso.y)
            .lineTo(
              iso.x + Math.cos(va) * padR * 0.74,
              iso.y + Math.sin(va) * padR * ISO_SQUASH * 0.74,
            )
            .stroke({ width: 0.9, color: lilyDarkHex, alpha: 0.55 });
        }

        // Helper to draw pointed petals oriented radially around the center
        const drawRadialPetal = (
          cx: number,
          cy: number,
          angle: number,
          dist: number,
          len: number,
          wid: number,
          fillHex: number,
        ): void => {
          const dx = Math.cos(angle);
          const dy = Math.sin(angle) * ISO_SQUASH;
          const px = -Math.sin(angle);
          const py = Math.cos(angle) * ISO_SQUASH;
          const bx = cx + dx * dist;
          const by = cy + dy * dist;
          const tx = cx + dx * (dist + len);
          const ty = cy + dy * (dist + len);
          const mx = cx + dx * (dist + len * 0.48);
          const my = cy + dy * (dist + len * 0.48);
          sg.moveTo(bx, by)
            .quadraticCurveTo(mx + px * wid, my + py * wid, tx, ty)
            .quadraticCurveTo(mx - px * wid, my - py * wid, bx, by)
            .closePath()
            .fill(fillHex)
            .stroke({ width: 1.0, color: INK, join: 'round' });
        };

        const blossomY = iso.y - 3.5;
        const awakened = prop.lotusAwakenedCount ?? 0;
        const bloomScale = awakened >= 5 ? 1.24 : 1.0;

        // 5 concentric lotus buds arranged around the Giant Center Lotus
        for (let b = 0; b < 5; b++) {
          const ba = (b / 5) * Math.PI * 2 + prop.phase * 0.4;
          const bx = iso.x + Math.cos(ba) * 60;
          const by = iso.y + Math.sin(ba) * 60 * ISO_SQUASH;
          const isOpen = b < awakened;

          sg.ellipse(bx, by + 1.8, 10.5, 6.2)
            .fill(lilyHex)
            .stroke({ width: 1.0, color: INK });
          if (isOpen) {
            for (let p = 0; p < 5; p++) {
              drawRadialPetal(
                bx,
                by - 1.5,
                (p / 5) * Math.PI * 2 + ba,
                1.5,
                6.2,
                2.3,
                lotusInnerHex,
              );
            }
            sg.circle(bx, by - 1.8, 2.1)
              .fill(0xf5cf72)
              .stroke({ width: 0.75, color: INK });
          } else {
            // Closed green-tipped pink bud
            sg.moveTo(bx, by - 7.5)
              .quadraticCurveTo(bx + 3.8, by - 2.5, bx, by + 0.5)
              .quadraticCurveTo(bx - 3.8, by - 2.5, bx, by - 7.5)
              .closePath()
              .fill(lotusHex)
              .stroke({ width: 0.9, color: INK });
          }
        }

        if (awakened >= 5) {
          sg.ellipse(iso.x, iso.y, 44, 44 * ISO_SQUASH).stroke({
            width: 1.25,
            color: 0xf4cf76,
            alpha: 0.46 + Math.sin(nowSec * 2.2) * 0.14,
          });
        }

        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + nowSec * 0.03;
          drawRadialPetal(iso.x, blossomY, a, 3.5, 16.5 * bloomScale, 5.2 * bloomScale, lotusHex);
        }
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.3 + nowSec * 0.03;
          drawRadialPetal(
            iso.x,
            blossomY - 1.5,
            a,
            2.2,
            11.2 * bloomScale,
            3.8 * bloomScale,
            lotusInnerHex,
          );
        }
        sg.ellipse(iso.x, blossomY - 2.2, 4.4 * bloomScale, 3.0 * bloomScale)
          .fill(brassTone)
          .stroke({ width: 0.95, color: INK });
      }
      break;
    }
    case 'bell_buoy': {
      // Stamp 02: 2 brass buoys rocking in sync with pulseBeatPhase (1-2-3-[open 4th beat warm ring])
      const beatRaw = ((pulseBeatPhase % 4) + 4) % 4;
      const beatIdx = Math.floor(beatRaw);
      const beatFrac = beatRaw - beatIdx;
      if (prop.lastBuoyBeatIdx !== beatIdx) {
        prop.lastBuoyBeatIdx = beatIdx;
        if (Math.hypot(boatX - prop.x, boatZ - prop.z) < 420) {
          cb?.onBuoyToll?.(prop.x, prop.z, beatIdx);
        }
      }
      const isFourthBeat = beatIdx === 3;
      const beatRock = isFourthBeat ? 0 : Math.sin(beatFrac * Math.PI) * 5.2;
      const buoyOffsets: readonly [number, number][] = [
        [0, 0],
        [72, -26],
      ];
      for (let bi = 0; bi < 2; bi++) {
        const rx = buoyOffsets[bi][0];
        const ry = buoyOffsets[bi][1] * ISO_SQUASH;
        const tilt = clamp(prop.bend * 0.6, -5, 5) + beatRock * (bi === 0 ? 1 : -1);
        const bob = Math.sin(nowSec * 2.4 + prop.phase + bi * 1.4) * 1.4;
        const ringColor = isFourthBeat ? 0xf6d982 : rippleHex;
        const ringAlpha = isFourthBeat ? 0.42 + Math.sin(beatFrac * Math.PI) * 0.35 : 0.38;
        g.ellipse(
          rx,
          ry + 2,
          16.5 + (isFourthBeat ? beatFrac * 10 : 0),
          8.2 + (isFourthBeat ? beatFrac * 5 : 0),
        ).stroke({
          width: isFourthBeat ? 1.4 : 1.0,
          color: ringColor,
          alpha: ringAlpha,
        });
        g.ellipse(rx, ry + bob, 13.5, 6.8)
          .fill(woodTone)
          .stroke({ width: 1.4, color: INK });
        g.ellipse(rx, ry + bob - 1.5, 8.5, 4.0)
          .fill(woodDarkTone)
          .stroke({ width: 0.95, color: INK });
        g.moveTo(rx - 7, ry + bob - 1)
          .lineTo(rx + tilt, ry + bob - 25)
          .lineTo(rx + 7, ry + bob - 1)
          .stroke({ width: 1.5, color: INK, join: 'round' });
        g.circle(rx + tilt, ry + bob - 16, 3.6)
          .fill(isFourthBeat ? 0xffe69c : brassTone)
          .stroke({ width: 1.1, color: INK });
      }
      break;
    }
    case 'ruined_boardwalk': {
      // 3 boardwalk spans + Patient Wading Heron cyclic puzzle state machine
      const spanOffsets: readonly [number, number][] = [
        [-78, -14],
        [0, 0],
        [78, 14],
      ];
      for (const [sx, sz] of spanOffsets) {
        const rx = sx;
        const ry = sz * ISO_SQUASH;
        g.ellipse(rx, ry + 2, 34, 15).stroke({ width: 0.95, color: rippleHex, alpha: 0.32 });
        for (let i = -2; i <= 2; i++) {
          const px = rx + i * 12;
          const pz = ry + (i % 2) * 3;
          g.roundRect(px - 2.6, pz - 16, 5.2, 17, 1.2)
            .fill(woodDarkTone)
            .stroke({ width: 1.2, color: INK });
        }
        g.roundRect(rx - 28, ry - 7, 56, 6.5, 1.5)
          .fill(woodTone)
          .stroke({ width: 1.3, color: INK });
      }

      const bDist = Math.hypot(boatX - prop.x, boatZ - prop.z);
      const bSpd = Math.hypot(boatVx, boatVz);
      let hState: HeronPuzzlePhase = prop.heronState ?? 'idle';
      let hTimer = (prop.heronStateTimer ?? 5.5) - dt;
      const heronFlightMax = 4.8;

      if (hState === 'idle') {
        prop.heronPresent = true;
        if (hTimer <= 0) {
          hState = 'watch';
          hTimer = 2.8;
          prop.heronWatchCallFired = false;
        }
      } else if (hState === 'watch') {
        prop.heronPresent = true;
        if (!prop.heronWatchCallFired && bDist < 360) {
          prop.heronWatchCallFired = true;
          cb?.onHeronCall?.(prop.x, prop.z);
        }
        // Flushed if motor active or fast stroke during watch
        if (bDist < 185 && (motorActive || bSpd >= 28)) {
          hState = 'flight';
          prop.heronPresent = false;
          prop.heronFlushed = true;
          prop.heronFlightT = 0.01;
          prop.heronFlightDir = prop.x >= boatX ? 1 : -1;
          prop.heronReturnTimer = 10.0;
          hTimer = 10.0;
        } else if (hTimer <= 0) {
          hState = 'idle';
          hTimer = 5.5;
        }
      } else {
        // flight
        prop.heronPresent = false;
        if ((prop.heronFlightT ?? 0) > 0 && (prop.heronFlightT ?? 0) < heronFlightMax) {
          prop.heronFlightT = (prop.heronFlightT ?? 0) + dt;
        } else {
          prop.heronFlightT = 0;
        }
        prop.heronReturnTimer = Math.max(0, (prop.heronReturnTimer ?? 0) - dt);
        if ((prop.heronReturnTimer ?? 0) <= 0) {
          hState = 'idle';
          hTimer = 5.5;
          prop.heronPresent = true;
          prop.heronFlushed = false;
          prop.heronFlightT = 0;
        }
      }
      prop.heronState = hState;
      prop.heronStateTimer = hTimer;

      ctx.setHeronPuzzleState({
        heronState: hState,
        heronWatching: hState === 'watch',
        flushed: prop.heronFlushed ?? false,
        spans: spanOffsets.map(([sx, sz]) => ({ x: prop.x + sx, z: prop.z + sz })),
      });

      if (prop.airGfx) prop.airGfx.clear();
      if (prop.heronPresent) {
        drawPerchedHeron(g, 9, -7, nowSec, prop.phase, hState, palette);
      } else if (
        (prop.heronFlightT ?? 0) > 0 &&
        (prop.heronFlightT ?? 0) < heronFlightMax &&
        prop.airContainer &&
        prop.airGfx
      ) {
        const ft = prop.heronFlightT ?? 0;
        const dir = prop.heronFlightDir ?? 1;
        const climbProgress = clamp(ft / heronFlightMax, 0, 1);
        const horiz = dir * (10 + ft * 52 + ft * ft * 6.5);
        const alt = 24 + ft * 34 + Math.sin(climbProgress * Math.PI * 0.8) * 18;
        const fadeOut = clamp((heronFlightMax - ft) / 1.15, 0, 1);

        // Live inverted shimmering water reflection & shadow gliding under the flying heron
        const shadowAlpha = clamp(1 - alt / 160, 0, 1) * 0.22 * fadeOut;
        if (shadowAlpha > 0.01) {
          const refSpan = 13 + Math.sin(ft * 14.2) * 5;
          g.ellipse(horiz, 6 + ft * 3, 14, 5.2).fill({ color: 0x060b10, alpha: shadowAlpha });
          g.ellipse(horiz + Math.sin(nowSec * 3.2) * 1.8, 12 + ft * 3.4, refSpan, 3.6).fill({
            color: mixColor(0x9ab0bf, palette.waveStroke, 0.4),
            alpha: shadowAlpha * 0.82,
          });
        }

        prop.airContainer.position.set(iso.x, iso.y);
        drawFlyingHeron(prop.airGfx, horiz, -alt, dir, ft, fadeOut);
      }
      break;
    }
    case 'sun_cairn': {
      // Stamp 08: 3 submerged mossy slate waystones carved toward sun_cairn + glowing target lily cluster ~210u away
      const clusterAngle = Math.atan2(0.42, 0.91);
      const clusterX = prop.x + Math.cos(clusterAngle) * 210;
      const clusterZ = prop.z + Math.sin(clusterAngle) * 210;
      const markerAlpha = clamp(0.14 + jadeClarity * 0.78, 0.14, 0.92);
      if (prop.surfaceGfx) {
        const sg = prop.surfaceGfx;
        sg.clear();
        const cIso = worldToIso(clusterX, clusterZ);
        const pulse = 1 + Math.sin(nowSec * 2.0) * 0.08;
        sg.ellipse(cIso.x, cIso.y, 26 * pulse, 26 * ISO_SQUASH * pulse).stroke({
          width: 1.3,
          color: 0xa6e8d4,
          alpha: clamp(0.2 + jadeClarity * 0.55, 0.2, 0.75),
        });
        sg.ellipse(cIso.x, cIso.y, 12, 7).fill({
          color: lilyHex,
          alpha: clamp(0.45 + jadeClarity * 0.45, 0.45, 0.9),
        });
        for (let mi = 0; mi < 3; mi++) {
          const t = 0.26 + mi * 0.24;
          const mx = lerp(prop.x, clusterX, t);
          const mz = lerp(prop.z, clusterZ, t);
          const mIso = worldToIso(mx, mz);
          drawProceduralSubmergedSlate(
            sg,
            mIso.x,
            mIso.y,
            prop.x - mx,
            (prop.z - mz) * ISO_SQUASH,
            markerAlpha,
            nowSec,
            mi,
          );
        }
      }
      g.ellipse(0, 2, 22, 11).stroke({ width: 0.95, color: rippleHex, alpha: 0.35 });
      g.ellipse(0, 0, 18, 9.2).fill(stoneTone).stroke({ width: 1.4, color: INK });
      g.ellipse(0, -6.5, 12.5, 6.0).fill(stoneHiTone).stroke({ width: 1.25, color: INK });
      g.ellipse(0, -13, 8.5, 4.2).fill(stoneTone).stroke({ width: 1.15, color: INK });
      g.ellipse(0, -18.5, 5.2, 2.8).fill(stoneHiTone).stroke({ width: 1.05, color: INK });
      g.ellipse(0, -23, 3.0, 1.8).fill(rimHex).stroke({ width: 0.95, color: INK });
      break;
    }
    case 'mirror_torii': {
      if (prop.surfaceGfx) {
        const sg = prop.surfaceGfx;
        sg.clear();
        const mirrorLocked = isSlackTide && timeOfDay === 'midnight' && weather === 'still';
        sg.ellipse(iso.x, iso.y + 2, 54, 22).stroke({
          width: mirrorLocked ? 1.8 : 1.05,
          color: mirrorLocked ? 0xebf4ff : rippleHex,
          alpha: mirrorLocked ? 0.78 : 0.4,
        });
        sg.ellipse(iso.x, iso.y + 1, 44, 17).fill({
          color: mirrorLocked ? 0xdbeaff : rgbToHex(palette.waveStroke),
          alpha: mirrorLocked ? 0.3 : 0.16,
        });
        // Shimmering crescent water reflection between twin pillars
        const shimmer = mirrorLocked ? 0 : Math.sin(nowSec * 2.2) * 2.2;
        sg.ellipse(iso.x + shimmer, iso.y + 1, 14, 7.5).fill({
          color: 0xf4f7ff,
          alpha: mirrorLocked ? 0.82 : 0.28,
        });
        sg.ellipse(iso.x + shimmer + 4.5, iso.y - 0.5, 11.5, 6.5).fill({
          color: rgbToHex(palette.water),
          alpha: mirrorLocked ? 0.92 : 0.55,
        });
      }
      const offset = SIGNATURE_PROP_PHYSICS.mirror_torii.pillarOffsetX ?? 62;
      if (prop.extraContainers) {
        for (const extra of prop.extraContainers) {
          const pIso = worldToIso(extra.x, extra.z);
          extra.container.position.set(pIso.x, pIso.y);
          extra.container.zIndex = Math.round(extra.z);
          const pg = extra.gfx;
          pg.clear();
          pg.ellipse(0, 2, 11, 5.2).stroke({ width: 0.95, color: rippleHex, alpha: 0.38 });
          pg.ellipse(0, 0, 8.5, 4.2).fill(slateDarkTone).stroke({ width: 1.25, color: INK });
          pg.roundRect(-4.2, -42, 8.4, 43, 1.6).fill(stoneTone).stroke({ width: 1.45, color: INK });
        }
      }
      if (prop.airContainer && prop.airGfx) {
        prop.airContainer.position.set(iso.x, iso.y);
        const ag = prop.airGfx;
        ag.clear();
        const span = offset + 12;
        ag.roundRect(-span + 4, -36, (span - 4) * 2, 5.2, 1.5)
          .fill(stoneHiTone)
          .stroke({ width: 1.35, color: INK });
        ag.moveTo(-span - 5, -45)
          .quadraticCurveTo(0, -51, span + 5, -45)
          .lineTo(span + 1, -39.5)
          .quadraticCurveTo(0, -44.5, -span - 1, -39.5)
          .closePath()
          .fill(slateDarkTone)
          .stroke({ width: 1.45, color: INK, join: 'round' });
      }
      break;
    }
    case 'hollow_stump': {
      g.ellipse(0, 2, 26, 13.5).stroke({ width: 0.95, color: rippleHex, alpha: 0.34 });
      g.ellipse(0, 0, 23, 12).fill(woodDarkTone).stroke({ width: 1.45, color: INK });
      g.roundRect(-16, -21, 32, 22, 5).fill(woodTone).stroke({ width: 1.4, color: INK });
      g.ellipse(0, -20.5, 14.5, 6.8).fill(woodDarkTone).stroke({ width: 1.25, color: INK });
      g.ellipse(0, -20, 7.2, 3.4).fill({ color: lanHex, alpha: 0.78 });
      g.ellipse(-13, -5, 7.5, 3.8).fill(mossHex).stroke({ width: 1.0, color: INK });
      break;
    }
  }
}
